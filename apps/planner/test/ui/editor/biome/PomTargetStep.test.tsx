// @vitest-environment jsdom

import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadSurfaceScheduledLifecycleCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { renderOccurrenceWorkbench } from '@planner-test/support/biome-workbench';
import { takeLive } from '@planner-test/support/live-row';
import { occurrenceById, openRoomTab } from '@planner-test/support/occurrence-workbench';

// A random Pom whose load finds no candidate context.
vi.mock('@planner/projections/contextual/levelResolutionTargetPicker', async (importActual) => {
  const actual =
    await importActual<
      typeof import('@planner/projections/contextual/levelResolutionTargetPicker')
    >();
  return {
    ...actual,
    projectRandomLevelTarget: (input: Parameters<typeof actual.projectRandomLevelTarget>[0]) =>
      actual.projectRandomLevelTarget({ ...input, candidate: undefined }),
  };
});

afterEach(cleanup);

describe('a taken Pom’s target step', () => {
  it('takes a Pom Slice as is when its load finds no candidate', async () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceScheduledLifecycleCheckpoint(),
      'Surface',
      'P',
      occurrenceById('surface-p-1-1-p_combat03'),
    );
    openRoomTab('Room Timeline');
    const before = view.application.store.getState().projectWorkspace.history!.past.length;
    await takeLive(view.user, /^Pom Slice/, 'Collect');
    await waitFor(() =>
      expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
        before + 1,
      ),
    );
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(view.application.store.getState().editorSession.stagedEdit ?? null).toBeNull();
  });
});
