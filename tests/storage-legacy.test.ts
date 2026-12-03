import 'fake-indexeddb/auto';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {advanceTimeline,observeWall} from '../src/kernel';
import {decode,encode,contract} from '../src/game/checkpoint';
import {reducers,registry} from '../src/game/simulation';
import {openSaveStore,parseBackup,PROTOTYPE_PROFILE,type Data,type Row,type SaveStore,type Snapshot} from '../src/storage';
import expected from './storage-fixtures/v0.1-browser-expected.json';

const read=(name:string)=>new Uint8Array(readFileSync(new URL('./storage-fixtures/'+name,import.meta.url)));
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const road=read('v0.1-traveling.brc'),combat=read('v0.1-mid-combat.brc'),end=read('v0.1-expected-final.brc');
const compareStores=['worldState','characters','items','wallets','townJobs','quests','receipts','chronicleIndex','expeditionLogs'] as const;
let db:SaveStore|undefined;
beforeEach(()=>{vi.stubGlobal('navigator',{locks:{request:<T>(_name:string,_options:object,run:(lock:object)=>Promise<T>)=>run({})}});});
afterEach(async()=>{
  db?.close();db=undefined;
  await new Promise<void>((resolve,reject)=>{const r=indexedDB.deleteDatabase(PROTOTYPE_PROFILE);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('blocked'));});
  vi.unstubAllGlobals();
});
function priorFields(now:Data, legacy:Data, path:string):void {
  if(Array.isArray(legacy)){
    expect(Array.isArray(now),path).toBe(true);
    if(!Array.isArray(now))return;
    expect(now.length,path).toBe(legacy.length);
    for(let i=0;i<legacy.length;i++)priorFields(now[i]!,legacy[i]!,path+'.'+i);
  } else if(legacy&&typeof legacy==='object'){
    expect(now!==null&&typeof now==='object'&&!Array.isArray(now),path).toBe(true);
    if(now&&typeof now==='object'&&!Array.isArray(now))for(const [k,v] of Object.entries(legacy))priorFields(now[k]!,v,path+'.'+k);
  }else expect(now,path).toEqual(legacy);
}
function compareAuthority(got:Snapshot, old:Snapshot):void{
  for(const store of compareStores){
    const byId=new Map(got[store].map(r=>[r.recordId,r]));
    expect(byId.size,store).toBe(old[store].length);
    for(const row of old[store]){
      const actual=byId.get(row.recordId);
      expect(actual,row.recordId).toBeDefined();
      priorFields(actual!.data,row.data,store+'/'+row.recordId);
    }
  }
}
const asRecords=(rows:Row[],kind:string)=>rows.filter(r=>r.recordKind===kind);

describe('v0.1 production-exported snapshots, exact source provenance',()=>{
  it('verifies old binary hashes, frozen row versions, persisted active battle and event state',()=>{
    for(const [bytes,hash] of [[road,expected.travelingHash],[combat,expected.combatHash],[end,expected.finalHash]] as const){
      expect(sha(bytes)).toBe(hash);
      const {snapshot}=parseBackup(bytes,contract);
      expect(snapshot.manifest[0]?.data.saveSchemaVersion).toBe('record-v1-prototype');
    }
    const a=decode(parseBackup(road,contract).snapshot), c=decode(parseBackup(combat,contract).snapshot);
    expect(a.domain.active?.currentEdgeId).toBeTruthy();
    expect(c.domain.battle?.status).toBe('ACTIVE');
    expect(c.pendingEvents).not.toEqual([]);
    expect(c.domain.battle?.rng).toBeDefined();
  });
  for(const [label,bytes] of [['road leg',road],['mid-combat',combat]] as const){
    it('resumes immutable v0.1 '+label+' through v0.2 model and exact settlement authority',async()=>{
      const protectedCopies:Uint8Array[]=[];
      db=await openSaveStore({profile:PROTOTYPE_PROFILE,prototype:contract,protectSchemaUpgrade:async b=>{protectedCopies.push(b.slice());}});
      const staged=db.stageBackup(bytes);
      let snapshot=await db.restoreStaged(staged,{expectedCommitVersion:null});
      let timeline=observeWall(decode(snapshot),expected.finalWall);
      const saveId=staged.saveId;
      for(let i=0;i<256;i++){
        const result=advanceTimeline(timeline,registry,reducers,24);
        const ver=Number(snapshot.manifest[0]!.data.commitVersion);
        snapshot=await db.commit({saveId,expectedCommitVersion:ver,next:encode(result.state,ver+1)});
        timeline=decode(snapshot);
        if(result.status==='IDLE')break;
        expect(result.status).toBe('YIELD');
      }
      expect(timeline.domain.active).toBeNull();
      expect(timeline.domain.battle).toBeNull();
      expect(timeline.simCursorMs).toBe(expected.finalWall-1767340800000);
      expect(timeline.domain.archive).toHaveLength(1);
      expect(timeline.domain.settlement).not.toBeNull();
      const settlements=asRecords(snapshot.receipts,'prototype-receipt').filter(r=>r.data.value&&typeof r.data.value==='object'&&!Array.isArray(r.data.value)&&r.data.value.type==='settlement');
      expect(settlements).toHaveLength(1);
      compareAuthority(snapshot,parseBackup(end,contract).snapshot);
      expect(snapshot.manifest[0]?.data.saveSchemaVersion).toBe('record-v2-prototype');
      expect(protectedCopies).toHaveLength(1);
      expect(sha(protectedCopies[0]!)).toBe(sha(bytes));
    });
  }
});
