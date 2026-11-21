import {
  createBiomeAddress,
  semanticAddressKey,
  type OccurrenceAddress,
} from '../../authored-project/addresses';
import { candidateBiome, candidateBiomeRooms } from '../candidates/evaluated-biome';
import { playedEncounterPhaseKeys } from '../encounters/candidates';
import type { CanonicalAuthoredRoom } from '../materialization';
import type { SemanticFinding } from '../model';
import type { RoomEventPoint } from '../../authored-project/room-actions/event-graph';
import {
  roomLifecycleEntryOfPoint,
  scopeRoomActionRoster,
  type RoomActionRoster,
} from '../room-actions';
import type { ProjectEvaluationAssembly, RoomStopCoverage } from './evaluation-products';
import { candidateArtifactsForProjectEvaluationAssembly } from './project-evaluation-assembly';

/** One room as the evaluated biome holds it; undefined for a room it does not hold. */
export function authoredRoom(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): CanonicalAuthoredRoom | undefined {
  const biome = candidateBiome(assembly.evaluation, occurrence.routeKey, occurrence.biomeKey);
  if (biome === undefined) return undefined;
  const key = semanticAddressKey(occurrence);
  return candidateBiomeRooms(biome).find((room) => semanticAddressKey(room.origin) === key);
}

/**
 * A room's roster as its walk plays it: a phase preparation left dormant (a
 * terminating encounter's suffix) does not run, so its rows stand stale and
 * what would follow its fight follows the room's last played fight.
 */
export function activeRoomActionRoster(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  room: CanonicalAuthoredRoom,
): RoomActionRoster {
  const roster = room.roomActionRoster;
  const encounters = candidateArtifactsForProjectEvaluationAssembly(assembly).biomeAt(
    createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
  )?.encounters;
  return encounters === undefined
    ? roster
    : scopeRoomActionRoster(
        roster,
        playedEncounterPhaseKeys(
          encounters.statusAt,
          occurrence,
          roster.eventGraph.activeEncounterSlotKeys,
        ),
      );
}

/**
 * How far the walk went through a room's Timeline: every entry of a room it
 * walked through, none of a room its assessed history does not reach, and in
 * the room it stopped in, the entries before its stop. An entry at an `entry`
 * stop is blocking: the walk reached it and blocks on its own contact there.
 */
export interface RoomWalk {
  readonly entry: (entryIndex: number) => 'settled' | 'blocking' | 'unreached';
  /**
   * Whether the walk reached a lifecycle point of the room: the entry it
   * happens at is settled or blocking. Leaving is reached only once the walk
   * passed the room.
   */
  readonly reached: (point: RoomEventPoint) => boolean;
  /** The walk never entered the room's Timeline: its assessed history does not reach the room. */
  readonly unreached?: true;
  /** Where the walk stopped, in the room it stopped in. */
  readonly stop?: RoomStopCoverage;
  /** The index of the stop's entry in the room's Timeline entries. */
  readonly stopIndex?: number;
  /** The findings the walk stops on: the reasons of its biome's assessment issue. */
  readonly reasons?: readonly SemanticFinding[];
}

export function roomWalk(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): RoomWalk {
  const all: RoomWalk = { entry: () => 'settled', reached: () => true };
  const biome = assembly.evaluation.route.biomes.find(
    (candidate) => candidate.biomeKey === occurrence.biomeKey,
  );
  if (biome === undefined || biome.coverage.kind !== 'prefix') return all;
  const key = semanticAddressKey(occurrence);
  if (
    'history' in biome &&
    !biome.history.rooms.some((room) => semanticAddressKey(room.origin) === key)
  )
    return { entry: () => 'unreached', reached: () => false, unreached: true };
  const stop = biome.coverage.roomStop;
  if (stop === undefined || semanticAddressKey(stop.room) !== key) return all;
  const stopIndex = biome.roomStopEntryIndex;
  if (stopIndex === undefined) throw new Error(`${key} stopped with no resolved Timeline entry`);
  const entry = (entryIndex: number): 'settled' | 'blocking' | 'unreached' =>
    entryIndex < stopIndex
      ? 'settled'
      : entryIndex === stopIndex && stop.at === 'entry'
        ? 'blocking'
        : 'unreached';
  const timeline = authoredRoom(assembly, occurrence)?.roomLifecycleTimeline;
  if (timeline === undefined) throw new Error(`${key} stopped outside its evaluated biome`);
  return {
    stop,
    stopIndex,
    reasons: biome.issue?.reasons ?? [],
    entry,
    reached: (point) => entry(roomLifecycleEntryOfPoint(timeline, point)) !== 'unreached',
  };
}
