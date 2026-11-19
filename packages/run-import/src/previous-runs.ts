import {
  previousRunsDomain,
  type PreviousRuns,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { RunRecordHistory } from './run-record';

/**
 * The route's previous-run flags exactly as the game reads them at the run's
 * start: a Story room no run of its last `ForceIfUnseenForRuns` entered, and a
 * boss-area tool point whose realm's last run entered its room and gained none
 * of its seed or ore.
 */
export function recordedPreviousRuns(
  catalog: Catalog,
  route: ProjectDocument['route'],
  history: RunRecordHistory,
): PreviousRuns {
  const domain = previousRunsDomain(catalog, route);
  const forcedStoryRooms = domain.storyRooms
    .filter(
      (room) =>
        !history.recentRuns
          .slice(0, room.runs)
          .some((run) => run.roomsEntered.includes(room.gameName)),
    )
    .map((room) => room.gameName);
  const forcedToolPoints = Object.fromEntries(
    domain.toolPoints.flatMap((entry) => {
      const families = entry.families.filter((family) =>
        catalog.rooms.values.some(
          (room) =>
            room.roomSetKey === entry.biomeKey &&
            room.resourcePointSupport.forcedPoints?.[family]?.some((branch) => {
              if (branch.kind !== 'lastRun') return false;
              const last =
                branch.realm === 'Underworld' ? history.lastUnderworldRun : history.lastSurfaceRun;
              return (
                last !== undefined &&
                last.roomsEntered.includes(branch.enteredRoomKey) &&
                !last.resourcesGained.includes(branch.resourceKey)
              );
            }) === true,
        ),
      );
      return families.length === 0 ? [] : [[entry.biomeKey, families] as const];
    }),
  );
  return Object.freeze({
    ...(forcedStoryRooms.length === 0 ? {} : { forcedStoryRooms }),
    ...(Object.keys(forcedToolPoints).length === 0 ? {} : { forcedToolPoints }),
  });
}
