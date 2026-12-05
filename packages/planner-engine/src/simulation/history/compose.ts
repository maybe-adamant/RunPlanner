import { hermesShrineWithoutObject } from '../../authored-project/room-layout';
import type { Catalog } from '../../catalog-schema';
import { pressFightOf } from '../../authored-project/room-actions/event-graph';
import type { ResolvedRoutePosition } from '../../authored-project/route-context';
import { createBiomeAddress, semanticAddressKey } from '../../authored-project/addresses';
import type {
  CanonicalAdditionalContinuation,
  CanonicalAuthoredRoom,
  CanonicalBatch,
  CanonicalBiome,
  CanonicalFixedRoomLink,
  CanonicalHubDecision,
  CanonicalHubRoom,
  CanonicalHubTarget,
  CanonicalHubVisit,
  CanonicalLocalVisitRoom,
  CanonicalRoomRestore,
  CanonicalTarget,
  MaterializedBiomePrefix,
} from '../materialization';
import { selectedBatchContinuation, selectedBatchContinuationRoom } from '../materialization';
import type { RoomHistoryOrigin, RoomLifecycleEvent } from '../lifecycle';
import {
  appendRoomLifecycle as appendCanonicalRoomLifecycle,
  appendStandaloneRoomCreated,
  appendFixedRoomLinks,
  biomeExitDestination,
  composeBiomeHistoryEnvelope,
  composeBiomeHistoryEnvelopeWithEncounterValidation,
  composeBiomeHistoryPrefix as composePrefixHistoryEnvelope,
  composeBiomeHistoryPrefixWithEncounterValidation as composeValidatedPrefixHistoryEnvelope,
  type HistorySegmentWriter,
  type EncounterValidatedBiomeHistory,
  type EncounterValidatedBiomeHistoryPrefix,
  type FigLeafLifecycleState,
  type CompositionResume,
} from './composition';
import { BIOME_ENTRY_ENCOUNTER_DEPTH } from '../encounters/biome-encounter-depth';
import { settlePhantomPlaceholder } from '../generation/phantom-exit';
import type { CanonicalLifecycleRoom } from './lifecycleInput';
import type {
  BiomeHistoryPrefix,
  CanonicalBiomeHistory,
  HistoryStateView,
  RoomCreatedHistoryEvent,
  RoomDepartureDestination,
} from './model';

export class BiomeHistoryCompositionContractError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'BiomeHistoryCompositionContractError';
  }
}

function fail(detail: string): never {
  throw new BiomeHistoryCompositionContractError(detail);
}

function requireParent(
  current: CanonicalLifecycleRoom,
  expected: RoomHistoryOrigin,
  owner: string,
): void {
  if (semanticAddressKey(current.origin) !== semanticAddressKey(expected)) {
    fail(`${owner} is detached from the selected decision spine`);
  }
}

function selectedTarget(batch: CanonicalBatch): CanonicalTarget {
  const target = batch.targets.find((candidate) => candidate.picked);
  if (target === undefined) fail(`${semanticAddressKey(batch.origin)} has no selected target`);
  return target;
}

function appendBatchState(
  writer: HistorySegmentWriter,
  batch: Pick<CanonicalBatch, 'batchState' | 'origin'>,
): void {
  if (batch.batchState.kind === 'fields') {
    writer.append({
      kind: 'fieldsBatchOutcomeRecorded',
      origin: batch.origin,
      cageOutcome: batch.batchState.cageOutcome,
      batchCapacity: batch.batchState.batchCapacity,
      cageTargetCount: batch.batchState.cageTargetCount,
      doorCageRewardCount: batch.batchState.doorCageRewardCount,
    });
  }
  if (batch.batchState.kind === 'clockwork') {
    writer.append({
      kind: 'clockworkBatchStateRecorded',
      origin: batch.origin,
      goalsRemaining: batch.batchState.goalsRemaining,
      nonGoalRewardsAcquired: batch.batchState.nonGoalRewardsAcquired,
      maxNonGoalRewards: batch.batchState.maxNonGoalRewards,
    });
  }
}

function appendGeneratedTargets(
  writer: HistorySegmentWriter,
  parentOrigin: RoomHistoryOrigin,
  targets: readonly CanonicalTarget[],
  generation: { readonly startIndex?: number; readonly count?: number } = {},
): void {
  const startIndex = generation.startIndex ?? 0;
  const generationCount = generation.count ?? targets.length;
  targets.forEach((target, index) => {
    const event: Omit<
      Extract<RoomCreatedHistoryEvent, { readonly source: 'generatedTarget' }>,
      'sequence'
    > = {
      kind: 'roomCreated',
      origin: target.room.origin,
      gameName: target.room.gameName,
      encounterEnvelopeKey: target.room.encounterEnvelopeKey,
      source: 'generatedTarget',
      picked: target.picked,
      parentOrigin,
      targetOrigin: target.origin,
      generationIndex: startIndex + index + 1,
      generationCount,
    };
    writer.append(event);
    writer.append({
      kind: 'targetGenerationCompleted',
      origin: target.origin,
      roomOrigin: target.room.origin,
      parentOrigin,
      generationIndex: startIndex + index + 1,
      generationCount,
    });
  });
}

function appendAdditionalContinuations(
  writer: HistorySegmentWriter,
  parent: CanonicalAuthoredRoom,
  continuations: readonly CanonicalAdditionalContinuation[],
): void {
  for (const continuation of continuations) {
    writer.append({
      kind: 'roomCreated',
      origin: continuation.room.origin,
      gameName: continuation.room.gameName,
      encounterEnvelopeKey: continuation.room.encounterEnvelopeKey,
      source: 'additionalExit',
      picked: continuation.picked,
      parentOrigin: parent.origin,
      additionalOrigin: continuation.origin,
    });
  }
}

function appendHubCreated(
  writer: HistorySegmentWriter,
  parent: CanonicalAuthoredRoom,
  hub: CanonicalHubDecision,
): void {
  writer.append({
    kind: 'roomCreated',
    origin: hub.room.origin,
    gameName: hub.room.gameName,
    encounterEnvelopeKey: hub.room.encounterEnvelopeKey,
    source: 'hubDecision',
    picked: true,
    parentOrigin: parent.origin,
    targetOrigin: hub.origin,
    generationIndex: 1,
    generationCount: 1,
  });
  writer.append({
    kind: 'targetGenerationCompleted',
    origin: hub.origin,
    roomOrigin: hub.room.origin,
    parentOrigin: parent.origin,
    generationIndex: 1,
    generationCount: 1,
  });
}

function appendHubTargets(
  writer: HistorySegmentWriter,
  hub: CanonicalHubRoom,
  targets: readonly CanonicalHubTarget[],
  generation: { readonly startIndex?: number; readonly count?: number } = {},
): void {
  const startIndex = generation.startIndex ?? 0;
  const generationCount = generation.count ?? targets.length;
  targets.forEach((target, index) => {
    const event: Omit<
      Extract<RoomCreatedHistoryEvent, { readonly source: 'hubTarget' }>,
      'sequence'
    > = {
      kind: 'roomCreated',
      origin: target.room.origin,
      gameName: target.room.gameName,
      encounterEnvelopeKey: target.room.encounterEnvelopeKey,
      source: 'hubTarget',
      parentOrigin: hub.origin,
      targetOrigin: target.origin,
      generationIndex: startIndex + index + 1,
      generationCount,
    };
    writer.append(event);
    writer.append({
      kind: 'targetGenerationCompleted',
      origin: target.origin,
      roomOrigin: target.room.origin,
      parentOrigin: hub.origin,
      generationIndex: startIndex + index + 1,
      generationCount,
    });
  });
}

function appendLocalTargets(
  writer: HistorySegmentWriter,
  parent: CanonicalAuthoredRoom,
  rooms: readonly CanonicalLocalVisitRoom[],
): void {
  const generated = [...rooms]
    .filter((room) => room.localVisit.generation === 'generated')
    .sort((left, right) => left.localVisit.availabilityRank - right.localVisit.availabilityRank);
  if (generated.length === 0) {
    writer.append({ kind: 'emptyOutgoingGenerationCompleted', origin: parent.origin });
    return;
  }
  generated.forEach((room, index) => {
    const event: Omit<
      Extract<RoomCreatedHistoryEvent, { readonly source: 'localVisit' }>,
      'sequence'
    > = {
      kind: 'roomCreated',
      origin: room.origin,
      gameName: room.gameName,
      encounterEnvelopeKey: room.encounterEnvelopeKey,
      source: 'localVisit',
      parentOrigin: parent.origin,
      targetOrigin: room.localVisit.origin,
      generationIndex: index + 1,
      generationCount: generated.length,
    };
    writer.append(event);
    writer.append({
      kind: 'targetGenerationCompleted',
      origin: room.localVisit.origin,
      roomOrigin: room.origin,
      parentOrigin: parent.origin,
      generationIndex: index + 1,
      generationCount: generated.length,
    });
  });
}

function appendRestore(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  restore: CanonicalRoomRestore,
  room: CanonicalLifecycleRoom,
  restoreKind: 'hub' | 'parent',
): void {
  if (semanticAddressKey(restore.room.origin) !== semanticAddressKey(room.origin)) {
    fail(`${restoreKind} restore has the wrong canonical room`);
  }
  writer.append({
    kind: 'roomRestored',
    origin: room.origin,
    after: restore.after,
    restoreKind,
    surfaceShopPresent:
      room.kind === 'authored' &&
      room.hermesShrine !== undefined &&
      !hermesShrineWithoutObject(catalog, room, room.origin.routeKey),
    roomShopPresent: room.kind === 'authored' && room.stygianWell !== undefined,
  });
}

function appendDeparture(
  writer: HistorySegmentWriter,
  room: CanonicalLifecycleRoom,
  restored: boolean,
  destination: RoomDepartureDestination,
): void {
  writer.append({
    kind: 'roomDeparted',
    origin: room.origin,
    destination,
    ...(restored ? { leavesRestoredRoom: true as const } : {}),
  });
}

/**
 * A first doors unlock fills the room's hidden return door before any side
 * door: the pinned placeholder room, else the first eligible one.
 */
function appendPhantomExit(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  room: CanonicalLifecycleRoom,
): void {
  if (room.kind !== 'authored' || room.phantomExit === undefined) return;
  const declaration = catalog.rooms.byKey[room.gameName];
  if (declaration === undefined) fail(`unknown canonical room ${room.gameName}`);
  const pinned = room.phantomExit.placeholderRoomGameName;
  const placeholder = settlePhantomPlaceholder(catalog, declaration, pinned, writer.current());
  if (placeholder === undefined) fail(`${room.gameName} has no eligible phantom placeholder`);
  writer.append({
    kind: 'phantomExitCreated',
    origin: room.origin,
    owner: room.phantomExit.origin,
    placeholderRoomGameName: placeholder,
    pinned: pinned !== null,
  });
}

/**
 * The main room's first exit leads to its first side room or the Hub; every
 * later door use leaves the restored main room.
 */
function appendVisit(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  visit: CanonicalHubVisit,
  hub: CanonicalHubRoom,
): void {
  // The main room's first exit leads to its first side room, or back to the Hub.
  appendCanonicalRoomLifecycle(writer, catalog, visit.target.room, fail, {
    outgoing(outgoingWriter) {
      appendPhantomExit(outgoingWriter, catalog, visit.target.room);
      appendLocalTargets(outgoingWriter, visit.target.room, visit.localSlots);
    },
    departureDestination: visit.enteredLocalRooms.length > 0 ? 'newRoom' : 'restore',
  });
  for (const [index, local] of visit.enteredLocalRooms.entries()) {
    if (!local.entered || local.localVisit.generation !== 'generated') {
      fail(`Hub visit ${visit.visitIndex} enters an unavailable side room`);
    }
    if (index > 0) appendDeparture(writer, visit.target.room, true, 'newRoom');
    appendCanonicalRoomLifecycle(writer, catalog, local, fail, {
      // A side room's only door, its hidden return door, is created as its doors open.
      afterEvent(eventWriter, event) {
        if (event.kind === 'doorsOpened') appendPhantomExit(eventWriter, catalog, local);
      },
      departureDestination: 'restore',
    });
    const restore = visit.parentRestores[index];
    if (restore === undefined) fail(`Hub visit ${visit.visitIndex} has no parent restore`);
    appendRestore(writer, catalog, restore, visit.target.room, 'parent');
  }
  if (visit.enteredLocalRooms.length > 0)
    appendDeparture(writer, visit.target.room, true, 'restore');
  appendRestore(writer, catalog, visit.hubRestore, hub, 'hub');
}

/**
 * A Hub owns both its declaration-ordered board and its eventual Handoff
 * batch. The board is generated when the Hub reaches its outgoing checkpoint;
 * the Handoff target is appended after the chosen visits, but remains in that
 * same physical generation sequence. This preserves the persistent Hub as
 * the stable parent without inventing a second outgoing lifecycle. The
 * fountain use happens in the Hub itself: after entry or a completed visit's
 * return, and always before the next room entry or the Handoff generation.
 * Each Hub departure follows that interval's fountain use and, for the
 * Handoff, its generation.
 */
function appendHubDecision(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  preHub: CanonicalAuthoredRoom,
  decision: CanonicalHubDecision,
  handoff?: CanonicalBatch,
): CanonicalLifecycleRoom {
  requireParent(preHub, decision.source.origin, 'Hub decision');
  appendCanonicalRoomLifecycle(writer, catalog, preHub, fail, {
    outgoing(outgoingWriter) {
      appendHubCreated(outgoingWriter, preHub, decision);
    },
  });
  // The Hub realizes its whole board and its declared completed exit on its first
  // entry, whether or not the plan authors or reaches that exit.
  const progression = catalog.biomeLayouts.byKey[decision.room.origin.biomeKey]?.progression;
  if (progression?.kind !== 'hub') fail(`${decision.room.gameName} has no Hub declaration`);
  const generationCount = decision.board.targets.length + 1;
  if (handoff !== undefined && handoff.targets.length !== 1)
    fail(`${progression.completedExit.exitKey} hands off to ${handoff.targets.length} targets`);
  appendCanonicalRoomLifecycle(writer, catalog, decision.room, fail, {
    outgoing(outgoingWriter) {
      appendHubTargets(outgoingWriter, decision.room, decision.board.targets, {
        count: generationCount,
      });
    },
    deferDeparture: true,
  });
  // Each Hub stay presses its rerolls and the fountain in authored order.
  const appendHubStay = (visitCount: number): void => {
    const appendRerolls = (afterFountain: boolean): void => {
      for (const reroll of decision.rerolls)
        if (reroll.precedingVisitCount === visitCount && reroll.afterFountain === afterFountain)
          writer.append({
            kind: 'hubRewardRerolled',
            origin: decision.room.origin,
            owner: reroll.origin,
          });
    };
    appendRerolls(false);
    if (decision.fountain?.precedingVisitCount === visitCount)
      writer.append({
        kind: 'fountainUsed',
        origin: decision.room.origin,
        owner: decision.fountain.origin,
      });
    appendRerolls(true);
  };
  appendHubStay(0);
  // Every visit ends by restoring the Hub; the first departure follows its commit.
  for (const [index, visit] of decision.visits.entries()) {
    appendDeparture(writer, decision.room, index > 0, 'newRoom');
    appendVisit(writer, catalog, visit, decision.room);
    appendHubStay(visit.visitIndex);
  }
  if (handoff === undefined) return decision.room;
  appendBatchState(writer, handoff);
  appendGeneratedTargets(writer, decision.room.origin, handoff.targets, {
    startIndex: decision.board.targets.length,
    count: generationCount,
  });
  appendDeparture(writer, decision.room, decision.visits.length > 0, 'newRoom');
  return selectedTarget(handoff).room;
}

interface ClockworkAwareLifecycleOptions {
  readonly outgoing?: (writer: HistorySegmentWriter) => void;
  readonly planEnd?: boolean;
  readonly stopAfterOutgoing?: boolean;
  readonly continueThroughAcquisitionPoint?: string;
  readonly continueThroughPostOutgoingActions?: boolean;
  readonly beforeEvent?: (writer: HistorySegmentWriter, event: RoomLifecycleEvent) => void;
  readonly afterEvent?: (writer: HistorySegmentWriter, event: RoomLifecycleEvent) => void;
}

function postOutgoingAcquisitionPoint(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
): string | undefined {
  const profile = catalog.roomLifecycleProfiles.byKey[room.lifecycleProfileKey];
  if (profile === undefined)
    fail(`${room.gameName} has unknown lifecycle profile ${room.lifecycleProfileKey}`);
  return profile.generatesOutgoing ? profile.exitAcquisitionPoint : undefined;
}

function postOutgoingAcquisitionOption(catalog: Catalog, room: CanonicalAuthoredRoom) {
  const point = postOutgoingAcquisitionPoint(catalog, room);
  return point === undefined
    ? { continueThroughPostOutgoingActions: true }
    : { continueThroughAcquisitionPoint: point };
}

/**
 * A Clockwork door's derived reward settles in the entered room before its
 * outgoing generation: a forced Goal on entry, a counted reward as it spawns.
 * Complete decisions and progressive frontiers must replay that same
 * lifecycle even when the outgoing batch has no targets yet.
 */
function appendClockworkAwareRoomLifecycle(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  options: ClockworkAwareLifecycleOptions = {},
): void {
  const goal = room.forcedRewardType === 'ClockworkGoal';
  const counted = room.countsTowardClockworkGoal === true;
  let emitted = false;
  const emitClockworkReward = (eventWriter: HistorySegmentWriter): void => {
    if (emitted) fail(`${room.gameName} has multiple Clockwork reward points`);
    eventWriter.append(
      goal
        ? { kind: 'clockworkGoalAcquired', origin: room.origin }
        : { kind: 'clockworkNonGoalRewardSpawned', origin: room.origin },
    );
    emitted = true;
  };
  appendCanonicalRoomLifecycle(writer, catalog, room, fail, {
    ...(options.outgoing === undefined ? {} : { outgoing: options.outgoing }),
    ...(options.planEnd === true ? { planEnd: true } : {}),
    ...(options.stopAfterOutgoing === undefined
      ? {}
      : { stopAfterOutgoing: options.stopAfterOutgoing }),
    ...(options.continueThroughAcquisitionPoint === undefined
      ? {}
      : { continueThroughAcquisitionPoint: options.continueThroughAcquisitionPoint }),
    ...(options.continueThroughPostOutgoingActions === undefined
      ? {}
      : { continueThroughPostOutgoingActions: options.continueThroughPostOutgoingActions }),
    beforeEvent(beforeWriter, event) {
      options.beforeEvent?.(beforeWriter, event);
      if (
        counted &&
        room.incomingReward?.offer.rewardType === 'Devotion' &&
        event.kind === 'producerRoleAdvanced' &&
        event.lifecyclePoint === 'beforeCombat'
      ) {
        emitClockworkReward(beforeWriter);
      }
    },
    afterEvent(afterWriter, event) {
      if (
        (goal && event.kind === 'roomEntered') ||
        (counted &&
          room.incomingReward?.offer.rewardType !== 'Devotion' &&
          event.kind === 'encounterCompleted' &&
          pressFightOf(room.roomActionRoster.eventGraph, event.phaseKey) === undefined)
      ) {
        emitClockworkReward(afterWriter);
      }
      options.afterEvent?.(afterWriter, event);
    },
  });
  if ((goal || counted) && !emitted) {
    fail(`${room.gameName} has no Clockwork reward point`);
  }
}

function appendRoomWithBatch(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  batch: CanonicalBatch,
): void {
  appendClockworkAwareRoomLifecycle(writer, catalog, room, {
    afterEvent(afterWriter, event) {
      if (event.kind === 'roomEntered') {
        appendAdditionalContinuations(afterWriter, room, batch.additional);
      }
    },
    outgoing(outgoingWriter) {
      appendBatchState(outgoingWriter, batch);
      appendGeneratedTargets(outgoingWriter, room.origin, batch.targets);
    },
  });
}

function appendEnteredPreboss(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
): void {
  appendClockworkAwareRoomLifecycle(writer, catalog, room);
}

function initialCounters(
  catalog: Catalog,
  snapshot: Pick<CanonicalBiome, 'routeKey' | 'biomeKey' | 'biomeState'>,
  seed: HistoryStateView | undefined,
  routePosition: ResolvedRoutePosition,
) {
  const layout = catalog.biomeLayouts.byKey[snapshot.biomeKey];
  if (layout === undefined) fail(`catalog lost ${snapshot.biomeKey} layout`);
  // StartNewRun creates a non-Dream route's first room before any biome record is set.
  const runStart = routePosition.routeKey !== 'Dream' && routePosition.isFirst;
  const progression = layout.progression;
  return Object.freeze({
    biomeDepthCache: runStart ? 0 : 1,
    ...(runStart ? {} : { biomeEncounterDepth: BIOME_ENTRY_ENCOUNTER_DEPTH }),
    routeEncounterDepth: seed?.ledgers.counters.routeEncounterDepth ?? 1,
    roomHistoryOrdinal: seed?.ledgers.counters.roomHistoryOrdinal ?? 0,
    ...(progression.kind === 'generated' && progression.batchPolicy.kind === 'fields'
      ? { fieldsMaxDoorsRolled: 0 }
      : {}),
    ...(progression.kind === 'generated' && progression.batchPolicy.kind === 'clockwork'
      ? {
          clockworkGoalsRemaining: progression.batchPolicy.initialGoalCount,
          clockworkNonGoalRewardsAcquired: 0,
          clockworkMaxNonGoalRewards: snapshot.biomeState.maxNonGoalRewards as number,
        }
      : {}),
    ...(progression.kind === 'hub'
      ? { numSubRoomsSpawned: 0, soulPylonsSpawned: 0, soulPylonsCompleted: 0 }
      : {}),
  });
}

/** The Preboss selected by the decisions before `decisionIndex`, a Hub's Handoff included. */
function selectedPreboss(
  catalog: Catalog,
  snapshot: CanonicalBiome,
  decisionIndex: number,
): CanonicalAuthoredRoom | undefined {
  let preboss: CanonicalAuthoredRoom | undefined;
  for (const decision of snapshot.decisions.slice(0, decisionIndex)) {
    if (decision.kind !== 'batch') continue;
    const selected = selectedBatchContinuation(decision);
    if (
      selected?.kind === 'normal' &&
      catalog.rooms.byKey[selected.target.room.gameName]?.kind === 'Preboss'
    )
      preboss = selected.target.room;
  }
  return preboss;
}

/** Every room a materialized biome composes, by its semantic key. */
function lifecycleRoomsByKey(
  snapshot: Pick<CanonicalBiome, 'decisions'> & {
    readonly entryRoom?: CanonicalAuthoredRoom;
    readonly fixedRoomLinks?: readonly CanonicalFixedRoomLink[];
  },
): ReadonlyMap<string, CanonicalLifecycleRoom> {
  const rooms: CanonicalLifecycleRoom[] = [
    ...(snapshot.entryRoom === undefined ? [] : [snapshot.entryRoom]),
    ...(snapshot.fixedRoomLinks ?? []).map((link) => link.target),
  ];
  for (const decision of snapshot.decisions) {
    if (decision.kind === 'hub') {
      rooms.push(decision.room, ...decision.board.targets.map((target) => target.room));
      continue;
    }
    rooms.push(
      ...decision.targets.map((target) => target.room),
      ...decision.additional.map((continuation) => continuation.room),
    );
  }
  return new Map(rooms.map((room) => [semanticAddressKey(room.origin), room]));
}

function requireResumedRoom(
  rooms: ReadonlyMap<string, CanonicalLifecycleRoom>,
  key: string,
): CanonicalLifecycleRoom {
  const room = rooms.get(key);
  if (room === undefined) fail(`a resumed composition lost its room ${key}`);
  return room;
}

function appendCompletedDecision(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  decision: CanonicalBiome['decisions'][number],
  current: CanonicalLifecycleRoom,
): CanonicalLifecycleRoom {
  if (decision.kind === 'hub') {
    if (current.kind !== 'authored') fail('Hub decision must follow an authored PreHub room');
    return appendHubDecision(writer, catalog, current, decision);
  }
  // The Handoff is composed with its Hub decision, which also appends the Hub departure.
  if (decision.parent.origin.kind === 'hubRoom') fail('Hub Handoff detached from its Hub decision');
  requireParent(current, decision.parent.origin, 'normal-door batch');
  if (current.kind !== 'authored') fail('normal-door batch source must be authored');
  appendRoomWithBatch(writer, catalog, current, decision);
  return selectedBatchContinuationRoom(decision);
}

function composeBiomeHistoryResult(
  catalog: Catalog,
  snapshot: CanonicalBiome,
  routePosition: ResolvedRoutePosition,
  seed?: HistoryStateView,
  validateEncounterResolution = false,
  figLeafState?: FigLeafLifecycleState,
  pendingSpellDrop = false,
  allSpellInvested = false,
  effectiveShadowRank = 0,
  resume?: CompositionResume,
): EncounterValidatedBiomeHistory {
  let completionPredecessor: CanonicalAuthoredRoom | undefined;
  const options = {
    ...(resume === undefined ? {} : { resume }),
    catalog,
    routeKey: snapshot.routeKey,
    routePosition,
    biomeKey: snapshot.biomeKey,
    initialCounters: initialCounters(catalog, snapshot, seed, routePosition),
    ...(seed === undefined ? {} : { seed }),
    ...(figLeafState === undefined ? {} : { figLeafState }),
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank,
    fixedRoomLinks: snapshot.fixedRoomLinks,
    transitionEffects:
      catalog.biomeLayouts.byKey[snapshot.biomeKey]?.completion.transitionEffects ?? [],
    composeEntry(writer: HistorySegmentWriter): CanonicalAuthoredRoom {
      if (writer.resumedAt === undefined)
        appendStandaloneRoomCreated(writer, snapshot.entryRoom, 'biomeEntry');
      return snapshot.entryRoom;
    },
    composeBody(writer: HistorySegmentWriter, entry: CanonicalAuthoredRoom): CanonicalAuthoredRoom {
      const resumed = writer.resumedAt;
      const rooms = resumed === undefined ? undefined : lifecycleRoomsByKey(snapshot);
      let current: CanonicalLifecycleRoom =
        resumed === undefined ? entry : requireResumedRoom(rooms!, resumed.roomKey);
      // The Preboss the decisions before the resumed one selected, as the loop would have.
      if (resumed !== undefined)
        completionPredecessor = selectedPreboss(catalog, snapshot, resumed.decisionIndex);
      for (
        let decisionIndex = resumed?.decisionIndex ?? 0;
        decisionIndex < snapshot.decisions.length;
        decisionIndex += 1
      ) {
        writer.markRoomStart(decisionIndex, current);
        const decision = snapshot.decisions[decisionIndex]!;
        if (decision.kind === 'hub') {
          if (current.kind !== 'authored') fail('Hub decision must follow an authored PreHub room');
          const candidateHandoff = snapshot.decisions[decisionIndex + 1];
          const handoff =
            candidateHandoff?.kind === 'batch' && candidateHandoff.parent.origin.kind === 'hubRoom'
              ? candidateHandoff
              : undefined;
          current = appendHubDecision(writer, catalog, current, decision, handoff);
          if (handoff !== undefined) {
            decisionIndex += 1;
            if (
              current.kind === 'authored' &&
              catalog.rooms.byKey[current.gameName]?.kind === 'Preboss'
            ) {
              completionPredecessor = current;
            }
          }
          continue;
        }
        // The Handoff is composed with its Hub decision, which also appends the Hub departure.
        if (decision.parent.origin.kind === 'hubRoom')
          fail('Hub Handoff detached from its Hub decision');
        requireParent(current, decision.parent.origin, 'normal-door batch');
        if (current.kind !== 'authored') fail('normal-door batch source must be authored');
        appendRoomWithBatch(writer, catalog, current, decision);
        const selected = selectedBatchContinuation(decision);
        if (selected === undefined) {
          fail(`${semanticAddressKey(decision.origin)} has no selected continuation`);
        }
        current = selected.kind === 'normal' ? selected.target.room : selected.continuation.room;
        if (
          selected.kind === 'normal' &&
          catalog.rooms.byKey[selected.target.room.gameName]?.kind === 'Preboss'
        ) {
          completionPredecessor = selected.target.room;
        }
      }
      writer.markRoomStart(snapshot.decisions.length, current);
      if (completionPredecessor === undefined)
        fail(`${snapshot.biomeKey} never selected a Preboss`);
      return completionPredecessor;
    },
    composeCompletionPredecessor(
      writer: HistorySegmentWriter,
      predecessor: CanonicalAuthoredRoom,
    ): CanonicalAuthoredRoom {
      appendEnteredPreboss(writer, catalog, predecessor);
      return predecessor;
    },
    fail,
  };
  return validateEncounterResolution
    ? composeBiomeHistoryEnvelopeWithEncounterValidation(options)
    : Object.freeze({
        kind: 'complete' as const,
        history: composeBiomeHistoryEnvelope(options),
        reachedActions: [],
        roomStarts: [],
      });
}

export function composeBiomeHistory(
  catalog: Catalog,
  snapshot: CanonicalBiome,
  routePosition: ResolvedRoutePosition,
  seed?: HistoryStateView,
): CanonicalBiomeHistory {
  const result = composeBiomeHistoryResult(catalog, snapshot, routePosition, seed);
  if (result.kind !== 'complete') {
    throw new Error('ordinary biome composition unexpectedly encountered encounter validation');
  }
  return result.history;
}

export function composeBiomeHistoryWithEncounterValidation(
  catalog: Catalog,
  snapshot: CanonicalBiome,
  routePosition: ResolvedRoutePosition,
  seed?: HistoryStateView,
  figLeafState?: FigLeafLifecycleState,
  pendingSpellDrop = false,
  allSpellInvested = false,
  effectiveShadowRank = 0,
  resume?: CompositionResume,
): EncounterValidatedBiomeHistory {
  return composeBiomeHistoryResult(
    catalog,
    snapshot,
    routePosition,
    seed,
    true,
    figLeafState,
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank,
    resume,
  );
}

function composeBiomeHistoryPrefixResult(
  catalog: Catalog,
  snapshot: MaterializedBiomePrefix,
  routePosition: ResolvedRoutePosition,
  seed?: HistoryStateView,
  validateEncounterResolution = false,
  figLeafState?: FigLeafLifecycleState,
  pendingSpellDrop = false,
  allSpellInvested = false,
  effectiveShadowRank = 0,
  resume?: CompositionResume,
): EncounterValidatedBiomeHistoryPrefix | null {
  const entry = snapshot.entryRoom;
  if (entry === undefined) return null;
  const options = {
    ...(resume === undefined ? {} : { resume }),
    routeKey: snapshot.routeKey,
    routePosition,
    biomeKey: snapshot.biomeKey,
    initialCounters: initialCounters(catalog, snapshot, seed, routePosition),
    ...(seed === undefined ? {} : { seed }),
    ...(figLeafState === undefined ? {} : { figLeafState }),
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank,
    compose(writer: HistorySegmentWriter): void {
      const resumed = writer.resumedAt;
      if (resumed === undefined) appendStandaloneRoomCreated(writer, entry, 'biomeEntry');
      let current: CanonicalLifecycleRoom =
        resumed === undefined
          ? entry
          : requireResumedRoom(lifecycleRoomsByKey(snapshot), resumed.roomKey);
      for (
        let decisionIndex = resumed?.decisionIndex ?? 0;
        decisionIndex < snapshot.decisions.length;
        decisionIndex += 1
      ) {
        writer.markRoomStart(decisionIndex, current);
        const decision = snapshot.decisions[decisionIndex]!;
        if (decision.kind === 'hub') {
          if (current.kind !== 'authored') fail('Hub decision must follow an authored PreHub room');
          const candidateHandoff = snapshot.decisions[decisionIndex + 1];
          const handoff =
            candidateHandoff?.kind === 'batch' && candidateHandoff.parent.origin.kind === 'hubRoom'
              ? candidateHandoff
              : undefined;
          current = appendHubDecision(writer, catalog, current, decision, handoff);
          if (handoff !== undefined) decisionIndex += 1;
          continue;
        }
        current = appendCompletedDecision(writer, catalog, decision, current);
      }
      writer.markRoomStart(snapshot.decisions.length, current);
      const frontier = snapshot.frontier;
      if (frontier?.kind === 'exitDecision' && snapshot.fixedRoomLinks !== undefined) {
        // A plan end inside the completion chain: the chain runs to its end
        // room, which settles its Timeline and generates no doors.
        if (current.kind !== 'authored') {
          fail('fixed completion links do not follow an authored Preboss room');
        }
        const links = snapshot.fixedRoomLinks;
        const end = links.at(-1)!.target;
        if (semanticAddressKey(frontier.parent.origin) !== semanticAddressKey(end.origin)) {
          fail('a completion-chain frontier does not end its chain');
        }
        appendEnteredPreboss(writer, catalog, current);
        appendFixedRoomLinks(
          writer,
          catalog,
          createBiomeAddress(snapshot.routeKey, snapshot.biomeKey),
          current,
          links.slice(0, -1),
          'newRoom',
          fail,
        );
        appendStandaloneRoomCreated(writer, end, 'layoutCompletion');
        appendClockworkAwareRoomLifecycle(
          writer,
          catalog,
          end,
          frontier.planEnd === true
            ? { planEnd: true }
            : { stopAfterOutgoing: true, ...postOutgoingAcquisitionOption(catalog, end) },
        );
        return;
      }
      if (frontier === undefined && snapshot.fixedRoomLinks !== undefined) {
        if (current.kind !== 'authored') {
          fail('fixed completion links do not follow an authored Preboss room');
        }
        appendEnteredPreboss(writer, catalog, current);
        appendFixedRoomLinks(
          writer,
          catalog,
          createBiomeAddress(snapshot.routeKey, snapshot.biomeKey),
          current,
          snapshot.fixedRoomLinks,
          biomeExitDestination(routePosition),
          fail,
        );
        return;
      }
      if (frontier?.kind === 'exitDecision') {
        if (current.kind === 'hub') {
          if (frontier.targets.length > 0) {
            fail('completed-Hub frontier targets must be materialized with the Hub handoff');
          }
          // appendHubDecision has already replayed the completed board and all
          // visits. With no authored Handoff batch, the next decision is an
          // available Hub-owned source frontier, not another room lifecycle.
          return;
        }
        if (current.kind !== 'authored') {
          fail('ordinary decision frontier does not follow an authored room');
        }
        if (frontier.targets.length === 0) {
          if (frontier.hubContinuation !== undefined) {
            // The materializer has already established one of N's two closed
            // bounded-Hub empty envelopes. It is not an ordinary missing
            // decision: complete this source lifecycle through commit/exit so
            // its declaration-owned depth checkpoint is available to the
            // entry or terminal candidate. The empty projection preserves the
            // normal outgoing-generation closure without inventing a target.
            appendClockworkAwareRoomLifecycle(writer, catalog, current, {
              afterEvent(afterWriter, event) {
                if (event.kind === 'roomEntered') {
                  appendAdditionalContinuations(afterWriter, current, frontier.additional);
                }
              },
              outgoing(outgoingWriter) {
                outgoingWriter.append({
                  kind: 'emptyOutgoingGenerationCompleted',
                  origin: current.origin,
                });
              },
            });
          } else if (frontier.planEnd === true) {
            appendClockworkAwareRoomLifecycle(writer, catalog, current, {
              afterEvent(afterWriter, event) {
                if (event.kind === 'roomEntered') {
                  appendAdditionalContinuations(afterWriter, current, frontier.additional);
                }
              },
              planEnd: true,
            });
          } else {
            appendClockworkAwareRoomLifecycle(writer, catalog, current, {
              afterEvent(afterWriter, event) {
                if (event.kind === 'roomEntered') {
                  appendAdditionalContinuations(afterWriter, current, frontier.additional);
                }
              },
              stopAfterOutgoing: true,
              ...postOutgoingAcquisitionOption(catalog, current),
            });
          }
        } else {
          appendClockworkAwareRoomLifecycle(writer, catalog, current, {
            afterEvent(afterWriter, event) {
              if (event.kind === 'roomEntered') {
                appendAdditionalContinuations(afterWriter, current, frontier.additional);
              }
            },
            outgoing(outgoingWriter) {
              if (frontier.batchState !== undefined) {
                appendBatchState(outgoingWriter, {
                  origin: frontier.origin,
                  batchState: frontier.batchState,
                });
              }
              appendGeneratedTargets(outgoingWriter, current.origin, frontier.targets);
            },
            // The end room's doors open, then it settles through its exit.
            ...(frontier.planEnd === true
              ? { planEnd: true }
              : { stopAfterOutgoing: true, ...postOutgoingAcquisitionOption(catalog, current) }),
          });
        }
      } else if (snapshot.frontier?.kind === 'hubBoard') {
        const retainedHub = snapshot.decisions.some((decision) => decision.kind === 'hub');
        if (!retainedHub) {
          if (current.kind !== 'authored')
            fail('Hub board frontier does not follow the PreHub room');
          appendCanonicalRoomLifecycle(writer, catalog, current, fail, { stopAfterOutgoing: true });
        } else if (current.kind !== 'hub') {
          fail('retained Hub board did not restore the Hub lifecycle');
        }
      } else if (snapshot.frontier?.kind === 'hubVisit' && 'phase' in snapshot.frontier) {
        fail('a Hub visit cut publishes the selected history and is never composed');
      } else if (snapshot.frontier?.kind === 'hubFountain' && current.kind !== 'hub') {
        fail('Hub fountain frontier does not follow the persistent Hub');
      }
    },
  };
  return validateEncounterResolution
    ? composeValidatedPrefixHistoryEnvelope(options)
    : Object.freeze({
        history: composePrefixHistoryEnvelope(options),
        reachedActions: [],
        roomStarts: [],
      });
}

export function composeBiomeHistoryPrefix(
  catalog: Catalog,
  snapshot: MaterializedBiomePrefix,
  routePosition: ResolvedRoutePosition,
  seed?: HistoryStateView,
): BiomeHistoryPrefix | null {
  return composeBiomeHistoryPrefixResult(catalog, snapshot, routePosition, seed)?.history ?? null;
}

export function composeBiomeHistoryPrefixWithEncounterValidation(
  catalog: Catalog,
  snapshot: MaterializedBiomePrefix,
  routePosition: ResolvedRoutePosition,
  seed?: HistoryStateView,
  figLeafState?: FigLeafLifecycleState,
  pendingSpellDrop = false,
  allSpellInvested = false,
  effectiveShadowRank = 0,
  resume?: CompositionResume,
): EncounterValidatedBiomeHistoryPrefix | null {
  return composeBiomeHistoryPrefixResult(
    catalog,
    snapshot,
    routePosition,
    seed,
    true,
    figLeafState,
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank,
    resume,
  );
}
