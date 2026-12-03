import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {admitCommand,advanceTimeline,createTimeline,entityId,hashTagged,observeWall,receiptId,scheduleEvent,timelineSemanticProjection,validatedInvG,type Canonical,type CommandRequest,type EventDraft,type Timeline} from '../src/kernel';
import {fixtureGenesis,fixtureReducers,rc2FixtureRegistry,RC2_FIXTURE_RULESET,type FixtureDomain} from '../src/kernel/fixture';
import table from './kernel-fixtures/proficiency_fixture_manifest_v1.json';

const inv=validatedInvG(readFileSync(new URL('./kernel-fixtures/proficiency_invG_fixture_T420.u32be',import.meta.url)),table.T_max_fixture,table.invGTable.sha256);
const reducers=fixtureReducers(inv);
const start=10_000;
const newSave=()=>createTimeline('fixture-save',start,fixtureGenesis('fixture-save'));
const def=(eventType:string,dueSimMs:number,sourceId:string,payload:Canonical):EventDraft=>{
  const d=rc2FixtureRegistry.events[eventType]!;
  return {eventType,dueSimMs,phase:d.phase,sourceId,payloadSchemaVersion:d.payloadSchemaVersion,payload,causationId:null,correlationId:'fixture-case',idempotencyKey:sourceId,rulesetVersion:RC2_FIXTURE_RULESET,rngStreamId:null};
};
const run=(s:Timeline<FixtureDomain>,at:number)=>advanceTimeline(observeWall(s,start+at),rc2FixtureRegistry,reducers,500).state;
const add=(s:Timeline<FixtureDomain>,e:EventDraft)=>scheduleEvent(s,e,rc2FixtureRegistry).state;
function cmd(intentId:string,caseId:string,targetId:string):CommandRequest{
  return {intentId,intentType:'fixture.command',argsSchemaVersion:'fixture-command-v1',args:{caseId,targetId}};
}
function action(d:FixtureDomain,actorOrdinal:number,actionOrdinal=1){
  const actorId=d.characters[actorOrdinal]!.characterId,battleId=d.battle.battleId;
  return {actionId:entityId(d.saveId,'action',[battleId,actorId,actionOrdinal]),actorId,battleId};
}
describe('RC2 isolated event effects',()=>{
  it('commits MP and supply once at start, then resumes without double-cost and grants proficiency once',()=>{
    let s=newSave();const first=action(s.domain,0), item=s.domain.items[0]!;
    s=add(s,def('fixture.action.started',2,'a.start',{...first,mpCost:3,dueSimMs:8,supplyItemId:item.itemId,supplyQty:2}));
    let n=run(s,3);
    expect(n.domain.characters[0]).toMatchObject({currentMP:9,proficiency:{level:0,progressQ:0}});
    expect(n.domain.actions[0]?.state).toBe('STARTED');
    expect(n.domain.items.map(i=>[i.ownerContainerId,i.quantity])).toEqual([['fixture-supply',3],['fixture-consumed',2]]);
    expect(n.pendingEvents[0]?.eventType).toBe('fixture.action.resolved');
    n=run(structuredClone(n),10);
    expect(n.domain.characters[0]).toMatchObject({currentMP:9,proficiency:{level:0,progressQ:1_000_000}});
    expect(n.domain.actions[0]?.state).toBe('RESOLVED');
    expect(n.domain.receipts.map(r=>r.receiptType)).toEqual(['fixture.action-cost','fixture.action-terminal','fixture.proficiency']);
    expect(n.domain.receipts[2]?.committedAtSimMs).toBe(8);
    n=run(add(n,def('fixture.action.resolved',12,'try-again',first)),12);
    expect(n.domain.receipts).toHaveLength(3);
    expect(n.terminalEvents.at(-1)?.terminalState).toBe('CANCELLED');
  });
  it('keeps costs on interrupt and deterministically resolves same-time order',()=>{
    let s=newSave();const first=action(s.domain,0);
    s=add(s,def('fixture.action.started',2,'a.start',{...first,mpCost:7,dueSimMs:8}));
    s=add(s,def('fixture.action.interrupted',8,'a.interrupt',first));
    const n=run(s,8);
    expect(n.domain.characters[0]).toMatchObject({currentMP:5,proficiency:{level:0,progressQ:0}});
    expect(n.domain.actions[0]?.state).toBe('INTERRUPTED');
    expect(n.domain.receipts).toHaveLength(2);
    expect(n.terminalEvents.map(e=>e.terminalState)).toEqual(['RESOLVED','RESOLVED','CANCELLED']);
    expect(n.terminalEvents.at(-1)?.terminalOrderKey).toMatchObject({sourceId:'a.interrupt',simMs:8});
  });
  it('does zero-duration action atomically and rejects insufficient resource actions without a trace of partial costs',()=>{
    let s=newSave();const first=action(s.domain,0), item=s.domain.items[0]!;
    const invalidors=[
      {mpCost:13,supplyQty:1},
      {mpCost:5,supplyQty:6},
    ];
    invalidors.forEach((invalid,i)=>{const due=i+1;s=add(s,def('fixture.action.started',due,'a.bad',{...first,...invalid,dueSimMs:due,supplyItemId:item.itemId}));});
    s=add(s,def('fixture.action.started',3,'a.good',{...first,mpCost:2,dueSimMs:3}));
    const n=run(s,3);
    expect(n.domain.characters[0]?.currentMP).toBe(10);
    expect(n.domain.items).toEqual(s.domain.items);
    expect(n.domain.actions).toHaveLength(1);expect(n.domain.actions[0]?.state).toBe('RESOLVED');
    expect(n.domain.receipts.map(r=>r.sourceOrderKey.effectOrdinal)).toEqual([1,2,3]);
  });
  it('applies sorted multi-person Downed, locks retreat once, aborts costs without refund, and never reopens exploration on stabilization',()=>{
    let s=newSave();const first=action(s.domain,0),second=action(s.domain,1), exp=s.domain.expedition;
    s=add(s,def('fixture.action.started',2,'a.start',{...first,mpCost:4,dueSimMs:30}));
    s=add(s,def('fixture.action.started',2,'b.start',{...second,mpCost:5,dueSimMs:30}));
    const down={expeditionId:exp.expeditionId,battleId:s.domain.battle.battleId,characterIds:[...exp.partyCharacterIds]};
    expect(()=>add(s,def('fixture.party.downed',4,'down',{...down,characterIds:[...down.characterIds].reverse()}))).toThrow('EVENT_NOT_REGISTERED_OR_INVALID');
    s=add(s,def('fixture.party.downed',4,'down',down));
    s=add(s,def('fixture.party.downed',5,'down',down));
    let n=run(s,5);
    expect(n.domain.expedition).toMatchObject({retreatLocked:true,expeditionStatus:'DISENGAGING',returnRequested:true,firstDownedCharacterId:first.actorId});
    expect(n.domain.downed.map(x=>x.characterId)).toEqual(exp.partyCharacterIds);
    expect(n.domain.receipts.filter(x=>x.receiptType==='fixture.retreat-lock')).toHaveLength(1);
    expect(n.domain.actions.map(a=>a.state)).toEqual(['INTERRUPTED','INTERRUPTED']);
    expect(n.pendingEvents).toHaveLength(0);
    const c=admitCommand(n,cmd('rescue','fixture.stabilize',first.actorId),start+6,rc2FixtureRegistry);
    n=run(c.state,6);
    expect(n.domain.characters[0]).toMatchObject({lifeState:'RECOVERING',currentHP:1,currentMP:8,proficiency:{level:0,progressQ:0}});
    expect(n.domain.expedition.retreatLocked).toBe(true);
    expect(n.domain.expedition.expeditionStatus).toBe('DISENGAGING');
  });
  it('only completes the correctly occupied town job at its pinned deadline',()=>{
    let s=newSave();
    s.domain.characters[2]!.currentHP=2;
    s=add(s,def('fixture.town.completed',70,'a.wrong',{jobId:'fixture-job',expectedRuleVersion:'fixture-wrong'}));
    s=add(s,def('fixture.town.completed',70,'b.correct',{jobId:'fixture-job',expectedRuleVersion:RC2_FIXTURE_RULESET}));
    s=add(s,def('fixture.town.completed',70,'c.replay',{jobId:'fixture-job',expectedRuleVersion:RC2_FIXTURE_RULESET}));
    const n=run(s,70);
    expect(n.domain.jobs[0]).toMatchObject({state:'COMPLETED',outcomeReceiptId:receiptId(s.saveId,['town-job-terminal','fixture-job'])});
    expect(n.domain.characters[2]).toMatchObject({currentHP:20,activityId:null});
    expect(n.domain.receipts).toHaveLength(1);
  });
  it('matches original quest evidence full order, not display time or a second processing event',()=>{
    let s=newSave();
    const older=scheduleEvent(s,def('fixture.fact',1,'first-fact',{caseId:'fixture-discovery',token:'fixture-token'}),rc2FixtureRegistry);s=older.state;
    s=admitCommand(s,cmd('accept','fixture.quest-accept','fixture-quest'),start+1,rc2FixtureRegistry).state;
    const factor={questInstanceId:'fixture-quest',objectiveId:'fixture-objective'};
    s=add(s,def('fixture.quest.fact',2,'older-check',{...factor,sourceReceiptId:receiptId(s.saveId,['fixture',older.event.eventId,1])}));
    const more=scheduleEvent(s,def('fixture.fact',3,'a.new-fact',{caseId:'fixture-discovery',token:'fixture-token'}),rc2FixtureRegistry);
    s=add(more.state,def('fixture.quest.fact',3,'b.new-check',{...factor,sourceReceiptId:receiptId(s.saveId,['fixture',more.event.eventId,1])}));
    let n=run(s,2);expect(n.domain.quests[0]?.status).toBe('ACCEPTED');
    n=run(n,3);expect(n.domain.quests[0]?.status).toBe('VERIFIED');
    n=run(admitCommand(n,cmd('claim.1','fixture.quest-claim','fixture-quest'),start+4,rc2FixtureRegistry).state,4);
    n=run(admitCommand(n,cmd('claim.2','fixture.quest-claim','fixture-quest'),start+5,rc2FixtureRegistry).state,5);
    expect(n.domain.quests[0]?.status).toBe('COMPLETED');
    expect(n.domain.receipts.filter(r=>r.receiptType==='fixture.quest-reward')).toHaveLength(1);
    expect(n.commands.at(-1)?.status).toBe('REJECTED_WITH_REASON');
  });
  it('conserves split stack quantity, rejects repeat/unauthorized transfer, and keeps cargo in transit',()=>{
    let s=newSave();const item=s.domain.items[0]!;
    const a={itemId:item.itemId,transferId:'split',quantity:2,fromContainerId:'fixture-supply',toContainerId:'fixture-cargo'};
    s.domain.authorizedTransfers.push(a);
    s=add(s,def('fixture.item.transfer',3,'a.transfer',a));
    s=add(s,def('fixture.item.transfer',4,'b.repeat',a));
    s=add(s,def('fixture.item.transfer',5,'c.unlisted',{...a,transferId:'unlisted'}));
    let n=run(s,5);
    const split=n.domain.items.find(i=>i.ownerContainerId==='fixture-cargo')!;
    expect(n.domain.items.reduce((t,i)=>t+i.quantity,0)).toBe(5);expect(split.quantity).toBe(2);
    const town={itemId:split.itemId,transferId:'town',quantity:2,fromContainerId:'fixture-cargo',toContainerId:'fixture-town'};
    n.domain.authorizedTransfers.push(town);
    n=run(add(n,def('fixture.item.transfer',6,'d.town',town)),6);
    expect(n.domain.items.find(i=>i.itemId===split.itemId)?.ownerContainerId).toBe('fixture-cargo');
    expect(n.domain.receipts).toHaveLength(1);
  });
  it('keeps safe wallet integer balances and exactly one receipt per authorized payment',()=>{
    let s=newSave();
    const target={walletId:'fixture-wallet',currencyId:'fixture-currency'};
    const debit={...target,paymentId:'test.debit',direction:'DEBIT' as const,amountMinorUnits:70};
    const credit={...target,paymentId:'test.credit',direction:'CREDIT' as const,amountMinorUnits:50};
    const poor={...debit,paymentId:'test.poor',amountMinorUnits:90};
    s.domain.authorizedPayments.push(debit,credit,poor);
    for(const [i,p] of [debit,debit,credit,poor,{...credit,paymentId:'unnamed'}].entries())s=add(s,def('fixture.wallet.effect',i+1,'wallet',p));
    const n=run(s,5);
    expect(n.domain.wallets[0]).toMatchObject({balanceMinorUnits:80,revision:2});
    expect(n.domain.receipts.map(r=>r.effect.paymentId)).toEqual(['test.debit','test.credit']);
  });
  it('excludes diagnostic wall times and normalizes operational collection ordering, yet detects semantic changes',()=>{
    let s=newSave();
    s=add(s,def('fixture.action',3,'third',{caseId:'fixture-test',token:'fixture-item'}));
    s=add(s,def('fixture.fact',2,'second',{caseId:'fixture-test',token:'fixture-item'}));
    const differing=structuredClone(s);
    differing.pendingEvents.reverse();
    differing.lastObservedWallUtcMs+=355;differing.trustedWallUtcMs+=355;
    const hash=(t:typeof s)=>hashTagged('ISEKAI-STATE-V1',timelineSemanticProjection(t,d=>d));
    expect(hash(s)).toBe(hash(differing));
    differing.domain.wallets[0]!.balanceMinorUnits--;
    expect(hash(s)).not.toBe(hash(differing));
  });
});
