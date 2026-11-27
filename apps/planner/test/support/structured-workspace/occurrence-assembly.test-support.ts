import { catalog } from '@run-planner/hades2-catalog';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createEncounterPhaseAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createGorgonPhaseAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createRouteStartKeepsakeSelectionAddress,
  createShopOfferAddress,
  createSteadyGrowthOutcomeAddress,
  createTraitOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  echoLastRewardPickupEntryKey,
  hermesShrineDeliveryEntryKey,
  roomActionKey,
  semanticAddressKey,
  type OccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  blockedOccurrenceRoomForProjectEvaluationAssembly,
  encounterOutcomesForProjectEvaluationAssembly,
  roomActionPhrasesForProjectEvaluationAssembly,
  encounterPhaseGorgonSupportForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  fieldsBatchFacts,
  chaosCandidateForProjectEvaluationAssembly,
  simulateProjectAssembly,
  traitOfferCandidateForProjectEvaluationAssembly,
  isInventoryOfferActiveForProjectEvaluationAssembly,
  shopOfferAssessmentForProjectEvaluationAssembly,
  zagreusContractCandidateForProjectEvaluationAssembly,
  type GorgonPhaseCandidateSupport,
} from '@run-planner/engine/simulation';
import {
  authorTestArtificerReplacement,
  createCompleteFGProject,
  createFConversionFrontierProject,
  createGoldenFGHProject,
  createGoldenFGHIProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenFStartId,
  goldenGBiome,
  goldenHBiome,
  goldenIBiome,
} from '@run-planner/test-fixtures/underworld';
import {
  loadSurfaceNOPProject,
  loadSurfaceNOPQProject,
  nBiome,
  nOccurrenceId,
  nOccurrenceIds,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceId,
} from '@run-planner/test-fixtures/surface';
import {
  loadSurfaceNBuriedTreasureCheckpoint,
  loadSurfaceNQuickBuckCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/surface';
/* eslint-disable no-restricted-imports */
import { assembleWorkspaceOccurrence } from '@planner/projections/structured-workspace/assembly/occurrence-assembly';
import { createWorkspaceBiomeOccurrenceAssemblyFacts } from '@planner/projections/structured-workspace/assembly/occurrence-facts';
import { createWorkspaceBiomeMarkerDestinationBuilder } from '@planner/projections/structured-workspace/navigation/marker-builder';
import {
  createWorkspaceProjectSourceIndex,
  workspaceDerivedAcquisitionEntries,
} from '@planner/projections/structured-workspace/source-index';
/* eslint-enable no-restricted-imports */

function biomeSource(
  project: ProjectDocument,
  routeKey: string,
  biomeKey: string,
  gorgonSupport?: (
    phase: import('@run-planner/engine/authored-project').EncounterPhaseAddress,
  ) => GorgonPhaseCandidateSupport | undefined,
  sourceCatalog: Catalog = catalog,
) {
  const assembly = simulateProjectAssembly(sourceCatalog, project);
  const source = createWorkspaceProjectSourceIndex(
    sourceCatalog,
    project,
    assembly.evaluation,
    (phase) => encounterPhaseSequenceStatusForProjectEvaluationAssembly(assembly, phase),
    undefined,
    gorgonSupport,
    (site) => workspaceDerivedAcquisitionEntries(sourceCatalog, assembly, site),
    (address) => traitOfferCandidateForProjectEvaluationAssembly(assembly, address) !== undefined,
    (occurrence) => blockedOccurrenceRoomForProjectEvaluationAssembly(assembly, occurrence),
    undefined,
    undefined,
    undefined,
    (address) => acquisitionConversionCandidateForProjectEvaluationAssembly(assembly, address),
    (address) => chaosCandidateForProjectEvaluationAssembly(assembly, address),
    (address) => zagreusContractCandidateForProjectEvaluationAssembly(assembly, address),
    (address) => isInventoryOfferActiveForProjectEvaluationAssembly(assembly, address),
    (address) => shopOfferAssessmentForProjectEvaluationAssembly(assembly, address),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    (occurrence) =>
      encounterOutcomesForProjectEvaluationAssembly(sourceCatalog, assembly, occurrence),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    (occurrence) =>
      roomActionPhrasesForProjectEvaluationAssembly(sourceCatalog, assembly, occurrence),
  ).route?.biomes.find((biome) => biome.plan.biomeKey === biomeKey);
  if (source === undefined) throw new Error(`${routeKey}/${biomeKey} source is missing`);
  return source;
}

function fieldsFactsForOccurrence(
  source: ReturnType<typeof biomeSource>,
  occurrenceId: OccurrenceId,
  sourceCatalog: Catalog,
) {
  const decision = source.exitDecisions.find(
    (candidate) =>
      candidate.normal.kind === 'batch' &&
      candidate.normal.targets.some((target) => target.occurrenceId === occurrenceId),
  );
  return decision === undefined
    ? undefined
    : fieldsBatchFacts(sourceCatalog, source.layout, source.occurrence, decision);
}

export function assemble(
  project: ProjectDocument,
  routeKey: string,
  biomeKey: string,
  occurrenceId: OccurrenceId,
  gorgonSupport?: (
    phase: import('@run-planner/engine/authored-project').EncounterPhaseAddress,
  ) => GorgonPhaseCandidateSupport | undefined,
  derivedAcquisitionEntries?: Parameters<
    typeof assembleWorkspaceOccurrence
  >[0]['derivedAcquisitionEntries'],
  evaluatedRoomTransform?: (
    room: NonNullable<Parameters<typeof assembleWorkspaceOccurrence>[0]['evaluatedRoom']>,
  ) => NonNullable<Parameters<typeof assembleWorkspaceOccurrence>[0]['evaluatedRoom']>,
  steadyGrowthOutcomes?: Parameters<typeof assembleWorkspaceOccurrence>[0]['steadyGrowthOutcomes'],
  sourceCatalog: Catalog = catalog,
  sourceTransform: (source: ReturnType<typeof biomeSource>) => ReturnType<typeof biomeSource> = (
    source,
  ) => source,
) {
  const source = sourceTransform(
    biomeSource(project, routeKey, biomeKey, gorgonSupport, sourceCatalog),
  );
  const occurrence = source.occurrence(occurrenceId);
  if (occurrence === undefined) throw new Error(`${occurrenceId} occurrence is missing`);
  const evaluatedRoom = (() => {
    if (source.entryRoom?.occurrenceId === occurrenceId) return source.entryRoom;
    for (const decision of source.exitDecisions) {
      const batch = source.evaluatedBatch(
        createExitDecisionAddress(source.biome, decision.source),
      )?.batch;
      const room = batch?.targets.find((target) => target.room.occurrenceId === occurrenceId)?.room;
      if (room !== undefined) return room;
    }
    return source.blockedOccurrenceRoom(occurrenceId);
  })();
  const projectedEvaluatedRoom =
    evaluatedRoom === undefined || evaluatedRoomTransform === undefined
      ? evaluatedRoom
      : evaluatedRoomTransform(evaluatedRoom);
  const facts = createWorkspaceBiomeOccurrenceAssemblyFacts(source).occurrence(occurrenceId);
  if (facts === undefined) throw new Error(`${occurrenceId} facts are missing`);
  const fieldsFacts = fieldsFactsForOccurrence(source, occurrenceId, sourceCatalog);
  const isEntry =
    project.route.biomes.find((biome) => biome.biomeKey === biomeKey)?.topology
      ?.startOccurrenceId === occurrenceId;
  const markers = createWorkspaceBiomeMarkerDestinationBuilder({
    assessmentFor: (address) =>
      source.evaluation === undefined
        ? 'blocked'
        : source.isAssessed(address) || source.findingsFor(address).length > 0
          ? 'assessed'
          : 'unassessed',
    biome: source.biome,
    findingCountFor: (address) =>
      source.assessmentIssue !== undefined &&
      semanticAddressKey(source.assessmentIssue.owner) === semanticAddressKey(address)
        ? 1
        : 0,
    routeKey,
  });
  const assembly = assembleWorkspaceOccurrence({
    structuralPlacementRepairs: source.structuralPlacementRepairs,
    roomActionPlacementRoster: source.roomActionPlacementRoster,
    configuredRivalsRank: source.configuredRivalsRank,
    routePosition: source.routePosition,
    biome: source.biome,
    catalog: sourceCatalog,
    encounterPhaseStatus: source.encounterPhaseStatus,
    ...(gorgonSupport === undefined ? {} : { gorgonSupport }),
    ...(fieldsFacts === undefined ? {} : { fieldsBatchFacts: fieldsFacts }),
    facts,
    levelResolutionAssessment: source.levelResolutionAssessment,
    isActiveTraitOffer: source.isActiveTraitOffer,
    derivedAcquisitionEntries: derivedAcquisitionEntries ?? source.derivedAcquisitionEntries,
    ...(projectedEvaluatedRoom === undefined ? {} : { evaluatedRoom: projectedEvaluatedRoom }),
    ...(steadyGrowthOutcomes === undefined ? {} : { steadyGrowthOutcomes }),
    markerDestinations: markers.emitter,
    acquisitionConversionCandidate: source.acquisitionConversionCandidate,
    ...(source.gold === undefined ? {} : { gold: source.gold }),
    roomActionPhrases: source.roomActionPhrases,
    occurrence,
    ...(isEntry && source.startingReward !== undefined
      ? { startingReward: source.startingReward }
      : {}),
    runState: source.runState,
  });
  return { assembly, markers, source };
}

export function withFPrebossSelection(
  project: ProjectDocument,
  exitKey: 'exit1' | 'exit2',
): ProjectDocument {
  const sourceOccurrenceId = goldenFOccurrenceId(10, 1);
  return applyProjectCommand(project, catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: sourceOccurrenceId,
    }),
    value: { kind: 'normal', exitKey },
  });
}

export {
  applyProjectCommand,
  authorTestArtificerReplacement,
  catalog,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createCompleteFGProject,
  createEncounterPhaseAddress,
  createExitSelectionAddress,
  createGorgonPhaseAddress,
  createGoldenFGHProject,
  createGoldenFGHIProject,
  createFConversionFrontierProject,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createRouteStartKeepsakeSelectionAddress,
  createShopOfferAddress,
  createSteadyGrowthOutcomeAddress,
  createTraitOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  echoLastRewardPickupEntryKey,
  hermesShrineDeliveryEntryKey,
  encounterPhaseGorgonSupportForProjectEvaluationAssembly,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenFStartId,
  goldenGBiome,
  goldenHBiome,
  goldenIBiome,
  loadSurfaceNBuriedTreasureCheckpoint,
  loadSurfaceNQuickBuckCheckpoint,
  loadSurfaceNOPProject,
  loadSurfaceNOPQProject,
  nBiome,
  nOccurrenceId,
  nOccurrenceIds,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceId,
  roomActionKey,
  semanticAddressKey,
  simulateProjectAssembly,
};

export type { GorgonPhaseCandidateSupport, OccurrenceId, ProjectDocument };
