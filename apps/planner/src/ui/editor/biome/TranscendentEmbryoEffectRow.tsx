import { useEffect } from 'react';
import { useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceTranscendentEmbryoControl,
  type WorkspaceTranscendentEmbryoInteraction,
} from '@planner/projections/structured-workspace';
import { useWorkspaceInteraction } from '@planner/ui/controls/useWorkspaceInteraction';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { keepsakeArtwork } from '@planner/ui/controls/keepsakes/keepsakeArtwork';
import { hintProps } from '@planner/ui/controls/hint';
import { ArtworkChip } from '../rewards/TimelineChip';
import { TranscendentEmbryoBlessingLauncher } from '../rewards/TranscendentEmbryoBlessing';
import { TimelineRow } from './TimelineRow';

/**
 * React owner for the automatic Transcendent Embryo transformation: the Embryo it comes from,
 * then its blessing, which opens the blessing popup.
 */
export function TranscendentEmbryoEffectRow({
  control,
  interactions,
  presentation = 'row',
}: {
  readonly control: WorkspaceTranscendentEmbryoControl;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation?: ControlPresentation;
}) {
  const executeIntent = useCommandIntent();
  const findingTarget = useFindingTarget();
  const interaction = requireWorkspaceInteraction(
    interactions.transcendentEmbryo,
    workspaceInteractionKey(control.address),
  );
  const blessing = (
    <TranscendentEmbryoBlessingLauncher
      launcher={interaction.launcher}
      load={interaction.load}
      onSave={(value) => executeIntent(interaction.intentFor(value))}
      presentation={presentation}
      target={findingTarget(control.address)}
      value={control.value}
    />
  );
  return presentation === 'chip' ? (
    blessing
  ) : (
    <TimelineRow
      aria-label="Transcendent Embryo"
      aria-description="Automatic effect"
      compact={presentation === 'mark'}
      data-action-accent="automatic"
      editors={
        <span className="automatic-effect-target">
          <ArtworkChip icon={keepsakeArtwork.RandomBlessingKeepsake} label="Transcendent Embryo" />
          {blessing}
        </span>
      }
      hooked
      kind="effect"
      placement={
        control.value === undefined ? null : (
          <ClearBlessing
            interaction={interaction}
            onClear={() => executeIntent(interaction.intentFor(null))}
          />
        )
      }
      label={<strong>Transcendent Embryo</strong>}
    />
  );
}

/** Clears a recorded blessing the transformation can no longer grant. */
function ClearBlessing({
  interaction,
  onClear,
}: {
  readonly interaction: WorkspaceTranscendentEmbryoInteraction;
  readonly onClear: () => void;
}) {
  const { activate, result } = useWorkspaceInteraction(interaction);
  useEffect(() => {
    activate();
  }, [activate]);
  const stale = result?.selectedPossible === false;
  return (
    <button
      aria-label="Clear recorded blessing"
      className="quiet-action action-compact effect-repair-action"
      disabled={!stale}
      data-inactive={!stale || undefined}
      {...hintProps(stale ? undefined : 'Nothing to clear; the recorded choice is still possible.')}
      onClick={onClear}
      type="button"
    >
      Clear
    </button>
  );
}
