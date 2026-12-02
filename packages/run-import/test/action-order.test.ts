import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { roomActionKey, type RoomActionReference } from '@run-planner/engine/authored-project';
import { shrinePendingMarker, skeletonGaps, stampInversions } from '../src/action-order';
import type { RunImportContext } from '../src/import';
import type { RunRecord, RunRecordRoom, RunRecordTraitUpgrade } from '../src/run-record';
import { RecordView } from '../src/room-view';
import { fixture } from './support/run-import';

const fountain: RoomActionReference = { kind: 'useFountain' } as RoomActionReference;
const rack: RoomActionReference = { kind: 'interactKeepsakeRack' } as RoomActionReference;
/** A Hermes Shrine delivery of a Pom, picked up in the room. */
const pom: RoomActionReference = {
  kind: 'interactAcquisitionEntry',
  siteKey: 'hermesShrineDelivery',
  entryKey: 'pom',
} as RoomActionReference;

/** A one-room record read as the walk reads it. */
const recordView = (room: unknown) => new RecordView({ rooms: [room] } as unknown as RunRecord);

/**
 * A context standing on one occurrence, N_PostBoss01 of the Surface capture:
 * its rack took Lucky Tooth at 150, and with the Phial its fountain raised
 * Apollo's Sprint boon at 100 before a delivered Pom raised its level at 200.
 */
function postbossContext(order: readonly RoomActionReference[]): RunImportContext {
  const recorded = fixture('surface').rooms[19]!;
  const upgrade = (worldTime: number, from: string, level: number): RunRecordTraitUpgrade => ({
    name: 'ApolloSprintBoon',
    from: { rarity: from, level: 1 },
    to: { rarity: 'Heroic', level },
    worldTime,
  });
  const room: RunRecordRoom = {
    ...recorded,
    traits: {
      acquired: [{ name: 'LuckyToothKeepsake', worldTime: 150 }],
      removed: [],
      upgraded: [upgrade(100, 'Common', 1), upgrade(200, 'Heroic', 2)],
    },
  };
  const occurrence = {
    occurrenceId: 'N-r19',
    gameName: recorded.name,
    state: { kind: 'postBoss' },
    keepsakeRack: { keepsakeKey: 'LuckyToothKeepsake' },
    acquisitionSites: {
      hermesShrineDelivery: {
        pickupEntries: {
          pom: {
            offer: { rewardType: 'StackUpgrade' },
            traitOffersByAcquisitionRole: {},
            levelResolutionsByAcquisitionRole: {
              self: { kind: 'fixed', targetTraitKey: 'ApolloSprintBoon' },
            },
          },
        },
      },
    },
    roomActions: { order },
  };
  const project = {
    route: {
      routeKey: 'Surface',
      biomes: [{ biomeKey: 'N', topology: { occurrences: [occurrence] } }],
    },
  };
  return {
    catalog,
    roomOf: (index: number) => recordView(room).room(index),
    visitRooms: () => [recordView(room).room(0)],
    assembly: () => ({ project }),
    occurrences: { visitsOf: () => [0], firstVisit: () => 0 },
    // A lone room: no earlier room holds a Spell snapshot.
    documented: { spellSnapshotBefore: () => undefined },
  } as unknown as RunImportContext;
}

const pair = (earlier: RoomActionReference, later: RoomActionReference) =>
  `${roomActionKey(earlier)}|${roomActionKey(later)}`;

describe('ordering a room by its trait stamps', () => {
  it("keeps a fountain's rarity rise from a Pom of the same boon", () => {
    // Played in order, no stamp contradicts the order; the Pom never claims the rise at 100.
    expect([...stampInversions(postbossContext([fountain, rack, pom]), 'N', 'N-r19')]).toEqual([]);
    // The fountain placed after the rack contradicts the rise's stamp, as the record has it.
    expect([...stampInversions(postbossContext([rack, fountain, pom]), 'N', 'N-r19')]).toEqual([
      pair(rack, fountain),
    ]);
  });
});

const blindBox: RoomActionReference = {
  kind: 'interactShopOffer',
  offerKey: 'Boon',
} as RoomActionReference;
const refill: RoomActionReference = {
  kind: 'interactAcquisitionEntry',
  siteKey: 'roomExit',
  entryKey: 'travelDealRefill',
} as RoomActionReference;

/** A god's screen of three boons, the first picked. */
const screen = (giverKey: string, traitKeys: readonly [string, string, string]) => ({
  kind: 'traits',
  giverKey,
  options: traitKeys.map((traitKey) => ({ traitKey, rarity: 'Common' })),
  selectedOptionKey: 'option1',
});

/**
 * A Shop whose Blind Box opened `boxGod`'s screen and whose Travel Deal
 * refill opened `refillGod`'s, the record listing Apollo's screen first. The
 * picks carry no stamps, so only the screens order the actions.
 */
function shopContext(boxGod: 'Apollo' | 'Zeus'): RunImportContext {
  const boons = {
    Apollo: ['ApolloSpecialBoon', 'ApolloBlindBoon', 'PerfectDamageBonusBoon'],
    Zeus: ['BoltRetaliateBoon', 'ElementalDamageFloorBoon', 'ZeusCastBoon'],
  } as const;
  const refillGod = boxGod === 'Apollo' ? 'Zeus' : 'Apollo';
  const room = {
    ...fixture('surface').rooms[17]!,
    traitScreens: (['Apollo', 'Zeus'] as const).map((god) => ({
      giver: `${god}Upgrade`,
      options: boons[god].map((name, index) => ({ name, chosen: index === 0 })),
    })),
    traits: { acquired: [], removed: [], upgraded: [] },
  } as RunRecordRoom;
  const reward = (god: 'Apollo' | 'Zeus', role: string) => ({
    offer: { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: `${god}Upgrade` } },
    traitOffersByAcquisitionRole: { [role]: screen(god, boons[god]) },
  });
  const occurrence = {
    occurrenceId: 'P-r45',
    gameName: room.name,
    state: {
      kind: 'shop',
      shop: {
        offers: {
          Boon: { offer: { rewardType: 'BlindBoxLoot' }, traitOffersByAcquisitionRole: {} },
        },
        travelDealRefill: { reward: reward(refillGod, 'source') },
      },
    },
    acquisitionSites: { roomExit: { pickupEntries: { Boon: reward(boxGod, 'hiddenSource') } } },
    roomActions: { order: [blindBox, refill] },
  };
  return {
    catalog,
    roomOf: (index: number) => recordView(room).room(index),
    visitRooms: () => [recordView(room).room(0)],
    assembly: () => ({
      project: {
        route: {
          routeKey: 'Surface',
          biomes: [{ biomeKey: 'P', topology: { occurrences: [occurrence] } }],
        },
      },
    }),
    occurrences: { visitsOf: () => [0], firstVisit: () => 0 },
    // A lone room: no earlier room holds a Spell snapshot.
    documented: { spellSnapshotBefore: () => undefined },
  } as unknown as RunImportContext;
}

describe('ordering a room by its trait screens', () => {
  it("opens a Shop's Blind Box on the screen listed before the Travel Deal refill's", () => {
    expect([...stampInversions(shopContext('Apollo'), 'P', 'P-r45')]).toEqual([]);
    expect([...stampInversions(shopContext('Zeus'), 'P', 'P-r45')]).toEqual([
      pair(blindBox, refill),
    ]);
  });
});

const purchase: RoomActionReference = {
  kind: 'purchaseHermesShrineOffer',
  generationKey: 'initial:first',
} as RoomActionReference;

/**
 * N_PostBoss01 of the Surface capture with a Hermes Shrine whose first item
 * was bought delayed by 4 rooms at 100, before its rack took Lucky Tooth at 150.
 */
function shrineContext(order: readonly RoomActionReference[]): RunImportContext {
  const recorded = fixture('surface').rooms[19]!;
  const marker = shrinePendingMarker(catalog, 4)!;
  const room: RunRecordRoom = {
    ...recorded,
    traitScreens: [],
    store: {
      kind: 'hermesShrine',
      stock: [{ slot: 1, name: 'ArmorBoost' }],
      purchases: [{ slot: 1, delivery: 'delayed', delay: 4 }],
    },
    traits: {
      acquired: [
        { name: marker.name, worldTime: 100, remainingUses: marker.remainingUses },
        { name: 'LuckyToothKeepsake', worldTime: 150 },
      ],
      removed: [],
      upgraded: [],
    },
  };
  const occurrence = {
    occurrenceId: 'N-r19',
    gameName: recorded.name,
    state: { kind: 'postBoss' },
    keepsakeRack: { keepsakeKey: 'LuckyToothKeepsake' },
    hermesShrine: { offerBySlot: { first: { rewardType: 'ArmorBoost', delay: 4 } } },
    roomActions: { order },
  };
  return {
    catalog,
    roomOf: (index: number) => recordView(room).room(index),
    visitRooms: () => [recordView(room).room(0)],
    assembly: () => ({
      project: {
        route: {
          routeKey: 'Surface',
          biomes: [{ biomeKey: 'N', topology: { occurrences: [occurrence] } }],
        },
      },
    }),
    occurrences: { visitsOf: () => [0], firstVisit: () => 0 },
    // A lone room: no earlier room holds a Spell snapshot.
    documented: { spellSnapshotBefore: () => undefined },
  } as unknown as RunImportContext;
}

describe("following a room's stamp skeleton", () => {
  it('leaves a delayed purchase behind once a later-stamped action is passed', () => {
    const marker = shrinePendingMarker(catalog, 4)!;
    // The purchase's pending marker (100) comes before the rack's keepsake (150).
    expect([...skeletonGaps(shrineContext([purchase, rack]), 'N', 'N-r19', 2)]).toEqual([]);
    // Passing the rack first leaves the marker for an action still to come.
    expect([...skeletonGaps(shrineContext([rack]), 'N', 'N-r19', 1)]).toEqual([
      `${roomActionKey(rack)}|${marker.name}@100`,
    ]);
    // A rack the walk has not passed yet leaves nothing behind.
    expect([...skeletonGaps(shrineContext([rack]), 'N', 'N-r19', 0)]).toEqual([]);
  });
});
