import {assertGearIdentityTransition} from '../rules/gear-loot';
import {commandRequestHash,deriveEventId,eventFingerprint,isMachineId,validateCommandIdentity,validateEventEnvelope,compareEvent,type Timeline,type TimelineCommand,type EventEnvelope,type TerminalEvent,type ControlAudit} from '../kernel';
import {data,emptySnapshot,hashFields,makeRow,object,StorageFault,type DataObject,type PrototypeContract,type Row,type Snapshot,type StoreName} from '../storage';
import {CONTENT,ITEMS} from './content';
import {registry,VERSION_RULE} from './simulation';
import {validateGame,type Game} from './town';
import {NEW_CONTENT,isTown} from './world';
import {regionGraph} from '../expedition';
import type {BattleState,Character} from '../rules';
const OLD_SCHEMA='record-v1-prototype', SCHEMA='record-v2-prototype';
const baseWorldFields=['saveId','seed','portraits','formation','tactic','stock','stockVersion','offers','facts','evidence'];
const optionalWorldFields=['townId','residences','journey','tacticConfig','memories','starterKit','reportExpedition','storyExpedition'];
const fail=(why:string):never=>{throw new StorageFault('INVALID_PROTOTYPE_CHECKPOINT',why);};
const versionPins={rulesetVersion:VERSION_RULE,contentVersion:NEW_CONTENT,rngVersion:'xoshiro128ss-v1',canonicalStateHashVersion:'canonical-state-v1',saveSchemaVersion:SCHEMA};
const row=<K extends StoreName>(s:Snapshot,k:K,saveId:string,kind:string,id:string,value:unknown)=>{
 data(value);if(!object(value))throw Error('INVALID_ROW_DATA');s[k].push(makeRow(k,saveId,kind,id,value as DataObject,SCHEMA));
};
const keyed=<T>(rows:Row[],read:(r:Row)=>T)=>Object.fromEntries(rows.map(r=>[r.recordId,read(r)]));
const wrapped=<T>(r:Row):T=>r.data.value as unknown as T;
type CombatWithoutCopies=Omit<BattleState,'party'> & {party:(Omit<BattleState['party'][number],'character'>&{characterId:string})[]};
export function encode(t:Timeline<Game>,commitVersion:number):Snapshot{
 const s=emptySnapshot(),saveId=t.saveId;
 const {domain:g,pendingEvents,terminalEvents,commands,controlAudits,...clock}=t;
 row(s,'manifest',saveId,'manifest',saveId,{...clock,commitVersion,...versionPins,profile:'PROTOTYPE',...hashFields()});
 const {gold,characters,items,jobs,quests,receipts,active,battle,logs,archive,settlement,...world}=g;
 row(s,'worldState',saveId,'prototype-world','world',world);
 row(s,'wallets',saveId,'prototype-wallet','silver',{gold});
 for(const c of Object.values(characters))row(s,'characters',saveId,'prototype-character',c.id,{value:c});
 for(const i of Object.values(items))row(s,'items',saveId,'prototype-item',i.id,{value:i});
 for(const j of Object.values(jobs))row(s,'townJobs',saveId,'prototype-job',j.id,{value:j});
 for(const [id,q] of Object.entries(quests))row(s,'quests',saveId,'prototype-quest',id,{value:q});
 for(const r of Object.values(receipts))row(s,'receipts',saveId,'prototype-receipt',r.id,{value:r});
 for(const e of pendingEvents)row(s,'pendingEvents',saveId,'prototype-event',e.eventId,{value:e});
 for(const e of terminalEvents)row(s,'receipts',saveId,'prototype-terminal',e.eventId,{value:e});
 for(const c of commands)row(s,'commands',saveId,'prototype-command',c.commandId,{value:c});
 for(const c of controlAudits)row(s,'commands',saveId,'prototype-audit',c.controlId,{value:c});
 if(active)row(s,'activeExpedition',saveId,'prototype-expedition',active.plan.expeditionId,{value:active});
 if(battle){
  const {rng,logs:lines,party,...payload}=battle;
  row(s,'activeExpedition',saveId,'prototype-battle',battle.id,{value:{...payload,party:party.map(({character,...member})=>({...member,characterId:character.id}))}});
  row(s,'rngStreams',saveId,'prototype-rng',battle.id,{value:rng});
  row(s,'expeditionLogs',saveId,'prototype-battle-logs',battle.id,{value:lines});
 }
 if(logs.length)row(s,'expeditionLogs',saveId,'prototype-current-logs','current',{value:logs});
 for(const [i,report] of archive.entries())row(s,'expeditionLogs',saveId,'prototype-archive',report.expeditionId,{value:report,index:i});
 if(settlement){const {logs:_,...summary}=settlement;row(s,'chronicleIndex',saveId,'prototype-last-settlement',settlement.expeditionId,{value:summary});}
 return s;
}
export function decode(s:Snapshot):Timeline<Game>{
 const m=s.manifest[0]!.data;
 const {commitVersion:_,profile:__,rulesetVersion:___,contentVersion:____,rngVersion:_____,canonicalStateHashVersion:______,saveSchemaVersion:_______,canonicalStateHash:________,checkpointIntegrityHash:_________,...clock}=m;
 const world=s.worldState[0]?.data;if(!world||s.worldState.length!==1||s.wallets.length!==1)fail('世界或錢包唯一性');
 const characters=keyed<Character>(s.characters,wrapped);
 const br=s.activeExpedition.find(r=>r.recordKind==='prototype-battle'), b=br?wrapped<CombatWithoutCopies>(br):null;
 const battle:BattleState|null=b?{...b,rng:wrapped(s.rngStreams.find(r=>r.recordId===b.id)??fail('戰鬥 RNG 缺失')),party:b.party.map(({characterId,...member})=>({...member,character:characters[characterId]??fail('戰鬥人物缺失')})),logs:wrapped(s.expeditionLogs.find(r=>r.recordId===b.id&&r.recordKind==='prototype-battle-logs')??fail('戰鬥日誌缺失'))}:null;
 const archive=s.expeditionLogs.filter(r=>r.recordKind==='prototype-archive').sort((a,b)=>Number(a.data.index)-Number(b.data.index)).map(r=>wrapped<Game['archive'][number]>(r));
 const current=s.expeditionLogs.find(r=>r.recordKind==='prototype-current-logs'), active=s.activeExpedition.find(r=>r.recordKind==='prototype-expedition');
 const latest=s.chronicleIndex[0];
 const g:Game={...(world as unknown as Omit<Game,'gold'|'characters'|'items'|'jobs'|'quests'|'receipts'|'active'|'battle'|'logs'|'archive'|'settlement'>),
  gold:Number(s.wallets[0]!.data.gold),characters,items:keyed(s.items,wrapped<Game["items"][string]>),jobs:keyed(s.townJobs,wrapped<Game["jobs"][string]>),quests:keyed(s.quests,wrapped<Game["quests"][string]>),
  receipts:keyed(s.receipts.filter(r=>r.recordKind==='prototype-receipt'),wrapped<Game["receipts"][string]>),active:active?wrapped(active):null,battle,logs:current?wrapped(current):[],archive,
  settlement:latest?{...wrapped<Omit<Game['archive'][number],'logs'>>(latest),logs:archive.find(a=>a.expeditionId===latest.recordId)?.logs??[]}:null};
 return {...(clock as unknown as Omit<Timeline<Game>,'domain'|'pendingEvents'|'terminalEvents'|'commands'|'controlAudits'>),domain:g,
  pendingEvents:s.pendingEvents.map(wrapped<EventEnvelope>).sort(compareEvent),
  terminalEvents:s.receipts.filter(r=>r.recordKind==='prototype-terminal').map(wrapped<TerminalEvent>),
  commands:s.commands.filter(r=>r.recordKind==='prototype-command').map(wrapped<TimelineCommand>).sort((a,b)=>a.commandSequence-b.commandSequence),
  controlAudits:s.commands.filter(r=>r.recordKind==='prototype-audit').map(wrapped<ControlAudit>)};
}
const kinds:Record<StoreName,readonly string[]>={
 manifest:['manifest'],characters:['prototype-character'],worldState:['prototype-world'],activeExpedition:['prototype-expedition','prototype-battle'],
 pendingEvents:['prototype-event'],rngStreams:['prototype-rng'],items:['prototype-item'],wallets:['prototype-wallet'],
 townJobs:['prototype-job'],quests:['prototype-quest'],receipts:['prototype-receipt','prototype-terminal'],
 chronicleIndex:['prototype-last-settlement'],expeditionLogs:['prototype-battle-logs','prototype-current-logs','prototype-archive'],commands:['prototype-command','prototype-audit'],
};
const exact=(d:object,fields:string[])=>Object.keys(d).length===fields.length&&fields.every(k=>Object.hasOwn(d,k));
export const contract:PrototypeContract={
 validateRow(store,row){
  if(![OLD_SCHEMA,SCHEMA].includes(row.recordSchemaVersion)||!kinds[store].includes(row.recordKind))fail('不認得此筆原型資料');
  if(store==='worldState'){
   if(row.recordSchemaVersion===OLD_SCHEMA?!exact(row.data,baseWorldFields):!baseWorldFields.every(k=>Object.hasOwn(row.data,k))||Object.keys(row.data).some(k=>!baseWorldFields.includes(k)&&!optionalWorldFields.includes(k)))fail('世界狀態欄位');
  }
  else if(store==='wallets'){if(!exact(row.data,['gold'])||!Number.isSafeInteger(row.data.gold))fail('錢包欄位');}
  else if(store!=='manifest'&&!exact(row.data,row.recordKind==='prototype-archive'?['value','index']:['value']))fail('原型欄位未登錄');
  if(store==='characters'||store==='items'||store==='townJobs'||row.recordKind==='prototype-receipt'||row.recordKind==='prototype-battle'){
   if(!object(row.data.value)||row.data.value.id!==row.recordId)fail('實體身分不符');
  }
 },
 validateSnapshot(s,prior){
  const m=s.manifest[0]!.data,old=m.saveSchemaVersion===OLD_SCHEMA;
  for(const [k,v] of Object.entries(versionPins))if(m[k]!== (old&&k==='saveSchemaVersion'?OLD_SCHEMA:old&&k==='contentVersion'?CONTENT:v))fail('原型版本不相容');
  if(Object.values(s).some(rows=>rows.some(r=>r.recordSchemaVersion!==m.saveSchemaVersion)))fail('不同版本的 checkpoint 不可混用');
  const t=decode(s),g=t.domain;
  if(g.saveId!==t.saveId||typeof g.seed!=='string'||!/^[0-9a-f]{64}$/.test(g.seed)||t.wpMode!=='DISABLED')fail('世界或版本設定非法');
  if(!Number.isSafeInteger(t.trustedWallUtcMs)||!Number.isSafeInteger(t.nextCommandSequence)||!Number.isSafeInteger(t.nextControlSequence))fail('時鐘狀態非法');
  if(g.archive.length>20||s.activeExpedition.length>2||s.rngStreams.length!==(g.battle?1:0)||s.chronicleIndex.length>1)fail('遠征唯一性或日誌保留錯誤');
  validateGame(g);
  if(prior)assertGearIdentityTransition(keyed<Game["items"][string]>(prior.items,wrapped),g.items);
  if(g.starterKit!==undefined&&g.starterKit!==true||g.reportExpedition!==undefined&&g.reportExpedition!==g.active?.plan.expeditionId||g.storyExpedition!==undefined&&g.storyExpedition!==g.reportExpedition)fail('原型內容標記不符');
  const ids=new Set<string>(), ordinals=new Set<string>();
  for(const e of t.pendingEvents){
   const def=registry.events[e.eventType];
   if(!def||e.rulesetVersion!==registry.rulesetVersion||e.phase!==def.phase||e.payloadSchemaVersion!==def.payloadSchemaVersion||!def.acceptsPayload(e.payload)||e.dueSimMs<t.simCursorMs||e.eventId!==deriveEventId(t.saveId,e.sourceId,e.sourceOrdinal,e.eventType)||ids.has(e.eventId))fail('未登錄、重複或過期事件');
   if(!old)validateEventEnvelope(t.saveId,e,registry,t.wpMode);
   eventFingerprint(e);ids.add(e.eventId);
  }
  for(const c of t.commands){
   const def=registry.commands[c.intentType];
   if(!def||c.argsSchemaVersion!==def.argsSchemaVersion||!def.acceptsArgs(c.args)||!isMachineId(c.intentId)||c.requestHash!==commandRequestHash(t.saveId,c.intentId,c.intentType,c.argsSchemaVersion,c.args,c.preconditionVersion)||ordinals.has(c.intentId)||ordinals.has(String(c.commandSequence)))fail('無效或重複的玩家指令');
   if(!old)validateCommandIdentity(t.saveId,c,registry);
   ordinals.add(c.intentId);ordinals.add(String(c.commandSequence));
  }
  if(!old){
   const terminal=new Set(t.terminalEvents.map(e=>e.eventId));
   if(terminal.size!==t.terminalEvents.length||t.pendingEvents.some(e=>terminal.has(e.eventId)||e.dueSimMs===t.simCursorMs&&(!t.openTimestamp||t.openTimestamp.lane==='COMMANDS')))fail('時序閉合與事件狀態不一致');
   const x=g.active,journey=g.journey;
   if(journey&&!t.pendingEvents.some(e=>e.eventType==='town-arrive'&&e.sourceId===journey.id&&e.dueSimMs===journey.arrivesAt))fail('旅行缺少耐久抵達事件');
   if(x){const region=regionGraph(x.plan.dungeonId);
    if(x.plan.regionId&&x.plan.regionId!==x.plan.dungeonId||x.plan.contentVersion!==region.contentVersion||x.plan.originTownId&&!isTown(x.plan.originTownId)||x.plan.outboundNodes.some(n=>!region.nodes.some(v=>v.id===n)))fail('遠征舊版路線保護或內容釘選不符');
    if(g.battle){if(!x.activeEncounter||g.battle.id!==x.activeEncounter.id||g.battle.dueAt===null||!t.pendingEvents.some(e=>e.eventType==='battle-due'&&e.sourceId===g.battle!.id&&e.dueSimMs===g.battle!.dueAt))fail('在途交戰權威不一致');}
    else if(x.nextDueMs!==null&&!t.pendingEvents.some(e=>e.eventType==='expedition-due'&&e.sourceId===x.plan.expeditionId&&e.dueSimMs===x.nextDueMs))fail('遠征缺少下個行動');
   }else if(g.battle)fail('找不到戰鬥的遠征來源');
  }
  for(const it of Object.values(g.items)){
   if(ITEMS[it.definition]?.kind==='gear'&&it.quantity!==1)fail('裝備堆疊錯誤');
   if((it.where==='EXPEDITION_SUPPLY'||it.where==='EXPEDITION_CARGO')&&it.holder!==g.active?.plan.expeditionId)fail('在途物資歸屬錯誤');
  }
 },
 projectRow(store,row){
  if(store==='expeditionLogs'||store==='chronicleIndex')return undefined;
  const d=structuredClone(row.data);
  // Authority includes live battle actions/RNG but excludes diagnostic wall observations.
  if(store==='manifest')delete d.lastObservedWallUtcMs;
  return d;
 },
};
