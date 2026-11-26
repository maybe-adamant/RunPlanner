import type { RoomAnchorObjectKind } from '../../authored-project/addresses';
import {
  ROOM_ANCHOR_OBJECT_ORDER,
  hermesShrineWithoutObject,
  roomAnchorObjectHosted,
  roomObjectAnchorIds,
  type RoomAnchorObjectLeaves,
} from '../../authored-project/room-layout';
import { stableChoice } from '../../authored-project/stable-hash';
import type { RoomObjectAnchorId } from '../../authored-project/model';
import type { Catalog } from '../../catalog-schema';

/**
 * Where a present object stands: its stored anchor (kept even where it is
 * invalid), the Well's pin, or, while none is stored, its stable draw, which
 * settlement stores once the walk reaches the room. A Shrine no anchor is left
 * for draws `none`: its store stands without the object.
 */
export interface RoomObjectAnchorPosition {
  readonly anchorId: RoomObjectAnchorId;
  readonly source: 'stored' | 'pinned' | 'drawn';
}

/**
 * Every present object's anchor. Hosted objects without a stored anchor claim
 * in native order, each drawing its stable best of the anchors no stored
 * anchor, pin or earlier claim holds; an object past the room's anchor count,
 * or left no free anchor, has none. A Shrine without its object (stored `none`,
 * or blank past the count, which draws `none`) holds no anchor.
 */
export function roomObjectAnchorPositions(
  catalog: Catalog,
  room: RoomAnchorObjectLeaves,
  routeKey: string,
  /** The occurrence's semantic key, which seeds its draws. */
  ownerKey: string,
): ReadonlyMap<RoomAnchorObjectKind, RoomObjectAnchorPosition> {
  const declaration = catalog.rooms.byKey[room.gameName];
  const anchorCount = declaration?.challengeSwitchAnchorCount ?? 0;
  const anchorIds = declaration === undefined ? [] : roomObjectAnchorIds(declaration);
  const pin = declaration?.mapPoints?.wellAnchorId;
  const positions = new Map<RoomAnchorObjectKind, RoomObjectAnchorPosition>();
  const taken = new Set<number>(pin === undefined ? [] : [pin]);
  for (const kind of ROOM_ANCHOR_OBJECT_ORDER) {
    const anchorId = room[kind]?.anchorId;
    if (anchorId === undefined) continue;
    positions.set(kind, Object.freeze({ anchorId, source: 'stored' }));
    if (anchorId !== 'none') taken.add(anchorId);
  }
  let held = 0;
  for (const kind of ROOM_ANCHOR_OBJECT_ORDER) {
    if (room[kind] === undefined || !roomAnchorObjectHosted(catalog, room.gameName, routeKey, kind))
      continue;
    // A Shrine without its object holds no anchor, so the switch after it may.
    if (kind === 'hermesShrine' && hermesShrineWithoutObject(catalog, room, routeKey)) {
      if (!positions.has(kind))
        positions.set(kind, Object.freeze({ anchorId: 'none', source: 'drawn' }));
      continue;
    }
    const slot = held;
    held += 1;
    if (positions.has(kind) || slot >= anchorCount) continue;
    if (kind === 'stygianWell' && pin !== undefined) {
      positions.set(kind, Object.freeze({ anchorId: pin, source: 'pinned' }));
      continue;
    }
    const anchorId = stableChoice(
      `${ownerKey}|anchor:${kind}`,
      anchorIds.filter((id) => !taken.has(id)),
    );
    if (anchorId === undefined) continue;
    positions.set(kind, Object.freeze({ anchorId, source: 'drawn' }));
    taken.add(anchorId);
  }
  return positions;
}
