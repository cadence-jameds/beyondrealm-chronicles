import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createTimeline } from '../src/kernel';
import { encode, decode, contract } from '../src/game/checkpoint';
import { project } from '../src/game/projection';
import { finishJob, initialGame, startJob } from '../src/game/town';
import { TOWNS } from '../src/game/world';
import { expandedSkills, skills, monsterSkills } from '../src/rules';

describe('players can obtain and find the new skills',()=>{
 it('every new player skill has a real teacher and dedicated native WebP, not a monster-only ability',()=>{
  const teachers=new Set(Object.values(TOWNS).flatMap(t=>t.mentor));
  for(const [id,ability] of Object.entries(expandedSkills)){
   expect(teachers.has(id),id).toBe(true);
   expect(skills[id],id).toBe(ability);
   expect(Object.hasOwn(monsterSkills,id),id).toBe(false);
   const bytes=readFileSync(new URL('../public/art/abilities/'+id+'.webp',import.meta.url));
   expect(bytes.subarray(8,12).toString(),id).toBe('WEBP');
  }
  expect(Object.keys(skills).length).toBe(186);
  expect(Object.values(skills).filter(a=>a.domain.startsWith('magic:') )).toHaveLength(144);
  expect(Object.values(skills).filter(a=>a.domain.startsWith('faith:') )).toHaveLength(36);
 });
 it('pays once, does not learn before the real 35 second deadline, then renders the preserved knowledge',()=>{
  const t=createTimeline('training-game',1234,initialGame('training-game','59'.repeat(32),{starterKit:true})),g=t.domain;
  const key={simMs:0,lane:1,commandSequence:1,effectOrdinal:0} as const;
  const ctx={...key,commandSequence:2};
  const card=()=>project(t).services!.learn!.cards.find(a=>a.id==='creek-jet')!;
  expect(card()).toMatchObject({title:'水澗矢',section:'一般魔法',sourceKind:'mentor',image:'./art/abilities/creek-jet.webp'});
  expect(()=>startJob(g,'hero','LEARN','mirage-veil','wrong-mentor',key)).toThrow('此地導師不教授');
  const job=startJob(g,'hero','LEARN','creek-jet','real-learning',key);
  expect(g.gold).toBe(129);expect(job.finish).toBe(35000);
  expect(finishJob(g,job.id,'too-early',{...ctx,simMs:34999})).toBe(false);
  expect(g.characters.hero!.learned).not.toContain('creek-jet');
  expect(finishJob(g,job.id,'learn-due',{...ctx,simMs:35000})).toBe(true);
  expect(finishJob(g,job.id,'learn-due',{...ctx,simMs:35000})).toBe(false);
  expect(g.characters.hero!.proficiency['magic:water']).toBeUndefined();
  expect(card().actions![0]!.disabledReason).toBe('已習得');
  const snapshot=encode(t,1);
  contract.validateSnapshot(snapshot,undefined);
  expect(project(decode(snapshot)).people![0]!.learnedSkills).toEqual(expect.arrayContaining([expect.objectContaining({id:'creek-jet'})]));
 });
});
