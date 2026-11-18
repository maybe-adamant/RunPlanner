import type { Catalog, TraitRarity } from '../../../catalog-schema';
import type { TraitPickupDeclaration } from '../../../catalog-schema/traits';
import type { SemanticAddress, TraitOfferAddress } from '../../../authored-project/addresses';
import type {
  PickupProducerProgressEvent,
  RoomDecayProgressEvent,
  SteadyGrowthProgressEvent,
  RoomsPerUpgradeGrowthProgressEvent,
  TraitHistoryState,
  TraitLevelMutationEvent,
  TraitRarityBlockEvent,
  TraitRarityMutationEvent,
  TraitRemovalEvent,
} from './model';
import { foldTraitHistoryEvents } from './fold';
import {
  hasEffectiveInRunUpgrade,
  isInRunRarityBlocked,
  isLevelBearingTrait,
  nextRarity,
} from './upgrades';

/** Records every declaration-owned non-final boss payout against the current equipped instance. */
export function settleNonFinalBossRarityBlocks(
  catalog: Catalog,
  history: TraitHistoryState,
  owner: SemanticAddress,
  sequence: number,
): TraitHistoryState {
  const events: TraitRarityBlockEvent[] = Object.values(history.equippedTraits)
    .filter(
      (trait) =>
        catalog.traits.byKey[trait.traitKey]?.nonFinalBossRarityBlock === true &&
        !isInRunRarityBlocked(catalog, trait),
    )
    .map((trait) =>
      Object.freeze({
        kind: 'rarityBlock' as const,
        owner,
        acquisitionRole: 'nonFinalBossPayout' as const,
        sequence,
        acquisitionPoint: 'bossDefeated' as const,
        traitKey: trait.traitKey,
      }),
    );
  return events.length === 0
    ? history
    : foldTraitHistoryEvents(catalog, [...history.events, ...events]);
}

/** Data-only result of one Ransom after its outer trait has been equipped. */
export interface RansomAssessment {
  readonly applies: boolean;
  readonly events: readonly (TraitRemovalEvent | TraitLevelMutationEvent)[];
  readonly removedTraitKeys: readonly string[];
  readonly removedCount: number;
  readonly levelBonus: number;
  readonly buffedTraitKeys: readonly string[];
  readonly resultingHistory: TraitHistoryState;
}

export function assessRansom(
  catalog: Catalog,
  before: TraitHistoryState,
  sourceTraitKey: string,
  owner: SemanticAddress,
  acquisitionRole: string,
  sequence: number,
  acquisitionPoint: string,
): RansomAssessment {
  const disposition = catalog.traits.byKey[sourceTraitKey]?.selectedDisposition;
  if (disposition?.kind !== 'ransom')
    return Object.freeze({
      applies: false,
      events: Object.freeze([]),
      removedTraitKeys: Object.freeze([]),
      removedCount: 0,
      levelBonus: 0,
      buffedTraitKeys: Object.freeze([]),
      resultingHistory: before,
    });
  const removedTraitKeys = Object.values(before.equippedTraits)
    .filter((trait) =>
      catalog.traitGivers.byKey[disposition.removeGiverKey]?.traitKeys.includes(trait.traitKey),
    )
    .map((trait) => trait.traitKey);
  const removals: TraitRemovalEvent[] = removedTraitKeys.map((traitKey) =>
    Object.freeze({
      kind: 'traitRemoval' as const,
      owner,
      acquisitionRole,
      sequence,
      acquisitionPoint,
      traitKey,
      match: 'currentTraitKey' as const,
    }),
  );
  const afterRemoval = foldTraitHistoryEvents(catalog, [...before.events, ...removals]);
  const levelBonus = removedTraitKeys.length * disposition.levelsPerRemovedIdentity;
  const buffed = Object.values(afterRemoval.equippedTraits).filter(
    (trait) =>
      catalog.traitGivers.byKey[disposition.buffGiverKey]?.traitKeys.includes(trait.traitKey) &&
      isLevelBearingTrait(catalog, trait.traitKey) &&
      trait.level !== undefined,
  );
  const mutations: TraitLevelMutationEvent[] = buffed.map((trait) =>
    Object.freeze({
      kind: 'levelMutation' as const,
      owner,
      acquisitionRole,
      sequence,
      acquisitionPoint,
      sourceTraitKey,
      targetTraitKey: trait.traitKey,
      oldLevel: trait.level!,
      newLevel: trait.level! + levelBonus,
    }),
  );
  return Object.freeze({
    applies: true,
    events: Object.freeze([...removals, ...mutations]),
    removedTraitKeys: Object.freeze(removedTraitKeys),
    removedCount: removedTraitKeys.length,
    levelBonus,
    buffedTraitKeys: Object.freeze(buffed.map((trait) => trait.traitKey)),
    resultingHistory: foldTraitHistoryEvents(catalog, [
      ...before.events,
      ...removals,
      ...mutations,
    ]),
  });
}
export function advanceChaosClock(
  catalog: Catalog,
  before: TraitHistoryState,
  sequence: number,
  clock: import('../../../catalog-schema/traits').ChaosClockKind,
): TraitHistoryState {
  const owner = before.activeChaosCurses.find((active) => active.clock === clock)?.owner;
  if (owner === undefined) return before;
  return foldTraitHistoryEvents(catalog, [
    ...before.events,
    Object.freeze({
      kind: 'chaosClock' as const,
      sequence,
      clock,
      owner,
      acquisitionRole: 'chaosClock' as const,
    }),
  ]);
}

/** One room departure: clears a fresh block, else decays and removes at a non-positive fraction. */
export function advanceRoomDecay(
  catalog: Catalog,
  before: TraitHistoryState,
  owner: SemanticAddress,
  sequence: number,
): TraitHistoryState {
  const events: (RoomDecayProgressEvent | TraitRemovalEvent)[] = [];
  for (const trait of Object.values(before.equippedTraits)) {
    const disposition = catalog.traits.byKey[trait.traitKey]?.selectedDisposition;
    if (
      disposition?.kind !== 'echo' ||
      disposition.effect !== 'roomDecay' ||
      trait.roomDecay === undefined
    )
      continue;
    if (trait.acquisitionIdentity === undefined)
      throw new Error(`${trait.traitKey} is missing its room-decay acquisition identity`);
    const { fraction, blocked } = trait.roomDecay;
    const newFraction = blocked ? fraction : fraction - disposition.decay;
    events.push(
      newFraction > 0
        ? Object.freeze({
            kind: 'roomDecayProgress' as const,
            owner,
            acquisitionRole: 'roomDecay' as const,
            sequence,
            acquisitionPoint: 'roomDeparted' as const,
            traitKey: trait.traitKey,
            acquisitionIdentity: trait.acquisitionIdentity,
            oldFraction: fraction,
            newFraction,
            clearsBlock: blocked,
          })
        : Object.freeze({
            kind: 'traitRemoval' as const,
            owner,
            acquisitionRole: 'roomDecay',
            sequence,
            acquisitionPoint: 'roomDeparted',
            traitKey: trait.traitKey,
            acquisitionIdentity: trait.acquisitionIdentity,
            match: 'acquisitionIdentity' as const,
          }),
    );
  }
  return events.length === 0
    ? before
    : foldTraitHistoryEvents(catalog, [...before.events, ...events]);
}

export interface ReachedSteadyGrowthThreshold {
  readonly traitKey: string;
  readonly acquisitionIdentity: string;
  /** The authored offer that gave this Steady Growth. */
  readonly source: TraitOfferAddress;
  /** This instance's reached intervals, counted from 1. */
  readonly cycle: number;
  /** The source's authored target for this cycle. */
  readonly targetTraitKey?: string;
  readonly requiredInterval: number;
  /** Immutable pre-checkpoint frontier; candidates and settlement share it. */
  readonly before: TraitHistoryState;
  readonly eligibleTargetKeys: readonly string[];
}

export interface SteadyGrowthTargetAssessment {
  readonly legal: boolean;
  readonly targetTraitKey: string | null;
  readonly eligibleTargetKeys: readonly string[];
  readonly nextRarity?: TraitRarity;
}

/** Assesses the exact random result from one already-reached threshold frontier. */
export function assessSteadyGrowthTarget(
  catalog: Catalog,
  threshold: ReachedSteadyGrowthThreshold,
  targetTraitKey: string | null | undefined,
): SteadyGrowthTargetAssessment {
  if (threshold.eligibleTargetKeys.length === 0)
    return Object.freeze({
      legal: targetTraitKey === null || targetTraitKey === undefined,
      targetTraitKey: null,
      eligibleTargetKeys: threshold.eligibleTargetKeys,
    });
  if (targetTraitKey === null || targetTraitKey === undefined)
    return Object.freeze({
      legal: false,
      targetTraitKey: null,
      eligibleTargetKeys: threshold.eligibleTargetKeys,
    });
  if (!threshold.eligibleTargetKeys.includes(targetTraitKey))
    return Object.freeze({
      legal: false,
      targetTraitKey,
      eligibleTargetKeys: threshold.eligibleTargetKeys,
    });
  const current = threshold.before.equippedTraits[targetTraitKey];
  const next =
    current?.rarity === undefined ? undefined : nextRarity(catalog, targetTraitKey, current.rarity);
  return Object.freeze({
    legal: next !== undefined,
    targetTraitKey,
    eligibleTargetKeys: threshold.eligibleTargetKeys,
    ...(next === undefined ? {} : { nextRarity: next }),
  });
}

/** Applies the forced result without introducing a second effect scheduler. */
export function settleSteadyGrowthThreshold(
  catalog: Catalog,
  history: TraitHistoryState,
  owner: SemanticAddress,
  sequence: number,
  threshold: ReachedSteadyGrowthThreshold,
  targetTraitKey: string | null | undefined,
): { readonly history: TraitHistoryState; readonly assessment: SteadyGrowthTargetAssessment } {
  const assessment = assessSteadyGrowthTarget(catalog, threshold, targetTraitKey);
  if (
    !assessment.legal ||
    assessment.targetTraitKey === null ||
    assessment.nextRarity === undefined
  )
    return Object.freeze({ history, assessment });
  const target = history.equippedTraits[assessment.targetTraitKey];
  if (target?.rarity === undefined) return Object.freeze({ history, assessment });
  const event: TraitRarityMutationEvent = Object.freeze({
    kind: 'rarityMutation',
    owner,
    acquisitionRole: 'steadyGrowth',
    sequence,
    acquisitionPoint: 'encounterEndEffectsApplied',
    sourceTraitKey: threshold.traitKey,
    targetTraitKey: assessment.targetTraitKey,
    oldRarity: target.rarity,
    newRarity: assessment.nextRarity,
    ...(assessment.targetTraitKey === threshold.traitKey
      ? { resetSteadyGrowthProgress: true as const }
      : {}),
  });
  return Object.freeze({
    history: foldTraitHistoryEvents(catalog, [...history.events, event]),
    assessment,
  });
}

/** Applies Phial's direct Common-to-Heroic mutation at its fountain action. */
export function settleFountainRarityMutation(
  catalog: Catalog,
  history: TraitHistoryState,
  owner: SemanticAddress,
  sequence: number,
  targetTraitKey: string,
): { readonly history: TraitHistoryState; readonly legal: boolean } {
  const target = history.equippedTraits[targetTraitKey];
  const next = catalog.traitRarityOrder[3];
  if (
    target === undefined ||
    isInRunRarityBlocked(catalog, target) ||
    target.rarity !== 'Common' ||
    next !== 'Heroic'
  )
    return Object.freeze({ history, legal: false });
  const event: TraitRarityMutationEvent = Object.freeze({
    kind: 'rarityMutation',
    owner,
    acquisitionRole: 'fountainRarity',
    sequence,
    acquisitionPoint: 'fountainUsed',
    targetTraitKey,
    oldRarity: target.rarity,
    newRarity: next,
  });
  return Object.freeze({
    history: foldTraitHistoryEvents(catalog, [...history.events, event]),
    legal: true,
  });
}

/** A settled rarity effect's target, read from the history before and after it settled. */
export interface SettledRarityChange {
  readonly targetTraitKey: string;
  readonly rarityBefore: TraitRarity;
  /** Equal to `rarityBefore` when the effect settled without promoting its target. */
  readonly rarityAfter: TraitRarity;
}

/** The target's rarity across one settlement; none when it is not held with a rarity on both sides. */
export function settledRarityChange(
  before: TraitHistoryState,
  after: TraitHistoryState,
  targetTraitKey: string,
): SettledRarityChange | undefined {
  const rarityBefore = before.equippedTraits[targetTraitKey]?.rarity;
  const rarityAfter = after.equippedTraits[targetTraitKey]?.rarity;
  if (rarityBefore === undefined || rarityAfter === undefined) return undefined;
  return Object.freeze({ targetTraitKey, rarityBefore, rarityAfter });
}

/**
 * Folds the native `RoomsPerUpgrade` pass at one qualifying encounter end:
 * Steady Growth thresholds and declared max-stat growth share this clock.
 */
export function advanceRoomsPerUpgradeProgress(
  catalog: Catalog,
  before: TraitHistoryState,
  owner: SemanticAddress,
  sequence: number,
  /** The target the landing room holds for a source's interval. */
  targetOf: (
    source: import('../../../authored-project/addresses').TraitOfferAddress,
  ) => string | undefined,
): {
  readonly history: TraitHistoryState;
  readonly thresholds: readonly ReachedSteadyGrowthThreshold[];
} {
  const events: (SteadyGrowthProgressEvent | RoomsPerUpgradeGrowthProgressEvent)[] = [];
  const thresholds: ReachedSteadyGrowthThreshold[] = [];
  for (const trait of Object.values(before.equippedTraits)) {
    const growth = catalog.traits.byKey[trait.traitKey]?.roomsPerUpgradeGrowth;
    if (growth !== undefined && trait.roomsPerUpgradeGrowth !== undefined) {
      const oldProgress = trait.roomsPerUpgradeGrowth.progress;
      const granted = oldProgress + 1 >= growth.interval;
      events.push(
        Object.freeze({
          kind: 'roomsPerUpgradeGrowthProgress',
          owner,
          acquisitionRole: 'roomsPerUpgradeGrowth',
          sequence,
          acquisitionPoint: 'encounterEndEffectsApplied',
          traitKey: trait.traitKey,
          ...(trait.acquisitionIdentity === undefined
            ? {}
            : { acquisitionIdentity: trait.acquisitionIdentity }),
          oldProgress,
          newProgress: granted ? 0 : oldProgress + 1,
          requiredInterval: growth.interval,
          granted,
        }),
      );
    }
    const disposition = catalog.traits.byKey[trait.traitKey]?.selectedDisposition;
    if (
      disposition?.kind !== 'steadyGrowth' ||
      trait.acquisitionIdentity === undefined ||
      trait.rarity === undefined ||
      disposition.intervalsByRarity[trait.rarity as 'Common'] === undefined
    )
      continue;
    const requiredInterval = disposition.intervalsByRarity[trait.rarity as 'Common'];
    const oldProgress = trait.steadyGrowthProgress ?? 0;
    const reached = oldProgress + 1 >= requiredInterval;
    events.push(
      Object.freeze({
        kind: 'steadyGrowthProgress',
        owner,
        acquisitionRole: 'steadyGrowth',
        sequence,
        acquisitionPoint: 'encounterEndEffectsApplied',
        traitKey: trait.traitKey,
        acquisitionIdentity: trait.acquisitionIdentity,
        oldProgress,
        newProgress: reached ? 0 : oldProgress + 1,
        requiredInterval,
      }),
    );
    if (!reached) continue;
    const candidates = Object.values(before.equippedTraits).filter((candidate) => {
      const declaration = catalog.traits.byKey[candidate.traitKey];
      return (
        declaration?.usesBoonRarity === true &&
        candidate.rarity !== undefined &&
        !isInRunRarityBlocked(catalog, candidate) &&
        nextRarity(catalog, candidate.traitKey, candidate.rarity) !== undefined &&
        hasEffectiveInRunUpgrade(catalog, candidate.traitKey, candidate)
      );
    });
    const eligibleTargetKeys = candidates
      .filter((candidate) => candidates.length === 1 || candidate.traitKey !== trait.traitKey)
      .map((candidate) => candidate.traitKey);
    const source = trait.steadyGrowthSource;
    if (source === undefined)
      throw new Error(`${trait.traitKey} reached an interval without its authored source offer`);
    const cycle = (trait.steadyGrowthCycles ?? 0) + 1;
    const targetTraitKey = targetOf(source.trait);
    thresholds.push(
      Object.freeze({
        traitKey: trait.traitKey,
        acquisitionIdentity: trait.acquisitionIdentity,
        source: source.trait,
        cycle,
        ...(targetTraitKey === undefined ? {} : { targetTraitKey }),
        requiredInterval,
        before,
        eligibleTargetKeys: Object.freeze(eligibleTargetKeys),
      }),
    );
  }
  return Object.freeze({
    history:
      events.length === 0 ? before : foldTraitHistoryEvents(catalog, [...before.events, ...events]),
    thresholds: Object.freeze(thresholds),
  });
}

export interface ReachedPickupProducerMaturity {
  readonly traitKey: string;
  readonly acquisitionIdentity: string;
  readonly producerLifecycleKey: string;
  readonly pickups: readonly TraitPickupDeclaration[];
}

/** Advances every declaration-clocked pickup producer at one qualifying end-effects checkpoint. */
export function advancePickupProducerProgress(
  catalog: Catalog,
  before: TraitHistoryState,
  owner: SemanticAddress,
  sequence: number,
  deferMaturity = false,
): {
  readonly history: TraitHistoryState;
  readonly maturities: readonly ReachedPickupProducerMaturity[];
} {
  const events: PickupProducerProgressEvent[] = [];
  const maturities: ReachedPickupProducerMaturity[] = [];
  for (const trait of Object.values(before.equippedTraits)) {
    const disposition = catalog.traits.byKey[trait.traitKey]?.selectedDisposition;
    if (
      disposition?.kind !== 'producePickups' ||
      disposition.clock?.kind !== 'qualifyingEncounterEndEffects' ||
      trait.acquisitionIdentity === undefined
    )
      continue;
    const requiredInterval = trait.pickupProducerInterval;
    if (requiredInterval === undefined)
      throw new Error(`${trait.traitKey} is missing its acquired pickup-producer interval`);
    const oldProgress = trait.pickupProducerProgress ?? 0;
    const reachedThreshold = oldProgress + 1 >= requiredInterval;
    const matured = reachedThreshold && !deferMaturity;
    events.push(
      Object.freeze({
        kind: 'pickupProducerProgress',
        owner,
        acquisitionRole: 'pickupProducer',
        sequence,
        acquisitionPoint: 'encounterEndEffectsApplied',
        traitKey: trait.traitKey,
        acquisitionIdentity: trait.acquisitionIdentity,
        oldProgress,
        newProgress: matured ? 0 : reachedThreshold ? requiredInterval - 1 : oldProgress + 1,
        requiredInterval,
        matured,
      }),
    );
    if (matured)
      maturities.push(
        Object.freeze({
          traitKey: trait.traitKey,
          acquisitionIdentity: trait.acquisitionIdentity,
          producerLifecycleKey: disposition.producerLifecycleKey,
          pickups: disposition.pickups,
        }),
      );
  }
  return Object.freeze({
    history:
      events.length === 0 ? before : foldTraitHistoryEvents(catalog, [...before.events, ...events]),
    maturities: Object.freeze(maturities),
  });
}
