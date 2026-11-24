import type { ReactNode } from 'react';

import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { combatRoomTone } from '@planner/ui/artwork/combat-rooms/combatRoomArtwork';
import { DoorLockIndicator } from '../DecisionWorkbench';
import type { DoorChip } from '../doorSummary';
import { roomKindIcon } from '../roomIcon';

/** The door's room on its mark's corner: its number, toned like its combat icon, or its icon where its room is named. */
function DoorRoomBadge({ chip }: { readonly chip: DoorChip }) {
  if (chip.roomIcon === undefined) return null;
  if (chip.roomNumber !== undefined)
    return (
      <span
        aria-hidden="true"
        className="room-map-door-room"
        data-number
        data-tone={
          chip.roomIcon.kind === 'combat' ? combatRoomTone[chip.roomIcon.biomeKey] : undefined
        }
      >
        {chip.roomNumber}
      </span>
    );
  return (
    <span aria-hidden="true" className="room-map-door-room" data-icon>
      <ArtworkIcon className="room-map-door-room-icon" source={roomKindIcon(chip.roomIcon)} />
    </span>
  );
}

/**
 * A door's mark on a map, as the game previews a door's reward: the reward in
 * the ring and the room on its corner. A door into a Fields room lines its
 * cages up in a chip, the first drawn first. A door with no reward holds its room in the
 * ring. Shut, the ring stays empty; `shutBadge` names it where no room is shown.
 */
export function DoorMarkFace({
  chip,
  open,
  shutBadge,
}: {
  readonly chip: DoorChip | undefined;
  readonly open: boolean;
  readonly shutBadge?: ReactNode;
}) {
  const rewards = open && chip !== undefined ? chip.rewards : [];
  const roomInRing = open && chip !== undefined && rewards.length === 0;
  return (
    <>
      {!open || chip === undefined ? null : (
        <span
          aria-hidden="true"
          className={chip.cages === true ? 'room-map-door-cages' : 'room-map-door-face'}
          data-count={rewards.length > 1 ? rewards.length : undefined}
        >
          {roomInRing ? (
            chip.roomIcon === undefined ? (
              <span className="room-map-door-blank">?</span>
            ) : (
              <ArtworkIcon className="artwork-label-icon" source={roomKindIcon(chip.roomIcon)} />
            )
          ) : (
            rewards.map((icon, index) => (
              <ArtworkIcon className="artwork-label-icon" key={index} source={icon} />
            ))
          )}
        </span>
      )}
      {chip === undefined || roomInRing ? shutBadge : <DoorRoomBadge chip={chip} />}
      {open && chip?.locked === true ? (
        <span aria-hidden="true" className="room-map-door-lock">
          <DoorLockIndicator />
        </span>
      ) : null}
    </>
  );
}
