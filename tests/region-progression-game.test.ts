import {describe, expect, it} from 'vitest';
import {admitCommand, advanceTimeline, createTimeline, observeWall, type Canonical, type Timeline} from '../src/kernel';
import {ARGS, ADVENTURE_EDITION, reducers, registry} from '../src/game/simulation';
import {contract, decode, encode} from '../src/game/checkpoint';
import {currentTown, initialGame, quote, townCount, type Game} from '../src/game/town';
import {REGION_PROGRESSION} from '../src/game/region-progression';
import {maxHP, nextLevelExp} from '../src/rules';
import {MINUTE, type RegionId} from '../src/expedition';
const at=42_000;
const seed='91'.repeat(32);
const initial=()=>createTimeline('regional-exp-sample',at,initialGame('regional-exp-sample',seed,{starterKit:true}));
const xp=(s:Timeline<Game>)=>{
 const c=s.domain.characters.hero!;
 return c.exp+Array.from({length:c.characterLevel-1},(_,i)=>nextLevelExp(i+1)).reduce((a,b)=>a+b,0);
};
function run(s:Timeline<Game>, observedMs=s.admittedTargetSimMs) {
 let r=advanceTimeline(observeWall(s,at+observedMs),registry,reducers,2000);
 for(let i=0;r.status==='YIELD'&&i<8;i++) r=advanceTimeline(r.state,registry,reducers,2000);
 expect(r.status).toBe('IDLE');
 return r.state;
}
function send(s:Timeline<Game>, intentId:string, intentType:string, args:Canonical, expected='COMMITTED') {
 const a=admitCommand(s,{intentId,intentType,argsSchemaVersion:ARGS,args},at+s.admittedTargetSimMs,registry);
 const r=run(a.state);
 const actual=r.commands.find(c=>c.commandId===a.command.commandId);
 expect(actual?.status,JSON.stringify(actual?.resultOrReason)).toBe(expected);
 return r;
}
function depart(s:Timeline<Game>, tag:string, region:RegionId, opts:{legacy?:boolean;depth?:number;purpose?:'RESOURCE'|'CHALLENGE'|'EXPLORE'}={}) {
 return send(s,tag,'depart',{region,depth:String(opts.depth??1),route:'LEFT',purpose:opts.purpose??'RESOURCE',
  policy:opts.purpose==='CHALLENGE'?'BREAKTHROUGH':'STANDARD',cargo:'KEEP_ALL_IF_FITS',rations:Math.min(5,townCount(s.domain,'ration')),bandages:Math.min(2,townCount(s.domain,'bandage')),potions:0,tools:0,shortcut:false,
  ...(opts.legacy?{}:{edition:ADVENTURE_EDITION})});
}
function finish(s:Timeline<Game>) {
 const next=run(s,s.admittedTargetSimMs+180*MINUTE);
 expect(next.domain.active).toBeNull();
 return next;
}
function supply(s:Timeline<Game>, tag:string, def:'ration'|'bandage', enough:number) {
 const quantity=enough-townCount(s.domain,def);
 if(quantity<=0)return s;
 const q=quote(s.domain,def,s.simCursorMs);
 return send(s,tag,'buy',{item:def,quantity,version:q.version,expires:q.expiresAt,unit:q.total});
}
function heal(s:Timeline<Game>, tag:string) {
 const hero=s.domain.characters.hero!;
 if(hero.currentHP===maxHP(hero))return s;
 const treated=send(s,tag,'job',{character:'hero',kind:'HP',ability:''});
 return run(treated,treated.admittedTargetSimMs+60*MINUTE);
}
const milestones=(s:Timeline<Game>)=>Object.values(s.domain.receipts).filter(r=>r.type==='region-experience');

describe('regional reward coordinator',()=>{
 it('admits guild transactions only in the issuing town, with active quests preserved in the field',()=>{
  let s=send(initial(),'take-patrol','accept-quest',{quest:'patrol'});
  s=depart(s,'guild-away','meadow');
  s=send(s,'remote-accept','accept-quest',{quest:'ore'},'REJECTED_WITH_REASON');
  s=send(s,'remote-turn-in','turn-in',{quest:'patrol'},'REJECTED_WITH_REASON');
  expect(s.domain.quests.patrol?.state).toBe('ACCEPTED');
  expect(s.domain.quests.ore).toBeUndefined();
  s=finish(s);
  s=send(s,'guild-accept-on-return','accept-quest',{quest:'ore'});
  expect(s.domain.quests.ore?.state).toBe('ACCEPTED');
 });

 it('reopens an older plan without increasing the encounter pool or retroactively awarding a survey',()=>{
  const before=depart(initial(),'same-intent','meadow',{legacy:true,depth:2});
  expect(before.domain.active?.plan.lootEdition).toBeUndefined();
  const snapshot=encode(before,1);contract.validateSnapshot(snapshot,undefined);
  const old=finish(decode(snapshot));
  const newVersion=finish(depart(initial(),'same-intent','meadow',{depth:2}));
  const xpOfBattle=(s:Timeline<Game>)=>s.domain.settlement!.logs
    .flatMap(l=>l.battleRecap?.actions??[]).reduce((n,a)=>n+(a.exp??0),0);
  expect(old.domain.facts['adventure-survey:meadow']).toBeUndefined();
  expect(milestones(old)).toHaveLength(0);
  expect(old.domain.settlement?.adventureEdition).toBeUndefined();
  expect(newVersion.domain.facts['adventure-survey:meadow']).toBeDefined();
  expect(newVersion.domain.settlement?.adventureEdition).toBe(ADVENTURE_EDITION);
  expect(xpOfBattle(old)).toBeGreaterThan(0);
  expect(xpOfBattle(newVersion)).toBe(xpOfBattle(old)*2);
  expect(xp(newVersion)-xp(old)).toBe(xpOfBattle(old)+REGION_PROGRESSION.meadow.xp.firstSurveyPool);
 });

 it('earns survey, turn-in and combat rewards in three regions without double-granting',()=>{
  let s=send(initial(),'accept-herbs','accept-quest',{quest:'meadow-material'});
  s=finish(depart(s,'meadow-out','meadow',{depth:2}));
  expect(s.domain.facts['world-survey:meadow']).toBeDefined();
  expect(s.domain.facts['adventure-survey:meadow']).toBeDefined();
  expect(milestones(s)).toHaveLength(1);
  const first=xp(s);
  expect(first).toBeGreaterThanOrEqual(REGION_PROGRESSION.meadow.xp.firstSurveyPool);
  const inventory=townCount(s.domain,'meadow-herb');
  expect(inventory).toBeGreaterThanOrEqual(2);
  s=send(s,'turn-herbs','turn-in',{quest:'meadow-material'});
  expect(xp(s)-first).toBe(REGION_PROGRESSION.meadow.xp.firstTurnInPool);
  expect(townCount(s.domain,'meadow-herb')).toBe(inventory-2);
  const turned=xp(s);
  s=send(s,'turn-herbs','turn-in',{quest:'meadow-material'});
  s=send(s,'turn-herbs-new-id','turn-in',{quest:'meadow-material'},'REJECTED_WITH_REASON');
  expect(xp(s)).toBe(turned);
  expect(milestones(s)).toHaveLength(2);
  s=supply(s,'buy-dry-food','ration',5);
  s=finish(depart(s,'meadow-out-again','meadow',{depth:1}));
  expect(milestones(s)).toHaveLength(2);
  s=heal(s,'heal-before-mine');
  s=supply(s,'buy-mine-food','ration',5);
  s=finish(depart(s,'mine-out','mine',{depth:1,purpose:'EXPLORE'}));
  expect(s.domain.facts['adventure-survey:mine']).toBeDefined();
  expect(xp(s)).toBeGreaterThan(turned);
  s=supply(s,'buy-travel-food','ration',5);
  s=send(s,'go-willow','travel',{town:'willow-village'});
  s=run(s,s.admittedTargetSimMs+180*MINUTE);
  expect(currentTown(s.domain)).toBe('willow-village');
  s=heal(s,'heal-before-willow');
  s=supply(s,'buy-willow-food','ration',5);
  s=finish(depart(s,'willow-out','willow',{depth:1}));
  expect(s.domain.facts['adventure-survey:willow']).toBeDefined();
  expect(s.domain.characters.hero!.characterLevel).toBeGreaterThanOrEqual(REGION_PROGRESSION.willow.suggestedLevels[0]);
  expect(milestones(s)).toHaveLength(4); // three first surveys, one real material delivery
  console.log('Regional command-only sample',JSON.stringify({level:s.domain.characters.hero!.characterLevel,earnedXp:xp(s),settled:s.domain.archive.map(r=>r.regionId),milestones:milestones(s).length}));
 });
 it('credits the first real guardian win once and does not reopen the one-time challenge',()=>{
  let s=send(initial(),'guardian-accept','accept-quest',{quest:'meadow-material'});
  s=finish(depart(s,'guardian-gather','meadow',{depth:2}));
  s=send(s,'guardian-turn','turn-in',{quest:'meadow-material'});
  s=heal(s,'guardian-heal');
  s=send(s,'guardian-hire-1','recruit',{offer:'recruit.ren'});
  s=send(s,'guardian-hire-2','recruit',{offer:'recruit.mira'});
  s=send(s,'guardian-hire-3','recruit',{offer:'recruit.eden'});
  s=send(s,'guardian-move-archer','swap',{from:2,to:4});
  for(let i=0;i<7;i++)s=send(s,'guardian-str-'+i,'stat',{character:'hero',attribute:'STR'});
  s=supply(s,'guardian-buy','ration',5);
  const before=xp(s);
  s=finish(depart(s,'guardian-fight','meadow',{depth:3,purpose:'CHALLENGE'}));
  expect(s.domain.facts['meadow:GuardianDefeated']).toBeDefined();
  const xpInAction=s.domain.settlement!.logs.flatMap(l=>l.battleRecap?.actions??[]).filter(a=>a.actor===s.domain.characters.hero!.name).reduce((n,a)=>n+(a.exp??0),0);
  expect(xp(s)-before).toBe(xpInAction+REGION_PROGRESSION.meadow.xp.firstGuardianPool/4);
  expect(milestones(s)).toHaveLength(6);
  const prior=xp(s);
  s=send(s,'guardian-retry','depart',{region:'meadow',depth:'3',route:'LEFT',purpose:'CHALLENGE',policy:'BREAKTHROUGH',cargo:'KEEP_ALL_IF_FITS',rations:0,bandages:0,potions:0,tools:0,shortcut:false,edition:ADVENTURE_EDITION},'REJECTED_WITH_REASON');
  expect(xp(s)).toBe(prior);
 });

});
