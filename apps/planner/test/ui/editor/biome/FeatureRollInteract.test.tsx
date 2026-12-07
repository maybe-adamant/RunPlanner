// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import { applyProjectCommand, createOccurrenceId } from '@run-planner/engine/authored-project';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import type { PlannerApplication } from '@planner/composition/createApplication';
import { loadUnderworldFStygianWellCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { renderOccurrenceWorkbench } from '@planner-test/support/biome-workbench';
import { completionOccurrenceById, openRoomTab } from '@planner-test/support/occurrence-workbench';
import { liveChip, takeLive, takeStepDefaults } from '@planner-test/support/live-row';

afterEach(cleanup);

const postbossId = createOccurrenceId('golden-f-preboss-shop:postboss');

/** The F Postboss Well, its Boss Judgment holding the screen-reroll card unless replaced. */
function withScreenRerolls(
  arcanaKeys: readonly string[] = [
    'ScreenReroll',
    'StartingGold',
    'HealthRegen',
    'BonusDodge',
    'TradeOff',
  ],
) {
  const held = applyProjectCommand(loadUnderworldFStygianWellCheckpoint(), catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: 'Underworld' },
    arcanaKeys: ['DoorReroll'],
  });
  return applyProjectCommand(held, catalog, {
    kind: 'ReplaceJudgmentArcana',
    judgment: {
      kind: 'judgmentArcana',
      routeKey: 'Underworld',
      biomeKey: 'F',
      occurrenceId: createOccurrenceId('golden-f-preboss-shop:boss'),
      phaseKey: 'Encounter',
    },
    arcanaKeys: [...arcanaKeys],
  });
}

function postbossRoom(application: PlannerApplication) {
  return application.store
    .getState()
    .projectWorkspace.history!.present.route.biomes[0]!.topology!.occurrences.find(
      (room) => room.occurrenceId === postbossId,
    )!;
}

function roomOrder(application: PlannerApplication) {
  return postbossRoom(application).roomActions.order;
}

it('rerolls the Well from the live row', async () => {
  const view = renderOccurrenceWorkbench(
    withScreenRerolls(),
    'Underworld',
    'F',
    completionOccurrenceById(postbossId),
  );
  openRoomTab('Room Overview');
  const well = screen.getByRole('group', { name: 'Stygian Well configuration' });
  expect(within(well).queryByRole('checkbox', { name: /^Purchased/ })).toBeNull();
  openRoomTab('Room Timeline');
  // The reroll takes its restocked list as drawn.
  await takeLive(view.user, 'Stygian Well', 'Reroll');
  await takeStepDefaults(view.user);
  await waitFor(() =>
    expect(roomOrder(view.application).at(-1)).toMatchObject({ kind: 'rerollStygianWell' }),
  );
  const remove = screen.getByRole('button', { name: /^Remove Reroll Well from timeline$/ });
  expect(remove).not.toHaveProperty('disabled', true);
  // The row reads its verb, then the Well as its chip.
  const label = remove.closest('li')!.querySelector<HTMLElement>('[data-timeline-cell="label"]')!;
  const verb = within(label).getByText('Reroll');
  const chip = within(label).getByRole('img', { name: 'Well' });
  expect(verb.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('lists a Well item as its verb and picture, named in full and by its hint', async () => {
  const view = renderOccurrenceWorkbench(
    withScreenRerolls(),
    'Underworld',
    'F',
    completionOccurrenceById(postbossId),
  );
  openRoomTab('Room Timeline');
  await view.user.click(await waitFor(() => liveChip('Stygian Well')));
  const buy = (await screen.findAllByRole('option', { name: /^Buy / }))[0]!;
  const item = buy.getAttribute('aria-label')!.slice('Buy '.length);
  expect(buy.querySelector('.contextual-picker-item-label')?.textContent).toBe('Buy');
  expect(buy.querySelector('.verb-picker-rolls img')).not.toBeNull();
  expect(buy.getAttribute('data-hint')).toBe(item);
});

it('shows each Well reroll with the rerolls held and its cost, greyed once they cannot pay', async () => {
  const view = renderOccurrenceWorkbench(
    withScreenRerolls(),
    'Underworld',
    'F',
    completionOccurrenceById(postbossId),
  );
  openRoomTab('Room Timeline');
  // The k-th reroll in the room costs k: reroll while the pool pays.
  for (let cost = 1; cost <= 10; cost += 1) {
    await view.user.click(await waitFor(() => liveChip('Stygian Well')));
    const reroll = await screen.findByRole('option', { name: 'Reroll' });
    // The verb reads as its word alone; the die stands only in its spend.
    expect(reroll.querySelectorAll('img')).toEqual(reroll.querySelectorAll('.reroll-spend img'));
    expect(reroll.querySelectorAll('img')).toHaveLength(1);
    const [, held] = /^· (\d+)\(−(\d+)\)$/.exec(
      reroll.querySelector('.reroll-spend')?.textContent ?? '',
    ) ?? [undefined, undefined];
    expect(reroll.querySelector('.reroll-spend')?.textContent).toMatch(
      new RegExp(`^· \\d+\\(−${cost}\\)$`),
    );
    expect(reroll.getAttribute('aria-description')).toBe(`costs ${cost}, ${held} left`);
    if (Number(held) < cost) {
      expect(reroll.getAttribute('aria-disabled')).toBe('true');
      expect(cost).toBeGreaterThan(1);
      return;
    }
    expect(reroll.getAttribute('aria-disabled')).not.toBe('true');
    await view.user.click(reroll);
    await takeStepDefaults(view.user);
    await waitFor(() =>
      expect(
        roomOrder(view.application).filter((action) => action.kind === 'rerollStygianWell'),
      ).toHaveLength(cost),
    );
  }
  throw new Error('the pool never ran short');
});
