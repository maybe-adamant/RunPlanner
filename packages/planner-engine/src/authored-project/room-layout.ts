import type { Catalog, RoomDeclaration } from '../catalog-schema';
import { challengeSwitchHost } from './acquisition/challenge-switch';
import type { RoomAnchorObjectKind } from './addresses';
import { routePurgingPool, routeRoomShop } from './route-profile';
import type { RoomLayout, RoomObjectAnchorId, RoomOccurrence } from './model';
import {
  expectExactKeys,
  expectPositiveInteger,
  expectRecord,
  failProjectDocument,
} from './validation';

/** The `HeroStart` ids a room can be entered at; empty for a room without map points. */
export function roomHeroStartIds(room: RoomDeclaration): readonly number[] {
  return room.mapPoints?.heroStarts.map((start) => start.id) ?? [];
}

/** The room's `ChallengeSwitchBase` anchor ids. */
export function roomObjectAnchorIds(room: RoomDeclaration): readonly number[] {
  return room.mapPoints?.challengeSwitchAnchors.map((anchor) => anchor.id) ?? [];
}

/**
 * The room layout's static domain: an entry must be one of the room's
 * `HeroStart`s. Whether it is possible where the room is entered is a finding.
 */
export function roomLayoutIssue(room: RoomDeclaration, layout: RoomLayout): string | undefined {
  if (layout.flipped === undefined && layout.entryStartPointId === undefined)
    return 'must set flipped or entryStartPointId; absence is the unset layout';
  if (
    layout.entryStartPointId !== undefined &&
    !roomHeroStartIds(room).includes(layout.entryStartPointId)
  )
    return `entry ${layout.entryStartPointId} is not a HeroStart of ${room.gameName}`;
  return undefined;
}

export function decodeRoomLayout(value: unknown, room: RoomDeclaration, path: string): RoomLayout {
  const raw = expectRecord(value, path);
  const hasFlipped = Object.hasOwn(raw, 'flipped');
  const hasEntry = Object.hasOwn(raw, 'entryStartPointId');
  expectExactKeys(
    raw,
    [...(hasFlipped ? ['flipped'] : []), ...(hasEntry ? ['entryStartPointId'] : [])],
    path,
  );
  if (hasFlipped && typeof raw.flipped !== 'boolean')
    failProjectDocument(`${path}.flipped`, 'must be boolean');
  const layout: RoomLayout = Object.freeze({
    ...(hasFlipped ? { flipped: raw.flipped as boolean } : {}),
    ...(hasEntry
      ? {
          entryStartPointId: expectPositiveInteger(
            raw.entryStartPointId,
            `${path}.entryStartPointId`,
          ),
        }
      : {}),
  });
  const issue = roomLayoutIssue(room, layout);
  if (issue !== undefined) failProjectDocument(path, issue);
  return layout;
}

/** The occurrence with its layout replaced; an empty layout removes the field. */
export function withRoomLayout(
  occurrence: RoomOccurrence,
  layout: RoomLayout | undefined,
): RoomOccurrence {
  const { layout: _previous, ...rest } = occurrence;
  void _previous;
  return Object.freeze(
    layout === undefined || (layout.flipped === undefined && layout.entryStartPointId === undefined)
      ? rest
      : { ...rest, layout: Object.freeze({ ...layout }) },
  );
}

type AnchoredLeaf = { readonly anchorId?: RoomObjectAnchorId };

/** The present room object's leaf, which owns its optional anchor. */
export function roomAnchorObjectLeaf(
  occurrence: RoomOccurrence,
  object: RoomAnchorObjectKind,
): AnchoredLeaf | undefined {
  return occurrence[object];
}

/**
 * Native spawn order: each eligible object in turn takes a random free anchor
 * (some Postboss rooms pin the Well's), so order decides capacity.
 */
export const ROOM_ANCHOR_OBJECT_ORDER = Object.freeze([
  'stygianWell',
  'purgingPool',
  'hermesShrine',
  'challengeSwitch',
] as const satisfies readonly RoomAnchorObjectKind[]);

/** A room's anchor objects, each present one with its optional stored anchor. */
export type RoomAnchorObjectLeaves = { readonly gameName: string } & {
  readonly [Kind in RoomAnchorObjectKind]?: { readonly anchorId?: RoomObjectAnchorId } | undefined;
};

/** Native can spawn the object in this room on this route; only a hosted object holds an anchor. */
export function roomAnchorObjectHosted(
  catalog: Catalog,
  gameName: string,
  routeKey: string,
  kind: RoomAnchorObjectKind,
): boolean {
  const room = catalog.rooms.byKey[gameName];
  switch (kind) {
    case 'stygianWell': {
      const shop = routeRoomShop(room, routeKey);
      return shop !== undefined && (shop.forced || shop.spawnChance > 0);
    }
    case 'purgingPool':
      return routePurgingPool(room, routeKey) !== undefined;
    case 'hermesShrine': {
      const shop = room?.surfaceShop;
      return shop !== undefined && (shop.forced || shop.spawnChance > 0);
    }
    case 'challengeSwitch':
      return room !== undefined && challengeSwitchHost(catalog, gameName) !== undefined;
  }
}

/**
 * An anchor is left for the Shrine once the hosted Well and Pool, which native
 * spawns before it, take theirs; the switch spawns after it.
 */
export function hermesShrineAnchorFree(
  catalog: Catalog,
  room: RoomAnchorObjectLeaves,
  routeKey: string,
): boolean {
  const anchorCount = catalog.rooms.byKey[room.gameName]?.challengeSwitchAnchorCount ?? 0;
  const earlier = ROOM_ANCHOR_OBJECT_ORDER.slice(
    0,
    ROOM_ANCHOR_OBJECT_ORDER.indexOf('hermesShrine'),
  );
  const held = earlier.filter(
    (kind) =>
      room[kind] !== undefined && roomAnchorObjectHosted(catalog, room.gameName, routeKey, kind),
  ).length;
  return held < anchorCount;
}

/**
 * The present Shrine is a store without its object: its anchor is None, or
 * still blank where no anchor is free for it, which first reach fills with None.
 */
export function hermesShrineWithoutObject(
  catalog: Catalog,
  room: RoomAnchorObjectLeaves,
  routeKey: string,
): boolean {
  const shrine = room.hermesShrine;
  if (shrine === undefined) return false;
  return (
    shrine.anchorId === 'none' ||
    (shrine.anchorId === undefined && !hermesShrineAnchorFree(catalog, room, routeKey))
  );
}

/** The occurrence with one present object's anchor replaced; undefined clears it. */
export function withRoomObjectAnchor(
  occurrence: RoomOccurrence,
  object: RoomAnchorObjectKind,
  anchorId: RoomObjectAnchorId | undefined,
): RoomOccurrence {
  const leaf = occurrence[object];
  if (leaf === undefined) throw new Error(`${occurrence.gameName} has no ${object}`);
  const { anchorId: _previous, ...rest } = leaf as AnchoredLeaf;
  void _previous;
  return Object.freeze({
    ...occurrence,
    [object]: Object.freeze(anchorId === undefined ? rest : { ...rest, anchorId }),
  });
}

/**
 * Splits a stored object leaf's `anchorId` from the rest, which its own codec
 * decodes; the anchor must be one of the room's anchors, or `none` where
 * `none` is admitted (the Shrine).
 */
export function decodeObjectAnchor(
  value: unknown,
  room: RoomDeclaration,
  path: string,
  admitsNone = false,
): { readonly leaf: unknown; readonly anchorId?: RoomObjectAnchorId } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { leaf: value };
  const record = value as Record<string, unknown>;
  if (!Object.hasOwn(record, 'anchorId')) return { leaf: value };
  const { anchorId: raw, ...leaf } = record;
  if (admitsNone && raw === 'none') return { leaf, anchorId: 'none' };
  const anchorId = expectPositiveInteger(raw, `${path}.anchorId`);
  if (!roomObjectAnchorIds(room).includes(anchorId))
    failProjectDocument(`${path}.anchorId`, `is not a ChallengeSwitchBase of ${room.gameName}`);
  return { leaf, anchorId };
}

/** A decoded leaf with its anchor restored, last like every later edit appends it. */
export function attachObjectAnchor<T extends object>(
  leaf: T,
  anchorId: RoomObjectAnchorId | undefined,
): T {
  return anchorId === undefined ? leaf : (Object.freeze({ ...leaf, anchorId }) as T);
}
