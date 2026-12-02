// @vitest-environment jsdom

import {
  applyProjectCommand,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createGorgonPhaseAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteStartKeepsakeSelectionAddress,
  createTraitOfferAddress,
  decodeProjectDocument,
  roomActionKey,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { liveVerbsAtPositionForProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import { catalog } from '@run-planner/hades2-catalog';
import { loadDreamMixedHandoffCheckpoint } from '@run-planner/test-fixtures/checkpoints/dream';
import { loadSurfaceSeleneHexPathCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadNemesisTraitTradeCheckpoint,
  loadUnderworldFGCheckpoint,
  loadUnderworldFGHCheckpoint,
  underworldCheckpointArtifacts,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { stagedEditOpened } from '@planner/state/editorSessionSlice';
import { authoredProjectUndoRequested } from '@planner/state/projectWorkspaceSlice';
import { renderOccurrenceWorkbench } from '@planner-test/support/biome-workbench';
import { withoutRoomActionOrder } from '@planner-test/support/gallery/galleryCase';
import {
  liveChip,
  pickFirstOfferRow,
  stepSentence,
  takeLive,
} from '@planner-test/support/live-row';
import { occurrenceById, openRoomTab } from '@planner-test/support/occurrence-workbench';

afterEach(cleanup);

/** An Erebus combat room whose Artificer has transformed one pickup. */
const artificerRoom = createOccurrenceId('e9c1775e-a04b-4ed2-b749-7ef344614cbe');

function renderArtificerRoom() {
  const view = renderOccurrenceWorkbench(
    underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
    'Underworld',
    'F',
    occurrenceById(artificerRoom),
  );
  openRoomTab('Room Timeline');
  return view;
}

/** The opening room with its boon left on the ground, so the live row offers its Collect. */
function renderUncollectedBoon() {
  const view = renderOccurrenceWorkbench(
    withoutRoomActionOrder(loadUnderworldFGCheckpoint(), 'F', 'golden-f-start'),
    'Underworld',
    'F',
    occurrenceById(createOccurrenceId('golden-f-start')),
  );
  openRoomTab('Room Timeline');
  return view;
}

const mysteryRoom = createOccurrenceId('e157e3cb-37ae-40d9-92b0-f22621b672c3');

/** An Erebus Preboss whose Contract pedestal holds a Mystery Box, left uncollected. */
function renderUncollectedMysteryBox() {
  const room = mysteryRoom;
  const view = renderOccurrenceWorkbench(
    applyProjectCommand(
      underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
      catalog,
      {
        kind: 'ResetRoomActionsAfter',
        occurrence: createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), room),
        afterActionKey: null,
      },
    ),
    'Underworld',
    'F',
    occurrenceById(createOccurrenceId(room)),
  );
  openRoomTab('Room Timeline');
  return view;
}

const seleneRoom = createOccurrenceId('surface-n-combat09');

/** An Ephyra room with Selene's Gift left on the ground; the plan's aspect holds its Hex. */
function renderUncollectedGift() {
  const view = renderOccurrenceWorkbench(
    withoutRoomActionOrder(loadSurfaceSeleneHexPathCheckpoint(), 'N', seleneRoom),
    'Surface',
    'N',
    occurrenceById(seleneRoom),
  );
  openRoomTab('Room Timeline');
  return view;
}

function edits(view: ReturnType<typeof renderOccurrenceWorkbench>): number {
  return view.application.store.getState().projectWorkspace.history!.past.length;
}

function present(view: ReturnType<typeof renderOccurrenceWorkbench>) {
  return view.application.store.getState().projectWorkspace.history!.present;
}

const roomMap = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const caption = () => screen.getByRole('slider', { name: 'Moment' }).getAttribute('aria-valuetext');

/** The Erebus room the Artificer transforms in, its pickups not taken yet. */
function renderTransformRoom() {
  const view = renderOccurrenceWorkbench(
    applyProjectCommand(
      underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
      catalog,
      {
        kind: 'ResetRoomActionsAfter',
        occurrence: createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), artificerRoom),
        afterActionKey: null,
      },
    ),
    'Underworld',
    'F',
    occurrenceById(artificerRoom),
  );
  openRoomTab('Room Timeline');
  return view;
}

const transformVerb = () => screen.getByRole('button', { name: /^How to take .+: Transform$/ });

/** The open picker's options by name, the selected one marked. */
function options(): string[] {
  return screen.getAllByRole('option').map((option) => {
    const name = option.querySelector('.contextual-picker-item-label')?.textContent ?? '';
    return option.getAttribute('data-selected-value') === 'true' ? `✓${name}` : name;
  });
}

/** The row a decision being filled is drawn as, from its staged edit. */
const drawnRow = () => document.querySelector<HTMLElement>('.timeline-row-pending');

/** The drawn row's field for one stage of its decision. */
const drawnField = (field: string) =>
  drawnRow()?.querySelector<HTMLElement>(`[data-row-field="${field}"]`) ?? null;

/** Whether `first` comes before `second` in reading order. */
const readsBefore = (first: HTMLElement, second: HTMLElement) =>
  (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** The row field the open picker hangs under. */
const pickerField = () =>
  document.querySelector<HTMLElement>('.contextual-picker-popover')?.dataset.rowField;

/** The Erebus room where Nemesis waits to be talked to. */
const nemesisRoom = createOccurrenceId('golden-f-b5-e1');

function renderNemesisTalk() {
  const view = renderOccurrenceWorkbench(
    withoutRoomActionOrder(loadNemesisTraitTradeCheckpoint(), 'F', nemesisRoom),
    'Underworld',
    'F',
    occurrenceById(nemesisRoom),
  );
  openRoomTab('Room Timeline');
  return view;
}

function nemesisOccurrence(view: ReturnType<typeof renderOccurrenceWorkbench>) {
  return present(view)
    .route.biomes.find((biome) => biome.biomeKey === 'F')!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === nemesisRoom)!;
}

const nemesisOutcome = (view: ReturnType<typeof renderOccurrenceWorkbench>) =>
  nemesisOccurrence(view).encounters.nemesisRandomEventByPhase?.Encounter;

const nemesisReward = (view: ReturnType<typeof renderOccurrenceWorkbench>) =>
  nemesisOccurrence(view).acquisitionSites?.['nemesisGenerated:Encounter']?.pickupEntries?.result ??
  null;

/** Picks the open list's first available option. */
async function pickFirstOption(view: ReturnType<typeof renderOccurrenceWorkbench>) {
  const choices = await screen.findAllByRole('option');
  const available = choices.find((choice) => choice.getAttribute('aria-disabled') !== 'true');
  if (available === undefined) throw new Error('no available option');
  await view.user.click(available);
}

/** A placed row's field for one stage of its decision. */
const settledField = (field: string) =>
  document.querySelector<HTMLElement>(`[data-room-action-key] [data-row-field="${field}"]`);

/** The H Fields room whose Unlock C1 is placed after Athena's talk it must follow, a move. */
function renderBlockedUnlock() {
  const hBiome = createBiomeAddress('Underworld', 'H');
  const fieldsId = createOccurrenceId('golden-h-combat02');
  const cage2 = createEncounterPhaseAddress(
    hBiome,
    { kind: 'occurrence', occurrenceId: fieldsId },
    'Cage02',
  );
  const gorgon = { kind: 'interactGorgon' as const, phaseKey: 'Cage02' };
  const commands: readonly ProjectCommand[] = [
    {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    },
    { kind: 'ReplaceGorgonDeathDefianceCondition', phase: cage2, value: true },
    {
      kind: 'ReplaceGorgonAthenaOffer',
      trait: createTraitOfferAddress(createGorgonPhaseAddress(cage2), 'gorgonAthena'),
      value: {
        traitKeys: [
          'InvulnerabilityDashBoon',
          'RetaliateInvulnerabilityBoon',
          'FocusLastStandBoon',
        ],
        selectedOptionKey: 'option1',
      },
    },
  ];
  const athena = commands.reduce<ProjectDocument>(
    (current, command) => applyProjectCommand(current, catalog, command),
    loadUnderworldFGHCheckpoint(),
  );
  // Unlock C2, its reward, Unlock C1, then the talk Unlock C1 must follow: a saved order no
  // command would make.
  const project = decodeProjectDocument(
    {
      ...athena,
      route: {
        ...athena.route,
        biomes: athena.route.biomes.map((biome) =>
          biome.biomeKey !== 'H' || biome.topology === null
            ? biome
            : {
                ...biome,
                topology: {
                  ...biome.topology,
                  occurrences: biome.topology.occurrences.map((occurrence) =>
                    occurrence.occurrenceId !== fieldsId
                      ? occurrence
                      : {
                          ...occurrence,
                          roomActions: {
                            order: occurrence.roomActions.order.toSpliced(3, 0, gorgon),
                          },
                        },
                  ),
                },
              },
        ),
      },
    },
    catalog,
  );
  const view = renderOccurrenceWorkbench(project, 'Underworld', 'H', occurrenceById(fieldsId));
  openRoomTab('Room Timeline');
  return view;
}

describe('Timeline verb picker', () => {
  it('reads a placed row’s ways at its own position and replaces its verb as one edit', async () => {
    const view = renderArtificerRoom();
    await view.user.click(transformVerb());
    // Only the row's own item, its standing way selected.
    await waitFor(() => expect(options()).toEqual(['Collect', '✓Transform']));
    const before = edits(view);
    await view.user.click(screen.getByRole('option', { name: 'Collect' }));
    // The pickup is now taken plainly in its place; the Artificer's replacement goes with it.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^How to take .+: Transform$/ })).toBeNull(),
    );
    expect(edits(view)).toBe(before + 1);
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() => expect(transformVerb()).toBeTruthy());
  });

  it('lists a reward the engine refuses as unavailable, with its reason', async () => {
    const view = renderArtificerRoom();
    await view.user.click(transformVerb());
    await view.user.click(await screen.findByRole('option', { name: 'Transform' }));
    await view.user.click(await screen.findByRole('button', { name: /^Unavailable/ }));
    const refused = screen
      .getAllByRole('option')
      .filter((option) => option.getAttribute('aria-disabled') === 'true');
    expect(refused.length).toBeGreaterThan(0);
    expect(
      refused.some(
        (option) => option.querySelector('.contextual-picker-item-explanation') !== null,
      ),
    ).toBe(true);
  });

  it('shows a reached row the walk blocks on its own way refused, with its finding', async () => {
    const view = renderBlockedUnlock();
    const before = present(view);
    await view.user.click(screen.getByRole('button', { name: 'How to take Max Health: Unlock' }));
    // Its own way alone, current and refused with its finding: no pick that does nothing.
    const listed = await screen.findAllByRole('option');
    expect(listed).toHaveLength(1);
    expect(listed[0]!.getAttribute('aria-disabled')).toBe('true');
    expect(listed[0]!.querySelector('.contextual-picker-item-explanation')?.textContent).toMatch(
      /Athena/,
    );
    await view.user.click(listed[0]!);
    expect(present(view)).toBe(before);
  });

  it('escapes at any step without an edit', async () => {
    const view = renderArtificerRoom();
    const before = present(view);
    await view.user.click(transformVerb());
    await view.user.click(await screen.findByRole('option', { name: 'Transform' }));
    await screen.findByText('Reward');
    await view.user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
    expect(present(view)).toBe(before);
  });

  it('moves a Transform row’s picker from its verb to its result, then drops it all on Escape', async () => {
    const view = renderArtificerRoom();
    const before = present(view);
    const row = transformVerb().closest<HTMLElement>('[data-room-action-key]')!;
    await view.user.click(transformVerb());
    // The verb's list opens under the verb itself.
    const picker = () => document.querySelector<HTMLElement>('.contextual-picker-popover')!;
    await waitFor(() => expect(options()).toEqual(['Collect', '✓Transform']));
    expect(picker().dataset.rowField).toBeUndefined();
    await view.user.click(screen.getByRole('option', { name: 'Transform' }));
    await screen.findByText('Reward');
    // The reward is the result chip's field: the list moves under it on the same row.
    expect(picker().dataset.rowField).toBe('result');
    expect(row.querySelector('[data-row-field="result"]')).not.toBeNull();
    await view.user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
    expect(present(view)).toBe(before);
  });

  it('fills a reopened row on its own published row, with no hidden row or copy', async () => {
    const view = renderArtificerRoom();
    const list = () => transformVerb().closest<HTMLElement>('ol')!;
    const rows = () => list().querySelectorAll('.timeline-row').length;
    const row = transformVerb().closest<HTMLElement>('[data-room-action-key]')!;
    const before = { count: rows(), key: row.dataset.roomActionKey, id: row.id };
    await view.user.click(transformVerb());
    await view.user.click(await screen.findByRole('option', { name: 'Transform' }));
    await screen.findByText('Reward');
    // The row being filled is the published row itself, read pending, its own anchor kept.
    await waitFor(() => expect(drawnRow()).toBe(row));
    expect(document.querySelectorAll('.timeline-row-pending')).toHaveLength(1);
    expect(rows()).toBe(before.count);
    expect(list().querySelector('.timeline-row[hidden], .timeline-row[aria-hidden]')).toBeNull();
    expect(list().querySelector('.timeline-row[inert]')).toBeNull();
    expect(row.dataset.roomActionKey).toBe(before.key);
    expect(row.id).toBe(before.id);
    await view.user.keyboard('{Escape}');
    await waitFor(() => expect(drawnRow()).toBeNull());
    expect(row.isConnected).toBe(true);
    expect(rows()).toBe(before.count);
  });

  it('draws a reopened Transform’s spawn line from its staged edit, the next Collect published', async () => {
    const view = renderArtificerRoom();
    const row = transformVerb().closest<HTMLElement>('[data-room-action-key]')!;
    const spawnLine = row.nextElementSibling as HTMLElement;
    const chips = () =>
      [...spawnLine.querySelectorAll('.timeline-chip')].map((chip) =>
        chip.getAttribute('aria-label'),
      );
    const collect = () => screen.getByRole('button', { name: /^How to take Hermes: Collect$/ });
    expect(spawnLine.dataset.spawnedLoot).toBe('action');
    expect(chips()).toEqual([expect.stringMatching(/^Hermes/)]);
    const collectRow = collect().closest<HTMLElement>('.timeline-row')!;
    await view.user.click(transformVerb());
    await view.user.click(await screen.findByRole('option', { name: 'Transform' }));
    await screen.findByText('Reward');
    await waitFor(() => expect(drawnRow()).toBe(row));
    // The same line, read where the staged edit leaves it: its result not picked yet.
    expect(row.nextElementSibling).toBe(spawnLine);
    expect(chips()).toEqual(['Not chosen yet']);
    await view.user.click(screen.getByRole('option', { name: 'Boon' }));
    await screen.findByText('God');
    expect(chips()).toEqual(['Not chosen yet']);
    // The Collect that follows is its own decision, still read as published.
    expect(collect().closest('.timeline-row')).toBe(collectRow);
    expect(collectRow.classList.contains('timeline-row-pending')).toBe(false);
    await view.user.keyboard('{Escape}');
    await waitFor(() => expect(drawnRow()).toBeNull());
    expect(row.nextElementSibling).toBe(spawnLine);
    expect(chips()).toEqual([expect.stringMatching(/^Hermes/)]);
  });

  it('holds a pending row’s other controls while its picker stays at its step', async () => {
    const view = renderArtificerRoom();
    const before = present(view);
    const row = transformVerb().closest<HTMLElement>('[data-room-action-key]')!;
    await view.user.click(transformVerb());
    await view.user.click(await screen.findByRole('option', { name: 'Transform' }));
    await screen.findByText('Reward');
    await waitFor(() => expect(drawnRow()).toBe(row));
    const output = within(row).getByRole('button', { name: 'Artificer item' });
    // As on a pending door, another control of the row does nothing: the picker stays open at
    // its step, under its field, and no other flow opens.
    await view.user.click(output);
    expect(output.getAttribute('aria-expanded')).toBe('false');
    expect(pickerField()).toBe('result');
    expect(screen.getByText('Reward')).toBeTruthy();
    expect(drawnRow()).toBe(row);
    // The open picker still takes its picks; Escape still drops the flow.
    await view.user.click(screen.getByRole('option', { name: 'Boon' }));
    await screen.findByText('God');
    await view.user.keyboard('{Escape}');
    await waitFor(() => expect(drawnRow()).toBeNull());
    expect(present(view)).toBe(before);
  });

  it('moves a Mystery Box row’s picker from its verb to its god', async () => {
    const view = renderOccurrenceWorkbench(
      underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
      'Underworld',
      'F',
      occurrenceById(mysteryRoom),
    );
    openRoomTab('Room Timeline');
    const god = screen.getByRole('button', { name: /^Mystery Boon god/ });
    const row = god.closest<HTMLElement>('[data-room-action-key]')!;
    await view.user.click(within(row).getByRole('button', { name: /^How to take / }));
    const current = await waitFor(() => {
      const option = screen
        .getAllByRole('option')
        .find((candidate) => candidate.getAttribute('data-selected-value') === 'true');
      expect(option).toBeTruthy();
      return option!;
    });
    await view.user.click(current);
    await screen.findByText('God');
    expect(
      document.querySelector<HTMLElement>('.contextual-picker-popover')!.dataset.rowField,
    ).toBe('result');
  });

  it('draws a live Transform as its row, its result chip empty while its reward then god narrow it, and drops it on Escape', async () => {
    const view = renderTransformRoom();
    const before = present(view);
    const count = edits(view);
    await takeLive(view.user, 'Ashes', 'Transform');
    // The row it settles into, its result chip empty and asked: the list opens under it.
    await waitFor(() => expect(drawnField('result')?.dataset.current).toBe(''));
    expect(drawnField('result')!.textContent).toBe('?');
    expect(drawnRow()!.textContent).toContain('Transform');
    expect(pickerField()).toBe('result');
    const popover = document.querySelector('.contextual-picker-popover');
    await view.user.click(screen.getByRole('option', { name: 'Boon' }));
    // The god narrows the same result inside the same popover: the chip stays empty.
    await screen.findByRole('option', { name: 'Apollo' });
    expect(document.querySelector('.contextual-picker-popover')).toBe(popover);
    expect(pickerField()).toBe('result');
    expect(drawnField('result')!.textContent).toBe('?');
    expect(drawnRow()!.textContent).not.toContain('Boon');
    expect(present(view)).toBe(before);
    await view.user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
    expect(drawnRow()).toBeNull();
    expect(present(view)).toBe(before);
    expect(edits(view)).toBe(count);
  });

  it('spells a map Transform’s result as one blank while its reward then god narrow it', async () => {
    const view = renderTransformRoom();
    await view.user.click(within(roomMap()).getByRole('button', { name: 'Ashes' }));
    await view.user.click(screen.getByRole('option', { name: 'Transform' }));
    await waitFor(() => expect(stepSentence()).toBe('Transform → Reward: ▢'));
    await view.user.click(screen.getByRole('option', { name: 'Boon' }));
    await screen.findByRole('option', { name: 'Apollo' });
    expect(stepSentence()).toBe('Transform → Reward: ▢');
  });

  it('draws a live Transform once, where it lands, and keeps that row once it is taken', async () => {
    const view = renderTransformRoom();
    const count = edits(view);
    const rows = () =>
      document.querySelectorAll('.room-action-list .timeline-row[data-timeline-row-kind="action"]')
        .length;
    const before = rows();
    await takeLive(view.user, 'Ashes', 'Transform');
    await waitFor(() => expect(drawnField('result')?.dataset.current).toBe(''));
    const pending = drawnRow()!;
    // One row, the new one, with no published row behind it yet.
    expect(document.querySelectorAll('.timeline-row-pending')).toHaveLength(1);
    expect(rows()).toBe(before + 1);
    // Its spawn line comes with it, its result not picked yet.
    const spawnLine = pending.nextElementSibling as HTMLElement;
    expect(spawnLine.dataset.spawnedLoot).toBe('action');
    expect(
      [...spawnLine.querySelectorAll('.timeline-chip')].map((chip) =>
        chip.getAttribute('aria-label'),
      ),
    ).toEqual(['Not chosen yet']);
    expect(pending.hasAttribute('data-room-action-key')).toBe(false);
    expect(pending.hasAttribute('aria-hidden')).toBe(false);
    expect(pending.hasAttribute('inert')).toBe(false);
    await view.user.click(screen.getByRole('option', { name: 'Boon' }));
    await view.user.click(await screen.findByRole('option', { name: 'Apollo' }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    // Taken, the same row stands placed.
    expect(drawnRow()).toBeNull();
    expect(pending.isConnected).toBe(true);
    expect(pending.hasAttribute('data-room-action-key')).toBe(true);
    expect(pending.nextElementSibling).toBe(spawnLine);
  });

  it('takes a live Transform’s god as the whole edit, its row then showing the result', async () => {
    const view = renderTransformRoom();
    const count = edits(view);
    await takeLive(view.user, 'Ashes', 'Transform');
    await view.user.click(await screen.findByRole('option', { name: 'Boon' }));
    await view.user.click(await screen.findByRole('option', { name: 'Apollo' }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(drawnRow()).toBeNull();
    expect(
      document.querySelector('[data-room-action-key] [data-row-field="result"]')?.textContent,
    ).not.toBe('?');
  });

  it('reopens the Artificer’s result chip at its result', async () => {
    const view = renderArtificerRoom();
    await view.user.click(screen.getByRole('button', { name: /^Artificer / }));
    await screen.findByText('Reward');
    expect(options()).not.toContain('Collect');
    expect(options().some((option) => option.startsWith('✓'))).toBe(true);
  });

  it('reopens a Mystery Box’s god chip at its god', async () => {
    const view = renderOccurrenceWorkbench(
      underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
      'Underworld',
      'F',
      occurrenceById(mysteryRoom),
    );
    openRoomTab('Room Timeline');
    await view.user.click(screen.getByRole('button', { name: /^Mystery Boon god/ }));
    await screen.findByText('God');
    expect(options()).toEqual(expect.arrayContaining(['Zeus', '✓Hera']));
  });

  it('uses a Dream Postboss fountain the Phial wants no target from at once', async () => {
    const room = createOccurrenceId('dream-q-preboss:postboss');
    const view = renderOccurrenceWorkbench(
      applyProjectCommand(
        withoutRoomActionOrder(loadDreamMixedHandoffCheckpoint(), 'Q', room),
        catalog,
        {
          kind: 'ReplaceStartingKeepsake',
          selection: createRouteStartKeepsakeSelectionAddress('Dream'),
          keepsakeKey: 'BonusMoneyKeepsake',
        },
      ),
      'Dream',
      'Q',
      occurrenceById(room),
    );
    openRoomTab('Room Timeline');
    const count = edits(view);
    await takeLive(view.user, 'Fountain', 'Use Fountain');
    // The required row is placed by the verb alone; no Phial target step opens.
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(screen.queryByRole('option')).toBeNull();
    const order = present(view)
      .route.biomes.find((biome) => biome.biomeKey === 'Q')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === room)!.roomActions
      .order;
    expect(order.some((reference) => reference.kind === 'useFountain')).toBe(true);
  });

  it('talks to Nemesis with her event, traded boon and answer as one edit', async () => {
    const view = renderNemesisTalk();
    const before = present(view);
    const count = edits(view);
    await takeLive(view.user, 'Nemesis', /^Talk/);
    await view.user.click(await screen.findByRole('option', { name: 'Boon trade' }));
    await pickFirstOption(view);
    // Nothing is published until her answer, the last stage, is picked.
    expect(present(view)).toBe(before);
    await view.user.click(await screen.findByRole('option', { name: 'Accepted' }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(nemesisOutcome(view)).toEqual(expect.objectContaining({ response: 'accept' }));
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() => expect(present(view)).toBe(before));
  });

  it('fills a live Nemesis boon trade in game order: event, boon, then answer', async () => {
    const view = renderNemesisTalk();
    const before = present(view);
    const count = edits(view);
    await takeLive(view.user, 'Nemesis', /^Talk/);
    // Her row before she is answered: its event empty and asked.
    await waitFor(() => expect(drawnField('event')?.textContent).toBe('Event'));
    expect(pickerField()).toBe('event');
    await view.user.click(await screen.findByRole('option', { name: 'Boon trade' }));
    // Her trade's sentence, the boon asked first and her answer empty at its end.
    await waitFor(() => expect(drawnField('response')?.textContent).toBe('Response'));
    expect(drawnField('boon')!.textContent).toBe('');
    expect(readsBefore(drawnField('boon')!, drawnField('response')!)).toBe(true);
    expect(pickerField()).toBe('boon');
    await pickFirstOption(view);
    await waitFor(() => expect(pickerField()).toBe('response'));
    expect(drawnField('response')!.textContent).toBe('Response');
    expect(present(view)).toBe(before);
    await view.user.click(await screen.findByRole('option', { name: 'Declined' }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(drawnRow()).toBeNull();
    // The settled row shows the same controls, picked, in the same order.
    expect(settledField('response')?.textContent).toBe('Declined');
    expect(readsBefore(settledField('boon')!, settledField('response')!)).toBe(true);
    expect(nemesisOutcome(view)).toEqual(expect.objectContaining({ response: 'decline' }));
  });

  for (const [family, answer, response] of [
    ['Gold trade', 'Accepted', 'accept'],
    ['Damage trade', 'Declined', 'decline'],
  ] as const)
    it(`fills a live Nemesis ${family.toLowerCase()} in game order: item, then answer`, async () => {
      const view = renderNemesisTalk();
      const count = edits(view);
      await takeLive(view.user, 'Nemesis', /^Talk/);
      await view.user.click(await screen.findByRole('option', { name: family }));
      await waitFor(() => expect(pickerField()).toBe('reward'));
      expect(drawnField('response')!.textContent).toBe('Response');
      expect(readsBefore(drawnField('reward')!, drawnField('response')!)).toBe(true);
      await pickFirstOption(view);
      await waitFor(() => expect(pickerField()).toBe('response'));
      await view.user.click(await screen.findByRole('option', { name: answer }));
      await waitFor(() => expect(edits(view)).toBe(count + 1));
      expect(settledField('response')?.textContent).toBe(answer);
      expect(readsBefore(settledField('reward')!, settledField('response')!)).toBe(true);
      expect(nemesisOutcome(view)).toEqual(expect.objectContaining({ response }));
      expect(nemesisReward(view)).not.toBeNull();
    });

  it('fills a live Nemesis free item with her item alone', async () => {
    const view = renderNemesisTalk();
    const count = edits(view);
    await takeLive(view.user, 'Nemesis', /^Talk/);
    await view.user.click(await screen.findByRole('option', { name: 'Free item' }));
    await waitFor(() => expect(pickerField()).toBe('reward'));
    // She gives it: no answer.
    expect(drawnField('response')).toBeNull();
    await pickFirstOption(view);
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(settledField('response')).toBeNull();
    expect(nemesisReward(view)).not.toBeNull();
  });

  it('fills a live Nemesis contest by its result, then the item only a success draws', async () => {
    const view = renderNemesisTalk();
    const count = edits(view);
    await takeLive(view.user, 'Nemesis', /^Talk/);
    await view.user.click(await screen.findByRole('option', { name: 'Damage contest' }));
    await waitFor(() => expect(pickerField()).toBe('response'));
    // The result comes first; no item stands before it is known.
    expect(drawnField('response')!.textContent).toBe('Result');
    expect(drawnField('reward')).toBeNull();
    await view.user.click(await screen.findByRole('option', { name: 'Succeeded' }));
    await waitFor(() => expect(pickerField()).toBe('reward'));
    expect(drawnField('response')!.textContent).toBe('Succeeded');
    expect(readsBefore(drawnField('response')!, drawnField('reward')!)).toBe(true);
    await pickFirstOption(view);
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(settledField('response')?.textContent).toBe('Succeeded');
    expect(readsBefore(settledField('response')!, settledField('reward')!)).toBe(true);
    expect(nemesisOutcome(view)).toEqual({ kind: 'damageContest', result: 'success' });
    expect(nemesisReward(view)).not.toBeNull();
  });

  it('settles a failed Nemesis contest at its result, showing the Consolation she drops', async () => {
    const view = renderNemesisTalk();
    const count = edits(view);
    await takeLive(view.user, 'Nemesis', /^Talk/);
    await view.user.click(await screen.findByRole('option', { name: 'Damage contest' }));
    await view.user.click(await screen.findByRole('option', { name: 'Failed' }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(nemesisOutcome(view)).toEqual({ kind: 'damageContest', result: 'failure' });
    const row = settledField('response')!.closest<HTMLElement>('[data-room-action-key]')!;
    expect(settledField('response')?.textContent).toBe('Failed');
    expect(
      readsBefore(settledField('response')!, within(row).getByRole('img', { name: 'Red Onion' })),
    ).toBe(true);
    expect(within(row).queryByRole('button', { name: 'Reward' })).toBeNull();
  });

  it('drops a Nemesis talk at its answer on Escape', async () => {
    const view = renderNemesisTalk();
    const before = present(view);
    await takeLive(view.user, 'Nemesis', /^Talk/);
    await view.user.click(await screen.findByRole('option', { name: 'Gold trade' }));
    await pickFirstOption(view);
    await waitFor(() => expect(pickerField()).toBe('response'));
    await view.user.keyboard('{Escape}');
    await waitFor(() => expect(drawnRow()).toBeNull());
    expect(present(view)).toBe(before);
  });

  it('saves a staged boon offer with its collect as one edit', async () => {
    const view = renderUncollectedBoon();
    const before = present(view);
    const count = edits(view);
    await takeLive(view.user, /Apollo/, 'Collect');
    const dialog = await screen.findByRole('dialog');
    // Nothing is published while the offer is open.
    expect(present(view)).toBe(before);
    await pickFirstOfferRow(view.user, dialog);
    await view.user.click(within(dialog).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(screen.getByRole('button', { name: /^How to take .+: Collect$/ })).toBeTruthy();
    // The collect and its offer leave together.
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() => expect(present(view)).toBe(before));
    expect(liveChip(/Apollo/)).toBeTruthy();
  });

  it('publishes nothing when a staged offer is cancelled', async () => {
    const view = renderUncollectedBoon();
    const before = present(view);
    await takeLive(view.user, /Apollo/, 'Collect');
    const dialog = await screen.findByRole('dialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(present(view)).toBe(before);
    expect(liveChip(/Apollo/)).toBeTruthy();
  });

  it('draws a live Mystery Box as its row, its god asked, then staged behind its offer', async () => {
    const view = renderUncollectedMysteryBox();
    const before = present(view);
    await takeLive(view.user, 'Pedestal', /^Collect/);
    // The box's row, its god chip empty and asked.
    await waitFor(() => expect(drawnField('result')?.dataset.current).toBe(''));
    expect(drawnField('result')!.textContent).toBe('?');
    expect(pickerField()).toBe('result');
    await view.user.click(screen.getByRole('option', { name: 'Hera' }));
    const dialog = await screen.findByRole('dialog');
    // Behind her offer, the row is read where collecting the box from Hera leaves it.
    await waitFor(() =>
      expect(drawnRow()?.querySelector('[aria-label="Mystery Boon god: Hera"]')).not.toBeNull(),
    );
    expect(present(view)).toBe(before);
    await view.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(drawnRow()).toBeNull());
    expect(present(view)).toBe(before);
  });

  it('collects a Mystery Box at its god, then its boon offer, as one edit', async () => {
    const view = renderUncollectedMysteryBox();
    const before = present(view);
    const count = edits(view);
    await takeLive(view.user, 'Pedestal', /^Collect/);
    // The god is a step of the same picker, every god listed.
    await screen.findByText('God');
    expect(options()).toEqual(expect.arrayContaining(['Zeus', 'Hera', 'Hestia']));
    await view.user.click(screen.getByRole('option', { name: 'Hera' }));
    const dialog = await screen.findByRole('dialog');
    // Nothing is published while the god's offer is open.
    expect(present(view)).toBe(before);
    await pickFirstOfferRow(view.user, dialog);
    await view.user.click(within(dialog).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    const box = present(view)
      .route.biomes.find((biome) => biome.biomeKey === 'F')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === mysteryRoom)!
      .acquisitionSites?.infernalContractPedestal?.pickupEntries?.infernalContractReward;
    expect(box?.offer).toEqual({
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'HeraUpgrade' },
    });
    expect(box?.traitOffersByAcquisitionRole.hiddenSource).toMatchObject({ giverKey: 'Hera' });
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() => expect(present(view)).toBe(before));
  });

  it('drops a Mystery Box collect when its boon offer is cancelled', async () => {
    const view = renderUncollectedMysteryBox();
    const before = present(view);
    await takeLive(view.user, 'Pedestal', /^Collect/, 'Zeus');
    const dialog = await screen.findByRole('dialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(present(view)).toBe(before);
  });

  it('opens Selene’s Gift on its Path of Stars screen where the aspect holds its Hex', async () => {
    const view = renderUncollectedGift();
    const before = present(view);
    await takeLive(view.user, /Selene/, 'Collect');
    expect(await screen.findByRole('dialog', { name: /Path of Stars/ })).toBeTruthy();
    expect(present(view)).toBe(before);
  });

  it('takes a staged verb whose dialog cannot open, its row then holding the choice', async () => {
    const view = renderUncollectedGift();
    const count = edits(view);
    const workspace = view.application.store.getState().projectWorkspace;
    if (workspace.kind !== 'openProject') throw new Error('no open project');
    const room = createOccurrenceAddress(createBiomeAddress('Surface', 'N'), seleneRoom);
    const collect = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, workspace.assembly, {
      kind: 'gap',
      occurrence: room,
      index: 0,
    })!
      .items.flatMap((item) => item.verbs)
      .find((verb) => verb.verb === 'collect')!;
    // The room's retained Hex offer has no dialog on the staged collect.
    act(() =>
      view.application.store.dispatch(
        stagedEditOpened({
          picker: 'traitOffer',
          owner: createTraitOfferAddress(
            createIncomingRewardAddress(createBiomeAddress('Surface', 'N'), seleneRoom),
            'self',
          ),
          commands: collect.commands!,
          rowKey: roomActionKey(collect.reference!),
        }),
      ),
    );
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    expect(view.application.store.getState().editorSession.stagedEdit ?? null).toBeNull();
    expect(screen.getByRole('button', { name: /^How to take .+: Collect$/ })).toBeTruthy();
  });

  it('selects a staged map verb’s row once its dialog saves, opening nothing else', async () => {
    const view = renderUncollectedBoon();
    const count = edits(view);
    expect(caption()).toBe('Now');
    await view.user.click(within(roomMap()).getByRole('button', { name: 'Apollo' }));
    await view.user.click(screen.getByRole('option', { name: 'Collect' }));
    const dialog = await screen.findByRole('dialog');
    await view.user.click(within(dialog).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    // The collect lets the walk reach an encounter; the selection lands on the collect's own row.
    await waitFor(() => expect(caption()).toBe('After: Collect Apollo'));
    // The decision is whole: its dialog does not reopen and nothing else opens.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('region', { name: 'Room Timeline' }).querySelector('[aria-expanded="true"]'),
    ).toBeNull();
  });

  it('takes a staged map verb whose dialog cannot open, opening nothing afterwards', async () => {
    const view = renderUncollectedGift();
    const count = edits(view);
    await view.user.click(within(roomMap()).getByRole('button', { name: "Selene's Gift" }));
    await view.user.click(screen.getByRole('option', { name: 'Collect' }));
    await screen.findByRole('dialog', { name: /Path of Stars/ });
    const staged = view.application.store.getState().editorSession.stagedEdit!;
    // No plan leaves a map verb's dialog unopenable: the stage is swapped for the room's retained
    // Hex offer, which has no dialog on the staged collect.
    act(() =>
      view.application.store.dispatch(
        stagedEditOpened({
          picker: 'traitOffer',
          owner: createTraitOfferAddress(
            createIncomingRewardAddress(createBiomeAddress('Surface', 'N'), seleneRoom),
            'self',
          ),
          commands: staged.commands,
          rowKey: staged.rowKey!,
        }),
      ),
    );
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    await waitFor(() => expect(caption()).toBe("After: Collect Selene's Gift"));
    // The row holds its result; nothing opens on the map or on the Timeline.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('region', { name: 'Room Timeline' }).querySelector('[aria-expanded="true"]'),
    ).toBeNull();
  });
});
