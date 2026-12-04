import type {BattleEntry, BattleState, CombatMember} from '../rules/combat';
import {skills} from '../rules/catalog';
import {monsterSkills} from '../rules/monsters';
import {maxHP} from '../rules/character';

export type BattleSide = 'party'|'enemy'|'expedition';
export type BattleTechnique = 'PHYSICAL'|'MAGIC'|'HEAL'|'WARD'|'GUARD'|'EFFECT';
export type BattleRecapAction = {
  actorSide?: BattleSide;
  targetSide?: BattleSide;
  technique?: BattleTechnique;
  startedTarget?: string;
  barrier?: number;
  intercepted?: boolean;
  missed?: boolean;
  id: string;
  elapsedMs: number;
  actor: string;
  kind: BattleEntry['kind'];
  detail: string;
  target?: string;
  skill?: string;
  damage?: number;
  absorbed?: number;
  familiarAbsorbed?: number;
  barrierFractured?: number;
  healed?: number;
  mpCost?: number;
  targetHP?: number;
  actorMP?: number;
  exp?: number;
  tacticTrace?: readonly string[];
};

export type BattleRecap = {
  schema: 1;
  outcome: Exclude<BattleState['status'], 'ACTIVE'>;
  enemyCount: number;
  enemies: {name: string; count: number}[];
  members: {
    name: string;
    hp: number;
    maxHP: number;
    injuryGrade: CombatMember['character']['injuryGrade'];
    traumaLoad: number;
    lifeState: CombatMember['character']['lifeState'];
    downed: boolean;
    injuryBefore?: CombatMember['character']['injuryGrade'];
    traumaBefore?: number;
  }[];
  elapsedMs: number;
  actions: BattleRecapAction[];
};

/**
 * Produces one materialized, localized history record at the combat terminal boundary.
 * No snapshots or synthetic events are written for old completed reports. For an older
 * in-progress fight its persisted combat members/logs are still sufficient to build it.
 */
export type BattleJournalView = Omit<BattleRecap,'outcome'> & {outcome:BattleState['status']};

export function buildBattleRecap(
  battle: BattleState, encounter?: {enemyName: string}, enrich = true,
): BattleRecap | undefined {
  if (battle.status === 'ACTIVE') return undefined;
  return {...buildBattleJournal(battle,encounter,enrich),outcome:battle.status};
}

/** A read-only view of committed actions only (in-progress views are never persisted as results). */
export function buildBattleJournal(
  battle: BattleState, encounter?: {enemyName: string}, enrich = true,
): BattleJournalView {
  const partyIds = new Set(battle.party.map(member => member.character.id));
  const enemyIds = new Set(battle.enemies.map(member=>member.character.id));
  const sideOf=(id:string):BattleSide|undefined=>partyIds.has(id)?'party':enemyIds.has(id)?'enemy':id==='expedition'?'expedition':undefined;
  const names = new Map([...battle.party, ...battle.enemies].map(({character}) => [character.id, character.name]));
  const describe = (id: string) => names.get(id) ?? (id === 'expedition' ? '遠征隊' : '未記錄的參戰者');
  const counts = new Map<string, number>();
  for (const {character} of battle.enemies) {
    const name = encounter?.enemyName ?? character.name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const attackName = new Map<string, string>();
  const announcedTargets = new Map<string,string>();
  for (const event of battle.logs) {
    if(event.kind==='STARTED'&&event.token&&event.target)announcedTargets.set(event.token,event.target);
    // Natural attacks can have an encounter-specific name, not just「普通攻擊」.
    if (event.kind === 'STARTED' && (event.skillId === 'basic'||enrich&&event.skillId==='attack') && event.token && event.detail.startsWith('開始')) {
      attackName.set(event.token, event.detail.slice(2));
    }
  }
  // Engine append order is authoritative when more than one action has the same timestamp.
  const actions = battle.logs.map((event): BattleRecapAction => {
    const {id, kind, detail, at, target, skillId, runner, damage, absorbed, healed, mpCost,
      familiarAbsorbed, barrierFractured, targetHP, actorMP, exp, tacticTrace, token} = event;
    const definition=skillId&&(Object.hasOwn(skills,skillId)?skills[skillId]:Object.hasOwn(monsterSkills,skillId)?monsterSkills[skillId as keyof typeof monsterSkills]:undefined);
    const basic=skillId==='basic'||enrich&&skillId==='attack';
    const attackToken=kind==='BLOCK'&&token?token.split(':hit:')[0]:token;
    const skill = skillId && (definition?definition.name:
      basic ? attackName.get(attackToken ?? '') ?? '普通攻擊' : skillId === 'move' ? '調整站位' : skillId === 'wait' ? '防守等待' : undefined);
    const actorSide=sideOf(runner), targetSide=target?sideOf(target):undefined;
    const started=token?announcedTargets.get(token):undefined;
    const technique=definition?definition.kind:basic?'PHYSICAL':undefined;
    return {
      ...(enrich&&actorSide?{actorSide}:{}),...(enrich&&targetSide?{targetSide}:{}),
      ...(enrich&&technique?{technique}:{}),
      ...(enrich&&kind==='RESOLVED'&&started&&started!==target?{startedTarget:describe(started)}:{}),
      ...(enrich&&kind==='RESOLVED'&&definition&&definition.kind==='WARD'?{barrier:definition.power}:{}),
      ...(enrich&&kind==='HIT'&&detail.includes('掩護攔截')?{intercepted:true}:{}),
      ...(enrich&&kind==='HIT'&&detail.includes('未命中')?{missed:true}:{}),
      id, elapsedMs: at - battle.startedAt, actor: describe(runner), kind,
      detail: kind === 'MOVED' && !partyIds.has(runner) ? '調整站位。' : detail,
      ...(target === undefined ? {} : {target: describe(target)}),
      ...(skill ? {skill} : {}),
      ...(damage === undefined ? {} : {damage}),
      ...(absorbed === undefined ? {} : {absorbed}),
      ...(familiarAbsorbed===undefined?{}:{familiarAbsorbed}),
      ...(barrierFractured===undefined?{}:{barrierFractured}),
      ...(healed === undefined ? {} : {healed}),
      ...(mpCost === undefined ? {} : {mpCost}),
      ...(targetHP === undefined || !partyIds.has(target ?? (kind === 'DOWNED' ? runner : '')) ? {} : {targetHP}),
      ...(actorMP === undefined || !partyIds.has(runner) ? {} : {actorMP}),
      ...(exp === undefined ? {} : {exp}),
      ...(tacticTrace?.length && partyIds.has(runner) ? {tacticTrace: [...tacticTrace]} : {}),
    };
  });
  return {
    schema: 1, outcome: battle.status, enemyCount: battle.enemies.length,
    enemies: Array.from(counts, ([name, count]) => ({name, count})),
    members: battle.party.map(({character}) => {
      const down = battle.downed.find(record => record.characterId === character.id);
      return {
        name: character.name, hp: character.currentHP, maxHP: maxHP(character),
        injuryGrade: character.injuryGrade, traumaLoad: character.traumaLoad, lifeState: character.lifeState,
        downed: down !== undefined,
        ...(down === undefined ? {} : {injuryBefore: down.injuryBefore, traumaBefore: down.traumaBefore}),
      };
    }),
    elapsedMs: battle.now - battle.startedAt, actions,
  };
}
