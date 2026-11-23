import type { ReactNode } from 'react';
import type { TraitRarity } from '@run-planner/engine/catalog-schema';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { ContextualPickerPopover } from '@planner/ui/controls/ContextualPicker';
import { hintProps } from '@planner/ui/controls/hint';
import type { SemanticAddress } from '@run-planner/engine/authored-project';
import { useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import { SourceBadgedChip, TimelineChip } from '../rewards/TimelineChip';

/** The target an automatic effect settled, as its rarity before and after or one chip. */
export interface AutomaticEffectTargetValue {
  readonly key: string;
  readonly label: string;
  /** The rarity before and after its growth; equal or only `after` when it shows as one chip. */
  readonly rarity?: { readonly before?: TraitRarity; readonly after?: TraitRarity };
}

/**
 * An automatic effect's source icon, which opens its target picker, then the
 * target it reaches: before and after chips when it grew, one chip otherwise,
 * or an empty slot that opens the same picker. A `line` lays the two out as the
 * effect's own Timeline line. As a `chip` it is the target alone, badged with
 * its source, or the source icon, opening the picker.
 */
export function AutomaticEffectTarget({
  disabledHint,
  line,
  model,
  name,
  onOpenChange,
  onSelect,
  open,
  owner,
  presentation = 'row',
  sourceIcon,
  target,
}: {
  /** Why the picker cannot open; its presence disables both the icon and the empty slot. */
  readonly disabledHint: string | undefined;
  /** Lays out the source icon and the outcome; inline by default. */
  readonly line?:
    ((parts: { readonly source: ReactNode; readonly outcome: ReactNode }) => ReactNode) | undefined;
  readonly model: ContextualPickerModel<string>;
  /** What the source icon edits; it names the trigger and heads the picker. */
  readonly name: string;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelect: (key: string) => void;
  readonly open: boolean;
  /** The outcome the target belongs to; its findings mark the source icon. */
  readonly owner: SemanticAddress;
  readonly presentation?: ControlPresentation;
  readonly sourceIcon: ArtworkSource | undefined;
  readonly target: AutomaticEffectTargetValue | undefined;
}) {
  const { 'aria-description': findings, ...findingTarget } = useFindingTarget()(owner);
  const before = target?.rarity?.before;
  const after = target?.rarity?.after;
  const interactionDisabled =
    disabledHint !== undefined || findingTarget['data-authoring-locked'] === true;
  // A reached target is the outcome, badged with the effect that produced it.
  if (presentation === 'chip')
    return (
      <SourceBadgedChip source={target === undefined ? undefined : sourceIcon}>
        <ContextualPickerPopover
          choiceLabel={name}
          heading={name}
          itemIcon={(item) => traitIcon(item.value)}
          model={model}
          onOpenChange={(next) => onOpenChange(next && !interactionDisabled)}
          onSelect={onSelect}
          open={open && !interactionDisabled}
          searchable
        >
          <button
            aria-expanded={open && !interactionDisabled}
            aria-haspopup="listbox"
            aria-invalid={model.selected?.state === 'impossible' || undefined}
            aria-label={target === undefined ? `Choose ${name}` : `${name}: ${target.label}`}
            className="contextual-picker-trigger timeline-chip"
            data-chip-state={target === undefined ? 'unset' : 'shown'}
            {...(after === undefined ? {} : { 'data-rarity': after })}
            disabled={interactionDisabled}
            {...findingTarget}
            {...hintProps(
              disabledHint ?? (target === undefined ? name : `${name}: ${target.label}`),
              findings ?? model.selected?.explanations?.join(' '),
            )}
            type="button"
          >
            <ArtworkIcon
              className="artwork-label-icon"
              source={target === undefined ? sourceIcon : traitIcon(target.key)}
            />
          </button>
        </ContextualPickerPopover>
      </SourceBadgedChip>
    );
  const source = (
    <ContextualPickerPopover
      choiceLabel={name}
      heading={name}
      itemIcon={(item) => traitIcon(item.value)}
      model={model}
      onOpenChange={(next) => onOpenChange(next && !interactionDisabled)}
      onSelect={onSelect}
      open={open && !interactionDisabled}
      searchable
    >
      <button
        aria-expanded={open && !interactionDisabled}
        aria-haspopup="listbox"
        aria-invalid={model.selected?.state === 'impossible' || undefined}
        aria-label={name}
        className="contextual-picker-trigger timeline-chip"
        data-candidate-state={model.selected?.state ?? 'unspecified'}
        disabled={interactionDisabled}
        {...findingTarget}
        // On its own line the icon is the effect's only name; inline, the target's is shown.
        {...hintProps(
          disabledHint ?? (line === undefined ? target?.label : name),
          findings ?? model.selected?.explanations?.join(' '),
          name,
        )}
        type="button"
      >
        <ArtworkIcon className="artwork-label-icon" source={sourceIcon} />
      </button>
    </ContextualPickerPopover>
  );
  const outcome =
    target === undefined ? (
      <button
        aria-label={`Choose ${name}`}
        className="timeline-chip"
        data-chip-state="unset"
        disabled={interactionDisabled}
        onClick={() => onOpenChange(true)}
        tabIndex={-1}
        type="button"
      />
    ) : (
      <span className="automatic-effect-outcome">
        {before !== undefined && after !== undefined && before !== after ? (
          <>
            <TargetChip rarity={before} target={target} />
            <span aria-hidden="true" className="row-reward-arrow">
              →
            </span>
          </>
        ) : null}
        <TargetChip rarity={after} target={target} />
      </span>
    );
  if (line !== undefined) return line({ source, outcome });
  return (
    <span className="automatic-effect-target">
      {source}
      {outcome}
    </span>
  );
}

function TargetChip({
  rarity,
  target,
}: {
  readonly rarity: TraitRarity | undefined;
  readonly target: AutomaticEffectTargetValue;
}) {
  return (
    <TimelineChip
      chip={{
        key: target.key,
        label: rarity === undefined ? target.label : `${target.label}, ${rarity}`,
        icon: target.key,
        ...(rarity === undefined ? {} : { rarity }),
        state: 'shown',
      }}
    />
  );
}
