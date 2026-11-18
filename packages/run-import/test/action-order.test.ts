import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { roomActionKey, type RoomActionReference } from '@run-planner/engine/authored-project';
import { stampInversions } from '../src/action-order';
import type { RunImportContext } from '../src/import';
import type { RunRecordRoom, RunRecordTraitUpgrade } from '../src/run-record';
import { fixture } from './support/run-import';

const fountain: RoomActionReference = { kind: 'useFountain' } as RoomActionReference;
const rack: RoomActionReference = { kind: 'interactKeepsakeRack' } as RoomActionReference;
/** A Hermes Shrine delivery of a Pom, picked up in the room. */
const pom: RoomActionReference = {
  kind: 'interactAcquisitionEntry',
  siteKey: 'hermesShrineDelivery',
  entryKey: 'pom',
} as RoomActionReference;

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
    record: { rooms: [room] },
    assembly: () => ({ project }),
    occurrences: { visitsOf: () => [0] },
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
