import type { Catalog } from '../../catalog-schema';
import type { RewardWheelOfferAddress } from '../../authored-project/addresses';
import type { ProjectDocument } from '../../authored-project/model';
import { locallyValidRewardOffers, type ResolvedRewardOffer } from '../../reward-kernel';
import type { ProjectEvaluation } from '../evaluation/evaluation-products';
import { resolveCountedRewardTypeDomain } from '../rewards/authoring-domain';
import type {
  RewardProducerCandidateArtifacts,
  RewardProducerCandidateResult,
} from '../rewards/producer-frontiers';
import type { CandidateContextUnavailable } from './availability';
import { CandidateEvaluationContractError } from './contract';
import { reachedRewardProducer } from './reward-producer';
import { wheelState } from './ship-owner';

/** Every value one Ship wheel offer may hold where its wheel is drawn, set or not. */
export interface RewardWheelOfferDomainQuery {
  readonly kind: 'rewardWheelOfferDomain';
  readonly offer: RewardWheelOfferAddress;
  /** Narrows the domain to one of its reward types; a type outside it lists nothing. */
  readonly rewardType?: string;
}

export interface RewardWheelOfferDomainCandidate {
  readonly value: ResolvedRewardOffer;
  /** The same verdict a single `rewardWheelOffer` query gives this value. */
  readonly result: RewardProducerCandidateResult;
}

export interface EvaluatedRewardWheelOfferDomain {
  readonly kind: 'rewardWheelOfferDomain';
  readonly result: {
    /** The store the wheel draws from. */
    readonly storeKey: string;
    /** Each reward type the store can offer here in declaration order, each type's values in catalog order. */
    readonly candidates: readonly RewardWheelOfferDomainCandidate[];
  };
}

export type RewardWheelOfferDomainEvaluation =
  CandidateContextUnavailable | EvaluatedRewardWheelOfferDomain;

/**
 * Judges every value of the wheel's counted reward-type domain at the offer's
 * captured frontier, so the wheel's store, offer count and side (its peers in
 * draw order) all come from the authored wheel.
 */
export function evaluateRewardWheelOfferDomain(
  catalog: Catalog,
  project: ProjectDocument,
  evaluation: ProjectEvaluation,
  artifacts: RewardProducerCandidateArtifacts | undefined,
  query: RewardWheelOfferDomainQuery,
): RewardWheelOfferDomainEvaluation {
  const { descriptor } = wheelState(catalog, project, query.offer);
  const reached = reachedRewardProducer(evaluation, artifacts, query.offer, 'afterRoomLifecycle');
  if (reached.kind === 'unavailable') return reached;
  const { capability } = reached;
  const storeKey = capability.resolvedStoreKey;
  if (storeKey === undefined) {
    throw new CandidateEvaluationContractError('a reached wheel offer has no resolved store');
  }
  const candidates = resolveCountedRewardTypeDomain(
    catalog,
    project,
    query.offer,
    descriptor.reward,
    capability,
  )
    .filter((rewardType) => query.rewardType === undefined || rewardType === query.rewardType)
    .flatMap((rewardType) =>
      locallyValidRewardOffers(catalog.rewards, rewardType).map((value) =>
        Object.freeze({ value, result: capability.evaluateOffer(query.offer, value) }),
      ),
    );
  return Object.freeze({
    kind: 'rewardWheelOfferDomain',
    result: Object.freeze({ storeKey, candidates: Object.freeze(candidates) }),
  });
}
