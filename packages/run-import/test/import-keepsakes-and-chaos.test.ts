import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord, RunRecordHeldTrait } from '../src/run-record';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { fixture, occurrence, reward, throughRoom } from './support/run-import';
import type { AuthoredTraitOffer } from '@run-planner/engine/authored-project';

describe('run import of keepsake equip grants', () => {
  it('imports the trait a rack swap to the Experimental Hammer grants', () => {
    // G_PostBoss01's rack took the Experimental Hammer and its Dash-Strike; H_Intro's entry save
    // holds both.
    const imported = projectFromRunRecord(catalog, throughRoom(fixture('underworld-930'), 24));
    expect(imported.kind).toBe('complete');
    expect(
      occurrence(imported.project, 'G-r22:postboss').keepsakeRack?.equipResults?.experimentalHammer,
    ).toMatchObject({ traitKey: 'AxeDashAttackTrait' });
    expect(
      imported.report.entries.filter((entry) => entry.area === 'rack' || entry.area === 'loadout'),
    ).toEqual([]);
  });
});

describe('run import of Chaos under Vow of Denial', () => {
  const CHAOS = 3;

  /** Erebus through its Chaos detour, with Denial banning unpicked curses. */
  function erebusUnderDenial(bannedTraits: readonly string[]): RunRecord {
    const record = fixture('underworld-1049');
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      loadout: {
        ...record.loadout,
        vows: { ...record.loadout.vows, BanUnpickedBoonsShrineUpgrade: 1 },
      },
      rooms: record.rooms
        .slice(0, CHAOS + 1)
        .map((room, index) => (index === CHAOS ? { ...room, bannedTraits } : room)),
    };
  }

  const chaosLines = (imported: RunImport) => ({
    curses: (() => {
      const chaos = reward(imported.project, `F-r${CHAOS}`).traitOffersByAcquisitionRole['self'];
      return chaos?.kind === 'chaos' ? chaos.curseOptions.map((option) => option.curseKey) : [];
    })(),
    reasons: imported.report.entries
      .filter((entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === CHAOS)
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
      curses: ['ChaosNoMoneyCurse', 'ChaosPrimaryAttackCurse', 'ChaosHealthCurse'],
      reasons: ['notInRecord'],
    });
    const entry = imported.report.entries.find((line) => line.area === 'traitOffer')!;
    expect(
      entry.alternatives?.map((command) =>
        command.kind === 'ReplaceTraitOffer' && command.value.kind === 'chaos'
          ? command.value.curseOptions.map((option) => option.curseKey)
          : [],
      ),
    ).toEqual([['ChaosHealthCurse', 'ChaosPrimaryAttackCurse', 'ChaosNoMoneyCurse']]);
  });

  // Two unpicked buttons whose curses were not the picked one share the one banned name.
  it('places one banned curse on both buttons that did not carry the picked curse', () => {
    const imported = projectFromRunRecord(catalog, erebusUnderDenial(['ChaosHealthCurse']));
    expect(chaosLines(imported)).toEqual({
      curses: ['ChaosHealthCurse', 'ChaosPrimaryAttackCurse', 'ChaosHealthCurse'],
      reasons: ['notInRecord'],
    });
  });

  it('leaves the screen open when Denial banned more curses than its buttons could carry', () => {
    const record = erebusUnderDenial(['ChaosHealthCurse', 'ChaosNoMoneyCurse']);
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) => (index === CHAOS ? chosenAt(room, [0, 1]) : room)),
    });
    expect(imported.kind).toBe('stopped');
    expect(chaosLines(imported).curses).toEqual([]);
  });

  /*
   * The game marks chosen every button carrying the picked curse, and Denial
   * skips the picked curse's name: here buttons 1 and 3 carried Primary Attack
   * and only button 2's Health was banned. The curse holds button 3's Common
   * Special blessing pending.
   */
  function duplicateCurse(rooms: number): RunRecord {
    const record = erebusUnderDenial(['ChaosHealthCurse']);
    const full = fixture('underworld-1049');
    // The opening's unpicked Poseidon boons, banned before the Chaos screen.
    const poseidon = ['PoseidonSprintBoon', 'PoseidonWeaponBoon'];
    return {
      ...record,
      rooms: full.rooms.slice(0, rooms).map((room, index) => {
        if (index === 0) return { ...room, bannedTraits: poseidon };
        if (index < CHAOS) return { ...room, entry: { ...room.entry!, bannedTraits: poseidon } };
        if (index === CHAOS) {
          const [harvest, special, cast] = room.traitScreens[0]!.options;
          return {
            ...record.rooms[CHAOS]!,
            entry: { ...room.entry!, bannedTraits: poseidon },
            traitScreens: [
              {
                ...room.traitScreens[0]!,
                options: [
                  { ...harvest!, chosen: true },
                  { ...cast!, chosen: false },
                  { ...special!, chosen: true },
                ],
              },
            ],
          };
        }
        return {
          ...room,
          entry: { ...room.entry!, bannedTraits: [...poseidon, 'ChaosHealthCurse'] },
        };
      }),
    };
  }

  const chaosPick = (imported: RunImport) => {
    const chaos = reward(imported.project, `F-r${CHAOS}`).traitOffersByAcquisitionRole['self'];
    return chaos?.kind === 'chaos'
      ? [chaos.selectedOptionKey, chaos.blessingKey, chaos.rarity]
      : undefined;
  };

  it('picks the chosen button whose blessing the curse holds pending', () => {
    const imported = projectFromRunRecord(catalog, duplicateCurse(CHAOS + 2));
    expect(chaosLines(imported)).toEqual({
      curses: ['ChaosPrimaryAttackCurse', 'ChaosHealthCurse', 'ChaosPrimaryAttackCurse'],
      reasons: ['notInRecord'],
    });
    expect(chaosPick(imported)).toEqual(['option3', 'ChaosSpecialBlessing', 'Common']);
    expect(imported.report.rooms?.[CHAOS]?.verdict).toBe('accepted');
  });

  it('leaves the pick unanswered in a record without the pending blessing', () => {
    const record = duplicateCurse(CHAOS + 1);
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room) => ({
        ...room,
        traits: {
          ...room.traits,
          acquired: room.traits.acquired.map(({ pendingBlessing, ...trait }) => {
            void pendingBlessing;
            return trait;
          }),
        },
      })),
    });
    expect(imported.kind).toBe('stopped');
    expect(chaosPick(imported)).toBeUndefined();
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
  // The curse's pending blessing names the pick; the unpicked curses leave no
  // run state, so the first legal pair stands and no guess is noted.
  it('picks the button whose blessing the curse holds pending, with the first pair of curses', () => {
    const record = fixture('surface-1055');
    const imported = projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['N'], dream: false },
      rooms: record.rooms.slice(0, 2),
    });
    expect(reward(imported.project, 'N-r1').traitOffersByAcquisitionRole['self']).toMatchObject({
      kind: 'chaos',
      selectedOptionKey: 'option1',
      blessingKey: 'ChaosRarityBlessing',
      rarity: 'Epic',
      curseOptions: [{ curseKey: 'ChaosHealthCurse' }, {}, {}],
    });
    expect(
      imported.report.entries
        .filter((entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === 1)
        .map((entry) => [entry.reason, entry.alternatives]),
    ).toEqual([['notInRecord', undefined]]);
  });
});

describe('run import of a god screen under Rejected', () => {
  const CHAOS = 3;
  const SHOP = 6;

  /*
   * Erebus of run 1049 with its Chaos curse read as Rejected (four god screens),
   * through the Shop whose Aphrodite screen then logs only its two unblocked rows.
   * The curse counts that screen down on the next entry save.
   */
  function underRejected(bannedTraits?: readonly string[]): RunRecord {
    const record = throughRoom(fixture('underworld-1049'), SHOP);
    const rejected = (traits: Readonly<Record<string, RunRecordHeldTrait>>) =>
      Object.fromEntries(
        Object.entries(traits).map(([name, held]) =>
          name === 'ChaosPrimaryAttackCurse'
            ? ['ChaosRestrictBoonCurse', { remainingUses: 4 }]
            : [name, held],
        ),
      );
    return {
      ...record,
      rooms: record.rooms.map((room, index) => {
        const saved = room.entry!;
        const entry =
          index === SHOP + 1
            ? {
                ...saved,
                traits: { ...saved.traits, ChaosRestrictBoonCurse: { remainingUses: 3 } },
              }
            : saved.traits === undefined
              ? saved
              : { ...saved, traits: rejected(saved.traits) };
        if (index === CHAOS)
          return {
            ...room,
            entry,
            traits: {
              ...room.traits,
              acquired: room.traits.acquired.map(({ name, savedValues, ...trait }) => {
                void savedValues;
                return name === 'ChaosPrimaryAttackCurse'
                  ? { ...trait, name: 'ChaosRestrictBoonCurse', remainingUses: 4 }
                  : { ...trait, name };
              }),
            },
          };
        if (index !== SHOP) return { ...room, entry };
        return {
          ...room,
          entry,
          ...(bannedTraits === undefined ? {} : { bannedTraits }),
          traitScreens: room.traitScreens.map((screen) =>
            screen.giver === 'AphroditeUpgrade'
              ? { ...screen, options: screen.options.slice(0, 2) }
              : screen,
          ),
        };
      }),
    };
  }

  const aphroditeLines = (imported: RunImport) =>
    imported.report.entries
      .filter(
        (entry) =>
          entry.area === 'traitOffer' &&
          entry.address?.kind === 'traitOffer' &&
          entry.address.acquisitionRole === 'source' &&
          entry.record?.roomIndex === SHOP,
      )
      .map((entry) => entry.reason);
  // The Shop's purchased Aphrodite boon, found in the occurrence's authored state.
  const aphroditeRows = (imported: RunImport) => {
    const found: unknown[] = [];
    JSON.stringify(occurrence(imported.project, `F-r${SHOP}`), (_key, value: unknown) => {
      if ((value as { giverKey?: unknown } | null)?.giverKey === 'Aphrodite') found.push(value);
      return value;
    });
    const [offer] = found as AuthoredTraitOffer[];
    return offer?.kind === 'traits'
      ? [offer.options.map((option) => option.traitKey), offer.rejectedOptionKey]
      : undefined;
  };

  // Which trait sat on the blocked button is never saved, so the row placed there is a guess.
  it('reports the blocked row it places as an assumption', () => {
    const imported = projectFromRunRecord(catalog, underRejected());
    expect(imported.kind).toBe('complete');
    expect(aphroditeRows(imported)).toEqual([
      ['AphroditeWeaponBoon', 'AphroditeSprintBoon', 'AphroditeSpecialBoon'],
      'option3',
    ]);
    expect(aphroditeLines(imported)).toEqual(['assumption']);
  });

  // A name the room banned is the blocked button's own, as Denial bans it too.
  it('places the banned name on the blocked row without a report line', () => {
    const imported = projectFromRunRecord(catalog, underRejected(['FocusRawDamageBoon']));
    expect(imported.kind).toBe('complete');
    expect(aphroditeRows(imported)).toEqual([
      ['AphroditeWeaponBoon', 'AphroditeSprintBoon', 'FocusRawDamageBoon'],
      'option3',
    ]);
    expect(aphroditeLines(imported)).toEqual([]);
  });
});
