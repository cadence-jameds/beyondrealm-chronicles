import {MINUTE} from './map';

export const EXPEDITION_TUNING = Object.freeze({
  version:'prototype-v1', earliestDepartureMs:1_000, rationIntervalMs:36*MINUTE,
  ordinaryEncounterPercentByDepth: [0,44,62,73,85] as const,
  safeRestMs:4*MINUTE, potionUseMs:90_000, potionHpTriggerPercent:60, maxPotionUses:3, disengageMs:MINUTE, rescueMs:2*MINUTE,
  protectedMusterMs:12*MINUTE, settleMs:1000,
  liftToolRepairMs:3*MINUTE, liftAssistedRepairMs:6*MINUTE, liftInspectMs:2*MINUTE,
  bellInvestigationMs:3*MINUTE, clearToolsMs:2*MINUTE, clearHandsMs:4*MINUTE,
  defaultMaxExpeditionMs:8*60*MINUTE,
});
