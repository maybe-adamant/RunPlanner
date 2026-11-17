import type { Catalog } from '../catalog-schema';

type RawRecord = Record<string, unknown>;

function rawRecord(value: unknown): RawRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : undefined;
}

/** The game name of the occurrence a raw placement names, when the plan holds it. */
function placedGameName(route: RawRecord, placement: RawRecord): string | undefined {
  const biomes = Array.isArray(route.biomes) ? route.biomes : [];
  for (const biome of biomes) {
    const record = rawRecord(biome);
    if (record?.biomeKey !== placement.biomeKey) continue;
    const occurrences = rawRecord(record?.topology)?.occurrences;
    if (!Array.isArray(occurrences)) return undefined;
    const occurrence = occurrences
      .map(rawRecord)
      .find((candidate) => candidate?.occurrenceId === placement.occurrenceId);
    return typeof occurrence?.gameName === 'string' ? occurrence.gameName : undefined;
  }
  return undefined;
}

/**
 * A plan saved before its room stopped hosting a family (Q_Combat12-16 lost
 * Fishing in 103.5, their maps holding no FishingPoint) can still place that
 * family there: the placement goes. A placement that only breaks a spacing or
 * depth rule is context-invalid and stays with its finding.
 */
export function dropUnhostedResourcePlacements(raw: unknown, catalog: Catalog): unknown {
  const document = rawRecord(raw);
  const route = rawRecord(document?.route);
  const placements = rawRecord(route?.resourcePlacements);
  if (document === undefined || route === undefined || placements === undefined) return raw;
  let changed = false;
  const next: RawRecord = { ...placements };
  for (const [family, value] of Object.entries(placements)) {
    const placement = rawRecord(value);
    if (placement === undefined) continue;
    const gameName = placedGameName(route, placement);
    const room = gameName === undefined ? undefined : catalog.rooms.byKey[gameName];
    if (room === undefined) continue;
    if ((room.resourcePointSupport.families as readonly string[]).includes(family)) continue;
    next[family] = null;
    changed = true;
  }
  return changed ? { ...document, route: { ...route, resourcePlacements: next } } : raw;
}
