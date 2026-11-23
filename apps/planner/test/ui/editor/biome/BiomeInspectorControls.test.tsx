// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-unused-vars */

import { FindingTargetScope } from '@planner/ui/feedback/useFindingTarget';
import { hintOf } from '@planner-test/support/hints';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBatchRewardStoreAddress,
  createBiomeAddress,
  createFigurineArcanaAddress,
  createJudgmentArcanaAddress,
  createPostbossKeepsakeSelectionAddress,
  createExitDecisionAddress,
  createHubDecisionAddress,
  createHubSlotAddress,
  createHubVisitAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRouteAddress,
  createStartingRewardAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTargetAddress,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Provider } from 'react-redux';

import { createApplication, type PlannerApplication } from '@planner/composition/createApplication';
import { semanticFindingKey } from '@planner/projections/evaluationProjection';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import type { WorkspaceBiome, WorkspaceNode } from '@planner/projections/structured-workspace';
import { findingSelected, semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import {
  authoredProjectRedoRequested,
  authoredProjectReplaced,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import {
  loadSurfaceNCompleteHubFrontierProject,
  loadSurfaceNEntryFrontierProject,
  loadSurfaceNEntryFrontierResolvedProject,
  loadSurfaceNResourcesProject,
  loadSurfaceNOPQProject,
  nBiome,
  nLocalOccurrenceId,
  nOccurrenceId,
  nOccurrenceIds,
  pBiome,
  pOccurrenceId,
  pOccurrenceIds,
} from '@run-planner/test-fixtures/surface';
import {
  createGoldenFGHIProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenFStartId,
  loadUnderworldFGProject,
} from '@run-planner/test-fixtures/underworld';
import { authorLegalTraitOffers } from '@run-planner/test-fixtures/shared';
import { loadUnderworldAutomaticBossCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { BiomeWorkspace } from '@planner/ui/editor/biome/BiomeWorkspace';
import {
  renderWorkspace,
  workspaceBiome,
  workspaceProjection,
} from '@planner-test/support/biome-workbench';
import { dialogFinding } from '@planner-test/support/editor-dialog';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderProjectedBiome(application: PlannerApplication, biome: WorkspaceBiome) {
  const workspace = workspaceProjection(application);
  return render(
    <Provider store={application.store}>
      <FindingTargetScope findings={workspace.findingsByRepairTarget} walkStop={workspace.walkStop}>
        <BiomeWorkspace
          biome={biome}
          focusByOwner={workspace.focusByOwner}
          interactions={workspace.interactions}
          runStateLaunchers={workspace.runStateLaunchers}
        />
      </FindingTargetScope>
    </Provider>,
  );
}

function railMarkerKeys(container: HTMLElement): readonly string[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-workspace-node]')).map(
    (element) => element.dataset.workspaceNode ?? '',
  );
}

function selectedRailMarkerKeys(container: ParentNode): readonly string[] {
  return Array.from(
    container.querySelectorAll<HTMLButtonElement>('[data-workspace-node][data-selected="true"]'),
  ).map((element) => element.dataset.workspaceNode ?? '');
}

function expectDefaultRailSelection(
  application: PlannerApplication,
  container: ParentNode,
  expectedMarker: string,
): void {
  expect(application.store.getState().editorSession.focusedSemanticOwner).toBeNull();
  expect(selectedRailMarkerKeys(container)).toEqual([expectedMarker]);
}

function railButtonForMarker(container: ParentNode, marker: string): HTMLButtonElement {
  const button = Array.from(
    container.querySelectorAll<HTMLButtonElement>('[data-workspace-node]'),
  ).find((candidate) => candidate.dataset.workspaceNode === marker);
  if (button === undefined) throw new Error(`rail button ${marker} is missing`);
  return button;
}

function hubRailButton(container: ParentNode = document): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>('[data-kind="hubDecision"] > button');
  if (button === null) throw new Error('N Hub rail button is missing');
  return button;
}

function emptyProject(routeKey: 'Surface' | 'Underworld', count: number): ProjectDocument {
  return createProjectDocument(catalog, {
    projectId: `empty-${routeKey}-${count}`,
    routeKey,
    configuredBiomeCount: count,
  });
}

function fTwoDoorBatchProject(): {
  readonly owner: ReturnType<typeof createExitDecisionAddress>;
  readonly project: ProjectDocument;
  readonly start: ReturnType<typeof createOccurrenceId>;
} {
  const biome = createBiomeAddress('Underworld', 'F');
  const start = createOccurrenceId('biome-workspace-f-start');
  const combat = createOccurrenceId('biome-workspace-f-combat');
  const source = { kind: 'occurrence' as const, occurrenceId: start };
  let project = emptyProject('Underworld', 1);
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateStart',
    biome,
    occurrenceId: start,
    gameName: 'F_Opening01',
  });
  const first = createExitDecisionAddress(biome, source);
  project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision: first });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBatchRewardStore',
    rewardStore: createBatchRewardStoreAddress(biome, source),
    storeKey: 'RunProgress',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(biome, source, 'exit1'),
    occurrenceId: combat,
    gameName: 'F_Combat03',
  });
  const owner = createExitDecisionAddress(biome, { kind: 'occurrence', occurrenceId: combat });
  project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision: owner });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBatchRewardStore',
    rewardStore: createBatchRewardStoreAddress(biome, owner.source),
    storeKey: 'RunProgress',
  });
  return { owner, project, start };
}

function inactiveOccurrenceDetails(node: WorkspaceNode): WorkspaceNode {
  if (node.kind !== 'occurrenceWorkbench') return node;
  return { ...node, room: { ...node.room, detailsActive: false } };
}

function withoutWorkspaceEntry({ entry, ...biome }: WorkspaceBiome): Omit<WorkspaceBiome, 'entry'> {
  void entry;
  return biome;
}

/**
 * Moves a row by keyboard through its reorder handle: pick up, step until the
 * live announcement names the place, drop.
 */
function keyboardReorder(scope: HTMLElement, row: string, place: RegExp): void {
  const handle = within(scope).getByRole('button', { name: `Reorder ${row}` });
  act(() => handle.focus());
  fireEvent.click(handle);
  const announced = () =>
    [...scope.querySelectorAll('[aria-live="polite"]')].map((node) => node.textContent).join(' ');
  for (const key of ['ArrowDown', 'ArrowUp']) {
    for (let step = 0; step < 20 && !place.test(announced()); step += 1)
      fireEvent.keyDown(handle, { key });
    if (place.test(announced())) break;
    fireEvent.keyDown(handle, { key: 'Home' });
  }
  if (!place.test(announced())) throw new Error(`${row} has no place ${String(place)}`);
  fireEvent.click(handle);
}

/** The Room Timeline in a scope; the map mirrors its moment's controls beside it. */
const timelineIn = (scope: HTMLElement) =>
  within(within(scope).getByRole('region', { name: 'Room Timeline' }));

describe('Biome inspector controls', () => {
  it('shows only that the F opening is not reached behind an incomplete route-start result', () => {
    const occurrenceId = createOccurrenceId('locked-start-identity');
    let project = applyProjectCommand(emptyProject('Underworld', 1), catalog, {
      biome: goldenFBiome,
      gameName: 'F_Opening01',
      kind: 'CreateStart',
      occurrenceId,
    });
    project = applyProjectCommand(project, catalog, {
      keepsakeKey: 'HadesAndPersephoneKeepsake',
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
    });
    renderWorkspace(project, 'Underworld', 'F');
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(
      within(inspector).queryByRole('region', { name: 'Start room configuration' }),
    ).toBeNull();
    expect(within(inspector).queryByRole('tab')).toBeNull();
    expect(inspector.querySelector('article[data-not-reached]')).not.toBeNull();
    expect(stopLink(inspector)).toBeTruthy();
  });

  it('edits entry identity in Overview only and undoes exactly', async () => {
    const occurrenceId = createOccurrenceId('start-identity-surface');
    const occurrence = createOccurrenceAddress(goldenFBiome, occurrenceId);
    let started = applyProjectCommand(emptyProject('Underworld', 1), catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'WeaponUpgrade' },
    });
    started = applyProjectCommand(started, catalog, {
      biome: goldenFBiome,
      gameName: 'F_Opening01',
      kind: 'CreateStart',
      occurrenceId,
    });
    const project = started;
    const view = renderWorkspace(project, 'Underworld', 'F');
    const identity = screen.getByRole('region', { name: 'Start room configuration' });
    const workbench = document.querySelector('.biome-occurrence-workbench');
    if (!(workbench instanceof HTMLElement)) throw new Error('start workbench is missing');
    expect(
      within(screen.getByRole('tabpanel', { name: 'Room Overview' })).getByRole('region', {
        name: 'Start room configuration',
      }),
    ).toBe(identity);
    await view.user.click(within(workbench).getByRole('tab', { name: 'Room Timeline' }));
    expect(screen.queryByRole('region', { name: 'Start room configuration' })).toBeNull();
    await view.user.click(within(workbench).getByRole('tab', { name: 'Room Overview' }));
    const historyBefore = view.application.store.getState().projectWorkspace.history!.past.length;

    await view.user.click(
      within(screen.getByRole('region', { name: 'Start room configuration' })).getByRole('button', {
        name: 'Room',
      }),
    );
    const replacement = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find(
        (option) =>
          option.getAttribute('aria-disabled') !== 'true' &&
          option.getAttribute('data-selected-value') !== 'true',
      );
    if (replacement === undefined) throw new Error('F start has no replacement room');
    await view.user.click(replacement);

    const authoredStart = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'F')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)
        ?.gameName;
    expect(authoredStart()).not.toBe('F_Opening01');
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      occurrence,
    );
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(authoredStart()).toBe('F_Opening01');
  });

  it('keeps the F entry identity surface free of a duplicate reward selector', async () => {
    const occurrenceId = createOccurrenceId('start-entry-reward');
    let started = applyProjectCommand(emptyProject('Underworld', 1), catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'WeaponUpgrade' },
    });
    started = applyProjectCommand(started, catalog, {
      biome: goldenFBiome,
      gameName: 'F_Opening01',
      kind: 'CreateStart',
      occurrenceId,
    });
    const view = renderWorkspace(started, 'Underworld', 'F');
    const identity = screen.getByRole('region', { name: 'Start room configuration' });
    expect(within(identity).queryByLabelText('Reward')).toBeNull();
    expect(
      view.application.store.getState().projectWorkspace.history!.present.route?.loadout
        .startingReward,
    ).toEqual({ rewardType: 'WeaponUpgrade' });
  });

  it('keeps the singleton N entry automatic without an identity selector', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    await view.user.click(screen.getByRole('button', { name: /^Entrance/ }));
    expect(screen.queryByRole('region', { name: 'Start room configuration' })).toBeNull();
  });

  it('keeps the singleton N entry free of opening controls', async () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      keepsakeKey: 'RandomBlessingKeepsake',
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    await view.user.click(screen.getByRole('button', { name: /^Entrance/ }));
    expect(screen.queryByRole('region', { name: 'Start room configuration' })).toBeNull();
  });

  it('keeps fixed intro entries free of room and reward controls', () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      keepsakeKey: 'RandomBlessingKeepsake',
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
    });
    const view = renderWorkspace(project, 'Surface', 'P');
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(pBiome, pOccurrenceIds.intro)),
      ),
    );
    expect(screen.queryByRole('region', { name: 'Start room configuration' })).toBeNull();
  });

  it('binds a room-local selected resource removal to one semantic edit and undo', async () => {
    const view = renderWorkspace(loadSurfaceNResourcesProject(), 'Surface', 'N');
    await view.user.click(screen.getByRole('button', { name: /^Entrance/ }));
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    expect(
      within(screen.getByRole('tabpanel', { name: 'Room Overview' })).queryByRole('heading', {
        name: 'Features',
      }),
    ).toBeNull();
    const resources = screen.getByRole('region', { name: 'Resources' });
    expect(screen.getByRole('heading', { name: 'Spawns' })).toBeTruthy();
    const resourceActions = within(resources).getAllByRole('button', { name: /^Collect / });
    expect(resourceActions.length).toBeGreaterThan(1);
    expect(within(resources).queryByText(/Repair required/)).toBeNull();
    const historyBefore = view.application.store.getState().projectWorkspace.history!.past.length;

    const removeMining = within(resources).getByRole('button', {
      name: 'Collect Fire',
    });
    expect(removeMining.getAttribute('aria-pressed')).toBe('true');
    await view.user.click(removeMining);
    const selected = () =>
      view.application.store.getState().projectWorkspace.history!.present.route?.resourcePlacements
        .Pickaxe;
    expect(selected()).toBeNull();
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );

    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(selected()).toEqual({ biomeKey: 'N', occurrenceId: 'surface-n-opening' });
  });

  it('binds an unplaced legal resource to one semantic edit and undo', async () => {
    const view = renderWorkspace(loadSurfaceNResourcesProject(), 'Surface', 'N');
    await view.user.click(screen.getByRole('button', { name: /^Entrance/ }));
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    const resources = screen.getByRole('region', { name: 'Resources' });
    const fishing = within(resources).getByRole('button', {
      name: 'Collect Water',
    });
    expect(fishing.getAttribute('aria-pressed')).toBe('false');
    expect(fishing).toHaveProperty('disabled', false);
    const selected = () =>
      view.application.store.getState().projectWorkspace.history!.present.route?.resourcePlacements
        .Fishing;
    const historyBefore = view.application.store.getState().projectWorkspace.history!.past.length;

    await view.user.click(fishing);
    expect(selected()).toEqual({ biomeKey: 'N', occurrenceId: 'surface-n-opening' });
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );

    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(selected()).toBeNull();
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore,
    );
  });

  it('names a placement the plan does not reach by its room', async () => {
    const project = applyProjectCommand(loadSurfaceNResourcesProject(), catalog, {
      kind: 'ReplacePlanEnd',
      route: createRouteAddress('Surface'),
      planEnd: { biomeKey: 'N', occurrenceId: createOccurrenceId('surface-n-opening') },
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    await view.user.click(screen.getByRole('button', { name: /^Entrance/ }));
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    const opening = workspaceBiome(view.application, 'Surface', 'N').nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }> =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === 'surface-n-opening',
    );
    const unreached = opening?.room.resources?.find(
      (resource) => resource.currentPlacement !== undefined,
    )?.currentPlacement;
    if (unreached === undefined) throw new Error('resource placed past the plan end is missing');
    expect(unreached.runDepth).toBeUndefined();
    expect(unreached.place.text).not.toMatch(/Location|Ephyra/);
    expect(unreached.place.hint).toBeUndefined();
    // The route's Resources index names the placement as the marker does.
    const indexed = workspaceProjection(view.application).route.resources.find(
      (resource) =>
        resource.placement?.biomeKey === unreached.biomeKey &&
        resource.placement.occurrenceId === unreached.address.occurrenceId,
    )?.placement;
    expect(indexed?.place).toEqual(unreached.place);
  });

  it('names a reached placement in the route Resources index by its Location', () => {
    const view = renderWorkspace(loadSurfaceNResourcesProject(), 'Surface', 'N');
    const placed = workspaceProjection(view.application).route.resources.flatMap((resource) =>
      resource.placement === undefined ? [] : [resource.placement],
    );
    expect(placed.length).toBeGreaterThan(0);
    for (const placement of placed) {
      expect(placement.runDepth).toBeTypeOf('number');
      expect(placement.place.text).toBe(`Location ${placement.runDepth}`);
      expect(placement.place.hint).toBeTypeOf('string');
    }
  });

  it('marks a resource placed in another room and confirms before moving it here', async () => {
    // The Entrance gives up its Pickaxe so the Boss's Shovel may move in; an
    // Exorcism, rolled there at biome depth 0, may not.
    const project = applyProjectCommand(loadSurfaceNResourcesProject(), catalog, {
      kind: 'ReplaceResourcePlacement',
      route: createRouteAddress('Surface'),
      family: 'Pickaxe',
      value: null,
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    await view.user.click(screen.getByRole('button', { name: /^Entrance/ }));
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    const resources = screen.getByRole('region', { name: 'Resources' });
    const opening = workspaceBiome(view.application, 'Surface', 'N').nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }> =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === 'surface-n-opening',
    );
    if (opening === undefined) throw new Error('resource host room is missing');
    const moved = opening.room.resources?.find(
      (resource) => resource.action === 'move' && resource.legal,
    );
    if (moved?.currentPlacement === undefined)
      throw new Error('resource placed elsewhere is missing');
    expect(moved.currentPlacement.runDepth).toBeTypeOf('number');
    const illegalMove = opening.room.resources?.find(
      (resource) => resource.action === 'move' && !resource.legal,
    );
    if (illegalMove === undefined) throw new Error('resource illegal-target witness is missing');
    for (const label of ['Collect Fire', 'Collect Air', 'Collect Earth', 'Collect Water']) {
      expect(within(resources).getByRole('button', { name: label })).toBeTruthy();
    }

    const movedPlacement = () =>
      view.application.store.getState().projectWorkspace.history!.present.route?.resourcePlacements[
        moved.family
      ];
    const origin = {
      biomeKey: moved.currentPlacement.biomeKey,
      occurrenceId: moved.currentPlacement.address.occurrenceId,
    };
    const toggle = within(resources).getByRole('button', { name: `Collect ${moved.element}` });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    // A placement is named by its Location, the number its rail shows.
    expect(moved.currentPlacement.biomeKey).toBe('N');
    expect(moved.currentPlacement.place.text).toBe(`Location ${moved.currentPlacement.runDepth}`);
    expect(toggle.getAttribute('data-hint')).toBe(
      `Collect ${moved.element} · ${moved.currentPlacement.place.text} · ${moved.currentPlacement.place.hint}`,
    );

    const historyBeforeMove = view.application.store.getState().projectWorkspace.history!;
    await view.user.click(toggle);
    expect(screen.getByRole('dialog', { name: `Move ${moved.element}` })).toBeTruthy();
    expect(view.application.store.getState().projectWorkspace.history!).toBe(historyBeforeMove);
    await view.user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(toggle);
    await view.user.click(toggle);
    await view.user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(movedPlacement()).toEqual(origin);
    expect(view.application.store.getState().projectWorkspace.history!).toBe(historyBeforeMove);

    await view.user.click(toggle);
    await view.user.click(screen.getByRole('button', { name: 'Move here' }));
    expect(movedPlacement()).toEqual({
      biomeKey: opening.room.address.biomeKey,
      occurrenceId: opening.room.occurrenceId,
    });
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBeforeMove.past.length + 1,
    );
    expect(
      within(resources)
        .getByRole('button', { name: `Collect ${moved.element}` })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(movedPlacement()).toEqual(origin);
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBeforeMove.past.length,
    );

    const historyBeforeIllegal = view.application.store.getState().projectWorkspace.history!;
    const illegalToggle = within(resources).getByRole('button', {
      name: `Collect ${illegalMove.element}`,
    });
    expect(illegalToggle).toHaveProperty('disabled', true);
    await view.user.click(illegalToggle);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(view.application.store.getState().projectWorkspace.history!).toBe(historyBeforeIllegal);
  });

  it('keeps the reached Judgment editor on the fixed Boss timeline and directly reopenable', () => {
    const dormant = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const dormantBoss = workspaceBiome(dormant.application, 'Surface', 'N').nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }> =>
        node.kind === 'occurrenceWorkbench' && node.room.kind === 'Boss',
    );
    if (dormantBoss === undefined) throw new Error('N Boss completion is missing');
    expect(dormantBoss.room.judgment).toBeUndefined();
    cleanup();
    dormant.application.dispose();

    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Surface'),
      arcanaKeys: ['CastCount'],
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    const workspace = workspaceProjection(view.application);
    const owner = createJudgmentArcanaAddress(
      createOccurrenceAddress(nBiome, createOccurrenceId('surface-n-preboss:boss')),
      'Encounter',
    );
    const boss = workspaceBiome(view.application, 'Surface', 'N').nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }> =>
        node.kind === 'occurrenceWorkbench' && node.room.kind === 'Boss',
    );
    if (boss?.room.judgment === undefined)
      throw new Error('active Judgment completion control is missing');
    expect(workspace.interactions.judgmentArcana.has(semanticAddressKey(owner))).toBe(true);

    act(() => view.application.store.dispatch(semanticOwnerFocused(owner)));
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(owner);
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    const judgmentLauncher = within(
      within(inspector).getByRole('region', { name: 'Room Timeline' }),
    ).getByRole('button', {
      name: 'Edit Judgment',
    });
    const finding = view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) =>
          candidate.code === 'judgmentOutcomeMissing' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(owner),
      );
    if (finding === undefined) throw new Error('Judgment finding is missing');
    expect(document.getElementById(semanticOwnerControlElementId(owner))).toBeTruthy();
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    expect(document.activeElement).toBe(
      document.getElementById(semanticOwnerControlElementId(owner)),
    );
    expect(within(inspector).queryByRole('dialog', { name: 'Judgment editor' })).toBeNull();
    expect(within(inspector).getByLabelText('Encounter started')).toBeTruthy();
    // The boss defeat is the fight's outcome, which leads with the Judgment.
    expect(within(inspector).getAllByText('Boss defeated')).toHaveLength(1);
    const timeline = within(inspector).getByRole('region', { name: 'Room Timeline' });
    expect(timeline.classList.contains('room-actions-workbench')).toBe(true);
    expect(
      within(timeline).getByRole('listitem', {
        name: /Judgment — choose 5 inactive Arcana cards/,
      }),
    ).toBeTruthy();
    const timelineEntries = Array.from(timeline.querySelectorAll('ol > li'));
    const defeated = timelineEntries.findIndex(
      (entry) => entry.getAttribute('aria-label') === 'Boss defeated',
    );
    expect(timelineEntries[defeated + 1]?.getAttribute('aria-label')).toMatch(/^Judgment — /);
    act(() => judgmentLauncher.click());
    const optionList = inspector.querySelector('.room-judgment-options');
    if (optionList === null) throw new Error('Judgment options list is missing');
    expect(optionList.querySelectorAll(':scope > button:not(:disabled)')).toHaveLength(
      boss.room.judgment.inactiveArcanaKeys.length,
    );
    for (let index = 0; index < boss.room.judgment.requiredCount; index += 1) {
      const next = within(inspector)
        .getAllByRole<HTMLButtonElement>('button', { pressed: false })
        .find((button) => !button.disabled);
      if (next === undefined) throw new Error('Judgment picker has too few inactive cards');
      act(() => next.click());
    }
    act(() => within(inspector).getByRole('button', { name: 'Save' }).click());
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find(
          (occurrence) => occurrence.occurrenceId === createOccurrenceId('surface-n-preboss:boss'),
        )?.encounters.judgmentArcanaKeysByPhase?.Encounter,
    ).toHaveLength(5);

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(nBiome, nOccurrenceIds.opening)),
      ),
    );
    expect(within(inspector).queryByRole('button', { name: 'Edit Judgment' })).toBeNull();
    act(() => screen.getByRole('button', { name: /^Boss/ }).click());
    expect(
      within(within(inspector).getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
        name: 'Edit Judgment',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Boss/ }).getAttribute('aria-current')).toBe(
      'location',
    );
  });

  it('gives a boss defeat its own event with its fixed effects, the fight gold on the encounter end', () => {
    const view = renderWorkspace(loadUnderworldAutomaticBossCheckpoint(), 'Underworld', 'F');
    const bossOccurrence = createOccurrenceAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:boss'),
    );
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createJudgmentArcanaAddress(bossOccurrence, 'Encounter')),
      ),
    );
    const timeline = within(screen.getByRole('complementary', { name: 'Details' })).getByRole(
      'region',
      { name: 'Room Timeline' },
    );
    expect(within(timeline).getAllByRole('listitem', { name: 'Boss defeated' })).toHaveLength(1);
    const ended = within(timeline).getAllByRole('listitem', { name: 'Encounter ended' });
    expect(ended).toHaveLength(1);
    expect(within(ended[0]!).getByText(/gold/)).toBeTruthy();
    const names = within(timeline)
      .getAllByRole('listitem')
      .map((item) => item.getAttribute('aria-label') ?? '');
    const defeated = names.indexOf('Boss defeated');
    expect(names[defeated + 1]).toMatch(/^Judgment/);
    expect(names[defeated + 2]).toMatch(/^Crystal Figurine/);
    expect(names[defeated + 3]).toBe('Encounter ended');
  });

  it('keeps Judgment and Crystal Figurine independently authorable and undoable', async () => {
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Surface'),
      arcanaKeys: ['CastCount'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'BossMetaUpgradeKeepsake',
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    const workspace = workspaceProjection(view.application);
    const bossOccurrence = createOccurrenceAddress(
      nBiome,
      createOccurrenceId('surface-n-preboss:boss'),
    );
    const judgmentOwner = createJudgmentArcanaAddress(bossOccurrence, 'Encounter');
    const figurineOwner = createFigurineArcanaAddress(bossOccurrence, 'Encounter');
    expect(workspace.interactions.judgmentArcana.has(semanticAddressKey(judgmentOwner))).toBe(true);

    act(() => view.application.store.dispatch(semanticOwnerFocused(judgmentOwner)));
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    act(() => timelineIn(inspector).getByRole('button', { name: 'Edit Judgment' }).click());
    const judgmentPopup = within(inspector).getByRole('dialog', { name: 'Judgment editor' });
    // The board renders inside the fixed-height choice region the loader also fills.
    expect(judgmentPopup.querySelector('.trait-choice-region .arcana-board')).toBeTruthy();
    // At rest the header shows the Judgment's own findings, as its launcher marks them.
    const launcherDescription = timelineIn(inspector)
      .getByRole('button', { name: 'Edit Judgment' })
      .getAttribute('aria-description');
    expect(launcherDescription).toBe('Choose Judgment cards: Choose inactive Arcana.');
    const atRest = dialogFinding(judgmentPopup);
    expect(atRest).toBeDefined();
    expect(launcherDescription).toContain(atRest);
    const save = () =>
      within(judgmentPopup).getByRole<HTMLButtonElement>('button', { name: 'Save' });
    for (let index = 0; index < 5; index += 1) {
      const next = within(judgmentPopup)
        .getAllByRole<HTMLButtonElement>('button', { pressed: false })
        .find((button) => !button.disabled);
      if (next === undefined) throw new Error('Judgment picker has too few inactive cards');
      act(() => next.click());
      // An edited draft shows its own assessment, and an incomplete draw cannot be saved.
      if (index === 0) {
        await waitFor(() =>
          expect(dialogFinding(judgmentPopup)).toMatch(/Wrong Judgment card count/),
        );
        expect(save().disabled).toBe(true);
      }
    }
    await waitFor(() => expect(dialogFinding(judgmentPopup)).toBeUndefined());
    expect(save().disabled).toBe(false);
    expect(within(judgmentPopup).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    act(() => within(judgmentPopup).getByRole('button', { name: 'Save' }).click());
    expect(within(inspector).queryByRole('dialog', { name: 'Judgment editor' })).toBeNull();
    act(() => timelineIn(inspector).getByRole('button', { name: 'Edit Judgment' }).click());
    const reopenedJudgment = within(inspector).getByRole('dialog', { name: 'Judgment editor' });
    act(() => within(reopenedJudgment).getByRole('button', { name: 'Reset' }).click());
    expect(within(reopenedJudgment).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    act(() => within(reopenedJudgment).getByRole('button', { name: 'Cancel' }).click());
    const updatedWorkspace = workspaceProjection(view.application);
    expect(
      updatedWorkspace.interactions.figurineArcana.has(semanticAddressKey(figurineOwner)),
    ).toBe(true);

    act(() => timelineIn(inspector).getByRole('button', { name: 'Edit Crystal Figurine' }).click());
    const figurinePopup = within(inspector).getByRole('dialog', {
      name: 'Crystal Figurine editor',
    });
    for (let index = 0; index < 2; index += 1) {
      const next = within(figurinePopup)
        .getAllByRole<HTMLButtonElement>('button', { pressed: false })
        .find((button) => !button.disabled);
      if (next === undefined) throw new Error('Figurine picker has too few inactive cards');
      act(() => next.click());
    }

    const authored = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find(
          (occurrence) => occurrence.occurrenceId === createOccurrenceId('surface-n-preboss:boss'),
        )?.encounters;
    expect(authored()?.figurineArcanaKeysByPhase?.Encounter ?? []).toHaveLength(0);
    act(() => within(figurinePopup).getByRole('button', { name: 'Save' }).click());
    expect(within(inspector).queryByRole('dialog', { name: 'Crystal Figurine editor' })).toBeNull();
    expect(authored()?.judgmentArcanaKeysByPhase?.Encounter).toHaveLength(5);
    expect(authored()?.figurineArcanaKeysByPhase?.Encounter).toHaveLength(2);

    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(authored()?.judgmentArcanaKeysByPhase?.Encounter).toHaveLength(5);
    expect(authored()?.figurineArcanaKeysByPhase?.Encounter ?? []).toHaveLength(0);
  });

  it('keeps the Postboss rack one permanent timeline row: unchanged, swapped, and back', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const owner = createPostbossKeepsakeSelectionAddress(
      createOccurrenceAddress(nBiome, createOccurrenceId('surface-n-preboss:postboss')),
    );
    const postboss = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find(
          (occurrence) =>
            occurrence.occurrenceId === createOccurrenceId('surface-n-preboss:postboss'),
        );
    act(() => view.application.store.dispatch(semanticOwnerFocused(owner)));
    const timeline = screen.getByRole('region', { name: 'Room Timeline' });
    // The rack is a ranked row, never an optional action; the Pedestal's entry is.
    expect(
      within(timeline).queryByRole('region', { name: 'Optional actions' })?.textContent ?? '',
    ).not.toContain('Keepsake Rack');
    const rackRow = () => {
      const row = within(timeline)
        .getByRole('img', { name: 'Keepsake Rack' })
        .closest<HTMLElement>('[data-in-order="true"]');
      if (row === null) throw new Error('the rack is not a ranked timeline row');
      return row;
    };
    const launcher = () => within(rackRow()).getByRole('button', { name: 'Choose Keepsake' });
    expect(postboss()?.keepsakeRack).toEqual({ keepsakeKey: null });
    const order = postboss()?.roomActions.order;
    // Unchanged reads as the held keepsake; the row moves and, being optional, can be removed.
    const unchanged = hintOf(launcher())!;
    expect(unchanged).toMatch(/ \(Unchanged\)$/);
    const held = unchanged.replace(/ \(Unchanged\)$/, '');
    expect(
      within(rackRow()).getByRole('button', { name: 'Reorder Use Keepsake Rack' }),
    ).toBeTruthy();
    const removal = within(rackRow()).getByRole<HTMLButtonElement>('button', {
      name: 'Remove Use Keepsake Rack from timeline',
    });
    expect(removal.disabled).toBe(false);
    expect(removal.closest('[data-timeline-cell]')?.getAttribute('data-timeline-cell')).toBe(
      'actions',
    );

    fireEvent.click(launcher());
    const dialog = () => screen.getByRole('dialog', { name: 'Choose Keepsake' });
    const card = async (name: string) =>
      within(await within(dialog()).findByRole('group', { name: 'Keepsakes' })).getByRole(
        'button',
        { name },
      );
    const save = () => within(dialog()).getByRole<HTMLButtonElement>('button', { name: 'Save' });
    expect((await card(held)).getAttribute('aria-pressed')).toBe('true');
    // Choosing the held keepsake while unchanged changes nothing.
    fireEvent.click(await card(held));
    expect(save().disabled).toBe(true);
    await waitFor(async () =>
      expect((await card('Knuckle Bones')).getAttribute('aria-disabled')).toBeNull(),
    );
    fireEvent.click(await card('Knuckle Bones'));
    // The rack drafts the swap; Save commits it.
    expect(postboss()?.keepsakeRack).toEqual({ keepsakeKey: null });
    expect((await card('Knuckle Bones')).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(save());
    expect(postboss()?.keepsakeRack).toEqual({ keepsakeKey: 'BossPreDamageKeepsake' });
    expect(postboss()?.roomActions.order).toEqual(order);
    expect(hintOf(launcher())).toBe('Knuckle Bones');

    fireEvent.click(launcher());
    fireEvent.click(await card(held));
    fireEvent.click(save());
    expect(postboss()?.keepsakeRack).toEqual({ keepsakeKey: null });
    expect(postboss()?.roomActions.order).toEqual(order);
    expect(hintOf(launcher())).toBe(unchanged);

    // A swap with an equip result shows its outcome picker in the draft; Save waits for it.
    fireEvent.click(launcher());
    await waitFor(async () =>
      expect((await card('Jeweled Pom')).getAttribute('aria-disabled')).toBeNull(),
    );
    fireEvent.click(await card('Jeweled Pom'));
    expect(within(dialog()).getByRole('button', { name: 'Jeweled Pom result' })).toBeTruthy();
    expect(save().disabled).toBe(true);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(hintOf(launcher())).toBe(unchanged);
    expect(postboss()?.roomActions.order).toEqual(order);
    fireEvent.click(screen.getByRole('tab', { name: 'Room Overview' }));
    expect(screen.queryByRole('img', { name: 'Keepsake Rack' })).toBeNull();
  });

  it('publishes the Aromatic Phial target after moving the swapped rack before the fountain', async () => {
    const view = renderWorkspace(
      authorLegalTraitOffers(loadUnderworldFGProject()),
      'Underworld',
      'F',
    );
    const postbossId = createOccurrenceId('golden-f-preboss-shop:postboss');
    const owner = createPostbossKeepsakeSelectionAddress(
      createOccurrenceAddress(goldenFBiome, postbossId),
    );
    act(() => view.application.store.dispatch(semanticOwnerFocused(owner)));
    const timeline = screen.getByRole('region', { name: 'Room Timeline' });
    const rack = within(timeline)
      .getByRole('img', { name: 'Keepsake Rack' })
      .closest<HTMLElement>('[data-in-order="true"]')!;
    fireEvent.click(within(rack).getByRole('button', { name: 'Choose Keepsake' }));
    const keepsakes = await within(
      screen.getByRole('dialog', { name: 'Choose Keepsake' }),
    ).findByRole('group', { name: 'Keepsakes' });
    await waitFor(() =>
      expect(
        within(keepsakes)
          .getByRole('button', { name: 'Aromatic Phial' })
          .getAttribute('aria-disabled'),
      ).toBeNull(),
    );
    fireEvent.click(within(keepsakes).getByRole('button', { name: 'Aromatic Phial' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Choose Keepsake' })).getByRole('button', {
        name: 'Save',
      }),
    );
    await within(timeline).findByRole('button', { name: 'Reorder Use Keepsake Rack' });
    // The fountain is the room's first action, so its place is the section start.
    expect(
      within(timeline)
        .getAllByRole('button', { name: /^Reorder / })[0]
        ?.getAttribute('aria-label'),
    ).toBe('Reorder Use Fountain');
    keyboardReorder(timeline, 'Use Keepsake Rack', /After Room entered/);

    const phialTarget = await within(timeline).findByRole('button', {
      name: 'Choose Phial target',
    });
    fireEvent.click(phialTarget);
    const target = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find(
        (option) =>
          option.textContent?.trim() !== 'Unresolved' &&
          option.getAttribute('data-disabled') !== 'true',
      );
    if (target === undefined) throw new Error('Aromatic Phial has no eligible Postboss target');
    fireEvent.click(target);
    await waitFor(() =>
      expect(
        view.application.store
          .getState()
          .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'F')
          ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === postbossId)
          ?.fountainRarityResult?.targetTraitKey,
      ).toBeTruthy(),
    );
  });
});

/** The stop notice's link to where the plan stops. */
function stopLink(scope: ParentNode): HTMLButtonElement {
  const link = scope.querySelector<HTMLButtonElement>('[data-stop-notice] button');
  if (link === null) throw new Error('no stop notice link');
  return link;
}
