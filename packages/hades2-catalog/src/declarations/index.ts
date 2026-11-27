import { biomes } from './biomes';
import { challengeSwitchKindGuideIcons, challengeSwitches } from './challenge-switches';
import { extraExitLocks } from './extra-exit-locks';
import {
  encounterDefinitions,
  encounterEnvelopes,
  encounterSets,
  fieldNpcEncounterKeys,
} from './encounters';
import { enemyGoldDrops } from './encounters/generated/enemy-gold-drops';
import { exitCompatibilityPolicies, exitTypes } from './exits';
import { biomeLayouts } from './layouts';
import { roomLifecycleProfiles } from './lifecycles';
import { derivedRoomLifecycle, roomTemplateLifecycles } from './lifecycles/room-templates';
import { anomalyRooms } from './rooms/anomaly';
import { cRooms } from './rooms/c';
import { chaosRooms } from './rooms/chaos';
import { dreamRooms } from './rooms/dream';
import { fRooms } from './rooms/f';
import { gRooms } from './rooms/g';
import { hRooms } from './rooms/h';
import { iRooms } from './rooms/i';
import { exitDoorSetupOrders } from './rooms/exit-door-setup-order';
import { swappableBreakables } from './rooms/swappable-breakables';
import { roomMapPoints } from './rooms/map-points';
import { roomOrientations } from './rooms/orientation';
import { nRooms } from './rooms/n/index';
import { oRooms } from './rooms/o';
import { pRooms } from './rooms/p';
import { qRooms } from './rooms/q';
import { rewardKernelDeclarations } from './rewards/declarations';
import { requiredRewardDropGuideIcons, requiredRewardDrops } from './required-reward-drops';
import { routes } from './routes';
import { traitCatalogInput } from './traits/index';
import { arcanaCards, fearVows } from './arcana-fear';
import { defaultFamiliarKey, familiars } from './familiars';
import { heroMaxStats, heroMetaRewardsTarget } from './hero';
import { gold } from './gold';
import { keepsakeGuideIcons, keepsakes } from './keepsakes';
import { resourceElementTools } from './resources';
import { roomFeatureObjects, roomObjectGuideIcons, roomObjects } from './room-feature-objects';
import { npcGuideIcons, npcs } from './npcs';
import {
  doorPreviewGuideIcons,
  rewardTypeGuideIcons,
  rewardTypeGuideMarks,
  stygianWellItemGuideIcons,
} from './rewards/guide-icons';
import { sellableTraitGuideIcons } from './traits/guide-icons';
import type { RawCatalogInput } from './input';
import type { RawRoomDeclaration } from './rooms/types';

const rooms: readonly RawRoomDeclaration[] = [
  ...anomalyRooms,
  ...cRooms,
  ...chaosRooms,
  ...dreamRooms,
  ...fRooms,
  ...gRooms,
  ...pRooms,
  ...qRooms,
  ...hRooms,
  ...oRooms,
  ...iRooms,
  ...nRooms,
];

export const declarations = {
  version: '0.55.0-anvil-of-fates',
  biomes,
  routes,
  runStartReward: {
    kind: 'countedChoice',
    storeKeys: ['RunProgress'],
    eligibleRewardTypes: [],
    ineligibleRewardTypes: ['Devotion', 'RoomMoneyDrop', 'MaxHealthDrop', 'MaxManaDrop'],
    producerLifecycleKey: 'RoomReward',
  },
  arcanaCards,
  fearVows,
  keepsakes,
  familiars,
  defaultFamiliarKey,
  heroMaxStats,
  heroMetaRewardsTarget,
  gold,
  rewardKernel: rewardKernelDeclarations,
  encounterEnvelopes,
  encounterDefinitions,
  encounterSets,
  enemyGoldDrops,
  fieldNpcEncounterKeys,
  roomLifecycleProfiles,
  roomTemplateLifecycles,
  derivedRoomLifecycle,
  exitCompatibilityPolicies,
  exitTypes,
  rooms,
  requiredRewardDrops,
  challengeSwitches,
  extraExitLocks,
  exitDoorSetupOrders,
  swappableBreakables,
  roomMapPoints,
  roomOrientations,
  biomeLayouts,
  traitCatalog: traitCatalogInput,
  roomFeatureObjects,
  roomObjects,
  npcs,
  guideIcons: {
    rewardTypes: rewardTypeGuideIcons,
    requiredRewardDrops: requiredRewardDropGuideIcons,
    stygianWellItems: stygianWellItemGuideIcons,
    sellableTraits: sellableTraitGuideIcons,
    npcs: npcGuideIcons,
    keepsakes: keepsakeGuideIcons,
    roomObjects: roomObjectGuideIcons,
    challengeSwitchKinds: challengeSwitchKindGuideIcons,
    doorPreviews: doorPreviewGuideIcons,
  },
  rewardTypeGuideMarks,
  resourceElementTools,
} as const satisfies RawCatalogInput;

export type { RawCatalogInput } from './input';
export type { RawArcanaCardDeclaration, RawFearVowDeclaration } from './arcana-fear-types';
export type { RawChallengeSwitchInput } from './challenge-switches-types';
export type { RawExtraExitLockInput } from './extra-exit-locks-types';
export type {
  RawEncounterDefinitionDeclaration,
  RawEncounterEnvelopeDeclaration,
  RawEncounterEnvelopeSlotDeclaration,
  RawEncounterSetDeclaration,
  RawEncounterSlotBinding,
  RawEnemyGoldDropDeclaration,
} from './encounters/types';
export type { RawExitTypeDeclaration } from './exits-types';
export type { RawFamiliarDeclaration } from './familiars-types';
export type { RawKeepsakeDeclaration } from './keepsakes-types';
export type { RawBiomeLayoutDeclaration, RawProgressionDeclaration } from './layouts/types';
export type {
  RawRoomLifecycleProfileDeclaration,
  RawRoomTemplateLifecycleDeclaration,
} from './lifecycles/types';
export type {
  RawAdditionalExitDeclaration,
  RawLocalChildDescriptor,
  RawPrebossBatchPolicy,
  RawRoomDeclaration,
  RawRoomOfferRewardBinding,
  RawEntryContextualEncounterRule,
  RawZagreusContractAdditionalExitDeclaration,
} from './rooms/types';
export type {
  RawCountedRewardBinding,
  RawFixedRewardBinding,
  RawNoneRewardBinding,
  RawRewardProducerBinding,
  RawShopRewardBinding,
} from './rewards/types';
export type { RawTraitCatalogInput } from './traits/types';
export type { RawHexDeclaration } from './traits/types';
