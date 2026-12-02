import type { RawTraitDeclaration, RawTraitGiverDeclaration } from './types';
import type {
  ChaosBlessingDeclaration,
  ChaosCurseDeclaration,
  ChaosOperandSaveField,
} from '@run-planner/engine/catalog-schema';

/** TrialUpgrade uses the standard god-boon base with this sparse source override. */
export const chaosRarity = Object.freeze({
  itemOverride: Object.freeze({ Rare: 0.4, Epic: 0.1, Duo: 0, Legendary: 0.05 }),
  // The native tests Epic before Rare; the ledger consumes checks low-to-high.
  rollOrder: Object.freeze(['Common', 'Rare', 'Epic'] as const),
});

/**
 * `SetTransformingTraitsOnLoot` (TraitLogic.lua:1720-1724) removes an option's
 * curse from the pool at this chance while more than one is left; otherwise
 * the curse stays and a later option may repeat it.
 */
export const chaosDistinctCurseChance = 0.7;

/** `UpgradeChoiceLogic` stores the picked pair's processed blessing under its curse. */
export const chaosPendingBlessingSavePath = 'OnExpire.TraitData';

const duration = (
  minimum: number,
  maximum: number,
  clock: ChaosCurseDeclaration['clock'],
  labelOverride?: string,
) => ({
  key: 'duration',
  label:
    labelOverride ??
    (clock === 'locations'
      ? 'Locations'
      : clock === 'godBoonScreens'
        ? 'God-offer resolutions'
        : 'Encounters'),
  minimum,
  maximum,
  step: 1,
  authoringDefault: minimum + Math.floor((maximum - minimum) / 2 + 0.5),
  integer: true as const,
});
function authoringDefault(minimum: number, maximum: number, step: number): number {
  const midpoint = minimum + (maximum - minimum) / 2;
  const snapped = minimum + Math.floor((midpoint - minimum) / step + 0.5 + 1e-9) * step;
  return Number(snapped.toFixed(12));
}
/** The processed native field `GetProcessedTraitData` leaves in the saved trait table. */
const saved = (
  path: string,
  relation: ChaosOperandSaveField['relation'] = 'value',
): ChaosOperandSaveField => Object.freeze({ path, relation });
const operand = (
  key: string,
  label: string,
  minimum: number,
  maximum: number,
  step: number,
  saveField: ChaosOperandSaveField,
  integer = false,
) => ({
  key,
  label,
  minimum,
  maximum,
  step,
  authoringDefault: authoringDefault(minimum, maximum, step),
  ...(integer ? { integer: true as const } : {}),
  saveField,
});
type ChaosRarity = 'Common' | 'Rare' | 'Epic' | 'Heroic';
type NumericDomain = readonly [minimum: number, maximum: number, step: number, integer?: true];
/** Exact post-processing domains; no Common payload may borrow a Heroic value. */
const rarityOperand = (
  key: string,
  label: string,
  saveField: ChaosOperandSaveField,
  domains: Readonly<Record<ChaosRarity, NumericDomain>>,
) => {
  const common = domains.Common;
  return Object.freeze({
    ...operand(key, label, common[0], common[1], common[2], saveField, common[3] === true),
    byRarity: Object.freeze(
      Object.fromEntries(
        (Object.entries(domains) as readonly [ChaosRarity, NumericDomain][]).map(
          ([rarity, domain]) => [
            rarity,
            Object.freeze({
              minimum: domain[0],
              maximum: domain[1],
              step: domain[2],
              authoringDefault: authoringDefault(domain[0], domain[1], domain[2]),
              ...(domain[3] === true ? { integer: true as const } : {}),
            }),
          ],
        ),
      ),
    ),
  });
};

const curse = (
  key: string,
  label: string,
  clock: ChaosCurseDeclaration['clock'],
  min: number,
  max: number,
  operands: readonly import('@run-planner/engine/catalog-schema').ChaosNumericOperand[] = [],
  semanticTag?: ChaosCurseDeclaration['semanticTag'],
  offerRequirements?: ChaosCurseDeclaration['offerRequirements'],
  durationLabel?: string,
): ChaosCurseDeclaration => ({
  key,
  label,
  clock,
  duration: duration(min, max, clock, durationLabel),
  operands,
  ...(semanticTag === undefined ? {} : { semanticTag }),
  ...(offerRequirements === undefined ? {} : { offerRequirements }),
});
export const chaosCurses = [
  // TraitData_Chaos.lua:756-760 BlockMoney.
  { ...curse('ChaosNoMoneyCurse', "Pauper's", 'encounters', 3, 5), blocksGold: true },
  {
    ...curse(
      'ChaosHealthCurse',
      'Atrophic',
      'encounters',
      3,
      5,
      [
        operand(
          'healthPenalty',
          'Max Health',
          -29,
          -20,
          1,
          saved('PropertyChanges.1.ChangeValue'),
          true,
        ),
      ],
      undefined,
      [{ kind: 'notKeepsake', keepsakeKey: 'LowHealthCritKeepsake' }],
    ),
    maxStatOperand: { operandKey: 'healthPenalty', stat: 'maxHealth' },
  },
  curse('ChaosDamageCurse', 'Excruciating', 'encounters', 3, 5, [
    operand(
      'damageTaken',
      'Damage taken',
      0.2,
      0.5,
      0.01,
      saved('AddIncomingDamageModifiers.ValidWeaponMultiplier', 'deltaFromOne'),
    ),
  ]),
  curse(
    'ChaosPrimaryAttackCurse',
    'Maimed',
    'encounters',
    3,
    5,
    [operand('selfDamage', 'Self damage', 3, 6, 1, saved('DamageOnFireWeapons.Damage'), true)],
    undefined,
    [{ kind: 'notAspect', aspectKey: 'TorchAutofireAspect' }],
  ),
  curse(
    'ChaosSecondaryAttackCurse',
    'Flayed',
    'encounters',
    3,
    5,
    [operand('selfDamage', 'Self damage', 3, 6, 1, saved('DamageOnFireWeapons.Damage'), true)],
    undefined,
    [{ kind: 'notAspect', aspectKey: 'TorchAutofireAspect' }],
  ),
  curse('ChaosDeathWeaponCurse', 'Caustic', 'encounters', 3, 5),
  curse('ChaosSpeedCurse', 'Slothful', 'encounters', 3, 5, [
    operand(
      'speedMultiplier',
      'Movement multiplier',
      0.4,
      0.6,
      0.01,
      saved('PropertyChanges.2.ChangeValue'),
    ),
  ]),
  curse('ChaosExAttackCurse', 'Gagged', 'encounters', 3, 5, [
    operand(
      'selfDamage',
      'Self damage',
      5,
      8,
      1,
      saved('OnWeaponFiredFunctions.FunctionArgs.Damage'),
      true,
    ),
  ]),
  curse('ChaosCastCurse', 'Addled', 'encounters', 3, 5, [
    operand(
      'selfDamage',
      'Self damage',
      3,
      6,
      1,
      saved('OnWeaponFiredFunctions.FunctionArgs.Damage'),
      true,
    ),
  ]),
  curse('ChaosDashCurse', 'Neurotic', 'encounters', 3, 5, [
    operand(
      'magickLoss',
      'Magick loss',
      10,
      20,
      1,
      saved('OnWeaponFiredFunctions.FunctionArgs.Cost'),
      true,
    ),
  ]),
  curse('ChaosManaFocusCurse', 'Fixated', 'encounters', 3, 5),
  curse('ChaosStunCurse', 'Paralyzing', 'encounters', 3, 5, [
    operand(
      'stunDuration',
      'Stun duration',
      0.5,
      1.4,
      0.01,
      saved('OnSelfDamagedFunction.FunctionArgs.DataProperties.Duration'),
    ),
  ]),
  curse('ChaosTimeCurse', 'Expiring', 'encounters', 2, 3),
  curse('ChaosMetaUpgradeCurse', 'Barren', 'encounters', 3, 6, [], 'Barren', [
    { kind: 'matureChaosBlessing' },
  ]),
  {
    ...curse('ChaosHiddenRoomRewardCurse', 'Enshrouded', 'locations', 4, 6, [], undefined, [
      { kind: 'routeKey', routeKey: 'Underworld' },
    ]),
    // TraitData_Chaos.lua:810 HiddenRoomReward, read by RewardPresentation.lua:79.
    hidesDoorRewards: true as const,
  },
  curse(
    'ChaosCommonCurse',
    'Ordinary',
    'godBoonScreens',
    2,
    3,
    [],
    'Ordinary',
    undefined,
    'Common Boons',
  ),
  curse(
    'ChaosRestrictBoonCurse',
    'Rejected',
    'godBoonScreens',
    2,
    4,
    [],
    'Rejected',
    undefined,
    'Limited Offers',
  ),
] as const;
const blessing = (
  key: string,
  label: string,
  operands: readonly import('@run-planner/engine/catalog-schema').ChaosNumericOperand[] = [],
  semanticTag?: ChaosBlessingDeclaration['semanticTag'],
  fixedRarity?: 'Legendary',
  offerRequirements?: ChaosBlessingDeclaration['offerRequirements'],
  derivedOutcome?: ChaosBlessingDeclaration['derivedOutcome'],
): ChaosBlessingDeclaration => ({
  key,
  label,
  operands,
  ...(semanticTag === undefined ? {} : { semanticTag }),
  ...(fixedRarity === undefined ? {} : { fixedRarity }),
  ...(offerRequirements === undefined ? {} : { offerRequirements }),
  ...(derivedOutcome === undefined ? {} : { derivedOutcome }),
});
const outgoingDamage = saved('AddOutgoingDamageModifiers.ValidWeaponMultiplier', 'deltaFromOne');
export const chaosBlessings = [
  blessing('ChaosWeaponBlessing', 'Strike', [
    rarityOperand('damageBonus', 'Damage bonus', outgoingDamage, {
      Common: [0.2, 0.5, 0.01],
      Rare: [0.3, 0.75, 0.01],
      Epic: [0.4, 1, 0.01],
      Heroic: [0.5, 1.25, 0.01],
    }),
  ]),
  blessing('ChaosSpecialBlessing', 'Flourish', [
    rarityOperand('damageBonus', 'Damage bonus', outgoingDamage, {
      Common: [0.3, 0.6, 0.01],
      Rare: [0.45, 0.9, 0.01],
      Epic: [0.6, 1.2, 0.01],
      Heroic: [0.75, 1.5, 0.01],
    }),
  ]),
  blessing('ChaosCastBlessing', 'Chasm', [
    rarityOperand('damageBonus', 'Damage bonus', outgoingDamage, {
      Common: [0.2, 0.5, 0.01],
      Rare: [0.3, 0.75, 0.01],
      Epic: [0.4, 1, 0.01],
      Heroic: [0.5, 1.25, 0.01],
    }),
  ]),
  {
    ...blessing('ChaosHealthBlessing', 'Soul', [
      rarityOperand('health', 'Max Health', saved('PropertyChanges.1.ChangeValue'), {
        Common: [26, 35, 1, true],
        Rare: [52, 70, 1, true],
        Epic: [78, 105, 1, true],
        Heroic: [104, 140, 1, true],
      }),
    ]),
    maxStatOperand: { operandKey: 'health', stat: 'maxHealth' },
  },
  {
    ...blessing('ChaosManaBlessing', 'Mind', [
      rarityOperand('magick', 'Max Magick', saved('PropertyChanges.1.ChangeValue'), {
        Common: [30, 40, 1, true],
        Rare: [45, 60, 1, true],
        Epic: [60, 80, 1, true],
        Heroic: [75, 100, 1, true],
      }),
    ]),
    maxStatOperand: { operandKey: 'magick', stat: 'maxMana' },
  },
  blessing('ChaosManaOverTimeBlessing', 'Will', [
    rarityOperand(
      'magickPerSecond',
      'Magick restored',
      saved('SetupFunction.Args.ManaRegenPerSecond'),
      {
        Common: [4, 6, 1, true],
        Rare: [8, 12, 1, true],
        Epic: [12, 18, 1, true],
        Heroic: [16, 24, 1, true],
      },
    ),
  ]),
  blessing('ChaosExSpeedBlessing', 'Revelation', [
    rarityOperand('weaponSpeed', 'Weapon speed', saved('WeaponSpeedMultiplier.Value'), {
      Common: [0.85, 0.9, 0.01],
      Rare: [0.78, 0.85, 0.01],
      Epic: [0.7, 0.8, 0.01],
      Heroic: [0.63, 0.75, 0.01],
    }),
    rarityOperand('propertySpeed', 'Property speed', saved('PropertyChanges.1.ChangeValue'), {
      Common: [0.85, 0.9, 0.01],
      Rare: [0.78, 0.85, 0.01],
      Epic: [0.7, 0.8, 0.01],
      Heroic: [0.63, 0.75, 0.01],
    }),
  ]),
  blessing(
    'ChaosRarityBlessing',
    'Favor',
    [
      rarityOperand('rareBonus', 'Rare chance', saved('RarityBonus.Rare'), {
        Common: [0.4, 0.5, 0.01],
        Rare: [0.54, 0.67, 0.01],
        Epic: [0.67, 0.84, 0.01],
        Heroic: [0.8, 1, 0.01],
      }),
    ],
    'Favor',
  ),
  {
    ...blessing('ChaosMoneyBlessing', 'Affluence', [
      rarityOperand('moneyBonus', 'Money bonus', saved('MoneyMultiplier', 'deltaFromOne'), {
        Common: [0.4, 0.6, 0.05],
        Rare: [0.8, 1.2, 0.05],
        Epic: [1.2, 1.8, 0.05],
        Heroic: [1.6, 2.4, 0.05],
      }),
    ]),
    // TraitData_Chaos.lua:220-258 MoneyMultiplier joins the additive money multiplier.
    moneyMultiplierOperandKey: 'moneyBonus',
  },
  blessing('ChaosElementalBlessing', 'Creation', [], 'Creation', undefined, undefined, {
    kind: 'creation',
    elementsPerElementByRarity: { Common: 1, Rare: 2, Epic: 3, Heroic: 4 },
  }),
  blessing('ChaosManaCostBlessing', 'Talent', [
    rarityOperand(
      'costReduction',
      'Cost reduction',
      saved('ManaCostModifiers.ManaCostMultiplier', 'oneMinus'),
      {
        Common: [0.2, 0.3, 0.05],
        Rare: [0.3, 0.45, 0.05],
        Epic: [0.4, 0.6, 0.05],
        Heroic: [0.5, 0.75, 0.05],
      },
    ),
  ]),
  blessing('ChaosSpeedBlessing', 'Celerity', [], undefined, undefined, undefined, {
    kind: 'celerity',
    moveSpeedPercentByRarity: { Common: 15, Rare: 20, Epic: 25, Heroic: 30 },
    sprintVelocityByRarity: { Common: 297, Rare: 396, Epic: 495, Heroic: 594 },
    sprintCapByRarity: { Common: 133.5, Rare: 178, Epic: 222.5, Heroic: 267 },
  }),
  blessing('ChaosDoorHealBlessing', 'Revival', [
    rarityOperand('heal', 'Health restored', saved('DoorHealIgnorePenaltyFixed'), {
      Common: [3, 4, 1, true],
      Rare: [9, 12, 1, true],
      Epic: [15, 20, 1, true],
      Heroic: [21, 28, 1, true],
    }),
  ]),
  blessing(
    'ChaosHarvestBlessing',
    'Discovery',
    [
      rarityOperand('doubleChance', 'Double-resource chance', saved('DoubleToolRewardChance'), {
        Common: [0.56, 0.7, 0.01],
        Rare: [0.64, 0.8, 0.01],
        Epic: [0.72, 0.9, 0.01],
        Heroic: [0.8, 1, 0.01],
      }),
    ],
    undefined,
    undefined,
    [{ kind: 'routeKeyNot', routeKey: 'Dream' }],
  ),
  blessing(
    'ChaosOmegaDamageBlessing',
    'Chant',
    [],
    undefined,
    undefined,
    [{ kind: 'elementMinimum', element: 'Aether', minimum: 1 }],
    {
      kind: 'chant',
      damagePerAetherPercentByRarity: { Common: 30, Rare: 36, Epic: 42, Heroic: 48 },
    },
  ),
  blessing(
    'ChaosLastStandBlessing',
    'Defiance',
    [],
    undefined,
    'Legendary',
    [{ kind: 'matureChaosBlessing' }],
    {
      kind: 'defiance',
      healthPercent: 40,
      magickPercent: 40,
    },
  ),
] as const;
// Chant inherits UnityTrait alongside ChaosBlessing, so native presents it as an Infusion.
const chaosUnityTraitKeys: ReadonlySet<string> = new Set(['ChaosOmegaDamageBlessing']);
export const chaosTraits: readonly RawTraitDeclaration[] = [...chaosCurses, ...chaosBlessings].map(
  (entry) => ({
    key: entry.key,
    label: entry.label,
    rarityDomain: 'none',
    eligibilityRequirements: [],
    linkedBoonRequirements: [],
    elementContributions: {},
    usesBoonRarity: false,
    blockStacking: false,
    blockInRunRarify: true,
    excludeFromRarityCount: true,
    ...(chaosUnityTraitKeys.has(entry.key) ? { unityTrait: true as const } : {}),
    selectedDisposition: { kind: 'noOp' },
  }),
);
export const chaosGiver: RawTraitGiverDeclaration = {
  key: 'Chaos',
  screenReroll: true,
  label: 'Chaos',
  providerKind: 'chaos',
  traitKeys: [...chaosCurses, ...chaosBlessings].map((entry) => entry.key),
  priorityTraitKeys: [],
  rarityPolicy: { kind: 'none' },
};
