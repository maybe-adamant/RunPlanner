// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createExitSelectionAddress,
  createOccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type {
  WorkspaceBiome,
  WorkspaceOccurrenceWorkbenchNode,
} from '@planner/projections/structured-workspace';
import { loadUnderworldZagreusContractCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { goldenGBiome } from '@run-planner/test-fixtures/underworld';
import { renderOccurrenceWorkbench } from '@planner-test/support/biome-workbench';
import { saveStaged } from '@planner-test/support/live-row';
import { pickRoomObjectAction } from '@planner-test/support/occurrence-workbench';
import { queryTimelineRow, timelineRow } from '@planner-test/support/timeline-rows';

afterEach(cleanup);

const shopId = createOccurrenceId('zagreus-contract-preboss-shop');
const peerId = createOccurrenceId('zagreus-contract-preboss-peer');

function select(occurrenceId: string) {
  return (biome: WorkspaceBiome) =>
    biome.nodes.find(
      (node): node is WorkspaceOccurrenceWorkbenchNode =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === occurrenceId,
    );
}

/** The checkpoint with its boon-form Preboss door entered instead of the Shop form. */
function boonForm(): ProjectDocument {
  return applyProjectCommand(loadUnderworldZagreusContractCheckpoint(), catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(goldenGBiome, {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId('zagreus-contract-return'),
    }),
    value: { kind: 'normal', exitKey: 'exit2' },
  });
}

/** The Pedestal's chip on the live row, while it can be picked up. */
function livePedestal(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.timeline-live-row button[aria-label="Pedestal"]');
}

function pedestal(): HTMLElement {
  fireEvent.click(screen.getByRole('tab', { name: 'Room Overview' }));
  return screen.getByRole('group', { name: 'Pedestal' });
}

describe('Pedestal panel', () => {
  it('picks the boon-form pedestal item, then collects it from its Timeline entry', async () => {
    const view = renderOccurrenceWorkbench(boonForm(), 'Underworld', 'G', select(peerId));
    const panel = pedestal();
    // The Overview authors the item only.
    expect(within(panel).queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    // The missing item stops the room's Overview, so the Pedestal is not live.
    expect(livePedestal()).toBeNull();

    await view.user.click(within(pedestal()).getByRole('button', { name: /^Pedestal/ }));
    await view.user.click(within(await screen.findByRole('listbox')).getByText('Big Pom of Power'));
    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    await pickRoomObjectAction(view.user, 'Pedestal', 'Collect Double Pom');
    const row = timelineRow('Collect Double Pom');
    // Collected: nothing more to do, and the row deletes the collect.
    expect(livePedestal()).toBeNull();
    await view.user.click(within(row).getByRole('button', { name: /^Remove .* from timeline$/ }));
    expect(queryTimelineRow('Collect Double Pom')).toBeNull();
  });

  it('shows the Shop-form pedestal as a room object outside the Shop inventory', () => {
    renderOccurrenceWorkbench(
      loadUnderworldZagreusContractCheckpoint(),
      'Underworld',
      'G',
      select(shopId),
    );
    const panel = pedestal();
    expect(
      within(screen.getByRole('region', { name: 'Shop inventory' })).queryByText(/Contract/),
    ).toBeNull();
    within(panel).getByRole('button', { name: /^Pedestal/ });
    expect(within(panel).queryByRole('checkbox')).toBeNull();
  });

  it('resolves a Mystery item’s source on its Timeline row', async () => {
    const view = renderOccurrenceWorkbench(
      loadUnderworldZagreusContractCheckpoint(),
      'Underworld',
      'G',
      select(shopId),
    );
    await view.user.click(within(pedestal()).getByRole('button', { name: /^Pedestal/ }));
    await view.user.click(within(await screen.findByRole('listbox')).getByText('Mystery Boon'));
    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    // The restocked item is picked up again from the live row, at its god and that god's offer.
    await pickRoomObjectAction(view.user, 'Pedestal', 'Collect Mystery Boon');
    await view.user.click(await screen.findByRole('option', { name: 'Hera' }));
    await saveStaged(view.user);
    const row = timelineRow(/^Collect Mystery Boon/);
    expect(within(row).getByRole('button', { name: 'Reward' }).getAttribute('data-hint')).toContain(
      'Hera',
    );
    // The row changes its god in place.
    await view.user.click(within(row).getByRole('button', { name: 'Reward' }));
    await view.user.click(within(await screen.findByRole('listbox')).getByText('Zeus'));
    const resolved = timelineRow(/^Collect Mystery Boon/);
    expect(
      within(resolved).getByRole('button', { name: 'Reward' }).getAttribute('data-hint'),
    ).toContain('Zeus');
  });
});
