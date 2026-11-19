import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord, RunRecordWheel } from '../../src/run-record';
import { recordedEntryStates } from '../../src/conformance';
import { projectFromRunRecord } from '../../src/import';
import {
  fixture,
  describeEntry,
  occurrence,
  mismatchLines,
  throughRoom,
} from '../support/run-import';

// Each altered record ends at room 25, whose entry save still judges the rooms before it.
describe('run import of altered Surface victory ships', () => {
  const record = fixture('surface-victory');

  it("reports a mixed-side ship's sides as assumptions when every split leaves one exit state", () => {
    // As if O_Combat12's wheels had used one side each: the record no longer says which.
    const mixed: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 23
          ? {
              ...room,
              uses: {
                ...Object.fromEntries(
                  Object.entries(room.uses).filter(([name]) => name !== 'ShipsSteeringWheelRight'),
                ),
                ShipsSteeringWheelLeft: 1,
                ShipsSteeringWheelRight: 1,
              },
              wheels: room.wheels!.map(({ store, picked, offers }): RunRecordWheel => ({
                store,
                picked,
                ...(offers === undefined ? {} : { offers }),
              })),
            }
          : room,
      ),
    };
    const result = projectFromRunRecord(catalog, throughRoom(mixed, 24));
    // The splits differ in what the player did, so each wheel's side is an assumption.
    expect(
      result.report.entries
        .filter((entry) => entry.area === 'wheel' && entry.record?.roomIndex === 23)
        .map(describeEntry),
    ).toEqual([
      'assumption wheel r23 rewardWheel@O-r23 -> ReplaceRewardWheelPicked(O-r23)',
      'assumption wheel r23 rewardWheel@O-r23 -> ReplaceRewardWheelPicked(O-r23)',
    ]);
    // The saves accept the plan, as they accept the recorded sides.
    expect(mismatchLines(result.report)).toEqual([]);
    // The canonical split: the first wheel took the Left use.
    const ship = occurrence(result.project, 'O-r23').state;
    expect(ship.kind === 'shipCombat' && ship.wheels).toMatchObject({
      wheel1: {
        pickedOfferIndex: 1,
        offers: { offer1: { offer: { rewardType: 'RoomMoneyDrop' } } },
      },
      wheel2: {
        pickedOfferIndex: 2,
        offers: { offer2: { offer: { rewardType: 'WeaponUpgrade' } } },
      },
    });
  });

  it("stops at a mixed-side ship's first unread offer when its window never closes", () => {
    // As above, but O_Combat12's exit names a door the ship cannot offer: no entry save judges
    // the ship, so its search authors nothing past the first offer the record does not hold.
    const open: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 23
          ? {
              ...room,
              exit: 'F_Boss01',
              doors: room.doors.map((door) => ({ ...door, room: 'F_Boss01' })),
              uses: {
                ...Object.fromEntries(
                  Object.entries(room.uses).filter(([name]) => name !== 'ShipsSteeringWheelRight'),
                ),
                ShipsSteeringWheelLeft: 1,
                ShipsSteeringWheelRight: 1,
              },
              wheels: room.wheels!.map(({ store, picked, offers }): RunRecordWheel => ({
                store,
                picked,
                ...(offers === undefined ? {} : { offers }),
              })),
            }
          : room,
      ),
    };
    const result = projectFromRunRecord(catalog, throughRoom(open, 24));
    expect(result.kind === 'stopped' && result.stop).toMatchObject({
      code: 'rewardMissing',
      address: { kind: 'rewardWheelOffer', occurrenceId: 'O-r23' },
      record: { roomIndex: 23 },
    });
    expect(
      result.report.entries
        .filter((entry) => entry.area === 'wheel' && entry.record?.roomIndex === 23)
        .map((entry) => `${entry.reason} ${entry.address?.kind}`),
    ).toEqual(['stopped rewardWheelOffer']);
  });

  it('reports a wheel window whose saved stores no assignment reproduces', () => {
    // The game's RunProgress lost one more StackUpgrade across O_Combat12 than its two unpicked offers explain.
    const states = recordedEntryStates(record);
    const altered: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index !== 24) return room;
        const runProgress = { ...states[24]!.rewardStores.get('RunProgress') };
        runProgress['StackUpgrade'] = runProgress['StackUpgrade']! - 1;
        return {
          ...room,
          entry: {
            ...room.entry,
            rewardStores: { ...room.entry?.rewardStores, RunProgress: runProgress },
          },
        };
      }),
    };
    const result = projectFromRunRecord(catalog, throughRoom(altered, 24));
    // No sequence fits: the ship takes the closest, and its next entry save stops the plan there.
    expect(result.kind === 'stopped' && result.stop).toMatchObject({
      area: 'stores',
      code: 'entryMismatch',
      record: { roomIndex: 23 },
    });
    expect(mismatchLines(result.report).map((line) => line.split(':')[0])).toEqual([
      'stores r24 RunProgress',
    ]);
  });

  it('reports a recorded wheel conversion no pickup of the ship can take once its window closes', () => {
    // O_Combat07 records a second, one-offer wheel the plan's ship never rolls, so it has no pickup.
    const altered: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 21
          ? {
              ...room,
              conversions: { timePiece: 1 },
              wheels: [room.wheels![0]!, { ...room.wheels![0]!, offers: 1 }],
            }
          : room,
      ),
    };
    const result = projectFromRunRecord(catalog, throughRoom(altered, 24));
    expect(
      result.report.entries
        .filter((entry) => entry.area === 'conversion' && entry.record?.roomIndex === 21)
        .map(describeEntry),
    ).toEqual(['refused conversion r21 occurrence@O-r21']);
  });
});
