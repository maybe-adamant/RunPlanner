import { catalog, createCatalog } from '@run-planner/hades2-catalog';
import { withUnstartedBiome } from '../authored-project/support/configured-projects';
import { declarations } from '@run-planner/hades2-catalog/test-support';
import {
  NO_PREVIOUS_RUNS,
  applyProjectCommand,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createExitDecisionAddress,
  createHubDecisionAddress,
  createHubSlotAddress,
  createHubVisitAddress,
  createIncomingRewardAddress,
  createLocalVisitSlotAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRouteStartKeepsakeSelectionAddress,
  createShopOfferAddress,
  createStartingRewardAddress,
  createTargetAddress,
  createTraitOfferAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
  simulateProject,
} from '@run-planner/engine/simulation';
import { describe, expect, it } from 'vitest';
import { ordinaryRoutePosition } from '../support/route-position';

import { evaluateProgressiveBiome } from '../../src/simulation/progressive/biome';
import { EMPTY_RESOURCE_PLACEMENTS } from '../../src/authored-project/defaults';

import {
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  hubVisitActions,
} from '@run-planner/test-fixtures/shared';
import {
  loadSurfaceNProject,
  nBiome,
  nLocalOccurrenceId,
  nOccurrenceId,
  nOccurrenceIds,
  nOpenSlotKeys,
  withoutNFirstVisitSideRooms,
} from '@run-planner/test-fixtures/surface';

function progressiveLocalOccurrenceId(slotKey: string, localSlotKey: string) {
  return createOccurrenceId(`progressive-n-${slotKey}-${localSlotKey}`);
}

function progressiveLocalOccurrenceIdsBySlot(slotKey: string) {
  const progression = catalog.biomeLayouts.byKey.N?.progression;
  const hubSlot =
    progression?.kind === 'hub'
      ? progression.slots.find((slot) => slot.slotKey === slotKey)
      : undefined;
  const room = hubSlot === undefined ? undefined : catalog.rooms.byKey[hubSlot.roomGameName];
  const group = room?.localChildren[0];
  return Object.freeze(
    Object.fromEntries(
      group?.kind === 'fixedRoomSlots'
        ? group.slots.map((slot) => [
            slot.slotKey,
            progressiveLocalOccurrenceId(slotKey, slot.slotKey),
          ])
        : [],
    ),
  );
}

function catalogWithImpossibleEncounters(keys: readonly string[]) {
  const impossibleKeys = new Set(keys);
  return createCatalog({
    ...declarations,
    encounterDefinitions: declarations.encounterDefinitions.map((definition) =>
      impossibleKeys.has(definition.key)
        ? {
            ...definition,
            requirements: {
              kind: 'counterRange' as const,
              axis: 'biomeDepthCache' as const,
              range: { min: 999 },
            },
          }
        : definition,
    ),
  });
}

function openHub(slotCount: number, resolvedBoardRewards = false) {
  const preHub = createOccurrenceId('progressive-n-prehub');
  let project = createProjectDocument(catalog, {
    projectId: `progressive-n-${slotCount}`,
    routeKey: 'Surface',
    configuredBiomeCount: 1,
  });
  const opening = project.route.biomes[0]!.topology!.startOccurrenceId;
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Surface'),
    value: {
      rewardType: 'Boon',
      payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
    },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(createIncomingRewardAddress(nBiome, opening), 'source'),
    value: {
      kind: 'traits',
      giverKey: 'Aphrodite',
      options: [
        { traitKey: 'AphroditeWeaponBoon', rarity: 'Common' },
        { traitKey: 'AphroditeSpecialBoon', rarity: 'Common' },
        { traitKey: 'AphroditeCastBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
    },
  });
  const openingDecision = createExitDecisionAddress(nBiome, {
    kind: 'occurrence',
    occurrenceId: opening,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: openingDecision,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(nBiome, openingDecision.source, 'prehub'),
    occurrenceId: preHub,
    gameName: 'N_PreHub01',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, preHub),
    value: {
      rewardType: 'Boon',
      payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
    },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(createIncomingRewardAddress(nBiome, preHub), 'source'),
    value: {
      kind: 'traits',
      giverKey: 'Apollo',
      options: [
        { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
        { traitKey: 'ApolloCastBoon', rarity: 'Common' },
        { traitKey: 'ApolloSprintBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
    },
  });
  const preHubDecision = createExitDecisionAddress(nBiome, {
    kind: 'occurrence',
    occurrenceId: preHub,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: preHubDecision,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceWithHubDecision',
    decision: preHubDecision,
    hub: createHubDecisionAddress(nBiome, 'hub'),
    prebossOccurrenceId: createOccurrenceId('progressive-n-preboss'),
  });
  const boardSlotKeys = [...nOpenSlotKeys, 'combat12'] as const;
  for (const slotKey of boardSlotKeys.slice(0, slotCount)) {
    project = applyProjectCommand(project, catalog, {
      kind: 'OpenHubSlot',
      slot: createHubSlotAddress(nBiome, 'hub', slotKey),
      occurrenceId: createOccurrenceId(`progressive-n-${slotKey}`),
      localOccurrenceIdsBySlot: progressiveLocalOccurrenceIdsBySlot(slotKey),
    });
  }
  if (resolvedBoardRewards) {
    for (const [slotKey, value] of Object.entries({
      combat01: { rewardType: 'MaxHealthDropBig' },
      combat02: { rewardType: 'MaxManaDropBig' },
      combat03: { rewardType: 'WeaponUpgrade' },
      combat05: { rewardType: 'HermesUpgrade' },
      combat09: { rewardType: 'SpellDrop' },
      combat10: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource' as const, source: 'AphroditeUpgrade' },
      },
      combat11: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource' as const, source: 'AresUpgrade' },
      },
      combat23: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
      },
      miniBoss01: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource' as const, source: 'HephaestusUpgrade' },
      },
    })) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(nBiome, createOccurrenceId(`progressive-n-${slotKey}`)),
        value,
      });
    }
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createIncomingRewardAddress(nBiome, createOccurrenceId('progressive-n-combat05')),
        'self',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Hermes',
        options: [
          { traitKey: 'SprintShieldBoon', rarity: 'Common' },
          { traitKey: 'SorcerySpeedBoon', rarity: 'Common' },
          { traitKey: 'DodgeChanceBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
  }
  return authorTestTraitsAndRequiredItems(project);
}

function nEvaluation(project: ReturnType<typeof openHub>) {
  const biome = simulateProject(catalog, project).route?.biomes.find(
    (candidate) => candidate.biomeKey === 'N',
  );
  if (biome === undefined) throw new Error('project lost N');
  return biome;
}

function progressiveN(project: ReturnType<typeof openHub>) {
  const plan = project.route.biomes.find((biome) => biome.biomeKey === 'N');
  if (plan === undefined) throw new Error('project lost authored N');
  const progressive = evaluateProgressiveBiome(catalog, nBiome, plan, {
    routePosition: ordinaryRoutePosition(catalog, 'Surface', 'N'),
    resourcePlacements: EMPTY_RESOURCE_PLACEMENTS,
    previousRuns: NO_PREVIOUS_RUNS,
    loadout: project.route.loadout,
  });
  if (progressive === null) throw new Error('N did not produce a progressive prefix');
  return progressive;
}

describe('Hub progressive biome evaluation', () => {
  it('retains an imported null entry as incomplete rather than manufacturing a Hub board', () => {
    let project = withUnstartedBiome(
      createProjectDocument(catalog, {
        projectId: 'progressive-n-empty',
        routeKey: 'Surface',
        configuredBiomeCount: 1,
      }),
      'N',
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Surface'),
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
      },
    });
    project = authorLegalTraitOffers(project);
    const biome = nEvaluation(project as ReturnType<typeof openHub>);

    expect(biome).toMatchObject({
      authoring: 'incomplete',
      coverage: { kind: 'none', reason: 'notEvaluated' },
      origin: createBiomeAddress('Surface', 'N'),
    });
  });

  it('covers the generated Hub-board prefix before an insufficient joint board', () => {
    const biome = nEvaluation(openHub(8));
    if (biome.authoring !== 'incomplete' || !('materializedPrefix' in biome)) {
      throw new Error('N did not retain an incomplete prefix');
    }

    expect(biome.coverage).toMatchObject({
      kind: 'prefix',
      through: { checkpoint: 'afterTargetGeneration' },
    });
    expect(biome.materializedPrefix.entryRoom?.gameName).toBe('N_Opening01');
    expect(biome.materializedPrefix.decisions.map((decision) => decision.kind)).toEqual([
      'batch',
      'hub',
    ]);
    expect(
      biome.history.events.some(
        (event) => event.kind === 'roomCreated' && event.source === 'hubTarget',
      ),
    ).toBe(true);
  });

  it('publishes a complete open board as one prefix region before visits are authored', () => {
    const biome = nEvaluation(openHub(9, true));
    if (biome.authoring !== 'incomplete' || !('materializedPrefix' in biome)) {
      throw new Error('N board did not produce a prefix');
    }
    const hub = biome.materializedPrefix.decisions.find((decision) => decision.kind === 'hub');
    if (hub?.kind !== 'hub') throw new Error('N board lost Hub decision');

    expect(hub.board.targets).toHaveLength(9);
    expect(hub.board.targets.every((target) => !target.room.entered)).toBe(true);
    expect(
      biome.history.ledgers.roomCreations.filter((event) => event.source === 'hubTarget'),
    ).toHaveLength(9);
    expect(biome.coverage).toMatchObject({
      kind: 'prefix',
      through: {
        owner: hub.board.targets.at(-1)?.origin,
        checkpoint: 'afterTargetGeneration',
      },
    });
  });

  it.each([9, 10])(
    'authors every participant on a %i-door board before any Hub visit is selected',
    (slotCount) => {
      const project = openHub(slotCount);
      const hub = project.route.biomes
        .find((biome) => biome.biomeKey === 'N')
        ?.topology?.decisions.find((decision) => decision.kind === 'hub');
      if (hub?.kind !== 'hub') throw new Error('partial Hub board lost its authored decision');
      expect(hub.openTargets).toHaveLength(slotCount);
      expect(hub.actions).toEqual([]);

      const candidates = createPreparedProjectCandidateSession(
        catalog,
        simulateProjectAssembly(catalog, project),
      );
      for (const target of hub.openTargets) {
        expect(
          candidates.evaluate({
            kind: 'incomingReward',
            reward: createIncomingRewardAddress(nBiome, target.occurrenceId),
            value: {
              rewardType: 'Boon',
              payload: { kind: 'BoonSource', source: 'AresUpgrade' },
            },
          }),
        ).toMatchObject({
          kind: 'incomingReward',
          result: { supported: true, findings: [] },
        });
      }
    },
  );

  it('orders one Hub visit as target lifecycle, side generation, then local lifecycle', () => {
    const base = withoutNFirstVisitSideRooms(loadSurfaceNProject());
    const sideBlocked = applyProjectCommand(base, catalog, {
      kind: 'SetLocalVisitGeneration',
      slot: createLocalVisitSlotAddress(
        nBiome,
        nOccurrenceId('combat02'),
        'sideRooms',
        'sideDoor2',
      ),
      generation: 'notGenerated',
    });
    const targetBlocked = applyProjectCommand(sideBlocked, catalog, {
      kind: 'SelectEncounter',
      phase: createEncounterPhaseAddress(
        nBiome,
        { kind: 'occurrence', occurrenceId: nOccurrenceId('combat02') },
        'Encounter',
      ),
      encounterKey: 'ArtemisCombatN',
    });
    const evaluation = (project: typeof base, impossibleEncounterKeys: readonly string[]) => {
      const biome = simulateProject(
        catalogWithImpossibleEncounters(impossibleEncounterKeys),
        project,
      ).route?.biomes.find((candidate) => candidate.biomeKey === 'N');
      if (
        biome?.authoring !== 'complete' ||
        biome.validity !== 'invalid' ||
        !('assessmentPrefix' in biome)
      ) {
        throw new Error('Hub phase-order fixture did not produce a bounded invalid evaluation');
      }
      return biome;
    };
    const targetLifecycle = evaluation(targetBlocked, ['ArtemisCombatN', 'GeneratedNSubRoom']);
    const sideGeneration = evaluation(sideBlocked, ['GeneratedNSubRoom']);
    const localRoomLifecycle = evaluation(base, ['GeneratedNSubRoom']);
    const combat02 = nOccurrenceId('combat02');
    const visit = createHubVisitAddress(nBiome, 'hub', 3);
    const localOwner = {
      kind: 'occurrence' as const,
      occurrenceId: nLocalOccurrenceId('combat02', 'sideDoor1'),
    };

    expect(targetLifecycle.coverage).toMatchObject({
      blockedAt: createEncounterPhaseAddress(
        nBiome,
        { kind: 'occurrence', occurrenceId: combat02 },
        'Encounter',
      ),
    });
    expect(targetLifecycle.assessmentPrefix?.frontier).toMatchObject({
      kind: 'hubVisit',
      origin: visit,
      phase: 'targetLifecycle',
    });
    expect(sideGeneration.coverage).toMatchObject({
      blockedAt: createLocalVisitSlotAddress(nBiome, combat02, 'sideRooms', 'sideDoor2'),
    });
    expect(sideGeneration.assessmentPrefix?.frontier).toMatchObject({
      kind: 'hubVisit',
      origin: visit,
      phase: 'sideGeneration',
    });
    expect(localRoomLifecycle.coverage).toMatchObject({
      blockedAt: createEncounterPhaseAddress(nBiome, localOwner, 'Encounter'),
    });
    expect(localRoomLifecycle.assessmentPrefix?.frontier).toMatchObject({
      kind: 'hubVisit',
      origin: visit,
      phase: 'localRoomLifecycle',
      enteredLocalRooms: [
        expect.objectContaining({
          origin: createOccurrenceAddress(nBiome, nLocalOccurrenceId('combat02', 'sideDoor1')),
        }),
      ],
    });
  });

  it('stops the engine walk at a later main-room blocker without replaying prior restores', () => {
    const blockedOccurrence = nOccurrenceId('combat02');
    const laterOccurrence = nOccurrenceId('combat11');
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'SelectEncounter',
      phase: createEncounterPhaseAddress(
        nBiome,
        { kind: 'occurrence', occurrenceId: blockedOccurrence },
        'Encounter',
      ),
      encounterKey: 'ArtemisCombatN',
    });
    const biome = simulateProject(
      catalogWithImpossibleEncounters(['ArtemisCombatN']),
      project,
    ).route?.biomes.find((candidate) => candidate.biomeKey === 'N');
    if (
      biome?.authoring !== 'complete' ||
      biome.validity !== 'invalid' ||
      !('assessmentPrefix' in biome)
    ) {
      throw new Error('main-room blocker did not produce a bounded Hub walk');
    }

    expect(biome.assessmentPrefix?.frontier).toMatchObject({
      kind: 'hubVisit',
      origin: createHubVisitAddress(nBiome, 'hub', 3),
      phase: 'targetLifecycle',
    });
    expect(
      biome.history.ledgers.roomCreations.filter((event) => event.source === 'hubTarget'),
    ).toHaveLength(9);
    expect(
      biome.history.ledgers.roomRestores.filter((event) => event.restoreKind === 'hub'),
    ).toHaveLength(2);
    expect(
      biome.history.events.filter(
        (event) =>
          event.kind === 'roomEntered' &&
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === nOccurrenceId('combat05'),
      ),
    ).toHaveLength(1);
    expect(
      biome.history.events.some(
        (event) =>
          event.kind === 'roomEntered' &&
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === laterOccurrence,
      ),
    ).toBe(false);
  });

  it('stops inside a side room after one parent restore without replaying its main room', () => {
    const firstSide = nLocalOccurrenceId('combat05', 'sideDoor2');
    const blockedSide = nLocalOccurrenceId('combat05', 'sideDoor1');
    const main = nOccurrenceId('combat05');
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'SelectEncounter',
      phase: createEncounterPhaseAddress(
        nBiome,
        { kind: 'occurrence', occurrenceId: firstSide },
        'Encounter',
      ),
      encounterKey: 'GeneratedNSubRoom_Bigger',
    });
    const biome = simulateProject(
      catalogWithImpossibleEncounters(['GeneratedNSubRoom']),
      project,
    ).route?.biomes.find((candidate) => candidate.biomeKey === 'N');
    if (
      biome?.authoring !== 'complete' ||
      biome.validity !== 'invalid' ||
      !('assessmentPrefix' in biome)
    ) {
      throw new Error('side-room blocker did not produce a bounded Hub walk');
    }

    expect(biome.assessmentPrefix?.frontier).toMatchObject({
      kind: 'hubVisit',
      origin: createHubVisitAddress(nBiome, 'hub', 1),
      phase: 'localRoomLifecycle',
      enteredLocalRooms: [
        expect.objectContaining({ occurrenceId: firstSide }),
        expect.objectContaining({ occurrenceId: blockedSide }),
      ],
      parentRestores: [
        expect.objectContaining({ room: expect.objectContaining({ occurrenceId: main }) }),
      ],
    });
    expect(
      biome.history.ledgers.roomRestores.filter((event) => event.restoreKind === 'parent'),
    ).toHaveLength(1);
    expect(
      biome.history.ledgers.roomRestores.filter((event) => event.restoreKind === 'hub'),
    ).toHaveLength(0);
    expect(
      biome.history.events.filter(
        (event) =>
          event.kind === 'roomEntered' &&
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === main,
      ),
    ).toHaveLength(1);
  });

  it('publishes the reached visit as coverage at a Hub local frontier', () => {
    const project = collectTestRequiredItems(
      applyProjectCommand(openHub(9, true), catalog, {
        kind: 'ReplaceHubActionOrder',
        hub: createHubDecisionAddress(nBiome, 'hub'),
        actions: hubVisitActions(['combat05', 'combat02']),
      }),
    );
    const biome = nEvaluation(project);

    expect(biome.coverage, JSON.stringify(biome.findings)).toMatchObject({
      kind: 'prefix',
      through: {
        owner: createHubVisitAddress(nBiome, 'hub', 2),
        checkpoint: 'afterTargetGeneration',
      },
    });
    expect(biome.findings).toContainEqual(
      expect.objectContaining({
        code: 'sideRoomGenerationUnavailable',
        origin: createLocalVisitSlotAddress(
          nBiome,
          createOccurrenceId('progressive-n-combat02'),
          'sideRooms',
          'sideDoor2',
        ),
      }),
    );
  });

  it('retains physical board targets and the active visit through their invalid regions', () => {
    const boardProject = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(nBiome, nOccurrenceId('combat10')),
      value: { rewardType: 'WeaponUpgrade' },
    });
    const board = progressiveN(boardProject as ReturnType<typeof openHub>);
    const retainedBoard = board.materializedPrefix.decisions.find(
      (decision) => decision.kind === 'hub',
    );
    if (retainedBoard?.kind !== 'hub') throw new Error('invalid board lost its Hub decision');

    expect(board.assessmentPrefix?.frontier).toMatchObject({ kind: 'hubBoard' });
    expect(retainedBoard.board.targets).toHaveLength(9);
    expect(retainedBoard.visits.map((visit) => visit.visitIndex)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(
      board.history.events.filter(
        (event) => event.kind === 'roomCreated' && event.source === 'hubTarget',
      ),
    ).toHaveLength(9);
    // The authored visit roster stays visible, but the invalid board does not
    // manufacture any entered Hub traversal or return lifecycle.
    expect(board.history.events.some((event) => event.kind === 'roomRestored')).toBe(false);
    // Combat03 already offers the singleton Weapon and is assigned after Combat10.
    expect(board.rewards.findings).toContainEqual(
      expect.objectContaining({
        code: 'rewardBagEntryUnavailable',
        origin: createIncomingRewardAddress(nBiome, nOccurrenceId('combat03')),
      }),
    );

    const sideProject = applyProjectCommand(
      withoutNFirstVisitSideRooms(loadSurfaceNProject()),
      catalog,
      {
        kind: 'SetLocalVisitGeneration',
        slot: createLocalVisitSlotAddress(
          nBiome,
          nOccurrenceId('combat02'),
          'sideRooms',
          'sideDoor2',
        ),
        generation: 'notGenerated',
      },
    );
    const side = progressiveN(sideProject as ReturnType<typeof openHub>);
    const frontier = side.assessmentPrefix?.frontier;

    expect(frontier).toMatchObject({
      kind: 'hubVisit',
      phase: 'sideGeneration',
      target: { hubSlotKey: 'combat02' },
      enteredLocalRooms: [],
      parentRestores: [],
    });
    expect(
      side.history.rooms.find(
        (room) =>
          room.origin.kind === 'occurrence' &&
          room.origin.occurrenceId === nOccurrenceId('combat02'),
      )?.outgoingGeneration,
    ).toBeDefined();
    expect(
      side.history.rooms.some(
        (room) =>
          room.origin.kind === 'occurrence' &&
          room.origin.occurrenceId === nLocalOccurrenceId('combat02', 'sideDoor1'),
      ),
    ).toBe(false);
    // Only the two earlier visits' Hub returns; the blocked visit restores nothing.
    expect(side.history.ledgers.roomRestores.map((event) => event.restoreKind)).toEqual([
      'hub',
      'hub',
    ]);
  });

  it('blocks at invalid Hub board generation before a simultaneous visit failure', () => {
    let project = withoutNFirstVisitSideRooms(loadSurfaceNProject());
    // Combat03 already offers the singleton Weapon and is assigned after Combat10.
    const boardReward = createIncomingRewardAddress(nBiome, nOccurrenceId('combat03'));
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(nBiome, nOccurrenceId('combat10')),
      value: { rewardType: 'WeaponUpgrade' },
    });
    const laterVisitFailure = createLocalVisitSlotAddress(
      nBiome,
      nOccurrenceId('combat02'),
      'sideRooms',
      'sideDoor2',
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'SetLocalVisitGeneration',
      slot: laterVisitFailure,
      generation: 'notGenerated',
    });
    const biome = nEvaluation(project as ReturnType<typeof openHub>);
    if (
      biome.authoring !== 'complete' ||
      biome.validity !== 'invalid' ||
      !('assessmentPrefix' in biome)
    ) {
      throw new Error('simultaneous Hub failure did not produce a bounded invalid evaluation');
    }

    expect(biome.coverage).toMatchObject({ kind: 'prefix', blockedAt: boardReward });
    expect(biome.assessmentPrefix?.frontier).toMatchObject({ kind: 'hubBoard' });
    expect(biome.findings).toContainEqual(
      expect.objectContaining({ code: 'rewardBagEntryUnavailable', origin: boardReward }),
    );
    expect(biome.findings).not.toContainEqual(
      expect.objectContaining({ origin: laterVisitFailure }),
    );
  });

  it('stops a local reward-bag failure within side generation before Hub entry', () => {
    let project = loadSurfaceNProject();
    for (const slotKey of ['sideDoor1', 'sideDoor2'] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(nBiome, nLocalOccurrenceId('combat05', slotKey)),
        value: { rewardType: 'AirBoost' },
      });
    }
    const progressive = progressiveN(project as ReturnType<typeof openHub>);
    const frontier = progressive.assessmentPrefix?.frontier;

    expect(frontier).toMatchObject({
      kind: 'hubVisit',
      phase: 'sideGeneration',
      target: { hubSlotKey: 'combat05' },
      enteredLocalRooms: [],
      parentRestores: [],
    });
    expect(progressive.findings).toContainEqual(
      expect.objectContaining({
        code: 'rewardBagEntryUnavailable',
        origin: createIncomingRewardAddress(nBiome, nLocalOccurrenceId('combat05', 'sideDoor2')),
      }),
    );
    expect(
      progressive.history.ledgers.roomCreations.some(
        (event) =>
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === nLocalOccurrenceId('combat05', 'sideDoor2'),
      ),
    ).toBe(true);
    expect(progressive.history.events.some((event) => event.kind === 'roomRestored')).toBe(false);
  });

  it('keeps incomplete Hub selection explicit while still evaluating the board-completing slot', () => {
    const project = openHub(8);
    const candidates = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
    );

    expect(
      candidates.evaluate({
        kind: 'hubSlot',
        slot: createHubSlotAddress(nBiome, 'hub', nOpenSlotKeys[8]!),
        open: true,
        occurrenceId: createOccurrenceId('progressive-n-completing-slot'),
        localOccurrenceIdsBySlot: progressiveLocalOccurrenceIdsBySlot(nOpenSlotKeys[8]!),
      }),
    ).toMatchObject({ kind: 'hubSlot', result: { selectedPossible: true } });

    const empty = createProjectDocument(catalog, {
      projectId: 'progressive-n-candidate-empty',
      routeKey: 'Surface',
      configuredBiomeCount: 1,
    });
    expect(
      createPreparedProjectCandidateSession(
        catalog,
        simulateProjectAssembly(catalog, empty),
      ).evaluate({
        kind: 'hubSlot',
        slot: createHubSlotAddress(nBiome, 'hub', 'combat01'),
        open: true,
        occurrenceId: createOccurrenceId('progressive-n-uncovered-slot'),
        localOccurrenceIdsBySlot: progressiveLocalOccurrenceIdsBySlot('combat01'),
      }),
    ).toEqual({
      kind: 'unavailable',
      reason: 'coverageNotReached',
      evidence: {
        kind: 'coverageNotReached',
        requiredOwner: createHubSlotAddress(nBiome, 'hub', 'combat01'),
        requiredCheckpoint: 'afterTargetGeneration',
        coverage: { kind: 'none', reason: 'notEvaluated' },
      },
    });

    // The Hub exists here, but its board is deliberately still empty.  The
    // minimum open count is a board-level completeness finding, not a reason
    // to make the first physical-door action unavailable.
    const freshBoard = openHub(0);
    const firstSlot = {
      kind: 'hubSlot' as const,
      slot: createHubSlotAddress(nBiome, 'hub', nOpenSlotKeys[0]!),
      open: true,
      occurrenceId: createOccurrenceId('progressive-n-first-slot'),
      localOccurrenceIdsBySlot: progressiveLocalOccurrenceIdsBySlot(nOpenSlotKeys[0]!),
    };
    expect(
      createPreparedProjectCandidateSession(
        catalog,
        simulateProjectAssembly(catalog, freshBoard),
      ).evaluate(firstSlot),
    ).toMatchObject({
      kind: 'hubSlot',
      result: { selectedPossible: true, findings: [] },
    });
    const withFirstSlot = applyProjectCommand(freshBoard, catalog, {
      kind: 'OpenHubSlot',
      slot: firstSlot.slot,
      occurrenceId: firstSlot.occurrenceId,
      localOccurrenceIdsBySlot: firstSlot.localOccurrenceIdsBySlot,
    });
    const hub = withFirstSlot.route.biomes
      .find((biome) => biome.biomeKey === 'N')
      ?.topology?.decisions.find((decision) => decision.kind === 'hub');
    expect(hub).toMatchObject({ kind: 'hub', openTargets: [{ hubSlotKey: nOpenSlotKeys[0] }] });
  });

  it('derives one-based Hub visit addresses from aggregate authored order', () => {
    const project = applyProjectCommand(openHub(9), catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(['combat05']),
    });
    const plan = project.route.biomes.find((biome) => biome.biomeKey === 'N');

    expect(plan?.topology?.decisions).toContainEqual(
      expect.objectContaining({ kind: 'hub', actions: hubVisitActions(['combat05']) }),
    );
  });
});

describe('Hub visit blocks', () => {
  /** The selected N trait offer of one room's incoming reward, made illegal by a Heroic option. */
  function illegalIncomingTraitOffer(occurrenceId: ReturnType<typeof createOccurrenceId>) {
    const project = authorLegalTraitOffers(loadSurfaceNProject());
    const evaluated = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'N',
    );
    const selected =
      evaluated !== undefined && 'rewards' in evaluated
        ? evaluated.rewards.selectedTraitOffers.find(
            (offer) =>
              offer.address.owner.kind === 'incomingReward' &&
              offer.address.owner.occurrenceId === occurrenceId,
          )
        : undefined;
    if (selected?.offer.kind !== 'traits') throw new Error(`${occurrenceId} has no trait offer`);
    const [first, ...rest] = selected.offer.options;
    if (first === undefined) throw new Error(`${occurrenceId} trait offer is empty`);
    return Object.freeze({
      trait: selected.address,
      project: applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait: selected.address,
        value: { ...selected.offer, options: [{ ...first, rarity: 'Heroic' }, ...rest] },
      }),
    });
  }

  function blockedN(project: ReturnType<typeof loadSurfaceNProject>) {
    const biome = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'N',
    );
    if (biome === undefined || !('assessmentPrefix' in biome) || biome.coverage.kind !== 'prefix')
      throw new Error('N lost its blocked evaluation');
    return Object.freeze({ ...biome, coverage: biome.coverage });
  }

  const entered = (biome: ReturnType<typeof blockedN>, occurrenceId: string) =>
    biome.history.events.some(
      (event) =>
        event.kind === 'roomEntered' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === occurrenceId,
    );

  it('keeps the Hub board and earlier visits before a blocking side-room Fig Leaf', () => {
    const side = nLocalOccurrenceId('combat11', 'sideDoor1');
    const phase = createEncounterPhaseAddress(
      nBiome,
      { kind: 'occurrence', occurrenceId: side },
      'Encounter',
    );
    let project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'SkipEncounterKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFigLeafSkip',
      phase,
      value: true,
    });
    const n = blockedN(project);

    expect(n.coverage.blockedAt).toMatchObject({ kind: 'figLeafPhase', encounter: phase });
    expect(n.coverage.roomTimeline?.room).toEqual(createOccurrenceAddress(nBiome, side));
    // The board and the earlier visits, each returned to the Hub, are kept.
    expect(
      n.history.ledgers.roomCreations.filter((event) => event.source === 'hubTarget'),
    ).toHaveLength(9);
    expect(
      n.history.ledgers.roomRestores.filter((event) => event.restoreKind === 'hub'),
    ).toHaveLength(3);
    expect(entered(n, side)).toBe(true);
    expect(n.assessmentPrefix?.frontier).toMatchObject({
      kind: 'hubVisit',
      origin: createHubVisitAddress(nBiome, 'hub', 4),
      phase: 'localRoomLifecycle',
      enteredLocalRooms: [expect.objectContaining({ occurrenceId: side })],
    });
  });

  it('enters the Preboss after the Hub handoff when its Shop inventory blocks its Overview', () => {
    const preboss = createOccurrenceAddress(nBiome, nOccurrenceIds.preboss);
    const offer = createShopOfferAddress(nBiome, nOccurrenceIds.preboss, 'MajorNonBoon');
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'WeaponUpgradeDrop' },
    });
    const n = blockedN(project);

    expect(n.coverage.blockedAt).toEqual(offer);
    expect(n.coverage.roomTimeline).toBeUndefined();
    // Every visit returned to the Hub before its handoff generated the Preboss.
    expect(
      n.history.ledgers.roomRestores.filter((event) => event.restoreKind === 'hub'),
    ).toHaveLength(6);
    expect(entered(n, nOccurrenceIds.preboss)).toBe(true);
    expect(
      n.history.events.some(
        (event) =>
          'operationIndex' in event &&
          event.kind !== 'roomPrepared' &&
          event.kind !== 'encounterRecorded' &&
          event.kind !== 'offerPointMaterialized' &&
          event.kind !== 'roomEntered' &&
          semanticAddressKey(event.origin) === semanticAddressKey(preboss),
      ),
    ).toBe(false);
    // The Hub-owned handoff is reached; the Boss beyond the Preboss is not.
    expect(n.assessmentPrefix?.decisions.at(-1)).toMatchObject({
      kind: 'batch',
      parent: { origin: { kind: 'hubRoom' } },
      targets: [expect.objectContaining({ room: expect.objectContaining({ origin: preboss }) })],
    });
    expect(n.assessmentPrefix?.fixedRoomLinks).toEqual([]);
  });

  it('enters a Hub visit target whose reward blocks its Timeline', () => {
    const target = nOccurrenceId('combat11');
    const { trait, project } = illegalIncomingTraitOffer(target);
    const n = blockedN(project);

    expect(n.coverage.blockedAt).toEqual(trait);
    expect(n.coverage.roomTimeline?.room).toEqual(createOccurrenceAddress(nBiome, target));
    expect(entered(n, target)).toBe(true);
    expect(n.assessmentPrefix?.frontier).toMatchObject({
      kind: 'hubVisit',
      origin: createHubVisitAddress(nBiome, 'hub', 4),
      phase: 'targetLifecycle',
    });
  });
});
