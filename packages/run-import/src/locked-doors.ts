import {
  createBiomeAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  lockableExitKeys,
  type ExitDecision,
  type OccurrenceAddress,
  type OccurrenceId,
  type ProjectCommand,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import { nativeRoomActionIndex, roomActionAddress } from './actions';
import type { RunImportContext } from './import';
import { authoredOccurrence } from './occurrences';
import type { RunImportReportEntry } from './report';

const exitNumber = (exitKey: string) => Number(/\d+$/.exec(exitKey)?.[0] ?? 0);

const byExit = (left: string, right: string) => exitNumber(left) - exitNumber(right);

/** Every `size`-door subset of `doors`, keeping their order. */
function subsets(doors: readonly string[], size: number): readonly (readonly string[])[] {
  if (size === 0) return [[]];
  return doors.flatMap((door, index) =>
    subsets(doors.slice(index + 1), size - 1).map((rest) => [door, ...rest]),
  );
}

/**
 * The door sets a recorded fight count may have opened, in tie-break order.
 * The first door the game processes never locks and the saves never name a
 * fought door: a count that fills the lockable doors has one set; a smaller
 * one has each set of its size, those holding the taken door, when it can
 * lock, first, then by lowest doors. Empty when the count exceeds the
 * lockable doors.
 */
function lockedDoorSets(
  offered: readonly string[],
  lockable: ReadonlySet<string>,
  taken: string | undefined,
  fights: number,
): readonly (readonly string[])[] {
  const [, ...later] = [...offered].sort(byExit);
  const candidates = later.filter((exitKey) => lockable.has(exitKey));
  if (fights > candidates.length) return [];
  const holdsTaken = (set: readonly string[]) =>
    taken !== undefined && set.includes(taken) ? 0 : 1;
  return [...subsets(candidates, fights)].sort(
    (left, right) => holdsTaken(left) - holdsTaken(right),
  );
}

/** The record fact that the room search took one door set for a lock host's fights. */
export const lockedDoorsPin = (roomIndex: number, exitKeys: readonly string[]) =>
  `lockedDoorsSet:${roomIndex}:${exitKeys.join(',')}`;

/** A lock host's fights, once its exit is placed: the door sets they may have opened. */
function fightSets(
  context: RunImportContext,
  roomIndex: number,
): { readonly sets: readonly (readonly string[])[]; readonly exit: ExitDecision } | undefined {
  const room = context.record.rooms[roomIndex];
  if (room === undefined || context.catalog.extraExitLocks.hosts.byKey[room.name] === undefined)
    return undefined;
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const fights = room.lockedDoorFights;
  if (
    fights === undefined ||
    fights === 0 ||
    context.used.has(`lockedDoors:${roomIndex}`) ||
    !context.entered(occurrenceId)
  )
    return undefined;
  const exit = exitDecision(context, context.occurrences.biomeOfRoom[roomIndex]!, occurrenceId);
  const taken = exit?.selection.kind === 'normal' ? exit.selection.exitKey : undefined;
  // The room's doors are complete, and the taken one known, once its exit is placed.
  if (exit === undefined || (taken === undefined && room.exit !== undefined)) return undefined;
  return {
    exit,
    sets: lockedDoorSets(
      exit.normal.targets.map((target) => target.exitKey),
      new Set(lockableExitKeys(context.catalog, room.name)),
      taken,
      fights,
    ),
  };
}

/**
 * The door sets a lock host's fights may have opened, where several fit and
 * none is taken yet: the room search takes each, and the room's rerolls and
 * next entry save judge them. Undefined otherwise.
 */
export function lockedDoorChoices(
  context: RunImportContext,
  roomIndex: number,
): readonly (readonly string[])[] | undefined {
  const fought = fightSets(context, roomIndex);
  return fought === undefined ||
    fought.sets.length < 2 ||
    fought.sets.some((set) => context.used.has(lockedDoorsPin(roomIndex, set)))
    ? undefined
    : fought.sets;
}

/**
 * A recorded lock host's fights. The saves keep how many locked doors were
 * fought open, never which, so the plan locks only the doors it fights (an
 * unfought lock changes nothing) and each press precedes every reroll of the
 * room: the game forbids rerolling a locked door before its fight and any door
 * during it, so a press first is always legal. One door set is exact; of
 * several, the room search takes each (`lockedDoorChoices`) and the one it
 * pins is authored. A count no set explains stops the plan before the room. A
 * record made before the count was kept reports it unread, once.
 */
export function importLockedDoors(context: RunImportContext): void {
  const roomIndex = context.turn();
  const room = context.record.rooms[roomIndex];
  if (room === undefined || context.catalog.extraExitLocks.hosts.byKey[room.name] === undefined)
    return;
  const used = `lockedDoors:${roomIndex}`;
  if (context.used.has(used) || !context.entered(context.occurrences.occurrenceOf(roomIndex)))
    return;
  // A room the run ended in took no door, so its fights change nothing the plan reaches.
  if (room.lockedDoorFights === undefined) {
    context.used.add(used);
    if (room.exit === undefined || context.used.has('lockedDoors:unread')) return;
    context.used.add('lockedDoors:unread');
    context.note({ area: 'lockedDoors', reason: 'notInRecord' });
    return;
  }
  const fought = fightSets(context, roomIndex);
  if (room.lockedDoorFights === 0) context.used.add(used);
  if (fought === undefined) return;
  const chosen =
    fought.sets.length === 1
      ? fought.sets[0]
      : fought.sets.find((set) => context.used.has(lockedDoorsPin(roomIndex, set)));
  if (fought.sets.length === 0) {
    context.used.add(used);
    context.halt({ area: 'lockedDoors', code: 'lockedDoorFight', record: { roomIndex, visit: 0 } });
    return;
  }
  if (chosen === undefined) return;
  context.used.add(used);
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  if (lockAndPress(context, biomeKey, occurrenceId, chosen)) return;
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrenceId as OccurrenceId,
  );
  for (const exitKey of chosen)
    context.note({
      area: 'lockedDoors',
      reason: 'refused',
      address: createRoomFeatureAddress(occurrence, { kind: 'lockedExits' }),
      applied: lockCommand(occurrence, exitKey),
      record: recordedDoorAt(context, roomIndex, fought.exit, exitKey),
    });
}

/**
 * The note for a lock host whose fights the room search could not tie to one
 * door set: the set it took, with the first door of each other that fits.
 */
export function lockedDoorsEntry(
  context: RunImportContext,
  roomIndex: number,
  chosen: readonly string[],
  others: readonly (readonly string[])[],
): RunImportReportEntry | undefined {
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const exit = exitDecision(context, biomeKey, occurrenceId);
  if (exit === undefined || chosen[0] === undefined) return undefined;
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrenceId as OccurrenceId,
  );
  // One fight's set is one door; a larger set's notes name its first.
  return {
    area: 'lockedDoors',
    reason: 'equivalent',
    address: createRoomFeatureAddress(occurrence, { kind: 'lockedExits' }),
    applied: lockCommand(occurrence, chosen[0]),
    alternatives: others.map((set) => lockCommand(occurrence, set[0]!)),
    record: recordedDoorAt(context, roomIndex, exit, chosen[0]),
  };
}

/** Locks the given doors and places each press before the room's first reroll. */
function lockAndPress(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
  exitKeys: readonly string[],
): boolean {
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrenceId as OccurrenceId,
  );
  const press = (exitKey: string) => {
    const reference: RoomActionReference = { kind: 'unlockExit', exitKey };
    const native = nativeRoomActionIndex(context, biomeKey, occurrenceId, reference);
    if (native === undefined) return false;
    if (native.present) return true;
    const order =
      authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)?.roomActions.order ??
      [];
    const reroll = order.findIndex((action) => action.kind === 'reroll');
    return context.apply({
      kind: 'InsertRoomAction',
      action: roomActionAddress(context, biomeKey, occurrenceId, reference),
      reference,
      index: reroll >= 0 ? Math.min(reroll, native.index) : native.index,
    });
  };
  return context.transaction(
    () =>
      exitKeys.every((exitKey) => context.apply(lockCommand(occurrence, exitKey))) &&
      exitKeys.every((exitKey) => press(exitKey)),
  );
}

const lockCommand = (occurrence: OccurrenceAddress, exitKey: string): ProjectCommand => ({
  kind: 'ReplaceLockedExit',
  occurrence,
  exitKey,
  locked: true,
});

function exitDecision(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
): ExitDecision | undefined {
  const topology = context
    .assembly()
    .project.route.biomes.find((plan) => plan.biomeKey === biomeKey)?.topology;
  const decision = topology?.decisions.find(
    (entry) =>
      entry.kind === 'exit' &&
      entry.source.kind === 'occurrence' &&
      entry.source.occurrenceId === occurrenceId,
  );
  return decision?.kind === 'exit' ? decision : undefined;
}

/** A record location naming one of the room's doors, where the record tells it apart. */
function recordedDoorAt(
  context: RunImportContext,
  roomIndex: number,
  exit: ExitDecision,
  exitKey: string,
) {
  const door = recordedDoor(context, roomIndex, exit, exitKey);
  return { roomIndex, visit: 0, ...(door === undefined ? {} : { door }) };
}

/** The recorded door id of one of the room's exits, by the occurrence it leads to. */
function recordedDoor(
  context: RunImportContext,
  roomIndex: number,
  exit: ExitDecision,
  exitKey: string,
): number | undefined {
  const target = exit.normal.targets.find((entry) => entry.exitKey === exitKey);
  if (target === undefined) return undefined;
  const room = context.record.rooms[roomIndex]!;
  const taken = exit.selection.kind === 'normal' && exit.selection.exitKey === exitKey;
  const doors = room.doors.filter((door) =>
    taken
      ? door.room === room.exit
      : context.occurrences.offeredOccurrence(roomIndex, door.door) === target.occurrenceId,
  );
  return doors.length === 1 ? doors[0]!.door : undefined;
}
