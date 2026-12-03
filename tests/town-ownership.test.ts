import {describe,expect,it} from 'vitest';
import {grantExp,spendAttribute} from '../src/rules';
import {type LogicalOrderKey} from '../src/kernel';
import {addItem,acceptQuest,buy,count,equipOwned,finishJob,goodsIn,initialGame,quote,recruit,startJob,transfer,turnInQuest,validateGame} from '../src/game/town';
const seed='55'.repeat(32);
const command=(n:number,t=0)=>({simMs:t,lane:1,commandSequence:n,effectOrdinal:0} as const);
describe('town and inventory authority',()=>{
 it('charges a stable recruitment offer once and rejects a stale finite shop quote',()=>{
  const g=initialGame('town-fixture',seed);
  const q=quote(g,'wood-shield',0);
  recruit(g,'recruit.ren',seed,'hire-one',command(1));
  expect(()=>recruit(g,'recruit.ren',seed,'hire-two',command(2))).toThrow();
  expect(g.gold).toBe(105);
  buy(g,'wood-shield',1,q.version,q.expiresAt,q.total,'buy-one',command(3));
  expect(()=>buy(g,'wood-shield',1,q.version,q.expiresAt,q.total,'buy-two',command(4))).toThrow('報價');
  expect(g.gold).toBe(80);
  expect(goodsIn(g,'TOWN_STORAGE','wood-shield')).toHaveLength(1);
 });
 it('moves two-hand conflicts to town instead of duplicating hand-slot gear',()=>{
  const g=initialGame('gear-fixture',seed);
  g.characters.hero=spendAttribute(grantExp(g.characters.hero!,100),'STR',2);
  const shield=addItem(g,'wood-shield',1,'TOWN_STORAGE','town','gear-1');
  const big=addItem(g,'broadblade',1,'TOWN_STORAGE','town','gear-2');
  equipOwned(g,'hero',shield.id,'equip-one',command(1));
  equipOwned(g,'hero',big.id,'equip-two',command(2));
  expect(g.characters.hero!.equipped.HAND_MAIN).toBe('broadblade');
  expect(g.characters.hero!.equipped.HAND_OFF).toBe('broadblade');
  expect(goodsIn(g,'CHARACTER_EQUIPPED','broadblade','hero')).toHaveLength(1);
  expect(goodsIn(g,'TOWN_STORAGE','wood-shield')).toHaveLength(1);
  validateGame(g);
 });
 it('never treats in-transit ore as delivery and never duplicates the reward',()=>{
  const g=initialGame('quest-fixture',seed);
  const ore=addItem(g,'copper-ore',2,'EXPEDITION_CARGO','trip-fixture','ore-loot');
  acceptQuest(g,'ore','quest-accept',command(1));
  expect(()=>turnInQuest(g,'ore','premature',command(2))).toThrow();
  transfer(g,ore,2,'TOWN_STORAGE','town','settle-trip',command(3));
  turnInQuest(g,'ore','deliver',command(4));
  expect(count(g,'TOWN_STORAGE','copper-ore')).toBe(0);
  expect(g.gold).toBe(185);
  expect(()=>turnInQuest(g,'ore','repeat-pay',command(5))).toThrow();
  expect(g.gold).toBe(185);
 });
 it('checks logical order rather than only a matching timestamp',()=>{
  const g=initialGame('order-fixture',seed), before:LogicalOrderKey={simMs:8,lane:0,phase:10,sourceId:'mine',sourceOrdinal:1,eventId:'evt:example',effectOrdinal:0};
  g.evidence.push({id:'old',key:'ordinary-victory',at:before});
  acceptQuest(g,'patrol','quest-accept',command(1,8));
  expect(()=>turnInQuest(g,'patrol','premature',command(2,8))).toThrow();
  g.evidence.push({id:'new',key:'ordinary-victory',at:{...before,simMs:9}});
  turnInQuest(g,'patrol','deliver',command(3,9));
  expect(g.gold).toBe(176);
 });
 it('charges a town job only at start, preserves injury when restoring HP, and unlocks once',()=>{
  const g=initialGame('job-fixture',seed), hero=g.characters.hero!;
  hero.currentHP=4;hero.injuryGrade='MINOR';hero.traumaLoad=1;
  const j=startJob(g,'hero','HP',null,'job',command(1));
  expect(g.gold).toBe(142);expect(()=>startJob(g,'hero','MP',null,'overlap',command(2))).toThrow();
  expect(finishJob(g,j.id,'too-early',command(3,1))).toBe(false);
  expect(finishJob(g,j.id,'complete',command(4,j.finish))).toBe(true);
  expect(hero.currentHP).toBeGreaterThan(4);expect(hero.injuryGrade).toBe('MINOR');expect(hero.recoveryJobId).toBeUndefined();
  expect(finishJob(g,j.id,'complete-again',command(5,j.finish))).toBe(false);expect(g.gold).toBe(142);
 });
});
