import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord } from '../src/run-record';
import { projectFromRunRecord } from '../src/import';
import { fixture, entryLines, authoredOptions } from './support/run-import';

describe('run import of rolls a screen keeps unsaved', () => {
  /**
   * Erebus with Aspect of Persephone, F_Opening02's Apollo pick acquired at
   * `level`, the Jeweled Pom's Fated bonus held or replaced by the Phial.
   */
  function persephone(keepsake: string, level: number): RunRecord {
    const record = fixture('underworld-933');
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      loadout: {
        ...record.loadout,
        weapon: 'WeaponLob',
        aspect: { name: 'LobImpulseAspect', rarity: 'Legendary' },
        keepsake: { name: keepsake, rarity: 'Epic' },
      },
      rooms: record.rooms.slice(0, 14).map((room, index) =>
        index !== 0
          ? room
          : {
              ...room,
              traits: {
                ...room.traits,
                acquired: room.traits.acquired.map((trait) =>
                  trait.name === 'ApolloSprintBoon' ? { ...trait, level } : trait,
                ),
              },
            },
      ),
    };
  }

  // The bonus encodes roll 0 as zero and a roll above one as the roll less one.
  it.each([
    ['HadesAndPersephoneKeepsake', 7, { persephoneLevelBonus: 2 }],
    ['HadesAndPersephoneKeepsake', 4, {}],
    ['FountainRarityKeepsake', 4, { persephoneLevelBonus: 3 }],
  ] as const)(
    "takes Persephone's bonus that installs the picked level, %s at level %i",
    (keepsake, level, bonus) => {
      const imported = projectFromRunRecord(catalog, persephone(keepsake, level));
      expect(authoredOptions(imported.project, 'ApolloSprintBoon')).toEqual([
        { traitKey: 'ApolloSprintBoon', rarity: 'Common', ...bonus },
      ]);
      expect(
        imported.report.entries.filter(
          (entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === 0,
        ),
      ).toEqual([]);
    },
  );

  it('refuses a picked level no Persephone bonus installs and keeps roll 0', () => {
    const imported = projectFromRunRecord(catalog, persephone('FountainRarityKeepsake', 30));
    expect(authoredOptions(imported.project, 'ApolloSprintBoon')).toEqual([
      { traitKey: 'ApolloSprintBoon', rarity: 'Common' },
    ]);
    // The save refuses every play of the room, so the one standing in is assumed.
    expect(entryLines(imported.report).filter((line) => line.includes(' r0 '))).toEqual([
      'refused traitOffer r0 traitOffer@F-r0:source -> ReplaceTraitOffer(F-r0 ApolloSpecialBoon|ApolloSprintBoon|ApolloManaBoon#option2)',
      'assumption roomActionOrder r0 occurrence@F-r0',
    ]);
  });
});
