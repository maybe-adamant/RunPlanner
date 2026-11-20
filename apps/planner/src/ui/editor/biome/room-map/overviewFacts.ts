import { createContext } from 'react';
import type { SemanticAddress } from '@run-planner/engine/authored-project';

/**
 * Whether an owner's control stands on a room's Overview, where a map mark leads for what its
 * thing is or holds; absent where no navigation is offered.
 */
export const OverviewFactsContext = createContext<
  ((owner: SemanticAddress) => boolean) | undefined
>(undefined);
