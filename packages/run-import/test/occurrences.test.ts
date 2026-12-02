import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { ProjectDocument } from '@run-planner/engine/authored-project';
import { projectFromRunRecord } from '../src/import';
import { DocumentedReads } from '../src/documented-reads';
import { RecordOccurrences } from '../src/occurrences';
import { RecordView } from '../src/room-view';
import { fixture, throughRoom } from './support/run-import';

describe('record occurrences of an Ephyra Hub', () => {
  // N_Hub, then N_Combat05 (r3), its N_Sub03 side room (r4) and N_Combat05's return (r5).
  const record = throughRoom(fixture('surface-1067'), 6);
  const imported = projectFromRunRecord(catalog, record);
  const topology = imported.project.route.biomes[0]!.topology!;
  const hub = topology.decisions.find((decision) => decision.kind === 'hub');
  const main =
    hub?.kind === 'hub' ? hub.openTargets.find((t) => t.hubSlotKey === 'combat05') : undefined;
  const sideRooms = topology.decisions.find(
    (decision) =>
      decision.kind === 'localVisit' && decision.sourceOccurrenceId === main?.occurrenceId,
  );
  const side =
    sideRooms?.kind === 'localVisit'
      ? Object.values(sideRooms.targetsBySlot).find(
          (target) =>
            topology.occurrences.find((entry) => entry.occurrenceId === target.occurrenceId)
              ?.gameName === 'N_Sub03',
        )
      : undefined;

  /** The plan with the main room and its side room authored under other identities. */
  const renamed = (): ProjectDocument =>
    JSON.parse(
      JSON.stringify(imported.project)
        .replaceAll(`"${main!.occurrenceId}"`, '"N-main"')
        .replaceAll(`"${side!.occurrenceId}"`, '"N-side"'),
    ) as ProjectDocument;

  it("moves every visit of a main room to the Hub slot's identity, its return included", () => {
    expect(record.rooms.slice(2, 6).map((room) => room.name)).toEqual([
      'N_Hub',
      'N_Combat05',
      'N_Sub03',
      'N_Combat05',
    ]);
    const occurrences = new RecordOccurrences(catalog, record);
    const before = occurrences.occurrenceOf(3);
    occurrences.bindEngineOccurrences(renamed());
    expect(occurrences.visitsOf('N-main')).toEqual([3, 5]);
    expect(occurrences.occurrenceOf(5)).toBe('N-main');
    expect(occurrences.visitsOf(before)).toEqual([]);
    expect(occurrences.visitsOf('N-side')).toEqual([4]);
    expect(occurrences.boardVisits('N')).toEqual([2, 6]);
  });

  it("reads only through a board stay's exit at its turn, and the main room's stay at the main room's", () => {
    const occurrences = new RecordOccurrences(catalog, record);
    occurrences.bindEngineOccurrences(renamed());
    let turn = 2;
    const reads = new DocumentedReads(catalog, new RecordView(record), occurrences, () => turn);
    const visits = (occurrenceId: string) => reads.visits(occurrenceId).map((view) => view.index);
    expect(visits('N-main')).toEqual([3]);
    expect(visits('N-side')).toEqual([]);
    expect(() => reads.room(4)).toThrow(RangeError);
    turn = 3;
    expect(visits('N-main')).toEqual([3, 5]);
    expect(visits('N-side')).toEqual([4]);
    expect(() => reads.room(6)).toThrow(RangeError);
  });
});
