import {expandedSkills} from './skills';
import {expandedEquipment} from './gear-expansion';
import {elementalSkills} from './skill-content/elemental';
import {arcanaSkills} from './skill-content/arcana';
import {faithSkills} from './skill-content/faith';
import {explorationSkills} from './skill-content/exploration';
/** PROTOTYPE v1, sourced from G03 P4 / G05 C1–C5 / G09 3.3; content values are provisional. */
export const RULES_VERSION = 'br-prototype-rules-v1';
export const attributeKeys = ['STR','VIT','DEX','AGI','INT','WIS'] as const;
export type Attribute = typeof attributeKeys[number];
export type Attributes = Record<Attribute, number>;
export const weaponDomains = ['weapon:unarmed','weapon:sword_1h','weapon:spear','weapon:bow','weapon:sword_2h','weapon:shield'] as const;
export const magicDomains = ['magic:earth','magic:water','magic:fire','magic:wind','magic:enhance','magic:barrier','magic:perception','magic:enchant','magic:summon','magic:curse','magic:alchemy','magic:illusion','magic:explore'] as const;
export const faithDomains = ['faith:attack','faith:healing','faith:support'] as const;
export const domains = [...weaponDomains,...magicDomains,...faithDomains] as const;
export type Domain = typeof domains[number];
export type Element = 'earth'|'water'|'fire'|'wind'|'neutral';
export type Range = 'MELEE_ADJACENT'|'MELEE_REACH'|'RANGED'|'SPELL_REMOTE'|'SELF';
export const talents = {
  'steady-hand':{name:'穩手', domain:'weapon:sword_1h'},
  'long-stride':{name:'長步', domain:'weapon:spear'},
  'sharp-eye':{name:'銳眼', domain:'weapon:bow'},
  'heavy-grip':{name:'強握', domain:'weapon:sword_2h'},
  'ward-leaning':{name:'守護直覺', domain:'weapon:shield'},
  'earth-ear':{name:'岩語', domain:'magic:earth'},
  'water-memory':{name:'水之記憶', domain:'magic:water'},
  'ember-heart':{name:'餘燼心', domain:'magic:fire'},
  'wind-sense':{name:'聽風', domain:'magic:wind'},
  'firm-spirit':{name:'定心', domain:'magic:enhance'},
  'woven-light':{name:'織光', domain:'magic:barrier'},
  'quiet-look':{name:'靜觀', domain:'magic:perception'},
  'ancient-reader':{name:'古文閱讀', domain:'magic:explore'},
  'bright-vow':{name:'明誓', domain:'faith:attack'},
  'warm-palm':{name:'暖掌', domain:'faith:healing'},
  'still-hymn':{name:'靜歌', domain:'faith:support'}
} as const satisfies Record<string,{name:string; domain:Domain}>;
export type TalentId = keyof typeof talents;
export const equipmentSlots=['HAND_MAIN','HAND_OFF','BODY','ACCESSORY','HEAD','HANDS','FEET'] as const;
export type Slot = typeof equipmentSlots[number];
export type WeaponDefinition={domain:Domain; range:Range; dmg:number; durationMs:number; accuracyPPM?:number; actionName?:string};
export type EquipmentDefinition={name:string; slots:readonly Slot[]; min?:Partial<Attributes>; weightGrams:number; weapon?:WeaponDefinition; armor?:number; mdef?:number; shield?:{qualityPPM:number; blocksMagic:boolean}};
export const equipment: Readonly<Record<string,EquipmentDefinition>> = {
  'rust-sword':{name:'旅人短劍',slots:['HAND_MAIN'],weightGrams:1050,weapon:{domain:'weapon:sword_1h',range:'MELEE_ADJACENT',dmg:11,durationMs:1800}},
  'ash-spear':{name:'白蠟木長槍',slots:['HAND_MAIN','HAND_OFF'],weightGrams:2200,weapon:{domain:'weapon:spear',range:'MELEE_REACH',dmg:15,durationMs:2200}},
  'shortbow':{name:'榛木短弓',slots:['HAND_MAIN','HAND_OFF'],weightGrams:900,weapon:{domain:'weapon:bow',range:'RANGED',dmg:10,durationMs:2400}},
  'broadblade':{name:'闊刃旅劍',slots:['HAND_MAIN','HAND_OFF'],weightGrams:2900,min:{STR:12},weapon:{domain:'weapon:sword_2h',range:'MELEE_ADJACENT',dmg:20,durationMs:3100}},
  'wood-shield':{name:'木紋圓盾',slots:['HAND_OFF'],weightGrams:1700,armor:8,shield:{qualityPPM:0,blocksMagic:false}},
  'linen-coat':{name:'亞麻護衣',slots:['BODY'],weightGrams:1400,armor:10,mdef:3},
  // Additive v0.2 prototype gear; same G03 domains and same G05 formulas as v0.1.
  'thorn-spear':{name:'荊木長槍',slots:['HAND_MAIN','HAND_OFF'],weightGrams:2550,min:{STR:11},weapon:{domain:'weapon:spear',range:'MELEE_REACH',dmg:21,durationMs:2550}},
  'river-bow':{name:'河灣長弓',slots:['HAND_MAIN','HAND_OFF'],weightGrams:1250,min:{DEX:11},weapon:{domain:'weapon:bow',range:'RANGED',dmg:15,durationMs:2550,accuracyPPM:45_000}},
  'bronze-shield':{name:'銅緣護盾',slots:['HAND_OFF'],weightGrams:2250,min:{VIT:11},armor:15,shield:{qualityPPM:30_000,blocksMagic:false}},
  'frost-coat':{name:'霜絨護衣',slots:['BODY'],weightGrams:1750,min:{VIT:11},armor:14,mdef:12},
  'warden-charm':{name:'守門人吊墜',slots:['ACCESSORY'],weightGrams:160,mdef:9},
  // v0.3 additive progression; prices, loot sources and availability belong to town/region content.
  // Starter pieces have no stat gates. Their existing domains/geometry behave exactly like later gear.
  'plain-sword':{name:'單手劍',slots:['HAND_MAIN'],weightGrams:750,weapon:{domain:'weapon:sword_1h',range:'MELEE_ADJACENT',dmg:8,durationMs:1650}},
  'wood-spear':{name:'木槍',slots:['HAND_MAIN','HAND_OFF'],weightGrams:1100,weapon:{domain:'weapon:spear',range:'MELEE_REACH',dmg:10,durationMs:2100}},
  'practice-bow':{name:'練習弓',slots:['HAND_MAIN','HAND_OFF'],weightGrams:650,weapon:{domain:'weapon:bow',range:'RANGED',dmg:7,durationMs:2300}},
  'wicker-shield':{name:'柳編盾',slots:['HAND_OFF'],weightGrams:850,armor:4,shield:{qualityPPM:0,blocksMagic:false}},
  'padded-vest':{name:'粗布背心',slots:['BODY'],weightGrams:900,armor:5,mdef:1},
  'thread-charm':{name:'編繩護符',slots:['ACCESSORY'],weightGrams:70,mdef:3},
  // Later pieces remain horizontal loadout choices: shield-compatible sword, reach, ranged, or protection.
  'tempered-sword':{name:'淬鍊長劍',slots:['HAND_MAIN'],weightGrams:1550,min:{STR:14},weapon:{domain:'weapon:sword_1h',range:'MELEE_ADJACENT',dmg:20,durationMs:2050}},
  'iron-lance':{name:'鐵脊長槍',slots:['HAND_MAIN','HAND_OFF'],weightGrams:2900,min:{STR:15},weapon:{domain:'weapon:spear',range:'MELEE_REACH',dmg:26,durationMs:2750}},
  'wind-bow':{name:'高風長弓',slots:['HAND_MAIN','HAND_OFF'],weightGrams:1500,min:{DEX:14},weapon:{domain:'weapon:bow',range:'RANGED',dmg:21,durationMs:2800,accuracyPPM:60_000}},
  'iron-shield':{name:'鐵面盾',slots:['HAND_OFF'],weightGrams:2900,min:{VIT:14},armor:21,shield:{qualityPPM:45_000,blocksMagic:false}},
  'layered-coat':{name:'疊甲護衣',slots:['BODY'],weightGrams:2400,min:{VIT:14},armor:20,mdef:14},
  'amber-amulet':{name:'琥珀護符',slots:['ACCESSORY'],weightGrams:200,min:{WIS:14},mdef:14},
  ...expandedEquipment
};
export const fists:WeaponDefinition={domain:'weapon:unarmed',range:'MELEE_ADJACENT',dmg:5,durationMs:1500};
export type SkillEffect=(
  |{tag:'DEF_UP'|'MDEF_UP'|'AIM'|'VEIL'|'MAGIC_WEAKEN'|'ARMOR_SOFTEN'|'DEF_DOWN'|'FAMILIAR'|'MDEF_DOWN'|'PHYSICAL_WEAKEN'|'STRIKE_POWER'|'SPELL_POWER'|'HASTE'|'RECOVERY_DELAY';amount:number;durationMs:number}
  |{tag:'ENCHANT';element:Exclude<Element,'neutral'>;durationMs:number})&{label?:string};
export type Skill={name:string;domain:Domain;kind:'PHYSICAL'|'MAGIC'|'HEAL'|'WARD'|'GUARD'|'EFFECT';range:Range;mp:number;power:number;castMs:number;recoveryMs:number;cooldownMs:number;retarget:'NONE'|'RESELECT_AT_RESOLVE';element?:Element;radius?:number;areaShape?:'COLUMN'|'ROW'|'ALL';weapon?:Domain;min?:Partial<Attributes>;minDomain?:number;prior?:string;effect?:SkillEffect;onHit?:SkillEffect;accuracyPPM?:number;shieldFracture?:number;summary?:string;execution?:'EXPLORATION';teachDepth?:1|2|3;targetTeam?:'ALLY'|'ENEMY';
  eligibility?:'WARD'|'NATURAL_ARMOR'|'FRONT'|'MID_BACK'|'CASTER'|'LOW_HP'|'HIGH_HP'|'WEAPON'|'WOUNDED';
  cleanse?:readonly SkillEffect['tag'][];mpRestore?:number;mpDrain?:number;wardAdd?:number;
  damageBonus?:{when:NonNullable<Skill['eligibility']>;permille:number};};
export const skills:Readonly<Record<string,Skill>>={
  'ember':{name:'流火',domain:'magic:fire',kind:'MAGIC',range:'SPELL_REMOTE',mp:4,power:19,castMs:1600,recoveryMs:400,cooldownMs:900,element:'fire',retarget:'RESELECT_AT_RESOLVE'},
  'stone-sweep':{name:'石月迴響',domain:'magic:earth',kind:'MAGIC',range:'SPELL_REMOTE',mp:7,power:13,castMs:2300,recoveryMs:600,cooldownMs:4000,element:'earth',radius:1,retarget:'NONE'},
  'spring':{name:'泉之祈禱',domain:'faith:healing',kind:'HEAL',range:'SPELL_REMOTE',mp:5,power:18,castMs:1300,recoveryMs:450,cooldownMs:800,retarget:'RESELECT_AT_RESOLVE'},
  'shell':{name:'竹籬結界',domain:'magic:barrier',kind:'WARD',range:'SPELL_REMOTE',mp:5,power:12,castMs:1500,recoveryMs:400,cooldownMs:5000,retarget:'NONE'},
  'sword-arc':{name:'圓弧斬',domain:'weapon:sword_1h',kind:'PHYSICAL',range:'MELEE_ADJACENT',mp:1,power:16,castMs:1900,recoveryMs:650,cooldownMs:1800,weapon:'weapon:sword_1h',minDomain:1,retarget:'NONE'},
  'shield-guard':{name:'持盾掩護',domain:'weapon:shield',kind:'GUARD',range:'SELF',mp:0,power:0,castMs:900,recoveryMs:450,cooldownMs:2400,weapon:'weapon:shield',retarget:'NONE'},
  'gale-cut':{name:'疾風切',domain:'magic:wind',kind:'MAGIC',range:'SPELL_REMOTE',mp:6,power:15,castMs:1450,recoveryMs:500,cooldownMs:2900,element:'wind',radius:2,areaShape:'COLUMN',retarget:'RESELECT_AT_RESOLVE'},
  'river-mend':{name:'溪泉療癒',domain:'faith:healing',kind:'HEAL',range:'SPELL_REMOTE',mp:8,power:33,castMs:1800,recoveryMs:550,cooldownMs:3000,prior:'spring',retarget:'RESELECT_AT_RESOLVE'},
  'stone-aegis':{name:'岩脊結界',domain:'magic:barrier',kind:'WARD',range:'SELF',mp:8,power:28,castMs:1950,recoveryMs:450,cooldownMs:6300,prior:'shell',retarget:'NONE'},
  'piercing-lunge':{name:'穿刺突步',domain:'weapon:spear',kind:'PHYSICAL',range:'MELEE_REACH',mp:3,power:25,castMs:2050,recoveryMs:700,cooldownMs:3000,weapon:'weapon:spear',minDomain:1,retarget:'RESELECT_AT_RESOLVE'},
  ...expandedSkills,
  ...elementalSkills,
  ...arcanaSkills,
  ...faithSkills,
  ...explorationSkills
};
