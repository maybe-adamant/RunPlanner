import type { PreviousRuns } from '../../authored-project/previous-runs';
import {
  isPlacementBlocker,
  type RoomActionPlacementBlocker,
} from '../../authored-project/room-actions/order-assessment';
import type { Catalog } from '../../catalog-schema';
import {
  isRequiredMissingInputFinding,
  type RoomActionOrderEvidence,
  type SemanticFinding,
} from '../model';
import { roomActionKey } from '../../authored-project/room-actions/key';
import {
  createBiomeAddress,
  semanticAddressKey,
  type BiomeAddress,
  type SemanticAddress,
} from '../../authored-project/addresses';
import type {
  AuthoredBiomePlan,
  RouteLoadout,
  ResourcePlacements,
} from '../../authored-project/model';
import type { ResolvedRoutePosition } from '../../authored-project/route-context';
import { evaluateBiomeRoomGenerationAssemblyInternal } from '../generation/biome';
import { evaluateHubDecisionGenerationInternal } from '../generation/hub';
import {
  createBiomeCandidateArtifacts,
  type BiomeCandidateArtifacts,
} from '../evaluation/candidate-artifacts';
import {
  type AcquisitionConversionCandidateArtifacts,
  type DerivedAcquisitionEntryCandidateArtifacts,
} from '../rewards/acquisition/artifacts';
import {
  type FigurineArcanaCandidateArtifacts,
  type FountainRarityCandidateArtifacts,
  type KeepsakeEquipResultCandidateArtifacts,
  type KeepsakeSelectionCandidateArtifacts,
  type TranscendentEmbryoCandidateArtifacts,
} from '../keepsakes/candidate-artifacts';
import { type HermesShrineCandidateArtifacts } from '../commerce/hermes-shrine';
import { type JudgmentArcanaCandidateArtifacts } from '../arcana-fear';
import type { SteadyGrowthCandidateArtifacts } from '../candidates/steady-growth';
import { type StygianWellCandidateArtifacts } from '../commerce/stygian-well';
import {
  composeBiomeHistoryPrefixWithEncounterValidation,
  type BiomeHistoryPrefix,
  type CanonicalBiomeHistory,
  type FigLeafLifecycleState,
} from '../history';
import type { MaterializedBiomePrefix } from '../materialization';
import { evaluateEncounterCandidatesInternal } from '../encounters/candidates';
import type { EncounterEntryVowRanks } from '../arcana-fear';
import {
  structurallyActiveEncounterRooms,
  type EncounterStructuralSnapshot,
} from '../encounters/structural';
import { materializeBiomePrefix } from '../materialization';
import { assessmentRepairOwner, findingRegion, type FindingRegionEntry } from '../finding-regions';
import { createAssessmentIssue } from '../assessment-issue';
import { evaluateBiomeRewardsAssemblyInternal } from '../rewards/biome';
import { judgeBiomeResourceTargets } from '../resources';
import { resourcePointForces } from '../resources';
import {
  biomeRoomStarts,
  roomStartSequence,
  type BiomeResume,
  type BiomeRoomStarts,
} from '../evaluation/room-starts';
import type { BiomeRewardSimulation, RewardBranch } from '../rewards';
import type { RewardProducerCandidateArtifacts } from '../rewards/producer-frontiers';
import type { RoomLifecycleCandidateArtifacts } from '../rewards/lifecycle-artifacts';
import { initialFigLeafState } from '../keepsakes/state';
import { pendingHermesSpellDrop } from '../commerce/hermes-shrine';
import { effectiveShadowRank } from '../arcana-fear';
import { ProjectSimulationContractError } from '../evaluation/project-evaluation-assembly';
import {
  firstUnsupportedFinding,
  findingsAtRegion,
  findingLocation,
  mergedFindings,
  type ProgressiveBiomeSelectedProducts,
} from './finding-location';
import { publishSelectedCut, withRoomOverviewRegions } from './selected-cut';
import type {
  BiomeGenerationValidation,
  ProgressiveBiomeEvaluation,
  ProgressiveBiomeEvaluationAssembly,
} from './products';

export interface ProgressiveSeed {
  readonly history: CanonicalBiomeHistory;
  /** The one state the predecessor's walk ended on, carrying its run-persistent offers. */
  readonly rewardFrontier: RewardBranch;
}

/** A complete-valid predecessor seeds its successor with its history and its one reached state. */
export function progressiveSeed(predecessor: {
  readonly history: CanonicalBiomeHistory;
  readonly rewards: BiomeRewardSimulation;
}): ProgressiveSeed {
  const rewardFrontier = predecessor.rewards.frontier;
  if (rewardFrontier === undefined)
    throw new ProjectSimulationContractError('a complete-valid biome has no reached state');
  return Object.freeze({ history: predecessor.history, rewardFrontier });
}

export interface ProgressiveBiomeContext {
  /** Exact position from the authored route context. */
  readonly routePosition: ResolvedRoutePosition;
  readonly forcedChaosOccurrenceKeys?: ReadonlySet<string>;
  readonly loadout: RouteLoadout;
  /**
   * The route's authored resource targets; the walk judges the ones this biome
   * hosts. Direct biome evaluators supply the explicit empty record.
   */
  readonly resourcePlacements: ResourcePlacements;
  /**
   * What the route's previous runs force. Direct biome evaluators supply the
   * explicit empty record.
   */
  readonly previousRuns: PreviousRuns;
  readonly seed?: ProgressiveSeed;
  /** A mid-biome plan end: that room exits with no doors and nothing follows it. */
  readonly planEnd?: import('../../authored-project/model').OccurrenceId;
  /** Where this walk continues an earlier walk of the same biome, from a room start. */
  readonly resume?: BiomeResume;
}

export function figLeafLifecycleState(
  catalog: Catalog,
  context: ProgressiveBiomeContext,
): FigLeafLifecycleState | undefined {
  if (context.seed !== undefined) {
    const state = context.seed.rewardFrontier.state.keepsakes.figLeaf;
    return state === undefined
      ? undefined
      : { remainingUses: state.remainingUses, activatedThisBiome: false };
  }
  return initialFigLeafState(catalog, context.loadout.startingKeepsakeKey);
}

export function pendingHermesSpellDropLifecycleState(context: ProgressiveBiomeContext): boolean {
  return context.seed === undefined
    ? false
    : pendingHermesSpellDrop(context.seed.rewardFrontier.state);
}

export function talentDropClosureLifecycleState(context: ProgressiveBiomeContext): boolean {
  return context.seed?.rewardFrontier.state.hexProgress.talentDropsClosed === true;
}

type RequiredActionDeadline = import('../lifecycle/model').RequiredActionDeadline;

/** A placement blocker as finding evidence, in its bound's vocabulary. */
function orderIssueEvidence(issue: RoomActionPlacementBlocker): RoomActionOrderEvidence {
  switch (issue.kind) {
    case 'dependency':
      return { reason: 'dependency', prerequisite: roomActionKey(issue.dependency.action) };
    case 'pastDeadline':
      return {
        reason: 'pastDeadline',
        deadline: issue.deadline,
        ...(issue.precedingAction === undefined
          ? {}
          : { precedingAction: roomActionKey(issue.precedingAction) }),
      };
    case 'beforeSpawn':
    case 'beforeEnabler':
      return {
        reason: issue.kind,
        point: issue.point,
        ...(issue.requiredAction === undefined
          ? {}
          : { requiredAction: roomActionKey(issue.requiredAction) }),
        ...(issue.unavailable === true ? { unavailable: true } : {}),
      };
  }
}

/** Classify only the exact active action that stopped lifecycle execution. */
function lifecycleBlockFindings(
  blockedAt: SemanticAddress,
  snapshot: EncounterStructuralSnapshot,
  deadline: RequiredActionDeadline | undefined,
): readonly SemanticFinding[] {
  for (const room of structurallyActiveEncounterRooms(snapshot)) {
    const row = room.roomActionRoster.rows.find((candidate) =>
      blockedAt.kind === 'roomAction'
        ? room.origin.kind === 'occurrence' &&
          room.origin.occurrenceId === blockedAt.occurrenceId &&
          candidate.key === blockedAt.actionKey
        : semanticAddressKey(candidate.owner) === semanticAddressKey(blockedAt),
    );
    if (row === undefined || row.stale) continue;
    // A row for a replaced item is not performed, whatever else it lacks.
    if (row.itemReplaced === true)
      return Object.freeze([
        Object.freeze({
          code: 'roomActionItemReplaced',
          phase: 'encounterResolution',
          origin: blockedAt,
          evidence: Object.freeze({}),
        }),
      ]);
    const issues = room.roomActionRoster.issues;
    // A required action opening earlier but ordered after the row stops the walk at the
    // row; that is the row's one reason, not also a crossing of the later action.
    const requiredFirst = issues.some(
      (issue) =>
        (issue.kind === 'beforeSpawn' || issue.kind === 'beforeEnabler') &&
        issue.requiredAction !== undefined &&
        roomActionKey(issue.reference) === row.key,
    );
    // Otherwise a crossing blocks at whichever of its two actions execution reaches first.
    const reasons = issues.flatMap((issue): SemanticFinding[] =>
      isPlacementBlocker(issue) &&
      (roomActionKey(issue.reference) === row.key ||
        (issue.kind === 'pastDeadline' &&
          !requiredFirst &&
          issue.precedingAction !== undefined &&
          roomActionKey(issue.precedingAction) === row.key))
        ? [
            Object.freeze({
              code: 'roomActionOrderUnavailable',
              phase: 'encounterResolution',
              origin: blockedAt,
              evidence: Object.freeze(orderIssueEvidence(issue)),
            }),
          ]
        : [],
    );
    if (reasons.length > 0) return Object.freeze(reasons);
    break;
  }
  return Object.freeze([
    Object.freeze({
      code: 'roomActionPlacementRequired',
      phase: 'completeness',
      origin: blockedAt,
      evidence: Object.freeze(
        deadline === undefined
          ? {}
          : {
              deadline: deadline.kind,
              ...(deadline.kind === 'action' ? { deadlineAction: deadline.actionKey } : {}),
              ...('phaseKey' in deadline ? { deadlinePhase: deadline.phaseKey } : {}),
            },
      ),
    }),
  ]);
}

interface ProgressiveGenerationAssembly {
  readonly validation: BiomeGenerationValidation;
  readonly candidateArtifacts: BiomeCandidateArtifacts;
  readonly findingRegions: readonly FindingRegionEntry[];
}

interface ProgressiveProducts {
  readonly evaluation: Omit<ProgressiveBiomeEvaluation, 'materializedPrefix' | 'blockedAt'>;
  readonly candidateArtifacts: BiomeCandidateArtifacts;
  readonly findingRegions: readonly FindingRegionEntry[];
  readonly rewardsThrough: ProgressiveBiomeSelectedProducts['rewardsThrough'];
  readonly reachedActions: ProgressiveBiomeSelectedProducts['reachedActions'];
  readonly roomStarts: BiomeRoomStarts | undefined;
}

function generation(
  catalog: Catalog,
  productPrefix: MaterializedBiomePrefix & {
    readonly entryRoom: NonNullable<MaterializedBiomePrefix['entryRoom']>;
  },
  history: BiomeHistoryPrefix,
  routePosition: ResolvedRoutePosition,
  previousRuns: PreviousRuns,
  rewards: BiomeRewardSimulation,
  rewardProducers: RewardProducerCandidateArtifacts,
  roomLifecycles: RoomLifecycleCandidateArtifacts,
  traitOffers: import('../candidates/trait-offer/capability').TraitOfferCandidateArtifacts,
  levelResolutions: import('../candidates/trait-offer/capability').LevelResolutionCandidateArtifacts,
  judgmentArcana: JudgmentArcanaCandidateArtifacts,
  figurineArcana: FigurineArcanaCandidateArtifacts,
  keepsakeSelections: KeepsakeSelectionCandidateArtifacts,
  keepsakeEquipResults: KeepsakeEquipResultCandidateArtifacts,
  acquisitionConversions: AcquisitionConversionCandidateArtifacts,
  derivedAcquisitionEntries: DerivedAcquisitionEntryCandidateArtifacts,
  steadyGrowth: SteadyGrowthCandidateArtifacts,
  hermesShrines: HermesShrineCandidateArtifacts,
  stygianWells: StygianWellCandidateArtifacts,
  transcendentEmbryo: TranscendentEmbryoCandidateArtifacts,
  fountainRarity: FountainRarityCandidateArtifacts,
  objectInteractions: import('../commerce/object-interactions').RoomObjectInteractionArtifacts,
  encounterEntryVowRanks: ReadonlyMap<string, EncounterEntryVowRanks>,
  forcedChaosOccurrenceKeys?: ReadonlySet<string>,
  carriedRewardLookups?: Readonly<Record<string, readonly string[]>>,
): ProgressiveGenerationAssembly {
  const ordinary = evaluateBiomeRoomGenerationAssemblyInternal(
    catalog,
    productPrefix,
    history,
    routePosition.ordinal,
    previousRuns,
    rewards.targetHistory,
    forcedChaosOccurrenceKeys,
    carriedRewardLookups,
  );
  const hub = evaluateHubDecisionGenerationInternal(catalog, productPrefix, history);
  const encounters = evaluateEncounterCandidatesInternal(
    catalog,
    structurallyActiveEncounterRooms(productPrefix),
    new Map(history.rooms.map((room) => [semanticAddressKey(room.origin), room.preparation])),
    routePosition,
    rewards.figLeafPhaseCandidates,
    rewards.frontier?.state.keepsakes.gorgon?.status,
    rewards.gorgonPhaseCandidates,
    rewards.nemesisRandomEventCandidates,
    history.events,
    history.rooms,
    encounterEntryVowRanks,
    rewards.targetHistory,
  );
  const validation: BiomeGenerationValidation = Object.freeze({
    validity:
      ordinary.validation.validity === 'valid' &&
      hub.validity === 'valid' &&
      encounters.findings.length === 0
        ? 'valid'
        : 'invalid',
    ordinary: ordinary.validation,
    hub,
    resolvedGenerated: encounters.resolvedGenerated,
    findings: Object.freeze([
      ...ordinary.validation.findings,
      ...hub.findings,
      ...encounters.findings,
    ]),
  });
  return Object.freeze({
    validation,
    candidateArtifacts: createBiomeCandidateArtifacts(
      createBiomeAddress(productPrefix.routeKey, productPrefix.biomeKey),
      ordinary.candidateArtifacts,
      rewardProducers,
      roomLifecycles,
      encounters.artifacts,
      traitOffers,
      levelResolutions,
      judgmentArcana,
      keepsakeSelections,
      keepsakeEquipResults,
      acquisitionConversions,
      derivedAcquisitionEntries,
      steadyGrowth,
      undefined,
      hermesShrines,
      stygianWells,
      fountainRarity,
      figurineArcana,
      transcendentEmbryo,
      ordinary.chaos,
      ordinary.zagreusContracts,
      objectInteractions,
    ),
    findingRegions: Object.freeze([
      ...ordinary.findingRegions,
      ...hub.findingRegions,
      ...encounters.findingRegions,
    ]),
  });
}

function products(
  catalog: Catalog,
  prefix: MaterializedBiomePrefix & {
    readonly entryRoom: NonNullable<MaterializedBiomePrefix['entryRoom']>;
  },
  context: ProgressiveBiomeContext,
  plan: AuthoredBiomePlan,
): ProgressiveProducts {
  const lifecycleFigLeafState = figLeafLifecycleState(catalog, context);
  const lifecyclePendingSpellDrop = pendingHermesSpellDropLifecycleState(context);
  const lifecycleAllSpellInvested = talentDropClosureLifecycleState(context);
  const composed = composeBiomeHistoryPrefixWithEncounterValidation(
    catalog,
    prefix,
    context.routePosition,
    context.seed?.history.afterTransition,
    lifecycleFigLeafState,
    lifecyclePendingSpellDrop,
    lifecycleAllSpellInvested,
    effectiveShadowRank(context.loadout, context.seed?.rewardFrontier),
    context.resume?.composition,
  );
  if (composed === null) {
    throw new Error(`${prefix.biomeKey} materialized prefix has no composable history`);
  }
  const history = composed.history;
  // A stopped lifecycle blocks at its room action, after the last composed event.
  const lifecycleFindings =
    composed.blockedAt === undefined
      ? Object.freeze([])
      : lifecycleBlockFindings(composed.blockedAt, prefix, composed.blockedDeadline);
  const lastSequence = history.events.at(-1)?.sequence;
  const lifecycleStop =
    lastSequence === undefined
      ? undefined
      : Object.freeze({
          kind: 'history' as const,
          sequence: lastSequence,
          boundary: 'after' as const,
        });
  const resources = judgeBiomeResourceTargets(
    catalog,
    prefix.routeKey,
    resourcePointForces(context),
    context.resourcePlacements,
    plan.topology,
    history,
  );
  const rewards = evaluateBiomeRewardsAssemblyInternal(
    catalog,
    prefix,
    history,
    context.routePosition,
    context.loadout,
    context.seed?.rewardFrontier,
    resources.effective,
    resources.findings,
    composed.reachedActions,
    composed.roomStarts.map((start) => roomStartSequence(history, start)),
    context.resume?.rewards,
  );
  const roomGeneration = generation(
    catalog,
    prefix,
    history,
    context.routePosition,
    context.previousRuns,
    rewards.simulation,
    rewards.producerArtifacts,
    rewards.lifecycleArtifacts,
    rewards.traitOfferArtifacts,
    rewards.levelResolutionArtifacts,
    rewards.judgmentArcanaArtifacts,
    rewards.figurineArcanaArtifacts,
    rewards.keepsakeSelectionArtifacts,
    rewards.keepsakeEquipResultArtifacts,
    rewards.acquisitionConversionArtifacts,
    rewards.derivedAcquisitionEntryArtifacts,
    rewards.steadyGrowthArtifacts,
    rewards.hermesShrineArtifacts,
    rewards.stygianWellArtifacts,
    rewards.transcendentEmbryoArtifacts,
    rewards.fountainRarityArtifacts,
    rewards.objectInteractionArtifacts,
    rewards.encounterEntryVowRanks,
    context.forcedChaosOccurrenceKeys,
    context.seed?.rewardFrontier.state.rewardLookups,
  );
  return Object.freeze({
    evaluation: Object.freeze({
      history,
      rewards: rewards.simulation,
      roomGeneration: roomGeneration.validation,
      findings: lifecycleFindings,
    }),
    candidateArtifacts: roomGeneration.candidateArtifacts,
    findingRegions: withRoomOverviewRegions(catalog, prefix, history, [
      ...lifecycleFindings.map((finding) => findingRegion(finding, undefined, lifecycleStop)),
      ...roomGeneration.findingRegions,
      ...rewards.findingRegions,
    ]),
    rewardsThrough: rewards.through,
    reachedActions: composed.reachedActions,
    roomStarts: biomeRoomStarts(plan, composed, rewards.roomStartWalks),
  });
}

/** The complete selected attempt, with its first block located but not yet published. */
export function evaluateSelectedProgressiveBiome(
  catalog: Catalog,
  biome: BiomeAddress,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
): ProgressiveBiomeEvaluation | null {
  return (
    evaluateSelectedProgressiveBiomeAssembly(catalog, biome, plan, context)?.evaluation ?? null
  );
}

export function evaluateSelectedProgressiveBiomeAssembly(
  catalog: Catalog,
  biome: BiomeAddress,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
): ProgressiveBiomeEvaluationAssembly | null {
  const initial = materializeBiomePrefix(
    catalog,
    biome,
    context.routePosition,
    plan,
    context.loadout,
    context.planEnd,
  );
  if (initial?.entryRoom === undefined) return null;
  const materializedPrefix = Object.freeze({
    ...initial,
    ...(plan.echoKeepsakeReplayResults === undefined
      ? {}
      : { echoKeepsakeReplayResults: plan.echoKeepsakeReplayResults }),
  }) as MaterializedBiomePrefix & {
    readonly entryRoom: NonNullable<MaterializedBiomePrefix['entryRoom']>;
  };
  const evaluated = products(catalog, materializedPrefix, context, plan);
  const locatedBlock = firstUnsupportedFinding(materializedPrefix, evaluated.findingRegions);
  return Object.freeze({
    evaluation: Object.freeze({
      materializedPrefix,
      ...evaluated.evaluation,
      findings: mergedFindings(evaluated.evaluation),
      ...(locatedBlock === undefined ? {} : { blockedAt: locatedBlock.finding.origin }),
      ...(locatedBlock === undefined
        ? {}
        : {
            blockedKind: isRequiredMissingInputFinding(locatedBlock.finding)
              ? ('incomplete' as const)
              : ('invalid' as const),
            blockedRegionKey: locatedBlock.regionKey,
            blockedLocation: findingLocation(locatedBlock),
            issue: createAssessmentIssue(
              locatedBlock.repairOwner ?? assessmentRepairOwner(locatedBlock.finding.origin),
              locatedBlock.regionKey,
              [
                locatedBlock.finding,
                ...findingsAtRegion(
                  materializedPrefix,
                  evaluated.findingRegions,
                  locatedBlock.regionKey,
                ),
              ],
            ),
          }),
    }),
    candidateArtifacts: evaluated.candidateArtifacts,
  });
}

/**
 * Evaluates the maximum materializable authored prefix, then publishes it
 * through the first unsupported semantic owner's chronology cut, so no
 * history, reward, or candidate product claims coverage beyond that owner.
 */
export function evaluateProgressiveBiome(
  catalog: Catalog,
  biome: BiomeAddress,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
): ProgressiveBiomeEvaluation | null {
  return evaluateProgressiveBiomeAssembly(catalog, biome, plan, context)?.evaluation ?? null;
}

export function evaluateProgressiveBiomeAssembly(
  catalog: Catalog,
  biome: BiomeAddress,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
  /** The plan's prefix when the caller already materialized it, so it is not built again. */
  materialized?: MaterializedBiomePrefix,
): ProgressiveBiomeEvaluationAssembly | null {
  const initial =
    materialized ??
    materializeBiomePrefix(
      catalog,
      biome,
      context.routePosition,
      plan,
      context.loadout,
      context.planEnd,
    );
  if (initial?.entryRoom === undefined) return null;
  const authoredPrefix = Object.freeze({
    ...initial,
    ...(plan.echoKeepsakeReplayResults === undefined
      ? {}
      : { echoKeepsakeReplayResults: plan.echoKeepsakeReplayResults }),
  }) as MaterializedBiomePrefix & {
    readonly entryRoom: NonNullable<MaterializedBiomePrefix['entryRoom']>;
  };
  const evaluated = products(catalog, authoredPrefix, context, plan);
  const unsupported = firstUnsupportedFinding(authoredPrefix, evaluated.findingRegions);
  const withRoomStarts = (
    assembly: ProgressiveBiomeEvaluationAssembly,
  ): ProgressiveBiomeEvaluationAssembly =>
    evaluated.roomStarts === undefined
      ? assembly
      : Object.freeze({ ...assembly, roomStarts: evaluated.roomStarts });
  if (unsupported !== undefined) {
    return withRoomStarts(
      publishSelectedCut(
        catalog,
        authoredPrefix,
        Object.freeze({
          history: evaluated.evaluation.history,
          roomGeneration: evaluated.evaluation.roomGeneration,
          rewards: evaluated.evaluation.rewards,
          candidateArtifacts: evaluated.candidateArtifacts,
          findingRegions: evaluated.findingRegions,
          rewardsThrough: evaluated.rewardsThrough,
          reachedActions: evaluated.reachedActions,
        }),
        unsupported,
      ),
    );
  }
  return withRoomStarts(
    Object.freeze({
      evaluation: Object.freeze({
        ...evaluated.evaluation,
        materializedPrefix: authoredPrefix,
        findings: mergedFindings(evaluated.evaluation),
      }),
      candidateArtifacts: evaluated.candidateArtifacts,
    }),
  );
}

/**
 * Publishes a complete-invalid canonical attempt's already selected products
 * through its first block. Nothing is replayed.
 */
export function evaluateProgressiveBiomeAssemblyFromSelectedProducts(
  catalog: Catalog,
  biome: BiomeAddress,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
  selectedProducts: ProgressiveBiomeSelectedProducts,
  /** The plan's prefix the selected products were walked over. */
  materialized: MaterializedBiomePrefix,
): ProgressiveBiomeEvaluationAssembly | null {
  const initial = materialized;
  if (initial.entryRoom === undefined) return null;
  const authoredPrefix = Object.freeze({
    ...initial,
    ...(plan.echoKeepsakeReplayResults === undefined
      ? {}
      : { echoKeepsakeReplayResults: plan.echoKeepsakeReplayResults }),
  }) as MaterializedBiomePrefix & {
    readonly entryRoom: NonNullable<MaterializedBiomePrefix['entryRoom']>;
  };
  const selected = Object.freeze({
    ...selectedProducts,
    findingRegions: withRoomOverviewRegions(
      catalog,
      authoredPrefix,
      selectedProducts.history,
      selectedProducts.findingRegions,
    ),
  });
  const unsupported = firstUnsupportedFinding(authoredPrefix, selected.findingRegions);
  if (unsupported === undefined) {
    return Object.freeze({
      evaluation: Object.freeze({
        materializedPrefix: authoredPrefix,
        history: selectedProducts.history,
        roomGeneration: selectedProducts.roomGeneration,
        rewards: selectedProducts.rewards,
        findings: Object.freeze(selectedProducts.findingRegions.map((entry) => entry.finding)),
      }),
      candidateArtifacts: selectedProducts.candidateArtifacts,
    });
  }
  return publishSelectedCut(catalog, authoredPrefix, selected, unsupported);
}
