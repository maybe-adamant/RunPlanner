import {
  semanticAddressKey,
  type HubDecisionAddress,
  type OccurrenceAddress,
  type SemanticAddress,
} from '../../authored-project/addresses';
import type { AcquisitionEntrySourceFamily } from '../../authored-project/acquisition/entry-source-family';
import { artificerReplacementEntryKey } from '../../authored-project/acquisition/artificer';
import {
  INITIAL_ROLL_KEY,
  PURGING_POOL_SLOT_KEYS,
  STYGIAN_WELL_SLOT_KEYS,
  purgingPoolRerolls,
  purgingPoolRollTraitKey,
  purgingPoolSaleRollKey,
  stygianWellGenerationItemKey,
  stygianWellGenerationSlot,
  stygianWellGenerationTwistResultKey,
  stygianWellRerolls,
} from '../../authored-project/feature-rolls';
import {
  hermesShrineInitialSlotKey,
  type AuthoredRewardState,
  type RoomActionReference,
} from '../../authored-project/model';
import { TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../../authored-project/shop';
import {
  DOOR_GUIDE_PREVIEWS,
  encounterNpcKey,
  type Catalog,
  type ChallengeSwitchKind,
  type DoorGuidePreview,
  type RoomObjectKey,
} from '../../catalog-schema';
import { resolveAcquisitionRole, type ResolvedRewardOffer } from '../../reward-kernel';
import { routeRoomDeclaration } from '../../authored-project/route-profile';
import type { HistoryEvent } from '../history';
import {
  doorCoveringArrow,
  resolveDoorPreview,
  runStateHidesDoorRewards,
} from '../generation/door-preview';
import type {
  CanonicalAuthoredRoom,
  CanonicalBatch,
  CanonicalHubDecision,
  CanonicalHubVisit,
  CanonicalRewardReroll,
} from '../materialization';
import { clockworkDoorGoalsRemaining } from '../materialization/decision-facts';
import type { RewardEvent } from '../rewards/model';
import type { RunStateSnapshot } from '../rewards/run-state';
import type { RoomActionRow } from '../room-actions';
import { candidateBiome, candidateBiomeRooms } from '../candidates/evaluated-biome';
import { roomBoostsLoot } from '../traits/offer-domain';
import type { ProjectEvaluationAssembly } from './evaluation-products';

/**
 * What the player does: the closed verb set every room and Hub action is told
 * with. Taking a door is go; choose picks a Ship wheel offer.
 */
export type ActionVerb =
  | 'collect'
  | 'buy'
  | 'rush'
  | 'sell'
  | 'talkTo'
  | 'use'
  | 'unlock'
  | 'reroll'
  | 'choose'
  | 'go'
  | 'goldify'
  | 'transform';

/** A door the player chooses, unlocks or rerolls, by its place, never by text. */
export type ActionDoor =
  /** A door of the room, marking a miniboss room behind it. */
  | { readonly index: number; readonly miniboss?: true }
  /** A Hub door, with its combat room's number or its miniboss room's mark. */
  | { readonly hubSlotKey: string; readonly roomNumber?: number; readonly miniboss?: true }
  /** An Ephyra side door of the room, by its side slot. */
  | { readonly localSlotKey: string }
  | { readonly additional: 'chaos' | 'zagreusContract' };

/**
 * What a chosen door shows in place of a reward: its preview art where it
 * shows none (the Story mark, an arrow, a Clockwork countdown), and a Chaos
 * gate or Contract door itself.
 */
export interface ActionDoorShows {
  readonly preview?: DoorGuidePreview;
}

/** What the verb acts on, as stable catalog or room keys. */
export type ActionSubject =
  /** A reward; a boon or Trial names its god as `source`. */
  | { readonly kind: 'reward'; readonly rewardType: string; readonly source?: string }
  /** A Boss room's forced drop, by its consumable. */
  | { readonly kind: 'requiredDrop'; readonly dropKey: string }
  /** A Stygian Well item, by its shop option. */
  | { readonly kind: 'shopItem'; readonly itemKey: string }
  | { readonly kind: 'trait'; readonly traitKey: string }
  | { readonly kind: 'npc'; readonly npcKey: string }
  | {
      readonly kind: 'object';
      readonly object: RoomObjectKey | 'challengeSwitch';
      readonly switchKind?: ChallengeSwitchKind;
    }
  | ({ readonly kind: 'door' } & ActionDoor & ActionDoorShows)
  /** A Fields cage whose reward is not set yet. */
  | { readonly kind: 'cage'; readonly index: number }
  /** A Ship wheel offer whose reward is not set yet. */
  | { readonly kind: 'wheelOffer'; readonly wheelKey: string; readonly offerKey: string };

/** Where a pickup comes from, when another source made it. */
export type ActionOrigin =
  | Exclude<AcquisitionEntrySourceFamily, { readonly kind: 'shopTravelDealRefill' }>
  /** A Travel Deal restock of a World Shop, Well or Shrine. */
  | { readonly kind: 'travelDeal' };

/** Where in the room the subject stands. */
export type ActionPlace =
  | { readonly kind: 'cage'; readonly index: number }
  | { readonly kind: 'optional'; readonly index: number }
  | { readonly kind: 'wheel'; readonly wheelKey: string }
  | { readonly kind: 'wheelOffer'; readonly wheelKey: string; readonly offerKey: string }
  | { readonly kind: 'door'; readonly index: number }
  | { readonly kind: 'doorCage'; readonly door: number; readonly cage: number }
  | { readonly kind: 'hubSlot'; readonly hubSlotKey: string };

/** Detail beside the verb and subject; every field is optional and closed. */
export interface ActionQualifiers {
  /** The one-based inventory slot bought or sold from. */
  readonly slot?: number;
  /** The Well or Pool list a purchase, sale or reroll belongs to, from 2 for the first reroll. */
  readonly roll?: number;
  /** How a challenge switch's fight ends. */
  readonly outcome?: 'left' | 'finished' | 'hitless' | 'failed';
  readonly origin?: ActionOrigin;
  readonly place?: ActionPlace;
  /** A Trial god's side. */
  readonly devotionRole?: 'chosen' | 'spurned';
  readonly quality?: 'boosted';
  /** The god a Mystery Boon hides, by reward type. */
  readonly hiddenGod?: string;
  /** The trait Aromatic Phial raises at a fountain. */
  readonly phialTrait?: string;
  /** The keepsake a rack equips. */
  readonly keepsakeKey?: string;
  /** What the action turns its subject into: a reroll's draw, the Artificer's or a Twist's result. */
  readonly result?: ActionSubject;
  /**
   * What a chosen door shows: its room reward (a Trial's chosen then spurned
   * god), forced drop or Fields cages. Absent where it shows a mark or nothing.
   */
  readonly rewards?: readonly ActionSubject[];
}

/**
 * One action told as a verb, the subject it acts on and its qualifiers. The
 * subject is absent only while the plan has not set it.
 */
export interface ActionPhrase {
  readonly verb: ActionVerb;
  readonly subject?: ActionSubject;
  readonly qualifiers: ActionQualifiers;
}

/** The room facts a room's phrases read. */
export interface RoomActionPhraseInput {
  readonly catalog: Catalog;
  readonly room: CanonicalAuthoredRoom;
  /** The room's own doors, once generated. */
  readonly batch: CanonicalBatch | undefined;
  /** The walk's reward events for the room's biome; absent past its coverage. */
  readonly events: readonly RewardEvent[] | undefined;
  /** The walk's history events for the room's biome; absent past its coverage. */
  readonly history: readonly HistoryEvent[] | undefined;
  /** The walk's Run States for the room's biome; absent past its coverage. */
  readonly runStates: readonly RunStateSnapshot[] | undefined;
}

/** A room's phrases: one per roster row by row key, and its door choice when it makes one. */
export interface RoomActionPhrases {
  readonly rows: ReadonlyMap<string, ActionPhrase>;
  readonly exit?: ActionPhrase;
}

const frozen = <const T extends object>(value: T): T => Object.freeze(value);

/**
 * The verb a room action row performs on its subject as it stands; a Time
 * Piece or Artificer disposition replaces a take's verb with goldify or
 * transform.
 */
export function roomActionVerb(reference: RoomActionReference): ActionVerb {
  switch (reference.kind) {
    case 'collectRequiredReward':
    case 'interactIncomingReward':
    case 'interactLocalReward':
    case 'interactWheelReward':
    case 'interactInfernalContractPedestal':
      return 'collect';
    case 'interactAcquisitionEntry':
      // A Travel Deal refill is bought, not picked up.
      return reference.siteKey === 'roomExit' && reference.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY
        ? 'buy'
        : 'collect';
    case 'interactShopOffer':
    case 'purchaseStygianWellOffer':
    case 'purchaseHermesShrineOffer':
      return 'buy';
    case 'rushHermesShrineOffer':
      return 'rush';
    case 'sellPurgingPoolTrait':
      return 'sell';
    case 'reroll':
    case 'rerollStygianWell':
    case 'rerollPurgingPool':
      return 'reroll';
    case 'chooseRewardWheel':
      return 'choose';
    case 'interactEncounter':
    case 'interactGorgon':
    case 'interactEris':
      return 'talkTo';
    case 'completeFieldsCage':
    case 'unlockExit':
      return 'unlock';
    case 'useFountain':
    case 'interactKeepsakeRack':
    case 'interactChallengeSwitch':
      return 'use';
  }
}

function phrase(
  verb: ActionVerb,
  subject: ActionSubject | undefined,
  qualifiers: ActionQualifiers,
) {
  return frozen({
    verb,
    ...(subject === undefined ? {} : { subject }),
    qualifiers: frozen(qualifiers),
  });
}

const firstDraw = (reward: {
  readonly offer: ResolvedRewardOffer;
  readonly reroll?: CanonicalRewardReroll;
}): ResolvedRewardOffer => reward.reroll?.generatedOffer ?? reward.offer;

/**
 * A Trial's two gods as its room plays them: the god its Timeline takes, then
 * the god that remains; the pair's own order while neither is taken.
 */
function pairGodsInPlay(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  takenRole: string | undefined,
): readonly [string, string] | undefined {
  if (offer.payload?.kind !== 'DevotionPair') return undefined;
  const gods = offer.payload.gods;
  if (takenRole === undefined) return gods;
  const taken = resolveAcquisitionRole(catalog.rewards, offer, takenRole, 'beforeCombat')
    .acquisition.gameName;
  return taken === gods[1] ? [gods[1], gods[0]] : gods;
}

/**
 * The reward subject an offer shows for one acquisition role, with its
 * role-borne detail. A Trial's chosen and spurned marks are derived from the
 * room's Timeline: a god taken on entry is chosen, the god that remains after
 * combat is spurned.
 */
function rewardSubject(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  role?: string,
  takenRole?: string,
): { readonly subject: ActionSubject; readonly qualifiers: ActionQualifiers } {
  const payload = offer.payload;
  if (payload?.kind === 'DevotionPair') {
    const resolution =
      role === undefined
        ? undefined
        : catalog.rewards.rewardTypes.byKey[offer.rewardType]?.acquisitionRoles.byKey[role]
            ?.resolution;
    const remaining = resolution?.kind === 'pairRemainder';
    const inPlay = pairGodsInPlay(catalog, offer, takenRole)!;
    const source =
      resolution?.kind === 'pairMember'
        ? payload.gods[resolution.index]
        : inPlay[remaining ? 1 : 0];
    return {
      subject: frozen({ kind: 'reward', rewardType: offer.rewardType, source }),
      qualifiers: role === undefined ? {} : { devotionRole: remaining ? 'spurned' : 'chosen' },
    };
  }
  if (payload?.kind === 'BoonSource') {
    // A source settled only at acquisition (a Mystery Boon) stays hidden behind its carrier.
    const hidden =
      catalog.rewards.rewardTypes.byKey[offer.rewardType]?.sourceResolution?.kind ===
      'acquisitionRole';
    return hidden
      ? {
          subject: frozen({ kind: 'reward', rewardType: offer.rewardType }),
          qualifiers: { hiddenGod: payload.source },
        }
      : {
          subject: frozen({ kind: 'reward', rewardType: offer.rewardType, source: payload.source }),
          qualifiers: {},
        };
  }
  return { subject: frozen({ kind: 'reward', rewardType: offer.rewardType }), qualifiers: {} };
}

function resultSubject(catalog: Catalog, offer: ResolvedRewardOffer): ActionSubject {
  return rewardSubject(catalog, offer).subject;
}

/** One door as the player chooses it: where it stands, its preview facts and what it leads to. */
interface ChosenDoor {
  readonly routeKey: string;
  readonly sourceGameName: string;
  readonly door: Parameters<typeof resolveDoorPreview>[1]['door'];
  readonly room: CanonicalAuthoredRoom;
  /** The room reward the door shows now, after any reroll of it; absent once a press is unset. */
  readonly offer: ResolvedRewardOffer | undefined;
  readonly rewardsHidden: boolean;
  readonly clockworkGoalsRemaining?: number;
}

const ARROW_PREVIEWS = { ahead: 'arrowAhead', up: 'arrowUp', down: 'arrowDown' } as const;

/**
 * What a door shows as it is chosen: the rewards its preview draws, else the
 * preview art it draws in their place, including a source room's default arrow
 * over a covered preview; nothing where the game hides its preview.
 */
function doorShows(
  catalog: Catalog,
  chosen: ChosenDoor,
): { readonly rewards?: readonly ActionSubject[]; readonly preview?: DoorGuidePreview } {
  const input = {
    routeKey: chosen.routeKey,
    sourceGameName: chosen.sourceGameName,
    door: chosen.door,
    destinationGameName: chosen.room.gameName,
    rewardsHidden: chosen.rewardsHidden,
    ...(chosen.clockworkGoalsRemaining === undefined
      ? {}
      : { clockworkGoalsRemaining: chosen.clockworkGoalsRemaining }),
  };
  const preview = resolveDoorPreview(catalog, input);
  if (preview.hiddenInGame) {
    // The source room's default arrow is what the game draws over a covered preview.
    const covering = doorCoveringArrow(catalog, input);
    return covering === undefined ? {} : { preview: ARROW_PREVIEWS[covering] };
  }
  if (preview.kind === 'arrow') return { preview: ARROW_PREVIEWS[preview.direction] };
  if (preview.kind === 'countdown') {
    const key = `countdown${preview.remaining}`;
    return (DOOR_GUIDE_PREVIEWS as readonly string[]).includes(key)
      ? { preview: key as DoorGuidePreview }
      : {};
  }
  if (preview.kind !== 'rewards' && preview.kind !== 'story') return {};
  let rewards: readonly ActionSubject[];
  if (preview.kind === 'rewards' && preview.forcedRewardType !== undefined)
    rewards = [frozen({ kind: 'requiredDrop', dropKey: preview.forcedRewardType })];
  else if (chosen.offer?.payload?.kind === 'DevotionPair')
    rewards = (
      pairGodsInPlay(catalog, chosen.offer, chosen.room.incomingReward?.takenPairRole) ?? []
    ).map((source) =>
      frozen({ kind: 'reward' as const, rewardType: chosen.offer!.rewardType, source }),
    );
  else if (chosen.offer !== undefined) rewards = [resultSubject(catalog, chosen.offer)];
  else
    rewards = (chosen.room.localRewards ?? [])
      .filter((reward) => reward.groupKey === 'cages')
      .map((reward) => resultSubject(catalog, firstDraw(reward)));
  if (rewards.length > 0) return { rewards: frozen(rewards) };
  return preview.kind === 'story' ? { preview: 'story' } : {};
}

/** The mark of a door whose room is a miniboss room, in every biome. */
function minibossMark(catalog: Catalog, room: CanonicalAuthoredRoom): { readonly miniboss?: true } {
  return catalog.rooms.byKey[room.gameName]?.kind === 'Miniboss' ? { miniboss: true } : {};
}

/** A chosen door's subject and its rewards qualifier, from what it shows. */
function chosenDoor(
  door: ActionDoor,
  shows: ReturnType<typeof doorShows>,
): { readonly subject: ActionSubject; readonly qualifiers: ActionQualifiers } {
  return {
    subject: frozen({
      kind: 'door',
      ...door,
      ...(shows.preview === undefined ? {} : { preview: shows.preview }),
    }) as ActionSubject,
    qualifiers: shows.rewards === undefined ? {} : { rewards: shows.rewards },
  };
}

function origin(family: AcquisitionEntrySourceFamily | undefined): ActionOrigin | undefined {
  if (family === undefined) return undefined;
  return family.kind === 'shopTravelDealRefill' ? frozen({ kind: 'travelDeal' }) : family;
}

type DispositionKind = AuthoredRewardState['dispositionByAcquisitionRole'][string]['kind'];

/** The row's acquisition source and role, as the walk's events name them. */
function rowSource(row: Pick<RoomActionRow, 'owner'>): {
  readonly source: SemanticAddress;
  readonly role?: string;
} {
  return row.owner.kind === 'acquisitionRole'
    ? { source: row.owner.owner, role: row.owner.acquisitionRole }
    : { source: row.owner };
}

/** The room's cage rewards in their one-based `CageRewards` order. */
function cageIndex(room: CanonicalAuthoredRoom, slotKey: string): number | undefined {
  const cages = [...(room.localRewards ?? []), ...(room.unresolvedLocalRewards ?? [])]
    .filter((reward) => reward.groupKey === 'cages')
    .map((reward) => reward.slotKey);
  const index = cages.indexOf(slotKey);
  return index < 0 ? undefined : index + 1;
}

function optionalIndex(room: CanonicalAuthoredRoom, slotKey: string): number | undefined {
  const slots = [
    ...(room.fieldsOptionalRewards ?? []),
    ...(room.unresolvedFieldsOptionalRewards ?? []),
  ].map((reward) => reward.slotKey);
  const index = slots.indexOf(slotKey);
  return index < 0 ? undefined : index + 1;
}

/** Each played phase's encounter definition: recorded by the walk, else fixed by structure. */
function phaseEncounterKeys(
  room: CanonicalAuthoredRoom,
  history: readonly HistoryEvent[] | undefined,
): ReadonlyMap<string, string> {
  const owner = semanticAddressKey(room.origin);
  const keys = new Map(
    (room.structuralEncounterIdentities ?? []).map(
      (phase) => [phase.slotKey, phase.encounterKey] as const,
    ),
  );
  for (const event of history ?? [])
    if (event.kind === 'encounterRecorded' && semanticAddressKey(event.origin) === owner)
      keys.set(event.phaseKey, event.encounterKey);
  return keys;
}

function exitDoor(batch: CanonicalBatch | undefined, exitKey: string): number | undefined {
  const exit = batch?.targets.find(
    (target) => target.exit.kind === 'available' && target.exit.exitKey === exitKey,
  )?.exit;
  return exit?.kind === 'available' ? exit.index : undefined;
}

/**
 * The verb, subject and qualifiers of every action in one room, read from its
 * settled products: the walk's acquisitions where it reached them, the
 * authored rewards elsewhere.
 */
export function roomActionPhrases(input: RoomActionPhraseInput): RoomActionPhrases {
  const { catalog, room, batch, events } = input;
  const encounterKeys = phaseEncounterKeys(room, input.history);
  const acquisitionEvents = (source: SemanticAddress, role: string | undefined) => {
    const key = semanticAddressKey(source);
    return (events ?? []).filter(
      (
        event,
      ): event is Extract<
        RewardEvent,
        { readonly kind: 'concreteAcquisition' | 'conversionToGold' | 'artificerConversion' }
      > =>
        (event.kind === 'concreteAcquisition' ||
          event.kind === 'conversionToGold' ||
          event.kind === 'artificerConversion') &&
        semanticAddressKey(event.origin) === key &&
        (role === undefined || event.acquisition.role === role),
    );
  };
  const replacementOffer = (source: SemanticAddress, role: string) => {
    const entryKey = artificerReplacementEntryKey(source, role);
    for (const site of Object.values(room.acquisitionSites)) {
      const entry = site.entries[entryKey];
      if (entry !== undefined && entry !== null) return entry.offer;
    }
    return undefined;
  };

  /**
   * Taking a reward: its verb follows the walk's conversion (or the authored
   * disposition past the walk), its subject the reward the walk acquired, or
   * the consumable Forfeit replaced it with as it spawned.
   */
  const acquire = (
    row: RoomActionRow,
    authored:
      | {
          readonly offer: ResolvedRewardOffer;
          readonly takenPairRole?: string;
          readonly dispositionByAcquisitionRole?: Readonly<
            Record<string, { readonly kind: DispositionKind }>
          >;
        }
      | null
      | undefined,
    qualifiers: ActionQualifiers = {},
  ): ActionPhrase => {
    const verb = roomActionVerb(row.reference);
    const { source, role } = rowSource(row);
    const reached = acquisitionEvents(source, role);
    const offer = reached[0]?.source.offer ?? authored?.offer;
    const dispositions = Object.entries(authored?.dispositionByAcquisitionRole ?? {}).filter(
      ([key]) => role === undefined || key === role,
    );
    const converted = (kind: DispositionKind) =>
      reached.length > 0
        ? reached.some(
            (event) =>
              event.kind === (kind === 'timePiece' ? 'conversionToGold' : 'artificerConversion'),
          )
        : dispositions.some(([, disposition]) => disposition.kind === kind);
    if (offer === undefined) return phrase(verb, undefined, qualifiers);
    // The pickup Forfeit replaced as it spawned is its consumable, not the reward it showed.
    const key = semanticAddressKey(source);
    const forfeit = (events ?? []).find(
      (event): event is Extract<RewardEvent, { readonly kind: 'rewardForfeited' }> =>
        event.kind === 'rewardForfeited' && semanticAddressKey(event.origin) === key,
    );
    const shown: ReturnType<typeof rewardSubject> =
      forfeit === undefined
        ? rewardSubject(catalog, offer, role, authored?.takenPairRole)
        : {
            subject: frozen({ kind: 'reward', rewardType: forfeit.replacementRewardType }),
            qualifiers: {},
          };
    const all = { ...shown.qualifiers, ...qualifiers };
    if (converted('timePiece')) return phrase('goldify', shown.subject, all);
    if (converted('artificer')) {
      const transformed = reached.find((event) => event.kind === 'artificerConversion');
      const artificerRole =
        role ?? dispositions.find(([, disposition]) => disposition.kind === 'artificer')?.[0];
      const result =
        transformed?.kind === 'artificerConversion'
          ? transformed.replacement
          : artificerRole === undefined
            ? undefined
            : replacementOffer(source, artificerRole);
      return phrase('transform', shown.subject, {
        ...all,
        ...(result === undefined ? {} : { result: resultSubject(catalog, result) }),
      });
    }
    // A delivered boon's rarity follows when it is opened, which no phrase knows.
    const boosted =
      verb === 'collect' &&
      forfeit === undefined &&
      offer.payload?.kind === 'BoonSource' &&
      shown.qualifiers.hiddenGod === undefined &&
      row.sourceFamily?.kind !== 'hermesShrineDelivery' &&
      roomBoostsLoot(catalog, room);
    return phrase(verb, shown.subject, boosted ? { ...all, quality: 'boosted' } : all);
  };

  // A reroll names what its target showed before it: the first draw, then each earlier
  // press; nothing once an earlier press on it is unset.
  const shownBefore = new Map<string, ResolvedRewardOffer | null>();
  const rerollPhrase = (reference: Extract<RoomActionReference, { kind: 'reroll' }>) => {
    const press = room.rerollPresses?.get(reference.rerollId);
    const target = press?.target ?? reference.target;
    let first: ResolvedRewardOffer | undefined;
    let place: ActionPlace | undefined;
    if (target.kind === 'wheelOffer') {
      const offer = room.rewardWheels
        ?.find((wheel) => wheel.wheelKey === target.wheelKey)
        ?.offers.find((candidate) => candidate.offerKey === target.offerKey);
      first = offer === undefined ? undefined : firstDraw(offer);
      place = frozen({ kind: 'wheelOffer', wheelKey: target.wheelKey, offerKey: target.offerKey });
    } else {
      const door = batch?.targets.find(
        (candidate) =>
          candidate.origin.exitKey === target.exitKey &&
          candidate.room.occurrenceId === target.occurrenceId,
      );
      const index = exitDoor(batch, target.exitKey);
      if (target.kind === 'cage') {
        // The cage the game picked is known once the press's target holds its result.
        const slotKey = 'slotKey' in target ? (target.slotKey as string) : undefined;
        const cage = door?.room.localRewards?.find(
          (reward) => reward.groupKey === 'cages' && reward.slotKey === slotKey,
        );
        first = cage === undefined ? undefined : firstDraw(cage);
        const cageNumber =
          door === undefined || slotKey === undefined ? undefined : cageIndex(door.room, slotKey);
        place =
          index === undefined || cageNumber === undefined
            ? undefined
            : frozen({ kind: 'doorCage', door: index, cage: cageNumber });
      } else {
        const incoming = door?.room.incomingReward;
        first = incoming === undefined ? undefined : firstDraw(incoming);
        place = index === undefined ? undefined : frozen({ kind: 'door', index });
      }
    }
    const targetKey = JSON.stringify(target);
    const seen = shownBefore.has(targetKey) ? (shownBefore.get(targetKey) ?? undefined) : first;
    shownBefore.set(targetKey, press?.result ?? null);
    return phrase(
      roomActionVerb(reference),
      seen === undefined ? undefined : resultSubject(catalog, seen),
      {
        ...(place === undefined ? {} : { place }),
        ...(press?.result === undefined ? {} : { result: resultSubject(catalog, press.result) }),
      },
    );
  };

  const order = room.roomActions.order;
  const rowPhrase = (row: RoomActionRow): ActionPhrase => {
    const reference = row.reference;
    const verb = roomActionVerb(reference);
    switch (reference.kind) {
      case 'collectRequiredReward':
        return phrase(
          verb,
          room.requiredReward === undefined
            ? undefined
            : frozen({ kind: 'requiredDrop', dropKey: room.requiredReward.consumableKey }),
          {},
        );
      case 'completeFieldsCage': {
        const attachment = room.encounterPhases.find(
          (phase) => phase.slotKey === reference.phaseKey,
        )?.rewardAttachment;
        const slotKey = attachment?.kind === 'localReward' ? attachment.slotKey : undefined;
        const reward = room.localRewards?.find(
          (candidate) => candidate.groupKey === 'cages' && candidate.slotKey === slotKey,
        );
        const index = slotKey === undefined ? undefined : cageIndex(room, slotKey);
        const place =
          index === undefined ? {} : { place: frozen({ kind: 'cage' as const, index }) };
        if (reward === undefined)
          return phrase(
            verb,
            index === undefined ? undefined : frozen({ kind: 'cage', index }),
            place,
          );
        const shown = rewardSubject(catalog, reward.offer);
        return phrase(verb, shown.subject, { ...shown.qualifiers, ...place });
      }
      case 'interactIncomingReward':
        return acquire(row, room.incomingReward);
      case 'interactLocalReward': {
        const cage = reference.groupKey === 'cages';
        const index = cage
          ? cageIndex(room, reference.slotKey)
          : optionalIndex(room, reference.slotKey);
        const reward = [...(room.localRewards ?? []), ...(room.fieldsOptionalRewards ?? [])].find(
          (candidate) =>
            candidate.groupKey === reference.groupKey && candidate.slotKey === reference.slotKey,
        );
        return acquire(
          row,
          reward,
          index === undefined
            ? {}
            : { place: frozen({ kind: cage ? ('cage' as const) : ('optional' as const), index }) },
        );
      }
      case 'chooseRewardWheel': {
        const picked = room.rewardWheels
          ?.find((wheel) => wheel.wheelKey === reference.wheelKey)
          ?.offers.find((offer) => offer.picked);
        const place = { place: frozen({ kind: 'wheel' as const, wheelKey: reference.wheelKey }) };
        if (picked === undefined) return phrase(verb, undefined, place);
        const shown = rewardSubject(catalog, picked.offer);
        return phrase(verb, shown.subject, { ...shown.qualifiers, ...place });
      }
      case 'interactWheelReward':
        return acquire(
          row,
          room.rewardWheels
            ?.find((wheel) => wheel.wheelKey === reference.wheelKey)
            ?.offers.find((offer) => offer.picked),
          { place: frozen({ kind: 'wheel', wheelKey: reference.wheelKey }) },
        );
      case 'interactShopOffer': {
        const offer = room.entryState?.offers.find(
          (candidate) => candidate.offerKey === reference.offerKey,
        );
        const profile =
          room.entryState === undefined
            ? undefined
            : catalog.rewards.shops.byKey[room.entryState.profileKey];
        const slotIndex =
          profile?.slots.values.findIndex((slot) => slot.key === reference.offerKey) ?? -1;
        const option =
          offer?.optionKey === null || offer?.optionKey === undefined
            ? undefined
            : profile?.groups.values
                .flatMap((group) => group.options.values)
                .find((candidate) => candidate.key === offer.optionKey);
        return acquire(row, offer, {
          ...(slotIndex < 0 ? {} : { slot: slotIndex + 1 }),
          ...(option?.boonRarityOverride === undefined ? {} : { quality: 'boosted' as const }),
        });
      }
      case 'interactInfernalContractPedestal':
        return acquire(row, room.infernalContractPedestal);
      case 'purchaseStygianWellOffer': {
        const itemKey = stygianWellGenerationItemKey(room, reference.generationKey);
        const twist = stygianWellGenerationTwistResultKey(room, reference.generationKey);
        const stocked = stygianWellGenerationSlot(room, reference.generationKey);
        const slot = stocked === undefined ? -1 : STYGIAN_WELL_SLOT_KEYS.indexOf(stocked.slotKey);
        return phrase(
          verb,
          itemKey === null || itemKey === undefined
            ? undefined
            : frozen({ kind: 'shopItem', itemKey }),
          {
            ...(slot < 0 ? {} : { slot: slot + 1 }),
            ...(stocked?.rollNumber === undefined || stocked.rollNumber < 2
              ? {}
              : { roll: stocked.rollNumber }),
            ...(reference.generationKey === 'travelDealRefill'
              ? { origin: frozen({ kind: 'travelDeal' as const }) }
              : {}),
            ...(twist === null || twist === undefined
              ? {}
              : { result: frozen({ kind: 'shopItem' as const, itemKey: twist }) }),
          },
        );
      }
      case 'purchaseHermesShrineOffer':
      case 'rushHermesShrineOffer': {
        const slotKey = hermesShrineInitialSlotKey(reference.generationKey);
        const offer =
          slotKey === undefined
            ? room.hermesShrine?.travelDealRefill?.offer
            : room.hermesShrine?.offerBySlot[slotKey];
        const qualifiers: ActionQualifiers =
          slotKey === undefined
            ? { origin: frozen({ kind: 'travelDeal' }) }
            : { slot: ['first', 'secondLeft', 'secondRight'].indexOf(slotKey) + 1 };
        if (offer === null || offer === undefined) return phrase(verb, undefined, qualifiers);
        const shown = rewardSubject(catalog, offer);
        return phrase(verb, shown.subject, { ...shown.qualifiers, ...qualifiers });
      }
      case 'sellPurgingPoolTrait': {
        const rollKey = purgingPoolSaleRollKey(reference);
        const traitKey = purgingPoolRollTraitKey(room, rollKey, reference.slotKey);
        const rerollIndex =
          rollKey === INITIAL_ROLL_KEY
            ? -1
            : purgingPoolRerolls(order).findIndex((reroll) => reroll.rerollId === rollKey);
        return phrase(
          verb,
          traitKey === null || traitKey === undefined
            ? undefined
            : frozen({ kind: 'trait', traitKey }),
          {
            slot: PURGING_POOL_SLOT_KEYS.indexOf(reference.slotKey) + 1,
            ...(rerollIndex < 0 ? {} : { roll: rerollIndex + 2 }),
          },
        );
      }
      case 'rerollStygianWell':
      case 'rerollPurgingPool': {
        const well = reference.kind === 'rerollStygianWell';
        const index = (well ? stygianWellRerolls(order) : purgingPoolRerolls(order)).findIndex(
          (reroll) => reroll.rerollId === reference.rerollId,
        );
        return phrase(
          verb,
          frozen({ kind: 'object', object: well ? 'stygianWell' : 'purgingPool' }),
          index < 0 ? {} : { roll: index + 2 },
        );
      }
      case 'interactEncounter': {
        const encounterKey = encounterKeys.get(reference.phaseKey);
        const definition =
          encounterKey === undefined ? undefined : catalog.encounterDefinitions.byKey[encounterKey];
        const npcKey = definition === undefined ? undefined : encounterNpcKey(definition);
        return phrase(verb, npcKey === undefined ? undefined : frozen({ kind: 'npc', npcKey }), {});
      }
      case 'interactGorgon':
        return phrase(verb, frozen({ kind: 'npc', npcKey: 'Athena' }), {});
      case 'interactEris':
        return phrase(verb, frozen({ kind: 'npc', npcKey: 'Eris' }), {});
      case 'interactAcquisitionEntry': {
        const entry = room.acquisitionSites[reference.siteKey]?.entries[reference.entryKey];
        const from = origin(row.sourceFamily);
        return acquire(row, entry, from === undefined ? {} : { origin: from });
      }
      case 'useFountain':
        return phrase(
          verb,
          frozen({ kind: 'object', object: 'fountain' }),
          room.fountainRarityResult === undefined
            ? {}
            : { phialTrait: room.fountainRarityResult.targetTraitKey },
        );
      case 'interactKeepsakeRack':
        return phrase(
          verb,
          frozen({ kind: 'object', object: 'keepsakeRack' }),
          room.keepsakeRack === undefined ? {} : { keepsakeKey: room.keepsakeRack.keepsakeKey },
        );
      case 'interactChallengeSwitch': {
        const observed = room.challengeSwitch;
        const switchKind =
          observed === undefined
            ? undefined
            : catalog.challengeSwitches.variants.byKey[observed.variantKey]?.switchKind;
        return phrase(
          verb,
          frozen({
            kind: 'object',
            object: 'challengeSwitch',
            ...(switchKind === undefined ? {} : { switchKind }),
          }),
          observed?.outcome === null || observed?.outcome === undefined
            ? {}
            : { outcome: observed.outcome },
        );
      }
      case 'unlockExit': {
        const index = exitDoor(batch, reference.exitKey);
        return phrase(verb, index === undefined ? undefined : frozen({ kind: 'door', index }), {});
      }
      case 'reroll':
        return rerollPhrase(reference);
    }
  };

  // Presses read in the order the room makes them, so each names what it rerolled.
  const rows = [...room.roomActionRoster.rows].sort(
    (left, right) =>
      (left.rank ?? Number.MAX_SAFE_INTEGER) - (right.rank ?? Number.MAX_SAFE_INTEGER),
  );
  const phrases = new Map(rows.map((row) => [row.key, rowPhrase(row)] as const));
  const exit = roomExitPhrase(catalog, room, batch, input.runStates);
  return frozen({
    rows: new Map(room.roomActionRoster.rows.map((row) => [row.key, phrases.get(row.key)!])),
    ...(exit === undefined ? {} : { exit }),
  });
}

/** Choosing the room's door: absent where the room leaves through one fixed continuation. */
function roomExitPhrase(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  batch: CanonicalBatch | undefined,
  runStates: readonly RunStateSnapshot[] | undefined,
): ActionPhrase | undefined {
  if (batch === undefined) return undefined;
  const automatic =
    batch.targets.length === 1 &&
    batch.additional.length === 0 &&
    batch.targets[0]?.exit.kind === 'available' &&
    batch.targets[0].exit.behavior.kind === 'automaticHostContinuation';
  if (automatic) return undefined;
  const routeKey = room.origin.routeKey;
  const declaration = routeRoomDeclaration(catalog.rooms.byKey[room.gameName], routeKey);
  const doorsOpen = runStates?.find(
    (state) => semanticAddressKey(state.owner) === semanticAddressKey(batch.origin),
  );
  const chosen = (
    door: ActionDoor,
    physical: ChosenDoor['door'] | undefined,
    destination: CanonicalAuthoredRoom,
    clockworkGoalsRemaining?: number,
    art?: DoorGuidePreview,
  ): ActionPhrase => {
    const drawn =
      physical === undefined
        ? {}
        : doorShows(catalog, {
            routeKey,
            sourceGameName: room.gameName,
            door: physical,
            room: destination,
            offer: destination.incomingReward?.offer,
            rewardsHidden: doorsOpen !== undefined && runStateHidesDoorRewards(catalog, doorsOpen),
            ...(clockworkGoalsRemaining === undefined ? {} : { clockworkGoalsRemaining }),
          });
    const { subject, qualifiers } = chosenDoor(
      door,
      art === undefined ? drawn : { ...drawn, preview: art },
    );
    return phrase('go', subject, qualifiers);
  };
  const additional = batch.additional.find((continuation) => continuation.picked);
  if (additional !== undefined)
    // A Chaos gate or Contract door is its own art, whatever its preview draws.
    return chosen(
      { additional: additional.key },
      declaration?.additionalExits.find((exit) => exit.key === additional.key)?.physicalExit,
      additional.room,
      undefined,
      additional.key === 'chaos' ? 'chaosGate' : 'zagreusContract',
    );
  if (batch.selectedExitKey === null) return undefined;
  const target = batch.targets.find(
    (candidate) =>
      candidate.exit.kind === 'available' && candidate.exit.exitKey === batch.selectedExitKey,
  );
  if (target === undefined || target.exit.kind !== 'available') return phrase('go', undefined, {});
  const exitIndex = target.exit.index;
  return chosen(
    { index: exitIndex, ...minibossMark(catalog, target.room) },
    declaration?.exits.find((exit) => exit.index === exitIndex),
    target.room,
    clockworkDoorGoalsRemaining(batch, target),
  );
}

/** One Hub action with its semantic owner. */
export interface HubActionPhrase {
  readonly owner: SemanticAddress;
  readonly phrase: ActionPhrase;
}

/**
 * Every Hub action in the order the stays make them: within each stay its
 * rerolls before the fountain, the fountain, its rerolls after it, then the
 * stay's room visit.
 */
export function hubActionPhrases(
  catalog: Catalog,
  hub: CanonicalHubDecision,
): readonly HubActionPhrase[] {
  // As in a room: nothing once an earlier press on the slot is unset.
  const shown = new Map<string, ResolvedRewardOffer | null>();
  const progression = catalog.biomeLayouts.byKey[hub.origin.biomeKey]?.progression;
  const boardSlots = progression?.kind === 'hub' ? progression.slots : undefined;
  const reroll = (press: CanonicalHubDecision['rerolls'][number]): HubActionPhrase => {
    const incoming = hub.board.targets.find((target) => target.hubSlotKey === press.hubSlotKey)
      ?.room.incomingReward;
    const seen = shown.has(press.hubSlotKey)
      ? (shown.get(press.hubSlotKey) ?? undefined)
      : incoming === undefined
        ? undefined
        : firstDraw(incoming);
    shown.set(press.hubSlotKey, press.reward ?? null);
    return frozen({
      owner: press.origin,
      phrase: phrase('reroll', seen === undefined ? undefined : resultSubject(catalog, seen), {
        place: frozen({ kind: 'hubSlot', hubSlotKey: press.hubSlotKey }),
        ...(press.reward === undefined ? {} : { result: resultSubject(catalog, press.reward) }),
      }),
    });
  };
  const fountain = hub.fountain;
  const phrases: HubActionPhrase[] = [];
  for (let stay = 0; stay <= hub.visits.length; stay += 1) {
    const rerolls = hub.rerolls.filter((press) => press.precedingVisitCount === stay);
    phrases.push(...rerolls.filter((press) => !press.afterFountain).map(reroll));
    if (fountain?.precedingVisitCount === stay)
      phrases.push(
        frozen({
          owner: fountain.origin,
          phrase: phrase(
            'use',
            frozen({ kind: 'object', object: 'fountain' }),
            fountain.fountainRarityResult === undefined
              ? {}
              : { phialTrait: fountain.fountainRarityResult.targetTraitKey },
          ),
        }),
      );
    phrases.push(...rerolls.filter((press) => press.afterFountain).map(reroll));
    const visit = hub.visits[stay];
    if (visit === undefined) continue;
    const slotKey = visit.target.hubSlotKey;
    const incoming = visit.target.room.incomingReward;
    const slot = boardSlots?.find((candidate) => candidate.slotKey === slotKey);
    // The board door shows its last press's draw, else its first draw.
    const offer = shown.has(slotKey)
      ? (shown.get(slotKey) ?? undefined)
      : incoming === undefined
        ? undefined
        : firstDraw(incoming);
    const shows =
      slot === undefined
        ? {}
        : doorShows(catalog, {
            routeKey: hub.origin.routeKey,
            sourceGameName: hub.room.gameName,
            door: { preview: slot.doorPreview },
            room: visit.target.room,
            offer,
            // No Run State is captured where the board draws its doors.
            rewardsHidden: false,
          });
    const { subject, qualifiers } = chosenDoor(
      {
        hubSlotKey: slotKey,
        ...(slot?.roomNumber === undefined ? {} : { roomNumber: slot.roomNumber }),
        ...minibossMark(catalog, visit.target.room),
      },
      shows,
    );
    phrases.push(frozen({ owner: visit.origin, phrase: phrase('go', subject, qualifiers) }));
  }
  return frozen(phrases);
}

/** Choosing one side room from its main room, keyed by its side slot's owner. */
export interface LocalVisitPhrase {
  readonly owner: SemanticAddress;
  readonly phrase: ActionPhrase;
}

/** Choosing each side room a Hub visit enters, in visit order, from its main room. */
export function localVisitPhrases(
  catalog: Catalog,
  visit: CanonicalHubVisit,
): readonly LocalVisitPhrase[] {
  const parent = visit.target.room;
  const group = routeRoomDeclaration(
    catalog.rooms.byKey[parent.gameName],
    parent.origin.routeKey,
  )?.localChildren.find((child) => child.kind === 'fixedRoomSlots');
  return frozen(
    visit.enteredLocalRooms.map((local) => {
      const shows =
        group?.kind === 'fixedRoomSlots'
          ? doorShows(catalog, {
              routeKey: parent.origin.routeKey,
              sourceGameName: parent.gameName,
              door: { preview: group.doorPreview },
              room: local,
              offer: local.incomingReward?.offer,
              // No Run State is captured where side doors open.
              rewardsHidden: false,
            })
          : {};
      const { subject, qualifiers } = chosenDoor({ localSlotKey: local.localVisit.slotKey }, shows);
      return frozen({
        owner: local.localVisit.origin,
        phrase: phrase('go', subject, qualifiers),
      });
    }),
  );
}

function evaluatedBiome(assembly: ProjectEvaluationAssembly, routeKey: string, biomeKey: string) {
  const biome = candidateBiome(assembly.evaluation, routeKey, biomeKey);
  return biome === undefined
    ? undefined
    : {
        biome,
        events: 'rewards' in biome ? biome.rewards.frontier?.events : undefined,
        history: 'history' in biome ? biome.history.events : undefined,
        runStates: 'rewards' in biome ? biome.rewards.runStateSnapshots : undefined,
        decisions:
          'snapshot' in biome ? biome.snapshot.decisions : biome.materializedPrefix.decisions,
      };
}

/**
 * Each action of one room the evaluation holds, told as a verb, subject and
 * qualifiers, keyed by its row key, with the room's door choice. Undefined for
 * a room the evaluation does not hold.
 */
export function roomActionPhrasesForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): RoomActionPhrases | undefined {
  const evaluated = evaluatedBiome(assembly, occurrence.routeKey, occurrence.biomeKey);
  if (evaluated === undefined) return undefined;
  const key = semanticAddressKey(occurrence);
  const room = candidateBiomeRooms(evaluated.biome).find(
    (candidate) => semanticAddressKey(candidate.origin) === key,
  );
  if (room === undefined) return undefined;
  const batch = evaluated.decisions.find(
    (decision): decision is CanonicalBatch =>
      decision.kind === 'batch' && semanticAddressKey(decision.parent.origin) === key,
  );
  return roomActionPhrases({
    catalog,
    room,
    batch,
    events: evaluated.events,
    history: evaluated.history,
    runStates: evaluated.runStates,
  });
}

/** Each action of one Hub the evaluation holds, in stay order; undefined for one it does not. */
export function hubActionPhrasesForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  hub: HubDecisionAddress,
): readonly HubActionPhrase[] | undefined {
  const evaluated = evaluatedBiome(assembly, hub.routeKey, hub.biomeKey);
  const decision = evaluated?.decisions.find(
    (candidate): candidate is CanonicalHubDecision =>
      candidate.kind === 'hub' && semanticAddressKey(candidate.origin) === semanticAddressKey(hub),
  );
  return decision === undefined ? undefined : hubActionPhrases(catalog, decision);
}
