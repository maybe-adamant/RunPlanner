import { createContext } from 'react';

/**
 * One Timeline row's fields, by the stage of its decision each one shows (its result, a
 * restocked slot, an outcome), so the row's picker opens each stage under the field it fills.
 */
export interface RowFlowFields {
  readonly fields: Map<string, HTMLElement>;
}

export const RowFlowContext = createContext<RowFlowFields | undefined>(undefined);
