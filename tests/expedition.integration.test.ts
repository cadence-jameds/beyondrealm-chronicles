import {describe,expect,it} from 'vitest';
import {admitCommand,advanceTimeline,createTimeline,observeWall,type Canonical,type Timeline} from '../src/kernel';
import {ARGS,reducers,registry} from '../src/game/simulation';
import {contract,decode,encode} from '../src/game/checkpoint';
import {initialGame,goodsIn,quote,type Game} from '../src/game/town';
import {MINUTE} from '../src/expedition';
const ID='integration-save', SEED='e4'.repeat(32), ANCHOR=42_000;
const MAX=2_000;
const args={depth:'1',route:'LEFT',purpose:'EXPLORE',policy:'STANDARD',cargo:'KEEP_ALL_IF_FITS',rations:3,bandages:1,potions:0,tools:0,shortcut:false};
const run=(timeline:Timeline<Game>,elapsed:number)=>{
  let result=advanceTimeline(observeWall(timeline,ANCHOR+elapsed),registry,reducers,MAX);
  for(let retry=0;retry<4&&result.status==='YIELD';retry++) result=advanceTimeline(result.state,registry,reducers,MAX);
  expect(result.status).toBe('IDLE');
  return result.state;
};
const command=(t:Timeline<Game>, intentId:string,intentType:string,args:Canonical,elapsed:number)=>{
  const submitted=admitCommand(t,{intentId,intentType,argsSchemaVersion:ARGS,args},ANCHOR+elapsed,registry);
  const final=run(submitted.state,elapsed);
  const receipt=final.commands.find(c=>c.intentId===intentId);
  expect(receipt?.status,JSON.stringify(receipt?.resultOrReason)).toBe('COMMITTED');
  return final;
};
const start=()=>command(createTimeline(ID,ANCHOR,initialGame(ID,SEED)),'depart-1','depart',args,0);
function prepared(seed:string,offerIds: string[],buyKit:boolean){
  let s=createTimeline(ID,ANCHOR,initialGame(ID,seed.repeat(32)));
  for(const [i,offer] of offerIds.entries()) s=command(s,`hire-${i}`,'recruit',{offer},0);
  if(buyKit){
    const q=quote(s.domain,'toolkit',0);
    s=command(s,'buy-tools','buy',{item:'toolkit',quantity:1,version:q.version,expires:q.expiresAt,unit:q.total},0);
  }
  const q=quote(s.domain,'wood-shield',0);
  s=command(s,'buy-shield','buy',{item:'wood-shield',quantity:1,version:q.version,expires:q.expiresAt,unit:q.total},0);
  const shield=goodsIn(s.domain,'TOWN_STORAGE','wood-shield')[0]!;
  s=command(s,'equip-shield','equip',{character:'hero',itemId:shield.id},0);
  s=command(s,'move-support','swap',{from:2,to:4},0);
  return s;
}
describe('expedition game coordinator integration',()=>{
  it('validates fresh solo starter mine and meadow scouting over five actual game seeds each',()=>{
    for(const region of ['mine','meadow'] as const){
      const evidence=[];
      for(const seed of ['e4','54','91','3a','44']){
        const first=createTimeline(ID,ANCHOR,initialGame(ID,seed.repeat(32),{starterKit:true}));
        const departed=command(first,'depart-starter','depart',{...args,region},0);
        const settled=run(departed,60*MINUTE);
        const report=settled.domain.settlement!;
        expect(settled.domain.archive).toHaveLength(1);
        expect(goodsIn(settled.domain,'TOWN_STORAGE',region==='mine'?'mine-tag':'meadow-herb').length).toBeGreaterThan(0);
        evidence.push({seed,elapsedSeconds:Math.round(report.elapsedMs/1000),hp:settled.domain.characters.hero!.currentHP,
          end:report.endReason,termination:report.termination,combat:report.logs.some(l=>l.kind==='battle'),nodes:report.traveled,returned:report.returned});
      }
      console.log('First-use starter evidence',region,JSON.stringify(evidence));
      expect(evidence.every(e=>e.termination==='RETURNED_SAFE'&&e.hp>0)).toBe(true);
      expect(evidence.every(e=>e.nodes.includes(region+'.n02' as `${typeof region}.n02`))).toBe(true);
      expect(evidence.filter(e=>e.end==='OBJECTIVE_DONE').length).toBeGreaterThanOrEqual(4);
    }
  });

  it('drives real automatic combat and exactly one settlement from actual commands and elapsed time',()=>{
    const s=run(start(),60*MINUTE);
    expect(s.terminalEvents.some(e=>e.sourceId.startsWith('id:encounter:')&&e.terminalState==='RESOLVED')).toBe(true);
    expect(s.domain.active).toBeNull();
    expect(s.domain.archive).toHaveLength(1);
    expect(s.domain.archive[0]!.logs.some(e=>e.kind==='battle')).toBe(true);
    expect(goodsIn(s.domain,'EXPEDITION_SUPPLY')).toHaveLength(0);
    expect(goodsIn(s.domain,'EXPEDITION_CARGO')).toHaveLength(0);
    const resumed=run(structuredClone(s),120*MINUTE);
    expect(resumed.domain.archive).toHaveLength(1);
    expect(resumed.domain.settlement).toEqual(s.domain.settlement);
  });
  it('produces identical persisted domain, pending work and event lineage across offline slices',()=>{
    const a=run(start(),60*MINUTE);
    let b=start();
    for(let slice=1;slice<=6;slice++) b=run(structuredClone(b),slice*10*MINUTE);
    expect(b.domain).toEqual(a.domain);
    expect(b.pendingEvents).toEqual(a.pendingEvents);
    expect(b.terminalEvents).toEqual(a.terminalEvents);
    expect(b.simCursorMs).toBe(a.simCursorMs);
  });
  it('rehydrates an actual in-progress encounter and preserves its RNG and settlement',()=>{
    let during=start();
    for(let i=0;i<12&&!during.domain.battle;i++){
      const due=during.pendingEvents[0]?.dueSimMs;
      expect(due).toBeDefined();
      during=run(during,due!);
    }
    expect(during.domain.battle).not.toBeNull();
    const afterAction=run(during,during.domain.battle!.dueAt!);
    expect(afterAction.domain.battle?.pending.length).toBeGreaterThan(0);
    const bytes=encode(afterAction,1);
    contract.validateSnapshot(bytes,undefined);
    const saved=decode(structuredClone(bytes));
    expect(saved.domain.battle?.rng).toEqual(afterAction.domain.battle?.rng);
    expect(saved.domain.battle?.pending).toEqual(afterAction.domain.battle?.pending);
    const a=run(saved,60*MINUTE), b=run(afterAction,60*MINUTE);
    expect(a.domain.settlement).toEqual(b.domain.settlement);
    expect(a.domain.receipts).toEqual(b.domain.receipts);
    expect(a.terminalEvents).toEqual(b.terminalEvents);
  });
  it('accepts a return during physical movement and preserves the original queued arrival',()=>{
    const s=run(start(),30_000), before=s.domain.active!;
    expect(before.status).toBe('TRAVELING');
    const t=command(s,'return-1','safe-return',{expedition:before.plan.expeditionId},30_001);
    expect(t.domain.active?.segment).toEqual(before.segment);
    expect(t.domain.active?.status).toBe('TRAVELING');
    expect(t.domain.active?.latestDueOrdinal).toBe(before.latestDueOrdinal);
    const final=run(t,20*MINUTE);
    expect(final.domain.active).toBeNull();
    expect(final.domain.settlement?.endReason).toBe('MANUAL_RETREAT');
    expect(final.domain.settlement?.traveled).toEqual(['mine.n01']);
  });
  it('runs deep right/left trials using real purchases and returns after safe or downed outcomes',()=>{
    const trials=[
      {seed:'91',depth:'3',route:'RIGHT',purpose:'EXPLORE',offers:['recruit.ren','recruit.mira']},
      {seed:'44',depth:'4',route:'RIGHT',purpose:'CHALLENGE',offers:['recruit.eden','recruit.linn']},
      {seed:'3a',depth:'4',route:'LEFT',purpose:'RESOURCE',offers:['recruit.ren','recruit.mira']},
    ];
    const evidence=[];
    for(const t of trials){
      const s=prepared(t.seed,t.offers,true);
      const launched=command(s,`deep-depart-${t.seed}`,'depart',{...args,depth:t.depth,route:t.route,purpose:t.purpose,rations:5,bandages:2,tools:1,policy:'BREAKTHROUGH'},0);
      const result=run(launched,8*60*MINUTE);
      const report=result.domain.settlement;
      expect(result.domain.archive).toHaveLength(1);
      expect(result.domain.active).toBeNull();
      expect(report).not.toBe(null);
      expect(result.terminalEvents.some(e=>e.sourceId.startsWith('id:encounter:')&&e.terminalState==='RESOLVED')).toBe(true);
      evidence.push({seed:t.seed, goal:`${t.route}-B${t.depth}`,reached:report?.traveled,end:report?.endReason,termination:report?.termination,
        elapsedSeconds:Math.round((report?.elapsedMs??0)/1000),lift:!!result.domain.facts.ElevatorRepaired,boss:!!result.domain.facts.BossFirstDefeated});
    }
    console.log('Deep route evidence',JSON.stringify(evidence));
    expect(evidence.some(s=>s.lift)).toBe(true);
    expect(evidence.some(s=>s.reached?.includes('mine.n12'))).toBe(true);
    expect(evidence.some(s=>s.end==='PARTY_MEMBER_DOWNED'&&s.termination==='RETURNED_WITH_INJURIES_OR_LOSS')).toBe(true);
  });
});
