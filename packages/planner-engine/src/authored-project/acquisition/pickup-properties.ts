import type { Catalog } from '../../catalog-schema';
import type { ResolvedRewardOffer } from '../../reward-kernel';
import { resolveAcquisitionRole } from '../../reward-kernel/history';
import type { AcquisitionRoleAddress, BiomeAddress, TraitOfferOwnerAddress } from '../addresses';
import { semanticAddressKey } from '../addresses';
import type { AuthoredRewardState, RoomOccurrence } from '../model';
import {
  acquisitionSourceIsParticipating,
  authoredAcquisitionSources,
} from './acquisition-sources';
import { parseArtificerReplacementEntryKey } from './artificer';
import {
  parseClockedTraitGeneratedPickupEntryKey,
  parseEchoLastRewardPickupEntryKey,
  producerOwnedSiteKey,
  type SelectedPickupProducer,
} from './pickup-producers';
import {
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  parseSeaStarDuplicateSiteKey,
  roomRewardCannotDuplicate,
  seaStarDuplicateUsesFreshObject,
} from './sea-star';
import {
  HERMES_SHRINE_DELIVERY_SITE_KEY,
  parseHermesShrineDeliveryEntryKey,
} from '../hermes-shrine-delivery';
import { INFERNAL_CONTRACT_PEDESTAL_SITE_KEY } from '../infernal-contract-pedestal';
import { ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY, TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../shop';

/**
 * The static properties one pickup carries, whatever the reached state: whether
 * Sea Star may copy it, the Artificer convert it and the Time Piece turn it to
 * gold, and whether it was bought. Each is the pickup's own permission; its
 * acquisition's declaration still judges it, and the walk adds the moment's
 * facts (Sea Star equipped, charges, Fated, the Barren card).
 */
export interface PickupProperties {
  readonly seaStar: boolean;
  readonly artificer: boolean;
  readonly goldify: boolean;
  readonly paid: boolean;
}

/** A pickup no other pickup made, by how its producer placed it. */
export type PlacedPickup =
  | {
      readonly kind: 'drop';
      /** Its room's encounter spawns it with `CanDuplicate` cleared. */
      readonly encounterUnduplicable?: boolean;
    }
  /** A store item bought with gold; the store clears its `CanDuplicate`. */
  | { readonly kind: 'purchase' }
  /** Echo's replay of the room's last reward, which the Artificer never converts. */
  | { readonly kind: 'echoReplay' };

/** How the game makes a new pickup, or a new role, from another. */
export type PickupTransformation =
  /** Sea Star's copy of loot: a fresh object. */
  | 'seaStarFresh'
  /** Sea Star's copy of a consumable: the same object, used again. */
  | 'seaStarSameObject'
  | 'artificer'
  /** A store's free item: the Contract pedestal's, or Gold Gold Gold's copy of a purchase. */
  | 'storeSpawn'
  | 'hermesDelivery'
  /** A Mystery Boon's hidden boon, revealed as the box opens. */
  | 'boxUnwrap';

/**
 * How a derived pickup's row participates: spawned as a required object, it
 * holds the doors only when it spawns before they open (`requiredBeforeDoors`);
 * otherwise it keeps its parent row's participation or takes its site's.
 */
export type PickupParticipationCarry = 'requiredBeforeDoors' | 'parent' | 'site';

interface PickupCarry {
  /** `parentCanDuplicate`: whether the parent's own acquisition can duplicate; only the Artificer reads it. */
  readonly properties: (parent: PickupProperties, parentCanDuplicate: boolean) => PickupProperties;
  readonly participation: PickupParticipationCarry;
}

/** Clocked trait pickups share one lifecycle and have no producer site. */
const CLOCKED_TRAIT_PICKUP_LIFECYCLE_KEY = 'GeneratedTraitPickup';

const DROP: PickupProperties = Object.freeze({
  seaStar: true,
  artificer: true,
  goldify: true,
  paid: false,
});
const PURCHASE: PickupProperties = Object.freeze({
  seaStar: false,
  artificer: true,
  goldify: true,
  paid: true,
});
/** A derived pickup whose parent is gone takes nothing. */
const ORPHAN: PickupProperties = Object.freeze({
  seaStar: false,
  artificer: false,
  goldify: false,
  paid: false,
});
/**
 * An entry no producer places, which no real plan holds: it takes nothing,
 * so an unrecognised producer is never granted every permission.
 */
export const UNPLACED: PickupProperties = Object.freeze({
  seaStar: false,
  artificer: false,
  goldify: false,
  paid: false,
});

/**
 * The closed carry table: what each transformation's new pickup carries from
 * its parent. Goldify is terminal: it leaves no pickup.
 */
export const PICKUP_CARRY: Readonly<Record<PickupTransformation, PickupCarry>> = Object.freeze({
  seaStarFresh: Object.freeze({
    properties: () =>
      Object.freeze({ seaStar: false, artificer: false, goldify: true, paid: false }),
    participation: 'requiredBeforeDoors',
  }),
  seaStarSameObject: Object.freeze({
    properties: (parent: PickupProperties) =>
      Object.freeze({
        seaStar: false,
        artificer: parent.artificer,
        goldify: parent.goldify,
        paid: parent.paid,
      }),
    participation: 'parent',
  }),
  artificer: Object.freeze({
    // Its redraw store holds no type the Artificer converts. The game spawns
    // it as a required object whatever its source was (GiftLogic.lua:29,
    // SpawnRoomReward), which holds only doors not yet open (RoomLogic.lua:3778).
    properties: (parent: PickupProperties, parentCanDuplicate: boolean) =>
      Object.freeze({
        seaStar: parent.seaStar && parentCanDuplicate,
        artificer: false,
        goldify: true,
        paid: false,
      }),
    participation: 'requiredBeforeDoors',
  }),
  storeSpawn: Object.freeze({
    properties: () =>
      Object.freeze({ seaStar: false, artificer: true, goldify: true, paid: false }),
    participation: 'site',
  }),
  hermesDelivery: Object.freeze({
    properties: () =>
      Object.freeze({ seaStar: false, artificer: true, goldify: true, paid: false }),
    participation: 'site',
  }),
  boxUnwrap: Object.freeze({
    // The hidden boon has no window of its own to turn it to gold.
    properties: () =>
      Object.freeze({ seaStar: true, artificer: false, goldify: false, paid: false }),
    participation: 'site',
  }),
});

export function placedPickupProperties(placed: PlacedPickup): PickupProperties {
  switch (placed.kind) {
    case 'drop':
      return placed.encounterUnduplicable === true
        ? Object.freeze({ ...DROP, seaStar: false })
        : DROP;
    case 'purchase':
      return PURCHASE;
    case 'echoReplay':
      return Object.freeze({ ...DROP, artificer: false });
  }
}

/**
 * A free drop a producer places: its spawn may clear `MetaConversionEligible`
 * (its binding blocks the Artificer) or `CanDuplicate` (its objects are exempt
 * from Sea Star), as Eris's, Nemesis's and Buried Treasure's do.
 */
export function producerDropProperties(
  catalog: Catalog,
  producerLifecycleKey: string,
  rewardType: string,
): PickupProperties {
  const producer = catalog.rewards.producerLifecycles.byKey[producerLifecycleKey];
  const blocksArtificer =
    producer?.rewardTypes.byKey[rewardType]?.acquisitionLifecycle.some(
      (binding) => binding.blocksArtificerConversion === true,
    ) === true;
  const exempt = producer?.duplicationExempt === true;
  return !blocksArtificer && !exempt
    ? DROP
    : Object.freeze({ ...DROP, seaStar: !exempt, artificer: !blocksArtificer });
}

/** The properties a transformation's new pickup carries from its parent's. */
export function derivedPickupProperties(
  transformation: Exclude<PickupTransformation, 'artificer'>,
  parent: PickupProperties,
): PickupProperties {
  return PICKUP_CARRY[transformation].properties(parent, false);
}

/**
 * The properties of an Artificer replacement of one parent role: it keeps the
 * parent's Sea Star only where the parent's own acquisition can duplicate
 * (GiftLogic.lua:34-36).
 */
export function artificerReplacementProperties(
  catalog: Catalog,
  parent: PickupProperties,
  parentOffer: ResolvedRewardOffer,
  acquisitionRole: string,
): PickupProperties {
  const acquisition = resolveAcquisitionRole(
    catalog.rewards,
    parentOffer,
    acquisitionRole,
    'roomRewardPickup',
  );
  return PICKUP_CARRY.artificer.properties(
    parent,
    catalog.rewards.acquisitions.byKey[acquisition.acquisition.gameName]?.canDuplicate === true,
  );
}

/** A store item's free spawn, which is never bought itself. */
export function storeSpawnPickupProperties(): PickupProperties {
  return derivedPickupProperties('storeSpawn', PURCHASE);
}

/** A Hermes Shrine purchase, delivered free to its host room. */
export function hermesDeliveryPickupProperties(): PickupProperties {
  return derivedPickupProperties('hermesDelivery', PURCHASE);
}

/**
 * One role's static answers: its pickup's properties (a box's hidden source
 * carries the box unwrap's) and-ed with what its acquisition declares. The
 * catalog's acquisition flags are read here, the producer's in
 * {@link producerDropProperties} and the parent's duplication flag in
 * {@link artificerReplacementProperties}.
 */
export interface PickupRoleStatic {
  readonly properties: PickupProperties;
  readonly canDuplicate: boolean;
  readonly artificerConversionEligible: boolean;
  readonly goldConversionEligible: boolean;
  /** The role has no window of its own to turn it to gold. */
  readonly blocksGoldConversion: boolean;
  readonly seaStar: boolean;
  readonly artificer: boolean;
  readonly goldify: boolean;
}

export function pickupRoleStatic(
  catalog: Catalog,
  properties: PickupProperties,
  offer: ResolvedRewardOffer,
  role: string,
  /** The concrete acquisition the role realizes. */
  acquisitionGameName: string,
): PickupRoleStatic {
  const rewardType = catalog.rewards.rewardTypes.byKey[offer.rewardType];
  const roleProperties =
    rewardType?.sourceResolution?.kind === 'acquisitionRole' &&
    rewardType.sourceResolution.role === role
      ? derivedPickupProperties('boxUnwrap', properties)
      : properties;
  const acquisition = catalog.rewards.acquisitions.byKey[acquisitionGameName];
  const canDuplicate = acquisition?.canDuplicate === true;
  const artificerConversionEligible = acquisition?.artificerConversionEligible === true;
  const goldConversionEligible = acquisition?.goldConversionEligible === true;
  const blocksGoldConversion =
    rewardType?.acquisitionRoles.byKey[role]?.blocksGoldConversion === true;
  const free = !roleProperties.paid;
  return Object.freeze({
    properties: roleProperties,
    canDuplicate,
    artificerConversionEligible,
    goldConversionEligible,
    blocksGoldConversion,
    seaStar: roleProperties.seaStar && canDuplicate && free,
    artificer: roleProperties.artificer && artificerConversionEligible && free,
    goldify: roleProperties.goldify && goldConversionEligible && !blocksGoldConversion && free,
  });
}

/** The pickups of one room an owner's properties are read from. */
export interface PickupRoom {
  readonly gameName: string;
  /** Whether the room's World Shop sells the `roomExit` entry of this key. */
  readonly sellsEntry: (entryKey: string) => boolean;
  /** The reward an owner of the room holds, by the owner's semantic key. */
  readonly source: (
    ownerKey: string,
  ) => { readonly owner: TraitOfferOwnerAddress; readonly reward: AuthoredRewardState } | undefined;
  /** The lifecycle of the producer that places a producer-owned site's entry. */
  readonly producerLifecycleKey: (siteKey: string, entryKey: string) => string | undefined;
}

/**
 * The properties of one owner's pickup, derived from how its producer placed
 * it or, for a derived pickup, from its parent's by the carry table.
 */
export function pickupPropertiesIn(
  catalog: Catalog,
  room: PickupRoom,
  owner: TraitOfferOwnerAddress,
): PickupProperties {
  switch (owner.kind) {
    case 'incomingReward':
      return placedPickupProperties({
        kind: 'drop',
        encounterUnduplicable: roomRewardCannotDuplicate(catalog, room.gameName),
      });
    case 'shopOffer':
      return PURCHASE;
    case 'infernalContractPedestal':
      return storeSpawnPickupProperties();
    case 'localReward':
    case 'rewardWheelOffer':
    case 'encounterPhase':
    case 'gorgonPhase':
      return DROP;
    case 'acquisitionEntry':
      break;
  }
  const siteKey = owner.site.pointKey;
  const entryKey = owner.entryKey;
  const seaStar = parseSeaStarDuplicateSiteKey(siteKey);
  if (seaStar !== undefined && entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY) {
    const parent = room.source(seaStar.sourceKey);
    if (
      parent === undefined ||
      parent.reward.dispositionByAcquisitionRole[seaStar.acquisitionRole] === undefined
    )
      return ORPHAN;
    return derivedPickupProperties(
      seaStarDuplicateUsesFreshObject(catalog, parent.reward, seaStar.acquisitionRole)
        ? 'seaStarFresh'
        : 'seaStarSameObject',
      pickupPropertiesIn(catalog, room, parent.owner),
    );
  }
  const artificer = parseArtificerReplacementEntryKey(entryKey);
  if (artificer !== undefined) {
    const parent = room.source(artificer.sourceKey);
    if (
      parent === undefined ||
      catalog.rewards.rewardTypes.byKey[parent.reward.offer.rewardType]?.acquisitionRoles.byKey[
        artificer.acquisitionRole
      ] === undefined
    )
      return ORPHAN;
    return artificerReplacementProperties(
      catalog,
      pickupPropertiesIn(catalog, room, parent.owner),
      parent.reward.offer,
      artificer.acquisitionRole,
    );
  }
  if (
    siteKey === HERMES_SHRINE_DELIVERY_SITE_KEY &&
    parseHermesShrineDeliveryEntryKey(entryKey) !== undefined
  )
    return hermesDeliveryPickupProperties();
  if (siteKey === INFERNAL_CONTRACT_PEDESTAL_SITE_KEY) return storeSpawnPickupProperties();
  // A trait's, Nemesis's, Heracles's, Eris's or a challenge switch's pickup is its producer's drop.
  if (producerOwnedSiteKey(siteKey)) {
    const producerLifecycleKey = room.producerLifecycleKey(siteKey, entryKey);
    const reward = room.source(semanticAddressKey(owner))?.reward;
    return producerLifecycleKey === undefined || reward === undefined
      ? DROP
      : producerDropProperties(catalog, producerLifecycleKey, reward.offer.rewardType);
  }
  if (siteKey === 'roomExit') {
    if (entryKey === ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY) return storeSpawnPickupProperties();
    if (parseEchoLastRewardPickupEntryKey(entryKey) !== undefined)
      return placedPickupProperties({ kind: 'echoReplay' });
    if (parseClockedTraitGeneratedPickupEntryKey(entryKey) !== undefined) {
      const reward = room.source(semanticAddressKey(owner))?.reward;
      return reward === undefined
        ? DROP
        : producerDropProperties(
            catalog,
            CLOCKED_TRAIT_PICKUP_LIFECYCLE_KEY,
            reward.offer.rewardType,
          );
    }
    if (room.sellsEntry(entryKey)) return PURCHASE;
  }
  // No producer places this entry: it takes nothing.
  return UNPLACED;
}

/** An authored room's pickups, as their properties read them. */
export function authoredPickupRoom(
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  /** The room's selected pickup producers. */
  producers: readonly SelectedPickupProducer[],
  routeStartIncoming?: AuthoredRewardState,
): PickupRoom {
  const sources = new Map<
    string,
    { readonly owner: TraitOfferOwnerAddress; readonly reward: AuthoredRewardState }
  >();
  for (const source of authoredAcquisitionSources(biome, occurrence, routeStartIncoming))
    sources.set(semanticAddressKey(source.acquisition.owner), {
      owner: source.acquisition.owner,
      reward: source.reward,
    });
  const shop = occurrence.state.kind === 'shop' ? occurrence.state.shop : undefined;
  return Object.freeze({
    gameName: occurrence.gameName,
    sellsEntry: (entryKey: string) =>
      shop !== undefined &&
      (Object.hasOwn(shop.offers, entryKey) ||
        (entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY && shop.travelDealRefill !== undefined)),
    source: (ownerKey: string) => sources.get(ownerKey),
    producerLifecycleKey: (siteKey: string, entryKey: string) =>
      producers.find(
        (producer) =>
          producer.siteKey === siteKey &&
          producer.pickups.some((pickup) => pickup.key === entryKey),
      )?.producerLifecycleKey,
  });
}

/** The properties of one authored owner's pickup in its room. */
export function authoredPickupProperties(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  producers: readonly SelectedPickupProducer[],
  owner: TraitOfferOwnerAddress,
  routeStartIncoming?: AuthoredRewardState,
): PickupProperties {
  return pickupPropertiesIn(
    catalog,
    authoredPickupRoom(biome, occurrence, producers, routeStartIncoming),
    owner,
  );
}

/**
 * The static answers of one authored acquisition role: the Sea Star command
 * takes a result only where they allow it.
 */
export function authoredPickupRoleStatic(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  producers: readonly SelectedPickupProducer[],
  acquisition: AcquisitionRoleAddress,
  reward: AuthoredRewardState,
  routeStartIncoming?: AuthoredRewardState,
): PickupRoleStatic {
  return pickupRoleStatic(
    catalog,
    authoredPickupProperties(
      catalog,
      biome,
      occurrence,
      producers,
      acquisition.owner,
      routeStartIncoming,
    ),
    reward.offer,
    acquisition.acquisitionRole,
    resolveAcquisitionRole(
      catalog.rewards,
      reward.offer,
      acquisition.acquisitionRole,
      'roomRewardPickup',
    ).acquisition.gameName,
  );
}

/**
 * Reattests a retained duplicate at its exact participating normal parent,
 * whose properties let Sea Star copy it.
 */
export function seaStarDuplicateSourceIsActive(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  producers: readonly SelectedPickupProducer[],
  siteKey: string,
  routeStartIncoming?: AuthoredRewardState,
): boolean {
  const parsed = parseSeaStarDuplicateSiteKey(siteKey);
  if (parsed === undefined) return false;
  const matched = authoredAcquisitionSources(biome, occurrence, routeStartIncoming).find(
    (candidate) =>
      semanticAddressKey(candidate.acquisition.owner) === parsed.sourceKey &&
      candidate.acquisition.acquisitionRole === parsed.acquisitionRole,
  );
  if (matched === undefined) return false;
  return (
    authoredPickupProperties(
      catalog,
      biome,
      occurrence,
      producers,
      matched.acquisition.owner,
      routeStartIncoming,
    ).seaStar &&
    matched.reward.dispositionByAcquisitionRole[parsed.acquisitionRole]?.kind === 'normal' &&
    catalog.rewards.rewardTypes.byKey[matched.reward.offer.rewardType]?.acquisitionRoles.byKey[
      parsed.acquisitionRole
    ] !== undefined &&
    acquisitionSourceIsParticipating(occurrence, matched)
  );
}
