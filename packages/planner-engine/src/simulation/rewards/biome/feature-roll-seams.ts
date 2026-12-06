import {
  createBiomeAddress,
  createRoomActionAddress,
  createRoomFeatureAddress,
  semanticAddressKey,
  type RoomActionAddress,
} from '../../../authored-project/addresses';
import {
  INITIAL_ROLL_KEY,
  parseStygianWellGenerationKey,
  purgingPoolRerollPins,
  purgingPoolRollTraitKey,
  purgingPoolSaleRollKey,
  stygianWellGenerationItemKey,
  stygianWellGenerationKey,
  stygianWellRerollPins,
  type RollFeature,
} from '../../../authored-project/feature-rolls';
import type { RoomActionReference } from '../../../authored-project/model';
import { roomActionKey } from '../../../authored-project/room-actions/key';
import { rerollKindEnabled } from '../../arcana-fear';
import {
  featureRollWalkKey,
  initialPurgingPoolRollWalk,
  initialStygianWellRollWalk,
  purgingPoolAfterReroll,
  purgingPoolAfterSale,
  purgingPoolRerollBans,
  purgingPoolStock,
  rollPosition,
  rollRepeatsAllOffers,
  stygianWellAfterPurchase,
  stygianWellAfterReroll,
  stygianWellRestockedSlots,
  stygianWellStock,
  type FeatureRollWalk,
  type FeatureRerollOption,
  type PurgingPoolRollWalk,
  type StygianWellRollWalk,
} from '../../commerce/feature-rolls';
import {
  assessPurgingPoolList,
  isSellableGodTrait,
  type PurgingPoolInteraction,
} from '../../commerce/purging-pool';
import {
  assessStygianWellRoll,
  stygianWellRestockCandidates,
  type StygianWellInteraction,
} from '../../commerce/stygian-well';
import {
  ownerRegion,
  type FindingChronology,
  type FindingRegionEntry,
} from '../../finding-regions';
import type { HistoryEvent } from '../../history';
import type { CanonicalAuthoredRoom } from '../../materialization';
import type { RewardBranchState } from '../branch-primitives';
import { addRewardFinding, rewardFinding } from '../findings';
import { settleFeatureReroll } from '../screen-rerolls';
import { settledFindings, type ChronologyEmission } from './chronology-accumulator';
import {
  withBranch,
  withKeyed,
  type ChronologySeamHandler,
  type ChronologyWalkContext,
  type ChronologyWalkState,
  type RoomActionPoint,
} from './chronology-walk';
import { rewardFindingChronologyForRoom } from './finding-chronology';
import { wellOccurrenceView } from './encounter-acquisition/well-purchase';
import { reachedRerollPool } from './lifecycle-transitions/reward-rerolled';

function authoredRoom(
  context: ChronologyWalkContext,
  roomKey: string,
): CanonicalAuthoredRoom | undefined {
  const room = context.rooms.get(roomKey);
  return room?.kind === 'authored' ? room : undefined;
}

/** The room's actions in authored order. */
function rankedReferences(room: CanonicalAuthoredRoom): readonly RoomActionReference[] {
  return room.roomActionRoster.rows
    .filter((row) => !row.stale && row.rank !== null)
    .sort((left, right) => left.rank! - right.rank!)
    .map((row) => row.reference);
}

function actionOwner(
  room: CanonicalAuthoredRoom,
  reference: RoomActionReference,
): RoomActionAddress {
  return createRoomActionAddress(
    createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
    room.occurrenceId,
    roomActionKey(reference),
  );
}

function stygianWellWalk(state: ChronologyWalkState, roomKey: string) {
  const walk = state.featureRolls.get(featureRollWalkKey(roomKey, 'stygianWell'));
  return walk?.feature === 'stygianWell' ? walk : initialStygianWellRollWalk();
}

function purgingPoolWalk(
  state: ChronologyWalkState,
  roomKey: string,
  room: CanonicalAuthoredRoom,
): Extract<FeatureRollWalk, { readonly feature: 'purgingPool' }> | undefined {
  return purgingPoolWalkFrom(
    state,
    roomKey,
    room,
    state.featureRolls.get(featureRollWalkKey(roomKey, 'purgingPool')),
  );
}

/** The Pool's roll state from its recorded walk, else the list the room shows once open. */
function purgingPoolWalkFrom(
  state: ChronologyWalkState,
  roomKey: string,
  room: CanonicalAuthoredRoom,
  walk: FeatureRollWalk | undefined,
): Extract<FeatureRollWalk, { readonly feature: 'purgingPool' }> | undefined {
  if (walk?.feature === 'purgingPool') return walk;
  // The list on show once the fountain use opens the Pool: its refresh, else the entry list.
  const assessed = state.purgingPoolAssessments.get(roomKey);
  const initial = assessed?.refresh ?? assessed?.assessment;
  return room.purgingPool === undefined
    ? undefined
    : initialPurgingPoolRollWalk(initial?.offeredSlotKeys ?? [], initial?.drawnTraitCount ?? 0);
}

function withWalk(
  state: ChronologyWalkState,
  roomKey: string,
  walk: FeatureRollWalk,
): ChronologyWalkState['featureRolls'] {
  return withKeyed(state.featureRolls, featureRollWalkKey(roomKey, walk.feature), walk);
}

/** The Well's stock with each item it shows. */
function stygianWellStockWithItems(
  room: CanonicalAuthoredRoom,
  walk: StygianWellRollWalk,
): StygianWellInteraction['stock'] {
  const view = wellOccurrenceView(room);
  return Object.freeze(
    stygianWellStock(walk).map(({ slotKey, generationKey }) =>
      Object.freeze({
        slotKey,
        offer:
          generationKey === null
            ? null
            : Object.freeze({
                generationKey,
                itemKey: stygianWellGenerationItemKey(view, generationKey) ?? null,
              }),
      }),
    ),
  );
}

function stygianWellStockOffers(room: CanonicalAuthoredRoom, walk: StygianWellRollWalk) {
  return stygianWellStockWithItems(room, walk).flatMap(({ offer }) =>
    offer === null ? [] : [offer],
  );
}

/** The Pool's stock with each trait it shows and the sale that takes it. */
function purgingPoolStockWithTraits(
  room: CanonicalAuthoredRoom,
  walk: PurgingPoolRollWalk,
): PurgingPoolInteraction['stock'] {
  const view = { purgingPool: room.purgingPool, roomActions: { order: rankedReferences(room) } };
  return Object.freeze(
    purgingPoolStock(walk).map(({ slotKey, rollKey }) =>
      Object.freeze({
        slotKey,
        offer:
          rollKey === null
            ? null
            : Object.freeze({
                traitKey: purgingPoolRollTraitKey(view, rollKey, slotKey) ?? null,
                sale: Object.freeze({
                  kind: 'sellPurgingPoolTrait' as const,
                  slotKey,
                  ...(rollKey === INITIAL_ROLL_KEY ? {} : { rollKey }),
                }),
              }),
      }),
    ),
  );
}

/**
 * One Well or Pool reroll at its rank. The k-th reroll of the same feature in
 * the room costs k; a Well reroll restocks every slot not bought earlier, and
 * a Pool reroll redraws the list from the current traits. Each pinned slot is
 * assessed against the branch state at the reroll.
 */
export const featureRerolled: ChronologySeamHandler<'featureRerolled'> = (
  context,
  state,
  event,
) => {
  const roomKey = semanticAddressKey(event.origin);
  const room = authoredRoom(context, roomKey);
  const timeline: ChronologyEmission = {
    kind: 'timelineFacts',
    facts: { nodes: [{ owner: event.owner, included: true }] },
  };
  // A feature its room never reached has its Overview finding; the reroll does nothing.
  const reached =
    room !== undefined &&
    (event.feature === 'stygianWell'
      ? room.stygianWell !== undefined && state.stygianWellAssessments.has(roomKey)
      : room.purgingPool !== undefined && state.purgingPoolAssessments.has(roomKey));
  const { branch } = state;
  if (!reached || branch === undefined) return { state, emissions: [timeline] };
  const chronology = rewardFindingChronologyForRoom(
    context.snapshot,
    room.origin,
    event.sequence,
    'localRoomLifecycle',
  );
  const reference = room.roomActionRoster.rows.find(
    (row) => row.key === roomActionKey(rerollReference(event.feature, event.rerollId)),
  )?.reference;
  const findings = new Map<string, FindingRegionEntry>();
  const region = ownerRegion(event.owner);
  if (event.feature === 'stygianWell') {
    const walk = stygianWellWalk(state, roomKey);
    const onShow = stygianWellStockOffers(room, walk).map((offer) => offer.itemKey);
    const settled = settleFeatureReroll(context.catalog, branch, {
      cost: walk.rerollCount + 1,
      somethingLeft: onShow.length > 0,
      owner: event.owner,
      chronology,
    });
    if (settled.branch === undefined)
      return {
        state: withBranch(state, undefined),
        emissions: [settledFindings(settled.findings), timeline],
      };
    const offered = stygianWellRestockedSlots(walk);
    const pins =
      reference?.kind === 'rerollStygianWell'
        ? stygianWellRerollPins(room.stygianWell, reference.rerollId)
        : {};
    reportRepeatsAllOffers(
      findings,
      event.owner,
      onShow,
      Object.values(pins).filter((itemKey): itemKey is string => itemKey !== undefined),
      region,
      chronology,
    );
    const roll = assessStygianWellRoll(
      context.catalog,
      room.origin.routeKey,
      event.rerollId,
      pins,
      offered,
      settled.branch.state.stygianWell,
      settled.branch.state.traitHistory,
      onShow.filter((itemKey): itemKey is string => itemKey !== null),
    );
    for (const issue of roll.issues)
      addRewardFinding(
        findings,
        rewardFinding(
          issue.kind === 'notOffered'
            ? 'rollOfferUnavailable'
            : issue.kind === 'missing'
              ? 'stygianWellMissing'
              : issue.kind === 'duplicate'
                ? 'stygianWellDuplicate'
                : 'stygianWellWrongGroup',
          createRoomFeatureAddress(room.origin, {
            kind: 'stygianWellOffer',
            generationKey: stygianWellGenerationKey(event.rerollId, issue.slotKey),
          }),
          issue.kind === 'notOffered'
            ? { reason: 'slotNotOffered' }
            : issue.kind === 'duplicate'
              ? { reason: issue.kind, slotKey: issue.slotKey }
              : { reason: issue.kind },
        ),
        region,
        chronology,
      );
    const existing = state.stygianWellAssessments.get(roomKey)!;
    return {
      state: Object.freeze({
        ...state,
        branch: settled.branch,
        featureRolls: withWalk(state, roomKey, stygianWellAfterReroll(walk, event.rerollId)),
        stygianWellAssessments: new Map(state.stygianWellAssessments).set(
          roomKey,
          Object.freeze({
            origin: existing.origin,
            entry: existing.entry,
            actions: Object.freeze([...existing.actions, Object.freeze({ roll })]),
          }),
        ),
      }),
      emissions: [settledFindings([...settled.findings, ...findings.values()]), timeline],
    };
  }
  const walk = purgingPoolWalk(state, roomKey, room)!;
  const shown = purgingPoolStockWithTraits(room, walk).flatMap(({ offer }) =>
    offer === null ? [] : [offer.traitKey],
  );
  const settled = settleFeatureReroll(context.catalog, branch, {
    cost: walk.rerollCount + 1,
    somethingLeft: shown.length > 0,
    owner: event.owner,
    chronology,
  });
  if (settled.branch === undefined)
    return {
      state: withBranch(state, undefined),
      emissions: [settledFindings(settled.findings), timeline],
    };
  const pins =
    reference?.kind === 'rerollPurgingPool'
      ? purgingPoolRerollPins(room.purgingPool, reference.rerollId)
      : {};
  const banned = purgingPoolRerollBans(walk);
  if (banned) {
    reportRepeatsAllOffers(
      findings,
      event.owner,
      shown,
      Object.values(pins).filter((traitKey): traitKey is string => traitKey !== undefined),
      region,
      chronology,
    );
  }
  const assessment = assessPurgingPoolList(
    context.catalog,
    pins,
    settled.branch.state.traitHistory.equippedTraits,
    banned,
  );
  for (const finding of assessment.findings)
    addRewardFinding(
      findings,
      rewardFinding(
        finding.code,
        createRoomFeatureAddress(room.origin, {
          kind: 'purgingPoolOffer',
          slotKey: finding.slotKey,
          rollKey: event.rerollId,
        }),
        { ...finding.evidence, slotKey: finding.slotKey },
      ),
      region,
      chronology,
    );
  const { offeredSlotKeys } = assessment;
  const existing = state.purgingPoolAssessments.get(roomKey)!;
  return {
    state: Object.freeze({
      ...state,
      branch: settled.branch,
      featureRolls: withWalk(
        state,
        roomKey,
        purgingPoolAfterReroll(walk, event.rerollId, offeredSlotKeys, assessment.drawnTraitCount),
      ),
      purgingPoolAssessments: new Map(state.purgingPoolAssessments).set(
        roomKey,
        Object.freeze({
          ...existing,
          rolls: Object.freeze({
            ...existing.rolls,
            [event.rerollId]: Object.freeze({
              offeredSlotKeys,
              assessment,
              ...(banned
                ? { shownTraitKeys: shown.filter((key): key is string => key !== null) }
                : {}),
            }),
          }),
        }),
      ),
    }),
    emissions: [settledFindings([...settled.findings, ...findings.values()]), timeline],
  };
};

function reportRepeatsAllOffers(
  findings: Map<string, FindingRegionEntry>,
  owner: RoomActionAddress,
  onShow: readonly (string | null)[],
  pins: readonly string[],
  region: string,
  chronology: FindingChronology,
): void {
  if (rollRepeatsAllOffers(onShow, pins))
    addRewardFinding(
      findings,
      rewardFinding('rollRepeatsAllOffers', owner, {
        itemKeys: onShow.filter((key): key is string => key !== null),
      }),
      region,
      chronology,
    );
}

function rerollReference(feature: RollFeature, rerollId: string): RoomActionReference {
  return feature === 'stygianWell'
    ? { kind: 'rerollStygianWell', rerollId }
    : { kind: 'rerollPurgingPool', rerollId };
}

/**
 * Where one Well purchase stands against the roll on show, and the Well's
 * roll state after it. The room's first purchase under Travel Deal restocks
 * its slot; every other bought slot stays blank in later rolls.
 */
export function wellPurchaseRoll(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: Extract<HistoryEvent, { readonly kind: 'wellPurchase' }>,
): {
  readonly roll: {
    readonly refused?: 'missing' | 'replaced' | 'notReached' | 'slotNotOffered';
    readonly firstPurchase?: {
      readonly slotKey: import('../../../authored-project/model').StygianWellSlotKey;
      readonly rollItemKeys: readonly string[];
    };
  };
  readonly featureRolls: ChronologyWalkState['featureRolls'];
} {
  const roomKey = semanticAddressKey(event.origin);
  const room = authoredRoom(context, roomKey);
  if (room === undefined) return { roll: {}, featureRolls: state.featureRolls };
  const walk = stygianWellWalk(state, roomKey);
  const stock = stygianWellStockOffers(room, walk);
  const onShow = stock.some((offer) => offer.generationKey === event.generationKey);
  if (event.generationKey === 'travelDealRefill') {
    // A refill never created is the refill's own finding.
    return {
      roll: walk.refill !== undefined && !onShow ? { refused: 'replaced' } : {},
      featureRolls: withWalk(state, roomKey, stygianWellAfterPurchase(walk, { kind: 'refill' })),
    };
  }
  const parsed = parseStygianWellGenerationKey(event.generationKey);
  if (parsed === undefined) return { roll: {}, featureRolls: state.featureRolls };
  // Off the stock, the roll's position against the one on show says why.
  const position = onShow
    ? undefined
    : rollPosition(rankedReferences(room), 'stygianWell', parsed.rollKey, walk.rollKey);
  const refused = position === 'current' ? ('slotNotOffered' as const) : position;
  const first = walk.purchaseCount === 0;
  const restocked =
    first && state.branch?.state.traitHistory.equippedTraits.RestockBoon !== undefined;
  const rollItemKeys = stock.flatMap(({ itemKey }) => (itemKey === null ? [] : [itemKey]));
  return {
    roll: {
      ...(refused === undefined ? {} : { refused }),
      ...(first && refused === undefined
        ? { firstPurchase: { slotKey: parsed.slotKey, rollItemKeys } }
        : {}),
    },
    featureRolls: withWalk(
      state,
      roomKey,
      stygianWellAfterPurchase(walk, { kind: 'slot', slotKey: parsed.slotKey, restocked }),
    ),
  };
}

/**
 * One Pool sale at its rank: its list must be the one on show and the slot
 * still offered, and its trait pinned, validly listed and still equipped.
 * Only a sale that passes removes its trait.
 */
export function purgingPoolSale(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: Extract<HistoryEvent, { readonly kind: 'acquisitionPointReached' }>,
  sale: Extract<RoomActionReference, { readonly kind: 'sellPurgingPoolTrait' }>,
): {
  readonly sold?: { readonly traitKey: string; readonly owner: RoomActionAddress };
  readonly findings: readonly FindingRegionEntry[];
  readonly featureRolls: ChronologyWalkState['featureRolls'];
} {
  const roomKey = semanticAddressKey(event.origin);
  const room = authoredRoom(context, roomKey);
  const assessment = state.purgingPoolAssessments.get(roomKey);
  const none = { findings: Object.freeze([]), featureRolls: state.featureRolls };
  if (room === undefined || assessment === undefined || room.purgingPool === undefined) return none;
  const walk = purgingPoolWalk(state, roomKey, room)!;
  const owner = actionOwner(room, sale);
  const rollKey = purgingPoolSaleRollKey(sale);
  const chronology = rewardFindingChronologyForRoom(
    context.snapshot,
    room.origin,
    event.sequence,
    'localRoomLifecycle',
  );
  const findings = new Map<string, FindingRegionEntry>();
  const featureRolls = withWalk(state, roomKey, purgingPoolAfterSale(walk, sale.slotKey));
  const refuse = (reason: string) => {
    addRewardFinding(
      findings,
      rewardFinding('rollOfferUnavailable', owner, { reason }),
      ownerRegion(owner),
      chronology,
    );
    return { findings: Object.freeze([...findings.values()]), featureRolls };
  };
  const onShow = purgingPoolStock(walk).some(
    (slot) => slot.slotKey === sale.slotKey && slot.rollKey === rollKey,
  );
  if (!onShow) {
    // Off the stock, the list's position against the one on show says why.
    const position = rollPosition(rankedReferences(room), 'purgingPool', rollKey, walk.rollKey);
    return refuse(position === 'current' ? 'slotNotOffered' : position);
  }
  const traitKey = purgingPoolRollTraitKey(
    { purgingPool: room.purgingPool, roomActions: { order: rankedReferences(room) } },
    rollKey,
    sale.slotKey,
  );
  if (traitKey === null || traitKey === undefined) {
    addRewardFinding(
      findings,
      rewardFinding(
        'purgingPoolTraitMissing',
        createRoomFeatureAddress(room.origin, {
          kind: 'purgingPoolOffer',
          slotKey: sale.slotKey,
          ...(rollKey === INITIAL_ROLL_KEY ? {} : { rollKey }),
        }),
        { slotKey: sale.slotKey },
      ),
      ownerRegion(owner),
      chronology,
    );
    return { findings: Object.freeze([...findings.values()]), featureRolls };
  }
  // An incomplete list or invalid pin is its own finding; the sale has no effect.
  const list =
    rollKey === INITIAL_ROLL_KEY
      ? (assessment.refresh ?? assessment.assessment)
      : assessment.rolls?.[rollKey]?.assessment;
  const listed =
    list !== undefined && !list.findings.some((finding) => finding.slotKey === sale.slotKey);
  const { branch } = state;
  const trait = branch?.state.traitHistory.equippedTraits[traitKey];
  const equipped =
    branch === undefined || (trait !== undefined && isSellableGodTrait(context.catalog, trait));
  return listed && equipped
    ? { sold: { traitKey, owner }, findings: Object.freeze([]), featureRolls }
    : { findings: Object.freeze([]), featureRolls };
}

function rerollOption(
  context: ChronologyWalkContext,
  branch: RewardBranchState,
  rerollCount: number,
  available: boolean,
): FeatureRerollOption {
  return Object.freeze({
    cost: rerollCount + 1,
    enabled: rerollKindEnabled(context.catalog, branch.state.arcanaFear, 'screens'),
    available,
    poolRemaining: reachedRerollPool(branch),
  });
}

/**
 * A reached Well's or Pool's reroll placed where a new action of its room
 * settles at `point`: its cost from the rerolls settled there, the pool there
 * and whether anything is on show. Undefined for a feature its room never reached.
 */
export function featureRerollAtPoint(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  roomKey: string,
  feature: RollFeature,
  point: RoomActionPoint,
): FeatureRerollOption | undefined {
  const room = authoredRoom(context, roomKey);
  if (room === undefined) return undefined;
  if (feature === 'stygianWell') {
    if (room.stygianWell === undefined || !state.stygianWellAssessments.has(roomKey))
      return undefined;
    const walk =
      point.stygianWell?.feature === 'stygianWell'
        ? point.stygianWell
        : initialStygianWellRollWalk();
    return rerollOption(
      context,
      point.branch,
      walk.rerollCount,
      stygianWellStockWithItems(room, walk).some(({ offer }) => offer !== null),
    );
  }
  if (!state.purgingPoolAssessments.has(roomKey)) return undefined;
  const walk = purgingPoolWalkFrom(state, roomKey, room, point.purgingPool);
  return walk === undefined
    ? undefined
    : rerollOption(
        context,
        point.branch,
        walk.rerollCount,
        purgingPoolStockWithTraits(room, walk).some(({ offer }) => offer !== null),
      );
}

/** What can be done at the end of each reached Well's sequence, by room. */
export function stygianWellInteractions(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
): ReadonlyMap<string, StygianWellInteraction> {
  const interactions = new Map<string, StygianWellInteraction>();
  for (const [roomKey, end] of state.roomActionEnds) {
    const room = authoredRoom(context, roomKey);
    if (room?.stygianWell === undefined || !state.stygianWellAssessments.has(roomKey)) continue;
    const walk = stygianWellWalk(state, roomKey);
    const stock = stygianWellStockWithItems(room, walk);
    const candidates = stygianWellRestockCandidates(
      context.catalog,
      room.origin.routeKey,
      end.branch.state.stygianWell,
      end.branch.state.traitHistory,
    );
    interactions.set(
      roomKey,
      Object.freeze({
        historySequence: end.historySequence,
        rollKey: walk.rollKey,
        stock,
        reroll: rerollOption(
          context,
          end.branch,
          walk.rerollCount,
          stock.some(({ offer }) => offer !== null),
        ),
        pendingRoll: Object.freeze({
          offeredSlotKeys: stygianWellRestockedSlots(walk),
          candidateItemKeysBySlot: candidates,
        }),
      }),
    );
  }
  return interactions;
}

/** What can be done at the end of each reached Pool's sequence, by room. */
export function purgingPoolInteractions(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
): ReadonlyMap<string, PurgingPoolInteraction> {
  const interactions = new Map<string, PurgingPoolInteraction>();
  for (const [roomKey, end] of state.roomActionEnds) {
    const room = authoredRoom(context, roomKey);
    if (room?.purgingPool === undefined || !state.purgingPoolAssessments.has(roomKey)) continue;
    const walk = purgingPoolWalk(state, roomKey, room)!;
    const stock = purgingPoolStockWithTraits(room, walk);
    const pending = assessPurgingPoolList(
      context.catalog,
      {},
      end.branch.state.traitHistory.equippedTraits,
      purgingPoolRerollBans(walk),
    );
    interactions.set(
      roomKey,
      Object.freeze({
        historySequence: end.historySequence,
        rollKey: walk.rollKey,
        stock,
        reroll: rerollOption(
          context,
          end.branch,
          walk.rerollCount,
          stock.some(({ offer }) => offer !== null),
        ),
        pendingRoll: Object.freeze({
          offeredSlotKeys: pending.offeredSlotKeys,
          candidateTraitKeysBySlot: pending.candidateTraitKeysBySlot,
          eligibleTraitKeys: pending.eligibleTraitKeys,
          staleSlotKeys: Object.freeze([]),
        }),
      }),
    );
  }
  return interactions;
}
