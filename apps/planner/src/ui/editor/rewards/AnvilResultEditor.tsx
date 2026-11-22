import {
  semanticAddressKey,
  type AcquisitionRoleAddress,
  type AuthoredAnvilResult,
} from '@run-planner/engine/authored-project';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import { useCallback, useEffect, useState } from 'react';

import {
  formatFindingExplanation,
  presentAnvilDraftFinding,
} from '@planner/projections/evaluationProjection';
import {
  anvilRemovedTraitLabel,
  type AnvilResultDraft,
} from '@planner/projections/contextual/anvilResultPickers';
import type { WorkspaceAcquisitionConversionInteraction } from '@planner/projections/structured-workspace';
import {
  anvilResultDialogClosed,
  anvilResultDialogOpened,
} from '@planner/state/editorSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { EditorDialog, EditorDialogDraftActions } from '@planner/ui/controls/EditorDialog';
import { introducesIssue } from '@planner/ui/controls/introducesIssue';
import { draftValueIdentity } from '@planner/ui/controls/draftValueIdentity';
import { useCommandIntent, useStaged } from '@planner/ui/controls/useCommandIntent';
import {
  useFindingFeedbackEntries,
  useFindingTarget,
  useControlCopy,
} from '@planner/ui/feedback/useFindingTarget';
import { ChipLauncher } from './LauncherButton';

type AnvilInteraction = NonNullable<WorkspaceAcquisitionConversionInteraction['anvil']>;

function draftFor(value: AuthoredAnvilResult | null): AnvilResultDraft {
  return value === null
    ? Object.freeze({
        removedTraitKey: undefined,
        firstAddedTraitKey: undefined,
        secondAddedTraitKey: undefined,
      })
    : Object.freeze({
        removedTraitKey: value.removedTraitKey,
        firstAddedTraitKey: value.addedTraitKeys[0],
        secondAddedTraitKey: value.addedTraitKeys[1],
      });
}

function resultFor(draft: AnvilResultDraft): AuthoredAnvilResult | undefined {
  return draft.removedTraitKey === undefined ||
    draft.firstAddedTraitKey === undefined ||
    draft.secondAddedTraitKey === undefined
    ? undefined
    : Object.freeze({
        kind: 'anvilOfFates' as const,
        removedTraitKey: draft.removedTraitKey,
        addedTraitKeys: Object.freeze([
          draft.firstAddedTraitKey,
          draft.secondAddedTraitKey,
        ]) as readonly [string, string],
      });
}

/** The dialog its launcher opens, or a staged verb's host opens on the staged owner. */
export function AnvilResultDialog({
  interaction,
  launcherId,
  onClose,
  owner,
}: {
  readonly interaction: AnvilInteraction;
  /** Where focus returns; absent for a staged verb, whose row does not exist yet. */
  readonly launcherId?: string;
  readonly onClose: () => void;
  readonly owner: AcquisitionRoleAddress;
}) {
  const executeIntent = useCommandIntent();
  const findingEntries = useFindingFeedbackEntries(owner);
  return (
    <EditorDialog
      icon={
        <ArtworkIcon className="artwork-label-icon" source={rewardIcon('ChaosWeaponUpgrade')} />
      }
      model={{ kind: 'draft', onCancel: onClose }}
      {...(launcherId === undefined ? {} : { returnFocusId: launcherId })}
      title="Anvil of Fates"
    >
      <AnvilResultEditor
        findingEntries={findingEntries}
        interaction={interaction}
        // A changed authored result replaces the draft; a changed context keeps it.
        key={draftValueIdentity(interaction.value)}
        onCancel={onClose}
        onCommit={(result) => {
          executeIntent(interaction.intentFor(result));
          onClose();
        }}
      />
    </EditorDialog>
  );
}

export function AnvilResultEditor({
  findingEntries = [],
  interaction,
  onCancel,
  onCommit,
}: {
  /** The Anvil owner's findings, as its launcher marks them. */
  readonly findingEntries?: readonly (readonly [key: string, message: string])[];
  readonly interaction: AnvilInteraction;
  /** Discards the draft; absent outside a dialog. */
  readonly onCancel?: () => void;
  readonly onCommit: (result: AuthoredAnvilResult) => void;
}) {
  const [draft, setDraft] = useState(() => draftFor(interaction.value));
  const pickers = interaction.pickersFor(draft);
  const result = resultFor(draft);
  // At rest the region matches the launcher; a complete edited draft shows its assessment.
  const staged = useStaged();
  const atRest =
    !staged && draftValueIdentity(result ?? null) === draftValueIdentity(interaction.value);
  const assessedEntries = (value: AuthoredAnvilResult | null | undefined) =>
    value === null || value === undefined
      ? []
      : interaction
          .assess(value)
          .issues.map(
            (issue) =>
              [
                issue.key,
                formatFindingExplanation(presentAnvilDraftFinding(issue, interaction.traitLabel)),
              ] as const,
          );
  const draftEntries = atRest ? [] : assessedEntries(result);
  const feedbackEntries = atRest ? findingEntries : draftEntries;
  // An unchanged draft or a finding it introduced blocks Save; inherited findings do not.
  const introduced = introducesIssue(draftEntries, assessedEntries(interaction.value));
  return (
    <>
      <div className="anvil-result-pickers">
        <ContextualPicker
          ariaLabel="Removed Hammer"
          id="anvil-removed-hammer"
          label="Removed Hammer"
          model={pickers.removed}
          onSelect={(removedTraitKey) =>
            setDraft(
              Object.freeze({
                removedTraitKey,
                firstAddedTraitKey: undefined,
                secondAddedTraitKey: undefined,
              }),
            )
          }
          placeholder="Choose removed Hammer"
          itemIcon={(item) => (item.value === null ? undefined : traitIcon(item.value))}
          {...(draft.removedTraitKey === undefined
            ? {}
            : {
                triggerLabel: anvilRemovedTraitLabel(draft.removedTraitKey, interaction.traitLabel),
                ...(draft.removedTraitKey === null
                  ? {}
                  : { triggerIcon: traitIcon(draft.removedTraitKey) }),
              })}
        />
        <ContextualPicker
          ariaLabel="Added Hammer 1"
          disabled={draft.removedTraitKey === undefined}
          id="anvil-added-hammer-1"
          label="Added Hammer 1"
          model={pickers.firstAdded}
          onSelect={(firstAddedTraitKey) =>
            setDraft(
              Object.freeze({
                ...draft,
                firstAddedTraitKey,
                secondAddedTraitKey: undefined,
              }),
            )
          }
          placeholder="Choose first Hammer"
          itemIcon={(item) => traitIcon(item.value)}
          {...(draft.firstAddedTraitKey === undefined
            ? {}
            : {
                triggerLabel: interaction.traitLabel(draft.firstAddedTraitKey),
                triggerIcon: traitIcon(draft.firstAddedTraitKey),
              })}
        />
        <ContextualPicker
          ariaLabel="Added Hammer 2"
          disabled={draft.firstAddedTraitKey === undefined}
          id="anvil-added-hammer-2"
          label="Added Hammer 2"
          model={pickers.secondAdded}
          onSelect={(secondAddedTraitKey) =>
            setDraft(Object.freeze({ ...draft, secondAddedTraitKey }))
          }
          placeholder="Choose second Hammer"
          itemIcon={(item) => traitIcon(item.value)}
          {...(draft.secondAddedTraitKey === undefined
            ? {}
            : {
                triggerLabel: interaction.traitLabel(draft.secondAddedTraitKey),
                triggerIcon: traitIcon(draft.secondAddedTraitKey),
              })}
        />
      </div>
      <EditorDialogDraftActions
        issues={
          feedbackEntries.length > 0 || result !== undefined
            ? feedbackEntries
            : [
                [
                  'incomplete',
                  draft.removedTraitKey === undefined
                    ? 'Choose the removed Hammer'
                    : draft.firstAddedTraitKey === undefined
                      ? 'Choose the first Hammer'
                      : 'Choose the second Hammer',
                ] as const,
              ]
        }
        {...(onCancel === undefined ? {} : { onCancel })}
        onSave={() => {
          if (result !== undefined) onCommit(result);
        }}
        saveDisabled={atRest || result === undefined || introduced}
        saveName="Save Anvil result"
      />
    </>
  );
}

export function AnvilResultLauncher({
  interaction,
  owner,
  presentation = 'row',
}: {
  readonly interaction: AnvilInteraction;
  readonly owner: AcquisitionRoleAddress;
  readonly presentation?: ControlPresentation;
}) {
  const findingTarget = useFindingTarget();
  const dispatch = useAppDispatch();
  const open = useAppSelector((state) => {
    const target = state.editorSession.anvilDialogTarget ?? null;
    return target !== null && semanticAddressKey(target) === semanticAddressKey(owner);
  });
  // The dialog is shared session state: the Timeline's own launcher hosts it.
  const copy = useControlCopy();
  const close = useCallback(() => dispatch(anvilResultDialogClosed()), [dispatch]);
  // The system closes a dialog whose context is lost; a later reach needs an explicit reopen.
  useEffect(() => {
    if (open && !interaction.contextReached) close();
  }, [close, interaction.contextReached, open]);
  const launcher = findingTarget(owner);
  return (
    <>
      <ChipLauncher
        contextReached={interaction.contextReached}
        launcher={interaction.launcher}
        onClick={() => dispatch(anvilResultDialogOpened(owner))}
        presentation={presentation}
        target={launcher}
      />
      {open && interaction.contextReached && !copy ? (
        <AnvilResultDialog
          interaction={interaction}
          launcherId={launcher.id}
          onClose={close}
          owner={owner}
        />
      ) : null}
    </>
  );
}
