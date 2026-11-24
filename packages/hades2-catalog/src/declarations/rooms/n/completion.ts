import type { RawRoomDeclaration } from '../types';
import { lastRunForcedPoints, nResourcePointSupport } from '../../resources';
import { surfaceShopHost } from './shared';

export const nCompletionRooms = [
  {
    // Native `ChooseNextRoomData` admits it only as a phantom exit's placeholder.
    gameName: 'N_Shop01',
    noReroll: true,
    resourcePointSupport: nResourcePointSupport(['Pickaxe', 'Exorcism', 'Shovel', 'Fishing']),
    label: 'Midshop',
    roomSetKey: 'N',
    advancesExperimentalHammerUses: true,
    kind: 'Shop',
    mode: { kind: 'authored', templateKey: 'Shop' },
    structuralTags: [],
    exits: [{ index: 1, type: 'EphyraExitDoorReturn' }],
    incomingReward: {
      kind: 'shop',
      rewardType: 'Shop',
      shopProfileKey: 'WorldShop',
      producerLifecycleKey: 'RoomReward',
    },
    enteredRewardStoreHistory: { kind: 'none' },
    encounterEnvelopeKey: 'SingleEncounter',
    encounterSlotBindings: [
      { slotKey: 'Encounter', kind: 'fixed', encounterDefinitionKey: 'Shop' },
    ],
    caps: {},
  },
  {
    gameName: 'N_PreBoss01',
    resourcePointSupport: nResourcePointSupport(['Pickaxe', 'Exorcism', 'Shovel', 'Fishing']),
    label: 'Preboss',
    roomSetKey: 'N',
    advancesExperimentalHammerUses: true,
    kind: 'Preboss',
    mode: { kind: 'authored', templateKey: 'Preboss' },
    structuralTags: [],
    // The map's door is N_OpeningDoor, which draws its preview (ObstacleDataN.lua:3).
    exits: [{ index: 1, type: 'EphyraExitDoorReturn', previewHiddenInGame: false }],
    incomingReward: {
      kind: 'shop',
      rewardType: 'Shop',
      shopProfileKey: 'WorldShop',
      producerLifecycleKey: 'RoomReward',
    },
    infernalContractReward: {
      entryKey: 'infernalContractReward',
      producerLifecycleKey: 'ZagPedestal',
      rewardTypes: [
        'BlindBoxLoot',
        'StackUpgradeBig',
        'StackUpgrade',
        'TalentBigDrop',
        'TalentDrop',
      ],
    },
    prebossBatchPolicy: { kind: 'takeOverNormalDoors', remainingOffers: { kind: 'none' } },
    enteredRewardStoreHistory: { kind: 'none' },
    encounterEnvelopeKey: 'SingleEncounter',
    encounterSlotBindings: [
      { slotKey: 'Encounter', kind: 'fixed', encounterDefinitionKey: 'Shop' },
    ],
    caps: { maxAppearancesThisBiome: 1 },
  },
  {
    gameName: 'N_Boss01',
    noReroll: true,
    // Force requirements: RoomDataN.lua:2204-2233.
    resourcePointSupport: nResourcePointSupport(['Pickaxe', 'Exorcism', 'Shovel'], {
      forcedPoints: lastRunForcedPoints('Surface', 'N_PreBoss01', {
        seed: 'PlantNGarlicSeed',
        ore: 'OreNBronze',
      }),
    }),
    label: 'Polyphemus',
    roomSetKey: 'N',
    advancesExperimentalHammerUses: true,
    skipTimedDropResourcesInDream: true,
    kind: 'Boss',
    requiredReward: { dropKey: 'MixerNBossDrop', canSpawnDreamReward: true },
    mode: { kind: 'authored', templateKey: 'Boss' },
    structuralTags: [],
    // The map's door is N_OpeningDoor, which draws its preview (ObstacleDataN.lua:3).
    exits: [{ index: 1, type: 'EphyraExitDoorReturn', previewHiddenInGame: false }],
    incomingReward: { kind: 'none' },
    enteredRewardStoreHistory: { kind: 'none' },
    encounterEnvelopeKey: 'SingleEncounter',
    encounterSlotBindings: [
      { slotKey: 'Encounter', kind: 'fixed', encounterDefinitionKey: 'BossPolyphemus01' },
    ],
    caps: { maxAppearancesThisBiome: 1 },
  },
  {
    gameName: 'N_Boss02',
    noReroll: true,
    // Force requirements: RoomDataN.lua:2368-2397.
    resourcePointSupport: nResourcePointSupport(['Pickaxe', 'Exorcism', 'Shovel'], {
      forcedPoints: lastRunForcedPoints('Surface', 'N_PreBoss01', {
        seed: 'PlantNGarlicSeed',
        ore: 'OreNBronze',
      }),
    }),
    label: 'Polyphemus',
    roomSetKey: 'N',
    advancesExperimentalHammerUses: true,
    skipTimedDropResourcesInDream: true,
    kind: 'Boss',
    requiredReward: { dropKey: 'MixerNBossDrop', canSpawnDreamReward: true },
    mode: { kind: 'authored', templateKey: 'Boss' },
    structuralTags: [],
    // The map's door is N_OpeningDoor, which draws its preview (ObstacleDataN.lua:3).
    exits: [{ index: 1, type: 'EphyraExitDoorReturn', previewHiddenInGame: false }],
    incomingReward: { kind: 'none' },
    enteredRewardStoreHistory: { kind: 'none' },
    encounterEnvelopeKey: 'SingleEncounter',
    encounterSlotBindings: [
      { slotKey: 'Encounter', kind: 'fixed', encounterDefinitionKey: 'BossPolyphemus02' },
    ],
    caps: { maxAppearancesThisBiome: 1 },
  },
  {
    gameName: 'N_PostBoss01',
    // RoomDataN.lua:2548-2549 NextRoomSet, ExitPreviewAnim.
    doorPreview: { arrow: 'ahead' },
    noReroll: true,
    nextRoomSet: true,
    resourcePointSupport: nResourcePointSupport(['Pickaxe', 'Exorcism', 'Shovel']),
    label: 'Postboss',
    hasKeepsakeRack: true,
    hasRequiredFountain: true,
    ...surfaceShopHost(1, true, 1),
    roomSetKey: 'N',
    advancesExperimentalHammerUses: true,
    kind: 'PostBoss',
    mode: { kind: 'authored', templateKey: 'PostBoss' },
    structuralTags: [],
    // The map's door is N_OpeningDoor, which draws no default arrow (ObstacleDataN.lua:3).
    exits: [{ index: 1, type: 'ShipsExitDoor', previewDefaultArrow: null }],
    incomingReward: { kind: 'none' },
    enteredRewardStoreHistory: { kind: 'none' },
    encounterEnvelopeKey: 'SingleEncounter',
    encounterSlotBindings: [
      { slotKey: 'Encounter', kind: 'fixed', encounterDefinitionKey: 'Empty' },
    ],
    caps: { maxAppearancesThisBiome: 1 },
  },
] satisfies readonly RawRoomDeclaration[];
