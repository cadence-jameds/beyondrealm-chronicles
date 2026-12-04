import {GEAR_BASES} from '../rules/gear-expansion';
import {knowledgeBooks} from './skill-access';
import {skills} from '../rules/catalog';
import {equipment} from '../rules/catalog';
import type {TownId,RegionId} from './world';
export const VERSION='0.5.2-prototype';
export const CONTENT='prototype-content-v1';
export const SAVE_ID='slot-01';
export const HERO='hero';
export const TOWN='苔橋鎮';
export const NPCS={
 'npc.captain':{name:'諾爾',service:'recruit'}, 'npc.merchant':{name:'艾索',service:'shop'},
 'npc.healer':{name:'梅雅',service:'heal'}, 'npc.mentor':{name:'諾瓦',service:'learn'},
 'npc.clerk':{name:'菲伊',service:'quests'},
} as const;
type Recruit={id:string;name:string;line:string;gear:string;cost:number;hp:number;town?:TownId;learned?:readonly string[]};
export const RECRUITS:readonly Recruit[]=[
 {id:'recruit.ren',name:'雷恩',line:'沿舊礦道護送過商隊。',gear:'rust-sword',cost:45,hp:86},
 {id:'recruit.mira',name:'米拉',line:'熟悉林中小徑與遠射。',gear:'shortbow',cost:52,hp:73},
 {id:'recruit.eden',name:'伊登',line:'研究礦坑裡的回音與魔法。',gear:'ash-spear',cost:50,hp:76},
 {id:'recruit.linn',name:'琳',line:'懂得包紮與簡易野外急救。',gear:'rust-sword',cost:48,hp:78},
 {id:'recruit.ash',name:'阿梣',line:'巡過垂影林線，懂得在短兵交接前用槍護住隊友。',gear:'ash-spear',cost:54,hp:84,town:'willow-village'},
 {id:'recruit.iris',name:'鳶尾',line:'追蹤足跡的弓手，熟悉晨霧和林地。',gear:'shortbow',cost:58,hp:74,town:'willow-village'},
 {id:'recruit.rowan',name:'花楸',line:'守過林中的休養亭，懂得治癒的儀式。',gear:'rust-sword',cost:63,hp:79,town:'willow-village',learned:['spring']},
 {id:'recruit.reed',name:'小葦',line:'採樹脂時總走最陡的小徑，擅於承受冷風。',gear:'linen-coat',cost:44,hp:92,town:'willow-village'},
 {id:'recruit.amber',name:'珀光',line:'在渡鎮輪值夜班，以盾護送客船乘員。',gear:'wood-shield',cost:63,hp:92,town:'ferrytown'},
 {id:'recruit.sorin',name:'索林',line:'沿河測繪潮位，擅辨遠方動靜。',gear:'shortbow',cost:67,hp:77,town:'ferrytown'},
 {id:'recruit.tess',name:'苔絲',line:'跟隨銅匠巡過遺跡，已掌握一門火法。',gear:'rust-sword',cost:72,hp:82,town:'ferrytown',learned:['ember']},
 {id:'recruit.bryn',name:'布霖',line:'翻過冷光山鞍的山徑嚮導，擅用長槍。',gear:'ash-spear',cost:67,hp:91,town:'ferrytown'},
 {id:'recruit.sela',name:'薩菈',line:'照看果園三季，會處理割傷，也熟悉舊磨坊的路。',gear:'plain-sword',cost:50,hp:79,town:'ambermill',learned:['spring']},
 {id:'recruit.ald',name:'奧德',line:'跟著採石隊開路，擅長在窄道舉盾。',gear:'wood-shield',cost:58,hp:91,town:'ambermill'},
 {id:'recruit.neri',name:'奈莉',line:'曾沿濕地木樁測水深，習慣從後排射擊。',gear:'river-bow',cost:76,hp:79,town:'cloudwatch'},
 {id:'recruit.ves',name:'維絲',line:'用舊星盤讀季節，也會以岩脊結界守住同伴。',gear:'padded-vest',cost:79,hp:82,town:'cloudwatch',learned:['shell','stone-aegis']},
];
type Goods={name:string;grams:number;price:number;stock:number;kind:'gear'|'supply'|'material'|'quest'|'book';art:string};
export const ITEMS:ReadOnlyItems={
 'rust-sword':{name:equipment['rust-sword']!.name,grams:equipment['rust-sword']!.weightGrams,price:28,stock:4,kind:'gear',art:'sword'},
 'ash-spear':{name:equipment['ash-spear']!.name,grams:equipment['ash-spear']!.weightGrams,price:42,stock:4,kind:'gear',art:'ash-spear'},
 'shortbow':{name:equipment['shortbow']!.name,grams:equipment['shortbow']!.weightGrams,price:36,stock:4,kind:'gear',art:'bow'},
 'broadblade':{name:equipment['broadblade']!.name,grams:equipment['broadblade']!.weightGrams,price:57,stock:2,kind:'gear',art:'broadblade'},
 'wood-shield':{name:equipment['wood-shield']!.name,grams:equipment['wood-shield']!.weightGrams,price:25,stock:4,kind:'gear',art:'shield'},
 'linen-coat':{name:equipment['linen-coat']!.name,grams:equipment['linen-coat']!.weightGrams,price:29,stock:4,kind:'gear',art:'armor'},
 'plain-sword':{name:equipment['plain-sword']!.name,grams:equipment['plain-sword']!.weightGrams,price:12,stock:6,kind:'gear',art:'plain-sword'},
 'wood-spear':{name:equipment['wood-spear']!.name,grams:equipment['wood-spear']!.weightGrams,price:15,stock:5,kind:'gear',art:'wood-spear'},
 'practice-bow':{name:equipment['practice-bow']!.name,grams:equipment['practice-bow']!.weightGrams,price:14,stock:5,kind:'gear',art:'practice-bow'},
 'wicker-shield':{name:equipment['wicker-shield']!.name,grams:equipment['wicker-shield']!.weightGrams,price:10,stock:6,kind:'gear',art:'wicker-shield'},
 'padded-vest':{name:equipment['padded-vest']!.name,grams:equipment['padded-vest']!.weightGrams,price:11,stock:6,kind:'gear',art:'padded-vest'},
 'thread-charm':{name:equipment['thread-charm']!.name,grams:equipment['thread-charm']!.weightGrams,price:13,stock:5,kind:'gear',art:'thread-charm'},
 'tempered-sword':{name:equipment['tempered-sword']!.name,grams:equipment['tempered-sword']!.weightGrams,price:78,stock:2,kind:'gear',art:'tempered-sword'},
 'iron-lance':{name:equipment['iron-lance']!.name,grams:equipment['iron-lance']!.weightGrams,price:93,stock:2,kind:'gear',art:'iron-lance'},
 'wind-bow':{name:equipment['wind-bow']!.name,grams:equipment['wind-bow']!.weightGrams,price:91,stock:2,kind:'gear',art:'wind-bow'},
 'iron-shield':{name:equipment['iron-shield']!.name,grams:equipment['iron-shield']!.weightGrams,price:83,stock:2,kind:'gear',art:'iron-shield'},
 'layered-coat':{name:equipment['layered-coat']!.name,grams:equipment['layered-coat']!.weightGrams,price:89,stock:2,kind:'gear',art:'layered-coat'},
 'amber-amulet':{name:equipment['amber-amulet']!.name,grams:equipment['amber-amulet']!.weightGrams,price:85,stock:2,kind:'gear',art:'amber-amulet'},
 ration:{name:'乾糧',grams:250,price:4,stock:0,kind:'supply',art:'ration'},
 potion:{name:'回復藥水',grams:180,price:9,stock:0,kind:'supply',art:'potion'},
 bandage:{name:'繃帶',grams:90,price:6,stock:0,kind:'supply',art:'bandage'},
 toolkit:{name:'礦務工具',grams:550,price:16,stock:0,kind:'supply',art:'toolkit'},
 'copper-ore':{name:'銅礦石',grams:420,price:13,stock:0,kind:'material',art:'copper-ore'},
 'mine-tag':{name:'礦工名牌',grams:100,price:0,stock:0,kind:'quest',art:'mine-tag'},
 'thorn-spear':{name:equipment['thorn-spear']!.name,grams:equipment['thorn-spear']!.weightGrams,price:46,stock:3,kind:'gear',art:'thorn-spear'},
 'river-bow':{name:equipment['river-bow']!.name,grams:equipment['river-bow']!.weightGrams,price:55,stock:3,kind:'gear',art:'river-bow'},
 'bronze-shield':{name:equipment['bronze-shield']!.name,grams:equipment['bronze-shield']!.weightGrams,price:52,stock:3,kind:'gear',art:'bronze-shield'},
 'frost-coat':{name:equipment['frost-coat']!.name,grams:equipment['frost-coat']!.weightGrams,price:49,stock:3,kind:'gear',art:'frost-coat'},
 'warden-charm':{name:equipment['warden-charm']!.name,grams:equipment['warden-charm']!.weightGrams,price:64,stock:2,kind:'gear',art:'warden-charm'},
 'meadow-herb':{name:'曬穗藥草',grams:120,price:10,stock:0,kind:'material',art:'meadow-herb'},
 'willow-resin':{name:'垂柳樹脂',grams:180,price:14,stock:0,kind:'material',art:'willow-resin'},
 'ruins-sigil':{name:'銅鐘印記',grams:240,price:17,stock:0,kind:'material',art:'ruins-sigil'},
 'river-pearl':{name:'河心珠',grams:85,price:20,stock:0,kind:'material',art:'river-pearl'},
 'ridge-crystal':{name:'冷光晶石',grams:265,price:23,stock:0,kind:'material',art:'ridge-crystal'},
 'amber-apple':{name:'琥珀蘋果',grams:140,price:10,stock:0,kind:'material',art:'amber-apple'},
 'echo-slate':{name:'回音板岩',grams:320,price:15,stock:0,kind:'material',art:'echo-slate'},
 'moon-reed':{name:'月光蘆葦',grams:105,price:19,stock:0,kind:'material',art:'moon-reed'},
 'star-fragment':{name:'墜星碎片',grams:155,price:27,stock:0,kind:'material',art:'star-fragment'},
 chitin:{name:'甲蟲硬殼',grams:280,price:12,stock:0,kind:'material',art:'chitin'},
 ...Object.fromEntries(Object.entries(GEAR_BASES).map(([id,b])=>[id,{name:b.equipment.name,grams:b.equipment.weightGrams,price:b.price,stock:b.stock,kind:'gear',art:id} satisfies Goods])),
 ...Object.fromEntries(knowledgeBooks.map(b=>[b.itemId,{name:`《${skills[b.skillId]!.name}》技能書`,grams:180,price:24,stock:0,kind:'book',art:b.art} satisfies Goods])),
};
type ReadOnlyItems=Readonly<Record<string,Goods|undefined>>;
export type QuestDef={id:string;name:string;brief:string;policy:'HISTORICAL_FACT'|'AFTER_ACCEPT'|'TURN_IN_REQUIRED';key:string;qty:number;reward:number;town?:TownId;region?:RegionId;};
export const QUESTS:readonly QuestDef[]=[
 {id:'outer-survey',name:'路過的人，要做記號',brief:'調查外圍礦道。之前已完成的外圍調查也算。',policy:'HISTORICAL_FACT',key:'mine.n02:SURVEYED',qty:1,reward:22},
 {id:'patrol',name:'清理礦坑通道',brief:'接取後，在礦坑內勝出一場普通遭遇。',policy:'AFTER_ACCEPT',key:'ordinary-victory',qty:1,reward:26},
 {id:'ore',name:'敲一塊銅回來',brief:'回城後，將兩份銅礦交給書記官。',policy:'TURN_IN_REQUIRED',key:'copper-ore',qty:2,reward:35},
 {id:'lift',name:'讓升降梯重新運轉',brief:'修好舊升降梯，開出雙向捷徑。事後接取也可驗證。',policy:'HISTORICAL_FACT',key:'ElevatorRepaired',qty:1,reward:45},
 {id:'queen',name:'深處的敲擊聲',brief:'證明礦巢巨甲蟲已首次擊敗。',policy:'HISTORICAL_FACT',key:'BossFirstDefeated',qty:1,reward:70},
 ...([
  {r:'meadow',t:'mossbridge',place:'曬穗原野',resource:'meadow-herb',item:'曬穗藥草',first:'上游磨坊之路',patrol:'護住曬場',boss:'田籬的守衛',qty:2},
  {r:'willow',t:'willow-village',place:'垂影森林',resource:'willow-resin',item:'垂柳樹脂',first:'林間第一聲鈴',patrol:'把藥徑打通',boss:'公鹿的誓約',qty:2},
  {r:'ruins',t:'willow-village',place:'古鐘遺跡',resource:'ruins-sigil',item:'銅鐘印記',first:'找到碎鐘',patrol:'鏽聲之源',boss:'讓守鐘人安息',qty:3},
  {r:'ferry',t:'ferrytown',place:'灰蘆河灣',resource:'river-pearl',item:'河心珠',first:'順著潮汐記號',patrol:'保住纜繩',boss:'退水的重甲',qty:3},
  {r:'ridge',t:'ferrytown',place:'冷光山脊',resource:'ridge-crystal',item:'冷光晶石',first:'出雲的棧道',patrol:'風口巡邏',boss:'冰翼之下',qty:4},
  {r:'orchard',t:'ambermill',place:'金蘋果園',resource:'amber-apple',item:'琥珀蘋果',first:'磨坊以北的果樹',patrol:'給採果人清條路',boss:'老樹的接枝',qty:2},
  {r:'quarry',t:'ambermill',place:'回音採石場',resource:'echo-slate',item:'回音板岩',first:'沿著鑿痕找路',patrol:'再聽一聲回音',boss:'石場的裂響',qty:3},
  {r:'marsh',t:'cloudwatch',place:'月鏡濕地',resource:'moon-reed',item:'月光蘆葦',first:'畫下月鏡的淺水道',patrol:'護住兩支標樁',boss:'龜背上的月紋',qty:3},
  {r:'observatory',t:'cloudwatch',place:'失落星臺',resource:'star-fragment',item:'墜星碎片',first:'抄錄第一圈星圖',patrol:'星臺廊道巡查',boss:'讓星盤再轉一圈',qty:4},
 ] as const).flatMap((a,index):QuestDef[]=>{const i=([0,1,2,3,4,1,2,4,5] as const)[index]!;return [
  {id:a.r+'-scout',town:a.t,region:a.r,name:a.first,brief:'完成 '+a.place+' 至少一處勘查並返抵城鎮，提供可信的路線紀錄。',policy:'HISTORICAL_FACT',key:'world-survey:'+a.r,qty:1,reward:20+i*5},
  {id:a.r+'-patrol',town:a.t,region:a.r,name:a.patrol,brief:'接取後，在 '+a.place+' 勝出兩場普通遭遇。接取前的戰報不計。',policy:'AFTER_ACCEPT',key:'ordinary-victory:'+a.r,qty:2,reward:26+i*6},
  {id:a.r+'-material',town:a.t,region:a.r,name:a.r==='meadow'?'帶給藥師的第一束草':a.item+'的取樣',brief:'帶回 '+a.qty+' 份'+a.item+'，在本地城庫交付，交付時扣除實物。',policy:'TURN_IN_REQUIRED',key:a.resource,qty:a.qty,reward:27+i*8},
  {id:a.r+'-guardian',town:a.t,region:a.r,name:a.boss,brief:'證明曾在 '+a.place+' 成功擊敗其首領。已完成的首勝仍有效。',policy:'HISTORICAL_FACT',key:a.r+':GuardianDefeated',qty:1,reward:50+i*8},
 ];}),
];
export const MONSTERS:Readonly<Record<string,{name:string;hp:number;mp:number;exp:number}|undefined>>={rat:{name:'洞穴鼠群',hp:15,mp:0,exp:21},beetle:{name:'岩背甲蟲',hp:34,mp:0,exp:38},bat:{name:'暗穴蝙蝠',hp:21,mp:0,exp:28},queen:{name:'礦巢巨甲蟲',hp:154,mp:0,exp:162},
 'field-hare':{name:'曬場赤兔',hp:13,mp:0,exp:17},'thistle-slime':{name:'薊葉軟泥',hp:22,mp:14,exp:22},'crow-scout':{name:'黑羽巡影',hp:17,mp:0,exp:24},'hedge-guardian':{name:'田籬守衛',hp:79,mp:45,exp:85},
 'grove-fox':{name:'林間狐影',hp:24,mp:0,exp:25},'sap-sprite':{name:'樹液精靈',hp:23,mp:24,exp:30},'silk-moth':{name:'薄絲夜蛾',hp:28,mp:22,exp:34},'briar-stag':{name:'棘角公鹿',hp:113,mp:44,exp:116},
 'stone-sentry':{name:'斷碑守衛',hp:43,mp:0,exp:40},'dust-wisp':{name:'積塵靈火',hp:29,mp:28,exp:41},'bronze-hound':{name:'銅足獵犬',hp:40,mp:0,exp:47},'bell-warden':{name:'古鐘守望者',hp:132,mp:55,exp:146},
 'river-crab':{name:'灰蘆縱蟹',hp:36,mp:0,exp:42},'reed-serpent':{name:'蘆根水蛇',hp:33,mp:12,exp:44},'fog-lantern':{name:'霧燈妖',hp:32,mp:33,exp:48},floodback:{name:'潮背巨獸',hp:153,mp:55,exp:168},
 'peak-hawk':{name:'山脊風鷹',hp:46,mp:0,exp:51},'ice-sprite':{name:'冰稜精靈',hp:39,mp:34,exp:56},'shale-goat':{name:'頁岩羚',hp:61,mp:0,exp:59},'rime-drake':{name:'霜翼龍獸',hp:179,mp:68,exp:201},
 'orchard-bee':{name:'金翅蜂',hp:18,mp:0,exp:23},'windfall-mimic':{name:'落果擬身怪',hp:24,mp:6,exp:27},'hedge-jay':{name:'籬間松鴉',hp:19,mp:0,exp:26},graftkeeper:{name:'接枝守護者',hp:74,mp:15,exp:95},
 'slate-crab':{name:'板岩蟹',hp:37,mp:0,exp:36},'echo-bat':{name:'回聲蝠',hp:28,mp:8,exp:34},'scree-crawler':{name:'碎岩伏行獸',hp:32,mp:0,exp:36},'quarry-colossus':{name:'裂岩巨像',hp:117,mp:8,exp:130},
 'mirror-frog':{name:'鏡沼蛙',hp:45,mp:12,exp:46},'bog-wisp':{name:'沼霧靈火',hp:39,mp:10,exp:49},'reed-weaver':{name:'蘆梭蟲',hp:46,mp:12,exp:51},moonback:{name:'月紋巨龜',hp:165,mp:24,exp:184},
 'star-moth':{name:'星粉蛾',hp:50,mp:12,exp:56},'lens-sentry':{name:'鏡環守衛',hp:63,mp:12,exp:60},'dusk-wisp':{name:'暮光浮靈',hp:53,mp:15,exp:58},'orrery-keeper':{name:'星軌守衛',hp:199,mp:32,exp:230},
};
