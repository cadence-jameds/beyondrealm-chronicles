import { assertMachineId, entityId } from '../kernel/canonical';
import { deriveRng, sampleRange } from '../kernel/rng';
import { EDGES, ENTRY, LIFT, MINUTE, OUTDOOR_EDGE_MS } from './map';
import {graphEdge, graphNode, graphOutbound, graphPathCost, graphPathToEntry, regionGraph} from './regions';
import {pinFieldSkills,selectFieldSkill,fieldSkillRules} from './field-skills';
import {estimateExpedition} from './estimate';
import {EXPEDITION_TUNING as T} from './tuning';
import { RULES_VERSION } from '../rules/catalog';
import type { Encounter, EndReason, Expedition, ExpeditionContext, ExpeditionEffect, ExpeditionPlan, FactId, MonsterId, NodeId, Phase, PlanInput, Segment, Settlement, Transition, Visit, WorldFacts } from './types';

export * from './types';
export * from './map';
export * from './regions';
export * from './estimate';
export { fieldSkillRules } from './field-skills';

export { EXPEDITION_TUNING } from './tuning';

function time(n:number):number {
  if(!Number.isSafeInteger(n)||n<0) throw new Error('INVALID_EXPEDITION_TIME');
  return n;
}
function checkChoice<T extends string>(value:T, options:readonly T[], error:string):void {
  if(!options.includes(value)) throw new Error(error);
}
const has=(ctx:ExpeditionContext,key:string)=>ctx.facts?.[key]===true;
const settlementId=(s:Expedition)=>entityId(s.plan.saveId,'settlement',[s.plan.expeditionId]);
const clone=(s:Expedition): Expedition=>({...s});
const endNames: Record<EndReason,string> = {
  OBJECTIVE_DONE:'完成遠征目標',MANUAL_RETREAT:'接受安全返城請求',PARTY_MEMBER_DOWNED:'隊員倒下，停止深入',
  SUPPLY_SHORTAGE:'補給不足以安全返程',ROUTE_BLOCKED:'返城路線受阻',RESCUE_TERMINAL:'停止救援嘗試，依保護路徑撤出',
  CARGO_FULL:'背包已滿',RISK_LIMIT:'達到預先設定的健康門檻',TIME_LIMIT:'接近本趟安全時限',
};

export function makePlan(input:PlanInput,facts:WorldFacts={}):ExpeditionPlan {
  assertMachineId(input.expeditionId);
  assertMachineId(input.saveId??'prototype');
  if(!/^[a-f0-9]{64}$/.test(input.worldSeed)) throw new Error('INVALID_WORLD_SEED');
  time(input.departureSimMs);
  const region=regionGraph(input.regionId??'mine');
  if(![1,2,3,4].includes(input.targetDepth) || input.targetDepth>region.maxDepth) throw new Error('INVALID_TARGET_DEPTH');
  checkChoice(input.routePreference,['LEFT','MIDDLE','RIGHT'],'INVALID_ROUTE_PREFERENCE');
  const p=input.explorationPurpose??'EXPLORE', policy=input.explorationPolicy??'STANDARD', cargo=input.cargoPolicy??'KEEP_ALL_IF_FITS';
  checkChoice(p,['RESOURCE','EXPLORE','CHALLENGE'],'INVALID_EXPEDITION_PURPOSE');
  checkChoice(policy,['BREAKTHROUGH','STANDARD','THOROUGH'],'INVALID_EXPLORATION_POLICY');
  checkChoice(cargo,['KEEP_ALL_IF_FITS','PRIORITIZE_VALUABLE','PRIORITIZE_MISSION','RETURN_WHEN_FULL'],'INVALID_CARGO_POLICY');
  if(p==='CHALLENGE' && input.targetDepth!==region.maxDepth) throw new Error(region.id==='mine'?'CHALLENGE_REQUIRES_B4':'CHALLENGE_REQUIRES_FINAL_DEPTH');
  if(p==='CHALLENGE' && facts[region.guardianFactId]===true) throw new Error('BOSS_ALREADY_DEFEATED');
  if(input.partyCharacterIds.length<1||input.partyCharacterIds.length>5||new Set(input.partyCharacterIds).size!==input.partyCharacterIds.length||!input.partyCharacterIds.includes(input.protagonistId)) throw new Error('INVALID_EXPEDITION_PARTY');
  const formation=input.formationSnapshot??input.partyCharacterIds.map((characterId,index)=>({characterId,row:Math.floor(index/3),column:index%3}));
  if(formation.length!==input.partyCharacterIds.length||new Set(formation.map(c=>c.characterId)).size!==formation.length||new Set(formation.map(c=>`${c.row},${c.column}`)).size!==formation.length||formation.some(c=>!input.partyCharacterIds.includes(c.characterId)||![0,1,2].includes(c.row)||![0,1,2].includes(c.column))) throw new Error('INVALID_EXPEDITION_FORMATION');
  const useShortcut=input.useShortcut??false;
  if(useShortcut && (region.id!=='mine'||facts.ElevatorRepaired!==true||input.targetDepth<3)) throw new Error('ELEVATOR_NOT_AVAILABLE');
  const retreatAtHpPercent=input.retreatAtHpPercent??25;
  if(!Number.isInteger(retreatAtHpPercent)||retreatAtHpPercent<0||retreatAtHpPercent>100) throw new Error('INVALID_HP_THRESHOLD');
  const maxExpeditionMs=time(input.maxExpeditionMs??T.defaultMaxExpeditionMs);
  const transit=time(input.transitMs??OUTDOOR_EDGE_MS);
  if(transit<=0 || maxExpeditionMs<=transit*2) throw new Error('INVALID_EXPEDITION_BUDGET');
  if(input.originTownId!==undefined) assertMachineId(input.originTownId);
  if(input.worldRoute!==undefined){
    if(input.worldRoute.length<1 || input.worldRoute.length>64 || new Set(input.worldRoute).size!==input.worldRoute.length) throw new Error('INVALID_EXPEDITION_WORLD_ROUTE');
    for(const place of input.worldRoute) assertMachineId(place);
  }
  if(input.worldLegs!==undefined){
    const world=input.worldRoute;
    if(!world||world[0]!==input.originTownId||world.at(-1)!==region.id||input.worldLegs.length!==world.length-1||
      input.worldLegs.some((leg,i)=>leg.from!==world[i]||leg.to!==world[i+1]||!Number.isSafeInteger(leg.ms)||leg.ms<=0)||
      input.worldLegs.reduce((sum,leg)=>sum+leg.ms,0)!==transit) throw new Error('INVALID_EXPEDITION_WORLD_TRANSIT');
  }
  if(input.lootEdition!==undefined&&input.lootEdition!=='adventure-loot-v1') throw new Error('INVALID_EXPEDITION_LOOT_EDITION');
  const field=pinFieldSkills(input.fieldSkillSnapshot,input.partyCharacterIds);
  const route=graphOutbound(region.id,input.targetDepth,input.routePreference,p,useShortcut);
  const travel=estimateExpedition({...input,explorationPurpose:p,useShortcut},facts);
  // Legacy estimatedTravelMs omits the preparation and settlement ticks. Its persisted bytes stay intact.
  const planningBoundary=travel.outboundMs+travel.routeMs+travel.exploreMs+travel.returnMs;
  return {...input,...field,...(input.worldRoute?{worldRoute:[...input.worldRoute]}:{}),...(input.worldLegs?{worldLegs:input.worldLegs.map(leg=>({...leg}))}:{}), saveId:input.saveId??'prototype', partyCharacterIds:[...input.partyCharacterIds],
    formationSnapshot:formation.map(c=>({...c})), loadoutSnapshot:copyLists(input.loadoutSnapshot), tacticSnapshot:copyLists(input.tacticSnapshot),
    explorationPurpose:p,explorationPolicy:policy,cargoPolicy:cargo,useShortcut,supplyManifestIds:[...input.supplyManifestIds??[]],
    retreatAtHpPercent,maxExpeditionMs,dungeonId:region.id, objectiveId:p==='CHALLENGE'?`${region.id}:defeat-${region.guardian}`:`${region.id}:${p.toLowerCase()}:b${input.targetDepth}`,
    outboundNodes:route,estimatedTravelMs:planningBoundary,rulesetVersion:RULES_VERSION,contentVersion:region.contentVersion,
    rngVersion:'xoshiro128ss-v1',eventSchemaVersion:1,proficiencyTableVersion:'prototype-proficiency-v1'};
}
function copyLists(input:Readonly<Record<string,readonly string[]>>|undefined):Readonly<Record<string,readonly string[]>> {
  return Object.fromEntries(Object.entries(input??{}).map(([k,v])=>[k,[...v]]));
}
function effectId(s:Expedition,type:string,ordinal:number){
  return entityId(s.plan.saveId,type,[s.plan.expeditionId,s.transitionOrdinal,ordinal]);
}
function log(e:ExpeditionEffect[],s:Expedition,kind:Extract<ExpeditionEffect,{type:'LOG'}>['kind'],message:string){
  e.push({type:'LOG',id:entityId(s.plan.saveId,'log',[s.plan.expeditionId,++s.logOrdinal]),at:s.at,text:message,kind,nodeId:s.currentNodeId});
}
function fact(e:ExpeditionEffect[],s:Expedition,ctx:ExpeditionContext,key:FactId,nodeId:NodeId){
  if(has(ctx,key)||e.some(x=>x.type==='WORLD_FACT' && x.key===key)) return;
  e.push({type:'WORLD_FACT',id:entityId(s.plan.saveId,'world-fact',[key.toLowerCase()]),at:s.at,key,nodeId});
}
function use(e:ExpeditionEffect[],s:Expedition,itemId:'ration'|'toolkit'|'bandage'|'potion'){
  e.push({type:'USE_SUPPLY',id:effectId(s,'supply-use',e.length),at:s.at,itemId,quantity:1});
}
function recover(e:ExpeditionEffect[],s:Expedition,characterIds:readonly string[],mode:Extract<ExpeditionEffect,{type:'RECOVERY'}>['mode']){
  e.push({type:'RECOVERY',id:effectId(s,'expedition-recovery',e.length),at:s.at,characterIds:[...characterIds],mode});
}
function setAt(s:Expedition,now:number){
  time(now);
  if(now<s.at) throw new Error('EXPEDITION_TIME_REGRESSION');
  s.at=now;
  s.transitionOrdinal++;
}
function schedule(s:Expedition,status:Phase,delay:number){
  if(!Number.isSafeInteger(delay)||delay<=0) throw new Error('NONPOSITIVE_EXPEDITION_DURATION');
  s.status=status;
  s.nextDueMs=time(s.at+delay);
  s.latestDueOrdinal++;
}
export function depart(plan:ExpeditionPlan):Expedition {
  return {plan,status:'DEPARTING',at:plan.departureSimMs,nextDueMs:time(plan.departureSimMs+T.earliestDepartureMs),
    currentNodeId:null,currentEdgeId:null,segment:null,routeIndex:0,returnPath:[],returnIndex:0,
    nodeVisitId:null,remainingNodeExploreMs:0,visit:null,visitCount:0,traveled:[],surveyed:[],pendingEncounterIds:[],
    activeEncounter:null,resolvedOccurrenceIds:[],visitedEventAttemptIds:[],mechanism:null,returnRequested:false,returnRequestId:null,
    blockedReason:null,retreatLocked:false,firstDownedCharacterId:null,downedAtSimMs:null,downedRecords:[],
    abortReason:null,endReason:null,settlementId:null,termination:'RETURNED_SAFE',objectiveMet:false,
    cargoItemIds:[],latestDueOrdinal:0,transitionOrdinal:0,logOrdinal:0,restCount:0,potionUses:0,restMode:null,lastRationAt:plan.departureSimMs};
}
function move(s:Expedition,e:ExpeditionEffect[],from:Segment['from'],to:Segment['to'],returning:boolean,lift:boolean){
  const graph=regionGraph(s.plan.dungeonId);
  const edge=from!=='town'&&to!=='town'?graphEdge(from,to,lift):null;
  if(from!=='town'&&to!=='town'&&!edge) throw new Error('INVALID_MINE_EDGE');
  if((from==='town'&&to!==graph.entry)||(to==='town'&&from!==graph.entry)) throw new Error('INVALID_OUTDOOR_EDGE');
  const timeMs=edge?.moveTimeMs??s.plan.transitMs??OUTDOOR_EDGE_MS;
  schedule(s,returning?'RETURNING':'TRAVELING',timeMs);
  s.currentEdgeId=edge?.id??`${graph.id}.edge:town:n01`;
  s.segment={edgeId:s.currentEdgeId,from,to,startedAt:s.at,dueAt:s.nextDueMs!};
  log(e,s,'travel',`${returning?'返城途中':'前往'}：${to==='town'?'城鎮':graphNode(to).name}`);
}
function progressAt(s:Expedition,now:number){
  if(s.status!=='EXPLORING'||!s.visit||s.nextDueMs===null) return;
  const worked=Math.max(0,Math.min(now,s.nextDueMs)-s.at);
  if(worked===0) return;
  s.visit={...s.visit,elapsedMs:s.visit.elapsedMs+worked};
  s.remainingNodeExploreMs=Math.max(0,s.visit.durationMs-s.visit.elapsedMs);
}
function planVisit(s:Expedition,nodeId:NodeId,ctx:ExpeditionContext):Visit{
  const graph=regionGraph(s.plan.dungeonId),legacy=graph.id==='mine';
  const node=graphNode(nodeId), isBoss=nodeId===graph.guardianNodeId&&!has(ctx,graph.guardianFactId);
  const id=entityId(s.plan.saveId,'node-visit',[s.plan.expeditionId,++s.visitCount,nodeId]);
  const encounterOrdinal=1;
  const occurrenceId=entityId(s.plan.saveId,'encounter',[id,encounterOrdinal]);
  const rng=deriveRng(s.plan.worldSeed,'expedition-explore',occurrenceId,`${graph.id}-hazard`);
  const initial=[...rng.state];
  const canBattle=nodeId!==graph.entry&&nodeId!==graph.guardianNodeId;
  const p=(legacy ? (T.ordinaryEncounterPercentByDepth[node.depth]??0) : graph.hazardPercent+12*(node.depth-1))+(s.plan.explorationPolicy==='BREAKTHROUGH'?-10:s.plan.explorationPolicy==='THOROUGH'?10:0);
  const happens=canBattle && (sampleRange(rng,100)<p||nodeId===`${graph.id}.n02`);
  let encounter:Encounter|null=null;
  if(isBoss||happens){
    const monster:MonsterId=isBoss?graph.guardian:legacy?((nodeId==='mine.n08'||nodeId==='mine.n11')?'bat':node.depth>=3?'beetle':'rat'):
      node.branch==='LEFT'?graph.ordinary[0]:node.branch==='MIDDLE'?graph.ordinary[1]:node.branch==='RIGHT'?graph.ordinary[2]:graph.ordinary[sampleRange(rng,3) as 0|1|2];
    const count=isBoss ? 1 : legacy ? (node.depth===1?1:2)+sampleRange(rng,node.depth===1?2:3) : (node.depth<=2?1:2)+sampleRange(rng,2);
    // Store the exact planned exploration work anchor, not a per-frame roll.
    const plannedExploreMs=Math.max(1000, Math.floor(node.exploreMs*(isBoss?68:25+sampleRange(rng,36))/100));
    encounter={id:occurrenceId,nodeId,nodeVisitId:id,ordinal:encounterOrdinal,monster,count,isBoss,seed:sampleRange(deriveRng(s.plan.worldSeed,'combat',occurrenceId,'battle-seed'),0x100000000),plannedExploreMs};
  }
  return {id,nodeId,elapsedMs:0,durationMs:node.exploreMs,encounterOrdinal:encounter?encounterOrdinal:0,encounter,rng:{initial,state:[...rng.state],drawCounter:rng.drawCounter}};
}
function startExplore(s:Expedition,e:ExpeditionEffect[],ctx:ExpeditionContext,nodeId:NodeId){
  const name=graphNode(nodeId).name;
  const visit=planVisit(s,nodeId,ctx);
  s.visit=visit;
  s.nodeVisitId=visit.id;
  s.remainingNodeExploreMs=visit.durationMs;
  s.pendingEncounterIds=visit.encounter?[visit.encounter.id]:[];
  schedule(s,'EXPLORING',visit.encounter?.plannedExploreMs??visit.durationMs);
  log(e,s,'explore',`開始勘查${name}。`);
}
function endIntent(s:Expedition,e:ExpeditionEffect[],reason:EndReason){
  if(s.returnRequested && s.abortReason && reason!=='PARTY_MEMBER_DOWNED' && reason!=='RESCUE_TERMINAL') return;
  s.returnRequested=true;
  if(!s.retreatLocked||reason==='PARTY_MEMBER_DOWNED'||reason==='RESCUE_TERMINAL') s.abortReason=reason;
  log(e,s,'safety',`${endNames[reason]}。`);
}
function routeKnown(s:Expedition,ctx:ExpeditionContext){
  const g=regionGraph(s.plan.dungeonId);
  const ids=g.id==='mine'?EDGES.flatMap(edge=>[edge.a,edge.b]):g.nodes.map(n=>n.id);
  return [...s.traveled,...ids.filter(nodeId=>has(ctx,`${nodeId}:SURVEYED`))];
}
function rtnRoute(s:Expedition,ctx:ExpeditionContext,from:NodeId){
  return graphPathToEntry(from,routeKnown(s,ctx),!!s.plan.useShortcut||has(ctx,'ElevatorRepaired'));
}
function beginReturn(s:Expedition,e:ExpeditionEffect[],ctx:ExpeditionContext){
  s.pendingEncounterIds=[];
  s.restMode=null;
  s.visit=null;
  s.nodeVisitId=null;
  s.remainingNodeExploreMs=0;
  s.blockedReason=null;
  if(s.currentNodeId===null){
    // Still at town if departure had not begun. Settle with no travel credit.
    schedule(s,'SETTLING',T.settleMs);
    return;
  }
  const path=rtnRoute(s,ctx,s.currentNodeId);
  if(!path){ s.blockedReason='找不到已知且可通行的返城路線。'; s.status='RETURNING'; s.nextDueMs=null; return; }
  s.returnPath=path;
  s.returnIndex=0;
  const target=path[1]??'town';
  move(s,e,s.currentNodeId,target,true,s.plan.useShortcut||has(ctx,'ElevatorRepaired'));
}
function safety(s:Expedition,ctx:ExpeditionContext):EndReason|null{
  if(s.returnRequested) return s.abortReason??'MANUAL_RETREAT';
  if(s.retreatLocked) return 'PARTY_MEMBER_DOWNED';
  if(ctx.cargoFull && s.plan.cargoPolicy==='RETURN_WHEN_FULL') return 'CARGO_FULL';
  if(ctx.hpPercent!==undefined && ctx.hpPercent<=s.plan.retreatAtHpPercent) return 'RISK_LIMIT';
  const cur=s.currentNodeId;
  const path=cur?rtnRoute(s,ctx,cur):[];
  if(cur && !path) return 'ROUTE_BLOCKED';
  const safeDuration=(path?graphPathCost(path,s.plan.useShortcut||has(ctx,'ElevatorRepaired')):0)+(s.plan.transitMs??OUTDOOR_EDGE_MS);
  const nextNode=s.plan.outboundNodes[s.routeIndex+1];
  const outboundDuration=nextNode&&cur ? (graphEdge(cur,nextNode,s.plan.useShortcut||has(ctx,'ElevatorRepaired'))?.moveTimeMs??0) : 0;
  const reserveDuration=safeDuration+outboundDuration*2+(nextNode?graphNode(nextNode).exploreMs:0);
  if(s.at-s.plan.departureSimMs+reserveDuration>s.plan.maxExpeditionMs) return 'TIME_LIMIT';
  if(ctx.rations!==undefined&&ctx.rations<Math.floor((s.at-s.lastRationAt+reserveDuration)/T.rationIntervalMs)) return 'SUPPLY_SHORTAGE';
  return null;
}
function continueOutbound(s:Expedition,e:ExpeditionEffect[],ctx:ExpeditionContext){
  const next=s.plan.outboundNodes[s.routeIndex+1];
  const now=s.currentNodeId;
  if(!next||!now){
    const guard=regionGraph(s.plan.dungeonId).guardianFactId;
    const bossThisTrip=s.resolvedOccurrenceIds.length>0&&e.some(x=>x.type==='WORLD_FACT'&&x.key===guard);
    s.objectiveMet=s.plan.explorationPurpose!=='CHALLENGE'||bossThisTrip||has(ctx,guard);
    endIntent(s,e,s.objectiveMet?'OBJECTIVE_DONE':'ROUTE_BLOCKED');
    beginReturn(s,e,ctx);
    return;
  }
  const reason=safety(s,ctx);
  if(reason){endIntent(s,e,reason);beginReturn(s,e,ctx);return;}
  s.routeIndex++;
  move(s,e,now,next,false,s.plan.useShortcut||has(ctx,'ElevatorRepaired'));
}
function finishSurvey(s:Expedition,e:ExpeditionEffect[],ctx:ExpeditionContext,workReductionMs=0){
  const work=(ms:number)=>Math.max(1000,ms-workReductionMs);
  const id=s.currentNodeId;
  if(id===null) throw new Error('EXPEDITION_NODE_REQUIRED');
  s.surveyed=[...s.surveyed,id];
  s.remainingNodeExploreMs=0;
  fact(e,s,ctx,`${id}:SURVEYED`,id);
  log(e,s,'explore',`完成${graphNode(id).name}的勘查。`);
  if(s.plan.dungeonId!=='mine'){
    const region=regionGraph(s.plan.dungeonId), node=graphNode(id);
    if(node.note){fact(e,s,ctx,`${id}:CLUE_CONFIRMED`,id);log(e,s,'fact',node.note);}
    if(node.surveyDrop){
      const visit=s.nodeVisitId??s.plan.expeditionId;
      e.push({type:'DROP',id:entityId(s.plan.saveId,'drop',[visit,'region-survey']),at:s.at,occurrenceId:visit,itemId:region.dropId,quantity:s.plan.explorationPurpose==='RESOURCE'?2:1});
    }
    if(id===`${region.id}.n07`) fact(e,s,ctx,`${id}:COMPLETED`,id);
    if(id==='ruins.n04'&&!has(ctx,'ruins.n04:COMPLETED')){
      if((ctx.toolkits??0)>0){
        use(e,s,'toolkit');
        s.mechanism='EXAMINE_BELL_WITH_TOOL';
        schedule(s,'EVENT_HANDLING',work(T.bellInvestigationMs));
        s.visitedEventAttemptIds=[...s.visitedEventAttemptIds,entityId(s.plan.saveId,'mechanism-attempt',[s.plan.expeditionId,id,s.mechanism])];
        log(e,s,'explore','裝上墊片，打開卡死的鐘匣；先完成記錄，避免啟動守衛。');
        return;
      }
      log(e,s,'fact','鐘匣的銷釘已卡住；沒有工具時只能抄錄外殼，不妨礙通過石室。');
    }
    continueOutbound(s,e,ctx);
    return;
  }
  if(id==='mine.n07'||id==='mine.n11'){
    fact(e,s,ctx,`${id}:CLUE_CONFIRMED`,id);
    log(e,s,'fact',id==='mine.n07'?'從舊礦帳辨認出升降梯的維修記號。':'甲殼碎片格外巨大，前方是巨甲蟲巢穴。');
  }
  if(id==='mine.n04'||id==='mine.n05'){
    const ore=s.nodeVisitId??s.plan.expeditionId;
    e.push({type:'DROP',id:entityId(s.plan.saveId,'drop',[ore,'surveyor-ore']),at:s.at,occurrenceId:ore,itemId:'copper-ore',quantity:(id==='mine.n05'?2:1)+(s.plan.explorationPurpose==='RESOURCE'?1:0)});
  }
  if((id==='mine.n06'&&!has(ctx,`${id}:COMPLETED`))||(id===LIFT&&!has(ctx,'ElevatorRepaired'))){
    const hasTool=(ctx.toolkits??0)>0;
    if(id==='mine.n06'){
      s.mechanism=hasTool?'CLEAR_WITH_TOOLS':'CLEAR_BY_HAND';
      if(hasTool) use(e,s,'toolkit');
      schedule(s,'EVENT_HANDLING',work(hasTool?T.clearToolsMs:T.clearHandsMs));
      log(e,s,'explore',hasTool?'以工具清理坍塌礦道。':'嘗試徒手移開鬆動木材。');
    }else{
      s.mechanism=hasTool?'REPAIR_WITH_TOOLS':ctx.engineerAvailable?'REPAIR_ASSISTED':'INSPECT';
      if(hasTool) use(e,s,'toolkit');
      schedule(s,'EVENT_HANDLING',work(hasTool?T.liftToolRepairMs:ctx.engineerAvailable?T.liftAssistedRepairMs:T.liftInspectMs));
      log(e,s,'explore',s.mechanism==='INSPECT'?'檢查升降機，記下缺少的修理工具。':'開始修理升降機。');
    }
    s.visitedEventAttemptIds=[...s.visitedEventAttemptIds,entityId(s.plan.saveId,'mechanism-attempt',[s.plan.expeditionId,id,s.mechanism])];
    return;
  }
  continueOutbound(s,e,ctx);
}
function settle(s:Expedition,e:ExpeditionEffect[],ctx:ExpeditionContext){
  const id=settlementId(s), endReason=s.abortReason??'OBJECTIVE_DONE';
  const outcome=s.objectiveMet&&!s.retreatLocked?'FULL_SUCCESS':s.surveyed.length>0||s.resolvedOccurrenceIds.length>0?'PARTIAL_SUCCESS':'FAILED_RETREAT';
  const unresolved:string[]=[];
  const g=regionGraph(s.plan.dungeonId);
  if(g.id==='mine'){
    if(!has(ctx,'ElevatorRepaired')&&has(ctx,`${LIFT}:DISCOVERED`)) unresolved.push('mine:repair-elevator');
    if(!has(ctx,'BossFirstDefeated')&&has(ctx,`mine.n11:DISCOVERED`)) unresolved.push('mine:defeat-queen');
  }else if(!has(ctx,g.guardianFactId)&&has(ctx,`${g.id}.n04:CLUE_CONFIRMED`)) unresolved.push(`${g.id}:defeat-${g.guardian}`);
  s.status='COMPLETED';
  s.nextDueMs=null;
  s.currentEdgeId=null;
  s.segment=null;
  s.currentNodeId=null;
  s.settlementId=id;
  s.endReason=endReason;
  s.downedRecords=s.downedRecords.map(record=>record.rescueStatus==='MISSING'||record.rescueStatus==='FAILED'?record:{...record,rescueStatus:'RETURNED'});
  const summary:Settlement={expeditionId:s.plan.expeditionId,settlementId:id,termination:s.termination,endReason,outcome,
    elapsedMs:s.at-s.plan.departureSimMs,partyCharacterIds:s.plan.partyCharacterIds,traveled:s.traveled,surveyed:s.surveyed,downedRecords:s.downedRecords,
    ...(s.plan.regionId?{regionId:s.plan.regionId}:{}),...(s.plan.originTownId?{originTownId:s.plan.originTownId}:{}),
    cargoDisposition:s.termination==='PROTAGONIST_PROTECTED_RECOVERY'?'LOSE_UNPROTECTED':'RETURN',nextUnresolvedObjectiveIds:unresolved};
  e.push({type:'SETTLE',at:s.at,settlement:summary});
}
/** Pure next-event reducer. Stops at a battle to allow authoritative action events to drive it. */
export function advance(state:Expedition,throughMs:number,ctx:ExpeditionContext={}):Transition{
  time(throughMs);
  if(throughMs<state.at) throw new Error('EXPEDITION_TIME_REGRESSION');
  const due=state.nextDueMs;
  const e:ExpeditionEffect[]=[];
  if(due===null||due>throughMs) return {state,effects:e};
  const s=clone(state);
  progressAt(s,due);
  setAt(s,due);
  // Supplies use the same committed elapsed time for uninterrupted and resumed play.
  const active=s.status==='TRAVELING'||s.status==='EXPLORING'||s.status==='RESTING'||s.status==='RETURNING';
  const intervals=Math.min(Math.floor((s.at-s.lastRationAt)/T.rationIntervalMs),ctx.rations??0);
  if(active&&intervals>0){
    for(let i=0;i<intervals;i++) use(e,s,'ration');
    s.lastRationAt+=intervals*T.rationIntervalMs;
    log(e,s,'supply',`消耗 ${intervals} 份行軍口糧。`);
  }
  const afterRations=ctx.rations===undefined?ctx:{...ctx,rations:ctx.rations-(active?intervals:0)};
  const region=regionGraph(s.plan.dungeonId);
  switch(s.status){
    case 'DEPARTING': move(s,e,'town',region.entry,false,false);break;
    case 'TRAVELING':
    case 'RETURNING': {
      const returning=s.status==='RETURNING', segment=s.segment;
      if(!segment||segment.dueAt!==due) throw new Error('EXPEDITION_EDGE_NOT_DUE');
      s.segment=null;
      s.currentEdgeId=null;
      if(segment.to==='town'){s.currentNodeId=null; schedule(s,'SETTLING',T.settleMs);break;}
      s.currentNodeId=segment.to;
      if(s.retreatLocked&&s.downedRecords.some(r=>r.rescueStatus==='WAITING_RESCUE')){
        schedule(s,'DISENGAGING',T.disengageMs);
        break;
      }
      if(returning){
        s.returnIndex++;
        log(e,s,'travel',`撤回${graphNode(segment.to).name}。`);
        move(s,e,segment.to,s.returnPath[s.returnIndex+1]??'town',true,s.plan.useShortcut||has(ctx,'ElevatorRepaired'));
      }else{
        s.traveled=[...s.traveled,segment.to];
        fact(e,s,ctx,`${segment.to}:DISCOVERED`,segment.to);
        if(segment.to==='mine.n03'){
          for(const branch of ['mine.n04','mine.n06','mine.n08'] as const) fact(e,s,ctx,`${branch}:DISCOVERED`,branch);
          fact(e,s,ctx,'mine.n03:CLUE_CONFIRMED','mine.n03');
        }else if(region.id!=='mine'&&segment.to===`${region.id}.n02`){
          for(const branch of region.nodes.filter(n=>n.depth===2)) fact(e,s,ctx,`${branch.id}:DISCOVERED`,branch.id);
        }
        const mayProceed=safety(s,afterRations);
        if(mayProceed && (mayProceed!=='TIME_LIMIT'||s.returnRequested||s.at-s.plan.departureSimMs+graphNode(segment.to).exploreMs>=s.plan.maxExpeditionMs)){
          endIntent(s,e,mayProceed);
          beginReturn(s,e,afterRations);
        }else if((segment.to===ENTRY||segment.to==='mine.n03'||graphNode(segment.to).restSite)&&ctx.mpPercent!==undefined&&ctx.mpPercent<25&&s.restCount<1&&!ctx.rested){
          s.restCount++;
          s.restMode='REST';
          schedule(s,'RESTING',T.safeRestMs);
          log(e,s,'safety','在安全角落短暫休整，不再反覆停留。');
        }else{
          recover(e,s,s.plan.partyCharacterIds,'FIELD_MP');
          startExplore(s,e,afterRations,segment.to);
        }
      }
      break;
    }
    case 'RESTING':
      if(!s.currentNodeId) throw new Error('EXPEDITION_NODE_REQUIRED');
      if(s.restMode===null) throw new Error('EXPEDITION_REST_MODE_REQUIRED');
      recover(e,s,s.plan.partyCharacterIds,s.restMode);
      s.restMode=null;
      if(s.returnRequested||s.retreatLocked) beginReturn(s,e,afterRations);
      else if(s.visit) schedule(s,'EXPLORING',s.remainingNodeExploreMs);
      else startExplore(s,e,afterRations,s.currentNodeId);
      break;
    case 'EXPLORING': {
      if(s.returnRequested||s.retreatLocked){beginReturn(s,e,afterRations);break;}
      const encounter=s.visit?.encounter;
      if(encounter&&s.pendingEncounterIds.includes(encounter.id)&&!s.resolvedOccurrenceIds.includes(encounter.id)){
        s.activeEncounter=encounter;
        s.pendingEncounterIds=s.pendingEncounterIds.filter(id=>id!==encounter.id);
        s.status='ENCOUNTER'; s.nextDueMs=null;
        log(e,s,'battle',encounter.isBoss?`遇到${region.guardianName}。`:'隊伍遭遇魔物，勘查暫停。');
        e.push({type:'START_BATTLE',at:s.at,encounter});
      }else{
        if(s.remainingNodeExploreMs!==0) throw new Error('EXPEDITION_EXPLORE_INCOMPLETE');
        const field=selectFieldSkill(s,afterRations);
        if(field){
          const {action,rule}=field;
          // If the new timed work would run past the expedition's outbound safety budget, do not start it.
          if(s.at-s.plan.departureSimMs+rule.seconds*1000<s.plan.maxExpeditionMs){
            s.fieldAction=action;
            s.fieldSkillUses=[...(s.fieldSkillUses??[]),action.skillId];
            e.push({type:'FIELD_SKILL_COST',id:entityId(s.plan.saveId,'field-skill-cost',[action.id]),at:s.at,characterId:action.characterId,skillId:action.skillId,mp:rule.mp});
            log(e,s,'explore',`開始施放「${rule.name}」，消耗 ${rule.mp} MP，預計 ${rule.seconds} 秒。`);
            schedule(s,'EVENT_HANDLING',rule.seconds*1000);
            break;
          }
        }
        finishSurvey(s,e,afterRations);
      }
      break;
    }
    case 'EVENT_HANDLING': {
      if(s.fieldAction){
        const action=s.fieldAction, rule=fieldSkillRules[action.skillId];
        delete s.fieldAction;
        const caster=ctx.fieldCasters?.find(c=>c.characterId===action.characterId);
        if(s.returnRequested||s.retreatLocked){beginReturn(s,e,afterRations);break;}
        if(!rule||!caster||caster.hp===0){finishSurvey(s,e,afterRations);break;}
        e.push({type:'FIELD_SKILL_COMPLETE',id:action.id,at:s.at,characterId:action.characterId,skillId:action.skillId,domain:rule.domain,
          ...(rule.benefit==='HP'?{restoreHP:rule.amount}:{}),...(rule.benefit==='MP'?{restoreMP:rule.amount}:{})});
        log(e,s,'explore',`完成「${rule.name}」。${rule.summary}`);
        if(rule.benefit==='CLUE')fact(e,s,ctx,`${action.nodeId}:CLUE_CONFIRMED`,action.nodeId);
        if(rule.benefit==='ADJACENT_DISCOVERY')for(const target of action.discovered)fact(e,s,ctx,`${target}:DISCOVERED`,target);
        if(rule.benefit==='EXTRA_RESOURCE'&&!ctx.cargoFull)e.push({type:'DROP',id:entityId(s.plan.saveId,'field-skill-drop',[action.id]),at:s.at,occurrenceId:action.id,itemId:region.id==='mine'?'copper-ore':region.dropId,quantity:rule.amount});
        finishSurvey(s,e,afterRations,rule.benefit==='SHORTER_WORK'?rule.amount:0);
        break;
      }
      const id=s.currentNodeId;
      if(id===null||!s.mechanism) throw new Error('UNKNOWN_MINE_MECHANISM');
      if(s.mechanism==='EXAMINE_BELL_WITH_TOOL'){
        fact(e,s,ctx,`${id}:COMPLETED`,id);
        log(e,s,'fact','鐘匣的內銘已完整抄錄，收好工具並讓機關保持靜止。');
      }else if(s.mechanism==='INSPECT'){
        fact(e,s,ctx,`${id}:CLUE_CONFIRMED`,id);
        log(e,s,'fact','升降井的路徑可辨識；帶修理工具或找熟悉機械的夥伴再來。');
      }else if(s.mechanism==='REPAIR_WITH_TOOLS'||s.mechanism==='REPAIR_ASSISTED'){
        fact(e,s,ctx,`${id}:COMPLETED`,id);
        fact(e,s,ctx,'ElevatorRepaired',id);
        log(e,s,'fact','舊升降梯已恢復，入口與升降井之間開通了實體捷徑。');
      }else if(s.mechanism==='CLEAR_BY_HAND'){
        fact(e,s,ctx,`${id}:CLUE_CONFIRMED`,id);
        log(e,s,'fact','徒手作業未能清走主梁；辨認出局部可通行的繞道。');
      }else{
        fact(e,s,ctx,`${id}:COMPLETED`,id);
        log(e,s,'fact','固定並移開了堵住礦道的木梁。');
      }
      const context=e.some(x=>x.type==='WORLD_FACT'&&x.key==='ElevatorRepaired') ? {...afterRations,facts:{...ctx.facts,ElevatorRepaired:true}} : afterRations;
      s.mechanism=null;
      if(s.returnRequested||s.retreatLocked) beginReturn(s,e,context);
      else continueOutbound(s,e,context);
      break;
    }
    case 'DISENGAGING':
      if(s.termination==='PROTAGONIST_PROTECTED_RECOVERY'){
        if(ctx.protectedRouteAvailable===false){
          s.status='RESCUING'; s.nextDueMs=null; s.blockedReason='缺少可驗證的主角保護返程路線。';break;
        }
        schedule(s,'RESCUING',T.protectedMusterMs);
        log(e,s,'safety','撤離能力不足；主角在原地保護休整後再沿來路返城。');
      }else if(!s.downedRecords.some(r=>r.rescueStatus==='WAITING_RESCUE')){
        beginReturn(s,e,afterRations);
      }else{
        if((ctx.bandages??0)>0) use(e,s,'bandage');
        s.downedRecords=s.downedRecords.map(r=>r.rescueStatus==='WAITING_RESCUE'?{...r,rescueStatus:'STABILIZING'}:r);
        schedule(s,'RESCUING',T.rescueMs);
        log(e,s,'safety','隊伍進行緊急救援，不能繼續深入。');
      }
      break;
    case 'RESCUING':
      if(s.termination==='PROTAGONIST_PROTECTED_RECOVERY'){
        recover(e,s,[s.plan.protagonistId],'PROTECTED');
        s.downedRecords=s.downedRecords.map(r=>r.characterId===s.plan.protagonistId?{...r,rescueStatus:'EVACUATING'}:{...r,rescueStatus:'MISSING'});
      }else{
        const downed=s.downedRecords.filter(r=>r.rescueStatus==='STABILIZING'||r.rescueStatus==='WAITING_RESCUE').map(r=>r.characterId);
        if(downed.length) recover(e,s,downed,'STABILIZE');
        s.downedRecords=s.downedRecords.map(r=>r.rescueStatus==='STABILIZING'||r.rescueStatus==='WAITING_RESCUE'?{...r,rescueStatus:'EVACUATING'}:r);
      }
      beginReturn(s,e,afterRations);
      break;
    case 'SETTLING': settle(s,e,ctx);break;
    default: throw new Error('UNEXPECTED_EXPEDITION_DUE_STATE');
  }
  return {state:s,effects:e};
}

export function requestReturn(state:Expedition,now:number,intentId:string,ctx:ExpeditionContext={}):Transition{
  if(state.status==='SETTLING'||state.status==='COMPLETED') throw new Error('EXPEDITION_ALREADY_RETURNED');
  if(state.retreatLocked||state.returnRequested) return {state,effects:[]};
  if(state.nextDueMs!==null&&state.nextDueMs<=now) throw new Error('UNPROCESSED_EXPEDITION_EVENT');
  const s=clone(state),effects:ExpeditionEffect[]=[];
  progressAt(s,now);
  setAt(s,now);
  endIntent(s,effects,'MANUAL_RETREAT');
  s.returnRequestId=intentId;
  if(s.status==='TRAVELING'||s.status==='ENCOUNTER'||s.status==='EVENT_HANDLING'){
    s.blockedReason=s.status==='TRAVELING'?'抵達安全節點後開始返程。':s.status==='ENCOUNTER'?'正在交戰，等待合法脫離。':'作業結束後開始返程。';
  }else{
    beginReturn(s,effects,ctx);
  }
  return {state:s,effects};
}

/** Call in the same commit as the damage and individual injury records, not after settlement. */
export function forceDowned(state:Expedition,now:number,characterIds:readonly string[],ctx:ExpeditionContext={}):Transition{
  if(state.status==='SETTLING'||state.status==='COMPLETED') throw new Error('EXPEDITION_ALREADY_RETURNED');
  const ids=[...new Set(characterIds)];
  if(ids.length===0||ids.some(id=>!state.plan.partyCharacterIds.includes(id))) throw new Error('INVALID_DOWNED_PARTICIPANTS');
  const fresh=ids.filter(id=>!state.downedRecords.some(r=>r.characterId===id&&r.at===now));
  if(fresh.length===0) return {state,effects:[]};
  const s=clone(state),effects:ExpeditionEffect[]=[];
  progressAt(s,now);
  setAt(s,now);
  const first=!s.retreatLocked;
  if(first){
    s.retreatLocked=true;s.firstDownedCharacterId=fresh[0]!;s.downedAtSimMs=now;
    endIntent(s,effects,'PARTY_MEMBER_DOWNED');
  }
  s.downedRecords=[...s.downedRecords,...fresh.map(characterId=>({characterId,at:now,rescueStatus:'WAITING_RESCUE' as const}))];
  if(s.termination!=='PROTAGONIST_PROTECTED_RECOVERY') s.termination='RETURNED_WITH_INJURIES_OR_LOSS';
  if(ctx.unableToEscape) s.termination='PROTAGONIST_PROTECTED_RECOVERY';
  effects.push({type:'DOWNS',id:entityId(s.plan.saveId,'downed-record',[s.plan.expeditionId,s.transitionOrdinal]),at:now,characterIds:fresh,first});
  if(s.status==='TRAVELING'||s.status==='RETURNING'){
    // Finish the already started physical segment before changing course.
    s.blockedReason='已鎖定強制撤離，在此路段抵達後開始救援。';
  }else if(s.status==='ENCOUNTER'){
    s.blockedReason='已鎖定撤離；交戰中只執行必要掩護與救援。';
  }else if(s.status!=='RESCUING'&&s.status!=='DISENGAGING'){
    delete s.fieldAction;
    schedule(s,'DISENGAGING',T.disengageMs);
  }
  return {state:s,effects};
}

export function finishBattle(state:Expedition,now:number,outcome:'WON'|'RETREAT'|'PROTECTED_RECOVERY',ctx:ExpeditionContext={}):Transition{
  if(state.status!=='ENCOUNTER'||!state.activeEncounter){
    if(state.activeEncounter===null&&state.resolvedOccurrenceIds.length) return {state,effects:[]};
    throw new Error('NO_ACTIVE_EXPEDITION_ENCOUNTER');
  }
  const encounter=state.activeEncounter,s=clone(state),effects:ExpeditionEffect[]=[];
  if(s.resolvedOccurrenceIds.includes(encounter.id)) return {state,effects:[]};
  setAt(s,now);
  s.activeEncounter=null;
  s.resolvedOccurrenceIds=[...s.resolvedOccurrenceIds,encounter.id];
  s.blockedReason=null;
  const g=regionGraph(s.plan.dungeonId);
  if(outcome==='WON'){
    log(effects,s,'battle','隊伍結束交戰。');
    if(encounter.isBoss&&!has(ctx,g.guardianFactId)){
      fact(effects,s,ctx,g.guardianFactId,g.guardianNodeId);
      fact(effects,s,ctx,`${g.guardianNodeId}:COMPLETED`,g.guardianNodeId);
      if(s.plan.explorationPurpose==='CHALLENGE') s.objectiveMet=true;
      log(effects,s,'fact',`首次擊敗${g.guardianName}，永久記錄已確認。`);
    }
    if(!s.retreatLocked&&!s.returnRequested){
      effects.push({type:'DROP',
        id:entityId(s.plan.saveId,'drop',[encounter.id,1]),
        at:now,occurrenceId:encounter.id,
        itemId:g.id!=='mine'?g.dropId:encounter.isBoss?'chitin':encounter.monster==='rat'?'mine-tag':encounter.monster==='beetle'?'chitin':'copper-ore',
        quantity:encounter.isBoss?3:1});
    }
  }
  if(outcome==='PROTECTED_RECOVERY'){
    s.termination='PROTAGONIST_PROTECTED_RECOVERY';
    endIntent(s,effects,'RESCUE_TERMINAL');
    schedule(s,'DISENGAGING',T.disengageMs);
  }else if(s.retreatLocked){
    // G05 only emits RETREAT after every waiting rescue has been adjudicated.
    // Keep the injured party moving together, without a second healing award or kit debit.
    if(outcome==='RETREAT') s.downedRecords=s.downedRecords.map(r=>r.rescueStatus==='WAITING_RESCUE'?{...r,rescueStatus:'ESCORT_REQUIRED'}:r);
    schedule(s,'DISENGAGING',T.disengageMs);
  }else if(outcome==='RETREAT'||s.returnRequested){
    if(!s.returnRequested) endIntent(s,effects,'RISK_LIMIT');
    beginReturn(s,effects,ctx);
  }else{
    if(!s.visit) throw new Error('MISSING_INTERRUPTED_VISIT');
    const healthRisk=ctx.hpPercent!==undefined && ctx.hpPercent<=s.plan.retreatAtHpPercent;
    const cargoLimit=ctx.cargoFull===true && s.plan.cargoPolicy==='RETURN_WHEN_FULL';
    if(healthRisk||cargoLimit){
      endIntent(s,effects,healthRisk?'RISK_LIMIT':'CARGO_FULL');
      beginReturn(s,effects,ctx);
    }else if((ctx.potions??0)>0&&s.potionUses<T.maxPotionUses&&ctx.hpPercent!==undefined&&ctx.hpPercent<T.potionHpTriggerPercent){
      // Settled victory made this position temporarily safe. Prepare and consume
      // once, then apply recovery only at the positive-time resolution.
      use(effects,s,'potion');
      s.potionUses++;
      s.restMode='POTION';
      schedule(s,'RESTING',T.potionUseMs);
      log(effects,s,'supply','隊伍暫停勘查，使用一瓶回復藥水。');
    }else{
      schedule(s,'EXPLORING',s.remainingNodeExploreMs);
      log(effects,s,'explore','恢復原本的勘查進度。');
    }
  }
  return {state:s,effects};
}
