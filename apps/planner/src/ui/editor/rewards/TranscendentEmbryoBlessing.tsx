import type { AuthoredTranscendentEmbryoOutcome } from '@run-planner/engine/authored-project';
import type {
  WorkspaceLauncherPresentation,
  WorkspaceTranscendentEmbryoBlessingLoader,
  WorkspaceTranscendentEmbryoBlessingPick,
} from '@planner/projections/structured-workspace';
import { useLayoutEffect, useMemo, useState } from 'react';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { EditorDialog, EditorDialogDraftActions } from '@planner/ui/controls/EditorDialog';
import { draftValueIdentity } from '@planner/ui/controls/draftValueIdentity';
import { useWorkspaceInteractionController } from '@planner/ui/controls/useWorkspaceInteraction';
import { keepsakeArtwork } from '@planner/ui/controls/keepsakes/keepsakeArtwork';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import type { FindingMarkProps } from '@planner/ui/feedback/useFindingTarget';
import { ChaosBlessingValueFields } from './ChaosBlessingValueFields';
import { ChipLauncher, LauncherButton } from './LauncherButton';
import { SourceBadgedChip } from './TimelineChip';

const emptyPicker = Object.freeze({ sections: Object.freeze([]) });

/**
 * An Embryo grant's blessing and the chosen blessing's values, edited together. The choice is
 * loaded for the chosen blessing alone, so a value change never replaces the slider it drags.
 */
export function TranscendentEmbryoBlessingPanel({
  id,
  invalid = false,
  load,
  onChange,
  value,
}: {
  readonly id: string;
  /** The blessing is still missing where its draft needs one. */
  readonly invalid?: boolean;
  readonly load: WorkspaceTranscendentEmbryoBlessingLoader;
  readonly onChange: (value: AuthoredTranscendentEmbryoOutcome) => void;
  readonly value: AuthoredTranscendentEmbryoOutcome | undefined;
}) {
  const blessingKey = value?.blessingKey;
  const controller = useWorkspaceInteractionController<
    WorkspaceTranscendentEmbryoBlessingPick | undefined
  >();
  const loadable = useMemo(
    () => ({ load: () => load(value) }),
    // The choice follows the chosen blessing, not its values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [load, blessingKey],
  );
  const [shown, setShown] = useState(loadable);
  useLayoutEffect(() => {
    // The choice and the values it lists commit together, so the sliders stay mounted.
    controller.activate(loadable);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown(loadable);
  }, [controller, loadable]);
  const pick = controller.observe(shown).result;
  const option = pick?.options.find((candidate) => candidate.blessingKey === blessingKey);
  return (
    <div className="transcendent-embryo-blessing">
      <ContextualPicker
        id={id}
        {...(invalid ? { invalid: true } : {})}
        itemIcon={(item) => traitIcon(item.value)}
        label="Blessing"
        layout="inline"
        model={pick?.picker ?? emptyPicker}
        onSelect={(selected) => {
          const chosen = pick?.options.find((candidate) => candidate.blessingKey === selected);
          if (chosen !== undefined)
            onChange(
              Object.freeze({ blessingKey: selected, blessingValues: chosen.defaultValues }),
            );
        }}
        placeholder={pick?.emptyNoOp === true ? 'No eligible blessing' : 'Choose Chaos blessing'}
        {...(blessingKey === undefined ? {} : { triggerIcon: traitIcon(blessingKey) })}
      />
      {pick === undefined || option === undefined || value === undefined ? null : (
        <>
          <div className="field-control field-control-inline trait-outcome-row">
            <span>Rarity</span>
            <strong>{pick.rarity}</strong>
          </div>
          <ChaosBlessingValueFields
            inline
            onChange={(blessingValues) => onChange(Object.freeze({ ...value, blessingValues }))}
            operands={option.operands}
            values={value.blessingValues}
          />
        </>
      )}
    </div>
  );
}

/** The blessing popup: the panel as one draft, committed once by Save. */
export function TranscendentEmbryoBlessingDialog({
  id,
  load,
  onClose,
  onSave,
  returnFocusId,
  value,
}: {
  readonly id: string;
  readonly load: WorkspaceTranscendentEmbryoBlessingLoader;
  readonly onClose: () => void;
  readonly onSave: (value: AuthoredTranscendentEmbryoOutcome) => void;
  readonly returnFocusId: string;
  readonly value: AuthoredTranscendentEmbryoOutcome | undefined;
}) {
  const [draft, setDraft] = useState(value);
  const changed = draftValueIdentity(draft) !== draftValueIdentity(value);
  return (
    <EditorDialog
      icon={
        <img
          alt=""
          className="artwork-label-icon"
          height={150}
          src={keepsakeArtwork.RandomBlessingKeepsake}
          width={150}
        />
      }
      model={{ kind: 'draft', onCancel: onClose }}
      returnFocusId={returnFocusId}
      size="narrow"
      title="Transcendent Embryo"
    >
      <EditorDialogDraftActions
        onCancel={onClose}
        onSave={() => {
          if (draft !== undefined) onSave(draft);
          onClose();
        }}
        saveDisabled={draft === undefined || !changed}
      />
      <TranscendentEmbryoBlessingPanel id={id} load={load} onChange={setDraft} value={draft} />
    </EditorDialog>
  );
}

/**
 * The blessing an Embryo grants, as its chip or labelled launcher; it opens the blessing popup in
 * every presentation, so the blessing is never picked without its values.
 */
export function TranscendentEmbryoBlessingLauncher({
  launcher,
  load,
  onSave,
  presentation,
  target,
  value,
}: {
  readonly launcher: WorkspaceLauncherPresentation;
  readonly load: WorkspaceTranscendentEmbryoBlessingLoader;
  readonly onSave: (value: AuthoredTranscendentEmbryoOutcome) => void;
  /** A control presentation, or `label` for a launcher naming the blessing beside its field label. */
  readonly presentation: ControlPresentation | 'label';
  readonly target: FindingMarkProps & { readonly id: string };
  readonly value: AuthoredTranscendentEmbryoOutcome | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {presentation === 'label' ? (
        <LauncherButton
          contextReached
          launcher={launcher}
          onClick={() => setOpen(true)}
          target={target}
        />
      ) : (
        <SourceBadgedChip
          source={presentation === 'chip' ? keepsakeArtwork.RandomBlessingKeepsake : undefined}
        >
          <ChipLauncher
            chipOpens
            contextReached
            launcher={launcher}
            onClick={() => setOpen(true)}
            presentation={presentation}
            ruled={false}
            target={target}
          />
        </SourceBadgedChip>
      )}
      {open ? (
        <TranscendentEmbryoBlessingDialog
          id={`${target.id}-blessing`}
          load={load}
          onClose={() => setOpen(false)}
          onSave={onSave}
          returnFocusId={target.id}
          value={value}
        />
      ) : null}
    </>
  );
}
