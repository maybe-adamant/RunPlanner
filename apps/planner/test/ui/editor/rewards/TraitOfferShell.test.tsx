// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyProjectCommand,
  semanticAddressKey,
  createTraitAcquisitionTargetAddress,
  type AuthoredTraitOffer,
  type AuthoredTraitOfferTraits,
} from '@run-planner/engine/authored-project';

import {
  createApplication,
  type ApplicationEvaluationEvent,
} from '@planner/composition/createApplication';
import { authoredProjectReplaced } from '@planner/state/projectWorkspaceSlice';
import {
  prepareTraitOptionDomain,
  type TraitOptionDomainProjection,
} from '@planner/projections/rewards/traitDomainProjection';
import type {
  WorkspaceInteractionCatalog,
  WorkspaceTraitOfferInteraction,
} from '@planner/projections/structured-workspace';
import { TraitOfferEditor } from '@planner/ui/editor/rewards/TraitOfferEditor';
import { createGoldenFGHIProject } from '@run-planner/test-fixtures/underworld';
import { loadSurfaceNStoryBoardProject } from '@run-planner/test-fixtures/surface';
import { hintOf } from '@planner-test/support/hints';
import {
  forceApolloRerolledStartProject,
  forceApolloStartTrait,
} from '@planner-test/support/force-apollo-rerolls';
import { dialogFinding, HeaderDialog } from '@planner-test/support/editor-dialog';

/** The published cost schedule a fixture screen hands the tabs. */
const nextCost = (fromCount: number): number => fromCount + 1;

afterEach(cleanup);

describe('ordinary offer shell', () => {
  it.each(['unresolved', 'invalid'] as const)(
    'renders an engine-supplied empty terminal from an %s offer',
    async (state) => {
      const user = userEvent.setup();
      const application = createApplication();
      application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
      const workspace = application.selectStructuredWorkspace(application.store.getState())!;
      const base = [...workspace.interactions.traitOffers.values()].find(
        (entry) => entry.giver.providerKind === 'olympian',
      )!;
      const gold: AuthoredTraitOffer = { kind: 'fallbackGold', giverKey: base.giver.key };
      const onCommit = vi.fn();
      const startingOutcome = vi.fn(() => gold);
      const interaction: WorkspaceTraitOfferInteraction = {
        ...base,
        value: state === 'unresolved' ? null : base.value,
        traitOfferStartingOutcome: startingOutcome,
        appendTraitOfferDraft: () => undefined,
        load: (value = gold) => [
          {
            value,
            evaluation: {
              kind: 'traitOffer',
              result: {
                supported: value === gold,
                assessments: [],
                effectiveLevels: [],
                persephoneLevelBonusMaximums: [],
                persephoneBaseLevels: [],
                jeweledPomLevels: [],
                findings: value === gold ? [] : [{ code: 'traitOfferGenerationUnavailable' }],
              },
            },
          },
        ],
      };
      render(
        <Provider store={application.store}>
          <HeaderDialog>
            <TraitOfferEditor
              address={interaction.owner}
              interactions={{
                ...workspace.interactions,
                traitOffers: new Map([[interaction.key, interaction]]),
              }}
              onCommit={onCommit}
            />
          </HeaderDialog>
        </Provider>,
      );
      if (state === 'invalid')
        await user.click(await screen.findByRole('button', { name: 'Start over' }));
      expect(await screen.findByText('Fallback Gold')).toBeTruthy();
      expect(startingOutcome).toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(
        true,
      );
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Save trait offer' }).hasAttribute('disabled'),
        ).toBe(false),
      );
      await user.click(screen.getByRole('button', { name: 'Save trait offer' }));
      expect(onCommit).toHaveBeenCalledWith(gold);
      application.dispose();
    },
  );

  it('withholds the selected outcome findings the engine marks until a row is picked', async () => {
    const user = userEvent.setup();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (entry) => entry.giver.providerKind === 'olympian' && entry.value?.kind === 'traits',
    )!;
    const start = base.value as AuthoredTraitOfferTraits;
    const interaction: WorkspaceTraitOfferInteraction = {
      ...base,
      value: null,
      traitOfferStartingOutcome: () => start,
      load: (value = start) => [
        {
          value,
          evaluation: {
            kind: 'traitOffer',
            result: {
              supported: false,
              assessments: [],
              effectiveLevels: [],
              persephoneLevelBonusMaximums: [],
              persephoneBaseLevels: [],
              jeweledPomLevels: [],
              findings: [{ code: 'targetedAcquisitionTargetMissing', selectedOutcome: true }],
            },
          },
        },
      ],
    };
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={{
              ...workspace.interactions,
              traitOffers: new Map([[interaction.key, interaction]]),
            }}
          />
        </HeaderDialog>
      </Provider>,
    );
    await screen.findByLabelText('option1 trait');
    expect(dialogFinding(document.body)).toBeUndefined();
    expect(screen.getByText('Pick an option')).toBeTruthy();
    await user.click(screen.getAllByRole('radio', { name: 'Selected' })[0]!);
    await waitFor(() => expect(dialogFinding(document.body)).toBeDefined());
    application.dispose();
  });

  it('repairs a real ordinary draft through short and Gold states without composition locking', async () => {
    const user = userEvent.setup();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const interaction = [...workspace.interactions.traitOffers.values()].find(
      (entry) => entry.giver.providerKind === 'olympian',
    );
    if (interaction?.value?.kind !== 'traits' || interaction.value.options.length !== 3)
      throw new Error('expected a complete ordinary offer');
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={workspace.interactions} />
        </HeaderDialog>
      </Provider>,
    );
    const save = await screen.findByRole('button', { name: 'Save trait offer' });
    // The saved offer opens at rest.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(
        true,
      ),
    );
    expect(save.hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Remove last option' }));
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(true));
    expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(false);
    await waitFor(() =>
      expect(dialogFinding(document.body)).toMatch(/This screen needs a core boon/),
    );
    await user.click(screen.getByRole('button', { name: 'Remove last option' }));
    await user.click(screen.getByRole('button', { name: 'Remove last option' }));
    expect(screen.getByText('Fallback Gold')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Remove last option' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(false);
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Add option' }));
    expect(screen.getByLabelText('option1 trait')).toBeTruthy();
    expect(screen.queryByLabelText('option2 trait')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(false);
    await user.click(await screen.findByRole('button', { name: 'Start over' }));
    // A fresh legal draft: complete and free of findings.
    await waitFor(() => expect(screen.getByLabelText('option3 trait')).toBeTruthy());
    expect(dialogFinding(document.body)).toBeUndefined();
    application.dispose();
  });

  it('offers a rarity picker on a real Infusion row with a ranked rarity domain', async () => {
    const application = createApplication();
    const golden = createGoldenFGHIProject();
    application.store.dispatch(authoredProjectReplaced(golden));
    const offer = [
      ...application
        .selectStructuredWorkspace(application.store.getState())!
        .interactions.traitOffers.values(),
    ].find((entry) => entry.giver.key === 'Apollo' && entry.value?.kind === 'traits')!;
    if (offer.value?.kind !== 'traits') throw new Error('expected an Apollo offer');
    application.store.dispatch(
      authoredProjectReplaced(
        applyProjectCommand(golden, application.catalog, {
          kind: 'ReplaceTraitOffer',
          trait: offer.owner,
          value: {
            ...offer.value,
            options: [
              { traitKey: 'ElementalRallyBoon', rarity: 'Rare' },
              offer.value.options[1]!,
              offer.value.options[2]!,
            ] as AuthoredTraitOfferTraits['options'],
          },
        }),
      ),
    );
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={offer.owner} interactions={workspace.interactions} />
        </HeaderDialog>
      </Provider>,
    );
    const rarity = await screen.findByRole('button', { name: 'option1 rarity' });
    expect(rarity.getAttribute('aria-haspopup')).toBe('listbox');
    expect(screen.queryByLabelText('option1 fixed rarity')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rarify Option 1' })).toBeNull();
    application.dispose();
  });

  it('keeps each rerolled screen on its own tab and saves the screens with the offer', async () => {
    const user = userEvent.setup();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (entry) => entry.giver.providerKind === 'olympian' && entry.value?.kind === 'traits',
    )!;
    if (base.value?.kind !== 'traits') throw new Error('expected an ordinary offer');
    const finalTraits = base.value.options.map((option) => option.traitKey);
    const interaction: WorkspaceTraitOfferInteraction = {
      ...base,
      screenRerolls: {
        count: 0,
        maxCount: 2,
        lockAtMax: 'poolShort',
        nextCost,
        // Four rerolls held at the screen; each reroll costs one more than the last.
        held: (from: number) => 4 - (from * (from + 1)) / 2,
      },
    };
    const onCommit = vi.fn();
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={{
              ...workspace.interactions,
              traitOffers: new Map([[interaction.key, interaction]]),
            }}
            onCommit={onCommit}
          />
        </HeaderDialog>
      </Provider>,
    );
    const tabs = await screen.findByRole('tablist', { name: 'Screens' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Offer']);
    expect(screen.getByRole('button', { name: 'Undo last reroll' }).hasAttribute('disabled')).toBe(
      true,
    );
    await user.click(screen.getByRole('button', { name: 'Reroll, costs 1, 4 left' }));
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Offer', 'Reroll 1']);
    expect(screen.getByRole('tab', { name: 'Reroll 1' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const pickRadios = screen.getAllByRole('radio').length;
    expect(pickRadios).toBeGreaterThan(0);
    await user.click(screen.getByRole('tab', { name: 'Offer' }));
    // Every field stays in place; the pick is disabled with none chosen.
    expect(screen.getAllByRole('radio')).toHaveLength(pickRadios);
    expect(
      (screen.getAllByRole('radio', { name: 'Selected' }) as HTMLInputElement[]).every(
        (radio) => radio.disabled && !radio.checked,
      ),
    ).toBe(true);
    expect(
      screen
        .queryAllByRole('button', { name: /^Rarify / })
        .every((button) => button.hasAttribute('disabled')),
    ).toBe(true);
    expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(true);
    // An earlier screen is read-only until Edit.
    const earlierTrait = screen.getByRole('button', { name: 'option1 trait' }) as HTMLButtonElement;
    expect(earlierTrait.disabled).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Remove last option' }).hasAttribute('disabled'),
    ).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(
      (screen.getByRole('button', { name: 'option1 trait' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      screen.getByRole('button', { name: 'Remove last option' }).hasAttribute('disabled'),
    ).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    // A reroll bans one shown row, so the final screen needs a row of the earlier one gone.
    await user.click(screen.getByRole('tab', { name: 'Reroll 1' }));
    const save = screen.getByRole('button', { name: 'Save trait offer' });
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(true));
    await user.click(screen.getByLabelText('option1 trait'));
    const replacement = (await screen.findAllByRole('option')).find(
      (option) =>
        option.getAttribute('aria-disabled') !== 'true' &&
        option.getAttribute('aria-selected') !== 'true',
    )!;
    await user.click(replacement);
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(false));
    await user.click(save);
    const saved = onCommit.mock.lastCall?.[0] as AuthoredTraitOfferTraits;
    expect(
      saved.rerolledScreens?.map((entry) => entry?.options.map((row) => row.traitKey)),
    ).toEqual([finalTraits]);
    expect(saved.options[0]?.traitKey).not.toBe(finalTraits[0]);
    await user.click(screen.getByRole('button', { name: 'Reroll, costs 2, 3 left' }));
    // Short of the next cost, the button shows the numbers greyed and needs no hint.
    const atMax = screen.getByRole('button', { name: 'Reroll, costs 3, 1 left' });
    expect(atMax.hasAttribute('disabled')).toBe(true);
    expect(atMax.textContent).toBe('· 1(−3)');
    expect(hintOf(atMax)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Undo last reroll' }));
    await user.click(screen.getByRole('button', { name: 'Undo last reroll' }));
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Offer']);
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(false));
    await user.click(save);
    expect((onCommit.mock.lastCall?.[0] as AuthoredTraitOfferTraits).rerolledScreens).toEqual([]);
    application.dispose();
  });

  async function openRerolledOffer(
    find: (entry: WorkspaceTraitOfferInteraction) => boolean,
    screens: (
      offer: AuthoredTraitOfferTraits,
    ) => NonNullable<AuthoredTraitOfferTraits['rerolledScreens']>,
    project = createGoldenFGHIProject(),
  ) {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (entry) => find(entry) && entry.value?.kind === 'traits',
    )!;
    if (base.value?.kind !== 'traits') throw new Error('expected a trait offer');
    const value = { ...base.value, rerolledScreens: screens(base.value) };
    const interaction: WorkspaceTraitOfferInteraction = {
      ...base,
      value,
      screenRerolls: { count: 1, maxCount: 3, lockAtMax: 'poolShort', nextCost },
    };
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={{
              ...workspace.interactions,
              traitOffers: new Map([[interaction.key, interaction]]),
            }}
            onCommit={() => undefined}
          />
        </HeaderDialog>
      </Provider>,
    );
    const save = await screen.findByRole('button', { name: 'Save trait offer' });
    const feedbackText = () => dialogFinding(document.body) ?? '';
    return { application, save, feedbackText };
  }

  it('blocks Save on a coreless earlier screen and shows its finding on that tab only', async () => {
    const user = userEvent.setup();
    const { application, save, feedbackText } = await openRerolledOffer(
      (entry) => entry.giver.providerKind === 'olympian',
      () => [
        {
          options: [
            { traitKey: 'ApolloRetaliateBoon', rarity: 'Common' },
            { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
            { traitKey: 'BlindChanceBoon', rarity: 'Common' },
          ],
        },
      ],
    );
    const offerTab = screen.getByRole('tab', { name: 'Offer' });
    await waitFor(() => expect(offerTab.getAttribute('data-has-findings')).toBe('true'));
    expect(save.hasAttribute('disabled')).toBe(true);
    expect(feedbackText()).not.toContain('This screen needs a core boon');
    expect(feedbackText()).toContain('Offer needs a fix.');
    await user.click(offerTab);
    // The screen's cause, then the row's own finding, which names the row once.
    expect(feedbackText()).toBe('This screen needs a core boon (1 more)');
    const row = screen.getByLabelText('option3 trait').closest('[data-has-findings]');
    expect(row?.getAttribute('data-has-findings')).toBe('true');
    application.dispose();
  });

  it('blocks Save on an unset earlier screen and names it on its tab', async () => {
    const user = userEvent.setup();
    const { application, save, feedbackText } = await openRerolledOffer(
      (entry) => entry.giver.providerKind === 'olympian',
      () => [null],
    );
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Offer' }).getAttribute('data-has-findings')).toBe(
        'true',
      ),
    );
    expect(save.hasAttribute('disabled')).toBe(true);
    expect(feedbackText()).not.toContain('Choose what this reroll showed');
    await user.click(screen.getByRole('tab', { name: 'Offer' }));
    expect(feedbackText()).toContain('Choose what this reroll showed');
    application.dispose();
  });

  it('flags an NPC screen that repeats its earlier screen on the final tab', async () => {
    const { application, save, feedbackText } = await openRerolledOffer(
      (entry) => entry.giver.providerKind === 'npc',
      (offer) => [
        {
          options: offer.options.map(({ traitKey, rarity }) => ({
            traitKey,
            ...(rarity === undefined ? {} : { rarity }),
          })),
        },
      ],
    );
    await waitFor(() =>
      expect(feedbackText()).toContain('One of the previous items is always replaced'),
    );
    expect(save.hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('tab', { name: 'Reroll 1' }).getAttribute('data-has-findings')).toBe(
      'true',
    );
    application.dispose();
  });

  it('rerolls a Fallback Gold final, leaving an empty earlier screen shown as Gold', async () => {
    const user = userEvent.setup();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (entry) => entry.giver.providerKind === 'olympian' && entry.value?.kind === 'traits',
    )!;
    if (base.value?.kind !== 'traits') throw new Error('expected an ordinary offer');
    const rows = base.value.options.map(({ traitKey, rarity }) => ({
      traitKey,
      ...(rarity === undefined ? {} : { rarity }),
    }));
    const interaction: WorkspaceTraitOfferInteraction = {
      ...base,
      value: {
        kind: 'fallbackGold',
        giverKey: base.giver.key,
        rerolledScreens: [{ options: rows }],
      },
      screenRerolls: { count: 1, maxCount: 3, lockAtMax: 'poolShort', nextCost },
    };
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={{
              ...workspace.interactions,
              traitOffers: new Map([[interaction.key, interaction]]),
            }}
            onCommit={() => undefined}
          />
        </HeaderDialog>
      </Provider>,
    );
    expect(await screen.findByText('Fallback Gold')).toBeTruthy();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Offer', 'Reroll 1']);
    await user.click(screen.getByRole('button', { name: 'Reroll, costs 2' }));
    await user.click(screen.getByRole('tab', { name: 'Reroll 1' }));
    expect(screen.getByText('Fallback Gold')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'option1 trait' })).toBeNull();
    // Under Edit, an empty earlier screen can take rows.
    expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Add option' }));
    expect(screen.getByRole('button', { name: 'option1 trait' })).toBeTruthy();
    expect(screen.queryByText('Fallback Gold')).toBeNull();
    // The row offers the giver's whole domain, not only traits already on a screen.
    await user.click(screen.getByRole('button', { name: 'option1 trait' }));
    const choices = (await screen.findAllByRole('option')).filter(
      (option) => option.getAttribute('aria-disabled') !== 'true',
    );
    expect(choices.length).toBeGreaterThan(1);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Remove last option' }));
    expect(screen.getByText('Fallback Gold')).toBeTruthy();
    application.dispose();
  });

  /** Opens the Force Apollo opening screen's editor, rerolled once per entry of `earlier`. */
  async function openForceApolloOffer(
    earlier: Parameters<typeof forceApolloRerolledStartProject>[0],
  ) {
    const project = forceApolloRerolledStartProject(earlier);
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const interaction = workspace.interactions.traitOffers.get(
      semanticAddressKey(forceApolloStartTrait),
    )!;
    const onCommit = vi.fn();
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={forceApolloStartTrait}
            interactions={workspace.interactions}
            onCommit={onCommit}
          />
        </HeaderDialog>
      </Provider>,
    );
    const save = await screen.findByRole('button', { name: 'Save trait offer' });
    const rarify = () =>
      screen.getAllByRole('button', { name: /^Rarify / }) as readonly HTMLButtonElement[];
    // Without a use left Rarify is hidden or disabled.
    const rarifyLocked = () =>
      (screen.queryAllByRole('button', { name: /^Rarify / }) as HTMLButtonElement[]).every(
        (button) => button.disabled,
      );
    const effective = (index: number) =>
      screen.getAllByLabelText('Final trait values')[index]?.textContent;
    return { application, effective, interaction, onCommit, project, rarify, rarifyLocked, save };
  }

  it("moves the final screen's Rarify clicks to the screen a reroll leaves behind", async () => {
    const user = userEvent.setup();
    const { application, effective, onCommit, rarify, rarifyLocked, save } =
      await openForceApolloOffer([]);
    await waitFor(() => expect(rarify()[1]!.disabled).toBe(false));
    await user.click(rarify()[1]!);
    await waitFor(() => expect(effective(1)).toContain('· Rare'));
    await user.click(screen.getByRole('button', { name: /^Reroll, costs 1, \d+ left$/ }));
    // The final screen starts unclicked; the keepsake's one use went to the earlier screen.
    await waitFor(() => expect(effective(1)).toContain('· Common'));
    expect(rarifyLocked()).toBe(true);
    // A reroll bans one shown row, so the final screen needs a row of the earlier one gone.
    await user.click(screen.getByLabelText('option1 trait'));
    const replacement = (await screen.findAllByRole('option')).find(
      (option) =>
        option.getAttribute('aria-disabled') !== 'true' &&
        option.getAttribute('aria-selected') !== 'true',
    )!;
    await user.click(replacement);
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(false));
    await user.click(screen.getByRole('tab', { name: 'Offer' }));
    await waitFor(() => expect(effective(1)).toContain('· Rare'));
    expect(rarifyLocked()).toBe(true);
    await user.click(save);
    const saved = onCommit.mock.lastCall?.[0] as AuthoredTraitOfferTraits;
    expect(saved.rarificationActions).toEqual([]);
    expect(saved.rerolledScreens?.map((entry) => entry?.rarificationActions)).toEqual([
      ['option2'],
    ]);
    application.dispose();
  });

  it('rarifies a row of an earlier screen under Edit and saves the click with that screen', async () => {
    const user = userEvent.setup();
    const { application, effective, interaction, onCommit, project, rarify, rarifyLocked, save } =
      await openForceApolloOffer([[]]);
    await waitFor(() => expect(rarify()[1]!.disabled).toBe(false));
    await user.click(screen.getByRole('tab', { name: 'Offer' }));
    expect(rarifyLocked()).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(rarify()[1]!.disabled).toBe(false));
    await user.click(rarify()[1]!);
    await waitFor(() => expect(effective(1)).toContain('· Rare'));
    // The keepsake's one use is spent.
    await waitFor(() => expect(rarifyLocked()).toBe(true));
    await user.click(screen.getByRole('tab', { name: 'Reroll 1' }));
    await waitFor(() => expect(rarifyLocked()).toBe(true));
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(false));
    await user.click(save);
    const saved = onCommit.mock.lastCall?.[0] as AuthoredTraitOfferTraits;
    expect(saved.rerolledScreens?.map((entry) => entry?.rarificationActions)).toEqual([
      ['option2'],
    ]);
    const { command } = interaction.intentFor(saved);
    expect(command.kind).toBe('ReplaceTraitOffer');
    const next = applyProjectCommand(project, application.catalog, command);
    expect(next).not.toBe(project);
    application.dispose();
  });

  it('does not evaluate trait eligibility during render', () => {
    const events: ApplicationEvaluationEvent[] = [];
    const application = createApplication({
      observeEvaluationWork: (event) => events.push(event),
    });
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const interaction = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.giver.providerKind !== 'hammer',
    );
    if (interaction === undefined) throw new Error('trait offer interaction is missing');
    events.length = 0;

    renderToStaticMarkup(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={workspace.interactions} />
        </HeaderDialog>
      </Provider>,
    );

    expect(events.filter((event) => event?.kind === 'queryBatch')).toEqual([]);
    application.dispose();
  });

  it('does not render a generic Death Defiance control in an offer draft', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.giver.providerKind !== 'hammer',
    );
    if (base === undefined) throw new Error('trait offer interaction is missing');
    const interaction = base;
    const interactions = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as WorkspaceInteractionCatalog;
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={interactions}
            onCommit={vi.fn()}
          />
        </HeaderDialog>
      </Provider>,
    );

    expect(screen.queryByLabelText('Death Defiance condition met')).toBeNull();
    application.dispose();
  });

  it("notes a preferred Medea draft's Death Defiance offer condition without a finding", async () => {
    const application = createApplication();
    const project = loadSurfaceNStoryBoardProject();
    application.store.dispatch(authoredProjectReplaced(project));
    const initialWorkspace = application.selectStructuredWorkspace(application.store.getState())!;
    const initial = [...initialWorkspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.giver.key === 'Medea',
    );
    if (initial === undefined || initial.value?.kind !== 'traits')
      throw new Error('Medea trait offer interaction is missing');
    const invalidProject = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceTraitOffer',
      trait: initial.owner,
      value: {
        ...initial.value,
        options: [
          { traitKey: 'DeathDefianceRetaliateCurse' },
          initial.value.options[1]!,
          initial.value.options[2]!,
        ] as AuthoredTraitOfferTraits['options'],
      },
    });
    application.store.dispatch(authoredProjectReplaced(invalidProject));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const interaction = workspace.interactions.traitOffers.get(initial.key);
    if (interaction === undefined) throw new Error('edited Medea trait interaction is missing');
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={workspace.interactions} />
        </HeaderDialog>
      </Provider>,
    );

    // At rest, with no finding the note could add.
    expect(
      (screen.getByRole('button', { name: 'Save trait offer' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(dialogFinding(document.body)).toBeUndefined();
    const note = screen
      .getByText("Malice in Kind's offer depends on Death Defiance")
      .closest('.trait-offer-note');
    expect(note).not.toBeNull();
    expect(note?.textContent).toContain('Make sure you meet its offer condition.');
    // A note is not a finding.
    expect(dialogFinding(document.body)).toBeUndefined();
    expect(document.querySelector('[data-has-findings="true"]')).toBeNull();
    expect(workspace.marker.findingCount).toBe(initialWorkspace.marker.findingCount);
    application.dispose();
  });

  it('loads one focused option domain only when its contextual picker opens', async () => {
    const events: ApplicationEvaluationEvent[] = [];
    const application = createApplication({
      observeEvaluationWork: (event) => events.push(event),
    });
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const interaction = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.giver.providerKind !== 'hammer',
    );
    if (interaction?.value?.kind !== 'traits')
      throw new Error('trait offer interaction is missing');
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={workspace.interactions} />
        </HeaderDialog>
      </Provider>,
    );
    events.length = 0;
    const trigger = screen.getByLabelText('option1 trait');
    await user.click(trigger);

    const batches = events.filter((event) => event.kind === 'queryBatch');
    const prepared = prepareTraitOptionDomain(
      application.catalog,
      interaction.giver,
      interaction.value,
      'option1',
    );
    expect(batches).toHaveLength(1);
    expect(batches[0]).toEqual(expect.objectContaining({ queryCount: prepared.variants.length }));

    await user.click(trigger);
    await user.click(screen.getByLabelText('option1 rarity'));
    expect(events.filter((event) => event.kind === 'queryBatch')).toEqual(batches);
    await user.click(screen.getByLabelText('option1 rarity'));
    await user.click(trigger);
    expect(events.filter((event) => event.kind === 'queryBatch')).toEqual(batches);
    application.dispose();
  });

  it('ignores a late focused-domain result after a sibling draft revision', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const interaction = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.giver.providerKind !== 'hammer',
    );
    if (interaction === undefined || interaction.value?.kind !== 'traits')
      throw new Error('ranked trait interaction is missing');
    const trait = interaction.value.options[0]?.traitKey;
    if (trait === undefined) throw new Error('trait offer fixture is missing option1');
    const domain = (label: string): TraitOptionDomainProjection =>
      Object.freeze({
        candidates: Object.freeze([]),
        preferredOptionFor: () => undefined,
        rarityPickerFor: () => undefined,
        traitPicker: Object.freeze({
          sections: Object.freeze([
            Object.freeze({
              collapsible: false,
              items: Object.freeze([
                Object.freeze({
                  disabled: false,
                  key: label,
                  label,
                  selected: true,
                  state: 'possible' as const,
                  value: trait,
                }),
              ]),
              key: label,
              kind: 'category' as const,
              label: 'Available',
            }),
          ]),
        }),
      });
    const stale = domain('Old draft trait');
    const current = domain('Current draft trait');
    let resolveStale: (value: TraitOptionDomainProjection) => void = () => undefined;
    let resolveCurrent: (value: TraitOptionDomainProjection) => void = () => undefined;
    const staleResult = new Promise<TraitOptionDomainProjection>((resolve) => {
      resolveStale = resolve;
    });
    const currentResult = new Promise<TraitOptionDomainProjection>((resolve) => {
      resolveCurrent = resolve;
    });
    const interactions = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map<string, WorkspaceTraitOfferInteraction>(
        [...workspace.interactions.traitOffers.entries()].map(([key, candidate]) =>
          candidate !== interaction
            ? [key, candidate]
            : [
                key,
                Object.freeze({
                  ...candidate,
                  optionDomain: (value: AuthoredTraitOffer) =>
                    Object.freeze({
                      load: () =>
                        value.kind === 'traits' && value.selectedOptionKey === 'option1'
                          ? staleResult
                          : currentResult,
                      children: Object.freeze([]),
                    }),
                }),
              ],
        ),
      ),
    });
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={interactions as WorkspaceInteractionCatalog}
          />
        </HeaderDialog>
      </Provider>,
    );

    const traitTrigger = screen.getByLabelText('option1 trait');
    await user.click(traitTrigger);
    await user.click(screen.getAllByLabelText('Selected')[1]!);
    await user.click(screen.getByLabelText('option1 trait'));

    await act(async () => resolveStale(stale));
    expect(screen.queryByText('Old draft trait')).toBeNull();
    await act(async () => resolveCurrent(current));
    expect(screen.getByText('Current draft trait')).toBeTruthy();
    application.dispose();
  });

  it('renders the selected targeted acquisition step before loading and saves its exact target', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.giver.providerKind !== 'hammer',
    );
    const hera = application.catalog.traitGivers.byKey.Hera;
    const targetLabel = application.catalog.traits.byKey.ApolloCastBoon?.label;
    if (base === undefined || hera === undefined || targetLabel === undefined) {
      throw new Error('targeted trait editor fixtures are missing');
    }
    const authored = Object.freeze({
      kind: 'traits',
      giverKey: 'Hera',
      options: Object.freeze([
        Object.freeze({ traitKey: 'BoonDecayBoon', rarity: 'Common' as const }),
        Object.freeze({ traitKey: 'HeraWeaponBoon', rarity: 'Common' as const }),
        Object.freeze({ traitKey: 'HeraSpecialBoon', rarity: 'Common' as const }),
      ]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1' as const,
    });
    let targetLoadableCount = 0;
    const interaction = Object.freeze({
      ...base,
      choices: Object.freeze(
        hera.traitKeys.map((traitKey) =>
          Object.freeze({
            label: application.catalog.traits.byKey[traitKey]?.label ?? traitKey,
            value: traitKey,
          }),
        ),
      ),
      giver: hera,
      load: (value: AuthoredTraitOffer = authored) =>
        Object.freeze([
          Object.freeze({
            value,
            evaluation: Object.freeze({
              kind: 'traitOffer' as const,
              result: Object.freeze({
                assessments: Object.freeze([]),
                persephoneLevelBonusMaximums: Object.freeze([]),
                persephoneBaseLevels: [],
                jeweledPomLevels: [],
                effectiveLevels: Object.freeze([]),
                findings: Object.freeze(
                  value.kind === 'traits' && value.options[0]?.targetTraitKey === undefined
                    ? [
                        Object.freeze({
                          code: 'targetedAcquisitionTargetMissing' as const,
                          traitKey: 'BoonDecayBoon',
                        }),
                      ]
                    : [],
                ),
                supported:
                  value.kind === 'traits' && value.options[0]?.targetTraitKey !== undefined,
              }),
            }),
          }),
        ]),
      optionDomain: (value: AuthoredTraitOffer, optionKey: 'option1' | 'option2' | 'option3') => {
        if (value.kind !== 'traits') throw new Error('traits expected');
        const option = value.options[0]!;
        const ownsTarget = optionKey === 'option1' && option.traitKey === 'BoonDecayBoon';
        const targetAddress = createTraitAcquisitionTargetAddress(base.owner, optionKey);
        return Object.freeze({
          children: ownsTarget
            ? Object.freeze([
                Object.freeze({
                  child: Object.freeze({
                    kind: 'traitAcquisitionTarget' as const,
                    address: targetAddress,
                    marker: Object.freeze({
                      address: targetAddress,
                      assessment: 'blocked' as const,
                      findingCount: 1,
                      focusKey: semanticAddressKey(targetAddress),
                    }),
                    optionKey,
                    traitKey: option.traitKey,
                    authoredComplete: option.targetTraitKey !== undefined,
                    ...(option.targetTraitKey === undefined
                      ? {}
                      : { targetTraitKey: option.targetTraitKey }),
                  }),
                  forOffer: () => {
                    targetLoadableCount += 1;
                    return Object.freeze({
                      load: () =>
                        Object.freeze({
                          targetPicker: Object.freeze({
                            sections: Object.freeze([
                              Object.freeze({
                                collapsible: false,
                                items: Object.freeze([
                                  Object.freeze({
                                    disabled: false,
                                    key: 'ApolloCastBoon',
                                    label: targetLabel,
                                    selected: option.targetTraitKey === 'ApolloCastBoon',
                                    state: 'possible' as const,
                                    value: 'ApolloCastBoon',
                                  }),
                                ]),
                                key: 'category:available',
                                kind: 'category' as const,
                                label: 'Available',
                              }),
                            ]),
                          }),
                        }),
                    });
                  },
                  update: (draft: AuthoredTraitOfferTraits, targetTraitKey: string) => ({
                    ...draft,
                    options: Object.freeze([
                      { ...draft.options[0]!, targetTraitKey },
                      ...draft.options.slice(1),
                    ]) as AuthoredTraitOfferTraits['options'],
                  }),
                }),
              ])
            : Object.freeze([]),
          load: () =>
            Object.freeze({
              candidates: Object.freeze([]),
              preferredOptionFor: () => undefined,
              rarityPickerFor: () => undefined,
              traitPicker: Object.freeze({ sections: Object.freeze([]) }),
            }),
        });
      },
      traitLabel: (traitKey: string) =>
        application.catalog.traits.byKey[traitKey]?.label ?? traitKey,
      value: authored,
    }) satisfies WorkspaceTraitOfferInteraction;
    const interactions = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as WorkspaceInteractionCatalog;
    const user = userEvent.setup();
    const { rerender } = render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={interactions}
            onCommit={vi.fn()}
          />
        </HeaderDialog>
      </Provider>,
    );

    const target = screen.getByLabelText('option1 acquisition target');
    expect(target.closest('.trait-offer-option')).toBeNull();
    expect(target.closest('[aria-label="Selected trait outcome"]')).not.toBeNull();
    expect(screen.getAllByRole('group', { name: /Option/ })).toHaveLength(3);
    expect(target.textContent).toContain('Choose an equipped trait');
    expect(targetLoadableCount).toBe(1);
    const rerenderCommit = vi.fn();
    rerender(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={interactions}
            onCommit={rerenderCommit}
          />
        </HeaderDialog>
      </Provider>,
    );
    expect(targetLoadableCount).toBe(1);
    expect(
      (screen.getByRole('button', { name: 'Save trait offer' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.click(target);
    await user.click(await screen.findByRole('option', { name: targetLabel }));
    const save = screen.getByRole('button', { name: 'Save trait offer' }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    await user.click(save);
    expect(rerenderCommit).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.arrayContaining([
          expect.objectContaining({
            traitKey: 'BoonDecayBoon',
            targetTraitKey: 'ApolloCastBoon',
          }),
        ]),
      }),
    );
    application.dispose();
  });

  it('does not render a rarity picker for rarityless Icarus offers', () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()][0];
    const icarus = application.catalog.traitGivers.byKey.Icarus;
    if (base === undefined || icarus === undefined) {
      throw new Error('Icarus trait editor fixtures are missing');
    }
    const value: AuthoredTraitOfferTraits = Object.freeze({
      kind: 'traits',
      giverKey: 'Icarus',
      options: Object.freeze([
        Object.freeze({ traitKey: 'FocusAttackDamageTrait' }),
        Object.freeze({ traitKey: 'FocusSpecialDamageTrait' }),
        Object.freeze({ traitKey: 'OmegaExplodeBoon' }),
      ]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1' as const,
    });
    const interaction = Object.freeze({
      ...base,
      choices: Object.freeze(
        icarus.traitKeys.map((traitKey) =>
          Object.freeze({
            label: application.catalog.traits.byKey[traitKey]?.label ?? traitKey,
            value: traitKey,
          }),
        ),
      ),
      giver: icarus,
      load: () =>
        Object.freeze([
          Object.freeze({
            value,
            evaluation: Object.freeze({
              kind: 'traitOffer' as const,
              result: Object.freeze({
                assessments: Object.freeze([]),
                persephoneLevelBonusMaximums: Object.freeze([]),
                persephoneBaseLevels: [],
                jeweledPomLevels: [],
                effectiveLevels: Object.freeze([]),
                findings: Object.freeze([]),
                supported: true,
              }),
            }),
          }),
        ]),
      optionDomain: () =>
        Object.freeze({
          children: Object.freeze([]),
          load: () =>
            Object.freeze({
              candidates: Object.freeze([]),
              preferredOptionFor: () => undefined,
              rarityPickerFor: () => undefined,
              traitPicker: Object.freeze({ sections: Object.freeze([]) }),
            }),
        }),
      value,
    }) satisfies WorkspaceTraitOfferInteraction;
    const interactions: WorkspaceInteractionCatalog = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as unknown as WorkspaceInteractionCatalog;

    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={interactions as WorkspaceInteractionCatalog}
          />
        </HeaderDialog>
      </Provider>,
    );

    expect(screen.getByLabelText('option1 trait')).toBeTruthy();
    expect(screen.queryByLabelText('option1 rarity')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Select Fallback Gold' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove last option' })).toBeNull();
    application.dispose();
  });

  it('renders a fixed high-tier rarity as read-only instead of a picker', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.giver.providerKind === 'olympian',
    );
    if (base === undefined) throw new Error('Olympian trait editor fixture is missing');
    const value: AuthoredTraitOfferTraits = Object.freeze({
      kind: 'traits',
      giverKey: base.giver.key,
      options: Object.freeze([
        Object.freeze({ traitKey: 'LightningVulnerabilityBoon', rarity: 'Duo' }),
      ]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1',
    });
    const interaction = Object.freeze({
      ...base,
      value,
      load: (draft: AuthoredTraitOffer = value) =>
        Object.freeze([
          Object.freeze({
            value: draft,
            evaluation: Object.freeze({
              kind: 'traitOffer' as const,
              result: Object.freeze({
                assessments: Object.freeze([]),
                persephoneLevelBonusMaximums: Object.freeze([]),
                persephoneBaseLevels: [],
                jeweledPomLevels: [],
                effectiveLevels: Object.freeze([]),
                findings: Object.freeze([]),
                supported: draft.kind !== 'fallbackGold',
              }),
            }),
          }),
        ]),
      optionDomain: () =>
        Object.freeze({
          children: Object.freeze([]),
          load: () =>
            Object.freeze({
              candidates: Object.freeze([]),
              preferredOptionFor: () => undefined,
              rarityPickerFor: () => undefined,
              traitPicker: Object.freeze({ sections: Object.freeze([]) }),
            }) satisfies TraitOptionDomainProjection,
        }),
    }) satisfies WorkspaceTraitOfferInteraction;
    const interactions: WorkspaceInteractionCatalog = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as unknown as WorkspaceInteractionCatalog;

    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={interactions} />
        </HeaderDialog>
      </Provider>,
    );

    const fixedRarity = await screen.findByLabelText('option1 fixed rarity');
    expect(fixedRarity.classList.contains('field-control')).toBe(true);
    expect(fixedRarity.textContent).toBe('RarityDuo');
    expect(screen.queryByLabelText('option1 rarity')).toBeNull();
    application.dispose();
  });

  it('keeps ordinary offer-shape actions visible but disabled when no structural draft is available', () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.value?.kind === 'traits',
    );
    if (base === undefined || base.value?.kind !== 'traits') {
      throw new Error('traits interaction is missing');
    }
    const value = Object.freeze({
      ...base.value,
      options: Object.freeze([
        base.value.options[0]!,
        base.value.options[1]!,
      ]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option2' as const,
    });
    const interaction = Object.freeze({
      ...base,
      value,
      load: (draft = value) => base.load(draft),
      appendTraitOfferDraft: () => undefined,
      removeTraitOfferDraft: () => undefined,
    });
    const interactions: WorkspaceInteractionCatalog = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as unknown as WorkspaceInteractionCatalog;
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={interactions} />
        </HeaderDialog>
      </Provider>,
    );

    expect(screen.getByLabelText('option1 trait')).toBeTruthy();
    expect(screen.getByLabelText('option2 trait')).toBeTruthy();
    expect(screen.queryByLabelText('option3 trait')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Remove last option' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'Select Fallback Gold' })).toBeNull();
    application.dispose();
  });

  it('uses engine-backed append and fallback drafts without rendering fallback child controls', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.value?.kind === 'traits',
    );
    if (base === undefined || base.value?.kind !== 'traits') {
      throw new Error('traits interaction is missing');
    }
    const one = Object.freeze({
      ...base.value,
      options: Object.freeze([base.value.options[0]!]) as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1' as const,
    });
    const two = Object.freeze({
      ...one,
      options: Object.freeze([
        one.options[0]!,
        base.value.options[1]!,
      ]) as AuthoredTraitOfferTraits['options'],
    });
    const append = vi.fn((draft: AuthoredTraitOffer) =>
      draft.kind === 'fallbackGold'
        ? one
        : draft.kind === 'traits' && draft.options.length === 1
          ? two
          : undefined,
    );
    const removeDraft = vi.fn((draft: AuthoredTraitOfferTraits) =>
      draft.options.length === 1
        ? Object.freeze({ kind: 'fallbackGold' as const, giverKey: draft.giverKey })
        : one,
    );
    const starting = vi.fn(() => one);
    const interaction = Object.freeze({
      ...base,
      value: one,
      load: (draft: AuthoredTraitOffer = one) =>
        Object.freeze([
          Object.freeze({
            value: draft,
            evaluation: Object.freeze({
              kind: 'traitOffer' as const,
              result: Object.freeze({
                assessments: Object.freeze([]),
                persephoneLevelBonusMaximums: Object.freeze([]),
                persephoneBaseLevels: [],
                jeweledPomLevels: [],
                effectiveLevels: Object.freeze([]),
                findings: Object.freeze([]),
                supported: true,
              }),
            }),
          }),
        ]),
      appendTraitOfferDraft: append,
      removeTraitOfferDraft: removeDraft,
      traitOfferStartingOutcome: starting,
    });
    const interactions: WorkspaceInteractionCatalog = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as unknown as WorkspaceInteractionCatalog;
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={interactions} />
        </HeaderDialog>
      </Provider>,
    );

    const actions = await screen.findByRole('group', { name: 'Offer shape actions' });
    const add = within(actions).getByRole('button', { name: 'Add option' });
    const firstTrait = screen.getByLabelText('option1 trait');
    expect(
      firstTrait.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(add.classList.contains('quiet-action')).toBe(true);
    expect(add.classList.contains('action-compact')).toBe(true);
    await user.click(add);
    expect(append).toHaveBeenCalledWith(one);
    expect(screen.getByLabelText('option2 trait')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add option' }).hasAttribute('disabled')).toBe(true);
    const remove = await screen.findByRole('button', { name: 'Remove last option' });
    expect(remove.className).toBe(add.className);
    await user.click(remove);
    expect(screen.queryByLabelText('option2 trait')).toBeNull();
    expect((screen.getByLabelText('Selected') as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Remove last option' }));
    expect(screen.getByText('Fallback Gold')).toBeTruthy();
    expect(screen.queryByLabelText('option1 trait')).toBeNull();
    expect(screen.queryByLabelText('Death Defiance condition met')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Remove last option' }).hasAttribute('disabled'),
    ).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Add option' }));
    expect(screen.getByLabelText('option1 trait')).toBeTruthy();
    expect(starting).not.toHaveBeenCalled();
    application.dispose();
  });

  it.each([false, true])(
    'shows an unknown level on each Olympian row without candidate feedback (Persephone: %s)',
    (persephoneEquipped) => {
      const application = createApplication();
      const project = createGoldenFGHIProject();
      application.store.dispatch(
        authoredProjectReplaced({
          ...project,
          route: {
            ...project.route,
            loadout: {
              ...project.route.loadout,
              ...(persephoneEquipped
                ? { weaponKey: 'WeaponLob', aspectKey: 'LobImpulseAspect' }
                : {}),
            },
          },
        }),
      );
      const workspace = application.selectStructuredWorkspace(application.store.getState())!;
      const base = [...workspace.interactions.traitOffers.values()].find(
        (candidate) => candidate.value?.kind === 'traits',
      )!;
      const interaction = { ...base, load: () => [] };
      render(
        <Provider store={application.store}>
          <HeaderDialog>
            <TraitOfferEditor
              address={interaction.owner}
              interactions={{
                ...workspace.interactions,
                traitOffers: new Map([[interaction.key, interaction]]),
              }}
            />
          </HeaderDialog>
        </Provider>,
      );

      expect(screen.queryAllByText('N/A')).toHaveLength(3);
      expect(screen.queryByRole('button', { name: /Persephone roll/ })).toBeNull();
      application.dispose();
    },
  );

  it('displays native Persephone rolls while preserving the encoded complete offer', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.value?.kind === 'traits',
    );
    if (base === undefined || base.value?.kind !== 'traits') {
      throw new Error('traits interaction is missing');
    }
    const value = base.value;
    const interaction = Object.freeze({
      ...base,
      showPersephoneBonus: true,
      load: (draft: AuthoredTraitOffer = value) =>
        Object.freeze([
          Object.freeze({
            value: draft,
            evaluation: Object.freeze({
              kind: 'traitOffer' as const,
              result: Object.freeze({
                assessments: Object.freeze([]),
                callingCard: Object.freeze({
                  effectiveRarities: Object.freeze(['Common', 'Common', 'Common'] as const),
                  invalidActionIndexes: Object.freeze([]),
                  rarifiableOptionKeys: Object.freeze([]),
                }),
                effectiveLevels: Object.freeze([6, undefined, 2]),
                findings: Object.freeze([]),
                persephoneLevelBonusMaximums: Object.freeze([5, undefined, undefined]),
                persephoneBaseLevels: Object.freeze([1, undefined, undefined]),
                jeweledPomLevels: [],
                supported: true,
              }),
            }),
          }),
        ]),
    });
    const interactions: WorkspaceInteractionCatalog = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as unknown as WorkspaceInteractionCatalog;
    const onCommit = vi.fn();
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor
            address={interaction.owner}
            interactions={interactions}
            onCommit={onCommit}
          />
        </HeaderDialog>
      </Provider>,
    );

    const summaries = await screen.findAllByLabelText('Final trait values');
    expect(summaries[0]?.textContent).toContain('Lvl 6');
    expect(screen.getAllByText('N/A')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Persephone roll/ })).toHaveLength(1);
    const bonus = screen.getByRole('button', { name: 'option1 Persephone roll' });
    expect(
      (screen.getByRole('button', { name: 'Save trait offer' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.click(bonus);
    expect(screen.getAllByRole('option')).toHaveLength(6);
    await user.click(screen.getByRole('option', { name: /^Roll 5 · / }));
    await user.click(screen.getByRole('button', { name: 'Save trait offer' }));

    expect(onCommit).toHaveBeenCalledWith(
      expect.objectContaining({
        options: [
          expect.objectContaining({
            persephoneLevelBonus: 5,
          }),
          value.options[1],
          value.options[2],
        ],
      }),
    );
    await user.click(screen.getByRole('button', { name: 'option1 Persephone roll' }));
    await user.click(screen.getByRole('option', { name: 'Roll 0 · +0' }));
    // Roll 0 drops the bonus, restoring the saved offer exactly: the draft is at rest.
    expect(
      (screen.getByRole('button', { name: 'Save trait offer' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    application.dispose();
  });

  it('preserves dormant Persephone detail when changing a trait away and back', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const base = [...workspace.interactions.traitOffers.values()].find(
      (candidate) => candidate.value?.kind === 'traits',
    );
    if (base === undefined || base.value?.kind !== 'traits') {
      throw new Error('traits interaction is missing');
    }
    const value = Object.freeze({
      ...base.value,
      options: Object.freeze([
        Object.freeze({ ...base.value.options[0], persephoneLevelBonus: 5 }),
        base.value.options[1],
        base.value.options[2],
      ]) as AuthoredTraitOfferTraits['options'],
    });
    const alternative = base.choices.find((choice) => choice.value !== value.options[0]?.traitKey);
    const original = base.choices.find((choice) => choice.value === value.options[0]?.traitKey);
    if (alternative === undefined || original === undefined) {
      throw new Error('trait choices are missing an alternate and original option');
    }
    const interaction = Object.freeze({
      ...base,
      value,
      showPersephoneBonus: true,
      load: (draft: AuthoredTraitOffer = value) =>
        Object.freeze([
          Object.freeze({
            value: draft,
            evaluation: Object.freeze({
              kind: 'traitOffer' as const,
              result: Object.freeze({
                assessments: Object.freeze([]),
                effectiveLevels: Object.freeze([6, 4, 2]),
                findings: Object.freeze([]),
                persephoneLevelBonusMaximums: Object.freeze([5, undefined, undefined]),
                persephoneBaseLevels: Object.freeze([1, undefined, undefined]),
                jeweledPomLevels: [],
                supported: true,
              }),
            }),
          }),
        ]),
      optionDomain: (draft: AuthoredTraitOffer, optionKey: 'option1' | 'option2' | 'option3') => {
        const optionIndex = optionKey === 'option1' ? 0 : optionKey === 'option2' ? 1 : 2;
        const selected = draft.kind === 'traits' ? draft.options[optionIndex] : undefined;
        const originalOption = Object.freeze({
          traitKey: original.value,
          ...(selected?.rarity === undefined ? {} : { rarity: selected.rarity }),
        });
        const alternativeOption = Object.freeze({
          traitKey: alternative.value,
          ...(selected?.rarity === undefined ? {} : { rarity: selected.rarity }),
        });
        const choices = optionKey === 'option1' ? [original, alternative] : [];
        return Object.freeze({
          children: Object.freeze([]),
          load: () =>
            Object.freeze({
              candidates: Object.freeze([]),
              preferredOptionFor: (traitKey: string) =>
                traitKey === original.value
                  ? originalOption
                  : traitKey === alternative.value
                    ? alternativeOption
                    : undefined,
              rarityPickerFor: () => undefined,
              traitPicker: Object.freeze({
                sections: Object.freeze([
                  Object.freeze({
                    collapsible: false,
                    items: Object.freeze(
                      choices.map((choice) =>
                        Object.freeze({
                          disabled: false,
                          key: choice.value,
                          label: choice.label,
                          selected: choice.value === selected?.traitKey,
                          state: 'possible' as const,
                          value: choice.value,
                        }),
                      ),
                    ),
                    key: 'trait-choices',
                    kind: 'category' as const,
                    label: 'Available',
                  }),
                ]),
              }),
            }),
        });
      },
    });
    const interactions: WorkspaceInteractionCatalog = Object.freeze({
      ...workspace.interactions,
      traitOffers: new Map([[interaction.key, interaction]]),
    }) as unknown as WorkspaceInteractionCatalog;
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <HeaderDialog>
          <TraitOfferEditor address={interaction.owner} interactions={interactions} />
        </HeaderDialog>
      </Provider>,
    );

    const roll = () => screen.getByRole('button', { name: 'option1 Persephone roll' }).textContent;
    const authoredRoll = roll();
    expect(authoredRoll).not.toBe('+0');
    const traitPicker = screen.getByLabelText('option1 trait');
    await user.click(traitPicker);
    await user.click(await screen.findByRole('option', { name: alternative.label }));
    expect(roll()).toBe(authoredRoll);
    await user.click(traitPicker);
    await user.click(await screen.findByRole('option', { name: original.label }));
    expect(roll()).toBe(authoredRoll);
    application.dispose();
  });
});
