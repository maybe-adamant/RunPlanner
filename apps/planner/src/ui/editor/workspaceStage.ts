import { createContext } from 'react';

import type { StructuredWorkspaceProjection } from '@planner/projections/structured-workspace';

/** Stages an edit on the published plan without publishing it, for a menu's result list. */
export const WorkspaceStageContext = createContext<
  StructuredWorkspaceProjection['stage'] | undefined
>(undefined);
