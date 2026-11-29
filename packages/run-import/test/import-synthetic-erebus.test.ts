import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord } from '../src/run-record';
import { projectFromRunRecord } from '../src/import';
import {
  fixture,
  describeEntry,
  occurrence,
  reward,
  throughRoom,
  mismatchLines,
} from './support/run-import';

describe('run import of synthetic Erebus variants', () => {
  /** Erebus through its PostBoss, its Pool sale unexplained by any lost trait. */
  function erebusWithUnexplainedSale(): RunRecord {
    const record = throughRoom(fixture('underworld-933-abandoned'), 13);
    return {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 13 ? { ...room, traits: { ...room.traits, removed: ['WetState'] } } : room,
      ),
    };
  }

  /** Erebus through its PostBoss, with saved Chaos values outside their domains. */
  function erebusWithOffDomainRolls(): RunRecord {
    const record = fixture('underworld-1049');
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      rooms: record.rooms.slice(0, 14).map((room, index) =>
        index === 3
          ? {
              ...room,
              traits: {
                ...room.traits,
                acquired: room.traits.acquired.map((trait) =>
                  trait.name === 'ChaosPrimaryAttackCurse'
                    ? {
                        ...trait,
                        savedValues: {
                          'DamageOnFireWeapons.Damage': 40,
                          'OnExpire.TraitData.AddOutgoingDamageModifiers.ValidWeaponMultiplier': 9,
                        },
                      }
                    : trait,
                ),
              },
            }
          : room,
      ),
    };
  }

  it('refuses saved Chaos values outside their domains for the defaults', () => {
    const imported = projectFromRunRecord(catalog, erebusWithOffDomainRolls());
    expect(reward(imported.project, 'F-r3').traitOffersByAcquisitionRole['self']).toMatchObject({
      blessingKey: 'ChaosSpecialBlessing',
      selectedCurseValues: { selfDamage: 5 },
      blessingValues: { damageBonus: 0.45 },
    });
    expect(
      imported.report.entries
        .filter((entry) => entry.record?.roomIndex === 3 && entry.area === 'traitOffer')
        .map(describeEntry),
    ).toEqual([
      'notInRecord traitOffer r3 traitOffer@F-r3:self -> ReplaceTraitOffer(F-r3 chaos)',
      'refused traitOffer r3 traitOffer@F-r3:self -> ReplaceTraitOffer(F-r3 chaos)',
    ]);
  });

  // A Pool room grants no trait, so a sale its lost traits do not explain is a real break.
  it('stops at a Pool sale no lost trait explains, its slot unsold with its draw', () => {
    const imported = projectFromRunRecord(catalog, erebusWithUnexplainedSale());
    expect(imported.kind === 'stopped' && imported.stop).toMatchObject({
      area: 'pool',
      code: 'unexplainedSale',
      record: { roomIndex: 13 },
    });
    const pool = occurrence(imported.project, 'F-r11:postboss');
    expect(pool.purgingPool?.traitKeyBySlot['middle']).not.toBeNull();
    expect(
      pool.roomActions.order.filter((action) => action.kind === 'sellPurgingPoolTrait'),
    ).toEqual([]);
  });

  /**
   * Synthetic: Erebus through its PostBoss with the Time Piece in place of
   * Jeweled Pom, and F_Combat09's Pom, which the Artificer drew from its
   * Bones, turned to Gold by the Time Piece. The saves lose Jeweled Pom's
   * boon and its three levels on later boons, the Pom's level, and one Time
   * Piece charge from the next save on; the stores still lose the Pom's draw.
   */
  function erebusWithGoldifiedReplacement(): RunRecord {
    const record = fixture('underworld-933');
    const boosted = new Set([
      'ApolloSprintBoon',
      'PoseidonWeaponBoon',
      'PoseidonStatusBoon',
      'ApolloRetaliateBoon',
    ]);
    const drop = (name: string, index: number) =>
      (boosted.has(name) ? 3 : 0) + (name === 'ApolloSprintBoon' && index > 1 ? 1 : 0);
    const lowered = <Row extends { readonly level?: number }>(row: Row, by: number): Row =>
      row.level === undefined || by === 0 ? row : { ...row, level: row.level - by };
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      loadout: {
        ...record.loadout,
        keepsake: { name: 'GoldifyKeepsake', rarity: 'Epic' },
        startingTraits: [],
      },
      rooms: record.rooms.slice(0, 14).map((room, index) => {
        const traits = index === 1 ? { ...room.traits, upgraded: [] } : room.traits;
        const held =
          room.entry === undefined
            ? undefined
            : Object.fromEntries(
                Object.entries(room.entry.traits ?? {})
                  .filter(
                    ([name]) =>
                      name !== 'HadesAndPersephoneKeepsake' && name !== 'HadesChronosDebuffBoon',
                  )
                  .map(([name, row]) => [name, lowered(row, drop(name, index))]),
              );
        return {
          ...room,
          ...(index === 1
            ? {
                conversions: { artificer: 1, timePiece: 1 },
                uses: { ErebusExitDoor: 4 },
                traitScreens: [],
              }
            : {}),
          traits: {
            ...traits,
            acquired: traits.acquired.map((row) => lowered(row, drop(row.name, index))),
            upgraded: traits.upgraded.map((row) => ({
              ...row,
              from: lowered(row.from, drop(row.name, index)),
              to: lowered(row.to, drop(row.name, index)),
            })),
          },
          ...(room.entry === undefined
            ? {}
            : {
                entry: {
                  ...room.entry,
                  keepsake: 'GoldifyKeepsake',
                  traits: {
                    ...held,
                    GoldifyKeepsake: { rarity: 'Epic', boonConversionUses: index <= 1 ? 4 : 3 },
                  },
                },
              }),
        };
      }),
    };
  }

  it("recovers an Artificer replacement turned to Gold from the stores' draw", () => {
    const imported = projectFromRunRecord(catalog, erebusWithGoldifiedReplacement());
    expect(imported.kind).toBe('complete');
    expect(reward(imported.project, 'F-r1').dispositionByAcquisitionRole['self']).toEqual({
      kind: 'artificer',
    });
    const [replacement] = Object.values(
      occurrence(imported.project, 'F-r1').acquisitionSites ?? {},
    ).flatMap((site) => Object.values(site.pickupEntries ?? {}));
    expect(replacement).toMatchObject({
      offer: { rewardType: 'StackUpgrade' },
      dispositionByAcquisitionRole: { self: { kind: 'timePiece' } },
    });
    expect(
      imported.report.entries.filter(
        (entry) => entry.record?.roomIndex === 1 && entry.area === 'conversion',
      ),
    ).toEqual([]);
    // Every save, its Time Piece charges and stores included, agrees with the plan.
    expect(mismatchLines(imported.report)).toEqual([]);
    // The last room has no later save to judge it.
    expect(
      imported.report.rooms?.slice(0, -1).filter((room) => room.verdict !== 'accepted'),
    ).toEqual([]);
  });

  it('refuses the Time Piece on an Artificer replacement whose window never closes', () => {
    // The run ends in F_Combat09: no entry save follows to name the replacement's draw, so
    // the plan ends before the room and its two conversions are reported unplaced.
    const record = erebusWithGoldifiedReplacement();
    const { exit: _exit, ...last } = record.rooms[1]!;
    void _exit;
    const imported = projectFromRunRecord(catalog, {
      ...record,
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [record.rooms[0]!, last],
    });
    expect(
      imported.report.entries
        .filter((entry) => entry.record?.roomIndex === 1 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual(['notInRecord conversion r1 -']);
    expect(imported.report.end).toEqual({ cause: 'abandoned', record: { roomIndex: 0, visit: 0 } });
  });
});
