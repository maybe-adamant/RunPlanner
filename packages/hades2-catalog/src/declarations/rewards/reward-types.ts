import type { RawConcreteAcquisitionDeclaration, RawRewardTypeDeclaration } from './types';

function directReward(
  gameName: string,
  label: string,
  kind: RawConcreteAcquisitionDeclaration['kind'],
): RawRewardTypeDeclaration {
  return {
    gameName,
    label,
    acquisitionRoles: [{ key: 'self', resolution: { kind: 'self', acquisitionKind: kind } }],
  };
}

export const rewardTypes = [
  directReward('AphroditeUpgrade', 'Aphrodite', 'loot'),
  directReward('ApolloUpgrade', 'Apollo', 'loot'),
  directReward('AresUpgrade', 'Ares', 'loot'),
  directReward('DemeterUpgrade', 'Demeter', 'loot'),
  directReward('HephaestusUpgrade', 'Hephaestus', 'loot'),
  directReward('HeraUpgrade', 'Hera', 'loot'),
  directReward('HestiaUpgrade', 'Hestia', 'loot'),
  directReward('PoseidonUpgrade', 'Poseidon', 'loot'),
  directReward('ZeusUpgrade', 'Zeus', 'loot'),
  directReward('HermesUpgrade', 'Hermes', 'loot'),
  // Big and Triple inherit StackUpgrade's level screen.
  {
    ...directReward('StackUpgrade', 'Pom of Power', 'loot'),
    shortLabel: 'Pom',
    screenReroll: true,
  },
  {
    ...directReward('StackUpgradeBig', 'Big Pom of Power', 'loot'),
    shortLabel: 'Pom x2',
    screenReroll: true,
  },
  {
    ...directReward('StackUpgradeTriple', 'Triple Pom of Power', 'loot'),
    shortLabel: 'Pom x3',
    screenReroll: true,
  },
  directReward('WeaponUpgrade', 'Hammer', 'loot'),
  { ...directReward('SpellDrop', "Selene's Gift", 'loot'), shortLabel: 'Hex' },
  directReward('MaxHealthDrop', 'Max Health', 'consumable'),
  directReward('MaxHealthDropBig', 'Big Max Health', 'consumable'),
  {
    ...directReward('MaxHealthDropSmall', 'Small Max Health', 'consumable'),
    shortLabel: 'Max Health',
  },
  {
    ...directReward('EmptyMaxHealthSmallDrop', 'Empty Small Max Health', 'consumable'),
    shortLabel: 'Centaur Soul',
  },
  {
    ...directReward('EmptyMaxHealthDrop', 'Empty Max Health', 'consumable'),
    shortLabel: 'Centaur Soul',
  },
  directReward('MaxManaDrop', 'Max Magick', 'consumable'),
  directReward('MaxManaDropBig', 'Big Max Magick', 'consumable'),
  {
    ...directReward('MaxManaDropSmall', 'Small Max Magick', 'consumable'),
    shortLabel: 'Max Magick',
  },
  directReward('Currency', 'Gold', 'consumable'),
  directReward('RoomMoneyDrop', 'Gold', 'consumable'),
  { ...directReward('RoomMoneySmallDrop', 'Small Gold', 'consumable'), shortLabel: 'Gold' },
  { ...directReward('RoomMoneyTripleDrop', 'Triple Gold', 'consumable'), shortLabel: 'Gold x3' },
  { ...directReward('RoomMoneyTinyDrop', 'Tiny Gold', 'consumable'), shortLabel: 'Gold' },
  // A Time switch's claim gushes its decayed value as coins (`GushMoney`).
  directReward('Money', 'Gold', 'consumable'),
  directReward('TalentDrop', 'Path of Stars', 'consumable'),
  {
    ...directReward('TalentBigDrop', 'Big Path of Stars', 'consumable'),
    shortLabel: 'Gleaming Stars',
  },
  {
    ...directReward('MinorTalentDrop', 'Minor Path of Stars', 'consumable'),
    shortLabel: 'Faint Stars',
  },
  directReward('RoomRewardHealDrop', 'Heal', 'consumable'),
  directReward('HealDrop', 'Heal', 'consumable'),
  directReward('HealDropMinor', 'Minor Heal', 'consumable'),
  directReward('HealBigDrop', 'Big Heal', 'consumable'),
  directReward('RoomRewardConsolationPrize', 'Red Onion', 'consumable'),
  directReward('ArmorBoost', 'Armor', 'consumable'),
  directReward('ArmorBigBoost', 'Big Armor', 'consumable'),
  directReward('AirBoost', 'Air Essence', 'consumable'),
  directReward('EarthBoost', 'Earth Essence', 'consumable'),
  directReward('FireBoost', 'Fire Essence', 'consumable'),
  directReward('WaterBoost', 'Water Essence', 'consumable'),
  {
    ...directReward('ElementalBoost', 'Elemental Essence', 'consumable'),
    shortLabel: 'All Essences',
  },
  directReward('StoreRewardRandomStack', 'Pom Slice', 'consumable'),
  directReward('LastStandDrop', 'Death Defiance', 'consumable'),
  directReward('RerollDrop', 'Reroll', 'consumable'),
  directReward('ChaosWeaponUpgrade', 'Anvil of Fates', 'consumable'),
  {
    ...directReward('InfernalContractBoon', 'Champion of Elysium', 'loot'),
    shortLabel: 'Champion',
  },
  {
    gameName: 'TrialUpgrade',
    label: 'Chaos Blessing',
    shortLabel: 'Chaos',
    acquisitionRoles: [
      {
        key: 'self',
        resolution: { kind: 'self', acquisitionKind: 'loot' },
        traitGiverKey: 'Chaos',
      },
    ],
  },
  directReward('GiftDrop', 'Nectar', 'resource'),
  directReward('MetaCurrencyDrop', 'Bones', 'resource'),
  directReward('MetaCurrencyBigDrop', 'Big Bones', 'resource'),
  directReward('MetaCardPointsCommonDrop', 'Ashes', 'resource'),
  directReward('MetaCardPointsCommonBigDrop', 'Big Ashes', 'resource'),
  directReward('MemPointsCommonDrop', 'Psyche', 'resource'),
  directReward('WeaponPointsRareDrop', 'Nightmare', 'resource'),
  directReward('CardUpgradePointsDrop', 'Moon Dust', 'resource'),
  directReward('CharonPointsDrop', 'Obol Points', 'resource'),
  {
    gameName: 'Boon',
    label: 'Boon',
    payloadDomain: 'BoonSource',
    sourceSupport: 'ordinaryBoonPeer',
    sourceResolution: { kind: 'offer' },
    acquisitionRoles: [
      {
        key: 'source',
        resolution: { kind: 'payloadSource', acquisitionKind: 'loot', field: 'source' },
      },
    ],
  },
  {
    gameName: 'Devotion',
    label: 'Trial',
    payloadDomain: 'DevotionPair',
    sourceSupport: 'devotionAcquiredPair',
    sourceResolution: { kind: 'offer' },
    offerProjection: 'devotionSpacing',
    // The door fixes the pair (RewardLogic.lua:259-273, LootAName/LootBName); entering spawns
    // both gods' loot, and the god not taken spawns afresh after combat (RewardLogic.lua:395-398).
    acquisitionRoles: [
      { key: 'lootA', resolution: { kind: 'pairMember', acquisitionKind: 'loot', index: 0 } },
      { key: 'lootB', resolution: { kind: 'pairMember', acquisitionKind: 'loot', index: 1 } },
      {
        key: 'remainingGod',
        resolution: { kind: 'pairRemainder', acquisitionKind: 'loot', of: ['lootA', 'lootB'] },
      },
    ],
  },
  {
    gameName: 'RandomLoot',
    label: 'Boon',
    payloadDomain: 'BoonSource',
    // StoreLogic selects World Shop boon gods through `GetEligibleInteractedGod`.
    sourceSupport: 'ordinaryInteracted',
    sourceResolution: { kind: 'offer' },
    acquisitionRoles: [
      {
        key: 'source',
        resolution: { kind: 'payloadSource', acquisitionKind: 'loot', field: 'source' },
      },
    ],
  },
  {
    gameName: 'BlindBoxLoot',
    label: 'Mystery Boon',
    payloadDomain: 'BoonSource',
    sourceSupport: 'ordinaryNoPeer',
    sourceResolution: { kind: 'acquisitionRole', role: 'hiddenSource' },
    acquisitionRoles: [
      { key: 'box', resolution: { kind: 'self', acquisitionKind: 'consumable' } },
      {
        key: 'hiddenSource',
        resolution: { kind: 'payloadSource', acquisitionKind: 'loot', field: 'source' },
        blocksGoldConversion: true,
      },
    ],
  },
  {
    gameName: 'WeaponUpgradeDrop',
    label: 'Hammer',
    acquisitionRoles: [
      {
        key: 'weaponUpgrade',
        resolution: {
          kind: 'fixed',
          acquisition: { kind: 'loot', gameName: 'WeaponUpgrade' },
        },
      },
    ],
  },
  {
    gameName: 'ShopHermesUpgrade',
    label: 'Hermes Boon',
    shortLabel: 'Hermes',
    acquisitionRoles: [
      {
        key: 'hermes',
        resolution: {
          kind: 'fixed',
          acquisition: { kind: 'loot', gameName: 'HermesUpgrade' },
        },
      },
    ],
  },
  { gameName: 'Story', label: 'Story', acquisitionRoles: [] },
  // AssignRoomToExitDoor never makes a Shop door rerollable.
  { gameName: 'Shop', label: 'Shop', acquisitionRoles: [], blocksDoorReroll: true },
  // SetupClockworkGoalReward marks the destination NoReroll.
  {
    gameName: 'ClockworkGoal',
    label: 'Clockwork Goal',
    acquisitionRoles: [],
    blocksDoorReroll: true,
  },
] satisfies readonly RawRewardTypeDeclaration[];
