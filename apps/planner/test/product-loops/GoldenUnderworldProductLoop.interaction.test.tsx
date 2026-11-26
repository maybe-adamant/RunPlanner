// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { takeRemainingSteps } from '@planner-test/support/live-row';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createAdditionalExitAddress,
  createBatchRewardStoreAddress,
  createBiomeAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createEncounterPhaseAddress,
  createEchoLastRunBoonAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRouteStartKeepsakeSelectionAddress,
  createStartingRewardAddress,
  createTargetAddress,
  createTraitOfferAddress,
  echoLastRewardPickupEntryKey,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { simulateProject } from '@run-planner/engine/simulation';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import {
  authoredProjectCommandDispatched,
  authoredProjectRedoRequested,
  authoredProjectReplaced,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import { routePanelSelected, semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import {
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  settleTestEdit,
} from '@run-planner/test-fixtures/shared';
import {
  createGoldenFGHIProject,
  goldenHBiome,
  goldenFBiome,
  goldenGBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import { loadSurfaceNOPQProject } from '@run-planner/test-fixtures/surface';
import { renderPlannerForInteraction } from '../fixtures/renderPlanner';
import { doorsEditor, expandDoors } from '@planner-test/support/biome-workbench';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import { createMemoryProjectLibrary } from '@planner-test/support/memoryProjectLibrary';
import { saveStaged, takeLive } from '@planner-test/support/live-row';
import { queryTimelineRow, timelineRow } from '@planner-test/support/timeline-rows';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function currentWorkspace(application: ReturnType<typeof createApplication>) {
  const workspace = application.store.getState().projectWorkspace;
  if (workspace.kind !== 'openProject') throw new Error('expected an open project');
  return workspace;
}

function currentProject(application: ReturnType<typeof createApplication>) {
  return currentWorkspace(application).history.present;
}

function currentEvaluation(application: ReturnType<typeof createApplication>) {
  return currentWorkspace(application).assembly.evaluation;
}

function runStateRowRight(scope: HTMLElement, name: string): string | undefined {
  return (
    within(scope)
      .getByText(name, { selector: '.run-state-row-name' })
      .closest('.run-state-row')
      ?.querySelector('.run-state-row-right')?.textContent ?? undefined
  );
}

/** Picks the exit by its door name on the room's last Timeline row. */
async function pickExit(user: { click: (element: Element) => Promise<void> }, door: string) {
  const leave = screen.getByRole('listitem', { name: 'Leave room' });
  await user.click(within(leave).getByRole('button', { name: 'Exit door' }));
  await user.click(
    within(await screen.findByRole('listbox')).getByRole('option', {
      name: new RegExp(`^${door.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( ·|$)`),
    }),
  );
}

describe('underworld product loop', () => {
  it('shows Moon Beam banked Path progress in Run State without inventing a Hex-node editor', async () => {
    const application = createApplication();
    let project = settleTestEdit(createGoldenFGHIProject(), {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'SpellTalentKeepsake',
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'SpellDrop' },
    });
    application.store.dispatch(authoredProjectReplaced(authorTestTraitsAndRequiredItems(project)));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'Erebus' }));
    await view.user.click(screen.getByRole('button', { name: /^EntranceEvaluated/ }));
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const workbench = screen
      .getByRole('region', { name: 'Room Timeline' })
      .closest<HTMLElement>('.biome-occurrence-workbench');
    if (workbench === null) throw new Error('Opening room workbench is missing');
    await view.user.click(within(workbench).getByRole('button', { name: 'Run State' }));
    const sheet = screen.getByRole('region', {
      name: 'State before the first action in Opening 01',
    });
    await view.user.click(within(sheet).getByRole('tab', { name: 'More Info' }));
    expect(runStateRowRight(sheet, 'Path points banked')).toBe('5');
    expect(runStateRowRight(sheet, 'Path points invested')).toBe('0');
    expect(within(sheet).queryByRole('button', { name: /Hex node|Path node/i })).toBeNull();
    application.dispose();
  });

  it('projects the reached forced Zeus Boon and its still-active ordinary source in Run State', async () => {
    const application = createApplication();
    const openingReward = createStartingRewardAddress('Underworld');
    let project = settleTestEdit(createGoldenFGHIProject(), {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'ForceZeusBoonKeepsake',
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceStartingReward',
      reward: openingReward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    });
    application.store.dispatch(authoredProjectReplaced(authorTestTraitsAndRequiredItems(project)));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'Erebus' }));
    await view.user.click(screen.getByRole('button', { name: /^EntranceEvaluated/ }));
    expect(screen.getByRole('button', { name: /^EntranceEvaluated/ }).textContent).toContain(
      'Boon · Zeus',
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const workbench = screen
      .getByRole('region', { name: 'Room Timeline' })
      .closest<HTMLElement>('.biome-occurrence-workbench');
    if (workbench === null) throw new Error('Opening room workbench is missing');
    await view.user.click(within(workbench).getByRole('button', { name: 'Run State' }));
    const sheet = screen.getByRole('region', {
      name: 'State before the first action in Opening 01',
    });
    const keepsakes = within(sheet).getByRole('list', { name: 'Keepsake' });
    // The forced Zeus Boon is still pending at the Opening's first action.
    expect(runStateRowRight(keepsakes, 'Cloud Bangle')).toMatch(/^★+$/);
    expect(
      within(keepsakes)
        .getByText('Cloud Bangle', { selector: '.run-state-row-name' })
        .querySelector('.run-state-row-bracket')?.textContent,
    ).toBe('(Ready)');
    expect(within(sheet).queryByRole('button', { name: /Olympian|force/i })).toBeNull();
    application.dispose();
  });

  it('creates a room with its required pickup live and restores it in one edit without evaluation work', async () => {
    const application = createApplication();
    const biome = createBiomeAddress('Underworld', 'F');
    const occurrenceId = createOccurrenceId('mandatory-default-product');
    application.store.dispatch(
      authoredProjectReplaced(
        createProjectDocument(application.catalog, {
          projectId: 'mandatory-default-product',
          routeKey: 'Underworld',
          configuredBiomeCount: 1,
        }),
      ),
    );
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceStartingReward',
        reward: createStartingRewardAddress('Underworld'),
        value: {
          rewardType: 'Boon',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      }),
    );
    const historyBefore = currentWorkspace(application).history.past.length;
    const beforeEntry = currentProject(application);
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'CreateStart',
        biome,
        occurrenceId,
        gameName: 'F_Opening01',
      }),
    );
    const authoredOccurrence = () =>
      currentProject(application)
        .route.biomes.find((plan) => plan.biomeKey === 'F')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId);
    // A new room places no row; its required pickup lies live until the owner places it.
    expect(authoredOccurrence()?.roomActions.order).toEqual([]);
    expect(currentWorkspace(application).history.past).toHaveLength(historyBefore + 1);

    const view = renderPlannerForInteraction({ application });
    await view.user.click(screen.getByRole('button', { name: 'Erebus' }));
    act(() =>
      application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(biome, occurrenceId)),
      ),
    );
    const evaluationBefore = currentEvaluation(application);
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    expect(currentEvaluation(application)).toBe(evaluationBefore);
    const actions = screen.getByRole('region', { name: 'Room Timeline' });
    expect(queryTimelineRow('Collect Apollo', actions)).toBeNull();
    // Collecting it opens its offer on the staged collect; Save places both as one edit.
    await takeLive(view.user, 'Apollo', 'Collect');
    expect(currentWorkspace(application).history.past).toHaveLength(historyBefore + 1);
    await saveStaged(view.user);
    expect(currentWorkspace(application).history.past).toHaveLength(historyBefore + 2);
    expect(authoredOccurrence()?.roomActions.order).toEqual([
      expect.objectContaining({
        kind: 'interactIncomingReward',
        producerPoint: 'roomRewardPickup',
        acquisitionRole: 'source',
      }),
    ]);

    // A placed required pickup moves through its reorder handle and can be taken back.
    const requiredRow = timelineRow(
      'Collect Apollo',
      screen.getByRole('region', { name: 'Room Timeline' }),
    );
    expect(
      within(requiredRow).getByRole('button', { name: 'Reorder Collect Apollo' }),
    ).toBeTruthy();
    const deleteButton = within(requiredRow).getByRole('button', {
      name: 'Remove Collect Apollo from timeline',
    });
    expect((deleteButton as HTMLButtonElement).disabled).toBe(false);

    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(currentProject(application)).toBe(beforeEntry);
  });

  it('renders F through I through one shared biome workspace surface', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const view = renderPlannerForInteraction({ application });

    for (const [label, structure] of [
      ['Erebus', 'Erebus route structure'],
      ['Oceanus', 'Oceanus route structure'],
      ['Fields', 'Fields route structure'],
      ['Tartarus', 'Tartarus route structure'],
    ] as const) {
      await view.user.click(screen.getByRole('button', { name: label }));
      expect(screen.getByRole('region', { name: structure })).toBeTruthy();
      expect(document.querySelector('.biome-workspace')).not.toBeNull();
    }

    const evaluation = currentEvaluation(application);
    expect(evaluation).toMatchObject({
      findings: [],
      status: 'valid',
      summary: { configuredBiomeCount: 4, eligibleForExecutionPlan: true },
    });
    expect(document.body.textContent).not.toContain('F_Combat');
    expect(document.body.textContent).not.toContain('Linear topology');
  });

  it('shows the current Echo replay without replacing a retained stale outcome', async () => {
    const application = createApplication();
    const bridgeId = createOccurrenceId('golden-h-bridge01');
    const combat09 = createOccurrenceId('golden-h-combat09');
    const echoOwner = createTraitOfferAddress(
      createEncounterPhaseAddress(
        goldenHBiome,
        { kind: 'occurrence', occurrenceId: bridgeId },
        'Encounter',
      ),
      'selection',
    );
    const replayKey = echoLastRewardPickupEntryKey('Encounter', 'Story_Echo_01', 'option1');
    const replayEntry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(createOccurrenceAddress(goldenHBiome, bridgeId), 'roomExit'),
      replayKey,
    );
    let project = settleTestEdit(createGoldenFGHIProject(), {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: combat09,
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: {
        kind: 'traits',
        giverKey: 'Echo',
        options: [
          { traitKey: 'EchoLastReward' },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(
        goldenHBiome,
        createOccurrenceId('golden-h-combat03'),
        'cages',
        'cage1',
      ),
      value: { rewardType: 'WeaponUpgrade' },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(goldenHBiome, combat09, 'cages', 'cage2'),
      value: { rewardType: 'MaxHealthDrop' },
    });
    project = collectTestRequiredItems(project);
    // A loaded plan keeps a replay outcome authored before the replay changed.
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: replayEntry,
      value: { rewardType: 'WeaponUpgrade' },
    });
    const roomActionOrderBefore = project.route.biomes
      .find((biome) => biome.biomeKey === 'H')
      ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId)
      ?.roomActions.order;
    if (roomActionOrderBefore === undefined) throw new Error('Echo room action order is missing');
    application.store.dispatch(authoredProjectReplaced(project));

    const staleFinding = currentEvaluation(application).findings.find(
      (finding) =>
        finding.code === 'rewardSourceUnavailable' &&
        semanticAddressKey(finding.origin) === semanticAddressKey(replayEntry),
    );
    expect(staleFinding).toBeUndefined();
    const rewardInteraction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.rewards.get(semanticAddressKey(replayEntry));
    if (rewardInteraction === undefined) throw new Error('Echo replay interaction is missing');
    const repairRewardType = rewardInteraction.authoredRewardTypes[0];
    if (repairRewardType === undefined) throw new Error('Echo replay has no repair reward');
    expect(rewardInteraction).toMatchObject({ selected: { rewardType: repairRewardType } });
    const destination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(replayEntry));
    expect(destination).toBeDefined();
    const view = renderPlannerForInteraction({ application });
    act(() => {
      application.store.dispatch(
        routePanelSelected({ routeKey: 'Underworld', panel: { kind: 'biome', biomeKey: 'H' } }),
      );
      application.store.dispatch(semanticOwnerFocused(replayEntry));
    });
    await view.user.click(await screen.findByRole('tab', { name: 'Room Timeline' }));
    const replayRow = await waitFor(() => {
      const row = document.getElementById(semanticOwnerControlElementId(replayEntry));
      expect(row).toBeTruthy();
      return row;
    });
    if (!(replayRow instanceof HTMLElement))
      throw new Error('focused Echo Room Action row is missing');
    const actionRow = replayRow.closest<HTMLElement>('[data-room-action-key]');
    if (actionRow === null) throw new Error('Echo replay row is missing');
    // The row names the current replay reward by its icon, the chip leading to what made it.
    const replaySummary = rewardInteraction.summary({ rewardType: repairRewardType });
    expect(
      [
        ...within(actionRow).queryAllByRole('img'),
        ...within(actionRow).queryAllByRole('button'),
      ].some((icon) => icon.getAttribute('aria-label')?.startsWith(replaySummary)),
    ).toBe(true);
    expect(actionRow.textContent).not.toMatch(/Set replay reward|Update replay reward/);
    // Reward Reward Reward stands between the talk and the replay: its chip names the trait.
    expect(actionRow.querySelector('.timeline-made-by')?.getAttribute('data-hint')).toBe(
      'Made by Reward Reward Reward',
    );

    const authoredOccurrence = () =>
      currentProject(application)
        .route.biomes.find((biome) => biome.biomeKey === 'H')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === bridgeId);
    expect(authoredOccurrence()?.roomActions.order).toEqual(roomActionOrderBefore);
    expect(authoredOccurrence()?.acquisitionSites?.roomExit).toMatchObject({
      pickupEntries: { [replayKey]: { offer: { rewardType: 'WeaponUpgrade' } } },
    });
    expect(
      currentEvaluation(application).findings.some(
        (finding) => semanticAddressKey(finding.origin) === semanticAddressKey(replayEntry),
      ),
    ).toBe(false);
    const replayTrait = createTraitOfferAddress(replayEntry, 'self');
    const traitInteraction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(replayTrait));
    const draft = traitInteraction?.traitOfferStartingOutcome?.();
    if (traitInteraction === undefined || draft === undefined)
      throw new Error('derived Echo replay trait editor is missing');
    const firstEdit = traitInteraction.intentFor(draft);
    expect(firstEdit.command.kind).toBe('EditEchoReplay');
    const historyBefore = currentWorkspace(application).history.past.length;
    act(() => application.store.dispatch(authoredProjectCommandDispatched(firstEdit.command)));
    expect(currentWorkspace(application).history.past).toHaveLength(historyBefore + 1);
    expect(authoredOccurrence()?.acquisitionSites?.roomExit).toMatchObject({
      pickupEntries: {
        [replayKey]: {
          offer: { rewardType: repairRewardType },
          traitOffersByAcquisitionRole: { self: draft },
        },
      },
    });
    act(() => application.store.dispatch(authoredProjectUndoRequested()));
    expect(authoredOccurrence()?.acquisitionSites?.roomExit).toMatchObject({
      pickupEntries: { [replayKey]: { offer: { rewardType: 'WeaponUpgrade' } } },
    });
    act(() => application.store.dispatch(authoredProjectRedoRequested()));
    expect(authoredOccurrence()?.acquisitionSites?.roomExit).toMatchObject({
      pickupEntries: { [replayKey]: { offer: { rewardType: repairRewardType } } },
    });
  });

  it('opens a nested Boon Boon Boon child through semantic focus without selecting a global issue', async () => {
    const application = createApplication();
    const bridgeId = createOccurrenceId('golden-h-bridge01');
    const echoOwner = createTraitOfferAddress(
      createEncounterPhaseAddress(
        goldenHBiome,
        { kind: 'occurrence', occurrenceId: bridgeId },
        'Encounter',
      ),
      'selection',
    );
    const child = createEchoLastRunBoonAddress(echoOwner, 'option1');
    let project = applyProjectCommand(createGoldenFGHIProject(), application.catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId('golden-h-combat09'),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceTraitOffer',
      trait: echoOwner,
      value: {
        kind: 'traits',
        giverKey: 'Echo',
        options: [
          { traitKey: 'EchoLastRunBoon' },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    application.store.dispatch(authoredProjectReplaced(project));
    const destination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(child));
    if (destination === undefined) throw new Error('BBB child destination is missing');
    application.store.dispatch(
      routePanelSelected({ routeKey: 'Underworld', panel: { kind: 'biome', biomeKey: 'H' } }),
    );
    application.store.dispatch(semanticOwnerFocused(destination.focusAddress));

    const view = renderPlannerForInteraction({ application });
    await waitFor(() =>
      expect(
        document.getElementById(semanticOwnerControlElementId(destination.focusAddress)),
      ).toBeTruthy(),
    );
    expect(application.store.getState().editorSession.selectedFinding).toBeNull();
    const childAction = document.getElementById(
      semanticOwnerControlElementId(destination.focusAddress),
    );
    if (!(childAction instanceof HTMLElement))
      throw new Error('BBB child pickup action is missing');
    await view.user.click(within(childAction).getByRole('button', { name: /Edit Trait/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Echo' })).toBeDefined();
    expect(dialog.textContent).not.toContain('Picked up');
  });

  it('authors, configures, selects, and continues through a natural Chaos gate', async () => {
    const application = createApplication();
    const opening = createOccurrenceId('product-natural-chaos-opening');
    let project = createProjectDocument(application.catalog, {
      routeKey: 'Underworld',
      configuredBiomeCount: 1,
      projectId: 'natural-chaos-product-loop',
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'CreateStart',
      biome: goldenFBiome,
      occurrenceId: opening,
      gameName: 'F_Opening01',
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    });
    project = authorTestTraitsAndRequiredItems(project);
    application.store.dispatch(authoredProjectReplaced(project));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'Erebus' }));
    act(() =>
      application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(goldenFBiome, opening)),
      ),
    );
    await view.user.click(screen.getByRole('button', { name: 'Chaos Gate' }));

    const topology = () =>
      currentProject(application).route.biomes.find((biome) => biome.biomeKey === 'F')?.topology;
    const authoredGate = topology()
      ?.occurrences.find((occurrence) => occurrence.occurrenceId === opening)
      ?.additionalExits.find((additional) => additional.kind === 'chaos');
    if (authoredGate === undefined) throw new Error('natural Chaos gate was not authored');
    const chaosOccurrenceId = authoredGate.occurrenceId;
    const source = { kind: 'occurrence' as const, occurrenceId: opening };
    act(() =>
      application.store.dispatch(
        semanticOwnerFocused(createExitDecisionAddress(goldenFBiome, source)),
      ),
    );

    await view.user.click(screen.getByLabelText(/Reward Pool/));
    await view.user.click(within(await screen.findByRole('listbox')).getByText('Minor Reward'));
    await view.user.click(screen.getByRole('button', { name: /^Door 1 room\b/ }));
    const normalRoom = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .find((option) => option.getAttribute('aria-disabled') !== 'true');
    if (normalRoom === undefined) throw new Error('natural Chaos normal lane has no room choice');
    await view.user.click(normalRoom);
    // The door's reward follows its room in the same edit.
    await takeRemainingSteps(view.user);
    const normalDecision = topology()?.decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === opening,
    );
    const normalTarget =
      normalDecision?.kind === 'exit' ? normalDecision.normal.targets[0] : undefined;
    if (normalTarget === undefined) throw new Error('natural Chaos normal target is missing');
    const normalReward = createIncomingRewardAddress(goldenFBiome, normalTarget.occurrenceId);
    const rewardInteraction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.rewards.get(semanticAddressKey(normalReward));
    if (rewardInteraction === undefined) throw new Error('natural Chaos reward editor is missing');
    const rewardDomain = await rewardInteraction.load();
    const supportedReward = rewardDomain.types.find(
      (option) => option.evaluation.kind === 'incomingReward' && option.evaluation.result.supported,
    )?.supportingOffer;
    if (supportedReward === undefined) throw new Error('natural Chaos target has no valid reward');
    act(() =>
      application.store.dispatch(
        authoredProjectCommandDispatched(rewardInteraction.intentFor(supportedReward).command),
      ),
    );

    const gate = await screen.findByRole('article', { name: 'Chaos gate exit' });
    await view.user.click(within(gate).getByRole('button', { name: /^Chaos gate room\b/ }));
    await view.user.click(screen.getByRole('option', { name: 'Chaos 06' }));
    expect(
      within(gate)
        .getByRole('button', { name: /^Chaos gate room\b/ })
        .getAttribute('aria-label'),
    ).toContain('Chaos 06');
    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    const restoredGate = within(expandDoors()).getByRole('article', { name: 'Chaos gate exit' });
    expect(
      within(restoredGate)
        .getByRole('button', { name: /^Chaos gate room\b/ })
        .getAttribute('aria-label'),
    ).toContain('Chaos 01');
    await view.user.click(within(restoredGate).getByRole('button', { name: /^Chaos gate room\b/ }));
    await view.user.click(screen.getByRole('option', { name: 'Chaos 06' }));
    await pickExit(view.user, 'Chaos gate');
    // The rail opens the room the exit leads to.
    act(() =>
      application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(goldenFBiome, chaosOccurrenceId)),
      ),
    );
    const enteredChaos = screen.getByRole('complementary', { name: 'Details' });
    expect(within(enteredChaos).queryByLabelText('Room')).toBeNull();
    expect(within(enteredChaos).queryByLabelText('Reward')).toBeNull();
    expect(within(enteredChaos).queryByText(/Incoming door reward|Trial Upgrade/)).toBeNull();
    act(() =>
      application.store.dispatch(
        semanticOwnerFocused(createExitDecisionAddress(goldenFBiome, source)),
      ),
    );
    await screen.findByRole('article', { name: 'Chaos gate exit' });
    await pickExit(view.user, 'Chaos gate');
    expect(
      topology()?.occurrences.find((occurrence) => occurrence.occurrenceId === chaosOccurrenceId)
        ?.gameName,
    ).toBe('Chaos_06');
    expect(
      topology()?.decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === opening,
      ),
    ).toMatchObject({
      selection: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    application.store.dispatch(
      authoredProjectReplaced(authorTestTraitsAndRequiredItems(currentProject(application))),
    );
    await view.user.click(screen.getByRole('button', { name: 'Erebus' }));
    const erebusRail = screen
      .getByRole('region', { name: 'Erebus route structure' })
      .querySelector('.biome-rail');
    const chaosRail = Array.from(
      erebusRail?.querySelectorAll<HTMLButtonElement>('.biome-rail-node') ?? [],
    ).find((button) => button.textContent?.includes('Chaos 06'));
    if (chaosRail === undefined) throw new Error('selected Chaos rail context is missing');
    await view.user.click(chaosRail);
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createOccurrenceAddress(goldenFBiome, chaosOccurrenceId),
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const reopenedChaos = screen.getByRole('complementary', { name: 'Details' });
    expect(within(reopenedChaos).getByRole('region', { name: 'Room Timeline' })).toBeTruthy();
    expect(within(reopenedChaos).queryByText(/Incoming door reward/)).toBeNull();

    await view.user.click(screen.getByRole('button', { name: /Next step.*Continue route/ }));
    expect(
      topology()?.decisions.some(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === chaosOccurrenceId,
      ),
    ).toBe(false);
    // The next step opens its source room's doors on its Timeline.
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const rewardPool = within(doorsEditor()).getByRole('button', { name: /Reward Pool/ });
    await view.user.click(rewardPool);
    const nextPool = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find((option) =>
        ['forced', 'possible'].includes(option.getAttribute('data-candidate-state') ?? ''),
      );
    if (nextPool === undefined) throw new Error('Chaos frontier has no selectable reward pool');
    await view.user.click(nextPool);
    expect(
      topology()?.decisions.some(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === chaosOccurrenceId,
      ),
    ).toBe(true);

    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      topology()?.decisions.some(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === chaosOccurrenceId,
      ),
    ).toBe(false);
  });

  it('keeps a blocked downstream biome on the rail, its rooms waiting, with a link to the stop', async () => {
    const application = createApplication({
      projectLibrary: createMemoryProjectLibrary().adapter,
    });
    await application.projectOperations.createNew('Underworld');
    const view = renderPlannerForInteraction({ application });

    await view.user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Oceanus',
      }),
    );
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceStartingReward',
        reward: createStartingRewardAddress('Underworld'),
        value: { rewardType: 'WeaponUpgrade' },
      }),
    );
    const oceanus = screen.getByRole('button', { name: 'Oceanus' });
    await view.user.click(oceanus);
    expect(
      document
        .getElementById(oceanus.getAttribute('aria-describedby') ?? '')
        ?.getAttribute('aria-label'),
    ).toBe('Blocked');
    // Past the walk's stop its opening shows only the way back to where the walk stopped.
    expect(screen.queryByRole('tab', { name: 'Room Timeline' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Door 1 room\b/ })).toBeNull();
    const before = currentProject(application);
    await view.user.click(stopLink(document.body));
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'F',
    });
    const g = currentProject(application).route.biomes.find((biome) => biome.biomeKey === 'G');
    expect(g?.topology?.occurrences).toHaveLength(1);
    expect(currentProject(application)).toBe(before);
  });

  it('shrinks a route prefix immediately and preserves existing undo behavior', async () => {
    const application = createApplication({
      projectLibrary: createMemoryProjectLibrary().adapter,
    });
    await application.projectOperations.createNew('Underworld');
    application.store.dispatch(
      authoredProjectCommandDispatched({
        configuredBiomeCount: 2,
        kind: 'ConfigureRoutePrefix',
        route: { kind: 'route', routeKey: 'Underworld' },
      }),
    );
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceStartingReward',
        reward: createStartingRewardAddress('Underworld'),
        value: { rewardType: 'WeaponUpgrade' },
      }),
    );
    application.store.dispatch(
      authoredProjectCommandDispatched({
        biome: createBiomeAddress('Underworld', 'F'),
        gameName: 'F_Opening02',
        kind: 'CreateStart',
        occurrenceId: createOccurrenceId('underworld-prefix-undo-start'),
      }),
    );
    const beforeShrink = currentProject(application);
    const view = renderPlannerForInteraction({ application });
    const confirmation = vi.spyOn(globalThis, 'confirm');

    await view.user.click(screen.getByRole('button', { name: 'Route' }));
    await view.user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );
    expect(currentProject(application).route.biomes).toHaveLength(1);
    expect(confirmation).not.toHaveBeenCalled();

    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(currentProject(application)).toBe(beforeShrink);
    await view.user.click(screen.getByRole('button', { name: 'Erebus' }));
    const structure = screen.getByRole('region', { name: 'Erebus route structure' });
    expect(within(structure).getByRole('button', { name: /^Entrance/ })).toBeTruthy();
  });

  it('keeps pointer and keyboard workflows available across decisions, fixed stages, Hub, and completion landmarks', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'Erebus' }));
    const fStructure = screen.getByRole('region', { name: 'Erebus route structure' });
    const ordinary = fStructure.querySelector<HTMLButtonElement>(
      '[data-kind="ordinaryBatch"] button',
    );
    if (ordinary === null) throw new Error('F ordinary batch rail node is missing');
    act(() => ordinary.focus());
    await view.user.keyboard('{Enter}');
    expect(
      screen
        .getByRole('complementary', { name: 'Details' })
        .querySelector('.biome-occurrence-workbench > header h3'),
    ).not.toBeNull();

    await view.user.click(screen.getByRole('button', { name: 'Oceanus' }));
    const gStructure = screen.getByRole('region', { name: 'Oceanus route structure' });
    const takeover = gStructure.querySelector<HTMLButtonElement>(
      '[data-kind="takeoverBatch"] button',
    );
    if (takeover === null) throw new Error('G takeover rail node is missing');
    await view.user.click(takeover);
    expect(screen.getByRole('heading', { level: 3, name: 'Preboss' })).toBeTruthy();

    await view.user.click(screen.getByRole('button', { name: 'Tartarus' }));
    const iStructure = screen.getByRole('region', { name: 'Tartarus route structure' });
    const mixed = iStructure.querySelector<HTMLButtonElement>('[data-kind="mixedBatch"] button');
    if (mixed === null) throw new Error('I mixed batch rail node is missing');
    await view.user.click(mixed);
    expect(screen.getByRole('heading', { level: 3, name: /^Preboss/ })).toBeTruthy();

    act(() => application.store.dispatch(authoredProjectReplaced(loadSurfaceNOPQProject())));
    await view.user.click(screen.getByRole('button', { name: 'Ephyra' }));
    const nStructure = screen.getByRole('region', { name: 'Ephyra route structure' });
    const preHub = Array.from(
      nStructure.querySelectorAll<HTMLButtonElement>('[data-workspace-node]'),
    ).find((button) => button.textContent?.includes('Pre-Hub'));
    if (preHub === undefined) throw new Error('N PreHub rail stage is missing');
    await view.user.click(preHub);
    expect(
      within(screen.getByRole('complementary', { name: 'Details' })).getByRole('heading', {
        level: 3,
        name: /^Pre-Hub/,
      }),
    ).toBeTruthy();

    const hub = nStructure.querySelector<HTMLButtonElement>('[data-kind="hubDecision"] button');
    if (hub === null) throw new Error('N Hub rail node is missing');
    await view.user.click(hub);
    const hubDoor = screen.getByRole('button', { name: 'Open Combat 04' });
    act(() => hubDoor.focus());
    await view.user.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Close Combat 04' }).getAttribute('aria-pressed'),
      ).toBe('true'),
    );

    await view.user.click(screen.getByRole('button', { name: 'Olympus' }));
    const pStructure = screen.getByRole('region', { name: 'Olympus route structure' });
    expect(within(pStructure).getByRole('button', { name: /^Boss.*Prometheus/ })).toBeTruthy();
  });

  it('carries an Anomaly failure through the browser without acquiring its retained offer', async () => {
    const application = createApplication();
    const anomaly = goldenGOccurrenceId(3, 2);
    const source = goldenGOccurrenceId(2, 1);
    const returned = createOccurrenceId('product-anomaly-return');
    let project = createGoldenFGHIProject();
    project = applyProjectCommand(project, application.catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: createTargetAddress(
        goldenGBiome,
        { kind: 'occurrence', occurrenceId: source },
        'exit2',
      ),
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'RemoveExitDecision',
      decision: createExitDecisionAddress(goldenGBiome, {
        kind: 'occurrence',
        occurrenceId: goldenGOccurrenceId(3, 1),
      }),
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenGBiome, {
        kind: 'occurrence',
        occurrenceId: source,
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(goldenGBiome, {
        kind: 'occurrence',
        occurrenceId: anomaly,
      }),
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(goldenGBiome, {
        kind: 'occurrence',
        occurrenceId: anomaly,
      }),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(
        goldenGBiome,
        { kind: 'occurrence', occurrenceId: anomaly },
        'exit1',
      ),
      occurrenceId: returned,
      gameName: 'G_Combat04',
    });
    application.store.dispatch(authoredProjectReplaced(project));
    const view = renderPlannerForInteraction({ application });
    await view.user.click(screen.getByRole('button', { name: 'Oceanus' }));
    act(() =>
      application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(goldenGBiome, anomaly)),
      ),
    );

    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await view.user.click(
      within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
        name: /^Anomaly outcome/,
      }),
    );
    await view.user.click(await screen.findByRole('option', { name: 'Not cleared' }));
    const failed = currentProject(application);
    expect(
      failed.route.biomes
        .find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === anomaly)?.state,
    ).toMatchObject({ kind: 'anomaly', success: false });
    act(() =>
      application.store.dispatch(
        semanticOwnerFocused(
          createExitDecisionAddress(goldenGBiome, {
            kind: 'occurrence',
            occurrenceId: anomaly,
          }),
        ),
      ),
    );
    const automaticReturn = screen.getByRole('group', { name: 'Door rows' });
    expect(within(automaticReturn).getAllByRole('article')).toHaveLength(1);
    // A lone exit is the way out already picked.
    expect(
      screen.getByRole('button', { name: 'Exit door' }).querySelector('.timeline-door-chip-blank'),
    ).toBeNull();
    expect(within(automaticReturn).getByText('Hidden on door')).toBeTruthy();
    expect(within(automaticReturn).getByRole('button', { name: 'Reward' })).toBeTruthy();
    const returnReward = createIncomingRewardAddress(goldenGBiome, returned);
    const returnRewardOffer = () => {
      const state = currentProject(application)
        .route.biomes.find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === returned)?.state;
      return state !== undefined && 'reward' in state
        ? state.reward === null
          ? null
          : state.reward.offer
        : undefined;
    };
    const missingReturnReward = () =>
      currentEvaluation(application).findings.some(
        (finding) =>
          finding.code === 'rewardMissing' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(returnReward),
      );
    expect(returnRewardOffer()).toBeNull();
    await view.user.click(within(automaticReturn).getByRole('button', { name: 'Reward' }));
    const replacement = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find(
        (option) =>
          option.getAttribute('aria-disabled') !== 'true' &&
          option.getAttribute('data-selected-value') !== 'true' &&
          !/Boon|Devotion|Blind Box/.test(option.textContent ?? ''),
      );
    if (replacement === undefined) throw new Error('Anomaly return has no supported reward');
    await view.user.click(replacement);
    await waitFor(() => {
      expect(returnRewardOffer()).toBeDefined();
      expect(returnRewardOffer()).not.toBeNull();
      expect(missingReturnReward()).toBe(false);
    });
    const evaluation = simulateProject(application.catalog, failed);
    const gEvaluation = evaluation.route.biomes.find((biome) => biome.biomeKey === 'G');
    if (gEvaluation === undefined || !('rewards' in gEvaluation)) {
      throw new Error('Anomaly failure must retain an evaluated G reward prefix');
    }
    const anomalyReward = createIncomingRewardAddress(goldenGBiome, anomaly);
    const materialized =
      'snapshot' in gEvaluation ? gEvaluation.snapshot : gEvaluation.materializedPrefix;
    const anomalyRoom = materialized.decisions
      .filter((decision) => decision.kind === 'batch')
      .flatMap((decision) => decision.targets)
      .find((target) => target.room.occurrenceId === anomaly)?.room;
    expect(anomalyRoom?.incomingReward?.offer).toBeDefined();
    const hasConcreteAcquisition = [gEvaluation.rewards.frontier!].some((branch) =>
      branch.events.some(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          semanticAddressKey(event.origin) === semanticAddressKey(anomalyReward),
      ),
    );
    expect(hasConcreteAcquisition).toBe(false);
  });

  it('takes a selected Zagreus contract through its automatic host return in the browser', async () => {
    const application = createApplication();
    const biome = goldenGBiome;
    const shop = goldenGOccurrenceId(5, 1);
    const contract = createOccurrenceId('product-zagreus-contract');
    const returned = createOccurrenceId('product-zagreus-return');
    const source = { kind: 'occurrence' as const, occurrenceId: shop };
    const additional = createAdditionalExitAddress(biome, source.occurrenceId, 'zagreusContract');
    let project = applyProjectCommand(createGoldenFGHIProject(), application.catalog, {
      kind: 'AddZagreusContract',
      additional,
      occurrenceId: contract,
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'RemoveExitDecision',
      decision: createExitDecisionAddress(biome, {
        kind: 'occurrence',
        occurrenceId: goldenGOccurrenceId(6, 1),
      }),
    });
    project = authorLegalTraitOffers(project);
    application.store.dispatch(authoredProjectReplaced(project));
    const view = renderPlannerForInteraction({ application });
    await view.user.click(screen.getByRole('button', { name: 'Oceanus' }));
    act(() =>
      application.store.dispatch(semanticOwnerFocused(createExitDecisionAddress(biome, source))),
    );

    expect(
      screen.getByRole('article', { name: 'Infernal Contract exit' }).getAttribute('data-picked'),
    ).toBe('false');
    await pickExit(view.user, 'Infernal Contract');
    act(() =>
      application.store.dispatch(semanticOwnerFocused(createOccurrenceAddress(biome, contract))),
    );
    const contractWorkbench = screen.getByRole('complementary', { name: 'Details' });
    expect(
      within(contractWorkbench).queryByText(/Incoming door reward|Infernal Contract Boon/),
    ).toBeNull();
    expect(within(contractWorkbench).queryByRole('button', { name: 'Reward' })).toBeNull();
    act(() =>
      application.store.dispatch(semanticOwnerFocused(createExitDecisionAddress(biome, source))),
    );
    await pickExit(view.user, 'Infernal Contract');
    expect(
      within(expandDoors())
        .getByRole('article', { name: 'Infernal Contract exit' })
        .getAttribute('data-picked'),
    ).toBe('true');
    const oceanusRail = screen
      .getByRole('region', { name: 'Oceanus route structure' })
      .querySelector('.biome-rail');
    const contractRail = Array.from(
      oceanusRail?.querySelectorAll<HTMLButtonElement>('.biome-rail-node') ?? [],
    ).find((button) => button.textContent?.includes('Zagreus'));
    if (contractRail === undefined) throw new Error('selected Zagreus rail context is missing');
    await view.user.click(contractRail);
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createOccurrenceAddress(biome, contract),
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    expect(within(contractWorkbench).getByRole('region', { name: 'Room Timeline' })).toBeTruthy();
    expect(within(contractWorkbench).queryByText(/Incoming door reward/)).toBeNull();
    let selected = currentProject(application);
    selected = applyProjectCommand(selected, application.catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(biome, { kind: 'occurrence', occurrenceId: contract }),
    });
    selected = applyProjectCommand(selected, application.catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(biome, {
        kind: 'occurrence',
        occurrenceId: contract,
      }),
      storeKey: 'RunProgress',
    });
    selected = applyProjectCommand(selected, application.catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(biome, { kind: 'occurrence', occurrenceId: contract }, 'exit1'),
      occurrenceId: returned,
      gameName: 'G_Combat04',
    });
    const selectedEvaluation = simulateProject(application.catalog, selected);
    const gEvaluation = selectedEvaluation.route.biomes.find(
      (candidate) => candidate.biomeKey === 'G',
    );
    if (
      gEvaluation === undefined ||
      (!('snapshot' in gEvaluation) && !('materializedPrefix' in gEvaluation))
    ) {
      throw new Error('Selected Zagreus contract must materialize a G prefix');
    }
    const materialized =
      'snapshot' in gEvaluation ? gEvaluation.snapshot : gEvaluation.materializedPrefix;
    expect(
      materialized.decisions
        .filter((decision) => decision.kind === 'batch')
        .flatMap((decision) => decision.additional)
        .map((target) => target.room.gameName),
    ).toContain('C_Boss01');
    const returnDecision = materialized.decisions.find(
      (decision) =>
        decision.kind === 'batch' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === contract,
    );
    expect(returnDecision).toMatchObject({
      kind: 'batch',
      targets: [{ room: { occurrenceId: returned } }],
    });
  });
});

/** The stop notice's link to where the plan stops. */
function stopLink(scope: ParentNode): HTMLButtonElement {
  const link = scope.querySelector<HTMLButtonElement>('[data-stop-notice] button');
  if (link === null) throw new Error('no stop notice link');
  return link;
}
