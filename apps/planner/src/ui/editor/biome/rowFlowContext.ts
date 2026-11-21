import { createContext, useContext } from 'react';

import type { WorkspaceStagedEdit } from '@planner/projections/structured-workspace';

/**
 * One Timeline row's fields, by the stage of its decision each one shows (its result, a
 * restocked slot, an outcome), so the row's picker opens each stage under the field it fills.
 */
export interface RowFlowFields {
  readonly fields: Map<string, HTMLElement>;
  /** Told as a field comes or goes, where a picker waits to open under it. */
  readonly changed?: () => void;
}

export const RowFlowContext = createContext<RowFlowFields | undefined>(undefined);

/** A stage of a decision being filled that the picker holds and has not staged. */
export type PendingField =
  /** Not picked yet: the control's own empty state. */
  | { readonly kind: 'empty' }
  /** Picked: the control shows the pick as it would once settled. */
  | { readonly kind: 'picked'; readonly value: string; readonly label: string };

/** A decision's stages while it is filled on its row: those the picker holds, and the one asked. */
export interface RowPending {
  readonly fields: ReadonlyMap<string, PendingField>;
  readonly current?: string;
}

export const RowPendingContext = createContext<RowPending | undefined>(undefined);

/** The stage `field` holds while its decision is filled, where the picker holds it. */
export function usePendingField(field: string): PendingField | undefined {
  return useContext(RowPendingContext)?.fields.get(field);
}

/** A decision being filled, drawn as the Timeline row it settles into. */
export interface RowDraft {
  /** The edit as far as it is staged, holding the row. */
  readonly staged: WorkspaceStagedEdit;
  /** The row the edit places or keeps; absent where it places one row the room did not have. */
  readonly rowKey?: string;
  /** The gap a new row is inserted at. */
  readonly gap?: number;
  /** The picker's fields, which the drawn row registers. */
  readonly scope: RowFlowFields;
  readonly pending: RowPending;
  /** The row's label alone: the picks so far reach none of its later decisions. */
  readonly labelOnly?: true;
}

/** Draws a decision being filled on the Timeline, or stops drawing it. */
export const RowDraftContext = createContext<((draft: RowDraft | undefined) => void) | undefined>(
  undefined,
);

/**
 * Set over a row while its decision is filled, and over the lines it owns: their controls wait
 * for the open picker, which alone takes input there.
 */
export const RowHeldContext = createContext(false);
