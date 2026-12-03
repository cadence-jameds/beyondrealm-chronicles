import {deriveRng,sampleRange} from '../kernel/rng';
import type {RngStream} from '../kernel/rng';
import {assertMachineId} from '../kernel/canonical';
import {roundHalfUp} from '../kernel/proficiency';
import {fists,skills} from './catalog';
import type {Domain,Element,Range,Skill,SkillEffect,WeaponDefinition} from './catalog';
import {allocateEncounterExp,equippedGear,equippedRollBonuses,grantExp,injuryGrades,maxHP,maxMP,normalizeRuleSeed,proficiencyLevel,recordUse,shieldOf,weaponOf} from './character';
import type {Character} from './character';
import {monsterSkills} from './monsters';
import type {MonsterSkillId} from './monsters';

export type CombatStatus='ACTIVE'|'DOWNED'|'STABILIZED';
export type BattleStatus='ACTIVE'|'WON'|'RETREAT'|'PROTECTED_RECOVERY';
export type TargetSelector='FIRST'|'LOWEST_HP'|'CLOSEST'|'DEEPEST';
export type TacticCondition={kind:'ALWAYS'}|{kind:'SELF_HP_BELOW'|'ALLY_HP_BELOW'; value:number}|{kind:'MP_AT_LEAST'; value:number}|{kind:'ENEMY_COUNT_AT_LEAST';value:number};
export type TacticRule={skillId:string;conditions?:readonly TacticCondition[];target?:TargetSelector};
export type FormationMember={character:Character;row:number;column:number;tactics?:readonly TacticRule[];naturalAttack?:WeaponDefinition;naturalTarget?:TargetSelector;naturalArmor?:{armor:number;mdef:number};enemySkillIds?:readonly MonsterSkillId[]};
export type CombatMember=FormationMember&{
  combatStatus:CombatStatus;readyAt:number;shieldHP:number;guardUntil:number;cooldowns:Record<string,number>; effects?:ActiveEffects;
};
type ActiveEffect<T extends SkillEffect['tag']=SkillEffect['tag']>=(SkillEffect&{tag:T})&{expiresAt:number};
type ActiveEffects=Partial<Record<SkillEffect['tag'],ActiveEffect>>;
export type DownedRecord={characterId:string; at:number; traumaBefore:number; injuryBefore:Character['injuryGrade']; causeId:string; status:'WAITING_RESCUE'|'STABILIZED'|'ESCORT_REQUIRED'|'FAILED'|'MISSING'};
export type BattleEntry={
  id:string; at:number; runner:string; kind:'STARTED'|'RESOLVED'|'INTERRUPTED'|'HIT'|'BLOCK'|'DOWNED'|'ABORT_REQUESTED'|'RESCUE_STARTED'|'RESCUE_RESOLVED'|'ENDED'|'MOVED'|'WAIT'|'EXPERIENCE';
  target?:string; skillId?:string; token?:string; detail:string;
  damage?:number; absorbed?:number; familiarAbsorbed?:number; barrierFractured?:number; healed?:number; mpCost?:number; targetHP?:number; actorMP?:number;
  domain?:Domain; deltaQ?:number; exp?:number; tacticTrace?:readonly string[];
};
type Side='party'|'enemies';
type ActionDefinition=Skill|{name:string;kind:'MOVE'|'WAIT';power:0;mp:0;castMs:number;recoveryMs:number;cooldownMs:0;retarget:'NONE'};
type Action={token:string;actorId:string;side:Side;skillId:string;definition:ActionDefinition;targetId:string;startedAt:number;dueAt:number;selector:TargetSelector;move?:{row:number;column:number}};
type Rescue={characterId:string;rescuerId:string;dueAt:number;payment:'KIT'|'HEAL'|'ESCORT'};
export type BattleState={
  id:string; now:number;dueAt:number|null;startedAt:number;limitAt:number;status:BattleStatus;formationVersion:number;
  rng:RngStream;party:CombatMember[];enemies:CombatMember[];pending:Action[];rescueKits:number;rescue?:Rescue;rescueAt:number|null;
  retreatLocked:boolean;abortReason:'PARTY_MEMBER_DOWNED'|'RESCUE_TERMINAL'|'MANUAL_RETREAT'|null;withdrawRequestedAt?:number;downed:DownedRecord[];
  logs:BattleEntry[];nextOrdinal:number;expPool:number;participants:string[];
};
export type BattleOptions={id?:string;rescueKits?:number;expPool?:number;battleLimitMs?:number};
const byId=(a:string,b:string)=>a<b?-1:a>b?1:0;
const sorted=(a:CombatMember,b:CombatMember)=>byId(a.character.id,b.character.id);
const isActive=(m:CombatMember)=>m.combatStatus==='ACTIVE'&&m.character.currentHP>0&&m.character.lifeState==='ALIVE';
const validCoordinate=(n:number)=>Number.isInteger(n)&&n>=0&&n<=2;
const within=(a:FormationMember,b:FormationMember,n:number)=>Math.abs(a.row-b.row)+Math.abs(a.column-b.column)<=n;
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const capped=(n:number,l:number,h:number)=>Math.max(l,Math.min(h,n));
const sameFormation=(a:FormationMember,b:FormationMember)=>a.row===b.row&&a.column===b.column;
const actionResult=(legal:boolean,reasonCode:string)=>legal?{legal:true,reasonCode:null}:{legal:false,reasonCode};

export function attackGeometry(attacker:FormationMember,target:FormationMember,range:Range,_formationVersion=0){
  if(![attacker.row,attacker.column,target.row,target.column].every(validCoordinate))return actionResult(false,'FORMATION_COORDINATE');
  const column=Math.abs(attacker.column-target.column);
  switch(range){
    case 'SELF': return actionResult(attacker.character.id===target.character.id,'SELF_ONLY');
    case 'MELEE_ADJACENT': return actionResult(attacker.row===0&&target.row===0&&column<=1,'MELEE_ADJACENT_RANGE');
    case 'MELEE_REACH': return actionResult(((attacker.row===0&&target.row<=1)||(attacker.row===1&&target.row===0))&&column<=1,'MELEE_REACH_RANGE');
    case 'RANGED': case 'SPELL_REMOTE': return actionResult(true,'');
  }
}
function sideOf(side:Side):Side{return side==='party'?'enemies':'party';}
function cloneBattle(state:BattleState):BattleState{
  // Whole pure result includes no shared mutable authority with previous commits.
  return structuredClone(state);
}
function member(s:BattleState,side:Side,id:string){return s[side].find(m=>m.character.id===id);}
function log(s:BattleState,e:Omit<BattleEntry,'id'|'at'>){
  s.logs.push({...e,id:`${s.id}:log:${s.logs.length+1}`,at:s.now});
}
function nextDue(s:BattleState):number|null{
  if(s.status!=='ACTIVE')return null;
  if(s.retreatLocked)return s.rescue?.dueAt??s.rescueAt??s.now;
  const pending=new Set(s.pending.map(x=>x.actorId));
  let value=s.limitAt;
  for(const a of s.pending)value=Math.min(value,a.dueAt);
  for(const c of [...s.party,...s.enemies])if(isActive(c)&&!pending.has(c.character.id))value=Math.min(value,c.readyAt);
  return value;
}
export function startBattle(party:readonly FormationMember[],enemies:readonly FormationMember[],seed:number|string,now:number,options:BattleOptions={}):BattleState{
  const id=options.id??`battle-${now}`;assertMachineId(id);
  if(!integer(now)||!party.length||party.length>5||!enemies.length||enemies.length>9||new Set([...party,...enemies].map(x=>x.character.id)).size!==party.length+enemies.length)throw new RangeError('非法遭遇陣容');
  if(party.filter(x=>x.character.protagonist).length!==1)throw new RangeError('小隊必須包含唯一主角');
  for(const side of [party,enemies]){
    if(new Set(side.map(x=>x.row*3+x.column)).size!==side.length||side.some(m=>![m.row,m.column].every(validCoordinate)||m.character.currentHP<=0||m.character.lifeState!=='ALIVE'||m.character.recoveryJobId))throw new RangeError('隊形有重疊、無效座標或不可出戰人物');
  }
  const rescueKits=options.rescueKits??0,expPool=options.expPool??0,battleLimitMs=options.battleLimitMs??120_000;
  if(!integer(rescueKits)||!integer(expPool)||!integer(battleLimitMs)||battleLimitMs<1||!integer(now+battleLimitMs))throw new RangeError('非法遭遇設定');
  if(party.some(m=>m.naturalArmor||m.enemySkillIds?.length))throw new Error('隊伍不能借用怪物專用規則');
  if(enemies.some(m=>m.enemySkillIds?.some(id=>!Object.hasOwn(monsterSkills,id))||
    m.naturalArmor&&(!integer(m.naturalArmor.armor)||!integer(m.naturalArmor.mdef))||
    m.naturalAttack&&(!integer(m.naturalAttack.dmg)||!integer(m.naturalAttack.durationMs)||m.naturalAttack.durationMs===0)))throw new Error('無效怪物行動配置');
  const build=(entries:readonly FormationMember[]):CombatMember[]=>entries.map(e=>({
    character:structuredClone(e.character),row:e.row,column:e.column,
    ...(e.tactics?{tactics:e.tactics.map(r=>({skillId:r.skillId,...(r.target?{target:r.target}:{}),...(r.conditions?{conditions:structuredClone(r.conditions)}:{})}))}:{}),
    ...(e.naturalAttack?{naturalAttack:structuredClone(e.naturalAttack)}:{}),
    ...(e.naturalTarget?{naturalTarget:e.naturalTarget}:{}),
    ...(e.naturalArmor?{naturalArmor:{...e.naturalArmor}}:{}),
    ...(e.enemySkillIds?{enemySkillIds:[...e.enemySkillIds]}:{}),
    combatStatus:'ACTIVE',readyAt:now,shieldHP:0,guardUntil:0,cooldowns:{}
  }));
  return {id,now,dueAt:now,startedAt:now,limitAt:now+battleLimitMs,status:'ACTIVE',formationVersion:0,
    rng:deriveRng(normalizeRuleSeed(seed),'combat',id,'actions'),party:build(party),enemies:build(enemies),pending:[],rescueKits,rescueAt:null,
    retreatLocked:false,abortReason:null,downed:[],logs:[],nextOrdinal:1,expPool,participants:party.map(m=>m.character.id)};
}

function isKnownSkill(c:CombatMember,side:Side,k:string){
  return c.character.learned.includes(k)||side==='enemies'&&c.enemySkillIds?.includes(k as MonsterSkillId)===true;
}
function actionSkill(c:CombatMember,side:Side,k:string):Skill|undefined{
  if(Object.hasOwn(skills,k)&&skills[k]?.execution!=='EXPLORATION')return skills[k];
  if(side==='enemies'&&c.enemySkillIds?.includes(k as MonsterSkillId)&&Object.hasOwn(monsterSkills,k))return monsterSkills[k as MonsterSkillId];
  return undefined;
}
function available(c:CombatMember,side:Side,k:string,sk:Skill,now:number,checkCost:boolean){
  if(!isActive(c)||sk.execution==='EXPLORATION')return false;
  if(k!=='attack'&&!isKnownSkill(c,side,k))return false;
  if(checkCost&&(c.character.currentMP<sk.mp||(c.cooldowns[k]??0)>now))return false;
  if(proficiencyLevel(c.character,sk.domain)<(sk.minDomain??0))return false;
  if(sk.prior&&!c.character.learned.includes(sk.prior))return false;
  if(sk.min&&Object.entries(sk.min).some(([key,v])=>c.character.attributes[key as keyof Character['attributes']]<(v??0)))return false;
  if(sk.weapon==='weapon:shield')return !!shieldOf(c.character);
  if(sk.weapon==='weapon:unarmed')return !weaponOf(c.character);
  return !sk.weapon||weaponOf(c.character)?.domain===sk.weapon;
}
function activeEffect<T extends SkillEffect['tag']>(m:CombatMember,tag:T,now:number):ActiveEffect<T>|undefined{
  const e=m.effects?.[tag];return e&&e.expiresAt>now?e as ActiveEffect<T>:undefined;
}
function effectValue(m:CombatMember,tag:Exclude<SkillEffect['tag'],'ENCHANT'>,now:number){
  const e=activeEffect(m,tag,now);return e&&'amount' in e?e.amount:0;
}
const effectLabels:Record<SkillEffect['tag'],string>={DEF_UP:'物防強化',MDEF_UP:'魔防庇護',AIM:'感知瞄準',VEIL:'幻象掩護',
  MAGIC_WEAKEN:'法術衰弱',ARMOR_SOFTEN:'天然護甲軟化',DEF_DOWN:'物防削弱',FAMILIAR:'葦燈精守護',ENCHANT:'火紋附魔',
  MDEF_DOWN:'魔防削弱',PHYSICAL_WEAKEN:'物理輸出削弱',STRIKE_POWER:'武器威力強化',SPELL_POWER:'術法威力強化',HASTE:'恢復加速',RECOVERY_DELAY:'恢復延遲'};
const hostileEffect=(e:SkillEffect|undefined)=>e?.tag==='MAGIC_WEAKEN'||e?.tag==='ARMOR_SOFTEN'||e?.tag==='DEF_DOWN'||e?.tag==='MDEF_DOWN'||e?.tag==='PHYSICAL_WEAKEN'||e?.tag==='RECOVERY_DELAY';
const supportive=(sk:Skill)=>sk.targetTeam?sk.targetTeam==='ALLY':sk.kind==='HEAL'||sk.kind==='WARD'||sk.kind==='GUARD'||sk.kind==='EFFECT'&&!hostileEffect(sk.effect);
function spellCandidate(c:CombatMember,s:BattleState){
  if(s.pending.some(a=>a.actorId===c.character.id&&a.definition.kind==='MAGIC'))return true;
  return [...c.character.learned.map(id=>skills[id]),...(c.enemySkillIds??[]).map(id=>monsterSkills[id])].some(a=>a?.kind==='MAGIC'&&c.character.currentMP>=a.mp);
}
function satisfies(c:CombatMember,s:BattleState,tag:Skill['eligibility']):boolean{
  switch(tag){
    case 'WARD':return c.shieldHP>0;
    case 'NATURAL_ARMOR':return (c.naturalArmor?.armor??0)>0;
    case 'FRONT':return c.row===0;
    case 'MID_BACK':return c.row>=1;
    case 'CASTER':return spellCandidate(c,s);
    case 'LOW_HP':return c.character.currentHP*2<maxHP(c.character);
    case 'HIGH_HP':return c.character.currentHP*5>=maxHP(c.character)*4;
    case 'WEAPON':return !!weaponOf(c.character);
    case 'WOUNDED':return c.character.currentHP<maxHP(c.character);
    default:return true;
  }
}
function usefulAugments(c:CombatMember,sk:Skill,s:BattleState){
  return !!(sk.effect&&canApplyEffect(c,sk.effect,s)||sk.cleanse?.some(tag=>activeEffect(c,tag,s.now))
   ||sk.mpRestore&&c.character.currentMP<maxMP(c.character)||sk.mpDrain&&c.character.currentMP>0||sk.wardAdd&&c.shieldHP===0
   ||sk.kind==='EFFECT'&&sk.shieldFracture&&c.shieldHP>0);
}
function augment(c:CombatMember,sk:Skill,s:BattleState){
  const reports:string[]=[];
  if(sk.effect){const detail=applyEffect(c,sk.effect,s);if(detail)reports.push(detail);}
  if(c.effects)for(const tag of sk.cleanse??[]){
    if(activeEffect(c,tag,s.now)){delete c.effects[tag];reports.push(`解除${effectLabels[tag]}。`);}
  }
  if(sk.mpRestore){const n=Math.min(maxMP(c.character)-c.character.currentMP,sk.mpRestore);if(n>0){c.character.currentMP+=n;reports.push(`恢復 ${n} MP。`);}}
  if(sk.mpDrain){const n=Math.min(c.character.currentMP,sk.mpDrain);if(n>0){c.character.currentMP-=n;reports.push(`消耗目標 ${n} MP。`);}}
  if(sk.wardAdd&&c.shieldHP===0){c.shieldHP=sk.wardAdd;reports.push(`新增 ${sk.wardAdd} 點結界。`);}
  if(sk.kind==='EFFECT'&&sk.shieldFracture&&c.shieldHP>0){const n=Math.min(c.shieldHP,sk.shieldFracture);c.shieldHP-=n;reports.push(`拆解 ${n} 點結界。`);}
  return reports.join('');
}
function canApplyEffect(m:CombatMember,e:SkillEffect,s:BattleState){
  if(activeEffect(m,e.tag,s.now))return false;
  if(e.tag==='ENCHANT')return !!weaponOf(m.character);
  if(e.tag==='ARMOR_SOFTEN')return (m.naturalArmor?.armor??0)>0;
  if(e.tag==='MAGIC_WEAKEN')return spellCandidate(m,s);
  return true;
}
function applyEffect(m:CombatMember,e:SkillEffect,s:BattleState):string{
  if(!canApplyEffect(m,e,s))return '';
  if(!m.effects)m.effects={};
  m.effects[e.tag]={...e,expiresAt:s.now+e.durationMs};
  if(e.label)return `${e.label}已生效。`;
  return e.tag==='ENCHANT'&&e.element!=='fire'
    ?`${({earth:'地',water:'水',wind:'風',fire:'火'} as const)[e.element]}紋附魔已生效。`
    :`${effectLabels[e.tag]}已生效。`;
}
function legalTarget(s:BattleState,a:CombatMember,t:CombatMember,sk:Skill):boolean{
  if(!isActive(t)||!attackGeometry(a,t,sk.range,s.formationVersion).legal||!satisfies(t,s,sk.eligibility))return false;
  if(sk.kind==='HEAL')return t.character.currentHP<maxHP(t.character);
  if(sk.kind==='WARD')return t.shieldHP===0;
  if(sk.kind==='GUARD')return t===a&&a.guardUntil<=s.now;
  if(sk.kind==='EFFECT')return usefulAugments(t,sk,s);
  return true;
}
function pick(s:BattleState,side:Side,a:CombatMember,sk:Skill,selector:TargetSelector){
  const target=s[supportive(sk)?side:sideOf(side)].filter(t=>legalTarget(s,a,t,sk));
  target.sort((x,y)=>{
    if(selector==='LOWEST_HP'){const d=x.character.currentHP*maxHP(y.character)-y.character.currentHP*maxHP(x.character);if(d)return d;}
    if(selector==='DEEPEST'){const d=y.row-x.row||Math.abs(x.column-a.column)-Math.abs(y.column-a.column);if(d)return d;}
    if(selector==='CLOSEST'){const d=(x.row+Math.abs(x.column-a.column))-(y.row+Math.abs(y.column-a.column));if(d)return d;}
    return x.row-y.row||x.column-y.column||sorted(x,y);
  });
  return target[0];
}
function conditions(s:BattleState,side:Side,a:CombatMember,items:readonly TacticCondition[]){
  return items.every(c=>{
    switch(c.kind){
      case 'ALWAYS':return true;
      case 'SELF_HP_BELOW':return a.character.currentHP*100<maxHP(a.character)*c.value;
      case 'ALLY_HP_BELOW':return s[side].some(m=>isActive(m)&&m.character.currentHP*100<maxHP(m.character)*c.value);
      case 'MP_AT_LEAST':return a.character.currentMP>=c.value;
      case 'ENEMY_COUNT_AT_LEAST':return s[sideOf(side)].filter(isActive).length>=c.value;
    }
  });
}
function basic(a:CombatMember):Skill{
  const weapon=weaponOf(a.character);
  const gear=weapon??a.naturalAttack??fists;
  return {name:gear.actionName??'普通攻擊',domain:gear.domain,kind:'PHYSICAL',range:gear.range,mp:0,power:gear.dmg,castMs:gear.durationMs,recoveryMs:400,cooldownMs:0,retarget:'RESELECT_AT_RESOLVE',...(weapon?{weapon:gear.domain}:{})};
}
function trialMoves(s:BattleState,side:Side,a:CombatMember,sk:Skill){
  const current={row:a.row,column:a.column};
  const rows=[a.row-1,a.row,a.row+1];
  for(const row of rows)for(const column of [a.column,a.column-1,a.column+1]){
    if(!validCoordinate(row)||!validCoordinate(column)||Math.abs(row-current.row)+Math.abs(column-current.column)!==1
      ||s[side].some(m=>isActive(m)&&m!==a&&sameFormation(m,{...a,row,column})))continue;
    if(pick(s,side,{...a,row,column},sk,'CLOSEST')||row<a.row)return {row,column};
  }
  return undefined;
}
function start(s:BattleState,side:Side,a:CombatMember){
  const defaultTactics:TacticRule[]=a.character.learned.filter(id=>skills[id]?.execution!=='EXPLORATION').map(skillId=>({skillId,target:skills[skillId]?.kind==='HEAL'?'LOWEST_HP':'CLOSEST',
    conditions:skills[skillId]?.kind==='HEAL'?[{kind:'ALLY_HP_BELOW',value:50}]:[]}));
  const ordered=a.tactics??defaultTactics;
  let skillId='attack';
  let definition:ActionDefinition=basic(a),selected:CombatMember|undefined,selector:TargetSelector=(side==='enemies'?a.naturalTarget:undefined)??'CLOSEST';
  let move:Action['move'];
  const tacticTrace:string[]=[];
  for(const path of ordered){
    const skill=actionSkill(a,side,path.skillId);
    if(!skill){tacticTrace.push(Object.hasOwn(skills,path.skillId)&&skills[path.skillId]?.execution==='EXPLORATION'?'此法術只在探索事件中使用。':'略過未知技能。');continue;}
    if(!conditions(s,side,a,path.conditions??[])){tacticTrace.push(`${skill.name}：條件不成立。`);continue;}
    if(!available(a,side,path.skillId,skill,s.now,true)){
      const reason=!isKnownSkill(a,side,path.skillId)?'尚未習得':a.character.currentMP<skill.mp?'MP 不足':
        (a.cooldowns[path.skillId]??0)>s.now?'技能冷卻中':'裝備或修練條件不符';
      tacticTrace.push(`${skill.name}：${reason}。`);continue;
    }
    if(skill.kind==='GUARD'&&!s[side].some(m=>m!==a&&isActive(m)&&within(m,a,1))){tacticTrace.push(`${skill.name}：附近沒有可掩護隊員。`);continue;}
    const target=pick(s,side,a,skill,path.target??'CLOSEST');
    if(target){skillId=path.skillId;definition=skill;selected=target;selector=path.target??'CLOSEST';break;}
    tacticTrace.push(`${skill.name}：沒有合法或有效目標。`);
  }
  if(!selected)selected=pick(s,side,a,definition,selector);
  if(!selected){
    move=trialMoves(s,side,a,basic(a));
    skillId=move?'move':'wait';
    definition={name:move?'調整站位':'防守等待',kind:move?'MOVE':'WAIT',mp:0,power:0,castMs:move?1000:1300,recoveryMs:300,cooldownMs:0,retarget:'NONE'};
    selected=a;
  }
  // G06 owns durable transaction. No effect/skill reward occurs at this cost boundary.
  a.character.currentMP-=definition.mp;
  const token=`${s.id}:action:${s.nextOrdinal++}`;
  s.pending.push({token,actorId:a.character.id,side,skillId,definition,targetId:selected.character.id,startedAt:s.now,dueAt:s.now+definition.castMs,selector,...(move?{move}:{})});
  tacticTrace.push(`採用：${definition.name}，目標 ${selected.character.name}。`);
  log(s,{runner:a.character.id,kind:'STARTED',target:selected.character.id,skillId,token,detail:`開始${definition.name}`,mpCost:definition.mp,actorMP:a.character.currentMP,tacticTrace});
}
const beat:Record<Exclude<Element,'neutral'>,Exclude<Element,'neutral'>>={earth:'water',water:'fire',fire:'wind',wind:'earth'};
const elementRatio=(source:Element,target:Element)=>source==='neutral'||target==='neutral'?2:beat[source]===target?3:beat[target]===source?1:2;
function refresh(s:BattleState,m:CombatMember,d:Domain){
  if(s.enemies.includes(m))return 0;
  const result=recordUse(m.character,d);m.character=result.character;return result.deltaQ;
}
function cancel(s:BattleState,x:Action,detail:string){
  s.pending=s.pending.filter(a=>a.token!==x.token);
  const actor=member(s,x.side,x.actorId);
  if(actor&&isActive(actor))actor.readyAt=s.now+x.definition.recoveryMs;
  log(s,{runner:x.actorId,kind:'INTERRUPTED',skillId:x.skillId,token:x.token,detail});
}
function setDowned(s:BattleState,side:Side,t:CombatMember,causeId:string){
  if(t.combatStatus!=='ACTIVE')return;
  t.combatStatus='DOWNED';
  for(const action of s.pending.filter(a=>a.actorId===t.character.id))cancel(s,action,'HP 歸零，行動中斷；不返還開始成本。');
  if(side!=='party'){
    log(s,{runner:t.character.id,kind:'DOWNED',token:causeId,detail:'敵人倒下。',targetHP:0});return;
  }
  const c=t.character;
  const injury=injuryGrades.indexOf(c.injuryGrade);
  s.downed.push({characterId:c.id,at:s.now,traumaBefore:c.traumaLoad,injuryBefore:c.injuryGrade,causeId,status:'WAITING_RESCUE'});
  c.traumaLoad++;
  c.injuryGrade=injuryGrades[Math.min(4,Math.max(1,injury+1))]!;
  log(s,{runner:c.id,kind:'DOWNED',token:causeId,detail:`隊員倒下，留下傷勢與 ${c.traumaLoad} 點累積創傷。`,targetHP:0});
  if(!s.retreatLocked){
    s.retreatLocked=true;s.abortReason='PARTY_MEMBER_DOWNED';s.rescueAt=s.now+1000;
    log(s,{runner:c.id,kind:'ABORT_REQUESTED',token:causeId,detail:'任一隊員倒下，本趟不可逆轉為撤退。'});
  }
}
function guardIntercept(s:BattleState,side:Side,target:CombatMember){
  if(!s[side].includes(target))return target;
  return s[side].filter(m=>m!==target&&m.guardUntil>s.now&&isActive(m)&&within(m,target,1)).sort(sorted)[0]??target;
}
function damage(s:BattleState,a:CombatMember,t0:CombatMember,enemySide:Side,d:Skill,x:Action,allowIntercept:boolean){
  const physical=d.kind==='PHYSICAL',t=physical&&allowIntercept?guardIntercept(s,enemySide,t0):t0;
  const stats=a.character.attributes,other=t.character.attributes;
  const baseBand=capped(850_000+12_000*(stats.DEX-other.AGI)+(weaponOf(a.character)?.accuracyPPM??a.naturalAttack?.accuracyPPM??0)
    +(d.accuracyPPM??0)+effectValue(a,'AIM',s.now)-effectValue(t,'VEIL',s.now),100_000,980_000);
  if(physical&&sampleRange(s.rng,1_000_000)>=baseBand){
    log(s,{runner:a.character.id,kind:'HIT',target:t.character.id,skillId:x.skillId,token:x.token,detail:t!==t0?'掩護攔截後，攻擊未命中。':'未命中。',damage:0,absorbed:0,targetHP:t.character.currentHP});
    return;
  }
  const gear=equippedGear(t.character);
  const natural=t.naturalArmor?.armor??0;
  const def=physical
    ?gear.reduce((acc,g)=>acc+(g.armor??0),natural-Math.min(natural,effectValue(t,'ARMOR_SOFTEN',s.now)))+Math.floor(22*(other.VIT-10)/100)
       +effectValue(t,'DEF_UP',s.now)-effectValue(t,'DEF_DOWN',s.now)
    :gear.reduce((acc,g)=>acc+(g.mdef??0),t.naturalArmor?.mdef??0)+Math.floor((22*(other.WIS-10)+8*(other.INT-10))/100)
       +effectValue(t,'MDEF_UP',s.now)-effectValue(t,'MDEF_DOWN',s.now);
  const training=proficiencyLevel(a.character,d.domain);
  const baseScaled=Math.max(100,(d.power+(physical?0:equippedRollBonuses(a.character).spellPower))*100+(physical?84*(stats.STR-10)+24*(stats.DEX-10):93*(stats.INT-10)+35*(stats.WIS-10))+training*65);
  const enchant=physical&&weaponOf(a.character)?activeEffect(a,'ENCHANT',s.now):undefined;
  const ratio=elementRatio(d.element??(enchant&&'element' in enchant?enchant.element:a.character.element),t.character.element);
  let numerator=BigInt(baseScaled*ratio*100),denominator=BigInt(200*(100+Math.max(def,0)));
  const weaken=effectValue(a,physical?'PHYSICAL_WEAKEN':'MAGIC_WEAKEN',s.now);
  if(weaken){numerator*=BigInt(1000-weaken);denominator*=1000n;}
  const boost=effectValue(a,physical?'STRIKE_POWER':'SPELL_POWER',s.now);
  if(boost){numerator*=BigInt(1000+boost);denominator*=1000n;}
  if(d.damageBonus&&satisfies(t,s,d.damageBonus.when)){numerator*=BigInt(1000+d.damageBonus.permille);denominator*=1000n;}
  const shield=shieldOf(t.character),shieldLevel=proficiencyLevel(t.character,'weapon:shield');
  const canBlock=t===t0&&shield&&isActive(t)&&(physical||shield.blocksMagic);
  if(canBlock){
    const chance=capped(180_000+2_000*(other.DEX-10)+6_000*shieldLevel+shield.qualityPPM,50_000,450_000);
    if(sampleRange(s.rng,1_000_000)<chance){
      numerator*=BigInt(1000-Math.min(650,350+8*shieldLevel));denominator*=1000n;
      const deltaQ=refresh(s,t,'weapon:shield');
      log(s,{runner:t.character.id,kind:'BLOCK',target:a.character.id,skillId:x.skillId,token:`${x.token}:hit:${t.character.id}`,detail:'盾牌成功格擋。',domain:'weapon:shield',deltaQ});
    }
  }
  const raw=Math.max(1,Number(roundHalfUp(numerator,denominator)));
  const familiarName=activeEffect(t,'FAMILIAR',s.now)?.label??'葦燈精';
  const familiar=Math.min(effectValue(t,'FAMILIAR',s.now),raw);
  if(familiar&&t.effects)delete t.effects.FAMILIAR;
  const fractured=Math.min(t.shieldHP,d.shieldFracture??0);
  t.shieldHP-=fractured;
  const absorbed=Math.min(t.shieldHP,raw-familiar);
  t.shieldHP-=absorbed;
  const actual=Math.min(t.character.currentHP,raw-absorbed-familiar);
  t.character.currentHP-=actual;
  const effects=[...(familiar?[`${familiarName}吸收 ${familiar} 傷害後消散。`]:[]),...(fractured?[`破除 ${fractured} 點結界。`]:[])];
  if(d.onHit&&t.character.currentHP>0){
    const applied=applyEffect(t,d.onHit,s);if(applied)effects.push(applied);
  }
  if(d.mpDrain&&t.character.currentHP>0){
    const consumed=Math.min(t.character.currentMP,d.mpDrain);
    if(consumed>0){t.character.currentMP-=consumed;effects.push(`消耗目標 ${consumed} MP。`);}
  }
  const detail=(t!==t0?'掩護攔截。':absorbed?'部分傷害由結界吸收。':'命中。')+effects.join('');
  log(s,{runner:a.character.id,kind:'HIT',target:t.character.id,skillId:x.skillId,token:x.token,detail,damage:actual,absorbed:absorbed+familiar,...(familiar?{familiarAbsorbed:familiar}:{}),...(fractured?{barrierFractured:fractured}:{}),targetHP:t.character.currentHP});
  if(t.character.currentHP===0)setDowned(s,enemySide,t,x.token);
}
function resolve(s:BattleState,x:Action){
  const actor=member(s,x.side,x.actorId);
  if(!actor||!isActive(actor)){cancel(s,x,'行動者已失去行動能力。');return;}
  const d=x.definition;
  if(d.kind==='MOVE'){
    if(x.move&&!s[x.side].some(m=>isActive(m)&&m!==actor&&m.row===x.move!.row&&m.column===x.move!.column)){
      actor.row=x.move.row;actor.column=x.move.column;s.formationVersion++;
      log(s,{runner:x.actorId,kind:'MOVED',token:x.token,detail:`調整至第 ${actor.row+1} 排、第 ${actor.column+1} 列。`});
    }else{cancel(s,x,'換位欄已被占用。');return;}
  }else if(d.kind==='WAIT'){
    log(s,{runner:x.actorId,kind:'WAIT',token:x.token,detail:'沒有合法攻擊，短暫防守並重新檢查。'});
  }else{
    const skill=d as Skill;
    if(!available(actor,x.side,x.skillId,skill,s.now,false)){cancel(s,x,'裝備或技能條件已失效。');return;}
    const targetSide=supportive(skill)?x.side:sideOf(x.side);
    let target=member(s,targetSide,x.targetId);
    if(!target||!legalTarget(s,actor,target,skill)){
      target=skill.retarget==='RESELECT_AT_RESOLVE'?pick(s,x.side,actor,skill,x.selector):undefined;
      if(!target){cancel(s,x,'原目標不再合法，或效果已無適用對象。');return;}
    }
    let healed:number|undefined;
    let effectReport='';
    const lead=target;
    const targets=skill.radius===undefined?[lead]:[lead,...s[targetSide].filter(m=>m!==lead&&within(m,lead,skill.radius!)
      &&(skill.areaShape!=='COLUMN'||m.column===lead.column)&&(skill.areaShape!=='ROW'||m.row===lead.row)&&legalTarget(s,actor,m,skill)).sort(sorted)];
    const note=(m:CombatMember,report:string)=>{if(report)effectReport+=(targets.length>1?`${m.character.name}：`:'')+report;};
    if(skill.kind==='EFFECT'){
      for(const t of targets)note(t,augment(t,skill,s));
      if(!effectReport){cancel(s,x,'狀態已存在或目標不適用。');return;}
    }else if(skill.kind==='HEAL'){
      healed=0;
      for(const t of targets){
        const n=Math.min(maxHP(t.character)-t.character.currentHP,skill.power+Math.max(0,actor.character.attributes.WIS-10));
        if(n<=0)continue;
        t.character.currentHP+=n;healed+=n;
        note(t,(targets.length>1?`恢復 ${n} HP。`:'')+augment(t,skill,s));
      }
      if(healed===0){cancel(s,x,'沒有可治療的 HP。');return;}
    }else if(skill.kind==='WARD'){
      for(const t of targets){
        t.shieldHP=skill.power;
        note(t,(targets.length>1?`建立 ${skill.power} 點結界。`:'')+augment(t,skill,s));
      }
    }else if(skill.kind==='GUARD'){
      if(!s[x.side].some(m=>m!==actor&&isActive(m)&&within(m,actor,1))){cancel(s,x,'鄰近沒有可護衛的隊員。');return;}
      actor.guardUntil=s.now+3600;
    }else{
      for(const t of targets)damage(s,actor,t,targetSide,skill,x,skill.radius===undefined);
    }
    const deltaQ=refresh(s,actor,skill.domain);
    log(s,{runner:x.actorId,kind:'RESOLVED',target:target.character.id,skillId:x.skillId,token:x.token,
      detail:`${skill.name}已完成。${effectReport}`,domain:skill.domain,deltaQ,actorMP:actor.character.currentMP,targetHP:target.character.currentHP,...(healed!==undefined?{healed}:{})});
  }
  s.pending=s.pending.filter(a=>a.token!==x.token);
  actor.readyAt=s.now+Math.max(100,d.recoveryMs-effectValue(actor,'HASTE',s.now)+effectValue(actor,'RECOVERY_DELAY',s.now));
  actor.cooldowns[x.skillId]=s.now+d.cooldownMs;
}
function endBattle(s:BattleState,status:Exclude<BattleStatus,'ACTIVE'>,note:string){
  s.status=status;s.rescueAt=null;delete s.rescue;
  for(const a of [...s.pending])cancel(s,a,'遭遇已結束。');
  if(status==='WON'){
    const shares=allocateEncounterExp(s.expPool,s.participants);
    for(const m of s.party){
      const amount=shares[m.character.id]??0;if(!amount)continue;
      m.character=grantExp(m.character,amount);
      log(s,{runner:m.character.id,kind:'EXPERIENCE',detail:`合法遭遇勝利：${amount} EXP。`,exp:amount});
    }
  }
  log(s,{runner:'expedition',kind:'ENDED',detail:note});
}
function rescueBoundary(s:BattleState){
  if(s.rescue){
    const job=s.rescue;delete s.rescue;
    const record=s.downed.find(r=>r.characterId===job.characterId)!;
    const target=member(s,'party',job.characterId)!;
    if(job.payment==='ESCORT'){
      record.status='ESCORT_REQUIRED';
      log(s,{runner:job.rescuerId,kind:'RESCUE_RESOLVED',target:job.characterId,detail:'未能止住重傷，安排直接護送，不能恢復探索。'});
    }else{
      record.status='STABILIZED';target.combatStatus='STABILIZED';
      target.character.currentHP=Math.max(1,target.character.currentHP);
      log(s,{runner:job.rescuerId,kind:'RESCUE_RESOLVED',target:job.characterId,detail:'急救穩定隊員，不解除返城鎖。',targetHP:target.character.currentHP});
    }
    s.rescueAt=s.now+500;return;
  }
  for(const a of [...s.pending])cancel(s,a,'放棄普通戰鬥，進入緊急撤退。');
  const next=s.downed.filter(r=>r.status==='WAITING_RESCUE').sort((a,b)=>{
    const p=(x:DownedRecord)=>member(s,'party',x.characterId)?.character.protagonist?0:1;
    return p(a)-p(b)||a.at-b.at||byId(a.characterId,b.characterId);
  })[0];
  if(!next){endBattle(s,'RETREAT','脫離戰鬥。仍須沿已知路線實際返回城鎮。');return;}
  const target=member(s,'party',next.characterId)!;
  const available=s.party.filter(isActive).sort((a,b)=>
    (Math.abs(a.row-target.row)+Math.abs(a.column-target.column))-(Math.abs(b.row-target.row)+Math.abs(b.column-target.column))||sorted(a,b));
  if(!available.length){
    // No fictional free help: G04 must execute the approved, timed protection recovery path.
    // Permanent deaths remain unavailable until a versioned, approved lethal-risk table exists.
    for(const casualty of s.downed.filter(r=>r.status==='WAITING_RESCUE')){
      const ch=member(s,'party',casualty.characterId)!.character;
      casualty.status=ch.protagonist?'FAILED':'MISSING';
      if(!ch.protagonist)ch.lifeState='MISSING';
      log(s,{runner:'expedition',kind:'RESCUE_RESOLVED',target:ch.id,detail:ch.protagonist?'無人能施救，啟動主角保護流程。':'無人能護送，此隊員失蹤而非確認死亡。'});
    }
    endBattle(s,'PROTECTED_RECOVERY','無人能再行動；轉交有限保護與恢復路徑，並保留損失紀錄。');return;
  }
  const medic=available.find(m=>m.character.learned.includes('spring')&&m.character.currentMP>=5&&within(m,target,3));
  const reach=available.find(m=>within(m,target,2));
  const rescuer=medic??reach??available[0]!;
  let payment:Rescue['payment']='ESCORT';
  if(medic){medic.character.currentMP-=5;payment='HEAL';}
  else if(reach&&s.rescueKits>0){s.rescueKits--;payment='KIT';}
  const dist=Math.abs(rescuer.row-target.row)+Math.abs(rescuer.column-target.column);
  s.rescue={characterId:next.characterId,rescuerId:rescuer.character.id,dueAt:s.now+2500+dist*400,payment};
  s.rescueAt=null;
  log(s,{runner:rescuer.character.id,kind:'RESCUE_STARTED',target:target.character.id,detail:payment==='KIT'?'消耗一份急救物資。':payment==='HEAL'?'開始以祈禱穩定傷患。':'沒有可用急救，先安排護送。',...(medic?{mpCost:5,actorMP:medic.character.currentMP}:{})});
}
/** Processes the entire next same-time combat boundary from committed input. No ambient clock or random source. */
export function stepBattle(previous:BattleState):BattleState{
  if(previous.status!=='ACTIVE'||previous.dueAt===null)return previous;
  if(previous.dueAt<previous.now)throw new Error('戰鬥排程回到過去');
  const s=cloneBattle(previous);s.now=previous.dueAt;
  if(s.retreatLocked)rescueBoundary(s);
  else{
    const resolving=s.pending.filter(a=>a.dueAt===s.now).sort((a,b)=>byId(a.actorId,b.actorId)||byId(a.token,b.token));
    for(const action of resolving){
      if(!s.pending.some(a=>a.token===action.token))continue;
      if(s.retreatLocked){cancel(s,action,'撤退已鎖定，不再發動普通戰鬥。');continue;}
      resolve(s,action);
    }
    if(!s.retreatLocked){
      if(!s.enemies.some(isActive))endBattle(s,'WON','遭遇勝利。');
      else if(s.withdrawRequestedAt!==undefined){
        s.retreatLocked=true;s.abortReason='MANUAL_RETREAT';s.rescueAt=s.now+1200;
        for(const action of [...s.pending])cancel(s,action,'等待安全撤離；已支付的成本不返還。');
        log(s,{runner:'expedition',kind:'ABORT_REQUESTED',detail:'已達交戰可轉向邊界，準備脫離；不再發動普通攻擊。'});
      }else if(s.now>=s.limitAt){
        s.retreatLocked=true;s.abortReason='RESCUE_TERMINAL';s.rescueAt=s.now+1200;
        log(s,{runner:'expedition',kind:'ABORT_REQUESTED',detail:'戰鬥停滯超過安全時間，開始撤離。'});
      }else{
        const already=new Set(s.pending.map(a=>a.actorId));
        const next=(['party','enemies'] as const).flatMap(side=>s[side].filter(a=>isActive(a)&&a.readyAt<=s.now&&!already.has(a.character.id)).map(a=>({a,side})));
        next.sort((x,y)=>y.a.character.attributes.AGI-x.a.character.attributes.AGI||sorted(x.a,y.a));
        for(const {a,side} of next)start(s,side,a);
      }
    }
  }
  s.dueAt=nextDue(s);
  if(s.dueAt!==null&&s.dueAt<=s.now)throw new Error('戰鬥未推進，拒絕零間隔迴圈');
  return s;
}
/** Effective command runs after all already-due combat boundaries, never retroactively. */
export function requestBattleWithdrawal(previous:BattleState,at:number):BattleState{
  if(previous.status!=='ACTIVE'||previous.retreatLocked||previous.withdrawRequestedAt!==undefined)return previous;
  if(!integer(at)||at<previous.now||previous.dueAt===null||at>=previous.dueAt)throw new RangeError('還有交戰事件待處理，不能倒序撤離');
  return {...previous,withdrawRequestedAt:at};
}
/** Consumes all due boundaries through the caller's sim-time, returning the last completed boundary time. */
export function advanceBattle(previous:BattleState,throughMs:number):BattleState{
  if(!integer(throughMs)||throughMs<previous.now)throw new RangeError('無效戰鬥推進時間');
  let s=previous;
  while(s.dueAt!==null&&s.dueAt<=throughMs)s=stepBattle(s);
  return s;
}
