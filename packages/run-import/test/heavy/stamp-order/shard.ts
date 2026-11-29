import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { ProjectDocument } from '@run-planner/engine/authored-project';
import { projectFromRunRecord, type RunImport } from '../../../src/import';
import { fixture } from '../../support/run-import';

/**
 * Stamp ordering only drops orders the save's trait stamps contradict: each
 * capture fixture imports with it on and off to the same room verdicts and the
 * same authored project, its rooms' rows in no order.
 */
export const STAMP_ORDER_SHARDS = 4;

const FIXTURES = [
  'dream',
  'fresh',
  'fresh-oceanus',
  'oceanus-locks',
  'surface',
  'surface-circe',
  'surface-victory',
  'underworld-1010',
  'underworld-1049',
  'underworld-930',
  'underworld-933',
  'underworld-933-abandoned',
  'underworld-circe',
] as const;

/**
 * Fixtures whose two imports may differ, with the reason. None today; an entry
 * here names a room whose stamps choose between plays the save cannot tell apart.
 */
const DIFFERENCES: Readonly<Partial<Record<(typeof FIXTURES)[number], string>>> = {};

/** The project with every occurrence's rows in no order. */
function unordered(project: ProjectDocument): unknown {
  return {
    ...project,
    route: {
      ...project.route,
      biomes: project.route.biomes.map((biome) => ({
        ...biome,
        topology:
          biome.topology === undefined || biome.topology === null
            ? undefined
            : {
                ...biome.topology,
                occurrences: biome.topology.occurrences.map((occurrence) => ({
                  ...occurrence,
                  roomActions: {
                    ...occurrence.roomActions,
                    order: occurrence.roomActions.order.map((row) => JSON.stringify(row)).sort(),
                  },
                })),
              },
      })),
    },
  };
}

/** Imports this shard's fixtures (`index % STAMP_ORDER_SHARDS`) both ways and compares them. */
export function stampOrderShard(shard: number): void {
  const fixtures = FIXTURES.filter((_, index) => index % STAMP_ORDER_SHARDS === shard);
  describe('run import with and without stamp ordering', () => {
    const imports = new Map<string, RunImport>();
    const both = fixtures.flatMap((name) =>
      [true, false].map((stampOrder) => [name, stampOrder] as const),
    );

    it.each(both)('imports %s, stamp order %s', (name, stampOrder) => {
      imports.set(
        `${name}:${stampOrder}`,
        projectFromRunRecord(catalog, fixture(name), { stampOrder }),
      );
    });

    it.each(fixtures.filter((name) => DIFFERENCES[name] === undefined))(
      'imports %s to the same rooms and rows either way',
      (name) => {
        const on = imports.get(`${name}:true`)!;
        const off = imports.get(`${name}:false`)!;
        expect(off.report.rooms).toEqual(on.report.rooms);
        expect(unordered(off.project)).toEqual(unordered(on.project));
      },
    );
  });
}
