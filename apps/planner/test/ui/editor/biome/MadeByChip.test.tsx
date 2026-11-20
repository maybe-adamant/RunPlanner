// @vitest-environment jsdom

import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { WorkspaceOccurrenceWorkbenchNode } from '@planner/projections/structured-workspace';
import { loadSurfaceShrineTravelDealCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  loadNemesisPomSeaStarCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { authorLegalPomResolutions } from '@run-planner/test-fixtures/shared';
import { renderOccurrenceWorkbench, workspaceBiome } from '@planner-test/support/biome-workbench';
import { occurrenceById, openRoomTab } from '@planner-test/support/occurrence-workbench';

afterEach(cleanup);

function roomRows(
  view: ReturnType<typeof renderOccurrenceWorkbench>,
  route: 'Underworld' | 'Surface',
  biome: string,
  occurrenceId: string,
) {
  const node = workspaceBiome(view.application, route, biome).nodes.find(
    (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
      candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
  )!;
  return node.room.roomActions!.rows;
}

const actionRow = (key: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[data-room-action-key="${CSS.escape(key)}"]`)!;

/** The created pickup's own chip on its row: the one control hinting what made it. */
const madeByChip = (rowKey: string, creator: string): HTMLElement => {
  const chip = actionRow(rowKey).querySelector<HTMLElement>('.timeline-made-by');
  expect(chip?.getAttribute('data-hint')).toBe(`Made by ${creator}`);
  return chip!;
};

describe('a created pickup’s made-by chip', () => {
  it('reopens a Sea Star copy’s source at its verbs, and leads that Pom to Nemesis’s row', async () => {
    const view = renderOccurrenceWorkbench(
      authorLegalPomResolutions(loadNemesisPomSeaStarCheckpoint()),
      'Underworld',
      'F',
      occurrenceById('golden-f-b5-e1'),
    );
    openRoomTab('Room Timeline');
    const rows = roomRows(view, 'Underworld', 'F', 'golden-f-b5-e1');
    const talk = rows.find((row) => row.reference.kind === 'interactEncounter')!;
    const original = rows.find((row) => row.sourceFamily?.kind === 'nemesisEvent')!;
    const copy = rows.find((row) => row.sourceFamily?.kind === 'seaStar')!;
    expect(talk.madeBy).toBeUndefined();
    expect(original.madeBy).toMatchObject({ rowKey: talk.key, owner: talk.address });
    expect(original.madeBy?.stage).toBeUndefined();
    expect(copy.madeBy).toMatchObject({ rowKey: original.key, stage: 'verbs' });
    // The visible link line is gone: the chip carries it.
    expect(screen.queryByRole('button', { name: /^Made by / })).toBeNull();
    await view.user.click(madeByChip(copy.key, original.label));
    const picker = await screen.findByRole('dialog', { name: original.label });
    expect(within(picker).getByRole('option', { name: /\+ Sea Star/ })).toBeTruthy();
    await view.user.keyboard('{Escape}');
    // No step of Nemesis's made her Pom: its chip focuses her row.
    await view.user.click(madeByChip(original.key, talk.shownLabel ?? talk.label));
    expect(document.activeElement).toBe(actionRow(talk.key));
  });

  it('leads a rushed delivery and the Travel Deal item to the rush that made them', async () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceShrineTravelDealCheckpoint(),
      'Surface',
      'N',
      occurrenceById('surface-n-preboss:postboss'),
    );
    openRoomTab('Room Timeline');
    const rows = roomRows(view, 'Surface', 'N', 'surface-n-preboss:postboss');
    const rush = rows.find((row) => row.reference.kind === 'rushHermesShrineOffer' && !row.stale)!;
    const delivery = rows.find((row) => row.sourceFamily?.kind === 'hermesShrineDelivery')!;
    const refill = rows.find((row) => row.travelDeal === true && !row.stale)!;
    expect(delivery.madeBy?.rowKey).toBe(rush.key);
    expect(refill.madeBy?.rowKey).toBe(rush.key);
    // A standing rush has no restock step: both chips focus its row.
    expect(refill.madeBy?.stage).toBeUndefined();
    expect(rows.filter((row) => row.madeBy !== undefined)).toHaveLength(2);
    const creator = rush.shownLabel ?? rush.label;
    await view.user.click(madeByChip(delivery.key, creator));
    expect(document.activeElement).toBe(actionRow(rush.key));
    (document.body as HTMLElement).focus();
    await view.user.click(madeByChip(refill.key, creator));
    expect(document.activeElement).toBe(actionRow(rush.key));
  });

  it('reopens a World Shop purchase at its restock from the item it restocked', async () => {
    const view = renderOccurrenceWorkbench(
      loadUnderworldWorldShopTravelDealCheckpoint(),
      'Underworld',
      'F',
      occurrenceById('golden-f-preboss-shop'),
    );
    openRoomTab('Room Timeline');
    const rows = roomRows(view, 'Underworld', 'F', 'golden-f-preboss-shop');
    const refill = rows.find((row) => row.sourceFamily?.kind === 'shopTravelDealRefill')!;
    const purchase = rows.find((row) => row.key === refill.madeBy?.rowKey)!;
    expect(refill.madeBy?.stage).toBe('restock');
    await view.user.click(madeByChip(refill.key, purchase.shownLabel ?? purchase.label));
    const picker = await screen.findByRole('dialog', {
      name: purchase.shownLabel ?? purchase.label,
    });
    // The restock step alone, the restocked item its default.
    expect(picker.textContent).toContain('Restock');
    await waitFor(() =>
      expect(picker.querySelector('[role="option"][data-selected-value="true"]')).not.toBeNull(),
    );
  });
});
