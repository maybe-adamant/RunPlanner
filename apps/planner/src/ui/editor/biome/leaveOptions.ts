import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceCommandIntent,
  type WorkspaceCommandsIntent,
  type WorkspaceInteractionCatalog,
  type WorkspaceMixedBatchNode,
  type WorkspaceOrdinaryBatchNode,
  type WorkspaceRoomPlanEnd,
  type WorkspaceTakeoverBatchNode,
} from '@planner/projections/structured-workspace';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { useCommandIntent, useCommandsIntent } from '@planner/ui/controls/useCommandIntent';
import { doorChipRewards, doorChipDoor, roomNumberOf, type DoorChip } from './doorSummary';
import type { RoomMapHighlight } from './room-map/roomMapHighlight';
import { BiomeWorkspaceContractError } from './workspaceContract';

/** The plan's end, listed after the ways out. */
export const endKey = 'plan-end';

export type BatchNode =
  WorkspaceOrdinaryBatchNode | WorkspaceMixedBatchNode | WorkspaceTakeoverBatchNode;

/** One way out of a room on its Leave room picker: a door, the Chaos gate or the Contract door. */
export interface LeaveOption {
  readonly key: string;
  /** Its name, spoken and shown where it has no chip. */
  readonly label: string;
  /** Its face: the door's room and rewards. */
  readonly chip?: DoorChip;
  /** The room's doors, not planned yet: a blank chip. */
  readonly unplanned?: true;
  /** A short name beside the chip, where the chip alone does not tell the rooms apart. */
  readonly name?: string;
  /** Why it cannot be picked here. */
  readonly disabledHint?: string | undefined;
  /** Picks it; absent where it is the room's only way out. */
  readonly intent?: WorkspaceCommandIntent;
  /** Its door on the room's map, where its chip does not place it. */
  readonly mapLink?: RoomMapHighlight;
}

/**
 * Picks a way out, or the plan's end: ending the plan keeps the picked way, and continuing
 * through another way while the plan ends here is one edit.
 */
export function useLeavePick({
  chosenKey,
  endThrough,
  options,
  planEnd,
}: {
  readonly chosenKey: string | undefined;
  readonly endThrough?: { readonly intent: WorkspaceCommandsIntent } | undefined;
  readonly options: readonly LeaveOption[];
  readonly planEnd: WorkspaceRoomPlanEnd | undefined;
}): (key: string) => void {
  const executeIntent = useCommandIntent();
  const executeCommands = useCommandsIntent();
  const ended = planEnd?.relation === 'end';
  return (key: string) => {
    if (key === endKey) {
      if (endThrough !== undefined) executeCommands(endThrough.intent);
      else if (planEnd !== undefined && !ended) executeIntent(planEnd.endIntent);
      return;
    }
    const option = options.find((candidate) => candidate.key === key);
    if (option === undefined) return;
    if (ended && planEnd !== undefined) {
      if (option.key === chosenKey || option.intent === undefined)
        executeIntent(planEnd.removeIntent);
      // Continuing through another way is one edit.
      else executeCommands({ commands: [planEnd.removeIntent.command, option.intent.command] });
      return;
    }
    if (option.key !== chosenKey && option.intent !== undefined) executeIntent(option.intent);
  };
}

/**
 * A batch's ways out as its Leave room picker offers them: every door the batch offers, plus
 * its Chaos Gate or Contract; a lone door is the way out with nothing else to pick.
 */
export function batchLeaveOptions({
  interactions,
  lockedAtLeave = [],
  node,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  /** Doors still locked when the room is left: offered only while one is the saved pick. */
  readonly lockedAtLeave?: readonly string[];
  readonly node: BatchNode;
}): {
  readonly options: readonly LeaveOption[];
  readonly chosenKey: string | undefined;
  readonly selection: Extract<
    BatchNode['selection']['address'],
    { readonly kind: 'exitSelection' }
  >;
} {
  const selectionAddress = node.selection.address;
  if (selectionAddress.kind !== 'exitSelection')
    throw new BiomeWorkspaceContractError('A batch selection must own an exit-selection address.');
  const additional = [node.zagreusContract, node.chaos].flatMap((control) =>
    control === undefined ? [] : [control],
  );
  const lone =
    node.targets.length === 1 && additional.length === 0 && node.missingTargets.length === 0;
  const interaction =
    node.targets.length > 1 || additional.length > 0
      ? interactions.exitSelections.get(workspaceInteractionKey(selectionAddress))
      : undefined;
  const additionalIntent = (control: (typeof additional)[number]) => {
    const key = workspaceInteractionKey(control.owner);
    return 'kind' in control
      ? requireWorkspaceInteraction(interactions.chaosExits, key).selectIntent
      : requireWorkspaceInteraction(interactions.zagreusContracts, key).selectIntent;
  };
  const waitsOnDoors =
    lone || interaction !== undefined ? undefined : 'Fill the remaining doors first.';
  const options: LeaveOption[] = [
    ...node.targets
      .filter(
        (target) =>
          !lockedAtLeave.includes(target.exitKey) ||
          interaction?.selectedExitKey === target.exitKey,
      )
      .map((target): LeaveOption => {
        const label = `Door ${target.index} · ${target.door.room.label}`;
        const unavailable = target.physicalState === 'unavailable';
        return {
          key: target.exitKey,
          label,
          chip: {
            key: target.exitKey,
            doorIndex: target.index,
            label,
            roomIcon: target.door.room.roomIcon,
            ...roomNumberOf(target.door.room),
            ...doorChipRewards(target, 'final'),
            ...doorChipDoor(target.door),
            ...(unavailable ? { unavailable: true } : {}),
          },
          disabledHint: unavailable ? 'This saved room is no longer offered here.' : waitsOnDoors,
          ...(lone
            ? {}
            : {
                intent: {
                  command: {
                    kind: 'SetExitSelection',
                    selection: selectionAddress,
                    value: { kind: 'normal', exitKey: target.exitKey },
                  },
                  focus: { owner: selectionAddress, timing: 'after' },
                },
              }),
        };
      }),
    ...additional.map((control): LeaveOption => {
      const key = workspaceInteractionKey(control.owner);
      return {
        key,
        label: control.exitTypeLabel,
        chip: {
          key,
          additionalExit: 'kind' in control ? 'chaos' : 'zagreusContract',
          ...(control.door.exitType === undefined ? {} : { exitType: control.door.exitType }),
          label: control.exitTypeLabel,
          roomIcon: control.door.room.roomIcon,
          ...roomNumberOf(control.door.room),
          rewards: [rewardIcon(control.fixedRewardType)],
        },
        disabledHint: waitsOnDoors,
        intent: additionalIntent(control),
      };
    }),
  ];
  const picked = additional.find((control) => control.selected);
  const chosenKey = lone
    ? node.targets[0]!.exitKey
    : picked === undefined
      ? interaction?.selectedExitKey
      : workspaceInteractionKey(picked.owner);
  return { options, chosenKey, selection: selectionAddress };
}
