import {describe,expect,it} from 'vitest';
import {hashTagged,type Canonical} from '../src/kernel';
import {MINUTE,advance,depart,finishBattle,forceDowned,makePlan,requestReturn,type ExpeditionContext,type PlanInput,type Transition} from '../src/expedition';
const wall=120_000, horizon=8*60*MINUTE;
const base:PlanInput={
  saveId:'legacy-mine-same',expeditionId:'legacy-mine-expedition',
  departureSimMs:wall,worldSeed:'80'.repeat(32),protagonistId:'hero',partyCharacterIds:['hero','ren'],
  targetDepth:4,routePreference:'RIGHT',explorationPurpose:'EXPLORE',
};
function trace(extra:Partial<PlanInput>,options:{returnAtLeg?:boolean;downed?:boolean;lift?:boolean}={}){
  const facts:Record<string,boolean|undefined>={...(options.lift?{ElevatorRepaired:true}:{})};
  let rations=5,bandages=2,toolkits=1;
  const context=():ExpeditionContext=>({facts,rations,bandages,toolkits,potions:2,hpPercent:options.downed?40:100});
  let s=depart(makePlan({...base,...extra},facts));
  const out:unknown[]=[s];
  function record(t:Transition){
    s=structuredClone(t.state);
    out.push([s,t.effects]);
    for(const e of t.effects){
      if(e.type==='WORLD_FACT')facts[e.key]=true;
      if(e.type==='USE_SUPPLY'){
        if(e.itemId==='ration')rations--;
        if(e.itemId==='toolkit')toolkits--;
        if(e.itemId==='bandage')bandages--;
      }
    }
  }
  let interrupted=false;
  for(let i=0;i<180&&s.status!=='COMPLETED';i++){
    if(options.returnAtLeg&&!interrupted&&s.status==='TRAVELING'){
      record(requestReturn(s,s.at+1000,'legacy-early-return',context()));interrupted=true;continue;
    }
    if(s.status==='ENCOUNTER'){
      if(options.downed&&!interrupted){
        record(forceDowned(s,s.at+1000,['hero','ren'],{...context(),unableToEscape:true}));
        record(finishBattle(s,s.at+500,'PROTECTED_RECOVERY',context()));
        interrupted=true;
      }
      else record(finishBattle(s,s.at+1000,'WON',context()));
      continue;
    }
    const due=s.nextDueMs!;
    if(due>horizon)throw new Error('Legacy fixture unexpectedly exceeds eight hours');
    record(advance(s,due,context()));
  }
  expect(s.status).toBe('COMPLETED');
  return hashTagged('legacy-0.1-expedition-trace',out as Canonical);
}
describe('legacy 0.1 G04 values retain the exact authoritative effects after additive expansion',()=>{
  it('matches the original source trace digest for B1/B4, repaired mine, manual return and all-down recovery',()=>{
    const actual=[
      trace({targetDepth:1,routePreference:'LEFT'}),
      trace({targetDepth:4,routePreference:'RIGHT',explorationPurpose:'CHALLENGE'}),
      trace({targetDepth:4,routePreference:'MIDDLE',useShortcut:true},{lift:true}),
      trace({targetDepth:2,routePreference:'RIGHT'},{returnAtLeg:true}),
      trace({targetDepth:1,routePreference:'LEFT'},{downed:true}),
    ];
    // Recorded from unmodified Git tree 116270f, before the v0.2 expansion.
    expect(actual).toEqual([
      '984f99dd72a3c62c1dd158edf2187729664585bc479b6ebafd49aba6a6487a2a',
      '7be1a06561247ecda735c159b2aa92ee0574e1b3ac9e7a79520008e13c62dd63',
      'acaafe00ab83b2c681051efbd946899e1338cbcf99e3db84055f7a24ceb64c31',
      '7ee7b0f9103126627c72c53871d8342cbb9d9e9118e1309df9789d42b2bd2142',
      '48d36daca887686865c6a12082b0d25fb51a557725ca16b94bce9c47a12810cb',
    ]);
  });
});
