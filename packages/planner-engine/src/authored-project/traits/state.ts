import type { Catalog, TraitRarity } from '../../catalog-schema';
import type { TraitProviderKind } from '../../catalog-schema/traits';
import type { ResolvedRewardOffer } from '../../reward-kernel/model';
import type { SelectedPickupProducer } from '../acquisition/pickup-producers';
import {
  createNormalDispositionByAcquisitionRole,
  createUnresolvedAnvilResults,
} from '../acquisition/reward-state';
import { possibleRoleAcquisitions, resolveAcquisitionRole } from '../../reward-kernel/history';
import { levelResolutionEffectFor } from '../../reward-kernel/level-effects';
import { traitMaxHealthRollProblem } from './max-health-roll';
import type { LevelResolutionEffectSource } from '../../reward-kernel/level-effects';

export interface AuthoredTraitCarrierOutcome {
  /** Exact random equipped-trait outcome for a targeted acquisition. */
  readonly targetTraitKey?: string;
  /** Latest Model's distinct frozen Rank-I Hammer targets. */
  readonly icarusHammerTargets?: readonly [string] | readonly [string, string];
  /** All Together's complete one-result-per-source-set outcome when authored. */
  readonly allTogetherResult?: AuthoredAllTogetherResult;
  /** Natural Selection's complete ordered successful-increment outcome. */
  readonly naturalSelectionTargets?: OneToEight<string>;
  /** Worry Free's max-health roll as an offset above the acquired rarity's minimum; absent is 0. */
  readonly maxHealthRoll?: number;
}

export interface AuthoredTraitOption extends AuthoredTraitCarrierOutcome {
  readonly traitKey: string;
  /** Planner-rarityless traits, including Hammers and Story/NPC traits, omit rarity. */
  readonly rarity?: TraitRarity;
  /** Circe's closed exact Arcana/Fear outcome. Detail may remain dormant on an unselected option. */
  readonly circeResolution?: AuthoredCirceResolution;
  /** Echo Pom's exact random greatest-level target; null records a legal empty-domain no-op. */
  readonly echoPomTarget?: string | null;
  /** Echo's explicit previous-run approximation; dormant when this outer row is not selected. */
  readonly echoLastRunBoon?: AuthoredEchoLastRunBoonOffer;
  /** Frozen Persephone outcome encoding: omitted/0 is roll 0; positive values are roll minus 1. */
  readonly persephoneLevelBonus?: number;
}

/** A planner-owned Hex tree: its layout and the talent on every non-Olympian node. */
export interface AuthoredHexTreeConfiguration {
  readonly layoutKey: import('../../catalog-schema').HexLayoutKey;
  /** Node key (`depth:slot`) to talent key, in layout node order. */
  readonly nodes: Readonly<Record<string, string>>;
}

/** Exact processed result of one Transcendent Embryo blessing acquisition. */
export interface AuthoredTranscendentEmbryoOutcome {
  readonly blessingKey: string;
  /** Declaration-closed within-rarity rolls; empty is complete only when the blessing has no operands. */
  readonly blessingValues: Readonly<Record<string, number>>;
}

export type AuthoredAllTogetherResult = Readonly<
  Record<import('../../catalog-schema').DirectTraitSetKey, string | null>
>;

export function normalizeAllTogetherResult(
  catalog: Catalog,
  traitKey: string,
  value: AuthoredAllTogetherResult,
): AuthoredAllTogetherResult {
  const disposition = catalog.traits.byKey[traitKey]?.selectedDisposition;
  if (disposition?.kind !== 'directTraitSets')
    throw new Error(`${traitKey} does not support an All Together result`);
  const expectedKeys = disposition.sets.map((set) => set.key);
  const actualKeys = Object.keys(value);
  if (
    actualKeys.length !== expectedKeys.length ||
    expectedKeys.some((key) => !actualKeys.includes(key))
  )
    throw new Error('All Together result must contain exactly earth, fire, air, and water');
  return Object.freeze(
    Object.fromEntries(
      disposition.sets.map((set) => {
        const selected = value[set.key];
        if (selected !== null && !set.traitKeys.includes(selected))
          throw new Error(`${String(selected)} is not a member of ${set.key}`);
        return [set.key, selected];
      }),
    ),
  ) as AuthoredAllTogetherResult;
}

export interface AuthoredEchoLastRunBoonOption extends AuthoredTraitCarrierOutcome {
  readonly giverKey: string;
  readonly traitKey: string;
  readonly rarity: TraitRarity;
}

export interface AuthoredEchoLastRunBoonOffer {
  readonly options: OneToThree<AuthoredEchoLastRunBoonOption>;
  readonly selectedOptionKey: TraitOptionKey;
}

export type AuthoredCirceResolution =
  | { readonly kind: 'activateArcana'; readonly arcanaKeys: readonly string[] }
  | { readonly kind: 'promoteArcana'; readonly arcanaKeys: readonly string[] }
  | { readonly kind: 'disableFear'; readonly vowKeys: readonly string[] };

export type OneToThree<T> = readonly [T] | readonly [T, T] | readonly [T, T, T];
export type OneToEight<T> =
  | readonly [T]
  | readonly [T, T]
  | readonly [T, T, T]
  | readonly [T, T, T, T]
  | readonly [T, T, T, T, T]
  | readonly [T, T, T, T, T, T]
  | readonly [T, T, T, T, T, T, T]
  | readonly [T, T, T, T, T, T, T, T];

export interface AuthoredTraitOfferTraits {
  readonly kind: 'traits';
  readonly giverKey: string;
  readonly options: OneToThree<AuthoredTraitOption>;
  readonly selectedOptionKey: TraitOptionKey;
  /** The selected Spell's complete Hex tree. */
  readonly hexTree?: AuthoredHexTreeConfiguration;
  /** Ordered explicit Calling Card row actions; base option rarity remains rolled/authored. */
  readonly rarificationActions?: readonly TraitOptionKey[];
  /** Rejected keeps this exact generated row visible but unavailable. */
  readonly rejectedOptionKey?: TraitOptionKey;
  /** Concave Stone's post-primary frozen residual choice. */
  readonly concaveStoneResult?: AuthoredConcaveStoneResult;
  /** The screens rerolled away before this final one, oldest first; absent is none. */
  readonly rerolledScreens?: RerolledScreens<AuthoredRerolledTraitScreen>;
}

/** Earlier screens of one rerolled screen, oldest first; null is not yet authored. */
export type RerolledScreens<T> = readonly (T | null)[];

/** One row of a screen that was rerolled away: shown, never picked. */
export interface AuthoredRerolledTraitOption {
  readonly traitKey: string;
  readonly rarity?: TraitRarity;
  /** Persephone's roll for this row, encoded as on a final row; absent is roll 0. */
  readonly persephoneLevelBonus?: number;
}

/** A trait screen shown and then rerolled; no rows is the Fallback Gold screen. */
export interface AuthoredRerolledTraitScreen {
  readonly options: readonly AuthoredRerolledTraitOption[];
  /** Rejected's blocked row on this screen. */
  readonly rejectedOptionKey?: TraitOptionKey;
  /** Ordered Rarify clicks made on this screen before it was rerolled; absent is none. */
  readonly rarificationActions?: readonly TraitOptionKey[];
}

/** A Chaos screen shown and then rerolled: its three curses; blessings stay native. */
export interface AuthoredRerolledChaosScreen {
  readonly curseOptions: AuthoredChaosTraitOffer['curseOptions'];
}

/** A Pom level screen shown and then rerolled. */
export interface AuthoredRerolledLevelScreen {
  readonly offeredTraitKeys: readonly string[];
}

export type AuthoredConcaveStoneResult =
  { readonly kind: 'noProc' } | { readonly kind: 'proc'; readonly optionKey: TraitOptionKey };

export function normalizeAuthoredConcaveStoneResult(
  value: AuthoredConcaveStoneResult,
  primaryOptionKey: TraitOptionKey,
  options: readonly AuthoredTraitOption[],
): AuthoredConcaveStoneResult {
  if (value.kind === 'noProc') return Object.freeze({ kind: 'noProc' });
  if (!['option1', 'option2', 'option3'].includes(value.optionKey))
    throw new Error('Concave Stone result must reference an existing residual option');
  if (value.optionKey === primaryOptionKey || options[optionIndex(value.optionKey)] === undefined)
    throw new Error('Concave Stone result must reference an existing residual option');
  return Object.freeze({ kind: 'proc', optionKey: value.optionKey });
}

export interface AuthoredTraitOfferFallbackGold {
  readonly kind: 'fallbackGold';
  readonly giverKey: string;
  /** The screens rerolled away before this final Gold screen, oldest first; absent is none. */
  readonly rerolledScreens?: RerolledScreens<AuthoredRerolledTraitScreen>;
}

export type TraitOptionKey = 'option1' | 'option2' | 'option3';

/** One of the three source-generated Chaos curse alternatives. */
export interface AuthoredChaosCurseOption {
  readonly curseKey: string;
  readonly requirementCount: number;
}

/** The complete three-option transforming Chaos offer. Numeric records are declaration-closed. */
export interface AuthoredChaosTraitOffer {
  readonly kind: 'chaos';
  readonly giverKey: 'Chaos';
  readonly curseOptions: readonly [
    AuthoredChaosCurseOption,
    AuthoredChaosCurseOption,
    AuthoredChaosCurseOption,
  ];
  readonly selectedOptionKey: TraitOptionKey;
  readonly selectedCurseValues: Readonly<Record<string, number>>;
  readonly blessingKey: string;
  readonly rarity: Extract<TraitRarity, 'Common' | 'Rare' | 'Epic' | 'Heroic' | 'Legendary'>;
  readonly blessingValues: Readonly<Record<string, number>>;
  /** The screens rerolled away before this final one, oldest first; absent is none. */
  readonly rerolledScreens?: RerolledScreens<AuthoredRerolledChaosScreen>;
}

export type AuthoredTraitOffer =
  AuthoredTraitOfferTraits | AuthoredTraitOfferFallbackGold | AuthoredChaosTraitOffer;

/** Gorgon persists only author decisions; provider and rarity are chronological facts. */
export interface AuthoredGorgonAthenaOffer {
  readonly traitKeys: readonly [string, string, string];
  readonly selectedOptionKey: TraitOptionKey;
}

/** Makes the declaration-owned producer identity explicit at authored boundaries. */
export function producerLevelEffectSource(binding: {
  readonly producerLifecycleKey: string;
}): LevelResolutionEffectSource {
  return Object.freeze({ kind: 'producerLifecycle', key: binding.producerLifecycleKey });
}

export const TRAIT_OPTION_KEYS: readonly TraitOptionKey[] = Object.freeze([
  'option1',
  'option2',
  'option3',
]);

/** The trait offer that gave a Steady Growth instance; its targets belong to their landing rooms. */
export interface SteadyGrowthSource {
  readonly trait: import('../addresses').TraitOfferAddress;
}

export interface EquippedTrait {
  readonly traitKey: string;
  readonly giverKey: string;
  readonly providerKind: TraitProviderKind;
  readonly rarity?: TraitRarity;
  /** Runtime-only payout state for one still-equipped trait instance. */
  readonly rarityBlockedInRun?: true;
  /** Fresh Pom-eligible traits start at 1; replacement may inherit it elsewhere. */
  readonly level?: number;
  /** Hammers additionally carry an independent I/II rank. */
  readonly hammerRank?: 'RankI' | 'RankII';
  readonly sourceRole: string;
  /** Exact acquisition event that installed this instance. */
  readonly acquisitionIdentity?: string;
  /** Native `UpgradedTraitName`: the boon Bridal Glow promoted, kept through its own rebuilds. */
  readonly upgradedTraitKey?: string;
  /** Native `SelectedTrait` at acquisition: the slot boon an Icarus upgrade levelled; not persistent, so native rebuilds reset it. */
  readonly selectedSlotTraitKey?: string;
  /** Immutable acquisition-time target owned only by Gift Gift Gift. */
  readonly echoRepeatedKeepsakeKey?: string;
  /** Count of declaration-owned biome-start replay attempts recorded in trait history. */
  readonly echoKeepsakeReplayCount?: number;
  /** Derived retained credit for this exact Steady Growth acquisition. */
  readonly steadyGrowthProgress?: number;
  /** Intervals this Steady Growth instance has reached. */
  readonly steadyGrowthCycles?: number;
  /** The authored offer that installed this Steady Growth and its cycle-keyed targets. */
  readonly steadyGrowthSource?: SteadyGrowthSource;
  /** Derived `RoomsPerUpgrade` stat-growth credit, grants and acquisition-time amount. */
  readonly roomsPerUpgradeGrowth?: {
    readonly progress: number;
    readonly grants: number;
    readonly maxManaPerGrant: number;
  };
  /** Acquisition-time armor of an ordinal-scaled NPC trait. */
  readonly armor?: number;
  /** Biome ordinal of a pick from a menu that scales by entered biomes. */
  readonly acquisitionOrdinal?: number;
  /** Derived retained credit for a declaration-clocked generated-pickup producer. */
  readonly pickupProducerProgress?: number;
  /** Exact acquisition-time interval retained for an ordinal-scaled pickup producer. */
  readonly pickupProducerInterval?: number;
  /** Remaining room-decay fraction; the first departure after acquisition only clears the block. */
  readonly roomDecay?: {
    readonly fraction: number;
    readonly blocked: boolean;
    /** The final maxima just before acquisition, which the fraction scales. */
    readonly startMaxima?: { readonly maxHealth: number; readonly maxMana: number };
  };
}

/** Exact authored outcome for one declaration-owned Pom acquisition role. */
export type AuthoredLevelResolution =
  | {
      readonly kind: 'choice';
      readonly offeredTraitKeys: readonly string[];
      readonly selectedTraitKey: string | null;
      /** The screens rerolled away before this final one, oldest first; absent is none. */
      readonly rerolledScreens?: RerolledScreens<AuthoredRerolledLevelScreen>;
    }
  | { readonly kind: 'random'; readonly targetTraitKey: string | null };

/** Constructs declaration-shaped, deliberately unresolved Pom children. */
export function createUnresolvedLevelResolutions(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  source: LevelResolutionEffectSource,
  routeKey: string,
): Readonly<Record<string, AuthoredLevelResolution>> | undefined {
  const declaration = catalog.rewards.rewardTypes.byKey[offer.rewardType];
  if (declaration === undefined) throw new Error(`unknown reward type ${offer.rewardType}`);
  const result: Record<string, AuthoredLevelResolution> = {};
  for (const role of declaration.acquisitionRoles.values) {
    const effect = levelResolutionEffectFor(catalog.rewards, offer, source, role.key, routeKey);
    if (effect === undefined) continue;
    result[role.key] = Object.freeze(
      effect.kind === 'visibleChoice'
        ? { kind: 'choice' as const, offeredTraitKeys: Object.freeze([]), selectedTraitKey: null }
        : { kind: 'random' as const, targetTraitKey: null },
    );
  }
  return Object.keys(result).length === 0 ? undefined : Object.freeze(result);
}

export function optionIndex(key: TraitOptionKey): 0 | 1 | 2 {
  return key === 'option1' ? 0 : key === 'option2' ? 1 : 2;
}

/** Strict structural closure for Echo's source-resolved mixed-provider child. */
export function normalizeAuthoredEchoLastRunBoon(
  catalog: Catalog,
  value: AuthoredEchoLastRunBoonOffer,
): AuthoredEchoLastRunBoonOffer {
  if (value.options.length < 1 || value.options.length > 3)
    throw new Error('Echo last-run boon requires one to three options');
  if (new Set(value.options.map((option) => option.traitKey)).size !== value.options.length)
    throw new Error('Echo last-run boon trait keys must be distinct');
  if (
    !TRAIT_OPTION_KEYS.includes(value.selectedOptionKey) ||
    value.options[optionIndex(value.selectedOptionKey)] === undefined
  )
    throw new Error('Echo last-run boon must select a present option');
  const options = value.options.map((option) => {
    const variant = catalog.echoLastRunBoon.variants.byKey[`${option.giverKey}:${option.traitKey}`];
    if (variant === undefined)
      throw new Error(`${option.giverKey}.${option.traitKey} is not an Echo last-run source`);
    const trait = catalog.traits.byKey[option.traitKey];
    if (
      trait?.rarityDomain.kind !== 'ranked' ||
      !trait.rarityDomain.equippedRarities.includes(option.rarity)
    )
      throw new Error(`${option.rarity} is not an equipped rarity for ${option.traitKey}`);
    if (
      option.targetTraitKey !== undefined &&
      (option.targetTraitKey.length === 0 ||
        catalog.traits.byKey[option.targetTraitKey] === undefined)
    )
      throw new Error(`unknown Echo last-run acquisition target ${String(option.targetTraitKey)}`);
    if (option.targetTraitKey !== undefined && trait.targetedAcquisition === undefined)
      throw new Error(`${option.traitKey} does not support an Echo last-run acquisition target`);
    if (option.naturalSelectionTargets !== undefined) {
      if (trait.selectedDisposition.kind !== 'naturalSelection')
        throw new Error(`${option.traitKey} does not support an Echo Natural Selection result`);
      if (option.naturalSelectionTargets.length < 1 || option.naturalSelectionTargets.length > 8)
        throw new Error('Echo Natural Selection result requires one to eight targets');
      if (option.naturalSelectionTargets.some((key) => catalog.traits.byKey[key] === undefined))
        throw new Error('Echo Natural Selection result has an unknown target');
    }
    const allTogetherResult =
      option.allTogetherResult === undefined
        ? undefined
        : normalizeAllTogetherResult(catalog, option.traitKey, option.allTogetherResult);
    if (option.maxHealthRoll !== undefined) {
      const problem = traitMaxHealthRollProblem(catalog, option.traitKey, option.maxHealthRoll);
      if (problem !== undefined) throw new Error(`${option.traitKey} max-health roll ${problem}`);
    }
    return Object.freeze({
      giverKey: option.giverKey,
      traitKey: option.traitKey,
      rarity: option.rarity,
      ...(option.targetTraitKey === undefined ? {} : { targetTraitKey: option.targetTraitKey }),
      ...(option.naturalSelectionTargets === undefined
        ? {}
        : { naturalSelectionTargets: option.naturalSelectionTargets }),
      ...(allTogetherResult === undefined ? {} : { allTogetherResult }),
      ...(option.maxHealthRoll === undefined || option.maxHealthRoll === 0
        ? {}
        : { maxHealthRoll: option.maxHealthRoll }),
    });
  });
  return Object.freeze({
    options: Object.freeze(options) as AuthoredEchoLastRunBoonOffer['options'],
    selectedOptionKey: value.selectedOptionKey,
  });
}

export function traitOfferOption(
  offer: AuthoredTraitOffer,
  key: TraitOptionKey,
): AuthoredTraitOption | undefined {
  return offer.kind === 'traits' ? offer.options[optionIndex(key)] : undefined;
}

export function normalizeChaosValues(
  expected: readonly import('../../catalog-schema').ChaosNumericOperand[],
  value: Readonly<Record<string, number>>,
  label: string,
): Readonly<Record<string, number>> {
  const keys = Object.keys(value);
  if (
    keys.length !== expected.length ||
    expected.some((operand) => !Object.hasOwn(value, operand.key))
  )
    throw new Error(`${label} values must contain exactly the declaration operands`);
  for (const operand of expected) {
    const numeric = value[operand.key];
    if (numeric === undefined) throw new Error(`${label}.${operand.key} is required`);
    if (!Number.isFinite(numeric) || numeric < operand.minimum || numeric > operand.maximum)
      throw new Error(`${label}.${operand.key} is outside its declared domain`);
    if (operand.integer === true && !Number.isInteger(numeric))
      throw new Error(`${label}.${operand.key} must be an integer`);
    const steps = (numeric - operand.minimum) / operand.step;
    if (Math.abs(steps - Math.round(steps)) > 1e-8)
      throw new Error(`${label}.${operand.key} is not on its declared step`);
  }
  return Object.freeze(
    Object.fromEntries(expected.map((operand) => [operand.key, value[operand.key]!])),
  );
}

export function chaosOperandsAtRarity(
  operands: readonly import('../../catalog-schema').ChaosNumericOperand[],
  rarity: AuthoredChaosTraitOffer['rarity'],
): readonly import('../../catalog-schema').ChaosNumericOperand[] {
  return operands.map((operand) => {
    const domain = operand.byRarity?.[rarity];
    if (domain === undefined) return operand;
    return Object.freeze({
      key: operand.key,
      label: operand.label,
      minimum: domain.minimum,
      maximum: domain.maximum,
      step: domain.step,
      authoringDefault: domain.authoringDefault,
      ...(domain.integer === true ? { integer: true as const } : {}),
    });
  });
}

/** Complete declaration defaults for one Chaos operand set at its effective rarity. */
export function chaosOperandAuthoringValues(
  operands: readonly import('../../catalog-schema').ChaosNumericOperand[],
  rarity?: AuthoredChaosTraitOffer['rarity'],
): Readonly<Record<string, number>> {
  const effective = rarity === undefined ? operands : chaosOperandsAtRarity(operands, rarity);
  return Object.freeze(
    Object.fromEntries(effective.map((operand) => [operand.key, operand.authoringDefault])),
  );
}

/**
 * Normalize one direct Embryo result without inventing a rarity. Embryo's
 * rarity is derived from the equipped rank, so authored values are accepted
 * when they are a complete legal operand set for at least one in-run rarity;
 * the captured simulation frontier performs the final rarity-specific check.
 * An empty set is complete for operand-free blessings and otherwise retained
 * only as a schema-migration repair state.
 */
export function normalizeAuthoredTranscendentEmbryoOutcome(
  catalog: Catalog,
  value: AuthoredTranscendentEmbryoOutcome,
): AuthoredTranscendentEmbryoOutcome {
  const blessing = catalog.chaos.blessings.byKey[value.blessingKey];
  if (blessing === undefined || blessing.fixedRarity !== undefined)
    throw new Error('Transcendent Embryo must select an in-run Chaos blessing');
  if (Object.keys(value.blessingValues).length === 0)
    return Object.freeze({ blessingKey: blessing.key, blessingValues: Object.freeze({}) });
  let lastError: unknown;
  for (const rarity of ['Common', 'Rare', 'Epic', 'Heroic'] as const) {
    try {
      return Object.freeze({
        blessingKey: blessing.key,
        blessingValues: normalizeChaosValues(
          chaosOperandsAtRarity(blessing.operands, rarity),
          value.blessingValues,
          'blessingValues',
        ),
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(
    lastError instanceof Error
      ? lastError.message
      : 'blessingValues are outside every declared Embryo rarity domain',
  );
}

/**
 * Whether this offer's acquisition installs Steady Growth: its selected row,
 * that row's Echo Boon Boon Boon pick, or its Concave Stone residual.
 */
export function traitOfferGivesSteadyGrowth(catalog: Catalog, offer: AuthoredTraitOffer): boolean {
  if (offer.kind !== 'traits') return false;
  const isSteadyGrowth = (traitKey: string | undefined) =>
    traitKey !== undefined &&
    catalog.traits.byKey[traitKey]?.selectedDisposition.kind === 'steadyGrowth';
  const selected = offer.options[optionIndex(offer.selectedOptionKey)];
  const echo = selected?.echoLastRunBoon;
  const residual =
    offer.concaveStoneResult?.kind === 'proc'
      ? offer.options[optionIndex(offer.concaveStoneResult.optionKey)]
      : undefined;
  return (
    isSteadyGrowth(selected?.traitKey) ||
    isSteadyGrowth(echo?.options[optionIndex(echo.selectedOptionKey)]?.traitKey) ||
    isSteadyGrowth(residual?.traitKey)
  );
}

/** Three Chaos curse options, each with a declared requirement count. */
export function normalizeChaosCurseOptions(
  catalog: Catalog,
  options: readonly AuthoredChaosCurseOption[],
): AuthoredChaosTraitOffer['curseOptions'] {
  if (options.length !== 3) throw new Error('Chaos screens show exactly three curse options');
  return Object.freeze(
    options.map((option, index) => {
      const curse = catalog.chaos.curses.byKey[option.curseKey];
      if (curse === undefined) throw new Error(`unknown Chaos curse ${option.curseKey}`);
      const requirement = normalizeChaosValues(
        [curse.duration],
        { duration: option.requirementCount },
        `curseOptions[${index}].requirementCount`,
      ).duration!;
      return Object.freeze({ curseKey: curse.key, requirementCount: requirement });
    }),
  ) as unknown as AuthoredChaosTraitOffer['curseOptions'];
}

export function normalizeAuthoredChaosTraitOffer(
  catalog: Catalog,
  value: AuthoredChaosTraitOffer,
): AuthoredChaosTraitOffer {
  if (value.giverKey !== 'Chaos') throw new Error('Chaos pairs require the Chaos provider');
  if (
    value.curseOptions.length !== 3 ||
    !TRAIT_OPTION_KEYS.includes(value.selectedOptionKey) ||
    value.curseOptions[optionIndex(value.selectedOptionKey)] === undefined
  )
    throw new Error('Chaos offers require exactly three curse options and one selected option');
  const curseOptions = normalizeChaosCurseOptions(catalog, value.curseOptions);
  const selectedCurse =
    catalog.chaos.curses.byKey[curseOptions[optionIndex(value.selectedOptionKey)]!.curseKey];
  if (selectedCurse === undefined) throw new Error('unknown selected Chaos curse');
  const blessing = catalog.chaos.blessings.byKey[value.blessingKey];
  if (blessing === undefined) throw new Error('unknown Chaos blessing');
  const rarity = value.rarity;
  const legal =
    blessing.fixedRarity === 'Legendary'
      ? rarity === 'Legendary'
      : selectedCurse.semanticTag === 'Barren'
        ? rarity === 'Heroic'
        : rarity === 'Common' || rarity === 'Rare' || rarity === 'Epic';
  if (!legal) throw new Error('Chaos pair rarity is not legal for this selected pair');
  return Object.freeze({
    kind: 'chaos',
    giverKey: 'Chaos',
    curseOptions,
    selectedOptionKey: value.selectedOptionKey,
    selectedCurseValues: normalizeChaosValues(
      selectedCurse.operands,
      value.selectedCurseValues,
      'selectedCurseValues',
    ),
    blessingKey: blessing.key,
    rarity,
    blessingValues: normalizeChaosValues(
      chaosOperandsAtRarity(blessing.operands, rarity),
      value.blessingValues,
      'blessingValues',
    ),
  });
}

/** Whether the giver's screen may show fewer than three rows: its staged draws can run short. */
export function traitOfferSupportsShortScreen(giver: {
  readonly providerKind: TraitProviderKind;
}): boolean {
  return giver.providerKind === 'olympian' || giver.providerKind === 'hermes';
}

/**
 * Whether the giver's screen shows Fallback Gold when nothing is left to offer.
 * Every upgrade-choice screen does (`CreateBoonLootButtons`); Selene's Spell
 * Drop opens its own screen, and Chaos's unrestricted blessings never run out.
 */
export function traitScreenFallsBackToGold(giver: {
  readonly providerKind: TraitProviderKind;
}): boolean {
  return giver.providerKind !== 'spell' && giver.providerKind !== 'chaos';
}

function requirementUsesContext(
  requirement: import('../../catalog-schema').TraitRequirementExpression,
  context: import('../../catalog-schema/traits').TraitOfferContextKey,
): boolean {
  switch (requirement.kind) {
    case 'all':
      return requirement.requirements.some((child) => requirementUsesContext(child, context));
    case 'offerContext':
      return requirement.context === context;
    default:
      return false;
  }
}

/** Engine-owned authoring query for a declaration's source-local condition. */
export function traitGiverUsesOfferContext(
  catalog: Catalog,
  giverKey: string,
  context: import('../../catalog-schema/traits').TraitOfferContextKey,
): boolean {
  const giver = catalog.traitGivers.byKey[giverKey];
  return (
    giver?.traitKeys.some((traitKey) =>
      catalog.traits.byKey[traitKey]?.eligibilityRequirements.some((requirement) =>
        requirementUsesContext(requirement, context),
      ),
    ) ?? false
  );
}

/**
 * Resolves the catalog-owned provider for one reward acquisition role. A
 * pair's remainder role resolves only with `takenRole`, the pair-member role
 * its room took.
 */
export function traitGiverForAcquisitionRole(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  acquisitionRole: string,
  takenRole?: string,
): string | undefined {
  const declaration = catalog.rewards.rewardTypes.byKey[offer.rewardType];
  const role = declaration?.acquisitionRoles.byKey[acquisitionRole];
  if (declaration === undefined || role === undefined) return undefined;
  if (role.traitGiverKey !== undefined) return catalog.traitGivers.byKey[role.traitGiverKey]?.key;
  if (role.resolution.kind === 'pairRemainder' && takenRole === undefined) return undefined;
  let source: string;
  try {
    source = resolveAcquisitionRole(
      catalog.rewards,
      offer,
      acquisitionRole,
      'roomRewardPickup',
      takenRole,
    ).acquisition.gameName;
  } catch {
    return undefined;
  }
  return giverOfSource(catalog, source);
}

function giverOfSource(catalog: Catalog, source: string): string | undefined {
  const key = catalog.traitGiverByAcquisitionGameName[source];
  return key === undefined ? undefined : catalog.traitGivers.byKey[key]?.key;
}

/**
 * Every provider a role's screen can come from whatever its room takes: its
 * one provider, or, for a pair's remainder role, either pair god's.
 */
export function possibleTraitGiversForAcquisitionRole(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  acquisitionRole: string,
): readonly string[] {
  const role =
    catalog.rewards.rewardTypes.byKey[offer.rewardType]?.acquisitionRoles.byKey[acquisitionRole];
  if (role?.resolution.kind !== 'pairRemainder') {
    const giver = traitGiverForAcquisitionRole(catalog, offer, acquisitionRole);
    return giver === undefined ? [] : [giver];
  }
  return [
    ...new Set(
      possibleRoleAcquisitions(catalog.rewards, offer, acquisitionRole).flatMap(({ gameName }) => {
        const giver = giverOfSource(catalog, gameName);
        return giver === undefined ? [] : [giver];
      }),
    ),
  ];
}

/**
 * Creates the exact acquisition-role shape for a newly authored concrete
 * reward without inventing a generated trait offer. Known providers own an
 * explicit unresolved value; roles without a trait giver remain absent.
 */
export function createUnresolvedTraitOffers(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
): Readonly<Record<string, AuthoredTraitOffer | null>> {
  const declaration = catalog.rewards.rewardTypes.byKey[offer.rewardType];
  if (declaration === undefined) throw new Error(`unknown reward type ${offer.rewardType}`);
  return Object.freeze(
    Object.fromEntries(
      declaration.acquisitionRoles.values.flatMap((role) =>
        possibleTraitGiversForAcquisitionRole(catalog, offer, role.key).length === 0
          ? []
          : [[role.key, null] as const],
      ),
    ),
  );
}

/** Transient full offer consumed by ordinary assessment and presentation. */
export function materializeGorgonAthenaOffer(
  catalog: Catalog,
  value: AuthoredGorgonAthenaOffer,
  rarity?: TraitRarity,
): AuthoredTraitOfferTraits | undefined {
  const effect = catalog.keepsakes.values.find(
    (keepsake) => keepsake.effect?.kind === 'gorgonAmulet',
  )?.effect;
  if (
    effect?.kind !== 'gorgonAmulet' ||
    catalog.traitGivers.byKey[effect.providerKey] === undefined
  )
    return undefined;
  return Object.freeze({
    kind: 'traits',
    giverKey: effect.providerKey,
    options: Object.freeze(
      value.traitKeys.map((traitKey) =>
        Object.freeze({ traitKey, ...(rarity === undefined ? {} : { rarity }) }),
      ),
    ) as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: value.selectedOptionKey,
    rarificationActions: Object.freeze([]),
  });
}

/**
 * Constructs every fixed pickup identity for one selected producer. Variable
 * payloads and acquisition-owned child authorship remain unresolved.
 */
export function createSelectedPickupEntries(
  catalog: Catalog,
  producer: SelectedPickupProducer,
  routeKey: string,
): Readonly<Record<string, import('../model').AuthoredRewardState | null>> {
  const entries: Record<string, import('../model').AuthoredRewardState | null> = {};
  for (const pickup of producer.pickups) {
    if (pickup.rewardType === undefined) {
      entries[pickup.key] = null;
      continue;
    }
    const declaration = catalog.rewards.rewardTypes.byKey[pickup.rewardType];
    if (declaration === undefined) throw new Error(`unknown pickup reward ${pickup.rewardType}`);
    entries[pickup.key] =
      declaration.payloadDomain === undefined
        ? createUnresolvedPickupRewardState(
            catalog,
            Object.freeze({ rewardType: pickup.rewardType }),
            producer.producerLifecycleKey,
            routeKey,
          )
        : null;
  }
  return Object.freeze(entries);
}

/** One command-complete pickup entry for a fixed reward identity and payload. */
export function createUnresolvedPickupRewardState(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  producerLifecycleKey: string,
  routeKey: string,
): import('../model').AuthoredRewardState {
  return createUnresolvedAcquisitionRewardState(
    catalog,
    offer,
    { kind: 'producerLifecycle', key: producerLifecycleKey },
    routeKey,
  );
}

/** One command-complete reward state for a reached concrete acquisition source. */
export function createUnresolvedAcquisitionRewardState(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  levelEffectSource: LevelResolutionEffectSource,
  routeKey: string,
): import('../model').AuthoredRewardState {
  return createUnresolvedAcquisitionRewardStateForEffect(
    catalog,
    offer,
    levelEffectSource,
    routeKey,
  );
}

/** Exact unresolved child state for an engine-derived World Shop acquisition. */
export function createUnresolvedShopAcquisitionRewardState(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  shopProfileKey: string,
  routeKey: string,
): import('../model').AuthoredRewardState {
  return createUnresolvedAcquisitionRewardStateForEffect(
    catalog,
    offer,
    { kind: 'shopProfile', key: shopProfileKey },
    routeKey,
  );
}

function createUnresolvedAcquisitionRewardStateForEffect(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  levelEffectSource: LevelResolutionEffectSource,
  routeKey: string,
): import('../model').AuthoredRewardState {
  const levels = createUnresolvedLevelResolutions(catalog, offer, levelEffectSource, routeKey);
  const anvilResults = createUnresolvedAnvilResults(catalog, offer);
  return Object.freeze({
    offer,
    dispositionByAcquisitionRole: createNormalDispositionByAcquisitionRole(catalog, offer),
    traitOffersByAcquisitionRole: createUnresolvedTraitOffers(catalog, offer),
    ...(levels === undefined ? {} : { levelResolutionsByAcquisitionRole: levels }),
    ...(anvilResults === undefined ? {} : { anvilResultsByAcquisitionRole: anvilResults }),
  });
}
