import {
  createBiomeAddress,
  createEncounterPhaseAddress,
  createFountainRarityOutcomeAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  createAcquisitionSiteAddress,
  createRoomActionAddress,
  createInfernalContractPedestalAddress,
  createShopOfferAddress,
  isPlacementBlocker,
  roomActionKey,
  semanticAddressKey,
  sitesWithNemesisResultPickups,
  stygianWellGenerationItemKey,
  stygianWellGenerationTwistResultKey,
  type AcquisitionEntrySourceFamily,
  type EncounterPhaseAddress,
  type OccurrenceAddress,
  type RoomOccurrence,
  type RoomActionPlacementBlocker,
  type RoomActionReference,
  type RoomActionSemanticAddress,
  type RoomEventPoint,
  type RoomRunStateCheckpointAddress,
  type SemanticAddress,
  type FountainRarityOutcomeAddress,
} from '@run-planner/engine/authored-project';
import { requiredFirstTitle } from '@planner/projections/walkStopCopy';
import { roomEventPointName, type RoomEventPhaseNames } from '@planner/projections/roomEventNames';
import type { WorkspaceDerivedAcquisitionEntry } from './occurrence-reward-assembly';
import { observedChallengeSwitchKind } from './challenge-switch-assembly';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  appendSteadyGrowthTimelineEffects,
  appendTranscendentEmbryoTimelineEffects,
  playedEncounterPhaseKeys,
  scopeRoomLifecycleTimeline,
} from '@run-planner/engine/simulation';
import type {
  GoldAmount,
  GoldBalance,
  GoldEstimate,
  GoldFightSummary,
  GoldRowSummary,
  GoldLedger,
  GoldMoments,
  RoomActionRow,
} from '@run-planner/engine/simulation';
import { StructuredWorkspaceProjectionContractError } from '../contract';
import type { WorkspaceEncounterPhase, WorkspaceRoomLocal } from '../contracts/locals';
import type { WorkspaceRewardControl } from '../contracts/rewards';
import type {
  WorkspaceFightGold,
  WorkspaceGoldAmount,
  WorkspacePurchaseAffordability,
  WorkspacePurchaseCost,
  WorkspaceRoomActionRow,
  WorkspaceRoomActions,
  WorkspaceFountainRarityControl,
  WorkspaceSpawnSource,
} from '../contracts/timeline';
import type { WorkspaceRoomFeature } from '../contracts/features';
import type { WorkspaceMarkerDestinationEmitter } from '../navigation/marker-builder';
import {
  occurrenceActionLabel,
  occurrenceActionLabelParts,
  type OccurrenceActionLabelParts,
} from './occurrence-action-label';
import { assembleFeatureRerollSlots, assemblePurgingPoolSlots } from './feature-roll-assembly';
import {
  projectRoomLifecycleTimeline,
  splitAtRoomStop,
} from './occurrence-action-timeline-projection';
import { projectSpawnedLoot } from './occurrence-spawned-loot-projection';
import type { WorkspaceRoomTab } from '../contracts/navigation';
import type { WorkspaceRunStateLauncher } from '../contracts/run-state';

export interface WorkspaceOccurrenceActionsInput {
  readonly roomActionPlacementRoster: (
    owner: import('@run-planner/engine/authored-project').OccurrenceAddress,
    roster: import('@run-planner/engine/simulation').RoomActionRoster,
  ) => import('@run-planner/engine/simulation').RoomActionRoster;
  readonly biome: import('@run-planner/engine/authored-project').BiomeAddress;
  readonly catalog: Catalog;
  readonly encounterPhaseStatus: (
    phase: import('@run-planner/engine/authored-project').EncounterPhaseAddress,
  ) => import('@run-planner/engine/simulation').EncounterPhaseSequenceStatus | undefined;
  readonly evaluatedRoom?: import('@run-planner/engine/simulation').CanonicalAuthoredRoom;
  readonly markerDestinations: WorkspaceMarkerDestinationEmitter;
  readonly occurrence: RoomOccurrence;
  readonly runState: (owner: RoomRunStateCheckpointAddress) =>
    | {
        readonly availability: 'available';
        readonly snapshot: import('@run-planner/engine/simulation').RunStateSnapshot;
      }
    | {
        readonly availability: 'unavailable';
        readonly reason?: import('@run-planner/engine/simulation').RunStateAvailability['reason'];
      }
    | undefined;
  readonly steadyGrowthOutcomes?: readonly import('@run-planner/engine/simulation').BiomeRewardSimulation['steadyGrowthOutcomes'][number][];
  readonly transcendentEmbryoOutcomes?: readonly import('@run-planner/engine/simulation').BiomeRewardSimulation['transcendentEmbryoOutcomes'][number][];
  readonly fountainRarityOutcome?: import('../source-index').WorkspaceBiomeSource['fountainRarityOutcome'];
  readonly fountainRarityAssessment?: (
    address: FountainRarityOutcomeAddress,
    targetTraitKey: string | null | undefined,
  ) =>
    | import('@run-planner/engine/simulation').EvaluatedFountainRarityOutcomeCandidate
    | {
        readonly kind: 'unavailable';
      };
  readonly derivedAcquisitionEntries?: (
    site: import('@run-planner/engine/authored-project').AcquisitionSiteAddress,
  ) => readonly WorkspaceDerivedAcquisitionEntry[];
  readonly stygianWellAssessment?: (
    owner: import('@run-planner/engine/authored-project').OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').StygianWellCandidateCapability | undefined;
  readonly purgingPoolAssessment?: (
    owner: import('@run-planner/engine/authored-project').OccurrenceAddress,
  ) => import('@run-planner/engine/simulation').PurgingPoolCandidateCapability | undefined;
  readonly gold?: import('@run-planner/engine/simulation').GoldLedger;
  /** Engine-published Timeline rows of the product this room's assessment stops at. */
  readonly blockingRowKeys?: ReadonlySet<string>;
  /** Where the walk stopped inside this room, when the assessment blocks in it. */
  readonly roomStop?: import('../source-index').WorkspaceRoomStop;
  readonly rerollTargetLabel?: import('./occurrence-action-label').WorkspaceDoorRerollTargetLabel;
  /** The loot the room spawns on its own, by moment and source action. */
  readonly spawnedLoot?: import('@run-planner/engine/simulation').RoomSpawnedLoot;
  /** Each phase's Encounter outcome that hosts a choice. */
  readonly encounterOutcomes?: readonly import('@run-planner/engine/simulation').EncounterOutcome[];
  /** The engine's verb and subject for each of the room's actions. */
  readonly actionPhrases?: import('@run-planner/engine/simulation').RoomActionPhrases;
}

/** The Phial target control for one fountain use; pending until the engine requires a target. */
export function projectFountainRarityControl(
  outcome: FountainRarityOutcomeAddress,
  targetTraitKey: string | undefined,
  assess: WorkspaceOccurrenceActionsInput['fountainRarityAssessment'],
  settled: WorkspaceOccurrenceActionsInput['fountainRarityOutcome'],
  markerDestinations: WorkspaceMarkerDestinationEmitter,
): WorkspaceFountainRarityControl {
  const evaluated = assess?.(outcome, targetTraitKey);
  const settledOutcome = settled?.(outcome);
  const pending =
    evaluated?.kind !== 'fountainRarityOutcome'
      ? 'unreached'
      : evaluated.result.status !== 'pending'
        ? 'noPhial'
        : !evaluated.result.targetRequired || evaluated.result.mutationTargetKeys.length === 0
          ? 'noTargetRequired'
          : undefined;
  return Object.freeze<WorkspaceFountainRarityControl>({
    address: outcome,
    marker: markerDestinations.marker(outcome),
    ...(targetTraitKey === undefined ? {} : { targetTraitKey }),
    ...(settledOutcome === undefined || settledOutcome.targetTraitKey !== targetTraitKey
      ? {}
      : {
          settledRarity: Object.freeze({
            before: settledOutcome.rarityBefore,
            after: settledOutcome.rarityAfter,
          }),
        }),
    ...(pending === undefined ? {} : { pending }),
  });
}

export interface WorkspaceOccurrenceActionAssemblyInput extends WorkspaceOccurrenceActionsInput {
  readonly controls: readonly WorkspaceRewardControl[];
  readonly encounterPhases: readonly WorkspaceEncounterPhase[];
  /** Room features whose refill inventory is authored on purchase rows. */
  readonly features: readonly WorkspaceRoomFeature[];
  readonly roomLabel: string;
  readonly roomLocal: WorkspaceRoomLocal;
}

export interface WorkspaceOccurrenceActionAssembly {
  readonly roomActions: WorkspaceRoomActions | undefined;
  readonly runStateLaunchers: readonly WorkspaceRunStateLauncher[];
  readonly runStateByTab: Readonly<Partial<Record<WorkspaceRoomTab, WorkspaceRunStateLauncher>>>;
}

type RowRewardPayload = NonNullable<WorkspaceRoomActionRow['rewardPayload']>;

/**
 * A row's reward payload. A Mystery Box's god is changed only in the row's verb menu, so a
 * box whose offer the row exposes names its god.
 */
function rowRewardPayload(
  catalog: Catalog,
  control: WorkspaceRewardControl,
  inlineLevelResolutions: RowRewardPayload['inlineLevelResolutions'],
  inlineTraitOffers: RowRewardPayload['inlineTraitOffers'],
  offerOnRow: boolean,
): RowRewardPayload {
  const offer = control.offer ?? control.authoringSeed;
  const box =
    offerOnRow &&
    !control.retainedSourceMismatch &&
    offer !== undefined &&
    catalog.rewards.rewardTypes.byKey[offer.rewardType]?.sourceResolution?.kind ===
      'acquisitionRole';
  const payload = offer?.payload;
  const mysteryGod = !box
    ? undefined
    : payload?.kind !== 'BoonSource'
      ? Object.freeze({})
      : Object.freeze({
          label: catalog.rewards.rewardTypes.byKey[payload.source]?.label ?? payload.source,
          // The box hides its god, so the god is pictured by its boons.
          offer: Object.freeze({ rewardType: 'Boon', payload }),
        });
  return Object.freeze({
    control,
    inlineLevelResolutions,
    inlineTraitOffers,
    ...(mysteryGod === undefined ? {} : { mysteryGod }),
  });
}

function roomActionsForOccurrence(
  input: WorkspaceOccurrenceActionsInput,
  roomLocal: WorkspaceRoomLocal,
  encounterPhases: readonly WorkspaceEncounterPhase[],
  controls: readonly WorkspaceRewardControl[],
  features: readonly WorkspaceRoomFeature[],
): WorkspaceRoomActions | undefined {
  const evaluatedRoster = input.evaluatedRoom?.roomActionRoster;
  const roster =
    evaluatedRoster === undefined
      ? undefined
      : input.roomActionPlacementRoster(
          createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
          evaluatedRoster,
        );
  const lifecycleTimeline = input.evaluatedRoom?.roomLifecycleTimeline;
  if (
    roster === undefined ||
    lifecycleTimeline === undefined ||
    input.evaluatedRoom?.entered !== true
  )
    return undefined;
  const owner = createOccurrenceAddress(input.biome, input.occurrence.occurrenceId);
  const goldCapability = input
    .derivedAcquisitionEntries?.(createAcquisitionSiteAddress(owner, 'roomExit'))
    .find((entry) => entry.kind === 'echoDoubleShopReward');
  const isGoldPickup = (row: Pick<RoomActionRow, 'sourceFamily'>) =>
    row.sourceFamily?.kind === 'echo' && row.sourceFamily.effect === 'doubleShop';
  const goldNeedsPlacement = goldCapability !== undefined && !roster.rows.some(isGoldPickup);
  const skippedInteractionKeys = new Set(
    roster.rows.flatMap((row) => {
      if (row.reference.kind !== 'interactEncounter') return [];
      const phase = createEncounterPhaseAddress(
        input.biome,
        { kind: 'occurrence', occurrenceId: input.occurrence.occurrenceId },
        row.reference.phaseKey,
      );
      const status = input.encounterPhaseStatus(phase);
      return status?.kind === 'active' && status.execution === 'skippedByFigLeaf' ? [row.key] : [];
    }),
  );
  const presentedRows = roster.rows.filter(
    (row) => !skippedInteractionKeys.has(row.key) && (!goldNeedsPlacement || !isGoldPickup(row)),
  );
  const presentedActionKeys = new Set(presentedRows.map((row) => row.key));
  const goldGains = roomGoldGains(input.gold, owner);
  const fightGold = roomFightGold(input.gold, owner);
  const actionLabel = (reference: RoomActionReference): string =>
    allProjectedRows.find((row) => row.key === roomActionKey(reference))?.label ??
    occurrenceActionLabel(
      input.catalog,
      reference,
      roomLocal,
      encounterPhases,
      undefined,
      input.occurrence,
      input.occurrence.purgingPool?.traitKeyBySlot,
      undefined,
      input.rerollTargetLabel,
      input.actionPhrases?.rows.get(roomActionKey(reference)),
    );
  const phaseLabel = (key: string) =>
    (roomLocal.kind === 'ship'
      ? roomLocal.phases.find((phase) => phase.key === key)?.label
      : undefined) ??
    encounterPhases.find((phase) => phase.address.phaseKey === key)?.label ??
    key;
  const graphPhases = roster.eventGraph.phases;
  const phaseNames: RoomEventPhaseNames = Object.freeze({
    label: phaseLabel,
    multiPhase: graphPhases.length > 1,
    ship: roomLocal.kind === 'ship',
    phaseOfWheel: (wheelKey: string) =>
      graphPhases.find((phase) => phase.rewardWheelKey === wheelKey)?.phaseKey,
    choosesWheel: (phaseKey: string) =>
      graphPhases.some(
        (phase) => phase.phaseKey === phaseKey && phase.rewardWheelKey !== undefined,
      ),
  });
  const pointName = (point: RoomEventPoint): string => roomEventPointName(point, phaseNames);
  const pointIdentity = (point: RoomEventPoint) => [
    point.kind,
    'phaseKey' in point ? point.phaseKey : null,
    'wheelKey' in point ? point.wheelKey : null,
  ];
  const requiredKeys = new Set(
    roster.rows.flatMap((row) => (row.participation === 'required' ? [row.key] : [])),
  );
  const proposalEntries = roster.proposals
    .filter((proposal) => presentedActionKeys.has(roomActionKey(proposal.reference)))
    // A missing required action restores at its canonical position.
    .filter(
      (proposal) =>
        proposal.kind !== 'insert' ||
        proposal.canonical === true ||
        !requiredKeys.has(roomActionKey(proposal.reference)),
    )
    .map((proposal, index) => ({
      proposal,
      key: `${proposal.kind}:${index}:${roomActionKey(proposal.reference)}`,
    }));
  const proposalKeysByAction = new Map<string, string[]>();
  for (const entry of proposalEntries) {
    const key = roomActionKey(entry.proposal.reference);
    proposalKeysByAction.set(key, [...(proposalKeysByAction.get(key) ?? []), entry.key]);
  }
  const blockerIdentity = (blocker: RoomActionPlacementBlocker): string =>
    JSON.stringify(
      blocker.kind === 'pastDeadline'
        ? [
            blocker.kind,
            roomActionKey(blocker.reference),
            blocker.precedingAction === undefined ? null : roomActionKey(blocker.precedingAction),
            pointIdentity(blocker.deadline),
          ]
        : blocker.kind === 'dependency'
          ? [
              blocker.kind,
              roomActionKey(blocker.reference),
              roomActionKey(blocker.dependency.action),
            ]
          : [
              blocker.kind,
              roomActionKey(blocker.reference),
              pointIdentity(blocker.point),
              blocker.requiredAction === undefined ? null : roomActionKey(blocker.requiredAction),
              blocker.unavailable === true,
            ],
    );
  const existingBlockers = new Set(roster.issues.filter(isPlacementBlocker).map(blockerIdentity));
  const explanationFor = (
    proposal: import('@run-planner/engine/simulation').RoomActionProposal,
  ): readonly string[] => {
    const blockers = proposal.blockers;
    if (blockers.length === 0) return Object.freeze([]);
    const proposedKey = roomActionKey(proposal.reference);
    const introduced = blockers.filter(
      (blocker) => !existingBlockers.has(blockerIdentity(blocker)),
    );
    const candidates = introduced.length > 0 ? introduced : blockers;
    const concernsProposal = (blocker: RoomActionPlacementBlocker) =>
      roomActionKey(blocker.reference) === proposedKey ||
      (blocker.kind === 'pastDeadline'
        ? blocker.precedingAction !== undefined &&
          roomActionKey(blocker.precedingAction) === proposedKey
        : blocker.kind === 'dependency'
          ? roomActionKey(blocker.dependency.action) === proposedKey
          : blocker.requiredAction !== undefined &&
            roomActionKey(blocker.requiredAction) === proposedKey);
    // The most direct blockers first: what must precede the moved action, then its deadline.
    const rank = (entry: RoomActionPlacementBlocker) =>
      (concernsProposal(entry) ? 0 : 2) + (entry.kind === 'pastDeadline' ? 1 : 0);
    const ranked = [...candidates].sort((left, right) => rank(left) - rank(right));
    const prefix = introduced.length === 0 ? 'Existing timeline issue: ' : '';
    return Object.freeze(
      [
        ...new Set(ranked.map((blocker) => `${prefix}${blockerSentence(blocker, proposedKey)}`)),
      ].slice(0, 2),
    );
  };
  const blockerSentence = (blocker: RoomActionPlacementBlocker, proposedKey: string): string => {
    const label = actionLabel(blocker.reference);
    if (blocker.kind === 'pastDeadline')
      // The moved action ordered first stands only after the point the other must precede.
      return blocker.precedingAction !== undefined &&
        roomActionKey(blocker.precedingAction) === proposedKey
        ? `${actionLabel(blocker.precedingAction)} must come after ${pointName(blocker.deadline)}.`
        : `${label} must come before ${pointName(blocker.deadline)}.`;
    if (blocker.kind !== 'dependency') {
      if (blocker.requiredAction !== undefined)
        return `${requiredFirstTitle(actionLabel(blocker.requiredAction))}.`;
      return blocker.unavailable === true
        ? `${label} waits on ${pointName(blocker.point)}, which this room never reaches.`
        : `${label} waits on ${pointName(blocker.point)}.`;
    }
    const prerequisite = blocker.dependency.action;
    const movingDependent = roomActionKey(blocker.reference) === proposedKey;
    const movingPrerequisite = roomActionKey(prerequisite) === proposedKey;
    // An Artificer replacement depends on the reward it converts.
    const artificerSource = allProjectedRows.find((row) => row.key === roomActionKey(prerequisite));
    const artificer =
      roster.rows.find((row) => row.key === roomActionKey(blocker.reference))?.sourceFamily
        ?.kind === 'artificer' && artificerSource?.rewardPayload !== undefined;
    const cageReward =
      blocker.reference.kind === 'interactLocalReward' &&
      prerequisite.kind === 'completeFieldsCage';
    const cageInteraction =
      (blocker.reference.kind === 'interactEncounter' ||
        blocker.reference.kind === 'interactGorgon') &&
      prerequisite.kind === 'completeFieldsCage';
    const nextCage =
      blocker.reference.kind === 'completeFieldsCage' &&
      (prerequisite.kind === 'interactEncounter' || prerequisite.kind === 'interactGorgon');
    const wheelReward =
      blocker.reference.kind === 'interactWheelReward' && prerequisite.kind === 'chooseRewardWheel';
    // A cage's own explanations name it by its cage, not its Unlock row's reward.
    const cageName = (phaseKey: string) =>
      encounterPhases.find((phase) => phase.address.phaseKey === phaseKey)?.label ?? phaseKey;
    if (artificer)
      // The source reads as the transformation its verb now names.
      return `${artificerSource?.labelParts === undefined ? actionLabel(prerequisite) : `Transform ${artificerSource.labelParts.name}`} first to create ${movingDependent ? 'this reward' : label}.`;
    if (cageReward)
      return `Unlock ${cageName(prerequisite.phaseKey)} to release ${movingDependent ? 'this reward' : label}.`;
    if (cageInteraction)
      return blocker.reference.kind === 'interactGorgon'
        ? `Unlock ${cageName(prerequisite.phaseKey)} to make Athena available.`
        : `Unlock ${cageName(prerequisite.phaseKey)}, then ${label}.`;
    if (nextCage)
      return `${actionLabel(prerequisite)} before unlocking ${cageName(blocker.reference.phaseKey)}.`;
    if (wheelReward) return `${actionLabel(prerequisite)} before collecting its reward.`;
    if (movingDependent) return `Requires: ${actionLabel(prerequisite)}.`;
    if (movingPrerequisite) return `${label} requires this action first.`;
    return `${label} requires ${actionLabel(prerequisite)} first.`;
  };
  const projectProposals = () =>
    proposalEntries.map(({ proposal, key }) =>
      Object.freeze({
        kind: proposal.kind,
        key,
        label:
          proposal.kind === 'unplace'
            ? 'Unplace delivery'
            : proposal.kind === 'remove'
              ? 'Remove from timeline'
              : `${proposal.kind === 'insert' ? 'Insert' : 'Move'} to position ${(proposal.toIndex ?? 0) + 1}`,
        reference: proposal.reference,
        structurallyAuthorable: proposal.structurallyAuthorable,
        explanations: explanationFor(proposal),
        ...(proposal.toIndex === undefined ? {} : { toIndex: proposal.toIndex }),
        ...(proposal.anchorIndex === undefined ? {} : { anchorIndex: proposal.anchorIndex }),
      }),
    );
  const controlAt = (address: SemanticAddress): WorkspaceRewardControl | undefined =>
    controls.find(
      (control) => semanticAddressKey(control.owner.address) === semanticAddressKey(address),
    );
  const controlForRole = (
    control: WorkspaceRewardControl,
    role: string,
  ): WorkspaceRewardControl => {
    const traitOffers = control.traitOffers?.filter(
      (child) => child.address.acquisitionRole === role,
    );
    const levelResolutions = control.levelResolutions?.filter(
      (child) => child.address.acquisitionRole === role,
    );
    const conversions = control.conversions?.filter(
      (child) => child.address.acquisitionRole === role,
    );
    const children = {
      ...(traitOffers === undefined ? {} : { traitOffers }),
      ...(levelResolutions === undefined ? {} : { levelResolutions }),
      ...(conversions === undefined ? {} : { conversions }),
    };
    return control.kind === 'countedReward'
      ? Object.freeze({ ...control, ...children })
      : Object.freeze({ ...control, ...children });
  };
  const purchaseRowProducts = shopPurchaseRowProducts(input, roomLocal, features);
  // A Nemesis result's collect names what her outcome spawns, not her offer.
  const pickupSites = sitesWithNemesisResultPickups(
    input.catalog,
    input.occurrence,
    input.biome.routeKey,
  );
  const labelOccurrence =
    pickupSites === input.occurrence.acquisitionSites || pickupSites === undefined
      ? input.occurrence
      : Object.freeze({ ...input.occurrence, acquisitionSites: pickupSites });
  const projectedRows = Object.freeze(
    presentedRows.map((row) => {
      const address = createRoomActionAddress(input.biome, input.occurrence.occurrenceId, row.key);
      const directControl = controlAt(row.owner);
      const incomingControl =
        row.reference.kind === 'interactIncomingReward' && row.owner.kind === 'acquisitionRole'
          ? controlAt(row.owner.owner)
          : undefined;
      const wheelKey =
        row.reference.kind === 'interactWheelReward' ? row.reference.wheelKey : undefined;
      const wheel =
        roomLocal.kind === 'ship'
          ? roomLocal.wheels.find((candidate) => candidate.key === wheelKey)
          : undefined;
      const wheelControl = wheel?.offers.find(
        (_offer, index) => index + 1 === wheel.pickedOfferIndex,
      )?.control;
      const rewardControl = directControl ?? incomingControl ?? wheelControl;
      const phase = encounterPhases.find((candidate) =>
        row.reference.kind === 'interactGorgon'
          ? candidate.gorgonAthena !== undefined &&
            semanticAddressKey(candidate.gorgonAthena.rewardOwner) === semanticAddressKey(row.owner)
          : semanticAddressKey(candidate.address) === semanticAddressKey(row.owner),
      );
      const traitOffer =
        row.reference.kind === 'interactEncounter'
          ? phase?.traitOffer
          : row.reference.kind === 'interactGorgon'
            ? phase?.gorgonAthena
            : undefined;
      const resolvedRewardControl =
        rewardControl === undefined
          ? undefined
          : row.reference.kind === 'interactIncomingReward'
            ? controlForRole(rewardControl, row.reference.acquisitionRole)
            : rewardControl;
      const fountainRarity =
        row.reference.kind !== 'useFountain'
          ? undefined
          : projectFountainRarityControl(
              createFountainRarityOutcomeAddress(address),
              input.occurrence.fountainRarityResult?.targetTraitKey,
              input.fountainRarityAssessment,
              input.fountainRarityOutcome,
              input.markerDestinations,
            );
      const artificerConversion = resolvedRewardControl?.conversions?.find(
        (conversion) => conversion.value.kind === 'artificer',
      );
      const artificerOutput =
        artificerConversion === undefined
          ? undefined
          : (() => {
              // The engine names the replacement's family and makes it follow its source.
              const replacementRow = presentedRows.find(
                (candidate) =>
                  candidate.sourceFamily?.kind === 'artificer' &&
                  candidate.dependencies.some(
                    (dependency) => roomActionKey(dependency.action) === row.key,
                  ),
              );
              if (replacementRow === undefined) return undefined;
              return controlAt(replacementRow.owner);
            })();
      const isArtificerReplacement = row.sourceFamily?.kind === 'artificer';
      const roleIsAcquired = (acquisitionRole: string): boolean => {
        const conversion = resolvedRewardControl?.conversions?.find(
          (candidate) => candidate.address.acquisitionRole === acquisitionRole,
        );
        return conversion === undefined || conversion.value.kind === 'normal';
      };
      const inlineTraitOffers = Object.freeze(
        (resolvedRewardControl?.traitOffers ?? []).filter((control) =>
          roleIsAcquired(control.address.acquisitionRole),
        ),
      );
      const inlineLevelResolutions = Object.freeze(
        (resolvedRewardControl?.levelResolutions ?? []).filter((control) =>
          roleIsAcquired(control.address.acquisitionRole),
        ),
      );
      const stygianWellTwist = (() => {
        if (row.reference.kind !== 'purchaseStygianWellOffer') return undefined;
        const generationKey = row.reference.generationKey;
        const offerKey = stygianWellGenerationItemKey(input.occurrence, generationKey);
        const candidateItemKeys =
          input.stygianWellAssessment?.(owner)?.twistCandidateItemKeysByGeneration[generationKey];
        if (offerKey !== 'RandomStoreItem' || candidateItemKeys === undefined) return undefined;
        const featureAddress = createRoomFeatureAddress(owner, {
          kind: 'stygianWellTwist',
          generationKey,
        });
        const marker = input.markerDestinations.marker(featureAddress);
        input.markerDestinations.setRoomTab([marker], 'actions');
        const itemLabelFor = (itemKey: string): string =>
          input.catalog.rewards.shops.byKey.RoomShop?.groups.values
            .flatMap((group) => group.options.values)
            .find((option) => option.key === itemKey)?.label ?? itemKey;
        const itemKey =
          stygianWellGenerationTwistResultKey(input.occurrence, generationKey) ?? null;
        return Object.freeze({
          address: featureAddress,
          generationKey,
          marker,
          itemKey,
          ...(itemKey === null ? {} : { itemLabel: itemLabelFor(itemKey) }),
          candidateItemKeys,
          candidateItems: Object.freeze(
            candidateItemKeys.map((itemKey) =>
              Object.freeze({ key: itemKey, label: itemLabelFor(itemKey) }),
            ),
          ),
          interactionKey: `stygianWellTwist:${semanticAddressKey(owner)}:${generationKey}`,
        });
      })();
      // The fountain use that makes the Pool's entry list stale hosts the list it regenerates.
      const purgingPoolRefresh = (() => {
        const refresh = input.purgingPoolAssessment?.(owner)?.refresh;
        const pool = input.occurrence.purgingPool;
        if (row.reference.kind !== 'useFountain' || refresh === undefined || pool === undefined)
          return undefined;
        const slots = assemblePurgingPoolSlots({
          catalog: input.catalog,
          markerDestinations: input.markerDestinations,
          owner,
          list: 'refresh',
          stored: pool.refreshTraitKeyBySlot ?? {},
          candidatesBySlot: refresh.candidateTraitKeysBySlot,
          declaredTraitKeys: Object.freeze([]),
          offeredSlotKeys: refresh.offeredSlotKeys,
        });
        input.markerDestinations.setRoomTab(
          slots.map((slot) => slot.marker),
          'actions',
        );
        return Object.freeze({ slots });
      })();
      const sourceFamily = row.sourceFamily;
      const phrasedParts = occurrenceActionLabelParts(
        input.catalog,
        row.reference,
        roomLocal,
        encounterPhases,
        resolvedRewardControl,
        labelOccurrence,
        input.occurrence.purgingPool?.traitKeyBySlot,
        sourceFamily,
        input.rerollTargetLabel,
        input.actionPhrases?.rows.get(row.key),
      );
      // A stale Talk row whose phase now holds no NPC names no one: its finding says why.
      const labelParts: OccurrenceActionLabelParts =
        row.stale && row.reference.kind === 'interactEncounter' && phrasedParts.npcKey === undefined
          ? Object.freeze({
              label: `${phrasedParts.verb ?? 'Talk to'} ?`,
              ...(phrasedParts.verb === undefined ? {} : { verb: phrasedParts.verb }),
              name: '?',
              unknown: true as const,
            })
          : phrasedParts;
      // A switch's drops carry its kind, which marks them as it marks the switch.
      const challengeSwitchKind =
        row.reference.kind === 'interactChallengeSwitch' || sourceFamily?.kind === 'challengeSwitch'
          ? observedChallengeSwitchKind(input.catalog, input.occurrence)
          : undefined;
      return Object.freeze({
        address,
        key: row.key,
        label: labelParts.label,
        ...(labelParts.verb === undefined ? {} : { verb: labelParts.verb }),
        ...(sourceFamily === undefined ? {} : { sourceFamily }),
        ...(challengeSwitchKind === undefined ? {} : { challengeSwitchKind }),
        ...(labelParts.slot === undefined ? {} : { slot: labelParts.slot }),
        ...(labelParts.travelDeal === undefined
          ? {}
          : {
              travelDeal: labelParts.travelDeal,
              shownLabel: labelParts.shownLabel ?? labelParts.label,
            }),
        ...(labelParts.name === undefined
          ? {}
          : {
              labelParts: Object.freeze({
                name: labelParts.name,
                ...(labelParts.verb === undefined ? {} : { verb: labelParts.verb }),
                ...(labelParts.suffix === undefined ? {} : { tag: labelParts.suffix }),
                ...(labelParts.place === undefined ? {} : { place: labelParts.place }),
                ...(labelParts.origin === undefined ? {} : { origin: labelParts.origin }),
                ...(labelParts.npcKey === undefined ? {} : { npcKey: labelParts.npcKey }),
                ...(labelParts.unknown === undefined ? {} : { unknown: labelParts.unknown }),
                ...(labelParts.traitKey === undefined ? {} : { traitKey: labelParts.traitKey }),
                ...(labelParts.object === undefined ? {} : { object: labelParts.object }),
                ...(labelParts.reward === undefined ? {} : { reward: labelParts.reward }),
              }),
            }),
        marker: input.markerDestinations.marker(address),
        ...(row.requiredScope === undefined ? {} : { requiredScope: row.requiredScope }),
        proposalKeys: Object.freeze(proposalKeysByAction.get(row.key) ?? []),
        reference: row.reference,
        participation: isGoldPickup(row)
          ? (goldCapability?.participation ?? row.participation)
          : row.participation,
        rank: row.rank,
        ...(row.stale || artificerOutput === undefined
          ? {}
          : {
              artificerOutput: Object.freeze({
                control: artificerOutput,
                label: 'Item' as const,
              }),
            }),
        ...(row.stale ||
        row.placementAssessment?.kind === 'invalid' ||
        resolvedRewardControl === undefined
          ? {}
          : {
              rewardPayload: rowRewardPayload(
                input.catalog,
                resolvedRewardControl,
                inlineLevelResolutions,
                inlineTraitOffers,
                !isArtificerReplacement &&
                  ((row.reference.kind === 'interactLocalReward' && roomLocal.kind !== 'fields') ||
                    ((row.reference.kind === 'interactShopOffer' ||
                      row.reference.kind === 'interactInfernalContractPedestal') &&
                      resolvedRewardControl.owner.kind === 'acquisitionEntry' &&
                      resolvedRewardControl.offerEditVisibility === 'visible') ||
                    (row.reference.kind === 'interactAcquisitionEntry' &&
                      // The Shop's Travel Deal item is authored on its line unless resolved here.
                      (sourceFamily?.kind !== 'shopTravelDealRefill' ||
                        resolvedRewardControl.owner.kind === 'acquisitionEntry') &&
                      resolvedRewardControl.offerEditVisibility === 'visible')),
              ),
            }),
        ...(row.placementAssessment === undefined
          ? {}
          : { placementAssessment: row.placementAssessment }),
        stale: row.stale,
        ...(row.contact.phaseKey === undefined ? {} : { phaseKey: row.contact.phaseKey }),
        timing: row.label,
        ...(row.stale || traitOffer === undefined ? {} : { traitOffer }),
        ...(fountainRarity === undefined ? {} : { fountainRarity }),
        ...(purgingPoolRefresh === undefined ? {} : { purgingPoolRefresh }),
        ...(stygianWellTwist === undefined ? {} : { stygianWellTwist }),
        ...(row.reference.kind === 'rerollStygianWell' || row.reference.kind === 'rerollPurgingPool'
          ? {
              featureRoll: assembleFeatureRerollSlots({
                catalog: input.catalog,
                markerDestinations: input.markerDestinations,
                owner,
                occurrence: input.occurrence,
                reroll: row.reference,
                wellCapability: input.stygianWellAssessment?.(owner),
                poolCapability: input.purgingPoolAssessment?.(owner),
              }),
            }
          : {}),
        ...purchaseRowProducts(row.reference, address, sourceFamily),
        ...purchaseGold(input.gold, row.owner),
        ...rowGoldGain(goldGains, address),
        ...rowFightGold(fightGold, address),
        executable: row.executable,
      });
    }),
  );
  const dueShrineRows = Object.freeze(
    (
      input.derivedAcquisitionEntries?.(
        createAcquisitionSiteAddress(owner, 'hermesShrineDelivery'),
      ) ?? Object.freeze([])
    ).flatMap((capability) => {
      const reference = capability.reference;
      if (
        capability.kind !== 'hermesShrineDelivery' ||
        reference === undefined ||
        projectedRows.some((row) => roomActionKey(row.reference) === roomActionKey(reference))
      )
        return [];
      const control = controlAt(capability.address);
      const actionAddress = createRoomActionAddress(
        input.biome,
        input.occurrence.occurrenceId,
        roomActionKey(reference),
      );
      return [
        Object.freeze({
          address: actionAddress,
          key: roomActionKey(reference),
          label: occurrenceActionLabel(
            input.catalog,
            reference,
            roomLocal,
            encounterPhases,
            control,
            input.occurrence,
            input.occurrence.purgingPool?.traitKeyBySlot,
            capability.sourceFamily,
          ),
          marker: input.markerDestinations.marker(actionAddress),
          proposalKeys: Object.freeze([]),
          reference,
          participation: 'required' as const,
          ...(capability.sourceFamily === undefined
            ? {}
            : { sourceFamily: capability.sourceFamily }),
          ...(capability.placement === undefined
            ? {}
            : {
                placement: Object.freeze({
                  command: capability.placement,
                  focus: Object.freeze({ owner: actionAddress, timing: 'after' as const }),
                }),
              }),
          rank: null,
          stale: false,
          ...(capability.phaseKey === undefined ? {} : { phaseKey: capability.phaseKey }),
          timing: capability.label ?? Object.freeze({ kind: 'afterDoorsOpen' as const }),
          executable: false,
        }),
      ];
    }),
  );
  const clockedTraitPickupRows = Object.freeze(
    (
      input.derivedAcquisitionEntries?.(createAcquisitionSiteAddress(owner, 'roomExit')) ??
      Object.freeze([])
    ).flatMap((capability) => {
      const rewardType = capability.rewardTypes?.[0];
      const reference = capability.reference;
      if (
        capability.kind !== 'clockedTraitPickup' ||
        reference === undefined ||
        capability.label === undefined ||
        capability.placement === undefined ||
        capability.rewardTypes?.length !== 1 ||
        rewardType === undefined ||
        projectedRows.some((row) => roomActionKey(row.reference) === roomActionKey(reference))
      )
        return [];
      const control = controlAt(capability.address);
      const actionAddress = createRoomActionAddress(
        input.biome,
        input.occurrence.occurrenceId,
        roomActionKey(reference),
      );
      const labelParts = occurrenceActionLabelParts(
        input.catalog,
        reference,
        roomLocal,
        encounterPhases,
        control,
        input.occurrence,
        input.occurrence.purgingPool?.traitKeyBySlot,
        capability.sourceFamily,
      );
      return [
        Object.freeze({
          address: actionAddress,
          key: roomActionKey(reference),
          label: labelParts.label,
          // Its one reward type names and shows the drop before it is placed.
          ...(labelParts.name === undefined
            ? {}
            : {
                labelParts: Object.freeze({
                  name: labelParts.name,
                  ...(labelParts.verb === undefined ? {} : { verb: labelParts.verb }),
                  ...(labelParts.origin === undefined ? {} : { origin: labelParts.origin }),
                  reward: Object.freeze({
                    offer: Object.freeze({ rewardType }),
                    boosted: false,
                  }),
                }),
              }),
          marker: input.markerDestinations.marker(actionAddress),
          proposalKeys: Object.freeze([]),
          reference,
          participation: 'optional' as const,
          ...(capability.sourceFamily === undefined
            ? {}
            : { sourceFamily: capability.sourceFamily }),
          placement: Object.freeze({
            command: capability.placement,
            focus: Object.freeze({ owner: actionAddress, timing: 'after' as const }),
          }),
          rank: null,
          stale: false,
          ...(capability.phaseKey === undefined ? {} : { phaseKey: capability.phaseKey }),
          timing: capability.label,
          executable: false,
        }),
      ];
    }),
  );
  const goldPickupRows =
    goldNeedsPlacement && goldCapability?.sourceOfferKey !== undefined
      ? (() => {
          const reference = Object.freeze({
            kind: 'interactAcquisitionEntry' as const,
            siteKey: goldCapability.address.site.pointKey,
            entryKey: goldCapability.address.entryKey,
          });
          const actionAddress = createRoomActionAddress(
            input.biome,
            input.occurrence.occurrenceId,
            roomActionKey(reference),
          );
          const required = goldCapability.participation === 'required';
          const control = controlAt(goldCapability.address);
          return [
            Object.freeze({
              address: actionAddress,
              key: roomActionKey(reference),
              label: occurrenceActionLabel(
                input.catalog,
                reference,
                roomLocal,
                encounterPhases,
                controlAt(goldCapability.address),
                input.occurrence,
                input.occurrence.purgingPool?.traitKeyBySlot,
                goldCapability.sourceFamily,
              ),
              marker: input.markerDestinations.marker(actionAddress),
              proposalKeys: Object.freeze([]),
              reference,
              participation: required ? ('required' as const) : ('optional' as const),
              ...(goldCapability.sourceFamily === undefined
                ? {}
                : { sourceFamily: goldCapability.sourceFamily }),
              ...(control === undefined
                ? {}
                : {
                    rewardPayload: Object.freeze({
                      control,
                      inlineLevelResolutions: Object.freeze([]),
                      inlineTraitOffers: Object.freeze([]),
                    }),
                  }),
              placement: Object.freeze({
                command: Object.freeze({
                  kind: 'PlaceEchoGoldPickup' as const,
                  entry: goldCapability.address,
                  sourceOfferKey: goldCapability.sourceOfferKey,
                }),
                focus: Object.freeze({ owner: actionAddress, timing: 'after' as const }),
              }),
              rank: null,
              stale: false,
              timing: Object.freeze({ kind: 'afterDoorsOpen' as const }),
              executable: false,
            }),
          ];
        })()
      : [];
  const allProjectedRows: WorkspaceRoomActions['rows'] = Object.freeze(
    [...projectedRows, ...dueShrineRows, ...clockedTraitPickupRows, ...goldPickupRows].map((row) =>
      input.blockingRowKeys?.has(row.key) === true
        ? Object.freeze({ ...row, blockingProduct: true as const })
        : row,
    ),
  );
  const unrankedOrStaleRows = Object.freeze(
    lifecycleTimeline.repairRows.flatMap(({ key }) => {
      if (skippedInteractionKeys.has(key)) return [];
      const projected = allProjectedRows.find((row) => row.key === key);
      if (projected === undefined) {
        throw new Error(`Room action timeline repair row ${key} has no projected row`);
      }
      return projected === undefined || goldPickupRows.some((row) => row.key === key)
        ? []
        : [projected];
    }),
  );
  // Unplaced rows are live things now; only stale rows stand outside the order.
  const repairRows = Object.freeze(unrankedOrStaleRows.filter((row) => row.stale));
  // The engine places each published outcome at its landing; this room keeps only its own.
  const steadyGrowthOutcomes = input.steadyGrowthOutcomes ?? [];
  const transcendentEmbryoOutcomes = input.transcendentEmbryoOutcomes ?? [];
  const activeLifecycleTimeline = scopeRoomLifecycleTimeline(
    appendTranscendentEmbryoTimelineEffects(
      appendSteadyGrowthTimelineEffects(
        {
          ...lifecycleTimeline,
          entries: lifecycleTimeline.entries.filter(
            (entry) => entry.kind !== 'action' || !skippedInteractionKeys.has(entry.action.key),
          ),
        },
        steadyGrowthOutcomes,
      ),
      transcendentEmbryoOutcomes,
    ),
    playedEncounterPhaseKeys(
      input.encounterPhaseStatus,
      createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
      lifecycleTimeline.graph.activeEncounterSlotKeys,
    ),
  );
  const steadyGrowthOutcomeByAddress = new Map(
    steadyGrowthOutcomes.map((outcome) => [semanticAddressKey(outcome.address), outcome] as const),
  );
  const steadyGrowth = Object.freeze(
    activeLifecycleTimeline.entries.flatMap((entry) => {
      if (entry.kind !== 'automaticEffect' || entry.effect !== 'steadyGrowth') return [];
      const outcome = steadyGrowthOutcomeByAddress.get(semanticAddressKey(entry.address));
      if (outcome === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${semanticAddressKey(entry.address)} has no Steady Growth outcome metadata`,
        );
      }
      return [
        Object.freeze({
          address: outcome.address,
          marker: input.markerDestinations.marker(outcome.address),
          phaseKey: outcome.phaseKey,
          sourceTraitKey: outcome.sourceTraitKey,
          ...(outcome.targetTraitKey === undefined
            ? {}
            : { targetTraitKey: outcome.targetTraitKey }),
          ...(outcome.targetTraitKey === undefined ||
          outcome.rarityBefore === undefined ||
          outcome.rarityAfter === undefined
            ? {}
            : {
                settledRarity: Object.freeze({
                  before: outcome.rarityBefore,
                  after: outcome.rarityAfter,
                }),
              }),
        }),
      ];
    }),
  );
  const transcendentEmbryoOutcomeByAddress = new Map(
    transcendentEmbryoOutcomes.map(
      (outcome) => [semanticAddressKey(outcome.address), outcome] as const,
    ),
  );
  const transcendentEmbryo = Object.freeze(
    activeLifecycleTimeline.entries.flatMap((entry) => {
      if (entry.kind !== 'automaticEffect' || entry.effect !== 'transcendentEmbryo') return [];
      const outcome = transcendentEmbryoOutcomeByAddress.get(semanticAddressKey(entry.address));
      if (outcome === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${semanticAddressKey(entry.address)} has no Transcendent Embryo outcome metadata`,
        );
      }
      return [
        Object.freeze({
          address: outcome.address,
          marker: input.markerDestinations.marker(outcome.address),
          phaseKey: outcome.phaseKey,
          rarity: outcome.transformationRarity,
          ...(outcome.value === undefined ? {} : { value: outcome.value }),
        }),
      ];
    }),
  );
  const proposals = projectProposals();
  const projectedTimeline = projectRoomLifecycleTimeline(
    input,
    activeLifecycleTimeline,
    roster.issues,
    roomLocal,
    encounterPhases,
    allProjectedRows,
    steadyGrowth,
    transcendentEmbryo,
  );
  const spawned = projectSpawnedLoot(
    input.catalog,
    input.spawnedLoot,
    projectedTimeline.entries,
    allProjectedRows,
    roomLocal,
  );
  const rows = rowsWithCreators(allProjectedRows, spawned);
  // The Timeline ends where the room's walk stops; what spawns past it is not yet shown.
  const stop = splitAtRoomStop(spawned.entries, lifecycleTimeline.entries, input);
  return Object.freeze({
    pointName,
    timeline: Object.freeze({
      ...projectedTimeline,
      entries: stop?.reached ?? spawned.entries,
      ...(stop === undefined ? {} : { notReached: stop.notReached }),
      ...(stop?.waitsOn === undefined ? {} : { waitsOn: stop.waitsOn }),
      ...(stop?.doorsWait === undefined ? {} : { doorsWait: stop.doorsWait }),
    }),
    ...(spawned.actionSpawns.length === 0 ? {} : { actionSpawns: spawned.actionSpawns }),
    ...(spawned.copies.length === 0 ? {} : { spawnCopies: spawned.copies }),
    interactionKey: semanticAddressKey(owner),
    owner,
    proposals: Object.freeze(proposals),
    repairRows,
    rows,
    ...(steadyGrowth.length === 0 ? {} : { steadyGrowth }),
    ...(transcendentEmbryo.length === 0 ? {} : { transcendentEmbryo }),
    ...phaseFightGold(fightGold, input.gold, owner),
    ...roomEntryGold(input.gold, owner),
  });
}

/**
 * Each created pickup's row with the row that made it: the source action of what an action
 * spawned or Sea Star copied, the purchase whose Travel Deal restocked it, and for a Hermes
 * Shrine delivery, its purchase in the Shrine's room.
 */
function rowsWithCreators(
  rows: readonly WorkspaceRoomActionRow[],
  spawned: Pick<ReturnType<typeof projectSpawnedLoot>, 'actionSpawns' | 'copies'>,
): readonly WorkspaceRoomActionRow[] {
  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  const creatorKey = new Map<string, string>();
  const sourceOf = new Map<string, WorkspaceSpawnSource>();
  for (const spawn of spawned.actionSpawns)
    for (const group of spawn.groups)
      for (const item of group.items) {
        creatorKey.set(item.actionKey, spawn.sourceActionKey);
        if (group.source !== undefined) sourceOf.set(item.actionKey, group.source);
      }
  for (const copy of spawned.copies) {
    creatorKey.set(copy.item.actionKey, copy.sourceActionKey);
    sourceOf.set(copy.item.actionKey, copy.source);
  }
  const restockedBy = new Map(
    rows.flatMap((row) =>
      row.travelDealLine === undefined ? [] : [[row.travelDealLine.kind, row] as const],
    ),
  );
  const restockLine = (
    row: WorkspaceRoomActionRow,
  ): NonNullable<WorkspaceRoomActionRow['travelDealLine']>['kind'] | undefined => {
    if (row.sourceFamily?.kind === 'shopTravelDealRefill') return 'worldShop';
    if (row.travelDeal !== true) return undefined;
    switch (row.reference.kind) {
      case 'interactAcquisitionEntry':
        return 'worldShop';
      case 'purchaseStygianWellOffer':
        return 'stygianWell';
      case 'purchaseHermesShrineOffer':
        return 'hermesShrine';
      default:
        return undefined;
    }
  };
  const inRoom = (
    creator: WorkspaceRoomActionRow,
    stage: NonNullable<WorkspaceRoomActionRow['madeBy']>['stage'],
    source?: WorkspaceSpawnSource,
  ): NonNullable<WorkspaceRoomActionRow['madeBy']> =>
    Object.freeze({
      label: creator.shownLabel ?? creator.label,
      ...(source === undefined || !sourceStandsBetween(source.family)
        ? {}
        : { source: source.name }),
      rowKey: creator.key,
      owner: creator.address,
      ...(stage === undefined ? {} : { stage }),
    });
  /** The creator's step that made the row's pickup, by what made it. */
  const stageOf = (
    row: WorkspaceRoomActionRow,
  ): NonNullable<WorkspaceRoomActionRow['madeBy']>['stage'] => {
    switch (row.sourceFamily?.kind) {
      case 'artificer':
        return 'result';
      case 'seaStar':
        return 'verbs';
      case 'echo':
        return row.sourceFamily.effect === 'doubleShop' ? 'verbs' : undefined;
      default:
        return undefined;
    }
  };
  const madeBy = (row: WorkspaceRoomActionRow): WorkspaceRoomActionRow['madeBy'] => {
    const spawner = creatorKey.get(row.key);
    const creator = spawner === undefined ? undefined : rowByKey.get(spawner);
    if (creator !== undefined && creator.key !== row.key)
      return inRoom(creator, stageOf(row), sourceOf.get(row.key));
    const line = restockLine(row);
    const purchase = line === undefined ? undefined : restockedBy.get(line);
    // The restock is its own decision, on the purchase's Restock line.
    if (purchase !== undefined && purchase.key !== row.key) return inRoom(purchase, undefined);
    const source = row.placementAssessment?.source;
    if (source?.kind !== 'hermesShrineDelivery') return undefined;
    const shrine = source.shrine;
    if (
      shrine.occurrenceId === row.address.occurrenceId &&
      shrine.biomeKey === row.address.biomeKey
    )
      return undefined;
    return Object.freeze({
      label: 'Hermes Shrine',
      owner: createRoomActionAddress(
        createBiomeAddress(shrine.routeKey, shrine.biomeKey),
        shrine.occurrenceId,
        roomActionKey({ kind: 'purchaseHermesShrineOffer', generationKey: source.generationKey }),
      ),
    });
  };
  return Object.freeze(
    rows.map((row) => {
      const creator = madeBy(row);
      return creator === undefined ? row : Object.freeze({ ...row, madeBy: creator });
    }),
  );
}

/**
 * Whether something stands between a pickup and the action that created it: a selected trait,
 * Sea Star's copy, the Artificer's conversion or an Echo trait's replay or duplicate. Otherwise
 * the action made it itself: talking to Eris or Nemesis, Heracles's fight, a switch's claim,
 * the Shrine purchase that delivers or the Travel Deal purchase that restocks.
 */
function sourceStandsBetween(family: AcquisitionEntrySourceFamily): boolean {
  switch (family.kind) {
    case 'trait':
    case 'seaStar':
    case 'artificer':
    case 'echo':
      return true;
    case 'nemesisEvent':
    case 'erisGift':
    case 'heraclesBounty':
    case 'challengeSwitch':
    case 'hermesShrineDelivery':
    case 'shopTravelDealRefill':
      return false;
  }
}

/** A whole gold number; a balance below zero takes the typographic minus. */
function goldNumber(gold: number): string {
  return gold < 0 ? `\u2212${-gold}` : `${gold}`;
}

function goldAmount(amount: GoldAmount): WorkspaceGoldAmount {
  return Object.freeze({
    label:
      amount.min === amount.max
        ? goldNumber(amount.min)
        : `${goldNumber(amount.min)}–${goldNumber(amount.max)}`,
  });
}

function purchaseGold(
  gold: GoldLedger | undefined,
  owner: SemanticAddress,
): Pick<WorkspaceRoomActionRow, 'price' | 'affordability'> {
  const priced = gold?.purchaseAt(owner);
  if (priced?.availability !== 'available' || priced.purchase.venue === 'free') return {};
  return purchaseCost(priced.purchase);
}

/** A purchase's price and, while the gold held before it is known, the chance it covers it. */
export function purchaseCost(purchase: {
  readonly price: GoldAmount;
  readonly balanceBefore: GoldBalance;
  readonly affordableProbability?: number;
}): WorkspacePurchaseCost {
  const { affordableProbability, balanceBefore, price } = purchase;
  return Object.freeze({
    price: goldAmount(price),
    ...(affordableProbability === undefined || balanceBefore.availability !== 'available'
      ? {}
      : {
          affordability: Object.freeze({
            ...purchaseAffordability(
              affordableProbability,
              balanceBefore.balance.variance === 0 && price.variance === 0,
            ),
            balanceBefore: goldBalanceLabel(balanceBefore.balance),
          }),
        }),
  });
}

/** The gold each timeline row in the room gains or loses outside its fight, by its row's key. */
function roomGoldGains(
  gold: GoldLedger | undefined,
  room: OccurrenceAddress,
): ReadonlyMap<string, GoldRowSummary> {
  const priced = gold?.roomAt(room);
  if (priced?.availability !== 'available') return new Map();
  return new Map(priced.room.rows.map((row) => [semanticAddressKey(row.roomAction), row] as const));
}

/** Each fight the room paid, by its fight's key. */
function roomFightGold(
  gold: GoldLedger | undefined,
  room: OccurrenceAddress,
): ReadonlyMap<string, GoldFightSummary> {
  const priced = gold?.roomAt(room);
  if (priced?.availability !== 'available') return new Map();
  return new Map(
    priced.room.fights.map((fight) => [semanticAddressKey(fight.fight), fight] as const),
  );
}

const FIGHT_GOLD_SOURCE_LABEL: Readonly<
  Record<GoldFightSummary['breakdown'][number]['source'], string>
> = Object.freeze({
  enemies: 'Enemies',
  passiveStore: 'Passive enemies',
  medea: 'Medea',
});

/** "+N" when exact, else "+N ± S" with its standard deviation. */
function fightGoldAmount(amount: {
  readonly mean: number;
  readonly spread: number;
  readonly exact: boolean;
}): string {
  const mean = goldNumber(Math.round(amount.mean));
  const signed = amount.mean < 0 ? mean : `+${mean}`;
  return amount.exact ? signed : `${signed} ± ${Math.max(1, Math.round(amount.spread))}`;
}

function fightGoldLabel(summary: GoldFightSummary): WorkspaceFightGold | undefined {
  if (Math.round(summary.mean) === 0) return undefined;
  return Object.freeze({
    label: fightGoldAmount(summary),
    breakdown: summary.breakdown
      .map((line) => `${FIGHT_GOLD_SOURCE_LABEL[line.source]} ${fightGoldAmount(line)}`)
      .join(' · '),
  });
}

/** The fight gold of a challenge switch's or locked door's press. */
function rowFightGold(
  fights: ReadonlyMap<string, GoldFightSummary>,
  row: SemanticAddress,
): Pick<WorkspaceRoomActionRow, 'fightGold'> {
  const fight = fights.get(semanticAddressKey(row));
  const gold = fight === undefined ? undefined : fightGoldLabel(fight);
  return gold === undefined ? {} : { fightGold: gold };
}

/**
 * Each encounter phase's fight gold, for its end banner; a Nemesis bet the phase
 * settles joins it as one figure, its payout a line of the breakdown.
 */
function phaseFightGold(
  fights: ReadonlyMap<string, GoldFightSummary>,
  gold: GoldLedger | undefined,
  room: OccurrenceAddress,
): Pick<WorkspaceRoomActions, 'phaseFightGold'> {
  const priced = gold?.roomAt(room);
  const bets =
    priced?.availability === 'available'
      ? priced.room.bets.filter((bet) => Math.round(bet.mean) !== 0)
      : [];
  const phaseFights = [...fights.values()].filter(
    (fight): fight is GoldFightSummary & { readonly fight: EncounterPhaseAddress } =>
      fight.fight.kind === 'encounterPhase' && Math.round(fight.mean) !== 0,
  );
  const phaseKeys = new Set([
    ...phaseFights.map((fight) => fight.fight.phaseKey),
    ...bets.map((bet) => bet.phase.phaseKey),
  ]);
  const phases = [...phaseKeys].map((phaseKey) => {
    const fight = phaseFights.find((candidate) => candidate.fight.phaseKey === phaseKey);
    const bet = bets.find((candidate) => candidate.phase.phaseKey === phaseKey);
    const parts = [...(fight === undefined ? [] : [fight]), ...(bet === undefined ? [] : [bet])];
    // Independent amounts: the means add and so do their variances.
    const total = {
      mean: parts.reduce((sum, part) => sum + part.mean, 0),
      spread: Math.sqrt(parts.reduce((sum, part) => sum + part.spread ** 2, 0)),
      exact: parts.every((part) => part.exact),
    };
    const breakdown = [
      ...(fight?.breakdown ?? []).map(
        (line) => `${FIGHT_GOLD_SOURCE_LABEL[line.source]} ${fightGoldAmount(line)}`,
      ),
      ...(bet === undefined ? [] : [`Nemesis bet ${fightGoldAmount(bet)}`]),
    ];
    return Object.freeze({
      phaseKey,
      gold: Object.freeze({
        label: fightGoldAmount(total),
        breakdown: breakdown.join(' · '),
        ...(Math.round(total.mean) < 0 ? { loss: true as const } : {}),
      }),
    });
  });
  return phases.length === 0 ? {} : { phaseFightGold: Object.freeze(phases) };
}

/** The room's entry gold, its urns, shown on its Room entered banner. */
function roomEntryGold(
  gold: GoldLedger | undefined,
  room: OccurrenceAddress,
): Pick<WorkspaceRoomActions, 'entryGold'> {
  const priced = gold?.roomAt(room);
  if (priced?.availability !== 'available') return {};
  const entry = priced.room.entry;
  if (entry === undefined || Math.round(entry.mean) === 0) return {};
  const label = fightGoldAmount(entry);
  return {
    entryGold: Object.freeze({ label, breakdown: `Urns ${label}` }),
  };
}

/** A row's or bet's gold summary in the fight gold's form. */
function goldGainLabel(gain: {
  readonly mean: number;
  readonly spread: number;
  readonly exact: boolean;
}): WorkspaceGoldAmount {
  return Object.freeze({
    label: fightGoldAmount(gain),
    ...(Math.round(gain.mean) < 0 ? { loss: true as const } : {}),
  });
}

/** The gold the ledger books against this row. */
function rowGoldGain(
  gains: ReadonlyMap<string, GoldRowSummary>,
  row: SemanticAddress,
): Pick<WorkspaceRoomActionRow, 'goldGained'> {
  const gain = gains.get(semanticAddressKey(row));
  if (gain === undefined || Math.round(gain.mean) === 0) return {};
  const hint = [...new Set((gain.estimates ?? []).map(goldEstimateHint))].join(' · ');
  return {
    goldGained: Object.freeze({ ...goldGainLabel(gain), ...(hint === '' ? {} : { hint }) }),
  };
}

/** Why an estimated gain pays the amount planned: the game's range is left to play. */
function goldEstimateHint(estimate: GoldEstimate): string {
  switch (estimate.basis) {
    case 'timeSwitchClaim':
      return `Pays up to ${goldNumber(estimate.range.max)} by finish time; planned at ${goldNumber(estimate.value)}`;
    case 'heraclesBounty':
      return `Pays up to ${goldNumber(estimate.range.max)} by marked kills; planned at ${goldNumber(estimate.value)}`;
  }
}

/**
 * The chance to afford as a whole percent, toned by the percent shown; only an
 * exact balance and price are certain either way.
 */
export function purchaseAffordability(
  probability: number,
  exact: boolean,
): Omit<WorkspacePurchaseAffordability, 'balanceBefore'> {
  const percent = Math.round(probability * 100);
  const label =
    exact || (percent > 0 && percent < 100) ? `${percent}%` : percent >= 100 ? '>99%' : '<1%';
  const tone = percent >= 90 ? 'high' : percent >= 50 ? 'medium' : 'low';
  return Object.freeze({ label, tone });
}

/**
 * A balance: its rounded mean, followed by its spread (one standard deviation,
 * to the nearest 5, or the nearest 10 from 50 up, never below one step) unless exact.
 */
export function goldBalanceLabel(moments: GoldMoments): WorkspaceGoldAmount {
  const mean = goldNumber(Math.round(moments.mean));
  if (moments.variance === 0) return Object.freeze({ label: mean });
  const deviation = Math.sqrt(moments.variance);
  const step = deviation < 50 ? 5 : 10;
  const spread = Math.max(step, Math.round(deviation / step) * step);
  return Object.freeze({ label: `${mean} ±${spread}` });
}

type PurchaseRowProducts = Pick<WorkspaceRoomActionRow, 'travelDealLine' | 'purchaseRemoval'>;

/**
 * Purchase and collect rows: the Travel Deal line under the purchase the engine
 * names as its trigger, and the delete that undoes the purchase or collect.
 */
function shopPurchaseRowProducts(
  input: WorkspaceOccurrenceActionsInput,
  roomLocal: WorkspaceRoomLocal,
  features: readonly WorkspaceRoomFeature[],
): (
  reference: RoomActionReference,
  address: RoomActionSemanticAddress,
  sourceFamily: WorkspaceRoomActionRow['sourceFamily'],
) => PurchaseRowProducts {
  const owner = createOccurrenceAddress(input.biome, input.occurrence.occurrenceId);
  const shrineRefill = features.find(
    (feature): feature is Extract<WorkspaceRoomFeature, { readonly kind: 'hermesShrine' }> =>
      feature.kind === 'hermesShrine',
  )?.travelDealRefill;
  const wellRefill = features.find(
    (feature): feature is Extract<WorkspaceRoomFeature, { readonly kind: 'stygianWell' }> =>
      feature.kind === 'stygianWell',
  )?.travelDealRefill;
  const shopTravel =
    roomLocal.kind === 'shop'
      ? roomLocal.supplementalOffers.find(
          (offer) => offer.kind === 'travelDealRefill' || offer.kind === 'travelDealInvalid',
        )
      : undefined;
  const removal = (command: NonNullable<PurchaseRowProducts['purchaseRemoval']>['command']) =>
    Object.freeze({ purchaseRemoval: Object.freeze({ command: Object.freeze(command) }) });
  return (reference, address, sourceFamily) => {
    switch (reference.kind) {
      case 'interactShopOffer':
        return {
          ...(shopTravel?.kind === 'travelDealRefill' &&
          shopTravel.sourceOfferKey === reference.offerKey
            ? { travelDealLine: Object.freeze({ kind: 'worldShop' as const, offer: shopTravel }) }
            : {}),
          ...removal({
            kind: 'ReplaceShopPurchaseParticipation',
            offer: createShopOfferAddress(input.biome, owner.occurrenceId, reference.offerKey),
            purchased: false,
          }),
        };
      case 'interactAcquisitionEntry':
        return sourceFamily?.kind === 'shopTravelDealRefill'
          ? removal({ kind: 'RemoveRoomAction', action: address })
          : {};
      case 'interactInfernalContractPedestal':
        return removal({
          kind: 'SetInfernalContractPedestalCollected',
          pedestal: createInfernalContractPedestalAddress(input.biome, owner.occurrenceId),
          collected: false,
        });
      case 'purchaseStygianWellOffer':
        return {
          ...(wellRefill?.sourceGenerationKey === reference.generationKey
            ? {
                travelDealLine: Object.freeze({ kind: 'stygianWell' as const, refill: wellRefill }),
              }
            : {}),
          ...removal({
            kind: 'SetStygianWellPurchase',
            occurrence: owner,
            generationKey: reference.generationKey,
            purchased: false,
          }),
        };
      case 'purchaseHermesShrineOffer':
        return removal({
          kind: 'SetHermesShrinePurchase',
          occurrence: owner,
          generationKey: reference.generationKey,
          purchased: false,
        });
      // The rush that triggers the Travel Deal refill carries its line.
      case 'rushHermesShrineOffer':
        return {
          ...(shrineRefill !== undefined &&
          shrineRefill.sourceGenerationKey === reference.generationKey
            ? {
                travelDealLine: Object.freeze({
                  kind: 'hermesShrine' as const,
                  refill: shrineRefill,
                }),
              }
            : {}),
          ...removal({
            kind: 'SetHermesShrineRush',
            occurrence: owner,
            generationKey: reference.generationKey,
            rushed: false,
          }),
        };
      default:
        return {};
    }
  };
}

export { roomActionsForOccurrence };
