import type { GuideIconCatalog } from '@run-planner/engine/catalog-schema';

// The room guide's icons are the GUI textures the planner's art comes from; a
// Big or Triple variant shows its base item. Heights and widths count pixels above 25% alpha.

/** By reward type; a god's reward type also stands for its boons, Trials and Hermes or Chaos rewards. */
export const rewardTypeGuideIcons = {
  AphroditeUpgrade: {
    texture: 'Items\\Loot\\Boon\\AphroditeIconSpin\\AphroditeIconSpin0032',
    visibleHeight: 92,
    visibleWidth: 87,
  },
  ApolloUpgrade: {
    texture: 'Items\\Loot\\Boon\\ApolloIconSpin\\ApolloIconSpin0032',
    visibleHeight: 90,
    visibleWidth: 82,
  },
  AresUpgrade: {
    texture: 'Items\\Loot\\Boon\\AresIconSpin\\AresIconSpin0032',
    visibleHeight: 84,
    visibleWidth: 57,
  },
  DemeterUpgrade: {
    texture: 'Items\\Loot\\Boon\\DemeterIconSpin\\DemeterIconSpin0032',
    visibleHeight: 64,
    visibleWidth: 62,
  },
  HephaestusUpgrade: {
    texture: 'Items\\Loot\\Boon\\HephaestusIconSpin\\HephaestusIconSpin0032',
    visibleHeight: 71,
    visibleWidth: 80,
  },
  HeraUpgrade: {
    texture: 'Items\\Loot\\Boon\\HeraIconSpin\\HeraIconSpin0032',
    visibleHeight: 77,
    visibleWidth: 65,
  },
  HestiaUpgrade: {
    texture: 'Items\\Loot\\Boon\\HestiaIconSpin\\HestiaIconSpin0032',
    visibleHeight: 83,
    visibleWidth: 54,
  },
  PoseidonUpgrade: {
    texture: 'Items\\Loot\\Boon\\PoseidonIconSpin\\PoseidonIconSpin0032',
    visibleHeight: 77,
    visibleWidth: 49,
  },
  ZeusUpgrade: {
    texture: 'Items\\Loot\\Boon\\ZeusIconSpin\\ZeusIconSpin0032',
    visibleHeight: 81,
    visibleWidth: 46,
  },
  HermesUpgrade: {
    texture: 'Items\\Loot\\Boon\\HermesIconSpin\\HermesIconSpin0032',
    visibleHeight: 70,
    visibleWidth: 61,
  },
  StackUpgrade: { texture: 'Items\\Loot\\StackUpgrade', visibleHeight: 130, visibleWidth: 118 },
  StackUpgradeBig: { texture: 'Items\\Loot\\StackUpgrade', visibleHeight: 130, visibleWidth: 118 },
  StackUpgradeTriple: {
    texture: 'Items\\Loot\\StackUpgrade',
    visibleHeight: 130,
    visibleWidth: 118,
  },
  WeaponUpgrade: {
    texture: 'Items\\Loot\\WeaponUpgrade_Preview',
    visibleHeight: 170,
    visibleWidth: 173,
  },
  SpellDrop: { texture: 'Items\\Loot\\SpellDrop_Preview', visibleHeight: 81, visibleWidth: 74 },
  MaxHealthDrop: {
    texture: 'Items\\Loot\\MaxHealthDrop_Preview',
    visibleHeight: 178,
    visibleWidth: 175,
  },
  MaxHealthDropBig: {
    texture: 'Items\\Loot\\MaxHealthDrop_Preview',
    visibleHeight: 178,
    visibleWidth: 175,
  },
  MaxHealthDropSmall: {
    texture: 'Items\\Loot\\MaxHealthDrop_Preview',
    visibleHeight: 178,
    visibleWidth: 175,
  },
  EmptyMaxHealthSmallDrop: {
    texture: 'Items\\Loot\\EmptyMaxHealth',
    visibleHeight: 131,
    visibleWidth: 128,
  },
  EmptyMaxHealthDrop: {
    texture: 'Items\\Loot\\EmptyMaxHealth',
    visibleHeight: 131,
    visibleWidth: 128,
  },
  MaxManaDrop: { texture: 'Items\\Loot\\MaxManaDrop', visibleHeight: 200, visibleWidth: 159 },
  MaxManaDropBig: { texture: 'Items\\Loot\\MaxManaDrop', visibleHeight: 200, visibleWidth: 159 },
  MaxManaDropSmall: { texture: 'Items\\Loot\\MaxManaDrop', visibleHeight: 200, visibleWidth: 159 },
  Currency: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200, visibleWidth: 159 },
  RoomMoneyDrop: {
    texture: 'Items\\Loot\\MoneyDrop_Preview',
    visibleHeight: 200,
    visibleWidth: 159,
  },
  RoomMoneySmallDrop: {
    texture: 'Items\\Loot\\MoneyDrop_Preview',
    visibleHeight: 200,
    visibleWidth: 159,
  },
  RoomMoneyTripleDrop: {
    texture: 'Items\\Loot\\MoneyDrop_Preview',
    visibleHeight: 200,
    visibleWidth: 159,
  },
  RoomMoneyTinyDrop: {
    texture: 'Items\\Loot\\MoneyDrop_Preview',
    visibleHeight: 200,
    visibleWidth: 159,
  },
  Money: { texture: 'Items\\Loot\\MoneyDrop_Preview', visibleHeight: 200, visibleWidth: 159 },
  TalentDrop: {
    texture: 'Items\\Loot\\TalentDrop\\TalentDrop_Text',
    visibleHeight: 65,
    visibleWidth: 65,
  },
  TalentBigDrop: {
    texture: 'Items\\Loot\\TalentDrop\\TalentDrop_Text',
    visibleHeight: 65,
    visibleWidth: 65,
  },
  MinorTalentDrop: {
    texture: 'Items\\Loot\\TalentDrop\\TalentDrop_Text',
    visibleHeight: 65,
    visibleWidth: 65,
  },
  RoomRewardHealDrop: {
    texture: 'Items\\Loot\\HealthItem01',
    visibleHeight: 119,
    visibleWidth: 133,
  },
  HealDrop: { texture: 'Items\\Loot\\HealthItem01', visibleHeight: 119, visibleWidth: 133 },
  HealDropMinor: { texture: 'Items\\Loot\\HealthItem01', visibleHeight: 119, visibleWidth: 133 },
  HealBigDrop: { texture: 'Items\\Loot\\HealthItem01', visibleHeight: 119, visibleWidth: 133 },
  RoomRewardConsolationPrize: {
    texture: 'Items\\Loot\\Onion',
    visibleHeight: 245,
    visibleWidth: 488,
  },
  ArmorBoost: { texture: 'Items\\Loot\\ArmorBoost', visibleHeight: 172, visibleWidth: 176 },
  ArmorBigBoost: { texture: 'Items\\Loot\\ArmorBoost', visibleHeight: 172, visibleWidth: 176 },
  AirBoost: { texture: 'Items\\Loot\\EssenceAir', visibleHeight: 82, visibleWidth: 77 },
  EarthBoost: { texture: 'Items\\Loot\\EssenceEarth', visibleHeight: 76, visibleWidth: 82 },
  FireBoost: { texture: 'Items\\Loot\\EssenceFire', visibleHeight: 85, visibleWidth: 86 },
  WaterBoost: { texture: 'Items\\Loot\\EssenceWater', visibleHeight: 83, visibleWidth: 68 },
  ElementalBoost: {
    texture: 'Items\\Loot\\ElementalEssence',
    visibleHeight: 110,
    visibleWidth: 112,
  },
  StoreRewardRandomStack: {
    texture: 'Items\\Loot\\PomSlice',
    visibleHeight: 116,
    visibleWidth: 117,
  },
  LastStandDrop: { texture: 'Items\\Loot\\KissofStyx', visibleHeight: 144, visibleWidth: 127 },
  RerollDrop: { texture: 'Items\\Loot\\ReRoll', visibleHeight: 187, visibleWidth: 179 },
  ChaosWeaponUpgrade: {
    texture: 'Items\\Loot\\ChaosWeaponUpgrade\\ChaosWeaponUpgrade0033',
    visibleHeight: 125,
    visibleWidth: 137,
  },
  InfernalContractBoon: {
    texture: 'GUI\\Screens\\BoonIcons\\Trait_InfernalContract',
    visibleHeight: 86,
    visibleWidth: 87,
  },
  TrialUpgrade: {
    texture: 'Items\\Loot\\Boon\\ChaosIconSpin\\ChaosIconSpin0032',
    visibleHeight: 76,
    visibleWidth: 70,
  },
  GiftDrop: { texture: 'Items\\Resources\\Other\\GiftDrop', visibleHeight: 193, visibleWidth: 148 },
  MetaCurrencyDrop: {
    texture: 'Items\\Resources\\Common\\MetaCurrency',
    visibleHeight: 170,
    visibleWidth: 176,
  },
  MetaCurrencyBigDrop: {
    texture: 'Items\\Resources\\Common\\MetaCurrency',
    visibleHeight: 170,
    visibleWidth: 176,
  },
  MetaCardPointsCommonDrop: {
    texture: 'Items\\Resources\\Common\\MetaCardPointsCommon',
    visibleHeight: 162,
    visibleWidth: 161,
  },
  MetaCardPointsCommonBigDrop: {
    texture: 'Items\\Resources\\Common\\MetaCardPointsCommon',
    visibleHeight: 162,
    visibleWidth: 161,
  },
  MemPointsCommonDrop: {
    texture: 'Items\\Resources\\Common\\MemPointsCommon',
    visibleHeight: 201,
    visibleWidth: 151,
  },
  WeaponPointsRareDrop: {
    texture: 'Items\\Resources\\Other\\WeaponPointsRare\\WeaponPointsRare0005',
    visibleHeight: 94,
    visibleWidth: 79,
  },
  CardUpgradePointsDrop: {
    texture: 'Items\\Resources\\Other\\CardUpgradePoints\\CardUpgradePoints0035',
    visibleHeight: 97,
    visibleWidth: 98,
  },
  CharonPointsDrop: {
    texture: 'Items\\Resources\\Other\\CharonPoints',
    visibleHeight: 193,
    visibleWidth: 177,
  },
  Boon: { texture: 'GUI\\Icons\\Boon', visibleHeight: 70, visibleWidth: 68 },
  // A Trial always shows its two gods.
  Devotion: null,
  RandomLoot: { texture: 'GUI\\Icons\\Boon', visibleHeight: 70, visibleWidth: 68 },
  BlindBoxLoot: { texture: 'Items\\Loot\\WrappedBoon', visibleHeight: 91, visibleWidth: 68 },
  WeaponUpgradeDrop: {
    texture: 'Items\\Loot\\WeaponUpgrade_Preview',
    visibleHeight: 170,
    visibleWidth: 173,
  },
  ShopHermesUpgrade: {
    texture: 'Items\\Loot\\Boon\\HermesIconSpin\\HermesIconSpin0032',
    visibleHeight: 70,
    visibleWidth: 61,
  },
  Story: { texture: 'Items\\Loot\\PreviewOnly\\Story', visibleHeight: 150, visibleWidth: 111 },
  Shop: { texture: 'Items\\Loot\\PreviewOnly\\Shop', visibleHeight: 214, visibleWidth: 148 },
  ClockworkGoal: null,
} as const satisfies GuideIconCatalog['rewardTypes'];

/**
 * The door preview art of a door that shows no reward (`CreateDoorRewardPreview`):
 * the Story mark, the post-boss arrows, the Clockwork countdown by goals left,
 * and the Chaos gate and Contract door themselves.
 */
export const doorPreviewGuideIcons = {
  story: rewardTypeGuideIcons.Story,
  arrowAhead: {
    texture: 'Items\\Loot\\PreviewOnly\\PostBossAhead',
    visibleHeight: 183,
    visibleWidth: 301,
  },
  arrowUp: {
    texture: 'Items\\Loot\\PreviewOnly\\PostBossUp',
    visibleHeight: 365,
    visibleWidth: 218,
  },
  arrowDown: {
    texture: 'Items\\Loot\\PreviewOnly\\PostBossDown',
    visibleHeight: 374,
    visibleWidth: 222,
  },
  countdown0: {
    texture: 'Items\\Loot\\PreviewOnly\\ClockworkCountdown0',
    visibleHeight: 184,
    visibleWidth: 127,
  },
  countdown1: {
    texture: 'Items\\Loot\\PreviewOnly\\ClockworkCountdown1',
    visibleHeight: 169,
    visibleWidth: 55,
  },
  countdown2: {
    texture: 'Items\\Loot\\PreviewOnly\\ClockworkCountdown2',
    visibleHeight: 192,
    visibleWidth: 103,
  },
  countdown3: {
    texture: 'Items\\Loot\\PreviewOnly\\ClockworkCountdown3',
    visibleHeight: 197,
    visibleWidth: 134,
  },
  countdown4: {
    texture: 'Items\\Loot\\PreviewOnly\\ClockworkCountdown4',
    visibleHeight: 198,
    visibleWidth: 148,
  },
  countdown5: {
    texture: 'Items\\Loot\\PreviewOnly\\ClockworkCountdown5',
    visibleHeight: 178,
    visibleWidth: 91,
  },
  countdown6: {
    texture: 'Items\\Loot\\PreviewOnly\\ClockworkCountdown6',
    visibleHeight: 192,
    visibleWidth: 120,
  },
  chaosGate: {
    texture: 'Items\\Loot\\PreviewOnly\\ChaosGate',
    visibleHeight: 206,
    visibleWidth: 230,
  },
  zagreusContract: { texture: 'GUI\\Icons\\ZagContract', visibleHeight: 372, visibleWidth: 273 },
} as const satisfies GuideIconCatalog['doorPreviews'];

/** By Stygian Well shop option: the Well's own item icons. */
export const stygianWellItemGuideIcons = {
  ArmorBoostStore: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_51',
    visibleHeight: 140,
    visibleWidth: 130,
  },
  DamageSelfDrop: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_27',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  HealDropRange: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_29',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  EmptyMaxHealthShopItem: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_28',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  FirstHitHealTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_47',
    visibleHeight: 136,
    visibleWidth: 130,
  },
  TemporaryDoorHealTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_33',
    visibleHeight: 136,
    visibleWidth: 130,
  },
  TemporaryHealExpirationTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_44',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  LastStandShopItem: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_30',
    visibleHeight: 138,
    visibleWidth: 130,
  },
  TemporaryImprovedSecondaryTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_35',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  TemporaryImprovedCastTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_34',
    visibleHeight: 134,
    visibleWidth: 130,
  },
  TemporaryMoveSpeedTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_36',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  TemporaryBoonRarityTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_32',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  TemporaryImprovedExTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_46',
    visibleHeight: 133,
    visibleWidth: 131,
  },
  TemporaryImprovedDefenseTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_45',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  TemporaryDiscountTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_42',
    visibleHeight: 133,
    visibleWidth: 136,
  },
  TemporaryForcedSecretDoorTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_43',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  TemporaryEmptySlotDamageTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_50',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  ExtendedShopTrait: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_37',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  MetaCurrencyRange: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_40',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  MetaCardPointsCommonRange: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_39',
    visibleHeight: 135,
    visibleWidth: 130,
  },
  MemPointsCommonRange: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_38',
    visibleHeight: 133,
    visibleWidth: 130,
  },
  SeedMysteryRange: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_41',
    visibleHeight: 136,
    visibleWidth: 130,
  },
  RandomStoreItem: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_31',
    visibleHeight: 133,
    visibleWidth: 132,
  },
  LimitedManaRegenDrop: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_48',
    visibleHeight: 133,
    visibleWidth: 134,
  },
  LimitedSwapTraitDrop: {
    texture: 'GUI\\Screens\\ShopIcons\\Shop_49',
    visibleHeight: 136,
    visibleWidth: 130,
  },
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
