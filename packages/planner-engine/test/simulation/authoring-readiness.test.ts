import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createBiomeAddress,
  createExitSelectionAddress,
  createExitDecisionAddress,
  createBatchRewardStoreAddress,
  createKeepsakeEquipResultAddress,
  createHubDecisionAddress,
  createHubFountainAddress,
  createHubOpenSetAddress,
  createHubRerollAddress,
  createHubSlotAddress,
  createHubVisitAddress,
  createIncomingRewardAddress,
  createJudgmentArcanaAddress,
  createLocalVisitOrderAddress,
  createLocalVisitSlotAddress,
  createOccurrenceAddress,
  createRouteAddress,
  createRoomActionAddress,
  createLocalRewardAddress,
  createPostbossKeepsakeSelectionAddress,
  createRouteStartKeepsakeSelectionAddress,
  createStartingRewardAddress,
  createShopOfferAddress,
  createSteadyGrowthOutcomeAddress,
  createTraitOfferAddress,
  createTranscendentEmbryoOutcomeAddress,
  createTargetAddress,
  createOccurrenceId,
  hermesShrineDeliveryEntryKey,
  roomActionKey,
  projectCommandAuthoringAddresses,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import { authoringReadinessAt, simulateProjectAssembly } from '@run-planner/engine/simulation';
import {
  loadSurfaceNProject,
  loadSurfaceNEntryFrontierResolvedProject,
  loadSurfaceNOProject,
  loadSurfaceNOPQProject,
  nBiome,
  nLocalOccurrenceId,
  nOccurrenceId,
  nOccurrenceIds,
  nVisitSlotKeys,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceId,
} from '@run-planner/test-fixtures/surface';
import {
  loadSurfaceNOHermesShrineDeliveryCheckpoint,
  loadSurfaceScheduledLifecycleCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/surface';
import {
  createCompleteFGProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenGBiome,
  goldenGOccurrenceId,
  createGoldenFGHProject,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import { loadUnderworldIxionChaosCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  hubVisitActions,
  settleTestEdit,
} from '@run-planner/test-fixtures/shared';
import { compareOwnerLocations } from '../../src/simulation/progressive/finding-location';
import { firstSupportedReroll, withArcana } from '../support/rerolls';

import {
  createFProject,
  createFOpeningBatch,
  createFStart,
  createUnresolvedFOpeningBatch,
  fBiome,
  fDecision,
  fStartId,
} from './support/f-takeover-project';

describe('chronological authoring horizon', () => {
  it('owns offered-room replacement at the door while keeping its interior locked', () => {
    const decision = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: goldenFOccurrenceId(1, 1),
    });
    let project = applyProjectCommand(authorLegalTraitOffers(createCompleteFGProject()), catalog, {
      kind: 'RemoveExitDecision',
      decision,
    });
    project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenFBiome, decision.source),
      storeKey: 'RunProgress',
    });
    const target = createTargetAddress(goldenFBiome, decision.source, 'exit1');
    const occurrence = createOccurrenceAddress(goldenFBiome, createOccurrenceId('partial-door'));
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target,
      occurrenceId: occurrence.occurrenceId,
      gameName: 'F_Combat01',
    });
    const owners = projectCommandAuthoringAddresses(
      {
        kind: 'ReplaceOccurrenceRoom',
        occurrence,
        gameName: 'F_Combat03',
      },
      project,
    );
    expect(owners).toEqual([target]);
    const assembly = simulateProjectAssembly(catalog, project);
    expect(authoringReadinessAt(assembly, owners[0]!)).toBe('editable');
    expect(authoringReadinessAt(assembly, occurrence)).toBe('locked');
    // A room-local command still belongs to the destination interior.
    const [wellOwner] = projectCommandAuthoringAddresses(
      { kind: 'AddStygianWell', occurrence },
      project,
    );
    expect(authoringReadinessAt(assembly, wellOwner!)).toBe('locked');
    // A start room has no incoming normal target and keeps its own boundary.
    const start = createOccurrenceAddress(
      goldenFBiome,
      project.route.biomes[0]!.topology!.startOccurrenceId!,
    );
    expect(
      projectCommandAuthoringAddresses(
        { kind: 'ReplaceOccurrenceRoom', occurrence: start, gameName: 'F_Opening01' },
        project,
      ),
    ).toEqual([start]);
  });

  it('keeps reached rooms editable when a selected additional room has no outgoing decision', () => {
    const contractId = createOccurrenceId('readiness-contract');
    const shopId = goldenGOccurrenceId(5, 1);
    const base = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'AddZagreusContract',
      additional: createAdditionalExitAddress(goldenGBiome, shopId, 'zagreusContract'),
      occurrenceId: contractId,
    });
    const decision = createExitDecisionAddress(goldenGBiome, {
      kind: 'occurrence',
      occurrenceId: contractId,
    });
    const selected = applyProjectCommand(base, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenGBiome, {
        kind: 'occurrence',
        occurrenceId: shopId,
      }),
      value: { kind: 'additional', additionalExitKey: 'zagreusContract' },
    });
    const project = collectTestRequiredItems(
      applyProjectCommand(selected, catalog, {
        kind: 'RemoveExitDecision',
        decision,
      }),
    );
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.issue?.owner).toEqual(
      createBatchRewardStoreAddress(goldenGBiome, decision.source),
    );
    expect(authoringReadinessAt(assembly, decision)).toBe('editable');
    expect(authoringReadinessAt(assembly, createOccurrenceAddress(goldenGBiome, contractId))).toBe(
      'editable',
    );
    expect(
      authoringReadinessAt(
        assembly,
        createOccurrenceAddress(goldenGBiome, goldenGOccurrenceId(5, 1)),
      ),
    ).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
      ),
    ).toBe('editable');
    const prebossId = createOccurrenceId('readiness-contract-preboss');
    const continued = applyProjectCommand(project, catalog, {
      kind: 'CreateTakeoverBatch',
      decision,
      gameName: 'G_PreBoss01',
      targetOccurrenceIds: { exit1: prebossId },
    });
    expect(
      continued.route.biomes
        .find((biome) => biome.biomeKey === 'G')!
        .topology!.occurrences.some((room) => room.occurrenceId === prebossId),
    ).toBe(true);
  });

  it('locates absent outgoing decisions after ordinary rooms without locking the reached prefix', () => {
    const roomId = goldenGOccurrenceId(5, 1);
    const decision = createExitDecisionAddress(goldenGBiome, {
      kind: 'occurrence',
      occurrenceId: roomId,
    });
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision,
    });
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.issue?.owner).toEqual(
      createBatchRewardStoreAddress(goldenGBiome, decision.source),
    );
    expect(authoringReadinessAt(assembly, decision)).toBe('editable');
    expect(authoringReadinessAt(assembly, createOccurrenceAddress(goldenGBiome, roomId))).toBe(
      'editable',
    );
    expect(
      authoringReadinessAt(
        assembly,
        createOccurrenceAddress(goldenGBiome, goldenGOccurrenceId(1, 1)),
      ),
    ).toBe('editable');
  });

  it('keeps route-start loadout repairable while locking the first occurrence', () => {
    const selection = createRouteStartKeepsakeSelectionAddress('Underworld');
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection,
      keepsakeKey: 'TempHammerKeepsake',
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const result = createKeepsakeEquipResultAddress(selection, 'experimentalHammer');

    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: result,
    });
    expect(authoringReadinessAt(assembly, selection)).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
      ),
    ).toBe('locked');
  });

  it('keeps a Postboss keepsake selection editable while its equip result is incomplete', () => {
    const owner = createOccurrenceAddress(nBiome, createOccurrenceId('surface-n-preboss:postboss'));
    const selection = createPostbossKeepsakeSelectionAddress(owner);
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplacePostbossKeepsake',
      selection,
      keepsakeKey: 'HadesAndPersephoneKeepsake',
    });
    const assembly = simulateProjectAssembly(catalog, project);

    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: owner,
    });
    expect(authoringReadinessAt(assembly, selection)).toBe('editable');
  });

  it('preserves equality at an explicit history checkpoint over structural and timeline coordinates', () => {
    const history = { historySequence: 12, historyBoundary: 'at' as const };
    expect(
      compareOwnerLocations(
        { ...history, decisionIndex: 1, roomOccurrenceId: 'same', roomTimelineIndex: 0 },
        { ...history, decisionIndex: 2, roomOccurrenceId: 'same', roomTimelineIndex: 5 },
      ),
    ).toBe(0);
    expect(
      compareOwnerLocations(
        { decisionIndex: 1, roomOccurrenceId: 'same', roomTimelineIndex: 6 },
        { ...history, decisionIndex: 1, roomOccurrenceId: 'same', roomTimelineIndex: 5 },
      ),
    ).toBeGreaterThan(0);
  });
  it('keeps the whole incomplete occurrence editable while locking its outgoing decision', () => {
    const id = createOccurrenceId('golden-h-combat09');
    const reward = createLocalRewardAddress(goldenHBiome, id, 'cages', 'cage2');
    const blocking = createRoomActionAddress(
      goldenHBiome,
      id,
      roomActionKey({ kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage2' }),
    );
    const later = createRoomActionAddress(
      goldenHBiome,
      id,
      roomActionKey({ kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage1' }),
    );
    let project = applyProjectCommand(authorLegalTraitOffers(createGoldenFGHProject()), catalog, {
      kind: 'MoveRoomAction',
      action: blocking,
      toIndex: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalReward',
      reward,
      value: { rewardType: 'MaxHealthDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalReward',
      reward,
      value: { rewardType: 'WeaponUpgrade' },
    });
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createOccurrenceAddress(goldenHBiome, id),
    });
    expect(authoringReadinessAt(assembly, blocking)).toBe('editable');
    expect(authoringReadinessAt(assembly, reward)).toBe('editable');
    expect(authoringReadinessAt(assembly, createOccurrenceAddress(goldenHBiome, id))).toBe(
      'editable',
    );
    expect(authoringReadinessAt(assembly, later)).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createExitDecisionAddress(goldenHBiome, {
          kind: 'occurrence',
          occurrenceId: id,
        }),
      ),
    ).toBe('locked');
  });

  it('keeps generated Hub side siblings editable while locking entered local lifecycles and later visits', () => {
    const original = loadSurfaceNOProject();
    const first = nLocalOccurrenceId('combat05', 'sideDoor3');
    const project = {
      ...original,
      route: {
        ...original.route,
        biomes: original.route.biomes.map((biome) =>
          biome.biomeKey !== 'N' || biome.topology === null
            ? biome
            : {
                ...biome,
                topology: {
                  ...biome.topology,
                  occurrences: biome.topology.occurrences.map((room) =>
                    room.occurrenceId !== first || room.state.kind !== 'counted'
                      ? room
                      : { ...room, state: { ...room.state, reward: null } },
                  ),
                },
              },
        ),
      },
    };
    const assembly = simulateProjectAssembly(catalog, project);
    const second = nLocalOccurrenceId('combat05', 'sideDoor2');
    const room = project.route.biomes
      .find((biome) => biome.biomeKey === 'N')!
      .topology!.occurrences.find((room) => room.occurrenceId === second)!;
    const action = room.roomActions.order[0];
    if (action === undefined)
      throw new Error('entered side fixture lacks its real acquisition action');
    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createOccurrenceAddress(nBiome, nOccurrenceId('combat05')),
    });
    expect(authoringReadinessAt(assembly, createOccurrenceAddress(nBiome, first))).toBe('locked');
    expect(authoringReadinessAt(assembly, createIncomingRewardAddress(nBiome, second))).toBe(
      'editable',
    );
    expect(
      authoringReadinessAt(
        assembly,
        createLocalVisitOrderAddress(nBiome, nOccurrenceId('combat05'), 'sideRooms'),
      ),
    ).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createRoomActionAddress(nBiome, second, roomActionKey(action)),
      ),
    ).toBe('locked');
    expect(
      authoringReadinessAt(assembly, createOccurrenceAddress(nBiome, nOccurrenceId('combat11'))),
    ).toBe('locked');
  });

  it('keeps normal-door siblings editable as decision inputs without opening their room lifecycles', () => {
    const original = createCompleteFGProject();
    const selected = goldenFOccurrenceId(2, 1);
    const sibling = goldenFOccurrenceId(2, 2);
    const project = {
      ...original,
      route: {
        ...original.route,
        biomes: original.route.biomes.map((biome) =>
          biome.biomeKey !== 'F' || biome.topology === null
            ? biome
            : {
                ...biome,
                topology: {
                  ...biome.topology,
                  occurrences: biome.topology.occurrences.map((room) =>
                    room.occurrenceId !== selected || room.state.kind !== 'counted'
                      ? room
                      : {
                          ...room,
                          state: {
                            ...room.state,
                            reward:
                              room.state.reward === null
                                ? null
                                : {
                                    ...room.state.reward,
                                    traitOffersByAcquisitionRole: { source: null },
                                  },
                          },
                        },
                  ),
                },
              },
        ),
      },
    };
    const assembly = simulateProjectAssembly(catalog, project);
    const siblingRoom = project.route.biomes
      .find((biome) => biome.biomeKey === 'F')!
      .topology!.occurrences.find((room) => room.occurrenceId === sibling)!;
    const siblingAction = siblingRoom.roomActions.order[0];
    if (siblingAction === undefined) throw new Error('F sibling lacks its reward action');

    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createOccurrenceAddress(goldenFBiome, selected),
    });
    expect(authoringReadinessAt(assembly, createIncomingRewardAddress(goldenFBiome, sibling))).toBe(
      'editable',
    );
    expect(
      authoringReadinessAt(
        assembly,
        createRoomActionAddress(goldenFBiome, sibling, roomActionKey(siblingAction)),
      ),
    ).toBe('locked');
  });

  it('classifies an omitted due Shrine delivery placement as incomplete', () => {
    let project = loadSurfaceNOHermesShrineDeliveryCheckpoint();
    const deliveryHost = oOccurrenceIds.devotion;
    const source = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    const entryKey = hermesShrineDeliveryEntryKey(source, 'initial:secondLeft');
    project = {
      ...project,
      route: {
        ...project.route,
        biomes: project.route.biomes.map((biome) =>
          biome.topology === null
            ? biome
            : {
                ...biome,
                topology: {
                  ...biome.topology,
                  occurrences: biome.topology.occurrences.map((room) =>
                    room.occurrenceId !== deliveryHost
                      ? room
                      : {
                          ...room,
                          acquisitionSites: {
                            ...room.acquisitionSites,
                            hermesShrineDelivery: { pickupEntries: {} },
                          },
                          roomActions: {
                            ...room.roomActions,
                            order: room.roomActions.order.filter(
                              (action) =>
                                action.kind !== 'interactAcquisitionEntry' ||
                                action.entryKey !== entryKey,
                            ),
                          },
                        },
                  ),
                },
              },
        ),
      },
    };
    const assembly = simulateProjectAssembly(catalog, project);
    const finding = assembly.evaluation.findings.find(
      (finding) => finding.code === 'hermesShrineDeliveryPlacementRequired',
    );
    if (finding?.origin.kind !== 'acquisitionEntry') {
      throw new Error('fixture lacks its due Shrine delivery entry');
    }
    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createOccurrenceAddress(oBiome, oOccurrenceIds.devotion),
    });
    expect(authoringReadinessAt(assembly, finding.origin)).toBe('editable');

    const encounterPhaseKey = finding.evidence.encounterPhaseKey;
    if (typeof encounterPhaseKey !== 'string') {
      throw new Error('due Shrine delivery lacks its encounter phase');
    }
    const placed = applyProjectCommand(project, catalog, {
      kind: 'PlaceHermesShrineDelivery',
      entry: finding.origin,
    });
    const reference = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey: finding.origin.site.pointKey,
      entryKey: finding.origin.entryKey,
      encounterPhaseKey,
    };
    const action = createRoomActionAddress(
      oBiome,
      oOccurrenceIds.devotion,
      roomActionKey(reference),
    );
    expect(() =>
      applyProjectCommand(placed, catalog, { kind: 'MoveRoomAction', action, toIndex: 0 }),
    ).not.toThrow();
  });

  it('classifies an active Rejected curse without its blocked boon as incomplete', () => {
    const base = loadUnderworldIxionChaosCheckpoint();
    const evaluation = simulateProjectAssembly(catalog, base).evaluation;
    const selected = evaluation.route.biomes
      .flatMap((biome) => ('rewards' in biome ? biome.rewards.selectedTraitOffers : []))
      .find((selected) => selected.offer.kind === 'chaos');
    if (selected?.offer.kind !== 'chaos')
      throw new Error('Chaos fixture lacks its selected screen');
    const curse = catalog.chaos.curses.byKey.ChaosRestrictBoonCurse!;
    const option = { curseKey: curse.key, requirementCount: curse.duration.minimum };
    const project = applyProjectCommand(base, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: selected.address,
      value: { ...selected.offer, curseOptions: [option, option, option], selectedCurseValues: {} },
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const finding = assembly.evaluation.findings.find(
      (finding) => finding.code === 'chaosRejectedBlockMissing',
    );
    expect(finding).toBeDefined();
    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createOccurrenceAddress(goldenGBiome, goldenGOccurrenceId(6, 1)),
    });
  });
  it('locks only owners after a missing opening reward', () => {
    const project = applyProjectCommand(createFProject(), catalog, {
      kind: 'CreateStart',
      biome: fBiome,
      occurrenceId: fStartId,
      gameName: 'F_Opening01',
    });
    const reward = createStartingRewardAddress('Underworld');
    const assembly = simulateProjectAssembly(catalog, project);

    expect(assembly.evaluation.authoringHorizon).toEqual({
      kind: 'incomplete',
      blockedAfter: reward,
    });
    expect(authoringReadinessAt(assembly, createRouteAddress('Underworld'))).toBe('editable');
    expect(authoringReadinessAt(assembly, createOccurrenceAddress(fBiome, fStartId))).toBe(
      'locked',
    );
    expect(authoringReadinessAt(assembly, reward)).toBe('editable');
    expect(authoringReadinessAt(assembly, fDecision())).toBe('locked');

    const repaired = createFStart();
    const repairedAssembly = simulateProjectAssembly(catalog, repaired);
    expect(repairedAssembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: fDecision(),
    });
    expect(authoringReadinessAt(repairedAssembly, fDecision())).toBe('editable');
  });

  it('keeps an incomplete outgoing batch editable while locking later occurrences', () => {
    const project = createUnresolvedFOpeningBatch(createFStart());
    const assembly = simulateProjectAssembly(catalog, project);
    const opening = createOccurrenceAddress(fBiome, fStartId);

    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: fDecision(),
    });
    expect(authoringReadinessAt(assembly, opening)).toBe('editable');
    expect(authoringReadinessAt(assembly, fDecision())).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createOccurrenceAddress(fBiome, createOccurrenceId('not-yet-created')),
      ),
    ).toBe('locked');
  });

  it('keeps a generated door reward editable without opening the target occurrence', () => {
    let project = createFOpeningBatch(createFStart());
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, fDecision().source, 'exit1'),
      occurrenceId: createOccurrenceId('pending-f-target'),
      gameName: 'F_Combat02',
    });
    const target = createTargetAddress(fBiome, fDecision().source, 'exit1');
    const occurrence = createOccurrenceAddress(fBiome, createOccurrenceId('pending-f-target'));
    const reward = createIncomingRewardAddress(fBiome, occurrence.occurrenceId);
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: fDecision(),
    });
    expect(authoringReadinessAt(assembly, target)).toBe('editable');
    expect(authoringReadinessAt(assembly, reward)).toBe('editable');
    expect(authoringReadinessAt(assembly, occurrence)).toBe('locked');
  });

  describe('Fields cages drawn at their door', () => {
    const source = createOccurrenceId('golden-h-combat02');
    const decision = createExitDecisionAddress(goldenHBiome, {
      kind: 'occurrence',
      occurrenceId: source,
    });
    const cage = (occurrenceId: string, slotKey: string) =>
      createLocalRewardAddress(goldenHBiome, createOccurrenceId(occurrenceId), 'cages', slotKey);
    const cageRow = (occurrenceId: string, slotKey: string) =>
      createRoomActionAddress(
        goldenHBiome,
        createOccurrenceId(occurrenceId),
        roomActionKey({ kind: 'interactLocalReward', groupKey: 'cages', slotKey }),
      );
    const expectDoorOwnsCagesOnly = (
      assembly: ReturnType<typeof simulateProjectAssembly>,
      occurrenceId: string,
    ) => {
      expect(authoringReadinessAt(assembly, cage(occurrenceId, 'cage1'))).toBe('editable');
      expect(authoringReadinessAt(assembly, cage(occurrenceId, 'cage2'))).toBe('editable');
      expect(
        authoringReadinessAt(
          assembly,
          createOccurrenceAddress(goldenHBiome, createOccurrenceId(occurrenceId)),
        ),
      ).toBe('locked');
      expect(authoringReadinessAt(assembly, cageRow(occurrenceId, 'cage1'))).toBe('locked');
      // Optional rewards spawn on entry, not with the doors.
      expect(
        authoringReadinessAt(
          assembly,
          createLocalRewardAddress(
            goldenHBiome,
            createOccurrenceId(occurrenceId),
            'optionalRewards',
            'optional1',
          ),
        ),
      ).toBe('locked');
    };

    it('keeps the selected and sibling doors cages editable at an unresolved exit', () => {
      const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
        kind: 'SetExitSelection',
        selection: createExitSelectionAddress(goldenHBiome, {
          kind: 'occurrence',
          occurrenceId: source,
        }),
        value: { kind: 'unresolved' },
      });
      const assembly = simulateProjectAssembly(catalog, project);

      expect(assembly.evaluation.authoringHorizon).toEqual({
        kind: 'incomplete',
        blockedAfter: decision,
      });
      expectDoorOwnsCagesOnly(assembly, 'golden-h-combat09');
      expectDoorOwnsCagesOnly(assembly, 'golden-h-combat03');
    });

    it('keeps a partial batch door cages editable without opening its room', () => {
      let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
        kind: 'RemoveExitDecision',
        decision,
      });
      project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceFieldsCageOutcome',
        decision,
        cageOutcome: 'min',
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'CreateTarget',
        target: createTargetAddress(goldenHBiome, decision.source, 'exit1'),
        occurrenceId: createOccurrenceId('partial-h-door'),
        gameName: 'H_Combat09',
      });
      const assembly = simulateProjectAssembly(catalog, project);

      expect(assembly.evaluation.authoringHorizon).toEqual({
        kind: 'incomplete',
        blockedAfter: decision,
      });
      expectDoorOwnsCagesOnly(assembly, 'partial-h-door');
    });

    it('stops the horizon at the exit decision while a door cage is blank', () => {
      let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
        kind: 'RemoveExitDecision',
        decision,
      });
      project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceFieldsCageOutcome',
        decision,
        cageOutcome: 'min',
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'CreateTarget',
        target: createTargetAddress(goldenHBiome, decision.source, 'exit1'),
        occurrenceId: createOccurrenceId('blank-cage-door'),
        gameName: 'H_Combat09',
      });
      const blank = cage('blank-cage-door', 'cage1');
      const assembly = simulateProjectAssembly(catalog, project);

      expect(assembly.evaluation.authoringHorizon).toEqual({
        kind: 'incomplete',
        blockedAfter: decision,
      });
      expect(
        assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'H')?.requiredInput,
      ).toEqual(blank);
      expect(authoringReadinessAt(assembly, blank)).toBe('editable');
      expect(authoringReadinessAt(assembly, decision)).toBe('editable');
      expect(authoringReadinessAt(assembly, createOccurrenceAddress(goldenHBiome, source))).toBe(
        'editable',
      );
      expect(authoringReadinessAt(assembly, cage('golden-h-combat02', 'cage1'))).toBe('editable');
      expect(authoringReadinessAt(assembly, cageRow('golden-h-combat02', 'cage1'))).toBe(
        'editable',
      );
      expect(
        authoringReadinessAt(
          assembly,
          createOccurrenceAddress(goldenHBiome, createOccurrenceId('blank-cage-door')),
        ),
      ).toBe('locked');
      expect(authoringReadinessAt(assembly, cageRow('blank-cage-door', 'cage1'))).toBe('locked');
    });

    it('keeps the end room doors cages inside an ended plan', () => {
      const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
        kind: 'ReplacePlanEnd',
        route: createRouteAddress('Underworld'),
        planEnd: { biomeKey: 'H', occurrenceId: source },
      });
      const assembly = simulateProjectAssembly(catalog, project);

      expect(assembly.evaluation.authoringHorizon).toMatchObject({ kind: 'ended' });
      expectDoorOwnsCagesOnly(assembly, 'golden-h-combat09');
      expectDoorOwnsCagesOnly(assembly, 'golden-h-combat03');
      // Rooms behind the end room's doors fall back to their own locked occurrence.
      for (const occurrenceId of ['golden-h-combat05', 'golden-h-combat04']) {
        expect(authoringReadinessAt(assembly, cage(occurrenceId, 'cage1'))).toBe('locked');
      }
    });
  });

  it('does not turn an invalid opening reward into an incomplete horizon', () => {
    const removedDecision = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: goldenFOccurrenceId(9, 1),
    });
    const incomplete = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision: removedDecision,
    });
    const project = applyProjectCommand(incomplete, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
      value: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          chosenSource: 'ApolloUpgrade',
          spurnedSource: 'ZeusUpgrade',
        },
      },
    });
    const assembly = simulateProjectAssembly(catalog, project);

    expect(assembly.evaluation.status).toBe('invalid');
    expect(assembly.evaluation.authoringHorizon).toEqual({ kind: 'open' });
    expect(authoringReadinessAt(assembly, removedDecision)).toBe('editable');
  });

  it('keeps a Hub board atomic while locking its visit suffix', () => {
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'CloseHubSlot',
      slot: createHubSlotAddress(nBiome, 'hub', 'combat03'),
    });
    const assembly = simulateProjectAssembly(catalog, project);

    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createHubDecisionAddress(nBiome, 'hub'),
    });
    expect(authoringReadinessAt(assembly, createHubSlotAddress(nBiome, 'hub', 'combat12'))).toBe(
      'editable',
    );
    expect(authoringReadinessAt(assembly, createHubVisitAddress(nBiome, 'hub', 1))).toBe('locked');
  });

  it('keeps the Hub structural frontier editable while locking each later stage', () => {
    const hub = createHubDecisionAddress(nBiome, 'hub');
    const entry = createExitDecisionAddress(nBiome, {
      kind: 'occurrence',
      occurrenceId: nOccurrenceIds.preHub,
    });
    const uncreated = simulateProjectAssembly(catalog, loadSurfaceNEntryFrontierResolvedProject());
    expect(uncreated.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: entry,
    });
    expect(authoringReadinessAt(uncreated, entry)).toBe('editable');
    expect(
      authoringReadinessAt(uncreated, createTargetAddress(nBiome, entry.source, 'exit1')),
    ).toBe('editable');
    // The Hub is chosen at the takeover door before it exists.
    expect(uncreated.evaluation.issue).toMatchObject({
      owner: createTargetAddress(nBiome, entry.source, 'exit1'),
      reasons: [{ code: 'targetMissing', evidence: { exitKey: 'exit1' } }],
    });
    expect(authoringReadinessAt(uncreated, hub)).toBe('locked');
    expect(authoringReadinessAt(uncreated, createHubOpenSetAddress(nBiome, 'hub'))).toBe('locked');

    const incompleteVisits = simulateProjectAssembly(
      catalog,
      applyProjectCommand(loadSurfaceNProject(), catalog, {
        kind: 'ReplaceHubActionOrder',
        hub,
        actions: hubVisitActions(nVisitSlotKeys.slice(0, 5)),
      }),
    );
    expect(incompleteVisits.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createHubDecisionAddress(nBiome, 'hub'),
    });
    expect(authoringReadinessAt(incompleteVisits, hub)).toBe('editable');
    expect(
      authoringReadinessAt(
        incompleteVisits,
        createExitDecisionAddress(nBiome, { kind: 'hubDecision', decisionKey: 'hub' }),
      ),
    ).toBe('locked');

    const preboss = createOccurrenceAddress(nBiome, nOccurrenceIds.preboss);
    expect(authoringReadinessAt(incompleteVisits, preboss)).toBe('locked');
    expect(
      authoringReadinessAt(simulateProjectAssembly(catalog, loadSurfaceNProject()), preboss),
    ).toBe('editable');
  });

  it('keeps settled Hub visits editable while the next visit is the frontier', () => {
    const hub = createHubDecisionAddress(nBiome, 'hub');
    const visited = (slots: readonly string[]) => {
      const reset = applyProjectCommand(
        withArcana(loadSurfaceNProject(), ['DoorReroll']),
        catalog,
        { kind: 'ResetHubVisits', hub },
      );
      const ordered = applyProjectCommand(reset, catalog, {
        kind: 'ReplaceHubActionOrder',
        hub,
        actions: hubVisitActions(slots),
      });
      // A press in the stay after the last settled visit, given a reward it can draw.
      const inserted = applyProjectCommand(ordered, catalog, {
        kind: 'InsertHubReroll',
        hub,
        hubSlotKey: 'combat09',
        reward: { rewardType: 'MaxHealthDrop' },
        index: slots.length + 1,
      });
      const reroll = createHubRerollAddress(nBiome, 'hub', 'r1');
      return applyProjectCommand(inserted, catalog, {
        kind: 'ReplaceHubRerollReward',
        reroll,
        reward: firstSupportedReroll(inserted, reroll, 'HubRewards'),
      });
    };
    const rerollOf = (project: ReturnType<typeof visited>) => {
      const decision = project.route.biomes
        .find((biome) => biome.biomeKey === 'N')!
        .topology!.decisions.find((candidate) => candidate.kind === 'hub');
      const press =
        decision?.kind === 'hub'
          ? decision.actions.find((action) => action.kind === 'reroll')
          : undefined;
      if (press?.kind !== 'reroll') throw new Error('Surface N lost its stay press');
      return createHubRerollAddress(nBiome, 'hub', press.rerollId);
    };
    const room = (slot: string) => createOccurrenceAddress(nBiome, nOccurrenceId(slot));
    const side = (localSlot: string) =>
      createOccurrenceAddress(nBiome, nLocalOccurrenceId('combat05', localSlot));

    for (const slots of [nVisitSlotKeys.slice(0, 1), nVisitSlotKeys.slice(0, 2)]) {
      const project = visited(slots);
      const assembly = simulateProjectAssembly(catalog, project);
      const next = slots.length + 1;
      expect(assembly.evaluation.authoringHorizon).toMatchObject({
        kind: 'incomplete',
        blockedAfter: hub,
      });
      expect(
        assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'N')?.requiredInput,
      ).toEqual(createHubVisitAddress(nBiome, 'hub', next));
      const sideRoom = project.route.biomes
        .find((biome) => biome.biomeKey === 'N')!
        .topology!.occurrences.find(
          (candidate) => candidate.occurrenceId === side('sideDoor2').occurrenceId,
        )!;
      const sideAction = sideRoom.roomActions.order[0];
      if (sideAction === undefined) throw new Error('combat05 side room lacks its action');

      for (const owner of [
        hub,
        createHubVisitAddress(nBiome, 'hub', next),
        createHubFountainAddress(nBiome, 'hub'),
        rerollOf(project),
        ...slots.flatMap((slot, index) => [
          createHubVisitAddress(nBiome, 'hub', index + 1),
          room(slot),
        ]),
        createLocalVisitOrderAddress(nBiome, nOccurrenceId('combat05'), 'sideRooms'),
        side('sideDoor1'),
        side('sideDoor2'),
        createRoomActionAddress(nBiome, side('sideDoor2').occurrenceId, roomActionKey(sideAction)),
      ]) {
        expect(authoringReadinessAt(assembly, owner), JSON.stringify(owner)).toBe('editable');
      }
      for (const owner of [
        createHubVisitAddress(nBiome, 'hub', next + 1),
        // A board room no settled visit entered waits on a later visit.
        room('combat02' === slots.at(-1) ? 'combat11' : 'combat02'),
        createExitDecisionAddress(nBiome, { kind: 'hubDecision', decisionKey: 'hub' }),
        createOccurrenceAddress(nBiome, nOccurrenceIds.preboss),
      ]) {
        expect(authoringReadinessAt(assembly, owner), JSON.stringify(owner)).toBe('locked');
      }
    }
  });

  it('keeps every settled visit editable while the unused fountain is the Hub frontier', () => {
    const hub = createHubDecisionAddress(nBiome, 'hub');
    const fountain = createHubFountainAddress(nBiome, 'hub');
    const room = (slot: string) => createOccurrenceAddress(nBiome, nOccurrenceId(slot));
    const ordered = (slots: readonly string[], fountainAfterVisits: number | null) =>
      simulateProjectAssembly(
        catalog,
        applyProjectCommand(loadSurfaceNProject(), catalog, {
          kind: 'ReplaceHubActionOrder',
          hub,
          actions: hubVisitActions(slots, fountainAfterVisits),
        }),
      );

    const unused = ordered(nVisitSlotKeys, null);
    expect(
      unused.evaluation.route.biomes.find((biome) => biome.biomeKey === 'N')?.requiredInput,
    ).toEqual(fountain);
    for (const owner of [
      hub,
      fountain,
      ...nVisitSlotKeys.flatMap((slot, index) => [
        createHubVisitAddress(nBiome, 'hub', index + 1),
        room(slot),
      ]),
      createLocalVisitOrderAddress(nBiome, nOccurrenceId('combat05'), 'sideRooms'),
      createOccurrenceAddress(nBiome, nLocalOccurrenceId('combat05', 'sideDoor1')),
    ]) {
      expect(authoringReadinessAt(unused, owner), JSON.stringify(owner)).toBe('editable');
    }
    for (const owner of [
      createHubVisitAddress(nBiome, 'hub', nVisitSlotKeys.length + 1),
      room('combat12'),
      createExitDecisionAddress(nBiome, { kind: 'hubDecision', decisionKey: 'hub' }),
      createOccurrenceAddress(nBiome, nOccurrenceIds.preboss),
    ]) {
      expect(authoringReadinessAt(unused, owner), JSON.stringify(owner)).toBe('locked');
    }

    // A fountain used mid-order leaves the next visit as the frontier.
    const midOrder = ordered(nVisitSlotKeys.slice(0, 3), 2);
    expect(
      midOrder.evaluation.route.biomes.find((biome) => biome.biomeKey === 'N')?.requiredInput,
    ).toEqual(createHubVisitAddress(nBiome, 'hub', 4));
    expect(authoringReadinessAt(midOrder, fountain)).toBe('editable');
    expect(authoringReadinessAt(midOrder, room(nVisitSlotKeys[2]))).toBe('editable');
    expect(authoringReadinessAt(midOrder, createHubVisitAddress(nBiome, 'hub', 5))).toBe('locked');
    expect(authoringReadinessAt(midOrder, room(nVisitSlotKeys[3]))).toBe('locked');
  });

  it('keeps a blocking main Hub room repairable while locking side generation', () => {
    const original = loadSurfaceNProject();
    const occurrenceId = nOccurrenceId('combat05');
    const project = {
      ...original,
      route: {
        ...original.route,
        biomes: original.route.biomes.map((biome) =>
          biome.biomeKey !== 'N' || biome.topology === null
            ? biome
            : {
                ...biome,
                topology: {
                  ...biome.topology,
                  occurrences: biome.topology.occurrences.map((room) =>
                    room.occurrenceId !== occurrenceId || room.state.kind !== 'ephyraCombat'
                      ? room
                      : { ...room, state: { ...room.state, reward: null } },
                  ),
                },
              },
        ),
      },
    };
    const assembly = simulateProjectAssembly(catalog, project);
    const reward = createIncomingRewardAddress(nBiome, occurrenceId);
    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: createHubDecisionAddress(nBiome, 'hub'),
    });
    expect(authoringReadinessAt(assembly, createOccurrenceAddress(nBiome, occurrenceId))).toBe(
      'locked',
    );
    expect(authoringReadinessAt(assembly, reward)).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createLocalVisitOrderAddress(nBiome, occurrenceId, 'sideRooms'),
      ),
    ).toBe('locked');
    expect(
      authoringReadinessAt(
        assembly,
        createLocalVisitSlotAddress(nBiome, occurrenceId, 'sideRooms', 'sideDoor1'),
      ),
    ).toBe('locked');
  });

  it('keeps the completed Hub prefix editable when selected Preboss generation needs repair', () => {
    const original = loadSurfaceNProject();
    const prebossShop = original.route.biomes
      .find((biome) => biome.biomeKey === 'N')
      ?.topology?.occurrences.find((room) => room.occurrenceId === nOccurrenceIds.preboss);
    const offerKey =
      prebossShop?.state.kind === 'shop' && prebossShop.state.shop !== undefined
        ? Object.keys(prebossShop.state.shop.offers)[0]
        : undefined;
    if (offerKey === undefined) throw new Error('N Preboss lost its Shop inventory');
    const project = applyProjectCommand(original, catalog, {
      kind: 'ClearShopOffer',
      offer: createShopOfferAddress(nBiome, nOccurrenceIds.preboss, offerKey),
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const preboss = createOccurrenceAddress(nBiome, nOccurrenceIds.preboss);
    const boss = createOccurrenceAddress(
      nBiome,
      createOccurrenceId(`${nOccurrenceIds.preboss}:boss`),
    );
    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: preboss,
    });
    expect(
      authoringReadinessAt(assembly, createOccurrenceAddress(nBiome, nOccurrenceIds.opening)),
    ).toBe('editable');
    expect(authoringReadinessAt(assembly, createHubVisitAddress(nBiome, 'hub', 6))).toBe(
      'editable',
    );
    expect(
      authoringReadinessAt(
        assembly,
        createExitDecisionAddress(nBiome, { kind: 'hubDecision', decisionKey: 'hub' }),
      ),
    ).toBe('editable');
    expect(authoringReadinessAt(assembly, preboss)).toBe('editable');
    expect(authoringReadinessAt(assembly, boss)).toBe('locked');
  });

  it('keeps Preboss Shop purchases editable before an incomplete fixed Boss outcome', () => {
    let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Surface'),
      arcanaKeys: ['CastCount'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceJudgmentArcana',
      judgment: createJudgmentArcanaAddress(
        createOccurrenceAddress(nBiome, createOccurrenceId(`${nOccurrenceIds.preboss}:boss`)),
        'Encounter',
      ),
      arcanaKeys: ['ChanneledCast', 'HealthRegen', 'LowManaDamageBonus', 'CastBuff', 'BonusHealth'],
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const oBoss = createOccurrenceAddress(
      oBiome,
      createOccurrenceId(`${oOccurrenceIds.preboss}:boss`),
    );
    const judgment = createJudgmentArcanaAddress(oBoss, 'Encounter');

    expect(assembly.evaluation.authoringHorizon).toMatchObject({
      kind: 'incomplete',
      blockedAfter: oBoss,
    });
    expect(
      authoringReadinessAt(
        assembly,
        createShopOfferAddress(oBiome, oOccurrenceIds.preboss, 'Boon'),
      ),
    ).toBe('editable');
    expect(authoringReadinessAt(assembly, judgment)).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createOccurrenceAddress(oBiome, createOccurrenceId(`${oOccurrenceIds.preboss}:postboss`)),
      ),
    ).toBe('locked');
  });

  it('opens a timed outcome where its cycle lands and waits on a cycle not landed yet', () => {
    // Steady Growth picked in P lands its first cycle at P's Boss, which it blocks untargeted.
    const growthReward = createIncomingRewardAddress(pBiome, pOccurrenceId('P_Combat07', 4, 1));
    let project = settleTestEdit(loadSurfaceNOPQProject(), {
      kind: 'ReplaceIncomingReward',
      reward: growthReward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'DemeterUpgrade' } },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(pBiome, pOccurrenceId('P_Combat11', 4, 2)),
      value: { rewardType: 'HermesUpgrade' },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(growthReward, 'source'),
      value: {
        kind: 'traits',
        giverKey: 'Demeter',
        options: [
          { traitKey: 'BoonGrowthBoon', rarity: 'Epic' },
          { traitKey: 'DemeterManaBoon', rarity: 'Rare' },
          { traitKey: 'PlantHealthBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    project = authorTestTraitsAndRequiredItems(
      settleTestEdit(project, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(pBiome, pOccurrenceId('P_MiniBoss01', 5, 1)),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
      }),
    );
    const assembly = simulateProjectAssembly(catalog, project);
    const source = createTraitOfferAddress(growthReward, 'source');
    expect(assembly.evaluation.authoringHorizon).toEqual({
      kind: 'incomplete',
      blockedAfter: createOccurrenceAddress(
        pBiome,
        createOccurrenceId('surface-p-preboss-shop:boss'),
      ),
    });
    const room = (occurrenceId: string) =>
      createOccurrenceAddress(pBiome, createOccurrenceId(occurrenceId));
    expect(
      authoringReadinessAt(
        assembly,
        createSteadyGrowthOutcomeAddress(room('surface-p-preboss-shop:boss'), source),
      ),
    ).toBe('editable');
    expect(
      authoringReadinessAt(
        assembly,
        createSteadyGrowthOutcomeAddress(room('surface-p-preboss-shop:postboss'), source),
      ),
    ).toBe('locked');
  });

  it('follows each timed cycle to its landing room across biomes', () => {
    // N's Steady Growth lands its fourth interval at P 3-1 and its fifth at P 8-1; the
    // route-start Embryo lands its second in O and its third at P 4-1, past the cleared one.
    const growth = createTraitOfferAddress(
      createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-combat23')),
      'source',
    );
    const embryo = createRouteStartKeepsakeSelectionAddress('Surface');
    const at = (biomeKey: string, occurrenceId: string) =>
      createOccurrenceAddress(
        createBiomeAddress('Surface', biomeKey),
        createOccurrenceId(occurrenceId),
      );
    const project = settleTestEdit(loadSurfaceScheduledLifecycleCheckpoint(), {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome: createSteadyGrowthOutcomeAddress(at('P', 'surface-p-3-1-p_combat04'), growth),
      targetTraitKey: null,
    });
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.authoringHorizon).toEqual({
      kind: 'incomplete',
      blockedAfter: createOccurrenceAddress(pBiome, createOccurrenceId('surface-p-3-1-p_combat04')),
    });
    const readiness = (outcome: SemanticAddress) => authoringReadinessAt(assembly, outcome);
    const growthAt = (biomeKey: string, occurrenceId: string) =>
      createSteadyGrowthOutcomeAddress(at(biomeKey, occurrenceId), growth);
    const embryoAt = (biomeKey: string, occurrenceId: string) =>
      createTranscendentEmbryoOutcomeAddress(at(biomeKey, occurrenceId), embryo);
    expect(readiness(growthAt('O', 'surface-o-combat01'))).toBe('editable');
    expect(readiness(growthAt('P', 'surface-p-3-1-p_combat04'))).toBe('editable');
    expect(readiness(growthAt('P', 'surface-p-8-1-p_combat12'))).toBe('locked');
    expect(readiness(embryoAt('O', 'surface-o-devotion'))).toBe('editable');
    expect(readiness(embryoAt('P', 'surface-p-4-1-p_combat07'))).toBe('locked');
  });
});
