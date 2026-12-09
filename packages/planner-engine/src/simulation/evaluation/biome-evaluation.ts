import { routePreviousRuns, type PreviousRuns } from '../../authored-project/previous-runs';
import { roomOpensRewardWheels } from '../encounters/model';
import type { ResolvedRoutePosition } from '../../authored-project/route-context';
import type { Catalog } from '../../catalog-schema';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createHubRunStateCheckpointAddress,
  createRoomRunStateCheckpointAddress,
  semanticAddressKey,
  type BiomeAddress,
} from '../../authored-project/addresses';
import type {
  AuthoredBiomePlan,
  OccurrenceId,
  ProjectDocument,
} from '../../authored-project/model';
import { resolveRoutePosition } from '../../authored-project/route-context';
import { evaluateBiomeCompleteness, type IncompleteBiomeCompletenessResult } from '../completeness';
import { createAssessmentIssue } from '../assessment-issue';
import type { SemanticFinding } from '../model';
import { evaluateBiomeRoomGenerationAssemblyInternal } from '../generation/biome';
import { evaluateHubDecisionGenerationInternal } from '../generation/hub';
import {
  createBiomeCandidateArtifacts,
  createEmptyBiomeCandidateArtifacts,
  type BiomeCandidateArtifacts,
} from './candidate-artifacts';
import { effectiveShadowRank } from '../arcana-fear';
import { assessmentRepairOwner, authoringRegion, findingIdentityKey } from '../finding-regions';
import {
  composeBiomeHistoryWithEncounterValidation,
  type BiomeHistoryPrefix,
  type CanonicalBiomeHistory,
  type HistoryStateView,
} from '../history';
import {
  canonicalBiomePrefix,
  materializeBiome,
  type CanonicalAuthoredRoom,
  type CanonicalBiome,
  type MaterializedBiomePrefix,
} from '../materialization';
import { evaluateEncounterCandidatesInternal } from '../encounters/candidates';
import type { EncounterEntryVowRanks } from '../arcana-fear';
import { structurallyActiveEncounterRooms } from '../encounters/structural';
import type { FindingRegionEntry } from '../finding-regions';
import {
  evaluateProgressiveBiomeAssembly,
  evaluateProgressiveBiomeAssemblyFromSelectedProducts,
  figLeafLifecycleState,
  pendingHermesSpellDropLifecycleState,
  progressiveSeed,
  talentDropClosureLifecycleState,
  type ProgressiveBiomeContext,
} from '../progressive/biome';
import { locateOwner } from '../progressive/finding-location';
import type {
  BiomeGenerationValidation,
  ProgressiveBiomeEvaluation,
} from '../progressive/products';
import { judgeBiomeResourceTargets } from '../resources';
import { resourcePointForces } from '../resources';
import {
  biomeRoomStarts,
  resumeBiomeWalk,
  startsWithinPublished,
  roomStartSequence,
  type BiomeRoomStarts,
} from './room-starts';
import { evaluateBiomeRewardsAssemblyInternal } from '../rewards/biome';
import type { BiomeRewardSimulation } from '../rewards/model';
import {
  publishRunStateThroughCoverage,
  type RunStateOwner,
  type RunStateSnapshot,
} from '../rewards/run-state';
import type { RewardProducerCandidateArtifacts } from '../rewards/producer-frontiers';
import type { RoomLifecycleCandidateArtifacts } from '../rewards/lifecycle-artifacts';
import type {
  LevelResolutionCandidateArtifacts,
  TraitOfferCandidateArtifacts,
} from '../candidates/trait-offer/capability';
import type {
  BiomeEvaluationBase,
  BiomeEvaluationPoint,
  PrefixBiomeEvaluationCoverage,
  ProjectBiomeEvaluation,
  ProjectEvaluation,
} from './evaluation-products';
import { ProjectSimulationContractError } from './project-evaluation-assembly';

interface BiomeProjectEvaluationAssembly {
  /** The walk at each room start it reached, for a later walk of this biome to continue from. */
  readonly roomStarts?: BiomeRoomStarts;
  readonly evaluation: ProjectBiomeEvaluation;
  readonly candidateArtifacts: BiomeCandidateArtifacts;
}

/**
 * A required input can be owned both structurally and chronologically — the
 * boss-door store is the standing case — so the two passes publish one finding.
 */
function mergeFindingsByIdentity(
  ...groups: readonly (readonly SemanticFinding[])[]
): readonly SemanticFinding[] {
  const byIdentity = new Map<string, SemanticFinding>();
  for (const group of groups) {
    for (const finding of group) {
      const key = findingIdentityKey(finding);
      if (!byIdentity.has(key)) byIdentity.set(key, finding);
    }
  }
  return Object.freeze([...byIdentity.values()]);
}

function completenessIssue(completeness: IncompleteBiomeCompletenessResult) {
  const owner = completeness.requiredInput ?? completeness.frontier;
  const regionKey = authoringRegion(owner);
  return createAssessmentIssue(
    assessmentRepairOwner(owner),
    regionKey,
    completeness.findings.filter((finding) => authoringRegion(finding.origin) === regionKey),
  );
}

interface BiomeGenerationAssembly {
  readonly validation: BiomeGenerationValidation;
  readonly candidateArtifacts: BiomeCandidateArtifacts;
  readonly findingRegions: readonly FindingRegionEntry[];
}

/**
 * Materialized prefixes can expose structural Run State owners before the
 * assessment walk reaches them. Keep those owners explicit so consumers never
 * infer unavailable from a missing snapshot.
 */
function structurallyEligibleRunStateOwners(
  prefix: MaterializedBiomePrefix,
): readonly RunStateOwner[] {
  // Canonical decisions are the outer biome chronology. A Hub's Run State is
  // its entry checkpoint, never its board's generation contact.
  const owners: RunStateOwner[] = prefix.decisions.flatMap((decision) =>
    decision.kind === 'hub' ? [] : [decision.origin],
  );
  if (prefix.frontier?.kind === 'exitDecision') owners.push(prefix.frontier.origin);
  const enteredRooms: CanonicalAuthoredRoom[] = [];
  const appendRoom = (room: CanonicalAuthoredRoom): void => {
    if (!room.entered) return;
    if (
      enteredRooms.some(
        (candidate) => semanticAddressKey(candidate.origin) === semanticAddressKey(room.origin),
      )
    )
      return;
    enteredRooms.push(room);
  };
  if (prefix.entryRoom !== undefined) appendRoom(prefix.entryRoom);
  for (const decision of prefix.decisions) {
    if (decision.kind === 'batch') {
      for (const target of decision.targets) appendRoom(target.room);
      for (const additional of decision.additional) appendRoom(additional.room);
      continue;
    }
    owners.push(createHubRunStateCheckpointAddress(decision.room.origin));
    for (const visit of decision.visits) {
      appendRoom(visit.target.room);
      for (const local of visit.enteredLocalRooms) appendRoom(local);
    }
  }
  for (const link of prefix.fixedRoomLinks ?? []) appendRoom(link.target);
  for (const room of enteredRooms) {
    if (roomOpensRewardWheels(room)) {
      for (const phase of room.encounterPhases) {
        owners.push(
          createRoomRunStateCheckpointAddress(room.origin, {
            kind: 'beforeEncounterStart',
            phaseKey: phase.slotKey,
          }),
        );
      }
    } else {
      owners.push(createRoomRunStateCheckpointAddress(room.origin, { kind: 'roomEntered' }));
    }
    owners.push(createRoomRunStateCheckpointAddress(room.origin, { kind: 'beforeRoomExit' }));
  }
  return Object.freeze(owners);
}

function reconcileRunStateAvailability(
  rewards: BiomeRewardSimulation,
  covered: readonly RunStateSnapshot[],
  owners: readonly RunStateOwner[],
): BiomeRewardSimulation {
  const publication = publishRunStateThroughCoverage(rewards.runStateSnapshots, covered, owners);
  return Object.freeze({
    ...rewards,
    runStateSnapshots: publication.snapshots,
    runStateAvailability: publication.availability,
  });
}

function encounterPreparationViews(
  history: CanonicalBiomeHistory | BiomeHistoryPrefix,
): ReadonlyMap<string, HistoryStateView> {
  return new Map(history.rooms.map((room) => [semanticAddressKey(room.origin), room.preparation]));
}

function generation(
  catalog: Catalog,
  snapshot:
    CanonicalBiome | (MaterializedBiomePrefix & { readonly entryRoom: CanonicalAuthoredRoom }),
  history: CanonicalBiomeHistory | BiomeHistoryPrefix,
  routePosition: ResolvedRoutePosition,
  previousRuns: PreviousRuns,
  rewards: BiomeRewardSimulation,
  rewardProducers: RewardProducerCandidateArtifacts,
  roomLifecycles: RoomLifecycleCandidateArtifacts,
  traitOffers: TraitOfferCandidateArtifacts,
  levelResolutions: LevelResolutionCandidateArtifacts,
  encounterEntryVowRanks: ReadonlyMap<string, EncounterEntryVowRanks>,
  forcedChaosOccurrenceKeys?: ReadonlySet<string>,
  carriedRewardLookups?: Readonly<Record<string, readonly string[]>>,
): BiomeGenerationAssembly {
  const ordinary = evaluateBiomeRoomGenerationAssemblyInternal(
    catalog,
    snapshot,
    history,
    routePosition.ordinal,
    previousRuns,
    rewards.targetHistory,
    forcedChaosOccurrenceKeys,
    carriedRewardLookups,
  );
  const hub = evaluateHubDecisionGenerationInternal(catalog, snapshot, history);
  const gorgonStatus = rewards.frontier?.state.keepsakes.gorgon?.status;
  const encounters = evaluateEncounterCandidatesInternal(
    catalog,
    structurallyActiveEncounterRooms(snapshot),
    encounterPreparationViews(history),
    routePosition,
    rewards.figLeafPhaseCandidates,
    gorgonStatus,
    rewards.gorgonPhaseCandidates,
    rewards.nemesisRandomEventCandidates,
    history.events,
    history.rooms,
    encounterEntryVowRanks,
    rewards.targetHistory,
  );
  const encounterArtifacts = encounters.artifacts;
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
      createBiomeAddress(snapshot.routeKey, snapshot.biomeKey),
      ordinary.candidateArtifacts,
      rewardProducers,
      roomLifecycles,
      encounterArtifacts,
      traitOffers,
      levelResolutions,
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
      ordinary.chaos,
      ordinary.zagreusContracts,
    ),
    findingRegions: Object.freeze([
      ...ordinary.findingRegions,
      ...hub.findingRegions,
      ...encounters.findingRegions,
    ]),
  });
}

/** The stop's entry index, beside the coverage that names it only by its anchor. */
function roomStopEntry(
  evaluation: ProgressiveBiomeEvaluation,
): Pick<BiomeEvaluationBase, 'roomStopEntryIndex'> {
  return evaluation.roomStopEntryIndex === undefined
    ? {}
    : { roomStopEntryIndex: evaluation.roomStopEntryIndex };
}

function roomTimelineCoverage(
  evaluation: ProgressiveBiomeEvaluation,
): Pick<PrefixBiomeEvaluationCoverage, 'roomTimeline' | 'roomStop'> {
  return {
    ...(evaluation.roomTimeline === undefined ? {} : { roomTimeline: evaluation.roomTimeline }),
    ...(evaluation.roomStop === undefined ? {} : { roomStop: evaluation.roomStop }),
  };
}

export function materializedBiomePrefixCoveragePoint(
  prefix: MaterializedBiomePrefix,
): BiomeEvaluationPoint {
  if (prefix.frontier?.kind === 'exitDecision') {
    const lastTarget = prefix.frontier.targets.at(-1);
    return lastTarget === undefined
      ? Object.freeze({ owner: prefix.frontier.origin, checkpoint: 'beforeTargetGeneration' })
      : Object.freeze({ owner: lastTarget.origin, checkpoint: 'afterTargetGeneration' });
  }
  if (
    prefix.frontier?.kind === 'hubBoard' ||
    prefix.frontier?.kind === 'hubVisit' ||
    prefix.frontier?.kind === 'hubFountain'
  ) {
    if (prefix.frontier.kind === 'hubVisit' && 'phase' in prefix.frontier) {
      // The visit's target exists and is entered; its own side doors are not generated.
      if (prefix.frontier.phase === 'targetLifecycle') {
        return Object.freeze({
          owner: prefix.frontier.target.origin,
          checkpoint: 'afterTargetGeneration',
        });
      }
      if (prefix.frontier.phase === 'sideGeneration') {
        return Object.freeze({
          owner: prefix.frontier.origin,
          checkpoint: 'afterTargetGeneration',
        });
      }
      const lastLocal = prefix.frontier.enteredLocalRooms.at(-1);
      return Object.freeze({
        owner: lastLocal?.origin ?? prefix.frontier.origin,
        checkpoint: 'afterRoomLifecycle',
      });
    }
    const hub = [...prefix.decisions].reverse().find((decision) => decision.kind === 'hub');
    if (hub?.kind === 'hub') {
      const lastVisit = hub.visits.at(-1);
      if (lastVisit !== undefined) {
        const lastLocal = lastVisit.enteredLocalRooms.at(-1);
        return Object.freeze({
          owner: lastLocal?.origin ?? lastVisit.origin,
          checkpoint: 'afterRoomLifecycle',
        });
      }
      const lastTarget = hub.board.targets.at(-1);
      if (lastTarget !== undefined) {
        return Object.freeze({ owner: lastTarget.origin, checkpoint: 'afterTargetGeneration' });
      }
    }
    return Object.freeze({ owner: prefix.frontier.origin, checkpoint: 'beforeTargetGeneration' });
  }
  const last = prefix.decisions.at(-1);
  if (last === undefined) {
    if (prefix.entryRoom === undefined) {
      throw new ProjectSimulationContractError(`${prefix.biomeKey} has no prefix coverage owner`);
    }
    return Object.freeze({ owner: prefix.entryRoom.origin, checkpoint: 'beforeTargetGeneration' });
  }
  if (last.kind === 'batch') {
    return Object.freeze({ owner: last.selectedOrigin, checkpoint: 'afterTargetGeneration' });
  }
  return Object.freeze({ owner: last.origin, checkpoint: 'afterTargetGeneration' });
}

/**
 * The selected structure through the plan end, which the ended prefix already
 * is, with the end room's doors as its last batch, opened without a selection.
 */
function endedSnapshot(prefix: MaterializedBiomePrefix): CanonicalBiome {
  if (prefix.entryRoom === undefined)
    throw new ProjectSimulationContractError(`${prefix.biomeKey} plan end has no entry room`);
  const endDoors =
    prefix.frontier?.kind === 'exitDecision' && prefix.frontier.planEnd === true
      ? prefix.frontier.partialBatch
      : undefined;
  return Object.freeze({
    kind: 'biome',
    routeKey: prefix.routeKey,
    biomeKey: prefix.biomeKey,
    entryRoom: prefix.entryRoom,
    decisions:
      endDoors === undefined ? prefix.decisions : Object.freeze([...prefix.decisions, endDoors]),
    fixedRoomLinks: prefix.fixedRoomLinks ?? Object.freeze([]),
    biomeState: prefix.biomeState,
    ...(prefix.echoKeepsakeReplayResults === undefined
      ? {}
      : { echoKeepsakeReplayResults: prefix.echoKeepsakeReplayResults }),
  });
}

export function evaluateBiome(
  catalog: Catalog,
  routeKey: string,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
): ProjectBiomeEvaluation {
  return evaluateBiomeAssembly(catalog, routeKey, plan, context).evaluation;
}

/**
 * Replay one configured biome from the exact predecessor frontier already
 * attested by the selected project evaluation. Candidate families can change
 * the biome's authored plan without replaying unrelated routes or biomes.
 */
export function replayProjectBiomeFromEvaluatedPredecessor(
  catalog: Catalog,
  project: ProjectDocument,
  selected: ProjectEvaluation,
  biome: BiomeAddress,
): ProjectBiomeEvaluation {
  const route = project.route.routeKey === biome.routeKey ? project.route : undefined;
  const selectedRoute = selected.route.routeKey === biome.routeKey ? selected.route : undefined;
  const biomeIndex = route?.biomes.findIndex((candidate) => candidate.biomeKey === biome.biomeKey);
  if (
    route === undefined ||
    selectedRoute === undefined ||
    biomeIndex === undefined ||
    biomeIndex < 0
  ) {
    throw new ProjectSimulationContractError(
      `${biome.routeKey}/${biome.biomeKey} has no configured candidate replay context`,
    );
  }
  const plan = route.biomes[biomeIndex];
  if (plan === undefined) {
    throw new ProjectSimulationContractError(`${biome.biomeKey} candidate replay lost its plan`);
  }
  const previous = selectedRoute.biomes[biomeIndex - 1];
  if (
    previous !== undefined &&
    (previous.authoring !== 'complete' || previous.validity !== 'valid')
  ) {
    throw new ProjectSimulationContractError(
      `${biome.biomeKey} candidate replay predecessor is not complete and valid`,
    );
  }
  const routePosition = resolveRoutePosition(catalog, route, plan.biomeKey);
  return evaluateBiome(catalog, route.routeKey, plan, {
    routePosition,
    loadout: route.loadout,
    resourcePlacements: route.resourcePlacements,
    previousRuns: routePreviousRuns(route),
    ...(previous === undefined
      ? {}
      : {
          seed: progressiveSeed(previous),
        }),
  });
}

export function evaluateBiomeAssembly(
  catalog: Catalog,
  routeKey: string,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
  /** A mid-biome plan end; `plan` then already leaves out the end room's outgoing structure. */
  end?: OccurrenceId,
  /**
   * An earlier walk of this biome from the same predecessor, loadout and
   * route inputs: the walk continues from its latest room start whose
   * upstream is unchanged, or starts fresh.
   */
  previous?: BiomeRoomStarts,
): BiomeProjectEvaluationAssembly {
  const resume = previous === undefined ? undefined : resumeBiomeWalk(previous, plan);
  const walked: { starts?: BiomeRoomStarts } = {};
  const assembly = walkBiomeAssembly(
    catalog,
    routeKey,
    plan,
    resume === undefined ? context : Object.freeze({ ...context, resume }),
    end,
    walked,
  );
  const starts =
    walked.starts === undefined || !('history' in assembly.evaluation)
      ? undefined
      : startsWithinPublished(walked.starts, assembly.evaluation.history);
  return starts === undefined ? assembly : Object.freeze({ ...assembly, roomStarts: starts });
}

/** One walk of the biome; it reports the room starts it reached in `walked`. */
function walkBiomeAssembly(
  catalog: Catalog,
  routeKey: string,
  plan: AuthoredBiomePlan,
  context: ProgressiveBiomeContext,
  end: OccurrenceId | undefined,
  walked: { starts?: BiomeRoomStarts },
): BiomeProjectEvaluationAssembly {
  const origin = createBiomeAddress(routeKey, plan.biomeKey);
  const completeness = evaluateBiomeCompleteness(catalog, origin, plan, end);
  let endedProgressive: ReturnType<typeof evaluateProgressiveBiomeAssembly> | undefined;
  if (completeness.completion === 'ended') {
    const progressive = evaluateProgressiveBiomeAssembly(catalog, origin, plan, {
      ...context,
      planEnd: completeness.endOccurrenceId,
    });
    endedProgressive = progressive;
    if (progressive?.roomStarts !== undefined) walked.starts = progressive.roomStarts;
    if (progressive === null) {
      throw new ProjectSimulationContractError(
        `${plan.biomeKey} reached its plan end without a materialized prefix`,
      );
    }
    if (progressive.evaluation.blockedAt === undefined) {
      const coveragePrefix =
        progressive.evaluation.assessmentPrefix ?? progressive.evaluation.materializedPrefix;
      return Object.freeze({
        evaluation: Object.freeze({
          biomeKey: plan.biomeKey,
          origin,
          authoring: 'ended',
          validity: 'valid',
          planEnd: createOccurrenceAddress(origin, completeness.endOccurrenceId),
          snapshot: endedSnapshot(progressive.evaluation.materializedPrefix),
          coverage: Object.freeze({
            kind: 'prefix',
            through: materializedBiomePrefixCoveragePoint(coveragePrefix),
          }),
          materializedPrefix: progressive.evaluation.materializedPrefix,
          ...(progressive.evaluation.assessmentPrefix === undefined
            ? {}
            : { assessmentPrefix: progressive.evaluation.assessmentPrefix }),
          history: progressive.evaluation.history,
          roomGeneration: progressive.evaluation.roomGeneration,
          rewards: reconcileRunStateAvailability(
            progressive.evaluation.rewards,
            progressive.evaluation.rewards.runStateSnapshots,
            structurallyEligibleRunStateOwners(progressive.evaluation.materializedPrefix),
          ),
          findings: progressive.evaluation.findings,
        }),
        candidateArtifacts: progressive.candidateArtifacts,
      });
    }
  }
  if (completeness.completion !== 'complete') {
    const progressive =
      endedProgressive ?? evaluateProgressiveBiomeAssembly(catalog, origin, plan, context);
    if (progressive?.roomStarts !== undefined) walked.starts = progressive.roomStarts;
    if (progressive === null) {
      if (completeness.completion === 'ended')
        throw new ProjectSimulationContractError(`${plan.biomeKey} lost its plan-end prefix`);
      const requiredInput = completeness.requiredInput ?? completeness.frontier;
      return Object.freeze({
        evaluation: Object.freeze({
          biomeKey: plan.biomeKey,
          origin,
          authoring: 'incomplete',
          frontier: completeness.frontier,
          requiredInput,
          requiredInputRegion: authoringRegion(requiredInput),
          coverage: Object.freeze({ kind: 'none', reason: 'notEvaluated' }),
          findings: completeness.findings,
          issue: completenessIssue(completeness),
        }),
        candidateArtifacts: createEmptyBiomeCandidateArtifacts(origin),
      });
    }
    const blockedAt = progressive.evaluation.blockedAt;
    const incompleteStop = progressive.evaluation.blockedKind === 'incomplete';
    // A biome blocked before its plan end publishes that block as its frontier.
    const frontier = completeness.completion === 'incomplete' ? completeness.frontier : blockedAt;
    const issue =
      progressive.evaluation.issue ??
      (completeness.completion === 'incomplete' ? completenessIssue(completeness) : undefined);
    if (frontier === undefined || issue === undefined) {
      throw new ProjectSimulationContractError(
        `${plan.biomeKey} blocked before its plan end without a located issue`,
      );
    }
    const requiredInput =
      blockedAt === undefined
        ? completeness.completion === 'incomplete'
          ? (completeness.requiredInput ?? completeness.frontier)
          : undefined
        : incompleteStop
          ? blockedAt
          : undefined;
    const coveragePrefix =
      progressive.evaluation.assessmentPrefix ?? progressive.evaluation.materializedPrefix;
    const coveragePoint = materializedBiomePrefixCoveragePoint(coveragePrefix);
    const requiredInputLocation =
      requiredInput === undefined
        ? undefined
        : (progressive.evaluation.blockedLocation ??
          locateOwner(progressive.evaluation.materializedPrefix, requiredInput) ??
          (coveragePoint.checkpoint === 'beforeTargetGeneration'
            ? locateOwner(progressive.evaluation.materializedPrefix, coveragePoint.owner)
            : undefined));
    return Object.freeze({
      evaluation: Object.freeze({
        biomeKey: plan.biomeKey,
        origin,
        authoring: 'incomplete',
        frontier,
        issue,
        ...(requiredInput === undefined
          ? {}
          : {
              requiredInput,
              ...(requiredInputLocation === undefined ? {} : { requiredInputLocation }),
              requiredInputRegion:
                incompleteStop && progressive.evaluation.blockedRegionKey !== undefined
                  ? progressive.evaluation.blockedRegionKey
                  : authoringRegion(requiredInput),
            }),
        ...(blockedAt === undefined || incompleteStop ? {} : { validity: 'invalid' as const }),
        coverage: Object.freeze({
          kind: 'prefix',
          through: coveragePoint,
          ...(blockedAt === undefined ? {} : { blockedAt }),
          ...roomTimelineCoverage(progressive.evaluation),
        }),
        ...roomStopEntry(progressive.evaluation),
        materializedPrefix: progressive.evaluation.materializedPrefix,
        ...(progressive.evaluation.assessmentPrefix === undefined
          ? {}
          : { assessmentPrefix: progressive.evaluation.assessmentPrefix }),
        history: progressive.evaluation.history,
        roomGeneration: progressive.evaluation.roomGeneration,
        rewards: reconcileRunStateAvailability(
          progressive.evaluation.rewards,
          progressive.evaluation.rewards.runStateSnapshots,
          structurallyEligibleRunStateOwners(progressive.evaluation.materializedPrefix),
        ),
        findings:
          blockedAt === undefined || incompleteStop
            ? mergeFindingsByIdentity(completeness.findings, progressive.evaluation.findings)
            : progressive.evaluation.findings,
      }),
      candidateArtifacts: progressive.candidateArtifacts,
    });
  }
  const snapshot = materializeBiome(
    catalog,
    origin,
    context.routePosition,
    completeness,
    context.loadout,
    plan.echoKeepsakeReplayResults,
  );
  const seed: HistoryStateView | undefined = context.seed?.history.afterTransition;
  const figLeafState = figLeafLifecycleState(catalog, context);
  const pendingSpellDrop = pendingHermesSpellDropLifecycleState(context);
  const allSpellInvested = talentDropClosureLifecycleState(context);
  const composed = composeBiomeHistoryWithEncounterValidation(
    catalog,
    snapshot,
    context.routePosition,
    seed,
    figLeafState,
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank(context.loadout, context.seed?.rewardFrontier),
    context.resume?.composition,
  );
  if (composed.kind !== 'complete') {
    const progressive = evaluateProgressiveBiomeAssembly(
      catalog,
      origin,
      plan,
      context,
      canonicalBiomePrefix(snapshot),
    );
    if (progressive?.roomStarts !== undefined) walked.starts = progressive.roomStarts;
    if (progressive === null) {
      throw new ProjectSimulationContractError(
        `${plan.biomeKey} lifecycle block has no materialized progressive prefix`,
      );
    }
    // The progressive prefix stops at the same lifecycle block and publishes it.
    const blockedAt = progressive.evaluation.blockedAt;
    const issue = progressive.evaluation.issue;
    if (blockedAt === undefined || issue === undefined) {
      throw new ProjectSimulationContractError(
        `${plan.biomeKey} lifecycle block at ${semanticAddressKey(composed.blockedAt)} has no located repair owner`,
      );
    }
    const assessmentPrefix =
      progressive.evaluation.assessmentPrefix ?? progressive.evaluation.materializedPrefix;
    const reconciledRewards = reconcileRunStateAvailability(
      progressive.evaluation.rewards,
      progressive.evaluation.rewards.runStateSnapshots,
      structurallyEligibleRunStateOwners(progressive.evaluation.materializedPrefix),
    );
    const findings = progressive.evaluation.findings;
    return Object.freeze({
      evaluation: Object.freeze({
        biomeKey: plan.biomeKey,
        origin,
        authoring: 'complete',
        validity: 'invalid',
        ...(progressive.evaluation.blockedKind === 'incomplete'
          ? {
              requiredInput: blockedAt,
              ...(progressive.evaluation.blockedLocation === undefined
                ? {}
                : { requiredInputLocation: progressive.evaluation.blockedLocation }),
              requiredInputRegion:
                progressive.evaluation.blockedRegionKey ?? authoringRegion(blockedAt),
            }
          : {}),
        coverage: Object.freeze({
          kind: 'prefix',
          through: materializedBiomePrefixCoveragePoint(assessmentPrefix),
          blockedAt,
          ...roomTimelineCoverage(progressive.evaluation),
        }),
        ...roomStopEntry(progressive.evaluation),
        materializedPrefix: progressive.evaluation.materializedPrefix,
        ...(progressive.evaluation.assessmentPrefix === undefined
          ? {}
          : { assessmentPrefix: progressive.evaluation.assessmentPrefix }),
        history: progressive.evaluation.history,
        roomGeneration: progressive.evaluation.roomGeneration,
        rewards: reconciledRewards,
        findings,
        issue,
      }),
      candidateArtifacts: progressive.candidateArtifacts,
    });
  }
  const history = composed.history;
  const resources = judgeBiomeResourceTargets(
    catalog,
    routeKey,
    resourcePointForces(context),
    context.resourcePlacements,
    plan.topology,
    history,
  );
  const rewards = evaluateBiomeRewardsAssemblyInternal(
    catalog,
    snapshot,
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
  const completeStarts = biomeRoomStarts(plan, composed, rewards.roomStartWalks);
  if (completeStarts !== undefined) walked.starts = completeStarts;
  const roomGeneration = generation(
    catalog,
    snapshot,
    history,
    context.routePosition,
    context.previousRuns,
    rewards.simulation,
    rewards.producerArtifacts,
    rewards.lifecycleArtifacts,
    rewards.traitOfferArtifacts,
    rewards.levelResolutionArtifacts,
    rewards.encounterEntryVowRanks,
    context.forcedChaosOccurrenceKeys,
    context.seed?.rewardFrontier.state.rewardLookups,
  );
  const encounterArtifacts = roomGeneration.candidateArtifacts.encounters;
  const findings = Object.freeze([
    ...roomGeneration.validation.findings,
    ...rewards.simulation.findings,
  ]);
  if (roomGeneration.validation.validity === 'valid' && rewards.simulation.validity === 'valid') {
    return Object.freeze({
      evaluation: Object.freeze({
        biomeKey: plan.biomeKey,
        origin,
        authoring: 'complete',
        coverage: Object.freeze({ kind: 'complete' }),
        validity: 'valid',
        snapshot,
        history,
        roomGeneration: roomGeneration.validation,
        rewards: rewards.simulation,
        findings,
      }),
      candidateArtifacts: createBiomeCandidateArtifacts(
        roomGeneration.candidateArtifacts.origin,
        roomGeneration.candidateArtifacts.roomTargets,
        roomGeneration.candidateArtifacts.rewardProducers,
        roomGeneration.candidateArtifacts.roomLifecycles,
        encounterArtifacts,
        roomGeneration.candidateArtifacts.traitOffers,
        roomGeneration.candidateArtifacts.levelResolutions,
        rewards.judgmentArcanaArtifacts,
        rewards.keepsakeSelectionArtifacts,
        rewards.keepsakeEquipResultArtifacts,
        rewards.acquisitionConversionArtifacts,
        rewards.derivedAcquisitionEntryArtifacts,
        rewards.steadyGrowthArtifacts,
        rewards.purgingPoolArtifacts,
        rewards.hermesShrineArtifacts,
        rewards.stygianWellArtifacts,
        rewards.fountainRarityArtifacts,
        rewards.figurineArcanaArtifacts,
        rewards.transcendentEmbryoArtifacts,
        roomGeneration.candidateArtifacts.chaos,
        roomGeneration.candidateArtifacts.zagreusContracts,
        rewards.objectInteractionArtifacts,
      ),
    });
  }
  const selectedFindingRegions = Object.freeze([
    ...roomGeneration.findingRegions,
    ...rewards.findingRegions,
  ]);
  const progressive = evaluateProgressiveBiomeAssemblyFromSelectedProducts(
    catalog,
    origin,
    plan,
    context,
    Object.freeze({
      rewards: rewards.simulation,
      candidateArtifacts: createBiomeCandidateArtifacts(
        roomGeneration.candidateArtifacts.origin,
        roomGeneration.candidateArtifacts.roomTargets,
        roomGeneration.candidateArtifacts.rewardProducers,
        roomGeneration.candidateArtifacts.roomLifecycles,
        encounterArtifacts,
        roomGeneration.candidateArtifacts.traitOffers,
        roomGeneration.candidateArtifacts.levelResolutions,
        rewards.judgmentArcanaArtifacts,
        rewards.keepsakeSelectionArtifacts,
        rewards.keepsakeEquipResultArtifacts,
        rewards.acquisitionConversionArtifacts,
        rewards.derivedAcquisitionEntryArtifacts,
        rewards.steadyGrowthArtifacts,
        rewards.purgingPoolArtifacts,
        rewards.hermesShrineArtifacts,
        rewards.stygianWellArtifacts,
        rewards.fountainRarityArtifacts,
        rewards.figurineArcanaArtifacts,
        rewards.transcendentEmbryoArtifacts,
        roomGeneration.candidateArtifacts.chaos,
        roomGeneration.candidateArtifacts.zagreusContracts,
        rewards.objectInteractionArtifacts,
      ),
      history: Object.freeze({
        routeKey: history.routeKey,
        biomeKey: history.biomeKey,
        events: history.events,
        ledgers: history.ledgers,
        rooms: history.rooms,
        current: history.afterTransition,
        biomeStart: history.biomeStart,
        viewsBySequence: history.viewsBySequence,
      }),
      roomGeneration: roomGeneration.validation,
      findingRegions: selectedFindingRegions,
      rewardsThrough: rewards.through,
      reachedActions: composed.reachedActions,
    }),
    canonicalBiomePrefix(snapshot),
  );
  if (progressive === null) {
    throw new ProjectSimulationContractError(
      `${plan.biomeKey} invalid complete biome has no materialized progressive prefix`,
    );
  }
  const assessmentPrefix =
    progressive.evaluation.assessmentPrefix ?? progressive.evaluation.materializedPrefix;
  const reconciledRewards = reconcileRunStateAvailability(
    progressive.evaluation.rewards,
    progressive.evaluation.rewards.runStateSnapshots,
    structurallyEligibleRunStateOwners(progressive.evaluation.materializedPrefix),
  );
  return Object.freeze({
    evaluation: Object.freeze({
      biomeKey: plan.biomeKey,
      origin,
      authoring: 'complete',
      validity: 'invalid',
      ...(progressive.evaluation.blockedKind === 'incomplete' &&
      progressive.evaluation.blockedAt !== undefined
        ? {
            requiredInput: progressive.evaluation.blockedAt,
            ...(progressive.evaluation.blockedLocation === undefined
              ? {}
              : { requiredInputLocation: progressive.evaluation.blockedLocation }),
            requiredInputRegion:
              progressive.evaluation.blockedRegionKey ??
              authoringRegion(progressive.evaluation.blockedAt),
          }
        : {}),
      coverage: Object.freeze({
        kind: 'prefix',
        through: materializedBiomePrefixCoveragePoint(assessmentPrefix),
        ...(progressive.evaluation.blockedAt === undefined
          ? {}
          : { blockedAt: progressive.evaluation.blockedAt }),
        ...roomTimelineCoverage(progressive.evaluation),
      }),
      ...roomStopEntry(progressive.evaluation),
      materializedPrefix: progressive.evaluation.materializedPrefix,
      ...(progressive.evaluation.assessmentPrefix === undefined
        ? {}
        : { assessmentPrefix: progressive.evaluation.assessmentPrefix }),
      history: progressive.evaluation.history,
      roomGeneration: progressive.evaluation.roomGeneration,
      rewards: reconciledRewards,
      findings: progressive.evaluation.findings,
      ...(progressive.evaluation.issue === undefined
        ? {}
        : { issue: progressive.evaluation.issue }),
    }),
    candidateArtifacts: progressive.candidateArtifacts,
  });
}
