import {
  acquisitionSiteStorageKey,
  parseArtificerReplacementEntryKey,
  authoredAcquisitionSources,
  createBiomeAddress,
  createOccurrenceAddress,
  semanticAddressKey,
  type AcquisitionEntryAddress,
  type AcquisitionRoleAddress,
  type AuthoredRewardState,
  type OccurrenceAddress,
  type OccurrenceId,
} from '@run-planner/engine/authored-project';
import {
  liveRoomForProjectEvaluationAssembly,
  type LivePickup,
  type LiveVerb,
} from '@run-planner/engine/simulation';
import {
  locallyValidRewardOffers,
  offerGod,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import type { RunImportContext } from './import';
import { authoredOccurrence, occurrenceIdOf } from './occurrences';
import { pickupUseNameOf } from './room-uses';
import type { RunRecordRoom } from './run-record/model';

export type ConversionKind = 'artificer' | 'timePiece';

/** The occurrence a record room is a visit of. */
const roomOccurrenceAddress = (context: RunImportContext, roomIndex: number) =>
  createOccurrenceAddress(
    createBiomeAddress(
      context.assembly().project.route.routeKey,
      context.occurrences.biomeOfRoom[roomIndex]!,
    ),
    context.occurrences.occurrenceOf(roomIndex) as OccurrenceId,
  );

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
 * Conversions never placed: a room whose search found no sequence doing what
 * the record counts, or one the walk never composed. A stopped walk reports
 * those through its stop's room.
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
    const name = pickupUseNameOf(context, acquisition, offer);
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

/** The reward types of the Artificer replacements the plan holds in a record room's occurrence. */
export function authoredArtificerReplacements(
  context: RunImportContext,
  roomIndex: number,
): readonly string[] {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    context.occurrences.biomeOfRoom[roomIndex]!,
    context.occurrences.occurrenceOf(roomIndex),
  );
  return Object.values(occurrence?.acquisitionSites ?? {}).flatMap((site) =>
    Object.entries(site?.pickupEntries ?? {}).flatMap(([entryKey, entry]) =>
      entry === null ||
      entry === undefined ||
      parseArtificerReplacementEntryKey(entryKey) === undefined
        ? []
        : [entry.offer.rewardType],
    ),
  );
}
