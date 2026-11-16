import { semanticAddressKey, type SemanticAddress } from '../authored-project/addresses';
import { projectCommandAuthoringAddresses } from '../authored-project/commands/contract';
import type { ProjectCommand } from '../authored-project/commands/types';
import type { ProjectDocument } from '../authored-project/model';
import type { Catalog } from '../catalog-schema';
import {
  settleProjectEdit,
  type ProjectEditSettlement,
  type RemovedHubRerolls,
  type RemovedStaleRoomActions,
  type SettlementFault,
} from './edit-settlement';
import type { ProjectEvaluationAssembly } from './evaluation/evaluation-products';
import { authoringReadinessAt } from './progressive/authoring-readiness';

export interface ProjectEditsSettlementOptions {
  readonly catalog: Catalog;
  readonly before: ProjectEvaluationAssembly;
  /** Settled in order, each against the assembly the one before it left: one edit. */
  readonly commands: readonly ProjectCommand[];
  readonly evaluate: (project: ProjectDocument) => ProjectEvaluationAssembly;
}

export type ProjectEditsSettlement =
  | ({ readonly kind: 'settled' } & ProjectEditSettlement)
  /**
   * A command addresses an owner the authoring horizon locks where it applies;
   * nothing of the edit is kept.
   */
  | {
      readonly kind: 'locked';
      readonly command: ProjectCommand;
      readonly owner: SemanticAddress;
    };

/**
 * Settles several commands as one edit: each through edit settlement against
 * the assembly the previous one left, refused whole when any reaches a locked
 * owner. The first fault is the one reported; each room's and Hub's removals
 * are merged in first-removal order.
 */
export function settleProjectEdits(options: ProjectEditsSettlementOptions): ProjectEditsSettlement {
  const { catalog, commands, evaluate } = options;
  let assembly = options.before;
  let fault: SettlementFault | undefined;
  const removed: (readonly RemovedStaleRoomActions[])[] = [];
  const removedHub: (readonly RemovedHubRerolls[])[] = [];
  for (const command of commands) {
    const locked = projectCommandAuthoringAddresses(command, assembly.project).find(
      (owner) => authoringReadinessAt(assembly, owner) === 'locked',
    );
    if (locked !== undefined) return Object.freeze({ kind: 'locked', command, owner: locked });
    const settled = settleProjectEdit({ catalog, before: assembly, command, evaluate });
    assembly = settled.assembly;
    fault ??= settled.fault;
    if (settled.removedStaleActions !== undefined) removed.push(settled.removedStaleActions);
    if (settled.removedHubRerolls !== undefined) removedHub.push(settled.removedHubRerolls);
  }
  const removedStaleActions = mergeRemovedStaleActions(removed);
  const removedHubRerolls = mergeRemovedHubRerolls(removedHub);
  return Object.freeze({
    kind: 'settled' as const,
    assembly,
    ...(fault === undefined ? {} : { fault }),
    ...(removedStaleActions === undefined ? {} : { removedStaleActions }),
    ...(removedHubRerolls === undefined ? {} : { removedHubRerolls }),
  });
}

/** Each room's removals across the commands, in first-removal order. */
function mergeRemovedStaleActions(
  batches: readonly (readonly RemovedStaleRoomActions[])[],
): readonly RemovedStaleRoomActions[] | undefined {
  if (batches.length === 0) return undefined;
  if (batches.length === 1) return batches[0];
  const byRoom = new Map<string, RemovedStaleRoomActions>();
  for (const removed of batches.flat()) {
    const key = semanticAddressKey(removed.occurrence);
    const earlier = byRoom.get(key);
    byRoom.set(
      key,
      earlier === undefined
        ? removed
        : {
            occurrence: removed.occurrence,
            actions: [...earlier.actions, ...removed.actions],
            ...(earlier.doors === undefined && removed.doors === undefined
              ? {}
              : { doors: [...(earlier.doors ?? []), ...(removed.doors ?? [])] }),
            ...mergedDiscarded(earlier.discarded, removed.discarded),
          },
    );
  }
  return Object.freeze([...byRoom.values()]);
}

/** A room's discarded observations from two commands, each replaced item once. */
function mergedDiscarded(
  earlier: RemovedStaleRoomActions['discarded'],
  later: RemovedStaleRoomActions['discarded'],
): Pick<RemovedStaleRoomActions, 'discarded'> {
  if (earlier === undefined && later === undefined) return {};
  const byItem = new Map(
    [...(earlier ?? []), ...(later ?? [])].map((entry) => [semanticAddressKey(entry.item), entry]),
  );
  return { discarded: [...byItem.values()] };
}

/** Each Hub's removed presses across the commands, in first-removal order. */
function mergeRemovedHubRerolls(
  batches: readonly (readonly RemovedHubRerolls[])[],
): readonly RemovedHubRerolls[] | undefined {
  if (batches.length === 0) return undefined;
  if (batches.length === 1) return batches[0];
  const byHub = new Map<string, RemovedHubRerolls>();
  for (const removed of batches.flat()) {
    const key = semanticAddressKey(removed.hub);
    const earlier = byHub.get(key);
    byHub.set(
      key,
      earlier === undefined
        ? removed
        : { hub: removed.hub, rerolls: [...earlier.rerolls, ...removed.rerolls] },
    );
  }
  return Object.freeze([...byHub.values()]);
}
