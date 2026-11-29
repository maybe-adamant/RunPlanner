import type { RunImportContext } from './import';

export type ConversionKind = 'artificer' | 'timePiece';

/** A room's recorded conversions one by one: each Artificer, then each Time Piece. */
export function recordedConversions(
  context: RunImportContext,
  roomIndex: number,
): readonly ConversionKind[] {
  const conversions = context.roomOf(roomIndex).room.conversions;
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
  throughRoom = context.runFacts.roomCount - 1,
): void {
  for (let roomIndex = 0; roomIndex < context.runFacts.roomCount; roomIndex += 1) {
    if (roomIndex > throughRoom) break;
    const kinds = recordedConversions(context, roomIndex);
    if (kinds.length === 0 || context.used.has(`conversion:${roomIndex}`)) continue;
    context.note({
      area: 'conversion',
      reason: 'notInRecord',
      record: { roomIndex, visit: 0 },
      ...(kinds.length > 1 ? { count: kinds.length } : {}),
    });
  }
}
