import { hermesShrineWithoutObject } from '../../authored-project/room-layout';
import type { Catalog, RoomDeclaration } from '../../catalog-schema';
import type { EnteredRewardStoreHistoryPolicy } from '../../reward-kernel/bindings';
import type { RoomLifecycleExecutionInput } from '../lifecycle';
import type { ResolvedEncounterPhase } from '../encounters/model';
import { scopeRoomActionRoster } from '../room-actions';
import { encounterFreeRoomEventGraph } from '../../authored-project/room-actions/event-graph';
import { declaredEnteredStoreKey } from '../rewards/biome/reward-store-support';
import type {
  CanonicalAuthoredRoom,
  CanonicalHubRoom,
  CanonicalLocalVisitRoom,
} from '../materialization';

export type CanonicalLifecycleRoom =
  CanonicalAuthoredRoom | CanonicalHubRoom | CanonicalLocalVisitRoom;

export class HistoryLifecycleInputContractError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'HistoryLifecycleInputContractError';
  }
}

/**
 * The one owner of "which store did entering this room count with". Callers
 * that only hold a materialized room and its declaration use
 * `declaredEnteredStoreKey`; this wrapper adds the lifecycle-only forced-reward
 * exclusion and the contract error, which the support reader cannot raise
 * because it evaluates rooms that were never entered.
 */
function enteredStoreKey(
  policy: EnteredRewardStoreHistoryPolicy,
  room: CanonicalLifecycleRoom,
): string | undefined {
  // A forced reward is chosen before any store draw.
  if (room.kind === 'authored' && room.forcedRewardType !== undefined) {
    return undefined;
  }
  if (room.kind !== 'authored') return policy.kind === 'fixed' ? policy.storeKey : undefined;
  const storeKey = declaredEnteredStoreKey(room, policy);
  if (storeKey === undefined && policy.kind === 'resolvedOffer') {
    throw new HistoryLifecycleInputContractError(
      `${room.gameName} requires resolved entered-store provenance`,
    );
  }
  return storeKey;
}

/**
 * Whether folding this room would hit the provenance invariant above. A boss
 * whose entered store resolves from the chosen offer has no provenance until
 * its door's store is authored, and until then it must not be folded at all —
 * the completeness pass owns that state and raises `batchRewardStoreMissing`
 * at the Preboss instead.
 *
 * This exists so composition can terminate its prefix at exactly the room the
 * completeness verdict stops at, without softening the invariant: any room the
 * fold does reach still fails hard if its provenance is missing. Q is the case
 * that forces it — its ordinary doors carry no store, so the boss door is the
 * only possible provenance, where G/O/P still inherit one from their Preboss.
 */
export function lacksEnteredStoreProvenance(
  room: CanonicalLifecycleRoom,
  declaration: RoomDeclaration,
): boolean {
  const policy = declaration.enteredRewardStoreHistory;
  if (policy.kind !== 'resolvedOffer') return false;
  if (room.kind !== 'authored') return false;
  if (room.forcedRewardType !== undefined) return false;
  return declaredEnteredStoreKey(room, policy) === undefined;
}

export function createRoomLifecycleInput(
  catalog: Catalog,
  room: CanonicalLifecycleRoom,
  encounterPhases: readonly ResolvedEncounterPhase[],
  declaration: RoomDeclaration,
): RoomLifecycleExecutionInput {
  const storeKey = enteredStoreKey(declaration.enteredRewardStoreHistory, room);
  const incomingReward = 'incomingReward' in room ? room.incomingReward : undefined;
  // The walk runs the room's producer exactly when the room publishes one, and
  // reaches it only once its reward is chosen.
  if (room.runsProducer && incomingReward === undefined)
    throw new HistoryLifecycleInputContractError(
      `${room.gameName} walks its producer without a chosen reward`,
    );
  if (!room.runsProducer && incomingReward !== undefined)
    throw new HistoryLifecycleInputContractError(
      `${room.gameName} runs no producer but carries a reward`,
    );
  const requiredObjects = 'requiredObjects' in room ? room.requiredObjects : undefined;
  const rewardWheels = 'rewardWheels' in room ? room.rewardWheels : undefined;
  const activePhaseKeys = new Set(encounterPhases.map((phase) => phase.slotKey));
  const offerPointRewardStores =
    rewardWheels === undefined
      ? undefined
      : Object.freeze(
          Object.fromEntries(
            rewardWheels
              .filter((wheel) => activePhaseKeys.has(wheel.encounterPhaseKey))
              .map((wheel) => [wheel.wheelKey, wheel.storeKey]),
          ),
        );
  const roomActionRoster =
    room.kind !== 'authored'
      ? Object.freeze({
          eventGraph: encounterFreeRoomEventGraph(
            room.lifecycleProfileKey,
            catalog.roomLifecycleProfiles.byKey[room.lifecycleProfileKey]?.generatesOutgoing ===
              true,
          ),
          rows: Object.freeze([]),
          issues: Object.freeze([]),
          proposals: Object.freeze([]),
          valid: true,
        })
      : scopeRoomActionRoster(
          room.roomActionRoster,
          encounterPhases.map((phase) => phase.slotKey),
        );
  return {
    origin: room.origin,
    lifecycleProfileKey: room.lifecycleProfileKey,
    roomDeclaration: declaration,
    encounterEnvelopeKey: room.encounterEnvelopeKey,
    encounterPhases,
    counterEffects: room.counterEffects,
    // A Shrine without its object is not counted by the native spacing rule.
    ...(room.kind === 'authored' &&
    room.hermesShrine !== undefined &&
    !hermesShrineWithoutObject(catalog, room, room.origin.routeKey)
      ? { surfaceShopPresent: true }
      : {}),
    ...(room.kind === 'authored' && room.stygianWell !== undefined
      ? { roomShopPresent: true }
      : {}),
    ...(room.kind === 'authored' && room.challengeSwitch !== undefined
      ? { challengeSwitchPresent: true }
      : {}),
    ...(requiredObjects === undefined ? {} : { requiredObjects }),
    ...(offerPointRewardStores === undefined ? {} : { offerPointRewardStores }),
    roomActionRoster,
    ...(room.kind === 'authored' && room.hermesShrine !== undefined
      ? { hermesShrine: room.hermesShrine }
      : {}),
    ...(room.kind === 'authored' && room.keepsakeRack !== undefined
      ? { keepsakeRackReplaces: true }
      : {}),
    ...(incomingReward === undefined
      ? {}
      : {
          producer: {
            lifecycleProfileKey: incomingReward.producerLifecycleKey,
            offer: incomingReward.offer,
            ...(incomingReward.acquisitionEnabled === undefined
              ? {}
              : { acquisitionEnabled: incomingReward.acquisitionEnabled }),
          },
        }),
    ...(storeKey === undefined ? {} : { enteredRewardStoreKey: storeKey }),
  };
}
