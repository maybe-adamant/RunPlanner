import { describe, expect, it } from 'vitest';
import type {
  WorkspaceRoomActions,
  WorkspaceRoomLifecycleTimelineEntry,
  WorkspaceShipPhasePresentation,
  WorkspaceInteractionCatalog,
} from '@planner/projections/structured-workspace';
import {
  roomMoments,
  roomTimelineSequence,
  type TimelineSequenceItem,
} from '@planner/projections/timelineSequence';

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

const spawned = (key: string): Entry =>
  ({
    kind: 'spawned',
    key,
    moment: 'encounterEnd',
    label: 'Spawned',
    groups: [],
  }) as unknown as Entry;

const growth = (rank: number): Entry =>
  ({
    kind: 'automaticEffect',
    effect: 'steadyGrowth',
    address: { kind: 'steadyGrowthOutcome' },
    rank,
    phaseKey: 'Encounter',
  }) as unknown as Entry;

/** Room actions holding the given entries, rows by key, and live verbs when asked. */
function roomActions(
  entries: readonly Entry[],
  rows: readonly {
    readonly key: string;
    readonly reference?: object;
    readonly featureRoll?: object;
    readonly traitOffer?: object;
    readonly travelDealLine?: object;
  }[],
  options: { readonly live?: boolean; readonly frontier?: number; readonly doorsWait?: true } = {},
): WorkspaceRoomActions {
  return {
    timeline: {
      entries,
      boundaries: [],
      doorsAfterRank: 0,
      ...(options.doorsWait === undefined ? {} : { doorsWait: true }),
    },
    rows: rows.map((row) => ({
      key: row.key,
      label: `Row ${row.key}`,
      reference: row.reference ?? { kind: 'collect' },
      ...(row.featureRoll === undefined ? {} : { featureRoll: row.featureRoll }),
      ...(row.traitOffer === undefined ? {} : { traitOffer: row.traitOffer }),
      ...(row.travelDealLine === undefined ? {} : { travelDealLine: row.travelDealLine }),
    })),
    ...(options.live === true
      ? {
          live: {
            items: [{}],
            adds: [{}],
            gaps: [],
            ...(options.frontier === undefined ? {} : { frontier: options.frontier }),
          },
        }
      : {}),
  } as unknown as WorkspaceRoomActions;
}

const shape = (sequence: readonly TimelineSequenceItem[]) =>
  sequence.map((item) => `${item.kind}:${item.moment ?? '-'}`);

const doors = { leave: 'Leave row' };

describe('roomTimelineSequence', () => {
  it('orders the entries, then Next under the last moment, a missing Doors opened row and Leave room', () => {
    const actions = roomActions(
      [boundary('roomEntered', 'roomEntered'), action('a1', 1), action('a2', 2)],
      [{ key: 'a1' }, { key: 'a2' }],
      { live: true },
    );
    expect(shape(roomTimelineSequence({ actions, doors }))).toEqual([
      'entry:event:roomEntered',
      'entry:action:a1',
      'entry:action:a2',
      'next:action:a2',
      'doorsOpened:doorsOpened',
      'leave:leave',
    ]);
  });

  it('stands Next in the frontier gap, above a row the walk stopped at', () => {
    const actions = roomActions(
      [boundary('roomEntered', 'roomEntered'), action('a1', 1), action('a2', 2)],
      [{ key: 'a1' }, { key: 'a2' }],
      { live: true, frontier: 1 },
    );
    expect(shape(roomTimelineSequence({ actions, doors }))).toEqual([
      'entry:event:roomEntered',
      'entry:action:a1',
      'next:action:a1',
      'entry:action:a2',
      'doorsOpened:doorsOpened',
      'leave:leave',
    ]);
  });

  it('stands Next at a placement stop at the end of the frontier gap, before the first row past it', () => {
    // The walk passed the fight's end, where a required pickup it left unplaced falls due.
    const actions = roomActions(
      [
        boundary('roomEntered', 'roomEntered'),
        action('a1', 1),
        boundary('encounterEnd', 'encounterEnd'),
        action('a2', 2),
        action('a3', 3),
      ],
      [{ key: 'a1' }, { key: 'a2' }, { key: 'a3' }],
      { live: true, frontier: 1 },
    );
    expect(shape(roomTimelineSequence({ actions, doors }))).toEqual([
      'entry:event:roomEntered',
      'entry:action:a1',
      'entry:event:encounterEnd',
      'next:event:encounterEnd',
      'entry:action:a2',
      'entry:action:a3',
      'doorsOpened:doorsOpened',
      'leave:leave',
    ]);
  });

  it('adds no Doors opened row when the entries hold one, or when the room shows none', () => {
    const withDoors = roomActions(
      [boundary('roomEntered', 'roomEntered'), boundary('doorsOpened', 'doorsOpened')],
      [],
    );
    expect(shape(roomTimelineSequence({ actions: withDoors, doors }))).toEqual([
      'entry:event:roomEntered',
      'entry:event:doorsOpened',
      'leave:leave',
    ]);
    const plain = roomActions([boundary('roomEntered', 'roomEntered')], []);
    expect(
      shape(roomTimelineSequence({ actions: plain, doors: { ...doors, doorsOpenRow: false } })),
    ).toEqual(['entry:event:roomEntered', 'leave:leave']);
  });

  it('keeps only a saved end’s last row while the doors wait', () => {
    const actions = roomActions([boundary('roomEntered', 'roomEntered')], [], { doorsWait: true });
    expect(shape(roomTimelineSequence({ actions, doors }))).toEqual(['entry:event:roomEntered']);
    expect(shape(roomTimelineSequence({ actions, doors: { ...doors, endsPlan: true } }))).toEqual([
      'entry:event:roomEntered',
      'leave:leave',
    ]);
  });

  it('stands spawns and timed growth under the moment before them, and skips unshown rows', () => {
    const actions = roomActions(
      [
        boundary('end', 'encounterEnd', { phaseKey: 'Encounter' }),
        spawned('drops'),
        action('a1', 1),
        growth(2),
        action('missing', 3),
        action('anchor', 4, { presentation: 'rewardWheelAnchor' }),
      ],
      [{ key: 'a1' }, { key: 'anchor' }],
    );
    expect(shape(roomTimelineSequence({ actions, doors: undefined }))).toEqual([
      'entry:event:end',
      'entry:event:end',
      'entry:action:a1',
      'entry:action:a1',
    ]);
  });

  describe('a Ship phase', () => {
    const wheel = { key: 'wheel1' };
    const phase = (
      key: string,
      timeline: readonly Entry[],
      extra: Partial<WorkspaceShipPhasePresentation> = {},
    ): WorkspaceShipPhasePresentation =>
      ({
        key,
        tab: 'shipCombat1Actions',
        label: key,
        actionRows: [],
        timeline,
        ...extra,
      }) as unknown as WorkspaceShipPhasePresentation;
    const wheelsOpen = boundary('wheels', 'wheelsOpen', { wheelKey: 'wheel1', phaseKey: 'P2' });
    const choose = { reference: { kind: 'chooseRewardWheel', wheelKey: 'wheel1' } };

    it('takes its wheel beside the offers while the choice has no row of its own', () => {
      const first = phase('P1', [action('a1', 1), wheelsOpen], { wheel, holdsLive: true } as never);
      const last = phase('P2', []);
      const actions = roomActions([], [{ key: 'a1' }], { live: true });
      expect(
        shape(roomTimelineSequence({ actions, doors, phase: first, phases: [first, last] })),
      ).toEqual([
        'entry:action:a1',
        'wheelsOpen:event:wheels',
        'selectWheel:selectWheel:wheel1',
        'next:selectWheel:wheel1',
      ]);
    });

    it('shows a wheel choice as its row, or as its Wheels opened while it has none', () => {
      const unanchored = phase('P1', [wheelsOpen], { wheel } as never);
      const anchored = phase(
        'P1',
        [wheelsOpen, action('pick', 1, { presentation: 'rewardWheelAnchor' })],
        { wheel } as never,
      );
      const actions = roomActions([], [{ key: 'pick', ...choose }]);
      const shows = (shipPhase: WorkspaceShipPhasePresentation) =>
        roomMoments(
          roomTimelineSequence({ actions, doors, phase: shipPhase, phases: [shipPhase] }),
          actions,
          noControls,
        ).find((moment) => moment.key === 'selectWheel:wheel1')?.shows;
      expect(shows(unanchored)).toBe('event:wheels');
      expect(shows(anchored)).toBe('action:pick');
      const choice = roomMoments(
        roomTimelineSequence({ actions, doors, phase: anchored, phases: [anchored] }),
        actions,
        noControls,
      ).find((moment) => moment.key === 'selectWheel:wheel1');
      expect(choice?.wheel).toBe('wheel1');
      expect(choice?.controls.map((control) => control.kind)).toEqual(['wheelPick']);
    });

    it('takes its wheel at its choice row, and leaves the doors to the last phase', () => {
      const first = phase(
        'P1',
        [wheelsOpen, action('a1', 1), action('pick', 2, { presentation: 'rewardWheelAnchor' })],
        { wheel } as never,
      );
      const last = phase('P2', [action('a2', 3)]);
      const actions = roomActions([], [{ key: 'a1' }, { key: 'pick', ...choose }, { key: 'a2' }], {
        live: true,
      });
      const phases = [first, last];
      expect(shape(roomTimelineSequence({ actions, doors, phase: first, phases }))).toEqual([
        'wheelsOpen:event:wheels',
        'entry:action:a1',
        'selectWheel:selectWheel:wheel1',
      ]);
      expect(shape(roomTimelineSequence({ actions, doors, phase: last, phases }))).toEqual([
        'entry:action:a2',
        'doorsOpened:doorsOpened',
        'leave:leave',
      ]);
    });
  });
});

describe('roomMoments', () => {
  it('marks each moment once, in Timeline wording, with its event, phase band and the entry it shows', () => {
    const actions = roomActions(
      [
        boundary('start', 'encounterStarted', { phaseKey: 'Encounter' }),
        spawned('drops'),
        action('a1', 1, { phaseKey: 'Encounter' }),
      ],
      [{ key: 'a1' }],
      { live: true },
    );
    const sequence = roomTimelineSequence({ actions, doors });
    expect(
      roomMoments(sequence, actions, noControls).map(
        ({ key, kind, caption, event, end, shows }) => ({
          key,
          kind,
          caption,
          ...(event === undefined ? {} : { event }),
          ...(end === undefined ? {} : { end }),
          ...(shows === undefined ? {} : { shows }),
        }),
      ),
    ).toEqual([
      {
        key: 'event:start',
        kind: 'event',
        caption: 'At: start',
        event: 'encounterStarted',
        shows: 'event:start',
      },
      { key: 'action:a1', kind: 'action', caption: 'After: Row a1', shows: 'action:a1' },
      {
        key: 'doorsOpened',
        kind: 'event',
        caption: 'At: Doors opened',
        event: 'doorsOpened',
      },
      { key: 'leave', kind: 'event', caption: 'At: Leave room', end: true },
    ]);
  });

  it("holds a Boss defeat's draws on the defeat of their own phase", () => {
    const actions = roomActions(
      [
        boundary('defeat1', 'bossDefeated', { phaseKey: 'P1' }),
        boundary('defeat2', 'bossDefeated', { phaseKey: 'P2' }),
      ],
      [],
    );
    const draws = {
      ...noControls,
      judgment: { address: { phaseKey: 'P2' } },
      figurine: { address: { phaseKey: 'P1' } },
    } as unknown as Parameters<typeof roomMoments>[2];
    const kinds = roomMoments(roomTimelineSequence({ actions, doors }), actions, draws).map(
      (moment) => [moment.key, moment.controls.map((control) => control.kind)],
    );
    expect(kinds.slice(0, 2)).toEqual([
      ['event:defeat1', ['figurine']],
      ['event:defeat2', ['judgment']],
    ]);
  });

  it("holds each reroll's drawn reward or restocked slots on its own moment, pictured as the press", () => {
    const press = (key: string) => ({
      key,
      reference: { kind: 'reroll', rerollId: key, target: { kind: 'door', exitKey: 'exit1' } },
    });
    const actions = roomActions(
      [action('r1', 1), action('r2', 2), action('roll', 3)],
      [
        press('r1'),
        press('r2'),
        {
          key: 'roll',
          reference: { kind: 'rerollStygianWell' },
          featureRoll: { feature: 'stygianWell', slots: [] },
        },
      ],
    );
    const doorRerolls = { interactionKey: 'doors', rows: [{ key: 'r1' }, { key: 'r2' }] };
    const room = {
      ...noControls,
      rerolls: [{ interactionKey: 'wheel', rows: [] }, doorRerolls],
    } as unknown as Parameters<typeof roomMoments>[2];
    const moments = roomMoments(roomTimelineSequence({ actions, doors }), actions, room);
    expect(
      moments.slice(0, 3).map((moment) => ({
        key: moment.key,
        face: moment.face?.reference?.kind,
        controls: moment.controls.map((control) =>
          control.kind === 'rerollResult'
            ? `${control.kind}:${control.rerolls.interactionKey}:${control.rowKey}`
            : control.kind,
        ),
      })),
    ).toEqual([
      { key: 'action:r1', face: 'reroll', controls: ['rerollResult:doors:r1'] },
      { key: 'action:r2', face: 'reroll', controls: ['rerollResult:doors:r2'] },
      { key: 'action:roll', face: 'rerollStygianWell', controls: ['featureRollSlots'] },
    ]);
  });

  it("holds a purchase's Travel Deal restock on its moment, after the purchase's own result", () => {
    const travelDealLine = { kind: 'worldShop', offer: {} };
    const actions = roomActions(
      [action('buy', 1), action('other', 2)],
      [
        {
          key: 'buy',
          reference: { kind: 'interactShopOffer' },
          traitOffer: { address: { kind: 'route', routeKey: 'Underworld' } },
          travelDealLine,
        },
        { key: 'other', reference: { kind: 'interactShopOffer' } },
      ],
    );
    const moments = roomMoments(roomTimelineSequence({ actions, doors }), actions, noControls);
    const purchase = moments.find((moment) => moment.key === 'action:buy')!;
    expect(purchase.controls.map((control) => control.kind)).toEqual(['traitOffer', 'travelDeal']);
    expect(purchase.controls[1]).toMatchObject({ line: travelDealLine });
    expect(moments.find((moment) => moment.key === 'action:other')!.controls).toEqual([]);
  });
});
