import { entityId, hashTagged } from '../kernel/canonical';
import { field } from './schema';
import { int, object, StorageFault, type DataObject } from './types';
export interface CommandIntent {
  readonly intentId: string;
  readonly intentType: string;
  readonly argsSchemaVersion: string;
  readonly args: DataObject;
  readonly receivedWallUtcMs: number;
  readonly preconditionVersion?: string;
}
export type AdmitClock = (manifest: DataObject, observedWallUtcMs:number) => DataObject;
export const DAY_MILLISECONDS = 86_400_000;
export const isPending = (status:unknown):boolean => status==='DURABLE_PENDING'||status==='PROCESSING';
export function requestHash(saveId:string,r:Pick<CommandIntent,'intentId'|'intentType'|'argsSchemaVersion'|'args'|'preconditionVersion'>):string {
  return hashTagged('ISEKAI-COMMAND-REQUEST-V1',[saveId,r.intentId,r.intentType,r.argsSchemaVersion,r.args,r.preconditionVersion??null]);
}
/** Evaluate a single observation. Any accepted interval and command are persisted by one CAS. */
export const admitClock:AdmitClock = (manifest, observed) => {
  const {saveId,simCursorMs,trustedWallUtcMs,admittedTargetSimMs,nextTimeDecisionOrdinal}=manifest;
  if (typeof saveId!=='string'||![simCursorMs,observed,trustedWallUtcMs,admittedTargetSimMs,nextTimeDecisionOrdinal].every(v=>int(v))) throw new StorageFault('INVALID_TIME');
  const old = Number(trustedWallUtcMs), delta = observed-old;
  if (!Number.isSafeInteger(delta)) throw new StorageFault('INVALID_TIME');
  const result:DataObject={...manifest,lastObservedWallUtcMs:observed};
  if (object(manifest.pendingTimeDecision)) return result; // Keep immutable endpoints.
  if (delta<0||delta>=90*DAY_MILLISECONDS) {
    const ordinal=Number(nextTimeDecisionOrdinal);
    if (!int(ordinal,1) || !int(ordinal+1,2)) throw new StorageFault('INVALID_TIME');
    result.pendingTimeDecision={decisionId:entityId(saveId,'clock-decision',[ordinal]),fromTrustedWallUtcMs:old,observedEndWallUtcMs:observed,proposedElapsedMs:Math.max(0,delta),reason:delta<0?'BACKWARD':'SUSPICIOUS_FORWARD',status:'UNRESOLVED'};
    result.nextTimeDecisionOrdinal=ordinal+1;
  } else {
    const next=Number(admittedTargetSimMs)+delta;
    if(!int(next)) throw new StorageFault('INVALID_TIME');
    result.admittedTargetSimMs=next;
    result.trustedWallUtcMs=observed;
  }
  return result;
};
export function allocateCommand(manifest:DataObject,intent:CommandIntent):DataObject {
  const {saveId,nextCommandSequence,simCursorMs,admittedTargetSimMs,openTimestamp}=manifest;
  if(typeof saveId!=='string'||!int(nextCommandSequence,1)||!int(nextCommandSequence+1,2)||!int(simCursorMs)||!int(admittedTargetSimMs)||!int(intent.receivedWallUtcMs)) throw new StorageFault('INVALID_TIME','Invalid intake clock/sequence');
  const effectiveSimMs = object(manifest.pendingTimeDecision) ? null : admittedTargetSimMs;
  if (effectiveSimMs===simCursorMs && openTimestamp===null) manifest.openTimestamp={simMs:simCursorMs,lane:'COMMANDS'};
  else if (effectiveSimMs===simCursorMs && (field(openTimestamp,'lane')!=='COMMANDS' || field(openTimestamp,'simMs')!==simCursorMs)) throw new StorageFault('COMMAND_ORDER_VIOLATION');
  manifest.nextCommandSequence=nextCommandSequence+1;
  return { commandId:entityId(saveId,'command',[intent.intentId]),intentId:intent.intentId,commandSequence:nextCommandSequence,intentType:intent.intentType,argsSchemaVersion:intent.argsSchemaVersion,args:intent.args,receivedWallUtcMs:intent.receivedWallUtcMs,
    effectiveSimMs,status:'DURABLE_PENDING',requestHash:requestHash(saveId,intent),...(intent.preconditionVersion===undefined?{}:{preconditionVersion:intent.preconditionVersion}),...(effectiveSimMs===null?{blockedReason:'WAITING_CLOCK_CONFIRMATION'}:{})};
}
