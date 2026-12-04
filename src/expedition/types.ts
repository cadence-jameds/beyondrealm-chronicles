import type {Domain} from '../rules/catalog';
export const REGION_IDS = ['mine','meadow','willow','ruins','ferry','ridge','orchard','quarry','marsh','observatory'] as const;
export type RegionId = typeof REGION_IDS[number];
export type NodeId = `${RegionId}.n${string}`;
export type Depth = 1 | 2 | 3 | 4;
export type RoutePreference = 'LEFT' | 'MIDDLE' | 'RIGHT';
export type Purpose = 'RESOURCE' | 'EXPLORE' | 'CHALLENGE';
export type Policy = 'BREAKTHROUGH' | 'STANDARD' | 'THOROUGH';
export type CargoPolicy = 'KEEP_ALL_IF_FITS' | 'PRIORITIZE_VALUABLE' | 'PRIORITIZE_MISSION' | 'RETURN_WHEN_FULL';
export type DiscoveryKind = 'DISCOVERED' | 'CLUE_CONFIRMED' | 'SURVEYED' | 'COMPLETED';
export type WorldFacts = Readonly<Record<string, boolean | undefined>>;
export type Phase = 'DEPARTING' | 'TRAVELING' | 'EXPLORING' | 'ENCOUNTER' | 'EVENT_HANDLING' | 'RESTING' | 'DISENGAGING' | 'RESCUING' | 'RETURNING' | 'SETTLING' | 'COMPLETED';
export type EndReason = 'OBJECTIVE_DONE' | 'MANUAL_RETREAT' | 'PARTY_MEMBER_DOWNED' | 'SUPPLY_SHORTAGE' | 'ROUTE_BLOCKED' | 'RESCUE_TERMINAL' | 'CARGO_FULL' | 'RISK_LIMIT' | 'TIME_LIMIT';
export type Outcome = 'FULL_SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED_RETREAT';
export type Termination = 'RETURNED_SAFE' | 'RETURNED_WITH_INJURIES_OR_LOSS' | 'PROTAGONIST_PROTECTED_RECOVERY';
export type MonsterId = 'rat' | 'beetle' | 'bat' | 'queen'
 | 'field-hare' | 'thistle-slime' | 'crow-scout' | 'hedge-guardian'
 | 'grove-fox' | 'sap-sprite' | 'silk-moth' | 'briar-stag'
 | 'stone-sentry' | 'dust-wisp' | 'bronze-hound' | 'bell-warden'
 | 'river-crab' | 'reed-serpent' | 'fog-lantern' | 'floodback'
 | 'peak-hawk' | 'ice-sprite' | 'shale-goat' | 'rime-drake'
 | 'orchard-bee' | 'windfall-mimic' | 'hedge-jay' | 'graftkeeper'
 | 'slate-crab' | 'echo-bat' | 'scree-crawler' | 'quarry-colossus'
 | 'mirror-frog' | 'bog-wisp' | 'reed-weaver' | 'moonback'
 | 'star-moth' | 'lens-sentry' | 'dusk-wisp' | 'orrery-keeper';
export type SupplyId = 'ration' | 'toolkit' | 'bandage' | 'potion';
export type DropId = 'copper-ore' | 'mine-tag' | 'chitin' | 'meadow-herb' | 'willow-resin' | 'ruins-sigil' | 'river-pearl' | 'ridge-crystal' | 'amber-apple' | 'echo-slate' | 'moon-reed' | 'star-fragment';
export type FactId = `${NodeId}:${DiscoveryKind}` | 'ElevatorRepaired' | 'BossFirstDefeated' | `${Exclude<RegionId,'mine'>}:GuardianDefeated`;
export type TransitLeg = Readonly<{from:string;to:string;ms:number}>;
export type PlanInput = {
  expeditionId: string; saveId?: string; departureSimMs: number; worldSeed: string; protagonistId: string;
  partyCharacterIds: readonly string[]; targetDepth: Depth; routePreference: RoutePreference;
  explorationPurpose?: Purpose; explorationPolicy?: Policy; cargoPolicy?: CargoPolicy;
  useShortcut?: boolean; supplyManifestIds?: readonly string[];
  formationSnapshot?: readonly { characterId:string; row:number; column:number }[];
  loadoutSnapshot?: Readonly<Record<string, readonly string[]>>;
  tacticSnapshot?: Readonly<Record<string, readonly string[]>>;
  lootEdition?: 'adventure-loot-v1';
  fieldSkillSnapshot?: Readonly<Record<string,readonly string[]>>;
  retreatAtHpPercent?: number; maxExpeditionMs?: number;
  regionId?: RegionId; originTownId?: string; worldRoute?: readonly string[]; worldLegs?: readonly TransitLeg[]; transitMs?: number;
};
type ExpansionPlanKeys = 'lootEdition'|'fieldSkillSnapshot'|'regionId'|'originTownId'|'worldRoute'|'worldLegs'|'transitMs';
export type ExpeditionPlan = Required<Omit<PlanInput,ExpansionPlanKeys>> & Pick<PlanInput,ExpansionPlanKeys> & {
  dungeonId: RegionId; objectiveId: string; outboundNodes: readonly NodeId[];
  estimatedTravelMs: number; rulesetVersion: string; contentVersion: string;
  rngVersion: 'xoshiro128ss-v1'; eventSchemaVersion: 1; proficiencyTableVersion: string;
};
export type Encounter = {
  id: string; nodeId: NodeId; nodeVisitId: string; ordinal: number; monster: MonsterId;
  count: number; isBoss: boolean; seed: number; plannedExploreMs: number;
};
export type Visit = {
  id: string; nodeId: NodeId; elapsedMs: number; durationMs: number; encounterOrdinal: number;
  encounter: Encounter | null; rng: { initial: readonly number[]; state: readonly number[]; drawCounter: number } | null;
};
export type Segment = {
  edgeId: string; from: NodeId | 'town'; to: NodeId | 'town'; startedAt: number; dueAt: number;
};
export type RescueState = 'WAITING_RESCUE' | 'STABILIZING' | 'ESCORT_REQUIRED' | 'EVACUATING' | 'RETURNED' | 'MISSING' | 'FAILED';
export type DownedRecord = {characterId: string; at: number; rescueStatus: RescueState};
export type Expedition = {
  plan: ExpeditionPlan; status: Phase; at: number; nextDueMs: number | null;
  currentNodeId: NodeId | null; currentEdgeId: string | null; segment: Segment | null;
  routeIndex: number; returnPath: readonly NodeId[]; returnIndex: number;
  nodeVisitId: string | null; remainingNodeExploreMs: number; visit: Visit | null; visitCount: number;
  traveled: readonly NodeId[]; surveyed: readonly NodeId[]; pendingEncounterIds: readonly string[];
  activeEncounter: Encounter | null; resolvedOccurrenceIds: readonly string[];
  visitedEventAttemptIds: readonly string[]; mechanism: 'CLEAR_WITH_TOOLS' | 'CLEAR_BY_HAND' | 'REPAIR_WITH_TOOLS' | 'REPAIR_ASSISTED' | 'INSPECT' | 'EXAMINE_BELL_WITH_TOOL' | null;
  returnRequested: boolean; returnRequestId: string | null; blockedReason: string | null;
  retreatLocked: boolean; firstDownedCharacterId: string | null; downedAtSimMs: number | null; downedRecords: readonly DownedRecord[];
  abortReason: EndReason | null; endReason: EndReason | null; settlementId: string | null; termination: Termination;
  objectiveMet: boolean; cargoItemIds: readonly string[]; latestDueOrdinal: number; transitionOrdinal: number; logOrdinal: number; restCount: number; potionUses: number; restMode: 'REST' | 'POTION' | null;
  lastRationAt: number;
  fieldAction?: FieldAction;
  fieldSkillUses?: readonly string[];
};
export type FieldAction = {id:string;nodeId:NodeId;characterId:string;skillId:string;discovered:readonly NodeId[]};
export type FieldCaster = {characterId:string;mp:number;maxMP:number;hp?:number;maxHP?:number};
export type ExpeditionContext = {
  fieldCasters?: readonly FieldCaster[];
  facts?: WorldFacts;
  rations?: number; toolkits?: number; bandages?: number; potions?: number;
  engineerAvailable?: boolean; rested?: boolean; hpPercent?: number; mpPercent?: number;
  cargoFull?: boolean; unableToEscape?: boolean; protectedRouteAvailable?: boolean;
};
export type Settlement = {
  expeditionId: string; settlementId: string; termination: Termination; endReason: EndReason;
  outcome: Outcome; elapsedMs: number; partyCharacterIds: readonly string[];
  traveled: readonly NodeId[]; surveyed: readonly NodeId[]; downedRecords: readonly DownedRecord[];
  regionId?: RegionId; originTownId?: string;
  cargoDisposition: 'RETURN' | 'LOSE_UNPROTECTED'; nextUnresolvedObjectiveIds: readonly string[];
};
export type ExpeditionEffect =
  | { type:'LOG'; id: string; at:number; text:string; kind:'travel'|'explore'|'battle'|'safety'|'fact'|'supply'; nodeId:NodeId|null }
  | { type:'WORLD_FACT'; id:string; at:number; key:FactId; nodeId:NodeId }
  | { type:'START_BATTLE'; at:number; encounter:Encounter }
  | { type:'DROP'; id:string; at:number; occurrenceId:string; itemId:DropId; quantity:number }
  | { type:'USE_SUPPLY'; id:string; at:number; itemId:SupplyId; quantity:number }
  | { type:'DOWNS'; id:string; at:number; characterIds:readonly string[]; first:boolean }
  | { type:'RECOVERY'; id:string; at:number; characterIds:readonly string[]; mode:'STABILIZE'|'PROTECTED'|'REST'|'FIELD_MP'|'POTION' }
  | { type:'FIELD_SKILL_COST'; id:string; at:number; characterId:string; skillId:string; mp:number }
  | { type:'FIELD_SKILL_COMPLETE'; id:string; at:number; characterId:string; skillId:string; domain:Domain; restoreHP?:number; restoreMP?:number }
  | { type:'SETTLE'; at:number; settlement:Settlement };
export type Transition = { state: Expedition; effects: ExpeditionEffect[] };
