// @vitest-environment jsdom

import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { WorkspaceOccurrenceWorkbenchNode } from '@planner/projections/structured-workspace';
import {
  loadSurfaceNQuickBuckCheckpoint,
  loadSurfaceShrineTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/surface';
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

/**
 * The created pickup's own chip on its row: it hints the source that made the pickup, or nothing
 * where its creator's action made it itself.
 */
const madeByChip = (rowKey: string, source: string | null): HTMLElement => {
  const chip = actionRow(rowKey).querySelector<HTMLElement>('.timeline-made-by');
  expect(chip?.getAttribute('data-hint')).toBe(source === null ? null : `Made by ${source}`);
  return chip!;
};

describe('a created pickup’s made-by chip', () => {
  it('names the trait that made a pickup and leads to the row whose pick holds it', async () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceNQuickBuckCheckpoint(),
      'Surface',
      'N',
      occurrenceById('surface-n-opening'),
    );
    openRoomTab('Room Timeline');
    const rows = roomRows(view, 'Surface', 'N', 'surface-n-opening');
    const gold = rows.find((row) => row.sourceFamily?.kind === 'trait' && !row.stale)!;
    const hermes = rows.find((row) => row.key === gold.madeBy?.rowKey)!;
    expect(gold.madeBy?.source).toBe('Quick Buck');
    await view.user.click(madeByChip(gold.key, 'Quick Buck'));
    expect(document.activeElement).toBe(actionRow(hermes.key));
  });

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
    await view.user.click(madeByChip(copy.key, 'Sea Star'));
    const picker = await screen.findByRole('dialog', { name: original.label });
    expect(within(picker).getByRole('option', { name: /\+ Sea Star/ })).toBeTruthy();
    await view.user.keyboard('{Escape}');
    // Talking to Nemesis made her Pom itself: no hint, and its chip focuses her row.
    await view.user.click(madeByChip(original.key, null));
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
    // The rush made both itself: neither chip hints.
    await view.user.click(madeByChip(delivery.key, null));
    expect(document.activeElement).toBe(actionRow(rush.key));
    (document.body as HTMLElement).focus();
    await view.user.click(madeByChip(refill.key, null));
    expect(document.activeElement).toBe(actionRow(rush.key));
  });

  it('leads a World Shop restocked item to the purchase whose Restock line sets it', async () => {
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
    expect(purchase.travelDealLine?.kind).toBe('worldShop');
    // The restock is its own decision, no step of the purchase: the chip focuses its row.
    expect(refill.madeBy?.stage).toBeUndefined();
    await view.user.click(madeByChip(refill.key, null));
    expect(document.activeElement).toBe(actionRow(purchase.key));
  });
});
