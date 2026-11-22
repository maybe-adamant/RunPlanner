import { semanticAddressKey } from '@run-planner/engine/authored-project';
import { useCallback, useEffect } from 'react';
import {
  workspaceInteractionKey,
  type WorkspaceFigurineArcanaInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceJudgmentArcanaInteraction,
  type WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import {
  arcanaActivationDialogClosed,
  arcanaActivationDialogOpened,
  type ArcanaActivationAddress,
} from '@planner/state/editorSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import { useControlCopy, useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { arcanaArtwork } from '@planner/ui/controls/arcana-fear/arcanaArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { ArcanaActivationEditor } from './ArcanaActivationEditor';
import { TimelineRow } from './TimelineRow';

/**
 * The Arcana cards a Judgment or Crystal Figurine activates, as chips in draw
 * order with dashed slots for those still to choose, then the pencil that edits them.
 */
function ArcanaActivationChips({
  control,
  launcher,
  name,
  onEdit,
  rarity,
  requiredCount,
}: {
  readonly control: WorkspaceJudgmentArcanaInteraction | WorkspaceFigurineArcanaInteraction;
  readonly launcher: ReturnType<ReturnType<typeof useFindingTarget>>;
  readonly name: string;
  readonly onEdit: () => void;
  /** The rarity the activated cards take, ringed on their chips. */
  readonly rarity?: string;
  readonly requiredCount: number;
}) {
  const open = Math.max(0, requiredCount - control.value.length);
  return (
    <span className="timeline-chip-group">
      {control.value.map((key, index) => {
        const label = control.choices.find((choice) => choice.value === key)?.label ?? key;
        return (
          <span
            {...hintProps(label, undefined, label)}
            aria-label={label}
            className="timeline-chip"
            data-chip-shape="card"
            data-chip-state="shown"
            data-rarity={rarity}
            key={`${key}-${index}`}
            role="img"
          >
            <ArtworkIcon className="artwork-label-icon" source={arcanaArtwork[key]} />
          </span>
        );
      })}
      {Array.from({ length: open }, (_, index) => (
        <span
          aria-hidden="true"
          className="timeline-chip"
          data-chip-shape="card"
          data-chip-state="unset"
          key={`open-${index}`}
        />
      ))}
      <button
        {...launcher}
        aria-label={`Edit ${name}`}
        className="timeline-chip-edit"
        onClick={onEdit}
        type="button"
      >
        <ActionIcon name="edit" />
      </button>
    </span>
  );
}

/** The Redux-held open state of one Judgment or Crystal Figurine dialog. */
function useArcanaActivationDialog(owner: ArcanaActivationAddress) {
  const dispatch = useAppDispatch();
  const ownerKey = semanticAddressKey(owner);
  const open = useAppSelector((state) => {
    const target = state.editorSession.arcanaActivationDialogTarget ?? null;
    return target !== null && semanticAddressKey(target) === ownerKey;
  });
  const close = useCallback(() => dispatch(arcanaActivationDialogClosed()), [dispatch]);
  const show = useCallback(() => dispatch(arcanaActivationDialogOpened(owner)), [dispatch, owner]);
  return { close, open, show };
}

export function JudgmentArcanaControl({
  interactions,
  judgment,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly judgment: NonNullable<WorkspaceRoomSummary['judgment']>;
}) {
  const findingTarget = useFindingTarget();
  // The dialog is shared session state: the Timeline's own control hosts it.
  const copy = useControlCopy();
  const { close, open, show } = useArcanaActivationDialog(judgment.address);
  const control = interactions.judgmentArcana.get(workspaceInteractionKey(judgment.address));
  // The system closes a dialog whose owner is no longer projected.
  useEffect(() => {
    if (open && control === undefined) close();
  }, [close, control, open]);
  if (control === undefined) return null;
  const launcher = findingTarget(control.owner);
  return (
    <TimelineRow
      aria-label={`Judgment — choose ${judgment.requiredCount} inactive Arcana cards`}
      editors={
        <>
          <ArcanaActivationChips
            control={control}
            launcher={launcher}
            name="Judgment"
            onEdit={show}
            requiredCount={judgment.requiredCount}
          />
          {open && !copy ? (
            <ArcanaActivationEditor
              control={control}
              title="Judgment editor"
              requiredCount={judgment.requiredCount}
              onClose={close}
              returnFocusId={launcher.id}
            />
          ) : null}
        </>
      }
      hooked
      kind="effect"
      label={<strong>Judgment</strong>}
    />
  );
}

export function FigurineArcanaControl({
  interactions,
  figurine,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly figurine: NonNullable<WorkspaceRoomSummary['figurine']>;
}) {
  const findingTarget = useFindingTarget();
  // The dialog is shared session state: the Timeline's own control hosts it.
  const copy = useControlCopy();
  const { close, open, show } = useArcanaActivationDialog(figurine.address);
  const control = interactions.figurineArcana.get(workspaceInteractionKey(figurine.address));
  // The system closes a dialog whose owner is no longer projected.
  useEffect(() => {
    if (open && control === undefined) close();
  }, [close, control, open]);
  if (control === undefined) return null;
  const launcher = findingTarget(control.owner);
  return (
    <TimelineRow
      aria-label={`Crystal Figurine — choose ${figurine.requiredCount} inactive Arcana cards`}
      editors={
        <>
          <ArcanaActivationChips
            control={control}
            launcher={launcher}
            name="Crystal Figurine"
            onEdit={show}
            rarity={figurine.rarity}
            requiredCount={figurine.requiredCount}
          />
          {open && !copy ? (
            <ArcanaActivationEditor
              title="Crystal Figurine editor"
              control={control}
              requiredCount={figurine.requiredCount}
              onClose={close}
              returnFocusId={launcher.id}
            />
          ) : null}
        </>
      }
      hooked
      kind="effect"
      label={<strong>Crystal Figurine</strong>}
    />
  );
}
