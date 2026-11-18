import { routePreviousRuns } from '../../authored-project/previous-runs';
import type { OccurrenceId } from '../../authored-project/model';
import type { Catalog } from '../../catalog-schema';
import { deriveNpcShoppingExecutionPolicy } from '../encounters/npc-shopping';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createRouteAddress,
  createKeepsakeEquipResultAddress,
  createStartingRewardAddress,
  createRouteStartKeepsakeSelectionAddress,
  semanticAddressKey,
  type SemanticAddress,
} from '../../authored-project/addresses';
import type {
  AuthoredBiomePlan,
  AuthoredRoutePlan,
  ProjectDocument,
  ResourcePlacements,
  RouteLoadout,
} from '../../authored-project/model';
import { resolveRoutePosition } from '../../authored-project/route-context';
import { routeBindsRunStartReward } from '../../authored-project/route-profile';
import { forcedChaosOccurrenceKeysForRoute } from '../../authored-project/chaos-gate-reconciliation';
import {
  createProjectCandidateArtifacts,
  type BiomeCandidateArtifacts,
} from './candidate-artifacts';
import {
  type KeepsakeDraftEquipResult,
  type KeepsakeSelectionCandidateCapability,
} from '../keepsakes/candidate-artifacts';
import {
  assessExperimentalHammerEquipResult,
  assessJeweledPomEquipResult,
  assessTranscendentEmbryoBlessing,
} from '../keepsakes/trait-effects';
import { createKeepsakeState, keepsakeEquipResultKind } from '../keepsakes/state';
import { createArcanaFearState } from '../arcana-fear';
import { createStartingRewardCandidateCapability } from '../candidates/reward-producer';
import { createInitialSimulationState } from '../state/construction';
import { createRouteStartHistoryView } from '../history/fold';
import type { SemanticFinding } from '../model';
import { createAssessmentIssue, type AssessmentIssue } from '../assessment-issue';
import { assessAuthoredHexTree } from '../../authored-project/traits/hex-tree';
import { hexTreeFindings } from '../rewards/trait-settlement/hex-settlement';
import { authoringRegion } from '../finding-regions';
import { resolveAuthoringBoundary } from '../progressive/authoring-boundary';
import { progressiveSeed } from '../progressive/biome';
import {
  deriveResourceExecutionPolicy,
  legalResourceTargets,
  walkedResourceAppearances,
} from '../resources';
import { resourcePointForces } from '../resources';
import {
  candidateArtifactsForProjectEvaluationAssembly,
  createExactProjectEvaluationAssembly,
  ProjectSimulationContractError,
  roomStartsForProjectEvaluationAssembly,
  type BiomeResumeRecord,
} from './project-evaluation-assembly';
import { withStoredPositions } from '../materialization/stored-positions';
import { evaluateBiomeAssembly } from './biome-evaluation';
import { resolveBiomePlanEnd, roomsBehindEndDoors } from '../plan-end';
import {
  routeStatus,
  summarizeRoute,
  type ActiveRouteBiome,
  type ProjectBiomeEvaluation,
  type ProjectEvaluation,
  type PublishedBiomeEvaluation,
  type ProjectEvaluationAssembly,
  type AuthoringHorizon,
  type ProjectRouteEvaluation,
} from './evaluation-products';

function assertProjectMatchesCatalog(catalog: Catalog, project: ProjectDocument): void {
  if (project.catalogVersion !== catalog.version) {
    throw new ProjectSimulationContractError(
      `project catalog ${project.catalogVersion} does not match ${catalog.version}`,
    );
  }
  const declaration = catalog.routes.byKey[project.route.routeKey];
  if (declaration === undefined) {
    throw new ProjectSimulationContractError(`project route ${project.route.routeKey} is unknown`);
  }
  for (const [biomeIndex, plan] of project.route.biomes.entries()) {
    if (plan.biomeKey !== project.route.itineraryBiomeKeys[biomeIndex]) {
      throw new ProjectSimulationContractError(
        `${project.route.routeKey} biome ${biomeIndex} is not the authored route prefix`,
      );
    }
  }
}

interface RouteProjectEvaluationAssembly {
  readonly evaluation: ProjectRouteEvaluation;
  readonly candidateArtifacts: readonly BiomeCandidateArtifacts[];
  readonly routeStartKeepsakes: ReadonlyMap<string, KeepsakeSelectionCandidateCapability>;
  readonly routeStartKeepsakeEquipResults: ReadonlyMap<
    string,
    import('../keepsakes/candidate-artifacts').KeepsakeEquipResultCandidateCapability
  >;
  readonly routeStartRewards: ReadonlyMap<
    string,
    import('../candidates/reward-producer').StartingRewardCandidateCapability
  >;
  readonly authoringHorizon: AuthoringHorizon;
  readonly roomStarts: readonly (BiomeResumeRecord | undefined)[];
}

function normalizeAuthoringHorizonPredecessor(evaluation: ProjectBiomeEvaluation): SemanticAddress {
  const input = evaluation.requiredInput;
  if (input === undefined) {
    throw new ProjectSimulationContractError(
      `${evaluation.biomeKey} incomplete evaluation has no repair target`,
    );
  }

  const prefix = 'materializedPrefix' in evaluation ? evaluation.materializedPrefix : undefined;
  if (prefix !== undefined)
    return resolveAuthoringBoundary(prefix, landedOutcomeOccurrence(evaluation) ?? input);
  if (input.kind === 'biome' || input.kind === 'biomeField') return input;
  return createBiomeAddress(evaluation.origin.routeKey, evaluation.origin.biomeKey);
}

/** An automatic outcome is addressed by its source; it blocks where its cycle landed. */
function landedOutcomeOccurrence(evaluation: ProjectBiomeEvaluation): SemanticAddress | undefined {
  const input = evaluation.requiredInput;
  const occurrenceId = evaluation.requiredInputLocation?.roomOccurrenceId;
  return (input?.kind === 'steadyGrowthOutcome' || input?.kind === 'transcendentEmbryoOutcome') &&
    occurrenceId !== undefined
    ? createOccurrenceAddress(evaluation.origin, occurrenceId as OccurrenceId)
    : undefined;
}

type BiomeAssembly = ReturnType<typeof evaluateBiomeAssembly>;

/**
 * A biome's assembly before its plan stored the positions its walk drew: the
 * walk stands, and only the materialized copies of those positions change.
 */
function withBiomeStoredPositions(earlier: BiomeAssembly, plan: AuthoredBiomePlan): BiomeAssembly {
  const evaluation = earlier.evaluation;
  const stored = {
    ...('snapshot' in evaluation
      ? { snapshot: withStoredPositions(evaluation.snapshot, plan) }
      : {}),
    ...('materializedPrefix' in evaluation
      ? { materializedPrefix: withStoredPositions(evaluation.materializedPrefix, plan) }
      : {}),
    ...('assessmentPrefix' in evaluation && evaluation.assessmentPrefix !== undefined
      ? { assessmentPrefix: withStoredPositions(evaluation.assessmentPrefix, plan) }
      : {}),
  } as Partial<ProjectBiomeEvaluation>;
  const keys = Object.keys(stored) as (keyof ProjectBiomeEvaluation)[];
  // Storing drawn positions leaves the walk, and so its room starts, unchanged.
  const roomStarts =
    earlier.roomStarts === undefined ? undefined : Object.freeze({ ...earlier.roomStarts, plan });
  if (keys.every((key) => stored[key] === evaluation[key]))
    return roomStarts === undefined ? earlier : Object.freeze({ ...earlier, roomStarts });
  return Object.freeze({
    evaluation: Object.freeze({ ...evaluation, ...stored }) as ProjectBiomeEvaluation,
    candidateArtifacts: earlier.candidateArtifacts,
    ...(roomStarts === undefined ? {} : { roomStarts }),
  });
}

// Completed biomes by predecessor evaluation (the catalog for the first biome),
// then plan, loadout and the route-wide inputs this biome reads.
const biomeAssemblies = new WeakMap<
  object,
  WeakMap<AuthoredBiomePlan, WeakMap<RouteLoadout, Map<string, BiomeAssembly>>>
>();

function evaluateCachedBiomeAssembly(
  catalog: Catalog,
  routeKey: string,
  plan: AuthoredBiomePlan,
  predecessor: ProjectBiomeEvaluation | undefined,
  context: Parameters<typeof evaluateBiomeAssembly>[3],
  end: OccurrenceId | undefined,
  /** This biome's assembly before only its drawn positions were stored. */
  unstored: BiomeAssembly | undefined,
  /** This biome's room starts from an earlier evaluation of the route. */
  earlier: BiomeResumeRecord | undefined,
): { readonly assembled: BiomeAssembly; readonly record: BiomeResumeRecord | undefined } {
  const biome = createBiomeAddress(routeKey, plan.biomeKey);
  const forcedChaos = (plan.topology?.occurrences ?? [])
    .map((occurrence) =>
      semanticAddressKey(createOccurrenceAddress(biome, occurrence.occurrenceId)),
    )
    .filter((key) => context.forcedChaosOccurrenceKeys?.has(key) === true)
    .sort();
  const placements = Object.entries(context.resourcePlacements).filter(
    ([, placement]) => placement?.biomeKey === plan.biomeKey,
  );
  // Earlier biomes' targets reach this one through its predecessor's history.
  const key = JSON.stringify([
    context.routePosition,
    forcedChaos,
    placements,
    routePreviousRuns(context),
    end ?? null,
  ]);
  const owner = predecessor ?? catalog;
  let byPlan = biomeAssemblies.get(owner);
  if (byPlan === undefined) biomeAssemblies.set(owner, (byPlan = new WeakMap()));
  let byLoadout = byPlan.get(plan);
  if (byLoadout === undefined) byPlan.set(plan, (byLoadout = new WeakMap()));
  let byInputs = byLoadout.get(context.loadout);
  if (byInputs === undefined) byLoadout.set(context.loadout, (byInputs = new Map()));
  const record = (assembled: BiomeAssembly) => ({
    assembled,
    record:
      assembled.roomStarts === undefined
        ? undefined
        : Object.freeze({ owner, loadout: context.loadout, key, starts: assembled.roomStarts }),
  });
  const cached = byInputs.get(key);
  if (cached !== undefined) return record(cached);
  // A walk from the same predecessor, loadout and route inputs may continue from a room start.
  const continued =
    earlier !== undefined &&
    earlier.owner === owner &&
    earlier.loadout === context.loadout &&
    earlier.key === key
      ? earlier.starts
      : undefined;
  const assembled =
    unstored === undefined
      ? evaluateBiomeAssembly(catalog, routeKey, plan, context, end, continued)
      : withBiomeStoredPositions(unstored, plan);
  byInputs.set(key, assembled);
  return record(assembled);
}

/** A placement in a room behind the end room's doors is past the end, like the room. */
function withoutPlacementsBehindEndDoors<
  Context extends { readonly resourcePlacements: ResourcePlacements },
>(context: Context, plan: AuthoredBiomePlan, end: OccurrenceId): Context {
  if (plan.topology === null) return context;
  const behind = roomsBehindEndDoors(plan.topology, end);
  const placements = context.resourcePlacements;
  if (
    !Object.values(placements).some(
      (placement) => placement?.biomeKey === plan.biomeKey && behind.has(placement.occurrenceId),
    )
  )
    return context;
  return Object.freeze({
    ...context,
    resourcePlacements: Object.freeze(
      Object.fromEntries(
        Object.entries(placements).map(([family, placement]) => [
          family,
          placement?.biomeKey === plan.biomeKey && behind.has(placement.occurrenceId)
            ? null
            : placement,
        ]),
      ),
    ) as ResourcePlacements,
  });
}

function evaluateRouteAssembly(
  catalog: Catalog,
  route: AuthoredRoutePlan,
  unstored?: ProjectEvaluationAssembly,
  /** An earlier evaluation of the route whose biome walks this one may continue. */
  earlier?: ProjectEvaluationAssembly,
): RouteProjectEvaluationAssembly {
  const earlierStarts =
    earlier === undefined || earlier.project.route.routeKey !== route.routeKey
      ? []
      : roomStartsForProjectEvaluationAssembly(earlier);
  const unstoredStarts =
    unstored === undefined ? [] : roomStartsForProjectEvaluationAssembly(unstored);
  const roomStarts: (BiomeResumeRecord | undefined)[] = [];
  const unstoredArtifacts =
    unstored === undefined ? undefined : candidateArtifactsForProjectEvaluationAssembly(unstored);
  const unstoredBiome = (index: number, plan: AuthoredBiomePlan): BiomeAssembly | undefined => {
    if (unstored === undefined || unstoredArtifacts === undefined) return undefined;
    const evaluation = unstored.evaluation.route.biomes[index];
    const candidateArtifacts =
      evaluation === undefined ? undefined : unstoredArtifacts.biomeAt(evaluation.origin);
    if (evaluation?.biomeKey !== plan.biomeKey || candidateArtifacts === undefined)
      throw new ProjectSimulationContractError(
        `${plan.biomeKey} was not walked before its positions were stored`,
      );
    const starts = unstoredStarts[index]?.starts;
    return {
      evaluation,
      candidateArtifacts,
      ...(starts === undefined ? {} : { roomStarts: starts }),
    };
  };
  const forcedChaos = forcedChaosOccurrenceKeysForRoute(route, catalog);
  const evaluations: ProjectBiomeEvaluation[] = [];
  const candidateArtifacts: BiomeCandidateArtifacts[] = [];
  const completeValidPrefix: string[] = [];
  const findings: SemanticFinding[] = [];
  let active: ActiveRouteBiome | null = null;
  let blockedSuffix: readonly string[] = Object.freeze([]);
  let afterPlanEnd: readonly string[] | undefined;
  let routeStartBlock: 'incomplete' | 'invalid' | null = null;
  let routeStartIssue: AssessmentIssue | undefined;
  let planEndBlock: AssessmentIssue | undefined;
  let validEnd: 'terminal' | 'cut' | null = null;
  let authoringHorizon: AuthoringHorizon = Object.freeze({ kind: 'open' });
  const routeStartKeepsakes = new Map<string, KeepsakeSelectionCandidateCapability>();
  const routeStartKeepsakeEquipResults = new Map<
    string,
    import('../keepsakes/candidate-artifacts').KeepsakeEquipResultCandidateCapability
  >();
  const routeStartRewards = new Map<
    string,
    import('../candidates/reward-producer').StartingRewardCandidateCapability
  >();
  const startingReward = createStartingRewardAddress(route.routeKey);
  const routeStart = createRouteStartKeepsakeSelectionAddress(route.routeKey);
  const runStartReward = routeBindsRunStartReward(catalog, route.routeKey);
  const startArcanaFear = createArcanaFearState(catalog, route.loadout);
  // The reached route-start snapshot for a starting keepsake with an equip result: declared
  // loadout identity and the configured Arcana/Fear frontier, before the result applies.
  const routeStartEquipResult = (keepsakeKey: string): KeepsakeDraftEquipResult | undefined => {
    const keepsake = catalog.keepsakes.byKey[keepsakeKey];
    const resultKind = keepsakeEquipResultKind(catalog, keepsakeKey);
    if (keepsake === undefined || resultKind === undefined) return undefined;
    const effect = keepsake.effect;
    const state = createInitialSimulationState(
      catalog,
      route.loadout,
      keepsakeKey,
      startArcanaFear,
      Object.freeze({
        routePosition: resolveRoutePosition(catalog, route, route.itineraryBiomeKeys[0]!),
        historyView: createRouteStartHistoryView(),
      }),
    );
    return Object.freeze({
      result: createKeepsakeEquipResultAddress(routeStart, resultKind),
      capability: Object.freeze({
        state,
        ...(effect?.kind === 'transcendentEmbryo'
          ? { transcendentEmbryoRarity: effect.blessingRarityByRank[keepsake.rank] }
          : {}),
      }),
    });
  };
  const routeStartResult =
    route.loadout.startingKeepsakeKey === null
      ? undefined
      : routeStartEquipResult(route.loadout.startingKeepsakeKey);
  routeStartKeepsakes.set(
    semanticAddressKey(routeStart),
    Object.freeze({
      state:
        routeStartResult?.capability.state.keepsakes ??
        createKeepsakeState(catalog, route.loadout.startingKeepsakeKey, startArcanaFear),
      encounterBlockedKeepsakeKeys: Object.freeze([]),
      equipResultFor: routeStartEquipResult,
    }),
  );
  // Aspect of Selene's Sky Fall tree is installed before any route-start effect.
  const aspectHexTree = route.loadout.aspectHexTree;
  const aspectHexFindings =
    aspectHexTree === undefined
      ? []
      : hexTreeFindings(
          createRouteAddress(route.routeKey),
          'SpellMoonBeamTrait',
          assessAuthoredHexTree(catalog, 'SpellMoonBeamTrait', aspectHexTree),
          'routeStart',
        );
  if (aspectHexFindings.length > 0) {
    findings.push(...aspectHexFindings);
    routeStartBlock = 'invalid';
    const origin = aspectHexFindings[0]!.origin;
    routeStartIssue = createAssessmentIssue(origin, authoringRegion(origin), findings);
  }
  if (routeStartResult !== undefined) {
    const { result, capability } = routeStartResult;
    const frontier = capability;
    const keepsakeKey = route.loadout.startingKeepsakeKey!;
    const authored = route.loadout.keepsakeEquipResults;
    if (authored?.[result.resultKind] === undefined) {
      if (routeStartBlock === null) {
        routeStartBlock = 'incomplete';
        authoringHorizon = Object.freeze({
          kind: 'incomplete',
          blockedAfter: result,
        });
      }
      findings.push(
        Object.freeze({
          code: 'keepsakeEquipResultMissing',
          phase: 'rewardGeneration',
          origin: result,
          evidence: Object.freeze({ keepsakeKey }),
        }),
      );
    } else if (
      !(result.resultKind === 'jeweledPom'
        ? assessJeweledPomEquipResult(
            catalog,
            authored.jeweledPom!,
            frontier.state,
            frontier.state.keepsakes.fatedStatus,
          ).legal
        : result.resultKind === 'experimentalHammer'
          ? assessExperimentalHammerEquipResult(
              catalog,
              authored.experimentalHammer!,
              frontier.state,
            ).legal
          : assessTranscendentEmbryoBlessing(
              catalog,
              authored.transcendentEmbryo!,
              frontier.state.traitHistory,
              frontier.transcendentEmbryoRarity!,
              {
                aspectKey: frontier.state.equipment.aspectKey,
                routeKey: frontier.state.reached.routePosition.routeKey,
              },
            ).legal)
    ) {
      if (routeStartBlock === null) routeStartBlock = 'invalid';
      findings.push(
        Object.freeze({
          code: 'keepsakeEquipResultUnavailable',
          phase: 'rewardGeneration',
          origin: result,
          evidence: Object.freeze({ keepsakeKey }),
        }),
      );
    }
    if (routeStartBlock !== null && routeStartIssue === undefined)
      routeStartIssue = createAssessmentIssue(result, authoringRegion(result), findings);
    routeStartKeepsakeEquipResults.set(semanticAddressKey(result), capability);
  }
  if (runStartReward && routeStartBlock === null) {
    routeStartRewards.set(
      semanticAddressKey(startingReward),
      createStartingRewardCandidateCapability(
        catalog,
        route.routeKey,
        startingReward,
        route.loadout,
        resolveRoutePosition(catalog, route, route.itineraryBiomeKeys[0]!),
      ),
    );
  }
  if (runStartReward && route.biomes.length > 0 && route.loadout.startingReward === null) {
    findings.push(
      Object.freeze({
        code: 'rewardMissing',
        phase: 'rewardGeneration',
        origin: startingReward,
        evidence: Object.freeze({ source: 'runStart' }),
      }),
    );
    if (routeStartBlock === null) {
      routeStartBlock = 'incomplete';
      authoringHorizon = Object.freeze({ kind: 'incomplete', blockedAfter: startingReward });
      routeStartIssue = createAssessmentIssue(
        startingReward,
        authoringRegion(startingReward),
        findings,
      );
    }
  }
  if (routeStartBlock !== null) {
    blockedSuffix = Object.freeze(route.biomes.map((biome) => biome.biomeKey));
  }
  for (const [index, plan] of routeStartBlock === null ? route.biomes.entries() : []) {
    const previous = evaluations.at(-1);
    if (previous?.authoring === 'incomplete' && previous.validity !== 'invalid') {
      throw new ProjectSimulationContractError('incomplete biome cannot seed route continuation');
    }
    if (previous?.validity === 'invalid') {
      throw new ProjectSimulationContractError('invalid biome cannot seed route continuation');
    }
    const seed =
      previous?.authoring === 'complete' && previous.validity === 'valid'
        ? progressiveSeed(previous)
        : undefined;
    const routePosition = resolveRoutePosition(catalog, route, plan.biomeKey);
    const biomeEnd =
      route.planEnd?.biomeKey === plan.biomeKey
        ? resolveBiomePlanEnd(catalog, routePosition, plan, route.planEnd.occurrenceId)
        : undefined;
    const context = Object.freeze({
      routePosition,
      forcedChaosOccurrenceKeys: forcedChaos,
      loadout: route.loadout,
      resourcePlacements: route.resourcePlacements,
      previousRuns: routePreviousRuns(route),
      ...(seed === undefined ? {} : { seed }),
    });
    const walked =
      biomeEnd?.kind === 'cut'
        ? evaluateCachedBiomeAssembly(
            catalog,
            route.routeKey,
            biomeEnd.plan,
            previous,
            withoutPlacementsBehindEndDoors(context, biomeEnd.plan, biomeEnd.occurrenceId),
            biomeEnd.occurrenceId,
            unstoredBiome(index, plan),
            earlierStarts[index],
          )
        : evaluateCachedBiomeAssembly(
            catalog,
            route.routeKey,
            plan,
            previous,
            context,
            undefined,
            unstoredBiome(index, plan),
            earlierStarts[index],
          );
    roomStarts.push(walked.record);
    const assembled = walked.assembled;
    const evaluation = assembled.evaluation;
    evaluations.push(evaluation);
    candidateArtifacts.push(assembled.candidateArtifacts);
    findings.push(...evaluation.findings);
    if (evaluation.authoring === 'incomplete' || evaluation.validity === 'invalid') {
      if (evaluation.requiredInput !== undefined) {
        const blockedAfter = normalizeAuthoringHorizonPredecessor(evaluation);
        authoringHorizon = Object.freeze({
          kind: 'incomplete',
          blockedAfter,
        });
      }
      active = Object.freeze({
        kind:
          evaluation.requiredInput !== undefined || evaluation.validity !== 'invalid'
            ? 'incomplete'
            : 'invalid',
        biomeKey: evaluation.biomeKey,
      });
      blockedSuffix = Object.freeze(route.biomes.slice(index + 1).map((biome) => biome.biomeKey));
      break;
    }
    if (biomeEnd === undefined) {
      completeValidPrefix.push(evaluation.biomeKey);
      continue;
    }
    afterPlanEnd = Object.freeze(route.biomes.slice(index + 1).map((biome) => biome.biomeKey));
    if (biomeEnd.kind === 'unreached') {
      // The end names a room off the selected spine; the route still stops here.
      const origin = createRouteAddress(route.routeKey);
      const unreached: SemanticFinding = Object.freeze({
        code: 'planEndUnreached',
        phase: 'completeness',
        origin,
        evidence: Object.freeze({
          biomeKey: plan.biomeKey,
          occurrenceId: biomeEnd.occurrenceId,
        }),
      });
      findings.push(unreached);
      planEndBlock = createAssessmentIssue(origin, authoringRegion(origin), [unreached]);
      active = Object.freeze({ kind: 'invalid', biomeKey: evaluation.biomeKey });
      break;
    }
    if (evaluation.authoring === 'complete') completeValidPrefix.push(evaluation.biomeKey);
    const endRoom = createOccurrenceAddress(evaluation.origin, biomeEnd.occurrenceId);
    authoringHorizon = Object.freeze({ kind: 'ended', blockedAfter: endRoom });
    validEnd = evaluation.authoring === 'complete' ? 'terminal' : 'cut';
    break;
  }
  const frozenEvaluations = Object.freeze(evaluations);
  // An ended biome publishes its rooms through the end like a complete one.
  const completeValidEvaluations = frozenEvaluations.filter(
    (evaluation): evaluation is PublishedBiomeEvaluation => 'snapshot' in evaluation,
  );
  const publishedAppearances = walkedResourceAppearances(completeValidEvaluations);
  const resources = deriveResourceExecutionPolicy(
    catalog,
    route.routeKey,
    resourcePointForces(route),
    publishedAppearances,
    legalResourceTargets(
      catalog,
      route.routeKey,
      resourcePointForces(route),
      route.resourcePlacements,
      publishedAppearances,
    ),
  );
  const processing = Object.freeze({
    completeValidPrefix: Object.freeze(completeValidPrefix),
    active,
    blockedSuffix,
    ...(afterPlanEnd === undefined ? {} : { afterPlanEnd }),
  });
  const status = routeStatus(
    route.biomes.length,
    frozenEvaluations,
    routeStartBlock ?? (planEndBlock === undefined ? null : 'invalid'),
  );
  const issue =
    status === 'empty' ? undefined : (routeStartIssue ?? planEndBlock ?? evaluations.at(-1)?.issue);
  if ((status === 'incomplete' || status === 'invalid') && issue === undefined)
    throw new ProjectSimulationContractError('blocked route has no selected assessment issue');
  return Object.freeze({
    evaluation: Object.freeze({
      routeKey: route.routeKey,
      status,
      configuredBiomeKeys: Object.freeze(route.biomes.map((biome) => biome.biomeKey)),
      biomes: frozenEvaluations,
      processing,
      ...(issue === undefined ? {} : { issue }),
      findings: Object.freeze(findings),
      summary: summarizeRoute(route.biomes.length, frozenEvaluations, processing, validEnd),
      resources,
      npcShopping: deriveNpcShoppingExecutionPolicy(
        catalog,
        frozenEvaluations.flatMap((biome) => ('history' in biome ? [biome.history] : [])),
      ),
    }),
    candidateArtifacts: Object.freeze(candidateArtifacts),
    routeStartKeepsakes,
    routeStartKeepsakeEquipResults,
    routeStartRewards,
    authoringHorizon,
    roomStarts: Object.freeze(roomStarts),
  });
}

export function simulateProject(catalog: Catalog, project: ProjectDocument): ProjectEvaluation {
  return simulateProjectAssembly(catalog, project).evaluation;
}

/**
 * The evaluation of `project`. `previous`, an earlier evaluation of the same
 * route such as the one an edit started from, lets each biome's walk continue
 * from the latest room start whose upstream the project leaves unchanged; the
 * result is the one a fresh evaluation gives.
 */
export function simulateProjectAssembly(
  catalog: Catalog,
  project: ProjectDocument,
  previous?: ProjectEvaluationAssembly,
): ProjectEvaluationAssembly {
  return assembleProject(catalog, project, undefined, previous);
}

/**
 * The evaluation of `project`, the plan `unstored` evaluated with only the
 * blank positions its walk drew now stored. Storing a drawn position leaves
 * the walk unchanged, so every walked product is reused and only the
 * materialized copies of the stored positions are re-read.
 */
export function simulateStoredPositionsAssembly(
  catalog: Catalog,
  unstored: ProjectEvaluationAssembly,
  project: ProjectDocument,
): ProjectEvaluationAssembly {
  if (project.route.loadout !== unstored.project.route.loadout)
    throw new ProjectSimulationContractError('storing positions changed the route loadout');
  return assembleProject(catalog, project, unstored);
}

function assembleProject(
  catalog: Catalog,
  project: ProjectDocument,
  unstored: ProjectEvaluationAssembly | undefined,
  earlier?: ProjectEvaluationAssembly,
): ProjectEvaluationAssembly {
  assertProjectMatchesCatalog(catalog, project);
  const assembledRoute = evaluateRouteAssembly(catalog, project.route, unstored, earlier);
  const route = assembledRoute.evaluation;
  const evaluation = Object.freeze({
    status: route.status,
    projectId: project.projectId,
    catalogVersion: project.catalogVersion,
    route,
    ...(route.issue === undefined ? {} : { issue: route.issue }),
    findings: Object.freeze(route.findings),
    summary: route.summary,
    authoringHorizon: assembledRoute.authoringHorizon,
  });
  return createExactProjectEvaluationAssembly(
    project,
    evaluation,
    createProjectCandidateArtifacts(
      assembledRoute.candidateArtifacts,
      assembledRoute.routeStartKeepsakes,
      assembledRoute.routeStartKeepsakeEquipResults,
      assembledRoute.routeStartRewards,
    ),
    assembledRoute.roomStarts,
  );
}
