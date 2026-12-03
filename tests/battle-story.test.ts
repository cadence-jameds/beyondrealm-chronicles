import {describe,expect,it} from 'vitest';
import {buildBattleJournal,buildBattleRecap,type BattleRecapAction} from '../src/game/battle-recap';
import {battleStory,describeMoment} from '../src/ui/battle-story';
import {createCharacter,startBattle,stepBattle,type BattleState,type FormationMember} from '../src/rules';
const seed='e4'.repeat(32);
const make=(id:string,name:string,opts:Partial<Parameters<typeof createCharacter>[0]>={})=>createCharacter({id,name,seed,...opts});
function finish(s:BattleState){
 for(let n=0;n<700&&s.status==='ACTIVE';n++)s=stepBattle(s);
 expect(s.status).not.toBe('ACTIVE');return s;
}
const rival=(attack=9):FormationMember=>({character:make('beast','板岩獵獸',{baseHP:25}),row:0,column:1,naturalAttack:{domain:'weapon:unarmed',range:'MELEE_ADJACENT',dmg:attack,durationMs:2500,actionName:'裂石咬擊'}});
const principal=(hp=34):FormationMember=>({character:make('hero','林舟',{currentHP:hp,protagonist:true,gear:['plain-sword','wicker-shield']}),row:0,column:1});
const helper:FormationMember={character:make('helper','琳',{learned:['spring'],gear:['practice-bow']}),row:1,column:1,tactics:[{skillId:'spring',conditions:[{kind:'ALLY_HP_BELOW',value:55}],target:'LOWEST_HP'}]};
const makeBattle=()=>startBattle([principal(),helper],[rival()],seed,10000,{id:'story-fight',rescueKits:1});
describe('evidence-based adventure battle narrative',()=>{
 it('shows a live prologue without inventing upcoming hits or the result',()=>{
  const fresh=makeBattle();const first=buildBattleJournal(fresh);
  expect(first.outcome).toBe('ACTIVE');expect(first.actions).toEqual([]);expect(battleStory(first).outcome).toBe('交戰中');
  const cast=buildBattleJournal(stepBattle(fresh));
  expect(cast.actions.every(x=>x.kind==='STARTED')).toBe(true);
  expect(cast.actions.map(x=>x.skill)).toContain('泉之祈禱');
  expect(battleStory(cast).stats.heal).toBe(0);
  expect(buildBattleRecap(fresh)).toBeUndefined();
 });
 it('uses actual aimed technique and actual HP restoration, keeping a chronological, selective narrative and full record',()=>{
  const end=finish(makeBattle()), b=buildBattleRecap(end)!;
  const heal=end.logs.find(x=>x.kind==='RESOLVED'&&(x.healed??0)>0)!;
  expect(heal.healed).toBeGreaterThan(0);
  const story=battleStory(b), line=story.activity.find(x=>x.id===heal.id)!;
  expect(line.text).toContain('琳施放「泉之祈禱」，為林舟回復 '+heal.healed+' 點生命');
  expect(line.text).toContain((heal.targetHP!-heal.healed!)+' → '+heal.targetHP+' HP');
  expect(b.actions.some(x=>x.kind==='STARTED'&&x.actor==='板岩獵獸'&&x.skill==='裂石咬擊')).toBe(true);
  expect(b.actions.filter(x=>x.kind==='HIT'&&x.actor==='板岩獵獸').every(x=>x.skill==='裂石咬擊')).toBe(true);
  expect(story.activity.map(x=>x.id)).toEqual(end.logs.map(x=>x.id));
  expect(story.moments.length).toBeLessThanOrEqual(3);
  expect(story.moments.some(x=>x.label==='治療')).toBe(true);
  expect(story.stats.heal).toBe(end.logs.reduce((n,x)=>n+(x.healed??0),0));
  expect(b.actions.filter(x=>x.targetSide==='enemy').every(a=>a.targetHP===undefined)).toBe(true);
 });
 it('does not describe a miss as a hit or mix barrier absorption with healing',()=>{
  const b=buildBattleJournal(makeBattle());
  const action:BattleRecapAction={id:'observed',actor:'獵獸',target:'林舟',targetSide:'party',elapsedMs:5,kind:'HIT',actorSide:'enemy',skill:'裂石咬擊',detail:'未命中。',damage:0,absorbed:0};
  expect(describeMoment(action,b).label).toBe('落空');
  expect(describeMoment({...action,detail:'部分傷害由結界吸收。',absorbed:8},b).text).toContain('這一擊沒有傷到生命');
  expect(battleStory({...b,actions:[{...action,detail:'部分傷害由結界吸收。',absorbed:8}]}).stats).toMatchObject({shield:8,taken:0,heal:0});
 });
 it('adapts older v0.3 recap data without rewriting it and names retreat or rescue truthfully',()=>{
  const old=buildBattleRecap(finish(makeBattle()),undefined,false)!;
  const bytes=JSON.stringify(old);
  expect(old.actions.every(a=>!Object.hasOwn(a,'actorSide'))).toBe(true);
  expect(battleStory(old).stats.heal).toBeGreaterThan(0);
  expect(JSON.stringify(old)).toBe(bytes);
  const failed=finish(startBattle([principal(1)],[{...rival(50),naturalAttack:{...rival(50).naturalAttack!,durationMs:100}}],seed,10000,{id:'story-rescue',rescueKits:0}));
  const recovery=battleStory(buildBattleRecap(failed)!);
  expect(recovery.outcome).toBe('進入保護救援');
  expect(recovery.activity.some(m=>m.label==='隊員倒下')).toBe(true);
  expect(recovery.activity.some(m=>m.label==='救援結果'&&m.text.includes('無人能施救'))).toBe(true);
 });
});
