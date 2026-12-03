import {describe,expect,it} from 'vitest';
import {admitCommand,advanceTimeline,createTimeline,observeWall,type Canonical,type Timeline} from '../src/kernel';
import {contract,decode,encode} from '../src/game/checkpoint';
import {ARGS,reducers,registry} from '../src/game/simulation';
import {count,currentTown,goodsIn,initialGame,quote,storageHolder,type Game} from '../src/game/town';
import {findWorldRoute,WORLD_NODES,WORLD_EDGES,TOWNS,type TownId} from '../src/game/world';
import {MINUTE,REGIONS,graphOutbound,graphPathCost,regionGraph,estimateReturn,type RegionId} from '../src/expedition';
import {maxHP,maxMP} from '../src/rules';

const ANCHOR=4_200_000;
function driver(){
  let now=0,t=createTimeline('world-integration-save',ANCHOR,initialGame('world-integration-save','54'.repeat(32))),ordinal=0;
  function elapse(ms:number){
    now+=ms;
    let work=advanceTimeline(observeWall(t,ANCHOR+now),registry,reducers,2000);
    for(let i=0;work.status==='YIELD'&&i<4;i++)work=advanceTimeline(work.state,registry,reducers,2000);
    expect(work.status,work.reasonCode).toBe('IDLE');t=work.state;
  }
  function cmd(type:string,args:Canonical,expected='COMMITTED'){
    const intentId=`world-integration-${++ordinal}`;
    t=admitCommand(t,{intentId,intentType:type,argsSchemaVersion:ARGS,args},ANCHOR+now,registry).state;
    elapse(0);
    const result=t.commands.find(c=>c.intentId===intentId);
    expect(result?.status,`${type}: ${JSON.stringify(result?.resultOrReason)}`).toBe(expected);
    return result;
  }
  function buy(def:string,n:number){
    const q=quote(t.domain,def,now);cmd('buy',{item:def,quantity:n,town:currentTown(t.domain),version:q.version,expires:q.expiresAt,unit:q.total});
  }
  function local(def:string){return count(t.domain,'TOWN_STORAGE',def,storageHolder(currentTown(t.domain)));}
  function go(town:TownId){
    const from=currentTown(t.domain), expected=findWorldRoute(t.domain.facts,from,town)!;
    cmd('travel',{town});
    expect(t.domain.journey?.arrivesAt).toBe(now+expected.totalMs);
    elapse(expected.totalMs-1);
    expect(currentTown(t.domain)).toBe(from);
    if(town==='ambermill'||town==='cloudwatch'){
      const bytes=encode(t,1);
      contract.validateSnapshot(bytes,undefined);
      const reloaded=decode(structuredClone(bytes));
      expect(reloaded.domain.journey).toEqual(t.domain.journey);
      t=reloaded;
    }
    elapse(1);
    expect(currentTown(t.domain)).toBe(town);
    expect(t.domain.journey).toBeFalsy();
  }
  function rest(){
    for(const id of t.domain.formation.filter((s):s is string=>s!==null)){
      const c=t.domain.characters[id]!;
      if(c.currentHP<maxHP(c)&&t.domain.gold>=8)cmd('job',{character:id,kind:'HP',ability:''});
      else if(c.currentMP<maxMP(c)&&t.domain.gold>=8)cmd('job',{character:id,kind:'MP',ability:''});
    }
    elapse(MINUTE);
  }
  function depart(region:RegionId,depth='2'){
    return cmd('depart',{region,depth,purpose:'RESOURCE',route:'LEFT',policy:'BREAKTHROUGH',cargo:'KEEP_ALL_IF_FITS',rations:Math.min(3,local('ration')),bandages:Math.min(2,local('bandage')),potions:Math.min(2,local('potion')),tools:0,shortcut:false});
  }
  return {get t(){return t;},get now(){return now;},cmd,buy,local,go,rest,elapse,depart};
}

describe('real game timeline, regional travel, unlocks and settlement',()=>{
  it('registers five real towns, ten connected expedition graphs and positive paths in every region and branch',()=>{
    expect(Object.keys(TOWNS)).toHaveLength(5);
    expect(WORLD_NODES.filter(n=>n.kind==='region')).toHaveLength(10);
    expect(REGIONS).toHaveLength(10);
    expect(WORLD_EDGES.every(e=>e.minutes>0)).toBe(true);
    const facts=Object.fromEntries(REGIONS.map(r=>['world-survey:'+r.id,true]));
    for(const town of Object.values(TOWNS)){
      expect(Object.keys(town.services)).toHaveLength(5);
      for(const graph of REGIONS)expect(findWorldRoute(facts,town.id,graph.id)?.totalMs).toBeGreaterThan(0);
    }
    for (const graph of REGIONS) for (const branch of ['LEFT','MIDDLE','RIGHT'] as const) {
      for (const purpose of ['RESOURCE','EXPLORE','CHALLENGE'] as const) {
        const path=graphOutbound(graph.id,graph.maxDepth,branch,purpose,false);
        expect(graphPathCost(path,false)).toBeGreaterThan(0);
        if(graph.id!=='mine'&&purpose==='CHALLENGE')expect(path.at(-1)).toBe(graph.guardianNodeId);
      }
    }
  });

  it('walks the four new regions through two new service towns using real battle, timing and cargo commands',()=>{
    const x=driver();
    x.cmd('recruit',{offer:'recruit.mira'});
    x.cmd('recruit',{offer:'recruit.linn'});
    x.buy('wood-shield',1);
    x.cmd('equip',{character:'hero',itemId:goodsIn(x.t.domain,'TOWN_STORAGE','wood-shield')[0]!.id});
    x.cmd('swap',{from:0,to:3});
    x.cmd('swap',{from:2,to:5});
    x.cmd('travel',{town:'ambermill'},'REJECTED_WITH_REASON');
    x.cmd('travel',{town:'cloudwatch'},'REJECTED_WITH_REASON');
    const evidence=[];
    for(const region of ['meadow','orchard','quarry','willow','ruins','ferry','marsh','observatory'] as const){
      if(region==='orchard')x.go('ambermill');
      if(region==='willow')x.go('willow-village');
      if(region==='ferry')x.go('ferrytown');
      if(region==='marsh')x.go('cloudwatch');
      const town=currentTown(x.t.domain);
      if(region==='orchard')expect(findWorldRoute(x.t.domain.facts,town,'quarry')).toBeNull();
      if(region==='marsh')expect(findWorldRoute(x.t.domain.facts,town,'observatory')).toBeNull();
      const route=findWorldRoute(x.t.domain.facts,town,region)!;
      if(x.local('ration')<2&&x.t.domain.gold>=8)x.buy('ration',2);
      x.depart(region);
      expect(x.t.domain.active?.plan).toMatchObject({regionId:region,originTownId:town,worldRoute:route.nodes,worldLegs:route.segments});
      x.elapse(120*MINUTE);
      expect(x.t.domain.active).toBeNull();
      expect(currentTown(x.t.domain)).toBe(town);
      const report=x.t.domain.settlement!;
      expect(report.endReason).toBe('OBJECTIVE_DONE');
      expect(report.logs.some(e=>e.kind==='battle')).toBe(true);
      expect(x.t.domain.facts['world-survey:'+region]).toBeDefined();
      expect(x.local(regionGraph(region).dropId)).toBeGreaterThan(0);
      evidence.push([region,town,Math.floor(report.elapsedMs/1000)]);
      for(const entry of goodsIn(x.t.domain,'TOWN_STORAGE',regionGraph(region).dropId,storageHolder(town))){
        if(entry.quantity>0)x.cmd('sell',{itemId:entry.id,quantity:entry.quantity,version:entry.version});
      }
      x.rest();
    }
    expect(x.t.domain.archive).toHaveLength(8);
    console.log('Live ten-region expansion route evidence',JSON.stringify(evidence));
  },30_000);

  it('walks all five regions with real combat and timed town movement',()=>{
    const x=driver();
    x.cmd('depart',{region:'ridge',depth:'1',purpose:'EXPLORE',route:'LEFT',policy:'STANDARD',cargo:'KEEP_ALL_IF_FITS',rations:0,bandages:0,potions:0,tools:0,shortcut:false},'REJECTED_WITH_REASON');
    x.cmd('recruit',{offer:'recruit.mira'});
    x.cmd('recruit',{offer:'recruit.linn'});
    x.buy('wood-shield',1);
    x.cmd('equip',{character:'hero',itemId:goodsIn(x.t.domain,'TOWN_STORAGE','wood-shield')[0]!.id});
    x.cmd('swap',{from:0,to:3});
    x.cmd('swap',{from:2,to:5});
    // Cut raw shopping expenses by using materials actually sold after earlier safer expeditions.
    const evidence=[];
    for(const [i,id] of ['meadow','willow','ruins','ferry','ridge'].entries()){
      if(i===1)x.go('willow-village');
      if(i===3)x.go('ferrytown');
      const region=id as RegionId, town=currentTown(x.t.domain);
      const transit=findWorldRoute(x.t.domain.facts,town,region)!;
      expect(transit.totalMs).toBeGreaterThan(0);
      if(x.local('ration')<2&&x.t.domain.gold>=8)x.buy('ration',2);
      x.depart(region);
      expect(x.t.domain.active?.plan).toMatchObject({regionId:region,originTownId:town,worldRoute:transit.nodes,transitMs:transit.totalMs});
      x.elapse(1_001);
      const onRoad=x.t.domain.active!;
      expect(onRoad.status).toBe('TRAVELING');
      expect(estimateReturn(onRoad,x.t.simCursorMs).remainingMs).toBe(2*transit.totalMs-1);
      x.elapse(120*MINUTE);
      expect(x.t.domain.active).toBeNull();
      expect(currentTown(x.t.domain)).toBe(town);
      const rep=x.t.domain.settlement!;
      expect(rep.regionId).toBe(region);
      expect(rep.traveled).toContain(regionGraph(region).entry);
      expect(rep.logs.some(e=>e.kind==='battle')).toBe(true);
      expect(x.t.domain.facts[`world-survey:${region}`]).toBeDefined();
      evidence.push({region,town,seconds:Math.floor(rep.elapsedMs/1000),end:rep.endReason,nodes:rep.traveled,returned:rep.returned});
      for(const i of goodsIn(x.t.domain,'TOWN_STORAGE',regionGraph(region).dropId,storageHolder(town))){
        if(i.quantity>0)x.cmd('sell',{itemId:i.id,quantity:i.quantity,version:i.version});
      }
      if(i<4)x.rest();
    }
    console.log('Live v0.2 regional evidence',JSON.stringify(evidence));
    expect(x.t.domain.archive).toHaveLength(5);
  },30_000);
});
