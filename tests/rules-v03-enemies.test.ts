import {describe,expect,it} from 'vitest';
import {advanceBattle,createCharacter,enemyProfiles,equip,grantExp,learn,spendAttribute,startBattle,stepBattle} from '../src/rules';
import type {ExpandedEnemyId,FormationMember} from '../src/rules';
import {canonicalBytes} from '../src/kernel/canonical';
const seed='9324'.repeat(16);
const normals=['orchard-bee','windfall-mimic','hedge-jay','slate-crab','echo-bat','scree-crawler',
  'mirror-frog','bog-wisp','reed-weaver','star-moth','lens-sentry','dusk-wisp'] as const;
const bosses=['graftkeeper','quarry-colossus','moonback','orrery-keeper'] as const;
function member(id:string,row:number,column:number,hp=80):FormationMember{
  return {character:createCharacter({name:id,id,seed,protagonist:id==='hero',currentHP:hp,
    gear:id==='hero'?['plain-sword','wicker-shield','padded-vest']:['practice-bow']}),row,column};
}
function opponent(id:ExpandedEnemyId,baseHP=130,hp=baseHP):FormationMember{
  const p=enemyProfiles[id];
  return {character:createCharacter({name:id,id,seed,baseHP,currentHP:hp,baseMP:p.recommendedMP,element:p.element}),
    row:0,column:1,...p.behavior};
}
const party=()=>[member('hero',0,1),member('healer',1,1,38),member('scout',2,1,61),member('ranger',2,2,77)];
const open=(m:FormationMember,roster=party())=>startBattle(roster,[m],seed,0,{id:'v03-'+m.character.id});
const started=(id:ExpandedEnemyId,hp?:number)=>stepBattle(open(opponent(id,130,hp))).logs.find(l=>l.runner===id&&l.kind==='STARTED');

describe('v0.3 expanded encounters',()=>{
  it('keeps regular enemies distinct and executes all twelve without invalid timeline data',()=>{
    const first=new Set<string>();
    for(const id of normals){
      expect(enemyProfiles[id].kind).toBe('normal');
      const b=advanceBattle(open(opponent(id)),6_000);
      expect(()=>canonicalBytes(b)).not.toThrow();
      const action=b.logs.find(l=>l.runner===id&&l.kind==='STARTED');
      expect(action,id).toBeTruthy();first.add(action!.detail);
    }
    expect(first.size).toBeGreaterThanOrEqual(9);
    expect(started('hedge-jay')?.target).toBe('scout');
    expect(started('echo-bat')?.target).toBe('healer');
    expect(started('mirror-frog',70)?.skillId).toBe('pollen-ward');
    expect(started('mirror-frog',130)?.skillId).toBe('attack');
  });

  it('runs four boss signatures with an actual mechanical difference, including two low-life phases',()=>{
    expect(bosses.every(id=>enemyProfiles[id].kind==='boss')).toBe(true);
    const graft=advanceBattle(open(opponent('graftkeeper')),2250);
    expect(graft.logs.filter(l=>l.skillId==='orchard-seedline'&&l.kind==='HIT').map(l=>l.target)).toEqual(['scout','healer','hero']);
    expect(started('quarry-colossus')?.target).toBe('healer');
    const quarry=advanceBattle(open(opponent('quarry-colossus')),3000);
    expect(quarry.logs.filter(l=>l.skillId==='quarry-strike'&&l.kind==='HIT').map(l=>l.target)).toEqual(['healer','hero']);
    expect(started('moonback')?.skillId).toBe('lunar-echo');
    const shield=advanceBattle(open(opponent('moonback',130,46)),1550);
    expect(shield.logs.some(l=>l.skillId==='moon-reflection'&&l.kind==='RESOLVED')).toBe(true);
    expect(shield.enemies[0]?.shieldHP).toBe(24);
    expect(started('orrery-keeper')?.skillId).toBe('orrery-orbit');
    const focused=advanceBattle(open(opponent('orrery-keeper',130,44)),2900);
    expect(focused.logs.filter(l=>l.skillId==='orrery-collapse'&&l.kind==='HIT').map(l=>l.target)).toEqual(['healer']);
  });

  it('the first two bosses permit a full real encounter using the level-one equipment and one recruited ally',()=>{
    const roster=[member('hero',0,1),member('npc-archer',2,2)];
    for(const [id,hp] of [['graftkeeper',74],['quarry-colossus',117]] as const){
      const init=open(opponent(id,hp),roster);
      const final=advanceBattle(init,120_000);
      expect(final.status,id).toBe('WON');
      expect(final.downed,id).toHaveLength(0);
      expect(final.logs.some(l=>l.kind==='RESOLVED'&&l.runner===id),id).toBe(true);
      const checkpoint=stepBattle(init);
      expect(canonicalBytes(advanceBattle(JSON.parse(JSON.stringify(checkpoint)),120_000))).toEqual(canonicalBytes(final));
    }
  });

  it('the later signature fights are viable with openly learnable magic and attainable gear',()=>{
    const hero=member('hero',0,1).character;
    const trained=spendAttribute(spendAttribute(grantExp(hero,100),'STR',4),'VIT');
    const tank=equip(equip(trained,'tempered-sword'),'bronze-shield');
    const caster=learn(learn(member('caster',2,0).character,'stone-sweep'),'ember');
    const healer=learn(learn(member('medic',2,2).character,'spring'),'river-mend');
    const archer=equip(spendAttribute(grantExp(member('bow',0,0).character,100),'DEX'),'river-bow');
    const roster:FormationMember[]=[
      {character:tank,row:0,column:1},
      {character:archer,row:1,column:1},
      {character:caster,row:2,column:0,tactics:[{skillId:'stone-sweep'},{skillId:'ember'}]},
      {character:healer,row:2,column:2,tactics:[
        {skillId:'river-mend',target:'LOWEST_HP',conditions:[{kind:'ALLY_HP_BELOW',value:65}]},
        {skillId:'spring',target:'LOWEST_HP',conditions:[{kind:'ALLY_HP_BELOW',value:75}]},
      ]},
    ];
    for(const [id,hp] of [['moonback',165],['orrery-keeper',199]] as const){
      const b=advanceBattle(open(opponent(id,hp),roster),120_000);
      expect(b.status,id).toBe('WON');
      expect(b.downed,id).toHaveLength(0);
      expect(b.logs.some(l=>l.kind==='RESOLVED'&&l.runner===id),id).toBe(true);
    }
  });

});
