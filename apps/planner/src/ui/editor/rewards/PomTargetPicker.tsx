import { semanticAddressKey } from '@run-planner/engine/authored-project';
import { useEffect, useState } from 'react';

import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceLevelResolutionControl,
  type WorkspaceRandomLevelTargetDomain,
} from '@planner/projections/structured-workspace';
import { useAppSelector } from '@planner/state/store';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { useWorkspaceInteractionController } from '@planner/ui/controls/useWorkspaceInteraction';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import { useControlCopy } from '@planner/ui/feedback/useFindingTarget';
import { SourceOptionsRule } from './LauncherButton';
import { TraitTargetPicker } from './TraitTargetPicker';

const pomTargetName = 'Pom target';

/**
 * A random Pom's target, such as a Pom Slice's or Nectar's: one chip that picks the trait it
 * levels, committing each pick at once, with a Clear for a recorded target nothing can replace.
 */
export function PomTargetPicker({
  control,
  interactions,
  presentation = 'row',
}: {
  readonly control: WorkspaceLevelResolutionControl;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation?: ControlPresentation;
}) {
  const executeIntent = useCommandIntent();
  const copy = useControlCopy();
  const focusedSemanticOwner = useAppSelector((state) => state.editorSession.focusedSemanticOwner);
  const findingOwner = useAppSelector((state) => state.editorSession.selectedFinding?.origin);
  const semanticNavigationRevision = useAppSelector(
    (state) => state.editorSession.semanticNavigationRevision,
  );
  const [manualOpen, setManualOpen] = useState(false);
  const [closedAtNavigationRevision, setClosedAtNavigationRevision] = useState<number>();
  const interaction = requireWorkspaceInteraction(
    interactions.levelResolutions,
    workspaceInteractionKey(control.address),
  );
  const random = interaction.randomTarget;
  const reached = interaction.contextReached;
  const controller = useWorkspaceInteractionController<WorkspaceRandomLevelTargetDomain>();
  const loadable = reached ? random : undefined;
  // Absent only while loading.
  const domain = controller.observe(loadable).result;
  useEffect(() => {
    if (loadable !== undefined) controller.activate(loadable);
  }, [controller, loadable]);
  if (random === undefined) return null;
  // Navigation to the Pom, or to its finding on the row holding it, opens the picker; a copy
  // under the map never opens on navigation, the Timeline's own does.
  const ownerKey = semanticAddressKey(control.address);
  const focused =
    !copy &&
    [focusedSemanticOwner, findingOwner].some(
      (owner) => owner?.kind === 'levelResolution' && semanticAddressKey(owner) === ownerKey,
    );
  const open = manualOpen || (focused && closedAtNavigationRevision !== semanticNavigationRevision);
  const onOpenChange = (nextOpen: boolean): void => {
    setManualOpen(nextOpen);
    if (!nextOpen && focused) setClosedAtNavigationRevision(semanticNavigationRevision);
  };
  // Before its context is reached the target waits as an empty slot.
  const selected = reached ? random.targetTraitKey : null;
  const noEligibleTarget = control.settledEmptyNoOp || domain?.noEligibleTarget === true;
  // A recorded target stays open to inspect and clear even when nothing else is eligible.
  const disabledHint = !reached
    ? candidateWaitingHint
    : noEligibleTarget && selected === null
      ? 'No eligible trait'
      : undefined;
  const picker = (
    <TraitTargetPicker
      badge={`+${control.levelCount}`}
      disabledHint={disabledHint}
      model={domain?.picker}
      name={pomTargetName}
      onOpenChange={onOpenChange}
      onSelect={(key) => executeIntent(random.intentFor(key))}
      open={open}
      owner={control.address}
      target={
        selected === null ? undefined : { key: selected, label: interaction.traitLabel(selected) }
      }
    />
  );
  // The repair goes wherever the control does: row, map mark and rail chip alike.
  const clear =
    domain?.clearable === true ? (
      <button
        aria-label={`Clear ${pomTargetName}`}
        className="quiet-action action-compact effect-repair-action"
        onClick={() => executeIntent(random.intentFor(null))}
        type="button"
      >
        Clear
      </button>
    ) : null;
  return (
    <span className="timeline-chip-group">
      {presentation === 'chip' ? null : <SourceOptionsRule />}
      {picker}
      {clear}
    </span>
  );
}
