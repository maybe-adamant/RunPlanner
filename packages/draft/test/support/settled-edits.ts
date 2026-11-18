import { catalog } from '@run-planner/hades2-catalog';
import type { ProjectCommand } from '@run-planner/engine/authored-project';
import type * as Authoring from '@run-planner/engine/authoring';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';

/** The settled edits of the current draft, and those whose resumed walk differs from a fresh one. */
export const settledEdits = { settled: 0, differing: [] as string[] };

/** A value's text with sorted keys and Map and Set entries, so equal products read equal. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, current: unknown) => {
    if (current instanceof Map) return { $map: [...current.entries()] };
    if (current instanceof Set) return { $set: [...current] };
    if (current === null || typeof current !== 'object' || Array.isArray(current)) return current;
    return Object.fromEntries(
      Object.entries(current).sort(([left], [right]) => (left < right ? -1 : 1)),
    );
  });
}

/**
 * The authoring entry with each applied edit also evaluated from the assembly the edit
 * started from, which continues that walk from a room start, and compared with a fresh
 * walk: a copy of the project shares no biome plan with it, so the fresh evaluation walks
 * every biome from its start. A test file mocks `@run-planner/engine/authoring` with it.
 */
export function withSettledEditCheck(actual: typeof Authoring): typeof Authoring {
  return {
    ...actual,
    createAuthoringSession: (...args: Parameters<typeof actual.createAuthoringSession>) => {
      const session = actual.createAuthoringSession(...args);
      return {
        ...session,
        apply: (command: ProjectCommand, admission?: 'settled' | 'noNewFinding') => {
          const before = session.current();
          const outcome = session.apply(command, admission);
          if (outcome.kind !== 'applied') return outcome;
          settledEdits.settled += 1;
          const project = outcome.assembly.project;
          const resumed = simulateProjectAssembly(catalog, project, before);
          const fresh = simulateProjectAssembly(catalog, structuredClone(project));
          if (canonical(resumed.evaluation) !== canonical(fresh.evaluation))
            settledEdits.differing.push(command.kind);
          return outcome;
        },
      };
    },
  };
}
