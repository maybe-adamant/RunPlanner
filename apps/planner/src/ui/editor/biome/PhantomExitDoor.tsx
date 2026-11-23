import { useState } from 'react';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import {
  requireWorkspaceInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspacePhantomExitControl,
} from '@planner/projections/structured-workspace';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { FixedIconChip, FixedValueChip } from '@planner/ui/controls/FixedValueChip';
import { hintProps } from '@planner/ui/controls/hint';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { useWorkspaceInteraction } from '@planner/ui/controls/useWorkspaceInteraction';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import { useFindingMark, useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { DoorRow } from './DecisionWorkbench';
import { NotedText } from '@planner/ui/controls/NotedText';
import { roomKindIcon } from './roomIcon';
import { FixedRoomChip, RoomOptionFace } from './RoomNumberIcon';
import { NoRewardChip } from './DoorRewardEditor';

const emptyModel: ContextualPickerModel<string> = Object.freeze({
  sections: Object.freeze([]),
});

const rewardFinding = (finding: { readonly code: string }) =>
  finding.code === 'phantomExitRewardUnavailable';

/**
 * The hidden door a room fills when its doors first unlock, as a row of its
 * room's doors table. It shows its automatic room and reward until the
 * planner chooses to pin either.
 */
export function PhantomExitDoor({
  control,
  idPrefix,
  interactions,
  note,
}: {
  readonly control: WorkspacePhantomExitControl;
  readonly idPrefix: string;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The note that explains the door, marked on its name. */
  readonly note?: string | undefined;
}) {
  const findingTarget = useFindingTarget();
  const findingMark = useFindingMark();
  const executeIntent = useCommandIntent();
  const interaction = requireWorkspaceInteraction(
    interactions.phantomExits,
    control.interactionKey,
  );
  const rooms = useWorkspaceInteraction(interaction.rooms);
  const rewards = useWorkspaceInteraction(interaction.rewards);
  const [choosing, setChoosing] = useState(false);
  const expanded = choosing || control.pinned || findingMark(control.address)['data-has-findings'];
  const roomId = `${idPrefix}-hidden-door-room`;
  const rewardId = `${idPrefix}-hidden-door-reward`;
  const rewardLocked = control.reward.locked;
  // The end room's doors, its hidden one included, lie past the plan's end.
  const pastEnd = control.room.locked === 'pastEnd';
  const rewardTypeIcon =
    control.reward.rewardType === undefined ? undefined : rewardIcon(control.reward.rewardType);
  return (
    <DoorRow
      ariaLabel="Hidden return door"
      identity={
        <span className="door-row-number">
          <NotedText label="Hidden" note={note}>
            Hidden
          </NotedText>
        </span>
      }
      room={
        expanded ? (
          <ContextualPicker<string>
            ariaLabel="Room"
            findingTarget={findingTarget(
              control.address,
              roomId,
              control.address,
              (finding) => !rewardFinding(finding),
            )}
            id={roomId}
            itemFace={(item) => (
              <RoomOptionFace
                label={item.label}
                number={interaction.rooms.roomNumber(item.value)}
                room={interaction.rooms.roomIcon(item.value)}
              />
            )}
            label=""
            layout="inline"
            {...(control.room.locked === 'unreached'
              ? { disabledHint: candidateWaitingHint }
              : control.room.locked === 'pastEnd'
                ? { locked: true }
                : {})}
            loading={rooms.pending}
            model={rooms.result ?? emptyModel}
            onOpenChange={(open) => {
              if (open) rooms.activate();
            }}
            onSelect={(value) => executeIntent(interaction.roomIntent(value))}
            placeholder={control.room.summary}
            {...(control.room.number === undefined ? {} : { triggerBadge: control.room.number })}
            triggerIcon={
              control.room.icon === undefined ? undefined : roomKindIcon(control.room.icon)
            }
            triggerLabel={control.room.summary}
          />
        ) : (
          <FixedRoomChip
            label={control.room.summary}
            number={control.room.number}
            room={control.room.icon}
          />
        )
      }
      reward={
        expanded ? (
          <ContextualPicker<string>
            ariaLabel="Reward"
            findingTarget={findingTarget(control.address, rewardId, control.address, rewardFinding)}
            id={rewardId}
            label=""
            layout="inline"
            {...(rewardLocked === 'unreached'
              ? { disabledHint: candidateWaitingHint }
              : rewardLocked === 'autoRoom'
                ? { disabledHint: 'Choose the room first.' }
                : rewardLocked === 'noDraw' || rewardLocked === 'pastEnd'
                  ? { locked: true }
                  : {})}
            loading={rewards.pending}
            model={rewards.result ?? emptyModel}
            onOpenChange={(open) => {
              if (open) rewards.activate();
            }}
            onSelect={(value) => executeIntent(interaction.rewardIntent(value))}
            placeholder={control.reward.summary}
            triggerIcon={rewardTypeIcon}
            triggerLabel={control.reward.summary}
          />
        ) : rewardLocked === 'noDraw' ? (
          <NoRewardChip />
        ) : rewardTypeIcon === undefined ? (
          <FixedValueChip label={control.reward.summary} />
        ) : (
          <FixedIconChip icon={rewardTypeIcon} name={`Reward: ${control.reward.summary}`} />
        )
      }
      secondary={
        control.pinned ? (
          <button
            className="quiet-action action-compact"
            disabled={pastEnd}
            onClick={() => {
              setChoosing(false);
              executeIntent(interaction.resetIntent());
            }}
            type="button"
          >
            Reset to automatic
          </button>
        ) : expanded ? (
          <button
            className="quiet-action action-compact"
            onClick={() => setChoosing(false)}
            type="button"
          >
            Cancel
          </button>
        ) : (
          <>
            <span className="hidden-door-state">Automatic</span>
            <button
              className="quiet-action action-compact"
              disabled={control.room.locked !== undefined}
              onClick={() => setChoosing(true)}
              {...hintProps(control.room.locked === 'unreached' ? candidateWaitingHint : undefined)}
              type="button"
            >
              Choose
            </button>
          </>
        )
      }
      state={{ available: true }}
    />
  );
}
