// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  createFountainRarityOutcomeAddress,
  createOccurrenceId,
  createRoomActionAddress,
  roomActionKey,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import userEvent from '@testing-library/user-event';
import { act, cleanup, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import {
  authoredProjectReplaced,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import type {
  WorkspaceFountainRarityControl,
  WorkspaceFountainRarityDomain,
  WorkspaceFountainRarityInteraction,
  WorkspaceInteractionCatalog,
} from '@planner/projections/structured-workspace';
import { FountainRarityEffectRow } from '@planner/ui/editor/biome/FountainRarityEffectRow';
import { createCompleteFGProject, goldenFBiome } from '@run-planner/test-fixtures/underworld';
import { hintOf } from '@planner-test/support/hints';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FountainRarityEffectRow', () => {
  it('keeps a retained invalid target visible and dispatches its exact clear intent', async () => {
    const application = createApplication();
    vi.spyOn(application.store, 'dispatch').mockImplementation(() => undefined as never);
    const action = createRoomActionAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
      roomActionKey({ kind: 'useFountain' }),
    );
    const outcome = createFountainRarityOutcomeAddress(action);
    const control: WorkspaceFountainRarityControl = {
      address: outcome,
      marker: {
        address: outcome,
        assessment: 'assessed',
        findingCount: 1,
        focusKey: 'test-phial-retained-invalid',
      },
      targetTraitKey: 'HestiaWeaponBoon',
    };
    const clearIntent = vi.fn(() => ({
      command: {
        kind: 'ReplaceFountainRarityTarget' as const,
        outcome,
        targetTraitKey: null,
      },
    }));
    const domain: WorkspaceFountainRarityDomain = {
      targetRequired: true,
      selectedPossible: false,
      picker: {
        selected: {
          key: 'HestiaWeaponBoon',
          label: 'Hestia Attack',
          value: 'HestiaWeaponBoon',
          state: 'impossible',
          selected: true,
          disabled: true,
        },
        sections: [
          {
            key: 'selected-invalid',
            kind: 'selectedInvalid',
            label: 'Current target',
            collapsible: false,
            items: [
              {
                key: 'HestiaWeaponBoon',
                label: 'Hestia Attack',
                value: 'HestiaWeaponBoon',
                state: 'impossible',
                selected: true,
                disabled: true,
              },
            ],
          },
        ],
      },
    };
    const interaction: WorkspaceFountainRarityInteraction = {
      key: semanticAddressKey(outcome),
      owner: outcome,
      intentFor: clearIntent,
      forTarget: () => ({ load: () => domain }),
      traitLabel: (traitKey) => catalog.traits.byKey[traitKey]?.label ?? traitKey,
    };
    const interactions = {
      fountainRarity: new Map([[semanticAddressKey(outcome), interaction]]),
    } as unknown as WorkspaceInteractionCatalog;
    render(
      <Provider store={application.store}>
        <FountainRarityEffectRow control={control} interactions={interactions} />
      </Provider>,
    );
    expect(await screen.findByRole('button', { name: /^Phial target: / })).toBeTruthy();
    expect(screen.queryByText('Needs repair')).toBeNull();
    await act(async () => {
      screen.getByRole('button', { name: 'Clear Phial target' }).click();
    });
    expect(clearIntent).toHaveBeenCalledWith(null);
    application.dispose();
  });

  it('opens the target from its target chip and shows a settled growth as the target before and after', async () => {
    const user = userEvent.setup();
    const application = createApplication();
    const action = createRoomActionAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
      roomActionKey({ kind: 'useFountain' }),
    );
    const outcome = createFountainRarityOutcomeAddress(action);
    const interaction: WorkspaceFountainRarityInteraction = {
      key: semanticAddressKey(outcome),
      owner: outcome,
      intentFor: (targetTraitKey) => ({
        command: { kind: 'ReplaceFountainRarityTarget', outcome, targetTraitKey },
      }),
      forTarget: () => ({
        load: () => ({ targetRequired: true, selectedPossible: true, picker: { sections: [] } }),
      }),
      traitLabel: (traitKey) => catalog.traits.byKey[traitKey]?.label ?? traitKey,
    };
    const interactions = {
      fountainRarity: new Map([[semanticAddressKey(outcome), interaction]]),
    } as unknown as WorkspaceInteractionCatalog;
    const control = (after: 'Common' | 'Heroic'): WorkspaceFountainRarityControl => ({
      address: outcome,
      marker: { address: outcome, assessment: 'assessed', findingCount: 0, focusKey: 'phial' },
      targetTraitKey: 'AresSpecialBoon',
      settledRarity: { before: 'Common', after },
    });
    const label = catalog.traits.byKey.AresSpecialBoon!.label;
    const view = render(
      <Provider store={application.store}>
        <FountainRarityEffectRow control={control('Heroic')} interactions={interactions} />
      </Provider>,
    );
    // The target is the choice: its chip at its rarity before opens the picker; the Phial and
    // the grown result only show.
    const picker = await screen.findByRole('button', { name: `Phial target: ${label}` });
    expect(picker.getAttribute('data-rarity')).toBe('Common');
    const result = screen.getByRole('img', { name: `${label}, Heroic` });
    expect(result.getAttribute('data-rarity')).toBe('Heroic');
    expect(result.closest('button')).toBeNull();
    expect(screen.getByRole('img', { name: 'Aromatic Phial' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aromatic Phial' })).toBeNull();

    // Nothing promoted: the target chip alone, still the picker.
    view.rerender(
      <Provider store={application.store}>
        <FountainRarityEffectRow control={control('Common')} interactions={interactions} />
      </Provider>,
    );
    expect(screen.queryByRole('img', { name: new RegExp(`^${label}, `) })).toBeNull();
    expect(
      screen.getByRole('button', { name: `Phial target: ${label}` }).getAttribute('data-rarity'),
    ).toBe('Common');

    // On the rail the result chip, badged with the Phial, opens the same target picker.
    view.rerender(
      <Provider store={application.store}>
        <FountainRarityEffectRow
          control={control('Heroic')}
          interactions={interactions}
          presentation="chip"
        />
      </Provider>,
    );
    const chip = screen.getByRole('button', { name: `Phial target: ${label}` });
    expect(chip.getAttribute('data-rarity')).toBe('Heroic');
    await user.click(chip);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    application.dispose();
  });

  it('keeps a pending Phial target mounted and disabled until the engine requires one', async () => {
    const application = createApplication();
    const action = createRoomActionAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
      roomActionKey({ kind: 'useFountain' }),
    );
    const outcome = createFountainRarityOutcomeAddress(action);
    const interaction: WorkspaceFountainRarityInteraction = {
      key: semanticAddressKey(outcome),
      owner: outcome,
      intentFor: (targetTraitKey) => ({
        command: { kind: 'ReplaceFountainRarityTarget', outcome, targetTraitKey },
      }),
      forTarget: () => ({ load: () => undefined }),
      traitLabel: (traitKey) => traitKey,
    };
    const interactions = {
      fountainRarity: new Map([[semanticAddressKey(outcome), interaction]]),
    } as unknown as WorkspaceInteractionCatalog;
    render(
      <Provider store={application.store}>
        <FountainRarityEffectRow
          control={{
            address: outcome,
            marker: {
              address: outcome,
              assessment: 'unassessed',
              findingCount: 0,
              focusKey: 'test-phial-pending',
            },
            pending: 'unreached',
          }}
          interactions={interactions}
        />
      </Provider>,
    );
    const picker = await screen.findByRole('button', { name: 'Choose Phial target' });
    expect(picker).toHaveProperty('disabled', true);
    expect(hintOf(picker)).toBe('Waits on an earlier choice.');
    expect(screen.queryByRole('button', { name: 'Clear Phial target' })).toBeNull();
    application.dispose();
  });

  it('explains an evaluated fountain use that has no Phial-eligible boon to target', async () => {
    const application = createApplication();
    const action = createRoomActionAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
      roomActionKey({ kind: 'useFountain' }),
    );
    const outcome = createFountainRarityOutcomeAddress(action);
    const interaction: WorkspaceFountainRarityInteraction = {
      key: semanticAddressKey(outcome),
      owner: outcome,
      intentFor: (targetTraitKey) => ({
        command: { kind: 'ReplaceFountainRarityTarget', outcome, targetTraitKey },
      }),
      forTarget: () => ({
        load: () => ({ targetRequired: false, selectedPossible: true, picker: { sections: [] } }),
      }),
      traitLabel: (traitKey) => traitKey,
    };
    const interactions = {
      fountainRarity: new Map([[semanticAddressKey(outcome), interaction]]),
    } as unknown as WorkspaceInteractionCatalog;
    render(
      <Provider store={application.store}>
        <FountainRarityEffectRow
          control={{
            address: outcome,
            marker: {
              address: outcome,
              assessment: 'assessed',
              findingCount: 0,
              focusKey: 'test-phial-no-target',
            },
            pending: 'noTargetRequired',
          }}
          interactions={interactions}
        />
      </Provider>,
    );
    const picker = await screen.findByRole('button', { name: 'Choose Phial target' });
    expect(picker).toHaveProperty('disabled', true);
    expect(hintOf(picker)).toBe('No Phial-eligible boon to target here.');
    application.dispose();
  });

  it('authors an eligible target through the nested fountain interaction', async () => {
    const user = userEvent.setup();
    const application = createApplication();
    vi.spyOn(application.store, 'dispatch').mockImplementation(() => undefined as never);
    const action = createRoomActionAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
      roomActionKey({ kind: 'useFountain' }),
    );
    const outcome = createFountainRarityOutcomeAddress(action);
    const authorIntent = vi.fn((targetTraitKey: string | null) => ({
      command: {
        kind: 'ReplaceFountainRarityTarget' as const,
        outcome,
        targetTraitKey,
      },
    }));
    const interaction: WorkspaceFountainRarityInteraction = {
      key: semanticAddressKey(outcome),
      owner: outcome,
      intentFor: authorIntent,
      forTarget: () => ({
        load: () => ({
          targetRequired: true,
          selectedPossible: true,
          picker: {
            sections: [
              {
                key: 'eligible',
                kind: 'category',
                label: 'Eligible traits',
                collapsible: false,
                items: [
                  {
                    key: 'ApolloWeaponBoon',
                    label: 'Apollo Attack',
                    value: 'ApolloWeaponBoon',
                    state: 'possible',
                    selected: false,
                    disabled: false,
                  },
                ],
              },
            ],
          },
        }),
      }),
      traitLabel: () => 'Apollo Attack',
    };
    const interactions = {
      fountainRarity: new Map([[semanticAddressKey(outcome), interaction]]),
    } as unknown as WorkspaceInteractionCatalog;
    render(
      <Provider store={application.store}>
        <FountainRarityEffectRow
          control={{
            address: outcome,
            marker: {
              address: outcome,
              assessment: 'assessed',
              findingCount: 0,
              focusKey: 'test-phial-author',
            },
          }}
          interactions={interactions}
        />
      </Provider>,
    );
    // The empty slot is the outcome and opens the picker.
    await user.click(screen.getByRole('button', { name: 'Choose Phial target' }));
    expect(
      screen.getByRole('button', { name: 'Choose Phial target' }).getAttribute('aria-expanded'),
    ).toBe('true');
    await user.click(screen.getByText('Apollo Attack'));
    expect(authorIntent).toHaveBeenCalledWith('ApolloWeaponBoon');
    application.dispose();
  });

  it('publishes the nested target edit through application history and restores it with undo', async () => {
    const user = userEvent.setup();
    const application = createApplication();
    const project = createCompleteFGProject();
    act(() => application.store.dispatch(authoredProjectReplaced(project)));
    const action = createRoomActionAddress(
      goldenFBiome,
      createOccurrenceId('golden-f-preboss-shop:postboss'),
      roomActionKey({ kind: 'useFountain' }),
    );
    const outcome = createFountainRarityOutcomeAddress(action);
    const interaction: WorkspaceFountainRarityInteraction = {
      key: semanticAddressKey(outcome),
      owner: outcome,
      intentFor: (targetTraitKey) => ({
        command: { kind: 'ReplaceFountainRarityTarget', outcome, targetTraitKey },
      }),
      forTarget: () => ({
        load: () => ({
          targetRequired: true,
          selectedPossible: true,
          picker: {
            sections: [
              {
                key: 'eligible',
                kind: 'category',
                label: 'Eligible traits',
                collapsible: false,
                items: [
                  {
                    key: 'ApolloWeaponBoon',
                    label: 'Apollo Attack',
                    value: 'ApolloWeaponBoon',
                    state: 'possible',
                    selected: false,
                    disabled: false,
                  },
                ],
              },
            ],
          },
        }),
      }),
      traitLabel: () => 'Apollo Attack',
    };
    const interactions = {
      fountainRarity: new Map([[semanticAddressKey(outcome), interaction]]),
    } as unknown as WorkspaceInteractionCatalog;
    render(
      <Provider store={application.store}>
        <FountainRarityEffectRow
          control={{
            address: outcome,
            marker: {
              address: outcome,
              assessment: 'assessed',
              findingCount: 0,
              focusKey: 'test-phial-history',
            },
          }}
          interactions={interactions}
        />
      </Provider>,
    );
    const historyBefore = application.store.getState().projectWorkspace.history!.past.length;
    await user.click(screen.getByRole('button', { name: 'Choose Phial target' }));
    await user.click(screen.getByText('Apollo Attack'));
    const selected = application.store.getState().projectWorkspace.history!.present;
    const selectedPostboss = selected.route?.biomes[0]?.topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === action.occurrenceId,
    );
    expect(selectedPostboss?.fountainRarityResult).toEqual({ targetTraitKey: 'ApolloWeaponBoon' });
    expect(application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );
    act(() => application.store.dispatch(authoredProjectUndoRequested()));
    const undone = application.store.getState().projectWorkspace.history!.present;
    const undonePostboss = undone.route?.biomes[0]?.topology?.occurrences.find(
      (candidate) => candidate.occurrenceId === action.occurrenceId,
    );
    expect(undonePostboss?.fountainRarityResult).toBeUndefined();
    application.dispose();
  });
});
