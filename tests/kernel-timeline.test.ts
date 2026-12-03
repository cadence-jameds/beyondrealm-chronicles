import {describe,expect,it} from 'vitest';
import {
  admitCommand, advanceTimeline, cancelCommand, CLOCK_CONFIRM_THRESHOLD_MS, commandOrder,
  compareLogical, createTimeline, enqueueEnvelope, eventOrder, hashTagged, observeWall, resolveClock,
  scheduleEvent, stepTimeline, validateCommandIdentity, validateEventEnvelope, WORLD_DAY_MS, worldDayIndex, type CommandRequest, type EventDraft, type Reducers,
  type Registry, type Timeline,
} from '../src/kernel';
interface DemoDomain {log:string[];coins:number}
const registry:Registry={
  rulesetVersion:'rule.fixture',maxEventsPerTimestamp:4096,maxImmediateChainDepth:64,
  events:{'fixture.action':{phase:10,payloadSchemaVersion:'fixture-event-v1',acceptsPayload:p=>typeof p==='string'},
    'fixture.fact':{phase:20,payloadSchemaVersion:'fixture-event-v1',acceptsPayload:p=>typeof p==='string'},
    'fixture.wp':{phase:30,payloadSchemaVersion:'fixture-event-v1',acceptsPayload:p=>typeof p==='string'}},
  commands:{'fixture.command':{argsSchemaVersion:'command-fixture-v1',acceptsArgs:p=>typeof p==='string'}},
};
const timeline=(enabled=false)=>createTimeline<DemoDomain>('test-save',100_000_000,{log:[],coins:0},enabled?'ENABLED':'DISABLED');
function request(intentId:string,args=intentId):CommandRequest{return {intentId,intentType:'fixture.command',argsSchemaVersion:'command-fixture-v1',args};}
function draft(sourceId:string,dueSimMs:number,payload:string,phase:10|20|30=10):EventDraft{
  return {dueSimMs,sourceId,phase,eventType:phase===10?'fixture.action':phase===20?'fixture.fact':'fixture.wp',payloadSchemaVersion:'fixture-event-v1',payload,causationId:null,correlationId:'fixture',idempotencyKey:'fixture',rulesetVersion:registry.rulesetVersion,rngStreamId:null};
}
const reducers:Reducers<DemoDomain>={
  event:(domain,e)=>{domain.log.push('event:'+e.payload);domain.coins++;
    if(e.payload==='spawn')return {domain,status:'APPLIED',events:[draft(e.sourceId,e.dueSimMs,'spawn-tail',e.phase as 10)]};
    if(e.payload==='illegal-spawn')return {domain,status:'APPLIED',events:[draft('a',e.dueSimMs,'earlier')]};
    if(e.payload==='cancel')return {domain,status:'CANCELLED',reasonCode:'GUARD_FAILED'};
    return {domain,status:'APPLIED'};
  },
  command:(domain,c)=>{domain.log.push('command:'+c.args);
    if(c.args==='invalid')return {domain,result:'changed-precondition',status:'REJECTED_WITH_REASON'};
    if(c.args==='unsafe')return {domain,result:'must fail',status:'COMMITTED',events:[draft('cmd.src',c.effectiveSimMs!,'illegal')]};
    domain.coins+=10;return {domain,result:'ok',status:'COMMITTED'};
  },
};
function run(s:Timeline<DemoDomain>,budget=100){return advanceTimeline(s,registry,reducers,budget);}
describe('RC2 persistent timestamp transitions',()=>{
  it('runs phase/source/ordinal ordering before commands and preserves reopened checkpoint after each step',()=>{
    let s=timeline();
    s=scheduleEvent(s,draft('b',1000,'b'),registry).state;
    s=scheduleEvent(s,draft('a',1000,'fact',20),registry).state;
    const allocated=scheduleEvent(s,draft('a',1000,'spawn'),registry);s=allocated.state;
    const admitted=admitCommand(s,request('click.1'),s.trustedWallUtcMs+1000,registry);s=admitted.state;
    s=admitCommand(s,request('click.2'),s.trustedWallUtcMs,registry).state;
    const unsliced=run(s).state;
    for(let i=0;i<40;i++){
      const next=run(s,1);s=JSON.parse(JSON.stringify(next.state)) as typeof s;
      if(next.status==='IDLE')break;
    }
    expect(s).toEqual(unsliced);
    expect(s.domain.log).toEqual(['event:spawn','event:spawn-tail','event:b','event:fact','command:click.1','command:click.2']);
    expect(s.domain.coins).toBe(24);
    expect(s.simCursorMs).toBe(1000);
    expect(s.openTimestamp).toBeNull();
    expect(compareLogical(eventOrder(allocated.event,2),commandOrder(admitted.command))).toBeLessThan(0);
  });
  it('preserves a command-only open point after subsequent legal time is admitted',()=>{
    const s=timeline(), at=s.trustedWallUtcMs;
    let n=admitCommand(s,request('enter'),at,registry).state;
    expect(n.openTimestamp).toEqual({simMs:0,lane:'COMMANDS'});
    n=observeWall(n,at+2500);
    expect(n.openTimestamp).toEqual({simMs:0,lane:'COMMANDS'});
    expect(n.commands[0]?.effectiveSimMs).toBe(0);
    const later=admitCommand(n,request('queued'),at+2500,registry);
    n=run(later.state).state;
    expect(n.simCursorMs).toBe(2500);
    expect(n.domain.log).toEqual(['command:enter','command:queued']);
    expect(n.commands.map(x=>x.terminalOrderKey?.simMs)).toEqual([0,2500]);
    expect(()=>scheduleEvent(n,draft('a',2500,'past'),registry)).toThrow('EVENT_ORDER_VIOLATION');
  });
  it('freezes backwards time / giant prompts, accepts durable requests, defers, cancels, and binds only to the admitted endpoint',()=>{
    let s=timeline(),at=s.trustedWallUtcMs;
    s=observeWall(s,at-1);
    expect(s.pendingTimeDecision?.reason).toBe('BACKWARD');
    const first=admitCommand(s,request('click.1'),at+500,registry);
    const second=admitCommand(first.state,request('click.2'),at+800,registry);s=second.state;
    expect(s.pendingTimeDecision?.observedEndWallUtcMs).toBe(at-1);
    expect(s.commands.map(x=>x.effectiveSimMs)).toEqual([null,null]);
    const decision=s.pendingTimeDecision!.decisionId;
    const denied=resolveClock(s,'clock.negative',decision,'CONFIRM_ELAPSED',at+900);
    expect(denied.audit.resultCode).toBe('CLOCK_NEGATIVE_INTERVAL');
    const defer=resolveClock(denied.state,'clock.defer',decision,'DEFER',at+900);
    expect(defer.state.pendingTimeDecision).toEqual(s.pendingTimeDecision);
    s=cancelCommand(defer.state,'cancel.2',second.command.commandId,at+910).state;
    const resolved=resolveClock(s,'clock.set',decision,'REANCHOR_WITHOUT_ELAPSED',at+950);
    expect(resolved.state.trustedWallUtcMs).toBe(at-1);
    expect(resolved.audit.boundCommandIds).toEqual([first.command.commandId]);
    expect(resolved.state.commands[1]).toMatchObject({status:'CANCELLED_BY_USER',effectiveSimMs:null});
    expect(resolved.state.commands[1]?.terminalOrderKey).toBeUndefined();
    expect(resolveClock(resolved.state,'clock.set',decision,'REANCHOR_WITHOUT_ELAPSED',at+960).state).toBe(resolved.state);
    expect(()=>resolveClock(resolved.state,'clock.set',decision,'CONFIRM_ELAPSED',at+960)).toThrow('CONTROL_INTENT_CONFLICT');
    expect(run(resolved.state).state.domain.log).toEqual(['command:click.1']);

    const year=365*WORLD_DAY_MS;
    const forward=observeWall(timeline(),at+year);
    expect(forward.admittedTargetSimMs).toBe(0);
    expect(forward.pendingTimeDecision?.proposedElapsedMs).toBe(year);
    const held=admitCommand(forward,request('future'),at+year+WORLD_DAY_MS,registry).state;
    const next=resolveClock(held,'clock.future',held.pendingTimeDecision!.decisionId,'CONFIRM_ELAPSED',at+year+WORLD_DAY_MS).state;
    expect(next.admittedTargetSimMs).toBe(year);
    expect(next.commands[0]?.effectiveSimMs).toBe(year);
    const caught=run(next).state;
    expect(worldDayIndex(caught.simCursorMs)).toBe(365);
    expect(observeWall(caught,at+year+WORLD_DAY_MS).admittedTargetSimMs).toBe(year+WORLD_DAY_MS);
    expect(observeWall(timeline(),at+CLOCK_CONFIRM_THRESHOLD_MS).pendingTimeDecision).not.toBeNull();
  });
  it('returns durable immutable retries while rejecting changed intent and changed event content',()=>{
    let s=timeline();const at=s.trustedWallUtcMs;
    const cmd=admitCommand(s,request('test.same','invalid'),at,registry);s=cmd.state;
    const same=admitCommand(s,request('test.same','invalid'),at+100,registry);
    expect(same.reused).toBe(true);expect(same.state).toBe(s);expect(same.command.commandId).toBe(cmd.command.commandId);
    expect(()=>admitCommand(s,request('test.same','other'),at,registry)).toThrow('INTENT_CONFLICT');
    const e=scheduleEvent(s,draft('a',50,'ok'),registry);s=e.state;
    expect(enqueueEnvelope(s,e.event,registry)).toBe(s);
    expect(()=>enqueueEnvelope(s,{...e.event,payload:'different'},registry)).toThrow('EVENT_ID_COLLISION');
    s=run(observeWall(s,at+50)).state;
    expect(s.commands[0]).toMatchObject({status:'REJECTED_WITH_REASON',terminalOrderKey:{lane:1,commandSequence:1,effectOrdinal:0}});
    expect(s.domain.log).toEqual(['event:ok']); // Rejected mutations cannot leak.
    expect(enqueueEnvelope(s,e.event,registry)).toBe(s);
    expect(()=>enqueueEnvelope(s,{...e.event,payload:'different'},registry)).toThrow('EVENT_ID_COLLISION');
  });
  it('rejects stored durable identity mutations and validates exact event fields and pinned versions',()=>{
    const s=timeline(), at=s.trustedWallUtcMs;
    const admission=admitCommand(s,{...request('identity'),preconditionVersion:'guard-v1'},at,registry);
    expect(()=>validateCommandIdentity(s.saveId,admission.command,registry)).not.toThrow();
    expect(()=>validateCommandIdentity(s.saveId,{...admission.command,commandId:'other-command'},registry)).toThrow('COMMAND_ID_OR_REQUEST_PROVENANCE');
    expect(()=>validateCommandIdentity(s.saveId,{...admission.command,args:'changed'},registry)).toThrow('COMMAND_ID_OR_REQUEST_PROVENANCE');
    const mutated=structuredClone(admission.state);
    mutated.commands[0]!.requestHash='0'.repeat(64);
    expect(()=>stepTimeline(mutated,registry,reducers)).toThrow('COMMAND_ID_OR_REQUEST_PROVENANCE');
    const e=scheduleEvent(s,draft('a',10,'entry'),registry).event;
    expect(()=>validateEventEnvelope(s.saveId,e,registry,s.wpMode)).not.toThrow();
    expect(()=>validateEventEnvelope(s.saveId,{...e,eventId:'other-event'},registry,s.wpMode)).toThrow('EVENT_ID_PROVENANCE');
    expect(()=>validateEventEnvelope(s.saveId,{...e,rulesetVersion:'wrong'},registry,s.wpMode)).toThrow('MISSING_PINNED_RULESET');
    expect(()=>validateEventEnvelope(s.saveId,Object.assign({...e},{extra:true}),registry,s.wpMode)).toThrow('INVALID_EVENT_ENVELOPE');
  });
  it('rejects reverse event insertion and async same-time command insertion without modifying checkpoint',()=>{
    const at=timeline().trustedWallUtcMs;
    let s=observeWall(scheduleEvent(timeline(),draft('b',5,'illegal-spawn'),registry).state,at+5);
    s=stepTimeline(s,registry,reducers).state;
    const before=structuredClone(s);
    expect(()=>stepTimeline(s,registry,reducers)).toThrow('EVENT_ORDER_VIOLATION');
    expect(s).toEqual(before);
    s=admitCommand(timeline(),request('bad.command','unsafe'),at,registry).state;
    expect(()=>stepTimeline(s,registry,reducers)).toThrow('EVENT_ORDER_VIOLATION');
    expect(s.domain.coins).toBe(0);expect(s.commands[0]?.status).toBe('DURABLE_PENDING');
  });
  it('cancels a future event using the present source order, with authoritative work at that due not skipped',()=>{
    let s=timeline();const at=s.trustedWallUtcMs;
    const later=scheduleEvent(s,draft('a',90,'never'),registry);s=later.state;
    const source=scheduleEvent(s,draft('b',20,'source'),registry);s=source.state;
    s=scheduleEvent(s,draft('c',80,'interposed'),registry).state;
    s=observeWall(s,at+100);
    const revising:Reducers<DemoDomain>={...reducers,event:(d,e,k)=>e.payload==='source'?
      {status:'APPLIED',domain:d,cancel:[{eventId:later.event.eventId,reasonCode:'REVISION_CHANGED'}]}:reducers.event(d,e,k)};
    const caught=advanceTimeline(s,registry,revising,100).state;
    expect(caught.domain.log).toEqual(['event:interposed']);
    const c=caught.terminalEvents.find(e=>e.eventId===later.event.eventId);
    expect(c).toMatchObject({terminalState:'CANCELLED',terminalOrderKey:eventOrder(source.event)});
    expect(caught.simCursorMs).toBe(100);
  });
  it('keeps the WP envelope and prior effects on failure; later commands cannot cross it',()=>{
    let s=timeline(true),at=s.trustedWallUtcMs;
    const causal=scheduleEvent(s,draft('world',100,'world-fault',30),registry);s=causal.state;
    s=admitCommand(s,request('readied'),at+150,registry).state;
    const faulting:Reducers<DemoDomain>={...reducers,event:d=>{d.coins=999;return {status:'WP_FAULT'};}};
    const caught=advanceTimeline(s,registry,faulting,10);
    expect(caught.status).toBe('BLOCK');
    expect(caught.state.pendingEvents[0]).toEqual(causal.event);
    expect(caught.state.wpMode).toBe('FAULTED_WAITING_RECOVERY');
    expect(caught.state.commands[0]?.status).toBe('DURABLE_PENDING');
    expect(caught.state.domain.coins).toBe(0);
    expect(caught.state.simCursorMs).toBe(0);
    const recovered=stepTimeline(caught.state,registry,reducers,{recoverBarrier:true});
    expect(recovered.state.barrier).toBeNull();
    expect(run(recovered.state).state.domain.log).toEqual(['event:world-fault','command:readied']);
    expect(()=>scheduleEvent(timeline(),draft('world',1,'not enabled',30),registry)).toThrow('WP_DISABLED_NO_AUTHORITY_EVENT');
  });
  it('converges after 8h admitted once vs 8x1h with persistent reload and finite game action',()=>{
    const h=3_600_000;
    let s=timeline(),at=s.trustedWallUtcMs;
    for(let i=1;i<=6;i++)s=scheduleEvent(s,draft('expedition',i*h,'stage.'+i),registry).state;
    const once=run(observeWall(s,at+8*h)).state;
    for(let i=1;i<=8;i++)s=JSON.parse(JSON.stringify(run(observeWall(s,at+i*h)).state)) as typeof s;
    expect(hashTagged('ISEKAI-STATE-V1',s)).toBe(hashTagged('ISEKAI-STATE-V1',once));
    expect(s.domain.coins).toBe(6);expect(s.pendingEvents).toHaveLength(0);
  });
  it('CPU yield retains work, while a configured same-timestamp chain safety limit blocks visibly',()=>{
    const s0=timeline(),at=s0.trustedWallUtcMs;
    const s=observeWall(scheduleEvent(s0,draft('a',1,'spawn'),registry).state,at+1);
    const tiny={...registry,maxEventsPerTimestamp:1};
    const yielded=advanceTimeline(s,tiny,reducers,1);expect(yielded.status).toBe('YIELD');expect(yielded.state.pendingEvents).toHaveLength(1);
    const blocked=advanceTimeline(yielded.state,tiny,reducers,100);
    expect(blocked.status).toBe('BLOCK');expect(blocked.reasonCode).toBe('EVENT_TIMESTAMP_LIMIT');
    expect(blocked.state.openTimestamp?.lane).toBe('EVENTS');
    expect(blocked.state.pendingEvents[0]?.payload).toBe('spawn-tail');
  });
});
