import {equipment} from '../rules/catalog';
export const VERSION='0.1.0-prototype';
export const CONTENT='prototype-content-v1';
export const SAVE_ID='slot-01';
export const HERO='hero';
export const TOWN='苔橋鎮';
export const NPCS={
 'npc.captain':{name:'諾爾',service:'recruit'}, 'npc.merchant':{name:'艾索',service:'shop'},
 'npc.healer':{name:'梅雅',service:'heal'}, 'npc.mentor':{name:'諾瓦',service:'learn'},
 'npc.clerk':{name:'菲伊',service:'quests'},
} as const;
export const RECRUITS=[
 {id:'recruit.ren',name:'雷恩',line:'沿舊礦道護送過商隊。',gear:'rust-sword',cost:45,hp:86},
 {id:'recruit.mira',name:'米拉',line:'熟悉林中小徑與遠射。',gear:'shortbow',cost:52,hp:73},
 {id:'recruit.eden',name:'伊登',line:'研究礦坑裡的回音與魔法。',gear:'ash-spear',cost:50,hp:76},
 {id:'recruit.linn',name:'琳',line:'懂得包紮與簡易野外急救。',gear:'rust-sword',cost:48,hp:78},
] as const;
type Goods={name:string;grams:number;price:number;stock:number;kind:'gear'|'supply'|'material'|'quest';art:string};
export const ITEMS:ReadOnlyItems={
 'rust-sword':{name:equipment['rust-sword']!.name,grams:equipment['rust-sword']!.weightGrams,price:28,stock:4,kind:'gear',art:'sword'},
 'ash-spear':{name:equipment['ash-spear']!.name,grams:equipment['ash-spear']!.weightGrams,price:42,stock:4,kind:'gear',art:'ash-spear'},
 'shortbow':{name:equipment['shortbow']!.name,grams:equipment['shortbow']!.weightGrams,price:36,stock:4,kind:'gear',art:'bow'},
 'broadblade':{name:equipment['broadblade']!.name,grams:equipment['broadblade']!.weightGrams,price:57,stock:2,kind:'gear',art:'broadblade'},
 'wood-shield':{name:equipment['wood-shield']!.name,grams:equipment['wood-shield']!.weightGrams,price:25,stock:4,kind:'gear',art:'shield'},
 'linen-coat':{name:equipment['linen-coat']!.name,grams:equipment['linen-coat']!.weightGrams,price:29,stock:4,kind:'gear',art:'armor'},
 ration:{name:'乾糧',grams:250,price:4,stock:0,kind:'supply',art:'ration'},
 potion:{name:'回復藥水',grams:180,price:9,stock:0,kind:'supply',art:'potion'},
 bandage:{name:'繃帶',grams:90,price:6,stock:0,kind:'supply',art:'bandage'},
 toolkit:{name:'礦務工具',grams:550,price:16,stock:0,kind:'supply',art:'toolkit'},
 'copper-ore':{name:'銅礦石',grams:420,price:13,stock:0,kind:'material',art:'copper-ore'},
 'mine-tag':{name:'礦工名牌',grams:100,price:0,stock:0,kind:'quest',art:'mine-tag'},
 chitin:{name:'甲蟲硬殼',grams:280,price:12,stock:0,kind:'material',art:'chitin'},
};
type ReadOnlyItems=Readonly<Record<string,Goods|undefined>>;
export const QUESTS=[
 {id:'outer-survey',name:'路過的人，要做記號',brief:'調查外圍礦道。之前已完成的外圍調查也算。',policy:'HISTORICAL_FACT',key:'mine.n02:SURVEYED',qty:1,reward:22},
 {id:'patrol',name:'清理礦坑通道',brief:'接取後，在礦坑內勝出一場普通遭遇。',policy:'AFTER_ACCEPT',key:'ordinary-victory',qty:1,reward:26},
 {id:'ore',name:'敲一塊銅回來',brief:'回城後，將兩份銅礦交給書記官。',policy:'TURN_IN_REQUIRED',key:'copper-ore',qty:2,reward:35},
 {id:'lift',name:'讓升降梯重新運轉',brief:'修好舊升降梯，開出雙向捷徑。事後接取也可驗證。',policy:'HISTORICAL_FACT',key:'ElevatorRepaired',qty:1,reward:45},
 {id:'queen',name:'深處的敲擊聲',brief:'證明礦巢巨甲蟲已首次擊敗。',policy:'HISTORICAL_FACT',key:'BossFirstDefeated',qty:1,reward:70},
] as const;
export const MONSTERS={rat:{name:'洞穴鼠群',hp:15,mp:0,exp:21},beetle:{name:'岩背甲蟲',hp:34,mp:0,exp:38},bat:{name:'暗穴蝙蝠',hp:21,mp:0,exp:28},queen:{name:'礦巢巨甲蟲',hp:154,mp:0,exp:162}} as const;
