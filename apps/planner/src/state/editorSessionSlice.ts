import { createSlice, type PayloadAction, type Reducer } from '@reduxjs/toolkit';
import type {
  AcquisitionRoleAddress,
  CirceResolutionAddress,
  FigurineArcanaAddress,
  JudgmentArcanaAddress,
  KeepsakeSelectionAddress,
  OccurrenceAddress,
  SemanticAddress,
  TraitOfferAddress,
  LevelResolutionAddress,
  ProjectCommand,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { RunStateOwner } from '@run-planner/engine/simulation';

import { authoredProjectReplaced } from './projectWorkspaceSlice';

export interface FindingSelection {
  /** Redirected semantic owner used only to focus and scroll its visible marker. */
  readonly focusAddress?: SemanticAddress;
  readonly key: string;
  /** Stable finding owner that remains authoritative for workspace navigation. */
  readonly origin: SemanticAddress;
  /** How the destination is presented where its owner alone does not say, such as on a Timeline. */
  readonly presentation?: FocusPresentation;
  /** The panel hosting the finding's destination, which may differ from its owner's biome. */
  readonly presentationPanel?: Extract<
    RoutePanel,
    { readonly kind: 'loadout' | 'route' | 'biome' }
  >;
  /** Projection-resolved containing dialog for a fine-grained finding. */
  readonly traitDialogTarget?: TraitOfferAddress | null;
  /** Projection-resolved containing Pom dialog for a fine-grained finding. */
  readonly levelResolutionDialogTarget?: LevelResolutionAddress | null;
}

/** Transient navigation references invalidated by one workspace publication. */
export interface EditorSessionReconciliation {
  readonly clearFocusedSemanticOwner: boolean;
  readonly clearSelectedFinding: boolean;
  readonly clearTraitDialogTarget?: boolean;
  readonly clearLevelResolutionDialogTarget?: boolean;
  readonly clearAnvilDialogTarget?: boolean;
  readonly clearHexActivationDialogTarget?: boolean;
  readonly clearArcanaActivationDialogTarget?: boolean;
  readonly clearCirceDialogTarget?: boolean;
  readonly clearRunStateTarget?: boolean;
}

/** The Boss-seam Arcana draw a Judgment or Crystal Figurine dialog edits. */
export type ArcanaActivationAddress = JudgmentArcanaAddress | FigurineArcanaAddress;

/** A panel selection for the one route in the open project. */
export type RoutePanel =
  | { readonly kind: 'route' }
  | { readonly kind: 'draft' }
  | { readonly kind: 'loadout' }
  | { readonly kind: 'npcIndex' }
  | { readonly kind: 'traits' }
  | { readonly kind: 'resources' }
  | { readonly kind: 'shrines' }
  | { readonly kind: 'wells' }
  | { readonly kind: 'biome'; readonly biomeKey: string };

export interface RoutePanelSelection {
  readonly routeKey: string;
  readonly panel: RoutePanel;
}

/**
 * How an opened owner is presented, where its destination alone does not say:
 * a room on its Timeline tab (the Hub on its Timeline), or the Hub Timeline with one
 * visit's segment.
 */
export type FocusPresentation =
  { readonly kind: 'roomTimeline' } | { readonly kind: 'hubSegment'; readonly segment: number };

/**
 * A room's explicit open or close of its Timeline door editor, with the
 * attention (finding keys, the frontier) present when it was made and the
 * navigation it answered.
 */
export interface DoorEditorChoice {
  readonly expanded: boolean;
  readonly navigationRevision: number;
}

export interface EditorSessionState {
  /** Advances only when an accepted document replaces the workspace, clearing local drafts. */
  readonly workspaceReplacementRevision: number;
  /** Whether the shell is showing the selected route or application settings. */
  readonly activeSection: 'route' | 'settings';
  readonly activePanel: RoutePanel;
  readonly focusedSemanticOwner: SemanticAddress | null;
  readonly selectedFinding: FindingSelection | null;
  /** Exact transient trait dialog target; never part of authored history. */
  readonly traitDialogTarget?: TraitOfferAddress | null;
  /** Exact transient Pom dialog target; never part of authored history. */
  readonly levelResolutionDialogTarget?: LevelResolutionAddress | null;
  /** Exact transient Anvil result dialog target. */
  readonly anvilDialogTarget?: AcquisitionRoleAddress | null;
  /** Exact transient Path of Stars screen dialog target. */
  readonly hexActivationDialogTarget?: AcquisitionRoleAddress | null;
  /** Exact transient Judgment or Crystal Figurine dialog target. */
  readonly arcanaActivationDialogTarget?: ArcanaActivationAddress | null;
  /** The Circe outcome dialog nested in the open trait dialog; it never outlives that dialog. */
  readonly circeDialogTarget?: CirceResolutionAddress | null;
  /** Exact derived checkpoint or generation owner whose read-only Run State sheet is open. */
  readonly runStateTarget?: RunStateOwner | null;
  /**
   * The unpublished edit the open trait or Pom dialog completes: its Save dispatches these
   * commands with its own as one edit; closing the dialog drops them.
   */
  readonly stagedEdit?: StagedEdit | null;
  /** Advances for every explicit semantic navigation, including repeat visits. */
  readonly semanticNavigationRevision: number;
  /** The presentation an explicit open asked for; any other navigation clears it. */
  readonly focusPresentation?: FocusPresentation | null;
  /** Open dialogs holding an unsaved local draft; history shortcuts wait while any is open. */
  readonly openDraftEditors: number;
  /** Each room's (or Ship wheel's) door-editor choice, by its interaction key. */
  readonly doorEditorChoices?: Readonly<Record<string, DoorEditorChoice>>;
}

const routeScopePanel: RoutePanel = Object.freeze({ kind: 'route' });
const routeLoadoutPanel: RoutePanel = Object.freeze({ kind: 'loadout' });

const emptyState: EditorSessionState = {
  workspaceReplacementRevision: 0,
  activeSection: 'route',
  activePanel: routeScopePanel,
  focusedSemanticOwner: null,
  selectedFinding: null,
  semanticNavigationRevision: 0,
  openDraftEditors: 0,
};

function routeKey(origin: SemanticAddress): string | null {
  return origin.kind === 'project' ? null : origin.routeKey;
}

/** Route-scoped and route-start owners have no biome; the Loadout panel hosts them. */
function biomeKey(origin: SemanticAddress): string | null {
  if (!('biomeKey' in origin) || origin.biomeKey === 'routeStart') return null;
  return origin.biomeKey;
}

function panelForOrigin(origin: SemanticAddress): RoutePanel {
  const biome = biomeKey(origin);
  return biome === null ? routeLoadoutPanel : Object.freeze({ kind: 'biome', biomeKey: biome });
}

/** A further result of a staged edit, picked where the one before it leaves the edit. */
export interface StagedStep {
  /** The item Travel Deal restocks, after the bought item's own result. */
  readonly picker: 'travelDealRefill';
  readonly owner: SemanticAddress;
}

/**
 * A verb staged unpublished, whose result the dialog on its owner picks; `rowKey` names the
 * row the verb places or keeps, and `then` the result picked next, which the dialog's commit
 * continues with instead of publishing.
 */
export type StagedEdit = { readonly rowKey?: string; readonly then?: StagedStep } & (
  | {
      readonly picker: 'traitOffer';
      readonly owner: TraitOfferAddress;
      readonly commands: readonly ProjectCommand[];
    }
  | {
      readonly picker: 'levelResolution';
      readonly owner: LevelResolutionAddress;
      readonly commands: readonly ProjectCommand[];
    }
  | {
      readonly picker: 'anvilResult' | 'hexActivation';
      readonly owner: AcquisitionRoleAddress;
      readonly commands: readonly ProjectCommand[];
    }
  | {
      /** The fight a locked door's press starts; `rowKey` names the press. */
      readonly picker: 'unlockExitFight';
      readonly owner: SemanticAddress;
      readonly commands: readonly ProjectCommand[];
    }
  | {
      readonly picker: 'keepsake';
      readonly owner: Extract<KeepsakeSelectionAddress, { readonly owner: OccurrenceAddress }>;
      readonly commands: readonly ProjectCommand[];
    }
  | {
      readonly picker: 'travelDealRefill';
      readonly owner: SemanticAddress;
      readonly commands: readonly ProjectCommand[];
    }
);

/** Navigation away from the current editing surface closes every dialog. */
function closeDialogs(state: {
  stagedEdit?: StagedEdit | null;
  traitDialogTarget?: TraitOfferAddress | null;
  levelResolutionDialogTarget?: LevelResolutionAddress | null;
  anvilDialogTarget?: AcquisitionRoleAddress | null;
  hexActivationDialogTarget?: AcquisitionRoleAddress | null;
  arcanaActivationDialogTarget?: ArcanaActivationAddress | null;
  circeDialogTarget?: CirceResolutionAddress | null;
  runStateTarget?: RunStateOwner | null;
}): void {
  state.stagedEdit = null;
  state.traitDialogTarget = null;
  state.levelResolutionDialogTarget = null;
  state.anvilDialogTarget = null;
  state.hexActivationDialogTarget = null;
  state.arcanaActivationDialogTarget = null;
  state.circeDialogTarget = null;
  state.runStateTarget = null;
}

const editorSessionSlice = createSlice({
  name: 'editorSession',
  initialState: emptyState,
  reducers: {
    routeSelected(state, action: PayloadAction<string>) {
      state.focusPresentation = null;
      void action;
      // The route key is validated by the reducer wrapper. The open project's
      // route is the only route that can be rendered; this action merely
      // returns the shell to its route section.
      state.activeSection = 'route';
      state.activePanel = routeScopePanel;
      state.focusedSemanticOwner = null;
      state.selectedFinding = null;
      closeDialogs(state);
    },
    settingsSelected(state) {
      state.focusPresentation = null;
      state.activeSection = 'settings';
      state.focusedSemanticOwner = null;
      state.selectedFinding = null;
      closeDialogs(state);
    },
    routePanelSelected(state, action: PayloadAction<RoutePanelSelection>) {
      state.focusPresentation = null;
      state.activeSection = 'route';
      state.activePanel = action.payload.panel;
      state.focusedSemanticOwner = null;
      state.selectedFinding = null;
      closeDialogs(state);
    },
    semanticOwnerFocused(state, action: PayloadAction<SemanticAddress>) {
      state.focusPresentation = null;
      state.semanticNavigationRevision += 1;
      state.focusedSemanticOwner = action.payload;
      state.selectedFinding = null;
      closeDialogs(state);
    },
    /** Opens an owner like a focus, presented as asked, such as a room on its Timeline. */
    semanticOwnerOpened(
      state,
      action: PayloadAction<{
        readonly owner: SemanticAddress;
        readonly presentation: FocusPresentation;
      }>,
    ) {
      state.semanticNavigationRevision += 1;
      state.focusedSemanticOwner = action.payload.owner;
      state.selectedFinding = null;
      closeDialogs(state);
      state.focusPresentation = action.payload.presentation;
    },
    semanticOwnerNavigated(state, action: PayloadAction<SemanticAddress>) {
      state.focusPresentation = null;
      state.focusedSemanticOwner = action.payload;
      state.selectedFinding = null;
      state.semanticNavigationRevision += 1;
      closeDialogs(state);
      state.traitDialogTarget = action.payload.kind === 'traitOffer' ? action.payload : null;
      state.levelResolutionDialogTarget =
        action.payload.kind === 'levelResolution' ? action.payload : null;
      const route = routeKey(action.payload);
      if (route === null) {
        return;
      }
      state.activeSection = 'route';
      state.activePanel = panelForOrigin(action.payload);
    },
    doorEditorChosen(
      state,
      action: PayloadAction<{ readonly room: string; readonly choice: DoorEditorChoice }>,
    ) {
      const { expanded, navigationRevision } = action.payload.choice;
      state.doorEditorChoices = {
        ...state.doorEditorChoices,
        [action.payload.room]: { expanded, navigationRevision },
      };
    },
    findingSelected(state, action: PayloadAction<FindingSelection>) {
      state.focusPresentation = action.payload.presentation ?? null;
      state.selectedFinding = action.payload;
      const focusAddress = action.payload.focusAddress ?? action.payload.origin;
      state.focusedSemanticOwner = focusAddress;
      state.semanticNavigationRevision += 1;
      closeDialogs(state);
      state.traitDialogTarget =
        action.payload.traitDialogTarget === undefined
          ? action.payload.origin.kind === 'traitOffer'
            ? action.payload.origin
            : null
          : action.payload.traitDialogTarget;
      state.levelResolutionDialogTarget =
        action.payload.levelResolutionDialogTarget === undefined
          ? action.payload.origin.kind === 'levelResolution'
            ? action.payload.origin
            : null
          : action.payload.levelResolutionDialogTarget;
      const route = routeKey(action.payload.origin);
      if (route === null) {
        return;
      }
      state.activeSection = 'route';
      state.activePanel = action.payload.presentationPanel ?? panelForOrigin(action.payload.origin);
    },
    editorSessionReconciled(state, action: PayloadAction<EditorSessionReconciliation>) {
      if (action.payload.clearFocusedSemanticOwner) {
        state.focusedSemanticOwner = null;
        state.focusPresentation = null;
      }
      if (action.payload.clearSelectedFinding) {
        state.selectedFinding = null;
      }
      if (action.payload.clearTraitDialogTarget) {
        state.traitDialogTarget = null;
      }
      if (action.payload.clearLevelResolutionDialogTarget) {
        state.levelResolutionDialogTarget = null;
      }
      if (action.payload.clearAnvilDialogTarget) state.anvilDialogTarget = null;
      if (action.payload.clearHexActivationDialogTarget) state.hexActivationDialogTarget = null;
      if (action.payload.clearArcanaActivationDialogTarget) {
        state.arcanaActivationDialogTarget = null;
      }
      if (action.payload.clearCirceDialogTarget) state.circeDialogTarget = null;
      if (action.payload.clearRunStateTarget) state.runStateTarget = null;
    },
    traitOfferDialogOpened(state, action: PayloadAction<TraitOfferAddress>) {
      state.traitDialogTarget = action.payload;
      state.circeDialogTarget = null;
      state.selectedFinding = null;
      // An explicit launcher visit always starts at the outer offer. Findings
      // retain their exact child owner through `findingSelected` instead.
      state.focusedSemanticOwner = action.payload;
    },
    traitOfferDialogClosed(state) {
      // A stage the dialog's commit continued is the next step's, not this dialog's.
      if (state.stagedEdit?.picker === 'traitOffer') state.stagedEdit = null;
      state.traitDialogTarget = null;
      state.circeDialogTarget = null;
    },
    anvilResultDialogOpened(state, action: PayloadAction<AcquisitionRoleAddress>) {
      state.anvilDialogTarget = action.payload;
      state.selectedFinding = null;
    },
    anvilResultDialogClosed(state) {
      state.anvilDialogTarget = null;
    },
    hexActivationDialogOpened(state, action: PayloadAction<AcquisitionRoleAddress>) {
      state.hexActivationDialogTarget = action.payload;
      state.selectedFinding = null;
    },
    hexActivationDialogClosed(state) {
      state.hexActivationDialogTarget = null;
    },
    arcanaActivationDialogOpened(state, action: PayloadAction<ArcanaActivationAddress>) {
      state.arcanaActivationDialogTarget = action.payload;
      state.selectedFinding = null;
    },
    arcanaActivationDialogClosed(state) {
      state.arcanaActivationDialogTarget = null;
    },
    circeResolutionDialogOpened(state, action: PayloadAction<CirceResolutionAddress>) {
      // Circe edits the trait dialog's draft; closing or replacing that dialog closes it.
      state.circeDialogTarget = action.payload;
    },
    circeResolutionDialogClosed(state) {
      state.circeDialogTarget = null;
    },
    levelResolutionDialogOpened(state, action: PayloadAction<LevelResolutionAddress>) {
      state.levelResolutionDialogTarget = action.payload;
      state.selectedFinding = null;
    },
    levelResolutionDialogClosed(state) {
      if (state.stagedEdit?.picker === 'levelResolution') state.stagedEdit = null;
      state.levelResolutionDialogTarget = null;
    },
    stagedEditOpened(state, action: PayloadAction<StagedEdit>) {
      closeDialogs(state);
      state.stagedEdit = action.payload as never;
      state.selectedFinding = null;
      // The trait and Pom dialogs close through their own targets; the others close the stage.
      // Focus stays put: a staged owner, such as a box's god offer, may not exist in the plan yet.
      if (action.payload.picker === 'traitOffer') state.traitDialogTarget = action.payload.owner;
      else if (action.payload.picker === 'levelResolution')
        state.levelResolutionDialogTarget = action.payload.owner;
    },
    stagedEditClosed(state) {
      closeDialogs(state);
    },
    /** The staged dialog's commit continues with the stage's next step, on all its commands. */
    stagedEditContinued(state, action: PayloadAction<readonly ProjectCommand[]>) {
      const next = state.stagedEdit?.then;
      if (next === undefined) return;
      const rowKey = state.stagedEdit?.rowKey;
      state.traitDialogTarget = null;
      state.levelResolutionDialogTarget = null;
      state.stagedEdit = {
        ...next,
        commands: action.payload,
        ...(rowKey === undefined ? {} : { rowKey }),
      } as never;
    },
    runStateOpened(state, action: PayloadAction<RunStateOwner>) {
      state.runStateTarget = action.payload;
    },
    runStateClosed(state) {
      state.runStateTarget = null;
    },
    draftEditorOpened(state) {
      state.openDraftEditors += 1;
    },
    draftEditorClosed(state) {
      state.openDraftEditors = Math.max(0, state.openDraftEditors - 1);
    },
  },
});

export const {
  anvilResultDialogClosed,
  anvilResultDialogOpened,
  arcanaActivationDialogClosed,
  arcanaActivationDialogOpened,
  circeResolutionDialogClosed,
  circeResolutionDialogOpened,
  doorEditorChosen,
  draftEditorClosed,
  draftEditorOpened,
  editorSessionReconciled,
  hexActivationDialogClosed,
  hexActivationDialogOpened,
  findingSelected,
  routePanelSelected,
  routeSelected,
  semanticOwnerFocused,
  semanticOwnerNavigated,
  semanticOwnerOpened,
  settingsSelected,
  traitOfferDialogClosed,
  traitOfferDialogOpened,
  levelResolutionDialogClosed,
  levelResolutionDialogOpened,
  stagedEditClosed,
  stagedEditContinued,
  stagedEditOpened,
  runStateClosed,
  runStateOpened,
} = editorSessionSlice.actions;

function requireRoute(catalog: Catalog, routeKeyValue: string): void {
  if (catalog.routes.byKey[routeKeyValue] === undefined) {
    throw new Error(`Editor navigation references unknown route ${routeKeyValue}`);
  }
}

function requirePanel(catalog: Catalog, selection: RoutePanelSelection): void {
  const route = catalog.routes.byKey[selection.routeKey];
  if (route === undefined) {
    throw new Error(`Editor navigation references unknown route ${selection.routeKey}`);
  }
  if (
    selection.panel.kind === 'biome' &&
    catalog.biomes.byKey[selection.panel.biomeKey] === undefined
  ) {
    throw new Error(`Editor navigation references unknown biome ${selection.panel.biomeKey}`);
  }
}

export function createEditorSessionReducer(catalog: Catalog): Reducer<EditorSessionState> {
  const initialState: EditorSessionState = {
    ...emptyState,
  };

  return (state = initialState, action) => {
    if (authoredProjectReplaced.match(action)) {
      // A new document owns a new route-local workspace. Preserve the
      // monotonic navigation revision for React focus effects, but do not
      // carry a panel or semantic owner into the replacement route.
      return {
        ...emptyState,
        traitDialogTarget: null,
        levelResolutionDialogTarget: null,
        anvilDialogTarget: null,
        hexActivationDialogTarget: null,
        arcanaActivationDialogTarget: null,
        circeDialogTarget: null,
        runStateTarget: null,
        semanticNavigationRevision: state.semanticNavigationRevision,
        // Mounted draft dialogs unregister themselves when they unmount.
        openDraftEditors: state.openDraftEditors,
        workspaceReplacementRevision: state.workspaceReplacementRevision + 1,
      };
    }
    if (routeSelected.match(action)) {
      requireRoute(catalog, action.payload);
    } else if (routePanelSelected.match(action)) {
      requirePanel(catalog, action.payload);
    } else if (semanticOwnerNavigated.match(action)) {
      const route = routeKey(action.payload);
      if (route !== null) {
        requirePanel(catalog, { routeKey: route, panel: panelForOrigin(action.payload) });
      }
    } else if (findingSelected.match(action)) {
      const route = routeKey(action.payload.origin);
      if (route !== null) {
        requirePanel(catalog, {
          routeKey: route,
          panel: action.payload.presentationPanel ?? panelForOrigin(action.payload.origin),
        });
      }
    }
    return editorSessionSlice.reducer(state, action);
  };
}
