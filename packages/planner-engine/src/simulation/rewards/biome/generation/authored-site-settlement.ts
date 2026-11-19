import type { Catalog, RoomDeclaration } from '../../../../catalog-schema';
import {
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  semanticAddressKey,
  type SemanticAddress,
} from '../../../../authored-project/addresses';
import { roomActionKey } from '../../../../authored-project/room-actions/key';
import {
  acquisitionSiteStorageKey,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
} from '../../../../authored-project/acquisition/artificer';
import {
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  parseSeaStarDuplicateSiteKey,
  seaStarDuplicateUsesFreshObject,
} from '../../../../authored-project/acquisition/sea-star';
import {
  createUnresolvedAcquisitionRewardState,
  createUnresolvedPickupRewardState,
} from '../../../../authored-project/traits/state';
import type { ResolvedRewardOffer } from '../../../../reward-kernel';
import type { ProgressiveRoomHistoryViews } from '../../../history';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import { ownerRegion, type FindingRegionEntry } from '../../../finding-regions';
import { assessSeaStarDuplication } from '../../acquisition/conversions';
import {
  derivedPickupProperties,
  placedPickupProperties,
} from '../../../../authored-project/acquisition/pickup-properties';
import { settlePickupAcquisitionSite } from '../../acquisition/site-settlement';
import { settleShopAcquisitionSite } from '../../shop/settlement';
import { addRewardFinding, mergeRewardFindingEmissions, rewardFinding } from '../../findings';
import type { RewardBranchState } from '../../branch-primitives';
import {
  staticallyExcludedCandidateResult,
  type RewardProducerFrontier,
} from '../../producer-frontiers';
import { createBiomeRewardFacts } from '../../facts';
import { BiomeRewardSimulationContractError } from '../biome-contract';
import { canonicalArtificerSource } from '../reward-sources';
import { erisGiftDropped } from '../lifecycle-transitions/eris-interacted';
import { rewardFindingChronologyForRoom } from '../finding-chronology';
import {
  createAuthoredSiteSettlementEmissions,
  type AuthoredSiteSettlementEmissions,
} from './emissions';
import type { SimulationState } from '../../../state/model';

export interface AuthoredSiteSettlementResult {
  readonly branch: RewardBranchState | undefined;
  readonly producerFrontiers: readonly RewardProducerFrontier[];
  readonly emissions: AuthoredSiteSettlementEmissions;
}

export interface AuthoredSiteSettlementInputs {
  readonly catalog: Catalog;
  readonly snapshot: import('../evaluation-contract').BiomeRewardSnapshot;
  readonly room: CanonicalAuthoredRoom;
  readonly declaration: RoomDeclaration;
  readonly roomView: ProgressiveRoomHistoryViews;
  readonly sourceBranch: RewardBranchState | undefined;
  readonly historySequence: number;
  readonly authoredSeaStarDuplicateSiteKeys: ReadonlySet<string>;
  /** The one entry whose Timeline row the walk reached. */
  readonly onlyEntry: { readonly siteKey: string; readonly entryKey: string };
  /** Whether the Shop closes once this row settles: no later Shop row is ranked. */
  readonly completeShopAfterOrder: boolean;
  /** Exact spawned replay identity carried to its later pickup contact. */
  readonly derivedAcquisitionEntryCapability?: import('../../acquisition/artifacts').DerivedAcquisitionEntryCandidateCapability;
  /** A Sea Star copy's settled source role; absent when the walk never settled it. */
  readonly seaStarSourceFrontier?: import('../../acquisition/contracts').AcquisitionRoleFrontier;
}

function contractFail(detail: string): never {
  throw new BiomeRewardSimulationContractError(detail);
}

export function settleAuthoredAcquisitionSite(
  inputs: AuthoredSiteSettlementInputs,
): AuthoredSiteSettlementResult {
  const {
    catalog,
    snapshot,
    room,
    declaration,
    roomView,
    sourceBranch,
    historySequence,
    authoredSeaStarDuplicateSiteKeys,
    onlyEntry,
    completeShopAfterOrder,
    seaStarSourceFrontier,
  } = inputs;
  const targetFindings = new Map<string, FindingRegionEntry>();
  const acquisitionRoleFrontiers: import('../../acquisition/contracts').AcquisitionRoleFrontier[] =
    [];
  const derivedEntryFrontiers: import('../../acquisition/contracts').DerivedAcquisitionEntryFrontier[] =
    [];
  const traitChildSettlements: import('../../trait-settlement/coordinator').ReachedTraitChildCheckpoint[] =
    [];
  let timelineFacts: import('../../../timeline-facts').PlannerTimelineFacts | undefined;
  const producerFrontiers: RewardProducerFrontier[] = [];

  function settle(): RewardBranchState | undefined {
    if (Object.keys(room.acquisitionSites).length === 0 && room.entryState?.kind !== 'shop') {
      return sourceBranch;
    }
    const selectedSiteKey = onlyEntry.siteKey;
    const selectedSite = room.acquisitionSites[selectedSiteKey];
    const producer = room.pickupProducers?.find(
      (candidate) => candidate.siteKey === selectedSiteKey,
    );
    // A generated pickup's provider action owns its unpicked or auto-activated
    // roles; an explicit pickup action takes ownership when it is present.
    const sourceAction = producer?.sourceAction;
    const producerSourceOwner =
      sourceAction === undefined
        ? undefined
        : room.roomActionRoster.rows.find(
            (row) =>
              !row.stale &&
              row.rank !== null &&
              roomActionKey(row.reference) === roomActionKey(sourceAction),
          )?.owner;
    const timelineOwnerByEntryKey = Object.freeze(
      Object.fromEntries(
        producer === undefined
          ? room.roomActionRoster.rows.flatMap((row) =>
              !row.stale &&
              row.rank !== null &&
              row.reference.kind === 'interactAcquisitionEntry' &&
              row.reference.siteKey === selectedSiteKey
                ? [[row.reference.entryKey, row.owner] as const]
                : [],
            )
          : producer.pickups.flatMap((pickup) => {
              const pickupOwner = room.roomActionRoster.rows.find(
                (row) =>
                  !row.stale &&
                  row.rank !== null &&
                  row.reference.kind === 'interactAcquisitionEntry' &&
                  row.reference.siteKey === selectedSiteKey &&
                  row.reference.entryKey === pickup.key,
              )?.owner;
              const owner = pickupOwner ?? producerSourceOwner;
              return owner === undefined ? [] : [[pickup.key, owner] as const];
            }),
      ),
    );
    const seaStarDuplicate = parseSeaStarDuplicateSiteKey(selectedSiteKey);
    if (selectedSite !== undefined && seaStarDuplicate !== undefined) {
      const duplicateEntry = selectedSite.entries[SEA_STAR_DUPLICATE_ENTRY_KEY];
      if (duplicateEntry === undefined || duplicateEntry === null) return sourceBranch;
      const source = canonicalArtificerSource(room, seaStarDuplicate.sourceKey);
      if (source === undefined)
        throw new BiomeRewardSimulationContractError(
          `${room.gameName} lost Sea Star source for ${selectedSiteKey}`,
        );
      const sourceAddress = createAcquisitionRoleAddress(
        source.owner,
        seaStarDuplicate.acquisitionRole,
      );
      const sourceAddressKey = semanticAddressKey(sourceAddress);
      // A direct Shop offer is paid and therefore remains a repair-only
      // authored result. A free acquisition entry generated in a Shop uses
      // its own lifecycle and settles like any other free source.
      if (source.owner.kind === 'shopOffer') return sourceBranch;
      const duplicateUsesFreshObject = seaStarDuplicateUsesFreshObject(
        catalog,
        source.reward,
        seaStarDuplicate.acquisitionRole,
      );
      const producerLifecycleKey = duplicateUsesFreshObject
        ? 'RoomReward'
        : source.producerLifecycleKey;
      if (producerLifecycleKey === undefined)
        throw new BiomeRewardSimulationContractError(
          `${room.gameName} lost Sea Star producer lifecycle for ${selectedSiteKey}`,
        );
      const forfeitApplied =
        sourceBranch === undefined ||
        sourceBranch.events.some(
          (event) =>
            event.kind === 'rewardForfeited' &&
            semanticAddressKey(event.origin) === semanticAddressKey(source.owner) &&
            event.replacementRewardType === 'RoomRewardConsolationPrize',
        );
      const effectiveDuplicateEntry = forfeitApplied
        ? createUnresolvedPickupRewardState(
            catalog,
            { rewardType: 'RoomRewardConsolationPrize' },
            producerLifecycleKey,
            room.origin.routeKey,
          )
        : duplicateEntry;
      if (sourceBranch === undefined) return sourceBranch;
      if (
        seaStarSourceFrontier !== undefined &&
        semanticAddressKey(seaStarSourceFrontier.address) !== sourceAddressKey
      )
        contractFail(`${room.gameName} judged ${selectedSiteKey} from a foreign source role`);
      // The copy follows its source's row, but the game rolls Sea Star as the
      // source is used: judge it at the source's pre-acquisition state.
      const eligibility =
        seaStarSourceFrontier?.beforeRole === undefined
          ? undefined
          : assessSeaStarDuplication(
              catalog,
              seaStarSourceFrontier.beforeRole,
              seaStarSourceFrontier.source,
              {
                role: seaStarDuplicate.acquisitionRole,
                lifecyclePoint: seaStarSourceFrontier.lifecyclePoint,
              },
              seaStarSourceFrontier.realizedAcquisition,
            );
      if (eligibility?.supported !== true || seaStarSourceFrontier === undefined) {
        addRewardFinding(
          targetFindings,
          rewardFinding(
            'seaStarDuplicationUnavailable',
            sourceAddress,
            eligibility?.evidence ?? Object.freeze({ reason: 'sourceFrontierNotReached' }),
          ),
          ownerRegion(sourceAddress),
          rewardFindingChronologyForRoom(
            snapshot,
            room.origin,
            historySequence,
            'localRoomLifecycle',
          ),
        );
        return sourceBranch;
      }
      const pickupFacts = (state: SimulationState) =>
        createBiomeRewardFacts({
          catalog,
          state,
          source: room,
          currentRoom: room,
          sourceDeclaration: declaration,
          view: roomView.outgoingGeneration ?? roomView.preOutgoing ?? roomView.entry,
          hubBoardLookups: 'notConsulted',
        });
      const settled = settlePickupAcquisitionSite(catalog, sourceBranch, {
        siteOwner: room.origin,
        site: selectedSite.address,
        timelineOwnerByEntryKey,
        entries: Object.freeze({ [SEA_STAR_DUPLICATE_ENTRY_KEY]: effectiveDuplicateEntry }),
        order: Object.freeze([SEA_STAR_DUPLICATE_ENTRY_KEY]),
        producerLifecycleKey,
        producerByEntryKey: Object.freeze({
          [SEA_STAR_DUPLICATE_ENTRY_KEY]: Object.freeze({
            kind: 'seaStarDuplicate' as const,
            sourceOwner: source.owner,
            ...(timelineOwnerByEntryKey[seaStarDuplicate.sourceKey] === undefined
              ? {}
              : {
                  sourceTimelineOwner: timelineOwnerByEntryKey[seaStarDuplicate.sourceKey],
                }),
            sourceRole: seaStarDuplicate.acquisitionRole,
          }),
        }),
        requiredEntryKeys: new Set(
          forfeitApplied || duplicateUsesFreshObject ? [SEA_STAR_DUPLICATE_ENTRY_KEY] : [],
        ),
        // The copy carries its settled source's properties by the carry table.
        entryProperties: () =>
          derivedPickupProperties(
            duplicateUsesFreshObject ? 'seaStarFresh' : 'seaStarSameObject',
            seaStarSourceFrontier.source.properties,
          ),
        authoredSeaStarDuplicateSiteKeys,
        historySequence,
        findingChronology: rewardFindingChronologyForRoom(
          snapshot,
          room.origin,
          historySequence,
          'localRoomLifecycle',
        ),
        facts: pickupFacts,
        presentsMaterializedScreen: true,
      });
      mergeRewardFindingEmissions(targetFindings, settled.findingEmissions);
      acquisitionRoleFrontiers.push(...(settled.roleFrontiers ?? []));
      traitChildSettlements.push(...(settled.traitChildSettlements ?? []));
      return settled.branch;
    }
    // The Shop owns only its roomExit site (offers, Echo Gold, Travel Deal
    // refill); a trait-generated pickup in a Shop room is an ordinary pickup.
    const shopOwnsSite = room.entryState?.kind === 'shop' && selectedSiteKey === 'roomExit';
    if (!shopOwnsSite) {
      if (selectedSite === undefined) return sourceBranch;
      if (producer === undefined) return sourceBranch;
      const sourceWasNormallyAcquired = producer.sourceNormal;
      // A selected producer is structural authoring detail. Its pickup site
      // becomes live only for that exact normal participating acquisition;
      // Time Piece, Artificer, and an unpicked optional source do not create it.
      if (!sourceWasNormallyAcquired) return sourceBranch;
      if (
        producer.sourceAction?.kind === 'interactEris' &&
        producer.source.kind === 'roomAction' &&
        !erisGiftDropped(catalog, room, producer.source, sourceBranch)
      )
        return sourceBranch;
      // A Path of Stars claim needs the installed Hex tree `TalentLegal` implies;
      // without one no such switch spawned, and its Overview finding owns the repair.
      if (
        producer.sourceAction?.kind === 'interactChallengeSwitch' &&
        sourceBranch?.state.hexProgress.tree === undefined &&
        producer.pickups.some(
          (pickup) =>
            pickup.rewardType !== undefined &&
            catalog.rewards.acquisitions.byKey[pickup.rewardType]?.pathPointGrant !== undefined,
        )
      )
        return sourceBranch;
      const requiredEntryKeys = new Set(
        producer.pickups.filter((pickup) => pickup.required).map((pickup) => pickup.key),
      );
      const echoReplay = producer.traitKey === 'EchoLastReward';
      const replayEntryKey = echoReplay ? producer.pickups[0]?.key : undefined;
      const replayEntry =
        replayEntryKey === undefined ? undefined : selectedSite.entries[replayEntryKey];
      const agreedReplayFromHistory = echoReplay
        ? sourceBranch?.state.rewardHistory.lastRewardRecreation
        : undefined;
      const derivedReplayOffer =
        inputs.derivedAcquisitionEntryCapability?.kind === 'echoLastReward'
          ? inputs.derivedAcquisitionEntryCapability.fixedReward?.offer
          : undefined;
      const agreedReplay =
        derivedReplayOffer === undefined
          ? agreedReplayFromHistory
          : Object.freeze({ offer: derivedReplayOffer });
      // Selecting Echo with no last reward is the offer's own finding, so a reached replay has one.
      if (echoReplay && sourceBranch !== undefined && agreedReplay === undefined)
        contractFail(`${room.gameName} reached an Echo replay with no last reward`);
      const replayUnreached = echoReplay && agreedReplay === undefined;
      const retainedReplayMatches =
        agreedReplay !== undefined &&
        replayEntry !== undefined &&
        replayEntry !== null &&
        JSON.stringify(replayEntry.offer) === JSON.stringify(agreedReplay.offer);
      // Echo's source is fixed by settled history. A missing or stale authored
      // payload cannot change that source; its replacement starts unresolved.
      const effectiveReplayEntry =
        agreedReplay === undefined || retainedReplayMatches
          ? replayEntry
          : createUnresolvedAcquisitionRewardState(
              catalog,
              agreedReplay.offer,
              { kind: 'producerLifecycle', key: 'EchoLastReward' },
              room.origin.routeKey,
            );
      // Echo's replay is placed as one; every other producer pickup is a free drop.
      const pickupProperties = (entryKey: string) =>
        placedPickupProperties({
          kind: echoReplay && entryKey === replayEntryKey ? 'echoReplay' : 'drop',
        });
      const pickupFacts = (state: SimulationState) =>
        createBiomeRewardFacts({
          catalog,
          state,
          source: room,
          currentRoom: room,
          sourceDeclaration: declaration,
          view: roomView.outgoingGeneration ?? roomView.preOutgoing ?? roomView.entry,
          hubBoardLookups: 'notConsulted',
        });
      const findingChronology = rewardFindingChronologyForRoom(
        snapshot,
        room.origin,
        historySequence,
        'localRoomLifecycle',
      );
      if (echoReplay && replayEntryKey !== undefined && agreedReplay !== undefined) {
        const replayAddress = createAcquisitionEntryAddress(selectedSite.address, replayEntryKey);
        const fixedReward = createUnresolvedAcquisitionRewardState(
          catalog,
          agreedReplay.offer,
          { kind: 'producerLifecycle', key: 'EchoLastReward' },
          room.origin.routeKey,
        );
        if (sourceBranch !== undefined)
          derivedEntryFrontiers.push(
            Object.freeze({
              address: replayAddress,
              kind: 'echoLastReward' as const,
              rewardTypes: Object.freeze([agreedReplay.offer.rewardType]),
              fixedReward,
              retainedSourceMismatch:
                replayEntry !== undefined &&
                replayEntry !== null &&
                JSON.stringify(replayEntry.offer) !== JSON.stringify(agreedReplay.offer),
              beforeEntry: sourceBranch,
            }),
          );
      }
      const authoredPickupEntries = Object.freeze({
        [onlyEntry.entryKey]: selectedSite.entries[onlyEntry.entryKey] ?? null,
      });
      const pickupEntries =
        replayEntryKey === undefined || effectiveReplayEntry === undefined
          ? authoredPickupEntries
          : Object.freeze({ ...authoredPickupEntries, [replayEntryKey]: effectiveReplayEntry });
      const settled = settlePickupAcquisitionSite(catalog, sourceBranch, {
        siteOwner: room.origin,
        site: selectedSite.address,
        timelineOwnerByEntryKey,
        entries: pickupEntries,
        order: Object.freeze([onlyEntry.entryKey]),
        producerLifecycleKey: producer.producerLifecycleKey,
        ...(echoReplay && replayEntryKey !== undefined
          ? {
              createdNotGivenEntryKeys: new Set([replayEntryKey]),
              producerByEntryKey: Object.freeze({
                [replayEntryKey]: Object.freeze({
                  kind: 'echoLastReward' as const,
                  sourceOwner: producer.source,
                  sourceRole: 'self',
                }),
              }),
            }
          : {}),
        entryProperties: pickupProperties,
        authoredSeaStarDuplicateSiteKeys,
        requiredEntryKeys,
        historySequence,
        findingChronology,
        facts: pickupFacts,
        presentsMaterializedScreen: true,
        artificerReplacementFor(source, role) {
          const site = artificerAcquisitionSite(room.origin, source);
          return (
            room.acquisitionSites[acquisitionSiteStorageKey(site)]?.entries[
              artificerReplacementEntryKey(source, role)
            ] ?? null
          );
        },
        artificerReplacementSiteFor(source) {
          return artificerAcquisitionSite(room.origin, source);
        },
      });
      mergeRewardFindingEmissions(targetFindings, settled.findingEmissions);
      if (!replayUnreached) {
        acquisitionRoleFrontiers.push(...(settled.roleFrontiers ?? []));
        traitChildSettlements.push(...(settled.traitChildSettlements ?? []));
      }
      // Optional pickups use their action's history, not the producer's.
      for (const frontier of settled.pickupEntryFrontiers ?? []) {
        if (requiredEntryKeys.has(frontier.address.entryKey)) continue;
        const entryKey = semanticAddressKey(frontier.address);
        producerFrontiers.push(
          Object.freeze({
            generationPolicy: 'sequential',
            generationHistorySequence: historySequence,
            acquisitionHorizon: 'ownEnteredLifecycle',
            owners: Object.freeze([frontier.address]),
            evaluateOffer: (owner: SemanticAddress, offer: ResolvedRewardOffer) => {
              if (semanticAddressKey(owner) !== entryKey) {
                return contractFail('pickup reward frontier received a foreign owner');
              }
              // The producer fixes the object identity; its source is chosen
              // using the history at this exact acquisition frontier.
              const fixedRewardType = echoReplay
                ? agreedReplay?.offer.rewardType
                : (frontier.reward?.offer.rewardType ??
                  producer.pickups.find((pickup) => pickup.key === frontier.address.entryKey)
                    ?.rewardType);
              if (fixedRewardType === undefined) {
                return Object.freeze({ findings: Object.freeze([]), supported: false });
              }
              if (offer.rewardType !== fixedRewardType) {
                return staticallyExcludedCandidateResult({
                  kind: 'rewardTypeFixed',
                  rewardType: fixedRewardType,
                });
              }
              // Echo replays its agreed offer exactly.
              if (
                echoReplay &&
                agreedReplay !== undefined &&
                JSON.stringify(offer) !== JSON.stringify(agreedReplay.offer)
              ) {
                return staticallyExcludedCandidateResult({
                  kind: 'replayFixed',
                  offer: agreedReplay.offer,
                });
              }
              const candidateSettlement = settlePickupAcquisitionSite(
                catalog,
                frontier.beforeEntry,
                {
                  siteOwner: room.origin,
                  site: selectedSite.address,
                  timelineOwnerByEntryKey,
                  entries: Object.freeze({
                    [frontier.address.entryKey]: createUnresolvedPickupRewardState(
                      catalog,
                      offer,
                      producer.producerLifecycleKey,
                      room.origin.routeKey,
                    ),
                  }),
                  order: room.roomActions.order.some(
                    (reference) =>
                      reference.kind === 'interactAcquisitionEntry' &&
                      reference.siteKey === selectedSiteKey &&
                      reference.entryKey === frontier.address.entryKey,
                  )
                    ? Object.freeze([frontier.address.entryKey])
                    : Object.freeze([]),
                  producerLifecycleKey: producer.producerLifecycleKey,
                  ...(echoReplay && replayEntryKey === frontier.address.entryKey
                    ? { createdNotGivenEntryKeys: new Set([replayEntryKey]) }
                    : {}),
                  entryProperties: pickupProperties,
                  authoredSeaStarDuplicateSiteKeys,
                  requiredEntryKeys,
                  historySequence,
                  findingChronology,
                  facts: pickupFacts,
                  presentsMaterializedScreen: true,
                  artificerReplacementFor(source, role) {
                    const site = artificerAcquisitionSite(room.origin, source);
                    return (
                      room.acquisitionSites[acquisitionSiteStorageKey(site)]?.entries[
                        artificerReplacementEntryKey(source, role)
                      ] ?? null
                    );
                  },
                  artificerReplacementSiteFor(source) {
                    return artificerAcquisitionSite(room.origin, source);
                  },
                },
              );
              return Object.freeze({
                findings: Object.freeze(
                  candidateSettlement.findingEmissions.map((entry) => entry.finding),
                ),
                supported:
                  candidateSettlement.branch !== undefined ||
                  (candidateSettlement.traitChildSettlements?.length ?? 0) > 0,
              });
            },
          }),
        );
      }
      return replayUnreached ? undefined : settled.branch;
    }
    const settlementRoom = room;
    const settled = settleShopAcquisitionSite(sourceBranch, {
      catalog,
      room: settlementRoom,
      order: Object.freeze([onlyEntry.entryKey]),
      completeAfterOrder: completeShopAfterOrder,
      authoredSeaStarDuplicateSiteKeys,
      declaration,
      historySequence,
      findingChronology: rewardFindingChronologyForRoom(
        snapshot,
        room.origin,
        historySequence,
        'localRoomLifecycle',
      ),
      facts: (state, shopNames = new Set()) => {
        return createBiomeRewardFacts({
          catalog,
          state,
          source: settlementRoom,
          currentRoom: settlementRoom,
          sourceDeclaration: declaration,
          view: roomView.outgoingGeneration ?? roomView.preOutgoing ?? roomView.entry,
          currentRoomShopOptionNames: shopNames,
          hubBoardLookups: 'consulted',
        });
      },
      fail: contractFail,
    });
    mergeRewardFindingEmissions(targetFindings, settled.findingEmissions);
    // Shop-spawned objects cannot duplicate. Their structurally retained
    // result stays available for repair, but has no active child action; use
    // the captured source frontiers to publish the source-role finding.
    for (const siteKey of Object.keys(room.acquisitionSites)) {
      const seaStarDuplicate = parseSeaStarDuplicateSiteKey(siteKey);
      if (seaStarDuplicate === undefined) continue;
      const source = canonicalArtificerSource(room, seaStarDuplicate.sourceKey);
      if (source === undefined) continue;
      const sourceAddress = createAcquisitionRoleAddress(
        source.owner,
        seaStarDuplicate.acquisitionRole,
      );
      if (
        source.reward.dispositionByAcquisitionRole[seaStarDuplicate.acquisitionRole]?.kind !==
        'normal'
      )
        continue;
      const unsupportedFromFrontier = (settled.roleFrontiers ?? [])
        .filter(
          (frontier) => semanticAddressKey(frontier.address) === semanticAddressKey(sourceAddress),
        )
        .flatMap((frontier) =>
          frontier.beforeRole === undefined
            ? []
            : [
                assessSeaStarDuplication(catalog, frontier.beforeRole, frontier.source, {
                  role: seaStarDuplicate.acquisitionRole,
                  lifecyclePoint: frontier.lifecyclePoint,
                }),
              ],
        )
        .find((assessment) => !assessment.supported);
      const sourceOfferKey = source.owner.kind === 'shopOffer' ? source.owner.offerKey : undefined;
      const sourceWasPurchased =
        sourceOfferKey !== undefined && onlyEntry.entryKey === sourceOfferKey;
      const unsupported =
        unsupportedFromFrontier ??
        (sourceWasPurchased && sourceBranch !== undefined
          ? (() => {
              const assessment = assessSeaStarDuplication(
                catalog,
                sourceBranch,
                Object.freeze({
                  origin: source.owner,
                  offer: source.reward.offer,
                  producerLifecycleKey: 'Shop',
                  properties: placedPickupProperties({ kind: 'purchase' }),
                  // Eligibility probe only; it publishes no replacement screen.
                  presentsMaterializedScreen: false,
                  dispositionByAcquisitionRole: source.reward.dispositionByAcquisitionRole,
                }),
                { role: seaStarDuplicate.acquisitionRole, lifecyclePoint: 'purchase' },
              );
              return assessment.supported ? undefined : assessment;
            })()
          : undefined);
      if (unsupported === undefined) continue;
      addRewardFinding(
        targetFindings,
        rewardFinding('seaStarDuplicationUnavailable', sourceAddress, unsupported.evidence),
        ownerRegion(sourceAddress),
        rewardFindingChronologyForRoom(
          snapshot,
          room.origin,
          historySequence,
          'localRoomLifecycle',
        ),
      );
    }
    acquisitionRoleFrontiers.push(...(settled.roleFrontiers ?? []));
    timelineFacts = settled.timelineFacts;
    derivedEntryFrontiers.push(...(settled.derivedEntryFrontiers ?? []));
    traitChildSettlements.push(...(settled.traitChildSettlements ?? []));
    return settled.branch;
  }

  return Object.freeze({
    branch: settle(),
    producerFrontiers: Object.freeze(producerFrontiers),
    emissions: createAuthoredSiteSettlementEmissions({
      acquisitionRoleFrontiers,
      derivedEntryFrontiers,
      traitChildSettlements,
      ...(timelineFacts === undefined ? {} : { timelineFacts }),
      findings: targetFindings,
    }),
  });
}
