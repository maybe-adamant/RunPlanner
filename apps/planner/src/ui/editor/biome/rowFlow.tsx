import { useCallback, useContext, useState, type ReactNode } from 'react';

import { RowFlowContext, type RowFlowFields } from './rowFlowContext';

/** Holds one Timeline row's fields for its pickers. */
export function RowFlowScope({ children }: { readonly children: ReactNode }) {
  const [value] = useState<RowFlowFields>(() => ({ fields: new Map() }));
  return <RowFlowContext.Provider value={value}>{children}</RowFlowContext.Provider>;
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
  const register = useCallback(
    (element: HTMLSpanElement | null) => {
      if (scope === undefined) return;
      if (element === null) scope.fields.delete(field);
      else scope.fields.set(field, element);
    },
    [field, scope],
  );
  return (
    <span className="row-flow-field" data-row-field={field} ref={register}>
      {children}
    </span>
  );
}
