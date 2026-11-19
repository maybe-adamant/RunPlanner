import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createDefaultAuthoredHexTree,
  TRAIT_OPTION_KEYS,
  type AuthoredTraitOffer,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import { factsWithHistory, type RewardKernelFacts } from '@run-planner/engine/reward-kernel';
import {
  assessTraitOption,
  createTraitHistoryState,
  evaluateReachedTraitOffer,
  foldTraitHistoryEvents,
  isPomUpgradeTarget,
  recordReachedTraitOffer,
  traitOfferStartingOutcome,
  promoteArcana,
  traitCandidates,
  boonRarityFactsForOffer,
  type TraitHistoryState,
  type TraitHistoryEvent,
  type TraitOfferEvent,
  type TraitLevelMutationEvent,
} from '@run-planner/engine/simulation';
import { describe, expect, it } from 'vitest';
import { createDefaultRouteLoadout } from '../../src/authored-project/loadout';
import { createArcanaFearState } from '../../src/simulation/arcana-fear';
import { initializeTestRewardBranchForRoute } from '../support/arcana-fear';
import { settleOwnedAcquisitionSite } from '../../src/simulation/rewards/acquisition/site-settlement';
import { mergeRewardFindingEmissions } from '../../src/simulation/rewards/findings';
import { settleNonFinalBossRarityBlocks } from '../../src/simulation/traits/history/transitions';
import { selectedTargetedAcquisitionTargetKeys } from '../../src/simulation/traits/level-effects';
import { traitFrontierState } from '../support/simulation-state';
import { placedPickupProperties } from '../../src/authored-project/acquisition/pickup-properties';

const owner = { kind: 'project' } as SemanticAddress;

function settleTestRoomReward(
  biome: ReturnType<typeof createBiomeAddress>,
  occurrenceId: ReturnType<typeof createOccurrenceId>,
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
      siteOwner: createOccurrenceAddress(biome, occurrenceId),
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

function levelMutation(
  sequence: number,
  targetTraitKey: string,
  oldLevel: number,
  newLevel: number,
): TraitLevelMutationEvent {
  return {
    kind: 'levelMutation',
    owner,
    acquisitionRole: 'test',
    sequence,
    acquisitionPoint: 'test',
    targetTraitKey,
    oldLevel,
    newLevel,
  };
}

function baseFacts(): RewardKernelFacts {
  return {
    requirements: {
      counters: {
        biomeDepthCache: 4,
        biomeEncounterDepth: 2,
        encounterDepth: 7,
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
      runDepthCache: 8,
      lastEventRunDepthCaches: {},
      recentEncounterEnvelopeSlots: [],
      offeredExitCount: 3,
      currentBatchRoomGameNames: [],
      clockwork: undefined,
      flags: { allSpellInvested: false, pendingSpellDrop: false },
    },
  };
}

function historyFrom(
  entries: readonly {
    readonly giverKey: string;
    readonly traitKey: string;
    readonly rarity?: TraitOfferEvent['options'][number]['rarity'];
  }[],
) {
  return foldTraitHistoryEvents(
    catalog,
    entries.map(({ giverKey, traitKey, rarity }, index) => {
      const giver = catalog.traitGivers.byKey[giverKey];
      if (giver === undefined) throw new Error(`missing giver ${giverKey}`);
      const options = [
        { traitKey: giver.traitKeys[0]! },
        { traitKey: giver.traitKeys[1]! },
        { traitKey: giver.traitKeys[2]! },
      ] as [
        TraitOfferEvent['options'][number],
        TraitOfferEvent['options'][number],
        TraitOfferEvent['options'][number],
      ];
      options[0] = { traitKey, ...(rarity === undefined ? {} : { rarity }) };
      return {
        kind: 'traitOffer' as const,
        owner,
        acquisitionRole: `test${index + 1}`,
        sequence: index + 1,
        giverKey,
        options: Object.freeze(options),
        selectedOptionKey: 'option1' as const,
        acquisitionPoint: 'test',
      };
    }),
  );
}

describe('Selene Spell equipment chronology', () => {
  it('publishes the exact eight rarityless normal-spell candidates', () => {
    const candidates = traitCandidates(
      catalog,
      'SpellDrop',
      traitFrontierState(createTraitHistoryState()),
      {},
    );
    expect(candidates).toHaveLength(8);
    expect(candidates.map((candidate) => candidate.traitKey)).not.toContain('SpellMoonBeamTrait');
    expect(candidates.every((candidate) => candidate.rarity === undefined)).toBe(true);
  });

  it('unlocks Artemis and Circe spell prerequisites only after a settled spell', () => {
    const empty = createTraitHistoryState();
    expect(assessTraitOption(catalog, 'SorceryCritBoon', traitFrontierState(empty), {}).legal).toBe(
      false,
    );
    expect(
      assessTraitOption(catalog, 'CirceSorceryDamageBoon', traitFrontierState(empty), {}).legal,
    ).toBe(false);
    const spell = foldTraitHistoryEvents(catalog, [
      {
        kind: 'traitOffer' as const,
        owner,
        acquisitionRole: 'self',
        sequence: 1,
        acquisitionPoint: 'roomRewardPickup',
        giverKey: 'SpellDrop',
        options: [{ traitKey: 'SpellPolymorphTrait' }] as const,
        selectedOptionKey: 'option1' as const,
      },
    ]);
    expect(assessTraitOption(catalog, 'SorceryCritBoon', traitFrontierState(spell), {}).legal).toBe(
      true,
    );
    expect(
      assessTraitOption(catalog, 'CirceSorceryDamageBoon', traitFrontierState(spell), {}).legal,
    ).toBe(true);
  });

  it('installs one selected normal spell only at acquisition and fails closed on a second spell event', () => {
    const spellOffer = {
      kind: 'traitOffer' as const,
      owner,
      acquisitionRole: 'self',
      sequence: 1,
      acquisitionPoint: 'roomRewardPickup',
      giverKey: 'SpellDrop',
      options: [
        { traitKey: 'SpellPolymorphTrait' },
        { traitKey: 'SpellMeteorTrait' },
        { traitKey: 'SpellTransformTrait' },
      ] as const,
      selectedOptionKey: 'option1' as const,
    };
    const first = foldTraitHistoryEvents(catalog, [spellOffer]);
    expect(first.equippedSlots.Spell?.traitKey).toBe('SpellPolymorphTrait');
    const second = foldTraitHistoryEvents(catalog, [
      ...first.events,
      { ...spellOffer, sequence: 2, options: [{ traitKey: 'SpellMeteorTrait' }] as const },
    ]);
    expect(second.equippedSlots.Spell?.traitKey).toBe('SpellPolymorphTrait');
    expect(second.equippedTraits.SpellMeteorTrait).toBeUndefined();
  });

  it('records the exact Aspect of Selene linked Sky Fall grant at route start', () => {
    const loadout = {
      ...createDefaultRouteLoadout(catalog),
      weaponKey: 'WeaponSuit',
      aspectKey: 'SuitHexAspect',
      aspectHexTree: createDefaultAuthoredHexTree(catalog, 'SpellMoonBeamTrait'),
    };
    const branch = initializeTestRewardBranchForRoute(
      undefined,
      createArcanaFearState(catalog, loadout),
      catalog,
      catalog.defaultStartingKeepsakeKey,
      undefined,
      'Underworld',
      loadout,
    );
    const history = branch.state.traitHistory;
    expect(history?.events).toContainEqual(
      expect.objectContaining({
        kind: 'directTraitGrant',
        acquisitionPoint: 'routeStart',
        traitKey: 'SpellMoonBeamTrait',
        giverKey: 'SpellDrop',
      }),
    );
    expect(history?.equippedSlots.Spell?.traitKey).toBe('SpellMoonBeamTrait');
  });

  it('settles Aspect of Selene SpellDrop through the later concrete Path acquisition without a trait offer', () => {
    const biome = createBiomeAddress('Underworld', 'F');
    const occurrenceId = createOccurrenceId('selene-dormant-spell');
    const reward = { rewardType: 'SpellDrop' as const };
    const source = {
      origin: createIncomingRewardAddress(biome, occurrenceId),
      offer: reward,
      producerLifecycleKey: 'RoomReward' as const,
      properties: placedPickupProperties({ kind: 'drop' }),
    };
    const loadout = {
      ...createDefaultRouteLoadout(catalog),
      weaponKey: 'WeaponSuit',
      aspectKey: 'SuitHexAspect',
      aspectHexTree: createDefaultAuthoredHexTree(catalog, 'SpellMoonBeamTrait'),
    };
    const settled = settleTestRoomReward(
      biome,
      occurrenceId,
      initializeTestRewardBranchForRoute(
        undefined,
        createArcanaFearState(catalog, loadout),
        catalog,
        catalog.defaultStartingKeepsakeKey,
        undefined,
        'Underworld',
        loadout,
      ),
      {
        ...source,
        presentsMaterializedScreen: true,
        traitContext: {},
        hexActivationsByAcquisitionRole: { self: { selectedNodeKeys: ['1:2', '1:4', '2:2'] } },
      },
      1,
      (state) => factsWithHistory(baseFacts(), state.rewardHistory, new Set()),
      new Map(),
    )!;

    expect(settled.state.rewardHistory.useRecord.SpellDrop).toBe(1);
    expect(settled.state.traitHistory?.equippedSlots.Spell?.traitKey).toBe('SpellMoonBeamTrait');
    expect(settled.traitEvaluations).toEqual([]);
    expect(settled.state.hexProgress).toMatchObject({
      bankedPathPoints: 0,
      investedNodeKeys: ['1:2', '1:4', '2:2'],
    });
  });
});

describe('Proper Upbringing rarity lifecycle', () => {
  const elementPairs = [
    ['HeraWeaponBoon', 'Hera'],
    ['PoseidonWeaponBoon', 'Poseidon'],
    ['HeraCastBoon', 'Hera'],
    ['ZeusWeaponBoon', 'Zeus'],
    ['HeraSprintBoon', 'Hera'],
    ['HestiaWeaponBoon', 'Hestia'],
    ['HeraManaBoon', 'Hera'],
    ['DemeterManaBoon', 'Demeter'],
  ] as const;

  function acquireLegalTrait(
    before: TraitHistoryState,
    giverKey: string,
    traitKey: string,
    rarity: TraitOfferEvent['options'][number]['rarity'],
  ): TraitHistoryState {
    const candidates = traitCandidates(catalog, giverKey, traitFrontierState(before), {}).filter(
      (candidate) => candidate.available && candidate.traitKey !== traitKey,
    );
    const selected = traitCandidates(catalog, giverKey, traitFrontierState(before), {}).find(
      (candidate) =>
        candidate.available && candidate.traitKey === traitKey && candidate.rarity === rarity,
    );
    if (selected === undefined) {
      throw new Error(`Missing legal ${giverKey}/${traitKey}/${rarity ?? 'untyped'} candidate`);
    }
    const alternatives = candidates.filter(
      (candidate, index, all) =>
        all.findIndex((other) => other.traitKey === candidate.traitKey) === index,
    );
    const firstAlternative = alternatives[0];
    const secondAlternative = alternatives[1];
    if (firstAlternative === undefined || secondAlternative === undefined) {
      throw new Error(`Insufficient legal ${giverKey} alternatives`);
    }
    const options: Extract<AuthoredTraitOffer, { kind: 'traits' }>['options'] = [
      {
        traitKey: selected.traitKey,
        ...(selected.rarity === undefined ? {} : { rarity: selected.rarity }),
      },
      {
        traitKey: firstAlternative.traitKey,
        ...(firstAlternative.rarity === undefined ? {} : { rarity: firstAlternative.rarity }),
      },
      {
        traitKey: secondAlternative.traitKey,
        ...(secondAlternative.rarity === undefined ? {} : { rarity: secondAlternative.rarity }),
      },
    ];
    const evaluation = evaluateReachedTraitOffer(
      catalog,
      owner,
      `proper-${before.events.length + 1}`,
      {
        kind: 'traits',
        giverKey,
        options,
        selectedOptionKey: 'option1',
      },
      traitFrontierState(before),
      {},
      before.events.length + 1,
    );
    const applied = recordReachedTraitOffer(catalog, evaluation, before.events.length + 1, 'test');
    if (applied.event === undefined) {
      throw new Error(`Illegal evaluated ${giverKey}/${traitKey}/${rarity ?? 'untyped'} offer`);
    }
    return applied.history;
  }

  function twoEachHistory() {
    let history = createTraitHistoryState();
    for (const [giverKey, traitKey] of [
      ['Apollo', 'ApolloWeaponBoon'],
      ['Hermes', 'HermesWeaponBoon'],
      ['Hermes', 'HermesSpecialBoon'],
      ['Hermes', 'DodgeChanceBoon'],
      ['Hermes', 'SprintShieldBoon'],
      ['Hermes', 'RestockBoon'],
      ['Poseidon', 'DoubleRewardBoon'],
      ['Poseidon', 'FocusDamageShaveBoon'],
    ] as const) {
      history = acquireLegalTrait(history, giverKey, traitKey, 'Common');
    }
    return history;
  }

  function activeHistory() {
    return acquireLegalTrait(twoEachHistory(), 'Hera', 'ElementalRarityUpgradeBoon', 'Common');
  }

  function bridalAcquisitionEvent(
    sequence: number,
    targetTraitKey = 'ApolloWeaponBoon',
  ): TraitOfferEvent {
    return {
      kind: 'traitOffer',
      owner,
      acquisitionRole: 'bridal',
      sequence,
      giverKey: 'Hera',
      options: Object.freeze([
        { traitKey: 'BoonDecayBoon', rarity: 'Common' },
        { traitKey: 'DamageShareRetaliateBoon', rarity: 'Common' },
        { traitKey: 'SpawnCastDamageBoon', rarity: 'Common' },
      ]) as TraitOfferEvent['options'],
      selectedOptionKey: 'option1',
      acquisitionPoint: 'test',
      targetedAcquisitionTransition: {
        kind: 'promoteGodTraitToHeroic',
        sourceTraitKey: 'BoonDecayBoon',
        targetTraitKey,
        oldRarity: 'Common',
        newRarity: 'Heroic',
        levelChange: { oldLevel: 1, newLevel: 2 },
      },
    };
  }

  function bridalHistory() {
    const before = twoEachHistory();
    const bridal = bridalAcquisitionEvent(before.events.length + 1);
    return foldTraitHistoryEvents(catalog, [
      ...before.events,
      bridal,
      levelMutation(bridal.sequence, 'ApolloWeaponBoon', 1, 2),
    ]);
  }

  function bridalRarityMutation(
    sequence: number,
    oldRarity: 'Common' | 'Rare' | 'Epic',
    newRarity: 'Rare' | 'Epic' | 'Heroic',
    acquisitionRole: 'steadyGrowth' | 'fountainRarity' = 'steadyGrowth',
  ): Extract<TraitHistoryEvent, { readonly kind: 'rarityMutation' }> {
    const mutation = {
      kind: 'rarityMutation' as const,
      owner,
      sequence,
      targetTraitKey: 'BoonDecayBoon',
      oldRarity,
      newRarity,
    };
    return acquisitionRole === 'fountainRarity'
      ? { ...mutation, acquisitionRole, acquisitionPoint: 'fountainUsed' }
      : {
          ...mutation,
          acquisitionRole,
          acquisitionPoint: 'encounterEndEffectsApplied',
          sourceTraitKey: 'BoonDecayBoon',
        };
  }

  it('retains Personal Loan while its non-final boss payout blocks only this equipped instance', () => {
    let before = acquireLegalTrait(createTraitHistoryState(), 'Dionysus', 'BankBoon', 'Common');
    before = acquireLegalTrait(before, 'Apollo', 'ApolloWeaponBoon', 'Common');
    const after = settleNonFinalBossRarityBlocks(catalog, before, owner, before.events.length + 1);
    expect(after.equippedTraits.BankBoon).toMatchObject({
      rarity: 'Common',
      rarityBlockedInRun: true,
    });
    expect(after.godBoonRarityCounts.Common).toBe(before.godBoonRarityCounts.Common);
    expect(after.elementCounts.Water).toBe(before.elementCounts.Water);
    expect(after.previouslyPickedTraitKeys).toEqual(before.previouslyPickedTraitKeys);
    expect(foldTraitHistoryEvents(catalog, after.events)).toEqual(after);

    const removed = foldTraitHistoryEvents(catalog, [
      ...after.events,
      {
        kind: 'traitRemoval' as const,
        owner,
        acquisitionRole: 'test',
        sequence: after.events.length + 2,
        acquisitionPoint: 'test',
        traitKey: 'BankBoon',
        match: 'currentTraitKey' as const,
      },
      {
        kind: 'traitOffer' as const,
        owner,
        acquisitionRole: 'fresh-bank',
        sequence: after.events.length + 3,
        acquisitionPoint: 'test',
        giverKey: 'Dionysus',
        options: [{ traitKey: 'BankBoon', rarity: 'Common' as const }],
        selectedOptionKey: 'option1' as const,
      },
    ]);
    expect(removed.equippedTraits.BankBoon).toMatchObject({ rarity: 'Common' });
    expect(removed.equippedTraits.BankBoon).not.toHaveProperty('rarityBlockedInRun');
  });

  it('keeps the paid-out instance out of Bridal fallback targets and Proper floors', () => {
    const loan = acquireLegalTrait(createTraitHistoryState(), 'Dionysus', 'BankBoon', 'Common');
    const bridal = { traitKey: 'BoonDecayBoon', rarity: 'Common' } as const;
    expect(selectedTargetedAcquisitionTargetKeys(catalog, bridal, loan)).toContain('BankBoon');
    const blockedLoan = settleNonFinalBossRarityBlocks(
      catalog,
      loan,
      owner,
      loan.events.length + 1,
    );
    expect(selectedTargetedAcquisitionTargetKeys(catalog, bridal, blockedLoan)).not.toContain(
      'BankBoon',
    );

    const inactive = acquireLegalTrait(twoEachHistory(), 'Dionysus', 'BankBoon', 'Common');
    const blocked = settleNonFinalBossRarityBlocks(
      catalog,
      inactive,
      owner,
      inactive.events.length + 1,
    );
    const active = acquireLegalTrait(blocked, 'Hera', 'ElementalRarityUpgradeBoon', 'Common');
    expect(active.properUpbringingActive).toBe(true);
    expect(active.equippedTraits.BankBoon).toMatchObject({
      rarity: 'Common',
      rarityBlockedInRun: true,
    });
  });

  it('lets Proper Upbringing promote a cooldown-capped Common trait while Pom targeting excludes it', () => {
    const capped = foldTraitHistoryEvents(catalog, [
      ...twoEachHistory().events,
      {
        kind: 'traitOffer',
        owner,
        acquisitionRole: 'seed',
        sequence: 9,
        giverKey: 'Hephaestus',
        options: Object.freeze([
          { traitKey: 'HephaestusWeaponBoon', rarity: 'Common' },
          { traitKey: 'MassiveDamageBoon', rarity: 'Common' },
          { traitKey: 'AntiArmorBoon', rarity: 'Common' },
        ]) as TraitOfferEvent['options'],
        selectedOptionKey: 'option1',
        acquisitionPoint: 'test',
      },
      levelMutation(10, 'HephaestusWeaponBoon', 1, 10),
    ]);
    expect(isPomUpgradeTarget(catalog, capped.equippedTraits.HephaestusWeaponBoon)).toBe(false);

    const promoted = acquireLegalTrait(capped, 'Hera', 'ElementalRarityUpgradeBoon', 'Common');
    expect(promoted.properUpbringingActive).toBe(true);
    expect(promoted.equippedTraits.HephaestusWeaponBoon).toMatchObject({
      rarity: 'Rare',
      level: 10,
    });
    expect(isPomUpgradeTarget(catalog, promoted.equippedTraits.HephaestusWeaponBoon)).toBe(false);
  });

  it('applies Bridal Glow before same-boundary Proper Upbringing credit', () => {
    let before = createTraitHistoryState();
    for (const [giverKey, traitKey] of [
      ['Apollo', 'ApolloWeaponBoon'],
      ['Hermes', 'HermesWeaponBoon'],
      ['Hermes', 'HermesSpecialBoon'],
      ['Hermes', 'DodgeChanceBoon'],
      ['Hermes', 'SprintShieldBoon'],
      ['Hermes', 'RestockBoon'],
      ['Poseidon', 'DoubleRewardBoon'],
    ] as const) {
      before = acquireLegalTrait(before, giverKey, traitKey, 'Common');
    }
    const proper = acquireLegalTrait(before, 'Hera', 'ElementalRarityUpgradeBoon', 'Common');
    expect(proper.properUpbringingActive).toBeUndefined();
    const offer: AuthoredTraitOffer = {
      kind: 'traits',
      giverKey: 'Hera',
      options: Object.freeze([
        { traitKey: 'BoonDecayBoon', rarity: 'Common', targetTraitKey: 'ApolloWeaponBoon' },
        { traitKey: 'HeraSpecialBoon', rarity: 'Common' },
        { traitKey: 'HeraCastBoon', rarity: 'Common' },
      ]) as Extract<AuthoredTraitOffer, { kind: 'traits' }>['options'],
      selectedOptionKey: 'option1',
    };
    const evaluation = evaluateReachedTraitOffer(
      catalog,
      owner,
      'same-boundary-bridal',
      offer,
      traitFrontierState(proper),
      {},
      proper.events.length,
    );
    const recorded = recordReachedTraitOffer(catalog, evaluation, proper.events.length + 1, 'test');
    expect(recorded.history.equippedTraits.BoonDecayBoon?.rarity).toBe('Rare');
    expect(recorded.history.equippedTraits.ApolloWeaponBoon).toMatchObject({
      rarity: 'Heroic',
      level: 3,
    });
    expect(foldTraitHistoryEvents(catalog, recorded.history.events)).toEqual(recorded.history);
  });

  it('credits Bridal Glow one missing target level when Proper Upbringing promotes it', () => {
    const inactive = twoEachHistory();
    const bridal: TraitOfferEvent = {
      kind: 'traitOffer',
      owner,
      acquisitionRole: 'bridal',
      sequence: inactive.events.length + 1,
      giverKey: 'Hera',
      options: Object.freeze([
        { traitKey: 'BoonDecayBoon', rarity: 'Common' },
        { traitKey: 'DamageShareRetaliateBoon', rarity: 'Common' },
        { traitKey: 'SpawnCastDamageBoon', rarity: 'Common' },
      ]) as TraitOfferEvent['options'],
      selectedOptionKey: 'option1',
      acquisitionPoint: 'test',
      targetedAcquisitionTransition: {
        kind: 'promoteGodTraitToHeroic',
        sourceTraitKey: 'BoonDecayBoon',
        targetTraitKey: 'ApolloWeaponBoon',
        oldRarity: 'Common',
        newRarity: 'Heroic',
        levelChange: { oldLevel: 1, newLevel: 2 },
      },
    };
    const beforeActivation = foldTraitHistoryEvents(catalog, [
      ...inactive.events,
      bridal,
      levelMutation(bridal.sequence, 'ApolloWeaponBoon', 1, 2),
    ]);
    const active = acquireLegalTrait(
      beforeActivation,
      'Hera',
      'ElementalRarityUpgradeBoon',
      'Common',
    );
    expect(active.equippedTraits.BoonDecayBoon?.rarity).toBe('Rare');
    expect(active.equippedTraits.ApolloWeaponBoon).toMatchObject({ rarity: 'Heroic', level: 3 });
    expect(foldTraitHistoryEvents(catalog, active.events)).toEqual(active);
  });

  it('credits exactly the positive Bridal Glow grant delta for sequential and direct rarity mutations', () => {
    const initial = bridalHistory();
    const sequential = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      bridalRarityMutation(initial.events.length + 1, 'Common', 'Rare'),
      bridalRarityMutation(initial.events.length + 2, 'Rare', 'Epic'),
      bridalRarityMutation(initial.events.length + 3, 'Epic', 'Heroic'),
    ]);
    expect(sequential.equippedTraits.ApolloWeaponBoon).toMatchObject({
      rarity: 'Heroic',
      level: 5,
    });

    const direct = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      bridalRarityMutation(initial.events.length + 1, 'Common', 'Heroic', 'fountainRarity'),
    ]);
    expect(direct.equippedTraits.ApolloWeaponBoon).toMatchObject({
      rarity: 'Heroic',
      level: 5,
    });
    expect(foldTraitHistoryEvents(catalog, direct.events)).toEqual(direct);
  });

  it('remembers a Concave Stone Bridal Glow target for a later rarity mutation', () => {
    const before = twoEachHistory();
    const stone = {
      ...bridalAcquisitionEvent(before.events.length + 1),
      kind: 'concaveStoneSecondary' as const,
      acquisitionRole: 'concaveStoneSecondary' as const,
    };
    const history = foldTraitHistoryEvents(catalog, [
      ...before.events,
      stone,
      levelMutation(stone.sequence, 'ApolloWeaponBoon', 1, 2),
      bridalRarityMutation(stone.sequence + 1, 'Common', 'Heroic', 'fountainRarity'),
    ]);
    expect(history.equippedTraits.ApolloWeaponBoon).toMatchObject({ rarity: 'Heroic', level: 5 });
  });

  it('records the Bridal Glow target on the Bridal Glow instance through its rarity rebuilds', () => {
    const initial = bridalHistory();
    expect(initial.equippedTraits.BoonDecayBoon?.upgradedTraitKey).toBe('ApolloWeaponBoon');
    expect(initial.equippedTraits.ApolloWeaponBoon?.upgradedTraitKey).toBeUndefined();
    // The Bridal level mutation names a source but is not an Icarus slot selection.
    expect(initial.equippedTraits.BoonDecayBoon?.selectedSlotTraitKey).toBeUndefined();

    const rebuilt = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      bridalRarityMutation(initial.events.length + 1, 'Common', 'Rare'),
    ]);
    expect(rebuilt.equippedTraits.BoonDecayBoon).toMatchObject({
      rarity: 'Rare',
      upgradedTraitKey: 'ApolloWeaponBoon',
    });

    // `UpgradedTraitName` is a name; removing the target leaves it on the source.
    const targetRemoved = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      {
        kind: 'traitRemoval' as const,
        owner,
        acquisitionRole: 'purgingPoolSale',
        sequence: initial.events.length + 1,
        acquisitionPoint: 'purgingPoolSale',
        traitKey: 'ApolloWeaponBoon',
        match: 'currentTraitKey' as const,
      },
    ]);
    expect(targetRemoved.equippedTraits.BoonDecayBoon?.upgradedTraitKey).toBe('ApolloWeaponBoon');

    const sourceRemoved = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      {
        kind: 'traitRemoval' as const,
        owner,
        acquisitionRole: 'purgingPoolSale',
        sequence: initial.events.length + 1,
        acquisitionPoint: 'purgingPoolSale',
        traitKey: 'BoonDecayBoon',
        match: 'currentTraitKey' as const,
      },
    ]);
    expect(sourceRemoved.equippedTraits.BoonDecayBoon).toBeUndefined();
    expect(
      Object.values(sourceRemoved.equippedTraits).some(
        (trait) => trait.upgradedTraitKey !== undefined,
      ),
    ).toBe(false);

    const { targetedAcquisitionTransition, ...plainBridal } = bridalAcquisitionEvent(
      initial.events.length + 2,
    );
    expect(targetedAcquisitionTransition).toBeDefined();
    const reacquired = foldTraitHistoryEvents(catalog, [
      ...sourceRemoved.events,
      plainBridal,
      bridalRarityMutation(initial.events.length + 3, 'Common', 'Heroic', 'fountainRarity'),
    ]);
    expect(reacquired.equippedTraits.BoonDecayBoon).toMatchObject({ rarity: 'Heroic' });
    expect(reacquired.equippedTraits.BoonDecayBoon?.upgradedTraitKey).toBeUndefined();
    expect(reacquired.equippedTraits.ApolloWeaponBoon?.level).toBe(
      initial.equippedTraits.ApolloWeaponBoon?.level,
    );
  });

  it('does not credit rejected, repeated, missing, or replaced Bridal Glow targets', () => {
    const initial = bridalHistory();
    const rejected = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      bridalRarityMutation(initial.events.length + 1, 'Common', 'Epic'),
      bridalRarityMutation(initial.events.length + 2, 'Common', 'Heroic', 'fountainRarity'),
      bridalRarityMutation(initial.events.length + 3, 'Common', 'Heroic', 'fountainRarity'),
    ]);
    expect(rejected.equippedTraits.ApolloWeaponBoon?.level).toBe(5);

    const removed = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      {
        kind: 'traitRemoval' as const,
        owner,
        acquisitionRole: 'purgingPoolSale',
        sequence: initial.events.length + 1,
        acquisitionPoint: 'purgingPoolSale',
        traitKey: 'ApolloWeaponBoon',
        match: 'currentTraitKey' as const,
      },
      bridalRarityMutation(initial.events.length + 2, 'Common', 'Heroic', 'fountainRarity'),
    ]);
    expect(removed.equippedTraits.ApolloWeaponBoon).toBeUndefined();

    const replaced = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      {
        kind: 'traitOffer' as const,
        owner,
        acquisitionRole: 'replacement',
        sequence: initial.events.length + 1,
        giverKey: 'Hera',
        options: Object.freeze([
          { traitKey: 'HeraWeaponBoon', rarity: 'Epic' },
          { traitKey: 'HeraSpecialBoon', rarity: 'Common' },
          { traitKey: 'HeraCastBoon', rarity: 'Common' },
        ]) as TraitOfferEvent['options'],
        selectedOptionKey: 'option1',
        acquisitionPoint: 'test',
        replacementTransition: {
          slot: 'Melee',
          replacedTraitKey: 'ApolloWeaponBoon',
          oldRarity: 'Heroic',
          newTraitKey: 'HeraWeaponBoon',
          requiredRarity: 'Epic',
        },
      },
      bridalRarityMutation(initial.events.length + 2, 'Common', 'Heroic', 'fountainRarity'),
    ]);
    expect(replaced.equippedTraits.HeraWeaponBoon).toMatchObject({ rarity: 'Epic', level: 2 });

    const targetWithoutLevel = twoEachHistory();
    const noLevelTarget = foldTraitHistoryEvents(catalog, [
      ...targetWithoutLevel.events,
      {
        kind: 'traitOffer' as const,
        owner,
        acquisitionRole: 'nonLevelTarget',
        sequence: targetWithoutLevel.events.length + 1,
        giverKey: 'Artemis',
        options: Object.freeze([
          { traitKey: 'SupportingFireBoon', rarity: 'Common' },
          { traitKey: 'CritBonusBoon', rarity: 'Common' },
          { traitKey: 'DashOmegaBuffBoon', rarity: 'Common' },
        ]) as TraitOfferEvent['options'],
        selectedOptionKey: 'option1',
        acquisitionPoint: 'test',
      },
      bridalAcquisitionEvent(targetWithoutLevel.events.length + 2, 'SupportingFireBoon'),
      bridalRarityMutation(
        targetWithoutLevel.events.length + 3,
        'Common',
        'Heroic',
        'fountainRarity',
      ),
    ]);
    expect(noLevelTarget.equippedTraits.SupportingFireBoon).toMatchObject({ rarity: 'Heroic' });
    expect(noLevelTarget.equippedTraits.SupportingFireBoon?.level).toBeUndefined();
  });

  it('offers at one of each base element while inactive and activates at two of each', () => {
    const oneEach = historyFrom([
      { giverKey: 'Hera', traitKey: 'HeraWeaponBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'HeraCastBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'HeraSprintBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'HeraManaBoon', rarity: 'Common' as const },
    ]);
    expect(
      assessTraitOption(
        catalog,
        'ElementalRarityUpgradeBoon',
        traitFrontierState(oneEach),
        {},
        'Common',
      ).legal,
    ).toBe(true);
    expect(oneEach.properUpbringingActive).toBeUndefined();
    expect(activeHistory().properUpbringingActive).toBe(true);
  });

  it('activates when a later acquisition supplies the final base element', () => {
    const history = historyFrom([
      { giverKey: 'Hera', traitKey: 'HeraWeaponBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'HeraCastBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'HeraSprintBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'HeraManaBoon', rarity: 'Common' as const },
      { giverKey: 'Demeter', traitKey: 'DemeterManaBoon', rarity: 'Common' as const },
      { giverKey: 'Hestia', traitKey: 'HestiaWeaponBoon', rarity: 'Common' as const },
      { giverKey: 'Zeus', traitKey: 'ZeusWeaponBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'ElementalRarityUpgradeBoon', rarity: 'Common' as const },
      { giverKey: 'Poseidon', traitKey: 'PoseidonWeaponBoon', rarity: 'Common' as const },
    ]);
    expect(history.properUpbringingActive).toBe(true);
    expect(history.equippedTraits.PoseidonWeaponBoon?.rarity).toBe('Rare');
    expect(history.equippedTraits.ElementalRarityUpgradeBoon?.rarity).toBe('Rare');
  });

  it.each(['Common', 'Rare', 'Epic'] as const)(
    'assigns active Proper Upbringing Rare without rewriting its %s offer',
    (rarity) => {
      const history = acquireLegalTrait(
        twoEachHistory(),
        'Hera',
        'ElementalRarityUpgradeBoon',
        rarity,
      );
      expect(history.properUpbringingActive).toBe(true);
      expect(history.equippedTraits.ElementalRarityUpgradeBoon?.rarity).toBe('Rare');
      const offer = history.events.at(-1);
      expect(offer?.kind === 'traitOffer' ? offer.options[0]?.rarity : undefined).toBe(rarity);
      expect(foldTraitHistoryEvents(catalog, history.events)).toEqual(history);
    },
  );

  it('promotes every eligible boon-rarity Common independently of core-god status', () => {
    const history = historyFrom([
      ...elementPairs.map(([traitKey, giverKey]) => ({
        giverKey,
        traitKey,
        rarity: 'Common' as const,
      })),
      { giverKey: 'Hermes', traitKey: 'HermesWeaponBoon', rarity: 'Common' as const },
      { giverKey: 'Artemis', traitKey: 'SupportingFireBoon', rarity: 'Common' as const },
      { giverKey: 'Athena', traitKey: 'InvulnerabilityDashBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'ElementalRarityUpgradeBoon', rarity: 'Common' as const },
    ]);
    expect(history.equippedTraits.HeraWeaponBoon?.rarity).toBe('Rare');
    expect(history.equippedTraits.HermesWeaponBoon?.rarity).toBe('Rare');
    expect(history.equippedTraits.SupportingFireBoon?.rarity).toBe('Rare');
    expect(history.equippedTraits.InvulnerabilityDashBoon?.rarity).toBe('Rare');
    expect(history.equippedTraits.ElementalRarityUpgradeBoon?.rarity).toBe('Rare');
    expect(history.godBoonRarityCounts.Common ?? 0).toBe(0);
    expect(history.godBoonRarityCounts.Rare).toBe(11);
    expect(history.equippedTraits.HeraWeaponBoon).not.toBe(
      historyFrom([{ giverKey: 'Hera', traitKey: 'HeraWeaponBoon', rarity: 'Common' as const }])
        .equippedTraits.HeraWeaponBoon,
    );
    expect(foldTraitHistoryEvents(catalog, history.events)).toEqual(history);
  });

  it('does not promote fixed or excluded domains', () => {
    const history = activeHistory();
    const withFixed = historyFrom([
      ...elementPairs.map(([traitKey, giverKey]) => ({
        giverKey,
        traitKey,
        rarity: 'Common' as const,
      })),
      { giverKey: 'Demeter', traitKey: 'ElementalDamageBoon', rarity: 'Common' as const },
      { giverKey: 'Hera', traitKey: 'ElementalRarityUpgradeBoon', rarity: 'Common' as const },
    ]);
    expect(withFixed.equippedTraits.ElementalDamageBoon?.rarity).toBe('Common');
    expect(history.equippedTraits.ApolloWeaponBoon?.rarity).toBe('Rare');
    expect(history.properUpbringingActive).toBe(true);
  });

  it('keeps ordinary rows individually repairable while the screen owns rarity feasibility', () => {
    const history = activeHistory();
    const apolloContext = {
      resolvedProviderKey: 'Apollo',
      boonRarityFacts: boonRarityFactsForOffer(catalog, traitFrontierState(history), {
        resolvedProviderKey: 'Apollo',
      })!,
    };
    expect(
      assessTraitOption(
        catalog,
        'ApolloManaBoon',
        traitFrontierState(history),
        apolloContext,
        'Common',
      ).findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    expect(
      assessTraitOption(
        catalog,
        'ApolloManaBoon',
        traitFrontierState(history),
        apolloContext,
        'Rare',
      ).findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    expect(
      assessTraitOption(
        catalog,
        'ApolloManaBoon',
        traitFrontierState(history),
        apolloContext,
        'Epic',
      ).findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    const hermesContext = {
      resolvedProviderKey: 'Hermes',
      boonRarityFacts: boonRarityFactsForOffer(catalog, traitFrontierState(history), {
        resolvedProviderKey: 'Hermes',
      })!,
    };
    expect(
      assessTraitOption(
        catalog,
        'HermesCastDiscountBoon',
        traitFrontierState(history),
        hermesContext,
        'Common',
      ).findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    expect(
      assessTraitOption(catalog, 'ElementalDamageBoon', traitFrontierState(history), {}, 'Common')
        .findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    expect(
      assessTraitOption(catalog, 'AllElementalBoon', traitFrontierState(history), {}, 'Legendary')
        .findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    const valid = traitOfferStartingOutcome(
      catalog,
      'Apollo',
      traitFrontierState(history),
      apolloContext,
    );
    if (valid?.kind !== 'traits') throw new Error('expected a valid Apollo screen');
    const allCommon = Object.freeze({
      ...valid,
      options: valid.options.map((option) =>
        option.rarity === undefined ? option : { ...option, rarity: 'Common' as const },
      ) as unknown as typeof valid.options,
    });
    expect(
      evaluateReachedTraitOffer(
        catalog,
        owner,
        'proper-screen',
        allCommon,
        traitFrontierState(history),
        apolloContext,
        1,
      ).generation,
    ).toMatchObject({ legal: false, findings: [{ code: 'traitOfferGenerationUnavailable' }] });
    expect(
      evaluateReachedTraitOffer(
        catalog,
        owner,
        'proper-screen',
        valid,
        traitFrontierState(history),
        apolloContext,
        1,
      ).generation,
    ).toMatchObject({ legal: true });
  });

  it('uses source-aware rarity ledgers for shop-aware NPC trait offers', () => {
    const history = activeHistory();
    const factsFor = (giverKey: string) =>
      boonRarityFactsForOffer(catalog, traitFrontierState(history), {
        resolvedProviderKey: giverKey,
      });

    expect(factsFor('Artemis')).toMatchObject({
      providerBase: catalog.boonRarityBases.olympian,
      rollOrder: ['Common', 'Rare', 'Epic'],
      contributions: [{ additive: { Rare: 1 } }],
    });
    expect(factsFor('Athena')).toMatchObject({
      providerBase: catalog.boonRarityBases.olympian,
      rollOrder: ['Common', 'Rare', 'Epic', 'Heroic'],
      contributions: [{ additive: { Rare: 1 } }],
    });
    expect(factsFor('Dionysus')).toMatchObject({
      providerBase: catalog.boonRarityBases.olympian,
      rollOrder: catalog.boonRarityRollOrder,
      contributions: [{ additive: { Rare: 1 } }],
    });
    expect(factsFor('Hermes')).toMatchObject({
      providerBase: catalog.boonRarityBases.hermes,
      rollOrder: catalog.boonRarityRollOrder,
      contributions: [{ additive: { Rare: 1 } }],
    });
    expect(factsFor('Hades')).toBeUndefined();
  });

  it('keeps a Q-style Common row repairable before Proper Upbringing activates', () => {
    const history = twoEachHistory();
    const context = {
      resolvedProviderKey: 'Hera',
      boonRarityFacts: boonRarityFactsForOffer(catalog, traitFrontierState(history), {
        resolvedProviderKey: 'Hera',
        boonRarityRoomOverride: { Rare: 1, Epic: 0.7, Duo: 0.2, Legendary: 0.2 },
      })!,
    };
    expect(history.properUpbringingActive).toBeUndefined();
    expect(
      assessTraitOption(
        catalog,
        'ElementalRarityUpgradeBoon',
        traitFrontierState(history),
        context,
        'Common',
      ).findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    expect(
      assessTraitOption(
        catalog,
        'ElementalRarityUpgradeBoon',
        traitFrontierState(history),
        context,
        'Rare',
      ).findings,
    ).not.toContainEqual(expect.objectContaining({ code: 'rarityRollUnavailable' }));
    const valid = traitOfferStartingOutcome(catalog, 'Hera', traitFrontierState(history), context);
    if (valid?.kind !== 'traits') throw new Error('expected a valid Q-style Hera screen');
    const allCommon = Object.freeze({
      ...valid,
      options: valid.options.map((option) =>
        option.rarity === undefined ? option : { ...option, rarity: 'Common' as const },
      ) as unknown as typeof valid.options,
    });
    expect(
      evaluateReachedTraitOffer(
        catalog,
        owner,
        'q-screen',
        allCommon,
        traitFrontierState(history),
        context,
        1,
      ).generation,
    ).toMatchObject({ legal: false, findings: [{ code: 'traitOfferGenerationUnavailable' }] });
  });

  it('derives real active rank-III and Lapis rank-IV Arcana contributions at an offer frontier', () => {
    const loadout = createDefaultRouteLoadout(catalog);
    const active = createArcanaFearState(catalog, {
      ...loadout,
      manualArcanaKeys: ['RarityBoost'],
    });
    const rankIII = boonRarityFactsForOffer(
      catalog,
      traitFrontierState(createTraitHistoryState(), { arcanaFear: active }),
      { resolvedProviderKey: 'Apollo' },
    );
    expect(rankIII?.contributions).toContainEqual({
      additive: { Rare: 0.5 },
      multiplicative: { Legendary: 1.5 },
    });
    const promoted = promoteArcana(catalog, active, ['RarityBoost'], {
      owner,
      sequence: 1,
    });
    if (!promoted.legal) throw new Error('Lapis promotion must be legal');
    const rankIV = boonRarityFactsForOffer(
      catalog,
      traitFrontierState(createTraitHistoryState(), { arcanaFear: promoted.state }),
      { resolvedProviderKey: 'Apollo' },
    );
    expect(rankIV?.contributions).toContainEqual({
      additive: { Rare: 0.6 },
      multiplicative: { Legendary: 1.6 },
    });
  });

  it('reactivates for a Common acquired while inactive and replays independently', () => {
    const inactive = twoEachHistory();
    const events = [...inactive.events];
    const withoutSource = foldTraitHistoryEvents(catalog, [
      ...events,
      ...historyFrom([
        { giverKey: 'Hera', traitKey: 'ElementalRarityUpgradeBoon', rarity: 'Common' as const },
      ]).events,
    ]);
    expect(withoutSource.properUpbringingActive).toBe(true);
    const replay = foldTraitHistoryEvents(catalog, events);
    expect(replay.properUpbringingActive).toBeUndefined();
    expect(replay.equippedTraits.ApolloWeaponBoon?.rarity).toBe('Common');
    expect(foldTraitHistoryEvents(catalog, withoutSource.events)).toEqual(withoutSource);
  });

  it('removes only the future floor on deactivation and promotes a Common on reactivation', () => {
    const activated = activeHistory();
    const hymnState = traitFrontierState(activated, { stygianWell: { hymnUses: 1 } });
    const replacementContext = {
      replacementRollChance: 1,
      resolvedProviderKey: 'Hera',
      boonRarityFacts: boonRarityFactsForOffer(catalog, hymnState, {
        resolvedProviderKey: 'Hera',
        replacementRollChance: 1,
      })!,
    };
    const draft = traitOfferStartingOutcome(catalog, 'Hera', hymnState, replacementContext);
    if (draft?.kind !== 'traits') throw new Error('expected a source-valid Hera replacement draft');
    const replacementIndex = draft.options.findIndex(
      (option) =>
        assessTraitOption(catalog, option.traitKey, hymnState, replacementContext, option.rarity)
          .replacementTransition?.replacedTraitKey === 'ApolloWeaponBoon',
    );
    if (replacementIndex < 0) throw new Error('expected a Hera Melee replacement row');
    const selectedOptionKey = TRAIT_OPTION_KEYS[replacementIndex]!;
    const evaluation = evaluateReachedTraitOffer(
      catalog,
      owner,
      'proper-deactivation',
      { ...draft, selectedOptionKey },
      hymnState,
      replacementContext,
      activated.events.length + 1,
    );
    const recorded = recordReachedTraitOffer(
      catalog,
      evaluation,
      activated.events.length + 1,
      'test',
    );
    if (recorded.event === undefined) throw new Error('expected a settled Hera replacement');
    const deactivated = recorded.history;
    expect(deactivated.properUpbringingActive).toBeUndefined();
    expect(deactivated.equippedTraits.HermesWeaponBoon?.rarity).toBe('Rare');
    expect(deactivated.equippedTraits.ElementalRarityUpgradeBoon?.rarity).toBe('Rare');
    expect(deactivated.equippedTraits.ApolloWeaponBoon).toBeUndefined();
    expect(deactivated.equippedTraits.HeraWeaponBoon?.rarity).toBe('Epic');
    const replacementEvent = deactivated.events.at(-1);
    expect(
      replacementEvent?.kind === 'traitOffer' ? replacementEvent.replacementTransition : undefined,
    ).toMatchObject({
      slot: 'Melee',
      replacedTraitKey: 'ApolloWeaponBoon',
      oldRarity: 'Rare',
      newTraitKey: 'HeraWeaponBoon',
      requiredRarity: 'Epic',
      levelBonus: 2,
    });
    const reactivated = acquireLegalTrait(deactivated, 'Hermes', 'SlowProjectileBoon', 'Common');
    expect(reactivated.properUpbringingActive).toBe(true);
    expect(reactivated.equippedTraits.SlowProjectileBoon?.rarity).toBe('Rare');
    expect(reactivated.equippedTraits.ElementalRarityUpgradeBoon?.rarity).toBe('Rare');
    expect(reactivated.equippedTraits.HeraWeaponBoon?.rarity).toBe('Epic');
  });

  it('keeps replacement rarity and replacement shortage floor-aware', () => {
    const history = activeHistory();
    const replacement = assessTraitOption(
      catalog,
      'HeraWeaponBoon',
      traitFrontierState(history),
      { resolvedProviderKey: 'Hera' },
      'Epic',
    );
    expect(replacement.findings).not.toContainEqual(
      expect.objectContaining({ code: 'rarityRollUnavailable' }),
    );
    expect(replacement.replacementTransition?.requiredRarity).toBe('Epic');
    const common = assessTraitOption(
      catalog,
      'HeraSpecialBoon',
      traitFrontierState(history),
      {
        resolvedProviderKey: 'Hera',
        boonRarityFacts: boonRarityFactsForOffer(catalog, traitFrontierState(history), {
          resolvedProviderKey: 'Hera',
        })!,
      },
      'Common',
    );
    expect(common.findings).not.toContainEqual(
      expect.objectContaining({ code: 'rarityRollUnavailable' }),
    );
  });

  it('does not activate or promote from an invalid/unselected offer and keeps replay branch-local', () => {
    const initial = twoEachHistory();
    const source = historyFrom([
      { giverKey: 'Hera', traitKey: 'ElementalRarityUpgradeBoon', rarity: 'Common' as const },
    ]).events[0]!;
    const dormant = foldTraitHistoryEvents(catalog, initial.events);
    expect(dormant.properUpbringingActive).toBeUndefined();
    const invalidOffer = evaluateReachedTraitOffer(
      catalog,
      owner,
      'proper-invalid',
      {
        kind: 'traits',
        giverKey: 'Hera',
        options: [
          { traitKey: 'ElementalRarityUpgradeBoon', rarity: 'Common' },
          { traitKey: 'HeraWeaponBoon', rarity: 'Common' },
          { traitKey: 'HeraSpecialBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
      traitFrontierState(initial),
      {},
      9,
    );
    expect(recordReachedTraitOffer(catalog, invalidOffer, 9, 'test').event).toBeUndefined();
    const branchA = foldTraitHistoryEvents(catalog, [
      ...initial.events,
      { ...source, sequence: 9 },
    ]);
    const branchB = foldTraitHistoryEvents(catalog, initial.events);
    expect(branchA.properUpbringingActive).toBe(true);
    expect(branchB.properUpbringingActive).toBeUndefined();
    expect(foldTraitHistoryEvents(catalog, [...branchA.events])).toEqual(branchA);
  });
});
