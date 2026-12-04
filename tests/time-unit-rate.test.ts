import {describe, expect, it} from 'vitest';
import {advanceTimeline, CLOCK_CONFIRM_THRESHOLD_MS, createTimeline, observeWall,
  resolveClock, WORLD_DAY_MS, worldDayIndex, type Reducers, type Registry} from '../src/kernel';

const registry: Registry = {rulesetVersion:'rate-test', events:{}, commands:{},
  maxEventsPerTimestamp:16, maxImmediateChainDepth:4};
const reducers: Reducers<{marker: number}> = {
  command() { throw Error('unexpected command'); },
  event() { throw Error('unexpected event'); },
};
const state = (wall: number) => createTimeline('rate-test-save', wall, {marker:42});
const drain = (s: ReturnType<typeof state>) => advanceTimeline(s, registry, reducers, 16).state;
const ms = Date.parse('2026-12-03T04:30:47.123Z');

describe('1:1 time policy (injected deterministic UTC samples)', () => {
  it('retains milliseconds over refresh, repeated observations and 24h offline', () => {
    let t = drain(observeWall(state(ms), ms + 1251));
    t = drain(observeWall(JSON.parse(JSON.stringify(t)), ms + 3281));
    t = drain(observeWall(t, ms + 3281));
    expect(t.simCursorMs).toBe(3281);
    t = drain(observeWall(t, ms + WORLD_DAY_MS));
    expect(t.simCursorMs).toBe(86_400_000);
    expect(t.admittedTargetSimMs).toBe(t.simCursorMs);
    expect(worldDayIndex(t.simCursorMs)).toBe(1);
    expect(t.domain.marker).toBe(42);
  });
  it('uses real elapsed time, not civil hour labels across the fall-back DST fold', () => {
    const start = Date.parse('2026-11-01T01:45:00-07:00');
    const end = Date.parse('2026-11-01T01:15:00-08:00');
    const t = drain(observeWall(state(start), end));
    expect(t.simCursorMs).toBe(30*60*1000);
    expect(t.pendingTimeDecision).toBeNull();
  });
  it('holds a backward clock and frozen endpoint; explicit reanchor discards only unadmitted gap', () => {
    const initial = drain(observeWall(state(ms), ms + 1234));
    let t = observeWall(initial, ms - 5_000);
    const decision = t.pendingTimeDecision!;
    expect(decision.reason).toBe('BACKWARD');
    t = drain(observeWall(t, ms - 3_000));
    expect(t.pendingTimeDecision).toEqual(decision);
    expect(t.simCursorMs).toBe(1234);
    expect(t.trustedWallUtcMs).toBe(ms+1234);
    const refused = resolveClock(t, 'bad-confirm', decision.decisionId, 'CONFIRM_ELAPSED', ms-3_000);
    expect(refused.audit.resultCode).toBe('CLOCK_NEGATIVE_INTERVAL');
    t = resolveClock(refused.state, 'valid-reanchor', decision.decisionId, 'REANCHOR_WITHOUT_ELAPSED', ms-3_000).state;
    expect(t.simCursorMs).toBe(1234);
    t = drain(observeWall(t, ms-3_000));
    expect(t.simCursorMs).toBe(3234);
  });
  it('forward interval at G06 threshold is authorized once, without rate or a silent cap', () => {
    let t = observeWall(state(ms), ms+CLOCK_CONFIRM_THRESHOLD_MS+507);
    const decision = t.pendingTimeDecision!;
    expect(decision.reason).toBe('SUSPICIOUS_FORWARD');
    expect(t.simCursorMs).toBe(0);
    const wall = ms+CLOCK_CONFIRM_THRESHOLD_MS+507+2800;
    t = observeWall(t, wall);
    const settled = resolveClock(t, 'accept', decision.decisionId, 'CONFIRM_ELAPSED', wall);
    t = resolveClock(settled.state, 'accept', decision.decisionId, 'CONFIRM_ELAPSED', wall).state;
    expect(t.admittedTargetSimMs).toBe(decision.proposedElapsedMs);
    t = drain(observeWall(t, wall));
    expect(t.simCursorMs).toBe(wall-ms);
  });
});
