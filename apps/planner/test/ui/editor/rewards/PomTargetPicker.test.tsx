// @vitest-environment jsdom

import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createIncomingRewardAddress,
  createLevelResolutionAddress,
  createOccurrenceId,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { goldenFBiome } from '@run-planner/test-fixtures/underworld';

import { createApplication } from '@planner/composition/createApplication';
import type { LevelResolutionCandidateProjection } from '@planner/projections/candidates/candidateProjection';
import { projectRandomLevelTarget } from '@planner/projections/contextual/levelResolutionTargetPicker';
import type {
  WorkspaceInteractionCatalog,
  WorkspaceLevelResolutionControl,
  WorkspaceLevelResolutionInteraction,
} from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import { PomTargetPicker } from '@planner/ui/editor/rewards/PomTargetPicker';
import { hintOf } from '@planner-test/support/hints';

afterEach(cleanup);

const address = createLevelResolutionAddress(
  createIncomingRewardAddress(goldenFBiome, createOccurrenceId('pom-target-test')),
  'selected',
);

const candidate = (
  eligible: readonly string[],
  findings: readonly string[] = [],
  emptyTargetAllowed = false,
): LevelResolutionCandidateProjection => ({
  surface: {
    effectKind: 'random',
    levelCount: 1,
    eligibleTargetTraitKeys: eligible,
    ...(emptyTargetAllowed ? { emptyTargetAllowed } : {}),
  },
  evaluation: {
    supported: findings.length === 0,
    findings,
    rerolledScreenFindings: [],
    availableTargetTraitKeys: eligible,
  },
});

function pom(input: {
  readonly target: string | null;
  readonly candidate: LevelResolutionCandidateProjection;
  readonly contextReached?: boolean;
  readonly settledEmptyNoOp?: boolean;
}) {
  const intentFor = vi.fn((targetTraitKey: string | null) => ({
    command: {
      kind: 'ReplaceLevelResolution' as const,
      levelResolution: address,
      value: { kind: 'random' as const, targetTraitKey },
    },
  }));
  const traitLabel = (key: string) => `Trait ${key}`;
  const value = { kind: 'random', targetTraitKey: input.target } as const;
  const interaction = {
    acquisitionRoleLabel: 'Selected',
    contextReached: input.contextReached ?? true,
    intentFor: () => {
      throw new Error('a random Pom commits through its target intent');
    },
    key: semanticAddressKey(address),
    launcher: { label: 'Edit Pom' },
    levelCount: 1,
    load: () => input.candidate,
    owner: address,
    randomTarget: {
      targetTraitKey: input.target,
      load: () =>
        projectRandomLevelTarget({
          candidate: input.candidate,
          current: input.target,
          traitLabel,
        }),
      intentFor,
    },
    traitLabel,
    value,
  } as unknown as WorkspaceLevelResolutionInteraction;
  const control: WorkspaceLevelResolutionControl = {
    acquisitionRoleLabel: 'Selected',
    address,
    levelCount: 1,
    settledEmptyNoOp: input.settledEmptyNoOp ?? false,
    fallsBackToGold: false,
    marker: undefined as never,
    rewardOwner: address.owner,
    value,
  };
  const interactions = {
    levelResolutions: new Map([[interaction.key, interaction]]),
  } as unknown as WorkspaceInteractionCatalog;
  return { control, interactions, intentFor };
}

function renderPicker(view: ReturnType<typeof pom>, presentation?: ControlPresentation) {
  const application = createApplication();
  const dispatch = vi.spyOn(application.store, 'dispatch');
  const result = render(
    <Provider store={application.store}>
      <PomTargetPicker
        control={view.control}
        interactions={view.interactions}
        {...(presentation === undefined ? {} : { presentation })}
      />
    </Provider>,
  );
  return { application, dispatch, result };
}

describe('Pom target picker', () => {
  it('commits a picked target at once and pins a stale one until it is replaced', async () => {
    const user = userEvent.setup();
    const view = pom({ target: 'Stale', candidate: candidate(['A'], ['targetUnavailable']) });
    const { application, dispatch } = renderPicker(view);
    const trigger = await screen.findByRole('button', { name: 'Pom target: Trait Stale' });
    expect(trigger.getAttribute('aria-invalid')).toBe('true');
    await user.click(trigger);
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getByRole('option', { name: /Trait Stale/ })).toBeTruthy();
    await user.click(within(listbox).getByRole('option', { name: 'Trait A' }));
    expect(view.intentFor).toHaveBeenCalledWith('A');
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ payload: view.intentFor.mock.results[0]?.value.command }),
    );
    // An eligible target remains, so the stale one is replaced, not cleared.
    expect(screen.queryByRole('button', { name: 'Clear Pom target' })).toBeNull();
    application.dispose();
  });

  it('disables an empty domain with nothing to pick', () => {
    const view = pom({ target: null, candidate: candidate([], [], true), settledEmptyNoOp: true });
    const { application } = renderPicker(view);
    const trigger = screen.getByRole('button', { name: 'Choose Pom target' }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(hintOf(trigger)).toBe('No eligible trait');
    expect(screen.queryByRole('button', { name: 'Clear Pom target' })).toBeNull();
    application.dispose();
  });

  it.each(['row', 'mark', 'chip'] as const)(
    'clears a recorded target nothing can replace from its %s',
    async (presentation) => {
      const view = pom({ target: 'Stale', candidate: candidate([], ['targetUnavailable'], true) });
      const { application } = renderPicker(view, presentation);
      // The recorded target stays open to inspect beside its repair.
      const trigger = screen.getByRole('button', {
        name: 'Pom target: Trait Stale',
      }) as HTMLButtonElement;
      expect(trigger.disabled).toBe(false);
      const clear = await screen.findByRole('button', { name: 'Clear Pom target' });
      await act(async () => clear.click());
      expect(view.intentFor).toHaveBeenCalledWith(null);
      application.dispose();
    },
  );

  it('waits as a disabled empty slot while its context is unreached', () => {
    const load = vi.fn(() => candidate(['A']));
    const view = pom({ target: 'A', candidate: candidate(['A']), contextReached: false });
    const interaction = view.interactions.levelResolutions.get(semanticAddressKey(address))!;
    const { application } = renderPicker({
      ...view,
      interactions: {
        levelResolutions: new Map([
          [
            interaction.key,
            { ...interaction, randomTarget: { ...interaction.randomTarget!, load } },
          ],
        ]),
      } as unknown as WorkspaceInteractionCatalog,
    });
    const trigger = screen.getByRole('button', { name: 'Choose Pom target' }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(hintOf(trigger)).toBe('Waits on an earlier choice.');
    expect(load).not.toHaveBeenCalled();
    application.dispose();
  });

  it('rebinds its options when only the context changes', async () => {
    const user = userEvent.setup();
    const first = pom({ target: 'A', candidate: candidate(['A', 'B']) });
    const { application, result } = renderPicker(first);
    const second = pom({ target: 'A', candidate: candidate(['A', 'C']) });
    result.rerender(
      <Provider store={application.store}>
        <PomTargetPicker control={second.control} interactions={second.interactions} />
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'Pom target: Trait A' }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getByRole('option', { name: 'Trait C' })).toBeTruthy();
    expect(within(listbox).queryByRole('option', { name: 'Trait B' })).toBeNull();
    application.dispose();
  });

  it('opens when navigation focuses its Pom', async () => {
    const view = pom({ target: null, candidate: candidate(['A']) });
    const { application } = renderPicker(view);
    expect(screen.queryByRole('listbox')).toBeNull();
    act(() => {
      application.store.dispatch(semanticOwnerFocused(address));
    });
    expect(await screen.findByRole('listbox')).toBeTruthy();
    application.dispose();
  });
});
