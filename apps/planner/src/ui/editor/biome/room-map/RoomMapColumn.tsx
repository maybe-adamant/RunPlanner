import { Fragment, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import type { RoomMapSpot } from '@run-planner/engine/simulation';
import type {
  WorkspaceLiveMapFoe,
  WorkspaceLiveMapThing,
  WorkspaceRoomMap,
} from '@planner/projections/structured-workspace';
import {
  roomMapExitMarkers,
  liveRoomMapMarkers,
  roomMapMarkers,
  roomMapPlace,
  type RoomMapMarkers,
} from '@planner/projections/roomMapMarkers';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { isWorldArtwork } from '@planner/ui/artwork/rewardIcon';
import { IconToggleLock } from '@planner/ui/controls/IconToggle';
import { melinoeIcon } from '@planner/ui/artwork/player/playerArtwork';
import { RoomMapViewport } from '@planner/ui/room-maps/RoomMapViewport';
import { roomMapImageFor } from '@planner/ui/room-maps/roomMapAssets';
import { DoorChipFace } from '../DecisionWorkbench';
import { liveThingIcon } from '../liveThingIcon';
import { roomKindIcon } from '../roomIcon';
import type { DoorChip } from '../doorSummary';
import type { TimelineDoorPart } from '../TimelineDoors';
import {
  ContractDoorMark,
  RoomMapArrival,
  RoomMapNumber,
  RoomMapLegend,
  RoomMapSideDoors,
  RoomMapSpots,
  type RoomMapPlacements,
  type RoomMapSideDoor,
} from './RoomMapPoints';
import { useRoomMapHighlight, useRoomMapPointers } from './roomMapHighlight';
import { markerPlacement, position } from './roomMapPosition';
import type { LiveMapTrail } from './liveMapMoment';

/**
 * The room at one point of its Timeline: `closed` before its doors open,
 * `open` once they do, `left` once it is left by the taken door. `summary`
 * is the room as planned, every door open and the taken one lit. `overview`
 * is the room as entered, its Overview: its own points, its exits shut with no
 * face, since what lies behind them opens on the Timeline.
 */
export type RoomMapStage = 'closed' | 'open' | 'left' | 'summary' | 'overview';

const chipName = (chip: DoorChip): string =>
  chip.locked === true ? `${chip.label} · Locked` : chip.label;

/** A mark on the map whose editor can open from it: a way out of the room, or a wheel offer. */
export type RoomMapMarkPart =
  TimelineDoorPart | { readonly kind: 'wheelOffer'; readonly offerKey: string };

/** A live thing's face on its mark: its icon (or initial), its lock and its place badge. */
function liveFace(thing: WorkspaceLiveMapThing, icon: ArtworkSource | undefined): ReactNode {
  return (
    <>
      {icon === undefined ? (
        <span aria-hidden="true" className="room-map-live-text">
          {thing.label.slice(0, 1)}
        </span>
      ) : (
        <ArtworkIcon className="artwork-label-icon" source={icon} />
      )}
      {thing.locked === true ? <IconToggleLock /> : null}
      {thing.place === undefined ? null : (
        <span aria-hidden="true" className={`room-map-number room-map-place-${thing.place.kind}`}>
          {thing.place.badge}
        </span>
      )}
    </>
  );
}

/**
 * The room's map beside its controls: its entries, anchors, side doors, Chaos gate, Fields
 * points and Shop stock, mirrored when the room is flipped; on the Timeline also its doors and
 * Contract door, or, in a Ship phase a wheel follows, the wheel's offers in place of the doors.
 */
export function RoomMapColumn({
  chips = [],
  flipped = false,
  wheelChips,
  foeHotspot,
  gameName,
  heroSideDoor,
  hotspot,
  live,
  markHotspot,
  map,
  placements,
  roomIdentity,
  shop = false,
  sideDoors = [],
  stage,
  strip,
  title,
  trailHotspot,
}: {
  /** The room's Timeline moments, under the map; its key stands above, so the map keeps its place. */
  readonly strip?: ReactNode;
  /** The room's Ephyra side doors as planned. */
  readonly sideDoors?: readonly RoomMapSideDoor[] | undefined;
  /** The room's settled flip; a previewed entry shows its own. */
  readonly flipped?: boolean | undefined;
  /** What stands on the room's points as planned. */
  readonly placements?: Omit<RoomMapPlacements, 'preview'> | undefined;
  /** The room's doors as its Timeline shows them; the Overview's map has none. */
  readonly chips?: readonly DoorChip[] | undefined;
  /**
   * The room at the moment shown: where it is entered, where Melinoë stands and what stands
   * in it, each at its spot. It takes the place of the planned stock, occupants and entry;
   * the doors and the wheel stay the map's own.
   */
  readonly live?:
    | {
        readonly biomeKey: string;
        readonly entry?: RoomMapSpot;
        /** Absent once the room is left, or where the walk reached no moment of the room. */
        readonly hero?: RoomMapSpot;
        readonly things: readonly WorkspaceLiveMapThing[];
        /** What the room's rows took by the moment shown, faint where each last stood. */
        readonly trail?: readonly LiveMapTrail[];
        /** The fight at the moment shown. */
        readonly foe?: WorkspaceLiveMapFoe;
      }
    | undefined;
  /** The fight's own choices, opened from its mark: given its trigger, their popover. */
  readonly foeHotspot?: ((trigger: ReactElement) => ReactNode) | undefined;
  /**
   * A way out or a wheel offer whose editor opens from its mark at the moment shown: given
   * its trigger, the editor; absent where the mark opens nothing.
   */
  readonly markHotspot?: (
    mark: RoomMapMarkPart,
  ) => ((trigger: ReactElement) => ReactNode) | undefined;
  /**
   * A live thing with verbs at the moment shown opens them from its spot: given its trigger,
   * the picker anchored on it; absent where the thing has none.
   */
  readonly hotspot?: (
    thing: WorkspaceLiveMapThing,
  ) => ((trigger: ReactElement) => ReactNode) | undefined;
  /** A taken thing's faint mark reopens the row that took it: given its trigger, that row's flow. */
  readonly trailHotspot?: (
    trail: LiveMapTrail,
  ) => ((trigger: ReactElement) => ReactNode) | undefined;
  /** The wheel's active offers, shown instead of the doors: one on the wheel, two on its sides. */
  readonly wheelChips?: readonly DoorChip[] | undefined;
  readonly gameName: string;
  /** The side door Melinoë stands at, back from its side room; absent, she is at the entry. */
  readonly heroSideDoor?: string | undefined;
  readonly map: WorkspaceRoomMap;
  /** A different room never inherits this map's pan and zoom. */
  readonly roomIdentity: string;
  /** The occurrence holds a shop: shown on its room's Shop variant where one exists. */
  readonly shop?: boolean | undefined;
  readonly stage: RoomMapStage;
  readonly title: string;
}) {
  const highlight = useRoomMapHighlight();
  const pointers = useRoomMapPointers();
  const image = roomMapImageFor(gameName, shop);
  if (image === undefined) return null;
  const { asset, calibration } = image;
  // The flip a previewed entry sets shows the room that way.
  const shownFlip =
    highlight?.kind === 'entry' && highlight.flipped !== undefined ? highlight.flipped : flipped;
  const planned = roomMapMarkers(map, calibration, shownFlip);
  const markers = live === undefined ? planned : liveRoomMapMarkers(planned);
  const exits = stage === 'overview' ? undefined : roomMapExitMarkers(map, calibration, shownFlip);
  const preview =
    highlight?.kind === 'entry'
      ? { kind: 'entry' as const, id: highlight.pointId }
      : highlight?.kind === 'anchor'
        ? { kind: 'anchor' as const, id: highlight.anchorId }
        : highlight?.kind === 'fieldsPoint'
          ? {
              kind: 'fieldsPoint' as const,
              ...(highlight.pointId === undefined ? {} : { id: highlight.pointId }),
              ...(highlight.marks === undefined ? {} : { marks: highlight.marks }),
            }
          : undefined;
  // While the gate's position is being picked, every Chaos point shows with its position.
  const chaosPoints = highlight?.kind === 'chaosPoints' ? markers.chaosPoints : [];
  const previewedChaosPoint =
    highlight?.kind === 'chaosPoints' && highlight.position !== undefined
      ? markers.chaosPoints[highlight.position - 1]
      : undefined;
  const gateRank = chaosPoints.findIndex((point) => point.id === markers.chaosGate?.id);
  const gatePosition = gateRank < 0 ? undefined : gateRank + 1;
  // The ways out open on the Timeline; the Overview's Chaos gate stands closed at its spawn.
  const open = stage !== 'closed' && stage !== 'overview';
  const taken = stage === 'left' || stage === 'summary';
  // Ephyra side doors and their side rooms are the Overview's spawns; their visits the Timeline's.
  const sideDoorsOpen = stage !== 'closed';
  const chipFor = (doorIndex: number | undefined) =>
    doorIndex === undefined
      ? undefined
      : chips.find((chip) => chip.additionalExit === undefined && chip.doorIndex === doorIndex);
  const chaosChip = chips.find((chip) => chip.additionalExit === 'chaos');
  const contractChip = chips.find((chip) => chip.additionalExit === 'zagreusContract');
  const wheel = exits?.wheel;
  const wheelSpots =
    wheelChips === undefined
      ? undefined
      : wheel === undefined
        ? []
        : wheelChips.length === 1
          ? [{ chip: wheelChips[0]!, at: wheel }]
          : wheelChips.slice(0, 2).map((chip, index) => ({
              chip,
              at: index === 0 ? wheel.leftOffer : wheel.rightOffer,
            }));
  const doors = wheelSpots === undefined ? (exits?.doors ?? []) : [];
  const heroAtSideDoor =
    heroSideDoor !== undefined &&
    markers.sideDoors.some((marker) => marker.slotKey === heroSideDoor) &&
    sideDoors.some((door) => door.slotKey === heroSideDoor);
  // A mark with an editor at the moment shown is a button opening it; else a picture.
  const markElement = (
    part: RoomMapMarkPart | undefined,
    key: string,
    label: string,
    attributes: Record<string, unknown>,
    children: ReactNode,
  ): ReactNode => {
    const opens = part === undefined ? undefined : markHotspot?.(part);
    return opens === undefined ? (
      <span {...attributes} aria-label={label} className="room-map-door" key={key} role="img">
        {children}
      </span>
    ) : (
      <Fragment key={key}>
        {opens(
          <button
            {...attributes}
            aria-label={label}
            className="room-map-door"
            data-hotspot
            type="button"
          >
            {children}
          </button>,
        )}
      </Fragment>
    );
  };
  return (
    <section aria-label={`${title} map`} className="room-map-column">
      <RoomMapLegend
        chaos={markers.chaosGate !== undefined || chaosPoints.length > 0}
        {...(exits === undefined ? {} : { exits: { ...exits, doors } })}
        markers={markers}
        wheel={
          exits === undefined
            ? markers.wheel !== undefined
            : wheelSpots !== undefined && wheelSpots.length > 0
        }
      />
      <RoomMapViewport
        asset={asset}
        controlsPlacement="collapsible-overlay"
        key={roomIdentity}
        mirrored={shownFlip}
        overlay={
          <div aria-label={`${title} map points`} className="room-map-marker-layer" role="group">
            <RoomMapSpots
              {...(heroAtSideDoor || live !== undefined ? { away: true } : {})}
              markers={markers}
              {...(placements === undefined
                ? {}
                : {
                    placements: {
                      ...placements,
                      ...(preview === undefined ? {} : { preview }),
                    },
                  })}
            />
            {live?.entry === undefined ? null : (
              <span
                aria-label="Entry"
                className="room-map-entry"
                role="img"
                style={position(roomMapPlace(live.entry, calibration, shownFlip))}
              >
                <RoomMapArrival />
              </span>
            )}
            {live?.hero === undefined || heroAtSideDoor ? null : (
              <span
                aria-label="Melinoë"
                className="room-map-hero"
                role="img"
                style={position(roomMapPlace(live.hero, calibration, shownFlip))}
              >
                <img alt="" draggable={false} src={melinoeIcon} />
              </span>
            )}
            {live?.foe === undefined ? null : (
              <RoomMapFoe
                foe={live.foe}
                opens={foeHotspot}
                style={position(roomMapPlace(live.foe.spot, calibration, shownFlip))}
              />
            )}
            {live?.trail?.map((trail) => {
              const { thing } = trail;
              const label = `${thing.label}, taken`;
              const icon = liveThingIcon(thing, live.biomeKey, 'world');
              const point = {
                'data-point': 'trail',
                'data-world': isWorldArtwork(icon) || undefined,
                style: position(roomMapPlace(thing.spot, calibration, shownFlip)),
              };
              const opens = trailHotspot?.(trail);
              return opens === undefined ? (
                <span
                  {...point}
                  aria-label={label}
                  className="room-map-point"
                  key={`trail:${thing.key}`}
                  role="img"
                >
                  {liveFace(thing, icon)}
                </span>
              ) : (
                <Fragment key={`trail:${thing.key}`}>
                  {opens(
                    <button
                      {...point}
                      aria-label={label}
                      className="room-map-point"
                      data-hotspot
                      type="button"
                    >
                      {liveFace(thing, icon)}
                    </button>,
                  )}
                </Fragment>
              );
            })}
            {live?.things.map((thing) => {
              const label = thing.locked === true ? `${thing.label}, locked` : thing.label;
              const icon = liveThingIcon(thing, live.biomeKey, 'world');
              const face = liveFace(thing, icon);
              const point = {
                'data-occupied': true,
                'data-point': 'live',
                'data-world': isWorldArtwork(icon) || undefined,
                style: position(roomMapPlace(thing.spot, calibration, shownFlip)),
              };
              const opens = hotspot?.(thing);
              // The map's own mark stands there already; its verbs open from a ring over it.
              if (thing.ownMark === true)
                return opens === undefined ? null : (
                  <Fragment key={`live:${thing.key}`}>
                    {opens(
                      <button
                        {...point}
                        aria-label={label}
                        className="room-map-point"
                        data-hotspot
                        data-own-mark
                        type="button"
                      />,
                    )}
                  </Fragment>
                );
              return opens === undefined ? (
                <span
                  {...point}
                  aria-label={label}
                  className="room-map-point"
                  key={`live:${thing.key}`}
                  role="img"
                >
                  {face}
                </span>
              ) : (
                <Fragment key={`live:${thing.key}`}>
                  {opens(
                    <button
                      {...point}
                      aria-label={label}
                      className="room-map-point"
                      data-hotspot
                      type="button"
                    >
                      {face}
                    </button>,
                  )}
                </Fragment>
              );
            })}
            {chaosPoints.map((point, index) =>
              point.id === markers.chaosGate?.id ? null : (
                <span
                  aria-label={`Chaos gate position ${index + 1}`}
                  className="room-map-door"
                  data-chaos
                  data-closed
                  data-preview={point === previewedChaosPoint || undefined}
                  key={`chaos:${point.id}`}
                  role="img"
                  style={position(point)}
                >
                  <RoomMapNumber value={index + 1} />
                </span>
              ),
            )}
            <RoomMapSideDoors
              doors={sideDoors}
              {...(heroAtSideDoor ? { hero: heroSideDoor } : {})}
              markers={markers}
              open={sideDoorsOpen}
              taken={taken}
            />
            {markers.chaosGate === undefined
              ? null
              : markElement(
                  { kind: 'chaos' },
                  'chaos',
                  chaosChip === undefined ? 'Chaos gate' : chipName(chaosChip),
                  {
                    'data-chaos': true,
                    'data-closed': !open || undefined,
                    'data-preview':
                      highlight?.kind === 'chaosGate' ||
                      (previewedChaosPoint !== undefined &&
                        previewedChaosPoint.id === markers.chaosGate.id) ||
                      undefined,
                    'data-ring': (open && chaosChip === undefined) || undefined,
                    'data-taken': (taken && chaosChip?.picked) || undefined,
                    ...markerPlacement(markers.chaosGate, open && chaosChip !== undefined),
                    ...pointers({ kind: 'chaosGate' }),
                  },
                  <>
                    {!open || chaosChip === undefined ? null : (
                      <span aria-hidden="true" className="room-map-door-face">
                        <DoorChipFace chip={chaosChip} />
                      </span>
                    )}
                    <RoomMapNumber value={gatePosition} />
                  </>,
                )}
            {exits?.contractExit === undefined
              ? null
              : markElement(
                  { kind: 'contract' },
                  'contract',
                  contractChip === undefined ? 'Contract door' : chipName(contractChip),
                  {
                    'data-closed': !open || undefined,
                    'data-contract': true,
                    'data-preview': highlight?.kind === 'contractExit' || undefined,
                    'data-ring': (open && contractChip === undefined) || undefined,
                    'data-taken': (taken && contractChip?.picked) || undefined,
                    ...markerPlacement(exits.contractExit, open && contractChip !== undefined),
                    ...pointers({ kind: 'contractExit' }),
                  },
                  !open || contractChip === undefined ? (
                    <ContractDoorMark />
                  ) : (
                    <span aria-hidden="true" className="room-map-door-face">
                      <DoorChipFace chip={contractChip} />
                    </span>
                  ),
                )}
            {(wheelSpots ?? []).map(({ at, chip }) =>
              markElement(
                { kind: 'wheelOffer', offerKey: chip.key },
                `wheel:${chip.key}`,
                open ? chip.label : `${chip.label} · Closed`,
                {
                  'data-closed': !open || undefined,
                  'data-preview':
                    (highlight?.kind === 'wheelOffer' && highlight.offerKey === chip.key) ||
                    undefined,
                  'data-taken': (taken && chip.picked) || undefined,
                  'data-wheel': true,
                  ...markerPlacement(at, open),
                  ...pointers({ kind: 'wheelOffer', offerKey: chip.key }),
                },
                open ? (
                  <span aria-hidden="true" className="room-map-door-face">
                    <DoorChipFace chip={chip} />
                  </span>
                ) : null,
              ),
            )}
            {exits !== undefined ? null : <RoomMapShutExits markers={markers} />}
            {doors.map((door) => {
              const chip = chipFor(door.doorIndex);
              const name =
                chip === undefined
                  ? door.doorIndex === undefined
                    ? 'Door'
                    : `Door ${door.doorIndex}`
                  : chipName(chip);
              return markElement(
                door.doorIndex === undefined ? undefined : { kind: 'door', index: door.doorIndex },
                `door:${door.id}`,
                open ? name : `${name} · Closed`,
                {
                  'data-closed': !open || undefined,
                  'data-hidden': chip?.hidden,
                  'data-locked': (open && chip?.locked) || undefined,
                  'data-preview':
                    (highlight?.kind === 'door' && highlight.doorIndex === door.doorIndex) ||
                    undefined,
                  'data-ring': (open && chip === undefined) || undefined,
                  'data-taken': (taken && chip?.picked) || undefined,
                  ...markerPlacement(door, open && chip !== undefined),
                  ...pointers(
                    door.doorIndex === undefined
                      ? undefined
                      : { kind: 'door', doorIndex: door.doorIndex },
                  ),
                },
                <>
                  {open && chip !== undefined ? (
                    <span aria-hidden="true" className="room-map-door-face">
                      <DoorChipFace chip={chip} />
                    </span>
                  ) : null}
                  <RoomMapNumber value={door.doorIndex} />
                </>,
              );
            })}
          </div>
        }
        title={title}
      />
      {strip}
    </section>
  );
}

/** The fight at the moment shown, pictured by its foes. A button where its choices open from it. */
function RoomMapFoe({
  foe,
  opens,
  style,
}: {
  readonly foe: WorkspaceLiveMapFoe;
  readonly opens: ((trigger: ReactElement) => ReactNode) | undefined;
  readonly style: CSSProperties;
}) {
  const point = {
    'aria-label': foe.label,
    'data-foe': true,
    'data-occupied': true,
    'data-point': 'live',
    style,
  };
  const face = <ArtworkIcon className="artwork-label-icon" source={roomKindIcon(foe.icon)} />;
  return opens === undefined ? (
    <span {...point} className="room-map-point" role="img">
      {face}
    </span>
  ) : (
    opens(
      <button {...point} className="room-map-point" data-hotspot type="button">
        {face}
      </button>,
    )
  );
}

/** The Overview's exits: where each door, the Contract door and the Ship wheel stand, shut. */
function RoomMapShutExits({ markers }: { readonly markers: RoomMapMarkers }) {
  return (
    <>
      {markers.contractExit === undefined ? null : (
        <span
          aria-label="Contract door"
          className="room-map-door"
          data-closed
          data-contract
          role="img"
          style={position(markers.contractExit)}
        >
          <ContractDoorMark />
        </span>
      )}
      {markers.wheel === undefined ? null : (
        <span
          aria-label="Ship wheel"
          className="room-map-door"
          data-closed
          data-wheel
          role="img"
          style={position(markers.wheel)}
        />
      )}
      {markers.doors.map((door) => (
        <span
          aria-label="Exit"
          className="room-map-door"
          data-closed
          key={`exit:${door.id}`}
          role="img"
          style={position(door)}
        />
      ))}
    </>
  );
}
