import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createBatchRewardStoreAddress,
  createBiomeAddress,
  createEchoKeepsakeReplayAddress,
  createHubDecisionAddress,
  createHubRoomAddress,
  createHubRunStateCheckpointAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createKeepsakeEquipResultAddress,
  createLocalVisitOrderAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRoomRunStateCheckpointAddress,
  createStartingRewardAddress,
  createTargetAddress,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import { beforeAll, describe, expect, it } from 'vitest';

import { createGoldenFGHIProject, goldenFBiome } from '@run-planner/test-fixtures/underworld';
import {
  createSurfaceNUnresolvedBossHermesDeliveryCheckpoint,
  loadSurfaceNProject,
  loadSurfaceNPartialHubProject,
  loadSurfaceNStoryBoardProject,
  loadSurfaceNOPQProject,
  nBiome,
  nLocalOccurrenceId,
  nOccurrenceId,
  nOccurrenceIds,
  nVisitSlotKeys,
} from '@run-planner/test-fixtures/surface';
import type { WorkspaceBiome } from '@planner/projections/structured-workspace/contracts/structure';
import { summarizeRewardOffer } from '@planner/projections/rewards/rewardOfferSummary';
import { presentRunState } from '@planner/projections/structured-workspace/presentation/run-state';
import { presentWorkspaceBiome } from '@planner/projections/structured-workspace/presentation/biome-presentation';
import { assembleWorkspaceBiomeSemantics } from '@planner/projections/structured-workspace/assembly/biome-semantic-assembly';
import {
  createWorkspaceProjectSourceIndex,
  type WorkspaceBiomeSource,
} from '@planner/projections/structured-workspace/source-index';
import type {
  WorkspaceOccurrenceWorkbenchNode,
  WorkspaceRailEntry,
} from '@planner/projections/structured-workspace/contracts/structure';
import { hubVisitActions } from '@run-planner/test-fixtures/shared';
import { galleryCases } from '@planner-test/support/gallery/cases';
import { buildGalleryProject } from '@planner-test/support/gallery/galleryCase';

let goldenProject: ReturnType<typeof createGoldenFGHIProject>;
let surfaceProject: ReturnType<typeof loadSurfaceNOPQProject>;
let directRewardBiome: ReturnType<typeof present>['presentation']['biome'];
let fieldsRewardBiome: ReturnType<typeof present>['presentation']['biome'];
let fixedRewardBiome: ReturnType<typeof present>['presentation']['biome'];

beforeAll(() => {
  goldenProject = createGoldenFGHIProject();
  surfaceProject = loadSurfaceNOPQProject();
});

beforeAll(() => {
  directRewardBiome = present(goldenProject, 'Underworld', 'F').presentation.biome;
  fieldsRewardBiome = present(goldenProject, 'Underworld', 'H').presentation.biome;
  fixedRewardBiome = present(surfaceProject, 'Surface', 'O').presentation.biome;
});

function biomeSource(
  project: ProjectDocument,
  routeKey: 'Surface' | 'Underworld',
  biomeKey: string,
): WorkspaceBiomeSource {
  const assembly = simulateProjectAssembly(catalog, project);
  const source = createWorkspaceProjectSourceIndex(catalog, project, assembly.evaluation, (phase) =>
    encounterPhaseSequenceStatusForProjectEvaluationAssembly(assembly, phase),
  ).route?.biomes.find((biome) => biome.plan.biomeKey === biomeKey);
  if (source === undefined) throw new Error(`${routeKey}/${biomeKey} source is missing`);
  return source;
}

function present(project: ProjectDocument, routeKey: 'Surface' | 'Underworld', biomeKey: string) {
  const assembly = assembleWorkspaceBiomeSemantics(
    catalog,
    biomeSource(project, routeKey, biomeKey),
  );
  return { assembly, presentation: presentWorkspaceBiome(catalog, assembly) };
}

function railShape(biome: WorkspaceBiome): readonly string[] {
  return biome.rail.map((entry) => {
    if (entry.kind === 'frontier') return `frontier:${entry.frontier.kind}`;
    if (entry.kind === 'hubGroup') return 'hub';
    return entry.node.kind === 'occurrenceWorkbench'
      ? `room:${entry.node.room.gameName}`
      : entry.node.kind;
  });
}

function hubRailEntry(rail: readonly WorkspaceRailEntry[]) {
  const entry = rail.find(
    (candidate): candidate is Extract<WorkspaceRailEntry, { readonly kind: 'hubGroup' }> =>
      candidate.kind === 'hubGroup',
  );
  if (entry === undefined) throw new Error('Hub rail entry is missing');
  return entry;
}

describe('structured workspace biome presentation', () => {
  it('retains the reached Gift Hammer child and its entry-bound focus destination', () => {
    const source = biomeSource(createGoldenFGHIProject(), 'Underworld', 'I');
    const address = createKeepsakeEquipResultAddress(
      createEchoKeepsakeReplayAddress(createBiomeAddress('Underworld', 'I')),
      'experimentalHammer',
    );
    const semantic = assembleWorkspaceBiomeSemantics(
      catalog,
      source,
      (candidate) => semanticAddressKey(candidate) === semanticAddressKey(address),
    );
    const presented = presentWorkspaceBiome(catalog, semantic);
    expect(presented.biome.echoKeepsakeReplay?.address).toEqual(address);
    expect(presented.focusDestinations.get(semanticAddressKey(address))).toMatchObject({
      ownerAddress: address,
      region: 'structure',
      nodeKey: presented.biome.entry?.key,
    });
  });

  it('retires ordinary outer-decision Run State launchers in favor of occurrence checkpoints', () => {
    const project = createGoldenFGHIProject();
    const biome = present(project, 'Underworld', 'F').presentation.biome;
    const decisionLaunchers = biome.nodes.flatMap((node) =>
      node.kind === 'ordinaryBatch' || node.kind === 'mixedBatch' || node.kind === 'takeoverBatch'
        ? node.runState === undefined
          ? []
          : [node.runState]
        : [],
    );

    expect(decisionLaunchers).toEqual([]);
    const occurrences = biome.nodes.filter(
      (node): node is WorkspaceOccurrenceWorkbenchNode =>
        node.kind === 'occurrenceWorkbench' && node.room.entered,
    );
    expect(occurrences.length).toBeGreaterThan(0);
    expect(
      occurrences.every(
        (node) =>
          node.room.runStateByTab.overview === node.room.runStateByTab.actions &&
          node.room.runStateByTab.overview?.owner.kind === 'roomRunStateCheckpoint' &&
          node.room.runStateByTab.overview.owner.checkpoint.kind === 'roomEntered',
      ),
    ).toBe(true);
  });

  it('keeps Run State on N outer decisions and binds the completed-Hub handoff to visible Preboss', () => {
    const project = loadSurfaceNProject();
    const biome = present(project, 'Surface', 'N').presentation.biome;
    const launchers = biome.nodes.flatMap((node) => {
      if (
        node.kind === 'hubDecision' ||
        node.kind === 'ordinaryBatch' ||
        node.kind === 'mixedBatch' ||
        node.kind === 'takeoverBatch'
      )
        return node.runState === undefined ? [] : [node.runState];
      if (node.kind === 'occurrenceWorkbench')
        return node.runState === undefined ? [] : [node.runState];
      return [];
    });
    expect(launchers.map((launcher) => launcher.title)).toEqual(['Hub', 'Preboss']);
    const source = biomeSource(project, 'Surface', 'N');
    const handoff = source.exitDecisions.find(
      (decision) => decision.source.kind === 'hubDecision' && decision.source.decisionKey === 'hub',
    );
    if (handoff === undefined) throw new Error('N Hub handoff owner missing');
    // The Hub's Run State is its on-entry snapshot, at the run's third room.
    const hubEntry = createHubRunStateCheckpointAddress(createHubRoomAddress(source.biome, 'hub'));
    const entered = source.runState(hubEntry);
    if (entered?.availability !== 'available') throw new Error('N Hub entry Run State missing');
    expect(entered.snapshot.counters.runDepthCache).toBe(3);
    expect(launchers[0]).toEqual({
      availability: 'available',
      owner: hubEntry,
      state: presentRunState(catalog, entered.snapshot, 'Before Ephyra Hub'),
      title: 'Hub',
    });
    expect(launchers.map((launcher) => semanticAddressKey(launcher.owner))).toEqual([
      semanticAddressKey(hubEntry),
      semanticAddressKey(createExitDecisionAddress(source.biome, handoff.source)),
    ]);
    const preboss = biome.nodes.find(
      (node) =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === nOccurrenceId('preboss'),
    );
    expect(preboss?.kind === 'occurrenceWorkbench' && preboss.runState?.title).toBe('Preboss');
    // The visible Preboss shop stage carries the shop fact for its rail icon.
    const prebossRail = biome.rail.find(
      (entry) => entry.kind === 'node' && entry.node.key === preboss?.key,
    );
    expect(prebossRail?.kind === 'node' && prebossRail.selectedTarget).toEqual({
      roomIcon: { kind: 'shop' },
      roomLabel: 'Preboss',
      roomRewards: [],
      shop: true,
    });
    const hub = biome.nodes.find((node) => node.kind === 'hubDecision');
    expect(hub?.kind === 'hubDecision' && hub.visits.some((visit) => 'runState' in visit)).toBe(
      false,
    );
    expect(
      biome.nodes
        .filter((node) => node.kind === 'occurrenceWorkbench')
        .every((node) => node.runState === undefined),
    ).toBe(false);
    expect(hub?.kind === 'hubDecision' && hub.visits.every((visit) => !('runState' in visit))).toBe(
      true,
    );
  });
  it('presents the Hub only after it is authored, then nests only authored visit workbenches', () => {
    const empty = createProjectDocument(catalog, {
      routeKey: 'Surface',
      configuredBiomeCount: 1,
      projectId: 'empty-n-presentation',
    });
    const emptyPresentation = present(empty, 'Surface', 'N');

    expect(emptyPresentation.assembly.progressionKind).toBe('hub');
    expect(railShape(emptyPresentation.presentation.biome)).toEqual([
      'room:N_Opening01',
      'frontier:exitDecision',
    ]);
    expect(emptyPresentation.presentation.biome.defaultInspectorDestination).toMatchObject({
      kind: 'frontier',
      frontierFocusKey: emptyPresentation.presentation.biome.frontier?.marker.focusKey,
    });

    const completeProject = loadSurfaceNProject();
    const completePresentation = present(completeProject, 'Surface', 'N');
    const biome = completePresentation.presentation.biome;
    const hub = hubRailEntry(biome.rail);

    expect(railShape(biome)).toEqual([
      'room:N_Opening01',
      'ordinaryBatch',
      'hub',
      'room:N_PreBoss01',
      'room:N_Boss01',
      'room:N_PostBoss01',
    ]);
    expect(
      biome.rail.some(
        (entry) =>
          entry.kind === 'node' &&
          (entry.node.kind === 'ordinaryBatch' ||
            entry.node.kind === 'mixedBatch' ||
            entry.node.kind === 'takeoverBatch') &&
          entry.node.owner.source.kind === 'hubDecision',
      ),
    ).toBe(false);
    expect(hub.visits.map((visit) => visit.node.room.occurrenceId)).toEqual(
      nVisitSlotKeys.map(nOccurrenceId),
    );
    expect(hub.visits.every((visit) => visit.node.inspectorPresentation === 'hubRoomLocal')).toBe(
      true,
    );
    const combat05 = hub.visits.find(
      (visit) => visit.node.room.occurrenceId === nOccurrenceId('combat05'),
    );
    if (combat05 === undefined) throw new Error('N Combat 05 Hub visit is missing');
    expect(combat05.sideVisits.map((side) => side.node.room.occurrenceId)).toEqual([
      nLocalOccurrenceId('combat05', 'sideDoor2'),
      nLocalOccurrenceId('combat05', 'sideDoor1'),
    ]);
    expect(combat05.sideVisits.map((side) => side.label)).toEqual(['Side 1', 'Side 2']);
    expect(combat05.sideVisits.map((side) => side.room.roomLabel)).toEqual([
      'S.Room 07',
      'S.Room 02',
    ]);

    const opening = biome.rail.find(
      (entry) =>
        entry.kind === 'node' &&
        entry.node.kind === 'occurrenceWorkbench' &&
        entry.node.room.gameName === 'N_Opening01',
    );
    const preHubDecision = biome.rail.find(
      (entry) =>
        entry.kind === 'node' &&
        (entry.node.kind === 'ordinaryBatch' || entry.node.kind === 'mixedBatch') &&
        entry.node.targets.some((target) => target.room.gameName === 'N_PreHub01'),
    );
    const preHubDecisionNode =
      preHubDecision?.kind === 'node' &&
      (preHubDecision.node.kind === 'ordinaryBatch' || preHubDecision.node.kind === 'mixedBatch')
        ? preHubDecision.node
        : undefined;
    const preHubSelectedTarget =
      preHubDecision?.kind === 'node' ? preHubDecision.selectedTarget : undefined;
    if (
      opening?.kind !== 'node' ||
      opening.node.kind !== 'occurrenceWorkbench' ||
      completeProject.route.loadout.startingReward === null ||
      preHubDecisionNode === undefined ||
      preHubSelectedTarget?.reward === undefined
    ) {
      throw new Error('N Opening and selected PreHub primary rewards are missing');
    }
    expect(opening.mainReward).toEqual({
      label: summarizeRewardOffer(catalog, completeProject.route.loadout.startingReward),
      offer: completeProject.route.loadout.startingReward,
    });
    const preHub = preHubDecisionNode.targets.find(
      (target) => target.room.gameName === 'N_PreHub01',
    );
    if (
      preHub?.room.roomLocal.kind !== 'incomingReward' ||
      preHub.room.roomLocal.control.offer === null
    ) {
      throw new Error('N PreHub incoming reward is missing');
    }
    expect(preHubSelectedTarget.reward).toEqual({
      label: summarizeRewardOffer(catalog, preHub.room.roomLocal.control.offer),
      offer: preHub.room.roomLocal.control.offer,
    });

    const firstVisit = hub.visits[0];
    if (
      firstVisit === undefined ||
      firstVisit.node.room.roomLocal.kind !== 'incomingReward' ||
      firstVisit.node.room.roomLocal.control.offer === null
    ) {
      throw new Error('first Hub visit is missing its Ephyra main reward');
    }
    const firstVisitModel = hub.node.visits.find(
      (visit) => visit.visitIndex === firstVisit.visitIndex,
    );
    const firstVisitSlot = hub.node.slots.find(
      (slot) => slot.hubSlotKey === firstVisitModel?.hubSlotKey,
    );
    const firstDoorReward =
      firstVisitSlot?.door?.offerRewardSurface.visibility === 'visible'
        ? firstVisitSlot.door.offerRewardSurface.rewards[0]
        : undefined;
    if (firstDoorReward?.offer === null || firstDoorReward?.offer === undefined) {
      throw new Error('first Hub visit has no slot-owned door reward');
    }
    expect(firstVisit.node.incomingDoor).toBe(firstVisitSlot?.door);
    expect(firstVisit.room.reward).toEqual({
      label: firstDoorReward.summary,
      offer: firstDoorReward.offer,
    });
    expect(
      completePresentation.presentation.focusDestinations.get(firstVisit.node.room.marker.focusKey),
    ).toMatchObject({
      inspectorSubject: { kind: 'node', nodeKey: firstVisit.node.key },
      selectedRailKey: firstVisit.marker.focusKey,
    });
  });

  it('keys a repeated side visit apart from its first visit', () => {
    // Changing the first visit to the room a later visit enters keeps both; the later one carries the finding.
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceLocalVisitOrder',
      order: createLocalVisitOrderAddress(nBiome, nOccurrenceId('combat05'), 'sideRooms'),
      occurrenceIds: [
        nLocalOccurrenceId('combat05', 'sideDoor1'),
        nLocalOccurrenceId('combat05', 'sideDoor1'),
      ],
    });
    const hub = hubRailEntry(present(project, 'Surface', 'N').presentation.biome.rail);
    const combat05 = hub.visits.find(
      (visit) => visit.node.room.occurrenceId === nOccurrenceId('combat05'),
    );
    if (combat05 === undefined) throw new Error('N Combat 05 Hub visit is missing');
    const keys = combat05.sideVisits.map((side) => side.key);

    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  it('uses the generated semantic rail policy for ordinary decisions and exact destinations', () => {
    const { assembly, presentation } = present(createGoldenFGHIProject(), 'Underworld', 'F');
    const decision = presentation.biome.nodes.find(
      (
        node,
      ): node is Extract<
        (typeof presentation.biome.nodes)[number],
        { readonly kind: 'ordinaryBatch' }
      > => node.kind === 'ordinaryBatch' && node.targets.length > 0,
    );
    if (decision === undefined) throw new Error('F ordinary decision is missing');
    const rail = presentation.biome.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.key === decision.key,
    );
    if (rail === undefined) throw new Error('F ordinary decision rail entry is missing');

    expect(assembly.progressionKind).toBe('generated');
    expect(rail.label).toBe('Decision 1');
    // Decision 1's doors repair on the Opening's Doors open row.
    const opening = presentation.biome.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.key === presentation.biome.entry?.key,
    );
    if (opening === undefined) throw new Error('F Opening rail entry is missing');
    const selectedTarget = decision.targets.find((target) => target.selected);
    if (selectedTarget === undefined) throw new Error('F selected continuation is missing');
    const selectedWorkbench = presentation.biome.nodes.find(
      (node) =>
        node.kind === 'occurrenceWorkbench' &&
        node.room.occurrenceId === selectedTarget.room.occurrenceId,
    );
    if (selectedWorkbench === undefined) throw new Error('F selected workbench is missing');
    expect(rail.focusMarker?.focusKey).toBe(selectedTarget.room.marker.focusKey);
    expect(presentation.focusDestinations.get(selectedTarget.room.marker.focusKey)).toMatchObject({
      inspectorSubject: { kind: 'node', nodeKey: selectedWorkbench.key },
      selectedRailKey: rail.marker.focusKey,
    });
    expect(presentation.focusDestinations.get(decision.selection.focusKey)).toMatchObject({
      inspectorSubject: { kind: 'node', nodeKey: decision.key },
      selectedRailKey: opening.marker.focusKey,
    });
  });

  it("marks a door finding on the stop whose room's Doors open row repairs it", () => {
    // Offering Zeus again at Decision 2's unselected door repeats its sibling's source.
    const repeated = applyProjectCommand(goldenProject, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenFBiome, createOccurrenceId('golden-f-b2-e2')),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    });
    const { presentation } = present(repeated, 'Underworld', 'F');
    const decisions = presentation.biome.rail.filter(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.kind === 'ordinaryBatch',
    );
    const [first, second] = decisions;
    if (first === undefined || second?.node.kind !== 'ordinaryBatch')
      throw new Error('F Decisions 1 and 2 are missing');
    const doorReward = second.node.targets.find(
      (target) => target.room.occurrenceId === createOccurrenceId('golden-f-b2-e2'),
    )?.door.offerRewardSurface.rewards[0];
    if (doorReward === undefined) throw new Error('F Decision 2 repeated door reward is missing');
    expect(doorReward.marker.findingCount).toBe(1);
    // Decision 2's doors leave Decision 1's room, so Decision 1 carries the mark.
    expect(first.marker.findingCount).toBe(1);
    expect(second.marker.findingCount).toBe(0);
    expect(presentation.focusDestinations.get(doorReward.marker.focusKey)).toMatchObject({
      inspectorSubject: { kind: 'node', nodeKey: second.node.key },
      roomTab: 'actions',
      timelineDoors: 'doorsOpen',
      selectedRailKey: first.marker.focusKey,
    });
    // That inspector opens on Decision 1's room.
    const firstRoom =
      first.node.kind === 'ordinaryBatch' ? first.node.selectedContinuation : undefined;
    const firstRoomNode = presentation.biome.nodes.find(
      (node) =>
        node.kind === 'occurrenceWorkbench' &&
        node.room.occurrenceId === firstRoom?.door.room.occurrenceId,
    );
    expect(presentation.biome.occurrenceStages).toContainEqual({
      outgoing: { kind: 'authoredDecision', decisionNodeKey: second.node.key },
      sourceOccurrenceNodeKey: firstRoomNode?.key,
    });
  });

  it('shows selected N Opening Chaos on its decision rail stop without a duplicate room stop', () => {
    const source = {
      kind: 'occurrence' as const,
      occurrenceId: nOccurrenceIds.opening,
    };
    const owner = createExitDecisionAddress(nBiome, source);
    const additional = createAdditionalExitAddress(nBiome, source.occurrenceId, 'chaos');
    const chaosOccurrenceId = createOccurrenceId('presentation-n-opening-chaos');
    let project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision: owner,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: chaosOccurrenceId,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(nBiome, source),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });

    const biome = present(project, 'Surface', 'N').presentation.biome;
    const decision = biome.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' &&
        (entry.node.kind === 'ordinaryBatch' || entry.node.kind === 'mixedBatch') &&
        semanticAddressKey(entry.node.owner) === semanticAddressKey(owner),
    );
    if (decision === undefined) throw new Error('N Opening decision rail entry is missing');

    // The selected Chaos detour's normal siblings are unauthored, so the batch
    // advertises no continuation, yet the rail stop still shows and opens Chaos.
    expect(decision.focusMarker.address).toEqual(
      createOccurrenceAddress(nBiome, chaosOccurrenceId),
    );
    expect(decision.selectedTarget?.roomIcon).toEqual({ kind: 'chaos' });
    expect(
      (decision.node.kind === 'ordinaryBatch' || decision.node.kind === 'mixedBatch') &&
        decision.node.chaos?.selected,
    ).toBe(true);
    expect(
      biome.rail.filter(
        (entry) =>
          entry.kind === 'node' &&
          entry.node.kind === 'occurrenceWorkbench' &&
          entry.node.room.occurrenceId === chaosOccurrenceId,
      ),
    ).toHaveLength(0);
  });

  it('labels a takeover-selected Chaos room instead of presenting a false Preboss stop', () => {
    const base = createGoldenFGHIProject();
    const plan = base.route.biomes.find((biome) => biome.biomeKey === 'F');
    if (plan?.topology === null || plan === undefined) {
      throw new Error('complete F topology fixture is missing');
    }
    const occurrenceById = new Map(
      plan.topology.occurrences.map((occurrence) => [occurrence.occurrenceId, occurrence] as const),
    );
    const takeover = plan.topology.decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.normal.targets.length > 0 &&
        decision.normal.targets.every((target) => {
          const occurrence = occurrenceById.get(target.occurrenceId);
          return (
            occurrence !== undefined && catalog.rooms.byKey[occurrence.gameName]?.kind === 'Preboss'
          );
        }),
    );
    if (takeover?.kind !== 'exit' || takeover.source.kind !== 'occurrence') {
      throw new Error('complete F takeover decision is missing');
    }
    const biome = createBiomeAddress('Underworld', 'F');
    const additional = createAdditionalExitAddress(biome, takeover.source.occurrenceId, 'chaos');
    const chaosOccurrenceId = createOccurrenceId('presentation-f-preboss-chaos');
    let project = applyProjectCommand(base, catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: chaosOccurrenceId,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(biome, takeover.source),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });

    const presented = present(project, 'Underworld', 'F').presentation.biome;
    const rail = presented.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' &&
        entry.node.kind === 'takeoverBatch' &&
        semanticAddressKey(entry.node.owner) ===
          semanticAddressKey(createExitDecisionAddress(biome, takeover.source)),
    );
    if (rail === undefined || rail.node.kind !== 'takeoverBatch') {
      throw new Error('selected F takeover rail entry is missing');
    }
    expect(rail.node.chaos?.selected).toBe(true);
    expect(rail.label).toBe(rail.node.chaos?.door.room.label);
    expect(rail.label).toMatch(/^Chaos/);
  });

  it("shows a takeover's selected Shop on the rail while a peer door's reward is unresolved", () => {
    const project = structuredClone(createGoldenFGHIProject()) as ProjectDocument;
    const plan = project.route.biomes.find((biome) => biome.biomeKey === 'F');
    const freePeer = plan?.topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === createOccurrenceId('golden-f-preboss-free'),
    );
    if (freePeer === undefined || !('reward' in freePeer.state)) {
      throw new Error('F Preboss free-reward peer is missing');
    }
    (freePeer.state as { reward: unknown }).reward = null;

    const rail = present(project, 'Underworld', 'F').presentation.biome.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.kind === 'takeoverBatch',
    );
    if (rail === undefined || rail.node.kind !== 'takeoverBatch') {
      throw new Error('F takeover rail entry is missing');
    }
    const selected = rail.node.targets.filter((target) => target.selected);
    expect(selected.map((target) => target.room.roomLocal.kind)).toEqual(['shop']);
    expect(rail.node.selectedContinuation).toBeUndefined();
    expect(rail.selectedTarget?.roomLabel).toBe(selected[0]?.room.label);
    expect(rail.selectedTarget?.shop).toBe(true);
  });

  it('shows a selected door on the rail while a sibling target is missing', () => {
    const startId = createOccurrenceId('presentation-rail-start');
    const hostId = createOccurrenceId('presentation-rail-host');
    const doorId = createOccurrenceId('presentation-rail-door');
    const startOwner = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: startId,
    });
    const hostOwner = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: hostId,
    });
    let project = createProjectDocument(catalog, {
      routeKey: 'Underworld',
      configuredBiomeCount: 1,
      projectId: 'presentation-rail-missing-sibling',
    });
    project = applyProjectCommand(project, catalog, {
      biome: goldenFBiome,
      gameName: 'F_Opening01',
      kind: 'CreateStart',
      occurrenceId: startId,
    });
    for (const [owner, occurrenceId, gameName] of [
      [startOwner, hostId, 'F_Combat02'],
      [hostOwner, doorId, 'F_Combat01'],
    ] as const) {
      project = applyProjectCommand(project, catalog, { decision: owner, kind: 'CreateBatch' });
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceBatchRewardStore',
        rewardStore: createBatchRewardStoreAddress(goldenFBiome, owner.source),
        storeKey: 'RunProgress',
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'CreateTarget',
        target: createTargetAddress(goldenFBiome, owner.source, 'exit1'),
        occurrenceId,
        gameName,
      });
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(goldenFBiome, occurrenceId),
        value: { rewardType: 'MaxHealthDrop' },
      });
    }

    const rail = present(project, 'Underworld', 'F').presentation.biome.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' &&
        entry.node.kind !== 'occurrenceWorkbench' &&
        entry.node.kind !== 'hubDecision' &&
        semanticAddressKey(entry.node.owner) === semanticAddressKey(hostOwner),
    );
    if (
      rail === undefined ||
      (rail.node.kind !== 'ordinaryBatch' &&
        rail.node.kind !== 'mixedBatch' &&
        rail.node.kind !== 'takeoverBatch')
    ) {
      throw new Error('the host decision rail entry is missing');
    }
    expect(rail.node.missingTargets.length).toBeGreaterThan(0);
    expect(rail.node.targets.map((target) => target.selected)).toEqual([true]);
    expect(rail.node.selectedContinuation).toBeUndefined();
    expect(rail.selectedTarget?.roomLabel).toBe(rail.node.targets[0]?.room.label);
  });

  it('progressively presents one selected room and its direct reward token', () => {
    const direct = directRewardBiome;
    const directDecision = direct.nodes.find(
      (node): node is Extract<(typeof direct.nodes)[number], { readonly kind: 'ordinaryBatch' }> =>
        node.kind === 'ordinaryBatch' &&
        node.targets.some(
          (target) => target.selected && target.room.roomLocal.kind === 'incomingReward',
        ),
    );
    if (directDecision === undefined) throw new Error('F direct-reward decision is missing');
    const directTarget = directDecision.targets.find(
      (target) => target.selected && target.room.roomLocal.kind === 'incomingReward',
    );
    if (
      directTarget === undefined ||
      directTarget.room.roomLocal.kind !== 'incomingReward' ||
      directTarget.room.roomLocal.control.offer === null
    ) {
      throw new Error('F direct selected target is missing');
    }
    const directRail = direct.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.key === directDecision.key,
    );
    if (directRail === undefined) throw new Error('F direct decision rail entry is missing');
    expect(directTarget.room.gameName).toBe('F_Combat02');
    expect(directRail.selectedTarget).toMatchObject({
      roomIcon: { kind: 'combat', biomeKey: 'F' },
      // A room sharing its icon carries its number beside it.
      roomNumber: '02',
      roomLabel: directTarget.room.label,
      roomRewards: [directTarget.room.roomLocal.control.offer],
      reward: {
        label: summarizeRewardOffer(catalog, directTarget.room.roomLocal.control.offer),
        offer: directTarget.room.roomLocal.control.offer,
      },
    });

    const fields = fieldsRewardBiome;
    const fieldsDecision = fields.nodes.find(
      (node): node is Extract<(typeof fields.nodes)[number], { readonly kind: 'ordinaryBatch' }> =>
        node.kind === 'ordinaryBatch' &&
        node.targets.some((target) => target.selected && target.room.roomLocal.kind === 'fields'),
    );
    if (fieldsDecision === undefined) throw new Error('H Fields decision is missing');
    const fieldsTarget = fieldsDecision.targets.find(
      (target) => target.selected && target.room.roomLocal.kind === 'fields',
    );
    if (fieldsTarget === undefined) throw new Error('H selected Fields target is missing');
    const fieldsRail = fields.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.key === fieldsDecision.key,
    );
    if (fieldsRail === undefined) throw new Error('H Fields decision rail entry is missing');
    // The rail keeps every cage reward, in cage order.
    expect(fieldsRail.selectedTarget).toMatchObject({
      roomIcon: { kind: 'combat', biomeKey: 'H' },
      roomLabel: fieldsTarget.room.label,
      roomRewards: fieldsTarget.door.offerRewardSurface.rewards.map((reward) => reward.offer),
    });
    expect(fieldsRail.selectedTarget?.roomRewards.length).toBeGreaterThan(1);

    const fixed = fixedRewardBiome;
    const fixedDecision = fixed.nodes.find(
      (node): node is Extract<(typeof fixed.nodes)[number], { readonly kind: 'ordinaryBatch' }> =>
        node.kind === 'ordinaryBatch' &&
        node.targets.some((target) => target.selected && target.room.roomLocal.kind === 'fixed'),
    );
    if (fixedDecision === undefined) throw new Error('O fixed-reward decision is missing');
    const fixedTarget = fixedDecision.targets.find(
      (target) => target.selected && target.room.roomLocal.kind === 'fixed',
    );
    if (fixedTarget === undefined || fixedTarget.room.roomLocal.kind !== 'fixed') {
      throw new Error('O fixed selected target is missing');
    }
    const fixedRail = fixed.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.key === fixedDecision.key,
    );
    if (fixedRail === undefined) throw new Error('O fixed decision rail entry is missing');
    expect(fixedRail.selectedTarget).toEqual({
      preview: { kind: 'rewards', hiddenInGame: false },
      roomIcon: { kind: 'combat', biomeKey: 'O' },
      roomLabel: fixedTarget.room.label,
      roomRewards: [fixedTarget.room.roomLocal.offer],
      reward: {
        label: fixedTarget.room.roomLocal.summary,
        offer: fixedTarget.room.roomLocal.offer,
      },
    });
  });

  it("numbers reached rail stops by the engine snapshot's run depth and leaves unreached stops bare", () => {
    const source = biomeSource(goldenProject, 'Underworld', 'F');
    const biome = presentWorkspaceBiome(
      catalog,
      assembleWorkspaceBiomeSemantics(catalog, source),
    ).biome;
    const enteredDepth = (room: WorkspaceOccurrenceWorkbenchNode['room']) => {
      const entered = source.runState(
        createRoomRunStateCheckpointAddress(room.address, { kind: 'roomEntered' }),
      );
      return entered?.availability === 'available'
        ? entered.snapshot.counters.runDepthCache
        : undefined;
    };
    const roomStops = biome.rail.flatMap((entry) =>
      entry.kind === 'node' && entry.node.kind === 'occurrenceWorkbench'
        ? [{ depth: entry.runDepth, room: entry.node.room }]
        : [],
    );
    expect(roomStops.length).toBeGreaterThan(0);
    for (const stop of roomStops) {
      expect(stop.depth).toBeDefined();
      expect(stop.depth).toBe(enteredDepth(stop.room));
    }

    // Without a starting reward the route is blocked before its first room.
    const start = createOccurrenceId('unreached-f-start');
    const unreached = applyProjectCommand(
      createProjectDocument(catalog, {
        projectId: 'unreached-f',
        routeKey: 'Underworld',
        configuredBiomeCount: 1,
      }),
      catalog,
      {
        kind: 'CreateStart',
        biome: createBiomeAddress('Underworld', 'F'),
        occurrenceId: start,
        gameName: 'F_Opening01',
      },
    );
    const blocked = present(unreached, 'Underworld', 'F').presentation.biome;
    const blockedStops = blocked.rail.filter((entry) => entry.kind === 'node');
    expect(blockedStops.length).toBeGreaterThan(0);
    for (const entry of blockedStops) expect(entry).not.toHaveProperty('runDepth');
    const reached = applyProjectCommand(unreached, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    expect(
      present(reached, 'Underworld', 'F').presentation.biome.rail.some(
        (entry) => entry.kind === 'node' && entry.runDepth !== undefined,
      ),
    ).toBe(true);
  });

  it('does not present a Clockwork Goal room dormant concrete reward on the rail', () => {
    const biome = present(createGoldenFGHIProject(), 'Underworld', 'I').presentation.biome;
    const goalDecision = biome.nodes.find(
      (node): node is Extract<(typeof biome.nodes)[number], { readonly kind: 'ordinaryBatch' }> =>
        node.kind === 'ordinaryBatch' &&
        node.targets.length === 1 &&
        node.targets[0]?.selected === true &&
        node.targets[0].clockworkReward === 'goal',
    );
    if (goalDecision === undefined) {
      throw new Error('I one-room Clockwork Goal decision is missing');
    }
    const goalTarget = goalDecision.targets[0];
    if (goalTarget?.room.roomLocal.kind !== 'incomingReward') {
      throw new Error('I Clockwork Goal target lost its dormant counted reward control');
    }
    const rail = biome.rail.find(
      (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
        entry.kind === 'node' && entry.node.key === goalDecision.key,
    );
    if (rail === undefined) throw new Error('I Clockwork Goal decision rail entry is missing');

    expect(goalTarget.room.roomLocal.control.offer).toBeNull();
    // The door names the goal and its countdown instead of an editable reward.
    expect(
      goalTarget.door.offerRewardSurface.rewards.map(
        ({ clockworkGoalsRemaining, control, summary }) => ({
          clockworkGoalsRemaining,
          control,
          summary,
        }),
      ),
    ).toEqual([{ clockworkGoalsRemaining: 5, control: undefined, summary: 'Clockwork Goal' }]);
    expect(goalDecision.missingTargets).toEqual([]);
    expect(rail.selectedTarget).toMatchObject({
      preview: { kind: 'countdown', remaining: 5 },
      roomIcon: { kind: 'combat', biomeKey: 'I' },
      roomLabel: goalTarget.room.label,
      roomRewards: [],
    });
    expect(rail.selectedTarget).not.toHaveProperty('reward');
    // Each Goal door on the rail previews the countdown its batch shows.
    expect(
      biome.rail.flatMap((entry) =>
        entry.kind === 'node' && entry.selectedTarget !== undefined
          ? [
              [
                entry.selectedTarget.roomLabel,
                entry.selectedTarget.preview?.kind === 'countdown'
                  ? entry.selectedTarget.preview.remaining
                  : undefined,
              ],
            ]
          : [],
      ),
    ).toEqual([
      ['Combat 01', 5],
      ['Combat 03', 4],
      ['Combat 05', 3],
      ['Combat 06', 2],
      ['Combat 09', 1],
      ['Preboss', 0],
    ]);
    // Every Goal door in the biome, selected or not, carries its batch's countdown.
    expect(
      biome.nodes.flatMap((node) =>
        node.kind === 'ordinaryBatch' || node.kind === 'mixedBatch'
          ? node.targets.flatMap((target) =>
              target.door.offerRewardSurface.rewards.flatMap((reward) =>
                reward.clockworkGoalsRemaining === undefined
                  ? []
                  : [[target.room.label, reward.clockworkGoalsRemaining]],
              ),
            )
          : [],
      ),
    ).toEqual([
      ['Combat 01', 5],
      ['Combat 03', 4],
      ['Combat 05', 3],
      ['Combat 06', 2],
      ['Combat 09', 1],
    ]);
  });

  it('presents every generated biome as entry, numbered decision stops, and bounded Preboss', () => {
    const underworld = createGoldenFGHIProject();
    const surface = loadSurfaceNOPQProject();
    const expected = {
      F: {
        decisions: 10,
        entry: 'Entrance',
        linked: ['Boss', 'Postboss'],
        preboss: true,
        project: underworld,
        route: 'Underworld',
      },
      G: {
        decisions: 7,
        entry: 'Entrance',
        linked: ['Boss', 'Postboss'],
        preboss: true,
        project: underworld,
        route: 'Underworld',
      },
      H: {
        decisions: 4,
        entry: 'Entrance',
        linked: ['Boss', 'Postboss'],
        preboss: true,
        project: underworld,
        route: 'Underworld',
      },
      I: {
        decisions: 6,
        entry: 'Entrance',
        linked: ['Boss'],
        preboss: false,
        project: underworld,
        route: 'Underworld',
      },
      O: {
        decisions: 6,
        entry: 'Entrance',
        linked: ['Boss', 'Postboss'],
        preboss: true,
        project: surface,
        route: 'Surface',
      },
      P: {
        decisions: 8,
        entry: 'Entrance',
        linked: ['Boss', 'Postboss'],
        preboss: true,
        project: surface,
        route: 'Surface',
      },
      Q: {
        decisions: 6,
        entry: 'Entrance',
        linked: ['Boss'],
        preboss: true,
        project: surface,
        route: 'Surface',
      },
    } as const;

    for (const [biomeKey, contract] of Object.entries(expected)) {
      const biome = present(contract.project, contract.route, biomeKey).presentation.biome;
      const entries = biome.rail.filter(
        (entry): entry is Extract<WorkspaceRailEntry, { readonly kind: 'node' }> =>
          entry.kind === 'node',
      );
      expect(entries.map((entry) => entry.label)).toEqual([
        contract.entry,
        ...Array.from({ length: contract.decisions }, (_, index) => `Decision ${index + 1}`),
        ...(contract.preboss ? ['Preboss'] : []),
        ...contract.linked,
      ]);
      // The linked rooms are the only room stops past the entry, each in its rail style.
      expect(
        entries.flatMap((entry) =>
          entry.node.kind === 'occurrenceWorkbench' && entry.node.key !== biome.entry?.key
            ? [entry.railStyle]
            : [],
        ),
      ).toEqual(contract.linked.map((label) => (label === 'Boss' ? 'boss' : 'postboss')));
      if (biomeKey === 'F') expect(entries[0]?.roomLabel).toBe('Opening 01');
      if (biomeKey === 'G') expect(entries[0]?.roomLabel).toBe('Intro');
    }
  });

  it('keeps Preboss assessed when an unresolved fixed Boss delivery blocks Postboss', () => {
    const project = createSurfaceNUnresolvedBossHermesDeliveryCheckpoint();
    const source = biomeSource(project, 'Surface', 'N');
    const biome = present(project, 'Surface', 'N').presentation.biome;
    const preboss = biome.rail.find((entry) => entry.kind === 'node' && entry.label === 'Preboss');
    expect(preboss?.marker.assessment).toBe('assessed');
    expect(
      source.isAssessed(
        createOccurrenceAddress(nBiome, createOccurrenceId(`${nOccurrenceIds.preboss}:boss`)),
      ),
    ).toBe(true);
    expect(
      source.isAssessed(
        createOccurrenceAddress(nBiome, createOccurrenceId(`${nOccurrenceIds.preboss}:postboss`)),
      ),
    ).toBe(false);
  });

  it('does not project completion landmarks before the Preboss is selected', () => {
    const empty = createProjectDocument(catalog, {
      routeKey: 'Underworld',
      configuredBiomeCount: 1,
      projectId: 'presentation-completion-outline',
    });
    const biome = present(empty, 'Underworld', 'F').presentation.biome;

    expect(railShape(biome)).toEqual(['frontier:start']);
  });

  it('presents a Hub story visit with its NPC like a decision story room', () => {
    const hub = hubRailEntry(
      present(loadSurfaceNStoryBoardProject(), 'Surface', 'N').presentation.biome.rail,
    );
    const medea = hub.visits.find((visit) => visit.node.room.gameName === 'N_Story01');
    const circe = fixedRewardBiome.rail.find(
      (entry) =>
        entry.kind === 'node' &&
        entry.node.kind !== 'occurrenceWorkbench' &&
        entry.selectedTarget?.roomIcon.kind === 'story',
    );
    if (medea === undefined || circe?.kind !== 'node' || circe.selectedTarget === undefined) {
      throw new Error('story rooms are missing from the rail');
    }

    expect(medea.label).toBe(`Visit ${medea.visitIndex}`);
    expect(medea.room).toMatchObject({
      roomIcon: { kind: 'story', npcKey: 'Medea' },
      roomLabel: 'Medea',
      reward: { label: 'Story' },
    });
    expect(circe.selectedTarget).toMatchObject({
      roomIcon: { kind: 'story', npcKey: 'Circe' },
      roomLabel: 'Circe',
      reward: { label: 'Story' },
    });
  });

  it('reprojects only authored Hub visit children after replacement and truncation', () => {
    const initial = loadSurfaceNPartialHubProject();
    const labels = (project: ProjectDocument) =>
      hubRailEntry(present(project, 'Surface', 'N').presentation.biome.rail).visits.map(
        (visit) => `${visit.label} · ${visit.room.roomLabel}`,
      );

    expect(labels(initial)).toEqual([
      'Visit 1 · Combat 05',
      'Visit 2 · Satyr Champion',
      'Visit 3 · Combat 02',
    ]);
    const replaced = applyProjectCommand(initial, catalog, {
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions([nVisitSlotKeys[0], 'combat10', nVisitSlotKeys[2]]),
      kind: 'ReplaceHubActionOrder',
    });
    expect(labels(replaced)).toEqual([
      'Visit 1 · Combat 05',
      'Visit 2 · Combat 10',
      'Visit 3 · Combat 02',
    ]);
    const truncated = applyProjectCommand(replaced, catalog, {
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(nVisitSlotKeys.slice(0, 1)),
      kind: 'ReplaceHubActionOrder',
    });
    expect(labels(truncated)).toEqual(['Visit 1 · Combat 05']);
  });

  it('advertises the continuation only when every door is ready and one is selected', () => {
    const startId = createOccurrenceId('presentation-continuation-start');
    const combatId = createOccurrenceId('presentation-continuation-combat');
    const startOwner = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: startId,
    });
    const combatOwner = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: combatId,
    });
    let project = createProjectDocument(catalog, {
      routeKey: 'Underworld',
      configuredBiomeCount: 1,
      projectId: 'presentation-continuation',
    });
    project = applyProjectCommand(project, catalog, {
      biome: goldenFBiome,
      gameName: 'F_Opening01',
      kind: 'CreateStart',
      occurrenceId: startId,
    });
    project = applyProjectCommand(project, catalog, { decision: startOwner, kind: 'CreateBatch' });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenFBiome, startOwner.source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(goldenFBiome, startOwner.source, 'exit1'),
      occurrenceId: combatId,
      gameName: 'F_Combat02',
    });

    const batchAt = (candidate: ProjectDocument, owner: typeof startOwner) => {
      const node = present(candidate, 'Underworld', 'F').presentation.biome.nodes.find(
        (entry) =>
          (entry.kind === 'ordinaryBatch' ||
            entry.kind === 'mixedBatch' ||
            entry.kind === 'takeoverBatch') &&
          semanticAddressKey(entry.owner) === semanticAddressKey(owner),
      );
      if (
        node === undefined ||
        (node.kind !== 'ordinaryBatch' &&
          node.kind !== 'mixedBatch' &&
          node.kind !== 'takeoverBatch')
      )
        throw new Error('the continuation batch is missing');
      return node;
    };

    // A complete single-door batch stays unadvertised while its one reward
    // identity is unresolved.
    const unresolvedReward = batchAt(project, startOwner);
    expect(unresolvedReward.missingTargets).toEqual([]);
    expect(unresolvedReward.targets.map((target) => target.selected)).toEqual([true]);
    expect(unresolvedReward.selectedContinuation).toBeUndefined();

    // Resolving it advertises the derived single door without any click.
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenFBiome, combatId),
      value: { rewardType: 'MaxHealthDrop' },
    });
    const derived = batchAt(project, startOwner);
    expect(derived.selectedContinuation?.marker).toBe(derived.targets[0]?.door.room.marker);

    // A lone authored door on the two-exit host is derived-selected, but its
    // sibling slot is still missing: no continuation.
    project = applyProjectCommand(project, catalog, { decision: combatOwner, kind: 'CreateBatch' });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenFBiome, combatOwner.source),
      storeKey: 'RunProgress',
    });
    const firstDoorId = createOccurrenceId('presentation-continuation-first-door');
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(goldenFBiome, combatOwner.source, 'exit1'),
      occurrenceId: firstDoorId,
      gameName: 'F_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenFBiome, firstDoorId),
      value: { rewardType: 'MaxHealthDrop' },
    });
    const loneDoor = batchAt(project, combatOwner);
    expect(loneDoor.targets.map((target) => target.selected)).toEqual([true]);
    expect(loneDoor.missingTargets.length).toBeGreaterThan(0);
    expect(loneDoor.selectedContinuation).toBeUndefined();

    // Authoring the sibling with a resolved reward completes the batch; the
    // continuation then follows the actual selection.
    const secondDoorId = createOccurrenceId('presentation-continuation-second-door');
    const secondExitKey = loneDoor.missingTargets[0]!.exitKey;
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(goldenFBiome, combatOwner.source, secondExitKey),
      occurrenceId: secondDoorId,
      gameName: 'F_Combat03',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenFBiome, secondDoorId),
      value: { rewardType: 'MaxHealthDrop' },
    });
    const complete = batchAt(project, combatOwner);
    expect(complete.missingTargets).toEqual([]);
    if (!complete.targets.some((target) => target.selected)) {
      expect(complete.selectedContinuation).toBeUndefined();
      project = applyProjectCommand(project, catalog, {
        kind: 'SetExitSelection',
        selection: createExitSelectionAddress(goldenFBiome, combatOwner.source),
        value: { kind: 'normal', exitKey: 'exit1' },
      });
    }
    const selected = batchAt(project, combatOwner);
    expect(selected.selectedContinuation?.marker).toBe(
      selected.targets.find((target) => target.selected)?.door.room.marker,
    );
  });
});

describe("rooms past the walk's stop", () => {
  function galleryProject(id: string): ProjectDocument {
    const entry = galleryCases.find((candidate) => candidate.id === id);
    if (entry === undefined) throw new Error(`No gallery case ${id}`);
    return buildGalleryProject(entry);
  }
  // Each rail stop as its room (or `hub`) and whether it waits past the stop.
  const railRooms = (biome: WorkspaceBiome): readonly (readonly [string, boolean])[] =>
    biome.rail.flatMap((entry): (readonly [string, boolean])[] => {
      if (entry.kind === 'node') {
        const address = entry.focusMarker.address;
        return [
          [address.kind === 'occurrence' ? address.occurrenceId : '', entry.notReached === true],
        ];
      }
      if (entry.kind !== 'hubGroup') return [];
      return [
        ['hub', entry.notReached === true],
        ...entry.visits.flatMap((visit): (readonly [string, boolean])[] => [
          [visit.node.room.occurrenceId, visit.notReached === true],
          ...visit.sideVisits.map((side): readonly [string, boolean] => [
            side.node.room.occurrenceId,
            side.notReached === true,
          ]),
        ]),
      ];
    });
  const notReachedRooms = (biome: WorkspaceBiome) =>
    railRooms(biome).flatMap(([room, notReached]) => (notReached ? [room] : []));

  it('marks only the rooms the walk never entered, from the stopped room on', () => {
    const project = galleryProject('progressive-stop-at-entry');
    const f = present(project, 'Underworld', 'F').presentation.biome;
    // The room stopped in its Overview was entered; the rooms after it were not.
    expect(notReachedRooms(f)).not.toContain('golden-f-start');
    expect(notReachedRooms(f)).not.toContain('golden-f-b1-e1');
    expect(notReachedRooms(f)).toContain('golden-f-b2-e1');
    expect(f.notReached).toBeUndefined();
    const stopped = f.nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === 'golden-f-b1-e1',
    );
    expect(stopped?.kind === 'occurrenceWorkbench' && stopped.room.notReached).toBeFalsy();
    expect(
      f.rail.flatMap((stop) =>
        stop.kind === 'node' && stop.railStyle !== undefined
          ? [[stop.railStyle, stop.notReached]]
          : [],
      ),
    ).toEqual([
      ['boss', true],
      ['postboss', true],
    ]);
    // A later biome is never started: every room in it waits.
    const g = present(project, 'Underworld', 'G').presentation.biome;
    expect(g.notReached).toBe(true);
    expect(railRooms(g).every(([, notReached]) => notReached)).toBe(true);
  });

  it('does not count a room offered behind the stopped doors as reached', () => {
    const f = present(galleryProject('progressive-stop-door-offer'), 'Underworld', 'F').presentation
      .biome;
    expect(notReachedRooms(f)).not.toContain('golden-f-start');
    expect(notReachedRooms(f)).toContain('golden-f-b1-e1');
  });

  it('keeps a reached Hub and its stopped visit, and waits every later visit and side room', () => {
    const n = present(galleryProject('progressive-stop-ephyra'), 'Surface', 'N').presentation.biome;
    const waiting = notReachedRooms(n);
    expect(waiting).not.toContain('hub');
    expect(waiting).not.toContain('surface-n-combat05');
    expect(waiting).toEqual(
      expect.arrayContaining([
        'surface-n-combat05-sideDoor1',
        'surface-n-combat05-sideDoor2',
        'surface-n-miniBoss01',
        'surface-n-preboss',
      ]),
    );
  });

  it('marks nothing where the walk completes the biome', () => {
    expect(notReachedRooms(directRewardBiome)).toEqual([]);
    expect(directRewardBiome.notReached).toBeUndefined();
  });
});
