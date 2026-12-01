import {
  parseStygianWellGenerationKey,
  stygianWellGenerationItemKey,
  stygianWellGenerationTwistResultKey,
} from '../../../authored-project/feature-rolls';
import { INFERNAL_CONTRACT_PEDESTAL_SITE_KEY } from '../../../authored-project/infernal-contract-pedestal';
import {
  ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY,
  TRAVEL_DEAL_REFILL_ENTRY_KEY,
} from '../../../authored-project/shop';
import {
  semanticAddressKey,
  type OccurrenceAddress,
  type SemanticAddress,
} from '../../../authored-project/addresses';
import {
  hermesShrineInitialSlotKey,
  type HermesShrineGenerationKey,
  type RoomActionReference,
  type StygianWellGenerationKey,
} from '../../../authored-project/model';
import type { Catalog } from '../../../catalog-schema';
import { featureRollWalkKey, type FeatureRollWalk } from '../../commerce/feature-rolls';
import {
  purchasePriceContext,
  purchasePriceContextPublication,
  type PurchasePriceContext,
  type PurchasePriceContextPublication,
  type PurchasePriceUnpriced,
  type PurchasePriceVenue,
} from '../../commerce/gold/price-context';
import type { HistoryEvent } from '../../history';
import type { CanonicalAuthoredRoom } from '../../materialization';
import type {
  ChronologyWalkContext,
  ChronologyWalkState,
  RoomActionPoint,
} from './chronology-walk';
import { wellOccurrenceView } from './encounter-acquisition/well-purchase';

/** What a settling purchase buys, or why it has no price. */
type PurchaseResolution =
  { readonly kind: 'priced'; readonly venue: PurchasePriceVenue } | PurchasePriceUnpriced;

const unresolvedItem: PurchaseResolution = Object.freeze({ kind: 'itemUnresolved' });
const contractFailure = (detail: string): PurchaseResolution =>
  Object.freeze({ kind: 'contractFailure', detail });
const priced = (venue: PurchasePriceVenue): PurchaseResolution =>
  Object.freeze({ kind: 'priced', venue: Object.freeze(venue) });

function rankedRow(
  room: CanonicalAuthoredRoom,
  matches: (reference: RoomActionReference) => boolean,
): SemanticAddress | undefined {
  return room.roomActionRoster.rows.find(
    (row) => !row.stale && row.rank !== null && matches(row.reference),
  )?.owner;
}

/**
 * Records one purchase's price context against the state it settles from.
 * Every paid purchase sets the room's first-purchase flag, priced or not.
 */
function withPurchasePrice(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  inputs: {
    readonly sequence: number;
    readonly room: OccurrenceAddress;
    readonly paid: boolean;
    readonly owner: SemanticAddress | undefined;
    readonly resolution: PurchaseResolution;
  },
): ChronologyWalkState {
  const { branch } = state;
  if (branch === undefined) return state;
  const roomKey = semanticAddressKey(inputs.room);
  const resolution =
    inputs.owner === undefined
      ? contractFailure(`a purchase in ${roomKey} has no ranked action row`)
      : inputs.resolution;
  const publication = purchasePriceContextPublication({
    catalog: context.catalog,
    sequence: inputs.sequence,
    ...(inputs.owner === undefined ? {} : { owner: inputs.owner }),
    room: inputs.room,
    firstPaidPurchase: inputs.paid && !state.paidPurchaseRooms.has(roomKey),
    state: branch.state,
    ...(resolution.kind === 'priced'
      ? { venue: resolution.venue }
      : { unpriced: resolution as PurchasePriceUnpriced }),
  });
  const paidPurchaseRooms =
    !inputs.paid || state.paidPurchaseRooms.has(roomKey)
      ? state.paidPurchaseRooms
      : new Set([...state.paidPurchaseRooms, roomKey]);
  return Object.freeze({
    ...state,
    purchasePriceContexts: new Map(state.purchasePriceContexts).set(
      inputs.owner === undefined
        ? `${roomKey}#${inputs.sequence}`
        : semanticAddressKey(inputs.owner),
      publication,
    ),
    paidPurchaseRooms,
  });
}

function authoredRoom(
  context: ChronologyWalkContext,
  origin: SemanticAddress,
): CanonicalAuthoredRoom | undefined {
  const room = context.rooms.get(semanticAddressKey(origin));
  return room?.kind === 'authored' ? room : undefined;
}

/**
 * What a Well generation buys, at the Well's roll state where it settles. A
 * missing Well, an unpinned slot or an absent roll is the purchase's own finding.
 */
function stygianWellVenue(
  room: CanonicalAuthoredRoom,
  generationKey: StygianWellGenerationKey,
  roll: FeatureRollWalk | undefined,
): PurchaseResolution {
  if (room.stygianWell === undefined) return unresolvedItem;
  const view = wellOccurrenceView(room);
  const itemKey = stygianWellGenerationItemKey(view, generationKey);
  if (itemKey === undefined || itemKey === null) return unresolvedItem;
  const rollKey =
    generationKey === 'travelDealRefill'
      ? roll?.feature === 'stygianWell'
        ? roll.refill?.rollKey
        : undefined
      : parseStygianWellGenerationKey(generationKey)?.rollKey;
  // A refill bought before any restock is refused with its own finding.
  if (rollKey === undefined) return unresolvedItem;
  const twistResultKey =
    itemKey === 'RandomStoreItem'
      ? stygianWellGenerationTwistResultKey(view, generationKey)
      : undefined;
  return priced({
    kind: 'stygianWell',
    itemKey,
    rollKey,
    ...(twistResultKey === undefined || twistResultKey === null ? {} : { twistResultKey }),
  });
}

/** A Well purchase's price context, read before it settles. */
export function withWellPurchasePrice(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: Extract<HistoryEvent, { readonly kind: 'wellPurchase' }>,
): ChronologyWalkState {
  const room = authoredRoom(context, event.origin);
  if (room === undefined)
    return withPurchasePrice(context, state, {
      sequence: event.sequence,
      room: event.origin as OccurrenceAddress,
      paid: true,
      owner: undefined,
      resolution: contractFailure('a Well purchase has no authored room'),
    });
  const owner = rankedRow(
    room,
    (reference) =>
      reference.kind === 'purchaseStygianWellOffer' &&
      reference.generationKey === event.generationKey,
  );
  return withPurchasePrice(context, state, {
    sequence: event.sequence,
    room: room.origin,
    paid: true,
    owner,
    resolution: stygianWellVenue(
      room,
      event.generationKey,
      state.featureRolls.get(featureRollWalkKey(semanticAddressKey(room.origin), 'stygianWell')),
    ),
  });
}

/** What a Shrine order buys: its authored item at its delivery delay. */
function hermesShrineOrderVenue(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  generationKey: HermesShrineGenerationKey,
): PurchaseResolution {
  const shrine = room.hermesShrine;
  if (shrine === undefined) return unresolvedItem;
  const slotKey = hermesShrineInitialSlotKey(generationKey);
  if (generationKey !== 'travelDealRefill' && slotKey === undefined)
    return contractFailure(`Shrine generation ${generationKey} names no slot`);
  const offer =
    slotKey === undefined ? shrine.travelDealRefill?.offer : shrine.offerBySlot[slotKey];
  if (offer === undefined || offer === null) return unresolvedItem;
  const itemKey = catalog.rewards.shops.byKey.SurfaceShop?.groups.values
    .flatMap((group) => group.options.values)
    .find((option) => option.rewardType === offer.rewardType)?.key;
  return itemKey === undefined
    ? contractFailure(`the Shrine declares no option for ${offer.rewardType}`)
    : priced({ kind: 'hermesShrine', itemKey, delay: offer.delay, stage: 'order' });
}

/** A Hermes Shrine purchase's price context, read before it settles. */
export function withHermesShrinePurchasePrice(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: Extract<HistoryEvent, { readonly kind: 'hermesShrinePurchaseReached' }>,
): ChronologyWalkState {
  const room = authoredRoom(context, event.origin);
  if (room === undefined)
    return withPurchasePrice(context, state, {
      sequence: event.sequence,
      room: event.origin as OccurrenceAddress,
      paid: true,
      owner: undefined,
      resolution: contractFailure('a Shrine purchase has no authored room'),
    });
  const resolution = hermesShrineOrderVenue(context.catalog, room, event.generationKey);
  return withPurchasePrice(context, state, {
    sequence: event.sequence,
    room: room.origin,
    paid: true,
    owner: rankedRow(
      room,
      (reference) =>
        reference.kind === 'purchaseHermesShrineOffer' &&
        reference.generationKey === event.generationKey,
    ),
    resolution,
  });
}

/** A Shrine rush's price context, paid at its own row. */
export function withHermesShrineRushPrice(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: Extract<HistoryEvent, { readonly kind: 'hermesShrineRushReached' }>,
): ChronologyWalkState {
  const room = authoredRoom(context, event.origin);
  const roomAddress = (room?.origin ?? event.origin) as OccurrenceAddress;
  const owner =
    room === undefined
      ? undefined
      : rankedRow(
          room,
          (reference) =>
            reference.kind === 'rushHermesShrineOffer' &&
            reference.generationKey === event.generationKey,
        );
  const rush: HermesShrineRush =
    room === undefined
      ? Object.freeze({ resolution: contractFailure('a Shrine rush has no priced purchase') })
      : hermesShrineRush(room, event.generationKey, state.purchasePriceContexts);
  if (rush.context === undefined || owner === undefined || state.branch === undefined)
    return withPurchasePrice(context, state, {
      sequence: event.sequence,
      room: roomAddress,
      paid: true,
      owner,
      resolution: rush.resolution,
    });
  return Object.freeze({
    ...state,
    purchasePriceContexts: new Map(state.purchasePriceContexts).set(
      semanticAddressKey(owner),
      Object.freeze({ sequence: event.sequence, owner, room: roomAddress, context: rush.context }),
    ),
  });
}

interface HermesShrineRush {
  readonly resolution: PurchaseResolution;
  readonly context?: PurchasePriceContext;
}

/**
 * A Shrine rush's price context: the one its purchase read, since the rush
 * price is fixed with the offer and only the room's first purchase, always
 * earlier, reprices it. The purchase already made the room's first paid purchase.
 */
function hermesShrineRush(
  room: CanonicalAuthoredRoom,
  generationKey: HermesShrineGenerationKey,
  contexts: ReadonlyMap<string, PurchasePriceContextPublication>,
): HermesShrineRush {
  const purchaseOwner = rankedRow(
    room,
    (reference) =>
      reference.kind === 'purchaseHermesShrineOffer' && reference.generationKey === generationKey,
  );
  const purchase =
    purchaseOwner === undefined ? undefined : contexts.get(semanticAddressKey(purchaseOwner));
  const ordered = purchase?.context;
  const resolution: PurchaseResolution =
    purchase === undefined
      ? contractFailure('a Shrine rush has no priced purchase')
      : ordered === undefined
        ? (purchase.unpriced ?? contractFailure('a Shrine purchase has no price context'))
        : ordered.venue.kind !== 'hermesShrine'
          ? contractFailure('a Shrine rush follows a purchase of another venue')
          : priced({ ...ordered.venue, stage: 'rush' });
  return resolution.kind !== 'priced' || ordered === undefined
    ? Object.freeze({ resolution })
    : Object.freeze({
        resolution,
        context: Object.freeze({
          venue: resolution.venue,
          firstPaidPurchase: false,
          vowRank: ordered.vowRank,
          activeVoucherItemKeys: ordered.activeVoucherItemKeys,
        }),
      });
}

/** What a World Shop item buys: its stocked option, unresolved while blank. */
function worldShopVenue(
  room: CanonicalAuthoredRoom,
  optionKey: string | null | undefined,
): PurchaseResolution {
  const shop = room.entryState;
  return shop === undefined
    ? contractFailure(`${room.gameName} sells without a Shop`)
    : optionKey === undefined || optionKey === null
      ? unresolvedItem
      : priced({ kind: 'worldShop', profileKey: shop.profileKey, itemKey: optionKey });
}

/**
 * A World Shop purchase, its Travel Deal refill, the Echo duplicate or the
 * Contract pedestal item, read before it settles; other points buy nothing.
 */
export function withAcquisitionPointPrice(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: Extract<HistoryEvent, { readonly kind: 'acquisitionPointReached' }>,
): ChronologyWalkState {
  const room = authoredRoom(context, event.origin);
  if (room === undefined) return state;
  const record = (
    paid: boolean,
    owner: SemanticAddress | undefined,
    resolution: PurchaseResolution,
  ) =>
    withPurchasePrice(context, state, {
      sequence: event.sequence,
      room: room.origin,
      paid,
      owner,
      resolution,
    });
  if (event.point === INFERNAL_CONTRACT_PEDESTAL_SITE_KEY)
    return record(
      false,
      rankedRow(room, (reference) => reference.kind === 'interactInfernalContractPedestal'),
      priced({ kind: 'free' }),
    );
  const shop = room.entryState;
  const worldShop = (optionKey: string | null | undefined) => worldShopVenue(room, optionKey);
  const offered = room.roomActionRoster.rows.find(
    (row) =>
      !row.stale &&
      row.rank !== null &&
      row.reference.kind === 'interactShopOffer' &&
      event.point === `shopOffer:${row.reference.offerKey}`,
  );
  if (offered?.reference.kind === 'interactShopOffer') {
    const offerKey = offered.reference.offerKey;
    return record(
      true,
      offered.owner,
      worldShop(shop?.offers.find((offer) => offer.offerKey === offerKey)?.optionKey),
    );
  }
  if (event.point.startsWith('shopOffer:'))
    return record(true, undefined, contractFailure(`${event.point} has no ranked action row`));
  if (event.siteKey !== 'roomExit') return state;
  const entryKey = event.entryKey;
  const owner = rankedRow(
    room,
    (reference) =>
      reference.kind === 'interactAcquisitionEntry' &&
      reference.siteKey === 'roomExit' &&
      reference.entryKey === entryKey,
  );
  if (entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY)
    return record(true, owner, worldShop(shop?.travelDealRefill?.optionKey));
  if (entryKey === ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY)
    return record(false, owner, priced({ kind: 'free' }));
  return state;
}

/**
 * The price context a purchase not yet in the plan would read where a new
 * action of its room settles: the same venue its settlement resolves, at the
 * point's state. Undefined for an action that buys nothing.
 */
export function candidatePurchasePriceContext(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  reference: RoomActionReference,
  point: RoomActionPoint,
  contexts: ReadonlyMap<string, PurchasePriceContextPublication>,
): PurchasePriceContext | PurchasePriceUnpriced | undefined {
  const at = (resolution: PurchaseResolution, paid: boolean) =>
    resolution.kind !== 'priced'
      ? resolution
      : purchasePriceContext(
          catalog,
          point.branch.state,
          resolution.venue,
          paid && !point.paidPurchase,
        );
  switch (reference.kind) {
    case 'purchaseStygianWellOffer':
      return at(stygianWellVenue(room, reference.generationKey, point.stygianWell), true);
    case 'purchaseHermesShrineOffer':
      return at(hermesShrineOrderVenue(catalog, room, reference.generationKey), true);
    case 'rushHermesShrineOffer': {
      const rush = hermesShrineRush(room, reference.generationKey, contexts);
      if (rush.context !== undefined) return rush.context;
      // Without a context the rush resolves only unpriced.
      return rush.resolution.kind === 'priced'
        ? { kind: 'contractFailure', detail: 'a priced Shrine rush has no price context' }
        : rush.resolution;
    }
    case 'interactShopOffer': {
      const offerKey = reference.offerKey;
      return at(
        worldShopVenue(
          room,
          room.entryState?.offers.find((offer) => offer.offerKey === offerKey)?.optionKey,
        ),
        true,
      );
    }
    case 'interactInfernalContractPedestal':
      return at(priced({ kind: 'free' }), false);
    case 'interactAcquisitionEntry':
      if (reference.siteKey !== 'roomExit') return undefined;
      if (reference.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY)
        return at(worldShopVenue(room, room.entryState?.travelDealRefill?.optionKey), true);
      if (reference.entryKey === ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY)
        return at(priced({ kind: 'free' }), false);
      return undefined;
    default:
      return undefined;
  }
}
