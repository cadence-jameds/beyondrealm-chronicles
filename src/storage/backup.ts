import { canonicalBytes, canonicalDecode, compareBytes, concatBytes, hashTagged, hex, sha256, uint32, utf8 } from '../kernel/canonical';
import { orderedRows, projectionData, unpackRows, validateShape, type PrototypeContract } from './schema';
import { object, StorageFault, STORE_NAMES, type DataObject, type Snapshot } from './types';
const MAGIC = utf8('ISEKAI-BACKUP-V1\0');
const DOMAIN = utf8('ISEKAI-CHECKPOINT-V1\0');
const MAX_BYTES = 64 * 1024 * 1024;
export const FIXTURE_BACKUP_VERSION = 'isekai-backup-v1-rc2';
export const PROTOTYPE_BACKUP_VERSION = 'isekai-backup-v1-beyondrealm-prototype';
const version = (prototype?: PrototypeContract) => prototype ? PROTOTYPE_BACKUP_VERSION : FIXTURE_BACKUP_VERSION;
const fail = (why: string): never => { throw new StorageFault('INVALID_CHECKPOINT',why); };

function snapshotPayload(snapshot: Snapshot, prototype?: PrototypeContract): Uint8Array {
  const stores = Object.fromEntries(STORE_NAMES.map(store => [store,orderedRows(snapshot[store]).map(row=>{
    const {indexes: _indexes, ...r}=row;
    if (store !== 'manifest') return r;
    const {checkpointIntegrityHash: _self, ...data}=r.data;
    return {...r,data};
  })]));
  const body=canonicalBytes({backupVersion:version(prototype),stores});
  return body.length > MAX_BYTES ? fail('Backup exceeds safe local resource size') : body;
}
const digest = (body:Uint8Array) => sha256(concatBytes(DOMAIN,body));
export function semanticHash(snapshot: Snapshot, prototype?: PrototypeContract): string {
  return hashTagged('ISEKAI-STATE-V1',projectionData(snapshot,prototype));
}
export function prependHashes(snapshot: Snapshot, prototype?: PrototypeContract): Snapshot {
  const copy = structuredClone(snapshot), m = copy.manifest[0]?.data ?? fail('Missing manifest');
  m.canonicalStateHash = semanticHash(copy,prototype);
  m.checkpointIntegrityHash = hex(digest(snapshotPayload(copy,prototype)));
  return copy;
}
export function verifyHashes(snapshot: Snapshot, prototype?: PrototypeContract): void {
  const m = snapshot.manifest[0]?.data ?? fail('Missing manifest');
  if (m.canonicalStateHash !== semanticHash(snapshot,prototype)) fail('Semantic hash mismatch');
  if (m.checkpointIntegrityHash !== hex(digest(snapshotPayload(snapshot,prototype)))) fail('Checkpoint integrity mismatch');
}
export function exportBackup(snapshot:Snapshot, prototype?:PrototypeContract):Uint8Array{
  verifyHashes(snapshot,prototype);
  const bytes=snapshotPayload(snapshot,prototype);
  return concatBytes(MAGIC,uint32(bytes.length),bytes,digest(bytes));
}

export interface StagedBackup {
  readonly saveId:string;
  readonly commitVersion:number;
  readonly checkpointIntegrityHash:string;
  /** Internal integrity check revalidates bytes during restoration. */
  readonly bytes:Uint8Array;
}

export function parseBackup(bytes:Uint8Array, prototype?:PrototypeContract):{staged:StagedBackup;snapshot:Snapshot}{
  const sizeAt=MAGIC.length;
  if (bytes.length < sizeAt+4+32 || bytes.length > MAX_BYTES+sizeAt+4+32 || compareBytes(MAGIC,bytes.subarray(0,sizeAt))!==0) fail('Missing backup header or out-of-range size');
  const claimedSize=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(sizeAt), start=sizeAt+4;
  if(start+claimedSize+32!==bytes.length)fail('Backup byte length mismatch');
  const payload=bytes.subarray(start,start+claimedSize);
  const localDigest=digest(payload);
  if(compareBytes(localDigest,bytes.subarray(start+claimedSize))!==0)fail('Backup digest mismatch');
  let root: unknown;
  try {root=canonicalDecode(payload);}
  catch(error) {throw new StorageFault('INVALID_CHECKPOINT','Backup payload is not canonical',{cause:error});}
  if (compareBytes(canonicalBytes(root),payload)!==0) fail('Backup did not encode identically twice');
  if (!object(root) || Object.keys(root).length!==2 || root.backupVersion!==version(prototype) || !object(root.stores)) return fail('Incorrect backup profile or schema');
  const rows=root.stores.manifest;
  if (!Array.isArray(rows) || rows.length!==1 || !object(rows[0]) || typeof rows[0].saveId!=='string') return fail('Invalid backup manifest envelope');
  const saveId=rows[0].saveId;
  const snapshot=unpackRows(root.stores,saveId);
  const m=snapshot.manifest[0]?.data ?? fail('Missing manifest');
  if(Object.hasOwn(m,'checkpointIntegrityHash')) fail('Integrity field present in canonical payload');
  m.checkpointIntegrityHash=hex(localDigest);
  validateShape(snapshot,saveId,prototype);
  verifyHashes(snapshot,prototype);
  const commitVersion=m.commitVersion;
  if(typeof commitVersion!=='number')return fail('Invalid backup commit version');
  return {snapshot,staged:Object.freeze({saveId,commitVersion,checkpointIntegrityHash:m.checkpointIntegrityHash,bytes:bytes.slice()})};
}

export function hashFields(): Pick<DataObject,'canonicalStateHash'|'checkpointIntegrityHash'> {
  return {canonicalStateHash:'0'.repeat(64),checkpointIntegrityHash:'0'.repeat(64)};
}
