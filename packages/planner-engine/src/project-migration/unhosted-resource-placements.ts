type RawRecord = Record<string, unknown>;

function rawRecord(value: unknown): RawRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : undefined;
}

/**
 * The rooms each family stopped being hosted in at revision 103.5: Q_Combat12-16
 * inherit `HasFishingPoint`, but their maps place no FishingPoint.
 */
const unhostedSinceRevision5: Readonly<Record<string, readonly string[]>> = Object.freeze({
  Fishing: Object.freeze(['Q_Combat12', 'Q_Combat13', 'Q_Combat14', 'Q_Combat15', 'Q_Combat16']),
});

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
 * A plan saved before 103.5 can place a family on a room that lost it then: the
 * placement goes. Any other placement on a room that does not host its family
 * (left by a room replacement) and any spacing or depth breach stay with their
 * findings.
 */
export function dropUnhostedResourcePlacements(raw: unknown): unknown {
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
    if (gameName === undefined || unhostedSinceRevision5[family]?.includes(gameName) !== true)
      continue;
    next[family] = null;
    changed = true;
  }
  return changed ? { ...document, route: { ...route, resourcePlacements: next } } : raw;
}
