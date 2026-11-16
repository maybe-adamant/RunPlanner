import {
  acquisitionSiteStorageKey,
  authoredAcquisitionSources,
  createBiomeAddress,
  createOccurrenceAddress,
  semanticAddressKey,
  type AcquisitionEntryAddress,
  type AcquisitionRoleAddress,
  type AuthoredRewardState,
  type OccurrenceAddress,
  type OccurrenceId,
  type ProjectCommand,
} from '@run-planner/engine/authored-project';
import {
  liveRoomForProjectEvaluationAssembly,
  type LivePickup,
  type LiveVerb,
} from '@run-planner/engine/simulation';
import {
  locallyValidRewardOffers,
  offerGod,
  pickupUseName,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import { recordedEntryStates } from './conformance';
import type { RunImportContext } from './import';
import { authoredOccurrence, occurrenceIdOf, recordHubStay } from './occurrences';
import type { RunRecordRoom } from './run-record/model';

export type ConversionKind = 'artificer' | 'timePiece';

const recordAt = (roomIndex: number) => ({ roomIndex, visit: 0 });

/** The occurrence a record room is a visit of. */
const roomOccurrenceAddress = (context: RunImportContext, roomIndex: number) =>
  createOccurrenceAddress(
    createBiomeAddress(
      context.assembly().project.route.routeKey,
      context.occurrences.biomeOfRoom[roomIndex]!,
    ),
    context.occurrences.occurrenceOf(roomIndex) as OccurrenceId,
  );

/**
 * An Artificer replacement a search pinned; `assumed` unless the next entry save settled it,
 * `unused` when it may lack a use because a Time Piece of the room then takes it.
 */
export interface ConversionReplacement {
  readonly rewardType: string;
  readonly assumed: boolean;
  readonly unused?: boolean;
}

/** A room's recorded conversions one by one: each Artificer, then each Time Piece. */
export function recordedConversions(
  context: RunImportContext,
  roomIndex: number,
): readonly ConversionKind[] {
  const conversions = context.record.rooms[roomIndex]!.conversions;
  return [
    ...Array<ConversionKind>(conversions?.artificer ?? 0).fill('artificer'),
    ...Array<ConversionKind>(conversions?.timePiece ?? 0).fill('timePiece'),
  ];
}

/**
 * A room's recorded Artificer and Time Piece conversions act on its room
 * reward and the replacements Artificer spawns. Ship and Fields rooms convert
 * their own pickups.
 */
export function importDispositions(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const roomIndex of context.record.rooms.keys()) {
    const used = `conversion:${roomIndex}`;
    if (recordedConversions(context, roomIndex).length === 0 || context.used.has(used)) continue;
    const state = authoredOccurrence(
      project,
      context.occurrences.biomeOfRoom[roomIndex]!,
      context.occurrences.occurrenceOf(roomIndex),
    )?.state.kind;
    if (state === undefined || state === 'shipCombat' || state === 'fieldsCombat') continue;
    // A replacement drawn unseen is read from the stores once the window closes (rerolls.ts).
    if (hiddenArtificerDraw(context, roomIndex) === true) continue;
    if (convertRoomPickups(context, roomIndex, false)) context.used.add(used);
  }
}

/**
 * Whether a room reward's recorded Artificer drew a replacement the room has
 * no use of while a recorded Time Piece could turn it to Gold. The game drew
 * it from its store all the same, so the room's conversions wait for the
 * window's solve while the next entry save can close it. Decided on a probe
 * applying the Artificer; undefined while the room reward has yet to spawn
 * with its reward settled.
 */
export function hiddenArtificerDraw(
  context: RunImportContext,
  roomIndex: number,
): boolean | undefined {
  const kinds = recordedConversions(context, roomIndex);
  if (
    !kinds.includes('artificer') ||
    !kinds.includes('timePiece') ||
    context.used.has(`conversion:${roomIndex}`) ||
    context.used.has(`artificerOpen:${roomIndex}`) ||
    recordedEntryStates(context.record)[roomIndex + 1] === undefined ||
    recordHubStay(context.assembly().project, context.occurrences, roomIndex) !== undefined
  )
    return false;
  const room = context.record.rooms[roomIndex]!;
  if (room.wheels !== undefined || room.fields !== undefined) return false;
  const live = conversionPickups(context, roomOccurrenceAddress(context, roomIndex), room);
  const reward = live?.pickups.find(
    (pickup): pickup is ConvertiblePickup =>
      pickup.item.source.kind === 'roomReward' &&
      pickup.acquisition !== undefined &&
      pickup.offer !== undefined,
  );
  if (reward === undefined) return live?.settled === true ? false : undefined;
  if (reward.disposition !== 'normal' || reward.collected) return false;
  const verb = conversionVerb(reward, 'artificer');
  if (verb === undefined) return false;
  return context.probe(() => {
    if (!verb.commands!.every((command) => context.apply(command))) return false;
    const found = artificerReplacement(
      context,
      reward.acquisition,
      reward.offer.rewardType,
      roomIndex,
    );
    return found.entry !== undefined && found.replacement === undefined;
  });
}

/**
 * Converts as recorded each room reward whose hidden Artificer draw waits for
 * a window the walk will not close; the replacement stays unread. Returns
 * whether any was released.
 */
export function releaseHiddenArtificerDraws(context: RunImportContext): boolean {
  let released = false;
  for (const roomIndex of context.record.rooms.keys())
    if (hiddenArtificerDraw(context, roomIndex) === true) {
      context.used.add(`artificerOpen:${roomIndex}`);
      released = true;
    }
  return released;
}

/**
 * A converted acquisition's Artificer replacement entry and the first reward
 * there the room's uses name that the converted pickup is not, of the type a
 * search pinned; a pinned one `unused` needs no use.
 */
function artificerReplacement(
  context: RunImportContext,
  acquisition: AcquisitionRoleAddress,
  convertedRewardType: string,
  roomIndex: number,
  pinned?: ConversionReplacement,
): {
  readonly entry: AcquisitionEntryAddress | undefined;
  readonly replacement: ResolvedRewardOffer | undefined;
} {
  const room = context.record.rooms[roomIndex]!;
  const after = context.candidates().evaluate({ kind: 'acquisitionConversion', acquisition });
  const entry =
    after.kind === 'acquisitionConversion' ? after.result.artificerReplacementAddress : undefined;
  const types =
    after.kind === 'acquisitionConversion'
      ? (after.result.artificerReplacementRewardTypes ?? [])
      : [];
  const replacement = types
    .filter((type) => type !== convertedRewardType)
    .flatMap((type) => replacementOffers(context, roomIndex, type))
    .find(
      (offer) =>
        (pinned === undefined || offer.rewardType === pinned.rewardType) &&
        (pinned?.unused === true ||
          (room.uses[pickupUseName(context.catalog.rewards, offer) ?? ''] ?? 0) > 0),
    );
  return { entry, replacement };
}

/**
 * Gives a converted acquisition's Artificer replacement its reward (see
 * `artificerReplacement`). False when the pinned replacement does not place.
 */
function authorArtificerReplacement(
  context: RunImportContext,
  acquisition: AcquisitionRoleAddress,
  convertedRewardType: string,
  roomIndex: number,
  pinned?: ConversionReplacement,
): boolean {
  const record = { roomIndex, visit: 0 };
  const { entry, replacement } = artificerReplacement(
    context,
    acquisition,
    convertedRewardType,
    roomIndex,
    pinned,
  );
  if (entry === undefined || replacement === undefined) {
    if (pinned !== undefined) return false;
    context.note({ area: 'conversion', reason: 'notInRecord', address: acquisition, record });
    return true;
  }
  const command: ProjectCommand = {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry,
    value: replacement,
  };
  const applied = context.apply(command);
  if (!applied && pinned !== undefined) return false;
  if (applied && pinned?.assumed === false) return true;
  // The replacement is inferred from the room's uses, not recorded as such.
  context.note({
    area: 'conversion',
    reason: applied ? 'assumption' : 'refused',
    address: entry,
    applied: command,
    record,
  });
  return true;
}

/** A room reward's placed Artificer replacement: its entry, its reward, and the types the engine admits there. */
export interface RoomArtificer {
  readonly entry: AcquisitionEntryAddress;
  readonly current: ResolvedRewardOffer;
  readonly rewardTypes: readonly string[];
}

/** The room reward's Artificer replacement once the conversion placed one; undefined otherwise. */
export function roomRewardArtificer(
  context: RunImportContext,
  roomIndex: number,
): RoomArtificer | undefined {
  if (!recordedConversions(context, roomIndex).includes('artificer')) return undefined;
  const pickup = conversionPickups(
    context,
    roomOccurrenceAddress(context, roomIndex),
    context.record.rooms[roomIndex]!,
  )?.pickups.find(
    (candidate) =>
      candidate.item.source.kind === 'roomReward' && candidate.disposition === 'artificer',
  );
  const placed =
    pickup?.acquisition === undefined
      ? undefined
      : placedArtificerReplacement(context, pickup.acquisition);
  return placed === undefined
    ? undefined
    : { entry: placed.entry, current: placed.reward.offer, rewardTypes: placed.rewardTypes };
}

/**
 * The pickup an Artificer conversion of `acquisition` placed, once one holds a
 * reward, with the types the engine admits there.
 */
export function placedArtificerReplacement(
  context: RunImportContext,
  acquisition: AcquisitionRoleAddress,
):
  | {
      readonly entry: AcquisitionEntryAddress;
      readonly reward: AuthoredRewardState;
      readonly rewardTypes: readonly string[];
    }
  | undefined {
  const evaluation = context.candidates().evaluate({ kind: 'acquisitionConversion', acquisition });
  const entry =
    evaluation.kind === 'acquisitionConversion'
      ? evaluation.result.artificerReplacementAddress
      : undefined;
  const hostId = entry === undefined ? undefined : occurrenceIdOf(entry);
  const reward =
    entry === undefined || hostId === undefined
      ? undefined
      : authoredOccurrence(context.assembly().project, entry.biomeKey, hostId)?.acquisitionSites?.[
          acquisitionSiteStorageKey(entry.site)
        ]?.pickupEntries?.[entry.entryKey];
  return entry === undefined ||
    reward === undefined ||
    reward === null ||
    evaluation.kind !== 'acquisitionConversion'
    ? undefined
    : { entry, reward, rewardTypes: evaluation.result.artificerReplacementRewardTypes ?? [] };
}

/** Replaces a placed Artificer replacement with one of `rewardType`; a boon takes a god the room used. */
export function pinArtificerReplacement(
  context: RunImportContext,
  roomIndex: number,
  artificer: RoomArtificer,
  rewardType: string,
): boolean {
  if (artificer.current.rewardType === rewardType) return true;
  const values = replacementOffers(context, roomIndex, rewardType);
  return values.some((value) =>
    context.transaction(() =>
      context.apply({ kind: 'ReplaceAcquisitionEntryOffer', entry: artificer.entry, value }),
    ),
  );
}

/**
 * The offers of a replacement reward type the room's record names. A type whose
 * offers come from a god takes each god loot the room used, whose screen it
 * opened, that its own reward is not, in use order; any other type its one offer.
 */
function replacementOffers(
  context: RunImportContext,
  roomIndex: number,
  rewardType: string,
): readonly ResolvedRewardOffer[] {
  const offers =
    context.catalog.rewards.rewardTypes.byKey[rewardType] === undefined
      ? []
      : locallyValidRewardOffers(context.catalog.rewards, rewardType);
  if (!offers.some((offer) => offerGod(offer) !== undefined)) return [{ rewardType }];
  const room = context.record.rooms[roomIndex]!;
  return Object.keys(room.uses)
    .filter(
      (loot) =>
        loot !== room.reward?.lootName &&
        context.catalog.traitGiverByAcquisitionGameName[loot] !== undefined &&
        room.traitScreens.some((screen) => screen.giver === loot),
    )
    .flatMap((loot) => offers.filter((offer) => offerGod(offer) === loot));
}

/**
 * Conversions never placed: a room recording two on its room reward, or one
 * whose pickup the record does not identify. A stopped walk reports those
 * through its stop's room.
 */
export function reportUnplacedDispositions(
  context: RunImportContext,
  throughRoom = context.record.rooms.length - 1,
): void {
  for (const roomIndex of context.record.rooms.keys()) {
    if (roomIndex > throughRoom) break;
    const kinds = recordedConversions(context, roomIndex);
    if (kinds.length === 0 || context.used.has(`conversion:${roomIndex}`)) continue;
    context.note({
      area: 'conversion',
      reason: 'notInRecord',
      record: { roomIndex, visit: 0 },
      ...(kinds.length > 1 ? { count: kinds.length } : {}),
    });
  }
}

/**
 * Applies a room's recorded conversions to its live pickups: its room reward,
 * each Ship wheel's picked reward or each Fields cage and optional reward, and
 * each Artificer replacement, in the order they spawn. Each pickup the room's
 * uses explain was collected (a used pickup is never converted); each recorded
 * conversion, by count, takes the next pickup they leave unexplained, through
 * the engine's transform or goldify verb at the pickup's own moment, and is
 * refused when none is left. An optional pickup the plan leaves in the room
 * (its row not placed) takes none. An Artificer replacement spawns as a live pickup a later
 * Time Piece takes. A pickup already holding its conversion is not converted
 * again. Waits, returning false, until the room's `hosts` pickups have
 * spawned; once the window has closed what is missing is refused. Artificer takes
 * `replacement` when a search pinned one; one that does not place, or that the
 * room has no use of and no Time Piece turns to Gold, returns false.
 */
export function convertRoomPickups(
  context: RunImportContext,
  roomIndex: number,
  closed: boolean,
  {
    kinds = recordedConversions(context, roomIndex),
    replacement,
    hosts = context.record.rooms[roomIndex]!.wheels?.length ?? 1,
  }: {
    readonly kinds?: readonly ConversionKind[];
    readonly replacement?: ConversionReplacement | undefined;
    /** How many pickups the room spawns on its own: its room reward, wheels, or Fields rewards. */
    readonly hosts?: number;
  } = {},
): boolean {
  const room = context.record.rooms[roomIndex]!;
  const project = context.assembly().project;
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const occurrence = authoredOccurrence(project, biomeKey, occurrenceId);
  if (occurrence === undefined) return false;
  const roomAddress = roomOccurrenceAddress(context, roomIndex);
  // Conversions refused at the room alike are one entry, with their count.
  const refused = (count = 1) =>
    count > 0 &&
    context.note({
      area: 'conversion',
      reason: 'refused',
      address: roomAddress,
      record: recordAt(roomIndex),
      ...(count > 1 ? { count } : {}),
    });
  let refusals = 0;
  // Conversions wait for the room reward, every wheel's pickup or every Fields reward to spawn
  // with its reward settled enough to name the object it is used as (a Devotion's gods, a boon's god).
  const initial = conversionPickups(context, roomAddress, room)?.pickups;
  if (
    initial === undefined ||
    initial.filter(
      (pickup) => pickup.item.source.kind !== 'generated' && pickup.useName !== undefined,
    ).length < hosts
  ) {
    if (replacement !== undefined) return false;
    if (closed) refused(kinds.length);
    return closed;
  }
  // A Time Piece may take the replacement of an Artificer the solve still searches.
  const artificerWaits =
    !kinds.includes('artificer') && recordedConversions(context, roomIndex).includes('artificer');
  const timePieces = room.conversions?.timePiece ?? 0;
  // The solve draws one replacement: only the first Artificer takes it. One the room has no
  // use of was not taken, so a Time Piece must take it.
  let unpinned = replacement;
  let pinnedSource: AcquisitionRoleAddress | undefined;
  const taken = new Set<string>();
  /** The pickup a conversion of `kind` takes: one already holding it, else the next it can take. */
  const next = (kind: ConversionKind) => {
    const open = (conversionPickups(context, roomAddress, room)?.pickups ?? []).filter(
      (pickup): pickup is ConvertiblePickup =>
        pickup.acquisition !== undefined &&
        pickup.offer !== undefined &&
        !pickup.collected &&
        !taken.has(semanticAddressKey(pickup.item.owner)),
    );
    const converted = open.find((pickup) => pickup.disposition === kind);
    const target =
      converted ??
      open.find((pickup) => pickup.disposition === 'normal' && conversionVerb(pickup, kind));
    return { converted, target };
  };
  for (const kind of recordedConversions(context, roomIndex)) {
    let { converted, target } = next(kind);
    // Only when no pickup takes the conversion: a collected pickup left unplaced can hold the
    // walk before later wheels, so the room's required items are collected (never converted)
    // and the conversion looks once more.
    if (
      target === undefined &&
      conversionPickups(context, roomAddress, room)?.blocked === 'placement' &&
      context.collectRequired(roomAddress)
    )
      ({ converted, target } = next(kind));
    const pinned =
      kind === 'artificer' && unpinned !== undefined
        ? { ...unpinned, unused: timePieces > 0 }
        : undefined;
    if (kind === 'artificer') unpinned = undefined;
    if (target === undefined) {
      if (pinned !== undefined) return false;
      // A pickup still to spawn (a Devotion's second god) may take it once the walk gets there;
      // a replacement whose draw the record does not name holds no conversion, and waits for none.
      const now = conversionPickups(context, roomAddress, room);
      if (
        !closed &&
        now?.settled === false &&
        !now.pickups.some(
          (pickup) =>
            pickup.disposition === 'artificer' &&
            pickup.acquisition !== undefined &&
            placedArtificerReplacement(context, pickup.acquisition) === undefined,
        )
      )
        return false;
      if (kinds.includes(kind) && !(kind === 'timePiece' && artificerWaits)) refusals += 1;
      continue;
    }
    taken.add(semanticAddressKey(target.item.owner));
    if (converted !== undefined || !kinds.includes(kind)) continue;
    const verb = conversionVerb(target, kind)!;
    if (!context.transaction(() => verb.commands!.every((command) => context.apply(command)))) {
      context.note({
        area: 'conversion',
        reason: 'refused',
        address: target.acquisition,
        record: recordAt(roomIndex),
      });
      // A pinned replacement needs its Artificer applied.
      if (pinned !== undefined) return false;
      continue;
    }
    if (kind !== 'artificer') continue;
    if (
      !authorArtificerReplacement(
        context,
        target.acquisition,
        target.offer.rewardType,
        roomIndex,
        pinned,
      ) &&
      pinned !== undefined
    )
      return false;
    if (pinned !== undefined) pinnedSource = target.acquisition;
  }
  refused(refusals);
  if (pinnedSource === undefined || timePieces === 0) return true;
  // A pinned replacement the room has no use of must have been turned to Gold.
  const placed = placedArtificerReplacement(context, pinnedSource);
  const pickup = (conversionPickups(context, roomAddress, room)?.pickups ?? []).find(
    (candidate) =>
      placed !== undefined &&
      semanticAddressKey(candidate.item.owner) === semanticAddressKey(placed.entry),
  );
  return pickup !== undefined && (pickup.collected || pickup.disposition === 'timePiece');
}

/** One live room-reward, wheel or Artificer-replacement pickup of a room. */
interface ConversionPickup {
  readonly item: LivePickup;
  /** The one role collecting it takes; absent where it has several, which no conversion takes. */
  readonly acquisition?: AcquisitionRoleAddress;
  /** Its reward, once chosen. */
  readonly offer?: ResolvedRewardOffer;
  /** The name the record counts its use under, once its reward names it. */
  readonly useName?: string;
  readonly disposition: ConversionKind | 'normal';
  /** The room's uses explain it: one use of its record name, taken in spawn order. */
  readonly collected: boolean;
  /** Its verbs at its own moment: where its row stands, else its canonical placement. */
  readonly verbs: readonly LiveVerb[];
}

/**
 * A room's reward or wheel pickups and Artificer replacements as its live room
 * spawns them, in spawn order, each with whether the room's uses explain it,
 * and whether the walk stops in the room at a required item left unplaced.
 * Undefined while the walk has not reached the room.
 */
function conversionPickups(
  context: RunImportContext,
  roomAddress: OccurrenceAddress,
  room: RunRecordRoom,
):
  | {
      readonly pickups: readonly ConversionPickup[];
      readonly blocked?: 'placement';
      /** Nothing more spawns there: the walk has left the room, or stops in it. */
      readonly settled: boolean;
    }
  | undefined {
  const live = liveRoomForProjectEvaluationAssembly(
    context.catalog,
    context.assembly(),
    roomAddress,
  );
  if (live === undefined) return undefined;
  const occurrence = authoredOccurrence(
    context.assembly().project,
    roomAddress.biomeKey,
    roomAddress.occurrenceId,
  );
  const sources = new Map(
    (occurrence === undefined
      ? []
      : authoredAcquisitionSources(
          createBiomeAddress(roomAddress.routeKey, roomAddress.biomeKey),
          occurrence,
        )
    ).map((source) => [semanticAddressKey(source.acquisition), source] as const),
  );
  const seen = new Map<string, { item: LivePickup; at: { gap: number; verbs: LiveVerb[] }[] }>();
  for (const gap of live.gaps)
    for (const item of gap.items) {
      if (item.kind !== 'pickup') continue;
      const source = item.source;
      if (
        source.kind !== 'roomReward' &&
        source.kind !== 'rewardWheel' &&
        source.kind !== 'fieldsReward' &&
        !(source.kind === 'generated' && source.family.kind === 'artificer')
      )
        continue;
      const key = semanticAddressKey(item.owner);
      const entry = seen.get(key) ?? { item, at: [] };
      entry.at.push({ gap: gap.index, verbs: [...item.verbs] });
      seen.set(key, entry);
    }
  const uses = new Map(Object.entries(room.uses));
  const pickups = [...seen.values()].map(({ item, at }): ConversionPickup => {
    const acquisition = item.acquisition;
    const source =
      acquisition === undefined ? undefined : sources.get(semanticAddressKey(acquisition));
    // The authored reward, else the one the walk spawned it with.
    const offer =
      source?.reward.offer ?? (item.reward?.kind === 'offer' ? item.reward.offer : undefined);
    const name =
      offer === undefined
        ? undefined
        : pickupUseName(context.catalog.rewards, offer, acquisition?.acquisitionRole);
    // The plan takes a required pickup, and an optional one only once its row is placed: one
    // it leaves in the room explains no use and takes no conversion.
    const taken = item.participation === 'required' || item.placed === true;
    // Its own moment: where its row stands, else the placement the engine marks canonical.
    const moment = !taken
      ? undefined
      : (at.find(({ verbs }) => verbs.some((verb) => verb.standing === true)) ??
        at.find(({ verbs }) => verbs.some((verb) => verb.canonical === true)));
    const left = name === undefined || !taken ? 0 : (uses.get(name) ?? 0);
    if (left > 0) uses.set(name!, left - 1);
    return {
      item,
      ...(acquisition === undefined ? {} : { acquisition }),
      ...(offer === undefined ? {} : { offer }),
      ...(name === undefined ? {} : { useName: name }),
      disposition:
        (acquisition === undefined
          ? undefined
          : source?.reward.dispositionByAcquisitionRole[acquisition.acquisitionRole]?.kind) ??
        'normal',
      collected: left > 0,
      verbs: moment?.verbs ?? [],
    };
  });
  const settled = live.leftBehind !== undefined;
  return live.blocked?.kind === 'placement'
    ? { pickups, blocked: 'placement', settled }
    : { pickups, settled };
}

/** A pickup a conversion can take: one role, its reward chosen. */
type ConvertiblePickup = ConversionPickup & {
  readonly acquisition: AcquisitionRoleAddress;
  readonly offer: ResolvedRewardOffer;
};

/** The verb converting a pickup with `kind` at its moment, with the commands that perform it. */
function conversionVerb(pickup: ConversionPickup, kind: ConversionKind): LiveVerb | undefined {
  const verb = kind === 'artificer' ? 'transform' : 'goldify';
  return pickup.verbs.find(
    (candidate) =>
      candidate.verb === verb &&
      candidate.standing !== true &&
      candidate.commands !== undefined &&
      candidate.commands.length > 0,
  );
}
