export function directTraitSetOutcomes(
  catalog: Catalog,
  history: TraitHistoryState,
  sourceTraitKey: string,
  setKey: import('../../catalog-schema').DirectTraitSetKey,
): readonly (string | null)[] {
  const disposition = catalog.traits.byKey[sourceTraitKey]?.selectedDisposition;
  if (disposition?.kind !== 'directTraitSets') return Object.freeze([]);
  const set = disposition.sets.find((candidate) => candidate.key === setKey);
  if (set === undefined) return Object.freeze([]);
  const available = set.traitKeys.filter(
    (traitKey) => history.equippedTraits[traitKey] === undefined,
  );
  return Object.freeze(available.length === 0 ? [null] : available);
}

/** Echo Pom's exact pre-choice random domain: Pom-eligible traits at the greatest level only. */
export function echoPomGreatestLevelTraitKeys(
  catalog: Catalog,
  history: TraitHistoryState,
): readonly string[] {
  const eligible = Object.values(history.equippedTraits).filter((trait) =>
    isPomUpgradeTarget(catalog, trait),
  );
  const greatest = Math.max(0, ...eligible.map((trait) => trait.level ?? 0));
  return Object.freeze(
    eligible.filter((trait) => trait.level === greatest).map((trait) => trait.traitKey),
  );
}

/** Validates and records the closed declaration-owned Pom mutation against its pre-effect ledger. */
export function recordReachedLevelResolution(
  catalog: Catalog,
  address: LevelResolutionAddress,
  value: AuthoredLevelResolution,
  levelCount: number,
  before: TraitHistoryState,
  eligibleTargetKeys: readonly string[],
  sequence: number,
  acquisitionPoint: string,
  effectKind: 'choice' | 'random' = value.kind,
  emptyTargetAllowed = false,
): { readonly history: TraitHistoryState; readonly event?: TraitLevelMutationEvent } {
  const offered = value.kind === 'choice' ? value.offeredTraitKeys : [];
  const target = value.kind === 'choice' ? value.selectedTraitKey : value.targetTraitKey;
  const required = Math.min(3, eligibleTargetKeys.length);
  const noEligibleTarget = eligibleTargetKeys.length === 0;
  const complete =
    value.kind !== effectKind
      ? false
      : value.kind === 'choice'
        ? offered.length === required &&
          new Set(offered).size === offered.length &&
          target !== null &&
          offered.includes(target) &&
          offered.every((traitKey) => eligibleTargetKeys.includes(traitKey))
        : target !== null || (emptyTargetAllowed && noEligibleTarget);
  if (emptyTargetAllowed && noEligibleTarget && value.kind === 'random' && target === null) {
    return Object.freeze({ history: before });
  }
  if (!complete || target === null || !eligibleTargetKeys.includes(target))
    return Object.freeze({ history: before });
  const equipped = before.equippedTraits[target];
  if (equipped?.level === undefined) return Object.freeze({ history: before });
  const event: TraitLevelMutationEvent = Object.freeze({
    kind: 'levelMutation',
    owner: address,
    acquisitionRole: address.acquisitionRole,
    sequence,
    acquisitionPoint,
    targetTraitKey: target,
    oldLevel: equipped.level,
    newLevel: equipped.level + levelCount,
  });
  return Object.freeze({
    event,
    history: foldTraitHistoryEvents(catalog, [...before.events, event]),
  });
}

export type LevelResolutionFindingCode =
  | 'missingTarget'
  | 'wrongOfferCount'
  | 'duplicateTargets'
  | 'selectedTargetNotOffered'
  | 'targetUnavailable'
  | 'kindMismatch';
export interface ReachedLevelResolutionEvaluation {
  readonly address: LevelResolutionAddress;
  readonly value: AuthoredLevelResolution;
  readonly before: TraitHistoryState;
  /** The boons this screen or random effect could level, from its build. */
  readonly eligibleTargetKeys: readonly string[];
  readonly levelCount: number;
  readonly effectKind: 'choice' | 'random';
  readonly emptyTargetAllowed: boolean;
  readonly findings: readonly LevelResolutionFindingCode[];
  /** A Pom screen's Yarn at open and, once it closes, whether the close spent one. */
  readonly screenExpectation?: LevelScreenExpectation;
  readonly reached: true;
  readonly chronologicalIndex: number;
}

export type LevelScreenExpectation = Pick<TraitScreenExpectation, 'yarnUses' | 'consumesYarn'>;

export interface SelectedLevelResolutionAssessment {
  readonly address: LevelResolutionAddress;
  readonly value: AuthoredLevelResolution;
  readonly assessment: Pick<
    ReachedLevelResolutionEvaluation,
    'findings' | 'levelCount' | 'emptyTargetAllowed' | 'screenExpectation'
  > & {
    readonly eligibleTargetCount: number;
    /** The screen had no boon to level, so it settled as Fallback Gold. */
    readonly fallsBackToGold: boolean;
  };
  readonly reached: true;
  readonly chronologicalIndex: number;
}

/** Whether a settled Pom screen had no boon to level, so its pick was Fallback Gold. */
export function levelScreenFallsBackToGold(
  evaluation: Pick<
    ReachedLevelResolutionEvaluation,
    'effectKind' | 'value' | 'eligibleTargetKeys' | 'findings'
  >,
): boolean {
  return (
    evaluation.effectKind === 'choice' &&
    evaluation.value.kind === 'choice' &&
    evaluation.value.selectedTraitKey === null &&
    evaluation.eligibleTargetKeys.length === 0 &&
    evaluation.findings.length === 0
  );
}

/** `GetAllUpgradeableGodTraits`: the held boons a level can still change, the random Pom domain. */
export function pomEligibleTargetKeys(
  catalog: Catalog,
  history: TraitHistoryState,
): readonly string[] {
  return Object.freeze(
    Object.values(history.equippedTraits)
      .filter((trait) => isPomUpgradeTarget(catalog, trait))
      .map((trait) => trait.traitKey),
  );
}

/**
 * The game's `IsTraitEligible` (RunLogic.lua:98-134) under one build: bans unless
 * allowed, previously picked, and the declaration's requirements with the build's
 * room facts. The catalog declares no `MaxAmount`, and its Legacy and Elemental
 * gates are save progression.
 */
export function traitEligibilityFindings(
  catalog: Catalog,
  trait: TraitDeclaration,
  state: SimulationState,
  source: TraitOfferSourceContext,
  allowBannedTraits: boolean,
): TraitAssessmentFinding[] {
  const history = state.traitHistory;
  const traitKey = trait.key;
  const findings: TraitAssessmentFinding[] = [];
  if (!allowBannedTraits && history.bannedTraitKeys.includes(traitKey))
    findings.push({ code: 'bannedTrait', traitKey });
  if (trait.blockOfferIfPreviouslyPicked && history.previouslyPickedTraitKeys.includes(traitKey))
    findings.push({ code: 'previouslyPicked', traitKey });
  for (const requirement of trait.eligibilityRequirements) {
    const failure = checkRequirement(catalog, requirement, trait, state, source);
    if (failure !== undefined) findings.push({ ...failure, traitKey });
  }
  return findings;
}

/**
 * A Pom screen's targets (`StackOnly`, UpgradeChoiceLogic.lua:901-929): the
 * upgradeable held boons that stay eligible, bans allowed, under its build.
 */
export function pomScreenTargetKeys(
  catalog: Catalog,
  generation: SimulationState,
  source: TraitOfferSourceContext,
): readonly string[] {
  return Object.freeze(
    pomEligibleTargetKeys(catalog, generation.traitHistory).filter((traitKey) => {
      const trait = catalog.traits.byKey[traitKey];
      return (
        trait !== undefined &&
        traitEligibilityFindings(catalog, trait, generation, source, true).length === 0
      );
    }),
  );
}
export function evaluateReachedLevelResolution(
  address: LevelResolutionAddress,
  value: AuthoredLevelResolution,
  levelCount: number,
  before: TraitHistoryState,
  eligibleTargetKeys: readonly string[],
  chronologicalIndex: number,
  effectKind: 'choice' | 'random' = value.kind,
  emptyTargetAllowed = false,
): ReachedLevelResolutionEvaluation {
  const target = value.kind === 'choice' ? value.selectedTraitKey : value.targetTraitKey;
  const findings: LevelResolutionFindingCode[] = [];
  if (value.kind !== effectKind) findings.push('kindMismatch');
  // A Pom screen with no boon to level shows Fallback Gold instead.
  const noTarget =
    eligibleTargetKeys.length === 0 && (emptyTargetAllowed || effectKind === 'choice');
  if (target === null && !noTarget) findings.push('missingTarget');
  if (value.kind === 'choice') {
    if (value.offeredTraitKeys.length !== Math.min(3, eligibleTargetKeys.length))
      findings.push('wrongOfferCount');
    if (new Set(value.offeredTraitKeys).size !== value.offeredTraitKeys.length)
      findings.push('duplicateTargets');
    if (target !== null && !value.offeredTraitKeys.includes(target))
      findings.push('selectedTargetNotOffered');
    if (value.offeredTraitKeys.some((traitKey) => !eligibleTargetKeys.includes(traitKey)))
      findings.push('targetUnavailable');
  }
  if (
    target !== null &&
    !eligibleTargetKeys.includes(target) &&
    !findings.includes('targetUnavailable')
  )
    findings.push('targetUnavailable');
  return Object.freeze({
    address,
    value,
    before,
    eligibleTargetKeys,
    levelCount,
    effectKind,
    emptyTargetAllowed,
    findings: Object.freeze(findings),
    reached: true,
    chronologicalIndex,
  });
}

export function checkRequirement(
  catalog: Catalog,
  requirement: TraitRequirementExpression,
  trait: TraitDeclaration,
  state: SimulationState,
  source: TraitOfferSourceContext,
): Omit<TraitAssessmentFinding, 'traitKey'> | undefined {
  const history = state.traitHistory;
  switch (requirement.kind) {
    case 'all':
      return requirement.requirements
        .map((child) => checkRequirement(catalog, child, trait, state, source))
        .find(Boolean);
    case 'investedHexOlympianTalent':
      return hexOlympianTalentInvested(catalog, state.hexProgress)
        ? undefined
        : { code: 'missingPrerequisite', detail: 'investedHexOlympianTalent' };
    case 'anyActiveArcana':
      return state.arcanaFear.arcana.active.some((card) =>
        requirement.traitKeys.includes(catalog.arcanaCards.byKey[card.key]?.traitKey ?? ''),
      )
        ? undefined
        : {
            code: 'missingPrerequisite',
            requirementTraitKeys: Object.freeze([...requirement.traitKeys]),
          };
    case 'anyEquippedTrait':
      return requirement.traitKeys.some((key) => history.equippedTraits[key] !== undefined)
        ? undefined
        : {
            code: 'missingPrerequisite',
            requirementTraitKeys: Object.freeze([...requirement.traitKeys]),
          };
    case 'notEquippedTrait':
      return requirement.traitKeys.some((key) => history.equippedTraits[key] !== undefined)
        ? {
            code: 'negativePrerequisite',
            requirementTraitKeys: Object.freeze([...requirement.traitKeys]),
          }
        : undefined;
    case 'elementCount':
      return (history.elementCounts[requirement.element] ?? 0) >= requirement.minimum
        ? undefined
        : { code: 'elementThreshold', detail: `${requirement.element}:${requirement.minimum}` };
    case 'highestBaseElementCount':
      return history.highestBaseElementCount >= requirement.minimum
        ? undefined
        : { code: 'elementThreshold', detail: `${requirement.minimum}` };
    case 'godBoonRarityCount': {
      const count = history.godBoonRarityCounts[requirement.rarity] ?? 0;
      return count >= requirement.minimum &&
        (requirement.maximum === undefined || count <= requirement.maximum)
        ? undefined
        : { code: 'rarityCount', detail: `${requirement.rarity}:${requirement.minimum}` };
    }
    case 'rarifiableTrait':
      return Object.values(history.equippedTraits).some((equipped) => {
        const declaration = traitFor(catalog, equipped.traitKey);
        return (
          declaration !== undefined &&
          declaration.isCoreGodTrait &&
          declaration.rarityDomain.kind === 'ranked' &&
          equipped.rarity !== undefined &&
          nextRarity(catalog, equipped.traitKey, equipped.rarity) !== undefined &&
          !isInRunRarityBlocked(catalog, equipped)
        );
      })
        ? undefined
        : { code: 'rarifiableTarget' };
    case 'upgradableTrait':
      return history.upgradableTraitCount > 0
        ? undefined
        : { code: 'missingPrerequisite', detail: 'upgradableTrait' };
    case 'offerContext':
      // Context requirements are exact predicates, not one-way blockers: a
      // declaration may require the context to be active or explicitly absent.
      // Missing optional context is the same as an inactive context so direct
      // pure assessments retain the ordinary, unblocked behavior.
      if (
        (requirement.context === 'devotionRoom'
          ? (source.devotionRoom ?? false)
          : requirement.context === 'blockGiftBoons'
            ? (source.blockGiftBoons ?? false)
            : requirement.context === 'circeRemovableFearVow'
              ? circeResolutionDomain(catalog, state.arcanaFear, 'disableFear', 1).outerAvailable
              : false) === requirement.required
      )
        return undefined;
      return { code: 'offerContext', detail: requirement.context };
    case 'manualArcanaGraspCost':
      return manualArcanaGraspCost(catalog, state.arcanaFear) >= requirement.minimum
        ? undefined
        : { code: 'missingPrerequisite', detail: 'manualArcanaGraspCost' };
    case 'routeKeyNot':
      return state.reached.routePosition.routeKey !== requirement.routeKey
        ? undefined
        : { code: 'missingPrerequisite', detail: `routeKeyNot:${requirement.routeKey}` };
  }
}

// Requirement evaluation needs the catalog while recursing. The implementation below
// intentionally closes over it through assessTraitOption; this local slot is replaced
// before each invocation and never escapes the pure call.
function traitFor(catalog: Catalog, key: string) {
  return catalog.traits.byKey[key];
}

type TargetedAcquisitionSource = Pick<
  import('../../authored-project/traits/state').AuthoredTraitOption,
  'traitKey' | 'rarity'
>;

type TargetedAcquisitionTarget = Pick<
  import('../../authored-project/traits/state').EquippedTrait,
  'traitKey' | 'rarity' | 'level' | 'rarityBlockedInRun'
>;

function supportsHeroicPromotion(
  catalog: Catalog,
  target: TargetedAcquisitionTarget,
  preferredOnly: boolean,
): boolean {
  const declaration = catalog.traits.byKey[target.traitKey];
  if (
    declaration === undefined ||
    declaration.rarityDomain.kind !== 'ranked' ||
    target.rarity === undefined ||
    !declaration.rarityDomain.equippedRarities.includes('Heroic') ||
    isInRunRarityBlocked(catalog, target) ||
    !hasEffectiveInRunUpgrade(catalog, target.traitKey, target)
  )
    return false;
  if (preferredOnly)
    return declaration.isCoreGodTrait && !declaration.blockStacking && target.rarity !== 'Heroic';
  return catalog.traitGivers.values.some(
    (giver) => giver.shopAwareGodTrait && giver.traitKeys.includes(target.traitKey),
  );
}

function promotionTargets(
  catalog: Catalog,
  history: TraitHistoryState,
  source: TargetedAcquisitionSource | undefined,
  preferredOnly: boolean,
): readonly string[] {
  const targets: TargetedAcquisitionTarget[] = Object.values(history.equippedTraits);
  if (source !== undefined && history.equippedTraits[source.traitKey] === undefined)
    targets.push(source);
  return Object.freeze(
    targets
      .filter((target) => supportsHeroicPromotion(catalog, target, preferredOnly))
      .map((target) => target.traitKey),
  );
}

function upgradableHammerTargetKeys(
  catalog: Catalog,
  history: TraitHistoryState,
): readonly string[] {
  return Object.freeze(
    catalog.traits.values.flatMap((declaration) => {
      const equipped = history.equippedTraits[declaration.key];
      return equipped !== undefined &&
        declaration.hammerCompatibility?.supportsRankII === true &&
        equipped.hammerRank === 'RankI'
        ? [declaration.key]
        : [];
    }),
  );
}

/** Exact pre-acquisition target domain for one declaration-owned transition. */
export function targetedAcquisitionTargetKeys(
  catalog: Catalog,
  sourceTraitKey: string,
  history: TraitHistoryState,
): readonly string[] {
  const acquisition = catalog.traits.byKey[sourceTraitKey]?.targetedAcquisition;
  if (acquisition === undefined) return Object.freeze([]);
  switch (acquisition.kind) {
    case 'promoteGodTraitToHeroic':
      return promotionTargets(catalog, history, undefined, true);
    case 'upgradeHammerToRank2':
      return upgradableHammerTargetKeys(catalog, history);
  }
}

/**
 * Exact selected-effect target domain. Offer eligibility deliberately remains
 * on targetedAcquisitionTargetKeys; Bridal Glow widens only after its source
 * is selected and its preferred domain is actually empty.
 */
export function selectedTargetedAcquisitionTargetKeys(
  catalog: Catalog,
  source: TargetedAcquisitionSource,
  history: TraitHistoryState,
): readonly string[] {
  const acquisition = catalog.traits.byKey[source.traitKey]?.targetedAcquisition;
  if (acquisition === undefined) return Object.freeze([]);
  switch (acquisition.kind) {
    case 'promoteGodTraitToHeroic': {
      const preferred = promotionTargets(catalog, history, undefined, true);
      return preferred.length > 0 ? preferred : promotionTargets(catalog, history, source, false);
    }
    case 'upgradeHammerToRank2':
      return upgradableHammerTargetKeys(catalog, history);
  }
}

/** Latest Model's frozen Rank-I pool and its acquisition-ordinal draw count. */
export function latestModelTargetDomain(
  catalog: Catalog,
  sourceTraitKey: string,
  history: TraitHistoryState,
  acquisitionOrdinal: number,
): { readonly targetTraitKeys: readonly string[]; readonly requiredCount: number } {
  const acquisition = catalog.traits.byKey[sourceTraitKey]?.targetedAcquisition;
  if (
    acquisition?.kind !== 'upgradeHammerToRank2' ||
    !Number.isInteger(acquisitionOrdinal) ||
    acquisitionOrdinal < 1 ||
    acquisitionOrdinal > 4
  )
    throw new Error('Latest Model requires an explicit acquisition ordinal');
  const targetTraitKeys = selectedTargetedAcquisitionTargetKeys(
    catalog,
    { traitKey: sourceTraitKey },
    history,
  );
  return Object.freeze({
    targetTraitKeys,
    requiredCount: Math.min(
      acquisition.targetCountByAcquisitionOrdinal[acquisitionOrdinal - 1]!,
      targetTraitKeys.length,
    ),
  });
}

import { hexOlympianTalentInvested } from '../hex-progress';
import type { Catalog, TraitDeclaration, TraitRequirementExpression } from '../../catalog-schema';
import type { LevelResolutionAddress } from '../../authored-project/addresses';
import type { AuthoredLevelResolution } from '../../authored-project/traits/state';
export type { TraitFindingCode } from '../model';
import {
  hasEffectiveInRunUpgrade,
  isInRunRarityBlocked,
  isPomUpgradeTarget,
  nextRarity,
} from './history/upgrades';
import { foldTraitHistoryEvents } from './history/fold';
import type { TraitHistoryState, TraitLevelMutationEvent } from './history/model';
import type { TraitAssessmentFinding, TraitOfferSourceContext } from './offer-domain';
import type { TraitScreenExpectation } from './offers';
import type { SimulationState } from '../state/model';
import { circeResolutionDomain, manualArcanaGraspCost } from '../arcana-fear';

export interface RerolledLevelScreenFinding {
  readonly code:
    | 'rerolledScreenMissing'
    | 'pomWrongOfferCount'
    | 'pomTargetUnavailable'
    | 'rollRepeatsAllOffers'
    | 'screenRerollUnavailable';
  /** The rerolled-away screen's tab index; absent for the final screen. */
  readonly screen?: number;
  readonly reason?: 'nothingLeft';
}

/**
 * A Pom reroll redraws the level screen from the same levellable boons minus
 * one item of the previous screen. With more than three boons every screen
 * shows three, so a screen is linked iff it does not repeat the previous one;
 * with three or fewer nothing is left and the reroll is refused.
 */
export function rerolledLevelScreenFindings(
  value: AuthoredLevelResolution,
  eligibleTargetKeys: readonly string[],
): readonly RerolledLevelScreenFinding[] {
  if (value.kind !== 'choice' || value.rerolledScreens === undefined) return [];
  const screens = value.rerolledScreens;
  const pool = new Set(eligibleTargetKeys);
  const findings: RerolledLevelScreenFinding[] = [];
  if (pool.size <= 3) findings.push({ code: 'screenRerollUnavailable', reason: 'nothingLeft' });
  const repeats = (previous: readonly string[] | undefined, offered: readonly string[]) =>
    previous !== undefined &&
    previous.length === offered.length &&
    offered.every((traitKey) => previous.includes(traitKey));
  screens.forEach((screen, index) => {
    if (screen === null) {
      findings.push({ code: 'rerolledScreenMissing', screen: index });
      return;
    }
    if (screen.offeredTraitKeys.length !== Math.min(3, pool.size))
      findings.push({ code: 'pomWrongOfferCount', screen: index });
    if (screen.offeredTraitKeys.some((traitKey) => !pool.has(traitKey)))
      findings.push({ code: 'pomTargetUnavailable', screen: index });
    if (
      pool.size > 3 &&
      index > 0 &&
      repeats(screens[index - 1]?.offeredTraitKeys, screen.offeredTraitKeys)
    )
      findings.push({ code: 'rollRepeatsAllOffers', screen: index });
  });
  if (pool.size > 3 && repeats(screens.at(-1)?.offeredTraitKeys, value.offeredTraitKeys))
    findings.push({ code: 'rollRepeatsAllOffers' });
  return findings;
}
