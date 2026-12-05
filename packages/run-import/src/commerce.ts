import {
  applyProjectCommand,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createInfernalContractPedestalAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  createShopOfferAddress,
  infernalContractPedestalOptionValues,
  TRAVEL_DEAL_REFILL_ENTRY_KEY,
  parseHermesShrineDeliveryEntryKey,
  semanticAddressKey,
  shopOfferOptionValues,
  type HermesShrineDelay,
  type HermesShrineGenerationKey,
  type HermesShrineSlotKey,
  type OccurrenceAddress,
  type OccurrenceId,
  type ProjectCommand,
  type RoomOccurrence,
  type SemanticAddress,
  type ShopState,
  type StygianWellGenerationKey,
  type StygianWellSlotKey,
  hermesShrineInitialSlotKey,
  INITIAL_ROLL_KEY,
  parseStygianWellGenerationKey,
  purgingPoolRerolls,
  stygianWellGenerationKey,
  stygianWellPurchasedGenerationKeys,
  stygianWellRerolls,
} from '@run-planner/engine/authored-project';
import {
  HERMES_SHRINE_SHOP_PROFILE_KEY,
  STYGIAN_WELL_SHOP_PROFILE_KEY,
} from '@run-planner/engine/catalog-schema';
import {
  locallyValidRewardOffers,
  offerGod,
  type ShopOptionSelection,
} from '@run-planner/engine/reward-kernel';
import {
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  purgingPoolCandidateForProjectEvaluationAssembly,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import type {
  RunRecordRoom,
  RunRecordStockOption,
  RunRecordStore,
  RunRecordStoreKind,
} from './run-record/model';
import { insertRoomAction, roomActionAddress } from './actions';
import type { RunImportContext } from './import';
import type { RoomView } from './room-view';
import type { RunImportArea } from './report';
import { isQuestionFinding } from './areas';
import { authoredOccurrence, occurrenceIdOf } from './occurrences';
import { authorAcceptedAnswer } from './open-questions';
import { applyFeatureRerolls } from './rerolls';

type Origin<K extends SemanticAddress['kind']> = Extract<SemanticAddress, { readonly kind: K }>;

/** A store profile's slots in stock order, as the catalog declares them. */
const profileSlots = <T extends string>(context: RunImportContext, profileKey: string) =>
  (context.catalog.rewards.shops.byKey[profileKey]?.slots.values.map((slot) => slot.key) ??
    []) as unknown as readonly T[];
const shrineSlots = (context: RunImportContext) =>
  profileSlots<HermesShrineSlotKey>(context, HERMES_SHRINE_SHOP_PROFILE_KEY);
const wellSlots = (context: RunImportContext) =>
  profileSlots<StygianWellSlotKey>(context, STYGIAN_WELL_SHOP_PROFILE_KEY);
/** The Pool's realized list is the authored model's three slots, in sale-slot order. */
const POOL_SLOTS = ['left', 'middle', 'right'] as const;

interface StoreVisit {
  readonly roomIndex: number;
  readonly room: RunRecordRoom;
  readonly store: RunRecordStore;
}

/** The occurrence's record visit that holds an offered store of this kind. */
function storeVisit(
  context: RunImportContext,
  occurrenceId: string,
  kind: RunRecordStoreKind,
): StoreVisit | undefined {
  for (const { index: roomIndex, room } of context.visitRooms(occurrenceId)) {
    if (room.store?.kind !== kind) continue;
    return offeredStore(context, room, room.store, roomIndex)
      ? { roomIndex, room, store: room.store }
      : undefined;
  }
  return undefined;
}

/**
 * Every room rolls Well and Shrine stock with no anchor check (RunLogic.lua
 * 630-636), so stock the player never touched may never have spawned. It is
 * ignored where the catalog declares no host for its kind. An unspawned Well
 * blocks nothing and is ignored too; an unspawned Shrine is still a store, its
 * stock blocking the room's exit rewards, which the engine stands on None. Any
 * use of stock on a room that cannot host it is a break in the catalog's host
 * declarations, and the plan stops there.
 */
function offeredStore(
  context: RunImportContext,
  room: RunRecordRoom,
  store: RunRecordStore,
  roomIndex: number,
): boolean {
  const declaration = context.catalog.rooms.byKey[room.name];
  const hosted =
    store.kind === 'well'
      ? declaration?.roomShop !== undefined
      : store.kind === 'hermesShrine'
        ? declaration?.surfaceShop !== undefined
        : true;
  // The store's own object and screen, by their record use and reroll names.
  const objects = context.catalog.roomFeatureObjects;
  const object =
    store.kind === 'well'
      ? objects.stygianWell
      : store.kind === 'hermesShrine'
        ? objects.hermesShrine
        : undefined;
  const screen: string | undefined =
    store.kind === 'well' ? objects.stygianWell.screenName : undefined;
  const used =
    (store.purchases?.length ?? 0) > 0 ||
    (store.unstockedPurchases?.length ?? 0) > 0 ||
    (store.purchaseCount ?? 0) > 0 ||
    (object !== undefined && (room.uses[object.objectName] ?? 0) > 0) ||
    (screen !== undefined && (room.spentRerolls?.[screen] ?? 0) > 0);
  if (!hosted && used)
    context.halt({
      area: store.kind === 'well' ? 'well' : 'shop',
      code: 'stockOnNonHost',
      record: record(roomIndex),
    });
  return hosted && (used || store.kind === 'hermesShrine' || store.spawned !== false);
}

/** Every entered occurrence that changed since the last sweep, in plan order. */
function pendingOccurrences(
  context: RunImportContext,
): readonly { readonly biomeKey: string; readonly occurrence: RoomOccurrence }[] {
  return context
    .assembly()
    .project.route.biomes.flatMap((biome) =>
      (biome.topology?.occurrences ?? [])
        .filter((occurrence) => context.pending(occurrence.occurrenceId))
        .map((occurrence) => ({ biomeKey: biome.biomeKey, occurrence })),
    );
}

const record = (roomIndex: number) => ({ roomIndex, visit: 0 });

/**
 * Answers the Shrine's Travel Deal refill, a derived pickup's payload and the
 * Anvil of Fates result from the record. Store stock is the Overview's
 * (`readStoreOverview`), never a question's answer.
 */
export function answerCommerce(context: RunImportContext, reason: SemanticFinding): boolean {
  const origin = reason.origin;
  if (origin.kind === 'roomFeature' && reason.code === 'hermesShrineTravelDealRefillMissing')
    return answerShrineRefill(context, origin);
  if (origin.kind === 'acquisitionEntry' && reason.code === 'rewardMissing')
    return answerAcquisitionEntry(context, origin);
  if (
    origin.kind === 'acquisitionRole' &&
    reason.code === 'rewardMissing' &&
    reason.evidence['pickupEffect'] === 'anvilOfFates'
  )
    return answerAnvil(context, origin);
  return false;
}

/** Whether a Shop option is the record's stock item: its name, boost and boon god. */
function stockMatches(
  context: RunImportContext,
  profileKey: string,
  offerKey: string,
  stock: RunRecordStockOption,
  value: ShopOptionSelection,
): boolean {
  const profile = context.catalog.rewards.shops.byKey[profileKey];
  const option =
    profile?.groups.byKey[profile.slots.byKey[offerKey]?.groupKey ?? '']?.options.byKey[
      value.optionKey
    ];
  if (option === undefined) return false;
  if (stock.name !== option.key && stock.name !== option.rewardType) return false;
  if ((stock.boosted === true) !== (option.boonRarityOverride !== undefined)) return false;
  if (stock.lootName !== undefined) return offerGod(value.offer) === stock.lootName;
  return true;
}

/** Whether the offer's god is named by its acquisition, as a blind box's is, not by the offer. */
function resolvesByAcquisition(context: RunImportContext, offer: { readonly rewardType: string }) {
  return (
    context.catalog.rewards.rewardTypes.byKey[offer.rewardType]?.sourceResolution?.kind ===
    'acquisitionRole'
  );
}

/**
 * A Shop slot as its room's record reads it: the options its recorded item
 * matches (`forced` where only a peer's draw rules the one item out), or,
 * where the record names no item or not its boon's god, the options the room
 * search decides among. Undefined when the record holds no stock for the Shop.
 */
type ShopSlotReading =
  | {
      readonly kind: 'read';
      readonly values: readonly ShopOptionSelection[];
      readonly forced?: true;
    }
  | { readonly kind: 'unknown'; readonly values: readonly ShopOptionSelection[] };

function readShopSlot(
  context: RunImportContext,
  offer: Origin<'shopOffer'>,
  shop: ShopState,
): ShopSlotReading | undefined {
  const profile = context.catalog.rewards.shops.byKey[shop.profileKey];
  const position = profile?.slots.values.findIndex((slot) => slot.key === offer.offerKey) ?? -1;
  const visit = storeVisit(context, offer.occurrenceId, 'worldShop');
  if (visit === undefined) return undefined;
  const options = shopOfferOptionValues(context.catalog, shop.profileKey, offer.offerKey);
  const stock = visit.store.stock.find((option) => option.slot === position + 1);
  if (stock === undefined) {
    const seen = new Set<string>();
    return {
      kind: 'unknown',
      values: options.filter((value) => {
        const key = JSON.stringify(value);
        if (seen.has(key)) return false;
        seen.add(key);
        return shopOptionSupported(context, offer, value);
      }),
    };
  }
  const matches = options.filter((value) =>
    stockMatches(context, shop.profileKey, offer.offerKey, stock, value),
  );
  const values = matches.filter((value) => shopOptionSupported(context, offer, value));
  // The one recorded item a peer's draw rules out: the peer's own recorded item replaces that draw.
  // A Mystery Boon matches once per god payload; its acquisition resolves the god.
  if (
    values.length === 0 &&
    matches.length > 0 &&
    new Set(matches.map((value) => value.optionKey)).size === 1
  )
    return { kind: 'read', values: [matches[0]!], forced: true };
  // A boon whose god the stock does not name is any god the room's next entry save accepts.
  const godOpen = (value: ShopOptionSelection) =>
    stock.lootName === undefined &&
    value.offer.payload !== undefined &&
    !resolvesByAcquisition(context, value.offer);
  return values.length > 1 && values.some(godOpen)
    ? { kind: 'unknown', values }
    : { kind: 'read', values };
}

/**
 * Stocks a Shop slot with the record's item, over whatever the slot holds:
 * settlement stocks a reached Shop with its own draws, and a recorded item
 * always replaces them.
 */
function restockShopSlot(
  context: RunImportContext,
  offer: Origin<'shopOffer'>,
  reading: Extract<ShopSlotReading, { readonly kind: 'read' }>,
): boolean {
  const holds = (value: ShopOptionSelection) => holdsShopOption(context, offer, value);
  const command = (value: ShopOptionSelection): ProjectCommand => ({
    kind: 'ReplaceShopOfferOption',
    offer,
    value,
  });
  if (reading.forced === true)
    return reading.values.some(holds) || context.apply(command(reading.values[0]!));
  return (
    reading.values.some(holds) || reading.values.some((value) => context.applyValid(command(value)))
  );
}

/**
 * A Shop's slots its record does not name, each with the options it may hold:
 * the room search decides them, as values the record leaves unknown.
 */
export function unknownShopSlots(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
): readonly {
  readonly offer: Origin<'shopOffer'>;
  readonly commands: readonly ProjectCommand[];
}[] {
  const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
  const shop = occurrence?.state.kind === 'shop' ? occurrence.state.shop : undefined;
  const slots = context.catalog.rewards.shops.byKey[shop?.profileKey ?? '']?.slots.values;
  if (shop === undefined || slots === undefined) return [];
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  return slots.flatMap((slot) => {
    const offer = createShopOfferAddress(biome, occurrenceId as OccurrenceId, slot.key);
    const reading = readShopSlot(context, offer, shop);
    return reading?.kind === 'unknown'
      ? [
          {
            offer,
            commands: reading.values.map((value): ProjectCommand => ({
              kind: 'ReplaceShopOfferOption',
              offer,
              value,
            })),
          },
        ]
      : [];
  });
}

/** Whether the slot already holds the option, as settlement's draw or an earlier answer. */
function holdsShopOption(
  context: RunImportContext,
  offer: Origin<'shopOffer'>,
  value: ShopOptionSelection,
): boolean {
  const project = context.assembly().project;
  try {
    return (
      applyProjectCommand(project, context.catalog, {
        kind: 'ReplaceShopOfferOption',
        offer,
        value,
      }) === project
    );
  } catch {
    return false;
  }
}

/** Whether the engine supports a Shop option there, leaving at most open questions. */
function shopOptionSupported(
  context: RunImportContext,
  offer: Origin<'shopOffer'>,
  value: ShopOptionSelection,
): boolean {
  const evaluation = context.candidates().evaluate({ kind: 'shopOfferOption', offer, value });
  return (
    evaluation.kind === 'shopOffer' &&
    evaluation.result.supported &&
    evaluation.result.findings.every(isQuestionFinding)
  );
}

/**
 * The Travel Deal refill's domain: the options of its triggering purchase's
 * slot that the engine supports for the refill. Its value is the room
 * search's to decide; undefined before a purchase triggers it.
 */
export function travelDealRefillValues(
  context: RunImportContext,
  offer: Origin<'shopOffer'>,
): readonly ShopOptionSelection[] | undefined {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    offer.biomeKey,
    offer.occurrenceId,
  );
  const shop = occurrence?.state.kind === 'shop' ? occurrence.state.shop : undefined;
  if (shop === undefined) return undefined;
  const site = createAcquisitionSiteAddress(
    createOccurrenceAddress(createBiomeAddress(offer.routeKey, offer.biomeKey), offer.occurrenceId),
    'roomExit',
  );
  const refill = derivedAcquisitionEntriesForProjectEvaluationAssembly(
    context.assembly(),
    site,
  ).find((entry) => entry.address.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY);
  if (refill?.kind !== 'travelDealRefill' || refill.sourceOfferKey === undefined) return undefined;
  return shopOfferOptionValues(context.catalog, shop.profileKey, refill.sourceOfferKey).filter(
    (value) => shopOptionSupported(context, offer, value),
  );
}

/**
 * The Contract pedestal's item is the one pedestal option its room used beyond
 * the stock it bought, in either Preboss form; collecting it is that use. An
 * uncollected pedestal leaves no trace in the record: the options it may be,
 * or undefined then.
 */
function recordedPedestalItem(
  context: RunImportContext,
  pedestal: Origin<'infernalContractPedestal'>,
): { readonly roomIndex: number; readonly values: readonly ShopOptionSelection[] } | undefined {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    pedestal.biomeKey,
    pedestal.occurrenceId,
  );
  const roomIndex = context.occurrences.firstVisit(pedestal.occurrenceId);
  if (occurrence === undefined || roomIndex === undefined) return undefined;
  const { room } = context.roomOf(roomIndex);
  const bought = new Map<string, number>();
  if (room.store?.kind === 'worldShop')
    for (const purchase of room.store.purchases ?? []) {
      const stock = room.store.stock.find((option) => option.slot === purchase.slot);
      if (stock !== undefined) bought.set(stock.name, (bought.get(stock.name) ?? 0) + 1);
    }
  const values = infernalContractPedestalOptionValues(context.catalog, occurrence.gameName);
  const unexplained = [...new Set(values.map((value) => value.offer.rewardType))].filter(
    (type) => (room.uses[type] ?? 0) > (bought.get(type) ?? 0),
  );
  if (unexplained.length !== 1) return undefined;
  return {
    roomIndex,
    values: values.filter((value) => value.offer.rewardType === unexplained[0]),
  };
}

/** Writes the record's pedestal item over its stock; false when none applies. */
function authorContractPedestal(
  context: RunImportContext,
  pedestal: Origin<'infernalContractPedestal'>,
  item: NonNullable<ReturnType<typeof recordedPedestalItem>>,
): boolean {
  for (const value of item.values) {
    const command: ProjectCommand = {
      kind: 'ReplaceInfernalContractPedestalOption',
      pedestal,
      value,
    };
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'infernalContractPedestalOption', pedestal, value });
    const project = context.assembly().project;
    if (
      evaluation.kind !== 'infernalContractPedestal' ||
      !evaluation.result.supported ||
      !evaluation.result.findings.every(isQuestionFinding) ||
      // The stock may already hold the record's item.
      (applyProjectCommand(project, context.catalog, command) !== project &&
        !context.applyValid(command))
    )
      continue;
    // Its collection is the room search's move, which this record fact allows.
    context.used.add(pedestalTakenKey(pedestal.occurrenceId));
    return true;
  }
  return false;
}

const pedestalTakenKey = (occurrenceId: string) => `pedestalTaken:${occurrenceId}`;

/** Whether the room took its Contract pedestal's item: the record names the item it used. */
export const recordedPedestalTaken = (context: RunImportContext, occurrenceId: string): boolean =>
  context.used.has(pedestalTakenKey(occurrenceId));

/**
 * A spawned pedestal's recorded item, once its settlement has stocked it: the
 * record's item replaces the draw, which stays when the record shows none.
 */
function importContractPedestal(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
): void {
  const used = `contractPedestal:${occurrence.occurrenceId}`;
  if (context.used.has(used) || (occurrence.infernalContractPedestal?.reward ?? null) === null)
    return;
  context.used.add(used);
  const pedestal = createInfernalContractPedestalAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrence.occurrenceId,
  );
  const item = recordedPedestalItem(context, pedestal);
  if (item === undefined || authorContractPedestal(context, pedestal, item)) return;
  context.note({
    area: 'shop',
    reason: 'refused',
    address: pedestal,
    record: record(item.roomIndex),
  });
}

/** The Shrine's recorded option for each slot, by its slot's group. */
function recordedShrineStock(context: RunImportContext, visit: StoreVisit) {
  const profile = context.catalog.rewards.shops.byKey[HERMES_SHRINE_SHOP_PROFILE_KEY];
  return shrineSlots(context).map((slotKey, index) => {
    const stock = visit.store.stock.find((option) => option.slot === index + 1);
    const option = profile?.groups.byKey[
      profile.slots.byKey[slotKey]?.groupKey ?? ''
    ]?.options.values.find(
      (candidate) => candidate.key === stock?.name || candidate.rewardType === stock?.name,
    );
    return { slotKey, rewardType: option?.rewardType };
  });
}

/** Writes each recorded Shrine item over the item its slot was stocked with, in one edit. */
function restockShrine(
  context: RunImportContext,
  address: OccurrenceAddress,
  visit: StoreVisit,
  shrine: NonNullable<RoomOccurrence['hermesShrine']>,
): void {
  const restock = recordedShrineStock(context, visit).filter(
    ({ slotKey, rewardType }) =>
      rewardType !== undefined && shrine.offerBySlot[slotKey]?.rewardType !== rewardType,
  );
  if (
    restock.length > 0 &&
    !context.transaction(() =>
      restock.every(({ slotKey, rewardType }) =>
        context.apply({
          kind: 'ReplaceHermesShrineOffer',
          occurrence: address,
          slotKey,
          value: { rewardType: rewardType! },
        }),
      ),
    )
  )
    context.note({
      area: 'shop',
      reason: 'refused',
      address: createRoomFeatureAddress(address, { kind: 'hermesShrinePresence' }),
      record: record(visit.roomIndex),
    });
}

/**
 * The Shrine's Travel Deal refill is the option its first rush left in the
 * rushed slot, with that option's delayed purchase: answered when the plan asks
 * for it, or written over the item the rush's edit stocked.
 */
function answerShrineRefill(context: RunImportContext, feature: Origin<'roomFeature'>): boolean {
  if (restockShrineRefill(context, feature.biomeKey, feature.occurrenceId)) return true;
  context.refuse();
  return false;
}

function restockShrineRefill(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
): boolean {
  const visit = storeVisit(context, occurrenceId, 'hermesShrine');
  const refill = visit?.store.refill;
  const used = `shrineRefill:${occurrenceId}`;
  if (visit === undefined || refill === undefined || context.used.has(used)) return false;
  const option = context.catalog.rewards.shops.byKey[HERMES_SHRINE_SHOP_PROFILE_KEY]?.groups.values
    .flatMap((group) => group.options.values)
    .find(
      (candidate) =>
        candidate.key === refill.option.name || candidate.rewardType === refill.option.name,
    );
  const address = createOccurrenceAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrenceId as OccurrenceId,
  );
  const stocked = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)
    ?.hermesShrine?.travelDealRefill?.offer;
  if (
    option === undefined ||
    (stocked?.rewardType !== option.rewardType &&
      !context.applyValid({
        kind: 'ReplaceHermesShrineTravelDealRefill',
        occurrence: address,
        value: { rewardType: option.rewardType },
      }))
  )
    return false;
  context.used.add(used);
  if (refill.purchase !== undefined)
    importShrineDelay(context, biomeKey, occurrenceId, visit, refill.purchase, 'travelDealRefill');
  return true;
}

function roomShopItems(context: RunImportContext): ReadonlySet<string> {
  return new Set(
    context.catalog.rewards.shops.byKey[STYGIAN_WELL_SHOP_PROFILE_KEY]?.groups.values.flatMap(
      (group) => group.options.values.map((option) => option.key),
    ) ?? [],
  );
}

/** A Shrine delivery's item, from the Shrine slot its entry names. */
function shrineDeliveryRewardTypes(
  context: RunImportContext,
  entry: Origin<'acquisitionEntry'>,
): readonly string[] | undefined {
  const parsed = parseHermesShrineDeliveryEntryKey(entry.entryKey);
  if (parsed === undefined) return undefined;
  const shrine = authoredOccurrence(
    context.assembly().project,
    parsed.biomeKey,
    parsed.sourceOccurrenceId,
  )?.hermesShrine;
  const slotKey = hermesShrineInitialSlotKey(parsed.generationKey);
  const rewardType =
    slotKey === undefined
      ? shrine?.travelDealRefill?.offer?.rewardType
      : shrine?.offerBySlot[slotKey]?.rewardType;
  return rewardType === undefined ? undefined : [rewardType];
}

/**
 * The givers of the host's recorded screens no answer has taken yet, in the
 * order of their first such screen, less the hidden gods its other pickups
 * already opened on and whose screens are still to be answered (two boxes in
 * one room open on two screens' gods), and less the screens its bought boons
 * of a named god still need.
 */
function unclaimedScreenGivers(
  context: RunImportContext,
  entry: Origin<'acquisitionEntry'>,
  visits: readonly RoomView[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  const answered = new Map<string, number>();
  const bought = new Map<string, number>();
  for (const { index: roomIndex, room } of visits) {
    for (const [position, screen] of room.traitScreens.entries()) {
      const tally = context.used.has(`screen:${roomIndex}:${position}`) ? answered : counts;
      tally.set(screen.giver, (tally.get(screen.giver) ?? 0) + 1);
    }
    if (room.store?.kind !== 'worldShop') continue;
    for (const purchase of room.store.purchases ?? []) {
      const god = room.store.stock.find((option) => option.slot === purchase.slot)?.lootName;
      if (god !== undefined) bought.set(god, (bought.get(god) ?? 0) + 1);
    }
  }
  // A bought boon whose screen is not answered yet takes one of its god's.
  for (const [god, count] of bought)
    if (counts.has(god))
      counts.set(god, counts.get(god)! - Math.max(0, count - (answered.get(god) ?? 0)));
  const hostId = occurrenceIdOf(entry);
  const host =
    hostId === undefined
      ? undefined
      : authoredOccurrence(context.assembly().project, entry.biomeKey, hostId);
  for (const site of Object.values(host?.acquisitionSites ?? {}))
    for (const [entryKey, state] of Object.entries(site?.pickupEntries ?? {})) {
      if (entryKey === entry.entryKey) continue;
      const god = state === null || state === undefined ? undefined : offerGod(state.offer);
      if (god === undefined) continue;
      // A box whose god's screen is answered already took it from the counts.
      if (state?.traitOffersByAcquisitionRole['hiddenSource'] != null) continue;
      counts.set(god, (counts.get(god) ?? 0) - 1);
    }
  return counts;
}

/**
 * A derived pickup's payload, such as a Shrine delivery or a Mystery Boon's
 * hidden god: its reward type, and for a boon the god whose loot its room's
 * uses or screens name.
 */
function answerAcquisitionEntry(
  context: RunImportContext,
  entry: Origin<'acquisitionEntry'>,
): boolean {
  const derived = derivedAcquisitionEntriesForProjectEvaluationAssembly(
    context.assembly(),
    entry.site,
  ).find((candidate) => semanticAddressKey(candidate.address) === semanticAddressKey(entry));
  const hostId = occurrenceIdOf(entry);
  const rewardTypes = derived?.rewardTypes ?? shrineDeliveryRewardTypes(context, entry);
  if (rewardTypes === undefined || hostId === undefined) return false;
  const visits = context.visitRooms(hostId);
  const rooms = visits.map((visit) => visit.room);
  const named = (source: string) =>
    rooms.some(
      (room) =>
        (room.uses[source] ?? 0) > 0 || room.traitScreens.some((screen) => screen.giver === source),
    );
  const values = rewardTypes.flatMap((rewardType) =>
    locallyValidRewardOffers(context.catalog.rewards, rewardType),
  );
  const unclaimed = unclaimedScreenGivers(context, entry, visits);
  // A box opens on the giver of the earliest screen still unclaimed, in the record's order.
  const screenOrder = [...unclaimed.keys()];
  const ordered = [
    ...values
      .filter((value) => (unclaimed.get(offerGod(value) ?? '') ?? 0) > 0)
      .sort(
        (left, right) =>
          screenOrder.indexOf(offerGod(left)!) - screenOrder.indexOf(offerGod(right)!),
      ),
    ...values.filter(
      (value) =>
        (unclaimed.get(offerGod(value) ?? '') ?? 0) <= 0 &&
        offerGod(value) !== undefined &&
        named(offerGod(value)!),
    ),
    ...values.filter((value) => !(offerGod(value) !== undefined && named(offerGod(value)!))),
  ];
  const supported = ordered.filter((value) => {
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'acquisitionEntryOffer', entry, value });
    return (
      evaluation.kind === 'acquisitionEntryOffer' &&
      evaluation.result.supported &&
      evaluation.result.findings.every(isQuestionFinding)
    );
  });
  const commands = supported.map((value): ProjectCommand => ({
    kind: 'ReplaceAcquisitionEntryOffer',
    entry,
    value,
  }));
  // One reward type with a god the record names, or none, is the record's answer.
  const recorded = (value: (typeof values)[number]) =>
    rewardTypes.length === 1 && (offerGod(value) === undefined || named(offerGod(value)!));
  for (const [index, value] of supported.entries()) {
    if (!recorded(value)) break;
    if (context.applyValid(commands[index]!)) return true;
  }
  const guessed = commands.filter((_command, index) => !recorded(supported[index]!));
  // Several reward types, or a god no room record names: what the next entry save accepts.
  const roomIndex = visits[0]?.index;
  const answer =
    roomIndex === undefined || guessed.length === 0
      ? undefined
      : authorAcceptedAnswer(
          context,
          roomIndex,
          guessed.map((command) => [command]),
          { area: 'reward', address: entry },
        );
  if (answer === undefined) {
    if (supported.length === 0) context.refuse();
    return false;
  }
  context.note({
    area: 'reward',
    reason: 'notInRecord',
    address: entry,
    applied: answer.commands[0]!,
    ...(answer.alternatives.length === 0 ? {} : { alternatives: answer.alternatives }),
    record: record(roomIndex!),
  });
  return true;
}

const isHammer = (context: RunImportContext, traitKey: string) =>
  context.catalog.traitGivers.values.some(
    (giver) => giver.providerKind === 'hammer' && giver.traitKeys.includes(traitKey),
  );

/** The Anvil of Fates result is the Hammer its room lost and the two it gained. */
function answerAnvil(context: RunImportContext, acquisition: Origin<'acquisitionRole'>): boolean {
  const occurrenceId = occurrenceIdOf(acquisition);
  if (occurrenceId === undefined) return false;
  for (const { room } of context.visitRooms(occurrenceId)) {
    const traits = room.traits;
    const added = traits.acquired
      .map((trait) => trait.name)
      .filter((name) => isHammer(context, name));
    const removed = traits.removed.filter((name) => isHammer(context, name));
    if (added.length !== 2 || removed.length > 1) continue;
    if (
      context.applyValid({
        kind: 'ReplaceAnvilResult',
        acquisition,
        value: {
          kind: 'anvilOfFates',
          removedTraitKey: removed[0] ?? null,
          addedTraitKeys: [added[0]!, added[1]!],
        },
      })
    )
      return true;
    context.refuse();
    return false;
  }
  return false;
}

/**
 * Stage 1, the stores of an entered room as its entry save holds them:
 * presence, Shop and Shrine stock with the Shrine's delays, the Contract
 * pedestal's item and an opened Well's stock. A Shop slot the record does not
 * name is the room search's (`unknownShopSlots`).
 */
export function readStoreOverview(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
): void {
  readShopStock(context, biomeKey, occurrence);
  const current = () =>
    authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId) ?? occurrence;
  noteUnreadPurchases(context, biomeKey, current());
  importContractPedestal(context, biomeKey, current());
  readShrine(context, biomeKey, occurrence);
  readWell(context, biomeKey, occurrence);
}

/**
 * What a room's stores show during it, authored once their room is entered:
 * the Shrine's Travel Deal refill once a rush stocks it, an opened Well's
 * rerolls and purchases, and Pool sales. Shop and Shrine purchases are the
 * room search's moves (`recordedPurchases`).
 */
export function importCommerce(context: RunImportContext): void {
  for (const { biomeKey, occurrence } of pendingOccurrences(context)) {
    importShrineRefill(context, biomeKey, occurrence);
    importWell(context, biomeKey, occurrence);
    importPool(context, biomeKey, occurrence);
  }
}

/** Notes a record answer the engine refused, once per key. */
function noteOnce(
  context: RunImportContext,
  key: string,
  area: RunImportArea,
  reason: 'refused' | 'notInRecord' | 'assumption',
  address: SemanticAddress,
  roomIndex: number,
  applied?: ProjectCommand,
): void {
  if (context.used.has(key)) return;
  context.used.add(key);
  context.note({
    area,
    reason,
    address,
    ...(applied === undefined ? {} : { applied }),
    record: record(roomIndex),
  });
}

/** A reached Shop's recorded stock: each recorded item replaces the slot's draw. */
function readShopStock(context: RunImportContext, biomeKey: string, occurrence: RoomOccurrence) {
  const used = `shopStock:${occurrence.occurrenceId}`;
  const visit = storeVisit(context, occurrence.occurrenceId, 'worldShop');
  const initial = occurrence.state.kind === 'shop' ? occurrence.state.shop : undefined;
  const slots = context.catalog.rewards.shops.byKey[initial?.profileKey ?? '']?.slots.values;
  if (context.used.has(used) || initial === undefined || visit === undefined || slots === undefined)
    return;
  context.used.add(used);
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  for (const slot of slots) {
    const current = authoredOccurrence(
      context.assembly().project,
      biomeKey,
      occurrence.occurrenceId,
    );
    const shop = current?.state.kind === 'shop' ? current.state.shop : undefined;
    if (shop === undefined) return;
    const offer = createShopOfferAddress(biome, occurrence.occurrenceId, slot.key);
    const reading = readShopSlot(context, offer, shop);
    if (reading?.kind === 'read' && !restockShopSlot(context, offer, reading))
      context.note({
        area: 'shop',
        reason: 'refused',
        address: offer,
        record: record(visit.roomIndex),
      });
  }
}

/** A Shop whose purchases the record could not tell apart buys nothing, as an unread fact. */
function noteUnreadPurchases(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
): void {
  const used = `shopPurchases:${occurrence.occurrenceId}`;
  const visit = storeVisit(context, occurrence.occurrenceId, 'worldShop');
  if (context.used.has(used) || visit === undefined || occurrence.state.kind !== 'shop') return;
  context.used.add(used);
  if (visit.store.purchases === undefined)
    context.note({
      area: 'shop',
      reason: 'notInRecord',
      address: createOccurrenceAddress(
        createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
        occurrence.occurrenceId,
      ),
      record: record(visit.roomIndex),
    });
}

/** A store's recorded purchases, by the record key of their stock item: bought and rushed counts. */
export type RecordedPurchases = ReadonlyMap<
  string,
  { readonly bought: number; readonly rushed: number }
>;

/**
 * An occurrence's recorded Shop and Shrine purchases: each stock slot bought
 * (`shop:<offer>` or `shrine:<generation>`), its rushes, and a Shrine's
 * Travel Deal refill. A World Shop's refill purchase is in no purchase list:
 * the room search reads it from the room's uses.
 */
export function recordedPurchases(
  context: RunImportContext,
  occurrenceId: string,
): RecordedPurchases {
  const purchases = new Map<string, { bought: number; rushed: number }>();
  const add = (key: string, rushed: boolean) => {
    const counts = purchases.get(key) ?? { bought: 0, rushed: 0 };
    purchases.set(key, {
      bought: counts.bought + 1,
      rushed: counts.rushed + (rushed ? 1 : 0),
    });
  };
  const shop = storeVisit(context, occurrenceId, 'worldShop');
  if (shop !== undefined) {
    const occurrence = authoredOccurrence(
      context.assembly().project,
      context.occurrences.biomeOfRoom[shop.roomIndex]!,
      occurrenceId,
    );
    const profileKey =
      occurrence?.state.kind === 'shop' ? occurrence.state.shop?.profileKey : undefined;
    const slots = context.catalog.rewards.shops.byKey[profileKey ?? '']?.slots.values ?? [];
    for (const purchase of shop.store.purchases ?? []) {
      const slotKey = slots[purchase.slot - 1]?.key;
      if (slotKey !== undefined) add(`shop:${slotKey}`, false);
    }
  }
  const shrine = storeVisit(context, occurrenceId, 'hermesShrine');
  if (shrine !== undefined) {
    for (const purchase of shrine.store.purchases ?? []) {
      const slotKey = shrineSlots(context)[purchase.slot - 1];
      if (slotKey !== undefined)
        add(`shrine:${shrineGenerationKey(slotKey)}`, purchase.delivery === 'rushed');
    }
    const refill = shrine.store.refill?.purchase;
    if (refill !== undefined) add('shrine:travelDealRefill', refill.delivery === 'rushed');
  }
  return purchases;
}

/**
 * The Shrine stock item whose rush restocked the Travel Deal refill: the slot
 * the record shows refilled, where the record also shows that slot rushed.
 * Undefined where the record shows no refill.
 */
export function recordedRefillSource(
  context: RunImportContext,
  occurrenceId: string,
): HermesShrineGenerationKey | undefined {
  const store = storeVisit(context, occurrenceId, 'hermesShrine')?.store;
  const slot = store?.refill?.option.slot;
  const rushed = store?.purchases?.some(
    (purchase) => purchase.slot === slot && purchase.delivery === 'rushed',
  );
  const slotKey = slot === undefined ? undefined : shrineSlots(context)[slot - 1];
  return rushed === true && slotKey !== undefined ? shrineGenerationKey(slotKey) : undefined;
}

/** A Shrine stock slot's generation key. */
const shrineGenerationKey = (slotKey: HermesShrineSlotKey): HermesShrineGenerationKey =>
  `initial:${slotKey}`;

/** The Shrine's presence, its recorded stock and its bought items' delays. */
function readShrine(context: RunImportContext, biomeKey: string, occurrence: RoomOccurrence) {
  const visit = storeVisit(context, occurrence.occurrenceId, 'hermesShrine');
  if (visit === undefined) return;
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const address = createOccurrenceAddress(biome, occurrence.occurrenceId);
  const presence = `shrinePresence:${occurrence.occurrenceId}`;
  if (!context.used.has(presence)) {
    context.used.add(presence);
    const surfaceShop = context.catalog.rooms.byKey[occurrence.gameName]?.surfaceShop;
    if (
      surfaceShop?.forced !== true &&
      occurrence.hermesShrine === undefined &&
      !context.applyValid({ kind: 'SetHermesShrinePresence', occurrence: address, present: true })
    )
      context.note({
        area: 'shop',
        reason: 'refused',
        address: createRoomFeatureAddress(address, { kind: 'hermesShrinePresence' }),
        record: record(visit.roomIndex),
      });
  }
  const current = () =>
    authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId)?.hermesShrine;
  // The Shrine's stock is an entry-save fact: the record's items replace the settled draws
  // before any purchase of the room is authored, so no bought row's item is replaced.
  const stockKey = `shrineStock:${occurrence.occurrenceId}`;
  const stocked = current();
  if (stocked !== undefined && !context.used.has(stockKey)) {
    context.used.add(stockKey);
    restockShrine(context, address, visit, stocked);
  }
  const shrine = current();
  const used = `shrinePurchases:${occurrence.occurrenceId}`;
  // A Shrine the engine stands on None has no object, so nothing of it was bought.
  if (
    shrine === undefined ||
    shrine.anchorId === 'none' ||
    context.used.has(used) ||
    shrineSlots(context).some((slotKey) => shrine.offerBySlot[slotKey] === null)
  )
    return;
  context.used.add(used);
  if (visit.store.purchases === undefined) {
    context.note({ area: 'shop', reason: 'notInRecord', address, record: record(visit.roomIndex) });
    return;
  }
  for (const purchase of visit.store.purchases)
    importShrineDelay(context, biomeKey, occurrence.occurrenceId, visit, purchase);
}

/** The rush that restocked its slot stocked the refill with its edit; the record's item replaces it. */
function importShrineRefill(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
): void {
  const shrine = authoredOccurrence(
    context.assembly().project,
    biomeKey,
    occurrence.occurrenceId,
  )?.hermesShrine;
  if ((shrine?.travelDealRefill?.offer ?? null) !== null)
    restockShrineRefill(context, biomeKey, occurrence.occurrenceId);
}

/**
 * One bought Shrine item's delay, of a stock slot or of the Travel Deal
 * refill: a delayed purchase's delay names its delivery room. A rushed item's
 * delay only prices it and is not saved, so it keeps its default. The purchase
 * and its rush are the room search's moves.
 */
function importShrineDelay(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
  visit: StoreVisit,
  purchase: NonNullable<RunRecordStore['purchases']>[number],
  refill?: 'travelDealRefill',
): void {
  if (purchase.delivery === 'rushed') return;
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const address = createOccurrenceAddress(biome, occurrenceId as OccurrenceId);
  const slotKey: HermesShrineSlotKey | undefined = shrineSlots(context)[purchase.slot - 1];
  const generationKey: HermesShrineGenerationKey | undefined =
    refill ?? (slotKey === undefined ? undefined : shrineGenerationKey(slotKey));
  if (generationKey === undefined) {
    context.note({ area: 'shop', reason: 'refused', address, record: record(visit.roomIndex) });
    return;
  }
  const feature = createRoomFeatureAddress(address, { kind: 'hermesShrineOffer', generationKey });
  const stocked = authoredOccurrence(
    context.assembly().project,
    biomeKey,
    occurrenceId,
  )?.hermesShrine;
  const current =
    generationKey === 'travelDealRefill'
      ? stocked?.travelDealRefill?.offer
      : stocked?.offerBySlot[slotKey!];
  const delays = purchase.delay !== undefined ? [purchase.delay] : [2, 3, 4, 5, 6, 7, 8];
  const command = (delay: number): ProjectCommand => ({
    kind: 'SetHermesShrineOfferDelay',
    occurrence: address,
    generationKey,
    delay: delay as HermesShrineDelay,
  });
  const delay = delays.find(
    (candidate) => current?.delay === candidate || context.applyValid(command(candidate)),
  );
  if (delay === undefined) {
    context.note({
      area: 'shop',
      reason: 'refused',
      address: feature,
      record: record(visit.roomIndex),
    });
    return;
  }
  if (purchase.delay === undefined)
    context.note({
      area: 'shop',
      reason: 'notInRecord',
      address: feature,
      applied: command(delay),
      record: record(visit.roomIndex),
    });
}

/** The Well's presence and, for a Well the player opened, its recorded opening stock. */
function readWell(context: RunImportContext, biomeKey: string, occurrence: RoomOccurrence) {
  const visit = storeVisit(context, occurrence.occurrenceId, 'well');
  if (visit === undefined) return;
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const address = createOccurrenceAddress(biome, occurrence.occurrenceId);
  const presence = `wellPresence:${occurrence.occurrenceId}`;
  if (!context.used.has(presence)) {
    context.used.add(presence);
    const feature = createRoomFeatureAddress(address, { kind: 'stygianWellPresence' });
    if (
      occurrence.stygianWell === undefined &&
      !context.applyValid({ kind: 'AddStygianWell', occurrence: address })
    ) {
      noteOnce(context, `${presence}:refused`, 'well', 'refused', feature, visit.roomIndex);
      return;
    }
    // Only a Well the player opened has its stock and purchases to author.
    const opened =
      (visit.room.uses[context.catalog.roomFeatureObjects.stygianWell.objectName] ?? 0) > 0;
    if (
      !opened &&
      ((visit.store.purchases?.length ?? 0) > 0 ||
        (visit.store.unstockedPurchases?.length ?? 0) > 0)
    )
      context.note({
        area: 'well',
        reason: 'notInRecord',
        address: feature,
        record: record(visit.roomIndex),
      });
    if (!opened) return;
    // An opened Well's recorded opening stock is its initial roll. The edit that
    // added the Well stocked every slot; each recorded item replaces its draw, and
    // an unrecorded slot is drawn again past them.
    context.used.add(`wellOpened:${occurrence.occurrenceId}`);
    const known = roomShopItems(context);
    const recorded = wellSlots(context).map((slotKey, index) => {
      const stock = visit.store.stock.find((option) => option.slot === index + 1);
      return {
        slotKey,
        itemKey: stock === undefined || !known.has(stock.name) ? null : stock.name,
      };
    });
    const stocked = authoredOccurrence(
      context.assembly().project,
      biomeKey,
      occurrence.occurrenceId,
    )?.stygianWell?.offerKeyBySlot;
    const items = new Set(recorded.flatMap((slot) => slot.itemKey ?? []));
    const restock = [
      ...recorded.filter(
        (slot) => slot.itemKey !== null && stocked?.[slot.slotKey] !== slot.itemKey,
      ),
      // An unrecorded slot whose draw repeats a recorded item is drawn again.
      ...recorded.filter(
        (slot) => slot.itemKey === null && items.has(stocked?.[slot.slotKey] ?? ''),
      ),
    ];
    if (
      restock.length > 0 &&
      !context.transaction(() =>
        restock.every(({ slotKey, itemKey }) =>
          context.apply({ kind: 'ReplaceStygianWellOffer', occurrence: address, slotKey, itemKey }),
        ),
      )
    )
      for (const { slotKey } of recorded.filter((slot) => slot.itemKey !== null))
        context.note({
          area: 'well',
          reason: 'refused',
          address: createRoomFeatureAddress(address, {
            kind: 'stygianWellOffer',
            generationKey: stygianWellGenerationKey(INITIAL_ROLL_KEY, slotKey),
          }),
          record: record(visit.roomIndex),
        });
  }
}

/** An opened Well's rerolls, then its purchases on the roll they were made from. */
function importWell(context: RunImportContext, biomeKey: string, occurrence: RoomOccurrence) {
  const visit = storeVisit(context, occurrence.occurrenceId, 'well');
  if (visit === undefined || !context.used.has(`wellOpened:${occurrence.occurrenceId}`)) return;
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const address = createOccurrenceAddress(biome, occurrence.occurrenceId);
  const rerolls = `wellRerolls:${occurrence.occurrenceId}`;
  if (!context.used.has(rerolls)) {
    context.used.add(rerolls);
    applyFeatureRerolls(
      context,
      visit.roomIndex,
      'well',
      createRoomFeatureAddress(address, { kind: 'stygianWellPresence' }),
      () => ({
        kind: 'InsertStygianWellReroll',
        occurrence: address,
        index: actionCount(context, biomeKey, occurrence.occurrenceId),
      }),
    );
    return;
  }
  const well = authoredOccurrence(
    context.assembly().project,
    biomeKey,
    occurrence.occurrenceId,
  )?.stygianWell;
  const used = `wellPurchases:${occurrence.occurrenceId}`;
  if (
    well === undefined ||
    !context.used.has(`wellOpened:${occurrence.occurrenceId}`) ||
    context.used.has(used) ||
    wellSlots(context).some((slotKey) => well.offerKeyBySlot[slotKey] === null)
  )
    return;
  context.used.add(used);
  if (visit.store.purchases === undefined) {
    context.note({ area: 'well', reason: 'notInRecord', address, record: record(visit.roomIndex) });
    return;
  }
  // The record keeps no roll order: with rerolls, every purchase is placed on the last roll.
  const lastRoll = stygianWellRerolls(
    authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId)?.roomActions
      .order ?? [],
  ).at(-1);
  const rollKey = lastRoll?.rerollId ?? INITIAL_ROLL_KEY;
  // A roll's edit stocked its slots; a recorded item replaces a different draw.
  const pin = (slotKey: StygianWellSlotKey, itemKey: string) =>
    lastRoll === undefined ||
    authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId)?.stygianWell
      ?.rerollOfferKeyBySlot?.[lastRoll.rerollId]?.[slotKey] === itemKey ||
    context.applyValid({
      kind: 'ReplaceStygianWellRollOffer',
      action: roomActionAddress(context, biomeKey, occurrence.occurrenceId, lastRoll),
      slotKey,
      itemKey,
    });
  const purchase = (slotKey: StygianWellSlotKey, itemKey: string) => {
    const generationKey = stygianWellGenerationKey(rollKey, slotKey);
    const feature = createRoomFeatureAddress(address, { kind: 'stygianWellOffer', generationKey });
    if (
      !pin(slotKey, itemKey) ||
      !context.applyValid({
        kind: 'SetStygianWellPurchase',
        occurrence: address,
        generationKey,
        purchased: true,
      })
    ) {
      context.note({
        area: 'well',
        reason: 'refused',
        address: feature,
        record: record(visit.roomIndex),
      });
      return false;
    }
    retractWellPurchase(context, biomeKey, address, generationKey, visit.roomIndex);
    importTwist(context, address, visit, generationKey, itemKey);
    if (lastRoll !== undefined)
      noteOnce(
        context,
        `wellRolls:${occurrence.occurrenceId}`,
        'well',
        'assumption',
        createRoomFeatureAddress(address, { kind: 'stygianWellInventory' }),
        visit.roomIndex,
      );
    return true;
  };
  for (const recorded of visit.store.purchases) {
    const slotKey: StygianWellSlotKey | undefined = wellSlots(context)[recorded.slot - 1];
    const itemKey = slotKey === undefined ? undefined : (well.offerKeyBySlot[slotKey] ?? undefined);
    if (slotKey === undefined || itemKey === undefined) {
      context.note({ area: 'well', reason: 'refused', address, record: record(visit.roomIndex) });
      continue;
    }
    purchase(slotKey, itemKey);
  }
  // Travel Deal restocks one slot after the first purchase; its item is the one bought unstocked.
  const [refill, ...extra] = visit.store.unstockedPurchases ?? [];
  if (refill === undefined) return;
  const feature = createRoomFeatureAddress(address, {
    kind: 'stygianWellOffer',
    generationKey: 'travelDealRefill',
  });
  // The first purchase's edit stocked the refill; the recorded item replaces a different draw.
  const stockedRefill = authoredOccurrence(
    context.assembly().project,
    biomeKey,
    occurrence.occurrenceId,
  )?.stygianWell?.travelDealRefillKey;
  if (
    (stockedRefill !== refill &&
      !context.applyValid({
        kind: 'ReplaceStygianWellTravelDealRefill',
        occurrence: address,
        itemKey: refill,
      })) ||
    !context.applyValid({
      kind: 'SetStygianWellPurchase',
      occurrence: address,
      generationKey: 'travelDealRefill',
      purchased: true,
    })
  )
    context.note({
      area: 'well',
      reason: 'refused',
      address: feature,
      record: record(visit.roomIndex),
    });
  else {
    retractWellPurchase(context, biomeKey, address, 'travelDealRefill', visit.roomIndex);
    importTwist(context, address, visit, 'travelDealRefill', refill);
  }
  // One restock per Well: another unstocked purchase came from a reroll, so it
  // takes a free slot of its group on the last roll; without one it is unowned.
  for (const itemKey of extra) {
    const taken = new Set(
      stygianWellPurchasedGenerationKeys(
        authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId)
          ?.roomActions.order ?? [],
      ).flatMap((key) => {
        const parsed = parseStygianWellGenerationKey(key);
        return parsed?.rollKey === rollKey ? [parsed.slotKey] : [];
      }),
    );
    const slotKey =
      lastRoll === undefined
        ? undefined
        : wellSlots(context).find(
            (candidate) => !taken.has(candidate) && wellSlotHolds(context, candidate, itemKey),
          );
    if (slotKey === undefined || !purchase(slotKey, itemKey))
      context.note({
        area: 'well',
        reason: 'refused',
        address: feature,
        record: record(visit.roomIndex),
      });
  }
}

/** Whether the item belongs to the RoomShop group a slot draws from. */
function wellSlotHolds(
  context: RunImportContext,
  slotKey: StygianWellSlotKey,
  itemKey: string,
): boolean {
  const profile = context.catalog.rewards.shops.byKey[STYGIAN_WELL_SHOP_PROFILE_KEY];
  const groupKey = profile?.slots.values.find((slot) => slot.key === slotKey)?.groupKey;
  return (
    groupKey !== undefined &&
    profile?.groups.byKey[groupKey]?.options.values.some((option) => option.key === itemKey) ===
      true
  );
}

/** The number of actions an occurrence orders, where an appended action goes. */
function actionCount(context: RunImportContext, biomeKey: string, occurrenceId: string): number {
  return (
    authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)?.roomActions.order
      .length ?? 0
  );
}

function retractWellPurchase(
  context: RunImportContext,
  biomeKey: string,
  address: ReturnType<typeof createOccurrenceAddress>,
  generationKey: StygianWellGenerationKey,
  roomIndex: number,
): void {
  const feature = createRoomFeatureAddress(address, { kind: 'stygianWellOffer', generationKey });
  context.retractable(
    [
      feature,
      roomActionAddress(context, biomeKey, address.occurrenceId, {
        kind: 'purchaseStygianWellOffer',
        generationKey,
      }),
    ],
    { kind: 'SetStygianWellPurchase', occurrence: address, generationKey, purchased: false },
    { area: 'well', reason: 'refused', address: feature, record: record(roomIndex) },
  );
}

/** A Fateful Twist's result is the one Twist item its room gained. */
function importTwist(
  context: RunImportContext,
  address: ReturnType<typeof createOccurrenceAddress>,
  visit: StoreVisit,
  generationKey: StygianWellGenerationKey,
  itemKey: string | null,
): void {
  const grant = context.catalog.rewards.shops.byKey[STYGIAN_WELL_SHOP_PROFILE_KEY]?.groups.values
    .flatMap((group) => group.options.values)
    .find((option) => option.key === itemKey)?.stygianWell?.grant;
  if (grant?.kind !== 'twist') return;
  const pool = grant.pool;
  const gained = new Set([
    ...visit.room.traits.acquired.map((trait) => trait.name),
    ...Object.keys(visit.room.uses),
  ]);
  const results = pool.filter((key) => gained.has(key));
  const feature = createRoomFeatureAddress(address, { kind: 'stygianWellTwist', generationKey });
  const command: ProjectCommand | undefined =
    results[0] === undefined
      ? undefined
      : {
          kind: 'ReplaceStygianWellTwistResult',
          occurrence: address,
          generationKey,
          itemKey: results[0],
        };
  // The purchase's edit stocked a result; the recorded one replaces a different draw.
  const stocked = authoredOccurrence(
    context.assembly().project,
    address.biomeKey,
    address.occurrenceId,
  )?.stygianWell?.twistResultKeyByGeneration?.[generationKey];
  if (
    command === undefined ||
    results.length > 1 ||
    (stocked !== results[0] && !context.applyValid(command))
  )
    context.note({
      area: 'well',
      reason: command === undefined || results.length > 1 ? 'notInRecord' : 'refused',
      address: feature,
      record: record(visit.roomIndex),
    });
}

/**
 * The Pool's realized list is its remaining slots plus the sold ones; a sold
 * slot's trait is the one eligible trait its room lost. A sold slot past the
 * list was sold from the initial list before a reroll.
 */
function importPool(context: RunImportContext, biomeKey: string, occurrence: RoomOccurrence) {
  const used = `pool:${occurrence.occurrenceId}`;
  if (context.used.has(`${used}:slots`) || occurrence.purgingPool === undefined) return;
  const visit = context
    .visitRooms(occurrence.occurrenceId)
    .find((entry) => entry.room.pool !== undefined);
  if (visit === undefined) return;
  const { index: roomIndex, room } = visit;
  const pool = room.pool!;
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const address = createOccurrenceAddress(biome, occurrence.occurrenceId);
  if (!context.used.has(used)) {
    context.used.add(used);
    if (
      (room.uses[context.catalog.roomFeatureObjects.purgingPool.objectName] ?? 0) === 0 &&
      pool.sales === 0
    ) {
      context.used.add(`${used}:slots`);
      return;
    }
    applyFeatureRerolls(
      context,
      roomIndex,
      'pool',
      createRoomFeatureAddress(address, { kind: 'purgingPoolInventory' }),
      () => ({
        kind: 'InsertPurgingPoolReroll',
        occurrence: address,
        index: actionCount(context, biomeKey, occurrence.occurrenceId),
      }),
    );
    return;
  }
  // The list is authored once the Pool's own frontier is reached.
  const capability = purgingPoolCandidateForProjectEvaluationAssembly(context.assembly(), address);
  if (capability === undefined) return;
  context.used.add(`${used}:slots`);
  // Every listed trait and each sold slot's pick are claimed once across the list.
  const claimed = new Set(pool.slots.map((entry) => entry.name));
  // The record keeps only the list left on leaving: with rerolls it is assumed
  // to be both the initial list and the last roll's, which every sale names.
  const lastRoll = purgingPoolRerolls(occurrence.roomActions.order).at(-1);
  const sell = (
    slotKey: (typeof POOL_SLOTS)[number],
    traitKey = authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId)
      ?.purgingPool?.traitKeyBySlot[slotKey],
  ): boolean => {
    if (lastRoll === undefined)
      return insertRoomAction(context, biomeKey, occurrence.occurrenceId, {
        kind: 'sellPurgingPoolTrait',
        slotKey,
      });
    const sale = Object.freeze({
      kind: 'sellPurgingPoolTrait' as const,
      slotKey,
      rollKey: lastRoll.rerollId,
    });
    const sold =
      traitKey !== null &&
      traitKey !== undefined &&
      context.applyValid({
        kind: 'ReplacePurgingPoolRollSlot',
        action: roomActionAddress(context, biomeKey, occurrence.occurrenceId, lastRoll),
        slotKey,
        traitKey,
      }) &&
      context.applyValid({
        kind: 'InsertRoomAction',
        action: roomActionAddress(context, biomeKey, occurrence.occurrenceId, sale),
        reference: sale,
        index: actionCount(context, biomeKey, occurrence.occurrenceId),
      });
    if (sold)
      noteOnce(
        context,
        `poolRolls:${occurrence.occurrenceId}`,
        'pool',
        'assumption',
        createRoomFeatureAddress(address, { kind: 'purgingPoolInventory' }),
        roomIndex,
      );
    return sold;
  };
  // The record's list is the one on show at opening: the regenerated one when
  // the fountain use made the entry list stale.
  const list = capability.refresh === undefined ? {} : { list: 'refresh' as const };
  const listed = (): Readonly<Partial<Record<string, string | null>>> => {
    const stocked = authoredOccurrence(
      context.assembly().project,
      biomeKey,
      occurrence.occurrenceId,
    )?.purgingPool;
    return capability.refresh === undefined
      ? (stocked?.traitKeyBySlot ?? {})
      : (stocked?.refreshTraitKeyBySlot ?? {});
  };
  const recorded: {
    readonly slotKey: (typeof POOL_SLOTS)[number];
    readonly slot: number;
    readonly traitKey: string;
    readonly ambiguous: boolean;
  }[] = [];
  for (const [index, slotKey] of POOL_SLOTS.entries()) {
    const slot = index + 1;
    const feature = createRoomFeatureAddress(address, { kind: 'purgingPoolOffer', slotKey });
    let traitKey = pool.slots.find((entry) => entry.slot === slot)?.name;
    let ambiguous = false;
    if (traitKey === undefined && pool.soldSlots.includes(slot)) {
      // Every trait the list on show could hold, whatever the slots were stocked with.
      const eligible = new Set(
        capability.refresh?.eligibleTraitKeys ?? capability.assessment.eligibleTraitKeys,
      );
      const sold = room.traits.removed.filter((name) => eligible.has(name) && !claimed.has(name));
      traitKey = sold[0];
      ambiguous = sold.length > 1;
      // A Pool room grants no trait, so every sale shows among the room's lost
      // traits; a sale they do not explain leaves its slot open and stops the plan.
      if (traitKey === undefined) {
        context.halt({
          area: 'pool',
          code: 'unexplainedSale',
          address: feature,
          record: record(roomIndex),
        });
        continue;
      }
      claimed.add(traitKey);
    }
    if (traitKey !== undefined) recorded.push({ slotKey, slot, traitKey, ambiguous });
  }
  // A sold slot past the list marks a sale that left no gap: the list on leaving is the last
  // roll's, which holds the recorded list, and the sale was made from the initial list.
  const earlier = pool.soldSlots.filter((slot) => slot > POOL_SLOTS.length);
  if (earlier.length > 0) {
    sellBeforeReroll();
    return;
  }
  const replace = (slotKey: (typeof POOL_SLOTS)[number], traitKey: string | null) =>
    context.apply({
      kind: 'ReplacePurgingPoolSlot',
      occurrence: address,
      slotKey,
      traitKey,
      ...list,
    });
  // The edit that reached the list stocked every slot: the recorded traits replace their
  // slots' draws together, then a draw repeating one of them is drawn again past them.
  const writtenTogether = context.transaction(
    () =>
      recorded.every(
        ({ slotKey, traitKey }) => listed()[slotKey] === traitKey || replace(slotKey, traitKey),
      ) &&
      POOL_SLOTS.every(
        (slotKey) =>
          recorded.some((entry) => entry.slotKey === slotKey) ||
          !recorded.some((entry) => entry.traitKey === listed()[slotKey]) ||
          replace(slotKey, null),
      ),
  );
  for (const { slotKey, slot, traitKey, ambiguous } of recorded) {
    const feature = createRoomFeatureAddress(address, { kind: 'purgingPoolOffer', slotKey });
    const command: ProjectCommand = {
      kind: 'ReplacePurgingPoolSlot',
      occurrence: address,
      slotKey,
      traitKey,
      ...list,
    };
    // Apart, each recorded trait still replaces its draw where the engine admits it.
    const written = (): boolean => {
      for (const other of POOL_SLOTS)
        if (other !== slotKey && listed()[other] === traitKey && !replace(other, null))
          return false;
      return listed()[slotKey] === traitKey || context.apply(command);
    };
    if (!writtenTogether && !context.transaction(written)) {
      // A refused trait leaves its slot open; a sale from it cannot be authored.
      context.note({
        area: 'pool',
        reason: 'refused',
        address: feature,
        record: record(roomIndex),
      });
      if (pool.soldSlots.includes(slot))
        context.halt({
          area: 'pool',
          code: 'refusedSale',
          address: feature,
          record: record(roomIndex),
        });
      continue;
    }
    if (ambiguous)
      context.note({
        area: 'pool',
        reason: 'assumption',
        address: feature,
        applied: command,
        record: record(roomIndex),
      });
    if (pool.soldSlots.includes(slot) && !sell(slotKey))
      context.note({
        area: 'pool',
        reason: 'refused',
        address: feature,
        record: record(roomIndex),
      });
  }
  function sellBeforeReroll(): void {
    const inventory = createRoomFeatureAddress(address, { kind: 'purgingPoolInventory' });
    const eligible = new Set(
      capability?.refresh?.eligibleTraitKeys ?? capability?.assessment.eligibleTraitKeys,
    );
    // Each takes an initial-list slot from the right: no save shows where it stood.
    const sales: {
      readonly slotKey: (typeof POOL_SLOTS)[number];
      readonly traitKey: string;
      readonly ambiguous: boolean;
    }[] = [];
    for (const slotKey of [...POOL_SLOTS].reverse().slice(0, earlier.length)) {
      const lost = room.traits.removed.filter((name) => eligible.has(name) && !claimed.has(name));
      if (lost[0] === undefined) break;
      claimed.add(lost[0]);
      sales.push({ slotKey, traitKey: lost[0], ambiguous: lost.length > 1 });
    }
    if (lastRoll === undefined || sales.length < earlier.length) {
      context.halt({
        area: 'pool',
        code: 'unexplainedSale',
        address: inventory,
        record: record(roomIndex),
      });
      return;
    }
    const authored = () =>
      authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId);
    const roll = roomActionAddress(context, biomeKey, occurrence.occurrenceId, lastRoll);
    const pinRoll = ({ slotKey, traitKey }: (typeof recorded)[number]) =>
      authored()?.purgingPool?.rerollTraitKeyBySlot?.[lastRoll.rerollId]?.[slotKey] === traitKey ||
      context.applyValid({ kind: 'ReplacePurgingPoolRollSlot', action: roll, slotKey, traitKey });
    const replace = (slotKey: (typeof POOL_SLOTS)[number], traitKey: string | null) =>
      context.apply({
        kind: 'ReplacePurgingPoolSlot',
        occurrence: address,
        slotKey,
        traitKey,
        ...list,
      });
    // The sold trait is stocked at its slot, a draw repeating it elsewhere drawn again, and its
    // sale placed before the first reroll.
    const sellInitial = ({ slotKey, traitKey }: (typeof sales)[number]) => {
      const sale = Object.freeze({ kind: 'sellPurgingPoolTrait' as const, slotKey });
      const firstRoll =
        authored()?.roomActions.order.findIndex(
          (reference) => reference.kind === 'rerollPurgingPool',
        ) ?? -1;
      return (
        firstRoll >= 0 &&
        POOL_SLOTS.every(
          (other) => other === slotKey || listed()[other] !== traitKey || replace(other, null),
        ) &&
        (listed()[slotKey] === traitKey || replace(slotKey, traitKey)) &&
        context.applyValid({
          kind: 'InsertRoomAction',
          action: roomActionAddress(context, biomeKey, occurrence.occurrenceId, sale),
          reference: sale,
          index: firstRoll,
        })
      );
    };
    // The recorded list stands on the last roll; a sale from it is that roll's.
    const sold = context.transaction(
      () =>
        recorded.every((entry) => pool.soldSlots.includes(entry.slot) || pinRoll(entry)) &&
        sales.every(sellInitial) &&
        recorded.every(
          ({ slot, slotKey, traitKey }) =>
            !pool.soldSlots.includes(slot) || sell(slotKey, traitKey),
        ),
    );
    if (!sold) {
      context.halt({
        area: 'pool',
        code: 'refusedSale',
        address: inventory,
        record: record(roomIndex),
      });
      return;
    }
    noteOnce(
      context,
      `poolRolls:${occurrence.occurrenceId}`,
      'pool',
      'assumption',
      inventory,
      roomIndex,
    );
    for (const { slotKey, traitKey, ambiguous } of sales)
      if (ambiguous)
        context.note({
          area: 'pool',
          reason: 'assumption',
          address: createRoomFeatureAddress(address, { kind: 'purgingPoolOffer', slotKey }),
          applied: {
            kind: 'ReplacePurgingPoolSlot',
            occurrence: address,
            slotKey,
            traitKey,
            ...list,
          },
          record: record(roomIndex),
        });
    for (const { slotKey, traitKey, ambiguous } of recorded)
      if (ambiguous)
        context.note({
          area: 'pool',
          reason: 'assumption',
          address: createRoomFeatureAddress(address, { kind: 'purgingPoolOffer', slotKey }),
          applied: { kind: 'ReplacePurgingPoolRollSlot', action: roll, slotKey, traitKey },
          record: record(roomIndex),
        });
  }
}
