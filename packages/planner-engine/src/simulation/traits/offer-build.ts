import type {
  BoonRarityOverride,
  Catalog,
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
  /** The room's chosen reward is a Trial (`ChosenRewardType == "Devotion"`). */
  readonly devotionRoom: boolean;
}

/** The room facts of one room declaration on one route, holding its chosen reward. */
export function roomOfferFacts(
  catalog: Pick<Catalog, 'traitOfferContexts'>,
  room: Pick<RoomDeclaration, 'blockGiftBoons' | 'boonRarityOverride' | 'firstRunOffer'>,
  routeKey: string,
  chosenRewardType: string | undefined,
): RoomOfferFacts {
  const firstRun = room.firstRunOffer;
  const devotionRewardType = catalog.traitOfferContexts.byKey.devotionRoom?.roomRewardType;
  return Object.freeze({
    blockGiftBoons: room.blockGiftBoons,
    devotionRoom: chosenRewardType !== undefined && chosenRewardType === devotionRewardType,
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
  /**
   * The roles whose loot is created with `IgnoreRoomRarityBonus`: a delivered box
   * passes its mark to the god it unwraps (StoreLogic.lua:1340).
   */
  readonly rolesIgnoringRoomRarity?: readonly string[];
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
  /** An earlier build was forced Common, and `ForceCommon` is never cleared (TraitLogic.lua:1767). */
  readonly forceCommon?: true;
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
 * The one rule joining a build's room facts, source facts and the build in
 * force into the source the screen of the loot's `role` is judged against.
 * Every build reads every fact of the room it lies in. A loot with no build in
 * force is built as it opens.
 */
export function traitOfferBuildSource(
  build: TraitOfferBuild | undefined,
  role: string | undefined,
  inForce?: TraitOfferBuildInForce,
): TraitOfferSourceContext {
  const source = build?.source ?? {};
  const room = build?.room;
  const ignoresRoom =
    (role !== undefined && source.rolesIgnoringRoomRarity?.includes(role) === true) ||
    inForce?.ignoresRoomRarity === true;
  const roomOverride = ignoresRoom ? undefined : room?.boonRarityOverride;
  const firstRun = room?.firstRunOffer;
  const freshRarityOverride = source.freshRarityOverride ?? firstRun?.rarity;
  return Object.freeze({
    ...(room?.devotionRoom === true ? { devotionRoom: true } : {}),
    ...(inForce?.blockRarities === undefined ? {} : { blockRarities: inForce.blockRarities }),
    ...(room?.blockGiftBoons === true ? { blockGiftBoons: true } : {}),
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
    ...(inForce?.forceCommon === true ? { forceCommonMarked: true } : {}),
  });
}
