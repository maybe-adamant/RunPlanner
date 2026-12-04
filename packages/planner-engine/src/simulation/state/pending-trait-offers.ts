import {
  createBiomeAddress,
  createOccurrenceAddress,
  createLevelResolutionAddress,
  createTraitOfferAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type SemanticAddress,
  type TraitOfferOwnerAddress,
} from '../../authored-project/addresses';
import type { Catalog } from '../../catalog-schema';
import type {
  TraitOfferBuildInForce,
  TraitOfferMarks,
  TraitOfferSpawnArguments,
} from '../traits/offer-build';
import type { PendingTraitOfferContext, PendingTraitOfferRecord, SimulationState } from './model';

/**
 * The events that natively touch a spawned, unopened loot's options. A screen
 * completion rebuilds every live loot in the room at once; the others clear
 * the options so the loot regenerates when opened.
 */
export type TraitOfferContextTransition =
  | { readonly kind: 'screenCompleted'; readonly room: string }
  | {
      readonly kind: 'invalidated';
      readonly room: string;
      readonly source:
        | 'steadyGrowthInterval'
        | 'transcendentEmbryoInterval'
        | 'fountainRarity'
        | 'nemesisTraitTrade';
    };

/**
 * The occurrence (map) that owns a loot, a screen or one of its nested
 * outcomes, or undefined outside one.
 */
export function traitOfferRoomOccurrence(address: SemanticAddress): OccurrenceAddress | undefined {
  if ('occurrenceId' in address && typeof address.occurrenceId === 'string')
    return createOccurrenceAddress(
      createBiomeAddress(address.routeKey, address.biomeKey),
      address.occurrenceId,
    );
  switch (address.kind) {
    case 'encounterPhase':
      return createOccurrenceAddress(
        createBiomeAddress(address.routeKey, address.biomeKey),
        address.owner.occurrenceId,
      );
    case 'gorgonPhase':
      return traitOfferRoomOccurrence(address.encounter);
    case 'acquisitionEntry':
      return traitOfferRoomOccurrence(address.site);
    case 'acquisitionSite':
      return traitOfferRoomOccurrence(address.owner);
    case 'traitOffer':
    case 'acquisitionRole':
    case 'levelResolution':
      return traitOfferRoomOccurrence(address.owner);
    case 'fountainRarityOutcome':
      return traitOfferRoomOccurrence(address.action);
    case 'keepsakeEquipResult':
      return traitOfferRoomOccurrence(address.selection);
    case 'traitAcquisitionTarget':
    case 'circeResolution':
    case 'echoPomTarget':
    case 'naturalSelectionResult':
    case 'echoLastReward':
    case 'echoLastRunBoon':
    case 'allTogetherSet':
      return traitOfferRoomOccurrence(address.trait);
    case 'hexTree':
      return address.owner.kind === 'traitOffer'
        ? traitOfferRoomOccurrence(address.owner)
        : undefined;
    case 'nemesisRandomEvent':
      return traitOfferRoomOccurrence(address.encounter);
    default:
      return undefined;
  }
}

export function traitOfferRoomKey(address: SemanticAddress): string | undefined {
  const occurrence = traitOfferRoomOccurrence(address);
  return occurrence === undefined ? undefined : semanticAddressKey(occurrence);
}

function contextOf(state: SimulationState): PendingTraitOfferContext {
  return Object.freeze({
    traitHistory: state.traitHistory,
    arcanaFear: state.arcanaFear,
    keepsakes: state.keepsakes,
    equipment: state.equipment,
    stygianWell: state.stygianWell,
    rewardHistory: state.rewardHistory,
    hexProgress: state.hexProgress,
  });
}

function withRoom(
  state: SimulationState,
  room: string,
  records: Readonly<Record<string, PendingTraitOfferRecord>> | undefined,
): SimulationState {
  const { [room]: _previous, ...rest } = state.pendingTraitOffers;
  void _previous;
  return Object.freeze({
    ...state,
    pendingTraitOffers: Object.freeze(
      records === undefined || Object.keys(records).length === 0
        ? rest
        : { ...rest, [room]: Object.freeze(records) },
    ),
  });
}

/** One spawned loot's trait-bearing roles, keyed by their offer or Pom address. */
export interface SpawnedTraitOffer {
  readonly origin: TraitOfferOwnerAddress;
  readonly offer: { readonly rewardType: string };
  readonly traitOffersByAcquisitionRole?: Readonly<Record<string, unknown>> | undefined;
  readonly levelResolutionsByAcquisitionRole?: Readonly<Record<string, unknown>> | undefined;
  readonly spawnArguments?: TraitOfferSpawnArguments | undefined;
  /** Marks its producer sets right after the spawn build, which only later builds read. */
  readonly marks?: TraitOfferMarks | undefined;
}

/**
 * Roles whose loot does not exist until its container is unwrapped: a Mystery
 * Box's god loot is created and opened in one step (`UnwrapRandomLoot`).
 */
export function traitOfferRolesBuiltAtUnwrap(
  catalog: Catalog,
  rewardType: string,
): ReadonlySet<string> {
  const bindings = [
    ...catalog.rewards.producerLifecycles.values.flatMap(
      (profile) => profile.rewardTypes.byKey[rewardType]?.acquisitionLifecycle ?? [],
    ),
    ...catalog.rewards.shops.values.flatMap((profile) =>
      profile.groups.values.flatMap((group) =>
        group.options.values.flatMap((option) =>
          option.rewardType === rewardType ? option.acquisitionLifecycle : [],
        ),
      ),
    ),
  ];
  return new Set(
    bindings.filter((binding) => binding.lifecyclePoint === 'afterUnwrap').map((b) => b.role),
  );
}

function spawnedKeys(
  catalog: Catalog,
  spawned: SpawnedTraitOffer,
  roles?: readonly string[],
): readonly string[] {
  const unwrapped = traitOfferRolesBuiltAtUnwrap(catalog, spawned.offer.rewardType);
  const include = (role: string) =>
    !unwrapped.has(role) && (roles === undefined || roles.includes(role));
  return [
    ...Object.keys(spawned.traitOffersByAcquisitionRole ?? {})
      .filter(include)
      .map((role) => semanticAddressKey(createTraitOfferAddress(spawned.origin, role))),
    ...Object.keys(spawned.levelResolutionsByAcquisitionRole ?? {})
      .filter(include)
      .map((role) => semanticAddressKey(createLevelResolutionAddress(spawned.origin, role))),
  ];
}

/** Records loot whose options native builds now, from the current state. */
export function spawnPendingTraitOffers(
  catalog: Catalog,
  state: SimulationState,
  spawned: readonly SpawnedTraitOffer[],
  roles?: readonly string[],
): SimulationState {
  let next = state;
  for (const loot of spawned) {
    const room = traitOfferRoomKey(loot.origin);
    const keys = spawnedKeys(catalog, loot, roles);
    if (room === undefined || keys.length === 0) continue;
    const record = Object.freeze({
      context: contextOf(next),
      build: 'spawn' as const,
      ...(loot.spawnArguments === undefined ? {} : { spawnArguments: loot.spawnArguments }),
      ...(loot.marks === undefined ? {} : { marks: loot.marks }),
    });
    next = withRoom(next, room, {
      ...(next.pendingTraitOffers[room] ?? {}),
      ...Object.fromEntries(keys.map((key) => [key, record])),
    });
  }
  return next;
}

/** Whether an earlier contact spawned this loot and it is still unopened. */
export function isPendingTraitOffer(state: SimulationState, address: SemanticAddress): boolean {
  const room = traitOfferRoomKey(address);
  return (
    room !== undefined &&
    state.pendingTraitOffers[room]?.[semanticAddressKey(address)] !== undefined
  );
}

/** Removes an opened loot; its options were read when the screen opened. */
export function openPendingTraitOffer(
  state: SimulationState,
  address: SemanticAddress,
): SimulationState {
  const room = traitOfferRoomKey(address);
  const records = room === undefined ? undefined : state.pendingTraitOffers[room];
  const key = semanticAddressKey(address);
  if (room === undefined || records?.[key] === undefined) return state;
  const { [key]: _opened, ...rest } = records;
  void _opened;
  return withRoom(state, room, rest);
}

/** Removes a loot the game destroys unopened, such as a Trial's god not taken. */
export function discardPendingTraitOffer(
  state: SimulationState,
  address: SemanticAddress,
): SimulationState {
  return openPendingTraitOffer(state, address);
}

/** Every loot left in a room disappears with it. */
export function closePendingTraitOfferRoom(state: SimulationState, room: string): SimulationState {
  return state.pendingTraitOffers[room] === undefined ? state : withRoom(state, room, undefined);
}

/** A rebuild keeps the loot's marks and earlier builds and drops its spawn arguments. */
function rebuiltRecord(
  record: PendingTraitOfferRecord,
  build: 'closeRebuild' | 'openRebuild',
  context: PendingTraitOfferContext,
  earlierBuilds: readonly PendingTraitOfferContext[] | undefined,
): PendingTraitOfferRecord {
  return Object.freeze({
    context,
    build,
    ...(record.marks === undefined ? {} : { marks: record.marks }),
    ...(earlierBuilds === undefined ? {} : { earlierBuilds }),
  });
}

/** The builds a record holds before `context`'s: an open rebuild has not built yet. */
function realizedBuilds(record: PendingTraitOfferRecord): readonly PendingTraitOfferContext[] {
  return Object.freeze([...(record.earlierBuilds ?? []), record.context]);
}

export function applyTraitOfferContextTransition(
  state: SimulationState,
  transition: TraitOfferContextTransition,
): SimulationState {
  const records = state.pendingTraitOffers[transition.room];
  if (records === undefined) return state;
  switch (transition.kind) {
    case 'screenCompleted': {
      const context = contextOf(state);
      return withRoom(
        state,
        transition.room,
        Object.fromEntries(
          Object.entries(records).map(([key, record]) => [
            key,
            rebuiltRecord(record, 'closeRebuild', context, realizedBuilds(record)),
          ]),
        ),
      );
    }
    case 'invalidated':
      return withRoom(
        state,
        transition.room,
        Object.fromEntries(
          Object.entries(records).map(([key, record]) => [
            key,
            record.build === 'openRebuild'
              ? record
              : rebuiltRecord(record, 'openRebuild', record.context, record.earlierBuilds),
          ]),
        ),
      );
  }
}

function pendingRecord(state: SimulationState, address: SemanticAddress) {
  const room = traitOfferRoomKey(address);
  return room === undefined
    ? undefined
    : state.pendingTraitOffers[room]?.[semanticAddressKey(address)];
}

/** The builds a loot made before the one in force: an open rebuild has not built yet. */
function earlierBuildContexts(
  record: PendingTraitOfferRecord,
): readonly PendingTraitOfferContext[] {
  return record.build === 'openRebuild' ? realizedBuilds(record) : (record.earlierBuilds ?? []);
}

/**
 * The build an earlier-spawned, unopened loot opens on; undefined for loot
 * built as it opens. A spawn build reads no mark set after it.
 */
export function traitOfferBuildInForce(
  state: SimulationState,
  address: SemanticAddress,
): TraitOfferBuildInForce | undefined {
  const record = pendingRecord(state, address);
  if (record === undefined) return undefined;
  // Ordinary forces every god and Hermes build it is held for (build audit, Pickup marks).
  const forcedEarlier = earlierBuildContexts(record).some((context) =>
    context.traitHistory.activeChaosCurses.some((curse) => curse.semanticTag === 'Ordinary'),
  );
  return Object.freeze({
    kind: record.build,
    ...(record.spawnArguments?.blockRarities === undefined
      ? {}
      : { blockRarities: record.spawnArguments.blockRarities }),
    ...(record.build !== 'spawn' && record.marks?.ignoresRoomRarity === true
      ? { ignoresRoomRarity: true as const }
      : {}),
    ...(forcedEarlier ? { forceCommon: true as const } : {}),
  });
}

/**
 * The states of an earlier-spawned, unopened loot's builds before the one in
 * force, oldest first; empty for loot built as it opens.
 */
export function traitOfferEarlierBuildStates(
  state: SimulationState,
  address: SemanticAddress,
): readonly SimulationState[] {
  const record = pendingRecord(state, address);
  if (record === undefined) return Object.freeze([]);
  return Object.freeze(
    earlierBuildContexts(record).map((context) => Object.freeze({ ...state, ...context })),
  );
}

/**
 * The state an offer's options were built from: its spawn or last close
 * rebuild, or the open-time state for an open rebuild or a loot built as it opens.
 */
export function traitOfferGenerationState(
  state: SimulationState,
  address: SemanticAddress,
): SimulationState {
  const record = pendingRecord(state, address);
  return record === undefined || record.build === 'openRebuild'
    ? state
    : Object.freeze({ ...state, ...record.context });
}

/** Serializable semantic projection used for trait offer context identity. */
export function traitOfferContextProjection(context: PendingTraitOfferContext): readonly unknown[] {
  return Object.freeze([
    context.traitHistory,
    context.arcanaFear,
    context.keepsakes,
    context.equipment,
    context.hexProgress,
    context.rewardHistory.lastRewardRecreation ?? null,
    context.stygianWell.yarnUses,
    context.stygianWell.hymnUses,
  ]);
}
