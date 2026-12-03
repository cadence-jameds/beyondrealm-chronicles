import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {createTimeline} from '../src/kernel';
import {ITEMS} from '../src/game/content';
import {project} from '../src/game/projection';
import {addItem,initialGame} from '../src/game/town';

describe('object illustrations',()=>{
 it('ships a native WebP for every equipment, supply, material and quest item',()=>{
  for(const def of Object.values(ITEMS)){
   const filename=def!.art;
   const bytes=readFileSync(new URL('../public/art/items/'+filename+'.webp',import.meta.url));
   expect(bytes.subarray(0,4).toString(),filename).toBe('RIFF');
   expect(bytes.subarray(8,12).toString(),filename).toBe('WEBP');
  }
 });
 it('projects worn items separately from illustrated local supplies, gear and materials',()=>{
  const game=initialGame('item-art','59'.repeat(32),{starterKit:true});
  addItem(game,'copper-ore',1,'TOWN_STORAGE','town','test:ore');
  addItem(game,'wood-spear',1,'TOWN_STORAGE','town','test:spear');
  const view=project(createTimeline('item-art',1234,game));
  expect(view.people![0]!.equipment).toEqual(expect.arrayContaining([expect.objectContaining({title:'單手劍',image:'./art/items/plain-sword.webp'})]));
  expect(view.services!.bag!.cards).toEqual(expect.arrayContaining([
   expect.objectContaining({title:'乾糧',image:'./art/items/ration.webp',section:'補給'}),
   expect.objectContaining({title:'銅礦石',image:'./art/items/copper-ore.webp',section:'材料與任務物品'}),
   expect.objectContaining({title:'木槍',image:'./art/items/wood-spear.webp',section:'城庫裝備'}),
  ]));
  expect(view.services!.bag!.cards.some(i=>i.title==='單手劍')).toBe(false);
 });
});
