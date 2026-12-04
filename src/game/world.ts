import type {RegionId} from '../expedition/types';
export type {RegionId} from '../expedition/types';

/** Additive original PROTOTYPE content. Coordinates place ink map pins, not simulation distances. */
export const NEW_CONTENT='prototype-content-v2';
export const HOME='mossbridge' as const;
export type TownId=typeof HOME|'willow-village'|'ferrytown'|'ambermill'|'cloudwatch';
type Gate='meadow'|'willow'|'ruins'|'ferry'|'orchard'|'marsh';
export type LocalService='recruit'|'shop'|'heal'|'learn'|'quests';
export type WorldNode={id:string;name:string;description:string;kind:'town'|'region'|'waypoint';x:number;y:number;art:string;gate?:Gate};
export type TownDef={id:TownId;name:string;lead:string;art:string;services:Readonly<Partial<Record<LocalService,string>>>;mentor:readonly string[];merchandise:readonly string[]};
const baseShop=['rust-sword','ash-spear','shortbow','wood-shield','linen-coat','ration','potion','bandage','toolkit'];
export const TOWNS:Readonly<Record<TownId,TownDef>>={
 mossbridge:{id:'mossbridge',name:'苔橋鎮',lead:'苔痕攀過石橋。鎮上的人正在替穿過異界之門的陌生旅人留一盞燈。',art:'town',services:{recruit:'諾爾的遠征會所',shop:'艾索的商店',heal:'梅雅的療養所',learn:'諾瓦的研習室',quests:'冒險者工會'},merchandise:baseShop,mentor:['ember','stone-sweep','spring','shell','sword-arc','shield-guard','creek-jet','iron-breath','dawn-ray','shelter-vow','low-kick','brace-shot']},
 'willow-village':{id:'willow-village',name:'垂柳村',lead:'木橋與曬藥棚支在樹根之間。村人用風鈴回應遠征隊，也辨認林中不尋常的足音。',art:'willow-village',services:{recruit:'槐婆的林間客舍',shop:'藥草交換鋪',heal:'白蓁的藥棚',learn:'柳川的靜修環',quests:'冒險者工會'},merchandise:['ration','potion','bandage','toolkit','thorn-spear','trail-pike'],mentor:['spring','river-mend','gale-cut','stone-aegis','lookout-eye','reed-familiar','bridging-light','creek-jet']},
 ferrytown:{id:'ferrytown',name:'灰蘆渡鎮',lead:'河面窄而冷。渡人把船繫在長竿下，銅匠的爐火依水位映出不同顏色。',art:'ferrytown',services:{recruit:'葦燈守望所',shop:'銅青的鍛具交換',heal:'渡口急救站',learn:'伊潮的觀潮書房',quests:'冒險者工會'},merchandise:['ration','potion','bandage','toolkit','river-bow','bronze-shield'],mentor:['ember','river-mend','stone-aegis','piercing-lunge','ember-edge','wind-lance','brace-shot']},

 ambermill:{id:'ambermill',name:'琥珀磨坊鎮',lead:'有風時，磨輪下的銅篩會敲出聲響。果農和採石工在這裡交換晚餐與消息。',art:'ambermill',services:{recruit:'穀輪旅舍',shop:'金皮果商行',heal:'溫爐醫館',learn:'老磨坊的研習室',quests:'冒險者工會'},merchandise:['ration','potion','bandage','toolkit','broadblade','stone-blade'],mentor:['shell','sword-arc','shield-guard','piercing-lunge','granite-drill','stone-softener','cinder-fan','broad-cleave']},
 cloudwatch:{id:'cloudwatch',name:'望雲關',lead:'河岸之上的山牆為旅人擋住深夜霧氣。守關人把今晚的星象寫在灶旁。',art:'cloudwatch',services:{recruit:'聽雨驛站',shop:'關樓遠行舖',heal:'值夜醫棚',learn:'星候書閣',quests:'冒險者工會'},merchandise:['ration','potion','bandage','toolkit','frost-coat','warden-charm'],mentor:['gale-cut','ember','river-mend','stone-aegis','hollow-hex','mirage-veil','lookout-eye','shelter-vow']},
};
export const TOWN_IDENTITIES:Readonly<Record<TownId,{tag:string;specialties:readonly string[];guild:string;shop:string}>>={
 mossbridge:{tag:'初來旅人的集散地',shop:'初行貨架：低門檻的單手劍、木槍、練習弓，還有整套初學防具。',guild:'菲伊管理苔橋分會的委託簿。新來的遠征隊先從曬場勘查或修復老礦道做起。',specialties:['plain-sword','wood-spear','practice-bow']},
 'willow-village':{tag:'林間藥棚與巡林客舍',shop:'巡林貨架：輕便獵弓、快劍、長槍、軟甲及防護串珠。回復藥水也比苔橋鎮便宜。',guild:'槐婆把採藥人和護林人的口信掛在分會的公告繩上。',specialties:['reed-edge','reed-bow','quilted-jacket']},
 ferrytown:{tag:'河霧裡的渡口與鍛爐',shop:'渡務貨架：能沿水路帶著走的彎刀、河弓、裹靴、念珠和守渡用盾。',guild:'渡務分會接收守渡人的航務記錄，也替上山的隊伍登記回程。',specialties:['ford-saber','river-boots','bronze-shield']},
 ambermill:{tag:'果園、磨輪與石匠',shop:'石工貨架：重劍、厚甲、鐵盾等耐用鍛具，適合想扛住正面衝擊的隊伍。',guild:'磨輪分會收果農與採石工的委託，優先找能帶回完整樣品的人。',specialties:['forge-blade','quarry-coat','dusk-gloves']},
 cloudwatch:{tag:'守關人與星候旅驛',shop:'守關貨架：長柄兵器、高地用弓、抗寒衣和能格擋魔法的紋盾。',guild:'守關人在望雲分會收圖。哪一道堤能走、哪一面鏡可用，都得有人親自查明。',specialties:['marsh-glaive','cypress-bow','rune-targe']},
};
export const REGIONAL_INFO:Readonly<Record<RegionId,{name:string;home:TownId;hazard:string;level:string;resource:string;deeper:number;gate?:Gate;art:string}>>={
 mine:{name:'邊境廢棄礦坑',home:'mossbridge',hazard:'外圍洞鼠；深處硬殼生物和受損升降機。',level:'入門至高風險',resource:'銅礦石、甲蟲硬殼',deeper:4,art:'mine-entry'},
 meadow:{name:'曬穗原野',home:'mossbridge',hazard:'低草叢有伏擊，欄籬守衛在深處。',level:'入門',resource:'曬穗藥草',deeper:3,art:'meadow'},
 willow:{name:'垂影森林',home:'willow-village',hazard:'枝間的突襲與護林公鹿的守勢。',level:'中等',resource:'垂柳樹脂',deeper:3,gate:'meadow',art:'willow'},
 ruins:{name:'古鐘遺跡',home:'willow-village',hazard:'鐘聲可喚醒守衛；帶工具可處理機關。',level:'中高',resource:'銅鐘印記',deeper:3,gate:'willow',art:'ruins'},
 ferry:{name:'灰蘆河灣',home:'ferrytown',hazard:'河霧、潮濕路面，還有伏在渡口下的重甲。',level:'中高',resource:'河心珠',deeper:3,gate:'ruins',art:'ferry'},
 ridge:{name:'冷光山脊',home:'ferrytown',hazard:'鋒面與長距離襲擊；高地生物的攻擊很重。',level:'高風險',resource:'冷光晶石',deeper:3,gate:'ferry',art:'ridge'},

 orchard:{name:'金蘋果園',home:'ambermill',hazard:'蜂棚的小徑可近看，但不能直達果農的分揀棚。',level:'入門',resource:'琥珀蘋果',deeper:3,gate:'meadow',art:'orchard'},
 quarry:{name:'回音採石場',home:'ambermill',hazard:'碎屑常掩住石階；注意回聲和裝載路。',level:'中等',resource:'回音板岩',deeper:3,gate:'orchard',art:'quarry'},
 marsh:{name:'月鏡濕地',home:'cloudwatch',hazard:'斷堤與水深限制通行；白蘆高坵可繞行。',level:'中高',resource:'月光蘆葦',deeper:3,gate:'ferry',art:'marsh'},
 observatory:{name:'失落星臺',home:'cloudwatch',hazard:'鏡廊與懸梯有回路；守衛守著天圖轉輪。',level:'高風險',resource:'墜星碎片',deeper:3,gate:'marsh',art:'observatory'},
};
const node=(id:string,name:string,kind:WorldNode['kind'],x:number,y:number,description:string,art:string,gate?:Gate):WorldNode=>({id,name,kind,x,y,description,art,...(gate?{gate}:{})});
export const WORLD_NODES:readonly WorldNode[]=[
 node(HOME,'苔橋鎮','town',22,66,TOWNS[HOME].lead,'town'),
 node('mine','邊境廢棄礦坑','region',9,78,REGIONAL_INFO.mine.hazard,'mine-entry'),
 node('meadow','曬穗原野','region',10,33,REGIONAL_INFO.meadow.hazard,'meadow'),
 node('willow-village','垂柳村','town',37,24,TOWNS['willow-village'].lead,'willow-village','meadow'),
 node('willow','垂影森林','region',17,10,REGIONAL_INFO.willow.hazard,'willow','meadow'),
 node('ruins','古鐘遺跡','region',58,12,REGIONAL_INFO.ruins.hazard,'ruins','willow'),
 node('ferrytown','灰蘆渡鎮','town',74,61,TOWNS.ferrytown.lead,'ferrytown','ruins'),
 node('ferry','灰蘆河灣','region',87,78,REGIONAL_INFO.ferry.hazard,'ferry','ruins'),
 node('ridge','冷光山脊','region',90,9,REGIONAL_INFO.ridge.hazard,'ridge','ferry'),
 node('moss-path','苔橋舊驛道','waypoint',17,73,'石路通往礦坑，轉入小徑即離開鎮界。','meadow'),
 node('stone-arch','石拱口','waypoint',13,75,'鑿在拱石上的記號指向廢棄礦道。','mine-entry'),
 node('grain-gate','曬場門','waypoint',18,52,'風把穀殼吹向低地；往原野的路自此分開。','meadow'),
 node('hedge-field','田籬路','waypoint',15,40,'沿田邊越過矮籬比穿過穀田更安全。','meadow'),
 node('old-mill','舊磨坊','waypoint',24,35,'磨坊的上游步道通向垂柳村。','meadow','meadow'),
 node('root-bridge','樹根橋','waypoint',31,29,'只容兩人並行的木橋，跨過淺溝。','willow','meadow'),
 node('pine-turn','松針轉角','waypoint',28,18,'轉角後的林線遮住歸路，路標很重要。','willow','meadow'),
 node('bell-road','石鐘道','waypoint',46,20,'沿廢舊石樁可定位古鐘方向。','ruins','willow'),
 node('ruin-fork','碎鐘岔路','waypoint',52,16,'西回垂柳，東往渡鎮；向北進入遺跡。','ruins','willow'),
 node('east-levee','東堤','waypoint',59,36,'邊坡陡且濕滑，必須沿堤步行。','ferry','ruins'),
 node('reed-gate','蘆牌門','waypoint',66,50,'辨認有刻潮位的路牌才不會走錯岸。','ferry','ruins'),
 node('towpath','牽船道','waypoint',80,69,'沿河的纜道通往灰蘆河灣。','ferry','ruins'),
 node('high-trestle','望風棧橋','waypoint',77,44,'沿高岸向山風方向拾級。','ridge','ferry'),
 node('snow-step','雪階','waypoint',81,28,'海拔升高，路面窄且多碎石。','ridge','ferry'),
 node('ridge-saddle','山鞍','waypoint',87,17,'在此可望見冷光山脊，山道仍須步行上升。','ridge','ferry'),

 node('ambermill','琥珀磨坊鎮','town',26,54,TOWNS.ambermill.lead,'ambermill','meadow'),
 node('apple-lane','蜜果小路','waypoint',32,57,'沿蜂牌小徑走，不要穿越果樹間的籬笆。','orchard','meadow'),
 node('orchard','金蘋果園','region',37,60,REGIONAL_INFO.orchard.hazard,'orchard','meadow'),
 node('cutter-road','石匠坡','waypoint',34,72,'木輪的壓痕通往坡上的採石台。','quarry','orchard'),
 node('quarry','回音採石場','region',41,79,REGIONAL_INFO.quarry.hazard,'quarry','orchard'),
 node('watch-steps','望雲階','waypoint',69,73,'石階通往可避霧的城關。','cloudwatch','ferry'),
 node('cloudwatch','望雲關','town',66,83,TOWNS.cloudwatch.lead,'cloudwatch','ferry'),
 node('reed-causeway','月堤','waypoint',71,89,'低窪處在漲水時難以通行，應辨認石柱。','marsh','ferry'),
 node('marsh','月鏡濕地','region',76,94,REGIONAL_INFO.marsh.hazard,'marsh','ferry'),
 node('astral-ramp','盤星坡','waypoint',61,89,'巡路記號沿山坡轉向廢棄星臺。','observatory','marsh'),
 node('observatory','失落星臺','region',57,95,REGIONAL_INFO.observatory.hazard,'observatory','marsh'),
];
export type WorldEdge={a:string;b:string;minutes:number;gate?:Gate};
const edge=(a:string,b:string,minutes:number,gate?:Gate):WorldEdge=>({a,b,minutes,...(gate?{gate}:{})});
export const WORLD_EDGES:readonly WorldEdge[]=[
 edge(HOME,'moss-path',1),edge('moss-path','stone-arch',1),edge('stone-arch','mine',1),
 edge(HOME,'grain-gate',2),edge('grain-gate','hedge-field',2),edge('hedge-field','meadow',2),
 edge('hedge-field','old-mill',2,'meadow'),edge('old-mill','root-bridge',3,'meadow'),edge('root-bridge','willow-village',2,'meadow'),
 edge('willow-village','pine-turn',2,'meadow'),edge('pine-turn','willow',4,'meadow'),
 edge('willow-village','bell-road',3,'willow'),edge('bell-road','ruin-fork',2,'willow'),edge('ruin-fork','ruins',4,'willow'),
 edge('ruin-fork','east-levee',4,'ruins'),edge('east-levee','reed-gate',4,'ruins'),edge('reed-gate','ferrytown',3,'ruins'),
 edge('ferrytown','towpath',2,'ruins'),edge('towpath','ferry',4,'ruins'),
 edge('ferrytown','high-trestle',4,'ferry'),edge('high-trestle','snow-step',4,'ferry'),edge('snow-step','ridge-saddle',3,'ferry'),edge('ridge-saddle','ridge',3,'ferry'),

 edge('old-mill','ambermill',4,'meadow'),
 edge('ambermill','apple-lane',2,'meadow'),edge('apple-lane','orchard',3,'meadow'),
 edge('ambermill','cutter-road',3,'orchard'),edge('cutter-road','quarry',5,'orchard'),
 edge('ferrytown','watch-steps',4,'ferry'),edge('watch-steps','cloudwatch',3,'ferry'),
 edge('cloudwatch','reed-causeway',3,'ferry'),edge('reed-causeway','marsh',4,'ferry'),
 edge('cloudwatch','astral-ramp',4,'marsh'),edge('astral-ramp','observatory',5,'marsh'),
];
export const worldNode=(id:string)=>WORLD_NODES.find(n=>n.id===id);
export const isTown=(s:unknown):s is TownId=>typeof s==='string'&&Object.hasOwn(TOWNS,s);
export const isRegion=(s:unknown):s is RegionId=>typeof s==='string'&&Object.hasOwn(REGIONAL_INFO,s);
type Facts=Readonly<Record<string,unknown>>;
export const known=(facts:Facts,n:WorldNode)=>!n.gate||Object.hasOwn(facts,`world-survey:${n.gate}`);
const passable=(facts:Facts,e:WorldEdge)=>!e.gate||Object.hasOwn(facts,`world-survey:${e.gate}`);
export type WorldRoute={nodes:string[];segments:{from:string;to:string;ms:number}[];totalMs:number};
export function findWorldRoute(facts:Facts,from:string,to:string):WorldRoute|null {
 const start=worldNode(from),end=worldNode(to);
 if(!start||!end||!known(facts,start)||!known(facts,end))return null;
 const queue:WorldRoute[]=[{nodes:[from],segments:[],totalMs:0}],seen=new Set<string>();
 while(queue.length){
  queue.sort((a,b)=>a.totalMs-b.totalMs||(a.nodes.join('|')<b.nodes.join('|')?-1:1));
  const route=queue.shift()!,at=route.nodes.at(-1)!;
  if(at===to)return route;
  if(seen.has(at))continue;seen.add(at);
  for(const e of WORLD_EDGES){
   const id=e.a===at?e.b:e.b===at?e.a:null;
   if(!id||seen.has(id)||!passable(facts,e)||!known(facts,worldNode(id)!))continue;
   const ms=e.minutes*60000;
   queue.push({nodes:[...route.nodes,id],segments:[...route.segments,{from:at,to:id,ms}],totalMs:route.totalMs+ms});
  }
 }
 return null;
}
export type Journey={id:string;from:TownId;to:TownId;route:WorldRoute;party:string[];departedAt:number;arrivesAt:number};
export function journeyPosition(j:Journey,time:number) {
 let t=j.departedAt;
 for(const e of j.route.segments){if(time<t+e.ms)return {at:e.from,next:e.to,progress:Math.max(0,Math.min(100,Math.round((time-t)/e.ms*100))),remainingMs:Math.max(0,j.arrivesAt-time)};t+=e.ms;}
 return {at:j.to,next:j.to,progress:100,remainingMs:0};
}
