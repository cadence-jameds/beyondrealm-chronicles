import {attributeKeys,domains,equipment,equipmentSlots,fists,skills,talents,weaponDomains,RULES_VERSION} from './catalog';
import type {Attribute,Attributes,Domain,Element,EquipmentDefinition,Slot,TalentId} from './catalog';
import {INV_G_Q,PROTOTYPE_PROFICIENCY_TABLE_SHA256} from './proficiency-table';
import {deriveRng,sampleRange} from '../kernel/rng';
import {assertMachineId} from '../kernel/canonical';
import {applyProficiency,proficiencyCostQ,proficiencyDeltaQ,validatedInvG} from '../kernel/proficiency';
import type {ProficiencyModifier} from '../kernel/proficiency';
import {assertGearRoll,effectiveEquipment,gearBonuses,type GearBonuses,type GearRoll} from './gear-loot';

const invGBytes=new Uint8Array(INV_G_Q.length*4);
const invGView=new DataView(invGBytes.buffer);
INV_G_Q.forEach((word,i)=>invGView.setUint32(i*4,word,false));
const invG=validatedInvG(invGBytes,domains.length*20,PROTOTYPE_PROFICIENCY_TABLE_SHA256);

export type LifeState = 'ALIVE'|'MISSING'|'DEAD';
export type Injury = 'NONE'|'MINOR'|'MODERATE'|'SEVERE'|'CRITICAL';
export const injuryGrades = ['NONE','MINOR','MODERATE','SEVERE','CRITICAL'] as const;
export type Proficiency = {level:number;progressQ:number};
export type GrowthRecord = {level:number; hp:number; mp:number};
export type Character = {
  id:string; name:string; protagonist:boolean; species:string;
  characterLevel:number; exp:number; freePoints:number; spentPoints:number;
  attributes:Attributes; talentIds:[TalentId,TalentId];
  growthSeed:string; hpGrowthTrait:number; mpGrowthTrait:number; growthRuleVersion:string;
  baseHP:number; baseMP:number; growth:GrowthRecord[];
  currentHP:number; currentMP:number; lifeState:LifeState; injuryGrade:Injury; traumaLoad:number;
  element:Element; recoveryJobId?:string;
  equipped:Partial<Record<Slot,string>>;
  /** Derived mirror of an equipped inventory instance, keyed by its first occupied slot. Omit for older equipment. */
  equippedRolls?:Partial<Record<Slot,GearRoll>>;
  learned:string[];
  proficiency:Partial<Record<Domain,Proficiency>>;
};
export type CharacterInit={id:string;name:string;seed:number|string;protagonist?:boolean;species?:string;talents?:readonly [TalentId,TalentId];attributes?:Attributes;gear?:readonly string[];learned?:readonly string[];element?:Element;baseHP?:number;baseMP?:number;currentHP?:number;currentMP?:number};

const isNonnegative=(v:number)=>Number.isSafeInteger(v)&&v>=0;
const stableCompare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const positiveInt=(v:number)=>isNonnegative(v)&&v>0;
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(v,hi));
/** Numeric seeds are compatibility input for isolated deterministic tests, not production entropy. */
export function normalizeRuleSeed(seed:number|string):string{
  if(typeof seed==='number'){
    if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('非法測試種子');
    return seed.toString(16).padStart(64,'0');
  }
  if(!/^[a-f0-9]{64}$/.test(seed))throw new RangeError('非法遊戲種子');
  return seed;
}
function growthDraw(seed:string,id:string,level:number,domain:number,n:number){
  return sampleRange(deriveRng(seed,'character-growth',id,`level-${level}-${domain}`),n);
}
const ten:Attributes={STR:10,VIT:10,DEX:10,AGI:10,INT:10,WIS:10};

export function createCharacter(init:CharacterInit):Character{
  assertMachineId(init.id);
  if(!init.name.trim())throw new RangeError('非法人物名稱');
  const seed=normalizeRuleSeed(init.seed);
  const attrs={...(init.attributes??ten)};
  const species=init.species??'human';
  if(attributeKeys.some(k=>!Number.isInteger(attrs[k])||attrs[k]<5||attrs[k]>100||(species==='human'&&attrs[k]!==10)))throw new RangeError('非法初始屬性');
  const ids=Object.keys(talents).sort(stableCompare) as TalentId[], ti=growthDraw(seed,init.id,0,7,ids.length);
  const indexed=ids.filter((_,i)=>i!==ti);
  const configured=init.talents??[ids[ti]!,indexed[growthDraw(seed,init.id,0,8,indexed.length)]!];
  if(configured[0]===configured[1]||configured.some(t=>!Object.hasOwn(talents,t)))throw new RangeError('初始天賦需為兩項不同的合法天賦');
  const baseHP=init.baseHP??80,baseMP=init.baseMP??35;
  if(!positiveInt(baseHP)||!isNonnegative(baseMP))throw new RangeError('非法生命或魔力');
  let c:Character={
    id:init.id,name:init.name.normalize('NFC'),protagonist:init.protagonist??false,species,
    characterLevel:1,exp:0,freePoints:0,spentPoints:0,attributes:attrs,talentIds:[...configured],
    growthSeed:seed,hpGrowthTrait:growthDraw(seed,init.id,0,0,21)-10,mpGrowthTrait:growthDraw(seed,init.id,0,1,81)-40,
    growthRuleVersion:RULES_VERSION,baseHP,baseMP,growth:[],currentHP:0,currentMP:0,lifeState:'ALIVE',injuryGrade:'NONE',traumaLoad:0,
    element:init.element??'neutral',equipped:{},learned:[],proficiency:{}
  };
  for(const id of init.gear??[])c=equip(c,id);
  for(const id of init.learned??[])c=learn(c,id);
  const hp=init.currentHP??maxHP(c),mp=init.currentMP??maxMP(c);
  if(!isNonnegative(hp)||!isNonnegative(mp)||hp>maxHP(c)||mp>maxMP(c))throw new RangeError('非法初始 HP 或 MP');
  return {...c,currentHP:hp,currentMP:mp};
}
export function maxHP(c:Character){return Math.max(1,c.baseHP+c.growth.reduce((a,r)=>a+r.hp,0)+Math.floor((600*(c.attributes.VIT-10)+45)/90)+equippedRollBonuses(c).maxHP);}
export function maxMP(c:Character){return Math.max(0,c.baseMP+c.growth.reduce((a,r)=>a+r.mp,0)+6*(c.attributes.WIS-10)+2*(c.attributes.INT-10)+equippedRollBonuses(c).maxMP);}
/** Integer search implements ceil(100*((L+11)/12)^(33/20)) exactly. */
function exactLevelExp(level:number){
  if(level===100)return 0;
  const p=100n**20n*BigInt(level+11)**33n,q=12n**33n;
  let lo=1,hi=10000;
  while(lo<hi){const m=(lo+hi)>>1;if(BigInt(m)**20n*q>=p)hi=m;else lo=m+1;}
  return lo;
}
const expThresholds=Array.from({length:100},(_,i)=>exactLevelExp(i+1));
export function nextLevelExp(level:number){
  if(!Number.isInteger(level)||level<1||level>100)throw new RangeError('等級超出範圍');
  return expThresholds[level-1]!;
}
export function grantExp(c:Character,amount:number):Character{
  if(!isNonnegative(amount))throw new RangeError('非法 EXP');
  if(c.characterLevel>=100)return c;
  let level=c.characterLevel,exp=c.exp+amount;
  if(!isNonnegative(exp))throw new RangeError('EXP 溢位');
  const growth=[...c.growth];
  while(level<100&&exp>=nextLevelExp(level)){
    exp-=nextLevelExp(level);
    const k=level;level++;
    const base=4+(growthDraw(c.growthSeed,c.id,level,2,100)<24?1:0);
    const tilt=Math.floor(k*c.hpGrowthTrait/10)-Math.floor((k-1)*c.hpGrowthTrait/10);
    const hp=base+tilt+growthDraw(c.growthSeed,c.id,level,3,3)-1;
    const p=75+c.mpGrowthTrait;
    const mp=Math.floor(p/100)+(growthDraw(c.growthSeed,c.id,level,4,100)<p%100?1:0);
    growth.push({level,hp,mp});
  }
  return {...c,growth,characterLevel:level,exp:level===100?0:exp,freePoints:c.freePoints+(level-c.characterLevel)*5};
}
export function allocateEncounterExp(expPool:number,participants:readonly string[]):Readonly<Record<string,number>>{
  if(!isNonnegative(expPool)||!participants.length||new Set(participants).size!==participants.length)throw new RangeError('非法遭遇 EXP 分配');
  const ids=[...participants].sort(stableCompare),q=Math.floor(expPool/ids.length),remainder=expPool%ids.length;
  return Object.fromEntries(ids.map((id,i)=>[id,q+(i<remainder?1:0)]));
}
export function attributeCost(value:number){
  if(!Number.isInteger(value)||value<5||value>100)throw new RangeError('非法屬性');
  return value>=100?null:value>=85?5:value>=65?4:value>=45?3:value>=25?2:1;
}
export function spendAttribute(c:Character,key:Attribute,count=1):Character{
  if(!attributeKeys.includes(key)||!positiveInt(count)||count>95)throw new RangeError('非法配點');
  let value=c.attributes[key],cost=0;
  for(let i=0;i<count;i++){
    const next=attributeCost(value); if(next===null)throw new RangeError('屬性已達 100');
    value++;cost+=next;
  }
  if(cost>c.freePoints)throw new RangeError('自由點數不足');
  return {...c,attributes:{...c.attributes,[key]:value},freePoints:c.freePoints-cost,spentPoints:c.spentPoints+cost};
}
const owns=(obj:object,id:string)=>Object.hasOwn(obj,id);
const meets=(c:Character,requirements:Partial<Attributes>|undefined)=>attributeKeys.every(a=>c.attributes[a]>=(requirements?.[a]??0));
export function equipReason(c:Character,itemId:string):string|null{
  const item=owns(equipment,itemId)?equipment[itemId]:undefined;
  if(!item)return '找不到裝備';
  if(c.lifeState!=='ALIVE'||c.recoveryJobId)return '角色目前不可裝備';
  return meets(c,item.min)?null:'屬性未達裝備需求';
}
function wear(c:Character,equipped:Character['equipped'],equippedRolls:NonNullable<Character['equippedRolls']>):Character{
  const {equippedRolls:_old,...rest}=c;
  const next:Character={...rest,equipped,...(Object.keys(equippedRolls).length?{equippedRolls}:{})};
  // No item swap heals or restores MP. If a capacity bonus is removed, cap both at the new maxima.
  return {...next,currentHP:Math.min(next.currentHP,maxHP(next)),currentMP:Math.min(next.currentMP,maxMP(next))};
}
function replace(c:Character,itemId:string,item:EquipmentDefinition,roll?:GearRoll):Character{
  const removed=new Set(item.slots.flatMap(k=>c.equipped[k]===undefined?[]:[c.equipped[k]]));
  const equipped:Character['equipped']={}, equippedRolls:NonNullable<Character['equippedRolls']>={};
  for(const slot of equipmentSlots){
    const old=c.equipped[slot], oldRoll=c.equippedRolls?.[slot];
    if(old&&!removed.has(old)){equipped[slot]=old;if(oldRoll)equippedRolls[slot]=oldRoll;}
  }
  for(const slot of item.slots)equipped[slot]=itemId;
  if(roll){assertGearRoll(itemId,item,roll);equippedRolls[item.slots[0]!]=structuredClone(roll);}
  return wear(c,equipped,equippedRolls);
}
/** Mutates no ledger: caller checks identification and atomically moves the real equipment instances. */
export function equip(c:Character,itemId:string,roll?:GearRoll):Character{
  const why=equipReason(c,itemId);if(why)throw new Error(why);
  return replace(c,itemId,equipment[itemId]!,roll);
}
export function withoutEquipped(c:Character,itemId:string):Character {
  const equipped={...c.equipped}, equippedRolls={...c.equippedRolls};
  for(const slot of equipmentSlots){
    if(equipped[slot]===itemId){delete equipped[slot];delete equippedRolls[slot];}
  }
  return wear(c,equipped,equippedRolls);
}
export function equippedGear(c:Character):EquipmentDefinition[]{
  const out:EquipmentDefinition[]=[];
  for(const slot of equipmentSlots){
    const id=c.equipped[slot],def=id&&owns(equipment,id)?equipment[id]:undefined;
    if(def&&def.slots[0]===slot)out.push(effectiveEquipment(def,c.equippedRolls?.[slot]));
  }
  return out;
}
export function equippedRollBonuses(c:Character):GearBonuses{
  const sum=gearBonuses(undefined);
  if(!c.equippedRolls)return sum;
  for(const slot of equipmentSlots){
    const id=c.equipped[slot],def=id&&owns(equipment,id)?equipment[id]:undefined;
    if(def?.slots[0]!==slot)continue;
    const bonus=gearBonuses(c.equippedRolls?.[slot]);
    for(const key of Object.keys(sum) as (keyof GearBonuses)[])sum[key]+=bonus[key];
  }
  return sum;
}
export interface GearLoadoutStats {
  attack:number; hitPeriodMs:number; accuracyPPM:number; physicalDefense:number;magicDefense:number;maxHP:number;maxMP:number;shieldQualityPPM:number;magicBlock:boolean;spellPower:number
}
export function gearLoadoutStats(c:Character):GearLoadoutStats {
  const gear=equippedGear(c),weapon=gear.find(d=>d.weapon)?.weapon??fists, shield=gear.find(d=>d.shield)?.shield;
  return {attack:weapon.dmg,hitPeriodMs:weapon.durationMs,accuracyPPM:weapon.accuracyPPM??0,physicalDefense:gear.reduce((sum,d)=>sum+(d.armor??0),0),
    magicDefense:gear.reduce((sum,d)=>sum+(d.mdef??0),0),maxHP:maxHP(c),maxMP:maxMP(c),shieldQualityPPM:shield?.qualityPPM??0,magicBlock:shield?.blocksMagic??false,
    spellPower:equippedRollBonuses(c).spellPower};
}
/** Pure read-only whole-loadout preview, including any two-hand displacement. Does not bypass equip guards. */
export function compareWornGear(c:Character,itemId:string,roll?:GearRoll):{before:GearLoadoutStats;after:GearLoadoutStats;displaced:string[];reason:string|null}{
  if(!owns(equipment,itemId))throw new Error('找不到裝備');
  const before=gearLoadoutStats(c),next=replace(c,itemId,equipment[itemId]!,roll),after=gearLoadoutStats(next);
  const displaced=[...new Set(equipment[itemId]!.slots.flatMap(slot=>c.equipped[slot]?[c.equipped[slot]!]:[]))];
  return {before,after,displaced,reason:equipReason(c,itemId)};
}
export function learnReason(c:Character,skillId:string):string|null{
  const skill=owns(skills,skillId)?skills[skillId]:undefined;
  if(!skill)return '找不到技藝';
  if(c.lifeState!=='ALIVE'||c.recoveryJobId)return '角色目前不可學習';
  if(c.learned.includes(skillId))return '已習得';
  if((c.proficiency[skill.domain]?.level??0)<(skill.minDomain??0))return '領域熟練度不足';
  if(skill.prior&&!c.learned.includes(skill.prior))return '尚未習得必要知識';
  if(!meets(c,skill.min))return '屬性不足';
  return null;
}
export function learn(c:Character,skillId:string):Character{
  const why=learnReason(c,skillId);if(why)throw new Error(why);
  return {...c,learned:[...c.learned,skillId]};
}
export const proficiencyLevel=(c:Character,d:Domain)=>c.proficiency[d]?.level??0;
export const trainingLevel=(c:Character)=>domains.reduce((sum,d)=>sum+proficiencyLevel(c,d),0);
export const proficiencyThreshold=proficiencyCostQ;

const resistant:readonly Domain[]=['magic:earth','magic:water','magic:fire','magic:wind'];
export function proficiencyModifiers(c:Character,d:Domain):ProficiencyModifier[]{
  const m:ProficiencyModifier[]=[];
  for(const id of c.talentIds)if(talents[id].domain===d)m.push({modifierId:id,modifierPriority:10,factorQ:1_150_000});
  const index=resistant.indexOf(d);
  if(index!==-1){
    const related=resistant[(index+2)%4]!;
    if(proficiencyLevel(c,related)>0)m.push({modifierId:related,modifierPriority:20,factorQ:1_050_000});
    for(const hostile of [resistant[(index+1)%4]!,resistant[(index+3)%4]!]){
      if(proficiencyLevel(c,hostile)>0)m.push({modifierId:hostile,modifierPriority:30,factorQ:950_000});
    }
  }
  return m.sort((a,b)=>a.modifierPriority-b.modifierPriority||stableCompare(a.modifierId,b.modifierId));
}
/** Caller invokes once per uniquely committed ActionResolved or valid BlockReceipt, not per hit. */
export function recordUse(c:Character,d:Domain):{character:Character;deltaQ:number}{
  if(!domains.includes(d))throw new RangeError('非法熟練領域');
  const start=c.proficiency[d]??{level:0,progressQ:0};
  if(start.level===20&&start.progressQ===0)return {character:c,deltaQ:0};
  const deltaQ=proficiencyDeltaQ(invG,trainingLevel(c),proficiencyModifiers(c,d));
  return {character:{...c,proficiency:{...c.proficiency,[d]:applyProficiency(start,deltaQ)}},deltaQ};
}
export const weaponOf=(c:Character)=>equippedGear(c).find(d=>d.weapon)?.weapon;
export const shieldOf=(c:Character)=>equippedGear(c).find(d=>d.shield)?.shield;
export const isWeaponDomain=(d:Domain)=>weaponDomains.some(w=>w===d);
export function injuryWarning(c:Character){
  const injury=injuryGrades.indexOf(c.injuryGrade),level=clamp(Math.max(injury,c.traumaLoad),0,4);
  return {label:['低','注意','高','極高','極高'][level]!, reason:c.traumaLoad>0?`尚有 ${c.traumaLoad} 點創傷；可休養或就醫。`:'尚無累積創傷。'};
}

/** Strict content-level invariants for imported/staged prototype character records. */
export function assertCharacterState(c:Character):void{
  const valid=(condition:unknown,why:string)=>{if(!condition)throw new Error(`角色資料不合法：${why}`);};
  assertMachineId(c.id);normalizeRuleSeed(c.growthSeed);
  valid(c.growthRuleVersion===RULES_VERSION,'成長規則版本');
  valid(typeof c.name==='string'&&c.name.length>0&&c.name===c.name.normalize('NFC')&&typeof c.protagonist==='boolean'&&typeof c.species==='string'&&c.species.length>0,'基本身分');
  valid(['ALIVE','MISSING','DEAD'].includes(c.lifeState)&&(!c.protagonist||c.lifeState==='ALIVE')&&injuryGrades.includes(c.injuryGrade)&&isNonnegative(c.traumaLoad),'傷勢或生命狀態');
  valid(['earth','water','fire','wind','neutral'].includes(c.element),'元素');
  valid(c.talentIds.length===2&&new Set(c.talentIds).size===2&&c.talentIds.every(id=>owns(talents,id)),'固定天賦');
  valid(Object.keys(c.attributes).length===6&&attributeKeys.every(a=>Number.isInteger(c.attributes[a])&&c.attributes[a]>=5&&c.attributes[a]<=100),'基礎屬性');
  valid(Number.isInteger(c.characterLevel)&&c.characterLevel>=1&&c.characterLevel<=100,'等級');
  valid(isNonnegative(c.exp)&&(c.characterLevel===100?c.exp===0:c.exp<nextLevelExp(c.characterLevel)),'經驗進度');
  valid(isNonnegative(c.freePoints)&&isNonnegative(c.spentPoints)&&c.freePoints+c.spentPoints===(c.characterLevel-1)*5,'自由點數');
  valid(Number.isInteger(c.hpGrowthTrait)&&c.hpGrowthTrait>=-10&&c.hpGrowthTrait<=10&&Number.isInteger(c.mpGrowthTrait)&&c.mpGrowthTrait>=-40&&c.mpGrowthTrait<=40,'成長傾向');
  valid(positiveInt(c.baseHP)&&isNonnegative(c.baseMP)&&Array.isArray(c.growth)&&c.growth.length===c.characterLevel-1&&
    c.growth.every((x,n)=>x.level===n+2&&Number.isInteger(x.hp)&&x.hp>=2&&x.hp<=7&&Number.isInteger(x.mp)&&x.mp>=0&&x.mp<=2),'自然成長');
  valid(Array.isArray(c.learned)&&new Set(c.learned).size===c.learned.length&&c.learned.every(id=>owns(skills,id)),'習得技藝');
  const slots=equipmentSlots;
  valid(Object.keys(c.equipped).every(slot=>slots.includes(slot as Slot)),'裝備欄');
  for(const slot of slots){
    const item=c.equipped[slot];
    if(item===undefined)continue;
    const e=owns(equipment,item)?equipment[item]:undefined;
    valid(e&&e.slots.includes(slot)&&e.slots.every(v=>c.equipped[v]===item)&&meets(c,e.min),'裝備占用');
  }
  if(c.equippedRolls!==undefined){
    valid(c.equippedRolls!==null&&typeof c.equippedRolls==='object'&&!Array.isArray(c.equippedRolls)&&Object.keys(c.equippedRolls).length>=1,'裝備詞綴索引');
    const rolls=new Set<string>();
    for(const [slot,roll] of Object.entries(c.equippedRolls)){
      const id=c.equipped[slot as Slot], def=id&&owns(equipment,id)?equipment[id]:undefined;
      valid(slots.includes(slot as Slot)&&def?.slots[0]===slot&&roll!==undefined,'裝備詞綴欄位');
      assertGearRoll(id!,def!,roll);
      valid(!rolls.has(roll.id),'重複裝備實例');
      rolls.add(roll.id);
    }
  }
  valid(isNonnegative(c.currentHP)&&c.currentHP<=maxHP(c)&&isNonnegative(c.currentMP)&&c.currentMP<=maxMP(c),'HP／MP');
  for(const [domain,state] of Object.entries(c.proficiency)){
    valid(domains.includes(domain as Domain),'未知熟練領域');
    applyProficiency(state,0);
  }
}
