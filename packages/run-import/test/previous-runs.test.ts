import { describe, expect, it } from 'vitest';

import { createProjectDocument } from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import { recordedPreviousRuns } from '../src/previous-runs';
import { decodeRunRecord, RUN_RECORD_RECENT_RUNS, type RunRecordHistory } from '../src/run-record';
import { fixture, throughRoom } from './support/run-import';

const underworld = createProjectDocument(catalog, {
  projectId: 'previous-runs-import',
  routeKey: 'Underworld',
}).route;
const surface = createProjectDocument(catalog, {
  projectId: 'previous-runs-import-surface',
  routeKey: 'Surface',
}).route;
const run = (...roomsEntered: string[]) => ({ roomsEntered: [...roomsEntered].sort() });

describe('previous-run flags read from a record', () => {
  it('keeps as many completed runs as the widest modelled unseen window reads', () => {
    const windows = catalog.rooms.values.flatMap((room) =>
      room.force?.kind === 'unseenForRuns' ? [room.force.runs] : [],
    );
    expect(Math.max(...windows)).toBe(RUN_RECORD_RECENT_RUNS);
  });

  it('forces a Story room no run of its window entered', () => {
    const history = (recentRuns: RunRecordHistory['recentRuns']): RunRecordHistory => ({
      recentRuns,
    });
    // Arachne reads the last 3 runs and Narcissus the last 6.
    expect(
      recordedPreviousRuns(
        catalog,
        underworld,
        history([run('N_Hub'), run('N_Hub'), run('N_Hub'), run('F_Story01', 'G_Story01')]),
      ),
    ).toEqual({ forcedStoryRooms: ['F_Story01'] });
    expect(
      recordedPreviousRuns(catalog, underworld, history([run(), run(), run('F_Story01')])),
    ).toEqual({ forcedStoryRooms: ['G_Story01'] });
    // A profile with fewer completed runs than the window has seen neither.
    expect(recordedPreviousRuns(catalog, underworld, history([]))).toEqual({
      forcedStoryRooms: ['F_Story01', 'G_Story01'],
    });
  });

  it("forces a boss-area tool point the realm's last run reached without its seed or ore", () => {
    const history: RunRecordHistory = {
      recentRuns: [run('F_Story01', 'G_Story01')],
      lastUnderworldRun: {
        roomsEntered: ['F_Boss01', 'F_PreBoss01', 'G_PreBoss01'],
        resourcesGained: ['OreFSilver', 'PlantGCattailSeed'],
      },
      lastSurfaceRun: { roomsEntered: ['N_PreBoss01'], resourcesGained: [] },
    };
    expect(recordedPreviousRuns(catalog, underworld, history)).toEqual({
      forcedToolPoints: { F: ['Shovel'], G: ['Pickaxe'] },
    });
    // Each realm reads its own record.
    expect(recordedPreviousRuns(catalog, surface, history)).toEqual({
      forcedToolPoints: { N: ['Shovel', 'Pickaxe'] },
    });
  });

  it('round-trips a record with history and refuses an unsorted one', () => {
    const record = {
      ...fixture('underworld-933'),
      history: { recentRuns: [run('F_Story01')], lastSurfaceRun: run() },
    };
    expect(() => decodeRunRecord(record)).toThrow(/resourcesGained/);
    const valid = {
      ...record,
      history: {
        recentRuns: [run('F_Story01')],
        lastSurfaceRun: { roomsEntered: [], resourcesGained: [] },
      },
    };
    expect(decodeRunRecord(valid).history).toEqual(valid.history);
    expect(() =>
      decodeRunRecord({ ...valid, history: { recentRuns: [{ roomsEntered: ['b', 'a'] }] } }),
    ).toThrow(/sorted/);
  });

  it('authors the flags on import and reports a record that kept no history', () => {
    // The run as a record made before the recorder kept the history.
    const { history: _history, ...record } = throughRoom(fixture('underworld-933'), 1);
    void _history;
    const imported = projectFromRunRecord(catalog, {
      ...record,
      history: { recentRuns: [run(), run(), run(), run('G_Story01')] },
    });
    expect(imported.project.route.previousRuns).toEqual({ forcedStoryRooms: ['F_Story01'] });
    expect(imported.report.entries.filter((entry) => entry.area === 'previousRuns')).toEqual([]);
    const without = projectFromRunRecord(catalog, record);
    expect(without.project.route).not.toHaveProperty('previousRuns');
    expect(without.report.entries.filter((entry) => entry.area === 'previousRuns')).toMatchObject([
      { reason: 'notInRecord' },
    ]);
  });

  it("takes the caller's flags over the record's history, validated by the engine", () => {
    const { history: _history, ...record } = throughRoom(fixture('underworld-933'), 1);
    void _history;
    const given = projectFromRunRecord(catalog, record, {
      previousRuns: { forcedStoryRooms: ['G_Story01'] },
    });
    expect(given.project.route.previousRuns).toEqual({ forcedStoryRooms: ['G_Story01'] });
    expect(given.report.entries.filter((entry) => entry.area === 'previousRuns')).toEqual([]);
    // A flag the route cannot hold is refused like any other loadout command.
    const refused = projectFromRunRecord(catalog, record, {
      previousRuns: { forcedStoryRooms: ['N_Story01'] },
    });
    expect(refused.project.route).not.toHaveProperty('previousRuns');
    expect(refused.report.entries).toContainEqual(
      expect.objectContaining({
        area: 'loadout',
        reason: 'refused',
        applied: expect.objectContaining({ kind: 'ReplacePreviousRuns' }),
      }),
    );
  });

  // Run 1069 was played under a plan with every flag off, though its history forces both
  // Underworld Story rooms; F_Combat04's played doors offer neither.
  it("imports a steered run's doors under the flags its plan set", () => {
    const record = throughRoom(fixture('underworld-1069'), 5);
    const fromHistory = projectFromRunRecord(catalog, record);
    expect(fromHistory.project.route.previousRuns?.forcedStoryRooms).toEqual([
      'F_Story01',
      'G_Story01',
    ]);
    expect(fromHistory).toMatchObject({
      kind: 'stopped',
      stop: { area: 'doors', code: 'targetMissing', record: { roomIndex: 4 } },
    });
    const asPlanned = projectFromRunRecord(catalog, record, { previousRuns: {} });
    expect(asPlanned.project.route).not.toHaveProperty('previousRuns');
    expect(asPlanned.report.rooms?.find((room) => room.roomIndex === 4)?.verdict).toBe('accepted');
    expect(asPlanned.kind === 'stopped' ? asPlanned.stop.record?.roomIndex : undefined).not.toBe(4);
  });
});
