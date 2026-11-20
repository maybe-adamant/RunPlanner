/** Finds, focuses and opens a room action's Timeline row from a control beside it. */

export function actionRowElement(from: HTMLElement, actionKey: string): HTMLElement | null {
  return (
    from
      .closest('.room-actions-workbench')
      ?.querySelector<HTMLElement>(`[data-room-action-key="${CSS.escape(actionKey)}"]`) ?? null
  );
}

/** Brings an action's Timeline row into view and focuses it. */
export function focusActionRow(row: HTMLElement): void {
  row.focus({ preventScroll: true });
  row.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
}

const enabled = (control: HTMLElement) =>
  !control.matches(':disabled') && control.getAttribute('aria-disabled') !== 'true';

/**
 * Opens a placed press's drawn reward within a scope: a picker opens, a toggle takes focus; with
 * `open` false the control only takes focus. False when the row shows no enabled control for it.
 */
export function openRowChoice(
  scope: ParentNode,
  rowKey: string,
  choice: 'rerollResult',
  reveal: HTMLElement,
  open = true,
): boolean {
  const holder = scope.querySelector<HTMLElement>(
    `[data-row-choice-for="${CSS.escape(rowKey)}"][data-row-choice="${CSS.escape(choice)}"]`,
  );
  const control = [...(holder?.querySelectorAll<HTMLElement>('button') ?? [])].find(enabled);
  if (control === undefined) return false;
  control.focus({ preventScroll: true });
  reveal.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  if (open && !control.hasAttribute('aria-pressed')) control.click();
  return true;
}
