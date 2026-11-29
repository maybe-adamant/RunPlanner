import type {
  WorkspaceLevelResolutionControl,
  WorkspaceLevelResolutionInteraction,
} from '../contracts/traits';
import type {
  AuthoredLevelResolution,
  JudgmentArcanaAddress,
  FigurineArcanaAddress,
  KeepsakeEquipResultAddress,
  KeepsakeSelectionAddress,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import { semanticAddressKey } from '@run-planner/engine/authored-project';
import type {
  KeepsakeSelectionUnavailableReason,
  TranscendentEmbryoBlessingDomain,
} from '@run-planner/engine/simulation';
import {
  formatFindingSentence,
  presentTraitCandidateFinding,
  type TraitCandidateFindingCode,
} from '@planner/projections/evaluationProjection';
import type { CandidateProjectionSession } from '@planner/projections/candidates/candidateProjection';
import { projectDirectTraitOutcomePicker } from '@planner/projections/contextual/directTraitOutcomeProjection';
import { projectRandomLevelTarget } from '@planner/projections/contextual/levelResolutionTargetPicker';
import {
  keepsakeTraitResultLauncherPresentation,
  levelResolutionLauncherPresentation,
  transcendentEmbryoLauncherPresentation,
} from './launcher-presentation';
import type {
  CandidateOptionProjection,
  KeepsakeEquipResultOptionProjection,
  KeepsakeEquipResultProjection,
} from '@planner/projections/candidates/candidateProjection';
import type {
  ContextualPickerModel,
  ContextualPickerProjectionService,
} from '@planner/projections/contextual/contextualPicker';

import { levelResolutionCommandFor } from './reward-child-command-binding';
import type {
  WorkspaceKeepsakeEquipResultInteraction,
  WorkspaceKeepsakeEquipResultDomain,
  WorkspaceKeepsakeSelectionInteraction,
  WorkspaceTranscendentEmbryoBlessingPick,
} from '../contract';
import type {
  WorkspaceJudgmentArcanaInteraction,
  WorkspaceFigurineArcanaInteraction,
  WorkspaceSteadyGrowthControl,
  WorkspaceSteadyGrowthInteraction,
  WorkspaceTranscendentEmbryoControl,
  WorkspaceTranscendentEmbryoInteraction,
  WorkspaceFountainRarityControl,
  WorkspaceFountainRarityInteraction,
} from '../contracts/timeline';

function projectKeepsakeSelectionPicker(
  contextualPicker: ContextualPickerProjectionService,
  catalog: Catalog,
  options: readonly CandidateOptionProjection<string>[],
  selectedKey: string | undefined,
): ContextualPickerModel<string> {
  const projected = contextualPicker.project(
    options,
    (option) => {
      const reason =
        option.evaluation.kind === 'keepsakeSelection'
          ? option.evaluation.result.options.find((entry) => entry.key === option.value)
              ?.unavailableReason
          : undefined;
      return Object.freeze({
        label: catalog.keepsakes.byKey[option.value]?.label ?? option.value,
        selected: option.value === selectedKey,
        ...(reason === undefined
          ? {}
          : {
              explanations: Object.freeze([
                { kind: 'keepsake', message: keepsakeUnavailableMessage[reason] },
              ]),
            }),
      });
    },
    (value) => value,
  );
  return projected;
}

const keepsakeUnavailableMessage = {
  alreadyEquipped: 'Already equipped.',
  removed: 'Already given up earlier this run.',
  unfatedEnabling: 'Unavailable while the run is Unfated.',
  encounterHistory: 'An earlier encounter this run rules it out.',
} as const satisfies Readonly<Record<KeepsakeSelectionUnavailableReason, string>>;

/** One equip result's own finding codes, in the keepsake's words. */
function equipResultReasons(
  resultKind: 'jeweledPom' | 'experimentalHammer' | 'transcendentEmbryo',
  option: KeepsakeEquipResultOptionProjection,
): readonly { readonly kind: string; readonly message: string }[] {
  return option.findings.map((code) => {
    if (code !== 'keepsakeEquipResultUnavailable') {
      const copy = presentTraitCandidateFinding(code as TraitCandidateFindingCode);
      return { kind: 'trait', message: formatFindingSentence(copy ?? { title: code }) };
    }
    switch (resultKind) {
      case 'experimentalHammer':
        return {
          kind: 'keepsake',
          message:
            option.value === '__exhausted'
              ? 'A compatible Hammer is still available.'
              : 'Not a Hammer for the active weapon.',
        };
      case 'jeweledPom':
        return { kind: 'keepsake', message: 'Jeweled Pom grants a trait only while Fated.' };
      case 'transcendentEmbryo':
        return { kind: 'keepsake', message: 'Not an eligible Chaos blessing here.' };
    }
  });
}

function equipResultLabel(
  catalog: Catalog,
  resultKind: 'jeweledPom' | 'experimentalHammer' | 'transcendentEmbryo',
  value: string,
): string {
  if (resultKind === 'experimentalHammer' && value === '__exhausted') return 'No compatible Hammer';
  if (resultKind === 'transcendentEmbryo')
    return catalog.chaos.blessings.byKey[value]?.label ?? value;
  return catalog.traits.byKey[value]?.label ?? value;
}

/** One Embryo grant's blessing choice as the blessing popup lists it. */
function projectTranscendentEmbryoBlessingPick(
  catalog: Catalog,
  domain: TranscendentEmbryoBlessingDomain,
): WorkspaceTranscendentEmbryoBlessingPick {
  const selectedKey = domain.selected?.blessingKey;
  return Object.freeze({
    rarity: domain.rarity,
    picker: projectDirectTraitOutcomePicker(
      domain.options.map((option) =>
        Object.freeze({
          value: option.blessingKey,
          support: option.possible ? ('possible' as const) : ('impossible' as const),
          selected: option.blessingKey === selectedKey,
          ...(option.possible ? {} : { reason: 'unavailable' as const }),
        }),
      ),
      (blessingKey) => catalog.chaos.blessings.byKey[blessingKey]?.label ?? blessingKey,
      (blessingKey) => blessingKey,
    ),
    options: domain.options,
    selectedPossible: domain.selectedPossible,
    emptyNoOp: domain.eligibleBlessingKeys.length === 0,
  });
}

function projectKeepsakeEquipResultDomain(
  contextualPicker: ContextualPickerProjectionService,
  catalog: Catalog,
  resultKind: 'jeweledPom' | 'experimentalHammer' | 'transcendentEmbryo',
  { options, blessing }: KeepsakeEquipResultProjection,
  selectedValue: string | undefined,
): WorkspaceKeepsakeEquipResultDomain {
  const findingsByValue = new Map(options.map((option) => [option.value, option]));
  const pick =
    blessing === undefined ? undefined : projectTranscendentEmbryoBlessingPick(catalog, blessing);
  const picker =
    pick?.picker ??
    contextualPicker.project(
      options,
      (option) =>
        Object.freeze({
          label: equipResultLabel(catalog, resultKind, option.value),
          selected: option.value === selectedValue,
          ...(findingsByValue.get(option.value)?.findings.length
            ? {
                explanations: Object.freeze(
                  equipResultReasons(resultKind, findingsByValue.get(option.value)!),
                ),
              }
            : {}),
        }),
      (value) => value,
    );
  const selected = options.find((option) => option.value === selectedValue);
  const selectedReasons = selected === undefined ? [] : equipResultReasons(resultKind, selected);
  return Object.freeze({
    picker,
    selectedFindings: Object.freeze(
      (selected?.findings ?? []).map((code, at) =>
        Object.freeze({ code, message: selectedReasons[at]!.message }),
      ),
    ),
    ...(pick === undefined ? {} : { blessing: pick }),
  });
}

/**
 * One keepsake equip result's interaction: the saved result, or with `keepsakeKey` the result a
 * drafted keepsake would open, judged as if that keepsake were chosen.
 */
function bindKeepsakeEquipResultInteraction(
  catalog: Catalog,
  candidates: CandidateProjectionSession,
  contextualPicker: ContextualPickerProjectionService,
  key: string,
  control: {
    readonly address: KeepsakeEquipResultAddress;
    readonly value?: import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults[keyof import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults];
  },
  keepsakeKey?: string,
): WorkspaceKeepsakeEquipResultInteraction | undefined {
  const effect = catalog.keepsakes.values.find(
    (keepsake) => keepsake.effect?.kind === control.address.resultKind,
  )?.effect;
  if (effect === undefined)
    throw new Error(`Missing ${control.address.resultKind} keepsake descriptor`);
  if (effect.kind === 'experimentalHammer') {
    const value =
      control.value as import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['experimentalHammer'];
    return Object.freeze({
      key,
      owner: control.address as KeepsakeEquipResultAddress & {
        readonly resultKind: 'experimentalHammer';
      },
      ...(control.value === undefined
        ? {}
        : {
            value:
              control.value as import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['experimentalHammer'],
          }),
      load: (nextValue = value) =>
        projectKeepsakeEquipResultDomain(
          contextualPicker,
          catalog,
          'experimentalHammer',
          candidates.keepsakeEquipResult(control.address, nextValue, keepsakeKey),
          nextValue?.kind === 'selected'
            ? nextValue.traitKey
            : nextValue?.kind === 'exhausted'
              ? '__exhausted'
              : undefined,
        ),
      selectedLabel:
        value?.kind === 'selected'
          ? equipResultLabel(catalog, 'experimentalHammer', value.traitKey)
          : value?.kind === 'exhausted'
            ? 'No compatible Hammer'
            : 'Choose compatible Hammer',
      launcher: keepsakeTraitResultLauncherPresentation(
        catalog,
        'Experimental Hammer',
        value?.kind === 'selected' ? value.traitKey : undefined,
        value?.kind === 'exhausted' ? 'No compatible Hammer' : undefined,
      ),
      intentFor: (
        value: NonNullable<
          import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['experimentalHammer']
        >,
      ) =>
        Object.freeze({
          command: Object.freeze({
            kind: 'ReplaceExperimentalHammerEquipResult' as const,
            result: control.address as KeepsakeEquipResultAddress & {
              readonly resultKind: 'experimentalHammer';
            },
            value,
          }),
        }),
    });
  }
  if (effect.kind === 'transcendentEmbryo') {
    const value =
      control.value as import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['transcendentEmbryo'];
    return Object.freeze({
      key,
      owner: control.address as KeepsakeEquipResultAddress & {
        readonly resultKind: 'transcendentEmbryo';
      },
      ...(control.value === undefined
        ? {}
        : {
            value:
              control.value as import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['transcendentEmbryo'],
          }),
      load: (nextValue = value) =>
        projectKeepsakeEquipResultDomain(
          contextualPicker,
          catalog,
          'transcendentEmbryo',
          candidates.keepsakeEquipResult(control.address, nextValue, keepsakeKey),
          nextValue?.blessingKey,
        ),
      selectedLabel:
        value?.blessingKey === undefined
          ? 'Choose Chaos blessing'
          : equipResultLabel(catalog, 'transcendentEmbryo', value.blessingKey),
      launcher: transcendentEmbryoLauncherPresentation(catalog, value?.blessingKey),
      blessing: (nextValue = value) =>
        projectKeepsakeEquipResultDomain(
          contextualPicker,
          catalog,
          'transcendentEmbryo',
          candidates.keepsakeEquipResult(control.address, nextValue, keepsakeKey),
          nextValue?.blessingKey,
        ).blessing,
      intentFor: (
        value: NonNullable<
          import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['transcendentEmbryo']
        >,
      ) =>
        Object.freeze({
          command: Object.freeze({
            kind: 'ReplaceTranscendentEmbryoEquipResult' as const,
            result: control.address as KeepsakeEquipResultAddress & {
              readonly resultKind: 'transcendentEmbryo';
            },
            value,
          }),
        }),
    });
  }
  if (effect.kind !== 'jeweledPom') return undefined;
  const value =
    control.value as import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['jeweledPom'];
  return Object.freeze({
    key,
    owner: control.address as KeepsakeEquipResultAddress & {
      readonly resultKind: 'jeweledPom';
    },
    ...(control.value === undefined
      ? {}
      : {
          value:
            control.value as import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['jeweledPom'],
        }),
    load: (nextValue = value) =>
      projectKeepsakeEquipResultDomain(
        contextualPicker,
        catalog,
        'jeweledPom',
        candidates.keepsakeEquipResult(control.address, nextValue, keepsakeKey),
        nextValue?.traitKey,
      ),
    selectedLabel:
      value?.traitKey === undefined
        ? 'Choose Hades trait'
        : equipResultLabel(catalog, 'jeweledPom', value.traitKey),
    launcher: keepsakeTraitResultLauncherPresentation(catalog, 'Jeweled Pom', value?.traitKey),
    intentFor: (
      value: NonNullable<
        import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults['jeweledPom']
      >,
    ) =>
      Object.freeze({
        command: Object.freeze({
          kind: 'ReplaceJeweledPomEquipResult' as const,
          result: control.address as KeepsakeEquipResultAddress & {
            readonly resultKind: 'jeweledPom';
          },
          value,
        }),
      }),
  });
}

/** Binds level, target-resolution, and route-state child interactions. */
export function bindResolutionInteractions(input: {
  readonly catalog: Catalog;
  readonly candidates: CandidateProjectionSession;
  readonly contextualPicker: ContextualPickerProjectionService;
  readonly levelResolutionControls: ReadonlyMap<string, WorkspaceLevelResolutionControl>;
  readonly steadyGrowthControls: ReadonlyMap<string, WorkspaceSteadyGrowthControl>;
  readonly transcendentEmbryoControls: ReadonlyMap<string, WorkspaceTranscendentEmbryoControl>;
  readonly fountainRarityControls: ReadonlyMap<string, WorkspaceFountainRarityControl>;
  readonly judgmentArcanaControls?: ReadonlyMap<
    string,
    { readonly address: JudgmentArcanaAddress; readonly value: readonly string[] }
  >;
  readonly figurineArcanaControls?: ReadonlyMap<
    string,
    { readonly address: FigurineArcanaAddress; readonly value: readonly string[] }
  >;
  readonly keepsakeSelectionControls?: ReadonlyMap<
    string,
    {
      readonly address: KeepsakeSelectionAddress;
      readonly selectedKeepsakeKey?: string;
    }
  >;
  readonly keepsakeEquipResultControls?: ReadonlyMap<
    string,
    {
      readonly address: KeepsakeEquipResultAddress;
      readonly value?: import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults[keyof import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults];
    }
  >;
}): Readonly<{
  readonly levelResolutions: ReadonlyMap<string, WorkspaceLevelResolutionInteraction>;
  readonly steadyGrowth: ReadonlyMap<string, WorkspaceSteadyGrowthInteraction>;
  readonly transcendentEmbryo: ReadonlyMap<string, WorkspaceTranscendentEmbryoInteraction>;
  readonly fountainRarity: ReadonlyMap<string, WorkspaceFountainRarityInteraction>;
  readonly judgmentArcana: ReadonlyMap<string, WorkspaceJudgmentArcanaInteraction>;
  readonly figurineArcana: ReadonlyMap<string, WorkspaceFigurineArcanaInteraction>;
  readonly keepsakeSelections: ReadonlyMap<string, WorkspaceKeepsakeSelectionInteraction>;
  readonly keepsakeEquipResults: ReadonlyMap<string, WorkspaceKeepsakeEquipResultInteraction>;
}> {
  const {
    catalog,
    candidates,
    contextualPicker,
    levelResolutionControls: effectiveLevelResolutionControls,
    steadyGrowthControls: effectiveSteadyGrowthControls,
    transcendentEmbryoControls,
    fountainRarityControls,
    judgmentArcanaControls,
    figurineArcanaControls,
    keepsakeSelectionControls,
    keepsakeEquipResultControls,
  } = input;
  const levelResolutions = new Map<string, WorkspaceLevelResolutionInteraction>();
  for (const [key, control] of effectiveLevelResolutionControls) {
    const traitLabel = (traitKey: string) => catalog.traits.byKey[traitKey]?.label ?? traitKey;
    const { value } = control;
    const randomTarget =
      value.kind === 'random'
        ? Object.freeze({
            targetTraitKey: value.targetTraitKey,
            load: () =>
              projectRandomLevelTarget({
                candidate: candidates.levelResolution(control.address, value),
                current: value.targetTraitKey,
                traitLabel,
              }),
            intentFor: (targetTraitKey: string | null) =>
              Object.freeze({
                command: levelResolutionCommandFor(control.address, {
                  kind: 'random',
                  targetTraitKey,
                }),
              }),
          })
        : undefined;
    levelResolutions.set(
      key,
      Object.freeze({
        acquisitionRoleLabel: control.acquisitionRoleLabel,
        ...(randomTarget === undefined ? {} : { randomTarget }),
        ...(control.screenRerolls === undefined ? {} : { screenRerolls: control.screenRerolls }),
        launcher: levelResolutionLauncherPresentation(
          catalog,
          control.value,
          control.levelCount,
          control.fallsBackToGold
            ? 'fallbackGold'
            : control.settledEmptyNoOp
              ? 'noEligibleTraits'
              : undefined,
        ),
        intentFor: (value: AuthoredLevelResolution) =>
          Object.freeze({ command: levelResolutionCommandFor(control.address, value) }),
        key,
        levelCount: control.levelCount,
        ...(control.fallsBackToGold ? { fallsBackToGold: true as const } : {}),
        contextReached: candidates.levelResolutionReached(control.address),
        load: (value = control.value) => candidates.levelResolution(control.address, value),
        owner: control.address,
        traitLabel,
        value: control.value,
      }),
    );
  }
  const steadyGrowth = new Map<string, WorkspaceSteadyGrowthInteraction>();
  for (const [key, control] of effectiveSteadyGrowthControls) {
    steadyGrowth.set(
      key,
      Object.freeze({
        key,
        owner: control.address,
        intentFor: (targetTraitKey: string | null) =>
          Object.freeze({
            command: Object.freeze({
              kind: 'ReplaceSteadyGrowthTarget' as const,
              outcome: control.address,
              targetTraitKey,
            }),
          }),
        forTarget: (targetTraitKey: string | null | undefined = control.targetTraitKey) =>
          Object.freeze({
            load: () => {
              const evaluated = candidates.steadyGrowthOutcome(control.address, targetTraitKey);
              if (evaluated.kind !== 'steadyGrowthOutcome') return undefined;
              return Object.freeze({
                emptyNoOp: evaluated.result.emptyNoOp,
                picker: projectDirectTraitOutcomePicker(
                  [
                    ...new Set([
                      ...evaluated.result.eligibleTargetKeys,
                      ...(targetTraitKey === null || targetTraitKey === undefined
                        ? []
                        : [targetTraitKey]),
                    ]),
                  ].map((traitKey) =>
                    Object.freeze({
                      value: traitKey,
                      support: evaluated.result.eligibleTargetKeys.includes(traitKey)
                        ? ('possible' as const)
                        : ('impossible' as const),
                      selected: traitKey === (targetTraitKey ?? undefined),
                      ...(evaluated.result.eligibleTargetKeys.includes(traitKey)
                        ? {}
                        : { reason: 'unavailable' as const }),
                    }),
                  ),
                  (traitKey) => catalog.traits.byKey[traitKey]?.label ?? traitKey,
                  (traitKey) => traitKey,
                ),
                selectedPossible: evaluated.result.selectedPossible,
              });
            },
          }),
        traitLabel: (traitKey: string) => catalog.traits.byKey[traitKey]?.label ?? traitKey,
      }),
    );
  }
  const transcendentEmbryo = new Map<string, WorkspaceTranscendentEmbryoInteraction>();
  for (const [key, control] of transcendentEmbryoControls) {
    transcendentEmbryo.set(
      key,
      Object.freeze({
        key,
        owner: control.address,
        intentFor: (
          value:
            import('@run-planner/engine/authored-project').AuthoredTranscendentEmbryoOutcome | null,
        ) =>
          Object.freeze({
            command: Object.freeze({
              kind: 'ReplaceTranscendentEmbryoTransformation' as const,
              outcome: control.address,
              value,
            }),
          }),
        ...(control.value === undefined ? {} : { value: control.value }),
        load: (
          value:
            | import('@run-planner/engine/authored-project').AuthoredTranscendentEmbryoOutcome
            | undefined = control.value,
        ) => {
          const evaluated = candidates.transcendentEmbryoOutcome(control.address, value);
          return evaluated.kind === 'transcendentEmbryoOutcome'
            ? projectTranscendentEmbryoBlessingPick(catalog, evaluated.result)
            : undefined;
        },
        launcher: transcendentEmbryoLauncherPresentation(
          catalog,
          control.value?.blessingKey,
          control.rarity,
        ),
      }),
    );
  }
  const fountainRarity = new Map<string, WorkspaceFountainRarityInteraction>();
  for (const [key, control] of fountainRarityControls) {
    fountainRarity.set(
      key,
      Object.freeze({
        key,
        owner: control.address,
        intentFor: (targetTraitKey: string | null) =>
          Object.freeze({
            command: Object.freeze({
              kind: 'ReplaceFountainRarityTarget' as const,
              outcome: control.address,
              targetTraitKey,
            }),
          }),
        forTarget: (targetTraitKey: string | null | undefined = control.targetTraitKey) =>
          Object.freeze({
            load: () => {
              const evaluated = candidates.fountainRarityOutcome(control.address, targetTraitKey);
              if (evaluated.kind !== 'fountainRarityOutcome') return undefined;
              return Object.freeze({
                picker: projectDirectTraitOutcomePicker(
                  [
                    ...new Set([
                      ...evaluated.result.mutationTargetKeys,
                      ...(targetTraitKey === null || targetTraitKey === undefined
                        ? []
                        : [targetTraitKey]),
                    ]),
                  ].map((traitKey) => {
                    // Only a pending Phial with mutation targets takes one.
                    const supported =
                      evaluated.result.targetRequired &&
                      evaluated.result.mutationTargetKeys.includes(traitKey);
                    return Object.freeze({
                      value: traitKey,
                      support: supported ? ('possible' as const) : ('impossible' as const),
                      selected: traitKey === (targetTraitKey ?? undefined),
                      ...(supported ? {} : { reason: 'unavailable' as const }),
                    });
                  }),
                  (traitKey) => catalog.traits.byKey[traitKey]?.label ?? traitKey,
                  (traitKey) => traitKey,
                ),
                selectedPossible: evaluated.result.selectedPossible,
                targetRequired: evaluated.result.targetRequired,
              });
            },
          }),
        traitLabel: (traitKey: string) => catalog.traits.byKey[traitKey]?.label ?? traitKey,
      }),
    );
  }
  const judgmentArcana = new Map<string, WorkspaceJudgmentArcanaInteraction>();
  for (const [key, control] of judgmentArcanaControls ?? []) {
    judgmentArcana.set(
      key,
      Object.freeze({
        choices: Object.freeze(
          catalog.arcanaCards.values.map((card) =>
            Object.freeze({ label: card.label, value: card.key }),
          ),
        ),
        intentFor: (arcanaKeys: readonly string[]) =>
          Object.freeze({
            command: Object.freeze({
              kind: 'ReplaceJudgmentArcana' as const,
              judgment: control.address,
              arcanaKeys: Object.freeze([...arcanaKeys]),
            }),
          }),
        key,
        load: (arcanaKeys = control.value) =>
          candidates.judgmentArcana(control.address, arcanaKeys),
        owner: control.address,
        value: control.value,
      }),
    );
  }
  const figurineArcana = new Map<string, WorkspaceFigurineArcanaInteraction>();
  for (const [key, control] of figurineArcanaControls ?? []) {
    figurineArcana.set(
      key,
      Object.freeze({
        choices: Object.freeze(
          catalog.arcanaCards.values.map((card) =>
            Object.freeze({ label: card.label, value: card.key }),
          ),
        ),
        intentFor: (arcanaKeys: readonly string[]) =>
          Object.freeze({
            command: Object.freeze({
              kind: 'ReplaceFigurineArcana' as const,
              figurine: control.address,
              arcanaKeys: Object.freeze([...arcanaKeys]),
            }),
          }),
        key,
        load: (arcanaKeys = control.value) =>
          candidates.figurineArcana(control.address, arcanaKeys),
        owner: control.address,
        value: control.value,
      }),
    );
  }
  const keepsakeSelections = new Map<string, WorkspaceKeepsakeSelectionInteraction>();
  for (const [key, control] of keepsakeSelectionControls ?? []) {
    const selectedKey = control.selectedKeepsakeKey;
    const postboss = control.address.owner !== 'routeStart';
    keepsakeSelections.set(
      key,
      Object.freeze({
        key,
        load: () =>
          projectKeepsakeSelectionPicker(
            contextualPicker,
            catalog,
            candidates.keepsakeSelections(control.address),
            selectedKey,
          ),
        owner: control.address,
        draftOutcomeFor: (keepsakeKey: string) => {
          const equipResult = candidates
            .keepsakeSelections(control.address)
            .find((option) => option.value === keepsakeKey)?.equipResult;
          return equipResult === undefined
            ? undefined
            : bindKeepsakeEquipResultInteraction(
                catalog,
                candidates,
                contextualPicker,
                semanticAddressKey(equipResult),
                { address: equipResult },
                keepsakeKey,
              );
        },
        selectedLabel:
          catalog.keepsakes.byKey[selectedKey ?? '']?.label ??
          (postboss ? 'Unchanged' : (selectedKey ?? 'Choose keepsake')),
        ...(selectedKey === undefined ? {} : { selectedKeepsakeKey: selectedKey }),
        replaceIntent: (keepsakeKey: string) =>
          Object.freeze({
            command: postboss
              ? Object.freeze({
                  kind: 'ReplacePostbossKeepsake' as const,
                  selection: control.address as Extract<
                    KeepsakeSelectionAddress,
                    {
                      readonly owner: import('@run-planner/engine/authored-project').OccurrenceAddress;
                    }
                  >,
                  keepsakeKey,
                })
              : Object.freeze({
                  kind: 'ReplaceStartingKeepsake' as const,
                  selection: control.address as Extract<
                    KeepsakeSelectionAddress,
                    { readonly owner: 'routeStart' }
                  >,
                  keepsakeKey,
                }),
          }),
        ...(postboss && selectedKey !== undefined
          ? {
              unchangedIntent: () =>
                Object.freeze({
                  command: Object.freeze({
                    kind: 'ReplacePostbossKeepsake' as const,
                    selection: control.address as Extract<
                      KeepsakeSelectionAddress,
                      {
                        readonly owner: import('@run-planner/engine/authored-project').OccurrenceAddress;
                      }
                    >,
                    keepsakeKey: null,
                  }),
                }),
            }
          : {}),
      }),
    );
  }
  const keepsakeEquipResults = new Map<string, WorkspaceKeepsakeEquipResultInteraction>();
  for (const [key, control] of keepsakeEquipResultControls ?? []) {
    const interaction = bindKeepsakeEquipResultInteraction(
      catalog,
      candidates,
      contextualPicker,
      key,
      control,
    );
    if (interaction !== undefined) keepsakeEquipResults.set(key, interaction);
  }
  return Object.freeze({
    levelResolutions,
    steadyGrowth,
    transcendentEmbryo,
    fountainRarity,
    judgmentArcana,
    figurineArcana,
    keepsakeSelections,
    keepsakeEquipResults,
  });
}
