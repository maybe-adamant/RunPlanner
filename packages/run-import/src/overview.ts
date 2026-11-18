import { readStoreOverview } from './commerce';
import { importEncounters } from './encounters';
import type { RunImportContext } from './import';
import { authoredOccurrence } from './occurrences';
import { importResourcePlacements } from './resources';

/**
 * Stage 1, the room's Overview: the facts the game fixes before it writes the
 * room's entry save, read directly from the record once the walk has entered
 * the turn's room, before anything of the room is played. Its encounters are
 * read for the phases the engine has reached there; a phase reached only by a
 * later move is read as the walk reaches it.
 */
export function readOverview(context: RunImportContext): void {
  const roomIndex = context.turn();
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const used = `overview:${occurrenceId}`;
  if (context.used.has(used) || !context.entered(occurrenceId)) return;
  context.used.add(used);
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  importEncounters(context);
  importResourcePlacements(context);
  const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
  if (occurrence !== undefined) readStoreOverview(context, biomeKey, occurrence);
}
