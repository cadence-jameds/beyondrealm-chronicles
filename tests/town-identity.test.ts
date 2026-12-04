import {describe, expect,it} from 'vitest';
import {TOWNS,TOWN_IDENTITIES} from '../src/game/world';
import {merchandise} from '../src/game/town';
import {ITEMS} from '../src/game/content';

describe('local town identities',()=>{
 it('presents five distinct themes and real local goods',()=>{
  expect(new Set(Object.values(TOWN_IDENTITIES).map(x=>x.tag)).size).toBe(5);
  const sellers=new Map<string,string>();
  const staples=['ration','potion','bandage','toolkit'];
  for(const town of Object.values(TOWNS)){
   expect(Object.values(town.services)).toHaveLength(5);
   const sold=merchandise(town.id);
   for(const staple of staples)expect(sold).toContain(staple);
   for(const id of sold.filter(id=>ITEMS[id]?.kind==='gear')){
    expect(sellers.has(id),`${id} already sold in ${sellers.get(id)}`).toBe(false);
    sellers.set(id,town.id);
   }
   const goods=TOWN_IDENTITIES[town.id].specialties;
   expect(goods).toHaveLength(3);
   expect(new Set(goods).size).toBe(3);
   for(const id of goods){
    expect(ITEMS[id]?.kind).toBe('gear');
    expect(merchandise(town.id)).toContain(id);
   }
  }
 });
});
