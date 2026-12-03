/** Test-only adapter: exact RC2 rows for wallet-event/durable-command recovery evidence. */
import tableUrl from './kernel-fixtures/proficiency_invG_fixture_T420.u32be?url';
import table from './kernel-fixtures/proficiency_fixture_manifest_v1.json';
import golden from './kernel-fixtures/rng_golden_vectors_v1.json';
import {fixtureGenesis as initialRows, fixtureOptions, START_WALL} from './storage-scenario';
import {openSaveStore, makeRow, type DataObject, type Snapshot} from '../src/storage';
import {entityId, createTimeline, deriveRng, nextU32, sampleRange, RNG_VERSION, scheduleEvent, observeWall, stepTimeline, type Timeline, type TerminalEvent, type EventEnvelope, type TimelineCommand, type OpenTimestamp, validatedInvG} from '../src/kernel';
import {fixtureGenesis, fixtureReducers, RC2_FIXTURE_RULESET, rc2FixtureRegistry, type FixtureReceipt, type FixtureDomain} from '../src/kernel/fixture';

const scope=self as unknown as DedicatedWorkerGlobalScope;
const saveId='core-browser-fixture';
const credit={walletId:'town',currencyId:'gold',paymentId:'test-credit',direction:'CREDIT' as const,amountMinorUnits:5};
const world=()=>{
  const d=fixtureGenesis(saveId);
  d.wallets=[{walletId:credit.walletId,currencyId:credit.currencyId,balanceMinorUnits:50,revision:0}];
  d.authorizedPayments=[credit];return d;
};
const body=(v:unknown)=>v as DataObject;
function toRows(t:Timeline<FixtureDomain>,base:Snapshot,commitVersion:number):Snapshot{
  const s=structuredClone(base),m=s.manifest[0]!.data;
  const {openTimestamp,simCursorMs,trustedWallUtcMs,lastObservedWallUtcMs,admittedTargetSimMs,nextCommandSequence,nextControlSequence,nextTimeDecisionOrdinal,wpMode,pendingTimeDecision}=t;
  Object.assign(m,{openTimestamp,simCursorMs,trustedWallUtcMs,lastObservedWallUtcMs,admittedTargetSimMs,nextCommandSequence,nextControlSequence,nextTimeDecisionOrdinal,wpMode,rulesetVersion:RC2_FIXTURE_RULESET,commitVersion});
  if(pendingTimeDecision)m.pendingTimeDecision=body(pendingTimeDecision);else delete m.pendingTimeDecision;
  s.wallets=t.domain.wallets.map(w=>makeRow('wallets',saveId,'wallet',entityId(saveId,'wallet',[w.walletId,w.currencyId]),body(w)));
  s.pendingEvents=[
    ...t.pendingEvents.map(evt=>makeRow('pendingEvents',saveId,'event',evt.eventId,body(evt))),
    ...Object.entries(t.sourceOrdinals).map(([sourceId,last])=>makeRow('pendingEvents',saveId,'source-ordinal',sourceId,{sourceId,nextOrdinal:last+1})),
  ];
  s.receipts=[
    ...t.domain.receipts.map(r=>makeRow('receipts',saveId,'receipt',r.receiptId,body(r))),
    ...t.terminalEvents.map(e=>makeRow('receipts',saveId,'event-ledger',e.eventId,body(e))),
  ];
  s.commands=t.commands.map(c=>makeRow('commands',saveId,'command',c.commandId,body(c)));
  return s;
}
function hydrate(s:Snapshot):Timeline<FixtureDomain>{
  const m=s.manifest[0]!.data,d=world(),t=createTimeline(saveId,Number(m.trustedWallUtcMs),d);
  d.wallets=s.wallets.map(r=>r.data as unknown as FixtureDomain['wallets'][number]);
  d.receipts=s.receipts.filter(r=>r.recordKind==='receipt').map(r=>r.data as unknown as FixtureReceipt);
  t.terminalEvents=s.receipts.filter(r=>r.recordKind==='event-ledger').map(r=>r.data as unknown as TerminalEvent);
  t.pendingEvents=s.pendingEvents.filter(r=>r.recordKind==='event').map(r=>r.data as unknown as EventEnvelope);
  t.sourceOrdinals=Object.fromEntries(s.pendingEvents.filter(r=>r.recordKind==='source-ordinal').map(r=>[String(r.data.sourceId),Number(r.data.nextOrdinal)-1]));
  t.commands=s.commands.filter(r=>r.recordKind==='command').map(r=>r.data as unknown as TimelineCommand);
  t.simCursorMs=Number(m.simCursorMs);t.admittedTargetSimMs=Number(m.admittedTargetSimMs);
  t.nextCommandSequence=Number(m.nextCommandSequence);t.openTimestamp=m.openTimestamp as unknown as OpenTimestamp|null;
  t.sameTimestampEventCount=t.terminalEvents.filter(e=>e.terminalState==='RESOLVED'&&e.terminalOrderKey.simMs===t.openTimestamp?.simMs).length;
  return t;
}

scope.onmessage=event=>{
  void (async()=>{
    if(event.data==='golden'){
      let draws=0,trials=0;
      for(const c of golden.cases){
        const s=deriveRng(c.worldSeedHex,c.scope,c.stableInstanceId,c.sequenceDomain);
        if(s.state.some((v,i)=>v!==c.initialState[i]))throw Error('Worker RNG seed mismatch');
        for(const expected of c.outputsU32){if(nextU32(s)!==expected)throw Error('Worker RNG draw mismatch');draws++;}
      }
      for(const c of golden.rejectionCases){
        const s={rngVersion:RNG_VERSION,state:[...c.initialState] as [number,number,number,number],drawCounter:0};
        for(const t of c.trials){if(sampleRange(s,c.n)!==t.result||s.drawCounter!==t.drawCounter)throw Error('Worker RNG range mismatch');trials++;}
      }
      return {kind:'golden',draws,trials};
    }
    const db=await openSaveStore(fixtureOptions);
    try{
      const mode=event.data as string;
      if(mode==='prepare'){
        const base=initialRows(saveId);
        const t=createTimeline(saveId,START_WALL,world());
        const scheduled=scheduleEvent(t,{dueSimMs:8,phase:20,sourceId:'test-position',eventType:'fixture.wallet.effect',
          payloadSchemaVersion:'fixture-event-v2',payload:credit,causationId:null,correlationId:'test-position',idempotencyKey:'test-credit',
          rulesetVersion:RC2_FIXTURE_RULESET,rngStreamId:null},rc2FixtureRegistry);
        await db.commit({saveId,expectedCommitVersion:null,next:toRows(scheduled.state,base,0)});
        const row=await db.acceptCommand(saveId,{intentId:'worker-command',intentType:'fixture.command',argsSchemaVersion:'fixture-command-v1',args:{caseId:'fixture.noop',targetId:'town'},receivedWallUtcMs:START_WALL+8});
        return {kind:'prepare',commandSequence:row.data.commandSequence,effectiveSimMs:row.data.effectiveSimMs};
      }
      const raw=await db.read(saveId);if(!raw)throw Error('Test fixture absent');
      const t=hydrate(raw);const response=await fetch(tableUrl);
      if(!response.ok)throw Error('Missing test-only fixture table');
      const inv=validatedInvG(new Uint8Array(await response.arrayBuffer()),table.T_max_fixture,table.invGTable.sha256);
      const next=stepTimeline(observeWall(t,START_WALL+8),rc2FixtureRegistry,fixtureReducers(inv));
      if(next.transition!=='IDLE'){
        const version=Number(raw.manifest[0]!.data.commitVersion);
        await db.commit({saveId,expectedCommitVersion:version,next:toRows(next.state,raw,version+1)});
      }
      return {kind:next.transition,balance:next.state.domain.wallets[0]!.balanceMinorUnits,open:next.state.openTimestamp?.lane??null,
        closed:next.state.simCursorMs,cmd:next.state.commands[0]?.status,receipts:next.state.domain.receipts.length};
    }finally{db.close();}
  })().then(value=>scope.postMessage({ok:true,value}),e=>scope.postMessage({ok:false,error:e instanceof Error?e.message:String(e),code:typeof e==='object'&&e!==null&&'code' in e?e.code:null}));
};
