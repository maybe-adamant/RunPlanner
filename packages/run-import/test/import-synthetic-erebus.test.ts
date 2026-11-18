import { describe, expect, it } from 'vitest';

import { stygianWellPurchasedGenerationKeys } from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord } from '../src/run-record';
import { projectFromRunRecord } from '../src/import';
import {
  fixture,
  describeEntry,
  occurrence,
  reward,
  entryLines,
  mismatchLines,
} from './support/run-import';

describe('run import of synthetic Erebus variants', () => {
  /** Erebus through its PostBoss, its Pool sale unexplained by any lost trait. */
  function erebusWithUnexplainedSale(): RunRecord {
    const record = fixture('underworld');
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      rooms: record.rooms
        .slice(0, 14)
        .map((room, index) =>
          index === 13 ? { ...room, traits: { ...room.traits, removed: ['WetState'] } } : room,
        ),
    };
  }

  /** Erebus through its PostBoss, with saved Chaos and Embryo values outside their domains. */
  function erebusWithOffDomainRolls(): RunRecord {
    const record = fixture('underworld');
    const withValues = (
      room: RunRecord['rooms'][number],
      name: string,
      savedValues: Readonly<Record<string, number>>,
    ) => ({
      ...room,
      traits: {
        ...room.traits,
        acquired: room.traits.acquired.map((trait) =>
          trait.name === name ? { ...trait, savedValues } : trait,
        ),
      },
    });
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      rooms: record.rooms.slice(0, 14).map((room, index) =>
        index === 1
          ? withValues(room, 'ChaosDashCurse', {
              'OnWeaponFiredFunctions.FunctionArgs.Cost': 25,
              'OnExpire.TraitData.PropertyChanges.1.ChangeValue': 0.77,
              'OnExpire.TraitData.WeaponSpeedMultiplier.Value': 0.725,
            })
          : index === 13
            ? withValues(room, 'ChaosManaCostBlessing', {
                'ManaCostModifiers.ManaCostMultiplier': 0.3,
              })
            : room,
      ),
    };
  }

  it('refuses saved Chaos and Embryo values outside their domains for the defaults', () => {
    const imported = projectFromRunRecord(catalog, erebusWithOffDomainRolls());
    expect(reward(imported.project, 'F-r1').traitOffersByAcquisitionRole['self']).toMatchObject({
      selectedCurseValues: { magickLoss: 15 },
      blessingValues: { weaponSpeed: 0.75, propertySpeed: 0.75 },
    });
    expect(
      occurrence(imported.project, 'F-r11:postboss').keepsakeRack?.equipResults?.transcendentEmbryo,
    ).toEqual({ blessingKey: 'ChaosManaCostBlessing', blessingValues: { costReduction: 0.5 } });
    expect(
      imported.report.entries
        .filter((entry) => entry.area === 'embryo' || entry.record?.roomIndex === 1)
        .filter((entry) => entry.area === 'embryo' || entry.area === 'traitOffer')
        .map(describeEntry),
    ).toEqual([
      'notInRecord traitOffer r1 traitOffer@F-r1:self -> ReplaceTraitOffer(F-r1 chaos)',
      'refused traitOffer r1 traitOffer@F-r1:self -> ReplaceTraitOffer(F-r1 chaos)',
      'refused embryo r13 keepsakeEquipResult@F-r11:postboss -> ReplaceTranscendentEmbryoEquipResult(F-r11:postboss)',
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
    expect(pool.purgingPool?.traitKeyBySlot['left']).not.toBeNull();
    expect(
      pool.roomActions.order.filter((action) => action.kind === 'sellPurgingPoolTrait'),
    ).toEqual([]);
    // The Mystery Boon's hidden god is the god whose screen its Shop opened.
    const shop = occurrence(imported.project, 'F-r6');
    expect(shop.acquisitionSites?.['roomExit']?.pickupEntries?.['Boon']?.offer).toEqual({
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'HeraUpgrade' },
    });
    expect(
      imported.report.entries.filter(
        (entry) =>
          entry.record?.roomIndex === 6 && (entry.area === 'reward' || entry.area === 'shop'),
      ),
    ).toEqual([]);
  });

  /** F through H with the H_Combat15 Hermes screen picking another boon than Travel Deal. */
  function withoutTravelDeal(): RunRecord {
    const record = fixture('underworld');
    // The entry saves hold the other Hermes boon too.
    const rename = (name: string) => (name === 'RestockBoon' ? 'SprintShieldBoon' : name);
    const entry = (room: RunRecord['rooms'][number]) =>
      room.entry === undefined
        ? {}
        : {
            entry: {
              ...room.entry,
              ...(room.entry.traits === undefined
                ? {}
                : {
                    traits: Object.fromEntries(
                      Object.entries(room.entry.traits).map(([name, held]) => [rename(name), held]),
                    ),
                  }),
              ...(room.entry.lostTraits === undefined
                ? {}
                : { lostTraits: room.entry.lostTraits.map(rename).sort() }),
            },
          };
    return {
      ...record,
      route: { biomes: ['F', 'G', 'H'], dream: false },
      rooms: record.rooms.slice(0, 33).map((room, index) => ({
        ...room,
        ...entry(room),
        ...(index !== 26
          ? {}
          : {
              traitScreens: room.traitScreens.map((screen) =>
                screen.giver !== 'HermesUpgrade'
                  ? screen
                  : {
                      ...screen,
                      options: screen.options.map((option) => ({
                        ...option,
                        chosen: option.name === 'SprintShieldBoon',
                      })),
                    },
              ),
            }),
      })),
    };
  }

  it('withdraws or refuses a Well restock the plan cannot trigger, reporting it refused', () => {
    const imported = projectFromRunRecord(catalog, withoutTravelDeal());
    expect(imported.kind).toBe('complete');
    expect(
      stygianWellPurchasedGenerationKeys(
        occurrence(imported.project, 'H-r30:postboss').roomActions.order,
      ),
    ).toEqual(['initial:secondRight']);
    expect(entryLines(imported.report)).toContain('refused well r32 roomFeature@H-r30:postboss');
  });

  /**
   * Synthetic: Erebus through its PostBoss with the Time Piece in place of
   * Jeweled Pom, and F_Combat08's Pom, which the Artificer drew from its
   * Bones, turned to Gold by the Time Piece. The saves lose Jeweled Pom's
   * boon and its three levels on later boons, the Pom's level, and one Time
   * Piece charge from the next save on; the stores still lose the Pom's draw.
   */
  function erebusWithGoldifiedReplacement(): RunRecord {
    const record = fixture('underworld');
    const boosted = new Set(['HeraSpecialBoon', 'AresCastBoon', 'AphroditeManaBoon']);
    const drop = (name: string, index: number) =>
      (boosted.has(name) ? 3 : 0) + (name === 'HeraSpecialBoon' && index > 2 ? 1 : 0);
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
        const traits = index === 2 ? { ...room.traits, upgraded: [] } : room.traits;
        const held =
          room.entry === undefined
            ? undefined
            : Object.fromEntries(
                Object.entries(room.entry.traits ?? {})
                  .filter(
                    ([name]) =>
                      name !== 'HadesAndPersephoneKeepsake' &&
                      name !== 'HadesInvisibilityRetaliateBoon',
                  )
                  .map(([name, row]) => [name, lowered(row, drop(name, index))]),
              );
        return {
          ...room,
          ...(index === 2
            ? {
                conversions: { artificer: 1, timePiece: 1 },
                uses: { ErebusExitDoor: 1 },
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
                    GoldifyKeepsake: { rarity: 'Epic', boonConversionUses: index <= 2 ? 4 : 3 },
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
    expect(reward(imported.project, 'F-r2').dispositionByAcquisitionRole['self']).toEqual({
      kind: 'artificer',
    });
    const [replacement] = Object.values(
      occurrence(imported.project, 'F-r2').acquisitionSites ?? {},
    ).flatMap((site) => Object.values(site.pickupEntries ?? {}));
    expect(replacement).toMatchObject({
      offer: { rewardType: 'StackUpgrade' },
      dispositionByAcquisitionRole: { self: { kind: 'timePiece' } },
    });
    expect(
      imported.report.entries.filter(
        (entry) => entry.record?.roomIndex === 2 && entry.area === 'conversion',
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
    // The run ends in F_Combat08: no entry save follows to name the replacement's draw, so
    // the plan ends before the room and its two conversions are reported unplaced.
    const record = erebusWithGoldifiedReplacement();
    const { exit: _exit, ...last } = record.rooms[2]!;
    void _exit;
    const imported = projectFromRunRecord(catalog, {
      ...record,
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [...record.rooms.slice(0, 2), last],
    });
    expect(
      imported.report.entries
        .filter((entry) => entry.record?.roomIndex === 2 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual(['notInRecord conversion r2 -']);
    expect(imported.report.end).toEqual({ cause: 'abandoned', record: { roomIndex: 1, visit: 0 } });
  });
});
