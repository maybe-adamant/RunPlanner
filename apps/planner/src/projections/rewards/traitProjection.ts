import {
  semanticAddressKey,
  type AuthoredTraitOffer,
  type TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import { persephoneLevelRolls } from '@run-planner/engine/simulation';
import type {
  CandidateContextUnavailable,
  ProjectEvaluation,
  SelectedTraitOfferAssessment,
  TraitReplacementTransition,
  PersephoneLevelRoll,
} from '@run-planner/engine/simulation';
import { findingScreenTab, type ScreenTab } from './screenRerollTabs';

import type {
  CandidateOptionProjection,
  CandidateProjectionEvaluation,
} from '../candidates/candidateProjection';
import { candidateSupport } from '../candidates/candidateProjection';
import {
  findingLocation,
  formatFindingExplanation,
  presentTraitCandidateFinding,
  presentTraitOfferGenerationFinding,
  type TraitOfferGenerationFacts,
} from '../evaluationProjection';
import { locationName, locationRoom, type PlaceName, type PlaceRoom } from '../placeName';
import type {
  WorkspaceInspectorDestination,
  WorkspaceInteractionCatalog,
  WorkspaceRoute,
} from '../structured-workspace';

export interface TraitOfferOptionFeedback {
  readonly legal: boolean;
  readonly reasons: readonly string[];
  readonly traitKey: string;
  /** Engine-published row products. */
  readonly effectiveLevel?: number;
  readonly persephoneLevelRolls?: readonly PersephoneLevelRoll[];
  /** Installed level at Persephone roll zero; present with the rolls. */
  readonly persephoneBaseLevel?: number;
  /** Levels Jeweled Pom adds to this row; omitted when it adds none. */
  readonly jeweledPomLevels?: number;
  readonly replacement?: TraitReplacementPresentation;
}

/** Presentation-only replacement evidence resolved through the catalog. */
export interface TraitReplacementPresentation {
  readonly slot: string;
  readonly replacedTraitKey: string;
  readonly replacedTraitLabel: string;
  readonly oldRarity: TraitReplacementTransition['oldRarity'];
  readonly newTraitKey: TraitReplacementTransition['newTraitKey'];
  readonly requiredRarity: TraitReplacementTransition['requiredRarity'];
}

export interface TraitOfferFeedback {
  readonly contextMessage?: string;
  readonly options: readonly TraitOfferOptionFeedback[];
  readonly support: ReturnType<typeof candidateSupport>;
}

export interface TraitOfferStatePresentation {
  readonly rarity:
    | {
        readonly kind: 'orderedChecks';
        readonly checks: readonly { readonly label: string; readonly value: string }[];
      }
    | { readonly kind: 'fixed'; readonly rarity: string };
}

function formatCheckValue(value: number): string {
  return `${Number((value * 100).toFixed(6))}%`;
}

/** Presents the offer's exact generation facts without recomputing policy. */
export function projectTraitOfferState(
  candidate: CandidateOptionProjection<AuthoredTraitOffer> | undefined,
): TraitOfferStatePresentation | undefined {
  if (candidate?.evaluation.kind !== 'traitOffer') return undefined;
  const rarity = candidate.evaluation.result.state?.offerGenerationState?.rarity;
  if (rarity === undefined) return undefined;
  return Object.freeze({
    rarity:
      rarity.kind === 'fixed'
        ? Object.freeze({ kind: 'fixed' as const, rarity: rarity.rarity })
        : Object.freeze({
            kind: 'orderedChecks' as const,
            checks: Object.freeze(
              rarity.rollOrder.flatMap((label) =>
                label === 'Common'
                  ? []
                  : [Object.freeze({ label, value: formatCheckValue(rarity.values[label]) })],
              ),
            ),
          }),
  });
}

function unavailableMessage(evaluation: CandidateContextUnavailable): string {
  switch (evaluation.evidence.kind) {
    case 'authoredPrerequisiteMissing':
      return 'Complete the required route prerequisite before evaluating this offer.';
    case 'coverageNotReached':
      return 'This offer context has not been evaluated yet.';
    case 'producerFrontierUnavailable':
      return 'The current route does not reach this offer yet.';
    case 'targetNotReachable':
      return 'This offer is not reachable in the current route.';
    case 'upstreamIncomplete':
      return 'Complete the earlier biome before evaluating this offer.';
    case 'upstreamInvalid':
      return 'Fix the earlier biome before evaluating this offer.';
  }
}

function formatAlternativeLabels(labels: readonly string[]): string {
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0]!;
  if (labels.length === 2) return `${labels[0]} or ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, or ${labels.at(-1)}`;
}

function presentTraitCandidateReason(
  finding: TraitOfferGenerationFacts & {
    readonly code: Parameters<typeof presentTraitCandidateFinding>[0];
    readonly detail?: string;
    readonly requirementTraitKeys?: readonly string[];
  },
  traitLabel: (traitKey: string) => string,
): string {
  if (finding.code === 'traitOfferGenerationUnavailable')
    return formatFindingExplanation(presentTraitOfferGenerationFinding(finding, traitLabel));
  const copy = presentTraitCandidateFinding(finding.code, finding.reason);
  const requirementLabels = finding.requirementTraitKeys?.map(traitLabel);
  if (requirementLabels !== undefined && requirementLabels.length > 0) {
    const alternatives = formatAlternativeLabels(requirementLabels);
    if (finding.code === 'missingPrerequisite') {
      return `${copy.title}: Requires one of ${alternatives}.`;
    }
    if (finding.code === 'negativePrerequisite') {
      return `${copy.title}: Cannot be equipped alongside ${alternatives}.`;
    }
  }
  const explanation = formatFindingExplanation(copy);
  if (finding.code === 'targetedAcquisitionTargetUnavailable' && finding.detail !== undefined) {
    return `${explanation} (${traitLabel(finding.detail)})`;
  }
  return finding.detail === undefined ? explanation : `${explanation} (${finding.detail})`;
}

/**
 * Adapt the engine's candidate artifact into option-level editor feedback.
 * The adapter only groups returned findings; it does not assess eligibility.
 */
/** Engine finding codes that judge the selected row's own outcome rather than the screen. */
const selectedOutcomeFindingCodes: ReadonlySet<string> = new Set([
  'traitOfferSelectionUnavailable',
  'targetedAcquisitionNoEligibleTarget',
  'targetedAcquisitionTargetMissing',
  'targetedAcquisitionTargetUnavailable',
  'circeResolutionMissing',
  'circeResolutionWrongCardinality',
  'circeResolutionTargetUnavailable',
  'circeOptionUnavailable',
  'concaveStoneResultMissing',
  'concaveStoneResultUnavailable',
  'echoPomTargetMissing',
  'echoPomNoTargetUnavailable',
  'echoPomTargetUnavailable',
  'echoLastRunBoonMissing',
  'echoLastRunBoonOptionUnavailable',
  'allTogetherResultMissing',
  'allTogetherResultUnavailable',
  'naturalSelectionResultMissing',
  'naturalSelectionResultUnavailable',
  'hexTalentTreeUnavailable',
]);

/**
 * The candidate as a screen with no row picked yet shows it: the engine judged a
 * placeholder pick, so its findings about the selected row's outcome are withheld.
 */
export function withoutSelectedOutcomeFindings(
  candidate: CandidateOptionProjection<AuthoredTraitOffer> | undefined,
): CandidateOptionProjection<AuthoredTraitOffer> | undefined {
  if (candidate?.evaluation.kind !== 'traitOffer') return candidate;
  const evaluation = candidate.evaluation;
  const findings = evaluation.result.findings.filter(
    (finding) => !selectedOutcomeFindingCodes.has(finding.code),
  );
  if (findings.length === evaluation.result.findings.length) return candidate;
  return Object.freeze({
    ...candidate,
    evaluation: Object.freeze({
      ...evaluation,
      result: Object.freeze({ ...evaluation.result, findings: Object.freeze(findings) }),
    }),
  });
}

export function projectTraitOfferFeedback(
  offer: AuthoredTraitOffer,
  candidate: CandidateOptionProjection<AuthoredTraitOffer> | undefined,
  traitLabel: (traitKey: string) => string = (traitKey) => traitKey,
  /** The screen whose rows `offer` holds and whose findings are grouped. */
  screen: ScreenTab = 'final',
): TraitOfferFeedback {
  const onScreen = (finding: Parameters<typeof findingScreenTab>[0]): boolean =>
    findingScreenTab(finding) === screen;
  if (offer.kind === 'fallbackGold') {
    if (candidate === undefined)
      return Object.freeze({ options: Object.freeze([]), support: 'unavailable' });
    const support = candidateSupport(candidate);
    const evaluation = candidate.evaluation;
    if (evaluation.kind === 'unavailable') {
      return Object.freeze({
        contextMessage: unavailableMessage(evaluation),
        options: Object.freeze([]),
        support,
      });
    }
    if (evaluation.kind !== 'traitOffer')
      return Object.freeze({ options: Object.freeze([]), support });
    const messages = evaluation.result.findings
      .filter(onScreen)
      .map((finding) => presentTraitCandidateReason(finding, traitLabel));
    return Object.freeze({
      ...(messages.length === 0 ? {} : { contextMessage: [...new Set(messages)].join(' ') }),
      options: Object.freeze([]),
      support,
    });
  }
  if (candidate === undefined) {
    return Object.freeze({ options: Object.freeze([]), support: 'unavailable' });
  }
  const support = candidateSupport(candidate);
  const evaluation: CandidateProjectionEvaluation = candidate.evaluation;
  if (evaluation.kind === 'unavailable') {
    return Object.freeze({
      contextMessage: unavailableMessage(evaluation),
      options: Object.freeze([]),
      support,
    });
  }
  if (evaluation.kind !== 'traitOffer') {
    return Object.freeze({ options: Object.freeze([]), support });
  }
  if (offer.kind !== 'traits') return Object.freeze({ options: Object.freeze([]), support });
  const findingsByTrait = new Map<string, string[]>();
  const findingsByOption = new Map<string, string[]>();
  const contextMessages = new Set<string>();
  const addOptionReason = (optionKey: string, reason: string) => {
    const reasons = findingsByOption.get(optionKey) ?? [];
    if (!reasons.includes(reason)) reasons.push(reason);
    findingsByOption.set(optionKey, reasons);
  };
  for (const finding of evaluation.result.findings.filter(onScreen)) {
    const reason = presentTraitCandidateReason(finding, traitLabel);
    // An unshowable screen marks the rows its cause names; its trait may be a filler off the screen.
    if (finding.code === 'traitOfferGenerationUnavailable') {
      const rows =
        finding.optionKeys ?? (finding.optionKey === undefined ? [] : [finding.optionKey]);
      if (rows.length === 0) contextMessages.add(reason);
      for (const optionKey of rows) addOptionReason(optionKey, reason);
      continue;
    }
    if (finding.traitKey === undefined) {
      if (finding.optionKey !== undefined) {
        addOptionReason(finding.optionKey, reason);
        continue;
      }
      contextMessages.add(reason);
      continue;
    }
    const reasons = findingsByTrait.get(finding.traitKey);
    if (reasons === undefined) findingsByTrait.set(finding.traitKey, [reason]);
    else if (!reasons.includes(reason)) reasons.push(reason);
  }
  return Object.freeze({
    ...(contextMessages.size === 0 ? {} : { contextMessage: [...contextMessages].join(' ') }),
    options: Object.freeze(
      offer.options.map((option, index) => {
        const reasons = [
          ...(findingsByTrait.get(option.traitKey) ?? []),
          ...(findingsByOption.get(['option1', 'option2', 'option3'][index]!) ?? []),
        ];
        const final = screen === 'final';
        const replacement =
          evaluation.result.state === undefined
            ? undefined
            : optionReplacement(
                final
                  ? evaluation.result.assessments
                  : (evaluation.result.state.rerolledScreens?.find(
                      (entry) => entry.screen === screen,
                    )?.assessments ?? []),
                option.traitKey,
              );
        const screenLevel = (
          field:
            | 'effectiveLevel'
            | 'persephoneLevelBonusMaximum'
            | 'persephoneBaseLevel'
            | 'jeweledPomLevels',
        ): number | undefined =>
          evaluation.result.state?.rerolledScreens?.find((entry) => entry.screen === screen)
            ?.levelResolutions[index]?.[field];
        const effectiveLevel = final
          ? evaluation.result.effectiveLevels[index]
          : screenLevel('effectiveLevel');
        const persephoneLevelBonusMaximum = final
          ? evaluation.result.persephoneLevelBonusMaximums[index]
          : screenLevel('persephoneLevelBonusMaximum');
        const persephoneBaseLevel = final
          ? evaluation.result.persephoneBaseLevels[index]
          : screenLevel('persephoneBaseLevel');
        const jeweledPomLevels = final
          ? evaluation.result.jeweledPomLevels[index]
          : screenLevel('jeweledPomLevels');
        return Object.freeze({
          legal: reasons.length === 0,
          reasons: Object.freeze([...reasons]),
          traitKey: option.traitKey,
          ...(effectiveLevel === undefined ? {} : { effectiveLevel }),
          ...(jeweledPomLevels === undefined ? {} : { jeweledPomLevels }),
          ...(persephoneLevelBonusMaximum === undefined || persephoneBaseLevel === undefined
            ? {}
            : {
                persephoneLevelRolls: persephoneLevelRolls(
                  persephoneLevelBonusMaximum,
                  persephoneBaseLevel,
                ),
                persephoneBaseLevel,
              }),
          ...(replacement === undefined
            ? {}
            : {
                replacement: Object.freeze({
                  slot: replacement.slot,
                  replacedTraitKey: replacement.replacedTraitKey,
                  replacedTraitLabel: traitLabel(replacement.replacedTraitKey),
                  oldRarity: replacement.oldRarity,
                  newTraitKey: replacement.newTraitKey,
                  requiredRarity: replacement.requiredRarity,
                }),
              }),
        });
      }),
    ),
    support,
  });
}

export interface RouteTraitOfferProjection {
  readonly address: TraitOfferAddress;
  readonly biomeKey: string;
  readonly giverKey: string;
  readonly giverLabel: string;
  /** The offer's room as references name it. */
  readonly place: PlaceName;
  /** The offer's room as the rail shows it. */
  readonly room?: PlaceRoom;
  readonly selectedTraitKey: string;
  readonly selectedTraitLabel: string;
  readonly rarity?: string;
  readonly selectedReplacement?: TraitReplacementPresentation;
  readonly invalid: boolean;
  readonly findingCount: number;
  readonly interactionKey: string;
}

function findingKey(finding: {
  readonly code: string;
  readonly traitKey?: string;
  readonly detail?: string;
  readonly requirementTraitKeys?: readonly string[];
}): string {
  return `${finding.code}|${finding.traitKey}|${finding.detail ?? ''}|${finding.requirementTraitKeys?.join(',') ?? ''}`;
}

/** A selected offer's legality and distinct findings across its one reached assessment. */
function traceEvidence(assessment: SelectedTraitOfferAssessment['assessment']): {
  readonly invalid: boolean;
  readonly findingCount: number;
} {
  const findingKeys = new Set<string>();
  let invalid = false;
  for (const product of [
    ...assessment.assessments,
    ...(assessment.generation === undefined ? [] : [assessment.generation]),
    assessment.composition,
    assessment.targetedAcquisition,
  ]) {
    if (!product.legal) invalid = true;
    for (const finding of product.findings) findingKeys.add(findingKey(finding));
  }
  return Object.freeze({ invalid, findingCount: findingKeys.size });
}

/** The replacement the one reached state assessed for taking this trait. */
function optionReplacement(
  assessments: readonly SelectedTraitOfferAssessment['assessment']['assessments'][number][],
  traitKey: string,
): TraitReplacementTransition | undefined {
  return assessments.find(
    (assessment) => assessment.replacementTransition?.newTraitKey === traitKey,
  )?.replacementTransition;
}

function presentReplacement(
  catalog: Catalog,
  replacement: TraitReplacementTransition,
): TraitReplacementPresentation {
  return Object.freeze({
    slot: replacement.slot,
    replacedTraitKey: replacement.replacedTraitKey,
    replacedTraitLabel:
      catalog.traits.byKey[replacement.replacedTraitKey]?.label ?? replacement.replacedTraitKey,
    oldRarity: replacement.oldRarity,
    newTraitKey: replacement.newTraitKey,
    requiredRarity: replacement.requiredRarity,
  });
}

/* The engine publishes one trace per owner; chronology restarts in each biome. */
function chronologicalTraitTraces(
  route: ProjectEvaluation['route'],
): readonly SelectedTraitOfferAssessment[] {
  return route.biomes.flatMap((biome) =>
    'rewards' in biome
      ? [...biome.rewards.selectedTraitOffers].sort(
          (left, right) =>
            left.chronologicalIndex - right.chronologicalIndex ||
            semanticAddressKey(left.address).localeCompare(semanticAddressKey(right.address)),
        )
      : [],
  );
}

export function projectRouteTraitOffers(
  catalog: Catalog,
  evaluation: ProjectEvaluation,
  interactions: WorkspaceInteractionCatalog,
  focusByOwner: ReadonlyMap<string, WorkspaceInspectorDestination>,
  workspaceRoute: WorkspaceRoute,
): readonly RouteTraitOfferProjection[] {
  const route =
    evaluation.route.routeKey === workspaceRoute.routeKey ? evaluation.route : undefined;
  if (route === undefined) return Object.freeze([]);
  const rows: RouteTraitOfferProjection[] = [];
  for (const trace of chronologicalTraitTraces(route)) {
    const address = trace.address;
    const key = semanticAddressKey(address);
    const control = interactions.traitOffers.get(key);
    if (trace.offer.kind !== 'traits') continue;
    const option =
      trace.offer.options[
        trace.offer.selectedOptionKey === 'option1'
          ? 0
          : trace.offer.selectedOptionKey === 'option2'
            ? 1
            : 2
      ];
    if (option === undefined) continue;
    const trait = catalog.traits.byKey[option.traitKey];
    const giver = catalog.traitGivers.byKey[trace.offer.giverKey];
    if (trait === undefined || giver === undefined || control === undefined) continue;
    const evidence = traceEvidence(trace.assessment);
    const selectedReplacement = optionReplacement(trace.assessment.assessments, option.traitKey);
    const location = findingLocation(catalog, address, focusByOwner.get(key), workspaceRoute);
    const room = locationRoom(location);
    rows.push(
      Object.freeze({
        address,
        biomeKey: address.biomeKey,
        giverKey: giver.key,
        giverLabel: giver.label,
        place: locationName(location),
        ...(room === undefined ? {} : { room }),
        selectedTraitKey: trait.key,
        selectedTraitLabel: trait.label,
        ...(option.rarity === undefined ? {} : { rarity: option.rarity }),
        ...(selectedReplacement === undefined
          ? {}
          : { selectedReplacement: presentReplacement(catalog, selectedReplacement) }),
        invalid: evidence.invalid,
        findingCount: evidence.findingCount,
        interactionKey: key,
      }),
    );
  }
  return Object.freeze(rows);
}
