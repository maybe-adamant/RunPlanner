import type { GuideIconCatalog } from '@run-planner/engine/catalog-schema';

// The room guide's icons are the GUI textures the planner's art comes from; a
// Big or Triple variant shows its base item. Heights count pixels above 25% alpha.

/** By reward type; a god's reward type also stands for its boons, Trials and Hermes or Chaos rewards. */
export const rewardTypeGuideIcons = {
  AphroditeUpgrade: {
    texture: 'Items\\Loot\\Boon\\AphroditeIconSpin\\AphroditeIconSpin0032',
    visibleHeight: 92,
  },
  ApolloUpgrade: {
    texture: 'Items\\Loot\\Boon\\ApolloIconSpin\\ApolloIconSpin0032',
    visibleHeight: 90,
  },
  AresUpgrade: { texture: 'Items\\Loot\\Boon\\AresIconSpin\\AresIconSpin0032', visibleHeight: 84 },
  DemeterUpgrade: {
    texture: 'Items\\Loot\\Boon\\DemeterIconSpin\\DemeterIconSpin0032',
    visibleHeight: 64,
  },
  HephaestusUpgrade: {
    texture: 'Items\\Loot\\Boon\\HephaestusIconSpin\\HephaestusIconSpin0032',
    visibleHeight: 71,
  },
  HeraUpgrade: { texture: 'Items\\Loot\\Boon\\HeraIconSpin\\HeraIconSpin0032', visibleHeight: 77 },
  HestiaUpgrade: {
    texture: 'Items\\Loot\\Boon\\HestiaIconSpin\\HestiaIconSpin0032',
    visibleHeight: 83,
  },
  PoseidonUpgrade: {
    texture: 'Items\\Loot\\Boon\\PoseidonIconSpin\\PoseidonIconSpin0032',
    visibleHeight: 77,
  },
  ZeusUpgrade: { texture: 'Items\\Loot\\Boon\\ZeusIconSpin\\ZeusIconSpin0032', visibleHeight: 81 },
  HermesUpgrade: {
    texture: 'Items\\Loot\\Boon\\HermesIconSpin\\HermesIconSpin0032',
    visibleHeight: 70,
  },
  StackUpgrade: { texture: 'Items\\Loot\\StackUpgrade', visibleHeight: 130 },
  StackUpgradeBig: { texture: 'Items\\Loot\\StackUpgrade', visibleHeight: 130 },
  StackUpgradeTriple: { texture: 'Items\\Loot\\StackUpgrade', visibleHeight: 130 },
  WeaponUpgrade: { texture: 'Items\\Loot\\WeaponUpgrade_Preview', visibleHeight: 170 },
  SpellDrop: { texture: 'Items\\Loot\\SpellDrop_Preview', visibleHeight: 81 },
  MaxHealthDrop: { texture: 'Items\\Loot\\MaxHealthDrop_Preview', visibleHeight: 178 },
  MaxHealthDropBig: { texture: 'Items\\Loot\\MaxHealthDrop_Preview', visibleHeight: 178 },
  MaxHealthDropSmall: { texture: 'Items\\Loot\\MaxHealthDrop_Preview', visibleHeight: 178 },
  EmptyMaxHealthSmallDrop: { texture: 'Items\\Loot\\EmptyMaxHealth', visibleHeight: 131 },
  EmptyMaxHealthDrop: { texture: 'Items\\Loot\\EmptyMaxHealth', visibleHeight: 131 },
  MaxManaDrop: { texture: 'Items\\Loot\\MaxManaDrop', visibleHeight: 200 },
  MaxManaDropBig: { texture: 'Items\\Loot\\MaxManaDrop', visibleHeight: 200 },
  MaxManaDropSmall: { texture: 'Items\\Loot\\MaxManaDrop', visibleHeight: 200 },
  Currency: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200 },
  RoomMoneyDrop: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200 },
  RoomMoneySmallDrop: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200 },
  RoomMoneyTripleDrop: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200 },
  RoomMoneyTinyDrop: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200 },
  Money: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200 },
  TalentDrop: { texture: 'Items\\Loot\\TalentDrop\\TalentDrop_Text', visibleHeight: 65 },
  TalentBigDrop: { texture: 'Items\\Loot\\TalentDrop\\TalentDrop_Text', visibleHeight: 65 },
  MinorTalentDrop: { texture: 'Items\\Loot\\TalentDrop\\TalentDrop_Text', visibleHeight: 65 },
  RoomRewardHealDrop: { texture: 'Items\\Loot\\HealthItem01', visibleHeight: 119 },
  HealDrop: { texture: 'Items\\Loot\\HealthItem01', visibleHeight: 119 },
  HealDropMinor: { texture: 'Items\\Loot\\HealthItem01', visibleHeight: 119 },
  HealBigDrop: { texture: 'Items\\Loot\\HealthItem01', visibleHeight: 119 },
  RoomRewardConsolationPrize: { texture: 'Items\\Loot\\Onion', visibleHeight: 245 },
  ArmorBoost: { texture: 'Items\\Loot\\ArmorBoost', visibleHeight: 172 },
  ArmorBigBoost: { texture: 'Items\\Loot\\ArmorBoost', visibleHeight: 172 },
  AirBoost: { texture: 'Items\\Loot\\EssenceAir', visibleHeight: 82 },
  EarthBoost: { texture: 'Items\\Loot\\EssenceEarth', visibleHeight: 76 },
  FireBoost: { texture: 'Items\\Loot\\EssenceFire', visibleHeight: 85 },
  WaterBoost: { texture: 'Items\\Loot\\EssenceWater', visibleHeight: 83 },
  ElementalBoost: { texture: 'Items\\Loot\\ElementalEssence', visibleHeight: 110 },
  StoreRewardRandomStack: { texture: 'Items\\Loot\\PomSlice', visibleHeight: 116 },
  LastStandDrop: { texture: 'Items\\Loot\\KissofStyx', visibleHeight: 144 },
  RerollDrop: { texture: 'Items\\Loot\\ReRoll', visibleHeight: 187 },
  ChaosWeaponUpgrade: {
    texture: 'Items\\Loot\\ChaosWeaponUpgrade\\ChaosWeaponUpgrade0033',
    visibleHeight: 125,
  },
  InfernalContractBoon: {
    texture: 'GUI\\Screens\\BoonIcons\\Trait_InfernalContract',
    visibleHeight: 86,
  },
  TrialUpgrade: {
    texture: 'Items\\Loot\\Boon\\ChaosIconSpin\\ChaosIconSpin0032',
    visibleHeight: 76,
  },
  GiftDrop: { texture: 'Items\\Resources\\Other\\GiftDrop', visibleHeight: 193 },
  MetaCurrencyDrop: { texture: 'Items\\Resources\\Common\\MetaCurrency', visibleHeight: 170 },
  MetaCurrencyBigDrop: { texture: 'Items\\Resources\\Common\\MetaCurrency', visibleHeight: 170 },
  MetaCardPointsCommonDrop: {
    texture: 'Items\\Resources\\Common\\MetaCardPointsCommon',
    visibleHeight: 162,
  },
  MetaCardPointsCommonBigDrop: {
    texture: 'Items\\Resources\\Common\\MetaCardPointsCommon',
    visibleHeight: 162,
  },
  MemPointsCommonDrop: { texture: 'Items\\Resources\\Common\\MemPointsCommon', visibleHeight: 201 },
  WeaponPointsRareDrop: {
    texture: 'Items\\Resources\\Other\\WeaponPointsRare\\WeaponPointsRare0005',
    visibleHeight: 94,
  },
  CardUpgradePointsDrop: {
    texture: 'Items\\Resources\\Other\\CardUpgradePoints\\CardUpgradePoints0035',
    visibleHeight: 97,
  },
  CharonPointsDrop: { texture: 'Items\\Resources\\Other\\CharonPoints', visibleHeight: 193 },
  Boon: { texture: 'GUI\\Icons\\Boon', visibleHeight: 70 },
  // A Trial always shows its two gods.
  Devotion: null,
  RandomLoot: { texture: 'GUI\\Icons\\Boon', visibleHeight: 70 },
  BlindBoxLoot: { texture: 'Items\\Loot\\WrappedBoon', visibleHeight: 91 },
  WeaponUpgradeDrop: { texture: 'Items\\Loot\\WeaponUpgrade_Preview', visibleHeight: 170 },
  ShopHermesUpgrade: {
    texture: 'Items\\Loot\\Boon\\HermesIconSpin\\HermesIconSpin0032',
    visibleHeight: 70,
  },
  Story: { texture: 'Items\\Loot\\PreviewOnly\\Story', visibleHeight: 150 },
  Shop: { texture: 'Items\\Loot\\PreviewOnly\\Shop', visibleHeight: 214 },
  ClockworkGoal: null,
} as const satisfies GuideIconCatalog['rewardTypes'];

/** By Stygian Well shop option: the Well's own item icons. */
export const stygianWellItemGuideIcons = {
  ArmorBoostStore: { texture: 'GUI\\Screens\\ShopIcons\\Shop_51', visibleHeight: 140 },
  DamageSelfDrop: { texture: 'GUI\\Screens\\ShopIcons\\Shop_27', visibleHeight: 133 },
  HealDropRange: { texture: 'GUI\\Screens\\ShopIcons\\Shop_29', visibleHeight: 133 },
  EmptyMaxHealthShopItem: { texture: 'GUI\\Screens\\ShopIcons\\Shop_28', visibleHeight: 133 },
  FirstHitHealTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_47', visibleHeight: 136 },
  TemporaryDoorHealTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_33', visibleHeight: 136 },
  TemporaryHealExpirationTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_44', visibleHeight: 133 },
  LastStandShopItem: { texture: 'GUI\\Screens\\ShopIcons\\Shop_30', visibleHeight: 138 },
  TemporaryImprovedSecondaryTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_35',
    visibleHeight: 133,
  },
  TemporaryImprovedCastTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_34', visibleHeight: 134 },
  TemporaryMoveSpeedTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_36', visibleHeight: 133 },
  TemporaryBoonRarityTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_32', visibleHeight: 133 },
  TemporaryImprovedExTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_46', visibleHeight: 133 },
  TemporaryImprovedDefenseTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_45',
    visibleHeight: 133,
  },
  TemporaryDiscountTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_42', visibleHeight: 133 },
  TemporaryForcedSecretDoorTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_43',
    visibleHeight: 133,
  },
  TemporaryEmptySlotDamageTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_50',
    visibleHeight: 133,
  },
  ExtendedShopTrait: { texture: 'GUI\\Screens\\ShopIcons\\Shop_37', visibleHeight: 133 },
  MetaCurrencyRange: { texture: 'GUI\\Screens\\ShopIcons\\Shop_40', visibleHeight: 133 },
  MetaCardPointsCommonRange: { texture: 'GUI\\Screens\\ShopIcons\\Shop_39', visibleHeight: 135 },
  MemPointsCommonRange: { texture: 'GUI\\Screens\\ShopIcons\\Shop_38', visibleHeight: 133 },
  SeedMysteryRange: { texture: 'GUI\\Screens\\ShopIcons\\Shop_41', visibleHeight: 136 },
  RandomStoreItem: { texture: 'GUI\\Screens\\ShopIcons\\Shop_31', visibleHeight: 133 },
  LimitedManaRegenDrop: { texture: 'GUI\\Screens\\ShopIcons\\Shop_48', visibleHeight: 133 },
  LimitedSwapTraitDrop: { texture: 'GUI\\Screens\\ShopIcons\\Shop_49', visibleHeight: 136 },
} as const satisfies GuideIconCatalog['stygianWellItems'];

/**
 * The room guide drops reward names, so a variant drawn with its base item's
 * icon carries a mark after it: `x2` a Big item, `x3` a Triple one, `-` a
 * smaller one, and `+` Big Path of Stars.
 */
export const rewardTypeGuideMarks: Readonly<Record<string, string>> = {
  StackUpgradeBig: 'x2',
  MaxHealthDropBig: 'x2',
  MaxManaDropBig: 'x2',
  HealBigDrop: 'x2',
  ArmorBigBoost: 'x2',
  MetaCurrencyBigDrop: 'x2',
  MetaCardPointsCommonBigDrop: 'x2',
  StackUpgradeTriple: 'x3',
  RoomMoneyTripleDrop: 'x3',
  TalentBigDrop: '+',
  MinorTalentDrop: '-',
  MaxHealthDropSmall: '-',
  EmptyMaxHealthSmallDrop: '-',
  MaxManaDropSmall: '-',
  RoomMoneySmallDrop: '-',
  RoomMoneyTinyDrop: '-',
  HealDropMinor: '-',
};
