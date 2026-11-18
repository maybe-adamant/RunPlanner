import type { RunImportContext } from '../../src/import';
import type * as RoomMoves from '../../src/room-moves';

/** Each record room the walk composed, and whether the replay composed the play its search judged. */
export interface ComposedRoom {
  readonly roomIndex: number;
  readonly judged: boolean;
}

/** Observes a room's walk state just before the room is composed; it must leave it as it was. */
export type BeforeComposing = (context: RunImportContext, roomIndex: number) => void;

/**
 * The room moves module with its room composition observed into `rooms`, for
 * a test's `vi.mock` of it; `before` sees each room's walk state first.
 */
export function observeComposedRooms(
  module: typeof RoomMoves,
  rooms: ComposedRoom[],
  before?: { current?: BeforeComposing | undefined },
): typeof RoomMoves {
  return {
    ...module,
    composeRoom: (context, roomIndex, options) => {
      before?.current?.(context, roomIndex);
      const judged = module.composeRoom(context, roomIndex, options);
      rooms.push({ roomIndex, judged });
      return judged;
    },
  };
}
