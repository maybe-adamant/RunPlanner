import { useRef, type ReactNode } from 'react';

import type { WorkspaceRoomMap } from '@planner/projections/structured-workspace';
import {
  roomMapExitMarkers,
  roomMapMarkers,
  type RoomMapExitMarkers,
  type RoomMapMarkers,
} from '@planner/projections/roomMapMarkers';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { doorArtwork } from '@planner/ui/artwork/doors/doorArtwork';
import { melinoeIcon } from '@planner/ui/artwork/player/playerArtwork';
import { isWorldArtwork, rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { roomMapCalibrations } from '@planner/ui/room-maps/roomMapCalibration';
import { useRoomMapHighlight, useRoomMapPointers, type RoomMapPointMark } from './roomMapHighlight';
import { doorModifierName, doorModifiers, type DoorChip } from '../doorSummary';
import { DoorMarkFace } from './DoorMark';
import { useMapMarkYield } from './useMapMarkYield';
import { position } from './roomMapPosition';

/** What stands on a map point: its name, icon and corner mark. */
export interface RoomMapOccupant {
  readonly label: string;
  readonly icon?: ArtworkSource | undefined;
  readonly badge?: string | undefined;
}

/**
 * The room as planned on its points: the entry it is entered at, what stands
 * on each anchor, Fields point and Shop point, and the point a control previews.
 */
export interface RoomMapPlacements {
  /** The settled or chosen entry; absent while the game picks. */
  readonly entryId?: number | undefined;
  /** The entries the game can pick from. */
  readonly entryEligible: readonly number[];
  readonly entryNumbers: ReadonlyMap<number, number>;
  readonly anchors: ReadonlyMap<number, RoomMapOccupant>;
  readonly anchorNumbers: ReadonlyMap<number, number>;
  readonly fieldsPoints: ReadonlyMap<number, RoomMapOccupant>;
  /** The Shop item standing on each offer's point at the map's stage; none once bought. */
  readonly shopItems: ReadonlyMap<string, RoomMapOccupant>;
  /** The Infernal Contract pedestal's item while it stands. */
  readonly contractPedestal?: RoomMapOccupant | undefined;
  /**
   * The point a control previews; an entry without one while the entry is
   * being picked, and a Fields point with its family's free points numbered.
   */
  readonly preview?:
    | { readonly kind: 'entry'; readonly id?: number | undefined }
    | { readonly kind: 'anchor'; readonly id: number }
    | {
        readonly kind: 'fieldsPoint';
        readonly id?: number | undefined;
        readonly marks?: readonly RoomMapPointMark[] | undefined;
      }
    | undefined;
}

const unplanned: RoomMapPlacements = Object.freeze({
  entryEligible: [],
  entryNumbers: new Map(),
  anchors: new Map(),
  anchorNumbers: new Map(),
  fieldsPoints: new Map(),
  shopItems: new Map(),
});

/**
 * Anchors, Fields points and entries: a ring at each anchor or point with what
 * stands there, and the arrival mark at the entry, on Overview and Timeline alike. While the entry is picked, each
 * entry it can pick shows its number; while the game picks among several,
 * each shows `?`. While a Fields slot is placed, each free point it can take
 * shows its number. Each standing Shop or pedestal item stands plainly on its
 * point, marked Shop or Contract where the room holds both.
 */
export function RoomMapSpots({
  entryAtDoor,
  markers,
  placements = unplanned,
}: {
  /** The settled entry a door mark stands at and draws, one mark for both. */
  readonly entryAtDoor?: number | undefined;
  readonly markers: RoomMapMarkers;
  readonly placements?: RoomMapPlacements;
}) {
  const pointers = useRoomMapPointers();
  const previewed = (kind: 'entry' | 'anchor' | 'fieldsPoint', id: number) =>
    (placements.preview?.kind === kind && placements.preview.id === id) || undefined;
  const occupantMark = (occupant: RoomMapOccupant | undefined) =>
    occupant === undefined ? null : (
      <>
        <ArtworkIcon className="artwork-label-icon" source={occupant.icon} />
        {occupant.badge === undefined ? null : (
          <span aria-hidden="true" className="text-badge room-map-number">
            {occupant.badge}
          </span>
        )}
      </>
    );
  // Only a room holding both a Shop and the pedestal marks which item is whose.
  const bothStocks = markers.shopItems.length > 0 && markers.contractPedestal !== undefined;
  const picking = placements.preview?.kind === 'entry' ? placements.preview : undefined;
  const pointMarks = new Map(
    (placements.preview?.kind === 'fieldsPoint' ? (placements.preview.marks ?? []) : []).map(
      (mark) => [mark.pointId, mark] as const,
    ),
  );
  const eligible = new Set(placements.entryEligible);
  // Picking shows every entry it can pick, numbered; otherwise the settled entry alone, or the tie.
  const entryMark = (id: number): { readonly mark?: string } | undefined => {
    if (picking !== undefined) {
      if (!eligible.has(id) && picking.id !== id) return undefined;
      const number = placements.entryNumbers.get(id);
      return number === undefined ? {} : { mark: `E${number}` };
    }
    if (placements.entryId !== undefined)
      return placements.entryId === id && entryAtDoor !== id ? {} : undefined;
    return eligible.size > 1 && eligible.has(id) ? { mark: '?' } : undefined;
  };
  return (
    <>
      {markers.anchors.map((anchor) => {
        const occupant = placements.anchors.get(anchor.id);
        const number = placements.anchorNumbers.get(anchor.id);
        return (
          <span
            aria-label={
              occupant === undefined
                ? 'Object spot'
                : `${occupant.label}${number === undefined ? '' : ` on A${number}`}`
            }
            className="room-map-point"
            data-occupied={occupant !== undefined || undefined}
            data-point="anchor"
            data-world={isWorldArtwork(occupant?.icon) || undefined}
            data-preview={previewed('anchor', anchor.id)}
            key={`anchor:${anchor.id}`}
            {...pointers({ kind: 'anchor', anchorId: anchor.id })}
            role="img"
            style={position(anchor)}
          >
            {occupantMark(occupant)}
          </span>
        );
      })}
      {[
        ...markers.fieldsCagePoints.map((point) => ['cage', point] as const),
        ...markers.fieldsOptionalPoints.map((point) => ['pickup', point] as const),
      ].map(([kind, point]) => {
        const occupant = placements.fieldsPoints.get(point.id);
        const mark = occupant === undefined ? pointMarks.get(point.id) : undefined;
        return (
          <span
            aria-label={
              occupant !== undefined
                ? occupant.label
                : mark === undefined
                  ? `Fields ${kind} point`
                  : `Fields ${kind} point ${mark.mark}`
            }
            className="room-map-point"
            data-dim={mark?.disabled === true || undefined}
            data-marked={mark !== undefined || undefined}
            data-occupied={occupant !== undefined || undefined}
            data-point={kind}
            data-world={isWorldArtwork(occupant?.icon) || undefined}
            data-preview={previewed('fieldsPoint', point.id)}
            key={`fields:${point.id}`}
            {...pointers({ kind: 'fieldsPoint', pointId: point.id })}
            role="img"
            style={position(point)}
          >
            {occupantMark(occupant)}
            {mark === undefined ? null : (
              <span aria-hidden="true" className="text-badge room-map-number">
                {mark.mark}
              </span>
            )}
          </span>
        );
      })}
      {markers.shopItems.map((item) => {
        const stock = placements.shopItems.get(item.offerKey);
        return stock === undefined ? null : (
          <span
            aria-label={bothStocks ? `${stock.label} · Shop` : stock.label}
            className="room-map-point"
            data-occupied
            data-point="stock"
            data-world={isWorldArtwork(stock.icon) || undefined}
            key={`shop:${item.id}`}
            role="img"
            style={position(item)}
          >
            <ArtworkIcon className="artwork-label-icon" source={stock.icon} />
            {bothStocks ? stockBadge(shopBadgeIcon) : null}
          </span>
        );
      })}
      {markers.contractPedestal === undefined ||
      placements.contractPedestal === undefined ? null : (
        <span
          aria-label={
            bothStocks
              ? `${placements.contractPedestal.label} · Contract`
              : placements.contractPedestal.label
          }
          className="room-map-point"
          data-occupied
          data-point="stock"
          data-world={isWorldArtwork(placements.contractPedestal.icon) || undefined}
          role="img"
          style={position(markers.contractPedestal)}
        >
          <ArtworkIcon className="artwork-label-icon" source={placements.contractPedestal.icon} />
          {bothStocks ? stockBadge(contractBadgeIcon) : null}
        </span>
      )}
      {markers.entries.map((entry) => {
        const shown = entryMark(entry.id);
        if (shown === undefined) return null;
        const number = placements.entryNumbers.get(entry.id);
        const chosen =
          picking === undefined ? placements.entryId === entry.id : picking.id === entry.id;
        return (
          <span
            aria-label={number === undefined ? 'Entry' : `Entry E${number}`}
            // Its number faces into the map, so an entry by the frame keeps it whole.
            data-badge-x={entry.left > 50 ? 'left' : undefined}
            data-badge-y={entry.top < 50 ? 'below' : undefined}
            className="room-map-entry"
            data-chosen={chosen || undefined}
            data-dim={(picking?.id !== undefined && picking.id !== entry.id) || undefined}
            data-off-frame-x={entry.offFrame?.x}
            data-off-frame-y={entry.offFrame?.y}
            data-preview={previewed('entry', entry.id)}
            data-unset={shown.mark === '?' || undefined}
            key={`entry:${entry.id}`}
            {...pointers({ kind: 'entry', pointId: entry.id })}
            role="img"
            style={position(entry)}
          >
            <RoomMapArrival />
            {shown.mark === undefined ? null : (
              <span aria-hidden="true" className="text-badge room-map-number">
                {shown.mark}
              </span>
            )}
          </span>
        );
      })}
    </>
  );
}

/** Where the room is entered: an arrow down into a ring. */
export function RoomMapArrival() {
  return (
    <svg aria-hidden="true" className="room-map-arrival" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="6.6" />
      <path d="M8 3.8v6.4M5.2 7.6 8 10.4l2.8-2.8" />
    </svg>
  );
}

/**
 * A door mark that is also the room's entry: the arrival arrow in its ring while the ring
 * holds nothing else, and the entry's band around it always.
 */
export function RoomMapDoorArrival() {
  return (
    <svg aria-hidden="true" className="room-map-door-arrival" viewBox="0 0 16 16">
      <path d="M8 3.8v6.4M5.2 7.6 8 10.4l2.8-2.8" />
    </svg>
  );
}

const shopBadgeIcon = rewardIcon('Shop');
const contractBadgeIcon = traitIcon('InfernalContractBoon');

/** The Contract door's icon in its exit ring while it is shut. */
export function ContractDoorMark() {
  return (
    <ArtworkIcon className="artwork-label-icon" source={doorArtwork.ZagContract ?? undefined} />
  );
}

const stockBadge = (icon: ArtworkSource | undefined) => (
  <span aria-hidden="true" className="room-map-point-badge">
    <ArtworkIcon className="artwork-label-icon" source={icon} />
  </span>
);

/**
 * A number on a marker's corner: a door's, as its Door row and Timeline name
 * it, or a Chaos point's position.
 */
export function RoomMapNumber({ value }: { readonly value: number | undefined }) {
  return value === undefined ? null : (
    <span aria-hidden="true" className="text-badge room-map-number">
      {value}
    </span>
  );
}

/** An Ephyra side door as planned: shut, or open on its side room, and on the Timeline its visit. */
export interface RoomMapSideDoor {
  readonly slotKey: string;
  readonly label: string;
  /** The open door's side room and reward; absent while the door stays shut. */
  readonly chip?: DoorChip;
  /**
   * Which of the main room's side visits enters it, null while none does; absent where the map
   * shows no visit order (the Overview's).
   */
  readonly visit?: number | null;
}

/**
 * The room's side doors: a chip while open, a ring while shut, each by its
 * side room's number, its visit in its name, and Melinoë at the one she is
 * back from.
 */
export function RoomMapSideDoors({
  doors,
  hero,
  markers,
  open = true,
  taken = true,
}: {
  readonly doors: readonly RoomMapSideDoor[];
  /** The side door Melinoë stands at, back from its side room. */
  readonly hero?: string | undefined;
  readonly markers: RoomMapMarkers;
  /** The room's doors have opened. */
  readonly open?: boolean;
  /** The side visits have been made. */
  readonly taken?: boolean;
}) {
  const highlight = useRoomMapHighlight();
  const pointers = useRoomMapPointers();
  return markers.sideDoors.map((marker) => {
    const door = doors.find((candidate) => candidate.slotKey === marker.slotKey);
    if (door === undefined) return null;
    const shown = open && door.chip !== undefined;
    const visit = door.visit ?? undefined;
    const visited = taken && visit !== undefined;
    const state =
      door.chip === undefined
        ? 'Closed'
        : door.visit === undefined
          ? 'Open'
          : visited
            ? `Visit ${visit}`
            : 'Not visited';
    const here = hero === door.slotKey;
    return (
      <span
        aria-label={[
          door.label,
          state,
          ...(shown && door.chip !== undefined
            ? doorModifiers(door.chip).map((modifier) => doorModifierName[modifier])
            : []),
          ...(here ? ['Melinoë'] : []),
        ].join(' · ')}
        className="room-map-door"
        data-closed={!shown || undefined}
        data-preview={
          (highlight?.kind === 'sideDoor' && highlight.slotKey === door.slotKey) || undefined
        }
        data-side
        data-taken={visited || undefined}
        key={`side:${marker.id}`}
        role="img"
        style={position(marker)}
        {...pointers({ kind: 'sideDoor', slotKey: door.slotKey })}
      >
        {/* A side door stands for its side room: it goes by its room's number. */}
        <DoorMarkFace chip={door.chip} number={door.chip?.roomNumber} open={shown} />
        {here ? (
          <img alt="" className="room-map-door-hero" draggable={false} src={melinoeIcon} />
        ) : null}
      </span>
    );
  });
}

/** The kinds of point a map shows, one swatch each, under the map. */
export function RoomMapLegend({
  chaos,
  entryAtDoor,
  exits,
  interactable = false,
  markers,
  wheel = false,
}: {
  /** Whether the map shows a Chaos gate or Chaos points. */
  readonly chaos: boolean;
  /** The settled entry a door mark stands at and draws, one mark for both. */
  readonly entryAtDoor?: number | undefined;
  /** The ways out as the Timeline opens them; absent, the Overview's shut exits. */
  readonly exits?: RoomMapExitMarkers | undefined;
  /** Whether a live thing on the map can be interacted with at the moment shown. */
  readonly interactable?: boolean;
  readonly markers: RoomMapMarkers;
  /** Whether the map shows the Ship wheel or its offers. */
  readonly wheel?: boolean;
}) {
  const doors = (exits ?? markers).doors;
  const merged = entryAtDoor !== undefined && doors.some((door) => door.entryId === entryAtDoor);
  const kinds = [
    ...(doors.some((door) => !merged || door.entryId !== entryAtDoor) ? (['exit'] as const) : []),
    ...(wheel ? (['wheel'] as const) : []),
    ...(markers.sideDoors.length > 0 ? (['side'] as const) : []),
    ...(chaos ? (['chaos'] as const) : []),
    ...((exits ?? markers).contractExit === undefined ? [] : (['contract'] as const)),
    ...(merged ? (['entryExit'] as const) : markers.entries.length > 0 ? (['entry'] as const) : []),
    ...(markers.anchors.length > 0 ? (['anchor'] as const) : []),
    ...(markers.fieldsCagePoints.length > 0 ? (['cage'] as const) : []),
    ...(markers.fieldsOptionalPoints.length > 0 ? (['pickup'] as const) : []),
    ...(interactable ? (['interactable'] as const) : []),
  ];
  if (kinds.length === 0) return null;
  const names = {
    exit: 'Exit',
    wheel: 'Wheel',
    side: 'Side door',
    chaos: 'Chaos',
    contract: 'Contract',
    entry: 'Entry',
    entryExit: 'Entry · exit',
    anchor: 'Object',
    cage: 'Cage',
    pickup: 'Pickup',
    interactable: 'Interactable',
  } as const;
  return (
    <RoomMapKey
      entries={kinds.map((kind) => ({
        kind,
        name: names[kind],
        ...(kind === 'entry'
          ? {
              swatch: (
                <span aria-hidden="true" className="room-map-legend-entry">
                  <RoomMapArrival />
                </span>
              ),
            }
          : kind === 'entryExit'
            ? {
                swatch: (
                  <span aria-hidden="true" className="room-map-legend-swatch">
                    <RoomMapDoorArrival />
                  </span>
                ),
              }
            : kind === 'contract'
              ? {
                  swatch: (
                    <span aria-hidden="true" className="room-map-legend-swatch">
                      <ContractDoorMark />
                    </span>
                  ),
                }
              : {}),
      }))}
    />
  );
}

/** One kind of mark in a map's key: its name after its swatch, a plain ring unless given. */
export interface RoomMapKeyEntry {
  readonly kind: string;
  readonly name: string;
  readonly swatch?: ReactNode;
}

/** A map's key in one line above it. */
export function RoomMapKey({ entries }: { readonly entries: readonly RoomMapKeyEntry[] }) {
  return (
    <ul aria-label="Map key" className="room-map-legend">
      {entries.map((entry) => (
        <li data-kind={entry.kind} key={entry.kind}>
          {entry.swatch ?? <span aria-hidden="true" className="room-map-legend-swatch" />}
          {entry.name}
        </li>
      ))}
    </ul>
  );
}

/** A feature map's key: the kinds of point the room has. */
export function RoomFeatureMapLegend({
  gameName,
  map,
}: {
  readonly gameName: string;
  readonly map: WorkspaceRoomMap;
}) {
  const calibration = roomMapCalibrations[gameName];
  if (calibration === undefined) return null;
  const markers = roomMapMarkers(map, calibration);
  return (
    <RoomMapLegend
      chaos={markers.chaosPoints.length > 0}
      exits={roomMapExitMarkers(map, calibration)}
      markers={markers}
    />
  );
}

/**
 * The room's map points alone, with no plan: its doors, every Chaos point,
 * entries and anchors, on a calibrated image. Side doors show as planned
 * where they are given, else as plain rings.
 */
export function RoomFeatureMapPoints({
  flipped = false,
  gameName,
  map,
  sideDoors,
  title,
}: {
  readonly flipped?: boolean;
  readonly gameName: string;
  readonly map: WorkspaceRoomMap;
  readonly sideDoors?: readonly RoomMapSideDoor[];
  readonly title: string;
}) {
  const layer = useRef<HTMLDivElement>(null);
  useMapMarkYield(layer);
  const calibration = roomMapCalibrations[gameName];
  if (calibration === undefined) return null;
  const markers = roomMapMarkers(map, calibration, flipped);
  const exits = roomMapExitMarkers(map, calibration, flipped);
  return (
    <div
      aria-label={`${title} map points`}
      className="room-map-marker-layer"
      ref={layer}
      role="group"
    >
      <RoomMapSpots markers={markers} />
      {markers.chaosPoints.map((point) => (
        <span
          aria-label="Chaos gate point"
          className="room-map-door"
          data-chaos
          data-chaos-point
          data-closed
          key={`chaos:${point.id}`}
          role="img"
          style={position(point)}
        />
      ))}
      {sideDoors === undefined
        ? markers.sideDoors.map((door) => (
            <span
              aria-label="Side door"
              className="room-map-door"
              data-closed
              data-side
              key={`side:${door.id}`}
              role="img"
              style={position(door)}
            />
          ))
        : null}
      {sideDoors === undefined ? null : <RoomMapSideDoors doors={sideDoors} markers={markers} />}
      {exits.contractExit === undefined ? null : (
        <span
          aria-label="Contract door"
          className="room-map-door"
          data-closed
          data-contract
          role="img"
          style={position(exits.contractExit)}
        >
          <ContractDoorMark />
        </span>
      )}
      {exits.doors.map((door) => (
        <span
          aria-label={door.doorIndex === undefined ? 'Door' : `Door ${door.doorIndex}`}
          className="room-map-door"
          data-closed
          key={`door:${door.id}`}
          role="img"
          style={position(door)}
        >
          <RoomMapNumber value={door.doorIndex} />
        </span>
      ))}
    </div>
  );
}
