import { spawnPendingTraitOffers } from '../../src/simulation/state/pending-trait-offers';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createFountainRarityOutcomeAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createTraitOfferAddress,
  semanticAddressKey,
  createOccurrenceId,
  createRoomActionAddress,
  roomActionKey,
  type RoomActionAddress,
} from '@run-planner/engine/authored-project';
import { authorTestTraitsAndRequiredItems } from '@run-planner/test-fixtures/shared';
import { stockTestProject } from '@run-planner/test-fixtures/shared';
import { describe, expect, it } from 'vitest';

import {
  advanceCurrentKeepsake,
  applyKeepsakeReplacement,
  createKeepsakeState,
  keepsakeRankForEquip,
} from '../../src/simulation/keepsakes/state';
import {
  assessPhialTraitTargets,
  consumePhial,
} from '../../src/simulation/keepsakes/trait-effects';
import {
  attachTraitHistory,
  createTraitHistoryState,
  foldTraitHistoryEvents,
} from '../../src/simulation/traits';
import { simulateProjectAssembly } from '../../src/simulation';
import { candidateArtifactsForProjectEvaluationAssembly } from '../../src/simulation/evaluation/project-evaluation-assembly';
import { applyFountainUsedTransition } from '../../src/simulation/rewards/biome/lifecycle-transitions/fountain-used';
import { settleNonFinalBossRarityBlocks } from '../../src/simulation/traits/history/transitions';
import type { AuthoredFountainRarityResult } from '@run-planner/engine/authored-project';
import type { RewardBranchState } from '../../src/simulation/rewards/branch-primitives';
import type { HistoryEvent } from '../../src/simulation/history';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import {
  createCompleteFGProject,
  goldenFBiome,
  goldenFOccurrenceId,
} from '@run-planner/test-fixtures/underworld';

function equippedTrait(
  traitKey: string,
  giverKey: string,
  level = 1,
  rarity: 'Common' | 'Rare' | 'Epic' | 'Heroic' = 'Common',
) {
  return {
    traitKey,
    giverKey,
    providerKind: 'olympian' as const,
    rarity,
    level,
    sourceRole: 'main',
  };
}

function historyWith(
  ...traits: readonly ReturnType<typeof equippedTrait>[]
): ReturnType<typeof createTraitHistoryState> {
  return foldTraitHistoryEvents(
    catalog,
    traits.map((trait, index) =>
      Object.freeze({
        kind: 'traitOffer' as const,
        owner: fountainAction,
        acquisitionRole: 'test',
        sequence: index,
        giverKey: trait.giverKey,
        options: Object.freeze([
          {
            traitKey: trait.traitKey,
            rarity: trait.rarity,
          },
        ] as const),
        selectedOptionKey: 'option1' as const,
        acquisitionPoint: 'test',
        acquisitionIdentity: `phial-test-${index}`,
      }),
    ),
  );
}

const occurrence = createOccurrenceAddress(
  goldenFBiome,
  createOccurrenceId('golden-f-preboss-shop:postboss'),
);
const fountainAction: RoomActionAddress = createRoomActionAddress(
  goldenFBiome,
  occurrence.occurrenceId,
  roomActionKey({ kind: 'useFountain' }),
);

function fountainEvent(sequence = 1): Extract<HistoryEvent, { readonly kind: 'fountainUsed' }> {
  return Object.freeze({
    kind: 'fountainUsed',
    sequence,
    operationIndex: 0,
    origin: occurrence,
    owner: fountainAction,
  });
}

function fountainBranch(
  trait: ReturnType<typeof equippedTrait>,
  traitHistory = historyWith(trait),
  keepsakes = createKeepsakeState(catalog, 'FountainRarityKeepsake'),
): RewardBranchState {
  const base = initializeTestRewardBranch();
  return Object.freeze({
    ...base,
    state: Object.freeze({
      ...base.state,
      rewardHistory: attachTraitHistory(base.state.rewardHistory, traitHistory),
      traitHistory: traitHistory,
      keepsakes: keepsakes,
    }),
  });
}

function cappedHephaestusHistory() {
  const base = historyWith(equippedTrait('HephaestusWeaponBoon', 'Hephaestus', 1));
  const target = base.equippedTraits.HephaestusWeaponBoon;
  if (target === undefined) throw new Error('missing Hephaestus test target');
  return Object.freeze({
    ...base,
    equippedTraits: Object.freeze({
      ...base.equippedTraits,
      HephaestusWeaponBoon: Object.freeze({ ...target, level: 10 }),
    }),
  });
}

function bridalPhialHistory() {
  const before = historyWith(equippedTrait('ApolloWeaponBoon', 'Apollo'));
  return foldTraitHistoryEvents(catalog, [
    ...before.events,
    {
      kind: 'traitOffer' as const,
      owner: fountainAction,
      acquisitionRole: 'bridal',
      sequence: 1,
      giverKey: 'Hera',
      options: Object.freeze([{ traitKey: 'BoonDecayBoon', rarity: 'Common' }] as const),
      selectedOptionKey: 'option1' as const,
      acquisitionPoint: 'test',
      targetedAcquisitionTransition: {
        kind: 'promoteGodTraitToHeroic' as const,
        sourceTraitKey: 'BoonDecayBoon',
        targetTraitKey: 'ApolloWeaponBoon',
        oldRarity: 'Common' as const,
        newRarity: 'Heroic' as const,
        levelChange: { oldLevel: 1, newLevel: 2 },
      },
    },
    {
      kind: 'levelMutation' as const,
      owner: fountainAction,
      acquisitionRole: 'bridal',
      sequence: 1,
      acquisitionPoint: 'test',
      sourceTraitKey: 'BoonDecayBoon',
      targetTraitKey: 'ApolloWeaponBoon',
      oldLevel: 1,
      newLevel: 2,
    },
  ]);
}

function fountainRoom(targetTraitKey: string): AuthoredFountainRarityResult {
  return { targetTraitKey };
}

describe('Aromatic Phial catalog and target domains', () => {
  it('remains Epic under Cherished reconstruction', () => {
    const history = createTraitHistoryState();
    expect(keepsakeRankForEquip(catalog, 'FountainRarityKeepsake', history)).toBe('Epic');
    const state = createKeepsakeState(catalog, 'FountainRarityKeepsake');
    expect(advanceCurrentKeepsake(catalog, state, 1)).toEqual(state);
  });

  it('initializes at route start, removes on ordinary replacement, and reinitializes at a rack equip', () => {
    const initial = createKeepsakeState(catalog, 'FountainRarityKeepsake');
    expect(initial.phial).toEqual({ status: 'pending' });
    const arcanaFear = initializeTestRewardBranch().state.arcanaFear;
    const removed = applyKeepsakeReplacement(catalog, initial, 'GoldifyKeepsake', arcanaFear);
    expect(removed.phial).toBeUndefined();
    const reequipped = applyKeepsakeReplacement(
      catalog,
      createKeepsakeState(catalog, 'GoldifyKeepsake'),
      'FountainRarityKeepsake',
      arcanaFear,
    );
    expect(reequipped.phial).toEqual({ status: 'pending' });
  });

  it('keeps the consumption guard broader than the mutation domain', () => {
    const normal = assessPhialTraitTargets(
      catalog,
      historyWith(equippedTrait('ApolloWeaponBoon', 'Apollo')),
    );
    expect(normal).toEqual({
      consumptionTargetKeys: ['ApolloWeaponBoon'],
      mutationTargetKeys: ['ApolloWeaponBoon'],
    });
    const nonCore = assessPhialTraitTargets(
      catalog,
      historyWith(equippedTrait('CastLobBoon', 'Dionysus')),
    );
    expect(nonCore).toEqual({
      consumptionTargetKeys: ['CastLobBoon'],
      mutationTargetKeys: ['CastLobBoon'],
    });

    const capped = assessPhialTraitTargets(catalog, cappedHephaestusHistory());
    expect(capped).toEqual({
      consumptionTargetKeys: ['HephaestusWeaponBoon'],
      mutationTargetKeys: [],
    });
    expect(
      assessPhialTraitTargets(
        catalog,
        historyWith(equippedTrait('ElementalDamageFloorBoon', 'Apollo')),
      ),
    ).toEqual({ consumptionTargetKeys: [], mutationTargetKeys: [] });

    const loan = historyWith(equippedTrait('BankBoon', 'Dionysus'));
    expect(assessPhialTraitTargets(catalog, loan)).toEqual({
      consumptionTargetKeys: ['BankBoon'],
      mutationTargetKeys: ['BankBoon'],
    });
    const paidOutLoan = settleNonFinalBossRarityBlocks(catalog, loan, fountainAction, 2);
    expect(assessPhialTraitTargets(catalog, paidOutLoan)).toEqual({
      consumptionTargetKeys: [],
      mutationTargetKeys: [],
    });
  });
});

describe('Aromatic Phial fountain lifecycle', () => {
  it('emits the ordinary Reprieve fountain lifecycle event from a reached authored room', () => {
    const reprieveId = goldenFOccurrenceId(5, 1);
    let project = createCompleteFGProject();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(goldenFBiome, reprieveId),
      gameName: 'F_Reprieve01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: {
        kind: 'keepsakeSelection',
        routeKey: 'Underworld',
        biomeKey: 'routeStart',
        owner: 'routeStart',
      },
      keepsakeKey: 'FountainRarityKeepsake',
    });
    project = authorTestTraitsAndRequiredItems(project);
    const missing = simulateProjectAssembly(catalog, project).evaluation.route?.biomes.find(
      (biome) => biome.biomeKey === 'F',
    );
    expect(missing?.findings).toContainEqual(
      expect.objectContaining({
        code: 'fountainRarityResultMissing',
        origin: createFountainRarityOutcomeAddress(
          createRoomActionAddress(goldenFBiome, reprieveId, roomActionKey({ kind: 'useFountain' })),
        ),
      }),
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFountainRarityTarget',
      outcome: createFountainRarityOutcomeAddress(
        createRoomActionAddress(goldenFBiome, reprieveId, roomActionKey({ kind: 'useFountain' })),
      ),
      targetTraitKey: 'ApolloWeaponBoon',
    });
    expect(
      project.route.biomes
        .find((candidate) => candidate.biomeKey === 'F')
        ?.topology?.occurrences.map((candidate) => [candidate.occurrenceId, candidate.gameName]),
    ).toContainEqual([reprieveId, 'F_Reprieve01']);
    expect(
      project.route.biomes
        .find((candidate) => candidate.biomeKey === 'F')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === reprieveId)
        ?.fountainRarityResult,
    ).toEqual({ targetTraitKey: 'ApolloWeaponBoon' });
    const evaluation = simulateProjectAssembly(catalog, project).evaluation;
    const f = evaluation.route.biomes.find((biomeEvaluation) => biomeEvaluation.biomeKey === 'F');
    if (f === undefined || f.authoring !== 'complete' || f.validity !== 'valid')
      throw new Error(
        `expected valid ordinary Reprieve evaluation: ${JSON.stringify({
          authoring: f?.authoring,
          validity: 'validity' in (f ?? {}) ? f?.validity : undefined,
          findings: f?.findings,
        })}`,
      );
    const event = f.history.events.find(
      (candidate) =>
        candidate.kind === 'fountainUsed' &&
        candidate.origin.kind === 'occurrence' &&
        candidate.origin.occurrenceId === reprieveId,
    );
    expect(event).toBeDefined();
    expect(f.rewards.frontier?.state.keepsakes.phial).toEqual({ status: 'consumed' });
  });

  it('emits the fixed-linked Postboss fountain lifecycle event after room creation', () => {
    const postbossId = createOccurrenceId('golden-f-preboss-shop:postboss');
    let project = createCompleteFGProject();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: {
        kind: 'keepsakeSelection',
        routeKey: 'Underworld',
        biomeKey: 'routeStart',
        owner: 'routeStart',
      },
      keepsakeKey: 'FountainRarityKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFountainRarityTarget',
      outcome: createFountainRarityOutcomeAddress(
        createRoomActionAddress(goldenFBiome, postbossId, roomActionKey({ kind: 'useFountain' })),
      ),
      targetTraitKey: 'ApolloWeaponBoon',
    });
    const evaluation = simulateProjectAssembly(
      catalog,
      authorTestTraitsAndRequiredItems(project),
    ).evaluation;
    const f = evaluation.route.biomes.find((biomeEvaluation) => biomeEvaluation.biomeKey === 'F');
    if (f === undefined || f.authoring !== 'complete' || f.validity !== 'valid')
      throw new Error('expected valid fixed-linked Postboss evaluation');
    const postbossEvents = f.history.events.filter(
      (event) =>
        event.kind === 'fountainUsed' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === postbossId,
    );
    expect(postbossEvents).toHaveLength(1);
    const created = f.history.events.find(
      (event) =>
        event.kind === 'roomCreated' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === postbossId,
    );
    expect(created).toBeDefined();
    expect(created!.sequence).toBeLessThan(postbossEvents[0]!.sequence);
    expect(f.rewards.frontier?.state.keepsakes.phial).toEqual({ status: 'consumed' });
  });

  it('publishes and resolves a Phial target after a Postboss rack is moved before its fountain', () => {
    const postbossId = createOccurrenceId('golden-f-preboss-shop:postboss');
    const selection = {
      kind: 'keepsakeSelection' as const,
      routeKey: 'Underworld' as const,
      biomeKey: 'F',
      owner: createOccurrenceAddress(goldenFBiome, postbossId),
    };
    const fountain = createRoomActionAddress(
      goldenFBiome,
      postbossId,
      roomActionKey({ kind: 'useFountain' }),
    );
    const outcome = createFountainRarityOutcomeAddress(fountain);
    let project = authorTestTraitsAndRequiredItems(createCompleteFGProject());
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplacePostbossKeepsake',
      selection,
      keepsakeKey: 'FountainRarityKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'MoveRoomAction',
      action: createRoomActionAddress(
        goldenFBiome,
        postbossId,
        roomActionKey({ kind: 'interactKeepsakeRack' }),
      ),
      toIndex: 0,
    });

    const missing = simulateProjectAssembly(catalog, project);
    const fMissing = missing.evaluation.route.biomes.find((biome) => biome.biomeKey === 'F');
    expect(fMissing?.findings).toContainEqual(
      expect.objectContaining({ code: 'fountainRarityResultMissing', origin: outcome }),
    );
    const capability = candidateArtifactsForProjectEvaluationAssembly(missing)
      .biomeAt(goldenFBiome)
      ?.fountainRarity.at(outcome);
    const targetTraitKey = capability?.mutationTargetKeys[0];
    expect(targetTraitKey).toBeDefined();

    // The Phial may rarify a listed Pool boon: the edit stocks the regenerated list.
    project = stockTestProject(
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceFountainRarityTarget',
        outcome,
        targetTraitKey: targetTraitKey!,
      }),
    );
    const resolved = simulateProjectAssembly(catalog, project).evaluation.route?.biomes.find(
      (biome) => biome.biomeKey === 'F',
    );
    if (resolved?.authoring !== 'complete' || resolved.validity !== 'valid') {
      throw new Error(
        `expected valid Phial Postboss result: ${JSON.stringify(resolved?.findings)}`,
      );
    }
    expect(resolved.rewards.frontier?.state.keepsakes.phial).toEqual({ status: 'consumed' });
    expect(resolved.findings).not.toContainEqual(
      expect.objectContaining({ code: 'fountainRarityResultMissing' }),
    );
    expect(resolved.rewards.fountainRarityOutcomes).toEqual([
      { address: outcome, targetTraitKey, rarityBefore: 'Common', rarityAfter: 'Heroic' },
    ]);
  });

  it('mutates the selected Common god trait directly to Heroic and consumes the source', () => {
    const result = applyFountainUsedTransition(
      catalog,
      fountainEvent(),
      fountainRoom('ApolloWeaponBoon'),
      fountainBranch(equippedTrait('ApolloWeaponBoon', 'Apollo')),
      undefined,
    );
    const branch = result.branch;
    expect(branch?.state.keepsakes.phial).toEqual({ status: 'consumed' });
    expect(branch?.state.traitHistory?.equippedTraits.ApolloWeaponBoon?.rarity).toBe('Heroic');
    expect(branch?.state.traitHistory?.events.at(-1)).toMatchObject({
      kind: 'rarityMutation',
      acquisitionRole: 'fountainRarity',
      acquisitionPoint: 'fountainUsed',
      targetTraitKey: 'ApolloWeaponBoon',
      oldRarity: 'Common',
      newRarity: 'Heroic',
    });
    expect(result.findings).toEqual([]);
    expect(result.settlement).toEqual({
      address: createFountainRarityOutcomeAddress(fountainAction),
      rarity: { targetTraitKey: 'ApolloWeaponBoon', rarityBefore: 'Common', rarityAfter: 'Heroic' },
    });
  });

  it('credits Bridal Glow’s missing grant when Phial directly promotes its remembered source', () => {
    const history = bridalPhialHistory();
    const result = applyFountainUsedTransition(
      catalog,
      fountainEvent(2),
      fountainRoom('BoonDecayBoon'),
      fountainBranch(equippedTrait('ApolloWeaponBoon', 'Apollo'), history),
      undefined,
    );
    expect(result.branch?.state.traitHistory?.equippedTraits.BoonDecayBoon?.rarity).toBe('Heroic');
    expect(result.branch?.state.traitHistory?.equippedTraits.ApolloWeaponBoon).toMatchObject({
      rarity: 'Heroic',
      level: 5,
    });
  });

  it('consumes with no mutation when the Hephaestus cap empties only the mutation domain', () => {
    const result = applyFountainUsedTransition(
      catalog,
      fountainEvent(),
      undefined,
      fountainBranch(
        equippedTrait('HephaestusWeaponBoon', 'Hephaestus', 1),
        cappedHephaestusHistory(),
      ),
      undefined,
    );
    const branch = result.branch;
    expect(branch?.state.keepsakes.phial).toEqual({ status: 'consumed' });
    expect(branch?.state.traitHistory?.equippedTraits.HephaestusWeaponBoon?.rarity).toBe('Common');
    expect(branch?.state.traitHistory?.events).not.toContainEqual(
      expect.objectContaining({ kind: 'rarityMutation' }),
    );
    expect(result.findings).toEqual([]);
    expect(result.settlement).toBeUndefined();
  });

  it('publishes an unchanged rarity for a retained target the capped Phial cannot promote', () => {
    const result = applyFountainUsedTransition(
      catalog,
      fountainEvent(),
      fountainRoom('HephaestusWeaponBoon'),
      fountainBranch(
        equippedTrait('HephaestusWeaponBoon', 'Hephaestus', 1),
        cappedHephaestusHistory(),
      ),
      undefined,
    );
    expect(result.findings).toEqual([]);
    expect(result.branch?.state.keepsakes.phial).toEqual({ status: 'consumed' });
    expect(result.settlement?.rarity).toEqual({
      targetTraitKey: 'HephaestusWeaponBoon',
      rarityBefore: 'Common',
      rarityAfter: 'Common',
    });
  });

  it('leaves an empty consumption guard pending and does not spend a second use after consumption', () => {
    const empty = applyFountainUsedTransition(
      catalog,
      fountainEvent(),
      undefined,
      fountainBranch(equippedTrait('ElementalDamageFloorBoon', 'Apollo')),
      undefined,
    );
    expect(empty.branch?.state.keepsakes.phial).toEqual({ status: 'pending' });
    expect(empty.findings).toEqual([]);

    const consumed = consumePhial(createKeepsakeState(catalog, 'FountainRarityKeepsake'));
    const later = applyFountainUsedTransition(
      catalog,
      fountainEvent(2),
      fountainRoom('ApolloWeaponBoon'),
      fountainBranch(equippedTrait('ApolloWeaponBoon', 'Apollo'), undefined, consumed),
      undefined,
    );
    expect(later.branch?.state.keepsakes.phial).toEqual({ status: 'consumed' });
    expect(later.branch?.state.traitHistory?.equippedTraits.ApolloWeaponBoon?.rarity).toBe(
      'Common',
    );
    expect(later.settlement?.rarity).toEqual({
      targetTraitKey: 'ApolloWeaponBoon',
      rarityBefore: 'Common',
      rarityAfter: 'Common',
    });
  });

  it('marks unopened loot stale whenever the Phial fires, promotion or not', () => {
    const waiting = Object.freeze({
      origin: createIncomingRewardAddress(
        createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
        occurrence.occurrenceId,
      ),
      offer: Object.freeze({ rewardType: 'Boon' }),
      traitOffersByAcquisitionRole: Object.freeze({ source: null }),
    });
    const withWaiting = (branch: RewardBranchState) =>
      Object.freeze({
        ...branch,
        state: spawnPendingTraitOffers(catalog, branch.state, [waiting]),
      });
    const build = (result: ReturnType<typeof applyFountainUsedTransition>) =>
      result.branch?.state.pendingTraitOffers[semanticAddressKey(occurrence)]?.[
        semanticAddressKey(createTraitOfferAddress(waiting.origin, 'source'))
      ]?.build;
    expect(
      build(
        applyFountainUsedTransition(
          catalog,
          fountainEvent(),
          fountainRoom('ApolloWeaponBoon'),
          withWaiting(fountainBranch(equippedTrait('ApolloWeaponBoon', 'Apollo'))),
          undefined,
        ),
      ),
    ).toBe('openRebuild');
    expect(
      build(
        applyFountainUsedTransition(
          catalog,
          fountainEvent(),
          undefined,
          withWaiting(
            fountainBranch(
              equippedTrait('HephaestusWeaponBoon', 'Hephaestus', 1),
              cappedHephaestusHistory(),
            ),
          ),
          undefined,
        ),
      ),
    ).toBe('openRebuild');
    // With no rarifiable trait the Phial never fires.
    expect(
      build(
        applyFountainUsedTransition(
          catalog,
          fountainEvent(),
          undefined,
          withWaiting(fountainBranch(equippedTrait('ElementalDamageFloorBoon', 'Apollo'))),
          undefined,
        ),
      ),
    ).toBe('spawn');
  });

  it('blocks later chronology on a missing or unavailable required target', () => {
    const branch = fountainBranch(equippedTrait('ApolloWeaponBoon', 'Apollo'));
    const missing = applyFountainUsedTransition(
      catalog,
      fountainEvent(),
      undefined,
      branch,
      undefined,
    );
    expect(missing.branch).toBeUndefined();
    expect(missing.findings[0]?.finding.code).toBe('fountainRarityResultMissing');

    const unavailable = applyFountainUsedTransition(
      catalog,
      fountainEvent(),
      fountainRoom('ZeusWeaponBoon'),
      branch,
      undefined,
    );
    expect(unavailable.branch).toBeUndefined();
    expect(unavailable.findings[0]?.finding.code).toBe('fountainRarityResultUnavailable');
  });
});
