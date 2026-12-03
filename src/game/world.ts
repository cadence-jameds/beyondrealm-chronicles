/** Additive original PROTOTYPE content. Coordinates place ink map pins, not simulation distances. */
export const NEW_CONTENT='prototype-content-v2';
export const HOME='mossbridge' as const;
export type TownId=typeof HOME|'willow-village'|'ferrytown';
export type RegionId='mine'|'meadow'|'willow'|'ruins'|'ferry'|'ridge';
type Gate='meadow'|'willow'|'ruins'|'ferry';
export type LocalService='recruit'|'shop'|'heal'|'learn'|'quests';
export type WorldNode={id:string;name:string;description:string;kind:'town'|'region'|'waypoint';x:number;y:number;art:string;gate?:Gate};
export type TownDef={id:TownId;name:string;lead:string;art:string;services:Readonly<Partial<Record<LocalService,string>>>;mentor:readonly string[];merchandise:readonly string[]};
const baseShop=['rust-sword','ash-spear','shortbow','broadblade','wood-shield','linen-coat','ration','potion','bandage','toolkit'];
export const TOWNS:Readonly<Record<TownId,TownDef>>={
 mossbridge:{id:'mossbridge',name:'苔橋鎮',lead:'苔痕攀過石橋。鎮上的人正在替穿過異界之門的陌生旅人留一盞燈。',art:'town',services:{recruit:'諾爾的遠征會所',shop:'艾索的商店',heal:'梅雅的療養所',learn:'諾瓦的研習室',quests:'菲伊的委託簿'},merchandise:baseShop,mentor:['ember','stone-sweep','spring','shell','sword-arc','shield-guard']},
 'willow-village':{id:'willow-village',name:'垂柳村',lead:'木橋與曬藥棚支在樹根之間。村人用風鈴回應遠征隊，也辨認林中不尋常的足音。',art:'willow-village',services:{recruit:'槐婆的林間客舍',shop:'藥草交換鋪',heal:'白蓁的藥棚',learn:'柳川的靜修環',quests:'槐婆的公告繩'},merchandise:['ration','potion','bandage','toolkit','thorn-spear','linen-coat'],mentor:['spring','river-mend','gale-cut','stone-aegis']},
 ferrytown:{id:'ferrytown',name:'灰蘆渡鎮',lead:'河面窄而冷。渡人把船繫在長竿下，銅匠的爐火依水位映出不同顏色。',art:'ferrytown',services:{recruit:'葦燈守望所',shop:'銅青的鍛具交換',heal:'渡口急救站',learn:'伊潮的觀潮書房',quests:'守渡人的航務簿'},merchandise:['ration','potion','bandage','toolkit','river-bow','bronze-shield','frost-coat','warden-charm'],mentor:['ember','river-mend','stone-aegis','piercing-lunge']},
};
export const REGIONAL_INFO:Readonly<Record<RegionId,{name:string;home:TownId;hazard:string;level:string;resource:string;deeper:number;gate?:Gate;art:string}>>={
 mine:{name:'邊境廢棄礦坑',home:'mossbridge',hazard:'外圍洞鼠；深處硬殼生物和受損升降機。',level:'入門至高風險',resource:'銅礦石、甲蟲硬殼',deeper:4,art:'mine-entry'},
 meadow:{name:'曬穗原野',home:'mossbridge',hazard:'低草叢有伏擊，欄籬守衛在深處。',level:'入門',resource:'曬穗藥草',deeper:3,art:'meadow'},
 willow:{name:'垂影森林',home:'willow-village',hazard:'枝間的突襲與護林公鹿的守勢。',level:'中等',resource:'垂柳樹脂',deeper:3,gate:'meadow',art:'willow'},
 ruins:{name:'古鐘遺跡',home:'willow-village',hazard:'鐘聲可喚醒守衛；帶工具可處理機關。',level:'中高',resource:'銅鐘印記',deeper:3,gate:'willow',art:'ruins'},
 ferry:{name:'灰蘆河灣',home:'ferrytown',hazard:'河霧、潮濕路面，還有伏在渡口下的重甲。',level:'中高',resource:'河心珠',deeper:3,gate:'ruins',art:'ferry'},
 ridge:{name:'冷光山脊',home:'ferrytown',hazard:'鋒面與長距離襲擊；高地生物的攻擊很重。',level:'高風險',resource:'冷光晶石',deeper:3,gate:'ferry',art:'ridge'},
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
