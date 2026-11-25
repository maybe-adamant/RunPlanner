import type { Catalog } from '../../catalog-schema';
import {
  type IncomingRewardAddress,
  type AcquisitionEntryAddress,
  type LocalRewardAddress,
  type StartingRewardAddress,
  type RewardWheelOfferAddress,
  type ShopOfferAddress,
  type InfernalContractPedestalAddress,
  type PhantomExitAddress,
} from '../../authored-project/addresses';
import type { ProjectDocument } from '../../authored-project/model';
import type { RouteLoadout } from '../../authored-project/model';
import type { ResolvedRoutePosition } from '../../authored-project/route-context';
import { createRouteStartHistoryView } from '../history/fold';
import type { ResolvedRewardOffer, ShopOptionSelection } from '../../reward-kernel';
import type { ProjectEvaluation } from '../evaluation/evaluation-products';
import {
  createRewardProducerCandidateResult,
  type RewardProducerCandidateArtifacts,
  type RewardProducerCandidateCapability,
  type RewardProducerCandidateResult,
  type RewardProducerOwnerAddress,
} from '../rewards/producer-frontiers';
import { initializeRewardBranch } from '../rewards/branch-lifecycle';
import { createArcanaFearState } from '../arcana-fear';
import { createRouteStartRewardFacts } from '../rewards/facts';
import type { ForfeitOnionCapability } from '../rewards/acquisition/artifacts';
import { forfeitWouldTake } from '../rewards/biome/offer-lifecycle/spawned-trait-offers';
import {
  countedStoreStanding,
  explainRewardOfferExclusions,
  processRewardOffer,
  type OfferProcessingContext,
} from '../rewards/offer-generation';
import {
  coverageUnavailable,
  producerUnavailable,
  unavailableForBiome,
  type CandidateContextUnavailable,
} from './availability';
import { candidateBiome, type CandidateBiomeEvaluation } from './evaluated-biome';
import { wheelState } from './ship-owner';

export interface IncomingRewardCandidateQuery {
  readonly kind: 'incomingReward';
  readonly reward: IncomingRewardAddress;
  readonly value: ResolvedRewardOffer;
}

/** A route-owned offer candidate that is valid before any entry room is selected. */
export interface StartingRewardCandidateQuery {
  readonly kind: 'startingReward';
  readonly reward: StartingRewardAddress;
  readonly value: ResolvedRewardOffer;
}

export interface LocalRewardCandidateQuery {
  readonly kind: 'localReward';
  readonly reward: LocalRewardAddress;
  readonly value: ResolvedRewardOffer;
}

export interface RewardWheelOfferCandidateQuery {
  readonly kind: 'rewardWheelOffer';
  readonly offer: RewardWheelOfferAddress;
  readonly value: ResolvedRewardOffer;
}

export interface ShopOfferCandidateQuery {
  readonly kind: 'shopOffer';
  readonly offer: ShopOfferAddress;
  readonly value: ResolvedRewardOffer;
}

export interface ShopOfferOptionCandidateQuery {
  readonly kind: 'shopOfferOption';
  readonly offer: ShopOfferAddress;
  readonly value: ShopOptionSelection;
}

export interface InfernalContractPedestalCandidateQuery {
  readonly kind: 'infernalContractPedestal';
  readonly pedestal: InfernalContractPedestalAddress;
  readonly value: ResolvedRewardOffer;
}

export interface InfernalContractPedestalOptionCandidateQuery {
  readonly kind: 'infernalContractPedestalOption';
  readonly pedestal: InfernalContractPedestalAddress;
  readonly value: ShopOptionSelection;
}

/** One offer for a phantom exit's draw, at its room's first doors unlock. */
export interface PhantomExitRewardCandidateQuery {
  readonly kind: 'phantomExitReward';
  readonly exit: PhantomExitAddress;
  readonly value: ResolvedRewardOffer;
}

/** One new reward for a door, cage, wheel or Hub board reroll, at its press. */
export interface RerollRewardCandidateQuery {
  readonly kind: 'rerollReward';
  readonly reroll:
    | import('../../authored-project/addresses').RoomActionAddress
    | import('../../authored-project/addresses').HubRerollAddress;
  readonly value: ResolvedRewardOffer;
}

export interface AcquisitionEntryOfferCandidateQuery {
  readonly kind: 'acquisitionEntryOffer';
  readonly entry: AcquisitionEntryAddress;
  readonly value: ResolvedRewardOffer;
}

export type RewardProducerCandidateQuery =
  | StartingRewardCandidateQuery
  | IncomingRewardCandidateQuery
  | LocalRewardCandidateQuery
  | RewardWheelOfferCandidateQuery
  | ShopOfferCandidateQuery
  | ShopOfferOptionCandidateQuery
  | InfernalContractPedestalCandidateQuery
  | InfernalContractPedestalOptionCandidateQuery
  | PhantomExitRewardCandidateQuery
  | RerollRewardCandidateQuery
  | AcquisitionEntryOfferCandidateQuery;

export interface EvaluatedIncomingRewardCandidate {
  readonly kind: 'incomingReward';
  readonly result: RewardProducerCandidateResult;
}

export interface EvaluatedStartingRewardCandidate {
  readonly kind: 'startingReward';
  readonly result: RewardProducerCandidateResult;
}

/** A route-assembly-captured offer frontier; queries never recreate its seed. */
export interface StartingRewardCandidateCapability {
  readonly evaluateOffer: (offer: ResolvedRewardOffer) => RewardProducerCandidateResult;
  /**
   * Whether Forfeit would take the reward as it spawns, unpreviewed by the
   * game: it is the run's first spawn, so the route-start state decides it.
   */
  readonly forfeit: ForfeitOnionCapability;
}

export function createStartingRewardCandidateCapability(
  catalog: Catalog,
  routeKey: string,
  reward: StartingRewardAddress,
  loadout: RouteLoadout,
  routePosition: ResolvedRoutePosition,
): StartingRewardCandidateCapability {
  const binding = catalog.runStartReward.incomingReward;
  const branch = initializeRewardBranch(
    undefined,
    createArcanaFearState(catalog, loadout),
    catalog,
    loadout.startingKeepsakeKey,
    loadout.keepsakeEquipResults,
    routeKey,
    loadout,
    { routePosition, historyView: createRouteStartHistoryView() },
  );
  const forfeitOwner = Object.freeze({
    origin: reward,
    forfeitEligible: binding.producerLifecycleKey === 'RoomReward',
  });
  return Object.freeze({
    forfeit: Object.freeze({
      takes: (rewardType: string) =>
        forfeitWouldTake(catalog, branch.state, forfeitOwner, rewardType, 0),
    }),
    evaluateOffer: (offer: ResolvedRewardOffer) => {
      const findings = new Map();
      const context: OfferProcessingContext = {
        catalog,
        reward: Object.freeze({
          origin: reward,
          offer,
          producerLifecycleKey: binding.producerLifecycleKey,
          ...(binding.storeKeys[0] === undefined ? {} : { resolvedStoreKey: binding.storeKeys[0] }),
        }),
        binding,
        historySequence: 0,
        peers: Object.freeze([]),
        facts: (state) => createRouteStartRewardFacts(catalog, reward, state),
      };
      const evaluated = processRewardOffer(branch, context, findings);
      return createRewardProducerCandidateResult(
        findings,
        evaluated,
        evaluated === undefined ? explainRewardOfferExclusions(branch, context) : undefined,
        countedStoreStanding(branch, context),
      );
    },
  });
}

export interface EvaluatedLocalRewardCandidate {
  readonly kind: 'localReward';
  readonly result: RewardProducerCandidateResult;
}

export interface EvaluatedRewardWheelOfferCandidate {
  readonly kind: 'rewardWheelOffer';
  readonly result: RewardProducerCandidateResult;
}

export interface EvaluatedShopOfferCandidate {
  readonly kind: 'shopOffer';
  readonly result: RewardProducerCandidateResult;
}
export interface EvaluatedInfernalContractPedestalCandidate {
  readonly kind: 'infernalContractPedestal';
  readonly result: RewardProducerCandidateResult;
}
export interface EvaluatedPhantomExitRewardCandidate {
  readonly kind: 'phantomExitReward';
  readonly result: RewardProducerCandidateResult;
}
export interface EvaluatedRerollRewardCandidate {
  readonly kind: 'rerollReward';
  readonly result: RewardProducerCandidateResult;
}

export interface EvaluatedAcquisitionEntryOfferCandidate {
  readonly kind: 'acquisitionEntryOffer';
  readonly result: RewardProducerCandidateResult;
}

export type RewardProducerCandidateEvaluation =
  | CandidateContextUnavailable
  | EvaluatedStartingRewardCandidate
  | EvaluatedIncomingRewardCandidate
  | EvaluatedLocalRewardCandidate
  | EvaluatedRewardWheelOfferCandidate
  | EvaluatedShopOfferCandidate
  | EvaluatedInfernalContractPedestalCandidate
  | EvaluatedPhantomExitRewardCandidate
  | EvaluatedRerollRewardCandidate
  | EvaluatedAcquisitionEntryOfferCandidate;

interface RewardProducerSource {
  readonly evaluation: CandidateBiomeEvaluation;
  readonly artifacts: RewardProducerCandidateArtifacts | undefined;
}

function selectedRewardProducerSource(
  evaluation: ProjectEvaluation,
  selectedArtifacts: RewardProducerCandidateArtifacts | undefined,
  owner: RewardProducerOwnerAddress,
): RewardProducerSource | undefined {
  const biome = candidateBiome(evaluation, owner.routeKey, owner.biomeKey);
  return biome === undefined
    ? undefined
    : Object.freeze({ evaluation: biome, artifacts: selectedArtifacts });
}

function ownerFor(query: RewardProducerCandidateQuery): RewardProducerOwnerAddress {
  if (query.kind === 'startingReward') {
    throw new Error('route-start reward has no room-owned producer address');
  }
  return query.kind === 'incomingReward' || query.kind === 'localReward'
    ? query.reward
    : query.kind === 'acquisitionEntryOffer'
      ? query.entry
      : query.kind === 'infernalContractPedestal' || query.kind === 'infernalContractPedestalOption'
        ? query.pedestal
        : query.kind === 'phantomExitReward'
          ? query.exit
          : query.kind === 'rerollReward'
            ? query.reroll
            : query.offer;
}

/** Where a producer's candidate context is captured: a room's own rewards at generation, the rest after its lifecycle. */
export function producerCheckpoint(owner: { readonly kind: string }) {
  return owner.kind === 'incomingReward' || owner.kind === 'localReward'
    ? ('afterTargetGeneration' as const)
    : ('afterRoomLifecycle' as const);
}

const checkpointFor = (query: RewardProducerCandidateQuery) => producerCheckpoint(query);

/** The captured frontier of one room-owned producer, or why its candidate context is unavailable. */
export function reachedRewardProducer(
  evaluation: ProjectEvaluation,
  selectedArtifacts: RewardProducerCandidateArtifacts | undefined,
  owner: RewardProducerOwnerAddress,
  checkpoint: 'afterTargetGeneration' | 'afterRoomLifecycle',
):
  | { readonly kind: 'reached'; readonly capability: RewardProducerCandidateCapability }
  | CandidateContextUnavailable {
  const selected = selectedRewardProducerSource(evaluation, selectedArtifacts, owner);
  if (selected === undefined) {
    return unavailableForBiome(evaluation, owner.routeKey, owner.biomeKey, owner, checkpoint);
  }
  const capability = selected.artifacts?.at(owner);
  if (capability === undefined) {
    return selected.evaluation.coverage.kind === 'prefix'
      ? coverageUnavailable(evaluation, owner, checkpoint)
      : producerUnavailable(owner);
  }
  return Object.freeze({ kind: 'reached', capability });
}

export function evaluateRewardProducerCandidate(
  catalog: Catalog,
  project: ProjectDocument,
  evaluation: ProjectEvaluation,
  selectedArtifacts: RewardProducerCandidateArtifacts | undefined,
  startingRewardCapability: StartingRewardCandidateCapability | undefined,
  query: RewardProducerCandidateQuery,
): RewardProducerCandidateEvaluation {
  if (query.kind === 'startingReward') {
    if (project.route.routeKey !== query.reward.routeKey) {
      throw new Error(`unknown route ${query.reward.routeKey} for starting reward candidate`);
    }
    if (startingRewardCapability === undefined) return producerUnavailable(query.reward);
    return Object.freeze({
      kind: 'startingReward',
      result: startingRewardCapability.evaluateOffer(query.value),
    });
  }
  if (query.kind === 'rewardWheelOffer') {
    wheelState(catalog, project, query.offer);
  }
  const owner = ownerFor(query);
  const reached = reachedRewardProducer(evaluation, selectedArtifacts, owner, checkpointFor(query));
  if (reached.kind === 'unavailable') return reached;
  const { capability } = reached;
  if (query.kind === 'shopOfferOption') {
    const evaluate = capability.evaluateShopOption;
    if (evaluate === undefined) return producerUnavailable(owner);
    return Object.freeze({ kind: 'shopOffer', result: evaluate(query.offer, query.value) });
  }
  if (query.kind === 'infernalContractPedestalOption') {
    const evaluate = capability.evaluateShopOption;
    if (evaluate === undefined) return producerUnavailable(owner);
    return Object.freeze({
      kind: 'infernalContractPedestal',
      result: evaluate(query.pedestal, query.value),
    });
  }
  const result = capability.evaluateOffer(owner, query.value);
  switch (query.kind) {
    case 'incomingReward':
      return Object.freeze({ kind: 'incomingReward', result });
    case 'localReward':
      return Object.freeze({ kind: 'localReward', result });
    case 'rewardWheelOffer':
      return Object.freeze({ kind: 'rewardWheelOffer', result });
    case 'shopOffer':
      return Object.freeze({ kind: 'shopOffer', result });
    case 'infernalContractPedestal':
      return Object.freeze({ kind: 'infernalContractPedestal', result });
    case 'phantomExitReward':
      return Object.freeze({ kind: 'phantomExitReward', result });
    case 'rerollReward':
      return Object.freeze({ kind: 'rerollReward', result });
    case 'acquisitionEntryOffer':
      return Object.freeze({ kind: 'acquisitionEntryOffer', result });
  }
}
