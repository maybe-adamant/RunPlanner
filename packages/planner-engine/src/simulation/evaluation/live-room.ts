import { isAspectSpellDropDormant } from '../traits/offers';
import {
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  type AcquisitionEntryAddress,
  type AcquisitionRoleAddress,
  createFountainRarityOutcomeAddress,
  createGorgonPhaseAddress,
  createInfernalContractPedestalAddress,
  createLevelResolutionAddress,
  createNemesisRandomEventAddress,
  createShopOfferAddress,
  createTraitOfferAddress,
  createRewardWheelAddress,
  createOccurrenceAddress,
  createRoomActionAddress,
  createRoomFeatureAddress,
  createPostbossKeepsakeSelectionAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type RewardWheelAddress,
  type RoomActionAddress,
  type SemanticAddress,
} from '../../authored-project/addresses';
import {
  authoredAcquisitionSources,
  type AuthoredAcquisitionSource,
} from '../../authored-project/acquisition/acquisition-sources';
import {
  acquisitionSiteFromStorageKey,
  acquisitionSiteStorageKey,
  artificerReplacementEntryAddress,
  artificerReplacementOffers,
  parseArtificerReplacementEntryKey,
} from '../../authored-project/acquisition/artificer';
import {
  applyProjectCommand,
  positionedCommandInsertionIndexes,
  rerollInsertionIndexes,
  type RerollInsertionCommand,
} from '../../authored-project/commands/dispatch';
import type {
  DerivedPickupPlacementCommand,
  ProjectCommand,
} from '../../authored-project/commands/types';
import {
  positionedCommandReference,
  type PositionedCommand,
} from '../../authored-project/commands/chosen-index';
import {
  featureRerollIdsInUse,
  rerollActionKind,
  stygianWellGenerationItemKey,
} from '../../authored-project/feature-rolls';
import type {
  AcquisitionDisposition,
  AuthoredRewardState,
  ProjectDocument,
  RoomActionReference,
  RoomOccurrence,
} from '../../authored-project/model';
import {
  nextRerollId,
  rerollAppendIndex,
  type RerollSurface,
} from '../../authored-project/rerolls';
import { rerollActionKey, roomActionKey } from '../../authored-project/room-actions/key';
import { objectActionBounds } from '../../authored-project/room-actions/domain';
import {
  requiredObjectDeadline,
  waitsForRequiredObjects,
} from '../../authored-project/room-actions/required-object-gate';
import { composeStartingReward } from '../../authored-project/room-state/starting-reward';
import {
  HERMES_SHRINE_DELIVERY_PRODUCER_KEY,
  HERMES_SHRINE_DELIVERY_SITE_KEY,
  hermesShrineDeliverySourceAddress,
  offerFor,
  parseHermesShrineDeliveryEntryKey,
} from '../../authored-project/hermes-shrine-delivery';
import {
  INFERNAL_CONTRACT_ENTRY_KEY,
  INFERNAL_CONTRACT_PEDESTAL_SITE_KEY,
} from '../../authored-project/infernal-contract-pedestal';
import {
  ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY,
  TRAVEL_DEAL_REFILL_ENTRY_KEY,
} from '../../authored-project/shop';
import type { Catalog } from '../../catalog-schema';
import type { ResolvedRewardOffer } from '../../reward-kernel/model';
import { locallyValidRewardOffers, sameRewardOffer } from '../../reward-kernel';
import {
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  parseSeaStarDuplicateSiteKey,
  seaStarDuplicateSiteKey,
  seaStarDuplicateUsesFreshObject,
} from '../../authored-project/acquisition/sea-star';
import { createPreparedProjectCandidateSession } from '../candidates/session';
import { settleProjectEdits } from '../edit-sequence';
import type { RewardOfferExclusionReason } from '../rewards/offer-exclusions';
import type { RerollSurfaceTarget } from '../rewards/model';
import { simulateProjectAssembly } from './project';
import type { CanonicalAuthoredRoom } from '../materialization';
import {
  authoredPickupProperties,
  placedPickupProperties,
  storeSpawnPickupProperties,
} from '../../authored-project/acquisition/pickup-properties';
import {
  canonicalArtificerSource,
  canonicalPickupProperties,
} from '../rewards/biome/reward-sources';
import {
  asUnplacedWhenReplaced,
  type RoomActionBounds,
  type RoomActionParticipation,
  type RoomActionRoster,
  type RoomActionRow,
} from '../room-actions';
import { timedPickupReference, type UnsettledPickupSource } from '../rewards/acquisition/artifacts';
import { roomActionOrderFirst } from '../model';
import { activeRoomActionRoster, authoredRoom, roomWalk, type RoomWalk } from './evaluated-room';
import { roomActionVerb, type ActionVerb } from './action-phrases';
import type { ProjectEvaluationAssembly } from './evaluation-products';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  placementAcquisitionConversionForProjectEvaluationAssembly,
  purgingPoolCandidateForProjectEvaluationAssembly,
  rerollPointForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
  stygianWellCandidateForProjectEvaluationAssembly,
} from './project-evaluation-assembly';
import {
  rerollSpendAllowanceForProjectEvaluationAssembly,
  rerollSurfaceForProjectEvaluationAssembly,
} from './reroll-authoring';
import {
  rewardOutcome,
  spawnedLootForProjectEvaluationAssembly,
  type PickupOutcomeChoice,
  type SpawnCause,
  type SpawnedLootItem,
  type SpawnedLootReward,
  type SpawnedLootSource,
} from './spawned-loot';

/** The room objects a player acts on, as the engine classifies each action today. */
export type LiveObjectKind =
  | 'worldShop'
  | 'contractPedestal'
  | 'hermesShrine'
  | 'stygianWell'
  | 'purgingPool'
  | 'fountain'
  | 'keepsakeRack'
  | 'eris'
  /** An encounter's required NPC contact (Nemesis, Narcissus, Echo, a field NPC). */
  | 'encounterContact'
  | 'gorgon'
  /** A Fields cage's completion. */
  | 'fieldsCage'
  /** A Ship wheel's choice and its offers' rerolls. */
  | 'rewardWheel'
  | 'challengeSwitch'
  | 'lockedDoors'
  /** Door and cage reroll presses. */
  | 'doorRerolls';

/**
 * The picker a verb needs, each a step of the verb's one edit. `before`: the
 * picker supplies the verb's commands, which are then absent; the indices a
 * command accepts do not depend on the value chosen. `staged`: the verb's
 * commands apply as is and the picker reads its result where they leave it.
 */
export type LiveVerbChoice =
  /**
   * Which of a Ship wheel's offers its choice takes: each offer, in side
   * order, with the commands that place the choice with that offer picked.
   */
  | {
      readonly picker: 'rewardWheelPick';
      readonly timing: 'before';
      readonly wheel: RewardWheelAddress;
      readonly values: readonly LiveWheelPick[];
    }
  /**
   * A press's target, from the reroll surface. Choosing one places the press
   * at `index` with its result unset, which its row's `rerollResult` picker
   * then opens on.
   */
  | {
      readonly picker: 'rerollPress';
      readonly timing: 'before';
      readonly surface: RerollSurface;
      /** The action index the press takes: this gap. */
      readonly index: number;
      /** The surface's targets as a press here may name them. */
      readonly targets: readonly LiveRerollTarget[];
      /** Where the press's result is then read: its own row, once staged. */
      readonly result?: LiveStagedChoice;
    }
  | LiveStagedChoice
  /** Taking a plain pickup with or without Sea Star's copy, each as one edit. */
  | {
      readonly picker: 'seaStar';
      readonly timing: 'before';
      readonly values: readonly LiveSeaStarPick[];
    }
  /** Transforming a pickup into each reward the Artificer's replacement may take, as one edit. */
  | {
      readonly picker: 'artificerReplacement';
      readonly timing: 'before';
      readonly values: readonly LiveArtificerPick[];
    }
  /**
   * The god a Mystery Box opens to, each with the commands taking the box that
   * way, then that god's boon offer staged.
   */
  | {
      readonly picker: 'mysterySource';
      readonly timing: 'before';
      /** The entry where the box's hidden source resolves, which each pick's source command edits. */
      readonly owner: AcquisitionEntryAddress;
      readonly values: readonly LiveMysterySourcePick[];
    };

/** One offer a wheel's choice can take. */
/**
 * One target of a press at a gap: `locked` where the press there would wait on
 * an action not before it, a locked door before its unlock (`CheckExitPreUnlock`).
 */
export interface LiveRerollTarget extends Omit<RerollSurfaceTarget, 'unavailable'> {
  readonly unavailable?: RerollSurfaceTarget['unavailable'] | 'locked';
}

export interface LiveWheelPick {
  readonly offerKey: string;
  /** Its 1-based place among the wheel's offers. */
  readonly pickedOfferIndex: number;
  /** The reward it offers; absent while it is not chosen. */
  readonly offer?: ResolvedRewardOffer;
  readonly commands: readonly ProjectCommand[];
}

/**
 * The pickers whose options are read on a staged edit, as on a placed row: a
 * pickup's, purchase's or contact's trait offer (a boon, the Gorgon's Athena),
 * a Pom's level, an Anvil of Fates result, a Path of Stars screen, the Phial's
 * target at the fountain, a press's drawn reward, a Nemesis event, and a row's
 * own result.
 */
export type LiveStagedPicker =
  | 'traitOffer'
  | 'levelResolution'
  | 'anvilResult'
  | 'hexActivation'
  | 'fountainRarity'
  | 'rerollResult'
  | 'nemesisEvent'
  /** The list a Well or Pool reroll restocks, pinned slot by slot. */
  | 'stygianWellRoll'
  | 'purgingPoolRoll'
  /** The item a Fateful Twist rolls as its purchase settles. */
  | 'stygianWellTwist'
  /** How a pressed challenge switch's fight ends. */
  | 'challengeSwitchOutcome'
  /** The keepsake the rack swaps in, with its equip result; by default the held one stays. */
  | 'keepsake'
  /** The fight a locked door's press starts, customized or, by default, as drawn. */
  | 'unlockExitFight';

/**
 * A result read where the verb's own edit leaves it. The verb's commands are
 * settled as one edit and not published (none for a row standing there); the
 * picker reads its options at `owner` on that staged assembly as it does on a
 * placed row, and the verb is taken by settling its commands with the
 * picker's own command as one edit. Discarding the staged edit leaves nothing.
 */
export interface LiveStagedChoice {
  readonly picker: LiveStagedPicker;
  readonly timing: 'staged';
  readonly owner: SemanticAddress;
  /**
   * The verb's own edit settles a value the picker shows as its default, which
   * taking the verb as is keeps; without one the picker asks.
   */
  readonly defaulted?: true;
}

/** Whether Sea Star copies the pickup, with the commands taking it that way. */
export interface LiveSeaStarPick {
  readonly procced: boolean;
  /** The standing row's own result, which its pick keeps. */
  readonly current?: true;
  readonly commands: readonly ProjectCommand[];
  /** The pickup's own outcome (a Pom's level), read where the pick's commands leave it. */
  readonly result?: LiveStagedChoice;
}

/** One reward the Artificer's replacement takes, with the commands transforming into it. */
export interface LiveArtificerPick {
  readonly offer: ResolvedRewardOffer;
  /** The replacement's authored reward, which its pick keeps with no reward command. */
  readonly current?: true;
  /** Whether the replacement can take it where the transform settles; absent while unreached. */
  readonly supported?: boolean;
  /** Why it cannot, when unsupported and explained. */
  readonly exclusions?: readonly RewardOfferExclusionReason[];
  readonly commands: readonly ProjectCommand[];
}

/** One god a Mystery Box opens to, with the commands taking the box that way. */
export interface LiveMysterySourcePick {
  /** The box with its hidden source set to the god. */
  readonly offer: ResolvedRewardOffer;
  /** The box's authored god, which its pick keeps with no source command. */
  readonly current?: true;
  /** Whether the box can open to it where the verb's edit leaves it; absent while unreached. */
  readonly supported?: boolean;
  /** Why it cannot, when unsupported and explained. */
  readonly exclusions?: readonly RewardOfferExclusionReason[];
  readonly commands: readonly ProjectCommand[];
  /** The god's boon offer, read where the pick's commands leave it. */
  readonly result: LiveStagedChoice;
}

/** One interaction available on an item at a gap. */
export interface LiveVerb {
  /** What the player does, in the action vocabulary. */
  readonly verb: ActionVerb;
  readonly participation: RoomActionParticipation;
  /** For a required verb: the last gap at which its window and dependencies let it stand. */
  readonly deadline?: number;
  /**
   * The row it stands as or places; absent for a new door, cage or wheel
   * reroll press, whose target the picker chooses.
   */
  readonly reference?: RoomActionReference;
  /** For a new door, cage or wheel reroll press: the reroll id its row takes. */
  readonly rerollId?: string;
  /** The conversion's acquisition role, for a verb that sets one. */
  readonly acquisition?: AcquisitionRoleAddress;
  /** The row standing at this gap performs this verb: nothing to do. */
  readonly standing?: true;
  /**
   * Performs it at this gap, in order, as one edit: a new row's placement, a
   * later row's move here, or a conversion. Empty while standing; absent when
   * the picker supplies them.
   */
  readonly commands?: readonly ProjectCommand[];
  /** A required action's default restore position. */
  readonly canonical?: true;
  readonly choice?: LiveVerbChoice;
  /** A reroll press's or a Well or Pool reroll's cost and the run's rerolls held where it would stand. */
  readonly rerollSpend?: { readonly cost: number; readonly held: number };
  /** The rerolls held cannot pay its cost: shown, never taken. */
  readonly unaffordable?: true;
}

/** Loot spawned and not yet collected at the gap. */
export interface LivePickup {
  readonly kind: 'pickup';
  /** The reward owner the collect action acquires. */
  readonly owner: SemanticAddress;
  /** The one acquisition role collecting it takes; absent where the room holds no single one. */
  readonly acquisition?: AcquisitionRoleAddress;
  readonly reference: RoomActionReference;
  readonly source: SpawnedLootSource;
  readonly reward?: SpawnedLootReward;
  readonly participation: RoomActionParticipation;
  /** One of required pickups the room takes exactly one of: the owner picks which. */
  readonly choiceGroup?: string;
  /**
   * Its collect row is ranked: the plan takes it at that row, after which it
   * is no longer live. An optional pickup without one is left in the room
   * unless a later edit places it.
   */
  readonly placed?: true;
  /** For a required pickup: the last gap at which it has a legal action. */
  readonly deadline?: number;
  /**
   * For an unplaced derived pickup (a due delivery, a matured clocked drop,
   * Echo's Gold duplicate): the last index its placement command accepts.
   */
  readonly lastIndex?: number;
  /** Where it spawned: the gap, and its spawn moment's key or the action whose settlement spawned it. */
  readonly spawn: {
    readonly gap: number;
    readonly moment?: string;
    readonly sourceAction?: RoomActionAddress;
  };
  /** The unlock that frees it, while it is still locked at this gap. */
  readonly lockedUntil?: string;
  readonly verbs: readonly LiveVerb[];
}

/** An object usable at the gap, with each interaction it allows there. */
export interface LiveObject {
  readonly kind: 'object';
  readonly object: LiveObjectKind;
  /** The room for a room's own object; the phase, its Gorgon or the wheel otherwise. */
  readonly owner: SemanticAddress;
  /**
   * Its rows' and purchases' verbs, then the ones whose row a picker creates
   * or the engine allocates (a reroll press, a Well or Pool reroll); each
   * stocked Pool slot's sale is a roster row.
   */
  readonly verbs: readonly LiveVerb[];
}

export type LiveItem = LivePickup | LiveObject;

/** What is live between two rows of the room's action order. */
export interface LiveGap {
  /** The action index a new action placed here takes. */
  readonly index: number;
  /**
   * The lifecycle Timeline entries the gap spans: from the entry after the row
   * before it through the entry before the row after it (half-open).
   */
  readonly entries: { readonly from: number; readonly to: number };
  readonly items: readonly LiveItem[];
}

/**
 * What lets the room progress at the frontier, once nothing else required
 * is live there: leaving through its doors, or choosing the next Ship wheel,
 * whose verb stands on that wheel. Leaving is the exit decision, not a row.
 */
export type LiveProgression =
  | { readonly kind: 'leaveRoom' }
  | { readonly kind: 'chooseWheel'; readonly wheel: RewardWheelAddress };

export interface LiveRoom {
  readonly owner: OccurrenceAddress;
  /** The gap the walk stands at: the next action goes here. */
  readonly frontier: number;
  /** Every gap through the frontier, in order. */
  readonly gaps: readonly LiveGap[];
  /** What lets the room progress at the frontier once nothing else required is live there. */
  readonly progression?: LiveProgression;
  /** The optional pickups still loose when the room is left, once the walk passes the room. */
  readonly leftBehind?: readonly LivePickup[];
  /**
   * The walk stopped in the room before passing its frontier. `placement`: at
   * a required item left unplaced at its deadline, which the frontier's items
   * answer. `answered`: before a placed row that must wait on required actions
   * not placed yet, each placeable at the frontier, whose placement answers it;
   * `by` names their room action keys, as the walk's stop does, and `waiting`
   * the rows whose findings the walk stopped on, which those actions answer.
   * `stop`: at any other block, which no frontier item answers. Absent once
   * the walk passed it.
   */
  readonly blocked?: LiveRoomBlock;
}

export type LiveRoomBlock =
  | { readonly kind: 'placement' }
  | {
      readonly kind: 'answered';
      readonly by: readonly string[];
      readonly waiting: readonly {
        readonly row: RoomActionAddress;
        /** The room action key of the action in `by` the row waits on. */
        readonly on: string;
      }[];
    }
  | { readonly kind: 'stop' };

/**
 * `interactions`: every verb, with a standing row's conversions and the
 * object verbs a picker creates. `placements`: only the verb each row,
 * placement or purchase performs, for a consumer that places what a room
 * requires and never pays for conversions or pickers.
 */
export type LiveRoomDetail = 'interactions' | 'placements';

function frozen<T>(value: T): T {
  return Object.freeze(value);
}

/** The object a row acts on; undefined for a pickup. */
function objectOf(
  occurrence: OccurrenceAddress,
  row: Pick<RoomActionRow, 'reference' | 'sourceFamily'>,
): { readonly object: LiveObjectKind; readonly owner: SemanticAddress } | undefined {
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  const reference = row.reference;
  const phase = (phaseKey: string) =>
    createEncounterPhaseAddress(
      biome,
      { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
      phaseKey,
    );
  const own = (object: LiveObjectKind) => frozen({ object, owner: occurrence });
  switch (reference.kind) {
    case 'collectRequiredReward':
    case 'interactIncomingReward':
    case 'interactLocalReward':
    case 'interactWheelReward':
      return undefined;
    case 'interactAcquisitionEntry':
      // A Travel Deal refill is a purchase, not spawned loot.
      return row.sourceFamily?.kind === 'shopTravelDealRefill' ? own('worldShop') : undefined;
    case 'interactShopOffer':
      return own('worldShop');
    case 'interactInfernalContractPedestal':
      return frozen({
        object: 'contractPedestal' as const,
        owner: createInfernalContractPedestalAddress(biome, occurrence.occurrenceId),
      });
    case 'purchaseHermesShrineOffer':
    case 'rushHermesShrineOffer':
      return own('hermesShrine');
    case 'purchaseStygianWellOffer':
    case 'rerollStygianWell':
      return own('stygianWell');
    case 'sellPurgingPoolTrait':
    case 'rerollPurgingPool':
      return own('purgingPool');
    case 'useFountain':
      return own('fountain');
    case 'interactKeepsakeRack':
      return own('keepsakeRack');
    case 'interactEris':
      return own('eris');
    case 'interactChallengeSwitch':
      return own('challengeSwitch');
    case 'unlockExit':
      return own('lockedDoors');
    case 'reroll':
      return reference.target.kind === 'wheelOffer'
        ? frozen({
            object: 'rewardWheel' as const,
            owner: createRewardWheelAddress(
              biome,
              occurrence.occurrenceId,
              reference.target.wheelKey,
            ),
          })
        : own('doorRerolls');
    case 'chooseRewardWheel':
      return frozen({
        object: 'rewardWheel' as const,
        owner: createRewardWheelAddress(biome, occurrence.occurrenceId, reference.wheelKey),
      });
    case 'interactEncounter':
      return frozen({ object: 'encounterContact' as const, owner: phase(reference.phaseKey) });
    case 'interactGorgon':
      return frozen({
        object: 'gorgon' as const,
        owner: createGorgonPhaseAddress(phase(reference.phaseKey)),
      });
    case 'completeFieldsCage':
      return frozen({ object: 'fieldsCage' as const, owner: phase(reference.phaseKey) });
  }
}

/** A new purchase an object offers, not yet a row: the command and every index it may take. */
interface ObjectPurchase {
  readonly object: LiveObjectKind;
  readonly owner: SemanticAddress;
  readonly reference: RoomActionReference;
  readonly command: ProjectCommand;
  readonly indexes: ReadonlySet<number>;
}

/**
 * The purchases a room's objects offer that are not yet rows: a World Shop's
 * unbought items and stocked Travel Deal item, a Shrine's unbought items to
 * buy, its stocked refill and bought ones to rush, the items a Well shows
 * now, and an uncollected Pedestal, which only appends. The item Travel Deal
 * restocks is no step of the purchase: the game draws it once the bought item
 * resolves, so it is its own decision.
 */
function objectPurchases(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  room: CanonicalAuthoredRoom,
  occurrence: OccurrenceAddress,
  orderLength: number,
): readonly ObjectPurchase[] {
  const document = assembly.project;
  const purchases: ObjectPurchase[] = [];
  const positioned = (
    object: LiveObjectKind,
    command: PositionedCommand,
    probe: PositionedCommand = command,
  ) => {
    const indexes = positionedCommandInsertionIndexes(document, catalog, probe);
    if (indexes.length === 0) return;
    purchases.push(
      frozen({
        object,
        owner: occurrence,
        reference: positionedCommandReference(command),
        command,
        indexes: new Set(indexes),
      }),
    );
  };
  const interactions = roomObjectInteractionsForProjectEvaluationAssembly(assembly, occurrence);
  const shop = interactions?.worldShop;
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  for (const offer of shop?.offers ?? []) positioned('worldShop', offer.command);
  // A blank item stops the walk at the purchase that restocks it, so only a stocked one is bought.
  const refill = shop?.travelDealRefill;
  if (refill !== undefined && refill.rewardType !== null) positioned('worldShop', refill.command);
  const shrine = interactions?.hermesShrine;
  for (const offer of [
    ...(shrine?.offers ?? []),
    ...(shrine?.travelDealRefill === undefined ? [] : [shrine.travelDealRefill]),
  ])
    if (offer.rewardType !== null) positioned('hermesShrine', offer.buy);
  // A bought item's rush, wherever its rush row may enter; an initial item's may refill.
  for (const { rush } of shrine?.rushes ?? [])
    positioned('hermesShrine', {
      kind: rush.kind,
      occurrence: rush.occurrence,
      generationKey: rush.generationKey,
      rushed: rush.rushed,
    });
  const pedestal = interactions?.championItem?.collect;
  if (pedestal !== undefined && 'command' in pedestal)
    purchases.push(
      frozen({
        object: 'contractPedestal' as const,
        owner: createInfernalContractPedestalAddress(biome, occurrence.occurrenceId),
        reference: frozen({ kind: 'interactInfernalContractPedestal' as const }),
        command: pedestal.command,
        // Collecting appends where the room's actions end.
        indexes: new Set([orderLength]),
      }),
    );
  // The Well sells only what it shows where the room's reached actions end.
  const well = stygianWellCandidateForProjectEvaluationAssembly(assembly, occurrence)?.interaction;
  for (const { offer } of well?.stock ?? [])
    if (offer !== null)
      positioned('stygianWell', {
        kind: 'SetStygianWellPurchase',
        occurrence,
        generationKey: offer.generationKey,
        purchased: true,
      });
  return frozen(purchases);
}

/** The authored occurrence an address names in the plan. */
export function authoredOccurrence(
  document: ProjectDocument,
  occurrence: OccurrenceAddress,
): RoomOccurrence | undefined {
  return document.route.biomes
    .find((biome) => biome.biomeKey === occurrence.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrence.occurrenceId);
}

/** The run's starting reward, which the route's first room acquires instead of its own. */
function routeStartIncoming(
  document: ProjectDocument,
  occurrence: OccurrenceAddress,
  authored: RoomOccurrence,
): AuthoredRewardState | undefined {
  const first = document.route.biomes[0];
  if (
    first?.biomeKey !== occurrence.biomeKey ||
    first.topology?.startOccurrenceId !== occurrence.occurrenceId
  )
    return undefined;
  return (
    composeStartingReward(
      document.route.loadout.startingReward,
      authored.startingRewardAcquisition,
    ) ?? undefined
  );
}

/** The verb taking an acquisition with each disposition; a normal one is the row's own verb. */
const DISPOSITION_VERBS: readonly (readonly [AcquisitionDisposition['kind'], ActionVerb | null])[] =
  [
    ['normal', null],
    ['timePiece', 'goldify'],
    ['artificer', 'transform'],
  ];

/**
 * The ways a standing row's one acquisition role can be taken, from the
 * capability the walk captured at that row's contact: the row's own verb
 * (picking it up, buying it), and goldifying or transforming it where the
 * reached state supports that conversion, which a paid item never does, or
 * the row already converts. Each other way replaces the row's verb in place,
 * keeping the row. Undefined when the row acquires no single role the walk
 * reached: its conversions are then unknown. `settled`: Sea Star's copy of a
 * plain pickup and the Artificer's replacement are offered as results, each
 * the whole edit, and a standing transform offers its replacement's others;
 * elsewhere they are read only where their position is asked.
 */
function standingDispositionVerbs(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  reference: RoomActionReference,
  participation: RoomActionParticipation,
  deadline: number | undefined,
  outcome: LiveVerbChoice | undefined,
  settled: boolean,
): readonly LiveVerb[] | undefined {
  const authored = authoredOccurrence(assembly.project, occurrence);
  const source =
    authored === undefined
      ? undefined
      : rowAcquisitionSource(assembly.project, occurrence, authored, reference);
  if (authored === undefined || source === undefined) return undefined;
  const acquisition = source.acquisition;
  const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(
    assembly,
    acquisition,
  );
  if (capability?.timePieceAssessment === undefined) return undefined;
  const current =
    source.reward.dispositionByAcquisitionRole[acquisition.acquisitionRole]?.kind ?? 'normal';
  return dispositionVerbs({
    reference,
    obligation: { participation, deadline },
    acquisition,
    current,
    supported: {
      normal: true,
      timePiece: capability.timePieceAssessment.supported,
      artificer: capability.artificerAssessment?.supported === true,
    },
    choice: (kind, commands) =>
      !settled
        ? undefined
        : kind === 'artificer'
          ? artificerPicks(catalog, assembly, occurrence, acquisition, commands, authored)
          : kind === 'normal'
            ? standingSeaStarPicks(
                catalog,
                assembly,
                authored,
                acquisition,
                commands,
                kind === current,
                outcome,
              )
            : undefined,
  });
}

/**
 * The one builder of an acquisition role's ways of being taken, standing or
 * placed: its own verb as its disposition stands, and each other disposition
 * the capability at its point supports, each one edit. `place` is the step
 * placing its row there, whose command every way's edit starts with; without
 * it the row stands, its own way needs nothing and each other replaces its
 * disposition in place. `choice` gives each way's picker from its commands.
 */
function dispositionVerbs({
  reference,
  obligation,
  acquisition,
  current,
  supported,
  place,
  choice: choiceOf,
}: {
  readonly reference: RoomActionReference;
  readonly obligation: Obligation;
  readonly acquisition: AcquisitionRoleAddress;
  readonly current: AcquisitionDisposition['kind'];
  readonly supported: Readonly<Record<AcquisitionDisposition['kind'], boolean>>;
  readonly place?: Extract<GapStep, { readonly kind: 'place' }>;
  readonly choice: (
    kind: AcquisitionDisposition['kind'],
    commands: readonly ProjectCommand[],
  ) => LiveVerbChoice | undefined;
}): readonly LiveVerb[] {
  const prefix: readonly ProjectCommand[] = place === undefined ? [] : [place.command];
  return frozen(
    DISPOSITION_VERBS.flatMap(([kind, verb]): LiveVerb[] => {
      const own = kind === current;
      if (!own && !supported[kind]) return [];
      const commands: readonly ProjectCommand[] = frozen(
        own
          ? prefix
          : [
              ...prefix,
              frozen({
                kind: 'ReplaceAcquisitionDisposition' as const,
                acquisition,
                value: frozen({ kind }),
              }),
            ],
      );
      const choice = choiceOf(kind, commands);
      return [
        frozen({
          verb: verb ?? roomActionVerb(reference),
          participation: obligation.participation,
          ...(obligation.deadline === undefined ? {} : { deadline: obligation.deadline }),
          reference,
          acquisition,
          ...(own && place === undefined ? { standing: true as const } : {}),
          // A result chosen before the verb supplies its commands.
          ...(choice?.timing === 'before' ? {} : { commands }),
          ...(place?.canonical === true ? { canonical: true as const } : {}),
          ...(choice === undefined ? {} : { choice }),
        }),
      ];
    }),
  );
}

/**
 * A standing row's role taken as is, with or without Sea Star's copy, where the
 * row taken as is supports the copy: judged at its contact when it is taken as
 * is, else where the edit taking it as is leaves it. A copy already observed
 * stays with its source while the row converts, and returns with it.
 */
function standingSeaStarPicks(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  authored: RoomOccurrence,
  acquisition: AcquisitionRoleAddress,
  commands: readonly ProjectCommand[],
  standing: boolean,
  /** The row's own outcome; Sea Star is offered with it only where it is staged. */
  outcome: LiveVerbChoice | undefined,
): LiveVerbChoice | undefined {
  const result = outcome === undefined ? undefined : pickupOutcome(outcome, acquisition);
  if (outcome !== undefined && result === undefined) return undefined;
  const asIs =
    commands.length === 0
      ? assembly
      : (() => {
          const staged = settleProjectEdits({
            catalog,
            before: assembly,
            commands,
            evaluate: (project, previous) => simulateProjectAssembly(catalog, project, previous),
          });
          return staged.kind === 'settled' ? staged.assembly : undefined;
        })();
  const assessment =
    asIs === undefined
      ? undefined
      : acquisitionConversionCandidateForProjectEvaluationAssembly(asIs, acquisition)
          ?.seaStarAssessment;
  const observed = observedSeaStar(authored, acquisition);
  // A copy the row no longer supports stays its current pick, taking it as is its repair.
  if (assessment?.supported !== true && !(standing && observed)) return undefined;
  return seaStarPicks({
    acquisition,
    commands,
    observed,
    standing,
    ...(result === undefined ? {} : { result }),
  });
}

/**
 * Where a pickup's own outcome is read once the edit taking it settles: the
 * address its picker's command edits, from the role it acquires. Undefined for
 * a choice that is no pickup outcome.
 */
function pickupOutcome(
  outcome: LiveVerbChoice | PickupOutcomeChoice,
  acquisition: AcquisitionRoleAddress,
): LiveStagedChoice | undefined {
  const picker = typeof outcome === 'string' ? outcome : outcome.picker;
  switch (picker) {
    case 'levelResolution':
      return frozen({
        picker: 'levelResolution' as const,
        timing: 'staged' as const,
        owner: createLevelResolutionAddress(acquisition.owner, acquisition.acquisitionRole),
      });
    case 'traitOffer':
      return frozen({
        picker: 'traitOffer' as const,
        timing: 'staged' as const,
        owner: createTraitOfferAddress(acquisition.owner, acquisition.acquisitionRole),
      });
    case 'anvilResult':
    case 'hexActivation':
      return frozen({ picker, timing: 'staged' as const, owner: acquisition });
    default:
      return undefined;
  }
}

/** Whether the room holds an observed Sea Star copy of the role, kept while its source converts. */
function observedSeaStar(authored: RoomOccurrence, acquisition: AcquisitionRoleAddress): boolean {
  return (
    authored.acquisitionSites?.[seaStarDuplicateSiteKey(acquisition)]?.pickupEntries?.[
      SEA_STAR_DUPLICATE_ENTRY_KEY
    ] !== undefined
  );
}

/** A room as a placement leaves it, with the one role the placed row takes. */
interface PlacedRow {
  readonly project: ProjectDocument;
  readonly authored: RoomOccurrence;
  readonly source: AuthoredAcquisitionSource;
}

/**
 * Where an unplaced pickup came from, as the walk settles it once placed: the
 * producer it is picked up under, its reward and its properties. A room
 * reward, cage, optional reward or wheel offer is read from the room that
 * spawned it, a producer's pickup or the Artificer's replacement from the
 * entry the room holds; any other entry (a delivery, a matured drop, Gold
 * Gold Gold's duplicate, Sea Star's copy) from the room as its placement
 * leaves it, which `placed` gives. Undefined where the walk names no producer.
 */
function unsettledPickupSource(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  room: CanonicalAuthoredRoom,
  occurrence: OccurrenceAddress,
  reference: RoomActionReference,
  placed: () => PlacedRow | undefined,
): UnsettledPickupSource | undefined {
  switch (reference.kind) {
    case 'interactIncomingReward': {
      const reward = room.incomingReward;
      return reward === undefined
        ? undefined
        : {
            offer: reward.offer,
            producerLifecycleKey: reward.producerLifecycleKey,
            properties: reward.properties,
          };
    }
    case 'interactLocalReward': {
      const reward = [...(room.localRewards ?? []), ...(room.fieldsOptionalRewards ?? [])].find(
        (candidate) =>
          candidate.groupKey === reference.groupKey && candidate.slotKey === reference.slotKey,
      );
      return reward === undefined
        ? undefined
        : {
            offer: reward.offer,
            producerLifecycleKey: reward.producerLifecycleKey,
            properties: placedPickupProperties({ kind: 'drop' }),
          };
    }
    case 'interactWheelReward': {
      const wheel = room.rewardWheels?.find(
        (candidate) => candidate.wheelKey === reference.wheelKey,
      );
      const offer = wheel?.offers.find((candidate) => candidate.picked)?.offer;
      return wheel === undefined || offer === undefined
        ? undefined
        : {
            offer,
            producerLifecycleKey: wheel.producerLifecycleKey,
            properties: placedPickupProperties({ kind: 'drop' }),
          };
    }
    case 'interactAcquisitionEntry': {
      // A producer's generated pickup, or the Artificer's replacement, which
      // spawns as a free room reward.
      const producerLifecycleKey =
        parseArtificerReplacementEntryKey(reference.entryKey) !== undefined
          ? 'RoomReward'
          : room.pickupProducers?.find((candidate) => candidate.siteKey === reference.siteKey)
              ?.producerLifecycleKey;
      const site = room.acquisitionSites[reference.siteKey];
      const entry = site?.entries[reference.entryKey];
      if (producerLifecycleKey !== undefined && site !== undefined && entry !== undefined)
        return entry === null
          ? undefined
          : {
              offer: entry.offer,
              producerLifecycleKey,
              properties: canonicalPickupProperties(
                catalog,
                room,
                createAcquisitionEntryAddress(site.address, reference.entryKey),
              ),
            };
      return placedEntrySource(catalog, assembly, room, occurrence, reference, placed());
    }
    case 'interactInfernalContractPedestal': {
      // Its roles are the pedestal producer's, as the walk binds them.
      const pedestal = room.infernalContractPedestal;
      const producerLifecycleKey =
        catalog.rooms.byKey[room.gameName]?.infernalContractReward?.producerLifecycleKey;
      return pedestal === undefined || pedestal === null || producerLifecycleKey === undefined
        ? undefined
        : {
            offer: pedestal.offer,
            producerLifecycleKey,
            properties: storeSpawnPickupProperties(),
          };
    }
    default:
      return undefined;
  }
}

/**
 * An entry no producer of the room places, read from the room as its
 * placement leaves it: a delivery under the Shrine's delivery producer, Sea
 * Star's copy under its source's (a fresh object's under the room reward's),
 * Gold Gold Gold's duplicate under its Shop's and a matured drop under the
 * producer its clock names, each with the properties its entry carries.
 */
function placedEntrySource(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  room: CanonicalAuthoredRoom,
  occurrence: OccurrenceAddress,
  reference: Extract<RoomActionReference, { readonly kind: 'interactAcquisitionEntry' }>,
  placed: PlacedRow | undefined,
): UnsettledPickupSource | undefined {
  const entry = placed?.source.acquisition.owner;
  if (placed === undefined || entry?.kind !== 'acquisitionEntry') return undefined;
  const seaStar = parseSeaStarDuplicateSiteKey(reference.siteKey);
  const parent =
    seaStar === undefined || reference.entryKey !== SEA_STAR_DUPLICATE_ENTRY_KEY
      ? undefined
      : canonicalArtificerSource(room, seaStar.sourceKey);
  const producerLifecycleKey =
    reference.siteKey === HERMES_SHRINE_DELIVERY_SITE_KEY
      ? HERMES_SHRINE_DELIVERY_PRODUCER_KEY
      : seaStar !== undefined
        ? // A paid Shop offer's copy is never settled.
          parent === undefined || parent.owner.kind === 'shopOffer'
          ? undefined
          : seaStarDuplicateUsesFreshObject(catalog, parent.reward, seaStar.acquisitionRole)
            ? 'RoomReward'
            : parent.producerLifecycleKey
        : reference.siteKey === 'roomExit' &&
            reference.entryKey === ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY
          ? room.entryState?.kind === 'shop'
            ? room.entryState.profileKey
            : undefined
          : derivedAcquisitionEntriesForProjectEvaluationAssembly(assembly, entry.site).find(
              (candidate) => semanticAddressKey(candidate.address) === semanticAddressKey(entry),
            )?.producerLifecycleKey;
  if (producerLifecycleKey === undefined) return undefined;
  return frozen({
    offer: placed.source.reward.offer,
    producerLifecycleKey,
    properties: authoredPickupProperties(
      catalog,
      createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
      placed.authored,
      room.pickupProducers ?? [],
      entry,
      routeStartIncoming(placed.project, occurrence, placed.authored),
    ),
  });
}

/** The one acquisition role a placement takes, and where the walk settles its source from. */
interface PlacedPickupSource {
  readonly source: AuthoredAcquisitionSource;
  readonly pickup: UnsettledPickupSource;
}

/**
 * The role a pickup's placement takes, as its row takes it once placed: the
 * one its row's own action names, as a standing row's does, in the room with
 * that row in its order; a derived pickup's entry exists only once its
 * placement command applies. Undefined where that names no single role.
 */
function placedPickupSource(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  room: CanonicalAuthoredRoom,
  occurrence: OccurrenceAddress,
  reference: RoomActionReference,
  command: ProjectCommand,
): PlacedPickupSource | undefined {
  let placed: PlacedRow | null | undefined;
  const placedRow = (): PlacedRow | undefined => {
    if (placed === undefined) {
      const derived = isDerivedPlacement(command);
      const project = derived
        ? applyProjectCommand(assembly.project, catalog, command)
        : assembly.project;
      const current = authoredOccurrence(project, occurrence);
      const authored =
        current === undefined || derived
          ? current
          : frozen({
              ...current,
              roomActions: frozen({ order: frozen([...current.roomActions.order, reference]) }),
            });
      const source =
        authored === undefined
          ? undefined
          : rowAcquisitionSource(project, occurrence, authored, reference);
      placed =
        authored === undefined || source === undefined
          ? null
          : frozen({ project, authored, source });
    }
    return placed ?? undefined;
  };
  const pickup = unsettledPickupSource(catalog, assembly, room, occurrence, reference, placedRow);
  const source = pickup === undefined ? undefined : placedRow()?.source;
  return source === undefined || pickup === undefined ? undefined : frozen({ source, pickup });
}

/** The one authored acquisition a row's own action takes; undefined for none or several. */
function rowAcquisitionSource(
  project: ProjectDocument,
  occurrence: OccurrenceAddress,
  authored: RoomOccurrence,
  reference: RoomActionReference,
): AuthoredAcquisitionSource | undefined {
  const key = roomActionKey(reference);
  const sources = authoredAcquisitionSources(
    createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
    authored,
    routeStartIncoming(project, occurrence, authored),
  ).filter((source) => source.action !== undefined && roomActionKey(source.action) === key);
  return sources.length === 1 ? sources[0] : undefined;
}

/**
 * The one authored acquisition a pickup's owner names: the owner itself when it
 * is a role, else the single role of the reward it holds. Undefined where the
 * room holds none or several.
 */
function pickupAcquisitionSource(
  project: ProjectDocument,
  occurrence: OccurrenceAddress,
  authored: RoomOccurrence,
  owner: SemanticAddress,
): AuthoredAcquisitionSource | undefined {
  const key = semanticAddressKey(owner);
  const sources = authoredAcquisitionSources(
    createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
    authored,
    routeStartIncoming(project, occurrence, authored),
  ).filter(
    ({ acquisition }) =>
      semanticAddressKey(acquisition) === key || semanticAddressKey(acquisition.owner) === key,
  );
  return sources.length === 1 ? sources[0] : undefined;
}

/**
 * The ways an unplaced pickup can be taken by the edit that places it at a
 * gap, a loose one's, a derived one's or a collected Pedestal's: placed as
 * its disposition stands, or placed and converted where the state its row
 * would meet there supports that conversion, which a paid item never does:
 * the state the reached row `before` it meets, else the one its row would
 * append to. The same alternatives a standing row offers from its contact,
 * each one edit. A plain pickup keeps its own outcome picker, else Sea Star's
 * copy where it applies. Undefined when its placement takes no single
 * acquisition role whose source the room or walk names. `settled`: Sea Star's
 * copy and the Artificer's replacement are offered as the results the verb
 * settles with, each its whole edit; elsewhere they are read only where their
 * position is asked.
 */
function placementDispositionVerbs(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  { source, pickup }: PlacedPickupSource,
  reference: RoomActionReference,
  obligation: Obligation,
  place: Extract<GapStep, { readonly kind: 'place' }>,
  outcome: LiveVerbChoice | undefined,
  before: string | undefined,
  settled: boolean,
): readonly LiveVerb[] | undefined {
  const authored = authoredOccurrence(assembly.project, occurrence);
  if (authored === undefined) return undefined;
  const dispositions = source.reward.dispositionByAcquisitionRole;
  const capability = placementAcquisitionConversionForProjectEvaluationAssembly(
    assembly,
    occurrence,
    source.acquisition,
    { ...pickup, dispositionByAcquisitionRole: dispositions },
    before,
  );
  if (capability === undefined) return undefined;
  const current = dispositions[source.acquisition.acquisitionRole]?.kind ?? 'normal';
  // Sea Star copies only a pickup taken as is: judged as the placed normal row is.
  const normalSeaStar =
    current === 'normal'
      ? capability.seaStarAssessment
      : placementAcquisitionConversionForProjectEvaluationAssembly(
          assembly,
          occurrence,
          source.acquisition,
          {
            ...pickup,
            dispositionByAcquisitionRole: frozen({
              ...dispositions,
              [source.acquisition.acquisitionRole]: frozen({ kind: 'normal' as const }),
            }),
          },
          before,
        )?.seaStarAssessment;
  const acquisition = source.acquisition;
  // A pickup with its own outcome (a Pom) offers the copy with that outcome staged.
  const result = outcome === undefined ? undefined : pickupOutcome(outcome, acquisition);
  const seaStar =
    (outcome === undefined || result !== undefined) && normalSeaStar?.supported === true;
  return dispositionVerbs({
    reference,
    obligation,
    acquisition,
    current,
    supported: {
      normal: true,
      timePiece: capability.timePieceAssessment.supported,
      artificer: capability.artificerAssessment.supported,
    },
    place,
    choice: (kind, commands) =>
      kind === 'artificer'
        ? settled
          ? artificerPicks(catalog, assembly, occurrence, acquisition, commands, authored)
          : undefined
        : kind === 'normal'
          ? seaStar && settled
            ? seaStarPicks({
                acquisition,
                commands,
                observed: observedSeaStar(authored, acquisition),
                standing: false,
                ...(result === undefined ? {} : { result }),
              })
            : outcome
          : undefined,
  });
}

/** Taking a plain pickup as is, or with Sea Star's copy, each as the whole edit. */
function seaStarPicks({
  acquisition,
  commands,
  observed,
  result,
  standing,
}: {
  readonly acquisition: AcquisitionRoleAddress;
  /** The rest of the edit taking it as is. */
  readonly commands: readonly ProjectCommand[];
  /** The room already holds an observed copy, which taking it as is keeps or brings back. */
  readonly observed: boolean;
  /** The row stands taken as is, so its observed result is current. */
  readonly standing: boolean;
  readonly result?: LiveStagedChoice;
}): LiveVerbChoice {
  const pick = (procced: boolean) =>
    frozen({
      procced,
      ...(standing && observed === procced ? { current: true as const } : {}),
      ...(result === undefined ? {} : { result }),
      commands: frozen(
        observed === procced
          ? commands
          : [...commands, frozen({ kind: 'ReplaceSeaStarResult' as const, acquisition, procced })],
      ),
    });
  return frozen({
    picker: 'seaStar' as const,
    timing: 'before' as const,
    values: frozen([pick(false), pick(true)]),
  });
}

/**
 * Transforming a pickup into each reward its replacement may take: the
 * conversion, then the replacement entry it opens set to that reward. Each
 * reward's verdict is the replacement's own: the conversion is settled without
 * its reward, and the reward producer it leaves at the transform judges each
 * offer, as it judges the committed row's.
 */
function artificerPicks(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  acquisition: AcquisitionRoleAddress,
  commands: readonly ProjectCommand[],
  /** The room as authored, holding the replacement's reward kept while the source converts. */
  authored: RoomOccurrence,
): LiveVerbChoice {
  const entry = artificerReplacementEntryAddress(
    occurrence,
    acquisition.owner,
    acquisition.acquisitionRole,
  );
  // A replacement's reward stays authored while its source is taken another way.
  const held =
    authored.acquisitionSites?.[acquisitionSiteStorageKey(entry.site)]?.pickupEntries?.[
      entry.entryKey
    ]?.offer;
  const staged = settleProjectEdits({
    catalog,
    before: assembly,
    commands,
    evaluate: (project, previous) => simulateProjectAssembly(catalog, project, previous),
  });
  const candidates =
    staged.kind === 'settled'
      ? createPreparedProjectCandidateSession(catalog, staged.assembly)
      : undefined;
  return frozen({
    picker: 'artificerReplacement' as const,
    timing: 'before' as const,
    values: frozen(
      artificerReplacementOffers(catalog).map((offer) => {
        const verdict = candidates?.evaluate({
          kind: 'acquisitionEntryOffer',
          entry,
          value: offer,
        });
        const result = verdict?.kind === 'acquisitionEntryOffer' ? verdict.result : undefined;
        const current = held !== undefined && sameRewardOffer(held, offer);
        return frozen({
          offer,
          ...(current ? { current: true as const } : {}),
          ...(result === undefined ? {} : { supported: result.supported }),
          ...(result?.exclusions === undefined ? {} : { exclusions: result.exclusions }),
          commands: frozen(
            current
              ? commands
              : [
                  ...commands,
                  frozen({ kind: 'ReplaceAcquisitionEntryOffer' as const, entry, value: offer }),
                ],
          ),
        });
      }),
    ),
  });
}

/** The role whose source a reward resolves only when acquired (a Mystery Box's hidden source). */
function hiddenSourceRole(catalog: Catalog, offer: ResolvedRewardOffer): string | undefined {
  const resolution = catalog.rewards.rewardTypes.byKey[offer.rewardType]?.sourceResolution;
  return resolution?.kind === 'acquisitionRole' ? resolution.role : undefined;
}

/**
 * The acquisition entry a row takes, where a Mystery Box it opens resolves:
 * a bought World Shop item's or the collected Contract pedestal's, else the
 * entry the row collects.
 */
function takenEntry(
  occurrence: OccurrenceAddress,
  reference: RoomActionReference,
): AcquisitionEntryAddress | undefined {
  switch (reference.kind) {
    case 'interactShopOffer':
      return createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(occurrence, 'roomExit'),
        reference.offerKey,
      );
    case 'interactInfernalContractPedestal':
      return createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(occurrence, INFERNAL_CONTRACT_PEDESTAL_SITE_KEY),
        INFERNAL_CONTRACT_ENTRY_KEY,
      );
    case 'interactAcquisitionEntry': {
      const site = acquisitionSiteFromStorageKey(occurrence, reference.siteKey);
      return site === undefined
        ? undefined
        : createAcquisitionEntryAddress(site, reference.entryKey);
    }
    default:
      return undefined;
  }
}

/**
 * Taking a Mystery Box at each god it may open to: the verb's edit, then the
 * entry where the box resolves set to that god, whose boon offer is staged
 * next. Each god's verdict is the entry's own, judged where the verb's edit
 * leaves it, as the committed row's is. Undefined where that edit leaves no
 * such entry.
 */
function mysterySourcePicks(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  reference: RoomActionReference,
  /** The box the row takes, with no source while it is not opened. */
  box: ResolvedRewardOffer,
  role: string,
  commands: readonly ProjectCommand[],
): LiveVerbChoice | undefined {
  const entry = takenEntry(occurrence, reference);
  if (entry === undefined) return undefined;
  const settled =
    commands.length === 0
      ? undefined
      : settleProjectEdits({
          catalog,
          before: assembly,
          commands,
          evaluate: (project, previous) => simulateProjectAssembly(catalog, project, previous),
        });
  const stage =
    settled === undefined ? assembly : settled.kind === 'settled' ? settled.assembly : undefined;
  const entries = (stage === undefined ? undefined : authoredOccurrence(stage.project, occurrence))
    ?.acquisitionSites?.[acquisitionSiteStorageKey(entry.site)]?.pickupEntries;
  if (stage === undefined || entries === undefined || !Object.hasOwn(entries, entry.entryKey))
    return undefined;
  const authored = entries[entry.entryKey]?.offer;
  // An entry holding another reward (a box the walk replaced) is no Mystery Box to open.
  if (authored !== undefined && authored.rewardType !== box.rewardType) return undefined;
  const held = authored?.payload === undefined ? undefined : authored;
  const candidates = createPreparedProjectCandidateSession(catalog, stage);
  const result = frozen({
    picker: 'traitOffer' as const,
    timing: 'staged' as const,
    owner: createTraitOfferAddress(entry, role),
  });
  return frozen({
    picker: 'mysterySource' as const,
    timing: 'before' as const,
    owner: entry,
    values: frozen(
      locallyValidRewardOffers(catalog.rewards, box.rewardType).map((offer) => {
        const verdict = candidates.evaluate({ kind: 'acquisitionEntryOffer', entry, value: offer });
        const judged = verdict.kind === 'acquisitionEntryOffer' ? verdict.result : undefined;
        const current = held !== undefined && sameRewardOffer(held, offer);
        return frozen({
          offer,
          ...(current ? { current: true as const } : {}),
          ...(judged === undefined ? {} : { supported: judged.supported }),
          ...(judged?.exclusions === undefined ? {} : { exclusions: judged.exclusions }),
          commands: frozen(
            current
              ? commands
              : [
                  ...commands,
                  frozen({ kind: 'ReplaceAcquisitionEntryOffer' as const, entry, value: offer }),
                ],
          ),
          result,
        });
      }),
    ),
  });
}

/** A result read on the staged edit at the address its picker edits. */
const stagedAt = (picker: LiveStagedPicker, owner: SemanticAddress): LiveStagedChoice =>
  frozen({ picker, timing: 'staged' as const, owner });

/** A row's own address in its room. */
function rowAddress(occurrence: OccurrenceAddress, reference: RoomActionReference) {
  return createRoomActionAddress(
    createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
    occurrence.occurrenceId,
    roomActionKey(reference),
  );
}

/** The results a row settles itself, read at the row, each with a default. */
type RowResultPicker = Extract<
  LiveStagedPicker,
  'stygianWellRoll' | 'purgingPoolRoll' | 'stygianWellTwist' | 'keepsake' | 'unlockExitFight'
>;

/**
 * A row's own result, read on the edit placing the row (or as it stands) at
 * the address its picker edits, with the value that edit settles as its
 * default: a Well's or Pool's rerolled list stocked as its reroll first
 * settles, a Fateful Twist's item, the rack's keepsake, a locked door's fight.
 */
function rowResult(picker: RowResultPicker, owner: SemanticAddress): LiveStagedChoice {
  return frozen({ picker, timing: 'staged' as const, owner, defaulted: true as const });
}

/**
 * The result a row of this kind settles, staged at the address its picker
 * edits: a bought item's pickup outcome, the rack's keepsake, a rerolled list,
 * a contact's trait offer or Nemesis event, a Fateful Twist's result, the
 * Phial's target, a switch's outcome, a locked door's fight or a press's drawn
 * reward.
 */
function rowChoice(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  room: CanonicalAuthoredRoom,
  occurrence: OccurrenceAddress,
  reference: RoomActionReference,
): LiveVerbChoice | undefined {
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  const phase = (phaseKey: string) =>
    createEncounterPhaseAddress(
      biome,
      { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
      phaseKey,
    );
  switch (reference.kind) {
    case 'interactShopOffer': {
      // A bought item settles what its pickup opens, as a picked-up one does.
      const outcome = rewardOutcome(
        catalog,
        room.entryState?.kind === 'shop'
          ? room.entryState.offers.find((offer) => offer.offerKey === reference.offerKey)
          : undefined,
        undefined,
        isAspectSpellDropDormant(catalog, assembly.project.route.loadout.aspectKey),
      );
      const authored = authoredOccurrence(assembly.project, occurrence);
      const role =
        outcome === undefined || authored === undefined
          ? undefined
          : pickupAcquisitionSource(
              assembly.project,
              occurrence,
              authored,
              createShopOfferAddress(biome, occurrence.occurrenceId, reference.offerKey),
            )?.acquisition;
      return outcome === undefined || role === undefined ? undefined : pickupOutcome(outcome, role);
    }
    case 'interactKeepsakeRack':
      return rowResult('keepsake', createPostbossKeepsakeSelectionAddress(occurrence));
    case 'rerollStygianWell':
      return rowResult('stygianWellRoll', rowAddress(occurrence, reference));
    case 'rerollPurgingPool':
      return rowResult('purgingPoolRoll', rowAddress(occurrence, reference));
    case 'interactGorgon':
      return stagedAt(
        'traitOffer',
        createTraitOfferAddress(
          createGorgonPhaseAddress(phase(reference.phaseKey)),
          'gorgonAthena',
        ),
      );
    case 'interactEncounter': {
      const status = encounterPhaseSequenceStatusForProjectEvaluationAssembly(
        assembly,
        phase(reference.phaseKey),
      );
      const definition =
        status?.kind === 'active' && status.encounterDefinitionKey !== undefined
          ? catalog.encounterDefinitions.byKey[status.encounterDefinitionKey]
          : undefined;
      // A contact's screen is addressed by its phase's bound selection role.
      if (definition?.nemesisRandomEvent !== undefined)
        return stagedAt('nemesisEvent', createNemesisRandomEventAddress(phase(reference.phaseKey)));
      return definition?.traitOfferProducer === undefined
        ? undefined
        : stagedAt('traitOffer', createTraitOfferAddress(phase(reference.phaseKey), 'selection'));
    }
    case 'purchaseStygianWellOffer': {
      const authored = authoredOccurrence(assembly.project, occurrence);
      const itemKey =
        authored === undefined
          ? undefined
          : stygianWellGenerationItemKey(authored, reference.generationKey);
      // A Fateful Twist rolls its item as its purchase settles.
      const grant = catalog.rewards.shops.byKey.RoomShop?.groups.values
        .flatMap((group) => group.options.values)
        .find((option) => option.key === itemKey)?.stygianWell?.grant;
      return grant?.kind === 'twist'
        ? rowResult(
            'stygianWellTwist',
            createRoomFeatureAddress(occurrence, {
              kind: 'stygianWellTwist',
              generationKey: reference.generationKey,
            }),
          )
        : undefined;
    }
    case 'useFountain':
      return stagedAt(
        'fountainRarity',
        createFountainRarityOutcomeAddress(rowAddress(occurrence, reference)),
      );
    // How the pressed fight ended is asked: the press settles no outcome of its own.
    case 'interactChallengeSwitch':
      return stagedAt(
        'challengeSwitchOutcome',
        createRoomFeatureAddress(occurrence, { kind: 'challengeSwitch' }),
      );
    case 'unlockExit':
      return rowResult(
        'unlockExitFight',
        createRoomFeatureAddress(occurrence, { kind: 'lockedExits' }),
      );
    case 'reroll':
      return stagedAt('rerollResult', rowAddress(occurrence, reference));
    default:
      return undefined;
  }
}

/** An object's verb whose row a picker creates or the engine allocates, at one gap it may take. */
interface ObjectVerb {
  readonly object: LiveObjectKind;
  readonly owner: SemanticAddress;
  readonly gap: number;
  readonly verb: LiveVerb;
}

/**
 * The verbs a room's objects allow whose row is not a roster row yet: a door
 * or cage reroll press and a Well or Pool reroll at every gap through the
 * frontier where the new row may stand, judged as a move of it would be, and
 * a wheel's press at its one slot before its choice. Each is offered only
 * where its object is reached and a held card enables it. Each carries its
 * cost and the rerolls held; one the reroll pool at its gap cannot pay, the
 * fixed budget edit settlement enforces, stands unaffordable, as the game
 * shows its button. Spends are judged at the state a row placed at the gap
 * meets.
 */
function objectChoiceVerbs(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  room: CanonicalAuthoredRoom,
  frontier: number,
  placementPoint: LiveRoomLayout['placementPoint'],
): readonly ObjectVerb[] {
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  const verbs: ObjectVerb[] = [];
  const surfaces: {
    readonly object: LiveObjectKind;
    readonly owner: SemanticAddress;
    readonly surface: RerollSurface;
  }[] = [{ object: 'doorRerolls', owner: occurrence, surface: { kind: 'doors', occurrence } }];
  for (const phase of activeRoomActionRoster(assembly, occurrence, room).eventGraph.phases) {
    if (phase.rewardWheelKey === undefined) continue;
    const wheel = createRewardWheelAddress(biome, occurrence.occurrenceId, phase.rewardWheelKey);
    surfaces.push({ object: 'rewardWheel', owner: wheel, surface: { kind: 'rewardWheel', wheel } });
  }
  // A new press's id and index come from the authored room its command edits.
  const authored = authoredOccurrence(assembly.project, occurrence);
  if (authored === undefined) return frozen([]);
  const orderLength = authored.roomActions.order.length;
  const pressId = nextRerollId(
    authored.roomActions.order.flatMap((reference) =>
      reference.kind === 'reroll' ? [reference.rerollId] : [],
    ),
  );
  /** Each gap through the frontier a new reroll's insertion may take, with where its row settles. */
  const gapsOf = (indexes: Iterable<number>) =>
    [...new Set(indexes)]
      .filter((gap) => gap <= frontier)
      .sort((left, right) => left - right)
      .flatMap((gap) => {
        const point = placementPoint(gap);
        return point === undefined ? [] : [{ gap, before: point.before }];
      });
  for (const { object, owner, surface } of surfaces) {
    const settlement = rerollSurfaceForProjectEvaluationAssembly(assembly, surface);
    if (
      settlement === undefined ||
      !settlement.enabled ||
      settlement.targets.every((target) => target.unavailable !== undefined)
    )
      continue;
    // A wheel's press keeps its one slot before its choice; a door's or cage's may stand
    // wherever its row's insertion is authorable, for any target the game rerolls there.
    const append = rerollAppendIndex(assembly.project, surface);
    const accepted = settlement.targets.map(({ target, unavailable }) =>
      unavailable !== undefined || target.kind === 'hubSlot'
        ? new Set<number>()
        : new Set(
            surface.kind !== 'doors'
              ? append === undefined
                ? []
                : [append]
              : rerollInsertionIndexes(assembly.project, catalog, {
                  kind: 'InsertReroll',
                  occurrence,
                  target,
                  index: orderLength,
                }),
          ),
    );
    const targetsAt = (gap: number): readonly LiveRerollTarget[] =>
      frozen(
        settlement.targets.map((target, position) =>
          target.unavailable !== undefined || accepted[position]!.has(gap)
            ? target
            : frozen({ ...target, unavailable: 'locked' as const }),
        ),
      );
    for (const { gap, before } of gapsOf(accepted.flatMap((indexes) => [...indexes]))) {
      const allowance = rerollSpendAllowanceForProjectEvaluationAssembly(assembly, {
        kind: 'press',
        surface,
        ...(gap === append || before === undefined ? {} : { before }),
      });
      if (allowance.kind !== 'reached') continue;
      verbs.push(
        frozen({
          object,
          owner,
          gap,
          verb: frozen({
            verb: 'reroll' as const,
            participation: 'optional' as const,
            rerollId: pressId,
            choice: frozen({
              picker: 'rerollPress' as const,
              timing: 'before' as const,
              surface,
              index: gap,
              targets: targetsAt(gap),
            }),
            rerollSpend: frozen({ cost: allowance.cost, held: allowance.remaining }),
            ...(allowance.allowed ? {} : { unaffordable: true as const }),
          }),
        }),
      );
    }
  }
  const featureReroll = (
    object: 'stygianWell' | 'purgingPool',
    option: { readonly enabled: boolean; readonly available: boolean } | undefined,
  ) => {
    if (option === undefined || !option.enabled) return;
    const command: RerollInsertionCommand =
      object === 'stygianWell'
        ? frozen({ kind: 'InsertStygianWellReroll' as const, occurrence, index: orderLength })
        : frozen({ kind: 'InsertPurgingPoolReroll' as const, occurrence, index: orderLength });
    const reference: RoomActionReference = frozen({
      kind: rerollActionKind(object),
      rerollId: nextRerollId(featureRerollIdsInUse(authored, object)),
    });
    for (const { gap, before } of gapsOf(
      rerollInsertionIndexes(assembly.project, catalog, command),
    )) {
      // The append reads the room's reached end; an earlier gap the row placed there meets.
      const appended = gap === orderLength || before === undefined;
      const available = appended
        ? option.available
        : rerollPointForProjectEvaluationAssembly(assembly, occurrence, before)?.[object]
            ?.available === true;
      if (!available) continue;
      const allowance = rerollSpendAllowanceForProjectEvaluationAssembly(assembly, {
        kind: 'featureReroll',
        occurrence,
        feature: object,
        ...(appended ? {} : { before }),
      });
      if (allowance.kind !== 'reached') continue;
      verbs.push(
        frozen({
          object,
          owner: occurrence,
          gap,
          verb: frozen({
            verb: 'reroll' as const,
            participation: 'optional' as const,
            reference,
            commands: frozen([atIndex(command, gap)]),
            choice: rowResult(
              object === 'stygianWell' ? 'stygianWellRoll' : 'purgingPoolRoll',
              rowAddress(occurrence, reference),
            ),
            rerollSpend: frozen({ cost: allowance.cost, held: allowance.remaining }),
            ...(allowance.allowed ? {} : { unaffordable: true as const }),
          }),
        }),
      );
    }
  };
  featureReroll(
    'stygianWell',
    stygianWellCandidateForProjectEvaluationAssembly(assembly, occurrence)?.interaction?.reroll,
  );
  // A Pool sale on show is placed through its roster row.
  featureReroll(
    'purgingPool',
    purgingPoolCandidateForProjectEvaluationAssembly(assembly, occurrence)?.interaction?.reroll,
  );
  return frozen(verbs);
}

/**
 * A wheel choice's placement as a pick of each of its offers: the offer
 * already picked places it as is; another also repicks the wheel.
 */
function wheelPickChoice(
  assembly: ProjectEvaluationAssembly,
  room: CanonicalAuthoredRoom,
  occurrence: OccurrenceAddress,
  wheelKey: string,
  place: ProjectCommand,
): LiveVerbChoice | undefined {
  const authored = authoredOccurrence(assembly.project, occurrence);
  const state = authored?.state.kind === 'shipCombat' ? authored.state.wheels[wheelKey] : undefined;
  const canonical = room.rewardWheels?.find((wheel) => wheel.wheelKey === wheelKey);
  if (state === undefined || canonical === undefined) return undefined;
  const wheel = createRewardWheelAddress(
    createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
    occurrence.occurrenceId,
    wheelKey,
  );
  // The wheel's offers stand in their authored order; its pick is a place among them.
  const values = Object.keys(state.offers)
    .slice(0, state.offerCount)
    .map((offerKey, index): LiveWheelPick => {
      const pickedOfferIndex = index + 1;
      const offer = canonical.offers.find((candidate) => candidate.offerKey === offerKey)?.offer;
      return frozen({
        offerKey,
        pickedOfferIndex,
        ...(offer === undefined ? {} : { offer }),
        commands: frozen(
          pickedOfferIndex === state.pickedOfferIndex
            ? [place]
            : [
                place,
                frozen({ kind: 'ReplaceRewardWheelPicked' as const, wheel, pickedOfferIndex }),
              ],
        ),
      });
    });
  return frozen({
    picker: 'rewardWheelPick' as const,
    timing: 'before' as const,
    wheel,
    values: frozen(values),
  });
}

/** Command with its index set to the gap. */
function atIndex(command: ProjectCommand, index: number): ProjectCommand {
  return command.kind === 'SetInfernalContractPedestalCollected'
    ? command
    : (frozen({ ...command, index }) as ProjectCommand);
}

const DERIVED_PLACEMENT_KINDS: ReadonlySet<ProjectCommand['kind']> = new Set<
  DerivedPickupPlacementCommand['kind']
>(['PlaceHermesShrineDelivery', 'PlaceClockedTraitPickup', 'PlaceEchoGoldPickup']);

function isDerivedPlacement(command: ProjectCommand): command is DerivedPickupPlacementCommand {
  return DERIVED_PLACEMENT_KINDS.has(command.kind);
}

/** Whether an item or action must be acted on, and for a required one its last legal gap. */
interface Obligation {
  readonly participation: RoomActionParticipation;
  readonly deadline?: number | undefined;
}

/** How a row or new action comes to stand at a gap. */
type GapStep =
  | { readonly kind: 'standing' }
  | { readonly kind: 'place'; readonly command: ProjectCommand; readonly canonical?: true }
  | { readonly kind: 'move'; readonly command: ProjectCommand };

const STANDING: GapStep = frozen({ kind: 'standing' });

/**
 * The verb a step performs on a row: standing, moving it here or placing it
 * here, with the item's or action's obligation. The row's own picker follows
 * a placement, or, `before`, supplies its command instead; a moved row keeps
 * the outcome it already has.
 */
function stepVerb(
  reference: RoomActionReference,
  obligation: Obligation,
  step: GapStep,
  rowPicker?: LiveVerbChoice,
): LiveVerb {
  const choice = step.kind === 'move' ? undefined : rowPicker;
  const base = {
    verb: roomActionVerb(reference),
    participation: obligation.participation,
    ...(obligation.deadline === undefined ? {} : { deadline: obligation.deadline }),
    reference,
  };
  if (choice?.timing === 'before') return frozen({ ...base, choice });
  return frozen({
    ...base,
    ...(step.kind === 'standing'
      ? { standing: true as const, commands: frozen([]) }
      : { commands: frozen([step.command]) }),
    ...(step.kind === 'place' && step.canonical === true ? { canonical: true as const } : {}),
    ...(choice === undefined ? {} : { choice }),
  });
}

/**
 * What is live at each gap of one entered room's action order, from its
 * entry through the walk's frontier: the loot spawned and not yet collected
 * there and the objects usable there, each with its verbs at that gap, then
 * the room's progression at its frontier and what it leaves behind. A gap's
 * verbs come from the roster's authorable insertions and moves to it, the row
 * standing at it, and the feature and placement commands that accept its
 * index; nothing is evaluated again. Each verb is an edit against the current
 * plan: after one applies, the product is read again, so two verbs offered at
 * one gap never compose. Undefined for a room the evaluated biome does not
 * enter or the assessed history does not reach.
 */
export function liveRoomForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  detail: LiveRoomDetail = 'interactions',
): LiveRoom | undefined {
  return buildLiveRoom(catalog, assembly, occurrence, detail);
}

/**
 * A position in a room's action order: a gap where a new action goes, or a
 * placed row, whose verb is replaced in place.
 */
export type LivePosition =
  | { readonly kind: 'gap'; readonly occurrence: OccurrenceAddress; readonly index: number }
  | { readonly kind: 'row'; readonly action: RoomActionAddress };

/**
 * What is live at one position of a room, every verb with the results it
 * settles with: Sea Star's copy of a plain pickup, the reward an Artificer
 * transform makes and the god a Mystery Box opens to, each with the commands
 * of its whole edit. Read when a verb is opened, never per rebuild. At the
 * frontier of a room the walk stopped in on a block no live item answers, a
 * row placed there may lie past the stop, so its results carry no verdict.
 * Undefined past the walk's frontier and for a room the live room does not
 * cover.
 */
export function liveVerbsAtPositionForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  position: LivePosition,
): LiveGap | undefined {
  if (position.kind === 'row') return rowAlternatives(catalog, assembly, position.action);
  const live = buildLiveRoom(catalog, assembly, position.occurrence, {
    gap: position.index,
  });
  return live?.gaps[position.index];
}

/**
 * A placed row's gap, holding only that row's item and its verbs there: the
 * row's own verb standing and each other way of taking its item, replacing
 * the row's verb in place. A row on a replaced item holds the item its place
 * holds now, whose placement takes the row's place. Undefined for a row the
 * room does not hold or the walk does not reach.
 */
function rowAlternatives(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  action: RoomActionAddress,
): LiveGap | undefined {
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(action.routeKey, action.biomeKey),
    action.occurrenceId,
  );
  const index =
    authoredOccurrence(assembly.project, occurrence)?.roomActions.order.findIndex(
      (reference) => roomActionKey(reference) === action.actionKey,
    ) ?? -1;
  if (index < 0) return undefined;
  const gap = buildLiveRoom(catalog, assembly, occurrence, {
    gap: index,
    actionKey: action.actionKey,
  })?.gaps[index];
  if (gap === undefined) return undefined;
  const ofRow = (verb: LiveVerb) =>
    verb.reference !== undefined && roomActionKey(verb.reference) === action.actionKey;
  const items = gap.items.flatMap((item): LiveItem[] => {
    const verbs = item.verbs.filter(ofRow);
    return verbs.length === 0 ? [] : [frozen({ ...item, verbs: frozen(verbs) })];
  });
  return frozen({ ...gap, items: frozen(items) });
}

/** A room's action order as the walk stands in it: its live rows, its frontier and where a row placed at each gap settles. */
interface LiveRoomLayout {
  readonly room: CanonicalAuthoredRoom;
  readonly walk: RoomWalk;
  readonly roster: RoomActionRoster;
  readonly entries: CanonicalAuthoredRoom['roomLifecycleTimeline']['entries'];
  readonly liveRows: readonly RoomActionRow[];
  readonly orderLength: number;
  readonly rowByKey: ReadonlyMap<string, RoomActionRow>;
  readonly actionEntries: readonly { readonly index: number; readonly rank: number }[];
  /** The first gap of the stretch holding a Timeline entry. */
  readonly gapOfEntry: (entryIndex: number) => number;
  readonly stop: RoomWalk['stop'];
  /** The gap the walk stands at. */
  readonly frontier: number;
  /** The ranked rows in order, stale ones included. */
  readonly ordered: readonly RoomActionRow[];
  /**
   * Where a row placed at a gap would settle: before the next row the walk
   * executes, as stale rows never are (its contact, where the walk reached
   * it), else where the room's reached actions end. Undefined before a row
   * on a replaced item within the frontier, which is never executed either
   * and stops the walk, so no state there answers.
   */
  readonly placementPoint: (gap: number) => { readonly before?: string } | undefined;
}

function liveRoomLayout(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): LiveRoomLayout | undefined {
  const room = authoredRoom(assembly, occurrence);
  if (room === undefined || !room.entered) return undefined;
  const walk = roomWalk(assembly, occurrence);
  if (walk.unreached === true) return undefined;
  const roster = activeRoomActionRoster(assembly, occurrence, room);
  const entries = room.roomLifecycleTimeline.entries;
  const liveRows = roster.rows.filter((row) => !row.stale).map(asUnplacedWhenReplaced);
  const orderLength = roster.rows.filter((row) => row.rank !== null).length;
  const rowByKey = new Map(liveRows.map((row) => [row.key, row]));
  // Stale rows have no Timeline entry, so the gaps around one share one stretch of it.
  const actionEntries = entries.flatMap((entry, index) =>
    entry.kind === 'action' ? [{ index, rank: entry.rank }] : [],
  );
  const gapOfEntry = (entryIndex: number) =>
    actionEntries.findLast((entry) => entry.index < entryIndex)?.rank ?? 0;
  /** The last gap of the stretch holding a Timeline entry. */
  const lastGapOfEntry = (entryIndex: number) =>
    (actionEntries.find((entry) => entry.index >= entryIndex)?.rank ?? orderLength + 1) - 1;
  const stop = walk.stop;
  // The walk passed every entry before its stop, as the spawned loot reads it.
  const frontier =
    stop === undefined || stop.kind === 'exit' ? orderLength : lastGapOfEntry(walk.stopIndex!);
  const ordered = roster.rows
    .filter((row) => row.rank !== null)
    .sort((left, right) => left.rank! - right.rank!);
  const placementPoint = (gap: number): { readonly before?: string } | undefined => {
    const next = ordered.find((row) => row.rank! > gap && rowByKey.has(row.key));
    if (next === undefined) return {};
    if (rowByKey.get(next.key)!.rank === null) return next.rank! > frontier ? {} : undefined;
    // A row the walk stopped on may have walked its own events: its contact precedes them.
    return { before: next.key };
  };
  return {
    room,
    walk,
    roster,
    entries,
    liveRows,
    orderLength,
    rowByKey,
    actionEntries,
    gapOfEntry,
    stop,
    frontier,
    ordered,
    placementPoint,
  };
}

/**
 * Where a new action placed at a gap of a room would settle, as the live
 * room reads it: before the row `before` where the walk reached it, or, else,
 * where the room's reached actions end. Undefined past the walk's frontier, for a room
 * the live room does not cover, and before a row on a replaced item.
 */
export function livePlacementPointForProjectEvaluationAssembly(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  gap: number,
): { readonly before?: string } | undefined {
  const layout = liveRoomLayout(assembly, occurrence);
  return layout === undefined || gap < 0 || gap > layout.frontier
    ? undefined
    : layout.placementPoint(gap);
}

/**
 * The one position whose verbs are settled with their results: a gap, and
 * within it one row's item when an action is named. Settling a result can
 * evaluate the plan, so nothing else is settled.
 */
interface SettledFocus {
  readonly gap: number;
  readonly actionKey?: string;
}

function buildLiveRoom(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
  detail: LiveRoomDetail | SettledFocus,
): LiveRoom | undefined {
  const layout = liveRoomLayout(assembly, occurrence);
  if (layout === undefined) return undefined;
  const loot = spawnedLootForProjectEvaluationAssembly(catalog, assembly, occurrence);
  if (loot === undefined) return undefined;
  const {
    room,
    walk,
    roster,
    entries,
    liveRows,
    orderLength,
    rowByKey,
    actionEntries,
    gapOfEntry,
    stop,
    frontier,
    ordered,
    placementPoint,
  } = layout;
  const interactions = detail !== 'placements';
  const focus = typeof detail === 'object' ? detail : undefined;
  /** Whether a verb at this gap on this row is settled with its results. */
  const settledAt = (gap: number, reference: RoomActionReference) =>
    focus !== undefined &&
    gap === focus.gap &&
    (focus.actionKey === undefined || roomActionKey(reference) === focus.actionKey);
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  const actionAddress = (reference: RoomActionReference) =>
    createRoomActionAddress(biome, occurrence.occurrenceId, roomActionKey(reference));
  const rowPickers = new Map<string, LiveVerbChoice | undefined>();
  /** A row's own picker; a pickup's placement asks the outcome its spawn names first. */
  const pickerOf = (reference: RoomActionReference, placeChoice?: LiveVerbChoice) => {
    if (placeChoice !== undefined || !interactions) return placeChoice;
    const key = roomActionKey(reference);
    if (!rowPickers.has(key))
      rowPickers.set(key, rowChoice(catalog, assembly, room, occurrence, reference));
    return rowPickers.get(key);
  };

  /**
   * Whether the walk of the plan as it stands reached the points a row may stand from: a thing
   * whose spawn or enabler it has not reached has nothing to do yet, at any gap.
   */
  const opened = (bounds: RoomActionBounds | undefined) =>
    bounds === undefined ||
    (walk.reached(bounds.spawn) && (bounds.enabler === undefined || walk.reached(bounds.enabler)));
  /** Where an object's action may stand: its row's bounds, or its purchase's before it is one. */
  const actionBounds = (reference: RoomActionReference) =>
    rowByKey.get(roomActionKey(reference))?.bounds ??
    objectActionBounds(roster.eventGraph, reference);

  /**
   * Every gap of the whole order at which a row may stand, with the step
   * that puts it there: its own gap, and the roster's authorable insertions
   * and moves. The one authority for a row's verbs and its deadline.
   */
  const rowGaps = new Map<string, Map<number, GapStep>>();
  const addRowGap = (key: string, gap: number, step: GapStep) => {
    const byGap = rowGaps.get(key) ?? new Map<number, GapStep>();
    byGap.set(gap, step);
    rowGaps.set(key, byGap);
  };
  // A placed row stands at its own gap only where its placement there is authorable.
  for (const row of liveRows)
    if (row.rank !== null && row.placementBlocked !== true)
      addRowGap(row.key, row.rank - 1, STANDING);
  for (const proposal of roster.proposals) {
    if (!proposal.structurallyAuthorable || proposal.toIndex === undefined) continue;
    const row = rowByKey.get(roomActionKey(proposal.reference));
    if (row === undefined) continue;
    const action = actionAddress(row.reference);
    if (proposal.kind === 'insert' && row.rank === null)
      addRowGap(
        row.key,
        proposal.toIndex,
        frozen({
          kind: 'place' as const,
          command: frozen({
            kind: 'InsertRoomAction' as const,
            action,
            reference: row.reference,
            index: proposal.toIndex,
          }),
          ...(proposal.canonical === true ? { canonical: true as const } : {}),
        }),
      );
    else if (proposal.kind === 'move' && row.rank !== null && proposal.anchorIndex !== undefined)
      addRowGap(
        row.key,
        proposal.anchorIndex,
        frozen({
          kind: 'move' as const,
          command: frozen({ kind: 'MoveRoomAction' as const, action, toIndex: proposal.toIndex }),
        }),
      );
  }
  /**
   * A row's step at a gap; a row placed before the gap is done there and has none, and one
   * whose opening the walk has not reached has none yet.
   */
  const rowOpened = new Map<string, boolean>();
  const rowStep = (row: RoomActionRow, gap: number): GapStep | undefined => {
    if (row.rank !== null && row.rank - 1 < gap) return undefined;
    let open = rowOpened.get(row.key);
    if (open === undefined) rowOpened.set(row.key, (open = opened(row.bounds)));
    return open ? rowGaps.get(row.key)?.get(gap) : undefined;
  };
  /** For a required row, the last gap of the whole order at which it may stand. */
  const rowDeadline = (
    row: RoomActionRow,
    legal: (gap: number) => boolean = () => true,
  ): number | undefined => {
    const gaps = [...(rowGaps.get(row.key)?.keys() ?? [])].filter(legal);
    return row.participation !== 'required' || gaps.length === 0 ? undefined : Math.max(...gaps);
  };
  // A required object on the ground holds back every row that waits for it.
  const waits = waitsForRequiredObjects(roster.eventGraph);
  /** A placement's acquisition role and its source, resolved once per row. */
  const placedSources = new Map<string, PlacedPickupSource | undefined>();
  const placedSourceOf = (reference: RoomActionReference, command: ProjectCommand) => {
    const key = roomActionKey(reference);
    if (!placedSources.has(key))
      placedSources.set(
        key,
        placedPickupSource(catalog, assembly, room, occurrence, reference, command),
      );
    return placedSources.get(key);
  };
  /**
   * A row's verbs at a gap. A step taking one acquisition role offers each
   * way of taking it the walk's capability there supports, from the one
   * builder whether the row stands or is placed: a standing row's from its
   * contact, a placement's where its row would settle. Any other step
   * performs its one verb.
   */
  const rowVerbs = (
    gap: number,
    reference: RoomActionReference,
    obligation: Obligation,
    step: GapStep,
    placeChoice?: LiveVerbChoice,
  ): readonly LiveVerb[] => {
    const placing = (place: Extract<GapStep, { readonly kind: 'place' }>) => {
      const point = placementPoint(gap);
      if (point === undefined) return undefined;
      const placed = placedSourceOf(reference, place.command);
      return placed === undefined
        ? undefined
        : placementDispositionVerbs(
            catalog,
            assembly,
            occurrence,
            placed,
            reference,
            obligation,
            place,
            pickerOf(reference, placeChoice),
            point.before,
            settledAt(gap, reference),
          );
    };
    const ways = !interactions
      ? undefined
      : step.kind === 'standing'
        ? standingDispositionVerbs(
            catalog,
            assembly,
            occurrence,
            reference,
            obligation.participation,
            obligation.deadline,
            pickerOf(reference, placeChoice),
            settledAt(gap, reference),
          )
        : step.kind === 'place'
          ? placing(step)
          : undefined;
    return (
      ways ?? [
        stepVerb(
          reference,
          obligation,
          step,
          // A moved row keeps its outcome; a wheel's choice is placed with the offer it takes.
          step.kind === 'move'
            ? undefined
            : interactions && step.kind === 'place' && reference.kind === 'chooseRewardWheel'
              ? wheelPickChoice(assembly, room, occurrence, reference.wheelKey, step.command)
              : pickerOf(reference, step.kind === 'place' ? placeChoice : undefined),
        ),
      ]
    );
  };

  // Pickups, from the spawned loot, each with the gap it spawned at.
  interface PickupSpawn {
    readonly item: SpawnedLootItem;
    readonly gap: number;
    readonly moment?: string;
    readonly sourceAction?: RoomActionAddress;
  }
  /** The gap a spawn's cause releases it at: its boundary's stretch, or the Timeline's end. */
  const gapOfCause = (cause: SpawnCause): number | undefined => {
    switch (cause.kind) {
      case 'event':
        return gapOfEntry(
          entries.findIndex(
            (entry) => entry.kind === 'boundary' && entry.boundary.key === cause.event.key,
          ),
        );
      case 'timelineEnd':
        return gapOfEntry(entries.length - 1);
    }
  };
  const spawns: PickupSpawn[] = [];
  for (const moment of loot.moments) {
    const gap = gapOfCause(moment.cause);
    if (gap === undefined) continue;
    for (const item of moment.items) spawns.push({ item, gap, moment: moment.key });
  }
  for (const spawn of loot.actionSpawns) {
    const source = rowByKey.get(roomActionKey(spawn.source));
    if (source?.rank === null || source?.rank === undefined) continue;
    for (const item of spawn.items)
      spawns.push({ item, gap: source.rank, sourceAction: spawn.sourceAction });
  }
  const unlockGaps = new Map(
    loot.unlocks.flatMap((unlock) => {
      const gap = gapOfCause(unlock.cause);
      return gap === undefined ? [] : [[unlock.key, gap] as const];
    }),
  );
  const required = ({ item }: PickupSpawn) => item.participation === 'required';
  /** Whether a required pickup at this gap stands past its deadline. */
  const gatedPast = (spawn: PickupSpawn, gap: number) => {
    const deadline = required(spawn)
      ? requiredObjectDeadline(roster.eventGraph, ordered, spawn.gap)
      : undefined;
    return deadline !== undefined && gap > deadline;
  };
  /** Whether a required pickup lies on the ground at this gap. */
  const onGround = (gap: number) =>
    spawns.some(
      (spawn) =>
        required(spawn) &&
        spawn.gap <= gap &&
        (spawn.item.placement.kind !== 'placed' || spawn.item.placement.rank - 1 >= gap),
    );
  /** Every index a derived pickup's placement command accepts after its spawn, by row key. */
  const derivedIndexes = new Map<string, readonly number[]>();
  const authoredForPickups = authoredOccurrence(assembly.project, occurrence);
  const pickupAcquisitions = new Map<string, AcquisitionRoleAddress | undefined>();
  const pickupAcquisition = (owner: SemanticAddress) => {
    const key = semanticAddressKey(owner);
    if (!pickupAcquisitions.has(key))
      pickupAcquisitions.set(
        key,
        authoredForPickups === undefined
          ? undefined
          : pickupAcquisitionSource(assembly.project, occurrence, authoredForPickups, owner)
              ?.acquisition,
      );
    return pickupAcquisitions.get(key);
  };
  const pickupAt = (spawn: PickupSpawn, gap: number): LivePickup | undefined => {
    const { item } = spawn;
    if (gap < spawn.gap) return undefined;
    if (item.placement.kind === 'placed' && item.placement.rank - 1 < gap) return undefined;
    // Loot the game destroys as a row settles lies there no longer after it.
    const destroyedAt =
      item.destroyedBy === undefined ? undefined : rowByKey.get(roomActionKey(item.destroyedBy));
    if (destroyedAt !== undefined && destroyedAt.rank !== null && destroyedAt.rank - 1 < gap)
      return undefined;
    const key = roomActionKey(item.reference);
    const row = rowByKey.get(key);
    const verbs: LiveVerb[] = [];
    let deadline: number | undefined;
    let lastIndex: number | undefined;
    const unlockGap = item.lockedUntil === undefined ? undefined : unlockGaps.get(item.lockedUntil);
    // A caged pickup cannot be taken until its cage unlocks; a row already there stands.
    const locked = item.lockedUntil !== undefined && (unlockGap === undefined || unlockGap > gap);
    /** The outcome its collection settles, at the role it takes once `placing` lands. */
    const placeChoice = (placing?: ProjectCommand) => {
      if (item.needsChoice === undefined) return undefined;
      // A derived pickup's role exists once placed: its outcome is read there.
      const role =
        pickupAcquisition(item.owner) ??
        (interactions && placing !== undefined && isDerivedPlacement(placing)
          ? placedSourceOf(item.reference, placing)?.source.acquisition
          : undefined);
      return role === undefined ? undefined : pickupOutcome(item.needsChoice, role);
    };
    const obligation = (): Obligation => ({ participation: item.participation, deadline });
    if (row !== undefined && (row.rank !== null || item.placement.kind === 'unplaced')) {
      deadline = rowDeadline(row, (at) => !gatedPast(spawn, at));
      const step = gatedPast(spawn, gap) ? undefined : rowStep(row, gap);
      if (step !== undefined && (!locked || step.kind === 'standing'))
        verbs.push(...rowVerbs(gap, item.reference, obligation(), step, placeChoice()));
    } else if (item.placement.kind === 'unplaced' && item.placement.command !== undefined) {
      const command = item.placement.command;
      let indexes = derivedIndexes.get(key);
      if (indexes === undefined) {
        indexes = isDerivedPlacement(command)
          ? positionedCommandInsertionIndexes(assembly.project, catalog, command).filter(
              (index) => index >= spawn.gap && !gatedPast(spawn, index),
            )
          : [];
        derivedIndexes.set(key, indexes);
      }
      lastIndex = indexes.length === 0 ? undefined : Math.max(...indexes);
      if (item.participation === 'required') deadline = lastIndex;
      if (!locked && indexes.includes(gap)) {
        const placing = atIndex(command, gap);
        verbs.push(
          ...rowVerbs(
            gap,
            item.reference,
            obligation(),
            { kind: 'place', command: placing },
            placeChoice(placing),
          ),
        );
      }
    }
    const acquisition = pickupAcquisition(item.owner);
    return frozen({
      kind: 'pickup' as const,
      owner: item.owner,
      ...(acquisition === undefined ? {} : { acquisition }),
      reference: item.reference,
      source: item.source,
      ...(item.reward === undefined ? {} : { reward: item.reward }),
      participation: item.participation,
      ...(row?.choiceGroup === undefined ? {} : { choiceGroup: row.choiceGroup }),
      ...(item.placement.kind === 'placed' ? { placed: true as const } : {}),
      ...(deadline === undefined ? {} : { deadline }),
      ...(lastIndex === undefined ? {} : { lastIndex }),
      spawn: frozen({
        gap: spawn.gap,
        ...(spawn.moment === undefined ? {} : { moment: spawn.moment }),
        ...(spawn.sourceAction === undefined ? {} : { sourceAction: spawn.sourceAction }),
      }),
      ...(locked ? { lockedUntil: item.lockedUntil } : {}),
      verbs: frozen(verbs),
    });
  };

  // Objects: every row acting on one, the purchases not yet rows, and the verbs a picker creates.
  const objectRows = liveRows.flatMap((row) => {
    const object = objectOf(occurrence, row);
    return object === undefined ? [] : [{ row, ...object }];
  });
  const purchases = objectPurchases(catalog, assembly, room, occurrence, orderLength).filter(
    (purchase) => opened(actionBounds(purchase.reference)),
  );
  // A Pool sells only what it shows where the room's reached actions end; its
  // roster row supplies the sale's command and order limits.
  const poolSales = new Set(
    (
      purgingPoolCandidateForProjectEvaluationAssembly(assembly, occurrence)?.interaction?.stock ??
      []
    ).flatMap(({ offer }) => (offer === null ? [] : [roomActionKey(offer.sale)])),
  );
  const choiceVerbs = interactions
    ? objectChoiceVerbs(catalog, assembly, occurrence, room, frontier, placementPoint).filter(
        ({ verb }) => verb.reference === undefined || opened(actionBounds(verb.reference)),
      )
    : [];
  const objectsAt = (gap: number): LiveObject[] => {
    const byObject = new Map<
      string,
      { object: LiveObjectKind; owner: SemanticAddress; verbs: LiveVerb[] }
    >();
    const add = (object: LiveObjectKind, owner: SemanticAddress, verbs: readonly LiveVerb[]) => {
      const key = `${object}:${semanticAddressKey(owner)}`;
      const entry = byObject.get(key) ?? { object, owner, verbs: [] };
      entry.verbs.push(...verbs);
      byObject.set(key, entry);
    };
    const bought = purchases.filter((purchase) => purchase.indexes.has(gap));
    const boughtKeys = new Set(bought.map((purchase) => roomActionKey(purchase.reference)));
    for (const { row, object, owner } of objectRows) {
      const step = rowStep(row, gap);
      if (step === undefined) continue;
      // An unplaced row its object's purchase places is bought through that purchase alone,
      // and a Travel Deal item only once a purchase has restocked it.
      if (
        step.kind !== 'standing' &&
        (boughtKeys.has(row.key) || row.sourceFamily?.kind === 'shopTravelDealRefill')
      )
        continue;
      if (step.kind !== 'standing' && waits(row) && onGround(gap)) continue;
      if (
        row.rank === null &&
        row.reference.kind === 'sellPurgingPoolTrait' &&
        !poolSales.has(row.key)
      )
        continue;
      add(
        object,
        owner,
        rowVerbs(
          gap,
          row.reference,
          { participation: row.participation, deadline: rowDeadline(row) },
          step,
        ),
      );
    }
    for (const purchase of bought)
      add(
        purchase.object,
        purchase.owner,
        // A purchase ends at the bought item's own result.
        rowVerbs(
          gap,
          purchase.reference,
          { participation: 'optional' },
          { kind: 'place', command: atIndex(purchase.command, gap) },
        ),
      );
    for (const { object, owner, gap: verbGap, verb } of choiceVerbs)
      if (verbGap === gap) add(object, owner, [verb]);
    return [...byObject.values()].map((entry) =>
      frozen({
        kind: 'object' as const,
        object: entry.object,
        owner: entry.owner,
        verbs: frozen(entry.verbs),
      }),
    );
  };

  /** The reward a verb takes, as spawned or stocked, where it may be a Mystery Box. */
  const takenOffer = (
    item: LiveItem,
    reference: RoomActionReference,
  ): ResolvedRewardOffer | undefined => {
    if (item.kind === 'pickup' && item.reward !== undefined)
      return item.reward.kind === 'offer' ? item.reward.offer : undefined;
    // A Shrine delivery names its item only once placed: the Shrine's stocked item.
    const delivery =
      reference.kind === 'interactAcquisitionEntry' &&
      reference.siteKey === HERMES_SHRINE_DELIVERY_SITE_KEY
        ? parseHermesShrineDeliveryEntryKey(reference.entryKey)
        : undefined;
    if (delivery !== undefined) {
      const rewardType = offerFor(
        authoredOccurrence(assembly.project, hermesShrineDeliverySourceAddress(delivery))
          ?.hermesShrine,
        delivery.generationKey,
      )?.rewardType;
      return rewardType === undefined ? undefined : frozen({ rewardType });
    }
    if (item.kind === 'pickup') return undefined;
    const authored = authoredOccurrence(assembly.project, occurrence);
    const shop = authored?.state.kind === 'shop' ? authored.state.shop : undefined;
    switch (reference.kind) {
      case 'interactShopOffer':
        return shop?.offers[reference.offerKey]?.reward?.offer;
      case 'interactAcquisitionEntry':
        return reference.siteKey === 'roomExit' &&
          reference.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY
          ? shop?.travelDealRefill?.reward?.offer
          : undefined;
      case 'interactInfernalContractPedestal':
        return authored?.infernalContractPedestal?.reward?.offer;
      default:
        return undefined;
    }
  };
  /** Whether the Phial wants a target where the fountain's own edit leaves it; kept when unread. */
  const fountainTargetRequired = (
    commands: readonly ProjectCommand[],
    reference: RoomActionReference,
  ): boolean => {
    const settled =
      commands.length === 0
        ? undefined
        : settleProjectEdits({
            catalog,
            before: assembly,
            commands,
            evaluate: (project, previous) => simulateProjectAssembly(catalog, project, previous),
          });
    const stage =
      settled === undefined ? assembly : settled.kind === 'settled' ? settled.assembly : undefined;
    if (stage === undefined) return true;
    const verdict = createPreparedProjectCandidateSession(catalog, stage).evaluate({
      kind: 'fountainRarityOutcome',
      outcome: createFountainRarityOutcomeAddress(actionAddress(reference)),
      targetTraitKey: null,
    });
    return verdict.kind !== 'fountainRarityOutcome' || verdict.result.targetRequired;
  };
  /**
   * At the focus, the results whose options need the edit settled: a Mystery Box's god, a
   * press's result, and the fountain whose use needs no Phial target.
   */
  const staged = (item: LiveItem): LiveItem => {
    const verbs = item.verbs.map((verb): LiveVerb => {
      const choice = verb.choice;
      // A row's position stages its own item alone.
      if (
        focus?.actionKey !== undefined &&
        (verb.reference === undefined || roomActionKey(verb.reference) !== focus.actionKey)
      )
        return verb;
      // A Mystery Box takes its god with the verb, then that god's boon offer.
      const offer =
        verb.reference === undefined || verb.commands === undefined
          ? undefined
          : takenOffer(item, verb.reference);
      const role = offer === undefined ? undefined : hiddenSourceRole(catalog, offer);
      if (role !== undefined) {
        const mystery = mysterySourcePicks(
          catalog,
          assembly,
          occurrence,
          verb.reference!,
          offer!,
          role,
          verb.commands!,
        );
        if (mystery !== undefined) {
          // The god's pick supplies the verb's commands.
          const { commands: _commands, ...rest } = verb;
          void _commands;
          return frozen({ ...rest, choice: mystery });
        }
      }
      if (choice === undefined) return verb;
      if (choice.picker === 'rerollPress' && verb.rerollId !== undefined)
        return frozen({
          ...verb,
          choice: frozen({
            ...choice,
            result: frozen({
              picker: 'rerollResult' as const,
              timing: 'staged' as const,
              owner: createRoomActionAddress(
                biome,
                occurrence.occurrenceId,
                rerollActionKey(verb.rerollId),
              ),
            }),
          }),
        });
      // A fountain whose use needs no Phial target is taken by its own commands.
      if (
        choice.picker === 'fountainRarity' &&
        verb.commands !== undefined &&
        !fountainTargetRequired(verb.commands, verb.reference!)
      ) {
        const { choice: _choice, ...rest } = verb;
        void _choice;
        return frozen(rest);
      }
      return verb;
    });
    return frozen({ ...item, verbs: frozen(verbs) });
  };

  const gaps: LiveGap[] = [];
  for (let gap = 0; gap <= frontier; gap += 1) {
    const items: LiveItem[] = [
      ...spawns.flatMap((spawn) => {
        const pickup = pickupAt(spawn, gap);
        return pickup === undefined ? [] : [pickup];
      }),
      ...objectsAt(gap),
    ];
    gaps.push(
      frozen({
        index: gap,
        entries: frozen({
          from: (actionEntries.findLast((entry) => entry.rank <= gap)?.index ?? -1) + 1,
          to: Math.min(
            actionEntries.find((entry) => entry.rank > gap)?.index ?? entries.length,
            gap === frontier && stop !== undefined && stop.kind !== 'exit'
              ? walk.stopIndex! + (stop.at === 'entry' ? 1 : 0)
              : entries.length,
          ),
        }),
        items: frozen(focus?.gap === gap ? items.map(staged) : items),
      }),
    );
  }

  const atFrontier = gaps[frontier]?.items ?? [];
  /** Each required thing live at the frontier, once: a pickup, or a required verb on an object. */
  const requiredLive = new Map<string, { readonly item: LiveItem; readonly verb?: LiveVerb }>();
  for (const item of atFrontier)
    if (item.kind === 'pickup') {
      if (item.participation === 'required')
        requiredLive.set(roomActionKey(item.reference), { item });
    } else
      item.verbs.forEach((verb, index) => {
        if (verb.participation !== 'required') return;
        const key =
          verb.reference === undefined
            ? `${semanticAddressKey(item.owner)} ${index}`
            : roomActionKey(verb.reference);
        requiredLive.set(key, { item, verb });
      });
  const [only] = requiredLive.values();
  const passed = frontier === orderLength && (stop === undefined || stop.kind === 'exit');
  const progression: LiveProgression | undefined =
    requiredLive.size === 0
      ? passed
        ? frozen({ kind: 'leaveRoom' as const })
        : undefined
      : requiredLive.size === 1 &&
          only?.item.kind === 'object' &&
          only.item.owner.kind === 'rewardWheel' &&
          only.verb?.verb === 'choose' &&
          only.verb.standing !== true
        ? frozen({ kind: 'chooseWheel' as const, wheel: only.item.owner })
        : undefined;
  const blocked: LiveRoomBlock | undefined =
    stop === undefined || stop.kind === 'exit'
      ? undefined
      : stop.placement === true
        ? frozen({ kind: 'placement' as const })
        : stop.answeredBy !== undefined
          ? frozen({
              kind: 'answered' as const,
              by: stop.answeredBy,
              // The rows whose findings the walk stopped on, each with the action it waits on.
              waiting: frozen(
                (walk.reasons ?? []).flatMap((reason) => {
                  const on = roomActionOrderFirst(reason);
                  return reason.origin.kind === 'roomAction' && on !== undefined
                    ? [frozen({ row: reason.origin, on })]
                    : [];
                }),
              ),
            })
          : frozen({ kind: 'stop' as const });
  return frozen({
    owner: room.origin,
    frontier,
    gaps: frozen(gaps),
    ...(blocked === undefined ? {} : { blocked }),
    ...(progression === undefined ? {} : { progression }),
    ...(passed
      ? {
          leftBehind: frozen(
            atFrontier.flatMap((item) =>
              item.kind === 'pickup' && item.participation === 'optional' ? [item] : [],
            ),
          ),
        }
      : {}),
  });
}

/** The command placing a due delivery or a matured clocked drop. */
export type TimedPickupPlacementCommand = Exclude<
  DerivedPickupPlacementCommand,
  { readonly kind: 'PlaceEchoGoldPickup' }
>;

/**
 * The command placing one due delivery or matured clocked drop at the last
 * index it may take (after its due spawn, before the next row waiting for
 * required objects); absent when it is not live in its room.
 */
export function timedPickupPlacementForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  entry: AcquisitionEntryAddress,
): TimedPickupPlacementCommand | undefined {
  const owner = entry.site.owner;
  if (owner.kind !== 'occurrence') return undefined;
  const live = liveRoomForProjectEvaluationAssembly(catalog, assembly, owner, 'placements');
  const key = roomActionKey(timedPickupReference(entry));
  for (const item of live?.gaps.flatMap((gap) => gap.items) ?? []) {
    if (item.kind !== 'pickup' || item.lastIndex === undefined) continue;
    if (roomActionKey(item.reference) !== key) continue;
    const command = item.verbs[0]?.commands?.[0];
    if (
      command !== undefined &&
      isDerivedPlacement(command) &&
      command.kind !== 'PlaceEchoGoldPickup'
    )
      return frozen({ ...command, index: item.lastIndex });
  }
  return undefined;
}
