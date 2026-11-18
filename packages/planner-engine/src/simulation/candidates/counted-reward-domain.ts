import type { Catalog } from '../../catalog-schema';
import {
  createBiomeAddress,
  type HubRerollAddress,
  type RoomActionAddress,
} from '../../authored-project/addresses';
import type { ProjectDocument } from '../../authored-project/model';
import { hubRerollOwner, roomRerollOwner } from '../../authored-project/rerolls';
import { roomActionKey } from '../../authored-project/room-actions/key';
import { locallyValidRewardOffers, offerGod, type ResolvedRewardOffer } from '../../reward-kernel';
import type { ProjectEvaluation } from '../evaluation/evaluation-products';
import {
  countedRewardOwnerBinding,
  resolveCountedRewardTypeDomain,
  type CountedRewardOwnerAddress,
} from '../rewards/authoring-domain';
import type {
  RewardProducerCandidateArtifacts,
  RewardProducerCandidateResult,
} from '../rewards/producer-frontiers';
import type { CandidateContextUnavailable } from './availability';
import { CandidateEvaluationContractError } from './contract';
import { producerCheckpoint, reachedRewardProducer } from './reward-producer';

/** A door, cage, wheel or Hub board press, whose result redraws its target from the target's store. */
export type CountedRewardPressAddress = RoomActionAddress | HubRerollAddress;

/**
 * Every value one counted reward producer (a room's incoming reward, a local
 * reward or a Ship wheel offer) may hold at its frontier, set or not, or that
 * one press may draw for its target at the press. The narrowings apply before
 * anything is judged.
 */
export interface CountedRewardDomainQuery {
  readonly kind: 'countedRewardDomain';
  readonly owner: CountedRewardOwnerAddress | CountedRewardPressAddress;
  /** Judges only these reward types of the domain; an empty list judges nothing. */
  readonly rewardTypes?: readonly string[];
  /** Judges only values whose payload names this god. */
  readonly source?: string;
  /** Stops after the first legal value. */
  readonly firstLegal?: boolean;
}

export interface CountedRewardDomainCandidate {
  readonly value: ResolvedRewardOffer;
  /** Supported with no finding: the producer can hold this value. */
  readonly legal: boolean;
  /** The verdict the owner's own single-offer candidate query gives this value. */
  readonly result: RewardProducerCandidateResult;
}

export interface EvaluatedCountedRewardDomain {
  readonly kind: 'countedRewardDomain';
  readonly result: {
    /** The store the producer draws from. */
    readonly storeKey: string;
    /** The whole domain's reward types in declaration order, whatever was narrowed. */
    readonly rewardTypes: readonly string[];
    /** The judged values: types in declaration order, each type's values in catalog order. */
    readonly candidates: readonly CountedRewardDomainCandidate[];
  };
}

export type CountedRewardDomainEvaluation =
  CandidateContextUnavailable | EvaluatedCountedRewardDomain;

/** The owner a press redraws, read from the authored press; undefined while its target is unresolved. */
function pressedOwner(
  project: ProjectDocument,
  press: CountedRewardPressAddress,
): CountedRewardOwnerAddress | undefined {
  const biome = createBiomeAddress(press.routeKey, press.biomeKey);
  const topology = project.route.biomes.find(
    (entry) => entry.biomeKey === press.biomeKey,
  )?.topology;
  if (topology === undefined || topology === null) return undefined;
  if (press.kind === 'hubReroll') {
    const hub = topology.decisions.find(
      (decision) => decision.kind === 'hub' && decision.hubKey === press.hubKey,
    );
    const action =
      hub?.kind === 'hub'
        ? hub.actions.find((entry) => entry.kind === 'reroll' && entry.rerollId === press.rerollId)
        : undefined;
    return hub?.kind === 'hub' && action?.kind === 'reroll'
      ? hubRerollOwner(biome, hub, action)
      : undefined;
  }
  const occurrence = topology.occurrences.find(
    (entry) => entry.occurrenceId === press.occurrenceId,
  );
  const action = occurrence?.roomActions.order.find(
    (entry) => roomActionKey(entry) === press.actionKey,
  );
  return action?.kind === 'reroll'
    ? roomRerollOwner(biome, topology, press.occurrenceId, action)
    : undefined;
}

/**
 * Judges the owner's counted reward-type domain at its captured frontier, so
 * its store and peers (a wheel's offer count and side, a batch's siblings)
 * come from the authored plan. A press's domain is its target's, drawn as a
 * reroll at the press, and each value is judged as the press's result. An
 * address with no such producer, or a press of no resolved target, throws.
 */
export function evaluateCountedRewardDomain(
  catalog: Catalog,
  project: ProjectDocument,
  evaluation: ProjectEvaluation,
  artifacts: RewardProducerCandidateArtifacts | undefined,
  query: CountedRewardDomainQuery,
): CountedRewardDomainEvaluation {
  const { owner } = query;
  const pressed =
    owner.kind === 'roomAction' || owner.kind === 'hubReroll'
      ? pressedOwner(project, owner)
      : owner;
  if (pressed === undefined) {
    throw new CandidateEvaluationContractError('a counted reward press has no resolved target');
  }
  const binding = countedRewardOwnerBinding(catalog, project, pressed);
  const reached = reachedRewardProducer(evaluation, artifacts, owner, producerCheckpoint(owner));
  if (reached.kind === 'unavailable') return reached;
  const { capability } = reached;
  const storeKey = capability.resolvedStoreKey;
  if (storeKey === undefined) {
    throw new CandidateEvaluationContractError('a reached counted reward has no resolved store');
  }
  const rewardTypes = resolveCountedRewardTypeDomain(
    catalog,
    project,
    pressed,
    binding,
    capability,
    pressed === owner ? 'offer' : 'reroll',
  );
  const candidates: CountedRewardDomainCandidate[] = [];
  judge: for (const rewardType of rewardTypes) {
    if (query.rewardTypes !== undefined && !query.rewardTypes.includes(rewardType)) continue;
    for (const value of locallyValidRewardOffers(catalog.rewards, rewardType)) {
      if (query.source !== undefined && offerGod(value) !== query.source) continue;
      const result = capability.evaluateOffer(owner, value);
      const legal = result.supported && result.findings.length === 0;
      candidates.push(Object.freeze({ value, legal, result }));
      if (legal && query.firstLegal === true) break judge;
    }
  }
  return Object.freeze({
    kind: 'countedRewardDomain',
    result: Object.freeze({ storeKey, rewardTypes, candidates: Object.freeze(candidates) }),
  });
}
