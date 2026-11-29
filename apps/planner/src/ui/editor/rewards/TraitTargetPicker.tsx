import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { ContextualPickerPopover } from '@planner/ui/controls/ContextualPicker';
import { hintProps } from '@planner/ui/controls/hint';
import { useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import type { SemanticAddress } from '@run-planner/engine/authored-project';

/**
 * One trait target as a chip that opens its picker: the chosen trait, or an empty slot before
 * one is chosen. A pick commits at once through `onSelect`.
 */
export function TraitTargetPicker({
  badge,
  disabledHint,
  emptyIcon,
  model,
  name,
  onOpenChange,
  onSelect,
  open,
  owner,
  rarity,
  target,
}: {
  /** A short corner badge, such as the levels a Pom grants. */
  readonly badge?: string | undefined;
  /** Why the picker cannot open; its presence disables the chip. */
  readonly disabledHint: string | undefined;
  /** The art an empty slot shows, where it has any. */
  readonly emptyIcon?: ArtworkSource | undefined;
  /** Absent while the options load. */
  readonly model: ContextualPickerModel<string> | undefined;
  /** What the chip chooses; it names the trigger and heads the picker. */
  readonly name: string;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelect: (key: string) => void;
  readonly open: boolean;
  /** The owner whose findings mark the chip. */
  readonly owner: SemanticAddress;
  readonly rarity?: string | undefined;
  readonly target: { readonly key: string; readonly label: string } | undefined;
}) {
  const { 'aria-description': findings, ...findingTarget } = useFindingTarget()(owner);
  const interactionDisabled =
    disabledHint !== undefined || findingTarget['data-authoring-locked'] === true;
  const targetLabel = target === undefined ? undefined : `${name}: ${target.label}`;
  return (
    <ContextualPickerPopover
      choiceLabel={name}
      heading={name}
      itemIcon={(item) => traitIcon(item.value)}
      loading={model === undefined}
      model={model ?? { sections: [] }}
      onOpenChange={(next) => onOpenChange(next && !interactionDisabled)}
      onSelect={onSelect}
      open={open && !interactionDisabled}
      searchable
    >
      <button
        aria-expanded={open && !interactionDisabled}
        aria-haspopup="listbox"
        aria-invalid={model?.selected?.state === 'impossible' || undefined}
        aria-label={targetLabel ?? `Choose ${name}`}
        className="contextual-picker-trigger timeline-chip"
        data-candidate-state={model?.selected?.state ?? 'unspecified'}
        data-chip-state={target === undefined ? 'unset' : 'shown'}
        {...(rarity === undefined ? {} : { 'data-rarity': rarity })}
        disabled={interactionDisabled}
        {...findingTarget}
        {...hintProps(
          disabledHint ?? targetLabel ?? name,
          findings ?? model?.selected?.explanations?.join(' '),
        )}
        type="button"
      >
        {target !== undefined ? (
          <ArtworkIcon className="artwork-label-icon" source={traitIcon(target.key)} />
        ) : emptyIcon !== undefined ? (
          <ArtworkIcon className="artwork-label-icon" source={emptyIcon} />
        ) : null}
        {badge === undefined ? null : (
          <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
            {badge}
          </span>
        )}
      </button>
    </ContextualPickerPopover>
  );
}
