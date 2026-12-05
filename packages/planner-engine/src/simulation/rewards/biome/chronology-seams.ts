import { roomOpensRewardWheels } from '../../encounters/model';
import {
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createRoomActionAddress,
  createEncounterPhaseAddress,
  createHubRunStateCheckpointAddress,
  createRoomRunStateCheckpointAddress,
  createTravelDealRefillRealizationAddress,
  semanticAddressKey,
  type HubRerollAddress,
  type RoomActionAddress,
  type SemanticAddress,
} from '../../../authored-project/addresses';
import type { ResolvedRerollTarget } from '../../../authored-project/model';
import type { ResolvedRerollPress } from '../../../authored-project/rerolls';
import { resolveCompletionBoss } from '../../../authored-project/completion-boss';
import { routeRoomDeclaration } from '../../../authored-project/route-profile';
import { encounterEntryVowRanks } from '../../arcana-fear';
import { roomActionKey } from '../../../authored-project/room-actions/key';
import { TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../../../authored-project/shop';
import {
  roomActionOpeningPoint,
  roomEventPlaces,
  type RoomEventGraph,
} from '../../../authored-project/room-actions/event-graph';
import { requiredObjectDeadline } from '../../../authored-project/room-actions/required-object-gate';
import type { RoomActionRow } from '../../room-actions';
import type { HistoryEvent } from '../../history';
import { HERMES_SHRINE_DELIVERY_SITE_KEY } from '../../../authored-project/hermes-shrine-delivery';
import { parseClockedTraitGeneratedPickupEntryKey } from '../../../authored-project/acquisition/pickup-producers';
import { parseSeaStarDuplicateSiteKey } from '../../../authored-project/acquisition/sea-star';
import { projectRoomEncounterRecords } from '../../history/facts';
import type {
  CanonicalAuthoredRoom,
  CanonicalHubDecision,
  CanonicalLocalVisitRoom,
} from '../../materialization';
import { forGeneration } from '../../materialization';
import { resourcePlacementClosingRegions, resourcePlacementFindingRegions } from '../../resources';
import { addHubBoardRewardLookup, replaceHubBoardRewardLookup } from '../../state/reward-lookups';
import {
  normalizeOfferedRewardTypes,
  publishOfferedRewardTypes,
} from '../../state/offered-rewards';
import { reachSimulationHistory } from '../../state/transitions';
import {
  attestDerivedAcquisitionEntryCandidateCapability,
  timedPickupReference,
} from '../acquisition/artifacts';
import type { DerivedAcquisitionEntryFrontier } from '../acquisition/contracts';
import { advanceRewardBranch } from '../branch-lifecycle';
import { mapReached, type RewardBranchState } from '../branch-primitives';
import type { MidBiomeStartPoint } from '../model';
import { BiomeRewardSimulationContractError } from './biome-contract';
import { canonicalArtificerSource } from './reward-sources';
import {
  generationFindings,
  lifecycleFindings,
  mergedFindings,
  settledFindings,
  siteSettlementEmissions,
  type ChronologyAccumulator,
  type ChronologyEmission,
} from './chronology-accumulator';
import { captureRunState, hubDepartureEmissions, targetSlotHistory } from './chronology-run-state';
import {
  reachedBranch,
  rerollFlagKey,
  withBranch,
  withKeyed,
  withMember,
  type ChronologySeamHandler,
  type ChronologySeamStep,
  type ChronologyWalkContext,
  type ChronologyWalkState,
  type RunStateCheckpointRequest,
  type SeamEvent,
} from './chronology-walk';
import { applyAcquisitionPointReachedTransition } from './encounter-acquisition/acquisition-point-reached';
import { applyEncounterSettlementTransition } from './encounter-acquisition/encounter-settlement';
import { applyGorgonOutcomeTransition } from './encounter-acquisition/gorgon-outcome';
import { unansweredEncounterOutcomeFindings } from './encounter-acquisition/unanswered-outcomes';
import {
  applyHermesShrinePurchaseReachedTransition,
  applyHermesShrineRushReachedTransition,
} from './encounter-acquisition/hermes-shrine-purchase';
import { applyWellPurchaseTransition } from './encounter-acquisition/well-purchase';
import { withPoolSaleGold } from './gold-event-seams';
import {
  withAcquisitionPointPrice,
  withHermesShrinePurchasePrice,
  withHermesShrineRushPrice,
  withWellPurchasePrice,
} from './purchase-price-seams';
import { rewardFindingChronologyForRoom } from './finding-chronology';
import { rewardFinding } from '../findings';
import { ownerRegion, type FindingChronology } from '../../finding-regions';
import type { LifecycleFinding } from './lifecycle-transitions/types';
import { unlandedTimedOutcomes } from './lifecycle-transitions/unlanded-timed-outcomes';
import { flushHubBoard } from './generation/hub-board';
import { applyOutgoingGenerationTransition } from './generation/outgoing-generation';
import { applyPhantomExitTransition } from './generation/phantom-exit';
import { applyRoomCreatedTransition } from './generation/room-created';
import { applyTargetGenerationCompletedTransition } from './generation/target-generation-completed';
import { applyEncounterEndEffectsTransition } from './lifecycle-transitions/encounter-end-effects';
import { applyEncounterStartedTransition } from './lifecycle-transitions/encounter-started';
import { applyErisInteractedTransition } from './lifecycle-transitions/eris-interacted';
import { applyFountainUsedTransition } from './lifecycle-transitions/fountain-used';
import { applyKeepsakeRackUsedTransition } from './lifecycle-transitions/keepsake-rack-used';
import { applyRoomDepartedTransition } from './lifecycle-transitions/room-departed';
import { applyRoomEnteredTransition } from './lifecycle-transitions/room-entered';
import { applyRoomExitedTransition } from './lifecycle-transitions/room-exited';
import { applyRoomPreparedTransition } from './lifecycle-transitions/room-prepared';
import {
  applyRewardRerolledTransition,
  hubTargetContext,
  reachedRerollPool,
  resolveRoomTarget,
} from './lifecycle-transitions/reward-rerolled';
import { captureRerollSurfaces } from './reroll-surfaces';
import { captureRoomActionPoints } from './object-interaction-seams';
import { featureRerolled, purgingPoolSale, wellPurchaseRoll } from './feature-roll-seams';
import {
  doorRewardSpawns,
  unsetDoorRewardOwners,
  forfeitPreviews,
  type RewardSpawn,
} from './offer-lifecycle/spawned-trait-offers';
import { parsePurgingPoolSalePoint } from '../../commerce/feature-rolls';
import { historyFindingChronology } from './finding-chronology';
import { applyOfferPointMaterializedTransition } from './offer-lifecycle/offer-point-materialized';
import { applyReachedOfferSettlement } from './offer-lifecycle/reached-settlement';
import { spawnInfernalContractPedestal } from './offer-lifecycle/infernal-contract-pedestal';
import { createBiomeRewardFacts } from '../facts';
import { prepareUnlockExitEncounter } from '../../encounters/unlock-exit';
import { pressFightOf } from '../../../authored-project/room-actions/event-graph';
import { extraExitLockHost } from '../../../authored-project/locked-exits';
import { rerollKindEnabled } from '../../arcana-fear';
import {
  deriveRoomLayout,
  departureFrom,
  roomArrivalThrough,
  type RoomDeparture,
} from '../../room-layout/derivation';
import {
  roomLayoutFindings,
  roomObjectAnchorFindings,
  type RoomLayoutSettlement,
} from '../../room-layout/settlement';

/** Records whether the state holds a door-reroll card as doors, wheels or the board are flagged. */
function flagRerolls(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  key: string,
): ChronologyWalkState['rerollsFlagged'] {
  const enabled =
    state.branch !== undefined &&
    rerollKindEnabled(context.catalog, state.branch.state.arcanaFear, 'doors');
  return withKeyed(state.rerollsFlagged, key, enabled);
}

function advanceReached(
  branch: RewardBranchState | undefined,
  historySequence: number,
): RewardBranchState | undefined {
  return branch === undefined ? undefined : advanceRewardBranch(branch, historySequence);
}

function authoredRoom(
  context: ChronologyWalkContext,
  origin: SemanticAddress,
): CanonicalAuthoredRoom | undefined {
  const room = context.rooms.get(semanticAddressKey(origin));
  return room?.kind === 'authored' ? room : undefined;
}

/**
 * Where an item spawned at a sequence falls due: before the room's first later reached row
 * `due` picks, else before its doors opening or its commit. Undefined while the walk does not
 * reach that point.
 */
function placementDeadline(
  context: ChronologyWalkContext,
  origin: SemanticAddress,
  sequence: number,
  /** The index of the deadline among the room's later reached rows, in walk order. */
  due: (graph: RoomEventGraph, rows: readonly RoomActionRow[]) => number | undefined,
): { readonly sequence: number; readonly deadline: Readonly<Record<string, string>> } | undefined {
  const roomKey = semanticAddressKey(origin);
  const room = authoredRoom(context, origin);
  const closingEvent = context.history.events.find(
    (event) =>
      event.sequence > sequence &&
      semanticAddressKey(event.origin) === roomKey &&
      (event.kind === 'doorsOpened' || event.kind === 'roomCommitted'),
  );
  const closing =
    closingEvent === undefined
      ? undefined
      : {
          sequence: closingEvent.sequence,
          deadline: Object.freeze({
            deadline: closingEvent.kind === 'roomCommitted' ? 'leave' : 'doorsOpened',
          }),
        };
  if (room === undefined) return closing;
  const rows = new Map(room.roomActionRoster.rows.map((row) => [row.key, row]));
  const last = context.history.events.at(-1)?.sequence ?? 0;
  const reached = context.reachedActions.filter(
    (action) =>
      semanticAddressKey(action.room) === roomKey &&
      action.sequence > sequence &&
      action.sequence <= last &&
      rows.has(action.actionKey) &&
      (closing === undefined || action.sequence < closing.sequence),
  );
  const index = due(
    room.roomActionRoster.eventGraph,
    reached.map((action) => rows.get(action.actionKey)!),
  );
  const later = index === undefined ? undefined : reached[index];
  return later === undefined
    ? closing
    : {
        sequence: later.sequence,
        deadline: Object.freeze({ deadline: 'action', deadlineAction: later.actionKey }),
      };
}

/** The walk's deadline stop, the earliest of the one it has and a new one. */
function haltingBefore(
  state: ChronologyWalkState,
  haltBefore: number | undefined,
): { readonly haltBefore?: number } {
  const earliest = Math.min(
    state.haltBefore ?? Number.POSITIVE_INFINITY,
    haltBefore ?? Number.POSITIVE_INFINITY,
  );
  return Number.isFinite(earliest) ? { haltBefore: earliest } : {};
}

/**
 * A required item the walk spawns lies on the ground until its pickup row; the room's next row
 * that waits for required objects (`requiredObjectDeadline`), or else the doors, is its
 * deadline, and the walk stops there. Left unplaced, its placement finding stands at that
 * deadline; placed after it, the waiting row's order finding names it as the action to take
 * first. Both are withheld while the walk does not reach the deadline.
 */
function deliveryPlacementAtDeadline(
  context: ChronologyWalkContext,
  origin: SemanticAddress,
  sequence: number,
  findings: readonly LifecycleFinding[],
  frontiers: readonly DerivedAcquisitionEntryFrontier[],
): { readonly findings: readonly LifecycleFinding[]; readonly haltBefore?: number } {
  const placement = (entry: LifecycleFinding) =>
    entry.finding.code === 'hermesShrineDeliveryPlacementRequired';
  const room = authoredRoom(context, origin);
  // A placed required item the walk has not reached by `before`.
  const late = (frontier: DerivedAcquisitionEntryFrontier, before: number) => {
    const key = roomActionKey(timedPickupReference(frontier.address));
    return (
      room?.roomActionRoster.rows.some(
        (row) => row.key === key && row.rank !== null && row.participation === 'required',
      ) === true &&
      !context.reachedActions.some(
        (action) =>
          action.actionKey === key &&
          semanticAddressKey(action.room) === semanticAddressKey(origin) &&
          action.sequence < before,
      )
    );
  };
  if (!findings.some(placement) && !frontiers.some((frontier) => late(frontier, sequence)))
    return { findings };
  const due = placementDeadline(context, origin, sequence, (graph, rows) =>
    requiredObjectDeadline(graph, rows),
  );
  if (due === undefined) return { findings: findings.filter((entry) => !placement(entry)) };
  const chronology = Object.freeze({
    kind: 'history' as const,
    sequence: due.sequence,
    boundary: 'before' as const,
  });
  const gated = room?.roomActionRoster.rows.find((row) => row.key === due.deadline.deadlineAction);
  const gate =
    gated === undefined || room?.origin.kind !== 'occurrence'
      ? undefined
      : createRoomActionAddress(
          createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
          room.origin.occurrenceId,
          gated.key,
        );
  const lateFindings = frontiers.flatMap((frontier) =>
    gate === undefined || !late(frontier, due.sequence)
      ? []
      : [
          Object.freeze({
            finding: Object.freeze({
              code: 'roomActionOrderUnavailable' as const,
              phase: 'encounterResolution' as const,
              origin: gate,
              evidence: Object.freeze({
                reason: 'beforeEnabler',
                point: roomActionOpeningPoint(gated!.bounds),
                requiredAction: roomActionKey(timedPickupReference(frontier.address)),
              }),
            }),
            region: ownerRegion(gate),
            chronology,
          }),
        ],
  );
  return {
    findings: [
      ...findings.map((entry) =>
        !placement(entry)
          ? entry
          : Object.freeze({
              ...entry,
              finding: Object.freeze({
                ...entry.finding,
                evidence: Object.freeze({ ...entry.finding.evidence, ...due.deadline }),
              }),
              chronology,
            }),
      ),
      ...lateFindings,
    ],
    ...(findings.some(placement) || lateFindings.length > 0 ? { haltBefore: due.sequence } : {}),
  };
}

/**
 * The entered room's layout, settled from the room last left and the door
 * between them, with the Overview findings of its layout and object anchors.
 */
function roomLayoutAtEntry(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: Extract<HistoryEvent, { readonly kind: 'roomEntered' }>,
  findingChronology: FindingChronology,
): {
  readonly departure?: RoomDeparture;
  readonly settlement?: RoomLayoutSettlement;
  readonly findings: readonly LifecycleFinding[];
} {
  const key = semanticAddressKey(event.origin);
  const source = context.rooms.get(key);
  const declaration =
    source === undefined ? undefined : context.catalog.rooms.byKey[source.gameName];
  if (source === undefined || declaration === undefined) return { findings: [] };
  const arrival = roomArrivalThrough(
    context.catalog,
    state.branch?.state.lastDeparture,
    context.prepared.entryDoors.get(key) ?? Object.freeze({ kind: 'soleDoor' }),
  );
  const authored = source.kind === 'authored' ? source.layout : undefined;
  const derived = deriveRoomLayout(declaration, arrival, authored, key);
  const departure = departureFrom(source.gameName, derived);
  if (source.kind !== 'authored') return { departure, findings: [] };
  const settlement: RoomLayoutSettlement = Object.freeze({
    ...derived,
    owner: source.origin,
    historySequence: event.sequence,
  });
  const region = ownerRegion(source.origin);
  return {
    departure,
    settlement,
    findings: Object.freeze(
      [
        ...roomLayoutFindings(settlement, authored),
        ...roomObjectAnchorFindings(context.catalog, source),
      ].map((finding) => Object.freeze({ finding, region, chronology: findingChronology })),
    ),
  };
}

const erisInteracted: ChronologySeamHandler<'erisInteracted'> = (context, state, event) => {
  const transition = applyErisInteractedTransition(
    context.catalog,
    event,
    authoredRoom(context, event.origin),
    state.branch,
  );
  return { state: withBranch(state, transition.branch), emissions: [] };
};

/**
 * The press asks how its fight ended, so an unanswered outcome blocks at the
 * press. Leaving the switch fight leaves the room (`EndedEarly`,
 * RoomLogic.lua:4213), so a left press after which the room orders more
 * actions blocks there too.
 */
const challengeSwitchInteracted: ChronologySeamHandler<'challengeSwitchInteracted'> = (
  context,
  state,
  event,
) => {
  const room = authoredRoom(context, event.origin);
  const press = room?.roomActionRoster.rows.find(
    (row) => row.reference.kind === 'interactChallengeSwitch',
  );
  const following =
    room?.challengeSwitch?.outcome !== 'left' || press?.rank == null
      ? 0
      : room.roomActionRoster.rows.filter((row) => row.rank !== null && row.rank > press.rank!)
          .length;
  const finding =
    room?.challengeSwitch?.outcome === null
      ? rewardFinding('challengeSwitchOutcomeMissing', event.owner, {})
      : following === 0
        ? undefined
        : rewardFinding('challengeSwitchLeftNotLast', event.owner, {
            followingActionCount: following,
          });
  const emissions =
    room === undefined || finding === undefined
      ? []
      : [
          lifecycleFindings([
            Object.freeze({
              finding,
              region: ownerRegion(event.owner),
              chronology: rewardFindingChronologyForRoom(
                context.snapshot,
                room.origin,
                event.sequence,
                'localRoomLifecycle',
              ),
            }),
          ]),
        ];
  return { state: advanceOnly(context, state, event).state, emissions };
};

/**
 * A locked door's press: native generates its fight there (`AttemptUseDoor`),
 * so its composition is assessed against the state the press reaches.
 */
const exitUnlocked: ChronologySeamHandler<'exitUnlocked'> = (context, state, event) => {
  const room = authoredRoom(context, event.origin);
  const ownerKey = semanticAddressKey(event.owner);
  const action = room?.roomActionRoster.rows.find(
    (row) => semanticAddressKey(row.owner) === ownerKey,
  )?.reference;
  if (room === undefined || action?.kind !== 'unlockExit')
    throw new BiomeRewardSimulationContractError(`${ownerKey} reached without its locked door`);
  const before = context.history.viewsBySequence[event.sequence - 1];
  if (before === undefined)
    throw new BiomeRewardSimulationContractError(`${ownerKey} has no view before its press`);
  const prepared = prepareUnlockExitEncounter(
    context.catalog,
    room,
    context.routePosition,
    action,
    before,
    state.encounterEntryVowRanks.get(semanticAddressKey(room.origin)),
  );
  if (prepared === undefined)
    throw new BiomeRewardSimulationContractError(`${ownerKey} lost its locked door's fight`);
  const chronology = rewardFindingChronologyForRoom(
    context.snapshot,
    room.origin,
    event.sequence,
    'localRoomLifecycle',
  );
  const advanced = advanceOnly(context, state, event).state;
  return {
    state: Object.freeze({
      ...advanced,
      unlockExitEncounters: new Map(advanced.unlockExitEncounters).set(ownerKey, prepared),
    }),
    emissions:
      prepared.customizationIssues.length === 0
        ? []
        : [
            lifecycleFindings(
              prepared.customizationIssues.map(({ decisionKey, unsupported }) =>
                Object.freeze({
                  finding: rewardFinding('unlockExitCustomizationUnavailable', event.owner, {
                    decisionKey,
                    ...unsupported,
                  }),
                  region: ownerRegion(event.owner),
                  chronology,
                }),
              ),
            ),
          ],
  };
};

/**
 * Leaving through a locked door needs its fight first: a selected exit
 * still locked when the room is left blocks at the exit (`AttemptUseDoor`
 * starts the fight instead of opening it).
 */
function lockedExitSelectedFindings(
  context: ChronologyWalkContext,
  room: CanonicalAuthoredRoom | undefined,
  sequence: number,
): readonly ChronologyEmission[] {
  if (room === undefined || (room.lockedExits ?? []).length === 0) return [];
  const batch = context.prepared.batchesByParent.get(semanticAddressKey(room.origin));
  const exitKey = batch?.selectedExitKey;
  if (batch === undefined || exitKey == null || !(room.lockedExits ?? []).includes(exitKey))
    return [];
  const unlocked = room.roomActionRoster.rows.some(
    (row) =>
      row.rank !== null && row.reference.kind === 'unlockExit' && row.reference.exitKey === exitKey,
  );
  if (unlocked) return [];
  return [
    lifecycleFindings([
      Object.freeze({
        finding: rewardFinding('lockedExitSelected', batch.selectedOrigin, { exitKey }),
        region: ownerRegion(batch.selectedOrigin),
        chronology: rewardFindingChronologyForRoom(
          context.snapshot,
          room.origin,
          sequence,
          'localRoomLifecycle',
        ),
      }),
    ]),
  ];
}

/** One door, cage or wheel reroll press at its authored rank. */
const rewardRerolled: ChronologySeamHandler<'rewardRerolled'> = (context, state, event) => {
  const source = authoredRoom(context, event.origin);
  const ownerKey = semanticAddressKey(event.owner);
  const reroll = source?.roomActionRoster.rows.find(
    (row) => semanticAddressKey(row.owner) === ownerKey,
  )?.reference;
  if (source === undefined || reroll?.kind !== 'reroll')
    throw new BiomeRewardSimulationContractError(`${ownerKey} reached without its reroll`);
  const press = source.rerollPresses?.get(reroll.rerollId);
  const target =
    press === undefined
      ? undefined
      : resolveRoomTarget(
          context.catalog,
          source,
          context.prepared.batchesByParent.get(semanticAddressKey(source.origin)),
          press.target,
          state.peers,
        );
  const transition = applyRewardRerolledTransition({
    catalog: context.catalog,
    owner: event.owner,
    reward: press?.result,
    target: target === 'cageNotPlayed' ? undefined : target,
    ...(target === 'cageNotPlayed' ? { refused: target } : {}),
    flagged:
      state.rerollsFlagged.get(
        rerollFlagKey(
          semanticAddressKey(source.origin),
          reroll.target.kind === 'wheelOffer' ? reroll.target.wheelKey : undefined,
        ),
      ) === true,
    historySequence: event.sequence,
    view: context.history.viewsBySequence[event.sequence - 1],
    branch: state.branch,
    rerolledOffers: state.rerolledOffers,
  });
  return {
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      rerolledOffers: transition.rerolledOffers,
    }),
    emissions: [
      generationFindings(transition.findings),
      { kind: 'producerFrontiers', frontiers: transition.producerFrontiers },
      ...(transition.settlement === undefined
        ? []
        : [{ kind: 'rerollSettlement' as const, settlement: transition.settlement }]),
      {
        kind: 'forfeitPreviews',
        previews:
          press?.result === undefined || transition.branch === undefined
            ? []
            : forfeitPreviews(
                context.catalog,
                transition.branch.state,
                rerolledRewardSpawns(context, source, press),
                event.sequence,
              ),
      },
      ...rerollForfeitPreview(
        context,
        event.owner,
        transition.producerFrontiers.length === 0 || press === undefined
          ? undefined
          : rerolledRewardOwner(context, source, press.target),
        state.branch,
        event.sequence,
      ),
    ],
  };
};

/**
 * The press's own Onion preview, read where it redraws, which judges any
 * result it could show (CreateDoorRewardPreview in AttemptRerollDoor,
 * AttemptRerollFieldsDoor and AttemptRerollShipWheel).
 */
function rerollForfeitPreview(
  context: ChronologyWalkContext,
  press: RoomActionAddress | HubRerollAddress,
  target: RewardSpawn | undefined,
  branch: RewardBranchState | undefined,
  sequence: number,
): readonly ChronologyEmission[] {
  const [preview] =
    target === undefined || branch === undefined
      ? []
      : forfeitPreviews(
          context.catalog,
          branch.state,
          [{ origin: target.origin, forfeitEligible: target.forfeitEligible }],
          sequence,
        );
  return preview === undefined ? [] : [{ kind: 'rerollForfeitPreview', press, preview }];
}

/** The door's room reward, cage or wheel offer a press redraws, as first drawn. */
function rerolledRewardOwner(
  context: ChronologyWalkContext,
  source: CanonicalAuthoredRoom,
  target: ResolvedRerollTarget,
): RewardSpawn | undefined {
  if (target.kind === 'wheelOffer') {
    const wheel = source.rewardWheels?.find((candidate) => candidate.wheelKey === target.wheelKey);
    const offer = wheel?.offers.find((candidate) => candidate.offerKey === target.offerKey);
    return wheel === undefined || offer === undefined
      ? undefined
      : {
          origin: offer.origin,
          offer: offer.offer,
          producerLifecycleKey: wheel.producerLifecycleKey,
          forfeitEligible: true,
        };
  }
  const room = context.prepared.batchesByParent
    .get(semanticAddressKey(source.origin))
    ?.targets.find((candidate) => candidate.room.occurrenceId === target.occurrenceId)?.room;
  const spawns = room === undefined ? [] : doorRewardSpawns(room);
  return target.kind === 'door'
    ? spawns.find((spawn) => spawn.origin.kind === 'incomingReward')
    : spawns.find(
        (spawn) => spawn.origin.kind === 'localReward' && spawn.origin.slotKey === target.slotKey,
      );
}

/** The reward a reroll press put in its target's place, as its preview shows it. */
function rerolledRewardSpawns(
  context: ChronologyWalkContext,
  source: CanonicalAuthoredRoom,
  press: ResolvedRerollPress,
): readonly RewardSpawn[] {
  const owner =
    press.result === undefined ? undefined : rerolledRewardOwner(context, source, press.target);
  return owner === undefined || press.result === undefined
    ? []
    : [{ ...owner, offer: press.result }];
}

/**
 * One Hub board reroll in the stay it is authored in. Its slot must still be
 * open; the press redraws against the board as that stay assigned it.
 */
const hubRewardRerolled: ChronologySeamHandler<'hubRewardRerolled'> = (context, state, event) => {
  const ownerKey = semanticAddressKey(event.owner);
  const hub = context.snapshot.decisions.find(
    (decision): decision is CanonicalHubDecision =>
      decision.kind === 'hub' && decision.origin.hubKey === event.owner.hubKey,
  );
  const reroll = hub?.rerolls.find(
    (candidate) => semanticAddressKey(candidate.origin) === ownerKey,
  );
  if (hub === undefined || reroll === undefined || state.hubStay === undefined)
    throw new BiomeRewardSimulationContractError(`${ownerKey} reached without its Hub reroll`);
  const transition = applyRewardRerolledTransition({
    catalog: context.catalog,
    owner: event.owner,
    reward: reroll.reward,
    target: hubTargetContext(
      context.catalog,
      hub,
      reroll.hubSlotKey,
      reroll.precedingVisitCount,
      state.hubStay.assigned,
    ),
    ...(reroll.slotEntered ? { refused: 'slotEntered' as const } : {}),
    flagged: state.rerollsFlagged.get(rerollFlagKey(semanticAddressKey(hub.origin))) === true,
    historySequence: event.sequence,
    view: context.history.viewsBySequence[event.sequence - 1],
    chronology: Object.freeze({
      kind: 'hubBoard' as const,
      history: historyFindingChronology(event.sequence),
    }),
    branch: state.branch,
    rerolledOffers: state.rerolledOffers,
  });
  const { progression } = context.prepared.layout;
  const boardTypes = hub.board.targets.flatMap((target) => {
    const incoming = target.room.incomingReward;
    return incoming === undefined
      ? []
      : [
          (
            transition.rerolledOffers.get(semanticAddressKey(incoming.origin)) ??
            forGeneration(incoming).offer
          ).rewardType,
        ];
  });
  // Leaving the Hub adds its offered rewards to the lookup and never removes
  // one, so only a press before the first departure replaces a first draw.
  const updateLookup =
    reroll.precedingVisitCount === 0 ? replaceHubBoardRewardLookup : addHubBoardRewardLookup;
  const settled = transition.branch;
  const branch =
    progression.kind !== 'hub' ||
    transition.settlement?.poolRemainingAfter === undefined ||
    settled === undefined
      ? settled
      : Object.freeze({
          ...settled,
          state: updateLookup(settled.state, progression.rewardLookup.key, boardTypes),
        });
  // The rerolled board door shows its new reward's Onion preview (AttemptRerollDoor).
  const slotRoom = hub.board.targets.find(
    (target) => target.hubSlotKey === reroll.hubSlotKey,
  )?.room;
  const { reward } = reroll;
  const rerolledSpawns =
    reward === undefined || slotRoom === undefined || reroll.slotEntered
      ? []
      : doorRewardSpawns(slotRoom)
          .filter((spawn) => spawn.origin.kind === 'incomingReward')
          .map((spawn) => ({ ...spawn, offer: reward }));
  return {
    state: Object.freeze({ ...state, branch, rerolledOffers: transition.rerolledOffers }),
    emissions: [
      generationFindings(transition.findings),
      { kind: 'producerFrontiers', frontiers: transition.producerFrontiers },
      ...(transition.settlement === undefined
        ? []
        : [{ kind: 'rerollSettlement' as const, settlement: transition.settlement }]),
      {
        kind: 'forfeitPreviews',
        previews:
          settled === undefined
            ? []
            : forfeitPreviews(context.catalog, settled.state, rerolledSpawns, event.sequence),
      },
      ...rerollForfeitPreview(
        context,
        event.owner,
        transition.producerFrontiers.length === 0 || slotRoom === undefined
          ? undefined
          : doorRewardSpawns(slotRoom).find((owner) => owner.origin.kind === 'incomingReward'),
        state.branch,
        event.sequence,
      ),
    ],
  };
};

/** A restored Hub re-assigns its open board doors, flagging them again (AssignRoomToExitDoor). */
const roomRestored: ChronologySeamHandler<'roomRestored'> = (context, state, event) => {
  const advanced = withBranch(state, advanceReached(state.branch, event.sequence));
  if (event.restoreKind !== 'hub') return { state: advanced, emissions: [] };
  const hub = context.snapshot.decisions.find((decision) => decision.kind === 'hub');
  if (event.after.kind !== 'hubVisit')
    throw new BiomeRewardSimulationContractError('a Hub restore follows no Hub visit');
  const { visitIndex } = event.after;
  // Its open doors rebuild their Onion previews from the current Forfeit state
  // (DoUnlockRoomExits -> CreateDoorRewardPreview); entered doors stay closed.
  const entered = new Set(
    hub?.visits.flatMap((visit) =>
      visit.visitIndex <= visitIndex ? [visit.target.hubSlotKey] : [],
    ),
  );
  const openSpawns = (hub?.board.targets ?? []).flatMap((target) =>
    entered.has(target.hubSlotKey)
      ? []
      : doorRewardSpawns(target.room).map((spawn) => ({
          ...spawn,
          offer: advanced.rerolledOffers.get(semanticAddressKey(spawn.origin)) ?? spawn.offer,
        })),
  );
  return {
    state:
      hub === undefined
        ? advanced
        : Object.freeze({
            ...advanced,
            rerollsFlagged: flagRerolls(
              context,
              advanced,
              rerollFlagKey(semanticAddressKey(hub.origin)),
            ),
            // The restore re-assigns each open door its persisted offer.
            hubStay: Object.freeze({
              precedingVisitCount: visitIndex,
              assigned: advanced.rerolledOffers,
            }),
          }),
    emissions: [
      {
        kind: 'forfeitPreviews',
        previews:
          advanced.branch === undefined
            ? []
            : forfeitPreviews(context.catalog, advanced.branch.state, openSpawns, event.sequence),
      },
    ],
  };
};

const keepsakeRackUsed: ChronologySeamHandler<'keepsakeRackUsed'> = (context, state, event) => {
  const transition = applyKeepsakeRackUsedTransition(
    context.catalog,
    event,
    authoredRoom(context, event.origin),
    context.views.get(semanticAddressKey(event.origin))?.entry,
    context.routeLoadout,
    state.branch,
    context.enteredBiomeCount + 1,
  );
  return {
    state: withBranch(state, transition.branch),
    emissions: [
      { kind: 'timelineFacts', facts: transition.timelineFacts },
      ...(transition.keepsakeSelectionCandidate === undefined
        ? []
        : [
            {
              kind: 'keepsakeSelectionCandidate' as const,
              key: transition.keepsakeSelectionCandidate.key,
              candidate: transition.keepsakeSelectionCandidate.candidate,
            },
          ]),
      {
        kind: 'keepsakeEquipResultCandidates',
        candidates: transition.keepsakeEquipResultCandidates,
      },
      lifecycleFindings(transition.findings),
    ],
  };
};

const roomExited: ChronologySeamHandler<'roomExited'> = (context, state, event) => {
  const exited = applyRoomExitedTransition(
    context.catalog,
    event,
    authoredRoom(context, event.origin),
    context.views.get(semanticAddressKey(event.origin)),
    context.resourcePlacements,
    state.branch,
  );
  return {
    state: withBranch(state, exited.branch),
    emissions: lockedExitSelectedFindings(
      context,
      authoredRoom(context, event.origin),
      event.sequence,
    ),
    ...(exited.runStateCheckpoint === undefined
      ? {}
      : { runStateCheckpoint: { ...exited.runStateCheckpoint, against: 'received' as const } }),
  };
};

/** Native LeaveRoom: a Hub departure captures its Run State before the clocks advance. */
const roomDeparted: ChronologySeamHandler<'roomDeparted'> = (context, state, event) => {
  // The next room reads this room's exit: LeaveRoom records the room it leaves.
  const departure = state.roomDepartures.get(semanticAddressKey(event.origin));
  const departed = mapReached(
    applyRoomDepartedTransition(context.catalog, event, state.branch),
    (branch) =>
      departure === undefined || branch.state.lastDeparture === departure
        ? branch
        : Object.freeze({
            ...branch,
            state: Object.freeze({ ...branch.state, lastDeparture: departure }),
          }),
  );
  const closed = closedResourceHosts(context, event);
  const room = authoredRoom(context, event.origin);
  // A room's encounters all end before its first departure.
  const unlanded =
    room === undefined || event.origin.kind !== 'occurrence' || event.leavesRestoredRoom === true
      ? []
      : unlandedTimedOutcomes(room, event.origin, state.branch, state.landedTimedOutcomes);
  const closing =
    closed.size === 0
      ? []
      : [mergedFindings(resourcePlacementClosingRegions(event, context.resourceFindings, closed))];
  return {
    ...(event.origin.kind === 'hubRoom'
      ? {
          leadingEmissions: [
            ...closing,
            ...hubDepartureEmissions(context, state, event.origin, event.sequence),
          ],
        }
      : closing.length === 0
        ? {}
        : { leadingEmissions: closing }),
    state: Object.freeze({
      ...withBranch(state, departed),
      ...(event.origin.kind === 'hubRoom' ? { hubStay: undefined } : {}),
    }),
    emissions:
      unlanded.length === 0 ? [] : [{ kind: 'unlandedTimedOutcomes', addresses: unlanded }],
  };
};

/**
 * The Hub or side rooms whose last chance to be entered closes with this
 * departure and that no visit entered: every board room as the Hub leaves
 * through its completed exit, and a main room's side rooms as it returns to
 * the Hub.
 */
function closedResourceHosts(
  context: Parameters<ChronologySeamHandler<'roomDeparted'>>[0],
  event: Extract<HistoryEvent, { readonly kind: 'roomDeparted' }>,
): ReadonlySet<string> {
  const unentered = (room: CanonicalAuthoredRoom) =>
    context.views.get(semanticAddressKey(room.origin)) === undefined;
  if (event.origin.kind === 'hubRoom') {
    const completedExit = context.views.get(semanticAddressKey(event.origin))?.outgoingGeneration;
    if (completedExit === undefined || completedExit.sequence > event.sequence) return new Set();
    return new Set(
      [...context.prepared.hubTargetByOrigin.values()]
        .map((target) => target.room)
        .filter(unentered)
        .map((room) => room.occurrenceId),
    );
  }
  if (event.destination !== 'restore') return new Set();
  const main = event.origin.occurrenceId;
  return new Set(
    [...context.prepared.rooms.values()]
      .filter(
        (room): room is CanonicalLocalVisitRoom =>
          'localVisit' in room &&
          (room as CanonicalLocalVisitRoom).localVisit.origin.sourceOccurrenceId === main,
      )
      .filter(unentered)
      .map((room) => room.occurrenceId),
  );
}

/** A Hermes Shrine delivery that still needs a placement halts the walk at its deadline. */
const encounterEndEffectsApplied: ChronologySeamHandler<'encounterEndEffectsApplied'> = (
  context,
  state,
  event,
) => {
  const transition = applyEncounterEndEffectsTransition(
    context.catalog,
    event,
    authoredRoom(context, event.origin),
    state.branch,
  );
  const due = deliveryPlacementAtDeadline(
    context,
    event.origin,
    event.sequence,
    transition.findings,
    transition.derivedAcquisitionEntryFrontiers,
  );
  const landings = [
    ...transition.steadyGrowthThresholds,
    ...transition.transcendentEmbryoThresholds,
  ];
  return {
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      ...haltingBefore(state, due.haltBefore),
      ...(landings.length === 0
        ? {}
        : {
            landedTimedOutcomes: new Set([
              ...state.landedTimedOutcomes,
              ...landings.map(({ address }) => semanticAddressKey(address)),
            ]),
          }),
    }),
    emissions: [
      { kind: 'timelineFacts', facts: transition.timelineFacts },
      { kind: 'generatedPickupPlacements', placements: transition.generatedPickupPlacements },
      {
        kind: 'derivedAcquisitionEntryFrontiers',
        frontiers: transition.derivedAcquisitionEntryFrontiers,
      },
      { kind: 'steadyGrowthThresholds', thresholds: transition.steadyGrowthThresholds },
      {
        kind: 'transcendentEmbryoThresholds',
        thresholds: transition.transcendentEmbryoThresholds,
      },
      {
        kind: 'traitChildSettlements',
        checkpoints: transition.traitChildSettlements,
        occurrenceOwner: event.origin,
      },
      lifecycleFindings(due.findings),
    ],
  };
};

const wellPurchase: ChronologySeamHandler<'wellPurchase'> = (context, received, event) => {
  const state = withWellPurchasePrice(context, received, event);
  const wellRoom = context.rooms.get(semanticAddressKey(event.origin));
  const wellOrigin = wellRoom?.kind === 'authored' ? wellRoom.origin : undefined;
  const rolled = wellPurchaseRoll(context, state, event);
  const transition = applyWellPurchaseTransition({
    roll: rolled.roll,
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    room: wellRoom,
    branch: state.branch,
    refillGenerationSupported:
      wellOrigin !== undefined &&
      state.wellRefillRealizations.has(
        semanticAddressKey(
          createTravelDealRefillRealizationAddress(
            createBiomeAddress(wellOrigin.routeKey, wellOrigin.biomeKey),
            wellOrigin.occurrenceId,
          ),
        ),
      ),
  });
  let stygianWellAssessments = state.stygianWellAssessments;
  const existingWell = stygianWellAssessments.get(semanticAddressKey(event.origin));
  if (transition.candidateContext !== undefined && wellRoom?.kind === 'authored') {
    if (existingWell === undefined)
      throw new BiomeRewardSimulationContractError(
        `${wellRoom.gameName} has a Well purchase before its entry`,
      );
    stygianWellAssessments = new Map(stygianWellAssessments).set(
      semanticAddressKey(event.origin),
      Object.freeze({
        ...existingWell,
        actions: Object.freeze([...existingWell.actions, transition.candidateContext]),
      }),
    );
  }
  const realization = transition.refillRealization;
  const wellRefillRealizations =
    realization === undefined
      ? state.wellRefillRealizations
      : new Map(state.wellRefillRealizations).set(
          semanticAddressKey(realization.owner),
          realization,
        );
  return {
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      stygianWellAssessments,
      wellRefillRealizations,
      featureRolls: rolled.featureRolls,
    }),
    emissions: [
      settledFindings(transition.findings),
      { kind: 'timelineFacts', facts: transition.timelineFacts },
    ],
  };
};

function roomDeclaration(context: ChronologyWalkContext, room: CanonicalAuthoredRoom | undefined) {
  return room === undefined
    ? undefined
    : routeRoomDeclaration(context.catalog.rooms.byKey[room.gameName], room.origin.routeKey);
}

function acquisitionEmissions(
  transition: ReturnType<typeof applyAcquisitionPointReachedTransition>,
  room: CanonicalAuthoredRoom | undefined,
): readonly ChronologyEmission[] {
  return [
    settledFindings(transition.findings),
    { kind: 'generatedPickupPlacements', placements: transition.generatedPickupPlacements },
    { kind: 'producerFrontiers', frontiers: transition.producerFrontiers },
    { kind: 'acquisitionRoleFrontiers', frontiers: transition.roleFrontiers },
    ...(room === undefined
      ? []
      : [
          {
            kind: 'traitChildSettlements' as const,
            checkpoints: transition.traitChildSettlements,
            occurrenceOwner: room.origin,
          },
        ]),
  ];
}

const hermesShrineDeliveriesScheduled: ChronologySeamHandler<'hermesShrineDeliveriesScheduled'> = (
  context,
  state,
  event,
) => {
  const room = authoredRoom(context, event.origin);
  const transition = applyAcquisitionPointReachedTransition({
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    room,
    declaration: roomDeclaration(context, room),
    roomView: context.views.get(semanticAddressKey(event.origin)),
    sourceBranch: reachedBranch(state),
    authoredSeaStarDuplicateSiteKeys: Object.freeze([...context.authoredSeaStarDuplicateSiteKeys]),
  });
  return {
    state: withBranch(state, transition.branch),
    emissions: acquisitionEmissions(transition, room),
  };
};

const hermesShrinePurchaseReached: ChronologySeamHandler<'hermesShrinePurchaseReached'> = (
  context,
  received,
  event,
) => {
  const state = withHermesShrinePurchasePrice(context, received, event);
  const transition = applyHermesShrinePurchaseReachedTransition({
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    room: authoredRoom(context, event.origin),
    branch: state.branch,
    realized: state.hermesShrineTravelDealRefills.get(semanticAddressKey(event.origin)),
  });
  return {
    state: withBranch(state, transition.branch),
    emissions: [settledFindings(transition.findings)],
  };
};

const hermesShrineRushReached: ChronologySeamHandler<'hermesShrineRushReached'> = (
  context,
  received,
  event,
) => {
  const state = withHermesShrineRushPrice(context, received, event);
  const room = authoredRoom(context, event.origin);
  const key = semanticAddressKey(event.origin);
  const transition = applyHermesShrineRushReachedTransition({
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    room,
    declaration: roomDeclaration(context, room),
    roomView: context.views.get(key),
    branch: state.branch,
    realized: state.hermesShrineTravelDealRefills.get(key),
  });
  const refills = transition.travelDealRefill;
  return {
    state:
      refills === undefined
        ? withBranch(state, transition.branch)
        : Object.freeze({
            ...state,
            branch: transition.branch,
            hermesShrineTravelDealRefills: withKeyed(
              state.hermesShrineTravelDealRefills,
              key,
              refills,
            ),
          }),
    emissions: [
      settledFindings(transition.findings),
      { kind: 'timelineFacts', facts: transition.timelineFacts },
    ],
  };
};

const acquisitionPointReached: ChronologySeamHandler<'acquisitionPointReached'> = (
  context,
  received,
  event,
) => {
  const state = withAcquisitionPointPrice(context, received, event);
  const room = authoredRoom(context, event.origin);
  const emissions: ChronologyEmission[] = [];
  const sale = room === undefined ? undefined : parsePurgingPoolSalePoint(event.point);
  if (room !== undefined && sale !== undefined) {
    const poolRow = room.roomActionRoster.rows.find(
      (row) => !row.stale && row.rank !== null && row.key === roomActionKey(sale),
    );
    if (poolRow !== undefined)
      emissions.push({
        kind: 'timelineFacts',
        facts: { nodes: [{ owner: poolRow.owner, included: true }] },
      });
    const settled = purgingPoolSale(context, state, event, sale);
    emissions.push(settledFindings(settled.findings));
    const transition = applyAcquisitionPointReachedTransition({
      catalog: context.catalog,
      snapshot: context.snapshot,
      event,
      room,
      declaration: roomDeclaration(context, room),
      roomView: context.views.get(semanticAddressKey(event.origin)),
      sourceBranch: reachedBranch(state),
      authoredSeaStarDuplicateSiteKeys: Object.freeze([
        ...context.authoredSeaStarDuplicateSiteKeys,
      ]),
      ...(settled.sold === undefined ? {} : { purgingPoolSale: settled.sold }),
    });
    emissions.push(...acquisitionEmissions(transition, room));
    const sold =
      settled.sold === undefined ? state : withPoolSaleGold(context, state, event, settled.sold);
    return {
      state: Object.freeze({
        ...sold,
        branch: transition.branch,
        featureRolls: settled.featureRolls,
      }),
      emissions,
    };
  }
  const derivedSite =
    event.siteKey === undefined || room === undefined
      ? undefined
      : room.acquisitionSites[event.siteKey]?.address;
  const derivedFrontier =
    derivedSite === undefined || event.entryKey === undefined
      ? undefined
      : context.accumulated.derivedAcquisitionEntryFrontier(
          semanticAddressKey(createAcquisitionEntryAddress(derivedSite, event.entryKey)),
        );
  const derivedCapability = attestDerivedAcquisitionEntryCandidateCapability(derivedFrontier);
  // A Sea Star copy is judged at its own row from its settled source's role frontier.
  const seaStarDuplicate =
    event.siteKey === undefined ? undefined : parseSeaStarDuplicateSiteKey(event.siteKey);
  const seaStarSource =
    seaStarDuplicate === undefined || room === undefined
      ? undefined
      : canonicalArtificerSource(room, seaStarDuplicate.sourceKey);
  const seaStarSourceFrontier =
    seaStarDuplicate === undefined || seaStarSource === undefined
      ? undefined
      : context.accumulated.acquisitionRoleFrontier(
          semanticAddressKey(
            createAcquisitionRoleAddress(seaStarSource.owner, seaStarDuplicate.acquisitionRole),
          ),
        );
  const transition = applyAcquisitionPointReachedTransition({
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    room,
    declaration: roomDeclaration(context, room),
    roomView: context.views.get(semanticAddressKey(event.origin)),
    sourceBranch: reachedBranch(state),
    authoredSeaStarDuplicateSiteKeys: Object.freeze([...context.authoredSeaStarDuplicateSiteKeys]),
    ...(derivedFrontier === undefined ? {} : { derivedAcquisitionEntryFrontier: derivedFrontier }),
    // A delivery or clocked drop is timed against its room's walk.
    ...(event.siteKey === HERMES_SHRINE_DELIVERY_SITE_KEY ||
    (event.entryKey !== undefined &&
      parseClockedTraitGeneratedPickupEntryKey(event.entryKey) !== undefined)
      ? {
          roomEvents: context.history.events.filter(
            (candidate) =>
              'origin' in candidate &&
              semanticAddressKey(candidate.origin) === semanticAddressKey(event.origin),
          ),
        }
      : {}),
    ...(derivedCapability === undefined
      ? {}
      : { derivedAcquisitionEntryCapability: derivedCapability }),
    ...(seaStarSourceFrontier === undefined ? {} : { seaStarSourceFrontier }),
  });
  emissions.push(...acquisitionEmissions(transition, room));
  let haltBefore: number | undefined;
  if (transition.authoredSiteSettlement !== undefined && room !== undefined) {
    const site = echoDuplicateAtDeadline(
      context,
      room,
      event.sequence,
      siteSettlementEmissions(transition.authoredSiteSettlement, room.origin),
    );
    emissions.push(...site.emissions);
    haltBefore = site.haltBefore;
  }
  return {
    state: Object.freeze({
      ...withBranch(state, transition.branch),
      ...haltingBefore(state, haltBefore),
    }),
    emissions,
  };
};

/**
 * Gold Gold Gold's duplicate left unplaced lies in the Shop from the purchase that spawns it,
 * whether or not an earlier placement left its entry, and is collected in that purchase's
 * window; its placement finding stands at its deadline, where the walk stops, and is withheld
 * while the walk does not reach it.
 */
function echoDuplicateAtDeadline(
  context: ChronologyWalkContext,
  room: CanonicalAuthoredRoom,
  sequence: number,
  emissions: readonly ChronologyEmission[],
): { readonly emissions: readonly ChronologyEmission[]; readonly haltBefore?: number } {
  const placement = (finding: { readonly code: string }) =>
    finding.code === 'echoGoldPickupPlacementRequired';
  const purchase = room.roomActionRoster.rows.find(
    (candidate) =>
      !candidate.stale &&
      candidate.rank !== null &&
      (candidate.reference.kind === 'interactShopOffer' ||
        (candidate.reference.kind === 'interactAcquisitionEntry' &&
          candidate.reference.siteKey === 'roomExit' &&
          candidate.reference.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY)),
  );
  if (
    purchase === undefined ||
    !emissions.some(
      (emission) =>
        emission.kind === 'findings' && emission.entries.some((entry) => placement(entry.finding)),
    )
  )
    return { emissions };
  const due = placementDeadline(context, room.origin, sequence, (graph, rows) => {
    // Rows opening later than the purchase close the pickup.
    const place = roomEventPlaces(graph);
    const opening = place(roomActionOpeningPoint(purchase.bounds));
    const index = rows.findIndex(
      (row) => !row.stale && place(roomActionOpeningPoint(row.bounds)) > opening,
    );
    return index < 0 ? undefined : index;
  });
  return {
    emissions: emissions.map((emission) =>
      emission.kind !== 'findings' || emission.rule !== 'add'
        ? emission
        : {
            ...emission,
            entries: emission.entries.flatMap((entry) =>
              !placement(entry.finding)
                ? [entry]
                : due === undefined
                  ? []
                  : [
                      {
                        ...entry,
                        finding: Object.freeze({
                          ...entry.finding,
                          evidence: Object.freeze({ ...entry.finding.evidence, ...due.deadline }),
                        }),
                        chronology: Object.freeze({
                          kind: 'history' as const,
                          sequence: due.sequence,
                          boundary: 'before' as const,
                        }),
                      },
                    ],
            ),
          },
    ),
    ...(due === undefined ? {} : { haltBefore: due.sequence }),
  };
}

/** A Ship room captures its Run State before each encounter starts. */
const encounterStarted: ChronologySeamHandler<'encounterStarted'> = (context, state, event) => {
  const sourceRoom = context.rooms.get(semanticAddressKey(event.origin));
  const room = sourceRoom?.kind === 'authored' ? sourceRoom : undefined;
  let runStateCheckpoint: ChronologySeamStep['runStateCheckpoint'];
  if (room !== undefined && roomOpensRewardWheels(room)) {
    const view = context.views
      .get(semanticAddressKey(event.origin))
      ?.encounterStarts.find((candidate) => candidate.phaseKey === event.phaseKey)?.before;
    if (view === undefined) {
      throw new BiomeRewardSimulationContractError(
        `${room.gameName} ${event.phaseKey} has no pre-encounter Run State view`,
      );
    }
    runStateCheckpoint = {
      against: 'received',
      owner: createRoomRunStateCheckpointAddress(room.origin, {
        kind: 'beforeEncounterStart',
        phaseKey: event.phaseKey,
      }),
      room,
      view,
    };
  }
  const figLeaf = applyEncounterStartedTransition(
    context.catalog,
    context.snapshot,
    event,
    room,
    state.branch,
  );
  return {
    state: Object.freeze({ ...state, branch: figLeaf.branch }),
    emissions: [
      { kind: 'figLeafPhaseCandidates', candidates: figLeaf.figLeafCandidates },
      lifecycleFindings(figLeaf.findings),
    ],
    ...(runStateCheckpoint === undefined ? {} : { runStateCheckpoint }),
  };
};

function fightOutcome(
  context: Parameters<ChronologySeamHandler<'encounterCompleted'>>[0],
  state: Parameters<ChronologySeamHandler<'encounterCompleted'>>[1],
  event: Extract<HistoryEvent, { readonly kind: 'encounterCompleted' }>,
) {
  const sourceRoom = context.rooms.get(semanticAddressKey(event.origin));
  const room = sourceRoom?.kind === 'authored' ? sourceRoom : undefined;
  const view = context.views.get(semanticAddressKey(event.origin));
  const encounterKey =
    view === undefined
      ? undefined
      : projectRoomEncounterRecords(view.entry, event.origin).find(
          (record) => record.slotKey === event.phaseKey,
        )?.encounterKey;
  if (room === undefined || encounterKey === undefined) return undefined;
  const gorgon = applyGorgonOutcomeTransition({
    catalog: context.catalog,
    event: { ...event, encounterKey },
    room,
    view,
    branch: state.branch,
    evaluationBlocked: state.gorgonEvaluationBlocked,
  });
  return Object.freeze({
    ...gorgon,
    findings: Object.freeze([
      ...gorgon.findings,
      ...unansweredEncounterOutcomeFindings({
        catalog: context.catalog,
        event,
        encounterKey,
        room,
      }),
    ]),
  });
}

/** Encounter completion and its cleanup-window Room Actions settle through one transition. */
const encounterSettled: ChronologySeamHandler<
  'bossDefeated' | 'encounterInteractionReached' | 'encounterCompleted'
> = (context, received, event) => {
  const room = context.rooms.get(semanticAddressKey(event.origin));
  // The Gorgon condition, a Nemesis bet and an Anomaly's capture are read at the
  // fight's outcome, its completion.
  const gorgon =
    event.kind !== 'encounterCompleted' ? undefined : fightOutcome(context, received, event);
  const state =
    gorgon === undefined
      ? received
      : Object.freeze({
          ...received,
          branch: gorgon.branch,
          eligibleGorgonPhases:
            gorgon.eligiblePhaseKey === undefined
              ? received.eligibleGorgonPhases
              : withMember(received.eligibleGorgonPhases, gorgon.eligiblePhaseKey, true),
        });
  const gorgonPhaseKey = `${semanticAddressKey(event.origin)}::${event.phaseKey}`;
  const gorgonCandidate =
    room?.kind === 'authored'
      ? context.accumulated.gorgonPhaseCandidate(
          semanticAddressKey(
            createEncounterPhaseAddress(
              createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
              { kind: 'occurrence', occurrenceId: room.occurrenceId },
              event.phaseKey,
            ),
          ),
        )
      : undefined;
  const transition = applyEncounterSettlementTransition({
    catalog: context.catalog,
    snapshot: context.snapshot,
    routePosition: context.routePosition,
    event,
    room,
    view: context.views.get(semanticAddressKey(event.origin)),
    branch: state.branch,
    enteredBiomeCount: context.enteredBiomeCount,
    fullRunBiomeCount: context.fullRunBiomeCount,
    authoredSeaStarDuplicateSiteKeys: context.authoredSeaStarDuplicateSiteKeys,
    gorgonEligible: state.eligibleGorgonPhases.has(gorgonPhaseKey),
    gorgonCandidate,
    gorgonPhaseBlocked: state.blockedGorgonPhases.has(gorgonPhaseKey),
    gorgonEvaluationBlocked: state.gorgonEvaluationBlocked,
  });
  return {
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      blockedGorgonPhases:
        transition.blockGorgonPhaseKey === undefined
          ? state.blockedGorgonPhases
          : withMember(state.blockedGorgonPhases, transition.blockGorgonPhaseKey, true),
      gorgonEvaluationBlocked: transition.gorgonEvaluationBlocked,
    }),
    emissions: [
      ...(gorgon?.candidate === undefined
        ? []
        : [
            {
              kind: 'gorgonPhaseCandidate' as const,
              key: gorgon.candidate.key,
              candidate: gorgon.candidate.value,
            },
          ]),
      lifecycleFindings(gorgon?.findings ?? []),
      settledFindings(transition.findings),
      { kind: 'acquisitionRoleFrontiers', frontiers: transition.roleFrontiers },
      {
        kind: 'traitOfferCandidateContacts',
        contacts: transition.traitOfferCandidateContacts,
      },
      ...transition.traitChildSettlements.map((settlement) => ({
        kind: 'traitChildSettlements' as const,
        checkpoints: Object.freeze([settlement.checkpoint]),
        occurrenceOwner: settlement.occurrenceOwner,
      })),
      ...(transition.judgmentCandidate === undefined
        ? []
        : [
            {
              kind: 'judgmentArcanaCandidate' as const,
              key: transition.judgmentCandidate.key,
              candidate: Object.freeze({
                activeArcanaKeys: transition.judgmentCandidate.activeArcanaKeys,
                activeArcana: transition.judgmentCandidate.activeArcana,
                inactiveArcanaKeys: transition.judgmentCandidate.inactiveArcanaKeys,
                requiredCount: transition.judgmentCandidate.requiredCount,
              }),
            },
          ]),
      ...(transition.figurineCandidate === undefined
        ? []
        : [
            {
              kind: 'figurineArcanaCandidate' as const,
              key: transition.figurineCandidate.key,
              candidate: Object.freeze({
                activeArcanaKeys: transition.figurineCandidate.activeArcanaKeys,
                activeArcana: transition.figurineCandidate.activeArcana,
                inactiveArcanaKeys: transition.figurineCandidate.inactiveArcanaKeys,
                requiredCount: transition.figurineCandidate.requiredCount,
                rarity: transition.figurineCandidate.rarity,
              }),
            },
          ]),
      ...(transition.nemesisAssessment === undefined
        ? []
        : [
            {
              kind: 'nemesisRandomEventAssessment' as const,
              key: transition.nemesisAssessment.key,
              assessment: transition.nemesisAssessment.value,
            },
          ]),
      { kind: 'bossArcanaOutcomes', outcomes: transition.bossArcanaOutcomes ?? [] },
      { kind: 'timelineFacts', facts: transition.timelineFacts },
    ],
  };
};

const roomCreated: ChronologySeamHandler<'roomCreated'> = (context, state, event) => {
  const { prepared } = context;
  const transition = applyRoomCreatedTransition({
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    rooms: prepared.rooms,
    views: prepared.views,
    targets: prepared.targets,
    hubTargetByOrigin: prepared.hubTargetByOrigin,
    additionalContinuations: prepared.additionalContinuations,
    expectedStores: state.expectedStores,
    hermesShrineAssessments: state.hermesShrineAssessments,
    batchesByParent: prepared.batchesByParent,
    ...('current' in context.history ? { historyCurrent: context.history.current } : {}),
    branch: state.branch,
    peers: state.peers,
    ...(state.pendingHubBoard === undefined ? {} : { pendingHubBoard: state.pendingHubBoard }),
    lifecycle: prepared.lifecycle,
    enteredBiomeCount: context.enteredBiomeCount,
    authoredSeaStarDuplicateSiteKeys: context.authoredSeaStarDuplicateSiteKeys,
  });
  const checkpoint = transition.hubRunStateCheckpoint;
  return {
    leadingEmissions: [
      mergedFindings(resourcePlacementFindingRegions(event, context.resourceFindings)),
      ...(transition.keepsakeSelectionCandidate === undefined
        ? []
        : [
            {
              kind: 'keepsakeSelectionCandidate' as const,
              key: transition.keepsakeSelectionCandidate.key,
              candidate: transition.keepsakeSelectionCandidate.candidate,
            },
          ]),
    ],
    ...(checkpoint === undefined
      ? {}
      : {
          runStateCheckpoint: {
            against: 'received' as const,
            owner: checkpoint.owner,
            room: checkpoint.source,
            view: checkpoint.view,
          },
        }),
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      peers: transition.peers,
      pendingHubBoard: transition.pendingHubBoard,
    }),
    emissions: [
      generationFindings(transition.findings),
      { kind: 'producerFrontiers', frontiers: transition.producerFrontiers },
    ],
  };
};

/**
 * A main room's phantom draw precedes its side doors in the same unlock, so it
 * joins their prior offers; a side room has no other door.
 */
const phantomExitCreated: ChronologySeamHandler<'phantomExitCreated'> = (context, state, event) => {
  const room = authoredRoom(context, event.origin);
  const transition = applyPhantomExitTransition({
    catalog: context.catalog,
    event,
    room,
    view: context.history.viewsBySequence[event.sequence - 1],
    branch: state.branch,
  });
  const opensSideDoors =
    room !== undefined &&
    context.catalog.rooms.byKey[room.gameName]?.phantomExit?.placeholderRoomSetKey === 'N';
  return {
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      peers: opensSideDoors ? transition.peers : state.peers,
    }),
    emissions: [
      generationFindings(transition.findings),
      { kind: 'producerFrontiers', frontiers: transition.producerFrontiers },
      { kind: 'phantomExitSettlement', settlement: transition.settlement },
    ],
  };
};

/** Publishes the complete Hub board generation once every Hub slot has a participant. */
function flushPendingHubBoard(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  sequence: number,
): { readonly state: ChronologyWalkState; readonly emissions: readonly ChronologyEmission[] } {
  const { pendingHubBoard } = state;
  const flushed = flushHubBoard(context.catalog, pendingHubBoard);
  if (flushed === undefined) return { state, emissions: [] };
  const { progression } = context.prepared.layout;
  const settled = flushed.branch;
  const branch =
    progression.kind === 'hub' &&
    pendingHubBoard !== undefined &&
    flushed.peers.length === pendingHubBoard.participants.length &&
    settled !== undefined
      ? Object.freeze({
          ...settled,
          state: addHubBoardRewardLookup(
            settled.state,
            progression.rewardLookup.key,
            flushed.peers.map((peer) => peer.offer.rewardType),
          ),
        })
      : settled;
  const hub = context.snapshot.decisions.find((decision) => decision.kind === 'hub');
  return {
    state: Object.freeze({
      ...state,
      branch,
      peers: flushed.peers,
      pendingHubBoard: undefined,
      rerollsFlagged:
        hub === undefined
          ? state.rerollsFlagged
          : flagRerolls(context, state, rerollFlagKey(semanticAddressKey(hub.origin))),
      // The first stay assigns the first draws.
      hubStay:
        hub === undefined
          ? state.hubStay
          : Object.freeze({ precedingVisitCount: 0, assigned: new Map() }),
    }),
    emissions: [
      generationFindings(flushed.findings),
      { kind: 'producerFrontiers', frontiers: flushed.producerFrontiers },
      // The board's doors show their rewards' Onion previews, as any door does.
      {
        kind: 'forfeitPreviews',
        previews:
          hub === undefined
            ? []
            : branch !== undefined
              ? forfeitPreviews(
                  context.catalog,
                  branch.state,
                  hub.board.targets.flatMap((target) => doorRewardSpawns(target.room)),
                  sequence,
                )
              : state.branch === undefined
                ? []
                : // A blank door stops the board as it draws; each door's Onion still reads Forfeit there.
                  forfeitPreviews(
                    context.catalog,
                    state.branch.state,
                    hub.board.targets.flatMap((target) => [
                      ...doorRewardSpawns(target.room).map(({ origin, forfeitEligible }) => ({
                        origin,
                        forfeitEligible,
                      })),
                      ...unsetDoorRewardOwners(target.room),
                    ]),
                    sequence,
                  ),
      },
    ],
  };
}

const targetGenerationCompleted: ChronologySeamHandler<'targetGenerationCompleted'> = (
  context,
  state,
  event,
) => {
  const flushed =
    event.origin.kind === 'hubSlot' &&
    state.pendingHubBoard?.participants.length === context.prepared.hubTargetByOrigin.size
      ? flushPendingHubBoard(context, state, event.sequence)
      : { state, emissions: [] };
  const current = flushed.state;
  const batch = current.batchTargetGeneration;
  const targetGeneration =
    event.origin.kind === 'target' && batch?.parentKey === semanticAddressKey(event.parentOrigin)
      ? batch.frontier
      : undefined;
  const transition = applyTargetGenerationCompletedTransition(event, targetGeneration);
  let branch = advanceReached(current.branch, event.sequence);
  // The game rebuilds its offered-reward set once, when the whole batch
  // has rooms and its exits unlock. The completed batch's own generated
  // offers are that set, so nothing reconstructs the rule here: the last
  // generated target simply publishes the peers this batch produced.
  //
  // Only ordinary exit batches publish. Hub slot and local visit slot
  // generations, the hub handoff batch and declaration-fixed room links
  // are deliberately excluded: the hub board has its own run-persistent
  // lookup with a different lifetime, and a fixed link reaches its target
  // without an offered door batch. Extra exits (Chaos gate, Zagreus
  // contract) are created at the parent's entry, so their offers are
  // already flushed from `peers` by this batch's outgoing checkpoint;
  // the game does count those doors, which is a recorded fidelity gap
  // rather than a behavior difference, since no such room offers a type
  // any inventory entry currently consults.
  if (
    event.origin.kind === 'target' &&
    targetGeneration !== undefined &&
    transition.nextTargetHistory === undefined &&
    targetGeneration.exitKeys.at(-1) === event.origin.exitKey
  ) {
    // Normalized once for the whole batch, which shares one offered set.
    const offeredRewardTypes = normalizeOfferedRewardTypes(
      current.peers.map((peer) => peer.offer.rewardType),
    );
    if (branch !== undefined)
      branch = Object.freeze({
        ...branch,
        state: publishOfferedRewardTypes(branch.state, offeredRewardTypes),
      });
  }
  return {
    leadingEmissions: flushed.emissions,
    ...(transition.nextTargetHistory === undefined
      ? {}
      : {
          targetHistoryCheckpoint: {
            origin: transition.nextTargetHistory,
            historySequence: event.sequence,
            branch: current.branch,
          },
        }),
    state: withBranch(current, branch),
    emissions: [],
  };
};

const outgoingGenerationCheckpoint: ChronologySeamHandler<'outgoingGenerationCheckpoint'> = (
  context,
  state,
  event,
) => {
  const { prepared, snapshot } = context;
  const ownerKey = semanticAddressKey(event.origin);
  const source = prepared.rooms.get(ownerKey);
  const frontierOwner =
    context.frontierSource === ownerKey &&
    snapshot.kind === 'biomePrefix' &&
    snapshot.frontier?.kind === 'exitDecision'
      ? snapshot.frontier.origin
      : undefined;
  const transition = applyOutgoingGenerationTransition({
    catalog: context.catalog,
    event,
    layout: prepared.layout,
    source,
    sourceViews: prepared.views.get(ownerKey),
    declaration:
      source === undefined
        ? undefined
        : routeRoomDeclaration(
            context.catalog.rooms.byKey[source.gameName],
            source.origin.routeKey,
          ),
    batch: prepared.batchesByParent.get(ownerKey),
    frontierOwner,
    emptyOutgoing: prepared.lifecycle.emptyOutgoingOwnerKeys.has(ownerKey),
    hubTakeover: context.hubTakeoverSources.has(ownerKey),
    hubRestoring: context.hubRestoringSources.has(ownerKey),
    branch: state.branch,
  });
  const checkpoint = transition.runStateCheckpoint;
  const generation = transition.targetGeneration;
  return {
    ...(checkpoint === undefined
      ? {}
      : {
          runStateCheckpoint: {
            against: 'received' as const,
            owner: checkpoint.owner,
            room: checkpoint.source,
            view: checkpoint.view,
          },
        }),
    ...(transition.targetHistoryCheckpoint === undefined
      ? {}
      : { targetHistoryCheckpoint: transition.targetHistoryCheckpoint }),
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      peers: transition.peers,
      // AssignRoomToExitDoor flags each door as the doors unlock.
      rerollsFlagged: flagRerolls(context, state, ownerKey),
      batchTargetGeneration: generation,
      expectedStores: new Map(
        transition.expectedStores.map((entry) => [entry.targetKey, entry.storeKey] as const),
      ),
    }),
    emissions: [
      { kind: 'storeSupport', entries: transition.storeSupportEntries },
      generationFindings(transition.findings),
      {
        kind: 'forfeitPreviews',
        previews:
          transition.branch === undefined
            ? []
            : forfeitPreviews(
                context.catalog,
                transition.branch.state,
                (prepared.batchesByParent.get(ownerKey)?.targets ?? []).flatMap((target) => [
                  ...doorRewardSpawns(target.room),
                  ...unsetDoorRewardOwners(target.room),
                ]),
                event.sequence,
              ),
      },
    ],
  };
};

/** The Hub's Run State on its one entry; a restored stay is not an entry. */
function hubEntryCheckpoint(
  context: ChronologyWalkContext,
  event: SeamEvent<'roomEntered'>,
): RunStateCheckpointRequest | undefined {
  if (event.origin.kind !== 'hubRoom') return undefined;
  const key = semanticAddressKey(event.origin);
  const room = context.rooms.get(key);
  const view = context.views.get(key)?.entry;
  if (room?.kind !== 'hub' || view === undefined)
    throw new BiomeRewardSimulationContractError(`${key} has no Hub-entry Run State view`);
  return { owner: createHubRunStateCheckpointAddress(event.origin), room, view };
}

/** Room entry captures its Run State after its features; a flushed delivery is due at its deadline. */
const roomEntered: ChronologySeamHandler<'roomEntered'> = (context, state, event) => {
  const room = authoredRoom(context, event.origin);
  const roomView = context.views.get(semanticAddressKey(event.origin));
  const findingChronology = rewardFindingChronologyForRoom(
    context.snapshot,
    event.origin as CanonicalAuthoredRoom['origin'],
    event.sequence,
    'localRoomLifecycle',
  );
  const layout = roomLayoutAtEntry(context, state, event, findingChronology);
  const layoutEmissions: ChronologyEmission[] = [
    ...(layout.settlement === undefined
      ? []
      : [{ kind: 'roomLayoutSettlement' as const, settlement: layout.settlement }]),
    lifecycleFindings(layout.findings),
  ];
  const roomDepartures =
    layout.departure === undefined
      ? state.roomDepartures
      : new Map(state.roomDepartures).set(semanticAddressKey(event.origin), layout.departure);
  // The room's start events spawn the pedestal before entry clears the map's offers.
  const pedestalDeclaration =
    room === undefined ? undefined : context.catalog.rooms.byKey[room.gameName];
  const pedestal = spawnInfernalContractPedestal({
    catalog: context.catalog,
    historySequence: event.sequence,
    room,
    declaration: pedestalDeclaration,
    branch: state.branch,
    facts: (branchState, shopNames) => {
      if (room === undefined || pedestalDeclaration === undefined || roomView === undefined)
        throw new BiomeRewardSimulationContractError('pedestal spawn has no authored room');
      return createBiomeRewardFacts({
        catalog: context.catalog,
        state: branchState,
        source: room,
        currentRoom: room,
        sourceDeclaration: pedestalDeclaration,
        view: roomView.preparation,
        currentRoomShopOptionNames: shopNames ?? new Set(),
        hubBoardLookups: 'consulted',
      });
    },
    findingChronology,
  });
  // An unauthored or impossible pedestal item blocks the Overview before entry.
  if (pedestal.branch === undefined && state.branch !== undefined)
    return {
      leadingEmissions: [
        ...layoutEmissions,
        generationFindings(pedestal.findings),
        { kind: 'producerFrontiers', frontiers: pedestal.producerFrontiers },
      ],
      state: withBranch(Object.freeze({ ...state, roomDepartures }), pedestal.branch),
      emissions: [],
    };
  const entered = applyRoomEnteredTransition(
    context.catalog,
    event,
    room,
    roomView,
    context.chaosGateSourceOccurrenceIds,
    context.ixionGeneratedChaosSourceOccurrenceIds,
    pedestal.branch,
    findingChronology,
    context.routePosition,
    Object.freeze({
      hermesShrine:
        room !== undefined && state.hermesShrineAssessments.has(semanticAddressKey(room.origin)),
      stygianWell:
        room !== undefined && state.stygianWellAssessments.has(semanticAddressKey(room.origin)),
    }),
  );
  const enteredBranch = entered.branch;
  // A flushed delivery is a required object that gates the exit.
  const flushed = deliveryPlacementAtDeadline(
    context,
    event.origin,
    event.sequence,
    entered.findings,
    entered.derivedAcquisitionEntryFrontiers,
  );
  const shrine = entered.hermesShrineAssessment;
  const well = entered.stygianWellAssessment;
  const checkpoint = entered.runStateCheckpoint ?? hubEntryCheckpoint(context, event);
  if (checkpoint !== undefined && checkpoint.view === undefined)
    throw new BiomeRewardSimulationContractError(
      `${checkpoint.room.gameName} has no room-entry Run State view`,
    );
  return {
    leadingEmissions: [
      ...layoutEmissions,
      mergedFindings(resourcePlacementFindingRegions(event, context.resourceFindings)),
      generationFindings(pedestal.findings),
      { kind: 'producerFrontiers', frontiers: pedestal.producerFrontiers },
      lifecycleFindings(flushed.findings),
      { kind: 'generatedPickupPlacements', placements: entered.generatedPickupPlacements },
      {
        kind: 'derivedAcquisitionEntryFrontiers',
        frontiers: entered.derivedAcquisitionEntryFrontiers,
      },
    ],
    state: Object.freeze({
      ...state,
      roomDepartures,
      branch: enteredBranch,
      ...haltingBefore(state, flushed.haltBefore),
      encounterEntryVowRanks:
        room === undefined || enteredBranch === undefined
          ? state.encounterEntryVowRanks
          : new Map(state.encounterEntryVowRanks).set(
              semanticAddressKey(event.origin),
              encounterEntryVowRanks(enteredBranch.state),
            ),
      enteredLockHosts:
        room === undefined || extraExitLockHost(context.catalog, room.gameName) === undefined
          ? state.enteredLockHosts
          : new Set(state.enteredLockHosts).add(semanticAddressKey(event.origin)),
      challengeSwitchAssessments:
        entered.challengeSwitchAssessment === undefined
          ? state.challengeSwitchAssessments
          : new Map(state.challengeSwitchAssessments).set(
              semanticAddressKey(entered.challengeSwitchAssessment.origin),
              entered.challengeSwitchAssessment.assessment,
            ),
      challengeSwitchEncounters:
        entered.challengeSwitchEncounter === undefined
          ? state.challengeSwitchEncounters
          : new Map(state.challengeSwitchEncounters).set(
              semanticAddressKey(entered.challengeSwitchEncounter.origin),
              entered.challengeSwitchEncounter.encounter,
            ),
      hermesShrineAssessments:
        shrine === undefined
          ? state.hermesShrineAssessments
          : new Map(state.hermesShrineAssessments).set(semanticAddressKey(shrine.origin), shrine),
      stygianWellAssessments:
        well === undefined
          ? state.stygianWellAssessments
          : new Map(state.stygianWellAssessments).set(
              semanticAddressKey(well.origin),
              Object.freeze({ ...well, actions: Object.freeze([]) }),
            ),
      purgingPoolAssessments:
        entered.purgingPoolAssessment === undefined
          ? state.purgingPoolAssessments
          : new Map(state.purgingPoolAssessments).set(
              semanticAddressKey(entered.purgingPoolAssessment.origin),
              entered.purgingPoolAssessment,
            ),
    }),
    ...(checkpoint?.view === undefined
      ? {}
      : {
          runStateCheckpoint: {
            against: 'next' as const,
            owner: checkpoint.owner,
            room: checkpoint.room,
            view: checkpoint.view,
          },
        }),
    emissions: [],
  };
};

/** The completion room a mid-biome start point names, when `room` is one. */
function midBiomeStartPoint(
  context: ChronologyWalkContext,
  room: CanonicalAuthoredRoom,
): MidBiomeStartPoint | undefined {
  const { catalog, routePosition } = context;
  if (room.gameName === routePosition.completion.prebossRoomGameName) return 'preboss';
  if (room.roomKind !== 'Boss') return undefined;
  const boss = resolveCompletionBoss(
    catalog,
    routePosition,
    context.routeLoadout.fearRanks.BossDifficultyShrineUpgrade ?? 0,
  );
  return room.gameName === boss.gameName ? 'boss' : undefined;
}

/**
 * A Preboss's or completion Boss's received state, after its predecessor's
 * departure and before its own preparation and entry, is a mid-biome start state.
 */
function roomStartState(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  room: CanonicalAuthoredRoom | undefined,
): readonly ChronologyEmission[] {
  if (room === undefined || state.branch === undefined) return [];
  const point = midBiomeStartPoint(context, room);
  if (point === undefined) return [];
  return [
    {
      kind: 'roomStartState',
      point,
      capture: Object.freeze({
        owner: room.origin,
        gameName: room.gameName,
        state: state.branch.state,
      }),
    },
  ];
}

const roomPrepared: ChronologySeamHandler<'roomPrepared'> = (context, state, event) => {
  const room = authoredRoom(context, event.origin);
  const transition = applyRoomPreparedTransition(
    context.catalog,
    context.snapshot,
    event,
    room,
    state.branch,
  );
  const branch = transition.branch;
  return {
    leadingEmissions: roomStartState(context, state, room),
    state: Object.freeze({
      ...state,
      branch,
      overviewEntry: Object.freeze({ roomKey: semanticAddressKey(event.origin), branch }),
    }),
    emissions: [
      lifecycleFindings(transition.findings),
      ...transition.nemesisCandidates.map((candidate) => ({
        kind: 'nemesisRandomEventCandidate' as const,
        key: semanticAddressKey(candidate.origin),
        candidate,
      })),
    ],
  };
};

const fountainUsed: ChronologySeamHandler<'fountainUsed'> = (context, state, event) => {
  const room = authoredRoom(context, event.origin);
  const owner = event.owner;
  const transition = applyFountainUsedTransition(
    context.catalog,
    event,
    owner.kind === 'hubFountain'
      ? context.snapshot.decisions.find(
          (decision): decision is CanonicalHubDecision =>
            decision.kind === 'hub' && decision.origin.hubKey === owner.hubKey,
        )?.fountain?.fountainRarityResult
      : room?.fountainRarityResult,
    state.branch,
    room,
    room === undefined
      ? undefined
      : state.purgingPoolAssessments.get(semanticAddressKey(room.origin)),
  );
  const pool = transition.purgingPoolRefresh;
  const entry = pool === undefined ? undefined : state.purgingPoolAssessments.get(pool.key);
  return {
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      purgingPoolAssessments:
        pool === undefined || entry === undefined
          ? state.purgingPoolAssessments
          : withKeyed(
              state.purgingPoolAssessments,
              pool.key,
              Object.freeze({
                ...entry,
                fountainJudged: true,
                ...(pool.refresh === undefined ? {} : { refresh: pool.refresh }),
              }),
            ),
    }),
    emissions: [
      { kind: 'timelineFacts', facts: transition.timelineFacts },
      ...(transition.candidate === undefined
        ? []
        : [
            {
              kind: 'fountainRarityCandidate' as const,
              key: transition.candidate.key,
              candidate: transition.candidate.value,
            },
          ]),
      ...(transition.settlement === undefined
        ? []
        : [{ kind: 'fountainRaritySettlement' as const, settlement: transition.settlement }]),
      lifecycleFindings(transition.findings),
    ],
  };
};

const offerPointMaterialized: ChronologySeamHandler<'offerPointMaterialized'> = (
  context,
  state,
  event,
) => {
  const roomKey = semanticAddressKey(event.origin);
  const transition = applyOfferPointMaterializedTransition({
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    rooms: context.rooms,
    views: context.views,
    lifecycle: context.prepared.lifecycle,
    branch: state.branch,
    routeLoadout: context.routeLoadout,
    authoredSeaStarDuplicateSiteKeys: context.authoredSeaStarDuplicateSiteKeys,
    shipLifecycleCandidateAlreadyPublished: state.shipLifecycleContexts.has(roomKey),
  });
  return {
    state: Object.freeze({
      ...state,
      branch: transition.branch,
      // A ship wheel's offers are flagged rerollable as they spawn.
      rerollsFlagged: flagRerolls(context, state, rerollFlagKey(roomKey, event.offerPoint)),
      shipLifecycleContexts:
        transition.shipLifecycleCandidate === undefined
          ? state.shipLifecycleContexts
          : withKeyed(state.shipLifecycleContexts, roomKey, transition.shipLifecycleCandidate),
    }),
    emissions: [
      generationFindings(transition.findings),
      { kind: 'producerFrontiers', frontiers: transition.producerFrontiers },
      { kind: 'forfeitPreviews', previews: transition.forfeitPreviews },
    ],
  };
};

/** A reached offer point and an advanced producer role settle through the same transition. */
const reachedOfferSettled: ChronologySeamHandler<'offerPointAcquired' | 'producerRoleAdvanced'> = (
  context,
  state,
  event,
) => {
  const settlement = applyReachedOfferSettlement({
    catalog: context.catalog,
    snapshot: context.snapshot,
    event,
    rooms: context.rooms,
    views: context.views,
    branch: state.branch,
    priorFindings: context.accumulated.findingEntries(),
    authoredSeaStarDuplicateSiteKeys: context.authoredSeaStarDuplicateSiteKeys,
  });
  return {
    state: withBranch(state, settlement.branch),
    emissions: [
      settledFindings(settlement.findings),
      { kind: 'acquisitionRoleFrontiers', frontiers: settlement.roleFrontiers },
      {
        kind: 'traitChildSettlements',
        checkpoints: settlement.traitChildSettlements,
        occurrenceOwner: settlement.traitChildOccurrenceOwner,
      },
    ],
  };
};

/** Events with no reward seam only advance the reached state to their sequence. */
const advanceOnly: ChronologySeamHandler<HistoryEvent['kind']> = (_context, state, event) => ({
  state: withBranch(state, advanceReached(state.branch, event.sequence)),
  emissions: [],
});

/**
 * A press fight's start and end settle nothing of the room's: no reward
 * spawns, no Fig Leaf, no outcome; the press row settles what it does.
 */
function unlessPressFight<K extends HistoryEvent['kind']>(
  handler: ChronologySeamHandler<K>,
): ChronologySeamHandler<K> {
  return (context, state, event) => {
    const room = authoredRoom(context, event.origin);
    return room !== undefined &&
      'phaseKey' in event &&
      pressFightOf(room.roomActionRoster.eventGraph, event.phaseKey) !== undefined
      ? advanceOnly(context, state, event)
      : handler(context, state, event);
  };
}

/** A seam's handler for events of kind `K`. */
interface ChronologySeam<K extends HistoryEvent['kind']> {
  step(
    context: ChronologyWalkContext,
    state: ChronologyWalkState,
    event: SeamEvent<K>,
  ): ChronologySeamStep;
}

/** Every history event kind and the seam that applies it. */
const chronologySeamTable: { readonly [K in HistoryEvent['kind']]: ChronologySeam<K> } =
  Object.freeze({
    biomeStarted: { step: advanceOnly },
    biomeCompleted: { step: advanceOnly },
    biomeCounterReset: { step: advanceOnly },
    roomCreated: { step: roomCreated },
    fieldsBatchOutcomeRecorded: { step: advanceOnly },
    clockworkBatchStateRecorded: { step: advanceOnly },
    clockworkGoalAcquired: { step: advanceOnly },
    clockworkNonGoalRewardSpawned: { step: advanceOnly },
    targetGenerationCompleted: { step: targetGenerationCompleted },
    emptyOutgoingGenerationCompleted: { step: advanceOnly },
    phantomExitCreated: { step: phantomExitCreated },
    roomRestored: { step: roomRestored },
    roomPrepared: { step: roomPrepared },
    offerPointMaterialized: { step: offerPointMaterialized },
    offerPointAcquired: { step: reachedOfferSettled },
    roomEntered: { step: roomEntered },
    fountainUsed: { step: fountainUsed },
    keepsakeRackUsed: { step: keepsakeRackUsed },
    erisInteracted: { step: erisInteracted },
    // The claim's pickups settle at their own actions; the press changes no state.
    challengeSwitchInteracted: { step: challengeSwitchInteracted },
    exitUnlocked: { step: exitUnlocked },
    rewardRerolled: { step: rewardRerolled },
    hubRewardRerolled: { step: hubRewardRerolled },
    requiredObjectSpawned: { step: advanceOnly },
    encounterRecorded: { step: advanceOnly },
    encounterStarted: { step: unlessPressFight(encounterStarted) },
    encounterDepthAdvanced: { step: advanceOnly },
    encounterCompleted: { step: unlessPressFight(encounterSettled) },
    encounterEndEffectsApplied: { step: encounterEndEffectsApplied },
    bossDefeated: { step: encounterSettled },
    encounterInteractionReached: { step: encounterSettled },
    requiredObjectCompleted: { step: advanceOnly },
    producerPointReached: { step: advanceOnly },
    producerRoleAdvanced: { step: reachedOfferSettled },
    doorsOpened: { step: advanceOnly },
    outgoingGenerationCheckpoint: { step: outgoingGenerationCheckpoint },
    hermesShrineDeliveriesScheduled: { step: hermesShrineDeliveriesScheduled },
    hermesShrinePurchaseReached: { step: hermesShrinePurchaseReached },
    hermesShrineRushReached: { step: hermesShrineRushReached },
    acquisitionPointReached: { step: acquisitionPointReached },
    wellPurchase: { step: wellPurchase },
    featureRerolled: { step: featureRerolled },
    roomCommitted: { step: advanceOnly },
    roomCountersAdvanced: { step: advanceOnly },
    enteredRewardStoreRecorded: { step: advanceOnly },
    roomExited: { step: roomExited },
    roomDeparted: { step: roomDeparted },
  });

/** Brings the reached state to the history view at this sequence. */
function reachHistorySequence(
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  sequence: number,
): ChronologyWalkState {
  const view = context.history.viewsBySequence[sequence];
  if (view === undefined) {
    throw new BiomeRewardSimulationContractError(`No history view for event ${sequence}`);
  }
  const { branch } = state;
  return branch === undefined
    ? state
    : withBranch(
        state,
        Object.freeze({
          ...branch,
          state: reachSimulationHistory(branch.state, context.routePosition, view),
        }),
      );
}

/** Applies one seam step in its fixed order. */
export function applySeamStep(
  context: ChronologyWalkContext,
  accumulator: ChronologyAccumulator,
  received: ChronologyWalkState,
  step: ChronologySeamStep,
): ChronologyWalkState {
  if (step.leadingEmissions !== undefined) accumulator.mergeEmissions(step.leadingEmissions);
  const checkpoint = step.runStateCheckpoint;
  if (checkpoint?.against === 'received')
    captureRunState(context, received, accumulator, checkpoint);
  const target = step.targetHistoryCheckpoint;
  if (target !== undefined)
    accumulator.mergeEmissions(
      targetSlotHistory(context, target.origin, target.historySequence, target.branch),
    );
  if (checkpoint?.against === 'next') captureRunState(context, step.state, accumulator, checkpoint);
  accumulator.mergeEmissions(step.emissions);
  return step.state;
}

/** Applies one history event's seam, then reaches the event's history view. */
export function walkHistoryEvent(
  context: ChronologyWalkContext,
  accumulator: ChronologyAccumulator,
  state: ChronologyWalkState,
  event: HistoryEvent,
): ChronologyWalkState {
  // The table pairs each kind with its own handler; the union call is sound.
  const entry = chronologySeamTable[event.kind] as ChronologySeam<HistoryEvent['kind']>;
  const next = applySeamStep(context, accumulator, state, entry.step(context, state, event));
  const reached = captureRoomActionPoints(
    context,
    state,
    reachHistorySequence(context, next, event.sequence),
    event,
  );
  if (reached.branch !== undefined)
    accumulator.mergeEmissions([
      {
        kind: 'rerollPool',
        point: Object.freeze({
          historySequence: event.sequence,
          remaining: reachedRerollPool(reached.branch),
        }),
      },
      ...captureRerollSurfaces(context, reached, event).map((capture) => ({
        kind: 'rerollSurface' as const,
        capture,
      })),
    ]);
  return reached;
}
