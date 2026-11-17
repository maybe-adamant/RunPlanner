// @vitest-environment jsdom

import {
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createTraitOfferAddress,
  roomActionKey,
} from '@run-planner/engine/authored-project';
import { liveVerbsAtPositionForProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import { catalog } from '@run-planner/hades2-catalog';
import { loadSurfaceSeleneHexPathCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadNemesisTraitTradeCheckpoint,
  loadUnderworldFGCheckpoint,
  underworldCheckpointArtifacts,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { stagedEditOpened } from '@planner/state/editorSessionSlice';
import { authoredProjectUndoRequested } from '@planner/state/projectWorkspaceSlice';
import { renderOccurrenceWorkbench } from '@planner-test/support/biome-workbench';
import { withoutRoomActionOrder } from '@planner-test/support/gallery/galleryCase';
import { liveChip, takeLive } from '@planner-test/support/live-row';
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

const transformVerb = () => screen.getByRole('button', { name: /^How to take .+: Transform$/ });

/** The open picker's options by name, the selected one marked. */
function options(): string[] {
  return screen.getAllByRole('option').map((option) => {
    const name = option.querySelector('.contextual-picker-item-label')?.textContent ?? '';
    return option.getAttribute('data-selected-value') === 'true' ? `✓${name}` : name;
  });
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

  it('talks to Nemesis with her event, answer and traded boon as one edit', async () => {
    const view = renderOccurrenceWorkbench(
      withoutRoomActionOrder(loadNemesisTraitTradeCheckpoint(), 'F', 'golden-f-b5-e1'),
      'Underworld',
      'F',
      occurrenceById(createOccurrenceId('golden-f-b5-e1')),
    );
    openRoomTab('Room Timeline');
    const before = present(view);
    const count = edits(view);
    await takeLive(view.user, 'Nemesis', /^Talk/);
    await view.user.click(await screen.findByRole('option', { name: 'Boon trade' }));
    await view.user.click(await screen.findByRole('option', { name: 'Accepted' }));
    // Nothing is published until her last answer is picked.
    expect(present(view)).toBe(before);
    const [boon] = await screen.findAllByRole('option');
    await view.user.click(boon!);
    await waitFor(() => expect(edits(view)).toBe(count + 1));
    act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() => expect(present(view)).toBe(before));
  });

  it('saves a staged boon offer with its collect as one edit', async () => {
    const view = renderUncollectedBoon();
    const before = present(view);
    const count = edits(view);
    await takeLive(view.user, /Apollo/, 'Collect');
    const dialog = await screen.findByRole('dialog');
    // Nothing is published while the offer is open.
    expect(present(view)).toBe(before);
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
      .find((verb) => verb.verb === 'pickUp')!;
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
});
