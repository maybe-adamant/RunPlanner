import { loadUnderworldFGProject } from '@run-planner/test-fixtures/underworld';
import {
  collectTestRequiredItems,
  purchaseTestHermesShrineOffer,
  settleTestEdit,
  supportedTraitOffer,
  withItemContent,
} from '@run-planner/test-fixtures/shared';
import { describe, expect, it } from 'vitest';
import {
  nBiome,
  loadSurfaceNOPQProject,
  createSurfaceNOHermesShrineDeliveryCheckpoint,
  createSurfaceOSameRoomHermesDeliveriesCheckpoint,
} from '@run-planner/test-fixtures/surface';
import { catalog } from '@run-planner/hades2-catalog';
import { loadSurfaceScheduledLifecycleCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  applyProjectCommand,
  createSteadyGrowthOutcomeAddress,
  createTranscendentEmbryoOutcomeAddress,
  createLevelResolutionAddress,
  createRouteStartKeepsakeSelectionAddress,
  createKeepsakeEquipResultAddress,
  createPostbossKeepsakeSelectionAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  hermesShrineDeliveryEntryKey,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createIncomingRewardAddress,
  createTraitOfferAddress,
  createRoomActionAddress,
  roomActionKey,
  semanticAddressKey,
  publishProjectHistoryEdit,
  createProjectHistory,
  undoProjectHistory,
  redoProjectHistory,
  type ProjectDocument,
  type ProjectCommand,
} from '@run-planner/engine/authored-project';
import { settleProjectEdit, simulateProjectAssembly } from '@run-planner/engine/simulation';

const p = createBiomeAddress('Surface', 'P');
const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);
const settle = (project: ProjectDocument, command: ProjectCommand) =>
  settleProjectEdit({ catalog, before: evaluate(project), command, evaluate }).assembly;
function occurrence(project: ProjectDocument, id: string) {
  return project.route.biomes
    .flatMap((biome) => biome.topology?.occurrences ?? [])
    .find((room) => room.occurrenceId === id)!;
}
const steadyGrowthSource = createTraitOfferAddress(
  createIncomingRewardAddress(
    createBiomeAddress('Surface', 'N'),
    createOccurrenceId('surface-n-combat23'),
  ),
  'source',
);
/** Each outcome of `source` by the room it is held at. */
function outcomesOf(
  project: ProjectDocument,
  field: 'steadyGrowthOutcomes' | 'transcendentEmbryoOutcomes',
  source: string,
) {
  return Object.fromEntries(
    project.route.biomes.flatMap((biome) =>
      (biome.topology?.occurrences ?? []).flatMap((room) => {
        const outcomes: Readonly<Record<string, unknown>> | undefined = room[field];
        return outcomes === undefined || !Object.hasOwn(outcomes, source)
          ? []
          : [[room.occurrenceId as string, outcomes[source]] as const];
      }),
    ),
  );
}
/** The scheduled checkpoint's Steady Growth targets, at their landing rooms. */
function steadyGrowthTargets(project: ProjectDocument) {
  return outcomesOf(project, 'steadyGrowthOutcomes', semanticAddressKey(steadyGrowthSource));
}
/** The route-start Embryo's blessings, at their landing rooms. */
function embryoTransformations(project: ProjectDocument) {
  return outcomesOf(
    project,
    'transcendentEmbryoOutcomes',
    semanticAddressKey(createRouteStartKeepsakeSelectionAddress(project.route.routeKey)),
  );
}

/** Where each reached Steady Growth and Embryo cycle lands. */
function outcomeLandings(assembly: ReturnType<typeof evaluate>) {
  const biomes = assembly.evaluation.route.biomes.flatMap((biome) =>
    'rewards' in biome ? [biome.rewards] : [],
  );
  return {
    steadyGrowth: biomes.flatMap((rewards) =>
      rewards.steadyGrowthOutcomes.map((outcome) => [
        semanticAddressKey(outcome.address),
        semanticAddressKey(outcome.owner),
        outcome.phaseKey,
      ]),
    ),
    embryo: biomes.flatMap((rewards) =>
      rewards.transcendentEmbryoOutcomes.map((outcome) => [
        semanticAddressKey(outcome.owner),
        outcome.phaseKey,
        outcome.cycle,
      ]),
    ),
  };
}
const outcomeFindings = (assembly: ReturnType<typeof evaluate>) =>
  assembly.evaluation.findings.filter(
    (finding) =>
      finding.origin.kind === 'steadyGrowthOutcome' ||
      finding.origin.kind === 'transcendentEmbryoOutcome',
  );

describe('timed-effect edit settlement', () => {
  it('keeps every downstream outcome through changing an N boon pick and changing it back', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const trait = createTraitOfferAddress(
      createIncomingRewardAddress(
        createBiomeAddress('Surface', 'N'),
        createOccurrenceId('surface-n-combat11'),
      ),
      'source',
    );
    const changed = settle(project, {
      kind: 'ReplaceTraitSelection',
      trait,
      selectedOptionKey: 'option2',
    });
    expect(steadyGrowthTargets(changed.project)).toEqual(steadyGrowthTargets(project));
    expect(embryoTransformations(changed.project)).toEqual(embryoTransformations(project));
    const reverted = settle(changed.project, {
      kind: 'ReplaceTraitSelection',
      trait,
      selectedOptionKey: 'option1',
    });
    expect(reverted.project).toEqual(project);
    expect(outcomeFindings(reverted)).toEqual([]);
    expect(outcomeLandings(reverted)).toEqual(outcomeLandings(evaluate(project)));
  });
  it('keeps an inherited Hermes delivery reached again after an upstream round trip', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const id = 'surface-p-1-1-p_combat03';
    const delivery = (document: ProjectDocument) => {
      const room = occurrence(document, id);
      return {
        rows: room.roomActions.order.filter(
          (reference) =>
            reference.kind === 'interactAcquisitionEntry' &&
            reference.siteKey === 'hermesShrineDelivery',
        ),
        entries: room.acquisitionSites?.hermesShrineDelivery?.pickupEntries,
      };
    };
    expect(delivery(project).rows).toHaveLength(1);
    const trait = createTraitOfferAddress(
      createIncomingRewardAddress(
        createBiomeAddress('Surface', 'N'),
        createOccurrenceId('surface-n-combat11'),
      ),
      'source',
    );
    const unreached = settle(project, {
      kind: 'ReplaceTraitSelection',
      trait,
      selectedOptionKey: 'option2',
    });
    expect(delivery(unreached.project)).toEqual(delivery(project));
    const reached = settle(unreached.project, {
      kind: 'ReplaceTraitSelection',
      trait,
      selectedOptionKey: 'option1',
    });
    expect(delivery(reached.project)).toEqual(delivery(project));
    expect(
      reached.evaluation.findings.filter((finding) =>
        semanticAddressKey(finding.origin).includes('hermesShrineDelivery'),
      ),
    ).toEqual([]);
  });
  it('retains an active downstream Embryo outcome through Shadow activation and removal', () => {
    const selection = createRouteStartKeepsakeSelectionAddress('Underworld');
    const value = { blessingKey: 'ChaosElementalBlessing', blessingValues: {} } as const;
    let project = applyProjectCommand(loadUnderworldFGProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection,
      keepsakeKey: 'RandomBlessingKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTranscendentEmbryoEquipResult',
      result: createKeepsakeEquipResultAddress(selection, 'transcendentEmbryo'),
      value,
    });
    const f = createBiomeAddress('Underworld', 'F');
    const owner = createOccurrenceAddress(f, createOccurrenceId('golden-f-b7-e1'));
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTranscendentEmbryoTransformation',
      outcome: createTranscendentEmbryoOutcomeAddress(owner, selection),
      value,
    });
    const before = evaluate(project);
    expect(before.evaluation.route.biomes[0]?.validity).toBe('valid');
    const landings = outcomeLandings(before);
    expect(landings.embryo).toContainEqual([semanticAddressKey(owner), 'Encounter', 1]);
    for (const rank of [1, 0]) {
      const settled = settle(project, {
        kind: 'ReplaceFearVowRank',
        route: { kind: 'route', routeKey: 'Underworld' },
        vowKey: 'MinibossCountShrineUpgrade',
        rank,
      });
      expect(settled.evaluation.route.biomes[0]?.validity).toBe('valid');
      expect(outcomeLandings(settled)).toEqual(landings);
      expect(embryoTransformations(settled.project)['golden-f-b7-e1']).toEqual(value);
      project = settled.project;
    }
  });
  it.each([
    ['surface-p-1-1-p_combat03', 'P_Combat05'],
    ['surface-p-3-1-p_combat04', 'P_Combat05'],
    ['surface-p-4-1-p_combat07', 'P_Combat05'],
  ])('retains equivalent P combat timed authorship at %s', (id, gameName) => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const before = occurrence(project, id);
    const settled = settle(project, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(p, createOccurrenceId(id)),
      gameName,
    });
    const after = occurrence(settled.project, id);
    const landedHere = (assembly: ReturnType<typeof evaluate>) => {
      const landings = outcomeLandings(assembly);
      const owner = semanticAddressKey(createOccurrenceAddress(p, createOccurrenceId(id)));
      return [...landings.steadyGrowth, ...landings.embryo].filter((landing) =>
        landing.includes(owner),
      );
    };
    expect(landedHere(settled)).toEqual(landedHere(evaluate(project)));
    expect(
      settled.evaluation.findings.filter(
        (finding) =>
          finding.code === 'steadyGrowthOutcomeMissing' ||
          finding.code === 'transcendentEmbryoOutcomeMissing' ||
          finding.code === 'hermesShrineDeliveryPlacementRequired',
      ),
    ).toEqual([]);
    expect(after.acquisitionSites).toEqual(before.acquisitionSites);
    expect(steadyGrowthTargets(settled.project)).toEqual(steadyGrowthTargets(project));
    expect(embryoTransformations(settled.project)).toEqual(embryoTransformations(project));
    expect(after.roomActions.order).toEqual(before.roomActions.order);
    const history = publishProjectHistoryEdit(createProjectHistory(project), settled.project);
    expect(undoProjectHistory(history).present).toBe(project);
    expect(redoProjectHistory(undoProjectHistory(history)).present).toBe(settled.project);
  });
  it('retains an unassessed timed suffix when an earlier target is cleared', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const settled = settle(project, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome: createSteadyGrowthOutcomeAddress(
        createOccurrenceAddress(p, createOccurrenceId('surface-p-3-1-p_combat04')),
        steadyGrowthSource,
      ),
      targetTraitKey: null,
    });
    expect(
      settled.evaluation.findings.some((finding) => finding.code === 'steadyGrowthOutcomeMissing'),
    ).toBe(true);
    expect(embryoTransformations(settled.project)).toEqual(embryoTransformations(project));
  });
  it('keeps a context-invalid target when equivalent replacement did not change its clock', () => {
    const owner = createOccurrenceAddress(p, createOccurrenceId('surface-p-3-1-p_combat04'));
    const project = applyProjectCommand(loadSurfaceScheduledLifecycleCheckpoint(), catalog, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome: createSteadyGrowthOutcomeAddress(owner, steadyGrowthSource),
      targetTraitKey: 'ZeusWeaponBoon',
    });
    const settled = settle(project, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: owner,
      gameName: 'P_Combat05',
    });
    expect(steadyGrowthTargets(settled.project)['surface-p-3-1-p_combat04']).toBe('ZeusWeaponBoon');
  });
  describe('an outcome held where nothing it came from lands', () => {
    const o = createBiomeAddress('Surface', 'O');
    const combat07 = createOccurrenceAddress(o, createOccurrenceId('surface-o-combat07'));
    const blessing = { blessingKey: 'ChaosElementalBlessing', blessingValues: {} } as const;
    // A source no plan holds, a rack that installs no Embryo, and the route-start Embryo,
    // which is installed but lands elsewhere: none of them lands at Combat07.
    const gone = createTraitOfferAddress(
      createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-no-such-room')),
      'source',
    );
    const rack = createPostbossKeepsakeSelectionAddress(
      createOccurrenceAddress(nBiome, createOccurrenceId('surface-n-preboss:postboss')),
    );
    const held = [
      createSteadyGrowthOutcomeAddress(combat07, gone),
      createTranscendentEmbryoOutcomeAddress(combat07, rack),
      createTranscendentEmbryoOutcomeAddress(
        combat07,
        createRouteStartKeepsakeSelectionAddress('Surface'),
      ),
    ];
    const withLeftovers = held.reduce<ProjectDocument>(
      (current, outcome) =>
        applyProjectCommand(
          current,
          catalog,
          outcome.kind === 'steadyGrowthOutcome'
            ? { kind: 'ReplaceSteadyGrowthTarget', outcome, targetTraitKey: 'ApolloWeaponBoon' }
            : { kind: 'ReplaceTranscendentEmbryoTransformation', outcome, value: blessing },
        ),
      loadSurfaceScheduledLifecycleCheckpoint(),
    );
    const settleOn = (command: ProjectCommand) =>
      settleProjectEdit({ catalog, before: evaluate(withLeftovers), command, evaluate });
    const keptAt = (document: ProjectDocument) => {
      const room = occurrence(document, 'surface-o-combat07');
      return [
        ...Object.keys(room.steadyGrowthOutcomes ?? {}),
        ...Object.keys(room.transcendentEmbryoOutcomes ?? {}),
      ];
    };

    it('is removed by the next settled edit and announced as reset items', () => {
      // An edit to the route, past every room, announces every removal.
      const settled = settleOn({
        kind: 'ReplacePlanEnd',
        route: { kind: 'route', routeKey: 'Surface' },
        planEnd: { biomeKey: 'Q', occurrenceId: createOccurrenceId('surface-q-preboss:boss') },
      });
      expect(keptAt(settled.assembly.project)).toEqual([]);
      const notice = settled.removedStaleActions?.find(
        ({ occurrence: room }) => room.occurrenceId === combat07.occurrenceId,
      );
      expect((notice?.discarded ?? []).map(({ item }) => semanticAddressKey(item)).sort()).toEqual(
        held.map(semanticAddressKey).sort(),
      );
    });

    it('is removed silently in the room the edit addresses', () => {
      const settled = settleOn({
        kind: 'ReplaceSteadyGrowthTarget',
        outcome: held[0] as ReturnType<typeof createSteadyGrowthOutcomeAddress>,
        targetTraitKey: null,
      });
      expect(keptAt(settled.assembly.project)).toEqual([]);
      expect(
        (settled.removedStaleActions ?? []).some(
          ({ occurrence: room }) => room.occurrenceId === combat07.occurrenceId,
        ),
      ).toBe(false);
    });
  });
  it('leaves an outcome dormant while its source is not installed', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const swapped = settle(project, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    expect(embryoTransformations(swapped.project)).toEqual(embryoTransformations(project));
  });
  it('keeps every source-owned outcome when replacing combat with story', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const owner = createOccurrenceAddress(p, createOccurrenceId('surface-p-3-1-p_combat04'));
    const settled = settle(project, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: owner,
      gameName: 'P_Story01',
    });
    expect(steadyGrowthTargets(settled.project)).toEqual(steadyGrowthTargets(project));
    expect(embryoTransformations(settled.project)).toEqual(embryoTransformations(project));
  });
  it('unplaces a valid required Hermes delivery, which lies live again with its finding', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const id = 'surface-p-1-1-p_combat03';
    const reference = occurrence(project, id).roomActions.order.find(
      (reference) =>
        reference.kind === 'interactAcquisitionEntry' &&
        reference.siteKey === 'hermesShrineDelivery',
    )!;
    const before = evaluate(project);
    const settled = settleProjectEdit({
      catalog,
      before,
      command: {
        kind: 'UnplaceGeneratedDelivery',
        action: createRoomActionAddress(p, createOccurrenceId(id), roomActionKey(reference)),
      },
      evaluate,
    });
    expect(settled.fault).toBeUndefined();
    expect(occurrence(settled.assembly.project, id).roomActions.order).not.toContainEqual(
      reference,
    );
    expect(settled.assembly.evaluation.findings).toContainEqual(
      expect.objectContaining({
        code: 'hermesShrineDeliveryPlacementRequired',
        origin: expect.objectContaining({
          entryKey: reference.kind === 'interactAcquisitionEntry' ? reference.entryKey : undefined,
        }),
      }),
    );
  });
  it('keeps Supply Chain optional when removing an accepted maturity', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const id = 'surface-p-1-1-p_combat03';
    const reference = occurrence(project, id).roomActions.order.find(
      (reference) =>
        reference.kind === 'interactAcquisitionEntry' &&
        reference.entryKey.startsWith('clockedTraitGenerated:'),
    )!;
    const settled = settle(project, {
      kind: 'RemoveRoomAction',
      action: createRoomActionAddress(p, createOccurrenceId(id), roomActionKey(reference)),
    });
    expect(
      occurrence(settled.project, id).roomActions.order.some(
        (candidate) => roomActionKey(candidate) === roomActionKey(reference),
      ),
    ).toBe(false);
  });
  it('protects an explicitly edited Supply Chain pickup child', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const owner = createOccurrenceAddress(p, createOccurrenceId('surface-p-1-1-p_combat03'));
    const reference = occurrence(project, owner.occurrenceId).roomActions.order.find(
      (reference) =>
        reference.kind === 'interactAcquisitionEntry' &&
        reference.entryKey.startsWith('clockedTraitGenerated:'),
    );
    if (reference?.kind !== 'interactAcquisitionEntry')
      throw new Error('Supply Chain entry missing');
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(owner, reference.siteKey),
      reference.entryKey,
    );
    const value = { kind: 'random', targetTraitKey: 'AresSpecialBoon' } as const;
    const settled = settle(project, {
      kind: 'ReplaceLevelResolution',
      levelResolution: createLevelResolutionAddress(entry, 'self'),
      value,
    });
    expect(occurrence(settled.project, owner.occurrenceId).roomActions.order).toContainEqual(
      reference,
    );
    expect(
      occurrence(settled.project, owner.occurrenceId).acquisitionSites?.[reference.siteKey]
        ?.pickupEntries?.[reference.entryKey]?.levelResolutionsByAcquisitionRole?.self,
    ).toEqual(value);
  });
  it('retains the unassessed suffix after adding an unresolved Ship phase', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const settled = settle(project, {
      kind: 'ReplaceShipEncounterCount',
      occurrence: createOccurrenceAddress(
        createBiomeAddress('Surface', 'O'),
        createOccurrenceId('surface-o-combat01'),
      ),
      encounterCount: 3,
    });
    expect(settled.evaluation.status).not.toBe('valid');
    expect(occurrence(settled.project, 'surface-p-1-1-p_combat03').acquisitionSites).toEqual(
      occurrence(project, 'surface-p-1-1-p_combat03').acquisitionSites,
    );
    expect(steadyGrowthTargets(settled.project)).toEqual(steadyGrowthTargets(project));
  });
  it('removes a target its source no longer lands at, with a notice, and asks at the new landing', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const source = occurrence(project, 'surface-n-combat23');
    if (source.state.kind !== 'ephyraCombat') throw new Error('Steady Growth source missing');
    const offer = source.state.reward?.traitOffersByAcquisitionRole.source;
    if (offer?.kind !== 'traits') throw new Error('Steady Growth offer missing');
    // A Rare Steady Growth grows every five rooms, not six, so its landings move.
    const settled = settleProjectEdit({
      catalog,
      before: evaluate(project),
      command: {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(
          createIncomingRewardAddress(createBiomeAddress('Surface', 'N'), source.occurrenceId),
          'source',
        ),
        value: {
          ...offer,
          options: [{ ...offer.options[0], rarity: 'Rare' }, offer.options[1]!, offer.options[2]!],
        },
      },
      evaluate,
    });
    const before = steadyGrowthTargets(project);
    const kept = steadyGrowthTargets(settled.assembly.project);
    const removed = Object.keys(before).filter((room) => !(room in kept));
    expect(removed.length).toBeGreaterThan(0);
    for (const [room, target] of Object.entries(kept)) expect(before[room]).toBe(target);
    // Each removal is announced at its room as the item it was.
    const announced = (settled.removedStaleActions ?? []).flatMap(({ occurrence, discarded }) =>
      (discarded ?? []).map(({ item }) => [occurrence.occurrenceId as string, item.kind]),
    );
    for (const room of removed) expect(announced).toContainEqual([room, 'steadyGrowthOutcome']);
    // The room where the source now lands asks for its own target.
    expect(settled.assembly.evaluation.findings.map(({ code }) => code)).toContain(
      'steadyGrowthOutcomeMissing',
    );
  });
  it('keeps newly reached inherited choices after an ordinary blocker repair', () => {
    const original = loadSurfaceScheduledLifecycleCheckpoint();
    const outcome = createSteadyGrowthOutcomeAddress(
      createOccurrenceAddress(p, createOccurrenceId('surface-p-3-1-p_combat04')),
      steadyGrowthSource,
    );
    const target = steadyGrowthTargets(original)['surface-p-3-1-p_combat04'] as string | undefined;
    if (target === undefined) throw new Error('Scheduled target missing');
    const incomplete = applyProjectCommand(original, catalog, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome,
      targetTraitKey: null,
    });
    const repaired = settle(incomplete, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome,
      targetTraitKey: target,
    });
    expect(repaired.project).toEqual(original);
    expect(repaired.evaluation.findings).toEqual([]);
  });
  it('leaves several due deliveries live, and collecting places each once', () => {
    let project = createSurfaceNOHermesShrineDeliveryCheckpoint({ placeDelayedDelivery: false });
    const o = createBiomeAddress('Surface', 'O');
    const source = createOccurrenceAddress(o, createOccurrenceId('surface-o-combat07'));
    project = purchaseTestHermesShrineOffer(project, catalog, source, 'initial:first', {
      delay: 3,
      rushed: false,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetHermesShrineOfferDelay',
      occurrence: source,
      generationKey: 'initial:secondRight',
      delay: 3,
    });
    const settled = settle(project, {
      kind: 'SetHermesShrinePurchase',
      occurrence: source,
      generationKey: 'initial:secondRight',
      purchased: true,
    });
    const deliveries = (document: ProjectDocument) =>
      occurrence(document, 'surface-o-devotion').roomActions.order.filter(
        (reference) =>
          reference.kind === 'interactAcquisitionEntry' &&
          reference.siteKey === 'hermesShrineDelivery',
      );
    expect(deliveries(settled.project)).toEqual([]);
    expect(
      settled.evaluation.findings.some(
        (finding) => finding.code === 'hermesShrineDeliveryPlacementRequired',
      ),
    ).toBe(true);
    const collected = collectTestRequiredItems(settled.project);
    expect(deliveries(collected)).toHaveLength(3);
    expect(new Set(deliveries(collected).map(roomActionKey)).size).toBe(3);
    expect(
      evaluate(collected).evaluation.findings.some(
        (finding) => finding.code === 'hermesShrineDeliveryPlacementRequired',
      ),
    ).toBe(false);
  });
  it('leaves Embryo transformations dormant when its keepsake source is removed', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const settled = settle(project, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'ManaOverTimeRefundKeepsake',
    });
    expect(embryoTransformations(settled.project)).toEqual(embryoTransformations(project));
    expect(
      settled.evaluation.findings.some(
        (finding) => finding.code === 'transcendentEmbryoOutcomeMissing',
      ),
    ).toBe(false);
  });
  it.each(['reschedule', 'restore'] as const)(
    'drops inherited nested Hermes choices on %s without correspondence',
    (operation) => {
      const o = createBiomeAddress('Surface', 'O');
      const source = createOccurrenceAddress(o, createOccurrenceId('surface-o-combat07'));
      const entryKey = hermesShrineDeliveryEntryKey(source, 'initial:secondLeft');
      const entry = createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(
          createOccurrenceAddress(o, createOccurrenceId('surface-o-devotion')),
          'hermesShrineDelivery',
        ),
        entryKey,
      );
      let project = createSurfaceNOHermesShrineDeliveryCheckpoint();
      // Another Shrine stock is a new item: its purchase and delivery go, and the owner buys it
      // again and places its delivery where the old one stood.
      project = settleTestEdit(project, {
        kind: 'ReplaceHermesShrineOffer',
        occurrence: source,
        slotKey: 'secondLeft',
        value: { rewardType: 'BlindBoxLoot' },
      });
      project = purchaseTestHermesShrineOffer(project, catalog, source, 'initial:secondLeft', {
        delay: 3,
        rushed: false,
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'PlaceHermesShrineDelivery',
        entry,
      });
      const apollo = {
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      } as const;
      project = settleTestEdit(project, {
        kind: 'ReplaceAcquisitionEntryOffer',
        entry,
        value: apollo,
      });
      // The payload is the delivery's own observation: settling its change keeps it.
      expect(
        occurrence(project, 'surface-o-devotion').acquisitionSites?.hermesShrineDelivery
          ?.pickupEntries?.[entryKey]?.offer,
      ).toEqual(apollo);
      const trait = createTraitOfferAddress(entry, 'hiddenSource');
      const value = supportedTraitOffer(project, trait, 'Apollo');
      if (value === undefined) throw new Error('Mystery source has no Apollo offer');
      project = applyProjectCommand(project, catalog, { kind: 'ReplaceTraitOffer', trait, value });
      if (operation === 'restore') {
        const reference = occurrence(project, 'surface-o-devotion').roomActions.order.find(
          (reference) =>
            reference.kind === 'interactAcquisitionEntry' && reference.entryKey === entryKey,
        )!;
        project = applyProjectCommand(project, catalog, {
          kind: 'UnplaceGeneratedDelivery',
          action: createRoomActionAddress(
            o,
            createOccurrenceId('surface-o-devotion'),
            roomActionKey(reference),
          ),
        });
      }
      const settled = settle(
        project,
        operation === 'reschedule'
          ? {
              kind: 'SetHermesShrineOfferDelay',
              occurrence: source,
              generationKey: 'initial:secondLeft',
              delay: 4,
            }
          : { kind: 'PlaceHermesShrineDelivery', entry },
      );
      // Rescheduled, the old delivery item goes with its host's entry: nothing is left behind.
      if (operation === 'reschedule')
        expect(
          settled.project.route.biomes
            .flatMap((biome) => biome.topology?.occurrences ?? [])
            .filter(
              (room) =>
                room.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey] !==
                undefined,
            ),
        ).toEqual([]);
      // A rescheduled delivery lies live at its new host until it is picked up there.
      const placed =
        operation === 'reschedule' ? collectTestRequiredItems(settled.project) : settled.project;
      const retained = placed.route.biomes
        .flatMap((biome) => biome.topology?.occurrences ?? [])
        .flatMap((room) =>
          room.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey] === undefined
            ? []
            : [
                {
                  room,
                  reward: room.acquisitionSites.hermesShrineDelivery.pickupEntries[entryKey],
                },
              ],
        );
      expect(retained).toHaveLength(1);
      if (operation === 'reschedule')
        expect(retained[0]!.room.occurrenceId).not.toBe('surface-o-devotion');
      expect(retained[0]!.reward).toBeNull();
      expect(retained[0]!.reward?.traitOffersByAcquisitionRole.hiddenSource).not.toEqual(value);
      const history = publishProjectHistoryEdit(createProjectHistory(project), settled.project);
      expect(undoProjectHistory(history).present).toBe(project);
    },
  );
  it('retains a same-room sibling delivery already placed at its due contact', () => {
    const {
      project: complete,
      introEntry,
      combatEntry,
    } = createSurfaceOSameRoomHermesDeliveriesCheckpoint();
    const introTrait = createTraitOfferAddress(introEntry, 'hiddenSource');
    const missingOffers = (assembly: ReturnType<typeof evaluate>) =>
      assembly.evaluation.findings
        .filter((finding) => finding.code === 'traitOfferMissing')
        .map((finding) => semanticAddressKey(finding.origin));
    expect(missingOffers(evaluate(complete))).toEqual([]);
    const nestedOffer = (project: ProjectDocument, entry: typeof introEntry) =>
      occurrence(project, 'surface-o-combat01').acquisitionSites?.hermesShrineDelivery
        ?.pickupEntries?.[entry.entryKey]?.traitOffersByAcquisitionRole.hiddenSource;
    const combatValue = nestedOffer(complete, combatEntry);
    const introValue = nestedOffer(complete, introEntry);
    if (combatValue == null || introValue == null) throw new Error('fixture offers missing');
    // Re-sourcing the Intro Mystery clears its nested offer; Combat1 stays authored but unreached.
    let project = complete;
    for (const source of ['AphroditeUpgrade', 'ApolloUpgrade'] as const)
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceAcquisitionEntryOffer',
        entry: introEntry,
        value: { rewardType: 'BlindBoxLoot', payload: { kind: 'BoonSource', source } },
      });
    expect(nestedOffer(project, introEntry)).toBeNull();
    const before = evaluate(project);
    expect(missingOffers(before)).toEqual([semanticAddressKey(introTrait)]);
    const settled = settleProjectEdit({
      catalog,
      before,
      command: { kind: 'ReplaceTraitOffer', trait: introTrait, value: introValue },
      evaluate,
    }).assembly;
    expect(nestedOffer(settled.project, introEntry)).toEqual(introValue);
    expect(nestedOffer(settled.project, combatEntry)).toEqual(combatValue);
    expect(missingOffers(settled)).toEqual([]);
    expect(
      settleProjectEdit({
        catalog,
        before: settled,
        command: {
          kind: 'ReplaceTraitOffer',
          trait: createTraitOfferAddress(combatEntry, 'hiddenSource'),
          value: combatValue,
        },
        evaluate,
      }).assembly,
    ).toBe(settled);
    const history = publishProjectHistoryEdit(createProjectHistory(project), settled.project);
    expect(undoProjectHistory(history).present).toBe(project);
  });
  it('picks up a delayed delivery flushed at the fourth-biome Preboss at its phase-less contact', () => {
    let project = loadSurfaceNOPQProject();
    const source = createOccurrenceAddress(
      p,
      createOccurrenceId('surface-p-preboss-shop:postboss'),
    );
    for (const [slotKey, rewardType] of [
      ['first', 'HealBigDrop'],
      ['secondLeft', 'MaxHealthDrop'],
      ['secondRight', 'MaxManaDrop'],
    ] as const)
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceHermesShrineOffer',
        occurrence: source,
        slotKey,
        value: { rewardType },
      });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetHermesShrineOfferDelay',
      occurrence: source,
      generationKey: 'initial:secondRight',
      delay: 8,
    });
    const settled = settle(project, {
      kind: 'SetHermesShrinePurchase',
      occurrence: source,
      generationKey: 'initial:secondRight',
      purchased: true,
    });
    const key = hermesShrineDeliveryEntryKey(source, 'initial:secondRight');
    const delivery = {
      kind: 'interactAcquisitionEntry',
      siteKey: 'hermesShrineDelivery',
      entryKey: key,
    } as const;
    expect(
      occurrence(settled.project, 'surface-q-preboss').roomActions.order.map(roomActionKey),
    ).not.toContain(roomActionKey(delivery));
    const collected = collectTestRequiredItems(settled.project);
    expect(occurrence(collected, 'surface-q-preboss').roomActions.order).toContainEqual(
      withItemContent(
        collected,
        createOccurrenceAddress(
          createBiomeAddress('Surface', 'Q'),
          createOccurrenceId('surface-q-preboss'),
        ),
        delivery,
      ),
    );
    expect(evaluate(collected).evaluation.status).toBe('valid');
  });
  it('retracts a removed source and leaves a newly repurchased obligation to place on reactivation', () => {
    const project = createSurfaceNOHermesShrineDeliveryCheckpoint();
    const o = createBiomeAddress('Surface', 'O');
    const source = createOccurrenceAddress(o, createOccurrenceId('surface-o-combat07'));
    const key = hermesShrineDeliveryEntryKey(source, 'initial:secondLeft');
    const offers = occurrence(project, source.occurrenceId).hermesShrine!.offerBySlot;
    const removed = settle(project, {
      kind: 'SetHermesShrinePresence',
      occurrence: source,
      present: false,
    });
    const orders = (project: ProjectDocument) =>
      project.route.biomes
        .flatMap((biome) => biome.topology?.occurrences ?? [])
        .flatMap((room) => room.roomActions.order)
        .filter(
          (reference) =>
            reference.kind === 'interactAcquisitionEntry' && reference.entryKey === key,
        );
    expect(orders(removed.project)).toEqual([]);
    let restored = settle(removed.project, {
      kind: 'SetHermesShrinePresence',
      occurrence: source,
      present: true,
    }).project;
    for (const slotKey of ['first', 'secondLeft', 'secondRight'] as const)
      restored = settle(restored, {
        kind: 'ReplaceHermesShrineOffer',
        occurrence: source,
        slotKey,
        value: { rewardType: offers[slotKey]!.rewardType },
      }).project;
    restored = settle(restored, {
      kind: 'SetHermesShrineOfferDelay',
      occurrence: source,
      generationKey: 'initial:secondLeft',
      delay: offers.secondLeft!.delay,
    }).project;
    restored = settle(restored, {
      kind: 'SetHermesShrinePurchase',
      occurrence: source,
      generationKey: 'initial:secondLeft',
      purchased: true,
    }).project;
    expect(orders(restored)).toEqual([]);
    expect(orders(collectTestRequiredItems(restored))).toHaveLength(1);
  });
  it('discards an unbought delivery with its generated pickup site; a rebought one is new', () => {
    let project = loadSurfaceNOPQProject();
    const o = createBiomeAddress('Surface', 'O');
    const source = createOccurrenceAddress(o, createOccurrenceId('surface-o-combat07'));
    project = applyProjectCommand(project, catalog, {
      kind: 'SetHermesShrinePresence',
      occurrence: source,
      present: true,
    });
    for (const [slotKey, rewardType] of [
      ['first', 'HealBigDrop'],
      ['secondLeft', 'MaxHealthDrop'],
      ['secondRight', 'ShopHermesUpgrade'],
    ] as const)
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceHermesShrineOffer',
        occurrence: source,
        slotKey,
        value: { rewardType },
      });
    const purchase = (delay: 2 | 6 | null): ProjectDocument =>
      delay === null
        ? settle(project, {
            kind: 'SetHermesShrinePurchase',
            occurrence: source,
            generationKey: 'initial:secondRight',
            purchased: false,
          }).project
        : settle(
            applyProjectCommand(project, catalog, {
              kind: 'SetHermesShrineOfferDelay',
              occurrence: source,
              generationKey: 'initial:secondRight',
              delay,
            }),
            {
              kind: 'SetHermesShrinePurchase',
              occurrence: source,
              generationKey: 'initial:secondRight',
              purchased: true,
            },
          ).project;
    // The owner picks up each due delivery where it arrives.
    project = collectTestRequiredItems(purchase(6));
    const key = hermesShrineDeliveryEntryKey(source, 'initial:secondRight');
    const lateHostId = 'surface-o-preboss:boss';
    const trait = createTraitOfferAddress(
      createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(
          createOccurrenceAddress(o, createOccurrenceId(lateHostId)),
          'hermesShrineDelivery',
        ),
        key,
      ),
      'hermes',
    );
    const quickBuck = supportedTraitOffer(project, trait, 'Hermes', 'MoneyMultiplierBoon');
    if (quickBuck === undefined) throw new Error('expected a Quick Buck Hermes offer');
    project = settle(project, { kind: 'ReplaceTraitOffer', trait, value: quickBuck }).project;
    expect(
      Object.keys(occurrence(project, lateHostId).acquisitionSites ?? {}).some((site) =>
        site.startsWith('traitGenerated:'),
      ),
    ).toBe(true);
    // Unbought, its source no longer produces the delivery: it goes with its generated pickup site.
    project = purchase(null);
    const retainedHost = occurrence(project, lateHostId);
    expect(
      retainedHost.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[key],
    ).toBeUndefined();
    expect(
      Object.keys(retainedHost.acquisitionSites ?? {}).some((site) =>
        site.startsWith('traitGenerated:'),
      ),
    ).toBe(false);

    const settled = collectTestRequiredItems(purchase(2));
    const earlyHost = occurrence(settled, 'surface-o-combat01');
    expect(earlyHost.roomActions.order).toContainEqual(
      expect.objectContaining({ siteKey: 'hermesShrineDelivery', entryKey: key }),
    );
    expect(earlyHost.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[key]).toEqual({
      offer: { rewardType: 'ShopHermesUpgrade' },
      traitOffersByAcquisitionRole: { hermes: null },
      dispositionByAcquisitionRole: { hermes: { kind: 'normal' } },
    });
    const formerHost = occurrence(settled, lateHostId);
    expect(formerHost.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[key]).toBeUndefined();
    expect(
      Object.keys(formerHost.acquisitionSites ?? {}).some((site) =>
        site.startsWith('traitGenerated:'),
      ),
    ).toBe(false);
  });
  it('automatically restores legacy missing deliveries only during an edit', () => {
    const project = createSurfaceNOHermesShrineDeliveryCheckpoint({ placeDelayedDelivery: false });
    const before = evaluate(project);
    expect(before.project).toBe(project);
    const missing = before.evaluation.findings.find(
      (finding) => finding.code === 'hermesShrineDeliveryPlacementRequired',
    );
    expect(missing).toBeDefined();
    if (missing?.origin.kind !== 'acquisitionEntry') throw new Error('missing exact delivery');
    const phase = missing.evidence.encounterPhaseKey;
    const command: ProjectCommand = {
      kind: 'PlaceHermesShrineDelivery',
      entry: missing.origin,
      ...(typeof phase === 'string' ? { encounterPhaseKey: phase } : {}),
    };
    const settled = settleProjectEdit({ catalog, before, command, evaluate }).assembly;
    expect(
      settled.evaluation.findings.some(
        (finding) => finding.code === 'hermesShrineDeliveryPlacementRequired',
      ),
    ).toBe(false);
    expect(settleProjectEdit({ catalog, before: settled, command, evaluate }).assembly).toBe(
      settled,
    );
  });
});
