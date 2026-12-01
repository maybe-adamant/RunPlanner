// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
} from '@run-planner/engine/authored-project';
import { loadUnderworldWorldShopTravelDealCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { renderWorkspace } from '@planner-test/support/biome-workbench';
import { withoutRoomActionOrder } from '@planner-test/support/gallery/galleryCase';
import { liveChip } from '@planner-test/support/live-row';

/** How the engine's live purchase quote answers: as it does, with nothing, or by failing. */
const quotes = vi.hoisted(() => ({ mode: 'engine' as 'engine' | 'none' | 'fail' }));

vi.mock('@run-planner/engine/simulation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@run-planner/engine/simulation')>();
  return {
    ...actual,
    livePurchaseQuoteForProjectEvaluationAssembly: (
      ...args: Parameters<typeof actual.livePurchaseQuoteForProjectEvaluationAssembly>
    ) => {
      if (quotes.mode === 'none') return undefined;
      if (quotes.mode === 'fail') throw new actual.GoldLedgerContractError('no price context');
      return actual.livePurchaseQuoteForProjectEvaluationAssembly(...args);
    },
  };
});

afterEach(() => {
  cleanup();
  quotes.mode = 'engine';
});

const shop = createOccurrenceId('golden-f-preboss-shop');

/** The F World Shop with nothing bought yet, on its Room Timeline. */
async function openShop() {
  const view = renderWorkspace(
    withoutRoomActionOrder(loadUnderworldWorldShopTravelDealCheckpoint(), 'F', shop),
    'Underworld',
    'F',
  );
  act(() => {
    view.application.store.dispatch(
      semanticOwnerFocused(createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), shop)),
    );
  });
  await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
  return view;
}

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;

const edits = (view: Awaited<ReturnType<typeof openShop>>) =>
  view.application.store.getState().projectWorkspace.history!.past.length;

describe('a purchase’s price before it is made', () => {
  it('shows on the live row’s purchase options and the item’s map mark', async () => {
    const view = await openShop();
    const mark = within(map()).getByRole('button', { name: 'Max Health' });
    expect(mark.querySelector('.purchase-cost-price')?.textContent).toMatch(/\d/);
    expect(mark.querySelector('.purchase-affordability')?.textContent).toMatch(/%/);
    expect(mark.getAttribute('aria-description')).toMatch(/gold, .+% chance to afford$/);
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    const option = await screen.findByRole('option', { name: 'Buy Max Health' });
    expect(option.querySelector('.purchase-cost-price')?.textContent).toBe(
      mark.querySelector('.purchase-cost-price')?.textContent,
    );
    const chance = option.querySelector<HTMLElement>('.purchase-affordability');
    expect(chance?.textContent).toBe(mark.querySelector('.purchase-affordability')?.textContent);
    expect(chance?.dataset.hint).toMatch(/ gold before this purchase$/);
    expect(option.getAttribute('aria-description')).toBe(mark.getAttribute('aria-description'));
  });

  it.each([
    ['nothing', 'none'],
    ['an error', 'fail'],
  ] as const)(
    'shows no price where the quote gives %s, and the purchase still applies',
    async (_, mode) => {
      quotes.mode = mode;
      const view = await openShop();
      expect(
        within(map()).getByRole('button', { name: 'Max Health' }).querySelector('.purchase-cost'),
      ).toBeNull();
      await view.user.click(await waitFor(() => liveChip('World Shop')));
      const option = await screen.findByRole('option', { name: 'Buy Max Health' });
      expect(option.querySelector('.purchase-cost')).toBeNull();
      const before = edits(view);
      await view.user.click(option);
      expect(edits(view)).toBe(before + 1);
    },
  );
});
