import {describe,expect,it} from 'vitest';
import {
  BOSS, EDGES, ENTRY, LIFT, MINUTE, NODES, SHORTCUT, advance, depart, findEdge,
  finishBattle, forceDowned, makePlan, pathToEntry, requestReturn,
  type Expedition, type ExpeditionEffect, type ExpeditionContext, type PlanInput,
  type WorldFacts,
} from '../src/expedition';

const base:PlanInput={
  expeditionId:'trip-01',saveId:'spec-save',departureSimMs:0,worldSeed:'a7'.repeat(32),
  protagonistId:'hero',partyCharacterIds:['hero','guide'],routePreference:'RIGHT',targetDepth:3,
};
function sandbox(input:Partial<PlanInput>={},ctx:ExpeditionContext={}){
  let facts:Record<string,boolean|undefined>={...ctx.facts};
  const effects:ExpeditionEffect[]=[];
  let rations=ctx.rations??12, toolkits=ctx.toolkits??1;
  const context=()=>({...ctx,facts,rations,toolkits});
  const push=(records:ExpeditionEffect[])=>{
    effects.push(...records);
    for(const record of records){
      if(record.type==='WORLD_FACT') facts[record.key]=true;
      if(record.type==='USE_SUPPLY' && record.itemId==='toolkit') toolkits--;
      if(record.type==='USE_SUPPLY' && record.itemId==='ration') rations--;
    }
  };
  let state=depart(makePlan({...base,...input},facts));
  function commit(next:ReturnType<typeof advance>){
    state=JSON.parse(JSON.stringify(next.state)) as Expedition;
    push(next.effects);
  }
  function step(through=state.nextDueMs??Number.MAX_SAFE_INTEGER){
    commit(advance(state,through,context()));
  }
  function until(through:number, autoBattle=true) {
    for(let limit=0;limit<200;limit++){
      if(state.status==='ENCOUNTER'&&autoBattle&&state.at+100<through){
        commit(finishBattle(state,state.at+100,'WON',context()));
      }else if(state.nextDueMs!==null&&state.nextDueMs<=through){step(through);}
      else return;
    }
    throw Error('test transition did not terminate');
  }
  return {get state(){return state;},get facts():WorldFacts{return facts;},get effects(){return effects;},context,commit,step,until};
}
describe('G04 prototype mine lifecycle',()=>{
  it('keeps the 12 fixed nodes, 13 fixed bidirectional edges, and physical lift gate',()=>{
    expect(NODES).toHaveLength(12);expect(EDGES).toHaveLength(13);
    expect(NODES.map(n=>n.exploreMs/MINUTE)).toEqual([3,9,6,24,30,30,36,26,25,22,10,6]);
    expect(EDGES.every(e=>e.moveTimeMs>0&&e.bidirectional)).toBe(true);
    expect(findEdge(ENTRY,LIFT,false)).toBeUndefined();
    expect(findEdge(LIFT,ENTRY,true)).toBe(SHORTCUT);
    expect(()=>makePlan({...base,useShortcut:true})).toThrow(/ELEVATOR_NOT_AVAILABLE/);
    expect(makePlan({...base,useShortcut:true},{ElevatorRepaired:true}).outboundNodes).toEqual([ENTRY,LIFT]);
  });
  it('commits an actual toolkit repair and traverses the time-bearing shortcut',()=>{
    const s=sandbox();
    s.until(8*60*MINUTE);
    expect(s.state.status).toBe('COMPLETED');
    expect(s.facts.ElevatorRepaired).toBe(true);
    expect(s.effects.filter(x=>x.type==='USE_SUPPLY'&&x.itemId==='toolkit')).toHaveLength(1);
    const stages=s.effects.filter(x=>x.type==='LOG');
    const fix=stages.find(x=>x.text.includes('升降梯已恢復'));
    const back=stages.find(x=>x.text.includes('撤回入口營地'));
    expect(back!.at-fix!.at).toBe(SHORTCUT.moveTimeMs);
    expect(s.effects.filter(x=>x.type==='SETTLE')).toHaveLength(1);
  });
  it('fixes only actual repair, not an inspection or node discovery, and does not auto-depart after return',()=>{
    const s=sandbox({}, {toolkits:0});
    s.until(8*60*MINUTE);
    expect(s.state.status).toBe('COMPLETED');
    expect(s.facts.ElevatorRepaired).toBeUndefined();
    expect(s.facts['mine.n09:CLUE_CONFIRMED']).toBe(true);
    s.until(300*24*60*MINUTE);
    expect(s.state.nextDueMs).toBeNull();
    expect(s.effects.filter(e=>e.type==='SETTLE')).toHaveLength(1);
  });
  it('preserves exact semantics under fragmented progress and reopen',()=>{
    const single=sandbox({routePreference:'LEFT',targetDepth:4,explorationPurpose:'CHALLENGE'});
    const splits=sandbox({routePreference:'LEFT',targetDepth:4,explorationPurpose:'CHALLENGE'});
    single.until(8*60*MINUTE);
    for(let h=1;h<=8;h++) splits.until(h*60*MINUTE);
    expect(single.state).toEqual(splits.state);expect(single.effects).toEqual(splits.effects);
    expect(single.facts.BossFirstDefeated).toBe(true);
    expect(single.effects.filter(e=>e.type==='START_BATTLE'&&e.encounter.isBoss)).toHaveLength(1);
    expect(()=>makePlan({...base,targetDepth:4,explorationPurpose:'CHALLENGE'},single.facts)).toThrow(/BOSS_ALREADY_DEFEATED/);
    const revisit=sandbox({targetDepth:4},{facts:single.facts});
    revisit.until(8*60*MINUTE);
    expect(revisit.effects.some(e=>e.type==='START_BATTLE'&&e.encounter.nodeId===BOSS)).toBe(false);
  });
  it('does not reveal a hidden deep node before traveling there',()=>{
    const s=sandbox({targetDepth:1});
    s.until(8*60*MINUTE);
    expect(s.facts['mine.n03:SURVEYED']).toBe(true);
    expect(s.facts['mine.n06:DISCOVERED']).toBe(true);
    expect(s.facts['mine.n07:DISCOVERED']).toBeUndefined();
    expect(s.facts['mine.n12:DISCOVERED']).toBeUndefined();
  });
  it('permits return at next safe edge rather than teleporting',()=>{
    const s=sandbox();
    s.step();
    const segment=s.state.segment!;
    expect(s.state.status).toBe('TRAVELING');
    s.commit(requestReturn(s.state,s.state.at,'return-1',s.context()));
    expect(s.state.segment).toEqual(segment);
    expect(s.state.latestDueOrdinal).toBe(1); // queued arrival remains valid
    expect(s.state.blockedReason).toMatch(/安全節點/);
    s.step();
    expect(s.state.segment?.from).toBe(ENTRY);
    expect(s.state.status).toBe('RETURNING');
    expect(s.state.nextDueMs).toBeGreaterThan(segment.dueAt);
    s.until(8*60*MINUTE);
    expect(s.state.endReason).toBe('MANUAL_RETREAT');
    expect(s.state.surveyed).toEqual([]);
  });
  it('rejects a manual request stamped at an unresolved due event',()=>{
    const s=sandbox();
    expect(()=>requestReturn(s.state,s.state.nextDueMs!,'return-1',s.context())).toThrow(/UNPROCESSED_EXPEDITION_EVENT/);
  });
  it('locks same-time multi-down once, protects the hero through positive-time return, exposes no ordinary drops',()=>{
    const s=sandbox();
    s.until(40*MINUTE,false);
    expect(s.state.status).toBe('ENCOUNTER');
    const t=s.state.at+2_000;
    s.commit(forceDowned(s.state,t,['hero','guide'],{...s.context(),unableToEscape:true}));
    expect(s.state.downedRecords).toHaveLength(2);
    expect(s.state.retreatLocked).toBe(true);
    expect(requestReturn(s.state,t,'return-2',s.context()).effects).toEqual([]);
    expect(forceDowned(s.state,t,['guide'],s.context()).effects).toEqual([]);
    s.commit(finishBattle(s.state,t+100,'PROTECTED_RECOVERY',s.context()));
    expect(s.state.status).toBe('DISENGAGING');
    s.step();
    expect(s.state.currentNodeId).toBe('mine.n02');
    expect(s.state.status).toBe('RESCUING');
    expect(s.state.nextDueMs).toBeGreaterThan(t);
    s.until(8*60*MINUTE);
    expect(s.state.retreatLocked).toBe(true);
    expect(s.state.status).toBe('COMPLETED');
    expect(s.state.downedRecords.map(x=>x.rescueStatus)).toEqual(['RETURNED','MISSING']);
    expect(s.effects.filter(e=>e.type==='DOWNS'&&e.first)).toHaveLength(1);
    expect(s.effects.filter(e=>e.type==='SETTLE')).toMatchObject([{settlement:{termination:'PROTAGONIST_PROTECTED_RECOVERY',cargoDisposition:'LOSE_UNPROTECTED'}}]);
    expect(s.effects.filter(e=>e.type==='DROP')).toHaveLength(0);
  });
  it('does not spend a second rescue kit or heal after G05 already adjudicated an injury',()=>{
    const s=sandbox({}, {bandages:1});
    s.until(40*MINUTE,false);
    const t=s.state.at+2_000;
    s.commit(forceDowned(s.state,t,['guide'],s.context()));
    s.commit(finishBattle(s.state,t+5000,'RETREAT',s.context()));
    s.until(8*60*MINUTE);
    expect(s.state.termination).toBe('RETURNED_WITH_INJURIES_OR_LOSS');
    expect(s.state.downedRecords[0]?.rescueStatus).toBe('RETURNED');
    expect(s.effects.filter(e=>e.type==='USE_SUPPLY'&&e.itemId==='bandage')).toHaveLength(0);
    expect(s.effects.filter(e=>e.type==='RECOVERY'&&e.mode==='STABILIZE')).toHaveLength(0);
  });
  it('deduplicates occurrence completion and leaves the original encounter state unchanged',()=>{
    const s=sandbox();
    s.until(40*MINUTE,false);
    const armed=s.state, now=armed.at+1000;
    s.commit(finishBattle(armed,now,'WON',s.context()));
    expect(armed.status).toBe('ENCOUNTER');
    expect(s.state.remainingNodeExploreMs).toBe(armed.remainingNodeExploreMs);
    expect(finishBattle(s.state,now,'WON',s.context()).effects).toEqual([]);
  });
  it('consumes a potion once at the safe boundary, waits for its positive duration and resumes the original visit',()=>{
    const s=sandbox({}, {potions:1});
    s.until(40*MINUTE,false);
    const t=s.state.at+1_000,visit=s.state.nodeVisitId,remaining=s.state.remainingNodeExploreMs;
    s.commit(finishBattle(s.state,t,'WON',{...s.context(),hpPercent:45}));
    expect(s.state.status).toBe('RESTING');
    expect(s.state.nextDueMs).toBeGreaterThan(t);
    expect(s.effects.filter(e=>e.type==='USE_SUPPLY'&&e.itemId==='potion')).toHaveLength(1);
    expect(s.effects.filter(e=>e.type==='RECOVERY'&&e.mode==='POTION')).toHaveLength(0);
    s.step();
    expect(s.effects.filter(e=>e.type==='RECOVERY'&&e.mode==='POTION')).toHaveLength(1);
    expect(s.state.status).toBe('EXPLORING');
    expect(s.state.nodeVisitId).toBe(visit);
    expect(s.state.remainingNodeExploreMs).toBe(remaining);
  });
  it('does not spend a potion below the irreversible safety decision threshold',()=>{
    const s=sandbox({}, {potions:1});
    s.until(40*MINUTE,false);
    s.commit(finishBattle(s.state,s.state.at+1_000,'WON',{...s.context(),hpPercent:24}));
    expect(s.state.status).toBe('RETURNING');
    expect(s.state.abortReason).toBe('RISK_LIMIT');
    expect(s.effects.filter(e=>e.type==='USE_SUPPLY'&&e.itemId==='potion')).toHaveLength(0);
  });
  it('returns on low supplies at known boundaries and never pathfinds through unknown routes',()=>{
    const s=sandbox({targetDepth:4},{rations:0});
    s.until(8*60*MINUTE);
    expect(s.state.endReason).toBe('SUPPLY_SHORTAGE');
    expect(s.state.status).toBe('COMPLETED');
    expect(pathToEntry('mine.n10',[ENTRY,'mine.n02'],false)).toBeNull();
  });
});
