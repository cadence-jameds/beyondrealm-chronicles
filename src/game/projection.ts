import {canWearGear,effectiveEquipment,gearEffectLabels,gearName,gearRarityNames} from '../rules/gear-loot';
import {REGION_PROGRESSION} from './region-progression';
import {skillAccess,knowledgeBooks} from './skill-access';
import {type Timeline,worldDayIndex} from '../kernel';
import {proficiencyCostQ} from '../kernel/proficiency';
import {domains,equipmentSlots,type Domain,type Slot} from '../rules/catalog';
import type {Character} from '../rules';
import {graphNode,mapEdges,regionGraph,worldTransitAt} from '../expedition';
import {attributeKeys,equipment,injuryWarning,maxHP,maxMP,nextLevelExp,skills,talents,trainingLevel,learnReason,equipReason,compareWornGear,enemyProfiles,type ExpandedEnemyId} from '../rules';
import {CONTENT,HERO,ITEMS,MONSTERS,QUESTS,RECRUITS,VERSION} from './content';
import {capacity,showTime,weight,rescueReserve,ADVENTURE_EDITION} from './simulation';
import {count,evidenceCount,goodsIn,quote,currentTown,homeOf,localJobs,ownStock,townCount,merchandise,sellPrice,trainingReason,identificationCost,type Game,type Item} from './town';
import {buildBattleJournal} from './battle-recap';
import {timing,range} from './planning';
import {localStamp} from '../ui/planning';
import {findWorldRoute,journeyPosition,known,REGIONAL_INFO,TOWNS,TOWN_IDENTITIES,WORLD_EDGES,WORLD_NODES,isTown,isRegion,worldNode,type RegionId} from './world';
import type {GameView,UiAction,UiCard,UiChoice,UiDestination,UiField,UiGraph,UiPerson,UiService,UiShopOffer,UiFact,UiTrip,UiValue,UiItemStack} from '../ui/model';
const art=(path:string)=>`./art/${path}`;
const pic=(name:string)=>art(`portraits/${name.replaceAll('.','-')}.webp`);
const itemArt=(name:string)=>art(`items/${name}.webp`);
const itemDefinitionsByName=new Map(Object.values(ITEMS).flatMap(d=>d?[[d.name,d] as const]:[]));
const stack=(i:Item):UiItemStack=>{
 const d=ITEMS[i.definition]!;
 return {title:d.name,image:itemArt(d.art),quantity:i.quantity};
};
// Existing settlement saves contain display strings, not item instances. Only decorate known, exact names.
const reportStacks=(entries:readonly string[]):UiItemStack[]=>entries.flatMap(entry=>{
 const match=/^(.+) ×([1-9][0-9]*)$/.exec(entry);
 if(!match)return [];
 const d=itemDefinitionsByName.get(match[1]!);
 return [{title:match[1]!,quantity:Number(match[2]),...(d?{image:itemArt(d.art)}:{})}];
});
const scene=(name:string)=>art(`locations/${name}.webp`);
const act=(type:string,label:string,args:Record<string,UiValue>,options:Partial<UiAction>={}):UiAction=>({type,label,args,...options});
const choices=(o:Record<string,string>)=>Object.entries(o).map(([value,label])=>({value,label}));
const chooser=(key:string,label:string,value:string,options:UiChoice[]):UiField=>({key,label,value,options,kind:'select'});
const activeName={DEPARTING:'離開城鎮',TRAVELING:'行進中',EXPLORING:'探索中',ENCOUNTER:'自動處理遭遇',EVENT_HANDLING:'處理機關',RESTING:'休整中',DISENGAGING:'脫離危險',RESCUING:'救援中',RETURNING:'返城途中',SETTLING:'準備入城結算',COMPLETED:'遠征結束'} as const;
const reason={OBJECTIVE_DONE:'目標達成',MANUAL_RETREAT:'已請求安全返程',PARTY_MEMBER_DOWNED:'隊員倒下，強制返城',SUPPLY_SHORTAGE:'補給不足',ROUTE_BLOCKED:'無法通行',RESCUE_TERMINAL:'已進入保護救援',CARGO_FULL:'貨物空間已滿',RISK_LIMIT:'達到撤退風險門檻',TIME_LIMIT:'達到本趟行程上限'} as const;
const kindNames={NONE:'無傷勢',MINOR:'輕傷',MODERATE:'中度傷',SEVERE:'重傷',CRITICAL:'危急'} as const;
const jobsName={HP:'恢復生命',MP:'恢復魔力',INJURY:'處理傷勢',LEARN:'技能研習'} as const;
const fixedHero={id:HERO,title:'林舟',subtitle:'異界調查團成員',description:'黎明前通訊中斷。你在苔橋鎮醒來，當地居民正在等一封無人能送的信。',image:pic(HERO)};
const monsterArt=(id:string)=>art('monsters/'+(({rat:'cave-rat',bat:'cave-bat',beetle:'rock-beetle',queen:'nest-beetle'} as Record<string,string>)[id]??id)+'.webp');
const statusOf=(g:Game,id:string)=>{
 const here=currentTown(g),c=g.characters[id]!;
 if(c.lifeState!=='ALIVE')return '人物不在可用狀態';
 if(homeOf(g,id)!==here)return `目前在 ${TOWNS[homeOf(g,id)].name}`;
 if(g.journey?.party.includes(id))return '人物正在旅行';
 if(g.active?.plan.partyCharacterIds.includes(id))return '人物正在遠征';
 if(c.recoveryJobId)return '人物正在接受城鎮服務';
 return undefined;
};
const attributesZh={STR:'力量',VIT:'體質',DEX:'靈巧',AGI:'敏捷',INT:'智力',WIS:'智慧'} as const;
const slotText:Record<Slot,string>={HAND_MAIN:'主手',HAND_OFF:'副手',BODY:'身體',ACCESSORY:'飾品',HEAD:'頭部',HANDS:'手部',FEET:'足部'};
const domainZh:Record<Domain,string>={
 'weapon:unarmed':'徒手','weapon:sword_1h':'單手劍','weapon:spear':'長槍','weapon:bow':'弓箭','weapon:sword_2h':'雙手劍','weapon:shield':'盾牌',
 'magic:earth':'土系','magic:water':'水系','magic:fire':'火系','magic:wind':'風系','magic:enhance':'強化','magic:barrier':'結界','magic:perception':'感知','magic:enchant':'附魔',
 'magic:summon':'召喚','magic:curse':'詛咒','magic:alchemy':'煉金','magic:illusion':'幻術','magic:explore':'探索法術',
 'faith:attack':'信仰攻擊','faith:healing':'信仰治療','faith:support':'信仰支援',
};
const skillNotes:Readonly<Record<string,string>>={
 ember:'以火焰攻擊敵方單一目標。', 'stone-sweep':'讓岩土震動，傷害目標與相鄰敵人。', spring:'為受傷的隊友恢復生命，不解除倒下觸發的撤退。',
 shell:'形成吸收傷害的結界。', 'sword-arc':'持單手劍近距離斬擊。', 'shield-guard':'持盾進入掩護姿態。',
 'gale-cut':'以風刃切向敵方同一列。', 'river-mend':'較強的單體療癒，須先習得泉之祈禱。',
 'stone-aegis':'在自己身上形成較厚的岩石結界。', 'piercing-lunge':'持槍突刺，可從中排支援。',

};
const skillFamily=(domain:Domain)=>domain.startsWith('weapon:')?'武技':domain.startsWith('magic:')?'一般魔法':'女神信仰';
const secondsText=(ms:number)=>`${ms/1000} 秒`;
const abilityArt=(skillId:string)=>art('abilities/'+skillId+'.webp');
function abilityCard(id:string):UiCard {
 const skill=skills[id]!;
 const prior=skill.prior?skills[skill.prior]?.name:undefined;
 return {id,title:skill.name,image:abilityArt(id),subtitle:`${skillFamily(skill.domain)} · ${domainZh[skill.domain]}`,description:skill.summary??skillNotes[id],facts:[
  {label:'施放消耗',value:`${skill.mp} MP`},{label:'出招時間',value:secondsText(skill.castMs)},{label:'冷卻',value:secondsText(skill.cooldownMs)},{label:'收招時間',value:secondsText(skill.recoveryMs)},
  ...(skill.minDomain?[{label:'熟練度門檻',value:`${domainZh[skill.domain]} Lv.${skill.minDomain}`}]:[]),
  ...(skill.weapon?[{label:'使用武器',value:domainZh[skill.weapon]}]:[]),
  ...(prior?[{label:'前置技藝',value:prior}]:[]),
  ...(skill.min?[{label:'屬性條件',value:Object.entries(skill.min).map(([key,v])=>`${attributesZh[key as keyof typeof attributesZh]} ${v}`).join('、')}]:[]),
 ]};
}
const availableTopics=new Set(Object.entries(skillAccess).filter(([,s])=>s.kind!=='future').map(([id])=>id));
const trainHint=(id:Domain):string=>{
 if(id==='weapon:shield')return '裝盾後成功格擋，或完成合法的盾牌技藝。';
 if(id==='weapon:unarmed')return '不拿武器時完成有效的徒手攻擊。';
 if(id.startsWith('weapon:'))return '用對應武器完成有效攻擊；只穿戴不會升。';
 const examples=Object.entries(skills).filter(([k,v])=>v.domain===id&&availableTopics.has(k)).map(([,v])=>v.name);
 return examples.length?'先學「'+examples.slice(0,2).join('、')+'」，再在'+(id==='magic:explore'?'勘查或機關中':'戰鬥中')+'有效施放。':'此原型暫無可練習技藝；保留項目，不會自動增加。';
};
function proficiencyCards(c:Character):UiCard[]{return domains.map(id=>{
 const p=c.proficiency[id]??{level:0,progressQ:0};
 const pct=p.level===20?100:Math.floor(p.progressQ*100/proficiencyCostQ(p.level));
 return {id,title:domainZh[id],section:id.startsWith('weapon:')?'武器':id.startsWith('magic:')?'魔法':'信仰',subtitle:'Lv.'+p.level,
   facts:[{label:p.level===20?'熟練進度':'下級進度',value:p.level===20?'已達上限':pct+'%'}],description:trainHint(id)};
});}
const tradeSection=(id:string):string=>{const d=ITEMS[id],eq=equipment[id];return d?.kind==='gear'?(eq?.weapon?'武器':eq?.shield?'盾牌':eq?.slots.includes('ACCESSORY')?'飾品':'防具'):d?.kind==='supply'?'補給':'素材';};
const eqFacts=(def:NonNullable<typeof equipment[string]>):UiFact[]=>[
 {label:'部位',value:def.slots.length===2?'雙手':def.slots.map(k=>slotText[k]).join('、')},
 ...(def.weapon?[{label:'武器基礎傷害',value:def.weapon.dmg}]:[]),
 ...(def.armor?[{label:'防禦',value:def.armor}]:[]),...(def.mdef?[{label:'魔法防禦',value:def.mdef}]:[]),
 ...(def.min?[{label:'裝備需求',value:Object.entries(def.min).map(([k,v])=>attributesZh[k as keyof typeof attributesZh]+' '+v).join('、')}]:[]),
];
const wearAllowed=(i:Item)=>canWearGear(i.gearRoll,i.identified);
const identifiedTitle=(i:Item)=>equipment[i.definition]&&wearAllowed(i)?gearName(equipment[i.definition]!,i.gearRoll):ITEMS[i.definition]!.name;
const eqCard=(i:Item):UiCard=>{
 const base=equipment[i.definition]!,shown=wearAllowed(i);
 return {id:i.id,title:identifiedTitle(i),image:itemArt(ITEMS[i.definition]!.art),icon:'item',quality:gearRarityNames[i.gearRoll?.rarity??'STANDARD'],
  identified:shown,description:shown?undefined:'已知裝備基底。鑑定後才會顯示詞綴，也才能穿戴。',
  facts:[...eqFacts(effectiveEquipment(base,shown?i.gearRoll:undefined)),
   ...(i.gearRoll?[{label:'物品等級',value:i.gearRoll.itemLevel}]:[]),
   ...(i.adventureOrigin?[{label:'來源',value:REGIONAL_INFO[i.adventureOrigin.region].name}]:[]),
   ...(shown?gearEffectLabels(i.gearRoll).map(value=>({label:'詞綴',value})):[])],
 };
};
const identifyAction=(g:Game,i:Item):UiAction|undefined=>{
 if(wearAllowed(i))return undefined;
 const fee=identificationCost(i);
 return act('identify-gear','鑑定裝備',{itemId:i.id,version:i.version},{confirm:`付 ${fee} 銀幣，商人會揭露這件裝備已經帶有的詞綴，不會重抽。`,disabledReason:g.journey?'旅行中不能鑑定':g.gold<fee?'銀幣不足':undefined});
};
function comparison(g:Game,c:Character,i:Item):UiFact[]|undefined{
 if(!wearAllowed(i))return undefined;
 const {before,after,displaced}=compareWornGear(c,i.definition,i.gearRoll);
 const worn = goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id);
 const replaced=displaced.map(def=>{const actual=worn.find(v=>v.definition===def);return actual?identifiedTitle(actual):equipment[def]!.name;});
 const fmt=(n:number)=>n>0?'+'+n:String(n);
 const delta=(k:keyof Omit<typeof before,'magicBlock'>)=>after[k]-before[k];
 return [{label:'換下',value:replaced.join('、')||'無'},
  ...([['attack','基礎武器傷害'],['physicalDefense','物理防禦'],['magicDefense','魔法防禦'],['maxHP','生命上限'],['maxMP','魔力上限'],['spellPower','術法威力']] as const).map(([key,label])=>({label,value:fmt(delta(key))})),
  ...(delta('hitPeriodMs')?[{label:'普攻間隔',value:fmt(delta('hitPeriodMs')/1000)+' 秒'}]:[]),
  ...(delta('accuracyPPM')?[{label:'武器命中補正',value:fmt(delta('accuracyPPM')/10000)+' 個百分點'}]:[]),
  ...(delta('shieldQualityPPM')?[{label:'格擋補正',value:fmt(delta('shieldQualityPPM')/10000)+' 個百分點'}]:[]),
  ...(before.magicBlock!==after.magicBlock?[{label:'能格擋法術',value:after.magicBlock?'獲得':'失去'}]:[]),
 ];
}
const regionIds=Object.keys(REGIONAL_INFO).filter(isRegion).sort((a,b)=>a==='meadow'?-1:b==='meadow'?1:0);
function destinations(g:Game):UiDestination[]{
 const town=currentTown(g);
 return regionIds.map(id=>{
  const v=REGIONAL_INFO[id],local=REGION_PROGRESSION[id],r=findWorldRoute(g.facts,town,id),b=!r?'先完成相鄰地區勘查才會得知道路。':undefined;
  if(!r)return {id,title:'未知地域',description:b,kind:'wild',blockedReason:b,badge:'路線未解鎖'};
  const deep=regionGraph(id).maxDepth;
  const fields:UiField[]=[
   chooser('depth','探索深度','1',choices(Object.fromEntries(Array.from({length:deep},(_,i)=>[String(i+1),id==='mine'?('B'+(i+1)):('第 '+(i+1)+' 段')])))),
   chooser('route','路線偏好','LEFT',choices({LEFT:'左線：以資源為主',MIDDLE:'中線：調查與機關',RIGHT:'右線：路況情報'})),
   chooser('purpose','目的','EXPLORE',choices({EXPLORE:'勘查',RESOURCE:'採集',CHALLENGE:'首領（最深層）'})),
   chooser('policy','探索策略','STANDARD',choices({STANDARD:'標準',BREAKTHROUGH:'保守行進',THOROUGH:'仔細搜索'})),
   chooser('cargo','貨物方針','KEEP_ALL_IF_FITS',choices({KEEP_ALL_IF_FITS:'裝得下都帶',PRIORITIZE_VALUABLE:'優先貴重',PRIORITIZE_MISSION:'優先任務',RETURN_WHEN_FULL:'滿載返城'})),
   ...([['rations','乾糧','ration',4],['bandages','繃帶','bandage',2],['potions','藥水','potion',0],['tools','工具','toolkit',0]] as const).map(([key,label,def,n]):UiField=>({key,label,kind:'number',min:0,max:Math.min(24,townCount(g,def)),value:Math.min(n,townCount(g,def))})),
   ...(id==='mine'&&g.facts.ElevatorRepaired?[{key:'shortcut',kind:'boolean' as const,label:'使用升降梯（B3 起）',value:false}]:[]),
  ];
  const depart=act('depart','正式出征',{region:id,edition:ADVENTURE_EDITION,shortcut:false},{fields,confirm:'確認後隊伍及補給進入在途。隊員倒下會鎖定返城；無法立即回鎮。'});
  return {id,title:v.name,subtitle:`建議 Lv.${local.suggestedLevels[0]}–${local.suggestedLevels[1]} · ${v.level}`,image:scene(v.art),description:local.dispatch,kind:'dungeon',badge:g.facts['world-survey:'+id]?'已勘查':id==='meadow'&&town==='mossbridge'?'建議首趟':'可前往',facts:[{label:'步行前往',value:showTime(r.totalMs)},{label:'常見物資',value:v.resource},{label:'路況',value:v.hazard},...(g.facts[local.witnessNodeIds[0]+':SURVEYED']?[{label:'現場線索',value:local.surveyTip}]:[]),...(g.facts[local.witnessNodeIds[1]+':DISCOVERED']?[{label:'守衛觀察',value:local.guardianTip}]:[]),{label:'撤退',value:'遇到隊員倒下即鎖定返城；低於風險門檻也會迴避深入'}],depart};
 });
}
function worldGraph(g:Game,dests:UiDestination[],sim:number):UiGraph{
 const town=currentTown(g),x=g.active,j=g.journey;
 const position=j?journeyPosition(j,sim):x?worldTransitAt(x,sim):null;
 const at=position?.at??(x?.currentNodeId?x.plan.dungeonId:town);
 const knownById=new Set(WORLD_NODES.filter(n=>known(g.facts,n)).map(n=>n.id));
 return {width:100,height:100,image:scene('world-map'),nodes:WORLD_NODES.map(n=>{
   if(!knownById.has(n.id))return {id:n.id,title:'未知地點',kind:n.kind==='region'?'dungeon':n.kind,x:n.x,y:n.y,status:'unknown'};
   const q=QUESTS.filter(q=>q.region===n.id&&g.quests[q.id]?.state!=='SETTLED').slice(0,4);
   const route=findWorldRoute(g.facts,town,n.id),destination=dests.find(d=>d.id===n.id);
   const actions:UiAction[]=[];
   if(n.kind==='region'&&destination?.depart){
    actions.push(act('OPEN_PLAN','規劃遠征',{destination:n.id},{disabledReason:x||j?'隊伍已在遠征或旅行':undefined}));
    actions.push(act('OPEN_REGION_MAP','翻閱探索圖',{destination:n.id}));
   }
   if(isTown(n.id)&&n.id!==town&&route)actions.push(act('travel',`步行前往 ${n.name}`,{town:n.id},{confirm:`沿 ${route.nodes.map(x=>worldNode(x)!.name).join(' → ')} 移動，需 ${showTime(route.totalMs)}。出發隊伍的隨身裝備同行，城庫物品和未加入隊伍者留在原處。`,disabledReason:x||j?'隊伍正在遠征或旅行':undefined}));
   return {id:n.id,title:n.name,description:n.description,image:scene(n.art),kind:n.kind==='region'?'dungeon':n.kind==='waypoint'?'waypoint':'town',x:n.x,y:n.y,current:at===n.id,status:g.facts['world-survey:'+n.id]?'surveyed':'known',actions,
    facts:[...(route&&n.id!==town?[{label:'單程',value:showTime(route.totalMs)}]:[]),...(q.length?[{label:'地方委託',value:q.map(v=>v.name).join('、')}]:[])]};
  }),edges:WORLD_EDGES.filter(e=>knownById.has(e.a)||knownById.has(e.b)).map(e=>({from:e.a,to:e.b,route:(()=>{
    const p=j?.route.nodes??x?.plan.worldRoute;if(!p)return undefined;
    return p.some((v,i)=>i>0&&(v===e.a&&p[i-1]===e.b||v===e.b&&p[i-1]===e.a))?(x?.returnRequested?'return':'planned'):undefined;
  })()}))};
}
function siteGraph(g:Game,id:RegionId):UiGraph{
 const graph=regionGraph(id),mine=id==='mine',lift=mine&&!!g.facts.ElevatorRepaired,x=g.active?.plan.dungeonId===id?g.active:undefined;
 const visited=new Set(graph.nodes.filter(n=>n.id===graph.entry||g.facts[n.id+':DISCOVERED']||g.facts[n.id+':CLUE_CONFIRMED']||g.facts[n.id+':SURVEYED']||g.facts[n.id+':COMPLETED']).map(n=>n.id));
 const adjacent=(path:readonly string[]|undefined,a:string,b:string)=>path?.some((v,i)=>i>0&&(v===a&&path[i-1]===b||v===b&&path[i-1]===a));
 return {width:100,height:100,image:scene(mine?'mine-entry':id),nodes:graph.nodes.map(n=>{
  if(!visited.has(n.id))return {id:n.id,title:'未踏查',x:n.x,y:n.y,status:'unknown'};
  const state=g.facts[n.id+':COMPLETED']?'completed':g.facts[n.id+':SURVEYED']?'surveyed':g.facts[n.id+':CLUE_CONFIRMED']?'clue':'discovered';
  return {id:n.id,title:n.name,subtitle:mine?`B${n.depth}`:`第 ${n.depth} 段`,description:n.id===graph.entry?'已核對入口及歸路。':'已踏查的位置，可透過日誌翻閱出現的事件。',kind:n.id===graph.guardianNodeId?'boss':'waypoint',status:state,x:n.x,y:n.y,current:x?.currentNodeId===n.id,
   image:scene(n.art==='mine-lift'?lift?'lift-repaired':'lift-broken':n.art),facts:[{label:'基礎勘查',value:showTime(n.exploreMs)}]};
 }),edges:mapEdges(id,lift).filter(e=>visited.has(e.a)||visited.has(e.b)).map(e=>({from:e.a,to:e.b,shortcut:!['ALWAYS','NONE'].includes(e.accessGuard),route:adjacent(x?.returnPath,e.a,e.b)?'return':adjacent(x?.traveled,e.a,e.b)?'traveled':adjacent(x?.plan.outboundNodes,e.a,e.b)?'planned':undefined}))};
}
export function project(t?:Timeline<Game>,windowState:'loading'|'title'|'play'|'error'='play',banner?:string):GameView{
 const base={version:VERSION,phase:windowState,phaseMessage:banner,titleArt:scene('town'),heroPreview:fixedHero};
 if(!t)return {...base,titleActions:windowState==='title'?[act('new-game','展開手札',{}, {confirm:'建立獨立原型存檔；從苔橋鎮踏出第一步。'})]:[]};
 const g=t.domain,x=g.active,j=g.journey,sim=t.simCursorMs,town=currentTown(g),townDef=TOWNS[town],all=Object.values(g.characters);
 const people:UiPerson[]=all.map(c=>{
  const blocked=statusOf(g,c.id),inventory=goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id);
  const slots=equipmentSlots.map(id=>{
    const worn=inventory.find(i=>i.definition===c.equipped[id]);
    const item=worn?{...eqCard(worn),actions:[act('unequip','卸下裝備',{character:c.id,itemId:worn.id},{disabledReason:blocked,confirm:'卸下後放回本鎮城庫。雙手裝備會同時空出主、副手。'})]}:undefined;
    return {id,title:slotText[id],item,choices:ownStock(g).filter(i=>equipment[i.definition]?.slots.includes(id)).map(i=>{
     const identify=identifyAction(g,i);
     return {...eqCard(i),comparison:comparison(g,c,i),actions:identify?[identify]:[act('equip','換上這件',{character:c.id,itemId:i.id},{disabledReason:blocked??equipReason(c,i.definition)??undefined,confirm:'替換下來的裝備會回到本鎮城庫。'})]};
    })};
  });
  const ops:UiAction[]=[];
  if(!c.protagonist&&c.lifeState==='ALIVE')ops.push(act(g.formation.includes(c.id)?'remove-member':'add-member',g.formation.includes(c.id)?'讓他留守':'加入遠征隊形',{character:c.id},{disabledReason:x||j?'遠征與旅行期間隊形已鎖定':blocked}));
  if(c.freePoints>0)for(const key of attributeKeys)ops.push(act('stat',`提升 ${attributesZh[key]}`,{character:c.id,attribute:key},{disabledReason:blocked}));
  return {id:c.id,title:c.name,image:pic(g.portraits[c.id]??HERO),hp:c.currentHP,maxHp:maxHP(c),mp:c.currentMP,maxMp:maxMP(c),level:c.characterLevel,exp:c.exp,nextExp:nextLevelExp(c.characterLevel),condition:blocked??kindNames[c.injuryGrade],principal:c.protagonist,
   subtitle:c.protagonist?'固定主角 · 異界旅人':TOWNS[homeOf(g,c.id)].name+'的夥伴',
   stats:[...attributeKeys.map(label=>({label:attributesZh[label],value:c.attributes[label]})),{label:'可用點數',value:c.freePoints},{label:'修練總等級',value:trainingLevel(c)},{label:'創傷',value:c.traumaLoad}],
   talents:c.talentIds.map(id=>({id,title:talents[id].name})),
   equipment:inventory.map(eqCard),
   equipmentSlots:slots,proficiencies:proficiencyCards(c),learnedSkills:c.learned.filter(id=>skills[id]).map(abilityCard),memories:[...(g.memories?.[c.id]??[])],actions:ops};
 });
 const placeArt=(old:string)=>scene(town==='mossbridge'?old:townDef.art), traveling=j?'旅行中，抵達後才可使用城鎮服務':undefined;
 const recruit:UiService={title:townDef.services.recruit!,lead:'留意夥伴的戰鬥方式；受聘永久加入，沒有續約期限。',image:placeArt('recruit'),cards:RECRUITS.filter(p=>(p.town??'mossbridge')===town).map(p=>({id:p.id,title:p.name,image:pic(p.id),description:p.line,facts:[{label:'一次招募',value:`${p.cost} 銀幣`},{label:'基礎生命',value:p.hp}],actions:[act('recruit','永久招募',{offer:p.id},{disabledReason:traveling??(g.offers.includes(p.id)?'已受聘':g.gold<p.cost?'銀幣不足':undefined),confirm:`付 ${p.cost} 銀幣，招募 ${p.name} 成為永久夥伴。`})]}))};
 const buyOffers:UiShopOffer[]=merchandise(town).filter(id=>ITEMS[id]&&(!(ITEMS[id]?.kind==='gear')||equipment[id])).map(id=>{
  const d=ITEMS[id]!,q=quote(g,id,sim),maxQuantity=Math.min(20,q.stock??20,Math.floor(g.gold/q.total));
  return {id,title:d.name,image:itemArt(d.art),...(d.kind==='gear'?{quality:'普通'}:{}),section:tradeSection(id),subtitle:d.kind==='gear'?(equipment[id]!.slots.length===2?'雙手':equipment[id]!.slots.map(k=>slotText[k]).join('、')):'消耗品',
   unitPrice:q.total,maxQuantity,owned:townCount(g,id),facts:[...(d.kind==='gear'?eqFacts(equipment[id]!):[]),{label:'庫存',value:q.stock??'常備'}],
   action:act('buy','買入',{town,item:id,quantity:1,version:q.version,expires:q.expiresAt,unit:q.total},{disabledReason:traveling??(q.stock===0?'售完':maxQuantity<=0?'銀幣不足':undefined)})};
 });
 const sellOffers:UiShopOffer[]=ownStock(g).filter(i=>sellPrice(i.definition)>0).map(i=>{
   const d=ITEMS[i.definition]!;
   return {id:i.id,title:identifiedTitle(i),image:itemArt(d.art),...(d.kind==='gear'?eqCard(i):{}),section:tradeSection(i.definition),unitPrice:sellPrice(i.definition),maxQuantity:i.quantity,owned:i.quantity,
     action:act('sell','賣出',{itemId:i.id,quantity:1,version:i.version},{disabledReason:traveling})};
 });
 const shop:UiService={title:townDef.services.shop!,lead:TOWN_IDENTITIES[town].shop+' 買進的物品會進本鎮城庫。',image:placeArt('shop'),cards:[],shop:{silver:g.gold,buy:buyOffers,sell:sellOffers}};
 const jobPricing=localJobs(g);
 const jobDetails=(k:keyof typeof jobsName)=>`${jobPricing.duration[k]/1000} 秒，${jobPricing.costs[k]} 銀幣`;
 const heal:UiService={title:townDef.services.heal!,lead:'恢復生命與療傷不同。照護中的人物暫時留在城鎮。',image:placeArt('clinic'),cards:all.map(c=>({id:c.id,title:c.name,image:pic(g.portraits[c.id]??HERO),description:injuryWarning(c).reason,
  actions:(['HP','MP','INJURY'] as const).map(kind=>act('job',jobsName[kind],{character:c.id,kind,ability:''},{detail:jobDetails(kind),confirm:'療程開始即支付，完成前不可出征或接受其他服務。',
   disabledReason:traveling??statusOf(g,c.id)??(g.gold<jobPricing.costs[kind]?'銀幣不足':kind==='HP'&&c.currentHP===maxHP(c)?'生命已滿':kind==='MP'&&c.currentMP===maxMP(c)?'魔力已滿':kind==='INJURY'&&!c.traumaLoad?'沒有待處理的傷勢':undefined)}))}))};
 const knownPlace=(id:string)=>{const loc=worldNode(id);return !!loc&&known(g.facts,loc);};
 const localKnowledge=(source:typeof skillAccess[string])=>source?.kind==='mentor'?source.towns.includes(town):source?.kind==='book'&&townCount(g,source.itemId)>0;
 const studyCards=Object.entries(skillAccess).map(([id,source]):UiCard=>{
  const card=abilityCard(id),local=localKnowledge(source);
  const disclosed=source.kind==='book'&&knownPlace(source.region);
  const knownTeachers=source.kind==='mentor'?source.towns.filter(knownPlace).map(t=>TOWNS[t].name):[];
  const learned=all.filter(c=>c.learned.includes(id)).map(c=>c.name);
  const sourceLabel=source.kind==='mentor'?(knownTeachers.join('、')||'尚未發現導師')
   :source.kind==='book'?(disclosed?`${REGIONAL_INFO[source.region].name}・${MONSTERS[source.monster]?.name??'當地怪物'}`:'在未勘查區域'):'後續章節開放';
  return {...card,section:skillFamily(skills[id]!.domain),sourceLabel,...(source.kind==='future'?{}:{sourceKind:source.kind}),
   description:[card.description,disclosed?source.note:undefined].filter(Boolean).join(' '),
   facts:[...(card.facts??[]),{label:'已習得',value:learned.join('、')||'尚無'},
    ...(source.level>1?[{label:'角色等級',value:'Lv.'+source.level}]:[]),
    {label:'取得途徑',value:sourceLabel},
    ...(local?[{label:'研習費用與時間',value:jobDetails('LEARN')}]:[]),
    ...(source.kind==='book'?[{label:'本鎮技能書',value:townCount(g,source.itemId)}]:[]),
   ],
   actions:local?all.map(c=>act('job',`由 ${c.name} 研習`,{character:c.id,kind:'LEARN',ability:id},{
    disabledReason:traveling??statusOf(g,c.id)??trainingReason(g,c,id)??(g.gold<jobPricing.costs.LEARN?'銀幣不足':undefined),
    confirm:source.kind==='book'?'開始研習時消耗一本技能書及學費。學成只獲得知識，不會直接增加熟練度。':'這是有時長的研習，不會直接增加熟練度。',
   })):undefined,
  };
 });
 const learnLocal=studyCards.filter(c=>localKnowledge(skillAccess[c.id]));
 const learn:UiService={title:townDef.services.learn!,lead:'先找本鎮導師，或研讀城庫已有的技能書。習得後在戰鬥或探索中完成施法，才會增加熟練度。',image:placeArt('study'),cards:learnLocal,learn:{local:learnLocal,catalog:studyCards}};
 const bag:UiService={title:'本鎮城庫',image:scene('shop'),lead:`顯示 ${townDef.name} 城庫。旅行只帶隨身裝備，物資與未同行者留在原處。未鑑定裝備可請商人辨識。`,cards:ownStock(g).map(i=>{
  const d=ITEMS[i.definition]!,def=equipment[i.definition],identify=def?identifyAction(g,i):undefined;
  const book=knowledgeBooks.find(b=>b.itemId===i.definition);
  return {id:i.id,title:d.name,image:itemArt(d.art),icon:'item',...(def?eqCard(i):{}),
   section:d.kind==='gear'?'城庫裝備':d.kind==='supply'?'補給':d.kind==='book'?'技能書':'材料與任務物品',
   subtitle:`${i.quantity} 件 · ${d.grams} g／件`,
   ...(book?{description:'在城鎮的技能與學習頁可研讀，一本書供一名角色學習。查看所需等級與前置後再使用。'}:{}),
   actions:[...(identify?[identify]:def?all.map(c=>act('equip',`給 ${c.name} 裝備`,{character:c.id,itemId:i.id},{disabledReason:traveling??statusOf(g,c.id)??equipReason(c,i.definition)??undefined,confirm:'替換下來的裝備會回到本鎮城庫。'})):[]),
    ...(d.kind!=='quest'&&d.price>0?[act('sell','出售',{itemId:i.id,quantity:1,version:i.version},{disabledReason:traveling,confirm:`每件可得 ${sellPrice(i.definition)} 銀幣。`,fields:[{key:'quantity',label:'件數',kind:'number',min:1,max:i.quantity,value:1}]})]:[])],
  };
 })};
 const guildUnavailable=x||j?'離開城鎮後只能查看任務；返城再到冒險者工會辦理。':undefined;
 const quests:UiService={title:townDef.name+'冒險者工會',lead:TOWN_IDENTITIES[town].guild+' '+(guildUnavailable??'在這裡接取委託、交付物資和領取報酬。'),image:placeArt('quests'),cards:QUESTS.filter(q=>(q.town??'mossbridge')===town||g.quests[q.id]?.state==='ACCEPTED').map(q=>{
  const entry=g.quests[q.id],achieved=evidenceCount(g,q.id),wrong=(q.town??'mossbridge')!==town?`請回到 ${TOWNS[q.town??'mossbridge'].name}的冒險者工會`:undefined;
  const region=q.region??(q.id==='ore'?'mine':undefined);
  const local=region?REGION_PROGRESSION[region]:undefined;
  const brief=local?(q.id===local.materialQuestId?local.turnIn:q.id.endsWith('-scout')?local.dispatch+' '+q.brief:q.brief):q.brief;
  return {id:q.id,title:q.name,description:brief,section:entry?.state==='SETTLED'?'已結算':entry?achieved>=q.qty?'可交付':'進行中':'可接取',facts:[{label:'銀幣',value:q.reward},{label:'證據',value:`${Math.min(achieved,q.qty)} / ${q.qty}`}],
   actions:entry?.state==='SETTLED'?[]:entry?[act('turn-in','驗證並領取',{quest:q.id},{disabledReason:guildUnavailable??wrong??(achieved<q.qty?'還缺少合法證據':undefined),confirm:q.policy==='TURN_IN_REQUIRED'?`交付時消耗本地城庫的 ${q.qty} 件指定物資。`:'這份報酬只能領取一次。'})]:[act('accept-quest','接取',{quest:q.id},{disabledReason:guildUnavailable??wrong})]};
 })};
 const tactics:UiService={title:'自動戰術手札',lead:'條件符合才會嘗試技藝；距離、魔力或武器不符則執行其他合法行動。',cards:all.map(c=>({id:c.id,title:c.name,image:pic(g.portraits[c.id]??HERO),description:(g.tactic[c.id]??[]).map(k=>skills[k]?.name).filter(Boolean).join(' → ')||'沿用基本戰術',
  actions:[...new Set([...c.learned,'shield-guard'])].filter(k=>skills[k]&&skills[k]!.execution!=='EXPLORATION').map(k=>{
   const rule=g.tacticConfig?.[c.id]?.[k];
   return act('edit-tactic',`設定 ${skills[k]!.name}`,{character:c.id,skill:k},{disabledReason:statusOf(g,c.id),confirm:'儲存此戰術後，會排在該人物的優先順序最前。',fields:[
    chooser('condition','觸發條件',rule?.condition??(k==='spring'?'ALLY_HP_BELOW':'MP_AT_LEAST'),choices({ALWAYS:'可用即嘗試',SELF_HP_BELOW:'自己生命低於 %',ALLY_HP_BELOW:'盟友生命低於 %',MP_AT_LEAST:'魔力至少',ENEMY_COUNT_AT_LEAST:'敵人數量至少'})),
    {key:'threshold',label:'條件門檻',kind:'number',min:0,max:100,value:rule?.value??(k==='spring'?55:skills[k]!.mp)},
    chooser('target','目標偏好',rule?.target??'CLOSEST',choices({CLOSEST:'最近的合法目標',LOWEST_HP:'生命最低',FIRST:'固定站位優先'})),
   ]});
  })}))};
 const ds=destinations(g),form={slots:g.formation,swap:x||j?undefined:act('swap','交換位置',{})};
 const prep={description:'從地圖翻到手札，選定目的地、目標和補給，就能查看預估出征及返城時間。',facts:[{label:'隊伍',value:g.formation.filter(Boolean).length},{label:'本地乾糧',value:townCount(g,'ration')}],
  destinations:ds,actions:ds.filter(d=>d.depart).map(d=>d.depart!),risk:'實際遭遇、休整及救援會改變預估；正常時間始終 1:1。'};
 const visibleRegions=regionIds.filter(id=>findWorldRoute(g.facts,town,id)||x?.plan.dungeonId===id);
 const regionMaps=Object.fromEntries(visibleRegions.map(id=>[id,siteGraph(g,id)]));
 const estimate=timing(t);
 let trip:UiTrip|undefined;
 if(x){
  const id=x.plan.dungeonId,n=x.currentNodeId?graphNode(x.currentNodeId):undefined;
  const grid=Array.from({length:9},(_,i)=>x.plan.formationSnapshot.find(p=>p.row*3+p.column===i)?.characterId??null);
  const segment=x.segment;
  const transit=worldTransitAt(x,sim);
  const currentBattle=g.battle?.status==='ACTIVE'?g.battle:null;
  const encountered=x.activeEncounter?MONSTERS[x.activeEncounter.monster]:undefined;
  const existing=g.logs.filter(l=>!g.storyExpedition||!l.text.match(/^(隊伍遭遇魔物，勘查暫停。|隊伍結束交戰。)$/));
  const battleInProgress:import('../ui/model').UiLogEntry|undefined=currentBattle?{
   id:currentBattle.id+':recap',time:showTime(currentBattle.startedAt),kind:'battle',text:(n?.name??'探索途中')+'・交戰中',
   battleRecap:buildBattleJournal(currentBattle,encountered?{enemyName:encountered.name}:undefined),
  }:undefined;
  const place=transit?([transit.at,...(transit.at===transit.next?[]:[transit.next])].map(id=>worldNode(id)?.name??id).join(' → ')):segment?.to==='town'?`前往 ${TOWNS[isTown(x.plan.originTownId)?x.plan.originTownId:town].name}`:n?.name??REGIONAL_INFO[id].name+'外圍路線';
  trip={title:REGIONAL_INFO[id].name,status:x.retreatLocked?'強制撤退／'+activeName[x.status]:activeName[x.status],elapsed:showTime(Math.max(0,sim-x.plan.departureSimMs)),location:place,
   art:scene(n?.id==='mine.n01'?'mine-entry':n?.art==='mine-lift'?g.facts.ElevatorRepaired?'lift-repaired':'lift-broken':n?.art??REGIONAL_INFO[id].art),
   progress:transit?.progress??(segment?Math.max(0,Math.min(100,Math.round((sim-segment.startedAt)*100/(segment.dueAt-segment.startedAt)))):x.status==='EXPLORING'&&x.visit?Math.max(0,Math.min(100,Math.round((x.visit.elapsedMs+Math.max(0,sim-x.at))*100/x.visit.durationMs))):undefined),
   progressLabel:segment?'本段路程':x.status==='EXPLORING'?'本節點勘查':undefined,activity:activeName[x.status],danger:REGIONAL_INFO[id].hazard,timing:estimate.timing,returnPath:estimate.path,
   returnReason:x.abortReason?reason[x.abortReason]:x.blockedReason??undefined,partyIds:x.plan.partyCharacterIds,
   supply:[{label:'在途負重',value:`${weight(g,x.plan.expeditionId)} / ${capacity(g)} g`},{label:'護送預留',value:`${rescueReserve(g)} g`},{label:'乾糧',value:count(g,'EXPEDITION_SUPPLY','ration',x.plan.expeditionId)},{label:'繃帶',value:count(g,'EXPEDITION_SUPPLY','bandage',x.plan.expeditionId)},{label:'未入庫貨物',value:goodsIn(g,'EXPEDITION_CARGO',undefined,x.plan.expeditionId).map(i=>ITEMS[i.definition]!.name+' ×'+i.quantity).join('、')||'無'}],
   items:[...goodsIn(g,'EXPEDITION_SUPPLY',undefined,x.plan.expeditionId),...goodsIn(g,'EXPEDITION_CARGO',undefined,x.plan.expeditionId)].map(stack),
   formation:{slots:grid},recent:[...existing.slice(battleInProgress?-23:-24),...(battleInProgress?[battleInProgress]:[])],safeReturn:act('safe-return','請求安全返程',{expedition:x.plan.expeditionId},{confirm:'停止新深入目標。隊伍會等到可轉向的位置再沿實體路線返城。',danger:true,disabledReason:x.retreatLocked?'已進入強制返城':x.returnRequested?'已接收返程請求':undefined})};
 }else if(j){
  const a=journeyPosition(j,sim),anchor=t.trustedWallUtcMs+(j.arrivesAt-t.admittedTargetSimMs);
  trip={title:`前往 ${TOWNS[j.to].name}`,status:'城鎮間旅行',elapsed:showTime(Math.max(0,sim-j.departedAt)),location:worldNode(a.at)?.name??TOWNS[j.from].name,art:scene(worldNode(a.at)?.art??townDef.art),progress:a.progress,progressLabel:'本段路程',activity:'沿已確認的舊道步行',partyIds:j.party,recent:[],returnPath:j.route.nodes.slice(j.route.nodes.indexOf(a.at)).map(n=>worldNode(n)!.name),timing:{departedAtUtcMs:t.trustedWallUtcMs+j.departedAt-t.admittedTargetSimMs,remaining:range(a.remainingMs),...(t.pendingTimeDecision?{uncertainty:'等待確認時鐘'}:{eta:range(anchor)})}};
 }
 const s=g.settlement,decision=t.pendingTimeDecision;
 const receipt=s&&Object.values(g.receipts).find(r=>r.type==='settlement'&&r.entity===s.expeditionId);
 const arrived=receipt&&!decision?localStamp(t.trustedWallUtcMs+receipt.at.simMs-t.admittedTargetSimMs):undefined;
 const faces:Partial<Record<import('./world').TownId,Record<string,string>>>={
  mossbridge:{recruit:'npc-captain',shop:'npc-merchant',heal:'npc-healer',learn:'npc-mentor',quests:'npc-clerk'},
  'willow-village':{recruit:'npc-willow-guide',shop:'npc-willow-healer',heal:'npc-willow-healer',learn:'npc-willow-elder',quests:'npc-willow-elder'},
  ferrytown:{recruit:'npc-ferry-warden',shop:'npc-ferry-smith',heal:'npc-ferry-warden',learn:'npc-ferry-mentor',quests:'npc-ferry-warden'},
 } as const;
 const withHost=(service:UiService,key:string):UiService=>{const f=faces[town]?.[key];return f?{...service,cards:[...service.cards,{id:'service-host:'+key,title:service.title,image:pic(f),subtitle:TOWNS[town].name+'・在地服務'}]}:service;};

 const recovery=decision?{title:'確認離線時間',description:decision.reason==='BACKWARD'?'系統時間往回走了；已保存的成果不會被更動。':'偵測到很長的時間差。待你確認才會計入。',facts:[{label:'待確認時間',value:showTime(decision.proposedElapsedMs)}],
  actions:[...(decision.reason==='SUSPICIOUS_FORWARD'?[act('clock-confirm','承認這段時間',{id:decision.decisionId})]:[]),act('clock-reanchor','略過這段未確認的時間',{id:decision.decisionId},{confirm:'只略過這段未承認時間，既有進度不會倒退。'})]}:
  t.admittedTargetSimMs>sim?{title:'離線推進中',description:'只顯示已寫入本機的結果。',busy:true,facts:[{label:'待補時間',value:showTime(t.admittedTargetSimMs-sim)}]}:undefined;
 const chronicle:UiCard[]=Object.entries(g.facts).flatMap(([id])=>{
  if(id==='ElevatorRepaired')return [{id,title:'永久開通：舊升降梯',description:'礦坑可採有實際移動時間的雙向捷徑。',image:scene('lift-repaired')}];
  if(id==='BossFirstDefeated'||id.endsWith(':GuardianDefeated'))return [{id,title:'首領手記',description:id==='BossFirstDefeated'?'已首次擊敗礦巢巨甲蟲。':(REGIONAL_INFO[id.split(':')[0] as RegionId]?.name??'異界區域')+'首領已擊敗。'}];
  if(id.startsWith('world-survey:'))return [{id,title:'勘查紀事',description:(REGIONAL_INFO[id.split(':')[1] as RegionId]?.name??'邊境')+'的道路已記入手札。'}];
  if(id.startsWith('seen:')){const mid=id.slice(5),m=MONSTERS[mid];if(m)return [{id,title:m.name,image:monsterArt(mid),description:enemyProfiles[mid as ExpandedEnemyId]?.hint??'已在戰鬥日誌中記下這種生物。'}];}
  return [];
 });
 return {...base,titleActions:windowState==='title'?[act('continue-game','繼續手札',{})]:[],worldDay:`世界第 ${worldDayIndex(sim)+1} 日`,currency:`${g.gold} 銀幣`,saveStatus:banner??'已保存本機',offlineStatus:'無帳號；世界與存檔保存在此裝置',
  town:{name:townDef.name,identity:{id:town,tag:TOWN_IDENTITIES[town].tag,specialties:TOWN_IDENTITIES[town].specialties.flatMap(id=>{const item=ITEMS[id];return item&&merchandise(town).includes(id)?[{name:item.name,image:itemArt(item.art)}]:[];})},art:scene(townDef.art),lead:townDef.lead,summary:[{label:'下一步',value:x?'查看目前遠征':j?'查看旅行進展':!g.archive.length&&town==='mossbridge'?'第一次可先勘查曬穗原野，路程比礦坑短。':'可先看返城戰報、補給，再規劃下一趟。'}],jobs:Object.values(g.jobs).filter(j=>j.state==='STARTED'&&homeOf(g,j.character)===town).map(j=>({id:j.id,title:`${g.characters[j.character]?.name}・${jobsName[j.kind]}`,subtitle:`剩下 ${showTime(Math.max(0,j.finish-sim))}`}))},
  services:{recruit:withHost(recruit,'recruit'),shop:withHost(shop,'shop'),heal:withHost(heal,'heal'),learn:withHost(learn,'learn'),bag,quests:withHost(quests,'quests'),tactics},people,formation:form,worldMap:worldGraph(g,ds,sim),regionMaps,dungeonMap:regionMaps.mine,prep,trip,
  settlement:s?{id:s.settlementId,title:'返城結算',image:scene('return'),returnedItems:reportStacks(s.returned),lostItems:reportStacks(s.lost),subtitle:reason[s.endReason],description:`${s.outcome==='FULL_SUCCESS'?'完成目標':s.outcome==='PARTIAL_SUCCESS'?'部分達成':'撤退終結'}。已將返城物資收進城庫，不會再發一次。`,facts:[...(arrived?[{label:'實際返城',value:arrived}]:[]),{label:'遠征地點',value:REGIONAL_INFO[s.regionId??'mine'].name},{label:'耗時',value:showTime(s.elapsedMs)},{label:'經過',value:s.traveled.map(id=>graphNode(id).name).join('、')||'區域外'},{label:'帶回',value:s.returned.join('、')||'無'},{label:'遺失',value:s.lost.join('、')||'無'},{label:'傷員',value:s.downedRecords.length}]}:undefined,
  commandResults:t.commands.slice(-15).flatMap(c=>c.status==='DURABLE_PENDING'?[]:[{intentId:c.intentId,status:c.status==='COMMITTED'?'committed' as const:'rejected' as const,message:String(c.resultOrReason??'操作結束')}]),
  archive:g.archive.map(r=>({id:r.expeditionId,title:`${REGIONAL_INFO[r.regionId??'mine'].name} · ${reason[r.endReason]}`,subtitle:showTime(r.elapsedMs),entries:r.logs})),chronicle,recovery,
 };
}
export const PROTOTYPE_CONTENT=CONTENT;
