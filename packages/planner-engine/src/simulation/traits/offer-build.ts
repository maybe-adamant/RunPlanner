import type {
  BoonRarityOverride,
  FirstRunTraitOfferRule,
  RoomDeclaration,
  TraitRarity,
} from '../../catalog-schema';
import type { TraitOfferSourceContext } from './offer-domain';

/** What a trait-offer build reads from the room its loot lies in (build audit, Room facts). */
export interface RoomOfferFacts {
  readonly blockGiftBoons: boolean;
  readonly boonRarityOverride?: BoonRarityOverride;
  /** The forced first-run loot table, present only on the route its rule names. */
  readonly firstRunOffer?: Pick<FirstRunTraitOfferRule, 'traitKeys' | 'rarity'>;
}

export type RoomOfferFact = keyof RoomOfferFacts;

/** The room facts of one room declaration on one route. */
export function roomOfferFacts(
  room: Pick<RoomDeclaration, 'blockGiftBoons' | 'boonRarityOverride' | 'firstRunOffer'>,
  routeKey: string,
): RoomOfferFacts {
  const firstRun = room.firstRunOffer;
  return Object.freeze({
    blockGiftBoons: room.blockGiftBoons,
    ...(room.boonRarityOverride === undefined
      ? {}
      : { boonRarityOverride: room.boonRarityOverride }),
    ...(firstRun === undefined || firstRun.routeKey !== routeKey
      ? {}
      : {
          firstRunOffer: Object.freeze({ traitKeys: firstRun.traitKeys, rarity: firstRun.rarity }),
        }),
  });
}

/** What a build reads from the loot itself, set by the contact that creates it (build audit, Offer source facts). */
export interface OfferSourceFacts {
  /** The declaration-resolved provider, where the loot's screen does not name it. */
  readonly providerKey?: string;
  readonly itemOverride?: BoonRarityOverride;
  /** `IgnoreTempRarityBonus`: only unlimited rarity bonuses count. */
  readonly suppressTemporaryBoonRarity?: boolean;
  /** An appearance rarity resolved by the source, outside the fresh-offer domain. */
  readonly freshRarityOverride?: TraitRarity;
  /** Gorgon's reached ledger realization. */
  readonly gorgonResolvedRarity?: TraitRarity;
  /** `IgnoreStackBoost`. */
  readonly stackBoostsSuppressed?: boolean;
  readonly ordinarySlotReplacement?: 'forbidden';
  /** The room facts this loot's builds read; absent, they read every one. */
  readonly roomFactsRead?: readonly RoomOfferFact[];
  /**
   * `IgnoreRoomRarityBonus` the loot is created with: a delivered box passes its
   * mark to the god it unwraps (StoreLogic.lua:1340).
   */
  readonly ignoresRoomRarity?: true;
}

/** Which build of a loot is in force when its screen opens (build audit, Build kinds and triggers). */
export type TraitOfferBuildKind = 'spawn' | 'closeRebuild' | 'openRebuild';

/** What a producer passes to its loot's spawn build alone (build audit, Per-source build paths). */
export interface TraitOfferSpawnArguments {
  readonly blockRarities?: readonly TraitRarity[];
}

/** Flags a loot keeps across its later builds (build audit, Pickup marks). */
export interface TraitOfferMarks {
  /** `IgnoreRoomRarityBonus`, set on a countdown or flush delivery after its spawn build. */
  readonly ignoresRoomRarity?: true;
}

/** The build a screen opens on and what that build read from its own loot. */
export interface TraitOfferBuildInForce {
  readonly kind: TraitOfferBuildKind;
  /** The spawn build's `BlockRarities`; no rebuild passes it. */
  readonly blockRarities?: readonly TraitRarity[];
  readonly ignoresRoomRarity?: true;
}

/** The explicit inputs of one loot's build: its room's facts and its own. */
export interface TraitOfferBuild {
  readonly room?: RoomOfferFacts;
  readonly source?: OfferSourceFacts;
}

/** A loot built from its room's facts alone. */
export function roomTraitOfferBuild(room: RoomOfferFacts): TraitOfferBuild {
  return Object.freeze({ room });
}

/**
 * The one rule joining a build's room facts, source facts, the Devotion
 * argument and the build in force into the source a screen is judged against.
 * A loot with no build in force is built as it opens.
 */
export function traitOfferBuildSource(
  build: TraitOfferBuild | undefined,
  devotionNoDuo: boolean,
  inForce?: TraitOfferBuildInForce,
): TraitOfferSourceContext {
  const source = build?.source ?? {};
  const reads = (fact: RoomOfferFact) =>
    source.roomFactsRead === undefined || source.roomFactsRead.includes(fact);
  const room = build?.room;
  const ignoresRoom = source.ignoresRoomRarity === true || inForce?.ignoresRoomRarity === true;
  const roomOverride =
    reads('boonRarityOverride') && !ignoresRoom ? room?.boonRarityOverride : undefined;
  const firstRun = reads('firstRunOffer') ? room?.firstRunOffer : undefined;
  const freshRarityOverride = source.freshRarityOverride ?? firstRun?.rarity;
  return Object.freeze({
    ...(devotionNoDuo ? { devotionNoDuo: true } : {}),
    ...(inForce?.blockRarities === undefined ? {} : { blockRarities: inForce.blockRarities }),
    ...(room !== undefined && reads('blockGiftBoons') && room.blockGiftBoons
      ? { blockGiftBoons: true }
      : {}),
    ...(roomOverride === undefined ? {} : { boonRarityRoomOverride: roomOverride }),
    ...(source.itemOverride === undefined ? {} : { boonRarityItemOverride: source.itemOverride }),
    ...(firstRun === undefined ? {} : { firstRunTraitKeys: firstRun.traitKeys }),
    ...(freshRarityOverride === undefined ? {} : { freshRarityOverride }),
    ...(source.gorgonResolvedRarity === undefined
      ? {}
      : { gorgonResolvedRarity: source.gorgonResolvedRarity }),
    ...(source.providerKey === undefined ? {} : { resolvedProviderKey: source.providerKey }),
    ...(source.ordinarySlotReplacement === undefined
      ? {}
      : { ordinarySlotReplacement: source.ordinarySlotReplacement }),
    ...(source.stackBoostsSuppressed === true ? { stackBoostsSuppressed: true } : {}),
    ...(source.suppressTemporaryBoonRarity === true ? { suppressTemporaryBoonRarity: true } : {}),
  });
}
