import type {Timeline} from '../kernel';
import {estimateActiveExpedition,estimateExpedition,graphNode,graphOutbound} from '../expedition';
import type {Depth,Policy,Purpose,RoutePreference} from '../expedition';
import type {UiArgs,UiDurationRange,UiPlanPreview,UiTripTiming} from '../ui/model';
import {ITEMS} from './content';
import {context,projectedCapacity,fieldSkillsFor,ADVENTURE_EDITION} from './simulation';
import {available,currentTown,townCount,type Game} from './town';
import {findWorldRoute,isRegion,REGIONAL_INFO,worldNode} from './world';
export const range=(minMs:number,maxMs=minMs):UiDurationRange=>({minMs,maxMs});
const localAt=(t:Timeline<Game>,simMs:number)=>t.trustedWallUtcMs+(simMs-t.admittedTargetSimMs);
export function timing(t:Timeline<Game>):{timing:UiTripTiming;path:string[]}{
 const g=t.domain,x=g.active;
 if(!x)return {timing:{},path:[]};
 const estimate=estimateActiveExpedition(x,t.simCursorMs,context(g));
 const undetermined=t.pendingTimeDecision?'等待確認系統時間；預計時刻暫不可用。':t.admittedTargetSimMs>t.simCursorMs?'正在補算，顯示的仍是已保存的路線。':null;
 const remaining=estimate.minMs===null||estimate.maxMs===null?undefined:range(estimate.minMs,estimate.maxMs);
 const eta=undetermined||estimate.arrivalMinMs===null||estimate.arrivalMaxMs===null?undefined:range(localAt(t,t.simCursorMs+estimate.arrivalMinMs),localAt(t,t.simCursorMs+estimate.arrivalMaxMs));
 const safe=estimate.safeReturn.remainingMs;
 return {timing:{departedAtUtcMs:undetermined?undefined:localAt(t,x.plan.departureSimMs),remaining,eta,safeReturn:safe===null?undefined:range(safe),safeReturnEta:safe===null||undetermined?undefined:range(localAt(t,t.simCursorMs+safe)),
 uncertainty:undetermined??estimate.reason??estimate.safeReturn.reason??(estimate.isScheduled?'按目前已確認的返城路線。':'不提前預測隨機遭遇；新傷勢或事件會改變時間。')},path:estimate.safeReturn.path.map(id=>graphNode(id).name)};
}
export function previewPlan(t:Timeline<Game>,a:UiArgs):UiPlanPreview {
 const g=t.domain;
 try{
  if(g.active||g.journey)throw Error('目前已有遠征或城鎮旅行，請等隊伍返回或抵達。');
  if(t.pendingTimeDecision||t.admittedTargetSimMs>t.simCursorMs)throw Error('正在補算或等待時鐘確認，先等進度追上。');
  const id=a.region??'mine';if(!isRegion(id))throw Error('請先選擇可前往的目的地。');
  const route=findWorldRoute(g.facts,currentTown(g),id);if(!route)throw Error('道路尚未解鎖。請完成鄰近地區的勘查並返城。');
  const ids=g.formation.filter((c):c is string=>!!c);
  for(const char of ids){const c=available(g,char);if(c.currentHP<=0)throw Error(c.name+'需要在城鎮療傷。');}
  const supply=[['rations','ration'],['bandages','bandage'],['potions','potion'],['tools','toolkit']] as const;
  let grams=0;
  for(const [field,def] of supply){
   const n=Number(a[field]??0);
   if(!Number.isSafeInteger(n)||n<0||n>24)throw Error('補給數量無效。');
   if(n>townCount(g,def))throw Error('本地城庫的 '+ITEMS[def]!.name+' 不足，可先找商店購買。');
   grams+=n*ITEMS[def]!.grams;
  }
  const capacity=projectedCapacity(g,ids);
  if(grams>capacity-1000)throw Error('超過負重上限與救援預留，請少帶一些。');
  const depth=Number(a.depth??1) as Depth, purpose=(a.purpose??'EXPLORE') as Purpose;
  if(purpose==='CHALLENGE'&&(g.facts[id==='mine'?'BossFirstDefeated':id+':GuardianDefeated']))throw Error('這位首領已首勝；可改選探索或採集。');
  const options={regionId:id,transitMs:route.totalMs,targetDepth:depth,routePreference:(a.route??'LEFT') as RoutePreference,useShortcut:a.shortcut===true,
   explorationPurpose:purpose,explorationPolicy:(a.policy??'STANDARD') as Policy,
   ...(a.edition===ADVENTURE_EDITION?{fieldSkillSnapshot:fieldSkillsFor(g,ids)}:{})};
  const facts=context(g).facts;
  const e=estimateExpedition(options,facts);
  const routeNames=graphOutbound(id,depth,options.routePreference,purpose,options.useShortcut).map((n,i)=>i===0||g.facts[n+':DISCOVERED']||g.facts[n+':SURVEYED']?graphNode(n).name:'未踏查的探索節點');
  return {outbound:range(e.outboundMs),route:range(e.routeMs),exploration:range(e.exploreMs),battles:range(0,e.battleReserveMs),restAndEvents:range(e.departurePrepMs+e.settlementMs,e.restReserveMs+e.departurePrepMs+e.settlementMs),return:range(e.returnMs),
   total:range(e.minMs,e.maxMs),eta:range(localAt(t,t.simCursorMs+e.arrivalMinMs),localAt(t,t.simCursorMs+e.arrivalMaxMs)),
   routeLabels:[...route.nodes.map(x=>worldNode(x)!.name),...routeNames],
   supplies:[{label:'負重',value:`${grams} / ${capacity} g（預留救援 1,000 g）`},{label:'隊伍',value:ids.map(id=>g.characters[id]!.name).join('、')}],
   warnings:[REGIONAL_INFO[id].hazard,...(Number(a.rations??0)===0?['沒有乾糧，長程探索會提早返城。']:[])],
   uncertainty:'按地圖耗時估算，不預判戰鬥。遇到救援、改道或未明機關，可能超出區間。'};
 }catch(e){const message=e instanceof Error?e.message:'不能規劃這趟遠征。';return {blockedReason:({CHALLENGE_REQUIRES_FINAL_DEPTH:'挑戰首領需要選擇探索區域的最深層。',ELEVATOR_NOT_AVAILABLE:'升降梯未修好，或目前不是礦坑深層路線。',INVALID_TARGET_DEPTH:'此目的地沒有指定的探索深度。'} as Record<string,string>)[message]??message};}
}
