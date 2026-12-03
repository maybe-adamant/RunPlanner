import { describe, expect, it } from 'vitest';

import type { RoomActionReference } from '../../src/authored-project/model';
import type {
  ExecutionAcquisitionDisposition,
  ExecutionDoors,
  ExecutionOverview,
  ExecutionResourcePolicy,
  ExecutionRoomExitConformanceFactKind,
  ExecutionTimelineTransaction,
} from '../../src/execution-plan/model';

type ExecutionDisposition =
  'covered' | 'native-authoritative' | 'intentionally-omitted' | 'deferred-route';
type RoomActionKind = RoomActionReference['kind'];
type TimelineTransactionKind = ExecutionTimelineTransaction['kind'];
type AutomaticEffect = Extract<ExecutionTimelineTransaction, { kind: 'automatic' }>['effect'];
type OverviewField = keyof ExecutionOverview;
type ResourcePolicyField = Exclude<
  keyof ExecutionResourcePolicy['occurrences'][number],
  'occurrenceId'
>;
type DoorsKind = ExecutionDoors['kind'];
/** Occurrence and Hub rerolls, screen counts, Well and Pool rolls, and the planned pool at entry. */
type RerollWireField =
  | 'occurrenceRerolls'
  | 'hubRerolls'
  | 'screenRerollCounts'
  | 'wellAndPoolRolls'
  | 'rerollPoolAtEntry';

/**
 * Test-owned census of the planner semantics that can reach execution.  These
 * maps prove exhaustive ownership without becoming a runtime registry or
 * duplicating native callback names from the executor.
 */
const executionDispositions = {
  roomActions: {
    collectRequiredReward: 'native-authoritative',
    completeFieldsCage: 'deferred-route',
    interactIncomingReward: 'covered',
    interactLocalReward: 'deferred-route',
    chooseRewardWheel: 'covered',
    interactWheelReward: 'covered',
    interactShopOffer: 'covered',
    interactInfernalContractPedestal: 'covered',
    purchaseStygianWellOffer: 'covered',
    purchaseHermesShrineOffer: 'covered',
    rushHermesShrineOffer: 'covered',
    sellPurgingPoolTrait: 'intentionally-omitted',
    interactEncounter: 'covered',
    interactGorgon: 'covered',
    interactAcquisitionEntry: 'covered',
    useFountain: 'covered',
    interactKeepsakeRack: 'covered',
    interactEris: 'deferred-route',
    interactChallengeSwitch: 'deferred-route',
    unlockExit: 'covered',
    reroll: 'covered',
    rerollStygianWell: 'covered',
    rerollPurgingPool: 'covered',
  } satisfies Record<RoomActionKind, ExecutionDisposition>,
  rerolls: {
    occurrenceRerolls: 'covered',
    hubRerolls: 'covered',
    screenRerollCounts: 'covered',
    wellAndPoolRolls: 'covered',
    rerollPoolAtEntry: 'covered',
  } satisfies Record<RerollWireField, ExecutionDisposition>,
  timelineTransactions: {
    chooseRewardWheel: 'covered',
    acquisition: 'covered',
    encounterInteraction: 'covered',
    automatic: 'covered',
    itemEffect: 'covered',
    transformation: 'covered',
    travelDealRefill: 'covered',
    keepsakeChange: 'covered',
    keepsakeReplay: 'covered',
    fountainUse: 'covered',
  } satisfies Record<TimelineTransactionKind, ExecutionDisposition>,
  automaticEffects: {
    steadyGrowth: 'covered',
    transcendentEmbryo: 'covered',
    judgment: 'covered',
    crystalFigurine: 'covered',
  } satisfies Record<AutomaticEffect, ExecutionDisposition>,
  acquisitionDispositions: {
    normal: 'covered',
    artificer: 'covered',
    goldify: 'covered',
  } satisfies Record<ExecutionAcquisitionDisposition, ExecutionDisposition>,
  overviewFields: {
    incomingReward: 'covered',
    takenGod: 'covered',
    requiredReward: 'native-authoritative',
    unmodeledEncounterKeys: 'covered',
    encounterPhases: 'covered',
    rewardWheels: 'covered',
    requiredObjects: 'covered',
    shop: 'covered',
    infernalContractPedestal: 'covered',
    phantomExit: 'covered',
    hermesShrine: 'deferred-route',
    stygianWell: 'covered',
    purgingPool: 'covered',
    keepsakeRack: 'covered',
    challengeSwitch: 'deferred-route',
    lockedExits: 'covered',
    fountain: 'covered',
    layout: 'covered',
    fields: 'covered',
    additional: 'covered',
    hub: 'covered',
    localSlots: 'covered',
  } satisfies Record<OverviewField, ExecutionDisposition>,
  resourcePolicy: {
    pointDispositions: 'covered',
  } satisfies Record<ResourcePolicyField, ExecutionDisposition>,
  doors: {
    batch: 'covered',
    fixed: 'covered',
    terminal: 'covered',
  } satisfies Record<DoorsKind, ExecutionDisposition>,
  roomExitConformance: {
    traitInventory: 'covered',
    elementCounts: 'covered',
    steadyGrowth: 'covered',
    chaos: 'covered',
    keepsakeEffects: 'covered',
    rewardPriorities: 'covered',
    pathOfStars: 'covered',
    forfeit: 'covered',
    stygianWell: 'covered',
    keepsakes: 'covered',
    equipment: 'covered',
    arcana: 'covered',
    vows: 'covered',
    chaosValues: 'covered',
    hexNodes: 'covered',
    fieldsMaxDoorsRolled: 'covered',
    rewardStoreTally: 'covered',
    runHistory: 'covered',
  } satisfies Record<ExecutionRoomExitConformanceFactKind, ExecutionDisposition>,
} as const;

describe('execution semantic dispositions', () => {
  it('keeps every classified family explicit and test-owned', () => {
    expect(executionDispositions.roomActions.completeFieldsCage).toBe('deferred-route');
    expect(executionDispositions.overviewFields.requiredReward).toBe('native-authoritative');
    expect(executionDispositions.roomExitConformance.stygianWell).toBe('covered');
  });
});
