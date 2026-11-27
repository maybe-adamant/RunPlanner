import {
  ROOM_OBJECT_KEYS,
  type CatalogCollection,
  type ResourceFamily,
  type RoomFeatureObjectsDeclaration,
  type RoomObjectDeclaration,
} from '@run-planner/engine/catalog-schema';

import { createCollection, optionalShortLabel, requireNonEmpty } from './common';
import { fail } from './errors';

export function normalizeRoomFeatureObjects(
  raw: RoomFeatureObjectsDeclaration,
): RoomFeatureObjectsDeclaration {
  const path = 'roomFeatureObjects';
  const fountains = raw.healthFountainObjectNames.map((name, index) =>
    requireNonEmpty(name, `${path}.healthFountainObjectNames[${index}]`),
  );
  if (fountains.length === 0) fail(`${path}.healthFountainObjectNames`, 'must not be empty');
  if (new Set(fountains).size !== fountains.length)
    fail(`${path}.healthFountainObjectNames`, 'must not repeat a name');
  return Object.freeze({
    stygianWell: Object.freeze({
      objectName: requireNonEmpty(raw.stygianWell.objectName, `${path}.stygianWell.objectName`),
      screenName: requireNonEmpty(raw.stygianWell.screenName, `${path}.stygianWell.screenName`),
    }),
    hermesShrine: Object.freeze({
      objectName: requireNonEmpty(raw.hermesShrine.objectName, `${path}.hermesShrine.objectName`),
    }),
    purgingPool: Object.freeze({
      objectName: requireNonEmpty(raw.purgingPool.objectName, `${path}.purgingPool.objectName`),
      screenName: requireNonEmpty(raw.purgingPool.screenName, `${path}.purgingPool.screenName`),
    }),
    healthFountainObjectNames: Object.freeze(fountains),
  });
}

/** Every room object the player uses, each named once. */
export function normalizeRoomObjects(
  raw: readonly RoomObjectDeclaration[],
): CatalogCollection<RoomObjectDeclaration> {
  const objects = createCollection(
    raw.map((object, index) => {
      const path = `roomObjects[${index}]`;
      if (!ROOM_OBJECT_KEYS.includes(object.key))
        fail(`${path}.key`, `unknown room object ${String(object.key)}`);
      const label = requireNonEmpty(object.label, `${path}.label`);
      return Object.freeze({
        key: object.key,
        label,
        ...optionalShortLabel(object.shortLabel, label, `${path}.shortLabel`),
      });
    }),
    'roomObjects',
    (object) => object.key,
  );
  if (objects.values.length !== ROOM_OBJECT_KEYS.length)
    fail('roomObjects', 'must declare every room object');
  return objects;
}

const RESOURCE_FAMILIES: readonly ResourceFamily[] = ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'];

export function normalizeResourceElementTools(
  raw: Readonly<Record<ResourceFamily, string>>,
): Readonly<Record<ResourceFamily, string>> {
  const path = 'resourceElementTools';
  if (
    Object.keys(raw).length !== RESOURCE_FAMILIES.length ||
    RESOURCE_FAMILIES.some((family) => !(family in raw))
  )
    fail(path, 'must name exactly one tool per resource family');
  const tools = RESOURCE_FAMILIES.map((family) =>
    requireNonEmpty(raw[family], `${path}.${family}`),
  );
  if (new Set(tools).size !== tools.length) fail(path, 'must not share a tool between families');
  return Object.freeze(
    Object.fromEntries(RESOURCE_FAMILIES.map((family, index) => [family, tools[index]!])),
  ) as Readonly<Record<ResourceFamily, string>>;
}
