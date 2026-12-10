import { semanticAddressKey } from '../../authored-project/addresses';
import {
  forGeneration,
  type CanonicalAuthoredRoom,
  type CanonicalBatch,
} from '../../simulation/materialization';
import type { ExecutionDoorTarget, ExecutionDoors, ExecutionReward } from '../model';
import { ExecutionCompilerError as CompilerError } from '../assembler-errors';
import { executionRewardFromOffer, zagreusContractPresent } from './overview';
import type { ExecutionLinkedDoor } from './route';

interface ExecutionDoorsInput {
  readonly room: CanonicalAuthoredRoom;
  readonly batches: ReadonlyMap<string, CanonicalBatch>;
  readonly linkedDoors: ReadonlyMap<string, ExecutionLinkedDoor>;
  readonly crossBiomeTarget: CanonicalAuthoredRoom | undefined;
  readonly crossBiomeSourceId: string | undefined;
  readonly rewardForRoom: (room: CanonicalAuthoredRoom) => ExecutionReward | undefined;
  /** The room is the plan's end: its doors open with no planned exit. */
  readonly endsPlan: boolean;
}

function executionCageRewards(room: CanonicalAuthoredRoom): readonly ExecutionReward[] | undefined {
  const rewards = room.localRewards
    ?.filter((reward) => reward.groupKey === 'cages')
    .map((reward) =>
      // A door shows its cages' first draws; their rerolls are its source room's.
      executionRewardFromOffer(
        forGeneration(reward).offer,
        reward.producerLifecycleKey,
        reward.resolvedStoreKey,
      ),
    );
  return rewards === undefined || rewards.length === 0 ? undefined : Object.freeze(rewards);
}

export function assembleExecutionDoors({
  room,
  batches,
  linkedDoors,
  crossBiomeTarget,
  crossBiomeSourceId,
  rewardForRoom,
  endsPlan,
}: ExecutionDoorsInput): ExecutionDoors {
  const owner = semanticAddressKey(room.origin);
  const batch = batches.get(owner);
  if (batch !== undefined) {
    if (batch.selectedExitKey === null && batch.additional.length === 0 && !endsPlan)
      throw new CompilerError('openingSelectionMissing', `${room.gameName} has no selected exit`);
    const targets: readonly ExecutionDoorTarget[] = Object.freeze(
      batch.targets.map((target) => {
        // A door its room does not have carries a finding, so no eligible plan holds one.
        if (target.exit.kind === 'unavailable')
          throw new CompilerError(
            'executionCoverageMissing',
            `${room.gameName} has no door ${target.exit.exitKey}`,
          );
        const reward = rewardForRoom(target.room);
        const cageRewards = executionCageRewards(target.room);
        return Object.freeze({
          exitKey: target.exit.exitKey,
          index: target.exit.index,
          room: Object.freeze({
            id: target.room.occurrenceId,
            biomeKey: target.room.origin.biomeKey,
            gameName: target.room.gameName,
          }),
          zagreusContractPresent: zagreusContractPresent(
            batches.get(semanticAddressKey(target.room.origin)),
          ),
          ...(reward === undefined ? {} : { reward }),
          ...(cageRewards === undefined ? {} : { cageRewards }),
        });
      }),
    );
    const automaticContinuation =
      targets.length === 1 &&
      batch.additional.length === 0 &&
      batch.targets[0]?.exit.kind === 'available' &&
      batch.targets[0].exit.behavior.kind === 'automaticHostContinuation';
    if (automaticContinuation) {
      const target = targets[0]!.room;
      return Object.freeze({
        owner: semanticAddressKey(batch.origin),
        kind: 'fixed',
        target: Object.freeze({ ...target }),
        zagreusContractPresent: targets[0]!.zagreusContractPresent,
        ...(batch.resolvedSharedRewardStoreKey === undefined
          ? {}
          : { resolvedSharedRewardStoreKey: batch.resolvedSharedRewardStoreKey }),
      });
    }
    // Every exit the walk rolls a cage count for publishes it, whatever its targets.
    const cageCountOutcome =
      batch.batchState.kind === 'fields' ? batch.batchState.cageOutcome : undefined;
    return Object.freeze({
      owner: semanticAddressKey(batch.origin),
      kind: 'batch',
      targets,
      ...(cageCountOutcome === undefined ? {} : { cageCountOutcome }),
      ...(batch.resolvedSharedRewardStoreKey === undefined
        ? {}
        : { resolvedSharedRewardStoreKey: batch.resolvedSharedRewardStoreKey }),
    });
  }
  const linked = linkedDoors.get(owner);
  const fixed = linked?.target ?? (owner === crossBiomeSourceId ? crossBiomeTarget : undefined);
  // A rolling boss door draws the store its source room started with (RoomLogic.lua:1179, 3880).
  const storeKey = linked?.storeKey;
  if (fixed !== undefined)
    return Object.freeze({
      owner,
      kind: 'fixed',
      target: Object.freeze({
        id: fixed.occurrenceId,
        biomeKey: fixed.origin.biomeKey,
        gameName: fixed.gameName,
      }),
      zagreusContractPresent: zagreusContractPresent(batches.get(semanticAddressKey(fixed.origin))),
      ...(storeKey === undefined ? {} : { resolvedSharedRewardStoreKey: storeKey }),
    });
  return Object.freeze({ owner, kind: 'terminal' });
}
