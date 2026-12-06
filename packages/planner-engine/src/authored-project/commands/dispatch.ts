import { applyTimedOutcomeCommand } from './timed-outcomes';
import { reconcileDerivedItems } from '../acquisition/derived-items';
import { contentTouchedBiomeKeys, stampRoomActionContent } from '../room-actions/content-stamping';
import { closeRerolledRecords } from './rerolls';
import type { Catalog } from '../../catalog-schema';
import { decodeProjectDocument } from '../codec';
import type { ProjectDocument } from '../model';
import { ProjectDocumentContractError } from '../validation';
import { locateBiome, projectCommandAddress, ProjectCommandContractError } from './contract';
import { applyOccurrenceCommand } from './occurrence/dispatch';
import { applyProjectStateCommand } from './project-state';
import { applyRoomReplacementCommand } from './room-replacement';
import { applyRouteDetourCommand } from './route-detours';
import { applyTopologyCommand } from './topology/dispatch';
import { applyTraitOfferCommand } from './trait-offer';
import { applyLevelResolutionCommand } from './level-resolution';
import { applyAcquisitionSiteCommand } from './acquisition/acquisition-site';
import { applyAcquisitionDispositionCommand } from './acquisition/acquisition-conversion';
import { applyAnvilResultCommand } from './acquisition/anvil-result';
import { applyHexActivationCommand } from './acquisition/hex-activation';
import { applySeaStarResultCommand } from './acquisition/sea-star';
import { applyJudgmentArcanaCommand } from './judgment-arcana';
import { applyFigurineArcanaCommand } from './figurine-arcana';
import { applyKeepsakeCommand } from './keepsake';
import { applyResourcePlacementCommand } from './resources';
import type { ProjectCommand } from './types';
import { semanticAddressKey } from '../addresses';
import { applyRoomActionCommand } from './room-actions';
import { applyRoomActionReset } from './room-action-reset';
import { applyRerollCommand } from './rerolls';
import {
  parseEchoLastRewardPickupEntryKey,
  reconcileGeneratedPickupProducerState,
  retractInactiveClockedTraitPickupActions,
} from '../acquisition/pickup-producers';
import { reconcileChaosTopology } from '../chaos-gate-reconciliation';
import { applyFieldsSpatialCommand } from './occurrence/fields-spatial';
import { applyRoomLayoutCommand } from './occurrence/room-layout';
import { retractMissingHermesShrineDeliveryActions } from '../hermes-shrine-delivery';
import { planEndExists } from '../plan-end';
import { reconcileLeftChallengeSwitchPresses } from './challenge-switch-press';
import { chosenIndexesFor, type PositionedCommand } from './chosen-index';
import {
  chosenRoomActionIndexes,
  firstRoomActionIndexAfterDependencies,
} from '../room-actions/chosen-position';
import { roomActionKey } from '../room-actions/key';
import type { OccurrenceAddress } from '../addresses';

/** Topology owns occurrence lifetime. A route-owned resource singleton retains
 * through room replacement, but is removed atomically when its exact target is
 * structurally deleted. */
function reconcileResourcePlacementTopology(document: ProjectDocument): ProjectDocument {
  const route = document.route;
  const existing = new Set(
    route.biomes.flatMap((biome) =>
      (biome.topology?.occurrences ?? []).map(
        (occurrence) => `${biome.biomeKey}:${occurrence.occurrenceId}`,
      ),
    ),
  );
  const next = { ...route.resourcePlacements };
  let routeChanged = false;
  for (const [family, placement] of Object.entries(route.resourcePlacements)) {
    if (placement !== null && !existing.has(`${placement.biomeKey}:${placement.occurrenceId}`)) {
      next[family as keyof typeof next] = null;
      routeChanged = true;
    }
  }
  if (!routeChanged) return document;
  return Object.freeze({
    ...document,
    route: Object.freeze({ ...route, resourcePlacements: Object.freeze(next) }),
  });
}

/** ClearTopology retracts every route-owned placement in its reset biome, even
 * when a replacement declared entry reuses the same deterministic occurrence ID. */
function retractResourcePlacementsForClearedBiome(
  document: ProjectDocument,
  biomeKey: string,
): ProjectDocument {
  const route = document.route;
  const next = { ...route.resourcePlacements };
  let routeChanged = false;
  for (const [family, placement] of Object.entries(route.resourcePlacements)) {
    if (placement?.biomeKey === biomeKey) {
      next[family as keyof typeof next] = null;
      routeChanged = true;
    }
  }
  if (!routeChanged) return document;
  return Object.freeze({
    ...document,
    route: Object.freeze({ ...route, resourcePlacements: Object.freeze(next) }),
  });
}

/** The plan end names an occurrence; it is cleared in the step that removes it. */
function reconcilePlanEndTopology(
  document: ProjectDocument,
  clearedBiomeKey: string | undefined,
): ProjectDocument {
  const route = document.route;
  const planEnd = route.planEnd;
  if (
    planEnd === undefined ||
    (planEnd.biomeKey !== clearedBiomeKey && planEndExists(planEnd, route.biomes))
  )
    return document;
  const { planEnd: _removed, ...rest } = route;
  void _removed;
  return Object.freeze({ ...document, route: Object.freeze(rest) as typeof route });
}

function applyUnchecked(
  document: ProjectDocument,
  catalog: Catalog,
  command: ProjectCommand,
): ProjectDocument {
  switch (command.kind) {
    case 'EditEchoReplay': {
      if (
        command.entry.site.pointKey !== 'roomExit' ||
        parseEchoLastRewardPickupEntryKey(command.entry.entryKey) === undefined
      )
        throw new ProjectCommandContractError(
          command.kind,
          command.entry,
          'requires an Echo replay pickup entry',
        );
      const edit = command.edit;
      const editOwner =
        'trait' in edit
          ? edit.trait.owner
          : 'levelResolution' in edit
            ? edit.levelResolution.owner
            : edit.acquisition.owner;
      if (
        editOwner.kind !== 'acquisitionEntry' ||
        semanticAddressKey(editOwner) !== semanticAddressKey(command.entry)
      )
        throw new ProjectCommandContractError(
          command.kind,
          command.entry,
          'edit must belong to the same Echo replay entry',
        );
      const seeded = applyUnchecked(document, catalog, {
        kind: 'ReplaceAcquisitionEntryOffer',
        entry: command.entry,
        value: command.sourceOffer,
      });
      return applyUnchecked(seeded, catalog, command.edit);
    }
    case 'ReplaceResourcePlacement':
      return applyResourcePlacementCommand(document, catalog, command);
    case 'ReplaceRoomLayout':
    case 'ReplaceRoomObjectAnchor':
      return applyRoomLayoutCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceFieldsSpatialPoint':
      return applyFieldsSpatialCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'RenameProject':
    case 'ReplaceRouteLoadout':
    case 'ReplaceFamiliar':
    case 'ReplaceStartingReward':
    case 'ReplaceAspectHexTree':
    case 'ReplaceRunModifiers':
    case 'ReplacePracticeStart':
    case 'ReplacePlanEnd':
    case 'ReplacePreviousRuns':
    case 'ReplaceDraftSpec':
    case 'ReplaceManualArcanaSelection':
    case 'ReplaceFearVowRank':
    case 'ReplaceStartingKeepsake':
    case 'ConfigureRoutePrefix':
    case 'ReplaceDreamItinerary':
    case 'ReplaceRoute':
    case 'ReplaceBiomeField':
      return applyProjectStateCommand(document, catalog, command);
    case 'ReplacePostbossKeepsake':
      return applyKeepsakeCommand(document, catalog, command);
    case 'ReplaceJeweledPomEquipResult':
    case 'ReplaceExperimentalHammerEquipResult':
    case 'ReplaceTranscendentEmbryoEquipResult':
    case 'ReplaceFountainRarityTarget':
      return applyKeepsakeCommand(document, catalog, command);
    case 'ReplaceSteadyGrowthTarget':
    case 'ReplaceTranscendentEmbryoTransformation':
      return applyTimedOutcomeCommand(document, catalog, command);
    case 'CreateStart':
    case 'CreateBatch':
    case 'InitializeExitDecision':
    case 'CreateTarget':
    case 'CreateTakeoverBatch':
    case 'ReplaceWithTakeoverBatch':
    case 'ReplaceWithHubDecision':
    case 'RemoveHubDecision':
    case 'ResetHubBoard':
    case 'ResetHubVisits':
    case 'OpenHubSlot':
    case 'CloseHubSlot':
    case 'ReplaceHubActionOrder':
    case 'SetLocalVisitGeneration':
    case 'ReplaceLocalVisitOrder':
    case 'SetExitSelection':
    case 'RemoveExitDecision':
    case 'ReplaceBatchRewardStore':
    case 'ReplaceBossDoorRewardStore':
    case 'ReplaceFieldsCageOutcome':
    case 'ClearTopology':
      return applyTopologyCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceOccurrenceRoom':
      return applyRoomReplacementCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'InsertReroll':
    case 'ReplaceRerollReward':
    case 'InsertHubReroll':
    case 'ReplaceHubRerollReward':
    case 'RemoveHubReroll':
      return applyRerollCommand(document, locateBiome(document, catalog, command), command);
    case 'ResetRoomActionsAfter':
      return applyRoomActionReset(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
        (current, removal) => applyUnchecked(current, catalog, removal),
      );
    case 'InsertRoomAction':
    case 'UnplaceGeneratedDelivery':
    case 'RemoveRoomAction':
    case 'MoveRoomAction':
    case 'ReplaceShopPurchaseParticipation':
    case 'PurchaseShopTravelDealRefill':
      return applyRoomActionCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'SwitchTargetToAnomaly':
    case 'ReplaceAnomalyMap':
    case 'ReplaceAnomalyReplacedRoom':
    case 'ReplaceAnomalySuccess':
    case 'RevertAnomaly':
    case 'AddZagreusContract':
    case 'RemoveZagreusContract':
    case 'AddChaos':
    case 'RemoveChaos':
    case 'SetChaosSpawnPoint':
    case 'ReplaceChaosMap':
      return applyRouteDetourCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceShipEncounterCount':
    case 'ReplaceFieldsOptionalRewardCount':
    case 'ReplaceIncomingReward':
    case 'ReplaceLocalReward':
    case 'ReplaceRewardWheelOfferCount':
    case 'ReplaceRewardWheelStore':
    case 'ReplaceRewardWheelOffer':
    case 'ReplaceRewardWheelPicked':
    case 'SwapRewardWheelOffers':
    case 'ReplaceShopOffer':
    case 'ClearShopOffer':
    case 'ReplaceShopOfferOption':
    case 'ReplaceInfernalContractPedestalOffer':
    case 'ReplaceInfernalContractPedestalOption':
    case 'ClearInfernalContractPedestal':
    case 'SetInfernalContractPedestalCollected':
    case 'ReplacePhantomExit':
    case 'InsertPurgingPoolReroll':
    case 'ReplacePurgingPoolRollSlot':
    case 'ReplacePurgingPoolSlot':
    case 'SetErisSpawned':
    case 'ReplaceChallengeSwitch':
    case 'ReplaceChallengeSwitchOutcome':
    case 'ReplaceChallengeSwitchElite':
    case 'ReplaceChallengeSwitchCustomization':
    case 'ReplaceLockedExit':
    case 'ReplaceLockedExitCustomization':
    case 'AddStygianWell':
    case 'RemoveStygianWell':
    case 'InsertStygianWellReroll':
    case 'ReplaceStygianWellRollOffer':
    case 'ReplaceStygianWellOffer':
    case 'SetStygianWellPurchase':
    case 'ReplaceStygianWellTwistResult':
    case 'ReplaceStygianWellTravelDealRefill':
    case 'SetHermesShrinePresence':
    case 'ReplaceHermesShrineOffer':
    case 'SetHermesShrineOfferDelay':
    case 'SetHermesShrinePurchase':
    case 'SetHermesShrineRush':
    case 'PurchaseHermesShrineOffer':
    case 'ReplaceHermesShrineTravelDealRefill':
      return applyOccurrenceCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'PlaceHermesShrineDelivery':
    case 'PlaceClockedTraitPickup':
    case 'PlaceEchoGoldPickup':
    case 'ReplaceAcquisitionEntryOffer':
      return applyAcquisitionSiteCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceTraitOffer':
    case 'ResetEncounterTraitOffer':
    case 'ReplaceGorgonAthenaOffer':
    case 'ReplaceTraitSelection':
    case 'ReplaceConcaveStoneResult':
    case 'InsertTraitScreenReroll':
    case 'RemoveTraitScreenReroll':
    case 'ReplaceRerolledTraitScreen':
      return applyTraitOfferCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceLevelResolution':
    case 'InsertLevelScreenReroll':
    case 'RemoveLevelScreenReroll':
    case 'ReplaceRerolledLevelScreen':
      return applyLevelResolutionCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceAcquisitionDisposition':
      return applyAcquisitionDispositionCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceAnvilResult':
      return applyAnvilResultCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceHexActivation':
      return applyHexActivationCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceSeaStarResult':
      return applySeaStarResultCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceJudgmentArcana':
      return applyJudgmentArcanaCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'ReplaceFigurineArcana':
      return applyFigurineArcanaCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
    case 'SelectEncounter':
    case 'ResetEncounter':
    case 'SelectNemesisRandomEventFamily':
    case 'ReplaceNemesisRandomEventInteraction':
    case 'ReplaceFigLeafSkip':
    case 'ReplaceAetosWave':
    case 'ReplaceNemesisBetOutcome':
    case 'ReplaceEncounterCustomization':
    case 'ReplaceGorgonDeathDefianceCondition':
      return applyOccurrenceCommand(
        document,
        catalog,
        locateBiome(document, catalog, command),
        command,
      );
  }
}

export function applyProjectCommand(
  document: ProjectDocument,
  catalog: Catalog,
  command: ProjectCommand,
): ProjectDocument {
  try {
    const proposal = applyUnchecked(document, catalog, command);
    if (proposal === document) return document;
    // A row of an observed item records that item before the edit can change it.
    const stampedInput = stampRoomActionContent(
      catalog,
      document,
      contentTouchedBiomeKeys(document, proposal),
    );
    if (stampedInput !== document) return applyProjectCommand(stampedInput, catalog, command);
    // Close source actions and derive generated pickup sites; nothing places a row the owner
    // has not placed.
    const withClearTopologyPlacements =
      command.kind === 'ClearTopology'
        ? retractResourcePlacementsForClearedBiome(proposal, command.biome.biomeKey)
        : proposal;
    const withoutRemovedShrineDeliveries = retractMissingHermesShrineDeliveryActions(
      document,
      withClearTopologyPlacements,
    );
    const withRetractedClockedPickups = retractInactiveClockedTraitPickupActions(
      catalog,
      document,
      withoutRemovedShrineDeliveries,
    );
    const withGeneratedPickupState = reconcileGeneratedPickupProducerState(
      document,
      withRetractedClockedPickups,
      catalog,
    );
    // An item derived from a source the edit changed goes with its source's old content.
    const withDerivedItems = reconcileDerivedItems(document, withGeneratedPickupState, catalog);
    const reconciled = reconcileChaosTopology(
      reconcileLeftChallengeSwitchPresses(document, withDerivedItems, command),
      catalog,
    );
    // Generated detours can delete occurrences after the direct command.
    // Close route-owned references against that final topology.
    const closed = reconcilePlanEndTopology(
      reconcileResourcePlacementTopology(reconciled),
      command.kind === 'ClearTopology' ? command.biome.biomeKey : undefined,
    );
    // A rerolled record names exactly its owner's presses, and its item follows them.
    const rerollsClosed = closeRerolledRecords(
      catalog,
      document,
      closed,
      contentTouchedBiomeKeys(document, closed),
    );
    // A row placed before its item was observed records the content observed since.
    return decodeProjectDocument(
      stampRoomActionContent(
        catalog,
        rerollsClosed,
        contentTouchedBiomeKeys(document, rerollsClosed),
      ),
      catalog,
    );
  } catch (error) {
    if (error instanceof ProjectCommandContractError) throw error;
    if (error instanceof ProjectDocumentContractError) {
      throw new ProjectCommandContractError(
        command.kind,
        projectCommandAddress(command),
        `${error.path}: ${error.detail}`,
        { cause: error },
      );
    }
    throw error;
  }
}

export {
  projectCommandAddress,
  projectCommandAuthoringAddresses,
  ProjectCommandContractError,
} from './contract';
export type {
  AcquisitionOutcomeCommand,
  EncounterOccurrenceCommand,
  ProjectCommand,
  RoomActionCommand,
} from './types';

/**
 * Every index a positioned command (an object purchase or a derived pickup's
 * placement) may place its new action at, ascending: the order its actions
 * leave behind, judged structurally as the command judges a chosen index.
 * Empty when the command places no new action or cannot apply without an
 * index (an item already bought or a pickup already placed, a blank Travel
 * Deal item given no value).
 */
export function positionedCommandInsertionIndexes(
  document: ProjectDocument,
  catalog: Catalog,
  command: PositionedCommand,
): readonly number[] {
  const { index: _index, ...withoutIndex } = command;
  void _index;
  let placed: ProjectDocument;
  try {
    placed = applyUnchecked(document, catalog, withoutIndex as PositionedCommand);
  } catch (error) {
    if (error instanceof ProjectCommandContractError) return Object.freeze([]);
    throw error;
  }
  return placed === document
    ? Object.freeze([])
    : chosenIndexesFor(document, placed, catalog, command);
}

/** A new reroll's insertion: a door, cage or wheel press, or a Well or Pool reroll. */
export type RerollInsertionCommand = Extract<
  ProjectCommand,
  { readonly kind: 'InsertReroll' | 'InsertStygianWellReroll' | 'InsertPurgingPoolReroll' }
>;

function occurrenceOrder(document: ProjectDocument, occurrence: OccurrenceAddress) {
  return document.route.routeKey === occurrence.routeKey
    ? document.route.biomes
        .find((plan) => plan.biomeKey === occurrence.biomeKey)
        ?.topology?.occurrences.find(
          (candidate) => candidate.occurrenceId === occurrence.occurrenceId,
        )?.roomActions.order
    : undefined;
}

/**
 * Every index a new reroll may be inserted at, ascending: each where its row
 * would stand as a move of it may, judged by its prefix, and the append the
 * command has always taken, but never before an action the press depends on
 * (a locked door's press before its unlock). The command's own index is
 * ignored. Empty when the command cannot apply.
 */
export function rerollInsertionIndexes(
  document: ProjectDocument,
  catalog: Catalog,
  command: RerollInsertionCommand,
): readonly number[] {
  const order = occurrenceOrder(document, command.occurrence);
  if (order === undefined) return Object.freeze([]);
  let placed: ProjectDocument;
  try {
    placed = applyUnchecked(document, catalog, { ...command, index: order.length });
  } catch (error) {
    if (error instanceof ProjectCommandContractError) return Object.freeze([]);
    throw error;
  }
  const added = occurrenceOrder(placed, command.occurrence)?.[order.length];
  if (added === undefined) return Object.freeze([]);
  const actions = {
    document: placed,
    occurrence: command.occurrence,
    keys: Object.freeze([roomActionKey(added)]),
  };
  const first = firstRoomActionIndexAfterDependencies(catalog, actions);
  return first === undefined
    ? Object.freeze([])
    : Object.freeze(chosenRoomActionIndexes(catalog, actions).filter((index) => index >= first));
}
