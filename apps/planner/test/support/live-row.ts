import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { expect } from 'vitest';

/** The Room Timeline's live row, where the room's live things are taken. */
export function liveRow(container: ParentNode = document): HTMLElement {
  const row = container.querySelector<HTMLElement>('.timeline-live-row');
  if (row === null) throw new Error('No live row');
  return row;
}

/** A live thing's chip by its name. */
export function liveChip(name: string | RegExp, container?: ParentNode): HTMLElement {
  return within(liveRow(container)).getByRole('button', { name });
}

/**
 * Takes a live thing as the author does: its chip opens its verb picker, the verb is chosen, then
 * any value its next step lists.
 */
export async function takeLive(
  user: UserEvent,
  thing: string | RegExp,
  verb: string | RegExp,
  value?: string | RegExp,
): Promise<void> {
  await user.click(await waitFor(() => liveChip(thing)));
  await user.click(await screen.findByRole('option', { name: verb }));
  if (value !== undefined) await user.click(await screen.findByRole('option', { name: value }));
}

/**
 * Takes a thing through the `+` above the row the walk stopped at, the last gap the Timeline
 * offers, where a walk stopped by anything but an unplaced required item shows no live row.
 */
export async function takeAtStop(
  user: UserEvent,
  thing: string | RegExp,
  verb: string | RegExp,
): Promise<void> {
  const controls = [...document.querySelectorAll<HTMLElement>('.timeline-gap-control')];
  const last = controls.reduce<HTMLElement | undefined>(
    (latest, control) =>
      latest === undefined || Number(control.dataset.liveGap) > Number(latest.dataset.liveGap)
        ? control
        : latest,
    undefined,
  );
  if (last === undefined) throw new Error('No Timeline gap');
  await user.click(last);
  const menu = await screen.findByRole('dialog', { name: 'Insert here' });
  await user.click(within(menu).getByRole('button', { name: thing }));
  await user.click(await screen.findByRole('option', { name: verb }));
}

/** The open picker's own list as read, without a map mark's sentence over it. */
export function stepText(picker: HTMLElement): string {
  const list = picker.cloneNode(true) as HTMLElement;
  list.querySelector('.verb-picker-sentence')?.remove();
  return list.textContent ?? '';
}

/** The sentence over a map mark's open picker, where it shows one. */
export function stepSentence(): string | undefined {
  return document.querySelector('.verb-picker-sentence')?.textContent ?? undefined;
}

/**
 * Takes each step the open verb picker continues with at its selected value, the default the
 * verb's edit settles, until the picker closes; returns what each step's list showed, and with
 * `sentences`, the sentence over each.
 */
export async function takeStepDefaults(
  user: UserEvent,
  sentences?: (string | undefined)[],
): Promise<string[]> {
  const steps: string[] = [];
  for (;;) {
    const picker = document.querySelector<HTMLElement>('.contextual-picker-popover');
    if (picker === null) return steps;
    steps.push(stepText(picker));
    sentences?.push(stepSentence());
    const selected = await waitFor(() => {
      const option = picker.querySelector<HTMLElement>(
        '[role="option"][data-selected-value="true"]',
      );
      expect(option).not.toBeNull();
      return option!;
    });
    await user.click(selected);
  }
}

/** Picks the open verb picker's first open item: a step that asks has nothing selected. */
export async function takeFirstStepItem(user: UserEvent): Promise<string> {
  const picker = await waitFor(() => {
    const open = document.querySelector<HTMLElement>('.contextual-picker-popover');
    expect(open).not.toBeNull();
    return open!;
  });
  expect(picker.querySelector('[role="option"][data-selected-value="true"]')).toBeNull();
  const first = await waitFor(() => {
    const option = picker.querySelector<HTMLElement>('[role="option"]:not([aria-disabled="true"])');
    expect(option).not.toBeNull();
    return option!;
  });
  const label = picker.textContent ?? '';
  await user.click(first);
  return label;
}

/**
 * Saves the dialog a staged verb opened on the value it opened with, taking the verb; a drawn
 * offer screen opens with no row picked, so its first row is picked first.
 */
export async function saveStaged(user: UserEvent): Promise<void> {
  const dialog = await screen.findByRole('dialog');
  await pickFirstOfferRow(user, dialog);
  await user.click(within(dialog).getByRole('button', { name: /^Save/ }));
}

/**
 * Picks a drawn offer screen's first row that Save takes as is, when the dialog opened with
 * none picked; a row whose outcome still asks for a choice, such as a target, is passed over.
 */
export async function pickFirstOfferRow(user: UserEvent, dialog: HTMLElement): Promise<void> {
  const rows = within(dialog).queryAllByRole('radio', { name: 'Selected' }) as HTMLInputElement[];
  if (rows.length === 0 || rows.some((row) => row.checked)) return;
  const save = within(dialog).getByRole('button', { name: /^Save/ }) as HTMLButtonElement;
  for (const row of rows) {
    await user.click(row);
    try {
      await waitFor(() => expect(save.disabled).toBe(false), { timeout: 1000 });
      return;
    } catch {
      // This row's outcome is unfinished; try the next.
    }
  }
}

/** The open verb picker's options by name, the selected one marked with a check. */
export function pickerOptions(): string[] {
  return screen.getAllByRole('option').map((option) => {
    // An option shown as its verb and a picture is named in full.
    const name =
      option.getAttribute('aria-label') ??
      option.querySelector('.contextual-picker-item-label')?.textContent ??
      '';
    return option.getAttribute('data-selected-value') === 'true' ? `✓${name}` : name;
  });
}

/**
 * Takes a Mystery Box as the author does: the verb, then a god (the first open one unless named),
 * then saves that god's boon offer as it opens. Returns the god taken.
 */
export async function takeMysteryBox(
  user: UserEvent,
  thing: string | RegExp,
  verb: string | RegExp,
  god?: string,
): Promise<string> {
  await user.click(await waitFor(() => liveChip(thing)));
  await user.click(await screen.findByRole('option', { name: verb }));
  await screen.findByText('God');
  const option =
    god === undefined
      ? screen
          .getAllByRole('option')
          .find((candidate) => candidate.getAttribute('aria-disabled') !== 'true')
      : screen.getByRole('option', { name: god });
  if (option === undefined) throw new Error('The Mystery Box has no open god');
  const taken = option.querySelector('.contextual-picker-item-label')?.textContent ?? '';
  await user.click(option);
  // The god's offer opens once its stage is read, after the picker closes.
  const save = await screen.findByRole('button', { name: /^Save/ });
  await pickFirstOfferRow(user, await screen.findByRole('dialog'));
  await user.click(save);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  return taken;
}

/**
 * Changes a placed Mystery Box's god as the author does: its god chip opens the row's verb menu
 * at its god, the god (the first open one unless named) is chosen, and that god's boon offer is
 * saved as it opens.
 */
export async function changeMysteryGod(
  user: UserEvent,
  row: HTMLElement,
  god?: string,
): Promise<void> {
  await user.click(within(row).getByRole('button', { name: /^Mystery Boon god/ }));
  await screen.findByText('God');
  const option =
    god === undefined
      ? screen
          .getAllByRole('option')
          .find(
            (candidate) =>
              candidate.getAttribute('aria-disabled') !== 'true' &&
              candidate.getAttribute('data-selected-value') !== 'true',
          )
      : screen.getByRole('option', { name: god });
  if (option === undefined) throw new Error('The Mystery Box has no other open god');
  await user.click(option);
  const save = await screen.findByRole('button', { name: /^Save/ });
  await pickFirstOfferRow(user, await screen.findByRole('dialog'));
  await user.click(save);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

/**
 * Takes each remaining step of the open picker at its selected default, or its first open item
 * where the step asks, until the picker closes; returns what each step showed.
 */
export async function takeRemainingSteps(user: UserEvent): Promise<string[]> {
  const steps: string[] = [];
  for (;;) {
    const picker = document.querySelector<HTMLElement>('.contextual-picker-popover');
    if (picker === null) return steps;
    const option = await waitFor(() => {
      const shown =
        picker.querySelector<HTMLElement>(
          '[role="option"][data-selected-value="true"]:not([aria-disabled="true"])',
        ) ?? picker.querySelector<HTMLElement>('[role="option"]:not([aria-disabled="true"])');
      expect(shown).not.toBeNull();
      return shown!;
    });
    steps.push(picker.textContent ?? '');
    await user.click(option);
  }
}
