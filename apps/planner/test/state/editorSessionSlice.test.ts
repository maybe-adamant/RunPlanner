import {
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createCirceResolutionAddress,
  createEncounterPhaseAddress,
  createHexTreeAddress,
  createIncomingRewardAddress,
  createJudgmentArcanaAddress,
  createEchoLastRunBoonAddress,
  createLevelResolutionAddress,
  createOccurrenceId,
  createOccurrenceAddress,
  createProjectAddress,
  createRoomActionAddress,
  createRoomRunStateCheckpointAddress,
  createRouteAddress,
  createTraitOfferAddress,
  createProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import type { Catalog, RouteDeclaration } from '@run-planner/engine/catalog-schema';
import { describe, expect, it } from 'vitest';

import {
  anvilResultDialogClosed,
  anvilResultDialogOpened,
  arcanaActivationDialogOpened,
  circeResolutionDialogClosed,
  circeResolutionDialogOpened,
  createEditorSessionReducer,
  editorSessionReconciled,
  findingSelected,
  levelResolutionDialogOpened,
  routePanelSelected,
  routeSelected,
  runStateClosed,
  runStateOpened,
  semanticOwnerFocused,
  semanticOwnerNavigated,
  settingsSelected,
  stagedEditOpened,
  traitOfferDialogClosed,
  traitOfferDialogOpened,
} from '@planner/state/editorSessionSlice';
import { authoredProjectReplaced } from '@planner/state/projectWorkspaceSlice';

const reducer = createEditorSessionReducer(catalog);

describe('editor session navigation', () => {
  it('derives route identity from the catalog instead of application route names', () => {
    const alternateRoute: RouteDeclaration = {
      key: 'Alternate',
      label: 'Alternate Route',
      biomeKeys: ['F'],
      completion: {
        prebossRoomGameNameByBiomeKey: { F: 'F_PreBoss01' },
        postbossRoomGameNamesByOrdinal: [null],
      },
      initialProfile: { kind: 'matureSave' },
    };
    const alternateCatalog: Catalog = {
      ...catalog,
      routes: {
        values: [alternateRoute],
        byKey: { Alternate: alternateRoute },
      },
    };
    const alternateReducer = createEditorSessionReducer(alternateCatalog);
    const initial = alternateReducer(undefined, { type: 'test/initialize' });
    const selected = alternateReducer(
      initial,
      findingSelected({
        key: 'alternate-finding',
        origin: createBiomeAddress('Alternate', 'F'),
      }),
    );

    expect(initial.activeSection).toBe('route');
    expect(selected.activePanel).toEqual({ kind: 'biome', biomeKey: 'F' });
  });

  it('starts with one route panel and no duplicated route session state', () => {
    expect(reducer(undefined, { type: 'test/initialize' })).toEqual({
      activeSection: 'route',
      activePanel: { kind: 'route' },
      focusedSemanticOwner: null,
      selectedFinding: null,
      semanticNavigationRevision: 0,
      workspaceReplacementRevision: 0,
      openDraftEditors: 0,
    });
  });

  it('keeps Run State open/close transient and clears it on navigation', () => {
    const owner = createRoomRunStateCheckpointAddress(
      createOccurrenceAddress(
        createBiomeAddress('Underworld', 'F'),
        createOccurrenceId('run-state'),
      ),
      { kind: 'beforeRoomExit' },
    );
    const opened = reducer(undefined, runStateOpened(owner));
    expect(opened.runStateTarget).toEqual(owner);
    expect(reducer(opened, runStateClosed()).runStateTarget).toBeNull();
    expect(reducer(opened, routeSelected('Surface')).runStateTarget).toBeNull();
  });

  it('starts explicit trait launcher visits at the outer offer after a BBB finding', () => {
    const trait = createTraitOfferAddress(
      createEncounterPhaseAddress(
        createBiomeAddress('Underworld', 'H'),
        { kind: 'occurrence', occurrenceId: createOccurrenceId('echo') },
        'Encounter',
      ),
      'selection',
    );
    const child = createEchoLastRunBoonAddress(trait, 'option1');
    const fromFinding = reducer(
      undefined,
      findingSelected({ key: 'bbb-missing', origin: child, traitDialogTarget: trait }),
    );
    expect(fromFinding.focusedSemanticOwner).toEqual(child);
    expect(fromFinding.traitDialogTarget).toEqual(trait);

    const explicit = reducer(fromFinding, traitOfferDialogOpened(trait));
    expect(explicit.focusedSemanticOwner).toEqual(trait);
    expect(explicit.traitDialogTarget).toEqual(trait);
    expect(explicit.selectedFinding).toBeNull();
  });

  it('opens a staged boon offer over the focused room, whose offer the plan may not hold yet', () => {
    const biome = createBiomeAddress('Underworld', 'F');
    const room = createOccurrenceAddress(biome, createOccurrenceId('preboss'));
    const trait = createTraitOfferAddress(
      createIncomingRewardAddress(biome, room.occurrenceId),
      'source',
    );
    const focused = reducer(undefined, semanticOwnerFocused(room));
    const staged = reducer(
      focused,
      stagedEditOpened({ picker: 'traitOffer', owner: trait, commands: [] }),
    );
    expect(staged.traitDialogTarget).toEqual(trait);
    expect(staged.focusedSemanticOwner).toEqual(room);
  });

  it('derives the finding panel from its origin while using focus only for the visible marker', () => {
    const origin = createBiomeAddress('Surface', 'N');
    const markerOnlyFocus = createBiomeAddress('Underworld', 'F');
    const selected = reducer(
      undefined,
      findingSelected({
        focusAddress: markerOnlyFocus,
        key: 'origin-panel-finding',
        origin,
      }),
    );

    expect(selected.activePanel).toEqual({ kind: 'biome', biomeKey: 'N' });
    expect(selected.focusedSemanticOwner).toEqual(markerOnlyFocus);
  });

  it('clears a selected finding when explicit route navigation takes over', () => {
    const selection = { key: 'selected-finding', origin: createBiomeAddress('Underworld', 'F') };
    const selected = reducer(undefined, findingSelected(selection));

    expect(reducer(selected, routeSelected('Underworld')).selectedFinding).toBeNull();
    expect(reducer(selected, settingsSelected()).selectedFinding).toBeNull();
    expect(
      reducer(
        selected,
        routePanelSelected({
          routeKey: 'Underworld',
          panel: { kind: 'biome', biomeKey: 'F' },
        }),
      ).selectedFinding,
    ).toBeNull();
  });

  it('clears a selected finding when an explicit Pom dialog launcher opens', () => {
    const trait = createTraitOfferAddress(
      createEncounterPhaseAddress(
        createBiomeAddress('Underworld', 'F'),
        { kind: 'occurrence', occurrenceId: createOccurrenceId('pom-launcher') },
        'Encounter',
      ),
      'selection',
    );
    const level = createLevelResolutionAddress(trait.owner, 'self');
    const selected = reducer(
      undefined,
      findingSelected({ key: 'selected-finding', origin: trait }),
    );

    const opened = reducer(selected, levelResolutionDialogOpened(level));

    expect(opened.levelResolutionDialogTarget).toEqual(level);
    expect(opened.selectedFinding).toBeNull();
  });

  it('opens a Pom dialog only where the projection names one', () => {
    const level = createLevelResolutionAddress(
      createEncounterPhaseAddress(
        createBiomeAddress('Underworld', 'F'),
        { kind: 'occurrence', occurrenceId: createOccurrenceId('pom-finding') },
        'Encounter',
      ),
      'self',
    );
    // A random Pom's finding or navigation names no dialog; its picker opens on its row.
    expect(
      reducer(undefined, findingSelected({ key: 'pom-finding', origin: level }))
        .levelResolutionDialogTarget,
    ).toBeNull();
    expect(
      reducer(undefined, semanticOwnerNavigated(level)).levelResolutionDialogTarget,
    ).toBeNull();
    expect(
      reducer(
        undefined,
        findingSelected({ key: 'pom-finding', origin: level, levelResolutionDialogTarget: level }),
      ).levelResolutionDialogTarget,
    ).toEqual(level);
  });

  it('keeps an exact finding selected while focusing its visible timeline action', () => {
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('pickup-context'),
    );
    const trait = createTraitOfferAddress(
      createEncounterPhaseAddress(
        createBiomeAddress('Underworld', 'F'),
        { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
        'Encounter',
      ),
      'selection',
    );
    const action = createRoomActionAddress(
      createBiomeAddress('Underworld', 'F'),
      occurrence.occurrenceId,
      'interact:incoming',
    );
    const selected = reducer(
      undefined,
      findingSelected({
        focusAddress: action,
        key: 'pickup-trait-finding',
        origin: trait,
        traitDialogTarget: null,
      }),
    );

    expect(selected.selectedFinding?.origin).toEqual(trait);
    expect(selected.focusedSemanticOwner).toEqual(action);
    expect(selected.traitDialogTarget).toBeNull();
  });

  it('selects the one route panel without retaining a panel map', () => {
    const selected = reducer(
      undefined,
      routePanelSelected({ routeKey: 'Underworld', panel: { kind: 'biome', biomeKey: 'G' } }),
    );
    expect(selected.activeSection).toBe('route');
    expect(selected.activePanel).toEqual({ kind: 'biome', biomeKey: 'G' });
    expect(reducer(selected, routeSelected('Surface')).activePanel).toEqual({ kind: 'route' });
  });

  it('routes biome and route findings through their semantic owner', () => {
    const settings = reducer(undefined, settingsSelected());
    const biomeSelection = {
      key: 'finding-key',
      origin: createBiomeAddress('Surface', 'O'),
    } as const;
    const selectedBiome = reducer(settings, findingSelected(biomeSelection));
    const selectedRoute = reducer(
      selectedBiome,
      findingSelected({ key: 'route-finding', origin: createRouteAddress('Underworld') }),
    );

    expect(selectedBiome.activePanel).toEqual({ kind: 'biome', biomeKey: 'O' });
    expect(selectedBiome.focusedSemanticOwner).toEqual(biomeSelection.origin);
    expect(selectedRoute.activePanel).toEqual({ kind: 'loadout' });
    // Route-start owners, such as the Aspect's Hex tree, also select Loadout.
    const hexTree = reducer(
      selectedBiome,
      findingSelected({
        key: 'hex-finding',
        origin: createHexTreeAddress(createRouteAddress('Underworld')),
      }),
    );
    expect(hexTree.activePanel).toEqual({ kind: 'loadout' });
  });

  it('lets a projected starting-room finding select Loadout without changing ordinary navigation', () => {
    const opening = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('start-panel'),
    );
    const finding = reducer(
      undefined,
      findingSelected({
        key: 'opening-reward',
        origin: opening,
        focusAddress: opening,
        presentationPanel: { kind: 'loadout' },
      }),
    );
    const navigated = reducer(finding, semanticOwnerNavigated(opening));

    expect(finding.activePanel).toEqual({ kind: 'loadout' });
    expect(navigated.activePanel).toEqual({ kind: 'biome', biomeKey: 'F' });
  });

  it('issues a new navigation request when the same finding is selected again', () => {
    const selection = {
      key: 'finding-key',
      origin: createBiomeAddress('Underworld', 'F'),
    } as const;
    const selected = reducer(undefined, findingSelected(selection));
    const selectedAgain = reducer(selected, findingSelected(selection));

    expect(selectedAgain.selectedFinding).toBe(selection);
    expect(selectedAgain.semanticNavigationRevision).toBe(2);
  });

  it('navigates a semantic owner to its exact route and biome without selecting a finding', () => {
    const owner = createEncounterPhaseAddress(
      createBiomeAddress('Surface', 'N'),
      { kind: 'occurrence', occurrenceId: createOccurrenceId('npc-index-navigation') },
      'Encounter',
    );
    const finding = reducer(
      undefined,
      findingSelected({ key: 'selected-finding', origin: createBiomeAddress('Underworld', 'F') }),
    );
    const navigated = reducer(finding, semanticOwnerNavigated(owner));
    const navigatedAgain = reducer(navigated, semanticOwnerNavigated(owner));

    expect(navigated).toMatchObject({
      activeSection: 'route',
      focusedSemanticOwner: owner,
      selectedFinding: null,
      semanticNavigationRevision: 2,
    });
    expect(navigated.activePanel).toEqual({ kind: 'biome', biomeKey: 'N' });
    expect(navigatedAgain.semanticNavigationRevision).toBe(3);
  });

  it('focuses a project-root finding without discarding the current editor location', () => {
    const biomePanel = reducer(
      undefined,
      routePanelSelected({
        routeKey: 'Underworld',
        panel: { kind: 'biome', biomeKey: 'F' },
      }),
    );
    const selection = { key: 'project-finding-key', origin: createProjectAddress() } as const;
    const selected = reducer(biomePanel, findingSelected(selection));

    expect(selected.activePanel).toEqual({ kind: 'biome', biomeKey: 'F' });
    expect(selected.selectedFinding).toBe(selection);
    expect(selected.focusedSemanticOwner).toEqual(selection.origin);
    expect(selected.semanticNavigationRevision).toBe(1);
  });

  it('keeps local semantic focus transient and clears it on panel navigation', () => {
    const owner = createBiomeAddress('Underworld', 'F');
    const finding = reducer(undefined, findingSelected({ key: 'selected-finding', origin: owner }));
    const focused = reducer(finding, semanticOwnerFocused(owner));
    const navigated = reducer(
      focused,
      routePanelSelected({
        routeKey: 'Underworld',
        panel: { kind: 'biome', biomeKey: 'F' },
      }),
    );

    expect(focused.focusedSemanticOwner).toEqual(owner);
    expect(focused.selectedFinding).toBeNull();
    expect(navigated.focusedSemanticOwner).toBeNull();
  });

  it('prunes only invalidated navigation references without changing editor location or revision', () => {
    const owner = createBiomeAddress('Underworld', 'F');
    const selected = reducer(
      undefined,
      findingSelected({ key: 'selected-finding', origin: owner }),
    );
    const reconciled = reducer(
      selected,
      editorSessionReconciled({ clearFocusedSemanticOwner: true, clearSelectedFinding: true }),
    );

    expect(reconciled).toMatchObject({
      activePanel: selected.activePanel,
      semanticNavigationRevision: 1,
      focusedSemanticOwner: null,
      selectedFinding: null,
    });
  });

  it('resets route-local navigation when a replacement document is published', () => {
    const selected = reducer(
      reducer(
        undefined,
        routePanelSelected({
          routeKey: 'Underworld',
          panel: { kind: 'biome', biomeKey: 'F' },
        }),
      ),
      findingSelected({ key: 'selected-finding', origin: createBiomeAddress('Underworld', 'F') }),
    );
    const replacement = reducer(
      selected,
      authoredProjectReplaced(
        createProjectDocument(catalog, { projectId: 'replacement', routeKey: 'Surface' }),
      ),
    );

    expect(replacement).toMatchObject({
      activeSection: 'route',
      activePanel: { kind: 'route' },
      focusedSemanticOwner: null,
      selectedFinding: null,
    });
    expect(replacement.semanticNavigationRevision).toBe(selected.semanticNavigationRevision);
    expect(replacement.workspaceReplacementRevision).toBe(
      selected.workspaceReplacementRevision + 1,
    );
  });

  it('holds every draft dialog target transiently and closes them on navigation or replacement', () => {
    const biome = createBiomeAddress('Underworld', 'F');
    const reward = createIncomingRewardAddress(biome, createOccurrenceId('draft-dialogs'));
    const trait = createTraitOfferAddress(reward, 'source');
    const anvil = createAcquisitionRoleAddress(reward, 'self');
    const judgment = createJudgmentArcanaAddress(
      createOccurrenceAddress(biome, createOccurrenceId('draft-dialogs:boss')),
      'Encounter',
    );
    const circe = createCirceResolutionAddress(trait, 'option1');

    let state = reducer(undefined, anvilResultDialogOpened(anvil));
    expect(state.anvilDialogTarget).toEqual(anvil);
    state = reducer(state, anvilResultDialogClosed());
    expect(state.anvilDialogTarget).toBeNull();

    state = reducer(state, arcanaActivationDialogOpened(judgment));
    state = reducer(state, traitOfferDialogOpened(trait));
    state = reducer(state, circeResolutionDialogOpened(circe));
    expect(state).toMatchObject({
      arcanaActivationDialogTarget: judgment,
      circeDialogTarget: circe,
      traitDialogTarget: trait,
    });
    expect(reducer(state, circeResolutionDialogClosed())).toMatchObject({
      circeDialogTarget: null,
      traitDialogTarget: trait,
    });
    // The nested Circe dialog never outlives the trait dialog that owns its draft.
    expect(reducer(state, traitOfferDialogClosed()).circeDialogTarget).toBeNull();

    const navigated = reducer(
      state,
      routePanelSelected({ routeKey: 'Underworld', panel: { kind: 'biome', biomeKey: 'G' } }),
    );
    expect(navigated).toMatchObject({
      anvilDialogTarget: null,
      arcanaActivationDialogTarget: null,
      circeDialogTarget: null,
      traitDialogTarget: null,
    });
    const replaced = reducer(
      reducer(state, anvilResultDialogOpened(anvil)),
      authoredProjectReplaced(
        createProjectDocument(catalog, { projectId: 'replacement', routeKey: 'Surface' }),
      ),
    );
    expect(replaced).toMatchObject({
      anvilDialogTarget: null,
      arcanaActivationDialogTarget: null,
      circeDialogTarget: null,
    });
  });

  it('rejects session addresses with unknown catalog identities', () => {
    expect(() => reducer(undefined, routeSelected('Unknown'))).toThrow(
      'Editor navigation references unknown route Unknown',
    );
    expect(() =>
      reducer(
        undefined,
        routePanelSelected({
          routeKey: 'Underworld',
          panel: { kind: 'biome', biomeKey: 'Unknown' },
        }),
      ),
    ).toThrow('Editor navigation references unknown biome Unknown');
    expect(() =>
      reducer(undefined, semanticOwnerNavigated(createBiomeAddress('Underworld', 'Unknown'))),
    ).toThrow('Editor navigation references unknown biome Unknown');
  });
});
