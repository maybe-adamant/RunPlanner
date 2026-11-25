import type { ReactNode } from 'react';

import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { doorChipArt, type DoorChip } from '../doorSummary';
import { DoorModifierMark } from '../DoorModifierMark';
import { DoorPreviewIcons } from '../DoorPreviewIcons';
import { roomKindIcon } from '../roomIcon';

/** The door's room on its mark's top left corner: its room kind's icon alone. */
function DoorRoomBadge({ chip }: { readonly chip: DoorChip }) {
  if (chip.roomIcon === undefined) return null;
  return (
    <span aria-hidden="true" className="room-map-door-room">
      <ArtworkIcon className="room-map-door-room-icon" source={roomKindIcon(chip.roomIcon)} />
    </span>
  );
}

/**
 * A door's mark on a map, as the game previews a door: its preview in the
 * ring, its room's kind on the top left corner, its number on the bottom
 * centre and, once open, its first modifier on the top right. A door into a
 * Fields room lines its cages up in a chip, the first drawn first. Where the
 * preview is its room standing in, the ring holds the room. Shut, the ring
 * stays empty; `shutBadge` names it where no room is shown.
 */
export function DoorMarkFace({
  chip,
  number,
  open,
  shutBadge,
}: {
  readonly chip: DoorChip | undefined;
  /** The door's number, or on Ephyra's doors, which stand for their rooms, its room's. */
  readonly number?: number | string | undefined;
  readonly open: boolean;
  readonly shutBadge?: ReactNode;
}) {
  const art = open && chip !== undefined ? doorChipArt(chip) : undefined;
  const roomInRing = art?.kind === 'room';
  const icons = art?.kind === 'art' ? art.icons : [];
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
      {chip === undefined || roomInRing ? shutBadge : <DoorRoomBadge chip={chip} />}
      {number === undefined ? null : (
        <span aria-hidden="true" className="room-map-door-number">
          {number}
        </span>
      )}
      {open && chip !== undefined ? <DoorModifierMark chip={chip} /> : null}
    </>
  );
}
