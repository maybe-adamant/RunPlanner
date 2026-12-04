import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createEncounterPhaseAddress,
  createIncomingRewardAddress,
  createOccurrenceId,
  type AuthoredTraitOffer,
} from '@run-planner/engine/authored-project';

import {
  applyTraitOfferForAcquisition,
  settleEncounterTraitOffer,
} from '../../../../src/simulation/rewards/trait-settlement/coordinator';
import {
  applyTraitOfferContextTransition,
  spawnPendingTraitOffers,
  traitOfferRoomKey,
} from '../../../../src/simulation/state/pending-trait-offers';
import { replaceSimulationTraitHistory } from '../../../../src/simulation/state/transitions';
import { selectedTraitOfferProducts } from '../../../../src/simulation/rewards/biome/selected-trait-products';
import type { RewardBranchState } from '../../../../src/simulation/rewards/branch-primitives';
import {
  attachTraitHistory,
  foldTraitHistoryEvents,
  type TraitHistoryState,
} from '../../../../src/simulation/traits';
import { normalizeAuthoredChaosTraitOffer } from '../../../../src/authored-project/traits/state';
import {
  createTestArcanaFearState,
  initializeTestRewardBranchForRoute,
} from '../../../support/arcana-fear';

const biome = createBiomeAddress('Underworld', 'G');

/** An Ordinary curse acquired through its own Chaos screen. */
function ordinaryHistory(): TraitHistoryState {
  const curse = catalog.chaos.curses.byKey.ChaosCommonCurse!;
  const blessing = catalog.chaos.blessings.byKey.ChaosWeaponBlessing!;
  const offer = normalizeAuthoredChaosTraitOffer(catalog, {
    kind: 'chaos',
    giverKey: 'Chaos',
    curseOptions: [0, 1, 2].map(() => ({
      curseKey: curse.key,
      requirementCount: curse.duration.maximum,
    })) as never,
    selectedOptionKey: 'option1',
    selectedCurseValues: Object.fromEntries(curse.operands.map((o) => [o.key, o.minimum])),
    blessingKey: blessing.key,
    rarity: 'Common',
    blessingValues: Object.fromEntries(
      blessing.operands.map((o) => [o.key, o.byRarity?.Common?.minimum ?? o.minimum]),
    ),
  });
  return foldTraitHistoryEvents(catalog, [
    Object.freeze({
      kind: 'chaosPair' as const,
      owner: biome,
      acquisitionRole: 'self',
      sequence: 0,
      acquisitionPoint: 'reward',
      acquisitionIdentity: 'seed:ordinary',
      offer,
    }),
  ]);
}

function branchWith(
  well: { yarnUses?: number; hymnUses?: number },
  ordinary = false,
): RewardBranchState {
  const base = initializeTestRewardBranchForRoute(undefined, createTestArcanaFearState(), catalog);
  const traitHistory = ordinary ? ordinaryHistory() : base.state.traitHistory;
  return Object.freeze({
    ...base,
    state: Object.freeze({
      ...base.state,
      traitHistory,
      rewardHistory: attachTraitHistory(base.state.rewardHistory, traitHistory),
      stygianWell: Object.freeze({ ...base.state.stygianWell, ...well }),
    }),
  });
}

function encounterScreen(
  giverKey: string,
  branch: RewardBranchState,
  encounterSource?: { readonly suppressTemporaryBoonRarity: true },
) {
  const giver = catalog.traitGivers.byKey[giverKey]!;
  const offer = Object.freeze({
    kind: 'traits',
    giverKey,
    options: Object.freeze(
      giver.traitKeys.slice(0, 3).map((traitKey) => Object.freeze({ traitKey, rarity: 'Common' })),
    ),
    selectedOptionKey: 'option1',
  }) as AuthoredTraitOffer;
  const owner = createEncounterPhaseAddress(
    biome,
    { kind: 'occurrence', occurrenceId: createOccurrenceId(`${giverKey}-room`) },
    'Encounter',
  );
  return settleEncounterTraitOffer(
    catalog,
    branch,
    owner,
    offer,
    1,
    'encounterCompleted',
    undefined,
    'selection',
    encounterSource === undefined ? undefined : { source: encounterSource },
  ).branch;
}

// Native spends Yarn and Ordinary on encounter loot treated as god loot, except
// Hades, whose loot ignores temporary rarity and blocks Ordinary (NPCData_Hades.lua:17-21).
describe('encounter god screen spends', () => {
  for (const giverKey of ['Artemis', 'Athena', 'Dionysus']) {
    it(`${giverKey} spends one Yarn use and one Ordinary use, and never Hymn`, () => {
      expect(
        encounterScreen(giverKey, branchWith({ yarnUses: 1 })).state.stygianWell.yarnUses,
      ).toBe(0);
      expect(
        encounterScreen(giverKey, branchWith({}, true)).state.traitHistory.activeChaosCurses[0]
          ?.remaining,
      ).toBe(ordinaryHistory().activeChaosCurses[0]!.remaining - 1);
      expect(
        encounterScreen(giverKey, branchWith({ hymnUses: 1 })).state.stygianWell.hymnUses,
      ).toBe(1);
    });
  }

  it('publishes the spends an Artemis screen settled in its expectation', () => {
    const published = (branch: RewardBranchState) =>
      selectedTraitOfferProducts(encounterScreen('Artemis', branch), Object.freeze([]), catalog)
        .selectedTraitOffers[0]?.assessment.screenExpectation;
    expect(published(branchWith({ yarnUses: 1 }))).toEqual({
      hymnUses: 0,
      yarnUses: 1,
      consumesHymn: false,
      consumesYarn: true,
      consumesOrdinary: false,
    });
    // Ordinary forces Common, so the loot is not rarity boosted and keeps its Yarn.
    expect(published(branchWith({ yarnUses: 1 }, true))).toMatchObject({
      yarnUses: 1,
      consumesYarn: false,
      consumesOrdinary: true,
    });
  });

  it('spends nothing on a Hades screen', () => {
    expect(encounterScreen('Hades', branchWith({ yarnUses: 1 })).state.stygianWell.yarnUses).toBe(
      1,
    );
    expect(
      encounterScreen('Hades', branchWith({}, true)).state.traitHistory.activeChaosCurses[0]
        ?.remaining,
    ).toBe(ordinaryHistory().activeChaosCurses[0]!.remaining);
  });

  it('spends no Yarn on a Gorgon Athena screen that ignores temporary rarity', () => {
    expect(
      encounterScreen('Athena', branchWith({ yarnUses: 1 }), {
        suppressTemporaryBoonRarity: true,
      }).state.stygianWell.yarnUses,
    ).toBe(1);
  });
});

/** A held trait picked from its god's screen at the given rarity. */
function heldHistory(giverKey: string, traitKey: string, rarity: 'Common' | 'Epic') {
  return foldTraitHistoryEvents(catalog, [
    Object.freeze({
      kind: 'traitOffer' as const,
      owner: biome,
      acquisitionRole: 'seed',
      sequence: 0,
      giverKey,
      options: Object.freeze([{ traitKey, rarity }] as const),
      selectedOptionKey: 'option1' as const,
      acquisitionPoint: 'seed',
    }),
  ]);
}

function withTraits(branch: RewardBranchState, history: TraitHistoryState): RewardBranchState {
  return Object.freeze({ ...branch, state: replaceSimulationTraitHistory(branch.state, history) });
}

const doorReward = createIncomingRewardAddress(biome, createOccurrenceId('spend-room'));

// Only the exact name StackUpgrade is forced Common, so a Big or Triple Pom is
// RarityBoosted and its close spends Yarn (UpgradeChoiceLogic.lua:1127-1129).
describe('Pom screen spends', () => {
  const pomScreen = (rewardType: string, yarnUses: number) =>
    applyTraitOfferForAcquisition(
      catalog,
      withTraits(branchWith({ yarnUses }), heldHistory('Apollo', 'ApolloWeaponBoon', 'Common')),
      {
        origin: doorReward,
        offer: Object.freeze({ rewardType }),
        producerLifecycleKey: 'RoomReward',
        levelResolutionsByAcquisitionRole: Object.freeze({
          self: Object.freeze({
            kind: 'choice' as const,
            offeredTraitKeys: Object.freeze(['ApolloWeaponBoon']),
            selectedTraitKey: 'ApolloWeaponBoon',
          }),
        }),
      },
      'self',
      'roomRewardPickup',
      1,
    );

  it('spends one Yarn use on a Big or Triple Pom screen', () => {
    for (const rewardType of ['StackUpgradeBig', 'StackUpgradeTriple']) {
      const settled = pomScreen(rewardType, 2);
      expect(settled.findingEntries, rewardType).toEqual([]);
      expect(settled.branch.state.stygianWell.yarnUses, rewardType).toBe(1);
    }
  });

  it('spends no Yarn on a Pom forced Common by name', () => {
    const settled = pomScreen('StackUpgrade', 1);
    expect(settled.findingEntries).toEqual([]);
    expect(settled.branch.state.stygianWell.yarnUses).toBe(1);
  });

  it('publishes the Yarn a Pom screen opened with and whether its close spent one', () => {
    const published = (rewardType: string, yarnUses: number) =>
      selectedTraitOfferProducts(pomScreen(rewardType, yarnUses).branch, Object.freeze([]), catalog)
        .selectedLevelResolutions[0]?.assessment.screenExpectation;
    expect(published('StackUpgradeBig', 2)).toEqual({ yarnUses: 2, consumesYarn: true });
    expect(published('StackUpgradeTriple', 0)).toEqual({ yarnUses: 0, consumesYarn: false });
    expect(published('StackUpgrade', 1)).toEqual({ yarnUses: 1, consumesYarn: false });
  });
});

// UseSwapTrait sticks once any build of the loot found an exchange
// (TraitLogic.lua:1796-1800), so the close spends Hymn after a rebuild without one.
describe('Hymn spent from an earlier build', () => {
  // A door Apollo boon spawns with the encounter's reward, while Hymn is held and
  // Zeus's Epic Attack can still be exchanged. Steady Growth's interval at the same
  // encounter end promotes it to Heroic and resets the boon, so it opens without
  // an exchange.
  const apollo = Object.freeze({
    kind: 'traits',
    giverKey: 'Apollo',
    options: Object.freeze([
      Object.freeze({ traitKey: 'ApolloSpecialBoon', rarity: 'Common' }),
      Object.freeze({ traitKey: 'ApolloCastBoon', rarity: 'Common' }),
      Object.freeze({ traitKey: 'ApolloSprintBoon', rarity: 'Common' }),
    ]),
    selectedOptionKey: 'option1',
  }) as AuthoredTraitOffer;
  const epic = heldHistory('Zeus', 'ZeusWeaponBoon', 'Epic');
  const heroic = foldTraitHistoryEvents(catalog, [
    ...epic.events,
    Object.freeze({
      kind: 'rarityMutation' as const,
      owner: biome,
      acquisitionRole: 'steadyGrowth' as const,
      sequence: 1,
      acquisitionPoint: 'encounterEndEffectsApplied' as const,
      sourceTraitKey: 'BoonGrowthBoon',
      targetTraitKey: 'ZeusWeaponBoon',
      oldRarity: 'Epic' as const,
      newRarity: 'Heroic' as const,
    }),
  ]);
  const opened = (spawnHistory: TraitHistoryState) => {
    const spawnBranch = withTraits(branchWith({ hymnUses: 1 }), spawnHistory);
    const spawned = spawnPendingTraitOffers(catalog, spawnBranch.state, [
      Object.freeze({
        origin: doorReward,
        offer: Object.freeze({ rewardType: 'Boon' }),
        traitOffersByAcquisitionRole: Object.freeze({ source: apollo }),
      }),
    ]);
    const reset = applyTraitOfferContextTransition(replaceSimulationTraitHistory(spawned, heroic), {
      kind: 'invalidated',
      room: traitOfferRoomKey(doorReward)!,
      source: 'steadyGrowthInterval',
    });
    return applyTraitOfferForAcquisition(
      catalog,
      Object.freeze({ ...spawnBranch, state: reset }),
      {
        origin: doorReward,
        offer: Object.freeze({ rewardType: 'Boon' }),
        traitOffersByAcquisitionRole: Object.freeze({ source: apollo }),
      },
      'source',
      'roomRewardPickup',
      2,
    );
  };

  it('spends Hymn when the spawn build found an exchange the open rebuild did not', () => {
    const settled = opened(epic);
    expect(settled.findingEntries).toEqual([]);
    expect(
      settled.branch.traitEvaluations?.at(-1)?.assessments.map((a) => a.replacementTransition),
    ).toEqual([undefined, undefined, undefined]);
    expect(settled.branch.state.stygianWell.hymnUses).toBe(0);
    expect(settled.branch.traitEvaluations?.at(-1)?.screenSpend?.hymn).toBe(true);
  });

  it('keeps Hymn when no build of the boon found an exchange', () => {
    const settled = opened(heroic);
    expect(settled.findingEntries).toEqual([]);
    expect(settled.branch.state.stygianWell.hymnUses).toBe(1);
  });
});
