import {describe,expect,it} from 'vitest';
import {
  advanceBattle,assertCharacterState,createCharacter,domains,equip,equipReason,equipment,
  fists,grantExp,spendAttribute,startBattle,weaponOf,
} from '../src/rules';
import type {Attribute,EquipmentDefinition} from '../src/rules';

const STARTERS=['plain-sword','wood-spear','practice-bow','wicker-shield','padded-vest','thread-charm'];
const LATER=[
  ['tempered-sword','STR',14],['iron-lance','STR',15],['wind-bow','DEX',14],
  ['iron-shield','VIT',14],['layered-coat','VIT',14],['amber-amulet','WIS',14],
] as const satisfies readonly (readonly [string,Attribute,number])[];
const seed='bc'.repeat(32);
const hero=()=>createCharacter({id:'hero',name:'林舟',protagonist:true,seed});
const gear=(id:string):EquipmentDefinition=>equipment[id]!;

describe('v0.3 additive low-level equipment and actual combat rules',()=>{
  it('makes all starter slots equipable at Lv1, and offers a sword/shield or two-handed reach choice',()=>{
    for(const id of STARTERS){
      const c=equip(hero(),id);
      expect(c.characterLevel,id).toBe(1);
      expect(equipReason(hero(),id),id).toBeNull();
      expect(()=>assertCharacterState(c),id).not.toThrow();
    }
    const defense=equip(equip(hero(),'plain-sword'),'wicker-shield');
    expect(defense.equipped).toEqual({HAND_MAIN:'plain-sword',HAND_OFF:'wicker-shield'});
    const reach=equip(defense,'wood-spear');
    expect(reach.equipped).toEqual({HAND_MAIN:'wood-spear',HAND_OFF:'wood-spear'});
    expect(equip(reach,'wicker-shield').equipped).toEqual({HAND_OFF:'wicker-shield'});
    expect(weaponOf(equip(reach,'wicker-shield'))??fists).toBe(fists);
    expect(gear('plain-sword').name).toBe('單手劍');
    expect(gear('wood-spear').name).toBe('木槍');
  });

  it('keeps starter, original and later gear progressive on the same domains without fighting-class gates',()=>{
    const attackTiers=[
      ['plain-sword','rust-sword','tempered-sword','weapon:sword_1h'],
      ['wood-spear','ash-spear','iron-lance','weapon:spear'],
      ['practice-bow','shortbow','wind-bow','weapon:bow'],
    ] as const;
    for(const [starter,original,later,domain] of attackTiers){
      const [lowest,mid,high]=[gear(starter).weapon!,gear(original).weapon!,gear(later).weapon!];
      expect(domains).toContain(domain);
      expect([lowest.domain,mid.domain,high.domain]).toEqual([domain,domain,domain]);
      expect(lowest.dmg).toBeGreaterThan(fists.dmg);
      expect(mid.dmg).toBeGreaterThan(lowest.dmg);
      expect(high.dmg).toBeGreaterThan(mid.dmg);
    }
    expect(gear('wicker-shield').armor).toBeLessThan(gear('wood-shield').armor!);
    expect(gear('iron-shield').armor).toBeGreaterThan(gear('bronze-shield').armor!);
    expect(gear('padded-vest').armor).toBeLessThan(gear('linen-coat').armor!);
    expect(gear('layered-coat').armor).toBeGreaterThan(gear('frost-coat').armor!);
    expect(gear('thread-charm').mdef).toBeLessThan(gear('warden-charm').mdef!);
    expect(gear('amber-amulet').mdef).toBeGreaterThan(gear('warden-charm').mdef!);
    for(const [id,attribute,required] of LATER){
      expect(()=>equip(hero(),id),id).toThrow('屬性未達裝備需求');
      const trained=spendAttribute(grantExp(hero(),100),attribute,required-10);
      expect(()=>assertCharacterState(equip(trained,id)),id).not.toThrow();
    }
  });

  it('keeps unarmed attacks functional and gives a wooden spear an actual middle-row action',()=>{
    const enemy=createCharacter({id:'dummy',name:'石木假人',seed,baseHP:120});
    const melee=advanceBattle(startBattle(
      [{character:hero(),row:0,column:1}],[{character:enemy,row:0,column:1}],seed,0,{id:'starter-unarmed'}
    ),1500);
    const unarmed=melee.logs.find(l=>l.runner==='hero'&&l.kind==='RESOLVED');
    expect(unarmed?.domain).toBe('weapon:unarmed');
    expect(unarmed?.deltaQ).toBeGreaterThan(0);
    const spear=advanceBattle(startBattle(
      [{character:equip(hero(),'wood-spear'),row:1,column:1}],[{character:enemy,row:0,column:1}],seed,0,{id:'starter-spear'}
    ),2100);
    const reach=spear.logs.find(l=>l.runner==='hero'&&l.kind==='RESOLVED');
    expect(reach?.domain).toBe('weapon:spear');
    expect(spear.party[0]?.row).toBe(1);
    const sword=advanceBattle(startBattle(
      [{character:equip(hero(),'plain-sword'),row:1,column:1}],[{character:enemy,row:0,column:1}],seed,0,{id:'starter-sword'}
    ),1650);
    expect(sword.logs.some(l=>l.runner==='hero'&&l.kind==='RESOLVED'&&l.domain==='weapon:sword_1h')).toBe(false);
    expect(sword.logs.some(l=>l.runner==='hero'&&l.kind==='MOVED')).toBe(true);
  });
});
