import type { Catalog, ForcedResourceFamily } from '../catalog-schema';
import {
  normalizePreviousRuns,
  previousRunsDomain,
  type PreviousRuns,
} from '../authored-project/previous-runs';

type RawRecord = Record<string, unknown>;

function rawRecord(value: unknown): RawRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : undefined;
}

/** The game name of the occurrence a raw placement names, when the plan holds it. */
function placedGameName(route: RawRecord, placement: RawRecord): string | undefined {
  const biomes = Array.isArray(route.biomes) ? route.biomes : [];
  const biome = biomes.map(rawRecord).find((record) => record?.biomeKey === placement.biomeKey);
  const occurrences = rawRecord(biome?.topology)?.occurrences;
  if (!Array.isArray(occurrences)) return undefined;
  const occurrence = occurrences
    .map(rawRecord)
    .find((candidate) => candidate?.occurrenceId === placement.occurrenceId);
  return typeof occurrence?.gameName === 'string' ? occurrence.gameName : undefined;
}

/**
 * Before 104.1 a Shovel or Pickaxe target on a boss-area room was legal through
 * the realm's last run without saying so. A plan saved then gets that biome's
 * previous-run tool flag for each such target, unless its familiar already forces
 * the point, so no placement it held becomes invalid.
 */
export function forcePlacedToolPointsByPreviousRuns(raw: unknown, catalog: Catalog): unknown {
  const document = rawRecord(raw);
  const route = rawRecord(document?.route);
  const placements = rawRecord(route?.resourcePlacements);
  if (document === undefined || route === undefined || placements === undefined) return raw;
  if (typeof route.routeKey !== 'string' || catalog.routes.byKey[route.routeKey] === undefined)
    return raw;
  const itineraryBiomeKeys = Array.isArray(route.itineraryBiomeKeys)
    ? route.itineraryBiomeKeys.filter((key): key is string => typeof key === 'string')
    : [];
  const familiarKey = rawRecord(route.loadout)?.familiarKey;
  const flags: Record<string, ForcedResourceFamily[]> = {};
  for (const family of ['Shovel', 'Pickaxe'] as const) {
    const placement = rawRecord(placements[family]);
    if (placement === undefined || typeof placement.biomeKey !== 'string') continue;
    const gameName = placedGameName(route, placement);
    const branches =
      gameName === undefined
        ? undefined
        : catalog.rooms.byKey[gameName]?.resourcePointSupport.forcedPoints?.[family];
    if (
      branches === undefined ||
      !branches.some((branch) => branch.kind === 'lastRun') ||
      branches.some((branch) => branch.kind === 'familiar' && branch.familiarKey === familiarKey)
    )
      continue;
    (flags[placement.biomeKey] ??= []).push(family);
  }
  if (Object.keys(flags).length === 0) return raw;
  const existing = (rawRecord(route.previousRuns) ?? {}) as PreviousRuns;
  const merged = normalizePreviousRuns(
    {
      ...existing,
      forcedToolPoints: Object.fromEntries(
        [...new Set([...Object.keys(existing.forcedToolPoints ?? {}), ...Object.keys(flags)])].map(
          (biomeKey) => [
            biomeKey,
            [...(existing.forcedToolPoints?.[biomeKey] ?? []), ...(flags[biomeKey] ?? [])],
          ],
        ),
      ),
    },
    previousRunsDomain(catalog, { routeKey: route.routeKey, itineraryBiomeKeys }),
  );
  if (merged === undefined) return raw;
  return { ...document, route: { ...route, previousRuns: merged } };
}
