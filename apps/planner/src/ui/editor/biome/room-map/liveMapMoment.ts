import type {
  WorkspaceLiveMap,
  WorkspaceLiveMapMoment,
} from '@planner/projections/structured-workspace';
import { timelineMomentKey, type RoomMoment } from '@planner/projections/timelineSequence';

const entryKey = (entry: WorkspaceLiveMap['moments'][number]['entry']): string =>
  entry.kind === 'event'
    ? timelineMomentKey.event(entry.key)
    : timelineMomentKey.action(entry.actionKey);

/**
 * The room as the map shows it at a strip moment: the engine's moment for the Timeline entry
 * the moment shows. The doors and the way out show the room as it is left, and with nothing
 * selected the map shows the strip's last moment: the room as it stands now.
 */
export function liveMapMomentAt(
  map: WorkspaceLiveMap,
  moments: readonly RoomMoment[],
  selected: string | undefined,
): WorkspaceLiveMapMoment | undefined {
  const moment = moments.find((candidate) => candidate.key === selected) ?? moments.at(-1);
  const shows = moment?.shows;
  return (
    (shows === undefined
      ? map.end
      : map.moments.find((candidate) => entryKey(candidate.entry) === shows)) ?? map.moments.at(-1)
  );
}
