import {adjacent,blend,bolt,column,field,fx,row,self,tier2,tier3,ward} from './shared';
import type {Tuning} from './shared';
const earth=(n:string,t:string,mp:number,p:number,c:number,cd:number,x:Tuning={})=>bolt('magic:earth',n,t,mp,p,c,cd,{element:'earth',...x});
const water=(n:string,t:string,mp:number,p:number,c:number,cd:number,x:Tuning={})=>bolt('magic:water',n,t,mp,p,c,cd,{element:'water',...x});
const fire=(n:string,t:string,mp:number,p:number,c:number,cd:number,x:Tuning={})=>bolt('magic:fire',n,t,mp,p,c,cd,{element:'fire',...x});
const wind=(n:string,t:string,mp:number,p:number,c:number,cd:number,x:Tuning={})=>bolt('magic:wind',n,t,mp,p,c,cd,{element:'wind',...x});
export const elementalSkills={
  // Earth: ten, plus Stone Sweep and Granite Drill.
  'gravel-dart':earth('飛石術','快速轟擊一位前排，適合趕在長詠唱前出手。',2,9,750,1000,{eligibility:'FRONT'}),
  'ground-ridge':earth('隆脊術','以一道石脊貫穿目標所在縱列。',5,12,1700,2900,{...column}),
  'mud-anchor':earth('陷足泥釘','擊中後暫時拖慢目標後續行動的恢復。',5,12,1400,4200,{onHit:fx('RECOVERY_DELAY',650,6)}),
  'ore-crack':earth('裂礦術','只命中有天然物防的敵人，並暫時削弱物防。',6,15,1750,4500,{...tier2,prior:'gravel-dart',eligibility:'NATURAL_ARMOR',onHit:fx('DEF_DOWN',18,6)}),
  'earth-mantle':ward('magic:earth','地衣護殼','以岩衣保護自己，新增 16 點結界，並短暫提高物防。',6,16,1550,6500,{...self,effect:fx('DEF_UP',10,5)}),
  'clay-rampart':ward('magic:earth','土壘橫障','給同橫排內沒有結界的隊員各一層土壘。',9,12,2300,6900,{...tier2,prior:'earth-mantle',...row}),
  'quartz-dampen':earth('鎮晶術','只瞄準能施法的敵人；晶砂暫時削低其魔法攻擊。',6,15,1900,4500,{eligibility:'CASTER',onHit:fx('MAGIC_WEAKEN',150,5)}),
  'buried-keel':earth('埋脊術','地脈在中後排翻起，前排不受這次同排攻擊。',8,14,2050,4750,{...tier2,...row,eligibility:'MID_BACK'}),
  'quarry-seal':earth('封巖落石','優先適用於有結界的敵人，擊碎最多 16 點結界再結算。',8,19,2400,5000,{...tier3,prior:'ore-crack',eligibility:'WARD',shieldFracture:16}),
  'faultline':earth('地脈崩線','岩脈全區震動，並短暫拖延所有命中目標後續恢復。',12,13,2950,7100,{...tier3,prior:'ground-ridge',...field,onHit:fx('RECOVERY_DELAY',440,4)}),
  // Water: ten, plus Creek Jet. No new independent ice domain.
  'brook-spiral':water('溪環術','水渦拍擊目標與相鄰敵人。',5,11,1700,2950,{...adjacent}),
  'water-thread':water('貫流術','細流鑿穿同一縱列，讓前後站位分散比並排有利。',6,11,1650,3000,{...column}),
  'drenching-wave':water('浸衣潮','同橫排水浪削弱命中者後續物理攻擊。',7,11,1900,4500,{...tier2,prior:'brook-spiral',...row,onHit:fx('PHYSICAL_WEAKEN',170,5)}),
  'rain-wash':blend('magic:water','清雨洗禮','洗掉一位隊友的物理虛弱或物防削弱，沒有可洗狀態不施放。',4,1100,2900,{targetTeam:'ALLY',cleanse:['PHYSICAL_WEAKEN','DEF_DOWN']}),
  'low-tide':water('退潮術','遇到結界才出手，先卸除最多 9 點結界。',5,14,1350,3200,{eligibility:'WARD',shieldFracture:9}),
  'sleet-veil':ward('magic:water','水紗術','包覆一位隊友，結界與短暫降低物理受命中機率並存。',5,10,1300,5100,{effect:fx('VEIL',100_000,4)}),
  'stillwater-tap':water('靜水索','只對能施法的敵人，命中會耗掉其最多 5 MP。',6,16,1600,4400,{...tier2,prior:'creek-jet',eligibility:'CASTER',mpDrain:5}),
  'frostwater-lock':water('凝水縛','沿縱列短暫降低後續恢復速度；仍屬水域術式。',8,13,2100,5200,{...tier2,prior:'water-thread',...column,onHit:fx('RECOVERY_DELAY',450,5)}),
  'water-cutline':water('斷流刃','專打低於一半生命的敵人；對傷者集中輸出。',7,23,1700,3900,{...tier3,prior:'low-tide',eligibility:'LOW_HP'}),
  'deluge-prism':water('水鏡泄洪','全區水流撼擊；對既有結界額外削掉最多 5 點。',13,14,2800,7200,{...tier3,prior:'drenching-wave',...field,shieldFracture:5}),
  // Fire: nine, plus Ember and Cinder Fan.
  'torch-jab':fire('火把尖刺','短詠迅捷但只打前排。',2,10,800,1300,{eligibility:'FRONT'}),
  'copper-furnace':fire('銅釜焰','對高生命、至少還有八成 HP 的敵人特別灼痛。',6,17,1750,2900,{damageBonus:{when:'HIGH_HP',permille:300}}),
  'ash-scorch':fire('灰灼術','灰燼降低目標魔防，適合作為後續施法的開場。',5,12,1250,3500,{onHit:fx('MDEF_DOWN',16,6)}),
  'plume-line':fire('焰鞭術','沿敵人所在縱列甩出火鞭。',6,12,1500,3000,{...column}),
  'roast-leeward':fire('逆風燎原','只能打中後排的同橫列，不需越過前排進行物理碰撞。',7,15,2050,5000,{...tier2,prior:'plume-line',...row,eligibility:'MID_BACK'}),
  'hearth-warmth':blend('magic:fire','爐心暖身','烘去一位隊友的恢復遲滯，並短暫縮短之後的動作恢復。',4,1100,5100,{targetTeam:'ALLY',effect:fx('HASTE',260,4),cleanse:['RECOVERY_DELAY']}),
  'slag-burst':fire('爆渣術','攻擊有天然甲殼的敵人，熔渣同時使其甲殼軟化。',8,16,1950,4850,{...tier2,prior:'ash-scorch',eligibility:'NATURAL_ARMOR',onHit:fx('ARMOR_SOFTEN',18,5)}),
  'burned-sigil':fire('燼紋斷障','對帶結界的敵人撕開最多 14 點結界再造成火傷。',7,20,1850,4100,{...tier3,prior:'slag-burst',eligibility:'WARD',shieldFracture:14}),
  'fireline-storm':fire('赤潮掠壇','全區焰浪消磨少量結界，並短暫削弱命中者魔防。',13,12,2850,7100,{...tier3,prior:'roast-leeward',...field,shieldFracture:4,onHit:fx('MDEF_DOWN',10,5)}),
  // Wind: nine, plus Gale Cut and Wind Lance.
  'quick-breeze':wind('疾風針','快速打中後排一名敵人，適合對付位置較深的術者。',3,10,750,1600,{eligibility:'MID_BACK'}),
  'wind-rake':wind('斜風掃','氣旋以命中者為中心掠過相鄰格。',5,12,1300,2750,{...adjacent}),
  'crosswind':wind('橫風術','強風掃同橫排，分列未必能躲開，分排可以。',6,12,1600,3350,{...row}),
  'tailwind':blend('magic:wind','順風術','令一名隊員後續動作的恢復縮短，不推移既有排程時間。',4,1000,5100,{effect:fx('HASTE',320,5)}),
  'blind-gust':wind('飛沙風障','以氣流揚塵，命中者後續物理輸出降低。',5,12,1350,4000,{onHit:fx('PHYSICAL_WEAKEN',200,5)}),
  'headwind-shear':wind('逆風切離','只瞄準仍可施法的敵人，並延後其下一次活動恢復。',7,15,1700,3900,{...tier2,prior:'quick-breeze',eligibility:'CASTER',onHit:fx('RECOVERY_DELAY',850,5)}),
  'deflection-breeze':blend('magic:wind','側風屏障','給同橫排隊友短暫幻掩，讓物理攻擊較難命中。',7,1550,6500,{...tier2,prior:'tailwind',...row,effect:fx('VEIL',90_000,4)}),
  'sky-cleaver':wind('天割風刃','切割低於一半生命的敵人，集中力量而不波及四鄰。',8,24,1850,4000,{...tier3,prior:'headwind-shear',eligibility:'LOW_HP'}),
  'windbell-vortex':wind('風鈴渦暴','全區風場打亂物理攻勢，輸出與控制不再只屬單一欄。',12,13,2550,7000,{...tier3,prior:'crosswind',...field,onHit:fx('PHYSICAL_WEAKEN',120,4)}),
} as const;
