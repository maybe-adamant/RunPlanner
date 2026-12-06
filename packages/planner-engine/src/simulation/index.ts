export { hexBaseCapacity, hexEffectiveCapacity } from './hex-progress';
export type { Armor } from './armor';
export type { MaxStatSource, MaxStats } from './max-stats';
export { authoringReadinessAt, type AuthoringReadiness } from './progressive/authoring-readiness';
export { assessPurgingPool, type PurgingPoolAssessment } from './commerce/purging-pool';
export { type PurgingPoolCandidateCapability } from './commerce/purging-pool';
export { type FeatureRerollOption } from './commerce/feature-rolls';
export { assessStygianWellPlacement } from './commerce/stygian-well';
export {
  deriveResourceExecutionPolicy,
  routeResourceTargets,
  type ResourceRoomAppearance,
  type ResourceExecutionPolicy,
  type ResourcePlacementLegality,
  type PreviousRunToolForce,
  type RouteResourceTargets,
} from './resources';
export {
  fieldsOptionalRewardCountSupport,
  type FieldsOptionalRewardCountSupport,
} from './fields/optional-count';
export {
  deriveBoonRarityLedger,
  type BoonRarityFacts,
  type BoonRarityLedger,
} from './traits/rarity';
export {
  createArcanaFearState,
  activateTemporaryArcana,
  promoteArcana,
  suppressFearVows,
  beginBiomeArcanaFearState,
  artificerStatus,
  consumeRoomRewardForfeit,
  type ArcanaFearState,
  type ArcanaFearEvidence,
  type ArcanaTransitionAssessment,
  type FearTransitionAssessment,
} from './arcana-fear';
export {
  CompletenessContractError,
  evaluateBiomeCompleteness,
  type BiomeCompletenessResult,
  type CompleteBiomeCompletenessResult,
} from './completeness';
export {
  evaluateOccurrenceOutgoingStatus,
  type OccurrenceOutgoingStatus,
  type OccurrenceOutgoingStatusInput,
} from './occurrence-outgoing';
export {
  CandidateEvaluationContractError,
  createPreparedProjectCandidateSession,
  type CandidateContextUnavailable,
  type CandidateEvaluationEvent,
  type EvaluatedKeepsakeEquipResultCandidate,
  type EvaluatedTranscendentEmbryoOutcomeCandidate,
  type TranscendentEmbryoBlessingDomain,
  type TranscendentEmbryoBlessingOption,
  type EvaluatedAcquisitionConversionCandidate,
  type ProjectCandidateEvaluation,
  type ProjectCandidateQuery,
  type CandidateContextOwner,
  type ProjectCandidateSession,
  type ProjectCandidateSessionEvaluation,
  type ProjectCandidateSessionQuery,
  type ProjectCandidateSessionOptions,
  type StartRoomCandidateQuery,
  type KeepsakeSelectionUnavailableReason,
  type EvaluatedTraitAcquisitionTargetCandidate,
  type EvaluatedDirectTraitOutcomeCandidate,
  type EvaluatedEchoLastRunBoonCandidate,
  type EchoLastRunBoonDraftRow,
  type EchoLastRunBoonDraftSupport,
  type EchoLastRunBoonTraitIdentity,
  type EvaluatedTraitOfferCandidate,
  type EvaluatedCountedRewardDomain,
  type CountedRewardDomainCandidate,
  type CountedRewardDomainEvaluation,
  type CountedRewardDomainQuery,
  type TraitOfferGenerationState,
  type ChaosOfferDomain,
  type EvaluatedTraitOfferFocusedOptionCandidate,
  type TraitCarrierChildDomainEvaluation,
  type TraitCarrierChildDomainQuery,
  type TraitOfferFocusedOptionEvidence,
  type NaturalSelectionResultCandidateQuery,
  type EvaluatedNaturalSelectionResultCandidate,
  type RansomAssessmentCandidateEvaluation,
  type EvaluatedSteadyGrowthOutcomeCandidate,
  type EvaluatedFountainRarityOutcomeCandidate,
  type EvaluatedFigurineArcanaCandidate,
  evaluateEchoLastRunBoonDraftSupport,
  nextEchoLastRunBoonDraft,
  previousEchoLastRunBoonDraft,
  echoLastRunBoonRarityCandidates,
  echoLastRunBoonTraitCandidatesForRow,
} from './candidates';
export {
  executeRoomLifecycle,
  LifecycleExecutionContractError,
  type RoomHistoryFragment,
  type RoomHistoryOrigin,
  type RoomLifecycleExecutionInput,
} from './lifecycle';
export {
  assessRoomActionPlacements,
  assembleRoomActionRoster,
  type RoomActionContact,
  type TimedPickupDueContact,
  type RoomActionProposal,
  type RoomActionRoster,
  type RoomActionRosterIssue,
  type RoomActionRow,
  type RoomActionRowLabel,
  type RoomActionBounds,
  type RoomEventPoint,
} from './room-actions';
export {
  appendSteadyGrowthTimelineEffects,
  appendTranscendentEmbryoTimelineEffects,
  assembleRoomLifecycleTimeline,
  scopeRoomLifecycleTimeline,
  type RoomLifecycleTimeline,
  type RoomLifecycleTimelineInput,
} from './room-actions';
export {
  type EncounterPhaseCandidateSupport,
  type EncounterCandidateExclusion,
  type EncounterRequirementEvidence,
  type EncounterPhaseSequenceStatus,
  encounterCompositionView,
  type EncounterCompositionPhase,
  type EncounterCompositionView,
  encounterPhaseAuthoringDomainForRoom,
  type EncounterPhaseAuthoringDomain,
  type EncounterPhaseAuthoringOwner,
  type EncounterPhaseAuthoringRoomOptions,
  encounterCustomizationFindingFacts,
  encounterResolutionContext,
  resolveEncounterAuthoringProfile,
  type EncounterCustomizationFindingFacts,
  type EncounterResolutionContext,
  type EncounterResolutionRoomFacts,
  type GeneratedEncounterAssessment,
  type InfiniteRosterAssessment,
  type GeneratedEncounterCandidateCapability,
  type InfiniteRosterCandidateCapability,
  type ResolvedEncounterPhase,
  playedEncounterPhaseKeys,
} from './encounters';
export {
  observedEncounterCustomizationForProjectEvaluationAssembly,
  type ObservedEncounterCustomization,
  type ObservedEncounterPhase,
} from './encounters/encounter-inverse';
export {
  composeBiomeHistory,
  composeBiomeHistoryPrefix,
  HistoryFoldContractError,
  foldHistoryEvents,
  projectBiomeEncounterKeyCounts,
  projectEncounterPreparationRoomWindow,
  projectRouteEncounterKeyCounts,
  type CanonicalBiomeHistory,
  type EncounterHistoryEntry,
  type HistoryEvent,
  type HistoryLedgers,
  type HistoryStateView,
  type BiomeHistoryPrefix,
  type RoomAppearanceHistoryEntry,
} from './history';
export {
  evaluateBiomeRoomGeneration,
  evaluateTakeoverPrebossBatchCandidate,
  type ForcePressureLedgerEntry,
  type GeneratedRoomGenerationValidation,
  type RoomGenerationExclusionEvidence,
  type TakeoverPrebossBatchCandidateSupport,
} from './generation';
export {
  evaluateBiomeRewards,
  type BiomeRewardSimulation,
  type PhantomExitSettlement,
  type RerollSettlement,
  type RerollSurfaceSettlement,
  type FigLeafPhaseCandidateSupport,
  type GorgonPhaseCandidateSupport,
  type NemesisRandomEventAssessment,
  type NemesisRandomEventCandidateSupport,
  type NemesisRandomEventFamily,
  type NemesisRandomEventFamilyRefusal,
  type CountedRewardDraw,
  type CountedRewardOwnerAddress,
  type RewardBranch,
  type TargetRewardHistoryCheckpoint,
  type RunStateAvailability,
  type RunStateOwner,
  type RunStateSnapshot,
  type RunStateClock,
  type RunStateEffectState,
  type RunStateStatus,
} from './rewards';
export {
  heldKeepsakeRanks,
  keepsakesAfterCurrentKeepsakeAdvance,
  snapshotTraitInventory,
} from './rewards/run-state-conformance';
export { runStateStores, type RunStateStore } from './rewards/run-state-stores';
export {
  materializeBiome,
  materializeBiomePrefix,
  BiomeMaterializationContractError,
  type CanonicalAuthoredRoom,
  type RequiredRewardDrop,
  type CanonicalAdditionalContinuation,
  type CanonicalBatch,
  type CanonicalBiome,
  type CanonicalDecision,
  type CanonicalHubDecision,
  type CanonicalHubTarget,
  type CanonicalHubVisit,
  type CanonicalLocalVisitRoom,
  type CanonicalTarget,
  type CanonicalTargetContinuation,
  authoredBatchEnteredRewardStores,
  canonicalBatchEnteredRewardStores,
  clockworkDoorGoalsRemaining,
  type BatchEnteredRewardStores,
  type SharedRewardStoreForcedBy,
  fieldsBatchFacts,
  fieldsBatchOwnsCageOutcome,
  type MaterializedBiomePrefix,
  targetContinuation,
  type FieldsBatchFacts,
} from './materialization';
export {
  type FindingCode,
  type FindingEvidenceValue,
  type RoomActionOrderEvidence,
  type SemanticFinding,
  isRequiredMissingInputFinding,
  roomActionOrderEvidence,
} from './model';
export {
  type AcquisitionConversionCandidateCapability,
  type ForfeitOnionCapability,
} from './rewards/acquisition/artifacts';
export { type HexActivationCandidateCapability } from './hex-activation';
export {
  type HermesShrineCandidateCapability,
  type HermesShrinePlacementRefusal,
} from './commerce/hermes-shrine';
export {
  type StygianWellCandidateCapability,
  type StygianWellPlacementRefusal,
} from './commerce/stygian-well';
export {
  type ChaosCandidateCapability,
  type ZagreusContractCandidateCapability,
} from './generation/candidate-artifacts';
export {
  type ChallengeSwitchInteraction,
  type ChallengeSwitchEncounterInteraction,
  type ChallengeSwitchOutcomeInteraction,
  type LockedDoorsInteraction,
  type UnlockExitEncounterInteraction,
  type RoomObjectInteractions,
} from './commerce/object-interactions';
export {
  challengeSwitchPlacementFindingIssue,
  eliteChallengeAttributeOptions,
  type ChallengeSwitchKindGate,
  type ChallengeSwitchPlacementIssue,
  type EliteChallengeIssue,
} from './commerce/challenge-switch';
export {
  assertProjectEvaluationAssembly,
  countedRewardTypeDomain,
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  forfeitOnionCandidateForProjectEvaluationAssembly,
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  phantomExitSettlementForProjectEvaluationAssembly,
  rerollSettlementForProjectEvaluationAssembly,
  clockedTraitPickupPlacementForProjectEvaluationAssembly,
  attestClockedTraitPickupPlacementForProjectEvaluationAssembly,
  blockedOccurrenceRoomForProjectEvaluationAssembly,
  keepsakeEquipResultCandidateForProjectEvaluationAssembly,
  levelResolutionCandidateForProjectEvaluationAssembly,
  traitOfferCandidateForProjectEvaluationAssembly,
  isInventoryOfferActiveForProjectEvaluationAssembly,
  shopOfferAssessmentForProjectEvaluationAssembly,
  purgingPoolCandidateForProjectEvaluationAssembly,
  hermesShrineCandidateForProjectEvaluationAssembly,
  stygianWellCandidateForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
  challengeSwitchEncounterSupportForProjectEvaluationAssembly,
  unlockExitEncounterSupportForProjectEvaluationAssembly,
  chaosCandidateForProjectEvaluationAssembly,
  zagreusContractCandidateForProjectEvaluationAssembly,
  encounterPhaseCandidateSupportForProjectEvaluationAssembly,
  generatedEncounterSupportForProjectEvaluationAssembly,
  infiniteRosterSupportForProjectEvaluationAssembly,
  encounterPhaseFigLeafSupportForProjectEvaluationAssembly,
  encounterPhaseGorgonSupportForProjectEvaluationAssembly,
  nemesisRandomEventCandidateSupportForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  reachedEncounterPhasesForProjectEvaluationAssembly,
} from './evaluation/project-evaluation-assembly';
export {
  hubStaysForProjectEvaluationAssembly,
  rerollPressForProjectEvaluationAssembly,
  rerollSpendAllowanceForProjectEvaluationAssembly,
  rerollSurfaceForProjectEvaluationAssembly,
  type HubBoardPress,
  type HubStayDoor,
  type HubStaySettlement,
  type HubStays,
  type RerollSpend,
  type RerollSpendAllowance,
  type ScreenRerollAllowance,
  type ScreenRerollSpend,
} from './evaluation/reroll-authoring';
export {
  hubBoardDrawPositions,
  type HubBoardSlotDraw,
} from './rewards/biome/generation/hub-board-order';
export {
  roomObjectAnchorSlotsForProjectEvaluationAssembly,
  ROOM_ANCHOR_OBJECT_ORDER,
  type RoomAnchorFullRefusal,
  type RoomAnchorObject,
  type RoomAnchorObjectKind,
  type RoomAnchorSlot,
  type RoomAnchorSlotChoice,
  type RoomAnchorSlots,
} from './evaluation/room-object-anchors';
export {
  chaosGatePositionForProjectEvaluationAssembly,
  type ChaosGatePositionAuthoring,
} from './evaluation/chaos-gate-authoring';
export {
  roomLayoutAuthoringForProjectEvaluationAssembly,
  type RoomLayoutAuthoring,
} from './evaluation/room-layout-authoring';
export type {
  RoomArrival,
  RoomEntryOption,
  RoomEntryPoint,
  RoomLayoutDerivation,
  RoomLayoutEntry,
  RoomLayoutFlip,
} from './room-layout/derivation';
export type { RoomLayoutSettlement } from './room-layout/settlement';
export { layoutWithEntry, layoutWithFlip, roomEntryOptions } from './room-layout/choices';
export {
  hubDepartureSnapshotForProjectEvaluationAssembly,
  runStateSnapshotForProjectEvaluationAssembly,
} from './evaluation/run-state-query';
export {
  goldLedgerForProjectEvaluationAssembly,
  livePurchaseQuoteForProjectEvaluationAssembly,
  type GoldLedger,
  type LivePurchaseQuote,
  type GoldPurchaseAvailability,
  type GoldRoomAvailability,
  type GoldUnavailableReason,
} from './evaluation/gold-query';
export { roomActionResetsForProjectEvaluationAssembly } from './evaluation/room-action-reset';
export {
  hubActionPhrasesForProjectEvaluationAssembly,
  roomActionPhrasesForProjectEvaluationAssembly,
  roomActionVerb,
  type ActionDoor,
  type ActionOrigin,
  type ActionPhrase,
  type ActionPlace,
  type ActionQualifiers,
  type ActionSubject,
  type ActionVerb,
  type HubActionPhrase,
  type RoomActionPhrases,
} from './evaluation/action-phrases';
export {
  ENCOUNTER_OUTCOME_CHOICE_TIED_TO_FIGHT,
  encounterOutcomesForProjectEvaluationAssembly,
  type EncounterOutcome,
  type EncounterOutcomeChoice,
  type EncounterOutcomeHost,
} from './evaluation/encounter-outcome';
export {
  spawnedLootForProjectEvaluationAssembly,
  type ActionSpawn,
  type RoomSpawnedLoot,
  type SpawnCause,
  type SpawnMoment,
  type SpawnUnlock,
  type SpawnMomentKind,
  type SpawnedLootItem,
  type SpawnedLootPlacement,
  type SpawnedLootReward,
  type SpawnedLootSource,
} from './evaluation/spawned-loot';
export {
  liveRoomForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  timedPickupPlacementForProjectEvaluationAssembly,
  type TimedPickupPlacementCommand,
  type LiveArtificerPick,
  type LiveGap,
  type LivePickup,
  type LivePosition,
  type LiveRoom,
  type LiveSeaStarPick,
  type LiveStagedChoice,
  type LiveStagedPicker,
  type LiveVerb,
  type LiveVerbChoice,
  type LiveRerollTarget,
  type LiveWheelPick,
} from './evaluation/live-room';
export {
  liveRoomMapForProjectEvaluationAssembly,
  type LiveMapEntry,
  type LiveMapFoe,
  type LiveMapItem,
  type LiveMapMoment,
  type LiveMapPart,
  type LiveMapThing,
  type LiveRoomMap,
  type RoomMapSpot,
} from './evaluation/live-room-map';
export { GoldLedgerContractError } from './commerce/gold/ledger';
export type {
  GoldBalance,
  GoldGainEntry,
  GoldMoments,
  GoldPurchasePrice,
  GoldRoomSpending,
  GoldRunStart,
} from './commerce/gold/route-ledger';
export type {
  GoldEstimate,
  GoldEstimateBasis,
  GoldFightAttribution,
  GoldFightSource,
  GoldGain,
} from './commerce/gold/gain-context';
export type {
  GoldBetSummary,
  GoldFightSourceAmount,
  GoldFightSummary,
  GoldRoomEntrySummary,
  GoldRowSummary,
} from './commerce/gold/fight-gold';
export type { GoldAmount } from './commerce/gold/prices';
export { evaluateBiome, materializedBiomePrefixCoveragePoint } from './evaluation/biome-evaluation';
export { simulateProject, simulateProjectAssembly } from './evaluation/project';
export { startInstallationAt } from './start-installation/start-point';
export { planEndAvailability, type PlanEndAvailability } from './plan-end-availability';
export {
  authoredStartPointEligibility,
  startPointDomain,
  type AuthoredStartPointEligibility,
  type StartPointOption,
} from './start-installation/eligibility';
export type {
  StartInstallation,
  StartInstallationFamily,
  StartInstallationResult,
  StartInstallationUnavailableReason,
  StartPoint,
} from './start-installation/model';
export type {
  BiomeEvaluationPoint,
  CompleteValidBiomeProjectEvaluation,
  EndedBiomeProjectEvaluation,
  PublishedBiomeEvaluation,
  ProjectBiomeEvaluation,
  ProjectEvaluation,
  ProjectEvaluationAssembly,
  ProjectRouteEvaluation,
  RoomStopAnchor,
  RoomStopCoverage,
} from './evaluation/evaluation-products';
export { transcendentEmbryoBlessingValues } from './keepsakes/trait-effects';
export {
  assessTraitOffer,
  assessTraitOfferComposition,
  assessSelectedTargetedAcquisition,
  attachTraitHistory,
  assessTraitOption,
  traitCandidates,
  traitOfferStartingOutcome,
  isPomEligibleTrait,
  isPomUpgradeTarget,
  hasEffectiveInRunUpgrade,
  assessRansom,
  advancePickupProducerProgress,
  assessNaturalSelectionTargets,
  targetedAcquisitionTargetKeys,
  createTraitHistoryState,
  foldTraitHistoryEvents,
  evaluateReachedTraitOffer,
  recordReachedTraitOffer,
  recordAspectStartingTrait,
  boonRarityFactsForOffer,
  recordReachedLevelResolution,
  type TraitAssessment,
  type TraitOfferCompositionAssessment,
  type TraitReplacementTransition,
  type TraitFindingCode,
  type TraitHistoryState,
  type RansomAssessment,
  type SelectedTraitOfferAssessment,
  type ResolvedTraitOfferSource,
  type TraitOfferEvent,
  type TraitHistoryEvent,
  type TraitLevelMutationEvent,
  type SelectedLevelResolutionAssessment,
  type LevelResolutionFindingCode,
  type TraitCandidateAssessment,
} from './traits';
export {
  persephoneLevelRolls,
  type PersephoneLevelRoll,
  resolveTraitOfferOptionLevel,
  type TraitOfferOptionLevelResolution,
  type TraitOfferOptionLevelResolutionInput,
} from './traits/offer-levels';
export {
  prepareRouteStartTraitRequirements,
  type RouteStartTraitRequirements,
} from './traits/authoring/route-start-requirements';
export type { AssessmentIssue } from './assessment-issue';
export { assessmentRepairOwner, findingsAddedSince } from './finding-regions';

export {
  settleProjectEdit,
  type ProjectEditSettlement,
  type RemovedHubRerolls,
  type RemovedStaleRoomActions,
  type SettlementFault,
  type ProjectEvaluator,
} from './edit-settlement';
export {
  settleProjectEdits,
  type ProjectEditsSettlement,
  type ProjectEditsSettlementOptions,
} from './edit-sequence';
export {
  collectRequiredItems,
  nextRequiredPlacement,
  type CollectedRequiredItems,
  type CollectRequiredOptions,
  type CollectRequiredStop,
  type NextRequiredPlacement,
  type RequiredPlacement,
} from './collect-required';
export type { RequirementEvaluationEvidence } from '../requirements/evidence';
export type { RewardOfferExclusionReason } from './rewards/offer-exclusions';
export type { PhantomPlaceholderExclusion } from './generation/phantom-exit';
export { chaosGateHosted } from './generation/additional-exits';
export {
  DoorPreviewContractError,
  forfeitOnions,
  resolveDoorPreview,
  runStateHidesDoorRewards,
  type DoorPreview,
  type DoorPreviewInput,
  type ForfeitOnionOwner,
  type ForfeitOnions,
} from './generation/door-preview';
export type {
  ChaosGateHostRefusal,
  ChaosGateRefusal,
  PurgingPoolPlacementRefusal,
  ResourcePlacementRefusal,
  RoomFeatureRefusal,
  ZagreusContractRefusal,
} from './room-feature-refusals';
