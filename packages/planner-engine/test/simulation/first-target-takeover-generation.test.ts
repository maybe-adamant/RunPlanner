import { ordinaryPositionFor } from '../support/route-position';
import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBatchRewardStoreAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createTargetAddress,
  resolveRoutePosition,
  semanticAddressKey,
  type ProjectDocument,
  type TargetAddress,
} from '@run-planner/engine/authored-project';
import type { Catalog, RoomDeclaration } from '@run-planner/engine/catalog-schema';
import {
  createPreparedProjectCandidateSession,
  composeBiomeHistoryPrefix,
  evaluateBiomeRoomGeneration,
  materializeBiomePrefix,
  simulateProject,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import {
  createCompleteFGProject,
  goldenGBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import { scheduleTestRequiredRoomActions } from '@run-planner/test-fixtures/shared';
import { createExitDecisionAddress } from '@run-planner/engine/authored-project';
import { evaluateTakeoverPrebossBatchCandidate } from '@run-planner/engine/simulation';
import {
  fGenerationBaselineBatches,
  fGenerationBiome,
  fGenerationOccurrenceId,
} from './support/f-generation-project';
import { evaluate } from './support/f-generation-evaluation';
import {
  buildAnomalyCapProject,
  buildArtemisSourceAnomalyProject,
  buildBelowDepthAnomalyProject,
  buildDreamAnomalyProject,
  buildShopSourceAnomalyProject,
  detourGBiome,
  dreamGBiome,
} from './support/detour-generation-fixtures';

function prefix(unplaced: ProjectDocument) {
  const project = scheduleTestRequiredRoomActions(unplaced, catalog, detourGBiome);
  const plan = project.route.biomes.find((biome) => biome.biomeKey === detourGBiome.biomeKey);
  const route = project.route;
  if (plan === undefined || route === undefined) throw new Error('G detour fixture is missing');
  const snapshot = materializeBiomePrefix(
    catalog,
    detourGBiome,
    ordinaryPositionFor(catalog, detourGBiome),
    plan,
    route.loadout,
  );
  if (snapshot === null || snapshot.entryRoom === undefined)
    throw new Error('G detour prefix is absent');
  const history = composeBiomeHistoryPrefix(
    catalog,
    snapshot,
    ordinaryPositionFor(catalog, snapshot),
  );
  if (history === null) throw new Error('G detour history is absent');
  return { snapshot: { ...snapshot, entryRoom: snapshot.entryRoom }, history };
}

function dreamPrefix(unplaced: ProjectDocument) {
  const project = scheduleTestRequiredRoomActions(unplaced, catalog, dreamGBiome);
  const plan = project.route.biomes.find((biome) => biome.biomeKey === dreamGBiome.biomeKey);
  if (plan === undefined) throw new Error('Dream G detour fixture is missing');
  const routePosition = resolveRoutePosition(catalog, project.route, dreamGBiome.biomeKey);
  const snapshot = materializeBiomePrefix(
    catalog,
    dreamGBiome,
    routePosition,
    plan,
    project.route.loadout,
  );
  if (snapshot === null || snapshot.entryRoom === undefined)
    throw new Error('Dream G detour prefix is absent');
  const history = composeBiomeHistoryPrefix(catalog, snapshot, routePosition);
  if (history === null) throw new Error('Dream G detour history is absent');
  return { snapshot: { ...snapshot, entryRoom: snapshot.entryRoom }, history };
}

/** The authored room at a door, which an Anomaly occupies. */
function doorRoom(project: ProjectDocument, target: TargetAddress) {
  const topology = project.route.biomes.find(
    (biome) => biome.biomeKey === target.biomeKey,
  )?.topology;
  const occurrenceId = topology?.decisions
    .flatMap((decision) =>
      decision.kind === 'exit' &&
      JSON.stringify(decision.source) === JSON.stringify(target.source) &&
      decision.normal.kind === 'batch'
        ? decision.normal.targets
        : [],
    )
    .find((candidate) => candidate.exitKey === target.exitKey)?.occurrenceId;
  if (occurrenceId === undefined) throw new Error(`${semanticAddressKey(target)} has no room`);
  return createOccurrenceAddress(
    createBiomeAddress(target.routeKey, target.biomeKey),
    occurrenceId,
  );
}

function catalogWithRoom(room: RoomDeclaration): Catalog {
  return Object.freeze({
    ...catalog,
    rooms: Object.freeze({
      ...catalog.rooms,
      values: Object.freeze(
        catalog.rooms.values.map((candidate) =>
          candidate.gameName === room.gameName ? room : candidate,
        ),
      ),
      byKey: Object.freeze({ ...catalog.rooms.byKey, [room.gameName]: room }),
    }),
  });
}

describe('first-target and takeover generation support', () => {
  it('groups each ordinary decision and preserves its physical target order', () => {
    const result = evaluate();
    const batches = result.generation.ordinaryBatches;

    expect(batches).toHaveLength(fGenerationBaselineBatches.length);
    expect(new Set(batches.map((batch) => semanticAddressKey(batch.origin))).size).toBe(
      batches.length,
    );
    for (const [index, authored] of fGenerationBaselineBatches.entries()) {
      const batch = batches[index];
      if (batch === undefined) throw new Error(`missing generation batch ${index + 1}`);
      expect(batch.targets).toHaveLength(authored.targets.length);
      expect(batch.targets.map((target) => target.origin.exitKey)).toEqual(
        authored.targets.map((_, targetIndex) => `exit${targetIndex + 1}`),
      );
      expect(
        batch.targets.every(
          (target) =>
            semanticAddressKey(target.pressure.targetOrigin) === semanticAddressKey(target.origin),
        ),
      ).toBe(true);
      expect(batch).not.toHaveProperty('forcePressure');
      expect(batch).not.toHaveProperty('anomalyTakeovers');
      expect(batch).not.toHaveProperty('fieldsCageOutcomes');
    }
    expect(result.generation).not.toHaveProperty('forcePressure');
    expect(result.generation).not.toHaveProperty('anomalyTakeovers');
    expect(result.generation).not.toHaveProperty('fieldsCageOutcomes');
    expect(evaluate().generation.ordinaryBatches).toEqual(batches);
  });

  it('reaches the takeover Preboss at the declared depth without treating force maximum as a ceiling', () => {
    const result = evaluate();
    const takeover = evaluateTakeoverPrebossBatchCandidate(
      catalog,
      result.snapshot,
      result.history,
      createExitDecisionAddress(fGenerationBiome, {
        kind: 'occurrence',
        occurrenceId: fGenerationOccurrenceId(10, 1),
      }),
      'F_PreBoss01',
      1,
      {},
    );

    expect(takeover.pressure.map((entry) => entry.beforeSequence)).toEqual(
      expect.arrayContaining([expect.any(Number)]),
    );
    expect(takeover.pressure).toHaveLength(2);
    expect(takeover.pressure.every((entry) => entry.biomeDepthCache === 10)).toBe(true);
    expect(takeover.pressure.every((entry) => entry.selectedPossible)).toBe(true);
    expect(
      takeover.pressure.every((entry) => entry.requiredForcedRoomGameNames.includes('F_PreBoss01')),
    ).toBe(true);
    expect(result.history.rooms.at(-4)?.preOutgoing?.ledgers.counters.biomeDepthCache).toBe(10);
  });
  it('does not let an aggregate-invalid three-door takeover suppress ordinary Door 1 support', () => {
    let project = createCompleteFGProject();
    const plan = project.route.biomes.find((biome) => biome.biomeKey === 'G');
    if (plan?.topology === null || plan === undefined) throw new Error('G topology is missing');
    const takeover = plan.topology.decisions.find(
      (candidate) =>
        candidate.kind === 'exit' &&
        candidate.normal.kind === 'batch' &&
        candidate.normal.targets.some(
          (target) =>
            plan.topology?.occurrences.find(
              (occurrence) => occurrence.occurrenceId === target.occurrenceId,
            )?.gameName === 'G_PreBoss01',
        ),
    );
    if (takeover?.kind !== 'exit') throw new Error('G takeover decision is missing');
    const decision = createExitDecisionAddress(goldenGBiome, takeover.source);
    const target = createTargetAddress(goldenGBiome, takeover.source, 'exit1');
    project = applyProjectCommand(project, catalog, { kind: 'RemoveExitDecision', decision });
    project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenGBiome, takeover.source),
      storeKey: 'RunProgress',
    });

    const preboss = catalog.rooms.byKey.G_PreBoss01;
    if (preboss === undefined) throw new Error('G Preboss declaration is missing');
    const cappedCatalog = catalogWithRoom(
      Object.freeze({
        ...preboss,
        caps: Object.freeze({ ...preboss.caps, maxCreationsThisRun: 1 }),
      }),
    );
    const session = createPreparedProjectCandidateSession(
      cappedCatalog,
      simulateProjectAssembly(cappedCatalog, project),
    );
    const ordinaryGameNames = cappedCatalog.rooms.values
      .filter(
        (room) =>
          room.roomSetKey === 'G' &&
          room.mode.kind === 'authored' &&
          room.prebossBatchPolicy?.kind !== 'takeOverNormalDoors',
      )
      .map((room) => room.gameName);
    const [takeoverCandidate, ...ordinaryCandidates] = session.evaluate([
      { kind: 'takeoverPrebossBatch' as const, source: decision, gameName: 'G_PreBoss01' },
      ...ordinaryGameNames.map((gameName) =>
        Object.freeze({ kind: 'roomTarget' as const, target, gameName }),
      ),
    ]);

    expect(takeoverCandidate).toMatchObject({
      kind: 'takeoverPrebossBatch',
      result: {
        support: 'impossible',
        selectedPossible: false,
        pressure: expect.arrayContaining([
          expect.objectContaining({
            selectedExclusionReasons: expect.arrayContaining(['maxCreationsThisRun']),
          }),
        ]),
      },
    });
    expect(
      ordinaryCandidates.some(
        (candidate) =>
          candidate.kind === 'roomTarget' &&
          candidate.result.pressure.selectedPossible &&
          !candidate.result.pressure.requiredForcedRoomGameNames.includes('G_PreBoss01'),
      ),
      JSON.stringify(ordinaryCandidates),
    ).toBe(true);
  });

  it.each([false, true])(
    'treats an earlier Anomaly as cap-consuming only when it has entered (entered=%s)',
    (firstAnomalySelected) => {
      const { project, laterTarget } = buildAnomalyCapProject(firstAnomalySelected);
      const { snapshot, history } = prefix(project);
      const generation = evaluateBiomeRoomGeneration(catalog, snapshot, history, 2, {});
      const unavailable = generation.findings.find(
        (finding) =>
          finding.code === 'targetRoomUnavailable' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(doorRoom(project, laterTarget)),
      );
      const takeover = generation.ordinaryBatches
        .flatMap((batch) => batch.targets.map((target) => target.anomaly))
        .find(
          (support) =>
            support !== undefined &&
            semanticAddressKey(support.origin) === semanticAddressKey(laterTarget),
        );
      expect(takeover).toBeDefined();
      if (!firstAnomalySelected) {
        expect(takeover).toMatchObject({ selectedPossible: true, failedConditions: [] });
        expect(unavailable).not.toMatchObject({
          evidence: expect.objectContaining({
            anomalyReplacement: expect.objectContaining({
              failedConditions: expect.arrayContaining(['enteredReplacementCap']),
            }),
          }),
        });
        return;
      }
      expect(takeover).toMatchObject({
        selectedPossible: false,
        priorEnteredReplacementCount: 1,
        maximumEnteredReplacementsThisRoute: 0,
        failedConditions: expect.arrayContaining(['enteredReplacementCap']),
      });
      expect(unavailable).toMatchObject({
        evidence: expect.objectContaining({
          anomalyReplacement: expect.objectContaining({
            priorEnteredReplacementCount: 1,
            maximumEnteredReplacementsThisRoute: 0,
            failedConditions: expect.arrayContaining(['enteredReplacementCap']),
          }),
        }),
      });
    },
  );

  it('publishes a below-depth normal target takeover as unavailable before it is authored', () => {
    const { project, earlyTarget } = buildBelowDepthAnomalyProject();
    const { snapshot, history } = prefix(project);
    const generation = evaluateBiomeRoomGeneration(catalog, snapshot, history, 2, {});
    expect(
      generation.ordinaryBatches.flatMap((batch) =>
        batch.targets.flatMap((target) => (target.anomaly === undefined ? [] : [target.anomaly])),
      ),
    ).toContainEqual(
      expect.objectContaining({
        origin: earlyTarget,
        selectedPossible: false,
        failedConditions: expect.arrayContaining(['minimumBiomeDepthCache']),
      }),
    );
  });

  it('withholds an otherwise eligible G Anomaly on Dream and retains its repair finding', () => {
    const ordinary = buildAnomalyCapProject(false);
    const ordinaryPrefix = prefix(ordinary.project);
    const ordinaryGeneration = evaluateBiomeRoomGeneration(
      catalog,
      ordinaryPrefix.snapshot,
      ordinaryPrefix.history,
      2,
      {},
    );
    const ordinarySupport = ordinaryGeneration.ordinaryBatches
      .flatMap((batch) => batch.targets.map((target) => target.anomaly))
      .find(
        (support) =>
          support !== undefined &&
          semanticAddressKey(support.origin) === semanticAddressKey(ordinary.laterTarget),
      );
    expect(ordinarySupport).toMatchObject({ selectedPossible: true, failedConditions: [] });

    const { project, target } = buildDreamAnomalyProject();
    const { snapshot, history } = dreamPrefix(project);
    const generation = evaluateBiomeRoomGeneration(catalog, snapshot, history, 1, {});
    const dreamSupport = generation.ordinaryBatches
      .flatMap((batch) => batch.targets.map((candidate) => candidate.anomaly))
      .find(
        (support) =>
          support !== undefined &&
          semanticAddressKey(support.origin) === semanticAddressKey(target),
      );
    expect(dreamSupport).toMatchObject({
      selectedPossible: false,
      failedConditions: ['sourceRouteExcluded'],
    });
    expect(dreamSupport?.sourceBiomeDepthCache).toBeGreaterThanOrEqual(3);
    expect(generation.findings).toContainEqual(
      expect.objectContaining({
        code: 'targetRoomUnavailable',
        origin: doorRoom(project, target),
        evidence: expect.objectContaining({
          anomalyReplacement: expect.objectContaining({
            failedConditions: ['sourceRouteExcluded'],
          }),
        }),
      }),
    );
  });

  it('keeps an Anomaly authored and finding-backed when its G_Shop source is excluded', () => {
    const { project, target } = buildShopSourceAnomalyProject();
    const { snapshot, history } = prefix(project);
    const generation = evaluateBiomeRoomGeneration(catalog, snapshot, history, 2, {});
    expect(
      generation.ordinaryBatches.flatMap((batch) =>
        batch.targets.flatMap((target) => (target.anomaly === undefined ? [] : [target.anomaly])),
      ),
    ).toContainEqual(
      expect.objectContaining({
        origin: target,
        selectedPossible: false,
        failedConditions: expect.arrayContaining(['sourceRoomExcluded']),
      }),
    );
    expect(generation.findings).toContainEqual(
      expect.objectContaining({
        code: 'targetRoomUnavailable',
        origin: doorRoom(project, target),
        evidence: expect.objectContaining({
          anomalyReplacement: expect.objectContaining({
            failedConditions: expect.arrayContaining(['sourceRoomExcluded']),
          }),
        }),
      }),
    );
  });

  it('keeps an Anomaly authored and finding-backed when its source selected Artemis', () => {
    const { project, target } = buildArtemisSourceAnomalyProject();
    const { snapshot, history } = prefix(project);
    const generation = evaluateBiomeRoomGeneration(catalog, snapshot, history, 2, {});
    expect(generation.findings).toContainEqual(
      expect.objectContaining({
        code: 'targetRoomUnavailable',
        origin: doorRoom(project, target),
        evidence: expect.objectContaining({
          anomalyReplacement: expect.objectContaining({
            excludedSourceEncounterKeys: ['ArtemisCombatG'],
            failedConditions: expect.arrayContaining(['sourceEncounterExcluded']),
          }),
        }),
      }),
    );
  });
});

describe('an Anomaly door judges its original room and its Anomaly apart', () => {
  // The golden G door whose original room is G_Combat12, past the Anomaly depth floor.
  const door = createTargetAddress(
    goldenGBiome,
    { kind: 'occurrence', occurrenceId: goldenGOccurrenceId(4, 1) },
    'exit2',
  );
  const anomalyDoor = () =>
    applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: door,
    });
  const withOriginal = (project: ProjectDocument, gameName: string) =>
    applyProjectCommand(project, catalog, {
      kind: 'ReplaceAnomalyReplacedRoom',
      occurrence: doorRoom(project, door),
      gameName,
    });
  const withReward = (project: ProjectDocument, rewardType: 'SpellDrop' | 'Devotion') =>
    applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenGBiome, doorRoom(project, door).occurrenceId),
      value:
        rewardType === 'Devotion'
          ? {
              rewardType,
              payload: { kind: 'DevotionPair', gods: ['AphroditeUpgrade', 'ApolloUpgrade'] },
            }
          : { rewardType },
    });
  const gBiome = (project: ProjectDocument) => {
    const biome = simulateProject(catalog, project).route?.biomes.find(
      (candidate) => candidate.biomeKey === 'G',
    );
    if (biome === undefined || !('roomGeneration' in biome)) throw new Error('G is not reached');
    return biome;
  };
  const takeover = (project: ProjectDocument, target: TargetAddress) =>
    gBiome(project)
      .roomGeneration.ordinary.ordinaryBatches.flatMap((batch) => batch.targets)
      .find((candidate) => semanticAddressKey(candidate.origin) === semanticAddressKey(target))
      ?.anomaly;

  it('reports an ineligible original room at the door, leaving the Anomaly valid', () => {
    // G_Combat02 already appeared twice in this biome.
    const project = withOriginal(anomalyDoor(), 'G_Combat02');
    expect(simulateProject(catalog, project).findings).toEqual([
      expect.objectContaining({
        code: 'targetRoomUnavailable',
        origin: door,
        evidence: expect.objectContaining({
          selectedGameName: 'G_Combat02',
          exclusionReasons: ['maxAppearancesThisBiome'],
        }),
      }),
    ]);
    expect(takeover(project, door)).toMatchObject({ selectedPossible: true, failedConditions: [] });
  });

  it("offers the door's original rooms as its room candidates", () => {
    const project = anomalyDoor();
    const candidates = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
    );
    const possible = (gameName: string) => {
      const result = candidates.evaluate({ kind: 'roomTarget', target: door, gameName });
      if (result.kind !== 'roomTarget') throw new Error(`${gameName} has no room candidate`);
      return result.result.pressure.selectedPossible;
    };
    expect(possible('G_Combat12')).toBe(true);
    expect(possible('G_Combat02')).toBe(false);
  });

  it.each(['SpellDrop', 'Devotion'] as const)(
    'reports %s, which the Anomaly room excludes, at the Anomaly and on its takeover capability',
    (rewardType) => {
      const project = withReward(anomalyDoor(), rewardType);
      expect(simulateProject(catalog, project).findings).toEqual([
        expect.objectContaining({
          code: 'targetRoomUnavailable',
          origin: doorRoom(project, door),
          evidence: {
            anomalyReplacement: expect.objectContaining({
              rememberedTargetGameName: 'G_Combat12',
              excludedIncomingRewardType: rewardType,
              failedConditions: ['incomingRewardExcluded'],
            }),
          },
        }),
      ]);
      expect(takeover(project, door)).toMatchObject({
        selectedPossible: false,
        excludedIncomingRewardType: rewardType,
        failedConditions: ['incomingRewardExcluded'],
      });
    },
  );

  it('withholds Make Anomaly from an ordinary door whose reward the Anomaly room excludes', () => {
    const project = withReward(createCompleteFGProject(), 'SpellDrop');
    expect(takeover(project, door)).toMatchObject({
      selectedPossible: false,
      excludedIncomingRewardType: 'SpellDrop',
      failedConditions: ['incomingRewardExcluded'],
    });
  });

  it('keeps both findings when the original room and the Anomaly fail, at one stop', () => {
    const original = withOriginal(anomalyDoor(), 'G_Combat02');
    const both = withReward(original, 'SpellDrop');
    const findings = simulateProject(catalog, both).findings;
    expect(findings).toHaveLength(2);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'targetRoomUnavailable',
          origin: door,
          evidence: expect.not.objectContaining({ anomalyReplacement: expect.anything() }),
        }),
        expect.objectContaining({
          code: 'targetRoomUnavailable',
          origin: doorRoom(both, door),
          evidence: {
            anomalyReplacement: expect.objectContaining({
              failedConditions: ['incomingRewardExcluded'],
            }),
          },
        }),
      ]),
    );
    // The Anomaly is judged with its door's generation: the walk stops where the door's own finding does.
    const stop = (project: ProjectDocument) => {
      const coverage = gBiome(project).coverage;
      return coverage.kind === 'prefix' ? coverage.roomStop : undefined;
    };
    expect(stop(withReward(anomalyDoor(), 'SpellDrop'))).toEqual(stop(original));
    expect(stop(both)).toEqual(stop(original));
    expect(stop(original)).toBeDefined();
  });
});
