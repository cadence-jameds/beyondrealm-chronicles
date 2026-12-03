import 'fake-indexeddb/auto';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { emptySnapshot,exportBackup,hashFields,makeRow,openSaveStore,parseBackup,PROTOTYPE_PROFILE,StorageFault,type PrototypeContract,type SaveStore } from '../src/storage';

const saveId='legacy-schema-qa';
const v1='record-v1-prototype',v2='record-v2-prototype';
const legacy=(schema:string,version:number,town?:string)=>{
  const snapshot=emptySnapshot();
  snapshot.manifest.push(makeRow('manifest',saveId,'manifest',saveId,{
    saveId,profile:'PROTOTYPE',saveSchemaVersion:schema,commitVersion:version,simCursorMs:0,admittedTargetSimMs:0,
    nextCommandSequence:1,nextControlSequence:1,nextTimeDecisionOrdinal:1,...hashFields(),
  },schema));
  snapshot.worldState.push(makeRow('worldState',saveId,'test-world','world',{seed:'1',...(town?{town}:{})},schema));
  return snapshot;
};
const contract=(versions:string[]):PrototypeContract=>({
  validateRow(_store,r){
    if(!versions.includes(r.recordSchemaVersion))throw new StorageFault('SCHEMA_NOT_REGISTERED');
    if(r.recordKind==='test-world'&&r.recordSchemaVersion===v2&&r.data.town!=='mossbridge')throw new StorageFault('INVALID_SCHEMA');
  },
  validateSnapshot:()=>{},
});
const legacyOnly=contract([v1]), both=contract([v1,v2]);
let db:SaveStore|undefined;
beforeEach(()=>{vi.stubGlobal('navigator',{locks:{request:<T>(_name:string,_options:object,run:(lock:object)=>Promise<T>)=>run({})}});});
afterEach(async()=>{
  db?.close();db=undefined;
  await new Promise<void>((resolve,reject)=>{const r=indexedDB.deleteDatabase(PROTOTYPE_PROFILE);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('blocked'));});
  vi.unstubAllGlobals();
});
const open=async(prototype:PrototypeContract,protectSchemaUpgrade?:Parameters<typeof openSaveStore>[0]['protectSchemaUpgrade'])=>{
  db?.close();
  db=await openSaveStore({profile:PROTOTYPE_PROFILE,prototype,protectSchemaUpgrade});
  return db;
};
it('requires a durably stored pre-upgrade backup; failed protection does not change the old IDB',async()=>{
  const initial=await(await open(legacyOnly)).commit({saveId,expectedCommitVersion:null,next:legacy(v1,0)});
  const prev=exportBackup(initial,legacyOnly);
  const upgraded=legacy(v2,1,'mossbridge');
  await expect((await open(both)).commit({saveId,expectedCommitVersion:0,next:upgraded})).rejects.toMatchObject({code:'SCHEMA_UPGRADE_PROTECTION_REQUIRED'});
  await expect((await open(both,async()=>{throw Error('disk full');})).commit({saveId,expectedCommitVersion:0,next:upgraded})).rejects.toMatchObject({code:'SCHEMA_UPGRADE_BACKUP_FAILED'});
  const actual=await(await open(legacyOnly)).read(saveId);
  expect(actual).toEqual(initial);
  expect(exportBackup(actual!,legacyOnly)).toEqual(prev);
});
it('retains the exact original old-readable bytes on one explicit additive schema transition',async()=>{
  const initial=await(await open(legacyOnly)).commit({saveId,expectedCommitVersion:null,next:legacy(v1,0)});
  const prev=exportBackup(initial,legacyOnly);
  const protectedCopies:Uint8Array[]=[];
  const candidate=await open(both,async(bytes,info)=>{
    expect(info).toMatchObject({saveId,fromSchemaVersion:v1,toSchemaVersion:v2,priorCommitVersion:0,priorIntegrityHash:initial.manifest[0]?.data.checkpointIntegrityHash});
    protectedCopies.push(bytes.slice());
  });
  const upgraded=await candidate.commit({saveId,expectedCommitVersion:0,next:legacy(v2,1,'mossbridge')});
  expect(upgraded.manifest[0]?.data.saveSchemaVersion).toBe(v2);
  await candidate.commit({saveId,expectedCommitVersion:1,next:legacy(v2,2,'mossbridge')});
  expect(protectedCopies).toEqual([prev]);
  expect(parseBackup(protectedCopies[0]!,legacyOnly).snapshot).toEqual(initial);
  await expect((await open(legacyOnly)).read(saveId)).rejects.toMatchObject({code:'SCHEMA_NOT_REGISTERED'});
});

it('aborts a partial storage failure after protection without replacing the old schema',async()=>{
  const initial=await(await open(legacyOnly)).commit({saveId,expectedCommitVersion:null,next:legacy(v1,0)});
  const protectedCopies:Uint8Array[]=[];
  const candidate=await open(both,async bytes=>{protectedCopies.push(bytes.slice());});
  const original=IDBObjectStore.prototype.put;
  try{
    IDBObjectStore.prototype.put=function(value:unknown,key?:IDBValidKey){
      if(this.name==='worldState'){
        this.transaction.abort();
        throw new DOMException('forced migration fault after manifest was queued','AbortError');
      }
      return key===undefined?original.call(this,value):original.call(this,value,key);
    };
    await expect(candidate.commit({saveId,expectedCommitVersion:0,next:legacy(v2,1,'mossbridge')})).rejects.toMatchObject({code:'IDB_ABORTED'});
  } finally { IDBObjectStore.prototype.put=original; }
  expect(protectedCopies).toEqual([exportBackup(initial,legacyOnly)]);
  expect(await(await open(legacyOnly)).read(saveId)).toEqual(initial);
});
