import { exportBackup, parseBackup, prependHashes, verifyHashes, type StagedBackup } from './backup';
import { admitClock, allocateCommand, isPending, requestHash, type AdmitClock, type CommandIntent } from './inbox';
import { makeRow, STORE_LAYOUT, validateShape, type PrototypeContract } from './schema';
import { fixtureGuard, prototypeTransition } from './guards';
import { emptySnapshot, FIXTURE_PROFILE, int, machineId, PROTOTYPE_PROFILE, same, StorageFault, STORE_NAMES, type DataObject, type Guard, type Profile, type Row, type Snapshot, type StoreName } from './types';

export * from './types';
export { makeRow, deriveIndexes, validateShape, type PrototypeContract } from './schema';
export { exportBackup, hashFields, parseBackup, semanticHash, verifyHashes, type StagedBackup } from './backup';
export { admitClock, requestHash, type AdmitClock, type CommandIntent } from './inbox';

export interface SchemaUpgradeInfo {
  readonly saveId:string;
  readonly fromSchemaVersion:string;
  readonly toSchemaVersion:string;
  readonly priorCommitVersion:number;
  readonly priorIntegrityHash:string;
}
export interface OpenOptions {
  profile:Profile;
  /** Required for prototype; fixture always has a separate registered contract. */
  prototype?:PrototypeContract;
  /** Additional mandatory verification for pins or content not covered by structural guards. */
  validateSnapshot?:Guard;
  /** Durably retain the exact pre-upgrade backup before changing an existing schema. */
  protectSchemaUpgrade?: (bytes:Uint8Array, info:SchemaUpgradeInfo)=>Promise<void>;
}
export interface CommitOptions {
  saveId:string;
  expectedCommitVersion:number|null;
  next:Snapshot;
  guard?:Guard;
}
export interface RestoreOptions {
  expectedCommitVersion:number|null;
  /** Omit to refuse to replace an existing save. Must durably protect the original bytes. */
  protectPrevious?: (verifiedBackup:Uint8Array) => Promise<void>;
  confirmReplace?:boolean;
}
export interface SaveStore {
  readonly profile:Profile;
  readonly readOnly:boolean;
  read(saveId:string):Promise<Snapshot|undefined>;
  saveIds():Promise<string[]>;
  commit(options:CommitOptions):Promise<Snapshot>;
  acceptCommand(saveId:string,intent:CommandIntent,clock?:AdmitClock):Promise<Row>;
  recoverProcessing(saveId:string):Promise<Snapshot|undefined>;
  stageBackup(bytes:Uint8Array):StagedBackup;
  restoreStaged(staged:StagedBackup,options:RestoreOptions):Promise<Snapshot>;
  close():void;
}

const fail = (code:string, why?:string):never => { throw new StorageFault(code,why); };
const idOk = (saveId:unknown):saveId is string=>typeof saveId==='string'&&machineId.test(saveId);
const versionOf = (s:Snapshot|undefined):number|null => {
  if (!s) return null;
  const v=s.manifest[0]?.data.commitVersion;
  return int(v) ? v : fail('INVALID_CHECKPOINT','Bad manifest commit version');
};
const storeRange = (saveId:string) => IDBKeyRange.bound([saveId],[saveId,[]]);
const pk = (store:StoreName,r:Row):IDBValidKey => store==='manifest' ? r.saveId : [r.saveId,r.recordKind,r.recordId];
const key = (r:Row):string=>JSON.stringify([r.recordKind,r.recordId]);
function req<T>(r:IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{
    r.addEventListener('success',()=>resolve(r.result),{once:true});
    r.addEventListener('error',()=>reject(r.error??new StorageFault('IDB_REQUEST_FAILED')),{once:true});
  });
}
function end(tx:IDBTransaction):Promise<void>{
  return new Promise((resolve,reject)=>{
    tx.addEventListener('complete',()=>resolve(),{once:true});
    tx.addEventListener('abort',()=>reject(tx.error??new StorageFault('IDB_ABORTED')),{once:true});
  });
}
function fault(cause:unknown):StorageFault {
  if (cause instanceof StorageFault) return cause;
  if (cause instanceof DOMException) {
    const code=cause.name==='QuotaExceededError'?'STORAGE_QUOTA_EXCEEDED':cause.name==='ConstraintError'?'UNIQUE_INDEX_CONFLICT':cause.name==='InvalidStateError'?'STORAGE_REOPEN_REQUIRED':'IDB_ABORTED';
    return new StorageFault(code,cause.message,{cause});
  }
  return new StorageFault('STORAGE_ERROR',cause instanceof Error?cause.message:String(cause),{cause});
}
function transaction(db:IDBDatabase,mode:IDBTransactionMode='readonly'):IDBTransaction {
  if(mode!=='readwrite')return db.transaction([...STORE_NAMES],mode);
  try {return db.transaction([...STORE_NAMES],mode,{durability:'strict'});}
  catch(error){if(error instanceof TypeError)return db.transaction([...STORE_NAMES],mode); throw error;}
}
async function rawSnapshot(tx:IDBTransaction, saveId:string):Promise<Snapshot|undefined> {
  const out=emptySnapshot();
  await Promise.all(STORE_NAMES.map(async store=>{
    const read:unknown[]=await req(tx.objectStore(store).getAll(store==='manifest'?saveId:storeRange(saveId)));
    out[store]=read as Row[];
  }));
  if(out.manifest.length>0) return out;
  if(STORE_NAMES.some(s=>out[s].length)) fail('INVALID_CHECKPOINT','Orphan rows without manifest');
  return undefined;
}
function structurallySame(a:Snapshot|undefined,b:Snapshot|undefined):boolean {
  if(!a||!b)return a===b;
  return STORE_NAMES.every(store=>{
    if(a[store].length!==b[store].length)return false;
    const rows=new Map(a[store].map(r=>[key(r),r]));
    return b[store].every(r=>same(rows.get(key(r)),r));
  });
}
function queueDiff(tx:IDBTransaction, old:Snapshot|undefined, next:Snapshot):void {
  for(const store of STORE_NAMES){
    const obj=tx.objectStore(store), prev=new Map(old?.[store].map(row=>[key(row),row])), fresh=new Map(next[store].map(row=>[key(row),row]));
    // Remove changed rows before putting any of the new values. This permits valid unique-index changes without transient index collisions.
    for(const [k,row] of prev)if(!same(row,fresh.get(k)))obj.delete(pk(store,row));
    for(const [k,row] of fresh)if(!same(row,prev.get(k)))obj.put(row);
  }
}
async function openDatabase(profile:Profile, factory:IDBFactory):Promise<IDBDatabase> {
  const open=factory.open(profile,1);
  return new Promise((resolve,reject)=>{
    let failed=false;
    const refuse=(err:unknown)=>{if(!failed){failed=true;reject(fault(err));}};
    open.addEventListener('blocked',()=>refuse(new StorageFault('DATABASE_UPGRADE_BLOCKED','Close older open tabs and retry')),{once:true});
    open.addEventListener('upgradeneeded',()=>{
      const db=open.result;
      try {
        if(failed){open.transaction?.abort();return;}
        for(const store of STORE_NAMES){
          const layout=STORE_LAYOUT[store];
          const s=db.createObjectStore(store,{keyPath:layout.keyPath,autoIncrement:false});
          for(const idx of layout.indexes) s.createIndex(idx.name,idx.keyPath,{unique:idx.unique,multiEntry:idx.multiEntry});
        }
      }catch(e){open.transaction?.abort();refuse(e);}
    },{once:true});
    open.addEventListener('error',()=>refuse(open.error),{once:true});
    open.addEventListener('success',()=>{
      const db=open.result;
      if(failed){db.close();return;}
      db.addEventListener('versionchange',()=>db.close());
      try {
        if(db.objectStoreNames.length!==STORE_NAMES.length)fail('INVALID_CHECKPOINT','Store layout changed');
        const tx=transaction(db);
        for(const store of STORE_NAMES) {
          const s=tx.objectStore(store), l=STORE_LAYOUT[store];
          if(!same(s.keyPath,l.keyPath)||s.autoIncrement||s.indexNames.length!==l.indexes.length)fail('INVALID_CHECKPOINT','Store layout changed: '+store);
          for(const x of l.indexes) {
            const i=s.index(x.name);
            if(i.keyPath!==x.keyPath||i.unique!==x.unique||i.multiEntry!==x.multiEntry)fail('INVALID_CHECKPOINT','Index layout changed: '+x.name);
          }
        }
        resolve(db);
      }catch(e){db.close();refuse(e);}
    },{once:true});
  });
}
export async function openSaveStore(options:OpenOptions):Promise<SaveStore> {
  const {profile, prototype,validateSnapshot,protectSchemaUpgrade}=options;
  if(profile!==FIXTURE_PROFILE && profile!==PROTOTYPE_PROFILE)return fail('SCHEMA_NOT_REGISTERED','Unknown database profile');
  if((profile===PROTOTYPE_PROFILE)!==Boolean(prototype))return fail('SCHEMA_NOT_REGISTERED','Prototype and fixture contracts must be explicitly separated');
  const factory=globalThis.indexedDB;
  if(!factory)return fail('STORAGE_UNAVAILABLE','IndexedDB unavailable');
  const locks=globalThis.navigator?.locks;
  const db=await openDatabase(profile,factory);
  const validation=(s:Snapshot,saveId:string,prior:Snapshot|undefined)=>{
    validateShape(s,saveId,prototype);
    if(prototype){
      prototype.validateSnapshot(s,prior);
      if(prior) prototypeTransition(s,prior);
    }
    else fixtureGuard(s,prior);
    validateSnapshot?.(s,prior);
  };
  async function read(saveId:string):Promise<Snapshot|undefined>{
    if(!idOk(saveId))return fail('INVALID_SAVE_ID');
    try {
      const tx=transaction(db), finished=end(tx);
      // Install an independent rejection handler before issuing any requests.
      void finished.catch(()=>{});
      const s=await rawSnapshot(tx,saveId);await finished;
      if(s){validation(s,saveId,undefined);verifyHashes(s,prototype);}
      return s;
    }catch(e){throw fault(e);}
  }
  async function writer<T>(saveId:string, body:()=>Promise<T>):Promise<T> {
    if(!idOk(saveId))return fail('INVALID_SAVE_ID');
    if(!locks?.request)return fail('READ_ONLY_NO_WEB_LOCKS','Web Locks unavailable; canonical writes refused');
    return locks.request('beyondrealm:save-writer:'+profile+':'+saveId,{mode:'exclusive'},async lock=>{
      if(!lock) return fail('READ_ONLY_NO_WEB_LOCKS');
      return body();
    });
  }
  /** All CPU validation/hash work before IDB. Equality against the preflight snapshot enforces all rechecked dependencies in the transaction. */
  async function write(saveId:string, expected:number|null, old:Snapshot|undefined, input:Snapshot, guard?:Guard, restoration=false):Promise<Snapshot>{
    if(versionOf(old)!==expected)return fail('COMMIT_VERSION_CONFLICT');
    const n = versionOf(input);
    if(!restoration && n !== (expected===null?0:expected+1) || n===null || !int(n))return fail('COMMIT_VERSION_CONFLICT','Candidate commit version does not advance by one');
    validation(input,saveId,restoration?undefined:old);
    guard?.(input,old);
    const next=prependHashes(input,prototype);
    if(!restoration && old){
      const from=old.manifest[0]!.data.saveSchemaVersion, to=next.manifest[0]!.data.saveSchemaVersion;
      if(from!==to){
        const oldHash=old.manifest[0]!.data.checkpointIntegrityHash;
        if(typeof from!=='string'||typeof to!=='string'||typeof oldHash!=='string'||!protectSchemaUpgrade||expected===null)
          return fail('SCHEMA_UPGRADE_PROTECTION_REQUIRED','A schema change requires an intact protected pre-upgrade backup');
        // This callback runs before the authoritative transaction. If backup persistence
        // fails, neither the CAS transaction nor edits to current authority can start.
        try {
          await protectSchemaUpgrade(exportBackup(old,prototype),Object.freeze({saveId,fromSchemaVersion:from,toSchemaVersion:to,priorCommitVersion:expected,priorIntegrityHash:oldHash}));
        } catch(error) {
          throw new StorageFault('SCHEMA_UPGRADE_BACKUP_FAILED','Unable to protect the original checkpoint; no upgrade was applied',{cause:error});
        }
      }
    }
    const tx=transaction(db,'readwrite'), finished=end(tx);
    void finished.catch(()=>{});
    try {
      const live=await rawSnapshot(tx,saveId);
      if(versionOf(live)!==expected||!structurallySame(live,old))fail('COMMIT_VERSION_CONFLICT','Stored authority changed since preflight');
      queueDiff(tx,live,next);
      await finished;
      return next;
    }catch(e){
      try{tx.abort();}catch{/* already aborted */}
      try{await finished;}catch{/* retain guard or storage error */}
      throw fault(e);
    }
  }
  const commit:SaveStore['commit']=async ({saveId,expectedCommitVersion,next,guard})=>{
    const candidate=structuredClone(next); // caller cannot mutate an admitted write
    return writer(saveId,async()=>write(saveId,expectedCommitVersion,await read(saveId),candidate,guard));
  };
  const acceptCommand:SaveStore['acceptCommand']=async (saveId,input,clock=admitClock)=>{
    const intent=structuredClone(input);
    return writer(saveId,async()=>{
      const old=await read(saveId);
      if(!old)return fail('SAVE_NOT_FOUND');
      const existing=old.commands.find(r=>r.recordKind==='command'&&r.data.intentId===intent.intentId);
      if (existing){
        const r=existing.data;
        if(r.intentType!==intent.intentType||r.argsSchemaVersion!==intent.argsSchemaVersion||r.preconditionVersion!==intent.preconditionVersion||!same(r.args,intent.args)||r.requestHash!==requestHash(saveId,intent))return fail('INTENT_CONFLICT');
        return existing;
      }
      const next=structuredClone(old), row=next.manifest[0]!;
      // Clock admission is a pure pre-transaction proposal. CAS binds it to the same durable commit as allocation and the inbox row.
      row.data=clock(row.data,intent.receivedWallUtcMs);
      const cmd=allocateCommand(row.data,intent);
      if(typeof cmd.commandId!=='string')return fail('INVALID_COMMAND');
      const command=makeRow('commands',saveId,'command',cmd.commandId,cmd,row.recordSchemaVersion);
      row.data.commitVersion=versionOf(old)!+1;
      next.commands.push(command);
      await write(saveId,versionOf(old),old,next);
      return command;
    });
  };
  const recoverProcessing:SaveStore['recoverProcessing']=async saveId=>writer(saveId,async()=>{
    const old=await read(saveId);
    if(!old || !old.commands.some(r=>r.recordKind==='command'&&r.data.status==='PROCESSING'))return old;
    const next=structuredClone(old);
    for(const row of next.commands)if(row.recordKind==='command'&&isPending(row.data.status)) row.data.status='DURABLE_PENDING';
    next.manifest[0]!.data.commitVersion=versionOf(old)!+1;
    return write(saveId,versionOf(old),old,next);
  });
  return {
    profile,readOnly:!locks?.request,read,commit,acceptCommand,recoverProcessing,
    async saveIds(){
      const tx=transaction(db), finished=end(tx);void finished.catch(()=>{});
      const keys=await req(tx.objectStore('manifest').getAllKeys());await finished;
      if(!keys.every(idOk))return fail('INVALID_CHECKPOINT','Invalid save primary key');
      return keys;
    },
    stageBackup(bytes){
      const {snapshot,staged}=parseBackup(bytes,prototype);
      validation(snapshot,staged.saveId,undefined);
      return staged;
    },
    async restoreStaged(staged,restore){
      // Do not trust a caller-provided StagedBackup object without checking its bytes again.
      const {snapshot,staged:verified}=parseBackup(staged.bytes,prototype);
      if(verified.saveId!==staged.saveId||verified.commitVersion!==staged.commitVersion||verified.checkpointIntegrityHash!==staged.checkpointIntegrityHash)return fail('INVALID_CHECKPOINT','Staging identity changed');
      validation(snapshot,verified.saveId,undefined);
      return writer(verified.saveId,async()=>{
        const current=await read(verified.saveId), expected=restore.expectedCommitVersion;
        if(versionOf(current)!==expected)return fail('COMMIT_VERSION_CONFLICT');
        if(current){
          if(!restore.confirmReplace||!restore.protectPrevious)return fail('RESTORE_CONFIRMATION_REQUIRED','Replacement requires explicit consent and a protected backup');
          await restore.protectPrevious(exportBackup(current,prototype));
          // Restore logical identity unchanged, but ensure no in-flight writer's old CAS version can match after restore.
          snapshot.manifest[0]!.data.commitVersion = Math.max(expected!,verified.commitVersion)+1;
        }
        return write(verified.saveId,expected,current,snapshot,undefined,true);
      });
    },
    close(){db.close();},
  };
}
