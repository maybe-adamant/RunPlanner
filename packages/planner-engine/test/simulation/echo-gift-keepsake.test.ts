import { ordinaryRoutePosition } from '../support/route-position';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { collectTestRequiredItems, settleTestEdit } from '@run-planner/test-fixtures/shared';
import {
  applyProjectCommand,
  applyProjectHistoryCommand,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createEchoKeepsakeReplayAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createKeepsakeEquipResultAddress,
  createOccurrenceId,
  createOccurrenceAddress,
  createPostbossKeepsakeSelectionAddress,
  createProjectHistory,
  createRouteStartKeepsakeSelectionAddress,
  createTraitOfferAddress,
  createDefaultAuthoredHexTree,
  decodeProjectDocument,
  encodeProjectDocument,
  redoProjectHistory,
  undoProjectHistory,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  simulateProject,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import {
  createGoldenFGHProject,
  createGoldenFGHIProject,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';

function evaluatedProject(project: ReturnType<typeof createGoldenFGHProject>) {
  return simulateProject(catalog, project);
}

function assembledProject(project: ReturnType<typeof createGoldenFGHProject>) {
  return simulateProjectAssembly(catalog, project);
}

import { createArcanaFearState } from '../../src/simulation/arcana-fear';
import { evaluateKeepsakeEquipResultCandidate } from '../../src/simulation/candidates/keepsake-equip-result';
import {
  advanceExperimentalHammers,
  assessExperimentalHammerEquipResult,
  consumeFigurine,
} from '../../src/simulation/keepsakes/trait-effects';
import {
  applyKeepsakeReplacement,
  createKeepsakeState,
  keepsakeSelectionUnavailableReason,
  type KeepsakeState,
} from '../../src/simulation/keepsakes/state';
import { evaluateBiomeRewardsAssemblyInternal } from '../../src/simulation/rewards/biome';
import { settleEncounterTraitOffer } from '../../src/simulation/rewards/trait-settlement/coordinator';
import { type RewardBranchState } from '../../src/simulation/rewards/branch-primitives';
import {
  assessTraitOption,
  attachTraitHistory,
  createTraitHistoryState,
  foldTraitHistoryEvents,
  type TraitHistoryEvent,
  type TraitHistoryState,
} from '../../src/simulation/traits';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import { installHexTree } from '../../src/simulation/hex-progress';
import { resolveRoutePosition } from '../../src/authored-project/route-context';
import { traitFrontierState } from '../support/simulation-state';

const giftTraitKey = 'EchoRepeatKeepsakeBoon';
const sash = 'ArmorGainKeepsake';
const giftIdentity = 'echo-gift-1';
const giftOwner = createEncounterPhaseAddress(
  createBiomeAddress('Underworld', 'H'),
  { kind: 'occurrence', occurrenceId: createOccurrenceId('echo-gift-test') },
  'Encounter',
);
const replayOwner = createEchoKeepsakeReplayAddress(createBiomeAddress('Underworld', 'G'));

function route() {
  const project = createGoldenFGHProject();
  const value = project.route;
  if (value === undefined) throw new Error('missing Underworld route');
  return { project, value };
}

function evaluatedG() {
  const { project } = route();
  const value = evaluatedProject(project).route?.biomes.find(
    (candidate) => candidate.biomeKey === 'G',
  );
  if (value?.authoring !== 'complete' || value.validity !== 'valid')
    throw new Error('expected valid G fixture');
  return value;
}

function giftEvent(
  capturedKeepsakeKey: string,
  sequence = 0,
): Extract<TraitHistoryEvent, { readonly kind: 'traitOffer' }> {
  return Object.freeze({
    kind: 'traitOffer',
    owner: giftOwner,
    acquisitionRole: 'selection',
    sequence,
    giverKey: 'Echo',
    options: Object.freeze([{ traitKey: giftTraitKey }] as const),
    selectedOptionKey: 'option1',
    acquisitionPoint: 'encounterCompleted',
    acquisitionIdentity: giftIdentity,
    echoRepeatedKeepsakeKey: capturedKeepsakeKey,
  });
}

function giftHistory(
  capturedKeepsakeKey: string,
  prefix: readonly TraitHistoryEvent[] = [],
): TraitHistoryState {
  const priorBiomeEvents = prefix.map((event, index) =>
    Object.freeze({ ...event, sequence: index - prefix.length - 1 }),
  );
  return foldTraitHistoryEvents(catalog, [...priorBiomeEvents, giftEvent(capturedKeepsakeKey, -1)]);
}

function retainedKeepsakeState(
  capturedKeepsakeKey: string,
  currentKeepsakeKey = capturedKeepsakeKey,
): KeepsakeState {
  const { value } = route();
  const arcanaFear = createArcanaFearState(catalog, value.loadout);
  const captured = createKeepsakeState(catalog, capturedKeepsakeKey, arcanaFear);
  return currentKeepsakeKey === capturedKeepsakeKey
    ? captured
    : Object.freeze({
        ...captured,
        currentKey: currentKeepsakeKey,
        history: Object.freeze([
          ...captured.history,
          Object.freeze({
            key: currentKeepsakeKey,
            kind: 'replace' as const,
            biomeNumber: (captured.history.at(-1)?.biomeNumber ?? 0) + 1,
          }),
        ]),
        removedKeys: Object.freeze([...captured.removedKeys, capturedKeepsakeKey]),
      });
}

function branchWithGift(
  capturedKeepsakeKey: string,
  currentKeepsakeKey = capturedKeepsakeKey,
  options: {
    readonly history?: TraitHistoryState;
    readonly keepsakes?: KeepsakeState;
  } = {},
): RewardBranchState {
  const base = initializeTestRewardBranch();
  const traitHistory = options.history ?? giftHistory(capturedKeepsakeKey);
  return Object.freeze({
    ...base,
    state: Object.freeze({
      ...base.state,
      rewardHistory: attachTraitHistory(base.state.rewardHistory, traitHistory),
      traitHistory: traitHistory,
      keepsakes:
        options.keepsakes ?? retainedKeepsakeState(capturedKeepsakeKey, currentKeepsakeKey),
    }),
  });
}

function replayBiome(
  branches: NonNullable<Parameters<typeof evaluateBiomeRewardsAssemblyInternal>[5]>,
  experimentalHammer?:
    { readonly kind: 'selected'; readonly traitKey: string } | { readonly kind: 'exhausted' },
  staleEmbryo?: {
    readonly blessingKey: string;
    readonly blessingValues: Readonly<Record<string, number>>;
  },
  transcendentEmbryo?: {
    readonly blessingKey: string;
    readonly blessingValues: Readonly<Record<string, number>>;
  },
) {
  const evaluated = evaluatedG();
  return evaluateBiomeRewardsAssemblyInternal(
    catalog,
    {
      ...evaluated.snapshot,
      ...(experimentalHammer === undefined && transcendentEmbryo === undefined
        ? {}
        : {
            echoKeepsakeReplayResults: {
              ...(experimentalHammer === undefined ? {} : { experimentalHammer }),
              ...(staleEmbryo === undefined ? {} : { transcendentEmbryo: staleEmbryo }),
              ...(transcendentEmbryo === undefined ? {} : { transcendentEmbryo }),
            },
          }),
    },
    {
      ...evaluated.history,
      events: Object.freeze([]),
      rooms: Object.freeze([]),
    },
    resolveRoutePosition(catalog, route().value, 'G'),
    route().value.loadout,
    branches,
    undefined,
    undefined,
  );
}

function replayBiomeAt(
  biomeKey: 'I' | 'Q',
  branches: NonNullable<Parameters<typeof evaluateBiomeRewardsAssemblyInternal>[5]>,
) {
  const evaluated = evaluatedG();
  return evaluateBiomeRewardsAssemblyInternal(
    catalog,
    { ...evaluated.snapshot, biomeKey },
    { ...evaluated.history, biomeKey, events: Object.freeze([]), rooms: Object.freeze([]) },
    ordinaryRoutePosition(catalog, biomeKey === 'I' ? 'Underworld' : 'Surface', biomeKey),
    route().value.loadout,
    branches,
    undefined,
    undefined,
  );
}

function hammerEvent(
  traitKey: string,
  sequence: number,
  acquisitionIdentity = `hammer-${sequence}`,
): Extract<TraitHistoryEvent, { readonly kind: 'traitOffer' }> {
  const giverKey = catalog.traitGivers.values.find((giver) =>
    giver.traitKeys.includes(traitKey),
  )?.key;
  if (giverKey === undefined) throw new Error(`missing giver for ${traitKey}`);
  return Object.freeze({
    kind: 'traitOffer',
    owner: giftOwner,
    acquisitionRole: 'experimentalHammer',
    sequence,
    giverKey,
    options: Object.freeze([{ traitKey }] as const),
    selectedOptionKey: 'option1',
    acquisitionPoint: 'keepsakeEquip',
    acquisitionIdentity,
  });
}

function saturatedGiftHammerHistory(): TraitHistoryState {
  const { value } = route();
  const compatible = catalog.traits.values.filter(
    (trait) =>
      trait.hammerCompatibility?.weaponKey === value.loadout.weaponKey &&
      trait.hammerCompatibility.aspectKeys.includes(value.loadout.aspectKey ?? ''),
  );
  return giftHistory(
    'TempHammerKeepsake',
    compatible.map((trait, index) => hammerEvent(trait.key, index)),
  );
}

describe('Echo Gift Gift Gift', () => {
  it('adds the linked God Sent pair once when Gift replays its captured Olympian keepsake', () => {
    const beforeReplay = installHexTree(
      catalog,
      branchWithGift('ForceZeusBoonKeepsake', 'ManaOverTimeRefundKeepsake', {
        keepsakes: retainedKeepsakeState('ManaOverTimeRefundKeepsake'),
      }),
      'SpellPolymorphTrait',
      createDefaultAuthoredHexTree(catalog, 'SpellPolymorphTrait'),
    );
    expect(beforeReplay.state.hexProgress.godSentAdded).toBe(false);
    const afterReplay = replayBiome(beforeReplay).simulation.frontier!;
    expect(afterReplay.state.hexProgress.godSentAdded).toBe(true);
  });
  it('owns the exact four source exclusions while every other keepsake remains capturable', () => {
    const excluded = new Set([
      'AthenaEncounterKeepsake',
      'HadesAndPersephoneKeepsake',
      'EscalatingKeepsake',
      'FountainRarityKeepsake',
    ]);
    const history = createTraitHistoryState();
    for (const keepsake of catalog.keepsakes.values) {
      const assessment = assessTraitOption(
        catalog,
        giftTraitKey,
        traitFrontierState(history, {
          keepsakes: createKeepsakeState(catalog, keepsake.key),
        }),
        {},
      );
      expect(
        assessment.findings.some(
          (finding) => finding.code === 'offerContext' && finding.detail === 'echoKeepsakeExcluded',
        ),
        keepsake.key,
      ).toBe(excluded.has(keepsake.key));
    }
  });

  it('captures the acquisition-time key and never retargets after a rack change', () => {
    const base = initializeTestRewardBranch();
    const branch = Object.freeze({
      ...base,
      state: Object.freeze({
        ...base.state,
        keepsakes: createKeepsakeState(catalog, 'GoldifyKeepsake', base.state.arcanaFear),
      }),
    });
    const result = settleEncounterTraitOffer(
      catalog,
      branch,
      giftOwner,
      {
        kind: 'traits',
        giverKey: 'Echo',
        options: Object.freeze([
          { traitKey: giftTraitKey },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'DiminishingHealthAndManaBoon' },
        ]),
        selectedOptionKey: 'option1',
        rarificationActions: Object.freeze([]),
      },
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits[giftTraitKey]).toMatchObject({
      echoRepeatedKeepsakeKey: 'GoldifyKeepsake',
      echoKeepsakeReplayCount: 0,
    });
    if (result.branch.state.traitHistory === undefined)
      throw new Error('Gift acquisition did not publish history');
    const swapped = branchWithGift('GoldifyKeepsake', 'RarifyKeepsake', {
      history: result.branch.state.traitHistory,
      keepsakes: {
        ...result.branch.state.keepsakes,
        currentKey: 'RarifyKeepsake',
        history: Object.freeze([
          ...result.branch.state.keepsakes.history,
          {
            key: 'RarifyKeepsake',
            kind: 'replace' as const,
            biomeNumber: (result.branch.state.keepsakes.history.at(-1)?.biomeNumber ?? 0) + 1,
          },
        ]),
      },
    });
    const replayed = replayBiome(swapped).simulation.frontier!;
    expect(replayed.state.keepsakes.timePiece?.remainingCharges).toBe(6);
    expect(replayed.state.keepsakes.callingCard).toBeUndefined();
    expect(replayed.state.traitHistory?.equippedTraits[giftTraitKey]?.echoRepeatedKeepsakeKey).toBe(
      'GoldifyKeepsake',
    );
  });

  it.each([0, 2])(
    'applies Fig Leaf max(existing, 1) once from an existing count of %i',
    (remainingUses) => {
      const keepsakes = retainedKeepsakeState('SkipEncounterKeepsake', 'BonusMoneyKeepsake');
      const initial = branchWithGift('SkipEncounterKeepsake', 'BonusMoneyKeepsake', {
        keepsakes: {
          ...keepsakes,
          figLeaf: { remainingUses, activatedThisBiome: true },
        },
      });
      const once = replayBiome(initial).simulation.frontier!;
      expect(once.state.keepsakes.figLeaf).toEqual({
        remainingUses: Math.max(remainingUses, 1),
        activatedThisBiome: false,
      });
      expect(once.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
        1,
      );
      const twice = replayBiome(once).simulation.frontier!;
      expect(twice.state.keepsakes.figLeaf?.remainingUses).toBe(Math.max(remainingUses, 1));
      expect(twice.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
        1,
      );
    },
  );

  it.each([
    ['RarifyKeepsake', 'callingCard', 6],
    ['GoldifyKeepsake', 'timePiece', 4],
  ] as const)('adds rank-I %s charges at every succeeding biome start', (key, ledger, initial) => {
    const first = replayBiome(branchWithGift(key)).simulation.frontier!;
    expect(first.state.keepsakes[ledger]?.remainingCharges).toBe(initial + 2);
    expect(first.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(1);
    const second = replayBiome(first).simulation.frontier!;
    expect(second.state.keepsakes[ledger]?.remainingCharges).toBe(initial + 4);
    expect(second.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
      2,
    );
  });

  it.each(['I', 'Q'] as const)(
    'replays Moon Beam in the %s start room with its ordinary Talent priority',
    (biomeKey) => {
      const branch = branchWithGift('SpellTalentKeepsake', 'GoldifyKeepsake');
      const afterSpell = Object.freeze({
        ...branch,
        state: Object.freeze({
          ...branch.state,
          rewardHistory: Object.freeze({
            ...branch.state.rewardHistory,
            useRecord: Object.freeze({ ...branch.state.rewardHistory.useRecord, SpellDrop: 1 }),
          }),
        }),
      });
      const replayed = replayBiomeAt(biomeKey, afterSpell).simulation.frontier!;
      expect(replayed.state.hexProgress.bankedPathPoints).toBe(3);
      expect(replayed.state.rewardPriorities).toEqual(['TalentDrop']);
      expect(
        replayed.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount,
      ).toBe(1);
    },
  );

  it('defers Moon Beam Gift while ordinary Moon Beam remains equipped, then replays once at Common', () => {
    const ordinary = branchWithGift('SpellTalentKeepsake');
    const deferred = replayBiome(ordinary).simulation.frontier!;
    expect(deferred.state.hexProgress).toEqual({ bankedPathPoints: 0, investedNodeKeys: [] });
    expect(deferred.state.rewardPriorities).toEqual([]);
    expect(deferred.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
      0,
    );

    const unequipped = branchWithGift('SpellTalentKeepsake', 'GoldifyKeepsake', {
      keepsakes: retainedKeepsakeState('SpellTalentKeepsake', 'GoldifyKeepsake'),
    });
    const replayed = replayBiome(unequipped).simulation.frontier!;
    expect(replayed.state.hexProgress).toEqual({ bankedPathPoints: 3, investedNodeKeys: [] });
    expect(replayed.state.rewardPriorities).toEqual(['SpellDrop']);
    expect(replayed.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
      1,
    );

    const later = replayBiome(replayed).simulation.frontier!;
    expect(later.state.hexProgress).toEqual(replayed.state.hexProgress);
    expect(later.state.rewardPriorities).toEqual(replayed.state.rewardPriorities);
    expect(later.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(1);
  });

  it('replays a Common Lion Fang once no Fang is held, and not again while it remains', () => {
    const fang = 'DecayingBoostKeepsake';
    const replayCount = (branch: { readonly state: RewardBranchState['state'] }) =>
      branch.state.traitHistory.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount;
    const held = replayBiome(branchWithGift(fang)).simulation.frontier!;
    expect(replayCount(held)).toBe(0);
    expect(held.state.keepsakes.lionFang).toMatchObject({ origin: 'ordinary' });

    const arcanaFear = createArcanaFearState(catalog, route().value.loadout);
    const swapped = applyKeepsakeReplacement(
      catalog,
      createKeepsakeState(catalog, fang, arcanaFear),
      'GoldifyKeepsake',
      arcanaFear,
    );
    expect(swapped.lionFang).toBeUndefined();
    const replayed = replayBiome(branchWithGift(fang, 'GoldifyKeepsake', { keepsakes: swapped }))
      .simulation.frontier!;
    expect(replayCount(replayed)).toBe(1);
    expect(replayed.state.keepsakes.lionFang).toMatchObject({ origin: 'echo' });
    expect(replayed.state.keepsakes.lionFang!.multiplier).toBeLessThanOrEqual(1.3);

    const later = replayBiome(replayed).simulation.frontier!;
    expect(replayCount(later)).toBe(1);
    expect(later.state.keepsakes.lionFang?.origin).toBe('echo');
  });

  it('replays a Common Silken Sash at 30 once no Sash is held, and holds it unslotted', () => {
    const replayCount = (branch: { readonly state: RewardBranchState['state'] }) =>
      branch.state.traitHistory.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount;
    const held = replayBiome(branchWithGift(sash)).simulation.frontier!;
    expect(replayCount(held)).toBe(0);
    expect(held.state.keepsakes.silkenSash).toMatchObject({ origin: 'ordinary' });

    const arcanaFear = createArcanaFearState(catalog, route().value.loadout);
    const swapped = applyKeepsakeReplacement(
      catalog,
      createKeepsakeState(catalog, sash, arcanaFear),
      'GoldifyKeepsake',
      arcanaFear,
    );
    const replayed = replayBiome(branchWithGift(sash, 'GoldifyKeepsake', { keepsakes: swapped }))
      .simulation.frontier!;
    expect(replayCount(replayed)).toBe(1);
    expect(replayed.state.keepsakes.silkenSash).toEqual({
      origin: 'echo',
      rank: 'Common',
      currentArmor: 30,
    });
    expect(replayBiome(replayed).simulation.frontier!.state.keepsakes.silkenSash).toEqual(
      replayed.state.keepsakes.silkenSash,
    );
  });

  it('retains an eligible effect-neutral capture without inventing a replay mutation', () => {
    const result = replayBiome(branchWithGift('ManaOverTimeRefundKeepsake')).simulation.frontier!;
    expect(result.state.keepsakes.currentKey).toBe('ManaOverTimeRefundKeepsake');
    expect(result.state.traitHistory?.equippedTraits[giftTraitKey]).toMatchObject({
      echoRepeatedKeepsakeKey: 'ManaOverTimeRefundKeepsake',
      echoKeepsakeReplayCount: 0,
    });
  });

  describe('records the Common copy only when the captured keepsake is not held', () => {
    const replayed = (captured: string, current: string) =>
      replayBiome(branchWithGift(captured, current)).simulation.frontier!;

    it.each(['ReincarnationKeepsake', 'BonusMoneyKeepsake', 'SkipEncounterKeepsake'])(
      'copies %s once after a swap and never while it is held',
      (captured) => {
        expect(replayed(captured, captured).state.keepsakes.echoCopyKey).toBeUndefined();
        expect(
          replayed(captured, captured).state.traitHistory.equippedTraits[giftTraitKey]
            ?.echoKeepsakeReplayCount,
        ).toBe(0);
        const once = replayed(captured, 'BlockDeathKeepsake');
        expect(once.state.keepsakes.echoCopyKey).toBe(captured);
        const twice = replayBiome(once).simulation.frontier!;
        expect(twice.state.traitHistory.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
          1,
        );
      },
    );

    it.each([
      ['RarifyKeepsake', 'callingCard'],
      ['GoldifyKeepsake', 'timePiece'],
    ] as const)('adds %s charges without a copy while it is held', (key, ledger) => {
      const held = replayed(key, key);
      expect(held.state.keepsakes.echoCopyKey).toBeUndefined();
      expect(held.state.keepsakes[ledger]?.remainingCharges).toBeGreaterThan(0);
      expect(replayed(key, 'BlockDeathKeepsake').state.keepsakes.echoCopyKey).toBe(key);
    });
  });

  it('keeps a rack from picking the keepsake Echo holds as a copy, since the swap blocked it', () => {
    const captured = 'ReincarnationKeepsake';
    const arcanaFear = createArcanaFearState(catalog, route().value.loadout);
    const swapped = applyKeepsakeReplacement(
      catalog,
      createKeepsakeState(catalog, captured, arcanaFear),
      'BlockDeathKeepsake',
      arcanaFear,
    );
    const copied = replayBiome(
      branchWithGift(captured, 'BlockDeathKeepsake', { keepsakes: swapped }),
    ).simulation.frontier!.state.keepsakes;
    expect(copied.echoCopyKey).toBe(captured);
    expect(keepsakeSelectionUnavailableReason(catalog, copied, captured)).toBe('removed');
  });

  describe('pays a captured Gold Purse at every biome start from the one held', () => {
    const purseGold = (replay: ReturnType<typeof replayBiome>) =>
      replay.simulation.goldEvents.flatMap((event) =>
        event.kind === 'gain' && event.context?.gain.kind === 'keepsakeGold'
          ? [event.context.gain.gold]
          : [],
      );

    it('pays the Common copy when it is made and again while it is held', () => {
      const first = replayBiome(branchWithGift('BonusMoneyKeepsake', 'BlockDeathKeepsake'));
      expect(first.simulation.goldEvents).toContainEqual(
        expect.objectContaining({
          kind: 'gain',
          context: {
            gain: { kind: 'keepsakeGold', gold: 100 },
            multipliers: { moneyMultiplier: 1, moneyRewardBonus: 1, blocksGold: false },
          },
        }),
      );
      expect(purseGold(replayBiome(first.simulation.frontier!))).toEqual([100]);
    });

    it('pays the slotted Gold Purse at its held rank, with no copy', () => {
      const first = replayBiome(branchWithGift('BonusMoneyKeepsake', 'BonusMoneyKeepsake'));
      expect(purseGold(first)).toEqual([150]);
      expect(first.simulation.frontier!.state.keepsakes.echoCopyKey).toBeUndefined();
      expect(purseGold(replayBiome(first.simulation.frontier!))).toEqual([150]);
    });

    it('pays nothing for another captured keepsake', () => {
      expect(purseGold(replayBiome(branchWithGift('ReincarnationKeepsake')))).toEqual([]);
    });
  });

  it('replays Crystal Figurine at Common, removes the Echo source at Boss, and replays later', () => {
    const retained = retainedKeepsakeState('BossMetaUpgradeKeepsake', 'GoldifyKeepsake');
    const { figurine: removed, ...withoutOrdinaryFigurine } = retained;
    if (removed === undefined) throw new Error('ordinary Figurine source is missing');
    const first = replayBiome(
      branchWithGift('BossMetaUpgradeKeepsake', 'GoldifyKeepsake', {
        keepsakes: withoutOrdinaryFigurine,
      }),
    ).simulation.frontier!;
    expect(first.state.keepsakes.figurine).toEqual({
      origin: 'echo',
      status: 'pending',
      rarity: 'Common',
    });

    const consumed = Object.freeze({
      ...first,
      state: Object.freeze({ ...first.state, keepsakes: consumeFigurine(first.state.keepsakes) }),
    });
    expect(consumed.state.keepsakes.figurine).toBeUndefined();
    const later = replayBiome(consumed).simulation.frontier!;
    expect(later.state.keepsakes.figurine).toEqual({
      origin: 'echo',
      status: 'pending',
      rarity: 'Common',
    });
  });

  it('waits for Experimental Hammer to be unequipped, then settles one selected rank-I replay', () => {
    const waiting = replayBiome(branchWithGift('TempHammerKeepsake'));
    expect(waiting.simulation.volatileEchoKeepsakeReplay).toBeUndefined();
    expect(waiting.simulation.timelineFacts.nodes).not.toContainEqual(
      expect.objectContaining({ owner: replayOwner }),
    );
    expect(waiting.simulation.findings).not.toContainEqual(
      expect.objectContaining({ origin: expect.objectContaining({ kind: 'keepsakeEquipResult' }) }),
    );
    expect(
      waiting.simulation.frontier?.state.traitHistory?.equippedTraits[giftTraitKey]
        ?.echoKeepsakeReplayCount,
    ).toBe(0);

    const switched = branchWithGift('TempHammerKeepsake', 'ManaOverTimeRefundKeepsake');
    const missing = replayBiome(switched);
    expect(missing.simulation.findings).toContainEqual(
      expect.objectContaining({ code: 'keepsakeEquipResultMissing' }),
    );
    const settled = replayBiome(switched, { kind: 'selected', traitKey: 'StaffLongAttackTrait' })
      .simulation.frontier!;
    expect(settled.state.keepsakes.experimentalHammers).toContainEqual(
      expect.objectContaining({
        traitKey: 'StaffLongAttackTrait',
        remainingUses: 10,
        active: true,
      }),
    );
    expect(settled.state.traitHistory?.equippedTraits.StaffLongAttackTrait).toMatchObject({
      hammerRank: 'RankI',
    });
    expect(settled.state.traitHistory?.equippedTraits.StaffLongAttackTrait?.rarity).toBeUndefined();
    expect(settled.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
      1,
    );
  });

  it('publishes only the reached volatile result when authored replay fields retain a stale other kind', () => {
    const branch = branchWithGift('TempHammerKeepsake', 'ManaOverTimeRefundKeepsake');
    const result = replayBiome(
      branch,
      { kind: 'selected', traitKey: 'StaffLongAttackTrait' },
      { blessingKey: 'ChaosElementalBlessing', blessingValues: {} },
    ).simulation.volatileEchoKeepsakeReplay;
    expect(result).toEqual({
      capturedKeepsakeKey: 'TempHammerKeepsake',
      result: {
        kind: 'experimentalHammer',
        value: { kind: 'selected', traitKey: 'StaffLongAttackTrait' },
      },
    });
  });

  it('accepts the exhausted Hammer result only at an exact empty domain and consumes the one-shot', () => {
    const { value } = route();
    const history = saturatedGiftHammerHistory();
    expect(
      assessExperimentalHammerEquipResult(
        catalog,
        { kind: 'exhausted' },
        traitFrontierState(history, { loadout: value.loadout }),
      ),
    ).toMatchObject({ legal: true });
    const branch = branchWithGift('TempHammerKeepsake', 'ManaOverTimeRefundKeepsake', { history });
    expect(branch.state.keepsakes.currentKey).toBe('ManaOverTimeRefundKeepsake');
    expect(branch.state.traitHistory?.equippedTraits[giftTraitKey]).toMatchObject({
      echoRepeatedKeepsakeKey: 'TempHammerKeepsake',
      echoKeepsakeReplayCount: 0,
      acquisitionIdentity: giftIdentity,
    });
    const replay = replayBiome(branch, { kind: 'exhausted' });
    expect(replay.simulation.findings).toEqual([]);
    expect(replay.simulation.volatileEchoKeepsakeReplay).toEqual({
      capturedKeepsakeKey: 'TempHammerKeepsake',
      result: {
        kind: 'experimentalHammer',
        value: { kind: 'exhausted' },
      },
    });
    const result = replay.simulation.frontier!;
    expect(result.state.keepsakes.experimentalHammers).toEqual([]);
    expect(result.state.traitHistory?.equippedTraits[giftTraitKey]?.echoKeepsakeReplayCount).toBe(
      1,
    );
    expect(replayBiome(result, { kind: 'exhausted' }).simulation.findings).toHaveLength(0);
  });

  it('publishes the exact Common Transcendent Embryo result reached at biome start', () => {
    const blessing = { blessingKey: 'ChaosWeaponBlessing', blessingValues: { damageBonus: 0.2 } };
    const replay = replayBiome(
      branchWithGift('RandomBlessingKeepsake', 'ManaOverTimeRefundKeepsake'),
      undefined,
      undefined,
      blessing,
    );
    expect(replay.simulation.findings).toEqual([]);
    expect(replay.simulation.volatileEchoKeepsakeReplay).toEqual({
      capturedKeepsakeKey: 'RandomBlessingKeepsake',
      result: { kind: 'transcendentEmbryo', value: blessing },
    });
    expect(replay.simulation.timelineFacts.nodes).toContainEqual(
      expect.objectContaining({ owner: replayOwner, included: true }),
    );
  });

  it('keeps overlapping Hammer instances distinct and expires only the exhausted identity', () => {
    const existingIdentity = 'ordinary-hammer';
    const history = giftHistory('TempHammerKeepsake', [
      hammerEvent('StaffLongAttackTrait', 0, existingIdentity),
    ]);
    const retained = retainedKeepsakeState('TempHammerKeepsake', 'ManaOverTimeRefundKeepsake');
    const branch = branchWithGift('TempHammerKeepsake', 'ManaOverTimeRefundKeepsake', {
      history,
      keepsakes: {
        ...retained,
        experimentalHammers: Object.freeze([
          {
            traitKey: 'StaffLongAttackTrait',
            remainingUses: 1,
            acquisitionIdentity: existingIdentity,
            active: true,
          },
        ]),
      },
    });
    const replayed = replayBiome(branch, { kind: 'selected', traitKey: 'StaffJumpSpecialTrait' })
      .simulation.frontier!;
    expect(replayed.state.keepsakes.experimentalHammers).toHaveLength(2);
    const advanced = advanceExperimentalHammers(replayed.state.keepsakes);
    expect(advanced.expired).toEqual([
      expect.objectContaining({ acquisitionIdentity: existingIdentity, active: false }),
    ]);
    expect(advanced.state.experimentalHammers).toEqual([
      expect.objectContaining({ acquisitionIdentity: existingIdentity, remainingUses: 0 }),
      expect.objectContaining({
        traitKey: 'StaffJumpSpecialTrait',
        remainingUses: 9,
        active: true,
      }),
    ]);
    const removed = foldTraitHistoryEvents(catalog, [
      ...replayed.state.traitHistory!.events,
      {
        kind: 'traitRemoval',
        owner: replayOwner,
        acquisitionRole: 'experimentalHammerExpiry',
        sequence: 20,
        acquisitionPoint: 'encounterEndEffectsApplied',
        match: 'acquisitionIdentity' as const,
        traitKey: 'StaffLongAttackTrait',
        acquisitionIdentity: existingIdentity,
      },
    ]);
    expect(removed.equippedTraits.StaffLongAttackTrait).toBeUndefined();
    expect(removed.equippedTraits.StaffJumpSpecialTrait).toBeDefined();
  });

  it('publishes the biome-owned exhausted option only when the shared domain is empty', () => {
    const noKeepsakeSelections = { at: () => undefined, entries: () => Object.freeze([]) };
    const { project, value } = route();
    const resultAddress = createKeepsakeEquipResultAddress(replayOwner, 'experimentalHammer');
    const history = createTraitHistoryState();
    const context = { state: traitFrontierState(history, { loadout: value.loadout }) };
    const result = evaluateKeepsakeEquipResultCandidate(
      catalog,
      project,
      evaluatedProject(project),
      { at: () => context, entries: () => Object.freeze([]) },
      noKeepsakeSelections,
      { kind: 'keepsakeEquipResult', result: resultAddress, value: { kind: 'exhausted' } },
    );
    expect(result).toMatchObject({ kind: 'keepsakeEquipResult' });
    if (result.kind !== 'keepsakeEquipResult') throw new Error('expected Hammer result');
    expect(
      result.result.options.find(
        (option) => 'kind' in option.value && option.value.kind === 'exhausted',
      ),
    ).toMatchObject({ selectedPossible: false });

    const saturated = saturatedGiftHammerHistory();
    const exhausted = evaluateKeepsakeEquipResultCandidate(
      catalog,
      project,
      evaluatedProject(project),
      {
        at: () => ({ state: traitFrontierState(saturated, { loadout: value.loadout }) }),
        entries: () => Object.freeze([]),
      },
      noKeepsakeSelections,
      { kind: 'keepsakeEquipResult', result: resultAddress, value: { kind: 'exhausted' } },
    );
    expect(exhausted).toMatchObject({ kind: 'keepsakeEquipResult' });
    if (exhausted.kind !== 'keepsakeEquipResult') throw new Error('expected Hammer result');
    expect(
      exhausted.result.options.find(
        (option) => 'kind' in option.value && option.value.kind === 'exhausted',
      ),
    ).toMatchObject({ selectedPossible: true });
    expect(exhausted.result.selectedPossible).toBe(true);
  });

  it('persists only the biome-owned Hammer resolution through strict schema 40 and undo/redo', () => {
    const { project } = route();
    const address = createKeepsakeEquipResultAddress(replayOwner, 'experimentalHammer');
    const selected = applyProjectCommand(project, catalog, {
      kind: 'ReplaceExperimentalHammerEquipResult',
      result: address,
      value: { kind: 'selected', traitKey: 'StaffLongAttackTrait' },
    });
    const roundTrip = decodeProjectDocument(JSON.parse(encodeProjectDocument(selected)), catalog);
    expect(
      roundTrip.route?.biomes.find((biome) => biome.biomeKey === 'G')?.echoKeepsakeReplayResults,
    ).toEqual({ experimentalHammer: { kind: 'selected', traitKey: 'StaffLongAttackTrait' } });

    const malformed = JSON.parse(encodeProjectDocument(selected)) as {
      route: { biomes: { biomeKey: string; echoKeepsakeReplayResults?: unknown }[] };
    };
    const g = malformed.route!.biomes.find((biome) => biome.biomeKey === 'G')!;
    g.echoKeepsakeReplayResults = { experimentalHammer: { traitKey: 'StaffLongAttackTrait' } };
    expect(() => decodeProjectDocument(malformed, catalog)).toThrow(/kind/);

    const history = applyProjectHistoryCommand(createProjectHistory(project), catalog, {
      kind: 'ReplaceExperimentalHammerEquipResult',
      result: address,
      value: { kind: 'exhausted' },
    });
    expect(
      history.present.route?.biomes.find((biome) => biome.biomeKey === 'G')
        ?.echoKeepsakeReplayResults,
    ).toEqual({ experimentalHammer: { kind: 'exhausted' } });
    const undone = undoProjectHistory(history);
    expect(
      undone.present.route?.biomes.find((biome) => biome.biomeKey === 'G')
        ?.echoKeepsakeReplayResults,
    ).toBeUndefined();
    expect(redoProjectHistory(undone).present).toBe(history.present);
  });

  it('does not replay Gift when Echo is acquired in the final modeled biome', () => {
    const bridgeId = createOccurrenceId('golden-h-bridge01');
    const echo = createTraitOfferAddress(
      createEncounterPhaseAddress(
        goldenHBiome,
        { kind: 'occurrence', occurrenceId: bridgeId },
        'Encounter',
      ),
      'selection',
    );
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('golden-h-combat09'),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echo,
      value: {
        kind: 'traits',
        giverKey: 'Echo',
        options: Object.freeze([
          { traitKey: giftTraitKey },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'DiminishingHealthAndManaBoon' },
        ]),
        selectedOptionKey: 'option1',
        rarificationActions: Object.freeze([]),
      },
    });
    const h = evaluatedProject(project).route?.biomes.find((biome) => biome.biomeKey === 'H');
    if (h?.authoring !== 'complete') throw new Error('expected complete H');
    expect(h.rewards.frontier?.state.traitHistory?.equippedTraits[giftTraitKey]).toMatchObject({
      echoRepeatedKeepsakeKey: 'GoldifyKeepsake',
      echoKeepsakeReplayCount: 0,
    });
  });

  it('retains and reassesses the biome-owned Hammer result when the same Echo capture is removed and reinstated', () => {
    const forcedTargetId = createOccurrenceId('golden-h-combat05');
    const echo = createTraitOfferAddress(
      createEncounterPhaseAddress(
        goldenHBiome,
        { kind: 'occurrence', occurrenceId: createOccurrenceId('golden-h-bridge01') },
        'Encounter',
      ),
      'selection',
    );
    let project = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'TempHammerKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceExperimentalHammerEquipResult',
      result: createKeepsakeEquipResultAddress(
        createRouteStartKeepsakeSelectionAddress('Underworld'),
        'experimentalHammer',
      ),
      value: { kind: 'selected', traitKey: 'StaffJumpSpecialTrait' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('golden-h-combat09'),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    // Derive the reached history before replacing the target: replacement
    // correctly clears its authored reward leaf in the current strict schema.
    const reachedH = evaluatedProject(project).route?.biomes.find(
      (biome) => biome.biomeKey === 'H',
    );
    if (
      reachedH === undefined ||
      !('rewards' in reachedH) ||
      reachedH.rewards.frontier === undefined
    )
      throw new Error('expected reached forced H miniboss frontier');
    const before = reachedH.rewards.frontier.state.traitHistory ?? createTraitHistoryState();
    const loadout = project.route!.loadout;
    // Echo lengthens this characterized route into H's forced-miniboss window.
    // Reauthor only that target and its Boon leaf: retaining H_Combat05's old
    // Apollo leaf after changing the room would be chronologically false.
    project = settleTestEdit(project, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(goldenHBiome, forcedTargetId),
      gameName: 'H_MiniBoss02',
    });
    const replacement = catalog.traitGivers.values
      .filter((giver) => giver.key === 'Apollo')
      .map((giver) => ({
        giver,
        traitKeys: giver.traitKeys.filter((traitKey) => {
          const trait = catalog.traits.byKey[traitKey];
          return (
            trait?.rarityDomain.kind === 'ranked' &&
            trait.rarityDomain.freshOfferRarities.includes('Common') &&
            trait.targetedAcquisition === undefined &&
            assessTraitOption(
              catalog,
              traitKey,
              traitFrontierState(before),
              {
                ...loadout,
                resolvedProviderKey: giver.key,
              },
              'Common',
            ).legal
          );
        }),
      }))
      .find((candidate) => candidate.traitKeys.length >= 3);
    if (replacement === undefined) throw new Error('no truthful forced-miniboss Boon leaf');
    const [first, second, third] = replacement.traitKeys;
    if (first === undefined || second === undefined || third === undefined)
      throw new Error('forced-miniboss Boon leaf is incomplete');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenHBiome, forcedTargetId),
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: `${replacement.giver.key}Upgrade` },
      },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createIncomingRewardAddress(goldenHBiome, forcedTargetId),
        'source',
      ),
      value: {
        kind: 'traits',
        giverKey: replacement.giver.key,
        options: [
          { traitKey: first, rarity: 'Common' },
          { traitKey: second, rarity: 'Common' },
          { traitKey: third, rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echo,
      value: {
        kind: 'traits',
        giverKey: 'Echo',
        options: [
          { traitKey: giftTraitKey },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'DiminishingHealthAndManaBoon' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplacePostbossKeepsake',
      selection: createPostbossKeepsakeSelectionAddress(
        createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-preboss-shop:postboss')),
      ),
      keepsakeKey: 'ManaOverTimeRefundKeepsake',
    });
    project = collectTestRequiredItems(project);
    const iReplay = createKeepsakeEquipResultAddress(
      createEchoKeepsakeReplayAddress(createBiomeAddress('Underworld', 'I')),
      'experimentalHammer',
    );
    const pending = assembledProject(project);
    expect(pending.evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'keepsakeEquipResultMissing', origin: iReplay }),
    );
    const candidates = createPreparedProjectCandidateSession(catalog, pending).evaluate({
      kind: 'keepsakeEquipResult',
      result: iReplay,
    });
    if (candidates.kind !== 'keepsakeEquipResult')
      throw new Error(`I Gift child is unavailable: ${JSON.stringify(candidates)}`);
    const selected = candidates.result.options.find(
      (option) =>
        option.selectedPossible && 'kind' in option.value && option.value.kind === 'selected',
    );
    if (selected === undefined || !('kind' in selected.value) || selected.value.kind !== 'selected')
      throw new Error('I Gift child has no compatible Hammer');
    const selectedTraitKey = selected.value.traitKey;
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceExperimentalHammerEquipResult',
      result: iReplay,
      value: selected.value,
    });
    const i = evaluatedProject(project).route?.biomes.find((biome) => biome.biomeKey === 'I');
    if (i?.authoring !== 'complete' || i.validity !== 'valid')
      throw new Error(`expected valid I replay, got ${i?.validity ?? 'missing'}`);
    expect(i.rewards.frontier?.state.traitHistory?.events).toContainEqual(
      expect.objectContaining({
        kind: 'echoKeepsakeReplay',
        owner: createEchoKeepsakeReplayAddress(createBiomeAddress('Underworld', 'I')),
      }),
    );
    expect(i.rewards.frontier?.state.traitHistory?.equippedTraits[selectedTraitKey]).toMatchObject({
      hammerRank: 'RankI',
    });
    const replayResult = project.route.biomes.find(
      (biome) => biome.biomeKey === 'I',
    )!.echoKeepsakeReplayResults;
    const giftOffer = {
      kind: 'traits' as const,
      giverKey: 'Echo',
      options: [
        { traitKey: giftTraitKey },
        { traitKey: 'DiminishingDodgeBoon' },
        { traitKey: 'DiminishingHealthAndManaBoon' },
      ] as const,
      selectedOptionKey: 'option1' as const,
      rarificationActions: [],
    };
    const removed = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echo,
      value: { ...giftOffer, selectedOptionKey: 'option2' },
    });
    expect(
      removed.route.biomes.find((biome) => biome.biomeKey === 'I')!.echoKeepsakeReplayResults,
    ).toEqual(replayResult);
    const withoutGift = evaluatedProject(removed).route.biomes.find(
      (biome) => biome.biomeKey === 'I',
    );
    expect(
      withoutGift && 'rewards' in withoutGift
        ? withoutGift.rewards.volatileEchoKeepsakeReplay
        : undefined,
    ).toBeUndefined();
    const reinstated = applyProjectCommand(removed, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echo,
      value: giftOffer,
    });
    expect(
      reinstated.route.biomes.find((biome) => biome.biomeKey === 'I')!.echoKeepsakeReplayResults,
    ).toEqual(replayResult);
    const replayed = evaluatedProject(reinstated).route.biomes.find(
      (biome) => biome.biomeKey === 'I',
    );
    expect(
      replayed && 'rewards' in replayed ? replayed.rewards.volatileEchoKeepsakeReplay : undefined,
    ).toMatchObject({
      capturedKeepsakeKey: 'TempHammerKeepsake',
      result: { kind: 'experimentalHammer', value: selected.value },
    });
  });
});
