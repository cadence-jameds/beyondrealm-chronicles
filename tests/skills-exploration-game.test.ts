import {describe,expect,it} from 'vitest';
import {admitCommand,advanceTimeline,createTimeline,observeWall,type Timeline} from '../src/kernel';
import {ARGS,ADVENTURE_EDITION,reducers,registry} from '../src/game/simulation';
import {contract,decode,encode} from '../src/game/checkpoint';
import {initialGame,type Game} from '../src/game/town';
import {learn,recordUse} from '../src/rules';
import {fieldSkillRules} from '../src/expedition';
const wall=4_200_000,save='field-game-checkpoint',seed='e4'.repeat(32);
const plan={region:'meadow',depth:'1',route:'LEFT',purpose:'EXPLORE',policy:'STANDARD',cargo:'KEEP_ALL_IF_FITS',rations:3,bandages:1,potions:0,tools:0,shortcut:false};
function until(t:Timeline<Game>,now:number){
 let r=advanceTimeline(observeWall(t,wall+now),registry,reducers,2000);
 for(let i=0;i<4&&r.status==='YIELD';i++)r=advanceTimeline(r.state,registry,reducers,2000);
 expect(r.status,r.reasonCode).toBe('IDLE');
 return r.state;
}
function started(isNew:boolean,learned=true){
 const g=initialGame(save,seed,{starterKit:true});
 if(learned)g.characters.hero=learn(g.characters.hero!,'waylight');
 let t=createTimeline(save,wall,g);
 t=until(admitCommand(t,{intentId:'field-depart',intentType:'depart',argsSchemaVersion:ARGS,
  args:{...plan,...(isNew?{edition:ADVENTURE_EDITION}:{})}},wall,registry).state,0);
 expect(t.commands.find(c=>c.intentId==='field-depart')?.status).toBe('COMMITTED');
 return t;
}
function due(t:Timeline<Game>){return t.domain.active!.nextDueMs!;}
const receipts=(t:Timeline<Game>)=>Object.values(t.domain.receipts);
describe('exploration skill through the actual G06 game commands',()=>{
 it('charges once at start, persists pending work, awards magic:explore exactly once on completion',()=>{
  expect(new Set(Object.values(fieldSkillRules).map(s=>s.domain))).toEqual(new Set(['magic:explore']));
  let t=started(true);
  expect(t.domain.active?.plan.fieldSkillSnapshot).toEqual({hero:['waylight']});
  expect(t.domain.active?.plan.lootEdition).toBe(ADVENTURE_EDITION);
  while(t.domain.active?.status!=='EXPLORING')t=until(t,due(t));
  const before=t.domain.characters.hero!;
  expect(before.proficiency['magic:explore']).toBeUndefined();
  const atStart=due(t);
  const charged=until(t,atStart);
  expect(charged.domain.active?.fieldAction?.skillId).toBe('waylight');
  expect(charged.domain.characters.hero?.currentMP).toBe(before.currentMP-fieldSkillRules.waylight!.mp);
  expect(charged.domain.characters.hero?.proficiency['magic:explore']).toBeUndefined();
  expect(receipts(charged).filter(r=>r.type==='field-skill-cost')).toHaveLength(1);
  expect(receipts(charged).filter(r=>r.type==='field-skill-complete')).toHaveLength(0);
  const snapshot=encode(charged,1);
  contract.validateSnapshot(snapshot,undefined);
  const reloaded=decode(structuredClone(snapshot));
  expect(reloaded.domain.active?.fieldAction).toEqual(charged.domain.active?.fieldAction);
  const almost=until(reloaded,due(charged)-1);
  expect(almost.domain.characters.hero?.proficiency['magic:explore']).toBeUndefined();
  const done=until(almost,due(charged)), direct=until(charged,due(charged));
  expect(done.domain).toEqual(direct.domain);
  expect(done.terminalEvents).toEqual(direct.terminalEvents);
  expect(done.domain.characters.hero?.currentMP).toBe(charged.domain.characters.hero?.currentMP);
  expect(done.domain.characters.hero?.proficiency['magic:explore']).toEqual(recordUse(charged.domain.characters.hero!,'magic:explore').character.proficiency['magic:explore']);
  expect(receipts(done).filter(r=>r.type==='field-skill-cost')).toHaveLength(1);
  expect(receipts(done).filter(r=>r.type==='field-skill-complete')).toHaveLength(1);
  expect(done.domain.facts['meadow.n02:DISCOVERED']).toBeDefined();
  expect(done.domain.facts['meadow.n02:SURVEYED']).toBeUndefined();
  const final=until(done,60*60*1000);
  expect(receipts(final).filter(r=>r.type==='field-skill-complete')).toHaveLength(1);
 });
 it('keeps the legacy command byte-identical even when a character already knows the field skill',()=>{
  const legacy=started(false);
  const reference=started(false,false);
  expect(legacy.domain.active?.plan).toEqual(reference.domain.active?.plan);
  expect(legacy.domain.active?.plan).not.toHaveProperty('fieldSkillSnapshot');
  expect(legacy.domain.active?.plan).not.toHaveProperty('lootEdition');
  const done=until(legacy,60*60*1000), withoutSkill=until(reference,60*60*1000);
  expect(done.domain.settlement).toEqual(withoutSkill.domain.settlement);
  expect(done.terminalEvents).toEqual(withoutSkill.terminalEvents);
  expect(receipts(done).filter(r=>r.type.startsWith('field-skill'))).toHaveLength(0);
 });
});
