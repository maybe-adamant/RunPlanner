import { beforeAll, describe, expect, it } from 'vitest';

import { stygianWellPurchasedGenerationKeys } from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { simulateProject } from '@run-planner/engine/simulation';
import { projectFromRunRecord, type RunImport } from '../src/import';
import {
  describeEntry,
  fixture,
  occurrence,
  reward,
  grouped,
  entryLines,
  mismatchLines,
  enteredRooms,
  generatedCustomizations,
  throughRoom,
} from './support/run-import';

describe('run import of the Underworld victory', () => {
  const record = fixture('underworld-933');
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, record);
  });

  it('completes as a valid plan entering every recorded room', () => {
    expect(imported.kind).toBe('complete');
    expect(enteredRooms(imported.project)).toEqual(record.rooms.map((room) => room.name));
    expect(imported.report.rooms!.slice(0, -1).every((room) => room.verdict === 'accepted')).toBe(
      true,
    );
  });

  it('imports the loadout', () => {
    expect(imported.project.route.loadout).toMatchObject({
      weaponKey: 'WeaponAxe',
      aspectKey: 'AxePerfectCriticalAspect',
      familiarKey: record.loadout.familiar!.name,
      startingKeepsakeKey: 'HadesAndPersephoneKeepsake',
      keepsakeEquipResults: { jeweledPom: { traitKey: 'HadesChronosDebuffBoon' } },
      startingReward: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
      fearRanks: record.loadout.vows,
    });
  });

  it('imports doors and the Preboss takeover', () => {
    expect(occurrence(imported.project, 'F-r2-d560572').gameName).toBe('F_Combat06');
    expect(reward(imported.project, 'F-r2-d560572').offer).toEqual({
      rewardType: 'MaxHealthDrop',
    });
    // The recorded Shop door is the takeover's Shop; the other door keeps its offer.
    expect(occurrence(imported.project, 'F-r11').state.kind).toBe('shop');
    expect(reward(imported.project, 'F-r10-d593382').offer).toEqual({
      rewardType: 'MaxManaDrop',
    });
  });

  it('imports trait offers, Pom level-ups and Artificer conversions', () => {
    expect(reward(imported.project, 'F-r6').traitOffersByAcquisitionRole['source']).toEqual({
      kind: 'traits',
      giverKey: 'Poseidon',
      options: [
        { traitKey: 'PoseidonWeaponBoon', rarity: 'Epic' },
        { traitKey: 'PoseidonSprintBoon', rarity: 'Rare' },
        { traitKey: 'OmegaPoseidonProjectileBoon', rarity: 'Rare' },
      ],
      selectedOptionKey: 'option1',
      rarificationActions: [],
    });
    const preboss = occurrence(imported.project, 'F-r11').state;
    expect(
      preboss.kind === 'shop' &&
        preboss.shop?.offers['Minor']?.reward?.levelResolutionsByAcquisitionRole?.['self'],
    ).toEqual({
      kind: 'choice',
      offeredTraitKeys: ['PoseidonWeaponBoon', 'ApolloRetaliateBoon', 'PoseidonStatusBoon'],
      selectedTraitKey: 'PoseidonWeaponBoon',
    });
    // F_Combat09's Bones became the Pom the Artificer drew.
    expect(reward(imported.project, 'F-r1').dispositionByAcquisitionRole['self']).toEqual({
      kind: 'artificer',
    });
    const [replacement] = Object.values(
      occurrence(imported.project, 'F-r1').acquisitionSites ?? {},
    ).flatMap((site) => Object.values(site.pickupEntries ?? {}));
    expect(replacement?.offer).toEqual({ rewardType: 'StackUpgrade' });
  });

  it('refuses a Time Piece on an unseen Artificer replacement while no Time Piece is held', () => {
    // F_Combat09 as if its replacement had been turned to Gold: no use, screen or level-up shows
    // it. The stores name the replacement, but Jeweled Pom is held, so no Time Piece can take it.
    const chained = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 1
          ? {
              ...room,
              conversions: { artificer: 1, timePiece: 1 },
              uses: { ErebusExitDoor: 4 },
              traitScreens: [],
              traits: { ...room.traits, upgraded: [] },
            }
          : room,
      ),
    };
    const result = projectFromRunRecord(catalog, chained);
    // No play spends the Time Piece: the room takes a stand-in play, and its next entry save,
    // which shows the charge spent, stops the plan. That stand-in is assumed, named by the
    // conversion it leaves undone.
    expect(result).toMatchObject({
      kind: 'stopped',
      stop: { code: 'entryMismatch', record: { roomIndex: 1 } },
    });
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 1 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual(['assumption conversion r1 occurrence@F-r1', 'notInRecord conversion r1 -']);
  });

  it('customizes every generated encounter, Fields cages included, from its inverse', () => {
    expect(generatedCustomizations(imported.project)).toBe(25);
  });

  it('imports World Shop and Well purchases', () => {
    const shop = occurrence(imported.project, 'G-r17');
    expect(shop.roomActions.order).toContainEqual(
      expect.objectContaining({ kind: 'interactShopOffer', offerKey: 'Boon' }),
    );
    // Its random Pom raised the only boon whose level rose before the next room.
    expect(
      shop.state.kind === 'shop' &&
        shop.state.shop?.offers['Minor']?.reward?.levelResolutionsByAcquisitionRole?.['self'],
    ).toEqual({ kind: 'random', targetTraitKey: 'PoseidonWeaponBoon' });
    expect(imported.report.rooms![17]).toMatchObject({ roomIndex: 17, verdict: 'accepted' });
    expect(occurrence(imported.project, 'F-r4').stygianWell).toMatchObject({
      offerKeyBySlot: { secondRight: 'TemporaryEmptySlotDamageTrait' },
    });
    expect(
      stygianWellPurchasedGenerationKeys(occurrence(imported.project, 'F-r4').roomActions.order),
    ).toEqual(['initial:secondRight']);
    expect(
      stygianWellPurchasedGenerationKeys(
        occurrence(imported.project, 'F-r11:postboss').roomActions.order,
      ),
    ).toEqual(['initial:secondLeft', 'initial:secondRight']);
  });

  it('imports keepsake racks, the Spell and Echo Pom', () => {
    expect(
      ['F-r11:postboss', 'G-r22:postboss', 'H-r30:postboss'].map(
        (id) => occurrence(imported.project, id).keepsakeRack?.keepsakeKey,
      ),
    ).toEqual(['SkipEncounterKeepsake', 'AthenaEncounterKeepsake', 'LowHealthCritKeepsake']);
    // The pick room's Path points rose by two, the third slot's bonus.
    expect(reward(imported.project, 'G-r15').traitOffersByAcquisitionRole['self']).toMatchObject({
      giverKey: 'SpellDrop',
      options: [{}, {}, { traitKey: 'SpellTransformTrait' }],
      selectedOptionKey: 'option3',
      hexTree: { layoutKey: 'Maze' },
    });
    // The Bridge's Echo doubled the level of the Poseidon attack boon.
    expect(
      occurrence(imported.project, 'H-r28').encounters.traitOffersByPhase?.['Encounter']?.[
        'Story_Echo_01'
      ],
    ).toMatchObject({
      options: [{ traitKey: 'EchoDoubleLevelBoon', echoPomTarget: 'PoseidonWeaponBoon' }, {}, {}],
      selectedOptionKey: 'option1',
    });
  });

  it('imports Fields cages and points, Athena and the Nemesis bet', () => {
    const fields = occurrence(imported.project, 'H-r26');
    expect(
      fields.state.kind === 'fieldsCombat' &&
        Object.values(fields.state.cages).map((cage) => cage?.offer.rewardType ?? null),
    ).toEqual(['RoomMoneyDrop', 'MaxManaDrop', null]);
    expect(fields.state.kind === 'fieldsCombat' && fields.state.spatial).toMatchObject({
      optionalPointIdBySlot: { optional1: 627062, optional2: 627063 },
    });
    // The Athena keepsake brought her to the first cage.
    expect(fields.encounters.gorgonResultByPhase['Cage01']).toMatchObject({
      athenaTriggerConditionMet: true,
      athenaOffer: { selectedOptionKey: 'option1' },
    });
    // The recorded entry is the one the previous door leaves, so nothing is authored.
    const entered = simulateProject(catalog, imported.project)
      .route.biomes.flatMap((biome) => ('rewards' in biome ? biome.rewards.roomLayouts : []))
      .find((layout) => layout.owner.occurrenceId === fields.occurrenceId);
    expect(entered?.entry).toMatchObject({ point: { startPointId: 756053 } });
    // H_Combat07's Nemesis cage won her kill race.
    expect(occurrence(imported.project, 'H-r29').encounters.nemesisBetOutcomeByPhase).toEqual({
      Cage01: null,
      Cage02: 'win',
      Cage03: null,
    });
  });

  it('imports each marked Fig Leaf skip exactly and infers none beside it', () => {
    // The Fig Leaf, racked at F_PostBoss01, skipped G_Combat06, H_Combat12's second cage and
    // I_Combat01.
    expect(occurrence(imported.project, 'G-r15').encounters.figLeafSkipByPhase).toEqual({
      Encounter: true,
    });
    expect(occurrence(imported.project, 'H-r26').encounters.figLeafSkipByPhase).toEqual({
      Passive: false,
      Cage01: false,
      Cage02: true,
      Cage03: false,
    });
    expect(occurrence(imported.project, 'I-r34').encounters.figLeafSkipByPhase).toEqual({
      Encounter: true,
    });
    expect(imported.report.entries.filter((entry) => entry.area === 'encounter')).toEqual([]);
  });

  it("places each gathering tool's element in its room and reads Tartarus's non-goal cap", () => {
    expect(imported.project.route.resourcePlacements).toEqual({
      Pickaxe: { biomeKey: 'F', occurrenceId: 'F-r4' },
      Exorcism: { biomeKey: 'F', occurrenceId: 'F-r11:boss' },
      Shovel: null,
      Fishing: null,
    });
    expect(imported.project.route.biomes.find((biome) => biome.biomeKey === 'I')?.state).toEqual({
      maxNonGoalRewards: 5,
    });
  });

  it('reports every value the record did not answer exactly', () => {
    expect(grouped(imported.report)).toEqual({
      // The stamps and the one play their chains allow fix all but seven rooms' action order.
      assumption: { fields: 2, roomActionOrder: 7, traitOffer: 1 },
      // The Spell screen's unpicked options are never saved.
      notInRecord: { pathOfStars: 1 },
    });
    expect(entryLines(imported.report)).toEqual([
      'assumption roomActionOrder r8 occurrence@F-r8',
      // Where each Postboss's unstamped Well purchase or fountain use fell is not saved.
      'assumption roomActionOrder r13 occurrence@F-r11:postboss',
      'assumption roomActionOrder r17 occurrence@G-r17',
      'assumption roomActionOrder r24 occurrence@G-r22:postboss',
      'assumption fields r26 localReward@H-r26-d627866:cage1 -> ReplaceLocalReward(H-r26-d627866 RoomMoneyDrop)',
      'assumption fields r28 localReward@H-r28-d564300:cage1 -> ReplaceLocalReward(H-r28-d564300 MaxManaDrop)',
      'assumption roomActionOrder r29 occurrence@H-r29',
      'assumption roomActionOrder r32 occurrence@H-r30:postboss',
      // Which of its two bought boons' screens came first is not saved.
      'assumption traitOffer r39 traitOffer@I-r39:source -> ReplaceTraitOffer(I-r39 OmegaPoseidonProjectileBoon|AmplifyConeBoon|ElementalHealthBoon#option2)',
      'assumption roomActionOrder r39 occurrence@I-r39',
    ]);
    expect(mismatchLines(imported.report)).toEqual([]);
  });
});

describe('run import of the Underworld death with a starting Spell', () => {
  // Through H_Combat02, whose cage Talent bought five Path of Stars nodes.
  const record = throughRoom(fixture('underworld-930'), 26);
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, record);
  });

  it('takes the starting Spell slot from the Path points its pick added', () => {
    expect(imported.kind).toBe('complete');
    // The opening's Path points rose by two, the third slot's bonus.
    expect(
      occurrence(imported.project, 'F-r0').startingRewardAcquisition?.traitOffersByAcquisitionRole[
        'self'
      ],
    ).toMatchObject({
      giverKey: 'SpellDrop',
      options: [{}, {}, { traitKey: 'SpellMeteorTrait' }],
      selectedOptionKey: 'option3',
      hexTree: { layoutKey: 'Lung' },
    });
  });

  it('imports the Path of Stars nodes a Fields Talent bought', () => {
    const fields = occurrence(imported.project, 'H-r26').state;
    expect(
      fields.kind === 'fieldsCombat' &&
        fields.cages['cage3']?.hexActivationsByAcquisitionRole?.['self'],
    ).toEqual({ selectedNodeKeys: ['1:2', '2:2', '3:2', '4:3', '5:4'] });
    expect(imported.report.rooms![26]).toMatchObject({ verdict: 'accepted' });
  });
});

describe('run import of the abandoned Underworld run', () => {
  const record = fixture('underworld-933-abandoned');

  it("picks Chaos's button from the blessing its curse holds pending, with its saved rolls", () => {
    const imported = projectFromRunRecord(catalog, throughRoom(record, 2));
    expect(reward(imported.project, 'F-r2').traitOffersByAcquisitionRole['self']).toMatchObject({
      kind: 'chaos',
      selectedOptionKey: 'option1',
      blessingKey: 'ChaosManaBlessing',
      rarity: 'Epic',
      curseOptions: [{ curseKey: 'ChaosNoMoneyCurse', requirementCount: 4 }, {}, {}],
      blessingValues: { magick: 68 },
    });
    expect(imported.report.rooms![2]).toMatchObject({ verdict: 'accepted' });
  });

  it("opens Narcissus's Mystery Boon on the god whose screen its room recorded", () => {
    const imported = projectFromRunRecord(catalog, throughRoom(record, 17));
    const room = occurrence(imported.project, 'G-r17');
    const box = room.roomActions.order.find(
      (action) => action.kind === 'interactAcquisitionEntry' && action.entryKey === 'mysteryBoon',
    );
    expect(box).toBeDefined();
    expect(
      box?.kind === 'interactAcquisitionEntry' &&
        room.acquisitionSites?.[box.siteKey]?.pickupEntries?.['mysteryBoon']?.offer,
    ).toEqual({
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
    });
    expect(imported.report.rooms![17]).toMatchObject({ verdict: 'accepted' });
  });
});
