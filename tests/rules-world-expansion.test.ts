import {describe,expect,it} from 'vitest';
import {canonicalBytes} from '../src/kernel/canonical';
import {advanceBattle,assertCharacterState,createCharacter,equip,learn,learnReason,enemyProfiles,equipment,monsterSkills,skills,spendAttribute,grantExp,startBattle,stepBattle} from '../src/rules';
import type {ExpandedEnemyId,FormationMember,BattleState} from '../src/rules';

const seed='23'.repeat(32);
const hero=()=>createCharacter({id:'hero',name:'林舟',protagonist:true,seed,gear:['rust-sword','linen-coat']});
const ally=(id:string,hp=80)=>createCharacter({id,name:id,seed,currentHP:hp,gear:['shortbow']});
const pair=():FormationMember[]=>[{character:hero(),row:0,column:1},{character:ally('healer',33),row:1,column:1},{character:ally('scout',70),row:2,column:0}];
const makeEnemy=(monster:ExpandedEnemyId,currentHP=140):FormationMember=>{
  const p=enemyProfiles[monster];
  return {character:createCharacter({id:monster,name:monster,seed,baseHP:160,baseMP:p.recommendedMP,currentHP,element:p.element}),row:0,column:1,...p.behavior};
};
const openBattle=(id:ExpandedEnemyId,hp?:number,party=pair())=>startBattle(party,[makeEnemy(id,hp)],seed,0,{id:'encounter-'+id});
const logs=(battle:BattleState,id:string)=>battle.logs.filter(l=>l.runner===id);
const initial=(id:ExpandedEnemyId,hp?:number)=>logs(stepBattle(openBattle(id,hp)),id).find(l=>l.kind==='STARTED')!;
const expectedBossActions={
  'hedge-guardian':'hedge-rake','briar-stag':'sap-renewal','bell-warden':'bronze-bell','floodback':'undertow','rime-drake':'rime-breath',
} as const;

describe('v0.2 content adds to existing G03/G05 without extra player domains',()=>{
  it('has 15 normal profiles and five bosses with legal baseline attacks and honest distinct hints',()=>{
    // The original v0.2 cohort remains the exact 20 IDs below when later releases add new regions.
    const v02=[
      'field-hare','thistle-slime','crow-scout','hedge-guardian',
      'grove-fox','sap-sprite','silk-moth','briar-stag',
      'stone-sentry','dust-wisp','bronze-hound','bell-warden',
      'river-crab','reed-serpent','fog-lantern','floodback',
      'peak-hawk','ice-sprite','shale-goat','rime-drake',
    ] as const satisfies readonly ExpandedEnemyId[];
    const cohort=v02.map(id=>[id,enemyProfiles[id]] as const);
    expect(cohort.filter(([,x])=>x.kind==='normal')).toHaveLength(15);
    expect(cohort.filter(([,x])=>x.kind==='boss')).toHaveLength(5);
    expect(new Set(cohort.map(([,x])=>x.hint)).size).toBe(20);
    const normalProfiles=cohort.filter(([,config])=>config.kind==='normal');
    const first=normalProfiles.map(([id])=>initial(id as ExpandedEnemyId));
    expect(first.every(l=>typeof l.at==='number'&&l.tacticTrace?.some(x=>x.startsWith('採用：')))).toBe(true);
    expect(new Set(first.map(x=>x.detail)).size).toBeGreaterThanOrEqual(13);
    for(const [id] of normalProfiles)expect(()=>canonicalBytes(advanceBattle(openBattle(id as ExpandedEnemyId),9_000))).not.toThrow();
    expect(initial('field-hare').detail).toBe('開始疾躍踢');
    expect(initial('crow-scout').target).toBe('scout');
    expect(initial('grove-fox').target).toBe('hero');
    const availableFront=[pair()[0]!,{...pair()[1]!,row:0,column:2}];
    expect(logs(stepBattle(openBattle('grove-fox',140,availableFront)),'grove-fox').find(l=>l.kind==='STARTED')?.target).toBe('healer');
    expect(initial('silk-moth').skillId).toBe('attack'); // No wounded ally on this isolated side.
    const sprite=advanceBattle(openBattle('sap-sprite'),3_000);
    expect(logs(sprite,'sap-sprite').find(l=>l.skillId==='pollen-ward'&&l.kind==='RESOLVED')).toBeTruthy();
  });
  it('adds equipment with actual occupied slots and known requirements without changing existing items',()=>{
    const p=hero();
    expect(equipment['rust-sword']?.weightGrams).toBe(1050);
    expect(()=>equip(p,'thorn-spear')).toThrow('屬性未達裝備需求');
    const q=spendAttribute(grantExp(p,100),'STR');
    const equipped=equip(equip(equip(q,'wood-shield'),'thorn-spear'),'warden-charm');
    expect(equipped.equipped).toEqual({HAND_MAIN:'thorn-spear',HAND_OFF:'thorn-spear',BODY:'linen-coat',ACCESSORY:'warden-charm'});
    expect(()=>assertCharacterState(equipped)).not.toThrow();
    expect(equip(equipped,'wood-shield').equipped).toEqual({HAND_OFF:'wood-shield',BODY:'linen-coat',ACCESSORY:'warden-charm'});
    expect(learnReason(p,'stone-aegis')).toBe('尚未習得必要知識');
    expect(learnReason(p,'river-mend')).toBe('尚未習得必要知識');
    expect(learnReason(p,'piercing-lunge')).toBe('領域熟練度不足');
    expect(learn(learn(p,'shell'),'stone-aegis').learned).toEqual(['shell','stone-aegis']);
    expect(learn(learn(p,'spring'),'river-mend').learned).toEqual(['spring','river-mend']);
    expect(Object.hasOwn(skills,'bronze-bell')).toBe(false);
    expect(()=>learn(p,'bronze-bell')).toThrow('找不到技藝');
    expect(monsterSkills['bronze-bell']?.mp).toBe(5);
  });
  it('physically changes positioning consequences for the column spell without affecting adjacent columns',()=>{
    const caster=learn(hero(),'gale-cut');
    const enemies:FormationMember[]=[
      {character:ally('line-a'),row:0,column:1},{character:ally('line-b'),row:1,column:1},{character:ally('off-line'),row:0,column:2}
    ];
    const b=advanceBattle(startBattle([{character:caster,row:2,column:1,tactics:[{skillId:'gale-cut'}]}],enemies,seed,0,{id:'doubled-gale'}),1450);
    const targets=b.logs.filter(l=>l.runner==='hero'&&l.skillId==='gale-cut'&&l.kind==='HIT').map(l=>l.target);
    expect(targets).toEqual(['line-a','line-b']);
    expect(b.logs.filter(l=>l.runner==='hero'&&l.skillId==='gale-cut'&&l.kind==='RESOLVED')).toHaveLength(1);
  });
});

describe('five new bosses affect the same deterministic encounter rules in different ways',()=>{
  it('charges and resolves the authored signature actions through the same checkpoint-safe path',()=>{
    for(const [enemy,skill] of Object.entries(expectedBossActions)){
      const id=enemy as ExpandedEnemyId,start=openBattle(id,id==='briar-stag'?45:140),pending=stepBattle(start);
      const action=logs(pending,id).find(l=>l.kind==='STARTED')!;
      expect(action.skillId,enemy).toBe(skill);expect(action.mpCost,enemy).toBeGreaterThan(0);
      const end=advanceBattle(pending,4_000);
      const rebuilt=advanceBattle(JSON.parse(JSON.stringify(pending)) as BattleState,4_000);
      expect(canonicalBytes(end)).toEqual(canonicalBytes(rebuilt));
      expect(logs(end,id).find(l=>l.skillId===skill&&l.kind==='RESOLVED'),enemy).toBeTruthy();
    }
  });
  it('keeps a narrowly telegraphed AoE, self-heal threshold, ward, deepest-vs-lowest targeting actually distinct',()=>{
    const clustered=[{character:hero(),row:0,column:1},{character:ally('healer',33),row:1,column:1},{character:ally('scout',70),row:2,column:1}];
    let hedge=advanceBattle(openBattle('hedge-guardian',140,clustered),2600);
    expect(logs(hedge,'hedge-guardian').filter(l=>l.kind==='HIT'&&l.token?.includes(':action:')).map(l=>l.target)).toEqual(['hero','healer']);
    hedge=advanceBattle(openBattle('hedge-guardian',140,[pair()[0]!]),2600);
    expect(logs(hedge,'hedge-guardian').some(l=>l.skillId==='hedge-rake')).toBe(false);
    const stag=advanceBattle(openBattle('briar-stag',45),2100);
    expect(logs(stag,'briar-stag').find(l=>l.skillId==='sap-renewal'&&l.kind==='RESOLVED')?.healed).toBe(24);
    expect(initial('briar-stag',140).skillId).toBe('attack');
    const ward=advanceBattle(openBattle('bell-warden'),1950);
    expect(ward.enemies[0]!.shieldHP).toBe(26);
    expect(initial('floodback').target).toBe('scout');
    const flood=advanceBattle(openBattle('floodback',140,clustered),2600);
    expect(logs(flood,'floodback').filter(l=>l.kind==='HIT'&&l.skillId==='undertow').map(l=>l.target)).toEqual(['scout','healer']);
    expect(initial('rime-drake').target).toBe('healer');
    const drake=advanceBattle(openBattle('rime-drake'),3300);
    expect(logs(drake,'rime-drake').filter(l=>l.kind==='HIT'&&l.skillId==='rime-breath').map(l=>l.target)).toEqual(['healer']);
  });
});

it('new trained actions heal, ward and use a spear from the actual legal middle row',()=>{
  const standing=fakeSlowEnemy();
  const companion:FormationMember={character:ally('healer',33),row:1,column:1};
  const medic=learn(learn(hero(),'spring'),'river-mend');
  const healState=advanceBattle(startBattle([
    {character:medic,row:2,column:1,tactics:[{skillId:'river-mend',target:'LOWEST_HP'}]},companion],
    [standing],seed,0,{id:'expanded-healing'}),1800);
  expect(healState.party[1]?.character.currentHP).toBe(66);
  expect(logs(healState,'hero').find(l=>l.kind==='RESOLVED'&&l.skillId==='river-mend')?.healed).toBe(33);
  const ward=learn(learn(hero(),'shell'),'stone-aegis');
  const wardState=advanceBattle(startBattle([{character:ward,row:0,column:1,tactics:[{skillId:'stone-aegis'}]}],[standing],seed,0,{id:'expanded-ward'}),1950);
  expect(wardState.party[0]?.shieldHP).toBe(28);
  const spear=equip({...hero(),proficiency:{'weapon:spear':{level:1,progressQ:0}}},'ash-spear');
  const spearman=learn(spear,'piercing-lunge');
  const lunge=advanceBattle(startBattle([{character:spearman,row:1,column:1,tactics:[{skillId:'piercing-lunge'}]}],[standing],seed,0,{id:'expanded-long-reach'}),2050);
  expect(lunge.party[0]?.row).toBe(1);
  expect(logs(lunge,'hero').find(l=>l.kind==='RESOLVED'&&l.skillId==='piercing-lunge')?.domain).toBe('weapon:spear');
});
function fakeSlowEnemy():FormationMember{
  return {character:createCharacter({id:'still',name:'慢行石衛',seed,baseHP:140,baseMP:0}),row:0,column:1,
    naturalAttack:{domain:'weapon:unarmed',range:'RANGED',dmg:6,durationMs:5000}};
}
