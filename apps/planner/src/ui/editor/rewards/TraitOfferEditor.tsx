import {
  semanticAddressKey,
  type AuthoredTraitOffer,
  type TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import { useCallback, useEffect, type ReactNode } from 'react';

import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceTraitOfferInteraction,
  type WorkspaceTraitOfferControl,
} from '@planner/projections/structured-workspace';
import { traitOfferDialogClosed, traitOfferDialogOpened } from '@planner/state/editorSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { traitGiverArtwork } from '@planner/ui/artwork/trait-givers/traitGiverArtwork';
import { EditorDialog } from '@planner/ui/controls/EditorDialog';
import { draftValueIdentity } from '@planner/ui/controls/draftValueIdentity';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import {
  DialogFindingScope,
  useFindingAnchor,
  useFindingMark,
  useFindingTarget,
} from '@planner/ui/feedback/useFindingTarget';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import { LauncherButton, SourceOptionsRule } from './LauncherButton';
import { TimelineChipFace } from './TimelineChip';
import { timelineChipProps } from './timelineChipProps';
import { TraitOfferEditorShell } from './TraitOfferEditorShell';

function launcherId(address: TraitOfferAddress): string {
  return `trait-launcher-${semanticAddressKey(address)}`;
}

function traitOfferRevision(interaction: WorkspaceTraitOfferInteraction): string {
  return `${interaction.giver.key}|${draftValueIdentity(interaction.value)}`;
}

export function TraitOfferLauncher({
  control,
  interactions,
  presentation = 'row',
}: {
  readonly control: WorkspaceTraitOfferControl;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation?: ControlPresentation;
}) {
  const findingTarget = useFindingTarget();
  const findingMark = useFindingMark();
  const executeIntent = useCommandIntent();
  const dispatch = useAppDispatch();
  const interaction = requireWorkspaceInteraction(
    interactions.traitOffers,
    workspaceInteractionKey(control.address),
  );
  const open = () => dispatch(traitOfferDialogOpened(control.address));
  const launcher = (shown: 'label' | 'slot' | 'edit' | 'chip') => (
    <LauncherButton
      contextReached={interaction.contextReached}
      launcher={interaction.launcher}
      onClick={open}
      presentation={shown}
      target={findingTarget(control.address, launcherId(control.address))}
    />
  );
  const options = interaction.contextReached ? interaction.inlineOptions : undefined;
  if (presentation === 'chip') {
    // One chip: what was taken (its outcome once it has one), opening the offer.
    const taken = interaction.inlineOutcome ?? options?.find((option) => option.state === 'picked');
    if (taken === undefined)
      return launcher(
        !interaction.contextReached || interaction.value === null
          ? 'slot'
          : interaction.launcher.chips === undefined && interaction.launcher.traitKey === undefined
            ? 'slot'
            : 'chip',
      );
    return (
      <button
        {...findingTarget(control.address, launcherId(control.address))}
        {...timelineChipProps(taken)}
        aria-label={interaction.launcher.label}
        className="timeline-chip"
        onClick={open}
        type="button"
      >
        <TimelineChipFace chip={taken} />
      </button>
    );
  }
  if (options === undefined)
    return launcher(!interaction.contextReached || interaction.value === null ? 'slot' : 'label');
  // The offered rows as chips: a pickable one is picked in one click; any other opens the offer.
  const mark = findingMark(control.address);
  const pickIntent = interaction.pickIntent;
  const outcome = interaction.inlineOutcome;
  return (
    <span aria-label={interaction.giver.label} className="timeline-chip-group" role="group">
      <SourceOptionsRule />
      {options.map((option) => (
        <button
          {...timelineChipProps(option)}
          {...(option.state === 'picked' && mark['data-has-findings'] ? mark : {})}
          aria-pressed={option.state === 'picked'}
          className="timeline-chip"
          key={option.optionKey}
          onClick={() =>
            option.pickable && pickIntent !== undefined
              ? executeIntent(pickIntent(option.optionKey))
              : open()
          }
          type="button"
        >
          <TimelineChipFace chip={option} />
        </button>
      ))}
      {outcome === undefined ? null : (
        <>
          <span aria-hidden="true" className="row-reward-arrow">
            →
          </span>
          <button
            {...timelineChipProps(outcome)}
            className="timeline-chip"
            onClick={open}
            type="button"
          >
            <TimelineChipFace chip={outcome} />
          </button>
        </>
      )}
      {launcher('edit')}
    </span>
  );
}

export function TraitOfferEditor({
  address,
  initialView = 'outer',
  interactions,
  onCancel,
  onCommit,
  onReset,
}: {
  readonly address: TraitOfferAddress;
  readonly initialView?: 'outer' | 'echoLastRunBoon';
  readonly interactions: WorkspaceInteractionCatalog;
  /** Discards the draft; absent outside a dialog. */
  readonly onCancel?: () => void;
  readonly onCommit?: (value: AuthoredTraitOffer) => void;
  readonly onReset?: () => void;
}) {
  const interaction = requireWorkspaceInteraction(
    interactions.traitOffers,
    workspaceInteractionKey(address),
  );
  const initialValue =
    interaction.value ??
    interaction.chaos?.startingDraft() ??
    interaction.traitOfferStartingOutcome?.();
  if (initialValue === undefined)
    throw new Error(`${workspaceInteractionKey(address)} opened before its context was reached`);
  return (
    <TraitOfferEditorShell
      initialValue={initialValue}
      // A suggested screen is the game's rows only; the author picks among them.
      initialSelectionPending={interaction.value === null && initialValue.kind === 'traits'}
      initialView={initialView}
      interaction={interaction}
      key={traitOfferRevision(interaction)}
      {...(onCancel === undefined ? {} : { onCancel })}
      {...(onCommit === undefined ? {} : { onCommit })}
      {...(onReset === undefined ? {} : { onReset })}
    />
  );
}

export function TraitOfferDialog({
  findings,
  interactions,
  target,
}: {
  /** The dialog's own marks, keyed by each finding's owner control. */
  readonly findings?: ReadonlyMap<string, readonly SemanticFinding[]>;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly target: TraitOfferAddress;
}) {
  const findingAnchor = useFindingAnchor();
  const dispatch = useAppDispatch();
  const executeIntent = useCommandIntent();
  const focusedSemanticOwner = useAppSelector((state) => state.editorSession.focusedSemanticOwner);
  // A stale target may name an offer that is no longer projected.
  const interaction = interactions.traitOffers.get(workspaceInteractionKey(target));
  const unavailable = interaction === undefined || !interaction.contextReached;
  const close = useCallback((): void => {
    dispatch(traitOfferDialogClosed());
  }, [dispatch]);
  // Every entry point shares this guard: an unreached offer has no editor.
  // The system closes a dialog whose context is lost; a later reach needs an explicit reopen.
  useEffect(() => {
    if (unavailable) dispatch(traitOfferDialogClosed());
  }, [dispatch, unavailable]);
  if (unavailable) return null;
  const exactChild =
    (focusedSemanticOwner?.kind === 'allTogetherSet' ||
      focusedSemanticOwner?.kind === 'traitAcquisitionTarget' ||
      focusedSemanticOwner?.kind === 'circeResolution' ||
      focusedSemanticOwner?.kind === 'echoPomTarget' ||
      focusedSemanticOwner?.kind === 'echoLastRunBoon' ||
      focusedSemanticOwner?.kind === 'naturalSelectionResult') &&
    semanticAddressKey(focusedSemanticOwner.trait) === semanticAddressKey(target)
      ? focusedSemanticOwner
      : undefined;
  return (
    <EditorDialog
      // The feedback region lists the dialog's findings; its launcher carries the mark.
      anchorProps={{ ...findingAnchor(target), tabIndex: -1 }}
      icon={
        <ArtworkIcon
          className="artwork-label-icon"
          source={traitGiverArtwork[interaction.giver.key] ?? undefined}
        />
      }
      {...(interaction.giver.providerKind === 'spell' ? { size: 'hexTree' as const } : {})}
      {...(exactChild === undefined
        ? {}
        : { initialFocusId: semanticOwnerControlElementId(exactChild) })}
      model={{ kind: 'draft', onCancel: close }}
      returnFocusId={launcherId(target)}
      title={interaction.giver.label}
    >
      <DialogFindings findings={findings}>
        <TraitOfferEditor
          address={target}
          initialView={exactChild?.kind === 'echoLastRunBoon' ? 'echoLastRunBoon' : 'outer'}
          interactions={interactions}
          key={`${semanticAddressKey(target)}:${traitOfferRevision(interaction)}`}
          onCancel={close}
          onCommit={(value) => {
            executeIntent(interaction.intentFor(value));
            close();
          }}
          {...(interaction.resetIntent === undefined
            ? {}
            : {
                onReset: () => {
                  executeIntent(interaction.resetIntent!);
                  close();
                },
              })}
        />
      </DialogFindings>
    </EditorDialog>
  );
}

function DialogFindings({
  children,
  findings,
}: {
  readonly children: ReactNode;
  readonly findings: ReadonlyMap<string, readonly SemanticFinding[]> | undefined;
}) {
  return findings === undefined ? (
    children
  ) : (
    <DialogFindingScope findings={findings}>{children}</DialogFindingScope>
  );
}
