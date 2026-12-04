import {describe,expect,it} from 'vitest';
import {advanceBattle,createCharacter,expandedSkills,learn,learnReason,skills,startBattle,stepBattle} from '../src/rules';
import type {BattleState,Character,FormationMember,Skill} from '../src/rules';
import {canonicalBytes} from '../src/kernel/canonical';

const seed='3a'.repeat(32);
const c=(id:string,fields:Partial<Parameters<typeof createCharacter>[0]>={}):Character=>createCharacter({id,name:id,seed,protagonist:id==='hero',...fields});
const enemy=(fields:Partial<FormationMember>={}):FormationMember=>({
  character:c('foe',{baseHP:150,baseMP:35}),row:0,column:1,
  naturalAttack:{domain:'weapon:unarmed',range:'RANGED',dmg:22,durationMs:1800},
  ...fields,
});
const rangeEnemy=(dmg:number,durationMs:number):FormationMember=>enemy({naturalAttack:{domain:'weapon:unarmed',range:'RANGED',dmg,durationMs}});
const f=(character:Character,row=0,column=1,...ordered:string[]):FormationMember=>({character,row,column,tactics:ordered.map(skillId=>({skillId,target:'LOWEST_HP'}))});
const run=(party:FormationMember[],target:FormationMember[],id='expanded-skills',worldSeed=seed)=>startBattle(party,target,worldSeed,0,{id});
const action=(b:BattleState,actor:string,skillId:string,kind:'RESOLVED'|'HIT'|'STARTED'='RESOLVED')=>b.logs.find(l=>l.kind===kind&&l.runner===actor&&l.skillId===skillId);
const learned=(id:string,extra:Partial<Character>={}):Character=>{
  const skill=skills[id]!;
  const gear=skill.weapon==='weapon:bow'?['practice-bow']:skill.weapon==='weapon:sword_2h'?['broadblade']:id==='ember-edge'?['plain-sword']:[];
  const base=c('hero',{gear:skill.weapon==='weapon:sword_2h'?[]:gear,learned:skill.prior?[skill.prior]:[]});
  const veteran=skill.weapon==='weapon:sword_2h'?{...base,attributes:{...base.attributes,STR:12},equipped:{HAND_MAIN:'broadblade',HAND_OFF:'broadblade'}} as Character:base;
  const proficient:Character={...veteran,proficiency:skill.minDomain?{[skill.domain]:{level:skill.minDomain,progressQ:0}}:{},...extra};
  return learn(proficient,id);
};

describe('combat skill additions exercise real rules',()=>{
  it('all seventeen additions are catalogued, teachable and execute actual paid actions',()=>{
    for(const [id,skValue] of Object.entries(expandedSkills)){
      const sk:Skill=skValue;
      const p=learned(id,{currentHP:43});
      expect(learnReason(p,id),id).toBe('已習得');
      expect(sk.summary,id).toBeTruthy();
      const target=id==='hollow-hex'?enemy({character:c('foe',{learned:['ember']})}):enemy({naturalArmor:{armor:30,mdef:0}});
      const b=advanceBattle(run([f(p,0,1,id)],[target],'skill-'+id),sk.castMs);
      expect(action(b,'hero',id,'STARTED')?.mpCost,id).toBe(sk.mp);
      expect(action(b,'hero',id)?.domain,id).toBe(sk.domain);
      expect(action(b,'hero',id)?.deltaQ,id).toBeGreaterThan(0);
      expect(()=>canonicalBytes(b)).not.toThrow();
    }
    expect(Object.keys(expandedSkills)).toHaveLength(17);
    const legacyIds=['ember','stone-sweep','spring','shell','sword-arc','shield-guard','gale-cut','river-mend','stone-aegis','piercing-lunge',...Object.keys(expandedSkills)];
    const all=legacyIds.map(id=>skills[id]!);
    expect(all).toHaveLength(27);
    expect(all.filter(sk=>sk.domain.startsWith('weapon:'))).toHaveLength(6);
    expect(all.filter(sk=>sk.domain.startsWith('magic:'))).toHaveLength(16);
    expect(new Set(all.filter(sk=>sk.domain.startsWith('magic:')).map(sk=>sk.domain)).size).toBe(12);
    expect(all.filter(sk=>sk.domain.startsWith('faith:'))).toHaveLength(5);
  });

  it('armor and hex effects change the original single-ratio damage result, not HP directly',()=>{
    const worldSeed='03'.repeat(32);let compared=false;
    for(let i=0;i<32;i++){
      const id='def-ratio-'+i;
      const defensive=advanceBattle(run([f(learned('iron-breath'),0,1,'iron-breath')],[rangeEnemy(80,5000)],id,worldSeed),5000);
      const neutral=advanceBattle(run([f(learned('lookout-eye'),0,1,'lookout-eye')],[rangeEnemy(80,5000)],id,worldSeed),5000);
      const h1=action(defensive,'foe','attack','HIT'),h2=action(neutral,'foe','attack','HIT');
      if(!h1?.damage||!h2?.damage)continue;
      expect(h1.damage).toBeLessThan(h2.damage);compared=true;break;
    }
    expect(compared).toBe(true);
    const foe=enemy({character:c('foe',{learned:['ember']})});
    const normal=advanceBattle(run([f(c('hero'))],[foe],'magic-baseline'),1600);
    const shield=advanceBattle(run([f(learned('shelter-vow'),0,1,'shelter-vow')],[foe],'magic-baseline'),1600);
    const hex=advanceBattle(run([f(learned('hollow-hex'),0,1,'hollow-hex')],[foe],'magic-baseline'),1600);
    expect(action(normal,'foe','ember','HIT')?.damage).toBe(19);
    expect(action(shield,'foe','ember','HIT')?.damage).toBe(16);
    expect(action(hex,'foe','ember','HIT')?.damage).toBe(14);
  });

  it('a nondurable familiar absorbs only the next hit; no roster slot appears; in-flight restart preserves effect snapshot',()=>{
    const init=run([f(learned('reed-familiar'),0,1,'reed-familiar')],[rangeEnemy(22,1800)],'familiar-proof');
    const checkpoint=stepBattle(init);
    const effectStrapped=advanceBattle(checkpoint,1550);
    expect(effectStrapped.party).toHaveLength(1);
    expect(effectStrapped.party[0]?.effects?.FAMILIAR?.expiresAt).toBe(7550);
    const result=advanceBattle(effectStrapped,4300);
    const incoming=result.logs.filter(l=>l.kind==='HIT'&&l.runner==='foe'&&l.damage);
    expect(incoming[0]?.absorbed).toBe(12);
    expect(incoming[0]?.familiarAbsorbed).toBe(12);
    expect(incoming[0]?.detail).not.toContain('結界');
    expect(incoming[1]?.absorbed).toBe(0);
    expect(result.party[0]?.effects?.FAMILIAR).toBeUndefined();
    expect(canonicalBytes(advanceBattle(JSON.parse(JSON.stringify(checkpoint)),4300))).toEqual(canonicalBytes(result));
  });

  it('rejects redundant/inapplicable effects before charge while preserving real nonstacking and parent skill requirements',()=>{
    const physicalBody=enemy({character:c('foe',{baseMP:0})});
    const ordinary=stepBattle(run([f(learned('stone-softener'),0,1,'stone-softener')],[physicalBody],'softening-reject'));
    expect(action(ordinary,'hero','stone-softener','STARTED')).toBeUndefined();
    expect(ordinary.party[0]?.character.currentMP).toBe(35);
    const noControl=stepBattle(run([f(learned('hollow-hex'),0,1,'hollow-hex')],[physicalBody],'weakening-reject'));
    expect(action(noControl,'hero','hollow-hex','STARTED')).toBeUndefined();
    expect(learnReason(c('hero'),'ember-edge')).toBe('尚未習得必要知識');
    const bare=stepBattle(run([f(learn(learn(c('hero'),'ember'),'ember-edge'),0,1,'ember-edge')],[physicalBody],'enchant-reject'));
    expect(action(bare,'hero','ember-edge','STARTED')).toBeUndefined();
    expect(bare.party[0]?.character.currentMP).toBe(35);
    const already=run([f(learned('iron-breath'),0,1,'iron-breath')],[physicalBody],'already-buffed');
    already.party[0]!.effects={DEF_UP:{tag:'DEF_UP',amount:14,durationMs:6000,expiresAt:5000}};
    const legalFallback=stepBattle(already);
    expect(action(legalFallback,'hero','iron-breath','STARTED')).toBeUndefined();
    expect(legalFallback.party[0]?.character.currentMP).toBe(35);
    expect(legalFallback.party[0]?.character.proficiency['magic:enhance']).toBeUndefined();
    const ally=f(learn(c('helper'),'iron-breath'),1,1,'iron-breath');
    const hero=f(learned('bridging-light',{currentHP:40}),0,1,'bridging-light');
    const healed=advanceBattle(run([hero,ally],[physicalBody],'healing-extra'),1500);
    expect(healed.party[0]?.character.currentHP).toBe(53);
    const e=healed.party[0]?.effects?.DEF_UP;
    expect(e).toEqual({tag:'DEF_UP',amount:8,durationMs:3500,expiresAt:5000});
  });

  it('faith ray fractures only an existing shield and then uses normal absorption',()=>{
    const wardEnemy=enemy({character:c('foe',{learned:['shell']})});
    const result=advanceBattle(run([f(learned('dawn-ray'),0,1,'dawn-ray')],[wardEnemy],'faith-break'),1750);
    expect(action(result,'hero','dawn-ray','HIT')?.detail).toContain('破除 10 點結界。');
    expect(action(result,'hero','dawn-ray','HIT')?.absorbed).toBe(2);
    expect(action(result,'hero','dawn-ray','HIT')?.barrierFractured).toBe(10);
    expect(action(result,'hero','dawn-ray','HIT')?.damage).toBe(15);
  });

  it('applies fire imprint only to a weapon physical hit and keeps one accuracy random draw',()=>{
    const p=learned('ember-edge');
    const target=enemy({character:c('foe',{baseHP:150,element:'wind'}),naturalAttack:{domain:'weapon:unarmed',range:'RANGED',dmg:2,durationMs:6000}});
    let proved=false;
    for(let i=0;i<25;i++){
      const result=advanceBattle(run([f(p,0,1,'ember-edge')],[target],'imprint-'+i),4000);
      const hit=action(result,'hero','attack','HIT');
      if(!hit?.damage)continue;
      expect(hit.damage).toBe(12);
      expect(result.rng.drawCounter).toBe(1);
      proved=true;break;
    }
    expect(proved).toBe(true);
  });
});

it('veil changes hit probability inside the single physical draw and softening only reduces natural armor',()=>{
  let changedByVeil=false,changedByAlchemy=false;
  for(let i=0;i<60&&!(changedByVeil&&changedByAlchemy);i++){
    const id='effects-'+i;
    if(!changedByVeil){
      const plain=advanceBattle(run([f(learned('iron-breath'),0,1,'iron-breath')],[rangeEnemy(22,1800)],id),1800);
      const veiled=advanceBattle(run([f(learned('mirage-veil'),0,1,'mirage-veil')],[rangeEnemy(22,1800)],id),1800);
      const x=action(plain,'foe','attack','HIT'),y=action(veiled,'foe','attack','HIT');
      expect(plain.rng.drawCounter).toBe(1);expect(veiled.rng.drawCounter).toBe(1);
      if(x?.damage&&y?.damage===0)changedByVeil=true;
    }
    if(!changedByAlchemy){
      const marksman=f(c('marksman',{gear:['practice-bow']}),2,1);
      const rock=enemy({naturalArmor:{armor:40,mdef:18},naturalAttack:{domain:'weapon:unarmed',range:'RANGED',dmg:5,durationMs:6000}});
      const waiting=advanceBattle(run([f(learned('shelter-vow'),0,1,'shelter-vow'),marksman],[rock],id),2300);
      const exposed=advanceBattle(run([f(learned('stone-softener'),0,1,'stone-softener'),marksman],[rock],id),2300);
      const x=action(waiting,'marksman','attack','HIT'),y=action(exposed,'marksman','attack','HIT');
      if(x?.damage&&y?.damage){
        expect(exposed.enemies[0]?.naturalArmor).toEqual({armor:40,mdef:18});
        expect(y.damage).toBeGreaterThan(x.damage);changedByAlchemy=true;
      }
    }
  }
  expect(changedByVeil).toBe(true);expect(changedByAlchemy).toBe(true);
});
