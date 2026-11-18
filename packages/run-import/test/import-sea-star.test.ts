import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord } from '../src/run-record';
import { projectFromRunRecord } from '../src/import';
import {
  fixture,
  describeEntry,
  seaStarDuplicates,
  expectReachesLastRoom,
  throughRoom,
} from './support/run-import';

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
