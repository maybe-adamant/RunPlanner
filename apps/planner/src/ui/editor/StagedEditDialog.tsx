import { useEffect, useMemo, useState } from 'react';

import {
  workspaceInteractionKey,
  type StructuredWorkspaceProjection,
  type WorkspaceStagedEdit,
} from '@planner/projections/structured-workspace';
import { stagedEditClosed, type StagedEdit } from '@planner/state/editorSessionSlice';
import { useAppDispatch } from '@planner/state/store';
import { StagedCommandsContext } from '@planner/ui/controls/useCommandIntent';
import { useWorkspaceInteraction } from '@planner/ui/controls/useWorkspaceInteraction';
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
  if (result === undefined) return null;
  const interactions = result.workspace.interactions;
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
      case 'hexActivation': {
        const conversion = interactions.acquisitionConversions.get(
          workspaceInteractionKey(staged.owner),
        );
        if (staged.picker === 'anvilResult')
          return conversion?.anvil?.contextReached === true ? (
            <AnvilResultDialog
              interaction={conversion.anvil}
              onClose={close}
              owner={staged.owner}
            />
          ) : null;
        return conversion?.hexActivation?.contextReached === true ? (
          <HexActivationDialog interaction={conversion.hexActivation} onClose={close} />
        ) : null;
      }
    }
  };
  return (
    <StagedCommandsContext.Provider value={staged.commands}>
      {dialog()}
    </StagedCommandsContext.Provider>
  );
}
