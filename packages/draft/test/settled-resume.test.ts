import { describe, expect, it, vi } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import type { ProjectCommand } from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { draftProject } from '../src';
import { DRAFT_CORPUS_SPEC_COUNT, draftCorpusEntry } from './draft-corpus/corpus';

/** Each settled edit whose project, evaluated from the assembly before it, differs from a fresh walk. */
const differing: string[] = [];
let settled = 0;

// The edited project evaluated from the assembly the edit started from continues that walk
// from a room start; a copy of the project shares no biome plan with it, so the fresh
// evaluation walks every biome from its start.
vi.mock('@run-planner/engine/authoring', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@run-planner/engine/authoring')>();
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
          settled += 1;
          const project = outcome.assembly.project;
          const resumed = simulateProjectAssembly(catalog, project, before);
          const fresh = simulateProjectAssembly(catalog, structuredClone(project));
          if (canonical(resumed.evaluation) !== canonical(fresh.evaluation))
            differing.push(command.kind);
          return outcome;
        },
      };
    },
  };
});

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

function entryNamed(name: string) {
  for (let index = 0; index < DRAFT_CORPUS_SPEC_COUNT; index += 1) {
    const entry = draftCorpusEntry(index);
    if (entry.name === name) return entry;
  }
  throw new Error(`no corpus entry ${name}`);
}

describe('Draft settled edits', () => {
  // Drafts that replace a door's reward after its room has been entered: the reward is drawn
  // when the door is created, so the edit settles from before that room.
  it.each([
    ['D2 medium Hammer Artemis prefix 2', 8],
    ['D2 medium Hammer Artemis prefix 2', 2],
  ] as const)('%s seed %i: every settled edit equals a fresh walk', (name, seed) => {
    differing.length = 0;
    settled = 0;
    const entry = entryNamed(name);
    expect(draftProject(catalog, entry.base, entry.spec, seed).kind).toBe('drafted');
    expect(settled).toBeGreaterThan(100);
    expect(differing).toEqual([]);
  });
});
