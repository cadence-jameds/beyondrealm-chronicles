import type { EquipmentDefinition } from './catalog';

/** Additive prototype content. Domain, range and wield requirements retain G03/G05/G09. */
export type GearFamily='sword'|'spear'|'bow'|'greatblade'|'shield'|'coat'|'charm'|'helm'|'gloves'|'boots';
export interface GearBaseEntry {
  readonly family: GearFamily;
  readonly rank: 1|2|3;
  readonly art: string;
  readonly price: number;
  readonly stock: number;
  readonly equipment: EquipmentDefinition;
}
export const GEAR_BASES: Readonly<Record<string,GearBaseEntry>>={
  // Rank 1: modest upgrades and alternative weapon geometry are both accessible at the start.
  'reed-edge':{family:'sword',rank:1,art:'sword',price:37,stock:2,equipment:{
    name:'蘆葉快劍',slots:['HAND_MAIN'],min:{DEX:10},weightGrams:930,
    weapon:{domain:'weapon:sword_1h',range:'MELEE_ADJACENT',dmg:10,durationMs:1460,accuracyPPM:35_000}}},
  'trail-pike':{family:'spear',rank:1,art:'ash-spear',price:39,stock:1,equipment:{
    name:'山徑獵槍',slots:['HAND_MAIN','HAND_OFF'],min:{STR:10},weightGrams:1450,
    weapon:{domain:'weapon:spear',range:'MELEE_REACH',dmg:13,durationMs:1900}}},
  'reed-bow':{family:'bow',rank:1,art:'bow',price:38,stock:1,equipment:{
    name:'蘆弦獵弓',slots:['HAND_MAIN','HAND_OFF'],min:{DEX:10},weightGrams:720,
    weapon:{domain:'weapon:bow',range:'RANGED',dmg:9,durationMs:1980,accuracyPPM:25_000}}},
  'stone-blade':{family:'greatblade',rank:1,art:'broadblade',price:52,stock:1,equipment:{
    name:'踏石重劍',slots:['HAND_MAIN','HAND_OFF'],min:{STR:11},weightGrams:2490,
    weapon:{domain:'weapon:sword_2h',range:'MELEE_ADJACENT',dmg:17,durationMs:2620}}},
  'hide-buckler':{family:'shield',rank:1,art:'shield',price:32,stock:2,equipment:{
    name:'獵人皮盾',slots:['HAND_OFF'],min:{DEX:10},weightGrams:910,armor:6,mdef:1,
    shield:{qualityPPM:18_000,blocksMagic:false}}},
  'quilted-jacket':{family:'coat',rank:1,art:'armor',price:42,stock:2,equipment:{
    name:'羊絨短褂',slots:['BODY'],min:{VIT:10},weightGrams:1050,armor:7,mdef:7}},
  'opal-bead':{family:'charm',rank:1,art:'amulet',price:33,stock:2,equipment:{
    name:'乳石串珠',slots:['ACCESSORY'],min:{WIS:10},weightGrams:120,mdef:5}},
  // Rank 2 pieces already have distinct defensive choices, not just higher numbers.
  'ford-saber':{family:'sword',rank:2,art:'sword',price:68,stock:1,equipment:{
    name:'渡口彎刀',slots:['HAND_MAIN'],min:{DEX:13},weightGrams:1080,
    weapon:{domain:'weapon:sword_1h',range:'MELEE_ADJACENT',dmg:16,durationMs:1540,accuracyPPM:40_000}}},
  'marsh-glaive':{family:'spear',rank:2,art:'ash-spear',price:75,stock:1,equipment:{
    name:'澤地長鉤槍',slots:['HAND_MAIN','HAND_OFF'],min:{STR:13},weightGrams:2050,
    weapon:{domain:'weapon:spear',range:'MELEE_REACH',dmg:20,durationMs:2150}}},
  'cypress-bow':{family:'bow',rank:2,art:'bow',price:74,stock:1,equipment:{
    name:'翠柏反曲弓',slots:['HAND_MAIN','HAND_OFF'],min:{DEX:13},weightGrams:1000,
    weapon:{domain:'weapon:bow',range:'RANGED',dmg:14,durationMs:2060,accuracyPPM:50_000}}},
  'forge-blade':{family:'greatblade',rank:2,art:'broadblade',price:78,stock:1,equipment:{
    name:'窯火闊刃',slots:['HAND_MAIN','HAND_OFF'],min:{STR:14},weightGrams:2800,
    weapon:{domain:'weapon:sword_2h',range:'MELEE_ADJACENT',dmg:25,durationMs:3000}}},
  'rune-targe':{family:'shield',rank:2,art:'shield',price:71,stock:1,equipment:{
    name:'低語紋盾',slots:['HAND_OFF'],min:{WIS:12,VIT:11},weightGrams:1810,armor:11,mdef:8,
    shield:{qualityPPM:13_000,blocksMagic:true}}},
  'quarry-coat':{family:'coat',rank:2,art:'armor',price:66,stock:1,equipment:{
    name:'採石護甲',slots:['BODY'],min:{VIT:13},weightGrams:2180,armor:20,mdef:6}},
  'river-bead':{family:'charm',rank:2,art:'amulet',price:56,stock:1,equipment:{
    name:'渡潮念珠',slots:['ACCESSORY'],min:{WIS:12},weightGrams:150,mdef:10}},
  // Rank 3: high-commitment bases for deeper routes; older low-requirement gear remains usable.
  'sunken-sabre':{family:'sword',rank:3,art:'sword',price:101,stock:0,equipment:{
    name:'沉城精鋼劍',slots:['HAND_MAIN'],min:{STR:16,DEX:13},weightGrams:1240,
    weapon:{domain:'weapon:sword_1h',range:'MELEE_ADJACENT',dmg:24,durationMs:1900,accuracyPPM:25_000}}},
  'bronze-halberd':{family:'spear',rank:3,art:'ash-spear',price:110,stock:0,equipment:{
    name:'守橋青銅戟',slots:['HAND_MAIN','HAND_OFF'],min:{STR:17},weightGrams:2750,
    weapon:{domain:'weapon:spear',range:'MELEE_REACH',dmg:29,durationMs:2600}}},
  'cloud-bow':{family:'bow',rank:3,art:'bow',price:107,stock:0,equipment:{
    name:'雲絲戰弓',slots:['HAND_MAIN','HAND_OFF'],min:{DEX:17},weightGrams:1420,
    weapon:{domain:'weapon:bow',range:'RANGED',dmg:23,durationMs:2550,accuracyPPM:48_000}}},
  'oath-blade':{family:'greatblade',rank:3,art:'broadblade',price:117,stock:0,equipment:{
    name:'誓石大劍',slots:['HAND_MAIN','HAND_OFF'],min:{STR:18},weightGrams:3380,
    weapon:{domain:'weapon:sword_2h',range:'MELEE_ADJACENT',dmg:33,durationMs:3330}}},
  'carved-ward':{family:'shield',rank:3,art:'shield',price:114,stock:0,equipment:{
    name:'密紋守界盾',slots:['HAND_OFF'],min:{WIS:15,VIT:15},weightGrams:2500,armor:16,mdef:13,
    shield:{qualityPPM:24_000,blocksMagic:true}}},
  'mooncloth-coat':{family:'coat',rank:3,art:'armor',price:103,stock:0,equipment:{
    name:'月紋織甲',slots:['BODY'],min:{VIT:15,WIS:13},weightGrams:1880,armor:17,mdef:19}},
  'star-glass':{family:'charm',rank:3,art:'amulet',price:98,stock:0,equipment:{
    name:'繁星琉璃墜',slots:['ACCESSORY'],min:{WIS:16},weightGrams:180,mdef:16}},
  'linen-cap':{family:'helm',rank:1,art:'helm',price:26,stock:2,equipment:{
    name:'疊麻旅行帽',slots:['HEAD'],weightGrams:300,armor:2,mdef:2}},
  'watch-helm':{family:'helm',rank:2,art:'helm',price:53,stock:1,equipment:{
    name:'守望皮盔',slots:['HEAD'],min:{VIT:12},weightGrams:560,armor:6,mdef:2}},
  'moon-helm':{family:'helm',rank:3,art:'helm',price:79,stock:0,equipment:{
    name:'月脊刻紋盔',slots:['HEAD'],min:{VIT:15},weightGrams:790,armor:8,mdef:6}},
  'reed-gloves':{family:'gloves',rank:1,art:'gloves',price:21,stock:2,equipment:{
    name:'蘆革手套',slots:['HANDS'],weightGrams:190,armor:2,mdef:1}},
  'dusk-gloves':{family:'gloves',rank:2,art:'gloves',price:48,stock:1,equipment:{
    name:'暮紋護手',slots:['HANDS'],min:{DEX:12},weightGrams:280,armor:3,mdef:4}},
  'star-gauntlets':{family:'gloves',rank:3,art:'gloves',price:81,stock:0,equipment:{
    name:'星緣鎔鐵手甲',slots:['HANDS'],min:{STR:15},weightGrams:520,armor:7,mdef:4}},
  'trail-boots':{family:'boots',rank:1,art:'boots',price:25,stock:2,equipment:{
    name:'山徑軟靴',slots:['FEET'],weightGrams:460,armor:2,mdef:2}},
  'river-boots':{family:'boots',rank:2,art:'boots',price:47,stock:1,equipment:{
    name:'渡溪裹靴',slots:['FEET'],min:{AGI:12},weightGrams:550,armor:4,mdef:4}},
  'vault-boots':{family:'boots',rank:3,art:'boots',price:79,stock:0,equipment:{
    name:'沉室長旅靴',slots:['FEET'],min:{AGI:15},weightGrams:710,armor:6,mdef:6}},

};
export const expandedEquipment: Readonly<Record<string,EquipmentDefinition>> = Object.freeze(Object.fromEntries(
  Object.entries(GEAR_BASES).map(([id,entry])=>[id,entry.equipment])
));
