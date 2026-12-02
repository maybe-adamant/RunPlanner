import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createOccurrenceId,
  createRewardWheelOfferAddress,
} from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { projectFromRunRecord, RunImportWalk } from '../src/import';
import { usesLeftByPlan } from '../src/room-uses';
import type { RunRecord } from '../src/run-record';
import { fixture, occurrence } from './support/run-import';

describe('ship-wheel pickup uses through the live room', () => {
  it("names a forfeited boon's use from its Red Onion, so a same-god use is not its own", () => {
    // The Surface capture's O_Combat06 (record room 22): the forfeit vow turned its wheel's
    // Poseidon boon into a Red Onion, which a Time Piece turned to Gold. As if another
    // Poseidon boon of the room had been used, before its Time Piece is authored.
    const record = fixture('surface');
    const imported = projectFromRunRecord(catalog, record);
    const wheel = createAcquisitionRoleAddress(
      createRewardWheelOfferAddress(
        createBiomeAddress('Surface', 'O'),
        createOccurrenceId('O-r22'),
        'wheel1',
        'offer1',
      ),
      'source',
    );
    const project = applyProjectCommand(imported.project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: wheel,
      value: { kind: 'normal' },
    });
    const used: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 22 ? { ...room, uses: { ...room.uses, PoseidonUpgrade: 1 } } : room,
      ),
    };
    const walk = new RunImportWalk(catalog, used, simulateProjectAssembly(catalog, project), []);
    walk.standAt(22);
    // The Onion is never used: the Poseidon use stays for the room's other boon.
    expect(
      usesLeftByPlan(walk.context, 'O', occurrence(project, 'O-r22'), 22).get('PoseidonUpgrade'),
    ).toBe(1);
  });
});
