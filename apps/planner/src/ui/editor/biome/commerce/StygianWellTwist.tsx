import type { ReactNode } from 'react';
import {
  requireWorkspaceInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomActionRow,
} from '@planner/projections/structured-workspace';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import { wellArtwork } from '@planner/ui/artwork/well/wellArtwork';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { useWorkspaceInteraction } from '@planner/ui/controls/useWorkspaceInteraction';
import { useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import { OfferConditionMark } from '@planner/ui/feedback/OfferConditionMark';
import { RowFlowField } from '../rowFlow';

const wellIcon = (itemKey: string): string | undefined => wellArtwork[itemKey] ?? undefined;

const emptyPicker: ContextualPickerModel<string> = Object.freeze({
  sections: Object.freeze([]),
});

/** A Fateful Twist purchase: the bought item's chip, an arrow, then the item it turned into. */
export function StygianWellTwistChips({
  bought,
  interactions,
  label,
  twist,
}: {
  /** The bought item; the Well's stock is edited in the Overview. */
  readonly bought: ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly label: string;
  readonly twist: NonNullable<WorkspaceRoomActionRow['stygianWellTwist']>;
}) {
  return (
    <>
      {bought}
      <span aria-hidden="true" className="row-reward-arrow">
        →
      </span>
      <RowFlowField field="result">
        <StygianWellTwistResult interactions={interactions} label={label} twist={twist} />
      </RowFlowField>
    </>
  );
}

/** What a Fateful Twist turned the bought item into, picked on its own chip. */
export function StygianWellTwistResult({
  interactions,
  label,
  twist,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly label: string;
  readonly twist: NonNullable<WorkspaceRoomActionRow['stygianWellTwist']>;
}) {
  const interaction = requireWorkspaceInteraction(
    interactions.stygianWellTwistResults,
    twist.interactionKey,
  );
  const picker = useWorkspaceInteraction(interaction);
  const findingTarget = useFindingTarget();
  const executeIntent = useCommandIntent();
  return (
    <>
      <ContextualPicker
        findingTarget={findingTarget(twist.address)}
        ariaLabel={`${label} Twist result`}
        id={`${interaction.key}-picker`}
        itemIcon={(item) => wellIcon(item.value)}
        label=""
        layout="inline"
        loading={picker.pending}
        model={picker.result ?? emptyPicker}
        onOpenChange={(open) => {
          if (open) picker.activate();
        }}
        onSelect={(itemKey) => executeIntent(interaction.intentFor(itemKey))}
        placeholder="Twist result"
        triggerIcon={twist.itemKey === null ? undefined : wellIcon(twist.itemKey)}
        {...(twist.itemLabel === undefined ? {} : { triggerLabel: twist.itemLabel })}
        triggerSize="icon"
        triggerUnknown
        {...(interaction.contextReached ? {} : { disabledHint: candidateWaitingHint })}
      />
      {/* The result is decided at use, so its condition is marked on the result itself. */}
      <OfferConditionMark conditions={[interaction.selectedOfferCondition]} />
    </>
  );
}
