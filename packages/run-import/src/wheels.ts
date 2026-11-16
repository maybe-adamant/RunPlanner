import {
  type AcquisitionRoleAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  routeRoomDeclaration,
  type OccurrenceId,
  type ProjectCommand,
  type RewardWheelOfferAddress,
  type RewardWheelState,
  type RoomOccurrence,
  requireShipCombatWheels,
  authoredAcquisitionSources,
  semanticAddressKey,
  type OccurrenceAddress,
} from '@run-planner/engine/authored-project';
import {
  locallyValidRewardOffers,
  offerGod,
  pickupUseName,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import {
  countedRewardTypeDomain,
  liveRoomForProjectEvaluationAssembly,
  type LivePickup,
  type LiveVerb,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import type { RunRecordRoom, RunRecordWheel } from './run-record/model';
import { entrySnapshot, recordedEntryStates, storeCounts } from './conformance';
import {
  authorArtificerReplacement,
  placedArtificerReplacement,
  recordedConversions,
  type ConversionKind,
  type ConversionReplacement,
} from './dispositions';
import { authorAcceptedAnswer } from './open-questions';
import { chooseRoomFit, exitFingerprint, searchRoom } from './room-search';
import type { RunImportContext } from './import';
import { authoredOccurrence } from './occurrences';
import type { RunImportReportEntry } from './report';
import {
  bracketDrawsAuthored,
  prependReplaced,
  roomPressTargets,
  type PressTarget,
} from './rerolls';
import {
  bracketClosed,
  bracketDraws,
  bracketStoresMatch,
  poolSpends,
  type Counts,
  type Replaced,
} from './store-brackets';

const record = (roomIndex: number) => ({ roomIndex, visit: 0 });

/** A ship's wheels in setup order: the record lists one per encounter that rolled a wheel. */
const wheelKey = (index: number) => `wheel${index + 1}`;

function shipVisit(
  context: RunImportContext,
  occurrenceId: string,
): { readonly roomIndex: number; readonly room: RunRecordRoom } | undefined {
  for (const roomIndex of context.occurrences.visitsOf(occurrenceId)) {
    const room = context.record.rooms[roomIndex]!;
    if (room.wheels !== undefined) return { roomIndex, room };
  }
  return undefined;
}

/**
 * Each wheel's picked offer: Left is the first roll, Right the second. When a
 * room's two-offer wheels used both sides, the record does not say which took
 * which; the first wheels in setup order take the Left uses, a canonical split
 * the solve checks against every other.
 */
function pickedIndices(room: RunRecordRoom): readonly (number | undefined)[] {
  const left = mixedLeftUses(room);
  return (room.wheels ?? []).map((wheel, index) =>
    wheel.offers === 1 || wheel.side === 'left'
      ? 1
      : wheel.side === 'right'
        ? 2
        : left === undefined
          ? undefined
          : index < left
            ? 1
            : 2,
  );
}

/** The Left uses of a room whose two-offer wheels used both sides; undefined otherwise. */
function mixedLeftUses(room: RunRecordRoom): number | undefined {
  const wheels = room.wheels ?? [];
  const left = room.uses['ShipsSteeringWheelLeft'] ?? 0;
  const right = room.uses['ShipsSteeringWheelRight'] ?? 0;
  return left > 0 &&
    right > 0 &&
    left + right === wheels.length &&
    wheels.every((wheel) => wheel.offers === 2 && wheel.side === undefined)
    ? left
    : undefined;
}

/**
 * Every way to give `left` of `count` wheels in setup order the Left pick, as
 * picked offer indices, the canonical split (Left picks first) first.
 */
export function sideSplits(count: number, left: number): readonly (readonly number[])[] {
  const splits: (readonly number[])[] = [];
  const extend = (prefix: readonly number[], lefts: number) => {
    if (prefix.length === count) {
      if (lefts === 0) splits.push(prefix);
      return;
    }
    if (lefts > 0) extend([...prefix, 1], lefts - 1);
    if (count - prefix.length > lefts) extend([...prefix, 2], lefts);
  };
  extend([], left);
  return splits;
}

/**
 * Each recorded wheel's store, offer count and picked side, authored once its
 * ship is entered; what the record leaves open keeps the default and is reported.
 */
export function importWheels(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      const used = `wheels:${occurrence.occurrenceId}`;
      if (
        occurrence.state.kind !== 'shipCombat' ||
        context.used.has(used) ||
        !context.pending(occurrence.occurrenceId)
      )
        continue;
      const visit = shipVisit(context, occurrence.occurrenceId);
      if (visit === undefined) continue;
      context.used.add(used);
      importShipWheels(context, biome.biomeKey, occurrence, visit.room, visit.roomIndex);
    }
}

function importShipWheels(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  room: RunRecordRoom,
  roomIndex: number,
): void {
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const picks = pickedIndices(room);
  for (const [index, recorded] of (room.wheels ?? []).entries()) {
    const wheel = createRewardWheelAddress(biome, occurrence.occurrenceId, wheelKey(index));
    const state = (): RewardWheelState | undefined => {
      const current = authoredOccurrence(
        context.assembly().project,
        biomeKey,
        occurrence.occurrenceId,
      );
      return current?.state.kind === 'shipCombat'
        ? current.state.wheels[wheel.wheelKey]
        : undefined;
    };
    if (state() === undefined) {
      context.note({ area: 'wheel', reason: 'refused', address: wheel, record: record(roomIndex) });
      continue;
    }
    const picked = picks[index];
    // Each step reads the wheel the previous left: a one-offer count already picks its offer.
    const steps: readonly ((current: RewardWheelState) => ProjectCommand | undefined)[] = [
      (current) =>
        current.storeKey === recorded.store
          ? undefined
          : { kind: 'ReplaceRewardWheelStore', wheel, storeKey: recorded.store },
      (current) =>
        recorded.offers === undefined || current.offerCount === recorded.offers
          ? undefined
          : { kind: 'ReplaceRewardWheelOfferCount', wheel, offerCount: recorded.offers },
      (current) =>
        picked === undefined || current.pickedOfferIndex === picked
          ? undefined
          : { kind: 'ReplaceRewardWheelPicked', wheel, pickedOfferIndex: picked },
    ];
    for (const next of steps) {
      const step = next(state()!);
      if (step !== undefined && !context.applyValid(step))
        context.note({
          area: 'wheel',
          reason: 'refused',
          address: wheel,
          applied: step,
          record: record(roomIndex),
        });
    }
    // Neither the save nor the use record shows which of two offers was taken;
    // a split of mixed sides is settled by the solve instead.
    if (recorded.offers === undefined || picked === undefined)
      context.note({
        area: 'wheel',
        reason: 'notInRecord',
        address: wheel,
        record: record(roomIndex),
      });
  }
}

/**
 * A wheel offer from the record: the picked one is the setup's pick; a god
 * the save never names is the one its room names, else the one the room's
 * next entry save accepts, else it stays open. The other offer of a
 * two-offer wheel whose side is known is not saved: it takes a provisional
 * value that `solveWheelOffers` settles from the room's saved stores.
 */
export function answerWheels(context: RunImportContext, reason: SemanticFinding): boolean {
  const offer = reason.origin;
  if (offer.kind !== 'rewardWheelOffer' || reason.code !== 'rewardMissing') return false;
  const visit = shipVisit(context, offer.occurrenceId);
  const index = Number(/^wheel(\d+)$/.exec(offer.wheelKey)?.[1]) - 1;
  const recorded = visit?.room.wheels?.[index];
  const state = (() => {
    const current = authoredOccurrence(
      context.assembly().project,
      offer.biomeKey,
      offer.occurrenceId,
    );
    return current?.state.kind === 'shipCombat' ? current.state.wheels[offer.wheelKey] : undefined;
  })();
  if (visit === undefined || recorded === undefined || state === undefined) return false;
  const offerIndex = Number(/^offer(\d+)$/.exec(offer.offerKey)?.[1]);
  if (offerIndex !== state.pickedOfferIndex)
    return (
      recorded.offers !== undefined &&
      pickedIndices(visit.room)[index] !== undefined &&
      answerProvisionally(context, offer, visit.roomIndex)
    );
  const { type, lootName } = recorded.picked;
  const named = (source: string) =>
    (visit.room.uses[source] ?? 0) > 0 ||
    visit.room.traitScreens.some((screen) => screen.giver === source);
  const values = locallyValidRewardOffers(context.catalog.rewards, type)
    .filter((value) => lootName === undefined || offerGod(value) === lootName)
    .filter((value) => wheelOfferSupported(context, offer, value))
    .sort(
      (left, right) =>
        Number(offerGod(right) !== undefined && named(offerGod(right)!)) -
        Number(offerGod(left) !== undefined && named(offerGod(left)!)),
    );
  const commands = values.map((value): ProjectCommand => ({
    kind: 'ReplaceRewardWheelOffer',
    offer,
    value,
  }));
  // A boon's god is the saved one, else the one god the room's screens or uses name.
  const namedGods = values.filter((value) => {
    const god = offerGod(value);
    return god !== undefined && named(god);
  });
  const godOpen = lootName === undefined && values.some((value) => offerGod(value) !== undefined);
  if (!godOpen || namedGods.length === 1) {
    if ((godOpen ? [commands[0]!] : commands).some((command) => context.applyValid(command)))
      return true;
    context.refuse();
    return false;
  }
  // Otherwise each god is judged at the room's next entry save.
  const answer = authorAcceptedAnswer(
    context,
    visit.roomIndex,
    commands.map((command) => [command]),
    { area: 'wheel', address: offer },
  );
  if (answer === undefined) return false;
  context.note({
    area: 'wheel',
    reason: 'notInRecord',
    address: offer,
    applied: answer.commands[0]!,
    ...(answer.alternatives.length === 0 ? {} : { alternatives: answer.alternatives }),
    record: record(visit.roomIndex),
  });
  return true;
}

function wheelOfferSupported(
  context: RunImportContext,
  offer: RewardWheelOfferAddress,
  value: ResolvedRewardOffer,
): boolean {
  const evaluation = context.candidates().evaluate({ kind: 'rewardWheelOffer', offer, value });
  return (
    evaluation.kind === 'rewardWheelOffer' &&
    evaluation.result.supported &&
    evaluation.result.findings.length === 0
  );
}

/**
 * The first value of a type the engine supports for a wheel offer; a Boon
 * takes the first god in catalog order the wheel's peer rule admits.
 */
function firstSupported(
  context: RunImportContext,
  offer: RewardWheelOfferAddress,
  rewardType: string,
): ResolvedRewardOffer | undefined {
  return locallyValidRewardOffers(context.catalog.rewards, rewardType).find((value) =>
    wheelOfferSupported(context, offer, value),
  );
}

/**
 * An unpicked offer's provisional value: the first supported type of the
 * wheel's domain, so that a door or pick answered before the solve is less
 * likely to be refused: types the room's wheels picked last, then those the
 * saved store lost most of across the room first.
 */
function answerProvisionally(
  context: RunImportContext,
  offer: RewardWheelOfferAddress,
  roomIndex: number,
): boolean {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    offer.biomeKey,
    offer.occurrenceId,
  );
  const wheel =
    occurrence?.state.kind === 'shipCombat' ? occurrence.state.wheels[offer.wheelKey] : undefined;
  const room = routeRoomDeclaration(
    context.catalog.rooms.byKey[occurrence?.gameName ?? ''],
    offer.routeKey,
  );
  const binding =
    room === undefined || occurrence === undefined
      ? undefined
      : requireShipCombatWheels(context.catalog, room, occurrence.gameName).find(
          (attachment) => attachment.key === offer.wheelKey,
        )?.reward;
  if (wheel === undefined || binding === undefined) return false;
  const saved = recordedEntryStates(context.record);
  const lost = (rewardType: string) =>
    (saved[roomIndex]?.rewardStores.get(wheel.storeKey)?.[rewardType] ?? 0) -
    (saved[roomIndex + 1]?.rewardStores.get(wheel.storeKey)?.[rewardType] ?? 0);
  const picked = new Set(
    context.record.rooms[roomIndex]?.wheels?.map((entry) => entry.picked.type),
  );
  const types = [
    ...countedRewardTypeDomain(context.catalog, context.assembly(), offer, binding),
  ].sort(
    (left, right) =>
      Number(picked.has(left)) - Number(picked.has(right)) || lost(right) - lost(left),
  );
  for (const rewardType of types) {
    const value = firstSupported(context, offer, rewardType);
    if (
      value !== undefined &&
      context.applyValid({ kind: 'ReplaceRewardWheelOffer', offer, value })
    )
      return true;
  }
  return false;
}

/** An unpicked offer of a wheel whose side the record names or the canonical split assumes. */
interface UnknownOffer {
  readonly address: RewardWheelOfferAddress;
  readonly wheel: RunRecordWheel;
}

/**
 * A ship room's unknown offers in setup order, for the given picks or the
 * record's; `complete` when every wheel's side is known.
 */
function unknownOffers(
  context: RunImportContext,
  roomIndex: number,
  picks: readonly (number | undefined)[] = pickedIndices(context.record.rooms[roomIndex]!),
): { readonly offers: readonly UnknownOffer[]; readonly complete: boolean } | undefined {
  const wheels = context.record.rooms[roomIndex]!.wheels ?? [];
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
  if (occurrence?.state.kind !== 'shipCombat') return undefined;
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const offers = wheels.flatMap((wheel, index): UnknownOffer[] =>
    wheel.offers === 2 && picks[index] !== undefined
      ? [
          {
            address: createRewardWheelOfferAddress(
              biome,
              occurrence.occurrenceId,
              wheelKey(index),
              `offer${3 - picks[index]!}`,
            ),
            wheel,
          },
        ]
      : [],
  );
  return {
    offers,
    complete: wheels.every(
      (wheel, index) => wheel.offers !== undefined && picks[index] !== undefined,
    ),
  };
}

function offerValue(
  context: RunImportContext,
  offer: RewardWheelOfferAddress,
): ResolvedRewardOffer | undefined {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    offer.biomeKey,
    offer.occurrenceId,
  );
  return occurrence?.state.kind === 'shipCombat'
    ? (occurrence.state.wheels[offer.wheelKey]?.offers[offer.offerKey]?.offer ?? undefined)
    : undefined;
}

const sameOffer = (left: ResolvedRewardOffer | undefined, right: ResolvedRewardOffer) =>
  JSON.stringify(left) === JSON.stringify(right);

/**
 * Per position, the values other fits hold instead of `chosen`'s, each once:
 * what the record leaves open beside the authored choice.
 */
export function alternativeValues<Value>(
  chosen: readonly Value[],
  others: readonly (readonly Value[])[],
  same: (left: Value, right: Value) => boolean,
): readonly (readonly Value[])[] {
  return chosen.map((value, index) =>
    others
      .map((other) => other[index]!)
      .filter(
        (other, position, all) =>
          !same(other, value) && all.findIndex((entry) => same(entry, other)) === position,
      ),
  );
}

/**
 * Settles each ship room's unpicked offers once its save-to-save window
 * closes: the next room entered and every draw authored. A recorded
 * conversion waits for the solve, which searches its Artificer replacement
 * with the offers. Returns whether any room's window closed.
 */
export function solveWheelOffers(context: RunImportContext): boolean {
  let closed = false;
  for (const [roomIndex, room] of context.record.rooms.entries()) {
    const used = `wheelSolve:${roomIndex}`;
    if (room.wheels === undefined || context.used.has(used)) continue;
    if (!bracketClosed(context, roomIndex)) continue;
    const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
    const sourceId = context.occurrences.occurrenceOf(roomIndex);
    const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
    const targets = roomPressTargets(context, biome, sourceId);
    if (!bracketDrawsAuthored(context, biomeKey, sourceId, targets)) continue;
    const kinds = deferredConversions(context, roomIndex);
    // A conversion the walk places before the solve is part of the window it reads.
    if (
      recordedConversions(context, roomIndex).length > 0 &&
      !isConverted(context, roomIndex) &&
      kinds.length === 0
    )
      continue;
    context.used.add(used);
    closed = true;
    const replacement = solveShip(context, roomIndex, targets, kinds);
    if (kinds.length > 0) {
      context.used.add(`conversion:${roomIndex}`);
      // A pinned replacement that does not hold leaves nothing behind for the fallback.
      if (
        replacement === undefined ||
        !context.transaction(() =>
          convertWheelPickups(context, roomIndex, true, { kinds, replacement }),
        )
      )
        convertWheelPickups(context, roomIndex, true, { kinds });
    }
  }
  return closed;
}

const isConverted = (context: RunImportContext, roomIndex: number) =>
  context.used.has(`conversion:${roomIndex}`);

/**
 * The conversions a ship room authors with its solve: all of them while its
 * sides are open or the solve searches its Artificer replacement, which a
 * Time Piece the walk could not place may take; none otherwise.
 */
function deferredConversions(
  context: RunImportContext,
  roomIndex: number,
): readonly ConversionKind[] {
  const recorded = recordedConversions(context, roomIndex);
  if (isConverted(context, roomIndex)) return [];
  if (wheelAuthoringWaits(context, roomIndex)) return recorded;
  if (!conversionWaits(context, roomIndex)) return [];
  return recorded.length === 1 || context.used.has(`conversionEarly:${roomIndex}`) ? recorded : [];
}

/** Whether the solve has taken up a ship room's window, or the walk ended with it open. */
export const wheelsSolved = (context: RunImportContext, roomIndex: number) =>
  context.used.has(`wheelSolve:${roomIndex}`) || context.used.has(`wheelOpen:${roomIndex}`);

/**
 * Releases what entered ship rooms still hold for a window that can no longer
 * close, once the walk would end: it is authored on the canonical split, as
 * the provisional sides stand. A ship room before `stopRoom` whose unpicked
 * offers hold provisional values no save judged, its window open or never
 * closing, stops the plan there instead. Returns whether any room was
 * released or stopped.
 */
export function releaseOpenWheelWindows(context: RunImportContext, stopRoom?: number): boolean {
  let released = false;
  const saved = recordedEntryStates(context.record);
  for (const [roomIndex, room] of context.record.rooms.entries()) {
    if (room.wheels === undefined || !context.entered(context.occurrences.occurrenceOf(roomIndex)))
      continue;
    const waits = wheelAuthoringWaits(context, roomIndex) || conversionWaits(context, roomIndex);
    const neverCloses = saved[roomIndex + 1] === undefined && !wheelsSolved(context, roomIndex);
    if (
      (waits || neverCloses) &&
      roomIndex < (stopRoom ?? Infinity) &&
      (unknownOffers(context, roomIndex)?.offers ?? []).some(
        (offer) => offerValue(context, offer.address) !== undefined,
      )
    ) {
      haltUnsolved(context, roomIndex);
      released = true;
    }
    if (waits) {
      context.used.add(`wheelOpen:${roomIndex}`);
      released = true;
    }
  }
  return released;
}

/**
 * Whether what a ship room generates from its wheel picks waits for the solve:
 * a swap cannot carry Artificer, Time Piece or trait-generated pickups, so
 * where the record leaves the sides open and the saves can settle them, these
 * are authored once the split is chosen.
 */
export function wheelAuthoringWaits(context: RunImportContext, roomIndex: number): boolean {
  const room = context.record.rooms[roomIndex];
  return (
    room?.wheels !== undefined &&
    mixedLeftUses(room) !== undefined &&
    !wheelsSolved(context, roomIndex) &&
    recordedEntryStates(context.record)[roomIndex + 1] !== undefined
  );
}

/**
 * Whether a ship room's recorded Artificer conversion waits for the solve: its
 * replacement is one more draw of the window, chosen with the unpicked offers.
 */
function conversionWaits(context: RunImportContext, roomIndex: number): boolean {
  const room = context.record.rooms[roomIndex];
  return (
    room?.wheels !== undefined &&
    recordedConversions(context, roomIndex).includes('artificer') &&
    !isConverted(context, roomIndex) &&
    !wheelsSolved(context, roomIndex) &&
    recordedEntryStates(context.record)[roomIndex + 1] !== undefined
  );
}

/** One way to author a ship room's open draws: the split, the unpicked offers' types, the replacement. */
interface ShipCandidate {
  readonly split: readonly number[] | undefined;
  readonly types: readonly string[];
  /** The Artificer replacement's reward type, one of the window's RunProgress draws. */
  readonly replacement: string | undefined;
  /** Draws left to the room's rerolls. */
  readonly remainder: readonly Replaced[];
}

interface ShipChoice {
  readonly split: readonly number[] | undefined;
  readonly values: readonly ResolvedRewardOffer[];
  readonly replacement: string | undefined;
}

/**
 * Searches a ship room's unpicked offers, with its deferred Artificer
 * replacement, once its window closes. The saved stores give the multiset of
 * draws the plan does not know; each way to give the unpicked offers their
 * types from it, a RunProgress draw to the replacement and the rest to the
 * room's rerolls is authored, and those reproducing the saved stores fit.
 * The first fit the next entry save accepts is authored, and other accepted
 * fits of another exit state are reported; without one the room reports its
 * store mismatch and provisional offers. Returns
 * the replacement to convert with, `assumed` unless the save accepted it alone.
 */
function solveShip(
  context: RunImportContext,
  roomIndex: number,
  targets: readonly PressTarget[],
  deferred: readonly ConversionKind[],
): ConversionReplacement | undefined {
  const room = context.record.rooms[roomIndex]!;
  const unknown = unknownOffers(context, roomIndex);
  if (unknown === undefined) return undefined;
  const { offers } = unknown;
  const provisional = offers.map((offer) => offerValue(context, offer.address));
  // A window the solve cannot read leaves no provisional offer standing.
  if (!unknown.complete || provisional.some((value) => value === undefined)) {
    if (provisional.some((value) => value !== undefined)) haltUnsolved(context, roomIndex);
    return undefined;
  }
  const solved = `wheelSolved:${roomIndex}`;
  const artificer = deferred.includes('artificer');
  if (offers.length === 0 && !artificer) {
    context.used.add(solved);
    return undefined;
  }
  const planned = offers.map((offer, index) => ({
    storeKey: offer.wheel.store,
    rewardType: provisional[index]!.rewardType,
  }));
  const rerolls = Math.max(
    0,
    poolSpends(context, roomIndex) ?? context.record.rooms[roomIndex]!.rerolls ?? 0,
  );
  // The deferred replacement is one more draw the plan does not know yet.
  const draws = bracketDraws(
    context,
    roomIndex,
    offers.length + rerolls + (artificer ? 1 : 0),
    planned,
  );
  // No draws explain the saved stores: the provisional offers cannot stand.
  if (draws === undefined) {
    haltUnsolved(context, roomIndex);
    return undefined;
  }
  context.used.add(solved);
  const stores = new Set([
    ...offers.map((offer) => offer.wheel.store),
    ...(artificer ? [context.catalog.rewards.artificerRedraw.storeKey] : []),
  ]);
  // Mixed sides add the split as a dimension; every wheel then has an unknown offer.
  const left = mixedLeftUses(room);
  const splits: readonly (readonly number[] | undefined)[] =
    left === undefined ? [undefined] : sideSplits(offers.length, left);
  const offersOf = (split: readonly number[] | undefined) =>
    split === undefined ? offers : unknownOffers(context, roomIndex, split)!.offers;
  const biome = createBiomeAddress(
    context.assembly().project.route.routeKey,
    context.occurrences.biomeOfRoom[roomIndex]!,
  );
  const sourceId = context.occurrences.occurrenceOf(roomIndex);
  const search = searchRoom(context, {
    roomIndex,
    candidates: shipCandidates(
      splits,
      assignments(offers, draws.solutions),
      artificer ? context.catalog.rewards.artificerRedraw.storeKey : undefined,
    ),
    author: ({ split, types, replacement, remainder }): ShipChoice | undefined => {
      const values: ResolvedRewardOffer[] = [];
      if (!pickSides(context, offersOf(split), split)) return undefined;
      // A press redraws the offers left unpicked, so the targets follow the split.
      const pressTargets =
        split === undefined ? targets : roomPressTargets(context, biome, sourceId);
      const placed =
        placeOffers(context, offersOf(split), types, (offer, index) => {
          const value = firstSupported(context, offer.address, types[index]!);
          if (value !== undefined) values.push(value);
          return value;
        }) &&
        remainder.every((entry) => prependReplaced(context, pressTargets, entry)) &&
        (deferred.length === 0 ||
          convertWheelPickups(context, roomIndex, true, {
            kinds: deferred,
            replacement:
              replacement === undefined ? undefined : { rewardType: replacement, assumed: false },
          }));
      return placed ? { split, values, replacement } : undefined;
    },
    fits: () => bracketStoresMatch(context, roomIndex, stores),
    fingerprint: () => exitFingerprint(context, roomIndex),
  });
  const at = record(roomIndex);
  if (search.capped)
    context.note({
      area: 'wheel',
      reason: 'assumption',
      address: createOccurrenceAddress(biome, sourceId as OccurrenceId),
      record: at,
    });
  const choice = chooseRoomFit(search.fits);
  if (choice === undefined) {
    for (const storeKey of new Set(offers.map((offer) => offer.wheel.store)))
      context.note({
        area: 'wheel',
        reason: 'mismatch',
        address: wheelOf(offers.find((offer) => offer.wheel.store === storeKey)!.address),
        record: at,
        mismatch: { field: storeKey, ...roomLoss(context, roomIndex, storeKey) },
      });
    for (const entry of sideGuesses(context, roomIndex, offers)) context.note(entry);
    for (const entry of provisionalOffers(context, roomIndex, offers)) context.note(entry);
    haltUnsolved(context, roomIndex);
    return undefined;
  }
  const { split, values, replacement } = choice.chosen.choice;
  const equivalents = choice.equivalents.map((fit) => fit.choice);
  const chosenOffers = offersOf(split);
  const commands = chosenOffers.map((offer, index): ProjectCommand => ({
    kind: 'ReplaceRewardWheelOffer',
    offer: offer.address,
    value: values[index]!,
  }));
  const applied = context.transaction(
    () =>
      pickSides(context, chosenOffers, split) &&
      placeOffers(
        context,
        chosenOffers,
        values.map((value) => value.rewardType),
        (_offer, index) => values[index],
      ),
  );
  if (applied && split !== undefined) {
    const sides = alternativeValues(
      split,
      equivalents.map((other) => other.split!),
      (left: number, right: number) => left === right,
    );
    for (const [index, offer] of chosenOffers.entries())
      if (sides[index]!.length > 0)
        context.note(sideGuess(offer, split[index]!, sides[index]!, at));
  }
  const alternatives = alternativeValues(
    values,
    equivalents.map((other) => other.values),
    sameOffer,
  );
  for (const [index, offer] of chosenOffers.entries()) {
    if (!applied)
      context.note({
        area: 'wheel',
        reason: 'refused',
        address: offer.address,
        applied: commands[index]!,
        record: at,
      });
    else if (alternatives[index]!.length > 0)
      context.note({
        area: 'wheel',
        reason: 'notInRecord',
        address: offer.address,
        applied: commands[index]!,
        alternatives: alternatives[index]!.map((value): ProjectCommand => ({
          kind: 'ReplaceRewardWheelOffer',
          offer: offer.address,
          value,
        })),
        record: at,
      });
  }
  if (replacement === undefined) return undefined;
  // Only the save's acceptance of this replacement alone settles it.
  const settled = equivalents.every((other) => other.replacement === replacement);
  return { rewardType: replacement, assumed: !settled };
}

/**
 * Stops the plan at a ship room whose unpicked offers no draw the next entry
 * save accepts explains: their provisional values cannot be withdrawn.
 */
function haltUnsolved(context: RunImportContext, roomIndex: number): void {
  context.halt({
    area: 'wheel',
    code: 'wheelOffersUnaccepted',
    address: createOccurrenceAddress(
      createBiomeAddress(
        context.assembly().project.route.routeKey,
        context.occurrences.biomeOfRoom[roomIndex]!,
      ),
      context.occurrences.occurrenceOf(roomIndex) as OccurrenceId,
    ),
    record: record(roomIndex),
  });
}

/**
 * The search's candidates in canonical order: by split, by the offers'
 * types, then by the Artificer replacement, each redraw-store draw left over
 * once in declaration order.
 */
function* shipCandidates(
  splits: readonly (readonly number[] | undefined)[],
  types: readonly { readonly types: readonly string[]; readonly remainder: readonly Replaced[] }[],
  /** The Artificer's redraw store, when the room's Artificer replacement is searched. */
  artificerStore: string | undefined,
): Generator<ShipCandidate> {
  for (const split of splits)
    for (const { types: assigned, remainder } of types) {
      if (artificerStore === undefined) {
        yield { split, types: assigned, replacement: undefined, remainder };
        continue;
      }
      const tried = new Set<string>();
      for (const [position, draw] of remainder.entries()) {
        if (draw.storeKey !== artificerStore || tried.has(draw.rewardType)) continue;
        tried.add(draw.rewardType);
        yield {
          split,
          types: assigned,
          replacement: draw.rewardType,
          remainder: remainder.filter((_entry, other) => other !== position),
        };
      }
    }
}

/**
 * Swaps each wheel whose authored pick is not the split's, carrying the
 * picked offer's authorship to the other side; no split leaves the picks.
 */
function pickSides(
  context: RunImportContext,
  offers: readonly UnknownOffer[],
  split: readonly number[] | undefined,
): boolean {
  if (split === undefined) return true;
  return offers.every((offer, index) => {
    const occurrence = authoredOccurrence(
      context.assembly().project,
      offer.address.biomeKey,
      offer.address.occurrenceId,
    );
    const wheel =
      occurrence?.state.kind === 'shipCombat'
        ? occurrence.state.wheels[offer.address.wheelKey]
        : undefined;
    return (
      wheel !== undefined &&
      (wheel.pickedOfferIndex === split[index] ||
        context.apply({ kind: 'SwapRewardWheelOffers', wheel: wheelOf(offer.address) }))
    );
  });
}

/** A wheel's side the record leaves open: the pick authored, and the others that fit. */
function sideGuess(
  offer: UnknownOffer,
  picked: number,
  alternatives: readonly number[],
  at: RunImportReportEntry['record'],
): RunImportReportEntry {
  const wheel = wheelOf(offer.address);
  return {
    area: 'wheel',
    reason: 'notInRecord',
    address: wheel,
    applied: { kind: 'ReplaceRewardWheelPicked', wheel, pickedOfferIndex: picked },
    alternatives: alternatives.map((pickedOfferIndex): ProjectCommand => ({
      kind: 'ReplaceRewardWheelPicked',
      wheel,
      pickedOfferIndex,
    })),
    ...(at === undefined ? {} : { record: at }),
  };
}

/** Each wheel of a mixed-side room the solve did not settle: its canonical side, or the other. */
function sideGuesses(
  context: RunImportContext,
  roomIndex: number,
  offers: readonly UnknownOffer[],
): readonly RunImportReportEntry[] {
  const room = context.record.rooms[roomIndex]!;
  if (mixedLeftUses(room) === undefined) return [];
  const picks = pickedIndices(room);
  return offers.map((offer, index) =>
    sideGuess(offer, picks[index]!, [3 - picks[index]!], record(roomIndex)),
  );
}

/**
 * Gives every unknown offer its type before any takes its value, so that no
 * offer's earlier value leaves another's draw unavailable, then each its value
 * in setup order. The probes and the chosen fit go through the same steps.
 */
function placeOffers(
  context: RunImportContext,
  offers: readonly UnknownOffer[],
  types: readonly string[],
  valueOf: (offer: UnknownOffer, index: number) => ResolvedRewardOffer | undefined,
): boolean {
  const replace = (offer: UnknownOffer, value: ResolvedRewardOffer) =>
    sameOffer(offerValue(context, offer.address), value) ||
    context.apply({ kind: 'ReplaceRewardWheelOffer', offer: offer.address, value });
  return (
    offers.every((offer, index) => {
      if (offerValue(context, offer.address)?.rewardType === types[index]) return true;
      const value = locallyValidRewardOffers(context.catalog.rewards, types[index]!)[0];
      return value !== undefined && replace(offer, value);
    }) &&
    offers.every((offer, index) => {
      const value = valueOf(offer, index);
      return value !== undefined && replace(offer, value);
    })
  );
}

const wheelOf = (offer: RewardWheelOfferAddress) =>
  createRewardWheelAddress(
    createBiomeAddress(offer.routeKey, offer.biomeKey),
    offer.occurrenceId,
    offer.wheelKey,
  );

/**
 * Each distinct way to give the unknown offers, in setup order, a type of
 * their own store from one multiset of draws, the rest of it left to the
 * room's rerolls.
 */
function assignments(
  offers: readonly UnknownOffer[],
  solutions: readonly (readonly Replaced[])[],
): readonly { readonly types: readonly string[]; readonly remainder: readonly Replaced[] }[] {
  const found: { types: readonly string[]; remainder: readonly Replaced[] }[] = [];
  const seen = new Set<string>();
  for (const draws of solutions) {
    const pick = (index: number, types: readonly string[], rest: readonly Replaced[]) => {
      if (index === offers.length) {
        const key = JSON.stringify([types, rest]);
        if (!seen.has(key)) {
          seen.add(key);
          found.push({ types, remainder: rest });
        }
        return;
      }
      const tried = new Set<string>();
      for (const [position, draw] of rest.entries()) {
        if (draw.storeKey !== offers[index]!.wheel.store || tried.has(draw.rewardType)) continue;
        tried.add(draw.rewardType);
        pick(
          index + 1,
          [...types, draw.rewardType],
          rest.filter((_entry, other) => other !== position),
        );
      }
    };
    pick(0, [], draws);
  }
  return found;
}

/** What the saved store and the plan's lost across a room, by the names they differ on. */
function roomLoss(
  context: RunImportContext,
  roomIndex: number,
  storeKey: string,
): { readonly expected: string; readonly actual: string } {
  const saved = recordedEntryStates(context.record);
  const routeKey = context.assembly().project.route.routeKey;
  const planned = (index: number) => {
    const snapshot = entrySnapshot(context.assembly(), context.occurrences, index);
    return snapshot === undefined
      ? {}
      : (storeCounts(context.catalog, routeKey, snapshot).get(storeKey)?.counts ?? {});
  };
  const loss = (before: Counts, after: Counts) =>
    Object.fromEntries(
      [...new Set([...Object.keys(before), ...Object.keys(after)])].map((name) => [
        name,
        (before[name] ?? 0) - (after[name] ?? 0),
      ]),
    ) as Counts;
  const expected = loss(
    saved[roomIndex]?.rewardStores.get(storeKey) ?? {},
    saved[roomIndex + 1]?.rewardStores.get(storeKey) ?? {},
  );
  const actual = loss(planned(roomIndex), planned(roomIndex + 1));
  const names = [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .filter((name) => (expected[name] ?? 0) !== (actual[name] ?? 0))
    .sort();
  const list = (counts: Counts) => names.map((name) => `${name} ${counts[name] ?? 0}`).join(', ');
  return { expected: list(expected), actual: list(actual) };
}

/** Each unknown offer holding its provisional value, as a guess the record does not answer. */
function provisionalOffers(
  context: RunImportContext,
  roomIndex: number,
  offers: readonly UnknownOffer[],
): readonly RunImportReportEntry[] {
  return offers.flatMap(({ address }): RunImportReportEntry[] => {
    const value = offerValue(context, address);
    return value === undefined
      ? []
      : [
          {
            area: 'wheel',
            reason: 'notInRecord',
            address,
            applied: { kind: 'ReplaceRewardWheelOffer', offer: address, value },
            record: record(roomIndex),
          },
        ];
  });
}

/**
 * Unpicked offers of ship rooms the solve never settled, such as the last
 * room, one whose walk stopped before the next, or a record without entry
 * saves: the plan holds their provisional values.
 */
export function unsolvedWheels(context: RunImportContext): readonly RunImportReportEntry[] {
  return context.record.rooms.flatMap((room, roomIndex) =>
    room.wheels === undefined || context.used.has(`wheelSolved:${roomIndex}`)
      ? []
      : [
          ...sideGuesses(context, roomIndex, unknownOffers(context, roomIndex)?.offers ?? []),
          ...provisionalOffers(context, roomIndex, unknownOffers(context, roomIndex)?.offers ?? []),
        ],
  );
}

/**
 * Artificer and Time Piece act on a wheel pickup the room's uses do not show:
 * Artificer on a Meta pickup it replaced, Time Piece on one it turned to Gold.
 */
export function importWheelConversions(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      if (occurrence.state.kind !== 'shipCombat') continue;
      const visit = shipVisit(context, occurrence.occurrenceId);
      if (visit === undefined) continue;
      const roomIndex = visit.roomIndex;
      const used = `conversion:${roomIndex}`;
      if (recordedConversions(context, roomIndex).length === 0 || context.used.has(used)) continue;
      if (wheelAuthoringWaits(context, roomIndex)) continue;
      // An Artificer the solve searches waits for it; the room's other conversions do not.
      const waits = conversionWaits(context, roomIndex);
      const kinds = recordedConversions(context, roomIndex).filter(
        (kind) => !waits || kind !== 'artificer',
      );
      const early = `conversionEarly:${roomIndex}`;
      if (kinds.length === 0 || context.used.has(early)) continue;
      // Once the window closes the room's pickups are as reached as they will be.
      const closed = bracketClosed(context, roomIndex);
      if (!closed && !context.pending(occurrence.occurrenceId)) continue;
      if (convertWheelPickups(context, roomIndex, closed, { kinds }))
        context.used.add(waits ? early : used);
    }
}

/** A room's recorded conversions one by one: each Artificer, then each Time Piece. */
function conversionSequence(room: RunRecordRoom): readonly ConversionKind[] {
  return [
    ...Array<ConversionKind>(room.conversions?.artificer ?? 0).fill('artificer'),
    ...Array<ConversionKind>(room.conversions?.timePiece ?? 0).fill('timePiece'),
  ];
}

/**
 * Applies a ship room's recorded conversions to its live pickups: each wheel's
 * picked reward and each Artificer replacement, in the order they spawn. Each
 * pickup the room's uses explain was collected; each recorded conversion, by
 * count, takes the next pickup they leave unexplained, through the engine's
 * transform or goldify verb at the pickup's own moment: where its row stands,
 * else where the engine places it. An Artificer replacement spawns as a live
 * pickup a later Time Piece takes. A pickup already holding its conversion is
 * not converted again. Waits, returning false, until every wheel pickup has
 * spawned; once the window has closed what is missing is refused. Artificer
 * takes `replacement` when a search pinned one; one that does not place, or
 * that the room has no use of and no Time Piece turns to Gold, returns false.
 */
export function convertWheelPickups(
  context: RunImportContext,
  roomIndex: number,
  closed: boolean,
  {
    kinds = recordedConversions(context, roomIndex),
    replacement,
  }: {
    readonly kinds?: readonly ConversionKind[];
    readonly replacement?: ConversionReplacement | undefined;
  } = {},
): boolean {
  const room = context.record.rooms[roomIndex]!;
  const project = context.assembly().project;
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const occurrence = authoredOccurrence(project, biomeKey, occurrenceId);
  if (occurrence?.state.kind !== 'shipCombat') return false;
  const roomAddress = createOccurrenceAddress(
    createBiomeAddress(project.route.routeKey, biomeKey),
    occurrenceId as OccurrenceId,
  );
  const refused = () =>
    context.note({
      area: 'conversion',
      reason: 'refused',
      address: roomAddress,
      record: record(roomIndex),
    });
  const wheelCount = room.wheels?.length ?? 0;
  // Conversions wait for every wheel's pickup to spawn.
  const initial = conversionPickups(context, roomAddress, room)?.pickups;
  if (
    initial === undefined ||
    initial.filter(
      (pickup) => pickup.item.source.kind === 'rewardWheel' && pickup.offer !== undefined,
    ).length < wheelCount
  ) {
    if (replacement !== undefined) return false;
    if (closed) kinds.forEach(() => refused());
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
  for (const kind of conversionSequence(room)) {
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
      if (kinds.includes(kind) && !(kind === 'timePiece' && artificerWaits)) refused();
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
        record: record(roomIndex),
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

/** One live wheel or Artificer-replacement pickup of a ship room. */
interface ConversionPickup {
  readonly item: LivePickup;
  /** The one role collecting it takes; absent where it has several, which no conversion takes. */
  readonly acquisition?: AcquisitionRoleAddress;
  /** Its reward, once chosen. */
  readonly offer?: ResolvedRewardOffer;
  readonly disposition: ConversionKind | 'normal';
  /** The room's uses explain it: one use of its record name, taken in spawn order. */
  readonly collected: boolean;
  /** Its verbs at its own moment: where its row stands, else its canonical placement. */
  readonly verbs: readonly LiveVerb[];
}

/**
 * A ship room's wheel pickups and Artificer replacements as its live room
 * spawns them, in spawn order, each with whether the room's uses explain it,
 * and whether the walk stops in the room at a required item left unplaced.
 * Undefined while the walk has not reached the room.
 */
function conversionPickups(
  context: RunImportContext,
  roomAddress: OccurrenceAddress,
  room: RunRecordRoom,
): { readonly pickups: readonly ConversionPickup[]; readonly blocked?: 'placement' } | undefined {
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
        source.kind !== 'rewardWheel' &&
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
    const left = name === undefined ? 0 : (uses.get(name) ?? 0);
    if (left > 0) uses.set(name!, left - 1);
    // Its own moment: where its row stands, else the placement the engine marks canonical.
    // No witnessed ship pickup lacks both, and one that did would take no conversion.
    const moment =
      at.find(({ verbs }) => verbs.some((verb) => verb.standing === true)) ??
      at.find(({ verbs }) => verbs.some((verb) => verb.canonical === true));
    return {
      item,
      ...(acquisition === undefined ? {} : { acquisition }),
      ...(offer === undefined ? {} : { offer }),
      disposition:
        (acquisition === undefined
          ? undefined
          : source?.reward.dispositionByAcquisitionRole[acquisition.acquisitionRole]?.kind) ??
        'normal',
      collected: left > 0,
      verbs: moment?.verbs ?? [],
    };
  });
  return live.blocked?.kind === 'placement' ? { pickups, blocked: 'placement' } : { pickups };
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
