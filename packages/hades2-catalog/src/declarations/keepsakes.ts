import type { GuideIconCatalog } from '@run-planner/engine/catalog-schema';

import type { RawKeepsakeDeclaration } from './keepsakes-types';

/** Ordinary rack inventory; player selection remains fixed at rank III. */
export const keepsakes: readonly RawKeepsakeDeclaration[] = [
  {
    key: 'ManaOverTimeRefundKeepsake',
    label: 'Silver Wheel',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'maxManaGrant', schedule: 'oneShotAfterUnequipped' },
    },
    // KeepsakeAddMaxMana: Amount 50 x rarity 1, 1.5, 2, 3; each loot equip adds its own
    // grant, and Cherished Heirloom raises the equipped one's.
    effect: {
      kind: 'maxManaGrant',
      maxManaByRank: { Common: 50, Rare: 75, Epic: 100, Heroic: 150 },
    },
  },
  {
    key: 'BossPreDamageKeepsake',
    label: 'Knuckle Bones',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'ReincarnationKeepsake',
    label: 'Luckier Tooth',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'DoorHealReserveKeepsake',
    label: 'Ghost Onion',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'DeathVengeanceKeepsake',
    label: 'Evil Eye',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'BonusMoneyKeepsake',
    label: 'Gold Purse',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    // TraitData_Keepsake.lua:683-715 BonusMoney 100 x rank 1, 1.25, 1.5, 2.
    goldByRank: { Common: 100, Rare: 125, Epic: 150, Heroic: 200 },
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'BlockDeathKeepsake',
    label: 'Engraved Pin',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'EscalatingKeepsake',
    label: 'Discordant Bell',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: { availability: 'excluded' },
    // GrowthPerRoom 0.005 x rarity 1/1.5/2/3, rounded to three places.
    effect: {
      kind: 'discordantBell',
      initialMultiplier: 1,
      growthPerEncounterByRank: { Common: 0.005, Rare: 0.008, Epic: 0.01, Heroic: 0.015 },
    },
  },
  {
    key: 'TimedBuffKeepsake',
    label: 'Metallic Droplet',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'LowHealthCritKeepsake',
    label: 'White Antler',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'maxHealthCap', schedule: 'oneShotAfterUnequipped' },
    },
    // CapMaxHealth 30 at every rank, cleared by the first Boss end while active.
    effect: { kind: 'maxHealthCap', maxHealth: 30 },
  },
  {
    key: 'SpellTalentKeepsake',
    label: 'Moon Beam',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'moonBeam', schedule: 'oneShotAfterUnequipped' },
    },
    effect: {
      kind: 'moonBeam',
      pathPointsByRank: { Common: 3, Rare: 4, Epic: 5, Heroic: 7 },
      priorityRewardTypes: ['SpellDrop', 'TalentDrop', 'TalentBigDrop'],
    },
  },
  {
    key: 'ForceZeusBoonKeepsake',
    label: 'Cloud Bangle',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Zeus',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForceHeraBoonKeepsake',
    label: 'Iridescent Fan',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Hera',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForcePoseidonBoonKeepsake',
    label: 'Vivid Sea',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Poseidon',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForceDemeterBoonKeepsake',
    label: 'Barley Sheaf',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Demeter',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForceApolloBoonKeepsake',
    label: 'Harmonic Photon',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Apollo',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForceAphroditeBoonKeepsake',
    label: 'Beautiful Mirror',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Aphrodite',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForceHephaestusBoonKeepsake',
    label: 'Adamant Shard',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Hephaestus',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForceHestiaBoonKeepsake',
    label: 'Everlasting Ember',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Hestia',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'ForceAresBoonKeepsake',
    label: 'Sword Hilt',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'olympianRewardPressure', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'olympianRewardPressure',
      priorityRewardType: 'Boon',
      providerKey: 'Ares',
      providerForceUses: 1,
      providerRarificationUses: 1,
      maximumSourceRarityLevelByRank: { Common: 1, Rare: 2, Epic: 3 },
    },
  },
  {
    key: 'AthenaEncounterKeepsake',
    label: 'Gorgon Amulet',
    rank: 'Epic',
    fatedDisposition: 'opposing',
    echoGift: { availability: 'excluded' },
    effect: {
      kind: 'gorgonAmulet',
      uses: 1,
      minimumBiomeDepth: 2,
      providerKey: 'Athena',
      rarityLevelByRank: { Common: 1, Rare: 2, Epic: 3, Heroic: 4 },
      naturalEncounterKey: 'AthenaCombatP',
    },
  },
  {
    key: 'SkipEncounterKeepsake',
    label: 'Fig Leaf',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: { availability: 'eligible', effect: { kind: 'figLeaf', schedule: 'oneShot' } },
    effect: { kind: 'figLeaf', biomeUsesByRank: { Common: 1, Rare: 2, Epic: 3, Heroic: 4 } },
  },
  {
    key: 'ArmorGainKeepsake',
    label: 'Silken Sash',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'silkenSash', schedule: 'oneShotAfterUnequipped' },
    },
    // CostumeArmor BaseAmount 30 at every rank; DoorArmor 2 scaled by rarity 1/1.5/2/3.
    effect: {
      kind: 'silkenSash',
      baseArmor: 30,
      doorArmorByRank: { Common: 2, Rare: 3, Epic: 4, Heroic: 6 },
    },
  },
  {
    key: 'FountainRarityKeepsake',
    label: 'Aromatic Phial',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: { availability: 'excluded' },
    effect: {
      kind: 'fountainRarity',
      uses: 1,
      targetRarityLevelByRank: { Common: 2, Rare: 3, Epic: 4 },
      sourceMaxRarityLevel: 1,
    },
  },
  {
    key: 'UnpickedBoonKeepsake',
    label: 'Concave Stone',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: { availability: 'eligible', effect: { kind: 'concaveStone', schedule: 'oneShot' } },
    effect: {
      kind: 'concaveStone',
      uses: 1,
      procSupportByRank: { Common: 25, Rare: 50, Epic: 75, Heroic: 100 },
    },
  },
  {
    key: 'DecayingBoostKeepsake',
    label: 'Lion Fang',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'lionFang', schedule: 'oneShotAfterUnequipped' },
    },
    // Multiplier source 2 scaled by rarity 0.3/0.4/0.5/0.7, then -0.05 per encounter down to 1.
    effect: {
      kind: 'lionFang',
      initialMultiplierByRank: { Common: 1.3, Rare: 1.4, Epic: 1.5, Heroic: 1.7 },
      decayPerEncounter: 0.05,
      expiredMultiplier: 1,
    },
  },
  {
    key: 'DamagedDamageBoostKeepsake',
    label: 'Blackened Fleece',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'modeledNeutral', schedule: 'noModeledEffect' },
    },
  },
  {
    key: 'BossMetaUpgradeKeepsake',
    label: 'Crystal Figurine',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'crystalFigurine', schedule: 'everyBiome' },
    },
    effect: {
      kind: 'crystalFigurine',
      uses: 1,
      requestedCards: 2,
      rarityLevelByRank: { Common: 1, Rare: 2, Epic: 3, Heroic: 4 },
    },
  },
  {
    key: 'TempHammerKeepsake',
    label: 'Experimental Hammer',
    shortLabel: 'Exp. Hammer',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'experimentalHammer', schedule: 'oneShotAfterUnequipped' },
    },
    effect: {
      kind: 'experimentalHammer',
      giverKey: 'WeaponUpgrade',
      qualifyingEncounterUsesByRank: { Common: 10, Rare: 15, Epic: 20, Heroic: 30 },
    },
  },
  {
    key: 'HadesAndPersephoneKeepsake',
    label: 'Jeweled Pom',
    rank: 'Epic',
    fatedDisposition: 'enabling',
    echoGift: { availability: 'excluded' },
    effect: {
      kind: 'jeweledPom',
      giverKey: 'Hades',
      subsequentEligibleTraitLevelsByRank: { Common: 1, Rare: 2, Epic: 3, Heroic: 4 },
    },
  },
  {
    key: 'RarifyKeepsake',
    label: 'Calling Card',
    rank: 'Epic',
    fatedDisposition: 'enabling',
    echoGift: { availability: 'eligible', effect: { kind: 'callingCard', schedule: 'everyBiome' } },
    effect: {
      kind: 'callingCard',
      rarificationChargesByRank: { Common: 2, Rare: 4, Epic: 6, Heroic: 8 },
    },
  },
  {
    key: 'GoldifyKeepsake',
    label: 'Time Piece',
    rank: 'Epic',
    fatedDisposition: 'enabling',
    echoGift: { availability: 'eligible', effect: { kind: 'timePiece', schedule: 'everyBiome' } },
    effect: {
      kind: 'timePiece',
      conversionChargesByRank: { Common: 2, Rare: 3, Epic: 4, Heroic: 5 },
      // PowersLogic.lua:6745 adds 150 for AddBoostedAnimation, which CreateLoot sets in a
      // room with BoonRaritiesOverride (RoomLogic.lua:2145-2147, 2266).
      boostedConversionBonus: 150,
    },
  },
  {
    key: 'RandomBlessingKeepsake',
    label: 'Transcendent Embryo',
    shortLabel: 'Embryo',
    rank: 'Epic',
    fatedDisposition: 'neutral',
    echoGift: {
      availability: 'eligible',
      effect: { kind: 'transcendentEmbryo', schedule: 'oneShot' },
    },
    effect: {
      kind: 'transcendentEmbryo',
      source: 'Chaos',
      interval: 8,
      blessingRarityByRank: { Common: 'Common', Rare: 'Rare', Epic: 'Epic', Heroic: 'Heroic' },
    },
  },
];

/** The room guide's icon of each keepsake: its rack art; heights and widths count pixels above 25% alpha. */
export const keepsakeGuideIcons = {
  ManaOverTimeRefundKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_27',
    visibleHeight: 137,
    visibleWidth: 146,
  },
  BossPreDamageKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_28',
    visibleHeight: 142,
    visibleWidth: 144,
  },
  ReincarnationKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_29',
    visibleHeight: 144,
    visibleWidth: 119,
  },
  DoorHealReserveKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_30',
    visibleHeight: 146,
    visibleWidth: 139,
  },
  DeathVengeanceKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_31',
    visibleHeight: 146,
    visibleWidth: 142,
  },
  BonusMoneyKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_34',
    visibleHeight: 142,
    visibleWidth: 145,
  },
  BlockDeathKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_32',
    visibleHeight: 145,
    visibleWidth: 145,
  },
  EscalatingKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_33',
    visibleHeight: 143,
    visibleWidth: 137,
  },
  TimedBuffKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_43',
    visibleHeight: 144,
    visibleWidth: 142,
  },
  LowHealthCritKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_44',
    visibleHeight: 146,
    visibleWidth: 137,
  },
  SpellTalentKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_45',
    visibleHeight: 141,
    visibleWidth: 142,
  },
  ForceZeusBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_46',
    visibleHeight: 139,
    visibleWidth: 138,
  },
  ForceHeraBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_47',
    visibleHeight: 144,
    visibleWidth: 146,
  },
  ForcePoseidonBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_48',
    visibleHeight: 144,
    visibleWidth: 144,
  },
  ForceDemeterBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_49',
    visibleHeight: 146,
    visibleWidth: 137,
  },
  ForceApolloBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_50',
    visibleHeight: 145,
    visibleWidth: 145,
  },
  ForceAphroditeBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_51',
    visibleHeight: 146,
    visibleWidth: 145,
  },
  ForceHephaestusBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_52',
    visibleHeight: 145,
    visibleWidth: 130,
  },
  ForceHestiaBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_53',
    visibleHeight: 145,
    visibleWidth: 137,
  },
  ForceAresBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_56',
    visibleHeight: 150,
    visibleWidth: 145,
  },
  AthenaEncounterKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_54',
    visibleHeight: 145,
    visibleWidth: 149,
  },
  SkipEncounterKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_55',
    visibleHeight: 146,
    visibleWidth: 146,
  },
  ArmorGainKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_38',
    visibleHeight: 146,
    visibleWidth: 143,
  },
  FountainRarityKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_39',
    visibleHeight: 145,
    visibleWidth: 143,
  },
  UnpickedBoonKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_40',
    visibleHeight: 133,
    visibleWidth: 143,
  },
  DecayingBoostKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_35',
    visibleHeight: 142,
    visibleWidth: 145,
  },
  DamagedDamageBoostKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_36',
    visibleHeight: 146,
    visibleWidth: 142,
  },
  BossMetaUpgradeKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_37',
    visibleHeight: 130,
    visibleWidth: 145,
  },
  TempHammerKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_41',
    visibleHeight: 146,
    visibleWidth: 116,
  },
  HadesAndPersephoneKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_58',
    visibleHeight: 149,
    visibleWidth: 145,
  },
  RarifyKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_57',
    visibleHeight: 134,
    visibleWidth: 146,
  },
  GoldifyKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_59',
    visibleHeight: 150,
    visibleWidth: 141,
  },
  RandomBlessingKeepsake: {
    texture: 'GUI\\Screens\\AwardMenu\\Keepsake_42',
    visibleHeight: 141,
    visibleWidth: 143,
  },
} as const satisfies GuideIconCatalog['keepsakes'];
