// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  CandidateSessionFactoryOptions,
  RewardCandidateOwner,
} from '@planner/projections/candidates/candidateProjection';
import type { WorkspaceInteractionCatalog } from '@planner/projections/structured-workspace';
import type { StructuredWorkspaceProjectionService } from '@planner/projections/structured-workspace';
import { createStructuredWorkspaceTestServices } from '@planner-test/fixtures/structuredWorkspace';
import { loadSurfaceNOProject, oBiome, oOccurrenceIds } from '@run-planner/test-fixtures/surface';
import { createGoldenFGHIProject, targetOccurrenceId } from '@run-planner/test-fixtures/underworld';
import {
  authoredProjectCommandDispatched,
  authoredProjectRedoRequested,
  authoredProjectReplaced,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import { createPlannerStore, useAppSelector, type PlannerStore } from '@planner/state/store';
import { CountedRewardEditor, RewardValueEditor } from '@planner/ui/editor/rewards/RewardEditors';

const biome = createBiomeAddress('Underworld', 'F');
const firstReward = createIncomingRewardAddress(biome, targetOccurrenceId('F', 2, 1));
const secondReward = createIncomingRewardAddress(biome, targetOccurrenceId('F', 2, 2));
const firstOwner: RewardCandidateOwner = { kind: 'incomingReward', address: firstReward };
const devotionOwner: RewardCandidateOwner = {
  kind: 'incomingReward',
  address: createIncomingRewardAddress(oBiome, oOccurrenceIds.devotion),
};
afterEach(cleanup);

function interactionsFor(
  project: ProjectDocument,
  options: CandidateSessionFactoryOptions = { yieldToHost: () => Promise.resolve() },
): WorkspaceInteractionCatalog {
  const { structuredWorkspace } = createStructuredWorkspaceTestServices(options);
  return structuredWorkspace.project(simulateProjectAssembly(catalog, project)).interactions;
}

function renderReward({
  interactions,
  offer,
  onReplace = () => undefined,
  owner = firstOwner,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly offer: ResolvedRewardOffer;
  readonly onReplace?: (offer: ResolvedRewardOffer) => void;
  readonly owner?: RewardCandidateOwner;
}) {
  return render(
    <RewardValueEditor
      candidateOwner={owner}
      idPrefix="reward-editor"
      interactions={interactions}
      offer={offer}
      onReplace={onReplace}
    />,
  );
}

function deferredHostYield() {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

function projectRewardOffer(project: ProjectDocument): ResolvedRewardOffer {
  const occurrence = project.route.biomes
    .flatMap((plan) => plan.topology?.occurrences ?? [])
    .find((candidate) => candidate.occurrenceId === firstReward.occurrenceId);
  if (occurrence?.state.kind !== 'counted' || occurrence.state.reward === null) {
    throw new Error('Reward lifecycle harness has no counted occurrence');
  }
  return occurrence.state.reward.offer;
}

function StoreRewardHarness({
  structuredWorkspace,
}: {
  readonly structuredWorkspace: StructuredWorkspaceProjectionService;
}) {
  const workspace = useAppSelector((state) => state.projectWorkspace);
  return (
    <RewardValueEditor
      candidateOwner={firstOwner}
      idPrefix="lifecycle-stale"
      interactions={structuredWorkspace.project(workspace.assembly!).interactions}
      offer={projectRewardOffer(workspace.history!.present)}
      onReplace={() => undefined}
    />
  );
}

function renderStoreReward(
  store: PlannerStore,
  structuredWorkspace: StructuredWorkspaceProjectionService,
) {
  return render(
    <Provider store={store}>
      <StoreRewardHarness structuredWorkspace={structuredWorkspace} />
    </Provider>,
  );
}

describe('reward editor projections', () => {
  it('renders one compact summary without leaking game source names', () => {
    const project = createGoldenFGHIProject();
    const markup = renderToStaticMarkup(
      <RewardValueEditor
        candidateOwner={{ kind: 'incomingReward', address: firstReward }}
        idPrefix="trial"
        interactions={interactionsFor(project)}
        onReplace={() => undefined}
        offer={{
          rewardType: 'Devotion',
          payload: {
            kind: 'DevotionPair',
            gods: ['ApolloUpgrade', 'ZeusUpgrade'] as const,
          },
        }}
      />,
    );

    expect(markup).toContain('Trial · Apollo / Zeus');
    expect(markup).toContain('field-control contextual-picker field-control-inline');
    expect(markup).not.toContain('First God');
    expect(markup).not.toContain('ApolloUpgrade');
    expect(markup).not.toContain('ZeusUpgrade');
  });

  it('renders the producer-resolved reward domain instead of the binding union', async () => {
    const project = createGoldenFGHIProject();
    const room = catalog.rooms.byKey.F_Combat03;
    if (room?.incomingReward.kind !== 'countedChoice') {
      throw new Error('F_Combat03 counted reward binding is missing');
    }
    const boon = projectRewardOffer(project);
    const user = userEvent.setup();
    render(
      <CountedRewardEditor
        candidateOwner={{ kind: 'incomingReward', address: firstReward }}
        idPrefix="combat-03"
        interactions={interactionsFor(project)}
        offer={boon}
        onReplace={() => undefined}
      />,
    );

    await user.click(screen.getByLabelText('Reward'));
    await screen.findByText('Reward type');
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getByText('Boon')).toBeTruthy();
    expect(within(listbox).getByText('Max Health')).toBeTruthy();
    expect(within(listbox).queryByText('Ashes')).toBeNull();
  });

  it('keeps the selected-invalid reward explanation inside the picker', async () => {
    const maxHealth = { rewardType: 'MaxHealthDrop' } as const;
    let project = createGoldenFGHIProject();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: firstReward,
      value: maxHealth,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: secondReward,
      value: maxHealth,
    });
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project, { yieldToHost: () => Promise.resolve() }),
      offer: maxHealth,
      owner: { kind: 'incomingReward', address: secondReward },
    });

    await user.click(screen.getByLabelText('Reward'));

    const explanation = 'This reward conflicts with the offer on Door 1.';
    expect(await within(screen.getByRole('listbox')).findByText(explanation)).toBeTruthy();
    expect(screen.getAllByText(explanation)).toHaveLength(1);
    await user.keyboard('{Escape}');
    expect(screen.queryByText(explanation)).toBeNull();
  });

  it('keeps a pending interaction open and exposes an explicit cancel action', async () => {
    const project = createGoldenFGHIProject();
    const pending = deferredHostYield();
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project, { yieldToHost: () => pending.promise }),
      offer: { rewardType: 'MaxHealthDrop' },
    });

    const control = screen.getByLabelText('Reward');
    await user.click(control);
    expect(control.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('Evaluating reward type choices');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(control.getAttribute('aria-expanded')).toBe('false');
  });

  it('commits a payload-free reward immediately after its type is chosen', async () => {
    const project = createGoldenFGHIProject();
    const maxHealth = { rewardType: 'MaxHealthDrop' } as const;
    const onReplace = vi.fn();
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project),
      offer: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
      onReplace,
    });

    await user.click(screen.getByLabelText('Reward'));
    await screen.findByText('Reward type');
    await user.click(within(await screen.findByRole('listbox')).getByText('Max Health'));

    expect(onReplace).toHaveBeenCalledOnce();
    expect(onReplace).toHaveBeenCalledWith(maxHealth);
  });

  it('commits one complete Boon through keyboard-focused compound steps', async () => {
    const project = createGoldenFGHIProject();
    const zeus = {
      rewardType: 'Boon',
      payload: { kind: 'BoonSource' as const, source: 'ZeusUpgrade' },
    };
    const onReplace = vi.fn();
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project),
      offer: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
      },
      onReplace,
    });

    const trigger = screen.getByLabelText('Reward');
    trigger.focus();
    await user.keyboard('{Enter}');
    const rewardSearch = await screen.findByRole('combobox', {
      name: 'Reward type choices',
    });
    expect(document.activeElement).toBe(rewardSearch);
    await user.keyboard('Boon{Enter}');
    expect(onReplace).not.toHaveBeenCalled();
    const godSearch = await screen.findByRole('combobox', { name: 'God choices' });
    expect(document.activeElement).toBe(godSearch);
    await user.keyboard('Zeus{Enter}');

    expect(onReplace).toHaveBeenCalledOnce();
    expect(onReplace).toHaveBeenCalledWith(zeus);
  });

  it('ignores a stale projection failure after the project identity changes', async () => {
    const project = createGoldenFGHIProject();
    const pending = deferredHostYield();
    const selected = { rewardType: 'MaxHealthDrop' } as const;
    const renderEditor = (interactions: WorkspaceInteractionCatalog) => (
      <RewardValueEditor
        candidateOwner={{ kind: 'incomingReward', address: firstReward }}
        idPrefix="stale-project"
        interactions={interactions}
        offer={selected}
        onReplace={() => undefined}
      />
    );
    const user = userEvent.setup();
    const view = render(
      renderEditor(interactionsFor(project, { yieldToHost: () => pending.promise })),
    );
    await user.click(screen.getByLabelText('Reward'));

    const replacement = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: firstReward,
      value: { rewardType: 'MaxManaDrop' },
    });
    view.rerender(renderEditor(interactionsFor(replacement)));
    await act(async () => {
      pending.reject(new Error('stale projection'));
      await Promise.resolve();
    });

    expect(screen.getByLabelText('Reward').getAttribute('aria-expanded')).toBe('false');
  });

  it('ignores a stale projection failure after the producer context changes', async () => {
    const project = createGoldenFGHIProject();
    const pending = deferredHostYield();
    const staleInteractions = interactionsFor(project, {
      yieldToHost: () => pending.promise,
    });
    const renderEditor = (owner: typeof firstReward) => (
      <RewardValueEditor
        candidateOwner={{ kind: 'incomingReward', address: owner }}
        idPrefix="stale-context"
        interactions={owner === firstReward ? staleInteractions : interactionsFor(project)}
        offer={{ rewardType: 'MaxHealthDrop' }}
        onReplace={() => undefined}
      />
    );
    const user = userEvent.setup();
    const view = render(renderEditor(firstReward));
    await user.click(screen.getByLabelText('Reward'));

    view.rerender(renderEditor(secondReward));
    await act(async () => {
      pending.reject(new Error('stale projection'));
      await Promise.resolve();
    });

    expect(screen.getByLabelText('Reward').getAttribute('aria-expanded')).toBe('false');
  });

  it('does not resurrect a completed stale interaction when its context returns', async () => {
    const project = createGoldenFGHIProject();
    const pending = deferredHostYield();
    const selected = { rewardType: 'MaxHealthDrop' } as const;
    const staleInteractions = interactionsFor(project, {
      yieldToHost: () => pending.promise,
    });
    const renderEditor = (owner: typeof firstReward) => (
      <RewardValueEditor
        candidateOwner={{ kind: 'incomingReward', address: owner }}
        idPrefix="returning-context"
        interactions={owner === firstReward ? staleInteractions : interactionsFor(project)}
        offer={selected}
        onReplace={() => undefined}
      />
    );
    const user = userEvent.setup();
    const view = render(renderEditor(firstReward));
    await user.click(screen.getByLabelText('Reward'));

    view.rerender(renderEditor(secondReward));
    await act(async () => {
      pending.resolve();
      await Promise.resolve();
    });
    view.rerender(renderEditor(firstReward));

    expect(screen.getByLabelText('Reward').getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Reward type')).toBeNull();
  });

  it('rejects stale reward work across edit, undo, redo, and profile replacement', async () => {
    const project = createGoldenFGHIProject();
    const pending = deferredHostYield();
    const { structuredWorkspace } = createStructuredWorkspaceTestServices({
      yieldToHost: () => pending.promise,
    });
    const store = createPlannerStore({
      assembleProjectEvaluation: (current) => simulateProjectAssembly(catalog, current),
      catalog,
    });
    store.dispatch(authoredProjectReplaced(project));
    const user = userEvent.setup();
    renderStoreReward(store, structuredWorkspace);
    await user.click(screen.getByLabelText('Reward'));

    act(() => {
      store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceIncomingReward',
          reward: firstReward,
          value: { rewardType: 'MaxManaDrop' },
        }),
      );
    });
    expect(screen.getByLabelText('Reward').getAttribute('aria-expanded')).toBe('false');
    act(() => {
      store.dispatch(authoredProjectUndoRequested());
    });
    expect(screen.getByLabelText('Reward').getAttribute('aria-expanded')).toBe('false');
    act(() => {
      store.dispatch(authoredProjectRedoRequested());
    });
    expect(screen.getByLabelText('Reward').getAttribute('aria-expanded')).toBe('false');
    const loadedProject = project;
    act(() => {
      store.dispatch(authoredProjectReplaced(loadedProject));
    });
    await act(async () => {
      pending.reject(new Error('stale lifecycle projection'));
      await Promise.resolve();
    });

    expect(screen.getByLabelText('Reward').getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Reward type')).toBeNull();
  });

  it('commits one complete Devotion offer, in the order picked, only after both Gods', async () => {
    const project = loadSurfaceNOProject();
    const selected = {
      rewardType: 'Devotion',
      payload: {
        kind: 'DevotionPair' as const,
        gods: ['AphroditeUpgrade', 'AresUpgrade'] as const,
      },
    };
    const onReplace = vi.fn();
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project),
      offer: selected,
      onReplace,
      owner: devotionOwner,
    });

    await user.click(screen.getByLabelText('Reward'));
    await screen.findByText('Reward type');
    await user.click(within(await screen.findByRole('listbox')).getByText('Trial'));
    await screen.findByText('First God');
    await user.click(within(await screen.findByRole('listbox')).getByText('Ares'));

    expect(onReplace).not.toHaveBeenCalled();
    await screen.findByText('Second God');
    await user.click(within(await screen.findByRole('listbox')).getByText('Hephaestus'));

    expect(onReplace).toHaveBeenCalledOnce();
    expect(onReplace).toHaveBeenCalledWith({
      rewardType: 'Devotion',
      payload: {
        kind: 'DevotionPair',
        gods: ['AresUpgrade', 'HephaestusUpgrade'] as const,
      },
    });
  });

  it('lets the authored second God become the first God', async () => {
    const project = loadSurfaceNOProject();
    const supported = {
      rewardType: 'Devotion',
      payload: {
        kind: 'DevotionPair' as const,
        gods: ['AresUpgrade', 'HephaestusUpgrade'] as const,
      },
    };
    const onReplace = vi.fn();
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project),
      offer: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['AphroditeUpgrade', 'AresUpgrade'] as const,
        },
      },
      onReplace,
      owner: devotionOwner,
    });

    await user.click(screen.getByLabelText('Reward'));
    await screen.findByText('Reward type');
    await user.click(within(await screen.findByRole('listbox')).getByText('Trial'));
    await screen.findByText('First God');
    await user.click(within(await screen.findByRole('listbox')).getByText('Ares'));
    await screen.findByText('Second God');
    await user.click(within(await screen.findByRole('listbox')).getByText('Hephaestus'));

    expect(onReplace).toHaveBeenCalledOnce();
    expect(onReplace).toHaveBeenCalledWith(supported);
  });

  it('pairs the second God with the God just picked and keeps the pair in the order picked', async () => {
    const project = loadSurfaceNOProject();
    const onReplace = vi.fn();
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project),
      offer: {
        rewardType: 'Devotion',
        payload: { kind: 'DevotionPair', gods: ['AresUpgrade', 'HephaestusUpgrade'] as const },
      },
      onReplace,
      owner: devotionOwner,
    });

    await user.click(screen.getByLabelText('Reward'));
    await screen.findByText('Reward type');
    await user.click(within(await screen.findByRole('listbox')).getByText('Trial'));
    await screen.findByText('First God');
    await user.click(within(await screen.findByRole('listbox')).getByText('Hephaestus'));
    await screen.findByText('Second God');
    // The second step pairs with Hephaestus, so he is no longer offered.
    const second = await screen.findByRole('listbox');
    expect(within(second).queryByText('Hephaestus')).toBeNull();
    await user.click(within(second).getByText('Ares'));

    expect(onReplace).toHaveBeenCalledWith({
      rewardType: 'Devotion',
      payload: { kind: 'DevotionPair', gods: ['HephaestusUpgrade', 'AresUpgrade'] },
    });
  });

  it('cancels partial Devotion progress without authoring a replacement', async () => {
    const project = loadSurfaceNOProject();
    const onReplace = vi.fn();
    const user = userEvent.setup();
    renderReward({
      interactions: interactionsFor(project),
      offer: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['AphroditeUpgrade', 'AresUpgrade'] as const,
        },
      },
      onReplace,
      owner: devotionOwner,
    });

    await user.click(screen.getByLabelText('Reward'));
    await screen.findByText('Reward type');
    await user.click(within(await screen.findByRole('listbox')).getByText('Trial'));
    await screen.findByText('First God');
    await user.click(within(await screen.findByRole('listbox')).getByText('Ares'));
    await screen.findByText('Second God');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onReplace).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Reward').textContent).toContain('Trial · Aphrodite / Ares');
  });
});
