import type {BattleJournalView,BattleRecapAction} from '../game/battle-recap';

export type BeatTone='attack'|'danger'|'heal'|'ward'|'rescue'|'neutral';
type Moment={id:string;at:string;label:string;tone:BeatTone;text:string;facts:string[];tactics?:readonly string[];weight:number};
const injuries={NONE:'無傷勢',MINOR:'輕傷',MODERATE:'中度傷',SEVERE:'重傷',CRITICAL:'危急'} as const;
const isParty=(a:BattleRecapAction,b:BattleJournalView,v:'actor'|'target')=>{
 const resolved=v==='actor'?a.actorSide:a.targetSide;
 if(resolved)return resolved==='party';
 const label=a[v];return Boolean(label&&b.members.some(m=>m.name===label)&&!b.enemies.some(e=>e.name===label));
};
const ending={WON:'獲勝',RETREAT:'撤出戰鬥',PROTECTED_RECOVERY:'進入保護救援',ACTIVE:'交戰中'} as const;
const nameInStory=(name:string,side?:string)=>{
 const numbered=side==='enemy'?/^(.*) ([1-9][0-9]*)$/.exec(name):null;
 return numbered?'第 '+numbered[2]+' 隻'+numbered[1]:name;
};
const relation=(a:BattleRecapAction)=>a.target?(a.target===a.actor?'自己':nameInStory(a.target,a.targetSide)):'未記錄目標';
export const battleSeconds=(ms:number)=>Number.isFinite(ms)?(Math.max(ms,0)/1000).toFixed(1)+' 秒':'時間未記錄';
function extra(a:BattleRecapAction,b:BattleJournalView):string[]{
 return [
  ...(a.targetHP!==undefined&&(isParty(a,b,a.target?'target':'actor'))?[((a.target??a.actor)+' 剩餘 '+a.targetHP+' HP')]:[]),
  ...(a.mpCost&&a.mpCost>0?['耗用 '+a.mpCost+' MP']:[]),
  ...(a.actorMP!==undefined&&isParty(a,b,'actor')&&(a.mpCost??0)>0?['剩餘 '+a.actorMP+' MP']:[]),
 ];
}
export function describeMoment(a:BattleRecapAction,b:BattleJournalView):Moment{
 const learned=a.skill??(a.kind==='STARTED'&&a.detail.startsWith('開始')?a.detail.slice(2):a.kind==='RESOLVED'&&a.detail.endsWith('已完成。')?a.detail.slice(0,-4):undefined);
 const actor=nameInStory(a.actor,a.actorSide),target=relation(a),weapon=learned??'攻擊',skill=learned?'「'+learned+'」':'攻擊';
 const ally=isParty(a,b,'actor'), allyTarget=isParty(a,b,'target');
 const tone:BeatTone=allyTarget?'danger':'attack';
 const result=(label:string,tone:BeatTone,text:string,weight=0):Moment=>({id:a.id,at:battleSeconds(a.elapsedMs),label,tone,text,facts:extra(a,b),weight,...(a.tacticTrace?.length?{tactics:a.tacticTrace}:{})});
 switch(a.kind){
  case 'STARTED':
   if(a.skill==='調整站位')return result('移動','neutral',actor+'準備換位。');
   if(a.skill==='防守等待')return result('等待','neutral',actor+'暫時找不到可以出手的目標。');
   return result('施招',ally?'attack':'danger',actor+'對'+target+'使出'+skill+'。');
  case 'HIT':{
   const miss=a.missed??a.detail.includes('未命中'),intercepted=a.intercepted??a.detail.includes('掩護攔截');
   const intro=intercepted&&a.target?a.target+'替同伴掩護。':'';
   if(miss)return result('落空','neutral',intro+actor+'的'+skill+'沒有命中'+target+'。',intercepted?18:0);
   if(a.damage===undefined)return result('攻防',tone,intro+actor+'以'+skill+'擊中'+target+'。');
   const familiar=a.familiarAbsorbed??0, shell=Math.max(0,(a.absorbed??0)-familiar);
   const notes=a.detail.replace(/^(掩護攔截。|部分傷害由結界吸收。|命中。)/,'');
   const protection=shell?'，結界另外吸收 '+shell+' 點':'';
   if(a.damage===0&&shell>0&&!familiar)return result('結界吸收','ward',intro+actor+'的'+skill+'打在'+target+'的結界上。結界吸收 '+shell+' 點傷害，這一擊沒有傷到生命。'+notes,34);
   if(a.damage===0&&familiar>0)return result('守護吸收','ward',intro+actor+'的'+skill+'沒有傷到'+target+'的生命'+protection+'。'+notes,34);
   return result(allyTarget?'受傷':'命中',tone,intro+actor+'的'+skill+'擊中'+target+'，造成 '+a.damage+' 點傷害'+protection+'。'+notes,a.damage>0?14+Math.min(15,a.damage):0);
  }
  case 'BLOCK':
   return result('格擋','ward',actor+'用盾格擋'+target+'的'+skill+'，減輕這一擊。',38);
  case 'RESOLVED':{
   const switched=a.startedTarget?'原本選中'+a.startedTarget+'，改對'+target+'出手。':'';
   const effectDetail=a.detail.includes('已完成。')?a.detail.slice(a.detail.indexOf('已完成。')+4):'';
   if(a.healed!==undefined){
    const now=a.targetHP;
    const health=now!==undefined?'（'+Math.max(0,now-a.healed)+' → '+now+' HP）':'';
    return result('治療','heal',switched+actor+'施放'+skill+'，為'+target+'回復 '+a.healed+' 點生命'+health+'。'+effectDetail,48);
   }
   if(a.technique==='WARD')return result('結界','ward',switched+actor+'為'+target+'施放'+skill+(a.barrier!==undefined?'，張開可吸收 '+a.barrier+' 點傷害的結界':'')+'。',29);
   if(a.technique==='EFFECT')return result(allyTarget?'支援':'弱化',allyTarget?'ward':'attack',switched+actor+'對'+target+'施放'+skill+'。'+effectDetail,31);
   if(a.technique==='GUARD')return result('掩護','ward',actor+'使用'+skill+'，開始護衛近旁的同伴。',29);
   return result('收招','neutral',switched+actor+'完成'+skill+'。',switched?20:0);
  }
  case 'INTERRUPTED':
   return result('中斷',ally?'danger':'neutral',actor+'的'+skill+'中斷。'+a.detail, a.detail==='遭遇已結束。'?0:32);
  case 'DOWNED':
   if(ally)return result('隊員倒下','rescue',actor+'失去行動能力。'+a.detail,65);
   return result('敵人倒下','attack',actor+'倒下，無法繼續戰鬥。',45);
  case 'RESCUE_STARTED':
   return result('展開救援','rescue',actor+'轉去援助'+target+'。'+a.detail,69);
  case 'RESCUE_RESOLVED':
   return result('救援結果','rescue',(a.actorSide==='expedition'||actor==='遠征隊'?target+'：':actor+'處理'+target+'的傷勢。')+a.detail,82);
  case 'ABORT_REQUESTED':
   return result('轉入撤退','rescue',a.detail,72);
  case 'ENDED':
   return result(ending[b.outcome],b.outcome==='WON'?'attack':'rescue',a.detail,0);
  case 'MOVED':
   return result('換位','neutral',actor+'調整站位。');
  case 'WAIT':
   return result('等待','neutral',actor+'暫時無法攻擊，先保持防守。');
  case 'EXPERIENCE':
   return result('成長','neutral',a.exp!==undefined?actor+'獲得 '+a.exp+' 點經驗。':a.detail);
  default:
   return result(weapon,'neutral',actor+'：'+a.detail);
 }
}
type Tally={dealt:number;taken:number;heal:number;shield:number;blocks:number;care:number;exp:number};
export function battleStory(b:BattleJournalView){
 const stats:Tally={dealt:0,taken:0,heal:0,shield:0,blocks:0,care:0,exp:0};
 const activity=b.actions.map(a=>describeMoment(a,b));
 for(const a of b.actions){
  const ally=isParty(a,b,'actor'), allyTarget=isParty(a,b,'target');
  if(a.kind==='HIT'){
   if(allyTarget){stats.taken+=a.damage??0;stats.shield+=a.absorbed??0;}
   if(ally&&!allyTarget&&a.target)stats.dealt+=a.damage??0;
  }
  if(a.kind==='BLOCK'&&ally)stats.blocks++;
  if(a.kind==='RESOLVED'&&allyTarget)stats.heal+=a.healed??0;
  if(a.kind==='RESCUE_RESOLVED'&&allyTarget)stats.care++;
  if(a.kind==='EXPERIENCE'&&ally)stats.exp+=a.exp??0;
 }
 // Keep the opening, any rescue outcome, and distinct substantial swings. Render in event order.
 const chosen:number[]=[];
 const opening=activity.findIndex(x=>['命中','受傷','格擋','結界吸收','守護吸收'].includes(x.label));
 if(opening!==-1)chosen.push(opening);
 if(b.outcome==='ACTIVE'){
  for(let i=activity.length-1;i>=0&&chosen.length<3;i--)if(activity[i]!.weight>=14&&!chosen.includes(i))chosen.push(i);
 }else{
  const alternatives=activity.map((e,i)=>({e,i})).filter(({e,i})=>e.weight>0&&!chosen.includes(i)).sort((a,c)=>c.e.weight-a.e.weight||c.i-a.i);
  for(const {e,i} of alternatives){
   if(chosen.length>=3)break;
   if(!chosen.some(a=>activity[a]!.label===e.label)||chosen.length===0)chosen.push(i);
  }
 }
 chosen.sort((a,c)=>a-c);
 const moments=chosen.map(i=>{
  const moment=activity[i]!,a=b.actions[i]!;
  if(moment.label!=='治療'||!a.target||!isParty(a,b,'target'))return moment;
  const hit=b.actions.slice(0,i).reverse().find(x=>a.elapsedMs-x.elapsedMs<=6500&&x.kind==='HIT'&&x.target===a.target&&isParty(x,b,'target')&&(x.damage??0)>0);
  if(!hit)return moment;
  return {...moment,text:a.target+'剛被'+nameInStory(hit.actor,hit.actorSide)+'打掉 '+hit.damage+' 點生命。'+moment.text};
 });
 const last=activity.filter(x=>x.weight>0).at(-1);
 return {outcome:ending[b.outcome],active:b.outcome==='ACTIVE',moments,last,activity,stats,
  party:b.members.map(m=>({name:m.name,hp:m.hp,maxHp:m.maxHP,injury:m.injuryBefore&&m.injuryBefore!==m.injuryGrade?injuries[m.injuryBefore]+' → '+injuries[m.injuryGrade]:injuries[m.injuryGrade],downed:m.downed,missing:m.lifeState==='MISSING'}))};
}
