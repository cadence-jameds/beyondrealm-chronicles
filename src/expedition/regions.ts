import { RULES_VERSION } from '../rules/catalog';
import { BOSS, EDGES, ENTRY, MAP_VERSION, MINUTE, NODES, SHORTCUT, findEdge, getNode, outboundNodes, pathToEntry, type MineEdge, type MineNode } from './map';
import type { Depth, DropId, FactId, MonsterId, NodeId, Purpose, RegionId, RoutePreference } from './types';

/** PROTOTYPE v0.2: local exploration graphs, separate from the overworld transit graph. */
export type RegionNode = MineNode & { note?:string; surveyDrop?:boolean; restSite?:boolean };
export type RegionGraph = {
  id:RegionId; name:string; maxDepth:Depth; entry:NodeId;
  nodes:readonly RegionNode[]; edges:readonly MineEdge[];
  guardianNodeId:NodeId; guardianFactId:FactId; guardian:MonsterId; guardianName:string;
  dropId:DropId; contentVersion:string; hazardPercent:number;
  ordinary:readonly [MonsterId,MonsterId,MonsterId]; warning:string; clue:string;
};
type ExpandedId = Exclude<RegionId,'mine'>;
type Shape = {
  id:ExpandedId; name:string; art:string; nodeNames:readonly [string,string,string,string,string,string,string];
  exploreMinutes:readonly [number,number,number,number,number,number,number];
  /** entry→junction, junction→left/middle/right, branch→goal, branch→lookout */
  travelMinutes:readonly [number,number,number,number,number,number];
  ordinary:RegionGraph['ordinary'];
  guardian:MonsterId; guardianName:string; dropId:DropId; hazardPercent:number; warning:string; clue:string;
};
function expansion(s:Shape):RegionGraph {
  const {id}=s, c=`region-${id}-prototype-v${['orchard','quarry','marsh','observatory'].includes(id)?3:2}`;
  const n=(i:number):NodeId=>`${id}.n0${i}`;
  const xs=[50,50,16,50,84,76,23], ys=[7,25,48,48,48,83,83];
  const nodes=s.nodeNames.map((name,index):RegionNode=>{
    const b=['MAIN','MAIN','LEFT','MIDDLE','RIGHT','MAIN','MAIN'] as const;
    return {id:n(index+1),name,depth:index<2?1:index<5?2:3,branch:b[index]!,exploreMs:s.exploreMinutes[index]!*MINUTE,x:xs[index]!,y:ys[index]!,art:s.art,
      ...(index===2||index===6?{surveyDrop:true}:{}),...(index===1||index===6?{restSite:true}:{}),
      ...(index===3?{note:s.clue}:{}),...(index===5?{note:s.warning}:{})};
  });
  const edge=(a:number,b:number,mins:number):MineEdge=>({id:`${id}.edge:n0${a}:n0${b}`,a:n(a),b:n(b),moveTimeMs:mins*MINUTE,bidirectional:true,accessGuard:'ALWAYS',routeRiskTableVersion:c,rulesetVersion:RULES_VERSION});
  const t=s.travelMinutes;
  const supported=[edge(1,2,t[0]),edge(2,3,t[1]),edge(2,4,t[2]),edge(2,5,t[3]),
    ...[3,4,5].flatMap(i=>[edge(i,6,t[4]),edge(i,7,t[5])])];
  // Different local terrain creates real detours, shortcuts and trade-offs. A new connector
  // never lets a party route home through an unknown node: pathfinding still restricts visited terrain.
  const localEdges=(()=>{
    switch(id){
      case 'meadow': return [...supported,edge(3,5,1)];
      case 'willow': return [...supported.filter(x=>!(x.a===n(5)&&x.b===n(6))),edge(5,4,2)];
      case 'ruins': return [...supported.filter(x=>!(x.a===n(3)&&x.b===n(6))),edge(7,6,2)];
      case 'ferry': return [...supported.filter(x=>!(x.a===n(4)&&x.b===n(6))),edge(4,5,2)];
      case 'orchard': return [...supported.filter(x=>!(x.a===n(4)&&x.b===n(7))),edge(4,3,1),edge(3,5,2)];
      case 'quarry': return [...supported.filter(x=>!(x.a===n(3)&&x.b===n(6))),edge(7,6,4),edge(3,4,3)];
      case 'marsh': return [...supported.filter(x=>!(x.a===n(4)&&x.b===n(6))),edge(4,5,4),edge(3,4,2)];
      case 'observatory': return [...supported.filter(x=>!(x.a===n(5)&&x.b===n(6))&&!(x.a===n(3)&&x.b===n(7))),edge(7,6,3),edge(3,4,2)];
      case 'ridge': return [...supported.filter(x=>!(x.a===n(5)&&x.b===n(6))),edge(7,6,3),edge(3,4,2)];
    }
  })();
  return {id,name:s.name,maxDepth:3,entry:n(1),nodes,
    edges:localEdges,
    guardianNodeId:n(6),guardianFactId:`${id}:GuardianDefeated`,guardian:s.guardian,guardianName:s.guardianName,
    dropId:s.dropId,contentVersion:c,ordinary:s.ordinary,hazardPercent:s.hazardPercent,warning:s.warning,clue:s.clue};
}

export const REGIONS: readonly RegionGraph[] = [
  {id:'mine',name:'邊境廢棄礦坑',entry:ENTRY,maxDepth:4,nodes:NODES,edges:EDGES,guardianNodeId:BOSS,guardianFactId:'BossFirstDefeated',guardian:'queen',
    guardianName:'礦巢巨甲蟲',dropId:'chitin',contentVersion:MAP_VERSION,ordinary:['rat','bat','beetle'],hazardPercent:44,
    warning:'幽深礦道有長途補給壓力；巢穴中的巨甲蟲會重擊前列。',clue:'三條礦道在深層迴廊會合。'},
  expansion({id:'meadow',name:'曬穗原野',art:'meadow',nodeNames:['風鈴石樁','垂草岔徑','野草藥坡','烏影觀測處','薊瓣窪地','荊籬心庭','舊驛瞭望埠'],
    exploreMinutes:[1,3,5,4,5,6,4],travelMinutes:[1,1,1,2,2,1],ordinary:['field-hare','thistle-slime','crow-scout'],guardian:'hedge-guardian',guardianName:'田籬守衛',
    dropId:'meadow-herb',hazardPercent:37,warning:'守靈能掩護藤籬；注意它何時壓制前列。',clue:'黑羽沿著低矮石籬，指向一座風鈴尚存的舊庭。'}),
  expansion({id:'willow',name:'垂影森林',art:'willow',nodeNames:['柳蔭界碑','菌傘岔路','迴根樹窩','年輪環石','絲蛾暮廊','深籬鹿庭','枝端木台'],
    exploreMinutes:[2,4,6,5,6,8,5],travelMinutes:[1,2,1,2,2,2],ordinary:['grove-fox','sap-sprite','silk-moth'],guardian:'briar-stag',guardianName:'棘角公鹿',
    dropId:'willow-resin',hazardPercent:44,warning:'森鹿衝鋒迅捷，林中的蛾群會從遠處攻擊。',clue:'石環上刻著鹿角與退讓之路；樹冠台可供眺望。'}),
  expansion({id:'ruins',name:'古鐘遺跡',art:'ruins',nodeNames:['斷鐘牌樓','石肋迴庭','殘陶回廊','鐘文石室','銅犬廢庫','沉鐘中殿','晨光摩崖'],
    exploreMinutes:[2,5,6,7,7,8,6],travelMinutes:[2,1,2,2,3,1],ordinary:['stone-sentry','dust-wisp','bronze-hound'],guardian:'bell-warden',guardianName:'古鐘守望者',
    dropId:'ruins-sigil',hazardPercent:49,warning:'石製守兵耐打；沉鐘守衛動作緩慢但打擊範圍較廣。',clue:'碑文記載鐘殿已停用；破損銅環仍能辨識守衛徽記。'}),
  expansion({id:'ferry',name:'灰蘆河灣',art:'ferry',nodeNames:['南岸浮橋','柳樁岔汊','螺貝淺灘','霧燈石碇','蘆蛇暗渠','巨背洄潭','舊繩渡臺'],
    exploreMinutes:[2,4,5,6,6,8,5],travelMinutes:[2,1,2,3,2,1],ordinary:['river-crab','reed-serpent','fog-lantern'],guardian:'floodback',guardianName:'潮背巨獸',
    dropId:'river-pearl',hazardPercent:52,warning:'洪背在潭邊橫掃；積水處需要更多行走時間。',clue:'石碇上纏著舊繩，水位刻痕仍指明狹灣一條安全路線。'}),
  expansion({id:'ridge',name:'冷光山脊',art:'ridge',nodeNames:['雪刻路標','斜風岔脊','頁岩羊徑','風雪石屋','銀鷹窄道','霧霜龍穴','三界遠眺臺'],
    exploreMinutes:[2,5,7,6,8,9,6],travelMinutes:[2,3,2,3,3,2],ordinary:['peak-hawk','ice-sprite','shale-goat'],guardian:'rime-drake',guardianName:'霜翼龍獸',
    dropId:'ridge-crystal',hazardPercent:58,warning:'山區撤離費時。幼龍的遠距寒氣會威脅後列。',clue:'石屋的遠行手冊勾畫出龍穴與開敞的山頂避風處。'}),
  expansion({id:'orchard',name:'金蘋果園',art:'orchard',nodeNames:['紅籬門','果梯岔口','落果埡','蜂籠道','曬木臺','接枝母樹','分揀棚'],
    exploreMinutes:[1,3,5,5,4,7,4],travelMinutes:[1,2,1,2,2,1],ordinary:['orchard-bee','windfall-mimic','hedge-jay'],guardian:'graftkeeper',guardianName:'接枝守護者',
    dropId:'amber-apple',hazardPercent:36,warning:'母樹守護者會保護周圍的果樹。',clue:'蜂籠道不能直達分揀棚；改走落果埡繞過去。'}),
  expansion({id:'quarry',name:'回音採石場',art:'quarry',nodeNames:['刻鑿門','石屑岔路','階梯碎堆','回聲石槽','礫床坡','主切割臺','舊裝載場'],
    exploreMinutes:[2,4,5,7,6,9,4],travelMinutes:[2,2,2,3,3,2],ordinary:['slate-crab','echo-bat','scree-crawler'],guardian:'quarry-colossus',guardianName:'裂岩巨像',
    dropId:'echo-slate',hazardPercent:46,warning:'巨像封住切割臺；從碎堆方向前往時要經過裝載場。',clue:'回聲石槽記錄石工的鑿痕，也能辨讀搬運路線。'}),
  expansion({id:'marsh',name:'月鏡濕地',art:'marsh',nodeNames:['淺灘橡木牌','水上岔樁','倒影井','斷堤石板','白蘆高坵','落月浮洲','渡鳥木棧'],
    exploreMinutes:[2,5,6,5,8,9,5],travelMinutes:[2,1,2,3,3,1],ordinary:['mirror-frog','bog-wisp','reed-weaver'],guardian:'moonback',guardianName:'月紋巨龜',
    dropId:'moon-reed',hazardPercent:51,warning:'月紋巨龜藏在水面下；斷堤不通，從高坵繞行較費時。',clue:'覆泥的石板記著可踩的堤樁；別把月光倒影當踏石。'}),
  expansion({id:'observatory',name:'失落星臺',art:'observatory',nodeNames:['測星界牌','雙環門','星角量室','黃銅鏡廊','風鈴懸梯','天圖轉輪','穹頂回望臺'],
    exploreMinutes:[2,5,8,7,7,10,6],travelMinutes:[2,2,3,3,4,2],ordinary:['star-moth','lens-sentry','dusk-wisp'],guardian:'orrery-keeper',guardianName:'星軌守衛',
    dropId:'star-fragment',hazardPercent:57,warning:'星軌守衛不易近身。懸梯過不了轉輪，需先繞回穹頂。',clue:'鏡面護欄仍有刻度；量室經鏡廊方能通往穹頂。'}),
];
export const REGIONS_BY_ID = Object.freeze(Object.fromEntries(REGIONS.map(r=>[r.id,r])) as Record<RegionId,RegionGraph>);
export function regionGraph(id:RegionId):RegionGraph{
  if(!Object.hasOwn(REGIONS_BY_ID,id)) throw new Error(`UNKNOWN_EXPEDITION_REGION:${id}`);
  return REGIONS_BY_ID[id];
}
export function regionForNode(id:NodeId):RegionId {
  const candidate=id.slice(0,id.indexOf('.')) as RegionId;
  return regionGraph(candidate).id;
}
export function graphNode(id:NodeId):RegionNode{
  const graph=regionGraph(regionForNode(id));
  if(graph.id==='mine') return getNode(id);
  const node=graph.nodes.find(n=>n.id===id);
  if(!node) throw new Error(`UNKNOWN_EXPEDITION_NODE:${id}`);
  return node;
}
export function graphEdge(from:NodeId,to:NodeId,shortcut:boolean):MineEdge|undefined {
  const r=regionForNode(from);
  if(r!==regionForNode(to))return undefined;
  if(r==='mine')return findEdge(from,to,shortcut);
  return regionGraph(r).edges.find(x=>x.a===from&&x.b===to||x.b===from&&x.a===to);
}
export function graphPathCost(path:readonly NodeId[],shortcut:boolean):number{
  return path.reduce((n,id,i)=>{
    if(i===0) return n;
    const edge=graphEdge(path[i-1]!,id,shortcut);
    if(!edge)throw new Error('INVALID_EXPEDITION_GRAPH_EDGE');
    return n+edge.moveTimeMs;
  },0);
}
export function graphOutbound(regionId:RegionId,depth:Depth,branch:RoutePreference,purpose:Purpose,shortcut:boolean):NodeId[]{
  if(regionId==='mine')return outboundNodes(depth,branch,shortcut);
  const r=regionGraph(regionId);
  const path:NodeId[]=[r.entry,`${r.id}.n02`];
  const mid=branch==='LEFT'?3:branch==='MIDDLE'?4:5;
  if(depth>=2)path.push(`${r.id}.n0${mid}`);
  if(depth===3){
    if(purpose==='CHALLENGE'){
      if(r.id==='willow'&&branch==='RIGHT')path.push('willow.n04');
      if(r.id==='ruins'&&branch==='LEFT')path.push('ruins.n07');
      if(r.id==='ferry'&&branch==='MIDDLE')path.push('ferry.n05');
      if(r.id==='ridge'&&branch==='RIGHT')path.push('ridge.n07');
      if(r.id==='quarry'&&branch==='LEFT')path.push('quarry.n07');
      if(r.id==='marsh'&&branch==='MIDDLE')path.push('marsh.n05');
      if(r.id==='observatory'&&branch==='RIGHT')path.push('observatory.n07');
      path.push(r.guardianNodeId);
    }else {
      if(r.id==='orchard'&&branch==='MIDDLE')path.push('orchard.n03');
      if(r.id==='observatory'&&branch==='LEFT')path.push('observatory.n04');
      path.push(`${r.id}.n07`);
    }
  }
  return path;
}
export function graphPathToEntry(from:NodeId,known:readonly NodeId[],shortcut:boolean):NodeId[]|null{
  const r=regionGraph(regionForNode(from));
  if(r.id==='mine') return pathToEntry(from,known,shortcut);
  if(from===r.entry)return [r.entry];
  const available=new Set<NodeId>([...known.filter(n=>regionForNode(n)===r.id),from,r.entry]);
  const paths:{path:NodeId[];cost:number}[]=[{path:[from],cost:0}];
  const visited=new Set<NodeId>();
  while(paths.length){
    paths.sort((a,b)=>a.cost-b.cost||(a.path.join()<b.path.join()?-1:a.path.join()>b.path.join()?1:0));
    const {path,cost}=paths.shift()!, node=path.at(-1)!;
    if(node===r.entry)return path;
    if(visited.has(node))continue;
    visited.add(node);
    for(const next of available){
      const edge=graphEdge(node,next,shortcut);
      if(!visited.has(next)&&edge)paths.push({path:[...path,next],cost:cost+edge.moveTimeMs});
    }
  }
  return null;
}
export const mapEdges=(id:RegionId,shortcutKnown:boolean):readonly MineEdge[]=>id==='mine'&&shortcutKnown?[...EDGES,SHORTCUT]:regionGraph(id).edges;
