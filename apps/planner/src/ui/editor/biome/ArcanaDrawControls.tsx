import { semanticAddressKey } from '@run-planner/engine/authored-project';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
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
import { arcanaIconArtwork } from '@planner/ui/controls/arcana-fear/arcanaArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { keepsakeArtwork } from '@planner/ui/controls/keepsakes/keepsakeArtwork';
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
  presentation,
  rarity,
  requiredCount,
  source,
}: {
  readonly control: WorkspaceJudgmentArcanaInteraction | WorkspaceFigurineArcanaInteraction;
  readonly launcher: ReturnType<ReturnType<typeof useFindingTarget>>;
  readonly name: string;
  readonly onEdit: () => void;
  readonly presentation: ControlPresentation;
  /** What draws the cards' own rarity, ringed on its chip; the cards stay plain. */
  readonly rarity?: string;
  readonly requiredCount: number;
  /** What draws the cards, which names it as one chip. */
  readonly source: ArtworkSource | undefined;
}) {
  const open = Math.max(0, requiredCount - control.value.length);
  const label = (key: string) =>
    control.choices.find((choice) => choice.value === key)?.label ?? key;
  // As one chip: what draws the cards, opening the editor; its cards are named on hover.
  if (presentation === 'chip')
    return (
      <button
        {...launcher}
        {...hintProps(
          control.value.map(label).join(', ') || undefined,
          rarity === undefined ? undefined : `${rarity} rarity`,
        )}
        aria-label={`Edit ${name}`}
        className="timeline-chip"
        data-chip-state={control.value.length === 0 ? 'unset' : 'shown'}
        data-rarity={rarity}
        onClick={onEdit}
        type="button"
      >
        <ArtworkIcon className="artwork-label-icon" source={source} />
      </button>
    );
  return (
    <span className="timeline-chip-group">
      {control.value.map((key, index) => {
        const card = label(key);
        return (
          <span
            {...hintProps(card, undefined, card)}
            aria-label={card}
            className="timeline-chip"
            data-chip-state="shown"
            key={`${key}-${index}`}
            role="img"
          >
            <ArtworkIcon className="artwork-label-icon" source={arcanaIconArtwork[key]} />
          </span>
        );
      })}
      {Array.from({ length: open }, (_, index) => (
        <span
          aria-hidden="true"
          className="timeline-chip"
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
  presentation = 'row',
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation?: ControlPresentation;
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
  const editor = (
    <>
      <ArcanaActivationChips
        control={control}
        launcher={launcher}
        name="Judgment"
        onEdit={show}
        presentation={presentation}
        requiredCount={judgment.requiredCount}
        source={arcanaIconArtwork.CardDraw}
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
  );
  if (presentation === 'chip') return editor;
  return (
    <TimelineRow
      aria-label={`Judgment — choose ${judgment.requiredCount} inactive Arcana cards`}
      compact={presentation === 'mark'}
      editors={editor}
      hooked
      kind="effect"
      label={<strong>Judgment</strong>}
    />
  );
}

export function FigurineArcanaControl({
  interactions,
  figurine,
  presentation = 'row',
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation?: ControlPresentation;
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
  const editor = (
    <>
      <ArcanaActivationChips
        control={control}
        launcher={launcher}
        name="Crystal Figurine"
        onEdit={show}
        presentation={presentation}
        rarity={figurine.rarity}
        requiredCount={figurine.requiredCount}
        source={keepsakeArtwork.BossMetaUpgradeKeepsake}
      />
      {open && !copy ? (
        <ArcanaActivationEditor
          control={control}
          title="Crystal Figurine editor"
          requiredCount={figurine.requiredCount}
          onClose={close}
          returnFocusId={launcher.id}
        />
      ) : null}
    </>
  );
  if (presentation === 'chip') return editor;
  return (
    <TimelineRow
      aria-label={`Crystal Figurine — choose ${figurine.requiredCount} inactive Arcana cards`}
      compact={presentation === 'mark'}
      editors={editor}
      hooked
      kind="effect"
      label={
        <strong>
          <span className="row-reward-name">
            <span
              {...hintProps(figurine.rarity, undefined, figurine.rarity)}
              aria-label={figurine.rarity}
              className="timeline-chip"
              data-chip-state="shown"
              data-rarity={figurine.rarity}
              role="img"
            >
              <ArtworkIcon
                className="artwork-label-icon"
                source={keepsakeArtwork.BossMetaUpgradeKeepsake}
              />
            </span>
            Crystal Figurine
          </span>
        </strong>
      }
    />
  );
}
