import { catalog } from '@run-planner/hades2-catalog';
import {
  NO_PREVIOUS_RUNS,
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createHubRerollAddress,
  createEncounterPhaseAddress,
  createIncomingRewardAddress,
  createGorgonPhaseAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createRoomRunStateCheckpointAddress,
  createRoomActionAddress,
  createRouteAddress,
  createStartingRewardAddress,
  createTraitOfferAddress,
  roomActionKey,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { describe, expect, it } from 'vitest';
import { ordinaryRoutePosition } from '../support/route-position';

import {
  createCompleteFGProject,
  createGoldenFGHProject,
  goldenFStartId,
  goldenHBiome,
  loadNemesisFieldsCheckpoint,
} from '@run-planner/test-fixtures/underworld';
import {
  loadSurfaceNOProject,
  nOccurrenceId,
  surfaceNForfeitHubBoardProject,
  oBiome,
  oOccurrenceIds,
} from '@run-planner/test-fixtures/surface';
import { loadSurfacePSteadyGrowthShrineFrontierCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  authorLegalTraitOffers,
  stockTestProject,
  collectTestRequiredItems,
  replaceTestPlacedItem,
} from '@run-planner/test-fixtures/shared';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  forfeitOnionCandidateForProjectEvaluationAssembly,
  forfeitOnions,
  rerollSettlementForProjectEvaluationAssembly,
  simulateProject,
} from '../../src/simulation';
import { EMPTY_RESOURCE_PLACEMENTS } from '../../src/authored-project/defaults';
import { createArcanaFearState } from '../../src/simulation/arcana-fear';
import { createDefaultRouteLoadout } from '../../src/authored-project/loadout';
import { initializeTestRewardBranchForRoute } from '../support/arcana-fear';
import { supportedRerollRewards } from '../support/rerolls';
import { settleRewardSpawn } from '../../src/simulation/rewards/biome/offer-lifecycle/spawned-trait-offers';
import { evaluateProgressiveBiomeAssembly } from '../../src/simulation/progressive/biome';
import { createPreparedProjectCandidateSession } from '../../src/simulation/candidates';
import { simulateProjectAssembly } from '../../src/simulation/evaluation/project';

const biome = createBiomeAddress('Underworld', 'F');
const fieldsOccurrenceId = createOccurrenceId('golden-h-combat09');
const fieldsCage1 = createLocalRewardAddress(goldenHBiome, fieldsOccurrenceId, 'cages', 'cage1');
const fieldsCage2 = createLocalRewardAddress(goldenHBiome, fieldsOccurrenceId, 'cages', 'cage2');

function replayEnteredFieldsForfeit(rank: 0 | 1) {
  const baseline = simulateProject(catalog, createGoldenFGHProject());
  const previous = baseline.route?.biomes.find((candidate) => candidate.biomeKey === 'G');
  let project = loadNemesisFieldsCheckpoint();
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceFearVowRank',
    route: createRouteAddress('Underworld'),
    vowKey: 'BoonSkipShrineUpgrade',
    rank,
  });
  const route = project.route;
  const plan = route?.biomes.find((candidate) => candidate.biomeKey === 'H');
  if (route === undefined) throw new Error('expected Underworld route');
  if (previous?.authoring !== 'complete' || previous.validity !== 'valid' || plan === undefined)
    throw new Error('expected complete-valid G seed and authored Fields fixture');
  const arcanaFear = createArcanaFearState(catalog, route.loadout);
  const progressive = evaluateProgressiveBiomeAssembly(catalog, goldenHBiome, plan, {
    routePosition: ordinaryRoutePosition(catalog, 'Underworld', 'H'),
    resourcePlacements: EMPTY_RESOURCE_PLACEMENTS,
    previousRuns: NO_PREVIOUS_RUNS,
    loadout: route.loadout,
    seed: {
      history: previous.history,
      rewardFrontier: Object.freeze({
        ...previous.rewards.frontier!,
        state: Object.freeze({
          ...previous.rewards.frontier!.state,
          arcanaFear: Object.freeze({
            ...previous.rewards.frontier!.state.arcanaFear,
            fear: arcanaFear.fear,
          }),
        }),
      }),
    },
  });
  if (progressive === null) throw new Error('Fields fixture did not publish progressive assembly');
  return progressive;
}

function simulated(rewardType: 'Boon' | 'HermesUpgrade') {
  let project = createCompleteFGProject();
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceFearVowRank',
    route: createRouteAddress('Underworld'),
    vowKey: 'BoonSkipShrineUpgrade',
    rank: 1,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Underworld'),
    value:
      rewardType === 'Boon'
        ? { rewardType, payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } }
        : { rewardType },
  });
  if (rewardType === 'HermesUpgrade') {
    project = applyProjectCommand(project, catalog, {
      kind: 'RemoveRoomAction',
      action: createRoomActionAddress(
        biome,
        goldenFStartId,
        roomActionKey({
          kind: 'interactIncomingReward',
          producerPoint: 'roomRewardPickup',
          acquisitionRole: 'source',
        }),
      ),
    });
    // The owner picks up the Hermes reward.
    project = collectTestRequiredItems(project);
  }
  const result = simulateProject(catalog, project);
  const f = result.route?.biomes[0];
  if (f?.authoring !== 'complete') throw new Error('expected complete F simulation');
  return f.rewards;
}

function rewardsFor(project: ReturnType<typeof createCompleteFGProject>) {
  const result = simulateProject(catalog, project);
  const f = result.route?.biomes[0];
  if (f?.authoring !== 'complete') throw new Error('expected complete F simulation');
  return f.rewards;
}

describe('Vow of Forfeit Red Onion substitution', () => {
  it.each(['Boon', 'HermesUpgrade'] as const)(
    'substitutes the first ordinary %s acquisition with a required Red Onion',
    (rewardType) => {
      const rewards = simulated(rewardType);
      const branch = rewards.frontier;
      if (branch === undefined) throw new Error('expected reward branch');
      expect(branch.state.arcanaFear.fear.forfeitConsumed).toBe(true);
      expect(branch.events).toContainEqual(
        expect.objectContaining({
          kind: 'rewardForfeited',
          rewardType,
          replacementRewardType: 'RoomRewardConsolationPrize',
        }),
      );
      expect(
        branch.events.some(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            semanticAddressKey(event.origin) ===
              semanticAddressKey(createIncomingRewardAddress(biome, goldenFStartId)) &&
            event.acquisition.acquisition.gameName === 'RoomRewardConsolationPrize',
        ),
      ).toBe(true);
      expect(
        rewards.selectedTraitOffers.some(
          (offer) =>
            semanticAddressKey(offer.address.owner) ===
            semanticAddressKey(createIncomingRewardAddress(biome, goldenFStartId)),
        ),
      ).toBe(false);
    },
  );

  it('decides an ordinary room reward as it spawns at its encounter end, as its door previewed', () => {
    // A Selene Opening leaves F's first Boon or Hermes reward to an ordinary room.
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'SpellDrop' },
    });
    project = collectTestRequiredItems(authorLegalTraitOffers(collectTestRequiredItems(project)));
    const assembly = simulateProjectAssembly(catalog, project);
    const f = assembly.evaluation.route.biomes[0];
    if (f === undefined || !('rewards' in f) || !('history' in f))
      throw new Error('expected an evaluated F');
    const forfeited = f.rewards.frontier!.events.find((event) => event.kind === 'rewardForfeited');
    if (forfeited === undefined) throw new Error('expected an F Forfeit');

    const owner = createIncomingRewardAddress(biome, createOccurrenceId('golden-f-b2-e1'));
    expect(forfeited.origin).toEqual(owner);
    expect(
      f.history.events.find((event) => event.sequence === forfeited.historySequence)?.kind,
    ).toBe('encounterCompleted');
    expect(f.rewards.forfeitPeeks).toContainEqual(
      expect.objectContaining({ origin: forfeited.origin, takes: true }),
    );
    expect(
      acquisitionConversionCandidateForProjectEvaluationAssembly(
        assembly,
        createAcquisitionRoleAddress(owner, 'source'),
      )?.realizedAcquisition,
    ).toMatchObject({ acquisition: { gameName: 'RoomRewardConsolationPrize' } });
  });

  it('decides a picked Ship-wheel reward as it spawns after its combat, as the wheel previewed', () => {
    const o = simulateProject(catalog, loadSurfacePSteadyGrowthShrineFrontierCheckpoint()).route
      ?.biomes[1];
    if (o === undefined || !('rewards' in o) || !('history' in o))
      throw new Error('expected an evaluated O');
    const events = o.rewards.frontier!.events;
    const forfeited = events.find((event) => event.kind === 'rewardForfeited');
    if (forfeited === undefined) throw new Error('expected an O Forfeit');
    const onion = events.find(
      (event) =>
        event.kind === 'concreteAcquisition' &&
        semanticAddressKey(event.origin) === semanticAddressKey(forfeited.origin),
    );

    expect(forfeited.origin.kind).toBe('rewardWheelOffer');
    expect(
      o.history.events.find((event) => event.sequence === forfeited.historySequence)?.kind,
    ).toBe('encounterCompleted');
    expect(onion).toMatchObject({
      acquisition: { acquisition: { gameName: 'RoomRewardConsolationPrize' } },
    });
    expect(onion!.historySequence).toBeGreaterThan(forfeited.historySequence);
    expect(o.rewards.forfeitPeeks).toContainEqual(
      expect.objectContaining({ origin: forfeited.origin, takes: true }),
    );
  });

  it("spends the forced god's keepsake only when its loot is created, not when Forfeit replaced it", () => {
    const zeusBoon = (occurrenceId: string) => ({
      origin: createIncomingRewardAddress(biome, createOccurrenceId(occurrenceId)),
      offer: {
        rewardType: 'Boon' as const,
        payload: { kind: 'BoonSource' as const, source: 'ZeusUpgrade' },
      },
      producerLifecycleKey: 'RoomReward',
      forfeitEligible: true,
    });
    const defaultLoadout = createDefaultRouteLoadout(catalog);
    const initial = initializeTestRewardBranchForRoute(
      undefined,
      createArcanaFearState(catalog, {
        ...defaultLoadout,
        fearRanks: { ...defaultLoadout.fearRanks, BoonSkipShrineUpgrade: 1 },
      }),
      catalog,
      'ForceZeusBoonKeepsake',
    );
    const uses = (branch: typeof initial) =>
      branch.state.keepsakes.olympianSources[0]?.remainingForceUses;
    expect(uses(initial)).toBe(1);

    const forfeited = settleRewardSpawn(catalog, initial, zeusBoon('first'), 1);
    expect(forfeited.state.arcanaFear.fear.forfeitConsumed).toBe(true);
    expect(uses(forfeited)).toBe(1);
    const created = settleRewardSpawn(catalog, forfeited, zeusBoon('second'), 2);
    expect(created.events.filter((event) => event.kind === 'rewardForfeited')).toHaveLength(1);
    expect(uses(created)).toBe(0);
  });

  it('fixes the first qualifying entered Fields cage before its later pickup', () => {
    const replay = replayEnteredFieldsForfeit(1);
    const branch = replay.evaluation.rewards.frontier;
    if (branch === undefined) throw new Error('expected Fields reward branch');
    const forfeited = branch.events.find(
      (event) =>
        event.kind === 'rewardForfeited' &&
        semanticAddressKey(event.origin) === semanticAddressKey(fieldsCage1),
    );
    const onion = branch.events.find(
      (event) =>
        event.kind === 'concreteAcquisition' &&
        semanticAddressKey(event.origin) === semanticAddressKey(fieldsCage1),
    );
    const laterPickup = branch.events.find(
      (event) =>
        event.kind === 'concreteAcquisition' &&
        semanticAddressKey(event.origin) === semanticAddressKey(fieldsCage2),
    );
    const laterBoon = branch.events.find(
      (event) =>
        event.kind === 'concreteAcquisition' &&
        event.historySequence > (onion?.historySequence ?? Infinity) &&
        event.acquisition.acquisition.gameName === 'HestiaUpgrade',
    );
    const fieldsForfeits = branch.events.filter(
      (event) =>
        event.kind === 'rewardForfeited' &&
        event.origin.kind === 'localReward' &&
        event.origin.biomeKey === 'H',
    );

    if (forfeited === undefined) throw new Error('expected entered Fields Forfeit evidence');
    expect(forfeited).toMatchObject({
      rewardType: 'HermesUpgrade',
      replacementRewardType: 'RoomRewardConsolationPrize',
    });
    expect(onion).toMatchObject({
      acquisition: { acquisition: { gameName: 'RoomRewardConsolationPrize' } },
    });
    expect(
      branch.events.some(
        (event) =>
          event.kind === 'rewardOffered' &&
          semanticAddressKey(event.origin) === semanticAddressKey(fieldsCage1) &&
          event.offer.rewardType === 'HermesUpgrade',
      ),
    ).toBe(true);
    expect(forfeited?.historySequence).toBeLessThan(onion?.historySequence ?? Infinity);
    expect(laterPickup?.historySequence).toBeLessThan(onion?.historySequence ?? Infinity);
    expect(fieldsForfeits).toEqual([forfeited]);
    // The door into the Fields room previewed the Onion on the first cage's Hermes reward.
    expect(replay.evaluation.rewards.forfeitPeeks).toContainEqual(
      expect.objectContaining({ origin: fieldsCage1, takes: true }),
    );
    expect(laterBoon).toMatchObject({
      acquisition: { acquisition: { gameName: 'HestiaUpgrade' } },
    });
    expect(
      branch.events.some(
        (event) =>
          event.kind === 'rewardForfeited' &&
          semanticAddressKey(event.origin) === semanticAddressKey(fieldsCage2),
      ),
    ).toBe(false);
    expect(
      (branch.state.traitHistory?.events ?? []).some(
        (event) =>
          'owner' in event && semanticAddressKey(event.owner) === semanticAddressKey(fieldsCage1),
      ),
    ).toBe(false);
    expect(
      replay.candidateArtifacts.acquisitionConversions.at(
        createAcquisitionRoleAddress(fieldsCage1, 'self'),
      ),
    ).toMatchObject({
      realizedAcquisition: {
        acquisition: { kind: 'consumable', gameName: 'RoomRewardConsolationPrize' },
      },
    });
    const fieldsEntrySnapshot = replay.evaluation.rewards.runStateSnapshots.find(
      (snapshot) =>
        semanticAddressKey(snapshot.owner) ===
        semanticAddressKey(
          createRoomRunStateCheckpointAddress(
            createOccurrenceAddress(goldenHBiome, fieldsOccurrenceId),
            { kind: 'roomEntered' },
          ),
        ),
    );
    expect(fieldsEntrySnapshot?.forfeitStatus).toBe('consumed');

    const inactiveBranch = replayEnteredFieldsForfeit(0).evaluation.rewards.frontier;
    if (inactiveBranch === undefined) throw new Error('expected inactive Fields reward branch');
    expect(
      inactiveBranch.events.some(
        (event) =>
          event.kind === 'rewardForfeited' &&
          semanticAddressKey(event.origin) === semanticAddressKey(fieldsCage1),
      ),
    ).toBe(false);
    expect(
      inactiveBranch.events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          semanticAddressKey(event.origin) === semanticAddressKey(fieldsCage1) &&
          event.acquisition.acquisition.gameName !== 'RoomRewardConsolationPrize',
      ),
    ).toBe(true);
  });

  it('publishes the entry-fixed Fields cage realization while a sibling cage blocks', () => {
    let project = applyProjectCommand(loadNemesisFieldsCheckpoint(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    // The vow changes the F boons, so the Postboss Pool list is redrawn as an edit would.
    project = authorLegalTraitOffers(stockTestProject(authorLegalTraitOffers(project)));
    // A new cage2 Boon resets its trait offer, so evaluation blocks at cage2's
    // pickup, which precedes cage1's pickup in this room.
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceLocalReward',
      reward: fieldsCage2,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'DemeterUpgrade' } },
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const fields = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'H');
    expect(fields?.findings.map((finding) => finding.code)).toEqual(['traitOfferMissing']);
    expect(fields?.findings[0]?.origin).toMatchObject({ kind: 'traitOffer', owner: fieldsCage2 });

    const cage1Role = createAcquisitionRoleAddress(fieldsCage1, 'self');
    expect(acquisitionConversionCandidateForProjectEvaluationAssembly(assembly, cage1Role)).toEqual(
      {
        realizedAcquisition: {
          role: 'self',
          lifecyclePoint: 'roomRewardPickup',
          acquisition: { kind: 'consumable', gameName: 'RoomRewardConsolationPrize' },
        },
      },
    );
    // The unreached pickup has no conversion context to answer.
    expect(
      createPreparedProjectCandidateSession(catalog, assembly).evaluate({
        kind: 'acquisitionConversion',
        acquisition: cage1Role,
      }),
    ).toMatchObject({ kind: 'unavailable' });
  });

  it('substitutes the picked Thessaly Ship-wheel Boon while keeping its trait child dormant', () => {
    const owner = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat04,
      'wheel1',
      'offer1',
    );
    const value = {
      rewardType: 'Boon' as const,
      payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
    };
    let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Surface'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    const session = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
    );

    expect(session.evaluate({ kind: 'rewardWheelOffer', offer: owner, value })).toMatchObject({
      kind: 'rewardWheelOffer',
      result: { supported: true, findings: [] },
    });

    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer: owner,
      value,
    });
    const result = simulateProject(catalog, project);
    const o = result.route?.biomes.find((candidate) => candidate.biomeKey === 'O');
    if (o?.authoring !== 'complete') throw new Error('expected complete O simulation');
    const branch = o.rewards.frontier;
    if (branch === undefined) throw new Error('expected reward branch');

    expect(branch.state.arcanaFear.fear.forfeitConsumed).toBe(true);
    expect(branch.events).toContainEqual(
      expect.objectContaining({
        kind: 'rewardForfeited',
        origin: owner,
        rewardType: 'Boon',
        replacementRewardType: 'RoomRewardConsolationPrize',
      }),
    );
    expect(
      branch.events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          semanticAddressKey(event.origin) === semanticAddressKey(owner) &&
          event.acquisition.acquisition.gameName === 'RoomRewardConsolationPrize',
      ),
    ).toBe(true);
    expect(
      o.rewards.selectedTraitOffers.some(
        (offer) => semanticAddressKey(offer.address.owner) === semanticAddressKey(owner),
      ),
    ).toBe(false);
  });

  describe('Ship-wheel Forfeit at its post-combat spawn', () => {
    const wheel = createRewardWheelAddress(oBiome, oOccurrenceIds.combat04, 'wheel1');
    const offer1 = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat04,
      'wheel1',
      'offer1',
    );
    const offer2 = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat04,
      'wheel1',
      'offer2',
    );
    const combat1 = createEncounterPhaseAddress(
      oBiome,
      createOccurrenceAddress(oBiome, oOccurrenceIds.combat04),
      'Combat1',
    );
    const boon = {
      rewardType: 'Boon' as const,
      payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
    };
    const withForfeit = () =>
      applyProjectCommand(loadSurfaceNOProject(), catalog, {
        kind: 'ReplaceFearVowRank',
        route: createRouteAddress('Surface'),
        vowKey: 'BoonSkipShrineUpgrade',
        rank: 1,
      });
    // An unsupported Gorgon condition blocks at the fight's outcome, between
    // the wheel reward's spawn and its pickup.
    const blockedAtCombat = (project: ReturnType<typeof withForfeit>) => {
      const assembly = simulateProjectAssembly(
        catalog,
        applyProjectCommand(project, catalog, {
          kind: 'ReplaceGorgonDeathDefianceCondition',
          phase: combat1,
          value: true,
        }),
      );
      expect(assembly.evaluation.issue).toMatchObject({
        kind: 'invalid',
        owner: createGorgonPhaseAddress(combat1),
        reasons: [expect.objectContaining({ code: 'gorgonConditionUnavailable' })],
      });
      return assembly;
    };
    const forfeitEvents = (assembly: ReturnType<typeof simulateProjectAssembly>) => {
      const o = assembly.evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'O');
      if (o === undefined || !('rewards' in o)) throw new Error('expected O reward evaluation');
      return o.rewards.frontier!.events.filter(
        (event) =>
          event.kind === 'rewardForfeited' &&
          semanticAddressKey(event.origin) === semanticAddressKey(offer1),
      );
    };

    it('keeps the spawned Onion through a block before its pickup and settles the same outcome after it', () => {
      const project = authorLegalTraitOffers(
        replaceTestPlacedItem(withForfeit(), {
          kind: 'ReplaceRewardWheelOffer',
          offer: offer1,
          value: boon,
        }),
      );
      const role = createAcquisitionRoleAddress(offer1, 'source');

      const blocked = blockedAtCombat(project);
      const fixed = acquisitionConversionCandidateForProjectEvaluationAssembly(blocked, role);
      expect(fixed).toEqual({
        realizedAcquisition: {
          role: 'source',
          lifecyclePoint: 'roomRewardPickup',
          acquisition: { kind: 'consumable', gameName: 'RoomRewardConsolationPrize' },
        },
      });
      // The wheel reward spawned after its combat, so Forfeit is already spent.
      expect(forfeitEvents(blocked)).toHaveLength(1);
      expect(
        createPreparedProjectCandidateSession(catalog, blocked).evaluate({
          kind: 'acquisitionConversion',
          acquisition: role,
        }),
      ).toMatchObject({ kind: 'unavailable' });

      const settled = simulateProjectAssembly(catalog, project);
      expect(settled.evaluation.issue).toBeUndefined();
      const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(settled, role);
      expect(capability?.timePieceAssessment).toBeDefined();
      expect(capability?.realizedAcquisition).toEqual(fixed?.realizedAcquisition);
      expect(forfeitEvents(settled)).toHaveLength(1);
    });

    it('previews the Onion on an unpicked qualifying offer and nothing on a non-qualifying pick', () => {
      let project = applyProjectCommand(withForfeit(), catalog, {
        kind: 'ReplaceRewardWheelOfferCount',
        wheel,
        offerCount: 2,
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceRewardWheelOffer',
        offer: offer2,
        value: boon,
      });
      const blocked = blockedAtCombat(project);
      // The game shows the Onion on each qualifying offer as the wheel opens.
      expect(
        acquisitionConversionCandidateForProjectEvaluationAssembly(
          blocked,
          createAcquisitionRoleAddress(offer2, 'source'),
        ),
      ).toEqual({
        realizedAcquisition: {
          role: 'source',
          lifecyclePoint: 'roomRewardPickup',
          acquisition: { kind: 'consumable', gameName: 'RoomRewardConsolationPrize' },
        },
      });
      expect(forfeitEvents(blocked)).toEqual([]);
      const o = blocked.evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'O');
      expect(o !== undefined && 'rewards' in o ? o.rewards.forfeitPeeks : undefined).toContainEqual(
        expect.objectContaining({ origin: offer2, takes: true }),
      );
      expect(
        acquisitionConversionCandidateForProjectEvaluationAssembly(
          blocked,
          createAcquisitionRoleAddress(offer1, 'self'),
        ),
      ).toBeUndefined();
    });
  });

  it('does not forfeit a qualifying unpicked Ship-wheel preview', () => {
    const wheel = createRewardWheelAddress(oBiome, oOccurrenceIds.combat04, 'wheel1');
    const pickedOwner = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat04,
      'wheel1',
      'offer1',
    );
    const previewOwner = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat04,
      'wheel1',
      'offer2',
    );
    let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Surface'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOfferCount',
      wheel,
      offerCount: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: previewOwner,
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    });
    const result = simulateProject(catalog, project);
    const o = result.route?.biomes.find((candidate) => candidate.biomeKey === 'O');
    if (o?.authoring !== 'complete') throw new Error('expected complete O simulation');
    const branch = o.rewards.frontier;
    if (branch === undefined) throw new Error('expected reward branch');

    expect(branch.events).toContainEqual(
      expect.objectContaining({
        kind: 'concreteAcquisition',
        origin: pickedOwner,
        acquisition: expect.objectContaining({
          acquisition: expect.objectContaining({ gameName: 'MaxHealthDrop' }),
        }),
      }),
    );
    expect(
      branch.events.some(
        (event) =>
          event.kind === 'rewardForfeited' &&
          semanticAddressKey(event.origin) === semanticAddressKey(previewOwner),
      ),
    ).toBe(false);
    expect(
      branch.events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          semanticAddressKey(event.origin) === semanticAddressKey(previewOwner),
      ),
    ).toBe(false);
  });

  it('keeps the selected door/bag outcome while its invalid dormant child produces no evaluation or finding', () => {
    const owner = createIncomingRewardAddress(biome, goldenFStartId);
    let project = createCompleteFGProject();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(owner, 'source'),
      value: {
        kind: 'traits',
        giverKey: 'Apollo',
        options: [
          { traitKey: 'ApolloCastBoon', rarity: 'Common' },
          { traitKey: 'ApolloSprintBoon', rarity: 'Common' },
          { traitKey: 'ApolloManaBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    const withoutForfeit = rewardsFor(
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceFearVowRank',
        route: createRouteAddress('Underworld'),
        vowKey: 'BoonSkipShrineUpgrade',
        rank: 0,
      }),
    );
    expect(withoutForfeit.findings).toContainEqual(
      expect.objectContaining({
        code: 'traitOfferGenerationUnavailable',
        origin: createTraitOfferAddress(owner, 'source'),
      }),
    );
    const rewards = rewardsFor(project);
    const branch = rewards.frontier!;
    expect(branch.state.bags.RunProgress?.remainingEntryCounts).toBeDefined();
    expect(
      branch.events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          semanticAddressKey(event.origin) === semanticAddressKey(owner) &&
          event.acquisition.acquisition.gameName === 'RoomRewardConsolationPrize',
      ),
    ).toBe(true);
    expect(
      rewards.selectedTraitOffers.some(
        (offer) => semanticAddressKey(offer.address.owner) === semanticAddressKey(owner),
      ),
    ).toBe(false);
    expect(rewards.findings).not.toContainEqual(
      expect.objectContaining({ origin: createTraitOfferAddress(owner, 'source') }),
    );
    expect(
      (branch.state.traitHistory?.events ?? []).some(
        (event) =>
          'owner' in event && semanticAddressKey(event.owner) === semanticAddressKey(owner),
      ),
    ).toBe(false);
  });

  it('keeps the unavailable acquisition in the progressive candidate frontier without exposing its dormant trait child', () => {
    const owner = createIncomingRewardAddress(biome, goldenFStartId);
    let project = createCompleteFGProject();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    const session = createPreparedProjectCandidateSession(
      catalog,
      simulateProjectAssembly(catalog, project),
    );
    expect(
      session.evaluate({
        kind: 'traitOffer',
        trait: createTraitOfferAddress(owner, 'source'),
        value: {
          kind: 'traits',
          giverKey: 'Apollo',
          options: [{ traitKey: 'ApolloCastBoon', rarity: 'Common' }],
          selectedOptionKey: 'option1',
        },
      }),
    ).toMatchObject({ kind: 'unavailable' });
  });
});

describe('Vow of Forfeit on the Hub board', () => {
  const n = createBiomeAddress('Surface', 'N');
  const hub = { kind: 'hubDecision', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' } as const;
  const door = (slotKey: string) => createIncomingRewardAddress(n, nOccurrenceId(slotKey));
  const doorKeys = (...slotKeys: string[]) =>
    slotKeys.map((slotKey) => semanticAddressKey(door(slotKey))).sort();
  const base = surfaceNForfeitHubBoardProject();
  // With no visit the Hub is never restored, so its first draw's previews stand.
  const firstDraw = applyProjectCommand(base, catalog, {
    kind: 'ReplaceHubActionOrder',
    hub,
    actions: [],
  });
  const evaluated = (project: ProjectDocument) => {
    const evaluation = simulateProject(catalog, project);
    const biome = evaluation.route?.biomes[0];
    if (biome === undefined || !('rewards' in biome)) throw new Error('expected an evaluated N');
    return { status: evaluation.status, rewards: biome.rewards };
  };
  const onionDoors = (project: ProjectDocument) =>
    (evaluated(project).rewards.forfeitPeeks ?? [])
      .map((peek) => semanticAddressKey(peek.origin))
      .sort();
  /** Presses one board door at an index of the Hub's actions, drawing the first Boon supported there. */
  function pressBoon(project: ProjectDocument, hubSlotKey: string, index: number) {
    const inserted = applyProjectCommand(project, catalog, {
      kind: 'InsertHubReroll',
      hub,
      hubSlotKey,
      reward: { rewardType: 'MaxHealthDrop' },
      index,
    });
    const reroll = createHubRerollAddress(n, 'hub', 'r1');
    const [reward] = supportedRerollRewards(inserted, reroll, ['Boon']);
    if (reward === undefined) throw new Error(`no Boon is supported for ${hubSlotKey}`);
    const pressed = collectTestRequiredItems(
      applyProjectCommand(inserted, catalog, { kind: 'ReplaceHubRerollReward', reroll, reward }),
    );
    expect(
      rerollSettlementForProjectEvaluationAssembly(
        simulateProjectAssembly(catalog, pressed),
        reroll,
      ),
    ).toMatchObject({ reward });
    return pressed;
  }

  it('previews the Onion on each Boon and Hermes door of a board drawn while Forfeit is unspent', () => {
    // The Hub awaits its first visit.
    expect(evaluated(firstDraw).status).toBe('incomplete');
    // combat01 and combat02 draw health and mana, which Forfeit never takes.
    expect(onionDoors(firstDraw)).toEqual(
      doorKeys(
        'combat03',
        'combat05',
        'combat09',
        'combat10',
        'combat11',
        'combat23',
        'miniBoss01',
      ),
    );
  });

  it("previews the Onion on a door's Boon pressed while Forfeit is unspent", () => {
    expect(onionDoors(firstDraw)).not.toContain(semanticAddressKey(door('combat01')));
    const pressed = pressBoon(firstDraw, 'combat01', 0);
    expect(onionDoors(pressed)).toContain(semanticAddressKey(door('combat01')));
    // The door's own Onion turns on with the press.
    const room = createOccurrenceAddress(n, nOccurrenceId('combat01'));
    expect(forfeitOnions(evaluated(firstDraw).rewards).door(room)).toBe(false);
    expect(forfeitOnions(evaluated(pressed).rewards).door(room)).toBe(true);
  });

  it('drops the Onion from every open door once the Hub is restored after Forfeit was used', () => {
    const { status, rewards } = evaluated(base);
    expect(status).toBe('valid');
    // The first visit's Hermes reward is the one Forfeit takes.
    expect(
      rewards.frontier!.events.filter((event) => event.kind === 'rewardForfeited'),
    ).toMatchObject([{ origin: door('combat05'), rewardType: 'HermesUpgrade' }]);
    // Only the entered door keeps the preview it showed; a later press shows none either.
    expect(onionDoors(base)).toEqual(doorKeys('combat05'));
    const pressed = pressBoon(base, 'combat03', 2);
    expect(evaluated(pressed).status).toBe('valid');
    expect(onionDoors(pressed)).toEqual(doorKeys('combat05'));
  });

  const forfeitTakes = (
    project: ProjectDocument,
    owner: Parameters<typeof forfeitOnionCandidateForProjectEvaluationAssembly>[1],
  ) => {
    const capability = forfeitOnionCandidateForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, project),
      owner,
    );
    if (capability === undefined) throw new Error(`no Onion preview reached ${owner.kind}`);
    return ['Boon', 'HermesUpgrade', 'MaxHealthDrop'].filter((type) => capability.takes(type));
  };

  it("marks a blank board door's Boon and Hermes options as the board stops on it", () => {
    const blank = JSON.parse(JSON.stringify(firstDraw)) as {
      route: { biomes: { topology: { occurrences: Record<string, unknown>[] } }[] };
    };
    const occurrence = blank.route.biomes[0]!.topology.occurrences.find(
      (candidate) => candidate.occurrenceId === nOccurrenceId('combat09'),
    ) as { state: { reward: unknown } };
    occurrence.state.reward = null;
    const project = blank as unknown as ProjectDocument;
    expect(simulateProject(catalog, project).issue?.owner).toEqual(door('combat09'));
    expect(forfeitTakes(project, door('combat09'))).toEqual(['Boon', 'HermesUpgrade']);
    // The stopped board shows no Onion of its own.
    expect(onionDoors(project)).toEqual([]);
  });

  it("marks a board press's Boon and Hermes results while Forfeit is unspent at the press", () => {
    const reroll = createHubRerollAddress(n, 'hub', 'r1');
    /** A press whose result is not set yet, its picker still open. */
    const blankPress = (project: ProjectDocument, hubSlotKey: string, index: number) =>
      applyProjectCommand(project, catalog, { kind: 'InsertHubReroll', hub, hubSlotKey, index });
    expect(forfeitTakes(blankPress(firstDraw, 'combat01', 0), reroll)).toEqual([
      'Boon',
      'HermesUpgrade',
    ]);
    expect(forfeitTakes(pressBoon(firstDraw, 'combat01', 0), reroll)).toEqual([
      'Boon',
      'HermesUpgrade',
    ]);
    // After the first visit's Hermes spent Forfeit, a later stay's press shows none.
    expect(forfeitTakes(blankPress(base, 'combat03', 2), reroll)).toEqual([]);
  });
});

describe("the game's Onion on doors, Fields cages and Ship wheel offers", () => {
  const fRoom = (occurrenceId: string) =>
    createOccurrenceAddress(biome, createOccurrenceId(occurrenceId));

  it('marks the door whose Boon Forfeit would take while it is unspent', () => {
    // A Selene Opening leaves F's first Boon or Hermes reward to an ordinary room.
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'SpellDrop' },
    });
    const onions = forfeitOnions(
      rewardsFor(
        collectTestRequiredItems(authorLegalTraitOffers(collectTestRequiredItems(project))),
      ),
    );
    expect(onions.door(fRoom('golden-f-b2-e1'))).toBe(true);
    expect(
      onions.reward(createIncomingRewardAddress(biome, createOccurrenceId('golden-f-b2-e1'))),
    ).toBe(true);
    // Its sibling door draws health, which Forfeit never takes.
    expect(onions.door(fRoom('golden-f-b2-e2'))).toBe(false);
  });

  it('marks no door once the opening Boon spent Forfeit', () => {
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    const f = simulateProject(catalog, project).route?.biomes[0];
    if (f === undefined || !('rewards' in f)) throw new Error('expected an evaluated F');
    expect(
      f.rewards.frontier!.events.find((event) => event.kind === 'rewardForfeited')?.origin,
    ).toEqual(createIncomingRewardAddress(biome, goldenFStartId));
    const onions = forfeitOnions(f.rewards);
    // Later doors draw Boons and a Hermes.
    for (const occurrenceId of [
      'golden-f-b2-e1',
      'golden-f-b6-e1',
      'golden-f-b6-e2',
      'golden-f-b8-e2',
    ])
      expect(onions.door(fRoom(occurrenceId))).toBe(false);
    expect(f.rewards.forfeitPeeks).toBeUndefined();
  });

  it("marks the door into the Fields room for its Hermes cage, and that cage's own Onion", () => {
    const rewards = replayEnteredFieldsForfeit(1).evaluation.rewards;
    const onions = forfeitOnions(rewards);
    expect(onions.reward(fieldsCage1)).toBe(true);
    expect(onions.door(createOccurrenceAddress(goldenHBiome, fieldsOccurrenceId))).toBe(true);
    expect(
      forfeitOnions(replayEnteredFieldsForfeit(0).evaluation.rewards).door(
        createOccurrenceAddress(goldenHBiome, fieldsOccurrenceId),
      ),
    ).toBe(false);
  });

  it('marks the Ship wheel offer Forfeit takes', () => {
    const o = simulateProject(catalog, loadSurfacePSteadyGrowthShrineFrontierCheckpoint()).route
      ?.biomes[1];
    if (o === undefined || !('rewards' in o)) throw new Error('expected an evaluated O');
    const forfeited = o.rewards.frontier!.events.find((event) => event.kind === 'rewardForfeited');
    if (forfeited?.origin.kind !== 'rewardWheelOffer')
      throw new Error('expected an O wheel Forfeit');
    const onions = forfeitOnions(o.rewards);
    expect(onions.reward(forfeited.origin)).toBe(true);
    // A wheel offer is no door.
    expect(onions.door(createOccurrenceAddress(oBiome, forfeited.origin.occurrenceId))).toBe(false);
  });

  it("keeps only the entered Hub door's Onion once the Hub is restored after Forfeit was used", () => {
    const n = createBiomeAddress('Surface', 'N');
    const evaluation = simulateProject(catalog, surfaceNForfeitHubBoardProject());
    const rewards = evaluation.route?.biomes[0];
    if (rewards === undefined || !('rewards' in rewards))
      throw new Error('expected an evaluated N');
    const onions = forfeitOnions(rewards.rewards);
    const room = (slotKey: string) => createOccurrenceAddress(n, nOccurrenceId(slotKey));
    expect(onions.door(room('combat05'))).toBe(true);
    for (const slotKey of [
      'combat03',
      'combat09',
      'combat10',
      'combat11',
      'combat23',
      'miniBoss01',
    ])
      expect(onions.door(room(slotKey))).toBe(false);
  });
});

describe("Forfeit's Onion on the rewards a door, cage or wheel offer could show", () => {
  const takes = (
    capability: ReturnType<typeof forfeitOnionCandidateForProjectEvaluationAssembly>,
    rewardTypes: readonly string[],
  ) => rewardTypes.filter((rewardType) => capability?.takes(rewardType) === true);
  const optionTypes = ['Boon', 'HermesUpgrade', 'MaxHealthDrop', 'Devotion'] as const;
  const fDoor = (occurrenceId: string) =>
    createIncomingRewardAddress(biome, createOccurrenceId(occurrenceId));
  /** A Selene Opening leaves F's first Boon or Hermes reward to an ordinary room. */
  const seleneOpening = () => {
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'SpellDrop' },
    });
    return collectTestRequiredItems(authorLegalTraitOffers(collectTestRequiredItems(project)));
  };

  it("marks a door's Boon and Hermes options while Forfeit is unspent, its reward set or blank", () => {
    const project = seleneOpening();
    const assembly = simulateProjectAssembly(catalog, project);
    // The health door: Forfeit would take a Boon or Hermes drawn in its place.
    expect(
      takes(
        forfeitOnionCandidateForProjectEvaluationAssembly(assembly, fDoor('golden-f-b2-e2')),
        optionTypes,
      ),
    ).toEqual(['Boon', 'HermesUpgrade']);
    // Its sibling Boon spends Forfeit, so the walk stops before b6's doors open.
    expect(
      forfeitOnionCandidateForProjectEvaluationAssembly(assembly, fDoor('golden-f-b6-e1')),
    ).toBeUndefined();

    // A door whose reward is not chosen yet still previews Forfeit as the doors open.
    const blank = JSON.parse(JSON.stringify(project)) as {
      route: { biomes: { topology: { occurrences: Record<string, unknown>[] } }[] };
    };
    const occurrence = blank.route.biomes[0]!.topology.occurrences.find(
      (candidate) => candidate.occurrenceId === 'golden-f-b2-e2',
    ) as { state: { reward: unknown }; roomActions: { order: unknown[] } };
    occurrence.state.reward = null;
    occurrence.roomActions.order = [];
    expect(
      takes(
        forfeitOnionCandidateForProjectEvaluationAssembly(
          simulateProjectAssembly(catalog, blank as unknown as ProjectDocument),
          fDoor('golden-f-b2-e2'),
        ),
        optionTypes,
      ),
    ).toEqual(['Boon', 'HermesUpgrade']);
  });

  it('marks no door option once the opening Boon spent Forfeit', () => {
    const assembly = simulateProjectAssembly(
      catalog,
      applyProjectCommand(createGoldenFGHProject(), catalog, {
        kind: 'ReplaceFearVowRank',
        route: createRouteAddress('Underworld'),
        vowKey: 'BoonSkipShrineUpgrade',
        rank: 1,
      }),
    );
    const capability = forfeitOnionCandidateForProjectEvaluationAssembly(
      assembly,
      fDoor('golden-f-b2-e1'),
    );
    expect(capability).toBeDefined();
    expect(takes(capability, optionTypes)).toEqual([]);
  });

  it("marks the starting reward's Boon and Hermes options, unpreviewed, as Forfeit takes it at its spawn", () => {
    const withForfeit = (rank: 0 | 1) =>
      applyProjectCommand(createGoldenFGHProject(), catalog, {
        kind: 'ReplaceFearVowRank',
        route: createRouteAddress('Underworld'),
        vowKey: 'BoonSkipShrineUpgrade',
        rank,
      });
    const startingReward = createStartingRewardAddress('Underworld');
    const assembly = simulateProjectAssembly(catalog, withForfeit(1));
    // The walk takes the opening Boon as it spawns, which the query answers.
    const f = assembly.evaluation.route.biomes[0];
    if (f === undefined || !('rewards' in f)) throw new Error('expected an evaluated F');
    expect(
      f.rewards.frontier!.events.find((event) => event.kind === 'rewardForfeited')?.origin,
    ).toEqual(createIncomingRewardAddress(biome, goldenFStartId));
    expect(
      takes(forfeitOnionCandidateForProjectEvaluationAssembly(assembly, startingReward), [
        ...optionTypes,
        'SpellDrop',
      ]),
    ).toEqual(['Boon', 'HermesUpgrade']);
    // A blank starting reward stops the route at its start; its options still read Forfeit.
    expect(
      takes(
        forfeitOnionCandidateForProjectEvaluationAssembly(
          simulateProjectAssembly(
            catalog,
            applyProjectCommand(withForfeit(1), catalog, {
              kind: 'ReplaceStartingReward',
              reward: startingReward,
              value: null,
            }),
          ),
          startingReward,
        ),
        optionTypes,
      ),
    ).toEqual(['Boon', 'HermesUpgrade']);
    const inactive = forfeitOnionCandidateForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, withForfeit(0)),
      startingReward,
    );
    expect(inactive).toBeDefined();
    expect(takes(inactive, optionTypes)).toEqual([]);
  });

  it("marks a Fields cage's Boon and Hermes options while Forfeit is unspent", () => {
    const cage = (rank: 0 | 1) =>
      replayEnteredFieldsForfeit(rank).candidateArtifacts.acquisitionConversions.forfeitAt(
        fieldsCage2,
      );
    expect(takes(cage(1), optionTypes)).toEqual(['Boon', 'HermesUpgrade']);
    expect(cage(0)).toBeDefined();
    expect(takes(cage(0), optionTypes)).toEqual([]);
  });

  it("marks a Ship wheel offer's Boon and Hermes options at its wheel's opening", () => {
    const project = loadSurfacePSteadyGrowthShrineFrontierCheckpoint();
    const o = simulateProject(catalog, project).route?.biomes[1];
    if (o === undefined || !('rewards' in o)) throw new Error('expected an evaluated O');
    const forfeited = o.rewards.frontier!.events.find((event) => event.kind === 'rewardForfeited');
    if (forfeited?.origin.kind !== 'rewardWheelOffer')
      throw new Error('expected an O wheel Forfeit');
    expect(
      takes(
        forfeitOnionCandidateForProjectEvaluationAssembly(
          simulateProjectAssembly(catalog, project),
          forfeited.origin,
        ),
        optionTypes,
      ),
    ).toEqual(['Boon', 'HermesUpgrade']);
  });
});
