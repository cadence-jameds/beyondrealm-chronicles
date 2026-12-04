import {describe, expect, it} from 'vitest';
import {graphEdge, graphNode, regionGraph, REGIONS} from '../src/expedition';
import {MONSTERS, QUESTS} from '../src/game/content';
import {REGIONAL_INFO, TOWNS} from '../src/game/world';
import {
  REGION_PROGRESSION, REGION_PROGRESSION_ORDER, regionalEncounterPool,
} from '../src/game/region-progression';
import {allocateEncounterExp, createCharacter, grantExp, nextLevelExp} from '../src/rules';

describe('pinned regional progression content', () => {
  it('covers exactly the existing regions and anchors details in actual nodes and local material quests', () => {
    expect(new Set(REGION_PROGRESSION_ORDER)).toEqual(new Set(REGIONS.map(area=>area.id)));
    expect(new Set(Object.keys(REGION_PROGRESSION))).toEqual(new Set(REGIONS.map(area=>area.id)));
    const dispatches = new Set<string>();
    for (const r of REGION_PROGRESSION_ORDER) {
      const p = REGION_PROGRESSION[r];
      dispatches.add(p.dispatch);
      expect(p.townId).toBe(REGIONAL_INFO[r].home);
      expect(TOWNS[p.townId].services.quests).toBeTruthy();
      const [survey, guardian] = p.witnessNodeIds;
      expect(survey.startsWith(r+'.')).toBe(true);
      expect(graphNode(survey)).toBeDefined();
      expect(guardian).toBe(regionGraph(r).guardianNodeId);
      const quest = QUESTS.find(q => q.id === p.materialQuestId);
      expect(quest).toMatchObject({policy:'TURN_IN_REQUIRED', ...r==='mine'?{key:'copper-ore'}:{town:p.townId,region:r,key:regionGraph(r).dropId}});
    }
    expect(dispatches.size).toBe(10);
  });

  it('ties the blocked passages and named bypasses to the authority graphs', () => {
    expect(graphEdge('mine.n01','mine.n09',false)).toBeUndefined();
    expect(graphEdge('mine.n01','mine.n09',true)?.moveTimeMs).toBe(180_000);
    expect(graphEdge('orchard.n04','orchard.n07',false)).toBeUndefined();
    expect(graphEdge('orchard.n04','orchard.n03',false)).toBeDefined();
    expect(graphEdge('orchard.n03','orchard.n07',false)).toBeDefined();
    expect(graphEdge('quarry.n03','quarry.n06',false)).toBeUndefined();
    expect(graphEdge('quarry.n07','quarry.n06',false)).toBeDefined();
    expect(graphEdge('marsh.n04','marsh.n06',false)).toBeUndefined();
    expect(graphEdge('marsh.n04','marsh.n05',false)).toBeDefined();
    expect(graphEdge('observatory.n05','observatory.n06',false)).toBeUndefined();
    expect(graphEdge('observatory.n07','observatory.n06',false)).toBeDefined();
  });

  it('supports an approximately Lv.50 five-party reward budget without changing the frozen XP curve or sharing', () => {
    const party = Array.from({length:5}, (_, n) => createCharacter({
      id:'sample-'+n, name:'Sample '+n, seed:'47'.repeat(32),
    }));
    const ids = party.map(c=>c.id);
    const perCharacter = Object.fromEntries(ids.map(id=>[id,0]));
    const applyPool = (xp: number) => {
      for (const [id, amount] of Object.entries(allocateEncounterExp(xp,ids))) perCharacter[id]! += amount;
    };
    // This is a reward-budget model, not a claimed playthrough or spawn-rate prediction:
    // eight ordinary two-enemy victories at the actual regional XP floor, one guardian,
    // and one successful return/first guardian milestone/material turn-in for each region.
    for (const r of REGION_PROGRESSION_ORDER) {
      const local = regionGraph(r), p=REGION_PROGRESSION[r].xp;
      const floorExp = Math.min(...local.ordinary.map(id=>MONSTERS[id]!.exp));
      for(let i=0;i<8;i++) applyPool(regionalEncounterPool(r, floorExp, 2, false));
      applyPool(regionalEncounterPool(r, MONSTERS[local.guardian]!.exp,1,true));
      applyPool(p.firstSurveyPool);
      applyPool(p.firstGuardianPool);
      applyPool(p.firstTurnInPool);
    }
    expect(Array.from({length:49},(_,i)=>nextLevelExp(i+1)).reduce((sum,x)=>sum+x,0)).toBe(32_560);
    const totals = Object.values(perCharacter);
    expect(Math.min(...totals)).toBeGreaterThan(32_560);
    expect(Math.max(...totals)).toBeLessThan(34_023);
    for (const c of party) {
      expect(grantExp(c,perCharacter[c.id]!).characterLevel).toBe(50);
      expect(grantExp(c,perCharacter[c.id]!).currentHP).toBe(c.currentHP);
    }
    expect(() => regionalEncounterPool('meadow', 17, 0, false)).toThrow('INVALID_ENCOUNTER_EXP');
    expect(() => regionalEncounterPool('ridge', Number.MAX_SAFE_INTEGER, 2, false)).toThrow('ENCOUNTER_EXP_OVERFLOW');
  });
});
