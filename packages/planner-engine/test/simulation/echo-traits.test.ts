import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createEncounterPhaseAddress,
  createEchoLastRunBoonAddress,
  createEchoPomTargetAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceId,
  createOccurrenceAddress,
  createRoomActionAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTraitOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  PROJECT_DOCUMENT_SCHEMA_VERSION,
  semanticAddressKey,
  roomActionKey,
  echoLastRewardPickupEntryKey,
  traitGeneratedPickupSiteKey,
  ProjectCommandContractError,
  type AcquisitionRoleAddress,
  type AuthoredEchoLastRunBoonOffer,
  type AuthoredTraitOfferTraits,
  type LevelResolutionAddress,
  type ProjectCommand,
  type ProjectDocument,
  type TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import {
  recordLootTypeHistorySource,
  supportedPayloads,
  type RewardKernelFacts,
} from '@run-planner/engine/reward-kernel';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  createPreparedProjectCandidateSession,
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  liveRoomForProjectEvaluationAssembly,
  settleProjectEdit,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import {
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  editTestRoomActionOrder,
  replaceTestPlacedItem,
  settleTestEdit,
  withItemContent,
} from '@run-planner/test-fixtures/shared';
import {
  createEchoTalentDropReplayProject,
  createGoldenFGHProject,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import { describe, expect, expectTypeOf, it } from 'vitest';

import { createTraitOfferCandidateArtifacts } from '../../src/simulation/candidates/trait-offer/capability';
import { createDefaultRouteLoadout } from '../../src/authored-project/loadout';
import { resolveRoutePosition } from '../../src/authored-project/route-context';
import { createArcanaFearState } from '../../src/simulation/arcana-fear';
import {
  evaluateEchoLastRunBoonDomain,
  evaluateEchoPomTargetDomain,
  evaluateTraitOfferFocusedOptionCandidate,
} from '../../src/simulation/candidates/trait-offer/query';
import {
  echoLastRunBoonTraitCandidatesForRow,
  evaluateEchoLastRunBoonDraftSupport,
  nextEchoLastRunBoonDraft,
  previousEchoLastRunBoonDraft,
} from '../../src/simulation/candidates/trait-offer/echo-draft';
import {
  applyTraitOfferForAcquisition,
  settleEncounterTraitOffer,
} from '../../src/simulation/rewards/trait-settlement/coordinator';
import { applyConcreteAcquisition } from '../../src/reward-kernel/history';
import {
  createUnresolvedAcquisitionRewardState,
  normalizeAuthoredChaosTraitOffer,
} from '../../src/authored-project/traits/state';
import { selectedTraitOfferProducts } from '../../src/simulation/rewards/biome/selected-trait-products';
import {
  advanceRoomDecay,
  assessTraitOption,
  attachTraitHistory,
  createTraitHistoryState,
  echoLastRunBoonOutcomes,
  evaluateReachedTraitOffer,
  foldTraitHistoryEvents,
  recordAspectStartingTrait,
  settleFountainRarityMutation,
  type TraitHistoryEvent,
} from '../../src/simulation/traits';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import { deriveMaxStats } from '../../src/simulation/max-stats';
import { replaceSimulationTraitHistory } from '../../src/simulation/state/transitions';
import { createKeepsakeState } from '../../src/simulation/keepsakes/state';
import {
  traitFrontierState,
  withInvestedHexOlympianTalent,
  openTimeTraitOfferContexts,
} from '../support/simulation-state';
import { reachedFrontier } from '../support/reward-frontier';
import { verbStep } from '../support/live-room';

type JsonRecord = Record<string, unknown>;

const bridgeId = createOccurrenceId('golden-h-bridge01');
const echoOwner = createTraitOfferAddress(
  createEncounterPhaseAddress(
    goldenHBiome,
    { kind: 'occurrence', occurrenceId: bridgeId },
    'Encounter',
  ),
  'selection',
);
const echoRewardProducerOwner = createTraitOfferAddress(
  createEncounterPhaseAddress(
    goldenHBiome,
    { kind: 'occurrence', occurrenceId: bridgeId },
    'Encounter',
  ),
  'Story_Echo_01',
);

function echoOffer(
  selectedOptionKey: AuthoredTraitOfferTraits['selectedOptionKey'],
  options: AuthoredTraitOfferTraits['options'],
): AuthoredTraitOfferTraits {
  return Object.freeze({
    kind: 'traits',
    giverKey: 'Echo',
    options,
    selectedOptionKey,
    rarificationActions: Object.freeze([]),
  });
}

function echoTraitOption(traitKey: string): AuthoredTraitOfferTraits['options'][number] {
  return traitKey === 'EchoDoubleLevelBoon'
    ? Object.freeze({ traitKey, echoPomTarget: null })
    : Object.freeze({ traitKey });
}

function baseBranch(history = createTraitHistoryState()) {
  const base = initializeTestRewardBranch();
  const attached = attachTraitHistory(base.state.rewardHistory, history);
  return Object.freeze({
    ...base,
    state: Object.freeze({ ...base.state, rewardHistory: attached, traitHistory: history }),
  });
}

function baseBranchWithSources(sources: readonly string[], history = createTraitHistoryState()) {
  const base = initializeTestRewardBranch();
  const rewardHistory = sources.reduce(recordLootTypeHistorySource, base.state.rewardHistory);
  return Object.freeze({
    ...base,
    state: Object.freeze({
      ...base.state,
      rewardHistory: attachTraitHistory(rewardHistory, history),
      traitHistory: history,
    }),
  });
}

function echoBoonChild(
  options: AuthoredEchoLastRunBoonOffer['options'],
  selectedOptionKey: AuthoredEchoLastRunBoonOffer['selectedOptionKey'] = 'option1',
): AuthoredEchoLastRunBoonOffer {
  return Object.freeze({ options, selectedOptionKey });
}

function echoBoonOffer(child?: AuthoredEchoLastRunBoonOffer): AuthoredTraitOfferTraits {
  return echoOffer('option1', [
    Object.freeze({
      traitKey: 'EchoLastRunBoon',
      ...(child === undefined ? {} : { echoLastRunBoon: child }),
    }),
    Object.freeze({ traitKey: 'DiminishingDodgeBoon' }),
    Object.freeze({ traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null }),
  ]);
}

function echoRewardOffer(): AuthoredTraitOfferTraits {
  return echoOffer('option1', [
    Object.freeze({ traitKey: 'EchoLastReward' }),
    Object.freeze({ traitKey: 'DiminishingDodgeBoon' }),
    Object.freeze({ traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null }),
  ]);
}

const echoReplayEntryKey = echoLastRewardPickupEntryKey('Encounter', 'Story_Echo_01', 'option1');

function echoReplaySite() {
  return createAcquisitionSiteAddress(createOccurrenceAddress(goldenHBiome, bridgeId), 'roomExit');
}

function echoReplayEntry() {
  return createAcquisitionEntryAddress(echoReplaySite(), echoReplayEntryKey);
}

function bridgeRoom(project: ReturnType<typeof createGoldenFGHProject>) {
  const h = simulateProjectAssembly(catalog, project).evaluation.route!.biomes.find(
    (biome) => biome.biomeKey === 'H',
  );
  if (h === undefined || !('rewards' in h)) throw new Error('H must be evaluated');
  const snapshot = 'snapshot' in h ? h.snapshot : h.materializedPrefix;
  const room = snapshot.decisions
    .filter((decision) => decision.kind === 'batch')
    .flatMap((decision) => decision.targets.map((target) => target.room))
    .find((candidate) => candidate.occurrenceId === bridgeId);
  if (room?.kind !== 'authored') throw new Error('Echo bridge room is missing');
  return room;
}

function completeGoldenFGHProject() {
  return authorTestTraitsAndRequiredItems(createGoldenFGHProject());
}

function selectGoldenBridge(project = completeGoldenFGHProject()) {
  const selected = authorTestTraitsAndRequiredItems(
    applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('golden-h-combat09'),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    }),
  );
  return applyProjectCommand(selected, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: echoOwner,
    value: echoOffer('option1', [
      { traitKey: 'DiminishingDodgeBoon' },
      { traitKey: 'DiminishingHealthAndManaBoon' },
      { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
    ]),
  });
}

function placeCombat09Cage2Last(project: ReturnType<typeof createGoldenFGHProject>) {
  return editTestRoomActionOrder(
    project,
    catalog,
    createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat09')),
    (order) => {
      const cage2 = order.find(
        (reference) =>
          reference.kind === 'interactLocalReward' &&
          reference.groupKey === 'cages' &&
          reference.slotKey === 'cage2',
      );
      if (cage2 === undefined) throw new Error('Combat09 Cage 2 action is missing');
      return [...order.filter((reference) => reference !== cage2), cage2];
    },
  );
}

function replaceLatestGoldenRewardWithConsumable(project = selectGoldenBridge()) {
  const selectedReward = createLocalRewardAddress(
    goldenHBiome,
    createOccurrenceId('golden-h-combat09'),
    'cages',
    'cage2',
  );
  const siblingReward = createLocalRewardAddress(
    goldenHBiome,
    createOccurrenceId('golden-h-combat03'),
    'cages',
    'cage1',
  );
  // Each swap is a new item, which the owner picks up again.
  const swappedSibling = replaceTestPlacedItem(project, {
    kind: 'ReplaceLocalReward',
    reward: siblingReward,
    value: { rewardType: 'WeaponUpgrade' },
  });
  const replaced = replaceTestPlacedItem(swappedSibling, {
    kind: 'ReplaceLocalReward',
    reward: selectedReward,
    value: { rewardType: 'MaxHealthDrop' },
  });
  return Object.freeze({
    rewardType: 'MaxHealthDrop' as const,
    project: placeCombat09Cage2Last(replaced),
  });
}

function makeBridgeOutgoingEligible(project: ReturnType<typeof completeGoldenFGHProject>) {
  const targetId = createOccurrenceId('golden-h-combat05');
  const replaced = settleTestEdit(project, {
    kind: 'ReplaceOccurrenceRoom',
    occurrence: createOccurrenceAddress(goldenHBiome, targetId),
    gameName: 'H_MiniBoss02',
  });
  return authorTestTraitsAndRequiredItems(
    applyProjectCommand(replaced, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenHBiome, targetId),
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    }),
  );
}

/** The first legal selection that spends a reached Path screen. */
function firstPathSelection(
  project: ReturnType<typeof createGoldenFGHProject>,
  screen: ReturnType<typeof createAcquisitionRoleAddress>,
): readonly string[] {
  const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(
    simulateProjectAssembly(catalog, project),
    screen,
  )?.hexActivation;
  if (capability === undefined) throw new Error('Path screen is not reached');
  const selection: string[] = [];
  while (selection.length < capability.count)
    selection.push(capability.availableNodeKeys(selection)[0]!);
  return selection;
}

function historyFromTraits(
  options: readonly {
    readonly giverKey: string;
    readonly traitKey: string;
    readonly rarity: 'Common' | 'Rare' | 'Epic' | 'Heroic';
  }[],
) {
  return foldTraitHistoryEvents(
    catalog,
    options.map((option, index) =>
      Object.freeze({
        kind: 'traitOffer' as const,
        owner: echoOwner.owner,
        acquisitionRole: `setup${index}`,
        sequence: index + 1,
        giverKey: option.giverKey,
        options: Object.freeze([
          { traitKey: option.traitKey, rarity: option.rarity },
        ]) as AuthoredTraitOfferTraits['options'],
        selectedOptionKey: 'option1' as const,
        acquisitionPoint: 'setup',
      }),
    ),
  );
}

function ordinaryPoolFor(
  history: ReturnType<typeof baseBranch>['state']['rewardHistory'],
): readonly string[] {
  const rewardType = catalog.rewards.rewardTypes.byKey.Boon;
  if (rewardType === undefined) throw new Error('Boon reward type is missing');
  const facts = {
    requirements: {
      routeKey: 'Underworld',
      records: {
        lootTypeHistory: history.lootTypeHistory,
        lifetimeGodUseRecord: history.lifetimeGodUseRecord,
      },
    },
  } as RewardKernelFacts;
  return supportedPayloads(catalog.rewards, rewardType, facts).flatMap((payload) =>
    payload.kind === 'BoonSource' ? [payload.source] : [],
  );
}

function priorLeveledTraits() {
  const options = [
    ['Apollo', 'ApolloWeaponBoon'],
    ['Zeus', 'ZeusWeaponBoon'],
    ['Hestia', 'HestiaWeaponBoon'],
  ] as const;
  const events: TraitHistoryEvent[] = options.map(([giverKey, traitKey], index) =>
    Object.freeze({
      kind: 'traitOffer' as const,
      owner: echoOwner.owner,
      acquisitionRole: `prior${index}`,
      sequence: index + 1,
      giverKey,
      options: Object.freeze([
        { traitKey, rarity: 'Common' },
      ]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1' as const,
      acquisitionPoint: 'prior',
    }),
  );
  events.push(
    Object.freeze({
      kind: 'levelMutation' as const,
      owner: echoOwner.owner,
      acquisitionRole: 'priorApolloPom',
      sequence: 4,
      acquisitionPoint: 'prior',
      targetTraitKey: 'ApolloWeaponBoon',
      oldLevel: 1,
      newLevel: 3,
    }),
    Object.freeze({
      kind: 'levelMutation' as const,
      owner: echoOwner.owner,
      acquisitionRole: 'priorZeusPom',
      sequence: 5,
      acquisitionPoint: 'prior',
      targetTraitKey: 'ZeusWeaponBoon',
      oldLevel: 1,
      newLevel: 3,
    }),
    Object.freeze({
      kind: 'levelMutation' as const,
      owner: echoOwner.owner,
      acquisitionRole: 'priorHestiaPom',
      sequence: 6,
      acquisitionPoint: 'prior',
      targetTraitKey: 'HestiaWeaponBoon',
      oldLevel: 1,
      newLevel: 2,
    }),
  );
  return foldTraitHistoryEvents(catalog, events);
}

function echoOfferInDocument(document: JsonRecord): JsonRecord {
  const route = document.route as JsonRecord;
  const biome = (route.biomes as JsonRecord[]).find((candidate) => candidate.biomeKey === 'H')!;
  const topology = biome.topology as JsonRecord;
  const occurrence = (topology.occurrences as JsonRecord[]).find(
    (candidate) => candidate.occurrenceId === bridgeId,
  )!;
  const encounters = occurrence.encounters as JsonRecord;
  const byPhase = encounters.traitOffersByPhase as JsonRecord;
  return ((byPhase.Encounter as JsonRecord).Story_Echo_01 ?? {}) as JsonRecord;
}

describe('Echo Gate A direct choices', () => {
  it.each([
    ['DiminishingDodgeBoon', 'DiminishingHealthAndManaBoon', 'EchoDoubleLevelBoon'],
    ['EchoDeathDefianceRefill', 'DiminishingDodgeBoon', 'EchoDoubleLevelBoon'],
  ] as const)(
    'keeps ordinary exact-three offers legal, including Survive without a Death Defiance condition',
    (...optionTraitKeys) => {
      const project = completeGoldenFGHProject();
      const evaluation = simulateProjectAssembly(catalog, project).evaluation;
      const value = echoOffer('option1', [
        echoTraitOption(optionTraitKeys[0]),
        echoTraitOption(optionTraitKeys[1]),
        echoTraitOption(optionTraitKeys[2]),
      ]);
      const candidateArtifacts = createTraitOfferCandidateArtifacts(
        catalog,
        openTimeTraitOfferContexts(
          new Map([
            [
              semanticAddressKey(echoOwner),
              [
                Object.freeze({
                  state: traitFrontierState(createTraitHistoryState()),
                  source: Object.freeze({ resolvedProviderKey: 'Echo' }),
                }),
              ],
            ],
          ]),
        ),
      );
      expect(
        (['option1', 'option2', 'option3'] as const).map((optionKey) =>
          evaluateTraitOfferFocusedOptionCandidate(
            catalog,
            project,
            evaluation,
            candidateArtifacts,
            {
              kind: 'traitOfferFocusedOption',
              trait: echoOwner,
              value,
              optionKey,
            },
          ),
        ),
      ).toEqual([
        expect.objectContaining({ result: expect.objectContaining({ supported: true }) }),
        expect.objectContaining({ result: expect.objectContaining({ supported: true }) }),
        expect.objectContaining({ result: expect.objectContaining({ supported: true }) }),
      ]);
    },
  );

  it('settles an explicit empty-domain Pom as a legal outer-only no-op', () => {
    const project = completeGoldenFGHProject();
    const evaluation = simulateProjectAssembly(catalog, project).evaluation;
    const value = echoOffer('option1', [
      { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
      { traitKey: 'DiminishingDodgeBoon' },
      { traitKey: 'DiminishingHealthAndManaBoon' },
    ]);
    const candidateArtifacts = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: traitFrontierState(createTraitHistoryState()),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    );
    expect(
      evaluateEchoPomTargetDomain(catalog, project, evaluation, candidateArtifacts, {
        kind: 'echoPomTargetDomain',
        trait: echoOwner,
        value,
        optionKey: 'option1',
      }),
    ).toEqual({
      kind: 'echoPomTargetDomain',
      result: {
        candidates: [
          {
            value: null,
            support: 'forced',
            selected: true,
          },
        ],
        emptyNoOpAllowed: true,
      },
    });
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(),
      echoOwner.owner,
      value,
      10,
      'encounterCompleted',
    );
    expect(
      result.branch.state.traitHistory?.equippedTraits.EchoDoubleLevelBoon?.rarity,
    ).toBeUndefined();
    expect(result.branch.state.traitHistory?.events.map((event) => event.kind)).toEqual([
      'traitOffer',
    ]);
    expect(result.findingEntries).toHaveLength(0);
  });

  it('publishes the pending Gold use from canonical trait history in Run State', () => {
    let project = selectGoldenBridge();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoOffer('option1', [
        { traitKey: 'EchoDoubleShop' },
        { traitKey: 'DiminishingDodgeBoon' },
        { traitKey: 'DiminishingHealthAndManaBoon' },
      ]),
    });
    const h = simulateProjectAssembly(catalog, project).evaluation.route?.biomes.find(
      (biome) => biome.biomeKey === 'H',
    );
    if (h === undefined || !('rewards' in h)) throw new Error('H reward evaluation is missing');
    const snapshot = h.rewards.runStateSnapshots.find(
      (candidate) => candidate.traits.echoShopDuplicateStatus === 'pending',
    );
    expect(snapshot).toMatchObject({
      owner: {
        kind: 'exitDecision',
        source: { kind: 'occurrence', occurrenceId: bridgeId },
      },
      traits: {
        echoShopDuplicateStatus: 'pending',
        equippedTraits: { EchoDoubleShop: { traitKey: 'EchoDoubleShop' } },
      },
    });
  });

  it('keeps ordinary direct acquisitions on ordinary prerequisite assessment', () => {
    const history = createTraitHistoryState();
    const offer: AuthoredTraitOfferTraits = Object.freeze({
      kind: 'traits',
      giverKey: 'Aphrodite',
      options: Object.freeze([
        Object.freeze({ traitKey: 'WeakPotencyBoon', rarity: 'Common' }),
      ]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1',
      rarificationActions: Object.freeze([]),
    });
    const evaluation = evaluateReachedTraitOffer(
      catalog,
      echoOwner,
      'directSelection',
      offer,
      traitFrontierState(history),
      Object.freeze({ resolvedProviderKey: 'Aphrodite' }),
      0,
      true,
    );

    expect(evaluation.assessments).toEqual([
      expect.objectContaining({
        legal: false,
        findings: expect.arrayContaining([
          expect.objectContaining({ code: 'missingPrerequisite' }),
        ]),
      }),
    ]);
  });

  it.each([
    'DiminishingDodgeBoon',
    'DiminishingHealthAndManaBoon',
    'EchoDeathDefianceRefill',
    'EchoDoubleLevelBoon',
    'EchoDoubleShop',
  ] as const)('retains %s as a rarityless outer acquisition', (traitKey) => {
    const siblingKeys = [
      'DiminishingDodgeBoon',
      'DiminishingHealthAndManaBoon',
      'EchoDoubleLevelBoon',
    ]
      .filter((key) => key !== traitKey)
      .slice(0, 2);
    if (siblingKeys[0] === undefined || siblingKeys[1] === undefined)
      throw new Error('Echo test offer requires two siblings');
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(),
      echoOwner.owner,
      echoOffer('option1', [
        echoTraitOption(traitKey),
        echoTraitOption(siblingKeys[0]),
        echoTraitOption(siblingKeys[1]),
      ]),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits[traitKey]).toMatchObject({
      traitKey,
      giverKey: 'Echo',
    });
    expect(result.branch.state.traitHistory?.equippedTraits[traitKey]?.rarity).toBeUndefined();
    if (traitKey === 'EchoDoubleShop') {
      expect(result.branch.state.traitHistory?.equippedTraits[traitKey]?.acquisitionIdentity).toBe(
        `${semanticAddressKey(echoOwner)}:10`,
      );
    }
    expect(result.findingEntries).toHaveLength(0);
  });

  it('offers only greatest-level Pom ties and doubles the selected current level', () => {
    const history = priorLeveledTraits();
    const offer = echoOffer('option1', [
      { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: 'ZeusWeaponBoon' },
      { traitKey: 'DiminishingDodgeBoon' },
      { traitKey: 'DiminishingHealthAndManaBoon' },
    ]);
    const capability = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: traitFrontierState(history),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    ).at(echoOwner);
    expect(capability?.echoPomTargets(offer, 'option1')).toEqual([
      'ApolloWeaponBoon',
      'ZeusWeaponBoon',
    ]);

    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      offer,
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.ZeusWeaponBoon?.level).toBe(6);
    expect(result.branch.state.traitHistory?.equippedTraits.ApolloWeaponBoon?.level).toBe(3);
    expect(result.branch.state.traitHistory?.equippedTraits.HestiaWeaponBoon?.level).toBe(2);
    expect(result.branch.state.traitHistory?.equippedTraits.EchoDoubleLevelBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.events.slice(-2).map((event) => event.kind)).toEqual([
      'traitOffer',
      'levelMutation',
    ]);
  });

  it.each([
    ['missing', undefined, 'echoPomTargetMissing'],
    ['false no-target', null, 'echoPomNoTargetUnavailable'],
    ['lower-level target', 'HestiaWeaponBoon', 'echoPomTargetUnavailable'],
  ] as const)('retains the outer Pom acquisition for a %s child', (_label, target, code) => {
    const history = priorLeveledTraits();
    const option = {
      traitKey: 'EchoDoubleLevelBoon',
      ...(target === undefined ? {} : { echoPomTarget: target }),
    };
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoOffer('option1', [
        option,
        { traitKey: 'DiminishingDodgeBoon' },
        { traitKey: 'DiminishingHealthAndManaBoon' },
      ]),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.EchoDoubleLevelBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.equippedTraits.HestiaWeaponBoon?.level).toBe(2);
    expect(result.findingEntries.map((entry) => entry.finding.code)).toContain(code);
  });

  it('binds the real H Bridge offer, preserves its strict child through codec, and publishes Run State', () => {
    const project = selectGoldenBridge();
    const bridge = project.route.biomes
      .find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)!;
    const offer = bridge.encounters.traitOffersByPhase?.Encounter?.Story_Echo_01;
    expect(offer).toEqual({
      kind: 'traits',
      giverKey: 'Echo',
      options: [
        { traitKey: 'DiminishingDodgeBoon' },
        { traitKey: 'DiminishingHealthAndManaBoon' },
        { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
      ],
      selectedOptionKey: 'option1',
      rarificationActions: [],
    });
    const decoded = decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog);
    expect(decoded.schemaVersion).toBe(PROJECT_DOCUMENT_SCHEMA_VERSION);
    const invalidRarityDocument = JSON.parse(encodeProjectDocument(project)) as JsonRecord;
    const invalidRarityOffer = echoOfferInDocument(invalidRarityDocument);
    ((invalidRarityOffer.options as JsonRecord[])[0] ?? {}).rarity = 'Common';
    expect(() => decodeProjectDocument(invalidRarityDocument, catalog)).toThrow(
      /options\.option1\.rarity: rarityless options have no rarity/,
    );
    const assembly = simulateProjectAssembly(catalog, decoded);
    const h = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'H')!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    expect(
      h.rewards.runStateSnapshots.some(
        (snapshot) => snapshot.traits.equippedTraits.DiminishingDodgeBoon !== undefined,
      ),
    ).toBe(true);
    if (offer?.kind !== 'traits') throw new Error('Echo offer must be traits');
    expect(
      createPreparedProjectCandidateSession(catalog, assembly).evaluate({
        kind: 'echoPomTargetDomain',
        trait: echoOwner,
        value: offer,
        optionKey: 'option3',
      }).kind,
    ).toBe('echoPomTargetDomain');
  });

  it('rejects unknown and non-Pom encoded Echo target children', () => {
    const project = selectGoldenBridge();
    const unknownDocument = JSON.parse(encodeProjectDocument(project)) as JsonRecord;
    const unknownOffer = echoOfferInDocument(unknownDocument);
    const unknownOptions = unknownOffer.options as JsonRecord[];
    unknownOptions[2]!.echoPomTarget = 'UnknownTrait';
    expect(() => decodeProjectDocument(unknownDocument, catalog)).toThrow(
      'unknown trait UnknownTrait',
    );

    const misplaced = JSON.parse(encodeProjectDocument(project)) as JsonRecord;
    const misplacedOffer = echoOfferInDocument(misplaced);
    (misplacedOffer.options as JsonRecord[])[0]!.echoPomTarget = null;
    expect(() => decodeProjectDocument(misplaced, catalog)).toThrow(
      'is supported only by Echo Pom',
    );

    const malformed = JSON.parse(encodeProjectDocument(project)) as JsonRecord;
    const malformedOffer = echoOfferInDocument(malformed);
    (malformedOffer.options as JsonRecord[])[2]!.echoPomTarget = 7;
    expect(() => decodeProjectDocument(malformed, catalog)).toThrow('must be a trait key or null');
  });

  it('retains the real H invalid Pom outer checkpoint and excludes later state', () => {
    let project = selectGoldenBridge();
    const bridge = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)!;
    const offer = bridge.encounters.traitOffersByPhase?.Encounter?.Story_Echo_01;
    if (offer?.kind !== 'traits') throw new Error('Echo offer must be traits');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: Object.freeze({
        ...offer,
        selectedOptionKey: 'option3',
        options: Object.freeze([
          offer.options[0],
          offer.options[1],
          Object.freeze({ ...offer.options[2], echoPomTarget: 'ZeusWeaponBoon' }),
        ]) as AuthoredTraitOfferTraits['options'],
      }),
    });
    const h = simulateProjectAssembly(catalog, project).evaluation.route!.biomes.find(
      (biome) => biome.biomeKey === 'H',
    )!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    const child = createEchoPomTargetAddress(echoOwner, 'option3');
    expect(h.coverage).toMatchObject({ kind: 'prefix', blockedAt: child });
    expect(h.rewards.frontier).toBeDefined();
    // The run-wide Run bag carries one Pom and F's earlier door takes
    // it, so the level-2 trait here is F's own Hestia pick, not an H cage's.
    expect(h.rewards.frontier?.state.traitHistory?.equippedTraits).toMatchObject({
      HestiaWeaponBoon: { level: 2 },
      EchoDoubleLevelBoon: { traitKey: 'EchoDoubleLevelBoon' },
    });
    expect(
      h.rewards.frontier?.state.traitHistory?.equippedTraits.EchoDoubleLevelBoon?.rarity,
    ).toBeUndefined();
    expect(h.rewards.frontier?.state.traitHistory?.equippedTraits.ZeusWeaponBoon).toBeUndefined();
    expect(h.findings).toContainEqual(
      expect.objectContaining({ code: 'echoPomTargetUnavailable', origin: child }),
    );
    // Every published capture precedes the blocked Echo interaction.
    expect(
      h.rewards.runStateSnapshots.some(
        (snapshot) => snapshot.traits.equippedTraits.EchoDoubleLevelBoon !== undefined,
      ),
    ).toBe(false);
    expect(
      h.rewards.runStateAvailability.some((entry) => entry.availability === 'unavailable'),
    ).toBe(true);
    expect(
      project
        .route!.biomes.find((biome) => biome.biomeKey === 'H')!
        .topology!.occurrences.some(
          (occurrence) => occurrence.occurrenceId === 'golden-h-combat05',
        ),
    ).toBe(true);
    expect(
      h.rewards.frontier?.events.some(
        (event) =>
          'occurrenceId' in event.origin && event.origin.occurrenceId === 'golden-h-combat05',
      ),
    ).toBe(false);
  });
});

describe('Echo Gate B Boon Boon Boon', () => {
  it('publishes the source-resolved domain, exact equipped rarities, and Common floor', () => {
    const outcomes = echoLastRunBoonOutcomes(
      catalog,
      traitFrontierState(createTraitHistoryState()),
      {},
    );
    expect([...new Set(outcomes.map((outcome) => outcome.option.giverKey))]).toEqual([
      'Aphrodite',
      'Apollo',
      'Ares',
      'Demeter',
      'Hephaestus',
      'Hera',
      'Hestia',
      'Poseidon',
      'Zeus',
      'Hermes',
      'Artemis',
      'Athena',
      'Dionysus',
    ]);
    expect([...new Set(outcomes.map((outcome) => outcome.option.rarity))]).toEqual([
      'Common',
      'Rare',
      'Epic',
      'Heroic',
      'Legendary',
      'Duo',
    ]);
    expect(
      outcomes
        .filter((outcome) => outcome.option.traitKey === 'SprintEchoBoon')
        .map((outcome) => outcome.option.giverKey),
    ).toEqual(['Aphrodite', 'Zeus']);

    const floorHistory = Object.freeze({
      ...createTraitHistoryState(),
      properUpbringingActive: true as const,
    });
    const floored = echoLastRunBoonOutcomes(catalog, traitFrontierState(floorHistory), {}).find(
      (outcome) =>
        outcome.option.giverKey === 'Aphrodite' &&
        outcome.option.traitKey === 'AphroditeWeaponBoon' &&
        outcome.option.rarity === 'Common',
    );
    expect(floored).toMatchObject({ effectiveRarity: 'Rare', assessment: { legal: true } });
  });

  it('keeps nested Athena candidates authorable without an outer Death Defiance condition', () => {
    const history = createTraitHistoryState();
    const child = echoBoonChild(
      Object.freeze([
        { giverKey: 'Athena', traitKey: 'DeathDefianceRefillBoon', rarity: 'Common' },
      ]),
    );
    const capability = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: traitFrontierState(history),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    ).at(echoOwner);
    const firstAthena = capability
      ?.echoLastRunBoon(echoBoonOffer(child), 'option1')
      ?.find((outcome) => outcome.option.traitKey === 'DeathDefianceRefillBoon');
    const secondAthena = capability
      ?.echoLastRunBoon(echoBoonOffer(child), 'option1')
      ?.find((outcome) => outcome.option.traitKey === 'DeathDefianceRefillBoon');
    expect(firstAthena).toMatchObject({ assessment: { legal: true } });
    expect(secondAthena).toMatchObject({ assessment: { legal: true } });
    const uninvestedTaskForce = capability
      ?.echoLastRunBoon(echoBoonOffer(child), 'option1')
      ?.find((outcome) => outcome.option.traitKey === 'OlympianSpellCountBoon');
    expect(uninvestedTaskForce).toMatchObject({ assessment: { legal: false } });
    const settledCapability = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: withInvestedHexOlympianTalent(traitFrontierState(history)),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    ).at(echoOwner);
    expect(
      settledCapability
        ?.echoLastRunBoon(echoBoonOffer(child), 'option1')
        ?.find((outcome) => outcome.option.traitKey === 'OlympianSpellCountBoon'),
    ).toMatchObject({ assessment: { legal: true } });

    const onlyAthena = Object.freeze({
      ...history,
      bannedTraitKeys: Object.freeze([
        ...new Set(
          catalog.echoLastRunBoon.variants.values
            .map((variant) => variant.traitKey)
            .filter((traitKey) => traitKey !== 'DeathDefianceRefillBoon'),
        ),
      ]),
    });
    expect(
      assessTraitOption(catalog, 'EchoLastRunBoon', traitFrontierState(onlyAthena), {
        resolvedProviderKey: 'Echo',
      }).legal,
    ).toBe(true);

    const rejected = settleEncounterTraitOffer(
      catalog,
      baseBranch(),
      echoOwner.owner,
      echoBoonOffer(child),
      10,
      'encounterCompleted',
    );
    expect(rejected.branch.state.traitHistory?.equippedTraits.EchoLastRunBoon).toBeDefined();
    expect(
      rejected.branch.state.traitHistory?.equippedTraits.DeathDefianceRefillBoon,
    ).toMatchObject({
      giverKey: 'Athena',
      rarity: 'Common',
    });
    const accepted = settleEncounterTraitOffer(
      catalog,
      baseBranch(),
      echoOwner.owner,
      echoBoonOffer(child),
      10,
      'encounterCompleted',
    );
    expect(
      accepted.branch.state.traitHistory?.equippedTraits.DeathDefianceRefillBoon,
    ).toMatchObject({
      giverKey: 'Athena',
      rarity: 'Common',
    });
  });

  it('publishes row-distinct transient domains without choosing an append default', () => {
    const project = completeGoldenFGHProject();
    const history = createTraitHistoryState();
    const child = echoBoonChild(
      Object.freeze([
        { giverKey: 'Zeus', traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
        { giverKey: 'Apollo', traitKey: 'ApolloWeaponBoon', rarity: 'Rare' },
      ] as const),
    );
    const artifacts = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: traitFrontierState(history),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    );
    const domain = evaluateEchoLastRunBoonDomain(
      catalog,
      project,
      simulateProjectAssembly(catalog, project).evaluation,
      artifacts,
      {
        kind: 'echoLastRunBoonDomain',
        trait: echoOwner,
        value: echoBoonOffer(child),
        optionKey: 'option1',
      },
    );
    if (domain.kind !== 'echoLastRunBoonDomain') throw new Error('Echo domain is unavailable');
    const firstRow = echoLastRunBoonTraitCandidatesForRow(
      domain.result.candidates,
      ['ApolloWeaponBoon'],
      { giverKey: 'Zeus', traitKey: 'ZeusWeaponBoon' },
    );
    expect(
      firstRow.find((candidate) => candidate.value.traitKey === 'ZeusWeaponBoon'),
    ).toMatchObject({ selected: true });
    expect(
      firstRow.find((candidate) => candidate.value.traitKey === 'ApolloWeaponBoon')?.support,
    ).toBe('impossible');
    const newRow = echoLastRunBoonTraitCandidatesForRow(
      domain.result.candidates,
      ['ZeusWeaponBoon', 'ApolloWeaponBoon'],
      undefined,
    );
    expect(
      newRow.filter((candidate) =>
        ['ZeusWeaponBoon', 'ApolloWeaponBoon'].includes(candidate.value.traitKey),
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ support: 'impossible' }),
        expect.objectContaining({ support: 'impossible' }),
      ]),
    );
    const duoVariants = echoLastRunBoonTraitCandidatesForRow(
      domain.result.candidates,
      ['SprintEchoBoon'],
      undefined,
    ).filter((candidate) => candidate.value.traitKey === 'SprintEchoBoon');
    expect(duoVariants.map((candidate) => candidate.value.giverKey)).toEqual(['Aphrodite', 'Zeus']);
    expect(duoVariants.every((candidate) => candidate.support === 'impossible')).toBe(true);
    const exhausted = evaluateEchoLastRunBoonDraftSupport(
      domain.result.candidates.filter((candidate) =>
        ['ZeusWeaponBoon', 'ApolloWeaponBoon'].includes(candidate.option.traitKey),
      ),
      [
        { giverKey: 'Zeus', traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
        { giverKey: 'Apollo', traitKey: 'ApolloWeaponBoon', rarity: 'Rare' },
      ],
      0,
    );
    expect(exhausted).toMatchObject({
      rowSupport: [true, true],
      complete: true,
      remainingTraitIdentities: [],
      canAppend: false,
    });
    const prefix = Object.freeze({
      giverKey: 'Hera',
      traitKey: 'AllElementalBoon',
      rarity: 'Legendary' as const,
      allTogetherResult: Object.freeze({ earth: null, fire: null, air: null, water: null }),
    });
    const candidates = domain.result.candidates;
    const first = nextEchoLastRunBoonDraft(candidates, [prefix], 0)!;
    expect(first.rows).toEqual([prefix, {}]);
    expect(first.rows[0]).toBe(prefix);
    const full = nextEchoLastRunBoonDraft(candidates, first.rows, 1)!;
    expect(full).toEqual({ rows: [prefix, {}, {}], selectedIndex: 1 });
    expect(full.rows[0]?.allTogetherResult).toBe(prefix.allTogetherResult);
    expect(nextEchoLastRunBoonDraft(candidates, full.rows, 1)).toBeUndefined();
    expect(nextEchoLastRunBoonDraft([], first.rows, 0)).toBeUndefined();
    expect(nextEchoLastRunBoonDraft(candidates, [], 0)).toBeUndefined();
    expect(nextEchoLastRunBoonDraft(candidates, [{}, {}, {}, {}], 0)).toBeUndefined();
    for (const selectedIndex of [0, 1, 2]) {
      const removed = previousEchoLastRunBoonDraft(full.rows, selectedIndex)!;
      expect(removed).toEqual({ rows: [prefix, {}], selectedIndex: Math.min(selectedIndex, 1) });
      expect(removed.rows[0]).toBe(prefix);
    }
    const targeted = Object.freeze({
      giverKey: 'Hera',
      traitKey: 'BoonDecayBoon',
      targetTraitKey: 'ZeusWeaponBoon',
    });
    const natural = Object.freeze({
      giverKey: 'Demeter',
      traitKey: 'GoodStuffBoon',
      naturalSelectionTargets: ['ZeusWeaponBoon'] as const,
    });
    expect(previousEchoLastRunBoonDraft([targeted, natural, {}], 2)?.rows).toEqual([
      targeted,
      natural,
    ]);
    expect(previousEchoLastRunBoonDraft([{}], 0)).toBeUndefined();
    expect(previousEchoLastRunBoonDraft([], 0)).toBeUndefined();
    expect(previousEchoLastRunBoonDraft([{}, {}, {}, {}], 0)).toBeUndefined();
  });

  it('retains only current-run BBB replay exclusions after bypassing ordinary prerequisites', () => {
    const empty = echoLastRunBoonOutcomes(
      catalog,
      traitFrontierState(createTraitHistoryState()),
      {},
    );
    expect(
      empty.find(
        (outcome) =>
          outcome.option.giverKey === 'Aphrodite' &&
          outcome.option.traitKey === 'WeakPotencyBoon' &&
          outcome.option.rarity === 'Common',
      ),
    ).toMatchObject({ assessment: { legal: true } });
    expect(
      catalog.echoLastRunBoon.variants.values.some((variant) => variant.giverKey === 'Hades'),
    ).toBe(false);

    const equipped = echoLastRunBoonOutcomes(
      catalog,
      traitFrontierState(
        historyFromTraits([
          { giverKey: 'Aphrodite', traitKey: 'WeakPotencyBoon', rarity: 'Common' },
        ]),
      ),
      {},
    ).find((outcome) => outcome.option.traitKey === 'WeakPotencyBoon');
    expect(equipped).toMatchObject({
      assessment: {
        legal: false,
        findings: expect.arrayContaining([expect.objectContaining({ code: 'alreadyEquipped' })]),
      },
    });

    const occupied = echoLastRunBoonOutcomes(
      catalog,
      traitFrontierState(
        historyFromTraits([{ giverKey: 'Zeus', traitKey: 'ZeusWeaponBoon', rarity: 'Common' }]),
      ),
      {},
    ).find(
      (outcome) =>
        outcome.option.giverKey === 'Aphrodite' &&
        outcome.option.traitKey === 'AphroditeWeaponBoon' &&
        outcome.option.rarity === 'Common',
    );
    expect(occupied).toMatchObject({
      assessment: {
        legal: false,
        findings: expect.arrayContaining([expect.objectContaining({ code: 'occupiedBoonSlot' })]),
      },
    });

    const banned = echoLastRunBoonOutcomes(
      catalog,
      traitFrontierState(
        Object.freeze({
          ...createTraitHistoryState(),
          bannedTraitKeys: Object.freeze(['WeakPotencyBoon']),
        }),
      ),
      {},
    ).find((outcome) => outcome.option.traitKey === 'WeakPotencyBoon');
    expect(banned).toMatchObject({
      assessment: {
        legal: false,
        findings: expect.arrayContaining([expect.objectContaining({ code: 'bannedTrait' })]),
      },
    });
  });

  it('bypasses linked groups but retains exact eligibility at its pre-choice context', () => {
    const outcome = (
      traitKey: string,
      history: ReturnType<typeof createTraitHistoryState>,
      context: Parameters<typeof echoLastRunBoonOutcomes>[2] & {
        readonly investedHexOlympianTalent?: boolean;
      },
    ) => {
      const { investedHexOlympianTalent, ...source } = context;
      const state = traitFrontierState(history);
      const value = echoLastRunBoonOutcomes(
        catalog,
        investedHexOlympianTalent === true ? withInvestedHexOlympianTalent(state) : state,
        source,
      ).find((candidate) => candidate.option.traitKey === traitKey);
      expect(value).toBeDefined();
      return value!;
    };
    const empty = createTraitHistoryState();

    expect(outcome('WeakPotencyBoon', empty, {}).assessment.legal).toBe(true);
    expect(outcome('SprintEchoBoon', empty, { devotionRoom: false }).assessment.legal).toBe(true);
    expect(outcome('SprintEchoBoon', empty, { devotionRoom: true }).assessment).toMatchObject({
      legal: false,
      findings: expect.arrayContaining([expect.objectContaining({ code: 'offerContext' })]),
    });
    expect(outcome('PlantHealthBoon', empty, { blockGiftBoons: true }).assessment.legal).toBe(
      false,
    );
    expect(outcome('OlympianSpellCountBoon', empty, {}).assessment.legal).toBe(false);
    expect(
      outcome('OlympianSpellCountBoon', empty, { investedHexOlympianTalent: true }).assessment
        .legal,
    ).toBe(true);

    const fireHistory = historyFromTraits([
      { giverKey: 'Apollo', traitKey: 'ApolloCastBoon', rarity: 'Common' },
      { giverKey: 'Apollo', traitKey: 'ApolloSprintBoon', rarity: 'Common' },
    ]);
    expect(outcome('ElementalRallyBoon', empty, {}).assessment.legal).toBe(false);
    expect(outcome('ElementalRallyBoon', fireHistory, {}).assessment.legal).toBe(true);
    expect(outcome('CastProjectileBoon', empty, {}).assessment.legal).toBe(true);
    expect(
      outcome(
        'CastProjectileBoon',
        historyFromTraits([{ giverKey: 'Zeus', traitKey: 'CastAnywhereBoon', rarity: 'Common' }]),
        {},
      ).assessment.legal,
    ).toBe(false);
  });

  it('publishes Bridal Glow targets and retains its missing acquisition detail after the outer trait', () => {
    const history = historyFromTraits([
      { giverKey: 'Hephaestus', traitKey: 'HephaestusWeaponBoon', rarity: 'Common' },
    ]);
    const capability = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: traitFrontierState(history),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    ).at(echoOwner);
    const offer = echoBoonOffer(
      echoBoonChild(
        Object.freeze([{ giverKey: 'Hera', traitKey: 'BoonDecayBoon', rarity: 'Heroic' }]),
      ),
    );
    const outcome = capability
      ?.echoLastRunBoon(offer, 'option1')
      ?.find(
        (candidate) =>
          candidate.option.giverKey === 'Hera' &&
          candidate.option.traitKey === 'BoonDecayBoon' &&
          candidate.option.rarity === 'Heroic',
      );
    expect(outcome).toMatchObject({
      assessment: { legal: true },
      targetTraitKeys: ['HephaestusWeaponBoon'],
    });
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      offer,
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.EchoLastRunBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.equippedTraits.BoonDecayBoon).toBeUndefined();
    expect(result.branch.state.traitHistory?.equippedTraits.HephaestusWeaponBoon).toMatchObject({
      rarity: 'Common',
      level: 1,
    });
    expect(result.branch.state.rewardHistory.lootTypeHistory).toEqual({});
    expect(result.findingEntries.map((entry) => entry.finding)).toContainEqual(
      expect.objectContaining({
        code: 'targetedAcquisitionTargetMissing',
        origin: createEchoLastRunBoonAddress(echoOwner, 'option1'),
      }),
    );
  });

  it('publishes the selected Echo carrier domain from the same pre-acquisition frontier', () => {
    const project = completeGoldenFGHProject();
    const history = historyFromTraits([
      { giverKey: 'Hera', traitKey: 'HeraWeaponBoon', rarity: 'Common' },
      { giverKey: 'Hera', traitKey: 'CommonGlobalDamageBoon', rarity: 'Common' },
      { giverKey: 'Hera', traitKey: 'DamageSharePotencyBoon', rarity: 'Common' },
    ]);
    const artifacts = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: traitFrontierState(history),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    );
    const allTogether = evaluateEchoLastRunBoonDomain(
      catalog,
      project,
      simulateProjectAssembly(catalog, project).evaluation,
      artifacts,
      {
        kind: 'echoLastRunBoonDomain',
        trait: echoOwner,
        value: echoBoonOffer(
          echoBoonChild(
            Object.freeze([
              { giverKey: 'Hera', traitKey: 'AllElementalBoon', rarity: 'Legendary' },
            ]),
          ),
        ),
        optionKey: 'option1',
      },
    );
    expect(allTogether).toMatchObject({
      kind: 'echoLastRunBoonDomain',
      result: {
        selectedCarrier: {
          kind: 'allTogether',
          complete: false,
          sets: [{ setKey: 'earth' }, { setKey: 'fire' }, { setKey: 'air' }, { setKey: 'water' }],
        },
      },
    });

    const naturalHistory = historyFromTraits([
      { giverKey: 'Apollo', traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
    ]);
    const naturalArtifacts = createTraitOfferCandidateArtifacts(
      catalog,
      openTimeTraitOfferContexts(
        new Map([
          [
            semanticAddressKey(echoOwner),
            [
              Object.freeze({
                state: traitFrontierState(naturalHistory),
                source: Object.freeze({ resolvedProviderKey: 'Echo' }),
              }),
            ],
          ],
        ]),
      ),
    );
    const natural = evaluateEchoLastRunBoonDomain(
      catalog,
      project,
      simulateProjectAssembly(catalog, project).evaluation,
      naturalArtifacts,
      {
        kind: 'echoLastRunBoonDomain',
        trait: echoOwner,
        value: echoBoonOffer(
          echoBoonChild(
            Object.freeze([{ giverKey: 'Demeter', traitKey: 'GoodStuffBoon', rarity: 'Duo' }]),
          ),
        ),
        optionKey: 'option1',
      },
    );
    expect(natural).toMatchObject({
      kind: 'echoLastRunBoonDomain',
      result: {
        selectedCarrier: {
          kind: 'naturalSelection',
          slotCount: 8,
          complete: false,
          supported: false,
          nextTargetCandidates: [
            expect.objectContaining({ value: 'ApolloWeaponBoon', support: 'forced' }),
          ],
        },
      },
    });
  });

  it('keeps fallback-only Bridal Glow targets out of BBB availability', () => {
    const history = historyFromTraits([
      { giverKey: 'Hephaestus', traitKey: 'HephaestusWeaponBoon', rarity: 'Heroic' },
    ]);
    const outcome = echoLastRunBoonOutcomes(catalog, traitFrontierState(history), {}).find(
      (candidate) =>
        candidate.option.giverKey === 'Hera' &&
        candidate.option.traitKey === 'BoonDecayBoon' &&
        candidate.option.rarity === 'Common',
    );
    expect(outcome).toMatchObject({
      targetTraitKeys: [],
      assessment: {
        legal: false,
        findings: expect.arrayContaining([
          expect.objectContaining({ code: 'targetedAcquisitionNoEligibleTarget' }),
        ]),
      },
    });
  });

  it('reuses Bridal Glow acquisition semantics for the selected Echo outcome', () => {
    const history = historyFromTraits([
      { giverKey: 'Hephaestus', traitKey: 'HephaestusWeaponBoon', rarity: 'Common' },
    ]);
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            {
              giverKey: 'Hera',
              traitKey: 'BoonDecayBoon',
              rarity: 'Common',
              targetTraitKey: 'HephaestusWeaponBoon',
            },
          ]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.BoonDecayBoon).toMatchObject({
      giverKey: 'Hera',
      rarity: 'Common',
    });
    expect(result.branch.state.traitHistory?.events.at(-2)).toMatchObject({
      kind: 'traitOffer',
      targetedAcquisitionTransition: {
        kind: 'promoteGodTraitToHeroic',
        targetTraitKey: 'HephaestusWeaponBoon',
      },
    });
    expect(result.branch.state.traitHistory?.equippedTraits.HephaestusWeaponBoon).toMatchObject({
      rarity: 'Heroic',
      level: 2,
    });
    const promoted = settleFountainRarityMutation(
      catalog,
      result.branch.state.traitHistory!,
      echoOwner.owner,
      11,
      'BoonDecayBoon',
    );
    expect(promoted.legal).toBe(true);
    expect(promoted.history.equippedTraits.HephaestusWeaponBoon).toMatchObject({
      rarity: 'Heroic',
      level: 5,
    });
    expect(result.branch.state.rewardHistory.lootTypeHistory.HeraUpgrade).toBe(1);
  });

  it('reuses All Together direct grants for the selected Echo outcome', () => {
    const allTogetherResult = Object.freeze({
      earth: 'ElementalDamageBoon',
      fire: 'ElementalBaseDamageBoon',
      air: 'ElementalDamageFloorBoon',
      water: 'ElementalHealthBoon',
    });
    const history = historyFromTraits([
      { giverKey: 'Hera', traitKey: 'HeraWeaponBoon', rarity: 'Common' },
      { giverKey: 'Hera', traitKey: 'CommonGlobalDamageBoon', rarity: 'Common' },
      { giverKey: 'Hera', traitKey: 'DamageSharePotencyBoon', rarity: 'Common' },
    ]);
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            {
              giverKey: 'Hera',
              traitKey: 'AllElementalBoon',
              rarity: 'Legendary',
              allTogetherResult,
            },
          ]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.AllElementalBoon).toBeDefined();
    for (const traitKey of Object.values(allTogetherResult))
      expect(result.branch.state.traitHistory?.equippedTraits[traitKey]).toBeDefined();
  });

  it('retains a nested All Together child finding at its exact repair checkpoint', () => {
    const history = historyFromTraits([
      { giverKey: 'Hera', traitKey: 'HeraWeaponBoon', rarity: 'Common' },
      { giverKey: 'Hera', traitKey: 'CommonGlobalDamageBoon', rarity: 'Common' },
      { giverKey: 'Hera', traitKey: 'DamageSharePotencyBoon', rarity: 'Common' },
    ]);
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([{ giverKey: 'Hera', traitKey: 'AllElementalBoon', rarity: 'Legendary' }]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    if (result.blockedChild === undefined)
      throw new Error('nested All Together checkpoint missing');
    expect(result.blockedChild.address).toEqual(createEchoLastRunBoonAddress(echoOwner, 'option1'));
    expect(result.findingEntries).toContainEqual(
      expect.objectContaining({
        finding: expect.objectContaining({
          code: 'allTogetherResultMissing',
          origin: result.blockedChild.address,
        }),
      }),
    );
  });

  it('reuses Natural Selection target order for the selected Echo outcome', () => {
    const target = 'ApolloWeaponBoon';
    const history = historyFromTraits([{ giverKey: 'Apollo', traitKey: target, rarity: 'Common' }]);
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            {
              giverKey: 'Demeter',
              traitKey: 'GoodStuffBoon',
              rarity: 'Duo',
              naturalSelectionTargets: [
                target,
                target,
                target,
                target,
                target,
                target,
                target,
                target,
              ] as const,
            },
          ]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.GoodStuffBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.equippedTraits[target]).toMatchObject({ level: 9 });
  });

  it('requires targeted detail only from the selected nested row', () => {
    const history = historyFromTraits([
      { giverKey: 'Hephaestus', traitKey: 'HephaestusWeaponBoon', rarity: 'Common' },
    ]);
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            { giverKey: 'Apollo', traitKey: 'ApolloCastBoon', rarity: 'Common' },
            { giverKey: 'Hera', traitKey: 'BoonDecayBoon', rarity: 'Heroic' },
          ] as const),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.EchoLastRunBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.equippedTraits.ApolloCastBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.equippedTraits.BoonDecayBoon).toBeUndefined();
    expect(result.findingEntries.map((entry) => entry.finding)).not.toContainEqual(
      expect.objectContaining({ code: 'targetedAcquisitionTargetMissing' }),
    );
  });

  it('reuses Cherished Heirloom current-keepsake acquisition semantics', () => {
    const history = historyFromTraits([
      { giverKey: 'Demeter', traitKey: 'DemeterWeaponBoon', rarity: 'Common' },
      { giverKey: 'Hera', traitKey: 'HeraCastBoon', rarity: 'Common' },
    ]);
    const initial = baseBranch(history);
    const keepsakes = createKeepsakeState(catalog, 'GoldifyKeepsake', initial.state.arcanaFear);
    const result = settleEncounterTraitOffer(
      catalog,
      Object.freeze({
        ...initial,
        state: Object.freeze({ ...initial.state, keepsakes: keepsakes }),
      }),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([{ giverKey: 'Demeter', traitKey: 'KeepsakeLevelBoon', rarity: 'Duo' }]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.KeepsakeLevelBoon).toMatchObject({
      giverKey: 'Demeter',
      rarity: 'Duo',
    });
    expect(keepsakes.timePiece?.remainingCharges).toBe(4);
    expect(result.branch.state.keepsakes.timePiece?.remainingCharges).toBe(5);
    expect(result.branch.state.rewardHistory.lootTypeHistory.DemeterUpgrade).toBe(1);
  });

  it('does not consume Calling Card or create Vow of Denial bans for the direct nested result', () => {
    const defaults = createDefaultRouteLoadout(catalog);
    const arcanaFear = createArcanaFearState(catalog, {
      ...defaults,
      fearRanks: { ...defaults.fearRanks, BanUnpickedBoonsShrineUpgrade: 1 },
    });
    const initialized = initializeTestRewardBranch();
    const keepsakes = createKeepsakeState(catalog, 'RarifyKeepsake', arcanaFear);
    const branch = Object.freeze({
      ...initialized,
      state: Object.freeze({ ...initialized.state, arcanaFear: arcanaFear, keepsakes: keepsakes }),
    });
    const result = settleEncounterTraitOffer(
      catalog,
      branch,
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            { giverKey: 'Aphrodite', traitKey: 'AphroditeWeaponBoon', rarity: 'Common' },
          ]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.keepsakes.callingCard).toEqual(keepsakes.callingCard);
    expect(result.branch.state.traitHistory?.bannedTraitKeys).toEqual([]);
    expect(result.branch.state.traitHistory?.equippedTraits.AphroditeWeaponBoon).toBeDefined();
  });

  it('forbids ordinary slot replacement and makes an exhausted nested domain disable the outer row', () => {
    const occupied = historyFromTraits([
      { giverKey: 'Apollo', traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
    ]);
    const aphroditeWeapon = echoLastRunBoonOutcomes(catalog, traitFrontierState(occupied), {}).find(
      (outcome) =>
        outcome.option.giverKey === 'Aphrodite' &&
        outcome.option.traitKey === 'AphroditeWeaponBoon' &&
        outcome.option.rarity === 'Rare',
    );
    expect(aphroditeWeapon).toMatchObject({
      assessment: {
        legal: false,
        findings: expect.arrayContaining([expect.objectContaining({ code: 'occupiedBoonSlot' })]),
      },
    });
    expect(aphroditeWeapon?.assessment.replacementTransition).toBeUndefined();

    const allTraitKeys = [
      ...new Set(catalog.echoLastRunBoon.variants.values.map((variant) => variant.traitKey)),
    ];
    const exhausted = Object.freeze({
      ...createTraitHistoryState(),
      bannedTraitKeys: Object.freeze(allTraitKeys),
    });
    expect(
      assessTraitOption(catalog, 'EchoLastRunBoon', traitFrontierState(exhausted), {
        resolvedProviderKey: 'Echo',
      }).findings,
    ).toContainEqual(
      expect.objectContaining({ code: 'offerContext', detail: 'echoLastRunBoonEmpty' }),
    );
  });

  it('retains an invalid selected child after the outer acquisition without mutating source history', () => {
    const history = historyFromTraits([
      { giverKey: 'Aphrodite', traitKey: 'HighHealthOffenseBoon', rarity: 'Common' },
    ]);
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            { giverKey: 'Aphrodite', traitKey: 'HighHealthOffenseBoon', rarity: 'Heroic' },
            { giverKey: 'Zeus', traitKey: 'ZeusRetaliateBoon', rarity: 'Common' },
          ] as const),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.EchoLastRunBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.equippedTraits.ZeusRetaliateBoon).toBeUndefined();
    expect(result.branch.state.rewardHistory.lootTypeHistory).toEqual({});
    expect(result.findingEntries.map((entry) => entry.finding)).toContainEqual(
      expect.objectContaining({
        code: 'echoLastRunBoonOptionUnavailable',
        origin: createEchoLastRunBoonAddress(echoOwner, 'option1'),
      }),
    );
  });

  it('requires an invested Olympian talent for the reached Echo child, not a starting Hex', () => {
    const child = echoBoonChild(
      Object.freeze([{ giverKey: 'Athena', traitKey: 'OlympianSpellCountBoon', rarity: 'Common' }]),
    );
    const startingHex = recordAspectStartingTrait(
      catalog,
      createTraitHistoryState(),
      echoOwner.owner,
      {
        aspectKey: 'SuitHexAspect',
      },
    );
    const withoutSpellDrop = settleEncounterTraitOffer(
      catalog,
      baseBranch(startingHex),
      echoOwner.owner,
      echoBoonOffer(child),
      10,
      'encounterCompleted',
    );
    expect(
      withoutSpellDrop.branch.state.traitHistory?.equippedTraits.OlympianSpellCountBoon,
    ).toBeUndefined();
    expect(withoutSpellDrop.findingEntries.map((entry) => entry.finding)).toContainEqual(
      expect.objectContaining({ code: 'echoLastRunBoonOptionUnavailable' }),
    );

    const branch = baseBranch(startingHex);
    const invested = Object.freeze({
      ...branch,
      state: withInvestedHexOlympianTalent(branch.state),
    });
    const withSpellDrop = settleEncounterTraitOffer(
      catalog,
      invested,
      echoOwner.owner,
      echoBoonOffer(child),
      10,
      'encounterCompleted',
    );
    expect(withSpellDrop.findingEntries).toHaveLength(0);
    expect(
      withSpellDrop.branch.state.traitHistory?.equippedTraits.OlympianSpellCountBoon,
    ).toMatchObject({
      giverKey: 'Athena',
      rarity: 'Common',
    });
    const selected = selectedTraitOfferProducts(withSpellDrop.branch, [], catalog);
    expect(
      selected.candidateContexts.get(semanticAddressKey(echoOwner))?.state.hexProgress
        .investedNodeKeys,
    ).toEqual(invested.state.hexProgress.investedNodeKeys);
  });

  it('retains a valid selection with an invalid unselected row before any nested mutation', () => {
    const history = historyFromTraits([
      { giverKey: 'Aphrodite', traitKey: 'HighHealthOffenseBoon', rarity: 'Common' },
    ]);
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(history),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            { giverKey: 'Zeus', traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
            { giverKey: 'Aphrodite', traitKey: 'HighHealthOffenseBoon', rarity: 'Heroic' },
          ] as const),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.EchoLastRunBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.equippedTraits.ZeusWeaponBoon).toBeUndefined();
    expect(result.branch.state.rewardHistory.lootTypeHistory).toEqual({});
    expect(result.findingEntries.map((entry) => entry.finding)).toContainEqual(
      expect.objectContaining({
        code: 'echoLastRunBoonOptionUnavailable',
        evidence: expect.objectContaining({
          detail: 'Aphrodite:HighHealthOffenseBoon:Heroic',
        }),
        origin: createEchoLastRunBoonAddress(echoOwner, 'option1'),
      }),
    );
  });

  it('retains a missing child as an exact repair checkpoint after the outer acquisition', () => {
    const result = settleEncounterTraitOffer(
      catalog,
      baseBranch(),
      echoOwner.owner,
      echoBoonOffer(),
      10,
      'encounterCompleted',
    );
    expect(result.branch.state.traitHistory?.equippedTraits.EchoLastRunBoon).toBeDefined();
    expect(result.branch.state.traitHistory?.events).toHaveLength(1);
    expect(result.branch.state.rewardHistory.lootTypeHistory).toEqual({});
    expect(result.findingEntries.map((entry) => entry.finding)).toContainEqual(
      expect.objectContaining({
        code: 'echoLastRunBoonMissing',
        origin: createEchoLastRunBoonAddress(echoOwner, 'option1'),
      }),
    );
  });

  it('records only the selected source, preserves present membership, and expands a capped pool', () => {
    const child = echoBoonChild(
      Object.freeze([
        { giverKey: 'Zeus', traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
        { giverKey: 'Apollo', traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
      ] as const),
    );
    const cappedSources = ['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'DemeterUpgrade'];
    const expanded = settleEncounterTraitOffer(
      catalog,
      baseBranchWithSources(cappedSources),
      echoOwner.owner,
      echoBoonOffer(child),
      10,
      'encounterCompleted',
    );
    expect(expanded.branch.state.rewardHistory.lootTypeHistory).toMatchObject({
      AphroditeUpgrade: 1,
      ApolloUpgrade: 1,
      AresUpgrade: 1,
      DemeterUpgrade: 1,
      ZeusUpgrade: 1,
    });
    expect(ordinaryPoolFor(expanded.branch.state.rewardHistory)).toEqual([
      'AphroditeUpgrade',
      'ApolloUpgrade',
      'AresUpgrade',
      'DemeterUpgrade',
      'ZeusUpgrade',
    ]);

    const present = settleEncounterTraitOffer(
      catalog,
      baseBranchWithSources(['ZeusUpgrade']),
      echoOwner.owner,
      echoBoonOffer(child),
      10,
      'encounterCompleted',
    );
    expect(present.branch.state.rewardHistory.lootTypeHistory).toEqual({ ZeusUpgrade: 2 });
    expect(Object.keys(present.branch.state.rewardHistory.lootTypeHistory)).toEqual([
      'ZeusUpgrade',
    ]);
  });

  it.each([
    ['Aphrodite', 'AphroditeUpgrade'],
    ['Zeus', 'ZeusUpgrade'],
  ] as const)(
    'preserves the chosen %s identity for one Duo and never records both partners',
    (giverKey, expectedSource) => {
      const history = historyFromTraits([
        { giverKey: 'Aphrodite', traitKey: 'AphroditeWeaponBoon', rarity: 'Common' },
        { giverKey: 'Zeus', traitKey: 'ZeusSpecialBoon', rarity: 'Common' },
      ]);
      const result = settleEncounterTraitOffer(
        catalog,
        baseBranch(history),
        echoOwner.owner,
        echoBoonOffer(
          echoBoonChild(Object.freeze([{ giverKey, traitKey: 'SprintEchoBoon', rarity: 'Duo' }])),
        ),
        10,
        'encounterCompleted',
      );
      expect(result.branch.state.traitHistory?.equippedTraits.SprintEchoBoon).toMatchObject({
        giverKey,
      });
      expect(result.branch.state.rewardHistory.lootTypeHistory).toEqual({ [expectedSource]: 1 });
    },
  );

  it('applies source-specific non-ordinary history without entering the ordinary pool', () => {
    const hermes = settleEncounterTraitOffer(
      catalog,
      baseBranch(),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([{ giverKey: 'Hermes', traitKey: 'DodgeChanceBoon', rarity: 'Common' }]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(hermes.branch.state.rewardHistory.lootTypeHistory).toEqual({ HermesUpgrade: 1 });
    expect(ordinaryPoolFor(hermes.branch.state.rewardHistory)).not.toContain('HermesUpgrade');

    const artemis = settleEncounterTraitOffer(
      catalog,
      baseBranch(),
      echoOwner.owner,
      echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            { giverKey: 'Artemis', traitKey: 'SupportingFireBoon', rarity: 'Heroic' },
          ]),
        ),
      ),
      10,
      'encounterCompleted',
    );
    expect(artemis.branch.state.rewardHistory.lootTypeHistory).toEqual({});
  });

  it('round-trips the strict child and rejects malformed cardinality, sources, rarities, and Duo duplicates', () => {
    let project = selectGoldenBridge();
    const bridge = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)!;
    const existing = bridge.encounters.traitOffersByPhase?.Encounter?.Story_Echo_01;
    if (existing?.kind !== 'traits') throw new Error('Echo offer is missing');
    const valid = echoBoonOffer(
      echoBoonChild(
        Object.freeze([
          {
            giverKey: 'Hera',
            traitKey: 'BoonDecayBoon',
            rarity: 'Heroic',
            targetTraitKey: 'HephaestusWeaponBoon',
          },
          {
            giverKey: 'Hera',
            traitKey: 'AllElementalBoon',
            rarity: 'Legendary',
            allTogetherResult: {
              earth: 'ElementalDamageBoon',
              fire: 'ElementalBaseDamageBoon',
              air: 'ElementalDamageFloorBoon',
              water: 'ElementalHealthBoon',
            },
          },
          {
            giverKey: 'Demeter',
            traitKey: 'GoodStuffBoon',
            rarity: 'Duo',
            naturalSelectionTargets: ['HephaestusWeaponBoon'],
          },
        ] as const),
        'option1',
      ),
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: valid,
    });
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );

    const malformed = (mutate: (child: JsonRecord) => void): JsonRecord => {
      const document = JSON.parse(encodeProjectDocument(project)) as JsonRecord;
      const option = (echoOfferInDocument(document).options as JsonRecord[])[0]!;
      const child = option.echoLastRunBoon as JsonRecord;
      mutate(child);
      return document;
    };
    expect(() =>
      decodeProjectDocument(
        malformed((child) => {
          child.options = [];
        }),
        catalog,
      ),
    ).toThrow(/must contain one to three options/);
    expect(() =>
      decodeProjectDocument(
        malformed((child) => {
          child.options = [
            { giverKey: 'Aphrodite', traitKey: 'SprintEchoBoon', rarity: 'Duo' },
            { giverKey: 'Zeus', traitKey: 'SprintEchoBoon', rarity: 'Duo' },
          ];
        }),
        catalog,
      ),
    ).toThrow(/trait keys must be distinct/);
    expect(() =>
      decodeProjectDocument(
        malformed((child) => {
          child.options = [{ giverKey: 'Hades', traitKey: 'CastProjectileBoon', rarity: 'Common' }];
          child.selectedOptionKey = 'option1';
        }),
        catalog,
      ),
    ).toThrow(/is not an Echo last-run source/);
    expect(() =>
      decodeProjectDocument(
        malformed((child) => {
          child.options = [
            { giverKey: 'Aphrodite', traitKey: 'AphroditeWeaponBoon', rarity: 'Legendary' },
          ];
          child.selectedOptionKey = 'option1';
        }),
        catalog,
      ),
    ).toThrow(/is not an equipped rarity/);
    expect(() =>
      decodeProjectDocument(
        malformed((child) => {
          child.options = [
            { giverKey: 'Aphrodite', traitKey: 'HighHealthOffenseBoon', rarity: 'Common' },
          ];
          child.selectedOptionKey = 'option3';
        }),
        catalog,
      ),
    ).toThrow(/must select a present option/);
    expect(() =>
      decodeProjectDocument(
        malformed((child) => {
          child.options = [
            {
              giverKey: 'Aphrodite',
              traitKey: 'HighHealthOffenseBoon',
              rarity: 'Common',
              targetTraitKey: 'HephaestusWeaponBoon',
            },
          ];
          child.selectedOptionKey = 'option1';
        }),
        catalog,
      ),
    ).toThrow(/does not support an Echo last-run acquisition target/);
    expect(() =>
      decodeProjectDocument(
        malformed((child) => {
          child.extra = true;
        }),
        catalog,
      ),
    ).toThrow(/echoLastRunBoon\.extra: is not a project document field/);
  });

  it('settles the real H Echo fold into Run State with the nested trait and future pool source', () => {
    let project = completeGoldenFGHProject();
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
      trait: echoOwner,
      value: echoBoonOffer(
        echoBoonChild(
          Object.freeze([
            { giverKey: 'Aphrodite', traitKey: 'HighHealthOffenseBoon', rarity: 'Common' },
          ]),
        ),
      ),
    });
    const h = simulateProjectAssembly(catalog, project).evaluation.route!.biomes.find(
      (biome) => biome.biomeKey === 'H',
    )!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    expect(h.rewards.frontier).toBeDefined();
    expect(
      reachedFrontier(h.rewards).every(
        (branch) =>
          branch.state.rewardHistory.lootTypeHistory.AphroditeUpgrade === 1 &&
          branch.state.traitHistory?.equippedTraits.EchoLastRunBoon?.rarity === undefined &&
          branch.state.traitHistory?.equippedTraits.HighHealthOffenseBoon?.rarity === 'Common',
      ),
    ).toBe(true);
    const snapshot = [...h.rewards.runStateSnapshots]
      .reverse()
      .find((candidate) => candidate.traits.equippedTraits.HighHealthOffenseBoon !== undefined);
    expect(snapshot).toMatchObject({
      godPool: {
        acquiredSourceKeys: expect.arrayContaining(['AphroditeUpgrade']),
        effectiveSourceKeys: expect.arrayContaining(['AphroditeUpgrade']),
      },
      traits: {
        equippedTraits: {
          EchoLastRunBoon: { traitKey: 'EchoLastRunBoon' },
          HighHealthOffenseBoon: { rarity: 'Common' },
        },
      },
    });
    expect(snapshot?.traits.equippedTraits.EchoLastRunBoon?.rarity).toBeUndefined();
  });

  it('stops the real H bridge at the unresolved Echo offer without applying an Echo effect', () => {
    let project = completeGoldenFGHProject();
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('golden-h-combat09'),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ResetEncounterTraitOffer',
      trait: echoOwner,
    });

    const assembly = simulateProjectAssembly(catalog, project);
    const h = assembly.evaluation.route!.biomes.find((biome) => biome.biomeKey === 'H')!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    expect(
      h.findings.filter(
        (finding) =>
          finding.code === 'traitOfferMissing' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(echoOwner),
      ),
    ).toHaveLength(1);
    expect(h.coverage).toMatchObject({ kind: 'prefix', blockedAt: echoOwner });
    expect(
      reachedFrontier(h.rewards).every((branch) =>
        Object.keys(branch.state.traitHistory?.equippedTraits ?? {}).every(
          (traitKey) => !traitKey.startsWith('Echo'),
        ),
      ),
    ).toBe(true);

    const draft = createPreparedProjectCandidateSession(
      catalog,
      assembly,
    ).traitOfferStartingOutcome(echoOwner, 'Echo');
    expect(draft).toMatchObject({
      kind: 'traits',
      giverKey: 'Echo',
      selectedOptionKey: 'option1',
    });
    expect(draft?.kind === 'traits' ? draft.options : []).toHaveLength(3);
  });

  it('retains Reward and Gift domains at the unresolved real H Echo frontier', () => {
    const replacement = replaceLatestGoldenRewardWithConsumable();
    let project = applyProjectCommand(replacement.project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ResetEncounterTraitOffer',
      trait: echoOwner,
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const value = echoOffer('option3', [
      { traitKey: 'EchoLastReward' },
      { traitKey: 'EchoRepeatKeepsakeBoon' },
      { traitKey: 'DiminishingDodgeBoon' },
    ]);
    const session = createPreparedProjectCandidateSession(catalog, assembly);
    const offer = session.evaluate({ kind: 'traitOffer', trait: echoOwner, value });
    expect(offer.kind).toBe('traitOffer');
    if (offer.kind !== 'traitOffer') throw new Error('Echo offer candidate is unavailable');
    expect(offer.result.supported).toBe(true);
    expect(offer.result.assessments.every((assessment) => assessment.legal)).toBe(true);
    const h = assembly.evaluation.route!.biomes.find((biome) => biome.biomeKey === 'H')!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    expect(h.coverage).toMatchObject({ kind: 'prefix', blockedAt: echoOwner });
    expect(
      reachedFrontier(h.rewards).every(
        (branch) => branch.state.traitHistory?.equippedTraits.EchoRepeatKeepsakeBoon === undefined,
      ),
    ).toBe(true);
  });

  it('keeps the real H invalid child addressable while excluding later route state', () => {
    let project = completeGoldenFGHProject();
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
      trait: echoOwner,
      value: echoBoonOffer(
        echoBoonChild(
          Object.freeze([{ giverKey: 'Apollo', traitKey: 'ApolloWeaponBoon', rarity: 'Heroic' }]),
        ),
      ),
    });
    const h = simulateProjectAssembly(catalog, project).evaluation.route!.biomes.find(
      (biome) => biome.biomeKey === 'H',
    )!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    const child = createEchoLastRunBoonAddress(echoOwner, 'option1');
    expect(h.coverage).toMatchObject({ kind: 'prefix', blockedAt: child });
    expect(h.rewards.frontier).toBeDefined();
    // The Apollo door fires once, and the run's single Pom upgrades F's Hestia
    // pick, so no Apollo weapon Boon stays equipped.
    expect(
      reachedFrontier(h.rewards).every(
        (branch) =>
          branch.state.traitHistory?.equippedTraits.EchoLastRunBoon !== undefined &&
          branch.state.traitHistory.equippedTraits.HestiaWeaponBoon?.rarity === 'Rare' &&
          branch.state.rewardHistory.lootTypeHistory.ApolloUpgrade === 1,
      ),
    ).toBe(true);
    expect(h.findings).toContainEqual(
      expect.objectContaining({ code: 'echoLastRunBoonOptionUnavailable', origin: child }),
    );
  });
});

describe('Echo Gate C Reward Reward Reward', () => {
  // Chaos inherits BaseLoot's LastRewardEligible (LootData.lua:34) and declares
  // EchoLastRewardId (LootData_Chaos.lua:29); Echo's replay is CreateLoot of
  // CurrentRun.LastReward's name (EventLogic.lua:1557), a fresh Chaos screen.
  it('replays a Chaos last reward as a fresh Chaos screen at Echo', () => {
    const base = initializeTestRewardBranch();
    const rewardHistory = applyConcreteAcquisition(catalog.rewards, base.state.rewardHistory, {
      kind: 'loot',
      gameName: 'TrialUpgrade',
    });
    const recreation = rewardHistory.lastRewardRecreation;
    expect(recreation).toEqual({
      offer: { rewardType: 'TrialUpgrade' },
      producerLifecycleKey: 'EchoLastReward',
    });
    const replay = createUnresolvedAcquisitionRewardState(
      catalog,
      recreation!.offer,
      { kind: 'producerLifecycle', key: recreation!.producerLifecycleKey },
      'Underworld',
    );
    expect(replay.traitOffersByAcquisitionRole).toEqual({ self: null });
    const curse = catalog.chaos.curses.byKey.ChaosHealthCurse!;
    const blessing = catalog.chaos.blessings.byKey.ChaosWeaponBlessing!;
    const chaosScreen = normalizeAuthoredChaosTraitOffer(catalog, {
      kind: 'chaos',
      giverKey: 'Chaos',
      curseOptions: [
        { curseKey: 'ChaosNoMoneyCurse', requirementCount: 3 },
        { curseKey: curse.key, requirementCount: 3 },
        { curseKey: 'ChaosDamageCurse', requirementCount: 3 },
      ],
      selectedOptionKey: 'option2',
      selectedCurseValues: Object.fromEntries(curse.operands.map((o) => [o.key, o.minimum])),
      blessingKey: blessing.key,
      rarity: 'Common',
      blessingValues: Object.fromEntries(
        blessing.operands.map((o) => [o.key, o.byRarity?.Common?.minimum ?? o.minimum]),
      ),
    });
    const settled = applyTraitOfferForAcquisition(
      catalog,
      Object.freeze({ ...base, state: Object.freeze({ ...base.state, rewardHistory }) }),
      {
        origin: echoReplayEntry(),
        offer: recreation!.offer,
        producerLifecycleKey: recreation!.producerLifecycleKey,
        traitOffersByAcquisitionRole: Object.freeze({ self: chaosScreen }),
      },
      'self',
      'echoReplay',
      1,
    );
    expect(settled.findingEntries).toEqual([]);
    expect(settled.branch.state.traitHistory.activeChaosCurses).toMatchObject([
      { curseKey: curse.key },
    ]);
    expect(settled.branch.state.traitHistory.events.at(-1)).toMatchObject({
      kind: 'chaosPair',
      owner: createTraitOfferAddress(echoReplayEntry(), 'self').owner,
    });
  });

  it('keeps the stored site but requires the recreation in the Echo contact window', () => {
    const project = applyProjectCommand(selectGoldenBridge(), catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    const occurrence = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === bridgeId)!;
    expect(occurrence.acquisitionSites?.roomExit).toEqual({
      pickupEntries: { [echoReplayEntryKey]: null },
    });
    const materializedBridge = bridgeRoom(project);
    const row = materializedBridge.roomActionRoster.rows.find(
      (candidate) =>
        candidate.reference.kind === 'interactAcquisitionEntry' &&
        candidate.reference.entryKey === echoReplayEntryKey,
    );
    expect(row).toMatchObject({
      participation: 'required',
      label: expect.objectContaining({ kind: 'afterCombat' }),
      rank: expect.any(Number),
      dependencies: [
        {
          action: { kind: 'interactEncounter', phaseKey: 'Encounter' },
        },
      ],
    });
    // A placed required row is removable; its item is then live again.
    expect(
      materializedBridge.roomActionRoster.proposals.some(
        (proposal) =>
          proposal.kind === 'remove' &&
          proposal.reference.kind === 'interactAcquisitionEntry' &&
          proposal.reference.entryKey === echoReplayEntryKey,
      ),
    ).toBe(true);
  });

  it('replays the latest consumable source at Echo without regenerating the room exit', () => {
    const replacement = replaceLatestGoldenRewardWithConsumable();
    let project = replacement.project;
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: echoReplayEntry(),
      value: { rewardType: replacement.rewardType },
    });
    project = makeBridgeOutgoingEligible(project);
    const assembly = simulateProjectAssembly(catalog, project);
    const h = assembly.evaluation.route!.biomes.find((biome) => biome.biomeKey === 'H')!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    const replayEntry = echoReplayEntry();
    expect(h.findings).not.toContainEqual(expect.objectContaining({ origin: replayEntry }));
    expect(
      reachedFrontier(h.rewards).every((branch) =>
        branch.events.some(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            event.settlement !== undefined &&
            semanticAddressKey(event.settlement.entry) === semanticAddressKey(replayEntry),
        ),
      ),
    ).toBe(true);
    expect(
      reachedFrontier(h.rewards)
        .flatMap((branch) => branch.events)
        .find(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            event.settlement !== undefined &&
            semanticAddressKey(event.settlement.entry) === semanticAddressKey(replayEntry),
        ),
    ).toEqual(
      expect.objectContaining({
        source: expect.objectContaining({
          producer: {
            kind: 'echoLastReward',
            sourceOwner: echoRewardProducerOwner,
            sourceRole: 'self',
          },
        }),
      }),
    );
  });

  it('projects changed Echo history over a retained stale pickup', () => {
    let project = selectGoldenBridge();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    const replacement = replaceLatestGoldenRewardWithConsumable(project);
    project = makeBridgeOutgoingEligible(replacement.project);
    // A stale replay stands only unsettled, as a loaded plan may hold it: a settled edit
    // that reaches it removes it.
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: echoReplayEntry(),
      value: { rewardType: 'WeaponUpgrade' },
    });
    const stale = simulateProjectAssembly(catalog, project);
    const h = stale.evaluation.route!.biomes.find((biome) => biome.biomeKey === 'H')!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    const replayEntry = echoReplayEntry();
    expect(h.findings).not.toContainEqual(
      expect.objectContaining({ code: 'rewardSourceUnavailable', origin: replayEntry }),
    );
    const authoredBridge = project.route.biomes
      .find((biome) => biome.biomeKey === 'H')
      ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId);
    expect(
      authoredBridge?.acquisitionSites?.roomExit?.pickupEntries?.[replayEntry.entryKey]?.offer
        ?.rewardType,
    ).toBe('WeaponUpgrade');
    expect(
      derivedAcquisitionEntriesForProjectEvaluationAssembly(stale, replayEntry.site),
    ).toContainEqual(
      expect.objectContaining({
        address: replayEntry,
        fixedReward: expect.objectContaining({ offer: { rewardType: replacement.rewardType } }),
        retainedSourceMismatch: true,
        rewardTypes: [replacement.rewardType],
      }),
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: replayEntry,
      value: { rewardType: replacement.rewardType },
    });
    const repaired = simulateProjectAssembly(catalog, project).evaluation.route!.biomes.find(
      (biome) => biome.biomeKey === 'H',
    )!;
    if (!('rewards' in repaired)) throw new Error('H must be evaluated');
    expect(repaired.findings).not.toContainEqual(expect.objectContaining({ origin: replayEntry }));
  });

  it('retains the generated payload while dormant and restores required participation on reselect', () => {
    let project = applyProjectCommand(selectGoldenBridge(), catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: echoReplayEntry(),
      value: { rewardType: 'WeaponUpgrade' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitSelection',
      trait: echoOwner,
      selectedOptionKey: 'option2',
    });
    const dormantOccurrence = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === bridgeId)!;
    expect(dormantOccurrence.acquisitionSites?.roomExit).toMatchObject({
      pickupEntries: { [echoReplayEntryKey]: { offer: { rewardType: 'WeaponUpgrade' } } },
    });
    const dormantReference = Object.freeze({
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'roomExit',
      entryKey: echoReplayEntryKey,
    });
    const dormantRoom = bridgeRoom(project);
    expect(
      dormantRoom.roomActionRoster.rows.find(
        (candidate) => candidate.key === roomActionKey(dormantReference),
      ),
    ).toMatchObject({ stale: true, executable: false });
    expect(
      dormantRoom.roomActionRoster.proposals.find(
        (proposal) =>
          proposal.kind === 'remove' &&
          roomActionKey(proposal.reference) === roomActionKey(dormantReference),
      ),
    ).toMatchObject({ structurallyAuthorable: true });
    const removedDormant = applyProjectCommand(project, catalog, {
      kind: 'RemoveRoomAction',
      action: createRoomActionAddress(goldenHBiome, bridgeId, roomActionKey(dormantReference)),
    });
    expect(() =>
      applyProjectCommand(removedDormant, catalog, {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(goldenHBiome, bridgeId, roomActionKey(dormantReference)),
        reference: dormantReference,
        index: 0,
      }),
    ).toThrow('room action is not active for this occurrence');
    const dormantH = simulateProjectAssembly(catalog, project).evaluation.route!.biomes.find(
      (biome) => biome.biomeKey === 'H',
    )!;
    if (!('rewards' in dormantH)) throw new Error('H must be evaluated');
    expect(dormantH.findings).not.toContainEqual(
      expect.objectContaining({ origin: echoReplayEntry() }),
    );
    expect(
      reachedFrontier(dormantH.rewards).some((branch) =>
        branch.events.some(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            event.settlement !== undefined &&
            semanticAddressKey(event.settlement.entry) === semanticAddressKey(echoReplayEntry()),
        ),
      ),
    ).toBe(false);

    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    const restoredOccurrence = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === bridgeId)!;
    expect(restoredOccurrence.acquisitionSites?.roomExit).toMatchObject({
      pickupEntries: { [echoReplayEntryKey]: { offer: { rewardType: 'WeaponUpgrade' } } },
    });
    const restoredRow = bridgeRoom(project).roomActionRoster.rows.find(
      (candidate) =>
        candidate.reference.kind === 'interactAcquisitionEntry' &&
        candidate.reference.entryKey === echoReplayEntryKey,
    );
    expect(restoredRow).toMatchObject({
      participation: 'required',
      rank: expect.any(Number),
      stale: false,
    });
  });

  it('round-trips schema 50 and rejects the retired nested replay child', () => {
    let project = selectGoldenBridge();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: echoReplayEntry(),
      value: { rewardType: 'WeaponUpgrade' },
    });
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );

    const retired = JSON.parse(encodeProjectDocument(project)) as JsonRecord;
    const options = echoOfferInDocument(retired).options as JsonRecord[];
    options[0]!.echoLastReward = { disposition: { kind: 'normal' } };
    expect(() => decodeProjectDocument(retired, catalog)).toThrow(
      /echoLastReward: is not a project document field/,
    );

    const forged = JSON.parse(encodeProjectDocument(project)) as JsonRecord;
    const route = forged.route as JsonRecord;
    const biome = (route.biomes as JsonRecord[]).find((candidate) => candidate.biomeKey === 'H')!;
    const topology = biome.topology as JsonRecord;
    const bridge = (topology.occurrences as JsonRecord[]).find(
      (candidate) => candidate.occurrenceId === bridgeId,
    )!;
    const sites = bridge.acquisitionSites as JsonRecord;
    const roomExit = sites.roomExit as JsonRecord;
    const entries = roomExit.pickupEntries as JsonRecord;
    entries['echoLastReward:Encounter:forged:option1'] = null;
    expect(() => decodeProjectDocument(forged, catalog)).toThrow(
      /does not name a declaration-owned Echo Last Reward entry/,
    );
  });

  it('retains a nested Echo Quick Buck site and authored action through an outer switch', () => {
    const selectedReward = createLocalRewardAddress(
      goldenHBiome,
      createOccurrenceId('golden-h-combat09'),
      'cages',
      'cage2',
    );
    const siblingReward = createLocalRewardAddress(
      goldenHBiome,
      createOccurrenceId('golden-h-combat03'),
      'cages',
      'cage1',
    );
    let project = applyProjectCommand(selectGoldenBridge(), catalog, {
      kind: 'ReplaceLocalReward',
      reward: siblingReward,
      value: { rewardType: 'WeaponUpgrade' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalReward',
      reward: selectedReward,
      value: { rewardType: 'HermesUpgrade' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(selectedReward, 'self'),
      value: {
        kind: 'traits',
        giverKey: 'Hermes',
        options: [
          { traitKey: 'DodgeChanceBoon', rarity: 'Common' },
          { traitKey: 'SlowProjectileBoon', rarity: 'Common' },
          { traitKey: 'SprintShieldBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    project = makeBridgeOutgoingEligible(placeCombat09Cage2Last(project));
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: echoReplayEntry(),
      value: { rewardType: 'HermesUpgrade' },
    });
    const replayTrait = createTraitOfferAddress(echoReplayEntry(), 'self');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: replayTrait,
      value: {
        kind: 'traits',
        giverKey: 'Hermes',
        options: [
          { traitKey: 'MoneyMultiplierBoon', rarity: 'Common' },
          { traitKey: 'DodgeChanceBoon', rarity: 'Common' },
          { traitKey: 'SlowProjectileBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    const siteKey = traitGeneratedPickupSiteKey(replayTrait, 'option1');
    const reference = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey,
      entryKey: 'quickBuckGold',
    };
    // The owner takes the replayed Quick Buck's gold right after the replay. The walk
    // stops earlier (Cage 2's Hermes repeats Cage 1's), so the row is authored directly.
    const replayAt = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)!
      .roomActions.order.findIndex(
        (candidate) =>
          candidate.kind === 'interactAcquisitionEntry' &&
          candidate.entryKey === echoReplayEntryKey,
      );
    if (replayAt < 0) throw new Error('Echo replay row is missing');
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(goldenHBiome, bridgeId, roomActionKey(reference)),
      reference,
      index: replayAt + 1,
    });
    const bridgeOrder = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)!.roomActions
      .order;
    const replayIndex = bridgeOrder.findIndex(
      (candidate) =>
        candidate.kind === 'interactAcquisitionEntry' && candidate.entryKey === echoReplayEntryKey,
    );
    expect(bridgeOrder[replayIndex + 1]).toEqual(
      withItemContent(project, createOccurrenceAddress(goldenHBiome, bridgeId), reference),
    );
    expect(
      project
        .route!.biomes.find((biome) => biome.biomeKey === 'H')!
        .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)
        ?.acquisitionSites?.[siteKey],
    ).toMatchObject({
      pickupEntries: { quickBuckGold: { offer: { rewardType: 'RoomMoneyDrop' } } },
    });
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );
    const generatedRow = bridgeRoom(project).roomActionRoster.rows.find(
      (candidate) =>
        candidate.reference.kind === 'interactAcquisitionEntry' &&
        candidate.reference.siteKey === siteKey &&
        candidate.reference.entryKey === 'quickBuckGold',
    );
    expect(generatedRow).toMatchObject({
      participation: 'optional',
      label: expect.objectContaining({ kind: 'afterCombat' }),
      dependencies: [
        {
          action: {
            kind: 'interactAcquisitionEntry',
            siteKey: 'roomExit',
            entryKey: echoReplayEntryKey,
          },
        },
      ],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitSelection',
      trait: echoOwner,
      selectedOptionKey: 'option2',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitSelection',
      trait: echoOwner,
      selectedOptionKey: 'option1',
    });
    const restored = project
      .route!.biomes.find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)!;
    expect(restored.acquisitionSites?.[siteKey]).toMatchObject({
      pickupEntries: { quickBuckGold: { offer: { rewardType: 'RoomMoneyDrop' } } },
    });
    expect(restored.roomActions.order).toContainEqual(
      withItemContent(project, createOccurrenceAddress(goldenHBiome, bridgeId), reference),
    );
  });

  it('supports Time Piece through the shared required replay acquisition role', () => {
    let project = applyProjectCommand(selectGoldenBridge(), catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    project = placeCombat09Cage2Last(project);
    project = makeBridgeOutgoingEligible(project);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: echoReplayEntry(),
      value: { rewardType: 'WeaponUpgrade' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(echoReplayEntry(), 'self'),
      value: { kind: 'timePiece' },
    });
    const h = simulateProjectAssembly(catalog, project).evaluation.route!.biomes.find(
      (biome) => biome.biomeKey === 'H',
    )!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    expect(h.rewards.frontier?.events).toContainEqual(
      expect.objectContaining({ kind: 'conversionToGold', origin: echoReplayEntry() }),
    );
  });

  it('derives and persists the latest concrete loot replay, then settles a fresh offer before exits', () => {
    let project = selectGoldenBridge();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: echoRewardOffer(),
    });
    project = placeCombat09Cage2Last(project);
    project = makeBridgeOutgoingEligible(project);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: echoReplayEntry(),
      value: { rewardType: 'MaxHealthDrop' },
    });
    const incomplete = simulateProjectAssembly(catalog, project);
    const incompleteH = incomplete.evaluation.route!.biomes.find(
      (biome) => biome.biomeKey === 'H',
    )!;
    if (!('rewards' in incompleteH)) throw new Error('H must be evaluated');
    const replayEntry = echoReplayEntry();
    expect(incompleteH.findings).not.toContainEqual(
      expect.objectContaining({ code: 'rewardMissing', origin: replayEntry }),
    );
    const replayTrait = createTraitOfferAddress(replayEntry, 'self');
    expect(
      derivedAcquisitionEntriesForProjectEvaluationAssembly(incomplete, replayEntry.site).find(
        (entry) => entry.kind === 'echoLastReward',
      )?.fixedReward?.offer.rewardType,
    ).toBe('WeaponUpgrade');
    expect(incompleteH.findings).toContainEqual(
      expect.objectContaining({ code: 'traitOfferMissing', origin: replayTrait }),
    );
    const replayDraft = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
    ).traitOfferStartingOutcome(replayTrait, 'WeaponUpgrade');
    if (replayDraft === undefined) throw new Error('Fresh Hammer replay offer is missing');
    project = applyProjectCommand(project, catalog, {
      kind: 'EditEchoReplay',
      entry: replayEntry,
      sourceOffer: { rewardType: 'WeaponUpgrade' },
      edit: { kind: 'ReplaceTraitOffer', trait: replayTrait, value: replayDraft },
    });
    const decoded = decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog);
    expect(decoded).toEqual(project);
    const assembly = simulateProjectAssembly(catalog, decoded);
    const h = assembly.evaluation.route!.biomes.find((biome) => biome.biomeKey === 'H')!;
    if (!('rewards' in h)) throw new Error('H must be evaluated');
    expect(h.findings).not.toContainEqual(expect.objectContaining({ origin: replayEntry }));
    expect(h.rewards.frontier).toBeDefined();
    expect(
      reachedFrontier(h.rewards).every((branch) =>
        branch.events.some(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            event.settlement !== undefined &&
            semanticAddressKey(event.settlement.entry) === semanticAddressKey(replayEntry),
        ),
      ),
    ).toBe(true);
    expect(
      reachedFrontier(h.rewards).every(
        (branch) => branch.state.rewardHistory.lootTypeHistory.WeaponUpgrade === 3,
      ),
    ).toBe(true);
    const outgoing = h.history.events.find(
      (event) =>
        event.kind === 'outgoingGenerationCheckpoint' &&
        semanticAddressKey(event.origin) ===
          semanticAddressKey(createOccurrenceAddress(goldenHBiome, bridgeId)),
    );
    expect(outgoing).toBeDefined();
    for (const branch of reachedFrontier(h.rewards)) {
      const acquisitions = branch.events.filter(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          event.settlement !== undefined &&
          semanticAddressKey(event.settlement.entry) === semanticAddressKey(replayEntry),
      );
      expect(acquisitions).toHaveLength(1);
      expect(acquisitions[0]!.historySequence).toBeLessThan(outgoing!.sequence);
    }
  });

  it('authors the Path screen of a Talent Drop copy through its first replay edit', () => {
    const project = collectTestRequiredItems(createEchoTalentDropReplayProject());
    const replayEntry = echoReplayEntry();
    const screen = createAcquisitionRoleAddress(replayEntry, 'self');
    expect(simulateProjectAssembly(catalog, project).evaluation.findings).toEqual([
      expect.objectContaining({ code: 'hexActivationMissing', origin: screen }),
    ]);
    const selectedNodeKeys = firstPathSelection(project, screen);
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceHexActivation',
        acquisition: screen,
        value: { selectedNodeKeys },
      }),
    ).toThrow(ProjectCommandContractError);
    const authored = makeBridgeOutgoingEligible(
      applyProjectCommand(project, catalog, {
        kind: 'EditEchoReplay',
        entry: replayEntry,
        sourceOffer: { rewardType: 'TalentDrop' },
        edit: { kind: 'ReplaceHexActivation', acquisition: screen, value: { selectedNodeKeys } },
      }),
    );
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(authored)), catalog)).toEqual(
      authored,
    );
    const evaluation = simulateProjectAssembly(catalog, authored).evaluation;
    expect(evaluation.status).toBe('valid');
    expect(evaluation.findings).toEqual([]);
  });

  it('replaces a stale replayed Path selection when the last reward changes', () => {
    const project = collectTestRequiredItems(createEchoTalentDropReplayProject());
    const replayEntry = echoReplayEntry();
    const screen = createAcquisitionRoleAddress(replayEntry, 'self');
    const authored = makeBridgeOutgoingEligible(
      applyProjectCommand(project, catalog, {
        kind: 'EditEchoReplay',
        entry: replayEntry,
        sourceOffer: { rewardType: 'TalentDrop' },
        edit: {
          kind: 'ReplaceHexActivation',
          acquisition: screen,
          value: { selectedNodeKeys: firstPathSelection(project, screen) },
        },
      }),
    );
    const hermesLast = editTestRoomActionOrder(
      authored,
      catalog,
      createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat09')),
      (order) => {
        const cage1 = order.find(
          (reference) =>
            reference.kind === 'interactLocalReward' &&
            reference.groupKey === 'cages' &&
            reference.slotKey === 'cage1',
        );
        if (cage1 === undefined) throw new Error('Combat09 Cage 1 action is missing');
        return [...order.filter((reference) => reference !== cage1), cage1];
      },
    );
    const stale = simulateProjectAssembly(catalog, hermesLast);
    const trait = createTraitOfferAddress(replayEntry, 'self');
    expect(stale.evaluation.findings).toEqual([
      expect.objectContaining({ code: 'traitOfferMissing', origin: trait }),
    ]);
    expect(
      derivedAcquisitionEntriesForProjectEvaluationAssembly(stale, replayEntry.site).find(
        (entry) => entry.kind === 'echoLastReward',
      ),
    ).toMatchObject({
      fixedReward: { offer: { rewardType: 'HermesUpgrade' } },
      retainedSourceMismatch: true,
    });
    const draft = createPreparedProjectCandidateSession(catalog, stale).traitOfferStartingOutcome(
      trait,
      'Hermes',
    );
    if (draft === undefined) throw new Error('Hermes replay offer is missing');
    const replaced = applyProjectCommand(hermesLast, catalog, {
      kind: 'EditEchoReplay',
      entry: replayEntry,
      sourceOffer: { rewardType: 'HermesUpgrade' },
      edit: { kind: 'ReplaceTraitOffer', trait, value: draft },
    });
    const bridge = replaced.route.biomes
      .find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)!;
    const entry = bridge.acquisitionSites?.roomExit?.pickupEntries?.[echoReplayEntryKey];
    expect(entry?.offer).toEqual({ rewardType: 'HermesUpgrade' });
    expect(entry?.hexActivationsByAcquisitionRole).toBeUndefined();
    expect(simulateProjectAssembly(catalog, replaced).evaluation.findings).toEqual([]);
  });

  describe('in edit settlement', () => {
    const combat09 = createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat09'));
    const bridge = createOccurrenceAddress(goldenHBiome, bridgeId);
    const cage1 = { kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage1' } as const;
    /** A Talent Drop replay with its Path authored. */
    const authoredReplay = () => {
      const project = collectTestRequiredItems(createEchoTalentDropReplayProject());
      const screen = createAcquisitionRoleAddress(echoReplayEntry(), 'self');
      return makeBridgeOutgoingEligible(
        applyProjectCommand(project, catalog, {
          kind: 'EditEchoReplay',
          entry: echoReplayEntry(),
          sourceOffer: { rewardType: 'TalentDrop' },
          edit: {
            kind: 'ReplaceHexActivation',
            acquisition: screen,
            value: { selectedNodeKeys: firstPathSelection(project, screen) },
          },
        }),
      );
    };
    const roomOf = (project: ReturnType<typeof createGoldenFGHProject>, id: string) =>
      project.route.biomes
        .find((biome) => biome.biomeKey === 'H')!
        .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === id)!;
    /** Taking Combat09's Cage 1 last makes its Hermes reward the last one Echo replays. */
    const cage1Last = (project: ReturnType<typeof createGoldenFGHProject>): ProjectCommand => ({
      kind: 'MoveRoomAction',
      action: createRoomActionAddress(
        goldenHBiome,
        combat09.occurrenceId,
        roomActionKey(
          roomOf(project, combat09.occurrenceId).roomActions.order.find(
            (reference) => roomActionKey(reference) === roomActionKey(cage1),
          )!,
        ),
      ),
      toIndex: roomOf(project, combat09.occurrenceId).roomActions.order.length - 1,
    });
    const replayRow = (project: ReturnType<typeof createGoldenFGHProject>) =>
      roomOf(project, bridgeId).roomActions.order.find(
        (reference) =>
          reference.kind === 'interactAcquisitionEntry' &&
          reference.entryKey === echoReplayEntryKey,
      );
    const replayPayload = (project: ReturnType<typeof createGoldenFGHProject>) =>
      roomOf(project, bridgeId).acquisitionSites?.roomExit?.pickupEntries?.[echoReplayEntryKey];

    it('removes a reached replay of another reward with its pickup, announced', () => {
      const project = authoredReplay();
      const row = replayRow(project);
      expect(row).toBeDefined();
      const settled = settleProjectEdit({
        catalog,
        before: simulateProjectAssembly(catalog, project),
        command: cage1Last(project),
        evaluate: (document) => simulateProjectAssembly(catalog, document),
      });
      expect(settled.fault).toBeUndefined();
      // Its reward was another item: the entry is unobserved again.
      expect(replayPayload(settled.assembly.project)).toBeNull();
      expect(replayRow(settled.assembly.project)).toBeUndefined();
      expect(settled.removedStaleActions).toEqual([
        { occurrence: bridge, actions: [row], discarded: [{ item: echoReplayEntry() }] },
      ]);
      expect(
        decodeProjectDocument(JSON.parse(encodeProjectDocument(settled.assembly.project)), catalog),
      ).toEqual(settled.assembly.project);
      // The new replay lies live, unplaced, with its place verb.
      const live = liveRoomForProjectEvaluationAssembly(
        catalog,
        settled.assembly,
        bridge,
        'placements',
      );
      expect(
        live?.gaps.some((gap) =>
          gap.items.some((item) =>
            item.verbs.some(
              (verb) =>
                verbStep(verb) === 'place' &&
                roomActionKey(verb.reference!) === roomActionKey(row!),
            ),
          ),
        ),
      ).toBe(true);
    });
  });

  it('keeps a replay in a room the walk does not reach until an edit reaches it', () => {
    const combat09 = createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat09'));
    const bridge = createOccurrenceAddress(goldenHBiome, bridgeId);
    const evaluate = (document: ProjectDocument) => simulateProjectAssembly(catalog, document);
    const settle = (document: ProjectDocument, command: ProjectCommand) =>
      settleProjectEdit({ catalog, before: evaluate(document), command, evaluate });
    const roomOf = (document: ProjectDocument, id: string) =>
      document.route.biomes
        .find((biome) => biome.biomeKey === 'H')!
        .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === id)!;
    const project = (() => {
      const base = collectTestRequiredItems(createEchoTalentDropReplayProject());
      const screen = createAcquisitionRoleAddress(echoReplayEntry(), 'self');
      return makeBridgeOutgoingEligible(
        applyProjectCommand(base, catalog, {
          kind: 'EditEchoReplay',
          entry: echoReplayEntry(),
          sourceOffer: { rewardType: 'TalentDrop' },
          edit: {
            kind: 'ReplaceHexActivation',
            acquisition: screen,
            value: { selectedNodeKeys: firstPathSelection(base, screen) },
          },
        }),
      );
    })();
    const replay = (document: ProjectDocument) =>
      roomOf(document, bridgeId).acquisitionSites?.roomExit?.pickupEntries?.[echoReplayEntryKey];
    const cage2 = roomOf(project, combat09.occurrenceId).roomActions.order.find(
      (reference) => reference.kind === 'interactLocalReward' && reference.slotKey === 'cage2',
    )!;
    const cage2Action = createRoomActionAddress(
      goldenHBiome,
      combat09.occurrenceId,
      roomActionKey(cage2),
    );
    // Cage 2's Talent Drop is not picked up: the walk stops in Combat09, short of the replay.
    const stopped = settle(project, { kind: 'RemoveRoomAction', action: cage2Action });
    expect(stopped.fault).toBeUndefined();
    expect(replay(stopped.assembly.project)?.offer).toEqual({ rewardType: 'TalentDrop' });
    expect(stopped.removedStaleActions).toBeUndefined();
    // Picked up before Cage 1 again, Hermes is the last reward when the walk reaches the replay.
    const cage1Index = roomOf(
      stopped.assembly.project,
      combat09.occurrenceId,
    ).roomActions.order.findIndex((reference) => reference.kind === 'interactLocalReward');
    const reached = settle(stopped.assembly.project, {
      kind: 'InsertRoomAction',
      action: cage2Action,
      reference: cage2,
      index: cage1Index,
    });
    expect(reached.fault).toBeUndefined();
    expect(replay(reached.assembly.project)).toBeNull();
    expect(reached.removedStaleActions).toEqual([
      expect.objectContaining({ occurrence: bridge, discarded: [{ item: echoReplayEntry() }] }),
    ]);
  });

  it('wraps every acquisition outcome edit that addresses a reward role', () => {
    type RoleOutcomeCommand = Extract<
      ProjectCommand,
      | { readonly trait: TraitOfferAddress }
      | { readonly levelResolution: LevelResolutionAddress }
      | { readonly acquisition: AcquisitionRoleAddress }
    >;
    expectTypeOf<
      Extract<ProjectCommand, { readonly kind: 'EditEchoReplay' }>['edit']
    >().toEqualTypeOf<RoleOutcomeCommand>();
  });
});

describe('Fight Fight Fight room decay', () => {
  const fightKey = 'DiminishingHealthAndManaBoon';
  const departureOwner = createOccurrenceAddress(goldenHBiome, bridgeId);

  function acquireFight(routeKey: string, itineraryBiomeKeys: readonly string[]) {
    const base = baseBranch();
    const routePosition = resolveRoutePosition(catalog, { routeKey, itineraryBiomeKeys }, 'H');
    const branch = Object.freeze({
      ...base,
      state: Object.freeze({
        ...base.state,
        reached: Object.freeze({ ...base.state.reached, routePosition }),
      }),
    });
    return settleEncounterTraitOffer(
      catalog,
      branch,
      echoOwner.owner,
      echoOffer('option1', [
        echoTraitOption(fightKey),
        echoTraitOption('DiminishingDodgeBoon'),
        echoTraitOption('EchoDoubleLevelBoon'),
      ]),
      10,
      'encounterCompleted',
    ).branch.state.traitHistory;
  }

  function depart(history: ReturnType<typeof acquireFight>, count: number) {
    let next = history;
    for (let index = 0; index < count; index += 1)
      next = advanceRoomDecay(
        catalog,
        next,
        departureOwner,
        Math.max(...next.events.map((event) => event.sequence)) + 1,
      );
    return next;
  }

  // Native doubles: 0.6 reaches 1.4e-17 after twelve decays and 0.8 reaches
  // 0.0499...9 after fifteen, so removal falls one decay later.
  it.each([
    ['ordinary Echo', 'Underworld', ['F', 'G', 'H', 'I'], 0.6, 13],
    ['Dream third biome', 'Dream', ['F', 'G', 'H', 'N'], 0.6, 13],
    ['Dream fourth biome', 'Dream', ['F', 'G', 'N', 'H'], 0.8, 16],
  ] as const)(
    'removes the %s acquisition on its exact later departure',
    (_label, routeKey, itinerary, startFraction, removalDeparture) => {
      const acquired = acquireFight(routeKey, itinerary);
      const startMaxima = acquired.equippedTraits[fightKey]?.roomDecay?.startMaxima;
      expect(acquired.equippedTraits[fightKey]?.roomDecay).toEqual({
        fraction: startFraction,
        blocked: true,
        startMaxima,
      });
      const unblocked = depart(acquired, 1);
      expect(unblocked.equippedTraits[fightKey]?.roomDecay).toEqual({
        fraction: startFraction,
        blocked: false,
        startMaxima,
      });
      const lastHeld = depart(unblocked, removalDeparture - 1);
      expect(lastHeld.equippedTraits[fightKey]?.roomDecay?.fraction).toBeGreaterThan(0);
      const removed = depart(lastHeld, 1);
      expect(removed.equippedTraits[fightKey]).toBeUndefined();
      expect(removed.events.at(-1)).toMatchObject({
        kind: 'traitRemoval',
        acquisitionRole: 'roomDecay',
        traitKey: fightKey,
      });
      expect(removed.previouslyPickedTraitKeys).toContain(fightKey);
      expect(depart(removed, 1)).toBe(removed);
    },
  );

  it('snapshots the final maxima before acquisition and decays that flat bonus', () => {
    // Default loadout: Frinos +40 health; Staff rank V +40 and Silver Wheel +100 Magick.
    const before = baseBranch().state;
    expect(deriveMaxStats(catalog, before)).toMatchObject({ maxHealth: 70, maxMana: 190 });
    const acquired = acquireFight('Underworld', ['F', 'G', 'H', 'I']);
    expect(acquired.equippedTraits[fightKey]?.roomDecay?.startMaxima).toEqual({
      maxHealth: 70,
      maxMana: 190,
    });
    const at = (history: typeof acquired) =>
      deriveMaxStats(catalog, replaceSimulationTraitHistory(before, history));
    expect(at(acquired)).toMatchObject({ maxHealth: 112, maxMana: 304 });
    // One unblocking departure, then two 0.05 decays.
    expect(at(depart(acquired, 3))).toMatchObject({ maxHealth: 105, maxMana: 285 });
  });
});
