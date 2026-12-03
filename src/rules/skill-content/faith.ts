import {adjacent,blend,bolt,column,field,fx,heal,row,self,tier2,tier3,ward} from './shared';
import type {Tuning} from './shared';
const strike=(n:string,t:string,mp:number,p:number,c:number,cd:number,x:Tuning={})=>bolt('faith:attack',n,t,mp,p,c,cd,{element:'neutral',...x});
const restore=(n:string,t:string,mp:number,p:number,c:number,cd:number,x:Tuning={})=>heal('faith:healing',n,t,mp,p,c,cd,x);
const blessing=(n:string,t:string,mp:number,c:number,cd:number,x:Tuning={})=>blend('faith:support',n,t,mp,c,cd,{targetTeam:'ALLY',...x});
export const faithSkills={
  // Attack, eleven plus Dawn Ray.
  'pilgrim-ray':strike('朝行光矢','快速祈擊敵方前排，只有站在最靠前的敵人才在此術射程條件。',3,11,950,1600,{eligibility:'FRONT'}),
  'vigil-lantern':strike('誓燈擊','曙光向中後排聚焦，避開敵方前排厚甲。',5,16,1450,2900,{eligibility:'MID_BACK'}),
  'sanctuary-line':strike('聖痕縱線','聖光貫穿敵方同一縱列，分開欄位能避免一起受擊。',7,12,1800,3850,{...column}),
  'pasture-chorus':strike('晨禱橫歌','以祈擊掃同一橫排，前後分排較不會一起受擊。',7,13,1900,4050,{...row}),
  'mercy-strike':strike('憫擊術','低於半血的敵人適用，提高對其集中打擊而不擴散。',6,22,1650,3400,{eligibility:'LOW_HP'}),
  'resolve-sigil':strike('守誓破障','鎖定結界上方刻紋，先拆最多 16 點結界才造成傷害。',7,17,1600,4300,{...tier2,prior:'dawn-ray',eligibility:'WARD',shieldFracture:16}),
  'banish-murmur':strike('止禱祈擊','只對能施法的敵人，命中使其暫時輸出魔法較弱。',6,14,1450,4200,{...tier2,prior:'vigil-lantern',eligibility:'CASTER',onHit:fx('MAGIC_WEAKEN',190,5)}),
  'judgment-window':strike('審照裂紋','命中時魔防下滑，為後續施術打開短暫破口。',6,13,1350,4200,{onHit:fx('MDEF_DOWN',16,5)}),
  'star-chime':strike('清鐘共鳴','鐘聲同時命中目標和相鄰敵人，拖慢其後續恢復。',8,12,1800,5300,{...tier2,...adjacent,prior:'pilgrim-ray',onHit:fx('RECOVERY_DELAY',420,5)}),
  'final-vigil':strike('長宵斷咒','只追擊能施法的目標；命中消耗對手一部分 MP。',8,21,1800,5000,{...tier3,prior:'banish-murmur',eligibility:'CASTER',mpDrain:7}),
  'amberfall':strike('琥珀聖落','全區聖光攻擊，先磨耗敵方已有的薄結界。',13,14,2650,7400,{...tier3,...field,prior:'resolve-sigil',shieldFracture:5}),
  // Healing, nine plus Spring, River Mend, Bridging Light.
  'small-solace':restore('小慰禱','快速治療自身；滿生命不開口祈禱。',3,10,800,2000,{...self}),
  'row-hymn':restore('橫列療詠','照顧同橫排受傷隊員；不治療未受傷的成員。',7,10,1700,4500,{...row}),
  'seam-healing':restore('縫傷祈禱','照料同縱列內的傷者，適合同欄互保。',7,11,1750,4500,{...column}),
  'cleansing-well':restore('淨泉禮','治療一位隊員並除去已有的遲滯和物理虛弱。',6,13,1250,4800,{...tier2,prior:'spring',cleanse:['RECOVERY_DELAY','PHYSICAL_WEAKEN']}),
  'first-light':restore('初燈救急','只在隊友生命低於一半時施放，迅速撫平當前損傷；不能使倒地者復活。',8,25,1350,5150,{...tier2,prior:'spring',eligibility:'LOW_HP'}),
  'silver-plaster':restore('銀紋貼禮','對相鄰傷者同時補少量 HP，並短暫提高魔防。',9,11,1800,5550,{...tier2,...adjacent,prior:'seam-healing',effect:fx('MDEF_UP',10,4)}),
  'tender-shelter':restore('慈憫庇護','單體補血並在無罩時添一層結界；已存在的結界不重置。',8,15,1600,4900,{...tier2,prior:'row-hymn',wardAdd:9}),
  'litany-of-recovery':restore('復元長禱','全隊傷者小幅治療並清除物防削弱；不處置永久傷勢。',13,14,2400,7800,{...tier3,...field,prior:'cleansing-well',cleanse:['DEF_DOWN']}),
  'dewdrop-cup':restore('露杯盟禮','治療受傷隊員，並把少量祈力轉換為該隊員的 MP。',10,20,1900,6400,{...tier3,prior:'river-mend',mpRestore:4}),
  // Support, eleven plus Shelter Vow.
  'shielding-salute':blessing('守臂禮','祝福一名隊友的物理防禦，持續期間不反覆疊加。',4,950,4800,{effect:fx('DEF_UP',15,5)}),
  'bold-step-prayer':blessing('勇步禮','使一位隊友後續動作恢復較快，不推移已排定動作。',4,1000,5000,{effect:fx('HASTE',310,5)}),
  'blessed-vision':blessing('見證祝福','提高一位持械者的物理命中，仍只用原本那一次命中判定。',4,1150,4800,{eligibility:'WEAPON',effect:fx('AIM',145_000,5)}),
  'common-cleansing':blessing('共行淨禮','無需先受傷，解除單人既有魔防與物防弱化；沒有效果則不空施。',4,1000,3050,{cleanse:['DEF_DOWN','MDEF_DOWN']}),
  'rally-prayer':blessing('共誓同袍','同橫排且持武器的隊員暫增物理輸出。',7,1700,6000,{...tier2,...row,eligibility:'WEAPON',prior:'blessed-vision',effect:fx('STRIKE_POWER',180,5)}),
  'lit-vow':blessing('持燈誓','同縱列隊員短暫提高法術輸出，讓施法者可互相支援。',7,1640,6150,{...tier2,...column,prior:'shelter-vow',effect:fx('SPELL_POWER',190,5)}),
  'warded-pilgrimage':ward('faith:support','護行祝福','同相鄰格受傷隊友獲得結界和短暫魔防；不讓滿結界者刷新。',8,11,1900,6800,{...tier2,...adjacent,eligibility:'WOUNDED',prior:'shielding-salute',effect:fx('MDEF_UP',11,5)}),
  'offered-cup':blessing('奉杯禮','消耗自己的 MP，讓一位未滿的隊員回復少量 MP，不額外生成道具。',7,1200,3600,{mpRestore:6}),
  'bell-of-advance':blessing('前鋒鐘禱','只有前排受益，增加物防並消除物理虛弱。',8,1700,6450,{...tier2,...field,eligibility:'FRONT',prior:'rally-prayer',effect:fx('DEF_UP',17,6),cleanse:['PHYSICAL_WEAKEN']}),
  'silent-hymn':blessing('靜誓合禮','全隊只有原已受魔法削弱或恢復遲滯的隊友受益，解除這些效果。',9,1950,7400,{...tier3,...field,prior:'common-cleansing',cleanse:['MAGIC_WEAKEN','RECOVERY_DELAY']}),
  'vow-of-glass':blessing('明鏡大約','全隊低生命隊員獲得魔防及結界，既有結界保留不強制刷新。',13,2450,8500,{...tier3,...field,eligibility:'LOW_HP',prior:'warded-pilgrimage',effect:fx('MDEF_UP',21,6),wardAdd:10}),
} as const;
