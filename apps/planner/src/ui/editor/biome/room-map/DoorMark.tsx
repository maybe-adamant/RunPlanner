import type { ReactNode } from 'react';

import type { WorkspaceRoomIcon } from '@planner/projections/structured-workspace';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { doorChipArt, type DoorChip } from '../doorSummary';
import { DoorModifierMark } from '../DoorModifierMark';
import { DoorPreviewIcons } from '../DoorPreviewIcons';
import type { CommunityCombatRating } from '../hub-map/communityCombatRating';
import { roomKindIcon } from '../roomIcon';

/** A Hub combat room's community rating as a solid dot, its colour alone. */
export function CommunityRatingDot({ rating }: { readonly rating: CommunityCombatRating }) {
  return (
    <span aria-hidden="true" className="community-rating-dot" data-rating={rating.toLowerCase()} />
  );
}

/** What a door's mark wears on its top left corner: its room's kind or its fight's rating. */
type DoorCorner =
  | { readonly kind: 'room'; readonly icon: WorkspaceRoomIcon }
  | { readonly kind: 'rating'; readonly rating: CommunityCombatRating };

/**
 * A door's top left corner. A rated door is a Hub combat room, told apart by
 * its fight's rating; any other door by its room's kind, unless that room
 * already stands in its ring.
 */
function doorCorner(
  chip: DoorChip | undefined,
  roomInRing: boolean,
  rating: CommunityCombatRating | undefined,
): DoorCorner | undefined {
  if (rating !== undefined) return { kind: 'rating', rating };
  return chip?.roomIcon === undefined || roomInRing
    ? undefined
    : { kind: 'room', icon: chip.roomIcon };
}

function DoorCornerBadge({ corner }: { readonly corner: DoorCorner }) {
  return (
    <span aria-hidden="true" className="room-map-door-room">
      {corner.kind === 'rating' ? (
        <CommunityRatingDot rating={corner.rating} />
      ) : (
        <ArtworkIcon className="room-map-door-room-icon" source={roomKindIcon(corner.icon)} />
      )}
    </span>
  );
}

/**
 * A door's mark on a map, as the game previews a door: its preview in the
 * ring, its room's kind on the top left corner, its number on the bottom
 * centre and, once open, its first modifier on the top right. A door into a
 * Fields room holds its cages in a larger ring, the first drawn lowest. Where the
 * preview is its room standing in, the ring holds the room. Shut, the ring
 * stays empty; `shutBadge` names it where its corner shows nothing.
 */
export function DoorMarkFace({
  chip,
  number,
  open,
  rating,
  shutBadge,
}: {
  readonly chip: DoorChip | undefined;
  /** The door's number, or on Ephyra's doors, which stand for their rooms, its room's. */
  readonly number?: number | string | undefined;
  readonly open: boolean;
  /** The community rating of the Hub combat room the door leads into. */
  readonly rating?: CommunityCombatRating | undefined;
  readonly shutBadge?: ReactNode;
}) {
  const art = open && chip !== undefined ? doorChipArt(chip) : undefined;
  const roomInRing = art?.kind === 'room';
  const icons = art?.kind === 'art' ? art.icons : [];
  const corner = doorCorner(chip, roomInRing, rating);
  return (
    <>
      {art === undefined || chip === undefined ? null : (
        <span
          aria-hidden="true"
          className={
            chip.cages === true && art.kind === 'art' ? 'room-map-door-cages' : 'room-map-door-face'
          }
          data-count={icons.length > 1 ? icons.length : undefined}
        >
          {roomInRing ? (
            chip.roomIcon === undefined ? (
              <span className="room-map-door-blank">?</span>
            ) : (
              <ArtworkIcon className="artwork-label-icon" source={roomKindIcon(chip.roomIcon)} />
            )
          ) : (
            <DoorPreviewIcons chip={chip} className="artwork-label-icon" icons={icons} />
          )}
        </span>
      )}
      {corner === undefined ? shutBadge : <DoorCornerBadge corner={corner} />}
      {number === undefined ? null : (
        <span aria-hidden="true" className="text-badge room-map-door-number">
          {number}
        </span>
      )}
      {open && chip !== undefined ? <DoorModifierMark chip={chip} /> : null}
    </>
  );
}
