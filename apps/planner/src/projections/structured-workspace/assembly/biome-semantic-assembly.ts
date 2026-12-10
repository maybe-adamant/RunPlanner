import {
  createBatchRewardStoreAddress,
  createBiomeFieldAddress,
  createExitDecisionAddress,
  createInitialExitDecision,
  createHubDecisionAddress,
  createKeepsakeEquipResultAddress,
  createEchoKeepsakeReplayAddress,
  createOccurrenceAddress,
  createRoomRunStateCheckpointAddress,
  doorRewardStoreForSource,
  normalDecisionProgressionForLayout,
  semanticAddressKey,
  type AuthoredBiomePlan,
  type BiomeAddress,
  type ExitDecision,
  type KeepsakeEquipResultAddress,
  type OccurrenceAddress,
  type OccurrenceId,
  type RoomOccurrence,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import type { WorkspaceRunStateLauncher } from '../contracts/run-state';
import type { WorkspaceInspectorDestination, WorkspaceMarker } from '../contracts/navigation';
import type {
  WorkspaceAuthoringFrontier,
  WorkspaceBiomeField,
  WorkspaceDoorContract,
  WorkspaceNode,
  WorkspaceOccurrenceWorkbenchNode,
  WorkspaceOccurrenceStageOutgoing,
  WorkspacePlanEndRelation,
} from '../contracts/structure';
import type { BiomeLayout, Catalog } from '@run-planner/engine/catalog-schema';
import {
  runStateHidesDoorRewards,
  type ProjectBiomeEvaluation,
} from '@run-planner/engine/simulation';

import {
  appendUniqueRewardControls,
  appendUniqueRoomControls,
  appendUniqueWorkspaceNodes,
} from './assembly-products';
import { requireWorkspaceRoom } from './catalog-room';
import { projectWorkspaceDoorContract, singleExitDoor } from './door-contract';
import {
  StructuredWorkspaceProjectionContractError,
  type WorkspaceAssessment,
  type WorkspaceProjectionSource,
  type WorkspaceRoomPickerControl,
  type WorkspaceStatus,
} from '../contract';
import type { WorkspaceRewardControl } from '../contracts/rewards';
import {
  assembleWorkspaceDecision,
  type WorkspaceAuthoredBatchDecision,
  type WorkspaceDecisionAssembly,
} from './decision-assembly';
import { assembleWorkspaceHub } from './hub-assembly';
import { workspaceRewardStoreLabel } from './reward-labels';
import {
  workspaceCageNumber,
  workspaceDoorName,
  workspaceDoorRerollTargetLabel,
  workspaceRoomPress,
} from './reroll-assembly';
import { biomeFieldLabel } from './biome-field-labels';
import {
  appendUniqueBatchInteractionRequirements,
  appendUniqueHubInteractionRequirements,
  appendUniqueOccurrenceInteractionRequirements,
  appendUniqueStartInteractionRequirements,
  appendUniqueTopologyRemovalInteractionRequirements,
  type WorkspaceBatchInteractionRequirement,
  type WorkspaceHubInteractionRequirement,
  type WorkspaceOccurrenceInteractionRequirement,
  type WorkspaceStartInteractionRequirement,
  type WorkspaceTopologyRemovalInteractionRequirement,
} from '../interactions/interaction-requirements';
import {
  createWorkspaceBiomeMarkerDestinationBuilder,
  type WorkspaceMarkerDestinationEmitter,
} from '../navigation/marker-builder';
import {
  assembleWorkspaceOccurrence,
  type WorkspaceOccurrenceAssembly,
  type WorkspaceOccurrenceAssembler,
  type WorkspaceOccurrenceAssemblyRequest,
} from './occurrence-assembly';
import {
  createWorkspaceBiomeOccurrenceAssemblyFacts,
  type WorkspaceBiomeOccurrenceAssemblyFacts,
  type WorkspaceOccurrenceAssemblyFact,
} from './occurrence-facts';
import type { WorkspaceDecisionBatchNode } from '../navigation/marker-ownership';
import { workspaceDecisionOwnedMarkers } from '../navigation/marker-ownership';
import type { WorkspaceBiomeSource } from '../source-index';
import { assembleWorkspaceTopologyInteractions } from './topology-interaction-assembly';
import { assembleRoomPlanEnd } from './plan-end-assembly';
import { workspaceDoorsTimelineTab } from './occurrence-room-workbench';

/**
 * Complete semantic product for one biome. It is produced before audits,
 * interaction binding, rails, default-inspector selection, and destination
 * presentation binding. The private marker builder is never returned.
 */
export interface WorkspaceBiomeSemanticAssembly {
  readonly biome: BiomeAddress;
  readonly biomeKey: string;
  readonly batchInteractionRequirements: ReadonlyMap<string, WorkspaceBatchInteractionRequirement>;
  readonly entry?: WorkspaceOccurrenceWorkbenchNode;
  readonly echoKeepsakeReplay?: {
    readonly address: KeepsakeEquipResultAddress & {
      readonly resultKind: 'experimentalHammer' | 'transcendentEmbryo';
    };
    readonly marker: WorkspaceMarker;
  };
  readonly fields: readonly WorkspaceBiomeField[];
  readonly frontier: WorkspaceAuthoringFrontier | null;
  readonly hubInteractionRequirements: ReadonlyMap<string, WorkspaceHubInteractionRequirement>;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly nodes: readonly WorkspaceNode[];
  /** The walk stops in an earlier biome, before this one starts. */
  readonly notReached?: true;
  readonly occurrenceInteractionRequirements: ReadonlyMap<
    string,
    WorkspaceOccurrenceInteractionRequirement
  >;
  readonly occurrenceOutgoing: ReadonlyMap<OccurrenceId, WorkspaceOccurrenceStageOutgoing>;
  /** `end`: the plan ends in this biome; `pastEnd`: the biome follows that end. */
  readonly planEnd?: WorkspacePlanEndRelation;
  /** Each room's place against the plan end, for its rail stop. */
  readonly planEndRelation: (occurrenceId: OccurrenceId) => WorkspacePlanEndRelation | undefined;
  readonly preliminaryFocusDestinations: ReadonlyMap<string, WorkspaceInspectorDestination>;
  /** Presentation needs only this declared rail policy, never the full layout. */
  readonly progressionKind: BiomeLayout['progression']['kind'];
  readonly roomControls: ReadonlyMap<string, WorkspaceRoomPickerControl>;
  readonly rewardControls: ReadonlyMap<string, WorkspaceRewardControl>;
  readonly runStateLaunchers: ReadonlyMap<string, WorkspaceRunStateLauncher>;
  readonly source: WorkspaceProjectionSource;
  readonly startInteractionRequirements: ReadonlyMap<string, WorkspaceStartInteractionRequirement>;
  readonly status: WorkspaceStatus;
  readonly structuralNodes: readonly WorkspaceNode[];
  readonly topologyRemovalInteractionRequirements: ReadonlyMap<
    string,
    WorkspaceTopologyRemovalInteractionRequirement
  >;
}

export type WorkspaceJudgmentArcanaCapability = {
  readonly inactiveArcanaKeys: readonly string[];
  readonly requiredCount: number;
};
export type WorkspaceFigurineArcanaCapability = WorkspaceJudgmentArcanaCapability & {
  readonly rarity: import('@run-planner/engine/catalog-schema').TraitRarity;
};

interface CachedOccurrenceAssembly {
  readonly assembly: WorkspaceOccurrenceAssembly;
  readonly request: WorkspaceOccurrenceAssemblyRequest;
}

/**
 * One occurrence has one projection package within a biome assembly. Request
 * overlays are part of that package's semantic input, so a second requester
 * may reuse it only when it asks for the exact same facts.
 */
function requireCompatibleOccurrenceAssemblyRequest(
  biome: BiomeAddress,
  cached: WorkspaceOccurrenceAssemblyRequest,
  request: WorkspaceOccurrenceAssemblyRequest,
): void {
  if (
    cached.occurrence !== request.occurrence ||
    cached.evaluatedRoom !== request.evaluatedRoom ||
    cached.fieldsBatchFacts !== request.fieldsBatchFacts ||
    cached.clockworkGoalsRemaining !== request.clockworkGoalsRemaining ||
    cached.isEntry !== request.isEntry ||
    cached.roomPicker !== request.roomPicker ||
    cached.anomalyReplacementRoomGameNames !== request.anomalyReplacementRoomGameNames
  ) {
    throw new StructuredWorkspaceProjectionContractError(
      `${semanticAddressKey(createOccurrenceAddress(biome, request.occurrence.occurrenceId))} received conflicting occurrence assembly inputs`,
    );
  }
}

function statusFor(evaluation: ProjectBiomeEvaluation | undefined): WorkspaceStatus {
  if (evaluation === undefined) return 'blocked';
  if (evaluation.requiredInput !== undefined) return 'incomplete';
  if (evaluation.authoring === 'incomplete') {
    return evaluation.validity === 'invalid' ? 'invalid' : 'incomplete';
  }
  return evaluation.validity;
}

function sourceFor(evaluation: ProjectBiomeEvaluation | undefined): WorkspaceProjectionSource {
  if (evaluation === undefined) return 'authored';
  return evaluation.authoring === 'complete' && evaluation.validity === 'valid'
    ? 'canonical'
    : 'progressive';
}

function assessmentForSource(
  source: WorkspaceBiomeSource,
  address: SemanticAddress,
): WorkspaceAssessment {
  const { evaluation } = source;
  if (evaluation === undefined) return 'blocked';
  if (evaluation.coverage.kind === 'none') return 'unassessed';
  if (evaluation.authoring === 'complete' && evaluation.validity === 'valid') {
    return 'assessed';
  }
  return source.isAssessed(address) || source.findingsFor(address).length > 0
    ? 'assessed'
    : 'unassessed';
}

function projectBiomeFields(
  biome: BiomeAddress,
  marker: WorkspaceMarkerDestinationEmitter,
  plan: AuthoredBiomePlan,
  layout: BiomeLayout,
): readonly WorkspaceBiomeField[] {
  return Object.freeze(
    layout.fields.map((field) => {
      const address = createBiomeFieldAddress(biome, field.key);
      const value = plan.state[field.key] ?? null;
      const base = {
        address,
        key: field.key,
        label: biomeFieldLabel(field.key),
        marker: marker.marker(address),
      };
      switch (field.kind) {
        case 'boolean':
          if (value !== null && typeof value !== 'boolean') {
            throw new StructuredWorkspaceProjectionContractError(
              `${plan.biomeKey} field ${field.key} is not boolean`,
            );
          }
          return Object.freeze({
            ...base,
            kind: 'boolean' as const,
            value,
            values: Object.freeze([false, true]),
          });
        case 'boundedInteger':
          if (value !== null && typeof value !== 'number') {
            throw new StructuredWorkspaceProjectionContractError(
              `${plan.biomeKey} field ${field.key} is not numeric`,
            );
          }
          return Object.freeze({
            ...base,
            kind: 'boundedInteger' as const,
            value,
            values: Object.freeze(
              Array.from({ length: field.max - field.min + 1 }, (_, index) => field.min + index),
            ),
          });
        case 'enum':
          if (value !== null && typeof value !== 'string') {
            throw new StructuredWorkspaceProjectionContractError(
              `${plan.biomeKey} field ${field.key} is not an enum value`,
            );
          }
          return Object.freeze({
            ...base,
            kind: 'enum' as const,
            value,
            values: field.values,
          });
      }
    }),
  );
}

function requireOccurrenceAssemblyFacts(
  biome: BiomeAddress,
  factsByOccurrence: WorkspaceBiomeOccurrenceAssemblyFacts,
  occurrence: RoomOccurrence,
): WorkspaceOccurrenceAssemblyFact {
  const facts = factsByOccurrence.occurrence(occurrence.occurrenceId);
  if (facts === undefined) {
    throw new StructuredWorkspaceProjectionContractError(
      `${semanticAddressKey(createOccurrenceAddress(biome, occurrence.occurrenceId))} has no authored occurrence assembly facts`,
    );
  }
  return facts;
}

type WorkspaceExitDecisionFrontierSeed = Omit<
  Extract<WorkspaceAuthoringFrontier, { readonly kind: 'exitDecision' }>,
  'provisionalBatch'
>;
type WorkspaceAuthoringFrontierSeed =
  | Exclude<WorkspaceAuthoringFrontier, { readonly kind: 'exitDecision' }>
  | WorkspaceExitDecisionFrontierSeed;

function authoringFrontier(
  source: WorkspaceBiomeSource,
  marker: WorkspaceMarkerDestinationEmitter,
): WorkspaceAuthoringFrontierSeed | null {
  const { biome, plan } = source;
  if (plan.topology === null) {
    return Object.freeze({
      kind: 'start' as const,
      interactionKey: semanticAddressKey(biome),
      marker: marker.marker(biome),
      owner: biome,
    });
  }
  const completeness = source.completeness;
  if (completeness.completion !== 'incomplete') return null;
  const frontier = completeness.frontier;
  switch (frontier.kind) {
    case 'exitDecision': {
      if (source.exitDecision(frontier.source) !== undefined) return null;
      const predecessorNodeKey =
        frontier.source.kind === 'occurrence'
          ? `occurrence:${semanticAddressKey(
              createOccurrenceAddress(biome, frontier.source.occurrenceId),
            )}`
          : undefined;
      return Object.freeze({
        kind: 'exitDecision' as const,
        interactionKey: semanticAddressKey(frontier),
        marker: marker.marker(frontier),
        owner: frontier,
        ...(predecessorNodeKey === undefined ? {} : { predecessorNodeKey }),
      });
    }
    case 'hubVisit':
      return Object.freeze({
        kind: 'hubVisit' as const,
        interactionKey: semanticAddressKey(frontier),
        marker: marker.marker(frontier),
        owner: frontier,
      });
    case 'hubOpenSet':
      return Object.freeze({
        kind: 'hubOpenSet' as const,
        marker: marker.marker(frontier),
        owner: frontier,
      });
    default:
      return null;
  }
}

function startRoomControl(
  address: OccurrenceAddress,
  candidateGameNames: readonly string[],
  selectedGameName: string,
): WorkspaceRoomPickerControl {
  return Object.freeze({
    address,
    candidateGameNames: Object.freeze([...candidateGameNames]),
    kind: 'startRoomPicker' as const,
    selectedGameName,
  });
}

function appendDecisionAssembly(
  assembly: WorkspaceDecisionAssembly,
  nodes: WorkspaceNode[],
  batchInteractionRequirements: Map<string, WorkspaceBatchInteractionRequirement>,
  occurrenceInteractionRequirements: Map<string, WorkspaceOccurrenceInteractionRequirement>,
  roomControls: Map<string, WorkspaceRoomPickerControl>,
  rewardControls: Map<string, WorkspaceRewardControl>,
): void {
  appendUniqueBatchInteractionRequirements(
    batchInteractionRequirements,
    assembly.batchInteractionRequirements,
  );
  appendUniqueOccurrenceInteractionRequirements(
    occurrenceInteractionRequirements,
    assembly.occurrenceInteractionRequirements,
  );
  appendUniqueRoomControls(roomControls, assembly.roomControls);
  appendUniqueRewardControls(rewardControls, assembly.rewardControls);
  appendUniqueWorkspaceNodes(nodes, [assembly.batch, ...assembly.workbenches]);
}

function appendHubAssembly(
  assembly: ReturnType<typeof assembleWorkspaceHub>,
  nodes: WorkspaceNode[],
  hubInteractionRequirements: Map<string, WorkspaceHubInteractionRequirement>,
  occurrenceInteractionRequirements: Map<string, WorkspaceOccurrenceInteractionRequirement>,
  roomControls: Map<string, WorkspaceRoomPickerControl>,
  rewardControls: Map<string, WorkspaceRewardControl>,
): void {
  appendUniqueHubInteractionRequirements(
    hubInteractionRequirements,
    assembly.hubInteractionRequirements,
  );
  appendUniqueOccurrenceInteractionRequirements(
    occurrenceInteractionRequirements,
    assembly.occurrenceInteractionRequirements,
  );
  appendUniqueRoomControls(roomControls, assembly.roomControls);
  appendUniqueRewardControls(rewardControls, assembly.rewardControls);
  appendUniqueWorkspaceNodes(nodes, [assembly.node, ...assembly.workbenches]);
}

/**
 * A Hub visit ends the plan when its main room or one of its side rooms is the
 * end room, and follows the end when its main room does.
 */
function attachHubVisitPlanEnds(
  nodes: WorkspaceNode[],
  relation: (occurrenceId: OccurrenceId) => WorkspacePlanEndRelation | undefined,
): void {
  nodes.forEach((hub, hubIndex) => {
    if (hub.kind !== 'hubDecision') return;
    const visits = hub.visits.map((visit) => {
      if (visit.room === undefined) return visit;
      const main = nodes.find(
        (node) =>
          node.kind === 'occurrenceWorkbench' &&
          node.room.occurrenceId === visit.room!.occurrenceId,
      );
      const sideRooms =
        main?.kind === 'occurrenceWorkbench'
          ? (main.localVisit?.slots.map((slot) => slot.occurrenceId) ?? [])
          : [];
      const planEnd = [visit.room.occurrenceId, ...sideRooms].some(
        (occurrenceId) => relation(occurrenceId) === 'end',
      )
        ? ('end' as const)
        : relation(visit.room.occurrenceId);
      return planEnd === undefined ? visit : Object.freeze({ ...visit, planEnd });
    });
    if (visits.every((visit, index) => visit === hub.visits[index])) return;
    nodes[hubIndex] = Object.freeze({
      ...hub,
      ...(visits.some((visit) => visit.planEnd === 'end') ? { planEnd: 'end' as const } : {}),
      visits: Object.freeze(visits),
    });
  });
}

function enrichFrontierPredecessor(
  frontier: WorkspaceAuthoringFrontierSeed | null,
  structuralNodes: readonly WorkspaceNode[],
): WorkspaceAuthoringFrontierSeed | null {
  if (frontier?.kind !== 'exitDecision' || frontier.owner.source.kind !== 'occurrence') {
    return frontier;
  }
  const predecessorOccurrenceId = frontier.owner.source.occurrenceId;
  const predecessorDecision = structuralNodes.find(
    (node): node is WorkspaceDecisionBatchNode =>
      (node.kind === 'ordinaryBatch' ||
        node.kind === 'mixedBatch' ||
        node.kind === 'takeoverBatch') &&
      node.targets.some((target) => target.room.occurrenceId === predecessorOccurrenceId),
  );
  return predecessorDecision === undefined
    ? frontier
    : Object.freeze({
        ...frontier,
        predecessorNodeKey: predecessorDecision.key,
      });
}

/** Assemble every biome semantic family in stable authored stage order. */
export function assembleWorkspaceBiomeSemantics(
  catalog: Catalog,
  source: WorkspaceBiomeSource,
  keepsakeEquipResultSupported: (address: KeepsakeEquipResultAddress) => boolean = () => false,
  judgmentArcanaCapability: (
    address: import('@run-planner/engine/authored-project').JudgmentArcanaAddress,
  ) => WorkspaceJudgmentArcanaCapability | undefined = () => undefined,
  figurineArcanaCapability: (
    address: import('@run-planner/engine/authored-project').FigurineArcanaAddress,
  ) => WorkspaceFigurineArcanaCapability | undefined = () => undefined,
  fountainRarityAssessment: import('./occurrence-action-row-projection').WorkspaceOccurrenceActionsInput['fountainRarityAssessment'] = undefined,
): WorkspaceBiomeSemanticAssembly {
  const { biome, evaluation, layout, plan } = source;

  const anomalyReplacementRoomGameNames =
    layout.progression.kind === 'generated'
      ? layout.progression.anomalyReplacement?.replacementRoomGameNames
      : undefined;
  const occurrenceFacts = createWorkspaceBiomeOccurrenceAssemblyFacts(source);
  const markerBuilder = createWorkspaceBiomeMarkerDestinationBuilder({
    assessmentFor: (address) => assessmentForSource(source, address),
    biome,
    findingCountFor: (address) =>
      source.assessmentIssue !== undefined &&
      semanticAddressKey(source.assessmentIssue.owner) === semanticAddressKey(address)
        ? 1
        : 0,
    routeKey: biome.routeKey,
  });
  const { emitter: markerDestinations } = markerBuilder;
  const occurrenceInteractionRequirements = new Map<
    string,
    WorkspaceOccurrenceInteractionRequirement
  >();
  const batchInteractionRequirements = new Map<string, WorkspaceBatchInteractionRequirement>();
  const hubInteractionRequirements = new Map<string, WorkspaceHubInteractionRequirement>();
  const topologyRemovalInteractionRequirements = new Map<
    string,
    WorkspaceTopologyRemovalInteractionRequirement
  >();
  const startInteractionRequirements = new Map<string, WorkspaceStartInteractionRequirement>();
  const roomControls = new Map<string, WorkspaceRoomPickerControl>();
  const rewardControls = new Map<string, WorkspaceRewardControl>();
  const topologyInteractions = assembleWorkspaceTopologyInteractions({ source });
  const frontier = authoringFrontier(source, markerDestinations);
  const nextHubVisitIndex = frontier?.kind === 'hubVisit' ? frontier.owner.visitIndex : undefined;
  const fields = projectBiomeFields(biome, markerDestinations, plan, layout);
  let startRoomPicker: WorkspaceRoomPickerControl | undefined;
  if (plan.topology !== null && layout.start.kind === 'authoredChoice') {
    const start = source.occurrence(plan.topology.startOccurrenceId);
    if (start !== undefined) {
      startRoomPicker = startRoomControl(
        createOccurrenceAddress(biome, start.occurrenceId),
        layout.start.roomGameNames,
        start.gameName,
      );
    }
  }
  const occurrenceAssemblies = new Map<string, CachedOccurrenceAssembly>();
  const assembleOccurrence: WorkspaceOccurrenceAssembler = (request) => {
    const cached = occurrenceAssemblies.get(request.occurrence.occurrenceId);
    if (cached !== undefined) {
      requireCompatibleOccurrenceAssemblyRequest(biome, cached.request, request);
      return cached.assembly;
    }
    const evaluatedRoom =
      request.evaluatedRoom ?? source.blockedOccurrenceRoom(request.occurrence.occurrenceId);
    const blockingRowKeys = source.blockingRowKeys(
      createOccurrenceAddress(biome, request.occurrence.occurrenceId),
    );
    const roomStop = source.roomStop(
      createOccurrenceAddress(biome, request.occurrence.occurrenceId),
    );
    const assembly = assembleWorkspaceOccurrence({
      notReached: !source.walkReached(
        createOccurrenceAddress(biome, request.occurrence.occurrenceId),
      ),
      planEnd: assembleRoomPlanEnd({
        room: createOccurrenceAddress(biome, request.occurrence.occurrenceId),
        relation: source.planEndRelation(request.occurrence.occurrenceId),
        availability: () => source.planEndAvailability(request.occurrence.occurrenceId),
      }),
      configuredRivalsRank: source.configuredRivalsRank,
      routePosition: source.routePosition,
      phantomExitSettlement: source.phantomExitSettlement,
      pastPlanEndAt: source.pastPlanEndAt,
      findingsFor: source.findingsFor,
      rerollSource: source,
      rerollTargetLabel: (reference) => {
        const press = workspaceRoomPress(source, request.occurrence.occurrenceId, reference);
        return press === undefined
          ? undefined
          : {
              ...(press.reward === undefined ? {} : { reward: press.reward }),
              ...(press.target.kind === 'wheelOffer'
                ? {}
                : {
                    subject: workspaceDoorRerollTargetLabel(
                      { biome, catalog, layout: source.layout, plan: source.plan },
                      request.occurrence.occurrenceId,
                      press.target,
                    ),
                  }),
            };
      },
      placedPresses: request.occurrence.roomActions.order.flatMap((reference, index) => {
        if (reference.kind !== 'reroll') return [];
        const press = workspaceRoomPress(source, request.occurrence.occurrenceId, reference);
        return press === undefined
          ? []
          : [
              {
                index,
                ownerKey: semanticAddressKey(press.owner),
                ...(press.reward === undefined ? {} : { reward: press.reward }),
              },
            ];
      }),
      doorNames: {
        door: (exitKey) =>
          workspaceDoorName(
            { biome, catalog, layout: source.layout, plan: source.plan },
            request.occurrence.occurrenceId,
            exitKey,
          ),
        cage: (target) =>
          workspaceCageNumber(
            { biome, catalog, layout: source.layout, plan: source.plan },
            request.occurrence.occurrenceId,
            target,
          ),
      },
      ...(anomalyReplacementRoomGameNames === undefined ? {} : { anomalyReplacementRoomGameNames }),
      biome,
      catalog,
      structuralPlacementRepairs: source.structuralPlacementRepairs,
      roomActionPlacementRoster: source.roomActionPlacementRoster,
      encounterPhaseStatus: source.encounterPhaseStatus,
      preparedEncounterDefinitionKeysBySlot: source.preparedEncounterDefinitionKeys(
        request.occurrence.occurrenceId,
      ),
      figLeafSupport: source.figLeafSupport,
      gorgonSupport: source.gorgonSupport,
      ...(evaluatedRoom === undefined ? {} : { evaluatedRoom }),
      ...(request.clockworkGoalsRemaining === undefined
        ? {}
        : { clockworkGoalsRemaining: request.clockworkGoalsRemaining }),
      ...(request.fieldsBatchFacts === undefined
        ? {}
        : { fieldsBatchFacts: request.fieldsBatchFacts }),
      facts: requireOccurrenceAssemblyFacts(biome, occurrenceFacts, request.occurrence),
      levelResolutionAssessment: source.levelResolutionAssessment,
      acquisitionConversionCandidate: source.acquisitionConversionCandidate,
      purgingPoolAssessment: source.purgingPoolAssessment,
      hermesShrineAssessment: source.hermesShrineAssessment,
      stygianWellAssessment: source.stygianWellAssessment,
      ...(source.gold === undefined ? {} : { gold: source.gold }),
      rerollSpendAllowance: source.rerollSpendAllowance,
      screenRerollAllowance: source.screenRerollAllowance,
      roomObjectInteractions: source.roomObjectInteractions,
      roomAnchorSlots: source.roomAnchorSlots,
      roomLayout: source.roomLayout,
      chaosGatePosition: source.chaosGatePosition,
      spawnedLoot: source.spawnedLoot,
      roomLive: source.roomLive,
      roomLiveMap: source.roomLiveMap,
      roomLiveAt: source.roomLiveAt,
      roomPurchaseQuote: source.roomPurchaseQuote,
      roomActionResets: source.roomActionResets,
      encounterOutcomes: source.encounterOutcomes,
      roomActionPhrases: source.roomActionPhrases,
      steadyGrowthOutcomes: source.steadyGrowthOutcomes,
      transcendentEmbryoOutcomes: source.transcendentEmbryoOutcomes,
      fountainRarityOutcome: source.fountainRarityOutcome,
      ...(fountainRarityAssessment === undefined ? {} : { fountainRarityAssessment }),
      isActiveTraitOffer: source.isActiveTraitOffer,
      ...(blockingRowKeys === undefined ? {} : { blockingRowKeys }),
      ...(roomStop === undefined ? {} : { roomStop }),
      judgmentArcanaCapability,
      figurineArcanaCapability,
      keepsakeEquipResultSupported,
      derivedAcquisitionEntries: source.derivedAcquisitionEntries,
      markerDestinations,
      occurrence: request.occurrence,
      ...(request.isEntry === true && source.startingReward !== undefined
        ? { startingReward: source.startingReward }
        : {}),
      runState: source.runState,
      resourceAuthoring: source.resourceAuthoring,
      roomLocation: source.roomLocation,
      ...(request.isEntry === true ? { isEntry: true } : {}),
      ...(request.roomPicker === undefined ? {} : { roomPicker: request.roomPicker }),
    });
    occurrenceAssemblies.set(request.occurrence.occurrenceId, Object.freeze({ assembly, request }));
    return assembly;
  };
  const nodes: WorkspaceNode[] = [];
  let entry: WorkspaceOccurrenceWorkbenchNode | undefined;
  if (plan.topology !== null) {
    const start = source.occurrence(plan.topology.startOccurrenceId);
    if (start !== undefined) {
      if (
        source.entryRoom !== undefined &&
        (source.entryRoom.occurrenceId !== start.occurrenceId ||
          source.entryRoom.gameName !== start.gameName ||
          semanticAddressKey(source.entryRoom.origin) !==
            semanticAddressKey(createOccurrenceAddress(biome, start.occurrenceId)))
      ) {
        throw new StructuredWorkspaceProjectionContractError(
          `${plan.biomeKey} evaluated entry does not match the authored start`,
        );
      }
      const projectedEntry = assembleOccurrence(
        Object.freeze({
          ...(source.entryRoom === undefined ? {} : { evaluatedRoom: source.entryRoom }),
          occurrence: start,
          isEntry: true,
          ...(startRoomPicker === undefined ? {} : { roomPicker: startRoomPicker }),
        }),
      );
      entry = projectedEntry.node;
      appendUniqueOccurrenceInteractionRequirements(
        occurrenceInteractionRequirements,
        projectedEntry.occurrenceInteractionRequirements,
      );
      appendUniqueRoomControls(roomControls, projectedEntry.roomControls);
      appendUniqueRewardControls(rewardControls, projectedEntry.rewardControls);
      appendUniqueWorkspaceNodes(nodes, [entry]);
    }
  }
  if (source.entryRoom !== undefined && entry === undefined) {
    throw new StructuredWorkspaceProjectionContractError(
      `${plan.biomeKey} has an evaluated entry without an authored start`,
    );
  }
  const projectAuthoredExitDecision = (decision: ExitDecision): void => {
    const owner = createExitDecisionAddress(biome, decision.source);
    const evaluated = source.evaluatedBatch(owner);
    const assembly: WorkspaceDecisionAssembly =
      evaluated === undefined
        ? assembleWorkspaceDecision({
            assembleOccurrence,
            catalog,
            decision: decision as WorkspaceAuthoredBatchDecision,
            kind: 'batch',
            markerDestinations,
            persistence: 'authored',
            source,
          })
        : assembleWorkspaceDecision({
            assembleOccurrence,
            catalog,
            decision: decision as WorkspaceAuthoredBatchDecision,
            evaluated,
            kind: 'batch',
            markerDestinations,
            persistence: 'authored',
            source,
          });
    appendDecisionAssembly(
      assembly,
      nodes,
      batchInteractionRequirements,
      occurrenceInteractionRequirements,
      roomControls,
      rewardControls,
    );
  };
  // Hub-owned handoffs remain after the persistent board, even if the authored
  // topology serializes them elsewhere.
  for (const decision of source.exitDecisions) {
    if (decision.source.kind === 'hubDecision') continue;
    projectAuthoredExitDecision(decision);
  }
  if (layout.progression.kind === 'hub') {
    const descriptor = layout.progression;
    const hub = source.hubDecision(descriptor.hubKey);
    const owner = createHubDecisionAddress(biome, descriptor.hubKey);
    const sharedHubInput = {
      assembleOccurrence,
      biome,
      catalog,
      descriptor,
      ...(fountainRarityAssessment === undefined ? {} : { fountainRarityAssessment }),
      markerDestinations,
      ...(nextHubVisitIndex === undefined ? {} : { nextVisitIndex: nextHubVisitIndex }),
      source,
      topology: plan.topology,
    };
    if (hub !== undefined) {
      const evaluated = source.evaluatedHub(owner);
      const assembly =
        evaluated === undefined
          ? assembleWorkspaceHub({ ...sharedHubInput, hub })
          : assembleWorkspaceHub({ ...sharedHubInput, evaluated, hub });
      appendHubAssembly(
        assembly,
        nodes,
        hubInteractionRequirements,
        occurrenceInteractionRequirements,
        roomControls,
        rewardControls,
      );
    }
  }
  for (const decision of source.exitDecisions) {
    if (decision.source.kind !== 'hubDecision') continue;
    projectAuthoredExitDecision(decision);
  }
  attachHubVisitPlanEnds(nodes, source.planEndRelation);
  if (frontier?.kind === 'exitDecision' && frontier.owner.source.kind === 'hubDecision') {
    markerDestinations.setHubTab([frontier.marker], 'timeline');
  }
  // A room's doors live on its Timeline: their leaves on the Doors open row,
  // the selection on the exit row, and the presses as Timeline rows.
  const doorsTimelineTab = (occurrenceId: string) => {
    const workbench = nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }> =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === occurrenceId,
    );
    if (workbench === undefined) {
      throw new StructuredWorkspaceProjectionContractError(
        `${occurrenceId} doors have no source room workbench`,
      );
    }
    return workspaceDoorsTimelineTab(workbench.room.workbench);
  };
  const routeDoorsToTimeline = (batch: WorkspaceDecisionBatchNode): void => {
    if (batch.source.kind !== 'occurrence') return;
    const tab = doorsTimelineTab(batch.source.occurrenceId);
    markerDestinations.setTimelineDoors(
      workspaceDecisionOwnedMarkers(batch).filter((marker) => marker !== batch.selection),
      tab,
      'doorsOpen',
    );
    markerDestinations.setTimelineDoors([batch.selection], tab, 'leave');
    if (batch.rerolls !== undefined)
      markerDestinations.setRoomTab(
        batch.rerolls.rows.map((row) => row.marker),
        tab,
      );
  };
  for (const node of nodes) {
    if (
      node.kind === 'ordinaryBatch' ||
      node.kind === 'mixedBatch' ||
      node.kind === 'takeoverBatch'
    )
      routeDoorsToTimeline(node);
  }
  const frontierSeed = enrichFrontierPredecessor(frontier, Object.freeze([...nodes]));
  let resolvedFrontier: WorkspaceAuthoringFrontier | null;
  if (frontierSeed?.kind === 'exitDecision') {
    const progression = normalDecisionProgressionForLayout(layout);
    if (progression === undefined || frontierSeed.owner.source.kind !== 'occurrence') {
      resolvedFrontier = frontierSeed;
    } else {
      const sourceOccurrence = source.occurrence(frontierSeed.owner.source.occurrenceId);
      if (sourceOccurrence === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${semanticAddressKey(frontierSeed.owner)} has no source occurrence`,
        );
      }
      const sourceRoom = requireWorkspaceRoom(catalog, sourceOccurrence.gameName);
      const provisionalDecision = createInitialExitDecision(
        progression,
        frontierSeed.owner.source,
        sourceRoom.mode.kind === 'authored' ? sourceRoom.mode.templateKey : undefined,
      ) as WorkspaceAuthoredBatchDecision;
      const provisional = assembleWorkspaceDecision({
        assembleOccurrence,
        catalog,
        decision: provisionalDecision,
        kind: 'batch',
        markerDestinations,
        persistence: 'uncommitted',
        source,
      });
      appendUniqueBatchInteractionRequirements(
        batchInteractionRequirements,
        provisional.batchInteractionRequirements,
      );
      appendUniqueRoomControls(roomControls, provisional.roomControls);
      const sourceNodeKey = `occurrence:${semanticAddressKey(
        createOccurrenceAddress(biome, sourceOccurrence.occurrenceId),
      )}`;
      markerDestinations.redirect(workspaceDecisionOwnedMarkers(provisional.batch), sourceNodeKey);
      routeDoorsToTimeline(provisional.batch);
      resolvedFrontier = Object.freeze({
        ...frontierSeed,
        provisionalBatch: provisional.batch,
      });
    }
  } else {
    resolvedFrontier = frontierSeed;
  }
  /** The door a room is left through without a batch: its one exit. */
  const singleExit = (
    sourceOccurrence: RoomOccurrence,
    destinationGameName: string | undefined,
  ) => {
    const doorsOpen = source.runState(
      createRoomRunStateCheckpointAddress(
        createOccurrenceAddress(biome, sourceOccurrence.occurrenceId),
        { kind: 'beforeRoomExit' },
      ),
    );
    return singleExitDoor(catalog, {
      routeKey: biome.routeKey,
      sourceGameName: sourceOccurrence.gameName,
      destinationGameName,
      rewardsHidden:
        doorsOpen?.availability === 'available' &&
        runStateHidesDoorRewards(catalog, doorsOpen.snapshot),
    });
  };
  const outgoingStatuses = new Map(
    (plan.topology?.occurrences ?? []).map((occurrence) => [
      occurrence.occurrenceId,
      source.outgoingStatus(occurrence.occurrenceId),
    ]),
  );
  // Each linked room and the room whose linked door leads into it.
  const linkedDoorSources = new Map<OccurrenceId, RoomOccurrence>();
  for (const occurrence of plan.topology?.occurrences ?? []) {
    const status = outgoingStatuses.get(occurrence.occurrenceId);
    if (status?.kind === 'linkedDoor')
      linkedDoorSources.set(status.door.targetOccurrenceId, occurrence);
  }
  // The linked rooms in walk order: each chain from its first source, door by door.
  const linkedRoomIds: OccurrenceId[] = [];
  for (const head of linkedDoorSources.values()) {
    if (linkedDoorSources.has(head.occurrenceId)) continue;
    for (
      let status = outgoingStatuses.get(head.occurrenceId);
      status?.kind === 'linkedDoor' && !linkedRoomIds.includes(status.door.targetOccurrenceId);
      status = outgoingStatuses.get(status.door.targetOccurrenceId)
    )
      linkedRoomIds.push(status.door.targetOccurrenceId);
  }
  // A linked room is an ordinary room stop, entered through its linked door.
  const linkedRooms = Object.freeze(
    linkedRoomIds.flatMap((occurrenceId) => {
      const occurrence = source.occurrence(occurrenceId);
      const linkedFrom = linkedDoorSources.get(occurrenceId);
      if (occurrence === undefined || linkedFrom === undefined) return [];
      const projected = assembleOccurrence(Object.freeze({ occurrence }));
      appendUniqueOccurrenceInteractionRequirements(
        occurrenceInteractionRequirements,
        projected.occurrenceInteractionRequirements,
      );
      appendUniqueRoomControls(roomControls, projected.roomControls);
      appendUniqueRewardControls(rewardControls, projected.rewardControls);
      // The linked door into the room, as a batch door: its rewards and preview.
      const exit = singleExit(linkedFrom, occurrence.gameName);
      const node = Object.freeze({
        ...projected.node,
        incomingDoor: projectWorkspaceDoorContract(
          projected.node.room,
          exit?.exitType,
          'visible',
          exit?.preview,
        ),
      });
      appendUniqueWorkspaceNodes(nodes, [node]);
      return [node];
    }),
  );
  /**
   * A linked door as a one-door batch: its doors' owner and its pool, opened on
   * the source room's Doors open row. The engine's door store product says
   * whether the door rolls an authored store; a door into a Boss that pins or
   * ignores its store shows that as a decided pool with its note.
   */
  const linkedDoorOutgoing = (
    occurrence: RoomOccurrence,
    carriedStoreKey: string | undefined,
    door: WorkspaceDoorContract,
  ): WorkspaceOccurrenceStageOutgoing => {
    const decisionSource = Object.freeze({
      kind: 'occurrence' as const,
      occurrenceId: occurrence.occurrenceId,
    });
    const owner = createExitDecisionAddress(biome, decisionSource);
    const sourceNodeKey = `occurrence:${semanticAddressKey(
      createOccurrenceAddress(biome, occurrence.occurrenceId),
    )}`;
    const workbench = nodes.find(
      (node): node is WorkspaceOccurrenceWorkbenchNode =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === occurrence.occurrenceId,
    );
    const marker = markerDestinations.marker(owner);
    const routeToDoors = (markers: readonly WorkspaceMarker[]): void => {
      markerDestinations.redirect(markers, sourceNodeKey);
      if (workbench !== undefined)
        markerDestinations.setTimelineDoors(
          markers,
          workspaceDoorsTimelineTab(workbench.room.workbench),
          'doorsOpen',
        );
    };
    routeToDoors([marker]);
    const shared = { kind: 'linkedDoor' as const, owner, marker, door };
    const store =
      plan.topology === null
        ? undefined
        : doorRewardStoreForSource(catalog, layout, plan.topology, decisionSource);
    if (store !== undefined) {
      if (store.storeKeys.length === 0) return Object.freeze({ ...shared, notes: [] });
      const address = createBatchRewardStoreAddress(biome, decisionSource);
      const rewardStore = markerDestinations.marker(address);
      routeToDoors([rewardStore]);
      appendUniqueBatchInteractionRequirements(batchInteractionRequirements, [
        Object.freeze({
          kind: 'batchControls' as const,
          owner,
          persistence: 'authored' as const,
          rewardStore: Object.freeze({
            owner: address,
            ...(store.selected === undefined ? {} : { selected: store.selected }),
            storeChoices: Object.freeze(
              store.storeKeys.map((value) =>
                Object.freeze({ label: workspaceRewardStoreLabel(value), value }),
              ),
            ),
          }),
        }),
      ]);
      return Object.freeze({
        ...shared,
        notes: Object.freeze([]),
        rewardPool: Object.freeze({}),
        rewardStore,
        rewardStoreLabel: 'Reward Pool',
      });
    }
    const target = requireWorkspaceRoom(catalog, door.room.gameName);
    if (target.kind !== 'Boss') return Object.freeze({ ...shared, notes: Object.freeze([]) });
    const history = target.enteredRewardStoreHistory;
    switch (history.kind) {
      case 'fixed':
        return Object.freeze({
          ...shared,
          notes: Object.freeze([
            Object.freeze({ target: 'pool' as const, text: 'Fixed for this boss' }),
          ]),
          rewardPool: Object.freeze({
            inherited: Object.freeze({
              label: workspaceRewardStoreLabel(history.storeKey),
              storeKey: history.storeKey,
            }),
          }),
        });
      case 'none':
        return Object.freeze({
          ...shared,
          notes: Object.freeze([
            Object.freeze({ target: 'effective' as const, text: 'Ignored for this boss' }),
          ]),
          rewardPool: Object.freeze({
            effective: Object.freeze({ label: 'None' }),
            ...(carriedStoreKey === undefined
              ? {}
              : {
                  inherited: Object.freeze({
                    label: workspaceRewardStoreLabel(carriedStoreKey),
                    storeKey: carriedStoreKey,
                  }),
                }),
          }),
        });
      case 'resolvedOffer':
        return Object.freeze({ ...shared, notes: Object.freeze([]) });
    }
  };
  const occurrenceOutgoing = new Map<OccurrenceId, WorkspaceOccurrenceStageOutgoing>();
  for (const occurrence of plan.topology?.occurrences ?? []) {
    const status = outgoingStatuses.get(occurrence.occurrenceId);
    if (status === undefined) continue;
    switch (status.kind) {
      case 'authoredDecision':
        // Presentation binds the exact decision node after node titles are finalized.
        occurrenceOutgoing.set(
          occurrence.occurrenceId,
          Object.freeze({
            kind: 'authoredDecision' as const,
            decisionNodeKey: semanticAddressKey(status.owner),
          }),
        );
        break;
      case 'frontier': {
        if (
          resolvedFrontier?.kind !== 'exitDecision' ||
          semanticAddressKey(resolvedFrontier.owner) !== semanticAddressKey(status.owner)
        ) {
          throw new StructuredWorkspaceProjectionContractError(
            `${semanticAddressKey(status.owner)} engine frontier has no matching workspace frontier`,
          );
        }
        occurrenceOutgoing.set(
          occurrence.occurrenceId,
          Object.freeze({ kind: 'frontier' as const, frontier: resolvedFrontier }),
        );
        break;
      }
      case 'blockedOrUnentered':
        // The plan's end room needs no doors: nothing past it is planned.
        if (source.planEndRelation(occurrence.occurrenceId) === 'end') {
          occurrenceOutgoing.set(
            occurrence.occurrenceId,
            Object.freeze({
              kind: 'planEnd' as const,
              marker: markerDestinations.marker(status.owner),
            }),
          );
          break;
        }
        occurrenceOutgoing.set(
          occurrence.occurrenceId,
          Object.freeze({
            kind: 'blockedOrUnentered' as const,
            marker: markerDestinations.marker(status.owner),
            unentered: status.reason === 'unentered',
            message:
              status.reason === 'unentered'
                ? 'Enter this room before authoring its outgoing doors.'
                : 'This room is not the current outgoing authoring frontier.',
          }),
        );
        break;
      case 'topologyOwned': {
        // A Pre-Hub is the Hub's source: it is left into the Hub.
        const hubOwner =
          status.owner.kind === 'hubDecision' &&
          layout.progression.kind === 'hub' &&
          (plan.topology?.decisions ?? []).some(
            (decision) =>
              decision.kind === 'hub' && decision.source.occurrenceId === occurrence.occurrenceId,
          )
            ? status.owner
            : undefined;
        const hubEntryDoor =
          hubOwner === undefined || layout.progression.kind !== 'hub'
            ? undefined
            : singleExit(occurrence, layout.progression.terminal.roomGameName);
        const hubEntry =
          hubOwner === undefined
            ? undefined
            : Object.freeze({
                hub: hubOwner,
                ...(hubEntryDoor === undefined ? {} : { exitType: hubEntryDoor.exitType }),
                ...(hubEntryDoor?.preview === undefined ? {} : { preview: hubEntryDoor.preview }),
              });
        occurrenceOutgoing.set(
          occurrence.occurrenceId,
          Object.freeze({
            kind: 'topologyOwned' as const,
            ...(hubEntry === undefined ? {} : { hubEntry }),
            marker: markerDestinations.marker(status.owner),
            notes: Object.freeze([
              ...(occurrence.phantomExit === undefined
                ? []
                : [
                    Object.freeze({
                      target: 'hiddenDoor' as const,
                      text: 'Its room and reward are drawn when the doors first unlock, before any side door.',
                    }),
                  ]),
            ]),
          }),
        );
        break;
      }
      case 'terminal':
        occurrenceOutgoing.set(
          occurrence.occurrenceId,
          Object.freeze({
            kind: 'terminal' as const,
            label: 'No physical outgoing door before biome completion.',
            marker: markerDestinations.marker(status.owner),
          }),
        );
        break;
      case 'linkedDoor': {
        const door = linkedRooms.find(
          (node) => node.room.occurrenceId === status.door.targetOccurrenceId,
        )?.incomingDoor;
        if (door === undefined) {
          throw new StructuredWorkspaceProjectionContractError(
            `${occurrence.occurrenceId} linked door has no linked room`,
          );
        }
        occurrenceOutgoing.set(
          occurrence.occurrenceId,
          linkedDoorOutgoing(occurrence, status.door.rewardStoreKey, door),
        );
        break;
      }
      case 'fixedRoom': {
        const destination = (() => {
          const targetStatus = status.target;
          switch (targetStatus.kind) {
            case 'nextBiomeIntro': {
              const exit = singleExit(occurrence, targetStatus.startRoomGameName);
              const preview = exit?.preview;
              return Object.freeze({
                kind: 'biome' as const,
                biomeKey: targetStatus.biomeKey,
                label: catalog.biomes.byKey[targetStatus.biomeKey]?.label ?? targetStatus.biomeKey,
                ...(exit === undefined ? {} : { exitType: exit.exitType }),
                ...(preview === undefined ? {} : { preview }),
              });
            }
            case 'routeBoundary':
              return Object.freeze({
                kind: 'complete' as const,
                message: 'The run is complete — congratulations.',
              });
          }
        })();
        occurrenceOutgoing.set(
          occurrence.occurrenceId,
          Object.freeze({
            kind: 'fixedRoom' as const,
            destination,
            marker: markerDestinations.marker(status.owner),
          }),
        );
        break;
      }
    }
  }
  const completedNodes = Object.freeze([...nodes]);
  const structuralNodes = completedNodes;
  const echoKeepsakeReplaySelection = createEchoKeepsakeReplayAddress(biome);
  const echoKeepsakeReplayAddresses = [
    createKeepsakeEquipResultAddress(echoKeepsakeReplaySelection, 'transcendentEmbryo'),
    createKeepsakeEquipResultAddress(echoKeepsakeReplaySelection, 'experimentalHammer'),
  ] as const;
  const echoKeepsakeReplayAddress = echoKeepsakeReplayAddresses.find((address) =>
    keepsakeEquipResultSupported(address),
  );
  const echoKeepsakeReplay =
    echoKeepsakeReplayAddress !== undefined &&
    keepsakeEquipResultSupported(echoKeepsakeReplayAddress)
      ? Object.freeze({
          address: echoKeepsakeReplayAddress,
          marker: markerDestinations.marker(echoKeepsakeReplayAddress),
        })
      : undefined;
  // The biome's settings sit on its entry room's Overview, where their findings land.
  if (entry !== undefined && fields.length > 0) {
    markerDestinations.redirect(
      fields.map((field) => field.marker),
      entry.key,
    );
    markerDestinations.setRoomTab(
      fields.map((field) => field.marker),
      'overview',
    );
  }
  if (echoKeepsakeReplay !== undefined && entry !== undefined) {
    markerDestinations.redirect([echoKeepsakeReplay.marker], entry.key);
    markerDestinations.setRoomTab([echoKeepsakeReplay.marker], 'overview');
  }
  appendUniqueTopologyRemovalInteractionRequirements(
    topologyRemovalInteractionRequirements,
    topologyInteractions.topologyRemovalInteractionRequirements,
  );
  appendUniqueStartInteractionRequirements(
    startInteractionRequirements,
    topologyInteractions.startInteractionRequirements,
  );
  const biomeMarker = markerDestinations.marker(biome, `biome:${biome.routeKey}:${plan.biomeKey}`);
  const runStateLaunchers = new Map<string, WorkspaceRunStateLauncher>();
  const appendRunStateLauncher = (launcher: WorkspaceRunStateLauncher): void => {
    const key = semanticAddressKey(launcher.owner);
    if (runStateLaunchers.has(key)) {
      throw new StructuredWorkspaceProjectionContractError(`${key} has duplicate Run State`);
    }
    runStateLaunchers.set(key, launcher);
  };
  for (const cached of occurrenceAssemblies.values()) {
    for (const launcher of cached.assembly.runStateLaunchers) appendRunStateLauncher(launcher);
  }
  for (const node of completedNodes) {
    if ('runState' in node && node.runState !== undefined) appendRunStateLauncher(node.runState);
  }
  const preliminaryFocusDestinations = markerBuilder.destinations();
  const biomePlanEnd = source.pastPlanEnd
    ? ('pastEnd' as const)
    : (plan.topology?.occurrences ?? []).some(
          (occurrence) => source.planEndRelation(occurrence.occurrenceId) === 'end',
        )
      ? ('end' as const)
      : undefined;
  return Object.freeze({
    biome,
    biomeKey: plan.biomeKey,
    batchInteractionRequirements,
    ...(entry === undefined ? {} : { entry }),
    ...(echoKeepsakeReplay === undefined ? {} : { echoKeepsakeReplay }),
    fields,
    frontier: resolvedFrontier,
    hubInteractionRequirements,
    label: catalog.biomes.byKey[plan.biomeKey]?.label ?? plan.biomeKey,
    marker: biomeMarker,
    nodes: completedNodes,
    ...(source.walkStopsBefore ? { notReached: true as const } : {}),
    occurrenceInteractionRequirements,
    occurrenceOutgoing,
    ...(biomePlanEnd === undefined ? {} : { planEnd: biomePlanEnd }),
    planEndRelation: source.planEndRelation,
    preliminaryFocusDestinations,
    progressionKind: layout.progression.kind,
    roomControls,
    rewardControls,
    runStateLaunchers,
    source: sourceFor(evaluation),
    startInteractionRequirements,
    status: statusFor(evaluation),
    structuralNodes,
    topologyRemovalInteractionRequirements,
  });
}
