import {assertGearRoll,canWearGear,gearNeedsIdentification,type GearRoll} from '../rules/gear-loot';
import {skillAccess} from './skill-access';
import {CONTENT,HERO,ITEMS,QUESTS,RECRUITS} from './content';
import {compareLogical,entityId,canonicalBytes,compareBytes,type LogicalOrderKey} from '../kernel';
import {assertCharacterState,createCharacter,equip,withoutEquipped,learn,learnReason,maxHP,maxMP,spendAttribute,skills,equipment,attributeKeys,type Attribute,type Character} from '../rules';
import type {Expedition,Settlement} from '../expedition/types';
import type {BattleState} from '../rules';
import type {UiLogEntry} from '../ui/model';
import {findWorldRoute,HOME,TOWNS,isTown,isRegion,type RegionId,type Journey,type TownId} from './world';
export type Where='TOWN_STORAGE'|'CHARACTER_EQUIPPED'|'EXPEDITION_SUPPLY'|'EXPEDITION_CARGO'|'SCENE_LOOT'|'LOST'|'CONSUMED';
export type ItemOrigin={expeditionId:string;region:RegionId;party:readonly string[]};
export type Item={id:string;definition:string;quantity:number;where:Where;holder:string;source:string;version:number;gearRoll?:GearRoll;identified?:true;adventureOrigin?:ItemOrigin};
export type Evidence={id:string;key:string;at:LogicalOrderKey};
export type Receipt={id:string;source:string;entity:string;type:string;at:LogicalOrderKey};
export type Job={id:string;kind:'HP'|'MP'|'INJURY'|'LEARN';character:string;ability:string|null;finish:number;cost:number;state:'STARTED'|'COMPLETED'};
export type GameReport=Settlement & {adventureEdition?:'adventure-loot-v1';returned:string[];lost:string[];logs:UiLogEntry[]};
export type Game={
 saveId:string;seed:string;gold:number;characters:Record<string,Character>;portraits:Record<string,string>;
 formation:(string|null)[]; tactic:Record<string,string[]>;
 items:Record<string,Item>;stock:Record<string,number>;stockVersion:Record<string,number>;offers:string[];jobs:Record<string,Job>;
 quests:Record<string,{state:'ACCEPTED'|'SETTLED';at:LogicalOrderKey}>; facts:Record<string,Evidence>; evidence:Evidence[];
 townId?:TownId;residences?:Record<string,TownId>;journey?:Journey;
 tacticConfig?:Record<string,Record<string,{condition:'ALWAYS'|'SELF_HP_BELOW'|'ALLY_HP_BELOW'|'MP_AT_LEAST'|'ENEMY_COUNT_AT_LEAST';value:number;target:'FIRST'|'LOWEST_HP'|'CLOSEST'}>>;
 memories?:Record<string,string[]>;
 starterKit?:true; reportExpedition?:string; storyExpedition?:string;
 receipts:Record<string,Receipt>;active:Expedition|null;battle:BattleState|null;logs:UiLogEntry[];archive:GameReport[];settlement:GameReport|null;
};
export function requireRule(condition:unknown,reason:string):asserts condition{if(!condition)throw Error(reason);}
export const currentTown=(g:Game)=>g.townId??HOME;
export const storageHolder=(town:TownId)=>town===HOME?'town':town;
export const homeOf=(g:Game,id:string)=>g.residences?.[id]??HOME;
export const ownStock=(g:Game,definition?:string)=>goodsIn(g,'TOWN_STORAGE',definition,storageHolder(currentTown(g)));
export const townCount=(g:Game,definition:string)=>count(g,'TOWN_STORAGE',definition,storageHolder(currentTown(g)));
export const nowCast=(k:LogicalOrderKey)=>k.simMs;
const START_ORDER={simMs:0,lane:1,commandSequence:0,effectOrdinal:0} as const;
const byId=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0;
export function record(g:Game,type:string,source:string,entity:string,at:LogicalOrderKey,business:string=source){
 const id=entityId(g.saveId,'receipt',[type,business]);requireRule(!Object.hasOwn(g.receipts,id),'此項成果已經提交');
 g.receipts[id]={id,source,entity,type,at};return id;
}
export function addItem(g:Game,definition:string,quantity:number,where:Where,holder:string,source:string,suffix='0'):Item{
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
 const part=addItem(g,item.definition,qty,where,holder,receipt);
 if(item.adventureOrigin)part.adventureOrigin=structuredClone(item.adventureOrigin);
 return part;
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
const additionalMerch:Partial<Record<TownId,readonly string[]>>={
  mossbridge:['plain-sword','wood-spear','practice-bow','wicker-shield','padded-vest','thread-charm','linen-cap','reed-gloves','trail-boots','hide-buckler'],
  'willow-village':['reed-edge','reed-bow','quilted-jacket','opal-bead'],
  ferrytown:['ford-saber','river-bead','river-boots','watch-helm'],
  ambermill:['tempered-sword','iron-shield','quarry-coat','forge-blade','dusk-gloves'],
  cloudwatch:['iron-lance','wind-bow','layered-coat','amber-amulet','rune-targe','marsh-glaive','cypress-bow'],
};
export const merchandise=(town:TownId):readonly string[]=>[...new Set([...(additionalMerch[town]??[]),...TOWNS[town].merchandise])];
export const sellPrice=(definition:string):number=>{const d=ITEMS[definition];return d&&d.kind!=='quest'&&d.price>0?Math.max(1,Math.floor(d.price/2)):0;};
const beginnerRecruitGear:Readonly<Record<string,string>>={'recruit.ren':'plain-sword','recruit.mira':'practice-bow','recruit.eden':'wood-spear','recruit.linn':'plain-sword'};
export function initialGame(saveId:string,seed:string,options?:{starterKit?:boolean}):Game{
 const hero=createCharacter({id:HERO,name:'林舟',seed,protagonist:true,gear:options?.starterKit?['plain-sword','padded-vest']:['rust-sword','linen-coat']});
 const g:Game={saveId,seed,gold:150,characters:{[HERO]:hero},portraits:{[HERO]:HERO},formation:[null,HERO,null,null,null,null,null,null,null],tactic:{},items:{},stock:{},stockVersion:{},offers:[],jobs:{},quests:{},facts:{},evidence:[],receipts:{},active:null,battle:null,logs:[],archive:[],settlement:null};
 if(options?.starterKit)g.starterKit=true;
 for(const [id,def] of Object.entries(ITEMS)){if(def?.stock&&(g.starterKit?merchandise(HOME):TOWNS[HOME].merchandise).includes(id)){g.stock[id]=def.stock;g.stockVersion[id]=1;}}
 for(const item of new Set(Object.values(hero.equipped)))addItem(g,item,1,'CHARACTER_EQUIPPED',HERO,'genesis');
 addItem(g,'ration',5,'TOWN_STORAGE','town','genesis');addItem(g,'bandage',2,'TOWN_STORAGE','town','genesis');
 return g;
}
export function requireCharacter(g:Game,id:string){const c=Object.hasOwn(g.characters,id)?g.characters[id]:undefined;requireRule(c,'找不到人物');return c;}
export function available(g:Game,id:string){const c=requireCharacter(g,id);requireRule(c.lifeState==='ALIVE','該人物目前不在名冊的可用狀態');requireRule(!c.recoveryJobId,'人物正在接受城鎮服務');requireRule(!g.active?.plan.partyCharacterIds.includes(id)&&!g.journey?.party.includes(id),'人物正在遠征或移動');requireRule(homeOf(g,id)===currentTown(g),'人物目前在另一個城鎮');return c;}
export function recruit(g:Game,offer:string,seed:string,source:string,k:LogicalOrderKey){
 const p=RECRUITS.find(r=>r.id===offer);requireRule(!g.journey,'移動途中無法招募');requireRule(p&&(p.town??HOME)===currentTown(g)&&!g.offers.includes(offer),'這位夥伴已受聘或不在候選名單');
 requireRule(g.gold>=p.cost,'銀幣不足');
 const id=entityId(g.saveId,'character',[offer,CONTENT,'first-hire']);
 const gear=(g.starterKit?beginnerRecruitGear[offer]:undefined)??p.gear;
 const c=createCharacter({id,name:p.name,seed,gear:[gear],baseHP:p.hp,...(p.learned?{learned:p.learned}:offer==='recruit.eden'?{learned:['ember']}:offer==='recruit.linn'?{learned:['spring']}:{})});
 g.characters[id]=c;if(currentTown(g)!==HOME)(g.residences??={})[id]=currentTown(g);g.portraits[id]=offer;g.gold-=p.cost;g.offers.push(offer);addItem(g,gear,1,'CHARACTER_EQUIPPED',id,source);
 if(!g.active){const free=g.formation.indexOf(null);if(free>=0&&g.formation.filter(Boolean).length<5)g.formation[free]=id;}
 return record(g,'recruit',source,id,k,offer);
}
export function quote(g:Game,id:string,sim:number){
 const item=ITEMS[id],town=currentTown(g);requireRule(item&&merchandise(town).includes(id),'此城鎮沒有販售此物品');
 const key=town===HOME?id:town+':'+id;const bucket=Math.floor(sim/120000);
 const total=Math.max(1,item.price+(town==='ferrytown'&&id==='ration'?1:town==='willow-village'&&id==='potion'?-2:0));
 return {total,version:g.stockVersion[key]??0,expiresAt:(bucket+1)*120000,stock:item.stock?g.stock[key]??item.stock:null,town,key};
}
export function buy(g:Game,id:string,n:number,version:number,expiresAt:number,unit:number,source:string,k:LogicalOrderKey,town?:string){
 requireRule(!g.journey,'移動途中無法交易');
 const q=quote(g,id,k.simMs);
 requireRule(town===undefined||town===q.town,'此報價屬於另一城鎮，請重新確認');
 requireRule(Number.isInteger(n)&&n>=1&&n<=20,'每次可選 1 至 20 件');
 requireRule(k.simMs<expiresAt&&q.expiresAt===expiresAt&&q.version===version&&q.total===unit,'報價已變更或到期，請重新確認');
 requireRule(q.stock===null||q.stock>=n,'商店庫存不足');requireRule(g.gold>=unit*n,'銀幣不足');
 if(q.stock!==null){g.stock[q.key]=q.stock-n;g.stockVersion[q.key]=version+1;}
 g.gold-=unit*n;const bag=storageHolder(q.town);
 if(ITEMS[id]?.kind==='gear'){for(let i=0;i<n;i++)addItem(g,id,1,'TOWN_STORAGE',bag,source,String(i));}
 else addItem(g,id,n,'TOWN_STORAGE',bag,source);
 return record(g,'purchase',source,id,k);
}
export function sell(g:Game,id:string,qty:number,version:number,source:string,k:LogicalOrderKey){
 const i=Object.hasOwn(g.items,id)?g.items[id]:undefined;
 requireRule(!g.journey&&i?.where==='TOWN_STORAGE'&&i.holder===storageHolder(currentTown(g))&&i.version===version,'只能販售仍在城庫且報價未變動的物資');
 const price=sellPrice(i.definition);requireRule(price>0,'任務物品不可販售');
 transfer(g,i,qty,'CONSUMED','merchant',source,k);g.gold+=price*qty;
 return record(g,'sale',source,id,k);
}
export function identificationCost(i:Item):number{
 return i.gearRoll?.rarity==='MAGIC'?5:i.gearRoll?.rarity==='RARE'?12:i.gearRoll?.rarity==='UNIQUE'?18:0;
}
export function identifyGear(g:Game,itemId:string,version:number,source:string,k:LogicalOrderKey){
 const i=Object.hasOwn(g.items,itemId)?g.items[itemId]:undefined;
 requireRule(!g.journey&&i?.where==='TOWN_STORAGE'&&i.holder===storageHolder(currentTown(g))&&i.version===version,'只能鑑定本鎮城庫中未變動的裝備');
 requireRule(i.identified!==true&&gearNeedsIdentification(i.gearRoll),'這件裝備不需要鑑定');
 const fee=identificationCost(i);requireRule(g.gold>=fee,'銀幣不足');
 record(g,'gear-identified',source,i.id,k,i.id);
 g.gold-=fee;i.identified=true;i.version++;return i;
}
export function equipOwned(g:Game,character:string,itemId:string,source:string,k:LogicalOrderKey){
 const c=available(g,character), i=Object.hasOwn(g.items,itemId)?g.items[itemId]:undefined;
 requireRule(i?.where==='TOWN_STORAGE'&&i.holder===storageHolder(currentTown(g))&&ITEMS[i.definition]?.kind==='gear','城庫沒有這件可裝備物品');
 requireRule(canWearGear(i.gearRoll,i.identified),'先請商人鑑定這件裝備');
 const next=equip(c,i.definition,i.gearRoll); const kept=new Set(Object.values(next.equipped));const old=goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id);
 for(const item of old)if(!kept.has(item.definition)||item.definition===i.definition)transfer(g,item,1,'TOWN_STORAGE',storageHolder(currentTown(g)),source,k);
 transfer(g,i,1,'CHARACTER_EQUIPPED',c.id,source,k);g.characters[c.id]=next;
}
export function unequipOwned(g:Game,character:string,itemId:string,source:string,k:LogicalOrderKey){
 const c=available(g,character),i=Object.hasOwn(g.items,itemId)?g.items[itemId]:undefined;
 requireRule(i?.where==='CHARACTER_EQUIPPED'&&i.holder===character&&ITEMS[i.definition]?.kind==='gear','該角色沒有穿戴這件裝備');
 const next=withoutEquipped(c,i.definition);
 transfer(g,i,1,'TOWN_STORAGE',storageHolder(currentTown(g)),source,k);g.characters[c.id]=next;
}
export function changeStat(g:Game,id:string,key:string){requireRule(attributeKeys.includes(key as Attribute),'找不到此屬性');g.characters[id]=spendAttribute(available(g,id),key as Attribute);}
export function trainingReason(g:Game,c:Character,ability:string):string|null{
 const source=Object.hasOwn(skillAccess,ability)?skillAccess[ability]:undefined;
 if(!source)return '找不到這項技藝';
 if(c.learned.includes(ability))return '已習得';
 if(source.kind==='future')return '此章未開放學習來源';
 if(c.characterLevel<source.level)return `角色須達 Lv.${source.level}`;
 if(source.kind==='mentor'&&!source.towns.includes(currentTown(g)))return '此地導師不教授這項技藝';
 if(source.kind==='book'&&townCount(g,source.itemId)<1)return '需要先把技能書帶回本鎮城庫';
 return learnReason(c,ability);
}
export function startJob(g:Game,character:string,kind:Job['kind'],ability:string|null,source:string,k:LogicalOrderKey){
 const c=available(g,character);const {costs,duration}=localJobs(g);
 if(kind==='LEARN'){requireRule(ability&&Object.hasOwn(skills,ability),'找不到這項技藝');const why=trainingReason(g,c,ability);requireRule(!why,why??'無法學習');}
 if(kind==='HP')requireRule(c.currentHP<maxHP(c),'生命已滿');
 if(kind==='MP')requireRule(c.currentMP<maxMP(c),'魔力已滿');
 if(kind==='INJURY')requireRule(c.traumaLoad>0||c.injuryGrade!=='NONE','無須處理長期傷勢');
 requireRule(g.gold>=costs[kind],'銀幣不足');const id=entityId(g.saveId,'job',[source]);
 const knowledge=kind==='LEARN'&&ability?skillAccess[ability]:undefined;
 if(knowledge?.kind==='book')moveUnits(g,'TOWN_STORAGE',knowledge.itemId,1,'CONSUMED',id,source,k,storageHolder(currentTown(g)));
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
 return townCount(g,q.key);
}
export function acceptQuest(g:Game,id:string,source:string,k:LogicalOrderKey){
 const q=questDef(id);requireRule(!g.active&&!g.journey&&(q.town??HOME)===currentTown(g),'請到委託所在地的冒險者工會接取');requireRule(!g.quests[id],'已接取此委託');g.quests[id]={state:'ACCEPTED',at:k};return record(g,'quest-accepted',source,id,k,id);
}
export function turnInQuest(g:Game,id:string,source:string,k:LogicalOrderKey){
 const q=questDef(id), entry=g.quests[id];requireRule(!g.active&&!g.journey&&(q.town??HOME)===currentTown(g),'請回委託所在地的冒險者工會交付');requireRule(entry?.state==='ACCEPTED','還沒接取或已領取報酬');
 requireRule(evidenceCount(g,id)>=q.qty,'尚未符合交付條件');
 if(q.policy==='TURN_IN_REQUIRED')moveUnits(g,'TOWN_STORAGE',q.key,q.qty,'CONSUMED','npc.clerk',source,k,storageHolder(currentTown(g)));
 const r=record(g,'quest-reward',source,id,k,id);entry.state='SETTLED';g.gold+=q.reward;return r;
}
export function localJobs(g:Game){
 const town=currentTown(g);
 return {costs:{HP:town==='willow-village'?6:8,MP:8,INJURY:town==='willow-village'?13:18,LEARN:town==='ferrytown'?24:21},duration:{HP:25000,MP:20000,INJURY:town==='willow-village'?32000:45000,LEARN:35000}};
}
export function beginJourney(g:Game,target:TownId,source:string,k:LogicalOrderKey){
 requireRule(!g.active&&!g.journey,'必須先完成遠征或移動');
 const from=currentTown(g);requireRule(from!==target,'隊伍已在這裡');
 const route=findWorldRoute(g.facts,from,target);requireRule(route&&route.totalMs>0,'路線還沒有解鎖。先完成相鄰區域的勘查。');
 const party=g.formation.filter((s):s is string=>s!==null);
 for(const id of party){const c=available(g,id);requireRule(c.currentHP>0,'傷員需要先接受治療');}
 const id=entityId(g.saveId,'town-journey',[source]);
 const j:Journey={id,from,to:target,route,party,departedAt:k.simMs,arrivesAt:k.simMs+route.totalMs};
 g.journey=j;record(g,'journey-depart',source,target,k,id);return j;
}
export function finishJourney(g:Game,id:string,source:string,k:LogicalOrderKey){
 const j=g.journey;if(!j||j.id!==id||j.arrivesAt!==k.simMs)return false;
 for(const c of j.party)(g.residences??={})[c]=j.to;
 g.townId=j.to;delete g.journey;
 record(g,'journey-arrival',source,j.to,k,id);return true;
}
export function validateGame(g:Game){
 requireRule(g.characters[HERO]?.protagonist&&g.characters[HERO].lifeState!=='DEAD','缺少合法主角');
 requireRule(Number.isSafeInteger(g.gold)&&g.gold>=0,'錢包餘額非法');
 const inFormation=g.formation.filter((id):id is string=>id!==null);
 requireRule(g.formation.length===9&&new Set(inFormation).size===inFormation.length&&inFormation.length<=5&&inFormation.includes(HERO)&&inFormation.every(id=>g.characters[id]),'隊形非法');
 requireRule(isTown(currentTown(g))&&homeOf(g,HERO)===currentTown(g),'隊伍所在地資料非法');
 if(g.journey)requireRule(!g.active&&g.journey.from===currentTown(g)&&isTown(g.journey.to)&&g.journey.arrivesAt>g.journey.departedAt&&g.journey.route.totalMs===g.journey.arrivesAt-g.journey.departedAt&&g.journey.party.includes(HERO),'旅行時間或占用非法');
 for(const [id,town] of Object.entries(g.residences??{}))requireRule(g.characters[id]&&isTown(town),'人物地點資料非法');
 const gearRollIds=new Set<string>();
 for(const i of Object.values(g.items)){
  requireRule((i.where!=='TOWN_STORAGE'||i.holder==='town'||isTown(i.holder))&&Object.hasOwn(ITEMS,i.definition)&&Number.isSafeInteger(i.quantity)&&i.quantity>0,'物品帳本異常');
  if(i.adventureOrigin){
   const o=i.adventureOrigin;
   requireRule(isRegion(o.region)&&typeof o.expeditionId==='string'&&Array.isArray(o.party)&&o.party.length<=5&&o.party.includes(HERO)&&new Set(o.party).size===o.party.length&&o.party.every(id=>Object.hasOwn(g.characters,id)),'遠征物品來源無效');
  }
  if(i.gearRoll){
   const base=equipment[i.definition];requireRule(base&&i.quantity===1,'詞綴裝備不得堆疊');
   assertGearRoll(i.definition,base,i.gearRoll);
   requireRule(!gearRollIds.has(i.gearRoll.id),'詞綴裝備實例重複');gearRollIds.add(i.gearRoll.id);
  }
  if(i.identified!==undefined)requireRule(i.identified===true&&gearNeedsIdentification(i.gearRoll),'鑑定資料不合法');
  if(i.where==='CHARACTER_EQUIPPED')requireRule(canWearGear(i.gearRoll,i.identified),'不能穿戴未鑑定裝備');
 }

 for(const c of Object.values(g.characters)){
  assertCharacterState(c);
  const actual=goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id).map(x=>x.definition).sort();
  requireRule(JSON.stringify(actual)===JSON.stringify([...new Set(Object.values(c.equipped))].sort()),'裝備保管與槽位不一致');
  const worn=goodsIn(g,'CHARACTER_EQUIPPED',undefined,c.id);
  requireRule(Object.keys(c.equippedRolls??{}).length===worn.filter(i=>i.gearRoll!==undefined).length,'穿戴詞綴帳本與角色不符');
  for(const item of worn){
   const primary=equipment[item.definition]?.slots[0];requireRule(primary&&compareBytes(canonicalBytes(c.equippedRolls?.[primary]??null),canonicalBytes(item.gearRoll??null))===0,'穿戴詞綴帳本與角色不符');
  }
  if(c.recoveryJobId)requireRule(g.jobs[c.recoveryJobId]?.state==='STARTED'&&g.jobs[c.recoveryJobId]?.character===c.id&&!g.active?.plan.partyCharacterIds.includes(c.id),'占用資料不一致');
 }
}
