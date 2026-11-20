import { useEffect, useMemo, useState } from 'react';

import {
  workspaceInteractionKey,
  type StructuredWorkspaceProjection,
  type WorkspaceStagedEdit,
} from '@planner/projections/structured-workspace';
import {
  stagedEditClosed,
  stagedEditTaken,
  type StagedEdit,
} from '@planner/state/editorSessionSlice';
import { authoredProjectCommandsDispatched } from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import { StagedCommandsContext } from '@planner/ui/controls/useCommandIntent';
import { useWorkspaceInteraction } from '@planner/ui/controls/useWorkspaceInteraction';
import { openPlacedRow } from './biome/placedRow';
import { KeepsakeSelectionDialog } from './KeepsakePickers';
import { EncounterCustomizationDialog } from './biome/locals/EncounterPhaseControl';
import { unlockExitFightSubject } from './biome/unlockExitFightSubject';
import { AnvilResultDialog } from './rewards/AnvilResultEditor';
import { HexActivationDialog } from './rewards/HexActivationEditor';
import { PomResolutionDialog } from './rewards/PomResolutionEditor';
import { TraitOfferDialog } from './rewards/TraitOfferEditor';

/**
 * The dialog of a staged verb: the existing trait, Pom, Anvil or Path of Stars editor, reading
 * its options where the verb's own edit leaves them. Its Save takes the verb with the picked
 * result as one edit; its Cancel, or any change to the published plan, drops the stage.
 */
export function StagedEditDialog({
  staged,
  workspace,
}: {
  readonly staged: StagedEdit;
  readonly workspace: StructuredWorkspaceProjection;
}) {
  const dispatch = useAppDispatch();
  const [publishedAtOpen] = useState(workspace);
  const loadable = useMemo(
    () => publishedAtOpen.stage(staged.commands),
    [publishedAtOpen, staged.commands],
  );
  const { activate, result } = useWorkspaceInteraction<WorkspaceStagedEdit | undefined>(loadable);
  useEffect(() => {
    if (activate() === undefined) dispatch(stagedEditClosed());
  }, [activate, dispatch]);
  useEffect(() => {
    if (workspace !== publishedAtOpen) dispatch(stagedEditClosed());
  }, [dispatch, publishedAtOpen, workspace]);
  const interactions = result?.workspace.interactions;
  const conversion =
    staged.picker === 'anvilResult' || staged.picker === 'hexActivation'
      ? interactions?.acquisitionConversions.get(workspaceInteractionKey(staged.owner))
      : undefined;
  const keepsakeRack =
    staged.picker === 'keepsake'
      ? result?.workspace.roomOf(staged.owner.owner)?.keepsakeSelection
      : undefined;
  const keepsake =
    staged.picker === 'keepsake'
      ? interactions?.keepsakeSelections.get(workspaceInteractionKey(staged.owner))
      : undefined;
  const fight =
    staged.picker === 'unlockExitFight'
      ? result?.workspace
          .roomOf(staged.owner)
          ?.roomActions?.rows.find((row) => row.key === staged.rowKey)?.unlockExitEncounter
      : undefined;
  const fightInteraction =
    fight === undefined ? undefined : interactions?.unlockExitEncounters.get(fight.interactionKey);
  const reached =
    interactions === undefined
      ? undefined
      : staged.picker === 'unlockExitFight'
        ? fightInteraction !== undefined
        : staged.picker === 'keepsake'
          ? keepsake !== undefined
          : staged.picker === 'traitOffer'
            ? interactions.traitOffers.get(workspaceInteractionKey(staged.owner))?.contextReached
            : staged.picker === 'levelResolution'
              ? interactions.levelResolutions.get(workspaceInteractionKey(staged.owner))
                  ?.contextReached
              : staged.picker === 'anvilResult'
                ? conversion?.anvil?.contextReached
                : conversion?.hexActivation?.contextReached;
  // A dialog that cannot open on the staged edit still takes the verb: it is committed, and its
  // placed row opens the choice where the row shows it. The map, which moves to the placed row's
  // moment first, opens it among its own moment choices; they never reach the Timeline.
  const unavailable = interactions !== undefined && reached !== true;
  useEffect(() => {
    if (!unavailable) return;
    dispatch(authoredProjectCommandsDispatched(staged.commands));
    dispatch(stagedEditTaken());
    const rowKey = staged.rowKey;
    const picker = staged.picker;
    if (
      rowKey === undefined ||
      staged.surface === 'map' ||
      picker === 'keepsake' ||
      picker === 'unlockExitFight'
    )
      return;
    globalThis.setTimeout(() => {
      const row = document.querySelector<HTMLElement>(
        `.room-actions-workbench [data-room-action-key="${CSS.escape(rowKey)}"]`,
      );
      if (row !== null) openPlacedRow(row, picker);
    }, 0);
  }, [dispatch, staged, unavailable]);
  if (result === undefined || interactions === undefined || unavailable) return null;
  const close = () => dispatch(stagedEditClosed());
  const dialog = () => {
    switch (staged.picker) {
      case 'traitOffer':
        return (
          <TraitOfferDialog
            findings={result.traitDialogFindings(staged.owner)}
            interactions={interactions}
            target={staged.owner}
          />
        );
      case 'levelResolution':
        return <PomResolutionDialog interactions={interactions} target={staged.owner} />;
      case 'anvilResult':
        return conversion?.anvil === undefined ? null : (
          <AnvilResultDialog interaction={conversion.anvil} onClose={close} owner={staged.owner} />
        );
      case 'hexActivation':
        return conversion?.hexActivation === undefined ? null : (
          <HexActivationDialog interaction={conversion.hexActivation} onClose={close} />
        );
      case 'unlockExitFight': {
        if (fight === undefined || fightInteraction === undefined) return null;
        const subject = unlockExitFightSubject(fight);
        return fight.customization === undefined ? null : (
          <EncounterCustomizationDialog
            customizationId={subject.controlId}
            interaction={fightInteraction}
            interactionKey={workspaceInteractionKey(fight.address)}
            onClose={close}
            savedDecisions={fight.customization}
            subject={subject}
          />
        );
      }
      case 'keepsake': {
        const equipResult =
          keepsakeRack?.equipResult === undefined
            ? undefined
            : interactions.keepsakeEquipResults.get(
                workspaceInteractionKey(keepsakeRack.equipResult.address),
              );
        const held = keepsakeRack?.heldKeepsake;
        return keepsake === undefined ? null : (
          <KeepsakeSelectionDialog
            equipResults={equipResult === undefined ? [] : [equipResult]}
            {...(held === undefined ? {} : { held })}
            id={`staged-keepsake-${keepsake.key}`}
            interaction={keepsake}
            label="Choose Keepsake"
            onClose={close}
          />
        );
      }
    }
  };
  return (
    <StagedCommandsContext.Provider value={staged.commands}>
      {dialog()}
    </StagedCommandsContext.Provider>
  );
}
