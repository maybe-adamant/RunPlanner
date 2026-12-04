import {
  challengeSwitchKindLabel,
  challengeSwitchRuleSentence,
  challengeSwitchRuleTitle,
  type ChallengeSwitchKindName,
} from './challengeSwitchCopy';
import { requiredFirstTitle } from './walkStopCopy';
import { roomEventPointName } from './roomEventNames';
import {
  routeRoomDeclaration,
  semanticAddressKey,
  type ProjectDocument,
  type RoomEventPoint,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import { type Catalog, type ChallengeSwitchKind } from '@run-planner/engine/catalog-schema';
import {
  challengeSwitchPlacementFindingIssue,
  encounterCustomizationFindingFacts,
  type AssessmentIssue,
  type FindingCode,
  type LevelResolutionFindingCode,
  type ProjectEvaluation,
  type ProjectRouteEvaluation,
  type ResolvedEncounterPhase,
  type SemanticFinding,
  roomActionOrderEvidence,
} from '@run-planner/engine/simulation';

import {
  compositionIssueCopy,
  generatedEnemyLabel,
  rosterIssueTitles,
  type EncounterIssueNames,
} from './encounterIssueCopy';
import { locationName, placeNameLabel } from './placeName';

import type { FindingSelection } from '@planner/state/editorSessionSlice';

export type FindingIndex = ReadonlyMap<string, readonly SemanticFinding[]>;

export interface FindingPresentation {
  readonly title: string;
  readonly description?: string;
}

export type FindingDialogKind = 'traitOffer' | 'encounterCustomization' | 'levelResolution';

/** The dialog whose feedback region explains an inner finding. */
export interface FindingDialogOwner {
  readonly kind: FindingDialogKind;
  readonly owner: SemanticAddress;
}

/** One findings-panel entry; a dialog owner's inner reasons fold into it. */
export interface RepairEntryPresentation extends FindingPresentation {
  readonly dialog?: FindingDialogOwner;
  readonly innerFindingCount?: number;
}

/** Candidate-only trait findings reuse the engine's semantic finding codes. */
export type TraitCandidateFindingCode = FindingCode | 'duplicateOfferedTrait';

export interface StatusPresentation {
  readonly label: string;
  readonly tone: 'blocked' | 'empty' | 'incomplete' | 'invalid' | 'valid';
}

export type BiomeFeedbackContext = 'blocked' | 'complete' | 'pastPlanEnd' | 'prefix' | 'unassessed';

export interface BiomeFeedbackPresentation {
  readonly biomeKey: string;
  readonly blockedByBiomeKey?: string;
  readonly context: BiomeFeedbackContext;
  readonly findingCount: number;
  readonly status: StatusPresentation;
}

/** The route-start owners the Loadout panel hosts. */
export interface LoadoutFeedbackPresentation {
  readonly findingCount: number;
  readonly status: StatusPresentation;
}

export interface RouteFeedbackPresentation {
  readonly biomes: ReadonlyMap<string, BiomeFeedbackPresentation>;
  readonly loadout: LoadoutFeedbackPresentation;
  readonly findingCount: number;
  readonly routeKey: string;
  readonly status: StatusPresentation;
}

export interface ProjectFeedbackPresentation {
  readonly findingCount: number;
  readonly route: RouteFeedbackPresentation;
  readonly status: StatusPresentation;
}

export type BiomeStatusEvaluation =
  | {
      readonly authoring: 'incomplete';
      readonly validity?: 'invalid';
      readonly requiredInput?: unknown;
    }
  | {
      readonly authoring: 'complete';
      readonly validity: 'invalid' | 'valid';
      readonly requiredInput?: unknown;
    }
  | {
      readonly authoring: 'ended';
      readonly validity: 'valid';
      readonly requiredInput?: unknown;
    };

const embryoBlessingMissing = Object.freeze({ title: 'Choose Embryo blessing' });
const embryoBlessingUnavailable = Object.freeze({ title: 'Embryo blessing unavailable' });

/** Each finding code's default copy; evidence-aware presenters refine some. */
export const findingCopy = {
  batchRewardStoreMissing: {
    title: 'Choose a reward pool',
  },
  batchStateMissing: {
    title: 'Configure doors',
  },
  biomeFieldMissing: {
    title: 'Choose a biome setting',
  },
  fieldsCageOutcomeUnavailable: {
    title: 'Fields door roll unavailable',
  },
  biomeTopologyMissing: {
    title: 'Create the opening room',
  },
  hubOpenSetIncomplete: {
    title: 'Choose open Hub rooms',
  },
  hubVisitOrderIncomplete: {
    title: 'Plan Hub visits and use the fountain',
  },
  hubOpenSlotUnavailable: {
    title: 'Hub rooms conflict',
  },
  roomAlreadyVisited: {
    title: 'Room already visited',
  },
  pickedTargetMissing: {
    title: 'Choose the door taken',
  },
  planEndUnreached: {
    title: 'The plan ends in a room the route does not reach',
  },
  targetMissing: {
    title: 'Choose a room',
  },
  targetRoomSupportEmpty: {
    title: 'No eligible room',
  },
  targetRoomUnavailable: {
    title: 'Door cannot offer this room',
  },
  encounterUnavailable: {
    title: 'Encounter unavailable',
  },
  encounterCustomizationUnavailable: {
    title: 'Encounter customization unavailable',
  },
  encounterIntroductionRequired: {
    title: 'Enemy not introduced',
    description: 'Select its introduction encounter or remove the enemy.',
  },
  encounterSlotActivationUnavailable: {
    title: 'Encounter phase inactive',
    description: 'The room setup does not activate this phase.',
  },
  sideRoomGenerationUnavailable: {
    title: 'Side room generation unavailable',
    description: 'Check the open Hub rooms.',
  },
  baseRewardStoreUnavailable: {
    title: 'Reward pool unavailable',
  },
  rewardAcquisitionUnavailable: {
    title: 'Reward cannot be acquired',
  },
  rewardBagSupportEmpty: {
    title: 'No reward available from pool',
  },
  rewardBagEntryUnavailable: {
    title: 'Reward unavailable from pool',
  },
  rewardPayloadInvalid: {
    title: 'Invalid reward details',
  },
  rewardMissing: {
    title: 'Choose a reward',
  },
  phantomExitPlaceholderUnavailable: {
    title: 'Hidden door room unavailable',
  },
  phantomExitRewardUnavailable: {
    title: 'Hidden door reward unavailable',
  },
  rerollUnavailable: {
    title: 'Rerolls are not available here',
  },
  rerollTargetUnavailable: {
    title: 'This reward cannot be rerolled',
  },
  rerollResultMissing: {
    title: 'Choose the rerolled reward',
  },
  rerollPoolExceeded: {
    title: 'Not enough rerolls left',
  },
  screenRerollUnavailable: {
    title: 'Screen rerolls are not available',
  },
  rollOfferUnavailable: {
    title: 'Not on offer at this point',
  },
  rollRepeatsAllOffers: {
    title: 'One of the previous items is always replaced',
  },
  traitOfferMissing: {
    title: 'Choose a trait offer',
  },
  traitOfferGiverChanged: {
    title: 'This offer is from the other god',
  },
  rerolledScreenMissing: {
    title: 'Choose what this reroll showed',
  },
  rewardSourceUnavailable: {
    title: 'Reward source unavailable',
  },
  shopOfferUnavailable: {
    title: 'Shop offers conflict',
  },
  shopPurchaseUnavailable: {
    title: 'Purchase order unavailable',
  },
  alreadyEquipped: {
    title: 'Trait already equipped',
  },
  previouslyPicked: {
    title: 'One-time trait already picked',
  },
  missingPrerequisite: {
    title: 'Missing trait prerequisite',
  },
  negativePrerequisite: {
    title: 'Conflicting trait equipped',
  },
  offerContext: {
    title: 'Trait unavailable in this offer',
  },
  elementThreshold: {
    title: 'Not enough elements',
  },
  rarityCount: {
    title: 'Boon rarity requirement unmet',
  },
  rarifiableTarget: {
    title: 'No trait can be rarified',
  },
  targetedAcquisitionNoEligibleTarget: {
    title: 'No eligible target trait',
  },
  targetedAcquisitionTargetMissing: {
    title: 'Choose a target trait',
  },
  targetedAcquisitionTargetUnavailable: {
    title: 'Target trait unavailable',
  },
  occupiedBoonSlot: {
    title: 'Boon slot occupied',
  },
  freshRarityUnavailable: {
    title: 'Initial rarity unavailable',
  },
  rarityRollUnavailable: {
    title: 'Rarity unavailable in this offer',
  },
  replacementUnavailable: {
    title: 'Boon replacement unavailable',
    description: 'This god cannot replace the equipped boon.',
  },
  replacementMaximumRarity: {
    title: 'Heroic boon cannot be replaced',
  },
  replacementRarityMismatch: {
    title: 'Wrong replacement rarity',
    description: 'Use the next rarity above the equipped boon.',
  },
  wrongHammerLoadout: {
    title: 'Hammer incompatible with loadout',
  },
  missingPomTarget: {
    title: 'Choose a Pom target',
  },
  pomWrongOfferCount: {
    title: 'Wrong Pom target count',
  },
  pomSelectedTargetNotOffered: {
    title: 'Pom target was not offered',
  },
  pomTargetUnavailable: {
    title: 'Pom target unavailable',
  },
  judgmentOutcomeMissing: {
    title: 'Choose Judgment cards',
    description: 'Choose inactive Arcana.',
  },
  judgmentOutcomeWrongCardinality: {
    title: 'Wrong Judgment card count',
  },
  judgmentOutcomeTargetUnavailable: {
    title: 'Judgment card unavailable',
    description: 'Choose distinct eligible inactive Arcana.',
  },
  figurineOutcomeMissing: {
    title: 'Choose Crystal Figurine cards',
    description: 'Choose inactive Arcana.',
  },
  figurineOutcomeWrongCardinality: {
    title: 'Wrong Crystal Figurine card count',
  },
  figurineOutcomeTargetUnavailable: {
    title: 'Crystal Figurine card unavailable',
    description: 'Cards must still be inactive after Judgment.',
  },
  keepsakeUnavailable: {
    title: 'Keepsake unavailable',
  },
  erisSpawnUnavailable: {
    title: 'Eris cannot spawn again',
    description: 'Her curse is already on this run.',
  },
  challengeSwitchPlacementUnavailable: {
    title: "This switch can't appear here",
  },
  challengeSwitchEliteUnavailable: {
    title: "This elite can't appear here",
  },
  challengeSwitchCustomizationUnavailable: {
    title: 'The switch encounter cannot spawn these enemies',
  },
  challengeSwitchLeftNotLast: {
    title: 'Leaving the switch fight ends the room',
  },
  challengeSwitchOutcomeMissing: {
    title: 'Choose how the switch fight ended',
  },
  unlockExitCustomizationUnavailable: {
    title: "The door's fight cannot spawn these enemies",
  },
  lockedExitSelected: {
    title: 'This door is still locked',
    description: 'Unlock it earlier in the room, or leave through another door.',
  },
  keepsakeEquipResultMissing: {
    title: 'Choose the Hades trait from Jeweled Pom',
  },
  keepsakeEquipResultUnavailable: {
    title: 'Jeweled Pom result unavailable',
  },
  circeResolutionMissing: {
    title: "Choose the Arcana or Vow for Circe's trait",
  },
  circeResolutionWrongCardinality: {
    title: 'Wrong Circe target count',
  },
  circeResolutionTargetUnavailable: {
    title: 'Circe target unavailable',
  },
  circeOptionUnavailable: {
    title: 'Circe trait unavailable',
    description: 'No configured Vow can be removed.',
  },
  echoPomTargetMissing: {
    title: 'Choose Echo Pom target',
    description: 'Choose a highest-level Pom-eligible trait, or no target if none is eligible.',
  },
  echoPomNoTargetUnavailable: {
    title: 'Echo Pom needs a target',
    description: 'A Pom-eligible trait exists; choose one with the highest level.',
  },
  echoPomTargetUnavailable: {
    title: 'Echo Pom target unavailable',
    description: 'Choose a Pom-eligible trait with the highest level.',
  },
  echoLastRunBoonMissing: {
    title: 'Choose Boon Boon Boon outcomes',
    description: 'Choose one to three boons from the previous run.',
  },
  echoLastRunBoonOptionUnavailable: {
    title: 'Boon Boon Boon outcome unavailable',
  },
  traitOfferSelectionUnavailable: {
    title: 'Choose an offered trait',
  },
  allTogetherResultMissing: {
    title: 'Choose All Together traits',
    description: 'One for each element set.',
  },
  allTogetherResultUnavailable: {
    title: 'All Together outcome unavailable',
  },
  bannedTrait: {
    title: 'Trait banned by Denial',
    description: 'It was left unpicked in an earlier offer.',
  },
  chaosRejectedBlockMissing: {
    title: "Choose Rejected's blocked option",
    description: 'It must be visible and not your pick.',
  },
  chaosRejectedBlockUnavailable: {
    title: 'Invalid Rejected block',
    description: 'The blocked option must be visible and cannot be your pick.',
  },
  chaosPairUnavailable: {
    title: 'Chaos pair unavailable',
    description: 'A run prerequisite is unmet.',
  },
  callingCardRarificationUnavailable: {
    title: 'Calling Card rarification unavailable',
  },
  timePieceConversionUnavailable: {
    title: 'Time Piece conversion unavailable',
    description: 'Requires an eligible free pickup and a remaining charge.',
  },
  artificerConversionUnavailable: {
    title: 'Artificer conversion unavailable',
    description: 'Requires an eligible free minor reward and a remaining use.',
  },
  seaStarDuplicationUnavailable: {
    title: 'Sea Star cannot duplicate this pickup',
  },
  concaveStoneResultMissing: {
    title: 'Choose Concave Stone result',
  },
  concaveStoneResultUnavailable: {
    title: 'Concave Stone result unavailable',
    description: 'It must be an unpicked boon from the offer.',
  },
  artificerReplacementUnavailable: {
    title: 'Artificer reward unavailable',
    description: 'Choose from the current major reward pool.',
  },
  figLeafSkipUnavailable: {
    title: 'Fig Leaf skip unavailable',
  },
  gorgonConditionUnavailable: {
    title: 'Gorgon Amulet cannot trigger',
    description: 'This encounter setup does not allow it.',
  },
  aetosAppearanceUnavailable: {
    title: 'Aetos appearance unavailable',
    description: 'Use a supported wave in an eligible encounter; Olympus allows one appearance.',
  },
  nemesisBetOutcomeMissing: {
    title: "Choose how Nemesis's bet ended",
  },
  anomalyOutcomeMissing: {
    title: 'Choose whether the Anomaly was cleared',
  },
  naturalSelectionResultMissing: {
    title: 'Choose Natural Selection targets',
  },
  naturalSelectionResultUnavailable: {
    title: 'Natural Selection targets unavailable',
    description: 'Each target must be eligible when its turn is reached.',
  },
  steadyGrowthOutcomeMissing: {
    title: 'Choose Steady Growth target',
  },
  steadyGrowthOutcomeUnavailable: {
    title: 'Steady Growth target unavailable',
    description: 'Choose a trait that can gain rarity.',
  },
  transcendentEmbryoOutcomeMissing: embryoBlessingMissing,
  transcendentEmbryoOutcomeUnavailable: embryoBlessingUnavailable,
  fountainRarityResultMissing: {
    title: 'Choose Phial target',
    description: 'Choose a Common boon.',
  },
  fountainRarityResultUnavailable: {
    title: 'Phial target unavailable',
    description: 'Choose a Common boon eligible at this fountain.',
  },
  fieldsOptionalCapacityUnavailable: {
    title: 'Nemesis needs a reward position',
    description: 'Remove one optional reward.',
  },
  fieldsSpatialPointUnavailable: {
    title: 'Fields position unavailable',
  },
  fieldsSpatialPointDuplicate: {
    title: 'Fields position already used',
  },
  roomLayoutEntryUnavailable: {
    title: 'Room cannot be entered at this point',
  },
  roomLayoutFlipUnavailable: {
    title: 'Room flip is decided by the previous door',
  },
  roomObjectAnchorUnavailable: {
    title: 'Object cannot stand on this anchor',
  },
  roomObjectAnchorDuplicate: {
    title: 'Anchor already holds another object',
  },
  resourcePlacementUnavailable: {
    title: 'Resource success unavailable',
    description: 'It must satisfy room, spacing, and placement limits.',
  },
  purgingPoolTraitMissing: {
    title: 'Choose a Pool of Purging trait',
  },
  purgingPoolTraitUnavailable: {
    title: 'Pool of Purging trait unavailable',
  },
  purgingPoolTraitDuplicate: {
    title: 'Duplicate Pool of Purging trait',
  },
  purgingPoolUnavailable: {
    title: 'Pool of Purging unavailable on this route',
  },
  hermesShrinePlacementUnavailable: {
    title: 'Shrine placement unavailable',
    description: 'Remove the Shrine or choose an eligible room.',
  },
  hermesShrineInventoryMissing: {
    title: 'Choose a Shrine offer',
  },
  hermesShrineInventoryWrongGroup: {
    title: 'Wrong Shrine offer group',
  },
  hermesShrineInventoryDuplicate: {
    title: 'Duplicate Shrine offer',
    description: 'This offer repeats the other second-group offer.',
  },
  hermesShrineInventoryRequirement: {
    title: 'Shrine offer unavailable',
  },
  hermesShrineDeliveryPlacementRequired: {
    title: 'Collect Shrine delivery',
  },
  echoGoldPickupPlacementRequired: {
    title: 'Collect Gold Gold Gold pickup',
  },
  roomActionOrderUnavailable: {
    title: 'Action out of order',
  },
  roomActionItemReplaced: {
    title: "Action's item was replaced",
  },
  roomActionPlacementRequired: {
    title: 'Required action not taken',
  },
  hermesShrineTravelDealRefillMissing: {
    title: 'Choose Travel Deal offer',
  },
  hermesShrineTravelDealRefillUnavailable: {
    title: 'Travel Deal offer unavailable',
    description: 'Check the purchase that triggers it.',
  },
  stygianWellMissing: {
    title: 'Choose a Well offer',
  },
  stygianWellWrongGroup: {
    title: 'Wrong Well offer group',
  },
  stygianWellDuplicate: {
    title: 'Duplicate Well item',
  },
  stygianWellPlacementUnavailable: {
    title: 'Well placement unavailable',
    description: 'Check room eligibility and spacing between Wells.',
  },
  stygianWellTravelDealRefillUnavailable: {
    title: 'Well Travel Deal offer unavailable',
    description: 'Check the first purchase that triggers it.',
  },
  stygianWellTwistInvalid: {
    title: 'Fateful Twist result unavailable',
    description: 'Check the result and whether Fateful Twist was purchased.',
  },
  ixionChaosMissing: {
    title: "Add Ixion's Chaos gate",
    description: 'Use the first room that can offer a Chaos exit.',
  },
  ixionChaosUnavailable: {
    title: "Ixion's Chaos gate unavailable",
    description: 'Remove the gate or restore the pending Ixion effect.',
  },
  nemesisOutcomeMissing: {
    title: 'Choose Nemesis event result',
  },
  nemesisOutcomeUnavailable: {
    title: 'Nemesis event result unavailable',
  },
  nemesisEventUnavailable: {
    title: 'Nemesis cannot offer this event type here',
    description: 'She picks her event as she appears and picks again if it no longer fits.',
  },
  hexActivationMissing: {
    title: 'Choose the Path of Stars nodes',
  },
  hexActivationUnavailable: {
    title: 'Path of Stars nodes do not fit this screen',
  },
  hexTalentTreeUnavailable: {
    title: 'Hex nodes conflict across the tree',
    description:
      'Edit the marked nodes: each Rare and Epic talent appears once, and Common talents follow the refill cycle.',
  },
  persephoneLevelBonusUnavailable: {
    title: 'Persephone roll unavailable',
  },
  traitOfferGenerationUnavailable: {
    title: "These choices can't be drawn together",
  },
  unsupportedSparseTraitOffer: {
    title: 'Offer requires three choices',
  },
} as const satisfies Readonly<Record<FindingCode, FindingPresentation>>;

const projectStatusCopy = {
  empty: { label: 'Empty project', tone: 'empty' },
  incomplete: { label: 'Incomplete', tone: 'incomplete' },
  invalid: { label: 'Invalid', tone: 'invalid' },
  valid: { label: 'Valid', tone: 'valid' },
} as const satisfies Readonly<Record<ProjectEvaluation['status'], StatusPresentation>>;

const routeStatusCopy = {
  empty: { label: 'Not configured', tone: 'empty' },
  incomplete: { label: 'Incomplete', tone: 'incomplete' },
  invalid: { label: 'Invalid', tone: 'invalid' },
  valid: { label: 'Valid', tone: 'valid' },
} as const satisfies Readonly<Record<ProjectRouteEvaluation['status'], StatusPresentation>>;

const incompleteBiomeStatus = Object.freeze({
  label: 'Incomplete',
  tone: 'incomplete',
} as const satisfies StatusPresentation);
const invalidIncompleteBiomeStatus = Object.freeze({
  label: 'Invalid',
  tone: 'invalid',
} as const satisfies StatusPresentation);
const validBiomeStatus = Object.freeze({
  label: 'Complete · Valid',
  tone: 'valid',
} as const satisfies StatusPresentation);
const invalidBiomeStatus = Object.freeze({
  label: 'Complete · Invalid',
  tone: 'invalid',
} as const satisfies StatusPresentation);
const loadoutStatus = Object.freeze({
  incomplete: Object.freeze({ label: 'Incomplete', tone: 'incomplete' }),
  invalid: Object.freeze({ label: 'Invalid', tone: 'invalid' }),
  valid: Object.freeze({ label: 'Valid', tone: 'valid' }),
} as const satisfies Record<string, StatusPresentation>);
const blockedBiomeStatus = Object.freeze({
  label: 'Blocked',
  tone: 'blocked',
} as const satisfies StatusPresentation);
const pastPlanEndBiomeStatus = Object.freeze({
  label: 'Past the plan end',
  tone: 'blocked',
} as const satisfies StatusPresentation);
const projectFeedbackCache = new WeakMap<ProjectEvaluation, ProjectFeedbackPresentation>();

export function indexFindingsByOwner(findings: readonly SemanticFinding[]): FindingIndex {
  const mutable = new Map<string, SemanticFinding[]>();
  for (const finding of findings) {
    const key = semanticAddressKey(finding.origin);
    const indexed = mutable.get(key);
    if (indexed === undefined) {
      mutable.set(key, [finding]);
    } else {
      indexed.push(finding);
    }
  }
  return new Map([...mutable].map(([key, indexed]) => [key, Object.freeze(indexed)] as const));
}

export function isChaosGatePositionFinding(finding: SemanticFinding): boolean {
  return (
    finding.code === 'targetRoomUnavailable' &&
    finding.origin.kind === 'additionalExit' &&
    Array.isArray(finding.evidence.failedConditions) &&
    finding.evidence.failedConditions.includes('spawnPointIndex')
  );
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

/** A finding title stays within this many characters, interpolated names included. */
export const findingTitleLimit = 48;

/** Names a trait key; titles fall back to nameless wording without it. */
export type FindingTraitLabel = (traitKey: string) => string;

/** The catalog's trait names for finding titles. */
export function catalogTraitLabel(catalog: Catalog): FindingTraitLabel {
  return (traitKey) => catalog.traits.byKey[traitKey]?.label ?? traitKey;
}

/** Catalog names finding titles interpolate; an unknown key leaves the title nameless. */
export interface FindingLabels extends EncounterIssueNames {
  readonly trait: FindingTraitLabel;
  /** An authored encounter choice or encounter definition. */
  readonly encounter: (encounterKey: string) => string | undefined;
  readonly customizationDecision: (decisionKey: string) => string | undefined;
  readonly customizationChoice: (decisionKey: string, choiceKey: string) => string | undefined;
  /** The encounter every declaration of this decision presents, e.g. its boss. */
  readonly customizationOwner: (decisionKey: string) => string | undefined;
  /** A native elite attribute an Elite switch forces. */
  readonly eliteAttribute: (attributeKey: string) => string | undefined;
  readonly challengeSwitchKind: ChallengeSwitchKindName;
  /** A room of the open project, by its biome and occurrence. */
  readonly room?: (biomeKey: string, occurrenceId: string) => string | undefined;
  /** A reward type's name. */
  readonly rewardType?: (rewardType: string) => string | undefined;
  /** A Timeline row's label, in the room holding the owner. */
  readonly roomAction?: (owner: SemanticAddress, actionKey: string) => string | undefined;
  /** An event point named with its phase, in the room holding the owner. */
  readonly roomEventPoint?: (owner: SemanticAddress, point: RoomEventPoint) => string | undefined;
}

const labelsByCatalog = new WeakMap<Catalog, FindingLabels>();

/** The catalog's names for finding titles, built once per catalog. */
export function catalogFindingLabels(catalog: Catalog): FindingLabels {
  const cached = labelsByCatalog.get(catalog);
  if (cached !== undefined) return cached;
  const encounters = new Map<string, string>();
  const enemies = new Map<string, string>();
  const decisions = new Map<string, string>();
  const owners = new Map<string, string | null>();
  const choices = new Map<string, string>();
  for (const definition of catalog.encounterDefinitions.values) {
    encounters.set(definition.key, definition.label);
    for (const decision of definition.customization ?? []) {
      if (!decisions.has(decision.key)) decisions.set(decision.key, decision.label);
      const owner = owners.get(decision.key);
      owners.set(
        decision.key,
        owner === undefined || owner === definition.label ? definition.label : null,
      );
      const selection = decision.selection;
      if (selection.kind === 'single' || selection.kind === 'orderedPrefix')
        for (const choice of selection.choices)
          choices.set(`${decision.key}\u0000${choice.key}`, choice.label);
      const enemyChoices =
        selection.kind === 'generated'
          ? [
              ...selection.choices,
              ...selection.fixedEnemies,
              ...(selection.generatedSeeds ?? []),
              ...(selection.fixedWaves ?? []).flat(),
            ]
          : selection.kind === 'infiniteRoster'
            ? selection.choices
            : [];
      for (const enemy of enemyChoices)
        if (!enemies.has(enemy.key)) enemies.set(enemy.key, generatedEnemyLabel(enemy.label));
    }
  }
  for (const set of catalog.encounterSets.values)
    for (const profile of set.authoringProfiles) encounters.set(profile.key, profile.label);
  const eliteAttributes = new Map<string, string>();
  for (const encounter of catalog.challengeSwitches.eliteEncounters.values) {
    for (const enemy of encounter.enemies)
      if (!enemies.has(enemy.key)) enemies.set(enemy.key, generatedEnemyLabel(enemy.label));
    for (const [key, attribute] of Object.entries(encounter.attributes))
      eliteAttributes.set(key, attribute.label);
  }
  const labels: FindingLabels = Object.freeze({
    trait: catalogTraitLabel(catalog),
    encounter: (key: string) => encounters.get(key),
    introduction: (key: string) => catalog.encounterDefinitions.byKey[key]?.label,
    enemy: (key: string) => enemies.get(key),
    customizationDecision: (key: string) => decisions.get(key),
    customizationOwner: (key: string) => owners.get(key) ?? undefined,
    customizationChoice: (decisionKey: string, choiceKey: string) =>
      choices.get(`${decisionKey}\u0000${choiceKey}`),

    eliteAttribute: (key: string) => eliteAttributes.get(key),
    rewardType: (key: string) => catalog.rewards.rewardTypes.byKey[key]?.label,
    challengeSwitchKind: (kind: ChallengeSwitchKind) => challengeSwitchKindLabel(catalog, kind),
  });
  labelsByCatalog.set(catalog, labels);
  return labels;
}

/** A reward's name within a sentence: "a Trial", but "Selene's Gift". */
export function rewardInSentence(label: string): string {
  if (/^\p{Lu}\S*'s /u.test(label)) return label;
  return /^[AEIOU]/.test(label) ? `an ${label}` : `a ${label}`;
}

/** The catalog's names, and the open project's rooms by occurrence. */
export function projectFindingLabels(catalog: Catalog, project: ProjectDocument): FindingLabels {
  const base = catalogFindingLabels(catalog);
  const { route } = project;
  return Object.freeze({
    ...base,
    room: (biomeKey: string, occurrenceId: string) => {
      const gameName = route.biomes
        .find((biome) => biome.biomeKey === biomeKey)
        ?.topology?.occurrences.find(
          (occurrence) => occurrence.occurrenceId === occurrenceId,
        )?.gameName;
      const room = gameName === undefined ? undefined : catalog.rooms.byKey[gameName];
      return room === undefined ? undefined : routeRoomDeclaration(room, route.routeKey).label;
    },
  });
}

/** Why the game cannot show a trait offer screen, as its finding or candidate finding carries it. */
export interface TraitOfferGenerationFacts {
  readonly reason?: string;
  readonly traitKey?: string;
  readonly traitKeys?: readonly string[];
  readonly rarity?: string;
  readonly rarityCause?: string;
  readonly requiredRarity?: string;
}

/** The first title within the limit; the last is the shortest wording and always stands. */
function fittingTitle(titles: readonly (string | undefined)[]): string {
  const present = titles.filter((title): title is string => title !== undefined);
  return present.find((title) => title.length <= findingTitleLimit) ?? present.at(-1)!;
}

function rarityUnavailableTitle(
  facts: TraitOfferGenerationFacts,
  named: (wording: (trait: string) => string) => string | undefined,
): string | undefined {
  const { rarity, requiredRarity } = facts;
  if (rarity === undefined) return undefined;
  switch (facts.rarityCause) {
    case 'guaranteed':
      return requiredRarity === undefined
        ? undefined
        : fittingTitle([
            named((trait) => `${trait} can't be ${rarity}: ${requiredRarity} guaranteed`),
            named((trait) => `${trait}: ${requiredRarity} is guaranteed`),
            `This choice can't be ${rarity}: ${requiredRarity} guaranteed`,
            `${requiredRarity} is guaranteed here`,
          ]);
    case 'replacement':
      return requiredRarity === undefined
        ? undefined
        : fittingTitle([
            named((trait) => `${trait} must be ${requiredRarity} here`),
            `This replacement must be ${requiredRarity}`,
          ]);
    case 'notInTrait':
      return fittingTitle([
        named((trait) => `${trait} is never offered ${rarity}`),
        `This choice is never offered ${rarity}`,
      ]);
    case 'forcedCommon':
      return 'This screen offers only Common';
    case 'devotion':
      return `${rarity} can't roll under Devotion`;
    default:
      return `${rarity} can't be offered here`;
  }
}

/** Why a trait offer screen cannot be shown, naming its rows where the title has room. */
export function presentTraitOfferGenerationFinding(
  facts: TraitOfferGenerationFacts,
  traitLabel?: FindingTraitLabel,
): FindingPresentation {
  const named = (wording: (trait: string) => string): string | undefined =>
    facts.traitKey === undefined || traitLabel === undefined
      ? undefined
      : wording(traitLabel(facts.traitKey));
  const [first, second] = facts.traitKeys ?? [];
  const title = (() => {
    switch (facts.reason) {
      case 'duplicateTrait':
        return fittingTitle([
          named((trait) => `${trait} is offered twice`),
          'A choice is offered twice',
        ]);
      case 'traitUnavailable':
        return fittingTitle([
          named((trait) => `${trait} can't be offered here`),
          "This choice can't be offered here",
        ]);
      case 'rarityUnavailable':
        return rarityUnavailableTitle(facts, named);
      case 'coreTraitsFirst':
        return fittingTitle([
          facts.traitKeys?.length === 1 && traitLabel !== undefined
            ? `This screen needs ${traitLabel(first!)}`
            : undefined,
          'This screen needs a core boon',
        ]);
      case 'pairConflict':
        return fittingTitle([
          ...(first === undefined || second === undefined || traitLabel === undefined
            ? []
            : [
                `${traitLabel(first)} and ${traitLabel(second)} never appear together`,
                `${traitLabel(first)} never appears with ${traitLabel(second)}`,
              ]),
          'These two choices never appear together',
        ]);
      case 'screenSize':
        return 'This screen needs another choice';
      default:
        return undefined;
    }
  })();
  if (title === undefined) return findingCopy.traitOfferGenerationUnavailable;
  // A short screen names the trait that could fill it: the alternative repair.
  const filler =
    facts.reason === 'screenSize' ? named((trait) => `${trait} can fill it.`) : undefined;
  return Object.freeze(filler === undefined ? { title } : { title, description: filler });
}

/** A placement finding's repair, read from the bound its row stands outside. */
function orderUnavailableCopy(
  finding: SemanticFinding,
  labels: FindingLabels | undefined,
): FindingPresentation {
  const evidence = roomActionOrderEvidence(finding);
  // A point named with its room's phase; end effects resolve after their encounter ends.
  const moment = (point: RoomEventPoint) => {
    const name = labels?.roomEventPoint?.(finding.origin, point) ?? roomEventPointName(point);
    return point.kind === 'endEffects' ? `${name} resolve` : name;
  };
  switch (evidence?.reason) {
    case 'beforeSpawn':
    case 'beforeEnabler':
      if (evidence.requiredAction !== undefined)
        return Object.freeze({ title: requiredFirstTitle(requiredFirstLabel(finding, labels)) });
      if (evidence.unavailable === true)
        return Object.freeze({ title: "This action's encounter isn't in the room anymore" });
      return Object.freeze({
        title: 'Action out of order',
        description: `Move it after ${moment(evidence.point)}.`,
      });
    case 'pastDeadline': {
      // The row ordered first stands only after the deadline the other must precede.
      const preceding =
        finding.origin.kind === 'roomAction' &&
        finding.origin.actionKey === evidence.precedingAction;
      return Object.freeze({
        title: 'Action out of order',
        description: `Move it ${preceding ? 'after' : 'before'} ${moment(evidence.deadline)}.`,
      });
    }
    case 'dependency': {
      const prerequisite = labels?.roomAction?.(finding.origin, evidence.prerequisite);
      if (prerequisite !== undefined)
        return Object.freeze({ title: requiredFirstTitle(prerequisite) });
      return Object.freeze({
        title: 'Action out of order',
        description: 'Move it after its prerequisite.',
      });
    }
    default:
      return Object.freeze({
        title: 'Action out of order',
        description: 'Move it after its prerequisite.',
      });
  }
}

/** The required action a row must follow, by its own row in the finding's room. */
function requiredFirstLabel(
  finding: SemanticFinding,
  labels: FindingLabels | undefined,
): string | undefined {
  const actionKey = evidenceString(finding.evidence.requiredAction);
  return actionKey === undefined ? undefined : labels?.roomAction?.(finding.origin, actionKey);
}

/** A Timeline row's label as the act it names, for "before …": Talk to Nemesis → meeting Nemesis. */
const DEADLINE_ACTS: Readonly<Record<string, string>> = {
  Buy: 'buying',
  Choose: 'choosing the',
  Clear: 'clearing',
  Collect: 'collecting',
  Reroll: 'rerolling',
  Resolve: 'resolving',
  Rush: 'rushing',
  Sell: 'selling',
  Unlock: 'unlocking',
  Use: 'using',
};

/** Two-word Timeline verbs, read as one act. */
const DEADLINE_PHRASAL_ACTS: Readonly<Record<string, string>> = {
  'Talk to': 'meeting',
};

function deadlineAct(label: string): string {
  for (const [verb, act] of Object.entries(DEADLINE_PHRASAL_ACTS))
    if (label.startsWith(`${verb} `)) return `${act} ${label.slice(verb.length + 1)}`;
  const [verb, ...rest] = label.split(' ');
  const act = verb === undefined ? undefined : DEADLINE_ACTS[verb];
  return act === undefined || rest.length === 0 ? label : `${act} ${rest.join(' ')}`;
}

/** When an unplaced required item falls due, as the walk stopped on it. */
function requiredDeadlineCopy(
  finding: SemanticFinding,
  labels: FindingLabels | undefined,
): string | undefined {
  switch (evidenceString(finding.evidence.deadline)) {
    case 'doorsOpened':
    case 'exitsReady':
      return 'before the doors open';
    case 'leave':
      return 'before leaving';
    case 'encounterStarted':
      return 'before the fight';
    case 'encounterEnd':
      return 'before this phase ends';
    case 'action': {
      const actionKey = evidenceString(finding.evidence.deadlineAction);
      const action =
        actionKey === undefined ? undefined : labels?.roomAction?.(finding.origin, actionKey);
      return action === undefined ? undefined : `before ${deadlineAct(action)}`;
    }
    default:
      return undefined;
  }
}

/** A required item left unplaced, named by its own row and when it falls due. */
function requiredPlacementTitle(
  finding: SemanticFinding,
  labels: FindingLabels | undefined,
): string | undefined {
  const origin = finding.origin;
  const what =
    finding.code === 'hermesShrineDeliveryPlacementRequired'
      ? 'Collect Shrine delivery'
      : finding.code === 'echoGoldPickupPlacementRequired'
        ? 'Collect Gold Gold Gold pickup'
        : origin.kind === 'roomAction'
          ? labels?.roomAction?.(origin, origin.actionKey)
          : undefined;
  if (what === undefined) return undefined;
  const deadline = requiredDeadlineCopy(finding, labels);
  return deadline === undefined ? what : `${what} ${deadline}`;
}

function evidenceString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function traitOfferGenerationEvidence(
  evidence: SemanticFinding['evidence'],
): TraitOfferGenerationFacts {
  const facts = {
    reason: evidenceString(evidence.reason),
    traitKey: evidenceString(evidence.traitKey),
    traitKeys: Array.isArray(evidence.traitKeys)
      ? evidence.traitKeys.filter((key): key is string => typeof key === 'string')
      : undefined,
    rarity: evidenceString(evidence.rarity),
    rarityCause: evidenceString(evidence.rarityCause),
    requiredRarity: evidenceString(evidence.requiredRarity),
  };
  return Object.fromEntries(
    Object.entries(facts).filter(([, value]) => value !== undefined),
  ) as TraitOfferGenerationFacts;
}

/** Why an encounter customization value is unavailable, as its finding evidence carries it. */
export type EncounterCustomizationUnavailableFacts = NonNullable<
  NonNullable<ResolvedEncounterPhase['customization']>[number]['unsupported']
> & { readonly decisionKey?: string };

const nameless: EncounterIssueNames = { enemy: () => undefined, introduction: () => undefined };

/** Why an encounter customization value is unavailable, naming its choice or enemy where it fits. */
export function presentEncounterCustomizationFinding(
  facts: EncounterCustomizationUnavailableFacts,
  labels?: FindingLabels,
): FindingPresentation {
  const decision =
    facts.decisionKey === undefined ? undefined : labels?.customizationDecision(facts.decisionKey);
  const presentation = ((): FindingPresentation => {
    switch (facts.reason) {
      case 'contextuallyReplaced':
        return { title: 'Saved customization no longer applies' };
      case 'valueNotDeclared':
        return {
          title: fittingTitle([
            decision === undefined ? undefined : `${decision} choice isn't available here`,
            "This choice isn't available here",
          ]),
        };
      case 'cocoonCountOutOfRange':
        return {
          title: `Cocoons must be ${facts.minimum === facts.maximum ? facts.minimum : `${facts.minimum}–${facts.maximum}`}`,
        };
      case 'cocoonRewardPointAbsent':
        return { title: "Reward cocoon's spot isn't in this room" };
      case 'routeExcluded': {
        const choice =
          facts.decisionKey === undefined
            ? undefined
            : labels?.customizationChoice(facts.decisionKey, facts.choiceKey);
        const owner =
          facts.decisionKey === undefined
            ? undefined
            : labels?.customizationOwner(facts.decisionKey);
        return {
          title: fittingTitle([
            choice === undefined || owner === undefined
              ? undefined
              : `${owner}'s ${choice} can't occur here`,
            choice === undefined ? undefined : `${choice} can't occur on this route`,
            "This choice can't occur on this route",
          ]),
        };
      }
      case 'compositionInvalid': {
        const copy = compositionIssueCopy(facts.compositionIssue, labels ?? nameless);
        return {
          title: fittingTitle(copy.titles),
          ...(copy.description === undefined ? {} : { description: copy.description }),
        };
      }
      case 'infiniteRosterInvalid':
        return { title: fittingTitle(rosterIssueTitles(facts.rosterIssue, labels ?? nameless)) };
    }
  })();
  return Object.freeze(presentation);
}

/** Why a pinned Elite switch elite or attribute cannot be drawn, naming it where it fits. */
function presentEliteChallengeFinding(
  evidence: SemanticFinding['evidence'],
  labels: FindingLabels | undefined,
): FindingPresentation | undefined {
  const attribute =
    typeof evidence.attributeKey === 'string'
      ? labels?.eliteAttribute(evidence.attributeKey)
      : undefined;
  switch (evidence.reason) {
    case 'enemyNotInSet': {
      const enemy =
        typeof evidence.enemyKey === 'string' ? labels?.enemy(evidence.enemyKey) : undefined;
      return Object.freeze({
        title: fittingTitle([
          enemy === undefined ? undefined : `${enemy} isn't this biome's switch elite`,
          findingCopy.challengeSwitchEliteUnavailable.title,
        ]),
      });
    }
    case 'attributeUnavailable':
      return Object.freeze({
        title: fittingTitle([
          attribute === undefined ? undefined : `${attribute} can't be drawn for this elite`,
          "This attribute can't be drawn for this elite",
        ]),
      });
    case 'attributeExcluded':
      return Object.freeze({
        title: fittingTitle([
          attribute === undefined ? undefined : `${attribute} is blocked by an earlier attribute`,
          'Attribute blocked by an earlier attribute',
        ]),
      });
    case 'tooManyAttributes':
      return typeof evidence.attributeCount === 'number'
        ? Object.freeze({ title: `This elite takes only ${evidence.attributeCount} attributes` })
        : undefined;
    default:
      return undefined;
  }
}

export function presentFinding(
  finding: SemanticFinding,
  labels?: FindingLabels,
): FindingPresentation {
  if (finding.code === 'traitOfferGenerationUnavailable')
    return presentTraitOfferGenerationFinding(
      traitOfferGenerationEvidence(finding.evidence),
      labels?.trait,
    );
  const customization = encounterCustomizationFindingFacts(finding);
  if (customization !== undefined)
    return presentEncounterCustomizationFinding(customization, labels);
  const switchRule = challengeSwitchPlacementFindingIssue(finding);
  if (switchRule !== undefined) {
    const kindName = labels?.challengeSwitchKind ?? (() => 'Switch type');
    return Object.freeze({
      title: challengeSwitchRuleTitle(switchRule, kindName),
      description: challengeSwitchRuleSentence(switchRule, kindName),
    });
  }
  if (finding.code === 'challengeSwitchEliteUnavailable') {
    const presented = presentEliteChallengeFinding(finding.evidence, labels);
    if (presented !== undefined) return presented;
  }
  if (finding.code === 'encounterUnavailable') {
    const key = evidenceString(finding.evidence.selectedEncounterKey);
    const encounter = key === undefined ? undefined : labels?.encounter(key);
    if (encounter !== undefined)
      return Object.freeze({
        title: fittingTitle([
          `${encounter} can't occur here`,
          findingCopy.encounterUnavailable.title,
        ]),
      });
  }
  // Her row's own finding is repaired by order: talk to her before the shield is taken.
  if (finding.code === 'nemesisEventUnavailable' && finding.origin.kind === 'roomAction') {
    const traitKey = evidenceString(finding.evidence.traitKey);
    const trait = traitKey === undefined ? undefined : labels?.trait(traitKey);
    return Object.freeze({
      title: fittingTitle([
        trait === undefined ? undefined : `Talk to Nemesis before taking ${trait}`,
        'Talk to Nemesis before taking that boon',
      ]),
    });
  }
  if (finding.code === 'roomAlreadyVisited') {
    const occurrenceId = evidenceString(finding.evidence.occurrenceId);
    const room =
      occurrenceId === undefined || !('biomeKey' in finding.origin)
        ? undefined
        : labels?.room?.(finding.origin.biomeKey, occurrenceId);
    if (room !== undefined) return Object.freeze({ title: `${room} is already visited` });
  }
  if (finding.code === 'hubOpenSetIncomplete') {
    const min = count(finding.evidence.minimumCount);
    const max = count(finding.evidence.maximumCount);
    if (min !== undefined && max !== undefined) {
      return Object.freeze({
        title: `Open ${min === max ? min : `${min}–${max}`} Hub rooms`,
      });
    }
  }
  if (finding.code === 'hubVisitOrderIncomplete') {
    const required = count(finding.evidence.requiredCount);
    const actual = count(finding.evidence.actualCount);
    if (required !== undefined && actual !== undefined) {
      return Object.freeze({
        title:
          actual >= required
            ? 'Use the Hub fountain'
            : finding.evidence.fountainUsed === true
              ? `Plan ${required} Hub visits`
              : `Plan ${required} Hub visits and use the fountain`,
      });
    }
  }
  if (finding.code === 'targetRoomUnavailable' && 'anomalyReplacement' in finding.evidence) {
    const anomaly = finding.evidence.anomalyReplacement;
    const rewardType =
      typeof anomaly === 'object' && anomaly !== null && 'excludedIncomingRewardType' in anomaly
        ? anomaly.excludedIncomingRewardType
        : undefined;
    if (typeof rewardType === 'string') {
      return Object.freeze({
        title: `Anomaly can't hold ${rewardInSentence(labels?.rewardType?.(rewardType) ?? rewardType)}`,
        description: "Change the door's reward, or restore the door.",
      });
    }
    return Object.freeze({ title: 'Anomaly cannot occur here' });
  }
  if (
    finding.code === 'targetRoomUnavailable' &&
    Array.isArray(finding.evidence.exclusionReasons) &&
    finding.evidence.exclusionReasons.includes('physicalExitUnavailable')
  ) {
    return Object.freeze({
      title: 'Saved door unavailable',
      description: 'Restore the source room’s doors or take another door.',
    });
  }
  if (
    finding.code === 'shopPurchaseUnavailable' &&
    finding.evidence.kind === 'travelDealRefillUnavailable'
  ) {
    return Object.freeze({
      title: 'Travel Deal refill unavailable',
      description: 'Check its triggering purchase, or remove this refill.',
    });
  }
  if (finding.code === 'roomObjectAnchorUnavailable' && finding.evidence.reason === 'anchorFree')
    return Object.freeze({ title: "Shrine can't be hidden while a spot is free" });
  if (finding.code === 'screenRerollUnavailable' && finding.evidence.reason === 'nothingLeft') {
    return Object.freeze({ title: 'Nothing left to reroll' });
  }
  if (finding.origin.kind === 'infernalContractPedestal') {
    if (finding.code === 'rewardMissing')
      return Object.freeze({ title: 'Choose the Pedestal item' });
    if (finding.code === 'shopOfferUnavailable')
      return Object.freeze({ title: 'Pedestal item not available here' });
  }
  if (finding.code === 'rewardSourceUnavailable') {
    if (finding.evidence.reason === 'infernalContractNotHeld') {
      return Object.freeze({
        title: 'No Pedestal without Champion of Elysium',
        description: 'Remove the Collect row, or take Champion of Elysium earlier.',
      });
    }
    // A delivery whose placement no longer matches its source.
    if (
      finding.evidence.reason === 'sourceInactive' ||
      finding.evidence.reason === 'dueContactMismatch'
    ) {
      return Object.freeze({ title: 'Shrine delivery is not due here' });
    }
    if (finding.evidence.reason === 'staleClockedTraitPickup') {
      return Object.freeze({ title: 'Supply Chain pickup cannot occur here' });
    }
  }
  if (
    finding.code === 'roomActionPlacementRequired' ||
    finding.code === 'hermesShrineDeliveryPlacementRequired' ||
    finding.code === 'echoGoldPickupPlacementRequired'
  ) {
    const title = requiredPlacementTitle(finding, labels);
    if (title !== undefined) return Object.freeze({ title: fittingTitle([title]) });
  }
  if (finding.code === 'roomActionOrderUnavailable') return orderUnavailableCopy(finding, labels);
  if (isChaosGatePositionFinding(finding)) {
    return Object.freeze({
      title: 'Chaos gate position unavailable',
      description: 'Choose Any or a numbered position on the source room map.',
    });
  }
  if (finding.code === 'hexActivationUnavailable' && Array.isArray(finding.evidence.violations))
    return presentHexActivationFinding(
      finding.evidence.violations as readonly HexActivationViolationEvidence[],
    );
  if (finding.code === 'hexActivationMissing' && typeof finding.evidence.count === 'number')
    return Object.freeze({ title: hexActivationCountTitle(finding.evidence.count) });
  if (finding.code === 'rewardBagEntryUnavailable' && 'phantomExitDraws' in finding.evidence) {
    return Object.freeze({
      ...findingCopy.rewardBagEntryUnavailable,
      description: 'Or choose a different reward for an earlier hidden return door.',
    });
  }
  if (finding.origin.kind === 'keepsakeEquipResult') {
    if (finding.origin.resultKind === 'experimentalHammer') {
      if (finding.code === 'keepsakeEquipResultMissing') {
        return Object.freeze({
          title: 'Choose Experimental Hammer result',
        });
      }
      if (finding.code === 'keepsakeEquipResultUnavailable') {
        return Object.freeze({
          title: 'Experimental Hammer unavailable',
          description: 'Choose a Hammer compatible with the weapon and aspect.',
        });
      }
    }
    if (finding.origin.resultKind === 'transcendentEmbryo') {
      if (finding.code === 'keepsakeEquipResultMissing') return embryoBlessingMissing;
      if (finding.code === 'keepsakeEquipResultUnavailable') return embryoBlessingUnavailable;
    }
  }
  return findingCopy[finding.code];
}

export function formatFindingExplanation(copy: FindingPresentation): string {
  return copy.description === undefined ? copy.title : `${copy.title}: ${copy.description}`;
}

/** The explanation as one sentence, so several can be joined with spaces. */
export function formatFindingSentence(copy: FindingPresentation): string {
  const text = formatFindingExplanation(copy);
  return text.endsWith('.') ? text : `${text}.`;
}

const dialogKindCopy = {
  traitOffer: 'Trait offer',
  encounterCustomization: 'Encounter customization',
  levelResolution: 'Pom resolution',
} as const satisfies Readonly<Record<FindingDialogKind, string>>;

/** Leading words that are ordinary language rather than game names. */
const ordinaryLead =
  /^(?:This|These|A|Choose|Customize|Wrong|Trait|One-time|Missing|Conflicting|Not|No|Target|Initial|Rarity|Heroic|Invalid|Encounter|Enemy|Offer|Duplicate|Boon(?! Boon Boon))\b/;

/** An inner finding's title continuing its dialog's name, e.g. "Trait offer: wrong replacement rarity". */
function dialogTitle(
  kind: FindingDialogKind,
  finding: SemanticFinding,
  labels: FindingLabels | undefined,
): string {
  const title = presentFinding(finding, labels).title;
  // An unshowable screen's row cause names its trait, and an unavailable customization
  // names its cause, so each reads without the dialog's name.
  if (
    (finding.code === 'traitOfferGenerationUnavailable' &&
      ('optionKey' in finding.evidence || 'optionKeys' in finding.evidence)) ||
    finding.code === 'encounterCustomizationUnavailable'
  )
    return title;
  const inner = ordinaryLead.test(title) ? `${title[0]!.toLowerCase()}${title.slice(1)}` : title;
  return `${dialogKindCopy[kind]}: ${inner}`;
}

/** A same-code group's title with its count, where the title has a natural plural. */
const countedTitles: Partial<Record<FindingCode, (count: number) => string>> = {
  fieldsSpatialPointUnavailable: (n) => `${n} Fields positions unavailable`,
  fieldsSpatialPointDuplicate: (n) => `${n} Fields positions already used`,
  rewardMissing: (n) => `Choose ${n} rewards`,
  rerollResultMissing: (n) => `Choose ${n} rerolled rewards`,
  targetMissing: (n) => `Choose ${n} rooms`,
  traitOfferMissing: (n) => `Choose ${n} trait offers`,
  roomActionOrderUnavailable: (n) => `${n} actions out of order`,
  roomActionPlacementRequired: (n) => `${n} required actions not taken`,
  purgingPoolTraitMissing: (n) => `Choose ${n} Pool of Purging traits`,
  hermesShrineInventoryMissing: (n) => `Choose ${n} Shrine offers`,
  stygianWellMissing: (n) => `Choose ${n} Well offers`,
};

function dialogKindOf(owner: SemanticAddress): FindingDialogKind | undefined {
  switch (owner.kind) {
    case 'traitOffer':
      return 'traitOffer';
    case 'encounterPhase':
      return 'encounterCustomization';
    case 'levelResolution':
      return 'levelResolution';
    default:
      return undefined;
  }
}

/**
 * An issue at a dialog launcher folds its inner reasons into one outer entry.
 * A reason is inner when its origin lies beneath the issue owner, or when a
 * same-origin reason carries dialog-level evidence by the engine's convention:
 * `traitKey`/`optionKey` name one offer option, `decisionKey` names one
 * encounter customization decision, and any level-resolution reason is a Pom
 * target. Reasons describing the launcher's own value stay outer.
 */
export function findingDialogOwner(
  issue: Pick<AssessmentIssue, 'owner'>,
  reason: SemanticFinding,
): FindingDialogOwner | undefined {
  const owner = issue.owner;
  const kind = dialogKindOf(owner);
  if (kind === undefined) return undefined;
  if (semanticAddressKey(reason.origin) !== semanticAddressKey(owner)) return { kind, owner };
  const inner =
    kind === 'traitOffer'
      ? 'traitKey' in reason.evidence || 'optionKey' in reason.evidence
      : kind === 'encounterCustomization'
        ? 'decisionKey' in reason.evidence
        : true;
  return inner ? { kind, owner } : undefined;
}

/**
 * The engine selects the repair region; presentation only adapts its explanation.
 * `repairTarget` names the control that repairs a reason, as the workspace marks it.
 */
export function presentAssessmentIssue(
  issue: AssessmentIssue,
  repairTarget: (finding: SemanticFinding) => string,
  labels?: FindingLabels,
): RepairEntryPresentation {
  const reason = issue.reasons[0];
  if (reason === undefined) {
    throw new Error(`Assessment issue ${issue.regionKey} has no reason`);
  }
  const inner = issue.reasons.flatMap((candidate) => {
    const dialog = findingDialogOwner(issue, candidate);
    return dialog === undefined ? [] : [{ dialog, finding: candidate }];
  });
  const first = inner[0];
  if (first !== undefined) {
    const more = inner.length - 1;
    const description =
      more === 0
        ? presentFinding(first.finding, labels).description
        : `+${more} more in its editor`;
    return Object.freeze({
      title: dialogTitle(first.dialog.kind, first.finding, labels),
      ...(description === undefined ? {} : { description }),
      dialog: first.dialog,
      innerFindingCount: inner.length,
    });
  }
  const copy = presentFinding(reason, labels);
  const targets = new Set(issue.reasons.map(repairTarget));
  if (targets.size === 1) return copy;
  // One code repaired at several controls reads as a count where its title has a plural.
  const counted = issue.reasons.every((finding) => finding.code === reason.code)
    ? countedTitles[reason.code]
    : undefined;
  return Object.freeze(
    counted === undefined
      ? { title: copy.title, description: `+${targets.size - 1} more to repair here` }
      : { title: counted(targets.size) },
  );
}

/**
 * Present an engine candidate finding without re-running its eligibility
 * policy. Candidate findings are not project findings, so they do not have a
 * SemanticFinding origin to pass through `presentFinding`.
 */
export function presentTraitCandidateFinding(
  code: TraitCandidateFindingCode,
  reason?: string,
): FindingPresentation {
  if (code === 'screenRerollUnavailable' && reason === 'nothingLeft')
    return { title: 'Nothing left to reroll' };
  if (code === 'duplicateOfferedTrait') {
    return {
      title: 'Trait already offered',
    };
  }
  return findingCopy[code];
}

const levelResolutionCandidateCopy = {
  missingTarget: findingCopy.missingPomTarget,
  wrongOfferCount: findingCopy.pomWrongOfferCount,
  duplicateTargets: { title: 'Pom targets repeat' },
  selectedTargetNotOffered: findingCopy.pomSelectedTargetNotOffered,
  targetUnavailable: findingCopy.pomTargetUnavailable,
  kindMismatch: { title: 'Pom choice does not match this Pom' },
} as const satisfies Readonly<Record<LevelResolutionFindingCode, FindingPresentation>>;

/** Present a Pom draft's finding about its rerolled screens with the shared copy. */
export function presentRerolledLevelScreenFinding(finding: {
  readonly code:
    | 'rerolledScreenMissing'
    | 'pomWrongOfferCount'
    | 'pomTargetUnavailable'
    | 'rollRepeatsAllOffers'
    | 'screenRerollUnavailable';
  readonly reason?: string;
}): FindingPresentation {
  return finding.code === 'screenRerollUnavailable' && finding.reason === 'nothingLeft'
    ? { title: 'Nothing left to reroll' }
    : findingCopy[finding.code];
}

/** Present a Pom draft's candidate finding with the shared Pom finding copy. */
export function presentLevelResolutionCandidateFinding(code: string): FindingPresentation {
  return (
    (levelResolutionCandidateCopy as Readonly<Record<string, FindingPresentation>>)[code] ?? {
      title: code,
    }
  );
}

const anvilDraftCopy = {
  resultMissing: { title: 'Choose the Anvil result' },
  removedHammerUnavailable: { title: 'Removed Hammer unavailable' },
  exactlyTwoAdditionsRequired: { title: 'Choose two added Hammers' },
  additionsMustBeDistinct: { title: 'Added Hammers must differ' },
  additionUnavailable: { title: 'Added Hammer unavailable' },
} as const satisfies Readonly<Record<string, FindingPresentation>>;

/** Present an Anvil draft assessment issue; an unavailable addition names its Hammer. */
export function presentAnvilDraftFinding(
  issue: { readonly kind: string; readonly traitKey?: string },
  traitLabel: (traitKey: string) => string,
): FindingPresentation {
  const copy = (anvilDraftCopy as Readonly<Record<string, FindingPresentation>>)[issue.kind];
  if (copy === undefined) return { title: issue.kind };
  return issue.traitKey === undefined ? copy : { ...copy, description: traitLabel(issue.traitKey) };
}

/** One Path screen violation as finding evidence carries it. */
export interface HexActivationViolationEvidence {
  readonly kind: string;
  readonly nodeKey?: string;
  readonly expected?: number;
  readonly actual?: number;
}

function hexActivationCountTitle(count: number): string {
  return `Choose ${count} Path of Stars ${count === 1 ? 'node' : 'nodes'}`;
}

/** Violation kinds from the most to the least specific repair. */
const hexActivationViolationOrder = [
  'unknownNode',
  'absentNode',
  'alreadyInvested',
  'unreachable',
  'selectionCount',
] as const;

function hexActivationViolationTitle(
  kind: string,
  violations: readonly HexActivationViolationEvidence[],
): string {
  const plural = violations.length > 1;
  switch (kind) {
    case 'selectionCount':
      return hexActivationCountTitle(violations[0]?.expected ?? 0);
    case 'unknownNode':
      return plural
        ? 'Path of Stars nodes not in this layout'
        : 'Path of Stars node not in this layout';
    case 'absentNode':
      return 'God Sent is not on the tree yet';
    case 'alreadyInvested':
      return plural
        ? 'Path of Stars nodes already invested'
        : 'Path of Stars node already invested';
    default:
      return plural ? 'Path of Stars nodes out of reach' : 'Path of Stars node out of reach';
  }
}

function groupHexActivationViolations(
  violations: readonly HexActivationViolationEvidence[],
): readonly (readonly [kind: string, violations: readonly HexActivationViolationEvidence[]])[] {
  return hexActivationViolationOrder.flatMap((kind) => {
    const group = violations.filter((violation) => violation.kind === kind);
    return group.length === 0 ? [] : [[kind, group] as const];
  });
}

/** A Path screen finding: its most specific violation, and a wrong count when it is not that. */
function presentHexActivationFinding(
  violations: readonly HexActivationViolationEvidence[],
): FindingPresentation {
  const groups = groupHexActivationViolations(violations);
  const [kind, group] = groups[0] ?? ['unreachable', []];
  const count =
    kind === 'selectionCount' ? undefined : violations.find((v) => v.kind === 'selectionCount');
  return Object.freeze({
    title: hexActivationViolationTitle(kind, group),
    ...(count === undefined
      ? {}
      : { description: `${count.actual} of ${count.expected} points chosen.` }),
  });
}

/** A Path screen draft's violations, one entry per kind naming its talents. */
export function presentHexActivationDraftIssues(
  violations: readonly HexActivationViolationEvidence[],
  talentLabel: (nodeKey: string) => string,
): readonly (readonly [key: string, message: string])[] {
  return groupHexActivationViolations(violations).map(([kind, group]) => {
    const talents = [
      ...new Set(group.flatMap((v) => (v.nodeKey === undefined ? [] : [talentLabel(v.nodeKey)]))),
    ];
    return [
      kind,
      formatFindingExplanation({
        title: hexActivationViolationTitle(kind, group),
        ...(talents.length === 0 ? {} : { description: talents.join(', ') }),
      }),
    ] as const;
  });
}

export function semanticFindingKey(finding: SemanticFinding): string {
  return JSON.stringify([
    finding.code,
    finding.phase,
    semanticAddressKey(finding.origin),
    finding.evidence,
  ]);
}

export function presentProjectStatus(evaluation: ProjectEvaluation): StatusPresentation {
  return projectStatusCopy[evaluation.status];
}

export function presentRouteStatus(evaluation: ProjectRouteEvaluation): StatusPresentation {
  return routeStatusCopy[evaluation.status];
}

export function presentBiomeStatus(
  evaluation: BiomeStatusEvaluation | undefined,
): StatusPresentation {
  if (evaluation === undefined) {
    return blockedBiomeStatus;
  }
  if (evaluation.requiredInput !== undefined) return incompleteBiomeStatus;
  if (evaluation.authoring === 'incomplete') {
    return evaluation.validity === 'invalid' ? invalidIncompleteBiomeStatus : incompleteBiomeStatus;
  }
  return evaluation.validity === 'valid' ? validBiomeStatus : invalidBiomeStatus;
}

/**
 * Route-scoped and route-start owners, which the Loadout panel hosts. A
 * route-start Embryo's transformation is hosted where its cycle lands; the
 * route itself (its plan end) is hosted on the Route panel.
 */
function isLoadoutOwner(owner: SemanticAddress | undefined): boolean {
  if (
    owner === undefined ||
    owner.kind === 'project' ||
    owner.kind === 'route' ||
    owner.kind === 'transcendentEmbryoOutcome'
  )
    return false;
  return !('biomeKey' in owner) || owner.biomeKey === 'routeStart';
}

/** The biome whose evaluation stopped at the route's issue, e.g. where a timed outcome lands. */
function issueBiomeKey(route: ProjectRouteEvaluation): string | undefined {
  const issue = route.issue;
  if (issue === undefined || isLoadoutOwner(issue.owner)) return undefined;
  const ownerKey = semanticAddressKey(issue.owner);
  return (
    route.biomes.find(
      (biome) =>
        biome.issue !== undefined &&
        biome.issue.regionKey === issue.regionKey &&
        semanticAddressKey(biome.issue.owner) === ownerKey,
    )?.biomeKey ?? ('biomeKey' in issue.owner ? issue.owner.biomeKey : undefined)
  );
}

function biomeFeedback(
  route: ProjectRouteEvaluation,
  biomeKey: string,
  issueBiome: string | undefined,
): BiomeFeedbackPresentation {
  const evaluation = route.biomes.find((candidate) => candidate.biomeKey === biomeKey);
  if (evaluation === undefined && route.processing.afterPlanEnd?.includes(biomeKey) === true) {
    return Object.freeze({
      biomeKey,
      context: 'pastPlanEnd',
      findingCount: 0,
      status: pastPlanEndBiomeStatus,
    });
  }
  if (evaluation === undefined) {
    if (!route.processing.blockedSuffix.includes(biomeKey)) {
      throw new Error(`${route.routeKey} biome ${biomeKey} has no evaluation or blocked region`);
    }
    return Object.freeze({
      biomeKey,
      ...(route.processing.active === null
        ? {}
        : { blockedByBiomeKey: route.processing.active.biomeKey }),
      context: 'blocked',
      findingCount: 0,
      status: blockedBiomeStatus,
    });
  }
  const context: BiomeFeedbackContext =
    evaluation.coverage.kind === 'complete'
      ? 'complete'
      : evaluation.coverage.kind === 'prefix'
        ? 'prefix'
        : 'unassessed';
  return Object.freeze({
    biomeKey,
    context,
    findingCount: issueBiome === biomeKey ? 1 : 0,
    status: presentBiomeStatus(evaluation),
  });
}

export function projectFeedbackHierarchy(
  evaluation: ProjectEvaluation,
): ProjectFeedbackPresentation {
  const existing = projectFeedbackCache.get(evaluation);
  if (existing !== undefined) {
    return existing;
  }
  const route = evaluation.route;
  const issueBiome = issueBiomeKey(route);
  const biomes = new Map(
    route.configuredBiomeKeys.map(
      (biomeKey) => [biomeKey, biomeFeedback(route, biomeKey, issueBiome)] as const,
    ),
  );
  const loadoutIssue = isLoadoutOwner(route.issue?.owner) ? route.issue : undefined;
  const routeFeedback = Object.freeze({
    biomes,
    loadout: Object.freeze({
      findingCount: loadoutIssue === undefined ? 0 : 1,
      status: loadoutStatus[loadoutIssue?.kind ?? 'valid'],
    }),
    findingCount: route.issue === undefined ? 0 : 1,
    routeKey: route.routeKey,
    status: presentRouteStatus(route),
  });
  const projected = Object.freeze({
    findingCount: evaluation.issue === undefined ? 0 : 1,
    route: routeFeedback,
    status: presentProjectStatus(evaluation),
  });
  projectFeedbackCache.set(evaluation, projected);
  return projected;
}

/** The navigation intent for the route's next repair, shared by every entry point to it. */
export function nextRepairSelection(
  issue: AssessmentIssue,
  focusByOwner: ReadonlyMap<string, import('./structured-workspace').WorkspaceInspectorDestination>,
): FindingSelection {
  return ownerSelection(issue.owner, issue.regionKey, focusByOwner);
}

/** The navigation to an owner's place, as a finding pill there takes it. */
export function ownerSelection(
  owner: SemanticAddress,
  key: string,
  focusByOwner: ReadonlyMap<string, import('./structured-workspace').WorkspaceInspectorDestination>,
): FindingSelection {
  const destination = focusByOwner.get(semanticAddressKey(owner));
  return {
    focusAddress: destination?.focusAddress ?? owner,
    key,
    origin: owner,
    ...(destination?.presentationPanel !== undefined
      ? { presentationPanel: { kind: destination.presentationPanel } as const }
      : destination?.biomeKey === undefined
        ? {}
        : { presentationPanel: { kind: 'biome', biomeKey: destination.biomeKey } as const }),
    // Selection reaches an existing visible launcher. Dialogs remain explicit
    // local editing actions, including for trait offers.
    traitDialogTarget: null,
    levelResolutionDialogTarget: null,
  };
}

type WorkspaceRoomIconProduct = import('./structured-workspace').WorkspaceRoomIcon;

/** Where a finding is: its place in words, and the room there in the rail's short form. */
export interface FindingDestination {
  /** The place as references name it, such as "Location 15". */
  readonly place: string;
  /** The room there, as the folded rail shows it: its icon and number. */
  readonly room?: {
    readonly icon: WorkspaceRoomIconProduct;
    readonly number?: string;
    readonly label: string;
  };
  /** The place in words with its own name, as its hover reads it. */
  readonly label: string;
}

/** Where a finding is, by the kind of place that holds it. */
export type FindingLocation =
  | { readonly kind: 'route' | 'loadout' | 'project' }
  | {
      readonly kind: 'biome';
      readonly biomeKey: string;
      readonly biomeLabel: string;
    }
  | {
      readonly kind: 'hub';
      readonly biomeKey: string;
      readonly biomeLabel: string;
      /** The run depth on first entering the Hub, where it is reached. */
      readonly depth?: number;
    }
  | {
      /** A rail stop without a room yet, named by its title. */
      readonly kind: 'step';
      readonly biomeKey: string;
      readonly biomeLabel: string;
      readonly depth?: number;
      readonly label: string;
    }
  | {
      readonly kind: 'room';
      readonly biomeKey: string;
      readonly biomeLabel: string;
      readonly depth?: number;
      readonly room: NonNullable<FindingDestination['room']>;
    };

function roomAt(
  biomeKey: string,
  biomeLabel: string,
  depth: number | undefined,
  room: FindingDestination['room'] & object,
): FindingLocation {
  return Object.freeze({
    kind: 'room',
    biomeKey,
    biomeLabel,
    ...(depth === undefined ? {} : { depth }),
    room: Object.freeze(room),
  });
}

function railTargetRoom(target: {
  readonly roomIcon: WorkspaceRoomIconProduct;
  readonly roomNumber?: string;
  readonly roomLabel: string;
}): NonNullable<FindingDestination['room']> {
  return {
    icon: target.roomIcon,
    ...(target.roomNumber === undefined ? {} : { number: target.roomNumber }),
    label: target.roomLabel,
  };
}

function railStopLocation(
  biomeKey: string,
  biomeLabel: string,
  entry: Extract<import('./structured-workspace').WorkspaceRailEntry, { readonly kind: 'node' }>,
): FindingLocation {
  if (entry.selectedTarget !== undefined)
    return roomAt(biomeKey, biomeLabel, entry.runDepth, railTargetRoom(entry.selectedTarget));
  if (entry.node.kind === 'occurrenceWorkbench' && entry.roomIcon !== undefined)
    return roomAt(biomeKey, biomeLabel, entry.runDepth, {
      icon: entry.roomIcon,
      ...(entry.roomNumber === undefined ? {} : { number: entry.roomNumber }),
      label: entry.node.room.label,
    });
  // A stop without a room yet keeps its title.
  return Object.freeze({
    kind: 'step',
    biomeKey,
    biomeLabel,
    ...(entry.runDepth === undefined ? {} : { depth: entry.runDepth }),
    label: entry.label,
  });
}

/** Where a finding is: the place its repair destination opens. */
export function findingLocation(
  catalog: Catalog,
  origin: SemanticAddress,
  destination?: import('./structured-workspace').WorkspaceInspectorDestination,
  route?: import('./structured-workspace').WorkspaceRoute,
): FindingLocation {
  // A destination names the biome that hosts it, e.g. where a timed outcome lands.
  if (destination?.presentationPanel === 'route') return Object.freeze({ kind: 'route' });
  const biomeKey =
    destination?.presentationPanel === 'loadout'
      ? undefined
      : (destination?.biomeKey ??
        ('biomeKey' in origin && origin.biomeKey !== 'routeStart' ? origin.biomeKey : undefined));
  if (biomeKey === undefined) {
    return Object.freeze({ kind: origin.kind === 'project' ? 'project' : 'loadout' });
  }
  const biome = catalog.biomes.byKey[biomeKey];
  if (biome === undefined) {
    throw new Error(`Finding references unknown biome ${biomeKey}`);
  }
  const biomeLabel = biome.label;
  const workspaceBiome = route?.biomes.find((value) => value.biomeKey === biomeKey);
  const railKey = destination?.selectedRailKey;
  const frontier = workspaceBiome?.frontier;
  // An uncreated outgoing decision is edited from its existing predecessor,
  // not from a numbered decision that has yet to be authored.
  const predecessorNodeKey =
    frontier?.kind === 'exitDecision' && frontier.marker.focusKey === railKey
      ? frontier.predecessorNodeKey
      : undefined;
  if (railKey !== undefined) {
    for (const entry of workspaceBiome?.rail ?? []) {
      if (
        entry.kind !== 'frontier' &&
        (entry.marker.focusKey === railKey || entry.node.key === predecessorNodeKey)
      ) {
        return entry.kind === 'hubGroup'
          ? Object.freeze({
              kind: 'hub',
              biomeKey,
              biomeLabel,
              ...(entry.runDepth === undefined ? {} : { depth: entry.runDepth }),
            })
          : railStopLocation(biomeKey, biomeLabel, entry);
      }
      if (entry.kind === 'hubGroup') {
        for (const visit of entry.visits) {
          if (visit.marker.focusKey === railKey || visit.node.key === predecessorNodeKey)
            return roomAt(biomeKey, biomeLabel, visit.runDepth, {
              ...railTargetRoom(visit.room),
              label: visit.node.room.label,
            });
          const sideVisit = visit.sideVisits.find(
            (side) => side.marker.focusKey === railKey || side.node.key === predecessorNodeKey,
          );
          if (sideVisit !== undefined)
            return roomAt(biomeKey, biomeLabel, sideVisit.runDepth, {
              ...railTargetRoom(sideVisit.room),
              label: sideVisit.node.room.label,
            });
        }
      }
    }
  }
  // The Boss and Postboss are their rooms.
  const subject = destination?.inspectorSubject;
  const completion =
    subject?.kind === 'node'
      ? workspaceBiome?.completionOutline.find((node) => node.key === subject.nodeKey)
      : undefined;
  return completion === undefined
    ? Object.freeze({ kind: 'biome', biomeKey, biomeLabel })
    : roomAt(biomeKey, biomeLabel, completion.room.runDepth, {
        icon: completion.room.roomIcon,
        label: completion.room.label,
      });
}

/** A finding's place in words, as the finding pill names it. */
function destinationOf(location: FindingLocation): FindingDestination {
  const name = locationName(location);
  return Object.freeze({
    place: name.text,
    ...(location.kind === 'room' ? { room: location.room } : {}),
    label: placeNameLabel(name),
  });
}

export function findingDestination(
  catalog: Catalog,
  origin: SemanticAddress,
  destination?: import('./structured-workspace').WorkspaceInspectorDestination,
  route?: import('./structured-workspace').WorkspaceRoute,
): FindingDestination {
  return destinationOf(findingLocation(catalog, origin, destination, route));
}

/** Where a finding is, in words. */
export function findingDestinationLabel(
  catalog: Catalog,
  origin: SemanticAddress,
  destination?: import('./structured-workspace').WorkspaceInspectorDestination,
  route?: import('./structured-workspace').WorkspaceRoute,
): string {
  return findingDestination(catalog, origin, destination, route).label;
}

/** Where the walk stops: the route's next repair, the place holding it and the way there. */
export interface WalkStop {
  readonly place: FindingLocation;
  /** The finding pill's own navigation to the repair. */
  readonly selection: FindingSelection;
}

/** The route's walk stop, from its next repair; absent when nothing stops the walk. */
export function walkStopOf(
  catalog: Catalog,
  issue: AssessmentIssue | undefined,
  focusByOwner: ReadonlyMap<string, import('./structured-workspace').WorkspaceInspectorDestination>,
  route: import('./structured-workspace').WorkspaceRoute,
): WalkStop | undefined {
  if (issue === undefined) return undefined;
  const destination = focusByOwner.get(semanticAddressKey(issue.owner));
  return Object.freeze({
    place: findingLocation(catalog, destination?.focusAddress ?? issue.owner, destination, route),
    selection: nextRepairSelection(issue, focusByOwner),
  });
}

/** Opening a biome that holds the walk stop lands where the repair link does. */
export function walkStopOpening(
  walkStop: WalkStop | undefined,
  biomeKey: string,
): FindingSelection | undefined {
  if (walkStop === undefined) return undefined;
  const panel = walkStop.selection.presentationPanel;
  const stopBiome =
    panel === undefined
      ? 'biomeKey' in walkStop.place
        ? walkStop.place.biomeKey
        : undefined
      : panel.kind === 'biome'
        ? panel.biomeKey
        : undefined;
  return stopBiome === biomeKey ? walkStop.selection : undefined;
}
