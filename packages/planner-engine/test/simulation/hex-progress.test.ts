import { catalog } from '@run-planner/hades2-catalog';
import {
  NO_PREVIOUS_RUNS,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createDefaultAuthoredHexTree,
  type AuthoredTraitOfferTraits,
} from '@run-planner/engine/authored-project';
import { evaluateBiome, simulateProject } from '@run-planner/engine/simulation';
import type { RewardHistoryState, RewardKernelFacts } from '@run-planner/engine/reward-kernel';
import type { HexLayoutKey } from '@run-planner/engine/catalog-schema';
import { describe, expect, it } from 'vitest';
import { ordinaryRoutePosition } from '../support/route-position';

import {
  createTestArcanaFearState,
  initializeTestRewardBranchForRoute,
} from '../support/arcana-fear';
import {
  aspectSkyFallClosureCheckpoint,
  shallowestPathActivation,
  everyHexNode,
  normalOption3LungClosureCheckpoint,
  pathPointView,
  settleShallowestPathScreen,
} from './support/hex-progress-checkpoints';
import { createDefaultRouteLoadout } from '../../src/authored-project/loadout';
import { EMPTY_RESOURCE_PLACEMENTS } from '../../src/authored-project/defaults';
import { createArcanaFearState } from '../../src/simulation/arcana-fear';
import {
  bankPathPoints,
  hexEffectiveCapacity,
  installHexTree,
  maybeAddGodSent,
  pathScreenContext,
} from '../../src/simulation/hex-progress';
import { validateHexActivation } from '../../src/simulation/hex-activation';
import { settleOwnedAcquisitionSite } from '../../src/simulation/rewards/acquisition/site-settlement';
import {
  attachTraitHistory,
  foldTraitHistoryEvents,
  type TraitHistoryEvent,
} from '../../src/simulation/traits';
import { applyMoonBeamEquip } from '../../src/simulation/keepsakes/branch-transitions';
import { publicRewardBranch } from '../../src/simulation/rewards/branch-lifecycle';
import { createGoldenFGHProject } from '@run-planner/test-fixtures/underworld';
import { placedPickupProperties } from '../../src/authored-project/acquisition/pickup-properties';

describe('finite Hex progress', () => {
  it('keeps the normal selected-option-3 Lung checkpoint within its finite capacity', () => {
    const checkpoint = normalOption3LungClosureCheckpoint();
    expect(pathPointView(checkpoint.afterOption3Bank.state.hexProgress)).toMatchObject({
      spellTraitKey: 'SpellTimeSlowTrait',
      tree: { layoutKey: 'Lung' },
      bankedPathPoints: 2,
      investedPathPoints: 0,
    });
    expect(pathPointView(checkpoint.closed.state.hexProgress)).toMatchObject({
      spellTraitKey: 'SpellTimeSlowTrait',
      bankedPathPoints: 0,
      investedPathPoints: 16,
      talentDropsClosed: true,
    });
    expect(checkpoint.closed.state.hexProgress.investedNodeKeys.length).toBeLessThanOrEqual(16);
  });

  it('keeps the Aspect Sky Fall checkpoint concrete, closed, and capacity-clamped', () => {
    const checkpoint = aspectSkyFallClosureCheckpoint();
    expect(pathPointView(checkpoint.afterSpellDrop.state.hexProgress)).toMatchObject({
      spellTraitKey: 'SpellMoonBeamTrait',
      tree: { layoutKey: 'Lung' },
      bankedPathPoints: 0,
      investedPathPoints: 3,
    });
    expect(pathPointView(checkpoint.closed.state.hexProgress)).toMatchObject({
      spellTraitKey: 'SpellMoonBeamTrait',
      bankedPathPoints: 0,
      investedPathPoints: 16,
      talentDropsClosed: true,
    });
    expect(checkpoint.closed.state.hexProgress.investedNodeKeys.length).toBeLessThanOrEqual(16);
  });

  const withTree = (
    branch: ReturnType<typeof initializeTestRewardBranchForRoute>,
    layoutKey: HexLayoutKey = 'Lung',
  ) =>
    installHexTree(
      catalog,
      branch,
      'SpellPolymorphTrait',
      createDefaultAuthoredHexTree(catalog, 'SpellPolymorphTrait', layoutKey),
    );
  const facts = (state: { readonly rewardHistory: RewardHistoryState }): RewardKernelFacts =>
    factsForHistory(state.rewardHistory);
  const factsForHistory = (history: RewardHistoryState): RewardKernelFacts => ({
    requirements: {
      counters: {
        biomeDepthCache: 4,
        biomeEncounterDepth: 1,
        encounterDepth: 1,
        enteredBiomes: 1,
        upgradableTraitCount: 0,
      },
      records: {
        biomeUseRecord: history.biomeUseRecord,
        lootTypeHistory: history.lootTypeHistory,
        roomsEntered: {},
        useRecord: history.useRecord,
      },
      currentRoomShopOptionNames: new Set(),
      currentRoomRewardType: undefined,
      currentRoomStructuralTags: [],
      rewardLookups: {},
      offeredRewardTypes: new Set<string>(),
      runDepthCache: 1,
      lastEventRunDepthCaches: {},
      recentEncounterEnvelopeSlots: [],
      offeredExitCount: 2,
      currentBatchRoomGameNames: [],
      clockwork: undefined,
      flags: { allSpellInvested: false, pendingSpellDrop: false },
    },
  });

  it('preserves full semantic Path grants and transfers banked points at a writable screen', () => {
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'ManaOverTimeRefundKeepsake',
    );
    const banked = bankPathPoints(withTree(initial), 2);
    const settled = settleShallowestPathScreen(banked, 3);
    expect(pathPointView(settled.state.hexProgress)).toMatchObject({
      bankedPathPoints: 0,
      investedPathPoints: 5,
    });
    expect(publicRewardBranch(settled).state.hexProgress).toEqual({
      ...settled.state.hexProgress,
    });
  });

  it('rejects a Path screen without a settled Hex tree', () => {
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'ManaOverTimeRefundKeepsake',
    );
    expect(() => settleShallowestPathScreen(initial, 3)).toThrow(/installed Hex tree/);
  });

  it.each([
    ['Lung', 16],
    ['Pyramid', 18],
    ['Maze', 22],
    ['Nacelle', 18],
  ] as const)('clamps %s Path settlement at its finite base capacity', (layoutKey, capacity) => {
    const initial = withTree(
      initializeTestRewardBranchForRoute(
        undefined,
        createTestArcanaFearState(),
        catalog,
        'ManaOverTimeRefundKeepsake',
      ),
      layoutKey,
    );
    let branch = initial;
    for (let index = 0; index < 8; index += 1) branch = settleShallowestPathScreen(branch, 3);
    expect(branch.state.hexProgress.investedNodeKeys.length).toBe(capacity);
    expect(branch.state.hexProgress.talentDropsClosed).toBe(true);
  });

  it('retains raw bonus bank when a closed tree receives a normal Path screen', () => {
    const initial = withTree(
      initializeTestRewardBranchForRoute(
        undefined,
        createTestArcanaFearState(),
        catalog,
        'ManaOverTimeRefundKeepsake',
      ),
    );
    const full = Object.freeze({
      ...initial,
      state: Object.freeze({
        ...initial.state,
        hexProgress: Object.freeze({
          ...initial.state.hexProgress,
          investedNodeKeys: everyHexNode('SpellPolymorphTrait', 'Lung'),
          talentDropsClosed: true,
        }),
      }),
    });
    expect(pathPointView(settleShallowestPathScreen(full, 3).state.hexProgress)).toMatchObject({
      investedPathPoints: 16,
      bankedPathPoints: 2,
      talentDropsClosed: true,
    });
  });

  it('carries an incoming closed-tree seed into the next biome reward-generation frontier', () => {
    const project = createGoldenFGHProject();
    const routePlan = project.route;
    const gPlan = routePlan?.biomes.find((biome) => biome.biomeKey === 'G');
    const f = simulateProject(catalog, project).route?.biomes.find(
      (biome) => biome.biomeKey === 'F',
    );
    if (
      routePlan === undefined ||
      gPlan === undefined ||
      f?.authoring !== 'complete' ||
      f.validity !== 'valid'
    ) {
      throw new Error('expected a complete valid F predecessor for the incoming-seed witness');
    }
    const seededBranch = Object.freeze({
      ...f.rewards.frontier!,
      state: Object.freeze({
        ...f.rewards.frontier!.state,
        hexProgress: Object.freeze({
          ...f.rewards.frontier!.state.hexProgress,
          talentDropsClosed: true,
        }),
      }),
    });
    const evaluated = evaluateBiome(catalog, 'Underworld', gPlan, {
      routePosition: ordinaryRoutePosition(catalog, 'Underworld', 'G'),
      loadout: routePlan.loadout,
      resourcePlacements: EMPTY_RESOURCE_PLACEMENTS,
      previousRuns: NO_PREVIOUS_RUNS,
      seed: {
        history: f.history,
        rewardFrontier: seededBranch,
      },
    });
    if (evaluated.authoring !== 'complete' || evaluated.validity !== 'valid') {
      throw new Error('closed-tree G seed did not reach complete reward generation');
    }
    expect(evaluated.rewards.targetHistory).not.toHaveLength(0);
    expect(
      evaluated.rewards.targetHistory.every(
        (checkpoint) => checkpoint.state.hexProgress.talentDropsClosed === true,
      ),
    ).toBe(true);
  });

  it('adds the linked keepsake God Sent pair once, persists it after removal, and never reopens closure', () => {
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'ForceZeusBoonKeepsake',
    );
    const installed = withTree(initial);
    expect(installed.state.hexProgress.godSentAdded).toBe(true);
    const closed = Object.freeze({
      ...installed,
      state: Object.freeze({
        ...installed.state,
        hexProgress: Object.freeze({
          ...installed.state.hexProgress,
          investedNodeKeys: everyHexNode('SpellPolymorphTrait', 'Lung', true),
          talentDropsClosed: true,
        }),
        keepsakes: Object.freeze({
          ...installed.state.keepsakes,
          olympianSources: Object.freeze([]),
        }),
      }),
    });
    const reevaluated = maybeAddGodSent(catalog, closed);
    expect(pathPointView(reevaluated.state.hexProgress)).toMatchObject({
      godSentAdded: true,
      talentDropsClosed: true,
    });
    expect(hexEffectiveCapacity(catalog, reevaluated.state.hexProgress)).toBe(18);
  });

  it('does not add God Sent before a linked source exists, then adds two capacity after closure without reopening', () => {
    const ordinary = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'ManaOverTimeRefundKeepsake',
    );
    const installed = withTree(ordinary);
    expect(installed.state.hexProgress.godSentAdded).toBe(false);
    const closed = Object.freeze({
      ...installed,
      state: Object.freeze({
        ...installed.state,
        hexProgress: Object.freeze({
          ...installed.state.hexProgress,
          investedNodeKeys: everyHexNode('SpellPolymorphTrait', 'Lung'),
          talentDropsClosed: true,
        }),
      }),
    });
    const forceZeus = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'ForceZeusBoonKeepsake',
    );
    const late = maybeAddGodSent(
      catalog,
      Object.freeze({
        ...closed,
        state: Object.freeze({
          ...closed.state,
          keepsakes: Object.freeze({
            ...closed.state.keepsakes,
            olympianSources: forceZeus.state.keepsakes.olympianSources,
          }),
        }),
      }),
    );
    expect(pathPointView(late.state.hexProgress)).toMatchObject({
      godSentAdded: true,
      talentDropsClosed: true,
    });
    expect(hexEffectiveCapacity(catalog, late.state.hexProgress)).toBe(18);
  });

  it('adds God Sent only for the currently held linked provider, then retains its insertion after removal', () => {
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'ManaOverTimeRefundKeepsake',
    );
    const acquired: TraitHistoryEvent = Object.freeze({
      kind: 'traitOffer',
      owner: { kind: 'project' as const },
      acquisitionRole: 'test',
      sequence: 1,
      giverKey: 'Zeus',
      options: Object.freeze([
        { traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
      ]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1',
      acquisitionPoint: 'test',
    });
    const removed: TraitHistoryEvent = Object.freeze({
      kind: 'traitRemoval',
      owner: { kind: 'project' as const },
      acquisitionRole: 'testRemoval',
      sequence: 2,
      acquisitionPoint: 'test',
      match: 'currentTraitKey',
      traitKey: 'ZeusWeaponBoon',
    });
    const heldHistory = foldTraitHistoryEvents(catalog, [acquired]);
    const removedHistory = foldTraitHistoryEvents(catalog, [acquired, removed]);
    const withHistory = (traitHistory: typeof heldHistory) =>
      Object.freeze({
        ...initial,
        state: Object.freeze({
          ...initial.state,
          rewardHistory: attachTraitHistory(initial.state.rewardHistory, traitHistory),
          traitHistory: traitHistory,
        }),
      });

    expect(withTree(withHistory(removedHistory)).state.hexProgress.godSentAdded).toBe(false);

    const inserted = withTree(withHistory(heldHistory));
    expect(inserted.state.hexProgress.godSentAdded).toBe(true);

    const afterRemoval = maybeAddGodSent(catalog, withHistory(removedHistory));
    expect(
      maybeAddGodSent(
        catalog,
        Object.freeze({
          ...inserted,
          state: Object.freeze({
            ...inserted.state,
            rewardHistory: attachTraitHistory(inserted.state.rewardHistory, removedHistory),
            traitHistory: removedHistory,
          }),
        }),
      ).state.hexProgress.godSentAdded,
    ).toBe(true);
    expect(afterRemoval.state.hexProgress.godSentAdded).toBeUndefined();
  });

  it('applies Moon Beam points and exact priority at each ordinary source frontier', () => {
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'SpellTalentKeepsake',
    );
    expect(initial.state.hexProgress).toEqual({ bankedPathPoints: 5, investedNodeKeys: [] });
    expect(initial.state.rewardPriorities).toEqual(['SpellDrop']);

    const afterSpell = Object.freeze({
      ...initial,
      state: Object.freeze({
        ...initial.state,
        rewardHistory: Object.freeze({
          ...initial.state.rewardHistory,
          useRecord: Object.freeze({ SpellDrop: 1 }),
        }),
      }),
    });
    const ordinary = applyMoonBeamEquip(catalog, afterSpell, 'SpellTalentKeepsake', 'Heroic');
    expect(ordinary.state.hexProgress.bankedPathPoints).toBe(12);
    expect(ordinary.state.rewardPriorities).toEqual(['SpellDrop', 'TalentDrop']);

    const postboss = applyMoonBeamEquip(catalog, afterSpell, 'SpellTalentKeepsake', 'Epic', true);
    expect(postboss.state.rewardPriorities).toEqual(['SpellDrop', 'TalentBigDrop']);
  });

  it.each([
    ['MinorTalentDrop', 1],
    ['TalentDrop', 3],
    ['TalentBigDrop', 5],
  ] as const)('settles %s only at the shared acquisition frontier', (rewardType, grant) => {
    const initial = bankPathPoints(
      withTree(
        initializeTestRewardBranchForRoute(
          undefined,
          createTestArcanaFearState(),
          catalog,
          'ManaOverTimeRefundKeepsake',
        ),
      ),
      2,
    );
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('hex-path'),
    );
    const site = createAcquisitionSiteAddress(occurrence, 'roomRewardPickup');
    const settlement = settleOwnedAcquisitionSite(
      catalog,
      initial,
      {
        siteOwner: occurrence,
        pointKey: 'roomRewardPickup',
        entryKey: 'self',
        historySequence: 1,
        source: {
          origin: createAcquisitionEntryAddress(site, 'self'),
          offer: { rewardType },
          producerLifecycleKey: 'RoomReward',
          properties: placedPickupProperties({ kind: 'drop' }),
          presentsMaterializedScreen: false,
          hexActivationsByAcquisitionRole: shallowestPathActivation(initial, grant),
        },
      },
      facts,
    );
    expect(pathPointView(settlement.branch!.state.hexProgress)).toMatchObject({
      bankedPathPoints: 0,
      investedPathPoints: grant + 2,
    });
  });

  it('reports a reached Path screen without a selection, or with one that does not fit', () => {
    const initial = withTree(
      initializeTestRewardBranchForRoute(
        undefined,
        createTestArcanaFearState(),
        catalog,
        'ManaOverTimeRefundKeepsake',
      ),
    );
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('hex-path-findings'),
    );
    const site = createAcquisitionSiteAddress(occurrence, 'roomRewardPickup');
    const settle = (selectedNodeKeys?: readonly string[]) =>
      settleOwnedAcquisitionSite(
        catalog,
        initial,
        {
          siteOwner: occurrence,
          pointKey: 'roomRewardPickup',
          entryKey: 'self',
          historySequence: 1,
          source: {
            origin: createAcquisitionEntryAddress(site, 'self'),
            offer: { rewardType: 'TalentDrop' },
            producerLifecycleKey: 'RoomReward',
            properties: placedPickupProperties({ kind: 'drop' }),
            presentsMaterializedScreen: false,
            ...(selectedNodeKeys === undefined
              ? {}
              : { hexActivationsByAcquisitionRole: { self: { selectedNodeKeys } } }),
          },
        },
        facts,
      );
    const missing = settle();
    expect(missing.branch).toBeUndefined();
    expect(missing.findingEmissions.map(({ finding }) => [finding.code, finding.evidence])).toEqual(
      [['hexActivationMissing', { count: 3 }]],
    );
    const invalid = settle(['1:2', '3:1', '9:9']);
    expect(invalid.branch).toBeUndefined();
    expect(invalid.findingEmissions.map(({ finding }) => finding.code)).toEqual([
      'hexActivationUnavailable',
    ]);
    expect(invalid.findingEmissions[0]?.finding.evidence.nodeKeys).toEqual(['9:9', '3:1']);
    expect(settle(['1:2', '1:4', '2:2']).branch).toBeDefined();
  });

  it('requires only the eligible nodes a nearly full tree has left, an inactive God Sent pair excluded', () => {
    const initial = withTree(
      initializeTestRewardBranchForRoute(
        undefined,
        createTestArcanaFearState(),
        catalog,
        'ManaOverTimeRefundKeepsake',
      ),
    );
    const nodes = everyHexNode('SpellPolymorphTrait', 'Lung');
    const progress = { ...initial.state.hexProgress, investedNodeKeys: nodes.slice(0, -1) };
    const screen = pathScreenContext(catalog, progress, 3);
    expect(screen.count).toBe(1);
    // The last eligible node completes the tree; the leftover points need no node.
    expect(validateHexActivation(screen, [nodes.at(-1)!])).toEqual([]);
    expect(validateHexActivation(screen, [])).toEqual([
      { kind: 'selectionCount', expected: 1, actual: 0 },
    ]);
    // An active God Sent pair is eligible too.
    expect(pathScreenContext(catalog, { ...progress, godSentAdded: true }, 3).count).toBe(3);
  });

  it('settles a Path screen on a full tree without a selection, since it has no choice', () => {
    const initial = withTree(
      initializeTestRewardBranchForRoute(
        undefined,
        createTestArcanaFearState(),
        catalog,
        'ManaOverTimeRefundKeepsake',
      ),
    );
    const full = Object.freeze({
      ...initial,
      state: Object.freeze({
        ...initial.state,
        hexProgress: Object.freeze({
          ...initial.state.hexProgress,
          investedNodeKeys: everyHexNode('SpellPolymorphTrait', 'Lung'),
          talentDropsClosed: true,
        }),
      }),
    });
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('hex-path-full'),
    );
    const site = createAcquisitionSiteAddress(occurrence, 'roomRewardPickup');
    const settlement = settleOwnedAcquisitionSite(
      catalog,
      full,
      {
        siteOwner: occurrence,
        pointKey: 'roomRewardPickup',
        entryKey: 'self',
        historySequence: 1,
        source: {
          origin: createAcquisitionEntryAddress(site, 'self'),
          offer: { rewardType: 'TalentDrop' },
          producerLifecycleKey: 'RoomReward',
          properties: placedPickupProperties({ kind: 'drop' }),
          presentsMaterializedScreen: false,
        },
      },
      facts,
    );
    expect(settlement.findingEmissions).toEqual([]);
    expect(settlement.branch).toBeDefined();
    expect(pathPointView(settlement.branch!.state.hexProgress)).toMatchObject({
      investedPathPoints: 16,
      bankedPathPoints: 2,
    });
  });

  it('banks the ordinary ordered SpellDrop bonus only after its selected spell installs', () => {
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createTestArcanaFearState(),
      catalog,
      'ManaOverTimeRefundKeepsake',
    );
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('hex-spell'),
    );
    const site = createAcquisitionSiteAddress(occurrence, 'roomRewardPickup');
    const settleSpell = (
      selectedOptionKey: 'option1' | 'option2' | 'option3',
      options: readonly [
        { readonly traitKey: string },
        { readonly traitKey: string },
        { readonly traitKey: string },
      ] = Object.freeze([
        { traitKey: 'SpellPolymorphTrait' },
        { traitKey: 'SpellMeteorTrait' },
        { traitKey: 'SpellTransformTrait' },
      ] as const),
    ) =>
      settleOwnedAcquisitionSite(
        catalog,
        initial,
        {
          siteOwner: occurrence,
          pointKey: 'roomRewardPickup',
          entryKey: selectedOptionKey,
          historySequence: 1,
          source: {
            origin: createAcquisitionEntryAddress(site, selectedOptionKey),
            offer: { rewardType: 'SpellDrop' },
            producerLifecycleKey: 'RoomReward',
            properties: placedPickupProperties({ kind: 'drop' }),
            presentsMaterializedScreen: false,
            traitOffersByAcquisitionRole: {
              self: {
                kind: 'traits',
                giverKey: 'SpellDrop',
                options,
                selectedOptionKey,
              },
            },
          },
        },
        facts,
      ).branch!;
    expect(settleSpell('option1').state.hexProgress.bankedPathPoints).toBe(0);
    expect(settleSpell('option2').state.hexProgress.bankedPathPoints).toBe(1);
    expect(settleSpell('option3').state.hexProgress.bankedPathPoints).toBe(2);
    // The bonus is owned by the selected row, not by a spell identity.
    expect(
      settleSpell(
        'option1',
        Object.freeze([
          { traitKey: 'SpellTransformTrait' },
          { traitKey: 'SpellPolymorphTrait' },
          { traitKey: 'SpellMeteorTrait' },
        ] as const),
      ).state.hexProgress.bankedPathPoints,
    ).toBe(0);
    expect(
      settleSpell(
        'option3',
        Object.freeze([
          { traitKey: 'SpellTransformTrait' },
          { traitKey: 'SpellPolymorphTrait' },
          { traitKey: 'SpellMeteorTrait' },
        ] as const),
      ).state.hexProgress.bankedPathPoints,
    ).toBe(2);

    const missingChild = settleOwnedAcquisitionSite(
      catalog,
      initial,
      {
        siteOwner: occurrence,
        pointKey: 'roomRewardPickup',
        entryKey: 'missing',
        historySequence: 1,
        source: {
          origin: createAcquisitionEntryAddress(site, 'missing'),
          offer: { rewardType: 'SpellDrop' },
          producerLifecycleKey: 'RoomReward',
          properties: placedPickupProperties({ kind: 'drop' }),
          presentsMaterializedScreen: false,
          traitOffersByAcquisitionRole: { self: null },
        },
      },
      facts,
    );
    expect(missingChild.branch).toBeUndefined();
  });

  it('routes Aspect of Selene SpellDrop through the three-point Path settlement without a spell child', () => {
    const loadout = {
      ...createDefaultRouteLoadout(catalog),
      weaponKey: 'WeaponSuit',
      aspectKey: 'SuitHexAspect',
      aspectHexTree: createDefaultAuthoredHexTree(catalog, 'SpellMoonBeamTrait'),
    };
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createArcanaFearState(catalog, loadout),
      catalog,
      'ManaOverTimeRefundKeepsake',
      undefined,
      'Underworld',
      loadout,
    );
    expect(pathPointView(initial.state.hexProgress)).toMatchObject({
      bankedPathPoints: 0,
      investedPathPoints: 0,
    });
    expect(initial.state.traitHistory?.equippedSlots.Spell?.traitKey).toBe('SpellMoonBeamTrait');
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'Q'),
      createOccurrenceId('hex-aspect-spell'),
    );
    const site = createAcquisitionSiteAddress(occurrence, 'roomRewardPickup');
    const settled = settleOwnedAcquisitionSite(
      catalog,
      initial,
      {
        siteOwner: occurrence,
        pointKey: 'roomRewardPickup',
        entryKey: 'self',
        historySequence: 1,
        source: {
          origin: createAcquisitionEntryAddress(site, 'self'),
          offer: { rewardType: 'SpellDrop' },
          producerLifecycleKey: 'RoomReward',
          properties: placedPickupProperties({ kind: 'drop' }),
          presentsMaterializedScreen: true,
          traitContext: {},
          hexActivationsByAcquisitionRole: shallowestPathActivation(initial, 3),
        },
      },
      facts,
    ).branch!;
    expect(settled.state.rewardHistory.useRecord.SpellDrop).toBe(1);
    expect(pathPointView(settled.state.hexProgress)).toMatchObject({
      bankedPathPoints: 0,
      investedPathPoints: 3,
    });
    expect(settled.state.traitHistory?.events.some((event) => event.kind === 'traitOffer')).toBe(
      false,
    );

    const laterBig = settleOwnedAcquisitionSite(
      catalog,
      settled,
      {
        siteOwner: occurrence,
        pointKey: 'laterBig',
        entryKey: 'self',
        historySequence: 2,
        source: {
          origin: createAcquisitionEntryAddress(site, 'self'),
          offer: { rewardType: 'TalentBigDrop' },
          producerLifecycleKey: 'RoomReward',
          properties: placedPickupProperties({ kind: 'drop' }),
          presentsMaterializedScreen: false,
          hexActivationsByAcquisitionRole: shallowestPathActivation(settled, 5),
        },
      },
      facts,
    ).branch!;
    expect(pathPointView(laterBig.state.hexProgress)).toMatchObject({
      bankedPathPoints: 0,
      investedPathPoints: 8,
    });
  });
});
