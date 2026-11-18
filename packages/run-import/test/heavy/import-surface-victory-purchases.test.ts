import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../../src/import';
import { fixture, occurrence } from '../support/run-import';

describe('run import of purchases in altered Surface victories', () => {
  const record = fixture('surface-victory');

  // The altered record leaves P_PostBoss01 no play its next entry save accepts, so the
  // room is searched again without stamp order and with repeated states kept.
  it('opens two Shrine boxes delivered to one room on the gods of its two screens', () => {
    // P_PostBoss01's rushed box delayed to land beside P_Combat09's in Q_Combat15.
    const postBoss = record.rooms[41]!;
    const combat = record.rooms[44]!;
    const poseidon = postBoss.traitScreens[0]!;
    const { exit: _exit, ...last } = record.rooms[45]!;
    void _exit;
    const result = projectFromRunRecord(catalog, {
      ...record,
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [
        ...record.rooms.slice(0, 41),
        {
          ...postBoss,
          uses: {
            GiftRack: 1,
            SurfaceShop: 3,
            HealthFountainP: 1,
            OlympusOutdoorExitDoor: 1,
            TalentDrop: 1,
          },
          traitScreens: [],
          traits: {
            ...postBoss.traits,
            acquired: postBoss.traits.acquired.filter(
              (trait) => trait.name !== 'FocusDamageShaveBoon',
            ),
          },
          store: {
            ...postBoss.store!,
            purchases: postBoss.store!.purchases!.map((purchase) =>
              purchase.slot === 2 ? { slot: 2, delivery: 'delayed', delay: 2 } : purchase,
            ),
          },
        },
        ...record.rooms.slice(42, 44),
        {
          ...combat,
          uses: { ...combat.uses, BlindBoxLoot: 2, PoseidonUpgrade: 1 },
          traitScreens: [...combat.traitScreens, poseidon],
          traits: {
            ...combat.traits,
            acquired: [
              ...combat.traits.acquired,
              { name: 'FocusDamageShaveBoon', rarity: 'Rare', worldTime: 1631 },
            ],
          },
        },
        last,
      ],
    });
    const sites = occurrence(result.project, 'Q-r44').acquisitionSites ?? {};
    const gods = Object.values(sites).flatMap((site) =>
      Object.values(site?.pickupEntries ?? {}).flatMap((entry) =>
        entry?.offer.payload?.kind === 'BoonSource' ? [entry.offer.payload.source] : [],
      ),
    );
    expect(gods.sort()).toEqual(['ApolloUpgrade', 'PoseidonUpgrade']);
  });

  it("buys a Mystery Boon in Q_PreBoss01's first slot over settlement's draw of it in the second", () => {
    // Settlement draws BlindBoxLoot into MixedProgress2; the record moves it to MixedProgress1.
    const preboss = record.rooms[49]!;
    const [boon, ...rest] = preboss.store!.stock;
    const result = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 49
          ? {
              ...preboss,
              uses: { ...preboss.uses, BlindBoxLoot: 1 },
              store: {
                ...preboss.store!,
                stock: [
                  { slot: 1, name: 'BlindBoxLoot', type: 'Consumable' },
                  { ...boon!, slot: 2 },
                  ...rest.slice(1),
                ],
              },
            }
          : room,
      ),
    });
    const shop = occurrence(result.project, 'Q-r49').state;
    expect(shop.kind === 'shop' && shop.shop?.offers).toMatchObject({
      MixedProgress1: { optionKey: 'BlindBoxLoot' },
      MixedProgress2: {
        optionKey: 'RandomLoot',
        reward: { offer: { payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } } },
      },
    });
    expect(occurrence(result.project, 'Q-r49').roomActions.order).toContainEqual(
      expect.objectContaining({ kind: 'interactShopOffer', offerKey: 'MixedProgress1' }),
    );
    expect(
      result.report.entries.filter(
        (entry) => entry.reason === 'refused' && entry.record?.roomIndex === 49,
      ),
    ).toEqual([]);
  });
});
