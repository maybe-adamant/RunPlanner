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
    expect(sentences[0]).toBe('Reroll → Slot: ▢');
    expect(sentences[1]).toMatch(/^Reroll → Slot: [^▢]+ → Slot: ▢$/);
    expect(sentences[2]).toMatch(/^Reroll → Slot: [^▢]+ → Slot: [^▢]+ → Slot: ▢$/);
    // On the Timeline the row is the sentence: no header.
    cleanup();
    const onTimeline = await openRoom(withScreenRerolls(), postboss);
    await onTimeline.user.click(await waitFor(() => liveChip('Pool of Purging')));
    await onTimeline.user.click(await screen.findByRole('option', { name: 'Reroll' }));
    const plain: (string | undefined)[] = [];
    await takeStepDefaults(onTimeline.user, plain);
    expect(plain.every((sentence) => sentence === undefined)).toBe(true);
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

  it("presses a switch with its fight's outcome, on the map and on the Timeline", async () => {
    const steps = await takeOnMap(withSwitch(), switchRoom, 'Unseen Sigil', 'Press Unseen Sigil');
    expect(steps).toHaveLength(1);
    expect(steps[0]).toContain('Outcome');
    cleanup();
    expect(
      await takeOnTimeline(withSwitch(), switchRoom, 'Unseen Sigil', 'Press Unseen Sigil'),
    ).toEqual(steps);
  });
});

describe('an asked result as a step of its verb', () => {
  const shop = createOccurrenceId('golden-f-preboss-shop');
  /** The F World Shop with nothing bought yet: its first purchase restocks with Travel Deal. */
  const unbought = () =>
    withoutRoomActionOrder(loadUnderworldWorldShopTravelDealCheckpoint(), 'F', shop);

  /** Picks the step's first item: it asks, so nothing is selected until picked. */
  async function pickAsked(
    view: ReturnType<typeof renderWorkspace>,
    before: ReturnType<typeof history>,
  ) {
    expect(await takeFirstStepItem(view.user)).toContain('Restock');
    await expectOneEdit(view, before);
  }

  it('buys a World Shop item with the item Travel Deal restocks, on the map and on the Timeline', async () => {
    const onMap = await openRoom(unbought(), shop);
    const beforeMap = history(onMap);
    await onMap.user.click(within(map()).getByRole('button', { name: 'Max Health' }));
    await onMap.user.click(screen.getByRole('option', { name: 'Buy Max Health' }));
    await pickAsked(onMap, beforeMap);
    cleanup();
    const onTimeline = await openRoom(unbought(), shop);
    const beforeTimeline = history(onTimeline);
    await onTimeline.user.click(await waitFor(() => liveChip('World Shop')));
    await onTimeline.user.click(await screen.findByRole('option', { name: 'Buy Max Health' }));
    await pickAsked(onTimeline, beforeTimeline);
  });
});

describe('a bought item’s result, then the item Travel Deal restocks', () => {
  const shop = createOccurrenceId('golden-f-preboss-shop');
  const unbought = () =>
    withoutRoomActionOrder(loadUnderworldWorldShopTravelDealCheckpoint(), 'F', shop);
  /** The open dialog's list, asked: nothing selected; picks its first open item. */
  async function pickFirstAsked(view: ReturnType<typeof renderWorkspace>, dialog: HTMLElement) {
    const first = await waitFor(() => {
      const option = dialog.querySelector<HTMLElement>(
        '[role="option"]:not([aria-disabled="true"])',
      );
      expect(option).not.toBeNull();
      return option!;
    });
    expect(dialog.querySelector('[role="option"][data-selected-value="true"]')).toBeNull();
    await view.user.click(first);
  }

  it('buys a boon with its offer, then the restocked item, as one edit and one Undo', async () => {
    const view = await openRoom(unbought(), shop);
    const before = history(view);
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    await view.user.click(await screen.findByRole('option', { name: 'Buy Apollo' }));
    // The boon's offer first, in its dialog; nothing is published by its Save.
    await saveStaged(view.user);
    const restock = await screen.findByRole('dialog', { name: 'Restock' });
    expect(history(view).edits).toBe(before.edits);
    await pickFirstAsked(view, restock);
    await expectOneEdit(view, before);
  });

  it('buys gold with the restocked item as its only step', async () => {
    const view = await openRoom(unbought(), shop);
    const before = history(view);
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    await view.user.click(await screen.findByRole('option', { name: 'Buy Max Health' }));
    expect(await takeFirstStepItem(view.user)).toContain('Restock');
    expect(screen.queryByRole('dialog', { name: 'Restock' })).toBeNull();
    await expectOneEdit(view, before);
  });

  it('reopens the purchase at its restock step from the Restock row', async () => {
    const view = await openRoom(unbought(), shop);
    await view.user.click(await waitFor(() => liveChip('World Shop')));
    await view.user.click(await screen.findByRole('option', { name: 'Buy Max Health' }));
    await takeFirstStepItem(view.user);
    const timeline = screen.getByRole('region', { name: 'Room Timeline' });
    const line = await waitFor(() => within(timeline).getByRole('listitem', { name: 'Restock' }));
    const chip = within(line).getByRole('button', { name: 'Travel Deal Item' });
    const was = chip.getAttribute('data-hint');
    const before = history(view);
    await view.user.click(chip);
    // The restock step alone, the restocked item its default.
    const picker = await waitFor(() => {
      const open = document.querySelector<HTMLElement>('.contextual-picker-popover');
      expect(open).not.toBeNull();
      return open!;
    });
    expect(picker.textContent).toContain('Restock');
    const other = await waitFor(() => {
      const option = picker.querySelector<HTMLElement>(
        '[role="option"]:not([aria-disabled="true"]):not([data-selected-value="true"])',
      );
      expect(option).not.toBeNull();
      return option!;
    });
    expect(picker.querySelector('[role="option"][data-selected-value="true"]')).not.toBeNull();
    await view.user.click(other);
    await waitFor(() =>
      expect(
        within(within(timeline).getByRole('listitem', { name: 'Restock' }))
          .getByRole('button', { name: 'Travel Deal Item' })
          .getAttribute('data-hint'),
      ).not.toBe(was),
    );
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

describe('a pressed switch reopened from its mark', () => {
  it('reopens the press at its outcome from the switch once pressed', async () => {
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
    await takeStepDefaults(view.user);
    // At the moment the press moves on to, the pressed switch's mark reopens its press.
    await view.user.click(within(map()).getByRole('button', { name: /^Unseen Sigil/ }));
    const press = screen
      .getAllByRole('option', { name: 'Press Unseen Sigil' })
      .find((option) => option.getAttribute('data-selected-value') === 'true')!;
    await view.user.click(press);
    expect(document.querySelector('.contextual-picker-popover')?.textContent).toContain('Outcome');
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
