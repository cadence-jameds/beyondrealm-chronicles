import {describe,expect,it} from 'vitest';
import {
  MINUTE, REGIONS, advance, depart, estimateActiveExpedition, estimateExpedition, estimateReturn, finishBattle, graphEdge,
  graphOutbound, makePlan, regionGraph, requestReturn, worldTransitAt, type Expedition, type ExpeditionContext,
  type ExpeditionEffect, type PlanInput, type RegionId, type Transition, type WorldFacts,
} from '../src/expedition';
const testPlan=(regionId:RegionId,which:number=1):PlanInput=>({
  saveId:'region-tests-save',expeditionId:`region-test-${which}`,departureSimMs:45_000,worldSeed:'91'.repeat(32),
  protagonistId:'hero',partyCharacterIds:['hero','mira'],regionId,targetDepth:regionGraph(regionId).maxDepth,routePreference:'MIDDLE',
  originTownId:'mossbridge',transitMs:4*MINUTE,worldRoute:['mossbridge','link-1',regionId],
});
function run(input:PlanInput,ctx:ExpeditionContext={}){
  let s=depart(makePlan(input,ctx.facts));
  const facts:Record<string,boolean|undefined>={...ctx.facts};
  const captured:ExpeditionEffect[]=[];
  function consume(t:Transition){
    s=JSON.parse(JSON.stringify(t.state)) as Expedition;
    captured.push(...t.effects);
    for(const effect of t.effects)if(effect.type==='WORLD_FACT')facts[effect.key]=true;
  }
  for(let i=0;i<130&&s.status!=='COMPLETED';i++){
    if(s.status==='ENCOUNTER')consume(finishBattle(s,s.at+1_000,'WON',{...ctx,facts}));
    else consume(advance(s,s.nextDueMs!,{...ctx,facts}));
  }
  return {state:s,facts: facts as WorldFacts,effects:captured};
}
describe('v0.2 G04 regions and time estimates',()=>{
 for(const graph of REGIONS.filter(r=>r.id!=='mine')){
  it(`traverses ${graph.id} branches, legitimate objective and bounded guardian chain`,()=>{
    const variant=testPlan(graph.id);
    const left=graphOutbound(graph.id,2,'LEFT','RESOURCE',false), middle=graphOutbound(graph.id,2,'MIDDLE','EXPLORE',false), right=graphOutbound(graph.id,2,'RIGHT','EXPLORE',false);
    expect(new Set([left.at(-1),middle.at(-1),right.at(-1)]).size).toBe(3);
    expect(graph.nodes.map(n=>n.id)).toEqual(Array.from({length:7},(_,n)=>`${graph.id}.n0${n+1}`));
    for(const e of graph.edges){expect(e.moveTimeMs).toBeGreaterThan(0);expect(graphEdge(e.b,e.a,false)).toEqual(e);}
    const peaceful=run({...variant,explorationPurpose:'RESOURCE'},{rations:5});
    expect(peaceful.state.status).toBe('COMPLETED');
    expect(peaceful.state.traveled.at(-1)).toBe(`${graph.id}.n07`);
    expect(peaceful.state.returnPath.at(-1)).toBe(graph.entry);
    expect(peaceful.facts[graph.guardianFactId]).toBeUndefined();
    expect(peaceful.facts[`${graph.id}.n04:CLUE_CONFIRMED`]).toBe(true);
    expect(peaceful.facts[`${graph.id}.n07:COMPLETED`]).toBe(true);
    expect(peaceful.effects.some(e=>e.type==='DROP'&&e.itemId===graph.dropId)).toBe(true);
    const battle=run({...testPlan(graph.id,2),explorationPurpose:'CHALLENGE'},{facts:peaceful.facts,rations:5});
    expect(battle.state.status).toBe('COMPLETED');
    expect(battle.state.endReason).toBe('OBJECTIVE_DONE');
    expect(battle.state.objectiveMet).toBe(true);
    expect(battle.facts[graph.guardianFactId]).toBe(true);
    expect(battle.effects.filter(e=>e.type==='START_BATTLE'&&e.encounter.monster===graph.guardian)).toHaveLength(1);
    expect(battle.effects.filter(e=>e.type==='SETTLE')).toMatchObject([{settlement:{regionId:graph.id,originTownId:'mossbridge',outcome:'FULL_SUCCESS'}}]);
    expect(()=>makePlan({...variant,explorationPurpose:'CHALLENGE'},battle.facts)).toThrow(/BOSS_ALREADY_DEFEATED/);
    // Ordinary fights emit only the area's own monster pool, and all these plans settle once.
    expect(peaceful.effects.filter(e=>e.type==='START_BATTLE').every(e=>e.type==='START_BATTLE'&&graph.ordinary.includes(e.encounter.monster))).toBe(true);
    expect(peaceful.effects.filter(e=>e.type==='SETTLE')).toHaveLength(1);
  });
 }
 it('uses five physically distinct non-mine topologies and routes every depth/branch',()=>{
   const areas=REGIONS.filter(x=>x.id!=='mine'), signatures=new Set<string>();
   for(const r of areas){
     signatures.add(r.edges.map(e=>[e.a.slice(-3),e.b.slice(-3)].join(':')).sort().join('|'));
     for(const branch of ['LEFT','MIDDLE','RIGHT'] as const){
       for(const [depth,purpose] of [[1,'EXPLORE'],[2,'RESOURCE'],[3,'EXPLORE'],[3,'CHALLENGE']] as const){
         const path=graphOutbound(r.id,depth,branch,purpose,false);
         for(let i=1;i<path.length;i++)expect(graphEdge(path[i-1]!,path[i]!,false)).toBeDefined();
       }
     }
   }
   expect(signatures.size).toBe(areas.length);
 });
 it('has a real timed ruins tool event and an honest no-tool walkthrough',()=>{
   const noTool=run({...testPlan('ruins'),targetDepth:2,explorationPurpose:'EXPLORE'},{toolkits:0,rations:3});
   const withTool=run({...testPlan('ruins'),targetDepth:2,explorationPurpose:'EXPLORE'},{toolkits:1,rations:3});
   expect(noTool.facts['ruins.n04:CLUE_CONFIRMED']).toBe(true);
   expect(noTool.facts['ruins.n04:COMPLETED']).toBeUndefined();
   expect(withTool.facts['ruins.n04:COMPLETED']).toBe(true);
   expect(withTool.effects.filter(e=>e.type==='USE_SUPPLY'&&e.itemId==='toolkit')).toHaveLength(1);
   expect(withTool.state.at-noTool.state.at).toBe(3*MINUTE);
 });
 it('derives all planning components from the exact path without a seed',()=>{
   const estimate=estimateExpedition({regionId:'meadow',targetDepth:2,routePreference:'LEFT',transitMs:4*MINUTE});
   expect(estimate).toMatchObject({outboundMs:4*MINUTE,routeMs:2*MINUTE,exploreMs:9*MINUTE,returnMs:6*MINUTE,minMs:21*MINUTE+2_000});
   expect(estimate.arrivalMinMs).toBe(estimate.minMs-1_000);
   expect(estimate.maxMs-estimate.minMs).toBe(estimate.battleReserveMs+estimate.restReserveMs);
   expect(()=>estimateExpedition({regionId:'meadow',targetDepth:4,routePreference:'LEFT'})).toThrow(/INVALID_TARGET_DEPTH/);
 });
 it('pins both sides of the chosen world transit route and counts pending outward travel before returning',()=>{
   const worldLegs=[{from:'mossbridge',to:'link-1',ms:MINUTE},{from:'link-1',to:'ferry',ms:3*MINUTE}];
   const plan=makePlan({...testPlan('ferry'),targetDepth:1,worldLegs});
   expect(()=>makePlan({...testPlan('ferry'),targetDepth:1,worldLegs,transitMs:MINUTE})).toThrow(/INVALID_EXPEDITION_WORLD_TRANSIT/);
   expect(plan.worldRoute).toEqual(['mossbridge','link-1','ferry']);
   const leaving=advance(depart(plan),plan.departureSimMs+1_000).state;
   const now=leaving.at+1_000, original=structuredClone(leaving);
   const estimate=estimateReturn(leaving,now);
   expect(estimate).toMatchObject({remainingMs:8*MINUTE-1_000,waitMs:4*MINUTE-1_000,travelMs:4*MINUTE,path:[],isScheduled:false});
   expect(leaving).toEqual(original);
   expect(worldTransitAt(leaving,leaving.at+2*MINUTE)).toEqual({at:'link-1',next:'ferry',progress:33,remainingMs:2*MINUTE});
   const canceled=requestReturn(leaving,now,'intent-return-region').state;
   const returning=advance(canceled,canceled.nextDueMs!).state;
   expect(returning.status).toBe('RETURNING');
   expect(returning.segment!.dueAt-returning.at).toBe(4*MINUTE);
   expect(worldTransitAt(returning,returning.at+3*MINUTE)).toEqual({at:'link-1',next:'mossbridge',progress:0,remainingMs:MINUTE});
   expect(estimateReturn(returning,returning.at+1_000)).toMatchObject({remainingMs:4*MINUTE-1_000,waitMs:0,isScheduled:true});
   const arrived=advance(returning,returning.nextDueMs!).state;
   expect(estimateActiveExpedition(arrived,arrived.at)).toMatchObject({arrivalMinMs:0,minMs:1_000});
 });
 it('keeps travel estimates independent of unknown RNG, reports only known paths during combat',()=>{
   const plan=makePlan({...testPlan('ridge'),targetDepth:2});
   let state=depart(plan);
   while(state.status!=='ENCOUNTER'&&state.nextDueMs!==null)state=advance(state,state.nextDueMs).state;
   expect(state.status).toBe('ENCOUNTER');expect(state.visit?.rng).toBeDefined();
   const mock={...state,visit:state.visit&&{...state.visit,rng:{initial:[0,0,0,1],state:[1,0,0,0],drawCounter:99}},pendingEncounterIds:['not-projection-input']};
   const est=estimateActiveExpedition(state,state.at);
   expect(est).toEqual(estimateActiveExpedition(mock,mock.at));
   expect(est.safeReturn).toMatchObject({remainingMs:null,waitMs:null,isScheduled:false,path:['ridge.n02','ridge.n01']});
   expect(est.safeReturn.travelMs).toBe(6*MINUTE);
   expect(est.safeReturn.reason).toContain('交戰');
 });
});
