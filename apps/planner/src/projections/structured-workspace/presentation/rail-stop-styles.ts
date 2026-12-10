import type { WorkspaceRoomSummary } from '../contract';
import type { WorkspaceMarker } from '../contracts/navigation';
import type { WorkspaceRailStopStyle } from '../contracts/structure';

/** One styled room kind's stop: its heading, its look and the control a click opens. */
interface RailStopStyleEntry {
  /** The stop's heading in place of its room's name, which its line then names. */
  readonly heading: string;
  readonly style: WorkspaceRailStopStyle;
  readonly primaryControl: (room: WorkspaceRoomSummary) => WorkspaceMarker;
}

/** The room's first choice to make: its Judgment, figurine or keepsake, else the room. */
function firstRoomChoice(room: WorkspaceRoomSummary): WorkspaceMarker {
  return (
    room.judgment?.marker ?? room.figurine?.marker ?? room.keepsakeSelection?.marker ?? room.marker
  );
}

const railStopStyles: Partial<Readonly<Record<WorkspaceRoomSummary['kind'], RailStopStyleEntry>>> =
  {
    Boss: { heading: 'Boss', style: 'boss', primaryControl: firstRoomChoice },
    PostBoss: { heading: 'Postboss', style: 'postboss', primaryControl: firstRoomChoice },
  };

/** The styled stop of a room by its catalog kind; absent for every ordinary stop. */
export function railStopStyleForRoom(room: WorkspaceRoomSummary): RailStopStyleEntry | undefined {
  return railStopStyles[room.kind];
}
