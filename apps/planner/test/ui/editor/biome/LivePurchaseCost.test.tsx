// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createShopOfferAddress,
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

/** Steps the map's moment rail until its caption names the wanted moment. */
async function selectMoment(view: Awaited<ReturnType<typeof openShop>>, wanted: string) {
  const strip = screen.getByRole('slider', { name: 'Moment' });
  strip.focus();
  for (let step = 0; step < 40; step += 1) {
    if (strip.getAttribute('aria-valuetext') === wanted) return;
    await view.user.keyboard('{ArrowRight}');
  }
  throw new Error(`no moment ${wanted}`);
}

/** A picker option's price and chance as shown. */
const shownCost = (option: HTMLElement) => ({
  price: option.querySelector('.purchase-cost-price')?.textContent,
  chance: option.querySelector('.purchase-affordability')?.textContent,
});

describe('a purchase’s price before it is made', () => {
  it('shows on the live row’s purchase options and in its map mark’s picker, never on the mark', async () => {
    const view = await openShop();
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    const option = await screen.findByRole('option', { name: 'Buy Max Health' });
    const cost = shownCost(option);
    expect(cost.price).toMatch(/\d/);
    expect(cost.chance).toMatch(/%/);
    const chance = option.querySelector<HTMLElement>('.purchase-affordability');
    expect(chance?.dataset.hint).toMatch(/ gold before this purchase$/);
    expect(option.getAttribute('aria-description')).toMatch(/ gold, .+% chance to afford$/);
    await view.user.keyboard('{Escape}');
    const mark = within(map()).getByRole('button', { name: 'Max Health' });
    expect(mark.querySelector('.purchase-cost')).toBeNull();
    await view.user.click(mark);
    const fromMark = within(await screen.findByRole('dialog', { name: 'Max Health' })).getByRole(
      'option',
      { name: 'Buy Max Health' },
    );
    expect(shownCost(fromMark)).toEqual(cost);
  });

  it('prices a Mystery Boon on the live row before its god is chosen', async () => {
    const f = createBiomeAddress('Underworld', 'F');
    const project = applyProjectCommand(loadUnderworldWorldShopTravelDealCheckpoint(), catalog, {
      kind: 'ReplaceShopOfferOption',
      offer: createShopOfferAddress(f, shop, 'Boon'),
      value: { optionKey: 'BlindBoxLoot', offer: { rewardType: 'BlindBoxLoot' } },
    });
    const view = renderWorkspace(withoutRoomActionOrder(project, 'F', shop), 'Underworld', 'F');
    act(() => {
      view.application.store.dispatch(semanticOwnerFocused(createOccurrenceAddress(f, shop)));
    });
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    const option = await screen.findByRole('option', { name: 'Buy Mystery Boon' });
    expect(shownCost(option).price).toMatch(/\d/);
    expect(shownCost(option).chance).toMatch(/%/);
  });

  it('prices a map mark’s picker at an earlier moment’s gap', async () => {
    const view = renderWorkspace(loadUnderworldWorldShopTravelDealCheckpoint(), 'Underworld', 'F');
    act(() => {
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), shop)),
      );
    });
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await selectMoment(view, 'After: Buy Max Health');
    const mark = within(map()).getByRole('button', { name: 'Apollo' });
    expect(mark.querySelector('.purchase-cost')).toBeNull();
    await view.user.click(mark);
    const option = within(await screen.findByRole('dialog', { name: 'Apollo' })).getByRole(
      'option',
      { name: 'Buy Apollo' },
    );
    expect(shownCost(option).price).toMatch(/\d/);
    expect(shownCost(option).chance).toMatch(/%/);
  });

  it.each([
    ['nothing', 'none'],
    ['an error', 'fail'],
  ] as const)(
    'shows no price where the quote gives %s, and the purchase still applies',
    async (_, mode) => {
      quotes.mode = mode;
      const view = await openShop();
      await view.user.click(await waitFor(() => liveChip('World Shop')));
      const option = await screen.findByRole('option', { name: 'Buy Max Health' });
      expect(option.querySelector('.purchase-cost')).toBeNull();
      const before = edits(view);
      await view.user.click(option);
      expect(edits(view)).toBe(before + 1);
    },
  );
});
