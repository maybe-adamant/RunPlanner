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
import { projectFromRunRecord, type RunImportContext } from '../src/import';
import { RecordOccurrences } from '../src/occurrences';
import { convertRoomPickups } from '../src/dispositions';
import { fixture } from './support/run-import';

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
});
