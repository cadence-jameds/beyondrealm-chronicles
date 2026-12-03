import {describe,expect,it} from 'vitest';
import {createTimeline} from '../src/kernel';
import {domains} from '../src/rules/catalog';
import {project} from '../src/game/projection';
import {initialGame,buy,quote,ownStock,equipOwned,unequipOwned,validateGame} from '../src/game/town';
import {contract,encode,decode} from '../src/game/checkpoint';
const make=()=>createTimeline('ui-v03-fixture',1234,initialGame('ui-v03-fixture','59'.repeat(32),{starterKit:true}));
const order=(commandSequence:number)=>({simMs:0,lane:1,commandSequence,effectOrdinal:0} as const);

describe('v0.3 player-facing authority',()=>{
 it('projects all 22 novice proficiency domains including exploration training, with no phantom progress',()=>{
  const t=make();const p=project(t).people![0]!;
  expect(p.proficiencies?.map(s=>s.id)).toEqual([...domains]);
  expect(p.proficiencies?.every(d=>d.subtitle==='Lv.0'&&d.facts?.[0]?.value==='0%')).toBe(true);
  expect(p.proficiencies?.find(d=>d.id==='magic:explore')?.description).toContain('勘查或機關');
  expect(t.domain.characters.hero!.proficiency).toEqual({});
  expect(p.equipmentSlots?.map(s=>s.title)).toEqual(['主手','副手','身體','飾品','頭部','手部','足部']);
  expect(p.equipmentSlots?.[0]?.item?.title).toBe('單手劍');
  expect(p.equipmentSlots?.[1]?.item).toBeUndefined();
 });
 it('keeps sellable stock local, shows two-handed displacement, and does not duplicate on unequip/reload',()=>{
  const t=make(),g=t.domain;
  const q=quote(g,'wood-spear',0);expect(q.total).toBe(15);
  buy(g,'wood-spear',1,q.version,q.expiresAt,q.total,'shop:a',order(1));
  const first=project(t).services?.shop?.shop;
  expect(first?.silver).toBe(135);
  expect(first?.sell.some(c=>c.title==='木槍'&&c.unitPrice===7)).toBe(true);
  expect(first?.sell.some(c=>c.title==='單手劍')).toBe(false);
  const i=ownStock(g,'wood-spear')[0]!;
  equipOwned(g,'hero',i.id,'equip:a',order(2));
  const equipped=project(t).people![0]!.equipmentSlots!;
  expect(equipped[0]!.item?.id).toBe(equipped[1]!.item?.id);
  expect(equipped[0]!.item?.title).toBe('木槍');
  expect(project(t).services?.shop?.shop?.sell.some(c=>c.title==='木槍')).toBe(false);
  unequipOwned(g,'hero',i.id,'unequip:a',order(3));
  expect(g.characters.hero!.equipped.HAND_MAIN).toBeUndefined();
  expect(g.characters.hero!.equipped.HAND_OFF).toBeUndefined();
  expect(ownStock(g,'wood-spear')).toHaveLength(1);
  validateGame(g);
  const snap=encode(t,0);contract.validateSnapshot(snap,undefined);
  const emitted=project(decode(snap)).people![0]!;
  expect(emitted.equipmentSlots?.[0]?.choices?.some(c=>c.title==='木槍')).toBe(true);
 });
 it('keeps the original starter outfit unchanged when loading the legacy initial profile',()=>{
  const g=initialGame('old-fixture','59'.repeat(32));
  expect(g.starterKit).toBeUndefined();
  expect(g.characters.hero!.equipped).toMatchObject({HAND_MAIN:'rust-sword',BODY:'linen-coat'});
 });
});
