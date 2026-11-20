import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunImport } from '../src/import';
import { importObservingLateEdits, type LateEdit } from './support/late-edits';
import {
  enteredRooms,
  fixture,
  mismatchLines,
  occurrence,
  withNemesisBet,
} from './support/run-import';

describe('run import of the 6-fear Surface victory with Circe', () => {
  const record = fixture('surface-circe');
  let imported: RunImport;
  let late: readonly LateEdit[];
  beforeAll(() => {
    ({ imported, late } = importObservingLateEdits(catalog, record));
  });

  it('completes as a valid plan entering every recorded room, its entry saves matched', () => {
    expect(imported.kind).toBe('complete');
    expect(enteredRooms(imported.project)).toEqual(record.rooms.map((room) => room.name));
    expect(mismatchLines(imported.report)).toEqual([]);
    expect(late).toEqual([]);
  });

  it("buys Q_PreBoss01's Mystery Boon from its first slot", () => {
    expect(record.rooms[47]!.name).toBe('Q_PreBoss01');
    const preboss = occurrence(imported.project, 'Q-r47');
    expect(preboss.state.kind === 'shop' && preboss.state.shop?.offers['MixedProgress1']).toEqual(
      expect.objectContaining({
        optionKey: 'BlindBoxLoot',
        reward: expect.objectContaining({ offer: { rewardType: 'BlindBoxLoot' } }),
      }),
    );
    expect(preboss.roomActions.order).toContainEqual(
      expect.objectContaining({ kind: 'interactShopOffer', offerKey: 'MixedProgress1' }),
    );
  });
});

describe('run import of the 6-fear Underworld victory with Circe', () => {
  // The capture predates the recorded kill race of H_Combat03's Nemesis cage, so the test states it.
  const record = withNemesisBet(fixture('underworld-circe'), 26, 'win');
  let imported: RunImport;
  let late: readonly LateEdit[];
  beforeAll(() => {
    ({ imported, late } = importObservingLateEdits(catalog, record));
  });

  it('completes as a valid plan entering every recorded room, its entry saves matched', () => {
    expect(imported.kind).toBe('complete');
    expect(enteredRooms(imported.project)).toEqual(record.rooms.map((room) => room.name));
    expect(mismatchLines(imported.report)).toEqual([]);
    expect(late).toEqual([]);
  });

  it("puts H_Combat03's Gorgon Athena on its second-fought cage, after the first cage's Pom", () => {
    expect(record.rooms[26]!.name).toBe('H_Combat03');
    const fields = occurrence(imported.project, 'H-r26');
    // The record opened the Pom's cage, Cage01, first; the Pom's level (476) is stamped before
    // Athena's boon (500), so Athena comes with the second cage.
    expect(
      fields.roomActions.order.flatMap((action) =>
        action.kind === 'completeFieldsCage' ? [action.phaseKey] : [],
      ),
    ).toEqual(['Cage01', 'Cage02']);
    expect(
      Object.entries(fields.encounters.gorgonResultByPhase ?? {}).filter(
        ([, result]) => result.athenaOffer != null,
      ),
    ).toEqual([
      [
        'Cage02',
        {
          athenaTriggerConditionMet: true,
          athenaOffer: {
            traitKeys: [
              'AthenaProjectileBoon',
              'InvulnerabilityCastBoon',
              'RetaliateInvulnerabilityBoon',
            ],
            selectedOptionKey: 'option2',
          },
        },
      ],
    ]);
    expect(fields.roomActions.order).toContainEqual({ kind: 'interactGorgon', phaseKey: 'Cage02' });
  });
});
