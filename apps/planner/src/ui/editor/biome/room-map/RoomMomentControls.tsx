import type { ReactNode } from 'react';
import type {
  WorkspaceInteractionCatalog,
  WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { CopiedControlsScope } from '@planner/ui/feedback/useFindingTarget';
import { EncounterEventControls } from '../OccurrenceDirectRoomWorkbench';
import { UnlockExitFightControl } from '../UnlockExitFightControl';

/** The selected moment's choices under the map: the controls its Timeline row holds. */
export function RoomMomentControls({
  interactions,
  moment,
  room,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly moment: RoomMoment | undefined;
  readonly room: WorkspaceRoomSummary;
}): ReactNode {
  if (moment?.encounter === undefined && moment?.unlockExitFight === undefined) return null;
  return (
    <CopiedControlsScope suffix="--moment">
      <div aria-label="Moment choices" className="moment-controls" role="group">
        {moment.unlockExitFight === undefined ? null : (
          <UnlockExitFightControl encounter={moment.unlockExitFight} interactions={interactions} />
        )}
        {moment.encounter === undefined ? null : (
          <EncounterEventControls
            controls={moment.encounter}
            interactions={interactions}
            room={room}
          />
        )}
      </div>
    </CopiedControlsScope>
  );
}
