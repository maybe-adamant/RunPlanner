import { describe, expect, it } from 'vitest';

import { catalog, createCatalog } from '@run-planner/hades2-catalog';
import { declarations } from '@run-planner/hades2-catalog/test-support';
import {
  authorTestArtificerReplacement,
  createCompleteFGAnomalyProject,
  createCompleteFGProject,
  createGoldenFGHProject,
  goldenFBiome,
  replaceNemesisRandomEventInteraction,
  goldenFStartId,
  goldenGBiome,
  goldenHBiome,
  goldenGOccurrenceId,
  goldenFOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import {
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  replaceTestShopOfferActions,
  hubVisitActions,
  purchaseTestHermesShrineOffer,
  replaceTestPlacedItem,
  settleTestEdit,
  stockTestProject,
} from '@run-planner/test-fixtures/shared';
import {
  repinBoughtStygianWellSlot,
  restockAndBuyStygianWellRefill,
} from '../support/stygian-well';
import {
  loadUnderworldFGHICheckpoint,
  loadUnderworldFPoolCheckpoint,
  loadUnderworldFStygianWellCheckpoint,
  loadUnderworldAutomaticBossCheckpoint,
  loadUnderworldFigLeafCheckpoint,
  loadUnderworldGorgonAthenaCheckpoint,
  loadUnderworldIxionChaosCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadSurfaceShrineTravelDealCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  loadSurfaceNOProject,
  loadSurfaceNOPQProject,
  loadSurfaceNStoryBoardProject,
  nBiome,
  nOccurrenceId,
  oBiome,
  oOccurrenceIds,
  qBiome,
} from '@run-planner/test-fixtures/surface';
import {
  applyProjectCommand,
  acquisitionSiteFromStorageKey,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createAcquisitionRoleAddress,
  createEncounterPhaseAddress,
  createGorgonPhaseAddress,
  createExitSelectionAddress,
  createHubDecisionAddress,
  createRouteAddress,
  createStartingRewardAddress,
  createFountainRarityOutcomeAddress,
  createKeepsakeEquipResultAddress,
  createLevelResolutionAddress,
  createNemesisRandomEventAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createPostbossKeepsakeSelectionAddress,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createRouteStartKeepsakeSelectionAddress,
  createShopOfferAddress,
  createInfernalContractPedestalAddress,
  createTraitOfferAddress,
  createRoomActionAddress,
  roomActionKey,
  semanticAddressKey,
} from '../../src/authored-project';
import { simulateProjectAssembly } from '../../src/simulation';
import type { CompleteValidBiomeProjectEvaluation } from '../../src/simulation/evaluation/evaluation-products';
import {
  assembleExecutionProduct,
  compileExecutionPlan,
  encodeExecutionPlan,
} from '../../src/execution-plan';
import { assembleTimelineRelations } from '../../src/execution-plan/assembly/timeline-relations';
import { assembleExecutionOverview } from '../../src/execution-plan/assembly/overview';
import { orderedExecutionRooms } from '../../src/execution-plan/assembly/route';
import { executionTimelineTransactions } from '../../src/execution-plan/assembly/timeline-transactions';
import { traitOffer as decodeExecutionTraitOffer } from '../../src/execution-plan/codec/rewards';
import { overview as decodeExecutionOverview } from '../../src/execution-plan/codec/overview';
import { transaction as decodeExecutionTransaction } from '../../src/execution-plan/codec/timeline';
import type {
  ExecutionRunStateDiagnostic,
  ExecutionTimelineTransaction,
} from '../../src/execution-plan/model';
import {
  EMPTY_PLANNER_TIMELINE_FACTS,
  mergePlannerTimelineFacts,
  type PlannerTimelineFacts,
} from '../../src/simulation/timeline-facts';
import { surfaceQShopCorrelationProject } from './support/surface-q-shop-correlation-fixture';
import { timePieceArtificerChildProject } from './support/time-piece-fixture';
import { reachedFrontier } from '../support/reward-frontier';
import { transcendentEmbryoLanding } from '../support/timed-outcomes';

function fOnlyProject(project = createCompleteFGProject()) {
  return Object.freeze({
    ...project,
    route: Object.freeze({
      ...project.route,
      biomes: Object.freeze(project.route.biomes.slice(0, 1)),
    }),
  });
}

function withFigLeaf(project: ReturnType<typeof createCompleteFGProject>) {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
    keepsakeKey: 'SkipEncounterKeepsake',
  });
}

/** The plan's product once an edit has stocked the stock its changes left blank or stale. */
function productFor(project: ReturnType<typeof createCompleteFGProject>) {
  return assembleExecutionProduct({
    assembly: simulateProjectAssembly(catalog, stockTestProject(project)),
    catalog,
  });
}

function artificerCreatedBoonProject() {
  const source = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
  let project = applyProjectCommand(createCompleteFGProject(), catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: 'Underworld' },
    arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
  });
  project = authorTestArtificerReplacement(
    project,
    catalog,
    createAcquisitionRoleAddress(source, 'self'),
    Object.freeze({
      offer: Object.freeze({
        rewardType: 'Boon',
        payload: Object.freeze({ kind: 'BoonSource' as const, source: 'ZeusUpgrade' }),
      }),
      traitOffersByAcquisitionRole: Object.freeze({ source: null }),
      dispositionByAcquisitionRole: Object.freeze({
        source: Object.freeze({ kind: 'normal' as const }),
      }),
    }),
  );
  return fOnlyProject(authorTestTraitsAndRequiredItems(project));
}

function timePieceCreatedBoonProject() {
  const source = createIncomingRewardAddress(goldenFBiome, goldenFStartId);
  let project = applyProjectCommand(createCompleteFGProject(), catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
    keepsakeKey: 'GoldifyKeepsake',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Underworld'),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceAcquisitionDisposition',
    acquisition: createAcquisitionRoleAddress(source, 'source'),
    value: { kind: 'timePiece' },
  });
  return fOnlyProject(authorTestTraitsAndRequiredItems(project));
}

function narcissusMysteryBoonProject(includePickup = true) {
  let project = createCompleteFGProject();
  const occurrence = project.route.biomes
    .find((biome) => biome.biomeKey === 'G')
    ?.topology?.occurrences.find((room) => room.gameName === 'G_Story01');
  if (occurrence === undefined) throw new Error('Golden G project lacks Narcissus');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(
      createEncounterPhaseAddress(
        goldenGBiome,
        { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
        'Encounter',
      ),
      'selection',
    ),
    value: {
      kind: 'traits',
      giverKey: 'Narcissus',
      options: [{ traitKey: 'NarcissusA' }, { traitKey: 'NarcissusI' }, { traitKey: 'NarcissusC' }],
      selectedOptionKey: 'option2',
    },
  });
  const updated = project.route.biomes
    .find((biome) => biome.biomeKey === 'G')
    ?.topology?.occurrences.find((room) => room.occurrenceId === occurrence.occurrenceId);
  const generated = Object.entries(updated?.acquisitionSites ?? {}).find(([, site]) =>
    Object.hasOwn(site.pickupEntries ?? {}, 'mysteryBoon'),
  );
  const generatedSite =
    generated === undefined
      ? undefined
      : acquisitionSiteFromStorageKey(
          createOccurrenceAddress(goldenGBiome, occurrence.occurrenceId),
          generated[0],
        );
  if (generated === undefined || generatedSite === undefined)
    throw new Error('Narcissus did not create its Mystery Boon');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry: createAcquisitionEntryAddress(generatedSite, 'mysteryBoon'),
    value: {
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'HeraUpgrade' },
    },
  });
  // The owner picks up Mixed Blessings' Mystery Boon right after talking to Narcissus.
  if (includePickup) {
    const reference = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey: generated[0],
      entryKey: 'mysteryBoon',
    };
    const order =
      project.route.biomes
        .find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find((room) => room.occurrenceId === occurrence.occurrenceId)
        ?.roomActions.order ?? [];
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(
        goldenGBiome,
        occurrence.occurrenceId,
        roomActionKey(reference),
      ),
      reference,
      index: order.findIndex((candidate) => candidate.kind === 'interactEncounter') + 1,
    });
  }
  return authorTestTraitsAndRequiredItems(project);
}

function onionObligationProject() {
  let project = createCompleteFGProject();
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceFearVowRank',
    route: createRouteAddress('Underworld'),
    vowKey: 'BoonSkipShrineUpgrade',
    rank: 1,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Underworld'),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
  });
  return fOnlyProject(authorTestTraitsAndRequiredItems(project));
}

function automaticOutcomeProject() {
  let project = createCompleteFGProject();
  const selection = createRouteStartKeepsakeSelectionAddress('Underworld');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection,
    keepsakeKey: 'RandomBlessingKeepsake',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTranscendentEmbryoEquipResult',
    result: createKeepsakeEquipResultAddress(selection, 'transcendentEmbryo'),
    value: { blessingKey: 'ChaosWeaponBlessing', blessingValues: { damageBonus: 0.7 } },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTranscendentEmbryoTransformation',
    outcome: transcendentEmbryoLanding(project, selection, 1),
    value: { blessingKey: 'ChaosElementalBlessing', blessingValues: {} },
  });
  const growthReward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(6, 1));
  project = replaceTestPlacedItem(project, {
    kind: 'ReplaceIncomingReward',
    reward: growthReward,
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'DemeterUpgrade' } },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(growthReward, 'source'),
    value: {
      kind: 'traits',
      giverKey: 'Demeter',
      options: [
        { traitKey: 'BoonGrowthBoon', rarity: 'Epic' },
        { traitKey: 'DemeterManaBoon', rarity: 'Epic' },
        { traitKey: 'PlantHealthBoon', rarity: 'Epic' },
      ],
      selectedOptionKey: 'option1',
    },
  });
  const frontier = simulateProjectAssembly(catalog, fOnlyProject(project));
  const missing = frontier.evaluation.findings.find(
    (finding) => finding.code === 'steadyGrowthOutcomeMissing',
  )?.origin;
  if (missing?.kind !== 'steadyGrowthOutcome')
    throw new Error('automatic outcome fixture did not reach Steady Growth');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceSteadyGrowthTarget',
    outcome: missing,
    targetTraitKey: 'ApolloWeaponBoon',
  });
  return fOnlyProject(project);
}

function nemesisFreeItemProject() {
  const occurrenceId = goldenFOccurrenceId(5, 1);
  const phase = createEncounterPhaseAddress(
    goldenFBiome,
    { kind: 'occurrence', occurrenceId },
    'Encounter',
  );
  let project = applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
    kind: 'SelectEncounter',
    phase,
    encounterKey: 'NemesisRandomEvent',
  });
  project = replaceNemesisRandomEventInteraction(
    project,
    createNemesisRandomEventAddress(phase),
    { kind: 'freeItem' },
    { rewardType: 'EmptyMaxHealthDrop' },
  );
  return fOnlyProject(authorTestTraitsAndRequiredItems(project));
}

function postbossKeepsakeOrderProject(
  keepsakeKey: 'FountainRarityKeepsake' | 'GoldifyKeepsake',
  rackIndex: 0 | 1,
) {
  const occurrenceId = createOccurrenceId('golden-f-preboss-shop:postboss');
  const occurrence = createOccurrenceAddress(goldenFBiome, occurrenceId);
  let project = applyProjectCommand(createCompleteFGProject(), catalog, {
    kind: 'ReplacePostbossKeepsake',
    selection: createPostbossKeepsakeSelectionAddress(occurrence),
    keepsakeKey,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'MoveRoomAction',
    action: createRoomActionAddress(
      goldenFBiome,
      occurrenceId,
      roomActionKey({ kind: 'interactKeepsakeRack' }),
    ),
    toIndex: rackIndex,
  });
  if (keepsakeKey === 'FountainRarityKeepsake' && rackIndex === 0)
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFountainRarityTarget',
      outcome: createFountainRarityOutcomeAddress(
        createRoomActionAddress(goldenFBiome, occurrenceId, roomActionKey({ kind: 'useFountain' })),
      ),
      targetTraitKey: 'ApolloWeaponBoon',
    });
  return fOnlyProject(authorTestTraitsAndRequiredItems(project));
}

describe('engine-owned F/G execution semantic product', () => {
  it('encodes the Gorgon Athena export and rejects missing settled coverage', () => {
    const occurrenceId = goldenGOccurrenceId(1, 1);
    const phase = createEncounterPhaseAddress(
      goldenGBiome,
      { kind: 'occurrence', occurrenceId },
      'Encounter',
    );
    const project = loadUnderworldGorgonAthenaCheckpoint();
    const assembly = simulateProjectAssembly(catalog, project);
    const product = assembleExecutionProduct({ assembly, catalog });
    expect(() => encodeExecutionPlan(compileExecutionPlan({ product }))).not.toThrow();
    const biome = assembly.evaluation.route.biomes.find(
      (candidate): candidate is CompleteValidBiomeProjectEvaluation =>
        candidate.biomeKey === 'G' &&
        candidate.authoring === 'complete' &&
        candidate.validity === 'valid',
    );
    if (biome === undefined) throw new Error('missing complete G');
    const room = orderedExecutionRooms([biome]).find(
      (candidate) => candidate.occurrenceId === occurrenceId,
    );
    if (room === undefined) throw new Error('missing Gorgon room');
    const address = semanticAddressKey(
      createTraitOfferAddress(createGorgonPhaseAddress(phase), 'gorgonAthena'),
    );
    expect(() =>
      executionTimelineTransactions(
        room,
        {
          ...biome,
          rewards: {
            ...biome.rewards,
            selectedTraitOffers: biome.rewards.selectedTraitOffers.filter(
              (offer) => semanticAddressKey(offer.address) !== address,
            ),
          },
        },
        mergePlannerTimelineFacts(
          room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
          biome.rewards.timelineFacts,
        ),
      ),
    ).toThrow('missing Gorgon trait offer');
  });

  it('publishes the complete N Hub board and generated unvisited local slots without restores', () => {
    const source = loadSurfaceNOProject();
    const project = Object.freeze({
      ...source,
      route: Object.freeze({
        ...source.route,
        biomes: Object.freeze(source.route.biomes.slice(0, 1)),
      }),
    });
    const product = assembleExecutionProduct({
      assembly: simulateProjectAssembly(catalog, authorTestTraitsAndRequiredItems(project)),
      catalog,
    });
    const preHub = product.occurrences.find((entry) => entry.id === 'surface-n-prehub');
    expect(preHub?.overview.hub?.room.gameName).toBe('N_Hub');
    expect(preHub?.overview.hub?.slots.length).toBeGreaterThan(8);
    expect(
      preHub?.overview.hub?.slots.some(
        (slot) => !product.selectedOccurrenceIds.includes(slot.room.id),
      ),
    ).toBe(true);
    const main = product.occurrences.find((entry) =>
      entry.overview.localSlots?.some(
        (slot) =>
          slot.generation === 'generated' &&
          !product.selectedOccurrenceIds.includes(slot.room?.id ?? ''),
      ),
    );
    expect(main?.overview.localSlots).toBeDefined();
    expect(
      product.occurrences.some(
        (entry) =>
          !product.selectedOccurrenceIds.includes(entry.id) &&
          entry.overview.localSlots === undefined &&
          preHub?.overview.hub?.slots.some((slot) => slot.room.id === entry.id),
      ),
    ).toBe(true);
    const notGenerated = product.occurrences.flatMap((entry) =>
      (entry.overview.localSlots ?? []).filter((slot) => slot.generation === 'notGenerated'),
    );
    expect(notGenerated.length).toBeGreaterThan(0);
    expect(notGenerated.every((slot) => slot.room === undefined && slot.reward === undefined)).toBe(
      true,
    );
    expect(product.selectedOccurrenceIds).not.toContain('N_Hub');
    expect(product.occurrences.some((entry) => entry.gameName === 'N_Hub')).toBe(false);
    expect(() => encodeExecutionPlan(compileExecutionPlan({ product }))).not.toThrow();
  });
  it('publishes O ShipCombat wheel cohorts and their picked choices as one DAG', () => {
    const product = productFor(loadSurfaceNOProject());
    const shipRooms = product.occurrences.filter(
      (occurrence) => occurrence.overview.rewardWheels !== undefined,
    );
    expect(shipRooms.length).toBeGreaterThan(0);
    for (const room of shipRooms) {
      const wheels = room.overview.rewardWheels!;
      expect(wheels.length).toBeGreaterThan(0);
      for (const wheel of wheels) {
        expect(wheel.offerCount).toBe(wheel.offers.length);
        expect(new Set(wheel.offers.map((offer) => offer.offerKey)).size).toBe(wheel.offers.length);
        expect(wheel.offers.map((offer) => offer.offerKey)).toContain(wheel.pickedOfferKey);
        const choice = room.timeline.transactions.find(
          (transaction) =>
            transaction.kind === 'chooseRewardWheel' && transaction.wheelKey === wheel.wheelKey,
        );
        expect(choice).toMatchObject({
          kind: 'chooseRewardWheel',
          wheelKey: wheel.wheelKey,
          pickedOfferKey: wheel.pickedOfferKey,
          window: { kind: 'shipPreCombat', wheelKey: wheel.wheelKey },
        });
        const pickup = room.timeline.transactions.find(
          (transaction) =>
            transaction.kind === 'acquisition' &&
            transaction.sourceOwner.includes('rewardWheelOffer') &&
            transaction.sourceOwner.includes(wheel.wheelKey),
        );
        expect(pickup).toBeDefined();
        if (pickup?.kind !== 'acquisition' || choice?.kind !== 'chooseRewardWheel')
          throw new Error('wheel transaction missing');
        expect(room.timeline.dependencies).toContainEqual({
          owner: pickup.owner,
          afterOwner: choice.owner,
        });
        expect(pickup.reward).toEqual(
          wheel.offers.find((offer) => offer.offerKey === wheel.pickedOfferKey)?.reward,
        );
        expect(
          decodeExecutionOverview(JSON.parse(JSON.stringify(room.overview)), 'O overview'),
        ).toEqual(room.overview);
        expect(
          decodeExecutionTransaction(JSON.parse(JSON.stringify(choice)), 'O wheel choice'),
        ).toEqual(choice);
        expect(
          decodeExecutionTransaction(JSON.parse(JSON.stringify(pickup)), 'O wheel pickup'),
        ).toEqual(pickup);
      }
    }
  });
  it.each([
    [
      'hub',
      () => loadSurfaceNOProject(),
      createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-combat02')),
    ],
    [
      'side room',
      () => loadSurfaceNOProject(),
      createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-combat05-sideDoor1')),
    ],
    [
      'wheel',
      () => loadSurfaceNOProject(),
      createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat04, 'wheel1', 'offer1'),
    ],
    [
      'cage',
      () => createGoldenFGHProject(),
      createLocalRewardAddress(
        goldenHBiome,
        createOccurrenceId('golden-h-combat02'),
        'cages',
        'cage1',
      ),
    ],
  ] as const)('publishes a Timepieced %s reward as a goldify acquisition', (_, build, source) => {
    const kept = applyProjectCommand(build(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress(source.routeKey),
      keepsakeKey: 'GoldifyKeepsake',
    });
    const project = applyProjectCommand(kept, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(source, 'self'),
      value: { kind: 'timePiece' },
    });
    const acquisitionOf = (target: typeof product) =>
      target.occurrences
        .find((candidate) => candidate.id === source.occurrenceId)
        ?.timeline.transactions.find(
          (transaction) =>
            transaction.kind === 'acquisition' &&
            transaction.sourceOwner === semanticAddressKey(source),
        );
    const product = productFor(project);
    const room = product.occurrences.find((candidate) => candidate.id === source.occurrenceId)!;
    expect(product.selectedOccurrenceIds).toContain(source.occurrenceId);
    expect(room).toBeDefined();
    expect(room.roomExitConformance?.facts.some((fact) => fact.kind === 'keepsakeEffects')).toBe(
      true,
    );
    // The goldified pickup is published where taking it would be, as a goldify role.
    const taken = acquisitionOf(productFor(kept));
    const goldified = acquisitionOf(product);
    if (taken?.kind !== 'acquisition' || goldified?.kind !== 'acquisition')
      throw new Error('the pickup publishes no acquisition');
    expect(goldified.owner).toBe(taken.owner);
    expect(goldified.window).toEqual(taken.window);
    expect(goldified.reward).toEqual(taken.reward);
    expect(goldified.roles).toEqual([
      expect.objectContaining({
        role: 'self',
        disposition: 'goldify',
        lifecyclePoint: taken.roles[0]!.lifecyclePoint,
        gameName: taken.roles[0]!.gameName,
      }),
    ]);
    expect(taken.roles.map((role) => role.disposition)).toEqual(['normal']);
    expect(room.timeline.obligations.some((entry) => entry.owner === goldified.owner)).toBe(false);
    expect(() => encodeExecutionPlan(compileExecutionPlan({ product }))).not.toThrow();
    if (source.kind === 'rewardWheelOffer') {
      expect(
        room.timeline.transactions.some((transaction) => transaction.kind === 'chooseRewardWheel'),
      ).toBe(true);
    }
  });

  it('publishes both ShipCombat phase counts and wheel cohort widths', () => {
    const occurrence = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    const wheel = createRewardWheelAddress(oBiome, oOccurrenceIds.combat07, 'wheel1');
    let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence,
      encounterCount: 3,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOfferCount',
      wheel,
      offerCount: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel1', 'offer2'),
      value: { rewardType: 'MetaCardPointsCommonBigDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelStore',
      wheel: createRewardWheelAddress(oBiome, oOccurrenceIds.combat07, 'wheel2'),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel2', 'offer1'),
      value: { rewardType: 'RoomMoneyDrop' },
    });
    // The owner collects each wheel's choice and pickup.
    const room = productFor(authorTestTraitsAndRequiredItems(project)).occurrences.find(
      (candidate) => candidate.id === occurrence.occurrenceId,
    );
    expect(room?.overview.encounterPhases.map((phase) => phase.slotKey)).toEqual([
      'Intro',
      'Combat1',
      'Combat2',
    ]);
    expect(room?.overview.rewardWheels?.map((entry) => entry.offerCount)).toEqual([2, 1]);
    const wheelChoices = room?.timeline.transactions.filter(
      (transaction) => transaction.kind === 'chooseRewardWheel',
    );
    const wheelPickups = room?.timeline.transactions.filter(
      (transaction) =>
        transaction.kind === 'acquisition' && transaction.window.kind === 'shipPostCombat',
    );
    expect(wheelChoices?.map((transaction) => transaction.wheelKey)).toEqual(['wheel1', 'wheel2']);
    expect(
      wheelPickups?.flatMap((transaction) =>
        transaction.window.kind === 'shipPostCombat' ? [transaction.window.wheelKey] : [],
      ),
    ).toEqual(['wheel1', 'wheel2']);

    const baseline = productFor(loadSurfaceNOProject()).occurrences.find(
      (candidate) => candidate.id === occurrence.occurrenceId,
    );
    expect(baseline?.overview.encounterPhases.map((phase) => phase.slotKey)).toEqual([
      'Intro',
      'Combat1',
    ]);
    expect(baseline?.overview.rewardWheels?.map((entry) => entry.offerCount)).toEqual([1]);
  });
  it('assembles G Anomaly provenance, authored success, ordinary replacement, and fixed return', () => {
    const product = productFor(createCompleteFGAnomalyProject());
    const anomaly = product.occurrences.find((occurrence) => occurrence.anomaly !== undefined);
    expect(anomaly?.anomaly).toEqual({ replacedRoomGameName: 'G_Combat03', success: true });
    expect(anomaly?.gameName).toBe('B_Combat01');
    expect(anomaly?.doors.kind).toBe('fixed');
    if (anomaly?.doors.kind !== 'fixed') throw new Error('expected fixed Anomaly return');
    expect(anomaly.doors.target.gameName).toBe('G_Combat10');
    expect(anomaly.doors.target.id).not.toBe(anomaly.id);
    expect(product.selectedOccurrenceIds).toContain(anomaly.id);
    expect(product.selectedOccurrenceIds).toContain(anomaly.doors.target.id);
    expect(anomaly.doors).not.toHaveProperty('reward');

    const failed = productFor(createCompleteFGAnomalyProject(false)).occurrences.find(
      (occurrence) => occurrence.anomaly !== undefined,
    );
    expect(failed?.anomaly).toEqual({ replacedRoomGameName: 'G_Combat03', success: false });
  });

  it('assembles lazily and keeps the route cursor separate from complete occurrences', () => {
    const product = productFor(fOnlyProject());
    expect(product).not.toHaveProperty('planFingerprint');
    expect(product.selectedOccurrenceIds[0]).toBe('golden-f-start');
    expect(product.selectedOccurrenceIds.length).toBeGreaterThan(1);
    expect(product.occurrences.length).toBeGreaterThan(product.selectedOccurrenceIds.length);
    expect(product.occurrences[0]).not.toHaveProperty('entered');
    expect(product.occurrences.every((occurrence) => !('trace' in occurrence))).toBe(true);
    expect(product.occurrences.every((occurrence) => !('outgoing' in occurrence))).toBe(true);
  });

  it('assembles Overview, normal Doors, planner-owned timeline nodes, and diagnostic-only Run State', () => {
    const product = productFor(createCompleteFGProject());
    const opening = product.occurrences[0]!;
    expect(opening.overview.encounterPhases.length).toBeGreaterThan(0);
    expect(opening.doors.kind).toBe('batch');
    if (opening.doors.kind === 'batch') {
      expect(opening.doors.targets.length).toBeGreaterThan(0);
      expect(opening.doors.targets[0]).not.toHaveProperty('picked');
      expect(opening.doors.targets[0]).not.toHaveProperty('type');
    }
    expect(opening.diagnostics?.roomEntered?.checkpoint).toBe('roomEntered');
    expect(opening.diagnostics?.beforeRoomExit?.checkpoint).toBe('beforeRoomExit');
    expect(opening.diagnostics?.roomEntered).not.toEqual(opening.diagnostics?.beforeRoomExit);
    expect(opening.timeline.transactions.length).toBeGreaterThan(0);
    expect(opening.doors.kind).not.toBe('terminal');
    expect(opening.timeline.transactions.every((transaction) => !('required' in transaction))).toBe(
      true,
    );
    expect(opening.timeline.dependencies).toEqual(expect.any(Array));
  });

  it('projects canonical room actions as ordered guide rows without changing transaction ownership', () => {
    const ordinary = productFor(createCompleteFGProject());
    for (const occurrence of ordinary.occurrences) {
      const owners = new Set(
        occurrence.timeline.transactions.map((transaction) => transaction.owner),
      );
      expect(new Set(occurrence.roomGuide.map((row) => row.key)).size).toBe(
        occurrence.roomGuide.length,
      );
      for (const row of occurrence.roomGuide) {
        if (row.transactionOwner !== undefined) expect(owners.has(row.transactionOwner)).toBe(true);
      }
    }
    const unentered = ordinary.occurrences.find(
      (occurrence) => !ordinary.selectedOccurrenceIds.includes(occurrence.id),
    );
    expect(unentered?.roomGuide).toEqual([]);

    const fieldsProduct = productFor(loadUnderworldFGHICheckpoint());
    const orderedFields = fieldsProduct.occurrences.find(
      (occurrence) => occurrence.id === 'golden-h-combat05',
    );

    const reversedCages = fieldsProduct.occurrences.find(
      (occurrence) => occurrence.id === 'golden-h-combat02',
    );
    const kindOf = (row: { readonly key: string }) => (JSON.parse(row.key) as [string])[0];
    expect(
      reversedCages?.roomGuide
        .filter((row) => kindOf(row) === 'completeFieldsCage')
        .map(({ verb, subject, qualifiers }) => ({ verb, subject, qualifiers })),
    ).toEqual([
      {
        verb: 'unlock',
        subject: {
          kind: 'reward',
          rewardType: 'MaxManaDrop',
        },
        qualifiers: { place: { kind: 'cage', index: 2 } },
      },
      {
        verb: 'unlock',
        subject: {
          kind: 'reward',
          rewardType: 'MaxHealthDrop',
        },
        qualifiers: { place: { kind: 'cage', index: 1 } },
      },
    ]);
    expect(
      reversedCages?.roomGuide
        .filter((row) => kindOf(row) === 'completeFieldsCage')
        .every((row) => row.transactionOwner === undefined),
    ).toBe(true);
    expect(orderedFields?.roomGuide.map(kindOf)).toEqual([
      'completeFieldsCage',
      'interactLocalReward',
      'completeFieldsCage',
      'interactLocalReward',
      'completeFieldsCage',
      'interactLocalReward',
      'chooseExit',
    ]);
    expect(
      orderedFields?.roomGuide.flatMap((row) =>
        kindOf(row) === 'interactLocalReward' && row.transactionOwner !== undefined
          ? [row.transactionOwner]
          : [],
      ),
    ).toEqual(
      orderedFields?.timeline.transactions.flatMap((transaction) =>
        transaction.kind === 'acquisition' ? [transaction.owner] : [],
      ),
    );

    const pool = productFor(authorTestTraitsAndRequiredItems(loadUnderworldFPoolCheckpoint()));
    const sale = pool.occurrences
      .flatMap((occurrence) => occurrence.roomGuide)
      .find((row) => kindOf(row) === 'sellPurgingPoolTrait');
    expect(sale).toMatchObject({
      verb: 'sell',
      subject: {
        kind: 'trait',
        traitKey: expect.any(String),
      },
      qualifiers: { slot: expect.any(Number) },
    });
    expect(sale).not.toHaveProperty('transactionOwner');

    const well = productFor(
      authorTestTraitsAndRequiredItems(loadUnderworldFStygianWellCheckpoint()),
    );
    expect(
      well.occurrences
        .flatMap((occurrence) => occurrence.roomGuide)
        .some(
          (row) =>
            kindOf(row) === 'purchaseStygianWellOffer' &&
            row.verb === 'buy' &&
            row.subject.kind === 'shopItem',
        ),
    ).toBe(true);

    // A Time Piece goldifies the reward it would have collected; the row joins that
    // pickup's goldify acquisition.
    const timePieced = productFor(timePieceCreatedBoonProject());
    const goldifyOwners = new Set(
      timePieced.occurrences.flatMap((occurrence) =>
        occurrence.timeline.transactions.flatMap((transaction) =>
          transaction.kind === 'acquisition' &&
          transaction.roles.some((role) => role.disposition === 'goldify')
            ? [transaction.owner]
            : [],
        ),
      ),
    );
    const goldifyRows = timePieced.occurrences
      .flatMap((occurrence) => occurrence.roomGuide)
      .filter((row) => row.verb === 'goldify');
    expect(goldifyRows.map(({ subject, qualifiers }) => ({ subject, qualifiers }))).toContainEqual({
      subject: {
        kind: 'reward',
        rewardType: 'Boon',
        source: 'ApolloUpgrade',
      },
      // The native pickup the walk saw the Time Piece destroy.
      qualifiers: { pickupName: 'ApolloUpgrade' },
    });
    expect(goldifyRows.length).toBeGreaterThan(0);
    for (const row of goldifyRows) expect(goldifyOwners.has(row.transactionOwner!)).toBe(true);

    const surface = productFor(loadSurfaceNOProject());
    expect(
      surface.occurrences
        .flatMap((occurrence) => occurrence.roomGuide)
        .some(
          (row) =>
            kindOf(row) === 'chooseRewardWheel' &&
            row.verb === 'choose' &&
            row.qualifiers.place?.kind === 'wheel',
        ),
    ).toBe(true);
    const fields = productFor(createGoldenFGHProject());
    expect(
      fields.occurrences
        .flatMap((occurrence) => occurrence.roomGuide)
        .some((row) => kindOf(row) === 'completeFieldsCage' && row.transactionOwner === undefined),
    ).toBe(true);
  });

  it('publishes exact Fig Leaf results only for supported encounter phases', () => {
    const positive = productFor(loadUnderworldFigLeafCheckpoint()).occurrences.find(
      (occurrence) => occurrence.id === goldenFOccurrenceId(2, 1),
    );
    expect(positive?.overview.encounterPhases).toContainEqual(
      expect.objectContaining({
        encounterKey: 'GeneratedF',
        kind: 'combat',
        figLeafSkip: true,
      }),
    );

    const negativeProject = withFigLeaf(createCompleteFGProject());
    const negative = productFor(negativeProject).occurrences.find(
      (occurrence) => occurrence.id === goldenFOccurrenceId(2, 1),
    );
    expect(negative?.overview.encounterPhases).toContainEqual(
      expect.objectContaining({ slotKey: 'Encounter', figLeafSkip: false }),
    );

    const absent = productFor(createCompleteFGProject()).occurrences.find(
      (occurrence) => occurrence.id === goldenFOccurrenceId(2, 1),
    );
    expect(absent?.overview.encounterPhases[0]).not.toHaveProperty('figLeafSkip');

    const blockedProject = withFigLeaf(createCompleteFGProject({ pickedMiniboss: 'G_MiniBoss02' }));
    const blocked = productFor(blockedProject).occurrences.find(
      (occurrence) => occurrence.id === goldenGOccurrenceId(6, 1),
    );
    expect(blocked?.overview.encounterPhases[0]).not.toHaveProperty('figLeafSkip');
  });

  it('publishes the exact native item created by a Nemesis free-item event', () => {
    const occurrence = productFor(nemesisFreeItemProject()).occurrences.find(
      (candidate) => candidate.id === goldenFOccurrenceId(5, 1),
    );
    const interaction = occurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'encounterInteraction' &&
        transaction.resolution?.kind === 'nemesisRandomEvent',
    );
    expect(interaction).toMatchObject({
      kind: 'encounterInteraction',
      resolution: {
        kind: 'nemesisRandomEvent',
        outcome: { kind: 'freeItem', itemGameName: 'EmptyMaxHealthDrop' },
      },
    });
  });

  it('publishes Artificer production and Mystery Boon owner relations', () => {
    const artificer = productFor(artificerCreatedBoonProject());
    const generated = artificer.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find(
        (transaction) =>
          transaction.kind === 'acquisition' &&
          transaction.roles.some((role) => role.producer?.kind === 'artificerReplacement'),
      );
    expect(generated).toBeDefined();
    if (generated?.kind !== 'acquisition') throw new Error('Artificer transaction is missing');
    const producer = generated.roles.find((role) => role.producer !== undefined)?.producer;
    expect(producer).toMatchObject({ kind: 'artificerReplacement', sourceRole: 'self' });
    expect(generated.owner).not.toBe(producer?.sourceOwner);
    const sourceOwner = artificer.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find(
        (transaction) =>
          transaction.kind === 'acquisition' && transaction.sourceOwner === producer?.sourceOwner,
      )?.owner;
    expect(sourceOwner).toBeDefined();
    const sourceTransaction = artificer.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find(
        (transaction) => transaction.kind === 'acquisition' && transaction.owner === sourceOwner,
      );
    expect(sourceTransaction).toBeDefined();
    expect(sourceTransaction?.kind === 'acquisition' && sourceTransaction.roles).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'self', disposition: 'artificer' })]),
    );
    if (sourceTransaction?.kind !== 'acquisition')
      throw new Error('Artificer source transaction is missing');
    expect(
      sourceTransaction.roles.find((role) => role.disposition === 'artificer'),
    ).not.toHaveProperty('replacement');
    expect(
      artificer.occurrences.some((occurrence) =>
        occurrence.timeline.dependencies.some(
          (dependency) =>
            dependency.owner === generated.owner && dependency.afterOwner === sourceOwner,
        ),
      ),
    ).toBe(true);
    expect(generated.owner.length).toBeGreaterThan(256);
    expect(() => encodeExecutionPlan(compileExecutionPlan({ product: artificer }))).not.toThrow();

    const timePiece = productFor(timePieceCreatedBoonProject());
    expect(
      timePiece.occurrences
        .flatMap((occurrence) => occurrence.timeline.transactions)
        .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
        .filter((role) => role.gameName === 'ApolloUpgrade')
        .map((role) => role.disposition),
    ).toEqual(['goldify']);
    expect(
      timePiece.occurrences.some((occurrence) =>
        occurrence.roomExitConformance?.facts.some((fact) => fact.kind === 'keepsakeEffects'),
      ),
    ).toBe(true);
    expect(() => encodeExecutionPlan(compileExecutionPlan({ product: timePiece }))).not.toThrow();

    const timePieceChild = productFor(timePieceArtificerChildProject());
    const timePieceChildTransactions = timePieceChild.occurrences.flatMap(
      (occurrence) => occurrence.timeline.transactions,
    );
    // A goldified Artificer replacement is its own produced child, after its source.
    const timePieceChildSource = timePieceChildTransactions.find(
      (transaction) =>
        transaction.kind === 'acquisition' &&
        transaction.roles.some((role) => role.disposition === 'artificer'),
    );
    const timePieceChildReplacement = timePieceChildTransactions.find(
      (transaction) =>
        transaction.kind === 'acquisition' &&
        transaction.roles.some((role) => role.producer?.kind === 'artificerReplacement'),
    );
    if (
      timePieceChildSource?.kind !== 'acquisition' ||
      timePieceChildReplacement?.kind !== 'acquisition'
    )
      throw new Error('the goldified Artificer replacement is not published');
    expect(timePieceChildReplacement.reward).toEqual(
      expect.objectContaining({ rewardType: 'Boon', source: 'ZeusUpgrade' }),
    );
    expect(timePieceChildReplacement.roles).toEqual([
      expect.objectContaining({
        disposition: 'goldify',
        gameName: 'ZeusUpgrade',
        producer: expect.objectContaining({
          kind: 'artificerReplacement',
          sourceOwner: timePieceChildSource.sourceOwner,
          sourceRole: 'self',
        }),
      }),
    ]);
    expect(
      timePieceChild.occurrences.some((occurrence) =>
        occurrence.timeline.dependencies.some(
          (dependency) =>
            dependency.owner === timePieceChildReplacement.owner &&
            dependency.afterOwner === timePieceChildSource.owner,
        ),
      ),
    ).toBe(true);
    expect(
      timePieceChild.occurrences.some((occurrence) =>
        occurrence.roomExitConformance?.facts.some((fact) => fact.kind === 'keepsakeEffects'),
      ),
    ).toBe(true);
    expect(() =>
      encodeExecutionPlan(compileExecutionPlan({ product: timePieceChild })),
    ).not.toThrow();

    const mystery = productFor(narcissusMysteryBoonProject());
    const mysteryTransaction = mystery.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find(
        (transaction) =>
          transaction.kind === 'acquisition' && transaction.reward.rewardType === 'BlindBoxLoot',
      );
    expect(mysteryTransaction).toBeDefined();
    if (mysteryTransaction?.kind !== 'acquisition')
      throw new Error('Mystery Boon transaction is missing');
    expect(mysteryTransaction.roles.map((role) => role.role)).toEqual(
      expect.arrayContaining(['box', 'hiddenSource']),
    );
    const mysteryOccurrence = mystery.occurrences.find((occurrence) =>
      occurrence.timeline.transactions.includes(mysteryTransaction),
    );
    expect(mysteryOccurrence?.timeline.transactions).toContain(mysteryTransaction);
  });

  it('publishes an authored optional acquisition without making it an obligation', () => {
    const project = narcissusMysteryBoonProject();
    const assembly = simulateProjectAssembly(catalog, project);
    const product = assembleExecutionProduct({ assembly, catalog });
    const mystery = product.occurrences
      .flatMap((occurrence) =>
        occurrence.timeline.transactions.map((transaction) => ({ occurrence, transaction })),
      )
      .find(
        ({ transaction }) =>
          transaction.kind === 'acquisition' && transaction.reward.rewardType === 'BlindBoxLoot',
      );
    expect(mystery).toBeDefined();
    if (mystery === undefined) throw new Error('optional Mystery Boon transaction is missing');
    const occurrence = mystery.occurrence;
    const g = assembly.evaluation.route.biomes.find(
      (biome): biome is CompleteValidBiomeProjectEvaluation =>
        biome.biomeKey === 'G' && biome.authoring === 'complete' && biome.validity === 'valid',
    );
    if (g === undefined) throw new Error('optional acquisition fixture lacks complete G');
    const story = [
      g.snapshot.entryRoom,
      ...g.snapshot.decisions.flatMap((decision) =>
        decision.kind === 'batch'
          ? [
              ...decision.targets.map((target) => target.room),
              ...decision.additional.map((exit) => exit.room),
            ]
          : [],
      ),
    ].find((room) => room.gameName === 'G_Story01');
    const optionalRow = story?.roomActionRoster.rows.find(
      (row) =>
        !row.stale &&
        row.reference.kind === 'interactAcquisitionEntry' &&
        row.reference.entryKey === 'mysteryBoon',
    );
    expect(optionalRow?.participation).toBe('optional');
    expect(optionalRow).toBeDefined();
    if (optionalRow === undefined) throw new Error('optional Mystery Boon row is missing');
    expect(mystery.transaction.owner).toBe(semanticAddressKey(optionalRow.owner));
    expect(occurrence.timeline.transactions).toContainEqual(
      expect.objectContaining({ owner: mystery.transaction.owner }),
    );
    expect(
      occurrence.timeline.obligations.filter(
        (obligation) => obligation.owner === mystery.transaction.owner,
      ),
    ).toHaveLength(0);
    expect(occurrence.timeline.obligations.length).toBeLessThan(
      occurrence.timeline.transactions.length,
    );
  });

  it('publishes the selected Circe resolution from a real complete-valid O occurrence', () => {
    let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Surface'),
      arcanaKeys: [],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createEncounterPhaseAddress(
          oBiome,
          { kind: 'occurrence', occurrenceId: oOccurrenceIds.story },
          'Encounter',
        ),
        'selection',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Circe',
        options: [
          {
            traitKey: 'RandomArcanaTrait',
            circeResolution: { kind: 'activateArcana', arcanaKeys: ['ChanneledCast'] },
          },
          { traitKey: 'CirceShrinkTrait' },
          { traitKey: 'CirceEnlargeTrait' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const biome = assembly.evaluation.route.biomes.find(
      (candidate): candidate is CompleteValidBiomeProjectEvaluation =>
        candidate.biomeKey === 'O' &&
        candidate.authoring === 'complete' &&
        candidate.validity === 'valid',
    );
    if (biome === undefined)
      throw new Error(
        `Circe execution fixture lacks complete-valid O: ${JSON.stringify(assembly.evaluation.findings)}`,
      );
    const room = orderedExecutionRooms([biome]).find(
      (candidate) => candidate.occurrenceId === oOccurrenceIds.story,
    );
    if (room === undefined) throw new Error('Circe story occurrence is missing');
    const transactions = executionTimelineTransactions(
      room,
      biome,
      mergePlannerTimelineFacts(
        room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
        biome.rewards.timelineFacts,
      ),
    );
    const transaction = transactions.find(
      (candidate) =>
        candidate.kind === 'encounterInteraction' && candidate.phaseKey === 'Encounter',
    );
    if (
      transaction?.kind !== 'encounterInteraction' ||
      transaction.resolution?.kind !== 'traitOffer'
    )
      throw new Error('Circe encounter offer is missing');
    const executionOffer = transaction.resolution.offer;
    expect(executionOffer).toMatchObject({
      giver: 'Circe',
      selected: 'option1',
    });
    if (executionOffer.kind !== 'traits')
      throw new Error('Circe encounter did not publish a trait offer');
    expect(executionOffer.options[0]).toEqual({
      key: 'RandomArcanaTrait',
      circeResolution: { kind: 'activateArcana', arcanaKeys: ['ChanneledCast'] },
    });
    expect(executionOffer.options[1]).not.toHaveProperty('circeResolution');
    expect(executionOffer.options[2]).not.toHaveProperty('circeResolution');
    expect(() => decodeExecutionTraitOffer(executionOffer, 'Circe offer')).not.toThrow();
  });

  it('publishes Latest Model exact Hammer target from a complete-valid Icarus occurrence', () => {
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions([
        'combat05',
        'miniBoss01',
        'combat02',
        'combat11',
        'combat23',
        'combat03',
      ]),
    });
    project = authorTestTraitsAndRequiredItems(project);
    const phase = createEncounterPhaseAddress(
      oBiome,
      { kind: 'occurrence', occurrenceId: oOccurrenceIds.combat01 },
      'Combat1',
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'IcarusCombatO',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(phase, 'selection'),
      value: {
        kind: 'traits',
        giverKey: 'Icarus',
        options: [
          { traitKey: 'UpgradeHammerBoon', icarusHammerTargets: ['StaffDoubleAttackTrait'] },
          { traitKey: 'OmegaExplodeBoon' },
          { traitKey: 'CastHazardBoon' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    // The owner talks to Icarus.
    project = collectTestRequiredItems(project);
    const assembly = simulateProjectAssembly(catalog, project);
    const biome = assembly.evaluation.route.biomes.find(
      (candidate): candidate is CompleteValidBiomeProjectEvaluation =>
        candidate.biomeKey === 'O' &&
        candidate.authoring === 'complete' &&
        candidate.validity === 'valid',
    );
    if (biome === undefined)
      throw new Error(
        `Icarus execution fixture lacks complete-valid O: ${JSON.stringify(assembly.evaluation.findings)}`,
      );
    const room = orderedExecutionRooms([biome]).find(
      (candidate) => candidate.occurrenceId === oOccurrenceIds.combat01,
    );
    if (room === undefined) throw new Error('Icarus occurrence is missing');
    const encounterRoom = Object.freeze({
      ...room,
      roomLifecycleTimeline: Object.freeze({
        ...room.roomLifecycleTimeline,
        entries: Object.freeze(
          room.roomLifecycleTimeline.entries.filter(
            (entry) =>
              entry.kind !== 'action' ||
              (entry.action.reference.kind === 'interactEncounter' &&
                entry.action.reference.phaseKey === 'Combat1'),
          ),
        ),
      }),
      roomActionRoster: Object.freeze({
        ...room.roomActionRoster,
        rows: Object.freeze(
          room.roomActionRoster.rows
            .filter(
              (row) =>
                row.reference.kind === 'interactEncounter' && row.reference.phaseKey === 'Combat1',
            )
            .map((row) =>
              Object.freeze({
                ...row,
                window: Object.freeze({ kind: 'standard' as const, phase: 'afterCombat' as const }),
              }),
            ),
        ),
      }),
    });
    const transaction = executionTimelineTransactions(
      encounterRoom,
      biome,
      mergePlannerTimelineFacts(
        room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
        biome.rewards.timelineFacts,
      ),
    ).find(
      (candidate) => candidate.kind === 'encounterInteraction' && candidate.phaseKey === 'Combat1',
    );
    if (
      transaction?.kind !== 'encounterInteraction' ||
      transaction.resolution?.kind !== 'traitOffer' ||
      transaction.resolution.offer.kind !== 'traits'
    )
      throw new Error('Icarus encounter offer is missing');
    const executionOffer = transaction.resolution.offer;
    expect(executionOffer.options[0]).toMatchObject({
      key: 'UpgradeHammerBoon',
      icarusHammerTargets: ['StaffDoubleAttackTrait'],
    });
    expect(executionOffer.options[1]).not.toHaveProperty('icarusHammerTargets');
    expect(() => decodeExecutionTraitOffer(executionOffer, 'Icarus offer')).not.toThrow();
  });

  it('publishes Echo Boon Boon Boon as one exact mixed-provider nested menu', () => {
    const bridgeId = createOccurrenceId('golden-h-bridge01');
    let project = authorTestTraitsAndRequiredItems(createGoldenFGHProject());
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('golden-h-combat09'),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createEncounterPhaseAddress(
          goldenHBiome,
          { kind: 'occurrence', occurrenceId: bridgeId },
          'Encounter',
        ),
        'selection',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Echo',
        options: [
          {
            traitKey: 'EchoLastRunBoon',
            echoLastRunBoon: {
              options: [
                {
                  giverKey: 'Aphrodite',
                  traitKey: 'HighHealthOffenseBoon',
                  rarity: 'Common',
                },
                { giverKey: 'Artemis', traitKey: 'SupportingFireBoon', rarity: 'Rare' },
                { giverKey: 'Hermes', traitKey: 'DodgeChanceBoon', rarity: 'Epic' },
              ],
              selectedOptionKey: 'option2',
            },
          },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'DiminishingHealthAndManaBoon' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    const forcedTargetId = createOccurrenceId('golden-h-combat05');
    project = settleTestEdit(project, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(goldenHBiome, forcedTargetId),
      gameName: 'H_MiniBoss02',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenHBiome, forcedTargetId),
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    });
    project = authorTestTraitsAndRequiredItems(project);
    const biome = simulateProjectAssembly(catalog, project).evaluation.route.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (biome?.authoring !== 'complete' || biome.validity !== 'valid')
      throw new Error(
        `Echo projection requires a complete-valid H biome: ${JSON.stringify(biome?.findings)}`,
      );
    const bridge = orderedExecutionRooms([biome]).find((room) => room.gameName === 'H_Bridge01');
    if (bridge === undefined) throw new Error('Echo projection requires H_Bridge01');
    const transactions = executionTimelineTransactions(
      bridge,
      biome,
      mergePlannerTimelineFacts(
        bridge.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
        biome.rewards.timelineFacts,
      ),
    );
    const transaction = transactions.find((candidate) => {
      if (candidate.kind !== 'encounterInteraction') return false;
      const resolution = candidate.resolution;
      return (
        resolution?.kind === 'traitOffer' &&
        resolution.offer.kind === 'traits' &&
        resolution.offer.giver === 'Echo'
      );
    });
    if (
      transaction?.kind !== 'encounterInteraction' ||
      transaction.resolution?.kind !== 'traitOffer' ||
      transaction.resolution.offer.kind !== 'traits'
    )
      throw new Error('Echo encounter offer is missing');
    const executionOffer = transaction.resolution.offer;
    expect(executionOffer.options[0]?.echoLastRunBoon).toEqual({
      options: [
        {
          giver: 'Aphrodite',
          key: 'HighHealthOffenseBoon',
          rarity: 'Common',
          lootHistorySource: 'AphroditeUpgrade',
        },
        { giver: 'Artemis', key: 'SupportingFireBoon', rarity: 'Rare' },
        {
          giver: 'Hermes',
          key: 'DodgeChanceBoon',
          rarity: 'Epic',
          lootHistorySource: 'HermesUpgrade',
        },
      ],
      selected: 'option2',
      expectation: { rarityFloor: false },
    });
  });

  it('drops a decayed Fight Fight Fight from later room-exit trait inventories', () => {
    // The fixture route has only twelve later departures after the bridge, one
    // short of a 0.6 removal; a shortened declared fraction reaches removal.
    const decayCatalog = createCatalog({
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'DiminishingHealthAndManaBoon'
            ? {
                ...trait,
                selectedDisposition: {
                  kind: 'echo' as const,
                  effect: 'roomDecay' as const,
                  startFractionByAcquisitionOrdinal: [0.05, 0.05, 0.05, 0.05] as const,
                  decay: 0.05,
                },
              }
            : trait,
        ),
      },
    } as typeof declarations);
    const bridgeId = createOccurrenceId('golden-h-bridge01');
    const forcedTargetId = createOccurrenceId('golden-h-combat05');
    let project = authorTestTraitsAndRequiredItems(loadUnderworldFGHICheckpoint());
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('golden-h-combat09'),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(authorTestTraitsAndRequiredItems(project), catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createEncounterPhaseAddress(
          goldenHBiome,
          { kind: 'occurrence', occurrenceId: bridgeId },
          'Encounter',
        ),
        'selection',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Echo',
        options: [
          { traitKey: 'DiminishingHealthAndManaBoon' },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(goldenHBiome, forcedTargetId),
      gameName: 'H_MiniBoss02',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenHBiome, forcedTargetId),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = authorTestTraitsAndRequiredItems(project);
    const held = (id: string) =>
      productFor(project)
        .occurrences.find((candidate) => candidate.id === id)
        ?.diagnostics?.beforeRoomExit?.traits.equipped.map((row) => row.traitKey);
    expect(held('golden-i-preboss:boss')).toContain('DiminishingHealthAndManaBoon');
    const product = assembleExecutionProduct({
      assembly: simulateProjectAssembly(decayCatalog, project),
      catalog: decayCatalog,
    });
    const room = (id: string) => {
      const occurrence = product.occurrences.find((candidate) => candidate.id === id);
      if (occurrence === undefined) throw new Error(`${id} is not on the execution route`);
      return occurrence;
    };
    const equipped = (
      id: string,
      checkpoint: 'roomEntered' | 'beforeRoomExit',
    ): readonly string[] =>
      room(id).diagnostics?.[checkpoint]?.traits.equipped.map((row) => row.traitKey) ?? [];
    expect(equipped('golden-h-bridge01', 'beforeRoomExit')).toContain(
      'DiminishingHealthAndManaBoon',
    );
    // Native conformance reads the removal room before its LeaveRoom decay.
    expect(room('golden-h-combat05').roomExitConformance?.facts).toContainEqual(
      expect.objectContaining({ kind: 'traitInventory' }),
    );
    expect(equipped('golden-h-combat05', 'beforeRoomExit')).toContain(
      'DiminishingHealthAndManaBoon',
    );
    for (const checkpoint of ['roomEntered', 'beforeRoomExit'] as const)
      expect(equipped('golden-h-preboss-shop', checkpoint)).not.toContain(
        'DiminishingHealthAndManaBoon',
      );
  });

  it('keeps an unpicked Mystery Boon atomic to its active Narcissus provider action', () => {
    const product = productFor(narcissusMysteryBoonProject(false));
    const story = product.occurrences.find((occurrence) => occurrence.gameName === 'G_Story01');
    expect(story?.timeline.transactions).toContainEqual(
      expect.objectContaining({ kind: 'encounterInteraction', phaseKey: 'Encounter' }),
    );
    expect(story?.timeline.transactions).not.toContainEqual(
      expect.objectContaining({
        kind: 'acquisition',
        reward: expect.objectContaining({ rewardType: 'BlindBoxLoot' }),
      }),
    );
  });

  it('publishes an Onion acquisition without obligation and obligates a neutral Well effect', () => {
    const onion = productFor(onionObligationProject());
    const opening = onion.occurrences[0]!;
    const consolation = opening.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'acquisition' &&
        transaction.roles.some((role) => role.gameName === 'RoomRewardConsolationPrize'),
    );
    expect(consolation).toBeDefined();
    if (consolation?.kind !== 'acquisition')
      throw new Error('required Onion transaction is missing');
    expect(opening.timeline.obligations).not.toContainEqual(
      expect.objectContaining({ owner: consolation.owner }),
    );

    let neutralProject = createCompleteFGProject();
    const well = createOccurrenceAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
    );
    for (const [slotKey, itemKey] of [
      ['healing', 'ArmorBoostStore'],
      ['secondLeft', 'TemporaryBoonRarityTrait'],
      ['secondRight', 'LimitedSwapTraitDrop'],
    ] as const) {
      neutralProject = applyProjectCommand(neutralProject, catalog, {
        kind: 'ReplaceStygianWellOffer',
        occurrence: well,
        slotKey,
        itemKey,
      });
    }
    neutralProject = applyProjectCommand(neutralProject, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:healing',
      purchased: true,
    });
    const neutral = productFor(authorTestTraitsAndRequiredItems(neutralProject));
    const neutralPurchase = neutral.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find(
        (transaction) =>
          transaction.kind === 'itemEffect' && transaction.itemKey === 'ArmorBoostStore',
      );
    expect(neutralPurchase).toMatchObject({ kind: 'itemEffect', effect: 'neutral' });
    expect(
      neutral.occurrences
        .flatMap((occurrence) => occurrence.timeline.obligations)
        .filter((obligation) => obligation.owner === neutralPurchase?.owner),
    ).toHaveLength(1);
    expect(
      neutral.occurrences.some(
        (occurrence) => (occurrence.overview.stygianWell?.offers.length ?? 0) > 0,
      ),
    ).toBe(true);
  });

  it('publishes a consequential World Shop purchase from its acquisition owner', () => {
    const shop = createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-preboss-shop'));
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(shop, 'roomExit'),
      'Boon',
    );
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceShopOffer',
      offer: createShopOfferAddress(goldenFBiome, shop.occurrenceId, 'Boon'),
      value: { rewardType: 'BlindBoxLoot' },
    });
    project = replaceTestShopOfferActions(project, catalog, shop, ['Boon']);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry,
      value: {
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(entry, 'hiddenSource'),
      value: {
        kind: 'traits',
        giverKey: 'Apollo',
        options: [
          { traitKey: 'ApolloManaBoon', rarity: 'Common' },
          { traitKey: 'ApolloRetaliateBoon', rarity: 'Common' },
          { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    project = authorTestTraitsAndRequiredItems(project);
    const product = productFor(project);
    const shopOffer = product.occurrences
      .find((occurrence) => occurrence.id === shop.occurrenceId)
      ?.overview.shop?.offers.find((offer) => offer.offerKey === 'Boon');
    const transaction = product.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find(
        (
          candidate,
        ): candidate is Extract<ExecutionTimelineTransaction, { readonly kind: 'acquisition' }> =>
          candidate.kind === 'acquisition' && candidate.sourceOwner === semanticAddressKey(entry),
      );
    expect(transaction).toMatchObject({
      reward: { rewardType: 'BlindBoxLoot' },
      roles: expect.arrayContaining([expect.objectContaining({ traitOffer: expect.anything() })]),
    });
    expect(shopOffer?.transactionOwner).toBe(transaction?.owner);
  });

  it('omits a retained unpicked Contract reward without an active Contract capability', () => {
    const shop = createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-preboss-shop'));
    const entry = createInfernalContractPedestalAddress(goldenFBiome, shop.occurrenceId);
    const project = applyProjectCommand(fOnlyProject(), catalog, {
      kind: 'ReplaceInfernalContractPedestalOffer',
      pedestal: entry,
      value: { rewardType: 'StackUpgrade' },
    });
    const product = productFor(project);
    const published = product.occurrences.find((room) => room.id === shop.occurrenceId);
    expect(published?.overview.shop).toBeDefined();
    expect(published?.overview.infernalContractPedestal).toBeUndefined();
    expect(published?.timeline.transactions).not.toContainEqual(
      expect.objectContaining({ sourceOwner: semanticAddressKey(entry) }),
    );
    expect(() => compileExecutionPlan({ product })).not.toThrow();
  });

  it('orders a purchased World Shop Travel Deal replacement after its refill and gates dormant refills', () => {
    const shopId = createOccurrenceId('golden-f-preboss-shop');
    const shop = createOccurrenceAddress(goldenFBiome, shopId);
    const refill = createShopOfferAddress(goldenFBiome, shopId, 'travelDealRefill');
    let project = loadUnderworldWorldShopTravelDealCheckpoint();
    const product = productFor(project);
    const room = product.occurrences.find((occurrence) => occurrence.id === shopId);
    const refillTransaction = room?.timeline.transactions.find(
      (transaction) => transaction.kind === 'travelDealRefill',
    );
    const replacementTransaction = room?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'acquisition' &&
        transaction.sourceOwner === semanticAddressKey(refill),
    );
    expect(room?.timeline.dependencies).toContainEqual({
      owner: replacementTransaction?.owner,
      afterOwner: refillTransaction?.owner,
    });

    project = applyProjectCommand(project, catalog, {
      kind: 'RemoveRoomAction',
      action: createRoomActionAddress(
        goldenFBiome,
        shopId,
        roomActionKey({
          kind: 'interactAcquisitionEntry',
          siteKey: 'roomExit',
          entryKey: 'travelDealRefill',
        }),
      ),
    });
    const unpurchased = productFor(project);
    expect(
      unpurchased.occurrences.find((candidate) => candidate.id === shopId)?.timeline.transactions,
    ).toContainEqual(expect.objectContaining({ kind: 'travelDealRefill' }));

    project = replaceTestShopOfferActions(project, catalog, shop, []);
    const dormantRoom = project.route.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === shopId,
    )!;
    expect(
      dormantRoom.state.kind === 'shop'
        ? dormantRoom.state.shop?.travelDealRefill?.reward?.offer
        : undefined,
    ).toEqual({ rewardType: 'ArmorBoost' });
    const inactive = productFor(project);
    expect(
      inactive.occurrences.find((candidate) => candidate.id === shopId)?.timeline.transactions,
    ).not.toContainEqual(expect.objectContaining({ kind: 'travelDealRefill' }));
    expect(() => compileExecutionPlan({ product: inactive })).not.toThrow();

    project = replaceTestShopOfferActions(project, catalog, shop, ['MajorNonBoon']);
    expect(
      productFor(project).occurrences.find((candidate) => candidate.id === shopId)?.timeline
        .transactions,
    ).toContainEqual(expect.objectContaining({ kind: 'travelDealRefill' }));
  });

  it('publishes an unpurchased Anvil only as visible Shop inventory', () => {
    const shopId = createOccurrenceId('surface-q-preboss');
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceShopOffer',
      offer: createShopOfferAddress(qBiome, shopId, 'PremiumProgress'),
      value: { rewardType: 'ChaosWeaponUpgrade' },
    });
    project = authorTestTraitsAndRequiredItems(project);
    const assembly = simulateProjectAssembly(catalog, project);
    const biome = assembly.evaluation.route.biomes.find(
      (candidate): candidate is CompleteValidBiomeProjectEvaluation =>
        candidate.biomeKey === 'Q' &&
        candidate.authoring === 'complete' &&
        candidate.validity === 'valid',
    );
    if (biome === undefined)
      throw new Error(
        `Anvil execution fixture lacks complete-valid Q: ${JSON.stringify(assembly.evaluation.findings)}`,
      );
    const room = orderedExecutionRooms([biome]).find(
      (candidate) => candidate.occurrenceId === shopId,
    );
    if (room === undefined) throw new Error('Q World Shop occurrence is missing');
    const overviewOffer = assembleExecutionOverview(
      catalog,
      room,
      biome,
      undefined,
      [],
      new Map(),
    ).shop?.offers.find((offer) => offer.offerKey === 'PremiumProgress');
    expect(overviewOffer).toMatchObject({
      offerKey: 'PremiumProgress',
      optionKey: 'ChaosWeaponUpgrade',
      rewardType: 'ChaosWeaponUpgrade',
    });
    expect(overviewOffer).not.toHaveProperty('transactionOwner');
    expect(
      executionTimelineTransactions(
        room,
        biome,
        mergePlannerTimelineFacts(
          room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
          biome.rewards.timelineFacts,
        ),
      ),
    ).not.toContainEqual(expect.objectContaining({ kind: 'shopPurchase' }));
  });

  it('publishes complete Shrine inventory, Travel Deal, and exact delivery identities', () => {
    const shrineAddress = createOccurrenceAddress(
      nBiome,
      createOccurrenceId('surface-n-preboss:postboss'),
    );
    const project = loadSurfaceShrineTravelDealCheckpoint();

    const assembly = simulateProjectAssembly(catalog, project);
    const nEvaluation = assembly.evaluation.route.biomes.find(
      (candidate): candidate is CompleteValidBiomeProjectEvaluation =>
        candidate.biomeKey === 'N' &&
        candidate.authoring === 'complete' &&
        candidate.validity === 'valid',
    );
    if (nEvaluation === undefined)
      throw new Error(
        `Shrine execution fixture is incomplete: ${JSON.stringify(assembly.evaluation.findings)}`,
      );
    const shrineRoom = orderedExecutionRooms([nEvaluation]).find(
      (room) => room.occurrenceId === shrineAddress.occurrenceId,
    );
    if (shrineRoom === undefined) throw new Error('Shrine execution fixture lacks N Postboss');
    const overview = assembleExecutionOverview(
      catalog,
      shrineRoom,
      nEvaluation,
      undefined,
      [],
      new Map(),
    );
    expect(overview.hermesShrine?.offers).toEqual([
      expect.objectContaining({
        generationKey: 'initial:first',
        slotIndex: 1,
        roomDelay: 2,
        purchase: { rushed: true },
        deliverySourceKey: expect.stringContaining('initial%3Afirst'),
      }),
      expect.objectContaining({
        generationKey: 'initial:secondLeft',
        slotIndex: 2,
      }),
      expect.objectContaining({ generationKey: 'initial:secondRight', slotIndex: 3 }),
    ]);
    expect(overview.hermesShrine?.offers[2]).not.toHaveProperty('purchase');
    const timeline = executionTimelineTransactions(
      shrineRoom,
      nEvaluation,
      mergePlannerTimelineFacts(
        shrineRoom.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
        nEvaluation.rewards.timelineFacts,
      ),
    );
    const shrineRefill = timeline.find((transaction) => transaction.kind === 'travelDealRefill');
    expect(shrineRefill).toMatchObject({
      kind: 'travelDealRefill',
      refill: {
        carrier: 'hermesShrine',
        source: { generationKey: 'initial:first', slotIndex: 1 },
        replacement: {
          generationKey: 'travelDealRefill',
          optionKey: 'ArmorBoost',
          rewardType: 'ArmorBoost',
          roomDelay: 2,
          purchase: { rushed: false },
        },
      },
    });
    const rushedDelivery = timeline.find(
      (transaction) =>
        transaction.kind === 'acquisition' &&
        transaction.hermesShrineSourceKey?.includes('initial%3Afirst'),
    );
    expect(rushedDelivery).toBeDefined();
    expect(decodeExecutionOverview(JSON.parse(JSON.stringify(overview)), 'overview')).toEqual(
      overview,
    );
    if (rushedDelivery === undefined) throw new Error('Shrine delivery transaction is missing');
    expect(
      decodeExecutionTransaction(JSON.parse(JSON.stringify(rushedDelivery)), 'transaction'),
    ).toEqual(rushedDelivery);

    const withoutRefillPurchase = applyProjectCommand(project, catalog, {
      kind: 'SetHermesShrinePurchase',
      occurrence: shrineAddress,
      generationKey: 'travelDealRefill',
      purchased: false,
    });
    for (const purchase of [{ delay: 2, rushed: false }, null] as const) {
      const changed = purchaseTestHermesShrineOffer(
        withoutRefillPurchase,
        catalog,
        shrineAddress,
        'initial:first',
        purchase,
      );
      expect(
        changed.route.biomes[0]!.topology!.occurrences.find(
          (candidate) => candidate.occurrenceId === shrineAddress.occurrenceId,
        )?.hermesShrine?.travelDealRefill?.offer,
      ).toEqual({ rewardType: 'ArmorBoost', delay: 2 });
      const nOnly = {
        ...changed,
        route: { ...changed.route, biomes: changed.route.biomes.slice(0, 1) },
      };
      const inactive = productFor(nOnly);
      const inactiveRoom = inactive.occurrences.find(
        (candidate) => candidate.id === shrineAddress.occurrenceId,
      );
      expect(inactiveRoom?.overview.hermesShrine?.offers).toHaveLength(3);
      expect(inactiveRoom?.timeline.transactions).not.toContainEqual(
        expect.objectContaining({ kind: 'travelDealRefill' }),
      );
      expect(() => compileExecutionPlan({ product: inactive })).not.toThrow();
    }
  });

  it('binds a same-Shop Pom to its purchase without ordering a later boon after it', () => {
    const shop = createOccurrenceAddress(goldenGBiome, createOccurrenceId('golden-g-b5-e1'));
    const minor = createShopOfferAddress(goldenGBiome, shop.occurrenceId, 'Minor');
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceShopOffer',
      offer: minor,
      value: { rewardType: 'StoreRewardRandomStack' },
    });
    project = replaceTestShopOfferActions(project, catalog, shop, ['Minor', 'Boon']);
    project = authorTestTraitsAndRequiredItems(project);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLevelResolution',
      levelResolution: createLevelResolutionAddress(minor, 'self'),
      value: { kind: 'random', targetTraitKey: 'ApolloWeaponBoon' },
    });

    const occurrence = productFor(project).occurrences.find(
      (candidate) => candidate.id === shop.occurrenceId,
    );
    const minorPurchase = occurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'acquisition' && transaction.sourceOwner === semanticAddressKey(minor),
    );
    const boonPurchase = occurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'acquisition' && transaction.reward.rewardType === 'RandomLoot',
    );
    expect(
      occurrence?.overview.shop?.offers.find((offer) => offer.offerKey === 'Minor'),
    ).toMatchObject({
      offerKey: 'Minor',
      transactionOwner: minorPurchase?.owner,
    });
    expect(minorPurchase).toBeDefined();
    expect(boonPurchase).toBeDefined();
    // A Pom is no giver's screen, so the later boon screen is not ordered after it.
    expect(occurrence?.timeline.dependencies).not.toContainEqual({
      owner: boonPurchase?.owner,
      afterOwner: minorPurchase?.owner,
    });
  });

  it('publishes exact owners for distinct normal and boosted same-provider Q boons', () => {
    const shopId = createOccurrenceId('surface-q-preboss');
    const normal = createShopOfferAddress(qBiome, shopId, 'MixedProgress1');
    const boosted = createShopOfferAddress(qBiome, shopId, 'MixedProgress2');
    const project = surfaceQShopCorrelationProject();

    const occurrence = productFor(project).occurrences.find((candidate) => candidate.id === shopId);
    const rows = occurrence?.overview.shop?.offers.filter(
      (offer) => offer.offerKey === 'MixedProgress1' || offer.offerKey === 'MixedProgress2',
    );
    expect(rows).toHaveLength(2);
    expect(rows?.map((offer) => offer.optionKey).sort()).toEqual([
      'BoostedRandomLoot',
      'RandomLoot',
    ]);
    expect(rows?.map((offer) => offer.transactionOwner).every((owner) => owner !== undefined)).toBe(
      true,
    );
    expect(new Set(rows?.map((offer) => offer.transactionOwner)).size).toBe(2);

    for (const row of rows ?? []) {
      const transaction = occurrence?.timeline.transactions.find(
        (
          candidate,
        ): candidate is Extract<ExecutionTimelineTransaction, { readonly kind: 'acquisition' }> =>
          candidate.kind === 'acquisition' && candidate.owner === row.transactionOwner,
      );
      expect(transaction).toBeDefined();
      expect(transaction?.reward).toMatchObject({
        rewardType: 'RandomLoot',
        source: 'ApolloUpgrade',
      });
      expect(transaction?.sourceOwner).toBe(
        semanticAddressKey(row.offerKey === 'MixedProgress1' ? normal : boosted),
      );
      const traitOffer = transaction?.roles.find(
        (role) => role.traitOffer !== undefined,
      )?.traitOffer;
      expect(traitOffer).toMatchObject({ giver: 'Apollo' });
    }
  });

  it('publishes declaration-owned Postboss rack and fountain presence without interactions', () => {
    const product = productFor(createCompleteFGProject());
    const postboss = product.occurrences.find(
      (occurrence) => occurrence.gameName === 'F_PostBoss01',
    );
    expect(postboss?.overview.keepsakeRack).toEqual({});
    expect(postboss?.overview.fountain).toEqual({});
  });

  it('closes a Postboss Yarn purchase through Well state without a cross-room edge', () => {
    const well = createOccurrenceAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
    );
    let project = loadUnderworldIxionChaosCheckpoint();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellOffer',
      occurrence: well,
      slotKey: 'secondRight',
      itemKey: 'TemporaryBoonRarityTrait',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:secondRight',
      purchased: true,
    });
    const product = productFor(authorTestTraitsAndRequiredItems(project));
    const yarn = product.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find((transaction) => transaction.kind === 'itemEffect' && transaction.effect === 'yarn');
    expect(yarn).toBeDefined();
    const sourceOccurrence = product.occurrences.find((occurrence) =>
      occurrence.timeline.transactions.some((transaction) => transaction.owner === yarn?.owner),
    );
    expect(sourceOccurrence?.roomExitConformance?.facts).toContainEqual({ kind: 'stygianWell' });
    expect(
      product.occurrences.flatMap((occurrence) => occurrence.timeline.dependencies),
    ).not.toContainEqual(expect.objectContaining({ afterOwner: yarn?.owner }));
  });

  it('keeps a ticking neutral Well buff out of conformance and diagnostics', () => {
    const well = createOccurrenceAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
    );
    const withCharityBottle = (purchased: boolean) => {
      let project = applyProjectCommand(loadUnderworldIxionChaosCheckpoint(), catalog, {
        kind: 'ReplaceStygianWellOffer',
        occurrence: well,
        slotKey: 'healing',
        itemKey: 'TemporaryHealExpirationTrait',
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'SetStygianWellPurchase',
        occurrence: well,
        generationKey: 'initial:healing',
        purchased,
      });
      return authorTestTraitsAndRequiredItems(project);
    };
    const bought = withCharityBottle(true);
    const charityUses = (biomeKey: string) => {
      const biome = simulateProjectAssembly(catalog, bought).evaluation.route.biomes.find(
        (candidate) => candidate.biomeKey === biomeKey,
      );
      if (biome?.authoring !== 'complete') throw new Error(`expected complete ${biomeKey}`);
      return reachedFrontier(biome.rewards).map(
        (branch) =>
          branch.state.stygianWell.timedInstances.find(
            (instance) => instance.traitKey === 'TemporaryHealExpirationTrait',
          )?.remainingUses ?? 0,
      );
    };
    expect(charityUses('F').every((uses) => uses === 4)).toBe(true);
    expect(charityUses('G').every((uses) => uses < 4)).toBe(true);
    const observed = (project: ReturnType<typeof withCharityBottle>) =>
      productFor(project).occurrences.map((occurrence) => ({
        id: occurrence.id,
        conformance: occurrence.roomExitConformance,
        diagnostics: occurrence.diagnostics,
      }));
    expect(observed(bought)).toEqual(observed(withCharityBottle(false)));
    expect(
      productFor(bought)
        .occurrences.flatMap((occurrence) => occurrence.timeline.transactions)
        .filter(
          (transaction) =>
            transaction.kind === 'itemEffect' &&
            transaction.itemKey === 'TemporaryHealExpirationTrait',
        ),
    ).toEqual([expect.objectContaining({ effect: 'neutral', extended: false })]);
  });

  it('keeps Bell, Fang, Centaur and Traces of Spirit values out of conformance and diagnostics', () => {
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'EscalatingKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: { kind: 'route', routeKey: 'Underworld' },
      arcanaKeys: ['ChanneledCast', 'LowManaDamageBonus', 'CastCount', 'LastStand', 'StartingGold'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplacePostbossKeepsake',
      selection: createPostbossKeepsakeSelectionAddress(
        createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-preboss-shop:postboss')),
      ),
      keepsakeKey: 'DecayingBoostKeepsake',
    });
    project = authorTestTraitsAndRequiredItems(project);
    const valueless = createCatalog({
      ...declarations,
      keepsakes: declarations.keepsakes.map((keepsake) => {
        if (keepsake.key !== 'EscalatingKeepsake' && keepsake.key !== 'DecayingBoostKeepsake')
          return keepsake;
        const { effect: _effect, ...rest } = keepsake;
        void _effect;
        return keepsake.echoGift.availability === 'eligible'
          ? {
              ...rest,
              echoGift: {
                availability: 'eligible' as const,
                effect: { kind: 'modeledNeutral' as const, schedule: 'noModeledEffect' as const },
              },
            }
          : rest;
      }),
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) => {
          if (trait.key !== 'ManaOverTimeCurse') return trait;
          const { roomsPerUpgradeGrowth: _growth, ...rest } = trait;
          void _growth;
          return rest;
        }),
      },
      arcanaCards: declarations.arcanaCards.map((card) => {
        if (card.key !== 'MaxHealthPerRoom') return card;
        const { roomEntryStatGrowth: _growth, ...rest } = card;
        void _growth;
        return rest;
      }),
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const g = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'G');
    if (g?.authoring !== 'complete') throw new Error('expected complete G');
    const state = g.rewards.frontier!.state;
    expect(state.keepsakes.discordantBell!.multiplier).toBeGreaterThan(1);
    expect(state.keepsakes.lionFang!.multiplier).toBeLessThan(1.5);
    expect(state.arcanaFear.arcana.roomEntryGrowth?.MaxHealthPerRoom?.grants).toBeGreaterThan(0);
    // Stripping the Bell's effect also drops its unslotted retention: identity, not a value.
    const frame = (state: ExecutionRunStateDiagnostic | undefined) =>
      state === undefined
        ? undefined
        : {
            ...state,
            keepsakes: {
              ...state.keepsakes,
              held: state.keepsakes.held.filter(
                (row) => row.slotted === true || row.name !== 'EscalatingKeepsake',
              ),
            },
          };
    const observed = (product: ReturnType<typeof productFor>) =>
      product.occurrences.map((occurrence) => ({
        id: occurrence.id,
        conformance: occurrence.roomExitConformance,
        diagnostics: {
          roomEntered: frame(occurrence.diagnostics?.roomEntered),
          beforeRoomExit: frame(occurrence.diagnostics?.beforeRoomExit),
        },
      }));
    const unchanged = (candidate: typeof project) =>
      expect(
        observed(
          assembleExecutionProduct({
            assembly: simulateProjectAssembly(catalog, candidate),
            catalog,
          }),
        ),
      ).toEqual(
        observed(
          assembleExecutionProduct({
            assembly: simulateProjectAssembly(valueless, candidate),
            catalog: valueless,
          }),
        ),
      );
    unchanged(project);

    const story = loadSurfaceNStoryBoardProject();
    const storyId = nOccurrenceId('story');
    const storyPhase = createEncounterPhaseAddress(
      nBiome,
      { kind: 'occurrence', occurrenceId: storyId },
      'Encounter',
    );
    const medeaOffer = story.route.biomes
      .find((biome) => biome.biomeKey === 'N')
      ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === storyId)?.encounters
      .traitOffersByPhase?.Encounter?.Story_Medea_01;
    if (medeaOffer === undefined || medeaOffer === null) throw new Error('missing Medea offer');
    const traces = applyProjectCommand(story, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(storyPhase, 'selection'),
      value: {
        ...medeaOffer,
        options: [
          { traitKey: 'ManaOverTimeCurse' },
          { traitKey: 'MoneyOnDeathCurse' },
          { traitKey: 'DeathDefianceRetaliateCurse' },
        ],
        selectedOptionKey: 'option1',
      } as typeof medeaOffer,
    });
    const n = simulateProjectAssembly(catalog, traces).evaluation.route.biomes.find(
      (biome) => biome.biomeKey === 'N',
    );
    if (n?.authoring !== 'complete') throw new Error('expected complete N');
    expect(
      n.rewards.frontier!.state.traitHistory.equippedTraits.ManaOverTimeCurse?.roomsPerUpgradeGrowth
        ?.grants,
    ).toBeGreaterThan(0);
    unchanged(traces);
  });

  it('uses the resolved Fateful Twist effect in the source-room Well conformance', () => {
    const well = createOccurrenceAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
    );
    let project = loadUnderworldIxionChaosCheckpoint();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellOffer',
      occurrence: well,
      slotKey: 'secondRight',
      itemKey: 'RandomStoreItem',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:secondRight',
      purchased: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellTwistResult',
      occurrence: well,
      generationKey: 'initial:secondRight',
      itemKey: 'TemporaryBoonRarityTrait',
    });
    const product = productFor(authorTestTraitsAndRequiredItems(project));
    const twist = product.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find(
        (transaction) =>
          transaction.kind === 'transformation' &&
          transaction.transformation.kind === 'stygianWellTwist' &&
          transaction.transformation.sourceItemKey === 'RandomStoreItem' &&
          transaction.transformation.resultItemKey === 'TemporaryBoonRarityTrait',
      );
    expect(twist).toMatchObject({
      kind: 'transformation',
      transformation: { kind: 'stygianWellTwist' },
    });
    expect(twist).toBeDefined();
    const twistOccurrence = product.occurrences.find((occurrence) =>
      occurrence.timeline.transactions.some((transaction) => transaction.owner === twist?.owner),
    );
    expect(twistOccurrence?.roomExitConformance?.facts).toContainEqual({ kind: 'stygianWell' });
    expect(
      product.occurrences.flatMap((occurrence) => occurrence.timeline.dependencies),
    ).not.toContainEqual(expect.objectContaining({ afterOwner: twist?.owner }));
  });

  it('keeps a dormant or incompatible Well mystery result out of the execution wire', () => {
    const well = createOccurrenceAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
    );
    let project = loadUnderworldIxionChaosCheckpoint();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellOffer',
      occurrence: well,
      slotKey: 'secondRight',
      itemKey: 'RandomStoreItem',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:secondRight',
      purchased: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellTwistResult',
      occurrence: well,
      generationKey: 'initial:secondRight',
      itemKey: 'TemporaryBoonRarityTrait',
    });
    const purchasedWithResult = project;
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:secondRight',
      purchased: false,
    });
    const dormant = productFor(authorTestTraitsAndRequiredItems(project));
    expect(
      dormant.occurrences
        .flatMap((occurrence) => occurrence.timeline.transactions)
        .some(
          (transaction) =>
            transaction.kind === 'transformation' &&
            transaction.transformation.kind === 'stygianWellTwist',
        ),
    ).toBe(false);
    expect(
      dormant.occurrences
        .flatMap((occurrence) => occurrence.overview.stygianWell?.offers ?? [])
        .some((offer) => offer.twistResultKey !== undefined),
    ).toBe(false);

    const compatibleAssembly = simulateProjectAssembly(
      catalog,
      authorTestTraitsAndRequiredItems(purchasedWithResult),
    );
    const f = compatibleAssembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'F');
    if (f?.authoring !== 'complete' || !('snapshot' in f))
      throw new Error('expected complete F execution evaluation');
    const sourceRoom = orderedExecutionRooms([f]).find(
      (room) => room.occurrenceId === well.occurrenceId,
    );
    if (sourceRoom?.stygianWell === undefined) throw new Error('Well source room is missing');
    const inactiveRoom = {
      ...sourceRoom,
      stygianWell: {
        ...sourceRoom.stygianWell,
        offerKeyBySlot: {
          ...sourceRoom.stygianWell.offerKeyBySlot,
          secondRight: 'TemporaryForcedSecretDoorTrait',
        },
      },
    };
    const inactiveTimeline = executionTimelineTransactions(
      inactiveRoom,
      f,
      mergePlannerTimelineFacts(
        inactiveRoom.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
        f.rewards.timelineFacts,
      ),
    );
    const inactive = assembleExecutionOverview(
      catalog,
      inactiveRoom,
      f,
      undefined,
      inactiveTimeline,
      new Map(),
    );
    expect(
      inactiveTimeline.some(
        (transaction) =>
          transaction.kind === 'transformation' &&
          transaction.transformation.kind === 'stygianWellTwist',
      ),
    ).toBe(false);
    expect(inactive.stygianWell?.offers?.some((offer) => offer.twistResultKey !== undefined)).toBe(
      false,
    );
  });

  it('publishes reached automatic outcomes while keeping Run State diagnostic-only', () => {
    const product = productFor(automaticOutcomeProject());
    expect(product.startingKeepsake.equipResults?.transcendentEmbryo).toEqual({
      blessingKey: 'ChaosWeaponBlessing',
      blessingValues: { damageBonus: 0.7 },
    });
    expect(product.occurrences.flatMap((occurrence) => occurrence.timeline.transactions)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'automatic',
          effect: 'steadyGrowth',
          source: 'BoonGrowthBoon',
          target: 'ApolloWeaponBoon',
        }),
        expect.objectContaining({
          kind: 'automatic',
          effect: 'transcendentEmbryo',
          source: 'ChaosWeaponBlessing',
          target: 'ChaosElementalBlessing',
          blessingValues: {},
        }),
      ]),
    );
    expect(product.occurrences.every((occurrence) => !('runState' in occurrence))).toBe(true);
    expect(product.occurrences.some((occurrence) => occurrence.diagnostics !== undefined)).toBe(
      true,
    );
  });

  it('carries an unequipped Embryo blessing through Postboss exit and the following biome', () => {
    const selection = createRouteStartKeepsakeSelectionAddress('Underworld');
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection,
      keepsakeKey: 'RandomBlessingKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTranscendentEmbryoEquipResult',
      result: createKeepsakeEquipResultAddress(selection, 'transcendentEmbryo'),
      value: { blessingKey: 'ChaosWeaponBlessing', blessingValues: { damageBonus: 0.7 } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTranscendentEmbryoTransformation',
      outcome: transcendentEmbryoLanding(project, selection, 1),
      value: { blessingKey: 'ChaosElementalBlessing', blessingValues: {} },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplacePostbossKeepsake',
      selection: createPostbossKeepsakeSelectionAddress(
        createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-preboss-shop:postboss')),
      ),
      keepsakeKey: 'GoldifyKeepsake',
    });
    const product = productFor(project);
    const postboss = product.occurrences.find((room) => room.gameName === 'F_PostBoss01');
    const retainedChaos = postboss?.diagnostics?.roomEntered?.chaos;
    expect(retainedChaos).toEqual({
      active: [],
      matured: [{ blessingKey: 'ChaosElementalBlessing', rarity: 'Epic', blessingValues: {} }],
    });
    expect(postboss?.diagnostics?.beforeRoomExit?.chaos).toEqual(retainedChaos);
    expect(
      postboss?.diagnostics?.beforeRoomExit?.retainedEffects.keepsakes.transcendentEmbryo,
    ).toBeNull();
    const nextBiome = product.occurrences.filter(
      (room) => room.biomeKey === 'G' && product.selectedOccurrenceIds.includes(room.id),
    );
    expect(nextBiome.length).toBeGreaterThan(0);
    for (const room of nextBiome) {
      expect(room.diagnostics?.roomEntered?.chaos).toEqual(retainedChaos);
      expect(room.diagnostics?.beforeRoomExit?.chaos).toEqual(retainedChaos);
      expect(
        room.diagnostics?.beforeRoomExit?.retainedEffects.keepsakes.transcendentEmbryo,
      ).toBeNull();
    }
    expect(() => encodeExecutionPlan(compileExecutionPlan({ product }))).not.toThrow();
  });

  it('orders the Boss Crystal Figurine outcome after Judgment in execution', () => {
    const project = loadUnderworldAutomaticBossCheckpoint();
    const assembly = simulateProjectAssembly(catalog, project);
    if (!assembly.evaluation.route.summary.eligibleForExecutionPlan)
      throw new Error(
        `Boss outcome fixture is invalid: ${JSON.stringify(assembly.evaluation.findings)}`,
      );
    const product = assembleExecutionProduct({ assembly, catalog });
    const boss = product.occurrences.find((occurrence) => occurrence.gameName === 'F_Boss01');
    const judgment = boss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'automatic' && transaction.effect === 'judgment',
    );
    const figurine = boss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'automatic' && transaction.effect === 'crystalFigurine',
    );
    expect(boss?.timeline.dependencies).toContainEqual({
      owner: figurine?.owner,
      afterOwner: judgment?.owner,
    });
  });

  it('publishes the sparse F/G mutation edges and checkpoints', () => {
    const unrelated = productFor(postbossKeepsakeOrderProject('GoldifyKeepsake', 0));
    const unrelatedPostboss = unrelated.occurrences.find(
      (occurrence) => occurrence.gameName === 'F_PostBoss01',
    );
    const unrelatedRack = unrelatedPostboss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'keepsakeChange',
    );
    const unrelatedFountain = unrelatedPostboss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'fountainUse',
    );
    expect(unrelatedPostboss?.timeline.dependencies).not.toContainEqual({
      owner: unrelatedFountain?.owner,
      afterOwner: unrelatedRack?.owner,
    });

    const rackBefore = productFor(postbossKeepsakeOrderProject('FountainRarityKeepsake', 0));
    const postboss = rackBefore.occurrences.find(
      (occurrence) => occurrence.gameName === 'F_PostBoss01',
    );
    expect(postboss).toBeDefined();
    const rackTransaction = postboss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'keepsakeChange',
    );
    const fountainTransaction = postboss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'fountainUse',
    );
    expect(rackTransaction).toBeDefined();
    expect(fountainTransaction).toMatchObject({
      kind: 'fountainUse',
      interactionKey: 'fountain',
    });
    expect(postboss?.timeline.dependencies).toContainEqual({
      owner: fountainTransaction?.owner,
      afterOwner: rackTransaction?.owner,
    });

    const fountainBefore = productFor(postbossKeepsakeOrderProject('FountainRarityKeepsake', 1));
    const reversePostboss = fountainBefore.occurrences.find(
      (occurrence) => occurrence.gameName === 'F_PostBoss01',
    );
    const reverseRack = reversePostboss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'keepsakeChange',
    );
    const reverseFountain = reversePostboss?.timeline.transactions.find(
      (transaction) => transaction.kind === 'fountainUse',
    );
    expect(reversePostboss?.timeline.dependencies).toContainEqual({
      owner: reverseRack?.owner,
      afterOwner: reverseFountain?.owner,
    });
    // The rack never holds the doors: after the fountain it is owed only before leaving.
    expect(reverseRack?.window).toEqual({ kind: 'postOutgoing' });
    expect(reversePostboss?.timeline.obligations).toContainEqual({
      owner: reverseRack?.owner,
      checkpoint: 'roomExit',
    });

    const pool = productFor(authorTestTraitsAndRequiredItems(loadUnderworldFPoolCheckpoint()));
    expect(
      pool.occurrences.flatMap((occurrence) =>
        occurrence.timeline.transactions.map((transaction) => transaction.kind),
      ),
    ).not.toContain('poolSale');
    const poolOccurrence = pool.occurrences.find(
      (occurrence) => (occurrence.overview.purgingPool?.traits.length ?? 0) > 0,
    );
    expect(poolOccurrence?.roomExitConformance?.facts).toContainEqual({
      kind: 'traitInventory',
    });

    let wellProject = loadUnderworldFStygianWellCheckpoint();
    const wellId = createOccurrenceId('golden-f-preboss-shop:postboss');
    const well = createOccurrenceAddress(goldenFBiome, wellId);
    // Make the first accepted purchase neutral. Travel Deal still retains it
    // as the opaque source of the later refill and qualifying purchases.
    wellProject = repinBoughtStygianWellSlot(
      wellProject,
      well,
      'secondLeft',
      'TemporaryImprovedSecondaryTrait',
    );
    wellProject = repinBoughtStygianWellSlot(
      wellProject,
      well,
      'secondRight',
      'TemporaryImprovedDefenseTrait',
    );
    // Repinning the first purchase replaced the refill it triggers: restock and buy it again.
    wellProject = restockAndBuyStygianWellRefill(wellProject, well, 'ExtendedShopTrait');
    const refillAction = {
      kind: 'purchaseStygianWellOffer' as const,
      generationKey: 'travelDealRefill' as const,
    };
    const nextWell = {
      kind: 'purchaseStygianWellOffer' as const,
      generationKey: 'initial:secondRight' as const,
    };
    wellProject = applyProjectCommand(wellProject, catalog, {
      kind: 'MoveRoomAction',
      action: createRoomActionAddress(goldenFBiome, wellId, roomActionKey(refillAction)),
      toIndex: 3,
    });
    wellProject = applyProjectCommand(wellProject, catalog, {
      kind: 'MoveRoomAction',
      action: createRoomActionAddress(goldenFBiome, wellId, roomActionKey(nextWell)),
      toIndex: 3,
    });
    const wellProduct = productFor(authorTestTraitsAndRequiredItems(wellProject));
    const wellOccurrence = wellProduct.occurrences.find((occurrence) =>
      occurrence.id.endsWith(':postboss'),
    );
    const refill = wellOccurrence?.timeline.transactions.find(
      (transaction) => transaction.kind === 'travelDealRefill',
    );
    const nextWellTransaction = wellOccurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'itemEffect' &&
        transaction.itemKey === 'TemporaryImprovedDefenseTrait',
    );
    const refillOutcome = wellOccurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'itemEffect' && transaction.itemKey === 'ExtendedShopTrait',
    );
    const source = wellOccurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'itemEffect' &&
        transaction.itemKey === 'TemporaryImprovedSecondaryTrait',
    );
    const fountain = wellOccurrence?.timeline.transactions.find(
      (transaction) => transaction.kind === 'fountainUse',
    );
    expect(refill).toMatchObject({
      kind: 'travelDealRefill',
      refill: {
        carrier: 'stygianWell',
        replacement: {
          generationKey: 'travelDealRefill',
          offerKey: 'ExtendedShopTrait',
        },
      },
    });
    expect(nextWellTransaction).toBeDefined();
    expect(refillOutcome).toBeDefined();
    expect(source).toMatchObject({
      kind: 'itemEffect',
      effect: 'neutral',
      extended: true,
    });
    expect(wellOccurrence?.timeline.dependencies).not.toContainEqual(
      expect.objectContaining({ afterOwner: source?.owner }),
    );
    expect(wellOccurrence?.timeline.dependencies).toContainEqual({
      owner: refillOutcome?.owner,
      afterOwner: refill?.owner,
    });
    expect(wellOccurrence?.timeline.dependencies).not.toContainEqual(
      expect.objectContaining({ owner: fountain?.owner }),
    );
    expect(wellOccurrence?.timeline.dependencies).not.toContainEqual(
      expect.objectContaining({ afterOwner: fountain?.owner }),
    );
    expect(wellOccurrence?.timeline.obligations).toContainEqual({
      owner: refill?.owner,
      checkpoint: 'roomExit',
    });
  });

  it('realizes a Travel Deal Well refill and protects its source when the refill is not purchased', () => {
    const wellId = createOccurrenceId('golden-f-preboss-shop:postboss');
    const well = createOccurrenceAddress(goldenFBiome, wellId);
    let project = repinBoughtStygianWellSlot(
      loadUnderworldFStygianWellCheckpoint(),
      well,
      'secondLeft',
      'TemporaryImprovedSecondaryTrait',
    );
    // Repinning the first purchase replaced the refill it triggers.
    project = restockAndBuyStygianWellRefill(project, well, 'ExtendedShopTrait');
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:secondRight',
      purchased: false,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'travelDealRefill',
      purchased: false,
    });
    const occurrence = productFor(authorTestTraitsAndRequiredItems(project)).occurrences.find(
      (candidate) => candidate.id === wellId,
    );
    const refill = occurrence?.timeline.transactions.find(
      (transaction) => transaction.kind === 'travelDealRefill',
    );
    const refillPurchase = occurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'itemEffect' && transaction.itemKey === 'ExtendedShopTrait',
    );
    const source = occurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'itemEffect' &&
        transaction.itemKey === 'TemporaryImprovedSecondaryTrait',
    );
    const competitor = occurrence?.timeline.transactions.find(
      (transaction) =>
        transaction.kind === 'itemEffect' &&
        transaction.itemKey === 'TemporaryImprovedDefenseTrait',
    );
    expect(refill).toMatchObject({
      kind: 'travelDealRefill',
      refill: {
        carrier: 'stygianWell',
        replacement: {
          generationKey: 'travelDealRefill',
          offerKey: 'ExtendedShopTrait',
        },
      },
    });
    expect(refillPurchase).toBeUndefined();
    expect(source).toMatchObject({
      kind: 'itemEffect',
      effect: 'neutral',
      extended: true,
    });
    expect(competitor).toBeUndefined();
    expect(occurrence?.timeline.dependencies).toEqual([]);

    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:secondLeft',
      purchased: false,
    });
    const inactive = productFor(authorTestTraitsAndRequiredItems(project));
    expect(
      inactive.occurrences.find((candidate) => candidate.id === wellId)?.timeline.transactions,
    ).not.toContainEqual(expect.objectContaining({ kind: 'travelDealRefill' }));
    expect(() => compileExecutionPlan({ product: inactive })).not.toThrow();
  });

  it('projects only supplied occurrence-local dependencies without semantic inference', () => {
    const assembly = simulateProjectAssembly(catalog, fOnlyProject());
    const biome = assembly.evaluation.route.biomes[0];
    const room =
      biome?.authoring === 'complete' && biome.validity === 'valid'
        ? biome.snapshot.entryRoom
        : undefined;
    if (room === undefined) throw new Error('fixture lacks an opening room');
    const x = createRoomActionAddress(goldenFBiome, goldenFOccurrenceId(1, 1), 'generic-x');
    const y = createRoomActionAddress(goldenFBiome, goldenFOccurrenceId(1, 1), 'generic-y');
    const z = createRoomActionAddress(goldenFBiome, goldenFOccurrenceId(1, 1), 'generic-z');
    const key = (owner: typeof x) => semanticAddressKey(owner);
    const transaction = (owner: typeof x): ExecutionTimelineTransaction =>
      Object.freeze({
        kind: 'fountainUse',
        owner: key(owner),
        interactionKey: 'fountain',
        window: Object.freeze({ kind: 'standard', phase: 'afterCombat' }),
      });
    const facts: PlannerTimelineFacts = Object.freeze({
      nodes: Object.freeze([
        Object.freeze({ owner: x, included: false }),
        Object.freeze({ owner: y, included: true }),
        Object.freeze({ owner: z, included: false }),
      ]),
      dependencies: Object.freeze([Object.freeze({ owner: y, afterOwner: x })]),
    });
    // Publication supplies only intended transactions and their planner-owned
    // dependency endpoints. The projection itself only copies owners and
    // edges; it does not infer anything from the transaction kind.
    const projected = assembleTimelineRelations(
      [transaction(x), transaction(y), transaction(z)],
      room,
      facts,
    );
    expect(projected.transactions.map((entry) => entry.owner)).toEqual([key(x), key(y), key(z)]);
    expect(projected.dependencies).toEqual([{ owner: key(y), afterOwner: key(x) }]);
    expect(projected.dependencies).not.toContainEqual({ owner: key(y), afterOwner: key(z) });
  });

  it('obligates every intended non-acquisition transaction and no acquisition', () => {
    for (const project of [
      fOnlyProject(),
      artificerCreatedBoonProject(),
      timePieceArtificerChildProject(),
      narcissusMysteryBoonProject(),
    ]) {
      const product = productFor(project);
      for (const occurrence of product.occurrences) {
        const obligatedTransactions = occurrence.timeline.transactions.filter(
          (transaction) => transaction.kind !== 'acquisition',
        );
        expect(occurrence.timeline.obligations).toHaveLength(obligatedTransactions.length);
        for (const transaction of occurrence.timeline.transactions)
          expect(
            occurrence.timeline.obligations.filter(
              (obligation) => obligation.owner === transaction.owner,
            ),
          ).toHaveLength(transaction.kind === 'acquisition' ? 0 : 1);
      }
    }
  });

  it('retains acquisition dependencies while omitting both owners from obligations', () => {
    // Same-giver Shop boon screens in one room stay chained.
    const product = productFor(surfaceQShopCorrelationProject());
    const occurrence = product.occurrences.find((entry) =>
      entry.timeline.dependencies.some((dependency) => {
        const byOwner = new Map(
          entry.timeline.transactions.map((transaction) => [transaction.owner, transaction]),
        );
        return (
          byOwner.get(dependency.owner)?.kind === 'acquisition' &&
          byOwner.get(dependency.afterOwner)?.kind === 'acquisition'
        );
      }),
    );
    expect(occurrence).toBeDefined();
    if (occurrence === undefined) throw new Error('fixture lacks an acquisition dependency');
    const byOwner = new Map(
      occurrence.timeline.transactions.map((transaction) => [transaction.owner, transaction]),
    );
    const dependency = occurrence.timeline.dependencies.find(
      (entry) =>
        byOwner.get(entry.owner)?.kind === 'acquisition' &&
        byOwner.get(entry.afterOwner)?.kind === 'acquisition',
    );
    expect(dependency).toBeDefined();
    expect(occurrence.timeline.obligations).not.toContainEqual(
      expect.objectContaining({ owner: dependency?.owner }),
    );
    expect(occurrence.timeline.obligations).not.toContainEqual(
      expect.objectContaining({ owner: dependency?.afterOwner }),
    );
  });

  it('retains Chaos continuations in Overview, not normal Doors', () => {
    const project = loadUnderworldIxionChaosCheckpoint();
    const product = productFor(project);
    expect(
      product.occurrences.some((occurrence) => occurrence.overview.additional !== undefined),
    ).toBe(true);
    for (const occurrence of product.occurrences) {
      expect(occurrence.doors).not.toHaveProperty('additional');
    }
  });
});
