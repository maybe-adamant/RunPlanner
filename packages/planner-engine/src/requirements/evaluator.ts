import type {
  CounterAxis,
  CurrentRunFlag,
  HistoryRecord,
  NumericRange,
  RequirementExpression,
  ResourceGainRecord,
  RoomStructuralTag,
  RunHistoryRecord,
  SaveFileHistoryRecord,
} from './model';

export type RequirementKind = RequirementExpression['kind'];

export interface ClockworkRequirementFacts {
  readonly remainingGoals: number;
  readonly maxNonGoalRewards: number;
  readonly nonGoalRewardsAcquired: number;
}

export interface EncounterHistoryRequirementFacts {
  readonly routeEncounterKeyCounts: Readonly<Record<string, number>>;
  readonly routeEncounterCompletionCounts: Readonly<Record<string, number>>;
  readonly biomeEncounterKeyCounts: Readonly<Record<string, number>>;
  readonly previousRoomEncounterKeys: readonly (readonly string[])[];
}

export interface RequirementEvaluationContext {
  /** Present when a declaration evaluates a route-owned predicate. */
  readonly routeKey?: string;
  readonly counters: Readonly<Record<CounterAxis, number>>;
  /** Save-file god and resource-gain ledgers exist only where reward history reaches. */
  readonly records: Readonly<Record<RunHistoryRecord, Readonly<Record<string, number>>>> &
    Readonly<
      Partial<Record<SaveFileHistoryRecord | ResourceGainRecord, Readonly<Record<string, number>>>>
    >;
  readonly currentRoomShopOptionNames: ReadonlySet<string>;
  readonly currentRoomRewardType: string | undefined;
  readonly currentRoomStructuralTags: readonly RoomStructuralTag[];
  readonly rewardLookups: Readonly<Record<string, ReadonlySet<string>>>;
  /** Reward types offered by the transition that reached this contact. */
  readonly offeredRewardTypes: ReadonlySet<string>;
  readonly runDepthCache: number;
  readonly lastEventRunDepthCaches: Readonly<Record<string, number>>;
  readonly recentEncounterEnvelopeSlots: readonly {
    readonly envelopeKey: string;
    readonly slotKeys: readonly string[];
  }[];
  readonly encounterHistory?: EncounterHistoryRequirementFacts;
  readonly offeredExitCount: number;
  readonly currentBatchRoomGameNames: readonly string[];
  readonly clockwork: ClockworkRequirementFacts | undefined;
  readonly flags: Readonly<Record<CurrentRunFlag, boolean>>;
  /** Present where reward facts reach the loadout; null for an aspectless weapon. */
  readonly equippedAspectKey?: string | null;
  /** Present in room generation: the Story rooms the plan's previous runs force. */
  readonly forcedStoryRoomGameNames?: ReadonlySet<string>;
}

type RequirementOfKind<Kind extends RequirementKind> = Extract<
  RequirementExpression,
  { readonly kind: Kind }
>;

export type RequirementEvaluator<Kind extends RequirementKind> = (
  requirement: RequirementOfKind<Kind>,
  context: RequirementEvaluationContext,
) => boolean;

export type RequirementEvaluatorRegistry = {
  readonly [Kind in RequirementKind]: RequirementEvaluator<Kind>;
};

function isInRange(value: number, range: NumericRange): boolean {
  return (
    (range.min === undefined || value >= range.min) &&
    (range.max === undefined || value <= range.max)
  );
}

function requireClockwork(context: RequirementEvaluationContext): ClockworkRequirementFacts {
  if (context.clockwork === undefined) {
    throw new Error('Clockwork requirement evaluated without Clockwork facts');
  }
  return context.clockwork;
}

function requireEncounterHistory(
  context: RequirementEvaluationContext,
): EncounterHistoryRequirementFacts {
  if (context.encounterHistory === undefined) {
    throw new Error('Encounter-history requirement evaluated without encounter history facts');
  }
  return context.encounterHistory;
}

function requireRecord(
  context: RequirementEvaluationContext,
  record: HistoryRecord,
): Readonly<Record<string, number>> {
  const value = context.records[record];
  if (value === undefined) {
    throw new Error(`Requirement evaluated without history record ${record}`);
  }
  return value;
}

/** Summed count for `recordCount`; count of present keys for `distinctRecordKeyCount`. */
export function recordRequirementCount(
  requirement: Extract<RequirementExpression, { kind: 'recordCount' | 'distinctRecordKeyCount' }>,
  context: RequirementEvaluationContext,
): number {
  const record = requireRecord(context, requirement.record);
  return requirement.kind === 'recordCount'
    ? requirement.keys.reduce((total, key) => total + (record[key] ?? 0), 0)
    : requirement.keys.filter((key) => (record[key] ?? 0) > 0).length;
}

function requireRouteKey(context: RequirementEvaluationContext): string {
  if (context.routeKey === undefined) {
    throw new Error('Route-key requirement evaluated without route identity');
  }
  return context.routeKey;
}

function requireEquippedAspectKey(context: RequirementEvaluationContext): string | null {
  if (context.equippedAspectKey === undefined) {
    throw new Error('Aspect requirement evaluated without loadout facts');
  }
  return context.equippedAspectKey;
}

export const requirementEvaluatorRegistry = Object.freeze({
  all: (requirement, context) =>
    requirement.requirements.every((child) => evaluateRequirement(child, context)),
  any: (requirement, context) =>
    requirement.requirements.some((child) => evaluateRequirement(child, context)),
  not: (requirement, context) => !evaluateRequirement(requirement.requirement, context),
  counterRange: (requirement, context) =>
    isInRange(context.counters[requirement.axis], requirement.range),
  recordCount: (requirement, context) =>
    isInRange(recordRequirementCount(requirement, context), requirement.range),
  distinctRecordKeyCount: (requirement, context) =>
    isInRange(recordRequirementCount(requirement, context), requirement.range),
  recentEnvelopeSlotCount: (requirement, context) => {
    const recentRooms = context.recentEncounterEnvelopeSlots.slice(-requirement.roomWindow);
    const count = recentRooms.reduce(
      (total, room) =>
        total +
        (room.envelopeKey === requirement.envelopeKey && room.slotKeys.includes(requirement.slotKey)
          ? 1
          : 0),
      0,
    );
    return isInRange(count, requirement.range);
  },
  encounterKeyCount: (requirement, context) => {
    const history = requireEncounterHistory(context);
    const counts =
      requirement.scope === 'route'
        ? history.routeEncounterKeyCounts
        : history.biomeEncounterKeyCounts;
    const count = requirement.encounterKeys.reduce((total, key) => total + (counts[key] ?? 0), 0);
    return isInRange(count, requirement.range);
  },
  encounterCompletionCount: (requirement, context) => {
    const counts = requireEncounterHistory(context).routeEncounterCompletionCounts;
    const count = requirement.encounterKeys.reduce((total, key) => total + (counts[key] ?? 0), 0);
    return isInRange(count, requirement.range);
  },
  previousRoomEncounterKeyCount: (requirement, context) => {
    const previousRooms = requireEncounterHistory(context).previousRoomEncounterKeys.slice(
      -requirement.roomWindow,
    );
    const count = previousRooms.reduce(
      (total, encounterKeys) =>
        total + encounterKeys.filter((key) => requirement.encounterKeys.includes(key)).length,
      0,
    );
    return isInRange(count, requirement.range);
  },
  notInCurrentRoomShopOptions: (requirement, context) =>
    !context.currentRoomShopOptionNames.has(requirement.rewardType),
  rewardLookupExcludes: (requirement, context) => {
    const lookup = context.rewardLookups[requirement.lookupKey];
    if (lookup === undefined) {
      throw new Error(`Requirement evaluated without reward lookup ${requirement.lookupKey}`);
    }
    return !lookup.has(requirement.rewardType);
  },
  minRoomsSinceEvent: (requirement, context) => {
    const lastDepth = context.lastEventRunDepthCaches[requirement.event];
    return (
      lastDepth === undefined ||
      lastDepth === context.runDepthCache ||
      context.runDepthCache - requirement.count >= lastDepth
    );
  },
  minExits: (requirement, context) => context.offeredExitCount >= requirement.count,
  offeredRewardExcludes: (requirement, context) =>
    !context.offeredRewardTypes.has(requirement.rewardType),
  currentRoomRewardExcludes: (requirement, context) =>
    context.currentRoomRewardType === undefined ||
    !requirement.rewardTypes.includes(context.currentRoomRewardType),
  currentRoomStructuralTagsInclude: (requirement, context) =>
    requirement.tags.every((tag) => context.currentRoomStructuralTags.includes(tag)),
  currentBatchTargetCount: (requirement, context) =>
    isInRange(context.currentBatchRoomGameNames.length, requirement.range),
  currentBatchRoomCount: (requirement, context) => {
    const count = context.currentBatchRoomGameNames.filter((gameName) =>
      requirement.roomGameNames.includes(gameName),
    ).length;
    return isInRange(count, requirement.range);
  },
  clockworkGoalsRemaining: (requirement, context) =>
    isInRange(requireClockwork(context).remainingGoals, requirement.range),
  clockworkNonGoalCapacity: (requirement, context) => {
    const clockwork = requireClockwork(context);
    return clockwork.nonGoalRewardsAcquired < clockwork.maxNonGoalRewards - requirement.reserve;
  },
  flagEquals: (requirement, context) => context.flags[requirement.flag] === requirement.value,
  routeKeyEquals: (requirement, context) => requireRouteKey(context) === requirement.routeKey,
  equippedAspectEquals: (requirement, context) =>
    requireEquippedAspectKey(context) === requirement.aspectKey,
} satisfies RequirementEvaluatorRegistry);

export function hasRequirementEvaluator(kind: string): kind is RequirementKind {
  return Object.hasOwn(requirementEvaluatorRegistry, kind);
}

export function evaluateRequirement(
  requirement: RequirementExpression,
  context: RequirementEvaluationContext,
): boolean {
  switch (requirement.kind) {
    case 'all':
      return requirementEvaluatorRegistry.all(requirement, context);
    case 'any':
      return requirementEvaluatorRegistry.any(requirement, context);
    case 'not':
      return requirementEvaluatorRegistry.not(requirement, context);
    case 'counterRange':
      return requirementEvaluatorRegistry.counterRange(requirement, context);
    case 'recordCount':
      return requirementEvaluatorRegistry.recordCount(requirement, context);
    case 'distinctRecordKeyCount':
      return requirementEvaluatorRegistry.distinctRecordKeyCount(requirement, context);
    case 'recentEnvelopeSlotCount':
      return requirementEvaluatorRegistry.recentEnvelopeSlotCount(requirement, context);
    case 'encounterKeyCount':
      return requirementEvaluatorRegistry.encounterKeyCount(requirement, context);
    case 'encounterCompletionCount':
      return requirementEvaluatorRegistry.encounterCompletionCount(requirement, context);
    case 'previousRoomEncounterKeyCount':
      return requirementEvaluatorRegistry.previousRoomEncounterKeyCount(requirement, context);
    case 'notInCurrentRoomShopOptions':
      return requirementEvaluatorRegistry.notInCurrentRoomShopOptions(requirement, context);
    case 'rewardLookupExcludes':
      return requirementEvaluatorRegistry.rewardLookupExcludes(requirement, context);
    case 'minRoomsSinceEvent':
      return requirementEvaluatorRegistry.minRoomsSinceEvent(requirement, context);
    case 'minExits':
      return requirementEvaluatorRegistry.minExits(requirement, context);
    case 'offeredRewardExcludes':
      return requirementEvaluatorRegistry.offeredRewardExcludes(requirement, context);
    case 'currentRoomRewardExcludes':
      return requirementEvaluatorRegistry.currentRoomRewardExcludes(requirement, context);
    case 'currentRoomStructuralTagsInclude':
      return requirementEvaluatorRegistry.currentRoomStructuralTagsInclude(requirement, context);
    case 'currentBatchTargetCount':
      return requirementEvaluatorRegistry.currentBatchTargetCount(requirement, context);
    case 'currentBatchRoomCount':
      return requirementEvaluatorRegistry.currentBatchRoomCount(requirement, context);
    case 'clockworkGoalsRemaining':
      return requirementEvaluatorRegistry.clockworkGoalsRemaining(requirement, context);
    case 'clockworkNonGoalCapacity':
      return requirementEvaluatorRegistry.clockworkNonGoalCapacity(requirement, context);
    case 'flagEquals':
      return requirementEvaluatorRegistry.flagEquals(requirement, context);
    case 'routeKeyEquals':
      return requirementEvaluatorRegistry.routeKeyEquals(requirement, context);
    case 'equippedAspectEquals':
      return requirementEvaluatorRegistry.equippedAspectEquals(requirement, context);
  }
}
