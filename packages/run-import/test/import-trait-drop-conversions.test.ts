import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createRoomRunStateCheckpointAddress,
  type OccurrenceId,
} from '@run-planner/engine/authored-project';
import {
  runStateSnapshotForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import { projectFromRunRecord } from '../src/import';
import { describeEntry, fixture, mismatchLines, occurrence } from './support/run-import';

describe('run import of a Time Piece on a trait drop', () => {
  // Run 1071 through O_PreBoss01, whose Shop boon took Poseidon's Treasure bonus: the Time Piece
  // turned its bones into gold, so the room's uses show the other five drops and no bones.
  const PRE_BOSS = 31;

  it("goldifies the bonus drop the room's uses leave unexplained", () => {
    const imported = projectFromRunRecord(catalog, fixture('surface-1071'));
    expect(imported.kind).toBe('complete');
    expect(
      imported.report.entries
        .filter((entry) => entry.area === 'conversion' || entry.reason === 'mismatch')
        .map(describeEntry),
    ).toEqual([]);
    expect(mismatchLines(imported.report)).toEqual([]);

    const room = occurrence(imported.project, 'O-r31');
    const drops = Object.entries(room.acquisitionSites ?? {}).flatMap(([siteKey, site]) =>
      siteKey.startsWith('traitGenerated:')
        ? Object.entries(site?.pickupEntries ?? {}).map(
            ([entryKey, entry]) => `${entryKey} ${entry?.dispositionByAcquisitionRole.self?.kind}`,
          )
        : [],
    );
    expect(drops).toEqual([
      'smallGold normal',
      'tinyGold1 normal',
      'tinyGold2 normal',
      'minorHeal1 normal',
      'minorHeal2 normal',
      'bones timePiece',
    ]);

    // The next entry save leaves the Epic Time Piece one of its four uses.
    const assembly = simulateProjectAssembly(catalog, imported.project);
    const exit = runStateSnapshotForProjectEvaluationAssembly(
      assembly,
      createRoomRunStateCheckpointAddress(
        createOccurrenceAddress(
          createBiomeAddress(imported.project.route.routeKey, 'O'),
          'O-r31' as OccurrenceId,
        ),
        { kind: 'beforeRoomExit' },
      ),
    );
    const record = fixture('surface-1071');
    expect(record.rooms[PRE_BOSS + 1]!.entry?.traits?.GoldifyKeepsake?.boonConversionUses).toBe(1);
    expect(exit?.keepsakes.timePiece?.remainingCharges).toBe(1);
  });
});
