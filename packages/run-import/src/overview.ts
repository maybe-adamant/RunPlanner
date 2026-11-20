import { readStoreOverview } from './commerce';
import { importEncounters } from './encounters';
import type { RunImportContext } from './import';
import { importNemesisFamilies } from './nemesis';
import { authoredOccurrence } from './occurrences';
import { importResourcePlacements } from './resources';

/**
 * Stage 1, the room's Overview: the facts the game fixes before it writes the
 * room's entry save (encounters, store presence, Shop, Shrine, Well and
 * Contract stock), read directly from the record once the walk has entered the
 * turn's room, before anything of the room is played. Nemesis's event family,
 * fixed as she spawns on entry, is read from the set she spoke. Resource placements and
 * whether the Well was opened are facts of the room's play the record holds,
 * read directly in the same pass. Encounters are read on every pass, for the
 * phases the engine has reached: a phase only a later move reaches is read as
 * the walk reaches it.
 */
export function readOverview(context: RunImportContext): void {
  importEncounters(context);
  importNemesisFamilies(context);
  const roomIndex = context.turn();
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const used = `overview:${occurrenceId}`;
  if (context.used.has(used) || !context.entered(occurrenceId)) return;
  context.used.add(used);
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  importResourcePlacements(context);
  const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
  if (occurrence !== undefined) readStoreOverview(context, biomeKey, occurrence);
}
