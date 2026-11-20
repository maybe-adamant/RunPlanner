import { ordinaryPositionFor } from '../../support/route-position';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  applyProjectCommand,
  applyProjectHistoryCommand,
  activeRoomActionReferences,
  activeSelectedPickupProducers,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createEncounterPhaseAddress,
  createNemesisRandomEventAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createHubDecisionAddress,
  createHubSlotAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createLocalVisitSlotAddress,
  createLocalVisitOrderAddress,
  createOccurrenceId,
  createTraitOfferAddress,
  createProjectHistory,
  createRoomActionAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  redoProjectHistory,
  roomActionKey,
  undoProjectHistory,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  encounterPhaseCandidateSupportForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import {
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  hubVisitActions,
  withItemContent,
} from '@run-planner/test-fixtures/shared';
import {
  createCompleteFGProject,
  goldenFBiome,
  goldenFOccurrenceId,
  replaceNemesisRandomEventInteraction,
} from '@run-planner/test-fixtures/underworld';
import {
  loadSurfaceNOProject,
  loadSurfaceNStoryBoardProject,
  loadSurfaceNOPProject,
  nOccurrenceId,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceId,
  pOccurrenceIds,
} from '@run-planner/test-fixtures/surface';

import { createCompleteNProject } from '../support/complete-n-project';
import { nBiome } from '../support/configured-projects';

const nCombatId = createOccurrenceId('round-trip-n-combat02');
const nLocalId = createOccurrenceId('round-trip-n-combat02-sideDoor1');
const nLocalId2 = createOccurrenceId('round-trip-n-combat02-sideDoor2');
const nLocalPhase = createEncounterPhaseAddress(
  nBiome,
  { kind: 'occurrence', occurrenceId: nLocalId },
  'Encounter',
);
const pCombatId = pOccurrenceId('P_Combat03', 1, 1);
const pIntroPhase = createEncounterPhaseAddress(
  pBiome,
  { kind: 'occurrence', occurrenceId: pCombatId },
  'Intro',
);
const pCombatPhase = createEncounterPhaseAddress(
  pBiome,
  { kind: 'occurrence', occurrenceId: pCombatId },
  'Combat',
);

describe('Aetos authored choice', () => {
  it('accepts old omission, round trips sparse choices, and preserves them across independent encounter edits and Undo', () => {
    const initial = loadSurfaceNOPProject();
    expect(
      occurrence(
        decodeProjectDocument(JSON.parse(encodeProjectDocument(initial)), catalog),
        'P',
        pCombatId,
      ).encounters.aetosWaveByPhase,
    ).toBeUndefined();
    const history = applyProjectHistoryCommand(createProjectHistory(initial), catalog, {
      kind: 'ReplaceAetosWave',
      phase: pCombatPhase,
      value: 3,
    });
    const decoded = decodeProjectDocument(
      JSON.parse(encodeProjectDocument(history.present)),
      catalog,
    );
    expect(occurrence(decoded, 'P', pCombatId).encounters.aetosWaveByPhase).toEqual({ Combat: 3 });
    const changed = applyProjectCommand(decoded, catalog, {
      kind: 'SelectEncounter',
      phase: pCombatPhase,
      encounterKey: 'AthenaCombatP',
    });
    const reset = applyProjectCommand(changed, catalog, {
      kind: 'ReplaceEncounterCustomization',
      phase: pCombatPhase,
      decisionKey: 'generatedComposition',
      value: null,
    });
    expect(occurrence(reset, 'P', pCombatId).encounters.aetosWaveByPhase).toEqual({ Combat: 3 });
    expect(undoProjectHistory(history).present).toBe(initial);
    expect(redoProjectHistory(undoProjectHistory(history)).present).toBe(history.present);
    const compatible = applyProjectCommand(decoded, catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(pBiome, pCombatId),
      gameName: 'P_Combat05',
    });
    expect(occurrence(compatible, 'P', pCombatId).encounters.aetosWaveByPhase).toEqual({
      Combat: 3,
    });
    const replaced = applyProjectCommand(compatible, catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(pBiome, pCombatId),
      gameName: 'P_MiniBoss01',
    });
    expect(occurrence(replaced, 'P', pCombatId).encounters.aetosWaveByPhase).toBeUndefined();
    const removed = applyProjectCommand(reset, catalog, {
      kind: 'ReplaceAetosWave',
      phase: pCombatPhase,
      value: null,
    });
    expect(occurrence(removed, 'P', pCombatId).encounters.aetosWaveByPhase).toBeUndefined();
    expect(() =>
      applyProjectCommand(initial, catalog, {
        kind: 'ReplaceAetosWave',
        phase: pCombatPhase,
        value: 1.5,
      }),
    ).toThrow();
  });
});

function withAssembly(project: ProjectDocument) {
  return simulateProjectAssembly(catalog, project);
}

describe('Nemesis bet outcome', () => {
  const phase = createEncounterPhaseAddress(
    goldenFBiome,
    { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
    'Encounter',
  );
  const bets = (project: ProjectDocument) =>
    occurrence(project, 'F', goldenFOccurrenceId(5, 1)).encounters.nemesisBetOutcomeByPhase;
  const roundTrip = (project: ProjectDocument) =>
    decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog);

  it('authors a clean combat’s kill race, keeps it dormant across selection, and restores win', () => {
    const combat = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisCombatF',
    });
    expect(bets(roundTrip(combat))).toEqual({ Encounter: 'win' });
    const history = applyProjectHistoryCommand(createProjectHistory(combat), catalog, {
      kind: 'ReplaceNemesisBetOutcome',
      phase,
      value: 'loss',
    });
    const lost = roundTrip(history.present);
    expect(bets(lost)).toEqual({ Encounter: 'loss' });
    expect(undoProjectHistory(history).present).toBe(combat);
    expect(
      applyProjectCommand(lost, catalog, {
        kind: 'ReplaceNemesisBetOutcome',
        phase,
        value: 'loss',
      }),
    ).toBe(lost);
    expect(
      applyProjectCommand(combat, catalog, {
        kind: 'ReplaceNemesisBetOutcome',
        phase,
        value: 'win',
      }),
    ).toBe(combat);
    const winHistory = applyProjectHistoryCommand(createProjectHistory(combat), catalog, {
      kind: 'ReplaceNemesisBetOutcome',
      phase,
      value: 'win',
    });
    expect(winHistory.present).toBe(combat);
    expect(undoProjectHistory(winHistory).present).toBe(combat);
    const won = applyProjectCommand(lost, catalog, {
      kind: 'ReplaceNemesisBetOutcome',
      phase,
      value: 'win',
    });
    expect(bets(roundTrip(won))).toEqual({ Encounter: 'win' });

    const event = applyProjectCommand(lost, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    expect(bets(roundTrip(event))).toEqual({ Encounter: 'loss' });
    expect(() =>
      applyProjectCommand(event, catalog, {
        kind: 'ReplaceNemesisBetOutcome',
        phase,
        value: 'tie',
      }),
    ).toThrow(/Nemesis bet combat/);
    const restored = applyProjectCommand(event, catalog, {
      kind: 'ReplaceNemesisBetOutcome',
      phase,
      value: 'win',
    });
    expect(bets(roundTrip(restored))).toEqual({ Encounter: 'win' });
  });

  it('requires exactly the phases that can host a bet combat, each with a declared outcome', () => {
    const combat = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisCombatF',
    });
    const withRaw = (project: ProjectDocument, occurrenceId: string, value: unknown) => {
      const raw = JSON.parse(encodeProjectDocument(project));
      for (const biome of raw.route.biomes)
        for (const candidate of biome.topology?.occurrences ?? [])
          if (candidate.occurrenceId === occurrenceId) {
            if (value === undefined) delete candidate.encounters.nemesisBetOutcomeByPhase;
            else candidate.encounters.nemesisBetOutcomeByPhase = value;
          }
      return raw;
    };
    expect(() =>
      decodeProjectDocument(
        withRaw(combat, goldenFOccurrenceId(5, 1), { Encounter: 'draw' }),
        catalog,
      ),
    ).toThrow(/win, tie or loss/);
    expect(() =>
      decodeProjectDocument(withRaw(combat, goldenFOccurrenceId(5, 1), {}), catalog),
    ).toThrow(/nemesisBetOutcomeByPhase\.Encounter: must be a string/);
    expect(() =>
      decodeProjectDocument(withRaw(combat, goldenFOccurrenceId(5, 1), undefined), catalog),
    ).toThrow(/nemesisBetOutcomeByPhase: must be an object/);
    expect(
      bets(
        decodeProjectDocument(
          withRaw(combat, goldenFOccurrenceId(5, 1), { Encounter: 'tie' }),
          catalog,
        ),
      ),
    ).toEqual({ Encounter: 'tie' });
    // An unanswered kill race is stored as null.
    expect(
      bets(
        decodeProjectDocument(
          withRaw(combat, goldenFOccurrenceId(5, 1), { Encounter: null }),
          catalog,
        ),
      ),
    ).toEqual({ Encounter: null });
    expect(() =>
      decodeProjectDocument(
        withRaw(combat, goldenFOccurrenceId(5, 1), { Encounter: 'win', Missing: 'win' }),
        catalog,
      ),
    ).toThrow(/Missing: is not a project document field/);
    const opening = combat.route.biomes
      .find((biome) => biome.biomeKey === 'F')!
      .topology!.occurrences.find(
        (candidate) =>
          Object.keys(candidate.encounters.figLeafSkipByPhase).length > 0 &&
          candidate.occurrenceId !== goldenFOccurrenceId(5, 1),
      )!;
    expect(opening.encounters.nemesisBetOutcomeByPhase).toEqual({});
    const [openingPhase] = Object.keys(opening.encounters.figLeafSkipByPhase);
    expect(() =>
      decodeProjectDocument(
        withRaw(combat, opening.occurrenceId, { [openingPhase!]: 'loss' }),
        catalog,
      ),
    ).toThrow(/is not a project document field/);
    expect(() =>
      applyProjectCommand(combat, catalog, {
        kind: 'ReplaceNemesisBetOutcome',
        phase: createEncounterPhaseAddress(
          goldenFBiome,
          { kind: 'occurrence', occurrenceId: opening.occurrenceId },
          openingPhase!,
        ),
        value: 'win',
      }),
    ).toThrow(/cannot host a Nemesis bet combat/);
  });
});

function occurrence(project: ProjectDocument, biomeKey: string, occurrenceId: string) {
  const value = project.route.biomes
    .find((biome) => biome.biomeKey === biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
  if (value === undefined) throw new Error(`missing ${biomeKey} occurrence ${occurrenceId}`);
  return value;
}

function localSideRoom(project: ProjectDocument) {
  return occurrence(project, 'N', nLocalId);
}

function enteredNLocalProject(): ProjectDocument {
  let project = createCompleteNProject();
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(
      createIncomingRewardAddress(nBiome, createOccurrenceId('round-trip-n-prehub')),
      'source',
    ),
    value: {
      kind: 'traits',
      giverKey: 'Apollo',
      options: [
        { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
        { traitKey: 'ApolloCastBoon', rarity: 'Common' },
        { traitKey: 'ApolloSprintBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
    },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, nCombatId),
    value: {
      rewardType: 'Boon',
      payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
    },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'SetLocalVisitGeneration',
    slot: createLocalVisitSlotAddress(nBiome, nCombatId, 'sideRooms', 'sideDoor2'),
    generation: 'generated',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'SetLocalVisitGeneration',
    slot: createLocalVisitSlotAddress(nBiome, nCombatId, 'sideRooms', 'sideDoor1'),
    generation: 'generated',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, nLocalId),
    value: { rewardType: 'MaxHealthDropSmall' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, nLocalId2),
    value: { rewardType: 'MaxManaDropSmall' },
  });
  return authorTestTraitsAndRequiredItems(
    applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalVisitOrder',
      order: createLocalVisitOrderAddress(nBiome, nCombatId, 'sideRooms'),
      occurrenceIds: [nLocalId],
    }),
  );
}

const nemesisContact = { kind: 'interactEncounter' as const, phaseKey: 'Encounter' };

/** Places the golden F Nemesis room's contact, which its result spawns from. */
function withNemesisContact(project: ProjectDocument, authoringCatalog: Catalog = catalog) {
  return applyProjectCommand(project, authoringCatalog, {
    kind: 'InsertRoomAction',
    action: createRoomActionAddress(
      goldenFBiome,
      goldenFOccurrenceId(5, 1),
      roomActionKey(nemesisContact),
    ),
    reference: nemesisContact,
    index: occurrence(project, 'F', goldenFOccurrenceId(5, 1)).roomActions.order.length,
  });
}

describe('authored encounter occurrence commands', () => {
  it('separates phase family selection from interaction detail, retains declined detail, and restores it through selection and undo', () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const event = createNemesisRandomEventAddress(phase);
    const initial = createCompleteFGProject();
    const selected = applyProjectCommand(initial, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    const unresolved = occurrence(selected, 'F', goldenFOccurrenceId(5, 1));
    expect(unresolved.encounters.nemesisRandomEventByPhase?.Encounter).toBeNull();
    expect(unresolved.acquisitionSites?.['nemesisGenerated:Encounter']).toBeUndefined();
    expect(
      activeRoomActionReferences(
        catalog,
        goldenFBiome,
        selected.route.biomes[0]!.topology!,
        unresolved,
        ordinaryPositionFor(catalog, goldenFBiome),
      ),
    ).toContainEqual({
      kind: 'interactEncounter',
      phaseKey: 'Encounter',
    });

    const familySelected = applyProjectCommand(initial, catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event,
      family: 'goldTrade',
    });
    expect(
      occurrence(familySelected, 'F', goldenFOccurrenceId(5, 1)).encounters.encounterKeyByPhase
        .Encounter,
    ).toBe('NemesisRandomEvent');
    // The family activates the contact without placing it.
    expect(
      occurrence(familySelected, 'F', goldenFOccurrenceId(5, 1)).roomActions.order,
    ).not.toContainEqual(nemesisContact);
    expect(
      activeRoomActionReferences(
        catalog,
        goldenFBiome,
        familySelected.route.biomes[0]!.topology!,
        occurrence(familySelected, 'F', goldenFOccurrenceId(5, 1)),
        ordinaryPositionFor(catalog, goldenFBiome),
      ),
    ).toContainEqual(nemesisContact);
    expect(
      occurrence(familySelected, 'F', goldenFOccurrenceId(5, 1)).encounters
        .nemesisRandomEventByPhase?.Encounter,
    ).toEqual({
      // Her answer is asked: selecting the family leaves it unanswered.
      kind: 'goldTrade',
      response: null,
    });
    expect(
      occurrence(familySelected, 'F', goldenFOccurrenceId(5, 1)).acquisitionSites?.[
        'nemesisGenerated:Encounter'
      ],
    ).toEqual({ pickupEntries: { result: null } });

    const result = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'nemesisGenerated:Encounter',
      entryKey: 'result',
    };
    // What she trades may be chosen before her answer, which stays unanswered: no result yet.
    const offered = replaceNemesisRandomEventInteraction(
      withNemesisContact(familySelected),
      event,
      { kind: 'goldTrade', response: null },
      { rewardType: 'MaxHealthDrop' },
    );
    const offeredOccurrence = occurrence(offered, 'F', goldenFOccurrenceId(5, 1));
    expect(offeredOccurrence.encounters.nemesisRandomEventByPhase?.Encounter).toEqual({
      kind: 'goldTrade',
      response: null,
    });
    expect(
      offeredOccurrence.acquisitionSites?.['nemesisGenerated:Encounter']?.pickupEntries?.result
        ?.offer,
    ).toEqual({ rewardType: 'MaxHealthDrop' });
    expect(
      activeRoomActionReferences(
        catalog,
        goldenFBiome,
        offered.route.biomes[0]!.topology!,
        offeredOccurrence,
        ordinaryPositionFor(catalog, goldenFBiome),
      ),
    ).not.toContainEqual(result);
    const accepted = replaceNemesisRandomEventInteraction(
      withNemesisContact(familySelected),
      event,
      { kind: 'goldTrade', response: 'accept' },
      { rewardType: 'MaxHealthDrop' },
    );
    // Accepting activates the result without placing it; its owner picks it up.
    const eventRoom = createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(5, 1));
    expect(
      occurrence(accepted, 'F', goldenFOccurrenceId(5, 1)).roomActions.order.map(roomActionKey),
    ).not.toContain(roomActionKey(result));
    const collected = applyProjectCommand(accepted, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(
        goldenFBiome,
        goldenFOccurrenceId(5, 1),
        roomActionKey(result),
      ),
      reference: result,
      index: occurrence(accepted, 'F', goldenFOccurrenceId(5, 1)).roomActions.order.length,
    });
    expect(occurrence(collected, 'F', goldenFOccurrenceId(5, 1)).roomActions.order).toContainEqual(
      withItemContent(collected, eventRoom, result),
    );
    const declined = applyProjectCommand(collected, catalog, {
      kind: 'ReplaceNemesisRandomEventInteraction',
      event,
      value: { kind: 'goldTrade', response: 'decline', reward: { rewardType: 'MaxHealthDrop' } },
    });
    const declinedOccurrence = occurrence(declined, 'F', goldenFOccurrenceId(5, 1));
    expect(declinedOccurrence.roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey(result),
    );
    expect(
      declinedOccurrence.acquisitionSites?.['nemesisGenerated:Encounter']?.pickupEntries?.result
        ?.offer,
    ).toEqual({ rewardType: 'MaxHealthDrop' });
    expect(
      activeRoomActionReferences(
        catalog,
        goldenFBiome,
        declined.route.biomes[0]!.topology!,
        declinedOccurrence,
        ordinaryPositionFor(catalog, goldenFBiome),
      ),
    ).not.toContainEqual({
      kind: 'interactAcquisitionEntry',
      siteKey: 'nemesisGenerated:Encounter',
      entryKey: 'result',
    });

    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(
        createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(5, 1)),
        'nemesisGenerated:Encounter',
      ),
      'result',
    );
    const detailed = applyProjectCommand(declined, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(entry, 'self'),
      value: { kind: 'timePiece' },
    });
    const restoredDetail = applyProjectCommand(detailed, catalog, {
      kind: 'ReplaceNemesisRandomEventInteraction',
      event,
      value: { kind: 'goldTrade', response: 'accept', reward: { rewardType: 'MaxHealthDrop' } },
    });
    expect(
      restoredDetail.route?.biomes[0]?.topology?.occurrences.find(
        (candidate) => candidate.occurrenceId === goldenFOccurrenceId(5, 1),
      )?.acquisitionSites?.['nemesisGenerated:Encounter']?.pickupEntries?.result
        ?.dispositionByAcquisitionRole.self,
    ).toEqual({ kind: 'timePiece' });

    const away = applyProjectCommand(declined, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'GeneratedF',
    });
    expect(
      activeRoomActionReferences(
        catalog,
        goldenFBiome,
        away.route.biomes[0]!.topology!,
        occurrence(away, 'F', goldenFOccurrenceId(5, 1)),
        ordinaryPositionFor(catalog, goldenFBiome),
      ),
    ).not.toContainEqual({ kind: 'interactEncounter', phaseKey: 'Encounter' });
    const restored = applyProjectCommand(away, catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event,
      family: 'goldTrade',
    });
    expect(
      occurrence(restored, 'F', goldenFOccurrenceId(5, 1)).acquisitionSites?.[
        'nemesisGenerated:Encounter'
      ],
    ).toEqual(declinedOccurrence.acquisitionSites?.['nemesisGenerated:Encounter']);
    const reset = applyProjectCommand(restored, catalog, { kind: 'ResetEncounter', phase });
    expect(
      occurrence(reset, 'F', goldenFOccurrenceId(5, 1)).encounters.encounterKeyByPhase.Encounter,
    ).toBe('GeneratedF');

    const history = applyProjectHistoryCommand(createProjectHistory(selected), catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event,
      family: 'traitTrade',
    });
    const detailedHistory = applyProjectHistoryCommand(history, catalog, {
      kind: 'ReplaceNemesisRandomEventInteraction',
      event,
      value: {
        kind: 'traitTrade',
        traitKey: 'ApolloSpecialBoon',
        response: 'accept',
        reward: { rewardType: 'RoomMoneyTripleDrop' },
      },
    });
    expect(undoProjectHistory(undoProjectHistory(detailedHistory)).present).toBe(selected);
  });

  it.each([
    [{ kind: 'freeItem' }, { rewardType: 'ArmorBoost' }],
    [{ kind: 'goldTrade', response: 'accept' }, { rewardType: 'MaxHealthDropBig' }],
    [{ kind: 'damageTrade', response: 'accept' }, { rewardType: 'TalentDrop' }],
    [
      { kind: 'traitTrade', traitKey: 'ApolloSpecialBoon', response: 'accept' },
      { rewardType: 'RoomMoneyTripleDrop' },
    ],
    [{ kind: 'damageContest', result: 'success' }, { rewardType: 'MaxManaDrop' }],
    [{ kind: 'damageContest', result: 'failure' }, { rewardType: 'MaxManaDrop' }],
  ] as const)('accepts the declaration-owned Nemesis branch %#', (value, reward) => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const selected = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    const changed = withNemesisContact(
      replaceNemesisRandomEventInteraction(
        selected,
        createNemesisRandomEventAddress(phase),
        value,
        reward,
      ),
    );
    expect(
      occurrence(changed, 'F', goldenFOccurrenceId(5, 1)).acquisitionSites?.[
        'nemesisGenerated:Encounter'
      ]?.pickupEntries?.result?.offer,
    ).toEqual(reward);
    expect(
      activeRoomActionReferences(
        catalog,
        goldenFBiome,
        changed.route.biomes[0]!.topology!,
        occurrence(changed, 'F', goldenFOccurrenceId(5, 1)),
        ordinaryPositionFor(catalog, goldenFBiome),
      ),
    ).toContainEqual({
      kind: 'interactAcquisitionEntry',
      siteKey: 'nemesisGenerated:Encounter',
      entryKey: 'result',
    });
  });

  it('keeps a contest planned success item across its result and normalizes fixed offers', () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const event = createNemesisRandomEventAddress(phase);
    const offerOf = (document: ProjectDocument) =>
      occurrence(document, 'F', goldenFOccurrenceId(5, 1)).acquisitionSites?.[
        'nemesisGenerated:Encounter'
      ]?.pickupEntries?.result;
    const contest = (
      document: ProjectDocument,
      result: 'success' | 'failure' | null,
      rewardType: string | null,
    ) =>
      applyProjectCommand(document, catalog, {
        kind: 'ReplaceNemesisRandomEventInteraction',
        event,
        value: {
          kind: 'damageContest',
          result,
          reward: rewardType === null ? null : { rewardType },
        },
      });
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event,
      family: 'damageContest',
    });
    // A new contest has no planned success item and no result yet.
    expect(offerOf(project) ?? null).toBeNull();
    expect(
      occurrence(project, 'F', goldenFOccurrenceId(5, 1)).encounters.nemesisRandomEventByPhase
        ?.Encounter,
    ).toEqual({ kind: 'damageContest', result: null });
    // Its item may be chosen first; it stays the offer while the result is unanswered.
    project = contest(project, null, 'StackUpgrade');
    expect(offerOf(project)?.offer).toEqual({ rewardType: 'StackUpgrade' });

    project = contest(project, 'success', 'StackUpgrade');
    const planned = offerOf(project);
    expect(planned?.offer).toEqual({ rewardType: 'StackUpgrade' });
    project = contest(project, 'failure', 'StackUpgrade');
    expect(offerOf(project)).toEqual(planned);
    project = contest(project, 'success', 'StackUpgrade');
    expect(offerOf(project)).toEqual(planned);

    // Consolation is never a contest's offer: it leaves the offer unset.
    expect(offerOf(contest(project, 'failure', 'RoomRewardConsolationPrize'))).toBeNull();
    expect(offerOf(contest(project, 'success', 'RoomRewardConsolationPrize'))).toBeNull();
    expect(() => contest(project, 'failure', 'ArmorBoost')).toThrowError(
      expect.objectContaining({ commandKind: 'ReplaceNemesisRandomEventInteraction' }),
    );
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceNemesisRandomEventInteraction',
        event,
        value: { kind: 'goldTrade', response: 'accept', reward: { rewardType: 'MaxHealthDrop' } },
      }),
    ).toThrowError(
      expect.objectContaining({ commandKind: 'ReplaceNemesisRandomEventInteraction' }),
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectNemesisRandomEventFamily',
      event,
      family: 'traitTrade',
    });
    expect(
      occurrence(project, 'F', goldenFOccurrenceId(5, 1)).encounters.nemesisRandomEventByPhase
        ?.Encounter,
    ).toEqual({ kind: 'traitTrade', traitKey: null, response: null });
    expect(offerOf(project)?.offer).toEqual({ rewardType: 'RoomMoneyTripleDrop' });
  });

  it('rejects impossible Nemesis result ownership atomically', () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const selected = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisRandomEvent',
    });
    const event = createNemesisRandomEventAddress(phase);
    for (const command of [
      { value: { kind: 'freeItem' } as const, reward: { rewardType: 'RoomMoneyDrop' } },
      {
        value: { kind: 'goldTrade', response: 'accept' } as const,
        reward: { rewardType: 'ArmorBoost' },
      },
      {
        value: { kind: 'damageContest', result: 'success' } as const,
        reward: { rewardType: 'RoomMoneyDropBig' },
      },
    ]) {
      expect(() =>
        replaceNemesisRandomEventInteraction(selected, event, command.value, command.reward),
      ).toThrowError(
        expect.objectContaining({ commandKind: 'ReplaceNemesisRandomEventInteraction' }),
      );
    }
    expect(selected).toBe(selected);
  });
  it('rejects an invalid selected option key for an encounter-owned trait offer', () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const project = authorLegalTraitOffers(
      applyProjectCommand(createCompleteFGProject(), catalog, {
        kind: 'SelectEncounter',
        phase,
        encounterKey: 'ArtemisCombatF',
      }),
    );
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitSelection',
        trait: createTraitOfferAddress(phase, 'selection'),
        selectedOptionKey: 'option4' as never,
      }),
    ).toThrowError(expect.objectContaining({ commandKind: 'ReplaceTraitSelection' }));
  });

  it('resets an encounter offer to unresolved, including when its encounter is already the default', () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const authored = authorLegalTraitOffers(
      applyProjectCommand(createCompleteFGProject(), catalog, {
        kind: 'SelectEncounter',
        phase,
        encounterKey: 'ArtemisCombatF',
      }),
    );
    const trait = createTraitOfferAddress(phase, 'selection');
    const resetOffer = applyProjectCommand(authored, catalog, {
      kind: 'ResetEncounterTraitOffer',
      trait,
    });
    expect(
      occurrence(resetOffer, 'F', goldenFOccurrenceId(5, 1)).encounters.traitOffersByPhase
        ?.Encounter?.ArtemisCombatF,
    ).toBeNull();

    const fSet = catalog.encounterSets.byKey.FEncountersDefault!;
    const defaultArtemisSet = Object.freeze({
      ...fSet,
      defaultAuthoringProfileKey: 'ArtemisCombatF',
    });
    const encounterSetValues = Object.freeze(
      catalog.encounterSets.values.map((set) => (set.key === fSet.key ? defaultArtemisSet : set)),
    );
    const defaultArtemisCatalog = Object.freeze({
      ...catalog,
      encounterSets: Object.freeze({
        values: encounterSetValues,
        byKey: Object.freeze({
          ...catalog.encounterSets.byKey,
          [fSet.key]: defaultArtemisSet,
        }),
      }),
    }) as Catalog;
    const resetEncounter = applyProjectCommand(authored, defaultArtemisCatalog, {
      kind: 'ResetEncounter',
      phase,
    });
    const resetState = occurrence(resetEncounter, 'F', goldenFOccurrenceId(5, 1)).encounters;
    expect(resetState.encounterKeyByPhase.Encounter).toBe('ArtemisCombatF');
    expect(resetState.traitOffersByPhase?.Encounter?.ArtemisCombatF).toBeNull();
  });

  it('keeps an alias authored choice separate from its direct NPC definition across commands and codecs', () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const nativeProject = authorTestTraitsAndRequiredItems(
      applyProjectCommand(createCompleteFGProject(), catalog, {
        kind: 'SelectEncounter',
        phase,
        encounterKey: 'ArtemisCombatF',
      }),
    );
    const nativeOffer = occurrence(nativeProject, 'F', goldenFOccurrenceId(5, 1)).encounters
      .traitOffersByPhase?.Encounter?.ArtemisCombatF;
    if (nativeOffer === undefined || nativeOffer === null) throw new Error('missing Artemis offer');

    const fSet = catalog.encounterSets.byKey.FEncountersDefault!;
    const aliasSet = Object.freeze({
      ...fSet,
      authoringProfiles: Object.freeze(
        fSet.authoringProfiles.map((profile) =>
          profile.key === 'ArtemisCombatF'
            ? Object.freeze({ ...profile, key: 'ArtemisChoice' })
            : profile,
        ),
      ),
    });
    const aliasCatalog = Object.freeze({
      ...catalog,
      encounterSets: Object.freeze({
        values: Object.freeze(
          catalog.encounterSets.values.map((set) => (set.key === fSet.key ? aliasSet : set)),
        ),
        byKey: Object.freeze({ ...catalog.encounterSets.byKey, [fSet.key]: aliasSet }),
      }),
    }) as Catalog;

    const selected = applyProjectCommand(createCompleteFGProject(), aliasCatalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'ArtemisChoice',
    });
    const withOffer = applyProjectCommand(selected, aliasCatalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(phase, 'selection'),
      value: nativeOffer,
    });
    expect(
      occurrence(withOffer, 'F', goldenFOccurrenceId(5, 1)).encounters.encounterKeyByPhase
        .Encounter,
    ).toBe('ArtemisChoice');
    expect(
      occurrence(withOffer, 'F', goldenFOccurrenceId(5, 1)).encounters.traitOffersByPhase?.Encounter
        ?.ArtemisCombatF,
    ).toEqual(nativeOffer);
    expect(
      decodeProjectDocument(JSON.parse(encodeProjectDocument(withOffer)), aliasCatalog),
    ).toEqual(withOffer);
  });

  it('uses a direct Nemesis alias for its family, suppression, and pickup producer', () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const fSet = catalog.encounterSets.byKey.FEncountersDefault!;
    const aliasSet = Object.freeze({
      ...fSet,
      authoringProfiles: Object.freeze(
        fSet.authoringProfiles.map((profile) =>
          profile.key === 'NemesisRandomEvent'
            ? Object.freeze({ ...profile, key: 'NemesisChoice' })
            : profile,
        ),
      ),
    });
    const aliasCatalog = Object.freeze({
      ...catalog,
      encounterSets: Object.freeze({
        values: Object.freeze(
          catalog.encounterSets.values.map((set) => (set.key === fSet.key ? aliasSet : set)),
        ),
        byKey: Object.freeze({ ...catalog.encounterSets.byKey, [fSet.key]: aliasSet }),
      }),
    }) as Catalog;
    const event = createNemesisRandomEventAddress(phase);
    const accepted = applyProjectCommand(
      applyProjectCommand(createCompleteFGProject(), aliasCatalog, {
        kind: 'SelectNemesisRandomEventFamily',
        event,
        family: 'goldTrade',
      }),
      aliasCatalog,
      {
        kind: 'ReplaceNemesisRandomEventInteraction',
        event,
        value: { kind: 'goldTrade', response: 'accept', reward: { rewardType: 'MaxHealthDrop' } },
      },
    );
    const selected = occurrence(
      withNemesisContact(accepted, aliasCatalog),
      'F',
      goldenFOccurrenceId(5, 1),
    );
    expect(selected.encounters.encounterKeyByPhase.Encounter).toBe('NemesisChoice');
    expect(selected.roomActions.order).not.toContainEqual({
      kind: 'interactIncomingReward',
      producerPoint: 'reward',
      acquisitionRole: 'source',
    });
    expect(
      activeSelectedPickupProducers(
        aliasCatalog,
        goldenFBiome,
        selected,
        aliasCatalog.rooms.byKey[selected.gameName]!,
        1,
      ),
    ).toContainEqual(
      expect.objectContaining({
        producerLifecycleKey: 'NemesisEventPickup',
        siteKey: 'nemesisGenerated:Encounter',
      }),
    );
  });

  it('applies a valid top-level selection, resets it, and records one atomic history edit', () => {
    const initial = loadSurfaceNOPProject();
    const assembly = withAssembly(initial);
    const support = encounterPhaseCandidateSupportForProjectEvaluationAssembly(
      assembly,
      pIntroPhase,
    );

    expect(support, JSON.stringify(assembly.evaluation.findings)).toMatchObject({
      active: true,
      selectedEncounterKey: 'GeneratedP_PreCombat',
      selectedPossible: true,
    });
    expect(support?.candidateEncounterKeys).toContain('P_Combat03_PreCombat01');

    const history = createProjectHistory(initial);
    const selected = applyProjectHistoryCommand(history, catalog, {
      kind: 'SelectEncounter',
      phase: pIntroPhase,
      encounterKey: 'P_Combat03_PreCombat01',
    });

    expect(selected.past).toEqual([initial]);
    expect(
      occurrence(selected.present, 'P', pCombatId).encounters.encounterKeyByPhase,
    ).toMatchObject({
      Intro: 'P_Combat03_PreCombat01',
    });
    const undone = undoProjectHistory(selected);
    expect(undone.present).toBe(initial);
    expect(redoProjectHistory(undone).present).toBe(selected.present);

    const reset = applyProjectHistoryCommand(selected, catalog, {
      kind: 'ResetEncounter',
      phase: pIntroPhase,
    });
    expect(occurrence(reset.present, 'P', pCombatId).encounters.encounterKeyByPhase).toMatchObject({
      Intro: 'GeneratedP_PreCombat',
    });
    expect(undoProjectHistory(reset).present).toBe(selected.present);
    expect(redoProjectHistory(undoProjectHistory(reset)).present).toBe(reset.present);
  });

  it('preserves a Combat trait child when an ordinary traitless Intro edit changes P', () => {
    const withAthenaCombat = applyProjectCommand(loadSurfaceNOPProject(), catalog, {
      kind: 'SelectEncounter',
      phase: pCombatPhase,
      encounterKey: 'AthenaCombatP',
    });
    expect(
      occurrence(withAthenaCombat, 'P', pCombatId).encounters.traitOffersByPhase?.Combat
        ?.AthenaCombatP,
    ).toBeNull();

    const withChangedIntro = applyProjectCommand(withAthenaCombat, catalog, {
      kind: 'SelectEncounter',
      phase: pIntroPhase,
      encounterKey: 'P_Combat03_PreCombat01',
    });

    expect(
      occurrence(withChangedIntro, 'P', pCombatId).encounters.traitOffersByPhase,
    ).toMatchObject({ Combat: { AthenaCombatP: null } });
  });

  it('retains a top-level selected encounter while its room is unpicked, then republishes it on repick', () => {
    const initial = loadSurfaceNOPProject();
    const selected = applyProjectCommand(initial, catalog, {
      kind: 'SelectEncounter',
      phase: pIntroPhase,
      encounterKey: 'P_Combat03_PreCombat01',
    });
    const openingSelection = createExitSelectionAddress(pBiome, {
      kind: 'occurrence',
      occurrenceId: pOccurrenceIds.intro,
    });
    const downstreamDecision = createExitDecisionAddress(pBiome, {
      kind: 'occurrence',
      occurrenceId: pCombatId,
    });
    const withoutDownstream = applyProjectCommand(selected, catalog, {
      kind: 'RemoveExitDecision',
      decision: downstreamDecision,
    });
    const unpicked = applyProjectCommand(withoutDownstream, catalog, {
      kind: 'SetExitSelection',
      selection: openingSelection,
      value: { kind: 'normal', exitKey: 'exit2' },
    });

    expect(occurrence(unpicked, 'P', pCombatId).encounters.encounterKeyByPhase).toMatchObject({
      Intro: 'P_Combat03_PreCombat01',
    });
    expect(
      encounterPhaseCandidateSupportForProjectEvaluationAssembly(
        withAssembly(unpicked),
        pIntroPhase,
      ),
    ).toBeUndefined();

    const repicked = applyProjectCommand(unpicked, catalog, {
      kind: 'SetExitSelection',
      selection: openingSelection,
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    const reauthored = applyProjectCommand(repicked, catalog, {
      kind: 'CreateBatch',
      decision: downstreamDecision,
    });
    expect(occurrence(reauthored, 'P', pCombatId).encounters.encounterKeyByPhase).toMatchObject({
      Intro: 'P_Combat03_PreCombat01',
    });
    expect(
      encounterPhaseCandidateSupportForProjectEvaluationAssembly(
        withAssembly(reauthored),
        pIntroPhase,
      ),
    ).toMatchObject({
      active: true,
      selectedEncounterKey: 'P_Combat03_PreCombat01',
      selectedPossible: true,
    });
  });

  it('retains a fixed Medea Story offer while unpicked, then republishes it on repick', () => {
    const storyId = nOccurrenceId('story');
    const storyPhase = createEncounterPhaseAddress(
      nBiome,
      { kind: 'occurrence', occurrenceId: storyId },
      'Encounter',
    );
    const visitSlotKeys = ['combat05', 'miniBoss01', 'combat02', 'combat11', 'combat23', 'story'];
    let authored = loadSurfaceNStoryBoardProject();
    authored = applyProjectCommand(authored, catalog, {
      kind: 'ReplaceTraitSelection',
      trait: createTraitOfferAddress(storyPhase, 'selection'),
      selectedOptionKey: 'option2',
    });

    expect(occurrence(authored, 'N', storyId).encounters.traitOffersByPhase).toMatchObject({
      Encounter: { Story_Medea_01: { selectedOptionKey: 'option2' } },
    });

    const withoutStory = applyProjectCommand(authored, catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(visitSlotKeys.filter((slotKey) => slotKey !== 'story')),
    });
    expect(
      encounterPhaseCandidateSupportForProjectEvaluationAssembly(
        withAssembly(withoutStory),
        storyPhase,
      ),
    ).toBeUndefined();
    expect(occurrence(withoutStory, 'N', storyId).encounters.traitOffersByPhase).toMatchObject({
      Encounter: { Story_Medea_01: { selectedOptionKey: 'option2' } },
    });

    const repicked = applyProjectCommand(withoutStory, catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(visitSlotKeys),
    });
    expect(occurrence(repicked, 'N', storyId).encounters.traitOffersByPhase).toMatchObject({
      Encounter: { Story_Medea_01: { selectedOptionKey: 'option2' } },
    });
    expect(
      encounterPhaseSequenceStatusForProjectEvaluationAssembly(withAssembly(repicked), storyPhase),
    ).toMatchObject({
      kind: 'active',
    });
  });

  it('edits a selected, entered N local room and retains its selection across removal and re-entry', () => {
    const entered = enteredNLocalProject();
    const assembly = withAssembly(entered);
    const support = encounterPhaseCandidateSupportForProjectEvaluationAssembly(
      assembly,
      nLocalPhase,
    );

    expect(support).toMatchObject({
      active: true,
      selectedEncounterKey: 'GeneratedNSubRoom',
      selectedPossible: true,
    });
    expect(support?.candidateEncounterKeys).toContain('GeneratedNSubRoom_Bigger');

    const selected = applyProjectCommand(entered, catalog, {
      kind: 'SelectEncounter',
      phase: nLocalPhase,
      encounterKey: 'GeneratedNSubRoom_Bigger',
    });
    expect(localSideRoom(selected).encounters.encounterKeyByPhase).toEqual({
      Encounter: 'GeneratedNSubRoom_Bigger',
    });

    const unentered = applyProjectCommand(selected, catalog, {
      kind: 'ReplaceLocalVisitOrder',
      order: createLocalVisitOrderAddress(nBiome, nCombatId, 'sideRooms'),
      occurrenceIds: [],
    });
    const removed = applyProjectCommand(unentered, catalog, {
      kind: 'SetLocalVisitGeneration',
      slot: createLocalVisitSlotAddress(nBiome, nCombatId, 'sideRooms', 'sideDoor1'),
      generation: 'notGenerated',
    });
    expect(localSideRoom(removed).encounters.encounterKeyByPhase).toEqual({
      Encounter: 'GeneratedNSubRoom_Bigger',
    });

    const regenerated = applyProjectCommand(removed, catalog, {
      kind: 'SetLocalVisitGeneration',
      slot: createLocalVisitSlotAddress(nBiome, nCombatId, 'sideRooms', 'sideDoor1'),
      generation: 'generated',
    });
    const reentered = applyProjectCommand(regenerated, catalog, {
      kind: 'ReplaceLocalVisitOrder',
      order: createLocalVisitOrderAddress(nBiome, nCombatId, 'sideRooms'),
      occurrenceIds: [nLocalId],
    });
    expect(localSideRoom(reentered).encounters.encounterKeyByPhase).toEqual({
      Encounter: 'GeneratedNSubRoom_Bigger',
    });
    expect(
      encounterPhaseCandidateSupportForProjectEvaluationAssembly(
        withAssembly(reentered),
        nLocalPhase,
      ),
    ).toMatchObject({ selectedPossible: true, selectedEncounterKey: 'GeneratedNSubRoom_Bigger' });

    const reset = applyProjectCommand(reentered, catalog, {
      kind: 'ResetEncounter',
      phase: nLocalPhase,
    });
    expect(localSideRoom(reset).encounters.encounterKeyByPhase).toEqual({
      Encounter: 'GeneratedNSubRoom',
    });
  });

  it('persists a Fig Leaf choice at exact top-level and local-child phase owners', () => {
    const topLevel = createEncounterPhaseAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId: pCombatId },
      'Intro',
    );
    const top = applyProjectCommand(loadSurfaceNOPProject(), catalog, {
      kind: 'ReplaceFigLeafSkip',
      phase: topLevel,
      value: true,
    });
    expect(occurrence(top, 'P', pCombatId).encounters.figLeafSkipByPhase).toEqual({
      Intro: true,
      Combat: false,
    });
    const local = applyProjectCommand(enteredNLocalProject(), catalog, {
      kind: 'ReplaceFigLeafSkip',
      phase: nLocalPhase,
      value: true,
    });
    expect(localSideRoom(local).encounters.figLeafSkipByPhase).toEqual({ Encounter: true });
  });

  it('restores a deleted parent-local encounter selection through authored history undo', () => {
    const entered = enteredNLocalProject();
    const selected = applyProjectCommand(entered, catalog, {
      kind: 'SelectEncounter',
      phase: nLocalPhase,
      encounterKey: 'GeneratedNSubRoom_Bigger',
    });
    const initial = createProjectHistory(selected);
    const withoutVisit = applyProjectHistoryCommand(initial, catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(['combat01', 'combat03', 'combat04', 'combat05', 'combat06']),
    });
    const closed = applyProjectHistoryCommand(withoutVisit, catalog, {
      kind: 'CloseHubSlot',
      slot: createHubSlotAddress(nBiome, 'hub', 'combat02'),
    });

    expect(
      closed.present.route.biomes
        .find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.some((candidate) => candidate.occurrenceId === nCombatId),
    ).toBe(false);
    const restored = undoProjectHistory(closed);
    expect(localSideRoom(restored.present).encounters.encounterKeyByPhase).toEqual({
      Encounter: 'GeneratedNSubRoom_Bigger',
    });
    expect(redoProjectHistory(restored).present).toBe(closed.present);
  });

  it('retains the dormant O Combat2 selection across a 3 → 2 → 3 Ship count edit', () => {
    const ship = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    const withThree = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence: ship,
      encounterCount: 3,
    });
    const withTwo = applyProjectCommand(withThree, catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence: ship,
      encounterCount: 2,
    });
    const restored = applyProjectCommand(withTwo, catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence: ship,
      encounterCount: 3,
    });

    for (const project of [withThree, withTwo, restored]) {
      expect(
        occurrence(project, 'O', oOccurrenceIds.combat07).encounters.encounterKeyByPhase,
      ).toMatchObject({
        Combat2: 'GeneratedO',
      });
    }
  });

  it('keeps command acceptance structural while evaluation reports contextual invalidity', () => {
    const topLevel = loadSurfaceNOPProject();
    const command = {
      kind: 'SelectEncounter' as const,
      phase: pIntroPhase,
      encounterKey: 'P_Combat03_PreCombat01',
    };
    expect(
      occurrence(applyProjectCommand(topLevel, catalog, command), 'P', pCombatId).encounters
        .encounterKeyByPhase,
    ).toMatchObject({ Intro: 'P_Combat03_PreCombat01' });

    const contextInvalid = applyProjectCommand(topLevel, catalog, {
      kind: 'SelectEncounter',
      phase: pCombatPhase,
      encounterKey: 'GeneratedP_Large',
    });
    expect(occurrence(contextInvalid, 'P', pCombatId).encounters.encounterKeyByPhase).toMatchObject(
      { Combat: 'GeneratedP_Large' },
    );

    const unknownPhase = createEncounterPhaseAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId: pCombatId },
      'NotADeclaredPhase',
    );
    expect(() =>
      applyProjectCommand(topLevel, catalog, {
        kind: 'SelectEncounter',
        phase: unknownPhase,
        encounterKey: 'P_Combat03_PreCombat01',
      }),
    ).toThrow('P_Combat03 has no encounter phase NotADeclaredPhase');

    const fixed = createEncounterPhaseAddress(
      nBiome,
      { kind: 'occurrence', occurrenceId: createOccurrenceId('round-trip-n-prehub') },
      'Encounter',
    );
    expect(() =>
      applyProjectCommand(createCompleteNProject(), catalog, {
        kind: 'ResetEncounter',
        phase: fixed,
      }),
    ).toThrow('N_PreHub01.Encounter is a fixed encounter phase');

    const dormant = createCompleteNProject();
    expect(
      localSideRoom(
        applyProjectCommand(dormant, catalog, {
          kind: 'SelectEncounter',
          phase: nLocalPhase,
          encounterKey: 'GeneratedNSubRoom_Bigger',
        }),
      ).encounters.encounterKeyByPhase,
    ).toEqual({ Encounter: 'GeneratedNSubRoom_Bigger' });
  });
});
