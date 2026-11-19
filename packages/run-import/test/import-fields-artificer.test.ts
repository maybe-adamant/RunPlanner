import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import type { RunRecord } from '../src/run-record';
import {
  describeEntry,
  fixture,
  occurrence,
  occurrenceOf,
  withKeepsake,
} from './support/run-import';

describe('run import of Artificer uses in a Fields room', () => {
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
    // Converted once the doors are open, after the last cage reward: its replacement is
    // optional and draws after the untaken door's cages.
    const order = fields.roomActions.order.map((reference) =>
      reference.kind === 'interactLocalReward' ? reference.slotKey : reference.kind,
    );
    expect(order.slice(order.indexOf('cage2') + 1)).toEqual([
      'optional1',
      'optional2',
      'interactAcquisitionEntry',
    ]);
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
});
