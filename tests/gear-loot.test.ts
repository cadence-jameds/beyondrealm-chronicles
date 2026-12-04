import {describe,expect,it} from 'vitest';
import {canonicalBytes, entityId, hashTagged} from '../src/kernel/canonical';
import {equipment, equipmentSlots} from '../src/rules/catalog';
import {GEAR_BASES} from '../src/rules/gear-expansion';
import {assertGearIdentityTransition,assertGearRoll,canWearGear,effectiveEquipment,gearBonuses,gearEffectLabels,gearName,rollGear,rollGearDrop,uniqueGear,type GearLootInput,type GearRarity,type GearRoll} from '../src/rules/gear-loot';

const seed='b2'.repeat(32);
const input:GearLootInput={seed,saveId:'qa',sourceId:'book-mine-boss',ordinal:1,depth:4,regionBand:5,source:'guardian'};
const rarityCounts=()=>({STANDARD:0,MAGIC:0,RARE:0,UNIQUE:0});
describe('Battle loot gear authority',()=>{
  it('provides three tiers and 10 playable families through seven stable occupied slots',()=>{
    expect(equipmentSlots).toEqual(['HAND_MAIN','HAND_OFF','BODY','ACCESSORY','HEAD','HANDS','FEET']);
    const coverage=new Map<string,number[]>();
    for(const [id,base] of Object.entries(GEAR_BASES)){
      expect(equipment[id]).toBe(base.equipment);
      expect(base.equipment.weightGrams).toBeGreaterThan(0);
      expect(base.equipment.slots).toHaveLength(base.equipment.weapon&&base.family!=='sword'?2:1);
      if(base.rank===3)expect(base.stock).toBe(0);
      const ranks=coverage.get(base.family)??[];
      coverage.set(base.family,[...ranks,base.rank]);
    }
    expect(coverage.size).toBe(10);
    for(const ranks of coverage.values())expect(ranks.sort()).toEqual([1,2,3]);
    expect(equipment['reed-edge']!.weapon?.durationMs).toBeLessThan(equipment['sunken-sabre']!.weapon!.durationMs);
    expect(equipment['reed-edge']!.weapon?.dmg).toBeLessThan(equipment['sunken-sabre']!.weapon!.dmg);
    expect(equipment['rune-targe']!.shield?.blocksMagic).toBe(true);
    expect(equipment['quarry-coat']!.armor).toBeGreaterThan(equipment['mooncloth-coat']!.armor!);
    expect(equipment['quarry-coat']!.mdef).toBeLessThan(equipment['mooncloth-coat']!.mdef!);
  });
  it('selects and pins one item at drop with stable region and source-local seed',()=>{
    const first=rollGearDrop(input);
    expect(first).toBeTruthy();
    expect(first!.roll.id).toBe(entityId(input.saveId,'gear-roll',[input.sourceId,input.ordinal]));
    expect(first!.roll.itemLevel).toBe(49);
    expect(canonicalBytes(JSON.parse(JSON.stringify(first)))).toEqual(canonicalBytes(first));
    for(let i=0;i<30;i++)rollGear({...input,ordinal:i+9,sourceId:'different-side-quest'});
    expect(canonicalBytes(rollGearDrop({...input}))).toEqual(canonicalBytes(first));
    expect(rollGear({...input,ordinal:2}).roll.id).not.toBe(first!.roll.id);
    expect(rollGear({...input,saveId:'another-save'}).roll.id).not.toBe(first!.roll.id);
    expect(()=>rollGear({...input,regionBand:0})).toThrow('INVALID_GEAR_ORIGIN');
    expect(()=>rollGear({...input,depth:5})).toThrow('INVALID_GEAR_ORIGIN');
  });
  it('keeps rarity ranges, pools, affix exclusion, and unique recipes valid across realistic outcomes',()=>{
    const counts=rarityCounts();
    const dropped=new Set<string>();
    const uniqueIds=new Set<string>();
    for(const band of [1,2,3,4,5]){
      for(let ordinal=1;ordinal<=400;ordinal++){
        const result=rollGear({...input,regionBand:band,depth:1+ordinal%4,ordinal});
        assertGearRoll(result.definition,equipment[result.definition]!,result.roll);
        counts[result.roll.rarity]++;
        dropped.add(result.definition);
        if(result.roll.uniqueId)uniqueIds.add(result.roll.uniqueId);
        expect(result.roll.affixes.map(v=>v.id)).toEqual([...result.roll.affixes].map(v=>v.id).sort());
        expect(new Set(result.roll.affixes.map(v=>v.id)).size).toBe(result.roll.affixes.length);
      }
    }
    expect(dropped.size).toBe(30);
    expect(counts.STANDARD).toBeGreaterThan(150);
    expect(counts.MAGIC).toBeGreaterThan(150);
    expect(counts.RARE).toBeGreaterThan(150);
    expect(counts.UNIQUE).toBeGreaterThan(4);
    expect(uniqueIds.size).toBeGreaterThan(3);
  });
  it('places equipment drops above ordinary enemies at special sources',()=>{
    const drops:Record<'guardian'|'encounter'|'explore',{items:number;rarity:Record<GearRarity,number>}>={
      guardian:{items:0,rarity:rarityCounts()},encounter:{items:0,rarity:rarityCounts()},explore:{items:0,rarity:rarityCounts()},
    };
    for(let ordinal=1;ordinal<=180;ordinal++)for(const source of ['guardian','encounter','explore'] as const){
      const item=rollGearDrop({...input,ordinal,source});
      if(item){drops[source].items++;drops[source].rarity[item.roll.rarity]++;}
    }
    expect(drops.guardian.items).toBe(180);
    expect(drops.explore.items).toBeGreaterThan(drops.encounter.items);
    expect(drops.guardian.rarity.RARE).toBeGreaterThan(drops.encounter.rarity.RARE);
    expect(drops.encounter.items).toBeLessThan(60);
  });
  it('rejects mixed/duplicate/out-of-range affixes and altered named unique recipes',()=>{
    const id=entityId('qa','gear-roll',['arg',1]);
    const regular:GearRoll={version:'br-gear-v1',id,itemLevel:10,rarity:'MAGIC',affixes:[{id:'keen',value:3}]};
    expect(()=>assertGearRoll('reed-edge',equipment['reed-edge']!,regular)).not.toThrow();
    expect(()=>assertGearRoll('reed-edge',equipment['reed-edge']!,{...regular,affixes:[{id:'keen',value:999}]})).toThrow('INVALID_GEAR_AFFIX_RANGE');
    expect(()=>assertGearRoll('reed-edge',equipment['reed-edge']!,{...regular,affixes:[{id:'of-hollow',value:2},{id:'sigil',value:2}]})).toThrow('DUPLICATE_GEAR_AFFIX_GROUP');
    expect(()=>assertGearRoll('reed-edge',equipment['reed-edge']!,{...regular,affixes:[{id:'sturdy',value:2}]})).toThrow('INVALID_GEAR_AFFIX');
    const rare=uniqueGear['footsteps-at-dawn']!, named:GearRoll={version:'br-gear-v1',id,itemLevel:8,rarity:'UNIQUE',affixes:[...rare.affixes].sort((a,b)=>a.id.localeCompare(b.id)),uniqueId:'footsteps-at-dawn'};
    expect(()=>assertGearRoll(rare.base,equipment[rare.base]!,named)).not.toThrow();
    expect(()=>assertGearRoll(rare.base,equipment[rare.base]!,{...named,affixes:named.affixes.map(a=>({...a,value:a.value+1}))})).toThrow('INVALID_UNIQUE_GEAR');
    expect(()=>assertGearRoll('star-glass',equipment['star-glass']!,regular)).toThrow('INVALID_GEAR_ROLL');
    expect(()=>assertGearRoll('reed-edge',equipment['reed-edge']!,{...regular,oldOffset:1})).toThrow('INVALID_GEAR_ROLL');
  });
  it('permits only one-way identification and never remodels previously durable gear',()=>{
    const dropped=rollGear(input);
    const before={one:{definition:dropped.definition,gearRoll:dropped.roll}};
    const after={one:{...before.one,identified:true}};
    expect(()=>assertGearIdentityTransition(before,after)).not.toThrow();
    expect(()=>assertGearIdentityTransition(after,before)).toThrow('GEAR_IDENTITY_CHANGED');
    expect(()=>assertGearIdentityTransition(before,{one:{...after.one,gearRoll:rollGear({...input,ordinal:2}).roll}})).toThrow('GEAR_IDENTITY_CHANGED');
    expect(()=>assertGearIdentityTransition({one:{definition:dropped.definition}},after)).toThrow('GEAR_IDENTITY_CHANGED');
    expect(()=>assertGearIdentityTransition(before,{})).toThrow('GEAR_IDENTITY_CHANGED');
  });
  it('identifies special loot without a reroll or an unintended unwearable standard piece',()=>{
    const item={version:'br-gear-v1',id:entityId('qa','gear-roll',['a',1]),itemLevel:10,rarity:'MAGIC',affixes:[{id:'of-flow',value:40}]} as const;
    const before=hashTagged('GEAR-IDENTIFICATION-QA',item);
    expect(canWearGear(item,undefined)).toBe(false);
    expect(canWearGear(item,false)).toBe(false);
    expect(canWearGear(item,true)).toBe(true);
    expect(canWearGear(undefined,false)).toBe(true);
    expect(canWearGear({...item,rarity:'STANDARD',affixes:[]},undefined)).toBe(true);
    expect(gearName(equipment['reed-edge']!,item)).toContain('流步');
    expect(gearEffectLabels(item)).toEqual(['普通攻擊耗時 -4%']);
    expect(effectiveEquipment(equipment['reed-edge']!,item).weapon!.durationMs).toBe(1402);
    expect(gearBonuses(item).quicknessPermille).toBe(40);
    expect(hashTagged('GEAR-IDENTIFICATION-QA',item)).toBe(before);
  });
});
