import type {
  WorkspaceLiveMap,
  WorkspaceLiveMapMoment,
  WorkspaceLiveMapThing,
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

/** A thing taken by the moment shown, faint at the spot it last stood, and the row that took it. */
export interface LiveMapTrail {
  readonly thing: WorkspaceLiveMapThing;
  readonly row: string;
}

/**
 * The things the room's rows took by a strip moment, read from the engine's moments: each that
 * stood at an earlier moment and stands no longer, at the one spot it kept, with the latest of
 * its rows taken by then. A spot something still stands on shows that thing instead, and a
 * spot several were taken from shows the last.
 */
export function liveMapTrailAt(
  map: WorkspaceLiveMap,
  moments: readonly RoomMoment[],
  selected: string | undefined,
): readonly LiveMapTrail[] {
  const moment = moments.find((candidate) => candidate.key === selected) ?? moments.at(-1);
  const shows = moment?.shows;
  const found =
    shows === undefined
      ? -1
      : map.moments.findIndex((candidate) => entryKey(candidate.entry) === shows);
  const index = found < 0 ? map.moments.length : found;
  const standing = liveMapMomentAt(map, moments, selected)?.things ?? [];
  const present = new Set(standing.map((thing) => thing.key));
  const occupied = new Set(standing.map((thing) => `${thing.spot.x},${thing.spot.y}`));
  const taken = new Map<string, number>();
  map.moments.slice(0, index + 1).forEach((candidate, order) => {
    if (candidate.entry.kind === 'action') taken.set(candidate.entry.actionKey, order);
  });
  const last = new Map<string, WorkspaceLiveMapThing>();
  for (const earlier of map.moments.slice(0, index))
    for (const thing of earlier.things) last.set(thing.key, thing);
  // One mark per spot: the thing taken there last.
  const bySpot = new Map<string, { readonly trail: LiveMapTrail; readonly order: number }>();
  for (const thing of last.values()) {
    const spot = `${thing.spot.x},${thing.spot.y}`;
    if (thing.ownMark === true || present.has(thing.key) || occupied.has(spot)) continue;
    const row = (thing.verbs?.rows ?? [])
      .filter((candidate) => taken.has(candidate))
      .sort((left, right) => taken.get(left)! - taken.get(right)!)
      .at(-1);
    if (row === undefined) continue;
    const order = taken.get(row)!;
    const known = bySpot.get(spot);
    if (known === undefined || known.order < order)
      bySpot.set(spot, { trail: { thing, row }, order });
  }
  return [...bySpot.values()].map((entry) => entry.trail);
}
