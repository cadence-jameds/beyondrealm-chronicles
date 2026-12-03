import 'fake-indexeddb/auto';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { admitCommand, advanceTimeline, createTimeline, observeWall, resolveClock } from '../src/kernel';
import { openSaveStore,PROTOTYPE_PROFILE,exportBackup,semanticHash,type SaveStore } from '../src/storage';
import { contract,decode,encode } from '../src/game/checkpoint';
import { initialGame } from '../src/game/town';
import { ARGS,reducers,registry } from '../src/game/simulation';
const saveId='qa-prototype-storage';
const wall=1_700_000_000_000;
let store:SaveStore|undefined;
beforeEach(()=>{
  vi.stubGlobal('navigator',{locks:{request:<T>(_name:string,_opts:object,callback:(lock:object)=>Promise<T>)=>callback({})}});
});
afterEach(async()=>{
  store?.close();store=undefined;
  await new Promise<void>((resolve,reject)=>{const r=indexedDB.deleteDatabase(PROTOTYPE_PROFILE);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('blocked'));});
  vi.unstubAllGlobals();
});
it('pins a prototype genesis, persists the backward clock and binds durable commands only after explicit reanchor',async()=>{
  store=await openSaveStore({profile:PROTOTYPE_PROFILE,prototype:contract});
  const t=createTimeline(saveId,wall,initialGame(saveId,'abcde000'.repeat(8)));
  const saved=await store.commit({saveId,expectedCommitVersion:null,next:encode(t,0)});
  const badClock=observeWall(decode(saved),wall-10);
  const intent=admitCommand(badClock,{intentId:'qa-accept-q1',intentType:'accept-quest',argsSchemaVersion:ARGS,args:{quest:'not-a-real-test-quest'}},wall-10,registry);
  const queued=await store.commit({saveId,expectedCommitVersion:0,next:encode(intent.state,1)});
  const loaded=decode((await store.read(saveId))!);
  expect(loaded.pendingTimeDecision?.observedEndWallUtcMs).toBe(wall-10);
  expect(loaded.commands[0]?.effectiveSimMs).toBeNull();
  const decision=resolveClock(loaded,'qa-reanchor',loaded.pendingTimeDecision!.decisionId,'REANCHOR_WITHOUT_ELAPSED',wall-10);
  const decided=await store.commit({saveId,expectedCommitVersion:1,next:encode(decision.state,2)});
  expect(decided.commands.find(r=>r.recordKind==='prototype-command')?.indexes.effectiveOrder).toEqual([saveId,0,1]);
  const advanced=advanceTimeline(decode(decided),registry,reducers,24).state;
  expect(advanced.commands[0]?.status).toBe('REJECTED_WITH_REASON');
  const end=await store.commit({saveId,expectedCommitVersion:2,next:encode(advanced,3)});
  const staged=store.stageBackup(exportBackup(end,contract));
  expect(staged.commitVersion).toBe(3);
  expect(semanticHash(end,contract)).not.toBe(semanticHash(queued,contract));
  expect((await store.read(saveId))?.commands).toHaveLength(2);
});

it('resumes a real prototype expedition from its atomic checkpoint and does not duplicate settlement',async()=>{
  store=await openSaveStore({profile:PROTOTYPE_PROFILE,prototype:contract});
  const base=createTimeline(saveId,wall,initialGame(saveId,'abcde000'.repeat(8)));
  const primary=await store.commit({saveId,expectedCommitVersion:null,next:encode(base,0)});
  const depart=admitCommand(decode(primary),{intentId:'qa-expedition-intent',intentType:'depart',argsSchemaVersion:ARGS,args:{depth:'1',route:'LEFT',purpose:'RESOURCE',policy:'STANDARD',cargo:'KEEP_ALL_IF_FITS',rations:4,bandages:1,potions:0,tools:0,shortcut:false}},wall,registry);
  const admitted=await store.commit({saveId,expectedCommitVersion:0,next:encode(depart.state,1)});
  const first=advanceTimeline(decode(admitted),registry,reducers,24).state;
  expect(first.commands[0]?.status).toBe('COMMITTED');
  expect(first.domain.active?.plan.partyCharacterIds).toHaveLength(1);
  expect(first.pendingEvents.length).toBeGreaterThan(0);
  await store.commit({saveId,expectedCommitVersion:1,next:encode(first,2)});
  store.close();
  store=await openSaveStore({profile:PROTOTYPE_PROFILE,prototype:contract});
  const read=await store.read(saveId);
  const loaded=decode(read!);
  let online=structuredClone(loaded);
  for(let h=1;h<=8;h++){
    const stepped=advanceTimeline(observeWall(online,wall+h*3_600_000),registry,reducers,10000);
    expect(stepped.status).toBe('IDLE');
    online=stepped.state;
  }
  let latest=observeWall(loaded,wall+8*3_600_000);
  let commitVersion=2;
  for(let n=0;n<32;n++){
    const batch=advanceTimeline(latest,registry,reducers,24);
    const checkpoint=await store.commit({saveId,expectedCommitVersion:commitVersion,next:encode(batch.state,++commitVersion)});
    latest=decode(checkpoint);
    if(batch.status==='IDLE')break;
    expect(batch.status).toBe('YIELD');
  }
  expect(latest.simCursorMs).toBe(8*3_600_000);
  expect(latest.domain.active).toBeNull();
  expect(latest.domain.archive).toHaveLength(1);
  expect(semanticHash(encode(latest,commitVersion),contract)).toBe(semanticHash(encode(online,commitVersion+8),contract));
  expect(latest.domain.settlement?.expeditionId).toBe(first.domain.active?.plan.expeditionId);
  expect(Object.values(latest.domain.receipts).filter(r=>r.type==='settlement')).toHaveLength(1);
  const reopened=decode((await store.read(saveId))!);
  expect(reopened.pendingEvents).toEqual([]);
  expect(reopened.domain.archive).toHaveLength(1);
  expect(advanceTimeline(reopened,registry,reducers,24).status).toBe('IDLE');
});
