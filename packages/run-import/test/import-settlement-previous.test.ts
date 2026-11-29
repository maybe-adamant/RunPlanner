import { describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import { fixture } from './support/run-import';

/** Whether each evaluation the importer asked for carried the engine's previous assembly. */
const evaluations: boolean[] = [];

vi.mock('@run-planner/engine/simulation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@run-planner/engine/simulation')>();
  return {
    ...actual,
    simulateProjectAssembly: (...args: Parameters<typeof actual.simulateProjectAssembly>) => {
      evaluations.push(args[2] !== undefined);
      return actual.simulateProjectAssembly(...args);
    },
  };
});

describe('run import evaluations', () => {
  it('hands the engine its previous assembly for every evaluation after the starting one', () => {
    const record = fixture('underworld-933');
    projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['F'], dream: false },
      rooms: record.rooms.slice(0, 14),
    });
    // The starting project; the room search places required items as its own moves, so any
    // later collect the engine settles carries the previous assembly.
    expect(evaluations[0]).toBe(false);
    expect(evaluations.slice(1).every(Boolean)).toBe(true);
  });
});
