import type { EquipmentDefinition } from './catalog';
import { GEAR_BASES, type GearFamily } from './gear-expansion';
import { assertMachineId, compareAscii, entityId } from '../kernel/canonical';
import { deriveRng, sampleRange, type RngStream } from '../kernel/rng';

export const GEAR_ROLL_VERSION='br-gear-v1';
export const gearRarities=['STANDARD','MAGIC','RARE','UNIQUE'] as const;
export type GearRarity=typeof gearRarities[number];
export const gearRarityNames:Readonly<Record<GearRarity,string>>={STANDARD:'普通',MAGIC:'魔法',RARE:'稀有',UNIQUE:'獨特'};
export type GearSource='explore'|'encounter'|'guardian';
export interface GearLootInput {
  readonly seed:string;
  readonly saveId:string;
  readonly sourceId:string;
  readonly ordinal:number;
  readonly depth:number;
  /** Regional progression band, not player level. Defaults to the starting region. */
  readonly regionBand?:number;
  readonly source:GearSource;
}
type GearStat='attack'|'armor'|'mdef'|'maxHP'|'maxMP'|'aimPPM'|'blockPPM'|'quicknessPermille'|'spellPower';
export type GearBonuses=Record<GearStat,number>;
const zeroBonuses: Readonly<GearBonuses>={
  attack:0,armor:0,mdef:0,maxHP:0,maxMP:0,aimPPM:0,blockPPM:0,quicknessPermille:0,spellPower:0,
};
const weapons=['sword','spear','bow','greatblade'] as const;
const protective=['shield','coat','charm','helm','gloves','boots'] as const;
type Affix= {type:'prefix'|'suffix';group:string;name:string;stat:GearStat;min:number;perBand:number;families?:readonly GearFamily[]};
const AFFS={
  'keen':{type:'prefix',group:'strike',name:'鋒紋',stat:'attack',min:1,perBand:2,families:weapons},
  'lucid':{type:'prefix',group:'focus',name:'明思',stat:'maxMP',min:3,perBand:4},
  'sturdy':{type:'prefix',group:'toughness',name:'堅纖',stat:'armor',min:1,perBand:2,families:protective},
  'sigil':{type:'prefix',group:'veil',name:'銘護',stat:'mdef',min:1,perBand:2},
  'living':{type:'prefix',group:'stamina',name:'生息',stat:'maxHP',min:4,perBand:5},
  'invoker':{type:'prefix',group:'focus',name:'織術',stat:'spellPower',min:1,perBand:1,families:['sword','spear','charm','gloves','helm']},
  'of-hunt':{type:'suffix',group:'aim',name:'尋獵',stat:'aimPPM',min:12_000,perBand:14_000,families:weapons},
  'of-flow':{type:'suffix',group:'speed',name:'流步',stat:'quicknessPermille',min:20,perBand:20,families:weapons},
  'of-hollow':{type:'suffix',group:'veil',name:'靜谷',stat:'mdef',min:2,perBand:2},
  'of-stones':{type:'suffix',group:'toughness',name:'石根',stat:'armor',min:1,perBand:2,families:protective},
  'of-breath':{type:'suffix',group:'stamina',name:'長息',stat:'maxHP',min:3,perBand:5},
  'of-anchor':{type:'suffix',group:'block',name:'錨守',stat:'blockPPM',min:12_000,perBand:16_000,families:['shield']},
  'of-dawn':{type:'suffix',group:'chant',name:'晨咒',stat:'spellPower',min:1,perBand:1,families:['charm','gloves','helm','coat']},
  'of-spring':{type:'suffix',group:'vigor',name:'清泉',stat:'maxMP',min:2,perBand:4},
} as const satisfies Record<string,Affix>;
export type GearAffixId=keyof typeof AFFS;
export interface GearAffix { readonly id:GearAffixId; readonly value:number }
interface UniqueDefinition { readonly base:string;readonly name:string;readonly minLevel:number;readonly affixes:readonly GearAffix[] }
export const uniqueGear:Readonly<Record<string,UniqueDefinition>>={
  'footsteps-at-dawn':{base:'trail-boots',name:'曉路前行者',minLevel:8,affixes:[{id:'of-hollow',value:4},{id:'sturdy',value:3},{id:'living',value:9}]},
  'river-listener':{base:'river-bead',name:'聽潮者的還願',minLevel:12,affixes:[{id:'invoker',value:4},{id:'of-breath',value:11},{id:'of-spring',value:12}]},
  'gate-in-mist':{base:'rune-targe',name:'迷霧之門',minLevel:17,affixes:[{id:'of-anchor',value:42_000},{id:'living',value:12},{id:'sigil',value:7}]},
  'flint-in-the-rain':{base:'forge-blade',name:'雨下餘燧',minLevel:20,affixes:[{id:'keen',value:7},{id:'lucid',value:12},{id:'of-flow',value:67}]},
  'round-of-midnight':{base:'cloud-bow',name:'午夜初弦',minLevel:32,affixes:[{id:'keen',value:8},{id:'of-hunt',value:55_000},{id:'of-flow',value:80}]},
  'hymn-under-stone':{base:'mooncloth-coat',name:'洞底的晚禱',minLevel:30,affixes:[{id:'of-dawn',value:6},{id:'of-breath',value:21},{id:'sturdy',value:7}]},
  'oath-that-awakes':{base:'oath-blade',name:'將曉守誓者',minLevel:37,affixes:[{id:'keen',value:9},{id:'of-hunt',value:42_000},{id:'of-breath',value:18}]},
};
export interface GearRoll {
  readonly version:typeof GEAR_ROLL_VERSION;
  readonly id:string;
  readonly itemLevel:number;
  readonly rarity:GearRarity;
  readonly affixes:readonly GearAffix[];
  readonly uniqueId?:string;
}
export interface GearDrop { readonly definition:string; readonly roll:GearRoll }
export const gearNeedsIdentification=(roll:GearRoll|undefined):boolean=>!!roll&&roll.rarity!=='STANDARD';
export const canWearGear=(roll:GearRoll|undefined,identified:boolean|undefined):boolean=>!gearNeedsIdentification(roll)||identified===true;
const bands=(level:number)=>Math.min(4,Math.floor((level-1)/10)+1);
const choices=(base:GearFamily,kind?:Affix['type']):GearAffixId[]=>Object.keys(AFFS).filter(id=>{
  const a:Affix=AFFS[id as GearAffixId];
  return (!kind||a.type===kind)&&(!a.families||a.families.includes(base));
}).sort(compareAscii) as GearAffixId[];
function values(id:GearAffixId,level:number):[number,number]{
  const a=AFFS[id];
  return [a.min,a.min+a.perBand*bands(level)];
}
function compatible(family:GearFamily,id:GearAffixId):boolean{
  return Object.hasOwn(AFFS,id)&&choices(family).includes(id);
}
function append(used:GearAffix[], family:GearFamily,level:number,r:RngStream,type:Affix['type']):void{
  const opts=choices(family,type).filter(id=>used.every(x=>AFFS[x.id].group!==AFFS[id].group));
  if(!opts.length)throw Error('INVALID_GEAR_AFFIX_POOL');
  const id=opts[sampleRange(r,opts.length)]!, [min,max]=values(id,level);
  used.push({id,value:min+sampleRange(r,max-min+1)});
}
const sorted=(affixes:readonly GearAffix[])=>[...affixes].sort((a,b)=>compareAscii(a.id,b.id));
function pin(input:GearLootInput):{id:string;level:number;band:number}{
  assertMachineId(input.saveId);assertMachineId(input.sourceId);
  const {ordinal,depth,source}=input,band=input.regionBand??1;
  if(!Number.isSafeInteger(ordinal)||ordinal<1||!Number.isSafeInteger(depth)||depth<1||depth>4||
    !Number.isSafeInteger(band)||band<1||band>5||!['explore','encounter','guardian'].includes(source))throw Error('INVALID_GEAR_ORIGIN');
  const id=entityId(input.saveId,'gear-roll',[input.sourceId,ordinal]);
  return {id,level:Math.min(50,1+(band-1)*9+(depth-1)*3+(source==='guardian'?3:0)),band};
}
function rankFor(level:number):1|2|3{return level>=29?3:level>=11?2:1;}
function receiptRng(seed:string,id:string,stream:string){return deriveRng(seed,'gear-roll-v1',id,stream);}
function rarity(level:number,source:GearSource,r:RngStream):GearRarity{
  const guardian=source==='guardian',event=source==='explore',t=Math.min(4,Math.floor((level-1)/10));
  const rare=guardian?2_300+t*350:event?750+t*240:380+t*145;
  const magic=guardian?4_650:event?3_300:2_050+t*240;
  const unique=(guardian?80:event?18:8)+t*(guardian?24:7);
  const draw=sampleRange(r,10_000);
  if(draw<unique)return 'UNIQUE';
  if(draw<unique+rare)return 'RARE';
  if(draw<unique+rare+magic)return 'MAGIC';
  return 'STANDARD';
}
/** A guaranteed item roll, e.g. an explicitly authored treasure reward. */
export function rollGear(input:GearLootInput):GearDrop{
  const {id,level}=pin(input),r=receiptRng(input.seed,id,'quality-and-affixes');
  let quality=rarity(level,input.source,r);
  const rank=rankFor(level);
  if(quality==='UNIQUE'){
    const pool=Object.keys(uniqueGear).filter(k=>uniqueGear[k]!.minLevel<=level&&GEAR_BASES[uniqueGear[k]!.base]!.rank<=rank).sort(compareAscii);
    if(pool.length){
      const uniqueId=pool[sampleRange(r,pool.length)]!,item=uniqueGear[uniqueId]!;
      return {definition:item.base,roll:{version:GEAR_ROLL_VERSION,id,itemLevel:level,rarity:quality,uniqueId,affixes:sorted(item.affixes)}};
    }
    // Starting nodes have no unique table. This tiny band becomes rare, not a silently unidentifiable item.
    quality='RARE';
  }
  const selectedRank=rank>1&&sampleRange(r,100)>=76?rank-1:rank;
  const pool=Object.keys(GEAR_BASES).filter(k=>GEAR_BASES[k]!.rank===selectedRank).sort(compareAscii);
  const definition=pool[sampleRange(r,pool.length)]!,entry=GEAR_BASES[definition]!, affixes:GearAffix[]=[];
  if(quality==='MAGIC'){
    const type=sampleRange(r,2)===0?'prefix':'suffix';
    append(affixes,entry.family,level,r,type);
    if(sampleRange(r,10)<4)append(affixes,entry.family,level,r,type==='prefix'?'suffix':'prefix');
  } else if(quality==='RARE'){
    const types:Affix['type'][]=sampleRange(r,2)===0?['prefix','suffix','prefix']:['suffix','prefix','suffix'];
    if(sampleRange(r,2)===0)types.push(types[0]==='prefix'?'suffix':'prefix');
    for(const type of types)append(affixes,entry.family,level,r,type);
  }
  return {definition,roll:{version:GEAR_ROLL_VERSION,id,itemLevel:level,rarity:quality,affixes:sorted(affixes)}};
}
/** Gear uses a separate source-local stream from the encounter and coin; inspecting a drop never draws again. */
export function rollGearDrop(input:GearLootInput):GearDrop|null {
  const {id,band}=pin(input);
  const chance=input.source==='guardian'?100:input.source==='explore'?34+band*3:11+band*2;
  return sampleRange(receiptRng(input.seed,id,'drops'),100)<chance?rollGear(input):null;
}

const plain=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(row:Record<string,unknown>,keys:readonly string[])=>Object.keys(row).length===keys.length&&keys.every(k=>Object.hasOwn(row,k));
/** Shape and balance validation for existing rolls. Does not redraw an already durable item. */
export function assertGearRoll(definition:string,base:EquipmentDefinition,value:unknown):asserts value is GearRoll {
  const entry=Object.hasOwn(GEAR_BASES,definition)?GEAR_BASES[definition]:undefined;
  if(!entry||!base||!plain(value)||
     !exact(value,['version','id','itemLevel','rarity','affixes',...(value.rarity==='UNIQUE'?['uniqueId']:[])])||
     value.version!==GEAR_ROLL_VERSION||typeof value.id!=='string'||!/^id:gear-roll:[0-9a-f]{64}$/.test(value.id)||
     typeof value.itemLevel!=='number'||!Number.isSafeInteger(value.itemLevel)||value.itemLevel<1||value.itemLevel>50||
     entry.rank>rankFor(value.itemLevel)||!gearRarities.includes(value.rarity as GearRarity)||!Array.isArray(value.affixes))
    throw Error('INVALID_GEAR_ROLL');
  const level=value.itemLevel,used=new Set<string>(), types={prefix:0,suffix:0};
  let prev='';
  for(const a of value.affixes as unknown[]){
    if(!plain(a)||!exact(a,['id','value'])||typeof a.id!=='string'||!compatible(entry.family,a.id as GearAffixId)||
       typeof a.value!=='number'||!Number.isSafeInteger(a.value)||a.value<=0||compareAscii(prev,a.id)>=0)throw Error('INVALID_GEAR_AFFIX');
    const id=a.id as GearAffixId,def=AFFS[id];
    if(used.has(def.group))throw Error('DUPLICATE_GEAR_AFFIX_GROUP');
    if(value.rarity!=='UNIQUE'){
      const [min,max]=values(id,level);if(a.value<min||a.value>max)throw Error('INVALID_GEAR_AFFIX_RANGE');
    }
    used.add(def.group);types[def.type]++;prev=a.id;
  }
  const n=value.affixes.length;
  const ok=value.rarity==='STANDARD'?n===0:value.rarity==='MAGIC'?n>=1&&n<=2&&types.prefix<=1&&types.suffix<=1:
    value.rarity==='RARE'?n>=3&&n<=4&&types.prefix<=2&&types.suffix<=2:value.rarity==='UNIQUE'&&n===3;
  if(!ok)throw Error('INVALID_GEAR_RARITY');
  if(value.rarity==='UNIQUE'){
    const u=typeof value.uniqueId==='string'&&Object.hasOwn(uniqueGear,value.uniqueId)?uniqueGear[value.uniqueId]:undefined;
    const original=u?sorted(u.affixes):[], actual=value.affixes as readonly GearAffix[];
    if(!u||u.base!==definition||u.minLevel>level||!original.every((a,i)=>actual[i]?.id===a.id&&actual[i]?.value===a.value))throw Error('INVALID_UNIQUE_GEAR');
  }
}

export function gearBonuses(roll:GearRoll|undefined):GearBonuses{
  const sums:GearBonuses={...zeroBonuses};
  for(const a of roll?.affixes??[])sums[AFFS[a.id].stat]+=a.value;
  return sums;
}
export function effectiveEquipment(base:EquipmentDefinition,roll:GearRoll|undefined):EquipmentDefinition{
  if(!roll||!roll.affixes.length)return base;
  const b=gearBonuses(roll);
  return {...base,armor:(base.armor??0)+b.armor,mdef:(base.mdef??0)+b.mdef,
    ...(base.weapon?{weapon:{...base.weapon,dmg:base.weapon.dmg+b.attack,accuracyPPM:(base.weapon.accuracyPPM??0)+b.aimPPM,
      durationMs:Math.ceil(base.weapon.durationMs*(1000-b.quicknessPermille)/1000)}}:{}),
    ...(base.shield?{shield:{...base.shield,qualityPPM:base.shield.qualityPPM+b.blockPPM}}:{}),
  };
}
const pct=(ppm:number)=>`${Number((ppm/10000).toFixed(2))}%`;
const statLabel:Record<GearStat,string>={attack:'武器傷害',armor:'物理防禦',mdef:'魔法防禦',maxHP:'生命上限',maxMP:'魔力上限',aimPPM:'命中率',blockPPM:'格擋率',quicknessPermille:'普通攻擊耗時',spellPower:'術法威力'};
export function gearEffectLabels(roll:GearRoll|undefined):string[]{
  return (roll?.affixes??[]).map(a=>{
    const polarity=AFFS[a.id].stat==='quicknessPermille'?'-':'+';
    const stat=AFFS[a.id].stat;
    return `${statLabel[stat]} ${polarity}${stat==='aimPPM'||stat==='blockPPM'?pct(a.value):stat==='quicknessPermille'?pct(a.value*1000):a.value}`;
  });
}
const rareNames=['回穗','尋風','歲痕','霧梁','星度','沐露','深紋','晚籟','遠汐','觀曉','伏根','礫影'] as const;
export function gearName(base:EquipmentDefinition,roll?:GearRoll):string{
  if(!roll||roll.rarity==='STANDARD')return base.name;
  if(roll.rarity==='UNIQUE')return uniqueGear[roll.uniqueId!]!.name;
  if(roll.rarity==='RARE')return `${rareNames[Number.parseInt(roll.id.slice(-2),16)%rareNames.length]} · ${base.name}`;
  const prefix=roll.affixes.find(a=>AFFS[a.id].type==='prefix'),suffix=roll.affixes.find(a=>AFFS[a.id].type==='suffix');
  return [prefix?AFFS[prefix.id].name:null,base.name,suffix?AFFS[suffix.id].name:null].filter(Boolean).join(' · ');
}

/** Persisted equipment identity is checked independently of the changing holder/quantity/version. */
export function sameGearRoll(a:GearRoll|undefined,b:GearRoll|undefined):boolean {
  return a===b||!!a&&!!b&&a.version===b.version&&a.id===b.id&&a.itemLevel===b.itemLevel&&a.rarity===b.rarity&&a.uniqueId===b.uniqueId&&
    a.affixes.length===b.affixes.length&&a.affixes.every((v,i)=>v.id===b.affixes[i]?.id&&v.value===b.affixes[i]?.value);
}
export interface GearLedgerRow { readonly definition:string; readonly gearRoll?:GearRoll; readonly identified?:boolean }
/** One-time identity protection for proposed writes; restoration has a separately guarded checkpoint path. */
export function assertGearIdentityTransition(before:Readonly<Record<string,GearLedgerRow>>,after:Readonly<Record<string,GearLedgerRow>>):void {
  for(const [id,prior] of Object.entries(before)){
    const current=Object.hasOwn(after,id)?after[id]:undefined;
    if(!prior.gearRoll&&!current?.gearRoll)continue;
    if(!current||prior.definition!==current.definition||!sameGearRoll(prior.gearRoll,current.gearRoll)||prior.identified===true&&current.identified!==true)
      throw Error('GEAR_IDENTITY_CHANGED');
  }
}
