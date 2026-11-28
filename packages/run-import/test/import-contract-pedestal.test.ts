import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { fixture, occurrence } from './support/run-import';

describe('run import of a Contract pedestal holding a Mystery Boon', () => {
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, fixture('surface-1066'));
  });

  it("collects Q's Preboss pedestal through its Poseidon choice and reaches the Boss", () => {
    expect(imported.kind).toBe('complete');
    expect(imported.report.end).toEqual({
      cause: 'abandoned',
      record: { roomIndex: 47, visit: 0 },
    });
    expect(imported.report.rooms?.[47]).toMatchObject({ verdict: 'accepted', introduced: [] });
    const preboss = occurrence(imported.project, 'Q-r47');
    expect(preboss.infernalContractPedestal).toMatchObject({ optionKey: 'BlindBoxLoot' });
    expect(preboss.roomActions.order).toContainEqual(
      expect.objectContaining({ kind: 'interactInfernalContractPedestal' }),
    );
    expect(
      preboss.acquisitionSites?.infernalContractPedestal?.pickupEntries?.['infernalContractReward'],
    ).toMatchObject({
      offer: {
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' },
      },
      traitOffersByAcquisitionRole: {
        hiddenSource: {
          giverKey: 'Poseidon',
          options: [{ traitKey: 'FocusDamageShaveBoon' }, {}, {}],
          selectedOptionKey: 'option1',
        },
      },
    });
  });
});
