import {assertMachineId,canonicalBytes,commandRequestHash,compareAscii,deriveEventId,entityId,hashTagged,type Canonical} from './canonical';

export const WORLD_DAY_MS=86_400_000;
export const CLOCK_CONFIRM_THRESHOLD_MS=90*WORLD_DAY_MS;
export const WORLD_TIME_SCALE_VERSION='world-time-v1' as const;
export type Phase=10|20|30|40;
export type EventKey=readonly [dueSimMs:number,phase:Phase,sourceId:string,sourceOrdinal:number,eventId:string];
export interface EventEnvelope<P extends Canonical=Canonical>{
  eventId:string;dueSimMs:number;phase:Phase;sourceId:string;sourceOrdinal:number;eventType:string;
  payloadSchemaVersion:string;payload:P;causationId:string|null;correlationId:string;idempotencyKey:string;
  rulesetVersion:string;rngStreamId:string|null;sourceRevision?:number;
}
export type EventOrderKey={simMs:number;lane:0;phase:Phase;sourceId:string;sourceOrdinal:number;eventId:string;effectOrdinal:number};
export type CommandOrderKey={simMs:number;lane:1;commandSequence:number;effectOrdinal:number};
export type LogicalOrderKey=EventOrderKey|CommandOrderKey;
const cmp=(a:number,b:number)=>a===b?0:a<b?-1:1;
export const eventKey=(e:EventEnvelope):EventKey=>[e.dueSimMs,e.phase,e.sourceId,e.sourceOrdinal,e.eventId];
export const compareEventKey=(a:EventKey,b:EventKey)=>cmp(a[0],b[0])||cmp(a[1],b[1])||compareAscii(a[2],b[2])||cmp(a[3],b[3])||compareAscii(a[4],b[4]);
export const compareEvent=(a:EventEnvelope,b:EventEnvelope)=>compareEventKey(eventKey(a),eventKey(b));
export function eventOrder(e:EventEnvelope,effectOrdinal=0):EventOrderKey {
  return {simMs:e.dueSimMs,lane:0,phase:e.phase,sourceId:e.sourceId,sourceOrdinal:e.sourceOrdinal,eventId:e.eventId,effectOrdinal:int(effectOrdinal)};
}
export function commandOrder(c:Pick<TimelineCommand,'effectiveSimMs'|'commandSequence'>,effectOrdinal=0):CommandOrderKey {
  if(c.effectiveSimMs===null)throw Error('UNBOUND_COMMAND');
  return {simMs:c.effectiveSimMs,lane:1,commandSequence:c.commandSequence,effectOrdinal:int(effectOrdinal)};
}
export function compareLogical(a:LogicalOrderKey,b:LogicalOrderKey):number{
  const root=cmp(a.simMs,b.simMs)||cmp(a.lane,b.lane);if(root)return root;
  if(a.lane===1&&b.lane===1)return cmp(a.commandSequence,b.commandSequence)||cmp(a.effectOrdinal,b.effectOrdinal);
  if(a.lane===0&&b.lane===0)return cmp(a.phase,b.phase)||compareAscii(a.sourceId,b.sourceId)||cmp(a.sourceOrdinal,b.sourceOrdinal)||compareAscii(a.eventId,b.eventId)||cmp(a.effectOrdinal,b.effectOrdinal);
  throw Error('INVALID_LOGICAL_ORDER');
}
export const eventFingerprint=(event:EventEnvelope)=>hashTagged('ISEKAI-EVENT-ENVELOPE-V1',event);
export interface EventDefinition{
  readonly phase:Phase;readonly payloadSchemaVersion:string;
  readonly acceptsPayload:(payload:Canonical)=>boolean;
}
export interface CommandDefinition{
  readonly argsSchemaVersion:string;readonly acceptsArgs:(args:Canonical)=>boolean;
}
export interface Registry{
  readonly rulesetVersion:string;readonly events:Readonly<Record<string,EventDefinition>>;
  readonly commands:Readonly<Record<string,CommandDefinition>>;
  readonly maxEventsPerTimestamp:number;readonly maxImmediateChainDepth:number;
}
export interface OpenTimestamp{
  simMs:number;lane:'EVENTS'|'COMMANDS';lastEventKey?:EventKey;lastCommandSequence?:number;
}
export interface PendingTimeDecision{
  decisionId:string;fromTrustedWallUtcMs:number;observedEndWallUtcMs:number;
  proposedElapsedMs:number;reason:'BACKWARD'|'SUSPICIOUS_FORWARD';status:'UNRESOLVED';
}
export type ClockChoice='CONFIRM_ELAPSED'|'REANCHOR_WITHOUT_ELAPSED'|'DEFER';
export interface CommandRequest{
  intentId:string;intentType:string;argsSchemaVersion:string;args:Canonical;preconditionVersion?:number|string;
}
type ResultStatus='COMMITTED'|'REJECTED_WITH_REASON';
export interface TimelineCommand extends CommandRequest{
  commandId:string;commandSequence:number;requestHash:string;receivedWallUtcMs:number;effectiveSimMs:number|null;
  status:'DURABLE_PENDING'|ResultStatus|'CANCELLED_BY_USER';
  blockedReason?:'WAITING_CLOCK_CONFIRMATION';terminalOrderKey?:CommandOrderKey;
  resultOrReason?:Canonical;cancellationAuditId?:string;
}
export interface TerminalEvent{
  eventId:string;sourceId:string;sourceOrdinal:number;envelopeHash:string;terminalState:'RESOLVED'|'CANCELLED';
  terminalOrderKey:LogicalOrderKey;
}
interface CommonControlAudit{
  controlId:string;controlIntentId:string;controlSequence:number;requestHash:string;
  receivedWallUtcMs:number;observedCursorMs:number;observedTargetMs:number;
  outcome:'APPLIED'|'REJECTED';resultCode:string;
}
export interface ClockAudit extends CommonControlAudit{
  controlKind:'CLOCK_DECISION';decisionId:string;choice:ClockChoice;
  fromTrustedWallUtcMs:number;observedEndWallUtcMs:number;admittedDeltaMs:number;boundCommandIds:string[];
}
export interface CancelAudit extends CommonControlAudit{controlKind:'CANCEL_COMMAND';targetCommandId:string}
export type ControlAudit=ClockAudit|CancelAudit;
export interface CausalBarrier{
  eventId:string;dueSimMs:number;reasonCode:'WP_CAUSAL_BARRIER';sourceModule:'wp';
}
export interface Timeline<T>{
  saveId:string;worldTimeScaleVersion:typeof WORLD_TIME_SCALE_VERSION;
  simCursorMs:number;admittedTargetSimMs:number;trustedWallUtcMs:number;lastObservedWallUtcMs:number;
  pendingTimeDecision:PendingTimeDecision|null;openTimestamp:OpenTimestamp|null;
  nextCommandSequence:number;nextControlSequence:number;nextTimeDecisionOrdinal:number;
  wpMode:'DISABLED'|'ENABLED'|'FAULTED_WAITING_RECOVERY';barrier:CausalBarrier|null;
  domain:T;pendingEvents:EventEnvelope[];terminalEvents:TerminalEvent[];
  commands:TimelineCommand[];controlAudits:ControlAudit[];
  sourceOrdinals:Record<string,number>;sameTimestampEventCount:number;immediateDepth:Record<string,number>;
}
export type EventDraft=Omit<EventEnvelope,'eventId'|'sourceOrdinal'>;
export interface StepResult<T>{
  state:Timeline<T>;transition:'OPEN'|'EVENT'|'ENTER_COMMANDS'|'COMMAND'|'CLOSE'|'ADVANCE_EMPTY'|'BLOCK'|'IDLE';
  reasonCode?:string;
}
type CancelledEffects<T>={domain:T;events?:never;cancel?:never};
type AppliedEffects<T>={domain:T;events?:readonly EventDraft[];cancel?:readonly {eventId:string;reasonCode:string}[]};
export type EventEffects<T>=(AppliedEffects<T>&{status:'APPLIED'})|(CancelledEffects<T>&{status:'CANCELLED';reasonCode:string})|{status:'WP_FAULT'};
export type CommandEffects<T>=(AppliedEffects<T>&{status:'COMMITTED';result:Canonical})|(CancelledEffects<T>&{status:'REJECTED_WITH_REASON';result:Canonical});
export interface Reducers<T>{
  readonly event:(domain:T,event:Readonly<EventEnvelope>,key:EventOrderKey)=>EventEffects<T>;
  readonly command:(domain:T,command:Readonly<TimelineCommand>,key:CommandOrderKey)=>CommandEffects<T>;
}
function int(n:number,min=0):number{if(!Number.isSafeInteger(n)||n<min)throw Error('INVALID_TIME_OR_SEQUENCE');return n;}
const checkedAdd=(a:number,b:number)=>int(a+b);
const has=(obj:object,k:string)=>Object.prototype.hasOwnProperty.call(obj,k);
const clone=<T>(x:T):T=>structuredClone(x);
const assertCode=(code:string)=>{if(!/^[A-Z][A-Z0-9_]{0,127}$/.test(code))throw Error('INVALID_RESULT_CODE');};

export function createTimeline<T>(saveId:string,wallUtcMs:number,domain:T,wpMode:'DISABLED'|'ENABLED'='DISABLED'):Timeline<T>{
  assertMachineId(saveId);int(wallUtcMs);
  return {saveId,worldTimeScaleVersion:WORLD_TIME_SCALE_VERSION,simCursorMs:0,admittedTargetSimMs:0,trustedWallUtcMs:wallUtcMs,lastObservedWallUtcMs:wallUtcMs,
    pendingTimeDecision:null,openTimestamp:null,nextCommandSequence:1,nextControlSequence:1,nextTimeDecisionOrdinal:1,wpMode,barrier:null,
    domain,pendingEvents:[],terminalEvents:[],commands:[],controlAudits:[],sourceOrdinals:{},sameTimestampEventCount:0,immediateDepth:{}};
}
export const worldDayIndex=(cursorMs:number)=>Math.floor(int(cursorMs)/WORLD_DAY_MS);
function observeMutable<T>(s:Timeline<T>,observed:number):void{
  int(observed);s.lastObservedWallUtcMs=observed;if(s.pendingTimeDecision)return;
  const delta=observed-s.trustedWallUtcMs;
  if(delta<0||delta>=CLOCK_CONFIRM_THRESHOLD_MS){
    const ord=s.nextTimeDecisionOrdinal;s.nextTimeDecisionOrdinal=checkedAdd(ord,1);
    s.pendingTimeDecision={decisionId:entityId(s.saveId,'clock-decision',[ord]),fromTrustedWallUtcMs:s.trustedWallUtcMs,observedEndWallUtcMs:observed,proposedElapsedMs:Math.max(0,delta),reason:delta<0?'BACKWARD':'SUSPICIOUS_FORWARD',status:'UNRESOLVED'};
  }else{
    s.admittedTargetSimMs=checkedAdd(s.admittedTargetSimMs,delta);s.trustedWallUtcMs=observed;
  }
}
export function observeWall<T>(s:Timeline<T>,observed:number):Timeline<T>{
  if(s.lastObservedWallUtcMs===observed&&(s.pendingTimeDecision||s.trustedWallUtcMs===observed))return s;
  const n=clone(s);observeMutable(n,observed);return n;
}
export interface AdmittedCommand<T>{state:Timeline<T>;command:TimelineCommand;reused:boolean}
function openCommandOnly<T>(s:Timeline<T>,t:number){
  if(t<s.simCursorMs||s.openTimestamp&&t<s.openTimestamp.simMs)throw Error('COMMAND_TIME_REGRESSION');
  if(!s.openTimestamp&&t===s.simCursorMs)s.openTimestamp={simMs:t,lane:'COMMANDS'};
}
export function admitCommand<T>(s:Timeline<T>,request:CommandRequest,wallUtcMs:number,registry:Registry):AdmittedCommand<T>{
  int(wallUtcMs);assertMachineId(request.intentId);assertMachineId(request.intentType);assertMachineId(request.argsSchemaVersion);
  if(typeof request.preconditionVersion==='number')int(request.preconditionVersion);else if(request.preconditionVersion!==undefined)assertMachineId(request.preconditionVersion);
  const key=commandRequestHash(s.saveId,request.intentId,request.intentType,request.argsSchemaVersion,request.args,request.preconditionVersion);
  const prior=s.commands.find(c=>c.intentId===request.intentId);
  if(prior){if(prior.requestHash!==key||prior.intentType!==request.intentType||prior.argsSchemaVersion!==request.argsSchemaVersion||prior.preconditionVersion!==request.preconditionVersion||!equalCanonical(prior.args,request.args))throw Error('INTENT_CONFLICT');return {state:s,command:prior,reused:true};}
  const def=has(registry.commands,request.intentType)?registry.commands[request.intentType]:undefined;
  if(!def||def.argsSchemaVersion!==request.argsSchemaVersion||!def.acceptsArgs(request.args))throw Error('COMMAND_NOT_REGISTERED_OR_INVALID');
  const n=clone(s);observeMutable(n,wallUtcMs);
  const value:TimelineCommand={...clone(request),commandId:entityId(s.saveId,'command',[request.intentId]),requestHash:key,commandSequence:n.nextCommandSequence,receivedWallUtcMs:wallUtcMs,effectiveSimMs:n.pendingTimeDecision?null:n.admittedTargetSimMs,status:'DURABLE_PENDING'};
  n.nextCommandSequence=checkedAdd(n.nextCommandSequence,1);
  if(value.effectiveSimMs===null)value.blockedReason='WAITING_CLOCK_CONFIRMATION';else openCommandOnly(n,value.effectiveSimMs);
  n.commands.push(value);
  return {state:n,command:value,reused:false};
}
function equalCanonical(a:unknown,b:unknown){const x=canonicalBytes(a),y=canonicalBytes(b);return x.length===y.length&&x.every((v,i)=>v===y[i]);}
function createControlAudit<T>(s:Timeline<T>,controlIntentId:string,kind:ControlAudit['controlKind'],args:Canonical,receivedWallUtcMs:number):CommonControlAudit {
  assertMachineId(controlIntentId);int(receivedWallUtcMs);
  return {controlId:entityId(s.saveId,'control-audit',[controlIntentId]),controlIntentId,controlSequence:s.nextControlSequence,
    requestHash:hashTagged('ISEKAI-CONTROL-REQUEST-V1',[s.saveId,controlIntentId,kind,args]),receivedWallUtcMs,
    observedCursorMs:s.simCursorMs,observedTargetMs:s.admittedTargetSimMs,outcome:'APPLIED',resultCode:'APPLIED'};
}
function rememberControl<T>(s:Timeline<T>,audit:ControlAudit):void{s.nextControlSequence=checkedAdd(s.nextControlSequence,1);s.controlAudits.push(audit);}
function replayControl<T>(s:Timeline<T>,audit:ControlAudit):ControlAudit|undefined{
  const old=s.controlAudits.find(x=>x.controlIntentId===audit.controlIntentId);
  if(old&&(old.requestHash!==audit.requestHash||old.controlKind!==audit.controlKind||
    (old.controlKind==='CLOCK_DECISION'&&audit.controlKind==='CLOCK_DECISION'&&(old.choice!==audit.choice||old.decisionId!==audit.decisionId))||
    (old.controlKind==='CANCEL_COMMAND'&&audit.controlKind==='CANCEL_COMMAND'&&old.targetCommandId!==audit.targetCommandId)))throw Error('CONTROL_INTENT_CONFLICT');
  return old;
}
export function resolveClock<T>(s:Timeline<T>,controlIntentId:string,decisionId:string,choice:ClockChoice,wallUtcMs:number):{state:Timeline<T>;audit:ClockAudit}{
  assertMachineId(decisionId);
  if(choice!=='CONFIRM_ELAPSED'&&choice!=='REANCHOR_WITHOUT_ELAPSED'&&choice!=='DEFER')throw Error('INVALID_CLOCK_CHOICE');
  const decision=s.pendingTimeDecision?.decisionId===decisionId?s.pendingTimeDecision:undefined;
  const prior=s.controlAudits.find((a):a is ClockAudit=>a.controlKind==='CLOCK_DECISION'&&a.decisionId===decisionId);
  // For a known prior decision the frozen endpoints remain available in the audit.
  // Unknown targets are input failures, not synthetic clock decisions.
  if(!decision&&!prior)throw Error('UNKNOWN_CLOCK_DECISION');
  const endpoints=decision??prior!;
  const a:ClockAudit={...createControlAudit(s,controlIntentId,'CLOCK_DECISION',{decisionId,choice},wallUtcMs),controlKind:'CLOCK_DECISION',decisionId,choice,
    fromTrustedWallUtcMs:endpoints.fromTrustedWallUtcMs,observedEndWallUtcMs:endpoints.observedEndWallUtcMs,admittedDeltaMs:0,boundCommandIds:[]};
  const duplicate=replayControl(s,a);if(duplicate?.controlKind==='CLOCK_DECISION')return {state:s,audit:duplicate};
  const n=clone(s);
  if(!decision){
    const previousFinal=s.controlAudits.find((x):x is ClockAudit=>x.controlKind==='CLOCK_DECISION'&&x.decisionId===decisionId&&x.choice!=='DEFER'&&x.outcome==='APPLIED');
    a.outcome='REJECTED';a.resultCode=previousFinal?.choice===choice?'CLOCK_ALREADY_DECIDED':'CLOCK_DECISION_CONFLICT';
  }else if(choice==='DEFER'){a.resultCode='CLOCK_INTERVAL_UNRESOLVED';}
  else if(choice==='CONFIRM_ELAPSED'&&decision.reason==='BACKWARD'){a.outcome='REJECTED';a.resultCode='CLOCK_NEGATIVE_INTERVAL';}
  else{
    a.admittedDeltaMs=choice==='CONFIRM_ELAPSED'?decision.proposedElapsedMs:0;
    n.admittedTargetSimMs=checkedAdd(n.admittedTargetSimMs,a.admittedDeltaMs);
    n.trustedWallUtcMs=decision.observedEndWallUtcMs;n.pendingTimeDecision=null;
    for(const cmd of [...n.commands].sort((x,y)=>cmp(x.commandSequence,y.commandSequence))){
      if(cmd.status!=='DURABLE_PENDING'||cmd.effectiveSimMs!==null)continue;
      cmd.effectiveSimMs=n.admittedTargetSimMs;delete cmd.blockedReason;a.boundCommandIds.push(cmd.commandId);
    }
    if(a.boundCommandIds.length)openCommandOnly(n,n.admittedTargetSimMs);
  }
  rememberControl(n,a);return {state:n,audit:a};
}
export function cancelCommand<T>(s:Timeline<T>,controlIntentId:string,targetCommandId:string,wallUtcMs:number):{state:Timeline<T>;audit:CancelAudit}{
  assertMachineId(targetCommandId);
  const a:CancelAudit={...createControlAudit(s,controlIntentId,'CANCEL_COMMAND',{targetCommandId},wallUtcMs),controlKind:'CANCEL_COMMAND',targetCommandId};
  const duplicate=replayControl(s,a);if(duplicate?.controlKind==='CANCEL_COMMAND')return {state:s,audit:duplicate};
  const n=clone(s);const c=n.commands.find(c=>c.commandId===targetCommandId);
  if(!c||c.status!=='DURABLE_PENDING'){a.outcome='REJECTED';a.resultCode=c?'COMMAND_ALREADY_TERMINAL':'UNKNOWN_COMMAND';}
  else{c.status='CANCELLED_BY_USER';c.cancellationAuditId=a.controlId;c.resultOrReason='CANCELLED_BY_USER';delete c.blockedReason;}
  rememberControl(n,a);return {state:n,audit:a};
}

const envelopeRequired=['eventId','dueSimMs','phase','sourceId','sourceOrdinal','eventType','payloadSchemaVersion','payload','causationId','correlationId','idempotencyKey','rulesetVersion','rngStreamId'];
export function validateEventEnvelope(saveId:string,e:EventEnvelope,r:Registry,wpMode:Timeline<unknown>['wpMode']){
  const keys=Object.keys(e);
  if(envelopeRequired.some(k=>!has(e,k))||keys.some(k=>!envelopeRequired.includes(k)&&k!=='sourceRevision'))throw Error('INVALID_EVENT_ENVELOPE');
  for(const id of [e.eventId,e.sourceId,e.eventType,e.payloadSchemaVersion,e.correlationId,e.idempotencyKey,e.rulesetVersion])assertMachineId(id);
  for(const id of [e.causationId,e.rngStreamId])if(id!==null)assertMachineId(id);
  if(e.sourceRevision!==undefined)int(e.sourceRevision);
  int(e.dueSimMs);int(e.sourceOrdinal,1);canonicalBytes(e.payload);
  if(e.eventId!==deriveEventId(saveId,e.sourceId,e.sourceOrdinal,e.eventType))throw Error('EVENT_ID_PROVENANCE');
  const def=has(r.events,e.eventType)?r.events[e.eventType]:undefined;
  if(!def||e.phase!==def.phase||![10,20,30,40].includes(e.phase)||e.payloadSchemaVersion!==def.payloadSchemaVersion||!def.acceptsPayload(e.payload))throw Error('EVENT_NOT_REGISTERED_OR_INVALID');
  if(e.rulesetVersion!==r.rulesetVersion)throw Error('MISSING_PINNED_RULESET');
  if(wpMode==='DISABLED'&&e.phase>=30)throw Error('WP_DISABLED_NO_AUTHORITY_EVENT');
}
function enqueueMutable<T>(s:Timeline<T>,e:EventEnvelope,r:Registry,depth:number):boolean{
  validateEventEnvelope(s.saveId,e,r,s.wpMode);
  const same=s.pendingEvents.find(x=>x.eventId===e.eventId);
  const done=s.terminalEvents.find(x=>x.eventId===e.eventId);
  if(same||done){
    if(eventFingerprint(e)!==(same?eventFingerprint(same):done!.envelopeHash))throw Error('EVENT_ID_COLLISION');return false;
  }
  const open=s.openTimestamp;
  if(e.dueSimMs<=s.simCursorMs||open&&(e.dueSimMs<open.simMs||(e.dueSimMs===open.simMs&&(open.lane==='COMMANDS'||open.lastEventKey&&compareEventKey(eventKey(e),open.lastEventKey)<=0))))throw Error('EVENT_ORDER_VIOLATION');
  const sourceOrd=has(s.sourceOrdinals,e.sourceId)?s.sourceOrdinals[e.sourceId]!:0;
  if(e.sourceOrdinal!==checkedAdd(sourceOrd,1))throw Error('EVENT_SOURCE_ORDINAL_VIOLATION');
  if(depth>int(r.maxImmediateChainDepth,1))throw Error('IMMEDIATE_CHAIN_DEPTH_LIMIT');
  Object.defineProperty(s.sourceOrdinals,e.sourceId,{value:e.sourceOrdinal,enumerable:true,configurable:true,writable:true});
  s.pendingEvents.push(clone(e));s.immediateDepth[e.eventId]=depth;
  return true;
}
export function enqueueEnvelope<T>(s:Timeline<T>,e:EventEnvelope,r:Registry):Timeline<T>{const n=clone(s);return enqueueMutable(n,e,r,0)?n:s;}
function scheduleMutable<T>(s:Timeline<T>,d:EventDraft,r:Registry,depth:number){
  const ordinal=checkedAdd(has(s.sourceOrdinals,d.sourceId)?s.sourceOrdinals[d.sourceId]!:0,1);
  const e={...d,sourceOrdinal:ordinal,eventId:deriveEventId(s.saveId,d.sourceId,ordinal,d.eventType)};
  enqueueMutable(s,e,r,depth);return e;
}
export function scheduleEvent<T>(s:Timeline<T>,draft:EventDraft,r:Registry):{state:Timeline<T>;event:EventEnvelope}{
  const n=clone(s);const event=scheduleMutable(n,draft,r,0);return {state:n,event};
}
function terminal<T>(s:Timeline<T>,e:EventEnvelope,terminalState:TerminalEvent['terminalState'],key:LogicalOrderKey,reasonCode?:string){
  if(reasonCode)assertCode(reasonCode);
  s.pendingEvents=s.pendingEvents.filter(x=>x.eventId!==e.eventId);delete s.immediateDepth[e.eventId];
  s.terminalEvents.push({eventId:e.eventId,sourceId:e.sourceId,sourceOrdinal:e.sourceOrdinal,envelopeHash:eventFingerprint(e),terminalState,terminalOrderKey:key});
}
function applyFutureEffects<T>(s:Timeline<T>,effects:{events?:readonly EventDraft[];cancel?:readonly {eventId:string;reasonCode:string}[]},r:Registry,key:LogicalOrderKey,chain:number){
  for(const c of effects.cancel??[]){
    const prev=s.pendingEvents.find(x=>x.eventId===c.eventId);if(!prev)throw Error('CANCELLATION_NOT_PENDING');
    terminal(s,prev,'CANCELLED',key,c.reasonCode);
  }
  for(const d of effects.events??[])scheduleMutable(s,d,r,d.dueSimMs===key.simMs?chain+1:0);
}
export function stepTimeline<T>(s:Timeline<T>,r:Registry,reducers:Reducers<T>,options:{recoverBarrier?:boolean}={}):StepResult<T>{
  const open=s.openTimestamp;
  if(s.barrier&&!options.recoverBarrier)return {state:s,transition:'BLOCK',reasonCode:'WP_CAUSAL_BARRIER'};
  const cmd=s.commands.filter(x=>x.status==='DURABLE_PENDING'&&x.effectiveSimMs!==null).sort((a,b)=>cmp(a.effectiveSimMs!,b.effectiveSimMs!)||cmp(a.commandSequence,b.commandSequence))[0];
  const evt=[...s.pendingEvents].sort(compareEvent)[0];
  if(evt&&(evt.dueSimMs<=s.simCursorMs||open&&evt.dueSimMs<open.simMs)||cmd&&(cmd.effectiveSimMs!<s.simCursorMs||open&&cmd.effectiveSimMs!<open.simMs))throw Error('CORRUPT_TIMELINE_ORDER');
  if(!open){
    const t=Math.min(cmd?.effectiveSimMs??Infinity,evt?.dueSimMs??Infinity);
    if(t<=s.admittedTargetSimMs){const n=clone(s);n.openTimestamp={simMs:t,lane:t===s.simCursorMs?'COMMANDS':'EVENTS'};return {state:n,transition:'OPEN'};}
    if(s.simCursorMs<s.admittedTargetSimMs){const n=clone(s);n.simCursorMs=n.admittedTargetSimMs;return {state:n,transition:'ADVANCE_EMPTY'};}
    return {state:s,transition:'IDLE'};
  }
  const t=open.simMs;
  if(t>s.admittedTargetSimMs||t<s.simCursorMs||t===s.simCursorMs&&open.lane!=='COMMANDS')throw Error('CORRUPT_OPEN_TIMESTAMP');
  if(open.lane==='EVENTS'){
    if(evt?.dueSimMs!==t){if(s.barrier)throw Error('BARRIER_EVENT_MISSING');const n=clone(s);n.openTimestamp!.lane='COMMANDS';return {state:n,transition:'ENTER_COMMANDS'};}
    if(s.barrier&&s.barrier.eventId!==evt.eventId)throw Error('BARRIER_EVENT_MISMATCH');
    if(open.lastEventKey&&compareEventKey(eventKey(evt),open.lastEventKey)<=0)throw Error('EVENT_ORDER_VIOLATION');
    if(s.sameTimestampEventCount>=int(r.maxEventsPerTimestamp,1))return {state:s,transition:'BLOCK',reasonCode:'EVENT_TIMESTAMP_LIMIT'};
    validateEventEnvelope(s.saveId,evt,r,s.wpMode);
    const n=clone(s);const key=eventOrder(evt);const eff=reducers.event(n.domain,clone(evt),key);
    if(eff.status==='WP_FAULT'){
      if(evt.phase<30||s.wpMode==='DISABLED')throw Error('INVALID_WP_FAULT');
      const fault=clone(s);fault.barrier={eventId:evt.eventId,dueSimMs:t,reasonCode:'WP_CAUSAL_BARRIER',sourceModule:'wp'};fault.wpMode='FAULTED_WAITING_RECOVERY';
      return {state:fault,transition:'BLOCK',reasonCode:'WP_CAUSAL_BARRIER'};
    }
    if(eff.status==='APPLIED')n.domain=eff.domain;else n.domain=clone(s.domain);
    const chain=n.immediateDepth[evt.eventId]??0;
    terminal(n,evt,eff.status==='APPLIED'?'RESOLVED':'CANCELLED',key,eff.status==='CANCELLED'?eff.reasonCode:undefined);n.openTimestamp!.lastEventKey=eventKey(evt);n.sameTimestampEventCount++;
    if(eff.status==='APPLIED')applyFutureEffects(n,eff,r,key,chain);
    if(n.barrier){if(eff.status!=='APPLIED')throw Error('BARRIER_CANNOT_CANCEL');n.barrier=null;n.wpMode='ENABLED';}
    return {state:n,transition:'EVENT',...(eff.status==='CANCELLED'?{reasonCode:eff.reasonCode}:{})};
  }
  if(s.barrier||evt?.dueSimMs===t)throw Error('EVENT_AFTER_LANE_CLOSED');
  if(cmd?.effectiveSimMs===t){
    if(open.lastCommandSequence!==undefined&&cmd.commandSequence<=open.lastCommandSequence)throw Error('COMMAND_ORDER_VIOLATION');
    validateCommandIdentity(s.saveId,cmd,r);
    const n=clone(s);const key=commandOrder(cmd);const eff=reducers.command(n.domain,clone(cmd),key);canonicalBytes(eff.result);
    const current=n.commands.find(c=>c.commandId===cmd.commandId)!;
    current.status=eff.status;current.terminalOrderKey=key;current.resultOrReason=clone(eff.result);
    n.openTimestamp!.lastCommandSequence=cmd.commandSequence;
    if(eff.status==='COMMITTED'){n.domain=eff.domain;applyFutureEffects(n,eff,r,key,0);}else n.domain=clone(s.domain);
    return {state:n,transition:'COMMAND'};
  }
  const n=clone(s);n.simCursorMs=t;n.openTimestamp=null;n.sameTimestampEventCount=0;return {state:n,transition:'CLOSE'};
}
export function advanceTimeline<T>(s:Timeline<T>,r:Registry,reducers:Reducers<T>,maxTransitions:number):{state:Timeline<T>;status:'IDLE'|'BLOCK'|'YIELD';transitions:number;reasonCode?:string}{
  int(maxTransitions,1);if(!s)throw Error('MISSING_TIMELINE');
  for(let i=0;i<maxTransitions;i++){const a=stepTimeline(s,r,reducers);s=a.state;
    if(a.transition==='IDLE'||a.transition==='BLOCK')return {state:s,status:a.transition,transitions:i,...(a.reasonCode?{reasonCode:a.reasonCode}:{})};
  }
  return {state:s,status:'YIELD',transitions:maxTransitions};
}

export function validateCommandIdentity(saveId:string,c:TimelineCommand,r:Registry):void{
  assertMachineId(c.intentId);assertMachineId(c.intentType);assertMachineId(c.argsSchemaVersion);
  int(c.commandSequence,1);int(c.receivedWallUtcMs);
  if(c.effectiveSimMs!==null)int(c.effectiveSimMs);
  if(typeof c.preconditionVersion==='number')int(c.preconditionVersion);else if(c.preconditionVersion!==undefined)assertMachineId(c.preconditionVersion);
  if(c.commandId!==entityId(saveId,'command',[c.intentId])||c.requestHash!==commandRequestHash(saveId,c.intentId,c.intentType,c.argsSchemaVersion,c.args,c.preconditionVersion))throw Error('COMMAND_ID_OR_REQUEST_PROVENANCE');
  const def=has(r.commands,c.intentType)?r.commands[c.intentType]:undefined;
  if(!def||def.argsSchemaVersion!==c.argsSchemaVersion||!def.acceptsArgs(c.args))throw Error('COMMAND_NOT_REGISTERED_OR_INVALID');
  if(c.status==='DURABLE_PENDING'){
    if(c.terminalOrderKey||c.cancellationAuditId||c.resultOrReason!==undefined||(c.effectiveSimMs===null?c.blockedReason!=='WAITING_CLOCK_CONFIRMATION':c.blockedReason!==undefined))throw Error('INVALID_DURABLE_COMMAND');
  }else if(c.status==='COMMITTED'||c.status==='REJECTED_WITH_REASON'){
    if(c.effectiveSimMs===null||!c.terminalOrderKey||!equalCanonical(c.terminalOrderKey,commandOrder(c))||c.cancellationAuditId||c.blockedReason||c.resultOrReason===undefined)throw Error('INVALID_TERMINAL_COMMAND');
  }else if(c.status==='CANCELLED_BY_USER'){
    if(c.terminalOrderKey||c.blockedReason||!c.cancellationAuditId||c.resultOrReason===undefined)throw Error('INVALID_CANCELLED_COMMAND');
    assertMachineId(c.cancellationAuditId);
  }else throw Error('INVALID_COMMAND_STATUS');
  if(c.resultOrReason!==undefined)canonicalBytes(c.resultOrReason);
}

/**
 * Projection of the pure Timeline working snapshot, not a replacement for the
 * RC2 per-record/store projection and hashes in storage. Domain collections must
 * be normalized by the owner before passing them to this projection.
 */
export function timelineSemanticProjection<T>(t:Timeline<T>,projectDomain:(d:T)=>unknown):unknown{
  const {trustedWallUtcMs:_trusted,lastObservedWallUtcMs:_observed,pendingEvents,terminalEvents,commands,controlAudits,domain,...rest}=t;
  return {...rest,domain:projectDomain(domain),pendingEvents:[...pendingEvents].sort(compareEvent),
    terminalEvents:[...terminalEvents].sort((a,b)=>compareAscii(a.eventId,b.eventId)),
    commands:[...commands].sort((a,b)=>cmp(a.commandSequence,b.commandSequence)).map(({receivedWallUtcMs:_received,...c})=>c),
    controlAudits:[...controlAudits].sort((a,b)=>cmp(a.controlSequence,b.controlSequence)).map(({receivedWallUtcMs:_received,observedCursorMs:_seen,...a})=>a)};
}
