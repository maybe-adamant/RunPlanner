import type { ReactNode } from 'react';
import type {
  WorkspaceInteractionCatalog,
  WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { CopiedControlsScope } from '@planner/ui/feedback/useFindingTarget';
import { MomentControlList } from '../MomentControlView';
import { TimelineRowCompactContext } from '../timelineMapStage';

/**
 * The selected moment's choices under the map, each the control its Timeline line holds: the
 * moment's own results (a switch's outcome, Nemesis's answer and a wheel's pick among them), its
 * encounter choices, a Boss defeat's draws and the timed effects that settle with it. Other
 * follow-ups (a roll, a Twist, a keepsake, a locked door's fight) reopen from their mark or
 * trail mark, and Travel Deal's restock from the restocked slot's.
 */
export function RoomMomentControls({
  interactions,
  moment,
  room,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly moment: RoomMoment | undefined;
  readonly room: WorkspaceRoomSummary;
}): ReactNode {
  if (moment === undefined || moment.controls.length === 0) return null;
  return (
    <CopiedControlsScope suffix="--moment">
      <TimelineRowCompactContext.Provider value>
        <div aria-label="Moment choices" className="moment-controls" role="group">
          <MomentControlList controls={moment.controls} interactions={interactions} room={room} />
        </div>
      </TimelineRowCompactContext.Provider>
    </CopiedControlsScope>
  );
}
