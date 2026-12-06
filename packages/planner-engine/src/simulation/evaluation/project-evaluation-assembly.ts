import type { OccurrenceId, RouteLoadout } from '../../authored-project/model';
import type { Catalog } from '../../catalog-schema';
import {
  createBiomeAddress,
  createEncounterPhaseAddress,
  createOccurrenceAddress,
  semanticAddressKey,
  type AcquisitionEntryAddress,
  type AcquisitionSiteAddress,
  type AcquisitionRoleAddress,
  type EncounterPhaseAddress,
  type KeepsakeEquipResultAddress,
  type LevelResolutionAddress,
  type NemesisRandomEventAddress,
  type TraitOfferAddress,
  type ShopOfferAddress,
  type InfernalContractPedestalAddress,
  type OccurrenceAddress,
  type HubRerollAddress,
  type PhantomExitAddress,
  type RoomActionAddress,
  type RoomActionSemanticAddress,
  type StartingRewardAddress,
} from '../../authored-project/addresses';
import type {
  ForfeitOnionCapability,
  UnsettledPickupSource,
} from '../rewards/acquisition/artifacts';
import type { ForfeitOnionOwner } from '../generation/door-preview';
import type { GeneratedEncounterCandidateCapability } from '../encounters/generation-preparation';
import type { InfiniteRosterCandidateCapability } from '../encounters/infinite-roster';
import type { BiomeRoomStarts } from './room-starts';
import type { ProjectCommand } from '../../authored-project/commands/types';
import type { CountedRewardBinding, ShopSlotAssessment } from '../../reward-kernel';
import type { ProjectDocument } from '../../authored-project/model';
import {
  candidateBiome,
  candidateBiomeRooms,
  prefixAuthoredRooms,
} from '../candidates/evaluated-biome';
import { shopPurchaseBounds } from '../../authored-project/room-actions/domain';
import { roomActionRowContact } from '../room-actions';
import type { ProjectCandidateArtifacts } from './candidate-artifacts';
import type {
  EncounterPhaseCandidateSupport,
  EncounterPhaseSequenceStatus,
} from '../encounters/preparation';
import type {
  FigLeafPhaseCandidateSupport,
  GorgonPhaseCandidateSupport,
  NemesisRandomEventCandidateSupport,
  PhantomExitSettlement,
  RerollSettlement,
} from '../rewards/model';
import {
  resolveCountedRewardTypeDomain,
  type CountedRewardDraw,
  type CountedRewardOwnerAddress,
} from '../rewards/authoring-domain';
import { occurrenceOwnerAddress } from '../progressive/finding-location';
import type { CanonicalAuthoredRoom } from '../materialization';
import type { ProjectEvaluation, ProjectEvaluationAssembly } from './evaluation-products';

const evaluationSourceProjects = new WeakMap<ProjectEvaluation, ProjectDocument>();

function recordProjectEvaluationSource(
  evaluation: ProjectEvaluation,
  project: ProjectDocument,
): void {
  evaluationSourceProjects.set(evaluation, project);
}
const exactProjectEvaluationAssemblyConstructionToken = Symbol(
  'exactProjectEvaluationAssemblyConstructionToken',
);
const exactProjectEvaluationAssemblies = new WeakSet<ProjectEvaluationAssembly>();
let exactProjectEvaluationAssemblyArtifacts:
  ((assembly: ProjectEvaluationAssembly) => ProjectCandidateArtifacts) | undefined;
let exactProjectEvaluationAssemblyRoomStarts:
  ((assembly: ProjectEvaluationAssembly) => readonly (BiomeResumeRecord | undefined)[]) | undefined;

/**
 * What a later evaluation of the same route needs to continue a biome's walk
 * from a room start: the walk's room starts and the inputs it was walked with.
 */
export interface BiomeResumeRecord {
  /** The predecessor biome evaluation, or the catalog for the route's first biome. */
  readonly owner: object;
  readonly loadout: RouteLoadout;
  /** The route-wide inputs the biome read, as the biome cache keys them. */
  readonly key: string;
  readonly starts: BiomeRoomStarts;
}

class ExactProjectEvaluationAssembly implements ProjectEvaluationAssembly {
  readonly #candidateArtifacts: ProjectCandidateArtifacts;
  readonly #roomStarts: readonly (BiomeResumeRecord | undefined)[];
  readonly project: ProjectDocument;
  readonly evaluation: ProjectEvaluation;

  constructor(
    project: ProjectDocument,
    evaluation: ProjectEvaluation,
    candidateArtifacts: ProjectCandidateArtifacts,
    roomStarts: readonly (BiomeResumeRecord | undefined)[],
    constructionToken: typeof exactProjectEvaluationAssemblyConstructionToken,
  ) {
    if (constructionToken !== exactProjectEvaluationAssemblyConstructionToken) {
      throw new ProjectSimulationContractError(
        'exact project evaluation assemblies may only be constructed by project simulation',
      );
    }
    this.project = project;
    this.evaluation = evaluation;
    this.#candidateArtifacts = candidateArtifacts;
    this.#roomStarts = roomStarts;
    Object.freeze(this);
  }

  static {
    exactProjectEvaluationAssemblyArtifacts = (
      assembly: ProjectEvaluationAssembly,
    ): ProjectCandidateArtifacts => {
      if (!(assembly instanceof ExactProjectEvaluationAssembly)) {
        throw new ProjectSimulationContractError(
          'prepared project evaluation assembly was not produced by this simulator execution',
        );
      }
      return assembly.#candidateArtifacts;
    };
    exactProjectEvaluationAssemblyRoomStarts = (assembly: ProjectEvaluationAssembly) =>
      assembly instanceof ExactProjectEvaluationAssembly ? assembly.#roomStarts : [];
  }
}

export class ProjectSimulationContractError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'ProjectSimulationContractError';
  }
}

export function createExactProjectEvaluationAssembly(
  project: ProjectDocument,
  evaluation: ProjectEvaluation,
  candidateArtifacts: ProjectCandidateArtifacts,
  /** Each walked biome's room starts by its route index, for a later evaluation to continue from. */
  roomStarts: readonly (BiomeResumeRecord | undefined)[] = [],
): ProjectEvaluationAssembly {
  recordProjectEvaluationSource(evaluation, project);
  const assembly = new ExactProjectEvaluationAssembly(
    project,
    evaluation,
    candidateArtifacts,
    Object.freeze([...roomStarts]),
    exactProjectEvaluationAssemblyConstructionToken,
  );
  exactProjectEvaluationAssemblies.add(assembly);
  return assembly;
}

/** The room starts an assembly's walk kept, by biome route index. */
export function roomStartsForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
): readonly (BiomeResumeRecord | undefined)[] {
  return exactProjectEvaluationAssemblyRoomStarts?.(assembly) ?? [];
}

export function assertProjectEvaluationSource(
  project: ProjectDocument,
  evaluation: ProjectEvaluation,
): void {
  if (evaluationSourceProjects.get(evaluation) !== project) {
    throw new ProjectSimulationContractError(
      'prepared project evaluation does not belong to the authored project identity',
    );
  }
}

function requireExactProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
): ProjectEvaluationAssembly {
  if (!exactProjectEvaluationAssemblies.has(assembly)) {
    throw new ProjectSimulationContractError(
      'prepared project evaluation assembly was not produced by this simulator execution',
    );
  }
  if (assembly.project === undefined || assembly.evaluation === undefined) {
    throw new ProjectSimulationContractError(
      'prepared project evaluation assembly was not produced by this simulator execution',
    );
  }
  assertProjectEvaluationSource(assembly.project, assembly.evaluation);
  return assembly;
}

export function assertProjectEvaluationAssembly(assembly: ProjectEvaluationAssembly): void {
  if (exactProjectEvaluationAssemblies.has(assembly)) return;
  // Application overlays intentionally preserve the authored/evaluation
  // identity while replacing only the public evaluation for contract tests.
  // Candidate artifacts remain exact-only; callers that need them still use
  // candidateArtifactsForProjectEvaluationAssembly.
  assertProjectEvaluationSource(assembly.project, assembly.evaluation);
}

/**
 * Exact assembly attestation for products that must not consume candidate
 * artifacts or reconstruct an evaluation from authored state.
 */
export function assertExactProjectEvaluationAssembly(assembly: ProjectEvaluationAssembly): void {
  if (!exactProjectEvaluationAssemblies.has(assembly)) {
    throw new ProjectSimulationContractError(
      'exact project evaluation assembly was not produced by this simulator execution',
    );
  }
  assertProjectEvaluationSource(assembly.project, assembly.evaluation);
}

/** Engine-internal capability access; the public assembly surface stays data-only. */
export function candidateArtifactsForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
): ProjectCandidateArtifacts {
  const candidateArtifacts = exactProjectEvaluationAssemblyArtifacts;
  if (candidateArtifacts === undefined) {
    throw new ProjectSimulationContractError('candidate artifact access is not initialized');
  }
  return candidateArtifacts(requireExactProjectEvaluationAssembly(assembly));
}

/**
 * Exact realized acquisition materialization for one reached source role.
 * This is a projection of the canonical acquisition frontier; callers do not
 * replay reward settlement or infer substitutions from reward events.
 */
export function acquisitionConversionCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  address: AcquisitionRoleAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(address.routeKey, address.biomeKey))
    ?.acquisitionConversions.at(address);
}

/**
 * Whether Forfeit would take a reward this door room reward, Fields cage or
 * Ship wheel offer could show, at its latest Onion preview, or a reroll press
 * could draw for its target, at the press's own preview; for the run's
 * starting reward, which the game does not preview, as it spawns. Undefined
 * while no preview, or for the starting reward no route start, reached it.
 */
export function forfeitOnionCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  owner: ForfeitOnionOwner | StartingRewardAddress | RoomActionAddress | HubRerollAddress,
): ForfeitOnionCapability | undefined {
  const artifacts = candidateArtifactsForProjectEvaluationAssembly(assembly);
  return owner.kind === 'startingReward'
    ? artifacts.startingRewardAt(owner)?.forfeit
    : artifacts
        .biomeAt(createBiomeAddress(owner.routeKey, owner.biomeKey))
        ?.acquisitionConversions.forfeitAt(owner);
}

/**
 * The conversions a role whose pickup the walk spawned and did not take could
 * make where its row would be placed: just before the row `before` where the
 * walk reached it, or, else, where its room's reached actions end; undefined once it settled.
 */
export function placementAcquisitionConversionForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  room: OccurrenceAddress,
  address: AcquisitionRoleAddress,
  source: UnsettledPickupSource,
  before?: string,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(address.routeKey, address.biomeKey))
    ?.acquisitionConversions.atPlacement(room, address, source, before);
}

/** Narrow reachability query for one exact immediate-keepsake child. */
export function keepsakeEquipResultCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  address: KeepsakeEquipResultAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly).keepsakeEquipResults.at(address);
}

/** Narrow supported candidate capability for one reached Pom owner. */
export function levelResolutionCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  address: LevelResolutionAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(address.routeKey, address.biomeKey))
    ?.levelResolutions.at(address);
}

/** Narrow supported candidate capability for one reached trait-offer child. */
export function traitOfferCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  address: TraitOfferAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(address.routeKey, address.biomeKey))
    ?.traitOffers.at(address);
}

/** Whether this Shop or Contract pedestal item has a reached, active generation frontier. */
export function isInventoryOfferActiveForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  offer: ShopOfferAddress | InfernalContractPedestalAddress,
): boolean {
  return (
    candidateArtifactsForProjectEvaluationAssembly(assembly)
      .biomeAt(createBiomeAddress(offer.routeKey, offer.biomeKey))
      ?.rewardProducers.at(offer) !== undefined
  );
}

/** Reached inventory standing of one declared Shop slot; undefined before assessment reaches it. */
export function shopOfferAssessmentForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  offer: ShopOfferAddress,
): ShopSlotAssessment | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(offer.routeKey, offer.biomeKey))
    ?.rewardProducers.at(offer)
    ?.shopSlotAssessment?.(offer);
}

/** Exact Pool generation capability published through the progressive assessment cut. */
export function purgingPoolCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.purgingPools.at(occurrence);
}

/** Exact Shrine entry-frontier capability retained by project evaluation. */
export function hermesShrineCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.hermesShrines.at(occurrence);
}

/** Exact Well entry-frontier capability retained by project evaluation. */
export function stygianWellCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.stygianWells.at(occurrence);
}

/**
 * What can be done with a room's World Shop, Hermes Shrine and Pedestal
 * at the end of its reached sequence; an object without one is unreached.
 */
export function roomObjectInteractionsForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.objectInteractions.at(occurrence);
}

/**
 * Where a new reroll of a room would settle placed just before its reached
 * row `before`, or, else, where its reached actions end: the history there and
 * its Well's and Pool's reroll there. Undefined where that point was not reached.
 */
export function rerollPointForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  before?: string,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.objectInteractions.rerollPointAt(occurrence, before);
}

/**
 * The observed switch's encounter composition capability at its room's
 * entry, as `generatedEncounterSupportForProjectEvaluationAssembly` is a room
 * phase's: absent for an Elite switch or an unreached room.
 */
export function challengeSwitchEncounterSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): GeneratedEncounterCandidateCapability | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.objectInteractions.challengeSwitchEncounterAt(occurrence);
}

/**
 * A pressed locked door's fight composition capability at its press, as
 * `generatedEncounterSupportForProjectEvaluationAssembly` is a room phase's:
 * absent for an unreached press.
 */
export function unlockExitEncounterSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  action: RoomActionSemanticAddress,
): GeneratedEncounterCandidateCapability | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(action.routeKey, action.biomeKey))
    ?.objectInteractions.unlockExitEncounterAt(action);
}

/** Exact reached-source Chaos placement capability for ordinary authoring. */
export function chaosCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.chaos.at(occurrence);
}

/** Exact reached-source Contract entry-cap capability. */
export function zagreusContractCandidateForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
) {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(occurrence.routeKey, occurrence.biomeKey))
    ?.zagreusContracts.at(occurrence);
}

/**
 * Supported exact-assembly query for one encounter phase. Application
 * composition may ask whether a particular declared phase has an evaluated
 * candidate capability, but cannot traverse the artifact graph itself.
 */
export function generatedEncounterSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  phase: EncounterPhaseAddress,
): GeneratedEncounterCandidateCapability | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(phase.routeKey, phase.biomeKey))
    ?.encounters.generationAt(phase);
}

/** Supported exact-assembly query for one reached infinite-roster phase. */
export function infiniteRosterSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  phase: EncounterPhaseAddress,
): InfiniteRosterCandidateCapability | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(phase.routeKey, phase.biomeKey))
    ?.encounters.rosterAt(phase);
}

export function encounterPhaseCandidateSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  phase: EncounterPhaseAddress,
): EncounterPhaseCandidateSupport | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(phase.routeKey, phase.biomeKey))
    ?.encounters.at(phase);
}

/** Narrow Fig Leaf capability for one exact phase owner. */
export function encounterPhaseFigLeafSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  phase: EncounterPhaseAddress,
): FigLeafPhaseCandidateSupport | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(phase.routeKey, phase.biomeKey))
    ?.encounters.figLeafAt(phase);
}

/** Narrow engine-published Gorgon reached/pending capability for one exact phase. */
export function encounterPhaseGorgonSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  phase: EncounterPhaseAddress,
): GorgonPhaseCandidateSupport | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(phase.routeKey, phase.biomeKey))
    ?.encounters.gorgonAt(phase);
}

/** Exact branch-correlated candidate capability for one reached Nemesis event. */
export function nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  event: NemesisRandomEventAddress,
): NemesisRandomEventCandidateSupport | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(event.routeKey, event.biomeKey))
    ?.encounters.nemesisAt(event);
}

/**
 * Supported exact-assembly query for one structurally declared encounter
 * phase. Unlike candidate support, this preserves the distinction between an
 * evaluated dormant suffix and an owner with no preparation coverage.
 */
export function encounterPhaseSequenceStatusForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  phase: EncounterPhaseAddress,
): EncounterPhaseSequenceStatus | undefined {
  return candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(phase.routeKey, phase.biomeKey))
    ?.encounters.statusAt(phase);
}

/**
 * Every prepared active encounter phase in route order: entered occurrences by
 * room history, then each room's phases in declaration order.
 */
export function reachedEncounterPhasesForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
): readonly EncounterPhaseAddress[] {
  const phases: EncounterPhaseAddress[] = [];
  for (const evaluation of assembly.evaluation.route.biomes) {
    if (!('history' in evaluation)) continue;
    const biome = createBiomeAddress(assembly.project.route.routeKey, evaluation.biomeKey);
    const occurrences = assembly.project.route.biomes.find(
      (entry) => entry.biomeKey === evaluation.biomeKey,
    )?.topology?.occurrences;
    const seen = new Set<string>();
    for (const room of evaluation.history.rooms) {
      const origin = room.origin;
      if (origin.kind !== 'occurrence' || seen.has(origin.occurrenceId)) continue;
      seen.add(origin.occurrenceId);
      const occurrence = occurrences?.find((entry) => entry.occurrenceId === origin.occurrenceId);
      for (const phaseKey of Object.keys(occurrence?.encounters.figLeafSkipByPhase ?? {})) {
        const phase = createEncounterPhaseAddress(
          biome,
          { kind: 'occurrence', occurrenceId: origin.occurrenceId },
          phaseKey,
        );
        if (
          encounterPhaseSequenceStatusForProjectEvaluationAssembly(assembly, phase)?.kind ===
          'active'
        )
          phases.push(phase);
      }
    }
  }
  return Object.freeze(phases);
}

/**
 * The reached phantom exit as the simulation settled it, the effective value
 * of its unpinned fields; undefined while its room's doors unlock is unreached.
 */
export function phantomExitSettlementForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  exit: PhantomExitAddress,
): PhantomExitSettlement | undefined {
  const biome = assembly.evaluation.route.biomes.find(
    (candidate) => candidate.biomeKey === exit.biomeKey,
  );
  if (biome === undefined || !('rewards' in biome)) return undefined;
  const key = semanticAddressKey(exit);
  return biome.rewards.phantomExits.find(
    (settlement) => semanticAddressKey(settlement.owner) === key,
  );
}

/**
 * One reached reroll as the simulation settled it, with the run's reroll pool
 * remainder after it; undefined while unreached.
 */
export function rerollSettlementForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  reroll: RoomActionAddress | HubRerollAddress,
): RerollSettlement | undefined {
  const biome = assembly.evaluation.route.biomes.find(
    (candidate) => candidate.biomeKey === reroll.biomeKey,
  );
  if (biome === undefined || !('rewards' in biome)) return undefined;
  const key = semanticAddressKey(reroll);
  return biome.rewards.rerolls.find((settlement) => semanticAddressKey(settlement.owner) === key);
}

/** Narrow exact-assembly query for derived entries at one reached acquisition site. */
export function derivedAcquisitionEntriesForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  site: AcquisitionSiteAddress,
) {
  return (
    candidateArtifactsForProjectEvaluationAssembly(assembly)
      .biomeAt(createBiomeAddress(site.routeKey, site.biomeKey))
      ?.derivedAcquisitionEntries.entriesAt(site) ?? Object.freeze([])
  ).map(({ address, capability }) => {
    if (capability.kind !== 'echoDoubleShopReward')
      return Object.freeze({ address, ...capability });
    // Gold Gold Gold's duplicate stands with the Shop's purchases.
    const biome = candidateBiome(assembly.evaluation, site.routeKey, site.biomeKey);
    const key = semanticAddressKey(site.owner);
    const room =
      biome === undefined
        ? undefined
        : candidateBiomeRooms(biome).find(
            (candidate) => semanticAddressKey(candidate.origin) === key,
          );
    const graph = room?.roomActionRoster.eventGraph;
    return Object.freeze({
      address,
      ...capability,
      ...(graph === undefined ? {} : roomActionRowContact(shopPurchaseBounds(graph), graph)),
    });
  });
}

/** Exact placement intent for one optional clocked pickup exposed at this assembly. */
export function clockedTraitPickupPlacementForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  entry: AcquisitionEntryAddress,
): Extract<ProjectCommand, { readonly kind: 'PlaceClockedTraitPickup' }> | undefined {
  requireExactProjectEvaluationAssembly(assembly);
  const capability = candidateArtifactsForProjectEvaluationAssembly(assembly)
    .biomeAt(createBiomeAddress(entry.routeKey, entry.biomeKey))
    ?.derivedAcquisitionEntries.at(entry);
  const rewardType = capability?.rewardTypes?.[0];
  if (
    capability?.kind !== 'clockedTraitPickup' ||
    capability.rewardTypes?.length !== 1 ||
    rewardType === undefined ||
    capability.producerLifecycleKey === undefined ||
    capability.encounterPhaseKey === undefined
  )
    return undefined;
  return Object.freeze({
    kind: 'PlaceClockedTraitPickup',
    entry,
    producerLifecycleKey: capability.producerLifecycleKey,
    rewardType,
  });
}

export function attestClockedTraitPickupPlacementForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  command: Extract<ProjectCommand, { readonly kind: 'PlaceClockedTraitPickup' }>,
): boolean {
  const attested = clockedTraitPickupPlacementForProjectEvaluationAssembly(assembly, command.entry);
  const { index: _index, ...placement } = command;
  void _index;
  return attested !== undefined && JSON.stringify(attested) === JSON.stringify(placement);
}

/**
 * The exact blocked occurrence remains an authored repair surface even when
 * execution assessment stops inside one of its actions. Later occurrences in
 * the materialized plan remain hidden until their own execution frontier is
 * reached.
 */
export function blockedOccurrenceRoomForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): CanonicalAuthoredRoom | undefined {
  const exact = requireExactProjectEvaluationAssembly(assembly);
  const biome =
    exact.evaluation.route.routeKey === occurrence.routeKey
      ? exact.evaluation.route.biomes.find(
          (candidate) => candidate.biomeKey === occurrence.biomeKey,
        )
      : undefined;
  if (
    biome?.coverage.kind !== 'prefix' ||
    biome.coverage.blockedAt === undefined ||
    !('materializedPrefix' in biome)
  ) {
    return undefined;
  }
  // An automatic outcome names its source; its block sits where its cycle landed.
  const landedOccurrenceId =
    biome.coverage.blockedAt.kind === 'steadyGrowthOutcome' ||
    biome.coverage.blockedAt.kind === 'transcendentEmbryoOutcome'
      ? biome.requiredInputLocation?.roomOccurrenceId
      : undefined;
  const blockedOccurrence =
    landedOccurrenceId === undefined
      ? occurrenceOwnerAddress(biome.coverage.blockedAt)
      : createOccurrenceAddress(biome.origin, landedOccurrenceId as OccurrenceId);
  if (
    blockedOccurrence === undefined ||
    semanticAddressKey(blockedOccurrence) !== semanticAddressKey(occurrence)
  ) {
    return undefined;
  }
  return prefixAuthoredRooms(biome.materializedPrefix).find(
    (room) => semanticAddressKey(room.origin) === semanticAddressKey(occurrence),
  );
}

/**
 * Exact-assembly entry point for one synchronous counted-reward authoring
 * domain; a `reroll` draw is a press redrawing the owner from its store.
 */
export function countedRewardTypeDomain(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  owner: CountedRewardOwnerAddress,
  binding: CountedRewardBinding,
  draw: CountedRewardDraw = 'offer',
): readonly string[] {
  const candidateArtifacts = candidateArtifactsForProjectEvaluationAssembly(assembly);
  const evaluatedProducer = candidateArtifacts
    .biomeAt(createBiomeAddress(owner.routeKey, owner.biomeKey))
    ?.rewardProducers.at(owner);
  return resolveCountedRewardTypeDomain(
    catalog,
    assembly.project,
    owner,
    binding,
    evaluatedProducer,
    draw,
  );
}
