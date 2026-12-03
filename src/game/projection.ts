import { type Timeline,worldDayIndex } from '../kernel';
import { NODES,EDGES,SHORTCUT } from '../expedition';
import {attributeKeys,equipment,injuryWarning,maxHP,maxMP,nextLevelExp,skills,talents,trainingLevel} from '../rules';
import {CONTENT,HERO,ITEMS,QUESTS,RECRUITS,TOWN,VERSION} from './content';
import {capacity,showTime,weight} from './simulation';
import {count,evidenceCount,goodsIn,quote,type Game} from './town';
import type {GameView,UiAction,UiChoice,UiGraph,UiPerson,UiService,UiValue} from '../ui/model';
const art=(path:string)=>`./art/${path}`;
const pic=(name:string)=>art(`portraits/${name.replaceAll('.','-')}.webp`);
const itemArt=(name:string)=>art(`items/${name}.webp`);
const scene=(name:string)=>art(`locations/${name}.webp`);
const actions=(type:string,label:string,args:Record<string,UiValue>,options:Partial<UiAction>={}):UiAction=>({type,label,args,...options});
const chooser=(id:string,label:string,value:string,options:UiChoice[])=>({key:id,label,value,options,kind:'select'} as const);
const choices=(o:Record<string,string>)=>Object.entries(o).map(([value,label])=>({value,label}));
const activeName={DEPARTING:'離開城鎮',TRAVELING:'行進中',EXPLORING:'探索中',ENCOUNTER:'自動處理遭遇',EVENT_HANDLING:'處理機關',RESTING:'休整中',DISENGAGING:'脫離危險',RESCUING:'救援中',RETURNING:'返城途中',SETTLING:'準備入城結算',COMPLETED:'遠征結束'} as const;
const reason={OBJECTIVE_DONE:'目標達成',MANUAL_RETREAT:'已請求安全返程',PARTY_MEMBER_DOWNED:'隊員倒下，強制返城',SUPPLY_SHORTAGE:'補給不足',ROUTE_BLOCKED:'無法通行',RESCUE_TERMINAL:'已進入保護救援',CARGO_FULL:'貨物空間已滿',RISK_LIMIT:'達到撤退風險門檻',TIME_LIMIT:'達到本趟行程上限'} as const;
const kindNames={NONE:'無傷勢',MINOR:'輕傷',MODERATE:'中度傷',SEVERE:'重傷',CRITICAL:'危急'} as const;
const kinds={HP:'恢復生命',MP:'恢復魔力',INJURY:'處理傷勢',LEARN:'技能研習'};
export function project(t?:Timeline<Game>,windowState:'loading'|'title'|'play'|'error'='play',banner?:string):GameView{
 const base={version:VERSION,phase:windowState,phaseMessage:banner,titleArt:scene('town')};
 if(!t){return {...base,titleActions:windowState==='title'?[actions('new-game','展開手札',{}, {confirm:'建立獨立原型存檔。你將從苔橋鎮展開第一段遠征。'})]:[]};}
 const g=t.domain,x=g.active, sim=t.simCursorMs;
 const all=Object.values(g.characters);
 const people:UiPerson[]=all.map(c=>{
  const locked=x?.plan.partyCharacterIds.includes(c.id)||!!c.recoveryJobId;
  const gear=goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id);
  const condition=c.lifeState==='MISSING'?'失蹤':c.lifeState==='DEAD'?'已逝':c.recoveryJobId?'城鎮服務中':x?.plan.partyCharacterIds.includes(c.id)?'遠征中':kindNames[c.injuryGrade];
  const opts:UiAction[]=[];
  if(!c.protagonist&&c.lifeState==='ALIVE')opts.push(actions(g.formation.includes(c.id)?'remove-member':'add-member',g.formation.includes(c.id)?'留在城鎮':'加入遠征隊形',{character:c.id},{disabledReason:x?'目前已有隊伍在遠征':undefined}));
  if(c.freePoints>0)for(const a of attributeKeys)opts.push(actions('stat',`提升 ${a}`,{character:c.id,attribute:a},{disabledReason:locked?'人物目前忙碌':undefined}));
  return {id:c.id,title:c.name,image:pic(g.portraits[c.id]??HERO),hp:c.currentHP,maxHp:maxHP(c),mp:c.currentMP,maxMp:maxMP(c),level:c.characterLevel,exp:c.exp,nextExp:nextLevelExp(c.characterLevel),condition,principal:c.protagonist,
   subtitle:c.protagonist?'固定主角 · 異界旅人':'永久夥伴',
   stats:[...attributeKeys.map(label=>({label,value:c.attributes[label]})),{label:'可用點數',value:c.freePoints},{label:'修練總等級',value:trainingLevel(c)},{label:'創傷',value:c.traumaLoad}],
   talents:c.talentIds.map(id=>({id,title:talents[id].name})),
   equipment:gear.map(i=>({id:i.id,title:equipment[i.definition]?.name??ITEMS[i.definition]!.name,image:itemArt(ITEMS[i.definition]!.art)})),
   proficiencies:Object.entries(c.proficiency).map(([id,r])=>({id,title:id,subtitle:`Lv.${r.level} · ${r.progressQ} Q`})),memories:[injuryWarning(c).reason],actions:opts};
 });
 const recruit:UiService={title:'永久夥伴',lead:'候選人不會隨開關頁面而變更；受聘後無續約期限。',image:scene('recruit'),cards:RECRUITS.map(p=>({id:p.id,title:p.name,image:pic(p.id),description:p.line,facts:[{label:'招募費用',value:`${p.cost} 銀幣`}],actions:[actions('recruit','永久招募',{offer:p.id},{disabledReason:g.offers.includes(p.id)?'已受聘':g.gold<p.cost?'銀幣不足':undefined,confirm:`支付 ${p.cost} 銀幣，招募 ${p.name} 成為永久夥伴。`})]}))};
 const shop:UiService={title:'艾索的商店',lead:'交易只使用城庫；在途貨物不能出售。基本乾糧不限販售額度。',image:scene('shop'),cards:Object.entries(ITEMS).flatMap(([id,d])=>{
  if(!d||d.kind!=='gear'&&d.kind!=='supply')return [];
  const q=quote(g,id,sim);
  return [{id,title:d.name,image:itemArt(d.art),facts:[{label:'單價',value:`${q.total} 銀幣`},{label:'重量',value:`${d.grams} g`},{label:'庫存',value:q.stock??'常備'}],
   actions:[actions('buy','購買',{item:id,quantity:1,version:q.version,expires:q.expiresAt,unit:q.total},{disabledReason:q.stock===0?'售完':g.gold<q.total?'銀幣不足':undefined,confirm:`確認品項與數量，單價 ${q.total} 銀幣。`, fields:[{key:'quantity',label:'件數',kind:'number',min:1,max:Math.min(20,q.stock??20,Math.floor(g.gold/q.total)),value:1}]})]}];
 })};
 const heal:UiService={title:'梅雅的療養所',lead:'恢復生命和處理傷勢是不同療程。尚在療養的人物不可出征。',image:scene('clinic'),cards:all.map(c=>{
  const locked=c.lifeState!=='ALIVE'||!!c.recoveryJobId||x?.plan.partyCharacterIds.includes(c.id);
  return {id:c.id,title:c.name,image:pic(g.portraits[c.id]??HERO),description:injuryWarning(c).reason,actions:(['HP','MP','INJURY'] as const).map(kind=>actions('job',kinds[kind],{character:c.id,kind,ability:''},{
    detail:kind==='HP'?'25 秒，8 銀幣':kind==='MP'?'20 秒，8 銀幣':'45 秒，18 銀幣；最多減少兩點創傷',
    confirm:'療程開始即支付，完成前角色無法接受其他服務或出征。',
    disabledReason:locked?'人物目前不可接受療程':kind==='HP'&&c.currentHP===maxHP(c)?'生命已滿':kind==='MP'&&c.currentMP===maxMP(c)?'魔力已滿':kind==='INJURY'&&!c.traumaLoad?'沒有待處理的傷勢':undefined}))};
 })};
 const learn:UiService={title:'諾瓦的研習室',lead:'沒有職業限制。學會術法後，在戰術頁設定自動使用條件。',image:scene('study'),cards:Object.entries(skills).map(([id,s])=>({id,title:s.name,image:art('abilities/'+id+'.webp'),subtitle:`${s.mp} MP · 21 銀幣 / 35 秒`,
 actions:all.map(c=>actions('job',`由 ${c.name} 研習`,{character:c.id,kind:'LEARN',ability:id},{disabledReason:c.learned.includes(id)?'已習得':c.recoveryJobId||x?.plan.partyCharacterIds.includes(c.id)||c.lifeState!=='ALIVE'?'人物目前忙碌或不可用':undefined,confirm:'支付 21 銀幣；完成後學會此技藝，不直接增加熟練度。'}))}))};
 const bag:UiService={title:'城庫與裝備',lead:'返城後，帶回的物資才會出現在這裡。裝備者不可正在遠征或療養。',cards:goodsIn(g,'TOWN_STORAGE').map(i=>{
  const d=ITEMS[i.definition]!;
  return {id:i.id,title:d.name,image:itemArt(d.art),subtitle:`${i.quantity} 件 · ${d.grams} g / 件`,actions:[
   ...(d.kind==='gear'?all.map(c=>actions('equip',`給 ${c.name} 裝備`,{character:c.id,itemId:i.id},{disabledReason:c.recoveryJobId||x?.plan.partyCharacterIds.includes(c.id)?'人物目前忙碌':undefined,confirm:'被替換的裝備會移回城庫；雙手武器占用兩手。'})):[]),
   ...(d.kind!=='quest'&&d.price>0?[actions('sell','出售',{itemId:i.id,quantity:1,version:i.version},{confirm:`出售後每件可得 ${Math.max(1,Math.floor(d.price/2))} 銀幣。`,fields:[{key:'quantity',label:'出售件數',kind:'number',min:1,max:i.quantity,value:1}]})]:[])]};
 })};
 const quests:UiService={title:'菲伊的委託簿',lead:'歷史事實、接取後新事件、實物交付各自驗證；同一委託只發一次報酬。',image:scene('quests'),cards:QUESTS.map(q=>{
  const entry=g.quests[q.id], achieved=evidenceCount(g,q.id);
  return {id:q.id,title:q.name,description:q.brief,subtitle:entry?.state==='SETTLED'?'已結算':entry?achieved>=q.qty?'條件已驗證':'進行中':'可接取',facts:[{label:'報酬',value:`${q.reward} 銀幣`},{label:'證據',value:`${Math.min(achieved,q.qty)} / ${q.qty}`}],
   actions:entry?.state==='SETTLED'?[]:entry?[actions('turn-in','驗證並領取',{quest:q.id},{disabledReason:achieved<q.qty?'還缺少符合條件的證據':undefined,confirm:q.policy==='TURN_IN_REQUIRED'?`將消耗 ${q.qty} 件城庫中的指定物資。`:'這份委託的報酬只能領取一次。'})]:[actions('accept-quest','接取',{quest:q.id})]};
 })};
 const tacticPage:UiService={title:'自動戰術',lead:'優先技藝會在符合目標、距離、魔力和狀態時使用；否則由一次普通攻擊或合法後備行動接續。',cards:all.map(c=>({id:c.id,title:c.name,image:pic(g.portraits[c.id]??HERO),subtitle:`已排序：${(g.tactic[c.id]??[]).map(k=>skills[k]?.name??k).join('、')||'自動後備'}`,
 actions:[...new Set([...c.learned,'shield-guard'])].map(k=>actions('set-tactic',`優先使用 ${skills[k]?.name??k}`,{character:c.id,skill:k,priority:'first'},{disabledReason:x?.plan.partyCharacterIds.includes(c.id)?'遠征中戰術已釘選':undefined,detail:k==='spring'?'隊友生命低於 55%':k==='shield-guard'?'隊友生命低於 38%':'魔力足夠且目標合法'}))}))};
 const used=new Set(Object.keys(g.facts));
 const known=(id:string)=>id==='mine.n01'||['DISCOVERED','CLUE_CONFIRMED','SURVEYED','COMPLETED'].some(f=>used.has(`${id}:${f}`));
 const dungeonMap:UiGraph={width:100,height:100,nodes:NODES.map(n=>{
  const k=known(n.id);const state=used.has(n.id+':COMPLETED')?'completed':used.has(n.id+':SURVEYED')?'surveyed':used.has(n.id+':CLUE_CONFIRMED')?'clue':k?'discovered':'unknown';
  return {id:n.id,title:k?n.name:'未知地點',subtitle:k?`B${n.depth}`:undefined,description:k?'以隊伍實際探索獲得更多情報。':undefined,status:state,x:n.x,y:n.y,current:x?.currentNodeId===n.id,...(k?{image:scene(n.art==='mine-lift'?(g.facts.ElevatorRepaired?'lift-repaired':'lift-broken'):n.art)}:{})};
 }), edges:[...EDGES,...(g.facts.ElevatorRepaired?[SHORTCUT]:[])].filter(e=>known(e.a)||known(e.b)).map(e=>({from:e.a,to:e.b,shortcut:e===SHORTCUT}))};
 const worldMap:UiGraph={width:100,height:100,nodes:[{id:'town',title:TOWN,x:23,y:48,status:'known',image:scene('town')},{id:'mine',title:'邊境廢棄礦坑',x:69,y:40,status:'known',image:scene('mine-b1')},{id:'unknown',title:'未知地點',x:84,y:65,status:'unknown'}],edges:[{from:'town',to:'mine'},{from:'mine',to:'unknown'}]};
 const form={slots:g.formation,swap:x?undefined:actions('swap','交換位置',{})};
 const inFormation=g.formation.filter(id=>id!==null).length;
 const prep={description:'從苔橋鎮前往固定礦坑，一趟結束不會自動再派。新隊伍建議先調查 B1。',
   facts:[{label:'出征人數',value:inFormation},{label:'先備補給',value:`${count(g,'TOWN_STORAGE','ration')} 份乾糧、${count(g,'TOWN_STORAGE','bandage')} 份繃帶`}],
   actions:[actions('depart','確認出發',{}, {confirm:'確認後隊伍和補給會進入在途狀態，無法在途中更換裝備。',disabledReason:x?'已有遠征進行中':undefined,
    fields:[chooser('depth','目的深度','1',choices({'1':'B1 外圍','2':'B2 支線','3':'B3 深處','4':'B4 首領'})),chooser('route','路線','LEFT',choices({LEFT:'左線：礦石',MIDDLE:'中線：機關',RIGHT:'右線：升降梯'})),chooser('purpose','目標','EXPLORE',choices({EXPLORE:'調查路線',RESOURCE:'帶回資源',CHALLENGE:'挑戰危險區'})),chooser('policy','探索方針','STANDARD',choices({STANDARD:'標準',BREAKTHROUGH:'控制風險',THOROUGH:'詳查現場'})),chooser('cargo','貨物方針','KEEP_ALL_IF_FITS',choices({KEEP_ALL_IF_FITS:'裝得下都帶',PRIORITIZE_VALUABLE:'優先貴重',PRIORITIZE_MISSION:'優先任務',RETURN_WHEN_FULL:'背包滿返城'})),
    ...([['rations','乾糧','ration',4],['bandages','繃帶','bandage',2],['potions','回復藥水','potion',0],['tools','礦務工具','toolkit',0]] as const).map(([key,label,id,n])=>({key,label,kind:'number' as const,min:0,max:Math.min(24,count(g,'TOWN_STORAGE',id)),value:Math.min(n,count(g,'TOWN_STORAGE',id))})),
    {key:'shortcut',kind:'boolean',label:g.facts.ElevatorRepaired?'採用已修復的升降梯（B3 以上）':'採用升降梯（尚未修復）',value:false}]})]};
 const n=x?NODES.find(n=>n.id===x.currentNodeId):undefined, s=g.settlement;
 const trip=x?{title:'邊境廢棄礦坑',status:x.retreatLocked?'強制撤退／'+activeName[x.status]:activeName[x.status],elapsed:showTime(sim-x.plan.departureSimMs),location:n?.name??'苔橋鎮與礦坑之間',
  art:n?scene(n.id==='mine.n01'?'mine-entry':n.art==='mine-lift'?(g.facts.ElevatorRepaired?'lift-repaired':'lift-broken'):n.art):scene('mine-entry'),
  progress:x.segment?Math.max(0,Math.min(100,Math.round((sim-x.segment.startedAt)*100/(x.segment.dueAt-x.segment.startedAt)))):x.status==='EXPLORING'&&x.visit?Math.max(0,Math.min(100,Math.round((x.visit.elapsedMs+Math.max(0,sim-x.at))*100/x.visit.durationMs))):undefined,
  progressLabel:x.segment?'本段路程':x.status==='EXPLORING'?'本節點勘查':undefined,
  returnReason:x.abortReason?reason[x.abortReason]:x.blockedReason??undefined,partyIds:x.plan.partyCharacterIds,
  supply:[{label:'在途負重',value:`${weight(g,x.plan.expeditionId)} / ${capacity(g)} g`},{label:'剩餘乾糧',value:count(g,'EXPEDITION_SUPPLY','ration',x.plan.expeditionId)}],
  formation:{slots:g.formation},recent:g.logs.slice(-24),safeReturn:actions('safe-return','請求安全返程',{expedition:x.plan.expeditionId},{confirm:'此趟不再深入。隊伍會在可安全轉向時沿實體路線返城，不會立即到達。',danger:true,disabledReason:x.retreatLocked?'隊伍已在強制返城':x.returnRequested?'已接收返程意圖':undefined})}:undefined;
 const decision=t.pendingTimeDecision;
 const recovery=decision?{title:'請確認離線時間',description:decision.reason==='BACKWARD'?'系統日期倒退。已提交成果保持不變。':'偵測到大幅向前調整時間。待確認期間不會默默計入或略過。',
 facts:[{label:'待確認經過',value:showTime(decision.proposedElapsedMs)}],actions:[...(decision.reason==='SUSPICIOUS_FORWARD'?[actions('clock-confirm','承認這段合法時間',{id:decision.decisionId})]:[]),actions('clock-reanchor','不計入這一段並重新錨定',{id:decision.decisionId},{confirm:'只捨棄指定的未承認區段，不會更動已合法結算的過去。'})]}:
 t.admittedTargetSimMs>sim?{title:'離線推進中',description:'逐步處理到期事件；畫面只顯示已可靠保存的結果。',busy:true,facts:[{label:'尚待處理',value:showTime(t.admittedTargetSimMs-sim)}]}:undefined;
 return {...base,titleActions:windowState==='title'?[actions('continue-game','繼續手札',{})]:[],worldDay:`世界第 ${worldDayIndex(sim)+1} 日`,currency:`${g.gold} 銀幣`,saveStatus:banner??'已保存本機',offlineStatus:'無帳號，所有運算與存檔都在此裝置',town:{name:TOWN,art:scene('town'),lead:'你記得自己的舊世界。遠處的礦坑，是這個世界給你的第一個方向。',jobs:Object.values(g.jobs).filter(j=>j.state==='STARTED').map(j=>({id:j.id,title:`${g.characters[j.character]?.name}・${kinds[j.kind]}`,subtitle:`剩下 ${showTime(Math.max(0,j.finish-sim))}`}))},
  services:{recruit,shop,heal,learn,bag,quests,tactics:tacticPage},people,formation:form,worldMap,dungeonMap,prep,trip,
  settlement:s?{id:s.settlementId,title:'返城結算',image:scene('return'),subtitle:reason[s.endReason],description:`${s.outcome==='FULL_SUCCESS'?'完成目標':s.outcome==='PARTIAL_SUCCESS'?'部分達成':'撤退終結'}。此處僅彙整已提交成果，不會重新發放。`,facts:[{label:'耗時',value:showTime(s.elapsedMs)},{label:'走過的節點',value:s.traveled.map(id=>NODES.find(n=>n.id===id)?.name??id).join('、')||'礦坑外'},{label:'帶回',value:s.returned.join('、')||'無'},{label:'遺失',value:s.lost.join('、')||'無'},{label:'傷員',value:s.downedRecords.length}]}:undefined,
  archive:g.archive.map(r=>({id:r.expeditionId,title:`邊境廢棄礦坑 · ${reason[r.endReason]}`,subtitle:showTime(r.elapsedMs),entries:r.logs})),
  chronicle:Object.entries(g.facts).filter(([k])=>k==='ElevatorRepaired'||k==='BossFirstDefeated').map(([id])=>({id,title:id==='ElevatorRepaired'?'永久開通：舊升降梯':'首勝：礦巢巨甲蟲'})),recovery};
}
export const PROTOTYPE_CONTENT=CONTENT;
