import type { RunImportContext } from './import';
import type { RoomView } from './room-view';
import type { RunRecordRoom } from './run-record/model';

export type ConversionKind = 'artificer' | 'timePiece';

/** A room's recorded conversions one by one: each Artificer, then each Time Piece. */
export function recordedConversions(room: RunRecordRoom): readonly ConversionKind[] {
  const conversions = room.conversions;
  return [
    ...Array<ConversionKind>(conversions?.artificer ?? 0).fill('artificer'),
    ...Array<ConversionKind>(conversions?.timePiece ?? 0).fill('timePiece'),
  ];
}

/**
 * Conversions never placed: a room whose search found no sequence doing what
 * the record counts, or one the walk never composed. A stopped walk reports
 * those through its stop's room.
 */
export function reportUnplacedDispositions(
  context: RunImportContext,
  rooms: readonly RoomView[],
  throughRoom = rooms.length - 1,
): void {
  for (const { index: roomIndex, room } of rooms) {
    if (roomIndex > throughRoom) break;
    const kinds = recordedConversions(room);
    if (kinds.length === 0 || context.used.has(`conversion:${roomIndex}`)) continue;
    context.note({
      area: 'conversion',
      reason: 'notInRecord',
      record: { roomIndex, visit: 0 },
      ...(kinds.length > 1 ? { count: kinds.length } : {}),
    });
  }
}
