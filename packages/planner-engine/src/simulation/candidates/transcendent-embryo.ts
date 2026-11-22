import type { TranscendentEmbryoOutcomeAddress } from '../../authored-project/addresses';
import type { AuthoredKeepsakeEquipResults } from '../../authored-project/model';
import {
  chaosOperandAuthoringValues,
  chaosOperandsAtRarity,
  type AuthoredTranscendentEmbryoOutcome,
} from '../../authored-project/traits/state';
import type { Catalog, ChaosNumericOperand, InRunTraitRarity } from '../../catalog-schema';
import type { ProjectDocument } from '../../authored-project/model';
import { type TranscendentEmbryoCandidateArtifacts } from '../keepsakes/candidate-artifacts';
import type { ProjectEvaluation } from '../evaluation/evaluation-products';
import { unavailableForBiome, type CandidateContextUnavailable } from './availability';

/** One in-run Chaos blessing an Embryo grant may give, with its values at the grant's rarity. */
export interface TranscendentEmbryoBlessingOption {
  readonly blessingKey: string;
  readonly possible: boolean;
  /** The blessing's value domains at the grant's rarity. */
  readonly operands: readonly ChaosNumericOperand[];
  /** The declaration's default values at that rarity. */
  readonly defaultValues: Readonly<Record<string, number>>;
}

/**
 * The blessing choice of one Embryo grant, the same for its equip result and each matured
 * transformation: every in-run blessing at the Embryo's rarity, which are possible there, and
 * the judged blessing.
 */
export interface TranscendentEmbryoBlessingDomain {
  readonly rarity: InRunTraitRarity;
  /** Every in-run Chaos blessing, in catalog order. */
  readonly options: readonly TranscendentEmbryoBlessingOption[];
  /** The possible options' keys, in option order. */
  readonly eligibleBlessingKeys: readonly string[];
  /** The judged blessing, absent when none is set. */
  readonly selected?: AuthoredTranscendentEmbryoOutcome;
  readonly selectedPossible: boolean;
}

export function transcendentEmbryoBlessingDomain(
  catalog: Catalog,
  rarity: InRunTraitRarity,
  eligibleBlessingKeys: readonly string[],
  selected: AuthoredTranscendentEmbryoOutcome | null | undefined,
  selectedPossible: boolean,
): TranscendentEmbryoBlessingDomain {
  const eligible = new Set(eligibleBlessingKeys);
  const options = catalog.chaos.blessings.values
    .filter((blessing) => blessing.fixedRarity === undefined)
    .map((blessing) =>
      Object.freeze({
        blessingKey: blessing.key,
        possible: eligible.has(blessing.key),
        operands: Object.freeze(chaosOperandsAtRarity(blessing.operands, rarity)),
        defaultValues: chaosOperandAuthoringValues(blessing.operands, rarity),
      }),
    );
  return Object.freeze({
    rarity,
    options: Object.freeze(options),
    eligibleBlessingKeys: Object.freeze(
      options.filter((option) => option.possible).map((option) => option.blessingKey),
    ),
    ...(selected === null || selected === undefined ? {} : { selected }),
    selectedPossible,
  });
}

export interface TranscendentEmbryoOutcomeCandidateQuery {
  readonly kind: 'transcendentEmbryoOutcome';
  readonly outcome: TranscendentEmbryoOutcomeAddress;
  readonly value: AuthoredKeepsakeEquipResults['transcendentEmbryo'] | null | undefined;
}

export interface EvaluatedTranscendentEmbryoOutcomeCandidate {
  readonly kind: 'transcendentEmbryoOutcome';
  readonly result: TranscendentEmbryoBlessingDomain & {
    /** No blessing is possible, so the transformation grants nothing. */
    readonly emptyNoOp: boolean;
  };
}

export function evaluateTranscendentEmbryoOutcomeCandidate(
  catalog: Catalog,
  _project: ProjectDocument,
  evaluation: ProjectEvaluation,
  artifacts: TranscendentEmbryoCandidateArtifacts | undefined,
  query: TranscendentEmbryoOutcomeCandidateQuery,
): CandidateContextUnavailable | EvaluatedTranscendentEmbryoOutcomeCandidate {
  const capability = artifacts?.at(query.outcome);
  if (capability === undefined)
    return unavailableForBiome(
      evaluation,
      query.outcome.routeKey,
      query.outcome.biomeKey,
      query.outcome,
      'afterRoomLifecycle',
    );
  const { threshold } = capability;
  const domain = transcendentEmbryoBlessingDomain(
    catalog,
    threshold.source.rarity,
    threshold.eligibleBlessingKeys,
    query.value,
    capability.evaluate(query.value).legal,
  );
  return Object.freeze({
    kind: 'transcendentEmbryoOutcome',
    result: Object.freeze({ ...domain, emptyNoOp: domain.eligibleBlessingKeys.length === 0 }),
  });
}
