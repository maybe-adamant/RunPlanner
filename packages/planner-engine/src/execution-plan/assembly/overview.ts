import { unlockExitPhaseKey } from '../../authored-project/locked-exits';
import { CHALLENGE_SWITCH_PHASE_KEY } from '../../authored-project/acquisition/challenge-switch';
import {
  INITIAL_ROLL_KEY,
  PURGING_POOL_SLOT_KEYS,
  STYGIAN_WELL_SLOT_KEYS,
  purgingPoolRerollPins,
  stygianWellGenerationItemKey,
  stygianWellGenerationKey,
  stygianWellGenerationTwistResultKey,
  stygianWellPurchasedGenerationKeys,
  type FeatureRerollAction,
} from '../../authored-project/feature-rolls';
import { wellOccurrenceView } from '../../simulation/rewards/biome/encounter-acquisition/well-purchase';
import type { ExecutionWellOffer } from '../model';
import {
  createBiomeAddress,
  createEncounterPhaseAddress,
  createTravelDealRefillRealizationAddress,
  semanticAddressKey,
  type RoomAnchorObjectKind,
} from '../../authored-project/addresses';
import {
  hermesShrineDeliveryEntryKey,
  hermesShrinePurchaseAction,
  hermesShrineRushAction,
} from '../../authored-project/hermes-shrine-delivery';
import type { ForcedRewardType } from '../../authored-project/clockwork-doors';
import type { AuthoredKeepsakeEquipResults } from '../../authored-project/model';
import type { Catalog } from '../../catalog-schema';
import { chaosGateSpawnPoint } from '../../authored-project/chaos-gate-position';
import { fieldsSpatialPositions } from '../../simulation/fields/spatial';
import { performedRoomActions } from '../../simulation/room-actions';
import {
  roomObjectAnchorPositions,
  type RoomObjectAnchorPosition,
} from '../../simulation/room-layout/object-anchor-positions';
import { resolvedEncounterPhaseForDefinition } from '../../simulation/encounters/resolve';
import type { PublishedBiomeEvaluation } from '../../simulation/evaluation/evaluation-products';
import {
  forGeneration,
  type CanonicalAuthoredRoom,
  type CanonicalBatch,
} from '../../simulation/materialization';
import type { RewardEvent } from '../../simulation/rewards/model';
import type { ResolvedRewardOffer } from '../../reward-kernel';
import { ExecutionCompilerError as CompilerError } from '../assembler-errors';
import { agreement, completeFrontier, executionRoomOwnerKey } from './support';
import type {
  ExecutionRoomLayout,
  ExecutionFieldsLayout,
  ExecutionInfernalContract,
  ExecutionPhantomExit,
  ExecutionKeepsakeEquipResults,
  ExecutionAdditionalExit,
  ExecutionOverview,
  ExecutionReward,
  ExecutionTimelineTransaction,
  ExecutionTravelDealRefill,
} from '../model';
import type { HermesShrineGenerationKey, HermesShrineSlotKey } from '../../authored-project/model';

export function executionKeepsakeEquipResults(
  results: AuthoredKeepsakeEquipResults | undefined,
): ExecutionKeepsakeEquipResults | undefined {
  if (results === undefined) return undefined;
  return Object.freeze({
    ...(results.jeweledPom === undefined
      ? {}
      : {
          jeweledPom: Object.freeze({
            ...results.jeweledPom,
          }),
        }),
    ...(results.experimentalHammer === undefined
      ? {}
      : { experimentalHammer: Object.freeze({ ...results.experimentalHammer }) }),
    ...(results.transcendentEmbryo === undefined
      ? {}
      : { transcendentEmbryo: Object.freeze({ ...results.transcendentEmbryo }) }),
  });
}

/**
 * The plan's producer label for a forced reward, which runs no producer.
 * `ClockworkGoalRoom` is a published protocol label, not a catalog profile.
 */
function forcedRewardWireProducer(rewardType: ForcedRewardType): string {
  switch (rewardType) {
    case 'ClockworkGoal':
      return 'ClockworkGoalRoom';
  }
}

/**
 * A room's incoming reward: as its door first offers it (`generated`), or as
 * it is entered after the door's rerolls (`acquired`).
 */
export function executionReward(
  room: CanonicalAuthoredRoom,
  view: 'generated' | 'acquired' = 'acquired',
): ExecutionReward | undefined {
  if (room.forcedRewardType !== undefined) {
    return Object.freeze({
      rewardType: room.forcedRewardType,
      producerLifecycleKey: forcedRewardWireProducer(room.forcedRewardType),
    });
  }
  const incoming =
    view === 'generated' && room.incomingReward !== undefined
      ? forGeneration(room.incomingReward)
      : room.incomingReward;
  if (incoming === undefined) return undefined;
  return executionRewardFromOffer(
    incoming.offer,
    incoming.producerLifecycleKey,
    incoming.resolvedStoreKey,
    incoming.acquisitionEnabled,
    incoming.takenPairGod,
  );
}

export function executionRewardFromOffer(
  offer: ResolvedRewardOffer,
  producerLifecycleKey: string,
  resolvedStoreKey?: string,
  acquisitionEnabled?: boolean,
  /** The god a Trial's room takes, published first. */
  takenGod?: string,
): ExecutionReward {
  const payload = offer.payload;
  return Object.freeze({
    rewardType: offer.rewardType,
    producerLifecycleKey,
    ...(resolvedStoreKey === undefined ? {} : { resolvedStoreKey }),
    ...(acquisitionEnabled === undefined || acquisitionEnabled
      ? {}
      : { acquisitionEnabled: false }),
    ...(payload?.kind === 'BoonSource' ? { source: payload.source } : {}),
    ...(payload?.kind === 'DevotionPair' ? pairWire(payload, takenGod) : {}),
  });
}

/**
 * A Trial's pair on the wire: the god its room takes, else the pair's first,
 * and the other god.
 */
function pairWire(
  payload: Extract<NonNullable<ResolvedRewardOffer['payload']>, { readonly kind: 'DevotionPair' }>,
  takenGod?: string,
): { readonly source: string; readonly spurnedSource: string } {
  const [first, second] = payload.gods;
  return takenGod === second
    ? { source: second, spurnedSource: first }
    : { source: first, spurnedSource: second };
}

/** One emitted native World Shop item: its compact position is its index in the list. */
export interface ExecutionShopInventoryRow {
  readonly offer: NonNullable<CanonicalAuthoredRoom['entryState']>['offers'][number];
  readonly profileSlotIndex: number;
  readonly optionKey: string;
}

/**
 * The emitted inventory in native order. Validly empty declared slots emit no
 * item, so later items shift to compact `StoreOptions` positions.
 */
export function shopInventoryRows(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): readonly ExecutionShopInventoryRow[] {
  const entry = room.entryState;
  if (entry === undefined)
    throw new CompilerError('executionCoverageMissing', `${room.gameName} lacks Shop inventory`);
  const owner = executionRoomOwnerKey(room);
  const row = completeFrontier(biome).events.filter(
    (event): event is Extract<RewardEvent, { readonly kind: 'shopInventorySupported' }> =>
      event.kind === 'shopInventorySupported' && semanticAddressKey(event.origin) === owner,
  );
  if (row.length !== 1)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks Shop inventory evidence`,
    );
  const witness = row[0]!;
  const offersByKey = new Map(entry.offers.map((offer) => [offer.offerKey, offer] as const));
  if (
    witness.slotKeys.length !== witness.optionKeys.length ||
    entry.offers.some((offer) => !witness.slotKeys.includes(offer.offerKey))
  )
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} Shop inventory evidence omits a declared slot`,
    );
  return Object.freeze(
    witness.slotKeys.flatMap((slotKey, profileSlotIndex) => {
      const optionKey = witness.optionKeys[profileSlotIndex];
      const offer = offersByKey.get(slotKey);
      if ((optionKey === null) !== (offer === undefined) || optionKey === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName} Shop slot ${slotKey} disagrees with its inventory evidence`,
        );
      return offer === undefined || optionKey === null
        ? []
        : [Object.freeze({ offer, profileSlotIndex, optionKey })];
    }),
  );
}

export function travelDealRefill(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
):
  | {
      readonly owner: string;
      readonly refill: Extract<ExecutionTravelDealRefill, { readonly carrier: 'worldShop' }>;
    }
  | undefined {
  const rows = biome.rewards.derivedAcquisitionEntries.filter(
    (candidate) =>
      candidate.kind === 'travelDealRefill' &&
      semanticAddressKey(candidate.address.site.owner) === semanticAddressKey(room.origin),
  );
  if (rows.length === 0) return undefined;
  const row = rows[0]!;
  const entry = room.entryState?.kind === 'shop' ? room.entryState.travelDealRefill : undefined;
  if (entry === undefined || entry === null)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks Travel Deal result`,
    );
  agreement(
    rows.map((candidate) =>
      Object.freeze({
        address: semanticAddressKey(candidate.address),
        sourceOfferKey: candidate.sourceOfferKey,
        slotIndex: candidate.slotIndex,
      }),
    ),
    `${room.gameName} Travel Deal refill`,
  );
  // The refill replaces the source item at its compact native position.
  const nativeIndex = shopInventoryRows(room, biome).findIndex(
    (candidate) =>
      candidate.profileSlotIndex === row.slotIndex &&
      candidate.offer.offerKey === row.sourceOfferKey,
  );
  if (row.sourceOfferKey === undefined || row.slotIndex === undefined || nativeIndex < 0)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks Travel Deal source`,
    );
  const sourceAction = room.roomActionRoster.rows.find(
    (candidate) =>
      !candidate.stale &&
      candidate.rank !== null &&
      candidate.reference.kind === 'interactShopOffer' &&
      candidate.reference.offerKey === row.sourceOfferKey,
  );
  if (sourceAction === undefined)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks Travel Deal source action ${row.sourceOfferKey}`,
    );
  const groups = completeFrontier(biome)
    .events.filter(
      (event): event is Extract<RewardEvent, { readonly kind: 'shopInventorySupported' }> =>
        event.kind === 'shopInventorySupported' &&
        semanticAddressKey(event.origin) === semanticAddressKey(room.origin),
    )
    .map((event) => event.slotGroupIndexes[row.slotIndex!]);
  const groupIndex = groups[0];
  if (groups.length !== 1 || groupIndex === undefined)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks Travel Deal native group`,
    );
  const optionKey = entry.optionKey;
  if (optionKey === null)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks Travel Deal option`,
    );
  return Object.freeze({
    owner: semanticAddressKey(
      createTravelDealRefillRealizationAddress(
        createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
        room.occurrenceId,
      ),
    ),
    refill: Object.freeze({
      carrier: 'worldShop' as const,
      source: Object.freeze({
        owner: semanticAddressKey(sourceAction.owner),
        offerKey: row.sourceOfferKey,
      }),
      replacement: Object.freeze({
        slotIndex: nativeIndex,
        groupIndex,
        optionKey,
        reward: executionRewardFromOffer(entry.offer, 'Shop'),
      }),
    }),
  });
}

function executionAdditionalExits(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  batch: CanonicalBatch | undefined,
): ExecutionOverview['additional'] | undefined {
  if (batch === undefined || batch.additional.length === 0) return undefined;
  const declaration = catalog.rooms.byKey[room.gameName];
  return Object.freeze(
    batch.additional.map((exit): ExecutionAdditionalExit => {
      const base = {
        owner: semanticAddressKey(exit.origin),
        room: Object.freeze({
          id: exit.room.occurrenceId,
          biomeKey: exit.room.origin.biomeKey,
          gameName: exit.room.gameName,
        }),
        ...(exit.chaosOrigin === undefined
          ? {}
          : {
              ixionOrigin: Object.freeze({
                sourceBiomeKey: exit.chaosOrigin.sourceBiomeKey,
                sourceOccurrenceId: exit.chaosOrigin.sourceOccurrenceId,
                generationKey: exit.chaosOrigin.generationKey,
              }),
            }),
      };
      if (exit.key === 'zagreusContract')
        return Object.freeze({ kind: 'zagreusContract' as const, ...base });
      // A Chaos gate spawns at its stored point, else its draw.
      const spawnPointIndex =
        declaration === undefined
          ? exit.spawnPointIndex
          : chaosGateSpawnPoint(declaration, semanticAddressKey(exit.origin), exit.spawnPointIndex);
      if (spawnPointIndex === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName} publishes a Chaos gate without a spawn point`,
        );
      return Object.freeze({ kind: 'chaos' as const, spawnPointIndex, ...base });
    }),
  );
}

/** The destination-navigation input copied from this occurrence's canonical additional exits. */
export function zagreusContractPresent(batch: CanonicalBatch | undefined): boolean {
  return batch?.additional.some((exit) => exit.key === 'zagreusContract') ?? false;
}

function executionShop(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
  transactions: readonly ExecutionTimelineTransaction[],
): ExecutionOverview['shop'] | undefined {
  if (room.entryState === undefined) return undefined;
  const inventory = shopInventoryRows(room, biome);
  const transactionByOwner = new Map(
    transactions.map((transaction) => [transaction.owner, transaction]),
  );
  const transactionOwnerByOffer = new Map(
    room.roomLifecycleTimeline.entries.flatMap((entry) =>
      entry.kind === 'action' && entry.action.reference.kind === 'interactShopOffer'
        ? [[entry.action.reference.offerKey, semanticAddressKey(entry.action.owner)] as const]
        : [],
    ),
  );
  const offers = Object.freeze(
    inventory.map(({ offer, profileSlotIndex, optionKey }) =>
      (() => {
        const actionOwner = transactionOwnerByOffer.get(offer.offerKey);
        const transaction =
          actionOwner === undefined ? undefined : transactionByOwner.get(actionOwner);
        return Object.freeze({
          offerKey: offer.offerKey,
          profileSlotIndex,
          ...(transaction === undefined ? {} : { transactionOwner: transaction.owner }),
          optionKey,
          rewardType: offer.offer.rewardType,
          ...(offer.offer.payload?.kind === 'BoonSource'
            ? { source: offer.offer.payload.source }
            : {}),
          ...(offer.offer.payload?.kind === 'DevotionPair' ? pairWire(offer.offer.payload) : {}),
        });
      })(),
    ),
  );
  return Object.freeze({
    profileKey: room.entryState.profileKey,
    offers,
  });
}

/** The entered Preboss's pedestal item, published only where the walk spawned it. */
function executionInfernalContractPedestal(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
  transactions: readonly ExecutionTimelineTransaction[],
): ExecutionInfernalContract | undefined {
  const pedestal = room.infernalContractPedestal;
  if (pedestal === undefined || pedestal === null) return undefined;
  const ownerKey = semanticAddressKey(pedestal.offerOrigin);
  if (
    !completeFrontier(biome).events.some(
      (event) => event.kind === 'rewardOffered' && semanticAddressKey(event.origin) === ownerKey,
    )
  )
    return undefined;
  const actionOwner = room.roomLifecycleTimeline.entries.find(
    (entry) =>
      entry.kind === 'action' && entry.action.reference.kind === 'interactInfernalContractPedestal',
  );
  const transaction =
    actionOwner?.kind !== 'action'
      ? undefined
      : transactions.find(
          (candidate) => candidate.owner === semanticAddressKey(actionOwner.action.owner),
        );
  return Object.freeze({
    sourceOwner: transaction?.kind === 'acquisition' ? transaction.sourceOwner : ownerKey,
    rewardType: pedestal.offer.rewardType,
  });
}

function executionRewardWheels(
  room: CanonicalAuthoredRoom,
): ExecutionOverview['rewardWheels'] | undefined {
  // Wheels are spun only in an entered room; an unselected door target publishes none.
  if (room.rewardWheels === undefined || !room.entered) return undefined;
  const biome = createBiomeAddress(room.origin.routeKey, room.origin.biomeKey);
  return Object.freeze(
    room.rewardWheels.map((wheel) => {
      if (wheel.unresolvedOffers.length > 0 || wheel.offers.length === 0)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName}.${wheel.wheelKey} lacks a complete active offer cohort`,
        );
      const phase = room.encounterPhases.find(
        (candidate) => candidate.slotKey === wheel.encounterPhaseKey,
      );
      if (phase === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName}.${wheel.wheelKey} lacks its encounter phase`,
        );
      const picked = wheel.offers.find((offer) => offer.picked);
      if (picked === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName}.${wheel.wheelKey} lacks its picked offer`,
        );
      const phaseOwner = semanticAddressKey(
        createEncounterPhaseAddress(
          biome,
          { kind: 'occurrence', occurrenceId: room.occurrenceId },
          phase.slotKey,
        ),
      );
      return Object.freeze({
        wheelKey: wheel.wheelKey,
        phaseKey: phase.slotKey,
        phaseOwner,
        offerCount: wheel.offers.length,
        storeKey: wheel.storeKey,
        offers: Object.freeze(
          wheel.offers.map((offer) =>
            Object.freeze({
              offerKey: offer.offerKey,
              // The wheel spawns its first draws; rerolls are published separately.
              reward: executionRewardFromOffer(
                forGeneration(offer).offer,
                wheel.producerLifecycleKey,
                wheel.storeKey,
              ),
            }),
          ),
        ),
        pickedOfferKey: picked.offerKey,
      });
    }),
  );
}

/**
 * Project the exact Shrine Travel Deal replacement into the shared timeline
 * product. Initial Shrine offers stay in the room Overview; only the dynamic
 * replacement crosses the Timeline boundary.
 */
export function hermesShrineTravelDealRefill(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
):
  | {
      readonly owner: string;
      readonly refill: Extract<ExecutionTravelDealRefill, { readonly carrier: 'hermesShrine' }>;
    }
  | undefined {
  const shrine = room.hermesShrine;
  if (shrine === undefined) return undefined;
  const owner = executionRoomOwnerKey(room);
  const assessment = biome.rewards.hermesShrineAssessments.find(
    (candidate) => semanticAddressKey(candidate.origin) === owner,
  )?.assessment;
  if (assessment === undefined)
    throw new CompilerError('executionCoverageMissing', `${room.gameName} lacks Shrine assessment`);
  const refill = assessment.travelDealRefill;
  if (refill === undefined) return undefined;
  const travelDeal = shrine.travelDealRefill;
  const refillOffer = travelDeal?.offer;
  if (travelDeal === undefined || refillOffer === undefined || refillOffer === null)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks Shrine Travel Deal result`,
    );
  const optionKey = refill.candidateOptionKeysByRewardType[refillOffer.rewardType];
  if (optionKey === undefined)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks native SurfaceShop option ${refillOffer.rewardType}`,
    );
  const refillEvidence = { sourceGenerationKey: refill.sourceGenerationKey, optionKey };
  const sourceGenerationKey = refillEvidence.sourceGenerationKey as Exclude<
    HermesShrineGenerationKey,
    'travelDealRefill'
  >;
  const slotIndex = (
    {
      'initial:first': 1,
      'initial:secondLeft': 2,
      'initial:secondRight': 3,
    } as const
  )[sourceGenerationKey];
  return Object.freeze({
    owner: semanticAddressKey(
      createTravelDealRefillRealizationAddress(
        createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
        room.occurrenceId,
      ),
    ),
    refill: Object.freeze({
      carrier: 'hermesShrine' as const,
      source: Object.freeze({ generationKey: sourceGenerationKey, slotIndex }),
      replacement: Object.freeze({
        generationKey: 'travelDealRefill' as const,
        slotIndex,
        optionKey: refillEvidence.optionKey,
        rewardType: refillOffer.rewardType,
        roomDelay: refillOffer.delay,
        ...shrinePurchase(room, 'travelDealRefill'),
      }),
    }),
  });
}

/** A purchase and its rush are the generation's timeline purchase action. */
function shrinePurchase(
  room: CanonicalAuthoredRoom,
  generationKey: HermesShrineGenerationKey,
): {
  readonly deliverySourceKey?: string;
  readonly purchase?: { readonly rushed: boolean };
} {
  const order = room.roomActionRoster.rows.map((row) => row.reference);
  return hermesShrinePurchaseAction(order, generationKey) === undefined
    ? {}
    : {
        deliverySourceKey: hermesShrineDeliveryEntryKey(room.origin, generationKey),
        purchase: Object.freeze({
          rushed:
            hermesShrineRushAction(performedRoomActions(room.roomActionRoster), generationKey) !==
            undefined,
        }),
      };
}

function executionHermesShrine(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): Unanchored<'hermesShrine'> | undefined {
  const shrine = room.hermesShrine;
  if (shrine === undefined) return undefined;
  const owner = executionRoomOwnerKey(room);
  const assessment = biome.rewards.hermesShrineAssessments.find(
    (candidate) => semanticAddressKey(candidate.origin) === owner,
  )?.assessment;
  if (assessment === undefined)
    throw new CompilerError('executionCoverageMissing', `${room.gameName} lacks Shrine assessment`);
  const slotRows = [
    ['first', 1],
    ['secondLeft', 2],
    ['secondRight', 3],
  ] as const satisfies readonly [HermesShrineSlotKey, 1 | 2 | 3][];
  const optionKeys = slotRows.map(([slotKey]) => {
    const optionKey = assessment.inventory?.optionKeysBySlot[slotKey];
    if (optionKey === undefined)
      throw new CompilerError(
        'executionCoverageMissing',
        `${room.gameName} lacks Shrine option ${slotKey}`,
      );
    return optionKey;
  });
  const offers = Object.freeze(
    slotRows.map(([slotKey, slotIndex], index) => {
      const offer = shrine.offerBySlot[slotKey];
      if (offer === null)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName} lacks Shrine offer ${slotKey}`,
        );
      const generationKey = `initial:${slotKey}` as Exclude<
        HermesShrineGenerationKey,
        'travelDealRefill'
      >;
      return Object.freeze({
        generationKey,
        optionKey: optionKeys[index]!,
        rewardType: offer.rewardType,
        slotIndex,
        roomDelay: offer.delay,
        ...shrinePurchase(room, generationKey),
      });
    }),
  );
  return Object.freeze({ offers });
}

/**
 * One Well roll's offers: every slot it stocks once the walk assessed the roll.
 * An unassessed roll, never reached, publishes only its stored slots.
 */
function executionWellOffers(
  room: CanonicalAuthoredRoom,
  rollKey: string,
  offeredSlotKeys: readonly (typeof STYGIAN_WELL_SLOT_KEYS)[number][] | undefined,
): readonly ExecutionWellOffer[] {
  const view = wellOccurrenceView(room);
  const purchased = stygianWellPurchasedGenerationKeys(performedRoomActions(room.roomActionRoster));
  return Object.freeze(
    STYGIAN_WELL_SLOT_KEYS.flatMap((slotKey) => {
      // A slot bought earlier in the room is not restocked by a reroll.
      if (offeredSlotKeys !== undefined && !offeredSlotKeys.includes(slotKey)) return [];
      const generationKey = stygianWellGenerationKey(rollKey, slotKey);
      const offerKey = stygianWellGenerationItemKey(view, generationKey);
      if ((offerKey === null || offerKey === undefined) && offeredSlotKeys === undefined) return [];
      if (offerKey === null || offerKey === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName} lacks Well offer ${generationKey}`,
        );
      if (!purchased.includes(generationKey) || offerKey !== 'RandomStoreItem')
        return [Object.freeze({ generationKey, offerKey })];
      const twistResultKey = stygianWellGenerationTwistResultKey(view, generationKey);
      if (twistResultKey === undefined || twistResultKey === null)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName} lacks Fateful Twist result for ${generationKey}`,
        );
      return [Object.freeze({ generationKey, offerKey, twistResultKey })];
    }),
  );
}

/** The room's Well or Pool rerolls in action order. */
function rankedFeatureRerolls(room: CanonicalAuthoredRoom, kind: FeatureRerollAction['kind']) {
  return room.roomActionRoster.rows
    .filter((row) => !row.stale && row.rank !== null && row.reference.kind === kind)
    .sort((left, right) => left.rank! - right.rank!)
    .map((row) => row.reference as FeatureRerollAction);
}

function executionStygianWell(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): Unanchored<'stygianWell'> | undefined {
  if (room.stygianWell === undefined) return undefined;
  const owner = executionRoomOwnerKey(room);
  const assessed = biome.rewards.stygianWellAssessments.find(
    (candidate) => semanticAddressKey(candidate.origin) === owner,
  );
  const rerolls = rankedFeatureRerolls(room, 'rerollStygianWell').map((reroll) => {
    const roll = assessed?.actions.flatMap((action) =>
      'roll' in action && action.roll.rollKey === reroll.rerollId ? [action.roll] : [],
    )[0];
    // The game blanks a slot bought before the reroll instead of restocking it.
    const boughtSlots =
      roll === undefined
        ? []
        : STYGIAN_WELL_SLOT_KEYS.filter((slotKey) => !roll.offeredSlotKeys.includes(slotKey));
    return Object.freeze({
      rollKey: reroll.rerollId,
      offers: executionWellOffers(room, reroll.rerollId, roll?.offeredSlotKeys),
      ...(boughtSlots.length === 0 ? {} : { boughtSlots: Object.freeze(boughtSlots) }),
    });
  });
  return Object.freeze({
    offers: executionWellOffers(
      room,
      INITIAL_ROLL_KEY,
      assessed === undefined ? undefined : STYGIAN_WELL_SLOT_KEYS,
    ),
    ...(rerolls.length === 0 ? {} : { rerolls: Object.freeze(rerolls) }),
  });
}

/**
 * One Pool list: every slot it shows once the walk assessed the list. An
 * unassessed list, never reached or on a route without the Pool, publishes
 * only its stored slots.
 */
function executionPoolTraits(
  room: CanonicalAuthoredRoom,
  traitKeyBySlot: Readonly<Partial<Record<(typeof PURGING_POOL_SLOT_KEYS)[number], string | null>>>,
  offeredSlotKeys: readonly (typeof PURGING_POOL_SLOT_KEYS)[number][] | undefined,
) {
  return Object.freeze(
    PURGING_POOL_SLOT_KEYS.flatMap((slotKey) => {
      // The list shows as many slots as there are eligible traits, up to three.
      if (offeredSlotKeys !== undefined && !offeredSlotKeys.includes(slotKey)) return [];
      const traitKey = traitKeyBySlot[slotKey];
      if ((traitKey === undefined || traitKey === null) && offeredSlotKeys === undefined) return [];
      if (traitKey === undefined || traitKey === null)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName} lacks Pool trait ${slotKey}`,
        );
      return [Object.freeze({ slotKey, traitKey })];
    }),
  );
}

function executionPurgingPool(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): Unanchored<'purgingPool'> | undefined {
  const pool = room.purgingPool;
  if (pool === undefined) return undefined;
  const owner = executionRoomOwnerKey(room);
  const assessed = biome.rewards.purgingPoolAssessments.find(
    (candidate) => semanticAddressKey(candidate.origin) === owner,
  );
  const rerolls = rankedFeatureRerolls(room, 'rerollPurgingPool').map((reroll) =>
    Object.freeze({
      rollKey: reroll.rerollId,
      traits: executionPoolTraits(
        room,
        purgingPoolRerollPins(pool, reroll.rerollId),
        assessed?.rolls?.[reroll.rerollId]?.offeredSlotKeys,
      ),
    }),
  );
  const refresh = pool.refreshTraitKeyBySlot;
  return Object.freeze({
    traits: executionPoolTraits(room, pool.traitKeyBySlot, assessed?.assessment.offeredSlotKeys),
    ...(refresh === undefined
      ? {}
      : {
          refreshTraits: executionPoolTraits(room, refresh, assessed?.refresh?.offeredSlotKeys),
        }),
    ...(rerolls.length === 0 ? {} : { rerolls: Object.freeze(rerolls) }),
  });
}

function executionFieldsLayout(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  recordedEncounterKeys: ReadonlyMap<string, string>,
): ExecutionFieldsLayout | undefined {
  if (!room.entered || room.encounterEnvelopeKey !== 'FieldsEncounter') return undefined;
  if (room.fieldsSpatial === undefined)
    throw new CompilerError('executionCoverageMissing', `${room.gameName} lacks Fields layout`);
  // Each active slot stands on its stored point, else its draw.
  const positions = fieldsSpatialPositions(catalog, room);
  const pointOf = (kind: 'cage' | 'optional' | 'nemesis', slotKey?: string) => {
    const pointId = positions.find(
      (position) =>
        position.target.kind === kind &&
        (position.target.kind === 'nemesis' || position.target.slotKey === slotKey),
    )?.pointId;
    if (pointId === undefined)
      throw new CompilerError(
        'executionCoverageMissing',
        `${room.gameName} lacks Fields ${kind} point${slotKey === undefined ? '' : ` ${slotKey}`}`,
      );
    return pointId;
  };
  const cagePoints = room.encounterPhases.flatMap((phase) => {
    const attachment = phase.rewardAttachment;
    if (attachment?.kind !== 'localReward' || attachment.groupKey !== 'cages') return [];
    return [
      Object.freeze({ slotKey: attachment.slotKey, pointId: pointOf('cage', attachment.slotKey) }),
    ];
  });
  const optionalRewards = (room.fieldsOptionalRewards ?? []).map((optional) => {
    return Object.freeze({
      slotKey: optional.slotKey,
      pointId: pointOf('optional', optional.slotKey),
      reward: executionRewardFromOffer(
        optional.offer,
        optional.producerLifecycleKey,
        optional.resolvedStoreKey,
      ),
    });
  });
  const nemesisPointId = [...recordedEncounterKeys.values()].includes('NemesisRandomEvent')
    ? pointOf('nemesis')
    : undefined;
  return Object.freeze({
    cagePoints: Object.freeze(cagePoints),
    optionalRewards: Object.freeze(optionalRewards),
    ...(nemesisPointId === undefined ? {} : { nemesisPointId }),
  });
}

/**
 * The entered room's flip and its entry, unless the room has no entry points:
 * fixed by the room, authored or drawn where the game rolls or chooses, or
 * derived from the arrival door, which `derived` names so the runtime checks
 * rather than steers it.
 */
function executionRoomLayout(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): ExecutionRoomLayout | undefined {
  if (!room.entered) return undefined;
  const ownerKey = semanticAddressKey(room.origin);
  const settlement = biome.rewards.roomLayouts.find(
    (candidate) => semanticAddressKey(candidate.owner) === ownerKey,
  );
  if (settlement === undefined)
    throw new CompilerError('executionCoverageMissing', `${room.gameName} lacks its layout`);
  const entry = settlement.entry.kind === 'unknown' ? undefined : settlement.entry.point;
  const derived = [
    ...(settlement.flip.kind === 'derived' ? (['flipped'] as const) : []),
    ...(settlement.entry.kind === 'derived' ? (['entry'] as const) : []),
  ];
  return Object.freeze({
    flipped: settlement.flip.value,
    ...(entry === undefined
      ? {}
      : {
          entry: Object.freeze({ startPointId: entry.startPointId, endPointId: entry.endPointId }),
        }),
    ...(derived.length === 0 ? {} : { derived: Object.freeze(derived) }),
  });
}

/** An anchor object's publication before `anchored` adds the anchor it stands on. */
type Unanchored<Kind extends RoomAnchorObjectKind> = Omit<
  NonNullable<ExecutionOverview[Kind]>,
  'anchorId'
>;

/**
 * An object's publication with the anchor it stands on: stored, drawn or the
 * Well's pin, or `none` for a Shrine no anchor is left for. Only an
 * over-capacity room leaves a published object no anchor, which a finding
 * blocks.
 */
function anchored<Kind extends RoomAnchorObjectKind, T extends object>(
  room: CanonicalAuthoredRoom,
  object: Kind,
  published: T | undefined,
  anchors: ReadonlyMap<RoomAnchorObjectKind, RoomObjectAnchorPosition>,
): (T & Pick<NonNullable<ExecutionOverview[Kind]>, 'anchorId'>) | undefined {
  if (published === undefined) return undefined;
  const anchorId = anchors.get(object)?.anchorId;
  if (anchorId === undefined || (anchorId === 'none' && object !== 'hermesShrine'))
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} publishes its ${object} without an anchor`,
    );
  return Object.freeze({ ...published, anchorId }) as T &
    Pick<NonNullable<ExecutionOverview[Kind]>, 'anchorId'>;
}

type ResolvedEncounterCustomization = NonNullable<
  import('../../simulation/encounters/model').ResolvedEncounterPhase['customization']
>;

function executionEncounterCustomization(
  customization: ResolvedEncounterCustomization | undefined,
  room: CanonicalAuthoredRoom,
  slotKey: string,
  generated: import('../../simulation/encounters/model').ResolvedEncounterPhase['generatedCustomization'],
): ExecutionOverview['encounterPhases'][number]['customization'] | undefined {
  if (customization === undefined) return undefined;
  const published: NonNullable<
    ExecutionOverview['encounterPhases'][number]['customization']
  >[number][] = [];
  for (const decision of customization) {
    const value = decision.value;
    if (decision.selection.kind === 'generated') {
      const generatedSelection = decision.selection;
      const operands = generated?.decisionKey === decision.key ? generated.operands : undefined;
      if (operands === undefined) continue;
      const choice = (key: string) => {
        const found = [...generatedSelection.choices, ...generatedSelection.fixedEnemies].find(
          (entry) => entry.key === key,
        );
        if (found === undefined)
          throw new CompilerError(
            'executionCoverageMissing',
            `${room.gameName}.${slotKey} lost generated enemy ${key}`,
          );
        return Object.freeze({ choiceKey: found.key, nativeId: found.nativeId });
      };
      published.push(
        Object.freeze({
          decisionKey: decision.key,
          kind: 'generated',
          ...(operands.baseRoll === undefined ? {} : { baseRoll: operands.baseRoll }),
          expectedBudget: operands.expectedBudget,
          waveCount: operands.waveCount,
          ...(operands.highlightKey === undefined
            ? {}
            : { highlight: choice(operands.highlightKey) }),
          ...(operands.fangs === undefined
            ? {}
            : {
                fangs: Object.freeze({
                  type: choice(operands.fangs.typeKey),
                  perks: Object.freeze(operands.fangs.perkKeys),
                }),
              }),
          menace: Object.freeze(
            operands.menace.map((wave) =>
              Object.freeze({
                waveIndex: wave.waveIndex,
                conversions: Object.freeze(
                  wave.conversions.map((conversion) =>
                    Object.freeze({
                      source: choice(conversion.sourceKey),
                      count: conversion.count,
                      ...(conversion.targetNativeId === undefined
                        ? {}
                        : {
                            target: Object.freeze({
                              choiceKey: conversion.targetNativeId,
                              nativeId: conversion.targetNativeId,
                            }),
                          }),
                    }),
                  ),
                ),
              }),
            ),
          ),
          waves: Object.freeze(
            operands.waves.map((wave) =>
              Object.freeze({
                waveIndex: wave.waveIndex,
                types: Object.freeze(
                  wave.typeKeys.map((key) =>
                    Object.freeze({ ...choice(key), source: wave.sources[key]! }),
                  ),
                ),
                counts: Object.freeze(
                  Object.fromEntries(
                    Object.entries(wave.counts).map(([key, count]) => [
                      choice(key).nativeId,
                      count,
                    ]),
                  ),
                ),
              }),
            ),
          ),
        }),
      );
      continue;
    }
    if (value === undefined) continue;
    if (!decision.valueSupported) {
      throw new CompilerError(
        'executionCoverageMissing',
        `${room.gameName}.${slotKey}.${decision.key} is not valid for its resolved encounter`,
      );
    }
    if (decision.selection.kind !== value.kind)
      throw new CompilerError(
        'executionCoverageMissing',
        `${room.gameName}.${slotKey}.${decision.key} lost its declared selection shape`,
      );
    if (value.kind === 'cocoonCount') {
      published.push(
        Object.freeze({ decisionKey: decision.key, kind: 'cocoonCount', count: value.count }),
      );
      continue;
    }
    if (value.kind === 'cocoonRewardPoint') {
      published.push(
        Object.freeze({
          decisionKey: decision.key,
          kind: 'cocoonRewardPoint',
          spawnPointId: value.spawnPointId,
        }),
      );
      continue;
    }
    if (value.kind === 'infiniteRoster') {
      const rosterSelection = decision.selection;
      if (rosterSelection.kind !== 'infiniteRoster')
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName}.${slotKey}.${decision.key} lost its declared selection shape`,
        );
      const types = value.typeKeys.map((typeKey) => {
        const choice = rosterSelection.choices.find((candidate) => candidate.key === typeKey);
        if (choice === undefined)
          throw new CompilerError(
            'executionCoverageMissing',
            `${room.gameName}.${slotKey}.${decision.key} lost roster enemy ${typeKey}`,
          );
        return Object.freeze({ choiceKey: choice.key, nativeId: choice.nativeId });
      });
      published.push(
        Object.freeze({
          decisionKey: decision.key,
          kind: 'infiniteRoster',
          types: Object.freeze(types),
        }),
      );
      continue;
    }
    if (
      decision.selection.kind === 'cocoonCount' ||
      decision.selection.kind === 'infiniteRoster' ||
      decision.selection.kind === 'cocoonRewardPoint'
    )
      throw new CompilerError(
        'executionCoverageMissing',
        `${room.gameName}.${slotKey}.${decision.key} lost its declared selection shape`,
      );
    const selection = decision.selection;
    if (value.kind === 'single') {
      const choice = selection.choices.find((candidate) => candidate.key === value.choiceKey);
      if (choice === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName}.${slotKey}.${decision.key} lost its declared choice`,
        );
      published.push(
        Object.freeze({
          decisionKey: decision.key,
          kind: 'single',
          choiceKey: choice.key,
          nativeId: choice.nativeId,
        }),
      );
      continue;
    }
    if (value.kind !== 'orderedPrefix')
      throw new CompilerError(
        'executionCoverageMissing',
        `${room.gameName}.${slotKey} lost ordered customization`,
      );
    const choices = value.choiceKeys.map((choiceKey) => {
      const choice = selection.choices.find((candidate) => candidate.key === choiceKey);
      if (choice === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName}.${slotKey}.${decision.key} lost its declared choice`,
        );
      return Object.freeze({ choiceKey: choice.key, nativeId: choice.nativeId });
    });
    published.push(
      Object.freeze({
        decisionKey: decision.key,
        kind: 'orderedPrefix',
        choices: Object.freeze(choices),
      }),
    );
  }
  return published.length === 0 ? undefined : Object.freeze(published);
}

/** The phase's native-roll exclusions as generated choices of its generated decision. */
/**
 * The observed switch with the encounter its room's entry generated: the
 * composition the entry assessed, or the pinned elite. An unentered room
 * publishes none.
 */
function executionChallengeSwitch(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): Unanchored<'challengeSwitch'> | undefined {
  const observed = room.challengeSwitch;
  if (observed === undefined || !room.entered) return undefined;
  const prepared = biome.rewards.challengeSwitchEncounters?.find(
    (entry) => semanticAddressKey(entry.origin) === semanticAddressKey(room.origin),
  );
  if (prepared === undefined)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} lacks its prepared switch encounter`,
    );
  const customization = executionEncounterCustomization(
    prepared.customization,
    room,
    CHALLENGE_SWITCH_PHASE_KEY,
    prepared.generatedCustomization,
  )?.filter((decision) => decision.kind === 'generated');
  const eliteEncounter = catalog.challengeSwitches.eliteEncounters.byKey[prepared.encounterKey];
  const pinned = observed.elite;
  const enemy =
    pinned === undefined
      ? undefined
      : eliteEncounter?.enemies.find((candidate) => candidate.key === pinned.enemyKey);
  if (pinned !== undefined && enemy === undefined)
    throw new CompilerError(
      'executionCoverageMissing',
      `${room.gameName} pins an elite its switch encounter cannot draw`,
    );
  return Object.freeze({
    variantKey: observed.variantKey,
    encounterKey: prepared.encounterKey,
    ...(customization === undefined || customization.length === 0
      ? {}
      : { customization: Object.freeze(customization) }),
    ...(pinned === undefined || enemy === undefined
      ? {}
      : {
          elite: Object.freeze({
            enemy: Object.freeze({ choiceKey: enemy.key, nativeId: enemy.nativeId }),
            attributeKeys: Object.freeze([...pinned.attributeKeys]),
          }),
        }),
  });
}

/**
 * The doors observed locked and each pressed door's fight as its press
 * generated it. An unentered room publishes none.
 */
function executionLockedExits(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): ExecutionOverview['lockedExits'] {
  const locked = room.lockedExits;
  if (locked === undefined || locked.length === 0 || !room.entered) return undefined;
  const roomKey = semanticAddressKey(room.origin);
  const pressed = new Set(
    room.roomActionRoster.rows.flatMap((row) =>
      row.rank !== null && row.reference.kind === 'unlockExit' ? [row.reference.exitKey] : [],
    ),
  );
  return Object.freeze(
    locked.map((exitKey) => {
      if (!pressed.has(exitKey)) return Object.freeze({ exitKey });
      const prepared = biome.rewards.unlockExitEncounters?.find(
        (entry) => semanticAddressKey(entry.origin) === roomKey && entry.exitKey === exitKey,
      );
      if (prepared === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName} lacks the prepared fight of ${exitKey}`,
        );
      const customization = executionEncounterCustomization(
        prepared.customization,
        room,
        unlockExitPhaseKey(exitKey),
        prepared.generatedCustomization,
      )?.filter((decision) => decision.kind === 'generated');
      return Object.freeze({
        exitKey,
        unlock: Object.freeze({
          encounterKey: prepared.encounterKey,
          ...(customization === undefined || customization.length === 0
            ? {}
            : { customization: Object.freeze(customization) }),
        }),
      });
    }),
  );
}

function executionExcludedEnemies(
  customization: ResolvedEncounterCustomization | undefined,
  room: CanonicalAuthoredRoom,
  slotKey: string,
  excludedKeys: readonly string[] | undefined,
): ExecutionOverview['encounterPhases'][number]['excludedEnemies'] {
  if (excludedKeys === undefined || excludedKeys.length === 0) return undefined;
  const decision = customization?.find(
    (entry) => entry.selection.kind === 'generated' && entry.replaced !== true,
  );
  const choices = decision?.selection.kind === 'generated' ? decision.selection.choices : [];
  return Object.freeze(
    excludedKeys.map((key) => {
      const choice = choices.find((entry) => entry.key === key);
      if (choice === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${room.gameName}.${slotKey} lost excluded enemy ${key}`,
        );
      return Object.freeze({ choiceKey: choice.key, nativeId: choice.nativeId });
    }),
  );
}

/** The settled phantom exit with the reward its reached state drew. */
function executionPhantomExit(
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
): ExecutionPhantomExit | undefined {
  if (room.phantomExit === undefined) return undefined;
  const ownerKey = semanticAddressKey(room.phantomExit.origin);
  const settlement = biome.rewards.phantomExits.find(
    (candidate) => semanticAddressKey(candidate.owner) === ownerKey,
  );
  if (settlement === undefined)
    throw new CompilerError('executionCoverageMissing', `${room.gameName} lacks its phantom exit`);
  const offer = settlement.offer;
  if (offer === undefined || settlement.storeKey === undefined)
    return Object.freeze({ placeholderRoomGameName: settlement.placeholderRoomGameName });
  const payload = offer.payload;
  return Object.freeze({
    placeholderRoomGameName: settlement.placeholderRoomGameName,
    reward: Object.freeze({
      rewardType: offer.rewardType,
      storeKey: settlement.storeKey,
      ...(payload?.kind === 'BoonSource' ? { source: payload.source } : {}),
      ...(payload?.kind === 'DevotionPair' ? pairWire(payload) : {}),
    }),
  });
}

/** Assemble the complete room-entry realization facts for one occurrence. */
export function assembleExecutionOverview(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  biome: PublishedBiomeEvaluation,
  batch: CanonicalBatch | undefined,
  transactions: readonly ExecutionTimelineTransaction[],
  nativeExclusions: ReadonlyMap<string, readonly string[]>,
): ExecutionOverview {
  const incomingReward = executionReward(room);
  const shop = executionShop(room, biome, transactions);
  const infernalContractPedestal = executionInfernalContractPedestal(room, biome, transactions);
  const phantomExit = executionPhantomExit(room, biome);
  const hermesShrine = executionHermesShrine(room, biome);
  const rewardWheels = executionRewardWheels(room);
  const stygianWell = executionStygianWell(room, biome);
  const purgingPool = executionPurgingPool(room, biome);
  const additional = executionAdditionalExits(catalog, room, batch);
  const anchors = roomObjectAnchorPositions(
    catalog,
    room,
    room.origin.routeKey,
    semanticAddressKey(room.origin),
  );
  const challengeSwitch = executionChallengeSwitch(catalog, room, biome);
  const anchoredObjects = {
    hermesShrine: anchored(room, 'hermesShrine', hermesShrine, anchors),
    stygianWell: anchored(room, 'stygianWell', stygianWell, anchors),
    purgingPool: anchored(room, 'purgingPool', purgingPool, anchors),
    challengeSwitch: anchored(room, 'challengeSwitch', challengeSwitch, anchors),
  };
  const lockedExits = executionLockedExits(room, biome);
  const biomeAddress = createBiomeAddress(room.origin.routeKey, room.origin.biomeKey);
  const recordedPhases = new Map(
    biome.history.events.flatMap((event) =>
      event.kind === 'encounterRecorded' &&
      semanticAddressKey(event.origin) === semanticAddressKey(room.origin)
        ? [[event.phaseKey, event] as const]
        : [],
    ),
  );
  const layout = executionRoomLayout(room, biome);
  const fields = executionFieldsLayout(
    catalog,
    room,
    new Map([...recordedPhases].map(([slotKey, event]) => [slotKey, event.encounterKey])),
  );
  const structuralIdentities = new Map(
    (room.structuralEncounterIdentities ?? []).map((phase) => [phase.slotKey, phase]),
  );
  if (room.entered) {
    // An earlier phase may end the sequence, so unrecorded phases form a suffix after a recorded one.
    const lastRecorded = room.encounterPhases.reduce(
      (last, phase, index) => (recordedPhases.has(phase.slotKey) ? index : last),
      -1,
    );
    const gap = room.encounterPhases.find(
      (phase, index) =>
        (index < lastRecorded || lastRecorded < 0) && !recordedPhases.has(phase.slotKey),
    );
    if (gap !== undefined)
      throw new CompilerError(
        'executionCoverageMissing',
        `${room.gameName} lacks recorded encounter ${gap.slotKey}`,
      );
  }
  return Object.freeze({
    ...(incomingReward === undefined ? {} : { incomingReward }),
    ...(room.requiredReward === undefined ? {} : { requiredReward: room.requiredReward }),
    ...(room.unmodeledEncounterKeys === undefined
      ? {}
      : { unmodeledEncounterKeys: room.unmodeledEncounterKeys }),
    encounterPhases: Object.freeze(
      room.encounterPhases
        .filter(
          (phase) =>
            recordedPhases.has(phase.slotKey) ||
            (!room.entered && structuralIdentities.has(phase.slotKey)),
        )
        .map((phase) =>
          (() => {
            const recorded = recordedPhases.get(phase.slotKey);
            const phaseAddress = createEncounterPhaseAddress(
              biomeAddress,
              { kind: 'occurrence', occurrenceId: room.occurrenceId },
              phase.slotKey,
            );
            const figLeaf = biome.rewards.figLeafPhaseCandidates.find(
              (candidate) =>
                candidate.supported &&
                semanticAddressKey(candidate.origin) === semanticAddressKey(phaseAddress),
            );
            const structural =
              recorded === undefined
                ? structuralIdentities.get(phase.slotKey)
                : resolvedEncounterPhaseForDefinition(catalog, phase, recorded.encounterKey);
            const resolvedGenerated = biome.roomGeneration.resolvedGenerated.find(
              (entry) => semanticAddressKey(entry.origin) === semanticAddressKey(phaseAddress),
            )?.customization;
            if (
              room.entered &&
              structural?.customization?.some(
                (decision) =>
                  decision.selection.kind === 'generated' && decision.value !== undefined,
              ) &&
              resolvedGenerated === undefined
            )
              throw new CompilerError(
                'executionCoverageMissing',
                `${room.gameName}.${phase.slotKey} lacks resolved generated customization`,
              );
            const customization = executionEncounterCustomization(
              structural?.customization,
              room,
              phase.slotKey,
              resolvedGenerated,
            );
            const excludedEnemies = executionExcludedEnemies(
              structural?.customization,
              room,
              phase.slotKey,
              nativeExclusions.get(semanticAddressKey(phaseAddress)),
            );
            return Object.freeze({
              slotKey: phase.slotKey,
              encounterKey:
                recorded?.encounterKey ??
                structural?.encounterKey ??
                (() => {
                  throw new CompilerError(
                    'executionCoverageMissing',
                    `${room.gameName} lacks resolved encounter ${phase.slotKey}`,
                  );
                })(),
              kind:
                recorded?.phaseKind ??
                structural?.kind ??
                (() => {
                  throw new CompilerError(
                    'executionCoverageMissing',
                    `${room.gameName} lacks resolved encounter kind ${phase.slotKey}`,
                  );
                })(),
              ...(figLeaf === undefined ? {} : { figLeafSkip: figLeaf.selected }),
              ...(customization === undefined ? {} : { customization }),
              ...(excludedEnemies === undefined ? {} : { excludedEnemies }),
            });
          })(),
        ),
    ),
    ...(rewardWheels === undefined ? {} : { rewardWheels }),
    requiredObjects: Object.freeze((room.requiredObjects ?? []).map((object) => object.key)),
    ...(shop === undefined ? {} : { shop }),
    ...(infernalContractPedestal === undefined ? {} : { infernalContractPedestal }),
    ...(phantomExit === undefined ? {} : { phantomExit }),
    ...(anchoredObjects.hermesShrine === undefined
      ? {}
      : { hermesShrine: anchoredObjects.hermesShrine }),
    ...(anchoredObjects.stygianWell === undefined
      ? {}
      : { stygianWell: anchoredObjects.stygianWell }),
    ...(anchoredObjects.purgingPool === undefined
      ? {}
      : { purgingPool: anchoredObjects.purgingPool }),
    ...(layout === undefined ? {} : { layout }),
    ...(fields === undefined ? {} : { fields }),
    ...(!room.hasKeepsakeRack
      ? {}
      : {
          keepsakeRack: Object.freeze(
            room.keepsakeRack === undefined ? {} : { keepsakeKey: room.keepsakeRack.keepsakeKey },
          ),
        }),
    ...(anchoredObjects.challengeSwitch === undefined
      ? {}
      : { challengeSwitch: anchoredObjects.challengeSwitch }),
    ...(lockedExits === undefined ? {} : { lockedExits }),
    ...(!room.hasRequiredFountain
      ? {}
      : {
          fountain: Object.freeze(
            room.fountainRarityResult === undefined
              ? {}
              : { aromaticPhialTarget: room.fountainRarityResult.targetTraitKey },
          ),
        }),
    ...(additional === undefined ? {} : { additional }),
  });
}
