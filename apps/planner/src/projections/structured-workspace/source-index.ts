import { generatedPickupPlacementRepairLabel } from './assembly/occurrence-action-label';
import {
  assessRoomActionPlacements,
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  forfeitOnions,
  timedPickupPlacementForProjectEvaluationAssembly,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import {
  structurallyInvalidGeneratedPickupPlacements,
  roomActionKey,
  createBiomeAddress,
  resolveRoutePosition,
  type ResolvedRoutePosition,
  createEncounterPhaseAddress,
  createExitDecisionAddress,
  createHubDecisionAddress,
  createLocalVisitDecisionAddress,
  createLocalVisitOrderAddress,
  createOccurrenceAddress,
  createHubRunStateCheckpointAddress,
  createRoomRunStateCheckpointAddress,
  routeStartIncomingReward,
  ixionGeneratedChaosOccurrenceKeys,
  additionalExitsForDecision,
  declaredPhysicalExits as resolveDeclaredPhysicalExits,
  selectedExitContinuation,
  semanticAddressKey,
  type AuthoredBiomePlan,
  type BiomeAddress,
  type DeclaredPhysicalExit,
  type ExitDecision,
  type ExitDecisionAddress,
  type ExitDecisionSourceAddress,
  type FountainRarityOutcomeAddress,
  type EncounterPhaseAddress,
  type HubDecision,
  type HubDecisionAddress,
  type HubRoomAddress,
  type OccurrenceId,
  type OccurrenceAddress,
  type ProjectCommand,
  type ProjectDocument,
  type RoomOccurrence,
  type AuthoredRewardState,
  type SemanticAddress,
  type LevelResolutionAddress,
  type AcquisitionSiteAddress,
  type AcquisitionEntryAddress,
  type AcquisitionRoleAddress,
  type ShopOfferAddress,
  type InfernalContractPedestalAddress,
} from '@run-planner/engine/authored-project';
import type { BiomeLayout, Catalog } from '@run-planner/engine/catalog-schema';
import type { ShopSlotAssessment } from '@run-planner/engine/reward-kernel';
import type {
  BiomeCompletenessResult,
  CanonicalAdditionalContinuation,
  CanonicalAuthoredRoom,
  CanonicalBatch,
  CanonicalBiome,
  CanonicalDecision,
  CanonicalHubDecision,
  CanonicalHubTarget,
  CanonicalHubVisit,
  CanonicalLocalVisitRoom,
  EncounterPhaseSequenceStatus,
  FigLeafPhaseCandidateSupport,
  GorgonPhaseCandidateSupport,
  CanonicalTarget,
  MaterializedBiomePrefix,
  ProjectBiomeEvaluation,
  ProjectEvaluation,
  SemanticFinding,
  RunStateAvailability,
  RunStateOwner,
  RunStateSnapshot,
  SelectedLevelResolutionAssessment,
  OccurrenceOutgoingStatus,
  RouteResourceTargets,
  AcquisitionConversionCandidateCapability,
  AssessmentIssue,
  PlanEndAvailability,
  AuthoringReadiness,
} from '@run-planner/engine/simulation';
import {
  evaluateBiomeCompleteness,
  evaluateOccurrenceOutgoingStatus,
  hubBoardDrawPositions,
  materializedBiomePrefixCoveragePoint,
  routeResourceTargets,
} from '@run-planner/engine/simulation';

import { StructuredWorkspaceProjectionContractError } from './contract';

/** A site's derived entries, each due delivery or clocked drop with the engine's placement command. */
export function workspaceDerivedAcquisitionEntries(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  site: AcquisitionSiteAddress,
) {
  return derivedAcquisitionEntriesForProjectEvaluationAssembly(assembly, site).map((entry) => {
    if (entry.reference === undefined) return entry;
    const placement = timedPickupPlacementForProjectEvaluationAssembly(
      catalog,
      assembly,
      entry.address,
    );
    return placement === undefined ? entry : Object.freeze({ ...entry, placement });
  });
}
import { compareAuthoredTargetsInPhysicalOrder, compareCodeUnitStrings } from './assembly/ordering';

export interface WorkspaceEvaluatedBatchOverlay {
  readonly batch: CanonicalBatch;
  readonly partial: boolean;
}

/** Where the walk stopped inside the room an assessment blocks in, as the engine publishes it. */
export interface WorkspaceRoomStop {
  readonly kind: 'overview' | 'timeline' | 'exit';
  /** The index of the room's lifecycle Timeline entry the walk stopped at; later entries are unreached. */
  readonly entryIndex: number;
  /** `entry`: the walk reached that entry and blocks on its own contact; `before`: it did not. */
  readonly at: 'entry' | 'before';
  /** An Overview stop that waits only for a required pickup placed before the first fight. */
  readonly placement?: true;
}

export interface WorkspaceBiomeSource {
  readonly structuralPlacementRepairs: (
    owner: OccurrenceAddress,
    order: readonly import('@run-planner/engine/authored-project').RoomActionReference[],
  ) => readonly import('./contracts/timeline').WorkspaceGeneratedPickupPlacementRepair[];
  readonly roomActionPlacementRoster: (
    owner: OccurrenceAddress,
    roster: import('@run-planner/engine/simulation').RoomActionRoster,
  ) => import('@run-planner/engine/simulation').RoomActionRoster;
  readonly configuredRivalsRank: number;
  readonly routePosition: ResolvedRoutePosition;
  /** The route-owned start offer composed with this entry's occurrence-owned acquisition payload. */
  readonly startingReward?: AuthoredRewardState | null;
  readonly biome: BiomeAddress;
  readonly completeness: BiomeCompletenessResult;
  readonly entryRoom?: CanonicalAuthoredRoom;
  /** Exact engine preparation status; absent means the phase is not covered. */
  readonly encounterPhaseStatus: (
    phase: EncounterPhaseAddress,
  ) => EncounterPhaseSequenceStatus | undefined;
  readonly preparedEncounterDefinitionKeys: (
    occurrenceId: OccurrenceId,
  ) => Readonly<Record<string, string>>;
  readonly figLeafSupport: (
    phase: EncounterPhaseAddress,
  ) => FigLeafPhaseCandidateSupport | undefined;
  /** Exact engine-published reached/pending Gorgon capability. */
  readonly gorgonSupport: (phase: EncounterPhaseAddress) => GorgonPhaseCandidateSupport | undefined;
  readonly evaluation: ProjectBiomeEvaluation | undefined;
  /** Sole route assessment issue, retained separately from detailed findings. */
  readonly assessmentIssue?: AssessmentIssue;
  readonly exitDecisions: readonly ExitDecision[];
  readonly findings: readonly SemanticFinding[];
  readonly layout: BiomeLayout;
  readonly plan: AuthoredBiomePlan;
  readonly evaluatedBatch: (
    owner: ExitDecisionAddress,
  ) => WorkspaceEvaluatedBatchOverlay | undefined;
  readonly evaluatedAdditional: (
    owner: ExitDecisionAddress,
  ) => readonly CanonicalAdditionalContinuation[];
  readonly evaluatedHub: (owner: HubDecisionAddress) => CanonicalHubDecision | undefined;
  readonly exitDecision: (source: ExitDecisionSourceAddress) => ExitDecision | undefined;
  readonly findingsFor: (owner: SemanticAddress) => readonly SemanticFinding[];
  readonly hubDecision: (hubKey: string) => HubDecision | undefined;
  readonly isAssessed: (owner: SemanticAddress) => boolean;
  /** Engine-published Timeline rows of the product a room's assessment stops at. */
  readonly blockingRowKeys: (owner: OccurrenceAddress) => ReadonlySet<string> | undefined;
  /** Where the walk stopped inside this room, when the assessment blocks in it. */
  readonly roomStop: (owner: OccurrenceAddress) => WorkspaceRoomStop | undefined;
  /**
   * Whether a room or Hub lies before the walk's stop: false only where the walk stops
   * earlier in the route and never entered it.
   */
  readonly walkReached: (room: OccurrenceAddress | HubRoomAddress) => boolean;
  /** The walk stops in an earlier biome, before this one starts. */
  readonly walkStopsBefore: boolean;
  /** Exact engine-reached trait child coverage; authored dormant children stay retained. */
  readonly isActiveTraitOffer: (
    owner: import('@run-planner/engine/authored-project').TraitOfferAddress,
  ) => boolean;
  readonly isActiveInventoryOffer: (
    owner: ShopOfferAddress | InfernalContractPedestalAddress,
  ) => boolean;
  /** Engine-owned reached standing of one declared Shop slot. */
  readonly shopOfferAssessment: (owner: ShopOfferAddress) => ShopSlotAssessment | undefined;
  /** The simulation's settlement of one hidden door; undefined while its unlock is unreached. */
  readonly phantomExitSettlement: (
    owner: import('@run-planner/engine/authored-project').PhantomExitAddress,
  ) => import('@run-planner/engine/simulation').PhantomExitSettlement | undefined;
  /** One reroll surface at its append point; undefined while unreached. */
  readonly rerollSurface: (
    surface: import('@run-planner/engine/authored-project').RerollSurface,
  ) => import('@run-planner/engine/simulation').RerollSurfaceSettlement | undefined;
  /** One Hub's reached stays with their boards, and what each door offers onward. */
  readonly hubStays: (
    hub: HubDecisionAddress,
  ) => import('@run-planner/engine/simulation').HubStays | undefined;
  /** Each declared slot of one Hub board, its open doors with their reward draw position. */
  readonly hubBoardDrawPositions: (
    hub: HubDecisionAddress,
  ) => readonly import('@run-planner/engine/simulation').HubBoardSlotDraw[] | undefined;
  /** Whether a new press or Well or Pool reroll fits the run's reroll pool. */
  readonly rerollSpendAllowance: (
    spend: Exclude<
      import('@run-planner/engine/simulation').RerollSpend,
      import('@run-planner/engine/simulation').ScreenRerollSpend
    >,
  ) => import('@run-planner/engine/simulation').RerollSpendAllowance;
  /** A screen's next reroll and how far the pool at its point takes it. */
  readonly screenRerollAllowance: (
    spend: import('@run-planner/engine/simulation').ScreenRerollSpend,
  ) => import('@run-planner/engine/simulation').ScreenRerollAllowance;
  /** What can be done with a room's Shop, Shrine and Pedestal; undefined while unreached. */
  readonly roomObjectInteractions: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomObjectInteractions | undefined;
  /** A room's challenge switch anchors and the objects on them; undefined for an unknown room. */
  readonly roomAnchorSlots: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomAnchorSlots | undefined;
  /** A room's settled flip and entry with their choices; undefined while unreached. */
  readonly roomLayout: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomLayoutAuthoring | undefined;
  /** Where an authored Chaos gate spawns as stored, with the points it can take. */
  readonly chaosGatePosition: (
    gate: import('@run-planner/engine/authored-project').AdditionalExitAddress,
  ) => import('@run-planner/engine/simulation').ChaosGatePositionAuthoring | undefined;
  /** The loot a room spawns on its own, by moment and source action; undefined while unentered. */
  readonly spawnedLoot: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomSpawnedLoot | undefined;
  /** What is live at each gap of a reached room's actions; undefined while unreached. */
  readonly roomLive: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').LiveRoom | undefined;
  /** Where each live thing of a reached room stands, gap by gap; asked only for a shown map. */
  readonly roomLiveMap: (
    live: import('@run-planner/engine/simulation').LiveRoom,
  ) => import('@run-planner/engine/simulation').LiveRoomMap | undefined;
  /** What is live at one position with the results each verb settles with; asked when a verb menu opens. */
  readonly roomLiveAt: (
    position: import('@run-planner/engine/simulation').LivePosition,
  ) => import('@run-planner/engine/simulation').LiveGap | undefined;
  /**
   * What a purchase not yet made would cost at one gap of a room, with the gold held there;
   * undefined where it buys nothing, its price is unknown or its quote fails.
   */
  readonly roomPurchaseQuote: (
    occurrence: OccurrenceAddress,
    gap: number,
    reference: import('@run-planner/engine/authored-project').RoomActionReference,
  ) => import('@run-planner/engine/simulation').LivePurchaseQuote | undefined;
  /** Reset from here for each entry of a room's lifecycle Timeline; undefined while unentered. */
  readonly roomActionResets: (
    occurrence: OccurrenceAddress,
  ) =>
    | readonly (Extract<ProjectCommand, { readonly kind: 'ResetRoomActionsAfter' }> | undefined)[]
    | undefined;
  /** Each phase's Encounter outcome that hosts a choice; undefined while unentered. */
  readonly encounterOutcomes: (
    occurrence: OccurrenceAddress,
  ) => readonly import('@run-planner/engine/simulation').EncounterOutcome[] | undefined;
  /** The verb and subject of each action of a room the evaluation holds. */
  readonly roomActionPhrases: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomActionPhrases | undefined;
  /** The verb and subject of each action of a Hub the evaluation holds, in stay order. */
  readonly hubActionPhrases: (
    hub: HubDecisionAddress,
  ) => readonly import('@run-planner/engine/simulation').HubActionPhrase[] | undefined;
  readonly levelResolutionAssessment: (
    owner: LevelResolutionAddress,
  ) => SelectedLevelResolutionAssessment | undefined;
  /** Exact engine materialization for one reached acquisition role. */
  readonly acquisitionConversionCandidate: (
    owner: AcquisitionRoleAddress,
  ) => AcquisitionConversionCandidateCapability | undefined;
  /** Exact post-encounter Pool generation assessment for one fixed Postboss room. */
  readonly purgingPoolAssessment: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').PurgingPoolCandidateCapability | undefined;
  readonly hermesShrineAssessment: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').HermesShrineCandidateCapability | undefined;
  readonly stygianWellAssessment: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').StygianWellCandidateCapability | undefined;
  /** Purchase prices and the gold held of the evaluated project. */
  readonly gold: import('@run-planner/engine/simulation').GoldLedger | undefined;
  readonly chaosAssessment: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').ChaosCandidateCapability | undefined;
  readonly chaosGateForced: (owner: OccurrenceAddress) => boolean;
  readonly zagreusContractAssessment: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').ZagreusContractCandidateCapability | undefined;
  readonly steadyGrowthOutcomes: readonly import('@run-planner/engine/simulation').BiomeRewardSimulation['steadyGrowthOutcomes'][number][];
  /** The game's Onion on doors, Fields cages and wheel offers, from the walk's Forfeit previews. */
  readonly forfeitOnions: import('@run-planner/engine/simulation').ForfeitOnions;
  readonly transcendentEmbryoOutcomes: readonly import('@run-planner/engine/simulation').BiomeRewardSimulation['transcendentEmbryoOutcomes'][number][];
  /** The settled Phial target of one reached fountain use, with its rarity before and after. */
  readonly fountainRarityOutcome: (
    address: FountainRarityOutcomeAddress,
  ) =>
    | import('@run-planner/engine/simulation').BiomeRewardSimulation['fountainRarityOutcomes'][number]
    | undefined;
  readonly occurrence: (occurrenceId: OccurrenceId) => RoomOccurrence | undefined;
  /** Closed engine-owned outgoing state for one exact retained occurrence. */
  readonly outgoingStatus: (occurrenceId: OccurrenceId) => OccurrenceOutgoingStatus;
  /** Exact engine-retained room whose own action currently blocks assessment. */
  readonly blockedOccurrenceRoom: (occurrenceId: OccurrenceId) => CanonicalAuthoredRoom | undefined;
  readonly derivedAcquisitionEntries: (site: AcquisitionSiteAddress) => readonly {
    readonly address: AcquisitionEntryAddress;
    readonly kind:
      | 'echoDoubleShopReward'
      | 'echoLastReward'
      | 'hermesShrineDelivery'
      | 'clockedTraitPickup'
      | 'acquisitionResolvedReward'
      | 'travelDealRefill';
    readonly sourceOfferKey?: string;
    readonly slotIndex?: number;
    readonly rewardTypes?: readonly string[];
    readonly fixedReward?: import('@run-planner/engine/authored-project').AuthoredRewardState;
    readonly producerLifecycleKey?: string;
    /** The row that places a due delivery or clocked drop, and how the editor names its timing. */
    readonly reference?: import('@run-planner/engine/authored-project').RoomActionReference;
    readonly label?: import('@run-planner/engine/simulation').RoomActionRowLabel;
    /** A due delivery's or clocked drop's phase on the Timeline, as its placed row's. */
    readonly phaseKey?: string;
    /** The command placing a due delivery or clocked drop where it is live. */
    readonly placement?: import('@run-planner/engine/simulation').TimedPickupPlacementCommand;
    readonly participation?: 'required' | 'optional';
    readonly retainedSourceMismatch?: boolean;
    readonly eligibleSourceOfferKeys?: readonly string[];
    readonly sourceOfferGeneration?: import('@run-planner/engine/authored-project').ShopOfferGeneration;
  }[];
  readonly runState: (owner: RunStateOwner) =>
    | { readonly availability: 'available'; readonly snapshot: RunStateSnapshot }
    | {
        readonly availability: 'unavailable';
        readonly reason?: RunStateAvailability['reason'];
      }
    | undefined;
  readonly resourceAuthoring: WorkspaceResourceAuthoring;
  /**
   * Any authored room of the route: its game room, and its run depth (its
   * Location) on entry where the plan reaches it. Undefined for an unknown room.
   */
  readonly roomLocation: (
    room: OccurrenceAddress,
  ) => { readonly gameName: string; readonly runDepth?: number } | undefined;
  /** The Hub's run depth (its Location) on its first entry, where the plan reaches it. */
  readonly hubRunDepth: (hub: HubRoomAddress) => number | undefined;
  /** Where a room stands against the plan's end: the end room, or a room past it. */
  readonly planEndRelation: (occurrenceId: OccurrenceId) => WorkspacePlanEndRelation | undefined;
  /** The whole biome lies after the biome the plan ends in. */
  readonly pastPlanEnd: boolean;
  /** Whether an authoring owner lies past the plan's end, as the engine locks it. */
  readonly pastPlanEndAt: (owner: SemanticAddress) => boolean;
  /** Whether the plan can end after a room; undefined when the engine query is not bound. */
  readonly planEndAvailability: (occurrenceId: OccurrenceId) => PlanEndAvailability | undefined;
}

/** The route's authored resource targets beside the engine's query over the walk. */
export interface WorkspaceResourceAuthoring extends RouteResourceTargets {
  readonly placements: ProjectDocument['route']['resourcePlacements'];
}

/** `end`: the plan ends after this room; `pastEnd`: the room lies past that end. */
export type WorkspacePlanEndRelation = 'end' | 'pastEnd';

/** The route's plan end as the evaluation applied it, shared by every biome source. */
interface WorkspaceRoutePlanEndSource {
  /** The settled end room; absent while no end applies or it is off the selected path. */
  readonly endRoom?: OccurrenceAddress;
  readonly afterPlanEnd: ReadonlySet<string>;
  readonly availability: (room: OccurrenceAddress) => PlanEndAvailability | undefined;
  readonly readiness: (owner: SemanticAddress) => AuthoringReadiness;
}

export interface WorkspaceRouteSource {
  readonly biomes: readonly WorkspaceBiomeSource[];
  readonly evaluation: ProjectEvaluation['route'] | undefined;
  readonly resourceAuthoring: WorkspaceResourceAuthoring;
  readonly roomLocation: WorkspaceBiomeSource['roomLocation'];
  readonly routeKey: string;
}

export interface WorkspaceProjectSourceIndex {
  readonly route: WorkspaceRouteSource;
}

/**
 * Application-local mapping from engine-published canonical entities to the
 * semantic owners whose evaluation has actually been reached. It deliberately
 * does not discover addresses by walking object shape: every owner below is
 * either an explicit canonical origin or the engine's declared coverage point.
 */
export interface WorkspaceEvaluatedOwnerCoverage {
  readonly isAssessed: (owner: SemanticAddress) => boolean;
}

interface WorkspaceEvaluatedOwnerCoverageIndex extends WorkspaceEvaluatedOwnerCoverage {
  readonly hasKey: (key: string) => boolean;
}

type WorkspaceHubVisitFrontier = Extract<
  NonNullable<MaterializedBiomePrefix['frontier']>,
  { readonly phase: string }
>;
type WorkspacePrefixEvaluation = Extract<
  ProjectBiomeEvaluation,
  { readonly materializedPrefix: MaterializedBiomePrefix }
>;

function appendOwner(keys: Set<string>, owner: SemanticAddress): void {
  keys.add(semanticAddressKey(owner));
}

function appendAuthoredRoomOwners(keys: Set<string>, room: CanonicalAuthoredRoom): void {
  appendOwner(keys, room.origin);
  const biome = createBiomeAddress(room.origin.routeKey, room.origin.biomeKey);
  for (const phase of room.encounterPhases) {
    appendOwner(
      keys,
      createEncounterPhaseAddress(
        biome,
        { kind: 'occurrence', occurrenceId: room.occurrenceId },
        phase.slotKey,
      ),
    );
  }
  if (room.incomingReward !== undefined) appendOwner(keys, room.incomingReward.origin);
  for (const reward of room.localRewards ?? []) appendOwner(keys, reward.origin);
  for (const reward of room.fieldsOptionalRewards ?? []) appendOwner(keys, reward.origin);
  for (const wheel of room.rewardWheels ?? []) {
    appendOwner(keys, wheel.origin);
    for (const offer of wheel.offers) appendOwner(keys, offer.origin);
  }
  for (const offer of room.entryState?.offers ?? []) {
    appendOwner(keys, offer.offerOrigin);
  }
}

function appendLocalVisitRoomOwners(keys: Set<string>, room: CanonicalLocalVisitRoom): void {
  appendOwner(keys, room.localVisit.origin);
  const biome = createBiomeAddress(room.origin.routeKey, room.origin.biomeKey);
  appendOwner(
    keys,
    createLocalVisitDecisionAddress(
      biome,
      room.localVisit.origin.sourceOccurrenceId,
      room.localVisit.groupKey,
    ),
  );
  appendOwner(
    keys,
    createLocalVisitOrderAddress(
      biome,
      room.localVisit.origin.sourceOccurrenceId,
      room.localVisit.groupKey,
    ),
  );
  appendAuthoredRoomOwners(keys, room);
}

function appendTargetOwners(keys: Set<string>, target: CanonicalTarget): void {
  appendOwner(keys, target.origin);
  appendAuthoredRoomOwners(keys, target.room);
}

function appendAdditionalContinuationOwners(
  keys: Set<string>,
  continuation: CanonicalAdditionalContinuation,
): void {
  appendOwner(keys, continuation.origin);
  appendAuthoredRoomOwners(keys, continuation.room);
}

function appendBatchOwners(keys: Set<string>, batch: CanonicalBatch): void {
  appendOwner(keys, batch.origin);
  appendOwner(keys, batch.parent.origin);
  appendOwner(keys, batch.rewardStore.origin);
  appendOwner(keys, batch.selectedOrigin);
  for (const target of batch.targets) appendTargetOwners(keys, target);
  for (const continuation of batch.additional) {
    appendAdditionalContinuationOwners(keys, continuation);
  }
}

function appendHubTargetOwners(keys: Set<string>, target: CanonicalHubTarget): void {
  appendOwner(keys, target.origin);
  appendAuthoredRoomOwners(keys, target.room);
}

function appendHubVisitOwners(keys: Set<string>, visit: CanonicalHubVisit): void {
  appendOwner(keys, visit.origin);
  appendHubTargetOwners(keys, visit.target);
  for (const local of visit.localSlots) appendLocalVisitRoomOwners(keys, local);
  for (const restore of visit.parentRestores) {
    appendOwner(keys, restore.after);
    appendOwner(keys, restore.room.origin);
  }
  appendOwner(keys, visit.hubRestore.after);
  appendOwner(keys, visit.hubRestore.room.origin);
}

function appendHubOwners(keys: Set<string>, hub: CanonicalHubDecision): void {
  appendOwner(keys, hub.origin);
  appendOwner(keys, hub.room.origin);
  appendOwner(keys, hub.board.origin);
  appendOwner(keys, hub.board.room.origin);
  for (const target of hub.board.targets) appendHubTargetOwners(keys, target);
  for (const visit of hub.visits) appendHubVisitOwners(keys, visit);
}

function appendDecisionOwners(keys: Set<string>, decision: CanonicalDecision): void {
  switch (decision.kind) {
    case 'batch':
      appendBatchOwners(keys, decision);
      return;
    case 'hub':
      appendHubOwners(keys, decision);
      return;
  }
}

function isHubVisitFrontier(
  frontier: MaterializedBiomePrefix['frontier'],
): frontier is WorkspaceHubVisitFrontier {
  return frontier?.kind === 'hubVisit' && 'phase' in frontier;
}

function hasMaterializedPrefix(
  evaluation: ProjectBiomeEvaluation,
): evaluation is WorkspacePrefixEvaluation {
  return 'materializedPrefix' in evaluation;
}

function appendPrefixOwners(
  keys: Set<string>,
  prefix: MaterializedBiomePrefix,
  evaluation: WorkspacePrefixEvaluation,
): void {
  const frontier = prefix.frontier;
  const hubVisitFrontier = isHubVisitFrontier(frontier) ? frontier : undefined;
  const derivedCoverage = materializedBiomePrefixCoveragePoint(prefix);
  if (
    derivedCoverage.checkpoint !== evaluation.coverage.through.checkpoint ||
    semanticAddressKey(derivedCoverage.owner) !==
      semanticAddressKey(evaluation.coverage.through.owner)
  ) {
    throw new StructuredWorkspaceProjectionContractError(
      `${evaluation.biomeKey} assessment prefix extends beyond declared coverage`,
    );
  }

  if (prefix.entryRoom !== undefined) appendAuthoredRoomOwners(keys, prefix.entryRoom);
  for (const decision of prefix.decisions) appendDecisionOwners(keys, decision);
  for (const link of prefix.fixedRoomLinks ?? []) appendAuthoredRoomOwners(keys, link.target);

  if (frontier?.kind === 'exitDecision') {
    appendOwner(keys, frontier.origin);
    appendOwner(keys, frontier.parent.origin);
    appendOwner(keys, frontier.selectedOrigin);
    if (frontier.partialBatch !== undefined) appendBatchOwners(keys, frontier.partialBatch);
    else for (const target of frontier.targets) appendTargetOwners(keys, target);
    for (const continuation of frontier.additional) {
      appendAdditionalContinuationOwners(keys, continuation);
    }
  }
  // A stopped visit has entered its target: the cut publishes it through the stop.
  if (hubVisitFrontier !== undefined) {
    appendOwner(keys, hubVisitFrontier.origin);
    appendHubTargetOwners(keys, hubVisitFrontier.target);
    for (const local of hubVisitFrontier.localSlots) appendLocalVisitRoomOwners(keys, local);
    for (const restore of hubVisitFrontier.parentRestores) {
      appendOwner(keys, restore.after);
      appendOwner(keys, restore.room.origin);
    }
  }

  // The point is the engine's explicit statement of the final covered owner.
  // It also covers an empty frontier whose owner has no canonical child yet.
  appendOwner(keys, evaluation.coverage.through.owner);
}

function createWorkspaceEvaluatedOwnerCoverage(
  evaluation: ProjectBiomeEvaluation | undefined,
): WorkspaceEvaluatedOwnerCoverageIndex {
  const keys = new Set<string>();
  if (evaluation === undefined || evaluation.coverage.kind === 'none') {
    return Object.freeze({
      hasKey: (key: string) => keys.has(key),
      isAssessed: (owner: SemanticAddress) => keys.has(semanticAddressKey(owner)),
    });
  }
  if (evaluation.authoring === 'complete' && evaluation.validity === 'valid') {
    const snapshot = evaluation.snapshot;
    appendAuthoredRoomOwners(keys, snapshot.entryRoom);
    for (const decision of snapshot.decisions) appendDecisionOwners(keys, decision);
    for (const link of snapshot.fixedRoomLinks) appendAuthoredRoomOwners(keys, link.target);
  } else {
    if (!hasMaterializedPrefix(evaluation)) {
      throw new StructuredWorkspaceProjectionContractError(
        `${evaluation.biomeKey} has progressive evaluation without prefix coverage`,
      );
    }
    appendPrefixOwners(
      keys,
      evaluation.assessmentPrefix ?? evaluation.materializedPrefix,
      evaluation,
    );
  }
  return Object.freeze({
    hasKey: (key: string) => keys.has(key),
    isAssessed: (owner: SemanticAddress) => keys.has(semanticAddressKey(owner)),
  });
}

function indexFindings(
  findings: readonly SemanticFinding[],
): ReadonlyMap<string, readonly SemanticFinding[]> {
  const mutable = new Map<string, SemanticFinding[]>();
  for (const finding of findings) {
    const key = semanticAddressKey(finding.origin);
    const values = mutable.get(key);
    if (values === undefined) mutable.set(key, [finding]);
    else values.push(finding);
  }
  return new Map([...mutable].map(([key, value]) => [key, Object.freeze(value)] as const));
}

function assessedMaterialization(
  evaluation: ProjectBiomeEvaluation | undefined,
): CanonicalBiome | MaterializedBiomePrefix | undefined {
  if (evaluation === undefined) return undefined;
  if (evaluation.authoring === 'complete' && evaluation.validity === 'valid') {
    return evaluation.snapshot;
  }
  return hasMaterializedPrefix(evaluation)
    ? (evaluation.assessmentPrefix ?? evaluation.materializedPrefix)
    : undefined;
}

function partialBatchFromPrefix(prefix: MaterializedBiomePrefix): CanonicalBatch | undefined {
  return prefix.frontier?.kind === 'exitDecision' ? prefix.frontier.partialBatch : undefined;
}

interface EvaluatedBiomeOverlay {
  readonly additional: ReadonlyMap<string, readonly CanonicalAdditionalContinuation[]>;
  readonly fixedRooms: ReadonlyMap<OccurrenceId, CanonicalAuthoredRoom>;
  readonly batches: ReadonlyMap<string, WorkspaceEvaluatedBatchOverlay>;
  readonly entryRoom?: CanonicalAuthoredRoom;
  readonly hubs: ReadonlyMap<string, CanonicalHubDecision>;
}

function evaluatedBiomeOverlay(
  snapshot: CanonicalBiome | MaterializedBiomePrefix | undefined,
  coverage: WorkspaceEvaluatedOwnerCoverageIndex,
): EvaluatedBiomeOverlay {
  const additional = new Map<string, readonly CanonicalAdditionalContinuation[]>();
  const fixedRooms = new Map<OccurrenceId, CanonicalAuthoredRoom>();
  const batches = new Map<string, WorkspaceEvaluatedBatchOverlay>();
  const hubs = new Map<string, CanonicalHubDecision>();
  const insert = <T>(map: Map<string, T>, key: string, value: T, label: string): void => {
    if (map.has(key)) {
      throw new StructuredWorkspaceProjectionContractError(
        `evaluation has duplicate ${label} owner ${key}`,
      );
    }
    map.set(key, value);
  };
  for (const decision of snapshot?.decisions ?? []) {
    const key = semanticAddressKey(decision.origin);
    switch (decision.kind) {
      case 'batch':
        insert(batches, key, Object.freeze({ batch: decision, partial: false }), 'batch');
        if (decision.additional.length > 0) additional.set(key, decision.additional);
        break;
      case 'hub':
        insert(
          hubs,
          key,
          Object.freeze({
            ...decision,
            board: Object.freeze({
              ...decision.board,
              targets: Object.freeze(
                decision.board.targets.filter(
                  (target) =>
                    coverage.isAssessed(target.origin) && coverage.isAssessed(target.room.origin),
                ),
              ),
            }),
          }),
          'Hub',
        );
        break;
    }
  }
  const partial = snapshot?.kind === 'biomePrefix' ? partialBatchFromPrefix(snapshot) : undefined;
  if (partial !== undefined) {
    const key = semanticAddressKey(partial.origin);
    if (batches.has(key)) {
      throw new StructuredWorkspaceProjectionContractError(
        `evaluation has duplicate batch owner ${key}`,
      );
    }
    batches.set(key, Object.freeze({ batch: partial, partial: true }));
  }
  if (
    snapshot?.kind === 'biomePrefix' &&
    snapshot.frontier?.kind === 'exitDecision' &&
    snapshot.frontier.additional.length > 0
  ) {
    const key = semanticAddressKey(snapshot.frontier.origin);
    if (additional.has(key)) {
      throw new StructuredWorkspaceProjectionContractError(
        `evaluation has duplicate additional-continuation owner ${key}`,
      );
    }
    additional.set(key, snapshot.frontier.additional);
  }
  for (const room of snapshot?.fixedRoomLinks?.map((link) => link.target) ?? []) {
    if (fixedRooms.has(room.occurrenceId)) {
      throw new StructuredWorkspaceProjectionContractError(
        `${room.occurrenceId} has duplicate fixed room overlay`,
      );
    }
    fixedRooms.set(room.occurrenceId, room);
  }
  return Object.freeze({
    additional,
    fixedRooms,
    batches,
    ...(snapshot?.entryRoom === undefined ? {} : { entryRoom: snapshot.entryRoom }),
    hubs,
  });
}

function requireOverlayWithinCoverage(
  overlay: EvaluatedBiomeOverlay,
  coverage: WorkspaceEvaluatedOwnerCoverageIndex,
): void {
  const requireOwners = (label: string, append: (keys: Set<string>) => void): void => {
    const keys = new Set<string>();
    append(keys);
    for (const key of keys) {
      if (coverage.hasKey(key)) continue;
      throw new StructuredWorkspaceProjectionContractError(
        `${key} has ${label} after evaluated coverage`,
      );
    }
  };
  if (overlay.entryRoom !== undefined) {
    requireOwners('entry overlay', (keys) => appendAuthoredRoomOwners(keys, overlay.entryRoom!));
  }
  for (const room of overlay.fixedRooms.values()) {
    requireOwners('fixed room overlay', (keys) => appendAuthoredRoomOwners(keys, room));
  }
  for (const { batch } of overlay.batches.values()) {
    requireOwners('batch overlay', (keys) => appendBatchOwners(keys, batch));
  }
  for (const continuations of overlay.additional.values()) {
    for (const additional of continuations) {
      requireOwners('additional continuation overlay', (keys) =>
        appendAdditionalContinuationOwners(keys, additional),
      );
    }
  }
  for (const hub of overlay.hubs.values()) {
    requireOwners('Hub overlay', (keys) => appendHubOwners(keys, hub));
  }
}

function physicalExitsForSource(
  catalog: Catalog,
  layout: BiomeLayout,
  plan: AuthoredBiomePlan,
  source: ExitDecisionSourceAddress,
): readonly DeclaredPhysicalExit[] {
  if (plan.topology === null) return Object.freeze([]);
  return resolveDeclaredPhysicalExits(catalog, layout, plan.topology, source) ?? Object.freeze([]);
}

function authoredExitDecisionsInTopologyOrder(
  catalog: Catalog,
  biome: BiomeAddress,
  layout: BiomeLayout,
  plan: AuthoredBiomePlan,
  byOwner: ReadonlyMap<string, ExitDecision>,
): readonly ExitDecision[] {
  const topology = plan.topology;
  if (topology === null) return Object.freeze([]);
  const ordered: ExitDecision[] = [];
  const visited = new Set<string>();
  const visit = (source: ExitDecisionSourceAddress): void => {
    const key = semanticAddressKey(createExitDecisionAddress(biome, source));
    if (visited.has(key)) return;
    const decision = byOwner.get(key);
    if (decision === undefined) return;
    visited.add(key);
    ordered.push(decision);
    const rank = new Map(
      physicalExitsForSource(catalog, layout, plan, decision.source).map(
        (exit) => [exit.exitKey, exit.index] as const,
      ),
    );
    const targets = [...decision.normal.targets].sort((left, right) =>
      compareAuthoredTargetsInPhysicalOrder(rank, left, right),
    );
    const selected = selectedExitContinuation(
      decision,
      additionalExitsForDecision(topology, decision),
    );
    const selectedNormalTarget = selected?.kind === 'normal' ? selected.target : undefined;
    const selectedOccurrenceId =
      selected?.kind === 'normal'
        ? selected.target.occurrenceId
        : selected?.kind === 'additional'
          ? selected.exit.occurrenceId
          : undefined;
    if (selectedOccurrenceId !== undefined) {
      visit({ kind: 'occurrence', occurrenceId: selectedOccurrenceId });
    }
    for (const target of targets.filter((target) => target !== selectedNormalTarget)) {
      visit({ kind: 'occurrence', occurrenceId: target.occurrenceId });
    }
  };
  visit({ kind: 'occurrence', occurrenceId: topology.startOccurrenceId });
  for (const [key, decision] of [...byOwner.entries()].sort(([left], [right]) =>
    compareCodeUnitStrings(left, right),
  )) {
    if (!visited.has(key)) visit(decision.source);
  }
  return Object.freeze(ordered);
}

function createWorkspaceBiomeSource(
  catalog: Catalog,
  project: ProjectDocument,
  routeKey: string,
  configuredRivalsRank: number,
  routePosition: ResolvedRoutePosition,
  plan: AuthoredBiomePlan,
  evaluation: ProjectBiomeEvaluation | undefined,
  encounterPhaseStatus: (phase: EncounterPhaseAddress) => EncounterPhaseSequenceStatus | undefined,
  figLeafSupport: (phase: EncounterPhaseAddress) => FigLeafPhaseCandidateSupport | undefined,
  gorgonSupport: (phase: EncounterPhaseAddress) => GorgonPhaseCandidateSupport | undefined,
  derivedAcquisitionEntries: WorkspaceBiomeSource['derivedAcquisitionEntries'],
  isActiveTraitOffer: WorkspaceBiomeSource['isActiveTraitOffer'],
  blockedOccurrenceRoom: (
    occurrence: ReturnType<typeof createOccurrenceAddress>,
  ) => CanonicalAuthoredRoom | undefined,
  purgingPoolAssessment: WorkspaceBiomeSource['purgingPoolAssessment'],
  hermesShrineAssessment: WorkspaceBiomeSource['hermesShrineAssessment'],
  stygianWellAssessment: WorkspaceBiomeSource['stygianWellAssessment'],
  resourceAuthoring: WorkspaceResourceAuthoring,
  roomLocation: WorkspaceBiomeSource['roomLocation'],
  hubRunDepth: WorkspaceBiomeSource['hubRunDepth'],
  acquisitionConversionCandidate: WorkspaceBiomeSource['acquisitionConversionCandidate'],
  chaosAssessment: WorkspaceBiomeSource['chaosAssessment'],
  chaosGateForced: WorkspaceBiomeSource['chaosGateForced'],
  zagreusContractAssessment: WorkspaceBiomeSource['zagreusContractAssessment'],
  isActiveInventoryOffer: WorkspaceBiomeSource['isActiveInventoryOffer'],
  shopOfferAssessment: WorkspaceBiomeSource['shopOfferAssessment'],
  phantomExitSettlement: WorkspaceBiomeSource['phantomExitSettlement'],
  rerollSurface: WorkspaceBiomeSource['rerollSurface'],
  hubStays: WorkspaceBiomeSource['hubStays'],
  rerollSpendAllowance: WorkspaceBiomeSource['rerollSpendAllowance'],
  screenRerollAllowance: WorkspaceBiomeSource['screenRerollAllowance'],
  roomObjectInteractions: WorkspaceBiomeSource['roomObjectInteractions'],
  gold: WorkspaceBiomeSource['gold'],
  assessmentIssue: AssessmentIssue | undefined,
  planEnd: WorkspaceRoutePlanEndSource,
  roomAnchorSlots: WorkspaceBiomeSource['roomAnchorSlots'],
  roomLayout: WorkspaceBiomeSource['roomLayout'],
  spawnedLoot: WorkspaceBiomeSource['spawnedLoot'],
  encounterOutcomes: WorkspaceBiomeSource['encounterOutcomes'],
  chaosGatePosition: WorkspaceBiomeSource['chaosGatePosition'],
  roomLive: WorkspaceBiomeSource['roomLive'],
  roomActionResets: WorkspaceBiomeSource['roomActionResets'],
  roomLiveMap: WorkspaceBiomeSource['roomLiveMap'],
  roomLiveAt: WorkspaceBiomeSource['roomLiveAt'],
  roomActionPhrases: WorkspaceBiomeSource['roomActionPhrases'],
  hubActionPhrases: WorkspaceBiomeSource['hubActionPhrases'],
  roomPurchaseQuote: WorkspaceBiomeSource['roomPurchaseQuote'],
): WorkspaceBiomeSource {
  const biome = createBiomeAddress(routeKey, plan.biomeKey);
  const layout = catalog.biomeLayouts.byKey[plan.biomeKey];
  if (layout === undefined) {
    throw new StructuredWorkspaceProjectionContractError(`${plan.biomeKey} has no layout`);
  }
  const occurrencesById = new Map<OccurrenceId, RoomOccurrence>();
  const exitDecisionsByOwner = new Map<string, ExitDecision>();
  const hubDecisionsByKey = new Map<string, HubDecision>();
  const topology = plan.topology;
  for (const occurrence of topology?.occurrences ?? []) {
    if (occurrencesById.has(occurrence.occurrenceId)) {
      throw new StructuredWorkspaceProjectionContractError(
        semanticAddressKey(createOccurrenceAddress(biome, occurrence.occurrenceId)) +
          ' has duplicate authored occurrence identity',
      );
    }
    occurrencesById.set(occurrence.occurrenceId, occurrence);
  }
  const startingReward =
    topology === null
      ? undefined
      : (() => {
          const start = occurrencesById.get(topology.startOccurrenceId);
          return start === undefined
            ? undefined
            : routeStartIncomingReward(project, routePosition, start);
        })();
  if (topology !== null) {
    for (const decision of topology.decisions) {
      if (decision.kind === 'exit') {
        const key = semanticAddressKey(createExitDecisionAddress(biome, decision.source));
        if (exitDecisionsByOwner.has(key)) {
          throw new StructuredWorkspaceProjectionContractError(
            key + ' has duplicate authored exit-decision owner',
          );
        }
        exitDecisionsByOwner.set(key, decision);
        continue;
      }
      if (decision.kind === 'localVisit') continue;
      const key = semanticAddressKey(createHubDecisionAddress(biome, decision.hubKey));
      if (hubDecisionsByKey.has(key)) {
        throw new StructuredWorkspaceProjectionContractError(
          key + ' has duplicate authored Hub-decision owner',
        );
      }
      hubDecisionsByKey.set(key, decision);
    }
  }
  // Reject malformed authored identity cheaply before asking the evaluator to
  // traverse the biome. Completeness remains one explicit source product, but
  // it is not the structural contract validator for workspace construction.
  // The saved end room, whether or not the plan up to it is settled enough to end there.
  const savedEndOccurrenceId =
    project.route.planEnd?.biomeKey === plan.biomeKey
      ? project.route.planEnd.occurrenceId
      : undefined;
  const completeness = evaluateBiomeCompleteness(catalog, biome, plan, savedEndOccurrenceId);
  const exitDecisions = authoredExitDecisionsInTopologyOrder(
    catalog,
    biome,
    layout,
    plan,
    exitDecisionsByOwner,
  );
  const coverage = createWorkspaceEvaluatedOwnerCoverage(evaluation);
  const overlay = evaluatedBiomeOverlay(assessedMaterialization(evaluation), coverage);
  requireOverlayWithinCoverage(overlay, coverage);
  for (const key of overlay.batches.keys()) {
    if (exitDecisionsByOwner.get(key)?.normal.kind !== 'batch') {
      throw new StructuredWorkspaceProjectionContractError(
        `${key} has an evaluated batch without an authored batch decision`,
      );
    }
  }
  for (const key of overlay.additional.keys()) {
    if (exitDecisionsByOwner.get(key)?.normal.kind !== 'batch') {
      throw new StructuredWorkspaceProjectionContractError(
        `${key} has evaluated additional continuations without an authored batch decision`,
      );
    }
  }
  for (const key of overlay.hubs.keys()) {
    if (!hubDecisionsByKey.has(key)) {
      throw new StructuredWorkspaceProjectionContractError(
        `${key} has an evaluated Hub without an authored Hub decision`,
      );
    }
  }
  const findingsByOwner = indexFindings(evaluation?.findings ?? []);
  const runStateAvailability = new Map<string, RunStateAvailability>(
    (evaluation !== undefined && 'rewards' in evaluation
      ? evaluation.rewards.runStateAvailability
      : []
    ).map((item) => [semanticAddressKey(item.owner), item] as const),
  );
  const runStateSnapshots = new Map<string, RunStateSnapshot>(
    (evaluation !== undefined && 'rewards' in evaluation
      ? evaluation.rewards.runStateSnapshots
      : []
    ).map((item) => [semanticAddressKey(item.owner), item] as const),
  );
  const levelResolutionAssessments = new Map<string, SelectedLevelResolutionAssessment>(
    (evaluation !== undefined && 'rewards' in evaluation
      ? evaluation.rewards.selectedLevelResolutions
      : []
    ).map((assessment) => [semanticAddressKey(assessment.address), assessment] as const),
  );
  const steadyGrowthOutcomes =
    evaluation !== undefined && 'rewards' in evaluation
      ? evaluation.rewards.steadyGrowthOutcomes
      : Object.freeze([]);
  const transcendentEmbryoOutcomes =
    evaluation !== undefined && 'rewards' in evaluation
      ? evaluation.rewards.transcendentEmbryoOutcomes
      : Object.freeze([]);
  const fountainRarityOutcomes = new Map(
    (evaluation !== undefined && 'rewards' in evaluation
      ? evaluation.rewards.fountainRarityOutcomes
      : []
    ).map((outcome) => [semanticAddressKey(outcome.address), outcome] as const),
  );
  const pastPlanEnd = planEnd.afterPlanEnd.has(plan.biomeKey);
  // The rooms the walk entered, in a biome where it stops; a biome it never starts
  // (later in the route, or stopped at its start) entered none. Past the plan end
  // nothing is walked, and the plan end presents those rooms itself.
  const walkedRooms =
    evaluation === undefined
      ? pastPlanEnd
        ? undefined
        : new Set<string>()
      : evaluation.coverage.kind === 'complete' || evaluation.authoring === 'ended'
        ? undefined
        : new Set(
            'history' in evaluation
              ? evaluation.history.rooms.map((room) => semanticAddressKey(room.origin))
              : [],
          );
  // A biome the walk stops at the start of stops in its entry room's Overview.
  const startStop =
    evaluation?.coverage.kind === 'none' && topology !== null
      ? semanticAddressKey(createOccurrenceAddress(biome, topology.startOccurrenceId))
      : undefined;
  const walkReached = (room: OccurrenceAddress | HubRoomAddress): boolean => {
    if (walkedRooms === undefined) return true;
    const key = semanticAddressKey(room);
    return walkedRooms.has(key) || key === startStop;
  };
  const endOccurrenceId =
    planEnd.endRoom?.biomeKey === plan.biomeKey ? planEnd.endRoom.occurrenceId : undefined;
  // In the biome the plan ends in, the engine locks exactly what lies past the end.
  const pastPlanEndAt = (owner: SemanticAddress): boolean =>
    pastPlanEnd || (endOccurrenceId !== undefined && planEnd.readiness(owner) === 'locked');
  const planEndAvailabilityByRoom = new Map<OccurrenceId, PlanEndAvailability | undefined>();
  const planEndAvailability = (occurrenceId: OccurrenceId) => {
    if (!planEndAvailabilityByRoom.has(occurrenceId)) {
      planEndAvailabilityByRoom.set(
        occurrenceId,
        planEnd.availability(createOccurrenceAddress(biome, occurrenceId)),
      );
    }
    return planEndAvailabilityByRoom.get(occurrenceId);
  };
  const offRoute = (availability: PlanEndAvailability | undefined) =>
    availability !== undefined && !availability.available && availability.reason === 'notOnRoute';
  const planEndRelation = (occurrenceId: OccurrenceId): WorkspacePlanEndRelation | undefined => {
    if (!pastPlanEnd && occurrenceId === endOccurrenceId) return 'end';
    // A saved end on the path that the engine does not apply yet, as the plan up to it is
    // unsettled, still shows in its room; one off the path is the Route panel's to repair.
    if (
      !pastPlanEnd &&
      endOccurrenceId === undefined &&
      occurrenceId === savedEndOccurrenceId &&
      !offRoute(planEndAvailability(occurrenceId))
    )
      return 'end';
    return pastPlanEndAt(createOccurrenceAddress(biome, occurrenceId)) ? 'pastEnd' : undefined;
  };
  return Object.freeze({
    planEndRelation,
    pastPlanEnd,
    pastPlanEndAt,
    planEndAvailability,
    configuredRivalsRank,
    routePosition,
    ...(startingReward === undefined ? {} : { startingReward }),
    biome,
    completeness,
    encounterPhaseStatus,
    preparedEncounterDefinitionKeys: (occurrenceId: OccurrenceId) =>
      Object.freeze(
        Object.fromEntries([
          ...(evaluation !== undefined && 'history' in evaluation
            ? (evaluation.history?.events ?? [])
            : []
          ).flatMap((event) =>
            event.kind === 'encounterRecorded' &&
            event.origin.kind === 'occurrence' &&
            event.origin.occurrenceId === occurrenceId
              ? [[event.phaseKey, event.encounterKey]]
              : [],
          ),
          ...Object.keys(
            occurrencesById.get(occurrenceId)?.encounters.encounterKeyByPhase ?? {},
          ).flatMap((slotKey) => {
            const status = encounterPhaseStatus(
              createEncounterPhaseAddress(biome, { kind: 'occurrence', occurrenceId }, slotKey),
            );
            return status?.kind === 'active' && status.encounterDefinitionKey !== undefined
              ? [[slotKey, status.encounterDefinitionKey]]
              : [];
          }),
        ]),
      ),
    figLeafSupport,
    gorgonSupport,
    ...(overlay.entryRoom === undefined ? {} : { entryRoom: overlay.entryRoom }),
    evaluation,
    ...(assessmentIssue === undefined ? {} : { assessmentIssue }),
    evaluatedAdditional: (owner: ExitDecisionAddress) =>
      overlay.additional.get(semanticAddressKey(owner)) ?? Object.freeze([]),
    evaluatedBatch: (owner: ExitDecisionAddress) => overlay.batches.get(semanticAddressKey(owner)),
    evaluatedHub: (owner: HubDecisionAddress) => overlay.hubs.get(semanticAddressKey(owner)),
    structuralPlacementRepairs: (
      owner: OccurrenceAddress,
      order: readonly import('@run-planner/engine/authored-project').RoomActionReference[],
    ) => {
      const repairs = structurallyInvalidGeneratedPickupPlacements(project.route, owner, order).map(
        (repair) => {
          const source = repair.assessment.source;
          const sourceRoom =
            source.kind !== 'hermesShrineDelivery'
              ? undefined
              : project.route.biomes
                  .find((biome) => biome.biomeKey === source.shrine.biomeKey)
                  ?.topology?.occurrences.find(
                    (room) => room.occurrenceId === source.shrine.occurrenceId,
                  );
          return Object.freeze({
            ...repair,
            proposalKey: `structuralUnplace:${roomActionKey(repair.reference)}`,
            label: generatedPickupPlacementRepairLabel(
              catalog,
              repair.reference,
              source,
              sourceRoom,
              occurrencesById.get(owner.occurrenceId),
            ),
          });
        },
      );
      return Object.freeze(
        repairs.map((repair) =>
          repairs.filter((candidate) => candidate.label === repair.label).length === 1
            ? repair
            : Object.freeze({
                ...repair,
                label: `${repair.label} · ${repair.assessment.source.kind === 'hermesShrineDelivery' ? repair.assessment.source.shrine.occurrenceId : repair.assessment.source.acquisitionIdentity}`,
              }),
        ),
      );
    },
    roomActionPlacementRoster: (
      owner: OccurrenceAddress,
      roster: import('@run-planner/engine/simulation').RoomActionRoster,
    ) =>
      assessRoomActionPlacements(
        project.route,
        owner,
        roster,
        evaluation !== undefined && 'rewards' in evaluation
          ? (evaluation.rewards.generatedPickupPlacements ?? [])
          : [],
      ),
    exitDecision: (source: ExitDecisionSourceAddress) =>
      exitDecisionsByOwner.get(semanticAddressKey(createExitDecisionAddress(biome, source))),
    exitDecisions,
    findings: Object.freeze([...(evaluation?.findings ?? [])]),
    findingsFor: (owner: SemanticAddress) =>
      findingsByOwner.get(semanticAddressKey(owner)) ?? Object.freeze([]),
    hubDecision: (hubKey: string) =>
      hubDecisionsByKey.get(semanticAddressKey(createHubDecisionAddress(biome, hubKey))),
    isAssessed: coverage.isAssessed,
    blockingRowKeys: (owner: OccurrenceAddress) => {
      const timeline =
        evaluation?.coverage.kind === 'prefix' ? evaluation.coverage.roomTimeline : undefined;
      return timeline !== undefined &&
        semanticAddressKey(timeline.room) === semanticAddressKey(owner)
        ? new Set(timeline.blockingRowKeys)
        : undefined;
    },
    roomStop: (owner: OccurrenceAddress) => {
      const stop =
        evaluation?.coverage.kind === 'prefix' ? evaluation.coverage.roomStop : undefined;
      const entryIndex = evaluation?.roomStopEntryIndex;
      if (
        stop === undefined ||
        entryIndex === undefined ||
        semanticAddressKey(stop.room) !== semanticAddressKey(owner)
      )
        return undefined;
      return Object.freeze({
        kind: stop.kind,
        entryIndex,
        at: stop.at,
        ...(stop.placement === true ? { placement: true as const } : {}),
      });
    },
    walkReached,
    walkStopsBefore: evaluation === undefined && !pastPlanEnd,
    isActiveTraitOffer,
    isActiveInventoryOffer,
    shopOfferAssessment,
    phantomExitSettlement,
    rerollSurface,
    hubStays,
    hubBoardDrawPositions: (hub: HubDecisionAddress) =>
      hubBoardDrawPositions(catalog, project, hub),
    rerollSpendAllowance,
    screenRerollAllowance,
    roomObjectInteractions,
    roomAnchorSlots,
    roomLayout,
    spawnedLoot,
    encounterOutcomes,
    chaosGatePosition,
    roomLive,
    roomActionResets,
    roomLiveMap,
    roomLiveAt,
    roomPurchaseQuote,
    roomActionPhrases,
    hubActionPhrases,
    levelResolutionAssessment: (owner: LevelResolutionAddress) =>
      levelResolutionAssessments.get(semanticAddressKey(owner)),
    acquisitionConversionCandidate,
    purgingPoolAssessment,
    hermesShrineAssessment,
    stygianWellAssessment,
    gold,
    chaosAssessment,
    chaosGateForced,
    zagreusContractAssessment,
    steadyGrowthOutcomes,
    forfeitOnions: forfeitOnions(
      evaluation !== undefined && 'rewards' in evaluation ? evaluation.rewards : undefined,
    ),
    transcendentEmbryoOutcomes,
    fountainRarityOutcome: (address: FountainRarityOutcomeAddress) =>
      fountainRarityOutcomes.get(semanticAddressKey(address)),
    layout,
    blockedOccurrenceRoom: (occurrenceId: OccurrenceId) =>
      overlay.fixedRooms.get(occurrenceId) ??
      blockedOccurrenceRoom(createOccurrenceAddress(biome, occurrenceId)),
    occurrence: (occurrenceId: OccurrenceId) => occurrencesById.get(occurrenceId),
    outgoingStatus: (occurrenceId: OccurrenceId) =>
      evaluateOccurrenceOutgoingStatus({
        biome,
        catalog,
        completeness,
        findings: evaluation?.findings ?? Object.freeze([]),
        occurrenceId,
        plan,
        routePosition,
      }),
    derivedAcquisitionEntries,
    plan,
    resourceAuthoring,
    roomLocation,
    hubRunDepth,
    runState: (owner: RunStateOwner) => {
      const availability = runStateAvailability.get(semanticAddressKey(owner));
      if (availability === undefined) return undefined;
      const snapshot = runStateSnapshots.get(semanticAddressKey(owner));
      if (availability.availability === 'available') {
        if (snapshot === undefined) {
          throw new StructuredWorkspaceProjectionContractError(
            `${semanticAddressKey(owner)} publishes available Run State without a snapshot`,
          );
        }
        return Object.freeze({ availability: 'available' as const, snapshot });
      }
      return Object.freeze({
        availability: 'unavailable' as const,
        ...(availability.reason === undefined ? {} : { reason: availability.reason }),
      });
    },
  });
}

/**
 * Immutable authored-first lookup for workspace assembly. It indexes source
 * identities and evaluator overlays only; room policy, physical-exit policy,
 * projection outputs, and interaction registration remain outside it.
 */
export function createWorkspaceProjectSourceIndex(
  catalog: Catalog,
  project: ProjectDocument,
  evaluation: ProjectEvaluation,
  encounterPhaseStatus: (phase: EncounterPhaseAddress) => EncounterPhaseSequenceStatus | undefined,
  figLeafSupport: (phase: EncounterPhaseAddress) => FigLeafPhaseCandidateSupport | undefined = () =>
    undefined,
  gorgonSupport: (phase: EncounterPhaseAddress) => GorgonPhaseCandidateSupport | undefined = () =>
    undefined,
  derivedAcquisitionEntries: WorkspaceBiomeSource['derivedAcquisitionEntries'] = () =>
    Object.freeze([]),
  isActiveTraitOffer: WorkspaceBiomeSource['isActiveTraitOffer'] = () => false,
  blockedOccurrenceRoom: (
    occurrence: ReturnType<typeof createOccurrenceAddress>,
  ) => CanonicalAuthoredRoom | undefined = () => undefined,
  purgingPoolAssessment: WorkspaceBiomeSource['purgingPoolAssessment'] = () => undefined,
  hermesShrineAssessment: WorkspaceBiomeSource['hermesShrineAssessment'] = () => undefined,
  stygianWellAssessment: WorkspaceBiomeSource['stygianWellAssessment'] = () => undefined,
  acquisitionConversionCandidate: WorkspaceBiomeSource['acquisitionConversionCandidate'] = () =>
    undefined,
  chaosAssessment: WorkspaceBiomeSource['chaosAssessment'] = () => undefined,
  zagreusContractAssessment: WorkspaceBiomeSource['zagreusContractAssessment'] = () => undefined,
  isActiveInventoryOffer: WorkspaceBiomeSource['isActiveInventoryOffer'] = () => false,
  shopOfferAssessment: WorkspaceBiomeSource['shopOfferAssessment'] = () => undefined,
  phantomExitSettlement: WorkspaceBiomeSource['phantomExitSettlement'] = () => undefined,
  rerollSurface: WorkspaceBiomeSource['rerollSurface'] = () => undefined,
  hubStays: WorkspaceBiomeSource['hubStays'] = () => undefined,
  rerollSpendAllowance: WorkspaceBiomeSource['rerollSpendAllowance'] = () =>
    Object.freeze({ kind: 'unreached' as const }),
  screenRerollAllowance: WorkspaceBiomeSource['screenRerollAllowance'] = () =>
    Object.freeze({ kind: 'unreached' as const }),
  roomObjectInteractions: WorkspaceBiomeSource['roomObjectInteractions'] = () => undefined,
  gold: WorkspaceBiomeSource['gold'] = undefined,
  planEndAvailability: (room: OccurrenceAddress) => PlanEndAvailability | undefined = () =>
    undefined,
  authoringReadiness: (owner: SemanticAddress) => AuthoringReadiness = () => 'editable',
  roomAnchorSlots: WorkspaceBiomeSource['roomAnchorSlots'] = () => undefined,
  roomLayout: WorkspaceBiomeSource['roomLayout'] = () => undefined,
  spawnedLoot: WorkspaceBiomeSource['spawnedLoot'] = () => undefined,
  encounterOutcomes: WorkspaceBiomeSource['encounterOutcomes'] = () => undefined,
  chaosGatePosition: WorkspaceBiomeSource['chaosGatePosition'] = () => undefined,
  roomLive: WorkspaceBiomeSource['roomLive'] = () => undefined,
  roomActionResets: WorkspaceBiomeSource['roomActionResets'] = () => undefined,
  roomLiveMap: WorkspaceBiomeSource['roomLiveMap'] = () => undefined,
  roomLiveAt: WorkspaceBiomeSource['roomLiveAt'] = () => undefined,
  roomActionPhrases: WorkspaceBiomeSource['roomActionPhrases'] = () => undefined,
  hubActionPhrases: WorkspaceBiomeSource['hubActionPhrases'] = () => undefined,
  roomPurchaseQuote: WorkspaceBiomeSource['roomPurchaseQuote'] = () => undefined,
): WorkspaceProjectSourceIndex {
  const ixionGeneratedChaos = ixionGeneratedChaosOccurrenceKeys(project);
  const route = project.route;
  const resources: WorkspaceResourceAuthoring = Object.freeze({
    ...routeResourceTargets(catalog, project, evaluation),
    placements: route.resourcePlacements,
  });
  const routeEvaluation =
    evaluation.route.routeKey === route.routeKey ? evaluation.route : undefined;
  const enteredRunDepths = new Map<string, number>(
    (routeEvaluation?.biomes ?? []).flatMap((biome) =>
      'rewards' in biome
        ? biome.rewards.runStateSnapshots.map(
            (snapshot) =>
              [semanticAddressKey(snapshot.owner), snapshot.counters.runDepthCache] as const,
          )
        : [],
    ),
  );
  // A Ship room publishes its state at its first encounter rather than on entry.
  const firstEncounterRunDepths = new Map<string, number>();
  for (const biome of routeEvaluation?.biomes ?? []) {
    if (!('rewards' in biome)) continue;
    for (const snapshot of biome.rewards.runStateSnapshots) {
      const owner = snapshot.owner;
      if (
        owner.kind !== 'roomRunStateCheckpoint' ||
        owner.checkpoint.kind !== 'beforeEncounterStart'
      )
        continue;
      const room = semanticAddressKey(
        createOccurrenceAddress(
          createBiomeAddress(owner.routeKey, owner.biomeKey),
          owner.occurrenceId,
        ),
      );
      if (!firstEncounterRunDepths.has(room))
        firstEncounterRunDepths.set(room, snapshot.counters.runDepthCache);
    }
  }
  const horizon = evaluation.authoringHorizon;
  const planEnd: WorkspaceRoutePlanEndSource = Object.freeze({
    ...(horizon.kind === 'ended' && horizon.blockedAfter.routeKey === route.routeKey
      ? { endRoom: horizon.blockedAfter }
      : {}),
    afterPlanEnd: new Set(routeEvaluation?.processing.afterPlanEnd ?? []),
    availability: planEndAvailability,
    readiness: authoringReadiness,
  });
  // A room past the plan's end is not reached, whatever the simulation entered.
  const roomLocation = (room: OccurrenceAddress) => {
    const gameName = route.biomes
      .find((plan) => plan.biomeKey === room.biomeKey)
      ?.topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === room.occurrenceId,
      )?.gameName;
    if (gameName === undefined) return undefined;
    const pastEnd =
      planEnd.afterPlanEnd.has(room.biomeKey) ||
      (planEnd.endRoom?.biomeKey === room.biomeKey && planEnd.readiness(room) === 'locked');
    const runDepth = pastEnd
      ? undefined
      : (enteredRunDepths.get(
          semanticAddressKey(createRoomRunStateCheckpointAddress(room, { kind: 'roomEntered' })),
        ) ?? firstEncounterRunDepths.get(semanticAddressKey(room)));
    return Object.freeze({ gameName, ...(runDepth === undefined ? {} : { runDepth }) });
  };
  const hubRunDepth = (hub: HubRoomAddress) =>
    planEnd.afterPlanEnd.has(hub.biomeKey) ||
    (planEnd.endRoom?.biomeKey === hub.biomeKey && planEnd.readiness(hub) === 'locked')
      ? undefined
      : enteredRunDepths.get(semanticAddressKey(createHubRunStateCheckpointAddress(hub)));
  return Object.freeze({
    route: Object.freeze({
      biomes: Object.freeze(
        route.biomes.map((plan) =>
          createWorkspaceBiomeSource(
            catalog,
            project,
            route.routeKey,
            route.loadout.fearRanks.BossDifficultyShrineUpgrade ?? 0,
            resolveRoutePosition(catalog, route, plan.biomeKey),
            plan,
            routeEvaluation?.biomes.find((candidate) => candidate.biomeKey === plan.biomeKey),
            encounterPhaseStatus,
            figLeafSupport,
            gorgonSupport,
            derivedAcquisitionEntries,
            isActiveTraitOffer,
            blockedOccurrenceRoom,
            purgingPoolAssessment,
            hermesShrineAssessment,
            stygianWellAssessment,
            resources,
            roomLocation,
            hubRunDepth,
            acquisitionConversionCandidate,
            chaosAssessment,
            (owner) => ixionGeneratedChaos.has(semanticAddressKey(owner)),
            zagreusContractAssessment,
            isActiveInventoryOffer,
            shopOfferAssessment,
            phantomExitSettlement,
            rerollSurface,
            hubStays,
            rerollSpendAllowance,
            screenRerollAllowance,
            roomObjectInteractions,
            gold,
            routeEvaluation?.issue,
            planEnd,
            roomAnchorSlots,
            roomLayout,
            spawnedLoot,
            encounterOutcomes,
            chaosGatePosition,
            roomLive,
            roomActionResets,
            roomLiveMap,
            roomLiveAt,
            roomActionPhrases,
            hubActionPhrases,
            roomPurchaseQuote,
          ),
        ),
      ),
      evaluation: routeEvaluation,
      resourceAuthoring: resources,
      roomLocation,
      routeKey: route.routeKey,
    }),
  });
}
