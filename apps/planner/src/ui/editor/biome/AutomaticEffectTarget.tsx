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
import { ArtworkChip, SourceBadgedChip, TimelineChip } from '../rewards/TimelineChip';

/** The target an automatic effect settled, as its rarity before and after or one chip. */
export interface AutomaticEffectTargetValue {
  readonly key: string;
  readonly label: string;
  /** The rarity before and after its growth; equal or only `after` when it shows as one chip. */
  readonly rarity?: { readonly before?: TraitRarity; readonly after?: TraitRarity };
}

/**
 * An automatic effect's source icon, then the target it reaches: before and after chips when
 * it grew, one chip otherwise, or an empty slot. The target is the choice: its chip at its
 * rarity before, or the empty slot before one is chosen, opens the target picker; the icon and
 * the grown result only show. A `line` lays the two out as the effect's own Timeline line. As a
 * `chip` it is the result alone, badged with its source, or the source icon, opening the picker.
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
  sourceName,
  target,
}: {
  /** Why the picker cannot open; its presence disables the target chip. */
  readonly disabledHint: string | undefined;
  /** Lays out the source icon and the outcome; inline by default. */
  readonly line?:
    ((parts: { readonly source: ReactNode; readonly outcome: ReactNode }) => ReactNode) | undefined;
  readonly model: ContextualPickerModel<string>;
  /** What the target chip chooses; it names the trigger and heads the picker. */
  readonly name: string;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelect: (key: string) => void;
  readonly open: boolean;
  /** The outcome the target belongs to; its findings mark the target chip. */
  readonly owner: SemanticAddress;
  readonly presentation?: ControlPresentation;
  readonly sourceIcon: ArtworkSource | undefined;
  /** The effect the source icon shows. */
  readonly sourceName: string;
  readonly target: AutomaticEffectTargetValue | undefined;
}) {
  const { 'aria-description': findings, ...findingTarget } = useFindingTarget()(owner);
  const before = target?.rarity?.before;
  const after = target?.rarity?.after;
  const interactionDisabled =
    disabledHint !== undefined || findingTarget['data-authoring-locked'] === true;
  const grew = before !== undefined && after !== undefined && before !== after;
  // In a row the chosen target shows at its rarity before; on the rail it stands as the result.
  const triggerRarity = presentation === 'chip' || !grew ? (after ?? before) : before;
  const targetLabel = target === undefined ? undefined : `${name}: ${target.label}`;
  const trigger = (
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
        aria-label={targetLabel ?? `Choose ${name}`}
        className="contextual-picker-trigger timeline-chip"
        data-candidate-state={model.selected?.state ?? 'unspecified'}
        data-chip-state={target === undefined ? 'unset' : 'shown'}
        {...(triggerRarity === undefined ? {} : { 'data-rarity': triggerRarity })}
        disabled={interactionDisabled}
        {...findingTarget}
        {...hintProps(
          disabledHint ?? targetLabel ?? name,
          findings ?? model.selected?.explanations?.join(' '),
        )}
        type="button"
      >
        {target !== undefined ? (
          <ArtworkIcon className="artwork-label-icon" source={traitIcon(target.key)} />
        ) : presentation === 'chip' ? (
          <ArtworkIcon className="artwork-label-icon" source={sourceIcon} />
        ) : null}
      </button>
    </ContextualPickerPopover>
  );
  // A reached target is the outcome, badged with the effect that produced it.
  if (presentation === 'chip')
    return (
      <SourceBadgedChip source={target === undefined ? undefined : sourceIcon}>
        {trigger}
      </SourceBadgedChip>
    );
  const source = <ArtworkChip icon={sourceIcon} label={sourceName} />;
  const outcome = (
    <span className="automatic-effect-outcome">
      {trigger}
      {target !== undefined && grew ? (
        <>
          <span aria-hidden="true" className="row-reward-arrow">
            →
          </span>
          <TargetChip rarity={after} target={target} />
        </>
      ) : null}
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
