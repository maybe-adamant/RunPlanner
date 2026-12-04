import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import {
  createBiomeAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBatchRewardStoreAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createLevelResolutionAddress,
  createStartingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelOfferAddress,
  createShopOfferAddress,
  createTargetAddress,
  createTraitOfferAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import {
  foldTraitHistoryEvents,
  recordReachedLevelResolution,
  levelResolutionCandidateForProjectEvaluationAssembly,
  simulateProjectAssembly,
  type TraitOfferEvent,
} from '@run-planner/engine/simulation';
import {
  factsWithHistory,
  levelResolutionEffectFor,
  type RewardKernelFacts,
} from '@run-planner/engine/reward-kernel';
import { createLevelResolutionCandidateArtifacts } from '../../src/simulation/candidates/trait-offer/capability';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import { settleReachedLevelResolution } from '../../src/simulation/rewards/level-resolution-settlement';
import { replaceSimulationTraitHistory } from '../../src/simulation/state/transitions';
import {
  levelScreenFallsBackToGold,
  pomEligibleTargetKeys,
} from '../../src/simulation/traits/level-effects';
import { selectedTraitOfferProducts } from '../../src/simulation/rewards/biome/selected-trait-products';
import type { AuthoredLevelResolution } from '../../src/authored-project/traits/state';
import { settleOwnedAcquisitionSite } from '../../src/simulation/rewards/acquisition/site-settlement';
import { mergeRewardFindingEmissions } from '../../src/simulation/rewards/findings';
import { applyProjectCommand } from '@run-planner/engine/authored-project';
import {
  replaceTestPlacedItem,
  replaceTestShopOfferActions,
} from '@run-planner/test-fixtures/shared';
import {
  loadUnderworldFMidshopPomFrontierProject,
  fMidshopPomShopId,
  goldenFBiome,
} from '@run-planner/test-fixtures/underworld';
import { loadSurfaceNOPQProject, oBiome, oOccurrenceIds } from '@run-planner/test-fixtures/surface';
import { reachedFrontier } from '../support/reward-frontier';
import { placedPickupProperties } from '../../src/authored-project/acquisition/pickup-properties';

const owner = { kind: 'project' } as const;
const levelAddress = createLevelResolutionAddress(
  createIncomingRewardAddress(
    createBiomeAddress('Underworld', 'F'),
    createOccurrenceId('pom-test'),
  ),
  'self',
);
const pomTestSiteOwner = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'F'),
  createOccurrenceId('pom-test'),
);

function settleTestRoomReward(
  branches: Parameters<typeof settleOwnedAcquisitionSite>[1],
  source: Parameters<typeof settleOwnedAcquisitionSite>[2]['source'],
  sequence: number,
  facts: Parameters<typeof settleOwnedAcquisitionSite>[3],
  findings: Map<string, import('../../src/simulation/finding-regions').FindingRegionEntry>,
) {
  const settlement = settleOwnedAcquisitionSite(
    catalog,
    branches,
    {
      siteOwner: pomTestSiteOwner,
      pointKey: 'roomRewardPickup',
      entryKey: 'self',
      source,
      historySequence: sequence,
    },
    facts,
  );
  mergeRewardFindingEmissions(findings, settlement.findingEmissions);
  return settlement.branch;
}

function equippedHistory() {
  const event: TraitOfferEvent = {
    kind: 'traitOffer',
    owner,
    acquisitionRole: 'seed',
    sequence: 1,
    giverKey: 'Apollo',
    options: Object.freeze([
      { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
      { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
      { traitKey: 'ApolloCastBoon', rarity: 'Common' },
    ]) as TraitOfferEvent['options'],
    selectedOptionKey: 'option1',
    acquisitionPoint: 'seed',
  };
  return foldTraitHistoryEvents(catalog, [event]);
}

function twoTargetHistory() {
  const first: TraitOfferEvent = {
    kind: 'traitOffer',
    owner,
    acquisitionRole: 'seed1',
    sequence: 1,
    giverKey: 'Apollo',
    options: Object.freeze([
      { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
      { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
      { traitKey: 'ApolloCastBoon', rarity: 'Common' },
    ]) as TraitOfferEvent['options'],
    selectedOptionKey: 'option1',
    acquisitionPoint: 'seed',
  };
  const second: TraitOfferEvent = {
    ...first,
    acquisitionRole: 'seed2',
    sequence: 2,
    giverKey: 'Hestia',
    options: Object.freeze([
      { traitKey: 'HestiaWeaponBoon', rarity: 'Common' },
      { traitKey: 'HestiaSpecialBoon', rarity: 'Common' },
      { traitKey: 'HestiaCastBoon', rarity: 'Common' },
    ]) as TraitOfferEvent['options'],
    selectedOptionKey: 'option2',
  };
  return foldTraitHistoryEvents(catalog, [first, second]);
}

function rewardFacts(): RewardKernelFacts {
  return {
    requirements: {
      counters: {
        biomeDepthCache: 1,
        biomeEncounterDepth: 1,
        encounterDepth: 1,
        enteredBiomes: 1,
        upgradableTraitCount: 0,
      },
      records: {
        biomeUseRecord: {},
        lootTypeHistory: {},
        roomsEntered: {},
        useRecord: {},
      },
      currentRoomShopOptionNames: new Set(),
      currentRoomRewardType: undefined,
      currentRoomStructuralTags: [],
      rewardLookups: {},
      offeredRewardTypes: new Set<string>(),
      runDepthCache: 1,
      lastEventRunDepthCaches: {},
      recentEncounterEnvelopeSlots: [],
      offeredExitCount: 1,
      currentBatchRoomGameNames: [],
      clockwork: undefined,
      flags: { allSpellInvested: false, pendingSpellDrop: false },
    },
  };
}

describe('Pom level resolutions', () => {
  it("keeps Nectar's random +1 on the exact RoomReward binding only", () => {
    expect(
      levelResolutionEffectFor(
        catalog.rewards,
        { rewardType: 'GiftDrop' },
        { kind: 'producerLifecycle', key: 'RoomReward' },
        'self',
        'Underworld',
      ),
    ).toEqual({
      kind: 'randomTargetIfAvailable',
      levelCount: 1,
      excludedRouteKeys: ['FreshFile'],
    });
    // A fresh profile lacks WorldUpgradeGiftDropRunProgress, so its Nectar has no level.
    expect(
      levelResolutionEffectFor(
        catalog.rewards,
        { rewardType: 'GiftDrop' },
        { kind: 'producerLifecycle', key: 'RoomReward' },
        'self',
        'FreshFile',
      ),
    ).toBeUndefined();
    expect(
      levelResolutionEffectFor(
        catalog.rewards,
        { rewardType: 'GiftDrop' },
        { kind: 'shopProfile', key: 'I_WorldShop' },
        'self',
        'Underworld',
      ),
    ).toBeUndefined();
    expect(
      levelResolutionEffectFor(
        catalog.rewards,
        { rewardType: 'StoreRewardRandomStack' },
        { kind: 'shopProfile', key: 'WorldShop' },
        'self',
        'Underworld',
      ),
    ).toEqual({ kind: 'randomTarget', levelCount: 1 });

    const noTargetFindings = new Map();
    const empty = settleTestRoomReward(
      initializeTestRewardBranch(),
      {
        origin: levelAddress.owner,
        offer: { rewardType: 'GiftDrop' },
        producerLifecycleKey: 'RoomReward',
        properties: placedPickupProperties({ kind: 'drop' }),
        presentsMaterializedScreen: false,
        levelResolutionsByAcquisitionRole: { self: { kind: 'random', targetTraitKey: null } },
      },
      1,
      (state) => factsWithHistory(rewardFacts(), state.rewardHistory, new Set()),
      noTargetFindings,
    );
    expect(empty?.state.rewardHistory.consumableRecord.GiftDrop).toBe(1);
    expect(empty?.state.traitHistory?.events).toEqual([]);
    expect([...noTargetFindings.values()]).toEqual([]);

    const withTarget = settleTestRoomReward(
      Object.freeze({
        ...initializeTestRewardBranch(),
        state: Object.freeze({
          ...initializeTestRewardBranch().state,
          traitHistory: equippedHistory(),
        }),
      }),
      {
        origin: levelAddress.owner,
        offer: { rewardType: 'GiftDrop' },
        producerLifecycleKey: 'RoomReward',
        properties: placedPickupProperties({ kind: 'drop' }),
        presentsMaterializedScreen: false,
        levelResolutionsByAcquisitionRole: {
          self: { kind: 'random', targetTraitKey: 'ApolloWeaponBoon' },
        },
      },
      1,
      (state) => factsWithHistory(rewardFacts(), state.rewardHistory, new Set()),
      new Map(),
    );
    expect(withTarget?.state.rewardHistory.consumableRecord.GiftDrop).toBe(1);
    expect(withTarget?.state.traitHistory?.equippedTraits.ApolloWeaponBoon?.level).toBe(2);
  });

  it('requires exact visible cardinality, membership, and eligible equipped targets', () => {
    const before = equippedHistory();
    const invalid = recordReachedLevelResolution(
      catalog,
      levelAddress,
      {
        kind: 'choice',
        offeredTraitKeys: ['ApolloWeaponBoon'],
        selectedTraitKey: null,
      },
      1,
      before,
      pomEligibleTargetKeys(catalog, before),
      2,
      'Pom',
    );
    expect(invalid.event).toBeUndefined();
    const valid = recordReachedLevelResolution(
      catalog,
      levelAddress,
      {
        kind: 'choice',
        offeredTraitKeys: ['ApolloWeaponBoon'],
        selectedTraitKey: 'ApolloWeaponBoon',
      },
      3,
      before,
      pomEligibleTargetKeys(catalog, before),
      2,
      'Pom',
    );
    expect(valid.history.equippedTraits.ApolloWeaponBoon?.level).toBe(4);

    const unavailableOffer = recordReachedLevelResolution(
      catalog,
      levelAddress,
      {
        kind: 'choice',
        offeredTraitKeys: ['ApolloWeaponBoon', 'HermesWeaponBoon'],
        selectedTraitKey: 'ApolloWeaponBoon',
      },
      1,
      before,
      pomEligibleTargetKeys(catalog, before),
      2,
      'Pom',
    );
    expect(unavailableOffer.event).toBeUndefined();

    const wrongKind = recordReachedLevelResolution(
      catalog,
      levelAddress,
      { kind: 'random', targetTraitKey: 'ApolloWeaponBoon' },
      1,
      before,
      pomEligibleTargetKeys(catalog, before),
      2,
      'Pom',
      'choice',
    );
    expect(wrongKind.event).toBeUndefined();
  });

  it('records a random Pom as one exact target without a fabricated choice surface', () => {
    const before = equippedHistory();
    const valid = recordReachedLevelResolution(
      catalog,
      levelAddress,
      {
        kind: 'random',
        targetTraitKey: 'ApolloWeaponBoon',
      },
      1,
      before,
      pomEligibleTargetKeys(catalog, before),
      2,
      'RandomPom',
    );
    expect(valid.event?.targetTraitKey).toBe('ApolloWeaponBoon');
    expect(valid.history.equippedTraits.ApolloWeaponBoon?.level).toBe(2);
  });

  it('retains a target that became stale upstream without recording a level mutation', () => {
    const authored = Object.freeze({
      kind: 'choice' as const,
      offeredTraitKeys: Object.freeze(['ApolloWeaponBoon']),
      selectedTraitKey: 'ApolloWeaponBoon',
    });
    const validBefore = equippedHistory();
    expect(
      recordReachedLevelResolution(
        catalog,
        levelAddress,
        authored,
        1,
        validBefore,
        pomEligibleTargetKeys(catalog, validBefore),
        2,
        'Pom',
      ).event,
    ).toEqual(expect.objectContaining({ targetTraitKey: 'ApolloWeaponBoon' }));

    const staleBefore = foldTraitHistoryEvents(catalog, [
      ...validBefore.events,
      {
        kind: 'traitOffer' as const,
        owner,
        acquisitionRole: 'replacement',
        sequence: 2,
        giverKey: 'Zeus',
        options: Object.freeze([
          { traitKey: 'ZeusWeaponBoon', rarity: 'Rare' as const },
          { traitKey: 'ZeusSpecialBoon', rarity: 'Common' as const },
          { traitKey: 'ZeusCastBoon', rarity: 'Common' as const },
        ]),
        selectedOptionKey: 'option1' as const,
        acquisitionPoint: 'replacement',
        replacementTransition: {
          slot: 'Melee',
          replacedTraitKey: 'ApolloWeaponBoon',
          oldRarity: 'Common' as const,
          newTraitKey: 'ZeusWeaponBoon',
          requiredRarity: 'Rare' as const,
        },
      },
    ]);
    const stale = recordReachedLevelResolution(
      catalog,
      levelAddress,
      authored,
      1,
      staleBefore,
      pomEligibleTargetKeys(catalog, staleBefore),
      3,
      'Pom',
    );
    expect(stale.event).toBeUndefined();
    expect(stale.history).toBe(staleBefore);
    expect(authored.selectedTraitKey).toBe('ApolloWeaponBoon');
  });

  it('applies declaration-owned +2 and +3 visible Pom effects exactly', () => {
    const before = equippedHistory();
    const value = {
      kind: 'choice' as const,
      offeredTraitKeys: ['ApolloWeaponBoon'],
      selectedTraitKey: 'ApolloWeaponBoon',
    };
    const big = recordReachedLevelResolution(
      catalog,
      levelAddress,
      value,
      2,
      before,
      pomEligibleTargetKeys(catalog, before),
      2,
      'PomBig',
      'choice',
    );
    expect(big.history.equippedTraits.ApolloWeaponBoon?.level).toBe(3);
    const triple = recordReachedLevelResolution(
      catalog,
      levelAddress,
      value,
      3,
      big.history,
      pomEligibleTargetKeys(catalog, big.history),
      3,
      'PomTriple',
      'choice',
    );
    expect(triple.history.equippedTraits.ApolloWeaponBoon?.level).toBe(6);
  });

  it('gives a Pom copy Fallback Gold once its source Pom levelled the last boon past its cap', () => {
    // Hephaestus Attack is the run's one levellable boon, at 9, the last level
    // its Common Pom cap allows.
    const pick = (sequence: number, giverKey: string, traitKey: string): TraitOfferEvent => ({
      kind: 'traitOffer',
      owner,
      acquisitionRole: `seed${sequence}`,
      sequence,
      giverKey,
      options: Object.freeze([{ traitKey, rarity: 'Common' }]) as TraitOfferEvent['options'],
      selectedOptionKey: 'option1',
      acquisitionPoint: 'seed',
    });
    let held = foldTraitHistoryEvents(catalog, [pick(1, 'Hephaestus', 'HephaestusWeaponBoon')]);
    const attack = { kind: 'choice', offeredTraitKeys: ['HephaestusWeaponBoon'] } as const;
    for (const [sequence, levels] of [
      [3, 3],
      [4, 3],
      [5, 2],
    ] as const)
      held = recordReachedLevelResolution(
        catalog,
        levelAddress,
        { ...attack, selectedTraitKey: 'HephaestusWeaponBoon' },
        levels,
        held,
        pomEligibleTargetKeys(catalog, held),
        sequence,
        'Pom',
      ).history;
    expect(held.equippedTraits.HephaestusWeaponBoon?.level).toBe(9);
    expect(held.upgradableTraitCount).toBe(1);

    const branch = Object.freeze({
      ...initializeTestRewardBranch(),
      state: replaceSimulationTraitHistory(initializeTestRewardBranch().state, held),
    });
    const settle = (
      from: typeof branch,
      origin: Parameters<typeof createLevelResolutionAddress>[0],
      value: AuthoredLevelResolution,
      sequence: number,
    ) =>
      settleReachedLevelResolution({
        catalog,
        branch: from,
        reward: {
          offer: { rewardType: 'StackUpgrade' },
          producerKind: 'countedChoice',
          producerLifecycleKey: 'RoomReward',
        },
        generation: from.state,
        source: {},
        owner: origin,
        role: 'self',
        authoredLevelResolution: value,
        lifecyclePoint: 'roomRewardPickup',
        sequence,
        closesScreen: true,
      })!;
    const source = settle(
      branch,
      levelAddress.owner,
      { ...attack, selectedTraitKey: 'HephaestusWeaponBoon' },
      6,
    );
    expect(source.findingEntries).toEqual([]);
    expect(source.branch.state.traitHistory.equippedTraits.HephaestusWeaponBoon?.level).toBe(10);
    expect(source.branch.state.traitHistory.upgradableTraitCount).toBe(0);

    // A copy's screen (Gold Gold Gold's) is rebuilt as its source's closes: nothing is left to level.
    const copyOwner = createIncomingRewardAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('pom-test-copy'),
    );
    const copy = settle(
      source.branch,
      copyOwner,
      { kind: 'choice', offeredTraitKeys: [], selectedTraitKey: null },
      7,
    );
    expect(copy.findingEntries).toEqual([]);
    expect(copy.branch.state.traitHistory).toBe(source.branch.state.traitHistory);
    const evaluation = copy.branch.levelResolutionEvaluations!.at(-1)!;
    expect(evaluation.findings).toEqual([]);
    expect(levelScreenFallsBackToGold(evaluation)).toBe(true);
    expect(levelScreenFallsBackToGold(source.branch.levelResolutionEvaluations!.at(-1)!)).toBe(
      false,
    );
    // The selected products publish which screen fell back to gold.
    expect(
      selectedTraitOfferProducts(copy.branch).selectedLevelResolutions.map((resolution) => [
        semanticAddressKey(resolution.address),
        resolution.assessment.fallsBackToGold,
      ]),
    ).toEqual([
      [semanticAddressKey(levelAddress), false],
      [semanticAddressKey(createLevelResolutionAddress(copyOwner, 'self')), true],
    ]);
    // A Gold screen is still the one the game shows: naming a boon there is refused.
    expect(
      settle(
        source.branch,
        copyOwner,
        {
          kind: 'choice',
          offeredTraitKeys: ['HephaestusWeaponBoon'],
          selectedTraitKey: 'HephaestusWeaponBoon',
        },
        7,
      ).findingEntries.map((entry) => entry.finding.code),
    ).toEqual(['pomWrongOfferCount', 'pomTargetUnavailable']);
  });

  it('publishes one Pom surface and evaluates choices against it', () => {
    const capability = createLevelResolutionCandidateArtifacts(
      new Map([
        [
          semanticAddressKey(levelAddress),
          {
            address: levelAddress,
            before: twoTargetHistory(),
            eligibleTargetKeys: pomEligibleTargetKeys(catalog, twoTargetHistory()),
            levelCount: 1,
            effectKind: 'choice' as const,
          },
        ],
      ]),
    ).at(levelAddress);
    expect(capability?.surface).toEqual({
      effectKind: 'choice',
      levelCount: 1,
      requiredOfferCount: 2,
      eligibleTargetTraitKeys: ['ApolloWeaponBoon', 'HestiaSpecialBoon'],
      startingResolution: {
        kind: 'choice',
        offeredTraitKeys: ['ApolloWeaponBoon', 'HestiaSpecialBoon'],
        selectedTraitKey: 'ApolloWeaponBoon',
      },
    });
    expect(capability!.evaluate(capability!.surface.startingResolution!)).toMatchObject({
      supported: true,
    });
    const value = {
      kind: 'choice' as const,
      offeredTraitKeys: ['ApolloWeaponBoon'],
      selectedTraitKey: 'ApolloWeaponBoon',
    };
    expect(capability?.evaluate(value)).toEqual({
      supported: false,
      findings: ['wrongOfferCount'],
      availableTargetTraitKeys: ['HestiaSpecialBoon'],
      rerolledScreenFindings: [],
    });
    expect(
      capability?.evaluate({
        kind: 'choice',
        offeredTraitKeys: ['ApolloWeaponBoon', 'ApolloWeaponBoon'],
        selectedTraitKey: 'ApolloWeaponBoon',
      }),
    ).toEqual({
      supported: false,
      findings: ['duplicateTargets'],
      availableTargetTraitKeys: ['HestiaSpecialBoon'],
      rerolledScreenFindings: [],
    });
    // Every rerolled screen is required, and with three or fewer boons nothing is left to draw.
    expect(capability?.evaluate({ ...value, rerolledScreens: [null] })).toMatchObject({
      supported: false,
      rerolledScreenFindings: [
        { code: 'screenRerollUnavailable', reason: 'nothingLeft' },
        { code: 'rerolledScreenMissing', screen: 0 },
      ],
    });
  });

  it('gives a random Pom its whole eligible domain and no starting choice', () => {
    const capability = createLevelResolutionCandidateArtifacts(
      new Map([
        [
          semanticAddressKey(levelAddress),
          {
            address: levelAddress,
            before: twoTargetHistory(),
            eligibleTargetKeys: pomEligibleTargetKeys(catalog, twoTargetHistory()),
            levelCount: 1,
            effectKind: 'random' as const,
          },
        ],
      ]),
    ).at(levelAddress);
    expect(capability?.surface.startingResolution).toBeUndefined();
    expect(
      capability?.evaluate({ kind: 'random', targetTraitKey: 'ApolloWeaponBoon' })
        .availableTargetTraitKeys,
    ).toEqual(['ApolloWeaponBoon', 'HestiaSpecialBoon']);
  });

  it('retains the first blocking reached Pom assessment and exact capability', () => {
    const wheelOwner = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat02,
      'wheel1',
      'offer1',
    );
    const address = createLevelResolutionAddress(wheelOwner, 'self');
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: wheelOwner,
      value: { rewardType: 'StackUpgrade' },
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const o = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'O');
    if (o === undefined || !('rewards' in o)) throw new Error('missing evaluated O reward product');
    expect(o.rewards.selectedLevelResolutions).toContainEqual(
      expect.objectContaining({ address, assessment: expect.any(Object) }),
    );
    expect(levelResolutionCandidateForProjectEvaluationAssembly(assembly, address)).toBeDefined();
  });

  it('publishes a purchased Midshop Pom at the unresolved outgoing frontier', () => {
    const project = replaceTestShopOfferActions(
      loadUnderworldFMidshopPomFrontierProject(),
      catalog,
      createOccurrenceAddress(goldenFBiome, fMidshopPomShopId),
      ['Minor'],
    );
    const address = createLevelResolutionAddress(
      createShopOfferAddress(goldenFBiome, fMidshopPomShopId, 'Minor'),
      'self',
    );
    const assembly = simulateProjectAssembly(catalog, project);
    const f = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'F');
    if (f === undefined || !('rewards' in f) || !('materializedPrefix' in f)) {
      throw new Error('missing progressive F rewards');
    }

    expect(f.materializedPrefix.frontier).toMatchObject({
      kind: 'exitDecision',
      parent: { origin: createOccurrenceAddress(goldenFBiome, fMidshopPomShopId) },
    });
    expect(f.rewards.findings).toContainEqual(
      expect.objectContaining({ code: 'missingPomTarget', origin: address }),
    );
    expect(f.rewards.selectedLevelResolutions).toContainEqual(
      expect.objectContaining({ address, reached: true }),
    );
    const capability = levelResolutionCandidateForProjectEvaluationAssembly(assembly, address);
    expect(capability).toBeDefined();
    expect(
      reachedFrontier(f.rewards)
        .flatMap((branch) => branch.events)
        .some((event) => event.kind === 'concreteAcquisition'),
    ).toBe(true);

    const targetTraitKey = capability?.surface.eligibleTargetTraitKeys[0];
    if (targetTraitKey === undefined) throw new Error('frontier Pom has no eligible target');
    const repaired = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLevelResolution',
      levelResolution: address,
      value: { kind: 'random', targetTraitKey },
    });
    const repairedAssembly = simulateProjectAssembly(catalog, repaired);
    const repairedF = repairedAssembly.evaluation.route.biomes.find(
      (biome) => biome.biomeKey === 'F',
    );
    if (repairedF === undefined || !('rewards' in repairedF)) {
      throw new Error('missing repaired progressive F rewards');
    }
    expect(
      repairedF.rewards.findings.some(
        (finding) => semanticAddressKey(finding.origin) === semanticAddressKey(address),
      ),
    ).toBe(false);
    expect(repairedF.rewards.selectedLevelResolutions).toContainEqual(
      expect.objectContaining({ address, value: { kind: 'random', targetTraitKey } }),
    );
    expect(
      levelResolutionCandidateForProjectEvaluationAssembly(repairedAssembly, address),
    ).toBeDefined();
  });

  it('keeps the selected Midshop room-exit settlement product identical before and after its outgoing continuation', () => {
    const shop = createOccurrenceAddress(goldenFBiome, fMidshopPomShopId);
    const site = createAcquisitionSiteAddress(shop, 'roomExit');
    const level = createLevelResolutionAddress(
      createShopOfferAddress(goldenFBiome, fMidshopPomShopId, 'Minor'),
      'self',
    );
    const frontier = replaceTestShopOfferActions(
      loadUnderworldFMidshopPomFrontierProject(),
      catalog,
      shop,
      ['Minor'],
    );
    const decision = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: fMidshopPomShopId,
    });
    let continued = applyProjectCommand(frontier, catalog, { kind: 'CreateBatch', decision });
    continued = applyProjectCommand(continued, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenFBiome, decision.source),
      storeKey: 'RunProgress',
    });
    continued = applyProjectCommand(continued, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(goldenFBiome, decision.source, 'exit1'),
      occurrenceId: createOccurrenceId('midshop-pom-continuation'),
      gameName: 'F_MiniBoss01',
    });
    continued = applyProjectCommand(continued, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(goldenFBiome, decision.source, 'exit2'),
      occurrenceId: createOccurrenceId('midshop-pom-alternate'),
      gameName: 'F_MiniBoss02',
    });
    continued = applyProjectCommand(continued, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenFBiome, decision.source),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    // The doors open validly before the purchase, so both projects reach the same Pom.
    for (const [occurrenceId, source] of [
      ['midshop-pom-continuation', 'ZeusUpgrade'],
      ['midshop-pom-alternate', 'ApolloUpgrade'],
    ] as const)
      continued = applyProjectCommand(continued, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(goldenFBiome, createOccurrenceId(occurrenceId)),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source } },
      });

    const frontierAssembly = simulateProjectAssembly(catalog, frontier);
    const continuedAssembly = simulateProjectAssembly(catalog, continued);
    const rewardProduct = (assembly: ReturnType<typeof simulateProjectAssembly>) => {
      const evaluated = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'F');
      if (evaluated === undefined || !('rewards' in evaluated)) {
        throw new Error('Midshop fixture did not publish F rewards');
      }
      return evaluated.rewards;
    };
    const entry = createAcquisitionEntryAddress(site, 'Minor');
    const settled = (assembly: ReturnType<typeof simulateProjectAssembly>) =>
      reachedFrontier(rewardProduct(assembly)).flatMap((branch) =>
        branch.events.filter(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            semanticAddressKey(event.settlement?.site ?? event.origin) === semanticAddressKey(site),
        ),
      );
    const siteFindings = (assembly: ReturnType<typeof simulateProjectAssembly>) =>
      rewardProduct(assembly).findings.filter((finding) =>
        [semanticAddressKey(site), semanticAddressKey(entry), semanticAddressKey(level)].includes(
          semanticAddressKey(finding.origin),
        ),
      );

    // The continued doors open first, so only history numbering differs.
    const unnumbered = (value: unknown): unknown =>
      JSON.parse(
        JSON.stringify(value, (key, entry: unknown) =>
          /^(history|reward)?[sS]equence$/.test(key) ? 0 : entry,
        ),
      );
    expect(unnumbered(settled(frontierAssembly))).toEqual(unnumbered(settled(continuedAssembly)));
    expect(siteFindings(frontierAssembly)).toEqual(siteFindings(continuedAssembly));
    expect(
      rewardProduct(frontierAssembly).selectedLevelResolutions.filter(
        (item) => semanticAddressKey(item.address) === semanticAddressKey(level),
      ),
    ).toEqual(
      rewardProduct(continuedAssembly).selectedLevelResolutions.filter(
        (item) => semanticAddressKey(item.address) === semanticAddressKey(level),
      ),
    );
    const capabilityState = (assembly: ReturnType<typeof simulateProjectAssembly>) =>
      levelResolutionCandidateForProjectEvaluationAssembly(assembly, level)?.surface;
    expect(capabilityState(frontierAssembly)).toEqual(capabilityState(continuedAssembly));
    expect(
      reachedFrontier(rewardProduct(frontierAssembly)).map(
        (branch) => branch.state.rewardHistory.lootTypeHistory,
      ),
    ).toEqual(
      reachedFrontier(rewardProduct(continuedAssembly)).map(
        (branch) => branch.state.rewardHistory.lootTypeHistory,
      ),
    );
    expect(
      unnumbered(
        reachedFrontier(rewardProduct(frontierAssembly)).map((branch) => branch.state.traitHistory),
      ),
    ).toEqual(
      unnumbered(
        reachedFrontier(rewardProduct(continuedAssembly)).map(
          (branch) => branch.state.traitHistory,
        ),
      ),
    );
  });

  it('retains exact Pom assessments and capabilities for downstream findings after an upstream edit', () => {
    const shop = createOccurrenceAddress(goldenFBiome, fMidshopPomShopId);
    const address = createLevelResolutionAddress(
      createShopOfferAddress(goldenFBiome, fMidshopPomShopId, 'Minor'),
      'self',
    );
    let project = replaceTestShopOfferActions(
      loadUnderworldFMidshopPomFrontierProject(),
      catalog,
      shop,
      ['Minor'],
    );
    const prepared = simulateProjectAssembly(catalog, project);
    const targetTraitKey = levelResolutionCandidateForProjectEvaluationAssembly(prepared, address)
      ?.surface.eligibleTargetTraitKeys[0];
    if (targetTraitKey === undefined) throw new Error('Midshop Pom has no initial target');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLevelResolution',
      levelResolution: address,
      value: { kind: 'random', targetTraitKey },
    });
    const openingReward = createIncomingRewardAddress(
      goldenFBiome,
      createOccurrenceId('midshop-pom-start'),
    );
    // The new opening Boon is a new item, which the owner picks up again.
    project = replaceTestPlacedItem(
      project,
      {
        kind: 'ReplaceStartingReward',
        reward: createStartingRewardAddress('Underworld'),
        value: {
          rewardType: 'Boon',
          payload: { kind: 'BoonSource', source: 'HestiaUpgrade' },
        },
      },
      createOccurrenceAddress(goldenFBiome, createOccurrenceId('midshop-pom-start')),
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(openingReward, 'source'),
      value: {
        kind: 'traits',
        giverKey: 'Hestia',
        options: [
          { traitKey: 'HestiaWeaponBoon', rarity: 'Common' },
          { traitKey: 'HestiaSpecialBoon', rarity: 'Common' },
          { traitKey: 'HestiaCastBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const f = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'F');
    if (f === undefined || !('rewards' in f)) throw new Error('missing evaluated F reward product');
    const findings = f.rewards.findings.filter(
      (finding) => finding.origin.kind === 'levelResolution',
    );
    expect(findings).not.toHaveLength(0);
    for (const finding of findings) {
      if (finding.origin.kind !== 'levelResolution') continue;
      expect(
        f.rewards.selectedLevelResolutions.some(
          (assessment) =>
            semanticAddressKey(assessment.address) === semanticAddressKey(finding.origin),
        ),
      ).toBe(true);
      expect(
        levelResolutionCandidateForProjectEvaluationAssembly(assembly, finding.origin),
      ).toBeDefined();
    }
  });
});
