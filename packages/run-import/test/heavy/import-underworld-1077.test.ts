import { beforeAll, describe, expect, it } from 'vitest';

import {
  createBiomeAddress,
  occurrenceTrialPick,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../../src/import';
import type { RunImportReportEntry } from '../../src/report';
import { enteredRooms, fixture, mismatchLines, occurrence, reward } from '../support/run-import';

/** Each report entry as `reason area room`, once however often it repeats. */
const entryKinds = (entries: readonly RunImportReportEntry[]) => [
  ...new Set(
    entries.map((entry) => `${entry.reason} ${entry.area} r${entry.record?.roomIndex ?? '-'}`),
  ),
];

/** The pickups an Artificer drew in a room. */
const artificerPickups = (room: RoomOccurrence) =>
  Object.entries(room.acquisitionSites ?? {})
    .filter(([siteKey]) => siteKey.includes('artificerSource'))
    .flatMap(([, site]) => Object.values(site.pickupEntries ?? {}))
    .flatMap((entry) => (entry === null ? [] : [entry]));

/**
 * Run 1077, an Underworld victory played under a plan with every previous-run
 * flag off; the caller's flags import its doors as with run 1069.
 */
describe('run import of the Underworld victory 1077', () => {
  const record = fixture('underworld-1077');
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, record, { previousRuns: {} });
  });
  const entriesOf = (roomIndex: number) =>
    entryKinds(imported.report.entries.filter((entry) => entry.record?.roomIndex === roomIndex));

  it('completes as a valid plan entering every recorded room', () => {
    expect(imported.kind).toBe('complete');
    expect(record.rooms).toHaveLength(41);
    expect(enteredRooms(imported.project)).toEqual(record.rooms.map((room) => room.name));
    expect(imported.report.rooms!.slice(0, -1).every((room) => room.verdict === 'accepted')).toBe(
      true,
    );
    expect(mismatchLines(imported.report)).toEqual([]);
  });

  it("leaves G_Shop01 by Zagreus's Contract door and collects the Contract pedestal", () => {
    const shop = occurrence(imported.project, 'G-r18');
    expect(shop.additionalExits).toEqual([
      { kind: 'zagreusContract', key: 'zagreusContract', occurrenceId: 'G-r19' },
    ]);
    expect(occurrence(imported.project, 'G-r19').gameName).toBe('C_Boss01');
    const exit = imported.project.route.biomes
      .find((biome) => biome.biomeKey === 'G')!
      .topology!.decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === 'G-r18',
      );
    expect(exit?.kind === 'exit' && exit.selection).toEqual({
      kind: 'additional',
      additionalExitKey: 'zagreusContract',
    });
    const preboss = occurrence(imported.project, 'G-r22');
    expect(preboss.gameName).toBe('G_PreBoss01');
    expect(preboss.infernalContractPedestal).toMatchObject({ optionKey: 'BlindBoxLoot' });
    expect(preboss.roomActions.order).toContainEqual(
      expect.objectContaining({ kind: 'interactInfernalContractPedestal' }),
    );
    expect(
      preboss.acquisitionSites?.infernalContractPedestal?.pickupEntries?.['infernalContractReward'],
    ).toMatchObject({
      offer: { rewardType: 'BlindBoxLoot', payload: { source: 'PoseidonUpgrade' } },
    });
  });

  it("passes H_Bridge01's twin doors to H_Combat07", () => {
    const exit = imported.project.route.biomes
      .find((biome) => biome.biomeKey === 'H')!
      .topology!.decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === 'H-r28',
      );
    if (exit?.kind !== 'exit' || exit.normal.kind !== 'batch') throw new Error('no Bridge exit');
    expect(
      exit.normal.targets.map(
        (target) => occurrence(imported.project, target.occurrenceId).gameName,
      ),
    ).toEqual(['H_Combat07', 'H_Combat07']);
    // Which twin was taken is not saved.
    expect(entriesOf(28)).toContain('notInRecord doors r28');
  });

  it("reports H_Combat07's capped search and its assumed action order", () => {
    expect(entriesOf(29)).toEqual(
      expect.arrayContaining([
        'searchCapped roomActionOrder r29',
        'assumption roomActionOrder r29',
      ]),
    );
  });

  it('places the Exorcism and Pickaxe resources in F_Reprieve01 and F_Story01', () => {
    expect(occurrence(imported.project, 'F-r8').gameName).toBe('F_Reprieve01');
    expect(occurrence(imported.project, 'F-r9').gameName).toBe('F_Story01');
    expect(imported.project.route.resourcePlacements).toMatchObject({
      Exorcism: { biomeKey: 'F', occurrenceId: 'F-r8' },
      Pickaxe: { biomeKey: 'F', occurrenceId: 'F-r9' },
    });
  });

  it("takes Concave Stone's extra pick on H_Combat07's first cage Hermes screen", () => {
    const state = occurrence(imported.project, 'H-r29').state;
    expect(
      state.kind === 'fieldsCombat' && state.cages['cage1']?.traitOffersByAcquisitionRole['self'],
    ).toMatchObject({
      giverKey: 'Hermes',
      concaveStoneResult: { kind: 'proc', optionKey: 'option3' },
    });
  });

  it("buys the Anvil of Fates and the Spell at I_PreBoss02's shop", () => {
    const preboss = occurrence(imported.project, 'I-r39');
    expect(preboss.gameName).toBe('I_PreBoss02');
    const offers = preboss.state.kind === 'shop' ? preboss.state.shop?.offers : undefined;
    expect(offers?.['PremiumProgress']).toMatchObject({
      optionKey: 'ChaosWeaponUpgrade',
      reward: {
        anvilResultsByAcquisitionRole: {
          self: { kind: 'anvilOfFates', removedTraitKey: 'LobAmmoTrait' },
        },
      },
    });
    expect(offers?.['MixedProgress']).toMatchObject({
      optionKey: 'SpellDrop',
      reward: {
        traitOffersByAcquisitionRole: {
          self: {
            giverKey: 'SpellDrop',
            options: [{}, { traitKey: 'SpellMeteorTrait' }, {}],
            selectedOptionKey: 'option2',
          },
        },
      },
    });
    expect(preboss.roomActions.order).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'interactShopOffer', offerKey: 'PremiumProgress' }),
        expect.objectContaining({ kind: 'interactShopOffer', offerKey: 'MixedProgress' }),
      ]),
    );
    // The Spell screen's unpicked options are never saved.
    expect(entriesOf(39)).toContain('notInRecord pathOfStars r39');
  });

  it("takes Apollo from G_Combat01's Trial of Apollo and Hera", () => {
    expect(reward(imported.project, 'G-r17').offer).toEqual({
      rewardType: 'Devotion',
      payload: { kind: 'DevotionPair', gods: ['ApolloUpgrade', 'HeraUpgrade'] },
    });
    const biome = imported.project.route.biomes.find((entry) => entry.biomeKey === 'G')!;
    expect(
      occurrenceTrialPick(
        catalog,
        createBiomeAddress('Underworld', 'G'),
        biome.topology!,
        occurrence(imported.project, 'G-r17'),
      ),
    ).toMatchObject({ chosen: { god: 'ApolloUpgrade' }, spurned: { god: 'HeraUpgrade' } });
  });

  it("collects Echo's doubled shop item at H_PreBoss01", () => {
    expect(
      occurrence(imported.project, 'H-r28').encounters.traitOffersByPhase?.['Encounter']?.[
        'Story_Echo_01'
      ],
    ).toMatchObject({
      options: [{}, {}, { traitKey: 'EchoDoubleShop' }],
      selectedOptionKey: 'option3',
    });
    const preboss = occurrence(imported.project, 'H-r30');
    expect(preboss.gameName).toBe('H_PreBoss01');
    expect(preboss.roomActions.order).toContainEqual({
      kind: 'interactAcquisitionEntry',
      siteKey: 'roomExit',
      entryKey: 'echoDoubleShopReward',
    });
    expect(
      preboss.acquisitionSites?.['roomExit']?.pickupEntries?.['echoDoubleShopReward']?.offer,
    ).toEqual({ rewardType: 'WeaponUpgradeDrop' });
  });

  it('skips G_Combat05 with the Fig Leaf and unlocks the doors its fought Oceanus locks hold', () => {
    const room = occurrence(imported.project, 'G-r16');
    expect(room.gameName).toBe('G_Combat05');
    expect(room.encounters.figLeafSkipByPhase).toEqual({ Encounter: true });
    expect(room.lockedExits).toEqual(['exit2', 'exit3']);
    expect(room.roomActions.order).toEqual(
      expect.arrayContaining([
        { kind: 'unlockExit', exitKey: 'exit2' },
        { kind: 'unlockExit', exitKey: 'exit3' },
      ]),
    );
    expect(entriesOf(16)).toEqual([]);
  });

  it('converts three rewards with the Artificer, the Anomaly among them', () => {
    for (const [id, offer] of [
      ['F-r2', { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } }],
      ['F-r8', { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } }],
      ['G-r21', { rewardType: 'HermesUpgrade' }],
    ] as const) {
      expect(reward(imported.project, id).dispositionByAcquisitionRole['self']).toEqual({
        kind: 'artificer',
      });
      expect(
        artificerPickups(occurrence(imported.project, id)).map((entry) => entry.offer),
      ).toEqual([offer]);
    }
    const anomaly = occurrence(imported.project, 'G-r21');
    expect(anomaly).toMatchObject({
      gameName: 'B_Combat01',
      state: { kind: 'anomaly', success: true },
    });
  });

  it('blocks a Rejected row on the Artificer Apollo screen and on both Hera screens', () => {
    const [apollo] = artificerPickups(occurrence(imported.project, 'F-r2'));
    expect(apollo?.traitOffersByAcquisitionRole['source']).toMatchObject({
      giverKey: 'Apollo',
      rejectedOptionKey: 'option3',
    });
    expect(reward(imported.project, 'F-r3').traitOffersByAcquisitionRole['source']).toMatchObject({
      giverKey: 'Hera',
      rejectedOptionKey: 'option3',
      rerolledScreens: [{ rejectedOptionKey: 'option1' }],
    });
    // The game logs only the rows left; a blocked row no ban names is guessed.
    expect(entriesOf(2)).toContain('assumption traitOffer r2');
    expect(entriesOf(3)).toEqual(
      expect.arrayContaining(['assumption traitOffer r3', 'notInRecord reroll r3']),
    );
  });

  it("sells to G_PostBoss01's Pool before rerolling it", () => {
    const actions = occurrence(imported.project, 'G-r22:postboss').roomActions.order.map(
      (action) => action.kind,
    );
    expect(actions.indexOf('sellPurgingPoolTrait')).toBeGreaterThanOrEqual(0);
    expect(actions.indexOf('sellPurgingPoolTrait')).toBeLessThan(
      actions.indexOf('rerollPurgingPool'),
    );
    expect(entriesOf(24)).toEqual(['notInRecord pool r24']);
  });

  it("rerolls H_Intro's cage reward twice as one chain", () => {
    expect(occurrence(imported.project, 'H:start').roomActions.order).toEqual([
      expect.objectContaining({
        kind: 'reroll',
        rerollId: 'r1',
        target: expect.objectContaining({ kind: 'cage', occurrenceId: 'H-r26' }),
      }),
      expect.objectContaining({
        kind: 'reroll',
        rerollId: 'r2',
        target: expect.objectContaining({ kind: 'cage', occurrenceId: 'H-r26' }),
      }),
    ]);
    expect(entriesOf(25)).toEqual(['assumption reroll r25']);
  });

  it("fights Arachne's and Artemis's encounters outside the Fields as recorded", () => {
    expect(occurrence(imported.project, 'F-r4').encounters.encounterKeyByPhase).toEqual({
      Encounter: 'ArachneCombatF',
    });
    const artemis = occurrence(imported.project, 'F-r10');
    expect(artemis.encounters.encounterKeyByPhase).toEqual({ Encounter: 'ArtemisCombatF' });
    expect(artemis.encounters.traitOffersByPhase?.['Encounter']?.['ArtemisCombatF']).toMatchObject({
      giverKey: 'Artemis',
      selectedOptionKey: 'option1',
    });
    expect([...entriesOf(4), ...entriesOf(10)]).toEqual([]);
  });

  it('reports each value the record did not answer exactly, by area and reason', () => {
    expect(entryKinds(imported.report.entries)).toEqual([
      'notInRecord traitOffer r1',
      'assumption traitOffer r2',
      'assumption traitOffer r3',
      'notInRecord reroll r3',
      'notInRecord traitOffer r5',
      'notInRecord reroll r7',
      'notInRecord traitOffer r15',
      'assumption reroll r17',
      'notInRecord pool r24',
      'assumption reroll r25',
      'assumption fields r26',
      'assumption fields r28',
      'notInRecord doors r28',
      'notInRecord reroll r29',
      'assumption reroll r29',
      'searchCapped roomActionOrder r29',
      'notInRecord well r29',
      'assumption roomActionOrder r29',
      'assumption traitOffer r30',
      'notInRecord shop r30',
      'notInRecord pathOfStars r39',
      'notInRecord shop r39',
      'assumption roomActionOrder r39',
    ]);
  });
});
