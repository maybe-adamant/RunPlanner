import type { RoomLayoutSettlement } from '../../room-layout/settlement';
import {
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createTravelDealRefillRealizationAddress,
  semanticAddressKey,
  type FountainRarityOutcomeAddress,
  type HubDecisionAddress,
  type HubRerollAddress,
  type RoomActionAddress,
  type SemanticAddress,
  type SteadyGrowthOutcomeAddress,
  type TraitOfferOwnerAddress,
  type TranscendentEmbryoOutcomeAddress,
} from '../../../authored-project/addresses';
import type { ResolvedRewardOffer, ShopOptionSelection } from '../../../reward-kernel';
import type { JudgmentArcanaCandidateCapability } from '../../arcana-fear';
import {
  findingIdentityKey,
  type FindingChronology,
  type FindingRegionEntry,
} from '../../finding-regions';
import type {
  FigurineArcanaCandidateCapability,
  FountainRarityCandidateCapability,
  KeepsakeEquipResultCandidateCapability,
  KeepsakeSelectionCandidateCapability,
} from '../../keepsakes/candidate-artifacts';
import type { ReachedTranscendentEmbryoThreshold } from '../../keepsakes/trait-effects';
import type { CanonicalAuthoredRoom, CanonicalHubRoom } from '../../materialization';
import type { SemanticFinding } from '../../model';
import {
  EMPTY_PLANNER_TIMELINE_FACTS,
  type PlannerTimelineDependency,
  type PlannerTimelineFacts,
  type PlannerTimelineNode,
} from '../../timeline-facts';
import type { ReachedLevelResolutionEvaluation, TraitOfferCandidateContext } from '../../traits';
import { traitOfferContextIdentity } from '../../traits';
import type {
  ReachedSteadyGrowthThreshold,
  SettledRarityChange,
} from '../../traits/history/transitions';
import type { AutomaticOutcomeLanding } from '../model';

/** An automatic outcome with the encounter end its cycle reached and the threshold there. */
export interface LandedOutcome<Address, Threshold> {
  readonly address: Address;
  readonly landing: AutomaticOutcomeLanding;
  readonly threshold: Threshold;
}

/** A landed Steady Growth cycle with its settled target's rarity, when one settled. */
export interface SteadyGrowthLandedOutcome extends LandedOutcome<
  SteadyGrowthOutcomeAddress,
  ReachedSteadyGrowthThreshold
> {
  readonly rarity?: SettledRarityChange;
}

/** One fountain use that settled with a Phial target, and that target's rarity across it. */
export interface FountainRaritySettlement {
  readonly address: FountainRarityOutcomeAddress;
  readonly rarity: SettledRarityChange;
}
import type {
  AcquisitionRoleFrontier,
  GeneratedPickupPlacement,
  DerivedAcquisitionEntryFrontier,
} from '../acquisition/contracts';
import type { ForfeitPreview } from './offer-lifecycle/spawned-trait-offers';
import type { RewardBranchState } from '../branch-primitives';
import type { RerollSurfaceCapture } from './reroll-surfaces';
import { addRewardFinding, mergeRewardFindingEmissions } from '../findings';
import type {
  BiomeRewardSimulation,
  BossArcanaOutcome,
  PhantomExitSettlement,
  RerollPoolPoint,
  RerollSettlement,
  RerollSurfaceSettlement,
  FigLeafPhaseCandidateSupport,
  GorgonPhaseCandidateSupport,
  HubDepartureRunState,
  NemesisRandomEventAssessment,
  NemesisRandomEventCandidateSupport,
  MidBiomeStartPoint,
  RewardStoreSupportEntry,
  RoomStartStateCapture,
  TargetRewardHistoryCheckpoint,
} from '../model';
import { indexRewardProducerFrontier, type RewardProducerFrontier } from '../producer-frontiers';
import type { RunStateSnapshot } from '../run-state';
import type {
  ReachedTraitChildCheckpoint,
  ReachedTraitOfferCandidateContact,
} from '../trait-settlement/coordinator';
import { BiomeRewardSimulationContractError } from './biome-contract';
import type { AuthoredSiteSettlementResult } from './generation/authored-site-settlement';

function fail(detail: string): never {
  throw new BiomeRewardSimulationContractError(detail);
}

/** A finding added through the merging writer; an evaluation joins the existing entry. */
export interface AddedChronologyFinding {
  readonly finding: SemanticFinding;
  readonly atomicRegion: string;
  readonly chronology?: FindingChronology | undefined;
  readonly levelResolutionEvaluation?: ReachedLevelResolutionEvaluation;
}

/**
 * One ordered accumulator write. Findings name their write rule: `add` merges
 * into the identity entry, `set` replaces it in place, `merge` expands each
 * entry's level-resolution evaluations through `add`.
 */
export type ChronologyEmission =
  | {
      readonly kind: 'generatedPickupPlacements';
      readonly placements: readonly GeneratedPickupPlacement[];
    }
  | {
      readonly kind: 'findings';
      readonly rule: 'add';
      readonly entries: readonly AddedChronologyFinding[];
    }
  | {
      readonly kind: 'findings';
      readonly rule: 'set' | 'merge';
      readonly entries: readonly FindingRegionEntry[];
    }
  | {
      readonly kind: 'acquisitionRoleFrontiers';
      readonly frontiers: readonly AcquisitionRoleFrontier[] | undefined;
    }
  | { readonly kind: 'forfeitPreviews'; readonly previews: readonly ForfeitPreview[] }
  | {
      readonly kind: 'rerollForfeitPreview';
      readonly press: RoomActionAddress | HubRerollAddress;
      readonly preview: ForfeitPreview;
    }
  | {
      readonly kind: 'traitOfferCandidateContacts';
      readonly contacts: readonly ReachedTraitOfferCandidateContact[] | undefined;
    }
  | {
      readonly kind: 'derivedAcquisitionEntryFrontiers';
      readonly frontiers: readonly DerivedAcquisitionEntryFrontier[] | undefined;
    }
  | {
      readonly kind: 'timelineFacts';
      readonly facts:
        | {
            readonly nodes?: readonly PlannerTimelineNode[];
            readonly dependencies?: readonly PlannerTimelineDependency[];
          }
        | undefined;
    }
  | {
      readonly kind: 'traitChildSettlements';
      readonly checkpoints: readonly ReachedTraitChildCheckpoint[] | undefined;
      readonly occurrenceOwner: SemanticAddress;
    }
  | { readonly kind: 'producerFrontiers'; readonly frontiers: readonly RewardProducerFrontier[] }
  | {
      readonly kind: 'runStateSnapshot';
      readonly ownerKey: string;
      readonly snapshot: RunStateSnapshot;
    }
  | {
      readonly kind: 'traitChildRunStateSnapshot';
      readonly childKey: string;
      readonly ownerKey: string;
      readonly snapshot: RunStateSnapshot;
    }
  | { readonly kind: 'targetHistory'; readonly checkpoint: TargetRewardHistoryCheckpoint }
  | { readonly kind: 'storeSupport'; readonly entries: readonly RewardStoreSupportEntry[] }
  | {
      readonly kind: 'hubDeparture';
      readonly hub: HubDecisionAddress;
      readonly departure: RunStateSnapshot;
    }
  | {
      readonly kind: 'roomStartState';
      readonly point: MidBiomeStartPoint;
      readonly capture: RoomStartStateCapture;
    }
  | {
      readonly kind: 'keepsakeSelectionCandidate';
      readonly key: string;
      readonly candidate: KeepsakeSelectionCandidateCapability;
    }
  | {
      readonly kind: 'keepsakeEquipResultCandidates';
      readonly candidates: readonly {
        readonly key: string;
        readonly candidate: KeepsakeEquipResultCandidateCapability;
      }[];
    }
  | {
      readonly kind: 'echoKeepsakeReplayOutcome';
      readonly outcome: BiomeRewardSimulation['volatileEchoKeepsakeReplay'];
    }
  | {
      readonly kind: 'figLeafPhaseCandidates';
      readonly candidates: readonly {
        readonly key: string;
        readonly candidate: FigLeafPhaseCandidateSupport;
      }[];
    }
  | {
      readonly kind: 'gorgonPhaseCandidate';
      readonly key: string;
      readonly candidate: GorgonPhaseCandidateSupport;
    }
  | {
      readonly kind: 'judgmentArcanaCandidate';
      readonly key: string;
      readonly candidate: JudgmentArcanaCandidateCapability;
    }
  | {
      readonly kind: 'figurineArcanaCandidate';
      readonly key: string;
      readonly candidate: FigurineArcanaCandidateCapability;
    }
  | {
      readonly kind: 'nemesisRandomEventCandidate';
      readonly key: string;
      readonly candidate: NemesisRandomEventCandidateSupport;
    }
  | {
      readonly kind: 'nemesisRandomEventAssessment';
      readonly key: string;
      readonly assessment: NemesisRandomEventAssessment;
    }
  | { readonly kind: 'bossArcanaOutcomes'; readonly outcomes: readonly BossArcanaOutcome[] }
  | { readonly kind: 'phantomExitSettlement'; readonly settlement: PhantomExitSettlement }
  | { readonly kind: 'roomLayoutSettlement'; readonly settlement: RoomLayoutSettlement }
  | { readonly kind: 'rerollSettlement'; readonly settlement: RerollSettlement }
  | { readonly kind: 'rerollPool'; readonly point: RerollPoolPoint }
  | { readonly kind: 'rerollSurface'; readonly capture: RerollSurfaceCapture }
  | {
      readonly kind: 'steadyGrowthThresholds';
      readonly thresholds: readonly SteadyGrowthLandedOutcome[];
    }
  | {
      readonly kind: 'transcendentEmbryoThresholds';
      readonly thresholds: readonly {
        readonly address: TranscendentEmbryoOutcomeAddress;
        readonly landing: AutomaticOutcomeLanding;
        readonly threshold: ReachedTranscendentEmbryoThreshold;
      }[];
    }
  | {
      readonly kind: 'unlandedTimedOutcomes';
      readonly addresses: readonly (
        SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress
      )[];
    }
  | {
      readonly kind: 'fountainRarityCandidate';
      readonly key: string;
      readonly candidate: FountainRarityCandidateCapability;
    }
  | { readonly kind: 'fountainRaritySettlement'; readonly settlement: FountainRaritySettlement };

export interface TraitChildSettlementAccumulation {
  readonly address: SemanticAddress;
  readonly occurrenceOwner: SemanticAddress;
  readonly branch: RewardBranchState;
  readonly candidateContexts: readonly TraitOfferCandidateContext[];
  readonly runStateSnapshots: ReadonlyMap<string, RunStateSnapshot>;
}

/** The biome accumulators, complete once the walk and finalization have merged everything. */
export interface ChronologyAccumulation {
  readonly generatedPickupPlacements: readonly GeneratedPickupPlacement[];
  readonly findingRegions: readonly FindingRegionEntry[];
  readonly producerFrontiers: ReadonlyMap<string, RewardProducerFrontier>;
  readonly reachedTraitOfferCandidateContexts: ReadonlyMap<
    string,
    readonly TraitOfferCandidateContext[]
  >;
  readonly acquisitionConversionContexts: ReadonlyMap<string, AcquisitionRoleFrontier>;
  /** Each owner's latest Onion preview. */
  readonly forfeitPreviews: ReadonlyMap<string, ForfeitPreview>;
  /** Each reroll press's Onion preview of its target, by press. */
  readonly rerollForfeitPreviews: ReadonlyMap<string, ForfeitPreview>;
  readonly derivedAcquisitionEntryContexts: ReadonlyMap<string, DerivedAcquisitionEntryFrontier>;
  readonly timelineFacts: PlannerTimelineFacts;
  readonly runStateSnapshots: readonly RunStateSnapshot[];
  readonly traitChildSettlements: ReadonlyMap<string, TraitChildSettlementAccumulation>;
  readonly targetHistory: readonly TargetRewardHistoryCheckpoint[];
  readonly storeSupport: readonly RewardStoreSupportEntry[];
  readonly hubDepartures: readonly HubDepartureRunState[];
  readonly midBiomeStartStates: Readonly<
    Partial<Record<MidBiomeStartPoint, RoomStartStateCapture>>
  >;
  readonly echoKeepsakeReplayOutcome: BiomeRewardSimulation['volatileEchoKeepsakeReplay'];
  readonly keepsakeSelectionContexts: ReadonlyMap<string, KeepsakeSelectionCandidateCapability>;
  readonly keepsakeEquipResultContexts: ReadonlyMap<string, KeepsakeEquipResultCandidateCapability>;
  readonly figLeafPhaseCandidates: readonly FigLeafPhaseCandidateSupport[];
  readonly gorgonPhaseCandidates: readonly GorgonPhaseCandidateSupport[];
  readonly nemesisRandomEventCandidates: readonly NemesisRandomEventCandidateSupport[];
  readonly judgmentArcanaContexts: ReadonlyMap<string, JudgmentArcanaCandidateCapability>;
  readonly figurineArcanaContexts: ReadonlyMap<string, FigurineArcanaCandidateCapability>;
  readonly bossArcanaOutcomes: readonly BossArcanaOutcome[];
  readonly phantomExits: readonly PhantomExitSettlement[];
  readonly roomLayouts: readonly RoomLayoutSettlement[];
  readonly rerolls: readonly RerollSettlement[];
  readonly rerollPool: readonly RerollPoolPoint[];
  readonly rerollSurfaces: readonly RerollSurfaceSettlement[];
  readonly steadyGrowthOutcomes: ReadonlyMap<string, SteadyGrowthLandedOutcome>;
  readonly transcendentEmbryoOutcomes: ReadonlyMap<
    string,
    LandedOutcome<TranscendentEmbryoOutcomeAddress, ReachedTranscendentEmbryoThreshold>
  >;
  /** Timed outcomes held where their installed source did not land, in walk order. */
  readonly unlandedTimedOutcomes: readonly (
    SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress
  )[];
  readonly fountainRarityCandidateContexts: ReadonlyMap<string, FountainRarityCandidateCapability>;
  readonly fountainRaritySettlements: ReadonlyMap<string, FountainRaritySettlement>;
}

/**
 * Stage-local builder for one biome chronology. Every write goes through
 * `mergeEmissions`, which applies emissions in order; `finish` ends writing.
 */
export interface ChronologyAccumulator {
  mergeEmissions(emissions: readonly ChronologyEmission[]): void;
  /** How many emissions have been merged so far, in order. */
  emissionCount(): number;
  /** The first `count` merged emissions, for publishing the walk through an earlier step. */
  emissionsThrough(count: number): readonly ChronologyEmission[];
  findingEntries(): readonly FindingRegionEntry[];
  derivedAcquisitionEntryFrontier(key: string): DerivedAcquisitionEntryFrontier | undefined;
  /** The one reached frontier of an acquisition role, by its role address key. */
  acquisitionRoleFrontier(key: string): AcquisitionRoleFrontier | undefined;
  gorgonPhaseCandidate(key: string): GorgonPhaseCandidateSupport | undefined;
  hasRunStateSnapshot(ownerKey: string): boolean;
  hasTargetHistory(originKey: string): boolean;
  /** Trait-child settlements of one occurrence still lacking this owner's snapshot. */
  traitChildCheckpointsAwaiting(
    occurrenceOwner: SemanticAddress,
    ownerKey: string,
  ): readonly { readonly key: string; readonly branch: RewardBranchState }[];
  finish(): ChronologyAccumulation;
}

function traitMutationAcquisitionContact(
  owner: SemanticAddress,
): { readonly owner: TraitOfferOwnerAddress; readonly acquisitionRole: string } | undefined {
  switch (owner.kind) {
    case 'traitOffer':
    case 'acquisitionRole':
    case 'levelResolution':
      return Object.freeze({ owner: owner.owner, acquisitionRole: owner.acquisitionRole });
    case 'traitAcquisitionTarget':
    case 'circeResolution':
    case 'echoPomTarget':
    case 'naturalSelectionResult':
    case 'echoLastRunBoon':
    case 'echoLastReward':
    case 'allTogetherSet':
      return Object.freeze({
        owner: owner.trait.owner,
        acquisitionRole: owner.trait.acquisitionRole,
      });
    case 'hexTree':
      return owner.owner.kind === 'traitOffer'
        ? Object.freeze({
            owner: owner.owner.owner,
            acquisitionRole: owner.owner.acquisitionRole,
          })
        : undefined;
    default:
      return undefined;
  }
}

/** Map a nested trait-history mutation back to the atomic Room Action that
 * execution publishes. The compiler receives only this already-resolved edge. */
function traitMutationTimelineOwner(
  owner: SemanticAddress,
  acquisitionRole: string,
  acquisitionFrontiers: ReadonlyMap<string, AcquisitionRoleFrontier>,
): SemanticAddress {
  const contact = traitMutationAcquisitionContact(owner);
  const acquisitionOwner =
    contact?.owner ??
    (owner.kind === 'incomingReward' ||
    owner.kind === 'localReward' ||
    owner.kind === 'rewardWheelOffer' ||
    owner.kind === 'shopOffer' ||
    owner.kind === 'infernalContractPedestal' ||
    owner.kind === 'encounterPhase' ||
    owner.kind === 'gorgonPhase' ||
    owner.kind === 'acquisitionEntry'
      ? owner
      : undefined);
  if (acquisitionOwner !== undefined) {
    const address = createAcquisitionRoleAddress(
      acquisitionOwner,
      contact?.acquisitionRole ?? acquisitionRole,
    );
    const timelineOwner = acquisitionFrontiers.get(semanticAddressKey(address))?.timelineOwner;
    if (timelineOwner !== undefined) return timelineOwner;
  }
  return owner.kind === 'fountainRarityOutcome' ? owner.action : owner;
}

interface TraitChildSettlementBuilder {
  readonly address: SemanticAddress;
  readonly occurrenceOwner: SemanticAddress;
  readonly branch: RewardBranchState;
  readonly candidateContexts: TraitOfferCandidateContext[];
  readonly runStateSnapshots: Map<string, RunStateSnapshot>;
}

export function createChronologyAccumulator(
  rooms: ReadonlyMap<string, CanonicalAuthoredRoom | CanonicalHubRoom>,
): ChronologyAccumulator {
  let finished = false;
  const merged: ChronologyEmission[] = [];
  const findings = new Map<string, FindingRegionEntry>();
  const producerFrontiers = new Map<string, RewardProducerFrontier>();
  const reachedTraitOfferCandidateContexts = new Map<string, TraitOfferCandidateContext[]>();
  const reachedTraitOfferCandidateFingerprints = new Map<string, Set<string>>();
  const acquisitionConversionContexts = new Map<string, AcquisitionRoleFrontier>();
  const forfeitPreviews = new Map<string, ForfeitPreview>();
  const rerollForfeitPreviews = new Map<string, ForfeitPreview>();
  const generatedPickupPlacements = new Map<string, GeneratedPickupPlacement>();
  const derivedAcquisitionEntryContexts = new Map<string, DerivedAcquisitionEntryFrontier>();
  const timelineFactNodes = new Map<string, PlannerTimelineNode>();
  const timelineFactDependencies = new Map<string, PlannerTimelineDependency>();
  const runStateSnapshotsByOwner = new Map<string, RunStateSnapshot>();
  const traitChildSettlementBuilders = new Map<string, TraitChildSettlementBuilder>();
  const targetHistoryByOrigin = new Map<string, TargetRewardHistoryCheckpoint>();
  const storeSupportEntries: RewardStoreSupportEntry[] = [];
  const hubDepartures: HubDepartureRunState[] = [];
  const midBiomeStartStates: Partial<Record<MidBiomeStartPoint, RoomStartStateCapture>> = {};
  let echoKeepsakeReplayOutcome: BiomeRewardSimulation['volatileEchoKeepsakeReplay'];
  const keepsakeSelectionContexts = new Map<string, KeepsakeSelectionCandidateCapability>();
  const keepsakeEquipResultContexts = new Map<string, KeepsakeEquipResultCandidateCapability>();
  const figLeafPhaseCandidates = new Map<string, FigLeafPhaseCandidateSupport>();
  const gorgonPhaseCandidates = new Map<string, GorgonPhaseCandidateSupport>();
  const nemesisRandomEventCandidates = new Map<string, NemesisRandomEventCandidateSupport>();
  const judgmentArcanaContexts = new Map<string, JudgmentArcanaCandidateCapability>();
  const figurineArcanaContexts = new Map<string, FigurineArcanaCandidateCapability>();
  const bossArcanaOutcomes = new Map<string, BossArcanaOutcome>();
  const phantomExits = new Map<string, PhantomExitSettlement>();
  const roomLayouts = new Map<string, RoomLayoutSettlement>();
  const rerolls = new Map<string, RerollSettlement>();
  const rerollPool: RerollPoolPoint[] = [];
  const rerollSurfaces = new Map<
    string,
    { readonly capture: RerollSurfaceCapture; readonly poolRemainingAtStart: number }
  >();
  const steadyGrowthOutcomes = new Map<string, SteadyGrowthLandedOutcome>();
  const latestSteadyGrowthOutcomes = new Map<string, SteadyGrowthOutcomeAddress>();
  const transcendentEmbryoOutcomes = new Map<
    string,
    LandedOutcome<TranscendentEmbryoOutcomeAddress, ReachedTranscendentEmbryoThreshold>
  >();
  const unlandedTimedOutcomes: (SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress)[] =
    [];
  const fountainRarityCandidateContexts = new Map<string, FountainRarityCandidateCapability>();
  const fountainRaritySettlements = new Map<string, FountainRaritySettlement>();

  /** The one reached state lands each timed-outcome cycle once. */
  function recordLanding<Outcome extends LandedOutcome<SemanticAddress, unknown>>(
    landed: Map<string, Outcome>,
    outcome: Outcome,
  ): void {
    const key = semanticAddressKey(outcome.address);
    if (landed.has(key)) fail(`${key} landed more than once`);
    landed.set(key, Object.freeze({ ...outcome }));
  }

  function recordTimelineNode(owner: SemanticAddress, included: boolean): void {
    const key = semanticAddressKey(owner);
    const current = timelineFactNodes.get(key);
    if (current === undefined) timelineFactNodes.set(key, Object.freeze({ owner, included }));
    else if (included && !current.included)
      timelineFactNodes.set(
        key,
        Object.freeze({
          owner: current.owner,
          included: current.included || included,
        }),
      );
  }

  /** A Steady Growth promotion belongs to its room's latest reached automatic outcome. */
  function steadyGrowthTimelineOwner(occurrence: SemanticAddress): SemanticAddress {
    const outcome = latestSteadyGrowthOutcomes.get(semanticAddressKey(occurrence));
    if (outcome === undefined)
      throw new BiomeRewardSimulationContractError(
        `Steady Growth promotion ${semanticAddressKey(occurrence)} has no reached outcome`,
      );
    return outcome;
  }

  function recordTimelineDependency(owner: SemanticAddress, afterOwner: SemanticAddress): void {
    const ownerKey = semanticAddressKey(owner);
    const afterKey = semanticAddressKey(afterOwner);
    if (ownerKey === afterKey) return;
    timelineFactDependencies.set(
      `${ownerKey}\u0000${afterKey}`,
      Object.freeze({ owner, afterOwner }),
    );
  }

  function recordTraitOfferCandidateContacts(
    contacts: readonly ReachedTraitOfferCandidateContact[] | undefined,
  ): void {
    for (const contact of contacts ?? []) {
      const key = semanticAddressKey(contact.address);
      const fingerprint = JSON.stringify(traitOfferContextIdentity(contact.context));
      const fingerprints = reachedTraitOfferCandidateFingerprints.get(key) ?? new Set<string>();
      if (fingerprints.has(fingerprint)) continue;
      fingerprints.add(fingerprint);
      reachedTraitOfferCandidateFingerprints.set(key, fingerprints);
      const current = reachedTraitOfferCandidateContexts.get(key) ?? [];
      current.push(contact.context);
      reachedTraitOfferCandidateContexts.set(key, current);
    }
  }

  function recordAcquisitionRoleFrontiers(
    frontiers: readonly AcquisitionRoleFrontier[] | undefined,
  ): void {
    for (const frontier of frontiers ?? []) {
      const key = semanticAddressKey(frontier.address);
      if (acquisitionConversionContexts.has(key))
        throw new BiomeRewardSimulationContractError(
          `acquisition role ${key} recorded a second reached frontier`,
        );
      acquisitionConversionContexts.set(key, frontier);
      recordTraitOfferCandidateContacts(frontier.traitOfferCandidateContacts);
      const replacement = frontier.artificerReplacementCandidate;
      const replacementKey = semanticAddressKey(frontier.artificerReplacementAddress);
      if (replacement !== undefined && !producerFrontiers.has(replacementKey))
        indexRewardProducerFrontier(
          producerFrontiers,
          Object.freeze({
            generationPolicy: 'sequential',
            generationHistorySequence: frontier.historySequence,
            acquisitionHorizon: 'ownEnteredLifecycle',
            owners: Object.freeze([frontier.artificerReplacementAddress]),
            evaluateOffer: (owner: SemanticAddress, offer: ResolvedRewardOffer) =>
              semanticAddressKey(owner) === replacementKey
                ? replacement.evaluateOffer(offer)
                : fail('Artificer replacement frontier received a foreign owner'),
          }),
        );
      const consumerOwner = frontier.timelineOwner;
      // Optional acquisition actions are guidance until a planner-owned
      // resolution makes them a consequential contact. Blind boxes must be
      // retained for their provider resolution; authored trait/level screens,
      // generated children, and consumed Well effects likewise publish their
      // exact action owner here rather than asking execution to infer it.
      const roleOffer =
        frontier.source.traitOffersByAcquisitionRole?.[frontier.address.acquisitionRole];
      const roleLevel =
        frontier.source.levelResolutionsByAcquisitionRole?.[frontier.address.acquisitionRole];
      const consequential =
        frontier.source.offer.rewardType === 'BlindBoxLoot' ||
        frontier.source.producer !== undefined;
      if (consequential && consumerOwner === undefined)
        throw new BiomeRewardSimulationContractError(
          `reached acquisition ${semanticAddressKey(frontier.address)} has no active Room Action owner`,
        );
      if (consumerOwner === undefined) continue;
      if (
        frontier.source.offer.rewardType === 'BlindBoxLoot' ||
        (roleOffer !== undefined && roleOffer !== null) ||
        (roleLevel !== undefined && roleLevel !== null) ||
        frontier.source.producer !== undefined
      )
        recordTimelineNode(consumerOwner, true);
      for (const mutation of frontier.priorTraitMutations ?? [])
        recordTimelineDependency(
          consumerOwner,
          mutation.acquisitionRole === 'steadyGrowth'
            ? steadyGrowthTimelineOwner(mutation.owner)
            : traitMutationTimelineOwner(
                mutation.owner,
                mutation.acquisitionRole,
                acquisitionConversionContexts,
              ),
        );
      const producer = frontier.source.producer;
      if (producer === undefined) continue;
      if (producer.sourceTimelineOwner !== undefined)
        recordTimelineDependency(consumerOwner, producer.sourceTimelineOwner);
    }
  }

  function recordDerivedAcquisitionEntryFrontiers(
    frontiers: readonly DerivedAcquisitionEntryFrontier[] | undefined,
  ): void {
    const incomingKeys = new Set<string>();
    for (const first of frontiers ?? []) {
      const key = semanticAddressKey(first.inventoryOwner ?? first.address);
      // The one reached state emits each entry once; a later emission replaces it.
      if (incomingKeys.has(key)) fail(`${key} emitted two derived acquisition frontiers at once`);
      incomingKeys.add(key);
      derivedAcquisitionEntryContexts.set(key, first);
      if (first?.kind === 'travelDealRefill' && first.address.site.owner.kind === 'occurrence') {
        const origin = first.address.site.owner;
        const host = rooms.get(semanticAddressKey(origin));
        const authoredEntry =
          host?.kind === 'authored'
            ? host.entryState?.kind === 'shop'
              ? host.entryState.travelDealRefill
              : undefined
            : undefined;
        if (authoredEntry !== undefined) {
          const realizationOwner = createTravelDealRefillRealizationAddress(
            createBiomeAddress(origin.routeKey, origin.biomeKey),
            origin.occurrenceId,
          );
          recordTimelineNode(realizationOwner, true);
          const replacementAction =
            host?.kind === 'authored'
              ? host.roomActionRoster.rows.find(
                  (row) =>
                    !row.stale &&
                    row.rank !== null &&
                    row.reference.kind === 'interactAcquisitionEntry' &&
                    row.reference.siteKey === first.address.site.pointKey &&
                    row.reference.entryKey === first.address.entryKey,
                )
              : undefined;
          if (replacementAction !== undefined)
            recordTimelineDependency(replacementAction.owner, realizationOwner);
        }
      }
      const evaluateFrontierOffer = first.evaluateOffer;
      if (
        (first.kind !== 'travelDealRefill' &&
          first.kind !== 'acquisitionResolvedReward' &&
          first.kind !== 'echoDoubleShopReward') ||
        evaluateFrontierOffer === undefined ||
        producerFrontiers.has(key)
      )
        continue;
      recordAcquisitionRoleFrontiers(first.roleFrontiers ?? Object.freeze([]));
      indexRewardProducerFrontier(
        producerFrontiers,
        Object.freeze({
          generationPolicy:
            first.kind === 'travelDealRefill'
              ? ('jointShopInventory' as const)
              : ('sequential' as const),
          generationHistorySequence:
            first.beforeEntry?.processedThroughHistorySequence ?? Number.NEGATIVE_INFINITY,
          acquisitionHorizon:
            first.kind === 'travelDealRefill' ||
            (first.kind === 'echoDoubleShopReward' && first.fixedReward !== undefined)
              ? ('generationOnly' as const)
              : ('ownEnteredLifecycle' as const),
          owners: Object.freeze([first.inventoryOwner ?? first.address]),
          evaluateOffer: (owner: SemanticAddress, offer: ResolvedRewardOffer) => {
            if (semanticAddressKey(owner) !== key)
              return fail('derived acquisition frontier received a foreign owner');
            return evaluateFrontierOffer(offer);
          },
          ...(first.evaluateShopOption === undefined
            ? {}
            : {
                evaluateShopOption: (_owner: SemanticAddress, selection: ShopOptionSelection) =>
                  first.evaluateShopOption!(selection),
              }),
        }),
      );
    }
  }

  function recordTraitChildSettlements(
    checkpoints: readonly ReachedTraitChildCheckpoint[] | undefined,
    occurrenceOwner: SemanticAddress,
  ): void {
    for (const checkpoint of checkpoints ?? []) {
      const key = semanticAddressKey(checkpoint.address);
      const current = traitChildSettlementBuilders.get(key);
      if (current === undefined)
        traitChildSettlementBuilders.set(key, {
          address: checkpoint.address,
          occurrenceOwner,
          branch: checkpoint.branch,
          candidateContexts:
            checkpoint.candidateContext === undefined ? [] : [checkpoint.candidateContext],
          runStateSnapshots: new Map(),
        });
      else {
        if (current.branch !== checkpoint.branch)
          throw new BiomeRewardSimulationContractError(
            `trait child ${key} settled at more than one state`,
          );
        if (checkpoint.candidateContext !== undefined)
          current.candidateContexts.push(checkpoint.candidateContext);
      }
    }
  }

  function recordHubDeparture(
    emission: Extract<ChronologyEmission, { readonly kind: 'hubDeparture' }>,
  ): void {
    const previous = hubDepartures.at(-1);
    hubDepartures.push(
      Object.freeze({
        hub: emission.hub,
        precedingVisitCount: previous === undefined ? 0 : previous.precedingVisitCount + 1,
        departure: emission.departure,
      }),
    );
  }

  function mergeFindings(
    emission: Extract<ChronologyEmission, { readonly kind: 'findings' }>,
  ): void {
    switch (emission.rule) {
      case 'add':
        for (const entry of emission.entries)
          addRewardFinding(
            findings,
            entry.finding,
            entry.atomicRegion,
            entry.chronology,
            entry.levelResolutionEvaluation,
          );
        return;
      case 'set':
        for (const entry of emission.entries)
          findings.set(findingIdentityKey(entry.finding), entry);
        return;
      case 'merge':
        mergeRewardFindingEmissions(findings, emission.entries);
        return;
      default: {
        const unreachable: never = emission;
        return unreachable;
      }
    }
  }

  function mergeEmission(emission: ChronologyEmission): void {
    switch (emission.kind) {
      case 'generatedPickupPlacements':
        for (const placement of emission.placements) {
          const key = semanticAddressKey(placement.address);
          if (!generatedPickupPlacements.has(key)) generatedPickupPlacements.set(key, placement);
        }
        break;
      case 'findings':
        mergeFindings(emission);
        return;
      case 'acquisitionRoleFrontiers':
        recordAcquisitionRoleFrontiers(emission.frontiers);
        return;
      case 'forfeitPreviews':
        for (const preview of emission.previews) {
          const key = semanticAddressKey(preview.owner.origin);
          // An owner takes its place among the shown rewards at its first preview that shows one.
          if (preview.peek !== undefined && forfeitPreviews.get(key)?.peek === undefined)
            forfeitPreviews.delete(key);
          forfeitPreviews.set(key, preview);
        }
        return;
      case 'rerollForfeitPreview':
        rerollForfeitPreviews.set(semanticAddressKey(emission.press), emission.preview);
        return;
      case 'traitOfferCandidateContacts':
        recordTraitOfferCandidateContacts(emission.contacts);
        return;
      case 'derivedAcquisitionEntryFrontiers':
        recordDerivedAcquisitionEntryFrontiers(emission.frontiers);
        return;
      case 'timelineFacts':
        for (const node of emission.facts?.nodes ?? [])
          recordTimelineNode(node.owner, node.included);
        for (const dependency of emission.facts?.dependencies ?? [])
          recordTimelineDependency(dependency.owner, dependency.afterOwner);
        return;
      case 'traitChildSettlements':
        recordTraitChildSettlements(emission.checkpoints, emission.occurrenceOwner);
        return;
      case 'producerFrontiers':
        for (const frontier of emission.frontiers)
          indexRewardProducerFrontier(producerFrontiers, frontier);
        return;
      case 'runStateSnapshot':
        if (!runStateSnapshotsByOwner.has(emission.ownerKey))
          runStateSnapshotsByOwner.set(emission.ownerKey, emission.snapshot);
        return;
      case 'traitChildRunStateSnapshot': {
        const builder = traitChildSettlementBuilders.get(emission.childKey);
        if (builder === undefined)
          throw new BiomeRewardSimulationContractError(
            `trait-child settlement ${emission.childKey} is not accumulated`,
          );
        if (!builder.runStateSnapshots.has(emission.ownerKey))
          builder.runStateSnapshots.set(emission.ownerKey, emission.snapshot);
        return;
      }
      case 'targetHistory':
        targetHistoryByOrigin.set(
          semanticAddressKey(emission.checkpoint.origin),
          emission.checkpoint,
        );
        return;
      case 'storeSupport':
        storeSupportEntries.push(...emission.entries);
        return;
      case 'hubDeparture':
        recordHubDeparture(emission);
        return;
      case 'roomStartState':
        if (midBiomeStartStates[emission.point] !== undefined)
          fail(`a biome captures one ${emission.point} start state`);
        midBiomeStartStates[emission.point] = emission.capture;
        return;
      case 'keepsakeSelectionCandidate':
        keepsakeSelectionContexts.set(emission.key, emission.candidate);
        return;
      case 'keepsakeEquipResultCandidates':
        for (const entry of emission.candidates)
          keepsakeEquipResultContexts.set(entry.key, entry.candidate);
        return;
      case 'echoKeepsakeReplayOutcome':
        echoKeepsakeReplayOutcome = emission.outcome;
        return;
      case 'figLeafPhaseCandidates':
        for (const entry of emission.candidates)
          figLeafPhaseCandidates.set(entry.key, entry.candidate);
        return;
      case 'gorgonPhaseCandidate':
        gorgonPhaseCandidates.set(emission.key, emission.candidate);
        return;
      case 'judgmentArcanaCandidate':
        judgmentArcanaContexts.set(emission.key, emission.candidate);
        return;
      case 'figurineArcanaCandidate':
        figurineArcanaContexts.set(emission.key, emission.candidate);
        return;
      case 'nemesisRandomEventCandidate':
        nemesisRandomEventCandidates.set(emission.key, emission.candidate);
        return;
      case 'nemesisRandomEventAssessment': {
        const entry = nemesisRandomEventCandidates.get(emission.key);
        if (entry === undefined)
          fail(`Nemesis event ${emission.key} reached her interaction without her spawn`);
        nemesisRandomEventCandidates.set(
          emission.key,
          Object.freeze({ ...entry, assessment: emission.assessment }),
        );
        return;
      }
      case 'bossArcanaOutcomes':
        for (const outcome of emission.outcomes)
          bossArcanaOutcomes.set(semanticAddressKey(outcome.owner), outcome);
        return;
      case 'phantomExitSettlement':
        phantomExits.set(semanticAddressKey(emission.settlement.owner), emission.settlement);
        break;
      case 'roomLayoutSettlement':
        roomLayouts.set(semanticAddressKey(emission.settlement.owner), emission.settlement);
        return;
      case 'rerollSettlement':
        rerolls.set(semanticAddressKey(emission.settlement.owner), emission.settlement);
        return;
      case 'rerollPool':
        if (rerollPool.at(-1)?.remaining !== emission.point.remaining)
          rerollPool.push(emission.point);
        return;
      case 'rerollSurface': {
        // A surface keeps the pool it opened with; its append point moves on.
        const opened = rerollSurfaces.get(emission.capture.key)?.poolRemainingAtStart;
        rerollSurfaces.set(emission.capture.key, {
          capture: emission.capture,
          poolRemainingAtStart: opened ?? emission.capture.poolRemaining,
        });
        return;
      }
      case 'steadyGrowthThresholds':
        for (const outcome of emission.thresholds) {
          recordLanding(steadyGrowthOutcomes, outcome);
          latestSteadyGrowthOutcomes.set(
            semanticAddressKey(outcome.landing.owner),
            outcome.address,
          );
        }
        return;
      case 'transcendentEmbryoThresholds':
        for (const outcome of emission.thresholds)
          recordLanding(transcendentEmbryoOutcomes, outcome);
        return;
      case 'unlandedTimedOutcomes':
        unlandedTimedOutcomes.push(...emission.addresses);
        return;
      case 'fountainRarityCandidate':
        fountainRarityCandidateContexts.set(emission.key, emission.candidate);
        return;
      case 'fountainRaritySettlement':
        fountainRaritySettlements.set(
          semanticAddressKey(emission.settlement.address),
          emission.settlement,
        );
        return;
      default: {
        const unreachable: never = emission;
        return unreachable;
      }
    }
  }

  return Object.freeze({
    mergeEmissions(emissions: readonly ChronologyEmission[]): void {
      if (finished)
        throw new BiomeRewardSimulationContractError('chronology accumulator is already finished');
      for (const emission of emissions) {
        merged.push(emission);
        mergeEmission(emission);
      }
    },
    emissionCount: () => merged.length,
    emissionsThrough: (count: number) => Object.freeze(merged.slice(0, count)),
    findingEntries: () => Object.freeze([...findings.values()]),
    derivedAcquisitionEntryFrontier: (key: string) => derivedAcquisitionEntryContexts.get(key),
    acquisitionRoleFrontier: (key: string) => acquisitionConversionContexts.get(key),
    gorgonPhaseCandidate: (key: string) => gorgonPhaseCandidates.get(key),
    hasRunStateSnapshot: (ownerKey: string) => runStateSnapshotsByOwner.has(ownerKey),
    hasTargetHistory: (originKey: string) => targetHistoryByOrigin.has(originKey),
    traitChildCheckpointsAwaiting(occurrenceOwner: SemanticAddress, ownerKey: string) {
      const occurrenceKey = semanticAddressKey(occurrenceOwner);
      return Object.freeze(
        [...traitChildSettlementBuilders]
          .filter(
            ([, builder]) =>
              semanticAddressKey(builder.occurrenceOwner) === occurrenceKey &&
              !builder.runStateSnapshots.has(ownerKey),
          )
          .map(([key, builder]) => Object.freeze({ key, branch: builder.branch })),
      );
    },
    finish(): ChronologyAccumulation {
      finished = true;
      return Object.freeze({
        findingRegions: Object.freeze([...findings.values()]),
        generatedPickupPlacements: Object.freeze([...generatedPickupPlacements.values()]),
        producerFrontiers,
        reachedTraitOfferCandidateContexts,
        acquisitionConversionContexts,
        forfeitPreviews,
        rerollForfeitPreviews,
        derivedAcquisitionEntryContexts,
        timelineFacts:
          timelineFactNodes.size === 0 && timelineFactDependencies.size === 0
            ? EMPTY_PLANNER_TIMELINE_FACTS
            : Object.freeze({
                nodes: Object.freeze([...timelineFactNodes.values()]),
                dependencies: Object.freeze([...timelineFactDependencies.values()]),
              }),
        runStateSnapshots: Object.freeze([...runStateSnapshotsByOwner.values()]),
        traitChildSettlements: traitChildSettlementBuilders,
        targetHistory: Object.freeze([...targetHistoryByOrigin.values()]),
        storeSupport: Object.freeze(storeSupportEntries),
        hubDepartures: Object.freeze([...hubDepartures]),
        midBiomeStartStates: Object.freeze(midBiomeStartStates),
        echoKeepsakeReplayOutcome,
        keepsakeSelectionContexts,
        keepsakeEquipResultContexts,
        figLeafPhaseCandidates: Object.freeze([...figLeafPhaseCandidates.values()]),
        gorgonPhaseCandidates: Object.freeze([...gorgonPhaseCandidates.values()]),
        nemesisRandomEventCandidates: Object.freeze([...nemesisRandomEventCandidates.values()]),
        judgmentArcanaContexts,
        figurineArcanaContexts,
        bossArcanaOutcomes: Object.freeze([...bossArcanaOutcomes.values()]),
        phantomExits: Object.freeze([...phantomExits.values()]),
        roomLayouts: Object.freeze([...roomLayouts.values()]),
        rerolls: Object.freeze([...rerolls.values()]),
        rerollPool: Object.freeze([...rerollPool]),
        rerollSurfaces: Object.freeze(
          [...rerollSurfaces.values()].map(({ capture, poolRemainingAtStart }) =>
            capture.settle(poolRemainingAtStart),
          ),
        ),
        steadyGrowthOutcomes,
        transcendentEmbryoOutcomes,
        unlandedTimedOutcomes: Object.freeze([...unlandedTimedOutcomes]),
        fountainRarityCandidateContexts,
        fountainRaritySettlements,
      });
    },
  });
}

/** Lifecycle-transition findings, added through the merging writer. */
export function lifecycleFindings(
  findings: readonly {
    readonly finding: SemanticFinding;
    readonly region: string;
    readonly chronology: FindingChronology;
  }[],
): ChronologyEmission {
  return Object.freeze({
    kind: 'findings' as const,
    rule: 'add' as const,
    entries: findings.map((entry) => ({
      finding: entry.finding,
      atomicRegion: entry.region,
      chronology: entry.chronology,
    })),
  });
}

/** Generation findings, added through the merging writer without their evaluations. */
export function generationFindings(entries: readonly FindingRegionEntry[]): ChronologyEmission {
  return Object.freeze({
    kind: 'findings' as const,
    rule: 'add' as const,
    entries: entries.map((entry) => ({
      finding: entry.finding,
      atomicRegion: entry.atomicRegion,
      chronology: entry.chronology,
    })),
  });
}

/** Settlement findings replace their identity entry in place. */
export function settledFindings(entries: readonly FindingRegionEntry[]): ChronologyEmission {
  return Object.freeze({ kind: 'findings' as const, rule: 'set' as const, entries });
}

/** Region emissions merged with each retained level-resolution evaluation. */
export function mergedFindings(entries: readonly FindingRegionEntry[]): ChronologyEmission {
  return Object.freeze({ kind: 'findings' as const, rule: 'merge' as const, entries });
}

/** Ordered accumulator writes for one authored-site settlement. */
export function siteSettlementEmissions(
  result: AuthoredSiteSettlementResult,
  occurrenceOwner: SemanticAddress,
): readonly ChronologyEmission[] {
  return [
    {
      kind: 'findings',
      rule: 'add',
      entries: result.emissions.findings.flatMap((entry) => {
        const evaluations = entry.levelResolutionEvaluations ?? [];
        const added = {
          finding: entry.finding,
          atomicRegion: entry.atomicRegion,
          chronology: entry.chronology,
        };
        return evaluations.length === 0
          ? [added]
          : evaluations.map((evaluation) => ({ ...added, levelResolutionEvaluation: evaluation }));
      }),
    },
    { kind: 'acquisitionRoleFrontiers', frontiers: result.emissions.acquisitionRoleFrontiers },
    { kind: 'timelineFacts', facts: result.emissions.timelineFacts },
    {
      kind: 'derivedAcquisitionEntryFrontiers',
      frontiers: result.emissions.derivedEntryFrontiers,
    },
    {
      kind: 'traitChildSettlements',
      checkpoints: result.emissions.traitChildSettlements,
      occurrenceOwner,
    },
    { kind: 'producerFrontiers', frontiers: result.producerFrontiers },
  ];
}
