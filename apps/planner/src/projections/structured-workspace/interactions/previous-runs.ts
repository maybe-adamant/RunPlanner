import {
  createRouteAddress,
  previousRunsDomain,
  routePreviousRuns,
  storyRoomForcedByPreviousRuns,
  toolPointForcedByPreviousRuns,
  type PreviousRuns,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { PreviousRunToolForce } from '@run-planner/engine/simulation';
import type { WorkspacePreviousRunsControl } from '../contracts/structure';
import { declaredRoomIconEncounter } from '../presentation/room-icon';

/**
 * The route's previous-run flags as one checkbox each; absent when its route
 * can hold none. Every toggle replaces the complete record.
 */
export function bindPreviousRuns(
  catalog: Catalog,
  project: ProjectDocument,
): WorkspacePreviousRunsControl | undefined {
  const route = project.route;
  const domain = previousRunsDomain(catalog, route);
  if (domain.storyRooms.length === 0 && domain.toolPoints.length === 0) return undefined;
  const current = routePreviousRuns(route);
  const replace = (previousRuns: PreviousRuns) =>
    Object.freeze({
      command: Object.freeze({
        kind: 'ReplacePreviousRuns' as const,
        route: createRouteAddress(route.routeKey),
        previousRuns,
      }),
    });
  const storyRooms = domain.storyRooms.map((room) => {
    const on = storyRoomForcedByPreviousRuns(current, room.gameName);
    const others = (current.forcedStoryRooms ?? []).filter((name) => name !== room.gameName);
    const declaration = catalog.rooms.byKey[room.gameName];
    const npcKey =
      declaration === undefined
        ? undefined
        : declaredRoomIconEncounter(catalog, declaration)?.npcKey;
    return Object.freeze({
      gameName: room.gameName,
      label: declaration?.label ?? room.gameName,
      ...(npcKey === undefined ? {} : { npcKey }),
      runs: room.runs,
      on,
      toggle: replace({
        ...current,
        forcedStoryRooms: on ? others : [...others, room.gameName],
      }),
    });
  });
  const toolPoints = domain.toolPoints.map((entry) =>
    Object.freeze({
      biomeKey: entry.biomeKey,
      label: catalog.biomes.byKey[entry.biomeKey]?.label ?? entry.biomeKey,
      families: Object.freeze(
        entry.families.map((family) => {
          const on = toolPointForcedByPreviousRuns(current, entry.biomeKey, family);
          const held = current.forcedToolPoints?.[entry.biomeKey] ?? [];
          return Object.freeze({
            family,
            missed: toolPointMissed(family),
            on,
            toggle: replace({
              ...current,
              forcedToolPoints: {
                ...current.forcedToolPoints,
                [entry.biomeKey]: on
                  ? held.filter((candidate) => candidate !== family)
                  : [...held, family],
              },
            }),
          });
        }),
      ),
    }),
  );
  return Object.freeze({
    storyRooms: Object.freeze(storyRooms),
    toolPoints: Object.freeze(toolPoints),
  });
}

/** The inline reason a refused tool host gives: the flags that would allow it. */
export function previousRunToolSentences(
  catalog: Catalog,
  flags: readonly PreviousRunToolForce[] | undefined,
): readonly string[] {
  if (flags === undefined || flags.length === 0) return [];
  const names = flags.map(
    (flag) =>
      `${catalog.biomes.byKey[flag.biomeKey]?.label ?? flag.biomeKey} ${toolPointMissed(flag.family)}`,
  );
  return [`Turn on ${names.join(' and ')} in Previous runs to allow it.`];
}

/** The tool point's gathered resource, as the panel and its reasons name it. */
function toolPointMissed(family: 'Shovel' | 'Pickaxe'): 'seed' | 'ore' {
  return family === 'Shovel' ? 'seed' : 'ore';
}
