import { ordinaryPositionFor } from '../../../support/route-position';
import { doorsReadyAfterRank } from '../../../../src/authored-project/room-actions/order-assessment';
import {
  applyProjectCommand,
  acquisitionSiteStorageKey,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createAcquisitionRoleAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createFieldsSpatialAddress,
  createIncomingRewardAddress,
  createEncounterPhaseAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRoomRunStateCheckpointAddress,
  createRouteAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTargetAddress,
  createTraitOfferAddress,
  clockedTraitGeneratedPickupEntryKey,
  echoLastRewardPickupEntryKey,
  hermesShrineDeliveryEntryKey,
  encodeProjectDocument,
  roomActionKey,
  createRoomActionAddress,
  parseArtificerReplacementEntryKey,
  roomActionDomainForOccurrence,
  scheduleRequiredRoomActions,
  semanticAddressKey,
  type ExitDecision,
  type RoomActionReference,
  type OccurrenceId,
  type ProjectDocument,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import type { Catalog, RoomDeclaration } from '@run-planner/engine/catalog-schema';
import {
  assembleRoomActionRoster,
  createPreparedProjectCandidateSession,
  composeBiomeHistory,
  createArcanaFearState,
  evaluateBiomeRewards,
  simulateProjectAssembly,
  simulateProject,
  evaluateBiomeCompleteness,
  fieldsBatchFacts,
  fieldsBatchOwnsCageOutcome,
  materializeBiome,
  type CandidateEvaluationEvent,
} from '@run-planner/engine/simulation';
import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';

import {
  authorRetainedTestArtificerReplacement,
  authorTestArtificerReplacement,
  authorTestTraitsAndRequiredItems,
  replaceTestPlacedItem,
  replaceTestRoomActionOrder,
  scheduleTestRequiredRoomActions,
} from '@run-planner/test-fixtures/shared';
import { createGoldenFGHProject, goldenHStartId } from '@run-planner/test-fixtures/underworld';
import { initializeTestRewardBranchForRoute } from '../../../support/arcana-fear';

const biome = createBiomeAddress('Underworld', 'H');

beforeAll(() => {
  createGoldenFGHProject();
});

function plan(project: ProjectDocument) {
  const result = project.route.biomes.find((candidate) => candidate.biomeKey === 'H');
  if (result === undefined) throw new Error('fixture has no H plan');
  return result;
}

function traitContext(project: ProjectDocument) {
  const route = project.route;
  if (route === undefined) throw new Error('fixture has no Underworld route');
  return route.loadout;
}

function hLayout() {
  const layout = catalog.biomeLayouts.byKey.H;
  if (layout === undefined) throw new Error('catalog has no H layout');
  return layout;
}

function batchAt(project: ProjectDocument, sourceOccurrenceId: OccurrenceId) {
  const topology = plan(project).topology;
  if (topology === null) throw new Error(`H batch from ${sourceOccurrenceId} is missing`);
  const decision = topology.decisions.find(
    (
      candidate,
    ): candidate is ExitDecision & {
      readonly normal: Extract<ExitDecision['normal'], { readonly kind: 'batch' }>;
    } =>
      candidate.kind === 'exit' &&
      candidate.normal.kind === 'batch' &&
      candidate.source.kind === 'occurrence' &&
      candidate.source.occurrenceId === sourceOccurrenceId,
  );
  if (decision === undefined) {
    throw new Error(`H batch from ${sourceOccurrenceId} is missing`);
  }
  return { decision, topology };
}

function occurrenceLookup(occurrences: readonly RoomOccurrence[]) {
  return (occurrenceId: OccurrenceId) =>
    occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId);
}

function catalogWithNonFieldsBoundedRoom(gameName: string): Catalog {
  const room = catalog.rooms.byKey[gameName];
  if (room === undefined) throw new Error(`catalog has no ${gameName}`);
  const replacement: RoomDeclaration = {
    ...room,
    mode: { kind: 'authored', templateKey: 'StandardCombat' },
  };
  return {
    ...catalog,
    rooms: {
      ...catalog.rooms,
      byKey: { ...catalog.rooms.byKey, [gameName]: replacement },
      values: catalog.rooms.values.map((candidate) =>
        candidate.gameName === gameName ? replacement : candidate,
      ),
    },
  };
}

function catalogWithNarrowFieldsOptionalSupport(
  gameName: string,
  eligibleRewardType: string,
): Catalog {
  const room = catalog.rooms.byKey[gameName];
  const descriptor = room?.fieldsOptionalRewards;
  if (room === undefined || descriptor === undefined) {
    throw new Error(`catalog has no Fields optional declaration for ${gameName}`);
  }
  const replacement: RoomDeclaration = Object.freeze({
    ...room,
    fieldsOptionalRewards: Object.freeze({
      ...descriptor,
      reward: Object.freeze({
        ...descriptor.reward,
        eligibleRewardTypes: Object.freeze([eligibleRewardType]),
        ineligibleRewardTypes: Object.freeze(
          descriptor.reward.allowedRewardTypes.filter(
            (rewardType) => rewardType !== eligibleRewardType,
          ),
        ),
      }),
    }),
  });
  return Object.freeze({
    ...catalog,
    rooms: Object.freeze({
      ...catalog.rooms,
      byKey: Object.freeze({ ...catalog.rooms.byKey, [gameName]: replacement }),
      values: Object.freeze(
        catalog.rooms.values.map((candidate) =>
          candidate.gameName === gameName ? replacement : candidate,
        ),
      ),
    }),
  });
}

function catalogWithSingleFieldsMaxManaEntry(): Catalog {
  const store = catalog.rewards.stores.byKey.FieldsOptionalRewards;
  if (store === undefined) throw new Error('catalog has no Fields optional reward store');
  let retainedMaxMana = false;
  const replacement = Object.freeze({
    ...store,
    entries: Object.freeze(
      store.entries.filter((entry) => {
        if (entry.rewardType !== 'MaxManaDropSmall') return true;
        if (retainedMaxMana) return false;
        retainedMaxMana = true;
        return true;
      }),
    ),
  });
  return Object.freeze({
    ...catalog,
    rewards: Object.freeze({
      ...catalog.rewards,
      stores: Object.freeze({
        values: Object.freeze(
          catalog.rewards.stores.values.map((candidate) =>
            candidate.key === replacement.key ? replacement : candidate,
          ),
        ),
        byKey: Object.freeze({
          ...catalog.rewards.stores.byKey,
          [replacement.key]: replacement,
        }),
      }),
    }),
  });
}

function appendBatch(
  project: ProjectDocument,
  parentOccurrenceId: OccurrenceId,
  targets: readonly {
    readonly occurrenceId: OccurrenceId;
    readonly gameName: string;
  }[],
  pickedExitIndex: number,
  cageOutcome: 'min' | 'max',
): ProjectDocument {
  const decision = createExitDecisionAddress(biome, {
    kind: 'occurrence',
    occurrenceId: parentOccurrenceId,
  });
  let next = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
  next = applyProjectCommand(next, catalog, {
    kind: 'ReplaceFieldsCageOutcome',
    decision,
    cageOutcome,
  });
  for (const [index, target] of targets.entries()) {
    next = applyProjectCommand(next, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(biome, decision.source, `exit${index + 1}`),
      occurrenceId: target.occurrenceId,
      gameName: target.gameName,
    });
  }
  return targets.length > 1
    ? applyProjectCommand(next, catalog, {
        kind: 'SetExitSelection',
        selection: createExitSelectionAddress(biome, decision.source),
        value: { kind: 'normal', exitKey: `exit${pickedExitIndex}` },
      })
    : next;
}

function completeProject(
  outcomes: readonly ['min' | 'max', 'min' | 'max', 'min' | 'max', 'min' | 'max'] = [
    'min',
    'max',
    'max',
    'min',
  ],
): ProjectDocument {
  const combat02 = createOccurrenceId('h-materialized-combat02');
  const combat09 = createOccurrenceId('h-materialized-combat09');
  const combat03 = createOccurrenceId('h-materialized-combat03');
  const combat04 = createOccurrenceId('h-materialized-combat04');
  const bridge = createOccurrenceId('h-materialized-bridge');
  const miniboss = createOccurrenceId('h-materialized-miniboss');
  const combat05 = createOccurrenceId('h-materialized-combat05');

  let project = createProjectDocument(catalog, {
    projectId: 'h-materialization',
    routeKey: 'Underworld',
    configuredBiomeCount: 3,
  });
  const start = project.route.biomes[2]!.topology!.startOccurrenceId;
  project = appendBatch(
    project,
    start,
    [{ occurrenceId: combat02, gameName: 'H_Combat02' }],
    1,
    outcomes[0],
  );
  project = appendBatch(
    project,
    combat02,
    [
      { occurrenceId: combat09, gameName: 'H_Combat09' },
      { occurrenceId: combat03, gameName: 'H_Combat03' },
    ],
    1,
    outcomes[1],
  );
  project = appendBatch(
    project,
    combat09,
    [
      { occurrenceId: bridge, gameName: 'H_Bridge01' },
      { occurrenceId: miniboss, gameName: 'H_MiniBoss01' },
    ],
    1,
    outcomes[2],
  );
  project = appendBatch(
    project,
    bridge,
    [
      { occurrenceId: combat05, gameName: 'H_Combat05' },
      { occurrenceId: combat04, gameName: 'H_Combat04' },
    ],
    1,
    outcomes[3],
  );
  const decision = createExitDecisionAddress(biome, {
    kind: 'occurrence',
    occurrenceId: combat05,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTakeoverBatch',
    decision,
    gameName: 'H_PreBoss01',
    targetOccurrenceIds: {
      exit1: createOccurrenceId('h-materialized-preboss-shop'),
      exit2: createOccurrenceId('h-materialized-preboss-free'),
    },
  });
  return applyProjectCommand(project, catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(biome, decision.source),
    value: { kind: 'normal', exitKey: 'exit1' },
  });
}

function materialize(project: ProjectDocument) {
  const completeness = evaluateBiomeCompleteness(catalog, biome, plan(project));
  if (completeness.completion !== 'complete') {
    throw new Error(
      `fixture is incomplete: ${completeness.findings.map((finding) => finding.code)}`,
    );
  }
  return materializeBiome(
    catalog,
    biome,
    ordinaryPositionFor(catalog, biome),
    completeness,
    traitContext(project),
  );
}

function olympianContactSeed(project: ProjectDocument, keepsakeKey: string) {
  const arcanaFear = createArcanaFearState(catalog, traitContext(project));
  const seed = initializeTestRewardBranchForRoute(undefined, arcanaFear, catalog, keepsakeKey);
  return Object.freeze({
    ...seed,
    state: Object.freeze({ ...seed.state, rewardPriorities: Object.freeze([]) }),
  });
}

function evaluateWithOlympianContactSeed(project: ProjectDocument, keepsakeKey: string) {
  const snapshot = materialize(project);
  return evaluateBiomeRewards(
    catalog,
    snapshot,
    composeBiomeHistory(catalog, snapshot, ordinaryPositionFor(catalog, snapshot)),
    ordinaryPositionFor(catalog, snapshot),
    traitContext(project),
    olympianContactSeed(project, keepsakeKey),
  );
}

function ordinaryBatches(snapshot: ReturnType<typeof materialize>) {
  return snapshot.decisions.filter(
    (
      decision,
    ): decision is Extract<(typeof snapshot.decisions)[number], { readonly kind: 'batch' }> =>
      decision.kind === 'batch' &&
      !decision.targets.some((target) => target.room.gameName === 'H_PreBoss01'),
  );
}

/**
 * golden-h-combat02's action domain with pickup entries placed as placement
 * leaves them; Underworld has no Shrine and no clocked drop, so none can be
 * placed by command.
 */
function fieldsDomainWithPlacedEntries(
  occurrenceId: OccurrenceId,
  entries: readonly Extract<RoomActionReference, { readonly kind: 'interactAcquisitionEntry' }>[],
) {
  const project = createGoldenFGHProject();
  const sites = (occurrence: RoomOccurrence) => {
    const next: Record<string, { pickupEntries: Record<string, null> }> = {};
    for (const entry of entries) {
      const existing = next[entry.siteKey]?.pickupEntries ?? {};
      next[entry.siteKey] = { pickupEntries: { ...existing, [entry.entryKey]: null } };
    }
    return { ...occurrence.acquisitionSites, ...next };
  };
  const context = roomActionDomainForOccurrence(
    {
      ...project,
      route: {
        ...project.route,
        biomes: project.route.biomes.map((plan) =>
          plan.biomeKey !== 'H' || plan.topology === null || plan.topology === undefined
            ? plan
            : {
                ...plan,
                topology: {
                  ...plan.topology,
                  occurrences: plan.topology.occurrences.map((occurrence) =>
                    occurrence.occurrenceId !== occurrenceId
                      ? occurrence
                      : {
                          ...occurrence,
                          acquisitionSites: sites(occurrence),
                          roomActions: { order: [...occurrence.roomActions.order, ...entries] },
                        },
                  ),
                },
              },
        ),
      },
    } as ProjectDocument,
    catalog,
    biome,
    occurrenceId,
  );
  if (context === undefined) throw new Error('Fields action domain missing');
  return context;
}

function replaceFieldsActions(
  project: ProjectDocument,
  occurrenceId: OccurrenceId,
  transform: (order: readonly RoomActionReference[]) => readonly RoomActionReference[],
): ProjectDocument {
  const occurrence = plan(project).topology?.occurrences.find(
    (candidate) => candidate.occurrenceId === occurrenceId,
  );
  if (occurrence?.state.kind !== 'fieldsCombat')
    throw new Error(`missing Fields state ${occurrenceId}`);
  return replaceTestRoomActionOrder(
    project,
    catalog,
    biome,
    occurrenceId,
    transform(occurrence.roomActions.order),
  );
}

function selectGeneratedChaos(
  project: ProjectDocument,
  sourceOccurrenceId: OccurrenceId,
  abandonedOccurrenceId: OccurrenceId,
  abandonedGameName: 'H_Combat01' | 'H_Combat07',
  cageOutcome: 'min' | 'max',
) {
  const chaosOccurrenceId = plan(project)
    .topology?.occurrences.find((occurrence) => occurrence.occurrenceId === sourceOccurrenceId)
    ?.additionalExits.find((exit) => exit.kind === 'chaos')?.occurrenceId;
  if (chaosOccurrenceId === undefined) {
    throw new Error(`Ixion did not generate H Chaos at ${sourceOccurrenceId}`);
  }
  const decision = createExitDecisionAddress(biome, {
    kind: 'occurrence',
    occurrenceId: sourceOccurrenceId,
  });
  let next = applyProjectCommand(project, catalog, {
    kind: 'ReplaceFieldsCageOutcome',
    decision,
    cageOutcome,
  });
  next = applyProjectCommand(next, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(biome, decision.source, 'exit1'),
    occurrenceId: abandonedOccurrenceId,
    gameName: abandonedGameName,
  });
  for (const [slotKey, rewardType] of [
    ['cage1', 'MaxHealthDrop'],
    ['cage2', 'MaxManaDrop'],
  ] as const) {
    next = applyProjectCommand(next, catalog, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(biome, abandonedOccurrenceId, 'cages', slotKey),
      value: { rewardType },
    });
  }
  next = applyProjectCommand(next, catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(biome, decision.source),
    value: { kind: 'additional', additionalExitKey: 'chaos' },
  });
  return Object.freeze({ project: next, chaosOccurrenceId });
}

function authorThreeFieldsCages(
  project: ProjectDocument,
  occurrenceId: OccurrenceId,
): ProjectDocument {
  let next = project;
  for (const [slotKey, rewardType] of [
    ['cage1', 'MaxHealthDrop'],
    ['cage2', 'MaxManaDrop'],
    ['cage3', 'RoomMoneyDrop'],
  ] as const) {
    next = applyProjectCommand(next, catalog, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(biome, occurrenceId, 'cages', slotKey),
      value: { rewardType },
    });
  }
  return authorFieldsOptionals(next, occurrenceId);
}

function authorThreeFieldsBoonCages(
  project: ProjectDocument,
  occurrenceId: OccurrenceId,
): ProjectDocument {
  let next = project;
  for (const [slotKey, source] of [
    ['cage1', 'ApolloUpgrade'],
    ['cage2', 'HestiaUpgrade'],
    ['cage3', 'HeraUpgrade'],
  ] as const) {
    next = applyProjectCommand(next, catalog, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(biome, occurrenceId, 'cages', slotKey),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source } },
    });
  }
  return authorFieldsOptionals(next, occurrenceId);
}

function authorFieldsOptionals(
  project: ProjectDocument,
  occurrenceId: OccurrenceId,
): ProjectDocument {
  let next = project;
  for (const [slotKey, rewardType] of [
    ['optional1', 'MaxManaDropSmall'],
    ['optional2', 'MaxHealthDropSmall'],
  ] as const) {
    next = applyProjectCommand(next, catalog, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', slotKey),
      value: { rewardType },
    });
  }
  return next;
}

function authorFieldsSpatialLayout(
  project: ProjectDocument,
  occurrenceId: OccurrenceId,
): ProjectDocument {
  const occurrence = plan(project).topology?.occurrences.find(
    (candidate) => candidate.occurrenceId === occurrenceId,
  );
  if (occurrence?.state.kind !== 'fieldsCombat') return project;
  const declaration = catalog.rooms.byKey[occurrence.gameName]?.fieldsSpatial;
  if (declaration === undefined)
    throw new Error(`missing Fields spatial declaration for ${occurrence.gameName}`);
  const owner = createOccurrenceAddress(biome, occurrenceId);
  const assignments: Array<readonly [Parameters<typeof createFieldsSpatialAddress>[1], number]> =
    [];
  Object.entries(occurrence.state.cages)
    .filter(([, reward]) => reward !== null)
    .forEach(([slotKey], index) => {
      const pointId = declaration.cagePointIds[index];
      if (pointId === undefined) throw new Error(`${occurrence.gameName} has too few cage points`);
      assignments.push([{ kind: 'cage', slotKey }, pointId]);
    });
  Object.entries(occurrence.state.optionalRewards)
    .slice(0, occurrence.state.optionalRewardCount)
    .forEach(([slotKey], index) => {
      const pointId = declaration.optionalPointIds[index];
      if (pointId === undefined)
        throw new Error(`${occurrence.gameName} has too few optional points`);
      assignments.push([{ kind: 'optional', slotKey }, pointId]);
    });
  let next = project;
  for (const [target, pointId] of assignments) {
    next = applyProjectCommand(next, catalog, {
      kind: 'ReplaceFieldsSpatialPoint',
      spatial: createFieldsSpatialAddress(owner, target),
      pointId,
    });
  }
  return next;
}

describe('H Fields materialization', () => {
  it('keeps H completion room-history-driven across a selected Chaos detour', () => {
    const start = goldenHStartId;
    const abandoned = createOccurrenceId('h-condition-abandoned');
    const miniboss = createOccurrenceId('h-condition-miniboss');
    const combat = createOccurrenceId('h-condition-combat');
    const combatPeer = createOccurrenceId('h-condition-combat-peer');
    const bridge = createOccurrenceId('h-condition-bridge');
    const bridgePeer = createOccurrenceId('h-condition-bridge-peer');
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision: createExitDecisionAddress(biome, {
        kind: 'occurrence',
        occurrenceId: start,
      }),
    });
    const gPostboss = project.route.biomes
      .find((candidate) => candidate.biomeKey === 'G')
      ?.topology?.occurrences.find((occurrence) => occurrence.gameName === 'G_PostBoss01');
    if (gPostboss === undefined) throw new Error('G Postboss is required for the Ixion fixture');
    const well = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'G'),
      gPostboss.occurrenceId,
    );
    for (const [slotKey, itemKey] of [
      ['healing', 'HealDropRange'],
      ['secondLeft', 'TemporaryForcedSecretDoorTrait'],
      ['secondRight', 'TemporaryMoveSpeedTrait'],
    ] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceStygianWellOffer',
        occurrence: well,
        slotKey,
        itemKey,
      });
    }
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: well,
      generationKey: 'initial:secondLeft',
      purchased: true,
    });
    const firstChaos = selectGeneratedChaos(project, start, abandoned, 'H_Combat07', 'min');
    project = firstChaos.project;
    const chaosOccurrence = plan(project).topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === firstChaos.chaosOccurrenceId,
    );
    const chaosExitCount =
      chaosOccurrence === undefined
        ? undefined
        : catalog.rooms.byKey[chaosOccurrence.gameName]?.exits.length;
    if (chaosExitCount === undefined) throw new Error('generated H Chaos return batch is missing');
    const chaosReturnPeers = Array.from({ length: chaosExitCount - 1 }, (_, index) => ({
      occurrenceId: createOccurrenceId(`h-condition-chaos-peer-${index + 1}`),
      gameName: index === 0 ? 'H_MiniBoss02' : 'H_Combat03',
    }));
    project = appendBatch(
      project,
      firstChaos.chaosOccurrenceId,
      [{ occurrenceId: miniboss, gameName: 'H_MiniBoss01' }, ...chaosReturnPeers],
      1,
      'min',
    );
    for (const peer of chaosReturnPeers) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(biome, peer.occurrenceId),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
      });
    }
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(biome, miniboss),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'HestiaUpgrade' } },
    });
    project = appendBatch(
      project,
      miniboss,
      [
        { occurrenceId: combat, gameName: 'H_Combat02' },
        { occurrenceId: combatPeer, gameName: 'H_Combat03' },
      ],
      1,
      'max',
    );
    project = authorThreeFieldsCages(project, combat);
    project = authorThreeFieldsBoonCages(project, combatPeer);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(biome, combatPeer, 'cages', 'cage3'),
      value: { rewardType: 'StackUpgrade' },
    });
    project = appendBatch(
      project,
      combat,
      [
        { occurrenceId: bridge, gameName: 'H_Bridge01' },
        { occurrenceId: bridgePeer, gameName: 'H_Combat04' },
      ],
      1,
      'max',
    );
    project = authorThreeFieldsCages(project, bridgePeer);
    for (const occurrenceId of [
      abandoned,
      ...chaosReturnPeers.map((peer) => peer.occurrenceId),
      combat,
      combatPeer,
      bridgePeer,
    ]) {
      project = authorFieldsSpatialLayout(project, occurrenceId);
    }
    project = authorTestTraitsAndRequiredItems(project);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(createOccurrenceAddress(biome, bridge), 'roomExit'),
        echoLastRewardPickupEntryKey('Encounter', 'Story_Echo_01', 'option1'),
      ),
      value: { rewardType: 'RoomMoneyDrop' },
    });

    const beforeFourthAssembly = simulateProjectAssembly(catalog, project);

    const fourthDecision = createExitDecisionAddress(biome, {
      kind: 'occurrence',
      occurrenceId: bridge,
    });
    const beforeFourth = createPreparedProjectCandidateSession(
      catalog,
      beforeFourthAssembly,
    ).evaluate([
      {
        kind: 'roomTarget',
        target: createTargetAddress(biome, fourthDecision.source, 'exit1'),
        gameName: 'H_Combat04',
      },
      {
        kind: 'takeoverPrebossBatch',
        source: fourthDecision,
        gameName: 'H_PreBoss01',
      },
    ]);
    expect(beforeFourth[0]).toMatchObject({
      kind: 'roomTarget',
      result: { pressure: { selectedPossible: true } },
    });
    expect(beforeFourth[1]).toMatchObject({
      kind: 'takeoverPrebossBatch',
      result: { support: 'impossible', selectedPossible: false },
    });
  });

  it('requires the H takeover only after the fourth qualifying room is entered', () => {
    const source = createOccurrenceId('golden-h-combat05');
    const decision = createExitDecisionAddress(biome, {
      kind: 'occurrence',
      occurrenceId: source,
    });
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision,
    });
    project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsCageOutcome',
      decision,
      cageOutcome: 'max',
    });

    expect(
      createPreparedProjectCandidateSession(
        catalog,
        simulateProjectAssembly(catalog, project),
      ).evaluate({
        kind: 'takeoverPrebossBatch',
        source: decision,
        gameName: 'H_PreBoss01',
      }),
    ).toMatchObject({
      kind: 'takeoverPrebossBatch',
      result: {
        support: 'required',
        selectedPossible: true,
        requiredExitKeys: ['exit1', 'exit2'],
      },
    });
  });

  it('spends an Olympian provider only when an entered Fields cage creates its matching Boon', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const cage = createLocalRewardAddress(biome, occurrenceId, 'cages', 'cage1');
    let project = replaceTestPlacedItem(createGoldenFGHProject(), {
      kind: 'ReplaceLocalReward',
      reward: cage,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(cage, 'source'),
      value: {
        kind: 'traits',
        giverKey: 'Zeus',
        options: [
          { traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
          { traitKey: 'ZeusSpecialBoon', rarity: 'Common' },
          { traitKey: 'ZeusCastBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });

    const rewards = evaluateWithOlympianContactSeed(project, 'ForceZeusBoonKeepsake');
    const branch = rewards.frontier;
    const providerUses = (snapshot: (typeof rewards.runStateSnapshots)[number] | undefined) =>
      snapshot?.keepsakes.olympianSources.find((source) => source.providerKey === 'Zeus')
        ?.remainingForceUses;
    const beforeCageEntry = rewards.runStateSnapshots.find(
      (snapshot) =>
        semanticAddressKey(snapshot.owner) ===
        semanticAddressKey(
          createRoomRunStateCheckpointAddress(createOccurrenceAddress(biome, goldenHStartId), {
            kind: 'beforeRoomExit',
          }),
        ),
    );
    const cageEntry = rewards.runStateSnapshots.find(
      (snapshot) =>
        semanticAddressKey(snapshot.owner) ===
        semanticAddressKey(
          createRoomRunStateCheckpointAddress(createOccurrenceAddress(biome, occurrenceId), {
            kind: 'roomEntered',
          }),
        ),
    );
    expect(providerUses(beforeCageEntry)).toBe(1);
    expect(providerUses(cageEntry)).toBe(0);
    expect(
      branch?.state.keepsakes.olympianSources.find((source) => source.providerKey === 'Zeus')
        ?.remainingForceUses,
    ).toBe(0);
    expect(branch?.events).toContainEqual(
      expect.objectContaining({ kind: 'rewardOffered', origin: cage }),
    );

    const forfeitedProject = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    const forfeitedRewards = evaluateWithOlympianContactSeed(
      forfeitedProject,
      'ForceZeusBoonKeepsake',
    );
    const forfeitedCageEntry = forfeitedRewards.runStateSnapshots.find(
      (snapshot) =>
        semanticAddressKey(snapshot.owner) ===
        semanticAddressKey(
          createRoomRunStateCheckpointAddress(createOccurrenceAddress(biome, occurrenceId), {
            kind: 'roomEntered',
          }),
        ),
    );
    expect(providerUses(forfeitedCageEntry)).toBe(1);
  });

  it('forces only the first Boon set up across every door cage of one Fields exit', () => {
    const cage = (occurrenceId: string, slotKey: string) =>
      createLocalRewardAddress(biome, createOccurrenceId(occurrenceId), 'cages', slotKey);
    const boon = (source: string) =>
      ({ rewardType: 'Boon', payload: { kind: 'BoonSource', source } }) as const;
    const forcedCages = (
      rewards: readonly (readonly [
        string,
        string,
        ReturnType<typeof boon> | { rewardType: string },
      ])[],
    ) => {
      let project = createGoldenFGHProject();
      for (const [occurrenceId, slotKey, value] of rewards)
        project = replaceTestPlacedItem(project, {
          kind: 'ReplaceLocalReward',
          reward: cage(occurrenceId, slotKey),
          value,
        });
      const evaluated = evaluateWithOlympianContactSeed(
        authorTestTraitsAndRequiredItems(project),
        'ForceZeusBoonKeepsake',
      );
      return evaluated.findings
        .filter((finding) => finding.code === 'rewardSourceUnavailable')
        .map((finding) => semanticAddressKey(finding.origin));
    };
    const key = (occurrenceId: string, slotKey: string) =>
      semanticAddressKey(cage(occurrenceId, slotKey));

    // The door-1 cage set up first carries the force.
    expect(forcedCages([['golden-h-combat09', 'cage1', boon('ApolloUpgrade')]])).toEqual([
      key('golden-h-combat09', 'cage1'),
    ]);
    // Within one door, cages are set up in slot order.
    expect(
      forcedCages([
        ['golden-h-combat09', 'cage1', boon('ApolloUpgrade')],
        ['golden-h-combat09', 'cage2', boon('ZeusUpgrade')],
      ]),
    ).toEqual([key('golden-h-combat09', 'cage1')]);
    // A Boon-free first door leaves the force for the next door's first Boon cage.
    expect(forcedCages([['golden-h-combat03', 'cage1', boon('ApolloUpgrade')]])).toEqual([
      key('golden-h-combat03', 'cage1'),
    ]);
    // Once a cage shows the forced god, every later Boon in the exit excludes it.
    expect(
      forcedCages([
        ['golden-h-combat09', 'cage1', boon('ZeusUpgrade')],
        ['golden-h-combat03', 'cage1', boon('ApolloUpgrade')],
      ]),
    ).toEqual([]);
  });

  it('defaults each cage pickup after its encounter and before the next cage', () => {
    const occurrenceId = createOccurrenceId('h-materialized-combat02');
    const unplaced = completeProject();
    // Creating the rooms places nothing; the canonical schedule places each cage's rows.
    expect(
      plan(unplaced).topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === occurrenceId,
      )?.roomActions.order,
    ).toEqual([]);
    const project = scheduleTestRequiredRoomActions(unplaced, catalog, biome);
    const authored = plan(project).topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === occurrenceId,
    );
    expect(authored?.roomActions.order).toEqual([
      { kind: 'completeFieldsCage', phaseKey: 'Cage01' },
      { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage1' },
      { kind: 'completeFieldsCage', phaseKey: 'Cage02' },
      { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage2' },
    ]);
    expect(
      plan(project).topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === createOccurrenceId('h-materialized-combat03'),
      )?.roomActions.order,
    ).toEqual([]);

    const room = ordinaryBatches(materialize(project))
      .flatMap((batch) => batch.targets.map((target) => target.room))
      .find((candidate) => candidate.occurrenceId === occurrenceId);
    if (room === undefined) throw new Error('command-created Fields room is missing');
    const entries = room.roomLifecycleTimeline.entries;
    const finalCageEnd = entries.findIndex(
      (entry) => entry.kind === 'boundary' && entry.boundary.key === 'encounterEnd:Cage02',
    );
    const firstPickup = entries.findIndex(
      (entry) =>
        entry.kind === 'action' &&
        entry.action.key ===
          roomActionKey({
            kind: 'interactLocalReward',
            groupKey: 'cages',
            slotKey: 'cage1',
          }),
    );
    const cleanup = entries.findIndex(
      (entry) => entry.kind === 'boundary' && entry.boundary.kind === 'doorsOpened',
    );
    expect(cleanup).toBeGreaterThan(finalCageEnd);
    expect(firstPickup).toBeLessThan(cleanup);
    const firstCageEnd = entries.findIndex(
      (entry) => entry.kind === 'boundary' && entry.boundary.key === 'encounterEnd:Cage01',
    );
    // The next cage's row begins its fight.
    const nextCageStart = entries.findIndex(
      (entry) =>
        entry.kind === 'action' &&
        entry.action.key === roomActionKey({ kind: 'completeFieldsCage', phaseKey: 'Cage02' }),
    );
    expect(firstCageEnd).toBeGreaterThanOrEqual(0);
    expect(firstPickup).toBeGreaterThan(firstCageEnd);
    expect(firstPickup).toBeLessThan(nextCageStart);
    expect(room.roomActionRoster.issues).toEqual([]);
  });

  it('places Fields Passive and cage-produced blockers at their fixed cage barriers', () => {
    const occurrenceId = createOccurrenceId('h-materialized-combat02');
    const occurrence = createOccurrenceAddress(biome, occurrenceId);
    let project = applyProjectCommand(completeProject(), catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase: createEncounterPhaseAddress(biome, occurrence, 'Passive'),
      value: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase: createEncounterPhaseAddress(biome, occurrence, 'Cage01'),
      value: true,
    });
    project = scheduleTestRequiredRoomActions(project, catalog, biome);
    const authored = plan(project).topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === occurrenceId,
    );
    expect(authored?.roomActions.order).toEqual([
      { kind: 'interactGorgon', phaseKey: 'Passive' },
      { kind: 'completeFieldsCage', phaseKey: 'Cage01' },
      { kind: 'interactGorgon', phaseKey: 'Cage01' },
      { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage1' },
      { kind: 'completeFieldsCage', phaseKey: 'Cage02' },
      { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage2' },
    ]);

    const room = ordinaryBatches(materialize(project))
      .flatMap((batch) => batch.targets.map((target) => target.room))
      .find((candidate) => candidate.occurrenceId === occurrenceId);
    if (room === undefined) throw new Error('Fields blocker room is missing');
    expect(room.roomActionRoster.eventGraph).toBe(room.roomLifecycleTimeline.graph);
    expect(
      room.roomLifecycleTimeline.boundaries.map((boundary) =>
        'phaseKey' in boundary ? `${boundary.kind}:${boundary.phaseKey}` : boundary.kind,
      ),
    ).toEqual([
      'roomEntered',
      // A cage fight can host the Gorgon condition at its Combat.
      'encounterBegun:Cage01',
      'encounterStarted:Cage01',
      'encounterEnd:Cage01',
      'encounterBegun:Cage02',
      'encounterStarted:Cage02',
      'encounterEnd:Cage02',
      'doorsOpened',
    ]);
  });

  it('extends a retained Fields cage permutation without defaulting its unselected peer', () => {
    const selectedId = createOccurrenceId('h-materialized-combat09');
    const unselectedId = createOccurrenceId('h-materialized-combat03');
    const retained = [
      { kind: 'completeFieldsCage' as const, phaseKey: 'Cage02' },
      { kind: 'completeFieldsCage' as const, phaseKey: 'Cage01' },
      { kind: 'interactLocalReward' as const, groupKey: 'cages', slotKey: 'cage1' },
      { kind: 'interactLocalReward' as const, groupKey: 'cages', slotKey: 'cage2' },
    ];
    const initial = applyProjectCommand(completeProject(['min', 'min', 'max', 'min']), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(biome, selectedId),
      gameName: 'H_Combat05',
    });
    let project = replaceTestRoomActionOrder(initial, catalog, biome, selectedId, retained);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsCageOutcome',
      decision: createExitDecisionAddress(biome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('h-materialized-combat02'),
      }),
      cageOutcome: 'max',
    });
    project = scheduleTestRequiredRoomActions(project, catalog, biome);
    const occurrences = plan(project).topology?.occurrences;
    expect(
      occurrences?.find((occurrence) => occurrence.occurrenceId === selectedId)?.roomActions.order,
    ).toEqual([
      retained[0],
      retained[1],
      retained[2],
      retained[3],
      { kind: 'completeFieldsCage', phaseKey: 'Cage03' },
      { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage3' },
    ]);
    expect(
      occurrences?.find((occurrence) => occurrence.occurrenceId === unselectedId)?.roomActions
        .order,
    ).toEqual([]);
  });

  it('defaults missing cage pickups against the retained cage permutation without moving existing pickups', () => {
    const occurrenceId = createOccurrenceId('h-materialized-combat02');
    const pickup1 = { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage1' } as const;
    const pickup2 = { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage2' } as const;
    const order = [
      { kind: 'completeFieldsCage', phaseKey: 'Cage02' } as const,
      { kind: 'completeFieldsCage', phaseKey: 'Cage01' } as const,
      pickup1,
    ];
    const project = replaceTestRoomActionOrder(completeProject(), catalog, biome, occurrenceId, [
      ...order,
      pickup2,
    ]);
    const context = roomActionDomainForOccurrence(project, catalog, biome, occurrenceId);
    if (context === undefined) throw new Error('Fields action domain missing');
    const requiredKeys = new Set([roomActionKey(pickup1), roomActionKey(pickup2)]);
    const scheduled = scheduleRequiredRoomActions({
      catalog,
      domain: context.domain,
      order,
      requiredKeys,
    });
    expect(scheduled).toEqual([order[0], pickup2, order[1], pickup1]);
    const authored = [...order, pickup2];
    expect(
      scheduleRequiredRoomActions({
        catalog,
        domain: context.domain,
        order: authored,
        requiredKeys,
      }),
    ).toBe(authored);
  });

  it('materializes only the selected optional prefix while retaining complete authored slots', () => {
    const project = createGoldenFGHProject();
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const snapshot = materialize(project);
    const room = ordinaryBatches(snapshot)
      .flatMap((batch) => batch.targets)
      .map((target) => target.room)
      .find((candidate) => candidate.occurrenceId === occurrenceId);
    expect(room?.fieldsOptionalRewards?.map((reward) => reward.slotKey)).toEqual([
      'optional1',
      'optional2',
    ]);
    expect(room?.fieldsOptionalRewards?.map((reward) => reward.resolvedStoreKey)).toEqual([
      'FieldsOptionalRewards',
      'FieldsOptionalRewards',
    ]);
    const state = plan(project).topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === occurrenceId,
    )?.state;
    expect(state).toMatchObject({
      kind: 'fieldsCombat',
      optionalRewardCount: 2,
      optionalRewards: {
        optional1: expect.any(Object),
        optional2: expect.any(Object),
        optional3: expect.any(Object),
      },
    });
  });

  it('consumes generated unpicked optionals from only their persistent bag without acquisition history', () => {
    const selected = simulateProject(catalog, createGoldenFGHProject()).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (selected?.authoring !== 'complete' || selected.validity !== 'valid') {
      throw new Error('selected optional fixture must be valid');
    }
    const selectedBranch = selected.rewards.frontier;
    if (selectedBranch === undefined) throw new Error('selected optional fixture has no branch');
    expect(
      selectedBranch.state.bags.FieldsOptionalRewards?.remainingEntryCounts.reduce(
        (sum, count) => sum + count,
        0,
      ),
    ).toBe(13);
    expect(
      selectedBranch.events.filter(
        (event) =>
          event.kind === 'rewardOffered' &&
          event.origin.kind === 'localReward' &&
          event.origin.groupKey === 'optionalRewards',
      ),
    ).toHaveLength(6);
    expect(
      selectedBranch.events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          event.origin.kind === 'localReward' &&
          event.origin.groupKey === 'optionalRewards',
      ),
    ).toBe(false);

    let none = createGoldenFGHProject();
    for (const occurrenceId of [
      createOccurrenceId('golden-h-combat02'),
      createOccurrenceId('golden-h-combat09'),
      createOccurrenceId('golden-h-combat05'),
    ]) {
      none = applyProjectCommand(none, catalog, {
        kind: 'ReplaceFieldsOptionalRewardCount',
        occurrence: createOccurrenceAddress(biome, occurrenceId),
        optionalRewardCount: 0,
      });
    }
    const noneBiome = simulateProject(catalog, none).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (noneBiome?.authoring !== 'complete' || noneBiome.validity !== 'valid') {
      throw new Error('zero optional fixture must be valid');
    }
    const noneBranch = noneBiome.rewards.frontier;
    expect(noneBranch?.state.bags.FieldsOptionalRewards).toBeUndefined();
    expect(noneBranch?.state.bags.RunProgress).toEqual(selectedBranch.state.bags.RunProgress);
  });

  it('refills the real Fields optional cohort by appending one full set without discarding ineligible leftovers', () => {
    const firstCombat = createOccurrenceId('golden-h-combat02');
    const laterCombats = [
      createOccurrenceId('golden-h-combat09'),
      createOccurrenceId('golden-h-combat05'),
    ];
    let project = createGoldenFGHProject();
    for (const slotKey of ['optional1', 'optional2']) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceLocalReward',
        reward: createLocalRewardAddress(biome, firstCombat, 'optionalRewards', slotKey),
        value: { rewardType: 'RoomRewardHealDrop' },
      });
    }
    for (const occurrenceId of laterCombats) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceFieldsOptionalRewardCount',
        occurrence: createOccurrenceAddress(biome, occurrenceId),
        optionalRewardCount: 0,
      });
    }
    const baseline = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsOptionalRewardCount',
      occurrence: createOccurrenceAddress(biome, firstCombat),
      optionalRewardCount: 0,
    });
    // Keep the exact 19-entry store and real H02 lifecycle, but narrow this
    // declaration-local support so the bounded cohort can reach refill.
    const narrowedCatalog = catalogWithNarrowFieldsOptionalSupport(
      'H_Combat02',
      'RoomRewardHealDrop',
    );
    const evaluated = simulateProject(narrowedCatalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    const withoutOptionals = simulateProject(narrowedCatalog, baseline).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (
      evaluated?.authoring !== 'complete' ||
      evaluated.validity !== 'valid' ||
      withoutOptionals?.authoring !== 'complete' ||
      withoutOptionals.validity !== 'valid'
    ) {
      throw new Error('Fields optional refill fixtures must be valid');
    }
    const branch = evaluated.rewards.frontier;
    const baselineBranch = withoutOptionals.rewards.frontier;
    if (branch === undefined || baselineBranch === undefined) {
      throw new Error('Fields optional refill fixtures have no reward branch');
    }
    const remaining = branch.state.bags.FieldsOptionalRewards?.remainingEntryCounts;
    if (remaining === undefined) throw new Error('Fields optional refill bag is missing');

    expect(
      branch.events.filter(
        (event) =>
          event.kind === 'rewardOffered' &&
          event.origin.kind === 'localReward' &&
          event.origin.occurrenceId === firstCombat &&
          event.origin.groupKey === 'optionalRewards',
      ),
    ).toHaveLength(2);
    expect(remaining).toHaveLength(19);
    const store = narrowedCatalog.rewards.stores.byKey.FieldsOptionalRewards;
    if (store === undefined) throw new Error('Fields optional store is missing');
    const healIndex = store.entries.findIndex((entry) => entry.rewardType === 'RoomRewardHealDrop');
    expect(healIndex).toBeGreaterThanOrEqual(0);
    expect(remaining[healIndex]).toBe(0);
    expect(remaining.filter((_, index) => index !== healIndex)).toEqual(
      Array.from({ length: 18 }, () => 2),
    );
    expect(remaining.reduce((sum, count) => sum + count, 0)).toBe(36);
    expect(branch.state.bags.RunProgress).toEqual(baselineBranch.state.bags.RunProgress);
  });

  it.each([
    ['before the first cage', 'before'],
    ['between cage completions', 'between'],
    ['after the final cage', 'after'],
  ] as const)('weaves an optional interaction %s', (_label, expectedPosition) => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const optional = createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', 'optional1');
    let firstPhaseKey = '';
    let secondPhaseKey = '';
    const project = replaceFieldsActions(createGoldenFGHProject(), occurrenceId, (order) => {
      const next = [...order];
      const cagePhases = next.flatMap((reference) =>
        reference.kind === 'completeFieldsCage' ? [reference.phaseKey] : [],
      );
      [firstPhaseKey = '', secondPhaseKey = ''] = cagePhases;
      if (firstPhaseKey === '' || secondPhaseKey === '') {
        throw new Error('Fields fixture lost its two active cages');
      }
      const index =
        expectedPosition === 'before'
          ? next.findIndex((reference) => reference.kind === 'completeFieldsCage')
          : expectedPosition === 'between'
            ? next.findIndex(
                (reference) =>
                  reference.kind === 'completeFieldsCage' && reference.phaseKey === secondPhaseKey,
              )
            : next.length;
      if (index < 0) throw new Error('Fields fixture lost a cage chronology action');
      next.splice(index, 0, {
        kind: 'interactLocalReward',
        groupKey: 'optionalRewards',
        slotKey: 'optional1',
      });
      return next;
    });
    const evaluated = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (evaluated?.authoring !== 'complete' || evaluated.validity !== 'valid') {
      throw new Error('ordered optional fixture must be valid');
    }
    const acquisition = evaluated.rewards.frontier?.events.find(
      (event) =>
        event.kind === 'concreteAcquisition' &&
        semanticAddressKey(event.origin) === semanticAddressKey(optional),
    );
    const roomHistory = evaluated.history.rooms.find(
      (room) => room.origin.kind === 'occurrence' && room.origin.occurrenceId === occurrenceId,
    );
    const event = (kind: 'encounterStarted' | 'encounterCompleted', phaseKey: string) =>
      evaluated.history.events.find(
        (candidate) =>
          candidate.kind === kind &&
          candidate.origin.kind === 'occurrence' &&
          candidate.origin.occurrenceId === occurrenceId &&
          candidate.phaseKey === phaseKey,
      );
    expect(roomHistory).toBeDefined();
    expect(acquisition).toBeDefined();
    const cage1Start = event('encounterStarted', firstPhaseKey)!;
    const cage1Complete = event('encounterCompleted', firstPhaseKey)!;
    const cage2Start = event('encounterStarted', secondPhaseKey)!;
    const cage2Complete = event('encounterCompleted', secondPhaseKey)!;
    if (expectedPosition === 'before')
      expect(acquisition!.historySequence).toBeLessThan(cage1Start.sequence);
    if (expectedPosition === 'between') {
      expect(acquisition!.historySequence).toBeGreaterThan(cage1Complete.sequence);
      expect(acquisition!.historySequence).toBeLessThan(cage2Start.sequence);
    }
    if (expectedPosition === 'after')
      expect(acquisition!.historySequence).toBeGreaterThan(cage2Complete.sequence);
  });

  it.each([
    ['before its cage reward', 'beforeReward', true],
    ['after its cage reward', 'afterReward', true],
    ['between the cages', 'betweenCages', true],
    ['after a later cage', 'afterLaterCage', true],
    // Structurally phase-free: the walk judges a row before its due spawn.
    ['before its own cage completion', 'beforeCage', true],
  ] as const)('orders a delivery a cage fight matured %s', (_label, position, authorable) => {
    // A cage fight's end effects spawn it while the cage reward is still caged; the walk,
    // not the structure, names which cage.
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const context = roomActionDomainForOccurrence(
      createGoldenFGHProject(),
      catalog,
      biome,
      occurrenceId,
    );
    if (context === undefined) throw new Error('Fields action domain missing');
    const base = context.occurrence.roomActions.order;
    const cages = base.flatMap((reference) =>
      reference.kind === 'completeFieldsCage' ? [reference] : [],
    );
    const [first, second] = cages;
    if (first === undefined || second === undefined)
      throw new Error('Fields fixture lost its two active cages');
    const reward = base.find(
      (reference) =>
        reference.kind === 'interactLocalReward' &&
        reference.groupKey === 'cages' &&
        context.domain.contributions.some(
          (entry) =>
            roomActionKey(entry.reference) === roomActionKey(reference) &&
            entry.dependencies.some(
              (dependency) => roomActionKey(dependency.action) === roomActionKey(first),
            ),
        ),
    )!;
    const delivery = Object.freeze({
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'hermesShrineDelivery',
      entryKey: hermesShrineDeliveryEntryKey(
        createOccurrenceAddress(
          createBiomeAddress('Underworld', 'N'),
          createOccurrenceId('n-fields-shrine-source'),
        ),
        'initial:first',
      ),
    });
    const withDelivery = fieldsDomainWithPlacedEntries(occurrenceId, [delivery]);
    const contribution = withDelivery.domain.contributions.find(
      (entry) => roomActionKey(entry.reference) === roomActionKey(delivery),
    );
    expect(contribution).toMatchObject({
      participation: 'required',
      bounds: expect.objectContaining({
        spawn: expect.objectContaining({ kind: 'endEffects' }),
        deadline: { kind: 'doorsOpened' },
      }),
      dependencies: [],
    });
    const order = base.filter(
      (reference) =>
        roomActionKey(reference) !== roomActionKey(reward) &&
        roomActionKey(reference) !== roomActionKey(first) &&
        roomActionKey(reference) !== roomActionKey(second),
    );
    const placed = {
      beforeCage: [delivery, first, reward, second],
      beforeReward: [first, delivery, reward, second],
      afterReward: [first, reward, delivery, second],
      betweenCages: [first, reward, delivery, second],
      afterLaterCage: [first, reward, second, delivery],
    }[position];
    const roster = assembleRoomActionRoster({
      owner: createOccurrenceAddress(biome, occurrenceId),
      order: [...placed, ...order],
      contributions: withDelivery.domain.contributions,
      eventGraph: withDelivery.domain.eventGraph,
    });
    const deliveryIssues = roster.issues.filter(
      (issue) =>
        issue.kind !== 'unrankedRequired' &&
        roomActionKey(issue.reference) === roomActionKey(delivery),
    );
    if (authorable) expect(deliveryIssues).toEqual([]);
    else
      expect(deliveryIssues).toContainEqual(
        expect.objectContaining({
          kind: 'dependency',
          dependency: { action: first },
        }),
      );
  });

  describe('a cage-end pickup', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const delivery = () =>
      Object.freeze({
        kind: 'interactAcquisitionEntry' as const,
        siteKey: 'hermesShrineDelivery',
        entryKey: hermesShrineDeliveryEntryKey(
          createOccurrenceAddress(
            createBiomeAddress('Underworld', 'N'),
            createOccurrenceId('n-fields-shrine-source'),
          ),
          'initial:first',
        ),
      });
    const firstCage = (which: 'first' | 'last' = 'first') => {
      const context = roomActionDomainForOccurrence(
        createGoldenFGHProject(),
        catalog,
        biome,
        occurrenceId,
      )!;
      const cages = context.occurrence.roomActions.order.filter(
        (reference) => reference.kind === 'completeFieldsCage',
      );
      const cage = which === 'first' ? cages[0] : cages.at(-1);
      if (cage?.kind !== 'completeFieldsCage') throw new Error('Fields fixture lost its cages');
      return { base: context.occurrence.roomActions.order, cage };
    };
    const unlock = Object.freeze({ kind: 'unlockExit' as const, exitKey: 'exit1' });
    /** The domain with a door press after the doors open, as a locked door's contributes. */
    const withPress = (
      domain: ReturnType<typeof fieldsDomainWithPlacedEntries>['domain'],
    ): typeof domain => ({
      ...domain,
      contributions: [
        ...domain.contributions,
        {
          reference: unlock,
          owner: createOccurrenceAddress(biome, occurrenceId),
          participation: 'optional',
          bounds: {
            spawn: { kind: 'roomEntered' },
            enabler: { kind: 'exitsReady' },
            deadline: { kind: 'leave' },
          },
          dependencies: [],
        },
      ],
    });
    const issuesOf = (
      domain: ReturnType<typeof withPress>,
      order: readonly RoomActionReference[],
    ) =>
      assembleRoomActionRoster({
        owner: createOccurrenceAddress(biome, occurrenceId),
        order,
        contributions: domain.contributions,
        eventGraph: domain.eventGraph,
      }).issues.filter((issue) => issue.kind !== 'unrankedRequired');

    it.each(['first', 'last'] as const)(
      'schedules a missing delivery of the %s cage before a press after the doors open',
      (which) => {
        const { base } = firstCage(which);
        const placed = delivery();
        const domain = withPress(fieldsDomainWithPlacedEntries(occurrenceId, [placed]).domain);
        const scheduled = scheduleRequiredRoomActions({
          catalog,
          domain,
          order: [...base, unlock],
          requiredKeys: new Set([roomActionKey(placed)]),
        });
        expect(scheduled.indexOf(placed)).toBeLessThan(scheduled.indexOf(unlock));
        expect(scheduled.at(-1)).toBe(unlock);
        expect(issuesOf(domain, scheduled)).toEqual([]);
      },
    );

    it('refuses a delivery after a press that follows the doors opening', () => {
      const { base } = firstCage();
      const placed = delivery();
      const domain = withPress(fieldsDomainWithPlacedEntries(occurrenceId, [placed]).domain);
      expect(issuesOf(domain, [...base, unlock, placed])).toContainEqual(
        expect.objectContaining({
          kind: 'pastDeadline',
          reference: placed,
          precedingAction: unlock,
        }),
      );
    });

    it('gives a clocked drop phase-free bounds, due as the room is left', () => {
      const drop = Object.freeze({
        kind: 'interactAcquisitionEntry' as const,
        siteKey: 'roomExit',
        entryKey: clockedTraitGeneratedPickupEntryKey('fields-clocked-trait', 'drop1'),
      });
      const contribution = fieldsDomainWithPlacedEntries(occurrenceId, [
        drop,
      ]).domain.contributions.find(
        (entry) => roomActionKey(entry.reference) === roomActionKey(drop),
      );
      expect(contribution).toMatchObject({
        bounds: expect.objectContaining({
          spawn: expect.objectContaining({ kind: 'endEffects' }),
          deadline: { kind: 'leave' },
        }),
        dependencies: [],
      });
    });
  });

  it('routes an interacted optional Time Piece disposition through shared settlement', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const optional = createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', 'optional1');
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(optional, 'self'),
      value: { kind: 'timePiece' },
    });
    project = replaceFieldsActions(project, occurrenceId, (order) => [
      { kind: 'interactLocalReward', groupKey: 'optionalRewards', slotKey: 'optional1' },
      ...order,
    ]);
    const evaluated = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (evaluated?.authoring !== 'complete' || evaluated.validity !== 'valid') {
      throw new Error('optional Time Piece fixture must be valid');
    }
    const events = evaluated.rewards.frontier?.events ?? [];
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'conversionToGold', origin: optional }),
    );
    expect(
      events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          semanticAddressKey(event.origin) === semanticAddressKey(optional),
      ),
    ).toBe(false);
  });

  it('keeps an uninteracted optional disposition dormant without charge, settlement, or finding', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const optional = createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', 'optional1');
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(optional, 'self'),
      value: { kind: 'timePiece' },
    });

    const evaluated = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (evaluated?.authoring !== 'complete' || evaluated.validity !== 'valid') {
      throw new Error('dormant optional disposition fixture must be valid');
    }
    expect(
      evaluated.rewards.frontier?.events.some(
        (event) =>
          (event.kind === 'conversionToGold' || event.kind === 'concreteAcquisition') &&
          semanticAddressKey(event.origin) === semanticAddressKey(optional),
      ),
    ).toBe(false);
    expect(
      evaluated.findings.some(
        (finding) => semanticAddressKey(finding.origin) === semanticAddressKey(optional),
      ),
    ).toBe(false);
  });

  it('retains the second Fields Hammer conversion for repair after its single eligible entry is consumed', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const sources = ['optional1', 'optional2', 'optional3'] as const;
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsCageOutcome',
      decision: createExitDecisionAddress(biome, {
        kind: 'occurrence',
        occurrenceId: goldenHStartId,
      }),
      cageOutcome: 'max',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsOptionalRewardCount',
      occurrence: createOccurrenceAddress(biome, occurrenceId),
      optionalRewardCount: 3,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(biome, occurrenceId, 'cages', 'cage3'),
      value: { rewardType: 'WeaponUpgrade' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Underworld'),
      arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
    });
    // The third cage's rows take the canonical schedule.
    project = scheduleTestRequiredRoomActions(project, catalog, biome);
    project = authorTestTraitsAndRequiredItems(project);
    for (const [index, slotKey] of sources.entries()) {
      const owner = createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', slotKey);
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceLocalReward',
        reward: owner,
        value: {
          rewardType: index === 0 ? 'MetaCurrencyDrop' : 'MetaCardPointsCommonDrop',
        },
      });
      project = authorTestArtificerReplacement(
        project,
        catalog,
        createAcquisitionRoleAddress(owner, 'self'),
        Object.freeze({
          offer: { rewardType: 'WeaponUpgrade' },
          traitOffersByAcquisitionRole: Object.freeze({
            self: Object.freeze({
              kind: 'traits',
              giverKey: 'WeaponUpgrade',
              options: Object.freeze(
                index === 0
                  ? ([
                      { traitKey: 'StaffAttackRecoveryTrait' },
                      { traitKey: 'StaffPowershotTrait' },
                      { traitKey: 'StaffFastSpecialTrait' },
                    ] as const)
                  : index === 1
                    ? ([
                        { traitKey: 'StaffJumpSpecialTrait' },
                        { traitKey: 'StaffExAoETrait' },
                        { traitKey: 'StaffSecondStageTrait' },
                      ] as const)
                    : ([
                        { traitKey: 'StaffDashAttackTrait' },
                        { traitKey: 'StaffOneWayAttackTrait' },
                        { traitKey: 'StaffTripleShotTrait' },
                      ] as const),
              ),
              selectedOptionKey: 'option1',
              rarificationActions: Object.freeze([]),
            }),
          }),
          dispositionByAcquisitionRole: Object.freeze({ self: { kind: 'normal' as const } }),
        }),
      );
    }
    const authoredState = plan(project).topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === occurrenceId,
    )?.state;
    if (authoredState?.kind !== 'fieldsCombat') throw new Error('multi-Hammer state is missing');
    expect(
      sources.map(
        (slotKey) =>
          authoredState.optionalRewards[slotKey]?.dispositionByAcquisitionRole.self?.kind,
      ),
    ).toEqual(['artificer', 'artificer', 'artificer']);
    const sourceReferences = sources.map((slotKey) => ({
      kind: 'interactLocalReward' as const,
      groupKey: 'optionalRewards',
      slotKey,
    }));
    const occurrenceOwner = createOccurrenceAddress(biome, occurrenceId);
    const replacementReferences = sources.map((slotKey) => {
      const sourceOwner = createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', slotKey);
      return {
        kind: 'interactAcquisitionEntry' as const,
        siteKey: acquisitionSiteStorageKey(artificerAcquisitionSite(occurrenceOwner, sourceOwner)),
        entryKey: artificerReplacementEntryKey(sourceOwner, 'self'),
      };
    });
    const defaultedKeys = new Set(
      plan(project)
        .topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId)
        ?.roomActions.order.map(roomActionKey) ?? [],
    );
    for (const reference of [...sourceReferences, ...replacementReferences]) {
      expect(defaultedKeys.has(roomActionKey(reference))).toBe(false);
    }
    project = replaceFieldsActions(project, occurrenceId, (order) => [
      ...sourceReferences,
      ...replacementReferences,
      ...order,
    ]);
    project = authorTestTraitsAndRequiredItems(project);
    const simulation = simulateProject(catalog, project);
    const evaluated = simulation.route.biomes.find((candidate) => candidate.biomeKey === 'H');
    expect(evaluated?.authoring).toBe('complete');
    if (evaluated === undefined || !('rewards' in evaluated))
      throw new Error('H reward evaluation is missing');
    const secondSource = createAcquisitionRoleAddress(
      createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', 'optional2'),
      'self',
    );
    expect(
      simulation.findings.filter((finding) => finding.code === 'artificerReplacementUnavailable'),
    ).toEqual([
      expect.objectContaining({
        origin: secondSource,
        evidence: expect.objectContaining({
          artificerSpent: 1,
          artificerRemaining: 2,
          replacement: { rewardType: 'WeaponUpgrade' },
        }),
      }),
    ]);
  });

  it('keeps a cage-owned Artificer replacement as a required dependent action', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const cage = createLocalRewardAddress(biome, occurrenceId, 'cages', 'cage1');
    const replacement = Object.freeze({
      offer: { rewardType: 'RoomMoneyDrop' as const },
      traitOffersByAcquisitionRole: Object.freeze({}),
      dispositionByAcquisitionRole: Object.freeze({ self: { kind: 'normal' as const } }),
    });
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Underworld'),
      arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
    });
    project = authorRetainedTestArtificerReplacement(
      project,
      catalog,
      createAcquisitionRoleAddress(cage, 'self'),
      replacement,
    );
    // The owner places the replacement's pickup.
    project = scheduleTestRequiredRoomActions(project, catalog, biome);
    const occurrence = plan(project).topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === occurrenceId,
    );
    if (occurrence?.state.kind !== 'fieldsCombat') throw new Error('Fields cage state is missing');
    const materializedRoom = materialize(project)
      .decisions.filter((decision) => decision.kind === 'batch')
      .flatMap((decision) => decision.targets)
      .map((target) => target.room)
      .find((room) => room.occurrenceId === occurrenceId);
    const sourceReference = {
      kind: 'interactLocalReward' as const,
      groupKey: 'cages',
      slotKey: 'cage1',
    };
    const replacementRow = materializedRoom?.roomActionRoster.rows.find(
      (row) => row.reference.kind === 'interactAcquisitionEntry',
    );
    expect(replacementRow).toMatchObject({
      participation: 'required',
      rank: expect.any(Number),
      dependencies: [{ action: sourceReference }],
    });
    expect(simulateProject(catalog, project).findings).toContainEqual(
      expect.objectContaining({
        code: 'artificerConversionUnavailable',
        origin: createAcquisitionRoleAddress(cage, 'self'),
      }),
    );
  });

  it('makes an optional source’s Artificer replacement required only when it is made before the doors open', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const optional = createLocalRewardAddress(biome, occurrenceId, 'optionalRewards', 'optional2');
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Underworld'),
      arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalReward',
      reward: optional,
      value: { rewardType: 'MetaCardPointsCommonDrop' },
    });
    project = authorTestArtificerReplacement(
      project,
      catalog,
      createAcquisitionRoleAddress(optional, 'self'),
      Object.freeze({
        offer: { rewardType: 'MaxHealthDrop' as const },
        traitOffersByAcquisitionRole: Object.freeze({}),
        dispositionByAcquisitionRole: Object.freeze({ self: { kind: 'normal' as const } }),
      }),
    );
    const sourceReference = {
      kind: 'interactLocalReward' as const,
      groupKey: 'optionalRewards',
      slotKey: 'optional2',
    };
    const occurrence = plan(project).topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === occurrenceId,
    )!;
    const rowsWithSourceAt = (index: number) =>
      materialize(
        applyProjectCommand(project, catalog, {
          kind: 'InsertRoomAction',
          action: createRoomActionAddress(biome, occurrenceId, roomActionKey(sourceReference)),
          reference: sourceReference,
          index,
        }),
      )
        .decisions.filter((decision) => decision.kind === 'batch')
        .flatMap((decision) => decision.targets)
        .map((target) => target.room)
        .find((room) => room.occurrenceId === occurrenceId)!.roomActionRoster.rows;
    const replacementOf = (rows: ReturnType<typeof rowsWithSourceAt>) =>
      rows.find(
        (row) =>
          row.reference.kind === 'interactAcquisitionEntry' &&
          parseArtificerReplacementEntryKey(row.reference.entryKey) !== undefined,
      );
    // GiftLogic.lua:29 spawns the replacement as a required object, which holds only doors
    // still shut (RoomLogic.lua:3778): converted after the last cage reward, it is optional.
    const after = rowsWithSourceAt(occurrence.roomActions.order.length);
    expect(
      after.find((row) => roomActionKey(row.reference) === roomActionKey(sourceReference)),
    ).toMatchObject({ participation: 'optional' });
    expect(replacementOf(after)).toMatchObject({
      participation: 'optional',
      dependencies: [{ action: sourceReference }],
    });
    // Converted before it, the replacement holds the doors until it is picked up.
    const before = rowsWithSourceAt(0);
    expect(replacementOf(before)).toMatchObject({
      participation: 'required',
      dependencies: [{ action: sourceReference }],
    });
    expect(doorsReadyAfterRank(before).unplaced).toContainEqual(replacementOf(before));
  });

  it('makes a same-phase Fields cage the exact prerequisite of its Gorgon contact', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const phase = createEncounterPhaseAddress(
      biome,
      { kind: 'occurrence', occurrenceId },
      'Cage01',
    );
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase,
      value: true,
    });
    const materializedRoom = materialize(project)
      .decisions.filter((decision) => decision.kind === 'batch')
      .flatMap((decision) => decision.targets)
      .map((target) => target.room)
      .find((room) => room.occurrenceId === occurrenceId);

    expect(
      materializedRoom?.roomActionRoster.rows.find(
        (row) => row.reference.kind === 'interactGorgon' && row.reference.phaseKey === 'Cage01',
      ),
    ).toMatchObject({
      dependencies: expect.arrayContaining([
        {
          action: { kind: 'completeFieldsCage', phaseKey: 'Cage01' },
        },
      ]),
    });
  });

  it('keeps Fields Min/Max and cage-local rewards as engine-owned candidate domains', () => {
    const project = createGoldenFGHProject();
    const start = goldenHStartId;
    const combat = createOccurrenceId('golden-h-combat02');
    const occurrence = plan(project).topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === combat,
    );
    if (occurrence?.state.kind !== 'fieldsCombat') {
      throw new Error('H fixture must retain its first Fields combat state');
    }
    const reward = occurrence.state.cages.cage1;
    if (reward === undefined) throw new Error('H fixture must retain cage1');
    const work: CandidateEvaluationEvent[] = [];
    const session = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
      { observe: (event) => work.push(event) },
    );
    const candidates = session.evaluate([
      {
        kind: 'fieldsCageOutcome',
        decision: createExitDecisionAddress(biome, { kind: 'occurrence', occurrenceId: start }),
        cageOutcome: 'min',
      },
      {
        kind: 'fieldsCageOutcome',
        decision: createExitDecisionAddress(biome, { kind: 'occurrence', occurrenceId: start }),
        cageOutcome: 'max',
      },
      {
        kind: 'localReward',
        reward: createLocalRewardAddress(biome, combat, 'cages', 'cage1'),
        value: reward!.offer,
      },
      {
        kind: 'localReward',
        reward: createLocalRewardAddress(biome, combat, 'optionalRewards', 'optional1'),
        value: { rewardType: 'MaxManaDropSmall' },
      },
    ]);

    expect(candidates).toMatchObject([
      { kind: 'fieldsCageOutcome', result: { cageOutcome: 'min', selectedPossible: true } },
      { kind: 'fieldsCageOutcome', result: { cageOutcome: 'max' } },
      { kind: 'localReward', result: { supported: true, findings: [] } },
      { kind: 'localReward', result: { supported: true, findings: [] } },
    ]);
    expect(work).not.toEqual([]);
  });

  it('keeps a Fields reward replaceable while its current trait child is unresolved', () => {
    const combat = createOccurrenceId('golden-h-combat02');
    const reward = createLocalRewardAddress(biome, combat, 'cages', 'cage1');
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceLocalReward',
      reward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    });

    const result = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
    ).evaluate({
      kind: 'localReward',
      reward,
      value: { rewardType: 'MaxHealthDrop' },
    });

    expect(result).toMatchObject({
      kind: 'localReward',
      result: { supported: true, findings: [] },
    });
  });

  it('discards a failed first Fields completion before accepting a later sibling proposal', () => {
    const combat02 = createOccurrenceId('golden-h-combat02');
    const combat09 = createOccurrenceId('golden-h-combat09');
    const combat05 = createOccurrenceId('golden-h-combat05');
    let project = createGoldenFGHProject();
    for (const [occurrenceId, optionalRewardCount] of [
      [combat02, 0],
      [combat09, 0],
      [combat05, 4],
    ] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceFieldsOptionalRewardCount',
        occurrence: createOccurrenceAddress(biome, occurrenceId),
        optionalRewardCount,
      });
    }
    // With one Max Magick store entry, optional3 consumes the focused value;
    // optional4's first same-value proposal fails before its next proposal
    // completes the cohort.
    const narrowedCatalog = catalogWithSingleFieldsMaxManaEntry();
    const result = createPreparedProjectCandidateSession(
      narrowedCatalog,
      simulateProjectAssembly(narrowedCatalog, project),
    ).evaluate({
      kind: 'localReward',
      reward: createLocalRewardAddress(biome, combat05, 'optionalRewards', 'optional3'),
      value: { rewardType: 'MaxManaDropSmall' },
    });

    expect(result).toMatchObject({
      kind: 'localReward',
      result: { supported: true, findings: [] },
    });
  });

  it('settles only active cage slots at their exact local reward sites', () => {
    const evaluation = simulateProject(catalog, createGoldenFGHProject());
    const h = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'H');
    if (h?.authoring !== 'complete' || h.validity !== 'valid') {
      throw new Error('fixture did not complete valid H');
    }
    const minRoom = h.snapshot.decisions
      .filter((decision) => decision.kind === 'batch')
      .flatMap((decision) => decision.targets)
      .map((target) => target.room)
      .find((room) => room.localRewards?.length === 2);
    if (minRoom?.origin.kind !== 'occurrence' || minRoom.localRewards === undefined) {
      throw new Error('fixture lost a two-cage Fields room');
    }
    const events = h.rewards.frontier?.events ?? [];
    for (const reward of minRoom.localRewards) {
      const site = createAcquisitionSiteAddress(
        reward.origin,
        `localReward:cages:${reward.slotKey}`,
      );
      expect(
        events.find(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            semanticAddressKey(event.origin) === semanticAddressKey(reward.origin),
        ),
      ).toMatchObject({
        settlement: {
          site,
          entry: createAcquisitionEntryAddress(site, reward.slotKey),
        },
      });
    }
    const dormant = createLocalRewardAddress(biome, minRoom.origin.occurrenceId, 'cages', 'cage3');
    expect(
      events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          event.settlement !== undefined &&
          semanticAddressKey(event.settlement.site.owner) === semanticAddressKey(dormant),
      ),
    ).toBe(false);
  });

  it('routes a cage Time Piece choice through the authored interaction checkpoint', () => {
    const cage = createLocalRewardAddress(
      biome,
      createOccurrenceId('golden-h-combat02'),
      'cages',
      'cage1',
    );
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(cage, 'self'),
      value: { kind: 'timePiece' },
    });
    const evaluated = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'H',
    );
    if (evaluated?.authoring !== 'complete' || evaluated.validity !== 'valid') {
      throw new Error('Time Piece fixture did not complete valid H');
    }
    const events = evaluated.rewards.frontier?.events ?? [];
    expect(events).toContainEqual(
      expect.objectContaining({
        kind: 'conversionToGold',
        origin: cage,
        settlement: {
          site: createAcquisitionSiteAddress(cage, 'localReward:cages:cage1'),
          entry: createAcquisitionEntryAddress(
            createAcquisitionSiteAddress(cage, 'localReward:cages:cage1'),
            'cage1',
          ),
        },
      }),
    );
    expect(
      events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          semanticAddressKey(event.origin) === semanticAddressKey(cage),
      ),
    ).toBe(false);
  });

  it('does not assess a later Fields decision after an earlier cage reward is invalid', () => {
    const firstCombat = createOccurrenceId('golden-h-combat02');
    const laterCombat = createOccurrenceId('golden-h-combat09');
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(biome, firstCombat, 'cages', 'cage1'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'HestiaUpgrade' } },
    });
    const work: CandidateEvaluationEvent[] = [];
    const session = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
      { observe: (event) => work.push(event) },
    );

    expect(
      session.evaluate({
        kind: 'fieldsCageOutcome',
        decision: createExitDecisionAddress(biome, {
          kind: 'occurrence',
          occurrenceId: laterCombat,
        }),
        cageOutcome: 'max',
      }),
    ).toMatchObject({ kind: 'unavailable', reason: 'coverageNotReached' });
    expect(work).toEqual([]);
  });

  it('derives each active Fields local-reward prefix without mutating authorship', () => {
    const project = completeProject();
    const encodedBefore = encodeProjectDocument(project);
    const snapshot = materialize(project);
    const batches = ordinaryBatches(snapshot);

    const minCombat = batches[0]?.targets[0]?.room;
    expect(minCombat).toMatchObject({
      gameName: 'H_Combat02',
      lifecycleProfileKey: 'FieldsCombatRoom',
      encounterEnvelopeKey: 'FieldsEncounter',
    });
    expect(minCombat?.unresolvedLocalRewards?.map((reward) => reward.slotKey)).toEqual([
      'cage1',
      'cage2',
    ]);
    expect(minCombat?.unresolvedLocalRewards?.[1]).toMatchObject({
      groupKey: 'cages',
      encounterPhaseKey: 'Cage02',
      resolvedStoreKey: 'RunProgress',
    });
    expect(semanticAddressKey(minCombat!.unresolvedLocalRewards![1]!.origin)).toBe(
      '["localReward","Underworld","H","h-materialized-combat02","cages","cage2"]',
    );

    expect(
      batches[2]?.targets.every(
        (target) =>
          target.room.localRewards === undefined &&
          target.room.unresolvedLocalRewards === undefined,
      ),
    ).toBe(true);
    expect(batches[1]?.targets.map((target) => target.room.unresolvedLocalRewards?.length)).toEqual(
      [2, 2],
    );
    expect(batches[1]?.targets.map((target) => target.room.encounterEnvelopeKey)).toEqual([
      'FieldsEncounter',
      'FieldsEncounter',
    ]);

    expect(encodeProjectDocument(project)).toBe(encodedBefore);
    expect(
      plan(project).topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === createOccurrenceId('h-materialized-combat02'),
      )?.state,
    ).toMatchObject({
      kind: 'fieldsCombat',
      cages: { cage1: expect.any(Object), cage2: expect.any(Object), cage3: expect.any(Object) },
    });
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(minCombat?.unresolvedLocalRewards)).toBe(true);
  });

  it('materializes a supported three-cage Max without changing dormant leaves', () => {
    const snapshot = materialize(completeProject(['min', 'min', 'min', 'max']));
    const maxBatch = ordinaryBatches(snapshot)[3];
    const maxCombat = maxBatch?.targets[0]?.room;

    expect(maxBatch?.batchState).toEqual({
      kind: 'fields',
      cageOutcome: 'max',
      batchCapacity: 3,
      cageTargetCount: 2,
      doorCageRewardCount: 3,
    });
    expect(maxCombat).toMatchObject({
      gameName: 'H_Combat05',
      lifecycleProfileKey: 'FieldsCombatRoom',
      encounterEnvelopeKey: 'FieldsEncounter',
      encounterPhases: [
        { slotKey: 'Passive', authoredChoiceKey: 'GeneratedH_Passive' },
        { slotKey: 'Cage01', authoredChoiceKey: 'GeneratedH' },
        { slotKey: 'Cage02', authoredChoiceKey: 'GeneratedH' },
        { slotKey: 'Cage03', authoredChoiceKey: 'GeneratedH' },
      ],
    });
    expect(maxCombat?.unresolvedLocalRewards?.map((reward) => reward.slotKey)).toEqual([
      'cage1',
      'cage2',
      'cage3',
    ]);
    expect(semanticAddressKey(maxCombat!.unresolvedLocalRewards![2]!.origin)).toBe(
      '["localReward","Underworld","H","h-materialized-combat05","cages","cage3"]',
    );
  });

  it('retains the door roll for all-special and mixed target batches', () => {
    const specialOnly = applyProjectCommand(completeProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(biome, createOccurrenceId('h-materialized-bridge')),
      gameName: 'H_MiniBoss02',
    });
    expect(ordinaryBatches(materialize(specialOnly))[2]?.batchState).toEqual({
      kind: 'fields',
      cageOutcome: 'max',
      batchCapacity: 3,
      cageTargetCount: 0,
      doorCageRewardCount: 3,
    });

    const mixed = applyProjectCommand(completeProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(biome, createOccurrenceId('h-materialized-bridge')),
      gameName: 'H_Combat05',
    });
    expect(ordinaryBatches(materialize(mixed))[2]?.batchState).toEqual({
      kind: 'fields',
      cageOutcome: 'max',
      batchCapacity: 3,
      cageTargetCount: 1,
      doorCageRewardCount: 3,
    });

    const capacityLimited = applyProjectCommand(completeProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(biome, createOccurrenceId('h-materialized-bridge')),
      gameName: 'H_Combat13',
    });
    const replacementState = plan(capacityLimited).topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === 'h-materialized-bridge',
    )?.state;
    if (replacementState?.kind !== 'fieldsCombat') {
      throw new Error('capacity-limited Fields replacement is missing');
    }
    expect(
      plan(capacityLimited).topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === 'h-materialized-bridge',
      )?.roomActions.order,
    ).toEqual(expect.any(Array));
    expect(ordinaryBatches(materialize(capacityLimited))[2]?.batchState).toEqual({
      kind: 'fields',
      cageOutcome: 'max',
      batchCapacity: 2,
      cageTargetCount: 1,
      doorCageRewardCount: 2,
    });
  });

  it('derives configured Fields facts from the template and any takeover target', () => {
    const project = completeProject();
    const { decision, topology } = batchAt(project, createOccurrenceId('h-materialized-combat02'));
    const lookup = occurrenceLookup(topology.occurrences);

    expect(fieldsBatchFacts(catalog, hLayout(), lookup, decision)).toEqual({
      cageOutcome: 'max',
      batchCapacity: 2,
      cageTargetCount: 2,
      doorCageRewardCount: 2,
    });

    const awaitingOutcome = {
      ...decision,
      normal: { ...decision.normal, batchState: null },
    };
    expect(fieldsBatchOwnsCageOutcome(catalog, hLayout(), lookup, awaitingOutcome)).toBe(true);
    expect(fieldsBatchFacts(catalog, hLayout(), lookup, awaitingOutcome)).toBeUndefined();

    const nonFieldsCatalog = catalogWithNonFieldsBoundedRoom('H_Combat09');
    expect(fieldsBatchFacts(nonFieldsCatalog, hLayout(), lookup, decision)).toEqual({
      cageOutcome: 'max',
      batchCapacity: 3,
      cageTargetCount: 1,
      doorCageRewardCount: 3,
    });

    const mixedOccurrences = topology.occurrences.map((occurrence) =>
      occurrence.occurrenceId === createOccurrenceId('h-materialized-combat03')
        ? { ...occurrence, gameName: 'H_PreBoss01' }
        : occurrence,
    );
    const mixedLookup = occurrenceLookup(mixedOccurrences);
    expect(fieldsBatchOwnsCageOutcome(catalog, hLayout(), mixedLookup, decision)).toBe(false);
    expect(fieldsBatchFacts(catalog, hLayout(), mixedLookup, decision)).toBeUndefined();
  });

  it('materializes the entry, selected Preboss batch, and H fixed completion chain exactly once', () => {
    const snapshot = materialize(completeProject());
    const takeover = snapshot.decisions.at(-1);
    if (takeover?.kind !== 'batch') throw new Error('H fixture lost its takeover batch');

    expect(snapshot.entryRoom).toMatchObject({
      gameName: 'H_Intro',
      lifecycleProfileKey: 'OpeningRewardNoEncounterRoom',
      entered: true,
    });
    expect(takeover.targets).toHaveLength(2);
    expect(takeover.targets[0]).toMatchObject({
      picked: true,
      continuation: 'continuesSpine',
      room: {
        gameName: 'H_PreBoss01',
        lifecycleProfileKey: 'PrebossShopRoom',
        entryState: { kind: 'shop', profileKey: 'WorldShop' },
      },
    });
    expect(takeover.targets[1]).toMatchObject({
      picked: false,
      continuation: 'deadLeaf',
      room: {
        gameName: 'H_PreBoss01',
        lifecycleProfileKey: 'PrebossFreeRewardRoom',
      },
    });
    expect(snapshot.fixedRoomLinks.map((link) => link.target.gameName)).toEqual([
      'H_Boss01',
      'H_PostBoss01',
    ]);
    expect(snapshot.fixedRoomLinks.map((link) => link.target.lifecycleProfileKey)).toEqual([
      'BossRoom',
      'PostBossRoom',
    ]);
    expect(snapshot.fixedRoomLinks[0]?.target).toMatchObject({
      enteredRewardStoreKey: 'RunProgress',
    });
    expect(ordinaryBatches(snapshot)).toHaveLength(4);
    expect(snapshot).not.toHaveProperty('history');
    expect(snapshot).not.toHaveProperty('findings');
  });
});
