import {describe,expect,it} from 'vitest';
import {advanceBattle,createCharacter,domains,equip,learn,skills,startBattle,stepBattle} from '../src/rules';
import type {BattleState,Character,FormationMember,Skill,SkillEffect} from '../src/rules';
import {canonicalBytes} from '../src/kernel/canonical';
import {elementalSkills} from '../src/rules/skill-content/elemental';
import {arcanaSkills} from '../src/rules/skill-content/arcana';
import {faithSkills} from '../src/rules/skill-content/faith';
const newBattle={...elementalSkills,...arcanaSkills,...faithSkills};
const seed='cc42'.repeat(16);
const fixtureBuff=(tag:Exclude<SkillEffect['tag'],'ENCHANT'>)=>({tag,amount:8,durationMs:9000,expiresAt:9000});
const char=(id:string,caster=false,hp=120,capHP=180)=>createCharacter({id,name:id,seed,protagonist:id==='hero',baseHP:capHP,baseMP:100,currentHP:hp,currentMP:65,learned:caster?['ember']:[]});
function withSkill(id:string):Character{
  const ordered:string[]=[];
  const load=(k:string)=>{
    if(ordered.includes(k))return;
    if(ordered.length>8)throw new Error('No legal prerequisite graph');
    const s=skills[k];
    if(!s)throw new Error('missing ' + k);
    if(s.prior)load(s.prior);
    ordered.push(k);
  };
  load(id);
  let c=equip(char('hero',false,40,180),'plain-sword');
  const learned=new Set(ordered);
  for(const ability of learned){
    const d=skills[ability]!;
    if(d.minDomain)c={...c,proficiency:{...c.proficiency,[d.domain]:{level:d.minDomain,progressQ:0}}};
    c=learn(c,ability);
  }
  return c;
}
function situation(id:string,ability:Skill):BattleState{
  const party:FormationMember[]=[
    {character:withSkill(id),row:0,column:1,tactics:[{skillId:id,target:'LOWEST_HP'}]},
    {character:equip(char('ally-a',false,45,140),'plain-sword'),row:0,column:2,tactics:[]},
    {character:equip(char('ally-b',false,65,180),'plain-sword'),row:2,column:1,tactics:[]},
  ];
  const enemies:FormationMember[]=[
    {character:char('foe-a',true,100,340),row:0,column:0,tactics:[],naturalArmor:{armor:24,mdef:12}},
    {character:char('foe-b',true,150,340),row:1,column:0,tactics:[],naturalArmor:{armor:26,mdef:12}},
    {character:char('foe-c',true,320,340),row:2,column:1,tactics:[],naturalArmor:{armor:28,mdef:14}},
  ];
  const b=startBattle(party,enemies,seed,0,{id:'full-skill-'+id});
  for(const e of b.enemies)e.shieldHP=24;
  for(const p of b.party){
    const tags=(ability.cleanse??[]).filter((tag):tag is Exclude<SkillEffect['tag'],'ENCHANT'>=>tag!=='ENCHANT');
    p.effects=Object.fromEntries(tags.map(tag=>[tag,fixtureBuff(tag)]));
  }
  return b;
}

describe('complete authored spell catalog',()=>{
  it('has exactly 144 general, 36 faith and six original weapon techniques, with all magic domains real',()=>{
    const all=Object.values(skills);
    expect(all.filter(x=>x.domain.startsWith('magic:'))).toHaveLength(144);
    expect(all.filter(x=>x.domain.startsWith('faith:'))).toHaveLength(36);
    expect(all.filter(x=>x.domain.startsWith('weapon:'))).toHaveLength(6);
    expect(all.filter(x=>x.execution==='EXPLORATION')).toHaveLength(11);
    expect(Object.keys(newBattle)).toHaveLength(148);
    expect(new Set(all.map(x=>x.name)).size).toBe(all.length);
    for(const d of domains){
      const catalog=all.filter(x=>x.domain===d);
      const expected=d.startsWith('weapon:')?1:d.startsWith('faith:')||d==='magic:earth'?12:11;
      expect(catalog.length,d).toBe(expected);
      if(!d.startsWith('weapon:'))expect(catalog.some(x=>!x.minDomain&&!x.prior),d).toBe(true);
      for(const skill of catalog)if(skill.prior)expect(Object.hasOwn(skills,skill.prior),skill.name).toBe(true);
    }
    const signatures=new Set<string>();
    for(const ability of Object.values(newBattle)){
      expect(ability.summary).toBeTruthy();
      // Explicitly ignore magnitude, mana cost, cooldown, tier, prerequisite and name.
      // Every new spell in a discipline changes actual delivery geometry, eligibility,
      // effect type or optional action and cannot be merely a stronger numeric variant.
      const signature=JSON.stringify([ability.domain,ability.kind,ability.range,ability.areaShape??null,
        !!ability.radius,ability.element??null,ability.eligibility??null,ability.effect?.tag??null,
        ability.effect&&'element' in ability.effect?ability.effect.element:null,ability.onHit?.tag??null,
        ability.damageBonus?.when??null,[...(ability.cleanse??[])].sort(),!!ability.mpRestore,!!ability.mpDrain,
        !!ability.wardAdd,!!ability.shieldFracture]);
      expect(signatures.has(signature),ability.name).toBe(false);signatures.add(signature);
      expect(ability.castMs).toBeGreaterThan(0);
      expect(ability.recoveryMs).toBeGreaterThan(0);
      if(ability.teachDepth!==1)expect(ability.minDomain).toBeGreaterThan(0);
    }
  });

  it.each(Object.entries(newBattle))('%s executes paid start, real resolution, one progression and canonical reopen',(id,ability)=>{
    const fixture=situation(id,ability);
    const pending=stepBattle(fixture);
    const start=pending.logs.find(l=>l.runner==='hero'&&l.skillId===id&&l.kind==='STARTED');
    expect(start?.mpCost,id).toBe(ability.mp);
    expect(start?.target,id).toBeTruthy();
    const token=start!.token!;
    const end=advanceBattle(pending,ability.castMs);
    const entries=end.logs.filter(l=>l.runner==='hero'&&l.token===token&&l.kind==='RESOLVED');
    expect(entries,id).toHaveLength(1);
    expect(entries[0]?.domain,id).toBe(ability.domain);
    expect(entries[0]?.deltaQ,id).toBeGreaterThan(0);
    if(ability.kind==='MAGIC')expect(end.logs.some(l=>l.runner==='hero'&&l.token===token&&l.kind==='HIT'),id).toBe(true);
    if(ability.kind==='HEAL')expect(entries[0]?.healed,id).toBeGreaterThan(0);
    if(ability.kind==='EFFECT'){
      expect(entries[0]?.detail,id).not.toBe(ability.name+'已完成。');
    }
    if(ability.kind==='WARD'){
      expect(end.party.some(m=>m.shieldHP>0),id).toBe(true);
    }
    const replay=advanceBattle(JSON.parse(JSON.stringify(pending)),ability.castMs);
    expect(canonicalBytes(replay)).toEqual(canonicalBytes(end));
  });

  it('keeps a learned field ability out of both implicit and explicit combat use',()=>{
    const id=Object.entries(skills).find(([,x])=>x.execution==='EXPLORATION')![0];
    const b=situation(id,skills[id]!);
    const s=stepBattle(b);
    expect(s.logs.find(l=>l.runner==='hero'&&l.skillId===id)).toBeUndefined();
    expect(s.party[0]?.character.currentMP).toBe(65);
    expect(s.logs.some(l=>l.tacticTrace?.some(trace=>trace.includes('只在探索')))).toBe(true);
  });
});
