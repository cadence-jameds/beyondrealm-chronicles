/** RC2-only domain. Keep it out of the player build and never write it to a player profile. */
import {businessUniqueKey, canonicalBytes, compareAscii, compareBytes, deriveEventId, entityId, hashTagged, isMachineId, receiptId, type Canonical} from './canonical';
import {applyProficiency, proficiencyDeltaQ, type Proficiency} from './proficiency';
import {compareLogical, eventOrder, type EventDefinition, type EventEnvelope, type EventOrderKey, type LogicalOrderKey, type Reducers, type Registry} from './timeline';

export const RC2_FIXTURE_PROFILE='isekai-e01-fixture-rc2' as const;
export const RC2_FIXTURE_RULESET='fixture-rc2-v1' as const;
type ObjectValue=Readonly<Record<string,Canonical>>;
type Validator=(p:Canonical|undefined)=>boolean;
const natural=(p:Canonical|undefined):p is number=>typeof p==='number'&&p>=0&&Number.isSafeInteger(p);
const positive=(p:Canonical|undefined)=>natural(p)&&p>0;
const ids=(p:Canonical|undefined)=>Array.isArray(p)&&p.length>=1&&p.length<=5&&p.every((x,i)=>isMachineId(x)&&(i===0||compareAscii(p[i-1] as string,x)<0));
const choices=(...values:string[]):Validator=>(v)=>typeof v==='string'&&values.includes(v);
const object=(v:Canonical|undefined):v is ObjectValue=>v!==undefined&&v!==null&&typeof v==='object'&&!Array.isArray(v);
function shape(required:Record<string,Validator>,optional:Record<string,Validator>={}):Validator {
  return (v)=>object(v)&&Object.entries(required).every(([k,vf])=>Object.hasOwn(v,k)&&vf(v[k]))&&Object.keys(v).every(k=>Object.hasOwn(required,k)||(Object.hasOwn(optional,k)&&optional[k]!(v[k])));
}
const idFields=(...keys:string[])=>Object.fromEntries(keys.map(k=>[k,isMachineId]));
const oldPayload=shape(idFields('caseId','token'));
const actionStartedShape=shape({...idFields('actionId','battleId','actorId'),mpCost:natural,dueSimMs:natural},{supplyItemId:isMachineId,supplyQty:positive});
const terminalShape=shape(idFields('actionId','battleId','actorId'));
const v2=(phase:10|20,acceptsPayload:Validator):EventDefinition=>({phase,payloadSchemaVersion:'fixture-event-v2',acceptsPayload});
const v1=(phase:10|20|30|40):EventDefinition=>({phase,payloadSchemaVersion:'fixture-event-v1',acceptsPayload:oldPayload});
export const rc2FixtureRegistry:Registry={
  rulesetVersion:RC2_FIXTURE_RULESET,maxEventsPerTimestamp:4096,maxImmediateChainDepth:64,
  events:{
    'fixture.action':v1(10),'fixture.fact':v1(20),'fixture.wp':v1(30),'fixture.aggregate':v1(40),
    'fixture.action.started':v2(10,p=>actionStartedShape(p)&&object(p)&&(Object.hasOwn(p,'supplyItemId')===Object.hasOwn(p,'supplyQty'))),
    'fixture.action.resolved':v2(10,terminalShape),'fixture.action.interrupted':v2(10,terminalShape),
    'fixture.party.downed':v2(10,shape({...idFields('battleId','expeditionId'),characterIds:ids})),
    'fixture.town.completed':v2(10,shape(idFields('jobId','expectedRuleVersion'))),
    'fixture.quest.fact':v2(20,shape(idFields('objectiveId','questInstanceId','sourceReceiptId'))),
    'fixture.item.transfer':v2(20,shape({...idFields('fromContainerId','itemId','toContainerId','transferId'),quantity:positive})),
    'fixture.wallet.effect':v2(20,shape({...idFields('currencyId','paymentId','walletId'),amountMinorUnits:positive,direction:choices('DEBIT','CREDIT')})),
  },
  commands:{'fixture.command':{argsSchemaVersion:'fixture-command-v1',acceptsArgs:shape(idFields('caseId','targetId'))}},
};

export interface FixtureCharacter {
  characterId:string;currentHP:number;maxHp:number;currentMP:number;maxMp:number;lifeState:'ALIVE'|'DOWNED'|'RECOVERING';
  injuryGrade:number;traumaLoad:number;activityId:string|null;
  proficiency:Proficiency;totalProficiencyLevel:number;
}
export interface FixtureAction {
  actionId:string;battleId:string;actorCharacterId:string;actionOrdinal:number;state:'STARTED'|'RESOLVED'|'INTERRUPTED';
  startedAtSimMs:number;dueSimMs:number;mpCost:number;costReceiptId:string;terminalReceiptId?:string;terminalOrderKey?:LogicalOrderKey;
}
type FixtureContainerKind='TOWN_STORAGE'|'CHARACTER_EQUIPPED'|'EXPEDITION_SUPPLY'|'EXPEDITION_CARGO'|'SCENE_LOOT'|'LOST'|'CONSUMED';
export interface FixtureItem {
  itemId:string;definitionId:string;definitionVersion:string;stackKey:string;quantity:number;ownerContainerId:string;itemVersion:number;
  sourceItemLineageId?:string;
}
type FixtureReceiptType='fixture.receipt'|'fixture.action-cost'|'fixture.action-terminal'|'fixture.proficiency'|'fixture.retreat-lock'|'fixture.item-transfer'|'fixture.wallet-payment'|'fixture.settlement'|'fixture.quest-reward';
export interface FixtureReceipt {
  receiptId:string;receiptType:FixtureReceiptType;entityId:string;origin:{kind:'EVENT'|'COMMAND';id:string};ruleVersion:string;
  committedAtSimMs:number;sourceOrderKey:LogicalOrderKey;businessKeyParts:readonly Canonical[];businessUniqueKey:string;payloadHash:string;
  effect:ObjectValue;
}
interface FixtureQuest {
  questInstanceId:string;objectiveId:string;expectedCaseId:string;status:'AVAILABLE'|'ACCEPTED'|'VERIFIED'|'COMPLETED';
  evidencePolicy:'HISTORICAL_FACT'|'AFTER_ACCEPT'|'TURN_IN_REQUIRED';acceptedOrderKey?:LogicalOrderKey;
  evidenceSourceReceiptId?:string;rewardAuthorized:boolean;
}
export interface FixtureDomain {
  profile:typeof RC2_FIXTURE_PROFILE;saveId:string;
  expedition:{expeditionId:string;partyCharacterIds:string[];retreatLocked:boolean;returnRequested:boolean;expeditionStatus:'ENCOUNTER'|'DISENGAGING'|'RETURNING'|'COMPLETED';firstDownedCharacterId?:string;downedAtSimMs?:number;settlementId?:string};
  battle:{battleId:string;expeditionId:string;participantCharacterIds:string[];state:'ACTIVE'|'ENDED'};
  characters:FixtureCharacter[];actions:FixtureAction[];receipts:FixtureReceipt[];
  downed:{downedId:string;expeditionId:string;characterId:string;sourceEventId:string;downedAtSimMs:number;receiptId:string}[];
  containers:{containerId:string;kind:FixtureContainerKind;version:number;expeditionId?:string}[];
  items:FixtureItem[];
  jobs:{jobId:string;ruleVersion:string;state:'ACTIVE'|'COMPLETED';characterId:string;finishAtSimMs:number;outcomeReceiptId?:string}[];
  quests:FixtureQuest[];
  wallets:{walletId:string;currencyId:string;balanceMinorUnits:number;revision:number}[];
  authorizedPayments:{paymentId:string;walletId:string;currencyId:string;direction:'DEBIT'|'CREDIT';amountMinorUnits:number}[];
  authorizedTransfers:{transferId:string;itemId:string;fromContainerId:string;toContainerId:string;quantity:number}[];
  settlement:null|{settlementId:string;expeditionId:string;settlementReceiptId:string;elapsedMs:number;lostItemIds:string[];returnedItemIds:string[]};
  codecTrace:{eventId:string;eventType:string;token:Canonical}[];
  faultWp:boolean;
}
export function fixtureGenesis(saveId:string):FixtureDomain {
  if(!isMachineId(saveId))throw Error('INVALID_FIXTURE_SAVE_ID');
  const expeditionId=entityId(saveId,'expedition',['fixture-departure']);
  const battleId=entityId(saveId,'battle',[expeditionId,'fixture-encounter']);
  const party=['fixture-character.a','fixture-character.b'];
  const member=(characterId:string,activityId:string|null):FixtureCharacter=>({characterId,activityId,currentHP:20,maxHp:20,currentMP:12,maxMp:12,lifeState:'ALIVE',injuryGrade:0,traumaLoad:0,proficiency:{level:0,progressQ:0},totalProficiencyLevel:0});
  return {profile:RC2_FIXTURE_PROFILE,saveId,expedition:{expeditionId,partyCharacterIds:party,retreatLocked:false,returnRequested:false,expeditionStatus:'ENCOUNTER'},
    battle:{battleId,expeditionId,participantCharacterIds:party,state:'ACTIVE'},characters:[...party.map(id=>member(id,expeditionId)),member('fixture-character.town','fixture-job')],
    actions:[],receipts:[],downed:[],jobs:[{jobId:'fixture-job',ruleVersion:RC2_FIXTURE_RULESET,state:'ACTIVE',characterId:'fixture-character.town',finishAtSimMs:70}],
    containers:[{containerId:'fixture-supply',kind:'EXPEDITION_SUPPLY',expeditionId,version:0},{containerId:'fixture-cargo',kind:'EXPEDITION_CARGO',expeditionId,version:0},{containerId:'fixture-town',kind:'TOWN_STORAGE',version:0},{containerId:'fixture-consumed',kind:'CONSUMED',version:0}],
    items:[{itemId:entityId(saveId,'item',['fixture-source',1]),definitionId:'fixture-bandage',definitionVersion:'fixture-v1',stackKey:'fixture-bandage',quantity:5,ownerContainerId:'fixture-supply',itemVersion:0}],
    quests:[{questInstanceId:'fixture-quest',objectiveId:'fixture-objective',status:'AVAILABLE',evidencePolicy:'AFTER_ACCEPT',expectedCaseId:'fixture-discovery',rewardAuthorized:true}],
    wallets:[{walletId:'fixture-wallet',currencyId:'fixture-currency',balanceMinorUnits:100,revision:0}],authorizedPayments:[],authorizedTransfers:[],
    settlement:null,codecTrace:[],faultWp:false};
}
const upper=(v:number)=>{if(!Number.isSafeInteger(v)||v<0)throw Error('FIXTURE_INVALID_QUANTITY');return v;};
function assertProfile(d:FixtureDomain){if(d.profile!==RC2_FIXTURE_PROFILE)throw Error('WRONG_FIXTURE_PROFILE');}
function receipt(
  d:FixtureDomain,key:LogicalOrderKey,origin:FixtureReceipt['origin'],receiptType:FixtureReceiptType,entityId:string,
  businessKeyParts:readonly Canonical[],effect:ObjectValue,
):FixtureReceipt{
  const existing=d.receipts.find(r=>r.businessUniqueKey===businessUniqueKey(d.saveId,businessKeyParts));
  if(existing)throw Error('FIXTURE_DUPLICATE_BUSINESS_KEY');
  const committedAtSimMs=key.simMs,ruleVersion=RC2_FIXTURE_RULESET;
  const value:FixtureReceipt={receiptId:receiptId(d.saveId,businessKeyParts),receiptType,entityId,origin,ruleVersion,committedAtSimMs,sourceOrderKey:key,businessKeyParts,
    businessUniqueKey:businessUniqueKey(d.saveId,businessKeyParts),payloadHash:hashTagged('ISEKAI-RECEIPT-PAYLOAD-V1',[d.saveId,receiptType,origin,entityId,ruleVersion,committedAtSimMs,key,businessKeyParts,effect]),effect};
  d.receipts.push(value);return value;
}
function hasReceipt(d:FixtureDomain,parts:readonly Canonical[]){
  const r=d.receipts.find(r=>r.receiptId===receiptId(d.saveId,parts));
  if(r&&compareBytes(canonicalBytes(parts),canonicalBytes(r.businessKeyParts))!==0)throw Error('BUSINESS_KEY_COLLISION');
  return !!r;
}
function safePartyMember(d:FixtureDomain,actorId:string,battleId:string,canDown=false){
  const c=d.characters.find(x=>x.characterId===actorId);
  return c&&d.battle.state==='ACTIVE'&&d.battle.battleId===battleId&&d.expedition.expeditionStatus!=='COMPLETED'&&c.activityId===d.expedition.expeditionId&&d.battle.participantCharacterIds.includes(actorId)&&d.expedition.partyCharacterIds.includes(actorId)&&(canDown||c.lifeState==='ALIVE')?c:undefined;
}
function codecReceipt(d:FixtureDomain,e:EventEnvelope,effectOrdinal:number,caseId:string,subjectId:string,effectCode:string,amount=0){
  return receipt(d,eventOrder(e,effectOrdinal),{kind:'EVENT',id:e.eventId},'fixture.receipt',subjectId,['fixture',e.eventId,effectOrdinal],{caseId,subjectId,effectCode,amount});
}
function asId(p:ObjectValue,k:string):string {const v=p[k];if(!isMachineId(v))throw Error('FIXTURE_PAYLOAD_ID');return v;}
function asInt(p:ObjectValue,k:string):number {const v=p[k];if(!natural(v))throw Error('FIXTURE_PAYLOAD_INTEGER');return v;}
function finishAction(d:FixtureDomain,e:EventEnvelope,p:ObjectValue,table:readonly number[],outcome:'RESOLVED'|'INTERRUPTED',effectOffset=0){
  const actionId=asId(p,'actionId'),actorId=asId(p,'actorId'),battleId=asId(p,'battleId');
  const action=d.actions.find(x=>x.actionId===actionId);
  const actor=safePartyMember(d,actorId,battleId,outcome==='INTERRUPTED');
  if(!action||!actor||action.state!=='STARTED'||action.battleId!==battleId||action.actorCharacterId!==actorId)return false;
  if(outcome==='RESOLVED'&&(e.dueSimMs!==action.dueSimMs||d.expedition.retreatLocked))return false;
  const cost=d.receipts.find(r=>r.receiptId===action.costReceiptId);
  if(!cost||cost.receiptType!=='fixture.action-cost'||cost.effect.actionId!==actionId||cost.effect.characterId!==actorId)throw Error('FIXTURE_ACTION_COST_RECEIPT_MISSING');
  const term=receipt(d,eventOrder(e,1+effectOffset),{kind:'EVENT',id:e.eventId},'fixture.action-terminal',actionId,['action-terminal',actionId],{actionId,outcome});
  action.state=outcome;action.terminalReceiptId=term.receiptId;action.terminalOrderKey=term.sourceOrderKey;
  if(outcome==='RESOLVED'){
    const domainId='fixture-sword';
    const deltaQ=proficiencyDeltaQ(table,actor.totalProficiencyLevel);
    const before=actor.proficiency.level;
    actor.proficiency=applyProficiency(actor.proficiency,deltaQ);
    actor.totalProficiencyLevel=upper(actor.totalProficiencyLevel+actor.proficiency.level-before);
    receipt(d,eventOrder(e,2+effectOffset),{kind:'EVENT',id:e.eventId},'fixture.proficiency',actorId,['proficiency',actionId,actorId,domainId],
      {actionId,characterId:actorId,domainId,deltaQ});
  }
  return true;
}
export function fixtureReducers(table:readonly number[]):Reducers<FixtureDomain>{
  if(table.length!==421)throw Error('FIXTURE_T420_REQUIRED');
  return {
    event(d,e,key){
      assertProfile(d);
      const ok=()=>({domain:d,status:'APPLIED' as const});
      const deny=(reasonCode:string)=>({domain:d,status:'CANCELLED' as const,reasonCode});
      const p=e.payload;if(!object(p))throw Error('FIXTURE_PAYLOAD_OBJECT');
      const origin={kind:'EVENT' as const,id:e.eventId};
      switch(e.eventType){
        case 'fixture.action':
        case 'fixture.fact':
        case 'fixture.wp':
        case 'fixture.aggregate':{
          if(e.eventType==='fixture.wp'&&d.faultWp)return {status:'WP_FAULT'};
          d.codecTrace.push({eventId:e.eventId,eventType:e.eventType,token:p.token!});
          codecReceipt(d,e,1,asId(p,'caseId'),asId(p,'token'),'fixture-codec');
          return ok();
        }
        case 'fixture.action.started':{
          const [actionId,actorId,battleId]=['actionId','actorId','battleId'].map(k=>asId(p,k)) as [string,string,string];
          const actor=safePartyMember(d,actorId,battleId);
          const mpCost=asInt(p,'mpCost'),dueSimMs=asInt(p,'dueSimMs');
          if(!actor||d.expedition.retreatLocked||dueSimMs<key.simMs||actor.currentMP<mpCost)return deny('ILLEGAL_ACTION_START');
          if(d.actions.some(a=>a.actionId===actionId)||hasReceipt(d,['action-cost',actionId]))return deny('ACTION_ALREADY_STARTED');
          const actionOrdinal=upper(1+d.actions.filter(a=>a.battleId===battleId&&a.actorCharacterId===actorId).length);
          if(actionId!==entityId(d.saveId,'action',[battleId,actorId,actionOrdinal]))return deny('INVALID_ACTION_ID');
          if(p.supplyItemId!==undefined){
            const qty=asInt(p,'supplyQty'),item=d.items.find(i=>i.itemId===p.supplyItemId);
            const owner=item&&d.containers.find(c=>c.containerId===item.ownerContainerId);
            if(!item||!owner||owner.kind!=='EXPEDITION_SUPPLY'||owner.expeditionId!==d.expedition.expeditionId||item.quantity<qty)return deny('ILLEGAL_ACTION_SUPPLY');
            const consumed=d.containers.find(c=>c.containerId==='fixture-consumed'&&c.kind==='CONSUMED');
            if(!consumed)throw Error('FIXTURE_CONSUMED_CONTAINER_MISSING');
            item.itemVersion=upper(item.itemVersion+1);
            if(item.quantity===qty){item.ownerContainerId=consumed.containerId;}
            else{
              const splitId=entityId(d.saveId,'item',[actionId,1]);if(d.items.some(i=>i.itemId===splitId))throw Error('FIXTURE_ITEM_ID_COLLISION');
              item.quantity-=qty;
              d.items.push({...item,itemId:splitId,ownerContainerId:consumed.containerId,quantity:qty,itemVersion:0,sourceItemLineageId:item.sourceItemLineageId??item.itemId});
            }
            owner.version=upper(owner.version+1);consumed.version=upper(consumed.version+1);
          }
          actor.currentMP-=mpCost;
          const cost=receipt(d,eventOrder(e,1),origin,'fixture.action-cost',actionId,['action-cost',actionId],{actionId,characterId:actorId,mpCost});
          d.actions.push({actionId,battleId,actorCharacterId:actorId,mpCost,dueSimMs,startedAtSimMs:key.simMs,actionOrdinal,state:'STARTED',costReceiptId:cost.receiptId});
          if(dueSimMs===key.simMs){if(!finishAction(d,e,p,table,'RESOLVED',1))throw Error('FIXTURE_IMMEDIATE_RESOLUTION_INVALID');return ok();}
          return {...ok(),events:[{dueSimMs,phase:10,sourceId:actionId,eventType:'fixture.action.resolved',payloadSchemaVersion:'fixture-event-v2',payload:{actionId,actorId,battleId},
            causationId:e.eventId,correlationId:e.correlationId,idempotencyKey:actionId,rulesetVersion:e.rulesetVersion,rngStreamId:null}]};
        }
        case 'fixture.action.resolved':return finishAction(d,e,p,table,'RESOLVED')?ok():deny('ILLEGAL_ACTION_RESOLUTION');
        case 'fixture.action.interrupted':{
          if(!finishAction(d,e,p,table,'INTERRUPTED'))return deny('ILLEGAL_ACTION_INTERRUPTION');
          const actionId=asId(p,'actionId');
          return {...ok(),cancel:[{eventId:deriveEventId(d.saveId,actionId,1,'fixture.action.resolved'),reasonCode:'ACTION_INTERRUPTED'}]};
        }
        case 'fixture.party.downed':{
          const expeditionId=asId(p,'expeditionId'),battleId=asId(p,'battleId');
          if(expeditionId!==d.expedition.expeditionId||!ids(p.characterIds))return deny('INVALID_DOWNED_SCOPE');
          const affected=(p.characterIds as readonly string[]).map(id=>safePartyMember(d,id,battleId,true));
          if(affected.some(c=>!c))return deny('DOWNED_NON_PARTICIPANT');
          let ordinal=1;const newly=affected.filter((c):c is FixtureCharacter=>!!c&&c.lifeState!=='DOWNED');
          if(!newly.length)return deny('ALREADY_DOWNED');
          for(const c of newly){
            c.currentHP=0;c.lifeState='DOWNED';c.injuryGrade=upper(c.injuryGrade+1);c.traumaLoad=upper(c.traumaLoad+1);
            const downedId=entityId(d.saveId,'downed',[expeditionId,c.characterId,e.eventId]);
            const evidence=codecReceipt(d,e,ordinal++,'fixture-downed',c.characterId,'downed',1);
            d.downed.push({downedId,expeditionId,characterId:c.characterId,sourceEventId:e.eventId,downedAtSimMs:key.simMs,receiptId:evidence.receiptId});
          }
          if(!d.expedition.retreatLocked){
            const firstDownedCharacterId=newly[0]!.characterId;
            d.expedition.retreatLocked=true;d.expedition.returnRequested=true;d.expedition.expeditionStatus='DISENGAGING';
            d.expedition.firstDownedCharacterId=firstDownedCharacterId;d.expedition.downedAtSimMs=key.simMs;
            receipt(d,eventOrder(e,ordinal++),origin,'fixture.retreat-lock',expeditionId,['retreat-lock',expeditionId],{expeditionId,firstDownedCharacterId});
          }
          const cancelled:{eventId:string;reasonCode:string}[]=[];
          for(const a of d.actions.filter(row=>row.state==='STARTED'&&row.battleId===battleId).sort((a,b)=>compareAscii(a.actionId,b.actionId))){
            if(!finishAction(d,e,{actionId:a.actionId,actorId:a.actorCharacterId,battleId},table,'INTERRUPTED',ordinal-1))throw Error('FIXTURE_DOWNED_INTERRUPTION_INVALID');
            ordinal++;
            cancelled.push({eventId:deriveEventId(d.saveId,a.actionId,1,'fixture.action.resolved'),reasonCode:'RETREAT_LOCKED'});
          }
          return {...ok(),cancel:cancelled};
        }
        case 'fixture.town.completed':{
          const job=d.jobs.find(x=>x.jobId===p.jobId),character=d.characters.find(c=>c.characterId===job?.characterId);
          if(!job||!character||job.state!=='ACTIVE'||job.ruleVersion!==p.expectedRuleVersion||job.finishAtSimMs!==key.simMs||character.activityId!==job.jobId)return deny('INVALID_TOWN_JOB_COMPLETION');
          const out=receipt(d,eventOrder(e,1),origin,'fixture.receipt',job.jobId,['town-job-terminal',job.jobId],{caseId:'fixture-town-completion',subjectId:job.jobId,effectCode:'town-job-terminal',amount:1});
          job.state='COMPLETED';job.outcomeReceiptId=out.receiptId;character.activityId=null;character.currentHP=character.maxHp;return ok();
        }
        case 'fixture.quest.fact':{
          const q=d.quests.find(x=>x.questInstanceId===p.questInstanceId&&x.objectiveId===p.objectiveId);
          const source=d.receipts.find(r=>r.receiptId===p.sourceReceiptId);
          if(!q||q.status!=='ACCEPTED'||!source||source.origin.kind!=='EVENT'||source.effect.caseId!==q.expectedCaseId||
              q.evidencePolicy==='TURN_IN_REQUIRED'||q.evidencePolicy==='AFTER_ACCEPT'&&(!q.acceptedOrderKey||compareLogical(source.sourceOrderKey,q.acceptedOrderKey)<=0))return deny('INVALID_QUEST_FACT');
          q.status='VERIFIED';q.evidenceSourceReceiptId=source.receiptId;return ok();
        }
        case 'fixture.item.transfer':{
          const itemId=asId(p,'itemId'),transferId=asId(p,'transferId'),fromContainerId=asId(p,'fromContainerId'),toContainerId=asId(p,'toContainerId'),quantity=asInt(p,'quantity');
          const item=d.items.find(i=>i.itemId===itemId),src=d.containers.find(c=>c.containerId===fromContainerId),dst=d.containers.find(c=>c.containerId===toContainerId);
          const permitted=d.authorizedTransfers.some(t=>t.transferId===transferId&&t.itemId===itemId&&t.quantity===quantity&&t.fromContainerId===fromContainerId&&t.toContainerId===toContainerId);
          if(!permitted||!item||!src||!dst||src===dst||item.ownerContainerId!==src.containerId||item.quantity<quantity||hasReceipt(d,['item-transfer',transferId]))return deny('INVALID_ITEM_TRANSFER');
          // In-transit cargo never moves directly to town via this generic fixture transfer.
          if(src.kind==='EXPEDITION_CARGO'&&dst.kind==='TOWN_STORAGE')return deny('SETTLEMENT_REQUIRED');
          if(item.quantity===quantity)item.ownerContainerId=dst.containerId;
          else{
            const splitId=entityId(d.saveId,'item',[transferId,1]);if(d.items.some(i=>i.itemId===splitId))throw Error('FIXTURE_ITEM_ID_COLLISION');
            item.quantity-=quantity;
            d.items.push({...item,itemId:splitId,ownerContainerId:dst.containerId,quantity,itemVersion:0,sourceItemLineageId:item.sourceItemLineageId??item.itemId});
          }
          item.itemVersion=upper(item.itemVersion+1);src.version=upper(src.version+1);dst.version=upper(dst.version+1);
          receipt(d,eventOrder(e,1),origin,'fixture.item-transfer',itemId,['item-transfer',transferId],{itemId,transferId,fromContainerId,toContainerId,quantity});return ok();
        }
        case 'fixture.wallet.effect':{
          const [walletId,currencyId,paymentId]=['walletId','currencyId','paymentId'].map(k=>asId(p,k)) as [string,string,string];
          const amountMinorUnits=asInt(p,'amountMinorUnits'),direction=p.direction;
          const wallet=d.wallets.find(x=>x.walletId===walletId&&x.currencyId===currencyId);
          const permitted=d.authorizedPayments.some(x=>x.paymentId===paymentId&&x.amountMinorUnits===amountMinorUnits&&x.direction===direction&&x.walletId===walletId&&x.currencyId===currencyId);
          if(!permitted||!wallet||direction!=='CREDIT'&&direction!=='DEBIT'||direction==='DEBIT'&&wallet.balanceMinorUnits<amountMinorUnits||hasReceipt(d,['wallet-payment',paymentId]))return deny('INVALID_WALLET_PAYMENT');
          wallet.balanceMinorUnits=upper(wallet.balanceMinorUnits+(direction==='CREDIT'?amountMinorUnits:-amountMinorUnits));wallet.revision=upper(wallet.revision+1);
          receipt(d,eventOrder(e,1),origin,'fixture.wallet-payment',walletId,['wallet-payment',paymentId],{walletId,currencyId,paymentId,amountMinorUnits,direction});return ok();
        }
        default:throw Error('FIXTURE_EVENT_NOT_IMPLEMENTED');
      }
    },
    command(d,c,key){
      assertProfile(d);
      const p=c.args;if(!object(p))throw Error('FIXTURE_COMMAND_ARGS');
      const {caseId,targetId}=p;
      const ok=()=>({domain:d,status:'COMMITTED' as const,result:'APPLIED'});
      const deny=(result:string)=>({domain:d,status:'REJECTED_WITH_REASON' as const,result});
      const origin={kind:'COMMAND' as const,id:c.commandId};
      switch(caseId){
        case 'fixture.safe-return':
          if(d.expedition.expeditionId!==targetId||d.expedition.expeditionStatus==='COMPLETED')return deny('NO_ACTIVE_EXPEDITION');
          d.expedition.returnRequested=true;
          if(d.expedition.expeditionStatus==='ENCOUNTER')d.expedition.expeditionStatus='DISENGAGING';return ok();
        case 'fixture.stabilize':{
          const char=d.characters.find(x=>x.characterId===targetId);
          if(!char||char.lifeState!=='DOWNED'||!d.expedition.retreatLocked||char.activityId!==d.expedition.expeditionId)return deny('NO_DOWNED_MEMBER');
          char.lifeState='RECOVERING';char.currentHP=1;return ok();
        }
        case 'fixture.quest-accept':{
          const q=d.quests.find(x=>x.questInstanceId===targetId);
          if(!q||q.status!=='AVAILABLE')return deny('QUEST_NOT_AVAILABLE');
          q.status='ACCEPTED';q.acceptedOrderKey={...key,effectOrdinal:1};return ok();
        }
        case 'fixture.quest-claim':{
          const q=d.quests.find(x=>x.questInstanceId===targetId);
          if(!q||q.status!=='VERIFIED'||!q.rewardAuthorized||hasReceipt(d,['quest-reward',q.questInstanceId]))return deny('QUEST_NOT_READY');
          const grantId=entityId(d.saveId,'fixture-grant',[q.questInstanceId]);
          receipt(d,{...key,effectOrdinal:1},origin,'fixture.quest-reward',q.questInstanceId,['quest-reward',q.questInstanceId],{questInstanceId:q.questInstanceId,grantId});
          q.status='COMPLETED';return ok();
        }
        // Explicit no-effect codec command; other case IDs are not executable.
        case 'fixture.noop':return ok();
        default:return deny('FIXTURE_CASE_NOT_REGISTERED');
      }
    },
  };
}
