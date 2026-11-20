// @vitest-environment jsdom

import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { WorkspaceOccurrenceWorkbenchNode } from '@planner/projections/structured-workspace';
import { loadSurfaceShrineTravelDealCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadNemesisPomSeaStarCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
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

describe('a created pickup’s made-by link', () => {
  it('leads a Sea Star copy to the collect it copies, and that Pom to Nemesis', async () => {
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
    const link = within(actionRow(copy.key)).getByRole('button', {
      name: `Made by ${original.label}`,
    });
    await view.user.click(link);
    expect(document.activeElement).toBe(actionRow(original.key));
  });

  it('leads a rushed delivery and the Travel Deal item to the rush that made them', () => {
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
    expect(rows.filter((row) => row.madeBy !== undefined)).toHaveLength(2);
    expect(
      screen.getAllByRole('button', { name: `Made by ${rush.shownLabel ?? rush.label}` }),
    ).toHaveLength(2);
  });
});
