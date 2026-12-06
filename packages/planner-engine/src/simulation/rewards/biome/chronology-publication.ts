import {
  featureRerollAtPoint,
  purgingPoolInteractions,
  stygianWellInteractions,
} from './feature-roll-seams';
import { lockedDoorFights, roomObjectInteractions } from './object-interaction-seams';
import {
  createRoomObjectInteractionArtifacts,
  type RoomObjectInteractionArtifacts,
} from '../../commerce/object-interactions';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  semanticAddressKey,
} from '../../../authored-project/addresses';
import type { BiomeRewardSimulation } from '../model';
import { createAcquisitionConversionCandidateArtifacts } from '../acquisition/artifacts';
import {
  createDerivedAcquisitionEntryCandidateArtifacts,
  attestDerivedAcquisitionEntryCandidateCapability,
} from '../acquisition/artifacts';
import { createSteadyGrowthCandidateArtifacts } from '../../candidates/steady-growth';
import {
  createTranscendentEmbryoCandidateArtifacts,
  createFountainRarityCandidateArtifacts,
} from '../../keepsakes/candidate-artifacts';
import { createPurgingPoolCandidateArtifacts } from '../../commerce/purging-pool';
import { createHermesShrineCandidateArtifacts } from '../../commerce/hermes-shrine';
import { createStygianWellCandidateArtifacts } from '../../commerce/stygian-well';
import {
  createLevelResolutionCandidateArtifacts,
  createTraitOfferCandidateArtifacts,
  type TraitOfferCandidateContacts,
} from '../../candidates/trait-offer/capability';
import type { TraitOfferCandidateContext } from '../../traits';
import { BiomeRewardSimulationContractError } from './biome-contract';
import { isRoomLifecycleOwner, publishRunStateThroughCoverage } from '../run-state';
import { createRoomLifecycleCandidateArtifacts } from '../lifecycle-artifacts';
import { selectedTraitOfferProducts } from './selected-trait-products';
import type { ChronologyAccumulation } from './chronology-accumulator';
import { type ChronologyWalkContext, type ChronologyWalkState } from './chronology-walk';
import { candidatePurchasePriceContext } from './purchase-price-seams';
import {
  publishBiomeRewardEvaluationAssembly,
  type OverviewStop,
  type BiomeRewardEvaluationAssembly,
} from './publication';

import { createRewardProducerCandidateArtifacts } from '../producer-frontiers';
import { publicRewardBranch } from '../branch-lifecycle';
import { createJudgmentArcanaCandidateArtifacts } from '../../arcana-fear';
import {
  createFigurineArcanaCandidateArtifacts,
  createKeepsakeSelectionCandidateArtifacts,
  createKeepsakeEquipResultCandidateArtifacts,
} from '../../keepsakes/candidate-artifacts';

function oneContext(
  key: string,
  contexts: readonly TraitOfferCandidateContext[] | undefined,
): TraitOfferCandidateContext | undefined {
  if (contexts !== undefined && contexts.length > 1)
    throw new BiomeRewardSimulationContractError(
      `trait offer ${key} reached more than one context`,
    );
  return contexts?.[0];
}

/**
 * Each reached trait offer's contacts. The offer's own context comes from its
 * selected assessment, else its reached contact, else the blocked child that
 * stopped it; a blocked target or All Together child also keeps its own
 * pre-effect context under its address.
 */
function traitOfferCandidateContacts(
  selected: ReadonlyMap<string, TraitOfferCandidateContext>,
  accumulation: ChronologyAccumulation,
): ReadonlyMap<string, TraitOfferCandidateContacts> {
  const offers = new Map<string, TraitOfferCandidateContext>();
  const children = new Map<string, Map<string, TraitOfferCandidateContext>>();
  for (const [key, context] of selected) offers.set(key, context);
  for (const [key, contexts] of accumulation.reachedTraitOfferCandidateContexts) {
    const context = oneContext(key, contexts);
    if (context !== undefined && !offers.has(key)) offers.set(key, context);
  }
  const blockedOffers = new Map<string, TraitOfferCandidateContext>();
  for (const [childKey, checkpoint] of accumulation.traitChildSettlements) {
    const context = oneContext(childKey, checkpoint.candidateContexts);
    if (context === undefined) continue;
    const address = checkpoint.address;
    switch (address.kind) {
      case 'traitOffer':
      case 'naturalSelectionResult': {
        // A missing offer, a Concave Stone result or Natural Selection blocks at the offer's own contact.
        const key = address.kind === 'traitOffer' ? childKey : semanticAddressKey(address.trait);
        if (!blockedOffers.has(key)) blockedOffers.set(key, context);
        break;
      }
      case 'traitAcquisitionTarget':
      case 'allTogetherSet': {
        const key = semanticAddressKey(address.trait);
        const keyed = children.get(key) ?? new Map<string, TraitOfferCandidateContext>();
        keyed.set(childKey, context);
        children.set(key, keyed);
        if (!blockedOffers.has(key)) blockedOffers.set(key, context);
        break;
      }
      default:
        // Other selected children are queried through their offer, never by their own address.
        break;
    }
  }
  for (const [key, context] of blockedOffers) if (!offers.has(key)) offers.set(key, context);
  return new Map(
    [...offers].map(([key, offer]) => [
      key,
      Object.freeze({ offer, children: children.get(key) ?? new Map() }),
    ]),
  );
}

/** Publishes one biome's reward evaluation from its frozen walk and finished accumulation. */
export function publishChronology(
  context: ChronologyWalkContext,
  walk: ChronologyWalkState,
  accumulation: ChronologyAccumulation,
  through: BiomeRewardEvaluationAssembly['through'],
  /** The last history sequence the published walk reached; producer acquisitions stop there. */
  reachedThrough = Number.POSITIVE_INFINITY,
  /** The room whose Overview the cut stops: its Timeline is unreached. */
  overviewStopped?: OverviewStop,
): BiomeRewardEvaluationAssembly {
  const { catalog, snapshot } = context;
  // Object interactions append to a Timeline, so a room stopped at its Overview offers none.
  const interactionWalk: ChronologyWalkState =
    overviewStopped === undefined
      ? walk
      : Object.freeze({
          ...walk,
          roomActionEnds: new Map(
            [...walk.roomActionEnds].filter(
              ([roomKey]) => roomKey !== semanticAddressKey(overviewStopped.room),
            ),
          ),
          roomActionContacts: new Map(
            [...walk.roomActionContacts].filter(
              ([roomKey]) => roomKey !== semanticAddressKey(overviewStopped.room),
            ),
          ),
        });
  // A pickup taken before its room's Timeline converts at the state the walk stopped on,
  // unless the room's Overview stopped on something its placement does not answer.
  const placementWalk = overviewStopped?.placement === true ? walk : interactionWalk;
  const immutableFindingRegions = accumulation.findingRegions;
  const immutableFindings = Object.freeze(immutableFindingRegions.map((entry) => entry.finding));
  const takenPeeks = Object.freeze(
    [...accumulation.forfeitPreviews.values()].flatMap((preview) =>
      preview.peek?.takes === true ? [preview.peek] : [],
    ),
  );
  const traitProducts = selectedTraitOfferProducts(
    walk.branch,
    immutableFindingRegions.flatMap((entry) =>
      entry.levelResolutionEvaluations === undefined ? [] : entry.levelResolutionEvaluations,
    ),
    catalog,
  );
  const traitCandidateContacts = traitOfferCandidateContacts(
    traitProducts.candidateContexts,
    accumulation,
  );
  const levelCandidateContexts = new Map(traitProducts.levelCandidateContexts);
  const discoveredRunStateSnapshots = Object.freeze(
    [...accumulation.runStateSnapshots].sort((left, right) => {
      const leftRoom = isRoomLifecycleOwner(left.owner);
      const rightRoom = isRoomLifecycleOwner(right.owner);
      return leftRoom === rightRoom ? 0 : leftRoom ? 1 : -1;
    }),
  );
  const runStatePublication = publishRunStateThroughCoverage(
    discoveredRunStateSnapshots,
    discoveredRunStateSnapshots,
  );
  const publishedHermesShrineAssessments = Object.freeze(
    [...walk.hermesShrineAssessments.values()].map(({ origin, assessment }) => {
      const travelDealRefill = walk.hermesShrineTravelDealRefills.get(
        semanticAddressKey(origin),
      )?.assessment;
      return Object.freeze({
        origin,
        assessment:
          travelDealRefill === undefined
            ? assessment
            : Object.freeze({ ...assessment, travelDealRefill }),
      });
    }),
  );
  const simulation: BiomeRewardSimulation = Object.freeze({
    ...(accumulation.generatedPickupPlacements.length === 0
      ? {}
      : { generatedPickupPlacements: accumulation.generatedPickupPlacements }),
    biomeKey: snapshot.biomeKey,
    validity: immutableFindings.length === 0 && walk.branch !== undefined ? 'valid' : 'invalid',
    ...(accumulation.echoKeepsakeReplayOutcome === undefined
      ? {}
      : { volatileEchoKeepsakeReplay: accumulation.echoKeepsakeReplayOutcome }),
    timelineFacts: accumulation.timelineFacts,
    wellRefillRealizations: Object.freeze([...walk.wellRefillRealizations.values()]),
    purchasePriceContexts: Object.freeze([...walk.purchasePriceContexts.values()]),
    goldEvents: walk.goldEvents,
    bossArcanaOutcomes: accumulation.bossArcanaOutcomes,
    phantomExits: accumulation.phantomExits,
    roomLayouts: accumulation.roomLayouts,
    rerolls: accumulation.rerolls,
    rerollPool: accumulation.rerollPool,
    rerollSurfaces: accumulation.rerollSurfaces,
    storeSupport: accumulation.storeSupport,
    targetHistory: accumulation.targetHistory,
    frontier: walk.branch === undefined ? undefined : publicRewardBranch(walk.branch),
    findings: immutableFindings,
    ...(takenPeeks.length === 0 ? {} : { forfeitPeeks: takenPeeks }),
    runStateSnapshots: runStatePublication.snapshots,
    runStateAvailability: runStatePublication.availability,
    hubDepartures: accumulation.hubDepartures,
    ...(Object.keys(accumulation.midBiomeStartStates).length === 0
      ? {}
      : { midBiomeStartStates: accumulation.midBiomeStartStates }),
    ...(walk.challengeSwitchEncounters.size === 0
      ? {}
      : {
          challengeSwitchEncounters: Object.freeze(
            [...walk.challengeSwitchEncounters.entries()].map(([roomKey, prepared]) => {
              const room = context.rooms.get(roomKey);
              if (room?.origin.kind !== 'occurrence')
                throw new BiomeRewardSimulationContractError(
                  `${roomKey} published a switch encounter without its room`,
                );
              return Object.freeze({
                origin: room.origin,
                encounterKey: prepared.phase.encounterKey,
                ...(prepared.phase.customization === undefined
                  ? {}
                  : { customization: prepared.phase.customization }),
                ...(prepared.phase.generatedCustomization === undefined
                  ? {}
                  : { generatedCustomization: prepared.phase.generatedCustomization }),
              });
            }),
          ),
        }),
    ...(walk.unlockExitEncounters.size === 0
      ? {}
      : {
          unlockExitEncounters: Object.freeze(
            [...walk.unlockExitEncounters.values()].map((prepared) => {
              const origin = prepared.origin.owner;
              return Object.freeze({
                origin: createOccurrenceAddress(
                  createBiomeAddress(prepared.origin.routeKey, prepared.origin.biomeKey),
                  origin.occurrenceId,
                ),
                exitKey: prepared.exitKey,
                encounterKey: prepared.phase.encounterKey,
                ...(prepared.phase.customization === undefined
                  ? {}
                  : { customization: prepared.phase.customization }),
                ...(prepared.phase.generatedCustomization === undefined
                  ? {}
                  : { generatedCustomization: prepared.phase.generatedCustomization }),
              });
            }),
          ),
        }),
    purgingPoolAssessments: Object.freeze([...walk.purgingPoolAssessments.values()]),
    hermesShrineAssessments: publishedHermesShrineAssessments,
    stygianWellAssessments: Object.freeze([...walk.stygianWellAssessments.values()]),
    hermesShrineDeliveries: Object.freeze([
      ...new Map(
        Object.values(walk.branch?.state.pendingHermesShrineDeliveries ?? {}).map(
          (delivery) =>
            [
              delivery.entryKey,
              Object.freeze({
                ...delivery,
                deliveryKind:
                  delivery.due === undefined ? ('pending' as const) : ('countdown' as const),
              }),
            ] as const,
        ),
      ).values(),
    ]),
    selectedTraitOffers: traitProducts.selectedTraitOffers,
    selectedLevelResolutions: traitProducts.selectedLevelResolutions,
    figLeafPhaseCandidates: accumulation.figLeafPhaseCandidates,
    gorgonPhaseCandidates: accumulation.gorgonPhaseCandidates,
    nemesisRandomEventCandidates: accumulation.nemesisRandomEventCandidates,
    steadyGrowthOutcomes: Object.freeze(
      [...accumulation.steadyGrowthOutcomes.values()].map(
        ({ address, landing, threshold, rarity }) =>
          Object.freeze({
            address,
            owner: landing.owner,
            source: threshold.source,
            sourceTraitKey: threshold.traitKey,
            phaseKey: landing.phaseKey,
            cycle: threshold.cycle,
            ...(threshold.targetTraitKey === undefined
              ? {}
              : { targetTraitKey: threshold.targetTraitKey }),
            requiredInterval: threshold.requiredInterval,
            progressBefore:
              threshold.before.equippedTraits[threshold.traitKey]?.steadyGrowthProgress ?? 0,
            ...(rarity === undefined
              ? {}
              : { rarityBefore: rarity.rarityBefore, rarityAfter: rarity.rarityAfter }),
          }),
      ),
    ),
    fountainRarityOutcomes: Object.freeze(
      [...accumulation.fountainRaritySettlements.values()].map(({ address, rarity }) =>
        Object.freeze({ address, ...rarity }),
      ),
    ),
    ...(accumulation.unlandedTimedOutcomes.length === 0
      ? {}
      : { unlandedTimedOutcomes: accumulation.unlandedTimedOutcomes }),
    transcendentEmbryoOutcomes: Object.freeze(
      [...accumulation.transcendentEmbryoOutcomes.values()].map(
        ({ address, landing, threshold }) => {
          const value = threshold.targetOutcome;
          return Object.freeze({
            address,
            owner: landing.owner,
            source: threshold.source.source,
            sourceBlessingKey: threshold.source.markedBlessingKey,
            phaseKey: landing.phaseKey,
            cycle: threshold.cycle,
            ...(value === undefined ? {} : { value }),
            transformationRarity: threshold.source.rarity,
            progressBefore: threshold.source.progress,
          });
        },
      ),
    ),
    derivedAcquisitionEntries: Object.freeze(
      [...accumulation.derivedAcquisitionEntryContexts.values()].flatMap((frontier) => {
        const capability = attestDerivedAcquisitionEntryCandidateCapability(frontier);
        return capability === undefined
          ? []
          : [Object.freeze({ address: frontier.address, ...capability })];
      }),
    ),
  });
  return publishBiomeRewardEvaluationAssembly({
    simulation,
    producerArtifacts: createRewardProducerCandidateArtifacts(
      accumulation.producerFrontiers,
      reachedThrough,
    ),
    lifecycleArtifacts: createRoomLifecycleCandidateArtifacts(walk.shipLifecycleContexts),
    traitOfferArtifacts: createTraitOfferCandidateArtifacts(catalog, traitCandidateContacts),
    levelResolutionArtifacts: createLevelResolutionCandidateArtifacts(levelCandidateContexts),
    judgmentArcanaArtifacts: createJudgmentArcanaCandidateArtifacts(
      accumulation.judgmentArcanaContexts,
    ),
    figurineArcanaArtifacts: createFigurineArcanaCandidateArtifacts(
      accumulation.figurineArcanaContexts,
    ),
    keepsakeSelectionArtifacts: createKeepsakeSelectionCandidateArtifacts(
      accumulation.keepsakeSelectionContexts,
    ),
    keepsakeEquipResultArtifacts: createKeepsakeEquipResultCandidateArtifacts(
      accumulation.keepsakeEquipResultContexts,
    ),
    acquisitionConversionArtifacts: createAcquisitionConversionCandidateArtifacts(
      catalog,
      accumulation.acquisitionConversionContexts,
      {
        frontier: walk.branch?.state,
        previews: accumulation.forfeitPreviews,
        pressPreviews: accumulation.rerollForfeitPreviews,
        roomFrontiers: new Map(
          [...placementWalk.roomActionEnds].map(([roomKey, end]) => [roomKey, end.branch]),
        ),
        // One placed before a reached row converts at the state that row meets.
        roomActionContacts: placementWalk.roomActionContacts,
      },
    ),
    derivedAcquisitionEntryArtifacts: createDerivedAcquisitionEntryCandidateArtifacts(
      accumulation.derivedAcquisitionEntryContexts,
    ),
    steadyGrowthArtifacts: createSteadyGrowthCandidateArtifacts(
      catalog,
      new Map(
        [...accumulation.steadyGrowthOutcomes].map(([key, { threshold }]) => [key, threshold]),
      ),
    ),
    transcendentEmbryoArtifacts: createTranscendentEmbryoCandidateArtifacts(
      catalog,
      new Map(
        [...accumulation.transcendentEmbryoOutcomes].map(([key, { threshold }]) => [
          key,
          threshold,
        ]),
      ),
    ),
    fountainRarityArtifacts: createFountainRarityCandidateArtifacts(
      accumulation.fountainRarityCandidateContexts,
    ),
    purgingPoolArtifacts: (() => {
      const interactions = purgingPoolInteractions(context, interactionWalk);
      return createPurgingPoolCandidateArtifacts(
        new Map(
          [...walk.purgingPoolAssessments.values()].map((room) => {
            const key = semanticAddressKey(room.origin);
            const interaction = interactions.get(key);
            return [key, interaction === undefined ? room : { ...room, interaction }];
          }),
        ),
      );
    })(),
    hermesShrineArtifacts: createHermesShrineCandidateArtifacts(
      new Map(
        publishedHermesShrineAssessments.map(({ origin, assessment }) => [
          semanticAddressKey(origin),
          assessment,
        ]),
      ),
    ),
    stygianWellArtifacts: createStygianWellCandidateArtifacts(
      new Map(
        [...walk.stygianWellAssessments.values()].map(({ origin, entry, actions }) => [
          semanticAddressKey(origin),
          { entry, actions },
        ]),
      ),
      stygianWellInteractions(context, interactionWalk),
    ),
    objectInteractionArtifacts: (() => {
      const doorFights = lockedDoorFights(context, interactionWalk);
      return createRoomObjectInteractionArtifacts(
        roomObjectInteractions(
          context,
          interactionWalk,
          accumulation.derivedAcquisitionEntryContexts,
          doorFights,
        ),
        interactionWalk.challengeSwitchEncounters,
        doorFights,
        candidatePurchasePrices(context, interactionWalk),
        rerollPoints(context, interactionWalk),
      );
    })(),
    findingRegions: Object.freeze(immutableFindingRegions),
    encounterEntryVowRanks: walk.encounterEntryVowRanks,
    through,
  });
}

/** Reads where a new reroll would settle at the room action points the walk retained. */
function rerollPoints(
  context: ChronologyWalkContext,
  walk: ChronologyWalkState,
): RoomObjectInteractionArtifacts['rerollPointAt'] {
  const { roomActionEnds, roomActionContacts } = walk;
  return (occurrence, before) => {
    const roomKey = semanticAddressKey(occurrence);
    const point =
      (before === undefined ? undefined : roomActionContacts.get(roomKey)?.get(before)) ??
      roomActionEnds.get(roomKey);
    if (point === undefined) return undefined;
    const stygianWell = featureRerollAtPoint(context, walk, roomKey, 'stygianWell', point);
    const purgingPool = featureRerollAtPoint(context, walk, roomKey, 'purgingPool', point);
    return Object.freeze({
      historySequence: point.historySequence,
      ...(stygianWell === undefined ? {} : { stygianWell }),
      ...(purgingPool === undefined ? {} : { purgingPool }),
    });
  };
}

/** Reads an unplaced purchase's price context at the room action points the walk retained. */
function candidatePurchasePrices(
  context: ChronologyWalkContext,
  walk: ChronologyWalkState,
): RoomObjectInteractionArtifacts['candidatePurchasePriceAt'] {
  const { catalog, rooms } = context;
  const { roomActionEnds, roomActionContacts, purchasePriceContexts } = walk;
  return (occurrence, reference, before) => {
    const roomKey = semanticAddressKey(occurrence);
    const room = rooms.get(roomKey);
    const point =
      (before === undefined ? undefined : roomActionContacts.get(roomKey)?.get(before)) ??
      roomActionEnds.get(roomKey);
    if (room?.kind !== 'authored' || point === undefined) return undefined;
    const price = candidatePurchasePriceContext(
      catalog,
      room,
      reference,
      point,
      purchasePriceContexts,
    );
    return price === undefined
      ? undefined
      : Object.freeze({ historySequence: point.historySequence, price });
  };
}
