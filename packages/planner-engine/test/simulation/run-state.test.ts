import { createRewardBagState } from '../../src/reward-kernel';
import { catalog } from '@run-planner/hades2-catalog';
import { simulateProject, type RunStateSnapshot } from '@run-planner/engine/simulation';
import {
  NO_PREVIOUS_RUNS,
  applyProjectCommand,
  createBiomeAddress,
  createExitDecisionAddress,
  createIncomingRewardAddress,
  createJudgmentArcanaAddress,
  createOccurrenceAddress,
  createHubRoomAddress,
  createHubRunStateCheckpointAddress,
  createOccurrenceId,
  createRoomRunStateCheckpointAddress,
  createRouteAddress,
  createStartingRewardAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { describe, expect, it } from 'vitest';
import { ordinaryRoutePosition } from '../support/route-position';

import {
  authorLegalTraitOffers,
  replaceTestRoomActionOrder,
} from '@run-planner/test-fixtures/shared';
import { authorSurfaceWorldShop } from '@run-planner/test-fixtures/surface';
import { loadUnderworldIxionChaosCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  createCompleteFGProject,
  createGoldenFGHProject,
  createGoldenFGHIProject,
  goldenFStartId,
  goldenFOccurrenceId,
  goldenGBiome,
  goldenHBiome,
  goldenHStartId,
  goldenIBiome,
  goldenIStartId,
} from '@run-planner/test-fixtures/underworld';
import {
  loadSurfaceNOProject,
  loadSurfaceNCompleteHubFrontierProject,
  loadSurfaceNOPQProject,
  loadSurfaceNProject,
  nBiome,
  nOccurrenceIds,
  oBiome,
  oOccurrenceIds,
  qBiome,
} from '@run-planner/test-fixtures/surface';
import {
  createRewardHistoryState,
  factsWithHistory,
  type RewardKernelFacts,
} from '../../src/reward-kernel';
import { deriveRouteLoadout } from '../../src/authored-project/loadout';
import { EMPTY_RESOURCE_PLACEMENTS } from '../../src/authored-project/defaults';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import { evaluateProgressiveBiome } from '../../src/simulation/progressive/biome';
import {
  createRunState,
  createRunStateDerivationCache,
} from '../../src/simulation/rewards/run-state';
import { deriveRoomExitConformanceDeltas } from '../../src/simulation/rewards/run-state-conformance';
import type { SimulationState } from '../../src/simulation/state/model';
import { reachSimulationHistory } from '../../src/simulation/state/transitions';
import {
  attachTraitHistory,
  foldTraitHistoryEvents,
  type TraitOfferEvent,
} from '../../src/simulation/traits';
import { matureGodHistoryRecords } from '../support/god-history';
import { reachedFrontier } from '../support/reward-frontier';

/** Every direct adapter below projects the first Underworld biome. */
const runStatePosition = ordinaryRoutePosition(catalog, 'Underworld', 'F');
const fLayout = catalog.biomeLayouts.byKey.F!;

/** The exact reached snapshots a checkpoint projection receives, in branch order. */
function reachedTestState(
  branch: { readonly state: SimulationState },
  historyView: SimulationState['reached']['historyView'],
): SimulationState {
  return reachSimulationHistory(branch.state, runStatePosition, historyView);
}

function decisionSnapshots(snapshots: readonly RunStateSnapshot[]): readonly RunStateSnapshot[] {
  return snapshots.filter(
    (snapshot) =>
      snapshot.owner.kind !== 'roomRunStateCheckpoint' &&
      snapshot.owner.kind !== 'hubRunStateCheckpoint',
  );
}

function requirementFacts(ordinaryLootCount: number): RewardKernelFacts {
  return {
    requirements: {
      routeKey: 'Underworld',
      counters: {
        biomeDepthCache: 0,
        biomeEncounterDepth: 0,
        encounterDepth: 0,
        enteredBiomes: 0,
        upgradableTraitCount: 0,
      },
      records: {
        biomeUseRecord: {},
        lootTypeHistory: ordinaryLootCount === 0 ? {} : { ApolloUpgrade: ordinaryLootCount },
        roomsEntered: {},
        ...matureGodHistoryRecords(),
        resourceGains: {},
        useRecord: {},
      },
      currentRoomShopOptionNames: new Set(),
      currentRoomRewardType: undefined,
      currentRoomStructuralTags: [],
      rewardLookups: {},
      offeredRewardTypes: new Set<string>(),
      runDepthCache: 0,
      lastEventRunDepthCaches: {},
      recentEncounterEnvelopeSlots: [],
      offeredExitCount: 0,
      currentBatchRoomGameNames: [],
      clockwork: undefined,
      flags: { allSpellInvested: false, pendingSpellDrop: false },
    },
  };
}

describe('decision run-state snapshots', () => {
  it.each([
    {
      label: 'a zero-bonus Spell selection installs the selected Hex identity',
      before: {
        talentKeys: [],
        closed: false,
        bankedPathPoints: 0,
        investedPathPoints: 0,
      },
      after: {
        spellTraitKey: 'SpellPolymorphTrait',
        layoutKey: 'Lung',
        talentKeys: ['PolymorphBossDamageTalent', 'PolymorphSandwichTalent'],
        closed: false,
        bankedPathPoints: 0,
        investedPathPoints: 0,
      },
    },
    {
      label: 'native investment changes only the invested count',
      before: {
        spellTraitKey: 'SpellPolymorphTrait',
        layoutKey: 'Lung',
        talentKeys: ['PolymorphBossDamageTalent', 'PolymorphSandwichTalent'],
        closed: false,
        bankedPathPoints: 0,
        investedPathPoints: 3,
      },
      after: {
        spellTraitKey: 'SpellPolymorphTrait',
        layoutKey: 'Lung',
        talentKeys: ['PolymorphBossDamageTalent', 'PolymorphSandwichTalent'],
        closed: false,
        bankedPathPoints: 0,
        investedPathPoints: 4,
      },
    },
    {
      label: 'late God Sent insertion changes the modeled talent identities',
      before: {
        spellTraitKey: 'SpellPolymorphTrait',
        layoutKey: 'Lung',
        talentKeys: ['PolymorphBossDamageTalent', 'PolymorphSandwichTalent'],
        closed: true,
        bankedPathPoints: 0,
        investedPathPoints: 16,
      },
      after: {
        spellTraitKey: 'SpellPolymorphTrait',
        layoutKey: 'Lung',
        talentKeys: [
          'PolymorphBossDamageTalent',
          'PolymorphSandwichTalent',
          'PolymorphZeusTalent',
          'OlympianSpellCountTalent',
        ],
        closed: true,
        bankedPathPoints: 0,
        investedPathPoints: 16,
      },
    },
  ])('derives Path conformance when $label', ({ before, after }) => {
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId(`run-state-path-conformance-${after.investedPathPoints}`),
    );
    const snapshot = (checkpoint: 'roomEntered' | 'beforeRoomExit', hexObserver: typeof before) =>
      ({
        owner: createRoomRunStateCheckpointAddress(occurrence, { kind: checkpoint }),
        checkpoint,
        traits: {
          equippedTraits: {},
          echoShopDuplicateStatus: undefined,
          steadyGrowth: {},
          chaos: { active: [], matured: [] },
          bannedTraitKeys: [],
        },
        arcanaFear: {
          arcana: { active: [] },
          fear: { configuredRanks: {}, effectiveRanks: {}, disabledVowKeys: [] },
        },
        effects: {},
        hexProgress: { investedNodeKeys: [] },
        keepsakes: {
          currentKey: null,
          history: [],
          removedKeys: [],
          olympianSources: [],
          jeweledPom: undefined,
          experimentalHammers: [],
          callingCard: undefined,
          timePiece: undefined,
          figLeaf: undefined,
          gorgon: undefined,
          phial: undefined,
          figurine: undefined,
          stone: undefined,
          transcendentEmbryo: undefined,
        },
        rewardPriorities: [],
        forfeitStatus: 'inactive',
        pendingHermesShrineDeliveries: {},
        stygianWell: {},
        hexObserver,
      }) as unknown as RunStateSnapshot;
    const entered = snapshot('roomEntered', before);
    const exited = snapshot('beforeRoomExit', after);
    const deltas = deriveRoomExitConformanceDeltas(
      catalog,
      [occurrence],
      new Map([
        [semanticAddressKey(entered.owner), entered],
        [semanticAddressKey(exited.owner), exited],
      ]),
    );
    expect(deltas.get(occurrence.occurrenceId)?.facts).toEqual([
      { kind: 'elementCounts' },
      { kind: 'pathOfStars' },
    ]);
  });

  it('keeps Echo and Shrine bookkeeping diagnostic while deriving active exit facts', () => {
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('run-state-retained-effects'),
    );
    const base = initializeTestRewardBranch();
    const delivery = Object.freeze({
      entryKey: 'delivery-source',
      source: occurrence,
      generationKey: 'initial:first' as const,
      rewardType: 'Boon',
      rushed: false,
      remainingUses: 3,
    });
    const beforeBranch = Object.freeze({
      ...base,
      state: Object.freeze({
        ...base.state,
        pendingHermesShrineDeliveries: Object.freeze({ 'delivery-source': delivery }),
      }),
    });
    const afterBranch = Object.freeze({
      ...beforeBranch,
      state: Object.freeze({
        ...beforeBranch.state,
        pendingHermesShrineDeliveries: Object.freeze({}),
        keepsakes: Object.freeze({
          ...beforeBranch.state.keepsakes,
          timePiece: Object.freeze({ remainingCharges: 1 }),
        }),
        stygianWell: Object.freeze({ ...beforeBranch.state.stygianWell, sparkUses: 1 }),
      }),
    });
    const historyView = {
      sequence: 1,
      ledgers: {
        roomCreations: [],
        phantomExitCreations: [],
        roomAppearances: [],
        encounterRecords: [],
        encounterStarts: [],
        encounterCompletions: [],
        enteredRewardStores: [],
        requiredObjectSpawns: [],
        requiredObjectCompletions: [],
        roomRestores: [],
        counters: {
          biomeDepthCache: 1,
          biomeEncounterDepth: 0,
          routeEncounterDepth: 0,
          roomHistoryOrdinal: 1,
        },
      },
    };
    const snapshot = (
      checkpoint: 'roomEntered' | 'beforeRoomExit',
      branch: typeof beforeBranch | typeof afterBranch,
    ) =>
      createRunState({
        catalog,
        layout: fLayout,
        sourceDeclaration: catalog.rooms.byKey['F_Combat01']!,
        owner: createRoomRunStateCheckpointAddress(occurrence, { kind: checkpoint }),
        state: reachedTestState(branch, historyView),
        rewardFacts: () => requirementFacts(0),
      })!;
    const enteredBase = snapshot('roomEntered', beforeBranch);
    const exitedBase = snapshot('beforeRoomExit', afterBranch);
    const entered: RunStateSnapshot = Object.freeze({
      ...enteredBase,
      traits: Object.freeze({
        ...enteredBase.traits,
        echoShopDuplicateStatus: 'pending' as const,
      }),
    });
    const exited: RunStateSnapshot = Object.freeze({
      ...exitedBase,
      traits: Object.freeze({
        ...exitedBase.traits,
        echoShopDuplicateStatus: 'consumed' as const,
      }),
    });
    expect(entered.pendingHermesShrineDeliveries).toEqual({ 'delivery-source': delivery });
    expect(exited.pendingHermesShrineDeliveries).toEqual({});
    expect(entered.traits.echoShopDuplicateStatus).toBe('pending');
    expect(exited.traits.echoShopDuplicateStatus).toBe('consumed');
    expect(exited.stygianWell.sparkUses).toBe(1);
    const deltas = deriveRoomExitConformanceDeltas(
      catalog,
      [occurrence],
      new Map([
        [semanticAddressKey(entered.owner), entered],
        [semanticAddressKey(exited.owner), exited],
      ]),
    );
    expect(deltas.get(occurrence.occurrenceId)?.facts).toEqual([
      { kind: 'elementCounts' },
      { kind: 'keepsakeEffects' },
      { kind: 'stygianWell' },
    ]);
  });

  describe('exact frame facts', () => {
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('run-state-exact-frames'),
    );
    const historyView = {
      sequence: 1,
      ledgers: {
        roomCreations: [],
        phantomExitCreations: [],
        roomAppearances: [],
        encounterRecords: [],
        encounterStarts: [],
        encounterCompletions: [],
        enteredRewardStores: [],
        requiredObjectSpawns: [],
        requiredObjectCompletions: [],
        roomRestores: [],
        counters: {
          biomeDepthCache: 1,
          biomeEncounterDepth: 0,
          routeEncounterDepth: 0,
          roomHistoryOrdinal: 1,
        },
      },
    };
    type State = ReturnType<typeof initializeTestRewardBranch>['state'];
    const base = initializeTestRewardBranch();
    const snapshot = (
      checkpoint: 'roomEntered' | 'beforeRoomExit',
      state: State,
    ): RunStateSnapshot =>
      createRunState({
        catalog,
        layout: fLayout,
        sourceDeclaration: catalog.rooms.byKey['F_Combat01']!,
        owner: createRoomRunStateCheckpointAddress(occurrence, { kind: checkpoint }),
        state: reachedTestState(Object.freeze({ ...base, state }), historyView),
        rewardFacts: () => requirementFacts(0),
      })!;
    const facts = (after: State, before: State = base.state) => {
      const entered = snapshot('roomEntered', before);
      const exited = snapshot('beforeRoomExit', after);
      return deriveRoomExitConformanceDeltas(
        catalog,
        [occurrence],
        new Map([
          [semanticAddressKey(entered.owner), entered],
          [semanticAddressKey(exited.owner), exited],
        ]),
      )
        .get(occurrence.occurrenceId)
        ?.facts.map((fact) => fact.kind);
    };
    const premiumService = catalog.traits.values.find(
      (trait) => trait.raisesAspectToPerfect === true,
    )!.key;
    const tree = (talent: string) =>
      Object.freeze({ layoutKey: 'Lung' as const, nodes: Object.freeze({ '1:1': talent }) });

    it.each<{ readonly kind: string; readonly after: (state: State) => State }>([
      {
        kind: 'keepsakes',
        after: (state) => ({
          ...state,
          keepsakes: {
            ...state.keepsakes,
            currentKey: state.keepsakes.currentKey === null ? 'ManaOverTimeRefundKeepsake' : null,
          },
        }),
      },
      {
        kind: 'equipment',
        after: (state) => ({
          ...state,
          traitHistory: {
            ...state.traitHistory,
            previouslyPickedTraitKeys: [premiumService],
          },
        }),
      },
      {
        kind: 'arcana',
        after: (state) => ({
          ...state,
          arcanaFear: {
            ...state.arcanaFear,
            arcana: {
              ...state.arcanaFear.arcana,
              active: [
                ...state.arcanaFear.arcana.active,
                { key: 'StartingGold', origin: 'temporary', rarity: 'Rare' },
              ],
            },
          },
        }),
      },
      {
        kind: 'vows',
        after: (state) => ({
          ...state,
          traitHistory: { ...state.traitHistory, bannedTraitKeys: ['ZeusWeaponBoon'] },
        }),
      },
    ])('publishes $kind when only its exact state changes', ({ kind, after }) => {
      expect(facts(after(base.state))).toEqual(['elementCounts', kind]);
    });

    it('publishes hexNodes when a node of the same layout differs', () => {
      const held = (talent: string): State => ({
        ...base.state,
        hexProgress: { ...base.state.hexProgress, tree: tree(talent) },
      });
      expect(facts(held('PolymorphZeusTalent'), held('PolymorphSandwichTalent'))).toEqual([
        'elementCounts',
        'hexNodes',
      ]);
    });

    it('publishes every reward store, untouched ones at initial counts', () => {
      const store = catalog.rewards.stores.values[0]!;
      const initial = createRewardBagState(store, 'Underworld').remainingEntryCounts;
      const drawn = (count: number): State => ({
        ...base.state,
        bags: {
          ...base.state.bags,
          [store.key]: {
            ...(base.state.bags[store.key] ?? {}),
            remainingEntryCounts: store.entries.map((_, index) => (index === 0 ? count : 1)),
          },
        } as State['bags'],
      });
      const counts = (snapshot: RunStateSnapshot) =>
        snapshot.rewardStores.find((row) => row.storeKey === store.key)?.remainingEntryCounts;
      expect(counts(snapshot('roomEntered', base.state))).toEqual(initial);
      expect(counts(snapshot('roomEntered', drawn(0)))?.[0]).toBe(0);
      expect(snapshot('roomEntered', drawn(0)).rewardStores.length).toBe(
        catalog.rewards.stores.values.length,
      );
    });

    it('publishes chaosValues beside chaos when a held curse rolled differently', () => {
      const cursed = (healthPenalty: number): State => ({
        ...base.state,
        traitHistory: {
          ...base.state.traitHistory,
          activeChaosCurses: [
            {
              acquisitionIdentity: 'chaos',
              owner: occurrence,
              curseKey: 'ChaosHealthCurse',
              duration: 3,
              remaining: 3,
              clock: 'encounters',
              curseValues: { healthPenalty },
              blessingKey: 'ChaosHealthBlessing',
              rarity: 'Rare',
              blessingValues: { health: 30 },
            },
          ],
        },
      });
      expect(facts(cursed(-20), cursed(-15))).toEqual(['elementCounts', 'chaos', 'chaosValues']);
    });
  });

  it('keeps facts-derived caches local to one exact checkpoint context', () => {
    const history = createRewardHistoryState(catalog.rewards, 'mature');
    const branch = Object.freeze({
      ...initializeTestRewardBranch(),
      state: Object.freeze({ ...initializeTestRewardBranch().state, rewardHistory: history }),
    });
    const sharedCache = createRunStateDerivationCache();
    const historyView = (sequence: number) => ({
      sequence,
      ledgers: {
        roomCreations: [],
        phantomExitCreations: [],
        roomAppearances: [],
        encounterRecords: [],
        encounterStarts: [],
        encounterCompletions: [],
        enteredRewardStores: [],
        requiredObjectSpawns: [],
        requiredObjectCompletions: [],
        roomRestores: [],
        counters: {
          biomeDepthCache: sequence,
          biomeEncounterDepth: 0,
          routeEncounterDepth: 0,
          roomHistoryOrdinal: sequence,
        },
      },
    });
    const ownerA = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(
        createBiomeAddress('Underworld', 'F'),
        createOccurrenceId('run-state-cache-source-a'),
      ),
      { kind: 'roomEntered' },
    );
    const ownerB = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(
        createBiomeAddress('Underworld', 'F'),
        createOccurrenceId('run-state-cache-source-b'),
      ),
      { kind: 'roomEntered' },
    );
    const snapshot = (
      owner: typeof ownerA,
      view: ReturnType<typeof historyView>,
      facts: RewardKernelFacts,
      cached: boolean,
    ) =>
      createRunState({
        catalog,
        layout: fLayout,
        sourceDeclaration: catalog.rooms.byKey['F_Combat01']!,
        owner,
        state: reachedTestState(branch, view),
        rewardFacts: () => facts,
        ...(cached
          ? {
              derivationCache: sharedCache,
              factsContextToken: Object.freeze({ owner, view }),
            }
          : {}),
      });
    const viewA = historyView(1);
    const viewB = historyView(2);
    const factsA = requirementFacts(0);
    const factsB = requirementFacts(1);
    const uncachedA = snapshot(ownerA, viewA, factsA, false);
    const uncachedB = snapshot(ownerB, viewB, factsB, false);
    const cachedA = snapshot(ownerA, viewA, factsA, true);
    const cachedB = snapshot(ownerB, viewB, factsB, true);

    expect(cachedA).toEqual(uncachedA);
    expect(cachedB).toEqual(uncachedB);
    expect(cachedA?.godPool.acquiredSourceKeys).toEqual([]);
    expect(cachedB?.godPool.acquiredSourceKeys).toContain('ApolloUpgrade');
    expect(cachedA?.bags).not.toEqual(cachedB?.bags);
  });

  it('keeps Hex and delivery facts distinct at a shared cached history frontier', () => {
    const base = initializeTestRewardBranch();
    const sharedCache = createRunStateDerivationCache();
    const owner = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(
        createBiomeAddress('Underworld', 'F'),
        createOccurrenceId('run-state-hex-cache'),
      ),
      { kind: 'roomEntered' },
    );
    const historyView = {
      sequence: 1,
      ledgers: {
        roomCreations: [],
        phantomExitCreations: [],
        roomAppearances: [],
        encounterRecords: [],
        encounterStarts: [],
        encounterCompletions: [],
        enteredRewardStores: [],
        requiredObjectSpawns: [],
        requiredObjectCompletions: [],
        roomRestores: [],
        counters: {
          biomeDepthCache: 1,
          biomeEncounterDepth: 0,
          routeEncounterDepth: 0,
          roomHistoryOrdinal: 1,
        },
      },
    };
    const token = Object.freeze({ owner, historyView });
    const snapshot = (bankedPathPoints: number, talentDropsClosed = false) =>
      createRunState({
        catalog,
        layout: fLayout,
        sourceDeclaration: catalog.rooms.byKey['F_Combat01']!,
        owner,
        state: reachedTestState(
          Object.freeze({
            ...base,
            state: Object.freeze({
              ...base.state,
              hexProgress: Object.freeze({
                bankedPathPoints,
                investedNodeKeys: [],
                ...(talentDropsClosed ? { talentDropsClosed: true as const } : {}),
              }),
            }),
          }),
          historyView,
        ),
        rewardFacts: (state) => {
          const facts = requirementFacts(0);
          return {
            ...facts,
            requirements: {
              ...facts.requirements,
              records: { ...facts.requirements.records, useRecord: { SpellDrop: 1 } },
              flags: {
                ...facts.requirements.flags,
                allSpellInvested: state.hexProgress.talentDropsClosed === true,
              },
            },
          };
        },
        derivationCache: sharedCache,
        factsContextToken: token,
      });
    expect(snapshot(2)?.hexProgress).toEqual({ bankedPathPoints: 2, investedNodeKeys: [] });
    expect(snapshot(5)?.hexProgress).toEqual({ bankedPathPoints: 5, investedNodeKeys: [] });
    const pathEligibility = (closed: boolean) =>
      snapshot(5, closed)
        ?.bags.flatMap((bag) => bag.entries)
        .filter((entry) => entry.rewardType === 'MinorTalentDrop')
        .map((entry) => entry.eligibility);
    expect(pathEligibility(false)).toEqual(['eligible', 'eligible']);
    expect(pathEligibility(true)).toEqual(['ineligible', 'ineligible']);
    expect(pathEligibility(false)).toEqual(['eligible', 'eligible']);

    const spellEligibility = (pending: boolean) =>
      createRunState({
        catalog,
        layout: fLayout,
        sourceDeclaration: catalog.rooms.byKey['F_Combat01']!,
        owner,
        state: reachedTestState(
          {
            ...base,
            state: Object.freeze({
              ...base.state,
              pendingHermesShrineDeliveries: pending
                ? {
                    spell: {
                      entryKey: 'spell',
                      source: createOccurrenceAddress(oBiome, oOccurrenceIds.combat07),
                      generationKey: 'initial:secondLeft' as const,
                      rewardType: 'SpellDrop',
                      rushed: false,
                      remainingUses: 8,
                    },
                  }
                : base.state.pendingHermesShrineDeliveries,
            }),
          },
          historyView,
        ),
        rewardFacts: (state) => {
          const facts = requirementFacts(0);
          return {
            ...facts,
            requirements: {
              ...facts.requirements,
              flags: {
                ...facts.requirements.flags,
                pendingSpellDrop: Object.values(state.pendingHermesShrineDeliveries).some(
                  (delivery) => delivery.rewardType === 'SpellDrop',
                ),
              },
            },
          };
        },
        derivationCache: sharedCache,
        factsContextToken: token,
      })
        ?.bags.flatMap((bag) => bag.entries)
        .filter((entry) => entry.rewardType === 'SpellDrop')
        .map((entry) => entry.eligibility);
    expect(spellEligibility(false)).toEqual(['eligible', 'eligible']);
    expect(spellEligibility(true)).toEqual(['ineligible', 'ineligible']);
    expect(spellEligibility(false)).toEqual(['eligible', 'eligible']);

    const lookupCache = createRunStateDerivationCache();
    const seenLookups: unknown[] = [];
    const withReservation = {
      ...base,
      state: Object.freeze({
        ...base.state,
        rewardLookups: Object.freeze({ hubRewardLookup: Object.freeze(['SpellDrop']) }),
      }),
    };
    for (const branch of [base, withReservation, base]) {
      createRunState({
        catalog,
        layout: fLayout,
        sourceDeclaration: catalog.rooms.byKey['F_Combat01']!,
        owner,
        state: reachedTestState(branch, historyView),
        derivationCache: lookupCache,
        factsContextToken: token,
        rewardFacts: (current) => {
          seenLookups.push(current.rewardLookups);
          return requirementFacts(0);
        },
      });
    }
    expect(seenLookups).toEqual([base.state.rewardLookups, withReservation.state.rewardLookups]);
  });

  it('publishes distinct ordinary room-entry and pre-exit checkpoints', () => {
    const evaluation = simulateProject(catalog, createCompleteFGProject());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'F');
    if (biome?.authoring !== 'complete' || biome.validity !== 'valid') {
      throw new Error('F did not evaluate validly');
    }
    const room = biome.snapshot.entryRoom;
    const history = biome.history.rooms.find(
      (candidate) => semanticAddressKey(candidate.origin) === semanticAddressKey(room.origin),
    );
    const entryOwner = createRoomRunStateCheckpointAddress(room.origin, { kind: 'roomEntered' });
    const exitOwner = createRoomRunStateCheckpointAddress(room.origin, {
      kind: 'beforeRoomExit',
    });
    const entry = biome.rewards.runStateSnapshots.find(
      (snapshot) => semanticAddressKey(snapshot.owner) === semanticAddressKey(entryOwner),
    );
    const exit = biome.rewards.runStateSnapshots.find(
      (snapshot) => semanticAddressKey(snapshot.owner) === semanticAddressKey(exitOwner),
    );
    expect(entry).toMatchObject({
      checkpoint: 'roomEntered',
      historySequence: history?.entry.sequence,
    });
    expect(exit).toMatchObject({
      checkpoint: 'beforeRoomExit',
      historySequence: history?.postCommit.sequence,
    });
    expect(entry?.historySequence).toBeLessThan(exit?.historySequence ?? 0);
  });

  it("reports a Chaos room's own Hero target and the host room's biome target", () => {
    const evaluation = simulateProject(catalog, loadUnderworldIxionChaosCheckpoint());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'G');
    if (biome === undefined || !('rewards' in biome) || biome.rewards === undefined)
      throw new Error('G lost its reward evaluation');
    const target = (occurrenceId: string) =>
      biome.rewards!.runStateSnapshots.find(
        (snapshot) =>
          semanticAddressKey(snapshot.owner) ===
          semanticAddressKey(
            createRoomRunStateCheckpointAddress(
              createOccurrenceAddress(goldenGBiome, createOccurrenceId(occurrenceId)),
              { kind: 'beforeRoomExit' },
            ),
          ),
      )?.rewardStoreController.targetMetaRewardsRatio;
    // The Chaos room rolls its doors back into G with the Hero's 0.45 (HeroData.lua:71).
    expect(target('golden-g-intro:chaos')).toBe(0.45);
    expect(target('golden-g-intro')).toBe(0.35);
  });

  it('publishes Ship pre-start checkpoints from exact phase views without a room-entry owner', () => {
    const evaluation = simulateProject(catalog, loadSurfaceNOProject());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'O');
    if (biome?.authoring !== 'complete' || biome.validity !== 'valid') {
      throw new Error('O did not evaluate validly');
    }
    const room = biome.snapshot.decisions
      .flatMap((decision) => (decision.kind === 'batch' ? decision.targets : []))
      .map((target) => target.room)
      .find((candidate) => candidate.occurrenceId === oOccurrenceIds.combat04);
    if (room === undefined) throw new Error('O Combat04 is missing');
    const history = biome.history.rooms.find(
      (candidate) => semanticAddressKey(candidate.origin) === semanticAddressKey(room.origin),
    );
    const phaseSnapshots = biome.rewards.runStateSnapshots.filter(
      (snapshot) =>
        snapshot.owner.kind === 'roomRunStateCheckpoint' &&
        snapshot.owner.occurrenceId === room.occurrenceId &&
        snapshot.owner.checkpoint.kind === 'beforeEncounterStart',
    );
    expect(phaseSnapshots.map((snapshot) => snapshot.owner)).toEqual(
      room.encounterPhases.map((phase) =>
        createRoomRunStateCheckpointAddress(room.origin, {
          kind: 'beforeEncounterStart',
          phaseKey: phase.slotKey,
        }),
      ),
    );
    expect(phaseSnapshots.map((snapshot) => snapshot.historySequence)).toEqual(
      history?.encounterStarts.map((phase) => phase.before.sequence),
    );
    expect(
      biome.rewards.runStateSnapshots.some(
        (snapshot) =>
          snapshot.owner.kind === 'roomRunStateCheckpoint' &&
          snapshot.owner.occurrenceId === room.occurrenceId &&
          snapshot.owner.checkpoint.kind === 'roomEntered',
      ),
    ).toBe(false);
    const wheel1 = history?.offerPoints?.find((offer) => offer.offerPoint === 'wheel1');
    const combat1 = phaseSnapshots.find(
      (snapshot) =>
        snapshot.owner.kind === 'roomRunStateCheckpoint' &&
        snapshot.owner.checkpoint.kind === 'beforeEncounterStart' &&
        snapshot.owner.checkpoint.phaseKey === 'Combat1',
    );
    expect(combat1?.historySequence).toBeGreaterThanOrEqual(wheel1?.after.sequence ?? 0);
    expect(combat1?.historySequence).toBeLessThan(wheel1?.acquisitionBefore?.sequence ?? Infinity);
  });

  it('publishes snapshots for reached F decisions', () => {
    const evaluation = simulateProject(catalog, createCompleteFGProject());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'F');
    if (biome?.authoring !== 'complete') throw new Error('F did not evaluate');
    expect(biome.validity).toBe('valid');
    const decisions = decisionSnapshots(biome.rewards.runStateSnapshots);
    expect(decisions).toHaveLength(11);
    const first = decisions[0]!;
    const runProgress = first.bags.find((bag) => bag.storeKey === 'RunProgress')!;
    expect(runProgress.entries.find((entry) => entry.rewardType === 'Boon')).toMatchObject({
      eligibility: 'eligible',
      remaining: 3,
    });
    const hubBag = first.bags.find((bag) => bag.storeKey === 'HubRewards')!;
    const hubDeclaration = catalog.rewards.stores.byKey.HubRewards!;
    expect(hubBag.entries.reduce((total, entry) => total + entry.remaining, 0)).toBe(
      hubDeclaration.entries.length,
    );
    expect(biome.rewards.frontier?.state.bags.HubRewards).toBeUndefined();
  });

  it('publishes every outer N exit decision and the Hub only at its entry', () => {
    const evaluation = simulateProject(catalog, loadSurfaceNProject());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'N');
    if (biome?.authoring !== 'complete' || biome.validity !== 'valid') {
      throw new Error('N did not evaluate validly');
    }
    const decisions = decisionSnapshots(biome.rewards.runStateSnapshots);
    expect(decisions).toHaveLength(2);
    expect(decisions.map((snapshot) => snapshot.owner)).toEqual(
      biome.snapshot.decisions
        .filter((decision) => decision.kind !== 'hub')
        .map((decision) => decision.origin),
    );
    expect(
      biome.rewards.runStateSnapshots.filter(
        (snapshot) => snapshot.owner.kind === 'hubRunStateCheckpoint',
      ),
    ).toHaveLength(1);
    const [beforePreHub, beforePreboss] = decisions;
    expect(beforePreHub?.owner.kind).toBe('exitDecision');
    expect(beforePreboss?.owner.kind).toBe('exitDecision');
    if (beforePreboss?.owner.kind !== 'exitDecision') throw new Error('missing Preboss snapshot');
    expect(beforePreboss.owner.source).toEqual({ kind: 'hubDecision', decisionKey: 'hub' });
    const prebossCreation = biome.history.events.find(
      (event) =>
        event.kind === 'roomCreated' &&
        event.source === 'generatedTarget' &&
        event.gameName === 'N_PreBoss01',
    );
    if (prebossCreation?.kind !== 'roomCreated') throw new Error('missing Preboss generation');
    expect(beforePreboss.historySequence).toBe(prebossCreation.sequence - 1);
    expect(beforePreboss.counters).toMatchObject({
      enteredBiomes: 1,
      numSubRoomsSpawned: 6,
      soulPylonsSpawned: 6,
      soulPylonsCompleted: 6,
    });
    expect(beforePreboss.traits.upgradableTraitCount).toBe(5);
  });

  it('publishes the completed-Hub exit snapshot when a complete Hub reaches its Preboss', () => {
    const evaluation = simulateProject(catalog, loadSurfaceNCompleteHubFrontierProject());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'N');
    if (biome === undefined || !('rewards' in biome)) {
      throw new Error('N frontier did not publish rewards');
    }
    const decisions = decisionSnapshots(biome.rewards.runStateSnapshots);
    expect(decisions).toHaveLength(2);
    const beforePreboss = decisions[1];
    expect(beforePreboss?.owner).toMatchObject({
      kind: 'exitDecision',
      source: { kind: 'hubDecision', decisionKey: 'hub' },
    });
    expect(
      biome.rewards.runStateAvailability.filter(
        (availability) =>
          availability.owner.kind !== 'roomRunStateCheckpoint' &&
          availability.owner.kind !== 'hubRunStateCheckpoint',
      ),
    ).toHaveLength(2);
    expect(biome.rewards.runStateAvailability).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ owner: beforePreboss?.owner, availability: 'available' }),
      ]),
    );
  });

  it('captures the Hub on its first entry only, at the depth it is entered at', () => {
    const evaluation = simulateProject(catalog, loadSurfaceNProject());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'N');
    if (biome?.authoring !== 'complete' || biome.validity !== 'valid') {
      throw new Error('N did not evaluate validly');
    }
    const hub = createHubRoomAddress(createBiomeAddress('Surface', 'N'), 'hub');
    const owner = createHubRunStateCheckpointAddress(hub);
    const hubSnapshots = biome.rewards.runStateSnapshots.filter(
      (snapshot) => snapshot.owner.kind === 'hubRunStateCheckpoint',
    );
    expect(hubSnapshots.map((snapshot) => snapshot.owner)).toEqual([owner]);
    const entries = biome.history.events.filter(
      (event) =>
        event.kind === 'roomEntered' &&
        semanticAddressKey(event.origin) === semanticAddressKey(hub),
    );
    expect(entries).toHaveLength(1);
    const [entry] = hubSnapshots;
    expect(entry?.checkpoint).toBe('roomEntered');
    expect(entry?.historySequence).toBe(entries[0]!.sequence);
    // Entered after the PreHub commits, before the first visit's room.
    const firstVisit = biome.rewards.runStateSnapshots.find(
      (snapshot) =>
        snapshot.owner.kind === 'roomRunStateCheckpoint' &&
        snapshot.owner.checkpoint.kind === 'roomEntered' &&
        snapshot.historySequence > entry!.historySequence,
    );
    expect(entry?.counters.runDepthCache).toBe(3);
    expect(firstVisit?.counters.runDepthCache).toBe(4);
    // Every return to the Hub restores it; none captures again.
    expect(
      biome.history.ledgers.roomRestores.filter(
        (restore) => semanticAddressKey(restore.origin) === semanticAddressKey(hub),
      ).length,
    ).toBeGreaterThan(0);
    expect(biome.rewards.runStateAvailability).toEqual(
      expect.arrayContaining([expect.objectContaining({ owner, availability: 'available' })]),
    );
  });

  it('keeps N main and side pre-exit checkpoints chronological without restore duplicates', () => {
    const evaluation = simulateProject(catalog, loadSurfaceNProject());
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'N');
    if (biome?.authoring !== 'complete' || biome.validity !== 'valid') {
      throw new Error('N did not evaluate validly');
    }
    const hub = biome.snapshot.decisions.find((decision) => decision.kind === 'hub');
    const visit =
      hub?.kind === 'hub'
        ? hub.visits.find((candidate) => candidate.enteredLocalRooms.length > 0)
        : undefined;
    const main = visit?.target.room;
    const side = visit?.enteredLocalRooms[0];
    if (main === undefined || side === undefined)
      throw new Error('N fixture has no entered side room');
    const checkpoints = biome.rewards.runStateSnapshots.filter(
      (snapshot) =>
        snapshot.owner.kind === 'roomRunStateCheckpoint' &&
        snapshot.owner.checkpoint.kind === 'beforeRoomExit',
    );
    const mainSnapshots = checkpoints.filter(
      (snapshot) =>
        snapshot.owner.kind === 'roomRunStateCheckpoint' &&
        snapshot.owner.occurrenceId === main.occurrenceId,
    );
    const sideSnapshots = checkpoints.filter(
      (snapshot) =>
        snapshot.owner.kind === 'roomRunStateCheckpoint' &&
        snapshot.owner.occurrenceId === side.occurrenceId,
    );
    expect(mainSnapshots).toHaveLength(1);
    expect(sideSnapshots).toHaveLength(1);
    expect(mainSnapshots[0]!.historySequence).toBeLessThan(sideSnapshots[0]!.historySequence);
    expect(
      biome.history.ledgers.roomRestores.filter(
        (restore) => semanticAddressKey(restore.origin) === semanticAddressKey(main.origin),
      ).length,
    ).toBeGreaterThan(0);
  });

  it('captures the literal Shop pre-exit checkpoint after final settlement', () => {
    let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(oBiome, oOccurrenceIds.devotion),
      gameName: 'O_Shop01',
    });
    project = authorLegalTraitOffers(
      replaceTestRoomActionOrder(
        authorSurfaceWorldShop(project, oBiome, oOccurrenceIds.devotion),
        catalog,
        oBiome,
        oOccurrenceIds.devotion,
        [{ kind: 'interactShopOffer', offerKey: 'Boon' }],
      ),
    );
    const biome = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'O',
    );
    if (biome?.authoring !== 'complete' || biome.validity !== 'valid') {
      throw new Error('O Shop fixture did not evaluate validly');
    }
    const generationOwner = createExitDecisionAddress(oBiome, {
      kind: 'occurrence',
      occurrenceId: oOccurrenceIds.devotion,
    });
    const exitOwner = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(oBiome, oOccurrenceIds.devotion),
      { kind: 'beforeRoomExit' },
    );
    const generation = biome.rewards.runStateSnapshots.find(
      (snapshot) => semanticAddressKey(snapshot.owner) === semanticAddressKey(generationOwner),
    );
    const exit = biome.rewards.runStateSnapshots.find(
      (snapshot) => semanticAddressKey(snapshot.owner) === semanticAddressKey(exitOwner),
    );
    expect(generation?.checkpoint).toBe('beforeTargetGeneration');
    expect(exit?.checkpoint).toBe('beforeRoomExit');
    expect(exit?.historySequence).toBeGreaterThan(generation?.historySequence ?? 0);
    const settledShopAcquisitions = reachedFrontier(biome.rewards).flatMap((branch) =>
      branch.events.filter(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          event.settlement?.site.owner.kind === 'occurrence' &&
          event.settlement.site.owner.occurrenceId === oOccurrenceIds.devotion,
      ),
    );
    expect(settledShopAcquisitions.length).toBeGreaterThan(0);
    expect(
      Math.max(...settledShopAcquisitions.map((event) => event.historySequence)),
    ).toBeLessThanOrEqual(exit?.historySequence ?? -1);
    expect(generation?.traits.equippedTraits.AresSpecialBoon).toMatchObject({
      rarity: 'Common',
      sourceRole: 'source',
    });
    expect(exit?.traits.equippedTraits.AresSpecialBoon).toBeUndefined();
    expect(generation?.traits.equippedTraits.ApolloSpecialBoon).toBeUndefined();
    expect(exit?.traits.equippedTraits.ApolloSpecialBoon).toMatchObject({
      rarity: 'Rare',
      sourceRole: 'source',
    });
  });

  it('publishes unavailable outer decisions from an incomplete clamped prefix', () => {
    const biomeAddress = createBiomeAddress('Underworld', 'F');
    const missingLaterDecision = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision: createExitDecisionAddress(biomeAddress, {
        kind: 'occurrence',
        occurrenceId: goldenFOccurrenceId(9, 1),
      }),
    });
    const project = applyProjectCommand(missingLaterDecision, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(biomeAddress, goldenFOccurrenceId(1, 1)),
      value: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          chosenSource: 'ApolloUpgrade',
          spurnedSource: 'ZeusUpgrade',
        },
      },
    });
    const biome = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'F',
    );
    if (biome?.authoring !== 'incomplete' || !('materializedPrefix' in biome)) {
      throw new Error('expected incomplete F prefix');
    }
    const laterOwner = createExitDecisionAddress(biomeAddress, {
      kind: 'occurrence',
      occurrenceId: goldenFOccurrenceId(2, 1),
    });
    expect(biome.rewards.runStateAvailability).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          owner: laterOwner,
          availability: 'unavailable',
          reason: 'coverageNotReached',
        }),
      ]),
    );
    const retainedRoomOwner = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(biomeAddress, goldenFOccurrenceId(2, 1)),
      { kind: 'roomEntered' },
    );
    expect(biome.rewards.runStateAvailability).toContainEqual({
      owner: retainedRoomOwner,
      availability: 'unavailable',
      reason: 'coverageNotReached',
    });
    const absentOwner = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(biomeAddress, createOccurrenceId('absent-run-state-room')),
      { kind: 'roomEntered' },
    );
    expect(
      biome.rewards.runStateAvailability.some(
        (availability) =>
          semanticAddressKey(availability.owner) === semanticAddressKey(absentOwner),
      ),
    ).toBe(false);
  });

  it('keeps a decision pre-state stable for current edits but recomputes after upstream edits', () => {
    const base = createCompleteFGProject();
    const biomeAddress = createBiomeAddress('Underworld', 'F');
    const currentEdit = applyProjectCommand(base, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(biomeAddress, goldenFOccurrenceId(1, 1)),
      value: { rewardType: 'RoomMoneyDrop' },
    });
    const upstreamEdit = applyProjectCommand(base, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'WeaponUpgrade' },
    });
    const firstF = (project: typeof base) => {
      const biome = simulateProject(catalog, project).route?.biomes.find(
        (candidate) => candidate.biomeKey === 'F',
      );
      if (biome?.authoring !== 'complete') throw new Error('F did not evaluate');
      return biome.rewards.runStateSnapshots[0];
    };
    expect(firstF(currentEdit)).toEqual(firstF(base));
    expect(firstF(upstreamEdit)).not.toEqual(firstF(base));
  });

  it('stops later snapshots at an invalid upstream reward while keeping the boundary snapshot', () => {
    const biomeAddress = createBiomeAddress('Underworld', 'F');
    const target = goldenFOccurrenceId(1, 1);
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(biomeAddress, target),
      value: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          chosenSource: 'ApolloUpgrade',
          spurnedSource: 'ZeusUpgrade',
        },
      },
    });
    const plan = project.route?.biomes[0];
    if (plan === undefined) throw new Error('missing F plan');
    const progressive = evaluateProgressiveBiome(catalog, biomeAddress, plan, {
      routePosition: ordinaryRoutePosition(catalog, 'Underworld', 'F'),
      resourcePlacements: EMPTY_RESOURCE_PLACEMENTS,
      previousRuns: NO_PREVIOUS_RUNS,
      loadout: project.route!.loadout,
    });
    const decisions = decisionSnapshots(progressive?.rewards.runStateSnapshots ?? []);
    expect(decisions).toHaveLength(1);
    expect(
      (progressive?.rewards.runStateSnapshots ?? []).flatMap((snapshot) =>
        snapshot.owner.kind === 'roomRunStateCheckpoint' ? [snapshot.owner.occurrenceId] : [],
      ),
    ).toEqual([goldenFStartId]);
    const owner = decisions[0]?.owner;
    expect(owner?.kind).toBe('exitDecision');
    if (owner?.kind !== 'exitDecision') throw new Error('missing exit decision owner');
    expect(owner.source).toEqual({
      kind: 'occurrence',
      occurrenceId: goldenFStartId,
    });
    const laterOwner = createExitDecisionAddress(biomeAddress, {
      kind: 'occurrence',
      occurrenceId: goldenFOccurrenceId(2, 1),
    });
    expect(
      progressive?.rewards.runStateSnapshots.some(
        (snapshot) => semanticAddressKey(snapshot.owner) === semanticAddressKey(laterOwner),
      ),
    ).toBe(false);
  });

  it('publishes complete-invalid snapshots only through progressive coverage', () => {
    const biomeAddress = createBiomeAddress('Underworld', 'F');
    const route = createRouteAddress('Underworld');
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route,
      arcanaKeys: ['ChanneledCast'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFearVowRank',
      route,
      vowKey: 'EnemyDamageShrineUpgrade',
      rank: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(biomeAddress, goldenFOccurrenceId(1, 1)),
      value: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          chosenSource: 'ApolloUpgrade',
          spurnedSource: 'ZeusUpgrade',
        },
      },
    });
    const biome = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'F',
    );
    if (biome?.authoring !== 'complete' || biome.validity !== 'invalid') {
      throw new Error('expected complete-invalid F evaluation');
    }
    expect(biome.coverage).toMatchObject({
      kind: 'prefix',
      blockedAt: createIncomingRewardAddress(biomeAddress, goldenFOccurrenceId(1, 1)),
    });
    expect('snapshot' in biome).toBe(false);
    const decisions = decisionSnapshots(biome.rewards.runStateSnapshots);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.arcanaFear.arcana.active).toContainEqual(
      expect.objectContaining({ key: 'ChanneledCast', origin: 'manual', rarity: 'Epic' }),
    );
    expect(decisions[0]?.arcanaFear.fear).toMatchObject({
      configuredTotal: 3,
      effectiveRanks: { EnemyDamageShrineUpgrade: 2 },
    });
    expect(biome.rewards.runStateAvailability).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ availability: 'available' }),
        expect.objectContaining({ availability: 'unavailable', reason: 'coverageNotReached' }),
      ]),
    );
    expect(
      biome.rewards.runStateAvailability.filter(
        (entry) =>
          entry.owner.kind !== 'roomRunStateCheckpoint' && entry.availability === 'available',
      ),
    ).toHaveLength(1);
    const laterOwner = createExitDecisionAddress(biomeAddress, {
      kind: 'occurrence',
      occurrenceId: goldenFOccurrenceId(2, 1),
    });
    expect(biome.rewards.runStateAvailability).toContainEqual(
      expect.objectContaining({
        owner: laterOwner,
        availability: 'unavailable',
        reason: 'coverageNotReached',
      }),
    );
  });

  it('seeds Arcana/Fear at F, retains it in public branches and G, and snapshots the exact pre-decision state', () => {
    const route = createRouteAddress('Underworld');
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route,
      arcanaKeys: ['ChanneledCast'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFearVowRank',
      route,
      vowKey: 'EnemyDamageShrineUpgrade',
      rank: 2,
    });
    const active = deriveRouteLoadout(catalog, project.route!.loadout).activeArcanaKeys;
    const fJudgment = catalog.arcanaCards.values
      .filter((card) => !active.includes(card.key))
      .slice(0, 5)
      .map((card) => card.key);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceJudgmentArcana',
      judgment: createJudgmentArcanaAddress(
        createOccurrenceAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-preboss-shop:boss'),
        ),
        'Encounter',
      ),
      arcanaKeys: fJudgment,
    });
    const gJudgment = catalog.arcanaCards.values
      .filter((card) => !active.includes(card.key) && !fJudgment.includes(card.key))
      .slice(0, 5)
      .map((card) => card.key);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceJudgmentArcana',
      judgment: createJudgmentArcanaAddress(
        createOccurrenceAddress(
          createBiomeAddress('Underworld', 'G'),
          createOccurrenceId('golden-g-preboss-shop:boss'),
        ),
        'Encounter',
      ),
      arcanaKeys: gJudgment,
    });
    const evaluation = simulateProject(catalog, project).route;
    const f = evaluation?.biomes.find((biome) => biome.biomeKey === 'F');
    const g = evaluation?.biomes.find((biome) => biome.biomeKey === 'G');
    if (
      f?.authoring !== 'complete' ||
      g?.authoring !== 'complete' ||
      f.validity !== 'valid' ||
      g.validity !== 'valid'
    )
      throw new Error('expected valid FG route');
    const expected = f.rewards.frontier?.state.arcanaFear;
    const fSnapshot = f.rewards.runStateSnapshots[0];
    const gSnapshot = g.rewards.runStateSnapshots[0];
    expect(expected).toBeDefined();
    // Judgment evolves state after F's Boss completion; F's decision snapshots
    // remain its exact pre-decision state while G sees the completed draw.
    expect(fSnapshot?.arcanaFear.arcana.active).not.toEqual(expected?.arcana.active);
    expect(gSnapshot?.arcanaFear).toEqual(expected);
    expect(expected?.arcana.active).toContainEqual(
      expect.objectContaining({ key: 'ChanneledCast', origin: 'manual', rarity: 'Epic' }),
    );
    expect(expected?.fear).toMatchObject({
      configuredTotal: 3,
      effectiveRanks: { EnemyDamageShrineUpgrade: 2 },
    });
  });

  it('publishes encounter-blocked decision availability through the canonical frontier', () => {
    const project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence: createOccurrenceAddress(oBiome, oOccurrenceIds.combat04),
      encounterCount: 3,
    });
    const biome = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'O',
    );
    if (biome?.authoring !== 'complete' || biome.validity !== 'invalid') {
      throw new Error('expected complete encounter-blocked O evaluation');
    }
    expect(biome.coverage.kind).toBe('prefix');
    expect(biome.rewards.runStateAvailability).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ availability: 'available' }),
        expect.objectContaining({ availability: 'unavailable', reason: 'coverageNotReached' }),
      ]),
    );
  });

  it('retains offer-time depletion and transitions Hammer eligibility at the declared boundary', () => {
    const f = simulateProject(catalog, createCompleteFGProject()).route?.biomes.find(
      (biome) => biome.biomeKey === 'F',
    );
    const h = simulateProject(catalog, createGoldenFGHProject()).route?.biomes.find(
      (biome) => biome.biomeKey === 'H',
    );
    if (f?.authoring !== 'complete' || h?.authoring !== 'complete') {
      throw new Error('expected complete F and H fixtures');
    }
    const runEntries = (
      snapshot: (typeof f.rewards.runStateSnapshots)[number],
      rewardType: string,
    ) =>
      snapshot.bags
        .find((bag) => bag.storeKey === 'RunProgress')!
        .entries.filter((entry) => entry.rewardType === rewardType);
    expect(runEntries(f.rewards.runStateSnapshots[1]!, 'MaxHealthDrop')[0]?.remaining).toBe(2);
    // F batch 2 offers the unpicked peer's MaxHealthDrop at generation time.
    expect(runEntries(f.rewards.runStateSnapshots[2]!, 'MaxHealthDrop')[0]?.remaining).toBe(1);
    expect(
      runEntries(f.rewards.runStateSnapshots[0]!, 'WeaponUpgrade').map(
        (entry) => entry.eligibility,
      ),
    ).toEqual(['eligible', 'ineligible']);
    expect(
      runEntries(h.rewards.runStateSnapshots[0]!, 'WeaponUpgrade').map(
        (entry) => entry.eligibility,
      ),
    ).toEqual(['ineligible', 'eligible']);
  });

  it('narrows the God pool at four distinct acquired ordinary sources', () => {
    const history = Object.freeze({
      ...createRewardHistoryState(catalog.rewards, 'mature'),
      lootTypeHistory: Object.freeze({
        ApolloUpgrade: 1,
        PoseidonUpgrade: 1,
        HestiaUpgrade: 1,
        ZeusUpgrade: 1,
      }),
    });
    const branch = Object.freeze({
      ...initializeTestRewardBranch(),
      state: Object.freeze({ ...initializeTestRewardBranch().state, rewardHistory: history }),
    });
    const snapshot = createRunState({
      catalog,
      layout: fLayout,
      sourceDeclaration: catalog.rooms.byKey['F_Opening01']!,
      owner: createExitDecisionAddress(createBiomeAddress('Underworld', 'F'), {
        kind: 'occurrence',
        occurrenceId: goldenFStartId,
      }),
      state: reachedTestState(branch, {
        sequence: 0,
        ledgers: {
          roomCreations: [],
          phantomExitCreations: [],
          roomAppearances: [],
          encounterRecords: [],
          encounterStarts: [],
          encounterCompletions: [],
          enteredRewardStores: [],
          requiredObjectSpawns: [],
          requiredObjectCompletions: [],
          roomRestores: [],
          counters: {
            biomeDepthCache: 0,
            biomeEncounterDepth: 0,
            routeEncounterDepth: 0,
            roomHistoryOrdinal: 0,
          },
        },
      }),
      rewardFacts: () => {
        const facts = requirementFacts(0);
        return {
          kind: 'traitOffer',
          requirements: {
            ...facts.requirements,
            records: { ...facts.requirements.records, lootTypeHistory: history.lootTypeHistory },
          },
        };
      },
    });
    const pool = snapshot?.godPool;
    expect(pool?.acquiredSourceKeys).toEqual(
      expect.arrayContaining(['ApolloUpgrade', 'PoseidonUpgrade', 'HestiaUpgrade', 'ZeusUpgrade']),
    );
    expect(pool).toMatchObject({ capNarrowed: true });
  });

  it('keeps a closed file out of the run pool and its loot requirements out of the cap', () => {
    const history = createRewardHistoryState(catalog.rewards, 'closed');
    const snapshot = createRunState({
      catalog,
      layout: fLayout,
      sourceDeclaration: catalog.rooms.byKey['F_Opening01']!,
      owner: createExitDecisionAddress(createBiomeAddress('Underworld', 'F'), {
        kind: 'occurrence',
        occurrenceId: goldenFStartId,
      }),
      state: reachedTestState(
        Object.freeze({
          ...initializeTestRewardBranch(),
          state: Object.freeze({
            ...initializeTestRewardBranch().state,
            rewardHistory: history,
          }),
        }),
        {
          sequence: 0,
          ledgers: {
            roomCreations: [],
            phantomExitCreations: [],
            roomAppearances: [],
            encounterRecords: [],
            encounterStarts: [],
            encounterCompletions: [],
            enteredRewardStores: [],
            requiredObjectSpawns: [],
            requiredObjectCompletions: [],
            roomRestores: [],
            counters: {
              biomeDepthCache: 0,
              biomeEncounterDepth: 0,
              routeEncounterDepth: 0,
              roomHistoryOrdinal: 0,
            },
          },
        },
      ),
      rewardFacts: (state) => factsWithHistory(requirementFacts(0), state.rewardHistory, new Set()),
    });
    expect(snapshot?.godPool.acquiredSourceKeys).toEqual([]);
    expect(snapshot?.godPool.effectiveSourceKeys).not.toContain('HestiaUpgrade');
    expect(snapshot?.godPool.effectiveSourceKeys).not.toContain('AphroditeUpgrade');
    expect(snapshot?.godPool.capNarrowed).toBe(false);
  });

  it('copies Proper Upbringing elements and rarity floor from the chronological trait fold', () => {
    const owner = createExitDecisionAddress(createBiomeAddress('Underworld', 'F'), {
      kind: 'occurrence',
      occurrenceId: goldenFStartId,
    });
    const entries: readonly (readonly [giverKey: string, traitKey: string])[] = [
      ['Hera', 'HeraWeaponBoon'],
      ['Poseidon', 'PoseidonWeaponBoon'],
      ['Hera', 'HeraCastBoon'],
      ['Zeus', 'ZeusWeaponBoon'],
      ['Hera', 'HeraSprintBoon'],
      ['Hestia', 'HestiaWeaponBoon'],
      ['Hera', 'HeraManaBoon'],
      ['Demeter', 'DemeterManaBoon'],
      ['Hera', 'ElementalRarityUpgradeBoon'],
    ];
    const traits = foldTraitHistoryEvents(
      catalog,
      entries.map(([giverKey, traitKey], index) => {
        const giver = catalog.traitGivers.byKey[giverKey]!;
        return {
          kind: 'traitOffer',
          owner,
          acquisitionRole: `trait-${index + 1}`,
          sequence: index + 1,
          giverKey,
          options: Object.freeze([
            { traitKey, rarity: 'Common' },
            { traitKey: giver.traitKeys[0]!, rarity: 'Common' },
            { traitKey: giver.traitKeys[1]!, rarity: 'Common' },
          ]) as TraitOfferEvent['options'],
          selectedOptionKey: 'option1',
          acquisitionPoint: 'run-state-test',
        } satisfies TraitOfferEvent;
      }),
    );
    const branch = Object.freeze({
      ...initializeTestRewardBranch(),
      state: Object.freeze({
        ...initializeTestRewardBranch().state,
        rewardHistory: attachTraitHistory(
          createRewardHistoryState(catalog.rewards, 'mature'),
          traits,
        ),
        traitHistory: traits,
      }),
    });
    const snapshot = createRunState({
      catalog,
      layout: fLayout,
      sourceDeclaration: catalog.rooms.byKey['F_Opening01']!,
      owner,
      state: reachedTestState(branch, {
        sequence: traits.events.length,
        ledgers: {
          roomCreations: [],
          phantomExitCreations: [],
          roomAppearances: [],
          encounterRecords: [],
          encounterStarts: [],
          encounterCompletions: [],
          enteredRewardStores: [],
          requiredObjectSpawns: [],
          requiredObjectCompletions: [],
          roomRestores: [],
          counters: {
            biomeDepthCache: 0,
            biomeEncounterDepth: 0,
            routeEncounterDepth: 0,
            roomHistoryOrdinal: 0,
          },
        },
      }),
      rewardFacts: () => requirementFacts(0),
    });
    expect(snapshot?.traits.elementCounts).toEqual({
      Aether: 0,
      Earth: 2,
      Air: 2,
      Fire: 2,
      Water: 2,
    });
    expect(snapshot?.effects.traitStates.ElementalRarityUpgradeBoon).toEqual({
      kind: 'status',
      status: 'active',
    });
    expect(snapshot?.counters.upgradableTraitCount).toBe(traits.upgradableTraitCount);
  });
});

describe('run-state base-store controller', () => {
  const controllerAt = (
    project: ReturnType<typeof createGoldenFGHIProject>,
    biome: ReturnType<typeof createBiomeAddress>,
    occurrenceId: ReturnType<typeof createOccurrenceId>,
    checkpoint: 'roomEntered' | 'beforeRoomExit',
  ) => {
    const evaluated = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === biome.biomeKey,
    );
    if (evaluated === undefined || !('rewards' in evaluated)) {
      throw new Error(`${biome.biomeKey} published no rewards`);
    }
    const owner = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(biome, occurrenceId),
      { kind: checkpoint },
    );
    const snapshot = evaluated.rewards.runStateSnapshots.find(
      (candidate) => semanticAddressKey(candidate.owner) === semanticAddressKey(owner),
    );
    if (snapshot === undefined) throw new Error(`${occurrenceId} has no ${checkpoint} snapshot`);
    return snapshot.rewardStoreController;
  };

  it('reports the run-wide ledger the controller reads and the biome target in effect', () => {
    // The same G and Q Preboss exits the boss-door support reads: 20 entered / 6 meta
    // in G, 21 / 3 in Q. Q's target comes from its completion descriptor, because only
    // its boss door rolls.
    expect(
      controllerAt(
        createGoldenFGHIProject(),
        goldenGBiome,
        createOccurrenceId('golden-g-preboss-shop'),
        'beforeRoomExit',
      ),
    ).toEqual({
      enteredStoreCount: 20,
      enteredMetaStoreCount: 6,
      currentMetaRatio: 0.3,
      targetMetaRewardsRatio: 0.35,
    });
    expect(
      controllerAt(
        loadSurfaceNOPQProject(),
        qBiome,
        createOccurrenceId('surface-q-preboss'),
        'beforeRoomExit',
      ),
    ).toEqual({
      enteredStoreCount: 21,
      enteredMetaStoreCount: 3,
      currentMetaRatio: 3 / 21,
      targetMetaRewardsRatio: 0.15,
    });
  });

  it('omits a target where no door rolls and leaves the ratio null before anything counts', () => {
    // H and I pin every door on their base block, so their declared 0.0 and 0.25 targets
    // are dead; the one key each biome can still bank replaces the target.
    const inH = controllerAt(
      createGoldenFGHIProject(),
      goldenHBiome,
      goldenHStartId,
      'beforeRoomExit',
    );
    expect(inH.targetMetaRewardsRatio).toBeUndefined();
    expect(inH.bankableStoreKeys).toEqual(['RunProgress']);
    expect(inH.enteredStoreCount).toBeGreaterThan(0);
    const inI = controllerAt(
      createGoldenFGHIProject(),
      goldenIBiome,
      goldenIStartId,
      'beforeRoomExit',
    );
    expect(inI.targetMetaRewardsRatio).toBeUndefined();
    expect(inI.bankableStoreKeys).toEqual(['TartarusRewards']);
    // Every N room carries the native count exclusion and banks nothing at all.
    expect(
      controllerAt(loadSurfaceNOPQProject(), nBiome, nOccurrenceIds.preboss, 'beforeRoomExit'),
    ).toEqual({
      enteredStoreCount: 0,
      enteredMetaStoreCount: 0,
      currentMetaRatio: null,
      bankableStoreKeys: [],
    });
  });
});
