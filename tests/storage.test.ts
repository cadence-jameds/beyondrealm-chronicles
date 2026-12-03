import 'fake-indexeddb/auto';
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { FIXTURE_PROFILE, openSaveStore, PROTOTYPE_PROFILE, exportBackup, parseBackup, semanticHash, type Snapshot, type SaveStore } from '../src/storage';
import { SAVE_ID,START_WALL,fixtureGenesis,fixtureOptions,prototypeOptions,requestFor } from './storage-scenario';

const handles:SaveStore[]=[];
const open=async ()=>{const db=await openSaveStore(fixtureOptions);handles.push(db);return db;};
beforeEach(()=>{
  const named=new Map<string,Promise<void>>();
  vi.stubGlobal('navigator',{locks:{async request<T>(name:string,_opts:unknown,body:(lock:object)=>Promise<T>):Promise<T>{
    const last=named.get(name)??Promise.resolve();
    let unlock!:()=>void;
    const gate=new Promise<void>(r=>{unlock=r;});named.set(name,last.then(()=>gate));
    await last;
    try{return await body({name});}finally{unlock();}
  }}});
});
afterEach(async()=>{
  handles.splice(0).forEach(db=>db.close());
  await Promise.all([FIXTURE_PROFILE,PROTOTYPE_PROFILE].map(name=>new Promise<void>((resolve,reject)=>{
    const r=indexedDB.deleteDatabase(name);
    r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('delete blocked'));
  })));
  vi.unstubAllGlobals();
});
const started=async ()=>{
  const db=await open();
  const saved=await db.commit({saveId:SAVE_ID,expectedCommitVersion:null,next:fixtureGenesis()});
  return {db,saved};
};
const balance=(s:Snapshot|undefined)=>s?.wallets[0]?.data.balanceMinorUnits;

describe('Beyondrealm persistence, in vitro IndexedDB and lock shim',()=>{
  it('persistently commits a multi-store checkpoint that reopens',async()=>{
    const {db,saved}=await started();
    expect(typeof saved.manifest[0]?.data.canonicalStateHash).toBe('string');
    expect(balance(saved)).toBe(50);
    db.close();const other=await open();
    const restored=await other.read(SAVE_ID);
    expect(restored).toEqual(saved);
    expect(await other.saveIds()).toEqual([SAVE_ID]);
  });
  it('makes a conflicting CAS lose without partial rollback of either store',async()=>{
    const {db,saved}=await started(), second=await open();
    const a=structuredClone(saved),b=structuredClone(saved);
    a.manifest[0]!.data.commitVersion=1;b.manifest[0]!.data.commitVersion=1;
    a.characters[0]!.data.currentMP=9;b.characters[0]!.data.currentMP=2;
    const [r1,r2]=await Promise.allSettled([db.commit({saveId:SAVE_ID,expectedCommitVersion:0,next:a}),second.commit({saveId:SAVE_ID,expectedCommitVersion:0,next:b})]);
    expect(r1.status).toBe('fulfilled');expect(r2).toMatchObject({status:'rejected',reason:{code:'COMMIT_VERSION_CONFLICT'}});
    const authority=await db.read(SAVE_ID);expect(balance(authority)).toBe(50);expect(authority?.characters[0]?.data.currentMP).toBe(9);
  });
  it('rejects unknown fields and an incorrect derived index before writing',async()=>{
    const {db,saved}=await started(),next=structuredClone(saved);
    next.wallets[0]!.data.guess=2;next.manifest[0]!.data.commitVersion=1;
    await expect(db.commit({saveId:SAVE_ID,expectedCommitVersion:0,next})).rejects.toMatchObject({code:'INVALID_SCHEMA'});
    delete next.wallets[0]!.data.guess;
    next.wallets[0]!.indexes.walletCurrency=[SAVE_ID,'town','silver'];
    await expect(db.commit({saveId:SAVE_ID,expectedCommitVersion:0,next})).rejects.toMatchObject({code:'INVALID_INDEX'});
    expect(await db.read(SAVE_ID)).toEqual(saved);
  });
  it('rejects prototype and fixture cross-loads while the logical save ID is unchanged',async()=>{
    const {saved}=await started();const proto=await openSaveStore(prototypeOptions);handles.push(proto);
    expect(await proto.read(SAVE_ID)).toBeUndefined();
    await expect(openSaveStore({profile:PROTOTYPE_PROFILE})).rejects.toMatchObject({code:'SCHEMA_NOT_REGISTERED'});
    expect(()=>proto.stageBackup(exportBackup(saved))).toThrow('Incorrect backup profile or schema');
  });
  it('keeps immutable durable intent and simultaneous ordinal assignment',async()=>{
    const {db}=await started(), b=await open(), request=requestFor('intent-a');
    const [first,retry]=await Promise.all([db.acceptCommand(SAVE_ID,request),b.acceptCommand(SAVE_ID,request)]);
    expect(first).toEqual(retry);expect(first.data.commandSequence).toBe(1);expect(first.data.effectiveSimMs).toBe(0);
    expect(first.data.status).toBe('DURABLE_PENDING');
    const after=await db.acceptCommand(SAVE_ID,requestFor('intent-b',START_WALL+3));
    expect(after.data.commandSequence).toBe(2);expect(after.data.effectiveSimMs).toBe(3);
    await expect(db.acceptCommand(SAVE_ID,{...request,args:{caseId:'case-b',targetId:'town'}})).rejects.toMatchObject({code:'INTENT_CONFLICT'});
    const m=(await db.read(SAVE_ID))!.manifest[0]!.data;
    expect(m.admittedTargetSimMs).toBe(3);expect(m.openTimestamp).toEqual({simMs:0,lane:'COMMANDS'});
  });
  it('freezes a backwards clock interval through subsequent inbox observations',async()=>{
    const {db}=await started();
    const one=await db.acceptCommand(SAVE_ID,requestFor('intent-a',START_WALL-10));
    const two=await db.acceptCommand(SAVE_ID,requestFor('intent-b',START_WALL+10));
    expect([one.data.effectiveSimMs,two.data.effectiveSimMs]).toEqual([null,null]);
    expect(one.data.blockedReason).toBe('WAITING_CLOCK_CONFIRMATION');
    const m=(await db.read(SAVE_ID))!.manifest[0]!.data;
    expect(m.admittedTargetSimMs).toBe(0);expect(m.trustedWallUtcMs).toBe(START_WALL);
    expect(m.pendingTimeDecision).toMatchObject({observedEndWallUtcMs:START_WALL-10,proposedElapsedMs:0});
  });
  it('rejects a damaged backup and protects the existing save before explicit restoration',async()=>{
    const {db,saved}=await started();
    const b=exportBackup(saved),damaged=b.slice();damaged[damaged.length-33]^=1;
    expect(()=>db.stageBackup(damaged)).toThrow('Backup digest mismatch');
    const staged=db.stageBackup(b);
    const next=structuredClone(saved);
    next.manifest[0]!.data.commitVersion=1;
    next.characters[0]!.data.currentMP=4;
    await db.commit({saveId:SAVE_ID,expectedCommitVersion:0,next});
    await expect(db.restoreStaged(staged,{expectedCommitVersion:1})).rejects.toMatchObject({code:'RESTORE_CONFIRMATION_REQUIRED'});
    await expect(db.restoreStaged(staged,{expectedCommitVersion:1,confirmReplace:true,protectPrevious:async()=>{throw Error('not backed up');}})).rejects.toThrow('not backed up');
    expect((await db.read(SAVE_ID))?.characters[0]?.data.currentMP).toBe(4);
    const restored=await db.restoreStaged(staged,{expectedCommitVersion:1,confirmReplace:true,protectPrevious:async(bytes)=>expect(parseBackup(bytes).snapshot.characters[0]?.data.currentMP).toBe(4)});
    expect(balance(restored)).toBe(50);expect(restored.manifest[0]?.data.commitVersion).toBe(2);
    expect(semanticHash(restored)).toBe(semanticHash(saved));
  });
  it('rejects an unreceipted wallet mutation even if balance stays nonnegative',async()=>{
    const {db,saved}=await started(),next=structuredClone(saved);
    next.manifest[0]!.data.commitVersion=1;next.wallets[0]!.data.balanceMinorUnits=10;
    await expect(db.commit({saveId:SAVE_ID,expectedCommitVersion:0,next})).rejects.toMatchObject({code:'INSUFFICIENT_FUNDS'});
    expect(balance(await db.read(SAVE_ID))).toBe(50);
  });
  it('enters read-only mode rather than silently writing without Web Locks',async()=>{
    vi.stubGlobal('navigator',{});
    const db=await open();
    expect(db.readOnly).toBe(true);
    await expect(db.commit({saveId:SAVE_ID,expectedCommitVersion:null,next:fixtureGenesis()})).rejects.toMatchObject({code:'READ_ONLY_NO_WEB_LOCKS'});
  });
});
