import {describe,expect,it} from 'vitest';
import {entityId} from '../src/kernel/canonical';
import {equipment} from '../src/rules/catalog';
import {assertCharacterState,compareWornGear,createCharacter,equip,equippedRollBonuses,gearLoadoutStats,learn,maxHP,maxMP,withoutEquipped} from '../src/rules/character';
import {startBattle,stepBattle} from '../src/rules/combat';
import type {GearAffix,GearRoll} from '../src/rules/gear-loot';

const seed='3d'.repeat(32);
const init=(name:string,gear:string[]=[])=>createCharacter({id:name,name,gear,seed,baseHP:100,baseMP:35,protagonist:name==='hero'});
const mod=(key:string,affixes:GearAffix[]):GearRoll=>({version:'br-gear-v1',id:entityId('qa','gear-roll',[key,1]),itemLevel:10,rarity:'MAGIC',affixes});
const swordBuff=mod('sword',[{id:'keen',value:3},{id:'of-hunt',value:19_000}]);
describe('Worn gear modifiers and occupied slots',()=>{
  it('keeps old legacy rows without a derived roll field and prevents two-hand double application',()=>{
    const hero=init('hero',['rust-sword','wood-shield']);
    expect(hero.equippedRolls).toBeUndefined();
    expect(equippedRollBonuses(hero).maxHP).toBe(0);
    const next=equip(hero,'trail-pike',mod('pike',[{id:'living',value:6}]));
    expect(next.equipped).toEqual({HAND_MAIN:'trail-pike',HAND_OFF:'trail-pike'});
    expect(Object.keys(next.equippedRolls!)).toEqual(['HAND_MAIN']);
    expect(maxHP(next)-maxHP(hero)).toBe(6);
    expect(next.currentHP).toBe(hero.currentHP);
    assertCharacterState(next);
    const shieldMissingRoll=equip(next,'wood-shield');
    expect(shieldMissingRoll.equipped).toEqual({HAND_OFF:'wood-shield'});
    expect(shieldMissingRoll.equippedRolls).toBeUndefined();
    expect(maxHP(shieldMissingRoll)).toBe(maxHP(hero));
  });
  it('uses actual displacement and bonuses in a read-only whole-loadout comparison',()=>{
    const hero=equip(init('hero',['rust-sword','wood-shield']),'reed-edge',swordBuff);
    const saved=structuredClone(hero);
    const preview=compareWornGear(hero,'trail-pike');
    expect(preview.displaced).toEqual(['reed-edge','wood-shield']);
    expect(preview.before.attack).toBe(equipment['reed-edge']!.weapon!.dmg+3);
    expect(preview.before.accuracyPPM).toBe(equipment['reed-edge']!.weapon!.accuracyPPM!+19_000);
    expect(preview.after.attack).toBe(equipment['trail-pike']!.weapon!.dmg);
    expect(preview.after.physicalDefense).toBe(preview.before.physicalDefense-equipment['wood-shield']!.armor!);
    expect(preview.reason).toBeNull();
    expect(hero).toEqual(saved);
    expect(compareWornGear(hero,'oath-blade').reason).toBe('屬性未達裝備需求');
  });
  it('wears head/hands/boots with genuine stats and clamps resources without granting recovery',()=>{
    const hero=init('hero',['rust-sword','linen-coat']);
    const legacy=gearLoadoutStats(hero);
    const hat=equip(hero,'linen-cap',mod('head',[{id:'lucid',value:7},{id:'of-breath',value:7}]));
    const hands=equip(hat,'reed-gloves');
    const feet=equip(hands,'trail-boots');
    expect(feet.equipped).toMatchObject({HEAD:'linen-cap',HANDS:'reed-gloves',FEET:'trail-boots'});
    const geared=gearLoadoutStats(feet);
    expect(geared.physicalDefense).toBe(legacy.physicalDefense+6);
    expect(geared.magicDefense).toBe(legacy.magicDefense+5);
    expect([geared.maxHP,geared.maxMP]).toEqual([legacy.maxHP+7,legacy.maxMP+7]);
    expect([feet.currentHP,feet.currentMP]).toEqual([hero.currentHP,hero.currentMP]);
    const unequipped=withoutEquipped({...feet,currentHP:geared.maxHP,currentMP:geared.maxMP},'linen-cap');
    expect([unequipped.currentHP,unequipped.currentMP]).toEqual([legacy.maxHP,legacy.maxMP]);
    expect(unequipped.equippedRolls).toBeUndefined();
    expect(unequipped.equipped.HEAD).toBeUndefined();
    assertCharacterState(unequipped);
  });
  it('applies spell power in actual auto-combat and survives a serialized action boundary',()=>{
    const hero=learn(init('hero'),'ember');
    const old=equip(hero,'opal-bead'), next=equip(old,'opal-bead',mod('warded-charm',[{id:'invoker',value:2},{id:'of-dawn',value:2}]));
    expect(equippedRollBonuses(next).spellPower).toBe(4);
    expect(equippedRollBonuses(old).spellPower).toBe(0);
    const target=init('foe');
    const damage=(c:typeof old)=>{
      let fight=startBattle([{character:c,row:0,column:1,tactics:[{skillId:'ember'}]}],[{character:target,row:0,column:1}],seed,0,{id:'spell-roll-qa'});
      for(let i=0;i<160&&fight.dueAt!==null;i++){
        fight=stepBattle(fight);
        if(i===0)fight=JSON.parse(JSON.stringify(fight));
        const hit=fight.logs.find(l=>l.runner==='hero'&&l.kind==='HIT'&&l.skillId==='ember'&&(l.damage??0)>0);
        if(hit)return hit.damage!;
      }
      throw Error('Expected an automatic spell to land');
    };
    expect(damage(next)).toBeGreaterThan(damage(old));
  });
  it('rejects inconsistent roll slots and changes actual auto-combat damage through the original pipeline',()=>{
    const normal=equip(init('hero'),'reed-edge'), rolled=equip(normal,'reed-edge',swordBuff);
    expect(()=>assertCharacterState({...rolled,equippedRolls:{BODY:swordBuff}})).toThrow('裝備詞綴欄位');
    assertCharacterState(rolled);
    const a=init('enemy');
    const damage=(hero:typeof normal)=>{
      let battle=startBattle([{character:hero,row:0,column:1}],[{character:a,row:0,column:1}],seed,0,{id:'weapon-roll-qa'});
      for(let i=0;i<120&&battle.dueAt!==null;i++){
        battle=stepBattle(battle);
        const line=battle.logs.find(l=>l.runner==='hero'&&l.kind==='HIT'&&(l.damage??0)>0);
        if(line)return line.damage!;
      }
      throw Error('Expected an automatic normal attack to land');
    };
    expect(damage(rolled)).toBeGreaterThan(damage(normal));
  });
});
