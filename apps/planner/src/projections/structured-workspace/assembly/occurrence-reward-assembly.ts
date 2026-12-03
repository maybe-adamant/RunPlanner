import type {
  AuthoredNemesisBetOutcome,
  ResolvedRoutePosition,
} from '@run-planner/engine/authored-project';
import { generatedEnemyLabel } from '@planner/projections/encounterIssueCopy';
import {
  projectEncounterComposition,
  projectGeneratedMenace,
} from '../interactions/generated-encounter-projection';
import type {
  WorkspaceAcquisitionConversionControl,
  WorkspaceLevelResolutionControl,
  WorkspaceTraitCarrierChildControl,
  WorkspaceTraitOfferControl,
} from '../contracts/traits';
import {
  createAcquisitionRoleAddress,
  createAetosPhaseAddress,
  createAnomalyClearedPhaseAddress,
  createNemesisBetPhaseAddress,
  createFigLeafPhaseAddress,
  createGorgonPhaseAddress,
  createIncomingRewardAddress,
  createInfernalContractPedestalAddress,
  infernalContractPedestalProfile,
  INFERNAL_CONTRACT_ENTRY_KEY,
  createLevelResolutionAddress,
  createLocalRewardAddress,
  createNemesisRandomEventAddress,
  createRewardWheelOfferAddress,
  createShopOfferAddress,
  createTraitOfferAddress,
  materializeGorgonAthenaOffer,
  nemesisGeneratedPickupSiteKey,
  sitesWithNemesisResultPickups,
  rerolledRewardOf,
  semanticAddressKey,
  discoverAuthoredTraitCarrierChildren,
  type AcquisitionEntryAddress,
  type AcquisitionSiteAddress,
  type AuthoredRewardState,
  type AuthoredTraitOffer,
  type BiomeAddress,
  type EncounterPhaseAddress,
  type LevelResolutionAddress,
  type RoomOccurrence,
  type SemanticAddress,
  type TraitOfferAddress,
  type AcquisitionRoleAddress,
} from '@run-planner/engine/authored-project';
import {
  countedRewardBinding,
  takenPairRole,
  traitGiverForAcquisitionRole,
} from '@run-planner/engine/authored-project';
import {
  encounterNpcKey,
  isCombatBearingEncounterPhaseKind,
  type Catalog,
  type EncounterRewardWheelAttachment,
  type RoomDeclaration,
} from '@run-planner/engine/catalog-schema';
import type { CountedRewardBinding, ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import type {
  EncounterPhaseSequenceStatus,
  FigLeafPhaseCandidateSupport,
  FieldsBatchFacts,
  GorgonPhaseCandidateSupport,
  AcquisitionConversionCandidateCapability,
  ChaosCandidateCapability,
  ZagreusContractCandidateCapability,
  SelectedLevelResolutionAssessment,
} from '@run-planner/engine/simulation';
import {
  encounterCompositionView,
  encounterPhaseAuthoringDomainForRoom,
  type EncounterPhaseAuthoringDomain,
  type EncounterPhaseAuthoringRoomOptions,
} from '@run-planner/engine/simulation';
import type {
  CountedRewardCandidateOwner,
  RewardCandidateOwner,
} from '@planner/projections/candidates/candidateProjection';
import { resolveWorkspaceFixedRewardOffer } from './catalog-room';
import { StructuredWorkspaceProjectionContractError } from '../contract';
import type {
  WorkspaceEncounterCustomizationDecision,
  WorkspaceEncounterPhase,
} from '../contracts/locals';
import type { WorkspaceRewardControl } from '../contracts/rewards';
import type { WorkspaceMarkerDestinationEmitter } from '../navigation/marker-builder';

type OccurrenceRewardCandidateOwner = Exclude<
  RewardCandidateOwner,
  { readonly kind: 'startingReward' }
>;

/**
 * The occurrence assembler consumes only the lifecycle facts needed to project
 * this occurrence. Expected-owner enumeration remains intentionally elsewhere.
 */
export interface WorkspaceOccurrenceProjectionFacts {
  readonly authoredAdditionalExitKeys: readonly string[];
  readonly detailsActive: boolean;
  readonly infernalContractPedestalActive?: boolean;
  readonly validlyEmptyShopOfferKeys?: readonly string[];
  readonly chaosPlacement?: ChaosCandidateCapability;
  readonly chaosGateForced: boolean;
  readonly zagreusContractPlacement?: ZagreusContractCandidateCapability;
}

function traitCarrierChildren(
  catalog: Catalog,
  address: TraitOfferAddress,
  offer: AuthoredTraitOffer,
  markerDestinations: WorkspaceMarkerDestinationEmitter,
): readonly WorkspaceTraitCarrierChildControl[] {
  return Object.freeze(
    discoverAuthoredTraitCarrierChildren(catalog, address, offer).map((child) =>
      Object.freeze({ ...child, marker: markerDestinations.marker(child.address) }),
    ),
  );
}

export type WorkspaceDerivedAcquisitionEntry = {
  readonly address: AcquisitionEntryAddress;
  readonly kind:
    | 'echoDoubleShopReward'
    | 'echoLastReward'
    | 'hermesShrineDelivery'
    | 'clockedTraitPickup'
    | 'acquisitionResolvedReward'
    | 'travelDealRefill';
  readonly sourceOfferKey?: string;
  readonly slotIndex?: number;
  readonly rewardTypes?: readonly string[];
  readonly fixedReward?: AuthoredRewardState;
  readonly producerLifecycleKey?: string;
  /** The row that places a due delivery or clocked drop, and how the editor names its timing. */
  readonly reference?: import('@run-planner/engine/authored-project').RoomActionReference;
  readonly label?: import('@run-planner/engine/simulation').RoomActionRowLabel;
  /** A due delivery's or clocked drop's phase on the Timeline, as its placed row's. */
  readonly phaseKey?: string;
  /** The command placing a due delivery or clocked drop where it is live. */
  readonly placement?: import('@run-planner/engine/simulation').TimedPickupPlacementCommand;
  readonly participation?: 'required' | 'optional';
  readonly retainedSourceMismatch?: boolean;
  readonly eligibleSourceOfferKeys?: readonly string[];
  /** The Shop stock an Echo Gold duplicate's source purchase came from. */
  readonly sourceOfferGeneration?: import('@run-planner/engine/authored-project').ShopOfferGeneration;
  /** What creates a derived pickup, as the engine publishes it. */
  readonly sourceFamily?: import('@run-planner/engine/authored-project').AcquisitionEntrySourceFamily;
};

export interface WorkspaceOccurrenceRewardAssemblyInput {
  /** The room's screen reroll counts, where a screen can be or was rerolled. */
  readonly screenRerolls?: import('./screen-reroll-assembly').WorkspaceScreenRerollSource;
  readonly preparedEncounterDefinitionKeysBySlot?: Readonly<Record<string, string>>;
  readonly configuredRivalsRank: number;
  readonly routePosition: ResolvedRoutePosition;
  readonly biome: BiomeAddress;
  readonly catalog: Catalog;
  readonly encounterPhaseStatus: (
    phase: EncounterPhaseAddress,
  ) => EncounterPhaseSequenceStatus | undefined;
  readonly figLeafSupport?: (
    phase: EncounterPhaseAddress,
  ) => FigLeafPhaseCandidateSupport | undefined;
  readonly gorgonSupport?: (
    phase: EncounterPhaseAddress,
  ) => GorgonPhaseCandidateSupport | undefined;
  readonly fieldsBatchFacts?: FieldsBatchFacts;
  readonly facts: WorkspaceOccurrenceProjectionFacts;
  readonly levelResolutionAssessment: (
    owner: LevelResolutionAddress,
  ) => SelectedLevelResolutionAssessment | undefined;
  readonly acquisitionConversionCandidate?: (
    owner: AcquisitionRoleAddress,
  ) => AcquisitionConversionCandidateCapability | undefined;
  readonly isActiveTraitOffer: (owner: TraitOfferAddress) => boolean;
  readonly derivedAcquisitionEntries?: (
    site: AcquisitionSiteAddress,
  ) => readonly WorkspaceDerivedAcquisitionEntry[];
  readonly markerDestinations: WorkspaceMarkerDestinationEmitter;
  readonly occurrence: RoomOccurrence;
  /** The route offer composed with this entry's occurrence-owned acquisition payload. */
  readonly startingReward?: AuthoredRewardState | null;
}

export function workspaceAcquisitionRoleLabel(acquisitionRole: string): string {
  switch (acquisitionRole) {
    case 'self':
      return 'Reward';
    // A Trial's entry pickups and its remaining god each hold one god's boon.
    case 'source':
    case 'lootA':
    case 'lootB':
    case 'remainingGod':
      return 'Boon';
    case 'hiddenSource':
      return 'Mystery Boon';
    case 'box':
      return 'Blind Box';
    default:
      return acquisitionRole
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^./, (character) => character.toUpperCase());
  }
}

function traitOfferControls(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  owner: OccurrenceRewardCandidateOwner,
  reward: AuthoredRewardState,
): readonly WorkspaceTraitOfferControl[] {
  if (!input.facts.detailsActive) return Object.freeze([]);
  const controls: WorkspaceTraitOfferControl[] = [];
  const takenRole =
    owner.kind === 'incomingReward'
      ? takenPairRole(input.catalog, reward.offer, input.occurrence.roomActions.order)
      : undefined;
  const roles = input.catalog.rewards.rewardTypes.byKey[reward.offer.rewardType]?.acquisitionRoles;
  for (const [acquisitionRole, offer] of Object.entries(reward.traitOffersByAcquisitionRole)) {
    // A Trial's remaining god follows the room's pick; a screen kept for the
    // other god stays its own, and the engine reports the change.
    const pairRemainder = roles?.byKey[acquisitionRole]?.resolution.kind === 'pairRemainder';
    const expectedGiverKey = traitGiverForAcquisitionRole(
      input.catalog,
      reward.offer,
      acquisitionRole,
      takenRole,
    );
    if (pairRemainder && offer === null && expectedGiverKey === undefined) continue;
    const giverKey = pairRemainder && offer !== null ? offer.giverKey : expectedGiverKey;
    if (giverKey === undefined) {
      throw new StructuredWorkspaceProjectionContractError(
        `${semanticAddressKey(owner.address)} has trait role ${acquisitionRole} without an in-scope giver`,
      );
    }
    const giver = input.catalog.traitGivers.byKey[giverKey];
    if (giver === undefined) continue;
    const address = createTraitOfferAddress(owner.address, acquisitionRole);
    // Exact engine candidate capability distinguishes reached spell children.
    // Unreached authored children remain retained but publish no app controls.
    if (giver.providerKind === 'spell' && !input.isActiveTraitOffer(address)) continue;
    if (offer === null) {
      const marker = input.markerDestinations.marker(address);
      controls.push(
        Object.freeze({
          acquisitionRoleLabel: workspaceAcquisitionRoleLabel(acquisitionRole),
          address,
          giver,
          marker,
          offer: null,
          children: Object.freeze([]),
          contextReached: input.isActiveTraitOffer(address),
          rewardOwner: owner.address,
        }),
      );
      continue;
    }
    if (giverKey !== offer.giverKey) {
      throw new StructuredWorkspaceProjectionContractError(
        `${semanticAddressKey(owner.address)} trait role ${acquisitionRole} has giver ${offer.giverKey}, expected ${giverKey}`,
      );
    }
    const marker = input.markerDestinations.marker(address);
    const screenRerolls = input.screenRerolls?.(
      { kind: 'traitOffer', giverKey },
      offer.rerolledScreens?.length,
    );
    controls.push(
      Object.freeze({
        acquisitionRoleLabel: workspaceAcquisitionRoleLabel(acquisitionRole),
        address,
        giver,
        marker,
        offer,
        children: traitCarrierChildren(input.catalog, address, offer, input.markerDestinations),
        contextReached: input.isActiveTraitOffer(address),
        rewardOwner: owner.address,
        ...(screenRerolls === undefined ? {} : { screenRerolls }),
      }),
    );
  }
  return Object.freeze(controls);
}

function levelResolutionControls(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  owner: OccurrenceRewardCandidateOwner,
  reward: AuthoredRewardState,
): readonly WorkspaceLevelResolutionControl[] {
  if (reward.levelResolutionsByAcquisitionRole === undefined) return Object.freeze([]);
  return Object.freeze(
    Object.entries(reward.levelResolutionsByAcquisitionRole).flatMap(([acquisitionRole, value]) => {
      const address = createLevelResolutionAddress(owner.address, acquisitionRole);
      const assessment = input.levelResolutionAssessment(address);
      if (assessment === undefined) return [];
      const levelCount = assessment.assessment.levelCount;
      // Only a chosen Pom has a dialog; a random Pom's target is picked on its own control.
      const marker = input.markerDestinations.marker(
        address,
        undefined,
        value.kind === 'choice' ? address : undefined,
      );
      const settledEmptyNoOp =
        value.kind === 'random' &&
        value.targetTraitKey === null &&
        assessment.assessment.emptyTargetAllowed &&
        assessment.assessment.eligibleTargetCount === 0 &&
        assessment.assessment.findings.length === 0;
      const screenRerolls =
        value.kind === 'choice'
          ? input.screenRerolls?.(
              { kind: 'levelChoice', rewardType: reward.offer.rewardType },
              value.rerolledScreens?.length,
            )
          : undefined;
      return [
        Object.freeze({
          acquisitionRoleLabel: workspaceAcquisitionRoleLabel(acquisitionRole),
          address,
          levelCount,
          settledEmptyNoOp,
          fallsBackToGold: assessment.assessment.fallsBackToGold,
          marker,
          rewardOwner: owner.address,
          value,
          ...(screenRerolls === undefined ? {} : { screenRerolls }),
        }),
      ];
    }),
  );
}

function conversionControls(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  owner: OccurrenceRewardCandidateOwner,
  reward: AuthoredRewardState,
): readonly WorkspaceAcquisitionConversionControl[] {
  if (!input.facts.detailsActive) return Object.freeze([]);
  const declaration = input.catalog.rewards.rewardTypes.byKey[reward.offer.rewardType];
  if (declaration === undefined) {
    throw new StructuredWorkspaceProjectionContractError(
      `${semanticAddressKey(owner.address)} has unknown reward type ${reward.offer.rewardType}`,
    );
  }
  return Object.freeze(
    declaration.acquisitionRoles.values.map((role) => {
      const address = createAcquisitionRoleAddress(owner.address, role.key);
      const value = reward.dispositionByAcquisitionRole[role.key];
      if (value === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${semanticAddressKey(owner.address)} lacks acquisition disposition for ${role.key}`,
        );
      }
      const anvilResult = reward.anvilResultsByAcquisitionRole?.[role.key];
      const hexActivation = reward.hexActivationsByAcquisitionRole?.[role.key];
      return Object.freeze({
        acquisitionRoleLabel: workspaceAcquisitionRoleLabel(role.key),
        address,
        marker: input.markerDestinations.marker(address),
        rewardOwner: owner.address,
        value,
        ...(anvilResult === undefined
          ? {}
          : {
              anvilResult,
              anvilApplies: input.acquisitionConversionCandidate?.(address)?.anvil !== undefined,
            }),
        ...(hexActivation === undefined ? {} : { hexActivation }),
      });
    }),
  );
}

function realizedAcquisitionForReward(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  owner: OccurrenceRewardCandidateOwner,
  offer: ResolvedRewardOffer | null,
  authoredReward: AuthoredRewardState | null,
): WorkspaceRewardControl['realizedAcquisition'] {
  if (input.acquisitionConversionCandidate === undefined) return undefined;
  const rewardType = authoredReward?.offer.rewardType ?? offer?.rewardType;
  if (rewardType === undefined) return undefined;
  const declaration = input.catalog.rewards.rewardTypes.byKey[rewardType];
  if (declaration === undefined) return undefined;
  const realized = declaration.acquisitionRoles.values
    .map(
      (role) =>
        input.acquisitionConversionCandidate?.(
          createAcquisitionRoleAddress(owner.address, role.key),
        )?.realizedAcquisition,
    )
    .find((acquisition) => acquisition !== undefined);
  if (realized === undefined) return undefined;
  return Object.freeze({ rewardType: realized.acquisition.gameName });
}

/**
 * A rerolled owner keeps its first draw as the edited offer; the acquisition
 * children and what is collected follow the reward its rerolls left.
 */
function withRerolledReward(
  control: WorkspaceRewardControl,
  rerolled: AuthoredRewardState | undefined,
): WorkspaceRewardControl {
  return rerolled === undefined
    ? control
    : Object.freeze({ ...control, rerolledOffer: rerolled.offer });
}

export function rewardControl(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  owner: OccurrenceRewardCandidateOwner,
  binding: CountedRewardBinding | undefined,
  offer: ResolvedRewardOffer | null,
  authoredReward: AuthoredRewardState | null,
  explicitRewardTypes: readonly string[] = Object.freeze(offer === null ? [] : [offer.rewardType]),
  retainedSourceMismatch = false,
  derivedReplaySeed?: WorkspaceRewardControl['derivedReplaySeed'],
  suppressOfferPicker = false,
): WorkspaceRewardControl {
  const payloadDeferred =
    (owner.kind === 'shopOffer' || owner.kind === 'infernalContractPedestal') &&
    offer !== null &&
    input.catalog.rewards.rewardTypes.byKey[offer.rewardType]?.sourceResolution?.kind ===
      'acquisitionRole';
  const fixedRewardType =
    offer === null && explicitRewardTypes.length === 1 ? explicitRewardTypes[0] : undefined;
  const fixedPayloadDomain =
    fixedRewardType === undefined
      ? undefined
      : input.catalog.rewards.rewardTypes.byKey[fixedRewardType]?.payloadDomain;
  const fixedPayloadDeclaration =
    fixedPayloadDomain === undefined
      ? undefined
      : input.catalog.rewards.payloadDomains.byKey[fixedPayloadDomain];
  const authoringStartStep =
    fixedPayloadDeclaration?.kind === 'oneOf'
      ? ('source' as const)
      : fixedPayloadDeclaration?.kind === 'distinctPair'
        ? ('firstGod' as const)
        : undefined;
  const authoringSeed =
    authoringStartStep === undefined || fixedRewardType === undefined
      ? undefined
      : Object.freeze({ rewardType: fixedRewardType });
  const realizedAcquisition = realizedAcquisitionForReward(input, owner, offer, authoredReward);
  return binding === undefined
    ? Object.freeze({
        kind: 'explicitReward' as const,
        ...(realizedAcquisition === undefined ? {} : { realizedAcquisition }),
        ...(authoringStartStep === undefined ? {} : { authoringStartStep }),
        ...(authoringSeed === undefined ? {} : { authoringSeed }),
        marker: input.markerDestinations.marker(owner.address),
        offer,
        offerEditVisibility: suppressOfferPicker
          ? ('hidden' as const)
          : offer === null ||
              offer.payload !== undefined ||
              payloadDeferred ||
              retainedSourceMismatch
            ? ('visible' as const)
            : ('hidden' as const),
        ...(derivedReplaySeed === undefined ? {} : { derivedReplaySeed }),
        owner,
        retainedSourceMismatch,
        traitOffers:
          authoredReward === null || payloadDeferred || realizedAcquisition !== undefined
            ? Object.freeze([])
            : traitOfferControls(input, owner, authoredReward),
        levelResolutions:
          authoredReward === null || payloadDeferred || realizedAcquisition !== undefined
            ? Object.freeze([])
            : levelResolutionControls(input, owner, authoredReward),
        conversions:
          authoredReward === null || payloadDeferred
            ? Object.freeze([])
            : conversionControls(input, owner, authoredReward),
        rewardTypes: Object.freeze([...explicitRewardTypes]),
      })
    : Object.freeze({
        kind: 'countedReward' as const,
        ...(realizedAcquisition === undefined ? {} : { realizedAcquisition }),
        binding,
        marker: input.markerDestinations.marker(owner.address),
        offer,
        offerEditVisibility:
          offer === null || offer.payload !== undefined || retainedSourceMismatch
            ? ('visible' as const)
            : ('hidden' as const),
        owner: owner as CountedRewardCandidateOwner,
        retainedSourceMismatch,
        traitOffers:
          authoredReward === null || realizedAcquisition !== undefined
            ? Object.freeze([])
            : traitOfferControls(input, owner, authoredReward),
        levelResolutions:
          authoredReward === null || realizedAcquisition !== undefined
            ? Object.freeze([])
            : levelResolutionControls(input, owner, authoredReward),
        conversions:
          authoredReward === null
            ? Object.freeze([])
            : conversionControls(input, owner, authoredReward),
      });
}

function incomingRewardBinding(
  room: RoomDeclaration,
  state: Extract<
    RoomOccurrence['state'],
    { readonly kind: 'anomaly' | 'counted' | 'ephyraCombat' | 'freeReward' }
  >,
): CountedRewardBinding {
  const binding = countedRewardBinding(room, state.kind, { kind: 'incomingReward' });
  if (binding === undefined)
    throw new StructuredWorkspaceProjectionContractError(
      state.kind === 'freeReward'
        ? `${room.gameName} free Preboss reward has no declared counted binding`
        : `${room.gameName} counted incoming reward has no declared binding`,
    );
  return binding;
}

export function controlsForOccurrence(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  room: RoomDeclaration,
): readonly WorkspaceRewardControl[] {
  const { occurrence } = input;
  const controls: WorkspaceRewardControl[] = [];
  const incoming = createIncomingRewardAddress(input.biome, occurrence.occurrenceId);
  if (input.startingReward !== undefined) {
    const binding = input.catalog.runStartReward.incomingReward;
    if (binding.kind !== 'countedChoice') {
      throw new StructuredWorkspaceProjectionContractError(
        'run-start reward must expose a counted reward binding',
      );
    }
    controls.push(
      rewardControl(
        input,
        { kind: 'incomingReward', address: incoming },
        undefined,
        input.startingReward?.offer ?? null,
        input.startingReward,
        binding.allowedRewardTypes,
        false,
        undefined,
        true,
      ),
    );
  }
  const addIncoming = (
    state: Extract<
      RoomOccurrence['state'],
      { readonly kind: 'anomaly' | 'counted' | 'ephyraCombat' | 'freeReward' }
    >,
  ) => {
    const rerolled = rerolledRewardOf(occurrence, incoming);
    controls.push(
      withRerolledReward(
        rewardControl(
          input,
          { kind: 'incomingReward', address: incoming },
          incomingRewardBinding(room, state),
          state.reward?.offer ?? null,
          rerolled ?? state.reward,
        ),
        rerolled,
      ),
    );
  };
  switch (occurrence.state.kind) {
    case 'anomaly':
    case 'counted':
    case 'freeReward':
      addIncoming(occurrence.state);
      break;
    case 'ephyraCombat': {
      addIncoming(occurrence.state);
      break;
    }
    case 'fieldsCombat': {
      const group = room.localChildren.find((child) => child.kind === 'boundedRewardSlots');
      if (group?.kind !== 'boundedRewardSlots') break;
      const activeSlotKeys = new Set(
        group.slotKeys.slice(0, input.fieldsBatchFacts?.doorCageRewardCount ?? 0),
      );
      for (const [slotKey, offer] of Object.entries(occurrence.state.cages)) {
        if (!activeSlotKeys.has(slotKey)) continue;
        const address = createLocalRewardAddress(
          input.biome,
          occurrence.occurrenceId,
          group.key,
          slotKey,
        );
        const rerolled = rerolledRewardOf(occurrence, address);
        controls.push(
          withRerolledReward(
            rewardControl(
              input,
              { kind: 'localReward', address },
              group.reward,
              offer?.offer ?? null,
              rerolled ?? offer,
            ),
            rerolled,
          ),
        );
      }
      const optionalDescriptor = room.fieldsOptionalRewards;
      if (optionalDescriptor === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${room.gameName} Fields state has no optional reward declaration`,
        );
      }
      for (const slotKey of optionalDescriptor.slotKeys.slice(
        0,
        occurrence.state.optionalRewardCount,
      )) {
        const reward = occurrence.state.optionalRewards[slotKey];
        if (reward === undefined) {
          throw new StructuredWorkspaceProjectionContractError(
            `${room.gameName} Fields state is missing ${slotKey}`,
          );
        }
        const address = createLocalRewardAddress(
          input.biome,
          occurrence.occurrenceId,
          optionalDescriptor.key,
          slotKey,
        );
        controls.push(
          rewardControl(
            input,
            { kind: 'localReward', address },
            optionalDescriptor.reward,
            reward?.offer ?? null,
            reward,
          ),
        );
      }
      break;
    }
    case 'shipCombat': {
      const envelope = requireEncounterEnvelope(input.catalog, room);
      for (const slot of envelope.slots) {
        const declaration = slot.rewardAttachment;
        if (declaration?.kind !== 'rewardWheel') continue;
        const wheel = occurrence.state.wheels[declaration.key];
        if (wheel === undefined) {
          throw new StructuredWorkspaceProjectionContractError(
            `${room.gameName} Ship state is missing ${declaration.key}`,
          );
        }
        for (const [offerKey, offer] of Object.entries(wheel.offers)) {
          const address = createRewardWheelOfferAddress(
            input.biome,
            occurrence.occurrenceId,
            declaration.key,
            offerKey,
          );
          const rerolled = rerolledRewardOf(occurrence, address);
          controls.push(
            withRerolledReward(
              rewardControl(
                input,
                { kind: 'rewardWheelOffer', address },
                declaration.reward,
                offer?.offer ?? null,
                rerolled ?? offer,
              ),
              rerolled,
            ),
          );
        }
      }
      break;
    }
    case 'shop': {
      // Selecting a Shop target creates its declaration-owned inventory. A
      // retained, selected Shop stays editable before evaluation reaches it;
      // an unpicked Shop remains a dormant structural leaf.
      if (!input.facts.detailsActive || occurrence.state.shop === undefined) break;
      const profile = input.catalog.rewards.shops.byKey[occurrence.state.shop.profileKey];
      if (profile === undefined) {
        throw new StructuredWorkspaceProjectionContractError(
          `${room.gameName} shop profile ${occurrence.state.shop.profileKey} is missing`,
        );
      }
      for (const [offerKey, shopOffer] of Object.entries(occurrence.state.shop.offers)) {
        // A validly empty slot emits no item and has nothing to author.
        if (input.facts.validlyEmptyShopOfferKeys?.includes(offerKey) === true) continue;
        const slot = profile.slots.byKey[offerKey];
        const group = slot === undefined ? undefined : profile.groups.byKey[slot.groupKey];
        if (group === undefined) {
          throw new StructuredWorkspaceProjectionContractError(
            `${room.gameName} shop offer ${offerKey} has no declared reward domain`,
          );
        }
        const address = createShopOfferAddress(input.biome, occurrence.occurrenceId, offerKey);
        const control = rewardControl(
          input,
          { kind: 'shopOffer', address },
          undefined,
          shopOffer.reward?.offer ?? null,
          shopOffer.reward,
          group.rewardTypes,
        );
        controls.push(
          Object.freeze({
            ...control,
            shopOption: Object.freeze({
              selectedOptionKey: shopOffer.optionKey,
              options: Object.freeze(
                group.options.values.map((option) =>
                  Object.freeze({
                    key: option.key,
                    label: option.label,
                    rewardType: option.rewardType,
                    ...(option.unmodeledOfferCondition === undefined
                      ? {}
                      : { offerCondition: option.unmodeledOfferCondition }),
                  }),
                ),
              ),
            }),
          }),
        );
      }
      break;
    }
    case 'fixed': {
      const offer = resolveWorkspaceFixedRewardOffer(room, occurrence.state);
      const fixedRewardType =
        room.incomingReward.kind === 'fixed' ? room.incomingReward.rewardType : undefined;
      const rewardType =
        fixedRewardType === undefined
          ? undefined
          : input.catalog.rewards.rewardTypes.byKey[fixedRewardType];
      const reward = occurrence.state.reward;
      const hasAuthoredAcquisitionChildren =
        reward !== null &&
        (Object.keys(reward.traitOffersByAcquisitionRole).length > 0 ||
          Object.keys(reward.levelResolutionsByAcquisitionRole ?? {}).length > 0 ||
          Object.values(reward.dispositionByAcquisitionRole).some(
            (disposition) => disposition.kind !== 'normal',
          ));
      if (rewardType?.payloadDomain !== undefined || hasAuthoredAcquisitionChildren) {
        controls.push(
          rewardControl(
            input,
            { kind: 'incomingReward', address: incoming },
            undefined,
            offer,
            reward,
            Object.freeze(fixedRewardType === undefined ? [] : [fixedRewardType]),
            false,
            undefined,
            rewardType?.payloadDomain === undefined,
          ),
        );
      }
      break;
    }
    case 'none':
      break;
  }
  const pedestal = infernalContractPedestalControl(input, room);
  if (pedestal !== undefined) controls.push(pedestal);
  return Object.freeze(controls);
}

/**
 * The Contract pedestal's item, shown while the engine reaches its draw or a
 * retained collect still needs repair; a dormant pedestal has nothing to author.
 */
function infernalContractPedestalControl(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  room: RoomDeclaration,
): WorkspaceRewardControl | undefined {
  const { occurrence } = input;
  const pedestal = occurrence.infernalContractPedestal;
  if (pedestal === undefined || !input.facts.detailsActive) return undefined;
  const collected = occurrence.roomActions.order.some(
    (reference) => reference.kind === 'interactInfernalContractPedestal',
  );
  if (input.facts.infernalContractPedestalActive !== true && !collected) return undefined;
  const profile = infernalContractPedestalProfile(input.catalog, room.gameName);
  const slot = profile?.slots.byKey[INFERNAL_CONTRACT_ENTRY_KEY];
  const group = slot === undefined ? undefined : profile?.groups.byKey[slot.groupKey];
  if (group === undefined) {
    throw new StructuredWorkspaceProjectionContractError(
      `${room.gameName} Contract pedestal has no declared reward domain`,
    );
  }
  const control = rewardControl(
    input,
    {
      kind: 'infernalContractPedestal',
      address: createInfernalContractPedestalAddress(input.biome, occurrence.occurrenceId),
    },
    undefined,
    pedestal.reward?.offer ?? null,
    pedestal.reward,
    group.rewardTypes,
  );
  return Object.freeze({
    ...control,
    shopOption: Object.freeze({
      selectedOptionKey: pedestal.optionKey,
      options: Object.freeze(
        group.options.values.map((option) =>
          Object.freeze({
            key: option.key,
            label: option.label,
            rewardType: option.rewardType,
            ...(option.unmodeledOfferCondition === undefined
              ? {}
              : { offerCondition: option.unmodeledOfferCondition }),
          }),
        ),
      ),
    }),
  });
}

export function requireProjectedRewardControl<TKind extends WorkspaceRewardControl['kind']>(
  controls: readonly WorkspaceRewardControl[],
  address: SemanticAddress,
  kind: TKind,
): Extract<WorkspaceRewardControl, { readonly kind: TKind }> {
  const control = controls.find(
    (candidate) => semanticAddressKey(candidate.owner.address) === semanticAddressKey(address),
  );
  if (control?.kind !== kind) {
    throw new StructuredWorkspaceProjectionContractError(
      `${semanticAddressKey(address)} has no ${kind} room-local control`,
    );
  }
  return control as Extract<WorkspaceRewardControl, { readonly kind: TKind }>;
}

export function requireEncounterEnvelope(catalog: Catalog, room: RoomDeclaration) {
  const envelope = catalog.encounterEnvelopes.byKey[room.encounterEnvelopeKey];
  if (envelope === undefined) {
    throw new StructuredWorkspaceProjectionContractError(
      `${room.gameName} has no encounter envelope ${room.encounterEnvelopeKey}`,
    );
  }
  return envelope;
}

/** Ship phase names: each wheel-bearing combat is numbered, other phases keep their slot key. */
export function shipPhaseLabels(
  envelope: ReturnType<typeof requireEncounterEnvelope>,
): ReadonlyMap<string, string> {
  let combatOrdinal = 0;
  return new Map(
    envelope.slots.map((slot) => {
      if (slot.rewardAttachment?.kind !== 'rewardWheel') return [slot.key, slot.key] as const;
      combatOrdinal += 1;
      return [slot.key, `Phase ${combatOrdinal}`] as const;
    }),
  );
}

/** The presentation names of one encounter phase: its own and its identity picker's. */
function encounterPhaseLabels(
  catalog: Catalog,
  room: RoomDeclaration,
  slotKey: string,
  phaseCount: number,
): { readonly label: string; readonly identityLabel: string } {
  const named = (label: string) => ({ label, identityLabel: label });
  const phase = (label: string) => ({ label, identityLabel: `${label} encounter` });
  if (room.encounterEnvelopeKey === 'PEncounter' && slotKey === 'Intro') return phase('Pre-combat');
  if (room.encounterEnvelopeKey === 'PEncounter' && slotKey === 'Combat') return phase('Follow-up');
  if (room.mode.kind === 'authored' && room.mode.templateKey === 'ShipCombat')
    return phase(shipPhaseLabels(requireEncounterEnvelope(catalog, room)).get(slotKey) ?? slotKey);
  const cage = slotKey.match(/^Cage0*(\d+)$/)?.[1];
  if (cage !== undefined) return phase(`Cage ${cage}`);
  return phaseCount === 1 ? named('Encounter') : phase(slotKey);
}

export function requireRewardWheelAttachment(
  catalog: Catalog,
  room: RoomDeclaration,
  wheelKey: string,
): EncounterRewardWheelAttachment {
  const attachment = requireEncounterEnvelope(catalog, room).slots.find(
    (slot) =>
      slot.rewardAttachment?.kind === 'rewardWheel' && slot.rewardAttachment.key === wheelKey,
  )?.rewardAttachment;
  if (attachment?.kind !== 'rewardWheel') {
    throw new StructuredWorkspaceProjectionContractError(
      `${room.gameName} has no reward-wheel attachment ${wheelKey}`,
    );
  }
  return attachment;
}

/**
 * Maps a declaration-owned pool into one renderable phase from the authored
 * encounter domain. Candidate eligibility remains a lazy interaction product;
 * it never controls whether the authored phase exists in the workspace.
 */
export function activeEncounterPhasesForOwner(
  input: WorkspaceOccurrenceRewardAssemblyInput,
  room: RoomDeclaration,
  owner: EncounterPhaseAddress['owner'],
  encounters: RoomOccurrence['encounters'],
  options: EncounterPhaseAuthoringRoomOptions = {},
): readonly WorkspaceEncounterPhase[] {
  const phases: WorkspaceEncounterPhase[] = [];
  const domains = encounterPhaseAuthoringDomainForRoom(
    input.catalog,
    input.biome,
    room,
    owner,
    encounters,
    {
      ...options,
      ...(input.preparedEncounterDefinitionKeysBySlot === undefined ||
      owner.kind !== 'occurrence' ||
      owner.occurrenceId !== input.occurrence.occurrenceId
        ? {}
        : { preparedDefinitionKeysBySlot: input.preparedEncounterDefinitionKeysBySlot }),
      includeFixedPhases: true,
      rivalsContext: {
        configuredRivalsRank: input.configuredRivalsRank,
        routePosition: input.routePosition,
      },
    },
  );
  const domainCount = domains.length;
  for (const domain of domains) {
    const address = domain.origin;
    const phaseStatus = input.encounterPhaseStatus(address);
    if (phaseStatus?.kind === 'dormantSuffix') continue;
    const figLeafSupport = input.figLeafSupport?.(address);
    const aetosSupport = phaseStatus?.kind === 'active' ? phaseStatus.aetos : undefined;
    const aetosWave = encounters.aetosWaveByPhase?.[domain.slotKey];
    const gorgonSupport = input.gorgonSupport?.(address);
    const gorgonSupported = gorgonSupport?.supported === true;
    const authoredFigLeafSkip = encounters.figLeafSkipByPhase?.[domain.slotKey] === true;
    const authoredGorgonResult = encounters.gorgonResultByPhase?.[domain.slotKey];
    const gorgonResult =
      authoredGorgonResult === undefined && gorgonSupported
        ? { athenaTriggerConditionMet: false as const }
        : authoredGorgonResult;
    const retainedGorgon = gorgonResult?.athenaTriggerConditionMet === true;
    const skippedByFigLeaf =
      phaseStatus?.kind === 'active' && phaseStatus.execution === 'skippedByFigLeaf';
    const fieldsPassive =
      room.mode.kind === 'authored' &&
      room.mode.templateKey === 'FieldsCombat' &&
      domain.slotKey === 'Passive';
    const customizable = domain.declaredEncounterKeys.length > 1;
    const selectedDefinition =
      input.catalog.encounterDefinitions.byKey[domain.selectedEncounterDefinitionKey ?? ''];
    const customization =
      domain.customization === undefined
        ? undefined
        : Object.freeze(
            domain.customization.map((decision) =>
              projectEncounterCustomizationDecision(decision, room),
            ),
          );
    const compositionView = encounterCompositionView(input.catalog, domain);
    const candidateChoices = Object.freeze(
      domain.choices.map((choice) =>
        Object.freeze({
          label: choice.label,
          value: choice.key,
          ...(choice.directEncounterDefinitionKey === undefined
            ? {}
            : { nativeEncounterDefinitionKey: choice.directEncounterDefinitionKey }),
        }),
      ),
    );
    const selectedChoice = domain.choices.find(
      (choice) => choice.key === domain.selectedEncounterKey,
    )!;
    const selectedNpcDefinition =
      domain.selectedEncounterDefinitionKey === undefined
        ? undefined
        : input.catalog.encounterDefinitions.byKey[domain.selectedEncounterDefinitionKey];
    const selectedNpcKey =
      selectedNpcDefinition === undefined ? undefined : encounterNpcKey(selectedNpcDefinition);
    const nemesisEvent =
      selectedDefinition?.key === 'NemesisRandomEvent'
        ? Object.freeze({
            owner: createNemesisRandomEventAddress(address),
            marker: input.markerDestinations.marker(createNemesisRandomEventAddress(address)),
            reward:
              input.occurrence?.acquisitionSites?.[nemesisGeneratedPickupSiteKey(domain.slotKey)]
                ?.pickupEntries?.result?.offer ?? null,
            result:
              sitesWithNemesisResultPickups(
                input.catalog,
                { ...input.occurrence, encounters },
                input.biome.routeKey,
              )?.[nemesisGeneratedPickupSiteKey(domain.slotKey)]?.pickupEntries?.result?.offer ??
              null,
            value: encounters.nemesisRandomEventByPhase?.[domain.slotKey] ?? null,
          })
        : undefined;
    const producer = selectedDefinition?.traitOfferProducer;
    const authoredTraitOffer =
      input.facts.detailsActive &&
      producer !== undefined &&
      phaseStatus?.execution !== 'skippedByFigLeaf'
        ? encounters.traitOffersByPhase?.[domain.slotKey]?.[selectedDefinition!.key]
        : undefined;
    const gorgonPhaseAddress = createGorgonPhaseAddress(address);
    const gorgonAthenaOffer =
      input.facts.detailsActive && gorgonResult?.athenaTriggerConditionMet === true
        ? gorgonResult.athenaOffer == null
          ? undefined
          : materializeGorgonAthenaOffer(
              input.catalog,
              gorgonResult.athenaOffer,
              gorgonSupport?.rarity,
            )
        : undefined;
    const gorgonEffect = input.catalog.keepsakes.values.find(
      (keepsake) => keepsake.effect?.kind === 'gorgonAmulet',
    )?.effect;
    const gorgonGiver =
      gorgonEffect?.kind === 'gorgonAmulet'
        ? input.catalog.traitGivers.byKey[gorgonEffect.providerKey]
        : undefined;
    const gorgonTraitAddress = createTraitOfferAddress(gorgonPhaseAddress, 'gorgonAthena');
    const gorgonTraitMarker = input.markerDestinations.marker(gorgonTraitAddress);
    const gorgonPhaseMarker = input.markerDestinations.marker(gorgonPhaseAddress);
    const gorgonAthena =
      input.facts.detailsActive &&
      gorgonResult?.athenaTriggerConditionMet === true &&
      gorgonResult.athenaOffer !== undefined &&
      gorgonGiver !== undefined
        ? Object.freeze({
            acquisitionRoleLabel: 'Gorgon Athena',
            address: gorgonTraitAddress,
            giver: gorgonGiver,
            marker: gorgonTraitMarker,
            offer: gorgonResult.athenaOffer === null ? null : gorgonAthenaOffer!,
            children:
              gorgonResult.athenaOffer === null
                ? Object.freeze([])
                : traitCarrierChildren(
                    input.catalog,
                    gorgonTraitAddress,
                    gorgonAthenaOffer!,
                    input.markerDestinations,
                  ),
            rarityEditable: false,
            contextReached: input.isActiveTraitOffer(gorgonTraitAddress),
            rewardOwner: gorgonPhaseAddress,
          })
        : undefined;
    const giver =
      producer === undefined ? undefined : input.catalog.traitGivers.byKey[producer.giverKey];
    const traitOffer =
      authoredTraitOffer !== undefined && producer !== undefined && giver !== undefined
        ? (() => {
            const traitAddress = createTraitOfferAddress(address, 'selection');
            if (authoredTraitOffer === null) {
              const marker = input.markerDestinations.marker(traitAddress);
              return Object.freeze({
                acquisitionRoleLabel: 'Selection',
                address: traitAddress,
                giver,
                marker,
                offer: null,
                children: Object.freeze([]),
                contextReached: input.isActiveTraitOffer(traitAddress),
                rewardOwner: address,
              });
            }
            const marker = input.markerDestinations.marker(traitAddress);
            const screenRerolls = input.screenRerolls?.(
              { kind: 'traitOffer', giverKey: producer.giverKey },
              authoredTraitOffer.rerolledScreens?.length,
            );
            return Object.freeze({
              acquisitionRoleLabel: 'Selection',
              ...(screenRerolls === undefined ? {} : { screenRerolls }),
              address: traitAddress,
              giver,
              marker,
              offer: authoredTraitOffer,
              children: traitCarrierChildren(
                input.catalog,
                traitAddress,
                authoredTraitOffer,
                input.markerDestinations,
              ),
              contextReached: input.isActiveTraitOffer(traitAddress),
              rewardOwner: address,
            });
          })()
        : undefined;
    phases.push(
      Object.freeze({
        address,
        candidateChoices,
        customizable,
        ...(customization === undefined ? {} : { customization }),
        ...(compositionView === undefined
          ? {}
          : { composition: projectEncounterComposition(compositionView) }),
        ...encounterPhaseLabels(input.catalog, room, domain.slotKey, domainCount),
        marker: input.markerDestinations.marker(address),
        ...(fieldsPassive && nemesisEvent === undefined
          ? {}
          : {
              // Nemesis keeps the exits locked until answered: her talk row hosts her event.
              timelineAnchor:
                nemesisEvent !== undefined
                  ? ('interaction' as const)
                  : fieldsPassive ||
                      (customizable &&
                        selectedDefinition !== undefined &&
                        !isCombatBearingEncounterPhaseKind(selectedDefinition.kind))
                    ? ('roomEntered' as const)
                    : ('encounter' as const),
            }),
        ...(aetosWave !== undefined || (aetosSupport?.waves.length ?? 0) > 0
          ? {
              aetos: Object.freeze({
                address: createAetosPhaseAddress(address),
                marker: input.markerDestinations.marker(createAetosPhaseAddress(address)),
                interactionKey: semanticAddressKey(address),
                contextReached: aetosSupport !== undefined,
                waves: aetosSupport?.waves ?? Object.freeze([]),
                ...(aetosWave === undefined ? {} : { selectedWave: aetosWave }),
              }),
            }
          : {}),
        ...(skippedByFigLeaf ? { skippedByFigLeaf: true as const } : {}),
        ...(!domain.nemesisBetAuthorable
          ? {}
          : {
              nemesisBet: Object.freeze({
                address: createNemesisBetPhaseAddress(address),
                marker: input.markerDestinations.marker(createNemesisBetPhaseAddress(address)),
                interactionKey: semanticAddressKey(address),
                outcome: requiredNemesisBetOutcome(encounters, domain.slotKey),
              }),
            }),
        // An Anomaly's capture is answered at its fight's outcome.
        ...(input.occurrence?.anomalyReplacement === undefined
          ? {}
          : {
              anomalyCleared: Object.freeze({
                address: createAnomalyClearedPhaseAddress(address),
                marker: input.markerDestinations.marker(createAnomalyClearedPhaseAddress(address)),
              }),
            }),
        // Fig Leaf appears where the engine supports a skip or a skip is authored.
        ...(figLeafSupport?.supported === true || authoredFigLeafSkip
          ? {
              figLeaf: Object.freeze({
                address: createFigLeafPhaseAddress(address),
                marker: input.markerDestinations.marker(createFigLeafPhaseAddress(address)),
                interactionKey: semanticAddressKey(address),
                selected: authoredFigLeafSkip,
                supported: figLeafSupport?.supported === true,
              }),
            }
          : {}),
        ...(traitOffer === undefined ? {} : { traitOffer }),
        ...(gorgonResult === undefined || (!gorgonSupported && !retainedGorgon)
          ? {}
          : {
              gorgonCondition: Object.freeze({
                address: gorgonPhaseAddress,
                marker: gorgonPhaseMarker,
                interactionKey: semanticAddressKey(address),
                selected: gorgonResult.athenaTriggerConditionMet,
                supported: gorgonSupported,
              }),
            }),
        ...(gorgonAthena === undefined ? {} : { gorgonAthena }),
        selectedEncounter: Object.freeze({
          key: selectedChoice.key,
          label: selectedChoice.label,
          ...(domain.selectedEncounterDefinitionKey === undefined
            ? {}
            : { nativeEncounterDefinitionKey: domain.selectedEncounterDefinitionKey }),
          ...(selectedNpcKey === undefined ? {} : { npcKey: selectedNpcKey }),
        }),
        ...(nemesisEvent === undefined ? {} : { nemesisEvent }),
      }),
    );
  }
  return Object.freeze(phases);
}

function requiredNemesisBetOutcome(
  encounters: RoomOccurrence['encounters'],
  phaseKey: string,
): AuthoredNemesisBetOutcome | null {
  const outcome = encounters.nemesisBetOutcomeByPhase[phaseKey];
  if (outcome === undefined)
    throw new StructuredWorkspaceProjectionContractError(
      `${phaseKey} authors a Nemesis bet without an authored outcome`,
    );
  return outcome;
}

/** One declared customization decision of an encounter as the editor's decision product. */
export function projectEncounterCustomizationDecision(
  decision: NonNullable<EncounterPhaseAuthoringDomain['customization']>[number],
  room: RoomDeclaration,
): WorkspaceEncounterCustomizationDecision {
  const common = {
    key: decision.key,
    label: decision.label,
    valueSupported: decision.valueSupported,
    ...(decision.value === undefined ? {} : { value: decision.value }),
    ...(decision.retainedChoiceLabels === undefined
      ? {}
      : { retainedChoiceLabels: decision.retainedChoiceLabels }),
  };
  if (decision.selection.kind === 'generated') {
    return Object.freeze({
      ...common,
      ...(decision.retainedChoiceLabels === undefined
        ? {}
        : {
            retainedChoiceLabels: decision.retainedChoiceLabels.map((choice) => ({
              ...choice,
              label: generatedEnemyLabel(choice.label),
            })),
          }),
      selection: Object.freeze({
        kind: 'generated' as const,
        choices: Object.freeze(
          decision.selection.choices.map((choice) =>
            Object.freeze({
              key: choice.key,
              label: generatedEnemyLabel(choice.label),
              difficultyRating: choice.difficultyRating,
              ...(choice.unitGroupSize === undefined
                ? {}
                : { unitGroupSize: choice.unitGroupSize }),
              ...(choice.menace === undefined
                ? {}
                : { menace: projectGeneratedMenace(choice.menace)! }),
              ...(choice.fangs?.caveat === 'squad' ? { fangsCaveat: 'squad' as const } : {}),
            }),
          ),
        ),
        fixedEnemies: Object.freeze(
          decision.selection.fixedEnemies.map((enemy) =>
            Object.freeze({
              key: enemy.key,
              label: generatedEnemyLabel(enemy.label),
              difficultyRating: enemy.difficultyRating,
              ...(enemy.unitGroupSize === undefined ? {} : { unitGroupSize: enemy.unitGroupSize }),
              ...(enemy.menace === undefined
                ? {}
                : { menace: projectGeneratedMenace(enemy.menace)! }),
              ...(enemy.fangs?.caveat === 'squad' ? { fangsCaveat: 'squad' as const } : {}),
            }),
          ),
        ),
        waveCount: Object.freeze({ ...decision.selection.waveCount }),
        ...(decision.selection.fangs === undefined
          ? {}
          : {
              fangs: Object.freeze({
                perks: Object.freeze(
                  Object.fromEntries(
                    Object.entries(decision.selection.fangs.perks).map(
                      ([key, perk]) =>
                        [
                          key,
                          Object.freeze({
                            label: perk.label,
                            ...(perk.maxPerRoom === undefined
                              ? {}
                              : { maxPerRoom: perk.maxPerRoom }),
                          }),
                        ] as const,
                    ),
                  ),
                ),
              }),
            }),
      }),
    });
  }
  if (decision.selection.kind === 'infiniteRoster') {
    return Object.freeze({
      ...common,
      ...(decision.retainedChoiceLabels === undefined
        ? {}
        : {
            retainedChoiceLabels: decision.retainedChoiceLabels.map((choice) => ({
              ...choice,
              label: generatedEnemyLabel(choice.label),
            })),
          }),
      selection: Object.freeze({
        kind: 'infiniteRoster' as const,
        choices: Object.freeze(
          decision.selection.choices.map((choice) =>
            Object.freeze({
              key: choice.key,
              label: generatedEnemyLabel(choice.label),
            }),
          ),
        ),
      }),
    });
  }
  if (decision.selection.kind === 'cocoonCount') {
    return Object.freeze({
      ...common,
      selection: Object.freeze({
        kind: 'cocoonCount' as const,
        minimum: decision.selection.minimum,
        maximum: decision.selection.maximum,
      }),
    });
  }
  if (decision.selection.kind === 'cocoonRewardPoint') {
    return Object.freeze({
      ...common,
      selection: Object.freeze({
        kind: 'cocoonRewardPoint' as const,
        gameName: room.gameName,
        spawnPointIds: decision.cocoonRewardPointIds ?? Object.freeze([]),
        points: Object.freeze(
          (decision.cocoonRewardPointIds ?? []).flatMap((pointId) => {
            const point = room.mapPoints?.cocoonRewardPoints?.find(({ id }) => id === pointId);
            return point === undefined
              ? []
              : [Object.freeze({ id: point.id, x: point.x, y: point.y })];
          }),
        ),
      }),
    });
  }
  if (decision.selection.kind === 'single') {
    return Object.freeze({
      ...common,
      selection: Object.freeze({
        kind: 'single' as const,
        choices: Object.freeze(
          decision.selection.choices.map((choice) =>
            Object.freeze({ key: choice.key, label: choice.label }),
          ),
        ),
      }),
    });
  }
  return Object.freeze({
    ...common,
    selection: Object.freeze({
      kind: 'orderedPrefix' as const,
      maximumLength: decision.selection.maximumLength,
      uses: decision.orderedPrefixUses ?? Object.freeze([]),
      choices: Object.freeze(
        decision.selection.choices.map((choice) =>
          Object.freeze({ key: choice.key, label: choice.label }),
        ),
      ),
    }),
  });
}
