import { ordinaryPositionFor } from '../support/route-position';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  assembleRoomActionDomain,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createEncounterPhaseAddress,
  createFieldsSpatialAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createNemesisRandomEventAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  roomActionKey,
  createTraitOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  semanticAddressKey,
  type AuthoredNemesisRandomEventOutcome,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  nemesisRandomEventCandidateSupportForProjectEvaluationAssembly,
  simulateProject,
  simulateProjectAssembly,
  type NemesisRandomEventAssessment,
} from '@run-planner/engine/simulation';
import {
  createGoldenFGHIProject,
  createGoldenFGHProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenHBiome,
  replaceNemesisRandomEventInteraction,
} from '@run-planner/test-fixtures/underworld';
import {
  collectTestRequiredItems,
  scheduleTestRequiredRoomActions,
  withItemContent,
} from '@run-planner/test-fixtures/shared';
import { reachedFrontier } from '../support/reward-frontier';
import type {
  CanonicalAuthoredRoom,
  CanonicalBiome,
  MaterializedBiomePrefix,
} from '../../src/simulation/materialization';

const eventRoom = createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(5, 1));

function evaluatedRoom(project: ProjectDocument, biomeKey: string, occurrenceId: string) {
  const biome = simulateProject(catalog, project).route?.biomes.find(
    (candidate) => candidate.biomeKey === biomeKey,
  );
  const prefix: CanonicalBiome | MaterializedBiomePrefix | undefined =
    biome === undefined
      ? undefined
      : 'snapshot' in biome
        ? biome.snapshot
        : 'materializedPrefix' in biome
          ? biome.materializedPrefix
          : undefined;
  const rooms: CanonicalAuthoredRoom[] = prefix?.entryRoom === undefined ? [] : [prefix.entryRoom];
  for (const decision of prefix?.decisions ?? [])
    if (decision.kind === 'batch') rooms.push(...decision.targets.map((target) => target.room));
  const room = rooms.find((candidate) => candidate.occurrenceId === occurrenceId);
  if (room === undefined) throw new Error(`${occurrenceId} was not evaluated`);
  return room;
}

/** Positions of any encounter markers for the event, its interaction and its result pickup. */
function eventTimeline(room: CanonicalAuthoredRoom, phaseKey: string) {
  const entries = room.roomLifecycleTimeline.entries;
  const boundary = (key: string) =>
    entries.findIndex((entry) => entry.kind === 'boundary' && entry.boundary.key === key);
  const action = (key: string) =>
    entries.findIndex((entry) => entry.kind === 'action' && entry.action.key === key);
  return {
    begun: boundary(`encounterBegun:${phaseKey}`),
    start: boundary(`encounterStarted:${phaseKey}`),
    interaction: action(roomActionKey({ kind: 'interactEncounter', phaseKey })),
    end: boundary(`encounterEnd:${phaseKey}`),
    result: action(
      roomActionKey({
        kind: 'interactAcquisitionEntry',
        siteKey: `nemesisGenerated:${phaseKey}`,
        entryKey: 'result',
      }),
    ),
  };
}

const nemesisRandomEventFamilies = [
  'freeItem',
  'goldTrade',
  'damageTrade',
  'traitTrade',
  'damageContestSuccess',
  'damageContestFailure',
] as const;

describe('Nemesis random events', () => {
  const phase = createEncounterPhaseAddress(
    goldenFBiome,
    { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
    'Encounter',
  );

  function occurrence(project: ProjectDocument) {
    const selected = project.route?.biomes[0]?.topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(5, 1),
    );
    if (selected === undefined) throw new Error('missing selected F Nemesis occurrence');
    return selected;
  }

  function selectEvent(project = createGoldenFGHIProject()) {
    return collectTestRequiredItems(
      applyProjectCommand(project, catalog, {
        kind: 'SelectEncounter',
        phase,
        encounterKey: 'NemesisRandomEvent',
      }),
    );
  }

  function selectFamily(
    project: ProjectDocument,
    family: AuthoredNemesisRandomEventOutcome['kind'],
  ) {
    return collectTestRequiredItems(
      applyProjectCommand(project, catalog, {
        kind: 'SelectNemesisRandomEventFamily',
        event: createNemesisRandomEventAddress(phase),
        family,
      }),
    );
  }

  function insertOptionalResult(unplaced: ProjectDocument) {
    const project = collectTestRequiredItems(unplaced);
    const selected = occurrence(project);
    const reference = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'nemesisGenerated:Encounter',
      entryKey: 'result',
    };
    const sourceIndex = selected.roomActions.order.findIndex(
      (candidate) => candidate.kind === 'interactEncounter' && candidate.phaseKey === 'Encounter',
    );
    if (sourceIndex < 0) throw new Error('missing required Nemesis interaction action');
    return applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(
        goldenFBiome,
        selected.occurrenceId,
        roomActionKey(reference),
      ),
      reference,
      index: sourceIndex + 1,
    });
  }

  function sharedResult(
    assessment: NemesisRandomEventAssessment | undefined,
    key:
      | 'freeItemRewardTypes'
      | 'goldTradeRewardTypes'
      | 'damageTradeRewardTypes'
      | 'damageContestSuccessRewardTypes'
      | 'traitTradeTraitKeys',
  ) {
    const value = assessment?.[key][0];
    if (value === undefined) throw new Error(`missing Nemesis candidate domain ${key}`);
    return value;
  }

  it.each(nemesisRandomEventFamilies)(
    'settles the %s family through the ordinary generated-pickup path',
    (family) => {
      let project = selectFamily(
        selectEvent(),
        family.startsWith('damageContest') ? 'damageContest' : (family as 'freeItem'),
      );
      const unresolved = simulateProjectAssembly(catalog, project);
      const capability = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
        unresolved,
        createNemesisRandomEventAddress(phase),
      );
      if (capability === undefined) throw new Error('missing reached Nemesis candidate support');
      const assessment = capability.assessment;

      let value: AuthoredNemesisRandomEventOutcome;
      let rewardType: string;
      let optional = false;
      let removedTraitKey: string | undefined;
      switch (family) {
        case 'freeItem':
          value = { kind: 'freeItem' };
          rewardType = sharedResult(assessment, 'freeItemRewardTypes');
          optional = true;
          break;
        case 'goldTrade':
          value = { kind: 'goldTrade', response: 'accept' };
          rewardType = sharedResult(assessment, 'goldTradeRewardTypes');
          break;
        case 'damageTrade':
          value = { kind: 'damageTrade', response: 'accept' };
          rewardType = sharedResult(assessment, 'damageTradeRewardTypes');
          break;
        case 'traitTrade': {
          const traitKey = sharedResult(assessment, 'traitTradeTraitKeys');
          value = { kind: 'traitTrade', traitKey, response: 'accept' };
          rewardType = 'RoomMoneyTripleDrop';
          removedTraitKey = traitKey;
          break;
        }
        case 'damageContestSuccess':
          value = { kind: 'damageContest', result: 'success' };
          rewardType = sharedResult(assessment, 'damageContestSuccessRewardTypes');
          optional = true;
          break;
        case 'damageContestFailure':
          value = { kind: 'damageContest', result: 'failure' };
          rewardType = capability.damageContestFailureRewardType;
          optional = true;
          break;
      }
      if (rewardType === '') throw new Error(`missing result for ${family}`);
      project = replaceNemesisRandomEventInteraction(
        project,
        createNemesisRandomEventAddress(phase),
        value,
        { rewardType },
      );
      project = optional ? insertOptionalResult(project) : collectTestRequiredItems(project);

      const evaluated = simulateProjectAssembly(catalog, project).evaluation;
      expect(evaluated.findings).not.toContainEqual(
        expect.objectContaining({
          code: expect.stringMatching(/^nemesisOutcome(?:Missing|Unavailable)$/),
        }),
      );
      const f = evaluated.route.biomes.find((biome) => biome.origin.biomeKey === 'F');
      if (f === undefined || !('rewards' in f)) throw new Error('missing evaluated F rewards');
      expect(
        reachedFrontier(f.rewards).every((branch) =>
          branch.events.some(
            (event) =>
              event.kind === 'concreteAcquisition' &&
              event.acquisition.acquisition.gameName === rewardType &&
              event.settlement?.site.pointKey === 'nemesisGenerated:Encounter' &&
              event.settlement.entry.entryKey === 'result',
          ),
        ),
      ).toBe(true);
      // No encounter runs for her: her talk row hosts the event, and the result she
      // drops follows it.
      const timeline = eventTimeline(
        evaluatedRoom(project, goldenFBiome.biomeKey, goldenFOccurrenceId(5, 1)),
        'Encounter',
      );
      expect([timeline.begun, timeline.start, timeline.end]).toEqual([-1, -1, -1]);
      expect(timeline.interaction).toBeGreaterThan(0);
      expect(timeline.result).toBeGreaterThan(timeline.interaction);
      if (removedTraitKey !== undefined) {
        expect(
          reachedFrontier(f.rewards).every(
            (branch) =>
              branch.state.traitHistory !== undefined &&
              branch.state.traitHistory.equippedTraits[removedTraitKey] === undefined &&
              branch.state.traitHistory.previouslyPickedTraitKeys.includes(removedTraitKey),
          ),
        ).toBe(true);
      }
    },
  );

  it('publishes Nemesis free-item result at the event address without a Shop action', () => {
    let project = selectEvent();
    project = replaceNemesisRandomEventInteraction(
      project,
      createNemesisRandomEventAddress(phase),
      { kind: 'freeItem' },
      { rewardType: 'LastStandDrop' },
    );
    project = insertOptionalResult(project);
    const evaluation = simulateProjectAssembly(catalog, project).evaluation;
    const biome = evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'F');
    if (biome?.authoring !== 'complete') throw new Error('Nemesis F evaluation is incomplete');
    expect(biome.rewards.frontier).toBeDefined();
  });

  it('reuses Time Piece and Sea Star capability while forbidding Artificer on the event result', () => {
    let project = selectEvent();
    project = replaceNemesisRandomEventInteraction(
      project,
      createNemesisRandomEventAddress(phase),
      { kind: 'freeItem' },
      { rewardType: 'ArmorBoost' },
    );
    const source = createAcquisitionRoleAddress(
      createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(
          createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(5, 1)),
          'nemesisGenerated:Encounter',
        ),
        'result',
      ),
      'self',
    );
    const timePiece = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: source,
      value: { kind: 'timePiece' },
    });
    expect(
      occurrence(timePiece).acquisitionSites?.['nemesisGenerated:Encounter']?.pickupEntries?.result
        ?.dispositionByAcquisitionRole.self,
    ).toEqual({ kind: 'timePiece' });
    expect(
      createPreparedProjectCandidateSession(
        catalog,
        simulateProjectAssembly(catalog, insertOptionalResult(project)),
      ).evaluate({ kind: 'acquisitionConversion', acquisition: source }),
    ).toMatchObject({
      kind: 'acquisitionConversion',
      result: {
        timePieceConvertible: true,
        artificerConvertible: false,
        seaStarSupported: false,
        unsupportedEvidence: expect.arrayContaining([
          expect.objectContaining({ blocksArtificerConversion: true }),
        ]),
      },
    });
    const seaStar = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition: source,
      procced: true,
    });
    expect(
      Object.keys(occurrence(seaStar).acquisitionSites ?? {}).some((siteKey) =>
        siteKey.startsWith('seaStarDuplicate:'),
      ),
    ).toBe(true);
  });

  it('retains F/G incoming draws while the selected event exposes its exact repair domain', () => {
    let project = createGoldenFGHIProject();
    const before = project.route?.biomes[0]?.topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === goldenFOccurrenceId(5, 1),
    )?.state;
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    const restored = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'GeneratedF',
    });
    expect(occurrence(restored).state).toEqual(before);
    // The restored reward is live again for the owner to pick up.
    expect(
      assembleRoomActionDomain({
        producer: true,
        routePosition: ordinaryPositionFor(catalog, goldenFBiome),
        catalog,
        biome: goldenFBiome,
        topology: restored.route.biomes[0]!.topology!,
        occurrence: occurrence(restored),
      }).contributions,
    ).toContainEqual(
      expect.objectContaining({
        participation: 'required',
        reference: expect.objectContaining({ kind: 'interactIncomingReward' }),
      }),
    );
    const laterPhase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(7, 1) },
      'Encounter',
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase: laterPhase,
      encounterKey: 'NemesisRandomEvent',
    });
    const after = project.route?.biomes[0]?.topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === goldenFOccurrenceId(5, 1),
    )?.state;
    expect(after).toEqual(before);
    const selectedOccurrence = project.route?.biomes[0]?.topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(5, 1),
    );
    if (selectedOccurrence === undefined) throw new Error('missing selected F Nemesis occurrence');
    expect(selectedOccurrence.roomActions.order).not.toContainEqual(
      expect.objectContaining({ kind: 'interactIncomingReward' }),
    );
    expect(
      assembleRoomActionDomain({
        producer: true,
        routePosition: ordinaryPositionFor(catalog, goldenFBiome),
        catalog,
        biome: goldenFBiome,
        topology: project.route.biomes[0]!.topology!,
        occurrence: selectedOccurrence,
      }).contributions,
    ).not.toContainEqual(
      expect.objectContaining({
        reference: expect.objectContaining({ kind: 'interactIncomingReward' }),
      }),
    );

    const event = createNemesisRandomEventAddress(phase);
    const familyMissing = simulateProjectAssembly(catalog, project);
    expect(familyMissing.evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'nemesisOutcomeMissing', origin: event }),
    );
    // The family is fixed on entry: its block stops at the Overview, before the interaction.
    const blocked = familyMissing.evaluation.route.biomes.find(
      (biome) => biome.origin.biomeKey === 'F',
    );
    if (blocked === undefined || !('coverage' in blocked) || blocked.coverage.kind !== 'prefix')
      throw new Error('missing blocked F evaluation');
    expect(blocked.coverage.blockedAt).toEqual(event);
    expect(blocked.coverage.roomTimeline).toBeUndefined();
    // She queues her event as she spawns on entry: its families are reached with the Overview,
    // its domains only with her interaction.
    const entered = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
      familyMissing,
      event,
    );
    expect(entered?.familyKeys).toHaveLength(5);
    expect(entered?.assessment).toBeUndefined();
    const unplaced = applyProjectCommand(project, catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event,
      family: 'goldTrade',
    });
    expect(occurrence(unplaced).roomActions.order).not.toContainEqual(
      expect.objectContaining({ kind: 'interactEncounter' }),
    );
    const beforeInteraction = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, unplaced),
      event,
    );
    expect(beforeInteraction?.familyKeys).toHaveLength(5);
    expect(beforeInteraction?.assessment).toBeUndefined();
    const assembly = simulateProjectAssembly(catalog, selectFamily(project, 'goldTrade'));
    const capability = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
      assembly,
      event,
    );
    expect(capability?.assessment).toBeDefined();
    expect(
      nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
        assembly,
        createNemesisRandomEventAddress(laterPhase),
      ),
    ).toBeUndefined();
    expect(capability?.familyKeys).toEqual([
      'freeItem',
      'goldTrade',
      'damageTrade',
      'traitTrade',
      'damageContest',
    ]);
    expect(capability?.assessment).toMatchObject({
      freeItemRewardTypes: expect.arrayContaining(['EmptyMaxHealthDrop', 'HealDrop']),
    });
    expect(
      ((branch) =>
        branch !== undefined &&
        branch.goldTradeRewardTypes.includes('StackUpgrade') &&
        branch.goldTradeRewardTypes.includes('WeaponUpgrade') &&
        branch.damageTradeRewardTypes.includes('StackUpgrade') &&
        !branch.damageTradeRewardTypes.includes('TalentDrop') &&
        !branch.damageContestSuccessRewardTypes.includes('TalentDrop'))(capability?.assessment),
    ).toBe(true);
    const f = assembly.evaluation.route.biomes.find((biome) => biome.origin.biomeKey === 'F');
    if (f === undefined || !('rewards' in f)) throw new Error('missing evaluated F rewards');
    const incoming = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(5, 1));
    expect(
      reachedFrontier(f.rewards).some((branch) =>
        branch.events.some(
          (event) =>
            event.kind === 'rewardOffered' &&
            semanticAddressKey(event.origin) === semanticAddressKey(incoming),
        ),
      ),
    ).toBe(true);
    expect(
      reachedFrontier(f.rewards).some((branch) =>
        branch.events.some(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            semanticAddressKey(event.origin) === semanticAddressKey(incoming),
        ),
      ),
    ).toBe(false);
  });

  it('refuses her damage trade on entry while the hero holds the Demeter hit shield', () => {
    const shieldRoom = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(3, 1));
    let shielded = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward: shieldRoom,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'DemeterUpgrade' } },
    });
    shielded = applyProjectCommand(shielded, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(shieldRoom, 'source'),
      value: {
        kind: 'traits',
        giverKey: 'Demeter',
        options: [
          { traitKey: 'ReserveManaHitShieldBoon', rarity: 'Common' },
          { traitKey: 'DemeterCastBoon', rarity: 'Common' },
          { traitKey: 'DemeterSprintBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    } as never);
    shielded = selectEvent(collectTestRequiredItems(shielded));
    const event = createNemesisRandomEventAddress(phase);
    const entered = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, shielded),
      event,
    );
    expect(entered?.unavailableFamilies).toEqual({
      damageTrade: { kind: 'heldTrait', traitKey: 'ReserveManaHitShieldBoon' },
    });
    // A retained refused family keeps its value and stops the walk at her room's Overview.
    const refused = simulateProjectAssembly(catalog, selectFamily(shielded, 'damageTrade'));
    expect(occurrence(refused.project).encounters.nemesisRandomEventByPhase?.Encounter?.kind).toBe(
      'damageTrade',
    );
    expect(refused.evaluation.findings).toEqual([
      expect.objectContaining({
        code: 'nemesisEventUnavailable',
        origin: event,
        evidence: {
          kind: 'damageTrade',
          reason: 'heldTrait',
          traitKey: 'ReserveManaHitShieldBoon',
        },
      }),
    ]);
    expect(
      nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(refused, event)?.assessment,
    ).toBeUndefined();
    const allowed = simulateProjectAssembly(catalog, selectFamily(shielded, 'goldTrade'));
    expect(allowed.evaluation.findings).not.toContainEqual(
      expect.objectContaining({ code: 'nemesisEventUnavailable' }),
    );
  });

  it('blocks an unavailable trait trade at the event before its required child can settle', () => {
    let project = createGoldenFGHIProject();
    const unavailableTrait = catalog.traitGivers.values.find(
      (giver) => giver.providerKind === 'olympian',
    )?.traitKeys[0];
    if (unavailableTrait === undefined) throw new Error('catalog lost Olympian traits');
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    project = replaceNemesisRandomEventInteraction(
      project,
      createNemesisRandomEventAddress(phase),
      { kind: 'traitTrade', traitKey: unavailableTrait, response: 'accept' },
      { rewardType: 'RoomMoneyTripleDrop' },
    );
    const evaluation = simulateProjectAssembly(
      catalog,
      collectTestRequiredItems(project),
    ).evaluation;
    expect(evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'nemesisOutcomeUnavailable' }),
    );
    const f = evaluation.route.biomes.find((biome) => biome.origin.biomeKey === 'F');
    if (f === undefined || !('rewards' in f)) throw new Error('missing evaluated F rewards');
    expect(
      reachedFrontier(f.rewards).some((branch) =>
        branch.events.some(
          (event) =>
            event.kind === 'concreteAcquisition' &&
            event.acquisition.acquisition.gameName === 'RoomMoneyTripleDrop',
        ),
      ),
    ).toBe(false);
  });

  it('reports unresolved interaction detail at the required action after family selection', () => {
    const project = selectFamily(selectEvent(), 'freeItem');
    const interaction = createRoomActionAddress(
      goldenFBiome,
      goldenFOccurrenceId(5, 1),
      roomActionKey({ kind: 'interactEncounter', phaseKey: 'Encounter' }),
    );
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'nemesisOutcomeMissing', origin: interaction }),
    );
    expect(
      nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
        assembly,
        createNemesisRandomEventAddress(phase),
      )?.assessment,
    ).toBeDefined();
  });

  it.each([
    [{ kind: 'goldTrade', response: null } as const, 'MaxHealthDrop'],
    [{ kind: 'damageContest', result: null } as const, 'StackUpgrade'],
  ])('asks her answer at the required action once her offer is set: %o', (value, rewardType) => {
    const event = createNemesisRandomEventAddress(phase);
    const project = replaceNemesisRandomEventInteraction(selectEvent(), event, value, {
      rewardType,
    });
    const interaction = createRoomActionAddress(
      goldenFBiome,
      goldenFOccurrenceId(5, 1),
      roomActionKey({ kind: 'interactEncounter', phaseKey: 'Encounter' }),
    );
    const assembly = simulateProjectAssembly(catalog, collectTestRequiredItems(project));
    expect(assembly.evaluation.issue).toMatchObject({
      kind: 'incomplete',
      reasons: [
        expect.objectContaining({
          code: 'nemesisOutcomeMissing',
          origin: interaction,
          evidence: { kind: value.kind },
        }),
      ],
    });
    // Unanswered, her result has not spawned: no pickup to place, not even a Consolation.
    expect(
      project.route.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === goldenFOccurrenceId(5, 1),
      )!.roomActions.order,
    ).not.toContainEqual(expect.objectContaining({ siteKey: 'nemesisGenerated:Encounter' }));
  });

  it('retains a declined trade result without activating its pickup or trait removal', () => {
    let project = createGoldenFGHIProject();
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    project = replaceNemesisRandomEventInteraction(
      project,
      createNemesisRandomEventAddress(phase),
      { kind: 'goldTrade', response: 'decline' },
      { rewardType: 'MaxHealthDrop' },
    );
    const occurrence = project.route?.biomes[0]?.topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(5, 1),
    );
    if (occurrence === undefined) throw new Error('missing declined event occurrence');
    expect(
      assembleRoomActionDomain({
        producer: true,
        routePosition: ordinaryPositionFor(catalog, goldenFBiome),
        catalog,
        biome: goldenFBiome,
        topology: project.route.biomes[0]!.topology!,
        occurrence,
      }).contributions,
    ).not.toContainEqual(
      expect.objectContaining({
        reference: expect.objectContaining({ kind: 'interactAcquisitionEntry' }),
      }),
    );
    expect(simulateProjectAssembly(catalog, project).evaluation.findings).not.toContainEqual(
      expect.objectContaining({ code: 'nemesisOutcomeUnavailable' }),
    );
  });

  it('uses the inventory at the Nemesis interaction before, between, and after Fields cages', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat05');
    const owner = createOccurrenceAddress(goldenHBiome, occurrenceId);
    const passive = createEncounterPhaseAddress(
      goldenHBiome,
      { kind: 'occurrence', occurrenceId },
      'Passive',
    );
    const event = createNemesisRandomEventAddress(passive);
    const action = createRoomActionAddress(
      goldenHBiome,
      occurrenceId,
      roomActionKey({ kind: 'interactEncounter', phaseKey: 'Passive' }),
    );
    let project = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'SelectEncounter',
      phase: passive,
      encounterKey: 'NemesisRandomEvent',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsSpatialPoint',
      spatial: createFieldsSpatialAddress(owner, { kind: 'nemesis' }),
      pointId: 623602,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event,
      family: 'traitTrade',
    });
    // The Passive event's family is an entry fact; only its domains wait on her row.
    const unplaced = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, project),
      event,
    );
    expect(unplaced?.familyKeys).toHaveLength(5);
    expect(unplaced?.assessment).toBeUndefined();
    project = collectTestRequiredItems(project);

    // The real route acquires Hestia from Cage03, then Apollo from Cage02.
    // This Fields room's first cage is a money drop rather than a Pom, so the
    // observable inventory delta across the cages is the Hera trait the first
    // cage's own choice consumes.
    for (const [toIndex, hasHera, hasHestiaMana] of [
      [0, true, true],
      [2, false, true],
      [4, false, true],
    ] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'MoveRoomAction',
        action,
        toIndex,
      });
      const assembly = simulateProjectAssembly(catalog, project);
      const support = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
        assembly,
        event,
      );
      if (support === undefined) throw new Error('missing interaction-time Nemesis candidates');
      const branch = support.assessment;
      if (branch === undefined) throw new Error('missing interaction-time Nemesis assessment');
      expect(branch.traitTradeTraitKeys.includes('HeraCastBoon')).toBe(hasHera);
      expect(branch.traitTradeTraitKeys.includes('HestiaManaBoon')).toBe(hasHestiaMana);
      expect(assembly.evaluation.findings).toContainEqual(
        expect.objectContaining({ code: 'nemesisOutcomeMissing', origin: action }),
      );
      // The Passive event has no markers wherever her row sits among the cages.
      const room = evaluatedRoom(project, goldenHBiome.biomeKey, occurrenceId);
      const timeline = eventTimeline(room, 'Passive');
      expect(timeline.interaction).toBeGreaterThan(0);
      expect([timeline.begun, timeline.start, timeline.end]).toEqual([-1, -1, -1]);
      expect(room.roomActionRoster.issues).toEqual([]);
    }

    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceNemesisRandomEventInteraction',
      event,
      value: {
        kind: 'traitTrade',
        traitKey: 'ApolloRetaliateBoon',
        response: 'decline',
        reward: null,
      },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'MoveRoomAction',
      action,
      toIndex: 0,
    });
    const moved = simulateProjectAssembly(catalog, project);
    expect(moved.evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'nemesisOutcomeUnavailable', origin: action }),
    );
    const repair = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(moved, event);
    expect(repair?.assessment?.traitTradeTraitKeys.length).toBeGreaterThan(0);
    expect(repair?.assessment?.traitTradeTraitKeys).not.toContain('ApolloRetaliateBoon');
  });

  it('invalidates spawned cage loot when a trade sells a trait before the cages open', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat05');
    const owner = createOccurrenceAddress(goldenHBiome, occurrenceId);
    const passive = createEncounterPhaseAddress(
      goldenHBiome,
      { kind: 'occurrence', occurrenceId },
      'Passive',
    );
    const event = createNemesisRandomEventAddress(passive);
    const hestiaCage = createTraitOfferAddress(
      createLocalRewardAddress(goldenHBiome, occurrenceId, 'cages', 'cage3'),
      'source',
    );
    const withTrade = (response: 'accept' | 'decline') => {
      let project = applyProjectCommand(createGoldenFGHIProject(), catalog, {
        kind: 'SelectEncounter',
        phase: passive,
        encounterKey: 'NemesisRandomEvent',
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceFieldsSpatialPoint',
        spatial: createFieldsSpatialAddress(owner, { kind: 'nemesis' }),
        pointId: 623602,
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'SelectNemesisRandomEventFamily',
        event,
        family: 'traitTrade',
      });
      project = replaceNemesisRandomEventInteraction(
        project,
        event,
        { kind: 'traitTrade', traitKey: 'HeraCastBoon', response },
        response === 'accept' ? { rewardType: 'RoomMoneyTripleDrop' } : null,
      );
      project = collectTestRequiredItems(project);
      project = applyProjectCommand(project, catalog, {
        kind: 'MoveRoomAction',
        action: createRoomActionAddress(
          goldenHBiome,
          occurrenceId,
          roomActionKey({ kind: 'interactEncounter', phaseKey: 'Passive' }),
        ),
        toIndex: 0,
      });
      const h = simulateProjectAssembly(catalog, project).evaluation.route.biomes.find(
        (biome) => biome.origin.biomeKey === 'H',
      );
      if (h === undefined || !('rewards' in h)) throw new Error('missing evaluated H rewards');
      const offer = h.rewards.selectedTraitOffers.find(
        (candidate) => semanticAddressKey(candidate.address) === semanticAddressKey(hestiaCage),
      );
      if (offer?.offer.kind !== 'traits') throw new Error('Hestia cage was not reached');
      const row = offer.offer.options.findIndex((option) => option.traitKey === 'HestiaCastBoon');
      return [offer.assessment.assessments[row]?.replacementTransition];
    };
    // Declined, the cage keeps its room-entry options: Hestia replaces the held Hera cast.
    expect(withTrade('decline')).toEqual([
      expect.objectContaining({ replacedTraitKey: 'HeraCastBoon' }),
    ]);
    // Sold, the cleared options regenerate at the open with the Cast slot empty.
    expect(withTrade('accept')).toEqual([undefined]);
  });

  it('discards the result and its Sea Star duplicate when the event or contest result changes', () => {
    const address = createNemesisRandomEventAddress(phase);
    const source = createAcquisitionRoleAddress(
      createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(
          createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(5, 1)),
          'nemesisGenerated:Encounter',
        ),
        'result',
      ),
      'self',
    );
    const result = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'nemesisGenerated:Encounter',
      entryKey: 'result',
    };
    const duplicated = (outcome: AuthoredNemesisRandomEventOutcome, rewardType: string) => {
      let project = collectTestRequiredItems(
        replaceNemesisRandomEventInteraction(selectEvent(), address, outcome, { rewardType }),
      );
      if (
        !occurrence(project).roomActions.order.some(
          (reference) => roomActionKey(reference) === roomActionKey(result),
        )
      )
        project = insertOptionalResult(project);
      return applyProjectCommand(project, catalog, {
        kind: 'ReplaceSeaStarResult',
        acquisition: source,
        procced: true,
      });
    };
    const duplicateSites = (project: ProjectDocument) =>
      Object.keys(occurrence(project).acquisitionSites ?? {}).filter((siteKey) =>
        siteKey.startsWith('seaStarDuplicate:'),
      );
    const roundTrips = (project: ProjectDocument) =>
      expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
        project,
      );

    // Another event with the same reward is another source.
    const traded = duplicated({ kind: 'damageTrade', response: 'accept' }, 'MaxHealthDrop');
    expect(duplicateSites(traded)).toHaveLength(1);
    expect(occurrence(traded).roomActions.order).toContainEqual(
      withItemContent(traded, eventRoom, result),
    );
    const contested = replaceNemesisRandomEventInteraction(
      traded,
      address,
      { kind: 'damageContest', result: 'success' },
      { rewardType: 'MaxHealthDrop' },
    );
    expect(duplicateSites(contested)).toEqual([]);
    expect(occurrence(contested).roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey(result),
    );
    roundTrips(contested);
    const free = duplicated({ kind: 'freeItem' }, 'ArmorBoost');
    expect(duplicateSites(free)).toHaveLength(1);
    const family = applyProjectCommand(free, catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event: address,
      family: 'goldTrade',
    });
    expect(duplicateSites(family)).toEqual([]);
    expect(occurrence(family).roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey(result),
    );
    roundTrips(family);

    // A contest won and then lost spawns another item.
    const won = duplicated({ kind: 'damageContest', result: 'success' }, 'MaxHealthDrop');
    expect(duplicateSites(won)).toHaveLength(1);
    const lost = replaceNemesisRandomEventInteraction(
      won,
      address,
      { kind: 'damageContest', result: 'failure' },
      { rewardType: 'RoomRewardConsolationPrize' },
    );
    expect(duplicateSites(lost)).toEqual([]);
    roundTrips(lost);
    // The same contest result keeps its item and duplicate.
    expect(
      duplicateSites(
        replaceNemesisRandomEventInteraction(
          won,
          address,
          { kind: 'damageContest', result: 'success' },
          { rewardType: 'MaxHealthDrop' },
        ),
      ),
    ).toHaveLength(1);
  });

  it('requires a contest Pom pickup while consumable contest results stay optional', () => {
    const result = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'nemesisGenerated:Encounter',
      entryKey: 'result',
    };
    const contest = (rewardType: string) => {
      // The result spawns once the owner's interaction is placed.
      const project = collectTestRequiredItems(
        replaceNemesisRandomEventInteraction(
          selectEvent(),
          createNemesisRandomEventAddress(phase),
          { kind: 'damageContest', result: 'success' },
          { rewardType },
        ),
      );
      const selected = occurrence(project);
      const contribution = assembleRoomActionDomain({
        producer: true,
        routePosition: ordinaryPositionFor(catalog, goldenFBiome),
        catalog,
        biome: goldenFBiome,
        topology: project.route.biomes[0]!.topology!,
        occurrence: selected,
      }).contributions.find((entry) => roomActionKey(entry.reference) === roomActionKey(result));
      return { project, selected, contribution };
    };
    const pom = contest('StackUpgrade');
    expect(pom.contribution).toMatchObject({ participation: 'required' });
    expect(pom.selected.roomActions.order).toContainEqual(
      withItemContent(pom.project, eventRoom, result),
    );
    const action = createRoomActionAddress(
      goldenFBiome,
      pom.selected.occurrenceId,
      roomActionKey(result),
    );
    // Removing the required pickup leaves the Pom live on the ground with its finding.
    const removed = applyProjectCommand(pom.project, catalog, { kind: 'RemoveRoomAction', action });
    expect(occurrence(removed).roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey(result),
    );
    expect(simulateProjectAssembly(catalog, removed).evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'roomActionPlacementRequired', origin: action }),
    );

    const talent = contest('TalentDrop');
    expect(talent.contribution).toMatchObject({ participation: 'optional' });
    expect(talent.selected.roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey(result),
    );
  });

  it('places the H event beside four optionals when the room has spare physical capacity', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat05');
    const owner = createOccurrenceAddress(goldenHBiome, occurrenceId);
    const passive = createEncounterPhaseAddress(
      goldenHBiome,
      { kind: 'occurrence', occurrenceId },
      'Passive',
    );
    let project = createGoldenFGHProject();
    const before = project.route.biomes
      .find((biome) => biome.biomeKey === 'H')
      ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
    if (before?.state.kind !== 'fieldsCombat') throw new Error('missing H Fields occurrence');
    const retainedOptionals = before.state.optionalRewards;
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsOptionalRewardCount',
      occurrence: owner,
      optionalRewardCount: 4,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase: passive,
      encounterKey: 'NemesisRandomEvent',
    });
    project = replaceNemesisRandomEventInteraction(
      project,
      createNemesisRandomEventAddress(passive),
      { kind: 'freeItem' },
      { rewardType: 'ArmorBoost' },
    );
    // The owner places the event's interaction; the walk stops before it until
    // the Nemesis point is set, so it takes the engine's schedule.
    project = scheduleTestRequiredRoomActions(project, catalog, goldenHBiome);
    const selected = project.route.biomes
      .find((biome) => biome.biomeKey === 'H')
      ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
    if (selected?.state.kind !== 'fieldsCombat') throw new Error('missing selected H occurrence');
    expect(selected.state.optionalRewards).toEqual(retainedOptionals);
    expect(selected.state.optionalRewardCount).toBe(4);
    const eventAction = assembleRoomActionDomain({
      producer: true,
      routePosition: ordinaryPositionFor(catalog, goldenHBiome),
      catalog,
      biome: goldenHBiome,
      topology: project.route.biomes.find((biome) => biome.biomeKey === 'H')!.topology!,
      occurrence: selected,
    }).contributions.find(
      (contribution) =>
        contribution.reference.kind === 'interactEncounter' &&
        contribution.reference.phaseKey === 'Passive',
    );
    expect(eventAction).toMatchObject({
      participation: 'required',
      bounds: expect.objectContaining({ spawn: { kind: 'encounterEnd', phaseKey: 'Passive' } }),
      dependencies: [],
    });
    expect(selected.roomActions.order).toContainEqual({
      kind: 'interactEncounter',
      phaseKey: 'Passive',
    });
    const eventReference = { kind: 'interactEncounter' as const, phaseKey: 'Passive' };
    const eventActionAddress = createRoomActionAddress(
      goldenHBiome,
      occurrenceId,
      roomActionKey(eventReference),
    );
    for (const toIndex of [0, selected.roomActions.order.length - 1]) {
      const moved = applyProjectCommand(project, catalog, {
        kind: 'MoveRoomAction',
        action: eventActionAddress,
        toIndex,
      });
      const movedOccurrence = moved.route.biomes
        .find((biome) => biome.biomeKey === 'H')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
      expect(movedOccurrence?.roomActions.order[toIndex]).toEqual(eventReference);
    }
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsSpatialPoint',
      spatial: createFieldsSpatialAddress(owner, { kind: 'nemesis' }),
      pointId: 623602,
    });
    const findings = simulateProjectAssembly(catalog, project).evaluation.findings;
    expect(findings).not.toContainEqual(
      expect.objectContaining({
        code: 'fieldsSpatialPointMissing',
        origin: createFieldsSpatialAddress(owner, { kind: 'nemesis' }),
      }),
    );
    expect(findings).not.toContainEqual(
      expect.objectContaining({ code: 'fieldsOptionalCapacityUnavailable' }),
    );
  });
});
