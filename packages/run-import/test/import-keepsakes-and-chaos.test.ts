import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord } from '../src/run-record';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { fixture, occurrence, reward } from './support/run-import';

describe('run import of keepsake equip grants', () => {
  /**
   * Erebus with a neutral starting keepsake, its rack swapped to `to` and
   * granting `granted`. Its saves held Hades and Persephone's from the start,
   * so they are left out: no entry save judges the swap.
   */
  function erebusRackSwap(to: string, granted: string): RunRecord {
    const record = fixture('underworld');
    const worldTime = 340.65;
    const unsaved = ({ entry, ...room }: RunRecord['rooms'][number]) => {
      void entry;
      return room;
    };
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      loadout: { ...record.loadout, keepsake: { name: 'LowHealthCritKeepsake', rarity: 'Epic' } },
      rooms: record.rooms.slice(0, 14).map((room, index) =>
        index !== 13
          ? unsaved(room)
          : {
              ...unsaved(room),
              keepsakeSwap: { from: 'LowHealthCritKeepsake', to },
              traits: {
                ...room.traits,
                acquired: [
                  { name: to, rarity: 'Epic', worldTime },
                  { name: granted, worldTime },
                ],
              },
            },
      ),
    };
  }

  it.each([
    ['HadesAndPersephoneKeepsake', 'HadesInvisibilityRetaliateBoon', 'jeweledPom'],
    ['TempHammerKeepsake', 'StaffDoubleAttackTrait', 'experimentalHammer'],
  ] as const)('imports the trait a rack swap to %s grants', (to, granted, resultKind) => {
    const imported = projectFromRunRecord(catalog, erebusRackSwap(to, granted));
    expect(imported.kind).toBe('complete');
    const result = occurrence(imported.project, 'F-r11:postboss').keepsakeRack?.equipResults?.[
      resultKind
    ];
    expect(result).toMatchObject({ traitKey: granted });
    expect(
      imported.report.entries.filter((entry) => entry.area === 'rack' || entry.area === 'loadout'),
    ).toEqual([]);
  });
});

describe('run import of Chaos under Vow of Denial', () => {
  /** Erebus's opening and Chaos detour, with Denial banning unpicked curses. */
  function erebusUnderDenial(bannedTraits: readonly string[]): RunRecord {
    const record = fixture('underworld');
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      loadout: {
        ...record.loadout,
        vows: { ...record.loadout.vows, BanUnpickedBoonsShrineUpgrade: 1 },
      },
      rooms: record.rooms
        .slice(0, 2)
        .map((room, index) => (index === 1 ? { ...room, bannedTraits } : room)),
    };
  }

  const chaosLines = (imported: RunImport) => ({
    curses: (() => {
      const chaos = reward(imported.project, 'F-r1').traitOffersByAcquisitionRole['self'];
      return chaos?.kind === 'chaos' ? chaos.curseOptions.map((option) => option.curseKey) : [];
    })(),
    reasons: imported.report.entries
      .filter((entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === 1)
      .map((entry) => entry.reason),
  });

  // Denial bans both unpicked options' curses (its only rank); which sat on which
  // button is never saved, and either order leaves the same bans.
  it('places both banned curses in catalog order, the other order an alternative', () => {
    const imported = projectFromRunRecord(
      catalog,
      erebusUnderDenial(['ChaosHealthCurse', 'ChaosNoMoneyCurse']),
    );
    expect(chaosLines(imported)).toEqual({
      curses: ['ChaosDashCurse', 'ChaosNoMoneyCurse', 'ChaosHealthCurse'],
      reasons: ['notInRecord'],
    });
    const entry = imported.report.entries.find((line) => line.area === 'traitOffer')!;
    expect(
      entry.alternatives?.map((command) =>
        command.kind === 'ReplaceTraitOffer' && command.value.kind === 'chaos'
          ? command.value.curseOptions.map((option) => option.curseKey)
          : [],
      ),
    ).toEqual([['ChaosDashCurse', 'ChaosHealthCurse', 'ChaosNoMoneyCurse']]);
  });

  // Two unpicked buttons whose curses were not the picked one share the one banned name.
  it('places one banned curse on both buttons that did not carry the picked curse', () => {
    const imported = projectFromRunRecord(catalog, erebusUnderDenial(['ChaosHealthCurse']));
    expect(chaosLines(imported)).toEqual({
      curses: ['ChaosDashCurse', 'ChaosHealthCurse', 'ChaosHealthCurse'],
      reasons: ['notInRecord'],
    });
  });

  it('leaves the screen open when Denial banned more curses than its buttons could carry', () => {
    const record = erebusUnderDenial(['ChaosHealthCurse', 'ChaosNoMoneyCurse']);
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) => (index === 1 ? chosenAt(room, [0, 1]) : room)),
    });
    expect(imported.kind).toBe('stopped');
    expect(chaosLines(imported).curses).toEqual([]);
  });

  /*
   * The game marks chosen every button carrying the picked curse, and Denial
   * skips the picked curse's name: here buttons 1 and 3 carried Dash and only
   * button 2's Health was banned. Button 3's Epic Ex Speed blessing is the one
   * the record holds once the curse matures.
   */
  function duplicateCurse(rooms: number): RunRecord {
    const record = erebusUnderDenial(['ChaosHealthCurse']);
    const full = fixture('underworld');
    return {
      ...record,
      rooms: full.rooms.slice(0, rooms).map((room, index) => {
        // The opening's unpicked Hera boons, banned before the Chaos screen.
        const hera = ['HeraCastBoon', 'HeraSprintBoon'];
        if (index === 0) return { ...room, bannedTraits: hera };
        if (index === 1) {
          const [exSpeed, harvest, doorHeal] = room.traitScreens[0]!.options;
          return {
            ...record.rooms[1]!,
            entry: { ...room.entry!, bannedTraits: hera },
            traitScreens: [
              {
                ...room.traitScreens[0]!,
                options: [
                  { ...harvest!, chosen: true },
                  { ...doorHeal!, chosen: false },
                  { ...exSpeed!, chosen: true },
                ],
              },
            ],
          };
        }
        return { ...room, entry: { ...room.entry!, bannedTraits: [...hera, 'ChaosHealthCurse'] } };
      }),
    };
  }

  const chaosPick = (imported: RunImport) => {
    const chaos = reward(imported.project, 'F-r1').traitOffersByAcquisitionRole['self'];
    return chaos?.kind === 'chaos'
      ? [chaos.selectedOptionKey, chaos.blessingKey, chaos.rarity]
      : undefined;
  };

  it('picks the chosen button whose blessing the record later holds', () => {
    const imported = projectFromRunRecord(catalog, duplicateCurse(10));
    expect(chaosLines(imported)).toEqual({
      curses: ['ChaosDashCurse', 'ChaosHealthCurse', 'ChaosDashCurse'],
      reasons: ['notInRecord'],
    });
    expect(chaosPick(imported)).toEqual(['option3', 'ChaosExSpeedBlessing', 'Epic']);
    expect(imported.report.rooms?.[1]?.verdict).toBe('accepted');
  });

  it('assumes the first chosen button when the record never holds either blessing', () => {
    const imported = projectFromRunRecord(catalog, duplicateCurse(2));
    expect(chaosLines(imported)).toEqual({
      curses: ['ChaosDashCurse', 'ChaosHealthCurse', 'ChaosDashCurse'],
      reasons: ['notInRecord', 'assumption'],
    });
    expect(chaosPick(imported)).toEqual(['option1', 'ChaosHarvestBlessing', 'Rare']);
    const assumed = imported.report.entries.find((line) => line.reason === 'assumption')!;
    expect(
      assumed.alternatives?.map((command) =>
        command.kind === 'ReplaceTraitOffer' && command.value.kind === 'chaos'
          ? [command.value.selectedOptionKey, command.value.blessingKey]
          : [],
      ),
    ).toEqual([['option3', 'ChaosExSpeedBlessing']]);
  });
});

/** A trait screen whose `chosen` buttons are those at `indexes`. */
function chosenAt(room: RunRecord['rooms'][number], indexes: readonly number[]) {
  const [screen] = room.traitScreens;
  return {
    ...room,
    traitScreens: [
      {
        ...screen!,
        options: screen!.options.map((option, index) => ({
          ...option,
          chosen: indexes.includes(index),
        })),
      },
    ],
  };
}

describe('run import of Chaos without Vow of Denial', () => {
  // The unpicked curses leave no run state, so the first legal pair stands and no guess is noted.
  it('takes the first pair of curses the screen admits', () => {
    const record = fixture('underworld');
    const imported = projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['F'], dream: false },
      rooms: record.rooms.slice(0, 2),
    });
    const chaos = reward(imported.project, 'F-r1').traitOffersByAcquisitionRole['self'];
    expect(chaos?.kind === 'chaos' && chaos.curseOptions.map((option) => option.curseKey)).toEqual([
      'ChaosDashCurse',
      'ChaosNoMoneyCurse',
      'ChaosHealthCurse',
    ]);
    expect(
      imported.report.entries
        .filter((entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === 1)
        .map((entry) => [entry.reason, entry.alternatives]),
    ).toEqual([['notInRecord', undefined]]);
  });
});
