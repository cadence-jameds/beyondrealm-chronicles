import {describe,it,expect} from 'vitest';
import {createTimeline,admitCommand,advanceTimeline,observeWall} from '../src/kernel';
import {skillAccess,knowledgeBooks,rollKnowledgeBook} from '../src/game/skill-access';
import {addItem,initialGame,trainingReason,ownStock,transfer,equipOwned,type Game} from '../src/game/town';
import {ARGS,reducers,registry} from '../src/game/simulation';
import {decode,encode,contract} from '../src/game/checkpoint';
import {MONSTERS,ITEMS} from '../src/game/content';
import {TOWNS} from '../src/game/world';
import {skillAccess as access} from '../src/game/skill-access';
import {regionGraph} from '../src/expedition';
import {skills,grantExp,maxHP,maxMP,spendAttribute} from '../src/rules';
import {project} from '../src/game/projection';

const seed='54'.repeat(32),wall=1234;
const base=()=>initialGame('knowledge-book-test',seed,{starterKit:true});
const transferOrder={simMs:0,lane:1,commandSequence:1,effectOrdinal:0} as const;
const book=knowledgeBooks.find(x=>x.region==='quarry')!;
const ready=()=>{
 const g=base(),d=skills[book.skillId]!;
 const c=grantExp(g.characters.hero!,42_000);
 c.proficiency[d.domain]={level:d.minDomain??0,progressQ:0};
 if(d.prior)c.learned=[d.prior];
 g.characters.hero=c;
 return g;
};
const drain=(s:ReturnType<typeof createTimeline<Game>>,ms:number)=>{
 let out=advanceTimeline(observeWall(s,wall+ms),registry,reducers,3000);
 while(out.status==='YIELD')out=advanceTimeline(out.state,registry,reducers,3000);
 expect(out.status).toBe('IDLE');return out.state;
};

describe('learned knowledge has a real current or explicitly future source',()=>{
 it('uses a complete 186-entry registry with sensible chapter gates and no inaccessible current prerequisites',()=>{
  const sources=Object.entries(skillAccess);
  expect(sources).toHaveLength(186);
  for(const [id,s] of sources){
   if(s.kind==='future'){expect(s.level,id).toBeGreaterThan(50);continue;}
   const prereq=skills[id]!.prior;
   if(prereq)expect(access[prereq]?.kind,id+' requires '+prereq).not.toBe('future');
   expect(s.level,id).toBeLessThanOrEqual(50);
   if(s.kind==='mentor')expect(s.towns.every(t=>TOWNS[t].services.learn),id).toBe(true);
   if(s.kind==='book'){
    const region=regionGraph(s.region);
    expect(MONSTERS[s.monster]?.name,id).toBeTruthy();
    expect(s.monster,id).not.toBe(region.guardian);
    expect(ITEMS[s.itemId]?.kind,id).toBe('book');
   }
  }
  console.log('knowledge sources',Object.fromEntries(['mentor','book','future'].map(k=>[k,sources.filter(([,s])=>s.kind===k).length])));
 });
 it('book source roll is stable and wrong area does not generate a book',()=>{
  function roll(no:number){return rollKnowledgeBook({worldSeed:seed,saveId:'knowledge-book-test',occurrenceId:'enc:'+no,region:book.region,monster:book.monster});}
  const ids=Array.from({length:256},(_,i)=>i),found=ids.find(i=>roll(i));
  expect(found).toBeDefined();expect(roll(found!)).toEqual(roll(found!));
  const wrong=rollKnowledgeBook({worldSeed:seed,saveId:'knowledge-book-test',occurrenceId:'enc:'+found,region:'meadow',monster:book.monster});
  expect(wrong).toBeUndefined();
 });
 it('blocks scene and in-transit books, consumes one local volume through a real job, and preserves the learned result',()=>{
  const g=ready();
  const item=addItem(g,book.itemId,1,'SCENE_LOOT','test-scene','test-source');
  expect(trainingReason(g,g.characters.hero!,book.skillId)).toContain('帶回');
  transfer(g,item,1,'EXPEDITION_CARGO','test-exp','test-pickup',transferOrder);
  expect(trainingReason(g,g.characters.hero!,book.skillId)).toContain('帶回');
  transfer(g,item,1,'TOWN_STORAGE','town','test-return',transferOrder);
  expect(trainingReason(g,g.characters.hero!,book.skillId)).toBeNull();
  let t=createTimeline('knowledge-book-test',wall,g);
  t=admitCommand(t,{intentId:'book-learning',intentType:'job',argsSchemaVersion:ARGS,args:{character:'hero',kind:'LEARN',ability:book.skillId}},wall,registry).state;
  t=drain(t,0);
  expect(t.commands.at(-1)?.status).toBe('COMMITTED');
  expect(ownStock(t.domain,book.itemId)).toHaveLength(0);
  expect(t.domain.gold).toBe(129);
  t=drain(t,34999);expect(t.domain.characters.hero!.learned).not.toContain(book.skillId);
  const saved=encode(t,3);contract.validateSnapshot(saved,undefined);
  t=drain(decode(saved),35000);
  expect(t.domain.characters.hero!.learned).toContain(book.skillId);
  expect(t.domain.characters.hero!.currentHP).toBeLessThanOrEqual(maxHP(t.domain.characters.hero!));
  expect(t.domain.characters.hero!.currentMP).toBeLessThanOrEqual(maxMP(t.domain.characters.hero!));
  expect(project(t).services!.learn!.learn!.catalog.find(c=>c.id===book.skillId)?.facts).toEqual(expect.arrayContaining([expect.objectContaining({label:'已習得',value:'林舟'})]));
  expect(Object.values(t.domain.receipts).filter(r=>r.type==='job-complete')).toHaveLength(1);
 });
});

describe('actual defeated monsters can put a tome into returned cargo',()=>{
 it('uses the live encounter reducer to find a real tome, then stock on return (test-only prepared parties)',()=>{
  let witness:{book:string;source:string}|undefined;
  for(let n=1;n<=24&&!witness;n++){
   const save='tome-quest-'+n, seed=n.toString(16).padStart(2,'0').repeat(32),g=initialGame(save,seed,{starterKit:true});
   // QA setup only: an unlocked quarry and a prepared veteran. No drops, battle or learned data are injected.
   g.townId='ambermill';g.residences={hero:'ambermill'};
   for(const id of ['meadow','orchard'])g.facts['world-survey:'+id]={id:'qa:'+id,key:'world-survey:'+id,at:transferOrder};
   let hero=grantExp(g.characters.hero!,31_000);
   for(let i=0;i<28;i++)hero=spendAttribute(hero,'STR');
   for(let i=0;i<20;i++)hero=spendAttribute(hero,'VIT');
   hero.currentHP=maxHP(hero);hero.currentMP=maxMP(hero);g.characters.hero=hero;
   addItem(g,'ration',14,'TOWN_STORAGE','ambermill','prepared-food');
   const weapon=addItem(g,'oath-blade',1,'TOWN_STORAGE','ambermill','prepared-weapon');
   equipOwned(g,'hero',weapon.id,'equip-veteran',transferOrder);
   const pool=Object.values(g.items).filter(i=>ITEMS[i.definition]?.kind==='book');
   expect(pool).toHaveLength(0);
   let t=createTimeline(save,wall,g);
   t=admitCommand(t,{intentId:'venture-quarry',intentType:'depart',argsSchemaVersion:ARGS,args:{region:'quarry',edition:'adventure-loot-v1',depth:'3',route:'LEFT',purpose:'RESOURCE',policy:'THOROUGH',cargo:'KEEP_ALL_IF_FITS',rations:14,bandages:0,potions:0,tools:0,shortcut:false}},wall,registry).state;
   t=drain(t,0);expect(t.commands.at(-1)?.status).toBe('COMMITTED');
   t=drain(t,3*60*60_000);
   expect(t.domain.active).toBeNull();
   const tome=Object.values(t.domain.items).find(i=>ITEMS[i.definition]?.kind==='book'&&i.where==='TOWN_STORAGE'&&i.holder==='ambermill');
   if(!tome)continue;
   const definition=knowledgeBooks.find(v=>v.itemId===tome.definition)!;
   expect(definition.region).toBe('quarry');expect(tome.adventureOrigin?.region).toBe('quarry');
   expect(t.domain.settlement?.returned.some(s=>s.includes(ITEMS[tome.definition]!.name))).toBe(true);
   expect(Object.values(t.domain.receipts).filter(r=>r.type==='drop-roll'&&r.entity===tome.definition)).toHaveLength(1);
   const saved=encode(t,1);contract.validateSnapshot(saved,undefined);
   expect(ownStock(decode(saved).domain,tome.definition)).toHaveLength(1);
   witness={book:ITEMS[tome.definition]!.name,source:MONSTERS[definition.monster]!.name};
  }
  expect(witness).toBeDefined();
  console.log('actual defeated monster → book → town storage:',witness);
 });
});
