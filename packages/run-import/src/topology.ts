import {
  createAdditionalExitAddress,
  createBiomeAddress,
  createExitDecisionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createTargetAddress,
  declaredPhysicalExits,
  semanticAddressKey,
  takeoverPrebossGameNames,
  type OccurrenceId,
  type ProjectCommand,
  type SemanticAddress,
  type TargetAddress,
  applyProjectCommand,
  exitDecisionForSource,
} from '@run-planner/engine/authored-project';
import { nativeExitDoorOrder } from '@run-planner/engine/catalog-schema';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import type { RunRecordDoor } from './run-record/model';
import type { RunImportContext } from './import';
import type { RunImportReportEntry } from './report';
import { roomRewardUseCount } from './vocabulary';

type Origin<K extends SemanticAddress['kind']> = Extract<SemanticAddress, { readonly kind: K }>;

const chaosRoom = (context: RunImportContext, gameName: string) =>
  context.catalog.rooms.byKey[gameName]?.roomSetKey === 'Chaos';

/** The Zagreus contract's room: a Midshop's additional door, never an ordinary exit. */
const contractRoom = (context: RunImportContext, gameName: string) => {
  const mode = context.catalog.rooms.byKey[gameName]?.mode;
  return mode?.kind === 'authored' && mode.templateKey === 'ContractBoss';
};

/** Answers route-start, door and exit questions from the record's rooms and doors. */
export function answerTopology(context: RunImportContext, reason: SemanticFinding): boolean {
  const origin = reason.origin;
  switch (reason.code) {
    case 'biomeTopologyMissing':
      return origin.kind === 'biome' && createStart(context, origin);
    case 'biomeFieldMissing':
      return origin.kind === 'biomeField' && biomeField(context, origin);
    case 'targetMissing':
      return origin.kind === 'target' && createTarget(context, origin);
    case 'pickedTargetMissing':
      return origin.kind === 'exitSelection' && selectExit(context, origin);
    case 'batchRewardStoreMissing':
    case 'baseRewardStoreUnavailable':
      return origin.kind === 'batchRewardStore' && batchRewardStore(context, origin);
    case 'anomalyOutcomeMissing':
      return origin.kind === 'anomalyClearedPhase' && anomalyOutcome(context, origin);
    default:
      return false;
  }
}

/** Tartarus's cap of non-goal reward doors, rolled on entering it. */
function biomeField(context: RunImportContext, field: Origin<'biomeField'>): boolean {
  const value =
    field.fieldKey === 'maxNonGoalRewards'
      ? context.runFacts.route.maxClockworkNonGoalRewards
      : undefined;
  if (value === undefined) return false;
  if (context.apply({ kind: 'ReplaceBiomeField', field, value })) return true;
  context.refuse();
  return false;
}

function createStart(context: RunImportContext, biome: Origin<'biome'>): boolean {
  const roomIndex = context.occurrences.biomeOfRoom.indexOf(biome.biomeKey);
  if (roomIndex < 0) return false;
  return context.apply({
    kind: 'CreateStart',
    biome,
    occurrenceId: context.occurrences.occurrenceOf(roomIndex),
    gameName: context.roomOf(roomIndex).room.name,
  });
}

/** The record visit whose doors an occurrence source offered: its first visit that recorded doors. */
function sourceVisit(context: RunImportContext, occurrenceId: string): number | undefined {
  const visits = context.visitRooms(occurrenceId);
  return (visits.find((visit) => visit.room.doors.length > 0) ?? visits[0])?.index;
}

/** The source visit's ordinary doors, before any order is applied. */
const unorderedDoors = (context: RunImportContext, roomIndex: number) =>
  context
    .roomOf(roomIndex)
    .room.doors.filter(
      (door) => !chaosRoom(context, door.room) && !contractRoom(context, door.room),
    );

/**
 * Every door the visit offered in the game's processing order, when the
 * catalog declares the room's door-setup order.
 */
function nativeDoorOrder(
  context: RunImportContext,
  roomIndex: number,
): readonly number[] | undefined {
  const { room } = context.roomOf(roomIndex);
  return nativeExitDoorOrder(
    context.catalog,
    room.name,
    room.doors.map((door) =>
      chaosRoom(context, door.room)
        ? { doorId: door.door, additionalExitKey: 'chaos' }
        : contractRoom(context, door.room)
          ? { doorId: door.door, additionalExitKey: 'zagreusContract' }
          : { doorId: door.door },
    ),
  );
}

/**
 * The source visit's ordinary doors in native order. Same-name doors keep
 * the offered-exit table's order, which no save keeps: a room without a
 * declared door-setup order takes ascending door id.
 */
function ordinaryDoors(context: RunImportContext, roomIndex: number): readonly RunRecordDoor[] {
  const order = nativeDoorOrder(context, roomIndex);
  const rank = (door: RunRecordDoor) =>
    order === undefined ? door.door : order.indexOf(door.door);
  return [...unorderedDoors(context, roomIndex)].sort((left, right) => rank(left) - rank(right));
}

/** The occurrence a door creates: the entered room for the taken door, else its own offered room. */
function doorOccurrence(
  context: RunImportContext,
  roomIndex: number,
  doors: readonly RunRecordDoor[],
  door: RunRecordDoor,
): OccurrenceId {
  const { exit } = context.roomOf(roomIndex);
  const tied = tiedTwins(context, roomIndex, doors);
  const taken =
    tied.find((candidate) => context.used.has(twinPin(roomIndex, candidate))) ?? tied[0];
  return taken === door && exit !== undefined
    ? context.occurrences.occurrenceOf(roomIndex + 1)
    : context.occurrences.offeredOccurrence(roomIndex, door.door);
}

const twinPin = (roomIndex: number, door: RunRecordDoor) => `twinTaken:${roomIndex}:${door.door}`;

/** The source visit's door the entered room was taken through, once known. */
export function takenDoor(context: RunImportContext, roomIndex: number): RunRecordDoor | undefined {
  const { room, exit } = context.roomOf(roomIndex);
  const named = room.doors.filter((door) => door.room === exit?.name);
  if (named.length <= 1) return named[0];
  const tied = tiedTwins(context, roomIndex, ordinaryDoors(context, roomIndex));
  return tied.length === 1
    ? tied[0]
    : tied.find((candidate) => context.used.has(twinPin(roomIndex, candidate)));
}

/**
 * The doors to the entered room the taken one may be, in native order. Twin
 * doors can lead to one room: the taken one offered the entered room's
 * reward type, then its god; doors alike in both, or none alike, stay tied.
 */
function tiedTwins(
  context: RunImportContext,
  roomIndex: number,
  doors: readonly RunRecordDoor[],
): readonly RunRecordDoor[] {
  const { room, exit } = context.roomOf(roomIndex);
  const sameRoom = doors.filter((candidate) => candidate.room === room.exit);
  if (sameRoom.length <= 1) return sameRoom;
  const sameType = sameRoom.filter((candidate) => candidate.reward?.type === exit?.reward?.type);
  const sameGod = sameType.filter(
    (candidate) => candidate.reward?.lootName === exit?.reward?.lootName,
  );
  return sameGod.length > 0 ? sameGod : sameType.length > 0 ? sameType : sameRoom;
}

/** Whether tied twins leave one state whichever is taken: no reward, no cages. */
const alikeTwins = (
  context: RunImportContext,
  sourceIndex: number,
  tied: readonly RunRecordDoor[],
): boolean =>
  tied.every((door) => door.reward === undefined && door.cageRewards === undefined) &&
  (context.roomOf(sourceIndex).exit?.fields?.cages.length ?? 0) === 0;

/**
 * The taken door among tied twins, once known. Twins that leave one state
 * whichever is taken take the first in native order; otherwise the room
 * search takes each (`undecidedTwins`) and the source's next entry save,
 * which draws both doors' rewards in door order, judges them. False while
 * none is taken.
 */
function chooseTakenTwin(
  context: RunImportContext,
  sourceIndex: number,
  doors: readonly RunRecordDoor[],
): boolean {
  const tied = tiedTwins(context, sourceIndex, doors);
  if (tied.length < 2 || tied.some((door) => context.used.has(twinPin(sourceIndex, door))))
    return true;
  if (!alikeTwins(context, sourceIndex, tied)) return false;
  context.used.add(twinPin(sourceIndex, tied[0]!));
  return true;
}

/**
 * The tied twins a target's source may have been left through, each with the
 * record fact that pins it, while none is taken and the source's next entry
 * save can tell them apart; undefined otherwise.
 */
export function undecidedTwins(
  context: RunImportContext,
  target: TargetAddress,
): readonly { readonly key: string; readonly door: number }[] | undefined {
  if (target.source.kind !== 'occurrence') return undefined;
  const sourceIndex = sourceVisit(context, target.source.occurrenceId);
  if (sourceIndex === undefined) return undefined;
  const tied = tiedTwins(context, sourceIndex, ordinaryDoors(context, sourceIndex));
  if (
    tied.length < 2 ||
    tied.some((door) => context.used.has(twinPin(sourceIndex, door))) ||
    alikeTwins(context, sourceIndex, tied) ||
    context.roomOf(sourceIndex).exit?.entryState === undefined
  )
    return undefined;
  return tied.map((door) => ({ key: twinPin(sourceIndex, door), door: door.door }));
}

/** The note for a source whose taken twin the room search could not tell apart from another. */
export function twinsEntry(
  context: RunImportContext,
  target: TargetAddress,
  door: number,
): RunImportReportEntry | undefined {
  if (target.source.kind !== 'occurrence') return undefined;
  const sourceIndex = sourceVisit(context, target.source.occurrenceId);
  if (sourceIndex === undefined) return undefined;
  return {
    area: 'doors',
    reason: 'notInRecord',
    address: createExitDecisionAddress(
      createBiomeAddress(target.routeKey, target.biomeKey),
      target.source,
    ),
    record: { roomIndex: sourceIndex, visit: 0, door },
  };
}

const topologyOccurrence = (context: RunImportContext, biomeKey: string, occurrenceId: string) =>
  context
    .assembly()
    .project.route.biomes.find((biome) => biome.biomeKey === biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);

function ensureChaos(context: RunImportContext, biomeKey: string, sourceIndex: number): void {
  const door = context
    .roomOf(sourceIndex)
    .room.doors.find((candidate) => chaosRoom(context, candidate.room));
  if (door === undefined) return;
  const project = context.assembly().project;
  const source = context.occurrences.occurrenceOf(sourceIndex);
  const occurrence = project.route.biomes
    .find((biome) => biome.biomeKey === biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === source);
  if (occurrence === undefined) return;
  const biome = createBiomeAddress(project.route.routeKey, biomeKey);
  const existing = occurrence.additionalExits.find((exit) => exit.key === 'chaos');
  if (existing !== undefined) {
    // An Ixion gate opens on its own; its map is still the record's.
    const gate = topologyOccurrence(context, biomeKey, existing.occurrenceId);
    const map: ProjectCommand = {
      kind: 'ReplaceChaosMap',
      occurrence: createOccurrenceAddress(biome, existing.occurrenceId),
      gameName: door.room,
    };
    if (gate !== undefined && gate.gameName !== door.room && !context.apply(map))
      context.note({
        area: 'chaosGate',
        reason: 'refused',
        address: map.occurrence,
        record: { roomIndex: sourceIndex, visit: 0, door: door.door },
      });
    return;
  }
  const chaosId =
    context.roomOf(sourceIndex).room.exit === door.room
      ? context.occurrences.occurrenceOf(sourceIndex + 1)
      : context.occurrences.offeredOccurrence(sourceIndex, door.door);
  const additional = createAdditionalExitAddress(biome, source, 'chaos');
  if (!context.apply({ kind: 'AddChaos', additional, occurrenceId: chaosId })) {
    context.note({
      area: 'chaosGate',
      reason: 'refused',
      address: additional,
      record: { roomIndex: sourceIndex, visit: 0 },
    });
    return;
  }
  const map: ProjectCommand = {
    kind: 'ReplaceChaosMap',
    occurrence: createOccurrenceAddress(biome, chaosId),
    gameName: door.room,
  };
  if (!context.apply(map))
    context.note({
      area: 'chaosGate',
      reason: 'refused',
      address: map.occurrence,
      record: { roomIndex: sourceIndex, visit: 0, door: door.door },
    });
}

/** Adds the source's Zagreus contract door when the record offered one. */
function ensureZagreusContract(context: RunImportContext, biomeKey: string, sourceIndex: number) {
  const door = context
    .roomOf(sourceIndex)
    .room.doors.find((candidate) => contractRoom(context, candidate.room));
  if (door === undefined) return;
  const source = context.occurrences.occurrenceOf(sourceIndex);
  const occurrence = topologyOccurrence(context, biomeKey, source);
  if (occurrence === undefined) return;
  if (occurrence.additionalExits.some((exit) => exit.kind === 'zagreusContract')) return;
  const project = context.assembly().project;
  const additional = createAdditionalExitAddress(
    createBiomeAddress(project.route.routeKey, biomeKey),
    source,
    'zagreusContract',
  );
  const occurrenceId =
    context.roomOf(sourceIndex).room.exit === door.room
      ? context.occurrences.occurrenceOf(sourceIndex + 1)
      : context.occurrences.offeredOccurrence(sourceIndex, door.door);
  if (!context.apply({ kind: 'AddZagreusContract', additional, occurrenceId }))
    context.note({
      area: 'doors',
      reason: 'refused',
      address: additional,
      record: { roomIndex: sourceIndex, visit: 0, door: door.door },
    });
}

/**
 * A batch's ascending door order is an assumption, reported once when its first
 * door lands; a native order is exact.
 */
function noteDoorOrder(
  context: RunImportContext,
  decision: ReturnType<typeof createExitDecisionAddress>,
  sourceIndex: number,
  doorCount: number,
): void {
  const used = `doorOrder:${semanticAddressKey(decision)}`;
  if (doorCount < 2 || context.used.has(used)) return;
  if (nativeDoorOrder(context, sourceIndex) !== undefined) return;
  context.used.add(used);
  context.note({
    area: 'doors',
    reason: 'assumption',
    address: decision,
    record: { roomIndex: sourceIndex, visit: 0 },
  });
}

/** Authors a room at the target's exit, returning the command applied. */
function placeRoom(
  context: RunImportContext,
  target: TargetAddress,
  decision: ReturnType<typeof createExitDecisionAddress>,
  occurrenceId: OccurrenceId,
  gameName: string,
): ProjectCommand | undefined {
  const created: ProjectCommand = { kind: 'CreateTarget', target, occurrenceId, gameName };
  const initialized: ProjectCommand = {
    kind: 'InitializeExitDecision',
    decision,
    edit: { kind: 'target', target, occurrenceId, gameName },
  };
  return context.apply(created) ? created : context.apply(initialized) ? initialized : undefined;
}

/** Authors the door's room at the target's exit, returning the command applied. */
function placeDoor(
  context: RunImportContext,
  target: TargetAddress,
  decision: ReturnType<typeof createExitDecisionAddress>,
  sourceIndex: number,
  doors: readonly RunRecordDoor[],
  door: RunRecordDoor,
): ProjectCommand | undefined {
  const occurrenceId = doorOccurrence(context, sourceIndex, doors, door);
  if (anomalyRoom(context, door.room))
    return placeAnomaly(context, target, decision, sourceIndex, occurrenceId, door);
  return placeRoom(context, target, decision, occurrenceId, door.room);
}

const anomalyRoom = (context: RunImportContext, gameName: string) =>
  context.catalog.rooms.byKey[gameName]?.roomSetKey === 'Anomaly';

/** The G rooms an Anomaly may displace at a target, when the target's biome declares the detour. */
function replaceableRooms(context: RunImportContext, target: TargetAddress): readonly string[] {
  const progression = context.catalog.biomeLayouts.byKey[target.biomeKey]?.progression;
  return progression?.kind === 'generated'
    ? (progression.anomalyReplacement?.replaceableTargetRoomGameNames ?? [])
    : [];
}

/**
 * An Anomaly door is a G target the game swapped for the Anomaly map, so it is
 * authored as the first G room the engine admits there and switched to the
 * recorded map. Its challenge is answered in the entered map's own turn; a
 * map only offered is never fought, so it stays unanswered.
 */
function placeAnomaly(
  context: RunImportContext,
  target: TargetAddress,
  decision: ReturnType<typeof createExitDecisionAddress>,
  sourceIndex: number,
  occurrenceId: OccurrenceId,
  door: RunRecordDoor,
): ProjectCommand | undefined {
  // Silent: the displaced room is never created, and every replaceable room shares one incoming reward.
  for (const gameName of replaceableRooms(context, target)) {
    if (roomRefusedAt(context, target, gameName)) continue;
    const applied = placeRoom(context, target, decision, occurrenceId, gameName);
    if (applied === undefined) continue;
    switchAnomaly(context, target, sourceIndex, occurrenceId, door);
    return applied;
  }
  return undefined;
}

function switchAnomaly(
  context: RunImportContext,
  target: TargetAddress,
  sourceIndex: number,
  occurrenceId: OccurrenceId,
  door: RunRecordDoor,
): void {
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(target.routeKey, target.biomeKey),
    occurrenceId,
  );
  const switched = context.transaction(() => {
    if (!context.apply({ kind: 'SwitchTargetToAnomaly', target })) return false;
    context.apply({ kind: 'ReplaceAnomalyMap', occurrence, gameName: door.room });
    return (
      topologyOccurrence(context, target.biomeKey, occurrenceId)?.gameName === door.room &&
      anomalyPossibleAt(context, target)
    );
  });
  if (!switched)
    context.note({
      area: 'doors',
      reason: 'refused',
      address: target,
      record: { roomIndex: sourceIndex, visit: 0, door: door.door },
    });
}

/**
 * Whether the engine judges the Anomaly possible at its door. Its finding is owned by the
 * Anomaly room, which the walk has not entered, so the door is judged by this instead.
 */
function anomalyPossibleAt(context: RunImportContext, target: TargetAddress): boolean {
  const key = semanticAddressKey(target);
  for (const biome of context.assembly().evaluation.route.biomes)
    if (biome.biomeKey === target.biomeKey && 'roomGeneration' in biome)
      for (const batch of biome.roomGeneration.ordinary.ordinaryBatches)
        for (const candidate of batch.targets)
          if (semanticAddressKey(candidate.origin) === key)
            return candidate.anomaly?.selectedPossible !== false;
  return true;
}

/**
 * An entered Anomaly's challenge, asked in its own turn: it succeeded when its
 * reward was picked up and failed otherwise. A record that does not say what
 * its reward was leaves it unanswered.
 */
function anomalyOutcome(context: RunImportContext, phase: Origin<'anomalyClearedPhase'>): boolean {
  const occurrenceId = phase.encounter.owner.occurrenceId;
  if (occurrenceId === undefined || !context.inTurn(occurrenceId)) return false;
  const rewardUses = roomRewardUseCount(context.catalog, context.turnRoom().room);
  if (rewardUses === undefined) return false;
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(phase.routeKey, phase.biomeKey),
    occurrenceId as OccurrenceId,
  );
  if (
    context.transaction(() =>
      context.apply({ kind: 'ReplaceAnomalySuccess', occurrence, success: rewardUses > 0 }),
    )
  )
    return true;
  context.refuse();
  return false;
}

const roomRefusedAt = (context: RunImportContext, target: TargetAddress, gameName: string) => {
  const evaluation = context.candidates().evaluate({ kind: 'roomTarget', target, gameName });
  return evaluation.kind === 'roomTarget' && evaluation.result.findings.length > 0;
};

const refusedAt = (context: RunImportContext, target: TargetAddress, door: RunRecordDoor) =>
  anomalyRoom(context, door.room)
    ? replaceableRooms(context, target).every((gameName) =>
        roomRefusedAt(context, target, gameName),
      )
    : roomRefusedAt(context, target, door.room);

/**
 * The pairings of the unplaced doors with the open exits that the engine
 * accepts, each exit in turn, in door order; two are enough to tell a
 * determined pairing from a choice.
 */
function acceptedPairings(
  context: RunImportContext,
  decision: ReturnType<typeof createExitDecisionAddress>,
  sourceIndex: number,
  exitKeys: readonly string[],
  doors: readonly RunRecordDoor[],
  unplaced: readonly RunRecordDoor[],
): readonly (readonly RunRecordDoor[])[] {
  const accepted: (readonly RunRecordDoor[])[] = [];
  const pair = (paired: readonly RunRecordDoor[]): void => {
    if (paired.length === exitKeys.length) {
      accepted.push(paired);
      return;
    }
    const target = createTargetAddress(
      createBiomeAddress(decision.routeKey, decision.biomeKey),
      decision.source,
      exitKeys[paired.length]!,
    );
    for (const door of unplaced) {
      if (accepted.length >= 2) return;
      if (paired.includes(door) || refusedAt(context, target, door)) continue;
      // A lone open exit's door is placed for real by the caller, which checks it there.
      if (exitKeys.length === 1) {
        accepted.push([door]);
        continue;
      }
      context.probe(() => {
        if (placeDoor(context, target, decision, sourceIndex, doors, door) !== undefined)
          pair([...paired, door]);
      });
    }
  };
  pair([]);
  return accepted;
}

/**
 * Places the record's other doors of the batch that offers `occurrenceId`
 * before one door's reward is judged: a later door's room may force the
 * store every door of the batch draws from. Doors the engine refuses stay
 * open for the walk to ask.
 */
export function placeBatchDoors(context: RunImportContext, occurrenceId: string): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes) {
    const topology = biome.topology;
    if (topology === undefined || topology === null) continue;
    const decision = topology.decisions.find(
      (entry) =>
        entry.kind === 'exit' &&
        entry.normal.kind === 'batch' &&
        entry.normal.targets.some((target) => target.occurrenceId === occurrenceId),
    );
    if (decision?.kind !== 'exit' || decision.normal.kind !== 'batch') continue;
    const layout = context.catalog.biomeLayouts.byKey[biome.biomeKey];
    if (layout === undefined) return;
    const placed = new Set(decision.normal.targets.map((target) => target.exitKey));
    for (const exit of declaredPhysicalExits(context.catalog, layout, topology, decision.source) ??
      [])
      if (exit.kind === 'normal' && !placed.has(exit.exitKey))
        context.transaction(() =>
          createTarget(context, {
            kind: 'target',
            routeKey: project.route.routeKey,
            biomeKey: biome.biomeKey,
            source: decision.source,
            exitKey: exit.exitKey,
          }),
        );
    return;
  }
}

function createTarget(context: RunImportContext, target: TargetAddress): boolean {
  if (target.source.kind !== 'occurrence') return false;
  const sourceIndex = sourceVisit(context, target.source.occurrenceId);
  if (sourceIndex === undefined) return false;
  const project = context.assembly().project;
  const layout = context.catalog.biomeLayouts.byKey[target.biomeKey];
  const topology = project.route.biomes.find(
    (biome) => biome.biomeKey === target.biomeKey,
  )?.topology;
  if (layout === undefined || topology === undefined || topology === null) return false;
  ensureChaos(context, target.biomeKey, sourceIndex);
  ensureZagreusContract(context, target.biomeKey, sourceIndex);
  const exits = (
    declaredPhysicalExits(context.catalog, layout, topology, target.source) ?? []
  ).filter((exit) => exit.kind === 'normal');
  const doors = ordinaryDoors(context, sourceIndex);
  const position = exits.findIndex((exit) => exit.exitKey === target.exitKey);
  if (position < 0 || doors[position] === undefined) return false;
  const decision = createExitDecisionAddress(
    createBiomeAddress(target.routeKey, target.biomeKey),
    target.source,
  );
  if (!chooseTakenTwin(context, sourceIndex, doors)) return false;
  const positional = doors[position]!;
  const takeovers = takeoverPrebossGameNames(context.catalog, target.biomeKey);
  if (takeovers.includes(positional.room))
    return createTakeover(context, decision, sourceIndex, exits, doors, positional.room);
  const existing = exitDecisionForSource(topology, target.source);
  const placedTargets = existing?.normal.kind === 'batch' ? existing.normal.targets : [];
  const placed = new Set(placedTargets.map((entry) => entry.occurrenceId as string));
  const unplaced = doors.filter(
    (door) => !placed.has(doorOccurrence(context, sourceIndex, doors, door)),
  );
  // Doors pair with exits as the engine's exit compatibility allows: one
  // accepted pairing is exact, several keep door order among them.
  const openExits = exits
    .slice(0, doors.length)
    .map((exit) => exit.exitKey)
    .filter((exitKey) => !placedTargets.some((entry) => entry.exitKey === exitKey));
  const pairings =
    openExits.length === unplaced.length && !unplaced.some((door) => takeovers.includes(door.room))
      ? acceptedPairings(context, decision, sourceIndex, openExits, doors, unplaced)
      : [];
  const paired = pairings[0]?.[openExits.indexOf(target.exitKey)];
  if (paired !== undefined) {
    const applied = placeDoor(context, target, decision, sourceIndex, doors, paired);
    if (applied !== undefined) {
      if (pairings.length > 1) noteDoorOrder(context, decision, sourceIndex, doors.length);
      // A native order the engine refuses is reported, not overridden silently.
      if (paired !== positional && nativeDoorOrder(context, sourceIndex) !== undefined)
        context.note({
          area: 'doors',
          reason: 'refused',
          address: target,
          applied,
          record: { roomIndex: sourceIndex, visit: 0, door: positional.door },
        });
      return true;
    }
  }
  // No pairing places every door: the positional door goes first; a door the
  // engine refuses at this exit yields to the next unplaced door in door
  // order, reported with its id.
  const ordered = [
    ...unplaced.filter((door) => door === positional),
    ...unplaced.filter((door) => door !== positional),
  ];
  let positionalRefused = false;
  for (const door of ordered) {
    if (refusedAt(context, target, door)) {
      if (door === positional) positionalRefused = true;
      continue;
    }
    const applied = placeDoor(context, target, decision, sourceIndex, doors, door);
    if (applied === undefined) continue;
    noteDoorOrder(context, decision, sourceIndex, doors.length);
    // The engine refused the positional door here, or an earlier exit took it.
    if (door !== positional)
      context.note({
        area: 'doors',
        reason: positionalRefused ? 'refused' : 'assumption',
        address: target,
        applied,
        record: {
          roomIndex: sourceIndex,
          visit: 0,
          door: positionalRefused ? positional.door : door.door,
        },
      });
    return true;
  }
  context.refuse();
  return false;
}

/**
 * A Preboss takes over the source's doors: one of them is its Shop, the rest
 * carry counted offers. The record's Shop door becomes the takeover's Shop
 * target; the others follow door order.
 */
function createTakeover(
  context: RunImportContext,
  decision: ReturnType<typeof createExitDecisionAddress>,
  sourceIndex: number,
  exits: readonly { readonly exitKey: string }[],
  doors: readonly RunRecordDoor[],
  gameName: string,
): boolean {
  const evaluation = context
    .candidates()
    .evaluate({ kind: 'takeoverPrebossBatch', source: decision, gameName });
  if (evaluation.kind !== 'takeoverPrebossBatch') return false;
  const required = evaluation.result.requiredExitKeys;
  const provisional = Object.fromEntries(
    required.map((exitKey, index) => [exitKey, createOccurrenceId(`takeover-${index}`)]),
  );
  const project = context.assembly().project;
  const preview = (['CreateTakeoverBatch', 'ReplaceWithTakeoverBatch'] as const)
    .map((kind) => {
      try {
        return applyProjectCommand(project, context.catalog, {
          kind,
          decision,
          gameName,
          targetOccurrenceIds: provisional,
        });
      } catch {
        return undefined;
      }
    })
    .find((document) => document !== undefined);
  if (preview === undefined) return false;
  const occurrences =
    preview.route.biomes.find((biome) => biome.biomeKey === decision.biomeKey)?.topology
      ?.occurrences ?? [];
  const shopExit = required.find(
    (exitKey) =>
      occurrences.find((occurrence) => occurrence.occurrenceId === provisional[exitKey])?.state
        .kind === 'shop',
  );
  // The door to a shop room shows the shop's declared reward.
  const shopDoor = doors.find((candidate) => {
    const reward = context.catalog.rooms.byKey[candidate.room]?.incomingReward;
    return reward?.kind === 'shop' && candidate.reward?.type === reward.rewardType;
  });
  const others = doors.filter((candidate) => candidate !== shopDoor);
  const orderedExits = exits.filter(
    (exit) => required.includes(exit.exitKey) && exit.exitKey !== shopExit,
  );
  const targetOccurrenceIds = Object.fromEntries(
    required.flatMap((exitKey) => {
      const matched =
        exitKey === shopExit && shopDoor !== undefined
          ? shopDoor
          : others[orderedExits.findIndex((exit) => exit.exitKey === exitKey)];
      return matched === undefined
        ? []
        : [[exitKey, doorOccurrence(context, sourceIndex, doors, matched)]];
    }),
  );
  if (Object.keys(targetOccurrenceIds).length !== required.length) return false;
  const edit = { decision, gameName, targetOccurrenceIds };
  if (
    context.apply({ kind: 'CreateTakeoverBatch', ...edit }) ||
    context.apply({ kind: 'ReplaceWithTakeoverBatch', ...edit })
  ) {
    noteDoorOrder(context, decision, sourceIndex, others.length);
    return true;
  }
  context.refuse();
  return false;
}

function selectExit(context: RunImportContext, selection: Origin<'exitSelection'>): boolean {
  if (selection.source.kind !== 'occurrence') return false;
  const visits = context.visitRooms(selection.source.occurrenceId);
  const project = context.assembly().project;
  const topology = project.route.biomes.find(
    (biome) => biome.biomeKey === selection.biomeKey,
  )?.topology;
  if (topology === undefined || topology === null) return false;
  const decision = exitDecisionForSource(topology, selection.source);
  if (decision === undefined) return false;
  for (const { index: roomIndex, exit } of visits) {
    if (exit === undefined) continue;
    const nextId = context.occurrences.occurrenceOf(roomIndex + 1);
    if (chaosRoom(context, exit.name)) {
      ensureChaos(context, selection.biomeKey, roomIndex);
      if (
        context.apply({
          kind: 'SetExitSelection',
          selection,
          value: { kind: 'additional', additionalExitKey: 'chaos' },
        })
      )
        return true;
    }
    if (contractRoom(context, exit.name)) {
      ensureZagreusContract(context, selection.biomeKey, roomIndex);
      if (
        context.apply({
          kind: 'SetExitSelection',
          selection,
          value: { kind: 'additional', additionalExitKey: 'zagreusContract' },
        })
      )
        return true;
    }
    const target =
      decision.normal.kind === 'batch'
        ? decision.normal.targets.find((candidate) => candidate.occurrenceId === nextId)
        : undefined;
    if (
      target !== undefined &&
      context.apply({
        kind: 'SetExitSelection',
        selection,
        value: { kind: 'normal', exitKey: target.exitKey },
      })
    )
      return true;
  }
  return false;
}

/**
 * The store the source's doors drew from: the entered room's own store when an
 * ordinary door was taken, else the one supported store holding every offered type.
 */
function batchRewardStore(context: RunImportContext, store: Origin<'batchRewardStore'>): boolean {
  if (store.source.kind !== 'occurrence') return false;
  const sourceIndex = sourceVisit(context, store.source.occurrenceId);
  if (sourceIndex === undefined) return false;
  const evaluation = context
    .candidates()
    .evaluate({ kind: 'batchRewardStore', rewardStore: store, storeKey: '' });
  if (evaluation.kind !== 'batchRewardStore') return false;
  const supported = evaluation.result.supportStoreKeys;
  const next = context.roomOf(sourceIndex).exit;
  const entered =
    next !== undefined && !chaosRoom(context, next.name) && !contractRoom(context, next.name)
      ? next.reward?.store
      : undefined;
  const stores = context.catalog.rewards.stores;
  const offered = ordinaryDoors(context, sourceIndex).flatMap((door) =>
    door.reward === undefined ||
    !stores.values.some((entry) =>
      entry.entries.some((item) => item.rewardType === door.reward!.type),
    )
      ? []
      : [door.reward.type],
  );
  const holding = supported.filter((key) =>
    offered.every((type) => stores.byKey[key]?.entries.some((item) => item.rewardType === type)),
  );
  // A door to a room that forces its store replaces the roll for every door, so doors no
  // supported store holds show the override: the roll is then the one store the engine supports.
  const overridden = ordinaryDoors(context, sourceIndex).some((door) => {
    const room = context.catalog.rooms.byKey[door.room];
    return room?.forcedRewardStoreKey !== undefined || room?.individualRewardStoreKey !== undefined;
  });
  const shown =
    entered !== undefined && supported.includes(entered)
      ? entered
      : holding.length === 1
        ? holding[0]
        : undefined;
  const storeKey = shown ?? (overridden && supported.length === 1 ? supported[0] : undefined);
  if (storeKey === undefined) {
    if (entered !== undefined && !overridden) context.refuse();
    return false;
  }
  const decision = createExitDecisionAddress(
    createBiomeAddress(store.routeKey, store.biomeKey),
    store.source,
  );
  return (
    context.apply({
      kind: 'InitializeExitDecision',
      decision,
      edit: { kind: 'rewardStore', storeKey },
    }) ||
    context.apply({ kind: 'ReplaceBatchRewardStore', rewardStore: store, storeKey }) ||
    context.apply({ kind: 'ReplaceBossDoorRewardStore', rewardStore: store, storeKey })
  );
}
