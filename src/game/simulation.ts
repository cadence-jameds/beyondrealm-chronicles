import {REGION_PROGRESSION,regionalEncounterPool} from './region-progression';
import {rollKnowledgeBook} from './skill-access';
import {rollGearDrop,type GearRoll} from '../rules/gear-loot';
import {entityId, type Canonical, type EventDraft, type EventEffects, type LogicalOrderKey, type Reducers, type Registry} from '../kernel';
import {advance,depart,finishBattle,forceDowned,graphNode,makePlan,requestReturn,type CargoPolicy,type Depth,type ExpeditionContext,type ExpeditionEffect,type Policy,type Purpose,type RoutePreference,type Transition} from '../expedition';
import {createCharacter,maxHP,maxMP,recordUse,grantExp,allocateEncounterExp,startBattle,stepBattle,requestBattleWithdrawal,skills,expandedSkills,enemyProfiles,monsterSkills,type ExpandedEnemyId,type TacticRule, RULES_VERSION} from '../rules';
import {HERO,ITEMS,MONSTERS} from './content';
import {acceptQuest, addItem, available, buy, beginJourney,changeStat, count, currentTown, identifyGear, equipOwned, finishJourney,finishJob,storageHolder, goodsIn, questDef, moveUnits, record, recruit, requireRule, sell, startJob, transfer, turnInQuest, unequipOwned, validateGame, type Game, type GameReport, type Job} from './town';
import {buildBattleRecap} from './battle-recap';
import type {UiLogEntry} from '../ui/model';
import {findWorldRoute,isRegion,isTown,TOWNS,REGIONAL_INFO,type RegionId} from './world';
const ARGS='prototype-args-v1', EVENT='prototype-event-v1';
export const VERSION_RULE=RULES_VERSION;
const commandKey={
 'recruit':{offer:'s'},'buy':{item:'s',quantity:'n',version:'n',expires:'n',unit:'n'},'sell':{itemId:'s',quantity:'n',version:'n'},
 'identify-gear':{itemId:'s',version:'n'},
 'equip':{character:'s',itemId:'s'},'unequip':{character:'s',itemId:'s'},'stat':{character:'s',attribute:'s'},'job':{character:'s',kind:'s',ability:'s'},
 'accept-quest':{quest:'s'},'turn-in':{quest:'s'},'swap':{from:'n',to:'n'},'add-member':{character:'s'},'remove-member':{character:'s'},
 'set-tactic':{character:'s',skill:'s',priority:'s'},
 'depart':{depth:'s',route:'s',purpose:'s',policy:'s',cargo:'s',rations:'n',bandages:'n',potions:'n',tools:'n',shortcut:'b'},
 'safe-return':{expedition:'s'},'travel':{town:'s'},
 'edit-tactic':{character:'s',skill:'s',condition:'s',threshold:'n',target:'s'},
} as const;
function obj(v:Canonical):Record<string,Canonical>|null{return v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,Canonical>:null;}
const shapes=(v:Canonical,shape:Record<string,string>)=>{const o=obj(v);return Boolean(o&&Object.keys(o).length===Object.keys(shape).length&&Object.keys(shape).every(k=>Object.hasOwn(o,k)&&(shape[k]==='s'?typeof o[k]==='string':shape[k]==='n'?Number.isSafeInteger(o[k]):typeof o[k]==='boolean')));};
export const registry:Registry={
 rulesetVersion:VERSION_RULE,maxEventsPerTimestamp:8192,maxImmediateChainDepth:4096,
 commands:Object.fromEntries(Object.entries(commandKey).map(([type,shape])=>[type,{argsSchemaVersion:ARGS,acceptsArgs:(a:Canonical)=>shapes(a,shape)||(type==='depart'&&(shapes(a,{...shape,region:'s'})||shapes(a,{...shape,region:'s',edition:'s'})))||(type==='buy'&&shapes(a,{...shape,town:'s'}))}])),
 events:{
 'expedition-due':{phase:10,payloadSchemaVersion:EVENT,acceptsPayload:a=>shapes(a,{id:'s',revision:'n'})},
 'battle-due':{phase:10,payloadSchemaVersion:EVENT,acceptsPayload:a=>shapes(a,{id:'s',revision:'n'})},
 'town-job-due':{phase:20,payloadSchemaVersion:EVENT,acceptsPayload:a=>shapes(a,{id:'s'})},
 'town-arrive':{phase:10,payloadSchemaVersion:EVENT,acceptsPayload:a=>shapes(a,{id:'s'})},
 },
};
export {ARGS};
function draft(type:string,dueSimMs:number,id:string,payload:Canonical,origin:string,phase:10|20=10):EventDraft{
 return {dueSimMs,phase,sourceId:id,eventType:type,payload,payloadSchemaVersion:EVENT,causationId:origin,correlationId:id,idempotencyKey:entityId('prototype','event-effect',[type,dueSimMs,id,origin]),rulesetVersion:VERSION_RULE,rngStreamId:null};
}
export const ADVENTURE_EDITION='adventure-loot-v1' as const;
const gearRegionBand=(id:RegionId)=>Math.min(5,1+Math.floor((REGION_PROGRESSION[id].suggestedLevels[0]-1)/10));
function grantRegionXp(g:Game,party:readonly string[],pool:number,at:LogicalOrderKey,source:string,milestone:string){
 const present=party.filter(id=>g.characters[id]);
 if(!present.length)return;
 const share=allocateEncounterExp(pool,present);
 for(const id of present){
  record(g,'region-experience',source,id,at,`${milestone}:${id}`);
  g.characters[id]=grantExp(g.characters[id]!,share[id]!);
 }
}
export function fieldSkillsFor(g:Game,ids:readonly string[]):Readonly<Record<string,readonly string[]>>{
 return Object.fromEntries(ids.flatMap(id=>{
  const learned=g.characters[id]?.learned.filter(key=>skills[key]?.execution==='EXPLORATION')??[];
  return learned.length?[[id,learned]]:[];
 }));
}
function planEvents(g:Game,source:string){const x=g.active,b=g.battle;
 if(b&&b.dueAt!==null)return [draft('battle-due',b.dueAt,b.id,{id:b.id,revision:b.nextOrdinal},source)];
 if(x&&x.nextDueMs!==null)return [draft('expedition-due',x.nextDueMs,x.plan.expeditionId,{id:x.plan.expeditionId,revision:x.latestDueOrdinal},source)];
 return [];
}
export function context(g:Game):ExpeditionContext{
 const x=g.active, p=x?.plan.partyCharacterIds.map(id=>g.characters[id]!)??[];
 const id=x?.plan.expeditionId;
 return {facts:Object.fromEntries(Object.keys(g.facts).map(k=>[k,true])),rations:count(g,'EXPEDITION_SUPPLY','ration',id),potions:count(g,'EXPEDITION_SUPPLY','potion',id), bandages:count(g,'EXPEDITION_SUPPLY','bandage',id), toolkits:count(g,'EXPEDITION_SUPPLY','toolkit',id),
 hpPercent:p.length?Math.min(...p.map(c=>Math.floor(c.currentHP*100/maxHP(c)))):100,
 mpPercent:p.length?Math.min(...p.map(c=>Math.floor(c.currentMP*100/Math.max(1,maxMP(c))))):100,
 engineerAvailable:p.some(c=>c.attributes.DEX>=12||(c.proficiency['magic:earth']?.level??0)>0),
 ...(x?.plan.fieldSkillSnapshot?{fieldCasters:p.filter(c=>c.lifeState==='ALIVE'&&c.currentHP>0).map(c=>({characterId:c.id,mp:c.currentMP,maxMP:maxMP(c),hp:c.currentHP,maxHP:maxHP(c)}))}:{}),
 cargoFull:weight(g,id)>=capacity(g),protectedRouteAvailable:true};
}
export function projectedCapacity(g:Game,ids:readonly string[]){
 return ids.reduce((n,id)=>{const c=g.characters[id];return n+(c&&c.lifeState==='ALIVE'&&c.currentHP>0?(c.protagonist?8000:3500)+400*c.attributes.STR:0);},0);
}
export const capacity=(g:Game)=>g.active?.plan.regionId?projectedCapacity(g,g.active.plan.partyCharacterIds):12000+4000*(g.active?.plan.partyCharacterIds.length??1);
export const rescueReserve=(g:Game)=>g.active?.plan.regionId?1000+2500*g.active.downedRecords.filter(d=>d.rescueStatus!=='RETURNED'&&d.rescueStatus!=='MISSING'&&d.rescueStatus!=='FAILED').length:1000;
function discardOverload(g:Game,k:LogicalOrderKey,source:string){
 const x=g.active;if(!x?.plan.regionId)return;
 const holder=x.plan.expeditionId;
 let excess=weight(g,holder)-Math.max(0,capacity(g)-rescueReserve(g));
 const bag=goodsIn(g,'EXPEDITION_CARGO',undefined,holder).sort((a,b)=>{const d=ITEMS[a.definition]!,e=ITEMS[b.definition]!;return Number(d.kind==='quest')-Number(e.kind==='quest')||d.price*e.grams-e.price*d.grams||(a.id<b.id?-1:1);});
 for(const i of bag){if(excess<=0)break;const def=ITEMS[i.definition]!,qty=Math.min(i.quantity,Math.ceil(excess/def.grams));transfer(g,i,qty,'LOST','field',source,k);excess-=qty*def.grams;log(g,i.id+':rescue',k.simMs,`為了護送傷員，隊伍放下 ${def.name} ×${qty}。`,'return');}
 if(excess>0){
  // Rescue outranks ordinary supplies; retain one emergency bandage if possible.
  for(const itemId of ['toolkit','ration','potion','bandage'])for(const i of goodsIn(g,'EXPEDITION_SUPPLY',itemId,holder)){
   if(excess<=0)break;const def=ITEMS[itemId]!,qty=Math.min(i.quantity,Math.ceil(excess/def.grams));transfer(g,i,qty,'LOST','field',source,k);excess-=qty*def.grams;
  }
 }
 if(g.active)g.active={...g.active,cargoItemIds:goodsIn(g,'EXPEDITION_CARGO',undefined,holder).map(i=>i.id)};
}
export function weight(g:Game,id?:string){return [...goodsIn(g,'EXPEDITION_CARGO',undefined,id),...goodsIn(g,'EXPEDITION_SUPPLY',undefined,id)].reduce((n,i)=>n+(ITEMS[i.definition]?.grams??0)*i.quantity,0);}
export function showTime(ms:number){const x=Math.floor(ms/1000);return `${Math.floor(x/3600)}:${String(Math.floor(x/60)%60).padStart(2,'0')}:${String(x%60).padStart(2,'0')}`;}
function log(g:Game,id:string,t:number,text:string,kind:UiLogEntry['kind'],detail?:readonly string[],tactics?:readonly string[]){
 g.logs.push({id,time:showTime(t),text,kind,...(detail?{detail}:{}),...(tactics?{tactics}:{})});
}
function tactics(g:Game,id:string):TacticRule[]{
 const c=g.characters[id]!;
 // Only newly learned additions change default choices. An explicit order stays authoritative.
 const order=g.tactic[id]??['spring','shield-guard','ember','sword-arc','stone-sweep',...Object.keys(expandedSkills).filter(k=>c.learned.includes(k)),...c.learned.filter(k=>skills[k]?.teachDepth!==undefined&&skills[k]?.execution!=='EXPLORATION')];
 return order.filter(k=>Object.hasOwn(skills,k)&&(c.learned.includes(k)||k==='shield-guard')&&skills[k]!.execution!=='EXPLORATION').map(skillId=>{const rule=g.active?.plan.regionId?g.tacticConfig?.[id]?.[skillId]:undefined;if(rule)return {skillId,conditions:[rule.condition==='ALWAYS'?{kind:'ALWAYS'}:{kind:rule.condition,value:rule.value}],target:rule.target};return {skillId,conditions:skillId==='spring'?[{kind:'ALLY_HP_BELOW',value:55}]:skillId==='shield-guard'?[{kind:'ALLY_HP_BELOW',value:38}]:[{kind:'MP_AT_LEAST',value:skills[skillId]!.mp}],target:skillId==='spring'?'LOWEST_HP':'CLOSEST'};});
}
type RewardDrop=Omit<Extract<ExpeditionEffect,{type:'DROP'}>,'itemId'>&{itemId:string;gearRoll?:GearRoll};
function applyDrop(g:Game,e:RewardDrop,k:LogicalOrderKey){
 const x=g.active!, holder=x.plan.expeditionId, def=ITEMS[e.itemId]!;
 record(g,'drop-roll',e.id,e.itemId,k,e.occurrenceId+':'+e.itemId);
 const loot=addItem(g,e.itemId,e.quantity,'SCENE_LOOT',e.occurrenceId,e.id);
 if(e.gearRoll)loot.gearRoll=e.gearRoll;
 if(x.plan.lootEdition===ADVENTURE_EDITION)loot.adventureOrigin={expeditionId:holder,region:x.plan.dungeonId,party:[...x.plan.partyCharacterIds]};
 const reserve=rescueReserve(g);
 let available=Math.max(0,capacity(g)-weight(g,holder)-reserve);
 const tier=(id:string)=>{const d=ITEMS[id]!;return x.plan.cargoPolicy==='PRIORITIZE_MISSION'&&d.kind==='quest'?10000:Math.floor(d.price*1000/d.grams);};
 if(available<def.grams*e.quantity&&(x.plan.cargoPolicy==='PRIORITIZE_VALUABLE'||x.plan.cargoPolicy==='PRIORITIZE_MISSION')){
  for(const candidate of goodsIn(g,'EXPEDITION_CARGO',undefined,holder).sort((a,b)=>tier(a.definition)-tier(b.definition)||(a.id<b.id?-1:1))){
   if(available>=def.grams*e.quantity)break;
   if(ITEMS[candidate.definition]?.kind==='quest'||tier(candidate.definition)>=tier(e.itemId))continue;
   const grams=ITEMS[candidate.definition]!.grams;
   const drop=Math.min(candidate.quantity,Math.ceil((def.grams*e.quantity-available)/grams));
   transfer(g,candidate,drop,'LOST','field',e.id,k);
   available+=drop*grams;
   log(g,`${e.id}:left:${candidate.id}`,e.at,`依貨物方針放下 ${ITEMS[candidate.definition]!.name} ×${drop}。`,'loot');
  }
 }
 const qty=Math.min(Math.floor(available/def.grams),e.quantity);
 if(qty>0)transfer(g,loot,qty,'EXPEDITION_CARGO',holder,e.id,k);
 g.active={...x,cargoItemIds:goodsIn(g,'EXPEDITION_CARGO',undefined,holder).map(i=>i.id)};
 log(g,e.id,e.at,qty?`拾取 ${def.name} ×${qty}（在途，尚未入庫）`:`找到 ${def.name}，但負重不足，留在現場。`,'loot');
}
function applyTransition(g:Game,t:Transition,k:LogicalOrderKey,source:string,additionalDrops:readonly RewardDrop[]=[]){
 g.active=t.state;let part=k.effectOrdinal;
 for(const e of [...t.effects,...additionalDrops]){
  const order={...k,effectOrdinal:++part};
  switch(e.type){
  case 'LOG':
   log(g,e.id,e.at,e.text,e.kind==='safety'?'return':e.kind==='battle'?'battle':e.kind==='fact'?'world':'explore');break;
  case 'WORLD_FACT':
   if(!g.facts[e.key]){const f={id:e.id,key:e.key,at:order};g.facts[e.key]=f;record(g,'world-fact',source,e.key,order,e.key);
   if(t.state.plan.lootEdition===ADVENTURE_EDITION&&(e.key==='BossFirstDefeated'||e.key.endsWith(':GuardianDefeated'))){
    const region=t.state.plan.dungeonId,pool=REGION_PROGRESSION[region].xp.firstGuardianPool;
    grantRegionXp(g,t.state.plan.partyCharacterIds,pool,order,source,'guardian:'+region);
    log(g,e.id+':xp',e.at,`隊伍因首領首勝獲得 ${pool} 點經驗，依參戰名單分配。`,'world');
   }
   if(t.state.plan.regionId&&(e.key==='ElevatorRepaired'||e.key==='BossFirstDefeated'||e.key.endsWith(':GuardianDefeated')))for(const id of t.state.plan.partyCharacterIds){const ms=(g.memories??={})[id]??=[];ms.push(e.key==='ElevatorRepaired'?'參與修復邊境礦坑的舊升降梯。':`參與 ${REGIONAL_INFO[t.state.plan.regionId??'mine'].name} 的首領首勝。`);g.memories[id]=ms;}}break;
  case 'DROP':applyDrop(g,e,order);break;
  case 'FIELD_SKILL_COST':{
   const c=g.characters[e.characterId];
   requireRule(c?.lifeState==='ALIVE'&&c.currentHP>0&&c.learned.includes(e.skillId)&&c.currentMP>=e.mp,'探索法術沒有合規行動者或魔力');
   c.currentMP-=e.mp;record(g,'field-skill-cost',e.id,c.id,order,e.id);
   log(g,e.id,e.at,`${c.name} 為「${skills[e.skillId]!.name}」投入 ${e.mp} MP。`,'explore');break;
  }
  case 'FIELD_SKILL_COMPLETE':{
   const c=g.characters[e.characterId];
   requireRule(c?.lifeState==='ALIVE'&&c.currentHP>0&&c.learned.includes(e.skillId),'探索法術的施法者不再可用');
   const use=recordUse(c,e.domain),updated=use.character;
   if(e.restoreHP)updated.currentHP=Math.min(maxHP(updated),updated.currentHP+e.restoreHP);
   if(e.restoreMP)updated.currentMP=Math.min(maxMP(updated),updated.currentMP+e.restoreMP);
   g.characters[c.id]=updated;record(g,'field-skill-complete',e.id,c.id,order,e.id);
   if(use.deltaQ>0)record(g,'proficiency',e.id,c.id,order,e.id);
   break;
  }
  case 'USE_SUPPLY':
   moveUnits(g,'EXPEDITION_SUPPLY',e.itemId,e.quantity,'CONSUMED','field',e.id,order,t.state.plan.expeditionId);break;
  case 'DOWNS':
   for(const id of e.characterIds)record(g,'downed',e.id,id,order,`${e.id}:${id}`);
   if(e.first)record(g,'retreat-lock',e.id,t.state.plan.expeditionId,order,t.state.plan.expeditionId);
   discardOverload(g,order,e.id);
   break;
  case 'RECOVERY':
   const writeStory=g.storyExpedition===t.state.plan.expeditionId;
   if(e.mode==='POTION'){
    const target=e.characterIds.map(id=>g.characters[id]).filter((c):c is NonNullable<typeof c>=>!!c&&c.lifeState==='ALIVE'&&c.currentHP>0).sort((a,b)=>a.currentHP*maxHP(b)-b.currentHP*maxHP(a)||(a.id<b.id?-1:1))[0];
    if(target){
     const before=target.currentHP;target.currentHP=Math.min(maxHP(target),target.currentHP+30);
     if(writeStory&&target.currentHP>before)log(g,e.id+':recovery',e.at,`${target.name} 在途中喝下回復藥水，回復 ${target.currentHP-before} 點生命（${before} → ${target.currentHP}／${maxHP(target)}）。`,'explore');
    }
    break;
   }
   const restored:string[]=[];
   for(const id of e.characterIds){
    const c=g.characters[id];if(!c||c.lifeState!=='ALIVE')continue;
    const hp=c.currentHP,mp=c.currentMP;
    if(e.mode==='FIELD_MP'){c.currentMP=Math.min(maxMP(c),c.currentMP+1);continue;}
    if(e.mode==='REST'){c.currentHP=Math.min(maxHP(c),c.currentHP+6);c.currentMP=Math.min(maxMP(c),c.currentMP+5);}
    else if(e.mode==='PROTECTED'){if(c.protagonist)c.currentHP=Math.max(c.currentHP,1);}
    else c.currentHP=Math.max(c.currentHP,1);
    if(writeStory&&(c.currentHP>hp||c.currentMP>mp)){
     restored.push(c.name+[c.currentHP>hp?`回復 ${c.currentHP-hp} 點生命（現有 ${c.currentHP}／${maxHP(c)}）`:null,c.currentMP>mp?`回復 ${c.currentMP-mp} 點魔力`:null].filter(Boolean).join('、'));
    }
   }
   if(restored.length)log(g,e.id+':recovery',e.at,(e.mode==='REST'?'隊伍停下休整。':'隊員傷勢暫時穩定。')+restored.join('；')+'。',e.mode==='REST'?'explore':'return');
   break;
  case 'START_BATTLE':{
   const encounter=e.encounter,m=MONSTERS[encounter.monster];requireRule(m,'遭遇資料未釘選');
   if(t.state.plan.regionId){
    const key='seen:'+encounter.monster;
    if(!g.facts[key])g.facts[key]={key,id:record(g,'bestiary-discovery',source,encounter.monster,order,key),at:order};
   }
   if(g.reportExpedition===t.state.plan.expeditionId){
    const name=t.state.currentNodeId?graphNode(t.state.currentNodeId).name:'探索途中';
    log(g,encounter.id+':encounter',e.at,`${name}：遭遇 ${m.name} ×${encounter.count}。`,'battle');
   }
   const profile=Object.hasOwn(enemyProfiles,encounter.monster)?enemyProfiles[encounter.monster as ExpandedEnemyId]:undefined;
   const party=t.state.plan.formationSnapshot.map(s=>({character:g.characters[s.characterId]!,row:s.row,column:s.column,tactics:tactics(g,s.characterId)}));
   const enemy=Array.from({length:encounter.count},(_,i)=>({
    ...(profile?.behavior??{naturalAttack:{domain:'weapon:unarmed' as const,range:encounter.monster==='bat'?'RANGED' as const:encounter.monster==='rat'?'MELEE_ADJACENT' as const:'MELEE_REACH' as const,dmg:{rat:6,bat:8,beetle:9,queen:18}[encounter.monster as 'rat'|'bat'|'beetle'|'queen'],durationMs:1500}}),
    character:createCharacter({id:entityId(g.saveId,'enemy',[encounter.id,i]),name:m.name+(encounter.count>1?` ${i+1}`:''),seed:g.seed,baseHP:m.hp,baseMP:profile?.recommendedMP??m.mp,...(profile?{element:profile.element}:{})}),row:Math.floor(i/3),column:i%3,
   }));
   g.battle=startBattle(party,enemy,g.seed,e.at+500,{id:encounter.id,rescueKits:count(g,'EXPEDITION_SUPPLY','bandage',t.state.plan.expeditionId),expPool:t.state.plan.lootEdition===ADVENTURE_EDITION?regionalEncounterPool(t.state.plan.dungeonId,m.exp,encounter.count,encounter.isBoss):m.exp*encounter.count});
   break;}
  case 'SETTLE':{
   const s=e.settlement, returned:string[]=[],lost:string[]=[];
   const town=isTown(t.state.plan.originTownId)?t.state.plan.originTownId:currentTown(g);
   const region=t.state.plan.regionId;
   if(region&&region!=='mine'&&s.surveyed.length&&s.termination!=='PROTAGONIST_PROTECTED_RECOVERY'){
    const key='world-survey:'+region;
    if(!g.facts[key]){const id=record(g,'world-survey',source,region,order,key);g.facts[key]={key,id,at:order};
    log(g,id,order.simMs,`遠征手札已加入 ${REGIONAL_INFO[region].name} 的可靠記錄。`,'world');}
   }
   if(region&&t.state.plan.lootEdition===ADVENTURE_EDITION&&s.surveyed.length&&s.termination!=='PROTAGONIST_PROTECTED_RECOVERY'){
    const key='adventure-survey:'+region;
    if(!g.facts[key]){
     const id=record(g,'regional-survey',source,region,order,key);g.facts[key]={key,id,at:order};
     const story=REGION_PROGRESSION[region];
     grantRegionXp(g,s.partyCharacterIds,story.xp.firstSurveyPool,order,source,key);
     log(g,id,order.simMs,`返城後，隊伍把可靠路線交進當地手札，首次勘查經驗 ${story.xp.firstSurveyPool} 分配給同行者。`,'world');
    }
   }
   for(const i of [...goodsIn(g,'EXPEDITION_CARGO',undefined,s.expeditionId),...goodsIn(g,'EXPEDITION_SUPPLY',undefined,s.expeditionId)]){
    const display=`${ITEMS[i.definition]!.name} ×${i.quantity}`;
    if(s.cargoDisposition==='RETURN'){transfer(g,i,i.quantity,'TOWN_STORAGE',storageHolder(town),s.settlementId,order);returned.push(display);}
    else {transfer(g,i,i.quantity,'LOST','field',s.settlementId,order);lost.push(display);}
   }
   if(s.termination==='PROTAGONIST_PROTECTED_RECOVERY'){
    for(const partyId of s.partyCharacterIds){
     const c=g.characters[partyId]!;
     if(!c.protagonist&&c.currentHP===0)c.lifeState='MISSING';
     if(c.protagonist)c.currentHP=Math.max(1,c.currentHP);
    }
   }
   record(g,'settlement',source,s.expeditionId,order,s.expeditionId);
   const report:GameReport={...s,...(t.state.plan.lootEdition===ADVENTURE_EDITION?{adventureEdition:ADVENTURE_EDITION}:{}),returned,lost,logs:[...g.logs]};
   g.settlement=report;g.archive=[report,...g.archive].slice(0,20);g.active=null;g.battle=null;g.logs=[];delete g.reportExpedition;delete g.storyExpedition;
   break;}
  }
 }
}
function onBattle(g:Game,order:LogicalOrderKey,source:string){
 const old=g.battle!, x=g.active!, next=stepBattle(old);
 for(const p of next.party)g.characters[p.character.id]=p.character;
 g.battle=next;
 let n=0;
 for(const line of next.logs.slice(old.logs.length)){
  const k={...order,effectOrdinal:++n};
  if(line.kind==='STARTED'&&line.mpCost!==undefined)record(g,'action-cost',source,line.runner,k,line.id);
  if(line.deltaQ&&line.domain)record(g,'proficiency',source,line.runner,k,line.id);
  if(line.exp)record(g,'experience',source,line.runner,k,line.id);
  if(line.kind!=='WAIT'&&g.reportExpedition!==x.plan.expeditionId)log(g,line.id,line.at,line.detail,'battle',[...(line.damage!==undefined?[`傷害 ${line.damage}；目標剩餘生命 ${line.targetHP??'未知'}`]:[]),...(line.mpCost!==undefined?[`消耗 MP ${line.mpCost}；剩餘 ${line.actorMP??'未知'}`]:[])],line.tacticTrace??(line.kind==='STARTED'&&line.skillId?[`${line.runner} 選擇 ${skills[line.skillId]?.name??monsterSkills[line.skillId as keyof typeof monsterSkills]?.name??line.skillId}`]:[]));
 }
 const used=old.rescueKits-next.rescueKits;
 if(used>0)moveUnits(g,'EXPEDITION_SUPPLY','bandage',used,'CONSUMED','rescue',source,order,x.plan.expeditionId);
 const down=next.downed.slice(old.downed.length).map(v=>v.characterId);
 if(down.length)applyTransition(g,forceDowned(x,order.simMs,down,context(g)),{...order,effectOrdinal:n},source);
 if(next.status!=='ACTIVE'&&g.active){
  if(g.reportExpedition===x.plan.expeditionId){
   const observed=x.activeEncounter?MONSTERS[x.activeEncounter.monster]:undefined;
   const recap=buildBattleRecap(next,observed?{enemyName:observed.name}:undefined,g.storyExpedition===x.plan.expeditionId);
   if(recap){
    const place=x.currentNodeId?graphNode(x.currentNodeId).name:'探索途中';
    const result=recap.outcome==='WON'?'取勝':recap.outcome==='RETREAT'?'撤離戰場':'緊急救援';
    g.logs.push({id:next.id+':recap',time:showTime(order.simMs),text:`${place}・${result}`,kind:'battle',battleRecap:recap});
   }
  }
  if(next.status==='WON'&&x.activeEncounter&&!x.activeEncounter.isBoss){const ev={id:source,key:x.plan.regionId&&x.plan.regionId!=='mine'?'ordinary-victory:'+x.plan.regionId:'ordinary-victory',at:{...order,effectOrdinal:n+1}};g.evidence.push(ev);record(g,'encounter-victory',source,x.activeEncounter.id,ev.at);}
  const finished=finishBattle(g.active,order.simMs,next.status,context(g));
  const rewards:RewardDrop[]=[];
  const encounter=x.activeEncounter;
  if(x.plan.lootEdition===ADVENTURE_EDITION&&encounter&&finished.effects.some(v=>v.type==='DROP'&&v.occurrenceId===encounter.id)){
   const region=x.plan.dungeonId;
   const gear=rollGearDrop({seed:g.seed,saveId:g.saveId,sourceId:encounter.id,ordinal:1,depth:graphNode(encounter.nodeId).depth,regionBand:gearRegionBand(region),source:encounter.isBoss?'guardian':'encounter'});
   if(gear)rewards.push({type:'DROP',itemId:gear.definition,gearRoll:gear.roll,id:entityId(g.saveId,'adventure-equipment',[encounter.id,gear.roll.id]),occurrenceId:encounter.id,quantity:1,at:order.simMs});
   if(!encounter.isBoss){
    const book=rollKnowledgeBook({worldSeed:g.seed,saveId:g.saveId,occurrenceId:encounter.id,region,monster:encounter.monster});
    if(book)rewards.push({type:'DROP',itemId:book.itemId,id:entityId(g.saveId,'adventure-book',[encounter.id,book.itemId]),occurrenceId:encounter.id,quantity:1,at:order.simMs});
   }
  }
  g.battle=null;applyTransition(g,finished,{...order,effectOrdinal:n+2},source,rewards);
 }
}
const asStr=(v:Canonical|undefined)=>typeof v==='string'?v:'';
const asNum=(v:Canonical|undefined)=>typeof v==='number'?v:-1;
function guardedValue<T extends string>(v:string,set:readonly T[]):T{requireRule(set.includes(v as T),'選項無效');return v as T;}
export const reducers:Reducers<Game>={
 event(g,e,k):EventEffects<Game>{
  const p=obj(e.payload)!, id=asStr(p.id);
  if(e.eventType==='town-arrive')return finishJourney(g,id,e.eventId,k)?{domain:g,status:'APPLIED'}:{domain:g,status:'CANCELLED',reasonCode:'JOURNEY_NOT_CURRENT'};
  if(e.eventType==='town-job-due')return finishJob(g,id,e.eventId,k)?{domain:g,status:'APPLIED'}:{domain:g,status:'CANCELLED',reasonCode:'JOB_NOT_CURRENT'};
  if(e.eventType==='battle-due'){
   if(!g.battle||g.battle.id!==id||g.battle.dueAt!==e.dueSimMs||g.battle.nextOrdinal!==p.revision)return {domain:g,status:'CANCELLED',reasonCode:'BATTLE_NOT_CURRENT'};
   onBattle(g,k,e.eventId);
  }else{
   if(!g.active||g.active.plan.expeditionId!==id||g.active.nextDueMs!==e.dueSimMs||g.active.latestDueOrdinal!==p.revision)return {domain:g,status:'CANCELLED',reasonCode:'EXPEDITION_NOT_CURRENT'};
   applyTransition(g,advance(g.active,e.dueSimMs,context(g)),k,e.eventId);
  }
  validateGame(g);return {domain:g,status:'APPLIED',events:planEvents(g,e.eventId)};
 },
 command(original,c,k){
  const g=structuredClone(original),a=obj(c.args)!, source=c.commandId;
  const id=asStr(a.character);let events:EventDraft[]=[];let message='已保存';
  try{
   switch(c.intentType){
   case 'recruit':recruit(g,asStr(a.offer),g.seed,source,k);message='已完成永久招募';break;
   case 'buy':buy(g,asStr(a.item),asNum(a.quantity),asNum(a.version),asNum(a.expires),asNum(a.unit),source,k,typeof a.town==='string'?a.town:undefined);message='已付款，物品已進入城庫';break;
   case 'sell':sell(g,asStr(a.itemId),asNum(a.quantity),asNum(a.version),source,k);message='已出售城庫物品';break;
   case 'identify-gear':identifyGear(g,asStr(a.itemId),asNum(a.version),source,k);message='已鑑定，可查看裝備詞綴';break;
   case 'equip':equipOwned(g,id,asStr(a.itemId),source,k);message='裝備已更換';break;
   case 'unequip':unequipOwned(g,id,asStr(a.itemId),source,k);message='已卸下，裝備已放回本鎮城庫';break;
   case 'stat':changeStat(g,id,asStr(a.attribute));message='屬性已提升';break;
   case 'job':{
    const kind=guardedValue(asStr(a.kind),['HP','MP','INJURY','LEARN'] as const) satisfies Job['kind'];
    const j=startJob(g,id,kind,asStr(a.ability)||null,source,k);
    events=[draft('town-job-due',j.finish,j.id,{id:j.id},source,20)];message='已開始，完成前該角色不能出征';break;}
   case 'accept-quest':acceptQuest(g,asStr(a.quest),source,k);message='委託已接取';break;
   case 'turn-in':{
    const id=asStr(a.quest),q=questDef(id),region=q.region??(id==='ore'?'mine':undefined);
    const parcels=new Map<string,{units:number;party:readonly string[]}>();
    if(region&&REGION_PROGRESSION[region].materialQuestId===id&&q.policy==='TURN_IN_REQUIRED'){
     let remaining=q.qty;
     for(const i of goodsIn(g,'TOWN_STORAGE',q.key,storageHolder(currentTown(g)))){
      if(remaining===0)break;
      const units=Math.min(remaining,i.quantity),o=i.adventureOrigin; remaining-=units;
      if(o?.region===region){
       const old=parcels.get(o.expeditionId);
       parcels.set(o.expeditionId,{units:(old?.units??0)+units,party:o.party});
      }
     }
    }
    turnInQuest(g,id,source,k);
    if(region)for(const [trip,p] of parcels)grantRegionXp(g,p.party,Math.floor(REGION_PROGRESSION[region].xp.firstTurnInPool*p.units/q.qty),k,source,'material:'+region+':'+trip);
    message=parcels.size?'物資已交付，經驗已分配給當初帶回樣本的隊員':'已完成交付並領取報酬';break;}
   case 'swap':{
    requireRule(!g.active&&!g.journey,'出征或旅行中隊形已鎖定');const i=asNum(a.from),j=asNum(a.to);
    requireRule(i>=0&&i<9&&j>=0&&j<9&&i!==j,'請選擇兩個不同的位置');
    [g.formation[i],g.formation[j]]=[g.formation[j]!,g.formation[i]!];break;}
   case 'add-member':{
    requireRule(!g.active&&!g.journey,'出征或旅行中隊形已鎖定');available(g,id);
    requireRule(!g.formation.includes(id)&&g.formation.filter(Boolean).length<5,'已排入或隊伍已滿');
    g.formation[g.formation.indexOf(null)]=id;break;}
   case 'remove-member':{
    requireRule(!g.active&&!g.journey&&id!==HERO&&g.formation.includes(id),'主角不得移出或隊伍已在遠征');
    g.formation[g.formation.indexOf(id)]=null;break;}
   case 'set-tactic':{
    const p=available(g,id), s=asStr(a.skill);
    requireRule((p.learned.includes(s)||s==='shield-guard')&&skills[s]?.execution!=='EXPLORATION','此技藝尚未習得或非戰鬥用途');
    const before=g.tactic[id]??[];g.tactic[id]=asStr(a.priority)==='remove'?before.filter(v=>v!==s):[s,...before.filter(v=>v!==s)];break;}
   case 'edit-tactic':{
    const p=available(g,id),skill=asStr(a.skill);requireRule(p.learned.includes(skill)||skill==='shield-guard','尚未習得這項技藝');
    const condition=guardedValue(asStr(a.condition),['ALWAYS','SELF_HP_BELOW','ALLY_HP_BELOW','MP_AT_LEAST','ENEMY_COUNT_AT_LEAST'] as const);
    const value=asNum(a.threshold);requireRule(value>=0&&value<=(condition==='ENEMY_COUNT_AT_LEAST'?9:100),'戰術門檻超出範圍');
    const target=guardedValue(asStr(a.target),['FIRST','LOWEST_HP','CLOSEST'] as const);
    ((g.tacticConfig??={})[id]??={})[skill]={condition,value,target};
    g.tactic[id]=[skill,...(g.tactic[id]??[]).filter(x=>x!==skill)];message='手札已記下戰術';break;}
   case 'travel':{
    const town=asStr(a.town);requireRule(isTown(town),'無法前往這座城鎮');
    const j=beginJourney(g,town,source,k);
    events=[draft('town-arrive',j.arrivesAt,j.id,{id:j.id},source)];
    message=`已出發前往 ${TOWNS[town].name}，沿途需要時間。`;break;}
   case 'depart':{
    requireRule(!g.active&&!g.journey,'同一時間只能有一趟遠征或旅行');const expeditionId=entityId(g.saveId,'expedition',[source]);
    const p=g.formation.flatMap((id,i)=>id?[{characterId:id,row:Math.floor(i/3),column:i%3}]:[]);
    for(const s of p){const character=available(g,s.characterId);requireRule(character.currentHP>0,'出征成員需要先治療');}
    const town=currentTown(g), region=typeof a.region==='string'?a.region:undefined;
    requireRule(region===undefined?town==='mossbridge':isRegion(region),'無效的遠征目的地');
    const dest=isRegion(region)?region:'mine';
    const route=findWorldRoute(g.facts,town,dest);requireRule(route,'此地尚未解鎖；請先勘查相鄰地區。');
    const depth=Number(asStr(a.depth));requireRule([1,2,3,4].includes(depth)&&depth<=REGIONAL_INFO[dest].deeper,'目的深度無效');
    const chosen=[['ration',asNum(a.rations)],['bandage',asNum(a.bandages)],['potion',asNum(a.potions)],['toolkit',asNum(a.tools)]] as const;
    for(const [_,n] of chosen)requireRule(Number.isSafeInteger(n)&&n>=0&&n<=24,'補給數量無效');
    requireRule(chosen.reduce((n,[id,qty])=>n+ITEMS[id]!.grams*qty,0)<=(region?projectedCapacity(g,p.map(s=>s.characterId)):12000+4000*p.length)-1000,'補給超過負重與救援預留');
    const supplies=chosen.flatMap(([d,n])=>moveUnits(g,'TOWN_STORAGE',d,n,'EXPEDITION_SUPPLY',expeditionId,source,k,storageHolder(town)));
    const newEdition=a.edition===ADVENTURE_EDITION;
    requireRule(a.edition===undefined||newEdition,'未知的遠征版本');
    const fieldSkillSnapshot=newEdition?fieldSkillsFor(g,p.map(s=>s.characterId)):{};
    const plan=makePlan({...(newEdition?{lootEdition:ADVENTURE_EDITION}:{}),...(Object.keys(fieldSkillSnapshot).length?{fieldSkillSnapshot}:{}),...(region?{regionId:dest,originTownId:town,worldRoute:route.nodes,worldLegs:route.segments,transitMs:route.totalMs}:{}),saveId:g.saveId,expeditionId,departureSimMs:k.simMs,worldSeed:g.seed,protagonistId:HERO,partyCharacterIds:p.map(s=>s.characterId),targetDepth:depth as Depth,
      routePreference:guardedValue(asStr(a.route),['LEFT','MIDDLE','RIGHT']) as RoutePreference,explorationPurpose:guardedValue(asStr(a.purpose),['RESOURCE','EXPLORE','CHALLENGE']) as Purpose,
      explorationPolicy:guardedValue(asStr(a.policy),['BREAKTHROUGH','STANDARD','THOROUGH']) as Policy,cargoPolicy:guardedValue(asStr(a.cargo),['KEEP_ALL_IF_FITS','PRIORITIZE_VALUABLE','PRIORITIZE_MISSION','RETURN_WHEN_FULL']) as CargoPolicy,
      useShortcut:a.shortcut===true,supplyManifestIds:supplies.map(i=>i.id),formationSnapshot:p,loadoutSnapshot:Object.fromEntries(p.map(s=>[s.characterId,Object.values(g.characters[s.characterId]!.equipped)])),tacticSnapshot:g.tactic},context(g).facts);
    g.active=depart(plan);if(region){g.reportExpedition=expeditionId;g.storyExpedition=expeditionId;}g.settlement=null;g.logs=[];log(g,source,k.simMs,region?`隊伍離開 ${TOWNS[town].name}，前往 ${REGIONAL_INFO[dest].name}。`:'隊伍已離開苔橋鎮，沿山徑前往礦坑。','explore');
    record(g,'depart',source,expeditionId,k);events=planEvents(g,source);message='遠征已出發';break;}
   case 'safe-return':{
    const x=g.active;requireRule(x&&x.plan.expeditionId===asStr(a.expedition),'這趟遠征已經結束');
    const before=x.latestDueOrdinal;
    applyTransition(g,requestReturn(x,k.simMs,c.intentId,context(g)),k,source);
    if(g.battle&&g.battle.status==='ACTIVE')g.battle=k.simMs<g.battle.startedAt?{...g.battle,withdrawRequestedAt:k.simMs}:requestBattleWithdrawal(g.battle,k.simMs);
    if(!g.battle&&g.active&&g.active.latestDueOrdinal!==before)events=planEvents(g,source);
    message=g.active?.retreatLocked?'已在強制返城；不會重新深入':'已接受安全返程，待下一個可轉向位置';break;}
   default:throw Error('此操作未開放');
   }
   validateGame(g);
   return {domain:g,status:'COMMITTED',result:message,events};
  }catch(e){return {domain:original,status:'REJECTED_WITH_REASON',result:e instanceof Error?e.message:'指令不合法'};}
 },
};
