import type * as RoomMoves from '../../src/room-moves';

/** Each record room the walk composed, and whether the replay composed the play its search judged. */
export interface ComposedRoom {
  readonly roomIndex: number;
  readonly judged: boolean;
}

/**
 * The room moves module with its room composition observed into `rooms`, for
 * a test's `vi.mock` of it.
 */
export function observeComposedRooms(
  module: typeof RoomMoves,
  rooms: ComposedRoom[],
): typeof RoomMoves {
  return {
    ...module,
    composeRoom: (context, roomIndex, options) => {
      const judged = module.composeRoom(context, roomIndex, options);
      rooms.push({ roomIndex, judged });
      return judged;
    },
  };
}
