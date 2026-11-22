import type {
  AuthoredKeepsakeEquipResults,
  AuthoredTranscendentEmbryoOutcome,
  KeepsakeEquipResultAddress,
  KeepsakeSelectionAddress,
  ProjectCommand,
} from '@run-planner/engine/authored-project';
import type { InRunTraitRarity } from '@run-planner/engine/catalog-schema';
import type { TranscendentEmbryoBlessingOption } from '@run-planner/engine/simulation';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import type { WorkspaceCommandIntent } from '@planner/projections/structured-workspace/contract';
import type { WorkspaceLauncherPresentation } from './traits';

/**
 * One Embryo grant's blessing choice, for its equip result and each matured transformation alike:
 * every in-run blessing at the grant's rarity, with each blessing's values there.
 */
export interface WorkspaceTranscendentEmbryoBlessingPick {
  readonly rarity: InRunTraitRarity;
  readonly picker: ContextualPickerModel<string>;
  /** Each blessing's value domains and defaults at the rarity, in catalog order. */
  readonly options: readonly TranscendentEmbryoBlessingOption[];
  readonly selectedPossible: boolean;
  /** No blessing is possible, so the grant gives nothing. */
  readonly emptyNoOp: boolean;
}

/** What an Embryo blessing popup loads: the pick as the given blessing would leave it. */
export type WorkspaceTranscendentEmbryoBlessingLoader = (
  value?: AuthoredTranscendentEmbryoOutcome,
) => WorkspaceTranscendentEmbryoBlessingPick | undefined;

export interface WorkspaceKeepsakeSelectionInteraction {
  readonly key: string;
  /** Candidate-backed identity model; evaluation starts when the picker opens. */
  readonly load: () => ContextualPickerModel<string>;
  readonly owner: KeepsakeSelectionAddress;
  /** Label retained by the trigger before its candidate model is activated. */
  readonly selectedLabel: string;
  readonly selectedKeepsakeKey?: string;
  readonly replaceIntent: (
    keepsakeKey: string,
  ) => WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      { readonly kind: 'ReplaceStartingKeepsake' | 'ReplacePostbossKeepsake' }
    >
  >;
  /**
   * The equip result a drafted keepsake opens, judged as if it were chosen here; undefined for a
   * keepsake without one.
   */
  readonly draftOutcomeFor: (
    keepsakeKey: string,
  ) => WorkspaceKeepsakeEquipResultInteraction | undefined;
  /** Returns a swapped Postboss rack to leaving the held keepsake unchanged. */
  readonly unchangedIntent?: () => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplacePostbossKeepsake' }>
  >;
}

/** Closed immediate acquisitions beneath their exact rack selection. */
export type WorkspaceKeepsakeEquipResultInteraction =
  | WorkspaceJeweledPomEquipResultInteraction
  | WorkspaceExperimentalHammerEquipResultInteraction
  | WorkspaceTranscendentEmbryoEquipResultInteraction;

export interface WorkspaceKeepsakeEquipResultDomain {
  readonly picker: ContextualPickerModel<string>;
  /** The selected result's findings by stable code, in the keepsake's words. */
  readonly selectedFindings: readonly { readonly code: string; readonly message: string }[];
  /** An Embryo result's blessing choice, which its popup edits with the values. */
  readonly blessing?: WorkspaceTranscendentEmbryoBlessingPick;
}

export interface WorkspaceJeweledPomEquipResultInteraction {
  readonly key: string;
  readonly owner: KeepsakeEquipResultAddress & { readonly resultKind: 'jeweledPom' };
  readonly value?: AuthoredKeepsakeEquipResults['jeweledPom'];
  readonly load: (
    value?: AuthoredKeepsakeEquipResults['jeweledPom'],
  ) => WorkspaceKeepsakeEquipResultDomain;
  readonly selectedLabel: string;
  /** The result as its chip: the trait or blessing it gives, an empty slot until chosen. */
  readonly launcher: WorkspaceLauncherPresentation;
  readonly intentFor: (
    value: NonNullable<AuthoredKeepsakeEquipResults['jeweledPom']>,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceJeweledPomEquipResult' }>
  >;
}

export interface WorkspaceExperimentalHammerEquipResultInteraction {
  readonly key: string;
  readonly owner: KeepsakeEquipResultAddress & { readonly resultKind: 'experimentalHammer' };
  readonly value?: AuthoredKeepsakeEquipResults['experimentalHammer'];
  readonly load: (
    value?: AuthoredKeepsakeEquipResults['experimentalHammer'],
  ) => WorkspaceKeepsakeEquipResultDomain;
  readonly selectedLabel: string;
  /** The result as its chip: the trait or blessing it gives, an empty slot until chosen. */
  readonly launcher: WorkspaceLauncherPresentation;
  readonly intentFor: (
    value: NonNullable<AuthoredKeepsakeEquipResults['experimentalHammer']>,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceExperimentalHammerEquipResult' }>
  >;
}

export interface WorkspaceTranscendentEmbryoEquipResultInteraction {
  readonly key: string;
  readonly owner: KeepsakeEquipResultAddress & { readonly resultKind: 'transcendentEmbryo' };
  readonly value?: AuthoredKeepsakeEquipResults['transcendentEmbryo'];
  readonly load: (
    value?: AuthoredKeepsakeEquipResults['transcendentEmbryo'],
  ) => WorkspaceKeepsakeEquipResultDomain;
  readonly selectedLabel: string;
  /** The result as its chip: the blessing it gives, an empty slot until chosen. */
  readonly launcher: WorkspaceLauncherPresentation;
  /** The blessing choice its popup edits, the same one the matured transformations have. */
  readonly blessing: WorkspaceTranscendentEmbryoBlessingLoader;
  readonly intentFor: (
    value: NonNullable<AuthoredKeepsakeEquipResults['transcendentEmbryo']>,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceTranscendentEmbryoEquipResult' }>
  >;
}
