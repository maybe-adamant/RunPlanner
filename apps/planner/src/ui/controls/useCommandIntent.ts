import { createContext, useCallback, useContext } from 'react';

import type { ProjectCommand } from '@run-planner/engine/authored-project';
import type {
  WorkspaceCommandIntent,
  WorkspaceCommandsIntent,
} from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import {
  authoredProjectCommandDispatched,
  authoredProjectCommandsDispatched,
} from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch, type AppDispatch } from '@planner/state/store';

/**
 * The commands of a staged edit a picker below completes: whatever the picker commits is
 * dispatched after them as one edit and one Undo step.
 */
export const StagedCommandsContext = createContext<readonly ProjectCommand[]>([]);

/** Whether a picker completes a staged verb, whose unchanged value still takes the verb. */
export function useStaged(): boolean {
  return useContext(StagedCommandsContext).length > 0;
}

/** Dispatch one complete interaction intent in its explicitly declared order. */
export function dispatchCommandIntent(
  dispatch: AppDispatch,
  intent: WorkspaceCommandIntent,
  staged: readonly ProjectCommand[] = [],
): void {
  if (intent.focus?.timing === 'before') {
    dispatch(semanticOwnerFocused(intent.focus.owner));
  }
  dispatch(
    staged.length === 0
      ? authoredProjectCommandDispatched(intent.command)
      : authoredProjectCommandsDispatched([...staged, intent.command]),
  );
  if (intent.focus?.timing === 'after') {
    dispatch(semanticOwnerFocused(intent.focus.owner));
  }
}

export function useCommandIntent(): (intent: WorkspaceCommandIntent) => void {
  const dispatch = useAppDispatch();
  const staged = useContext(StagedCommandsContext);
  return useCallback(
    (intent) => dispatchCommandIntent(dispatch, intent, staged),
    [dispatch, staged],
  );
}

/** Dispatch an intent's commands as one edit and one Undo step. */
export function useCommandsIntent(): (intent: WorkspaceCommandsIntent) => void {
  const dispatch = useAppDispatch();
  const staged = useContext(StagedCommandsContext);
  return useCallback(
    (intent) => {
      const commands = [...staged, ...intent.commands];
      if (commands.length > 0) dispatch(authoredProjectCommandsDispatched(commands));
    },
    [dispatch, staged],
  );
}
