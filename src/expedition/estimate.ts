import {fieldSkillRules} from '../rules/skill-content/exploration';
import { MINUTE, OUTDOOR_EDGE_MS } from './map';
import {graphNode, graphOutbound, graphPathCost, graphPathToEntry, regionGraph} from './regions';
import {EXPEDITION_TUNING as T} from './tuning';
import type { Expedition, ExpeditionContext, NodeId, PlanInput, WorldFacts } from './types';

/**
 * Planning projections only. No access to RNG, future occurrence IDs or visit.rng.
 * Budgets are authored prototype planning allowances, not promises of outcome or event predictions.
 */
export type PlanningInput = Pick<PlanInput,'regionId'|'targetDepth'|'routePreference'|'useShortcut'|'transitMs'|'explorationPurpose'|'explorationPolicy'|'fieldSkillSnapshot'>;
export type PlanningEstimate = {
  outboundMs:number; routeMs:number; exploreMs:number; battleReserveMs:number; restReserveMs:number;
  returnMs:number; plannedMs:number; minMs:number; maxMs:number; arrivalMinMs:number; arrivalMaxMs:number;
  departurePrepMs:number; settlementMs:number;
};
const fieldReserve=(list:PlanningInput['fieldSkillSnapshot'],used:readonly string[]=[])=>
  [...new Set(Object.values(list??{}).flat())].filter(id=>!used.includes(id)&&Object.hasOwn(fieldSkillRules,id)).reduce((sum,id)=>sum+(fieldSkillRules[id]?.seconds??0)*1000,0);
const planningBattleMs=2*MINUTE+500;
function boundsForNodes(nodes:readonly NodeId[]){
  // Reserve one bounded encounter per eligible node plus normal rest, an event and up to three potions.
  // Include a generic site-event allowance independent of undiscovered map contents.
  return {battleReserveMs:Math.max(0,nodes.length-1)*planningBattleMs,
    restReserveMs:nodes.length>0?T.safeRestMs+T.maxPotionUses*T.potionUseMs+T.liftAssistedRepairMs:0};
}
export function estimateExpedition(input:PlanningInput,facts:WorldFacts={}):PlanningEstimate{
  const graph=regionGraph(input.regionId??'mine');
  const purpose=input.explorationPurpose??'EXPLORE';
  if(![1,2,3,4].includes(input.targetDepth)||input.targetDepth>graph.maxDepth) throw new Error('INVALID_TARGET_DEPTH');
  if(purpose==='CHALLENGE'&&input.targetDepth!==graph.maxDepth) throw new Error('CHALLENGE_REQUIRES_FINAL_DEPTH');
  if(!['LEFT','MIDDLE','RIGHT'].includes(input.routePreference)) throw new Error('INVALID_ROUTE_PREFERENCE');
  const shortcut=input.useShortcut===true;
  if(shortcut&&(graph.id!=='mine'||facts.ElevatorRepaired!==true||input.targetDepth<3)) throw new Error('ELEVATOR_NOT_AVAILABLE');
  const outboundMs=input.transitMs??OUTDOOR_EDGE_MS;
  if(!Number.isSafeInteger(outboundMs)||outboundMs<1) throw new Error('INVALID_TRANSIT_DURATION');
  const nodes=graphOutbound(graph.id,input.targetDepth,input.routePreference,purpose,shortcut);
  const routeMs=graphPathCost(nodes,shortcut);
  const exploreMs=nodes.reduce((sum,id)=>sum+graphNode(id).exploreMs,0);
  const returnPath=graphPathToEntry(nodes.at(-1)!,nodes,shortcut)!;
  const returnMs=graphPathCost(returnPath,shortcut)+outboundMs;
  const {battleReserveMs,restReserveMs:baseRestMs}=boundsForNodes(nodes);
  const restReserveMs=baseRestMs+fieldReserve(input.fieldSkillSnapshot);
  const arrivalMinMs=outboundMs+routeMs+exploreMs+returnMs+T.earliestDepartureMs;
  const arrivalMaxMs=arrivalMinMs+battleReserveMs+restReserveMs;
  const minMs=arrivalMinMs+T.settleMs, maxMs=arrivalMaxMs+T.settleMs;
  return {outboundMs,routeMs,exploreMs,battleReserveMs,restReserveMs,returnMs,minMs,maxMs,arrivalMinMs,arrivalMaxMs,
    plannedMs:minMs,departurePrepMs:T.earliestDepartureMs,settlementMs:T.settleMs};
}

export type ReturnEstimate = {
 remainingMs:number|null; travelMs:number|null; waitMs:number|null;
 path:readonly NodeId[]; isScheduled:boolean; reason:string|null;
};
const unknown=(reason:string,travelMs:number|null=null,path:readonly NodeId[]=[],waitMs:number|null=null):ReturnEstimate=>
  ({remainingMs:null,travelMs,waitMs,path,isScheduled:false,reason});
const exact=(travelMs:number,waitMs:number,path:readonly NodeId[],isScheduled:boolean,reason:string|null=null):ReturnEstimate=>
  ({remainingMs:travelMs+waitMs,travelMs,waitMs,path,isScheduled,reason});
const delta=(then:number|null,now:number)=>then===null?null:Math.max(0,then-now);

function knownPath(expedition:Expedition,from:NodeId,ctx:ExpeditionContext){
  const region=regionGraph(expedition.plan.dungeonId);
  const explicitlyKnown=region.nodes.filter(n=>ctx.facts?.[`${n.id}:SURVEYED`]===true).map(n=>n.id);
  return graphPathToEntry(from,[...expedition.traveled,...explicitlyKnown],expedition.plan.useShortcut||ctx.facts?.ElevatorRepaired===true);
}
const validSim=(requested:number,current:number)=>{
  if(!Number.isSafeInteger(requested)||requested<0)throw new Error('INVALID_EXPEDITION_TIME');
  return Math.max(current,requested);
};
/**
 * Safe-return estimate from the current committed position/segment. Durations include actual
 * transit pins. If combat or an unfinished rescue controls when the departure can begin,
 * expose only known travel and explain the missing duration rather than guessing exact arrival.
 */
export function estimateReturn(expedition:Expedition,simMs:number,ctx:ExpeditionContext={}):ReturnEstimate{
  const now=validSim(simMs,expedition.at), {status,segment}=expedition;
  const outside=expedition.plan.transitMs??OUTDOOR_EDGE_MS;
  const lift=expedition.plan.useShortcut||ctx.facts?.ElevatorRepaired===true;
  if(status==='COMPLETED'||status==='SETTLING'||status==='DEPARTING')return exact(0,0,[],status!=='DEPARTING');
  if(status==='RETURNING'&&!segment)return unknown(expedition.blockedReason??'返城路線尚無法確認。');
  if(status==='RESCUING'&&expedition.nextDueMs===null)return unknown(expedition.blockedReason??'目前沒有合法救援／護送路線。');

  const ownsSegment=(status==='TRAVELING'||status==='RETURNING')&&segment!==null;
  if(ownsSegment&&segment.to==='town') {
    return exact(Math.max(0,segment.dueAt-now),0,[],status==='RETURNING');
  }
  const from=ownsSegment?segment.to:expedition.currentNodeId;
  if(from===null||from==='town')return unknown(expedition.blockedReason??'尚未確認目前位置。');
  const route=status==='RETURNING'&&ownsSegment
    ? expedition.returnPath.slice(expedition.returnIndex+1) // first remaining node is the committed segment destination
    : knownPath(expedition,from,ctx);
  if(!route||route.length===0)return unknown(expedition.blockedReason??'找不到目前已知且可通行的返城路線。');
  const traveled=new Set(expedition.traveled);
  const visiblePath=route.filter(id=>traveled.has(id)||ctx.facts?.[`${id}:DISCOVERED`]===true||ctx.facts?.[`${id}:SURVEYED`]===true);
  const travelMs=graphPathCost(route,lift)+outside+(status==='RETURNING'&&segment?Math.max(0,segment.dueAt-now):0);
  if(status==='ENCOUNTER')return unknown(expedition.blockedReason??'交戰尚未結束，不能確定何時安全脫離。',travelMs,visiblePath);
  if(status==='DISENGAGING')return unknown(expedition.blockedReason??'正在脫離危險位置，護送行程尚未確認。',travelMs,visiblePath,delta(expedition.nextDueMs,now));
  if(status==='RESCUING'){
    const waitMs=delta(expedition.nextDueMs,now);
    if(waitMs===null||ctx.protectedRouteAvailable===false)return unknown(expedition.blockedReason??'援救完成時刻尚未確認。',travelMs,visiblePath,waitMs);
    return exact(travelMs,waitMs,visiblePath,true);
  }
  if(status==='EVENT_HANDLING'){
    // The current event may open a new departure edge; existing path remains a conservative projection.
    return exact(travelMs,delta(expedition.nextDueMs,now)??0,visiblePath,false,'先完成目前作業；路線改善後重新估算。');
  }
  const waitMs=status==='TRAVELING'&&segment?Math.max(0,segment.dueAt-now):0;
  return exact(travelMs,waitMs,visiblePath,status==='RETURNING',waitMs>0?'需先抵達目前路段的下一個安全位置。':null);
}
export type ActiveExpeditionEstimate={
  minMs:number|null; maxMs:number|null; arrivalMinMs:number|null; arrivalMaxMs:number|null;
  safeReturn:ReturnEstimate; isScheduled:boolean; reason:string|null;
};
/** Continue the accepted route without predicting its hidden draws. Times are relative to simMs. */
export function estimateActiveExpedition(expedition:Expedition,simMs:number,ctx:ExpeditionContext={}):ActiveExpeditionEstimate {
  const now=validSim(simMs,expedition.at), safeReturn=estimateReturn(expedition,now,ctx);
  const {status,plan}=expedition;
  if(expedition.returnRequested||expedition.retreatLocked||status==='RETURNING'||status==='SETTLING'||status==='COMPLETED'){
    const arrival=safeReturn.remainingMs;
    const remain=arrival===null?null:status==='COMPLETED'?0:status==='SETTLING'?delta(expedition.nextDueMs,now):arrival+T.settleMs;
    return {minMs:remain,maxMs:remain,arrivalMinMs:arrival,arrivalMaxMs:arrival,safeReturn,isScheduled:safeReturn.isScheduled,reason:safeReturn.reason};
  }
  if(status==='DEPARTING'){
    const est=estimateExpedition({regionId:plan.dungeonId,targetDepth:plan.targetDepth,routePreference:plan.routePreference,
      useShortcut:plan.useShortcut,transitMs:plan.transitMs,explorationPurpose:plan.explorationPurpose,explorationPolicy:plan.explorationPolicy,fieldSkillSnapshot:plan.fieldSkillSnapshot},
      {...ctx.facts,...(plan.useShortcut?{ElevatorRepaired:true}:{})});
    const elapsed=Math.max(0,now-plan.departureSimMs);
    return {minMs:Math.max(0,est.minMs-elapsed),maxMs:Math.max(0,est.maxMs-elapsed),arrivalMinMs:Math.max(0,est.arrivalMinMs-elapsed),
      arrivalMaxMs:Math.max(0,est.arrivalMaxMs-elapsed),safeReturn,isScheduled:false,reason:null};
  }
  const nextNodes=plan.outboundNodes.slice(expedition.routeIndex), terminus=nextNodes.at(-1);
  const lift=plan.useShortcut||ctx.facts?.ElevatorRepaired===true;
  const known=[...expedition.traveled,...nextNodes, ...regionGraph(plan.dungeonId).nodes.filter(n=>ctx.facts?.[`${n.id}:SURVEYED`]===true).map(n=>n.id)];
  const finale=terminus?graphPathToEntry(terminus,known,lift):null;
  if(!terminus||!finale)return {minMs:null,maxMs:null,arrivalMinMs:null,arrivalMaxMs:null,safeReturn,isScheduled:false,reason:'終點至返城路線暫無法確認。'};
  let currentWork=0,currentWait=0;
  switch(status){
    case 'TRAVELING': currentWait=delta(expedition.segment?.dueAt??null,now)??0;
      currentWork=graphNode(nextNodes[0]!).exploreMs;break;
    case 'EXPLORING': {
      const credited=Math.max(0,Math.min(now,expedition.nextDueMs??now)-expedition.at);
      currentWork=Math.max(0,expedition.remainingNodeExploreMs-credited);
      break;
    }
    case 'ENCOUNTER': currentWork=expedition.remainingNodeExploreMs;break;
    case 'RESTING': currentWait=delta(expedition.nextDueMs,now)??0;
      currentWork=expedition.visit?expedition.remainingNodeExploreMs:graphNode(nextNodes[0]!).exploreMs;break;
    case 'EVENT_HANDLING': currentWait=delta(expedition.nextDueMs,now)??0;break;
  }
  const rest=nextNodes.slice(1).reduce((sum,id)=>sum+graphNode(id).exploreMs,0);
  const travel=graphPathCost(nextNodes,lift)+graphPathCost(finale,lift)+(plan.transitMs??OUTDOOR_EDGE_MS);
  const {battleReserveMs,restReserveMs:baseRestMs}=boundsForNodes(nextNodes);
  const restReserveMs=baseRestMs+fieldReserve(plan.fieldSkillSnapshot,expedition.fieldSkillUses);
  const arrivalMinMs=currentWait+currentWork+rest+travel;
  const arrivalMaxMs=arrivalMinMs+battleReserveMs+restReserveMs+(status==='ENCOUNTER'?planningBattleMs:0);
  return {minMs:arrivalMinMs+T.settleMs,maxMs:arrivalMaxMs+T.settleMs,arrivalMinMs,arrivalMaxMs,safeReturn,isScheduled:false,
    reason:status==='ENCOUNTER'?'正在交戰：時間區間會隨結果更新，不能視為抵達承諾。':null};
}

export type WorldTransitEstimate={at:string;next:string;progress:number;remainingMs:number};
/**
 * Project an exact overworld waypoint using the pinned edge durations. No timer, clock read, or mutation.
 * In-flight public v0.1 saves have no pinned outer legs and correctly return null.
 */
export function worldTransitAt(expedition:Expedition,simMs:number):WorldTransitEstimate|null {
  const segment=expedition.segment, legs=expedition.plan.worldLegs;
  if(!segment||!legs?.length||(segment.from!=='town'&&segment.to!=='town'))return null;
  const returning=segment.to==='town';
  const path=returning?[...legs].reverse().map(leg=>({from:leg.to,to:leg.from,ms:leg.ms})):legs;
  const now=validSim(simMs,expedition.at);
  let elapsed=Math.max(0,Math.min(segment.dueAt,now)-segment.startedAt);
  const remainingMs=Math.max(0,segment.dueAt-now);
  for(const leg of path){
    if(elapsed<leg.ms)return {at:leg.from,next:leg.to,progress:Math.floor(elapsed*100/leg.ms),remainingMs};
    elapsed-=leg.ms;
  }
  const terminal=path.at(-1)!.to;
  return {at:terminal,next:terminal,progress:100,remainingMs:0};
}
