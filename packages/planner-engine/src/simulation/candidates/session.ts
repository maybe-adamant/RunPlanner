import type { Catalog } from '../../catalog-schema';
import {
  createBiomeAddress,
  type FieldsSpatialAddress,
  type HubDecisionAddress,
  type HubSlotAddress,
  type LocalVisitOrderAddress,
  type LocalVisitSlotAddress,
  type OccurrenceAddress,
  type RewardWheelAddress,
  type TraitOfferAddress,
} from '../../authored-project/addresses';
import type {
  AuthoredTraitOffer,
  AuthoredTraitOfferTraits,
} from '../../authored-project/traits/state';
import type { ProjectDocument } from '../../authored-project/model';
import type { ProjectCandidateArtifacts } from '../evaluation/candidate-artifacts';
import { candidateArtifactsForProjectEvaluationAssembly } from '../evaluation/project-evaluation-assembly';
import type {
  ProjectEvaluation,
  ProjectEvaluationAssembly,
} from '../evaluation/evaluation-products';
import {
  evaluateBatchRewardStoreCandidate,
  type BatchRewardStoreCandidateQuery,
  type EvaluatedBatchRewardStoreCandidate,
} from './batch-reward-store';
import {
  evaluateFieldsCageOutcomeCandidate,
  type EvaluatedFieldsCageOutcomeCandidate,
  type FieldsCageOutcomeCandidateQuery,
} from './fields-cage-outcome';
import {
  hubActionOrderContextReached,
  hubSlotContextReached,
  sideRoomEntryOrderContextReached,
  sideRoomGenerationContextReached,
  evaluateHubSlotCandidate,
  evaluateHubActionOrderCandidate,
  evaluateSideRoomEntryOrderCandidate,
  evaluateSideRoomGenerationCandidate,
  type EvaluatedHubSlotCandidate,
  type EvaluatedHubActionOrderCandidate,
  type EvaluatedSideRoomEntryOrderCandidate,
  type EvaluatedSideRoomGenerationCandidate,
  type HubSlotCandidateQuery,
  type HubActionOrderCandidateQuery,
  type SideRoomEntryOrderCandidateQuery,
  type SideRoomGenerationCandidateQuery,
} from './hub';
import {
  evaluateRewardProducerCandidate,
  type EvaluatedIncomingRewardCandidate,
  type EvaluatedStartingRewardCandidate,
  type EvaluatedLocalRewardCandidate,
  type EvaluatedRewardWheelOfferCandidate,
  type EvaluatedShopOfferCandidate,
  type EvaluatedAcquisitionEntryOfferCandidate,
  type AcquisitionEntryOfferCandidateQuery,
  type IncomingRewardCandidateQuery,
  type StartingRewardCandidateQuery,
  type LocalRewardCandidateQuery,
  type RewardWheelOfferCandidateQuery,
  type ShopOfferCandidateQuery,
  type ShopOfferOptionCandidateQuery,
  type InfernalContractPedestalCandidateQuery,
  type InfernalContractPedestalOptionCandidateQuery,
  type EvaluatedInfernalContractPedestalCandidate,
  type EvaluatedPhantomExitRewardCandidate,
  type EvaluatedRerollRewardCandidate,
  type PhantomExitRewardCandidateQuery,
  type RerollRewardCandidateQuery,
} from './reward-producer';
import {
  evaluateCountedRewardDomain,
  type EvaluatedCountedRewardDomain,
  type CountedRewardDomainEvaluation,
  type CountedRewardDomainQuery,
} from './counted-reward-domain';
import {
  rewardWheelContextReached,
  shipEncounterCountContextReached,
  evaluateRewardWheelLifecycleCandidate,
  evaluateShipEncounterCountCandidate,
  type EvaluatedRewardWheelOfferCountCandidate,
  type EvaluatedRewardWheelPickedCandidate,
  type EvaluatedRewardWheelStoreCandidate,
  type EvaluatedShipEncounterCountCandidate,
  type RewardWheelOfferCountCandidateQuery,
  type RewardWheelPickedCandidateQuery,
  type RewardWheelStoreCandidateQuery,
  type ShipEncounterCountCandidateQuery,
} from './room-lifecycle';
import {
  evaluateRoomTargetCandidate,
  type EvaluatedRoomTargetCandidate,
  type RoomTargetCandidateQuery,
} from './room-target';
import {
  evaluateStartRoomCandidate,
  type EvaluatedStartRoomCandidate,
  type StartRoomCandidateQuery,
} from './start-room';
import {
  evaluateTakeoverPrebossBatch,
  type EvaluatedTakeoverPrebossBatchCandidate,
  type TakeoverPrebossBatchCandidateQuery,
} from './takeover-preboss';
import {
  evaluateHubTerminalTakeover,
  type EvaluatedHubTerminalTakeoverCandidate,
  type HubTerminalTakeoverCandidateQuery,
} from './takeover-hub';
import type { CandidateContextUnavailable } from './availability';
import {
  evaluateJudgmentArcanaCandidate,
  type JudgmentArcanaCandidateQuery,
  type EvaluatedJudgmentArcanaCandidate,
} from './judgment-arcana';
import {
  evaluateFigurineArcanaCandidate,
  type FigurineArcanaCandidateQuery,
  type EvaluatedFigurineArcanaCandidate,
} from './figurine-arcana';
import {
  evaluateTraitAcquisitionTargetDomain,
  evaluateTraitCarrierChildDomain,
  evaluateCirceResolutionDomain,
  evaluateEchoPomTargetDomain,
  evaluateNaturalSelectionResultCandidate,
  evaluateRansomAssessmentCandidate,
  evaluateEchoLastRunBoonDomain,
  evaluateAllTogetherSetDomain,
  type CirceResolutionDomainEvaluation,
  type CirceResolutionDomainQuery,
  type EvaluatedCirceResolutionDomain,
  type EvaluatedEchoPomTargetDomain,
  type EchoPomTargetDomainEvaluation,
  type EchoPomTargetDomainQuery,
  type NaturalSelectionResultCandidateQuery,
  type NaturalSelectionResultCandidateEvaluation,
  type EvaluatedNaturalSelectionResultCandidate,
  type EvaluatedRansomAssessmentCandidate,
  type RansomAssessmentCandidateQuery,
  type RansomAssessmentCandidateEvaluation,
  type EchoLastRunBoonDomainQuery,
  type EchoLastRunBoonDomainEvaluation,
  type EvaluatedEchoLastRunBoonDomain,
  type AllTogetherSetDomainQuery,
  type AllTogetherSetDomainEvaluation,
  type EvaluatedAllTogetherSetDomain,
  type EvaluatedConcaveStoneCarrierDomain,
  evaluateTraitOfferCandidate,
  evaluateTraitOfferFocusedOptionCandidate,
  type EvaluatedTraitAcquisitionTargetDomain,
  type EvaluatedLatestModelTargetsDomain,
  type EvaluatedTraitOfferCandidate,
  type EvaluatedTraitOfferFocusedOptionCandidate,
  type TraitAcquisitionTargetDomainEvaluation,
  type TraitAcquisitionTargetDomainQuery,
  type TraitCarrierChildDomainEvaluation,
  type TraitCarrierChildDomainQuery,
  type TraitOfferCandidateQuery,
  type TraitOfferFocusedOptionCandidateEvaluation,
  type TraitOfferFocusedOptionCandidateQuery,
} from './trait-offer/query';
import {
  evaluateKeepsakeSelectionCandidate,
  type EvaluatedKeepsakeSelectionCandidate,
  type KeepsakeSelectionCandidateQuery,
} from './keepsake-selection';
import {
  evaluateKeepsakeEquipResultCandidate,
  type EvaluatedKeepsakeEquipResultCandidate,
  type KeepsakeEquipResultCandidateQuery,
} from './keepsake-equip-result';
import {
  evaluateAcquisitionConversionCandidate,
  type AcquisitionConversionCandidateQuery,
  type EvaluatedAcquisitionConversionCandidate,
} from './acquisition-conversion';
import {
  evaluateSteadyGrowthOutcomeCandidate,
  type EvaluatedSteadyGrowthOutcomeCandidate,
  type SteadyGrowthOutcomeCandidateQuery,
} from './steady-growth';
import {
  evaluateFountainRarityOutcomeCandidate,
  type EvaluatedFountainRarityOutcomeCandidate,
  type FountainRarityOutcomeCandidateQuery,
} from './fountain-rarity';
import {
  evaluateTranscendentEmbryoOutcomeCandidate,
  type EvaluatedTranscendentEmbryoOutcomeCandidate,
  type TranscendentEmbryoOutcomeCandidateQuery,
} from './transcendent-embryo';
import {
  evaluateRoomLayoutEntryCandidate,
  roomLayoutEntryContextReached,
  type EvaluatedRoomLayoutEntryCandidate,
  type RoomLayoutEntryCandidateQuery,
} from './room-layout-entry';
import {
  fieldsSpatialPointContextReached,
  evaluateFieldsSpatialPointCandidate,
  type EvaluatedFieldsSpatialPointCandidate,
  type FieldsSpatialPointCandidateQuery,
} from './fields-spatial';

export type ProjectCandidateQuery =
  | BatchRewardStoreCandidateQuery
  | FieldsCageOutcomeCandidateQuery
  | HubSlotCandidateQuery
  | HubActionOrderCandidateQuery
  | IncomingRewardCandidateQuery
  | StartingRewardCandidateQuery
  | LocalRewardCandidateQuery
  | RewardWheelOfferCandidateQuery
  | RewardWheelOfferCountCandidateQuery
  | RewardWheelPickedCandidateQuery
  | RewardWheelStoreCandidateQuery
  | RoomTargetCandidateQuery
  | ShipEncounterCountCandidateQuery
  | ShopOfferCandidateQuery
  | ShopOfferOptionCandidateQuery
  | InfernalContractPedestalCandidateQuery
  | PhantomExitRewardCandidateQuery
  | RerollRewardCandidateQuery
  | InfernalContractPedestalOptionCandidateQuery
  | AcquisitionEntryOfferCandidateQuery
  | SideRoomEntryOrderCandidateQuery
  | SideRoomGenerationCandidateQuery
  | StartRoomCandidateQuery
  | TakeoverPrebossBatchCandidateQuery
  | HubTerminalTakeoverCandidateQuery
  | TraitOfferCandidateQuery
  | JudgmentArcanaCandidateQuery
  | FigurineArcanaCandidateQuery
  | KeepsakeSelectionCandidateQuery
  | KeepsakeEquipResultCandidateQuery
  | AcquisitionConversionCandidateQuery
  | SteadyGrowthOutcomeCandidateQuery
  | FountainRarityOutcomeCandidateQuery
  | TranscendentEmbryoOutcomeCandidateQuery
  | FieldsSpatialPointCandidateQuery
  | RoomLayoutEntryCandidateQuery;

/** Candidate-session-only query vocabulary, including focused trait support. */
export type ProjectCandidateSessionQuery =
  | ProjectCandidateQuery
  | TraitOfferFocusedOptionCandidateQuery
  | RansomAssessmentCandidateQuery
  | TraitAcquisitionTargetDomainQuery
  | TraitCarrierChildDomainQuery
  | CirceResolutionDomainQuery
  | EchoPomTargetDomainQuery
  | NaturalSelectionResultCandidateQuery
  | EchoLastRunBoonDomainQuery
  | AllTogetherSetDomainQuery
  | CountedRewardDomainQuery
  | SteadyGrowthOutcomeCandidateQuery;

export type ProjectCandidateEvaluation =
  | CandidateContextUnavailable
  | EvaluatedBatchRewardStoreCandidate
  | EvaluatedFieldsCageOutcomeCandidate
  | EvaluatedHubSlotCandidate
  | EvaluatedHubActionOrderCandidate
  | EvaluatedIncomingRewardCandidate
  | EvaluatedStartingRewardCandidate
  | EvaluatedLocalRewardCandidate
  | EvaluatedRewardWheelOfferCandidate
  | EvaluatedRewardWheelOfferCountCandidate
  | EvaluatedRewardWheelPickedCandidate
  | EvaluatedRewardWheelStoreCandidate
  | EvaluatedRoomTargetCandidate
  | EvaluatedShipEncounterCountCandidate
  | EvaluatedShopOfferCandidate
  | EvaluatedInfernalContractPedestalCandidate
  | EvaluatedPhantomExitRewardCandidate
  | EvaluatedRerollRewardCandidate
  | EvaluatedAcquisitionEntryOfferCandidate
  | EvaluatedSideRoomEntryOrderCandidate
  | EvaluatedSideRoomGenerationCandidate
  | EvaluatedStartRoomCandidate
  | EvaluatedTakeoverPrebossBatchCandidate
  | EvaluatedHubTerminalTakeoverCandidate
  | EvaluatedTraitOfferCandidate
  | EvaluatedJudgmentArcanaCandidate
  | EvaluatedFigurineArcanaCandidate
  | EvaluatedKeepsakeSelectionCandidate
  | EvaluatedKeepsakeEquipResultCandidate
  | EvaluatedAcquisitionConversionCandidate
  | EvaluatedSteadyGrowthOutcomeCandidate
  | EvaluatedFountainRarityOutcomeCandidate
  | EvaluatedTranscendentEmbryoOutcomeCandidate
  | EvaluatedFieldsSpatialPointCandidate
  | EvaluatedRoomLayoutEntryCandidate;

/** Result vocabulary corresponding to `ProjectCandidateSessionQuery`. */
export type ProjectCandidateSessionEvaluation =
  | ProjectCandidateEvaluation
  | EvaluatedTraitOfferFocusedOptionCandidate
  | EvaluatedRansomAssessmentCandidate
  | EvaluatedTraitAcquisitionTargetDomain
  | EvaluatedLatestModelTargetsDomain
  | EvaluatedCirceResolutionDomain
  | EvaluatedEchoPomTargetDomain
  | EvaluatedNaturalSelectionResultCandidate
  | EvaluatedEchoLastRunBoonDomain
  | EvaluatedAllTogetherSetDomain
  | EvaluatedConcaveStoneCarrierDomain
  | EvaluatedCountedRewardDomain;

export type CandidateEvaluationEvent =
  | {
      readonly kind: 'queryBatch';
      readonly queryCount: number;
    }
  | {
      readonly kind: 'fieldsActionBiomeReplay';
      readonly owner: import('../../authored-project/addresses').OccurrenceAddress;
    };

type RerolledTraitScreensGuess =
  | readonly import('../../authored-project/traits/state').AuthoredRerolledTraitScreen[]
  | readonly import('../../authored-project/traits/state').AuthoredRerolledChaosScreen[];

export interface ProjectCandidateSessionOptions {
  readonly observe?: (event: CandidateEvaluationEvent) => void;
}

/** An owner whose exact candidate context a native control reads before loading candidates. */
export type CandidateContextOwner =
  | { readonly kind: 'rewardWheel'; readonly wheel: RewardWheelAddress }
  | { readonly kind: 'shipEncounterCount'; readonly occurrence: OccurrenceAddress }
  | { readonly kind: 'hubSlot'; readonly slot: HubSlotAddress }
  | { readonly kind: 'hubActionOrder'; readonly hub: HubDecisionAddress }
  | { readonly kind: 'sideRoomGeneration'; readonly sideRoom: LocalVisitSlotAddress }
  | { readonly kind: 'sideRoomEntryOrder'; readonly group: LocalVisitOrderAddress }
  | { readonly kind: 'fieldsSpatialPoint'; readonly spatial: FieldsSpatialAddress }
  | { readonly kind: 'roomLayoutEntry'; readonly occurrence: OccurrenceAddress };

export interface ProjectCandidateSession {
  /**
   * Whether an exact candidate context exists for this owner at its checkpoint.
   * Reads retained products only: it evaluates no candidate and replays nothing.
   */
  readonly contextReached: (owner: CandidateContextOwner) => boolean;
  readonly project: ProjectDocument;
  readonly evaluation: ProjectEvaluation;
  readonly evaluate: {
    (query: TraitOfferFocusedOptionCandidateQuery): TraitOfferFocusedOptionCandidateEvaluation;
    (
      queries: readonly TraitOfferFocusedOptionCandidateQuery[],
    ): readonly TraitOfferFocusedOptionCandidateEvaluation[];
    (query: RansomAssessmentCandidateQuery): RansomAssessmentCandidateEvaluation;
    (
      queries: readonly RansomAssessmentCandidateQuery[],
    ): readonly RansomAssessmentCandidateEvaluation[];
    (query: TraitAcquisitionTargetDomainQuery): TraitAcquisitionTargetDomainEvaluation;
    (
      queries: readonly TraitAcquisitionTargetDomainQuery[],
    ): readonly TraitAcquisitionTargetDomainEvaluation[];
    (query: TraitCarrierChildDomainQuery): TraitCarrierChildDomainEvaluation;
    (
      queries: readonly TraitCarrierChildDomainQuery[],
    ): readonly TraitCarrierChildDomainEvaluation[];
    (query: CirceResolutionDomainQuery): CirceResolutionDomainEvaluation;
    (queries: readonly CirceResolutionDomainQuery[]): readonly CirceResolutionDomainEvaluation[];
    (query: EchoPomTargetDomainQuery): EchoPomTargetDomainEvaluation;
    (queries: readonly EchoPomTargetDomainQuery[]): readonly EchoPomTargetDomainEvaluation[];
    (query: NaturalSelectionResultCandidateQuery): NaturalSelectionResultCandidateEvaluation;
    (
      queries: readonly NaturalSelectionResultCandidateQuery[],
    ): readonly NaturalSelectionResultCandidateEvaluation[];
    (query: EchoLastRunBoonDomainQuery): EchoLastRunBoonDomainEvaluation;
    (queries: readonly EchoLastRunBoonDomainQuery[]): readonly EchoLastRunBoonDomainEvaluation[];
    (query: AllTogetherSetDomainQuery): AllTogetherSetDomainEvaluation;
    (queries: readonly AllTogetherSetDomainQuery[]): readonly AllTogetherSetDomainEvaluation[];
    (query: CountedRewardDomainQuery): CountedRewardDomainEvaluation;
    (queries: readonly CountedRewardDomainQuery[]): readonly CountedRewardDomainEvaluation[];
    (query: ProjectCandidateQuery): ProjectCandidateEvaluation;
    (queries: readonly ProjectCandidateQuery[]): readonly ProjectCandidateEvaluation[];
    (query: ProjectCandidateSessionQuery): ProjectCandidateSessionEvaluation;
    (
      queries: readonly ProjectCandidateSessionQuery[],
    ): readonly ProjectCandidateSessionEvaluation[];
  };
  /**
   * Exact trait-outcome transitions retained behind the prepared session. A
   * seed draws the starting outcome at the game's generation odds: the same
   * seed at the same state gives the same screen.
   */
  readonly traitOfferStartingOutcome: (
    owner: TraitOfferAddress,
    giverKey: string,
    seed?: string,
  ) => AuthoredTraitOffer | undefined;
  /**
   * A Chaos offer's start with this option selected. One seed draws one
   * screen, so each option of a seeded start carries its own drawn pair.
   */
  readonly chaosStartingOutcome: (
    owner: TraitOfferAddress,
    optionKey: import('../../authored-project/traits/state').TraitOptionKey,
    seed?: string,
  ) => import('../../authored-project/traits/state').AuthoredChaosTraitOffer | undefined;
  /** A guessed legal chain of screens rerolled away before these final rows. */
  readonly rerolledTraitScreensGuess: (
    owner: TraitOfferAddress,
    value: AuthoredTraitOffer,
    count: number,
  ) => RerolledTraitScreensGuess | undefined;
  readonly appendTraitOfferDraft: (
    owner: TraitOfferAddress,
    value: AuthoredTraitOffer,
  ) => AuthoredTraitOfferTraits | undefined;
  readonly removeTraitOfferDraft: (
    owner: TraitOfferAddress,
    value: AuthoredTraitOfferTraits,
  ) => AuthoredTraitOffer | undefined;
  readonly chaosOfferDomain: (
    owner: TraitOfferAddress,
    value?: AuthoredTraitOffer,
  ) => import('./trait-offer/capability').ChaosOfferDomain | undefined;
}

function assertNever(value: never): never {
  throw new Error(`candidate dispatcher received an unknown query: ${String(value)}`);
}

function evaluateCandidateQuery(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  candidateArtifacts: ProjectCandidateArtifacts,
  query: ProjectCandidateSessionQuery,
): ProjectCandidateSessionEvaluation {
  const { project, evaluation } = assembly;
  switch (query.kind) {
    case 'acquisitionConversion':
      return evaluateAcquisitionConversionCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(
          createBiomeAddress(query.acquisition.routeKey, query.acquisition.biomeKey),
        )?.acquisitionConversions,
        query,
      );
    case 'steadyGrowthOutcome':
      return evaluateSteadyGrowthOutcomeCandidate(
        catalog,
        project,
        evaluation,
        // A cycle's capability lives in the biome where it landed.
        evaluation.route.biomes
          .map((biome) => candidateArtifacts.biomeAt(biome.origin)?.steadyGrowth)
          .find((artifacts) => artifacts?.at(query.outcome) !== undefined),
        query,
      );
    case 'fountainRarityOutcome':
      return evaluateFountainRarityOutcomeCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(
          createBiomeAddress(query.outcome.routeKey, query.outcome.biomeKey),
        )?.fountainRarity,
        query,
      );
    case 'transcendentEmbryoOutcome':
      return evaluateTranscendentEmbryoOutcomeCandidate(
        catalog,
        project,
        evaluation,
        evaluation.route.biomes
          .map((biome) => candidateArtifacts.biomeAt(biome.origin)?.transcendentEmbryo)
          .find((artifacts) => artifacts?.at(query.outcome) !== undefined),
        query,
      );
    case 'fieldsSpatialPoint':
      return evaluateFieldsSpatialPointCandidate(catalog, project, evaluation, query);
    case 'roomLayoutEntry':
      return evaluateRoomLayoutEntryCandidate(catalog, project, evaluation, query);
    case 'keepsakeEquipResult':
      return evaluateKeepsakeEquipResultCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.keepsakeEquipResults,
        candidateArtifacts.keepsakeSelections,
        query,
      );
    case 'keepsakeSelection':
      return evaluateKeepsakeSelectionCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.keepsakeSelections,
        query,
      );
    case 'judgmentArcana':
      return evaluateJudgmentArcanaCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(
          createBiomeAddress(query.judgment.routeKey, query.judgment.biomeKey),
        )?.judgmentArcana,
        query,
      );
    case 'figurineArcana':
      return evaluateFigurineArcanaCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(
          createBiomeAddress(query.figurine.routeKey, query.figurine.biomeKey),
        )?.figurineArcana,
        query,
      );
    case 'startRoom':
      return evaluateStartRoomCandidate(catalog, project, query);
    case 'roomTarget':
      return evaluateRoomTargetCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.target.routeKey, query.target.biomeKey))
          ?.roomTargets,
        query,
      );
    case 'takeoverPrebossBatch':
      return evaluateTakeoverPrebossBatch(catalog, project, evaluation, query);
    case 'hubTerminalTakeover':
      return evaluateHubTerminalTakeover(catalog, project, evaluation, query);
    case 'batchRewardStore':
      return evaluateBatchRewardStoreCandidate(catalog, project, evaluation, query);
    case 'fieldsCageOutcome':
      return evaluateFieldsCageOutcomeCandidate(catalog, project, evaluation, query);
    case 'hubSlot':
      return evaluateHubSlotCandidate(catalog, project, evaluation, query);
    case 'hubActionOrder':
      return evaluateHubActionOrderCandidate(catalog, project, evaluation, query);
    case 'sideRoomGeneration':
      return evaluateSideRoomGenerationCandidate(catalog, project, evaluation, query);
    case 'sideRoomEntryOrder':
      return evaluateSideRoomEntryOrderCandidate(catalog, project, evaluation, query);
    case 'incomingReward':
    case 'startingReward':
      return evaluateRewardProducerCandidate(
        catalog,
        project,
        evaluation,
        query.kind === 'startingReward'
          ? undefined
          : candidateArtifacts.biomeAt(
              createBiomeAddress(query.reward.routeKey, query.reward.biomeKey),
            )?.rewardProducers,
        query.kind === 'startingReward'
          ? candidateArtifacts.startingRewardAt(query.reward)
          : undefined,
        query,
      );
    case 'localReward':
      return evaluateRewardProducerCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.reward.routeKey, query.reward.biomeKey))
          ?.rewardProducers,
        undefined,
        query,
      );
    case 'rewardWheelOffer':
      return evaluateRewardProducerCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.offer.routeKey, query.offer.biomeKey))
          ?.rewardProducers,
        undefined,
        query,
      );
    case 'countedRewardDomain':
      return evaluateCountedRewardDomain(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.owner.routeKey, query.owner.biomeKey))
          ?.rewardProducers,
        query,
      );
    case 'shopOffer':
    case 'shopOfferOption':
      return evaluateRewardProducerCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.offer.routeKey, query.offer.biomeKey))
          ?.rewardProducers,
        undefined,
        query,
      );
    case 'infernalContractPedestal':
    case 'infernalContractPedestalOption':
      return evaluateRewardProducerCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(
          createBiomeAddress(query.pedestal.routeKey, query.pedestal.biomeKey),
        )?.rewardProducers,
        undefined,
        query,
      );
    case 'phantomExitReward':
    case 'rerollReward': {
      const owner = query.kind === 'phantomExitReward' ? query.exit : query.reroll;
      return evaluateRewardProducerCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(owner.routeKey, owner.biomeKey))
          ?.rewardProducers,
        undefined,
        query,
      );
    }
    case 'acquisitionEntryOffer':
      return evaluateRewardProducerCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.entry.routeKey, query.entry.biomeKey))
          ?.rewardProducers,
        undefined,
        query,
      );
    case 'shipEncounterCount':
      return evaluateShipEncounterCountCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(
          createBiomeAddress(query.occurrence.routeKey, query.occurrence.biomeKey),
        )?.roomLifecycles,
        candidateArtifacts.biomeAt(
          createBiomeAddress(query.occurrence.routeKey, query.occurrence.biomeKey),
        )?.encounters,
        query,
      );
    case 'rewardWheelOfferCount':
      return evaluateRewardWheelLifecycleCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.wheel.routeKey, query.wheel.biomeKey))
          ?.roomLifecycles,
        query,
      );
    case 'rewardWheelStore':
      return evaluateRewardWheelLifecycleCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.wheel.routeKey, query.wheel.biomeKey))
          ?.roomLifecycles,
        query,
      );
    case 'rewardWheelPicked':
      return evaluateRewardWheelLifecycleCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.wheel.routeKey, query.wheel.biomeKey))
          ?.roomLifecycles,
        query,
      );
    case 'traitOffer':
      return evaluateTraitOfferCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'traitOfferFocusedOption':
      return evaluateTraitOfferFocusedOptionCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'ransomAssessment':
      return evaluateRansomAssessmentCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'traitAcquisitionTargetDomain':
      return evaluateTraitAcquisitionTargetDomain(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'traitCarrierChildDomain':
      return evaluateTraitCarrierChildDomain(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'circeResolutionDomain':
      return evaluateCirceResolutionDomain(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'echoPomTargetDomain':
      return evaluateEchoPomTargetDomain(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'naturalSelectionResult':
      return evaluateNaturalSelectionResultCandidate(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.result.routeKey, query.result.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'echoLastRunBoonDomain':
      return evaluateEchoLastRunBoonDomain(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
    case 'allTogetherSetDomain':
      return evaluateAllTogetherSetDomain(
        catalog,
        project,
        evaluation,
        candidateArtifacts.biomeAt(createBiomeAddress(query.trait.routeKey, query.trait.biomeKey))
          ?.traitOffers,
        query,
      );
  }
  return assertNever(query);
}

export function createPreparedProjectCandidateSession(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  options: ProjectCandidateSessionOptions = {},
): ProjectCandidateSession {
  // Attest the exact assembly at binding time even when no query is loaded.
  const candidateArtifacts = candidateArtifactsForProjectEvaluationAssembly(assembly);
  const { project, evaluation } = assembly;
  function evaluate(query: ProjectCandidateQuery): ProjectCandidateEvaluation;
  function evaluate(
    queries: readonly ProjectCandidateQuery[],
  ): readonly ProjectCandidateEvaluation[];
  function evaluate(
    query: TraitOfferFocusedOptionCandidateQuery,
  ): TraitOfferFocusedOptionCandidateEvaluation;
  function evaluate(
    queries: readonly TraitOfferFocusedOptionCandidateQuery[],
  ): readonly TraitOfferFocusedOptionCandidateEvaluation[];
  function evaluate(query: RansomAssessmentCandidateQuery): RansomAssessmentCandidateEvaluation;
  function evaluate(
    queries: readonly RansomAssessmentCandidateQuery[],
  ): readonly RansomAssessmentCandidateEvaluation[];
  function evaluate(
    query: TraitAcquisitionTargetDomainQuery,
  ): TraitAcquisitionTargetDomainEvaluation;
  function evaluate(
    queries: readonly TraitAcquisitionTargetDomainQuery[],
  ): readonly TraitAcquisitionTargetDomainEvaluation[];
  function evaluate(query: TraitCarrierChildDomainQuery): TraitCarrierChildDomainEvaluation;
  function evaluate(
    queries: readonly TraitCarrierChildDomainQuery[],
  ): readonly TraitCarrierChildDomainEvaluation[];
  function evaluate(query: CirceResolutionDomainQuery): CirceResolutionDomainEvaluation;
  function evaluate(
    queries: readonly CirceResolutionDomainQuery[],
  ): readonly CirceResolutionDomainEvaluation[];
  function evaluate(query: EchoPomTargetDomainQuery): EchoPomTargetDomainEvaluation;
  function evaluate(
    queries: readonly EchoPomTargetDomainQuery[],
  ): readonly EchoPomTargetDomainEvaluation[];
  function evaluate(
    query: NaturalSelectionResultCandidateQuery,
  ): NaturalSelectionResultCandidateEvaluation;
  function evaluate(
    queries: readonly NaturalSelectionResultCandidateQuery[],
  ): readonly NaturalSelectionResultCandidateEvaluation[];
  function evaluate(query: EchoLastRunBoonDomainQuery): EchoLastRunBoonDomainEvaluation;
  function evaluate(
    queries: readonly EchoLastRunBoonDomainQuery[],
  ): readonly EchoLastRunBoonDomainEvaluation[];
  function evaluate(query: AllTogetherSetDomainQuery): AllTogetherSetDomainEvaluation;
  function evaluate(
    queries: readonly AllTogetherSetDomainQuery[],
  ): readonly AllTogetherSetDomainEvaluation[];
  function evaluate(query: CountedRewardDomainQuery): CountedRewardDomainEvaluation;
  function evaluate(
    queries: readonly CountedRewardDomainQuery[],
  ): readonly CountedRewardDomainEvaluation[];
  function evaluate(query: ProjectCandidateSessionQuery): ProjectCandidateSessionEvaluation;
  function evaluate(
    queries: readonly ProjectCandidateSessionQuery[],
  ): readonly ProjectCandidateSessionEvaluation[];
  function evaluate(
    queryOrQueries: ProjectCandidateSessionQuery | readonly ProjectCandidateSessionQuery[],
  ): ProjectCandidateSessionEvaluation | readonly ProjectCandidateSessionEvaluation[] {
    if (!Array.isArray(queryOrQueries)) {
      return evaluateCandidateQuery(
        catalog,
        assembly,
        candidateArtifacts,
        queryOrQueries as ProjectCandidateSessionQuery,
      );
    }
    const queries = queryOrQueries as readonly ProjectCandidateSessionQuery[];
    options.observe?.(Object.freeze({ kind: 'queryBatch', queryCount: queries.length }));
    return Object.freeze(
      queries.map((query) => evaluateCandidateQuery(catalog, assembly, candidateArtifacts, query)),
    );
  }
  const traitCapability = (owner: TraitOfferAddress) =>
    candidateArtifacts
      .biomeAt(createBiomeAddress(owner.routeKey, owner.biomeKey))
      ?.traitOffers.at(owner);
  const contextReached = (owner: CandidateContextOwner): boolean => {
    switch (owner.kind) {
      case 'rewardWheel':
        return rewardWheelContextReached(
          evaluation,
          candidateArtifacts.biomeAt(createBiomeAddress(owner.wheel.routeKey, owner.wheel.biomeKey))
            ?.roomLifecycles,
          owner.wheel,
        );
      case 'shipEncounterCount': {
        const biome = candidateArtifacts.biomeAt(
          createBiomeAddress(owner.occurrence.routeKey, owner.occurrence.biomeKey),
        );
        return shipEncounterCountContextReached(
          evaluation,
          biome?.roomLifecycles,
          biome?.encounters,
          owner.occurrence,
        );
      }
      case 'hubSlot':
        return hubSlotContextReached(catalog, project, owner.slot);
      case 'hubActionOrder':
        return hubActionOrderContextReached(catalog, project, evaluation, owner.hub);
      case 'sideRoomGeneration':
        return sideRoomGenerationContextReached(project, evaluation, owner.sideRoom);
      case 'sideRoomEntryOrder':
        return sideRoomEntryOrderContextReached(catalog, project, evaluation, owner.group);
      case 'fieldsSpatialPoint':
        return fieldsSpatialPointContextReached(catalog, evaluation, owner.spatial);
      case 'roomLayoutEntry':
        return roomLayoutEntryContextReached(evaluation, owner.occurrence);
    }
  };
  return Object.freeze({
    project,
    evaluation,
    evaluate,
    contextReached,
    traitOfferStartingOutcome: (owner: TraitOfferAddress, giverKey: string, seed?: string) =>
      traitCapability(owner)?.traitOfferStartingOutcome(giverKey, seed),
    chaosStartingOutcome: (
      owner: TraitOfferAddress,
      optionKey: import('../../authored-project/traits/state').TraitOptionKey,
      seed?: string,
    ) => traitCapability(owner)?.chaosStartingOutcome(optionKey, seed),
    rerolledTraitScreensGuess: (
      owner: TraitOfferAddress,
      value: AuthoredTraitOffer,
      count: number,
    ) => traitCapability(owner)?.rerolledScreensGuess(value, count),
    appendTraitOfferDraft: (owner: TraitOfferAddress, value: AuthoredTraitOffer) =>
      traitCapability(owner)?.appendTraitOptionDraft(value),
    removeTraitOfferDraft: (owner: TraitOfferAddress, value: AuthoredTraitOfferTraits) =>
      traitCapability(owner)?.removeTraitOptionDraft(value),
    chaosOfferDomain: (owner: TraitOfferAddress, value?: AuthoredTraitOffer) =>
      traitCapability(owner)?.chaosOfferDomain(value),
  });
}
