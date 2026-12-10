import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createPostbossKeepsakeSelectionAddress,
  createRouteAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { describe, expect, it } from 'vitest';
import { loadSurfaceNOPQProject } from '@run-planner/test-fixtures/surface';
import { goldenFBiome, loadUnderworldFGProject } from '@run-planner/test-fixtures/underworld';
import { authorLegalTraitOffers } from '@run-planner/test-fixtures/shared';
import { createOpenTestApplication } from '@planner-test/fixtures/renderPlanner';
import { authoredProjectReplaced } from '@planner/state/projectWorkspaceSlice';
import { findingLocation } from '@planner/projections/evaluationProjection';

describe('rail room findings', () => {
  it("marks the Boss stop with its unchosen Judgment's finding", () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Surface'),
      arcanaKeys: ['CastCount'],
    });
    const application = createOpenTestApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    const biome = application
      .selectStructuredWorkspace(application.store.getState())
      ?.route.biomes.find((candidate) => candidate.biomeKey === 'N');
    const stop = biome?.rail.find((entry) => entry.kind === 'node' && entry.railStyle === 'boss');
    const boss = stop?.kind === 'node' ? stop.node : undefined;
    if (stop?.kind !== 'node' || boss?.kind !== 'occurrenceWorkbench')
      throw new Error('N Boss stop is missing');
    if (boss.room.judgment === undefined) throw new Error('N Boss Judgment is missing');
    // The finding belongs to the Judgment, a room-local owner, not to the room itself.
    expect(boss.room.judgment.marker.findingCount).toBe(1);
    expect(boss.marker.findingCount).toBe(0);
    expect(stop.label).toBe('Boss');
    expect(stop.marker.findingCount).toBe(1);
    expect(stop.marker.focusKey).toBe(boss.marker.focusKey);
    // A click opens the Judgment, the Boss's first choice.
    expect(stop.focusMarker.focusKey).toBe(boss.room.judgment.marker.focusKey);
  });

  it("navigates the Boss's Judgment finding to the Boss stop and names the Boss room", () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Surface'),
      arcanaKeys: ['CastCount'],
    });
    const application = createOpenTestApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    const workspace = application.selectStructuredWorkspace(application.store.getState());
    const biome = workspace?.route.biomes.find((candidate) => candidate.biomeKey === 'N');
    const stop = biome?.rail.find((entry) => entry.kind === 'node' && entry.railStyle === 'boss');
    const boss = stop?.kind === 'node' ? stop.node : undefined;
    if (workspace === undefined || stop === undefined || boss?.kind !== 'occurrenceWorkbench')
      throw new Error('N Boss stop is missing');
    const judgment = boss.room.judgment;
    if (judgment === undefined) throw new Error('N Boss Judgment is missing');
    const destination = workspace.focusByOwner.get(judgment.marker.focusKey);

    expect(destination?.inspectorSubject).toEqual({ kind: 'node', nodeKey: boss.key });
    expect(destination?.selectedRailKey).toBe(stop.marker.focusKey);
    expect(findingLocation(catalog, judgment.marker.address, destination, workspace.route)).toEqual(
      {
        kind: 'room',
        biomeKey: 'N',
        biomeLabel: 'Ephyra',
        depth: boss.room.runDepth,
        room: { icon: boss.room.roomIcon, label: boss.room.label },
      },
    );
  });

  it("marks the Postboss stop with its keepsake's unchosen equip result", () => {
    const postboss = createOccurrenceAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
    );
    const project = applyProjectCommand(
      authorLegalTraitOffers(loadUnderworldFGProject()),
      catalog,
      {
        kind: 'ReplacePostbossKeepsake',
        selection: createPostbossKeepsakeSelectionAddress(postboss),
        keepsakeKey: 'HadesAndPersephoneKeepsake',
      },
    );
    const application = createOpenTestApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    const biome = application
      .selectStructuredWorkspace(application.store.getState())
      ?.route.biomes.find((candidate) => candidate.biomeKey === 'F');
    const stop = biome?.rail.find(
      (entry) => entry.kind === 'node' && entry.railStyle === 'postboss',
    );
    const node = stop?.kind === 'node' ? stop.node : undefined;
    const selection =
      node?.kind === 'occurrenceWorkbench' ? node.room.keepsakeSelection : undefined;
    if (stop?.kind !== 'node' || node === undefined || selection === undefined)
      throw new Error('F Postboss rack is missing');
    // The finding belongs to the swap's equip result, a room-local owner of the rack.
    expect(selection.equipResult?.marker.findingCount).toBe(1);
    expect(node.marker.findingCount).toBe(0);
    expect(stop.label).toBe('Postboss');
    expect(stop.marker.findingCount).toBe(1);
    // A click opens the keepsake rack, the Postboss's first choice.
    expect(stop.focusMarker.focusKey).toBe(selection.marker.focusKey);
  });

  it("marks the Chaos room a decision takes with its reward's unchosen trait offer", () => {
    const biome = createBiomeAddress('Surface', 'N');
    const additional = createAdditionalExitAddress(
      biome,
      createOccurrenceId('surface-n-opening'),
      'chaos',
    );
    const withChaos = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: createOccurrenceId('rail-findings-chaos'),
    });
    const application = createOpenTestApplication();
    application.store.dispatch(authoredProjectReplaced(withChaos));
    const select = application
      .selectStructuredWorkspace(application.store.getState())
      ?.interactions.chaosExits.get(semanticAddressKey(additional))?.selectIntent.command;
    if (select === undefined) throw new Error('N Opening Chaos exit is missing');
    application.store.dispatch(
      authoredProjectReplaced(applyProjectCommand(withChaos, catalog, select)),
    );
    const workspace = application.selectStructuredWorkspace(application.store.getState());
    const rail = workspace?.route.biomes.find((candidate) => candidate.biomeKey === 'N')?.rail;
    const chaosStop = rail?.find(
      (entry) => entry.kind === 'node' && entry.selectedTarget?.roomIcon.kind === 'chaos',
    );
    if (chaosStop === undefined) throw new Error('N Chaos rail stop is missing');
    // The finding belongs to the trait offer of the Chaos room's own reward.
    expect(chaosStop.marker.findingCount).toBe(1);
  });
});
