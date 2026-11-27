import type { RawTraitDeclaration, RawTraitGiverDeclaration } from './types';

const raritylessNpcTrait = {
  rarityDomain: 'none',
  elementContributions: {},
  usesBoonRarity: false,
  blockStacking: false,
  blockInRunRarify: false,
  excludeFromRarityCount: false,
} as const;

/** Circe's menu is player-rarityless; the three stateful choices are marked
 * with a closed acquisition policy consumed by the engine. */
export const circeTraits = [
  {
    ...raritylessNpcTrait,
    key: 'CirceShrinkTrait',
    label: 'Word of Smaller Stature',
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
  },
  {
    ...raritylessNpcTrait,
    key: 'CirceEnlargeTrait',
    label: 'Word of Greater Girth',
    // MaxHealthMultiplier 1.15 by RarityLevels 1, 1, 1.20/1.15, 1.30/1.15.
    maxStatEffect: { kind: 'multiplier', maxHealth: [1.15, 1.15, 1.2, 1.3] },
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
  },
  {
    ...raritylessNpcTrait,
    key: 'ArcanaRarityTrait',
    label: 'Lapis Lazuli Insight',
    linkedBoonRequirements: [],
    eligibilityRequirements: [{ kind: 'manualArcanaGraspCost', minimum: 1 }],
    selectedDisposition: {
      kind: 'circe',
      effect: 'promoteArcana',
      selectionCountByAcquisitionOrdinal: [2, 2, 3, 5],
    },
  },
  {
    ...raritylessNpcTrait,
    key: 'HealAmplifyTrait',
    label: 'Old Herbal Remedy',
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
  },
  {
    ...raritylessNpcTrait,
    key: 'DoubleFamiliarTrait',
    label: 'Primal Psychic Connection',
    shortLabel: 'Psychic Connection',
    // CircePetMultiplier adds BonusMultiplier (1 by RarityLevels 1, 1, 2, 2) times the stacks.
    maxStatEffect: { kind: 'familiarStackMultiplier', multiplier: [2, 2, 3, 3] },
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
  },
  {
    ...raritylessNpcTrait,
    key: 'RemoveShrineTrait',
    label: 'Black Night Banishment',
    linkedBoonRequirements: [],
    eligibilityRequirements: [
      { kind: 'offerContext', context: 'circeRemovableFearVow', required: true },
    ],
    selectedDisposition: {
      kind: 'circe',
      effect: 'disableFear',
      selectionCountByAcquisitionOrdinal: [1, 1, 2, 3],
    },
  },
  {
    ...raritylessNpcTrait,
    key: 'RandomArcanaTrait',
    label: 'Red Citrine Divination',
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    selectedDisposition: {
      kind: 'circe',
      effect: 'activateArcana',
      selectionCountByAcquisitionOrdinal: [1, 1, 2, 3],
    },
  },
  {
    ...raritylessNpcTrait,
    key: 'CirceSorceryDamageBoon',
    label: 'Hymn to the Eye of Night',
    linkedBoonRequirements: [],
    eligibilityRequirements: [
      {
        kind: 'anyEquippedTrait',
        traitKeys: [
          'SpellLaserTrait',
          'SpellLeapTrait',
          'SpellSummonTrait',
          'SpellMeteorTrait',
          'SpellTransformTrait',
          'SpellMoonBeamTrait',
          'SpellPolymorphTrait',
        ],
      },
    ],
  },
  {
    ...raritylessNpcTrait,
    key: 'ExPolymorphBoon',
    label: 'Turning to a Simple Form',
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
  },
] as const satisfies readonly RawTraitDeclaration[];

export const circeGiver = {
  key: 'Circe',
  screenReroll: false,
  label: 'Circe',
  providerKind: 'npc',
  priorityTraitKeys: [],
  traitKeys: circeTraits.map((trait) => trait.key),
  rarityPolicy: { kind: 'none' },
  // EventLogic.CirceBlessingChoice.
  acquisitionOrdinalMenu: true,
} as const satisfies RawTraitGiverDeclaration;
