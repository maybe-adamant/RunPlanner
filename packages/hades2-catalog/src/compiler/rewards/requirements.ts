import type {
  AspectDeclaration,
  CatalogCollection,
  RouteDeclaration,
} from '@run-planner/engine/catalog-schema';
import type { RequirementExpression } from '@run-planner/engine/requirements';
import type {
  RewardStoreDeclaration,
  RewardTypeDeclaration,
  RewardKernelCatalog,
} from '@run-planner/engine/reward-kernel';

import { createCollection, freezeUniqueStrings, requireNonEmpty } from '../common';
import { fail } from '../errors';
import {
  normalizeRewardHistoryRequirement,
  rejectEncounterHistoryRequirements,
  validateResourceGainKeys,
} from '../requirements';
import type { RawRewardKernelInput } from '../../declarations/rewards/types';
import { rejectDivergentSameItemEntries } from './same-item-entries';

function validateRequirementRewardReferences(
  requirement: RequirementExpression,
  rewardTypes: CatalogCollection<RewardTypeDeclaration>,
  resourceKeys: ReadonlySet<string>,
  path: string,
): void {
  switch (requirement.kind) {
    case 'all':
    case 'any':
      requirement.requirements.forEach((child, index) =>
        validateRequirementRewardReferences(
          child,
          rewardTypes,
          resourceKeys,
          `${path}.requirements[${index}]`,
        ),
      );
      return;
    case 'not':
      validateRequirementRewardReferences(
        requirement.requirement,
        rewardTypes,
        resourceKeys,
        `${path}.requirement`,
      );
      return;
    case 'notInCurrentRoomShopOptions':
    case 'currentRoomRewardExcludes': {
      const values =
        requirement.kind === 'notInCurrentRoomShopOptions'
          ? [requirement.rewardType]
          : requirement.rewardTypes;
      values.forEach((value, index) => {
        if (rewardTypes.byKey[value] === undefined) {
          fail(`${path}.rewardTypes[${index}]`, `unknown reward type ${value}`);
        }
      });
      return;
    }
    case 'recordCount':
    case 'distinctRecordKeyCount':
      if (requirement.record === 'resourceGains') {
        validateResourceGainKeys(requirement.keys, resourceKeys, path);
      }
      return;
    case 'counterRange':
    case 'clockworkGoalsRemaining':
    case 'clockworkNonGoalCapacity':
    case 'currentBatchRoomCount':
    case 'currentBatchTargetCount':
    case 'flagEquals':
    case 'minExits':
    case 'minRoomsSinceEvent':
    case 'recentEnvelopeSlotCount':
    case 'routeKeyEquals':
    case 'equippedAspectEquals':
      return;
  }
}

function normalizeAndValidateRequirement(
  requirement: RequirementExpression,
  rewardTypes: CatalogCollection<RewardTypeDeclaration>,
  resourceKeys: ReadonlySet<string>,
  path: string,
): RequirementExpression {
  const normalized = normalizeRewardHistoryRequirement(requirement, path);
  validateRequirementRewardReferences(normalized, rewardTypes, resourceKeys, path);
  rejectEncounterHistoryRequirements(normalized, path);
  return normalized;
}

export function normalizeStores(
  raw: RawRewardKernelInput['stores'],
  rewardTypes: CatalogCollection<RewardTypeDeclaration>,
  resourceKeys: ReadonlySet<string>,
): CatalogCollection<RewardStoreDeclaration> {
  return createCollection(
    raw.map((store, storeIndex): RewardStoreDeclaration => {
      const path = `stores[${storeIndex}]`;
      requireNonEmpty(store.key, `${path}.key`);
      if (store.entries.length === 0) {
        fail(`${path}.entries`, 'must not be empty');
      }
      const entries = store.entries.map((entry, entryIndex) => {
        const entryPath = `${path}.entries[${entryIndex}]`;
        if (rewardTypes.byKey[entry.rewardType] === undefined) {
          fail(`${entryPath}.rewardType`, `unknown reward type ${entry.rewardType}`);
        }
        return Object.freeze({
          index: entryIndex,
          rewardType: entry.rewardType,
          allowDuplicates: entry.allowDuplicates ?? false,
          ...(entry.routeKeys === undefined
            ? {}
            : { routeKeys: freezeUniqueStrings(entry.routeKeys, `${entryPath}.routeKeys`) }),
          ...(entry.requirement === undefined
            ? {}
            : {
                requirement: normalizeAndValidateRequirement(
                  entry.requirement,
                  rewardTypes,
                  resourceKeys,
                  `${entryPath}.requirement`,
                ),
              }),
        });
      });
      const interchangeableRewardTypes = store.interchangeableRewardTypes ?? [];
      const seenInterchangeableRewardTypes = new Set<string>();
      interchangeableRewardTypes.forEach((rewardType, rewardTypeIndex) => {
        const rewardTypePath = `${path}.interchangeableRewardTypes[${rewardTypeIndex}]`;
        requireNonEmpty(rewardType, rewardTypePath);
        if (seenInterchangeableRewardTypes.has(rewardType)) {
          fail(rewardTypePath, `duplicates reward type ${rewardType}`);
        }
        seenInterchangeableRewardTypes.add(rewardType);
        const matchingEntries = entries.filter((entry) => entry.rewardType === rewardType);
        if (matchingEntries.length < 2) {
          fail(rewardTypePath, `must identify at least two ${rewardType} entries in this store`);
        }
        if (new Set(matchingEntries.map((entry) => entry.allowDuplicates)).size > 1) {
          fail(rewardTypePath, `requires matching allowDuplicates values for ${rewardType}`);
        }
      });
      rejectDivergentSameItemEntries(store.key, entries, seenInterchangeableRewardTypes, path);
      if (store.countsUntracked !== undefined && store.countsUntracked !== true)
        fail(`${path}.countsUntracked`, 'must be true when present');
      return Object.freeze({
        key: store.key,
        entries: Object.freeze(entries),
        ...(store.countsUntracked ? { countsUntracked: true as const } : {}),
      });
    }),
    'stores',
    (store) => store.key,
  );
}

export { normalizeAndValidateRequirement };

interface LateRequirementReferences {
  readonly routes: CatalogCollection<RouteDeclaration>;
  readonly aspects: CatalogCollection<AspectDeclaration>;
}

function validateLateRequirementReferences(
  requirement: RequirementExpression,
  references: LateRequirementReferences,
  path: string,
): void {
  switch (requirement.kind) {
    case 'all':
    case 'any':
      requirement.requirements.forEach((child, index) =>
        validateLateRequirementReferences(child, references, `${path}.requirements[${index}]`),
      );
      return;
    case 'not':
      validateLateRequirementReferences(requirement.requirement, references, `${path}.requirement`);
      return;
    case 'routeKeyEquals':
      if (references.routes.byKey[requirement.routeKey] === undefined)
        fail(`${path}.routeKey`, `unknown route ${requirement.routeKey}`);
      return;
    case 'equippedAspectEquals':
      if (references.aspects.byKey[requirement.aspectKey] === undefined)
        fail(`${path}.aspectKey`, `unknown aspect ${requirement.aspectKey}`);
      return;
    default:
      return;
  }
}

/** Completes route and aspect references once those collections exist after the reward kernel. */
export function validateRewardRouteAndAspectReferences(
  rewards: RewardKernelCatalog,
  routes: CatalogCollection<RouteDeclaration>,
  aspects: CatalogCollection<AspectDeclaration>,
): void {
  const references: LateRequirementReferences = { routes, aspects };
  rewards.stores.values.forEach((store) =>
    store.entries.forEach((entry, index) => {
      entry.routeKeys?.forEach((routeKey, routeIndex) => {
        if (routes.byKey[routeKey] === undefined)
          fail(
            `stores.${store.key}.entries[${index}].routeKeys[${routeIndex}]`,
            `unknown route ${routeKey}`,
          );
      });
      if (entry.requirement !== undefined)
        validateLateRequirementReferences(
          entry.requirement,
          references,
          `stores.${store.key}.entries[${index}].requirement`,
        );
    }),
  );
  rewards.producerLifecycles.values.forEach((producer) =>
    producer.rewardTypes.values.forEach((entry) =>
      entry.acquisitionLifecycle.forEach((binding) => {
        const effect = binding.levelResolutionEffect;
        if (effect?.kind !== 'randomTargetIfAvailable') return;
        effect.excludedRouteKeys?.forEach((routeKey, index) => {
          if (routes.byKey[routeKey] === undefined)
            fail(
              `producerLifecycles.${producer.key}.${entry.rewardType}.${binding.role}.levelResolutionEffect.excludedRouteKeys[${index}]`,
              `unknown route ${routeKey}`,
            );
        });
      }),
    ),
  );
  rewards.acquisitions.values.forEach((acquisition) =>
    acquisition.runProgressMaxStatGrant?.excludedRouteKeys.forEach((routeKey, index) => {
      if (routes.byKey[routeKey] === undefined)
        fail(
          `acquisitions.${acquisition.gameName}.runProgressMaxStatGrant.excludedRouteKeys[${index}]`,
          `unknown route ${routeKey}`,
        );
    }),
  );
  rewards.shops.values.forEach((shop) =>
    shop.groups.values.forEach((group) =>
      group.options.values.forEach((option) => {
        option.stygianWell?.excludedRouteKeys?.forEach((routeKey, index) => {
          if (routes.byKey[routeKey] === undefined)
            fail(
              `shops.${shop.key}.groups.${group.key}.options.${option.key}.stygianWell.excludedRouteKeys[${index}]`,
              `unknown route ${routeKey}`,
            );
        });
        if (option.requirement !== undefined)
          validateLateRequirementReferences(
            option.requirement,
            references,
            `shops.${shop.key}.groups.${group.key}.options.${option.key}.requirement`,
          );
        if (option.purchaseRequirement !== undefined)
          validateLateRequirementReferences(
            option.purchaseRequirement,
            references,
            `shops.${shop.key}.groups.${group.key}.options.${option.key}.purchaseRequirement`,
          );
      }),
    ),
  );
}
