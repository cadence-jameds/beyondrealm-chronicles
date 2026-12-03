import {describe, expect, it} from 'vitest';
import {buildBattleRecap} from '../src/game/battle-recap';
import {canonicalBytes} from '../src/kernel/canonical';
import {createCharacter, maxHP, startBattle, stepBattle} from '../src/rules';
import type {BattleState, FormationMember} from '../src/rules';

const seed = '3d'.repeat(32);
const at = 48_000;
const participant = (
  id: string, name: string, column: number,
  options: Partial<Parameters<typeof createCharacter>[0]> = {},
): FormationMember => ({
  character: createCharacter({id, name, seed, ...options}),
  row: 0, column,
});
function finish(input: BattleState): BattleState {
  let state = input;
  for (let i = 0; i < 1000 && state.status === 'ACTIVE' && state.dueAt !== null; i++) {
    state = stepBattle(state);
  }
  if (state.status === 'ACTIVE') throw Error('battle did not close');
  return state;
}
function battleForWin() {
  return startBattle(
    [participant('hero', '安雅', 1, {protagonist: true, gear: ['rust-sword']})],
    [participant('bat-1', '礦洞蝙蝠 1', 1, {baseHP: 1}), participant('bat-2', '礦洞蝙蝠 2', 2, {baseHP: 1})],
    seed, at, {id: 'recap-test', expPool: 15},
  );
}
describe('terminal battle recap', () => {
  it('only builds for closed encounters, retaining actual unit count and exact journal order', () => {
    const input = battleForWin();
    expect(buildBattleRecap(input)).toBeUndefined();
    const terminal = finish(input);
    const recap = buildBattleRecap(terminal, {enemyName: '礦洞蝙蝠'})!;
    expect(recap.outcome).toBe('WON');
    expect(recap.enemyCount).toBe(2);
    expect(recap.enemies).toEqual([{name: '礦洞蝙蝠', count: 2}]);
    expect(recap.elapsedMs).toBe(terminal.now - at);
    expect(recap.actions.map(action => action.id)).toEqual(terminal.logs.map(action => action.id));
    expect(recap.actions.map(action => action.elapsedMs)).toEqual(terminal.logs.map(action => action.at - at));
    const own = terminal.party[0]!.character;
    expect(recap.members[0]).toMatchObject({name: '安雅', hp: own.currentHP, maxHP: maxHP(own), injuryGrade: own.injuryGrade, traumaLoad: own.traumaLoad});
    const damage = terminal.logs.find(line => line.kind === 'HIT' && line.runner === 'hero' && line.damage)!;
    const action = recap.actions.find(line => line.id === damage.id)!;
    expect(action.damage).toBe(damage.damage);
    expect(action.target).toMatch(/^礦洞蝙蝠/);
    expect(action).not.toHaveProperty('targetHP');
    expect(recap.actions.filter(action => action.exp).map(action => action.exp)).toEqual([15]);
  });
  it('keeps prior injury only if the fight established it; no false starting HP or invented actor', () => {
    const input = startBattle(
      [participant('hero', '安雅', 1, {protagonist: true, currentHP: 1})],
      [{...participant('brute', '鐵牙', 1),
        naturalAttack: {domain: 'weapon:unarmed', range: 'MELEE_ADJACENT', dmg: 99, durationMs: 100}}],
      seed, at, {id: 'recap-retreat', rescueKits: 0},
    );
    const closed = finish(input);
    const recap = buildBattleRecap(closed)!;
    expect(recap.outcome).toBe('PROTECTED_RECOVERY');
    expect(recap.enemies).toEqual([{name: '鐵牙', count: 1}]);
    expect(recap.members[0]).toMatchObject({name: '安雅', downed: true, injuryBefore: 'NONE', traumaBefore: 0});
    expect(recap.members[0]).not.toHaveProperty('startingHP');
    expect(recap.actions.find(line => line.kind === 'DOWNED')).toMatchObject({targetHP: 0, actor: '安雅'});
    expect(recap.actions.some(line => line.kind === 'RESCUE_RESOLVED')).toBe(true);
    expect(recap.actions.find(line => line.kind === 'ENDED')).toMatchObject({actor: '遠征隊'});
  });
  it('produces identical canonical serialized recaps across a mid-battle save/load', () => {
    const input = battleForWin();
    const next = stepBattle(input);
    const restored = JSON.parse(JSON.stringify(next)) as BattleState;
    expect(canonicalBytes(buildBattleRecap(finish(input))!)).toEqual(canonicalBytes(buildBattleRecap(finish(restored))!));
    expect(input.logs).toEqual([]);
  });
});
