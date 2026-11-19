import { beforeAll, describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { searchRoomMoves, type RoomMoves } from '../src/room-moves';
import type { BeforeComposing, ComposedRoom } from './support/composed-rooms';
import { fixture, occurrence, occurrenceOf, throughRoom } from './support/run-import';

const observed = vi.hoisted(() => ({
  rooms: [] as ComposedRoom[],
  before: {} as { current?: BeforeComposing | undefined },
}));
vi.mock('../src/room-moves', async (original) =>
  (await import('./support/composed-rooms')).observeComposedRooms(
    await original(),
    observed.rooms,
    observed.before,
  ),
);

describe('run import of Fields cages', () => {
  const BRIDGE = 28;
  const UNTAKEN = 'H-r28-d565616';
  let imported: RunImport;

  beforeAll(() => {
    // The Bridge's untaken door as a record shows it when a store refilled: no cages attributed.
    const record = fixture('underworld-1010');
    imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === BRIDGE
          ? {
              ...room,
              doors: room.doors.map((door) => {
                const { cageRewards, ...rest } = door;
                return cageRewards === undefined ? door : rest;
              }),
            }
          : room,
      ),
    });
  });

  it("takes an untaken door's cages the stores lost across its room", () => {
    const state = occurrence(imported.project, UNTAKEN).state;
    expect(
      state.kind === 'fieldsCombat'
        ? Object.values(state.cages)
            .flatMap((cage) => (cage === null ? [] : [cage.offer.rewardType]))
            .sort()
        : [],
    ).toEqual(['HermesUpgrade', 'MaxHealthDrop', 'MaxManaDrop']);
    expect(
      imported.report.entries.filter((entry) => occurrenceOf(entry.address) === UNTAKEN),
    ).toEqual([]);
    const bridge = imported.report.rooms![BRIDGE]!;
    expect(bridge.verdict !== 'unchecked' && bridge.introduced).toEqual([]);
  });

  it("searches one slot order of an untaken door's recorded cages, and reports the others", () => {
    // 1010's Bridge records its untaken door's three cage rewards, all of other types; no save
    // shows their slots, so each slot order reaches one state and only the first is searched.
    let search: RoomMoves | undefined;
    observed.before.current = (context, roomIndex) => {
      if (roomIndex === BRIDGE) search = context.probe(() => searchRoomMoves(context, roomIndex));
    };
    let bridge: RunImport;
    try {
      bridge = projectFromRunRecord(catalog, throughRoom(fixture('underworld-1010'), BRIDGE));
    } finally {
      observed.before.current = undefined;
    }
    const drawn = search!.leaves.map((leaf) =>
      leaf.steps.flatMap((step) =>
        step.op === 'apply' && step.cage?.occurrenceId === UNTAKEN ? [step.cage.command] : [],
      ),
    );
    const multisets = drawn.map((cages) =>
      JSON.stringify(cages.map((cage) => JSON.stringify(cage.value)).sort()),
    );
    const slotOrders = drawn.map((cages) =>
      JSON.stringify(cages.map((cage) => JSON.stringify(cage)).sort()),
    );
    expect(multisets.length).toBeGreaterThan(0);
    // Each multiset of draws is judged in one slot order.
    for (const multiset of new Set(multisets))
      expect(new Set(slotOrders.filter((_, index) => multisets[index] === multiset)).size).toBe(1);
    expect([...search!.reslotted.values()].some((doors) => doors.has(UNTAKEN))).toBe(true);
    // The slots no save shows stay an assumption.
    expect(
      bridge.report.entries.filter(
        (entry) => entry.area === 'fields' && occurrenceOf(entry.address) === UNTAKEN,
      ),
    ).toMatchObject([{ reason: 'assumption' }]);
    expect(bridge.report.rooms![BRIDGE]).toMatchObject({ verdict: 'accepted' });
  });

  it('takes the twin door to the entered room whose draws the next entry save accepts', () => {
    // The capture's Bridge offers two doors to H_Combat07 that no saved fact tells apart; only
    // with the second in native order taken can the other's cages be drawn before the refill.
    const capture = projectFromRunRecord(catalog, throughRoom(fixture('underworld'), BRIDGE));
    const untaken = occurrence(capture.project, 'H-r28-d565616').state;
    expect(untaken.kind === 'fieldsCombat' && Object.values(untaken.cages).length).toBe(3);
    expect(
      capture.project.route.biomes
        .flatMap((biome) => biome.topology?.occurrences ?? [])
        .some((entry) => entry.occurrenceId === 'H-r28-d564300'),
    ).toBe(false);
    expect(capture.report.rooms![BRIDGE]).toMatchObject({ verdict: 'accepted' });
  });
});
