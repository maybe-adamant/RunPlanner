import { useCallback, useContext, useState, type ReactNode } from 'react';

import {
  RowFlowContext,
  RowPendingContext,
  type RowDraft,
  type RowFlowFields,
} from './rowFlowContext';

/**
 * Holds one Timeline row's fields for its pickers; a row drawn while its decision is filled
 * gives them to that decision's picker, with the stages the picker holds.
 */
export function RowFlowScope({
  children,
  draft,
}: {
  readonly children: ReactNode;
  readonly draft?: RowDraft;
}) {
  const [own] = useState<RowFlowFields>(() => ({ fields: new Map() }));
  return (
    <RowFlowContext.Provider value={draft?.scope ?? own}>
      <RowPendingContext.Provider value={draft?.pending}>{children}</RowPendingContext.Provider>
    </RowFlowContext.Provider>
  );
}

/** A row's field for one stage of its decision, under which that stage's picker opens. */
export function RowFlowField({
  children,
  field,
}: {
  readonly children: ReactNode;
  readonly field: string;
}) {
  const scope = useContext(RowFlowContext);
  const pending = useContext(RowPendingContext);
  const register = useCallback(
    (element: HTMLSpanElement | null) => {
      if (scope === undefined) return;
      if (element === null) scope.fields.delete(field);
      else scope.fields.set(field, element);
      scope.changed?.();
    },
    [field, scope],
  );
  return (
    <span
      className="row-flow-field"
      {...(pending?.current === field ? { 'data-current': '' } : {})}
      data-row-field={field}
      ref={register}
    >
      {children}
    </span>
  );
}

/** A stage's control in its empty state: the stage's name, or the picks so far, then a blank. */
export function PendingFace({ label }: { readonly label: string }) {
  return <span className="row-flow-empty">{`${label} ▢`}</span>;
}
