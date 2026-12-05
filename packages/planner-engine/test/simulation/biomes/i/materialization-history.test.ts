import { ordinaryPositionFor } from '../../../support/route-position';
import {
  applyProjectCommand,
  clockworkExitRewards,
  createBiomeAddress,
  createBiomeFieldAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createTargetAddress,
  encodeProjectDocument,
  type AuthoredBiomePlan,
  type OccurrenceId,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  clockworkDoorGoalsRemaining,
  composeBiomeHistory,
  composeBiomeHistoryPrefix,
  evaluateBiomeCompleteness,
  evaluateBiomeRoomGeneration,
  HistoryFoldContractError,
  materializeBiome,
  materializeBiomePrefix,
  type CanonicalBiomeHistory,
  type CompleteBiomeCompletenessResult,
  type HistoryLedgers,
  type HistoryStateView,
} from '@run-planner/engine/simulation';
import { describe, expect, it } from 'vitest';
import { scheduleTestRequiredRoomActions } from '@run-planner/test-fixtures/shared';

import { catalog } from '@run-planner/hades2-catalog';

const biome = createBiomeAddress('Underworld', 'I');

interface BatchTargetFixture {
  readonly occurrenceId: OccurrenceId;
  readonly gameName: string;
  readonly reward?: IncomingRewardValue;
}

type IncomingRewardValue = Extract<
  ProjectCommand,
  { readonly kind: 'ReplaceIncomingReward' }
>['value'];

function plan(project: ProjectDocument): AuthoredBiomePlan {
  const result = project.route.biomes.find((candidate) => candidate.biomeKey === 'I');
  if (result === undefined) {
    throw new Error('fixture lost I plan');
  }
  return result;
}

function traitContext(project: ProjectDocument) {
  const route = project.route;
  if (route === undefined) throw new Error('fixture lost Underworld route');
  return route.loadout;
}

function appendBatch(
  project: ProjectDocument,
  parentOccurrenceId: OccurrenceId | null,
  targets: readonly BatchTargetFixture[],
  pickedExitIndex: number,
): ProjectDocument {
  const resolvedParentOccurrenceId =
    parentOccurrenceId ?? plan(project).topology?.startOccurrenceId ?? null;
  if (resolvedParentOccurrenceId === null) {
    throw new Error('I fixture has no authored start');
  }
  const source = { kind: 'occurrence' as const, occurrenceId: resolvedParentOccurrenceId };
  const decision = createExitDecisionAddress(biome, source);
  let next = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision,
  });
  for (const [index, target] of targets.entries()) {
    next = applyProjectCommand(next, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(biome, source, `exit${index + 1}`),
      occurrenceId: target.occurrenceId,
      gameName: target.gameName,
    });
    if (target.gameName.startsWith('I_Combat')) {
      next = applyProjectCommand(next, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(biome, target.occurrenceId),
        value: target.reward ?? { rewardType: 'RoomMoneyTripleDrop' },
      });
    }
  }
  return targets.length === 1
    ? next
    : applyProjectCommand(next, catalog, {
        kind: 'SetExitSelection',
        selection: createExitSelectionAddress(biome, source),
        value: { kind: 'normal', exitKey: `exit${pickedExitIndex}` },
      });
}

function occurrence(key: string): OccurrenceId {
  return createOccurrenceId(`i-materialized-${key}`);
}

function createIProject(projectId: string): ProjectDocument {
  const project = createProjectDocument(catalog, {
    projectId,
    routeKey: 'Underworld',
    configuredBiomeCount: 4,
  });
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceBiomeField',
    field: createBiomeFieldAddress(biome, 'maxNonGoalRewards'),
    value: 3,
  });
}

function completeProject(nonGoalOffer?: IncomingRewardValue): ProjectDocument {
  const combat01 = occurrence('combat01');
  const combat03 = occurrence('combat03');
  const combat05 = occurrence('combat05');
  const combat09 = occurrence('combat09');
  const combat06 = occurrence('combat06');
  const combat11 = occurrence('combat11');
  const offeredCombat12 = occurrence('offered-combat12');
  const enteredCombat12 = occurrence('entered-combat12');
  const combat07 = occurrence('combat07');
  const combat08 = occurrence('combat08');
  let project = createIProject('i-materialized-fixture');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBiomeField',
    field: createBiomeFieldAddress(biome, 'maxNonGoalRewards'),
    value: 5,
  });
  project = appendBatch(project, null, [{ occurrenceId: combat01, gameName: 'I_Combat01' }], 1);
  project = appendBatch(
    project,
    combat01,
    [
      { occurrenceId: combat03, gameName: 'I_Combat03' },
      { occurrenceId: occurrence('story'), gameName: 'I_Story01' },
    ],
    1,
  );
  project = appendBatch(
    project,
    combat03,
    [
      { occurrenceId: occurrence('combat04'), gameName: 'I_Combat04' },
      {
        occurrenceId: combat05,
        gameName: 'I_Combat05',
        ...(nonGoalOffer === undefined ? {} : { reward: nonGoalOffer }),
      },
    ],
    2,
  );
  project = appendBatch(project, combat05, [{ occurrenceId: combat09, gameName: 'I_Combat09' }], 1);
  project = appendBatch(
    project,
    combat09,
    [
      { occurrenceId: occurrence('combat10'), gameName: 'I_Combat10' },
      { occurrenceId: combat06, gameName: 'I_Combat06' },
    ],
    2,
  );
  project = appendBatch(project, combat06, [{ occurrenceId: combat11, gameName: 'I_Combat11' }], 1);
  project = appendBatch(
    project,
    combat11,
    [
      { occurrenceId: offeredCombat12, gameName: 'I_Combat12' },
      { occurrenceId: combat07, gameName: 'I_Combat07' },
    ],
    2,
  );
  project = appendBatch(
    project,
    combat07,
    [{ occurrenceId: enteredCombat12, gameName: 'I_Combat12' }],
    1,
  );
  project = appendBatch(
    project,
    enteredCombat12,
    [
      { occurrenceId: occurrence('declined-preboss'), gameName: 'I_PreBoss02' },
      { occurrenceId: combat08, gameName: 'I_Combat08' },
    ],
    2,
  );
  project = appendBatch(
    project,
    combat08,
    [{ occurrenceId: occurrence('entered-preboss'), gameName: 'I_PreBoss02' }],
    1,
  );
  return scheduleTestRequiredRoomActions(project, catalog, biome);
}

function projectWithPickedStory(): ProjectDocument {
  const combat01 = occurrence('picked-story-combat01');
  const story = occurrence('picked-story');
  const combat05 = occurrence('picked-story-combat05');
  const combat06 = occurrence('picked-story-combat06');
  const combat07 = occurrence('picked-story-combat07');
  const combat08 = occurrence('picked-story-combat08');
  let project = createIProject('i-picked-story-fixture');
  project = appendBatch(project, null, [{ occurrenceId: combat01, gameName: 'I_Combat01' }], 1);
  project = appendBatch(
    project,
    combat01,
    [
      { occurrenceId: occurrence('picked-story-declined-goal'), gameName: 'I_Combat03' },
      { occurrenceId: story, gameName: 'I_Story01' },
    ],
    2,
  );
  project = appendBatch(project, story, [{ occurrenceId: combat05, gameName: 'I_Combat05' }], 1);
  project = appendBatch(project, combat05, [{ occurrenceId: combat06, gameName: 'I_Combat06' }], 1);
  project = appendBatch(project, combat06, [{ occurrenceId: combat07, gameName: 'I_Combat07' }], 1);
  project = appendBatch(project, combat07, [{ occurrenceId: combat08, gameName: 'I_Combat08' }], 1);
  return scheduleTestRequiredRoomActions(
    appendBatch(
      project,
      combat08,
      [{ occurrenceId: occurrence('picked-story-preboss'), gameName: 'I_PreBoss02' }],
      1,
    ),
    catalog,
    biome,
  );
}

function projectWithExhaustedLimitDomain(): ProjectDocument {
  const combat15 = occurrence('combat08');
  const combat18 = occurrence('exhausted-combat18');
  let project = applyProjectCommand(completeProject(), catalog, {
    kind: 'ReplaceOccurrenceRoom',
    occurrence: createOccurrenceAddress(biome, combat15),
    gameName: 'I_Combat15',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(biome, { kind: 'occurrence', occurrenceId: combat15 }, 'exit2'),
    occurrenceId: combat18,
    gameName: 'I_Combat18',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(biome, combat18),
    value: { rewardType: 'RoomMoneyTripleDrop' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(biome, { kind: 'occurrence', occurrenceId: combat15 }),
    value: { kind: 'normal', exitKey: 'exit2' },
  });
  return scheduleTestRequiredRoomActions(
    appendBatch(
      project,
      combat18,
      [
        { occurrenceId: occurrence('exhausted-preboss'), gameName: 'I_PreBoss02' },
        { occurrenceId: occurrence('exhausted-combat21'), gameName: 'I_Combat21' },
      ],
      2,
    ),
    catalog,
    biome,
  );
}

function complete(project: ProjectDocument): CompleteBiomeCompletenessResult {
  const result = evaluateBiomeCompleteness(catalog, biome, plan(project));
  if (result.completion !== 'complete') {
    throw new Error(`fixture is incomplete: ${result.findings.map((finding) => finding.code)}`);
  }
  return result;
}

function carriedHHistory(): CanonicalBiomeHistory {
  const ledgers: HistoryLedgers = Object.freeze({
    roomCreations: Object.freeze([]),
    phantomExitCreations: Object.freeze([]),
    roomAppearances: Object.freeze([]),
    encounterRecords: Object.freeze([]),
    encounterStarts: Object.freeze([]),
    encounterCompletions: Object.freeze([]),
    enteredRewardStores: Object.freeze([]),
    requiredObjectSpawns: Object.freeze([]),
    requiredObjectCompletions: Object.freeze([]),
    roomRestores: Object.freeze([]),
    counters: Object.freeze({
      biomeDepthCache: 0,
      biomeEncounterDepth: 0,
      routeEncounterDepth: 20,
      roomHistoryOrdinal: 30,
    }),
  });
  const state: HistoryStateView = Object.freeze({ sequence: 100, ledgers });
  return Object.freeze({
    routeKey: 'Underworld',
    biomeKey: 'H',
    events: Object.freeze([]),
    ledgers,
    rooms: Object.freeze([]),
    biomeCompletion: state,
    afterTransition: state,
    biomeStart: state,
    viewsBySequence: Object.freeze({ 100: state }),
  });
}

function batches(snapshot: ReturnType<typeof materializeBiome>) {
  return snapshot.decisions.filter(
    (
      decision,
    ): decision is Extract<(typeof snapshot.decisions)[number], { readonly kind: 'batch' }> =>
      decision.kind === 'batch',
  );
}

describe('canonical I Clockwork materialization and history', () => {
  it('folds the selected Clockwork reward before an empty outgoing frontier', () => {
    const sourceOccurrenceId = occurrence('combat08');
    const decision = createExitDecisionAddress(biome, {
      kind: 'occurrence',
      occurrenceId: sourceOccurrenceId,
    });
    let project = applyProjectCommand(completeProject(), catalog, {
      decision,
      kind: 'RemoveExitDecision',
    });
    project = applyProjectCommand(project, catalog, { decision, kind: 'CreateBatch' });
    const snapshot = materializeBiomePrefix(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      plan(project),
      traitContext(project),
    );
    if (snapshot?.entryRoom === undefined) {
      throw new Error('empty I decision fixture did not materialize a prefix');
    }
    const history = composeBiomeHistoryPrefix(
      catalog,
      Object.freeze({ ...snapshot, entryRoom: snapshot.entryRoom }),
      ordinaryPositionFor(catalog, Object.freeze({ ...snapshot, entryRoom: snapshot.entryRoom })),
      carriedHHistory().afterTransition,
    );
    if (history === null) throw new Error('empty I decision fixture has no history');
    const source = history.rooms.find(
      (room) =>
        room.origin.kind === 'occurrence' && room.origin.occurrenceId === sourceOccurrenceId,
    );

    expect(
      history.events.filter(
        (event) =>
          event.kind === 'clockworkNonGoalRewardSpawned' &&
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === sourceOccurrenceId,
      ),
    ).toHaveLength(1);
    expect(source?.preOutgoing?.ledgers.counters.clockworkGoalsRemaining).toBe(0);
    expect(source?.preOutgoing?.ledgers.counters.clockworkNonGoalRewardsAcquired).toBe(4);
  });

  it('keeps I entry and terminal Boss materialization deterministic', () => {
    const project = completeProject();
    const encodedBefore = encodeProjectDocument(project);
    const snapshot = materializeBiome(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      complete(project),
      traitContext(project),
    );
    const snapshotBatches = batches(snapshot);

    expect(snapshot.entryRoom).toMatchObject({
      kind: 'authored',
      gameName: 'I_Intro',
      entered: true,
    });
    expect(
      materializeBiome(
        catalog,
        biome,
        ordinaryPositionFor(catalog, biome),
        complete(project),
        traitContext(project),
      ),
    ).toEqual(snapshot);
    const prebosses = snapshotBatches
      .flatMap((batch) => batch.targets)
      .filter((target) => target.room.gameName === 'I_PreBoss02');
    expect(prebosses).toHaveLength(2);
    expect(prebosses.map((target) => target.room.entryState?.profileKey)).toEqual([
      undefined,
      'I_WorldShop',
    ]);
    expect(snapshot.fixedRoomLinks.map((link) => link.target.gameName)).toEqual(['I_Boss01']);
    expect(snapshot.biomeState).toEqual({ maxNonGoalRewards: 5 });
    expect(encodeProjectDocument(project)).toBe(encodedBefore);
  });

  it('shows each Goal door the goals remaining when its batch is generated', () => {
    const project = completeProject();
    const snapshot = materializeBiome(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      complete(project),
      traitContext(project),
    );
    const doors = batches(snapshot).flatMap((batch) =>
      batch.targets.map((target) => [
        target.room.gameName,
        clockworkDoorGoalsRemaining(batch, target),
      ]),
    );

    // A picked NonGoal leaves the count; Preboss is a Goal door at zero.
    expect(doors).toEqual([
      ['I_Combat01', 5],
      ['I_Combat03', 4],
      ['I_Story01', undefined],
      ['I_Combat04', 3],
      ['I_Combat05', undefined],
      ['I_Combat09', 3],
      ['I_Combat10', 2],
      ['I_Combat06', undefined],
      ['I_Combat11', 2],
      ['I_Combat12', 1],
      ['I_Combat07', undefined],
      ['I_Combat12', 1],
      ['I_PreBoss02', 0],
      ['I_Combat08', undefined],
      ['I_PreBoss02', 0],
    ]);
  });

  it("answers each exit decision's Clockwork door rewards as its batch materializes them", () => {
    const project = completeProject();
    const snapshot = materializeBiome(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      complete(project),
      traitContext(project),
    );
    const seen = new Set<string | undefined>();
    for (const batch of batches(snapshot)) {
      const rewards = clockworkExitRewards(catalog, project, batch.origin);
      for (const reward of rewards.values()) seen.add(reward);
      expect(
        batch.targets.map((target) => rewards.get(target.origin.exitKey)),
        batch.source.kind === 'occurrence' ? batch.source.occurrenceId : batch.source.decisionKey,
      ).toEqual(
        batch.targets.map((target) =>
          target.room.forcedRewardType === 'ClockworkGoal'
            ? 'goal'
            : target.room.countsTowardClockworkGoal === true
              ? 'counted'
              : undefined,
        ),
      );
    }
    expect(seen).toEqual(new Set(['goal', 'counted']));
    // No Clockwork rewards while the non-goal cap is unauthored.
    expect(
      clockworkExitRewards(
        catalog,
        createIProject('i-uncapped'),
        createExitDecisionAddress(biome, {
          kind: 'occurrence',
          occurrenceId: occurrence('combat07'),
        }),
      ).size,
    ).toBe(0);
  });

  it('carries H route state and advances Clockwork counters only at picked producer points', () => {
    const completeFixture = completeProject();
    const snapshot = materializeBiome(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      complete(completeFixture),
      traitContext(completeFixture),
    );
    const snapshotBatches = batches(snapshot);
    const history = composeBiomeHistory(
      catalog,
      snapshot,
      ordinaryPositionFor(catalog, snapshot),
      carriedHHistory().afterTransition,
    );
    const events = history.events;
    const started = events.find((event) => event.kind === 'biomeStarted');

    expect(started).toMatchObject({
      counters: {
        biomeDepthCache: 1,
        biomeEncounterDepth: 1,
        routeEncounterDepth: 20,
        roomHistoryOrdinal: 30,
        clockworkGoalsRemaining: 5,
        clockworkNonGoalRewardsAcquired: 0,
        clockworkMaxNonGoalRewards: 5,
      },
    });
    expect(
      events
        .filter((event) => event.kind === 'roomCreated')
        .slice(0, 2)
        .map((event) => ({ gameName: event.gameName, source: event.source })),
    ).toEqual([
      { gameName: 'I_Intro', source: 'biomeEntry' },
      { gameName: 'I_Combat01', source: 'generatedTarget' },
    ]);
    const firstGenerated = events.find(
      (event) => event.kind === 'roomCreated' && event.gameName === 'I_Combat01',
    );
    expect(firstGenerated).toMatchObject({
      source: 'generatedTarget',
      parentOrigin: { kind: 'occurrence' },
    });
    expect(events.filter((event) => event.kind === 'clockworkBatchStateRecorded')).toHaveLength(10);
    expect(events.filter((event) => event.kind === 'clockworkGoalAcquired')).toHaveLength(6);
    expect(events.filter((event) => event.kind === 'clockworkNonGoalRewardSpawned')).toHaveLength(
      4,
    );

    const pickedNonGoal = snapshotBatches[2]?.targets[1]?.room.origin;
    if (pickedNonGoal === undefined) {
      throw new Error('fixture lost picked NonGoal room');
    }
    const pickedNonGoalEvents = events.filter(
      (event) =>
        'origin' in event && JSON.stringify(event.origin) === JSON.stringify(pickedNonGoal),
    );
    expect(pickedNonGoalEvents.map((event) => event.kind)).toEqual([
      'roomCreated',
      'roomPrepared',
      'encounterRecorded',
      'roomEntered',
      'producerPointReached',
      'encounterStarted',
      'encounterDepthAdvanced',
      'encounterCompleted',
      'clockworkNonGoalRewardSpawned',
      'encounterEndEffectsApplied',
      'producerPointReached',
      'producerPointReached',
      'producerRoleAdvanced',
      'doorsOpened',
      'outgoingGenerationCheckpoint',
      'roomCommitted',
      'roomCountersAdvanced',
      'enteredRewardStoreRecorded',
      'roomExited',
      'roomDeparted',
    ]);
    expect(history.biomeCompletion.ledgers.counters).toMatchObject({
      biomeDepthCache: 13,
      biomeEncounterDepth: 10,
      routeEncounterDepth: 29,
      roomHistoryOrdinal: 42,
      clockworkGoalsRemaining: 0,
      clockworkNonGoalRewardsAcquired: 4,
      clockworkMaxNonGoalRewards: 5,
    });
    expect(history.afterTransition.ledgers.counters).toMatchObject({
      biomeDepthCache: 0,
      biomeEncounterDepth: 0,
      routeEncounterDepth: 29,
      roomHistoryOrdinal: 42,
      clockworkGoalsRemaining: 0,
      clockworkNonGoalRewardsAcquired: 4,
    });

    const firstBatch = snapshotBatches[0];
    if (firstBatch?.batchState.kind !== 'clockwork') {
      throw new Error('fixture lost first Clockwork batch');
    }
    const malformed = {
      ...snapshot,
      decisions: [
        {
          ...firstBatch,
          batchState: { ...firstBatch.batchState, goalsRemaining: 4 },
        },
        ...snapshot.decisions.slice(1),
      ],
    };
    expect(() =>
      composeBiomeHistory(
        catalog,
        malformed,
        ordinaryPositionFor(catalog, malformed),
        carriedHHistory().afterTransition,
      ),
    ).toThrowError(HistoryFoldContractError);
  });

  it('enters an authored Story without changing either Clockwork counter', () => {
    const project = projectWithPickedStory();
    const snapshot = materializeBiome(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      complete(project),
      traitContext(project),
    );
    const snapshotBatches = batches(snapshot);
    const history = composeBiomeHistory(
      catalog,
      snapshot,
      ordinaryPositionFor(catalog, snapshot),
      carriedHHistory().afterTransition,
    );
    const storyTarget = snapshotBatches[1]?.targets[1];

    expect(storyTarget).toMatchObject({
      picked: true,
      room: {
        gameName: 'I_Story01',
        incomingReward: { offer: { rewardType: 'Story' } },
      },
    });
    expect(storyTarget?.room.forcedRewardType).toBeUndefined();
    expect(storyTarget?.room.countsTowardClockworkGoal).toBeUndefined();
    expect(
      storyTarget?.room.roomLifecycleTimeline.boundaries.map((boundary) => boundary.kind),
    ).toEqual(['roomEntered', 'doorsOpened']);
    expect(
      storyTarget?.room.roomLifecycleTimeline.entries.some(
        (entry) => entry.kind === 'action' && entry.action.reference.kind === 'interactEncounter',
      ),
    ).toBe(true);
    expect(snapshotBatches.slice(0, -1).map((batch) => batch.batchState)).toMatchObject([
      { goalsRemaining: 5, nonGoalRewardsAcquired: 0 },
      { goalsRemaining: 4, nonGoalRewardsAcquired: 0 },
      { goalsRemaining: 4, nonGoalRewardsAcquired: 0 },
      { goalsRemaining: 3, nonGoalRewardsAcquired: 0 },
      { goalsRemaining: 2, nonGoalRewardsAcquired: 0 },
      { goalsRemaining: 1, nonGoalRewardsAcquired: 0 },
    ]);
    expect(history.events.filter((event) => event.kind === 'clockworkGoalAcquired')).toHaveLength(
      6,
    );
    expect(
      history.events.filter((event) => event.kind === 'clockworkNonGoalRewardSpawned'),
    ).toHaveLength(0);
    expect(
      history.events
        .filter(
          (event) =>
            'origin' in event &&
            JSON.stringify(event.origin) === JSON.stringify(storyTarget?.room.origin),
        )
        .filter(
          (event) =>
            event.kind === 'clockworkGoalAcquired' ||
            event.kind === 'clockworkNonGoalRewardSpawned',
        ),
    ).toEqual([]);
    expect(history.biomeCompletion.ledgers.counters).toMatchObject({
      clockworkGoalsRemaining: 0,
      clockworkNonGoalRewardsAcquired: 0,
    });
  });

  it('rejects a two-exit room after the authored non-goal limit is exhausted', () => {
    const project = projectWithExhaustedLimitDomain();
    const snapshot = materializeBiomePrefix(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      plan(project),
      traitContext(project),
    );
    if (snapshot === null || snapshot.entryRoom === undefined) {
      throw new Error('exhausted Clockwork fixture did not materialize a prefix');
    }
    const prefix = Object.freeze({ ...snapshot, entryRoom: snapshot.entryRoom });
    const history = composeBiomeHistoryPrefix(
      catalog,
      prefix,
      ordinaryPositionFor(catalog, prefix),
      carriedHHistory().afterTransition,
    );
    if (history === null) throw new Error('exhausted Clockwork fixture has no history');
    const generation = evaluateBiomeRoomGeneration(catalog, prefix, history, 4, {});
    const target = createTargetAddress(
      biome,
      { kind: 'occurrence', occurrenceId: occurrence('exhausted-combat18') },
      'exit2',
    );
    expect(generation.findings).toContainEqual(
      expect.objectContaining({
        code: 'targetRoomUnavailable',
        origin: target,
      }),
    );
    expect(
      generation.ordinaryBatches
        .flatMap((batch) => batch.targets.map((target) => target.pressure))
        .find((entry) => JSON.stringify(entry.targetOrigin) === JSON.stringify(target)),
    ).toMatchObject({
      selectedGameName: 'I_Combat21',
      selectedPossible: false,
      selectedExclusions: [
        {
          kind: 'eligibilityRequirement',
          evaluation: {
            kind: 'clockworkNonGoalCapacity',
            satisfied: false,
            acquired: 5,
            maximum: 5,
            reserve: 1,
          },
        },
      ],
    });
  });

  it('records a Devotion NonGoal spawn before its before-combat acquisition', () => {
    const project = completeProject({
      rewardType: 'Devotion',
      payload: {
        kind: 'DevotionPair',
        gods: ['ApolloUpgrade', 'ZeusUpgrade'] as const,
      },
    });
    const snapshot = materializeBiome(
      catalog,
      biome,
      ordinaryPositionFor(catalog, biome),
      complete(project),
      traitContext(project),
    );
    const snapshotBatches = batches(snapshot);
    const history = composeBiomeHistory(
      catalog,
      snapshot,
      ordinaryPositionFor(catalog, snapshot),
      carriedHHistory().afterTransition,
    );
    const devotionOrigin = snapshotBatches[2]?.targets[1]?.room.origin;
    if (devotionOrigin === undefined) {
      throw new Error('fixture lost picked Devotion NonGoal room');
    }

    expect(
      history.events
        .filter(
          (event) =>
            'origin' in event && JSON.stringify(event.origin) === JSON.stringify(devotionOrigin),
        )
        .map((event) => event.kind),
    ).toEqual([
      'roomCreated',
      'roomPrepared',
      'encounterRecorded',
      'roomEntered',
      'producerPointReached',
      'clockworkNonGoalRewardSpawned',
      'producerRoleAdvanced',
      'encounterStarted',
      'encounterDepthAdvanced',
      'encounterCompleted',
      'encounterEndEffectsApplied',
      'producerPointReached',
      'producerRoleAdvanced',
      'producerPointReached',
      'doorsOpened',
      'outgoingGenerationCheckpoint',
      'roomCommitted',
      'roomCountersAdvanced',
      'enteredRewardStoreRecorded',
      'roomExited',
      'roomDeparted',
    ]);
  });
});
