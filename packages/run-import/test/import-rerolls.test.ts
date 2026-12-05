import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import type { RunRecord } from '../src/run-record';
import { describeEntry, fixture, occurrence, throughRoom } from './support/run-import';

describe('run import of door, wheel, cage and Hub rerolls', () => {
  it('authors recorded Well and Pool rerolls unpinned, placing purchases and sales on the last', () => {
    const record = fixture('underworld-933-abandoned');
    const rooms = record.rooms.slice(0, 14);
    const { exit: _exit, ...last } = rooms[13]!;
    void _exit;
    const imported = projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['F'], dream: false },
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [...rooms.slice(0, 13), { ...last, spentRerolls: { WellShop: 1, SellTraits: 1 } }],
    });
    const postboss = occurrence(imported.project, 'F-r11:postboss');
    // The opening stock stays the initial roll; the record keeps no later roll's content.
    expect(postboss.stygianWell?.offerKeyBySlot.secondRight).toBe('TemporaryForcedSecretDoorTrait');
    expect(postboss.roomActions.order.slice(-4)).toEqual([
      { kind: 'rerollStygianWell', rerollId: 'r1' },
      { kind: 'rerollPurgingPool', rerollId: 'r1' },
      // Placed rows record the item content they act on.
      {
        kind: 'purchaseStygianWellOffer',
        generationKey: 'r1:secondRight',
        content: ['TemporaryForcedSecretDoorTrait'],
      },
      { kind: 'sellPurgingPoolTrait', slotKey: 'middle', rollKey: 'r1', content: ['CastNovaBoon'] },
    ]);
    expect(postboss.stygianWell?.rerollOfferKeyBySlot).toEqual({
      r1: { secondRight: 'TemporaryForcedSecretDoorTrait' },
    });
    expect(postboss.purgingPool?.rerollTraitKeyBySlot).toEqual({ r1: { middle: 'CastNovaBoon' } });
    expect(
      imported.report.entries
        .filter((entry) => entry.reason === 'assumption' && entry.record?.roomIndex === 13)
        .map(describeEntry),
    ).toEqual(
      expect.arrayContaining([
        'assumption well r13 roomFeature@F-r11:postboss',
        'assumption pool r13 roomFeature@F-r11:postboss',
      ]),
    );
  });

  describe('a Pool sale that left no gap in the recorded list', () => {
    // F_PostBoss01 of run 933 sold CastNovaBoon; here the list on leaving is full again, so the
    // recorder marks the sale with slot 4, past the three slots.
    const record = fixture('underworld-933-abandoned');
    const soldBeforeReroll = (rooms: RunRecord['rooms'], spentRerolls: Record<string, number>) =>
      rooms.map((room, index) =>
        index === 13 && room.pool !== undefined
          ? {
              ...room,
              pool: {
                ...room.pool,
                slots: [
                  room.pool.slots[0]!,
                  { slot: 2, name: 'HestiaSpecialBoon', rarity: 'Common', value: 100 },
                  room.pool.slots[1]!,
                ],
                soldSlots: [4],
              },
              spentRerolls,
            }
          : room,
      );

    it('sells from the initial list before the reroll, whose list the record keeps', () => {
      const rooms = record.rooms.slice(0, 14);
      const { exit: _exit, ...last } = rooms[13]!;
      void _exit;
      const imported = projectFromRunRecord(catalog, {
        ...record,
        route: { biomes: ['F'], dream: false },
        outcome: { kind: 'abandoned', endingRoom: last.name },
        rooms: soldBeforeReroll([...rooms.slice(0, 13), last], { SellTraits: 1 }),
      });
      const pool = occurrence(imported.project, 'F-r11:postboss');
      expect(pool.purgingPool?.traitKeyBySlot.right).toBe('CastNovaBoon');
      expect(pool.purgingPool?.rerollTraitKeyBySlot).toEqual({
        r1: {
          left: 'DemeterCastBoon',
          middle: 'HestiaSpecialBoon',
          right: 'ElementalBaseDamageBoon',
        },
      });
      expect(
        pool.roomActions.order.filter((reference) => reference.kind.includes('PurgingPool')),
      ).toEqual([
        { kind: 'sellPurgingPoolTrait', slotKey: 'right', content: ['CastNovaBoon'] },
        { kind: 'rerollPurgingPool', rerollId: 'r1' },
      ]);
    });

    it('stops at a sale no reroll explains', () => {
      const imported = projectFromRunRecord(catalog, {
        ...throughRoom(record, 13),
        rooms: soldBeforeReroll(throughRoom(record, 13).rooms, {}),
      });
      expect(imported.kind === 'stopped' && imported.stop).toMatchObject({
        area: 'pool',
        code: 'unexplainedSale',
        record: { roomIndex: 13 },
      });
    });
  });

  it('authors a press chain that returns to the shown reward as one move', () => {
    // The Dream run's H_Combat02 as if its untaken H_Combat07 door's third cage had been pressed
    // twice, back to the WeaponUpgrade it showed: the next entry save's stores lost one more
    // MaxManaDrop and WeaponUpgrade, and its pool two rerolls.
    const record = throughRoom(fixture('dream'), 34);
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === 34) return { ...room, rerolls: 2 };
        if (index !== 35 || room.entry === undefined) return room;
        const { MaxManaDrop: _lost, ...run } = room.entry.rewardStores?.['RunProgress'] ?? {};
        void _lost;
        return {
          ...room,
          entry: {
            ...room.entry,
            numRerolls: (room.entry.numRerolls ?? 0) - 2,
            rewardStores: {
              ...room.entry.rewardStores,
              RunProgress: { ...run, WeaponUpgrade: (run['WeaponUpgrade'] ?? 0) - 1 },
            },
          },
        };
      }),
    });
    expect(imported.kind).toBe('complete');
    const door = occurrence(imported.project, 'H-r34-d621199').state;
    expect(door.kind === 'fieldsCombat' ? door.cages['cage3']?.offer : undefined).toEqual({
      rewardType: 'WeaponUpgrade',
    });
    expect(door.kind === 'fieldsCombat' ? door.rerolledCages : undefined).toMatchObject({
      cage3: {
        results: { r1: { rewardType: 'MaxManaDrop' }, r2: { rewardType: 'WeaponUpgrade' } },
        pressId: 'r2',
      },
    });
  });

  it("authors a bought boon's rerolled final rows after a guessed earlier screen", () => {
    // The Dream run's O_PreBoss01 sold an Ares boon whose screen The Champions rerolled once.
    const imported = projectFromRunRecord(catalog, throughRoom(fixture('dream'), 30));
    expect(imported.kind).toBe('complete');
    const state = occurrence(imported.project, 'O-r30').state;
    expect(
      'shop' in state
        ? state.shop?.offers['Boon']?.reward?.traitOffersByAcquisitionRole['source']
        : undefined,
    ).toMatchObject({
      options: [
        { traitKey: 'AresSprintBoon', rarity: 'Common' },
        { traitKey: 'BloodDropRevengeBoon', rarity: 'Epic' },
        { traitKey: 'MissingHealthCritBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
      rerolledScreens: [expect.anything()],
    });
    expect(
      imported.report.entries
        .filter((entry) => entry.record?.roomIndex === 30)
        .filter((entry) => entry.area === 'traitOffer' || entry.area === 'reroll')
        .map(describeEntry),
    ).toEqual([
      'notInRecord reroll r30 traitOffer@O-r30:source -> ReplaceTraitOffer(O-r30 AresSprintBoon|BloodDropRevengeBoon|MissingHealthCritBoon#option1)',
    ]);
  });
});
