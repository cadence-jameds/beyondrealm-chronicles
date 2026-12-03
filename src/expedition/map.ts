import { RULES_VERSION } from '../rules/catalog';
import type { Depth, NodeId, RoutePreference } from './types.ts';

export const MINUTE = 60_000;
export const ENTRY = 'mine.n01';
export const LIFT = 'mine.n09';
export const BOSS = 'mine.n12';
export const OUTDOOR_EDGE_MS = 2 * MINUTE;
export const MAP_VERSION = 'mine-prototype-v1';
export type MineNode = {id:NodeId; name:string; depth:Depth; branch:RoutePreference|'MAIN'; exploreMs:number; x:number; y:number; art:string};
const node=(id:NodeId,name:string,depth:Depth,branch:MineNode['branch'],mins:number,x:number,y:number,art:string):MineNode=>({id,name,depth,branch,exploreMs:mins*MINUTE,x,y,art});
export const NODES: readonly MineNode[] = [
  node(ENTRY,'入口營地',1,'MAIN',3,50,9,'mine-b1'),
  node('mine.n02','外圍礦道',1,'MAIN',9,50,18,'mine-b1'),
  node('mine.n03','三岔路口',1,'MAIN',6,50,27,'mine-b1'),
  node('mine.n04','儲料室',2,'LEFT',24,18,39,'mine-b2'),
  node('mine.n05','礦脈區',3,'LEFT',30,18,56,'mine-b3'),
  node('mine.n06','坍塌礦道',2,'MIDDLE',30,50,39,'mine-b2'),
  node('mine.n07','舊礦工室',3,'MIDDLE',36,50,56,'mine-b3'),
  node('mine.n08','排水通道',2,'RIGHT',26,82,39,'mine-b2'),
  node(LIFT,'舊升降梯',3,'RIGHT',25,82,56,'mine-lift'),
  node('mine.n10','深層迴廊',4,'MAIN',22,50,70,'mine-b4'),
  node('mine.n11','巢穴前室',4,'MAIN',10,50,81,'mine-b4'),
  node(BOSS,'礦巢巨甲蟲巢穴',4,'MAIN',6,50,92,'mine-b4'),
];
export type MineEdge = {id:string; a:NodeId; b:NodeId; moveTimeMs:number; bidirectional:true; accessGuard:'ALWAYS'|'ElevatorRepaired'; routeRiskTableVersion:string; rulesetVersion:string};
const edge=(a:NodeId,b:NodeId,minutes:number,accessGuard:MineEdge['accessGuard']='ALWAYS'):MineEdge=>({id:`mine.edge:${a.slice(-3)}:${b.slice(-3)}`,a,b,moveTimeMs:minutes*MINUTE,bidirectional:true,accessGuard,routeRiskTableVersion:MAP_VERSION,rulesetVersion:RULES_VERSION});
export const EDGES: readonly MineEdge[] = [
  edge(ENTRY,'mine.n02',2),edge('mine.n02','mine.n03',2),
  edge('mine.n03','mine.n04',3),edge('mine.n04','mine.n05',3),edge('mine.n05','mine.n10',4),
  edge('mine.n03','mine.n06',3),edge('mine.n06','mine.n07',4),edge('mine.n07','mine.n10',4),
  edge('mine.n03','mine.n08',3),edge('mine.n08',LIFT,3),edge(LIFT,'mine.n10',3),
  edge('mine.n10','mine.n11',3),edge('mine.n11',BOSS,2),
];
export const SHORTCUT = edge(ENTRY,LIFT,3,'ElevatorRepaired');
export function getNode(id:NodeId):MineNode{
  const result=NODES.find(n=>n.id===id);
  if(!result) throw new Error(`UNKNOWN_MINE_NODE:${id}`);
  return result;
}
export function findEdge(from:NodeId,to:NodeId,shortcut:boolean):MineEdge|undefined {
  return (shortcut?[...EDGES,SHORTCUT]:EDGES).find(e=>(e.a===from && e.b===to)||(e.b===from && e.a===to));
}
export function outboundNodes(depth:Depth,branch:RoutePreference,shortcut:boolean):NodeId[]{
  const result:NodeId[]=[ENTRY];
  if(shortcut && depth>=3) result.push(LIFT);
  else {
    result.push('mine.n02','mine.n03');
    const pair:Record<RoutePreference,readonly [NodeId,NodeId]>={LEFT:['mine.n04','mine.n05'],MIDDLE:['mine.n06','mine.n07'],RIGHT:['mine.n08',LIFT]};
    if(depth>=2) result.push(pair[branch][0]);
    if(depth>=3) result.push(pair[branch][1]);
  }
  if(depth===4) result.push('mine.n10','mine.n11',BOSS);
  return result;
}
export function pathCost(path:readonly NodeId[],shortcut:boolean):number {
  let duration=0;
  for(let i=1;i<path.length;i++){
    const e=findEdge(path[i-1]!,path[i]!,shortcut);
    if(!e) throw new Error('INVALID_MINE_EDGE');
    duration+=e.moveTimeMs;
  }
  return duration;
}
/** Dijkstra over actual previously traveled places; no unverified corridor is used for withdrawal. */
export function pathToEntry(from:NodeId,known:readonly NodeId[],shortcut:boolean):NodeId[]|null{
  if(from===ENTRY) return [ENTRY];
  const available=new Set<NodeId>([...known,from,ENTRY]);
  const candidates:{route:NodeId[];cost:number}[]=[{route:[from],cost:0}];
  const visited=new Set<NodeId>();
  while(candidates.length){
    candidates.sort((a,b)=>a.cost-b.cost||(a.route.join() < b.route.join() ? -1 : a.route.join() > b.route.join() ? 1 : 0));
    const state=candidates.shift()!;
    const last=state.route.at(-1)!;
    if(last===ENTRY) return state.route;
    if(visited.has(last)) continue;
    visited.add(last);
    for(const next of available){
      const e=findEdge(last,next,shortcut);
      if(e && !visited.has(next)) candidates.push({route:[...state.route,next],cost:state.cost+e.moveTimeMs});
    }
  }
  return null;
}
