import type { RequirementEvaluationContext } from '../requirements/evaluator';
import type {
  ConcreteAcquisitionAddress,
  ConcreteAcquisitionEvent,
  ResolvedRewardOffer,
  RewardHistoryState,
  RewardKernelCatalog,
  RewardKernelFacts,
  ProducerLifecyclePointKey,
  ConcreteAcquisitionPickupEffect,
  MaxStatGrant,
  ResourceAmounts,
  SaveFileGodHistory,
} from './model';
import { ordinarySourceGameNames } from './support';

const EMPTY_RECORD = Object.freeze({}) as Readonly<Record<string, number>>;
const NO_MAX_STAT_GAINS = Object.freeze({ maxHealth: 0, maxMana: 0 });

function assertNever(value: never): never {
  throw new Error(`unknown reward projection ${String(value)}`);
}

function initialGodRecord(
  catalog: RewardKernelCatalog,
  saveFile: SaveFileGodHistory,
): Readonly<Record<string, number>> {
  switch (saveFile) {
    case 'closed':
      return EMPTY_RECORD;
    case 'mature':
      return Object.freeze(
        Object.fromEntries(ordinarySourceGameNames(catalog).map((source) => [source, 1])),
      );
    default:
      return assertNever(saveFile);
  }
}

export function createRewardHistoryState(
  catalog: RewardKernelCatalog,
  saveFile: SaveFileGodHistory,
): RewardHistoryState {
  const godRecord = initialGodRecord(catalog, saveFile);
  return Object.freeze({
    offerHistory: Object.freeze([]),
    useRecord: EMPTY_RECORD,
    biomeUseRecord: EMPTY_RECORD,
    currentRoomUseRecord: EMPTY_RECORD,
    lootTypeHistory: EMPTY_RECORD,
    lootBiomeRecord: EMPTY_RECORD,
    consumableRecord: EMPTY_RECORD,
    lifetimeGodUseRecord: godRecord,
    lifetimeGodPickupRecord: godRecord,
    resourceGains: EMPTY_RECORD,
    maxStatGains: NO_MAX_STAT_GAINS,
    itemArmor: 0,
    traitFacts: Object.freeze({
      upgradableTraitCount: 0,
      elementCounts: EMPTY_RECORD,
      highestBaseElementCount: 0,
      godBoonRarityCounts: EMPTY_RECORD,
    }),
  });
}

export function beginCurrentRoomRewardHistory(history: RewardHistoryState): RewardHistoryState {
  return Object.keys(history.currentRoomUseRecord).length === 0
    ? history
    : Object.freeze({ ...history, currentRoomUseRecord: EMPTY_RECORD });
}

export function beginBiomeRewardHistory(history: RewardHistoryState): RewardHistoryState {
  if (
    Object.keys(history.biomeUseRecord).length === 0 &&
    Object.keys(history.lootBiomeRecord).length === 0 &&
    Object.keys(history.currentRoomUseRecord).length === 0
  ) {
    return history;
  }
  return Object.freeze({
    ...history,
    biomeUseRecord: EMPTY_RECORD,
    currentRoomUseRecord: EMPTY_RECORD,
    lootBiomeRecord: EMPTY_RECORD,
  });
}

function increment(
  record: Readonly<Record<string, number>>,
  key: string,
): Readonly<Record<string, number>> {
  return Object.freeze({ ...record, [key]: (record[key] ?? 0) + 1 });
}

/**
 * Records a completed upgrade-screen selection on an ordinary god's loot
 * (`GameState.LootPickups`, incremented at selection). Other loot is ignored.
 */
export function recordGodLootPickup(
  catalog: RewardKernelCatalog,
  history: RewardHistoryState,
  lootGameName: string,
): RewardHistoryState {
  if (!ordinarySourceGameNames(catalog).includes(lootGameName)) return history;
  return Object.freeze({
    ...history,
    lifetimeGodPickupRecord: increment(history.lifetimeGodPickupRecord, lootGameName),
  });
}

/** Credits one collected object's stored resource amounts; nothing ever debits them. */
export function creditResourceGains(
  history: RewardHistoryState,
  amounts: ResourceAmounts,
): RewardHistoryState {
  const keys = Object.keys(amounts);
  if (keys.length === 0) return history;
  const gains: Record<string, number> = { ...history.resourceGains };
  for (const key of keys) gains[key] = (gains[key] ?? 0) + amounts[key]!;
  return Object.freeze({ ...history, resourceGains: Object.freeze(gains) });
}

/** Credits one collected object's flat max-stat grant. */
export function creditMaxStatGain(
  history: RewardHistoryState,
  grant: MaxStatGrant | undefined,
): RewardHistoryState {
  if (grant === undefined || grant.amount === 0) return history;
  return Object.freeze({
    ...history,
    maxStatGains: Object.freeze({
      ...history.maxStatGains,
      [grant.stat]: history.maxStatGains[grant.stat] + grant.amount,
    }),
  });
}

/** Adds armor to the hero's item armor (native `MinorArmorBoon`). */
export function creditItemArmor(
  history: RewardHistoryState,
  amount: number | undefined,
): RewardHistoryState {
  if (amount === undefined || amount === 0) return history;
  return Object.freeze({ ...history, itemArmor: history.itemArmor + amount });
}

/** Records one source-resolved direct loot interaction without fabricating a pickup. */
export function recordLootTypeHistorySource(
  history: RewardHistoryState,
  source: string,
): RewardHistoryState {
  if (source.trim().length === 0) throw new Error('loot history source must not be blank');
  return Object.freeze({
    ...history,
    lootTypeHistory: increment(history.lootTypeHistory, source),
  });
}

export function applyOfferProjection(
  catalog: RewardKernelCatalog,
  history: RewardHistoryState,
  offer: ResolvedRewardOffer,
  facts: RewardKernelFacts,
): RewardHistoryState {
  const rewardType = catalog.rewardTypes.byKey[offer.rewardType];
  if (rewardType === undefined) {
    throw new Error(`unknown reward type ${offer.rewardType}`);
  }
  const offerHistory = Object.freeze([...history.offerHistory, offer]);
  switch (rewardType.offerProjection) {
    case 'none':
      return Object.freeze({ ...history, offerHistory });
    case 'devotionSpacing':
      return Object.freeze({
        ...history,
        offerHistory,
        lastDevotionDepth: facts.requirements.runDepthCache,
      });
    default:
      return assertNever(rewardType.offerProjection);
  }
}

export function resolveAcquisitionRole(
  catalog: RewardKernelCatalog,
  offer: ResolvedRewardOffer,
  roleKey: string,
  lifecyclePoint: ProducerLifecyclePointKey,
): ConcreteAcquisitionEvent {
  const rewardType = catalog.rewardTypes.byKey[offer.rewardType];
  const role = rewardType?.acquisitionRoles.byKey[roleKey];
  if (rewardType === undefined || role === undefined) {
    throw new Error(`unknown acquisition role ${offer.rewardType}.${roleKey}`);
  }

  let acquisition: ConcreteAcquisitionAddress;
  switch (role.resolution.kind) {
    case 'self':
      acquisition = { kind: role.resolution.acquisitionKind, gameName: rewardType.gameName };
      break;
    case 'fixed':
      acquisition = role.resolution.acquisition;
      break;
    case 'payloadSource': {
      const payload = offer.payload;
      if (payload === undefined || !(role.resolution.field in payload)) {
        throw new Error(`${offer.rewardType}.${roleKey} cannot resolve its payload source`);
      }
      const gameName = payload[role.resolution.field as keyof typeof payload];
      if (typeof gameName !== 'string') {
        throw new Error(`${offer.rewardType}.${roleKey} resolved a non-string payload source`);
      }
      acquisition = { kind: role.resolution.acquisitionKind, gameName };
      break;
    }
  }
  return Object.freeze({ role: roleKey, lifecyclePoint, acquisition: Object.freeze(acquisition) });
}

/**
 * The name the game records a pickup's use under (`RecordUse`): the concrete
 * acquisition its role resolves to. The role defaults to the reward type's first
 * declared one, the object picked up (Devotion's chosen god, a Mystery Boon's
 * box). Absent when the offer cannot resolve that role.
 */
export function pickupUseName(
  catalog: RewardKernelCatalog,
  offer: ResolvedRewardOffer,
  roleKey?: string,
): string | undefined {
  const role =
    roleKey ?? catalog.rewardTypes.byKey[offer.rewardType]?.acquisitionRoles.values[0]?.key;
  if (role === undefined) return undefined;
  try {
    return resolveAcquisitionRole(catalog, offer, role, 'roomRewardPickup').acquisition.gameName;
  } catch {
    return undefined;
  }
}

/** Returns the declaration-owned pickup effects for the concrete roles in an offer. */
export function pickupEffectForOffer(
  catalog: RewardKernelCatalog,
  offer: ResolvedRewardOffer,
): { readonly role: string; readonly effect: ConcreteAcquisitionPickupEffect } | undefined {
  const declaration = catalog.rewardTypes.byKey[offer.rewardType];
  if (declaration === undefined) throw new Error(`unknown reward type ${offer.rewardType}`);
  let result:
    { readonly role: string; readonly effect: ConcreteAcquisitionPickupEffect } | undefined;
  for (const role of declaration.acquisitionRoles.values) {
    const resolved = resolveAcquisitionRole(catalog, offer, role.key, 'roomRewardPickup');
    const effect = catalog.acquisitions.byKey[resolved.acquisition.gameName]?.pickupEffect;
    if (effect === undefined) continue;
    if (result !== undefined)
      throw new Error(`reward type ${offer.rewardType} declares multiple pickup effects`);
    result = Object.freeze({ role: role.key, effect });
  }
  return result;
}

export function applyConcreteAcquisition(
  catalog: RewardKernelCatalog,
  history: RewardHistoryState,
  acquisition: ConcreteAcquisitionAddress,
): RewardHistoryState {
  const declaration = catalog.acquisitions.byKey[acquisition.gameName];
  if (declaration === undefined || declaration.kind !== acquisition.kind) {
    throw new Error(`unknown concrete acquisition ${acquisition.kind}:${acquisition.gameName}`);
  }

  const common = {
    useRecord: increment(history.useRecord, acquisition.gameName),
    // `RecordUse` also writes the save-file record when an ordinary god is used.
    ...(ordinarySourceGameNames(catalog).includes(acquisition.gameName)
      ? {
          lifetimeGodUseRecord: increment(history.lifetimeGodUseRecord, acquisition.gameName),
        }
      : {}),
    biomeUseRecord: increment(history.biomeUseRecord, acquisition.gameName),
    currentRoomUseRecord: increment(history.currentRoomUseRecord, acquisition.gameName),
    ...(declaration.lastRewardRecreation === undefined
      ? {}
      : { lastRewardRecreation: declaration.lastRewardRecreation }),
  };
  // Trait upgradeability is derived solely from the equipped-trait ledger in
  // the trait authority. Reward acquisition remains the exact loot/use ledger
  // and must not manufacture a shadow trait counter.
  switch (declaration.historyProjection) {
    case 'lootAndUse':
      return Object.freeze({
        ...history,
        ...common,
        lootTypeHistory: increment(history.lootTypeHistory, acquisition.gameName),
        lootBiomeRecord: increment(history.lootBiomeRecord, acquisition.gameName),
      });
    case 'consumableAndUse':
      return Object.freeze({
        ...history,
        ...common,
        consumableRecord: increment(history.consumableRecord, acquisition.gameName),
      });
    default:
      return assertNever(declaration.historyProjection);
  }
}

export function factsWithHistory(
  facts: RewardKernelFacts,
  history: RewardHistoryState,
  currentRoomShopOptionNames: ReadonlySet<string>,
): RewardKernelFacts {
  const base = facts.requirements;
  const requirements: RequirementEvaluationContext = Object.freeze({
    ...base,
    counters: Object.freeze({
      ...base.counters,
      // Trait eligibility is derived from the equipped-trait ledger.  The
      // required history fold is the sole source of this fact.
      upgradableTraitCount: history.traitFacts.upgradableTraitCount,
    }),
    records: Object.freeze({
      ...base.records,
      useRecord: history.useRecord,
      biomeUseRecord: history.biomeUseRecord,
      lootTypeHistory: history.lootTypeHistory,
      lifetimeGodUseRecord: history.lifetimeGodUseRecord,
      lifetimeGodPickupRecord: history.lifetimeGodPickupRecord,
      resourceGains: history.resourceGains,
    }),
    currentRoomShopOptionNames,
    lastEventRunDepthCaches: Object.freeze({
      ...base.lastEventRunDepthCaches,
      ...(history.lastDevotionDepth === undefined ? {} : { Devotion: history.lastDevotionDepth }),
    }),
  });
  return Object.freeze({ ...facts, requirements });
}
