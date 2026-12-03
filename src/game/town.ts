import {CONTENT,HERO,ITEMS,NPCS,QUESTS,RECRUITS} from './content';
import {compareLogical,entityId,type LogicalOrderKey} from '../kernel';
import {assertCharacterState,createCharacter,equip,learn,learnReason,maxHP,maxMP,spendAttribute,skills,equipment,attributeKeys,type Attribute,type Character} from '../rules';
import type {Expedition,Settlement} from '../expedition/types';
import type {BattleState} from '../rules';
import type {UiLogEntry} from '../ui/model';
export type Where='TOWN_STORAGE'|'CHARACTER_EQUIPPED'|'EXPEDITION_SUPPLY'|'EXPEDITION_CARGO'|'SCENE_LOOT'|'LOST'|'CONSUMED';
export type Item={id:string;definition:string;quantity:number;where:Where;holder:string;source:string;version:number};
export type Evidence={id:string;key:string;at:LogicalOrderKey};
export type Receipt={id:string;source:string;entity:string;type:string;at:LogicalOrderKey};
export type Job={id:string;kind:'HP'|'MP'|'INJURY'|'LEARN';character:string;ability:string|null;finish:number;cost:number;state:'STARTED'|'COMPLETED'};
export type GameReport=Settlement & {returned:string[];lost:string[];logs:UiLogEntry[]};
export type Game={
 saveId:string;seed:string;gold:number;characters:Record<string,Character>;portraits:Record<string,string>;
 formation:(string|null)[]; tactic:Record<string,string[]>;
 items:Record<string,Item>;stock:Record<string,number>;stockVersion:Record<string,number>;offers:string[];jobs:Record<string,Job>;
 quests:Record<string,{state:'ACCEPTED'|'SETTLED';at:LogicalOrderKey}>; facts:Record<string,Evidence>; evidence:Evidence[];
 receipts:Record<string,Receipt>;active:Expedition|null;battle:BattleState|null;logs:UiLogEntry[];archive:GameReport[];settlement:GameReport|null;
};
export function requireRule(condition:unknown,reason:string):asserts condition{if(!condition)throw Error(reason);}
export const nowCast=(k:LogicalOrderKey)=>k.simMs;
const START_ORDER={simMs:0,lane:1,commandSequence:0,effectOrdinal:0} as const;
const byId=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0;
export function record(g:Game,type:string,source:string,entity:string,at:LogicalOrderKey,business:string=source){
 const id=entityId(g.saveId,'receipt',[type,business]);requireRule(!Object.hasOwn(g.receipts,id),'此項成果已經提交');
 g.receipts[id]={id,source,entity,type,at};return id;
}
export function addItem(g:Game,definition:string,quantity:number,where:Where,holder:string,source:string,suffix='0'){
 requireRule(ITEMS[definition]&&Number.isSafeInteger(quantity)&&quantity>0,'物品資料不合法');
 requireRule(ITEMS[definition].kind!=='gear'||quantity===1,'裝備不可堆疊');
 const id=entityId(g.saveId,'item',[source,definition,suffix]);
 requireRule(!Object.hasOwn(g.items,id),'此來源的物品已經存在');
 return g.items[id]={id,definition,quantity,where,holder,source,version:1};
}
export function transfer(g:Game,item:Item,qty:number,where:Where,holder:string,source:string,k:LogicalOrderKey){
 requireRule(item.quantity>=qty&&Number.isSafeInteger(qty)&&qty>0,'物品數量不足');
 requireRule(item.where!=='CONSUMED'&&item.where!=='LOST','物品已經離開可流通的容器');
 const receipt=record(g,'item-transfer',source,item.id,k,`${source}:${item.id}:${where}`);
 if(item.quantity===qty){item.where=where;item.holder=holder;item.version++;return item;}
 item.quantity-=qty;item.version++;
 return addItem(g,item.definition,qty,where,holder,receipt);
}
export function goodsIn(g:Game,where:Where,definition?:string,holder?:string){
 return Object.values(g.items).filter(i=>i.where===where&&(definition===undefined||i.definition===definition)&&(holder===undefined||i.holder===holder)).sort(byId);
}
export function count(g:Game,where:Where,definition:string,holder?:string){return goodsIn(g,where,definition,holder).reduce((n,i)=>n+i.quantity,0);}
export function moveUnits(g:Game,from:Where,def:string,n:number,to:Where,holder:string,source:string,k:LogicalOrderKey,fromHolder?:string){
 requireRule(count(g,from,def,fromHolder)>=n,'物資數量不足');
 const moved:Item[]=[];
 for(const i of goodsIn(g,from,def,fromHolder)){if(n<=0)break;const qty=Math.min(i.quantity,n);moved.push(transfer(g,i,qty,to,holder,source,k));n-=qty;}
 return moved;
}
export function initialGame(saveId:string,seed:string):Game{
 const hero=createCharacter({id:HERO,name:'林舟',seed,protagonist:true,gear:['rust-sword','linen-coat']});
 const g:Game={saveId,seed,gold:150,characters:{[HERO]:hero},portraits:{[HERO]:HERO},formation:[null,HERO,null,null,null,null,null,null,null],tactic:{},items:{},stock:{},stockVersion:{},offers:[],jobs:{},quests:{},facts:{},evidence:[],receipts:{},active:null,battle:null,logs:[],archive:[],settlement:null};
 for(const [id,def] of Object.entries(ITEMS)){if(def?.stock){g.stock[id]=def.stock;g.stockVersion[id]=1;}}
 for(const item of new Set(Object.values(hero.equipped)))addItem(g,item,1,'CHARACTER_EQUIPPED',HERO,'genesis');
 addItem(g,'ration',5,'TOWN_STORAGE','town','genesis');addItem(g,'bandage',2,'TOWN_STORAGE','town','genesis');
 return g;
}
export function requireCharacter(g:Game,id:string){const c=Object.hasOwn(g.characters,id)?g.characters[id]:undefined;requireRule(c,'找不到人物');return c;}
export function available(g:Game,id:string){const c=requireCharacter(g,id);requireRule(c.lifeState==='ALIVE','該人物目前不在名冊的可用狀態');requireRule(!c.recoveryJobId,'人物正在接受城鎮服務');requireRule(!g.active?.plan.partyCharacterIds.includes(id),'人物正在遠征');return c;}
export function recruit(g:Game,offer:string,seed:string,source:string,k:LogicalOrderKey){
 const p=RECRUITS.find(r=>r.id===offer);requireRule(p&&!g.offers.includes(offer),'這位夥伴已受聘或不在候選名單');
 requireRule(g.gold>=p.cost,'銀幣不足');
 const id=entityId(g.saveId,'character',[offer,CONTENT,'first-hire']);
 const c=createCharacter({id,name:p.name,seed,gear:[p.gear],baseHP:p.hp,...(offer==='recruit.eden'?{learned:['ember']}:offer==='recruit.linn'?{learned:['spring']}:{})});
 g.characters[id]=c;g.portraits[id]=offer;g.gold-=p.cost;g.offers.push(offer);addItem(g,p.gear,1,'CHARACTER_EQUIPPED',id,source);
 if(!g.active){const free=g.formation.indexOf(null);if(free>=0&&g.formation.filter(Boolean).length<5)g.formation[free]=id;}
 return record(g,'recruit',source,id,k,offer);
}
export function quote(g:Game,id:string,sim:number){const item=ITEMS[id];requireRule(item&&(item.kind==='gear'||item.kind==='supply'),'非商店販售項目');const bucket=Math.floor(sim/120000); return {total:item.price,version:g.stockVersion[id]??0,expiresAt:(bucket+1)*120000,stock:item.stock?g.stock[id]??0:null};}
export function buy(g:Game,id:string,n:number,version:number,expiresAt:number,unit:number,source:string,k:LogicalOrderKey){
 const q=quote(g,id,k.simMs);
 requireRule(Number.isInteger(n)&&n>=1&&n<=20,'每次可選 1 至 20 件');
 requireRule(k.simMs<expiresAt&&q.expiresAt===expiresAt&&q.version===version&&q.total===unit,'報價已變更或到期，請重新確認');
 requireRule(q.stock===null||q.stock>=n,'商店庫存不足');requireRule(g.gold>=unit*n,'銀幣不足');
 if(q.stock!==null){g.stock[id]=q.stock-n;g.stockVersion[id]=version+1;}
 g.gold-=unit*n;
 if(ITEMS[id]?.kind==='gear'){for(let i=0;i<n;i++)addItem(g,id,1,'TOWN_STORAGE','town',source,String(i));}
 else addItem(g,id,n,'TOWN_STORAGE','town',source);
 return record(g,'purchase',source,id,k);
}
export function sell(g:Game,id:string,qty:number,version:number,source:string,k:LogicalOrderKey){
 const i=Object.hasOwn(g.items,id)?g.items[id]:undefined;
 requireRule(i?.where==='TOWN_STORAGE'&&i.version===version,'只能販售仍在城庫且報價未變動的物資');
 const p=ITEMS[i.definition];requireRule(p&&p.price>0&&p.kind!=='quest','任務物品不可販售');
 transfer(g,i,qty,'CONSUMED','merchant',source,k);g.gold+=Math.max(1,Math.floor(p.price/2))*qty;
 return record(g,'sale',source,id,k);
}
export function equipOwned(g:Game,character:string,itemId:string,source:string,k:LogicalOrderKey){
 const c=available(g,character), i=Object.hasOwn(g.items,itemId)?g.items[itemId]:undefined;
 requireRule(i?.where==='TOWN_STORAGE'&&ITEMS[i.definition]?.kind==='gear','城庫沒有這件可裝備物品');
 const next=equip(c,i.definition); const kept=new Set(Object.values(next.equipped));const old=goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id);
 for(const item of old)if(!kept.has(item.definition)||item.definition===i.definition)transfer(g,item,1,'TOWN_STORAGE','town',source,k);
 transfer(g,i,1,'CHARACTER_EQUIPPED',c.id,source,k);g.characters[c.id]=next;
}
export function changeStat(g:Game,id:string,key:string){requireRule(attributeKeys.includes(key as Attribute),'找不到此屬性');g.characters[id]=spendAttribute(available(g,id),key as Attribute);}
export function startJob(g:Game,character:string,kind:Job['kind'],ability:string|null,source:string,k:LogicalOrderKey){
 const c=available(g,character);const costs={HP:8,MP:8,INJURY:18,LEARN:21};const duration={HP:25000,MP:20000,INJURY:45000,LEARN:35000};
 if(kind==='LEARN'){requireRule(ability&&Object.hasOwn(skills,ability),'找不到技藝');const why=learnReason(c,ability);requireRule(!why,why??'無法學習');}
 if(kind==='HP')requireRule(c.currentHP<maxHP(c),'生命已滿');
 if(kind==='MP')requireRule(c.currentMP<maxMP(c),'魔力已滿');
 if(kind==='INJURY')requireRule(c.traumaLoad>0||c.injuryGrade!=='NONE','無須處理長期傷勢');
 requireRule(g.gold>=costs[kind],'銀幣不足');const id=entityId(g.saveId,'job',[source]);
 const j:Job={id,kind,character,ability,finish:k.simMs+duration[kind],cost:costs[kind],state:'STARTED'};
 g.jobs[id]=j;g.gold-=j.cost;c.recoveryJobId=id;record(g,'job-start',source,id,k);return j;
}
export function finishJob(g:Game,id:string,source:string,k:LogicalOrderKey){
 const j=g.jobs[id];if(!j||j.state!=='STARTED'||k.simMs!==j.finish)return false;
 let c=requireCharacter(g,j.character);requireRule(c.recoveryJobId===id&&!g.active?.plan.partyCharacterIds.includes(c.id),'城鎮工作占用不一致');
 delete c.recoveryJobId;
 if(j.kind==='HP')c.currentHP=maxHP(c);if(j.kind==='MP')c.currentMP=maxMP(c);
 if(j.kind==='INJURY'){c.injuryGrade='NONE';c.traumaLoad=Math.max(0,c.traumaLoad-2);}
 if(j.kind==='LEARN'&&j.ability){c=learn(c,j.ability);g.characters[c.id]=c;}
 j.state='COMPLETED';record(g,'job-complete',source,id,k,id);return true;
}
export function questDef(id:string){const q=QUESTS.find(i=>i.id===id);requireRule(q,'找不到委託');return q;}
export function evidenceCount(g:Game,id:string){const q=questDef(id), entry=g.quests[id];if(!entry)return 0;
 if(q.policy==='HISTORICAL_FACT')return g.facts[q.key]?1:0;
 if(q.policy==='AFTER_ACCEPT')return g.evidence.filter(e=>e.key===q.key&&compareLogical(e.at,entry.at)>0).length;
 return count(g,'TOWN_STORAGE',q.key);
}
export function acceptQuest(g:Game,id:string,source:string,k:LogicalOrderKey){
 questDef(id);requireRule(!g.quests[id],'已接取此委託');g.quests[id]={state:'ACCEPTED',at:k};return record(g,'quest-accepted',source,id,k,id);
}
export function turnInQuest(g:Game,id:string,source:string,k:LogicalOrderKey){
 const q=questDef(id), entry=g.quests[id];requireRule(entry?.state==='ACCEPTED','還沒接取或已領取報酬');
 requireRule(evidenceCount(g,id)>=q.qty,'尚未符合交付條件');
 if(q.policy==='TURN_IN_REQUIRED')moveUnits(g,'TOWN_STORAGE',q.key,q.qty,'CONSUMED','npc.clerk',source,k);
 const r=record(g,'quest-reward',source,id,k,id);entry.state='SETTLED';g.gold+=q.reward;return r;
}
export function validateGame(g:Game){
 requireRule(g.characters[HERO]?.protagonist&&g.characters[HERO].lifeState!=='DEAD','缺少合法主角');
 requireRule(Number.isSafeInteger(g.gold)&&g.gold>=0,'錢包餘額非法');
 const inFormation=g.formation.filter((id):id is string=>id!==null);
 requireRule(g.formation.length===9&&new Set(inFormation).size===inFormation.length&&inFormation.length<=5&&inFormation.includes(HERO)&&inFormation.every(id=>g.characters[id]),'隊形非法');
 for(const i of Object.values(g.items)){requireRule(Object.hasOwn(ITEMS,i.definition)&&Number.isSafeInteger(i.quantity)&&i.quantity>0,'物品帳本異常');}
 for(const c of Object.values(g.characters)){
  assertCharacterState(c);
  const actual=goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id).map(x=>x.definition).sort();
  requireRule(JSON.stringify(actual)===JSON.stringify([...new Set(Object.values(c.equipped))].sort()),'裝備保管與槽位不一致');
  if(c.recoveryJobId)requireRule(g.jobs[c.recoveryJobId]?.state==='STARTED'&&g.jobs[c.recoveryJobId]?.character===c.id&&!g.active?.plan.partyCharacterIds.includes(c.id),'占用資料不一致');
 }
}
