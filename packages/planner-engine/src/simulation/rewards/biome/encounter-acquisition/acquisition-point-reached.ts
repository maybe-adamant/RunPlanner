import { roomRunsCages } from '../../../encounters/model';
import {
  hermesDeliveryPickupProperties,
  placedPickupProperties,
  producerDropProperties,
} from '../../../../authored-project/acquisition/pickup-properties';
import {
  assessReachedHermesDeliveryPlacement,
  assessReachedClockedPickupPlacement,
  type TimedPickupJudgment,
  type TimedPickupRoomWalk,
} from '../../acquisition/generated-pickup-placement';
import {
  createRoomActionAddress,
  createBiomeAddress,
} from '../../../../authored-project/addresses';
import { roomActionKey } from '../../../../authored-project/room-actions/state';
import { replaceSimulationTraitHistory } from '../../../state/transitions';
import type { Catalog, RoomDeclaration } from '../../../../catalog-schema';
import {
  createAcquisitionEntryAddress,
  createTraitOfferAddress,
  semanticAddressKey,
} from '../../../../authored-project/addresses';
import { parseArtificerReplacementEntryKey } from '../../../../authored-project/acquisition/artificer';
import {
  HERMES_SHRINE_DELIVERY_PRODUCER_KEY,
  hermesShrineDeliveryEntryKey,
  isSameRoomDelivery,
  parseHermesShrineDeliveryEntryKey,
} from '../../../../authored-project/hermes-shrine-delivery';
import { parseClockedTraitGeneratedPickupEntryKey } from '../../../../authored-project/acquisition/pickup-producers';
import { createUnresolvedPickupRewardState } from '../../../../authored-project/traits/state';
import type { AuthoredRewardState } from '../../../../authored-project/model';
import { traitOfferKeepsSpawnBuild } from '../../../state/pending-trait-offers';
import { roomTraitOfferBuild, type TraitOfferBuild } from '../../../traits/offer-build';
import type { ResolvedRewardOffer } from '../../../../reward-kernel';
import type { HistoryEvent, ProgressiveRoomHistoryViews } from '../../../history';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import { pendingHermesShrineDelivery } from './hermes-shrine-purchase';
import { foldTraitHistoryEvents } from '../../../traits';
import { ownerRegion, type FindingRegionEntry } from '../../../finding-regions';
import {
  canonicalArtificerReplacements,
  canonicalArtificerSource,
  canonicalPickupProperties,
} from '../reward-sources';
import {
  settleArtificerReplacementAcquisition,
  settleOwnedAcquisitionSite,
  settlePickupAcquisitionSite,
  withRoomStoredSourceProducts,
} from '../../acquisition/site-settlement';
import type {
  DerivedAcquisitionEntryFrontier,
  GeneratedPickupPlacement,
  AcquisitionRoleFrontier,
} from '../../acquisition/contracts';
import { BiomeRewardSimulationContractError } from '../biome-contract';
import type { RewardBranchState } from '../../branch-primitives';
import type { BiomeRewardSnapshot } from '../evaluation-contract';
import { rewardFindingChronologyForRoom } from '../finding-chronology';
import { createBiomeRewardFacts } from '../../facts';
import { addRewardFinding, mergeRewardFindingEmissions, rewardFinding } from '../../findings';
import type { AuthoredSiteSettlementResult } from '../generation/authored-site-settlement';
import { settleAuthoredAcquisitionSite } from '../generation/authored-site-settlement';
import { settleInfernalContractPedestalPickup } from './infernal-contract-pedestal-pickup';
import { INFERNAL_CONTRACT_PEDESTAL_SITE_KEY } from '../../../../authored-project/infernal-contract-pedestal';
import type { ReachedTraitChildCheckpoint } from '../../trait-settlement/coordinator';
import {
  staticallyExcludedCandidateResult,
  type RewardProducerOwnerAddress,
  type RewardProducerFrontier,
} from '../../producer-frontiers';
import type { HermesDeliveryDueContact, SimulationState } from '../../../state/model';

export interface AcquisitionPointReachedTransition {
  readonly generatedPickupPlacements: readonly GeneratedPickupPlacement[];
  readonly branch: RewardBranchState | undefined;
  readonly findings: readonly FindingRegionEntry[];
  readonly producerFrontiers: readonly RewardProducerFrontier[];
  readonly roleFrontiers: readonly AcquisitionRoleFrontier[];
  readonly traitChildSettlements: readonly ReachedTraitChildCheckpoint[];
  readonly authoredSiteSettlement: AuthoredSiteSettlementResult | undefined;
}

export interface AcquisitionPointReachedInputs {
  readonly catalog: Catalog;
  readonly snapshot: BiomeRewardSnapshot;
  readonly event: Extract<
    HistoryEvent,
    { readonly kind: 'acquisitionPointReached' | 'hermesShrineDeliveriesScheduled' }
  >;
  readonly room: CanonicalAuthoredRoom | undefined;
  readonly declaration: RoomDeclaration | undefined;
  readonly roomView: ProgressiveRoomHistoryViews | undefined;
  readonly sourceBranch: RewardBranchState;
  readonly authoredSeaStarDuplicateSiteKeys: readonly string[];
  /** A Pool sale's settled trait; absent when the sale has no effect. */
  readonly purgingPoolSale?: {
    readonly traitKey: string;
    readonly owner: import('../../../../authored-project/addresses').RoomActionAddress;
  };
  readonly derivedAcquisitionEntryFrontier?: DerivedAcquisitionEntryFrontier;
  /** The room's history events, which time a delivery or clocked-drop row. */
  readonly roomEvents?: readonly HistoryEvent[];
  readonly derivedAcquisitionEntryCapability?: import('../../acquisition/artifacts').DerivedAcquisitionEntryCandidateCapability;
  /** A Sea Star copy's settled source role, as its own row reached it. */
  readonly seaStarSourceFrontier?: AcquisitionRoleFrontier;
}

function transitionResult(input: {
  readonly generatedPickupPlacements?: readonly GeneratedPickupPlacement[];
  readonly branch: RewardBranchState | undefined;
  readonly findings: ReadonlyMap<string, FindingRegionEntry>;
  readonly producerFrontiers?: readonly RewardProducerFrontier[] | undefined;
  readonly roleFrontiers?: readonly AcquisitionRoleFrontier[] | undefined;
  readonly traitChildSettlements?: readonly ReachedTraitChildCheckpoint[] | undefined;
  readonly authoredSiteSettlement?: AuthoredSiteSettlementResult | undefined;
}): AcquisitionPointReachedTransition {
  return Object.freeze({
    generatedPickupPlacements: Object.freeze(input.generatedPickupPlacements ?? []),
    branch: input.branch,
    findings: Object.freeze([...input.findings.values()]),
    producerFrontiers: Object.freeze(input.producerFrontiers ?? []),
    roleFrontiers: Object.freeze(input.roleFrontiers ?? []),
    traitChildSettlements: Object.freeze(input.traitChildSettlements ?? []),
    authoredSiteSettlement: input.authoredSiteSettlement,
  });
}

/** Settles one reached acquisition action and returns all chronology publications explicitly. */
export function applyAcquisitionPointReachedTransition(
  inputs: AcquisitionPointReachedInputs,
): AcquisitionPointReachedTransition {
  const { catalog, snapshot, event, room, declaration, roomView } = inputs;
  if (room === undefined || declaration === undefined || roomView === undefined) {
    throw new BiomeRewardSimulationContractError('Shrine acquisitions have no authored room');
  }
  const findings = new Map<string, FindingRegionEntry>();
  const generatedPickupPlacements: GeneratedPickupPlacement[] = [];
  const publish = (input: Parameters<typeof transitionResult>[0]) =>
    transitionResult({ ...input, generatedPickupPlacements });
  // These are lower-level settlement inputs. The transition boundary itself
  // exposes only frozen arrays, so chronology cannot share a mutable collector.
  const authoredSeaStarDuplicateSiteKeys = new Set(inputs.authoredSeaStarDuplicateSiteKeys);
  const chronology = rewardFindingChronologyForRoom(
    snapshot,
    room.origin,
    event.sequence,
    'localRoomLifecycle',
  );
  const addFinding = (
    kind: Parameters<typeof rewardFinding>[0],
    origin: Parameters<typeof rewardFinding>[1],
    detail?: Parameters<typeof rewardFinding>[2],
  ) =>
    addRewardFinding(
      findings,
      rewardFinding(kind, origin, detail ?? {}),
      ownerRegion(origin),
      chronology,
    );
  const factsAt = (
    view: NonNullable<ProgressiveRoomHistoryViews['entry']>,
    state: SimulationState,
  ) =>
    createBiomeRewardFacts({
      catalog,
      state,
      source: room,
      currentRoom: room,
      sourceDeclaration: declaration,
      view,
      hubBoardLookups: 'consulted',
    });
  if (event.kind === 'hermesShrineDeliveriesScheduled') {
    const scheduled = Object.fromEntries(
      event.deliveries.map((delivery) =>
        pendingHermesShrineDelivery(
          room,
          delivery.generationKey,
          delivery.rewardType,
          delivery.delay,
        ),
      ),
    );
    const { sourceBranch } = inputs;
    return publish({
      branch: Object.freeze({
        ...sourceBranch,
        state: Object.freeze({
          ...sourceBranch.state,
          pendingHermesShrineDeliveries: Object.freeze({
            ...sourceBranch.state.pendingHermesShrineDeliveries,
            ...scheduled,
          }),
        }),
      }),
      findings,
    });
  }
  // A Shrine delivery's loot is built in its host room, so its spawn build reads
  // the room's rarity override. A countdown or flush delivery is then marked to
  // ignore it (TraitLogic.lua:1347), so any later build does not: a rebuild when
  // another screen closes, a rebuild at open after an invalidation, and a Mystery
  // Box's god built at unwrap. A rushed item is never marked.
  const deliveryOfferBuild = (
    due: HermesDeliveryDueContact,
    state: SimulationState,
    entry: import('../../../../authored-project/addresses').AcquisitionEntryAddress,
    reward: AuthoredRewardState | null,
  ): TraitOfferBuild => {
    const readsRoomOverride =
      // Guards the game's rule only: no Shrine-hosting room declares a rarity override.
      due.cause === 'rush' ||
      Object.keys(reward?.traitOffersByAcquisitionRole ?? {}).some((role) =>
        traitOfferKeepsSpawnBuild(state, createTraitOfferAddress(entry, role)),
      );
    return Object.freeze({
      room: room.offerFacts,
      source: Object.freeze({
        roomFactsRead: readsRoomOverride ? (['boonRarityOverride'] as const) : [],
      }),
    });
  };
  const hermesDeliveryProducerFrontier = (input: {
    readonly address: import('../../../../authored-project/addresses').AcquisitionEntryAddress;
    readonly rewardType: string;
    readonly beforeEntry: RewardBranchState | undefined;
    readonly acquisitionView: NonNullable<ProgressiveRoomHistoryViews['entry']>;
    readonly atomicRegion: string;
    readonly offerBuild: TraitOfferBuild;
  }): RewardProducerFrontier => {
    const addressKey = semanticAddressKey(input.address);
    return Object.freeze({
      generationPolicy: 'sequential' as const,
      generationHistorySequence: event.sequence,
      acquisitionHorizon: 'ownEnteredLifecycle' as const,
      owners: Object.freeze([input.address]),
      evaluateOffer: (owner: RewardProducerOwnerAddress, offer: ResolvedRewardOffer) => {
        if (semanticAddressKey(owner) !== addressKey)
          throw new BiomeRewardSimulationContractError(
            'Hermes delivery frontier received a foreign owner',
          );
        if (offer.rewardType !== input.rewardType)
          return staticallyExcludedCandidateResult({
            kind: 'rewardTypeFixed',
            rewardType: input.rewardType,
          });
        const candidateSettlement = settlePickupAcquisitionSite(catalog, input.beforeEntry, {
          siteOwner: room.origin,
          site: input.address.site,
          entries: Object.freeze({
            [input.address.entryKey]: createUnresolvedPickupRewardState(
              catalog,
              offer,
              HERMES_SHRINE_DELIVERY_PRODUCER_KEY,
              input.address.routeKey,
            ),
          }),
          order: Object.freeze([input.address.entryKey]),
          // A frontier probe has no materialized screen of its own.
          presentsMaterializedScreen: false,
          requiredEntryKeys: new Set([input.address.entryKey]),
          producerLifecycleKey: HERMES_SHRINE_DELIVERY_PRODUCER_KEY,
          entryProperties: hermesDeliveryPickupProperties,
          offerBuild: input.offerBuild,
          historySequence: event.sequence,
          atomicRegion: input.atomicRegion,
          facts: (state) => factsAt(input.acquisitionView, state),
          findingChronology: chronology,
          authoredSeaStarDuplicateSiteKeys,
          ...canonicalArtificerReplacements(room),
        });
        // A blocked trait child still reaches the delivery's acquisition.
        return Object.freeze({
          findings: Object.freeze(
            candidateSettlement.findingEmissions.map((entry) => entry.finding),
          ),
          supported:
            candidateSettlement.branch !== undefined ||
            (candidateSettlement.traitChildSettlements ?? []).length > 0,
        });
      },
    });
  };

  if (event.point === INFERNAL_CONTRACT_PEDESTAL_SITE_KEY) {
    const pickup = settleInfernalContractPedestalPickup({
      catalog,
      room,
      declaration,
      sourceBranch: inputs.sourceBranch,
      historySequence: event.sequence,
      facts: (state) =>
        factsAt(roomView.outgoingGeneration ?? roomView.preOutgoing ?? roomView.entry!, state),
      findingChronology: chronology,
      authoredSeaStarDuplicateSiteKeys,
    });
    return publish({
      branch: pickup.branch,
      findings,
      authoredSiteSettlement: Object.freeze({
        branch: pickup.branch,
        producerFrontiers: Object.freeze([]),
        emissions: pickup.emissions,
      }),
    });
  }
  if (event.point.startsWith('purgingPool:')) {
    const sale = inputs.purgingPoolSale;
    // A refused or invalid sale is its own finding; the sale has no effect.
    const { sourceBranch: branch } = inputs;
    if (sale === undefined) return publish({ branch, findings });
    return publish({
      branch: (() => {
        const before = branch.state.traitHistory;
        const traitHistory = foldTraitHistoryEvents(catalog, [
          ...before.events,
          Object.freeze({
            kind: 'traitRemoval' as const,
            owner: sale.owner,
            acquisitionRole: 'purgingPoolSale',
            sequence: event.sequence,
            acquisitionPoint: event.point,
            traitKey: sale.traitKey,
            match: 'currentTraitKey' as const,
          }),
        ]);
        return Object.freeze({
          ...branch,
          state: replaceSimulationTraitHistory(branch.state, traitHistory),
        });
      })(),
      findings,
    });
  }

  const localParts = event.point.startsWith('localReward:')
    ? event.point.slice('localReward:'.length).split(':')
    : undefined;
  if (roomRunsCages(room) && localParts !== undefined) {
    const [groupKey, slotKey] = localParts;
    const localReward =
      groupKey === 'cages'
        ? room.localRewards?.find((reward) => reward.slotKey === slotKey)
        : groupKey === 'optionalRewards'
          ? room.fieldsOptionalRewards?.find((reward) => reward.slotKey === slotKey)
          : undefined;
    const acquisitionView = roomView.acquisitionPoints?.find(
      (point) => point.point === event.point,
    )?.before;
    if (localReward === undefined || acquisitionView === undefined)
      throw new BiomeRewardSimulationContractError(
        `${room.gameName} has no Fields acquisition ${event.point}`,
      );
    const localActionOwner = room.roomActionRoster.rows.find(
      (candidate) =>
        candidate.rank !== null &&
        candidate.reference.kind === 'interactLocalReward' &&
        candidate.reference.groupKey === groupKey &&
        candidate.reference.slotKey === slotKey,
    )?.owner;
    const settled = settleOwnedAcquisitionSite(
      catalog,
      inputs.sourceBranch,
      {
        siteOwner: localReward.origin,
        pointKey: event.point,
        entryKey: localReward.slotKey,
        source: withRoomStoredSourceProducts(
          catalog,
          room,
          Object.freeze({
            ...localReward,
            properties: placedPickupProperties({ kind: 'drop' }),
            presentsMaterializedScreen: true,
            offerBuild: roomTraitOfferBuild(room.offerFacts),
          }),
        ),
        ...(localActionOwner === undefined ? {} : { timelineOwner: localActionOwner }),
        historySequence: event.sequence,
        deferArtificerReplacement: true,
        authoredSeaStarDuplicateSiteKeys,
      },
      (state) => factsAt(acquisitionView, state),
      undefined,
      chronology,
    );
    mergeRewardFindingEmissions(findings, settled.findingEmissions);
    return publish({
      branch: settled.branch,
      findings,
      roleFrontiers: settled.roleFrontiers,
      traitChildSettlements: settled.traitChildSettlements,
    });
  }

  if (event.siteKey !== undefined && event.entryKey !== undefined) {
    const site = room.acquisitionSites[event.siteKey];
    const retainedReference = room.roomActionRoster.rows.find(
      (row) =>
        row.rank !== null &&
        row.reference.kind === 'interactAcquisitionEntry' &&
        row.reference.siteKey === event.siteKey &&
        row.reference.entryKey === event.entryKey,
    )?.reference;
    const pickupReference =
      retainedReference?.kind === 'interactAcquisitionEntry' ? retainedReference : undefined;
    const walk: TimedPickupRoomWalk | undefined =
      inputs.roomEvents === undefined
        ? undefined
        : Object.freeze({
            catalog,
            declaration,
            graph: room.roomActionRoster.eventGraph,
            events: inputs.roomEvents,
          });
    // A row before its due spawn acquires nothing and carries the order finding.
    const misordered = (judgment: TimedPickupJudgment | undefined) => {
      const point = judgment?.beforeSpawn;
      if (pickupReference === undefined || point === undefined) return false;
      const origin = createRoomActionAddress(
        createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
        room.origin.occurrenceId,
        roomActionKey(pickupReference),
      );
      addRewardFinding(
        findings,
        Object.freeze({
          code: 'roomActionOrderUnavailable' as const,
          phase: 'encounterResolution' as const,
          origin,
          evidence: Object.freeze({ reason: 'beforeSpawn' as const, point }),
        }),
        ownerRegion(origin),
        chronology,
      );
      return true;
    };
    const clockedTraitPickup = parseClockedTraitGeneratedPickupEntryKey(event.entryKey);
    if (site !== undefined && clockedTraitPickup !== undefined) {
      const judgment =
        pickupReference === undefined
          ? undefined
          : assessReachedClockedPickupPlacement(
              room.origin,
              pickupReference,
              inputs.sourceBranch,
              inputs.derivedAcquisitionEntryFrontier,
              event.sequence,
              walk,
            );
      const placement = judgment?.placement;
      if (placement !== undefined) generatedPickupPlacements.push(placement);
      if (misordered(judgment)) return publish({ branch: inputs.sourceBranch, findings });
      const capability = inputs.derivedAcquisitionEntryCapability;
      const retained = site.entries[event.entryKey];
      const entry = createAcquisitionEntryAddress(site.address, event.entryKey);
      if (
        placement?.assessment.kind !== 'valid' ||
        capability?.kind !== 'clockedTraitPickup' ||
        capability.producerLifecycleKey === undefined ||
        capability.fixedReward === undefined ||
        retained === undefined ||
        retained === null ||
        JSON.stringify(retained.offer) !== JSON.stringify(capability.fixedReward.offer)
      ) {
        // Unassessed: the state matured the trait here, but no pickup frontier
        // was published at that maturity.
        addFinding('rewardSourceUnavailable', entry, {
          reason:
            placement?.assessment.kind === 'invalid'
              ? 'staleClockedTraitPickup'
              : placement?.assessment.kind === 'unassessed'
                ? 'clockedPickupMaturityUnpublished'
                : 'retainedSourceMismatch',
        });
        return publish({ branch: inputs.sourceBranch, findings });
      }
      const producerLifecycleKey = capability.producerLifecycleKey;
      const acquisitionView =
        roomView.acquisitionPoints?.find((point) => point.point === event.point)?.before ??
        roomView.preOutgoing ??
        roomView.entry;
      const actionOwner = room.roomActionRoster.rows.find(
        (candidate) =>
          candidate.rank !== null &&
          candidate.reference.kind === 'interactAcquisitionEntry' &&
          candidate.reference.siteKey === event.siteKey &&
          candidate.reference.entryKey === event.entryKey,
      )?.owner;
      const settled = settlePickupAcquisitionSite(catalog, inputs.sourceBranch, {
        siteOwner: room.origin,
        site: site.address,
        entries: Object.freeze({ [event.entryKey]: retained }),
        order: Object.freeze([event.entryKey]),
        ...(actionOwner === undefined ? {} : { timelineOwner: actionOwner }),
        requiredEntryKeys: new Set(),
        producerLifecycleKey,
        entryProperties: () =>
          producerDropProperties(catalog, producerLifecycleKey, retained.offer.rewardType),
        historySequence: event.sequence,
        facts: (state) => factsAt(acquisitionView, state),
        findingChronology: chronology,
        authoredSeaStarDuplicateSiteKeys,
        presentsMaterializedScreen: true,
        ...canonicalArtificerReplacements(room),
      });
      mergeRewardFindingEmissions(findings, settled.findingEmissions);
      return publish({
        branch: settled.branch,
        findings,
        roleFrontiers: settled.roleFrontiers,
        traitChildSettlements: settled.traitChildSettlements,
      });
    }
    const shrineDelivery =
      event.siteKey === 'hermesShrineDelivery'
        ? parseHermesShrineDeliveryEntryKey(event.entryKey)
        : undefined;
    if (site !== undefined && shrineDelivery !== undefined) {
      const judgment =
        pickupReference === undefined
          ? undefined
          : assessReachedHermesDeliveryPlacement(
              room.origin,
              pickupReference,
              inputs.sourceBranch,
              event.sequence,
              walk,
            );
      const placement = judgment?.placement;
      if (placement !== undefined) generatedPickupPlacements.push(placement);
      if (misordered(judgment)) return publish({ branch: inputs.sourceBranch, findings });
      const sourceOrigin = {
        kind: 'occurrence' as const,
        routeKey: shrineDelivery.routeKey,
        biomeKey: shrineDelivery.biomeKey,
        occurrenceId: shrineDelivery.sourceOccurrenceId,
      };
      const sourceKey = hermesShrineDeliveryEntryKey(sourceOrigin, shrineDelivery.generationKey);
      const due = inputs.sourceBranch.state.pendingHermesShrineDeliveries[sourceKey];
      const retained = site.entries[event.entryKey];
      const entry = createAcquisitionEntryAddress(site.address, event.entryKey);
      // The placement above found it due here and the row after its due spawn.
      if (
        placement?.assessment.kind !== 'valid' ||
        due?.due === undefined ||
        !isSameRoomDelivery(due.due.host, room.origin) ||
        retained === undefined ||
        (retained !== null && retained.offer.rewardType !== due.rewardType)
      ) {
        // The reached state assesses the placement valid or invalid.
        addFinding('rewardSourceUnavailable', entry, {
          reason:
            placement?.assessment.kind === 'invalid'
              ? placement.assessment.reason
              : 'retainedSourceMismatch',
        });
        return publish({ branch: inputs.sourceBranch, findings });
      }
      const acquisitionView =
        roomView.acquisitionPoints?.find((point) => point.point === event.point)?.before ??
        roomView.preOutgoing ??
        roomView.entry;
      const deliveryActionOwner = room.roomActionRoster.rows.find(
        (candidate) =>
          candidate.rank !== null &&
          candidate.reference.kind === 'interactAcquisitionEntry' &&
          candidate.reference.siteKey === event.siteKey &&
          candidate.reference.entryKey === event.entryKey,
      )?.owner;
      const offerBuild = deliveryOfferBuild(due.due, inputs.sourceBranch.state, entry, retained);
      const settled = settlePickupAcquisitionSite(catalog, inputs.sourceBranch, {
        siteOwner: room.origin,
        site: site.address,
        entries: Object.freeze({ [event.entryKey]: retained }),
        order: Object.freeze([event.entryKey]),
        ...(deliveryActionOwner === undefined ? {} : { timelineOwner: deliveryActionOwner }),
        requiredEntryKeys: new Set([event.entryKey]),
        producerLifecycleKey: HERMES_SHRINE_DELIVERY_PRODUCER_KEY,
        entryProperties: hermesDeliveryPickupProperties,
        offerBuild,
        historySequence: event.sequence,
        facts: (state) => factsAt(acquisitionView, state),
        findingChronology: chronology,
        authoredSeaStarDuplicateSiteKeys,
        presentsMaterializedScreen: false,
        ...canonicalArtificerReplacements(room),
      });
      mergeRewardFindingEmissions(findings, settled.findingEmissions);
      const settledEntryKey = semanticAddressKey(entry);
      const settledBranch = settled.branch;
      const branch = settledBranch === undefined ? undefined : deliver(settledBranch);
      function deliver(branch: RewardBranchState): RewardBranchState {
        const settledThisEntry = branch.events.some(
          (candidate) =>
            (candidate.kind === 'concreteAcquisition' ||
              candidate.kind === 'conversionToGold' ||
              candidate.kind === 'artificerConversion') &&
            candidate.settlement !== undefined &&
            semanticAddressKey(candidate.settlement.entry) === settledEntryKey,
        );
        if (!settledThisEntry) return branch;
        const { [sourceKey]: delivered, ...remaining } = branch.state.pendingHermesShrineDeliveries;
        void delivered;
        return Object.freeze({
          ...branch,
          state: Object.freeze({
            ...branch.state,
            pendingHermesShrineDeliveries: Object.freeze(remaining),
          }),
        });
      }
      return publish({
        branch,
        findings,
        producerFrontiers: Object.freeze([
          hermesDeliveryProducerFrontier({
            address: entry,
            rewardType: due.rewardType,
            beforeEntry: inputs.sourceBranch,
            acquisitionView,
            atomicRegion: ownerRegion(entry),
            offerBuild,
          }),
        ]),
        roleFrontiers: settled.roleFrontiers,
        traitChildSettlements: settled.traitChildSettlements,
      });
    }
    const parsed = parseArtificerReplacementEntryKey(event.entryKey);
    if (site !== undefined && parsed !== undefined) {
      const source = canonicalArtificerSource(room, parsed.sourceKey);
      const replacement = site.entries[event.entryKey];
      if (source === undefined || replacement === undefined)
        throw new BiomeRewardSimulationContractError(
          `${room.gameName} lost Artificer source for ${event.entryKey}`,
        );
      const acquisitionView =
        roomView.acquisitionPoints?.find((point) => point.point === event.point)?.before ??
        roomView.preOutgoing ??
        roomView.entry;
      const row = room.roomActionRoster.rows.find(
        (candidate) =>
          candidate.reference.kind === 'interactAcquisitionEntry' &&
          candidate.reference.siteKey === event.siteKey &&
          candidate.reference.entryKey === event.entryKey,
      );
      const settled = settleArtificerReplacementAcquisition(catalog, inputs.sourceBranch, {
        siteOwner: site.address.owner,
        pointKey: site.address.pointKey,
        sourceEntryKey: parsed.sourceKey,
        sourceOrigin: source.owner,
        sourceReward: source.reward,
        sourceProperties: canonicalPickupProperties(catalog, room, source.owner),
        replacement,
        acquisitionRole: parsed.acquisitionRole,
        participation: row?.participation === 'required' ? 'mandatory' : 'optional',
        ...(row?.owner === undefined ? {} : { timelineOwner: row.owner }),
        historySequence: event.sequence,
        facts: (state) => factsAt(acquisitionView, state),
        presentsMaterializedScreen: true,
        // The Gift spawns the replacement as new room loot (GiftLogic.lua:29).
        offerBuild: Object.freeze({
          room: room.offerFacts,
          source: Object.freeze({ roomFactsRead: ['boonRarityOverride'] as const }),
        }),
        findingChronology: chronology,
        authoredSeaStarDuplicateSiteKeys,
      });
      mergeRewardFindingEmissions(findings, settled.findingEmissions);
      return publish({
        branch: settled.branch,
        findings,
        roleFrontiers: settled.roleFrontiers,
        traitChildSettlements: settled.traitChildSettlements,
      });
    }
  }
  const currentRow = room.roomActionRoster.rows.find(
    (row) =>
      row.rank !== null &&
      event.point ===
        (row.reference.kind === 'interactShopOffer'
          ? `shopOffer:${row.reference.offerKey}`
          : row.reference.kind === 'interactAcquisitionEntry'
            ? `acquisitionEntry:${row.reference.siteKey}:${row.reference.entryKey}`
            : ''),
  );
  const onlyEntry =
    currentRow?.reference.kind === 'interactAcquisitionEntry'
      ? { siteKey: currentRow.reference.siteKey, entryKey: currentRow.reference.entryKey }
      : currentRow?.reference.kind === 'interactShopOffer'
        ? { siteKey: 'roomExit', entryKey: currentRow.reference.offerKey }
        : undefined;
  // Every remaining acquisition point is one reached Timeline row's own.
  if (onlyEntry === undefined || currentRow?.rank == null)
    throw new BiomeRewardSimulationContractError(
      `${room.gameName} reached ${event.point} without its Timeline row`,
    );
  const currentRank = currentRow.rank;
  const completeShopAfterOrder =
    room.entryState?.kind !== 'shop' ||
    !room.roomActionRoster.rows.some(
      (row) =>
        row.rank !== null &&
        row.rank > currentRank &&
        (row.reference.kind === 'interactShopOffer' ||
          (row.reference.kind === 'interactAcquisitionEntry' &&
            row.reference.siteKey === 'roomExit')),
    );
  const authoredSiteSettlement = settleAuthoredAcquisitionSite({
    catalog,
    snapshot,
    room,
    declaration,
    roomView,
    sourceBranch: inputs.sourceBranch,
    historySequence: event.sequence,
    authoredSeaStarDuplicateSiteKeys,
    onlyEntry,
    completeShopAfterOrder,
    ...(inputs.derivedAcquisitionEntryCapability === undefined
      ? {}
      : { derivedAcquisitionEntryCapability: inputs.derivedAcquisitionEntryCapability }),
    ...(inputs.seaStarSourceFrontier === undefined
      ? {}
      : { seaStarSourceFrontier: inputs.seaStarSourceFrontier }),
  });
  return publish({
    branch: authoredSiteSettlement.branch,
    findings,
    authoredSiteSettlement,
  });
}
