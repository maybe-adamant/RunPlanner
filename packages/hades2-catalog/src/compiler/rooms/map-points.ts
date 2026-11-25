import type {
  RoomMapDirection,
  RoomMapEntryPair,
  RoomMapExitDoor,
  RoomMapNpcPoint,
  RoomMapPoint,
  RoomMapPoints,
  RoomMapShipWheel,
} from '@run-planner/engine/catalog-schema';

import type { RawRoomDeclaration } from '../../declarations/index';
import { requireNonEmpty, requirePositiveInteger } from '../common';
import { fail } from '../errors';

function normalizePoint(point: RoomMapPoint, path: string): RoomMapPoint {
  requirePositiveInteger(point.id, `${path}.id`);
  if (!Number.isFinite(point.x)) fail(`${path}.x`, 'must be a finite number');
  if (!Number.isFinite(point.y)) fail(`${path}.y`, 'must be a finite number');
  return Object.freeze({ id: point.id, x: point.x, y: point.y });
}

/** The room's ObjectIds by position: a point shared by two families must stand in one place. */
type SeenPoints = Map<number, RoomMapPoint>;

function claimPoint(point: RoomMapPoint, seen: SeenPoints, path: string): void {
  const earlier = seen.get(point.id);
  if (earlier !== undefined && (earlier.x !== point.x || earlier.y !== point.y))
    fail(`${path}.id`, `stands ${point.id} apart from its place in an earlier family`);
  seen.set(point.id, point);
}

function normalizeFamily<T extends RoomMapPoint>(
  points: readonly T[],
  seen: SeenPoints,
  path: string,
  normalize: (point: T, path: string) => T,
): readonly T[] {
  return Object.freeze(
    points.map((point, index) => {
      const pointPath = `${path}[${index}]`;
      const normalized = normalize(point, pointPath);
      if (index > 0 && normalized.id <= points[index - 1]!.id)
        fail(`${pointPath}.id`, 'must ascend');
      claimPoint(normalized, seen, pointPath);
      return normalized;
    }),
  );
}

function normalizeOwnPoint(point: RoomMapPoint, seen: SeenPoints, path: string): RoomMapPoint {
  const normalized = normalizePoint(point, path);
  claimPoint(normalized, seen, path);
  return normalized;
}

function normalizeNpcPoint(point: RoomMapNpcPoint, path: string): RoomMapNpcPoint {
  return Object.freeze({
    ...normalizePoint(point, path),
    unitName: requireNonEmpty(point.unitName, `${path}.unitName`),
  });
}

function normalizeShipWheel(
  wheel: RoomMapShipWheel,
  seen: SeenPoints,
  path: string,
): RoomMapShipWheel {
  const point = normalizeOwnPoint(wheel, seen, path);
  const offer = (spot: { readonly x: number; readonly y: number }, spotPath: string) => {
    if (!Number.isFinite(spot.x)) fail(`${spotPath}.x`, 'must be a finite number');
    if (!Number.isFinite(spot.y)) fail(`${spotPath}.y`, 'must be a finite number');
    return Object.freeze({ x: spot.x, y: spot.y });
  };
  return Object.freeze({
    ...point,
    leftOffer: offer(wheel.leftOffer, `${path}.leftOffer`),
    rightOffer: offer(wheel.rightOffer, `${path}.rightOffer`),
  });
}

const mapDirections: ReadonlySet<string> = new Set<RoomMapDirection>([
  'Left',
  'Right',
  'North',
  'East',
  'South',
  'West',
]);

function normalizeDirection(direction: RoomMapDirection, path: string): RoomMapDirection {
  if (!mapDirections.has(direction)) fail(path, 'must be a map direction');
  return direction;
}

function normalizeExitDoor(
  door: RoomMapExitDoor,
  path: string,
  heroExitIds: ReadonlySet<number>,
  standsAtHeroStartId: number | undefined,
): RoomMapExitDoor {
  if (heroExitIds.size === 0 ? door.heroExitId !== undefined : !heroExitIds.has(door.heroExitId!))
    fail(`${path}.heroExitId`, 'must name the nearest of the room HeroExits, when it has any');
  if ((door.exitDirection === undefined) !== (door.heroExitId === undefined))
    fail(`${path}.exitDirection`, 'must accompany heroExitId');
  return Object.freeze({
    ...normalizePoint(door, path),
    obstacleName: requireNonEmpty(door.obstacleName, `${path}.obstacleName`),
    ...(door.heroExitId === undefined
      ? {}
      : {
          heroExitId: door.heroExitId,
          exitDirection: normalizeDirection(door.exitDirection!, `${path}.exitDirection`),
        }),
    ...(standsAtHeroStartId === undefined ? {} : { standsAtHeroStartId }),
  });
}

function normalizeEntryPairs(
  pairs: readonly RoomMapEntryPair[],
  heroStarts: readonly RoomMapPoint[],
  heroEnds: readonly RoomMapPoint[],
  path: string,
): readonly RoomMapEntryPair[] {
  if (pairs.length !== heroStarts.length) fail(path, 'must pair each HeroStart once');
  const endIds = new Set(heroEnds.map((end) => end.id));
  return Object.freeze(
    pairs.map((pair, index) => {
      const pairPath = `${path}[${index}]`;
      if (pair.startPointId !== heroStarts[index]!.id)
        fail(`${pairPath}.startPointId`, 'must follow heroStarts order');
      if (!endIds.has(pair.endPointId)) fail(`${pairPath}.endPointId`, 'must name a HeroEnd');
      return Object.freeze({
        startPointId: pair.startPointId,
        endPointId: pair.endPointId,
        ...(pair.direction === undefined
          ? {}
          : { direction: normalizeDirection(pair.direction, `${pairPath}.direction`) }),
      });
    }),
  );
}

/** The room's exits' declared door `HeroStart`s, by door ObjectId. */
export function declaredDoorHeroStarts(
  room: Pick<RawRoomDeclaration, 'exits'>,
  path: string,
): ReadonlyMap<number, number> {
  const placements = new Map<number, number>();
  room.exits.forEach((exit, index) => {
    if (exit.standsAtHeroStart === undefined) return;
    const exitPath = `${path}.exits[${index}].standsAtHeroStart`;
    const doorId = requirePositiveInteger(exit.standsAtHeroStart.doorId, `${exitPath}.doorId`);
    if (placements.has(doorId)) fail(`${exitPath}.doorId`, `repeats door ${doorId}`);
    placements.set(
      doorId,
      requirePositiveInteger(exit.standsAtHeroStart.heroStartId, `${exitPath}.heroStartId`),
    );
  });
  return placements;
}

/**
 * One room's map points: each family ascending, an ObjectId shared by families
 * at one position, door exits and entry pairs naming the room's own points.
 * `doorHeroStarts` places the room's declared doors at their `HeroStart`s.
 */
export function normalizeRoomMapPoints(
  raw: RoomMapPoints,
  doorHeroStarts: ReadonlyMap<number, number>,
  path: string,
): RoomMapPoints {
  const seen: SeenPoints = new Map();
  const family = (points: readonly RoomMapPoint[], key: string) =>
    normalizeFamily(points, seen, `${path}.${key}`, normalizePoint);
  const optionalFamily = (points: readonly RoomMapPoint[] | undefined, key: string) =>
    points === undefined ? undefined : family(points, key);
  const challengeSwitchAnchors = family(raw.challengeSwitchAnchors, 'challengeSwitchAnchors');
  if (
    raw.wellAnchorId !== undefined &&
    !challengeSwitchAnchors.some((anchor) => anchor.id === raw.wellAnchorId)
  )
    fail(`${path}.wellAnchorId`, 'must name one of the room challenge switch anchors');
  const fieldsCagePoints = optionalFamily(raw.fieldsCagePoints, 'fieldsCagePoints');
  const fieldsOptionalPoints = optionalFamily(raw.fieldsOptionalPoints, 'fieldsOptionalPoints');
  const cocoonRewardPoints = optionalFamily(raw.cocoonRewardPoints, 'cocoonRewardPoints');
  const foePoints = optionalFamily(raw.foePoints, 'foePoints');
  if (foePoints?.length === 0) fail(`${path}.foePoints`, 'must name a point when present');
  const npcPoints =
    raw.npcPoints === undefined
      ? undefined
      : normalizeFamily(raw.npcPoints, seen, `${path}.npcPoints`, normalizeNpcPoint);
  const heroStarts = family(raw.heroStarts, 'heroStarts');
  const heroEnds = family(raw.heroEnds, 'heroEnds');
  const heroExits = family(raw.heroExits, 'heroExits');
  const heroExitIds = new Set(heroExits.map((heroExit) => heroExit.id));
  for (const [doorId, heroStartId] of doorHeroStarts) {
    if (!raw.exitDoors.some((door) => door.id === doorId))
      fail(`${path}.exitDoors`, `has no door ${doorId} to stand at a HeroStart`);
    if (!heroStarts.some((start) => start.id === heroStartId))
      fail(`${path}.heroStarts`, `has no HeroStart ${heroStartId} for door ${doorId}`);
  }
  return Object.freeze({
    exitDoors: normalizeFamily(raw.exitDoors, seen, `${path}.exitDoors`, (door, doorPath) =>
      normalizeExitDoor(door, doorPath, heroExitIds, doorHeroStarts.get(door.id)),
    ),
    heroStarts,
    heroEnds,
    heroExits,
    entryPairs: normalizeEntryPairs(raw.entryPairs, heroStarts, heroEnds, `${path}.entryPairs`),
    secretPoints: family(raw.secretPoints, 'secretPoints'),
    challengeSwitchAnchors,
    ...(raw.wellAnchorId === undefined ? {} : { wellAnchorId: raw.wellAnchorId }),
    ...(fieldsCagePoints === undefined ? {} : { fieldsCagePoints }),
    ...(fieldsOptionalPoints === undefined ? {} : { fieldsOptionalPoints }),
    ...(cocoonRewardPoints === undefined ? {} : { cocoonRewardPoints }),
    ...(raw.shipWheel === undefined
      ? {}
      : { shipWheel: normalizeShipWheel(raw.shipWheel, seen, `${path}.shipWheel`) }),
    lootPoints: family(raw.lootPoints, 'lootPoints'),
    ...(raw.rewardPoint === undefined
      ? {}
      : { rewardPoint: normalizeOwnPoint(raw.rewardPoint, seen, `${path}.rewardPoint`) }),
    freeSpotPool: family(raw.freeSpotPool, 'freeSpotPool'),
    ...(npcPoints === undefined ? {} : { npcPoints }),
    ...(raw.erisPoint === undefined
      ? {}
      : { erisPoint: normalizeOwnPoint(raw.erisPoint, seen, `${path}.erisPoint`) }),
    ...(foePoints === undefined ? {} : { foePoints }),
    ...(raw.contractPedestalPoint === undefined
      ? {}
      : {
          contractPedestalPoint: normalizeOwnPoint(
            raw.contractPedestalPoint,
            seen,
            `${path}.contractPedestalPoint`,
          ),
        }),
    ...(raw.contractExitPoint === undefined
      ? {}
      : {
          contractExitPoint: normalizeOwnPoint(
            raw.contractExitPoint,
            seen,
            `${path}.contractExitPoint`,
          ),
        }),
    ...(raw.healthFountainPoint === undefined
      ? {}
      : {
          healthFountainPoint: normalizeOwnPoint(
            raw.healthFountainPoint,
            seen,
            `${path}.healthFountainPoint`,
          ),
        }),
    ...(raw.keepsakeRackPoint === undefined
      ? {}
      : {
          keepsakeRackPoint: normalizeOwnPoint(
            raw.keepsakeRackPoint,
            seen,
            `${path}.keepsakeRackPoint`,
          ),
        }),
  });
}
