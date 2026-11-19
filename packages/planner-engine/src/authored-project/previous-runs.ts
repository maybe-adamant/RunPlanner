import type { Catalog, ForcedResourceFamily, RoomDeclaration } from '../catalog-schema';
import { routeInitialProfile } from './route-profile';
import {
  expectArray,
  expectExactKeys,
  expectRecord,
  expectString,
  failProjectDocument,
} from './validation';

/**
 * What the player's recent completed runs make legal that the engine refuses
 * otherwise. Every flag is off while absent, so a plan stores only flags on.
 */
export interface PreviousRuns {
  /** Story rooms no run of their last `ForceIfUnseenForRuns` runs entered: forced wherever eligible. */
  readonly forcedStoryRooms?: readonly string[];
  /**
   * By biome, the families whose boss-area point the realm's last run forces:
   * it reached that area and gained none of the biome's seed (Shovel) or ore (Pickaxe).
   */
  readonly forcedToolPoints?: Readonly<Record<string, readonly ForcedResourceFamily[]>>;
}

/** The flags a route can hold, in canonical order. */
export interface PreviousRunsDomain {
  readonly storyRooms: readonly {
    readonly gameName: string;
    readonly biomeKey: string;
    readonly runs: number;
  }[];
  readonly toolPoints: readonly {
    readonly biomeKey: string;
    readonly families: readonly ForcedResourceFamily[];
  }[];
}

const forcedFamilies: readonly ForcedResourceFamily[] = Object.freeze(['Shovel', 'Pickaxe']);

/** Every flag off: a route without the record, or a direct biome evaluation. */
export const NO_PREVIOUS_RUNS: PreviousRuns = Object.freeze({});

/** The route's flags, every one off while the record is absent. */
export function routePreviousRuns(route: { readonly previousRuns?: PreviousRuns }): PreviousRuns {
  return route.previousRuns ?? NO_PREVIOUS_RUNS;
}

function hasLastRunBranch(room: RoomDeclaration, family: ForcedResourceFamily): boolean {
  return (
    room.resourcePointSupport.forcedPoints?.[family]?.some(
      (branch) => branch.kind === 'lastRun',
    ) === true
  );
}

/**
 * The flags a route's itinerary can hold. A brand-new profile has no previous
 * runs; a tool flag needs a forcing room whose points the route sets up.
 */
export function previousRunsDomain(
  catalog: Catalog,
  route: { readonly routeKey: string; readonly itineraryBiomeKeys: readonly string[] },
): PreviousRunsDomain {
  if (routeInitialProfile(catalog, route.routeKey).kind === 'freshFile')
    return Object.freeze({ storyRooms: Object.freeze([]), toolPoints: Object.freeze([]) });
  const storyRooms = route.itineraryBiomeKeys.flatMap((biomeKey) =>
    catalog.rooms.values.flatMap((room) =>
      room.roomSetKey === biomeKey && room.force?.kind === 'unseenForRuns'
        ? [Object.freeze({ gameName: room.gameName, biomeKey, runs: room.force.runs })]
        : [],
    ),
  );
  const toolPoints = route.itineraryBiomeKeys.flatMap((biomeKey) => {
    const hosts = catalog.rooms.values.filter(
      (room) =>
        room.roomSetKey === biomeKey &&
        room.resourcePointSupport.excludedRouteKeys?.includes(route.routeKey) !== true,
    );
    const families = forcedFamilies.filter((family) =>
      hosts.some((room) => hasLastRunBranch(room, family)),
    );
    return families.length === 0
      ? []
      : [Object.freeze({ biomeKey, families: Object.freeze(families) })];
  });
  return Object.freeze({
    storyRooms: Object.freeze(storyRooms),
    toolPoints: Object.freeze(toolPoints),
  });
}

/** Strict decoding: known keys, entries in the route's domain, canonical order, nothing empty. */
export function decodePreviousRuns(
  raw: unknown,
  path: string,
  domain: PreviousRunsDomain,
): PreviousRuns {
  const record = expectRecord(raw, path);
  expectExactKeys(
    record,
    [
      ...('forcedStoryRooms' in record ? ['forcedStoryRooms'] : []),
      ...('forcedToolPoints' in record ? ['forcedToolPoints'] : []),
    ],
    path,
  );
  if (record.forcedStoryRooms === undefined && record.forcedToolPoints === undefined)
    failProjectDocument(path, 'must hold a flag that is on');
  const result: { -readonly [Key in keyof PreviousRuns]: PreviousRuns[Key] } = {};
  if (record.forcedStoryRooms !== undefined) {
    const storyPath = `${path}.forcedStoryRooms`;
    const rooms = expectArray(record.forcedStoryRooms, storyPath).map((value, index) =>
      expectString(value, `${storyPath}[${index}]`),
    );
    if (rooms.length === 0) failProjectDocument(storyPath, 'must not be empty');
    const canonical = domain.storyRooms
      .map((room) => room.gameName)
      .filter((gameName) => rooms.includes(gameName));
    for (const [index, gameName] of rooms.entries())
      if (!canonical.includes(gameName))
        failProjectDocument(
          `${storyPath}[${index}]`,
          `${gameName} is not forced by previous runs here`,
        );
    if (canonical.length !== rooms.length || canonical.some((name, index) => rooms[index] !== name))
      failProjectDocument(storyPath, 'must list distinct rooms in itinerary order');
    result.forcedStoryRooms = Object.freeze(rooms);
  }
  if (record.forcedToolPoints !== undefined) {
    const toolPath = `${path}.forcedToolPoints`;
    const byBiome = expectRecord(record.forcedToolPoints, toolPath);
    const keys = Object.keys(byBiome);
    if (keys.length === 0) failProjectDocument(toolPath, 'must not be empty');
    const canonicalKeys = domain.toolPoints
      .map((entry) => entry.biomeKey)
      .filter((biomeKey) => keys.includes(biomeKey));
    for (const biomeKey of keys)
      if (!canonicalKeys.includes(biomeKey))
        failProjectDocument(`${toolPath}.${biomeKey}`, 'has no previous-run tool point here');
    if (canonicalKeys.some((biomeKey, index) => keys[index] !== biomeKey))
      failProjectDocument(toolPath, 'must list biomes in itinerary order');
    const decoded: Record<string, readonly ForcedResourceFamily[]> = {};
    for (const entry of domain.toolPoints) {
      if (!keys.includes(entry.biomeKey)) continue;
      const familyPath = `${toolPath}.${entry.biomeKey}`;
      const families = expectArray(byBiome[entry.biomeKey], familyPath).map((value, index) =>
        expectString(value, `${familyPath}[${index}]`),
      );
      if (families.length === 0) failProjectDocument(familyPath, 'must not be empty');
      const canonical = entry.families.filter((family) => families.includes(family));
      for (const [index, family] of families.entries())
        if (!(canonical as readonly string[]).includes(family))
          failProjectDocument(
            `${familyPath}[${index}]`,
            `${family} has no previous-run point here`,
          );
      if (
        canonical.length !== families.length ||
        canonical.some((f, index) => families[index] !== f)
      )
        failProjectDocument(familyPath, 'must list distinct families, Shovel first');
      decoded[entry.biomeKey] = Object.freeze(canonical);
    }
    result.forcedToolPoints = Object.freeze(decoded);
  }
  return Object.freeze(result);
}

/**
 * The canonical record of `value`'s flags inside `domain`, in any order;
 * undefined when none is on. Flags outside the domain are dropped.
 */
export function normalizePreviousRuns(
  value: PreviousRuns,
  domain: PreviousRunsDomain,
): PreviousRuns | undefined {
  const story = domain.storyRooms
    .map((room) => room.gameName)
    .filter((gameName) => value.forcedStoryRooms?.includes(gameName) === true);
  const tools = domain.toolPoints.flatMap((entry) => {
    const families = entry.families.filter(
      (family) => value.forcedToolPoints?.[entry.biomeKey]?.includes(family) === true,
    );
    return families.length === 0 ? [] : [[entry.biomeKey, Object.freeze(families)] as const];
  });
  if (story.length === 0 && tools.length === 0) return undefined;
  return Object.freeze({
    ...(story.length === 0 ? {} : { forcedStoryRooms: Object.freeze(story) }),
    ...(tools.length === 0 ? {} : { forcedToolPoints: Object.freeze(Object.fromEntries(tools)) }),
  });
}

/** Whether every flag `value` turns on is one the domain holds. */
export function previousRunsWithin(value: PreviousRuns, domain: PreviousRunsDomain): boolean {
  const rooms = new Set(domain.storyRooms.map((room) => room.gameName));
  if (value.forcedStoryRooms?.some((gameName) => !rooms.has(gameName)) === true) return false;
  return Object.entries(value.forcedToolPoints ?? {}).every(([biomeKey, families]) => {
    const declared = domain.toolPoints.find((entry) => entry.biomeKey === biomeKey)?.families;
    return families.every((family) => declared?.includes(family) === true);
  });
}

export function samePreviousRuns(
  left: PreviousRuns | undefined,
  right: PreviousRuns | undefined,
): boolean {
  if (left === right) return true;
  return JSON.stringify(left ?? NO_PREVIOUS_RUNS) === JSON.stringify(right ?? NO_PREVIOUS_RUNS);
}

/** Whether the route forces this Story room through its previous runs. */
export function storyRoomForcedByPreviousRuns(
  previousRuns: PreviousRuns,
  gameName: string,
): boolean {
  return previousRuns.forcedStoryRooms?.includes(gameName) === true;
}

/** Whether the biome's boss-area point of this family is forced by the realm's last run. */
export function toolPointForcedByPreviousRuns(
  previousRuns: PreviousRuns,
  biomeKey: string,
  family: ForcedResourceFamily,
): boolean {
  return previousRuns.forcedToolPoints?.[biomeKey]?.includes(family) === true;
}
