// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, expect, it } from 'vitest';
import { createOccurrenceAddress } from '@run-planner/engine/authored-project';
import { goldenFBiome, goldenFOccurrenceId } from '@run-planner/test-fixtures/underworld';
import { createApplication } from '@planner/composition/createApplication';
import type {
  WorkspaceDoorReward,
  WorkspaceInteractionCatalog,
  WorkspaceMarker,
} from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { RewardSurfaceEditor } from '@planner/ui/editor/biome/DoorRewardEditor';

afterEach(cleanup);

it('shows an empty surface as a settled No reward and preserves its focus destination', () => {
  const application = createApplication();
  const owner = createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
  render(
    <Provider store={application.store}>
      <RewardSurfaceEditor
        ariaLabel="Door rewards"
        focusOwner={owner}
        idPrefix="test-door"
        interactions={{} as WorkspaceInteractionCatalog}
        rewards={[]}
        visibility="visible"
      />
    </Provider>,
  );
  const row = screen
    .getByRole('img', { name: 'No reward' })
    .closest<HTMLElement>('.door-fixed-reward');
  expect(row).not.toBeNull();
  expect(row?.classList.contains('control-placeholder')).toBe(false);
  act(() => application.store.dispatch(semanticOwnerFocused(owner)));
  expect(document.activeElement).toBe(row);
  application.dispose();
});

function renderRow(
  rewards: readonly WorkspaceDoorReward[],
  visibility: 'hidden' | 'visible' = 'visible',
) {
  const application = createApplication();
  render(
    <Provider store={application.store}>
      <RewardSurfaceEditor
        ariaLabel="Door rewards"
        idPrefix="test-door"
        interactions={{} as WorkspaceInteractionCatalog}
        layout="row"
        rewards={rewards}
        visibility={visibility}
      />
    </Provider>,
  );
  return application;
}

it('shows a door without a reward as a none chip, not an empty slot to fill', () => {
  const application = renderRow([]);
  const none = screen.getByRole('img', { name: 'No reward' });
  expect(none.getAttribute('data-chip-state')).toBe('none');
  // An unset reward is a picker trigger still to fill; the none chip is no control.
  expect(none.closest('button')).toBeNull();
  expect(none.hasAttribute('data-empty')).toBe(false);
  expect(screen.queryByRole('button')).toBeNull();
  application.dispose();
});

it('shows nothing for a door that hides its only reward', () => {
  const application = renderRow([], 'hidden');
  expect(screen.queryByRole('img', { name: 'No reward' })).toBeNull();
  application.dispose();
});

it('names a fixed reward the door shows without a drawn offer, such as its Shop', () => {
  const owner = createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
  const marker = {
    address: owner,
    findingCount: 0,
    focusKey: 'test-shop',
  } as unknown as WorkspaceMarker;
  const application = renderRow([
    {
      key: 'incoming',
      label: 'Door reward',
      marker,
      offer: null,
      rewardType: 'Shop',
      summary: 'Shop',
    },
  ]);
  expect(screen.getByRole('img', { name: 'Reward: Shop' })).toBeTruthy();
  application.dispose();
});
