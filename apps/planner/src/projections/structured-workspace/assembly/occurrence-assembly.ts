import { previousRunToolSentences } from '../interactions/previous-runs';
import { roomFeatureRefusalSentences } from '@planner/projections/roomObjectPlacementCopy';
import { challengeSwitchKindLabel } from '@planner/projections/challengeSwitchCopy';
import { assembleLockedDoors, assembleUnlockExitEncounters } from './locked-doors-assembly';
import { assembleRoomObjectSlots } from './room-object-slots-assembly';
import { assembleRoomLayout } from './room-layout-assembly';
import { assembleRoomMap } from './room-map-assembly';
import { assembleChallengeSwitch } from './challenge-switch-assembly';
import {
  resolveEntryDeclaration,
  routeErisHost,
  routeHasKeepsakeRack,
  type ResolvedRoutePosition,
} from '@run-planner/engine/authored-project';
import {
  createAdditionalExitAddress,
  createJudgmentArcanaAddress,
  createFigurineArcanaAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createRoomFeatureAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createKeepsakeEquipResultAddress,
  semanticAddressKey,
  roomActionKey,
  createPostbossKeepsakeSelectionAddress,
  createRoomRunStateCheckpointAddress,
  type BiomeAddress,
  type AcquisitionSiteAddress,
  type EncounterPhaseAddress,
  type RoomOccurrence,
  type OccurrenceAddress,
  type RoomRunStateCheckpointAddress,
  type TraitOfferAddress,
  type LevelResolutionAddress,
  type KeepsakeEquipResultAddress,
} from '@run-planner/engine/authored-project';
import type { WorkspaceRunStateLauncher } from '../contracts/run-state';
import type { WorkspaceRoomActionProposal, WorkspaceRoomActions } from '../contracts/timeline';
import type { WorkspaceOccurrenceWorkbenchNode, WorkspaceDoorReward } from '../contracts/structure';
import type {
  WorkspaceFindingControl,
  WorkspaceMarker,
  WorkspaceRoomTab,
} from '../contracts/navigation';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import type {
  CanonicalAuthoredRoom,
  EncounterPhaseSequenceStatus,
  FigLeafPhaseCandidateSupport,
  GorgonPhaseCandidateSupport,
  FieldsBatchFacts,
  LiveRoom,
  RunStateAvailability,
  RunStateSnapshot,
  SelectedLevelResolutionAssessment,
} from '@run-planner/engine/simulation';
import { summarizeRewardOffer } from '@planner/projections/rewards/rewardOfferSummary';
import { requireWorkspaceRoom as requireRoom } from './catalog-room';
import {
  candidateRoomIcon,
  candidateRoomNumber,
  occurrenceRoomIcon,
  sharedRoomIconNumber,
} from '../presentation/room-icon';
import { roomPlace } from '../presentation/room-location';
import {
  StructuredWorkspaceProjectionContractError,
  type WorkspaceBossDoorRewardStoreControl,
  type WorkspaceInteractionChoice,
  type WorkspaceRoomPickerControl,
  type WorkspaceRoomSummary,
} from '../contract';
import { workspaceRewardStoreLabel } from './reward-labels';

/**
 * The boss-door pool variant the biome assembler admits, before this assembly
 * attaches the row's presentation copy and the editor's marker.
 */
export type WorkspaceBossDoorRewardStoreInput =
  | {
      readonly kind: 'editor';
      readonly address: import('@run-planner/engine/authored-project').BatchRewardStoreAddress;
      readonly selected?: string;
      readonly storeChoices: readonly WorkspaceInteractionChoice<string>[];
    }
  | { readonly kind: 'fixed'; readonly storeKey: string }
  | { readonly kind: 'ignored'; readonly storeKey?: string };
import type { WorkspaceRewardControl } from '../contracts/rewards';
import type { WorkspaceRoomLocal } from '../contracts/locals';
import type { WorkspaceOccurrenceInteractionRequirement } from '../interactions/interaction-requirements';
import {
  workspaceLocalDetailMarkers,
  workspaceOccurrenceOwnedMarkers,
  workspaceRoomPlacementMarkers,
  workspaceRoomFeatureMarkers,
} from '../navigation/marker-ownership';
import type { WorkspaceMarkerDestinationEmitter } from '../navigation/marker-builder';
import {
  type WorkspaceDerivedAcquisitionEntry,
  type WorkspaceOccurrenceProjectionFacts,
} from './occurrence-reward-assembly';
export type { WorkspaceOccurrenceProjectionFacts } from './occurrence-reward-assembly';
import { assembleOccurrenceRewardLocal } from './occurrence-room-facts';
import {
  assembleOccurrenceActions,
  roomTabForPhase,
  rewardChildMarkers,
  traitOfferMarkers,
} from './occurrence-actions-assembly';
import { assembleOccurrenceFeatures } from './occurrence-features-assembly';
import { projectRoomLive } from './occurrence-live-projection';
import { occurrenceActionLabelParts } from './occurrence-action-label';
import { workspaceScreenRerollSource } from './screen-reroll-assembly';
import { assemblePhantomExit } from './phantom-exit-assembly';
import { assembleWheelRerolls, rerollMovedOnTimeline } from './reroll-assembly';
import { occurrenceInteractionRequirements } from './occurrence-interaction-requirements';
import { roomWorkbenchPresentation, workspaceDoorsTimelineTab } from './occurrence-room-workbench';
import { resourceOutcomeLabel } from './resource-labels';

function offerRewardRewards(
  input: WorkspaceOccurrenceAssemblyInput,
  room: ReturnType<typeof requireRoom>,
  roomLocal: WorkspaceRoomLocal,
  controls: readonly WorkspaceRewardControl[],
): readonly WorkspaceDoorReward[] {
  // One Preboss declaration can materialize as either its declared Shop or a
  // takeover-owned free-reward peer. The authored occurrence selects that
  // producer mode, while the declaration still owns the counted reward domain.
  const binding =
    input.occurrence.state.kind === 'freeReward'
      ? ({ kind: 'incomingReward' } as const)
      : room.offerRewardBinding;
  switch (binding.kind) {
    case 'none': {
      // A Shop door carries no reward offer; it names the Shop itself.
      if (room.incomingReward.kind !== 'shop') return Object.freeze([]);
      const shop = input.catalog.rewards.rewardTypes.byKey[room.incomingReward.rewardType];
      if (shop === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${room.gameName} declares unknown shop reward type ${room.incomingReward.rewardType}`,
        );
      }
      return Object.freeze([
        Object.freeze({
          key: 'incoming',
          label: 'Door reward',
          marker: input.markerDestinations.marker(
            createIncomingRewardAddress(input.biome, input.occurrence.occurrenceId),
          ),
          offer: null,
          rewardType: room.incomingReward.rewardType,
          summary: shop.label,
        }),
      ]);
    }
    case 'incomingReward': {
      if (roomLocal.kind === 'none') return Object.freeze([]);
      // A Clockwork Goal door shows the goal itself; its counted reward stays dormant.
      if (roomLocal.kind === 'incomingReward' && roomLocal.clockworkReward === 'goal') {
        const goal = input.catalog.rewards.rewardTypes.byKey.ClockworkGoal;
        if (goal === undefined) {
          throw new StructuredWorkspaceProjectionContractError(
            'the catalog declares no ClockworkGoal reward type',
          );
        }
        return Object.freeze([
          Object.freeze({
            ...(input.clockworkGoalsRemaining === undefined
              ? {}
              : { clockworkGoalsRemaining: input.clockworkGoalsRemaining }),
            key: 'incoming',
            label: 'Door reward',
            marker: roomLocal.control.marker,
            offer: null,
            summary: goal.label,
          }),
        ]);
      }
      if (roomLocal.kind === 'fixed') {
        return Object.freeze([
          Object.freeze({
            ...(roomLocal.control === undefined ? {} : { control: roomLocal.control }),
            key: 'incoming',
            label: 'Door reward',
            marker: roomLocal.marker,
            offer: roomLocal.offer,
            summary: roomLocal.summary,
          }),
        ]);
      }
      if (roomLocal.kind !== 'incomingReward') return Object.freeze([]);
      const incomingAddress = createIncomingRewardAddress(
        input.biome,
        input.occurrence.occurrenceId,
      );
      const control = controls.find(
        (candidate) =>
          semanticAddressKey(candidate.owner.address) === semanticAddressKey(incomingAddress),
      );
      if (control === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${semanticAddressKey(incomingAddress)} has no projected incoming reward control`,
        );
      }
      return Object.freeze([
        Object.freeze({
          control,
          key: 'incoming',
          label: 'Door reward',
          marker: control.marker,
          offer: control.offer,
          summary: roomLocal.summary,
        }),
      ]);
    }
    case 'localRewardGroup': {
      const group = room.localChildren.find((child) => child.key === binding.groupKey);
      if (group?.kind !== 'boundedRewardSlots' || group.offerRewardCapability !== 'fieldsCages') {
        throw new StructuredWorkspaceProjectionContractError(
          `${room.gameName} offer reward group ${binding.groupKey} has no projected group`,
        );
      }
      const rewards: WorkspaceDoorReward[] = [];
      for (const [index, slotKey] of group.slotKeys.entries()) {
        const address = createLocalRewardAddress(
          input.biome,
          input.occurrence.occurrenceId,
          group.key,
          slotKey,
        );
        const control = controls.find(
          (candidate) =>
            semanticAddressKey(candidate.owner.address) === semanticAddressKey(address),
        );
        if (control === undefined) break;
        rewards.push(
          Object.freeze({
            badge: `C${index + 1}`,
            control,
            key: slotKey,
            label: `Cage ${index + 1}`,
            marker: control.marker,
            offer: control.offer,
            summary:
              control.offer === null
                ? 'Choose reward'
                : summarizeRewardOffer(input.catalog, control.offer),
          }),
        );
      }
      return Object.freeze(rewards);
    }
  }
}

/** Exact authored/evaluated inputs for one room-local workspace product. */
export interface WorkspaceOccurrenceAssemblyInput {
  readonly structuralPlacementRepairs: (
    owner: OccurrenceAddress,
    order: readonly import('@run-planner/engine/authored-project').RoomActionReference[],
  ) => readonly import('../contracts/timeline').WorkspaceGeneratedPickupPlacementRepair[];
  readonly roomActionPlacementRoster: (
    owner: OccurrenceAddress,
    roster: import('@run-planner/engine/simulation').RoomActionRoster,
  ) => import('@run-planner/engine/simulation').RoomActionRoster;
  readonly configuredRivalsRank: number;
  readonly routePosition: ResolvedRoutePosition;
  /** Closed declaration-owned map domain for an Anomaly replacement in this biome. */
  readonly anomalyReplacementRoomGameNames?: readonly string[];
  readonly biome: BiomeAddress;
  /**
   * Present for any room with a boss door. The caller owns the declaration
   * predicate and the policy bound; this assembly only turns the admitted
   * variant into its room-summary row and registers the editor's marker.
   */
  readonly bossDoorRewardStore?: WorkspaceBossDoorRewardStoreInput;
  readonly catalog: Catalog;
  /** The findings an owner carries, for routing a row to the control that repairs them. */
  readonly findingsFor?: (
    owner: import('@run-planner/engine/authored-project').SemanticAddress,
  ) => readonly import('@run-planner/engine/simulation').SemanticFinding[];
  /** The engine's reroll surfaces and pool, for a ship room's wheel rerolls. */
  readonly rerollSource?: import('./reroll-assembly').WorkspaceRerollSource;
  /** Names this room's door and cage reroll targets in its Timeline rows. */
  readonly rerollTargetLabel?: import('./occurrence-action-label').WorkspaceDoorRerollTargetLabel;
  /** Names this room's doors and the Fields cages behind them, on its live door chips. */
  readonly doorNames?: import('./occurrence-live-projection').WorkspaceLiveDoorNames;
  /** This room's placed presses, which its live presses read the reward they roll away from. */
  readonly placedPresses?: readonly import('./occurrence-live-projection').WorkspaceLivePlacedPress[];
  /** The engine settlement of this room's hidden door, when it declares one. */
  readonly phantomExitSettlement?: (
    owner: import('@run-planner/engine/authored-project').PhantomExitAddress,
  ) => import('@run-planner/engine/simulation').PhantomExitSettlement | undefined;
  /** Whether an owner lies past the plan's end, such as the end room's hidden door. */
  readonly pastPlanEndAt?: (
    owner: import('@run-planner/engine/authored-project').SemanticAddress,
  ) => boolean;
  readonly encounterPhaseStatus: (
    phase: EncounterPhaseAddress,
  ) => EncounterPhaseSequenceStatus | undefined;
  readonly figLeafSupport?: (
    phase: EncounterPhaseAddress,
  ) => FigLeafPhaseCandidateSupport | undefined;
  readonly gorgonSupport?: (
    phase: EncounterPhaseAddress,
  ) => GorgonPhaseCandidateSupport | undefined;
  readonly evaluatedRoom?: CanonicalAuthoredRoom;
  /** Goals remaining shown on this room's Clockwork Goal door, from its batch. */
  readonly clockworkGoalsRemaining?: number;
  readonly preparedEncounterDefinitionKeysBySlot?: Readonly<Record<string, string>>;
  /** Shared decision-owned Fields derivation for this target occurrence. */
  readonly fieldsBatchFacts?: FieldsBatchFacts;
  readonly facts: WorkspaceOccurrenceProjectionFacts;
  readonly levelResolutionAssessment: (
    owner: LevelResolutionAddress,
  ) => SelectedLevelResolutionAssessment | undefined;
  readonly acquisitionConversionCandidate?: (
    owner: import('@run-planner/engine/authored-project').AcquisitionRoleAddress,
  ) =>
    import('@run-planner/engine/simulation').AcquisitionConversionCandidateCapability | undefined;
  readonly purgingPoolAssessment?: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').PurgingPoolCandidateCapability | undefined;
  readonly steadyGrowthOutcomes?: readonly import('@run-planner/engine/simulation').BiomeRewardSimulation['steadyGrowthOutcomes'][number][];
  readonly transcendentEmbryoOutcomes?: readonly import('@run-planner/engine/simulation').BiomeRewardSimulation['transcendentEmbryoOutcomes'][number][];
  readonly fountainRarityAssessment?: import('./occurrence-action-row-projection').WorkspaceOccurrenceActionsInput['fountainRarityAssessment'];
  readonly fountainRarityOutcome?: import('./occurrence-action-row-projection').WorkspaceOccurrenceActionsInput['fountainRarityOutcome'];
  readonly hermesShrineAssessment?: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').HermesShrineCandidateCapability | undefined;
  readonly stygianWellAssessment?: (
    owner: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').StygianWellCandidateCapability | undefined;
  readonly gold?: import('@run-planner/engine/simulation').GoldLedger;
  /** What can be done with the room's Shop, Shrine and Pedestal; undefined while unreached. */
  readonly roomObjectInteractions?: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomObjectInteractions | undefined;
  /** The room's challenge switch anchors and the objects on them. */
  readonly roomAnchorSlots?: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomAnchorSlots | undefined;
  /** The room's settled flip and entry with their choices; undefined while unreached. */
  readonly roomLayout?: (
    occurrence: OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').RoomLayoutAuthoring | undefined;
  /** Where the room's authored Chaos gate spawns as stored. */
  readonly chaosGatePosition?: import('../source-index').WorkspaceBiomeSource['chaosGatePosition'];
  /** The loot the room spawns on its own; undefined while unentered. */
  readonly spawnedLoot?: import('../source-index').WorkspaceBiomeSource['spawnedLoot'];
  readonly encounterOutcomes?: import('../source-index').WorkspaceBiomeSource['encounterOutcomes'];
  readonly roomActionPhrases?: import('../source-index').WorkspaceBiomeSource['roomActionPhrases'];
  /** What is live at each gap of the room's actions; undefined while unreached. */
  readonly roomLive?: import('../source-index').WorkspaceBiomeSource['roomLive'];
  /** Where each live thing stands, asked only when the room's map is shown. */
  readonly roomLiveMap?: import('../source-index').WorkspaceBiomeSource['roomLiveMap'];
  /** What is live at one position, with its verbs' results; asked when a verb menu opens. */
  readonly roomLiveAt?: import('../source-index').WorkspaceBiomeSource['roomLiveAt'];
  /** What a purchase not yet made would cost at one gap; asked for a shown price. */
  readonly roomPurchaseQuote?: import('../source-index').WorkspaceBiomeSource['roomPurchaseQuote'];
  /** Reset from here for each entry of the room's lifecycle Timeline. */
  readonly roomActionResets?: import('../source-index').WorkspaceBiomeSource['roomActionResets'];
  /** Whether a new Well or Pool reroll fits the run's reroll pool. */
  readonly rerollSpendAllowance?: import('../source-index').WorkspaceBiomeSource['rerollSpendAllowance'];
  /** A screen's next reroll and how far the pool at its point takes it. */
  readonly screenRerollAllowance?: import('../source-index').WorkspaceBiomeSource['screenRerollAllowance'];
  readonly isActiveTraitOffer: (owner: TraitOfferAddress) => boolean;
  /** Engine-published Timeline rows of the product this room's assessment stops at. */
  readonly blockingRowKeys?: ReadonlySet<string>;
  /** Where the walk stopped inside this room, when the assessment blocks in it. */
  readonly roomStop?: import('../source-index').WorkspaceRoomStop;
  readonly judgmentArcanaCapability?: (
    address: import('@run-planner/engine/authored-project').JudgmentArcanaAddress,
  ) =>
    { readonly inactiveArcanaKeys: readonly string[]; readonly requiredCount: number } | undefined;
  readonly figurineArcanaCapability?: (
    address: import('@run-planner/engine/authored-project').FigurineArcanaAddress,
  ) =>
    | {
        readonly inactiveArcanaKeys: readonly string[];
        readonly requiredCount: number;
        readonly rarity: import('@run-planner/engine/catalog-schema').TraitRarity;
      }
    | undefined;
  readonly keepsakeEquipResultSupported?: (address: KeepsakeEquipResultAddress) => boolean;
  readonly derivedAcquisitionEntries?: (
    site: AcquisitionSiteAddress,
  ) => readonly WorkspaceDerivedAcquisitionEntry[];
  readonly markerDestinations: WorkspaceMarkerDestinationEmitter;
  readonly occurrence: RoomOccurrence;
  /** The room's plan-end action, bound by the biome assembly. */
  readonly planEnd?: import('../contracts/structure').WorkspaceRoomPlanEnd;
  /** The walk stops before entering the room. */
  readonly notReached?: boolean;
  readonly runState: (owner: RoomRunStateCheckpointAddress) =>
    | { readonly availability: 'available'; readonly snapshot: RunStateSnapshot }
    | {
        readonly availability: 'unavailable';
        readonly reason?: RunStateAvailability['reason'];
      }
    | undefined;
  readonly resourceAuthoring?: import('../source-index').WorkspaceResourceAuthoring;
  readonly roomLocation?: import('../source-index').WorkspaceBiomeSource['roomLocation'];
  readonly startingReward?:
    import('@run-planner/engine/authored-project').AuthoredRewardState | null;
  /** Semantic entry ownership, independent of whether the entry room is selectable. */
  readonly isEntry?: boolean;
  readonly roomPicker?: WorkspaceRoomPickerControl;
}

/** Immutable occurrence-owned workspace products consumed by decision and Hub assembly. */
export interface WorkspaceOccurrenceAssembly {
  readonly node: WorkspaceOccurrenceWorkbenchNode;
  readonly occurrenceInteractionRequirements: readonly WorkspaceOccurrenceInteractionRequirement[];
  readonly roomControls: readonly WorkspaceRoomPickerControl[];
  readonly rewardControls: readonly WorkspaceRewardControl[];
  readonly runStateLaunchers: readonly WorkspaceRunStateLauncher[];
}

/**
 * A family can request one authored occurrence product without gaining access
 * to the biome-local lifecycle facts or marker registration builder.
 */
export interface WorkspaceOccurrenceAssemblyRequest {
  readonly anomalyReplacementRoomGameNames?: readonly string[];
  readonly evaluatedRoom?: CanonicalAuthoredRoom;
  /** Present only for a Clockwork Goal door target. */
  readonly clockworkGoalsRemaining?: number;
  /** Present only when this occurrence belongs to a configured Fields batch. */
  readonly fieldsBatchFacts?: FieldsBatchFacts;
  readonly occurrence: RoomOccurrence;
  /** Semantic entry ownership, independent of whether the entry room is selectable. */
  readonly isEntry?: boolean;
  readonly roomPicker?: WorkspaceRoomPickerControl;
}

export type WorkspaceOccurrenceAssembler = (
  input: WorkspaceOccurrenceAssemblyRequest,
) => WorkspaceOccurrenceAssembly;

/**
 * A row's moves as the walk reads them: a move earlier, to a gap the walk reached, stands only
 * where the live room moves the row there; any other move keeps the roster's structural verdict.
 */
function walkedMoves(
  roomActions: Pick<WorkspaceRoomActions, 'proposals' | 'rows'>,
  live: LiveRoom,
): readonly WorkspaceRoomActionProposal[] {
  const ranks = new Map(roomActions.rows.map((row) => [row.key, row.rank]));
  return Object.freeze(
    roomActions.proposals.map((proposal) => {
      const key = roomActionKey(proposal.reference);
      const rank = ranks.get(key);
      const gap = proposal.anchorIndex;
      if (
        proposal.kind !== 'move' ||
        !proposal.structurallyAuthorable ||
        gap === undefined ||
        rank === null ||
        rank === undefined ||
        gap >= rank - 1 ||
        gap > live.frontier
      )
        return proposal;
      const moved = live.gaps[gap]?.items.some((item) =>
        item.verbs.some(
          (verb) =>
            verb.reference !== undefined &&
            roomActionKey(verb.reference) === key &&
            verb.commands?.[0]?.kind === 'MoveRoomAction',
        ),
      );
      return moved === true
        ? proposal
        : Object.freeze({
            ...proposal,
            structurallyAuthorable: false,
            explanations: Object.freeze([]),
            unreached: true as const,
          });
    }),
  );
}

export function assembleWorkspaceOccurrence(
  input: WorkspaceOccurrenceAssemblyInput,
): WorkspaceOccurrenceAssembly {
  const { occurrence } = input;
  const room = resolveEntryDeclaration(
    requireRoom(input.catalog, occurrence.gameName),
    input.routePosition,
  );
  const address = createOccurrenceAddress(input.biome, occurrence.occurrenceId);
  const entered = input.evaluatedRoom?.entered ?? false;
  const authoredChaosGate = occurrence.additionalExits?.find((exit) => exit.kind === 'chaos');
  const chaosGatePosition =
    authoredChaosGate === undefined
      ? undefined
      : input.chaosGatePosition?.(
          createAdditionalExitAddress(input.biome, occurrence.occurrenceId, authoredChaosGate.key),
        );
  const roomControls =
    input.roomPicker === undefined ? Object.freeze([]) : Object.freeze([input.roomPicker]);
  const screenRerollAllowance = input.screenRerollAllowance;
  const rewardLocal = assembleOccurrenceRewardLocal(
    {
      ...(screenRerollAllowance === undefined
        ? {}
        : {
            screenRerolls: workspaceScreenRerollSource({
              catalog: input.catalog,
              occurrence: address,
              screenRerollAllowance,
            }),
          }),
      configuredRivalsRank: input.configuredRivalsRank,
      routePosition: input.routePosition,
      biome: input.biome,
      catalog: input.catalog,
      encounterPhaseStatus: input.encounterPhaseStatus,
      ...(input.preparedEncounterDefinitionKeysBySlot === undefined
        ? {}
        : { preparedEncounterDefinitionKeysBySlot: input.preparedEncounterDefinitionKeysBySlot }),
      ...(input.figLeafSupport === undefined ? {} : { figLeafSupport: input.figLeafSupport }),
      ...(input.gorgonSupport === undefined ? {} : { gorgonSupport: input.gorgonSupport }),
      ...(input.evaluatedRoom === undefined ? {} : { evaluatedRoom: input.evaluatedRoom }),
      ...(input.fieldsBatchFacts === undefined ? {} : { fieldsBatchFacts: input.fieldsBatchFacts }),
      facts: input.facts,
      levelResolutionAssessment: input.levelResolutionAssessment,
      ...(input.acquisitionConversionCandidate === undefined
        ? {}
        : { acquisitionConversionCandidate: input.acquisitionConversionCandidate }),
      isActiveTraitOffer: input.isActiveTraitOffer,
      ...(input.derivedAcquisitionEntries === undefined
        ? {}
        : { derivedAcquisitionEntries: input.derivedAcquisitionEntries }),
      markerDestinations: input.markerDestinations,
      occurrence: input.occurrence,
      ...(input.startingReward === undefined ? {} : { startingReward: input.startingReward }),
    },
    room,
  );
  const { encounterPhases, roomLocal, rewardControls: allRewardControls } = rewardLocal;
  const offerRewardRewardsForRoom = offerRewardRewards(input, room, roomLocal, allRewardControls);
  const featureAssembly = assembleOccurrenceFeatures(
    {
      biome: input.biome,
      catalog: input.catalog,
      ...(chaosGatePosition === undefined ? {} : { chaosGatePosition }),
      facts: input.facts,
      ...(input.hermesShrineAssessment === undefined
        ? {}
        : { hermesShrineAssessment: input.hermesShrineAssessment }),
      markerDestinations: input.markerDestinations,
      occurrence: input.occurrence,
      rewardControls: allRewardControls,
      ...(input.purgingPoolAssessment === undefined
        ? {}
        : { purgingPoolAssessment: input.purgingPoolAssessment }),
      ...(input.stygianWellAssessment === undefined
        ? {}
        : { stygianWellAssessment: input.stygianWellAssessment }),
    },
    room,
    encounterPhases,
    roomLocal,
  );
  const { chaosSpawn, zagreusSpawn } = featureAssembly;
  const { features } = featureAssembly;
  const spawnedLoot = input.spawnedLoot?.(
    createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
  );
  const encounterOutcomes = input.encounterOutcomes?.(
    createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
  );
  const actionPhrases = input.roomActionPhrases?.(
    createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
  );
  const actionAssembly = assembleOccurrenceActions({
    roomActionPlacementRoster: input.roomActionPlacementRoster,
    ...(spawnedLoot === undefined ? {} : { spawnedLoot }),
    ...(encounterOutcomes === undefined ? {} : { encounterOutcomes }),
    ...(actionPhrases === undefined ? {} : { actionPhrases }),
    biome: input.biome,
    catalog: input.catalog,
    encounterPhaseStatus: input.encounterPhaseStatus,
    ...(input.evaluatedRoom === undefined ? {} : { evaluatedRoom: input.evaluatedRoom }),
    markerDestinations: input.markerDestinations,
    occurrence: input.occurrence,
    runState: input.runState,
    ...(input.steadyGrowthOutcomes === undefined
      ? {}
      : { steadyGrowthOutcomes: input.steadyGrowthOutcomes }),
    ...(input.transcendentEmbryoOutcomes === undefined
      ? {}
      : { transcendentEmbryoOutcomes: input.transcendentEmbryoOutcomes }),
    ...(input.fountainRarityAssessment === undefined
      ? {}
      : { fountainRarityAssessment: input.fountainRarityAssessment }),
    ...(input.fountainRarityOutcome === undefined
      ? {}
      : { fountainRarityOutcome: input.fountainRarityOutcome }),
    ...(input.derivedAcquisitionEntries === undefined
      ? {}
      : { derivedAcquisitionEntries: input.derivedAcquisitionEntries }),
    ...(input.stygianWellAssessment === undefined
      ? {}
      : { stygianWellAssessment: input.stygianWellAssessment }),
    ...(input.purgingPoolAssessment === undefined
      ? {}
      : { purgingPoolAssessment: input.purgingPoolAssessment }),
    ...(input.gold === undefined ? {} : { gold: input.gold }),
    ...(input.blockingRowKeys === undefined ? {} : { blockingRowKeys: input.blockingRowKeys }),
    ...(input.roomStop === undefined ? {} : { roomStop: input.roomStop }),
    ...(input.rerollTargetLabel === undefined
      ? {}
      : { rerollTargetLabel: input.rerollTargetLabel }),
    controls: allRewardControls,
    encounterPhases,
    features,
    roomLabel: room.label,
    roomLocal,
  });
  const { runStateByTab, runStateLaunchers } = actionAssembly;
  const challengeSwitch = !input.facts.detailsActive
    ? undefined
    : assembleChallengeSwitch({
        catalog: input.catalog,
        occurrence,
        address,
        markerDestinations: input.markerDestinations,
        product: input.roomObjectInteractions?.(address)?.challengeSwitch,
      });
  const objectSlots = assembleRoomObjectSlots({
    catalog: input.catalog,
    address,
    product: input.roomAnchorSlots?.(address),
    switchKind: challengeSwitch?.kinds.find((kind) => kind.selected)?.kind,
    marker: (owner) => input.markerDestinations.marker(owner),
  });
  const roomLayout = assembleRoomLayout({
    address,
    room,
    occurrence,
    authoring: input.roomLayout?.(address),
    marker: (owner) => input.markerDestinations.marker(owner),
  });
  const roomMap = assembleRoomMap(
    input.catalog,
    room,
    {
      chaosGateSpawnPointIndex: chaosGatePosition?.spawnPointIndex,
      contractExit: input.facts.authoredAdditionalExitKeys.includes('zagreusContract'),
    },
    {
      shopOfferKeys: roomLocal.kind === 'shop' ? roomLocal.offers.map((offer) => offer.key) : [],
      contractPedestal: features.some((feature) => feature.kind === 'infernalContractPedestal'),
    },
  );
  const lockedDoorsProduct = input.facts.detailsActive
    ? input.roomObjectInteractions?.(address)?.lockedDoors
    : undefined;
  const unlockEncounters = assembleUnlockExitEncounters(
    input.catalog,
    address,
    occurrence,
    lockedDoorsProduct,
  );
  const lockedDoors = !input.facts.detailsActive
    ? undefined
    : assembleLockedDoors({
        catalog: input.catalog,
        occurrence,
        address,
        markerDestinations: input.markerDestinations,
        product: lockedDoorsProduct,
      });
  // The switch's use row carries the fight's outcome control; a door's press, its fight.
  const switchOutcome = challengeSwitch?.outcome;
  const assembledRoomActions =
    actionAssembly.roomActions === undefined ||
    (switchOutcome === undefined &&
      unlockEncounters.size === 0 &&
      !actionAssembly.roomActions.rows.some((row) => row.reference.kind === 'unlockExit'))
      ? actionAssembly.roomActions
      : Object.freeze({
          ...actionAssembly.roomActions,
          rows: Object.freeze(
            actionAssembly.roomActions.rows.map((row) => {
              if (row.reference.kind === 'interactChallengeSwitch' && switchOutcome !== undefined)
                return Object.freeze({ ...row, challengeSwitchOutcome: switchOutcome });
              if (row.reference.kind !== 'unlockExit') return row;
              const door = actionPhrases?.rows.get(row.key)?.subject;
              const unlockExitEncounter = unlockEncounters.get(row.key);
              return Object.freeze({
                ...row,
                unlockDoorLabel:
                  door?.kind === 'door' && 'index' in door ? `Door ${door.index}` : 'Door',
                ...(unlockExitEncounter === undefined ? {} : { unlockExitEncounter }),
              });
            }),
          ),
        });
  const pedestal = features.find(
    (
      feature,
    ): feature is Extract<
      (typeof features)[number],
      { readonly kind: 'infernalContractPedestal' }
    > => feature.kind === 'infernalContractPedestal',
  );
  const engineLive = assembledRoomActions === undefined ? undefined : input.roomLive?.(address);
  const live =
    engineLive === undefined || assembledRoomActions === undefined
      ? undefined
      : projectRoomLive({
          catalog: input.catalog,
          owner: address,
          declaration: room,
          live: engineLive,
          resets: input.roomActionResets?.(address) ?? [],
          ...(input.roomLiveMap === undefined ? {} : { liveMap: input.roomLiveMap }),
          ...(input.roomLiveAt === undefined ? {} : { liveAt: input.roomLiveAt }),
          ...(input.roomPurchaseQuote === undefined
            ? {}
            : {
                purchaseQuote: (
                  gap: number,
                  reference: import('@run-planner/engine/authored-project').RoomActionReference,
                ) => input.roomPurchaseQuote!(address, gap, reference),
              }),
          rows: assembledRoomActions.rows,
          ...(input.doorNames === undefined ? {} : { doorNames: input.doorNames }),
          ...(input.placedPresses === undefined ? {} : { presses: input.placedPresses }),
          labelParts: (reference) =>
            occurrenceActionLabelParts(
              input.catalog,
              reference,
              roomLocal,
              encounterPhases,
              reference.kind === 'interactInfernalContractPedestal'
                ? pedestal?.rewardControl
                : undefined,
              occurrence,
              undefined,
              undefined,
              undefined,
              actionPhrases?.rows.get(roomActionKey(reference)),
            ),
        });
  const roomActions =
    assembledRoomActions === undefined || live === undefined || engineLive === undefined
      ? assembledRoomActions
      : Object.freeze({
          ...assembledRoomActions,
          proposals: walkedMoves(assembledRoomActions, engineLive),
          live,
        });
  const placementRepairs =
    roomActions === undefined
      ? input.structuralPlacementRepairs(
          createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
          input.occurrence.roomActions.order,
        )
      : undefined;
  const judgment = (() => {
    if (room.kind !== 'Boss' || !input.facts.detailsActive) return undefined;
    const bossDefeated = input.evaluatedRoom?.roomLifecycleTimeline.boundaries.find(
      (boundary) => boundary.kind === 'bossDefeated',
    );
    if (bossDefeated === undefined) return undefined;
    const phaseKey = bossDefeated.phaseKey;
    const address = createJudgmentArcanaAddress(
      createOccurrenceAddress(input.biome, occurrence.occurrenceId),
      phaseKey,
    );
    const capability = input.judgmentArcanaCapability?.(address);
    if (capability === undefined) return undefined;
    return Object.freeze({
      address,
      inactiveArcanaKeys: capability.inactiveArcanaKeys,
      marker: input.markerDestinations.marker(address),
      requiredCount: capability.requiredCount,
      value: occurrence.encounters.judgmentArcanaKeysByPhase?.[phaseKey] ?? Object.freeze([]),
    });
  })();
  const figurine = (() => {
    if (room.kind !== 'Boss' || !input.facts.detailsActive) return undefined;
    const bossDefeated = input.evaluatedRoom?.roomLifecycleTimeline.boundaries.find(
      (boundary) => boundary.kind === 'bossDefeated',
    );
    if (bossDefeated === undefined) return undefined;
    const address = createFigurineArcanaAddress(
      createOccurrenceAddress(input.biome, occurrence.occurrenceId),
      bossDefeated.phaseKey,
    );
    const capability = input.figurineArcanaCapability?.(address);
    if (capability === undefined) return undefined;
    return Object.freeze({
      address,
      inactiveArcanaKeys: capability.inactiveArcanaKeys,
      marker: input.markerDestinations.marker(address),
      requiredCount: capability.requiredCount,
      rarity: capability.rarity,
      value:
        occurrence.encounters.figurineArcanaKeysByPhase?.[bossDefeated.phaseKey] ??
        Object.freeze([]),
    });
  })();
  const keepsakeSelection =
    !input.facts.detailsActive || !routeHasKeepsakeRack(room, input.biome.routeKey)
      ? undefined
      : (() => {
          const occurrenceAddress = createOccurrenceAddress(input.biome, occurrence.occurrenceId);
          const address = createPostbossKeepsakeSelectionAddress(occurrenceAddress);
          // The keepsake held on entering the rack room, before any swap there.
          const entered = input.runState(
            createRoomRunStateCheckpointAddress(occurrenceAddress, { kind: 'roomEntered' }),
          );
          const heldKey =
            entered?.availability === 'available' ? entered.snapshot.keepsakes.currentKey : null;
          const held = heldKey === null ? undefined : input.catalog.keepsakes.byKey[heldKey];
          const rackKey = occurrence.keepsakeRack?.keepsakeKey ?? null;
          const effect =
            rackKey === null ? undefined : input.catalog.keepsakes.byKey[rackKey]?.effect;
          const resultAddress =
            effect?.kind === 'jeweledPom' ||
            effect?.kind === 'experimentalHammer' ||
            effect?.kind === 'transcendentEmbryo'
              ? createKeepsakeEquipResultAddress(address, effect.kind)
              : undefined;
          return Object.freeze({
            address,
            ...(resultAddress === undefined || !input.keepsakeEquipResultSupported?.(resultAddress)
              ? {}
              : {
                  equipResult: Object.freeze({
                    address: resultAddress,
                    marker: input.markerDestinations.marker(resultAddress),
                  }),
                }),
            marker: input.markerDestinations.marker(address),
            ...(held === undefined
              ? {}
              : { heldKeepsake: Object.freeze({ key: held.key, label: held.label }) }),
            ...(rackKey === null ? {} : { selectedKeepsakeKey: rackKey }),
          });
        })();
  const erisObservation =
    !input.facts.detailsActive || routeErisHost(room, input.biome.routeKey) === undefined
      ? undefined
      : (() => {
          const spawn = createRoomFeatureAddress(address, { kind: 'erisSpawn' });
          return Object.freeze({
            address: spawn,
            interactionKey: semanticAddressKey(spawn),
            marker: input.markerDestinations.marker(spawn),
            spawned: occurrence.eris !== undefined,
          });
        })();
  const wheelRerollRequirements: Extract<
    import('../interactions/interaction-requirements').WorkspaceOccurrenceInteractionRequirement,
    { readonly kind: 'roomRerolls' }
  >[] = [];
  const workbench = ((presented) => {
    if (presented.kind !== 'ship' || input.rerollSource === undefined) return presented;
    const rerollSource = input.rerollSource;
    return Object.freeze({
      ...presented,
      phases: Object.freeze(
        presented.phases.map((phase) => {
          if (phase.wheel === undefined) return phase;
          const wheel = assembleWheelRerolls({
            catalog: input.catalog,
            markerDestinations: input.markerDestinations,
            occurrence: input.occurrence,
            source: rerollSource,
            tab: phase.tab,
            wheel: phase.wheel,
          });
          if (wheel.requirement !== undefined) wheelRerollRequirements.push(wheel.requirement);
          return Object.freeze({
            ...phase,
            wheel: wheel.wheel,
            ...(wheel.rerolls === undefined ? {} : { wheelRerolls: wheel.rerolls }),
          });
        }),
      ),
    });
  })(roomWorkbenchPresentation(encounterPhases, features, roomLocal, roomActions));
  const localDetailMarkers = Object.freeze([
    ...encounterPhases.flatMap((phase) => [
      phase.marker,
      ...(phase.nemesisEvent === undefined ? [] : [phase.nemesisEvent.marker]),
      ...(phase.traitOffer === undefined ? [] : [phase.traitOffer.marker]),
      ...(phase.figLeaf === undefined ? [] : [phase.figLeaf.marker]),
      ...(phase.aetos === undefined ? [] : [phase.aetos.marker]),
      ...(phase.nemesisBet === undefined ? [] : [phase.nemesisBet.marker]),
      ...(phase.anomalyCleared === undefined ? [] : [phase.anomalyCleared.marker]),
      ...(phase.gorgonCondition === undefined ? [] : [phase.gorgonCondition.marker]),
      ...(phase.gorgonAthena === undefined ? [] : [phase.gorgonAthena.marker]),
    ]),
    ...workspaceLocalDetailMarkers(roomLocal),
    ...(roomActions?.rows.map((row) => row.marker) ?? []),
    ...(judgment === undefined ? [] : [judgment.marker]),
    ...(figurine === undefined ? [] : [figurine.marker]),
    ...(keepsakeSelection === undefined
      ? []
      : [
          keepsakeSelection.marker,
          ...(keepsakeSelection.equipResult === undefined
            ? []
            : [keepsakeSelection.equipResult.marker]),
        ]),
    ...(zagreusSpawn === undefined ? [] : [zagreusSpawn.marker]),
    ...(chaosSpawn === undefined ? [] : [chaosSpawn.marker]),
  ]);
  const bossDoorRewardStore = ((
    admitted: WorkspaceBossDoorRewardStoreInput | undefined,
  ): WorkspaceBossDoorRewardStoreControl | undefined => {
    if (admitted === undefined) return undefined;
    switch (admitted.kind) {
      case 'ignored':
        return Object.freeze({
          kind: 'ignored' as const,
          ...(admitted.storeKey === undefined
            ? {}
            : { label: workspaceRewardStoreLabel(admitted.storeKey) }),
          effective: Object.freeze({ label: 'None' }),
          notes: Object.freeze([
            Object.freeze({ target: 'effective' as const, text: 'Ignored for this boss' }),
          ]),
        });
      case 'fixed':
        return Object.freeze({
          kind: 'fixed' as const,
          label: workspaceRewardStoreLabel(admitted.storeKey),
          notes: Object.freeze([
            Object.freeze({ target: 'pool' as const, text: 'Fixed for this boss' }),
          ]),
        });
      case 'editor':
        return Object.freeze({
          kind: 'editor' as const,
          address: admitted.address,
          // The same label term the three variants share and the ordinary
          // batch store control uses.
          label: 'Reward Pool',
          marker: input.markerDestinations.marker(admitted.address),
          ...(admitted.selected === undefined ? {} : { selected: admitted.selected }),
          storeChoices: admitted.storeChoices,
        });
    }
  })(input.bossDoorRewardStore);
  const phantomExit = assemblePhantomExit({
    biome: input.biome,
    catalog: input.catalog,
    markerDestinations: input.markerDestinations,
    occurrence,
    settlement: input.phantomExitSettlement ?? (() => undefined),
    pastPlanEndAt: input.pastPlanEndAt ?? (() => false),
  });
  const roomIcon = occurrenceRoomIcon({
    catalog: input.catalog,
    biomeKey: address.biomeKey,
    declaration: requireRoom(input.catalog, occurrence.gameName),
    encounterPhases,
    roomLocal,
  });
  const roomNumber = sharedRoomIconNumber(roomIcon, room);
  const roomSummary: WorkspaceRoomSummary = Object.freeze({
    address,
    roomIcon,
    ...(roomNumber === undefined ? {} : { roomNumber }),
    ...(bossDoorRewardStore === undefined ? {} : { bossDoorRewardStore }),
    ...(phantomExit === undefined ? {} : { phantomExit: phantomExit.control }),
    detailsActive: input.facts.detailsActive,
    offerRewardRewards: offerRewardRewardsForRoom,
    ...(judgment === undefined ? {} : { judgment }),
    ...(figurine === undefined ? {} : { figurine }),
    ...(keepsakeSelection === undefined ? {} : { keepsakeSelection }),
    ...(erisObservation === undefined ? {} : { erisObservation }),
    ...(challengeSwitch === undefined ? {} : { challengeSwitch }),
    ...(objectSlots === undefined ? {} : { objectSlots: objectSlots.objectSlots }),
    ...(roomLayout === undefined ? {} : { layout: roomLayout.layout }),
    ...(roomMap === undefined ? {} : { map: roomMap }),
    ...(lockedDoors === undefined ? {} : { lockedDoors: lockedDoors.lockedDoors }),
    encounterPhases,
    entered,
    ...(input.notReached === true ? { notReached: true as const } : {}),
    gameName: occurrence.gameName,
    kind: room.kind,
    label: room.label,
    localDetailMarkers,
    ...(() => {
      // A Ship room publishes its state at its first encounter rather than on entry.
      const firstPhase = encounterPhases[0]?.address.phaseKey;
      const entered =
        input.runState(createRoomRunStateCheckpointAddress(address, { kind: 'roomEntered' })) ??
        (firstPhase === undefined
          ? undefined
          : input.runState(
              createRoomRunStateCheckpointAddress(address, {
                kind: 'beforeEncounterStart',
                phaseKey: firstPhase,
              }),
            ));
      return entered?.availability === 'available'
        ? { runDepth: entered.snapshot.counters.runDepthCache }
        : {};
    })(),
    marker: input.markerDestinations.marker(address),
    occurrenceId: occurrence.occurrenceId,
    ...(roomActions === undefined ? {} : { roomActions }),
    ...(placementRepairs === undefined || placementRepairs.length === 0
      ? {}
      : { placementRepairs }),
    ...(occurrence.state.kind !== 'anomaly'
      ? {}
      : (() => {
          if (input.anomalyReplacementRoomGameNames === undefined) {
            throw new StructuredWorkspaceProjectionContractError(
              `${semanticAddressKey(address)} Anomaly has no declared replacement map domain`,
            );
          }
          if (occurrence.anomalyReplacement === undefined) {
            throw new StructuredWorkspaceProjectionContractError(
              `${semanticAddressKey(address)} Anomaly has no replacement provenance`,
            );
          }
          const choice = (gameName: string) => {
            const map = requireRoom(input.catalog, gameName);
            const roomNumber = candidateRoomNumber(input.catalog, address.biomeKey, map);
            return Object.freeze({
              label: map.label,
              roomIcon: candidateRoomIcon(input.catalog, address.biomeKey, map),
              ...(roomNumber === undefined ? {} : { roomNumber }),
              value: map.gameName,
            });
          };
          return {
            anomaly: Object.freeze({
              mapChoices: Object.freeze(input.anomalyReplacementRoomGameNames.map(choice)),
              replacedRoom: choice(occurrence.anomalyReplacement.replacedRoomGameName),
              success: occurrence.state.success,
            }),
          };
        })()),
    ...(input.roomPicker === undefined ? {} : { roomPicker: input.roomPicker }),
    ...(zagreusSpawn === undefined ? {} : { zagreusSpawn }),
    ...(chaosSpawn === undefined ? {} : { chaosSpawn }),
    roomLocal,
    rewardControls: allRewardControls,
    ...(input.resourceAuthoring === undefined
      ? {}
      : {
          resources: Object.freeze(
            (
              [
                ...new Set([
                  ...room.resourcePointSupport.families,
                  ...(['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const).filter((family) => {
                    const placement = input.resourceAuthoring!.placements[family];
                    return (
                      placement?.biomeKey === input.biome.biomeKey &&
                      placement.occurrenceId === occurrence.occurrenceId
                    );
                  }),
                ]),
              ] as import('@run-planner/engine/catalog-schema').ResourceFamily[]
            ).map((family) => {
              const placement = input.resourceAuthoring!.placements[family];
              const here =
                placement?.biomeKey === input.biome.biomeKey &&
                placement.occurrenceId === occurrence.occurrenceId;
              const rule = room.resourcePointSupport.rules[family];
              if (rule === undefined && !here) {
                throw new StructuredWorkspaceProjectionContractError(
                  `${room.gameName} declares ${family} without resource rules`,
                );
              }
              const currentPlacement =
                placement !== null && !here
                  ? (() => {
                      const placementAddress = createOccurrenceAddress(
                        createBiomeAddress(input.biome.routeKey, placement.biomeKey),
                        placement.occurrenceId,
                      );
                      return Object.freeze({
                        address: placementAddress,
                        biomeKey: placement.biomeKey,
                        ...roomPlace(input.catalog, placementAddress, input.roomLocation),
                      });
                    })()
                  : undefined;
              return Object.freeze({
                address: createRoomFeatureAddress(address, { kind: 'resource', family }),
                family,
                ...(rule?.element === undefined ? {} : { element: rule.element }),
                label: resourceOutcomeLabel(family, rule?.element),
                marker: input.markerDestinations.marker(
                  createRoomFeatureAddress(address, { kind: 'resource', family }),
                ),
                action: here
                  ? ('remove' as const)
                  : placement === null
                    ? ('add' as const)
                    : ('move' as const),
                interactionKey: `${semanticAddressKey(input.biome)}:resource:${input.occurrence.occurrenceId}:${family}`,
                legal: here
                  ? input.resourceAuthoring!.assessmentByFamily[family]?.legal === true
                  : input.resourceAuthoring!.legalTargetsByFamily[family].some(
                      (target) =>
                        target.biomeKey === input.biome.biomeKey &&
                        target.occurrenceId === occurrence.occurrenceId,
                    ),
                ...(() => {
                  if (here) return {};
                  const atThisRoom = (target: { biomeKey: string; occurrenceId: string }) =>
                    target.biomeKey === input.biome.biomeKey &&
                    target.occurrenceId === occurrence.occurrenceId;
                  if (input.resourceAuthoring!.legalTargetsByFamily[family].some(atThisRoom))
                    return {};
                  const refused = input.resourceAuthoring!.refusedTargetsByFamily[family].find(
                    (target) => atThisRoom(target.placement),
                  );
                  return {
                    lock: Object.freeze(
                      refused === undefined
                        ? { reason: 'unreached' as const }
                        : {
                            reason: 'refused' as const,
                            sentences: [
                              ...roomFeatureRefusalSentences(
                                { resource: family },
                                refused.refusals,
                                (kind) => challengeSwitchKindLabel(input.catalog, kind),
                              ),
                              ...previousRunToolSentences(input.catalog, refused.previousRunForces),
                            ],
                          },
                    ),
                  };
                })(),
                ...(currentPlacement === undefined ? {} : { currentPlacement }),
              });
            }),
          ),
        }),
    runStateByTab,
    doorsTab: workspaceDoorsTimelineTab(workbench),
    workbench,
  });
  const node: WorkspaceOccurrenceWorkbenchNode = Object.freeze({
    ...(input.isEntry === true ? { isEntry: true } : {}),
    inspectorPresentation: 'full' as const,
    kind: 'occurrenceWorkbench' as const,
    key: `occurrence:${semanticAddressKey(address)}`,
    localDetailMarkers: roomSummary.localDetailMarkers,
    marker: roomSummary.marker,
    ...(input.planEnd === undefined ? {} : { planEnd: input.planEnd }),
    room: roomSummary,
  });
  input.markerDestinations.setRoomTab(
    [
      roomSummary.marker,
      ...(zagreusSpawn === undefined ? [] : [zagreusSpawn.marker]),
      ...(chaosSpawn === undefined ? [] : [chaosSpawn.marker]),
      ...workspaceRoomFeatureMarkers(features),
      ...(roomSummary.resources?.map((resource) => resource.marker) ?? []),
      ...(erisObservation === undefined ? [] : [erisObservation.marker]),
      ...(challengeSwitch === undefined ? [] : [challengeSwitch.marker]),
      ...workspaceRoomPlacementMarkers(roomSummary),
      ...(input.isEntry === true && roomLocal.kind === 'incomingReward'
        ? [roomLocal.control.marker]
        : []),
    ],
    'overview',
  );
  // The boss-door pool and the hidden door sit with the doors on the Doors open row.
  if (bossDoorRewardStore?.kind === 'editor') {
    input.markerDestinations.setTimelineDoors(
      [bossDoorRewardStore.marker],
      workspaceDoorsTimelineTab(workbench),
      'doorsOpen',
    );
  }
  if (phantomExit !== undefined) {
    input.markerDestinations.setTimelineDoors(
      [phantomExit.control.marker],
      workspaceDoorsTimelineTab(workbench),
      'doorsOpen',
    );
  }
  if (roomLocal.kind === 'shop') {
    input.markerDestinations.setRoomTab(
      roomLocal.offers.map((offer) => offer.rewardControl.marker),
      'overview',
    );
    input.markerDestinations.setRoomTab(
      roomLocal.supplementalOffers.flatMap((offer) =>
        offer.kind === 'travelDealRefill' ? [offer.rewardControl.marker] : [],
      ),
      'actions',
    );
  }
  // Refill inventory is authored on the timeline: on its Travel Deal line, or
  // at its own purchase row while no line hosts it.
  for (const feature of features) {
    if (feature.kind !== 'hermesShrine' && feature.kind !== 'stygianWell') continue;
    const refill = feature.travelDealRefill;
    if (refill === undefined) continue;
    input.markerDestinations.setRoomTab([refill.marker], 'actions');
    if (refill.sourceGenerationKey !== undefined) continue;
    const purchaseKind =
      feature.kind === 'hermesShrine' ? 'purchaseHermesShrineOffer' : 'purchaseStygianWellOffer';
    const refillRow = roomActions?.rows.find(
      (row) =>
        row.reference.kind === purchaseKind && row.reference.generationKey === 'travelDealRefill',
    );
    // An unhosted refill purchase that should not exist is removed from its row.
    if (refillRow !== undefined)
      input.markerDestinations.redirectTo(
        refill.marker,
        refillRow.marker,
        node.key,
        refillRow.marker,
        'delete',
      );
  }
  if (roomLocal.kind === 'fields') {
    // Cage rewards are authored on the source door, on its room's Doors open row.
    input.markerDestinations.setRoomTab(
      [
        ...roomLocal.optionalRewards.map((reward) => reward.control.marker),
        roomLocal.optionalRewardCountMarker,
        ...roomLocal.spatial.map((control) => control.marker),
      ],
      'overview',
    );
  }
  for (const phase of encounterPhases) {
    // A fixed phase's slot is activated by its room's choices: the Ship combat phase count.
    if (!phase.customizable && phase.customization === undefined)
      input.markerDestinations.markCodeAt(
        phase.marker,
        'encounterSlotActivationUnavailable',
        roomSummary.marker,
      );
    const phaseTab = roomTabForPhase(roomLocal, phase.address.phaseKey);
    // Identity, customization and the Nemesis family are fixed on entry: authored in Overview.
    input.markerDestinations.setRoomTab(
      [phase.marker, ...(phase.nemesisEvent === undefined ? [] : [phase.nemesisEvent.marker])],
      'overview',
    );
    input.markerDestinations.setRoomTab(
      [
        ...(phase.figLeaf === undefined ? [] : [phase.figLeaf.marker]),
        ...(phase.aetos === undefined ? [] : [phase.aetos.marker]),
        ...(phase.nemesisBet === undefined ? [] : [phase.nemesisBet.marker]),
        ...(phase.anomalyCleared === undefined ? [] : [phase.anomalyCleared.marker]),
        ...(phase.gorgonCondition === undefined ? [] : [phase.gorgonCondition.marker]),
        ...(phase.traitOffer === undefined ? [] : [phase.traitOffer.marker]),
        ...(phase.gorgonAthena === undefined ? [] : [phase.gorgonAthena.marker]),
      ],
      phaseTab,
    );
  }
  if (judgment !== undefined) {
    input.markerDestinations.setRoomTab([judgment.marker], 'actions');
  }
  if (figurine !== undefined) {
    input.markerDestinations.setRoomTab([figurine.marker], 'actions');
  }
  if (keepsakeSelection !== undefined) {
    input.markerDestinations.setRoomTab(
      [
        keepsakeSelection.marker,
        ...(keepsakeSelection.equipResult === undefined
          ? []
          : [keepsakeSelection.equipResult.marker]),
      ],
      'actions',
    );
    if (keepsakeSelection.equipResult !== undefined) {
      input.markerDestinations.redirectTo(
        keepsakeSelection.equipResult.marker,
        keepsakeSelection.marker,
        node.key,
      );
    }
  }
  // A row the walk stopped before, waiting on a required action not placed yet, is repaired by
  // taking that action: its finding marks and leads to the live row's chip for it.
  const blocked = engineLive?.blocked;
  if (roomActions !== undefined && blocked?.kind === 'answered')
    for (const { row, on } of blocked.waiting) {
      const waiting = roomActions.rows.find((candidate) => candidate.key === row.actionKey);
      const answer = roomActions.rows.find((candidate) => candidate.key === on);
      if (waiting !== undefined && answer !== undefined)
        input.markerDestinations.redirectTo(
          waiting.marker,
          answer.marker,
          node.key,
          answer.marker,
          'place',
        );
    }
  if (roomActions !== undefined) {
    for (const effect of roomActions.steadyGrowth ?? []) {
      input.markerDestinations.setRoomTab(
        [effect.marker],
        roomLocal.kind === 'ship' ? roomTabForPhase(roomLocal, effect.phaseKey) : 'actions',
      );
    }
    for (const effect of roomActions.transcendentEmbryo ?? []) {
      input.markerDestinations.setRoomTab(
        [effect.marker],
        roomLocal.kind === 'ship' ? roomTabForPhase(roomLocal, effect.phaseKey) : 'actions',
      );
    }
    // Spawned loot is placed from the phase showing its spawn row; a row's own phase wins.
    const shipActionTabs = new Map(
      workbench.kind === 'ship'
        ? [
            ...workbench.phases.flatMap((phase) => {
              const actionKeys = new Set([
                ...phase.actionRows.map((row) => row.key),
                ...(phase.notReached ?? []).flatMap((entry) =>
                  entry.kind === 'action' ? [entry.actionKey] : [],
                ),
              ]);
              return [
                ...[
                  ...phase.timeline.flatMap((entry) =>
                    entry.kind === 'spawned' ? entry.groups : [],
                  ),
                  ...(roomActions.actionSpawns ?? []).flatMap((spawn) =>
                    actionKeys.has(spawn.sourceActionKey) ? spawn.groups : [],
                  ),
                ].flatMap((group) => group.items),
                ...(roomActions.spawnCopies ?? []).flatMap((copy) =>
                  actionKeys.has(copy.sourceActionKey) ? [copy.item] : [],
                ),
              ].map((item) => [item.actionKey, phase.tab] as const);
            }),
            ...workbench.phases.flatMap((phase) =>
              phase.actionRows.map((row) => [row.key, phase.tab] as const),
            ),
            ...workbench.phases.flatMap((phase) =>
              (phase.notReached ?? []).flatMap((entry) =>
                entry.kind === 'action' ? [[entry.actionKey, phase.tab] as const] : [],
              ),
            ),
          ]
        : [],
    );
    const artificerOfferTargets = new Set(
      roomActions.rows.flatMap((row) =>
        row.artificerOutput === undefined ? [] : [row.artificerOutput.control.marker.focusKey],
      ),
    );
    for (const row of roomActions.rows) {
      const placementCommand = row.placement?.command;
      const placementEntry =
        placementCommand === undefined
          ? undefined
          : input.markerDestinations.marker(placementCommand.entry);
      const invalidPlacementEntry =
        row.placementAssessment?.kind === 'invalid' &&
        row.reference.kind === 'interactAcquisitionEntry'
          ? input.markerDestinations.marker(
              createAcquisitionEntryAddress(
                createAcquisitionSiteAddress(
                  createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
                  row.reference.siteKey,
                ),
                row.reference.entryKey,
              ),
            )
          : undefined;
      const supplementalPurchaseMarkers =
        roomLocal.kind === 'shop'
          ? roomLocal.supplementalOffers.flatMap((offer) =>
              roomActionKey(offer.purchase.reference) === row.key &&
              // A Mystery Box's god chip repairs its own item; nothing else on the row edits it.
              !(
                row.rewardPayload?.mysteryGod !== undefined &&
                row.rewardPayload.control.marker.focusKey === offer.purchase.marker.focusKey
              )
                ? [offer.purchase.marker]
                : [],
            )
          : [];
      // A Shop purchase or Pedestal collect is repaired by deleting its row.
      const shopOfferKey =
        row.reference.kind === 'interactShopOffer' ? row.reference.offerKey : undefined;
      const objectPurchaseMarkers = [
        ...(roomLocal.kind === 'shop' && shopOfferKey !== undefined
          ? roomLocal.offers.flatMap((offer) =>
              offer.key === shopOfferKey &&
              row.rewardPayload?.control.marker.focusKey !== offer.purchase.marker.focusKey
                ? [offer.purchase.marker]
                : [],
            )
          : []),
        ...(row.reference.kind === 'interactInfernalContractPedestal'
          ? features.flatMap((feature) =>
              feature.kind === 'infernalContractPedestal' &&
              row.rewardPayload?.control.marker.focusKey !== feature.collect.marker.focusKey
                ? [feature.collect.marker]
                : [],
            )
          : []),
      ];
      const acquisitionMarkers = Object.freeze([
        ...(placementEntry === undefined ? [] : [placementEntry]),
        ...objectPurchaseMarkers,
        ...(row.stygianWellTwist === undefined ? [] : [row.stygianWellTwist.marker]),
        ...(row.featureRoll?.slots.map((slot) => slot.marker) ?? []),
        ...(row.purgingPoolRefresh?.slots.map((slot) => slot.marker) ?? []),
        ...(invalidPlacementEntry === undefined ? [] : [invalidPlacementEntry]),
        ...supplementalPurchaseMarkers,
        ...(row.traitOffer === undefined ? [] : traitOfferMarkers(row.traitOffer)),
        ...(row.rewardPayload !== undefined &&
        row.rewardPayload.mysteryGod === undefined &&
        !artificerOfferTargets.has(row.rewardPayload.control.marker.focusKey) &&
        row.rewardPayload.control.owner.address.kind === 'acquisitionEntry'
          ? [row.rewardPayload.control.marker]
          : []),
        ...(row.rewardPayload === undefined ? [] : rewardChildMarkers(row.rewardPayload.control)),
        ...(row.artificerOutput === undefined
          ? []
          : rewardChildMarkers(row.artificerOutput.control)),
      ]);
      // An applicable Anvil result is repaired at its own launcher inside the row.
      const anvilFocusKeys = new Set(
        (row.rewardPayload?.control.conversions ?? []).flatMap((conversion) =>
          conversion.anvilApplies === true ? [conversion.marker.focusKey] : [],
        ),
      );
      // Each finding marks the row control whose edit repairs it.
      const rowControlMarks = new Map<
        string,
        { readonly mark: WorkspaceMarker; readonly control?: WorkspaceFindingControl }
      >();
      // Purchases that should not exist are removed; an unplaced pickup is placed.
      for (const marker of [...supplementalPurchaseMarkers, ...objectPurchaseMarkers])
        rowControlMarks.set(marker.focusKey, { mark: row.marker, control: 'delete' });
      if (invalidPlacementEntry !== undefined)
        rowControlMarks.set(invalidPlacementEntry.focusKey, {
          mark: row.marker,
          control: row.rank === null ? 'place' : 'delete',
        });
      if (placementEntry !== undefined)
        rowControlMarks.set(placementEntry.focusKey, { mark: row.marker, control: 'place' });
      if (row.stygianWellTwist !== undefined)
        rowControlMarks.set(row.stygianWellTwist.marker.focusKey, {
          mark: row.stygianWellTwist.marker,
        });
      for (const slot of [
        ...(row.featureRoll?.slots ?? []),
        ...(row.purgingPoolRefresh?.slots ?? []),
      ])
        rowControlMarks.set(slot.marker.focusKey, { mark: slot.marker });
      for (const conversion of row.rewardPayload?.control.conversions ?? [])
        rowControlMarks.set(conversion.marker.focusKey, {
          mark: conversion.marker,
          control: 'pickupOutcome',
        });
      for (const trait of [
        ...(row.traitOffer === undefined ? [] : [row.traitOffer]),
        ...(row.rewardPayload?.inlineTraitOffers ?? []),
      ]) {
        for (const marker of traitOfferMarkers(trait))
          rowControlMarks.set(marker.focusKey, { mark: trait.marker });
      }
      for (const resolution of row.rewardPayload?.inlineLevelResolutions ?? [])
        rowControlMarks.set(resolution.marker.focusKey, { mark: resolution.marker });
      for (const marker of acquisitionMarkers) {
        if (anvilFocusKeys.has(marker.focusKey)) {
          input.markerDestinations.redirect([marker], node.key);
          continue;
        }
        const mark = rowControlMarks.get(marker.focusKey);
        input.markerDestinations.redirectToContext(
          marker,
          row.marker,
          node.key,
          mark?.mark,
          mark?.control,
        );
      }
      // Wheel and door rerolls are rows of the Timeline that opens them.
      const rerollTarget =
        row.reference.kind === 'reroll' && !rerollMovedOnTimeline(input, row.address)
          ? row.reference.target
          : undefined;
      // A wheel press sits on the Timeline of the phase its wheel follows.
      const wheelPhaseTab =
        rerollTarget?.kind === 'wheelOffer' && workbench.kind === 'ship'
          ? workbench.phases.find((phase) => phase.wheel?.key === rerollTarget.wheelKey)?.tab
          : undefined;
      const tab =
        wheelPhaseTab !== undefined
          ? wheelPhaseTab
          : roomLocal.kind === 'ship'
            ? (shipActionTabs.get(row.key) ??
              (workbench.kind === 'ship' &&
              workbench.repairRows.some((repair) => repair.key === row.key)
                ? 'shipInactiveRepair'
                : // An unplaced row is taken from the live row.
                  workbench.kind === 'ship' && row.rank === null && !row.stale
                  ? (workbench.phases.find((phase) => phase.holdsLive === true)?.tab ??
                    workbench.phases[0]?.tab)
                  : // A Timeline waiting on its Overview shows no row: its first phase says so.
                    workbench.kind === 'ship' && roomActions.timeline.waitsOn !== undefined
                    ? workbench.phases[0]?.tab
                    : undefined))
            : 'actions';
      if (tab === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `Ship action ${row.key} has no rendered timeline destination`,
        );
      }
      input.markerDestinations.setRoomTab(
        [
          row.marker,
          ...(row.fountainRarity === undefined ? [] : [row.fountainRarity.marker]),
          ...(row.artificerOutput === undefined ? [] : [row.artificerOutput.control.marker]),
          // A Mystery Box's god chip stands for its offer control.
          ...(row.rewardPayload?.mysteryGod !== undefined
            ? [row.rewardPayload.control.marker]
            : []),
          ...acquisitionMarkers,
        ],
        tab,
      );
    }
  }
  if (roomLocal.kind === 'ship') {
    for (const wheel of roomLocal.wheels) {
      const workbenchPhase =
        workbench.kind === 'ship'
          ? workbench.phases.find((phase) => phase.wheel?.key === wheel.key)
          : undefined;
      if (wheel.active && workbenchPhase === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `Ship wheel ${wheel.key} has no preceding workbench phase`,
        );
      }
      const wheelMarkers = [wheel.marker, ...wheel.offers.map((offer) => offer.control.marker)];
      if (!wheel.active) {
        // The phase-count control restores an inactive wheel; no wheel editor exists in repairs.
        for (const marker of wheelMarkers) {
          input.markerDestinations.redirectToContext(marker, roomSummary.marker, node.key);
        }
        input.markerDestinations.setRoomTab(wheelMarkers, 'overview');
        continue;
      }
      // The phase the wheel follows hosts its Wheels open and Select wheel rows.
      const tab: WorkspaceRoomTab = workbenchPhase!.tab;
      input.markerDestinations.setRoomTab(wheelMarkers, tab);
      const choice = roomActions?.rows.find(
        (row) => row.reference.kind === 'chooseRewardWheel' && row.reference.wheelKey === wheel.key,
      );
      if (
        choice !== undefined &&
        roomActions?.timeline.entries.some(
          (entry) =>
            entry.kind === 'action' &&
            entry.actionKey === choice.key &&
            entry.presentation === 'rewardWheelAnchor',
        )
      ) {
        // Every pickable offer of the wheel repairs its choice.
        input.markerDestinations.redirectToContext(
          choice.marker,
          wheel.marker,
          node.key,
          wheel.marker,
          'wheelChoice',
        );
        input.markerDestinations.setRoomTab([choice.marker], tab);
      }
    }
  }
  const localInteractionRequirements = Object.freeze([
    ...occurrenceInteractionRequirements(input.catalog, roomSummary),
    ...(phantomExit === undefined ? [] : [phantomExit.requirement]),
    ...wheelRerollRequirements,
    ...(lockedDoors === undefined ? [] : lockedDoors.requirements),
    ...(objectSlots === undefined ? [] : [objectSlots.requirement]),
    ...(roomLayout === undefined ? [] : [roomLayout.requirement]),
    ...[...unlockEncounters.values()].map((encounter) =>
      Object.freeze({ kind: 'unlockExitEncounter' as const, owner: address, encounter }),
    ),
  ]);
  input.markerDestinations.redirect(workspaceOccurrenceOwnedMarkers(node.room), node.key);
  return Object.freeze({
    node,
    occurrenceInteractionRequirements: localInteractionRequirements,
    roomControls,
    rewardControls: allRewardControls,
    runStateLaunchers,
  });
}
