import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  locallyValidRewardOffers,
  offerGod,
  pickupUseName,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import type {
  RunRecord,
  RunRecordDoorReward,
  RunRecordRoom,
  RunRecordRoomReward,
  RunRecordTraitUpgrade,
} from './run-record/model';

/**
 * The catalog route the record walked: the Dream route for a Dream run, else
 * the route whose biome order it took. The run count is
 * `#GameState.RunHistory`, which only `EndRun` grows, so it is zero only on a
 * new profile's first attempt: the fresh-profile route.
 */
export function routeKeyForRecord(catalog: Catalog, record: RunRecord): string | undefined {
  if (record.route.dream)
    return catalog.routes.values.find((route) => route.dreamItinerary !== undefined)?.key;
  const first = record.route.biomes[0];
  const fresh = record.run.runCount === 0;
  const routes = catalog.routes.values.filter((route) => route.biomeKeys[0] === first);
  return (
    routes.find((route) => (route.initialProfile.kind === 'freshFile') === fresh) ?? routes[0]
  )?.key;
}

/**
 * Record rooms before the route's first biome room: a Dream run's native
 * prologue, which the engine installs as history.
 */
export function recordPrologueLength(catalog: Catalog, record: RunRecord): number {
  const prologue = catalog.routes.values.find((route) => route.dreamItinerary !== undefined)
    ?.dreamItinerary?.prologueRoomGameName;
  return record.route.dream && prologue !== undefined && record.rooms[0]?.name === prologue ? 1 : 0;
}

/**
 * The biome a record room belongs to: its own room set, else the room it was
 * entered from. A prologue room belongs to no biome and keeps its own name.
 */
export function recordRoomBiomeKeys(catalog: Catalog, record: RunRecord): readonly string[] {
  const biomeKeys = new Set(catalog.biomes.values.map((biome) => biome.key));
  const prologue = recordPrologueLength(catalog, record);
  const result: string[] = record.rooms.slice(0, prologue).map((room) => room.name);
  let current = record.route.biomes[0] ?? '';
  for (const room of record.rooms.slice(prologue)) {
    const roomSet = catalog.rooms.byKey[room.name]?.roomSetKey;
    if (roomSet !== undefined && biomeKeys.has(roomSet)) current = roomSet;
    result.push(current);
  }
  return Object.freeze(result);
}

/**
 * The planner offer a recorded reward names: a god boon carries its loot as the
 * boon source; Devotion keeps its two gods in the recorded order.
 */
export function recordedOffer(
  catalog: Catalog,
  reward: RunRecordRoomReward | RunRecordDoorReward | undefined,
): ResolvedRewardOffer | undefined {
  const type = reward?.type;
  if (type === undefined) return undefined;
  if (catalog.rewards.rewardTypes.byKey[type] === undefined) return undefined;
  if (type === 'Boon')
    return reward?.lootName === undefined
      ? undefined
      : { rewardType: 'Boon', payload: { kind: 'BoonSource', source: reward.lootName } };
  if (type === 'Devotion') {
    const pair = 'lootNames' in reward! ? reward.lootNames : undefined;
    return pair === undefined
      ? undefined
      : {
          rewardType: 'Devotion',
          payload: { kind: 'DevotionPair', chosenSource: pair[0], spurnedSource: pair[1] },
        };
  }
  return { rewardType: type };
}

/**
 * How many times the room's uses record its entered reward: under its type's
 * name and every name its acquisition roles are used by, a god's reward also
 * under the god's loot name. A room reward records only `lootName`, so a reward
 * whose type needs a god it does not name (Devotion's pair) is undefined.
 */
export function roomRewardUseCount(catalog: Catalog, room: RunRecordRoom): number | undefined {
  const type = room.reward?.type;
  if (type === undefined) return undefined;
  const lootName = room.reward?.lootName;
  const declaration = catalog.rewards.rewardTypes.byKey[type];
  if (declaration?.payloadDomain !== undefined && lootName === undefined) return undefined;
  const offer = (lootName === undefined || declaration === undefined
    ? undefined
    : locallyValidRewardOffers(catalog.rewards, type).find(
        (candidate) => offerGod(candidate) === lootName,
      )) ?? { rewardType: type };
  const names = new Set([
    type,
    ...(lootName === undefined ? [] : [lootName]),
    ...(declaration?.acquisitionRoles.values ?? []).flatMap((role) => {
      const name = pickupUseName(catalog.rewards, offer, role.key);
      return name === undefined ? [] : [name];
    }),
  ]);
  return [...names].reduce((count, name) => count + (room.uses[name] ?? 0), 0);
}

/**
 * The rarity rise a room's fountain made: with the Phial, a fountain raises
 * one boon's rarity, the room's one recorded rarity change. Fountain rooms
 * hold no encounter, so nothing else that rises a rarity alone fires there.
 */
export function fountainRarityRise(
  catalog: Catalog,
  room: RunRecordRoom,
): RunRecordTraitUpgrade | undefined {
  if (!usedFountain(catalog, room)) return undefined;
  const raised = room.traits.upgraded.filter(
    (upgrade) =>
      upgrade.from.rarity !== undefined &&
      upgrade.to.rarity !== undefined &&
      upgrade.from.rarity !== upgrade.to.rarity,
  );
  return raised.length === 1 ? raised[0] : undefined;
}

/** Whether the room's uses record a health fountain. */
export function usedFountain(catalog: Catalog, room: RunRecordRoom): boolean {
  return catalog.roomFeatureObjects.healthFountainObjectNames.some(
    (name) => (room.uses[name] ?? 0) > 0,
  );
}
