import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createProjectDocument,
  type HubAction,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { RunImportWalk } from '../src/import';
import type { RunImportReportEntry } from '../src/report';
import type { RunRecord } from '../src/run-record';
import { fixture, occurrence, reward, throughRoom } from './support/run-import';

/** An Ephyra-only record walked to its end, with the Hub's visit order as each room search began. */
function walkEphyra(record: RunRecord) {
  const cut = { ...record, route: { ...record.route, biomes: ['N'] } };
  const project = createProjectDocument(catalog, {
    projectId: 'hub-turns',
    routeKey: 'Surface',
    configuredBiomeCount: 1,
  });
  const actionsAtSearch = new Map<number, readonly HubAction[]>();
  const entries: RunImportReportEntry[] = [];
  const walk: RunImportWalk = new RunImportWalk(
    catalog,
    cut,
    simulateProjectAssembly(catalog, project),
    entries,
    {
      onRoomSearch: (roomIndex) => {
        if (!actionsAtSearch.has(roomIndex))
          actionsAtSearch.set(roomIndex, hubOf(walk.assembly.project)?.actions ?? []);
      },
    },
  );
  walk.importLoadout();
  walk.run();
  return { walk, actionsAtSearch, project: walk.assembly.project, entries };
}

function hubOf(project: ProjectDocument) {
  const hub = project.route.biomes[0]!.topology?.decisions.find(
    (decision) => decision.kind === 'hub',
  );
  return hub?.kind === 'hub' ? hub : undefined;
}

const visit = (hubSlotKey: string): HubAction => ({ kind: 'roomVisit', hubSlotKey });

describe('run import of an Ephyra Hub one board stay at a time', () => {
  // The Surface capture through its fourth board stay's main room, N_Combat10 (r11).
  const surface = fixture('surface');
  const { walk, actionsAtSearch, project } = walkEphyra(throughRoom(surface, 11));

  it('answers each board stay with its own fountain use and the room it exits to', () => {
    expect([3, 7, 9, 11].map((index) => surface.rooms[index]!.name)).toEqual([
      'N_Combat02',
      'N_Combat14',
      'N_Combat06',
      'N_Combat10',
    ]);
    // Each main room is searched while the Hub holds only the stays before and including its own.
    expect(actionsAtSearch.get(3)).toEqual([visit('combat02')]);
    expect(actionsAtSearch.get(7)).toEqual([visit('combat02'), visit('combat14')]);
    expect(actionsAtSearch.get(9)).toEqual([
      visit('combat02'),
      visit('combat14'),
      visit('combat06'),
    ]);
    // The board that sent the walk to N_Combat10 (r10) used the fountain first.
    expect(actionsAtSearch.get(11)).toEqual([
      visit('combat02'),
      visit('combat14'),
      visit('combat06'),
      { kind: 'useFountain' },
      visit('combat10'),
    ]);
  });

  it('opens every first-board door under its offered identity, a never-entered one included', () => {
    expect(hubOf(project)?.openTargets).toContainEqual({
      hubSlotKey: 'combat04',
      occurrenceId: 'N-r2-d560707',
    });
    // N_Combat04 was never entered: its reward is its first board door's.
    expect(walk.occurrences.visitsOf('N-r2-d560707')).toEqual([]);
    expect(reward(project, 'N-r2-d560707').offer).toEqual({ rewardType: 'MaxManaDropBig' });
    // An entered main room keeps the offered identity on every visit.
    expect(walk.occurrences.visitsOf('N-r2-d560725')).toEqual([3, 5]);
    expect(occurrence(project, 'N-r2-d560725').gameName).toBe('N_Combat02');
  });
});

describe('run import of an Ephyra main room with its side room', () => {
  // surface-1067: N_Combat05 (r3), its N_Sub03 side room (r4) and its return (r5).
  const record = fixture('surface-1067');
  const { walk, project } = walkEphyra(throughRoom(record, 6));

  it('answers the side room and its generation in the main room’s own stay', () => {
    expect(record.rooms.slice(2, 7).map((room) => room.name)).toEqual([
      'N_Hub',
      'N_Combat05',
      'N_Sub03',
      'N_Combat05',
      'N_Hub',
    ]);
    const main = hubOf(project)?.openTargets.find((target) => target.hubSlotKey === 'combat05');
    expect(main?.occurrenceId).toBe('N-r2-d561337');
    const sideRooms = project.route.biomes[0]!.topology!.decisions.find(
      (decision) =>
        decision.kind === 'localVisit' && decision.sourceOccurrenceId === main?.occurrenceId,
    );
    expect(sideRooms?.kind === 'localVisit' && sideRooms.visitOrder).toEqual([
      'N-r2-d561337-sideDoor3',
    ]);
    expect(sideRooms?.kind === 'localVisit' && sideRooms.targetsBySlot['sideDoor3']).toEqual({
      occurrenceId: 'N-r2-d561337-sideDoor3',
      generation: 'generated',
    });
    expect(walk.occurrences.visitsOf('N-r2-d561337')).toEqual([3, 5]);
    expect(walk.occurrences.visitsOf('N-r2-d561337-sideDoor3')).toEqual([4]);
  });
});
