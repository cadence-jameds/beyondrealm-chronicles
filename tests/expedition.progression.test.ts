import {expect,it} from 'vitest';
import {admitCommand,advanceTimeline,createTimeline,observeWall,type Canonical,type Timeline} from '../src/kernel';
import {ARGS,reducers,registry} from '../src/game/simulation';
import {initialGame,goodsIn,quote,type Game,count} from '../src/game/town';
import {RECRUITS} from '../src/game/content';
import {MINUTE} from '../src/expedition';
import {maxHP,maxMP} from '../src/rules';
const ID='progress-save', ANCHOR=42_000;
const results:unknown[]=[];
function trial(seed:string, duo:string[]){
 let now=0, j=0, s=createTimeline(ID,ANCHOR,initialGame(ID,seed.repeat(32)));
 const tags:unknown[]=[];
 function wait(ms:number){
   now+=ms;
   let t=advanceTimeline(observeWall(s,ANCHOR+now),registry,reducers,2000);
   while(t.status==='YIELD')t=advanceTimeline(t.state,registry,reducers,2000);
   if(t.status!=='IDLE')throw Error(t.reasonCode);
   s=t.state;
 }
 function cmd(intentType:string,args:Canonical){
   const id=`work-${++j}`;s=admitCommand(s,{intentId:id,intentType,argsSchemaVersion:ARGS,args},ANCHOR+now,registry).state;wait(0);
   const b=s.commands.find(r=>r.intentId===id)!;
   if(b.status!=='COMMITTED') return String(b.resultOrReason);
   return null;
 }
 function buy(item:string,quantity:number){
   if(quantity<=0)return null;
   const q=quote(s.domain,item,now);return cmd('buy',{item,quantity,version:q.version,expires:q.expiresAt,unit:q.total});
 }
 function sell(mat:string){
   for(const i of goodsIn(s.domain,'TOWN_STORAGE',mat))cmd('sell',{itemId:i.id,quantity:i.quantity,version:i.version});
 }
 function itemFor(gear:string,character:string){
   const i=goodsIn(s.domain,'TOWN_STORAGE',gear)[0];
   return i ? cmd('equip',{character,itemId:i.id}):null;
 }
 function heal(){
   for(const c of Object.values(s.domain.characters)){
     if(c.lifeState!=='ALIVE') continue;
     if(c.currentHP<maxHP(c))cmd('job',{character:c.id,kind:'HP',ability:''});
     else if(c.currentMP<maxMP(c))cmd('job',{character:c.id,kind:'MP',ability:''});
   }
   wait(MINUTE);
 }
 function trip(depth:number,route:string,purpose:string,kit=0,shortcut=false){
   const have=count(s.domain,'TOWN_STORAGE','ration'), wanted=depth===4?4:depth===3?3:2;
   if(have<wanted)buy('ration',wanted-have);
   const pots=Math.min(3,count(s.domain,'TOWN_STORAGE','potion')); 
   const err=cmd('depart',{depth:String(depth),route,purpose,policy:'BREAKTHROUGH',cargo:'KEEP_ALL_IF_FITS',rations:Math.min(wanted,count(s.domain,'TOWN_STORAGE','ration')),
     bandages:Math.min(2,count(s.domain,'TOWN_STORAGE','bandage')),potions:pots,tools:kit,shortcut});
   if(err){tags.push({err});return;}
   wait((depth===1?45:depth===3?125:180)*MINUTE);
   tags.push({d:depth,route,reason:s.domain.settlement?.endReason,nodes:s.domain.settlement?.traveled,
     potion:s.domain.settlement?.logs.filter(x=>x.text.includes('藥水')).length,gold:s.domain.gold,hp:Object.values(s.domain.characters).map(c=>c.currentHP),lift:!!s.domain.facts.ElevatorRepaired,boss:!!s.domain.facts.BossFirstDefeated});
 }
 for(const q of ['outer-survey','patrol','lift','ore','queen'])cmd('accept-quest',{quest:q});
 for(const offer of duo)if(cmd('recruit',{offer}))throw Error('hire');
 buy('wood-shield',1);itemFor('wood-shield','hero');buy('toolkit',1);buy('potion',1);
 for(let i=0;i<2;i++) if(s.domain.formation[i]&&s.domain.formation[i]!=='hero'&&!s.domain.formation[i+3])cmd('swap',{from:i,to:i+3});
 if(s.domain.formation[2])cmd('swap',{from:2,to:5});
 trip(1,'LEFT','EXPLORE');
 for(const q of ['outer-survey','patrol'])cmd('turn-in',{quest:q});
 for(const p of RECRUITS)if(!s.domain.offers.includes(p.id)&&p.cost<=s.domain.gold){cmd('recruit',{offer:p.id});break;}
 heal();buy('potion',1);
 trip(3,'RIGHT','EXPLORE',1);
 if(s.domain.facts.ElevatorRepaired)cmd('turn-in',{quest:'lift'});
 heal();
 if(!s.domain.facts.ElevatorRepaired){
   buy('toolkit',1);buy('potion',2); 
   trip(3,'RIGHT','EXPLORE',Math.min(1,count(s.domain,'TOWN_STORAGE','toolkit')));
   if(s.domain.facts.ElevatorRepaired)cmd('turn-in',{quest:'lift'});
 }
 if(!s.domain.facts.ElevatorRepaired){results.push({seed,tags});return;}
 trip(3,'LEFT','RESOURCE');
 cmd('turn-in',{quest:'ore'}); sell('copper-ore'); sell('chitin');
 for(const p of RECRUITS)if(!s.domain.offers.includes(p.id)&&p.cost<=s.domain.gold){cmd('recruit',{offer:p.id});break;}
 heal();
 if(s.domain.gold>=31){
   cmd('job',{character:'hero',kind:'LEARN',ability:'spring'});wait(MINUTE);cmd('set-tactic',{character:'hero',skill:'spring',priority:'first'});
 }
 sell('copper-ore');sell('chitin');
 const need=Math.max(0,4-count(s.domain,'TOWN_STORAGE','ration'));
 buy('ration',Math.min(need,Math.floor(s.domain.gold/4)));
 buy('potion',Math.min(3,Math.floor(s.domain.gold/9)));
 trip(4,'RIGHT','CHALLENGE',0,true);
 results.push({seed,tags,final:!!s.domain.facts.BossFirstDefeated,report:s.domain.settlement,
  bossSource:s.domain.facts.BossFirstDefeated, active:s.domain.active,
  chitin:count(s.domain,'TOWN_STORAGE','chitin')});
}
it('wins the guardian with earned recruits, supplies and the repaired lift, then returns the loot',()=>{
 trial('fe',['recruit.mira','recruit.linn']);
 const result=results[0] as {final?:boolean;active?:Game['active'];report?:Game['settlement'];bossSource?:unknown;chitin?:number};
 expect(result.final,JSON.stringify(result)).toBe(true);
 expect(result.bossSource).toBeDefined();
 expect(result.active).toBe(null);
 expect(result.report?.traveled).toEqual(['mine.n01','mine.n09','mine.n10','mine.n11','mine.n12']);
 expect(result.report?.outcome).toBe('FULL_SUCCESS');
 expect(result.report?.termination).toBe('RETURNED_SAFE');
 expect(result.chitin).toBeGreaterThanOrEqual(3);
},30000);
