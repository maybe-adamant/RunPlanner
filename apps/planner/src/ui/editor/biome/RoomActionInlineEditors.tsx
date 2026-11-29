import type {
  WorkspaceInteractionCatalog,
  WorkspaceRewardControl,
  WorkspaceRoomLive,
  WorkspaceRoomActionRow,
  WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import { rowMomentControls } from '@planner/projections/momentControls';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
} from '@planner/projections/structured-workspace';
import { useFindingMark, useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { hintProps } from '@planner/ui/controls/hint';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import type { ArtRoom } from '@planner/ui/artwork/roomArtwork';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { VerbPicker } from './VerbPicker';
import { RowFlowField } from './rowFlow';
import { usePendingField } from './rowFlowContext';
import { MomentControlList } from './MomentControlView';
import { useTimelineVerbApplied } from './timelineMapStage';

type Conversion = NonNullable<WorkspaceRewardControl['conversions']>[number];

const conversionWords = { timePiece: 'Goldify', artificer: 'Transform' } as const;

/** The role the row's verb shows: one already goldified or transformed, else the first. */
function shownConversion(conversions: readonly Conversion[]): Conversion | undefined {
  return conversions.find((candidate) => candidate.value.kind !== 'normal') ?? conversions[0];
}

/**
 * The row's verb. It opens the shared verb menu at the row's own position, its current way
 * checked; a pick replaces the row's verb in place, settled.
 */
export function RoomActionVerb({
  announce,
  artRoom,
  interactions,
  live,
  row,
  verb,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The room's live product, absent where the walk does not reach it. */
  readonly live?: WorkspaceRoomLive;
  readonly row: WorkspaceRoomActionRow;
  readonly verb: string;
}) {
  const findingMark = useFindingMark();
  const edited = useTimelineVerbApplied({ kind: 'row', rowKey: row.key });
  const conversions = row.rewardPayload?.control.conversions ?? [];
  const shown = shownConversion(conversions);
  if (live === undefined || row.rank === null) return <strong>{verb}</strong>;
  const current = shown?.value.kind ?? 'normal';
  const name = row.labelParts?.name ?? row.label;
  const procced =
    shown !== undefined &&
    requireWorkspaceInteraction(
      interactions.acquisitionConversions,
      workspaceInteractionKey(shown.address),
    ).seaStarProcced;
  const shownLabel =
    current === 'normal' ? (procced ? `${verb} + Sea Star` : verb) : conversionWords[current];
  // The verb also repairs a Sea Star copy the row no longer supports.
  const mark =
    shown === undefined
      ? undefined
      : [findingMark(shown.address, 'pickupOutcome'), findingMark(shown.address, 'seaStar')].find(
          (candidate) => candidate['data-has-findings'] === true,
        );
  // Where its position offers no way to take it, its own way is refused with its finding.
  const refused =
    [findingMark(row.address, 'move'), findingMark(row.address, 'delete'), findingMark(row.address)]
      .filter((candidate) => candidate['data-has-findings'] === true)
      .map((candidate) => candidate['aria-description'])[0] ?? candidateWaitingHint;
  return (
    <VerbPicker
      announce={announce}
      applied={(label) => `${name}: ${label}.`}
      artRoom={artRoom}
      current={shownLabel}
      refused={refused}
      interactions={interactions}
      label={name}
      menu={live.menuAt({ kind: 'row', rowKey: row.key })}
      rowKey={row.key}
      {...(edited === undefined ? {} : { onApplied: edited })}
    >
      <button
        {...(mark?.['data-has-findings'] === true ? mark : {})}
        {...hintProps(undefined, mark?.['aria-description'])}
        aria-label={`How to take ${name}: ${shownLabel}`}
        className="contextual-picker-trigger room-action-verb"
        type="button"
      >
        {shownLabel}
      </button>
    </VerbPicker>
  );
}

/**
 * A Mystery Box's god after the box: an arrow, then its chip, which opens the row's verb menu at
 * its god.
 */
export function RoomActionMysteryGod({
  announce,
  artRoom,
  interactions,
  live,
  row,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live?: WorkspaceRoomLive;
  readonly row: WorkspaceRoomActionRow;
}) {
  const findingTarget = useFindingTarget();
  const edited = useTimelineVerbApplied({ kind: 'row', rowKey: row.key });
  // While its decision is filled, the chip stays empty until its god is chosen.
  const asked = usePendingField('result')?.kind === 'empty';
  const payload = row.rewardPayload;
  const god = payload?.mysteryGod;
  if (payload === undefined || god === undefined) return null;
  const name =
    god.label === undefined || asked ? 'Mystery Boon god' : `Mystery Boon god: ${god.label}`;
  const chip = (
    <button
      {...findingTarget(payload.control.marker.address)}
      aria-label={name}
      className="timeline-chip room-action-mystery-god"
      type="button"
    >
      {asked || god.offer === undefined ? (
        <span aria-hidden="true">?</span>
      ) : (
        <ArtworkIcon className="artwork-label-icon" source={offerIcon(god.offer)} />
      )}
    </button>
  );
  return (
    <>
      <span aria-hidden="true" className="row-reward-arrow">
        →
      </span>
      <span className="visually-hidden">resolved to</span>
      <RowFlowField field="result">
        {live === undefined || row.rank === null ? (
          chip
        ) : (
          <VerbPicker
            announce={announce}
            applied={(label) => `${row.labelParts?.name ?? row.label}: ${label}.`}
            artRoom={artRoom}
            interactions={interactions}
            label={row.labelParts?.name ?? row.label}
            menu={live.menuAt({ kind: 'row', rowKey: row.key })}
            rowKey={row.key}
            {...(edited === undefined ? {} : { onApplied: edited })}
            result
          >
            {chip}
          </VerbPicker>
        )}
      </RowFlowField>
    </>
  );
}

/**
 * The Artificer's result after the transformed pickup: an arrow, then its chip, which opens the
 * row's verb menu at its result.
 */
export function RoomActionArtificerOutput({
  announce,
  artRoom,
  interactions,
  live,
  row,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live?: WorkspaceRoomLive;
  readonly row: WorkspaceRoomActionRow;
}) {
  const findingTarget = useFindingTarget();
  const edited = useTimelineVerbApplied({ kind: 'row', rowKey: row.key });
  // While its decision is filled, the chip stays empty until its result is chosen.
  const asked = usePendingField('result')?.kind === 'empty';
  const output = row.artificerOutput;
  if (output === undefined) return null;
  const offer = asked ? null : output.control.offer;
  const name = `Artificer ${output.label.toLowerCase()}`;
  const face =
    offer === null ? (
      <span aria-hidden="true">?</span>
    ) : (
      <ArtworkIcon className="artwork-label-icon" source={offerIcon(offer)} />
    );
  const chip = (
    <button
      {...findingTarget(output.control.marker.address)}
      aria-label={name}
      className="timeline-chip room-action-artificer-output"
      type="button"
    >
      {face}
    </button>
  );
  return (
    <>
      <span aria-hidden="true" className="row-reward-arrow">
        →
      </span>
      <RowFlowField field="result">
        {live === undefined || row.rank === null ? (
          chip
        ) : (
          <VerbPicker
            announce={announce}
            applied={(label) => `${row.labelParts?.name ?? row.label}: ${label}.`}
            artRoom={artRoom}
            interactions={interactions}
            label={row.labelParts?.name ?? row.label}
            menu={live.menuAt({ kind: 'row', rowKey: row.key })}
            rowKey={row.key}
            {...(edited === undefined ? {} : { onApplied: edited })}
            result
          >
            {chip}
          </VerbPicker>
        )}
      </RowFlowField>
    </>
  );
}

/** The row's own results on its Timeline line. */
export function RoomActionInlineEditors({
  row,
  interactions,
  room,
}: {
  readonly row: WorkspaceRoomActionRow;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly room: WorkspaceRoomSummary;
}) {
  return (
    <>
      <MomentControlList
        // A reroll's sentence holds its drawn reward and restocked slots in place, and a
        // purchase's Restock line follows its row.
        controls={rowMomentControls(row, {
          interactions,
          keepsakeSelection: room.keepsakeSelection,
        }).filter(
          (control) => control.kind !== 'featureRollSlots' && control.kind !== 'travelDeal',
        )}
        interactions={interactions}
        room={room}
      />
    </>
  );
}
