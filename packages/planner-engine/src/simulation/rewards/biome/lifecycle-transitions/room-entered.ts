import { roomOpensRewardWheels, roomRunsCages } from '../../../encounters/model';
import {
  settleRewardSpawn,
  spawnDueHermesDeliveries,
  spawnIncomingRewardAtEntry,
} from '../offer-lifecycle/spawned-trait-offers';
import { hermesShrineWithoutObject } from '../../../../authored-project/room-layout';
import { routePurgingPool, routeRoomShop } from '../../../../authored-project/route-profile';
import { assessPurgingPool } from '../../../commerce/purging-pool';
import type { PurgingPoolRoomAssessment } from '../chronology-walk';
import type { Catalog } from '../../../../catalog-schema';
import type { ResolvedRoutePosition } from '../../../../authored-project/route-context';
import {
  createAdditionalExitAddress,
  createBiomeAddress,
  createRoomFeatureAddress,
  createRoomRunStateCheckpointAddress,
  type OccurrenceAddress,
} from '../../../../authored-project/addresses';
import type {
  HistoryEvent,
  ProgressiveRoomHistoryViews,
  RoomOverviewHistoryViews,
} from '../../../history';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import { ownerRegion, type FindingChronology } from '../../../finding-regions';

import {
  assessStygianWell,
  assessStygianWellPlacement,
  priorThreeRoomShopPresence,
  type StygianWellEntryCandidateContext,
} from '../../../commerce/stygian-well';
import {
  assessHermesShrine,
  assessHermesShrinePlacement,
  priorTwoSurfaceShopPresence,
  type HermesShrineCandidateContext,
} from '../../../commerce/hermes-shrine';
import { createBiomeRewardFacts } from '../../facts';
import { mapReached, type RewardBranchState } from '../../branch-primitives';
import { advanceReachedBranch } from '../../branch-lifecycle';
import { rewardFinding } from '../../findings';
import { reachedOfferForOrigin } from '../../offer-generation';
import { advanceArcanaRoomEntry, encounterEntryVowRanks } from '../../../arcana-fear';
import { BiomeRewardSimulationContractError } from '../biome-contract';
import type { LifecycleFinding } from './types';
import { dueHermesShrineDeliveryFrontier } from './hermes-shrine-delivery';
import { erisSpawnFindings } from './eris-interacted';
import {
  assessChallengeSwitchEntry,
  challengeSwitchPlacementIssues,
  type ChallengeSwitchEntryAssessment,
} from '../../../commerce/challenge-switch';
import {
  prepareChallengeSwitchEncounter,
  type PreparedChallengeSwitchEncounter,
} from '../../../encounters/challenge-switch';
import { challengeSwitchHost } from '../../../../authored-project/acquisition/challenge-switch';
import { isDeliveryFlushHost } from '../../../../authored-project/hermes-shrine-delivery';
import type { DerivedAcquisitionEntryFrontier } from '../../acquisition/contracts';
import { clearOfferedRewardTypes } from '../../../state/offered-rewards';

export interface RoomEnteredTransition {
  readonly generatedPickupPlacements: readonly import('../../acquisition/contracts').GeneratedPickupPlacement[];
  readonly branch: RewardBranchState | undefined;
  readonly findings: readonly LifecycleFinding[];
  readonly derivedAcquisitionEntryFrontiers: readonly DerivedAcquisitionEntryFrontier[];
  readonly hermesShrineAssessment?: {
    readonly origin: OccurrenceAddress;
    readonly assessment: HermesShrineCandidateContext;
  };
  readonly stygianWellAssessment?: {
    readonly origin: OccurrenceAddress;
    readonly entry: StygianWellEntryCandidateContext;
  };
  /** The Pool's entry list, generated from the traits held on entry. */
  readonly purgingPoolAssessment?: PurgingPoolRoomAssessment;
  /** What native could place at a switch host's entry, observed switch or not. */
  readonly challengeSwitchAssessment?: {
    readonly origin: OccurrenceAddress;
    readonly assessment: ChallengeSwitchEntryAssessment;
  };
  /** The observed switch's encounter, generated at this entry. */
  readonly challengeSwitchEncounter?: {
    readonly origin: OccurrenceAddress;
    readonly encounter: PreparedChallengeSwitchEncounter;
  };
  readonly runStateCheckpoint?: {
    readonly owner: ReturnType<typeof createRoomRunStateCheckpointAddress>;
    readonly room: CanonicalAuthoredRoom;
    readonly view: ProgressiveRoomHistoryViews['entry'];
  };
}

export interface RoomEntryEffects {
  readonly branch: RewardBranchState | undefined;
  readonly findings: readonly LifecycleFinding[];
  readonly flushHost: boolean;
}

/**
 * The entry effects on the reached state that no Overview product decides:
 * map reset, the Fields cages' spawn, a Trial's two gods' spawn, a forced Chaos spark and the
 * delivery flush.
 */
export function applyRoomEntryEffects(
  catalog: Catalog,
  event: Extract<HistoryEvent, { readonly kind: 'roomEntered' }>,
  room: CanonicalAuthoredRoom | undefined,
  chaosGateSourceOccurrenceIds: ReadonlySet<string>,
  ixionGeneratedChaosSourceOccurrenceIds: ReadonlySet<string>,
  branch: RewardBranchState | undefined,
  findingChronology: FindingChronology,
  routePosition: ResolvedRoutePosition,
): RoomEntryEffects {
  // Entering a room initializes its map: the transition that offered the way
  // here stops being a fact before this room can generate anything of its own.
  // Room start also runs Arcana EnterRoom setup, counting The Centaur's cycle.
  let next = mapReached(advanceReachedBranch(branch, event.sequence), (entered) => {
    const cleared = clearOfferedRewardTypes(entered.state);
    const arcanaFear = advanceArcanaRoomEntry(catalog, cleared.arcanaFear);
    return Object.freeze({
      ...entered,
      state:
        arcanaFear === cleared.arcanaFear ? cleared : Object.freeze({ ...cleared, arcanaFear }),
    });
  });
  const findings: LifecycleFinding[] = [];
  // Fields cages spawn together on entry, in cage order (RoomLogic.lua:5683-5714).
  if (room !== undefined && roomRunsCages(room)) {
    for (const localReward of room.localRewards ?? []) {
      next = mapReached(next, (branch) => {
        const offer = reachedOfferForOrigin(branch, localReward.origin);
        return offer === undefined
          ? branch
          : settleRewardSpawn(
              catalog,
              branch,
              {
                origin: localReward.origin,
                offer,
                producerLifecycleKey: localReward.producerLifecycleKey,
                forfeitEligible: true,
              },
              event.sequence,
            );
      });
    }
  }
  // A reward taken before combat (a Trial's two gods) spawns on entry.
  if (room !== undefined)
    next = mapReached(next, (branch) =>
      spawnIncomingRewardAtEntry(catalog, room, branch, event.sequence),
    );
  if (room !== undefined) {
    const declaration = catalog.rooms.byKey[room.gameName];
    const chaosDeclaration = declaration?.additionalExits.find(
      (exit) => exit.kind === 'chaos' && exit.canHost,
    );
    const capable = chaosDeclaration !== undefined;
    const chaosGate = chaosGateSourceOccurrenceIds.has(room.occurrenceId);
    const ixionGeneratedChaos = ixionGeneratedChaosSourceOccurrenceIds.has(room.occurrenceId);
    const ixionPending = next !== undefined && next.state.stygianWell.sparkUses > 0;
    const forcedChaos = capable && ixionPending && chaosGate;
    if (capable && ixionPending && !chaosGate)
      findings.push(
        Object.freeze({
          finding: rewardFinding(
            'ixionChaosMissing',
            createAdditionalExitAddress(
              createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
              room.origin.occurrenceId,
              chaosDeclaration!.key,
            ),
            { gameName: room.gameName },
          ),
          region: ownerRegion(room.origin),
          chronology: findingChronology,
        }),
      );
    if (ixionGeneratedChaos && !ixionPending)
      findings.push(
        Object.freeze({
          finding: rewardFinding(
            'ixionChaosUnavailable',
            createAdditionalExitAddress(
              createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
              room.origin.occurrenceId,
              'chaos',
            ),
            { gameName: room.gameName },
          ),
          region: ownerRegion(room.origin),
          chronology: findingChronology,
        }),
      );
    if (forcedChaos)
      next = mapReached(next, (branch) =>
        Object.freeze({
          ...branch,
          state: Object.freeze({
            ...branch.state,
            stygianWell:
              branch.state.stygianWell.sparkUses === 0
                ? branch.state.stygianWell
                : Object.freeze({
                    ...branch.state.stygianWell,
                    sparkUses: branch.state.stygianWell.sparkUses - 1,
                  }),
          }),
        }),
      );
  }
  const declaration = room === undefined ? undefined : catalog.rooms.byKey[room.gameName];
  const flushHost =
    room?.origin.kind === 'occurrence' && isDeliveryFlushHost(declaration, routePosition);
  if (flushHost) {
    next = mapReached(next, (branch) =>
      Object.freeze({
        ...branch,
        state: Object.freeze({
          ...branch.state,
          pendingHermesShrineDeliveries: Object.freeze(
            Object.fromEntries(
              Object.entries(branch.state.pendingHermesShrineDeliveries).map(([key, delivery]) => [
                key,
                delivery.due === undefined
                  ? Object.freeze({
                      ...delivery,
                      remainingUses: 0,
                      due: Object.freeze({
                        host: room.origin,
                        cause: 'flush' as const,
                        historySequence: event.sequence,
                      }),
                    })
                  : delivery,
              ]),
            ),
          ),
        }),
      }),
    );
    // Expiring deliveries spawn their loot on entry.
    next = mapReached(next, (branch) =>
      spawnDueHermesDeliveries(catalog, room, branch, event.sequence),
    );
  }
  return Object.freeze({
    branch: next,
    findings: Object.freeze(findings),
    flushHost,
  });
}

export function applyRoomEnteredTransition(
  catalog: Catalog,
  event: Extract<HistoryEvent, { readonly kind: 'roomEntered' }>,
  room: CanonicalAuthoredRoom | undefined,
  roomView: RoomOverviewHistoryViews | undefined,
  chaosGateSourceOccurrenceIds: ReadonlySet<string>,
  ixionGeneratedChaosSourceOccurrenceIds: ReadonlySet<string>,
  branch: RewardBranchState | undefined,
  findingChronology: FindingChronology,
  routePosition: ResolvedRoutePosition,
  alreadyAssessed: {
    readonly hermesShrine: boolean;
    readonly stygianWell: boolean;
  },
): RoomEnteredTransition {
  const effects = applyRoomEntryEffects(
    catalog,
    event,
    room,
    chaosGateSourceOccurrenceIds,
    ixionGeneratedChaosSourceOccurrenceIds,
    branch,
    findingChronology,
    routePosition,
  );
  const findings: LifecycleFinding[] = [...effects.findings];
  const next = effects.branch;
  const flushHost = effects.flushHost;
  const dueDeliveries =
    flushHost && room?.origin.kind === 'occurrence'
      ? dueHermesShrineDeliveryFrontier(catalog, room, room.origin, next, event.sequence, undefined)
      : undefined;
  if (dueDeliveries !== undefined) findings.push(...dueDeliveries.findings);
  if (room !== undefined)
    findings.push(...erisSpawnFindings(catalog, room, next, findingChronology));
  let challengeSwitchAssessment: RoomEnteredTransition['challengeSwitchAssessment'];
  let challengeSwitchEncounter: RoomEnteredTransition['challengeSwitchEncounter'];
  const switchHost = room === undefined ? undefined : challengeSwitchHost(catalog, room.gameName);
  if (room !== undefined && next !== undefined && switchHost !== undefined) {
    const declaration = catalog.rooms.byKey[room.gameName];
    const entry = roomView?.entry;
    if (declaration === undefined || entry === undefined)
      throw new BiomeRewardSimulationContractError(`${room.gameName} has no switch entry frontier`);
    const assessment = assessChallengeSwitchEntry(
      catalog,
      {
        anchorCount: declaration.challengeSwitchAnchorCount ?? 0,
        minimumBiomeDepth: switchHost.minimumBiomeDepth,
      },
      {
        biomeDepthCache: entry.ledgers.counters.biomeDepthCache,
        appearances: entry.ledgers.roomAppearances,
        occupants: Object.freeze([
          ...(room.stygianWell === undefined ? [] : ['stygianWell' as const]),
          ...(room.purgingPool === undefined ? [] : ['purgingPool' as const]),
          // A Shrine without its object holds no anchor.
          ...(room.hermesShrine === undefined ||
          hermesShrineWithoutObject(catalog, room, room.origin.routeKey)
            ? []
            : ['hermesShrine' as const]),
        ]),
        requirements: createBiomeRewardFacts({
          catalog,
          state: next.state,
          source: room,
          currentRoom: room,
          sourceDeclaration: declaration,
          view: entry,
          hubBoardLookups: 'consulted',
        }).requirements,
      },
    );
    challengeSwitchAssessment = Object.freeze({ origin: room.origin, assessment });
    if (room.challengeSwitch !== undefined) {
      const owner = createRoomFeatureAddress(room.origin, { kind: 'challengeSwitch' });
      for (const issue of challengeSwitchPlacementIssues(catalog, assessment, room.challengeSwitch))
        findings.push(
          Object.freeze({
            finding: rewardFinding('challengeSwitchPlacementUnavailable', owner, issue),
            region: ownerRegion(room.origin),
            chronology: findingChronology,
          }),
        );
      // Native generates the switch's encounter here, with the entry's vow ranks.
      const encounter = prepareChallengeSwitchEncounter(
        catalog,
        room,
        routePosition,
        entry,
        encounterEntryVowRanks(next.state),
      );
      if (encounter === undefined)
        throw new BiomeRewardSimulationContractError(`${room.gameName} lost its switch encounter`);
      challengeSwitchEncounter = Object.freeze({ origin: room.origin, encounter });
      for (const { decisionKey, unsupported } of encounter.customizationIssues)
        findings.push(
          Object.freeze({
            finding: rewardFinding('challengeSwitchCustomizationUnavailable', owner, {
              decisionKey,
              ...unsupported,
            }),
            region: ownerRegion(room.origin),
            chronology: findingChronology,
          }),
        );
      for (const issue of encounter.elite?.issues ?? [])
        findings.push(
          Object.freeze({
            finding: rewardFinding('challengeSwitchEliteUnavailable', owner, issue),
            region: ownerRegion(room.origin),
            chronology: findingChronology,
          }),
        );
    }
  }
  if (room !== undefined && !roomOpensRewardWheels(room) && roomView?.entry === undefined)
    throw new BiomeRewardSimulationContractError(
      `${room.gameName} has no room-entry Run State view`,
    );
  const checkpoint =
    room !== undefined && !roomOpensRewardWheels(room)
      ? Object.freeze({
          owner: createRoomRunStateCheckpointAddress(room.origin, { kind: 'roomEntered' }),
          room,
          view: roomView!.entry,
        })
      : undefined;
  let hermesShrineAssessment: RoomEnteredTransition['hermesShrineAssessment'];
  let stygianWellAssessment: RoomEnteredTransition['stygianWellAssessment'];
  if (room !== undefined && !alreadyAssessed.hermesShrine) {
    const declaration = catalog.rooms.byKey[room.gameName];
    const entry = roomView?.entry;
    if (declaration === undefined || entry === undefined)
      throw new BiomeRewardSimulationContractError(`${room.gameName} has no Shrine entry frontier`);
    if (declaration.surfaceShop !== undefined || room.hermesShrine !== undefined) {
      const priorEnteredShrineFlags = priorTwoSurfaceShopPresence(entry.ledgers.roomAppearances);
      if (next === undefined)
        throw new BiomeRewardSimulationContractError(`${room.gameName} has no Shrine entry state`);
      const assessment: HermesShrineCandidateContext =
        room.hermesShrine === undefined
          ? Object.freeze({
              placement: assessHermesShrinePlacement(
                declaration,
                priorEnteredShrineFlags,
                entry.ledgers.counters.biomeDepthCache,
              ),
              inventory: undefined,
            })
          : Object.freeze({
              placement: assessHermesShrinePlacement(
                declaration,
                priorEnteredShrineFlags,
                entry.ledgers.counters.biomeDepthCache,
              ),
              inventory: assessHermesShrine(
                catalog,
                declaration,
                entry.ledgers.counters.biomeDepthCache,
                room.hermesShrine,
                createBiomeRewardFacts({
                  catalog,
                  state: next.state,
                  source: room,
                  currentRoom: room,
                  sourceDeclaration: declaration,
                  view: entry,
                  hubBoardLookups: 'consulted',
                }).requirements,
                priorEnteredShrineFlags,
              ),
            });
      hermesShrineAssessment = Object.freeze({ origin: room.origin, assessment });
      if (assessment.inventory === undefined && assessment.placement.forced) {
        for (const slotKey of ['first', 'secondLeft', 'secondRight'] as const)
          findings.push(
            Object.freeze({
              finding: rewardFinding(
                'hermesShrineInventoryMissing',
                createRoomFeatureAddress(room.origin, {
                  kind: 'hermesShrineOffer',
                  generationKey: `initial:${slotKey}`,
                }),
                { slotKey },
              ),
              region: ownerRegion(room.origin),
              chronology: findingChronology,
            }),
          );
      }
      if (assessment.inventory !== undefined && !assessment.placement.eligible)
        findings.push(
          Object.freeze({
            finding: rewardFinding(
              'hermesShrinePlacementUnavailable',
              createRoomFeatureAddress(room.origin, { kind: 'hermesShrinePresence' }),
              { priorShrineCount: assessment.placement.priorShrineCount },
            ),
            region: ownerRegion(room.origin),
            chronology: findingChronology,
          }),
        );
      for (const issue of assessment.inventory?.inventoryIssues ?? []) {
        const code =
          issue.kind === 'missing'
            ? 'hermesShrineInventoryMissing'
            : issue.kind === 'wrongGroup'
              ? 'hermesShrineInventoryWrongGroup'
              : issue.kind === 'duplicateSecondGroup'
                ? 'hermesShrineInventoryDuplicate'
                : 'hermesShrineInventoryRequirement';
        findings.push(
          Object.freeze({
            finding: rewardFinding(
              code,
              createRoomFeatureAddress(room.origin, {
                kind: 'hermesShrineOffer',
                generationKey: `initial:${issue.slotKey}`,
              }),
              { slotKey: issue.slotKey },
            ),
            region: ownerRegion(room.origin),
            chronology: findingChronology,
          }),
        );
      }
    }
  }
  if (room !== undefined && !alreadyAssessed.stygianWell) {
    const declaration = catalog.rooms.byKey[room.gameName];
    if (
      routeRoomShop(declaration, room.origin.routeKey) !== undefined ||
      room.stygianWell !== undefined
    ) {
      const entry = roomView?.entry;
      if (entry === undefined)
        throw new BiomeRewardSimulationContractError(`${room.gameName} has no Well entry frontier`);
      const priorEnteredWellFlags = priorThreeRoomShopPresence(entry.ledgers.roomAppearances);
      if (next === undefined)
        throw new BiomeRewardSimulationContractError(`${room.gameName} has no Well entry state`);
      const assessment: StygianWellEntryCandidateContext =
        room.stygianWell === undefined
          ? Object.freeze({
              placement: assessStygianWellPlacement(
                declaration,
                room.origin.routeKey,
                priorEnteredWellFlags,
                entry.ledgers.counters.biomeDepthCache,
              ),
            })
          : Object.freeze({
              placement: assessStygianWellPlacement(
                declaration,
                room.origin.routeKey,
                priorEnteredWellFlags,
                entry.ledgers.counters.biomeDepthCache,
              ),
              inventory: assessStygianWell(
                catalog,
                room.origin.routeKey,
                declaration,
                entry.ledgers.counters.biomeDepthCache,
                room.stygianWell,
                next.state.stygianWell,
                next.state.traitHistory,
                priorEnteredWellFlags,
              ),
            });
      stygianWellAssessment = Object.freeze({ origin: room.origin, entry: assessment });
      if (assessment.inventory !== undefined && !assessment.placement.eligible)
        findings.push(
          Object.freeze({
            finding: rewardFinding(
              'stygianWellPlacementUnavailable',
              createRoomFeatureAddress(room.origin, { kind: 'stygianWellPresence' }),
              { priorWellCount: assessment.placement.priorWellCount },
            ),
            region: ownerRegion(room.origin),
            chronology: findingChronology,
          }),
        );
      for (const issue of assessment.inventory?.issues ?? []) {
        const code =
          issue.kind === 'missing'
            ? 'stygianWellMissing'
            : issue.kind === 'duplicate'
              ? 'stygianWellDuplicate'
              : 'stygianWellWrongGroup';
        const origin = createRoomFeatureAddress(room.origin, {
          kind: 'stygianWellOffer',
          generationKey: issue.generationKey,
        });
        findings.push(
          Object.freeze({
            finding: rewardFinding(
              code,
              origin,
              issue.kind === 'duplicate'
                ? { reason: issue.kind, slotKey: issue.generationKey.slice('initial:'.length) }
                : { reason: issue.kind },
            ),
            region: ownerRegion(room.origin),
            chronology: findingChronology,
          }),
        );
      }
    }
  }
  let purgingPoolAssessment: PurgingPoolRoomAssessment | undefined;
  if (
    room?.purgingPool !== undefined &&
    next !== undefined &&
    routePurgingPool(catalog.rooms.byKey[room.gameName], room.origin.routeKey) !== undefined
  ) {
    const traits = next.state.traitHistory.equippedTraits;
    const assessment = assessPurgingPool(catalog, room.purgingPool, traits);
    for (const finding of assessment.findings)
      findings.push(
        Object.freeze({
          finding: rewardFinding(
            finding.code,
            createRoomFeatureAddress(room.origin, {
              kind: 'purgingPoolOffer',
              slotKey: finding.slotKey,
            }),
            { ...finding.evidence, slotKey: finding.slotKey },
          ),
          region: ownerRegion(room.origin),
          chronology: findingChronology,
        }),
      );
    purgingPoolAssessment = Object.freeze({
      origin: room.origin,
      assessment,
      entryRarities: Object.freeze(
        Object.fromEntries(
          Object.values(room.purgingPool.traitKeyBySlot).flatMap((traitKey) =>
            traitKey === null || traits[traitKey] === undefined
              ? []
              : [[traitKey, traits[traitKey]!.rarity]],
          ),
        ),
      ),
    });
  }
  return Object.freeze({
    branch: next,
    findings: Object.freeze(findings),
    ...(purgingPoolAssessment === undefined ? {} : { purgingPoolAssessment }),
    generatedPickupPlacements: dueDeliveries?.generatedPickupPlacements ?? Object.freeze([]),
    derivedAcquisitionEntryFrontiers: dueDeliveries?.frontiers ?? Object.freeze([]),
    ...(hermesShrineAssessment === undefined ? {} : { hermesShrineAssessment }),
    ...(stygianWellAssessment === undefined ? {} : { stygianWellAssessment }),
    ...(challengeSwitchAssessment === undefined ? {} : { challengeSwitchAssessment }),
    ...(challengeSwitchEncounter === undefined ? {} : { challengeSwitchEncounter }),
    ...(checkpoint === undefined ? {} : { runStateCheckpoint: checkpoint }),
  });
}
