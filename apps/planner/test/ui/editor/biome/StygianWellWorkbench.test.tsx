// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomFeatureAddress,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it } from 'vitest';

import type {
  WorkspaceBiome,
  WorkspaceOccurrenceWorkbenchNode,
} from '@planner/projections/structured-workspace';
import { createApplication } from '@planner/composition/createApplication';
import { projectRouteStygianWellIndex } from '@planner/projections/routeRoomFeatureIndex';
import { renderWorkspace, workspaceProjection } from '@planner-test/support/biome-workbench';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { authoredProjectReplaced } from '@planner/state/projectWorkspaceSlice';
import { RouteWellsPanel } from '@planner/ui/shell/RouteWellsPanel';
import {
  createUnderworldFWellCheckpoint,
  goldenFBiome,
  goldenFOccurrenceId,
  loadUnderworldFGProject,
} from '@run-planner/test-fixtures/underworld';
import { loadUnderworldFStygianWellCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { authorLegalTraitOffers, settleTestEdit } from '@run-planner/test-fixtures/shared';
import { renderOccurrenceWorkbench } from '@planner-test/support/biome-workbench';
import { slotRow, timelineRow } from '@planner-test/support/timeline-rows';
import { wellArtwork } from '@planner/ui/artwork/well/wellArtwork';
import { hintOf } from '@planner-test/support/hints';

afterEach(cleanup);

const postbossId = createOccurrenceId('golden-f-preboss-shop:postboss');

function occurrence(biome: WorkspaceBiome): WorkspaceOccurrenceWorkbenchNode | undefined {
  return biome.nodes.find(
    (node): node is WorkspaceOccurrenceWorkbenchNode =>
      node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === postbossId,
  );
}

function authoredWell(): ProjectDocument {
  const owner = createOccurrenceAddress(goldenFBiome, postbossId);
  let project = loadUnderworldFGProject();
  for (const [slotKey, itemKey] of [
    ['healing', 'ArmorBoostStore'],
    ['secondLeft', 'RandomStoreItem'],
    ['secondRight', 'TemporaryBoonRarityTrait'],
  ] as const) {
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellOffer',
      occurrence: owner,
      slotKey,
      itemKey,
    });
  }
  return project;
}

function openOverview(): void {
  fireEvent.click(screen.getByRole('tab', { name: 'Room Overview' }));
}

function openTimeline(): void {
  fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
}

describe('Stygian Well workbench', () => {
  it('authors ordinary presence from its toggle, with its slots editable once present', async () => {
    const project = loadUnderworldFGProject();
    const occurrenceId = goldenFOccurrenceId(3, 1);
    const view = renderOccurrenceWorkbench(project, 'Underworld', 'F', (biome) =>
      biome.nodes.find(
        (node): node is WorkspaceOccurrenceWorkbenchNode =>
          node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === occurrenceId,
      ),
    );
    openOverview();
    expect(screen.queryAllByRole('button', { name: /^Stygian Well / })).toHaveLength(0);
    await view.user.click(screen.getByRole('button', { name: 'Stygian Well' }));
    expect(screen.queryByRole('checkbox', { name: 'Interact with Stygian Well' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Stygian Well / })).toHaveLength(3);
    // Each slot's number is a corner badge on its chip.
    const slots = screen.getByRole('group', { name: 'Stygian Well slots' });
    expect(
      [...slots.querySelectorAll('.numbered-slot-chip')].map(
        (chip) => chip.querySelector(':scope > .corner-badge')?.textContent,
      ),
    ).toEqual(['1', '2', '3']);
  });

  it('disables the Well toggle in a reached room too early for a Well and names the rule', () => {
    const occurrenceId = goldenFOccurrenceId(2, 1);
    renderOccurrenceWorkbench(loadUnderworldFGProject(), 'Underworld', 'F', (biome) =>
      biome.nodes.find(
        (node): node is WorkspaceOccurrenceWorkbenchNode =>
          node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === occurrenceId,
      ),
    );
    openOverview();
    const toggle = screen.getByRole('button', { name: 'Stygian Well' });
    expect((toggle as HTMLButtonElement).disabled).toBe(true);
    // Its lock is a top corner badge, like a locked Timeline pickup's.
    expect(toggle.querySelector(':scope > .corner-badge.corner-badge-top')).not.toBeNull();
    expect(hintOf(toggle.closest('[data-hint]'))).toContain(
      'Wells need biome depth 3; this room is at 2.',
    );
  });

  it('keeps forced presence fixed on its spot with its slots always editable', () => {
    renderOccurrenceWorkbench(loadUnderworldFGProject(), 'Underworld', 'F', occurrence);
    openOverview();
    // An always-present Well is shown, with nothing to toggle.
    expect(screen.queryByRole('button', { name: 'Stygian Well' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Stygian Well' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Interact with Stygian Well' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Stygian Well / })).toHaveLength(3);
  });

  it('removes a refill purchased without Travel Deal from its own timeline row', async () => {
    const owner = createOccurrenceAddress(goldenFBiome, postbossId);
    let project = applyProjectCommand(authoredWell(), catalog, {
      kind: 'ReplaceStygianWellTravelDealRefill',
      occurrence: owner,
      itemKey: 'ArmorBoostStore',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: owner,
      generationKey: 'travelDealRefill',
      purchased: true,
    });

    const view = renderOccurrenceWorkbench(project, 'Underworld', 'F', occurrence);
    openOverview();
    expect(screen.queryByRole('button', { name: 'Stygian Well Travel Deal Item' })).toBeNull();
    // The refill's finding lands on its purchase row while no line hosts the refill.
    const refillOffer = createRoomFeatureAddress(owner, {
      kind: 'stygianWellOffer',
      generationKey: 'travelDealRefill',
    });
    expect(
      workspaceProjection(view.application).focusByOwner.get(semanticAddressKey(refillOffer)),
    ).toMatchObject({ roomTab: 'actions', focusAddress: { kind: 'roomAction' } });

    openTimeline();
    expect(screen.queryByRole('listitem', { name: 'Restock' })).toBeNull();
    const refillRow = timelineRow(/Travel Deal Offer$/);
    const remove = within(refillRow).getByRole('button', { name: /^Remove .* from timeline$/ });
    expect(remove).toHaveProperty('disabled', false);
    await view.user.click(remove);
    const room = view.application.store
      .getState()
      .projectWorkspace.history!.present.route.biomes[0]!.topology!.occurrences.find(
        (room) => room.occurrenceId === postbossId,
      );
    expect(room?.roomActions.order).not.toContainEqual({
      kind: 'purchaseStygianWellOffer',
      generationKey: 'travelDealRefill',
    });
    expect(room?.stygianWell?.travelDealRefillKey).toBe('ArmorBoostStore');
  });

  it('authors the refill under the first purchase row and hides it when that purchase is cleared', async () => {
    const owner = createOccurrenceAddress(goldenFBiome, postbossId);
    let project = loadUnderworldFStygianWellCheckpoint();
    for (const generationKey of ['initial:secondRight', 'travelDealRefill'] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'SetStygianWellPurchase',
        occurrence: owner,
        generationKey,
        purchased: false,
      });
    }
    const view = renderOccurrenceWorkbench(
      authorLegalTraitOffers(project),
      'Underworld',
      'F',
      occurrence,
    );
    openOverview();
    expect(screen.queryByRole('button', { name: 'Stygian Well Travel Deal Item' })).toBeNull();
    openTimeline();
    const line = screen.getByRole('listitem', { name: 'Restock' });
    // The line sits under the purchase of slot 2, named on its icon badge.
    expect(line.previousElementSibling).toBe(slotRow(2));
    expect(within(line).getByText('Restock')).toBeTruthy();
    const refillLabel = within(line).getByRole('button', {
      name: 'Stygian Well Travel Deal Item',
    }).textContent;
    // The line authors the item only; buying it is the Well's own action.
    expect(within(line).queryByRole('checkbox')).toBeNull();

    // The purchase is removed on its row, and bought again from the Well's entry.
    await view.user.click(
      within(slotRow(2)).getByRole('button', { name: /^Remove Buy .* from timeline$/ }),
    );
    await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Restock' })).toBeNull());
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes[0]!.topology!.occurrences.find(
          (room) => room.occurrenceId === postbossId,
        )?.stygianWell?.travelDealRefillKey,
    ).toBe('ExtendedShopTrait');
    // The Well's live chip; its map mark opens the same verbs.
    await view.user.click(
      within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
        name: 'Stygian Well',
      }),
    );
    await view.user.click((await screen.findAllByRole('option'))[1]!);
    openTimeline();
    expect(
      within(await screen.findByRole('listitem', { name: 'Restock' })).getByRole('button', {
        name: 'Stygian Well Travel Deal Item',
      }).textContent,
    ).toBe(refillLabel);
  });

  it.each([
    ['initial:secondLeft', 'Buy Fateful Twist'],
    ['travelDealRefill', 'Buy Fateful Twist · Travel Deal Offer'],
  ] as const)(
    'shows and retains the %s Twist result on its Timeline action',
    async (generationKey, label) => {
      const owner = createOccurrenceAddress(goldenFBiome, postbossId);
      const inventory =
        generationKey === 'initial:secondLeft'
          ? authoredWell()
          : // The restocked refill's purchase goes with its old item; it is bought again below.
            settleTestEdit(createUnderworldFWellCheckpoint(false), {
              kind: 'ReplaceStygianWellTravelDealRefill',
              occurrence: owner,
              itemKey: 'RandomStoreItem',
            });
      const purchased = applyProjectCommand(inventory, catalog, {
        kind: 'SetStygianWellPurchase',
        occurrence: owner,
        generationKey,
        purchased: true,
      });
      const view = renderWorkspace(purchased, 'Underworld', 'F');
      act(() =>
        view.application.store.dispatch(
          semanticOwnerFocused(
            createRoomFeatureAddress(owner, {
              kind: 'stygianWellTwist',
              generationKey,
            }),
          ),
        ),
      );
      expect(
        screen.queryByRole('button', { name: 'Stygian Well Offer 2 Twist result' }),
      ).toBeNull();
      // The Timeline's own picker; the map mirrors it at the purchase's moment.
      const picker = within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole(
        'button',
        {
          name: `${label} Twist result`,
        },
      );
      // The bought item is its own picker, before the item it turned into.
      const bought = within(picker.closest<HTMLElement>('[data-room-action-key]')!).getByRole(
        'button',
        { name: /^Stygian Well .+ Item$/ },
      );
      expect(
        bought.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // The unset Twist stops the walk at its purchase row, which stays reached to repair it.
      expect(picker.closest('section[aria-label="Not reached yet"]')).toBeNull();
      await view.user.click(picker);
      const result = screen
        .getAllByRole('option')
        .find((option) => option.getAttribute('data-selected-value') === 'false');
      if (result === undefined || result.textContent === null)
        throw new Error('Twist result missing');
      const resultLabel = result.textContent;
      await view.user.click(result);
      const settled = within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole(
        'button',
        {
          name: `${label} Twist result`,
        },
      );
      expect(hintOf(settled)).toContain(resultLabel);
      await view.user.click(settled);
      expect(
        screen.getByRole('option', { name: resultLabel }).getAttribute('data-selected-value'),
      ).toBe('true');
    },
  );

  it('draws a new Twist result when its cleared parent item is picked again', async () => {
    const owner = createOccurrenceAddress(goldenFBiome, postbossId);
    let project = applyProjectCommand(authoredWell(), catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: owner,
      generationKey: 'initial:secondLeft',
      purchased: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellTwistResult',
      occurrence: owner,
      generationKey: 'initial:secondLeft',
      itemKey: 'HealDropRange',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellOffer',
      occurrence: owner,
      slotKey: 'secondLeft',
      itemKey: null,
    });

    const view = renderOccurrenceWorkbench(project, 'Underworld', 'F', occurrence);
    openOverview();
    const offer = screen.getByRole('button', { name: 'Stygian Well Offer 2 Item' });
    expect(screen.queryByRole('button', { name: /Twist result$/ })).toBeNull();

    await view.user.click(offer);
    await view.user.click(screen.getByRole('option', { name: 'Fateful Twist' }));
    // The purchase reaches a new Twist, which its edit stocks.
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes[0]!.topology!.occurrences.find(
          (room) => room.occurrenceId === postbossId,
        )?.stygianWell?.twistResultKeyByGeneration?.['initial:secondLeft'],
    ).toEqual(expect.any(String));
  });

  it("shows each Well purchase row with its item's own icon", () => {
    const project = authorLegalTraitOffers(loadUnderworldFStygianWellCheckpoint());
    renderOccurrenceWorkbench(project, 'Underworld', 'F', occurrence);
    openTimeline();
    const well = project.route.biomes
      .find((biome) => biome.biomeKey === 'F')!
      .topology!.occurrences.find((room) => room.occurrenceId === postbossId)!.stygianWell!;
    const slots = ['healing', 'secondLeft', 'secondRight'] as const;
    let checked = 0;
    slots.forEach((slotKey, index) => {
      const itemKey = well.offerKeyBySlot[slotKey];
      const row = [...document.querySelectorAll<HTMLElement>('li[data-room-action-key]')].find(
        (candidate) => candidate.textContent?.includes(` · slot ${index + 1}`),
      );
      if (itemKey === null || itemKey === undefined || row === undefined) return;
      const icon = row.querySelector<HTMLImageElement>('[role="img"] img');
      expect(icon?.getAttribute('src'), slotKey).toBe(wellArtwork[itemKey]);
      checked += 1;
    });
    expect(checked).toBeGreaterThan(0);
  });

  it('indexes present Wells and navigates to the owning room', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(authoredWell()));
    const route = workspaceProjection(application).route;
    if (route === undefined) throw new Error('Underworld route is missing');
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <RouteWellsPanel rows={projectRouteStygianWellIndex(route)} />
      </Provider>,
    );

    const inspect = screen.getAllByRole('button', { name: 'Inspect Well' });
    expect(inspect).toHaveLength(2);
    expect(screen.getByText(/Fateful Twist/)).toBeTruthy();
    await user.click(inspect[0]!);
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'F',
    });
    expect(application.store.getState().editorSession.focusedSemanticOwner).toMatchObject({
      kind: 'occurrence',
      occurrenceId: postbossId,
    });
  });
});
