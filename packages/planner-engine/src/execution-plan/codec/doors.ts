import type { ExecutionDoors } from '../model';
import {
  MAX_OWNER_STRING,
  array,
  booleanValue,
  exact,
  fail,
  integer,
  object,
  stringValue,
} from './primitives';
import { reward } from './rewards';
import { roomReference } from './room';

export function doors(value: unknown, label: string): ExecutionDoors {
  const record = object(value, label);
  if (record.kind === 'batch') {
    exact(
      record,
      ['kind', 'owner', 'targets'],
      ['cageCountOutcome', 'resolvedSharedRewardStoreKey'],
      label,
    );
    const targets = array(record.targets, `${label}.targets`).map((entry, index) => {
      const row = object(entry, `${label}.targets[${index}]`);
      exact(
        row,
        ['exitKey', 'index', 'room', 'zagreusContractPresent'],
        ['reward', 'cageRewards'],
        `${label}.targets[${index}]`,
      );
      const cageRewards =
        row.cageRewards === undefined
          ? undefined
          : Object.freeze(
              array(row.cageRewards, `${label}.targets[${index}].cageRewards`).map(
                (entry, rewardIndex) =>
                  reward(entry, `${label}.targets[${index}].cageRewards[${rewardIndex}]`),
              ),
            );
      return Object.freeze({
        exitKey: stringValue(row.exitKey, `${label}.targets[${index}].exitKey`),
        index: integer(row.index, `${label}.targets[${index}].index`),
        room: roomReference(row.room, `${label}.targets[${index}].room`),
        zagreusContractPresent: booleanValue(
          row.zagreusContractPresent,
          `${label}.targets[${index}].zagreusContractPresent`,
        ),
        ...(row.reward === undefined
          ? {}
          : { reward: reward(row.reward, `${label}.targets[${index}].reward`) }),
        ...(cageRewards === undefined ? {} : { cageRewards }),
      });
    });
    if (
      record.cageCountOutcome !== undefined &&
      record.cageCountOutcome !== 'min' &&
      record.cageCountOutcome !== 'max'
    )
      fail(`${label}.cageCountOutcome is unsupported`);
    return Object.freeze({
      kind: 'batch',
      owner: stringValue(record.owner, `${label}.owner`, MAX_OWNER_STRING),
      targets: Object.freeze(targets),
      ...(record.cageCountOutcome === undefined
        ? {}
        : { cageCountOutcome: record.cageCountOutcome as 'min' | 'max' }),
      ...(record.resolvedSharedRewardStoreKey === undefined
        ? {}
        : {
            resolvedSharedRewardStoreKey: stringValue(
              record.resolvedSharedRewardStoreKey,
              `${label}.resolvedSharedRewardStoreKey`,
            ),
          }),
    });
  }
  if (record.kind === 'fixed') {
    exact(
      record,
      ['kind', 'owner', 'target', 'zagreusContractPresent'],
      ['resolvedSharedRewardStoreKey'],
      label,
    );
    return Object.freeze({
      kind: 'fixed',
      owner: stringValue(record.owner, `${label}.owner`, MAX_OWNER_STRING),
      target: roomReference(record.target, `${label}.target`),
      zagreusContractPresent: booleanValue(
        record.zagreusContractPresent,
        `${label}.zagreusContractPresent`,
      ),
      ...(record.resolvedSharedRewardStoreKey === undefined
        ? {}
        : {
            resolvedSharedRewardStoreKey: stringValue(
              record.resolvedSharedRewardStoreKey,
              `${label}.resolvedSharedRewardStoreKey`,
            ),
          }),
    });
  }
  if (record.kind === 'terminal') {
    exact(record, ['kind', 'owner'], [], label);
    return Object.freeze({
      kind: 'terminal',
      owner: stringValue(record.owner, `${label}.owner`, MAX_OWNER_STRING),
    });
  }
  fail(`${label}.kind is unsupported`);
}
