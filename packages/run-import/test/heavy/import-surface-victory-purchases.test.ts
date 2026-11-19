import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createOccurrenceId,
  createRouteAddress,
} from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { projectFromRunRecord, RunImportWalk } from '../../src/import';
import { searchRoomMoves } from '../../src/room-moves';
import { fixture, occurrence, throughRoom } from '../support/run-import';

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

  it("judges Q_PreBoss01's Survival-first and Large Survival-first plays apart", () => {
    // The record ending in Q_PreBoss01, entered with nothing bought. Either armor bought first
    // restocks the Travel Deal refill from its own group: left unbought, the two orders reach one
    // room record whose refill domains differ, so each order is judged.
    const record = throughRoom(fixture('surface-victory'), 48);
    const preboss = record.rooms[49]!;
    const played = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 49
          ? {
              ...preboss,
              uses: {},
              traitScreens: [],
              traits: { acquired: [], removed: [], upgraded: [] },
              store: { ...preboss.store!, purchases: [] },
            }
          : room,
      ),
    }).project;
    const entered = applyProjectCommand(played, catalog, {
      kind: 'ReplacePlanEnd',
      route: createRouteAddress(played.route.routeKey),
      planEnd: { biomeKey: 'Q', occurrenceId: createOccurrenceId('Q-r49') },
    });
    const walk = new RunImportWalk(catalog, record, simulateProjectAssembly(catalog, entered), []);
    walk.occurrences.bindEngineOccurrences(entered);
    const firstPurchases = searchRoomMoves(walk.context, 49).leaves.flatMap((leaf) => {
      const labels = leaf.steps.flatMap((step) => (step.op === 'apply' ? [step.label] : []));
      const purchases = labels.filter((label) => label.startsWith('buy'));
      return labels.includes('refill unbought') && purchases.length === 3 ? [purchases[0]!] : [];
    });
    expect(firstPurchases).toEqual(
      expect.arrayContaining([
        'buy ["interactShopOffer","LargeSurvival"]',
        'buy ["interactShopOffer","Survival"]',
      ]),
    );
  });
});
