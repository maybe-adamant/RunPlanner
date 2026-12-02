import type { RawTraitDeclaration, RawTraitGiverDeclaration } from './types';

/** Source-closed trait declarations. Giver membership remains separate below. */
export const apolloTraits = [
  {
    key: 'ApolloWeaponBoon',
    label: 'Nova Strike',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Air: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
    equipmentSlot: 'Melee',
  },
  {
    key: 'ApolloSpecialBoon',
    label: 'Nova Flourish',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Air: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
    equipmentSlot: 'Secondary',
  },
  {
    key: 'ApolloCastBoon',
    label: 'Solar Ring',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Fire: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
    equipmentSlot: 'Ranged',
  },
  {
    key: 'ApolloSprintBoon',
    label: 'Blinding Rush',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Fire: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
    equipmentSlot: 'Rush',
  },
  {
    key: 'ApolloManaBoon',
    label: 'Lucid Gain',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Air: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
    equipmentSlot: 'Mana',
  },
  {
    key: 'ApolloRetaliateBoon',
    label: 'Light Smite',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Fire: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'PerfectDamageBonusBoon',
    label: 'Perfect Image',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Air: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'BlindChanceBoon',
    label: 'Dazzling Display',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    eligibilityRequirements: [],
    linkedBoonRequirements: [
      {
        kind: 'anyEquippedTrait',
        traitKeys: ['ApolloWeaponBoon'],
      },
    ],
    elementContributions: {
      Fire: 1,
    },
    usesBoonRarity: true,
    // TraitData.lua TraitRequirements.BlindChanceBoon.PriorityChance, read at UpgradeChoiceLogic.lua:870-871.
    linkedPriorityChance: 0.25,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'ApolloBlindBoon',
    label: 'Back Burner',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    eligibilityRequirements: [],
    linkedBoonRequirements: [
      {
        kind: 'anyEquippedTrait',
        traitKeys: ['ApolloCastBoon', 'ApolloSprintBoon', 'ApolloRetaliateBoon', 'BlindChanceBoon'],
      },
    ],
    elementContributions: {
      Fire: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'ApolloExCastBoon',
    label: 'Prominence Flare',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    eligibilityRequirements: [],
    linkedBoonRequirements: [
      {
        kind: 'anyEquippedTrait',
        traitKeys: [
          'AphroditeCastBoon',
          'ApolloCastBoon',
          'DemeterCastBoon',
          'HephaestusCastBoon',
          'HeraCastBoon',
          'HestiaCastBoon',
          'PoseidonCastBoon',
          'ZeusCastBoon',
          'AresCastBoon',
        ],
      },
    ],
    elementContributions: {
      Fire: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'ApolloCastAreaBoon',
    label: 'Super Nova',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    linkedBoonRequirements: [],
    eligibilityRequirements: [],
    elementContributions: {
      Air: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'DoubleStrikeChanceBoon',
    label: 'Extra Dose',
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic', 'Heroic'],
    eligibilityRequirements: [],
    linkedBoonRequirements: [
      {
        kind: 'anyEquippedTrait',
        traitKeys: [
          'AphroditeWeaponBoon',
          'ApolloWeaponBoon',
          'DemeterWeaponBoon',
          'HephaestusWeaponBoon',
          'HeraWeaponBoon',
          'HestiaWeaponBoon',
          'PoseidonWeaponBoon',
          'ZeusWeaponBoon',
          'AresWeaponBoon',
        ],
      },
    ],
    elementContributions: {
      Air: 1,
    },
    usesBoonRarity: true,
    blockStacking: false,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'ElementalRallyBoon',
    label: 'Self Healing',
    activationRequirement: { kind: 'elementMinimums', minimums: { Fire: 3 } },
    freshOfferRarities: ['Common', 'Rare', 'Epic'],
    equippedRarities: ['Common', 'Rare', 'Epic'],
    linkedBoonRequirements: [],
    // Infusions need the WorldUpgradeElementalBoons incantation.
    eligibilityRequirements: [
      { kind: 'routeKeyNot', routeKey: 'FreshFile' },
      {
        kind: 'elementCount',
        element: 'Fire',
        minimum: 2,
      },
    ],
    elementContributions: {},
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: true,
    excludeFromRarityCount: true,
    // Source InheritFrom UnityTrait.
    unityTrait: true,
  },
  {
    key: 'DoubleExManaBoon',
    label: 'Exceptional Talent',
    shortLabel: 'Exceptional',
    freshOfferRarities: ['Legendary'],
    equippedRarities: ['Legendary'],
    eligibilityRequirements: [],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['ApolloWeaponBoon', 'ApolloSpecialBoon'],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['ApolloCastBoon', 'ApolloSprintBoon', 'ApolloManaBoon'],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'DoubleStrikeChanceBoon',
              'ApolloCastAreaBoon',
              'ApolloBlindBoon',
              'ApolloExCastBoon',
            ],
          },
        ],
      },
    ],
    elementContributions: {
      Fire: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'ApolloSecondStageCastBoon',
    label: 'Glorious Disaster',
    freshOfferRarities: ['Duo'],
    equippedRarities: ['Duo'],
    eligibilityRequirements: [],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['ApolloExCastBoon'],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['ZeusWeaponBoon', 'ZeusSpecialBoon', 'ZeusCastBoon', 'ZeusSprintBoon'],
          },
        ],
      },
    ],
    elementContributions: {
      Aether: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'RaiseDeadBoon',
    label: 'Sun Worshiper',
    freshOfferRarities: ['Duo'],
    equippedRarities: ['Duo'],
    eligibilityRequirements: [{ kind: 'offerContext', context: 'devotionNoDuo', required: false }],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['HeraCastBoon', 'HeraSprintBoon', 'HeraManaBoon'],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['ApolloCastBoon', 'ApolloSprintBoon', 'ApolloManaBoon'],
          },
        ],
      },
    ],
    elementContributions: {
      Aether: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'PoseidonSplashSprintBoon',
    label: 'Beach Ball',
    freshOfferRarities: ['Duo'],
    equippedRarities: ['Duo'],
    eligibilityRequirements: [{ kind: 'offerContext', context: 'devotionNoDuo', required: false }],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'ApolloWeaponBoon',
              'ApolloSpecialBoon',
              'ApolloCastBoon',
              'ApolloSprintBoon',
              'ApolloManaBoon',
            ],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'PoseidonWeaponBoon',
              'PoseidonSpecialBoon',
              'PoseidonCastBoon',
              'PoseidonSprintBoon',
              'PoseidonManaBoon',
            ],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['ApolloSprintBoon', 'PoseidonSprintBoon'],
          },
        ],
      },
    ],
    elementContributions: {
      Aether: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'StormSpawnBoon',
    label: 'Tropical Cyclone',
    freshOfferRarities: ['Duo'],
    equippedRarities: ['Duo'],
    eligibilityRequirements: [{ kind: 'offerContext', context: 'devotionNoDuo', required: false }],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'ApolloWeaponBoon',
              'ApolloSpecialBoon',
              'ApolloCastBoon',
              'ApolloSprintBoon',
              'ApolloManaBoon',
            ],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['DemeterSprintBoon', 'CastNovaBoon'],
          },
        ],
      },
    ],
    elementContributions: {
      Aether: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'CoverRegenerationBoon',
    label: 'Warm Breeze',
    freshOfferRarities: ['Duo'],
    equippedRarities: ['Duo'],
    eligibilityRequirements: [{ kind: 'offerContext', context: 'devotionNoDuo', required: false }],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'ApolloCastBoon',
              'ApolloSprintBoon',
              'ApolloRetaliateBoon',
              'BlindChanceBoon',
            ],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'HestiaWeaponBoon',
              'HestiaSpecialBoon',
              'HestiaCastBoon',
              'HestiaSprintBoon',
              'HestiaManaBoon',
            ],
          },
        ],
      },
    ],
    elementContributions: {
      Aether: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'BlindClearBoon',
    label: 'Rude Awakening',
    freshOfferRarities: ['Duo'],
    equippedRarities: ['Duo'],
    eligibilityRequirements: [{ kind: 'offerContext', context: 'devotionNoDuo', required: false }],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: ['HephaestusWeaponBoon', 'HephaestusSpecialBoon', 'HephaestusSprintBoon'],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'ApolloCastBoon',
              'ApolloSprintBoon',
              'ApolloRetaliateBoon',
              'BlindChanceBoon',
            ],
          },
        ],
      },
    ],
    elementContributions: {
      Aether: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
  {
    key: 'DoubleSwordBoon',
    label: 'Cutting Edge',
    freshOfferRarities: ['Duo'],
    equippedRarities: ['Duo'],
    eligibilityRequirements: [{ kind: 'offerContext', context: 'devotionNoDuo', required: false }],
    linkedBoonRequirements: [
      {
        kind: 'all',
        requirements: [
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'AresCastBoon',
              'AresSprintBoon',
              'OmegaDelayedDamageBoon',
              'RendBloodDropBoon',
            ],
          },
          {
            kind: 'anyEquippedTrait',
            traitKeys: [
              'ApolloWeaponBoon',
              'ApolloSpecialBoon',
              'ApolloCastBoon',
              'ApolloSprintBoon',
              'ApolloManaBoon',
            ],
          },
        ],
      },
    ],
    elementContributions: {
      Aether: 1,
    },
    usesBoonRarity: true,
    blockStacking: true,
    blockInRunRarify: false,
    excludeFromRarityCount: false,
  },
] as const satisfies readonly RawTraitDeclaration[];

export const apolloGiver = {
  key: 'Apollo',
  screenReroll: true,
  label: 'Apollo',
  providerKind: 'olympian',
  shopAwareGodTrait: true,
  callingCardMenu: true,
  denialParticipates: true,
  priorityTraitKeys: [
    'ApolloWeaponBoon',
    'ApolloSpecialBoon',
    'ApolloCastBoon',
    'ApolloSprintBoon',
    'ApolloManaBoon',
  ],
  traitKeys: [
    'ApolloWeaponBoon',
    'ApolloSpecialBoon',
    'ApolloCastBoon',
    'ApolloSprintBoon',
    'ApolloManaBoon',
    'ApolloRetaliateBoon',
    'PerfectDamageBonusBoon',
    'BlindChanceBoon',
    'ApolloBlindBoon',
    'ApolloExCastBoon',
    'ApolloCastAreaBoon',
    'DoubleStrikeChanceBoon',
    'ElementalRallyBoon',
    'DoubleExManaBoon',
    'ApolloSecondStageCastBoon',
    'RaiseDeadBoon',
    'PoseidonSplashSprintBoon',
    'StormSpawnBoon',
    'ManaBurstCountBoon',
    'CoverRegenerationBoon',
    'BlindClearBoon',
    'DoubleSwordBoon',
  ],
  rarityPolicy: {
    kind: 'selectable',
    rarities: ['Common', 'Rare', 'Epic'],
  },
} as const satisfies RawTraitGiverDeclaration;
