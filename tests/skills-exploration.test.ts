import {describe,expect,it} from 'vitest';
import {advance,depart,estimateExpedition,fieldSkillRules,forceDowned,makePlan,requestReturn,type Expedition,type ExpeditionContext,type NodeId,type RegionId} from '../src/expedition';
import {explorationSkills} from '../src/rules/skill-content/exploration';
const base={expeditionId:'field-test',departureSimMs:0,worldSeed:'17'.repeat(32),protagonistId:'hero',partyCharacterIds:['hero'],targetDepth:3 as const,routePreference:'LEFT' as const};
const ctx:ExpeditionContext={rations:20,toolkits:2,fieldCasters:[{characterId:'hero',hp:48,maxHP:80,mp:24,maxMP:45}]};
function survey(skill:string,nodeId:NodeId):Expedition{
 const regionId=nodeId.split('.')[0] as RegionId;
 const routePreference=nodeId==='mine.n06'||nodeId==='ruins.n04'?'MIDDLE':nodeId==='mine.n09'||nodeId==='meadow.n05'?'RIGHT':'LEFT';
 const plan=makePlan({...base,regionId,routePreference,fieldSkillSnapshot:{hero:[skill]}});
 const routeIndex=plan.outboundNodes.indexOf(nodeId);
 if(routeIndex<0)throw new Error('Test node not on route: '+nodeId);
 return {...depart(plan),status:'EXPLORING',currentNodeId:nodeId,nodeVisitId:'survey-case',routeIndex,traveled:plan.outboundNodes.slice(0,routeIndex+1),nextDueMs:1000};
}
const cases=[
 ['waylight','meadow.n01','DISCOVERY'],['trace-reading','mine.n02','CLUE'],['ground-listen','meadow.n03','RESOURCE'],
 ['amber-sieve','meadow.n03','RESOURCE'],['warm-camp','meadow.n01','HP'],['dew-renewal','meadow.n07','MP'],
 ['brace-timbers','mine.n06','WORK'],['lubricate-gears','mine.n09','WORK'],['quiet-bell','ruins.n04','WORK'],
 ['mirror-recon','meadow.n07','DISCOVERY'],['resonance-mark','meadow.n05','CLUE'],
] as const;
describe('learned expedition magic',()=>{
 it.each(cases)('resolves %s as distinct field behavior after real elapsed time', (id,node,benefit)=>{
  const before=survey(id,node),rule=fieldSkillRules[id]!,t=advance(before,1000,ctx);
  expect(explorationSkills[id]!.execution).toBe('EXPLORATION');
  expect(t.state.status).toBe('EVENT_HANDLING');
  expect(t.state.nextDueMs).toBe(1000+rule.seconds*1000);
  expect(t.effects.filter(e=>e.type==='FIELD_SKILL_COST')).toMatchObject([{skillId:id,mp:rule.mp,characterId:'hero'}]);
  expect(t.effects.some(e=>e.type==='FIELD_SKILL_COMPLETE')).toBe(false);
  expect(advance(t.state,t.state.nextDueMs!-1,ctx).effects).toEqual([]);
  const resumed=structuredClone(t.state);
  const done=advance(resumed,resumed.nextDueMs!,ctx);
  expect(done).toEqual(advance(t.state,t.state.nextDueMs!,ctx));
  const accepted=done.effects.filter(e=>e.type==='FIELD_SKILL_COMPLETE');
  expect(accepted).toHaveLength(1);
  expect(accepted[0]).toMatchObject({id:t.state.fieldAction!.id,skillId:id,domain:rule.domain,characterId:'hero'});
  expect(done.state.fieldSkillUses).toEqual([id]);
  if(benefit==='DISCOVERY'){
   const found=done.effects.filter((e):e is Extract<typeof e,{type:'WORLD_FACT'}>=>e.type==='WORLD_FACT'&&e.key.endsWith(':DISCOVERED'));
   expect(found.length).toBeGreaterThan(0);
   expect(done.state.surveyed).not.toContain(found[0]!.nodeId);
   expect(done.state.traveled).not.toContain(found[0]!.nodeId);
  }
  if(benefit==='CLUE')expect(done.effects).toEqual(expect.arrayContaining([expect.objectContaining({type:'WORLD_FACT',key:node+':CLUE_CONFIRMED'})]));
  if(benefit==='RESOURCE')expect(done.effects).toEqual(expect.arrayContaining([expect.objectContaining({type:'DROP',quantity:rule.amount,occurrenceId:t.state.fieldAction!.id})]));
  if(benefit==='HP'||benefit==='MP')expect(accepted[0]).toMatchObject({['restore'+benefit]:rule.amount});
  if(benefit==='WORK'){
   const baseline=advance({...before,plan:makePlan({...base,regionId:before.plan.dungeonId,routePreference:before.plan.routePreference})},1000,ctx);
   expect(done.state.mechanism).toBe(baseline.state.mechanism);
   expect(done.effects).toEqual(expect.arrayContaining([expect.objectContaining({type:'USE_SUPPLY',itemId:'toolkit'})]));
   expect(done.state.nextDueMs!-done.state.at).toBe(baseline.state.nextDueMs!-baseline.state.at-rule.amount);
  }
  expect(advance({...before,fieldSkillUses:[id]},1000,ctx).effects.some(e=>e.type==='FIELD_SKILL_COST')).toBe(false);
 });
 it('never casts without a valid opt-in caster, required supplies or MP; old plans have no added fields',()=>{
  expect(Object.keys(explorationSkills)).toHaveLength(11);
  expect(makePlan(base)).not.toHaveProperty('fieldSkillSnapshot');
  expect(makePlan(base)).not.toHaveProperty('lootEdition');
  expect(()=>makePlan({...base,fieldSkillSnapshot:{other:['waylight']}})).toThrow('INVALID_EXPEDITION_FIELD_SKILLS');
  expect(()=>makePlan({...base,fieldSkillSnapshot:{hero:['ember']}})).toThrow('INVALID_EXPEDITION_FIELD_SKILLS');
  const noCast=(s:Expedition,c:ExpeditionContext)=>expect(advance(s,1000,c).effects.some(e=>e.type==='FIELD_SKILL_COST')).toBe(false);
  noCast(survey('waylight','meadow.n01'),{...ctx,fieldCasters:[]});
  noCast(survey('waylight','meadow.n01'),{...ctx,fieldCasters:[{characterId:'hero',mp:0,maxMP:24}]});
  noCast(survey('waylight','meadow.n01'),{...ctx,fieldCasters:[{characterId:'hero',mp:20,maxMP:24,hp:0,maxHP:80}]});
  noCast(survey('quiet-bell','ruins.n04'),{...ctx,toolkits:0});
  noCast(survey('lubricate-gears','mine.n09'),{...ctx,toolkits:0});
  noCast(survey('warm-camp','meadow.n01'),{...ctx,fieldCasters:[{characterId:'hero',mp:20,maxMP:24,hp:80,maxHP:80}]});
 });
 it('charges once even if the player chooses to return during the action; no completion or bonus is awarded',()=>{
  const t=advance(survey('waylight','meadow.n01'),1000,ctx);
  const request=requestReturn(t.state,1001,'return-now',ctx);
  expect(request.effects.some(e=>e.type==='FIELD_SKILL_COST')).toBe(false);
  const done=advance(request.state,request.state.nextDueMs!,ctx);
  expect(done.state.status).toBe('RETURNING');
  expect(done.effects.some(e=>e.type==='FIELD_SKILL_COMPLETE'||e.type==='DROP')).toBe(false);
  expect(done.state).not.toHaveProperty('fieldAction');
 });
 it('stops work on downing with neither completion nor repeated costs',()=>{
  const t=advance(survey('warm-camp','meadow.n01'),1000,ctx);
  const rescue=forceDowned(t.state,1001,['hero'],ctx);
  expect(rescue.state.retreatLocked).toBe(true);
  expect(rescue.state.status).toBe('DISENGAGING');
  expect(rescue.state).not.toHaveProperty('fieldAction');
  const next=advance(rescue.state,rescue.state.nextDueMs!,ctx);
  expect(next.effects.some(e=>e.type==='FIELD_SKILL_COST'||e.type==='FIELD_SKILL_COMPLETE')).toBe(false);
 });
 it('uses at most one of multiple selected field options on the same visit',()=>{
  const before=survey('amber-sieve','meadow.n03');
  const plan=makePlan({...base,regionId:'meadow',fieldSkillSnapshot:{hero:['amber-sieve','ground-listen']}});
  const t=advance({...before,plan},1000,ctx);
  expect(t.effects.filter(e=>e.type==='FIELD_SKILL_COST')).toMatchObject([{skillId:'amber-sieve'}]);
  const done=advance(t.state,t.state.nextDueMs!,ctx);
  expect(done.effects.filter(e=>e.type==='FIELD_SKILL_COMPLETE')).toMatchObject([{skillId:'amber-sieve'}]);
  const fallback=advance({...before,plan},1000,{...ctx,fieldCasters:[{characterId:'hero',mp:4,maxMP:24}]});
  expect(fallback.effects.filter(e=>e.type==='FIELD_SKILL_COST')).toMatchObject([{skillId:'ground-listen'}]);
 });
 it('presents additive bounded cast allowance only when planning with pinned field spells',()=>{
  const bare=estimateExpedition(base), withSpells=estimateExpedition({...base,fieldSkillSnapshot:{hero:['waylight','quiet-bell']}});
  expect(withSpells.minMs).toBe(bare.minMs);
  expect(withSpells.maxMs-bare.maxMs).toBe(48000);
 });
});
