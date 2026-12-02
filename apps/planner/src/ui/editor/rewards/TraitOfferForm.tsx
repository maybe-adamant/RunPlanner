import { useCallback, useEffect, useState, type ReactNode } from 'react';

import {
  EditorDialogDraftActions,
  type EditorDialogIssue,
} from '@planner/ui/controls/EditorDialog';

/** Draft feedback from a sub-editor, keyed for the dialog's one fixed feedback region. */
export type OutcomeFeedbackReporter = (key: string, message: string | undefined) => void;

/** One feedback row: the reporter's key and its current message. */
export type FeedbackEntry = readonly [key: string, message: string];

// eslint-disable-next-line react-refresh/only-export-components -- The hooks and region form one feedback boundary.
export const ignoreOutcomeFeedback: OutcomeFeedbackReporter = () => undefined;

/** Reports one keyed message while it is defined and clears it on change or unmount. */
// eslint-disable-next-line react-refresh/only-export-components -- The hooks and region form one feedback boundary.
export function useReportedFeedback(
  onFeedback: OutcomeFeedbackReporter,
  key: string,
  message: string | undefined,
): void {
  useEffect(() => {
    onFeedback(key, message);
    return () => onFeedback(key, undefined);
  }, [key, message, onFeedback]);
}

/** Collects keyed sub-editor messages for the dialog's feedback region. */
// eslint-disable-next-line react-refresh/only-export-components -- The hooks and region form one feedback boundary.
export function useOutcomeFeedback(): readonly [readonly FeedbackEntry[], OutcomeFeedbackReporter] {
  const [feedback, setFeedback] = useState<ReadonlyMap<string, string>>(() => new Map());
  const report = useCallback<OutcomeFeedbackReporter>((key, message) => {
    setFeedback((current) => {
      if (current.get(key) === message) return current;
      const next = new Map(current);
      if (message === undefined) next.delete(key);
      else next.set(key, message);
      return next;
    });
  }, []);
  return [[...feedback], report];
}

export function TraitOfferShapeActions({
  onAdd,
  onRemove,
  addDisabled = false,
  removeDisabled = false,
}: {
  readonly onAdd?: () => void;
  readonly onRemove?: () => void;
  readonly addDisabled?: boolean;
  readonly removeDisabled?: boolean;
}) {
  if (onAdd === undefined && onRemove === undefined) return null;
  return (
    <div aria-label="Offer shape actions" className="trait-offer-shape-actions" role="group">
      {onAdd === undefined ? null : (
        <button
          className="quiet-action action-compact"
          disabled={addDisabled}
          onClick={onAdd}
          type="button"
        >
          Add option
        </button>
      )}
      {onRemove === undefined ? null : (
        <button
          className="quiet-action action-compact"
          disabled={removeDisabled}
          onClick={onRemove}
          type="button"
        >
          Remove last option
        </button>
      )}
    </div>
  );
}

/**
 * The shared trait-form layout. Carrier controllers bind their own draft
 * semantics and pass only rendered, supported sections and actions.
 */
export function TraitOfferForm({
  cancel,
  content,
  headerReset,
  issues,
  notes,
  options,
  prompt,
  recovery,
  reset,
  save,
  screenTabs,
  selectedOutcome,
  shapeActions,
  state,
}: {
  /** Discards the draft; absent outside a dialog. */
  readonly cancel?: () => void;
  readonly content?: ReactNode;
  /** A part of the draft the dialog header's Reset restores, such as a Spell's Hex tree. */
  readonly headerReset?: { readonly disabled: boolean; readonly onReset: () => void };
  /** The draft's findings for the dialog header; blocking while Save is disabled. */
  readonly issues: readonly EditorDialogIssue[];
  /** Display-only notes after the form, never findings. */
  readonly notes?: ReactNode;
  readonly options: ReactNode;
  /** The author's next step while the draft has no finding. */
  readonly prompt?: string;
  readonly recovery?: ReactNode;
  readonly reset?: ReactNode;
  readonly save: {
    readonly disabled: boolean;
    /** Accessible name naming what Save commits. */
    readonly label: string;
    readonly onClick: () => void;
  };
  readonly selectedOutcome?: ReactNode;
  /** Wraps the screen body in one tab per screen of a rerolled screen. */
  readonly screenTabs?: (panel: ReactNode) => ReactNode;
  readonly shapeActions?: ReactNode;
  readonly state?: ReactNode;
}) {
  const actionRow =
    shapeActions === undefined && recovery === undefined && reset === undefined ? undefined : (
      <div className="trait-offer-action-row">
        {shapeActions}
        {recovery === undefined && reset === undefined ? null : (
          <div className="trait-offer-recovery-actions">
            {recovery}
            {reset}
          </div>
        )}
      </div>
    );
  return (
    <div className="trait-offer-editor">
      {(screenTabs ?? ((panel: ReactNode) => panel))(
        content === undefined ? (
          <>
            {state}
            <div className="trait-offer-options">{options}</div>
            {selectedOutcome}
            {actionRow}
          </>
        ) : (
          <>
            {state}
            {content}
            {actionRow}
          </>
        ),
      )}
      {notes}
      <EditorDialogDraftActions
        issues={issues}
        {...(cancel === undefined ? {} : { onCancel: cancel })}
        {...(headerReset === undefined
          ? {}
          : { onReset: headerReset.onReset, resetDisabled: headerReset.disabled })}
        onSave={save.onClick}
        {...(prompt === undefined ? {} : { prompt })}
        saveDisabled={save.disabled}
        saveName={save.label}
      />
    </div>
  );
}
