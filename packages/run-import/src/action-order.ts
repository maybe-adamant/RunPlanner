import {
  stygianWellGenerationItemKey,
  createBiomeAddress,
  roomActionKey,
  type AuthoredRewardState,
  type BiomeAddress,
  type RoomActionReference,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import {
  HERMES_SHRINE_SHOP_PROFILE_KEY,
  STYGIAN_WELL_SHOP_PROFILE_KEY,
  type Catalog,
} from '@run-planner/engine/catalog-schema';
import type { RunImportContext } from './import';
import type { RoomView } from './room-view';
import { deliveredCageReward, deliveredIncomingReward } from './occurrences';
import { spellTreeTalentsAt } from './features';
import { fountainRarityRise } from './vocabulary';

const OPTION_INDEX = { option1: 0, option2: 1, option3: 2 } as const;

/** The traits an action grants, by how the save stamps them. */
export interface ActionTraits {
  readonly gained: readonly string[];
  readonly upgraded: readonly string[];
  /** Path of Stars nodes by `depth:slot`; their talents stamp as gained or as raised. */
  readonly activated?: readonly string[];
  /** A delayed Hermes purchase's pending marker, told apart by its delay (`RemainingUses`). */
  readonly pending?: { readonly name: string; readonly remainingUses: number };
  /** The givers of the trait screens the action opens, in no order. */
  readonly screens?: readonly string[];
}

/**
 * The trait a Well item's purchase stamps, as the catalog declares it: the
 * item's own key unless it names another. An item the game adds only while
 * its trait is absent (Breath of Eros, Mist Veil, Sacrificial Hymn, armor)
 * leaves no stamp on a later purchase, so none of its purchases is timed.
 */
function wellTraitStamp(catalog: Catalog, itemKey: string): string | undefined {
  const option = catalog.rewards.shops.byKey[STYGIAN_WELL_SHOP_PROFILE_KEY]?.groups.values
    .flatMap((group) => group.options.values)
    .find((entry) => entry.key === itemKey);
  const stamp = option?.stygianWell?.traitStamp;
  return stamp?.whileAbsent === true ? undefined : (stamp?.traitKey ?? itemKey);
}

/**
 * The pending marker a delayed Hermes Shrine order of the given delay adds, as
 * the catalog declares it: its trait and the saved count holding the delay.
 */
export function shrinePendingMarker(
  catalog: Catalog,
  delay: number,
): ActionTraits['pending'] | undefined {
  const pricing = catalog.rewards.shops.byKey[HERMES_SHRINE_SHOP_PROFILE_KEY]?.pricing;
  const marker = pricing?.kind === 'delayedDelivery' ? pricing.pendingTrait : undefined;
  return marker?.delayIn === 'remainingUses'
    ? { name: marker.traitKey, remainingUses: delay }
    : undefined;
}

/**
 * The traits a reward grants when picked: each trait offer's pick, each
 * level-up's target, and each Path of Stars node a screen activates, which
 * the save stamps as gained or as raised.
 */
function rewardTraits(reward: AuthoredRewardState | null | undefined, role?: string): ActionTraits {
  if (reward === null || reward === undefined) return { gained: [], upgraded: [] };
  const ofRole = <T>(entries: Readonly<Record<string, T>>): T[] =>
    Object.entries(entries).flatMap(([key, value]) =>
      role === undefined || key === role ? [value] : [],
    );
  const gained = ofRole(reward.traitOffersByAcquisitionRole).flatMap((offer) => {
    if (offer === null) return [];
    if (offer.kind === 'chaos')
      return [offer.curseOptions[OPTION_INDEX[offer.selectedOptionKey]]!.curseKey];
    if (offer.kind !== 'traits') return [];
    const picked = offer.options[OPTION_INDEX[offer.selectedOptionKey]]?.traitKey;
    return picked === undefined ? [] : [picked];
  });
  const upgraded = ofRole(reward.levelResolutionsByAcquisitionRole ?? {}).flatMap((resolution) => {
    const target =
      resolution.kind === 'choice' ? resolution.selectedTraitKey : resolution.targetTraitKey;
    return target === null ? [] : [target];
  });
  const activated = ofRole(reward.hexActivationsByAcquisitionRole ?? {}).flatMap(
    (activation) => activation.selectedNodeKeys,
  );
  const screens = ofRole(reward.traitOffersByAcquisitionRole).flatMap((offer) =>
    offer?.kind === 'traits' ? [offer.giverKey] : [],
  );
  return { gained, upgraded, activated, screens };
}

/** The traits one room action grants, read from the authored payload it settles. */
function actionTraits(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  reference: RoomActionReference,
): ActionTraits {
  const state = occurrence.state;
  switch (reference.kind) {
    case 'interactIncomingReward':
      return rewardTraits(deliveredIncomingReward(biome, occurrence), reference.acquisitionRole);
    case 'collectRequiredReward':
      return rewardTraits(deliveredIncomingReward(biome, occurrence));
    case 'interactAcquisitionEntry':
      // A generated pickup (a delivery, a replacement, a bounty), or the Travel Deal refill,
      // a Shop purchase stamped like the others.
      return reference.siteKey === 'roomExit' && reference.entryKey === 'travelDealRefill'
        ? rewardTraits(state.kind === 'shop' ? state.shop?.travelDealRefill?.reward : undefined)
        : rewardTraits(
            occurrence.acquisitionSites?.[reference.siteKey]?.pickupEntries?.[reference.entryKey],
          );
    case 'interactLocalReward':
      return state.kind === 'fieldsCombat'
        ? rewardTraits(
            reference.groupKey === 'cages'
              ? deliveredCageReward(biome, occurrence, reference.slotKey)
              : state.optionalRewards[reference.slotKey],
          )
        : rewardTraits(undefined);
    case 'interactShopOffer': {
      // A bought boon stamps at its menu choice, a Pom at its use: both follow the purchase
      // before any other move, so the row's place is the stamp's.
      const bought =
        state.kind === 'shop'
          ? rewardTraits(state.shop?.offers[reference.offerKey]?.reward)
          : rewardTraits(undefined);
      // A Blind Box opens its hidden god's screen as it is bought.
      const opened = rewardTraits(
        occurrence.acquisitionSites?.['roomExit']?.pickupEntries?.[reference.offerKey],
        'hiddenSource',
      );
      return { ...bought, screens: [...(bought.screens ?? []), ...(opened.screens ?? [])] };
    }
    case 'interactInfernalContractPedestal':
      return rewardTraits(occurrence.infernalContractPedestal?.reward);
    case 'interactWheelReward': {
      const wheel = state.kind === 'shipCombat' ? state.wheels[reference.wheelKey] : undefined;
      return rewardTraits(wheel?.offers[`offer${wheel.pickedOfferIndex}`]);
    }
    case 'purchaseStygianWellOffer': {
      const item = stygianWellGenerationItemKey(occurrence, reference.generationKey);
      const stamped =
        item === undefined || item === null ? undefined : wellTraitStamp(catalog, item);
      return { gained: stamped === undefined ? [] : [stamped], upgraded: [] };
    }
    case 'interactKeepsakeRack': {
      const key = occurrence.keepsakeRack?.keepsakeKey;
      return { gained: key === undefined || key === null ? [] : [key], upgraded: [] };
    }
    case 'purchaseHermesShrineOffer': {
      // A rushed purchase is delivered in the room; only a delayed one is pending.
      const rushed = occurrence.roomActions.order.some(
        (candidate) =>
          candidate.kind === 'rushHermesShrineOffer' &&
          candidate.generationKey === reference.generationKey,
      );
      const offer =
        reference.generationKey === 'travelDealRefill'
          ? occurrence.hermesShrine?.travelDealRefill?.offer
          : occurrence.hermesShrine?.offerBySlot[
              reference.generationKey.slice('initial:'.length) as 'first'
            ];
      const pending =
        rushed || offer?.delay === undefined
          ? undefined
          : shrinePendingMarker(catalog, offer.delay);
      return { gained: [], upgraded: [], ...(pending === undefined ? {} : { pending }) };
    }
    case 'interactEncounter': {
      const offers = Object.values(
        occurrence.encounters.traitOffersByPhase?.[reference.phaseKey] ?? {},
      ).flatMap((offer) => (offer?.kind === 'traits' ? [offer] : []));
      return {
        gained: offers.map(
          (offer) => offer.options[OPTION_INDEX[offer.selectedOptionKey]]!.traitKey,
        ),
        upgraded: [],
        screens: offers.map((offer) => offer.giverKey),
      };
    }
    default:
      return { gained: [], upgraded: [] };
  }
}

/**
 * The pairs of a recorded occurrence's actions its authored order takes
 * against the world times the save stamped on their traits: an action placed
 * before another whose traits were granted earlier. Each pair is the two
 * actions' keys, earlier-placed first.
 */
export function stampInversions(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
  appended?: AppendedAction,
): ReadonlySet<string> {
  const occurrence = context
    .assembly()
    .project.route.biomes.find((entry) => entry.biomeKey === biomeKey)
    ?.topology?.occurrences.find((entry) => entry.occurrenceId === occurrenceId);
  const visits = context.visitRooms(occurrenceId);
  const inversions = new Set<string>();
  if (occurrence === undefined || visits.length === 0) return inversions;
  const { times: timed } = timedActions(
    context,
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrence,
    visits,
    appended,
  );
  const placed = [
    ...occurrence.roomActions.order,
    ...(appended === undefined ? [] : [appended.reference]),
  ]
    .map(roomActionKey)
    .flatMap((key) => (timed.has(key) ? [{ key, time: timed.get(key)! }] : []));
  for (const [index, earlier] of placed.entries())
    for (const later of placed.slice(index + 1))
      if (later.time < earlier.time) inversions.add(`${earlier.key}|${later.key}`);
  for (const pair of screenInversions(
    context,
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrence,
    visits,
  ))
    inversions.add(pair);
  return inversions;
}

/**
 * The pairs of a recorded occurrence's actions its authored order takes
 * against the order the save lists their trait screens in, the order they
 * opened. Exact only: an action counts where its screen's giver opened one
 * screen in the room and no other action opens one of that giver.
 */
function screenInversions(
  context: RunImportContext,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  visits: readonly RoomView[],
): ReadonlySet<string> {
  const givers = context.catalog.traitGiverByAcquisitionGameName;
  const recorded = visits.flatMap(({ room }) =>
    room.traitScreens.map((screen) => givers[screen.giver]),
  );
  const opening = occurrence.roomActions.order.map((reference) => ({
    key: roomActionKey(reference),
    screens: actionTraits(context.catalog, biome, occurrence, reference).screens ?? [],
  }));
  const count = (giver: string) => recorded.filter((entry) => entry === giver).length;
  const opened = (giver: string) =>
    opening.filter((action) => action.screens.includes(giver)).length;
  const placed = opening.flatMap((action) =>
    action.screens.length === 1 &&
    count(action.screens[0]!) === 1 &&
    opened(action.screens[0]!) === 1
      ? [{ key: action.key, position: recorded.indexOf(action.screens[0]!) }]
      : [],
  );
  const inversions = new Set<string>();
  for (const [index, earlier] of placed.entries())
    for (const later of placed.slice(index + 1))
      if (later.position < earlier.position) inversions.add(`${earlier.key}|${later.key}`);
  return inversions;
}

/**
 * The stamp skeleton a room's play has passed: each pair of an action the walk
 * has passed (a row before `passed`, or `appended` placed last) and a stamp the
 * room is bound to claim, earlier than the action's own, that no placed action
 * claims. Whatever claims it is placed after that action, against its stamp,
 * so a play holding a pair its root did not hold has left the skeleton's order.
 * Bound stamps are those only one of the room's own actions claims: the
 * keepsake its rack swap took and a recorded delayed Hermes purchase's pending
 * marker; for a delayed purchase placed last, also the pick of a trait screen
 * the room recorded (saved at the pick's own level).
 */
export function skeletonGaps(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
  passed: number,
  appended?: AppendedAction,
): ReadonlySet<string> {
  const occurrence = context
    .assembly()
    .project.route.biomes.find((entry) => entry.biomeKey === biomeKey)
    ?.topology?.occurrences.find((entry) => entry.occurrenceId === occurrenceId);
  const visits = context.visitRooms(occurrenceId);
  const gaps = new Set<string>();
  if (occurrence === undefined || visits.length === 0) return gaps;
  const { times, claimed } = timedActions(
    context,
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrence,
    visits,
    appended,
  );
  const placed = [
    ...occurrence.roomActions.order.slice(0, passed),
    ...(appended === undefined ? [] : [appended.reference]),
  ].flatMap((reference) => {
    const key = roomActionKey(reference);
    const time = times.get(key);
    return time === undefined ? [] : [{ key, time, last: reference === appended?.reference }];
  });
  const marker = shrinePendingMarker(context.catalog, 0)?.name;
  for (const { room } of visits) {
    const picks = new Set(
      room.traitScreens.flatMap((screen) =>
        screen.options.filter((option) => option.chosen).map((option) => option.name),
      ),
    );
    const store = room.store?.kind === 'hermesShrine' ? room.store : undefined;
    const delays = new Set(
      [...(store?.purchases ?? []), ...(store?.refill?.purchase ? [store.refill.purchase] : [])]
        .filter((purchase) => purchase.delivery === 'delayed')
        .map((purchase) => purchase.delay),
    );
    for (const entry of room.traits.acquired) {
      const time = entry.worldTime;
      if (time === undefined || claimed.has(entry)) continue;
      const picked = picks.has(entry.name) && (entry.level ?? 1) <= 1;
      const bound =
        entry.name === room.keepsakeSwap?.to ||
        (entry.name === marker && delays.has(entry.remainingUses));
      if (!bound && !picked) continue;
      for (const action of placed)
        if (action.time > time && (bound || (action.last && appended?.pending !== undefined)))
          gaps.add(`${action.key}|${entry.name}@${time}`);
    }
  }
  return gaps;
}

/** An action about to be placed last, with the traits the record says it grants. */
export interface AppendedAction {
  readonly reference: RoomActionReference;
  readonly gained: readonly string[];
  readonly pending?: ActionTraits['pending'];
}

/**
 * Each action's earliest stamped trait time across the occurrence's record
 * visits, and the recorded stamps the actions claim.
 */
function timedActions(
  context: RunImportContext,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  visits: readonly RoomView[],
  appended?: AppendedAction,
): { readonly times: Map<string, number>; readonly claimed: ReadonlySet<object> } {
  const order = [
    ...occurrence.roomActions.order,
    ...(appended === undefined ? [] : [appended.reference]),
  ];
  const gained = visits.flatMap(({ room }) => room.traits.acquired);
  const upgraded = visits.flatMap(({ room }) => room.traits.upgraded);
  const claimed = new Set<object>();
  const times = new Map<string, number>();
  // A talent screen's nodes name talents through the plan's Spell tree, read once and only when
  // an action invests nodes.
  let tree: { readonly talents: Readonly<Record<string, string>> | undefined } | undefined;
  const talentOf = (node: string) =>
    (tree ??= {
      talents: spellTreeTalentsAt(context, {
        biomeKey: biome.biomeKey,
        occurrenceId: occurrence.occurrenceId,
      }),
    }).talents?.[node];
  // A fountain grants nothing itself; with the Phial it raises a boon's rarity. That rise is the
  // fountain's alone: a Pom of the same boon in the room never claims its stamp.
  const rise = visits
    .map(({ room }) => fountainRarityRise(context.catalog, room))
    .find((upgrade) => upgrade !== undefined);
  const reserved: object | undefined = rise;
  for (const reference of order) {
    const traits =
      appended !== undefined && reference === appended.reference
        ? {
            gained: appended.gained,
            upgraded: [],
            ...(appended.pending === undefined ? {} : { pending: appended.pending }),
          }
        : actionTraits(context.catalog, biome, occurrence, reference);
    const unclaimed = <Entry extends { readonly name: string; readonly worldTime?: number }>(
      entries: readonly Entry[],
      name: string,
    ) => entries.find((entry) => entry.name === name && entry !== reserved && !claimed.has(entry));
    const talents = (traits.activated ?? []).map(talentOf);
    // A trait raised in the window it was gained in is saved once, at the raise: its stamp is
    // the Pom's, not the pick's (level above 1), so the pick is untimed.
    const picked = (name: string) => {
      const entry = unclaimed(gained, name);
      return entry !== undefined && (entry.level ?? 1) > 1 ? undefined : entry;
    };
    const stamps = [
      ...traits.gained.map(picked),
      ...traits.upgraded.map((name) => unclaimed(upgraded, name)),
      ...talents.map((name) =>
        name === undefined ? undefined : (unclaimed(gained, name) ?? unclaimed(upgraded, name)),
      ),
      ...(traits.pending === undefined
        ? []
        : [
            gained.find(
              (entry) =>
                entry.name === traits.pending!.name &&
                entry.remainingUses === traits.pending!.remainingUses &&
                !claimed.has(entry),
            ),
          ]),
    ];
    if (stamps.length === 0 || stamps.some((stamp) => stamp?.worldTime === undefined)) continue;
    for (const stamp of stamps) claimed.add(stamp!);
    times.set(roomActionKey(reference), Math.min(...stamps.map((stamp) => stamp!.worldTime!)));
  }
  const fountain = order.find((reference) => reference.kind === 'useFountain');
  if (fountain !== undefined && rise?.worldTime !== undefined)
    times.set(roomActionKey(fountain), rise.worldTime);
  return { times, claimed };
}
