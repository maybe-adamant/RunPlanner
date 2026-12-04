import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createIncomingRewardAddress,
  createLevelResolutionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import {
  foldTraitHistoryEvents,
  recordReachedLevelResolution,
  type TraitOfferEvent,
} from '@run-planner/engine/simulation';
import type { AuthoredLevelResolution } from '../../../../src/authored-project/traits/state';
import { goldMultipliers } from '../../../../src/simulation/commerce/gold/gain-context';
import { biomeGoldPrices } from '../../../../src/simulation/commerce/gold/ledger';
import { routeGoldLedger } from '../../../../src/simulation/commerce/gold/route-ledger';
import type { HistoryEvent } from '../../../../src/simulation/history';
import type { RewardBranchState } from '../../../../src/simulation/rewards/branch-primitives';
import {
  createChronologyWalkState,
  type ChronologyWalkContext,
} from '../../../../src/simulation/rewards/biome/chronology-walk';
import { withGoldEvents } from '../../../../src/simulation/rewards/biome/gold-event-seams';
import { settleReachedLevelResolution } from '../../../../src/simulation/rewards/level-resolution-settlement';
import { replaceSimulationTraitHistory } from '../../../../src/simulation/state/transitions';
import { pomEligibleTargetKeys } from '../../../../src/simulation/traits/level-effects';
import { initializeTestRewardBranch } from '../../../support/arcana-fear';

const biome = createBiomeAddress('Underworld', 'F');
const room = createOccurrenceAddress(biome, createOccurrenceId('pom-room'));
const sourceOwner = createIncomingRewardAddress(biome, createOccurrenceId('pom-room'));
const copyOwner = createIncomingRewardAddress(biome, createOccurrenceId('pom-copy'));
// The seam reads only the catalog and the room map for a contact outside any authored room.
const context = { catalog, rooms: new Map() } as unknown as ChronologyWalkContext;

function settlePom(
  branch: RewardBranchState,
  owner: typeof sourceOwner,
  value: AuthoredLevelResolution,
  sequence: number,
): RewardBranchState {
  const settled = settleReachedLevelResolution({
    catalog,
    branch,
    reward: {
      offer: { rewardType: 'StackUpgrade' },
      producerKind: 'countedChoice',
      producerLifecycleKey: 'RoomReward',
    },
    generation: branch.state,
    source: {},
    owner,
    role: 'self',
    authoredLevelResolution: value,
    lifecyclePoint: 'roomRewardPickup',
    sequence,
    closesScreen: true,
  })!;
  expect(settled.findingEntries).toEqual([]);
  return settled.branch;
}

/** The walk's gold step for one contact that settled `next` from `received`. */
function goldStep(
  received: RewardBranchState,
  next: RewardBranchState,
  sequence: number,
  publishedBefore = createChronologyWalkState(received),
) {
  return withGoldEvents(
    context,
    { ...publishedBefore, branch: received },
    { ...publishedBefore, branch: next },
    { kind: 'acquisitionPointReached', origin: room, sequence } as unknown as HistoryEvent,
  );
}

describe('Pom Fallback Gold at the gold seam', () => {
  it('pays an empty Pom screen 90 times the money multiplier held before it, once', () => {
    // Hephaestus Attack at 9, one Pom from its cap, beside a Common Quick Buck.
    const pick = (sequence: number, giverKey: string, traitKey: string): TraitOfferEvent => ({
      kind: 'traitOffer',
      owner: { kind: 'project' },
      acquisitionRole: `seed${sequence}`,
      sequence,
      giverKey,
      options: Object.freeze([{ traitKey, rarity: 'Common' }]) as TraitOfferEvent['options'],
      selectedOptionKey: 'option1',
      acquisitionPoint: 'seed',
    });
    let held = foldTraitHistoryEvents(catalog, [
      pick(1, 'Hephaestus', 'HephaestusWeaponBoon'),
      pick(2, 'Hermes', 'MoneyMultiplierBoon'),
    ]);
    const attack = {
      kind: 'choice',
      offeredTraitKeys: ['HephaestusWeaponBoon'],
      selectedTraitKey: 'HephaestusWeaponBoon',
    } as const;
    for (const [sequence, levels] of [
      [3, 3],
      [4, 3],
      [5, 2],
    ] as const)
      held = recordReachedLevelResolution(
        catalog,
        createLevelResolutionAddress(sourceOwner, 'self'),
        attack,
        levels,
        held,
        pomEligibleTargetKeys(catalog, held),
        sequence,
        'Pom',
      ).history;
    expect(held.upgradableTraitCount).toBe(1);
    const start = Object.freeze({
      ...initializeTestRewardBranch(),
      state: replaceSimulationTraitHistory(initializeTestRewardBranch().state, held),
    });

    // The source Pom levels the last boon to its cap and pays no gold.
    const source = settlePom(start, sourceOwner, attack, 6);
    expect(source.state.traitHistory.upgradableTraitCount).toBe(0);
    expect(goldStep(start, source, 6).goldEvents).toEqual([]);

    // Its copy's screen has nothing left to level: Fallback Gold.
    const copy = settlePom(
      source,
      copyOwner,
      { kind: 'choice', offeredTraitKeys: [], selectedTraitKey: null },
      7,
    );
    const paid = goldStep(source, copy, 7);
    const multipliers = goldMultipliers(catalog, source.state)!;
    expect(multipliers.moneyMultiplier).toBe(1.2);
    expect(paid.goldEvents).toEqual([
      expect.objectContaining({
        kind: 'gain',
        sequence: 7,
        context: { gain: { kind: 'fallbackGold', gold: 90 }, multipliers },
      }),
    ]);

    // A later contact that settles no new Pom adds nothing.
    const after = goldStep(copy, copy, 8, paid);
    expect(after.goldEvents).toBe(paid.goldEvents);

    // A second empty Pom pays its own gold only, not the first one's again.
    const secondOwner = createIncomingRewardAddress(biome, createOccurrenceId('pom-second'));
    const second = settlePom(
      copy,
      secondOwner,
      { kind: 'choice', offeredTraitKeys: [], selectedTraitKey: null },
      9,
    );
    const both = goldStep(copy, second, 9, after);
    expect(both.goldEvents.slice(after.goldEvents.length)).toEqual([
      expect.objectContaining({
        kind: 'gain',
        sequence: 9,
        owner: createLevelResolutionAddress(secondOwner, 'self'),
        context: { gain: { kind: 'fallbackGold', gold: 90 }, multipliers },
      }),
    ]);

    // The ledger pays round(90 x 1.2) for each screen, once.
    const events = [
      { kind: 'roomEntered' as const, sequence: 5, room },
      ...both.goldEvents.map((event) => ({ ...event, room })),
    ];
    const ledger = routeGoldLedger(catalog, [
      { prices: biomeGoldPrices(catalog, []), purchases: [], events },
    ]);
    const entry = ledger.rooms.get(semanticAddressKey(room));
    if (entry?.kind !== 'priced') throw new Error(`room is ${entry?.kind}`);
    expect(entry.room.gains.map((gain) => [gain.kind, gain.amount?.mean])).toEqual([
      ['fallbackGold', 108],
      ['fallbackGold', 108],
    ]);
  });
});
