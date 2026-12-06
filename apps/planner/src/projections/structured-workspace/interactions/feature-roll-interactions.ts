import type {
  ContextualPickerItem,
  ContextualPickerModel,
} from '@planner/projections/contextual/contextualPicker';

import { StructuredWorkspaceProjectionContractError } from '../contract';
import type { WorkspaceFeatureRollSlotInteraction } from '../contracts/features';
import type { WorkspaceOccurrenceInteractionRequirement } from './interaction-requirements';
import { projectStableIdentityPicker } from './room-feature-picker-model';

type SlotsRequirement = Extract<
  WorkspaceOccurrenceInteractionRequirement,
  { readonly kind: 'featureRollSlots' }
>;

/**
 * A pin on a slot the reached roll does not restock can be cleared: the clear leads the list,
 * beside a refused pin where there is one.
 */
function withClear(
  model: ContextualPickerModel<string>,
  label: string,
): ContextualPickerModel<string | null> {
  const clear: ContextualPickerItem<null> = Object.freeze({
    key: 'clear',
    value: null,
    label,
    state: 'possible',
    selected: false,
    disabled: false,
  });
  const current = model.sections.find((section) => section.kind === 'selectedInvalid');
  const sections =
    current === undefined
      ? [
          Object.freeze({
            key: 'clear',
            kind: 'category' as const,
            label: '',
            collapsible: false,
            items: Object.freeze([clear]),
          }),
          ...model.sections,
        ]
      : model.sections.map((section) =>
          section === current
            ? Object.freeze({ ...section, items: Object.freeze([...section.items, clear]) })
            : section,
        );
  return Object.freeze({ ...model, sections: Object.freeze(sections) });
}

function bindSlots(
  requirement: SlotsRequirement,
  bound: Map<string, WorkspaceFeatureRollSlotInteraction>,
): void {
  for (const slot of requirement.slots) {
    if (bound.has(slot.interactionKey))
      throw new StructuredWorkspaceProjectionContractError(
        `${slot.interactionKey} has multiple bound roll slots`,
      );
    let model: ContextualPickerModel<string | null> | undefined;
    bound.set(
      slot.interactionKey,
      Object.freeze({
        key: slot.interactionKey,
        owner: requirement.action,
        contextReached: slot.assessed,
        load: () => {
          if (model !== undefined) return model;
          const picker = projectStableIdentityPicker<string>({
            assessment: slot.assessed ? 'assessed' : 'unassessed',
            choices: slot.candidates.map((candidate) => ({
              label: candidate.label,
              value: candidate.key,
            })),
            selected: slot.value ?? undefined,
            selectedLabel: slot.valueLabel,
          });
          model =
            slot.value === null || !slot.assessed || slot.restocked
              ? picker
              : withClear(
                  picker,
                  requirement.feature === 'stygianWell' ? 'Clear item' : 'Clear trait',
                );
          return model;
        },
        intentFor: (value: string | null) =>
          Object.freeze({
            command: Object.freeze(
              requirement.feature === 'stygianWell'
                ? {
                    kind: 'ReplaceStygianWellRollOffer' as const,
                    action: requirement.action,
                    slotKey: slot.slotKey as 'healing' | 'secondLeft' | 'secondRight',
                    itemKey: value,
                  }
                : {
                    kind: 'ReplacePurgingPoolRollSlot' as const,
                    action: requirement.action,
                    slotKey: slot.slotKey as 'left' | 'middle' | 'right',
                    traitKey: value,
                  },
            ),
          }),
      }),
    );
  }
}

/** Binds each Well and Pool reroll's slot pins. */
export function bindFeatureRollInteractions(
  requirements: Iterable<WorkspaceOccurrenceInteractionRequirement>,
): {
  readonly featureRollSlots: ReadonlyMap<string, WorkspaceFeatureRollSlotInteraction>;
} {
  const featureRollSlots = new Map<string, WorkspaceFeatureRollSlotInteraction>();
  for (const requirement of requirements) {
    if (requirement.kind === 'featureRollSlots') bindSlots(requirement, featureRollSlots);
  }
  return Object.freeze({ featureRollSlots });
}
