import { beforeAll, describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { searchRoomMoves, type RoomMoves } from '../src/room-moves';
import type { RunRecord, RunRecordRoom } from '../src/run-record';
import type { BeforeComposing, ComposedRoom } from './support/composed-rooms';
import {
  describeEntry,
  fixture,
  occurrence,
  occurrenceOf,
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
    const capture = projectFromRunRecord(catalog, fixture('underworld'));
    const untaken = occurrence(capture.project, 'H-r28-d565616').state;
    expect(untaken.kind === 'fieldsCombat' && Object.values(untaken.cages).length).toBe(3);
    expect(
      capture.project.route.biomes
        .flatMap((biome) => biome.topology?.occurrences ?? [])
        .some((entry) => entry.occurrenceId === 'H-r28-d564300'),
    ).toBe(false);
    expect(capture.report.rooms![BRIDGE]).toMatchObject({ verdict: 'accepted' });
  });

  /**
   * The 1010 capture through its first Fields room, which converts its left-behind
   * Bone optional reward with an Artificer use moved from F_Combat22 and picks the
   * replacement Magick up; its untaken door's cages are unattributed. F_Combat22's
   * Nectar then stays, raising its one boon a level.
   */
  function fieldsArtificer(): RunRecord {
    const record = fixture('underworld-1010');
    const NECTAR = 3;
    const rooms = record.rooms.slice(0, FIELDS + 2).map((room, index) => {
      if (index === NECTAR) {
        const { conversions: _moved, ...rest } = room;
        void _moved;
        const worldTime = room.traits.acquired[0]!.worldTime;
        return {
          ...rest,
          uses: { ErebusExitDoor: 1, GiftDrop: 1 },
          traits: {
            acquired: [],
            removed: [],
            upgraded: [
              {
                name: 'FocusLightningBoon',
                from: { rarity: 'Rare' },
                to: { rarity: 'Rare', level: 2 },
                ...(worldTime === undefined ? {} : { worldTime }),
              },
            ],
          },
        };
      }
      if (index === NECTAR + 1) {
        const entry = room.entry!;
        return {
          ...room,
          traits: {
            ...room.traits,
            upgraded: room.traits.upgraded.map((upgrade) =>
              upgrade.name === 'FocusLightningBoon'
                ? {
                    ...upgrade,
                    from: { rarity: 'Rare', level: 2 },
                    to: { rarity: 'Rare', level: 3 },
                  }
                : upgrade,
            ),
          },
          entry: {
            ...entry,
            traits: { FocusLightningBoon: { rarity: 'Rare', level: 2 } },
          },
        };
      }
      if (index === NECTAR + 2)
        return {
          ...room,
          entry: {
            ...room.entry!,
            traits: { ...room.entry!.traits, FocusLightningBoon: { rarity: 'Rare', level: 3 } },
          },
        };
      if (index === FIELDS)
        return {
          ...room,
          conversions: { artificer: 1 },
          uses: { ...room.uses, MaxManaDrop: 1 },
          fields: {
            ...room.fields!,
            optionalRewards: room.fields!.optionalRewards.map((entry) =>
              entry.reward === 'MetaCardPointsCommonDrop' ? { ...entry, collected: true } : entry,
            ),
          },
          doors: room.doors.map((door) => ({
            door: door.door,
            room: door.room,
            ...(door.reward === undefined ? {} : { reward: door.reward }),
          })),
        };
      if (index === FIELDS + 1) {
        const { exit: _exit, ...last } = room;
        void _exit;
        return { ...last, doors: [] };
      }
      return room;
    });
    // Until the Fields room, the moved use stays unspent and RunProgress keeps the Magick its
    // replacement drew: a refill keeps a leftover.
    const unspent = rooms.map((room, index) => {
      const entry = room.entry;
      if (index <= NECTAR || index > FIELDS || entry === undefined) return room;
      const stores = entry.rewardStores?.['RunProgress'];
      return {
        ...room,
        entry: {
          ...entry,
          ...(entry.metaConversionUses === undefined
            ? {}
            : { metaConversionUses: entry.metaConversionUses - 1 }),
          ...(stores === undefined
            ? {}
            : {
                rewardStores: {
                  ...entry.rewardStores,
                  RunProgress: { ...stores, MaxManaDrop: (stores['MaxManaDrop'] ?? 0) + 1 },
                },
              }),
        },
      };
    });
    return {
      ...record,
      outcome: { kind: 'abandoned', endingRoom: 'H_MiniBoss01' },
      rooms: unspent,
    };
  }
  const FIELDS = 26;

  it("searches a Fields room's Artificer replacement with its untaken door's cages", () => {
    // The window lost two Magick and a Gold beyond the MiniBoss door's boon: the replacement
    // the room's uses name takes one Magick, the untaken cages the rest.
    const converted = projectFromRunRecord(catalog, fieldsArtificer());
    // The run was abandoned in the next room, so the plan ends after the Fields room.
    expect(converted).toMatchObject({
      kind: 'complete',
      report: { end: { cause: 'abandoned', record: { roomIndex: FIELDS } } },
    });
    const fields = occurrence(converted.project, 'H-r26');
    expect(
      fields.state.kind === 'fieldsCombat' &&
        fields.state.optionalRewards['optional2']?.dispositionByAcquisitionRole,
    ).toEqual({ self: { kind: 'artificer' } });
    expect(
      Object.values(fields.acquisitionSites ?? {}).flatMap((site) =>
        Object.values(site.pickupEntries ?? {}).map((entry) => entry?.offer),
      ),
    ).toEqual([{ rewardType: 'MaxManaDrop' }]);
    const untaken = occurrence(converted.project, 'H-r26-d564448').state;
    expect(
      untaken.kind === 'fieldsCombat'
        ? Object.values(untaken.cages)
            .flatMap((cage) => (cage === null ? [] : [cage.offer.rewardType]))
            .sort()
        : [],
    ).toEqual(['MaxManaDrop', 'RoomMoneyDrop']);
    expect(
      converted.report.entries.filter(
        (entry) =>
          entry.record?.roomIndex === FIELDS &&
          (entry.area === 'conversion' || occurrenceOf(entry.address) === 'H-r26-d564448'),
      ),
    ).toEqual([]);
    for (const roomIndex of [3, 4, FIELDS])
      expect(converted.report.rooms![roomIndex]).toMatchObject({
        verdict: 'accepted',
        introduced: [],
      });
  });
  it("tries each of a Fields room's recorded Artificer uses in turn", () => {
    // As if the room recorded a second Artificer: the first converts the left-behind Bone reward
    // as before; no other pickup the uses leave unexplained takes the second, which is refused.
    const record = fieldsArtificer();
    const twice: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === FIELDS ? { ...room, conversions: { artificer: 2 } } : room,
      ),
    };
    const converted = projectFromRunRecord(catalog, twice);
    const fields = occurrence(converted.project, 'H-r26');
    expect(
      fields.state.kind === 'fieldsCombat' &&
        fields.state.optionalRewards['optional2']?.dispositionByAcquisitionRole,
    ).toEqual({ self: { kind: 'artificer' } });
    expect(
      converted.report.entries
        .filter((entry) => entry.record?.roomIndex === FIELDS && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual(['refused conversion r26 occurrence@H-r26']);
  });

  // Research: no fixture can carry this chain. The search that pins a replacement the record
  // never names runs only in 1010 (`fieldsArtificer`), where F's Judgment grants Door Reroll,
  // The Fates and The Champions, which unfate the run and refuse the Time Piece at G's rack;
  // replacing them strands the run's recorded rerolls. The capture spends its Artificer in F.
  it.skip("turns an Artificer's replacement of an optional reward to Gold by the room's Time Piece", () => {
    const record = fieldsArtificer();
    const goldified: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === G_POSTBOSS)
          return { ...room, keepsakeSwap: { ...room.keepsakeSwap!, to: 'GoldifyKeepsake' } };
        const held =
          index > G_POSTBOSS
            ? withKeepsake(room, 'AthenaEncounterKeepsake', 'GoldifyKeepsake')
            : room;
        if (index !== FIELDS) return held;
        const { MaxManaDrop: _goldified, ...uses } = held.uses;
        void _goldified;
        return { ...held, conversions: { artificer: 1, timePiece: 1 }, uses };
      }),
    };
    const fields = occurrence(projectFromRunRecord(catalog, goldified).project, 'H-r26');
    expect(
      Object.values(fields.acquisitionSites ?? {}).flatMap((site) =>
        Object.values(site.pickupEntries ?? {}).map((entry) => [
          entry?.offer,
          entry?.dispositionByAcquisitionRole,
        ]),
      ),
    ).toEqual([[{ rewardType: 'MaxManaDrop' }, { self: { kind: 'timePiece' } }]]);
  });
  const G_POSTBOSS = 24;

  /** A record room as if `keepsake` were held on entry in place of `replaced`. */
  const withKeepsake = (room: RunRecordRoom, replaced: string, keepsake: string): RunRecordRoom => {
    const entry = room.entry;
    if (entry === undefined) return room;
    const { [replaced]: held, ...traits } = entry.traits ?? {};
    return {
      ...room,
      entry: {
        ...entry,
        keepsake,
        ...(entry.traits === undefined
          ? {}
          : { traits: held === undefined ? entry.traits : { ...traits, [keepsake]: held } }),
      },
    };
  };

  /**
   * The Underworld capture as if F's rack had taken the Time Piece, held through its first
   * Fields room, H_Combat15, which `edit` changes.
   */
  function timePieceFields(edit: (room: RunRecordRoom) => RunRecordRoom): RunRecord {
    const record = fixture('underworld');
    return {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === F_POSTBOSS)
          return { ...room, keepsakeSwap: { ...room.keepsakeSwap!, to: 'GoldifyKeepsake' } };
        const held =
          index > F_POSTBOSS
            ? withKeepsake(room, 'RandomBlessingKeepsake', 'GoldifyKeepsake')
            : room;
        return index === CAPTURE_FIELDS ? edit(held) : held;
      }),
    };
  }
  const F_POSTBOSS = 13;
  const CAPTURE_FIELDS = 26;
  /** Each Fields reward's conversion, cages then optional rewards by slot. */
  const fieldsDispositions = (imported: RunImport) => {
    const state = occurrence(imported.project, 'H-r26').state;
    return state.kind === 'fieldsCombat'
      ? [...Object.values(state.cages), ...Object.values(state.optionalRewards)].flatMap(
          (reward) =>
            reward === null
              ? []
              : [
                  `${reward.offer.rewardType} ${Object.values(reward.dispositionByAcquisitionRole)
                    .map(({ kind }) => kind)
                    .join(',')}`,
                ],
        )
      : [];
  };
  const fieldsConversionEntries = (imported: RunImport) =>
    imported.report.entries
      .filter((entry) => entry.record?.roomIndex === CAPTURE_FIELDS && entry.area === 'conversion')
      .map(describeEntry);

  it('reports a Time Piece on a Fields cage refused where the next entry save still holds its boon', () => {
    // H_Combat15's Hermes cage as if turned to Gold: no use shows it, but the saves still hold
    // its Hermes boon, so the save accepts the cage taken and the Time Piece is reported.
    const imported = projectFromRunRecord(
      catalog,
      timePieceFields((room) => {
        const { HermesUpgrade: _goldified, ...uses } = room.uses;
        void _goldified;
        return { ...room, conversions: { timePiece: 1 }, uses };
      }),
    );
    expect(fieldsDispositions(imported)).toEqual([
      'WeaponUpgrade normal',
      'HermesUpgrade normal',
      'MaxManaDropSmall normal',
      'MetaCardPointsCommonDrop normal',
    ]);
    expect(fieldsConversionEntries(imported)).toEqual(['refused conversion r26 occurrence@H-r26']);
  });

  it('never converts an optional reward the run left in the room', () => {
    // Every cage's use is recorded and both optional rewards stayed listed: the Time Piece has
    // nothing to take.
    const imported = projectFromRunRecord(
      catalog,
      timePieceFields((room) => ({ ...room, conversions: { timePiece: 1 } })),
    );
    expect(fieldsDispositions(imported)).toEqual([
      'WeaponUpgrade normal',
      'HermesUpgrade normal',
      'MaxManaDropSmall normal',
      'MetaCardPointsCommonDrop normal',
    ]);
    expect(fieldsConversionEntries(imported)).toEqual(['refused conversion r26 occurrence@H-r26']);
  });
});
