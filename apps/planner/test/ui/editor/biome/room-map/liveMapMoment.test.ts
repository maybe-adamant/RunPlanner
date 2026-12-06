import { describe, expect, it } from 'vitest';

import type {
  WorkspaceLiveMap,
  WorkspaceRoomActions,
  WorkspaceRoomLifecycleTimelineEntry,
  WorkspaceShipPhasePresentation,
  WorkspaceInteractionCatalog,
} from '@planner/projections/structured-workspace';
import { roomMoments, roomTimelineSequence } from '@planner/projections/timelineSequence';
import { liveMapMomentAt } from '@planner/ui/editor/biome/room-map/liveMapMoment';

/** Rows with no results, in a room with no Boss draws. */
const noControls = { interactions: {} as WorkspaceInteractionCatalog };

type Entry = WorkspaceRoomLifecycleTimelineEntry;

const boundary = (key: string, kind: string, extra: object = {}): Entry =>
  ({
    kind: 'boundary',
    boundary: { kind, key, ...extra },
    label: key,
    dropIndex: 0,
    rank: 0,
    placement: 'after',
  }) as unknown as Entry;

const action = (actionKey: string, rank: number, extra: object = {}): Entry =>
  ({ kind: 'action', actionKey, rank, presentation: 'row', ...extra }) as unknown as Entry;

function roomActions(
  entries: readonly Entry[],
  rows: readonly { readonly key: string; readonly reference?: object }[],
): WorkspaceRoomActions {
  return {
    timeline: { entries, boundaries: [], doorsAfterRank: 0 },
    rows: rows.map((row) => ({
      key: row.key,
      label: `Row ${row.key}`,
      reference: row.reference ?? { kind: 'collect' },
    })),
    live: { items: [{}], adds: [{}], gaps: [] },
  } as unknown as WorkspaceRoomActions;
}

/** A map whose moments each hold one thing named by the entry it is. */
function liveMap(
  entries: readonly WorkspaceLiveMap['moments'][number]['entry'][],
  end = true,
): WorkspaceLiveMap {
  const thing = (key: string) => ({
    key,
    label: key,
    spot: { x: 0, y: 0, precision: 'exact' as const },
  });
  const hero = { x: 0, y: 0, precision: 'arranged' as const };
  return {
    moments: entries.map((entry) => ({
      entry,
      hero,
      things: [thing(entry.kind === 'event' ? entry.key : entry.actionKey)],
    })),
    ...(end ? { end: { things: [thing('end')] } } : {}),
  };
}

const shown = (moment: ReturnType<typeof liveMapMomentAt>) => moment?.things[0]?.key;

describe('liveMapMomentAt', () => {
  const actions = roomActions(
    [boundary('entered', 'roomEntered'), action('a1', 1), action('a2', 2)],
    [{ key: 'a1' }, { key: 'a2' }],
  );
  const sequence = roomTimelineSequence({ actions, doors: { leave: 'Leave row' } });
  const moments = roomMoments(sequence, actions, noControls);
  const map = liveMap([
    { kind: 'event', key: 'entered' },
    { kind: 'action', actionKey: 'a1' },
    { kind: 'action', actionKey: 'a2' },
  ]);

  it('finds an event or an action by its own Timeline key', () => {
    expect(shown(liveMapMomentAt(map, moments, 'event:entered'))).toBe('entered');
    expect(shown(liveMapMomentAt(map, moments, 'action:a1'))).toBe('a1');
  });

  it('shows the room as left at Doors opened and Leave room, else its last moment', () => {
    expect(shown(liveMapMomentAt(map, moments, 'doorsOpened'))).toBe('end');
    expect(shown(liveMapMomentAt(map, moments, 'leave'))).toBe('end');
    const unpassed = liveMap([{ kind: 'action', actionKey: 'a2' }], false);
    expect(shown(liveMapMomentAt(unpassed, moments, 'leave'))).toBe('a2');
  });

  it('shows the live row and an empty selection as the strip’s last moment', () => {
    const live = sequence.find((item) => item.kind === 'next');
    expect(live?.moment).toBe('action:a2');
    expect(shown(liveMapMomentAt(map, moments, live?.moment))).toBe('a2');
    // With nothing selected the strip's last mark, the way out, shows the room as left.
    expect(shown(liveMapMomentAt(map, moments, undefined))).toBe('end');
  });

  it('shows a wheel choice at its row, or at its Wheels opened while it has none', () => {
    const wheelsOpen = boundary('wheels', 'wheelsOpen', { wheelKey: 'wheel1', phaseKey: 'P1' });
    const choose = { reference: { kind: 'chooseRewardWheel', wheelKey: 'wheel1' } };
    const phase = (timeline: readonly Entry[]) =>
      ({
        key: 'P1',
        tab: 'shipCombat1Actions',
        label: 'P1',
        actionRows: [],
        timeline,
        wheel: { key: 'wheel1' },
      }) as unknown as WorkspaceShipPhasePresentation;
    const wheelMap = liveMap([
      { kind: 'event', key: 'wheels' },
      { kind: 'action', actionKey: 'pick' },
    ]);
    const at = (ship: WorkspaceShipPhasePresentation, rows: readonly { key: string }[]) => {
      const shipActions = roomActions(
        [],
        rows.map((row) => ({ ...row, ...choose })),
      );
      const shipMoments = roomMoments(
        roomTimelineSequence({
          actions: shipActions,
          doors: undefined,
          phase: ship,
          phases: [ship],
        }),
        shipActions,
        noControls,
      );
      return shown(liveMapMomentAt(wheelMap, shipMoments, 'selectWheel:wheel1'));
    };
    expect(at(phase([wheelsOpen]), [])).toBe('wheels');
    expect(
      at(phase([wheelsOpen, action('pick', 1, { presentation: 'rewardWheelAnchor' })]), [
        { key: 'pick' },
      ]),
    ).toBe('pick');
  });
});
