import type { WorkspaceLocalVisitDecision } from '@planner/projections/structured-workspace';
import { DoorChipFace } from '../DecisionWorkbench';
import { doorRewardIcons, roomNumberOf } from '../doorSummary';
import type { RoomMapSideDoor } from '../room-map/RoomMapPoints';

/**
 * The main room's side doors as the Overview sets them: shut, or open on its side room. Visit
 * order is a Timeline fact, so these doors carry none.
 */
export function sideDoorMapDoors(
  localVisit: WorkspaceLocalVisitDecision,
): readonly RoomMapSideDoor[] {
  return localVisit.slots.map((slot) => ({
    slotKey: slot.key,
    label: slot.label,
    ...(slot.generation === 'generated'
      ? {
          face: (
            <DoorChipFace
              chip={{
                key: slot.key,
                label: slot.label,
                roomIcon: slot.roomIcon,
                ...roomNumberOf(slot),
                rewards: doorRewardIcons(slot, 'final'),
              }}
            />
          ),
        }
      : {}),
  }));
}

/** The main room's side doors as the Timeline shows them: as set, each with its visit or none. */
export function sideDoorVisitMapDoors(
  localVisit: WorkspaceLocalVisitDecision,
): readonly RoomMapSideDoor[] {
  return sideDoorMapDoors(localVisit).map((door, index) => ({
    ...door,
    visit: localVisit.slots[index]!.enteredOrdinal,
  }));
}
