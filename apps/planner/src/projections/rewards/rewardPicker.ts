import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';

import {
  candidateSupport,
  type CandidateOptionProjection,
} from '../candidates/candidateProjection';
import type {
  ContextualPickerModel,
  ContextualPickerProjectionService,
} from '../contextual/contextualPicker';
import {
  explainCandidateEvaluation,
  rewardExclusionExplanation,
  rewardOfferStoreCount,
  type CandidateExplanation,
} from '../contextual/contextualOptions';
import {
  missesDevotionSources,
  type ProjectedRewardDomain,
  type ProjectedRewardDomainOption,
} from './rewardDomainProjection';
import { rewardDeclaration, summarizeRewardOffer } from './rewardOfferSummary';

export type RewardPickerStep = 'type' | 'source' | 'firstGod' | 'secondGod';

export interface RewardPickerProjectionService {
  readonly choiceLabel: (step: RewardPickerStep, offer?: ResolvedRewardOffer) => string;
  readonly resolvesAtAcquisition: (offer: ResolvedRewardOffer) => boolean;
  readonly project: (
    domain: ProjectedRewardDomain,
    step: RewardPickerStep,
    selected?: ResolvedRewardOffer,
  ) => ContextualPickerModel<ResolvedRewardOffer>;
  readonly summary: (offer: ResolvedRewardOffer) => string;
}

type AssessmentMode = 'aggregate' | 'exact';

interface CachedCandidates {
  readonly options: readonly CandidateOptionProjection<ResolvedRewardOffer>[];
  readonly sourceByOfferKey: ReadonlyMap<string, ProjectedRewardDomainOption>;
}

function offerKey(offer: ResolvedRewardOffer): string {
  return JSON.stringify(offer);
}

function hasEventualSource(catalog: Catalog, offer: ResolvedRewardOffer): boolean {
  return rewardDeclaration(catalog, offer.rewardType).sourceResolution?.kind === 'acquisitionRole';
}

function optionLabel(catalog: Catalog, step: RewardPickerStep, key: string): string {
  const declaration = catalog.rewards.rewardTypes.byKey[key];
  if (declaration === undefined) {
    throw new Error(`${step === 'type' ? 'Reward type' : 'Reward source'} ${key} is missing`);
  }
  return declaration.label;
}

function aggregateEvaluation(
  candidates: readonly ProjectedRewardDomain['offers'][number][],
): ProjectedRewardDomain['offers'][number] {
  const supported = candidates.filter((candidate) => {
    const support = candidateSupport(candidate);
    return support === 'possible' || support === 'forced';
  });
  const representative =
    supported[0] ??
    candidates.find((candidate) => !missesDevotionSources(candidate.evaluation)) ??
    candidates[0];
  if (representative === undefined) {
    throw new Error('Reward payload option has no complete offer');
  }
  return representative;
}

function payloadOptions(
  domain: ProjectedRewardDomain,
  selected: ResolvedRewardOffer | undefined,
  step: Exclude<RewardPickerStep, 'type'>,
): {
  readonly mode: AssessmentMode;
  readonly options: readonly ProjectedRewardDomainOption[];
} {
  const rewardType =
    selected?.rewardType ?? (domain.types.length === 1 ? domain.types[0]?.key : undefined);
  const candidates =
    rewardType === undefined
      ? Object.freeze([])
      : domain.offers.filter((candidate) => candidate.value.rewardType === rewardType);
  if (step === 'source') {
    return {
      mode: 'exact',
      options: Object.freeze(
        candidates.flatMap((candidate): readonly ProjectedRewardDomainOption[] =>
          candidate.value.payload?.kind !== 'BoonSource'
            ? []
            : [
                Object.freeze({
                  evaluation: candidate.evaluation,
                  key: candidate.value.payload.source,
                  offer: candidate.value,
                  offerEvaluation: candidate.evaluation,
                  supportingOffer: candidate.value,
                  witnesses: Object.freeze([candidate.value]),
                }),
              ],
        ),
      ),
    };
  }
  const selectedPair = selected?.payload?.kind === 'DevotionPair' ? selected.payload : undefined;
  // A pair is unordered and assessed as a set; each candidate is offered
  // under either god, reoriented so the pair keeps the order picked.
  const oriented = candidates.flatMap((candidate) => {
    const payload = candidate.value.payload;
    if (payload?.kind !== 'DevotionPair') return [];
    const [left, right] = payload.gods;
    const as = (first: string, second: string) => ({
      first,
      second,
      candidate: Object.freeze({
        evaluation: candidate.evaluation,
        value: Object.freeze({
          ...candidate.value,
          payload: Object.freeze({ kind: 'DevotionPair' as const, gods: [first, second] as const }),
        }),
      }),
    });
    return [as(left, right), as(right, left)];
  });
  if (step === 'secondGod') {
    if (selectedPair === undefined) return { mode: 'exact', options: Object.freeze([]) };
    const seen = new Set<string>();
    return {
      mode: 'exact',
      options: Object.freeze(
        oriented.flatMap(({ first, second, candidate }): readonly ProjectedRewardDomainOption[] => {
          if (first !== selectedPair.gods[0] || seen.has(second)) return [];
          seen.add(second);
          return [
            Object.freeze({
              evaluation: candidate.evaluation,
              key: second,
              offer: candidate.value,
              offerEvaluation: candidate.evaluation,
              supportingOffer: candidate.value,
              witnesses: Object.freeze([candidate.value]),
            }),
          ];
        }),
      ),
    };
  }
  const grouped = new Map<string, ProjectedRewardDomain['offers'][number][]>();
  for (const { first, second, candidate } of oriented) {
    const group = grouped.get(first) ?? [];
    if (
      group.some(
        (entry) =>
          entry.value.payload?.kind === 'DevotionPair' && entry.value.payload.gods[1] === second,
      )
    )
      continue;
    group.push(candidate);
    grouped.set(first, group);
  }
  return {
    mode: 'aggregate',
    options: Object.freeze(
      [...grouped].map(([key, groupedCandidates]) => {
        const representative = aggregateEvaluation(groupedCandidates);
        const preferred =
          groupedCandidates.find(
            (candidate) =>
              candidate.value.payload?.kind === 'DevotionPair' &&
              selectedPair !== undefined &&
              candidate.value.payload.gods[1] === selectedPair.gods[1],
          ) ?? representative;
        return Object.freeze({
          evaluation: representative.evaluation,
          key,
          offer: preferred.value,
          offerEvaluation: preferred.evaluation,
          supportingOffer: representative.value,
          witnesses: Object.freeze(groupedCandidates.map((candidate) => candidate.value)),
        });
      }),
    ),
  };
}

function stepOptions(
  domain: ProjectedRewardDomain,
  step: RewardPickerStep,
  selected?: ResolvedRewardOffer,
): {
  readonly mode: AssessmentMode;
  readonly options: readonly ProjectedRewardDomainOption[];
} {
  switch (step) {
    case 'type':
      return { mode: 'aggregate', options: domain.types };
    case 'source':
      return payloadOptions(domain, selected, step);
    case 'firstGod':
      return payloadOptions(domain, selected, step);
    case 'secondGod':
      return payloadOptions(domain, selected, step);
  }
}

function selectedKey(step: RewardPickerStep, offer?: ResolvedRewardOffer): string | undefined {
  if (offer === undefined) return undefined;
  if (step === 'type') {
    return offer.rewardType;
  }
  if (step === 'source' && offer.payload?.kind === 'BoonSource') {
    return offer.payload.source;
  }
  if (step === 'firstGod' && offer.payload?.kind === 'DevotionPair') {
    return offer.payload.gods[0];
  }
  if (step === 'secondGod' && offer.payload?.kind === 'DevotionPair') {
    return offer.payload.gods[1];
  }
  return undefined;
}

function projectedOffer(
  option: ProjectedRewardDomainOption,
  mode: AssessmentMode,
  step: RewardPickerStep,
  selected?: ResolvedRewardOffer,
): ResolvedRewardOffer {
  if (mode === 'exact') {
    return option.offer;
  }
  if (step === 'type' && selected !== undefined && option.key === selected.rewardType) {
    return selected;
  }
  if (
    step === 'firstGod' &&
    selected?.payload?.kind === 'DevotionPair' &&
    option.key !== selected.payload.gods[1]
  ) {
    return Object.freeze({
      rewardType: selected.rewardType,
      payload: Object.freeze({
        kind: 'DevotionPair' as const,
        gods: [option.key, selected.payload.gods[1]] as const,
      }),
    });
  }
  return option.supportingOffer;
}

/**
 * A Trial row or a first-god row stands for many god pairs, so the missing gods
 * of its one representative pair are not the reason; word the pair rule instead.
 */
function aggregateDevotionReasons(
  catalog: Catalog,
  step: RewardPickerStep,
  mode: AssessmentMode,
  source: ProjectedRewardDomainOption,
): readonly CandidateExplanation[] | undefined {
  if (mode !== 'aggregate' || (step !== 'type' && step !== 'firstGod')) return undefined;
  const reasons = explainCandidateEvaluation(catalog, source.evaluation);
  if (!reasons.some((reason) => reason.exclusion?.kind === 'devotionSourceNotAcquired'))
    return undefined;
  return reasons.map((reason) => {
    const exclusion = reason.exclusion;
    if (exclusion?.kind !== 'devotionSourceNotAcquired') return reason;
    const rule =
      step === 'type'
        ? `Requires boons from ${exclusion.required} different gods this run, not counting Ares.`
        : exclusion.acquiredSources.includes(source.key)
          ? 'Requires a boon from a second god this run.'
          : `Requires a boon from ${optionLabel(catalog, step, source.key)} earlier this run.`;
    return rewardExclusionExplanation(exclusion, rule);
  });
}

export function createRewardPickerProjection(
  catalog: Catalog,
  contextualPicker: ContextualPickerProjectionService,
): RewardPickerProjectionService {
  const candidateCache = new WeakMap<
    readonly ProjectedRewardDomainOption[],
    Map<string, CachedCandidates>
  >();
  const candidates = (
    options: readonly ProjectedRewardDomainOption[],
    mode: AssessmentMode,
    step: RewardPickerStep,
    selected?: ResolvedRewardOffer,
  ): CachedCandidates => {
    let bySelection = candidateCache.get(options);
    if (bySelection === undefined) {
      bySelection = new Map();
      candidateCache.set(options, bySelection);
    }
    const cacheKey =
      mode === 'exact'
        ? `${mode}:${step}`
        : `${mode}:${step}:${selected === undefined ? '__unresolved__' : offerKey(selected)}`;
    const existing = bySelection.get(cacheKey);
    if (existing !== undefined) {
      return existing;
    }
    const sourceByOfferKey = new Map<string, ProjectedRewardDomainOption>();
    const projected = options.map((option) => {
      const value = projectedOffer(option, mode, step, selected);
      sourceByOfferKey.set(offerKey(value), option);
      return Object.freeze({
        value,
        evaluation: mode === 'aggregate' ? option.evaluation : option.offerEvaluation,
      });
    });
    const cached = Object.freeze({
      options: Object.freeze(projected),
      sourceByOfferKey,
    });
    bySelection.set(cacheKey, cached);
    return cached;
  };

  const service: RewardPickerProjectionService = {
    choiceLabel(step: RewardPickerStep, offer?: ResolvedRewardOffer) {
      switch (step) {
        case 'type':
          return 'Reward type';
        case 'source':
          return offer !== undefined && hasEventualSource(catalog, offer) ? 'Eventual God' : 'God';
        case 'firstGod':
          return 'First God';
        case 'secondGod':
          return 'Second God';
      }
    },
    resolvesAtAcquisition: (offer) => hasEventualSource(catalog, offer),
    project(domain: ProjectedRewardDomain, step: RewardPickerStep, selected?: ResolvedRewardOffer) {
      const resolved = stepOptions(domain, step, selected);
      const selectedValue = selectedKey(step, selected);
      const projected = candidates(resolved.options, resolved.mode, step, selected);
      return contextualPicker.project(
        projected.options,
        (option) => {
          const source = projected.sourceByOfferKey.get(offerKey(option.value));
          if (source === undefined) {
            throw new Error(`Reward ${step} projection lost its domain option`);
          }
          const explanations = aggregateDevotionReasons(catalog, step, resolved.mode, source);
          const count = step === 'type' ? rewardOfferStoreCount(source.evaluation) : undefined;
          return {
            label: optionLabel(catalog, step, source.key),
            selected: source.key === selectedValue,
            ...(explanations === undefined ? {} : { explanations }),
            ...(count === undefined ? {} : { count }),
            ...(step === 'type' && source.onion === true ? { onion: true as const } : {}),
          };
        },
        offerKey,
      );
    },
    summary: (offer) => summarizeRewardOffer(catalog, offer),
  };
  return Object.freeze(service);
}
