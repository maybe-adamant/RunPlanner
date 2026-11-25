import { useContext, type HTMLAttributes, type ReactNode } from 'react';

import type { WorkspaceHubSlot } from '@planner/projections/structured-workspace';
import { roomMapPosition, type RoomMapMarkerPosition } from '@planner/projections/roomMapMarkers';
import { roomMapCalibrations } from '@planner/ui/room-maps/roomMapCalibration';
import { RoomMapViewport } from '@planner/ui/room-maps/RoomMapViewport';
import { roomMapAssetFor } from '@planner/ui/room-maps/roomMapAssets';
import type { DoorChip } from '../doorSummary';
import { CommunityRatingDot, DoorMarkFace } from '../room-map/DoorMark';
import { RoomMapKey } from '../room-map/RoomMapPoints';
import { RoomMapPointedChannel, useRoomMapHighlight } from '../room-map/roomMapHighlight';
import { position } from '../room-map/roomMapPosition';
import {
  communityCombatRating,
  communityCombatRatings,
  type CommunityCombatRating,
} from './communityCombatRating';

/** One Hub slot's door on the board map: where it stands, its combat room's rating and its shut face. */
export interface HubMapDoor {
  readonly hubSlotKey: string;
  readonly rating: CommunityCombatRating | undefined;
  /** The door shut: its fixed room on the ring's corner, no reward. */
  readonly shut: DoorChip;
  readonly marker: RoomMapMarkerPosition;
}

/**
 * Display-only vertical nudges, in map image pixels, for doors whose true
 * map positions overlap their neighbour's mark.
 */
const markerNudges: Readonly<Record<string, number>> = Object.freeze({
  combat22: -32,
  combat11: 32,
  combat13: -38,
  combat10: 6,
  combat23: -12,
  combat01: 12,
  combat07: -14,
  combat08: 14,
});

function nudged(
  marker: RoomMapMarkerPosition,
  image: { readonly height: number },
  dy: number | undefined,
): RoomMapMarkerPosition {
  return dy === undefined ? marker : { ...marker, top: marker.top + (dy / image.height) * 100 };
}

/**
 * The Ephyra Hub map with one mark per declared board door, each at its map
 * door, under the board's key. Each consumer supplies its doors.
 */
export function HubBoardMap({
  door,
  focus,
  gameName,
  hubIdentity,
  label,
  slots,
}: {
  /** The mark of one declared door, or nothing where the map shows none. */
  readonly door: (door: HubMapDoor) => ReactNode;
  /** The slot whose door a board shown larger than its frame opens on; absent, its middle. */
  readonly focus?: string | undefined;
  readonly gameName: string;
  /** A different Hub never inherits this map's pan and zoom. */
  readonly hubIdentity: string;
  readonly label: string;
  readonly slots: readonly WorkspaceHubSlot[];
}) {
  const calibration = roomMapCalibrations[gameName];
  const markerOf = (slot: WorkspaceHubSlot) =>
    calibration === undefined || slot.mapDoor === undefined
      ? undefined
      : nudged(
          roomMapPosition(slot.mapDoor, calibration),
          calibration,
          markerNudges[slot.hubSlotKey],
        );
  const focusSlot = slots.find((slot) => slot.hubSlotKey === focus);
  return (
    <section aria-label={label} className="hub-map-overview room-map-column">
      <RoomMapKey
        entries={communityCombatRatings.map((rating) => ({
          kind: rating.toLowerCase(),
          name: rating,
          swatch: <CommunityRatingDot rating={rating} />,
        }))}
      />
      <RoomMapViewport
        asset={roomMapAssetFor(gameName)}
        controlsPlacement="collapsible-overlay"
        focus={focusSlot === undefined ? undefined : markerOf(focusSlot)}
        key={hubIdentity}
        overlay={
          <div aria-label={`${label} doors`} className="room-map-marker-layer" role="group">
            {calibration === undefined
              ? null
              : slots.map((slot) => {
                  const marker = markerOf(slot);
                  if (marker === undefined) return null;
                  return door({
                    hubSlotKey: slot.hubSlotKey,
                    rating: communityCombatRating(slot.hubSlotKey),
                    shut: {
                      key: slot.hubSlotKey,
                      label: slot.label,
                      roomIcon: slot.roomIcon,
                      ...(slot.roomNumber === undefined ? {} : { roomNumber: slot.roomNumber }),
                      rewards: [],
                    },
                    marker,
                  });
                })}
          </div>
        }
        title="Ephyra Hub"
      />
    </section>
  );
}

/**
 * A Hub door's mark: its reward in its ring while open, an empty ring while
 * shut, its combat room's rating or else its room's kind on the corner and its
 * room's number under it.
 * Pointing at it or focusing it marks the controls linked to its slot; a
 * hovered linked control previews it.
 */
export function HubDoorMark({
  as: Element,
  chip,
  cleared = false,
  door,
  onBlur,
  onFocus,
  preview = false,
  taken = false,
  ...attributes
}: Omit<HTMLAttributes<HTMLElement>, 'children' | 'className' | 'style'> & {
  readonly as: 'button' | 'span';
  /** The open door's face; absent, the door is shut. */
  readonly chip: DoorChip | undefined;
  readonly cleared?: boolean;
  readonly door: HubMapDoor;
  /** Previewed by its own view, such as the door a picked visit will enter. */
  readonly preview?: boolean;
  /** The door of the visit shown. */
  readonly taken?: boolean;
  readonly type?: 'button';
}) {
  const highlight = useRoomMapHighlight();
  const pointed = useContext(RoomMapPointedChannel);
  const link = { kind: 'hubSlot', hubSlotKey: door.hubSlotKey } as const;
  const linked = highlight?.kind === 'hubSlot' && highlight.hubSlotKey === door.hubSlotKey;
  return (
    <Element
      {...attributes}
      className="room-map-door"
      data-cleared={cleared || undefined}
      data-closed={chip === undefined || undefined}
      data-hub-slot-key={door.hubSlotKey}
      data-preview={preview || linked || undefined}
      data-taken={taken || undefined}
      style={position(door.marker)}
      onBlur={(event) => {
        pointed?.release(link);
        onBlur?.(event);
      }}
      onFocus={(event) => {
        pointed?.show(link);
        onFocus?.(event);
      }}
      onPointerEnter={() => pointed?.show(link)}
      onPointerLeave={() => pointed?.release(link)}
    >
      {/* A board door stands for its room: it goes by its room's number. */}
      <DoorMarkFace
        chip={chip ?? door.shut}
        number={door.shut.roomNumber}
        open={chip !== undefined}
        rating={door.rating}
      />
    </Element>
  );
}
