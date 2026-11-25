import type {
  WorkspaceRoomMap,
  WorkspaceRoomMapPoint,
} from '@planner/projections/structured-workspace';

/**
 * A room image's capture: its pixel size, the camera target at its centre and
 * the pixels per world unit.
 */
export interface RoomMapCalibration {
  readonly width: number;
  readonly height: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly scale: number;
}

/** A map thing's place on the image, in percent of its width and height. */
export interface RoomMapMarkerPosition {
  readonly left: number;
  readonly top: number;
}

/**
 * An entry the capture leaves out of frame: drawn at the frame's edge, with the
 * sides it lies beyond.
 */
export interface RoomMapOffFrame {
  readonly x?: 'left' | 'right';
  readonly y?: 'above' | 'below';
}

/**
 * The room's own points as entered, the Overview's map: entries, object anchors, Ephyra side
 * doors, Chaos points with the gate's spawn, Fields points, stock spots, and where its exits,
 * Contract door and Ship wheel stand. An exit is a place only: what lies behind it is a
 * Timeline fact.
 */
export interface RoomMapMarkers {
  /** Each exit; one standing at an entry names it. */
  readonly doors: readonly (RoomMapMarkerPosition & {
    readonly id: number;
    readonly entryId?: number;
  })[];
  readonly contractExit?: RoomMapMarkerPosition & { readonly id: number };
  readonly wheel?: RoomMapMarkerPosition & { readonly id: number };
  readonly sideDoors: readonly (RoomMapMarkerPosition & {
    readonly id: number;
    readonly slotKey: string;
  })[];
  readonly entries: readonly (RoomMapMarkerPosition & {
    readonly id: number;
    readonly offFrame?: RoomMapOffFrame;
  })[];
  readonly anchors: readonly (RoomMapMarkerPosition & { readonly id: number })[];
  readonly chaosPoints: readonly (RoomMapMarkerPosition & { readonly id: number })[];
  readonly chaosGate?: RoomMapMarkerPosition & { readonly id: number };
  readonly fieldsCagePoints: readonly (RoomMapMarkerPosition & { readonly id: number })[];
  readonly fieldsOptionalPoints: readonly (RoomMapMarkerPosition & { readonly id: number })[];
  readonly shopItems: readonly (RoomMapMarkerPosition & {
    readonly id: number;
    readonly offerKey: string;
  })[];
  readonly contractPedestal?: RoomMapMarkerPosition & { readonly id: number };
}

/**
 * The room's ways out as the Timeline opens them: each door by its number, the Contract door
 * and the Ship wheel's offer spots.
 */
export interface RoomMapExitMarkers {
  readonly doors: readonly (RoomMapMarkerPosition & {
    readonly id: number;
    readonly doorIndex?: number;
    /** The entry the door stands at, one place with it for planning. */
    readonly entryId?: number;
  })[];
  readonly contractExit?: RoomMapMarkerPosition & { readonly id: number };
  readonly wheel?: RoomMapMarkerPosition & {
    readonly id: number;
    readonly leftOffer: RoomMapMarkerPosition;
    readonly rightOffer: RoomMapMarkerPosition;
  };
}

/** Display-only moves of an image's points by id, in percent of the unflipped image. */
export type RoomMapNudges = Readonly<Record<number, RoomMapMarkerPosition>>;

/** One world point's place on its room's calibrated, unflipped image. */
export function roomMapPosition(
  point: Pick<WorkspaceRoomMapPoint, 'x' | 'y'>,
  calibration: RoomMapCalibration,
): RoomMapMarkerPosition {
  return {
    left:
      ((calibration.width / 2 + calibration.scale * (point.x - calibration.targetX)) /
        calibration.width) *
      100,
    top:
      ((calibration.height / 2 + calibration.scale * (point.y - calibration.targetY)) /
        calibration.height) *
      100,
  };
}

/** One world point's place on its room's image, mirrored with a flipped room (x' = width - x). */
export function roomMapPlace(
  point: Pick<WorkspaceRoomMapPoint, 'x' | 'y'>,
  calibration: RoomMapCalibration,
  flipped: boolean,
): RoomMapMarkerPosition {
  const { left, top } = roomMapPosition(point, calibration);
  return { left: flipped ? 100 - left : left, top };
}

/** A point's place on its image, moved by its nudge before a flipped room mirrors it. */
function nudgedPlace(
  point: Pick<WorkspaceRoomMapPoint, 'x' | 'y'> & { readonly id?: number },
  calibration: RoomMapCalibration,
  flipped: boolean,
  nudges: RoomMapNudges,
): RoomMapMarkerPosition {
  const nudge = point.id === undefined ? undefined : nudges[point.id];
  const { left, top } = roomMapPosition(point, calibration);
  const moved = nudge === undefined ? left : left + nudge.left;
  return { left: flipped ? 100 - moved : moved, top: nudge === undefined ? top : top + nudge.top };
}

/** A door standing at an entry takes the entry's display nudge, so the two stay one place. */
function atEntry(
  door: Pick<WorkspaceRoomMapPoint, 'id' | 'x' | 'y'> & { readonly entryId?: number },
): Pick<WorkspaceRoomMapPoint, 'id' | 'x' | 'y'> {
  return { id: door.entryId ?? door.id, x: door.x, y: door.y };
}

/** How far inside the frame, in percent, an off-frame entry is anchored. */
const offFrameInset = { x: 0.5, y: 0.5 } as const;

/** Keeps a position on the frame, naming the sides it lay beyond. */
function inFrame(marker: RoomMapMarkerPosition): RoomMapMarkerPosition & {
  readonly offFrame?: RoomMapOffFrame;
} {
  const clamp = (value: number, inset: number) => Math.min(Math.max(value, inset), 100 - inset);
  const x = marker.left < 0 ? 'left' : marker.left > 100 ? 'right' : undefined;
  const y = marker.top < 0 ? 'above' : marker.top > 100 ? 'below' : undefined;
  if (x === undefined && y === undefined) return marker;
  return {
    left: x === undefined ? marker.left : clamp(marker.left, offFrameInset.x),
    top: y === undefined ? marker.top : clamp(marker.top, offFrameInset.y),
    offFrame: Object.freeze({
      ...(x === undefined ? {} : { x }),
      ...(y === undefined ? {} : { y }),
    }),
  };
}

/**
 * Places the room's own points on its calibrated image. A flipped room shows
 * its image mirrored, each point at the mirrored pixel (x' = width - x). An
 * entry outside the captured frame is drawn at its edge.
 */
export function roomMapMarkers(
  map: WorkspaceRoomMap,
  calibration: RoomMapCalibration,
  flipped = false,
  nudges: RoomMapNudges = {},
): RoomMapMarkers {
  const place = (point: Pick<WorkspaceRoomMapPoint, 'id' | 'x' | 'y'>): RoomMapMarkerPosition =>
    nudgedPlace(point, calibration, flipped, nudges);
  const spot = (point: Pick<WorkspaceRoomMapPoint, 'id' | 'x' | 'y'>) =>
    Object.freeze({ id: point.id, ...place(point) });
  return Object.freeze({
    doors: Object.freeze(
      map.doors.map((door) =>
        door.entryId === undefined
          ? spot(door)
          : Object.freeze({ id: door.id, entryId: door.entryId, ...place(atEntry(door)) }),
      ),
    ),
    ...(map.contractExit === undefined ? {} : { contractExit: spot(map.contractExit) }),
    ...(map.wheel === undefined ? {} : { wheel: spot(map.wheel) }),
    sideDoors: Object.freeze(
      map.sideDoors.map((door) =>
        Object.freeze({ id: door.id, slotKey: door.slotKey, ...place(door) }),
      ),
    ),
    entries: Object.freeze(
      map.entries.map((entry) => Object.freeze({ id: entry.id, ...inFrame(place(entry)) })),
    ),
    anchors: Object.freeze(
      map.anchors.map((anchor) => Object.freeze({ id: anchor.id, ...place(anchor) })),
    ),
    chaosPoints: Object.freeze(
      map.chaosPoints.map((point) => Object.freeze({ id: point.id, ...place(point) })),
    ),
    fieldsCagePoints: Object.freeze(
      map.fieldsCagePoints.map((point) => Object.freeze({ id: point.id, ...place(point) })),
    ),
    fieldsOptionalPoints: Object.freeze(
      map.fieldsOptionalPoints.map((point) => Object.freeze({ id: point.id, ...place(point) })),
    ),
    shopItems: Object.freeze(
      map.shopItems.map((item) =>
        Object.freeze({ id: item.id, offerKey: item.offerKey, ...place(item) }),
      ),
    ),
    ...(map.contractPedestal === undefined
      ? {}
      : {
          contractPedestal: Object.freeze({
            id: map.contractPedestal.id,
            ...place(map.contractPedestal),
          }),
        }),
    ...(map.chaosGate === undefined
      ? {}
      : { chaosGate: Object.freeze({ id: map.chaosGate.id, ...place(map.chaosGate) }) }),
  });
}

/**
 * The room's points at a Timeline moment: only its ways in and out (entries, doors, the Contract
 * door, the Ship wheel, side doors and Chaos). Its object, Fields and stock spots are the
 * Overview's setup; at a moment what stands in the room is drawn by its own things.
 */
export function liveRoomMapMarkers(markers: RoomMapMarkers): RoomMapMarkers {
  return Object.freeze({
    doors: markers.doors,
    ...(markers.contractExit === undefined ? {} : { contractExit: markers.contractExit }),
    ...(markers.wheel === undefined ? {} : { wheel: markers.wheel }),
    sideDoors: markers.sideDoors,
    entries: markers.entries,
    anchors: Object.freeze([]),
    chaosPoints: markers.chaosPoints,
    ...(markers.chaosGate === undefined ? {} : { chaosGate: markers.chaosGate }),
    fieldsCagePoints: Object.freeze([]),
    fieldsOptionalPoints: Object.freeze([]),
    shopItems: Object.freeze([]),
  });
}

/** Places the room's ways out on its calibrated image, mirrored with a flipped room. */
export function roomMapExitMarkers(
  map: WorkspaceRoomMap,
  calibration: RoomMapCalibration,
  flipped = false,
  nudges: RoomMapNudges = {},
): RoomMapExitMarkers {
  const place = (
    point: Pick<WorkspaceRoomMapPoint, 'x' | 'y'> & { readonly id?: number },
  ): RoomMapMarkerPosition => nudgedPlace(point, calibration, flipped, nudges);
  return Object.freeze({
    doors: Object.freeze(
      map.doors.map((door) =>
        Object.freeze({
          id: door.id,
          ...(door.doorIndex === undefined ? {} : { doorIndex: door.doorIndex }),
          ...(door.entryId === undefined ? {} : { entryId: door.entryId }),
          ...place(atEntry(door)),
        }),
      ),
    ),
    ...(map.contractExit === undefined
      ? {}
      : {
          contractExit: Object.freeze({ id: map.contractExit.id, ...place(map.contractExit) }),
        }),
    ...(map.wheel === undefined
      ? {}
      : {
          wheel: Object.freeze({
            id: map.wheel.id,
            ...place(map.wheel),
            leftOffer: Object.freeze(place(map.wheel.leftOffer)),
            rightOffer: Object.freeze(place(map.wheel.rightOffer)),
          }),
        }),
  });
}
