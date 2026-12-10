// @vitest-environment jsdom

import { FindingTargetScope } from '@planner/ui/feedback/useFindingTarget';
import { hintOf } from '@planner-test/support/hints';
import { takeRemainingSteps } from '@planner-test/support/live-row';
import { catalog } from '@run-planner/hades2-catalog';
import {
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  hubVisitActions,
} from '@run-planner/test-fixtures/shared';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createBatchRewardStoreAddress,
  createBiomeAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createFountainRarityOutcomeAddress,
  createHubDecisionAddress,
  createHubFountainAddress,
  createHubSlotAddress,
  createHubVisitAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRouteStartKeepsakeSelectionAddress,
  createShopOfferAddress,
  createStartingRewardAddress,
  decodeProjectDocument,
  createTargetAddress,
  rerollAppendIndex,
  semanticAddressKey,
  type ProjectDocument,
  createRoomRunStateCheckpointAddress,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Provider } from 'react-redux';

import { createApplication, type PlannerApplication } from '@planner/composition/createApplication';
import { presentFinding, semanticFindingKey } from '@planner/projections/evaluationProjection';
import type { WorkspaceBiome, WorkspaceNode } from '@planner/projections/structured-workspace';
import { findingSelected, semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import {
  authoredProjectRedoRequested,
  authoredProjectReplaced,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import {
  loadSurfaceNEntryFrontierResolvedProject,
  loadSurfaceNOPQProject,
  loadSurfaceNProject,
  nBiome,
  nOccurrenceId,
  nOccurrenceIds,
  nVisitSlotKeys,
  pBiome,
  pOccurrenceId,
  pOccurrenceIds,
} from '@run-planner/test-fixtures/surface';
import {
  createCompleteFGProject,
  createGoldenFGHIProject,
  createGoldenFGHProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenFStartId,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import { BiomeWorkspace } from '@planner/ui/editor/biome/BiomeWorkspace';
import { RunStateLauncher } from '@planner/ui/editor/biome/RunStateSheet';
import userEvent from '@testing-library/user-event';
import {
  doorsEditor,
  expandDoors,
  leaveOptionNames,
  openLeavePicker,
  renderWorkspace,
  workspaceBiome,
  workspaceProjection,
} from '@planner-test/support/biome-workbench';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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
    for (let step = 0; step < 12 && !place.test(announced()); step += 1)
      fireEvent.keyDown(handle, { key });
    if (place.test(announced())) break;
    fireEvent.keyDown(handle, { key: 'Home' });
  }
  if (!place.test(announced())) throw new Error(`${row} has no place ${String(place)}`);
  fireEvent.click(handle);
}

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

/** The open room's workbench, known by its tab list. */
function roomWorkbench(inspector: HTMLElement): HTMLElement | null {
  return within(inspector).queryByRole('tablist', { name: 'Room workbench' });
}

/** The open door decision's workbench, in the inspector's door popover. */
function doorWorkbench(inspector: HTMLElement): HTMLElement | null {
  return inspector.ownerDocument.querySelector<HTMLElement>('[data-batch-kind]');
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
  const button = container.querySelector<HTMLButtonElement>('[data-kind="hubDecision"] button');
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
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Underworld'),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
  });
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
  for (const occurrenceId of [combat]) {
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(biome, occurrenceId),
      value: { rewardType: 'MaxHealthDrop' },
    });
  }
  return { owner, project: authorTestTraitsAndRequiredItems(project), start };
}

function inactiveOccurrenceDetails(node: WorkspaceNode): WorkspaceNode {
  if (node.kind !== 'occurrenceWorkbench') return node;
  return { ...node, room: { ...node.room, detailsActive: false } };
}

function withoutWorkspaceEntry({ entry, ...biome }: WorkspaceBiome): Omit<WorkspaceBiome, 'entry'> {
  void entry;
  return biome;
}

describe('BiomeWorkspace', () => {
  it("authors the required Tartarus non-goal limit with numbered radios on its entry room's Overview", async () => {
    const view = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'I');
    const entry = workspaceBiome(view.application, 'Underworld', 'I').entry;
    if (entry === undefined) throw new Error('I entry room is missing');
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(
          createOccurrenceAddress(createBiomeAddress('Underworld', 'I'), entry.room.occurrenceId),
        ),
      ),
    );
    const group = screen.getByRole('radiogroup', { name: 'Rolled non-goal limit' });
    expect(group.getAttribute('aria-required')).toBe('true');
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.parentElement?.textContent),
    ).toEqual(['3', '4', '5', '6']);
    await view.user.click(within(group).getByRole('radio', { name: '5' }));
    expect(within(group).getByRole('radio', { name: '5' })).toHaveProperty('checked', true);
    expect(
      workspaceBiome(view.application, 'Underworld', 'I').fields.find(
        (field) => field.key === 'maxNonGoalRewards',
      )?.value,
    ).toBe(5);
  });

  it('repairs an uncommitted Chaos continuation finding through its open doors to the Hub', async () => {
    const occurrenceId = createOccurrenceId('biome-workspace-hub-chaos');
    const owner = createExitDecisionAddress(nBiome, { kind: 'occurrence', occurrenceId });
    let project = applyProjectCommand(loadSurfaceNEntryFrontierResolvedProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision: createExitDecisionAddress(nBiome, {
        kind: 'occurrence',
        occurrenceId: nOccurrenceIds.preHub,
      }),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'AddChaos',
      additional: createAdditionalExitAddress(nBiome, nOccurrenceIds.opening, 'chaos'),
      occurrenceId,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(nBiome, {
        kind: 'occurrence',
        occurrenceId: nOccurrenceIds.opening,
      }),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    project = authorTestTraitsAndRequiredItems(project);
    const view = renderWorkspace(project, 'Surface', 'N');
    const finding = view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) =>
          candidate.code === 'targetMissing' &&
          semanticAddressKey(candidate.origin) ===
            semanticAddressKey(createTargetAddress(nBiome, owner.source, 'exit1')),
      );
    if (finding === undefined) throw new Error('Hub takeover door finding is missing');
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(nBiome, occurrenceId)),
      ),
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const room = screen.getByRole('button', { name: /^Door 1 room\b/ });
    expect(room.hasAttribute('inert')).toBe(false);
    expect(room.getAttribute('aria-disabled')).not.toBe('true');
    await view.user.click(room);
    const hub = within(screen.getByRole('listbox')).getByRole('option', { name: /Ephyra Hub/ });
    expect(hub.getAttribute('aria-disabled')).not.toBe('true');
    await view.user.click(hub);
    expect(screen.getByRole('region', { name: 'Ephyra Hub' })).toBeTruthy();
  });

  it('navigates a Fields cage reward finding to its picker in the source room doors', () => {
    const fieldsId = createOccurrenceId('golden-h-combat03');
    const original = createGoldenFGHProject();
    // A missing cage reward is authored on the door that offers the Fields room.
    const project: ProjectDocument = {
      ...original,
      route: {
        ...original.route,
        biomes: original.route.biomes.map((entry) =>
          entry.biomeKey !== 'H' || entry.topology === null
            ? entry
            : {
                ...entry,
                topology: {
                  ...entry.topology,
                  occurrences: entry.topology.occurrences.map((room) =>
                    room.occurrenceId !== fieldsId || room.state.kind !== 'fieldsCombat'
                      ? room
                      : {
                          ...room,
                          state: { ...room.state, cages: { ...room.state.cages, cage1: null } },
                        },
                  ),
                },
              },
        ),
      },
    };
    const view = renderWorkspace(project, 'Underworld', 'H');
    const cage = createLocalRewardAddress(goldenHBiome, fieldsId, 'cages', 'cage1');
    const finding = view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) =>
          candidate.code === 'rewardMissing' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(cage),
      );
    if (finding === undefined) throw new Error('missing cage reward finding');
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const picker = [...document.querySelectorAll<HTMLElement>('[data-semantic-owner]')].find(
      (element) => element.dataset.semanticOwner === semanticAddressKey(cage),
    );
    if (picker === undefined) throw new Error('cage reward picker is not mounted');
    expect(picker.getAttribute('data-selected-finding')).toBe('true');
    expect(document.activeElement).toBe(picker);
  });

  it('uses the finding origin for its complete destination instead of redirected focus metadata', () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createCompleteFGProject()));
    const projection = workspaceProjection(application);
    const biome = projection.route.biomes.find((candidate) => candidate.biomeKey === 'F');
    if (biome === undefined) throw new Error('F workspace is missing');
    const redirected = [...projection.focusByOwner.values()].find(
      (destination) =>
        destination.roomTab === 'actions' &&
        semanticAddressKey(destination.ownerAddress) !==
          semanticAddressKey(destination.focusAddress),
    );
    if (redirected === undefined)
      throw new Error('a redirected Room Timeline destination is missing');
    const focusedDestination = projection.focusByOwner.get(
      semanticAddressKey(redirected.focusAddress),
    );
    if (focusedDestination === undefined)
      throw new Error('redirected focus destination is missing');
    const focusByOwner = new Map(projection.focusByOwner);
    focusByOwner.set(
      semanticAddressKey(redirected.focusAddress),
      Object.freeze({ ...focusedDestination, roomTab: 'overview' as const }),
    );
    const view = render(
      <Provider store={application.store}>
        <BiomeWorkspace
          biome={biome}
          focusByOwner={focusByOwner}
          interactions={projection.interactions}
          runStateLaunchers={projection.runStateLaunchers}
        />
      </Provider>,
    );
    const selection = {
      focusAddress: redirected.focusAddress,
      key: 'redirected-finding',
      origin: redirected.ownerAddress,
      traitDialogTarget: redirected.traitDialogTarget ?? null,
      levelResolutionDialogTarget: redirected.levelResolutionDialogTarget ?? null,
    } as const;

    act(() => application.store.dispatch(findingSelected(selection)));
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(selectedRailMarkerKeys(view.container)).toEqual(
      redirected.selectedRailKey === undefined ? [] : [redirected.selectedRailKey],
    );

    return view.unmount();
  });

  it('reapplies a repeated finding tab request after the user changes tabs', async () => {
    const view = renderWorkspace(createCompleteFGProject(), 'Underworld', 'F');
    const projection = workspaceProjection(view.application);
    const destination = [...projection.focusByOwner.values()].find(
      (candidate) => candidate.roomTab === 'actions',
    );
    if (destination === undefined) throw new Error('a Room Timeline destination is missing');
    const selection = {
      focusAddress: destination.focusAddress,
      key: 'repeat-finding',
      origin: destination.ownerAddress,
      traitDialogTarget: destination.traitDialogTarget ?? null,
      levelResolutionDialogTarget: destination.levelResolutionDialogTarget ?? null,
    } as const;

    act(() => view.application.store.dispatch(findingSelected(selection)));
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    expect(screen.getByRole('tab', { name: 'Room Overview' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    act(() => view.application.store.dispatch(findingSelected(selection)));
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('reapplies a repeated finding Hub tab request', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const projection = workspaceProjection(view.application);
    const destination = [...projection.focusByOwner.values()].find(
      (candidate) => candidate.hubTab === 'timeline',
    );
    if (destination === undefined) throw new Error('a Hub Timeline destination is missing');
    const selection = {
      focusAddress: destination.focusAddress,
      key: 'repeat-hub-finding',
      origin: destination.ownerAddress,
      traitDialogTarget: destination.traitDialogTarget ?? null,
      levelResolutionDialogTarget: destination.levelResolutionDialogTarget ?? null,
    } as const;

    act(() => view.application.store.dispatch(findingSelected(selection)));
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    await view.user.click(screen.getByRole('tab', { name: 'Hub Overview' }));
    expect(screen.getByRole('tab', { name: 'Hub Overview' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    act(() => view.application.store.dispatch(findingSelected(selection)));
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('binds an incomplete Hub visit finding to its next visit picker and repairs it there', async () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(['combat05', 'miniBoss01']),
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    const findingForNextVisit = () => {
      const finding = view.application.store
        .getState()
        .projectWorkspace.assembly!.evaluation.findings.find(
          (candidate) => candidate.code === 'hubVisitOrderIncomplete',
        );
      if (finding === undefined) throw new Error('incomplete Hub visit finding is missing');
      return finding;
    };
    const initialFinding = findingForNextVisit();
    expect(semanticAddressKey(initialFinding.origin)).toBe(
      semanticAddressKey(createHubVisitAddress(nBiome, 'hub', 3)),
    );

    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(initialFinding), origin: initialFinding.origin }),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const picker = screen.getByRole('button', { name: 'Visit 3 room' });
    expect(picker.getAttribute('data-semantic-owner')).toBe(
      semanticAddressKey(createHubVisitAddress(nBiome, 'hub', 3)),
    );
    expect(picker.getAttribute('data-has-findings')).toBe('true');
    expect(picker.getAttribute('data-selected-finding')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(picker));
    await view.user.click(picker);
    await view.user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: /Combat 01/ }),
    );
    await waitFor(() =>
      expect(semanticAddressKey(findingForNextVisit().origin)).toBe(
        semanticAddressKey(createHubVisitAddress(nBiome, 'hub', 4)),
      ),
    );

    const repeatedFinding = findingForNextVisit();
    act(() =>
      view.application.store.dispatch(
        findingSelected({
          key: semanticFindingKey(repeatedFinding),
          origin: repeatedFinding.origin,
        }),
      ),
    );
    const nextPicker = screen.getByRole('button', { name: 'Visit 4 room' });
    expect(nextPicker.getAttribute('data-selected-finding')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(nextPicker));
  });

  it('routes the combined Hub action finding to the unused fountain and repairs it there', async () => {
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(nVisitSlotKeys, null),
    });
    const fountain = createHubFountainAddress(nBiome, 'hub');
    const view = renderWorkspace(project, 'Surface', 'N');
    const finding = view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) => candidate.code === 'hubVisitOrderIncomplete',
      );
    if (finding === undefined) throw new Error('combined Hub action finding is missing');
    expect(finding.origin).toEqual(fountain);
    expect(presentFinding(finding).title).toBe('Use the Hub fountain');

    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const use = screen.getByRole('button', { name: 'Use Fountain' });
    expect(use.getAttribute('data-has-findings')).toBe('true');
    expect(
      [...document.querySelectorAll('[data-has-findings="true"]')].filter(
        (element) => element.getAttribute('data-semantic-owner') === semanticAddressKey(fountain),
      ),
    ).toEqual([use]);
    await view.user.click(use);
    await view.user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: 'Visit 6' }),
    );
    await waitFor(() =>
      expect(
        view.application.store
          .getState()
          .projectWorkspace.assembly!.evaluation.findings.some(
            (candidate) => candidate.code === 'hubVisitOrderIncomplete',
          ),
      ).toBe(false),
    );
  });

  it("moves the fountain between a stay's rerolls with its reorder handle", async () => {
    const hub = createHubDecisionAddress(nBiome, 'hub');
    const withCard = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: { kind: 'route', routeKey: 'Surface' },
      arcanaKeys: ['DoorReroll'],
    });
    // The fountain is used first, then two presses before Visit 1.
    const project = ['combat03', 'combat09'].reduce(
      (current, hubSlotKey) =>
        applyProjectCommand(current, catalog, {
          kind: 'InsertHubReroll',
          hub,
          hubSlotKey,
          reward: { rewardType: 'MaxHealthDropBig' },
          index: rerollAppendIndex(current, { kind: 'hubStay', hub, precedingVisitCount: 0 })!,
        }),
      withCard,
    );
    const view = renderWorkspace(project, 'Surface', 'N');
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createHubFountainAddress(nBiome, 'hub')),
      ),
    );
    const details = await screen.findByRole('region', { name: 'Ephyra Hub timeline' });
    const list = within(details).getByRole('region', { name: 'Entry rerolls' });
    expect(within(list).getByRole('button', { name: 'Reorder Fountain' })).toBeTruthy();
    keyboardReorder(details, 'Fountain', /^Before Reroll 2/);
    const actions = () => {
      const decision = view.application.store
        .getState()
        .projectWorkspace.assembly!.project.route.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.decisions.find((candidate) => candidate.kind === 'hub');
      return decision?.kind === 'hub' ? decision.actions.slice(0, 3).map((a) => a.kind) : [];
    };
    await waitFor(() => expect(actions()).toEqual(['reroll', 'useFountain', 'reroll']));
    // The fountain row now stands between the two presses in the same list, each read verb first.
    const listed = [
      ...within(details)
        .getByRole('region', { name: 'Entry rerolls' })
        .querySelectorAll<HTMLElement>('.room-rerolls-list > li'),
    ];
    expect(listed.map((row) => row.querySelector('.room-reroll-verb')?.textContent)).toEqual([
      'Reroll',
      'Use',
      'Reroll',
    ]);
    expect(within(listed[1]!).getByRole('img', { name: 'Fountain' })).toBeTruthy();
    // Keyboard focus stays on the moved row's reorder handle.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(details).getByRole('button', { name: 'Reorder Fountain' }),
      ),
    );
    keyboardReorder(details, 'Reroll 1', /^After Reroll 2/);
    await waitFor(() => expect(actions()).toEqual(['useFountain', 'reroll', 'reroll']));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(details).getByRole('button', { name: 'Reorder Reroll 2' }),
      ),
    );
    // Moved to the next stay, it keeps focus too.
    keyboardReorder(details, 'Fountain', /^Visit 1\b/);
    await waitFor(() => expect(actions()).toEqual(['reroll', 'reroll', 'roomVisit']));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(details).getByRole('button', { name: 'Reorder Fountain' }),
      ),
    );
  });

  it('routes a Hub board reroll finding to its stay on the Timeline', async () => {
    const hub = createHubDecisionAddress(nBiome, 'hub');
    // Without the card, the press after the first visit is refused.
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'InsertHubReroll',
      hub,
      hubSlotKey: 'combat03',
      reward: { rewardType: 'MaxHealthDropBig' },
      index: rerollAppendIndex(loadSurfaceNProject(), {
        kind: 'hubStay',
        hub,
        precedingVisitCount: 1,
      })!,
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    const finding = view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) => candidate.origin.kind === 'hubReroll',
      );
    if (finding === undefined) throw new Error('Hub reroll finding is missing');
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const details = screen.getByRole('region', { name: 'Ephyra Hub timeline' });
    // Without the card only the stay holding the press shows its list.
    expect(within(details).getAllByRole('region', { name: / rerolls$/ })).toHaveLength(1);
    const afterFirstVisit = within(details).getByRole('region', { name: 'Visit 1 rerolls' });
    const reward = within(afterFirstVisit).getByRole('button', { name: /^Reroll 1 reward/ });
    expect(reward.closest('[data-selected-finding="true"]')).not.toBeNull();
    const remove = within(afterFirstVisit).getByRole('button', { name: 'Remove reroll 1' });
    expect(remove).not.toHaveProperty('disabled', true);
    await view.user.click(remove);
    await waitFor(() =>
      expect(
        view.application.store
          .getState()
          .projectWorkspace.assembly!.evaluation.findings.some(
            (candidate) => candidate.origin.kind === 'hubReroll',
          ),
      ).toBe(false),
    );
  });

  it.each([
    ['after the third visit', nVisitSlotKeys, 3],
    ['after the final visit', nVisitSlotKeys, 6],
  ] as const)(
    'routes a missing Phial target to the Hub Timeline fountain row %s',
    async (_case, visits, afterVisits) => {
      const withPhial = applyProjectCommand(loadSurfaceNProject(), catalog, {
        kind: 'ReplaceStartingKeepsake',
        selection: createRouteStartKeepsakeSelectionAddress('Surface'),
        keepsakeKey: 'FountainRarityKeepsake',
      });
      const project = applyProjectCommand(withPhial, catalog, {
        kind: 'ReplaceHubActionOrder',
        hub: createHubDecisionAddress(nBiome, 'hub'),
        actions: hubVisitActions(visits, afterVisits),
      });
      const outcome = createFountainRarityOutcomeAddress(createHubFountainAddress(nBiome, 'hub'));
      const view = renderWorkspace(project, 'Surface', 'N');
      const finding = view.application.store
        .getState()
        .projectWorkspace.assembly!.evaluation.findings.find(
          (candidate) => candidate.code === 'fountainRarityResultMissing',
        );
      if (finding === undefined) throw new Error('missing Phial target finding is absent');
      expect(finding.origin).toEqual(outcome);

      act(() =>
        view.application.store.dispatch(
          findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
        ),
      );
      const details = await screen.findByRole('region', { name: 'Ephyra Hub timeline' });
      const controls = details.querySelector<HTMLElement>('.hub-timeline-fountain');
      if (controls === null) throw new Error('the Hub Timeline fountain row is missing');
      const target = Array.from(
        document.querySelectorAll<HTMLElement>('[data-semantic-owner]'),
      ).find(
        (element) => element.getAttribute('data-semantic-owner') === semanticAddressKey(outcome),
      );
      if (target === undefined) throw new Error('Phial outcome target is not rendered');
      expect(controls.contains(target)).toBe(true);
      expect(target.getAttribute('data-selected-finding')).toBe('true');
      expect(target.closest('[inert]')).toBeNull();
      await view.user.click(
        await screen.findByText(catalog.traits.byKey['HermesWeaponBoon']?.label ?? ''),
      );
      await waitFor(() =>
        expect(
          view.application.store
            .getState()
            .projectWorkspace.assembly!.evaluation.findings.some(
              (candidate) => candidate.code === 'fountainRarityResultMissing',
            ),
        ).toBe(false),
      );
    },
  );

  it('opens the used fountain as its row in its stay on the Hub Timeline', async () => {
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(nVisitSlotKeys, 3),
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createHubFountainAddress(nBiome, 'hub')),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const visits = await screen.findByRole('region', { name: 'Ephyra Hub timeline' });
    const fountains = visits.querySelectorAll<HTMLElement>('.hub-timeline-fountain');
    expect(fountains).toHaveLength(1);
    const segment = fountains[0]!.closest<HTMLElement>('.hub-segment')!;
    expect(within(segment).getByRole('button', { name: 'Visit 3' })).toBeTruthy();
    // A Phial target appears only while the Aromatic Phial is equipped.
    expect(within(fountains[0]!).queryByRole('button', { name: /^Phial target/ })).toBeNull();
    expect(within(fountains[0]!).getByRole('button', { name: 'Reorder Fountain' })).toBeTruthy();
  });

  it('opens an available Run State sheet without changing inspector selection or authored history, and restores launcher focus on close', async () => {
    const evaluationEvents: string[] = [];
    const application = createApplication({
      observeEvaluationWork: (event) => evaluationEvents.push(event.kind),
    });
    const { user } = renderWorkspace(createCompleteFGProject(), 'Underworld', 'F', application);
    const launcher = screen.getAllByRole('button', { name: 'Run State' })[0];
    if (launcher === undefined) throw new Error('available Run State launcher is missing');
    const beforeHistory = application.store.getState().projectWorkspace.history!;
    const beforeFocus = application.store.getState().editorSession.focusedSemanticOwner;
    const beforePanel = application.store.getState().editorSession.activePanel;
    const beforeEvaluationEvents = [...evaluationEvents];

    await user.click(launcher);
    const sheet = screen.getByRole('region', { name: /State before/ });
    // A moment inside its room names the room alone.
    expect(within(sheet).getByRole('heading', { level: 2 }).textContent).toBe('Before Postboss');
    const tabs = ['Overview', 'Effects', 'Keepsakes', 'Arcana', 'Fear', 'More Info'];
    expect(
      within(sheet)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(tabs);
    const overview = within(sheet).getByRole('tabpanel', { name: 'Overview' });
    const rowRight = (scope: HTMLElement, name: string) =>
      within(scope)
        .getByText(name, { selector: '.run-state-row-name' })
        .closest('.run-state-row')
        ?.querySelector('.run-state-row-right')?.textContent;
    expect(rowRight(overview, 'Max Health')).toMatch(/^\d+$/);
    expect(rowRight(overview, 'Armor')).toMatch(/^\d+$/);
    expect(within(overview).getByRole('heading', { name: 'Keepsake' })).toBeTruthy();
    const traits = within(overview).getByRole('list', { name: 'Traits' });
    expect(rowRight(traits, 'Nova Strike')).toBe('Common · Lv. 2');
    expect(rowRight(traits, 'Wicked Thrasher')).toBe('');
    expect(traits.textContent).not.toContain('ApolloWeaponBoon');
    await user.click(within(sheet).getByRole('tab', { name: 'Effects' }));
    expect(
      within(within(sheet).getByRole('tabpanel', { name: 'Effects' })).getByText('Nothing active'),
    ).toBeTruthy();
    expect(
      within(sheet)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(tabs);
    await user.keyboard('{End}');
    const moreInfo = within(sheet).getByRole('tabpanel', { name: 'More Info' });
    expect(
      within(moreInfo).getByRole('heading', { name: 'Gods in pool' }).closest('section')
        ?.textContent,
    ).toContain('Apollo');
    expect(within(moreInfo).getByText('biomeDepthCache')).toBeTruthy();
    const bag = within(moreInfo).getByRole('heading', { name: 'Major Reward' }).closest('article')!;
    expect(within(bag).getByText('RunProgress')).toBeTruthy();
    expect(rowRight(bag, 'Remaining')).toBe('x3');
    await user.keyboard('{ArrowRight}');
    expect(within(sheet).getByRole('tabpanel', { name: 'Overview' })).toBeTruthy();
    expect(document.activeElement).toBe(within(sheet).getByRole('tab', { name: 'Overview' }));
    expect(sheet.getAttribute('aria-modal')).toBeNull();
    expect(application.store.getState().projectWorkspace.history!).toBe(beforeHistory);
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(beforeFocus);
    expect(application.store.getState().editorSession.activePanel).toEqual(beforePanel);

    await user.click(within(sheet).getByRole('button', { name: 'Close Run State' }));
    expect(screen.queryByRole('region', { name: /State before/ })).toBeNull();
    expect(document.activeElement).toBe(launcher);
    expect(evaluationEvents).toEqual(beforeEvaluationEvents);

    await user.click(launcher);
    expect(screen.getByRole('tabpanel', { name: 'Overview' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: /State before/ })).toBeNull();
    expect(document.activeElement).toBe(launcher);
  });

  it('renders an engine-unavailable Run State launcher as disabled and never opens its sheet', async () => {
    const application = createApplication();
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <RunStateLauncher
          launcher={{
            availability: 'unavailable',
            owner: createRoomRunStateCheckpointAddress(
              createOccurrenceAddress(goldenFBiome, goldenFStartId),
              { kind: 'roomEntered' },
            ),
            title: 'Opening',
          }}
        />
      </Provider>,
    );
    const launcher = screen.getByRole('button', { name: 'Run State' });
    if (!(launcher instanceof HTMLButtonElement))
      throw new Error('Run State launcher is not a button');
    expect(launcher.disabled).toBe(true);
    expect(launcher.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText(/Run State is unavailable/)).toBeNull();
    await user.click(launcher);
    expect(application.store.getState().editorSession.runStateTarget ?? null).toBeNull();
  });

  it('shows the automatic N entry in the rail without a start step', () => {
    renderWorkspace(emptyProject('Surface', 1), 'Surface', 'N');

    const structure = screen.getByRole('region', { name: 'Ephyra route structure' });
    expect(within(structure).queryByRole('button', { name: /Start biome/ })).toBeNull();
    expect(within(structure).getByRole('button', { name: /Opening/ })).toBeTruthy();
  });

  it('creates F generically and leaves room identity authoring in the Opening Overview', async () => {
    const project = applyProjectCommand(emptyProject('Underworld', 1), catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'WeaponUpgrade' },
    });
    const view = renderWorkspace(project, 'Underworld', 'F');

    expect(screen.queryByRole('button', { name: 'Room' })).toBeNull();
    expect(screen.queryByText('Choose room to show reward')).toBeNull();
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(inspector).getByRole('button', { name: 'Starting room' }));
    await view.user.click(within(screen.getByRole('listbox')).getAllByRole('option')[0]!);

    const identity = await screen.findByRole('region', { name: 'Start room configuration' });
    expect(within(identity).getByRole('button', { name: 'Room' })).toBeTruthy();
    expect(within(identity).queryByLabelText('Reward')).toBeNull();
    const plan = view.application.store
      .getState()
      .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'F');
    expect(plan?.topology?.occurrences[0]?.gameName).toBe('F_Opening01');

    await view.user.click(within(identity).getByRole('button', { name: 'Room' }));
    expect(within(await screen.findByRole('listbox')).getAllByRole('option')).toHaveLength(3);
  });

  it('repairs an imported fixed null entry through the declared room picker', async () => {
    const created = emptyProject('Surface', 1);
    let project = decodeProjectDocument(
      {
        ...created,
        route: {
          ...created.route,
          biomes: created.route.biomes.map((biome) => ({ ...biome, topology: null })),
        },
      },
      catalog,
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Surface'),
      value: { rewardType: 'WeaponUpgrade' },
    });
    const view = renderWorkspace(project, 'Surface', 'N');
    await view.user.click(screen.getByRole('button', { name: 'Starting room' }));
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(1);
    await view.user.click(options[0]!);
    expect(
      view.application.store.getState().projectWorkspace.history!.present.route.biomes[0]?.topology
        ?.occurrences,
    ).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Start room configuration' })).toBeNull();
  });

  it('waits a later Dream entry choice behind an earlier biome', () => {
    const project = createProjectDocument(catalog, {
      projectId: 'later-dream-entry-ui',
      routeKey: 'Dream',
      itineraryBiomeKeys: ['G', 'F'],
      configuredBiomeCount: 2,
    });
    renderWorkspace(project, 'Dream', 'F');
    // An earlier biome stops the walk: this one waits, its start unshown.
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(within(inspector).queryByRole('button', { name: 'Starting room' })).toBeNull();
    expect(inspector.querySelector('article[data-not-reached]')).not.toBeNull();
  });

  it('renders Ephyra primary rewards on fixed stages, decision selections, and authored Hub visits', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const biome = workspaceBiome(view.application, 'Surface', 'N');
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
    const hub = biome.rail.find(
      (entry): entry is Extract<(typeof biome.rail)[number], { readonly kind: 'hubGroup' }> =>
        entry.kind === 'hubGroup',
    );
    const firstVisit = hub?.visits[0];
    if (
      opening?.kind !== 'node' ||
      opening.node.kind !== 'occurrenceWorkbench' ||
      opening.mainReward === undefined ||
      preHubDecision?.kind !== 'node' ||
      preHubDecision.selectedTarget?.reward === undefined ||
      firstVisit?.room.reward === undefined
    ) {
      throw new Error('Ephyra rail primary-reward entries are missing');
    }

    expect(railButtonForMarker(view.container, opening.marker.focusKey).textContent).toContain(
      opening.mainReward.label,
    );
    expect(
      railButtonForMarker(view.container, preHubDecision.marker.focusKey).textContent,
    ).toContain(preHubDecision.selectedTarget.reward.label);
    expect(railButtonForMarker(view.container, firstVisit.marker.focusKey).textContent).toContain(
      firstVisit.room.reward.label,
    );
    // The Hub's circle carries its Location, like a room's.
    expect(
      view.container.querySelector<HTMLElement>('[data-kind="hubDecision"]')?.dataset.step,
    ).toBe('3');
    await view.user.click(hubRailButton());
    await view.user.click(screen.getByRole('tab', { name: 'Hub Timeline' }));
    expect(hintOf(screen.getByRole('button', { name: 'Visit 1 room' }))).toContain(
      firstVisit.node.room.label,
    );
  });

  it('uses a selected decision rail stop to open its continuation occurrence stage', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const biome = workspaceBiome(view.application, 'Surface', 'N');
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
    if (
      opening?.kind !== 'node' ||
      preHubDecision?.kind !== 'node' ||
      (preHubDecision.node.kind !== 'ordinaryBatch' && preHubDecision.node.kind !== 'mixedBatch')
    ) {
      throw new Error('N Opening or Pre-Hub rail stop is missing');
    }
    const preHub = preHubDecision.node.targets.find(
      (target) => target.selected && target.room.gameName === 'N_PreHub01',
    );
    if (preHub === undefined) throw new Error('N selected Pre-Hub continuation is missing');

    await view.user.click(railButtonForMarker(view.container, opening.marker.focusKey));
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(within(inspector).getByRole('heading', { level: 3, name: 'Opening' })).toBeTruthy();

    await view.user.click(railButtonForMarker(view.container, preHubDecision.marker.focusKey));
    expect(within(inspector).getByRole('heading', { level: 3, name: 'Pre-Hub' })).toBeTruthy();
    expect(
      within(inspector).getByRole('region', { name: 'Incoming reward' }).textContent,
    ).toContain('Boon · Ares');
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      preHub.room.marker.address,
    );
    expect(
      railButtonForMarker(view.container, preHubDecision.marker.focusKey).dataset.selected,
    ).toBe('true');
  });

  it('routes a keyboard-selected Hub rail visit to its occurrence-owned local detail workbench', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    await view.user.click(hubRailButton());
    const visit = screen.getByRole('button', { name: /Visit 3.*Combat 02/ });
    act(() => visit.focus());
    await view.user.keyboard('{Enter}');

    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createOccurrenceAddress(nBiome, nOccurrenceId('combat02')),
    );

    expect(screen.getByRole('heading', { level: 3, name: 'Combat 02' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Incoming reward' }).textContent).toContain(
      'Big Max Magick',
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    expect(screen.queryByText('Door 558353')).toBeNull();
    // Its side doors are among the Overview's spawns.
    expect(
      within(screen.getByRole('region', { name: 'Spawns' })).getByRole('region', {
        name: 'Side doors',
      }),
    ).toBeTruthy();
    expect(screen.getByLabelText('Open Side Room 01')).toBeTruthy();
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(inspector.querySelector('.biome-inspector-heading')).toBeNull();
    expect(within(inspector).getAllByRole('button', { name: /^Reward(: |$)/ })).toHaveLength(2);
    await view.user.click(within(inspector).getByRole('checkbox', { name: 'Open Side Room 03' }));
    const localVisit = view.application.store
      .getState()
      .projectWorkspace.history!.present.route?.biomes.find(
        (candidate) => candidate.biomeKey === 'N',
      )
      ?.topology?.decisions.find(
        (decision) =>
          decision.kind === 'localVisit' &&
          decision.sourceOccurrenceId === nOccurrenceId('combat02'),
      );
    expect(
      localVisit?.kind === 'localVisit'
        ? localVisit.targetsBySlot.sideDoor2?.generation
        : undefined,
    ).toBe('notGenerated');
    expect(within(inspector).queryByRole('button', { name: 'Open Side Room 01' })).toBeNull();
  });

  it('renders entered side rooms beneath their Hub visit and focuses the side workbench', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const biome = workspaceBiome(view.application, 'Surface', 'N');
    const hub = biome.rail.find(
      (entry): entry is Extract<(typeof biome.rail)[number], { readonly kind: 'hubGroup' }> =>
        entry.kind === 'hubGroup',
    );
    const parentVisit = hub?.visits.find(
      (visit) => visit.node.room.occurrenceId === nOccurrenceId('combat05'),
    );
    const sideVisit = parentVisit?.sideVisits[0];
    if (sideVisit === undefined) throw new Error('entered N side visit is missing');

    await view.user.click(hubRailButton());
    const sideButton = railButtonForMarker(view.container, sideVisit.marker.focusKey);
    expect(sideButton.textContent).toContain(sideVisit.label);
    await view.user.click(sideButton);

    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      sideVisit.node.room.marker.address,
    );
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: `${sideVisit.node.room.label}`,
      }),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Room Overview' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(document.querySelector('[data-overview-section]')).not.toBeNull();
  });

  it('summarizes the Hub door reward in Overview without exposing another editor', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    await view.user.click(hubRailButton());
    await view.user.click(screen.getByRole('button', { name: /Visit 3.*Combat 02/ }));

    const inspector = screen.getByRole('complementary', { name: 'Details' });
    const historyBefore = view.application.store.getState().projectWorkspace.history!.past.length;
    expect(within(inspector).getByRole('heading', { level: 3, name: 'Combat 02' })).toBeTruthy();
    expect(
      within(inspector).getByRole('region', { name: 'Incoming reward' }).textContent,
    ).toContain('Big Max Magick');
    expect(within(inspector).queryByRole('region', { name: 'Hub reward' })).toBeNull();
    expect(within(inspector).queryByRole('button', { name: 'Edit Hub reward' })).toBeNull();
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore,
    );
  });

  it('selects the Hub rail stop whenever a Hub visit or board owner opens the Hub', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    await view.user.click(hubRailButton());
    const railVisit = screen.getByRole('button', { name: /Visit 3.*Combat 02/ });

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createHubVisitAddress(nBiome, 'hub', 3)),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(railVisit.dataset.selected).toBe('false');
    expect(hubRailButton().dataset.selected).toBe('true');

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createHubSlotAddress(nBiome, 'hub', 'combat02')),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Hub Overview' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(hubRailButton().dataset.selected).toBe('true');
    expect(screen.getByRole('button', { name: /Visit 3.*Combat 02/ }).dataset.selected).toBe(
      'false',
    );

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createIncomingRewardAddress(nBiome, nOccurrenceId('combat02'))),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Hub Overview' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(hubRailButton().dataset.selected).toBe('true');
    expect(screen.getByRole('button', { name: /Visit 3.*Combat 02/ }).dataset.selected).toBe(
      'false',
    );
  });

  it('renders ordinary rails in semantic decision order and defaults to a decision inspector', () => {
    const underworld = createGoldenFGHIProject();
    const surface = loadSurfaceNOPQProject();
    const cases = [
      [underworld, 'Underworld', 'F'],
      [underworld, 'Underworld', 'G'],
      [underworld, 'Underworld', 'H'],
      [underworld, 'Underworld', 'I'],
      [surface, 'Surface', 'O'],
      [surface, 'Surface', 'P'],
      [surface, 'Surface', 'Q'],
    ] as const;

    for (const [project, routeKey, biomeKey] of cases) {
      const view = renderWorkspace(project, routeKey, biomeKey);
      const projected = workspaceBiome(view.application, routeKey, biomeKey);
      expect(view.container.querySelector('.biome-workspace')).not.toBeNull();
      expect(screen.getByRole('region', { name: /route structure$/ })).toBeTruthy();
      expect(screen.queryByText(projected.source)).toBeNull();
      expect(railMarkerKeys(view.container)).toEqual([
        ...projected.rail.map((entry) => entry.marker.focusKey),
      ]);
      const inspector = screen.getByRole('complementary', { name: 'Details' });
      expect(doorWorkbench(inspector)).toBeNull();
      expect(roomWorkbench(inspector)).not.toBeNull();
      cleanup();
    }
  });

  it('selects the rail stop opening the default inspector room, also for a stale explicit owner', () => {
    // The retained Decision 1 default shows the Opening's doors on its Timeline.
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
      gameName: 'F_Combat01',
    });
    const view = renderWorkspace(project, 'Underworld', 'F');
    const projected = workspaceBiome(view.application, 'Underworld', 'F');
    const opening = projected.entry?.marker.focusKey;
    if (opening === undefined) throw new Error('F Opening is missing');
    expectDefaultRailSelection(view.application, view.container, opening);
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(
          createOccurrenceAddress(goldenFBiome, createOccurrenceId('stale-biome-workspace-owner')),
        ),
      ),
    );

    expect(selectedRailMarkerKeys(view.container)).toEqual([opening]);
    expect(roomWorkbench(screen.getByRole('complementary', { name: 'Details' }))).not.toBeNull();
  });

  it('updates decision rail context from the predecessor occurrence stage', async () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision: createExitDecisionAddress(pBiome, {
        kind: 'occurrence',
        occurrenceId: pOccurrenceId('P_Combat03', 1, 1),
      }),
    });
    const owner = createExitDecisionAddress(pBiome, {
      kind: 'occurrence',
      occurrenceId: pOccurrenceIds.intro,
    });
    const view = renderWorkspace(project, 'Surface', 'P');
    const projected = workspaceBiome(view.application, 'Surface', 'P');
    const railDecision = railButtonForMarker(view.container, semanticAddressKey(owner));
    const sourceOccurrence = projected.nodes.find(
      (node) =>
        node.kind === 'occurrenceWorkbench' &&
        owner.source.kind === 'occurrence' &&
        node.room.occurrenceId === owner.source.occurrenceId,
    );
    const sourceRail = projected.rail.find(
      (entry) =>
        entry.kind === 'node' &&
        sourceOccurrence !== undefined &&
        entry.node.key === sourceOccurrence.key,
    );
    if (sourceOccurrence?.kind !== 'occurrenceWorkbench' || sourceRail?.kind !== 'node') {
      throw new Error('P predecessor occurrence rail stage is missing');
    }
    await view.user.click(railButtonForMarker(view.container, sourceRail.marker.focusKey));

    const inspector = screen.getByRole('complementary', { name: 'Details' });
    const decisionNode = projected.nodes.find(
      (node) =>
        (node.kind === 'ordinaryBatch' || node.kind === 'mixedBatch') &&
        semanticAddressKey(node.owner) === semanticAddressKey(owner),
    );
    if (decisionNode?.kind !== 'ordinaryBatch' && decisionNode?.kind !== 'mixedBatch') {
      throw new Error('P selected room decision is missing');
    }
    const picked = decisionNode.targets.find((target) => target.selected);
    if (picked === undefined) throw new Error('P selected room is missing');
    const beforeText = railDecision.textContent;
    await view.user.click(within(inspector).getByRole('tab', { name: 'Room Timeline' }));
    const doors = expandDoors(inspector);
    const pickedDoor = within(doors).getByRole('article', {
      name: `${picked.door.room.label} room offer`,
    });
    await view.user.click(within(pickedDoor).getByRole('button', { name: /^Reward(: |$)/ }));
    const replacement = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find(
        (option) =>
          option.getAttribute('aria-disabled') !== 'true' &&
          option.getAttribute('data-selected-value') !== 'true' &&
          !/Boon|Devotion|Blind Box/.test(option.textContent ?? ''),
      );
    if (replacement === undefined) throw new Error('P picked room has no replacement reward');
    await view.user.click(replacement);

    expect(railDecision.textContent).not.toBe(beforeText);
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      sourceOccurrence.room.marker.address,
    );
  });

  it('keeps the stop opening the source room selected when its next physical target takes focus', async () => {
    // The last ordinary room is reached, its doors re-created without a room picked.
    const room = goldenFOccurrenceId(9, 1);
    const owner = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: room,
    });
    let project = applyProjectCommand(authorLegalTraitOffers(createCompleteFGProject()), catalog, {
      kind: 'RemoveExitDecision',
      decision: owner,
    });
    project = applyProjectCommand(project, catalog, { decision: owner, kind: 'CreateBatch' });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenFBiome, owner.source),
      storeKey: 'RunProgress',
    });
    const view = renderWorkspace(project, 'Underworld', 'F');
    act(() => view.application.store.dispatch(semanticOwnerFocused(owner)));

    await view.user.click(screen.getByRole('button', { name: /^Door 1 room\b/ }));
    const possible = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .find((option) => option.getAttribute('data-candidate-state') !== 'impossible');
    if (possible === undefined) throw new Error('F Exit 1 has no selectable projected room');
    await view.user.click(possible);
    // The door's reward follows its room in the same edit.
    await takeRemainingSteps(view.user);

    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createTargetAddress(goldenFBiome, owner.source, 'exit1'),
    );
    // The room's doors are edited on its Timeline, which the decision before it opens.
    const structure = screen.getByRole('region', { name: /route structure$/ });
    expect(selectedRailMarkerKeys(structure)).toEqual([
      semanticAddressKey(
        createExitDecisionAddress(goldenFBiome, {
          kind: 'occurrence',
          occurrenceId: goldenFOccurrenceId(8, 1),
        }),
      ),
    ]);
  });

  it('authors the first outgoing edit atomically and undo restores provisional doors', async () => {
    const occurrenceId = goldenFStartId;
    const source = { kind: 'occurrence' as const, occurrenceId };
    const owner = createExitDecisionAddress(goldenFBiome, source);
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'RemoveExitDecision',
      decision: owner,
    });
    const view = renderWorkspace(project, 'Underworld', 'F');

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(goldenFBiome, occurrenceId)),
      ),
    );
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(roomWorkbench(inspector)).not.toBeNull();
    await view.user.click(within(inspector).getByRole('tab', { name: 'Room Timeline' }));
    const doors = expandDoors(inspector);
    expect(within(doors).getByRole('group', { name: 'Door rows' })).toBeTruthy();
    expect(within(inspector).queryByText('Continue from this room')).toBeNull();
    expect(within(doors).queryByRole('button', { name: 'Reset doors' })).toBeNull();
    const before = view.application.store.getState().projectWorkspace.history!.past.length;

    const pool = within(doors).getByRole('button', { name: 'Reward Pool' });
    await view.user.click(pool);
    const minor = within(await screen.findByRole('listbox')).getByText('Minor Reward');
    expect(minor.closest('[cmdk-item]')?.getAttribute('aria-disabled')).not.toBe('true');
    await view.user.click(minor);

    await waitFor(() => {
      expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(owner);
      expect(screen.getByRole('button', { name: /^Door 1 room\b/ })).toBeTruthy();
    });
    const authoredDecision = view.application.store
      .getState()
      .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'F')
      ?.topology?.decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          semanticAddressKey(createExitDecisionAddress(goldenFBiome, decision.source)) ===
            semanticAddressKey(owner),
      );
    if (authoredDecision?.kind !== 'exit') {
      throw new Error('direct continuation did not create its F decision');
    }
    expect(authoredDecision.normal).toMatchObject({
      kind: 'batch',
      rewardStore: { kind: 'authoredBaseStore', baseRewardStoreKey: 'MetaProgress' },
      targets: [],
    });
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      before + 1,
    );
    expect(screen.getByRole('button', { name: 'Reset doors' })).toHaveProperty('disabled', false);

    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() =>
      expect(
        view.application.store.getState().projectWorkspace.history!.present.route?.biomes[0]
          ?.topology?.decisions,
      ).toEqual([]),
    );
    const restoredInspector = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(restoredInspector).getByRole('tab', { name: 'Room Timeline' }));
    expect(
      within(expandDoors(restoredInspector)).getByRole('group', { name: 'Door rows' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reset doors' })).toBeNull();
  });

  it('renders topology-owned and fixed outgoing states on their exact N occurrences', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const details = () => screen.getByRole('complementary', { name: 'Details' });
    const openTimeline = async (address: SemanticAddress) => {
      act(() => view.application.store.dispatch(semanticOwnerFocused(address)));
      await view.user.click(within(details()).getByRole('tab', { name: 'Room Timeline' }));
    };

    // Its open doors keep the hidden return door; it is left through its side visits,
    // the last way out leading back to the Hub.
    await openTimeline(createOccurrenceAddress(nBiome, nOccurrenceId('combat02')));
    expect(
      within(expandDoors(details())).getByRole('article', { name: 'Hidden return door' }),
    ).toBeTruthy();
    const exits = within(details()).getAllByRole('listitem', { name: 'Leave room' });
    // Door 1, back to the Hub.
    expect(within(exits.at(-1)!).getByRole('button', { name: 'Exit door' }).textContent).toBe(
      '1Hub',
    );

    await openTimeline(createOccurrenceAddress(nBiome, nOccurrenceId('preboss')));
    // Its fixed exit is the Leave room picker's one way out, already picked.
    expect(
      hintOf(
        within(within(details()).getByRole('listitem', { name: 'Leave room' })).getByRole(
          'button',
          { name: 'Exit door' },
        ),
      ),
    ).toBe('Polyphemus');

    // A mid-route Postboss continues to the next biome by its display name, never
    // its internal key.
    const postboss = workspaceBiome(view.application, 'Surface', 'N').nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.kind === 'PostBoss',
    );
    if (postboss?.kind !== 'occurrenceWorkbench') throw new Error('N Postboss node is missing');
    await openTimeline(postboss.room.address);
    expect(leaveOptionNames(await openLeavePicker(view.user, details()))[0]).toBe(
      'Thessaly (picked)',
    );
  });

  it('celebrates the completed run beyond the final biome boss chain', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'Q');
    const terminal = workspaceBiome(view.application, 'Surface', 'Q').nodes.find(
      (node) =>
        node.kind === 'occurrenceWorkbench' &&
        (node.room.kind === 'PostBoss' || node.room.kind === 'Boss'),
    );
    if (terminal?.kind !== 'occurrenceWorkbench') throw new Error('Q boss chain node is missing');
    act(() => view.application.store.dispatch(semanticOwnerFocused(terminal.room.address)));
    const details = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
    const leave = within(details).getByRole('listitem', { name: 'Leave room' });
    expect(within(leave).getByText('The run is complete — congratulations.')).toBeTruthy();
    expect(within(leave).queryByText(/route boundary/)).toBeNull();
  });

  it('renders N’s entry frontiers without an unauthored Hub rail stop', () => {
    const emptyProjectDocument = emptyProject('Surface', 1);
    const emptyView = renderWorkspace(emptyProjectDocument, 'Surface', 'N');
    const emptyRail = railMarkerKeys(emptyView.container);
    const emptyWorkspace = workspaceBiome(emptyView.application, 'Surface', 'N');
    if (emptyWorkspace.frontier?.kind !== 'exitDecision') {
      throw new Error('N entry exit frontier is missing');
    }
    const openingId = emptyProjectDocument.route.biomes[0]!.topology!.startOccurrenceId;
    expect(emptyRail).toEqual([
      semanticAddressKey(createOccurrenceAddress(nBiome, openingId)),
      emptyWorkspace.frontier.marker.focusKey,
    ]);
  });

  it('replaces the terminal PreHub decision with Hub and restores it through undo and redo', async () => {
    const terminalProject = loadSurfaceNEntryFrontierResolvedProject();
    const terminalOwner = createExitDecisionAddress(nBiome, {
      kind: 'occurrence',
      occurrenceId: nOccurrenceIds.preHub,
    });
    const hub = createHubDecisionAddress(nBiome, 'hub');
    const view = renderWorkspace(terminalProject, 'Surface', 'N');
    act(() => view.application.store.dispatch(semanticOwnerFocused(terminalOwner)));

    const picker = await screen.findByRole('button', { name: /^Door 1 room\b/ });
    await view.user.click(picker);
    const action = await screen.findByText('Ephyra Hub');
    expect(
      workspaceBiome(view.application, 'Surface', 'N').nodes.some(
        (node) => node.kind === 'hubDecision',
      ),
    ).toBe(false);
    const historyBefore = view.application.store.getState().projectWorkspace.history!.past.length;

    await view.user.click(action);

    await waitFor(() => {
      expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(hub);
      expect(screen.getByRole('region', { name: 'Ephyra Hub' })).toBeTruthy();
    });
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );

    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() => {
      const restored = workspaceBiome(view.application, 'Surface', 'N').nodes.find(
        (node) =>
          node.kind === 'ordinaryBatch' &&
          semanticAddressKey(node.owner) === semanticAddressKey(terminalOwner),
      );
      expect(restored?.kind === 'ordinaryBatch' ? restored.targets : []).toHaveLength(0);
    });
    act(() => view.application.store.dispatch(semanticOwnerFocused(terminalOwner)));
    expect(await screen.findByRole('button', { name: /^Door 1 room\b/ })).toBeTruthy();

    act(() => view.application.store.dispatch(authoredProjectRedoRequested()));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Ephyra Hub' })).toBeTruthy());
  });

  it('waits the terminal Hub candidate past an invalid PreHub reward', () => {
    const preHubReward = createIncomingRewardAddress(nBiome, nOccurrenceIds.preHub);
    const invalidPrefix = applyProjectCommand(loadSurfaceNEntryFrontierResolvedProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward: preHubReward,
      value: { rewardType: 'TalentDrop' },
    });
    const terminalOwner = createExitDecisionAddress(nBiome, {
      kind: 'occurrence',
      occurrenceId: nOccurrenceIds.preHub,
    });
    const view = renderWorkspace(invalidPrefix, 'Surface', 'N');
    const terminal = workspaceBiome(view.application, 'Surface', 'N').nodes.find(
      (node) =>
        node.kind === 'ordinaryBatch' &&
        semanticAddressKey(node.owner) === semanticAddressKey(terminalOwner),
    );

    expect(
      view.application.store.getState().projectWorkspace.assembly!.evaluation.findings,
    ).toContainEqual(
      expect.objectContaining({
        code: 'rewardBagEntryUnavailable',
        origin: preHubReward,
      }),
    );
    expect(terminal?.kind === 'ordinaryBatch' ? terminal.targets : []).toHaveLength(0);

    // The Pre-Hub is past the stop: its doors, Hub candidate included, wait unshown.
    act(() => view.application.store.dispatch(semanticOwnerFocused(terminalOwner)));
    expect(screen.queryByRole('button', { name: /^Door 1 room\b/ })).toBeNull();
    expect(document.querySelector('article[data-not-reached]')).not.toBeNull();
    expect(
      workspaceBiome(view.application, 'Surface', 'N').nodes.some(
        (node) => node.kind === 'hubDecision',
      ),
    ).toBe(false);
  });

  it('resolves defensive projected defaults outside current authored projection inputs', () => {
    const { project: partialProject, start } = fTwoDoorBatchProject();
    let bareExitProject = emptyProject('Underworld', 1);
    bareExitProject = applyProjectCommand(bareExitProject, catalog, {
      kind: 'CreateStart',
      biome: goldenFBiome,
      occurrenceId: start,
      gameName: 'F_Opening01',
    });
    const decisionApplication = createApplication();
    decisionApplication.store.dispatch(authoredProjectReplaced(bareExitProject));
    const bareExitBiome = workspaceBiome(decisionApplication, 'Underworld', 'F');
    if (bareExitBiome.frontier?.kind !== 'exitDecision') {
      throw new Error('synthetic matching F exit frontier is missing');
    }
    const matchingFrontier = bareExitBiome.frontier;
    decisionApplication.store.dispatch(authoredProjectReplaced(partialProject));
    const partialBiome = workspaceBiome(decisionApplication, 'Underworld', 'F');
    const matchingDecision = partialBiome.nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'ordinaryBatch' }> =>
        node.kind === 'ordinaryBatch' &&
        semanticAddressKey(node.owner) === semanticAddressKey(matchingFrontier.owner),
    );
    if (matchingDecision === undefined) {
      throw new Error('synthetic matching F exit decision is missing');
    }
    const matchingExitDefault: WorkspaceBiome = {
      ...partialBiome,
      defaultInspectorDestination: {
        kind: 'node',
        nodeKey: matchingDecision.key,
        selectedRailKey: matchingDecision.marker.focusKey,
      },
      frontier: matchingFrontier,
    };
    const matchingExitView = renderProjectedBiome(decisionApplication, matchingExitDefault);
    expectDefaultRailSelection(
      decisionApplication,
      matchingExitView.container,
      matchingDecision.marker.focusKey,
    );
    expect(doorWorkbench(screen.getByRole('complementary', { name: 'Details' }))).not.toBeNull();
    cleanup();
    decisionApplication.dispose();

    const fApplication = createApplication();
    const fProject = createCompleteFGProject();
    fApplication.store.dispatch(authoredProjectReplaced(fProject));
    const fBiome = workspaceBiome(fApplication, 'Underworld', 'F');
    const entry = fBiome.entry;
    if (entry === undefined) throw new Error('complete F entry is missing');

    // Every real entry currently has an active occurrence workbench and an
    // empty topology publishes a start frontier. Keep the remaining fallback
    // branches explicit here without inventing impossible authored documents.
    const entryDefault: WorkspaceBiome = {
      ...fBiome,
      defaultInspectorDestination: {
        kind: 'node',
        nodeKey: entry.key,
        selectedRailKey: entry.marker.focusKey,
      },
      nodes: fBiome.nodes.map(inactiveOccurrenceDetails),
    };
    const entryView = renderProjectedBiome(fApplication, entryDefault);
    expectDefaultRailSelection(fApplication, entryView.container, entry.marker.focusKey);
    expect(roomWorkbench(screen.getByRole('complementary', { name: 'Details' }))).not.toBeNull();
    cleanup();

    const first = fBiome.nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }> =>
        node.kind === 'occurrenceWorkbench' && node.room.kind === 'PostBoss',
    );
    if (first === undefined) throw new Error('complete F completion node is missing');
    // The Postboss stays an ordinary rail stop, selected by its rail key.
    const firstNodeDefault: WorkspaceBiome = {
      ...withoutWorkspaceEntry(fBiome),
      defaultInspectorDestination: {
        kind: 'node',
        nodeKey: first.key,
        selectedRailKey: first.marker.focusKey,
      },
      nodes: [first],
      rail: fBiome.rail.filter((stop) => stop.kind === 'node' && stop.node.key === first.key),
    };
    const firstNodeView = renderProjectedBiome(fApplication, firstNodeDefault);
    const firstNodeInspector = screen.getByRole('complementary', { name: 'Details' });
    expect(selectedRailMarkerKeys(firstNodeView.container)).toEqual([first.marker.focusKey]);
    expect(
      within(firstNodeInspector).getByRole('heading', {
        level: 3,
        name: `${first.room.label}`,
      }),
    ).toBeTruthy();
    expect(within(firstNodeInspector).queryByRole('region', { name: 'Keepsake Rack' })).toBeNull();
    expect(
      within(firstNodeInspector).queryByText('This room is added automatically after the biome.'),
    ).toBeNull();
    cleanup();

    const noSubjectDefault: WorkspaceBiome = {
      ...firstNodeDefault,
      defaultInspectorDestination: null,
      nodes: [],
    };
    const noSubjectView = renderProjectedBiome(fApplication, noSubjectDefault);
    expect(selectedRailMarkerKeys(noSubjectView.container)).toEqual([]);
    expect(
      within(screen.getByRole('complementary', { name: 'Details' })).getByText(
        'Choose the first room to start this biome.',
      ),
    ).toBeTruthy();
    cleanup();
    fApplication.dispose();

    const nApplication = createApplication();
    nApplication.store.dispatch(authoredProjectReplaced(loadSurfaceNOPQProject()));
    const nBiomeWorkspace = workspaceBiome(nApplication, 'Surface', 'N');
    const hub = nBiomeWorkspace.nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'hubDecision' }> =>
        node.kind === 'hubDecision',
    );
    if (hub === undefined) throw new Error('complete N Hub node is missing');
    const hubDetailDefault: WorkspaceBiome = {
      ...nBiomeWorkspace,
      defaultInspectorDestination: {
        kind: 'node',
        nodeKey: hub.key,
        selectedRailKey: hub.marker.focusKey,
      },
      frontier: null,
      nodes: nBiomeWorkspace.nodes.filter(
        (node) =>
          node.kind !== 'occurrenceWorkbench' || node.room.occurrenceId !== nOccurrenceIds.preboss,
      ),
    };
    const hubDetailView = renderProjectedBiome(nApplication, hubDetailDefault);
    expectDefaultRailSelection(nApplication, hubDetailView.container, hub.marker.focusKey);
    expect(
      within(screen.getByRole('complementary', { name: 'Details' })).getByRole('heading', {
        level: 3,
        name: 'Ephyra Hub',
      }),
    ).toBeTruthy();
    nApplication.dispose();
  });

  it('closes the Hub Timeline with its Leave segment, which opens the Preboss', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const handoff = createExitDecisionAddress(nBiome, { kind: 'hubDecision', decisionKey: 'hub' });

    // A completed-Hub exit owner opens the Preboss, with no removal of its own.
    act(() => view.application.store.dispatch(semanticOwnerFocused(handoff)));
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(within(inspector).getByRole('heading', { name: 'Preboss' })).toBeTruthy();
    expect(within(inspector).queryByRole('button', { name: 'Remove Preboss' })).toBeNull();

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createHubDecisionAddress(nBiome, 'hub')),
      ),
    );
    await view.user.click(screen.getByRole('tab', { name: 'Hub Timeline' }));
    const timeline = screen.getByRole('region', { name: 'Ephyra Hub timeline' });
    const leave = within(timeline).getByRole('group', { name: 'Leave' });
    // Nothing in the Timeline follows the Leave segment.
    const following = [...timeline.querySelectorAll('*')].slice(
      [...timeline.querySelectorAll('*')].indexOf(leave) + 1,
    );
    expect(following.every((element) => leave.contains(element))).toBe(true);
    await view.user.click(within(leave).getByRole('button', { name: 'Open Preboss' }));
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createOccurrenceAddress(nBiome, nOccurrenceIds.preboss),
    );
    expect(within(inspector).getByRole('heading', { name: 'Preboss' })).toBeTruthy();
  });

  it('opens a visit’s room on its Timeline and returns from it to the Hub at the next visit', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const before = view.application.store.getState().projectWorkspace.history!.past.length;
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createHubDecisionAddress(nBiome, 'hub')),
      ),
    );
    await view.user.click(screen.getByRole('tab', { name: 'Hub Timeline' }));
    await view.user.click(screen.getByRole('button', { name: 'Open Combat 02' }));
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createOccurrenceAddress(nBiome, nOccurrenceId('combat02')),
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Combat 02' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );

    // Combat 02 is the third visit: its last exit returns to the fourth's picker.
    const leave = screen.getAllByRole('listitem', { name: 'Leave room' }).at(-1)!;
    await view.user.click(within(leave).getByRole('button', { name: 'Open Hub Timeline' }));
    expect(screen.getByRole('tab', { name: 'Hub Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const picker = screen.getByRole('button', { name: 'Visit 4 room' });
    await waitFor(() => expect(document.activeElement).toBe(picker));
    expect(
      screen
        .getAllByRole('region')
        .find((region) => region.getAttribute('aria-label')?.startsWith('Hub at '))
        ?.getAttribute('aria-label'),
    ).toBe('Hub at Visit 3');
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(before);
  });

  it('returns from a side room to the Hub room it opened from', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const biome = workspaceBiome(view.application, 'Surface', 'N');
    const hub = biome.rail.find(
      (entry): entry is Extract<(typeof biome.rail)[number], { readonly kind: 'hubGroup' }> =>
        entry.kind === 'hubGroup',
    );
    const parentVisit = hub?.visits.find(
      (visit) => visit.node.room.occurrenceId === nOccurrenceId('combat05'),
    );
    const sideVisit = parentVisit?.sideVisits[0];
    if (parentVisit === undefined || sideVisit === undefined)
      throw new Error('entered N side visit is missing');
    act(() =>
      view.application.store.dispatch(semanticOwnerFocused(sideVisit.node.room.marker.address)),
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const leave = screen.getByRole('listitem', { name: 'Leave room' });
    expect(within(leave).getByRole('button', { name: 'Exit door' }).textContent).toBe(
      `Back to ${parentVisit.node.room.label}`,
    );
    await view.user.click(
      within(leave).getByRole('button', { name: `Open ${parentVisit.node.room.label}` }),
    );
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createOccurrenceAddress(nBiome, nOccurrenceId('combat05')),
    );
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('waits the Hub-owned Preboss while the Hub is incomplete', () => {
    const complete = loadSurfaceNProject();
    const incomplete = applyProjectCommand(complete, catalog, {
      kind: 'ReplaceHubActionOrder',
      hub: createHubDecisionAddress(nBiome, 'hub'),
      actions: hubVisitActions(nVisitSlotKeys.slice(0, 5)),
    });
    const offer = semanticAddressKey(
      createShopOfferAddress(nBiome, nOccurrenceIds.preboss, 'MajorNonBoon'),
    );
    const offerControl = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-semantic-owner]')).find(
        (element) => element.dataset.semanticOwner === offer,
      );
    for (const [project, locked] of [
      [incomplete, true],
      [complete, false],
    ] as const) {
      const view = renderWorkspace(project, 'Surface', 'N');
      act(() =>
        view.application.store.dispatch(
          semanticOwnerFocused(createOccurrenceAddress(nBiome, nOccurrenceIds.preboss)),
        ),
      );
      // Past the Hub's stop the Preboss shows none of its content.
      const control = offerControl();
      expect(control === undefined).toBe(locked);
      expect(document.querySelector('article[data-not-reached]') !== null).toBe(locked);
      if (!locked) expect(control?.dataset.authoringLocked).toBeUndefined();
      cleanup();
    }
  });

  it('keeps direct Preboss choice inside Door 1 and out of ordinary batches', async () => {
    const first = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: goldenFOccurrenceId(10, 1),
    });
    const second = createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: goldenFStartId,
    });
    const withoutDecision = applyProjectCommand(
      authorLegalTraitOffers(createCompleteFGProject()),
      catalog,
      {
        kind: 'RemoveExitDecision',
        decision: first,
      },
    );
    let project = applyProjectCommand(withoutDecision, catalog, {
      decision: first,
      kind: 'CreateBatch',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenFBiome, first.source),
      storeKey: 'RunProgress',
    });
    const view = renderWorkspace(project, 'Underworld', 'F');

    act(() => view.application.store.dispatch(semanticOwnerFocused(first)));
    await view.user.click(screen.getByRole('button', { name: /^Door 1 room\b/ }));
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .some((option) => option.getAttribute('data-candidate-state') === 'forced'),
    ).toBe(true);

    act(() => view.application.store.dispatch(semanticOwnerFocused(second)));
    expect(screen.queryByRole('button', { name: 'Check Preboss rooms' })).toBeNull();
    expect(screen.queryByText('Add Preboss doors')).toBeNull();
  });

  it('marks a target-owned finding on the stop whose doors repair it', async () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(pBiome, pOccurrenceId('P_Combat03', 1, 1)),
      gameName: 'P_Combat02',
    });
    const view = renderWorkspace(project, 'Surface', 'P');
    const structure = screen.getByRole('region', { name: /Olympus route structure/ });
    const decision = createExitDecisionAddress(pBiome, {
      kind: 'occurrence',
      occurrenceId: pOccurrenceIds.intro,
    });
    const railDecision = Array.from(
      structure.querySelectorAll<HTMLButtonElement>('[data-workspace-node]'),
    ).find((button) => button.dataset.workspaceNode === semanticAddressKey(decision));
    if (railDecision === undefined) throw new Error('P invalid target decision is missing');
    const introKey = semanticAddressKey(createOccurrenceAddress(pBiome, pOccurrenceIds.intro));
    const railIntro = Array.from(
      structure.querySelectorAll<HTMLButtonElement>('[data-workspace-node]'),
    ).find((button) => button.dataset.workspaceNode === introKey);
    if (railIntro === undefined) throw new Error('P Intro rail stop is missing');

    // The invalid target is repaired in the Intro's doors, so the Intro carries the mark.
    expect(railIntro.dataset.findings).toBe('true');
    expect(railIntro.textContent).toContain('1 finding');
    expect(railDecision.dataset.findings).toBe('false');
    expect(railDecision.textContent).toContain('Combat 02');
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toBeNull();

    const issue = view.application.store.getState().projectWorkspace.assembly!.evaluation.issue;
    if (issue === undefined) throw new Error('P invalid target issue is missing');
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: issue.regionKey, origin: issue.owner }),
      ),
    );
    expect(selectedRailMarkerKeys(structure)).toEqual([introKey]);
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );

    expect(railDecision.getAttribute('aria-current')).toBeNull();
    await view.user.click(railDecision);
    expect(railDecision.getAttribute('aria-current')).toBe('location');
    expect(Array.from(structure.querySelectorAll('[data-workspace-node][aria-current]'))).toEqual([
      railDecision,
    ]);
    // Its room lies past the stop: only the link back to the Intro's doors shows.
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(within(inspector).queryByRole('tab')).toBeNull();
    await view.user.click(stopLink(inspector));
    expect(selectedRailMarkerKeys(structure)).toEqual([introKey]);
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const doors = expandDoors(inspector);
    expect(within(doors).getByRole('article', { name: 'Combat 02 room offer' })).toBeTruthy();
    expect(doorWorkbench(inspector)).not.toBeNull();
  });

  it("waits retained downstream room rewards past the walk's stop", () => {
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
      gameName: 'F_Combat01',
    });
    const view = renderWorkspace(project, 'Underworld', 'F');
    const retained = workspaceBiome(view.application, 'Underworld', 'F').nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'ordinaryBatch' }> =>
        node.kind === 'ordinaryBatch' &&
        node.topologyState === 'retained' &&
        node.targets.some((target) => target.room.rewardControls.length > 0),
    );
    if (retained === undefined) throw new Error('F retained downstream decision is missing');
    const target = retained.targets.find((candidate) => candidate.room.rewardControls.length > 0);
    const reward = target?.room.rewardControls[0];
    if (target === undefined || reward === undefined) {
      throw new Error('F retained downstream reward is missing');
    }

    act(() => view.application.store.dispatch(semanticOwnerFocused(reward.marker.address)));

    // Retained past the walk's stop, the room shows only that it is not reached.
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    expect(inspector.querySelector('article[data-not-reached]')).not.toBeNull();
    expect(doorWorkbench(inspector)).toBeNull();
  });

  it('focuses a fixed Story reward on its owning predecessor door', async () => {
    const project = loadSurfaceNOPQProject();
    const view = renderWorkspace(project, 'Surface', 'P');
    const storyOccurrenceId = pOccurrenceId('P_Story01', 7, 1);
    const story = workspaceBiome(view.application, 'Surface', 'P').nodes.find(
      (node): node is Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }> =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === storyOccurrenceId,
    );
    if (story === undefined) throw new Error('P Story occurrence workbench is missing');

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createIncomingRewardAddress(pBiome, storyOccurrenceId)),
      ),
    );

    // Navigation to a door owner opens the doors.
    const door = within(doorsEditor()).getByRole('article', {
      name: `${story.room.label} room offer`,
    });
    expect(within(door).queryByText('Door reward')).toBeNull();
    const rewardStatus = door.querySelector<HTMLElement>(
      '[aria-label$="door rewards"] [id$="-status"]',
    );
    if (rewardStatus === null) throw new Error('fixed Story reward status is missing');
    // A fixed reward shows as its read-only chip, named by the reward.
    expect(within(rewardStatus).getByRole('img', { name: /^Reward: .+/ })).toBeTruthy();
    expect(rewardStatus.getAttribute('tabindex')).toBe('-1');
    expect(rewardStatus.getAttribute('data-semantic-owner')).toBe(
      semanticAddressKey(createIncomingRewardAddress(pBiome, storyOccurrenceId)),
    );

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(
          createTargetAddress(
            pBiome,
            { kind: 'occurrence', occurrenceId: pOccurrenceId('P_Combat10', 6, 1) },
            'exit1',
          ),
        ),
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(rewardStatus));
  });

  it('moves keyboard focus through semantic owners without authoring a change', async () => {
    const project = createCompleteFGProject();
    const view = renderWorkspace(project, 'Underworld', 'F');
    const structure = screen.getByRole('region', { name: /route structure$/ });
    const railButtons = within(structure).getAllByRole('button');
    const target = railButtons.find((button) => button.textContent?.includes('Decision 1'));
    if (target === undefined) throw new Error('F normal batch rail node is missing');
    target.focus();
    await view.user.keyboard('{Enter}');
    const focused = view.application.store.getState().editorSession.focusedSemanticOwner;
    const decision = workspaceBiome(view.application, 'Underworld', 'F').rail.find(
      (entry) => entry.kind === 'node' && entry.label === 'Decision 1',
    );
    if (decision?.kind !== 'node') throw new Error('F Decision 1 projection is missing');
    expect(focused).toEqual(decision.focusMarker.address);
    expect(focused?.kind).toBe('occurrence');
  });

  it('navigates a guaranteed target finding to its owning decision workbench', () => {
    const target = createTargetAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId: pOccurrenceIds.intro },
      'exit1',
    );
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(pBiome, pOccurrenceId('P_Combat03', 1, 1)),
      gameName: 'P_Combat02',
    });
    const view = renderWorkspace(project, 'Surface', 'P');
    const finding = view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) =>
          candidate.code === 'targetRoomUnavailable' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(target),
      );
    if (finding === undefined) throw new Error('P invalid target finding is missing');

    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(pBiome, pOccurrenceIds.intro)),
      ),
    );
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createOccurrenceAddress(pBiome, pOccurrenceIds.intro),
    );
    const beforeInspector = screen.getByRole('complementary', { name: 'Details' });
    expect(
      within(beforeInspector).getByRole('heading', { level: 3, name: 'Entrance' }),
    ).toBeTruthy();

    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(target);
    const inspector = screen.getByRole('complementary', { name: 'Details' });
    const workbench = doorWorkbench(inspector);
    if (workbench === null) throw new Error('P target finding decision is missing');
    expect(within(workbench).getByRole('article', { name: 'Combat 02 room offer' })).toBeTruthy();
  });
});

describe('linked door in the Doors open row', () => {
  /** Focus the room whose linked door carries a pool, and open its Timeline. */
  async function openBossDoors(
    project: ProjectDocument,
    routeKey: string,
    biomeKey: string,
  ): Promise<{
    readonly bossLabel: string;
    readonly section: HTMLElement;
    readonly doors: HTMLElement;
    readonly user: ReturnType<typeof renderWorkspace>['user'];
  }> {
    const view = renderWorkspace(project, routeKey, biomeKey);
    const biome = workspaceBiome(view.application, routeKey, biomeKey);
    const stage = biome.occurrenceStages.find(
      (candidate) =>
        candidate.outgoing.kind === 'linkedDoor' && candidate.outgoing.rewardPool !== undefined,
    );
    const node = biome.nodes.find((candidate) => candidate.key === stage?.sourceOccurrenceNodeKey);
    if (stage?.outgoing.kind !== 'linkedDoor' || node?.kind !== 'occurrenceWorkbench')
      throw new Error(`${biomeKey} has no linked door with a pool`);
    act(() => view.application.store.dispatch(semanticOwnerFocused(node.room.address)));
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const section = screen.getByRole('complementary', { name: 'Details' });
    return {
      bossLabel: stage.outgoing.door.room.label,
      section,
      doors: expandDoors(section),
      user: view.user,
    };
  }

  it('authors a rolling boss pool above its one door', async () => {
    const { bossLabel, section, doors } = await openBossDoors(
      loadSurfaceNOPQProject(),
      'Surface',
      'O',
    );
    const picker = within(doors).getByRole('button', { name: 'Reward Pool' });
    const row = within(doors).getByRole('article', { name: `${bossLabel} room offer` });
    expect(within(row).getByText('Door 1')).toBeTruthy();
    expect(row.getAttribute('data-picked')).toBe('true');
    expect(within(section).getByRole('listitem', { name: 'Leave room' })).toBeTruthy();
    expect(picker.textContent).not.toContain('Select pool');
  });

  it('explains a saturated boss pool with the ledger that forced it', async () => {
    const { doors, user } = await openBossDoors(loadSurfaceNOPQProject(), 'Surface', 'P');
    await user.click(within(doors).getByRole('button', { name: 'Reward Pool' }));
    await user.click(await screen.findByRole('button', { name: 'Unavailable (1)' }));
    const excluded = within(screen.getByRole('listbox')).getByText('Major Reward');
    const item = excluded.closest('[cmdk-item]');
    expect(item?.getAttribute('data-candidate-state')).toBe('impossible');
    expect(
      within(item as HTMLElement).getByText(
        '2 of 17 entered rooms counted Minor Reward; the controller forces Minor Reward here.',
      ),
    ).toBeTruthy();
  });

  it('reports a pinned boss pool in the same place, with nothing to author', async () => {
    const { section, doors } = await openBossDoors(createGoldenFGHIProject(), 'Underworld', 'H');
    // H's boss pins its entered store at spawn.
    expect(within(doors).queryByRole('button', { name: 'Reward Pool' })).toBeNull();
    expect(within(doors).getByText('Major Reward')).toBeTruthy();
    expect(
      within(doors).getByRole('group', { name: 'Major Reward' }).getAttribute('aria-description'),
    ).toBe('Fixed for this boss');
    expect(within(section).getByRole('listitem', { name: 'Leave room' })).toBeTruthy();
  });

  it('reports a store-ignoring boss pool in the same place', async () => {
    const { section, doors } = await openBossDoors(createCompleteFGProject(), 'Underworld', 'F');
    expect(within(doors).queryByRole('button', { name: 'Reward Pool' })).toBeNull();
    expect(within(doors).getByRole('status', { name: 'Effective Pool' }).textContent).toBe('None');
    expect(
      within(doors).getByRole('group', { name: 'None' }).getAttribute('aria-description'),
    ).toBe('Ignored for this boss');
    expect(within(section).getByRole('listitem', { name: 'Leave room' })).toBeTruthy();
  });
});

/** The stop notice's link to where the plan stops. */
function stopLink(scope: ParentNode): HTMLButtonElement {
  const link = scope.querySelector<HTMLButtonElement>('[data-stop-notice] button');
  if (link === null) throw new Error('no stop notice link');
  return link;
}
