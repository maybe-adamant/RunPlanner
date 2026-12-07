import { useRef, type ReactNode } from 'react';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import {
  requireWorkspaceInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomRerolls,
} from '@planner/projections/structured-workspace';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import { useFindingMark, useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { openRowChoice } from './placedRow';
import { RowChoice } from './RowChoice';
import { RewardOfferPicker } from '../rewards/RewardEditors';
import { FixedValueChip } from '@planner/ui/controls/FixedValueChip';
import { hintProps } from '@planner/ui/controls/hint';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { RoomNumberIcon } from './RoomNumberIcon';
import { DoorChips } from './DecisionWorkbench';
import { doorChipsAt, type DoorChip } from './doorSummary';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { RowFlowField } from './rowFlow';
import { usePendingField } from './rowFlowContext';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';

const emptyTargets: ContextualPickerModel<string> = Object.freeze({
  sections: Object.freeze([]),
});

function appendHint(locked: WorkspaceRoomRerolls['appendLocked']): string | undefined {
  switch (locked) {
    case undefined:
      return undefined;
    case 'unreached':
      return candidateWaitingHint;
    case 'notEnabled':
      return 'Rerolls are not enabled.';
    case 'poolEmpty':
      return 'No rerolls left.';
  }
}

const targetNouns = {
  door: { lower: 'door' },
  offer: { lower: 'offer' },
} as const;

/**
 * A Hub stay's list: its presses, each with its drag handle, among the other rows of
 * the stay. It places every one of the surface's presses exactly once.
 */
export type RoomRerollsOrder = readonly (
  | { readonly kind: 'press'; readonly key: string; readonly move: ReactNode }
  | { readonly kind: 'row'; readonly key: string; readonly row: ReactNode }
)[];

/** Resolves each ordered press to its row, refusing an order that drops or invents one. */
function orderedRows(order: RoomRerollsOrder, rows: WorkspaceRoomRerolls['rows']) {
  const pressKeys = order.flatMap((entry) => (entry.kind === 'press' ? [entry.key] : []));
  const resolved = order.map((entry) => {
    if (entry.kind === 'row') return entry;
    const index = rows.findIndex((row) => row.key === entry.key);
    if (index < 0) throw new Error(`Reroll order names unknown press ${entry.key}`);
    return { kind: 'press' as const, press: rows[index]!, index, move: entry.move };
  });
  if (pressKeys.length !== rows.length || new Set(pressKeys).size !== rows.length) {
    throw new Error(`Reroll order places ${pressKeys.length} of ${rows.length} presses`);
  }
  return resolved;
}

/** The run's rerolls left, as the reroll die and its count. */
export function RerollCount({ remaining }: { readonly remaining: number }) {
  return (
    <span
      {...hintProps('Rerolls left', undefined, `${remaining} rerolls left`)}
      aria-label={`${remaining} rerolls left`}
      className="room-rerolls-count"
      role="img"
      tabIndex={0}
    >
      <img alt="" src={rerollDieArtwork} />
      <span aria-hidden="true">{remaining}</span>
    </span>
  );
}

/** One surface's rerolls in order, with a new press appended at the end. */
export function RoomRerolls({
  heading,
  interactions,
  label = 'Rerolls',
  order,
  rerolls,
  showCount = true,
}: {
  /** The list's own header; its die then adds a press from the header. */
  readonly heading?: ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly label?: string;
  /** The list's rows in order, where other rows stand among the presses. */
  readonly order?: RoomRerollsOrder;
  readonly rerolls: WorkspaceRoomRerolls;
  /** False where one count stands for several lists. */
  readonly showCount?: boolean;
}) {
  const interaction = requireWorkspaceInteraction(interactions.roomRerolls, rerolls.interactionKey);
  const executeIntent = useCommandIntent();
  const findingTarget = useFindingTarget();
  const findingMark = useFindingMark();
  const list = useRef<HTMLElement>(null);
  // The placed press's result opens once the closed list has handed back focus; earlier, the
  // returning focus would dismiss it. True when it took focus.
  const afterClose = useRef<() => boolean>(undefined);
  const idPrefix = `rerolls-${rerolls.interactionKey}`;
  const lockedHint = appendHint(rerolls.appendLocked);
  const targets = interaction.targets(undefined);
  const noun = targetNouns[rerolls.targetNoun];
  const press = (targetKey: string) => {
    const intent = interaction.pressIntent(targetKey);
    if (intent === undefined) return;
    const before = new Set(rerolls.rows.map((row) => row.key));
    executeIntent(intent);
    // The placed press is the result the list shows now that it did not before.
    afterClose.current = () => {
      const scope = list.current;
      const placed = [
        ...(scope?.querySelectorAll<HTMLElement>('[data-row-choice="rerollResult"]') ?? []),
      ].find((choice) => !before.has(choice.dataset.rowChoiceFor ?? ''));
      if (scope === null || placed === undefined) return false;
      const row = placed.closest<HTMLElement>('li') ?? placed;
      return openRowChoice(scope, placed.dataset.rowChoiceFor!, 'rerollResult', row);
    };
  };
  const arrow = (
    <span aria-hidden="true" className="row-reward-arrow">
      →
    </span>
  );
  const verb = <strong className="room-reroll-verb">Reroll</strong>;
  const pressRow = (row: WorkspaceRoomRerolls['rows'][number], index: number, move: ReactNode) => (
    <li className="room-reroll-row" data-reorder-anchor={row.key} key={row.key}>
      {move}
      {verb}
      {row.targetRoom === undefined ? (
        <FixedValueChip label={row.targetLabel} />
      ) : (
        <span aria-label={row.targetLabel} className="room-reroll-target-room" role="img">
          <RoomNumberIcon number={row.targetRoom.roomNumber} room={row.targetRoom.roomIcon} />
        </span>
      )}
      {arrow}
      <RowChoice choice="rerollResult" rowKey={row.key}>
        <RewardOfferPicker
          ariaLabel={`Reroll ${index + 1} reward`}
          findingTarget={findingTarget(row.address)}
          id={semanticOwnerControlElementId(row.address)}
          label=""
          offer={row.reward ?? null}
          onReplace={(reward) => executeIntent(interaction.replaceRewardIntent(row.key, reward))}
          resolver={interaction.rowReward(row.key)}
          triggerSize="icon"
        />
      </RowChoice>
      <button
        {...findingMark(row.address, 'delete')}
        aria-label={`Remove reroll ${index + 1}`}
        className="danger-action room-action-delete"
        onClick={() => executeIntent(interaction.removeIntent(row.key))}
        type="button"
      >
        <svg aria-hidden="true" viewBox="0 0 16 16">
          <path d="M3.5 4.5h9M6 2.5h4l.5 2h-5l.5-2Zm-1 2 .5 9h5l.5-9M7 7v4M9 7v4" />
        </svg>
      </button>
    </li>
  );
  const appendPicker = (
    <ContextualPicker<string>
      ariaLabel={`New reroll ${noun.lower}`}
      {...(lockedHint === undefined ? {} : { disabledHint: lockedHint })}
      id={`${idPrefix}-target`}
      label=""
      model={lockedHint === undefined ? targets : emptyTargets}
      onCloseAutoFocus={(event) => {
        const next = afterClose.current;
        afterClose.current = undefined;
        if (next?.() === true) event.preventDefault();
      }}
      onSelect={press}
      placeholder="+ Reroll"
      searchable={false}
      triggerLabel="+ Reroll"
      triggerSize="content"
    />
  );
  return (
    <section
      aria-label={label}
      className="room-rerolls"
      {...(order === undefined ? {} : { 'data-movable': 'true' })}
      ref={list}
    >
      <header className="room-rerolls-heading">
        {heading === undefined ? <h4 className="visually-hidden">{label}</h4> : heading}
        {rerolls.poolRemaining === undefined || !showCount ? null : (
          <RerollCount remaining={rerolls.poolRemaining} />
        )}
        {heading === undefined ? null : <span className="room-reroll-append">{appendPicker}</span>}
      </header>
      <ol className="room-rerolls-list">
        {order === undefined
          ? rerolls.rows.map((row, index) => pressRow(row, index, undefined))
          : orderedRows(order, rerolls.rows).map((entry) =>
              entry.kind === 'row' ? entry.row : pressRow(entry.press, entry.index, entry.move),
            )}
        {heading === undefined ? <li className="room-reroll-append">{appendPicker}</li> : null}
      </ol>
    </section>
  );
}

/**
 * A door, cage or wheel offer press's drawn reward, picked in place: on its Timeline row or as
 * its moment's chip.
 */
export function RerollResultPicker({
  interactions,
  rerolls,
  rowKey,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly rerolls: WorkspaceRoomRerolls;
  readonly rowKey: string;
}) {
  const interaction = requireWorkspaceInteraction(interactions.roomRerolls, rerolls.interactionKey);
  const executeIntent = useCommandIntent();
  const findingTarget = useFindingTarget();
  // While its decision is filled, the reward stays empty until it is chosen.
  const asked = usePendingField('reward')?.kind === 'empty';
  const row = rerolls.rows.find((candidate) => candidate.key === rowKey);
  if (row === undefined) return null;
  return (
    <RewardOfferPicker
      ariaLabel={`${row.targetLabel} reroll reward`}
      findingTarget={findingTarget(row.address)}
      id={semanticOwnerControlElementId(row.address)}
      label=""
      offer={asked ? null : (row.reward ?? null)}
      onReplace={(reward) => executeIntent(interaction.replaceRewardIntent(row.key, reward))}
      resolver={interaction.rowReward(row.key)}
      triggerSize="icon"
    />
  );
}

/** One door press on its Timeline row: its new reward, picked in place. */
export function DoorRerollRowReward({
  chips,
  interactions,
  offerKey,
  rerolls,
  rowKey,
}: {
  /** The room's door chips as first drawn; the row shows them as this press leaves them. */
  readonly chips?: readonly DoorChip[];
  /** A wheel offer's press: the pressed offer, by its key among `chips`. */
  readonly offerKey?: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly rerolls: WorkspaceRoomRerolls;
  readonly rowKey: string;
}) {
  const row = rerolls.rows.find((candidate) => candidate.key === rowKey);
  if (row === undefined) return null;
  const doors = row.doors;
  const after = doors?.after;
  const chipsAfter =
    chips === undefined || after === undefined ? undefined : doorChipsAt(chips, after);
  // The pressed door as it stood before the press.
  const pressedKey = doors?.exitKey ?? offerKey;
  const pressed =
    pressedKey === undefined ? undefined : chips?.find((chip) => chip.key === pressedKey);
  const label = doors?.doorLabel ?? row.targetLabel;
  return (
    <>
      <span className="room-reroll-row-inline">
        <RowFlowField field="target">
          {pressed === undefined ? (
            <span>{label}</span>
          ) : (
            <DoorChips chips={[pressed]} form="compact" label={label} />
          )}
        </RowFlowField>
        {doors?.before == null ? null : (
          <ArtworkIcon className="artwork-label-icon" source={offerIcon(doors.before)} />
        )}
        <span aria-hidden="true" className="row-reward-arrow">
          →
        </span>
        <RowFlowField field="reward">
          <RowChoice choice="rerollResult" rowKey={rowKey}>
            <RerollResultPicker interactions={interactions} rerolls={rerolls} rowKey={rowKey} />
          </RowChoice>
        </RowFlowField>
      </span>
      {chipsAfter === undefined ? null : (
        <span className="room-reroll-row-doors">
          <DoorChips chips={chipsAfter} />
        </span>
      )}
    </>
  );
}
