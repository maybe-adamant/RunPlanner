import { describe, expect, it } from 'vitest';

import type { RoomActionReference } from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import type { RunRecord } from '../src/run-record';
import { describeEntry, fixture, occurrence, throughRoom } from './support/run-import';

describe('run import of door, wheel, cage and Hub rerolls', () => {
  describe('a Well rerolled in the room search', () => {
    // The Dream run's room as if its Well had been rerolled once and TemporaryMoveSpeedTrait,
    // which the opening stock did not hold, bought from the reroll at `worldTime`.
    const withWellReroll = (
      record: RunRecord,
      roomIndex: number,
      worldTime: number,
    ): RunRecord => ({
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === roomIndex)
          return {
            ...room,
            spentRerolls: { ...room.spentRerolls, WellShop: 1 },
            store: { ...room.store!, unstockedPurchases: ['TemporaryMoveSpeedTrait'] },
            traits: {
              ...room.traits,
              acquired: [
                ...room.traits.acquired,
                { name: 'TemporaryMoveSpeedTrait', worldTime, remainingUses: 8 },
              ],
            },
          };
        if (index !== roomIndex + 1 || room.entry === undefined) return room;
        return {
          ...room,
          entry: {
            ...room.entry,
            numRerolls: (room.entry.numRerolls ?? 0) - 1,
            wellShopPurchases: { ...room.entry.wellShopPurchases, TemporaryMoveSpeedTrait: 1 },
            traits: { ...room.entry.traits, TemporaryMoveSpeedTrait: { remainingUses: 8 } },
          },
        };
      }),
    });
    const wellRows = (references: readonly RoomActionReference[]) =>
      references.filter((reference) => reference.kind.includes('StygianWell'));

    it('buys from the opening stock before the reroll and from the reroll after it', () => {
      // Dream_PostBoss03 bought TemporaryImprovedSecondaryTrait from its opening stock.
      const imported = projectFromRunRecord(
        catalog,
        withWellReroll(throughRoom(fixture('dream'), 32), 32, 792),
      );
      expect(imported.report.rooms?.[32]?.verdict).toBe('accepted');
      const postboss = occurrence(imported.project, 'O-r30:postboss');
      expect(wellRows(postboss.roomActions.order)).toEqual([
        {
          kind: 'purchaseStygianWellOffer',
          generationKey: 'initial:secondRight',
          content: ['TemporaryImprovedSecondaryTrait'],
        },
        { kind: 'rerollStygianWell', rerollId: 'r1' },
        {
          kind: 'purchaseStygianWellOffer',
          generationKey: 'r1:secondLeft',
          content: ['TemporaryMoveSpeedTrait'],
        },
      ]);
      // The reroll's unbought slots keep their draws, which the record does not name.
      expect(
        imported.report.entries
          .filter((entry) => entry.area === 'well' && entry.record?.roomIndex === 32)
          .map(describeEntry),
      ).toEqual([
        'notInRecord well r32 roomFeature@O-r30:postboss -> InsertStygianWellReroll(O-r30:postboss)',
      ]);
    });

    it("uses a Fields room's Well once its cages are collected", () => {
      // H_Combat11's second cage granted LobAmmoMagnetismTrait before the Well's purchase.
      const imported = projectFromRunRecord(
        catalog,
        withWellReroll(throughRoom(fixture('dream'), 37), 37, 920),
      );
      expect(imported.report.rooms?.[37]?.verdict).toBe('accepted');
      const order = occurrence(imported.project, 'H-r37').roomActions.order;
      const lastCage = order.findLastIndex((reference) => reference.kind === 'completeFieldsCage');
      const firstWell = order.findIndex((reference) => reference.kind.includes('StygianWell'));
      expect(firstWell).toBeGreaterThan(lastCage);
      expect(wellRows(order)).toEqual([
        { kind: 'rerollStygianWell', rerollId: 'r1' },
        {
          kind: 'purchaseStygianWellOffer',
          generationKey: 'r1:secondLeft',
          content: ['TemporaryMoveSpeedTrait'],
        },
      ]);
    });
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

    it('sells from the initial list, placing no reroll the engine does not offer', () => {
      // Run 933 holds no card enabling Pool rerolls: the recorded one stays undone and reported.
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
      expect(
        pool.roomActions.order.filter((reference) => reference.kind.includes('PurgingPool')),
      ).toEqual([{ kind: 'sellPurgingPoolTrait', slotKey: 'right', content: ['CastNovaBoon'] }]);
      expect(
        imported.report.entries
          .filter((entry) => entry.area === 'pool' && entry.record?.roomIndex === 13)
          .map(describeEntry),
      ).toEqual(['assumption pool r13 occurrence@F-r11:postboss']);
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
