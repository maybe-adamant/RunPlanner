import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import type {
  WorkspaceScreenRerollLock,
  WorkspaceScreenRerolls,
} from '@planner/projections/structured-workspace';
import { hintProps } from '@planner/ui/controls/hint';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import { screenTabLabel } from '@planner/projections/rewards/screenRerollTabs';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { useGrowOnlyHeight } from './useGrowOnlyHeight';
import { RerollSpend } from './RerollSpend';
import { rerollSpendDescription } from './rerollSpendDescription';

/** Why the reroll is refused, where its numbers do not already say it. */
function lockHint(lock: WorkspaceScreenRerollLock): string | undefined {
  switch (lock) {
    case 'unreached':
      return candidateWaitingHint;
    case 'notEnabled':
      return 'Rerolls are not enabled.';
    case 'poolEmpty':
    case 'poolShort':
      return undefined;
  }
}

/**
 * One tab per screen of a rerolled single-pick screen, oldest first; the last
 * tab is the final screen with the pick. Rerolling keeps the current rows on
 * their tab and opens a new last tab holding a copy of them and the pick.
 */
export function ScreenRerollTabs({
  active,
  children,
  earlierCount,
  edit,
  idPrefix,
  marked,
  onRemove,
  onReroll,
  onSelect,
  rerolls,
}: {
  /** The open tab: an earlier screen's index, or `earlierCount` for the final screen. */
  readonly active: number;
  readonly children: ReactNode;
  readonly earlierCount: number;
  /** The open earlier screen's read-only switch; absent on the final or a blank screen. */
  readonly edit?: { readonly pressed: boolean; readonly onToggle: () => void };
  readonly idPrefix: string;
  /** Tabs whose screen carries findings. */
  readonly marked: ReadonlySet<number | 'final'>;
  readonly onRemove: () => void;
  readonly onReroll: () => void;
  readonly onSelect: (index: number) => void;
  readonly rerolls: WorkspaceScreenRerolls;
}) {
  const tabList = useRef<HTMLDivElement>(null);
  // Switching screens never shrinks the dialog: the panel keeps the tallest screen's height.
  const [holdFrame, measureContent] = useGrowOnlyHeight(active);
  const count = earlierCount + 1;
  const atMax = earlierCount >= rerolls.maxCount;
  const hint = atMax ? lockHint(rerolls.lockAtMax) : undefined;
  const held = rerolls.held?.(earlierCount);
  const spend = {
    cost: rerolls.nextCost(earlierCount),
    ...(held === undefined ? {} : { held }),
  };
  const focusTab = (index: number): void => {
    onSelect(index);
    tabList.current
      ?.querySelector<HTMLButtonElement>(`[data-screen-tab="${index}"]`)
      ?.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const next =
      event.key === 'ArrowRight'
        ? (active + 1) % count
        : event.key === 'ArrowLeft'
          ? (active + count - 1) % count
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? count - 1
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    focusTab(next);
  };
  return (
    <div className="screen-reroll-tabs">
      <div className="screen-reroll-tab-row">
        <div
          aria-label="Screens"
          className="room-workbench-tabs"
          onKeyDown={onKeyDown}
          ref={tabList}
          role="tablist"
        >
          {Array.from({ length: count }, (_, index) => {
            const final = index === earlierCount;
            const hasFindings = marked.has(final ? 'final' : index);
            return (
              <button
                aria-controls={`${idPrefix}-screen-panel`}
                aria-selected={active === index}
                className="room-workbench-tab"
                data-has-findings={hasFindings || undefined}
                data-screen-tab={index}
                id={`${idPrefix}-screen-tab-${index}`}
                key={index}
                onClick={() => onSelect(index)}
                role="tab"
                tabIndex={active === index ? 0 : -1}
                type="button"
              >
                {screenTabLabel(index)}
              </button>
            );
          })}
        </div>
        <div className="screen-reroll-actions">
          {/* The switch keeps its space on every tab so the actions never move. */}
          <button
            aria-pressed={edit?.pressed ?? false}
            className="secondary-action action-compact"
            {...(edit === undefined
              ? { 'aria-hidden': true, 'data-reserved': true, disabled: true, tabIndex: -1 }
              : { onClick: edit.onToggle })}
            type="button"
          >
            Edit
          </button>
          <button
            aria-label={`Reroll, ${rerollSpendDescription(spend)}`}
            className="secondary-action action-compact screen-reroll-action"
            disabled={atMax}
            onClick={onReroll}
            {...hintProps(hint)}
            type="button"
          >
            <RerollSpend spend={spend} />
          </button>
          <button
            aria-label="Undo last reroll"
            className="secondary-action action-compact screen-reroll-action"
            disabled={earlierCount === 0}
            onClick={onRemove}
            type="button"
          >
            <span aria-hidden="true">Undo</span>
            <img alt="" src={rerollDieArtwork} />
          </button>
        </div>
      </div>
      <div
        aria-labelledby={`${idPrefix}-screen-tab-${active}`}
        className="screen-reroll-panel"
        id={`${idPrefix}-screen-panel`}
        ref={holdFrame}
        role="tabpanel"
      >
        <div className="screen-reroll-content" ref={measureContent}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** An earlier screen not authored yet; it starts as a copy of the final rows. */
export function UnsetScreen({ onCopy }: { readonly onCopy: () => void }) {
  return (
    <section className="trait-offer-fallback">
      <p>This screen isn’t set.</p>
      <button className="secondary-action action-compact" onClick={onCopy} type="button">
        Copy the final screen
      </button>
    </section>
  );
}
