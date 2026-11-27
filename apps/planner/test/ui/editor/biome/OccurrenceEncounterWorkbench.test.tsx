// @vitest-environment jsdom

import { catalogFindingLabels } from '@planner/projections/evaluationProjection';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createEncounterPhaseAddress,
  createExitSelectionAddress,
  createGorgonPhaseAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createRoomActionAddress,
  createRouteStartKeepsakeSelectionAddress,
  encodeProjectDocument,
  parseProjectDocument,
  createTraitOfferAddress,
  semanticAddressKey,
  roomActionKey,
} from '@run-planner/engine/authored-project';
import { assembleExecutionProduct, compileExecutionPlan } from '@run-planner/engine/execution-plan';
import { simulateProject } from '@run-planner/engine/simulation';
import { loadUnderworldArachneCocoonsCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { arachneCocoonPhases } from '@run-planner/test-fixtures/underworld';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceOccurrenceWorkbenchNode } from '@planner/projections/structured-workspace';
import {
  authoredProjectCommandDispatched,
  authoredProjectRedoRequested,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import { semanticFindingKey } from '@planner/projections/evaluationProjection';
import { findingSelected, semanticOwnerNavigated } from '@planner/state/editorSessionSlice';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';

import {
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  replaceTestShopOfferActions,
  settleTestEdit,
  withItemContent,
  withItemContents,
} from '@run-planner/test-fixtures/shared';
import {
  createCompleteFGAnomalyProject,
  createCompleteFGProject,
  createGoldenFGHIProject,
  goldenFBiome,
  goldenFStartId,
  goldenFOccurrenceId,
  goldenGBiome,
} from '@run-planner/test-fixtures/underworld';
import { loadUnderworldFStygianWellCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  loadSurfaceNProject,
  loadSurfaceNStoryBoardProject,
  loadSurfaceNOPQProject,
  reachedPOutdoorIcarusFixture,
  nBiome,
  nOccurrenceId,
  nOccurrenceIds,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceId,
  pOccurrenceIds,
  qOccurrenceIds,
  surfaceTravelDealRefillAnvilProject,
} from '@run-planner/test-fixtures/surface';
import {
  renderOccurrenceWorkbench,
  renderStaticOccurrenceWorkbench,
  renderWorkspace,
  workspaceBiome,
  workspaceProjection,
} from '@planner-test/support/biome-workbench';
import {
  changeMysteryGod,
  liveChip,
  takeAtStop,
  takeLive,
  takeMysteryBox,
} from '@planner-test/support/live-row';
import {
  dormantShopProject,
  insertRoomAction,
  occurrenceById,
  occurrenceEncounterSelections,
  occurrenceRoomActionOrder,
  occurrenceState,
  openNotReached,
  openRoomTab,
  pickRoomObjectAction,
  selectedNarcissusPickupSite,
  shipWheel,
  withoutTraitDrops,
  shipWheel2,
} from '@planner-test/support/occurrence-workbench';

import { hintOf } from '@planner-test/support/hints';
import { dialogFinding } from '@planner-test/support/editor-dialog';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (document as unknown as { elementFromPoint?: Document['elementFromPoint'] })
    .elementFromPoint;
});

/** The Room Timeline itself: the map mirrors its controls at the selected moment. */
const timeline = () => within(screen.getByRole('region', { name: 'Room Timeline' }));

/** The ordered timeline row whose reorder handle names it. */
function timelineRow(label: string | RegExp): HTMLElement {
  const matches = (name: string) => (typeof label === 'string' ? name === label : label.test(name));
  const rows = [...document.querySelectorAll<HTMLElement>('li[data-room-action-key]')].filter(
    (row) => {
      const name = row
        .querySelector('[data-reorder-handle]')
        ?.getAttribute('aria-label')
        ?.replace(/^Reorder /, '');
      return name !== undefined && matches(name);
    },
  );
  if (rows.length !== 1)
    throw new Error(`expected one timeline row ${String(label)}, found ${rows.length}`);
  return rows[0]!;
}

function queryTimelineRow(label: string | RegExp): HTMLElement | null {
  try {
    return timelineRow(label);
  } catch {
    return null;
  }
}

/** Spawned items not yet collected, each a chip in its spawn row. */
function unplacedSpawnChips(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      '[data-spawned-loot] .timeline-chip:not([data-spawn-placed])',
    ),
  ];
}

/** Picks up a spawned optional pickup from the live row. */
async function addOptionalAction(
  user: ReturnType<typeof renderOccurrenceWorkbench>['user'],
  name: string | RegExp,
): Promise<void> {
  await takeLive(user, typeof name === 'string' ? name : name, 'Collect');
}

/** The spawned pickups not yet collected, each named by its source and itself. */
function optionalActionNames(): string[] {
  return unplacedSpawnChips().map(
    (chip) =>
      `${chip.closest('[role="group"]')?.getAttribute('aria-label') ?? ''}: ${chip.getAttribute('aria-label') ?? ''}`,
  );
}

type EncounterUser = ReturnType<typeof renderOccurrenceWorkbench>['user'];
/** Saves the open encounter draft as one edit. */
async function saveEncounter(user: EncounterUser, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
}
/** Opens the shown phase's wheel offers, which its Wheels opened line holds in a popover. */
function openWheelOffers(): void {
  const trigger = screen.getByRole('button', { name: 'Edit offers' });
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
}
/** Opens the Select wheel list of Phase 1's wheel. */
async function openWheelPicks(user: EncounterUser): Promise<HTMLElement> {
  await user.click(
    within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
      name: 'Phase 1 reward offer',
    }),
  );
  return screen.findByRole('listbox');
}
async function pickWheelOffer(user: EncounterUser, offer: string) {
  await user.click(within(await openWheelPicks(user)).getByRole('option', { name: offer }));
}
async function reopenEncounter(user: EncounterUser): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Customize encounter' }));
  return screen.findByRole('dialog');
}

describe('OccurrenceEncounterWorkbench', () => {
  it('shows a retained Aetos wave as waiting while its phase context is unreached', async () => {
    const occurrenceId = pOccurrenceId('P_Combat03', 1, 1);
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceAetosWave',
      phase: createEncounterPhaseAddress(pBiome, { kind: 'occurrence', occurrenceId }, 'Combat'),
      value: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase: createEncounterPhaseAddress(
        createBiomeAddress('Surface', 'N'),
        { kind: 'occurrence', occurrenceId: createOccurrenceId('surface-n-combat05') },
        'Encounter',
      ),
      encounterKey: 'ArtemisCombatN',
    });
    const view = renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(occurrenceId));
    openRoomTab('Room Timeline');
    // Its accessible name carries the stored value.
    const wave = screen.getByRole('button', { name: 'Aetos appearance: Wave 2' });
    expect(wave.textContent).toBe('Wave 2');
    // The stored wave stays clearable; the waves themselves wait on the earlier choice.
    expect((wave as HTMLButtonElement).disabled).toBe(false);
    await view.user.click(wave);
    const stored = screen.getByRole('option', { name: /^Wave 2/ });
    expect(stored.getAttribute('aria-disabled')).toBe('true');
    expect(stored.textContent).toContain('Waits on an earlier choice.');
    expect(screen.queryByRole('option', { name: /unavailable/ })).toBeNull();
    const before = view.application.store.getState().projectWorkspace.history!.past.length;
    await view.user.click(screen.getByRole('option', { name: 'No' }));
    // Clearing it is one ReplaceAetosWave(null).
    const history = view.application.store.getState().projectWorkspace.history!;
    expect(history.past).toHaveLength(before + 1);
    expect(
      history.present.route.biomes
        .find((biome) => biome.biomeKey === 'P')
        ?.topology?.occurrences.find((room) => room.occurrenceId === occurrenceId)?.encounters
        .aetosWaveByPhase?.Combat,
    ).toBeUndefined();
  });

  it('authors a native Aetos wave from one picker, retains an unavailable choice, and repairs it directly', async () => {
    const occurrenceId = pOccurrenceId('P_Combat03', 1, 1);
    const phase = createEncounterPhaseAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId },
      'Combat',
    );
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'P',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Timeline');
    const aetos = () => timeline().getByRole('button', { name: /^Aetos appearance: / });
    const pick = async (option: string) => {
      await view.user.click(aetos());
      await view.user.click(await screen.findByRole('option', { name: option }));
    };
    const aetosWave = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'P')
        ?.topology?.occurrences.find((room) => room.occurrenceId === occurrenceId)?.encounters
        .aetosWaveByPhase?.Combat;
    // No appearance, then each wave the phase supports.
    expect(aetos().textContent).toBe('No');
    await view.user.click(aetos());
    expect(
      screen.getAllByRole('option').map((option) => option.textContent?.replace('✓', '')),
    ).toEqual(['No', 'Wave 2']);
    await view.user.keyboard('{Escape}');
    const before = view.application.store.getState().projectWorkspace.history!.past.length;
    await pick('Wave 2');
    expect(aetos().textContent).toBe('Wave 2');
    expect(aetosWave()).toBe(2);
    // One pick is one command and one Undo step.
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      before + 1,
    );
    // Picking the current wave again is no edit.
    await pick('Wave 2');
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      before + 1,
    );
    act(() => {
      view.application.store.dispatch(authoredProjectUndoRequested());
    });
    expect(aetos().textContent).toBe('No');
    expect(aetosWave()).toBeUndefined();
    await pick('Wave 2');
    act(() => {
      view.application.store.dispatch(
        authoredProjectCommandDispatched({ kind: 'ReplaceAetosWave', phase, value: 3 }),
      );
    });
    expect(aetos().textContent).toBe('Wave 3');
    await view.user.click(aetos());
    expect(screen.getByRole('option', { name: 'Wave 3 (unavailable)' })).toBeDefined();
    await view.user.click(screen.getByRole('option', { name: 'Wave 2' }));
    expect(aetosWave()).toBe(2);
    // "No" clears the appearance.
    await pick('No');
    expect(aetos().textContent).toBe('No');
    expect(aetosWave()).toBeUndefined();
    act(() => {
      view.application.store.dispatch(authoredProjectUndoRequested());
    });
    expect(aetos().textContent).toBe('Wave 2');
    act(() => {
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'SelectEncounter',
          phase,
          encounterKey: 'GeneratedP_Large',
        }),
      );
    });
    // The new encounter stops the walk in the Overview: the Timeline, wave and all, waits.
    expect(document.querySelector('[data-stop-notice="overview"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /^Aetos appearance: / })).toBeNull();
    expect(aetosWave()).toBe(2);
  });

  it('authors a Nemesis combat outcome in Events and undoes it', async () => {
    const occurrenceId = goldenFOccurrenceId(5, 1);
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId },
      'Encounter',
    );
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisCombatF',
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Timeline');
    const outcome = () => timeline().getByRole('button', { name: /^Outcome/ });
    expect(outcome().textContent).toBe('Win');
    await view.user.click(outcome());
    await view.user.click(await screen.findByRole('option', { name: 'Loss' }));
    expect(outcome().textContent).toBe('Loss');
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'F')
        ?.topology?.occurrences.find((room) => room.occurrenceId === occurrenceId)?.encounters,
    ).toMatchObject({ nemesisBetOutcomeByPhase: { Encounter: 'loss' } });
    act(() => {
      view.application.store.dispatch(authoredProjectUndoRequested());
    });
    expect(outcome().textContent).toBe('Win');
  });

  it('hides later unselected Aetos controls but focuses a retained duplicate for repair', async () => {
    const fixture = reachedPOutdoorIcarusFixture();
    const earlier = createEncounterPhaseAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId: pOccurrenceId('P_Combat03', 1, 1) },
      'Combat',
    );
    let project = applyProjectCommand(fixture.project, catalog, {
      kind: 'ReplaceAetosWave',
      phase: earlier,
      value: 2,
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'P',
      occurrenceById(fixture.occurrenceId),
    );
    openRoomTab('Room Timeline');
    expect(screen.queryByRole('button', { name: /^Aetos appearance: / })).toBeNull();
    act(() => {
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceAetosWave',
          phase: fixture.encounter,
          value: 2,
        }),
      );
    });
    project = view.application.store.getState().projectWorkspace.history!.present;
    const finding = simulateProject(catalog, project).findings.find(
      (entry) => entry.code === 'aetosAppearanceUnavailable',
    );
    if (finding === undefined) throw new Error('duplicate finding missing');
    act(() => {
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      );
    });
    const picker = timeline().getByRole('button', { name: /^Aetos appearance: / });
    expect(picker.textContent).toBe('Wave 2');
    await waitFor(() => expect(document.activeElement).toBe(picker));
    await view.user.click(picker);
    await view.user.click(await screen.findByRole('option', { name: 'No' }));
    expect(timeline().queryByRole('button', { name: /^Aetos appearance: / })).toBeNull();
  });

  it('exposes generated customization on a fixed opening encounter', async () => {
    const view = renderOccurrenceWorkbench(
      createCompleteFGProject(),
      'Underworld',
      'F',
      occurrenceById(goldenFStartId),
    );
    openRoomTab('Room Overview');
    expect(screen.queryByRole('group', { name: /events$/i })).toBeNull();
    await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
    const dialog = await screen.findByRole('dialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Edit' }));
    expect(within(dialog).getByRole('radio', { name: '1' })).toBeDefined();
    expect(within(dialog).queryByRole('radio', { name: '2' })).toBeNull();
    await saveEncounter(view.user, dialog);
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes[0]?.topology?.occurrences.find(
          (room) => room.occurrenceId === goldenFStartId,
        )?.encounters.customizationByPhase?.Encounter?.generatedComposition,
    ).toMatchObject({ kind: 'generated', waveCount: 1 });
  });
  it('keeps an ordinary generated encounter Default until a compact customization edit', async () => {
    const occurrenceId = goldenFOccurrenceId(5, 1);
    const project = createCompleteFGProject();
    const canonical = encodeProjectDocument(project);
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Overview');
    const launcher = screen.getByRole('button', { name: 'Customize encounter' });
    await view.user.click(launcher);
    await screen.findByRole('dialog');
    await view.user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      encodeProjectDocument(view.application.store.getState().projectWorkspace.history!.present),
    ).toBe(canonical);
    await view.user.click(launcher);
    const dialog = await screen.findByRole('dialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Edit' }));
    // The draft commits nothing until Save.
    expect(
      encodeProjectDocument(view.application.store.getState().projectWorkspace.history!.present),
    ).toBe(canonical);
    await saveEncounter(view.user, dialog);
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'F')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId)
        ?.encounters.customizationByPhase?.Encounter?.generatedComposition,
    ).toMatchObject({ kind: 'generated', waveCount: expect.any(Number) });
    // The saved draft is one Undo step.
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(
      encodeProjectDocument(view.application.store.getState().projectWorkspace.history!.present),
    ).toBe(canonical);
  });

  it('edits a fixed Scylla phase in place and retains a now-invalid choice for finding repair', async () => {
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: { kind: 'route', routeKey: 'Underworld' },
      vowKey: 'BossDifficultyShrineUpgrade',
      rank: 2,
    });
    const boss = project.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology?.occurrences.find((occurrence) => occurrence.gameName === 'G_Boss02');
    if (boss === undefined) throw new Error('rank-two Scylla Boss occurrence is missing');
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(boss.occurrenceId),
    );
    openRoomTab('Room Overview');
    const summary = screen.getByText('Scylla');
    const control = summary.closest('.encounter-phase-control');
    if (!(control instanceof HTMLElement)) throw new Error('Scylla encounter control is missing');
    expect(within(control).queryByRole('heading')).toBeNull();
    expect(within(control).getByText('Encounter', { selector: 'span' })).toBeTruthy();
    expect(within(control).queryByRole('button', { name: 'Encounter' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('dialog.trait-offer-dialog-backdrop')).toBeNull();
    await view.user.click(within(control).getByRole('button', { name: 'Customize encounter' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { level: 2 })).toBeTruthy();
    await view.user.click(within(dialog).getByRole('button', { name: 'Featured performer' }));
    await view.user.click(screen.getByRole('option', { name: 'Charybdis' }));
    await saveEncounter(view.user, dialog);
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === boss.occurrenceId);
      expect(occurrence?.encounters.customizationByPhase?.Encounter?.featuredPerformer).toEqual({
        kind: 'single',
        choiceKey: 'charybdis',
      });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(dialog.isConnected).toBe(false);
    await view.user.click(within(control).getByRole('button', { name: 'Customize encounter' }));
    const reopened = await screen.findByRole('dialog');
    fireEvent(reopened, new Event('cancel', { cancelable: true }));
    expect(reopened.isConnected).toBe(false);
    view.application.store.dispatch(authoredProjectUndoRequested());
    view.application.store.dispatch(authoredProjectRedoRequested());
  });

  it('selects, resets, and undoes a fixed Typhon egg-wave customization in the shared dialog', async () => {
    const project = loadSurfaceNOPQProject();
    const boss = project.route.biomes
      .find((biome) => biome.biomeKey === 'Q')
      ?.topology?.occurrences.find((occurrence) => occurrence.gameName === 'Q_Boss01');
    if (boss === undefined) throw new Error('normal Typhon Boss occurrence is missing');
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'Q',
      occurrenceById(boss.occurrenceId),
    );
    openRoomTab('Room Overview');
    await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
    const dialog = await screen.findByRole('dialog');
    const firstEggWave = within(dialog).getByRole('button', { name: 'First egg wave' });
    await view.user.click(firstEggWave);
    await view.user.click(screen.getByRole('option', { name: '3 Eidolon eggs' }));
    await saveEncounter(view.user, dialog);
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'Q')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === boss.occurrenceId);
      expect(occurrence?.encounters.customizationByPhase?.Encounter?.firstEggWave).toEqual({
        kind: 'single',
        choiceKey: 'eidolons',
      });
    });
    const workspace = view.application.store.getState().projectWorkspace;
    if (workspace.kind !== 'openProject') throw new Error('Typhon workspace is not open');
    const plan = compileExecutionPlan({
      product: assembleExecutionProduct({ assembly: workspace.assembly, catalog }),
    });
    expect(
      plan.occurrences
        .find((occurrence) => occurrence.id === boss.occurrenceId)
        ?.overview.encounterPhases.find((phase) => phase.slotKey === 'Encounter')?.customization,
    ).toContainEqual({
      decisionKey: 'firstEggWave',
      kind: 'single',
      choiceKey: 'eidolons',
      nativeId: 'TyphonHeadCastSummon03',
    });
    const reopened = await reopenEncounter(view.user);
    await view.user.click(within(reopened).getByRole('button', { name: 'First egg wave' }));
    await view.user.click(screen.getByRole('option', { name: 'Default' }));
    await saveEncounter(view.user, reopened);
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'Q')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === boss.occurrenceId);
      expect(occurrence?.encounters.customizationByPhase).toBeUndefined();
    });
    view.application.store.dispatch(authoredProjectUndoRequested());
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'Q')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === boss.occurrenceId);
      expect(occurrence?.encounters.customizationByPhase?.Encounter?.firstEggWave).toEqual({
        kind: 'single',
        choiceKey: 'eidolons',
      });
    });
  });

  it.each(['F', 'G'] as const)(
    'binds %s cocoon map and selector to the same independent position with Undo',
    async (biomeKey) => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(280);
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(500);
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 500, 280),
      );
      const project = loadUnderworldArachneCocoonsCheckpoint();
      const phase = arachneCocoonPhases[biomeKey];
      const occurrenceId = phase.owner.occurrenceId;
      const host = project.route.biomes
        .find((biome) => biome.biomeKey === biomeKey)!
        .topology!.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!;
      const ids = catalog.rooms.byKey[host.gameName]!.cocoonRewardPointIds!;
      const view = renderOccurrenceWorkbench(
        project,
        'Underworld',
        biomeKey,
        occurrenceById(occurrenceId),
      );
      const values = () =>
        view.application.store
          .getState()
          .projectWorkspace.history!.present.route.biomes.find(
            (biome) => biome.biomeKey === biomeKey,
          )!
          .topology!.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!.encounters
          .customizationByPhase?.Encounter;
      const priorCount = values()?.cocoonCount;
      const priorPoint = values()?.cocoonRewardPoint;
      openRoomTab('Room Overview');
      await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
      let dialog = await screen.findByRole('dialog');
      let marker = within(dialog).getByRole('button', { name: 'Reward cocoon 1' });
      expect(
        within(dialog)
          .getByRole('img', { name: `Map of ${host.gameName} cocoons` })
          .getAttribute('src'),
      ).toContain(`/assets/${biomeKey}/${host.gameName}.`);
      await view.user.click(marker);
      expect(marker.getAttribute('aria-pressed')).toBe('true');
      const selector = within(dialog).getByRole('button', { name: 'Reward position' });
      expect(selector.textContent).toContain('1');
      await view.user.click(selector);
      await view.user.click(screen.getByRole('option', { name: '2' }));
      expect(
        within(dialog)
          .getByRole('button', { name: 'Reward cocoon 2' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
      await saveEncounter(view.user, dialog);
      expect(values()?.cocoonRewardPoint).toEqual({
        kind: 'cocoonRewardPoint',
        spawnPointId: ids[1],
      });
      expect(values()?.cocoonCount).toEqual(priorCount);
      act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
      expect(values()?.cocoonRewardPoint).toEqual(priorPoint);
      dialog = await reopenEncounter(view.user);
      const second = within(dialog).getByRole('button', { name: 'Reward cocoon 2' });
      second.focus();
      await view.user.keyboard('{Enter}');
      expect(second.getAttribute('aria-pressed')).toBe('true');
      await view.user.click(within(dialog).getByRole('button', { name: 'Reward position' }));
      await view.user.click(screen.getByRole('option', { name: 'Any' }));
      expect(
        within(dialog)
          .getAllByRole('button', { name: /Reward cocoon/ })
          .every((button) => button.getAttribute('aria-pressed') === 'false'),
      ).toBe(true);
      marker = within(dialog).getByRole('button', { name: 'Reward cocoon 1' });
      const image = within(dialog).getByRole('img', { name: `Map of ${host.gameName} cocoons` });
      Object.defineProperties(image, {
        naturalWidth: { value: 2560 },
        naturalHeight: { value: 1440 },
      });
      fireEvent.load(image);
      const stage = image.parentElement!.parentElement!;
      const scroll = within(dialog).getByRole('region', {
        name: `Pan map of ${host.gameName} cocoons`,
      });
      await view.user.click(within(dialog).getByRole('button', { name: 'Map controls' }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Zoom in' }));
      expect(within(dialog).getByText('125%')).toBeTruthy();
      const beforePan = scroll.scrollLeft;
      const pointer = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 100 };
      fireEvent.pointerDown(stage, pointer);
      fireEvent.pointerMove(stage, { ...pointer, clientX: 160 });
      fireEvent.pointerUp(stage, pointer);
      expect(scroll.scrollLeft).toBeGreaterThan(beforePan);
      fireEvent.pointerDown(marker, pointer);
      fireEvent.pointerMove(marker, { ...pointer, clientX: 240 });
      fireEvent.pointerUp(marker, { ...pointer, clientX: 240 });
      fireEvent.click(marker, { detail: 1 });
      // A pan that starts on a marker does not select it.
      expect(marker.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Fit' }));
      expect(scroll.scrollLeft).toBe(0);
      expect(within(dialog).getByText('100%')).toBeTruthy();
    },
  );

  it('slides an Arachne cocoon count from Default and resets it to Default', async () => {
    const occurrenceId = goldenFOccurrenceId(5, 1);
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId },
      'Encounter',
    );
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'ArachneCombatF',
    });
    const cocoonCount = (view: ReturnType<typeof renderOccurrenceWorkbench>) =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'F')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)
        ?.encounters.customizationByPhase?.Encounter?.cocoonCount;
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Overview');
    await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
    let dialog = await screen.findByRole('dialog');
    const slider = within(dialog).getByRole('slider', { name: 'Cocoons' });
    expect(slider.getAttribute('aria-valuetext')).toBe('Default');
    expect(slider.getAttribute('min')).toBe('0');
    expect(slider.getAttribute('max')).toBe('7');
    const pointSelector = within(dialog).getByRole('button', { name: 'Reward position' });
    const point = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((b) => b.biomeKey === 'F')!
        .topology!.occurrences.find((o) => o.occurrenceId === occurrenceId)!.encounters
        .customizationByPhase?.Encounter?.cocoonRewardPoint;
    await view.user.click(pointSelector);
    await view.user.click(screen.getByRole('option', { name: '1' }));
    expect(pointSelector.textContent).toContain('1');
    const reset = () =>
      within(dialog).getByRole('button', { name: 'Reset Cocoons' }) as HTMLButtonElement;
    expect(reset().disabled).toBe(true);

    fireEvent.change(slider, { target: { value: '4' } });
    fireEvent.keyUp(slider, { key: 'ArrowRight' });
    expect(
      within(dialog).getByRole('slider', { name: 'Cocoons' }).getAttribute('aria-valuetext'),
    ).toBe('11');
    expect(reset().disabled).toBe(false);
    const before = view.application.store.getState().projectWorkspace.history!;
    await saveEncounter(view.user, dialog);
    // Both decisions commit as one edit, so one Undo restores both.
    expect(cocoonCount(view)).toEqual({ kind: 'cocoonCount', count: 11 });
    expect(point()).toMatchObject({ kind: 'cocoonRewardPoint' });
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      before.past.length + 1,
    );
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(cocoonCount(view)).toBeUndefined();
    expect(point()).toBeUndefined();
    act(() => view.application.store.dispatch(authoredProjectRedoRequested()));
    expect(cocoonCount(view)).toEqual({ kind: 'cocoonCount', count: 11 });

    dialog = await reopenEncounter(view.user);
    await view.user.click(reset());
    await saveEncounter(view.user, dialog);
    expect(cocoonCount(view)).toBeUndefined();

    dialog = await reopenEncounter(view.user);
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Cocoons' }), {
      target: { value: '7' },
    });
    fireEvent.keyUp(within(dialog).getByRole('slider', { name: 'Cocoons' }), { key: 'End' });
    expect(
      within(dialog).getByRole('slider', { name: 'Cocoons' }).getAttribute('aria-valuetext'),
    ).toBe('14');
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Cocoons' }), {
      target: { value: '0' },
    });
    fireEvent.keyUp(within(dialog).getByRole('slider', { name: 'Cocoons' }), { key: 'Home' });
    expect(
      within(dialog).getByRole('slider', { name: 'Cocoons' }).getAttribute('aria-valuetext'),
    ).toBe('Default');
  });

  it('disables Customize for an Anomaly roster whose context is unreached', async () => {
    const occurrenceId = 'golden-g-b3-e2';
    const project = applyProjectCommand(createCompleteFGAnomalyProject(), catalog, {
      kind: 'SelectEncounter',
      phase: createEncounterPhaseAddress(
        goldenFBiome,
        { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(1, 1) },
        'Encounter',
      ),
      encounterKey: 'ArtemisCombatF',
    });
    renderOccurrenceWorkbench(project, 'Underworld', 'G', occurrenceById(occurrenceId));
    openRoomTab('Room Overview');
    const trigger = screen.getByRole('button', {
      name: 'Customize encounter',
    }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(hintOf(trigger)).toBe('Waits on an earlier choice.');
  });

  it('stages an ordered Anomaly roster from engine candidates and resets it to Default', async () => {
    const occurrenceId = 'golden-g-b3-e2';
    const roster = (view: ReturnType<typeof renderOccurrenceWorkbench>) =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)
        ?.encounters.customizationByPhase?.Encounter?.infiniteRoster;
    const view = renderOccurrenceWorkbench(
      createCompleteFGAnomalyProject(),
      'Underworld',
      'G',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Overview');
    await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
    let dialog = await screen.findByRole('dialog');
    // The roster is the dialog's only setting, so the dialog's Reset alone resets it.
    expect(within(dialog).queryByRole('button', { name: 'Reset Enemy roster' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Reset' }).hasAttribute('disabled')).toBe(
      true,
    );

    // Normal-then-elite SpreadShot is not a native draw order.
    await view.user.click(within(dialog).getByRole('button', { name: 'Enemy roster' }));
    await view.user.click(await screen.findByRole('option', { name: 'Wretched Witch' }));
    await screen.findByRole('option', { name: 'Burn-Flinger' });
    expect(screen.queryByRole('option', { name: 'Elite Wretched Witch' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Finish Roster' })).toBeNull();
    // The roster picker's own Cancel, not the dialog's.
    await view.user.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(within(dialog).getByRole('button', { name: 'Enemy roster' }).textContent).toContain(
      'Default',
    );

    await view.user.click(within(dialog).getByRole('button', { name: 'Enemy roster' }));
    await view.user.click(await screen.findByRole('option', { name: 'Elite Wretched Witch' }));
    await view.user.click(await screen.findByRole('option', { name: 'Wretched Witch' }));
    // The single elite slot is spent.
    expect(screen.queryByRole('option', { name: 'Elite Bloodless' })).toBeNull();
    await view.user.click(await screen.findByRole('option', { name: 'Burn-Flinger' }));
    await view.user.click(await screen.findByRole('option', { name: 'Finish Roster' }));
    expect(within(dialog).getByRole('button', { name: 'Enemy roster' }).textContent).toContain(
      'Elite Wretched Witch · Wretched Witch · Burn-Flinger',
    );
    await saveEncounter(view.user, dialog);
    expect(roster(view)).toEqual({
      kind: 'infiniteRoster',
      typeKeys: ['SpreadShotUnit_Elite', 'SpreadShotUnit', 'BloodlessPitcher'],
    });

    dialog = await reopenEncounter(view.user);
    await view.user.click(within(dialog).getByRole('button', { name: 'Reset' }));
    await saveEncounter(view.user, dialog);
    expect(roster(view)).toBeUndefined();
  });

  it('marks a retained context-invalid Anomaly roster for repair without rewriting it', async () => {
    const occurrenceId = createOccurrenceId('golden-g-b3-e2');
    const invalid = {
      kind: 'infiniteRoster' as const,
      typeKeys: ['SpreadShotUnit', 'SpreadShotUnit_Elite'],
    };
    const project = applyProjectCommand(createCompleteFGAnomalyProject(), catalog, {
      kind: 'ReplaceEncounterCustomization',
      phase: createEncounterPhaseAddress(
        goldenGBiome,
        { kind: 'occurrence', occurrenceId },
        'Encounter',
      ),
      decisionKey: 'infiniteRoster',
      value: invalid,
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Overview');
    await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('Needs repair')).toBeNull();
    expect(dialogFinding(dialog)).toContain(
      `${catalogFindingLabels(catalog).enemy('SpreadShotUnit_Elite')} can't be drawn here`,
    );
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)
        ?.encounters.customizationByPhase?.Encounter?.infiniteRoster,
    ).toEqual(invalid);
  });

  it('shows and repairs a retained unavailable cocoon reward point', async () => {
    const occurrenceId = goldenFOccurrenceId(5, 1);
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId },
      'Encounter',
    );
    const selected = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'ArachneCombatF',
    });
    const project = applyProjectCommand(selected, catalog, {
      kind: 'ReplaceEncounterCustomization',
      phase,
      decisionKey: 'cocoonRewardPoint',
      value: { kind: 'cocoonRewardPoint', spawnPointId: 1 },
    });
    const finding = simulateProject(catalog, project).findings.find(
      (candidate) =>
        candidate.code === 'encounterCustomizationUnavailable' &&
        semanticAddressKey(candidate.origin) === semanticAddressKey(phase),
    )!;
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Overview');
    const trigger = screen.getByRole('button', { name: 'Customize encounter' });
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(screen.queryByRole('dialog')).toBeNull();
    await view.user.click(trigger);
    const dialog = await screen.findByRole('dialog');
    const selector = within(dialog).getByRole('button', { name: 'Reward position' });
    expect(finding.origin).toEqual(phase);
    expect(selector.textContent).toContain('1 (unavailable)');
    expect(selector.getAttribute('aria-invalid')).toBe('true');
    expect(hintOf(selector)).toBeNull();
    await view.user.click(selector);
    expect(
      screen.getByRole('option', { name: '1 (unavailable)' }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(within(dialog).queryByText('Needs repair')).toBeNull();
    expect(dialogFinding(dialog)).toContain("Reward cocoon's spot isn't in this room");
    const point = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'F')!
        .topology!.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!.encounters
        .customizationByPhase?.Encounter?.cocoonRewardPoint;
    expect(point()).toEqual({ kind: 'cocoonRewardPoint', spawnPointId: 1 });
    const validId =
      catalog.rooms.byKey[
        project.route.biomes[0]!.topology!.occurrences.find(
          (entry) => entry.occurrenceId === occurrenceId,
        )!.gameName
      ]!.cocoonRewardPointIds![0]!;
    await view.user.click(screen.getByRole('option', { name: '1' }));
    expect(dialogFinding(dialog) ?? '').not.toContain('reward position');
    expect(hintOf(selector)).toBeNull();
    await view.user.click(selector);
    expect(screen.queryByRole('option', { name: '1 (unavailable)' })).toBeNull();
    await view.user.keyboard('{Escape}');
    await saveEncounter(view.user, dialog);
    expect(point()).toEqual({ kind: 'cocoonRewardPoint', spawnPointId: Number(validId) });
  });

  it('saves an unrelated edit while a retained finding stays inherited', async () => {
    const occurrenceId = goldenFOccurrenceId(5, 1);
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId },
      'Encounter',
    );
    const selected = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'ArachneCombatF',
    });
    const project = applyProjectCommand(selected, catalog, {
      kind: 'ReplaceEncounterCustomization',
      phase,
      decisionKey: 'cocoonRewardPoint',
      value: { kind: 'cocoonRewardPoint', spawnPointId: 1 },
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    const encounter = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'F')!
        .topology!.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!.encounters
        .customizationByPhase?.Encounter;
    openRoomTab('Room Overview');
    const dialog = await reopenEncounter(view.user);
    const save = within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    const unavailable = "Reward cocoon's spot isn't in this room";
    expect(dialogFinding(dialog)).toContain(unavailable);
    expect(save.disabled).toBe(true);
    const slider = within(dialog).getByRole('slider', { name: 'Cocoons' });
    fireEvent.change(slider, { target: { value: '4' } });
    fireEvent.keyUp(slider, { key: 'ArrowRight' });
    // The inherited finding stays shown and does not block Save.
    expect(dialogFinding(dialog)).toContain(unavailable);
    expect(save.disabled).toBe(false);
    await saveEncounter(view.user, dialog);
    expect(encounter()).toMatchObject({
      cocoonCount: { kind: 'cocoonCount', count: 11 },
      cocoonRewardPoint: { kind: 'cocoonRewardPoint', spawnPointId: 1 },
    });
  });

  it('repairs a retained out-of-range cocoon count by choosing its clamped stop', async () => {
    const occurrenceId = goldenFOccurrenceId(5, 1);
    const selected = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase: createEncounterPhaseAddress(
        goldenFBiome,
        { kind: 'occurrence', occurrenceId },
        'Encounter',
      ),
      encounterKey: 'ArachneCombatF',
    });
    const saved = JSON.parse(encodeProjectDocument(selected)) as {
      route: {
        biomes: {
          biomeKey: string;
          topology: {
            occurrences: { occurrenceId: string; encounters: Record<string, unknown> }[];
          };
        }[];
      };
    };
    saved.route.biomes
      .find((biome) => biome.biomeKey === 'F')!
      .topology.occurrences.find(
        (occurrence) => occurrence.occurrenceId === occurrenceId,
      )!.encounters.customizationByPhase = {
      Encounter: { cocoonCount: { kind: 'cocoonCount', count: 20 } },
    };
    const project = parseProjectDocument(JSON.stringify(saved), catalog);
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    const cocoonCount = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'F')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)
        ?.encounters.customizationByPhase?.Encounter?.cocoonCount;
    openRoomTab('Room Overview');
    await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
    const dialog = await screen.findByRole('dialog');
    const slider = within(dialog).getByRole('slider', { name: 'Cocoons' });
    expect((slider as HTMLInputElement).value).toBe('7');
    expect(within(dialog).getByText('20 (unavailable)')).toBeTruthy();
    expect(slider.getAttribute('aria-invalid')).toBe('true');
    expect(hintOf(slider)).toBeNull();
    expect(within(dialog).queryByText('Needs repair')).toBeNull();
    expect(dialogFinding(dialog)).toContain('Cocoons must be 8–14');

    fireEvent.keyDown(slider, { key: 'End' });
    fireEvent.keyUp(slider, { key: 'End' });
    await waitFor(() => expect(dialogFinding(dialog) ?? '').not.toContain('Cocoons must be'));
    expect(slider.getAttribute('aria-invalid')).toBeNull();
    await saveEncounter(view.user, dialog);
    expect(cocoonCount()).toEqual({ kind: 'cocoonCount', count: 14 });
  });

  it('routes a reached retained Scylla finding to the manual popup trigger', async () => {
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: { kind: 'route', routeKey: 'Underworld' },
      vowKey: 'BossDifficultyShrineUpgrade',
      rank: 2,
    });
    const boss = project.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology?.occurrences.find((occurrence) => occurrence.gameName === 'G_Boss02');
    if (boss === undefined) throw new Error('rank-two Scylla Boss occurrence is missing');
    const phase = createEncounterPhaseAddress(
      goldenGBiome,
      { kind: 'occurrence', occurrenceId: boss.occurrenceId },
      'Encounter',
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceEncounterCustomization',
      phase,
      decisionKey: 'featuredPerformer',
      value: { kind: 'single', choiceKey: 'charybdis' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFearVowRank',
      route: { kind: 'route', routeKey: 'Underworld' },
      vowKey: 'BossDifficultyShrineUpgrade',
      rank: 1,
    });
    const finding = simulateProject(catalog, project).findings.find(
      (candidate) =>
        candidate.code === 'encounterCustomizationUnavailable' &&
        semanticAddressKey(candidate.origin) === semanticAddressKey(phase),
    );
    if (finding === undefined) throw new Error('retained Scylla customization finding is missing');
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(boss.occurrenceId),
    );
    openRoomTab('Room Overview');
    const trigger = screen.getByRole('button', { name: 'Customize encounter' });
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(trigger.dataset.hasFindings).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('dialog.trait-offer-dialog-backdrop')).toBeNull();
    await view.user.click(trigger);
    const dialog = await screen.findByRole('dialog');
    const performer = within(dialog).getByRole('button', { name: 'Featured performer' });
    await view.user.click(performer);
    expect(
      screen.getByRole('option', { name: 'Charybdis (unavailable)' }).getAttribute('aria-disabled'),
    ).toBe('true');
    await view.user.click(screen.getByRole('option', { name: 'Default' }));
    await saveEncounter(view.user, dialog);
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === boss.occurrenceId);
      expect(occurrence?.encounters.customizationByPhase).toBeUndefined();
    });
  });

  it('authors an Eris ordered prefix without discarding its second choice on first-choice edits', async () => {
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: { kind: 'route', routeKey: 'Surface' },
      vowKey: 'BossDifficultyShrineUpgrade',
      rank: 2,
    });
    const boss = project.route.biomes
      .find((biome) => biome.biomeKey === 'O')
      ?.topology?.occurrences.find((occurrence) => occurrence.gameName === 'O_Boss02');
    if (boss === undefined) throw new Error('Rival Eris Boss occurrence is missing');
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrenceById(boss.occurrenceId),
    );
    openRoomTab('Room Overview');
    await view.user.click(screen.getByRole('button', { name: 'Customize encounter' }));
    const dialog = await screen.findByRole('dialog');
    for (const name of ['Early summons', 'Late summons']) {
      const group = within(dialog).getByRole('region', { name });
      expect(within(group).getByRole('heading', { level: 3, name })).toBeTruthy();
      expect(within(group).getAllByRole('button')).toHaveLength(2);
    }
    expect(
      within(dialog).getByRole('button', { name: 'Early summons use 2' }).hasAttribute('disabled'),
    ).toBe(true);
    await view.user.click(within(dialog).getByRole('button', { name: 'Early summons use 1' }));
    await view.user.click(screen.getByRole('option', { name: 'Elite Harpy Talon' }));
    await view.user.click(within(dialog).getByRole('button', { name: 'Early summons use 2' }));
    await view.user.click(screen.getByRole('button', { name: /^Unavailable/ }));
    expect(
      screen.getByRole('option', { name: /^Elite Harpy Talon/ }).getAttribute('aria-disabled'),
    ).toBe('true');
    await view.user.click(screen.getByRole('option', { name: 'Elite Anchor' }));
    await view.user.click(within(dialog).getByRole('button', { name: 'Early summons use 1' }));
    await view.user.click(screen.getByRole('option', { name: 'Hellifishie' }));
    await saveEncounter(view.user, dialog);
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'O')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === boss.occurrenceId);
      expect(occurrence?.encounters.customizationByPhase?.Encounter?.earlySummons).toEqual({
        kind: 'orderedPrefix',
        choiceKeys: ['jellyfish', 'swab'],
      });
    });
    // Resetting the first use drops the later use and clears the decision.
    const reopened = await reopenEncounter(view.user);
    await view.user.click(within(reopened).getByRole('button', { name: 'Early summons use 1' }));
    await view.user.click(screen.getByRole('option', { name: 'Default' }));
    await saveEncounter(view.user, reopened);
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'O')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === boss.occurrenceId);
      expect(occurrence?.encounters.customizationByPhase?.Encounter?.earlySummons).toBeUndefined();
    });
  });

  it('renders the additive Gorgon condition and Athena child for a pending phase', async () => {
    const occurrenceId = pOccurrenceId('P_Combat12', 8, 1);
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    });
    const view = renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(occurrenceId));
    openRoomTab('Room Timeline');
    const condition = within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole(
      'button',
      {
        name: 'No Death Defiance',
      },
    ) as HTMLButtonElement;
    expect(condition.disabled).toBe(false);
    expect(condition.getAttribute('aria-pressed')).toBe('false');
    expect(
      within(
        within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('group', {
          name: / outcome choices$/,
        }),
      ).getByRole('button', {
        name: 'No Death Defiance',
      }),
    ).toBe(condition);
    await view.user.click(condition);
    // The Gorgon's Athena is talked to from the live row.
    await takeLive(view.user, 'Gorgon', /^Talk to/);
    // Talking to her opens her offer on the staged talk; Cancel places nothing.
    const offer = await screen.findByRole('dialog');
    await view.user.click(within(offer).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(liveChip('Gorgon')).toBeTruthy();
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'P')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId)
        ?.encounters.gorgonResultByPhase?.Combat?.athenaTriggerConditionMet,
    ).toBe(true);
  });

  it('keeps a context-invalid Gorgon child visible as a repair surface', async () => {
    const occurrenceId = pOccurrenceId('P_Combat12', 8, 1);
    const phase = createEncounterPhaseAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId },
      'Combat',
    );
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase,
      value: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonAthenaOffer',
      trait: createTraitOfferAddress(createGorgonPhaseAddress(phase), 'gorgonAthena'),
      value: {
        traitKeys: [
          'InvulnerabilityDashBoon',
          'RetaliateInvulnerabilityBoon',
          'FocusLastStandBoon',
        ],
        selectedOptionKey: 'option1',
      },
    });
    project = collectTestRequiredItems(
      applyProjectCommand(project, catalog, {
        kind: 'SelectEncounter',
        phase,
        encounterKey: 'AthenaCombatP',
      }),
    );
    const view = renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(occurrenceId));
    openRoomTab('Room Timeline');
    const condition = within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole(
      'button',
      {
        name: 'No Death Defiance',
      },
    ) as HTMLButtonElement;
    expect(condition.getAttribute('aria-pressed')).toBe('true');
    expect(condition.disabled).toBe(false);
    // Talked to before the blocked Athena offer, the Gorgon row is reached with its unsupported support.
    // The blocked offer stops the walk, so the Gorgon is taken through the gap above the stop.
    await takeAtStop(view.user, 'Gorgon', /^Talk to/);
    // Its offer cannot open on the staged talk, so the talk is taken and the row holds the offer.
    expect(
      within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
        name: 'Edit Trait · Divine Dash',
      }),
    ).toBeTruthy();
    await view.user.click(condition);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'No Death Defiance' })).toBeNull();
    });
    const updatedOccurrence = view.application.store
      .getState()
      .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'P')
      ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
    expect(updatedOccurrence?.roomActions.order).not.toContainEqual({
      kind: 'interactGorgon',
      phaseKey: 'Combat',
    });
  });

  it('targets an unavailable Gorgon condition on its toggle and clears its action', async () => {
    const occurrenceId = pOccurrenceId('P_Combat12', 8, 1);
    const phase = createEncounterPhaseAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId },
      'Combat',
    );
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase,
      value: true,
    });
    const view = renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(occurrenceId));
    openRoomTab('Room Timeline');
    const condition = within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole(
      'button',
      {
        name: 'No Death Defiance',
      },
    );
    expect(condition.getAttribute('data-has-findings')).toBe('true');
    expect(condition.getAttribute('aria-description')).toContain('Gorgon Amulet cannot trigger');
    await view.user.click(condition);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'No Death Defiance' })).toBeNull();
    });
    expect(screen.queryByText('Talk to Athena')).toBeNull();
    const updatedOccurrence = view.application.store
      .getState()
      .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'P')
      ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
    expect(updatedOccurrence?.roomActions.order).not.toContainEqual({
      kind: 'interactGorgon',
      phaseKey: 'Combat',
    });
  });

  it('renders and dispatches the phase-local Fig Leaf toggle on a supported fixed phase', async () => {
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'SkipEncounterKeepsake',
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'N',
      occurrenceById(nOccurrenceIds.preHub),
    );
    openRoomTab('Room Timeline');
    const skip = within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
      name: 'Fig Leaf skip',
    });
    expect((skip as HTMLButtonElement).disabled).toBe(false);
    expect(
      within(
        within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('group', {
          name: / start$/,
        }),
      ).getByRole('button', {
        name: 'Fig Leaf skip',
      }),
    ).toBe(skip);
    (skip as HTMLButtonElement).focus();
    await view.user.keyboard(' ');
    await waitFor(() => {
      const occurrence = view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find(
          (candidate) => candidate.occurrenceId === nOccurrenceIds.preHub,
        );
      expect(occurrence?.encounters.figLeafSkipByPhase).toMatchObject({ Encounter: true });
    });
  });

  it('targets an unavailable Fig Leaf skip on its Timeline toggle, not the Overview identity', async () => {
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
      'Encounter',
    );
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceFigLeafSkip',
      phase,
      value: true,
    });
    const finding = simulateProject(catalog, project).findings.find(
      (entry) => entry.code === 'figLeafSkipUnavailable',
    );
    if (finding === undefined) throw new Error('Fig Leaf finding missing');
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(phase.owner.occurrenceId),
    );
    const identity = screen.getByLabelText('Encounter phase');
    expect(within(identity).getByRole('button', { name: 'Encounter' }).dataset.hasFindings).toBe(
      'false',
    );
    openRoomTab('Room Timeline');
    act(() => {
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      );
    });
    const skip = timeline().getByRole('button', { name: 'Fig Leaf skip' });
    expect(skip.dataset.hasFindings).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(skip));
  });

  it('groups retained event selections together so conflicting authoring remains repairable', async () => {
    const occurrenceId = pOccurrenceId('P_Combat12', 8, 1);
    const phase = createEncounterPhaseAddress(
      pBiome,
      { kind: 'occurrence', occurrenceId },
      'Combat',
    );
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase,
      value: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFigLeafSkip',
      phase,
      value: true,
    });
    const view = renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(occurrenceId));
    openRoomTab('Room Timeline');
    // Both wait past the stop, the skip on the start, the condition on the fight's outcome.
    openNotReached();
    const start = screen.getByRole('group', { name: / start$/ });
    const skip = within(start).getByRole('button', {
      name: 'Fig Leaf skip',
    }) as HTMLButtonElement;
    expect(skip.getAttribute('aria-pressed')).toBe('true');
    expect(skip.disabled).toBe(false);
    const outcome = screen.getByRole('group', { name: / outcome choices$/ });
    const condition = within(outcome).getByRole('button', {
      name: 'No Death Defiance',
    }) as HTMLButtonElement;
    expect(condition.getAttribute('aria-pressed')).toBe('true');
    // A retained condition owns its finding, so it stays clearable.
    expect(condition.disabled).toBe(false);
    await view.user.click(skip);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Fig Leaf skip' })).toBeNull();
    });
  });

  it('places a Narcissus Mystery Boon at its god and that god’s offer', async () => {
    let project = createCompleteFGProject();
    const occurrence = project.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology?.occurrences.find((candidate) => candidate.gameName === 'G_Story01');
    if (occurrence === undefined) throw new Error('Golden G has no Narcissus story');
    const decision = project.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology?.decisions.find(
        (candidate) =>
          candidate.kind === 'exit' &&
          candidate.normal.targets.some(
            (target) => target.occurrenceId === occurrence.occurrenceId,
          ),
      );
    if (decision === undefined || decision.kind !== 'exit') {
      throw new Error('Narcissus story has no owning door decision');
    }
    const target = decision.normal.targets.find(
      (candidate) => candidate.occurrenceId === occurrence.occurrenceId,
    );
    if (target === undefined) throw new Error('Narcissus target is missing');
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenGBiome, decision.source),
      value: { kind: 'normal', exitKey: target.exitKey },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createEncounterPhaseAddress(
          goldenGBiome,
          { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
          'Encounter',
        ),
        'selection',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Narcissus',
        options: [
          { traitKey: 'NarcissusI' },
          { traitKey: 'NarcissusB' },
          { traitKey: 'NarcissusC' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    project = insertRoomAction(
      project,
      goldenGBiome,
      occurrence.occurrenceId,
      { kind: 'interactEncounter', phaseKey: 'Encounter' },
      0,
    );
    project = withoutTraitDrops(project, goldenGBiome, occurrence.occurrenceId);
    const narcissusSite = selectedNarcissusPickupSite(project, occurrence.occurrenceId);
    const mysteryBoon = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(
        createOccurrenceAddress(goldenGBiome, occurrence.occurrenceId),
        narcissusSite,
      ),
      'mysteryBoon',
    );
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(occurrence.occurrenceId),
    );
    openRoomTab('Room Timeline');
    const authoredOccurrence = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find(
          (candidate) => candidate.occurrenceId === occurrence.occurrenceId,
        );
    // The optional pickup waits as a spawn chip; it has no source picker until it is taken.
    expect(queryTimelineRow(/^Collect Mystery Boon/)).toBeNull();
    expect(optionalActionNames()).toContain('Mixed Blessings: Mystery Boon');
    expect(
      authoredOccurrence()?.acquisitionSites?.[narcissusSite]?.pickupEntries?.mysteryBoon,
    ).toBeNull();
    await takeMysteryBox(view.user, 'Mystery Boon', 'Collect', 'Hestia');
    expect(timelineRow(/^Collect Mystery Boon/)).toBeTruthy();
    await waitFor(() =>
      expect(
        authoredOccurrence()?.acquisitionSites?.[narcissusSite]?.pickupEntries?.mysteryBoon,
      ).toMatchObject({
        offer: { payload: { kind: 'BoonSource', source: 'HestiaUpgrade' } },
        traitOffersByAcquisitionRole: { hiddenSource: { giverKey: 'Hestia' } },
      }),
    );
    expect(authoredOccurrence()?.roomActions.order).toEqual(
      withItemContents(
        view.application.store.getState().projectWorkspace.history!.present,
        createOccurrenceAddress(goldenGBiome, occurrence.occurrenceId),
        [
          { kind: 'interactEncounter', phaseKey: 'Encounter' },
          { kind: 'interactAcquisitionEntry', siteKey: narcissusSite, entryKey: 'mysteryBoon' },
        ],
      ),
    );

    const hiddenSource = workspaceProjection(view.application).interactions.traitOffers.get(
      semanticAddressKey(createTraitOfferAddress(mysteryBoon, 'hiddenSource')),
    );
    const hiddenSourceDraft = hiddenSource?.traitOfferStartingOutcome?.();
    if (hiddenSource === undefined)
      throw new Error('Narcissus Blind Box hidden-source editor is missing');
    if (hiddenSourceDraft === undefined)
      throw new Error('Narcissus Blind Box hidden-source starting draft is missing');
    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched(hiddenSource.intentFor(hiddenSourceDraft).command),
      ),
    );
    const hasAcquiredMysteryBoon = () => {
      const evaluated = simulateProject(
        catalog,
        view.application.store.getState().projectWorkspace.history!.present,
      ).route?.biomes.find((biome) => biome.biomeKey === 'G');
      return (
        evaluated !== undefined &&
        'rewards' in evaluated &&
        [evaluated.rewards.frontier!].some((branch) =>
          branch.events.some(
            (event) =>
              event.kind === 'concreteAcquisition' &&
              event.settlement?.entry.entryKey === 'mysteryBoon',
          ),
        )
      );
    };
    expect(hasAcquiredMysteryBoon()).toBe(true);
    await view.user.click(
      screen.getByRole('button', {
        name: 'Remove Collect Mystery Boon from timeline',
      }),
    );
    expect(authoredOccurrence()?.roomActions.order).toEqual([
      { kind: 'interactEncounter', phaseKey: 'Encounter' },
    ]);
    expect(hasAcquiredMysteryBoon()).toBe(false);
    expect(queryTimelineRow(/^Collect Mystery Boon/)).toBeNull();
    expect(optionalActionNames()).toContain('Mixed Blessings: Mystery Boon');
    expect(
      workspaceProjection(view.application).interactions.traitOffers.has(
        semanticAddressKey(createTraitOfferAddress(mysteryBoon, 'hiddenSource')),
      ),
    ).toBe(false);
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(authoredOccurrence()?.roomActions.order.at(-1)).toEqual(
      withItemContent(
        view.application.store.getState().projectWorkspace.history!.present,
        createOccurrenceAddress(goldenGBiome, occurrence.occurrenceId),
        { kind: 'interactAcquisitionEntry', siteKey: narcissusSite, entryKey: 'mysteryBoon' },
      ),
    );
    expect(hasAcquiredMysteryBoon()).toBe(true);
    act(() => view.application.store.dispatch(authoredProjectRedoRequested()));
    expect(hasAcquiredMysteryBoon()).toBe(false);
    expect(optionalActionNames()).toContain('Mixed Blessings: Mystery Boon');
  });

  it('activates and retires a Narcissus Pom target with its timeline pickup', async () => {
    let project = createCompleteFGProject();
    const occurrence = project.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology?.occurrences.find((room) => room.gameName === 'G_Story01');
    if (occurrence === undefined) throw new Error('Golden G has no Narcissus story');
    for (const selectedOptionKey of ['option3', 'option1'] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(
          createEncounterPhaseAddress(
            goldenGBiome,
            { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
            'Encounter',
          ),
          'selection',
        ),
        value: {
          kind: 'traits',
          giverKey: 'Narcissus',
          options: [
            { traitKey: 'NarcissusA' },
            { traitKey: 'NarcissusB' },
            { traitKey: 'NarcissusG' },
          ],
          selectedOptionKey,
        },
      });
    }
    project = withoutTraitDrops(project, goldenGBiome, occurrence.occurrenceId);
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(occurrence.occurrenceId),
    );
    openRoomTab('Room Timeline');
    const pickupRow = () => timelineRow('Collect Pom Slice');
    // The untaken pickup has no Pom editor: it waits as a spawn chip.
    expect(queryTimelineRow('Collect Pom Slice')).toBeNull();
    expect(optionalActionNames()).toContain('Verdure Sampler: Pom Slice');
    // Collecting it opens its Pom on the staged collect; Save takes both as one edit.
    const before = view.application.store.getState().projectWorkspace.history!.past.length;
    await addOptionalAction(view.user, 'Pom Slice');
    await view.user.click(
      await screen.findByRole('button', { name: 'Recorded random Pom target' }),
    );
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    const target = options.find((option) => option.getAttribute('aria-disabled') !== 'true');
    if (target === undefined) throw new Error('Narcissus Pom has no available target');
    await view.user.click(target);
    expect(queryTimelineRow('Collect Pom Slice')).toBeNull();
    await view.user.click(screen.getByRole('button', { name: 'Save Pom' }));
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      before + 1,
    );
    expect(pickupRow()).toBeTruthy();
    const authored = view.application.store.getState().projectWorkspace.history!.present;
    expect(
      simulateProject(catalog, authored).route.biomes.find((biome) => biome.biomeKey === 'G')
        ?.findings,
    ).toEqual([]);
    await view.user.click(
      screen.getByRole('button', {
        name: 'Remove Collect Pom Slice from timeline',
      }),
    );
    expect(queryTimelineRow('Collect Pom Slice')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit Pom/ })).toBeNull();
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(view.application.store.getState().projectWorkspace.history!.present).toBe(authored);
    expect(within(pickupRow()).getByRole('button', { name: /^Edit Pom · / })).toBeTruthy();
  });

  it('picks up and Time Piece-converts Psyche as one undoable Narcissus row edit', async () => {
    let project = createCompleteFGProject();
    const occurrence = project.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology?.occurrences.find((candidate) => candidate.gameName === 'G_Story01');
    if (occurrence === undefined) throw new Error('Golden G has no Narcissus story');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createEncounterPhaseAddress(
          goldenGBiome,
          { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
          'Encounter',
        ),
        'selection',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Narcissus',
        options: [
          { traitKey: 'NarcissusD' },
          { traitKey: 'NarcissusB' },
          { traitKey: 'NarcissusE' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    project = insertRoomAction(
      project,
      goldenGBiome,
      occurrence.occurrenceId,
      { kind: 'interactEncounter', phaseKey: 'Encounter' },
      0,
    );
    project = withoutTraitDrops(project, goldenGBiome, occurrence.occurrenceId);
    const narcissusSite = selectedNarcissusPickupSite(project, occurrence.occurrenceId);
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(occurrence.occurrenceId),
    );
    openRoomTab('Room Timeline');
    const authoredOccurrence = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find(
          (candidate) => candidate.occurrenceId === occurrence.occurrenceId,
        );

    // The untaken pickup has no outcome choice: it waits as a spawn chip.
    expect(queryTimelineRow(/^Collect Psyche/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^How to take Psyche/ })).toBeNull();
    await addOptionalAction(view.user, /^Psyche/);
    expect(authoredOccurrence()?.roomActions.order.at(-1)).toEqual(
      withItemContent(
        view.application.store.getState().projectWorkspace.history!.present,
        createOccurrenceAddress(goldenGBiome, occurrence.occurrenceId),
        { kind: 'interactAcquisitionEntry', siteKey: narcissusSite, entryKey: 'psyche' },
      ),
    );
    const orderedPsycheRow = timelineRow(/^Collect Psyche/);
    expect(within(orderedPsycheRow).queryByRole('button', { name: 'Reward' })).toBeNull();
    // The Time Piece conversion is the row's verb choice.
    await view.user.click(
      within(orderedPsycheRow).getByRole('button', { name: /^How to take Psyche: Collect/ }),
    );
    await view.user.click(await screen.findByRole('option', { name: 'Goldify' }));
    expect(
      authoredOccurrence()?.acquisitionSites?.[narcissusSite]?.pickupEntries?.psyche
        ?.dispositionByAcquisitionRole.self,
    ).toEqual({
      kind: 'timePiece',
    });

    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    expect(
      authoredOccurrence()?.acquisitionSites?.[narcissusSite]?.pickupEntries?.psyche
        ?.dispositionByAcquisitionRole.self,
    ).toEqual({ kind: 'normal' });
    act(() => view.application.store.dispatch(authoredProjectRedoRequested()));
    expect(
      authoredOccurrence()?.acquisitionSites?.[narcissusSite]?.pickupEntries?.psyche
        ?.dispositionByAcquisitionRole.self,
    ).toEqual({ kind: 'timePiece' });
  });

  it('adds a later Narcissus pickup while an earlier participant is context-invalid', async () => {
    let project = createCompleteFGProject();
    const occurrence = project.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology?.occurrences.find((candidate) => candidate.gameName === 'G_Story01');
    if (occurrence === undefined) throw new Error('Golden G has no Narcissus story');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createEncounterPhaseAddress(
          goldenGBiome,
          { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
          'Encounter',
        ),
        'selection',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Narcissus',
        options: [
          { traitKey: 'NarcissusD' },
          { traitKey: 'NarcissusB' },
          { traitKey: 'NarcissusE' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    const narcissusSite = selectedNarcissusPickupSite(project, occurrence.occurrenceId);
    const site = createAcquisitionSiteAddress(
      createOccurrenceAddress(goldenGBiome, occurrence.occurrenceId),
      narcissusSite,
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(
        createAcquisitionEntryAddress(site, 'psyche'),
        'self',
      ),
      value: { kind: 'timePiece' },
    });
    project = insertRoomAction(
      project,
      goldenGBiome,
      occurrence.occurrenceId,
      { kind: 'interactEncounter', phaseKey: 'Encounter' },
      0,
    );
    project = withoutTraitDrops(project, goldenGBiome, occurrence.occurrenceId);
    project = insertRoomAction(
      project,
      goldenGBiome,
      occurrence.occurrenceId,
      { kind: 'interactAcquisitionEntry', siteKey: narcissusSite, entryKey: 'psyche' },
      1,
    );
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(occurrence.occurrenceId),
    );
    openRoomTab('Room Timeline');
    // The context-invalid participant stops the walk: picking it up adds the pickup above it.
    await takeAtStop(view.user, /^Max Magick/, 'Collect');

    const present = view.application.store.getState().projectWorkspace.history!.present;
    expect(
      present.route?.biomes
        .find((biome) => biome.biomeKey === 'G')
        ?.topology?.occurrences.find(
          (candidate) => candidate.occurrenceId === occurrence.occurrenceId,
        )?.roomActions.order,
    ).toContainEqual(
      withItemContent(present, createOccurrenceAddress(goldenGBiome, occurrence.occurrenceId), {
        kind: 'interactAcquisitionEntry',
        siteKey: narcissusSite,
        entryKey: 'maxMana',
      }),
    );
  });

  it('keeps the incoming reward in the room banner across tabs without another editor', () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'N',
      occurrenceById(nOccurrenceId('combat02')),
    );
    const historyLength = view.application.store.getState().projectWorkspace.history!.past.length;
    expect(screen.getByRole('heading', { level: 3, name: 'Combat 02' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Incoming reward' }).textContent).toContain(
      'Big Max Magick',
    );
    expect(
      screen.getByRole('region', { name: 'Incoming reward' }).closest('header'),
    ).not.toBeNull();
    openRoomTab('Room Timeline');
    expect(screen.getByRole('region', { name: 'Incoming reward' }).textContent).toContain(
      'Big Max Magick',
    );
    expect(screen.queryByLabelText('Hub reward')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Hub reward' })).toBeNull();
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyLength,
    );
  });

  it('summarizes a fixed Hub reward in the room banner', () => {
    const project = loadSurfaceNStoryBoardProject();
    renderStaticOccurrenceWorkbench(
      project,
      'Surface',
      'N',
      occurrenceById(nOccurrenceId('story')),
    );

    expect(screen.getByRole('heading', { level: 3, name: 'Medea' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Incoming reward' }).textContent).toContain('Story');
    expect(screen.queryByLabelText('Hub reward')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Hub reward' })).toBeNull();
  });

  it('withholds dormant Ephyra side controls and leaves rooms without local detail compact', () => {
    renderStaticOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'N',
      occurrenceById(nOccurrenceId('combat10')),
    );
    expect(
      screen.queryByText(
        'Side rooms become available after this room is selected in the visit order.',
      ),
    ).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Side rooms' })).toBeNull();
    expect(screen.queryByLabelText('Open Side Room 01')).toBeNull();
    cleanup();

    renderStaticOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'N',
      occurrenceById(nOccurrenceId('miniBoss01')),
    );
    expect(screen.queryByText('No additional room details.')).toBeNull();
    expect(screen.queryByText('Fixed reward:')).toBeNull();
  });

  it('exposes the direct Encounter section when the F default set becomes meaningful', () => {
    const occurrenceId = goldenFOccurrenceId(1, 1);
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId },
      'Encounter',
    );
    const view = renderOccurrenceWorkbench(
      createCompleteFGProject(),
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    const node = workspaceBiome(view.application, 'Underworld', 'F').nodes.find(
      (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
    );
    if (node === undefined) throw new Error('F occurrence workbench is missing');

    expect(node.room.encounterPhases).toEqual(
      expect.arrayContaining([expect.objectContaining({ address: phase, customizable: true })]),
    );
    expect(workspaceProjection(view.application).focusByOwner.has(semanticAddressKey(phase))).toBe(
      true,
    );
    expect(
      workspaceProjection(view.application).interactions.encounterPhases.has(
        semanticAddressKey(phase),
      ),
    ).toBe(true);
    openRoomTab('Room Overview');
    expect(screen.getByLabelText('Encounter phase')).toBeTruthy();
  });

  it('keeps the P entrance encounter picker available after selecting Empty', async () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'P',
      occurrenceById(pOccurrenceIds.intro),
    );
    openRoomTab('Room Overview');

    const encounterControl = screen.getByLabelText('Encounter phase');
    await view.user.click(within(encounterControl).getByRole('button', { name: 'Encounter' }));
    await view.user.click(screen.getByRole('option', { name: 'Empty' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Encounter phase')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Encounter' }).textContent).toContain('Empty');
    });

    const retainedControl = screen.getByLabelText('Encounter phase');
    await view.user.click(within(retainedControl).getByRole('button', { name: 'Encounter' }));
    await view.user.click(screen.getByRole('option', { name: 'Preset 01' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Encounter phase')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Encounter' }).textContent).toContain('Preset 01');
    });
  });

  it('withholds and restores the P Combat suffix after a terminating Heracles Intro selection', async () => {
    const occurrenceId = pOccurrenceId('P_Combat02', 2, 1);
    const owner = { kind: 'occurrence' as const, occurrenceId };
    const intro = createEncounterPhaseAddress(pBiome, owner, 'Intro');
    const combat = createEncounterPhaseAddress(pBiome, owner, 'Combat');
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'P',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Overview');
    const retainedCombat = occurrenceEncounterSelections(
      view.application.store.getState().projectWorkspace.history!.present,
      'Surface',
      'P',
      occurrenceId,
    ).Combat;

    if (retainedCombat === undefined)
      throw new Error('P Combat 02 has no retained Combat selection');

    const historyBefore = view.application.store.getState().projectWorkspace.history!.past.length;
    const introControl = screen.getByLabelText('Pre-combat encounter phase');
    expect(screen.getByLabelText('Follow-up encounter phase')).toBeTruthy();
    expect(
      workspaceProjection(view.application).interactions.encounterPhases.has(
        semanticAddressKey(combat),
      ),
    ).toBe(true);

    await view.user.click(within(introControl).getByRole('button', { name: 'Pre-combat' }));
    await view.user.click(screen.getByRole('option', { name: /Heracles combat/ }));

    await waitFor(() => expect(screen.queryByLabelText('Follow-up encounter phase')).toBeNull());
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );
    expect(
      occurrenceEncounterSelections(
        view.application.store.getState().projectWorkspace.history!.present,
        'Surface',
        'P',
        occurrenceId,
      ),
    ).toMatchObject({ Combat: retainedCombat, Intro: 'HeraclesCombatP' });
    expect(
      workspaceProjection(view.application).interactions.encounterPhases.has(
        semanticAddressKey(combat),
      ),
    ).toBe(false);
    expect(workspaceProjection(view.application).focusByOwner.has(semanticAddressKey(combat))).toBe(
      false,
    );

    await view.user.click(within(introControl).getByRole('button', { name: 'Pre-combat' }));
    await view.user.click(screen.getByRole('option', { name: /^Combat(?! \(Chronos\))/ }));

    await waitFor(() => expect(screen.getByLabelText('Follow-up encounter phase')).toBeTruthy());
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 2,
    );
    expect(
      occurrenceEncounterSelections(
        view.application.store.getState().projectWorkspace.history!.present,
        'Surface',
        'P',
        occurrenceId,
      ),
    ).toMatchObject({ Combat: retainedCombat, Intro: 'GeneratedP_PreCombat' });
    expect(
      workspaceProjection(view.application).interactions.encounterPhases.get(
        semanticAddressKey(combat),
      ),
    ).toMatchObject({
      owner: combat,
      selected: retainedCombat,
    });
    expect(workspaceProjection(view.application).focusByOwner.has(semanticAddressKey(intro))).toBe(
      true,
    );
  });

  it('keeps P Combat interactive when the selected Heracles Intro is invalid', async () => {
    const occurrenceId = pOccurrenceId('P_Combat02', 2, 1);
    const owner = { kind: 'occurrence' as const, occurrenceId };
    const intro = createEncounterPhaseAddress(pBiome, owner, 'Intro');
    const combat = createEncounterPhaseAddress(pBiome, owner, 'Combat');
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      encounterKey: 'HeraclesCombatP',
      kind: 'SelectEncounter',
      phase: intro,
    });
    project = applyProjectCommand(project, catalog, {
      encounterKey: 'HeraclesCombatN',
      kind: 'SelectEncounter',
      phase: createEncounterPhaseAddress(
        nBiome,
        { kind: 'occurrence', occurrenceId: nOccurrenceId('combat05') },
        'Encounter',
      ),
    });
    project = collectTestRequiredItems(project);
    const view = renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(occurrenceId));
    openRoomTab('Room Overview');

    const introControl = screen.getByLabelText('Pre-combat encounter phase');
    const combatControl = screen.getByLabelText('Follow-up encounter phase');
    expect(
      workspaceProjection(view.application).interactions.encounterPhases.has(
        semanticAddressKey(combat),
      ),
    ).toBe(true);
    await view.user.click(within(introControl).getByRole('button', { name: 'Pre-combat' }));
    await waitFor(() =>
      expect(
        within(introControl)
          .getByRole('button', { name: 'Pre-combat' })
          .getAttribute('data-candidate-state'),
      ).toBe('impossible'),
    );

    const combatPicker = within(combatControl).getByRole('button', { name: 'Follow-up' });
    expect((combatPicker as HTMLButtonElement).disabled).toBe(false);
    await view.user.click(combatPicker);
    await waitFor(() =>
      expect(combatPicker.getAttribute('data-candidate-state')).toBe('unassessed'),
    );
  });

  it('retains an activation-invalid multi-choice Ship phase as an unavailable encounter selector', async () => {
    const occurrence = createOccurrenceAddress(oBiome, oOccurrenceIds.combat04);
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      encounterCount: 3,
      kind: 'ReplaceShipEncounterCount',
      occurrence,
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrenceById(oOccurrenceIds.combat04),
    );
    openRoomTab('Room Overview');
    const count = screen.getByRole('button', { name: 'Phases' });
    await view.user.click(count);
    await waitFor(() => expect(count.dataset.candidateState).toBe('impossible'));
    await view.user.keyboard('{Escape}');
    openRoomTab('Phase 2 Timeline');
    // The room stops at its Overview, so the phase's banner waits until it is repaired there.
    expect(screen.queryByLabelText('Encounter started')).toBeNull();
    openRoomTab('Room Overview');
    const phase = screen.getByLabelText('Phase 2 encounter phase');
    const phaseAddress = createEncounterPhaseAddress(
      oBiome,
      { kind: 'occurrence', occurrenceId: oOccurrenceIds.combat04 },
      'Combat2',
    );
    const finding = simulateProject(catalog, project).findings.find(
      (candidate) => semanticAddressKey(candidate.origin) === semanticAddressKey(phaseAddress),
    );
    if (finding === undefined) throw new Error('invalid Ship Combat2 finding is missing');
    const historyLength = view.application.store.getState().projectWorkspace.history!.past.length;

    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    await waitFor(() => expect(phase.contains(document.activeElement)).toBe(true));
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyLength,
    );
    expect(phase.dataset.readOnly).toBeUndefined();
    const encounter = within(phase).getByRole('button', { name: 'Phase 2' });
    await view.user.click(encounter);
    await waitFor(() => {
      expect(encounter.getAttribute('data-candidate-state')).toBe('impossible');
      expect(
        screen.getAllByText(/Requires biome encounter depth 2–5; currently \d+\./),
      ).not.toHaveLength(0);
    });
    expect(
      workspaceProjection(view.application).interactions.encounterPhases.has(
        semanticAddressKey(phaseAddress),
      ),
    ).toBe(true);
  });

  it('keeps I Combat selected without exposing its topology-derived Goal variant', async () => {
    const occurrenceId = createOccurrenceId('golden-i-combat01');
    const initial = createGoldenFGHIProject();
    const view = renderOccurrenceWorkbench(
      initial,
      'Underworld',
      'I',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Timeline');
    expect(
      within(screen.getByRole('region', { name: 'Room Timeline' })).queryByText(
        'Outgoing generation',
      ),
    ).toBeNull();
    openRoomTab('Room Overview');
    const encounter = screen.getByLabelText('Encounter phase');
    const picker = within(encounter).getByRole('button', { name: 'Encounter' });

    await view.user.click(picker);
    expect(screen.getAllByText('Combat')).not.toHaveLength(0);
    expect(screen.queryByText('Goal combat')).toBeNull();
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'I')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId)
        ?.encounters.encounterKeyByPhase,
    ).toEqual({ Encounter: 'GeneratedI' });
  });

  it('keeps an unavailable opening Ship Combat2 count visible and disabled', async () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'O',
      occurrenceById(oOccurrenceIds.combat04),
    );
    openRoomTab('Room Overview');
    const count = screen.getByRole('button', { name: 'Phases' });
    await view.user.click(count);
    await waitFor(() => {
      expect(count.dataset.candidateState).toBe('forced');
      expect(screen.getByRole('option', { name: /^Intro \+ 1 phase/ })).toBeTruthy();
    });
    await view.user.click(screen.getByRole('button', { name: /^Unavailable/ }));
    expect(
      screen.getByRole('option', { name: /^Intro \+ 2 phases/ }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(
      screen.getByText('Intro + 2 phases is unavailable at this point in the route.'),
    ).toBeTruthy();
    await view.user.keyboard('{Escape}');
    expect(screen.getByRole('tab', { name: 'Room Overview' })).toBeTruthy();
    openRoomTab('Intro Timeline');
    expect(screen.getByLabelText('Intro ship phase')).toBeTruthy();
    expect(
      within(screen.getByLabelText('Intro ship phase')).queryByRole('heading', { name: 'Intro' }),
    ).toBeNull();
    expect(
      within(screen.getByLabelText('Intro ship phase')).queryByRole('heading', {
        name: 'Timeline',
      }),
    ).toBeNull();
    expect(
      within(screen.getByLabelText('Intro ship phase')).getByText('Room entered'),
    ).toBeTruthy();
    // The wheel Phase 1 is chosen at opens on the Intro Timeline, named for it, then is taken.
    const intro = screen.getByLabelText('Intro ship phase');
    const wheelOpen = within(intro).getByLabelText('Wheels opened · Phase 1');
    // Its encounter begins as its wheels open, so no Encounter marker ends the Intro.
    expect(within(intro).getAllByLabelText('Encounter started · Intro')).toHaveLength(1);
    const selectWheel = within(intro).getByRole('listitem', { name: 'Select wheel' });
    openWheelOffers();
    expect(screen.getByLabelText('Phase 1 reward')).toBeTruthy();
    expect(within(intro).queryByLabelText('Next phase ready')).toBeNull();
    expect(
      wheelOpen.compareDocumentPosition(selectWheel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(within(intro).queryByText('Doors opened')).toBeNull();
    // Each phase is one Timeline tab, shown by its phase name.
    expect(
      screen.getAllByRole('tab').map((tab) => tab.getAttribute('aria-label') ?? tab.textContent),
    ).toEqual(['Room Overview', 'Intro Timeline', 'Phase 1 Timeline']);
    expect(screen.getByRole('tab', { name: 'Intro Timeline' }).textContent).toBe('Intro');
    openRoomTab('Phase 1 Timeline');
    const combatOne = screen.getByLabelText('Phase 1 ship phase');
    expect(combatOne).toBeTruthy();
    expect(within(combatOne).queryByRole('heading', { name: 'Phase 1' })).toBeNull();
    expect(within(combatOne).queryByRole('heading', { name: 'Timeline' })).toBeNull();
    expect(within(combatOne).getByLabelText('Encounter started · Phase 1')).toBeTruthy();
    expect(within(combatOne).queryByLabelText('Encounter started')).toBeNull();
    expect(within(combatOne).queryByLabelText('Phase 1 reward')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Phase 2 Timeline' })).toBeNull();
    expect(within(combatOne).getByText('Doors opened')).toBeTruthy();
    expect(within(combatOne).queryByText('Outgoing generation')).toBeNull();
    act(() =>
      view.application.store.dispatch(
        semanticOwnerNavigated(createRewardWheelAddress(oBiome, oOccurrenceIds.combat04, 'wheel1')),
      ),
    );
    openRoomTab('Intro Timeline');
    expect(screen.getByLabelText('Phase 1 reward')).toBeTruthy();
  });

  it('keeps one Select wheel beside the opened wheel while its choice has no place', () => {
    const choose = { kind: 'chooseRewardWheel' as const, wheelKey: 'wheel1' };
    // The choice ordered after its own reward is invalid, so it is no Timeline anchor.
    const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'MoveRoomAction',
      action: createRoomActionAddress(oBiome, oOccurrenceIds.combat04, roomActionKey(choose)),
      toIndex: 1,
    });
    renderOccurrenceWorkbench(project, 'Surface', 'O', occurrenceById(oOccurrenceIds.combat04));
    openRoomTab('Intro Timeline');
    const intro = screen.getByLabelText('Intro ship phase');
    const selectWheel = within(intro).getAllByRole('listitem', { name: 'Select wheel' });
    expect(selectWheel).toHaveLength(1);
    expect(
      within(intro)
        .getByLabelText('Wheels opened · Phase 1')
        .compareDocumentPosition(selectWheel[0]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it('marks a forfeited Ship wheel pick on its wheel offer and collects the onion on its row', () => {
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: { kind: 'route', routeKey: 'Surface' },
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat04, 'wheel1', 'offer1'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = authorLegalTraitOffers(project);
    renderOccurrenceWorkbench(project, 'Surface', 'O', occurrenceById(oOccurrenceIds.combat04));

    openRoomTab('Intro Timeline');
    openWheelOffers();
    const ship = screen.getByLabelText('Phase 1 reward');
    // The offer's chip wears the Onion on its corner, and speaks it after its reward.
    const trigger = within(ship).getByRole('button', { name: 'Reward' });
    expect(trigger.querySelectorAll('.onion-mark')).toHaveLength(1);
    expect(trigger.getAttribute('aria-description')).toMatch(
      /Apollo.* · Taken by the Vow of Forfeit/,
    );
    expect(within(ship).queryAllByRole('img', { name: 'Red Onion' })).toHaveLength(0);

    openRoomTab('Phase 1 Timeline');
    const actions = screen.getByRole('region', { name: 'Room Timeline' });
    expect(within(actions).queryByRole('button', { name: /Edit Trait/ })).toBeNull();
    // The row names its converted reward by icon, with the reward as its accessible name.
    expect(within(actions).getAllByRole('img', { name: 'Red Onion' }).length).toBeGreaterThan(0);
    expect(actions.textContent).not.toContain('(Red Onion)');
    expect(actions.textContent).not.toContain('Forfeit');
  });

  it('keeps Ship offer identity on the wheel and acquisition children on its Room Action row', () => {
    const wheel = createRewardWheelAddress(oBiome, oOccurrenceIds.combat07, 'wheel1');
    let project = settleTestEdit(loadSurfaceNOPQProject(), {
      kind: 'ReplaceRewardWheelStore',
      wheel: createRewardWheelAddress(oBiome, oOccurrenceIds.combat04, 'wheel1'),
      storeKey: 'MetaProgress',
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat04, 'wheel1', 'offer1'),
      value: { rewardType: 'GiftDrop' },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceShipEncounterCount',
      occurrence: createOccurrenceAddress(oBiome, oOccurrenceIds.combat07),
      encounterCount: 3,
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceRewardWheelStore',
      wheel,
      storeKey: 'RunProgress',
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel1', 'offer1'),
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceRewardWheelPicked',
      wheel,
      pickedOfferIndex: 1,
    });
    // Each swap takes its placed pickup with it; the new rewards are picked up again.
    project = authorTestTraitsAndRequiredItems(project);

    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrenceById(oOccurrenceIds.combat07),
    );
    const focusByOwner = workspaceProjection(view.application).focusByOwner;
    const wheel2 = createRewardWheelAddress(oBiome, oOccurrenceIds.combat07, 'wheel2');
    expect(focusByOwner.get(semanticAddressKey(wheel))?.roomTab).toBe('shipIntroActions');
    expect(focusByOwner.get(semanticAddressKey(wheel2))?.roomTab).toBe('shipCombat1Actions');
    const choiceAddress = createRoomActionAddress(
      oBiome,
      oOccurrenceIds.combat07,
      roomActionKey({ kind: 'chooseRewardWheel', wheelKey: 'wheel1' }),
    );
    expect(focusByOwner.get(semanticAddressKey(choiceAddress))?.roomTab).toBe('shipIntroActions');
    expect(focusByOwner.get(semanticAddressKey(choiceAddress))?.focusAddress).toEqual(wheel);
    expect(
      focusByOwner.get(
        semanticAddressKey(
          createRoomActionAddress(
            oBiome,
            oOccurrenceIds.combat07,
            roomActionKey({ kind: 'interactWheelReward', wheelKey: 'wheel1' }),
          ),
        ),
      )?.roomTab,
    ).toBe('shipCombat1Actions');
    openRoomTab('Intro Timeline');
    const ship = screen.getByLabelText('Ship phase structure');
    expect(within(ship).queryByText('Choose Phase 1 wheel')).toBeNull();
    expect(
      occurrenceRoomActionOrder(
        view.application.store.getState().projectWorkspace.history!.present,
        'Surface',
        'O',
        oOccurrenceIds.combat07,
      )?.some((action) => action.kind === 'chooseRewardWheel' && action.wheelKey === 'wheel1'),
    ).toBe(true);

    openRoomTab('Intro Timeline');
    openWheelOffers();
    expect(
      within(screen.getByLabelText('Phase 1 reward')).getAllByRole('button', { name: 'Reward' })
        .length,
    ).toBeGreaterThan(0);
    expect(
      within(screen.getByLabelText('Phase 1 reward')).queryByRole('button', {
        name: /Edit Trait/,
      }),
    ).toBeNull();
    openRoomTab('Phase 1 Timeline');
    const actions = screen.getByRole('region', { name: 'Room Timeline' });
    const traitLauncher = within(actions).getByRole('button', { name: /Edit Trait/ });
    const actionRow = traitLauncher.closest<HTMLElement>('[data-room-action-key]');
    if (actionRow === null) throw new Error('Wheel reward action row is missing');
    expect(
      actionRow
        .querySelector(':scope > [data-timeline-cell="sentence"] > [data-timeline-cell="editors"]')
        ?.contains(traitLauncher),
    ).toBe(true);
    expect(within(actionRow).queryByRole('button', { name: 'Reward' })).toBeNull();
  });

  it('hides dormant Ship wheels and restores their authored configuration', async () => {
    const occurrence = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    const wheel = createRewardWheelAddress(oBiome, oOccurrenceIds.combat07, 'wheel2');
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence,
      encounterCount: 3,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelStore',
      wheel,
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOfferCount',
      wheel,
      offerCount: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelPicked',
      wheel,
      pickedOfferIndex: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel2', 'offer1'),
      value: { rewardType: 'MaxHealthDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel2', 'offer2'),
      value: { rewardType: 'MaxManaDrop' },
    });
    project = collectTestRequiredItems(project);

    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrenceById(oOccurrenceIds.combat07),
    );
    openRoomTab('Phase 1 Timeline');
    const combatOne = screen.getByLabelText('Phase 1 ship phase');
    // The Phase 2 wheel opens on the Phase 1 Timeline it follows.
    expect(within(combatOne).queryByText('Choose Phase 2 wheel')).toBeNull();
    openWheelOffers();
    const restoredWheel = screen.getByLabelText('Phase 2 reward');
    expect(
      within(restoredWheel).getByRole('button', { name: /^Reward pool$/i }).textContent,
    ).toContain('Major Reward');
    expect(within(restoredWheel).getByRole('button', { name: 'Offers' }).textContent).toContain(
      '2',
    );
    openRoomTab('Phase 2 Timeline');
    const combatTwo = screen.getByLabelText('Phase 2 ship phase');
    expect(within(combatTwo).queryByRole('heading', { name: 'Phase 2' })).toBeNull();
    expect(within(combatTwo).queryByRole('heading', { name: 'Timeline' })).toBeNull();
    expect(within(combatTwo).getByLabelText('Encounter started · Phase 2')).toBeTruthy();
    // The wheel reward row keeps its full name; its phase tab already names the phase.
    expect(
      within(combatTwo).getByRole('button', { name: /^Reorder Collect .+ · Phase 2 reward/ }),
    ).toBeTruthy();
    expect(within(combatTwo).getByText('Doors opened')).toBeTruthy();
    expect(within(combatTwo).queryByText('Outgoing generation')).toBeNull();

    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceShipEncounterCount',
          occurrence,
          encounterCount: 2,
        }),
      ),
    );
    // The edit that orphans the Phase 2 wheel rows removes them; the wheel's configuration stays.
    await waitFor(() => expect(screen.queryByRole('tab', { name: 'Phase 2 Timeline' })).toBeNull());
    expect(screen.queryByRole('tab', { name: 'Inactive Actions' })).toBeNull();
    expect(screen.queryByText('Choose Phase 2 wheel')).toBeNull();
    expect(shipWheel2(view.application.store.getState().projectWorkspace.history!.present)).toEqual(
      shipWheel2(project),
    );

    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceShipEncounterCount',
          occurrence,
          encounterCount: 3,
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('tab', { name: 'Inactive Actions' })).toBeNull());
    openRoomTab('Phase 2 Timeline');
    expect(screen.getByLabelText('Phase 2 ship phase')).toBeTruthy();
    expect(screen.queryByLabelText('Ship action repairs')).toBeNull();
    expect(shipWheel2(view.application.store.getState().projectWorkspace.history!.present)).toEqual(
      shipWheel2(project),
    );
  });

  it('focuses and removes a retained Combat2 NPC row outside the active two-phase groups', async () => {
    const occurrenceId = oOccurrenceIds.combat07;
    const occurrence = createOccurrenceAddress(oBiome, occurrenceId);
    const phase = createEncounterPhaseAddress(oBiome, occurrence, 'Combat2');
    const reference = { kind: 'interactEncounter' as const, phaseKey: 'Combat2' };
    const action = createRoomActionAddress(oBiome, occurrenceId, roomActionKey(reference));
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence,
      encounterCount: 3,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'IcarusCombatO',
    });
    project = authorLegalTraitOffers(project);
    // The owner meets Icarus in Phase 2 before dropping the phase.
    project = insertRoomAction(
      project,
      oBiome,
      occurrenceId,
      reference,
      occurrenceRoomActionOrder(project, 'Surface', 'O', occurrenceId)?.length ?? 0,
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence,
      encounterCount: 2,
    });

    const view = renderWorkspace(project, 'Surface', 'O');
    act(() => view.application.store.dispatch(semanticOwnerNavigated(action)));
    const repairs = await screen.findByLabelText('Ship action repairs');
    expect(screen.queryByLabelText('Phase 2 ship phase')).toBeNull();
    // Its phase is gone, so the row names no one.
    const staleNpc = within(repairs)
      .getByRole('button', { name: 'Remove Talk to ? from timeline' })
      .closest('li');
    if (staleNpc === null) throw new Error('Dormant Combat2 NPC action is missing');
    expect(within(staleNpc).getByRole('img', { name: '?' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Remove Talk to ? from timeline' })).toHaveLength(
      1,
    );
    expect(within(staleNpc).getByText('stale')).toBeTruthy();
    expect(staleNpc.querySelector('.room-action-issues')).toBeNull();
    expect(document.getElementById(semanticOwnerControlElementId(action))).toBe(staleNpc);
    expect(view.application.store.getState().editorSession.focusedSemanticOwner).toEqual(action);

    await view.user.click(
      within(staleNpc).getByRole('button', { name: 'Remove Talk to ? from timeline' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Remove Talk to ? from timeline' })).toBeNull(),
    );
    expect(
      occurrenceRoomActionOrder(
        view.application.store.getState().projectWorkspace.history!.present,
        'Surface',
        'O',
        occurrenceId,
      )?.some((candidate) => roomActionKey(candidate) === roomActionKey(reference)),
    ).toBe(false);
  });

  it('shows a stale NPC row from an active Ship phase only in the repair surface', () => {
    const occurrenceId = oOccurrenceIds.combat01;
    const occurrence = createOccurrenceAddress(oBiome, occurrenceId);
    const phase = createEncounterPhaseAddress(oBiome, occurrence, 'Combat1');
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence,
      encounterCount: 3,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'IcarusCombatO',
    });
    project = authorTestTraitsAndRequiredItems(project);
    project = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'GeneratedO',
    });

    renderStaticOccurrenceWorkbench(project, 'Surface', 'O', occurrenceById(occurrenceId));
    openRoomTab('Inactive Actions');
    const repairs = screen.getByLabelText('Ship action repairs');
    // Its phase now holds no NPC, so the row names no one.
    const stale = within(repairs)
      .getByRole('button', { name: 'Remove Talk to ? from timeline' })
      .closest('li');
    if (stale === null) throw new Error('Stale NPC action is missing');
    expect(within(stale).getByRole('img', { name: '?' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Remove Talk to ? from timeline' })).toHaveLength(
      1,
    );
    openRoomTab('Phase 1 Timeline');
    const combatOne = screen.getByLabelText('Phase 1 ship phase');
    expect(
      within(combatOne).queryByRole('button', { name: 'Remove Talk to ? from timeline' }),
    ).toBeNull();
  });

  it('keeps a supported Ship phase count authorable when its dormant rewards need repair', async () => {
    const occurrence = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    const wheel = createRewardWheelAddress(oBiome, oOccurrenceIds.combat07, 'wheel2');
    let project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
      kind: 'ReplaceRewardWheelOfferCount',
      wheel,
      offerCount: 2,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel2', 'offer1'),
      value: { rewardType: 'RoomMoneyDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel2', 'offer2'),
      value: { rewardType: 'SpellDrop' },
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrenceById(oOccurrenceIds.combat07),
    );
    openRoomTab('Room Overview');
    const count = screen.getByRole('button', { name: 'Phases' });

    await view.user.click(count);
    await waitFor(() => {
      expect(
        screen.getByRole('option', { name: 'Intro + 2 phases' }).getAttribute('aria-disabled'),
      ).not.toBe('true');
      expect(
        screen
          .getByRole('option', { name: 'Intro + 2 phases' })
          .getAttribute('data-candidate-state'),
      ).toBe('possible');
    });

    await view.user.click(screen.getByRole('option', { name: 'Intro + 2 phases' }));
    openRoomTab('Phase 2 Timeline');
    await waitFor(() => expect(screen.getByLabelText('Phase 2 ship phase')).toBeTruthy());
    expect(
      occurrenceState(
        view.application.store.getState().projectWorkspace.history!.present,
        'Surface',
        'O',
        occurrence.occurrenceId,
      ),
    ).toMatchObject({ kind: 'shipCombat', encounterCount: 3 });
  });

  it('hides dormant Ship wheel offers while retaining their authored reward', async () => {
    const wheel = createRewardWheelAddress(oBiome, oOccurrenceIds.combat07, 'wheel1');
    const offer = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat07,
      'wheel1',
      'offer2',
    );
    let project = settleTestEdit(loadSurfaceNOPQProject(), {
      kind: 'ReplaceRewardWheelStore',
      wheel: createRewardWheelAddress(oBiome, oOccurrenceIds.combat04, 'wheel1'),
      storeKey: 'MetaProgress',
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat04, 'wheel1', 'offer1'),
      value: { rewardType: 'GiftDrop' },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceRewardWheelStore',
      wheel,
      storeKey: 'RunProgress',
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel1', 'offer1'),
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    });
    // Each swap takes its placed pickup with it; the new rewards are picked up again.
    project = authorTestTraitsAndRequiredItems(project);
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrenceById(oOccurrenceIds.combat07),
    );

    openRoomTab('Intro Timeline');
    openWheelOffers();
    let rewardWheel = screen.getByLabelText('Phase 1 reward');
    const offerGrid = within(rewardWheel).getByRole('group', { name: 'Wheel offers' });
    const offerRows = () => within(offerGrid).getAllByRole('article');
    expect(offerRows()).toHaveLength(1);
    expect(offerRows()[0]?.getAttribute('data-picked')).toBe('true');
    // A one-offer wheel has nothing to pick.
    expect(screen.queryByRole('button', { name: 'Phase 1 reward offer' })).toBeNull();
    expect(within(rewardWheel).queryByRole('article', { name: 'R Offer' })).toBeNull();

    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceRewardWheelOfferCount',
          wheel,
          offerCount: 2,
        }),
      ),
    );
    await waitFor(() =>
      expect(within(rewardWheel).getByRole('article', { name: 'R Offer' })).toBeTruthy(),
    );
    expect(offerRows()).toHaveLength(2);
    expect(offerRows()[1]?.getAttribute('data-picked')).not.toBe('true');
    expect(
      within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
        name: 'Phase 1 reward offer',
      }),
    ).toBeTruthy();

    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceRewardWheelOffer',
          offer,
          value: { rewardType: 'HermesUpgrade' },
        }),
      ),
    );
    await pickWheelOffer(view.user, 'R Offer');
    expect(
      shipWheel(view.application.store.getState().projectWorkspace.history!.present, 'wheel1')
        .pickedOfferIndex,
    ).toBe(2);

    openRoomTab('Phase 1 Timeline');
    // The picked offer lies on the ground until it is picked up from the live row.
    expect(liveChip('Hermes')).toBeTruthy();
    openRoomTab('Intro Timeline');
    openWheelOffers();
    rewardWheel = screen.getByLabelText('Phase 1 reward');

    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceRewardWheelOfferCount',
          wheel,
          offerCount: 1,
        }),
      ),
    );
    await waitFor(() =>
      expect(within(rewardWheel).queryByRole('article', { name: 'R Offer' })).toBeNull(),
    );
    expect(
      shipWheel(view.application.store.getState().projectWorkspace.history!.present, 'wheel1')
        .offers.offer2,
    ).toEqual({
      offer: { rewardType: 'HermesUpgrade' },
      dispositionByAcquisitionRole: { self: { kind: 'normal' } },
      traitOffersByAcquisitionRole: { self: null },
    });

    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceRewardWheelOfferCount',
          wheel,
          offerCount: 2,
        }),
      ),
    );
    const restoredOffer = await within(rewardWheel).findByRole('article', { name: 'R Offer' });
    // The offer's icon chip speaks its reward after its name.
    expect(
      within(restoredOffer)
        .getByRole('button', { name: 'Reward' })
        .getAttribute('aria-description'),
    ).toContain('Hermes');
    expect(screen.queryByRole('combobox', { name: 'Picked offer' })).toBeNull();
    expect(
      within(await openWheelPicks(view.user))
        .getAllByRole('option')
        .map((option) => option.getAttribute('aria-label')),
    ).toEqual(['L Offer', 'R Offer']);
  });

  it('authors an active O wheel through pool, count, offers, and picked offer controls', async () => {
    const project = loadSurfaceNOPQProject();
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrenceById(oOccurrenceIds.combat07),
    );

    openRoomTab('Intro Timeline');
    openWheelOffers();
    const wheel = screen.getByLabelText('Phase 1 reward');
    const pool = within(wheel).getByRole('button', { name: /^Reward pool$/i });
    await view.user.click(pool);
    await view.user.click(await screen.findByRole('button', { name: 'Unavailable (1)' }));
    const excluded = within(screen.getByRole('listbox')).getByText('Major Reward');
    const excludedItem = excluded.closest('[cmdk-item]');
    expect(excludedItem?.getAttribute('data-candidate-state')).toBe('impossible');
    // The wheel reads the same run-wide controller ledger a batch store does,
    // at its own spawn boundary.
    expect(
      within(excludedItem as HTMLElement).getByText(
        '0 of 1 entered rooms counted Minor Reward; the controller forces Minor Reward here.',
      ),
    ).toBeTruthy();
    await view.user.click(within(screen.getByRole('listbox')).getByText('Minor Reward'));
    await waitFor(() => expect(pool.textContent).toContain('Minor Reward'));
    expect(
      shipWheel(view.application.store.getState().projectWorkspace.history!.present, 'wheel1')
        .storeKey,
    ).toBe('MetaProgress');

    const count = within(wheel).getByRole('button', { name: 'Offers' });
    await view.user.click(count);
    await view.user.click(within(await screen.findByRole('listbox')).getByText('2'));
    await waitFor(() => expect(count.textContent).toContain('2'));
    expect(
      shipWheel(view.application.store.getState().projectWorkspace.history!.present, 'wheel1')
        .offerCount,
    ).toBe(2);

    const authorOffer = async (offerLabel: string, rewardLabel: string): Promise<void> => {
      const offer = screen.getByRole('article', { name: offerLabel });
      await view.user.click(within(offer).getByRole('button', { name: 'Reward' }));
      const listbox = await screen.findByRole('listbox');
      await view.user.click(within(listbox).getByText(rewardLabel));
      await waitFor(() =>
        expect(
          within(screen.getByRole('article', { name: offerLabel }))
            .getByRole('button', { name: 'Reward' })
            .getAttribute('aria-description'),
        ).toContain(rewardLabel),
      );
    };

    await authorOffer('L Offer', 'Big Bones');
    await authorOffer('R Offer', 'Big Ashes');
    await pickWheelOffer(view.user, 'R Offer');
    await waitFor(() =>
      expect(
        shipWheel(view.application.store.getState().projectWorkspace.history!.present, 'wheel1')
          .pickedOfferIndex,
      ).toBe(2),
    );

    expect(
      shipWheel(view.application.store.getState().projectWorkspace.history!.present, 'wheel1'),
    ).toMatchObject({
      storeKey: 'MetaProgress',
      offerCount: 2,
      pickedOfferIndex: 2,
      offers: {
        offer1: { offer: { rewardType: 'MetaCurrencyBigDrop' } },
        offer2: { offer: { rewardType: 'MetaCardPointsCommonBigDrop' } },
      },
    });
  });

  it('renders materialized Shop descriptors directly', () => {
    const surface = loadSurfaceNOPQProject();
    renderStaticOccurrenceWorkbench(
      surface,
      'Surface',
      'P',
      occurrenceById(pOccurrenceIds.prebossShop),
    );
    expect(screen.queryByRole('columnheader')).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Offer [123] Item$/ })).toHaveLength(3);
    expect(screen.queryByRole('checkbox', { name: /Interact.*Shop/i })).toBeNull();
    expect(screen.queryByText('Participation')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Preboss' })).toBeTruthy();
    cleanup();

    const goldenView = renderOccurrenceWorkbench(
      createCompleteFGProject(),
      'Underworld',
      'F',
      occurrenceById(createOccurrenceId('golden-f-preboss-shop')),
    );
    const goldenNode = workspaceBiome(goldenView.application, 'Underworld', 'F').nodes.find(
      (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
        candidate.kind === 'occurrenceWorkbench' &&
        candidate.room.occurrenceId === createOccurrenceId('golden-f-preboss-shop'),
    );
    if (goldenNode === undefined) throw new Error('golden preboss workbench is missing');
    expect(goldenNode.room.roomLocal).toMatchObject({ kind: 'shop', supplementalOffers: [] });
    openRoomTab('Room Timeline');
    const timeline = screen.getByRole('region', { name: 'Room Timeline' });
    expect(within(timeline).queryByText('Collect infernalContractReward')).toBeNull();
    expect(within(timeline).queryByRole('region', { name: 'Timeline repairs' })).toBeNull();
  });

  it('exposes Boosted Boons as exact I and Q World Shop items', async () => {
    const underworld = renderOccurrenceWorkbench(
      createGoldenFGHIProject(),
      'Underworld',
      'I',
      occurrenceById(createOccurrenceId('golden-i-preboss')),
    );
    await underworld.user.click(screen.getByRole('button', { name: 'Offer 1 Item' }));
    expect(
      within(await screen.findByRole('listbox')).getByRole('group', { name: 'Boosted Boon' }),
    ).toBeTruthy();
    cleanup();

    const surface = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'Q',
      occurrenceById(qOccurrenceIds.preboss),
    );
    await surface.user.click(screen.getByRole('button', { name: 'Offer 1 Item' }));
    const inventory = await screen.findByRole('listbox');
    expect(within(inventory).getByRole('group', { name: 'Boon' })).toBeTruthy();
    expect(within(inventory).getByRole('group', { name: 'Boosted Boon' })).toBeTruthy();
  });

  it('authors a World Shop Mystery Boon source with its purchase', async () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'P',
      occurrenceById(pOccurrenceIds.prebossShop),
    );

    await view.user.click(screen.getByRole('button', { name: 'Offer 1 Item' }));
    await view.user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: 'Mystery Boon' }),
    );
    expect(screen.queryByText('Eventual God')).toBeNull();

    const reopenedShopOffer = screen.getByRole('button', { name: 'Offer 1 Item' });
    expect(reopenedShopOffer.getAttribute('aria-disabled')).toBeNull();
    await view.user.click(reopenedShopOffer);
    expect(await screen.findByRole('listbox')).toBeTruthy();
    expect(screen.queryByText('Eventual God')).toBeNull();
    await view.user.keyboard('{Escape}');

    openRoomTab('Room Timeline');
    await takeMysteryBox(view.user, 'World Shop', 'Buy Mystery Boon', 'Apollo');
    expect(queryTimelineRow(/^Collect Mystery Boon/)).toBeNull();
    const purchase = timelineRow('Buy Mystery Boon');
    expect(purchase.textContent).toContain('slot 1');
    // The bought box changes its god in place, through its row's verb menu.
    expect(within(purchase).queryByRole('button', { name: 'Reward' })).toBeNull();
    await changeMysteryGod(view.user, purchase, 'Zeus');
    const bought = timelineRow('Buy Mystery Boon');
    expect(within(bought).getByRole('button', { name: 'Mystery Boon god: Zeus' })).toBeTruthy();
    expect(within(bought).getByRole('button', { name: /Trait/ })).toBeTruthy();
  });

  it('authors Travel inventory on its source purchase line and preserves repair through Undo and reload', async () => {
    const shopId = createOccurrenceId('golden-f-preboss-shop');
    const shop = createOccurrenceAddress(goldenFBiome, shopId);
    const project = authorLegalTraitOffers(
      replaceTestShopOfferActions(loadUnderworldFStygianWellCheckpoint(), catalog, shop, ['Boon']),
    );
    const view = renderOccurrenceWorkbench(project, 'Underworld', 'F', occurrenceById(shopId));
    const current = () => view.application.store.getState().projectWorkspace.history!.present;
    const room = () =>
      current().route.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === shopId,
      )!;
    openRoomTab('Room Overview');
    expect(screen.queryByRole('button', { name: 'Travel Deal Item' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /^Purchased/ })).toBeNull();
    openRoomTab('Room Timeline');
    const line = () => screen.getByRole('listitem', { name: 'Restock' });
    expect(within(line()).queryByRole('checkbox')).toBeNull();
    expect(line().previousElementSibling?.textContent).toContain('slot 1');
    // The Restock line is a notice under the purchase, which stays an action.
    expect(line().classList).toContain('timeline-row-notice');
    expect(line().hasAttribute('data-timeline-hook')).toBe(true);
    expect(line().previousElementSibling?.classList).not.toContain('timeline-row-notice');
    // The line names Travel Deal on its icon; its picker shows no label of its own.
    expect(within(line()).getByRole('img', { name: 'Travel Deal' })).toBeTruthy();
    expect(within(line()).queryByText('Item', { selector: 'label' })).toBeNull();
    await view.user.click(within(line()).getByRole('button', { name: 'Travel Deal Item' }));
    await view.user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: 'Mystery Boon' }),
    );
    expect(room().state.kind === 'shop' ? room().state : undefined).toMatchObject({
      shop: {
        travelDealRefill: {
          optionKey: 'BlindBoxLoot',
          reward: { offer: { rewardType: 'BlindBoxLoot' } },
        },
      },
    });
    expect(room().acquisitionSites?.roomExit?.pickupEntries?.travelDealRefill).toBeUndefined();
    expect(screen.queryByText('Eventual God')).toBeNull();
    // Buying it takes its god and that god's offer with it.
    await takeMysteryBox(view.user, 'World Shop', /Travel Deal$/);
    const purchase = () => timelineRow('Buy Mystery Boon · Travel Deal Offer');
    expect(
      room().acquisitionSites?.roomExit?.pickupEntries?.travelDealRefill
        ?.traitOffersByAcquisitionRole.hiddenSource,
    ).toBeTruthy();
    await view.user.click(
      within(purchase()).getByRole('button', { name: /^Remove .* from timeline$/ }),
    );
    expect(room().acquisitionSites?.roomExit?.pickupEntries?.travelDealRefill).toBeUndefined();
    act(() => {
      view.application.store.dispatch(authoredProjectUndoRequested());
    });
    expect(room().acquisitionSites?.roomExit?.pickupEntries?.travelDealRefill).toBeTruthy();
    const restoredChild = room().acquisitionSites?.roomExit?.pickupEntries?.travelDealRefill;
    await view.user.click(
      within(timelineRow('Buy Apollo')).getByRole('button', {
        name: /^Remove Buy .* from timeline$/,
      }),
    );
    // Without its source purchase the refill purchase goes with it; its item and choices stay.
    expect(screen.queryByRole('listitem', { name: 'Restock' })).toBeNull();
    expect(() => purchase()).toThrow();
    expect(room().acquisitionSites?.roomExit?.pickupEntries?.travelDealRefill).toEqual(
      restoredChild,
    );
    expect(room().state.kind === 'shop' ? room().state : undefined).toMatchObject({
      shop: { travelDealRefill: { optionKey: 'BlindBoxLoot' } },
    });
    act(() => {
      view.application.store.dispatch(authoredProjectUndoRequested());
    });
    // Undo brings both purchases back as one edit.
    expect(timelineRow('Buy Mystery Boon · Travel Deal Offer')).toBeTruthy();
    expect(timelineRow('Buy Apollo')).toBeTruthy();
    expect(hintOf(within(line()).getByRole('button', { name: 'Travel Deal Item' }))).toContain(
      'Mystery Boon',
    );
    expect(room().acquisitionSites?.roomExit?.pickupEntries?.travelDealRefill).toEqual(
      restoredChild,
    );
    const saved = parseProjectDocument(encodeProjectDocument(current()), catalog);
    cleanup();
    renderOccurrenceWorkbench(saved, 'Underworld', 'F', occurrenceById(shopId));
    openRoomTab('Room Timeline');
    expect(within(purchase()).getByRole('button', { name: /Trait/ })).toBeTruthy();
  });

  it('authors a Travel Deal refill Anvil at its own purchase row, not on the Travel Deal line', () => {
    renderOccurrenceWorkbench(
      surfaceTravelDealRefillAnvilProject(),
      'Surface',
      'Q',
      occurrenceById(qOccurrenceIds.preboss),
    );
    openRoomTab('Room Timeline');
    const line = screen.getByRole('listitem', { name: 'Restock' });
    expect(within(line).queryByRole('button', { name: /^Edit Anvil/ })).toBeNull();
    const refill = timelineRow('Buy Anvil of Fates · Travel Deal Offer');
    expect(within(refill).getByRole('button', { name: /^Edit Anvil/ })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('removes the Shop Death Defiance repair control while retaining purchase authoring', async () => {
    const project = createGoldenFGHIProject();
    const shop = project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((candidate) => candidate.gameName === 'I_PreBoss02');
    if (shop === undefined) throw new Error('missing I Shop fixture');
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'I',
      occurrenceById(shop.occurrenceId),
    );
    expect(screen.queryByLabelText('Death Defiance condition met')).toBeNull();
    openRoomTab('Room Timeline');
    const before = view.application.store.getState().projectWorkspace.history!.past.length;
    // The World Shop entry names each item; its slot shows on the bought row.
    await pickRoomObjectAction(view.user, 'World Shop', 'Buy Big Heal');
    expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
      before + 1,
    );
    expect(timelineRow('Buy Big Heal').textContent).toContain('slot 3');
  });

  it('renders an unpicked Shop as dormant without inventory controls', () => {
    const { project, shopId } = dormantShopProject();
    renderStaticOccurrenceWorkbench(project, 'Underworld', 'F', occurrenceById(shopId));

    expect(screen.getByText('Shop inventory appears when you select this room.')).toBeTruthy();
    expect(screen.queryByText('Purchased')).toBeNull();
  });
});
