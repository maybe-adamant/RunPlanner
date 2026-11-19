import { describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord } from '../src/run-record';
import { projectFromRunRecord } from '../src/import';
import { searchRoomMoves, type RoomMoves } from '../src/room-moves';
import type { BeforeComposing, ComposedRoom } from './support/composed-rooms';
import {
  fixture,
  describeEntry,
  seaStarDuplicates,
  expectReachesLastRoom,
  throughRoom,
} from './support/run-import';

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

/** The plays a search found that its room's next entry save accepts and that do what the record counts. */
const fittingPlays = (search: RoomMoves) =>
  [
    ...new Set(
      search.leaves
        .filter((leaf) => leaf.accepted && leaf.counted)
        .map((leaf) => `${leaf.visible}|${leaf.exitState}`),
    ),
  ].sort();

describe('run import of Sea Star duplicates', () => {
  /** The Surface capture with Sea Star picked at O_MiniBoss01 and duplicates counted after it. */
  function surfaceWithSeaStar(): RunRecord {
    const record = fixture('surface');
    const rename = (name: string) =>
      name === 'EncounterStartOffenseBuffBoon' ? 'DoubleRewardBoon' : name;
    // Entry saves from O_MiniBoss01's next room on hold the pick under its new name.
    const saved = (room: RunRecord['rooms'][number], index: number) =>
      index <= 23 || room.entry?.traits === undefined
        ? room
        : {
            ...room,
            entry: {
              ...room.entry,
              traits: Object.fromEntries(
                Object.entries(room.entry.traits).map(([name, held]) => [rename(name), held]),
              ),
            },
          };
    return {
      ...record,
      rooms: record.rooms.map(saved).map((room, index) =>
        index === 23
          ? {
              ...room,
              traitScreens: room.traitScreens.map((screen) => ({
                ...screen,
                options: screen.options.map((option) => ({ ...option, name: rename(option.name) })),
              })),
              traits: {
                ...room.traits,
                acquired: room.traits.acquired.map((trait) => ({
                  ...trait,
                  name: rename(trait.name),
                })),
              },
            }
          : index === 24
            ? // A goldified pickup is never used, so the leftover use is another object's.
              { ...room, doubleRewards: 1, uses: { ...room.uses, MaxHealthDrop: 1 } }
            : index === 25
              ? { ...room, doubleRewards: 1 }
              : room,
      ),
    };
  }

  it("judges a room's sequences with its duplicates placed", () => {
    // O_Combat05 used its Max Health pickup twice: Sea Star duplicated it.
    const record = surfaceWithSeaStar();
    const duplicated: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 25 ? { ...room, uses: { ...room.uses, MaxHealthDrop: 2 } } : room,
      ),
    };
    const imported = projectFromRunRecord(catalog, throughRoom(duplicated, 25));
    expect(seaStarDuplicates(imported.project, 'O-r25')).toMatchObject([
      { offer: { rewardType: 'MaxHealthDrop' } },
    ]);
    expect(imported.report.rooms?.[25]?.verdict).toBe('accepted');
    // A sequence fits with the duplicate placed: no stand-in is assumed.
    expect(
      imported.report.entries
        .filter(
          (entry) =>
            entry.record?.roomIndex === 25 && entry.area !== 'menace' && entry.area !== 'encounter',
        )
        .map(describeEntry),
    ).toEqual([]);
  });

  it("finds the same fitting plays without Sea Star's symmetry prunes", () => {
    // Taking each duplicate right after its pickup, and copying standing pickups in one order
    // on one row of each object, only drops other orders of the same plays.
    const record = surfaceWithSeaStar();
    const duplicated: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 25 ? { ...room, uses: { ...room.uses, MaxHealthDrop: 2 } } : room,
      ),
    };
    const searches: { pruned?: RoomMoves; unpruned?: RoomMoves } = {};
    observed.before.current = (context, roomIndex) => {
      if (roomIndex !== 25) return;
      searches.pruned = context.probe(() => searchRoomMoves(context, roomIndex));
      searches.unpruned = context.probe(() =>
        searchRoomMoves(context, roomIndex, { copySymmetry: false }),
      );
    };
    try {
      projectFromRunRecord(catalog, throughRoom(duplicated, 25));
    } finally {
      observed.before.current = undefined;
    }
    const pruned = fittingPlays(searches.pruned!);
    expect(pruned.length).toBeGreaterThan(0);
    expect(fittingPlays(searches.unpruned!)).toEqual(pruned);
    expect(searches.unpruned!.capped).toBe(false);
    expect(searches.unpruned!.nodes).toBeGreaterThan(searches.pruned!.nodes);
  });

  /**
   * The Surface capture with Sea Star picked at O_MiniBoss01 and Buried Treasure at
   * O_Devotion01, where Sea Star copied its small gold and one of its two tiny golds.
   */
  function surfaceWithBuriedTreasure(): RunRecord {
    const original = fixture('surface');
    const record = surfaceWithSeaStar();
    const rename = (name: string) =>
      name === 'FocusDamageShaveBoon' ? 'RoomRewardBonusBoon' : name;
    const renamed = <T extends { readonly name: string }>(entry: T): T => ({
      ...entry,
      name: rename(entry.name),
    });
    return {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 24 || index === 25
          ? // Their uses and copies as recorded; their saves hold Sea Star by name.
            {
              ...original.rooms[index]!,
              ...(room.entry === undefined ? {} : { entry: room.entry }),
            }
          : index < 26
            ? room
            : {
                ...room,
                traitScreens: room.traitScreens.map((screen) => ({
                  ...screen,
                  options: screen.options.map(renamed),
                })),
                traits: {
                  ...room.traits,
                  acquired: room.traits.acquired.map(renamed),
                  upgraded: room.traits.upgraded.map(renamed),
                },
                ...(room.entry?.traits === undefined
                  ? {}
                  : {
                      entry: {
                        ...room.entry,
                        traits: Object.fromEntries(
                          Object.entries(room.entry.traits).map(([name, held]) => [
                            rename(name),
                            held,
                          ]),
                        ),
                      },
                    }),
                ...(index === 26
                  ? {
                      uses: {
                        ...room.uses,
                        RoomMoneySmallDrop: 2,
                        RoomMoneyTinyDrop: 3,
                        HealDropMinor: 2,
                        MetaCurrencyDrop: 1,
                      },
                      doubleRewards: 2,
                    }
                  : {}),
              },
      ),
    };
  }

  it("keeps a room's fitting plays under Sea Star's symmetry prunes", () => {
    const searches: { pruned?: RoomMoves; unpruned?: RoomMoves } = {};
    observed.before.current = (context, roomIndex) => {
      if (roomIndex !== 26) return;
      searches.pruned = context.probe(() => searchRoomMoves(context, roomIndex));
      searches.unpruned = context.probe(() =>
        searchRoomMoves(context, roomIndex, { copySymmetry: false }),
      );
    };
    let imported;
    try {
      imported = projectFromRunRecord(catalog, throughRoom(surfaceWithBuriedTreasure(), 26));
    } finally {
      observed.before.current = undefined;
    }
    expect(
      seaStarDuplicates(imported.project, 'O-r26')
        .map((entry) => entry.offer.rewardType)
        .sort(),
    ).toEqual(['RoomMoneySmallDrop', 'RoomMoneyTinyDrop']);
    const pruned = fittingPlays(searches.pruned!);
    expect(pruned.length).toBeGreaterThan(0);
    expect(fittingPlays(searches.unpruned!)).toEqual(expect.arrayContaining(pruned));
    expect(searches.unpruned!.capped).toBe(false);
    // What the prunes drop differs from a kept play only in which of the two tiny golds was
    // copied, a fact no save holds.
    const plays = (search: RoomMoves) =>
      search.leaves
        .filter((leaf) => leaf.accepted && leaf.counted)
        .map((leaf) => `${leaf.copyFree}|${leaf.exitState}`);
    expect(new Set(plays(searches.unpruned!))).toEqual(new Set(plays(searches.pruned!)));
  });

  it('leaves a duplicate unplaced where no duplicable pickup takes a leftover use', () => {
    const imported = projectFromRunRecord(catalog, surfaceWithSeaStar());
    expectReachesLastRoom(imported);
    // O_Reprieve01 shows a leftover Max Health use, but its Magick reward was turned to Gold, so
    // Sea Star has no pickup to duplicate; O_Combat05 used nothing more than the plan collects.
    expect(seaStarDuplicates(imported.project, 'O-r24')).toEqual([]);
    expect(
      imported.report.entries
        .filter((entry) => entry.area === 'reward' && (entry.record?.roomIndex ?? 0) >= 24)
        .map(describeEntry),
    ).toEqual([
      'notInRecord reward r24 occurrence@O-r24',
      'notInRecord reward r25 occurrence@O-r25',
    ]);
  });
});
