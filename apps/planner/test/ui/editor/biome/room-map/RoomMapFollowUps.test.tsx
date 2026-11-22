// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteAddress,
  type OccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import {
  loadUnderworldFGCheckpoint,
  loadUnderworldFGHICheckpoint,
  loadUnderworldFStygianWellCheckpoint,
  loadUnderworldTwistScyllaCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { createGoldenFGHIProject, goldenFBiome } from '@run-planner/test-fixtures/underworld';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { authoredProjectUndoRequested } from '@planner/state/projectWorkspaceSlice';
import { renderWorkspace } from '@planner-test/support/biome-workbench';
import { withoutRoomActionOrder } from '@planner-test/support/gallery/galleryCase';
import {
  liveChip,
  saveStaged,
  takeFirstStepItem,
  takeStepDefaults,
} from '@planner-test/support/live-row';
import { queryTimelineRow } from '@planner-test/support/timeline-rows';

afterEach(() => cleanup());

const postboss = createOccurrenceId('golden-f-preboss-shop:postboss');
const switchRoom = createOccurrenceId('golden-f-b5-e1');

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const caption = () => screen.getByRole('slider', { name: 'Moment' }).getAttribute('aria-valuetext');

/** The F Postboss with the screen-reroll card held, so its Well and Pool can reroll. */
function withScreenRerolls(): ProjectDocument {
  const held = applyProjectCommand(loadUnderworldFStygianWellCheckpoint(), catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: createRouteAddress('Underworld'),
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
    arcanaKeys: ['ScreenReroll', 'StartingGold', 'HealthRegen', 'BonusDodge', 'TradeOff'],
  });
}

/** The published plan and the number of edits in history. */
function history(view: ReturnType<typeof renderWorkspace>) {
  const state = view.application.store.getState().projectWorkspace.history!;
  return { present: state.present, edits: state.past.length };
}

/** Opens the room's Timeline in the biome workspace, at the room as it stands now. */
async function openRoom(project: ProjectDocument, room: OccurrenceId, biomeKey = 'F') {
  const view = renderWorkspace(project, 'Underworld', biomeKey);
  act(() => {
    view.application.store.dispatch(
      semanticOwnerFocused(
        createOccurrenceAddress(createBiomeAddress('Underworld', biomeKey), room),
      ),
    );
  });
  await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
  expect(caption()).toBe('Now');
  return view;
}

/** The decision is one edit, nothing opens afterwards, and one Undo takes it back whole. */
async function expectOneEdit(
  view: ReturnType<typeof renderWorkspace>,
  before: ReturnType<typeof history>,
): Promise<void> {
  await waitFor(() => expect(history(view).edits).toBe(before.edits + 1));
  expect(document.querySelector('.contextual-picker-popover')).toBeNull();
  // Nothing opens afterwards, on the map or on the Timeline.
  const timeline = screen.getByRole('region', { name: 'Room Timeline' });
  for (const surface of [map(), timeline])
    expect(surface.querySelector('[aria-expanded="true"]')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
  await waitFor(() => expect(history(view).present).toBe(before.present));
}

/** Takes a verb from a map thing's spot and each step it continues with, at its default. */
async function takeOnMap(
  project: ProjectDocument,
  room: OccurrenceId,
  thing: string,
  verb: string,
): Promise<string[]> {
  const view = await openRoom(project, room);
  const before = history(view);
  await view.user.click(within(map()).getByRole('button', { name: thing }));
  await view.user.click(screen.getByRole('option', { name: verb }));
  const sentences: (string | undefined)[] = [];
  const steps = await takeStepDefaults(view.user, sentences);
  // Each step spells out the decision from its verb, its own stage a blank.
  for (const sentence of sentences) {
    expect(sentence?.startsWith(verb)).toBe(true);
    expect(sentence).toContain(': ▢');
  }
  const timeline = screen.getByRole('region', { name: 'Room Timeline' });
  expect(timeline.contains(document.activeElement)).toBe(false);
  await expectOneEdit(view, before);
  return steps;
}

/** Takes a verb from the Timeline's live row and each step it continues with, at its default. */
async function takeOnTimeline(
  project: ProjectDocument,
  room: OccurrenceId,
  thing: string | RegExp,
  verb: string,
): Promise<string[]> {
  const view = await openRoom(project, room);
  const before = history(view);
  await view.user.click(await waitFor(() => liveChip(thing)));
  await view.user.click(await screen.findByRole('option', { name: verb }));
  const steps = await takeStepDefaults(view.user);
  await expectOneEdit(view, before);
  return steps;
}

describe('a follow-up as a step of its verb', () => {
  it('takes a Well reroll with its restocked list, on the map and on the Timeline', async () => {
    // The Well restocks only the slot its reroll offers here.
    const steps = await takeOnMap(withScreenRerolls(), postboss, 'Stygian Well', 'Reroll');
    expect(steps).toHaveLength(1);
    cleanup();
    expect(await takeOnTimeline(withScreenRerolls(), postboss, 'Stygian Well', 'Reroll')).toEqual(
      steps,
    );
  });

  it('fills in a map mark’s sentence as each of a Pool reroll’s slots is picked', async () => {
    const view = await openRoom(withScreenRerolls(), postboss);
    await view.user.click(within(map()).getByRole('button', { name: 'Pool of Purging' }));
    await view.user.click(screen.getByRole('option', { name: 'Reroll' }));
    const sentences: (string | undefined)[] = [];
    await takeStepDefaults(view.user, sentences);
    expect(sentences).toHaveLength(3);
    // The staged list names its slots, the later ones following the blank.
    expect(sentences[0]).toBe('Reroll → Offer 1: ▢ → Offer 2 → Offer 3');
    expect(sentences[1]).toMatch(/^Reroll → Offer 1: [^▢]+ → Offer 2: ▢ → Offer 3$/);
    expect(sentences[2]).toMatch(/^Reroll → Offer 1: [^▢]+ → Offer 2: [^▢]+ → Offer 3: ▢$/);
    // On the Timeline the row is the sentence: no header.
    cleanup();
    const onTimeline = await openRoom(withScreenRerolls(), postboss);
    await onTimeline.user.click(await waitFor(() => liveChip('Pool of Purging')));
    await onTimeline.user.click(await screen.findByRole('option', { name: 'Reroll' }));
    const plain: (string | undefined)[] = [];
    await takeStepDefaults(onTimeline.user, plain);
    expect(plain.every((sentence) => sentence === undefined)).toBe(true);
  });

  it('draws a live Pool reroll as its row, its restocked slots pending under the picker', async () => {
    const view = await openRoom(withScreenRerolls(), postboss);
    const before = history(view);
    const drawn = () => document.querySelector<HTMLElement>('.timeline-row-pending');
    const asked = () =>
      document.querySelector<HTMLElement>('.contextual-picker-popover')?.dataset.rowField;
    await view.user.click(await waitFor(() => liveChip('Pool of Purging')));
    await view.user.click(await screen.findByRole('option', { name: 'Reroll' }));
    // The reroll's own row, read on the staged edit: each slot its drawn item, the first asked.
    await waitFor(() => expect(asked()).toBe('slot:0'));
    const slots = () =>
      [...drawn()!.querySelectorAll<HTMLElement>('[data-row-field^="slot:"]')].map(
        (slot) => slot.dataset.rowField,
      );
    expect(slots()).toEqual(['slot:0', 'slot:1', 'slot:2']);
    expect(drawn()!.querySelector<HTMLElement>('[data-row-field="slot:0"]')!.dataset.current).toBe(
      '',
    );
    const second = screen
      .getAllByRole('option')
      .find((option) => option.getAttribute('data-selected-value') !== 'true')!;
    const picked = second.querySelector('.contextual-picker-item-label')!.textContent!;
    await view.user.click(second);
    // The pick is staged on the same row, and the picker moves to the next slot.
    await waitFor(() => expect(asked()).toBe('slot:1'));
    expect(
      drawn()!.querySelector<HTMLElement>('[data-row-field="slot:0"] [data-hint]')?.dataset.hint,
    ).toBe(picked);
    expect(history(view)).toEqual(before);
    await takeStepDefaults(view.user);
    await waitFor(() => expect(history(view).edits).toBe(before.edits + 1));
    expect(drawn()).toBeNull();
  });

  it('takes a Pool reroll with its restocked list, on the map and on the Timeline', async () => {
    // One step per restocked slot.
    const steps = await takeOnMap(withScreenRerolls(), postboss, 'Pool of Purging', 'Reroll');
    expect(steps).toHaveLength(3);
    cleanup();
    expect(
      await takeOnTimeline(withScreenRerolls(), postboss, 'Pool of Purging', 'Reroll'),
    ).toEqual(steps);
  });
});

describe('a purchase’s or press’s result as a step of its verb', () => {
  /** The F Postboss taken back to its first two rows, its Fateful Twist still unbought. */
  const twistUnbought = () =>
    withoutRoomActionOrder(loadUnderworldTwistScyllaCheckpoint(), 'F', postboss, 2);
  /** Golden F with an Unseen Sigil switch observed in its fifth room. */
  const withSwitch = () =>
    applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceChallengeSwitch',
      occurrence: createOccurrenceAddress(goldenFBiome, switchRoom),
      variantKey: 'PerfectClearChallengeSwitch_Pom',
    });

  it('buys a Fateful Twist with its rolled item, on the map and on the Timeline', async () => {
    const steps = await takeOnMap(twistUnbought(), postboss, 'Stygian Well', 'Buy Fateful Twist');
    expect(steps).toHaveLength(1);
    cleanup();
    expect(
      await takeOnTimeline(twistUnbought(), postboss, 'Stygian Well', 'Buy Fateful Twist'),
    ).toEqual(steps);
  });

  it("presses a switch with its fight's outcome asked, on the map and on the Timeline", async () => {
    // How the fight ended is asked: its step selects nothing, and the answer is one edit.
    const onMap = await openRoom(withSwitch(), switchRoom);
    const beforeMap = history(onMap);
    await onMap.user.click(within(map()).getByRole('button', { name: 'Unseen Sigil' }));
    await onMap.user.click(screen.getByRole('option', { name: 'Press Unseen Sigil' }));
    expect(await takeFirstStepItem(onMap.user)).toContain('Outcome');
    await expectOneEdit(onMap, beforeMap);
    cleanup();
    const onTimeline = await openRoom(withSwitch(), switchRoom);
    const beforeTimeline = history(onTimeline);
    await onTimeline.user.click(await waitFor(() => liveChip('Unseen Sigil')));
    await onTimeline.user.click(await screen.findByRole('option', { name: 'Press Unseen Sigil' }));
    expect(await takeFirstStepItem(onTimeline.user)).toContain('Outcome');
    await expectOneEdit(onTimeline, beforeTimeline);
  });
});

describe('the item Travel Deal restocks, its own decision after the purchase', () => {
  const shop = createOccurrenceId('golden-f-preboss-shop');
  /** The F World Shop with nothing bought yet: its first purchase restocks with Travel Deal. */
  const unbought = () =>
    withoutRoomActionOrder(loadUnderworldWorldShopTravelDealCheckpoint(), 'F', shop);
  const restockLine = () =>
    within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('listitem', {
      name: 'Restock',
    });

  it('buys an item as its whole edit, on the map and on the Timeline', async () => {
    const onMap = await openRoom(unbought(), shop);
    const beforeMap = history(onMap);
    await onMap.user.click(within(map()).getByRole('button', { name: 'Max Health' }));
    await onMap.user.click(screen.getByRole('option', { name: 'Buy Max Health' }));
    await expectOneEdit(onMap, beforeMap);
    cleanup();
    const onTimeline = await openRoom(unbought(), shop);
    const beforeTimeline = history(onTimeline);
    await onTimeline.user.click(await waitFor(() => liveChip('World Shop')));
    await onTimeline.user.click(await screen.findByRole('option', { name: 'Buy Max Health' }));
    await expectOneEdit(onTimeline, beforeTimeline);
  });

  it('ends a boon’s purchase at its offer: nothing opens after its Save', async () => {
    const view = await openRoom(unbought(), shop);
    const before = history(view);
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    await view.user.click(await screen.findByRole('option', { name: 'Buy Apollo' }));
    await saveStaged(view.user);
    await expectOneEdit(view, before);
  });

  it('sets the restocked item from its Restock line, and from the restocked slot’s mark', async () => {
    const view = await openRoom(unbought(), shop);
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    await view.user.click(await screen.findByRole('option', { name: 'Buy Max Health' }));
    await waitFor(() => expect(restockLine()).toBeTruthy());
    expect(within(restockLine()).getByRole('button', { name: 'Travel Deal Item' })).toBeTruthy();
    // On the map the restocked slot's mark opens it beside its own verbs.
    const before = history(view);
    await view.user.click(within(map()).getByRole('button', { name: /Travel Deal$/ }));
    await view.user.click(await screen.findByRole('button', { name: 'Restock' }));
    const picker = await waitFor(() => {
      const open = document.querySelector<HTMLElement>('.contextual-picker-popover');
      expect(open?.textContent).toContain('Restock');
      return open!;
    });
    // The item as it stands is marked; another is its own edit.
    await waitFor(() =>
      expect(picker.querySelector('[role="option"][data-selected-value="true"]')).not.toBeNull(),
    );
    const was = within(restockLine())
      .getByRole('button', { name: 'Travel Deal Item' })
      .getAttribute('data-hint');
    await view.user.click(
      picker.querySelector<HTMLElement>(
        '[role="option"]:not([aria-disabled="true"]):not([data-selected-value="true"])',
      )!,
    );
    await waitFor(() =>
      expect(
        within(restockLine())
          .getByRole('button', { name: 'Travel Deal Item' })
          .getAttribute('data-hint'),
      ).not.toBe(was),
    );
    await expectOneEdit(view, before);
  });

  it('sets the restocked item from its chip under the purchase’s moment on the rail', async () => {
    const view = await openRoom(unbought(), shop);
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    await view.user.click(await screen.findByRole('option', { name: 'Buy Max Health' }));
    await waitFor(() => expect(restockLine()).toBeTruthy());
    const rail = () => screen.getByRole('slider', { name: 'Moment' });
    const chip = () =>
      within(within(rail()).getByRole('group', { name: /Max Health/ })).getByRole('button', {
        name: 'Travel Deal Item',
      });
    const lineItem = () => within(restockLine()).getByRole('button', { name: 'Travel Deal Item' });
    const was = lineItem().getAttribute('data-hint');
    expect(chip().getAttribute('data-hint')).toBe(was);
    const before = history(view);
    await view.user.click(chip());
    const picker = await waitFor(() => {
      const open = document.querySelector<HTMLElement>('.contextual-picker-popover');
      expect(open?.querySelector('[role="option"][data-selected-value="true"]')).not.toBeNull();
      return open!;
    });
    await view.user.click(
      picker.querySelector<HTMLElement>(
        '[role="option"]:not([aria-disabled="true"]):not([data-selected-value="true"])',
      )!,
    );
    // The chip and the Timeline's Restock line edit the same restock.
    await waitFor(() => expect(lineItem().getAttribute('data-hint')).not.toBe(was));
    expect(chip().getAttribute('data-hint')).toBe(lineItem().getAttribute('data-hint'));
    await expectOneEdit(view, before);
  });
});

describe('a locked door’s fight as a step of its unlock', () => {
  const host = createOccurrenceId('golden-g-b1-e1');
  /** An Oceanus room with its second door locked, its press not yet placed. */
  const locked = () =>
    applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: createOccurrenceAddress(createBiomeAddress('Underworld', 'G'), host),
      exitKey: 'exit2',
      locked: true,
    });

  it('unlocks a door with its fight as drawn, on the map and on the Timeline', async () => {
    const onMap = await openRoom(locked(), host, 'G');
    const beforeMap = history(onMap);
    await onMap.user.click(within(map()).getByRole('button', { name: /^Door 2/ }));
    await onMap.user.click(await screen.findByRole('button', { name: 'Unlock' }));
    const mapSteps = await takeStepDefaults(onMap.user);
    expect(mapSteps).toHaveLength(1);
    expect(mapSteps[0]).toContain('As drawn');
    await expectOneEdit(onMap, beforeMap);
    cleanup();
    const onTimeline = await openRoom(locked(), host, 'G');
    const beforeTimeline = history(onTimeline);
    await onTimeline.user.click(await waitFor(() => liveChip('Locked doors')));
    await onTimeline.user.click((await screen.findAllByRole('option', { name: /^Unlock/ }))[0]!);
    expect(await takeStepDefaults(onTimeline.user)).toEqual(mapSteps);
    await expectOneEdit(onTimeline, beforeTimeline);
  });
});

describe('a locked door’s customized fight', () => {
  it('unlocks a door with its fight customized in its editor, as one edit', async () => {
    const host = createOccurrenceId('golden-g-b1-e1');
    const view = await openRoom(
      applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
        kind: 'ReplaceLockedExit',
        occurrence: createOccurrenceAddress(createBiomeAddress('Underworld', 'G'), host),
        exitKey: 'exit2',
        locked: true,
      }),
      host,
      'G',
    );
    const before = history(view);
    await view.user.click(await waitFor(() => liveChip('Locked doors')));
    await view.user.click((await screen.findAllByRole('option', { name: /^Unlock/ }))[0]!);
    await view.user.click(await screen.findByRole('option', { name: 'Customize fight' }));
    const editor = await screen.findByRole('dialog');
    // Nothing is published while the fight's editor is open; saving it as drawn takes the press.
    expect(history(view)).toEqual(before);
    await view.user.click(within(editor).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expectOneEdit(view, before);
  });
});

describe('reopening a follow-up from its mark', () => {
  it("reopens a Well reroll's restocked list from the Well at its moment", async () => {
    const view = await openRoom(withScreenRerolls(), postboss);
    await view.user.click(within(map()).getByRole('button', { name: 'Stygian Well' }));
    await view.user.click(screen.getByRole('option', { name: 'Reroll' }));
    await takeStepDefaults(view.user);
    // The map shows the reroll's moment, where the Well reopens it at its list.
    await waitFor(() => expect(caption()).toBe('After: Reroll Well'));
    const before = history(view);
    await view.user.click(within(map()).getByRole('button', { name: 'Stygian Well' }));
    // The reroll the moment's row stands as, beside another reroll the gap after it offers.
    const reroll = (await screen.findAllByRole('option', { name: 'Reroll' })).find(
      (option) => option.getAttribute('data-selected-value') === 'true',
    );
    expect(reroll).toBeDefined();
    await view.user.click(reroll!);
    expect(await takeStepDefaults(view.user)).toHaveLength(1);
    // Taking the list as it stands changes nothing.
    expect(history(view)).toEqual(before);
  });
});

describe('a pressed switch on the map', () => {
  it('draws the switch no more once pressed; its Timeline row keeps the press', async () => {
    const view = await openRoom(
      applyProjectCommand(createGoldenFGHIProject(), catalog, {
        kind: 'ReplaceChallengeSwitch',
        occurrence: createOccurrenceAddress(goldenFBiome, switchRoom),
        variantKey: 'PerfectClearChallengeSwitch_Pom',
      }),
      switchRoom,
    );
    await view.user.click(within(map()).getByRole('button', { name: 'Unseen Sigil' }));
    await view.user.click(screen.getByRole('option', { name: 'Press Unseen Sigil' }));
    await takeFirstStepItem(view.user);
    await waitFor(() => expect(caption()).toBe('After: Use Unseen Sigil'));
    expect(within(map()).queryByRole('button', { name: /^Unseen Sigil/ })).toBeNull();
    expect(within(map()).queryByRole('img', { name: /^Unseen Sigil/ })).toBeNull();
    expect(queryTimelineRow('Use Unseen Sigil')).not.toBeNull();
  });
});

describe('a dialog result as a step of its verb', () => {
  /** The F Postboss taken back to its first row, its rack not yet used. */
  const rackUnused = () => withoutRoomActionOrder(loadUnderworldFGCheckpoint(), 'F', postboss, 1);

  /** Saves the staged keepsake rack as it opens: the held keepsake stays, as one edit. */
  async function keepHeld(
    view: ReturnType<typeof renderWorkspace>,
    before: ReturnType<typeof history>,
  ) {
    const rack = await screen.findByRole('dialog', { name: 'Choose Keepsake' });
    // Nothing is published while the rack is open.
    expect(history(view)).toEqual(before);
    await view.user.click(within(rack).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expectOneEdit(view, before);
  }

  it('uses the Keepsake Rack with its keepsake, on the map and on the Timeline', async () => {
    const onMap = await openRoom(rackUnused(), postboss);
    const beforeMap = history(onMap);
    await onMap.user.click(within(map()).getByRole('button', { name: 'Keepsake Rack' }));
    await onMap.user.click(screen.getByRole('option', { name: 'Use Keepsake Rack' }));
    await keepHeld(onMap, beforeMap);
    cleanup();
    const onTimeline = await openRoom(rackUnused(), postboss);
    const beforeTimeline = history(onTimeline);
    await onTimeline.user.click(await waitFor(() => liveChip('Keepsake Rack')));
    await onTimeline.user.click(await screen.findByRole('option', { name: 'Use Keepsake Rack' }));
    await keepHeld(onTimeline, beforeTimeline);
  });
});
