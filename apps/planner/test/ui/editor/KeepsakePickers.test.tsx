// @vitest-environment jsdom

import {
  createRouteStartKeepsakeSelectionAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import { declaredChoicesPicker } from '@planner/projections/contextual/contextualPicker';
import type { WorkspaceKeepsakeSelectionInteraction } from '@planner/projections/structured-workspace';
import { draftEditorClosed, semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { KeepsakeSelectionLauncher } from '@planner/ui/editor/KeepsakePickers';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('KeepsakeSelectionLauncher', () => {
  it('saves its drafted selection through the bound intent, including its declared focus', async () => {
    const application = createApplication();
    const dispatch = vi
      .spyOn(application.store, 'dispatch')
      .mockImplementation((action) => action as never);
    const owner = createRouteStartKeepsakeSelectionAddress('Underworld');
    const command = {
      kind: 'ReplaceStartingKeepsake' as const,
      selection: owner,
      keepsakeKey: 'BlockDeathKeepsake',
    };
    const interaction: WorkspaceKeepsakeSelectionInteraction = {
      key: semanticAddressKey(owner),
      load: () =>
        declaredChoicesPicker(
          [{ key: 'BlockDeathKeepsake', value: 'BlockDeathKeepsake', label: 'Silver Wheel' }],
          '',
        ),
      owner,
      draftOutcomeFor: () => undefined,
      selectedLabel: 'Choose keepsake',
      replaceIntent: () => ({ command, focus: { owner, timing: 'after' } }) as never,
    };
    render(
      <Provider store={application.store}>
        <KeepsakeSelectionLauncher
          equipResults={[]}
          id="keepsake"
          interaction={interaction}
          label="Keepsake"
        />
      </Provider>,
    );
    const user = userEvent.setup();
    await user.click(document.getElementById('keepsake')!);
    await user.click(await screen.findByRole('button', { name: 'Silver Wheel' }));
    dispatch.mockClear();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    // Closing the draft dialog is session bookkeeping, not part of the edit.
    expect(
      dispatch.mock.calls
        .map(([action]) => action)
        .filter((action) => !draftEditorClosed.match(action)),
    ).toEqual([authoredProjectCommandDispatched(command as never), semanticOwnerFocused(owner)]);
    application.dispose();
  });
});
