import type {BattleEntry, BattleState, CombatMember} from '../rules/combat';
import {skills} from '../rules/catalog';
import {monsterSkills} from '../rules/monsters';
import {maxHP} from '../rules/character';

export type BattleRecapAction = {
  id: string;
  elapsedMs: number;
  actor: string;
  kind: BattleEntry['kind'];
  detail: string;
  target?: string;
  skill?: string;
  damage?: number;
  absorbed?: number;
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
export function buildBattleRecap(
  battle: BattleState,
  encounter?: {enemyName: string},
): BattleRecap | undefined {
  if (battle.status === 'ACTIVE') return undefined;
  const partyIds = new Set(battle.party.map(member => member.character.id));
  const names = new Map([...battle.party, ...battle.enemies].map(({character}) => [character.id, character.name]));
  const describe = (id: string) => names.get(id) ?? (id === 'expedition' ? '遠征隊' : '未記錄的參戰者');
  const counts = new Map<string, number>();
  for (const {character} of battle.enemies) {
    const name = encounter?.enemyName ?? character.name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const attackName = new Map<string, string>();
  for (const event of battle.logs) {
    // Natural attacks can have an encounter-specific name, not just「普通攻擊」.
    if (event.kind === 'STARTED' && event.skillId === 'basic' && event.token && event.detail.startsWith('開始')) {
      attackName.set(event.token, event.detail.slice(2));
    }
  }
  // Engine append order is authoritative when more than one action has the same timestamp.
  const actions = battle.logs.map((event): BattleRecapAction => {
    const {id, kind, detail, at, target, skillId, runner, damage, absorbed, healed, mpCost,
      targetHP, actorMP, exp, tacticTrace, token} = event;
    const skill = skillId && (
      (Object.hasOwn(skills, skillId) ? skills[skillId]?.name : undefined) ??
      (Object.hasOwn(monsterSkills, skillId) ? monsterSkills[skillId as keyof typeof monsterSkills]?.name : undefined) ??
      (skillId === 'basic' ? attackName.get(token ?? '') ?? '普通攻擊' : skillId === 'move' ? '調整站位' : skillId === 'wait' ? '防守等待' : undefined)
    );
    return {
      id, elapsedMs: at - battle.startedAt, actor: describe(runner), kind,
      detail: kind === 'MOVED' && !partyIds.has(runner) ? '調整站位。' : detail,
      ...(target === undefined ? {} : {target: describe(target)}),
      ...(skill ? {skill} : {}),
      ...(damage === undefined ? {} : {damage}),
      ...(absorbed === undefined ? {} : {absorbed}),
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
