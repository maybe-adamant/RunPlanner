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
import { projectFromRunRecord, RunImportWalk, type RunImportContext } from '../src/import';
import { RecordOccurrences } from '../src/occurrences';
import { convertRoomPickups } from '../src/dispositions';
import { usesLeftByPlan } from '../src/room-uses';
import type { RunRecord } from '../src/run-record';
import { fixture, occurrence } from './support/run-import';

describe('ship-wheel conversions through the live room', () => {
  it('rejects a pinned Artificer replacement whose transform the plan refuses', () => {
    // The Surface capture's O_Combat05 (record room 25), its Meta wheel pickup not yet converted.
    const record = fixture('surface');
    const imported = projectFromRunRecord(catalog, record);
    const wheel = createAcquisitionRoleAddress(
      createRewardWheelOfferAddress(
        createBiomeAddress('Surface', 'O'),
        createOccurrenceId('O-r25'),
        'wheel1',
        'offer1',
      ),
      'self',
    );
    const project = applyProjectCommand(imported.project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: wheel,
      value: { kind: 'normal' },
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const notes: unknown[] = [];
    const context = {
      catalog,
      record,
      occurrences: new RecordOccurrences(catalog, record),
      assembly: () => assembly,
      used: new Set<string>(),
      apply: () => false,
      transaction: (run: () => boolean) => run(),
      collectRequired: () => false,
      note: (entry: unknown) => notes.push(entry),
    } as unknown as RunImportContext;
    expect(
      convertRoomPickups(context, 25, true, {
        kinds: ['artificer'],
        replacement: { rewardType: 'MaxHealthDrop', assumed: false },
      }),
    ).toBe(false);
    expect(notes).toMatchObject([{ area: 'conversion', reason: 'refused', address: wheel }]);
  });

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
    // The Onion is never used: the Poseidon use stays for the room's other boon.
    expect(
      usesLeftByPlan(walk.context, 'O', occurrence(project, 'O-r22'), 22).get('PoseidonUpgrade'),
    ).toBe(1);
    expect(convertRoomPickups(walk.context, 22, true, { kinds: ['timePiece'] })).toBe(true);
    const ship = occurrence(walk.assembly.project, 'O-r22').state;
    expect(ship.kind === 'shipCombat' && ship.wheels['wheel1']?.offers['offer1']).toMatchObject({
      offer: { payload: { source: 'PoseidonUpgrade' } },
      dispositionByAcquisitionRole: { source: { kind: 'timePiece' } },
    });
  });
});
