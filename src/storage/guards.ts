import { businessUniqueKey, deriveEventId, entityId, hashTagged, receiptId } from '../kernel/canonical';
import { isPending } from './inbox';
import { proficiencyCostQ } from '../kernel/proficiency';
import { field } from './schema';
import { int, object, same, StorageFault, type Data, type DataObject, type Snapshot } from './types';
const check = (pass: unknown, code:string, detail?:string) => {if(!pass)throw new StorageFault(code,detail);};
const n = (x:unknown):number => {if(!int(x))throw new StorageFault('INVALID_TIME');return x;};
const s = (x:unknown):string => {if(typeof x!=='string')throw new StorageFault('INVALID_SCHEMA');return x;};
const list = (x:unknown):Data[] => {if(!Array.isArray(x))throw new StorageFault('INVALID_SCHEMA');return x as Data[];};
const m = (x:unknown):DataObject => {if(!object(x))throw new StorageFault('INVALID_SCHEMA');return x as DataObject;};
function order(a: readonly Data[], b: readonly Data[]):number {
  for(let i=0;i<Math.min(a.length,b.length);i++){
    const l=a[i],r=b[i];if(l===r)continue;
    if(typeof l==='number'&&typeof r==='number' || typeof l==='string'&&typeof r==='string') return l<r?-1:1;
    throw new StorageFault('INVALID_ORDER_KEY');
  }
  return a.length-b.length;
}
const record = (snapshot:Snapshot,store:keyof Snapshot,kind:string) => snapshot[store].filter(r=>r.recordKind===kind).map(r=>r.data);
const commandHash = (saveId:string,c:DataObject) => hashTagged('ISEKAI-COMMAND-REQUEST-V1',[saveId,c.intentId,c.intentType,c.argsSchemaVersion,c.args,c.preconditionVersion??null]);
export function validateClock(before:DataObject,after:DataObject):void {
  for(const field of ['simCursorMs','admittedTargetSimMs','nextCommandSequence','nextControlSequence','nextTimeDecisionOrdinal']){
    check(n(after[field])>=n(before[field]),'INVALID_TIME',field);
  }
  if(object(before.pendingTimeDecision) && object(after.pendingTimeDecision)){
    check(same(before.pendingTimeDecision,after.pendingTimeDecision),'CLOCK_INTERVAL_UNRESOLVED','Frozen time decision changed');
  }
}
/** Synchronous cross-record constraints for complete reference saves, never an allow-list for a prototype domain. */
export function fixtureGuard(snap:Snapshot,prior:Snapshot|undefined):void {
  const manifest = snap.manifest[0]!.data, saveId=s(manifest.saveId);
  const cursor=n(manifest.simCursorMs), target=n(manifest.admittedTargetSimMs);
  const open=manifest.openTimestamp===null?null:m(manifest.openTimestamp), t=open?n(open.simMs):null;
  const phase=open?.lane;
  if(open) check(t!==null && t<=target && (t>cursor || t===cursor&&phase==='COMMANDS'),'INVALID_TIME','Illegal open timestamp');
  const events=record(snap,'pendingEvents','event'), ledger=record(snap,'receipts','event-ledger');
  const commands=record(snap,'commands','command'), audits=record(snap,'commands','control-audit');
  const pendingClock=manifest.pendingTimeDecision===undefined?null:m(manifest.pendingTimeDecision);
  if(pendingClock)check(n(pendingClock.fromTrustedWallUtcMs)===n(manifest.trustedWallUtcMs)&&Number(pendingClock.proposedElapsedMs)===Math.max(0,n(pendingClock.observedEndWallUtcMs)-n(pendingClock.fromTrustedWallUtcMs)),'CLOCK_INTERVAL_UNRESOLVED','Inconsistent clock freeze');

  const nextOrdinal=new Map(record(snap,'pendingEvents','source-ordinal').map(r=>[r.sourceId,n(r.nextOrdinal)]));
  const eventIds=new Set<Data>(), sourceOrdinals=new Set<string>();
  for(const ev of [...events,...ledger]){
    const ord=JSON.stringify([ev.sourceId,ev.sourceOrdinal]);
    check(!eventIds.has(ev.eventId!)&&!sourceOrdinals.has(ord),'EVENT_ID_COLLISION');
    eventIds.add(ev.eventId!);sourceOrdinals.add(ord);
    check((nextOrdinal.get(ev.sourceId)??0)>n(ev.sourceOrdinal),'EVENT_ORDER_VIOLATION','Missing or stale source allocator');
  }
  if(open?.lastEventKey!==undefined)check(list(open.lastEventKey)[0]===t,'EVENT_ORDER_VIOLATION','Watermark timestamp');
  for(const e of events){
    const due=n(e.dueSimMs);
    check(e.eventId===deriveEventId(saveId,s(e.sourceId),n(e.sourceOrdinal),s(e.eventType)),'EVENT_ID_COLLISION');
    check(due>cursor&&(t===null || due>=t) && !(due===t && phase==='COMMANDS'),'EVENT_ORDER_VIOLATION');
    if(due===t && open?.lastEventKey!==undefined)
      check(order([due,e.phase!,e.sourceId!,e.sourceOrdinal!,e.eventId!],list(open.lastEventKey))>0,'EVENT_ORDER_VIOLATION');
  }
  const commandIds=new Map(commands.map(r=>[r.commandId,r]));
  const auditIds=new Map(audits.map(r=>[r.controlId,r]));
  for(const c of commands){
    const seq=n(c.commandSequence), time=c.effectiveSimMs===null?null:n(c.effectiveSimMs);
    check(seq<n(manifest.nextCommandSequence)&&c.commandId===entityId(saveId,'command',[c.intentId!])&&c.requestHash===commandHash(saveId,c),'COMMAND_ORDER_VIOLATION','Invalid command allocation/identity');
    if(isPending(c.status)){
      if(time===null) check(pendingClock && c.blockedReason==='WAITING_CLOCK_CONFIRMATION','CLOCK_INTERVAL_UNRESOLVED','Unbound command without pending clock');
      else check(time>=cursor&&(t===null||time>=t)&&time<=target&&(time!==cursor||phase==='COMMANDS'&&t===cursor)&&(time!==t||phase!=='COMMANDS'||open?.lastCommandSequence===undefined||n(open.lastCommandSequence)<seq),'COMMAND_ORDER_VIOLATION');
    } else if(c.status==='CANCELLED_BY_USER'){
      const audit=auditIds.get(c.cancellationAuditId);
      check(audit?.outcome==='APPLIED'&&audit.controlKind==='CANCEL_COMMAND'&&audit.targetCommandId===c.commandId,'COMMAND_ORDER_VIOLATION','Cancellation lacks matching applied control audit');
    } else check(same(c.terminalOrderKey,{simMs:time,lane:1,commandSequence:seq,effectOrdinal:0}),'COMMAND_ORDER_VIOLATION','Terminal order is not command root');
  }
  for(const a of audits){
    const intent=a.controlIntentId!, kind=a.controlKind!;
    const args=kind==='CLOCK_DECISION'?{decisionId:a.decisionId,choice:a.choice}:{targetCommandId:a.targetCommandId};
    check(n(a.controlSequence)<n(manifest.nextControlSequence)&&a.controlId===entityId(saveId,'control-audit',[intent])&&a.requestHash===hashTagged('ISEKAI-CONTROL-REQUEST-V1',[saveId,intent,kind,args]),'CONTROL_INTENT_CONFLICT');
    if(kind==='CLOCK_DECISION'){
      const effective=a.outcome==='APPLIED'&&a.choice==='CONFIRM_ELAPSED';
      const bindings=list(a.boundCommandIds).map(id=>commandIds.get(id));
      const delta=effective ? n(a.observedEndWallUtcMs)-n(a.fromTrustedWallUtcMs) : 0;
      check(a.admittedDeltaMs===delta&&delta>=0,'CLOCK_INTERVAL_UNRESOLVED','Unexpected recorded admitted interval');
      const bindAt=n(a.observedTargetMs)+delta;
      check(bindings.every((cmd,i)=>cmd&&cmd.effectiveSimMs===bindAt&&(i===0||n(bindings[i-1]?.commandSequence)<n(cmd.commandSequence)))&&(a.outcome==='APPLIED'&&a.choice!=='DEFER'||bindings.length===0),'COMMAND_ORDER_VIOLATION','Invalid clock bindings');
    }
  }

  const barriers=record(snap,'worldState','causal-barrier');
  if(manifest.wpMode==='DISABLED')check(events.every(e=>e.phase!==30&&e.phase!==40)&&barriers.length===0,'WP_CAUSAL_BARRIER');
  if(manifest.wpMode==='FAULTED_WAITING_RECOVERY')check(barriers.length===1&&phase==='EVENTS'&&barriers[0]?.dueSimMs===t&&events.some(e=>e.eventId===barriers[0]?.eventId&&e.dueSimMs===t&&e.phase===30),'WP_CAUSAL_BARRIER');
  else check(barriers.length===0,'WP_CAUSAL_BARRIER');

  const streams=record(snap,'rngStreams','rng-stream');
  for(const r of streams)
    check(list(r.state).some(v=>v!==0)&&r.rngVersion===manifest.rngVersion&&r.rngStreamId===entityId(saveId,'rng-stream',[r.scope!,r.stableInstanceId!,r.sequenceDomain!,r.rngVersion!]),'INVALID_RNG_STATE');

  const chars=record(snap,'characters','character'), actors=new Map(chars.map(c=>[c.characterId,c]));
  const protagonist=chars.filter(c=>c.isProtagonist);
  check(protagonist.length===1&&protagonist[0]?.lifeState!=='DEAD','INVALID_PARTY','Complete fixture state requires exactly one surviving protagonist');
  const allTrips=record(snap,'activeExpedition','fixture-expedition'), trips=new Map(allTrips.map(e=>[e.expeditionId,e]));
  const party=allTrips.find(e=>e.expeditionStatus!=='COMPLETED');
  const locks=record(snap,'characters','activity-lock'), activeJobs=record(snap,'townJobs','town-job').filter(j=>j.state==='ACTIVE');
  if(party){
    const members=list(party.partyCharacterIds);
    check(members.includes(protagonist[0]!.characterId!)&&members.every(id=>actors.has(id)&&locks.some(l=>l.activityKind==='EXPEDITION'&&l.activityId===party.expeditionId&&l.characterId===id)),'INVALID_PARTY');
    if(party.retreatLocked)check(['DISENGAGING','RESCUING','RETURNING','SETTLING'].includes(s(party.expeditionStatus)),'RETREAT_LOCKED');
  }
  for(const lock of locks){
    check(actors.get(lock.characterId)?.lifeState!=='DEAD' && actors.has(lock.characterId),'CHARACTER_ACTIVITY_CONFLICT');
    check(lock.activityKind==='EXPEDITION'?party?.expeditionId===lock.activityId&&list(party?.partyCharacterIds).includes(lock.characterId!):activeJobs.some(j=>j.characterId===lock.characterId&&j.jobId===lock.activityId),'CHARACTER_ACTIVITY_CONFLICT');
  }
  for(const job of activeJobs)if(job.characterId!==undefined)
    check(locks.some(l=>l.activityKind!=='EXPEDITION'&&l.characterId===job.characterId&&l.activityId===job.jobId),'CHARACTER_ACTIVITY_CONFLICT');
  for(const [kind,second] of [['growth','targetLevel'],['proficiency','domainId'],['learned','abilityId']] as const){
    for(const row of snap.characters.filter(r=>r.recordKind===kind)){
      const d=row.data;
      check(actors.has(d.characterId)&&row.recordId===entityId(saveId,kind,[d.characterId!,d[second]!]),'INVALID_SCHEMA','Character records require their registered identity');
      if(kind==='proficiency') check(d.proficiencyTableVersion===manifest.proficiencyTableVersion&&(d.level===20?d.progressQ===0:n(d.progressQ)<proficiencyCostQ(n(d.level))),'INVALID_PROFICIENCY');
    }
  }

  const containers=new Set(record(snap,'items','container').map(c=>c.containerId));
  for(const it of record(snap,'items','item')) check(containers.has(it.ownerContainerId)&&int(it.quantity,1),'ITEM_OWNERSHIP_CONFLICT');
  for(const w of snap.wallets){
    const v=w.data;
    check(w.recordId===entityId(saveId,'wallet',[v.walletId!,v.currencyId!])&&int(v.balanceMinorUnits),'INSUFFICIENT_FUNDS');
  }
  const receiptRows=record(snap,'receipts','receipt'), receipts=new Map(receiptRows.map(r=>[r.receiptId,r]));
  const ledgerIds=new Set(ledger.map(e=>e.eventId));
  for(const r of receiptRows){
    const parts=list(r.businessKeyParts), origin=m(r.origin), key=m(r.sourceOrderKey);
    check(r.businessUniqueKey===businessUniqueKey(saveId,parts)&&r.receiptId===receiptId(saveId,parts),'BUSINESS_KEY_COLLISION');
    check(r.payloadHash===hashTagged('ISEKAI-RECEIPT-PAYLOAD-V1',[saveId,r.receiptType,r.origin,r.entityId,r.ruleVersion,r.committedAtSimMs,r.sourceOrderKey,r.businessKeyParts,r.effect]),'RECEIPT_PAYLOAD_CONFLICT');
    check(origin.kind==='EVENT' ? key.lane===0&&key.eventId===origin.id&&ledgerIds.has(origin.id) : key.lane===1&&commandIds.get(origin.id)?.commandSequence===key.commandSequence&&commandIds.get(origin.id)?.status==='COMMITTED','RECEIPT_PAYLOAD_CONFLICT');
    check(key.simMs===r.committedAtSimMs,'RECEIPT_PAYLOAD_CONFLICT','Receipt source timestamp');
    const e=m(r.effect);
    const typed:Record<string,Data[]> = {
      'fixture.action-cost':['action-cost',e.actionId!], 'fixture.action-terminal':['action-terminal',e.actionId!],
      'fixture.proficiency':['proficiency',e.actionId!,e.characterId!,e.domainId!],
      'fixture.retreat-lock':['retreat-lock',e.expeditionId!], 'fixture.item-transfer':['item-transfer',e.transferId!],
      'fixture.wallet-payment':['wallet-payment',e.paymentId!], 'fixture.settlement':['settlement',e.expeditionId!],
      'fixture.quest-reward':['quest-reward',e.questInstanceId!],
    };
    const expected=typed[s(r.receiptType)];
    if(expected)check(same(expected,parts),'RECEIPT_PAYLOAD_CONFLICT','Typed receipt business identity mismatch');
  }
  const battleRows=record(snap,'activeExpedition','fixture-battle'), battles=new Map(battleRows.map(b=>[b.battleId,b]));
  for(const b of battleRows) check(list(b.participantCharacterIds).every(id=>list(trips.get(b.expeditionId)?.partyCharacterIds).includes(id)),'INVALID_PARTY');
  for(const row of snap.activeExpedition) {
    const a=row.data;
    if(row.recordKind==='fixture-action'){
      check(list(battles.get(a.battleId)?.participantCharacterIds).includes(a.actorCharacterId!)&&row.recordId===entityId(saveId,'action',[a.battleId!,a.actorCharacterId!,a.actionOrdinal!]),'ACTION_STATE_CONFLICT');
      check(receipts.get(a.costReceiptId)?.receiptType==='fixture.action-cost'&&field(receipts.get(a.costReceiptId)?.effect,'actionId')===a.actionId,'ACTION_STATE_CONFLICT','Missing start receipt');
      if(a.state!=='STARTED')check(receipts.get(a.terminalReceiptId)?.receiptType==='fixture.action-terminal'&&field(receipts.get(a.terminalReceiptId)?.effect,'outcome')===a.state,'ACTION_STATE_CONFLICT');
      if(a.state==='INTERRUPTED')check(!receiptRows.some(r=>r.receiptType==='fixture.proficiency'&&field(r.effect,'actionId')===a.actionId),'ACTION_STATE_CONFLICT');
    }
    if(row.recordKind==='fixture-downed')check(list(trips.get(a.expeditionId)?.partyCharacterIds).includes(a.characterId!)&&row.recordId===entityId(saveId,'downed',[a.expeditionId!,a.characterId!,a.sourceEventId!])&&receipts.has(a.receiptId),'RETREAT_LOCKED');
    if(row.recordKind==='fixture-settlement')check(trips.get(a.expeditionId)?.expeditionStatus==='COMPLETED'&&row.recordId===entityId(saveId,'settlement',[a.expeditionId!])&&receipts.get(a.settlementReceiptId)?.receiptType==='fixture.settlement','ACTION_STATE_CONFLICT');
  }
  const facts=record(snap,'worldState','world-fact'), quests=new Map(record(snap,'quests','quest').map(q=>[q.questInstanceId,q]));
  for(const q of record(snap,'quests','quest-evidence'))
    check(quests.has(q.questInstanceId)&&ledgerIds.has(q.sourceEventId)&&list(q.worldFactIds).every(id=>facts.some(f=>f.worldFactId===id))&&list(q.itemTransferReceiptIds).every(id=>receipts.get(id)?.receiptType==='fixture.item-transfer'),'INVALID_QUEST_EVIDENCE');

  if(prior){
    validateClock(prior.manifest[0]!.data,manifest);
    const priorReceiptIds=new Set(record(prior,'receipts','receipt').map(r=>r.receiptId));
    const newPayments=receiptRows.filter(r=>r.receiptType==='fixture.wallet-payment'&&!priorReceiptIds.has(r.receiptId)).map(r=>m(r.effect));
    const priorWallets=new Map(prior.wallets.map(r=>[r.recordId,r.data]));
    check(priorWallets.size===snap.wallets.length&&snap.wallets.every(r=>priorWallets.has(r.recordId)),'INSUFFICIENT_FUNDS','Unregistered wallet added or removed');
    for(const wallet of snap.wallets) {
      const before=m(priorWallets.get(wallet.recordId)), aft=wallet.data;
      const effects=newPayments.filter(r=>r.walletId===aft.walletId&&r.currencyId===aft.currencyId);
      const delta=effects.reduce((value,r)=>value+(r.direction==='DEBIT'?-BigInt(n(r.amountMinorUnits)):BigInt(n(r.amountMinorUnits))),0n);
      check(BigInt(n(aft.balanceMinorUnits))===BigInt(n(before.balanceMinorUnits))+delta && n(aft.revision)===n(before.revision)+effects.length,'INSUFFICIENT_FUNDS','Wallet mutation must match authorized payment receipts');
    }
    check(newPayments.every(r=>snap.wallets.some(w=>r.walletId===w.data.walletId&&r.currencyId===w.data.currencyId)),'INSUFFICIENT_FUNDS','No matching wallet');
    // A proposed mutation must not rewrite or erase permanent authority.
    for(const [store,kinds] of [['receipts',['receipt','event-ledger']],['commands',['control-audit']],['chronicleIndex',['milestone']]] as const){
      for(const old of prior[store].filter(r=>kinds.some(k=>k===r.recordKind))) check(snap[store].some(r=>same(r,old)),'PERMANENT_EVIDENCE_LOSS',old.recordId);
    }
    for(const old of record(prior,'commands','command')){
      const current=commandIds.get(old.commandId);
      check(current&&current.requestHash===old.requestHash&&current.commandSequence===old.commandSequence&&current.receivedWallUtcMs===old.receivedWallUtcMs&&(old.effectiveSimMs===null||current.effectiveSimMs===old.effectiveSimMs)&&(isPending(old.status)||same(current,old)),'COMMAND_ORDER_VIOLATION');
    }
    for(const old of record(prior,'pendingEvents','event')){
      const now=events.find(e=>e.eventId===old.eventId);
      const terminal=ledger.find(e=>e.eventId===old.eventId);
      check(now?same(now,old):terminal&&terminal.envelopeHash===hashTagged('ISEKAI-EVENT-ENVELOPE-V1',old),'EVENT_ID_COLLISION','Pending event changed or lost without ledger');
    }
    for(const old of record(prior,'rngStreams','rng-stream')){
      const curr=streams.find(x=>x.rngStreamId===old.rngStreamId);
      check(curr&&n(curr.drawCounter)>=n(old.drawCounter)&&(curr.drawCounter!==old.drawCounter||same(curr.state,old.state)),'INVALID_RNG_STATE');
    }
    for(const old of record(prior,'activeExpedition','fixture-expedition')){
      const now=trips.get(old.expeditionId);
      if(old.retreatLocked&&old.expeditionStatus!=='COMPLETED') check(now?.retreatLocked,'RETREAT_LOCKED');
    }
  }
}


/** Protect permanent prototype rows even if the UI projects only a subset of them. */
export function prototypeTransition(next:Snapshot,prior:Snapshot):void{
  const oldSchema=prior.manifest[0]!.data.saveSchemaVersion, newSchema=next.manifest[0]!.data.saveSchemaVersion;
  const upgrading=oldSchema==='record-v1-prototype'&&newSchema==='record-v2-prototype';
  if(oldSchema!==newSchema&&!upgrading)
    throw new StorageFault('SCHEMA_UPGRADE_NOT_SUPPORTED','Unregistered in-place schema upgrade');
  validateClock(prior.manifest[0]!.data,next.manifest[0]!.data);
  const equivalent=(now:unknown,old:unknown) => {
    if(!upgrading||!object(now)||!object(old))return same(now,old);
    return same({...now,recordSchemaVersion:old.recordSchemaVersion},old);
  };
  for(const [store,kinds] of [['receipts',['prototype-receipt','prototype-terminal']],['commands',['prototype-audit']]] as const)
    for(const old of prior[store].filter(r=>kinds.some(k=>k===r.recordKind)))
      check(next[store].some(r=>equivalent(r,old)),'PERMANENT_EVIDENCE_LOSS',old.recordId);

  const pendingNext=new Map(next.pendingEvents.map(r=>[r.recordId,r]));
  const terminalNext=new Map(next.receipts.filter(r=>r.recordKind==='prototype-terminal').map(r=>[r.recordId,r]));
  for(const row of prior.pendingEvents.filter(r=>r.recordKind==='prototype-event')){
    const current=pendingNext.get(row.recordId), terminal=terminalNext.get(row.recordId);
    check(current?equivalent(current,row):terminal&&field(terminal.data.value,'envelopeHash')===hashTagged('ISEKAI-EVENT-ENVELOPE-V1',row.data.value),'EVENT_ID_COLLISION',row.recordId);
  }
  const commandNext=new Map(next.commands.map(r=>[r.recordId,r]));
  for(const old of prior.commands.filter(r=>r.recordKind==='prototype-command')){
    const current=commandNext.get(old.recordId), data=m(old.data.value);
    check(current,'COMMAND_ORDER_VIOLATION',old.recordId);
    if(!current)continue;
    if(!isPending(data.status))check(equivalent(current,old),'COMMAND_ORDER_VIOLATION',old.recordId);
    else {
      const now=m(current.data.value);
      for(const key of ['commandSequence','requestHash','receivedWallUtcMs']) check(now[key]===data[key],'COMMAND_ORDER_VIOLATION',old.recordId);
      if(data.effectiveSimMs!==null)check(now.effectiveSimMs===data.effectiveSimMs,'COMMAND_ORDER_VIOLATION',old.recordId);
    }
  }
}
