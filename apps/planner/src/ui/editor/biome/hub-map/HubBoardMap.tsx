import { useContext, type HTMLAttributes, type ReactNode } from 'react';

import type { WorkspaceHubSlot } from '@planner/projections/structured-workspace';
import { roomMapPosition, type RoomMapMarkerPosition } from '@planner/projections/roomMapMarkers';
import { roomMapCalibrations } from '@planner/ui/room-maps/roomMapCalibration';
import { RoomMapViewport } from '@planner/ui/room-maps/RoomMapViewport';
import { roomMapAssetFor } from '@planner/ui/room-maps/roomMapAssets';
import { DoorChipFace } from '../DecisionWorkbench';
import type { DoorChip } from '../doorSummary';
import { RoomMapKey } from '../room-map/RoomMapPoints';
import { RoomMapPointedChannel, useRoomMapHighlight } from '../room-map/roomMapHighlight';
import { markerPlacement } from '../room-map/roomMapPosition';
import { communityCombatRating, type CommunityCombatRating } from './communityCombatRating';

/** A door's ring on the board: its room's community rating, or Special for the Story and miniboss rooms. */
export type HubDoorRing = CommunityCombatRating | 'Special';

const hubDoorRings = [
  'Perfect',
  'Good',
  'Bad',
  'Special',
] as const satisfies readonly HubDoorRing[];

function hubDoorRing(slot: WorkspaceHubSlot): HubDoorRing | undefined {
  if (slot.roomKind === 'Story' || slot.roomKind === 'Miniboss') return 'Special';
  return communityCombatRating(slot.hubSlotKey);
}

/** A Hub door's short name on its shut ring: its room number, MB01, or Story. */
function hubDoorMapLabel(hubSlotKey: string): string {
  if (hubSlotKey === 'story') return 'Story';
  if (hubSlotKey.startsWith('miniBoss')) return `MB${hubSlotKey.slice(-2)}`;
  return hubSlotKey.slice(-2);
}

/** One Hub slot's door on the board map: where it stands, its ring and short name. */
export interface HubMapDoor {
  readonly hubSlotKey: string;
  readonly ring: HubDoorRing | undefined;
  readonly mapLabel: string;
  readonly marker: RoomMapMarkerPosition;
  /** The side its chip grows to, where its neighbours leave no room around it. */
  readonly grow?: 'left' | 'right';
}

/**
 * Display-only placement of doors whose chips would cover a neighbour's: a
 * vertical nudge in map image pixels, and the side the chip grows to from its door.
 */
const markerPlacements: Readonly<
  Record<string, { readonly dy?: number; readonly grow?: 'left' | 'right' }>
> = Object.freeze({
  combat01: { dy: 28, grow: 'left' },
  combat04: { dy: -77, grow: 'right' },
  combat07: { dy: -14 },
  combat08: { dy: 14 },
  combat10: { grow: 'right' },
  combat11: { dy: 32 },
  combat12: { grow: 'left' },
  combat13: { dy: -38 },
  combat16: { dy: -61 },
  combat17: { grow: 'left' },
  combat18: { grow: 'left' },
  combat19: { grow: 'right' },
  combat20: { grow: 'right' },
  combat22: { dy: -32 },
  combat23: { dy: -120, grow: 'left' },
  miniBoss01: { grow: 'left' },
  miniBoss02: { dy: 100, grow: 'left' },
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
  gameName,
  hubIdentity,
  label,
  slots,
}: {
  /** The mark of one declared door, or nothing where the map shows none. */
  readonly door: (door: HubMapDoor) => ReactNode;
  readonly gameName: string;
  /** A different Hub never inherits this map's pan and zoom. */
  readonly hubIdentity: string;
  readonly label: string;
  readonly slots: readonly WorkspaceHubSlot[];
}) {
  const calibration = roomMapCalibrations[gameName];
  return (
    <section aria-label={label} className="hub-map-overview room-map-column">
      <RoomMapKey
        entries={hubDoorRings.map((ring) => ({ kind: `hub-${ring.toLowerCase()}`, name: ring }))}
      />
      <RoomMapViewport
        asset={roomMapAssetFor(gameName)}
        controlsPlacement="collapsible-overlay"
        key={hubIdentity}
        overlay={
          <div aria-label={`${label} doors`} className="room-map-marker-layer" role="group">
            {calibration === undefined
              ? null
              : slots.map((slot) => {
                  if (slot.mapDoor === undefined) return null;
                  const placement = markerPlacements[slot.hubSlotKey];
                  return door({
                    hubSlotKey: slot.hubSlotKey,
                    ring: hubDoorRing(slot),
                    mapLabel: hubDoorMapLabel(slot.hubSlotKey),
                    marker: nudged(
                      roomMapPosition(slot.mapDoor, calibration),
                      calibration,
                      placement?.dy,
                    ),
                    ...(placement?.grow === undefined ? {} : { grow: placement.grow }),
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
 * A Hub door's mark: its room and reward chip while open, a ring with its
 * short name while shut, ringed in its rating. Pointing at it or focusing it
 * marks the controls linked to its slot; a hovered linked control previews it.
 */
export function HubDoorMark({
  as: Element,
  badge,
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
  /** A corner badge, such as the reroll die. */
  readonly badge?: ReactNode;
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
      data-rating={door.ring?.toLowerCase()}
      data-taken={taken || undefined}
      {...markerPlacement(door.marker, chip !== undefined)}
      {...(chip === undefined || door.grow === undefined ? {} : { 'data-chip-x': door.grow })}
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
      {chip === undefined ? (
        <span aria-hidden="true" className="room-map-number">
          {door.mapLabel}
        </span>
      ) : (
        <span aria-hidden="true" className="room-map-door-face">
          <DoorChipFace chip={chip} />
        </span>
      )}
      {badge}
    </Element>
  );
}
