import type { Catalog } from '@run-planner/engine/catalog-schema';

import type { RawCatalogInput } from '../declarations';
import { normalizeArcanaCards, normalizeFearVows } from './arcana-fear';
import { normalizeBiomes } from './biomes';
import { normalizeChallengeSwitches } from './challenge-switches';
import { normalizeExtraExitLocks } from './extra-exit-locks';
import { requireNonEmpty, requirePositiveInteger } from './common';
import {
  validateEncounterDefinitionClosure,
  validateEncounterRouteReferences,
  validateEncounterSetClosure,
  validateNemesisRandomEventContract,
} from './encounters/closure';
import {
  normalizeEncounterDefinitions,
  normalizeFieldNpcEncounterKeys,
} from './encounters/definitions';
import { normalizeEnemyGoldDrops } from './encounters/enemy-gold-drops';
import { normalizeEncounterEnvelopes } from './encounters/envelopes';
import { normalizeEncounterSets } from './encounters/sets';
import { normalizeExitCompatibilityPolicies, normalizeExitTypes } from './exits';
import { normalizeDefaultFamiliarKey, normalizeFamiliars } from './familiars';
import { validateHexBindings } from './traits/hexes';
import {
  normalizeKeepsakes,
  validateEchoGiftBindings,
  validateKeepsakeReferences,
} from './keepsakes';
import { normalizeHeroMetaRewardsTarget } from './layouts/generated-progression';
import { normalizeBiomeLayouts } from './layouts/normalize';
import { normalizeRoomLifecycleProfiles, validateLifecycleBindings } from './lifecycles';
import {
  validateErisHosts,
  validateFirstRunOfferRules,
  validateResourcePointForceReferences,
} from './rooms/feature-facts';
import { validateRoomLayoutClosure } from './rooms/layout-closure';
import { validateRoomRouteOverlayReferences } from './rooms/collection-closure';
import { normalizeRooms } from './rooms/normalize';
import { normalizeGuideIcons, normalizeRewardTypeGuideMarks } from './guide-icons';
import { normalizeNpcs } from './npcs';
import {
  validateFixedAcquisitionTraitGrants,
  validateResourceRewardBonuses,
} from './rewards/declarations';
import { createRewardKernelCatalog } from './rewards/normalize';
import { normalizeRewardBinding } from './rewards/bindings';
import { fail } from './errors';
import { validateRewardRouteAndAspectReferences } from './rewards/requirements';
import {
  normalizeRequiredRewardDrops,
  validateRoomRequiredRewardDrops,
} from './required-reward-drops';
import { normalizeRoutes } from './routes';
import {
  createTraitGiverByAcquisitionGameName,
  validateRewardAcquisitionRoleTraitGivers,
} from './traits/givers';
import { createTraitCatalog } from './traits/normalize';
import { normalizeGold } from './gold';
import {
  normalizeResourceElementTools,
  normalizeRoomFeatureObjects,
  normalizeRoomObjects,
} from './room-feature-objects';
import { validateTraitRouteReferences } from './traits/catalog-assembly';

export { CatalogContractError } from './errors';

export function createCatalog(input: RawCatalogInput): Catalog {
  requireNonEmpty(input.version, 'version');

  const biomes = normalizeBiomes(input.biomes);
  const rewards = createRewardKernelCatalog(input.rewardKernel);
  const normalizedRunStartReward = normalizeRewardBinding(
    input.runStartReward,
    rewards,
    'runStartReward',
    // The run-start bag is full and cannot run dry.
    false,
  );
  if (normalizedRunStartReward.kind !== 'countedChoice')
    fail('runStartReward', 'must declare a counted choice producer');
  if (normalizedRunStartReward.storeKeys.length !== 1)
    fail('runStartReward.storeKeys', 'must declare exactly one reward store');
  const runStartReward = Object.freeze({ incomingReward: normalizedRunStartReward });
  const traitCatalog = createTraitCatalog(input.traitCatalog);
  validateFixedAcquisitionTraitGrants(rewards.acquisitions, traitCatalog.traits);
  validateResourceRewardBonuses(rewards.acquisitions, traitCatalog.traits);
  const arcanaCards = normalizeArcanaCards(input.arcanaCards, traitCatalog.traits);
  const fearVows = normalizeFearVows(input.fearVows);
  const keepsakes = normalizeKeepsakes(input.keepsakes);
  const familiars = normalizeFamiliars(input.familiars);
  const defaultFamiliarKey = normalizeDefaultFamiliarKey(input.defaultFamiliarKey, familiars);
  const heroMaxStats = Object.freeze({
    maxHealth: requirePositiveInteger(input.heroMaxStats.maxHealth, 'heroMaxStats.maxHealth'),
    maxMana: requirePositiveInteger(input.heroMaxStats.maxMana, 'heroMaxStats.maxMana'),
  });
  const heroMetaRewardsTarget = normalizeHeroMetaRewardsTarget(
    input.heroMetaRewardsTarget,
    'heroMetaRewardsTarget',
  );
  const gold = normalizeGold(input.gold);
  validateHexBindings({
    hexes: traitCatalog.hexes,
    traits: traitCatalog.traits,
    givers: traitCatalog.givers,
    keepsakes,
  });
  validateEchoGiftBindings(keepsakes, traitCatalog.traits);
  const encounterEnvelopes = normalizeEncounterEnvelopes(input.encounterEnvelopes, rewards);
  const encounterDefinitions = normalizeEncounterDefinitions(input.encounterDefinitions);
  validateEncounterDefinitionClosure({
    definitions: encounterDefinitions,
    rewards,
    traits: traitCatalog,
    keepsakes,
  });
  validateKeepsakeReferences({
    keepsakes,
    givers: traitCatalog.givers,
    rewards,
    encounters: encounterDefinitions,
  });
  const encounterSets = normalizeEncounterSets(input.encounterSets, encounterDefinitions);
  const enemyGoldDrops = normalizeEnemyGoldDrops(input.enemyGoldDrops, encounterDefinitions);
  validateEncounterSetClosure(encounterSets, encounterDefinitions, rewards);
  validateNemesisRandomEventContract(encounterDefinitions, encounterSets, rewards);
  const fieldNpcEncounterKeys = normalizeFieldNpcEncounterKeys(
    input.fieldNpcEncounterKeys,
    encounterDefinitions,
  );
  const roomLifecycleProfiles = normalizeRoomLifecycleProfiles(
    input.roomLifecycleProfiles,
    encounterEnvelopes,
    rewards.producerLifecycles,
  );
  const exitCompatibilityPolicies = normalizeExitCompatibilityPolicies(
    input.exitCompatibilityPolicies,
  );
  const exitTypes = normalizeExitTypes(input.exitTypes, exitCompatibilityPolicies);
  const rooms = normalizeRooms(
    input.rooms,
    input.exitDoorSetupOrders,
    input.swappableBreakables,
    input.roomMapPoints,
    input.roomOrientations,
    rewards,
    encounterEnvelopes,
    encounterDefinitions,
    encounterSets,
    exitTypes,
    {
      templates: input.roomTemplateLifecycles,
      derived: input.derivedRoomLifecycle,
      profiles: roomLifecycleProfiles,
    },
  );
  const requiredRewardDrops = normalizeRequiredRewardDrops(input.requiredRewardDrops);
  validateRoomRequiredRewardDrops(rooms, requiredRewardDrops);
  validateResourcePointForceReferences(rooms, familiars);
  const routes = normalizeRoutes(input.routes, biomes, rooms, requiredRewardDrops);
  const challengeSwitches = normalizeChallengeSwitches(input.challengeSwitches, rooms, rewards, {
    definitions: encounterDefinitions,
    sets: encounterSets,
  });
  const extraExitLocks = normalizeExtraExitLocks(input.extraExitLocks, rooms, {
    definitions: encounterDefinitions,
    sets: encounterSets,
  });
  validateRewardRouteAndAspectReferences(rewards, routes, traitCatalog.aspects);
  validateTraitRouteReferences(traitCatalog, routes);
  validateLifecycleBindings({
    rooms,
    encounterEnvelopes,
    encounterSets,
    encounterDefinitions,
    runStartReward,
    traits: traitCatalog.traits,
    rewards,
  });
  const biomeLayouts = normalizeBiomeLayouts(
    input.biomeLayouts,
    biomes,
    rooms,
    rewards.stores,
    exitTypes,
  );
  validateRoomLayoutClosure(
    rooms,
    biomeLayouts,
    exitCompatibilityPolicies,
    routes,
    rewards.shops,
    new Set(
      input.rooms
        .filter((room) => room.lifecycleProfileKey !== undefined)
        .map((room) => room.gameName),
    ),
  );
  validateEncounterRouteReferences(encounterDefinitions, encounterSets, routes);
  validateRoomRouteOverlayReferences(rooms, routes);
  validateRewardAcquisitionRoleTraitGivers(rewards, traitCatalog.givers);
  const traitGiverByAcquisitionGameName = createTraitGiverByAcquisitionGameName(
    input.traitCatalog.traitAcquisitionProviders,
    traitCatalog.givers,
  );
  validateFirstRunOfferRules(rooms, routes, traitCatalog.givers, traitGiverByAcquisitionGameName);
  validateErisHosts(rooms, routes, traitCatalog.traits, rewards);
  const npcs = normalizeNpcs(input.npcs, encounterDefinitions);
  const guideIcons = normalizeGuideIcons(input.guideIcons, {
    rewards,
    requiredRewardDrops,
    traitGivers: traitCatalog.givers,
    npcs,
    keepsakes,
    challengeSwitches,
  });

  return Object.freeze({
    version: input.version,
    biomes,
    routes,
    runStartReward,
    arcanaCards,
    fearVows,
    keepsakes,
    defaultStartingKeepsakeKey: 'ManaOverTimeRefundKeepsake',
    familiars,
    defaultFamiliarKey,
    heroMaxStats,
    heroMetaRewardsTarget,
    gold,
    rewards,
    encounterEnvelopes,
    encounterDefinitions,
    encounterSets,
    enemyGoldDrops,
    fieldNpcEncounterKeys,
    roomLifecycleProfiles,
    exitCompatibilityPolicies,
    exitTypes,
    rooms,
    requiredRewardDrops,
    challengeSwitches,
    extraExitLocks,
    biomeLayouts,
    weapons: traitCatalog.weapons,
    aspects: traitCatalog.aspects,
    traits: traitCatalog.traits,
    chaos: traitCatalog.chaos,
    traitGivers: traitCatalog.givers,
    traitGiverByAcquisitionGameName,
    boonRarityBases: traitCatalog.boonRarityBases,
    boonRarityRollOrder: traitCatalog.boonRarityRollOrder,
    boonReplacement: traitCatalog.boonReplacement,
    echoLastRunBoon: traitCatalog.echoLastRunBoon,
    hexes: traitCatalog.hexes,
    traitOfferContexts: traitCatalog.offerContexts,
    traitRarityOrder: traitCatalog.rarityOrder,
    traitElements: traitCatalog.elements,
    traitBaseElements: traitCatalog.baseElements,
    roomFeatureObjects: normalizeRoomFeatureObjects(input.roomFeatureObjects),
    npcs,
    roomObjects: normalizeRoomObjects(input.roomObjects),
    guideIcons,
    rewardTypeGuideMarks: normalizeRewardTypeGuideMarks(input.rewardTypeGuideMarks, rewards),
    resourceElementTools: normalizeResourceElementTools(input.resourceElementTools),
  });
}
