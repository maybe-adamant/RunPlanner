import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { importObservingLateEdits, type LateEdit } from './support/late-edits';
import {
  enteredRooms,
  fixture,
  mismatchLines,
  occurrence,
  reward,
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

  // The pick room's Path points rose by two, the third slot's bonus.
  it("takes the Spell's slot from the Path points its pick added", () => {
    const spell = reward(imported.project, 'N-r2-d561337').traitOffersByAcquisitionRole['self'];
    expect(spell).toMatchObject({
      giverKey: 'SpellDrop',
      selectedOptionKey: 'option3',
      options: [{}, {}, { traitKey: 'SpellPotionTrait' }],
    });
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

  it("stands Q_MiniBoss05's unspawned Shrine stock on None, its recorded items stocked", () => {
    expect(record.rooms[43]!.name).toBe('Q_MiniBoss05');
    expect(record.rooms[43]!.store).toMatchObject({ kind: 'hermesShrine', spawned: false });
    const shrine = occurrence(imported.project, 'Q-r43').hermesShrine;
    expect(shrine?.anchorId).toBe('none');
    expect(
      Object.fromEntries(
        Object.entries(shrine?.offerBySlot ?? {}).map(([slot, offer]) => [slot, offer?.rewardType]),
      ),
    ).toEqual({ first: 'HealBigDrop', secondLeft: 'MaxHealthDrop', secondRight: 'MaxManaDrop' });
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

  it('stops where stock on a room that cannot host it was used', () => {
    expect(record.rooms[5]).toMatchObject({ name: 'F_Story01', store: { kind: 'well' } });
    expect(catalog.rooms.byKey.F_Story01?.roomShop).toBeUndefined();
    const rooms = record.rooms.map((room, index) =>
      index === 5 && room.store !== undefined
        ? { ...room, store: { ...room.store, purchaseCount: 1 } }
        : room,
    );
    const stopped = projectFromRunRecord(catalog, { ...record, rooms });
    expect(stopped.kind === 'stopped' && stopped.stop).toEqual({
      area: 'well',
      code: 'stockOnNonHost',
      record: { roomIndex: 5, visit: 0 },
    });
  });
});
