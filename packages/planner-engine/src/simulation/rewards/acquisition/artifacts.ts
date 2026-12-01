import {
  semanticAddressKey,
  type AcquisitionEntryAddress,
  type AcquisitionRoleAddress,
  type AcquisitionSiteAddress,
  type HubRerollAddress,
  type RoomActionAddress,
  type SemanticAddress,
} from '../../../authored-project/addresses';
import type { AuthoredRewardState, RoomActionReference } from '../../../authored-project/model';
import { shopOfferGeneration, type ShopOfferGeneration } from '../../../authored-project/shop';
import type { AcquisitionEntrySourceFamily } from '../../../authored-project/acquisition/entry-source-family';
import type { Catalog } from '../../../catalog-schema';
import type { ConcreteAcquisitionEvent } from '../../../reward-kernel';
import type { RewardBranchState } from '../branch-primitives';
import {
  assessArtificerConversion,
  assessSeaStarDuplication,
  assessTimePieceConversion,
  type AcquisitionConversionAssessment,
} from './conversions';
import type { AcquisitionSource } from './source';
import type { DerivedAcquisitionEntryFrontier } from './contracts';
import type { SimulationState } from '../../state/model';
import { forfeitedPickupOf } from '../../state/pending-resource-pickups';
import {
  forfeitRealization,
  forfeitWouldTake,
  type ForfeitPreview,
} from '../biome/offer-lifecycle/spawned-trait-offers';
import type { ForfeitOnionOwner } from '../../generation/door-preview';
import { createAnvilCandidateCapability, type AnvilCandidateCapability } from '../anvil-settlement';
import {
  createHexActivationCandidateCapability,
  type HexActivationCandidateCapability,
  type HexActivationContext,
} from '../../hex-activation';

/** The row that places a delivery or clocked drop. */
export function timedPickupReference(entry: AcquisitionEntryAddress): RoomActionReference {
  return Object.freeze({
    kind: 'interactAcquisitionEntry' as const,
    siteKey: entry.site.pointKey,
    entryKey: entry.entryKey,
  });
}

export interface DerivedAcquisitionEntryCandidateCapability {
  readonly kind: DerivedAcquisitionEntryFrontier['kind'];
  readonly sourceOfferKey?: string;
  readonly slotIndex?: number;
  readonly rewardTypes?: readonly string[];
  readonly fixedReward?: AuthoredRewardState;
  readonly producerLifecycleKey?: string;
  readonly encounterPhaseKey?: string;
  /**
   * A due delivery's or clocked drop's phase on the Timeline: its due spawn's,
   * or the next wheel phase when that wheel's choice waits on it.
   */
  readonly phaseKey?: string;
  /** Where a due delivery or clocked drop meets its room, and how the editor names it. */
  readonly contact?: import('../../room-actions').RoomActionContact;
  readonly label?: import('../../room-actions').RoomActionRowLabel;
  /** The row that places a due delivery or clocked drop, which a placed row matches. */
  readonly reference?: RoomActionReference;
  readonly participation?: 'required' | 'optional';
  readonly retainedSourceMismatch?: boolean;
  readonly eligibleSourceOfferKeys?: readonly string[];
  /**
   * Which World Shop stock the duplicated purchase came from: the entry
   * inventory or the Travel Deal refill. Present with an Echo Gold duplicate's source.
   */
  readonly sourceOfferGeneration?: ShopOfferGeneration;
  /** What creates a derived pickup; absent for resolved items. */
  readonly sourceFamily?: AcquisitionEntrySourceFamily;
}

function derivedPickupSourceFamily(
  frontier: DerivedAcquisitionEntryFrontier,
): AcquisitionEntrySourceFamily | undefined {
  switch (frontier.kind) {
    case 'clockedTraitPickup':
      return frontier.traitKey === undefined
        ? undefined
        : Object.freeze({ kind: 'trait', traitKey: frontier.traitKey });
    case 'echoDoubleShopReward':
      return Object.freeze({ kind: 'echo', effect: 'doubleShop' });
    case 'echoLastReward':
      return Object.freeze({ kind: 'echo', effect: 'lastReward' });
    case 'hermesShrineDelivery':
      return Object.freeze({ kind: 'hermesShrineDelivery' });
    case 'travelDealRefill':
      return Object.freeze({ kind: 'shopTravelDealRefill' });
    case 'acquisitionResolvedReward':
      return undefined;
  }
}
export interface DerivedAcquisitionEntryCandidateArtifacts {
  readonly at: (
    address: AcquisitionEntryAddress,
  ) => DerivedAcquisitionEntryCandidateCapability | undefined;
  readonly entriesAt: (site: AcquisitionSiteAddress) => readonly {
    readonly address: AcquisitionEntryAddress;
    readonly capability: DerivedAcquisitionEntryCandidateCapability;
  }[];
}
export function attestDerivedAcquisitionEntryCandidateCapability(
  first: DerivedAcquisitionEntryFrontier | undefined,
): DerivedAcquisitionEntryCandidateCapability | undefined {
  if (first === undefined) return undefined;
  const sourceFamily = derivedPickupSourceFamily(first);
  return Object.freeze({
    kind: first.kind,
    ...(first.sourceOfferKey === undefined ? {} : { sourceOfferKey: first.sourceOfferKey }),
    ...(first.slotIndex === undefined ? {} : { slotIndex: first.slotIndex }),
    ...(first.rewardTypes === undefined ? {} : { rewardTypes: first.rewardTypes }),
    ...(first.fixedReward === undefined ? {} : { fixedReward: first.fixedReward }),
    ...(first.producerLifecycleKey === undefined
      ? {}
      : { producerLifecycleKey: first.producerLifecycleKey }),
    ...(first.encounterPhaseKey === undefined
      ? {}
      : { encounterPhaseKey: first.encounterPhaseKey }),
    ...(first.dueContact === undefined
      ? {}
      : {
          ...(first.dueContact.phaseKey === undefined
            ? {}
            : { phaseKey: first.dueContact.phaseKey }),
          contact: first.dueContact.contact,
          label: first.dueContact.label,
        }),
    ...(first.kind === 'hermesShrineDelivery' || first.kind === 'clockedTraitPickup'
      ? { reference: timedPickupReference(first.address) }
      : {}),
    ...(first.participation === undefined ? {} : { participation: first.participation }),
    ...(first.retainedSourceMismatch === undefined
      ? {}
      : { retainedSourceMismatch: first.retainedSourceMismatch }),
    ...(first.eligibleSourceOfferKeys === undefined
      ? {}
      : { eligibleSourceOfferKeys: first.eligibleSourceOfferKeys }),
    ...(first.kind === 'echoDoubleShopReward' && first.sourceOfferKey !== undefined
      ? { sourceOfferGeneration: shopOfferGeneration(first.sourceOfferKey) }
      : {}),
    ...(sourceFamily === undefined ? {} : { sourceFamily }),
  });
}
export function createDerivedAcquisitionEntryCandidateArtifacts(
  contexts: ReadonlyMap<string, DerivedAcquisitionEntryFrontier>,
): DerivedAcquisitionEntryCandidateArtifacts {
  const privateContexts = new Map(contexts);
  return Object.freeze({
    at: (address: AcquisitionEntryAddress) =>
      attestDerivedAcquisitionEntryCandidateCapability(
        privateContexts.get(semanticAddressKey(address)),
      ),
    entriesAt: (site: AcquisitionSiteAddress) =>
      Object.freeze(
        [...privateContexts.values()].flatMap((frontier) => {
          const capability = attestDerivedAcquisitionEntryCandidateCapability(frontier);
          return capability === undefined ||
            semanticAddressKey(frontier.address.site) !== semanticAddressKey(site)
            ? []
            : [Object.freeze({ address: frontier.address, capability })];
        }),
      ),
  });
}
export function createEmptyDerivedAcquisitionEntryCandidateArtifacts(): DerivedAcquisitionEntryCandidateArtifacts {
  return Object.freeze({ at: () => undefined, entriesAt: () => Object.freeze([]) });
}

export interface AcquisitionConversionCandidateCapability {
  /** Absent when the role has no reached pickup to convert. */
  readonly timePieceAssessment?: AcquisitionConversionAssessment;
  readonly artificerAssessment?: AcquisitionConversionAssessment;
  readonly seaStarAssessment?: AcquisitionConversionAssessment;
  readonly realizedAcquisition?: ConcreteAcquisitionEvent;
  readonly artificerReplacementAddress?: AcquisitionEntryAddress;
  readonly artificerReplacementRewardTypes?: readonly string[];
  readonly artificerReplacementOptions?: readonly AuthoredRewardState[];
  readonly anvil?: AnvilCandidateCapability;
  readonly hexActivation?: HexActivationCandidateCapability;
}
/** What a loose pickup's source is, read from the room that spawned it. */
export interface UnsettledPickupSource {
  readonly offer: import('../../../reward-kernel').ResolvedRewardOffer;
  readonly producerLifecycleKey: string;
  readonly properties: import('../../../authored-project/acquisition/pickup-properties').PickupProperties;
  readonly dispositionByAcquisitionRole?: AuthoredRewardState['dispositionByAcquisitionRole'];
}

/** The conversions a role not yet taken could make where its row would be placed. */
export type PlacementConversionCapability = Required<
  Pick<
    AcquisitionConversionCandidateCapability,
    'timePieceAssessment' | 'artificerAssessment' | 'seaStarAssessment'
  >
>;

/**
 * Whether Forfeit would take a reward the owner (a door's room reward, a
 * Fields cage or a Ship wheel offer) could show, read at its latest Onion
 * preview: the doors or wheels opening, a reroll press or a Hub return. A
 * reroll press reads its own preview of the target it redraws.
 */
export interface ForfeitOnionCapability {
  readonly takes: (rewardType: string) => boolean;
}

export interface AcquisitionConversionCandidateArtifacts {
  /** The owner's or press's Onion capability; undefined where no preview reached it. */
  readonly forfeitAt: (
    owner: ForfeitOnionOwner | RoomActionAddress | HubRerollAddress,
  ) => ForfeitOnionCapability | undefined;
  readonly at: (
    address: AcquisitionRoleAddress,
  ) => AcquisitionConversionCandidateCapability | undefined;
  /**
   * For a role whose pickup the walk spawned and did not take: the same
   * conversion questions its contact would ask where its row would be
   * placed, at the state the row `before` meets where the walk reached it,
   * or, else, where the room's reached actions end and its row would append. Undefined
   * once the role settled, or where that point was not reached.
   */
  readonly atPlacement: (
    room: SemanticAddress,
    address: AcquisitionRoleAddress,
    source: UnsettledPickupSource,
    before?: string,
  ) => PlacementConversionCapability | undefined;
  readonly atReplacement: (address: AcquisitionEntryAddress) =>
    | {
        readonly address: AcquisitionRoleAddress;
        readonly capability: AcquisitionConversionCandidateCapability;
      }
    | undefined;
}
export function createAcquisitionConversionCandidateArtifacts(
  catalog: Catalog,
  contexts: ReadonlyMap<
    string,
    {
      readonly address: AcquisitionRoleAddress;
      readonly beforeRole: RewardBranchState | undefined;
      readonly realizedAcquisition?: ConcreteAcquisitionEvent;
      readonly source: AcquisitionSource;
      readonly lifecyclePoint: import('../../../reward-kernel').ProducerLifecyclePointKey;
      readonly historySequence: number;
      readonly artificerReplacementAddress: AcquisitionEntryAddress;
      readonly artificerReplacementCandidate?: {
        readonly rewardTypes: readonly string[];
      };
      readonly artificerReplacementOptions?: readonly AuthoredRewardState[];
      readonly hexActivationContext?: HexActivationContext;
    }
  >,
  spawned: {
    /** The reached state the walk published, holding each uncollected spawned object. */
    readonly frontier: SimulationState | undefined;
    /** Each owner's latest Onion preview. */
    readonly previews: ReadonlyMap<string, ForfeitPreview>;
    /** Each reroll press's preview of its target, by press. */
    readonly pressPreviews?: ReadonlyMap<string, ForfeitPreview>;
    /** The state where each entered room's reached actions end, by room. */
    readonly roomFrontiers?: ReadonlyMap<string, RewardBranchState>;
    /** The state each reached row of an entered room meets before it settles, by room and row. */
    readonly roomActionContacts?: ReadonlyMap<
      string,
      ReadonlyMap<string, { readonly branch: RewardBranchState }>
    >;
  } = { frontier: undefined, previews: new Map() },
): AcquisitionConversionCandidateArtifacts {
  const privateContexts = new Map(contexts);
  const roomFrontiers = new Map(spawned.roomFrontiers ?? []);
  const roomActionContacts = new Map(spawned.roomActionContacts ?? []);
  const privatePreviews = new Map(spawned.previews);
  const privatePressPreviews = new Map(spawned.pressPreviews ?? []);
  // Before its pickup, a role reads what Forfeit made of its spawned object
  // or, while it has not spawned, the game's Onion preview of it.
  const forfeited = (address: AcquisitionRoleAddress): ConcreteAcquisitionEvent | undefined => {
    const frontier = spawned.frontier;
    if (frontier === undefined) return undefined;
    const recorded = forfeitedPickupOf(frontier, address.owner, address.acquisitionRole);
    if (recorded !== undefined) return recorded;
    const peek = privatePreviews.get(semanticAddressKey(address.owner))?.peek;
    if (peek?.takes !== true) return undefined;
    const binding = catalog.rewards.producerLifecycles.byKey[
      peek.producerLifecycleKey
    ]?.rewardTypes.byKey[peek.offer.rewardType]?.acquisitionLifecycle.find(
      (candidate) => candidate.role === address.acquisitionRole,
    );
    return binding === undefined ||
      !forfeitWouldTake(catalog, frontier, peek, peek.offer.rewardType, Number.MAX_SAFE_INTEGER)
      ? undefined
      : forfeitRealization(catalog, peek.offer, binding, 'RoomRewardConsolationPrize');
  };
  const at = (address: AcquisitionRoleAddress) => {
    const key = semanticAddressKey(address);
    const entry = privateContexts.get(key);
    if (entry === undefined) {
      const realizedAcquisition = forfeited(address);
      return realizedAcquisition === undefined ? undefined : Object.freeze({ realizedAcquisition });
    }
    const anvil = createAnvilCandidateCapability(catalog, entry);
    const hexActivation =
      entry.hexActivationContext === undefined
        ? undefined
        : createHexActivationCandidateCapability(entry.hexActivationContext);
    const before = entry.beforeRole;
    return Object.freeze({
      ...(before === undefined
        ? {}
        : {
            timePieceAssessment: assessTimePieceConversion(
              catalog,
              before,
              entry.source,
              entry.address.acquisitionRole,
              entry.lifecyclePoint,
              entry.realizedAcquisition,
            ),
            artificerAssessment: assessArtificerConversion(catalog, before, entry.source, {
              role: entry.address.acquisitionRole,
              lifecyclePoint: entry.lifecyclePoint,
            }),
            seaStarAssessment: assessSeaStarDuplication(
              catalog,
              before,
              entry.source,
              {
                role: entry.address.acquisitionRole,
                lifecyclePoint: entry.lifecyclePoint,
              },
              entry.realizedAcquisition,
            ),
            ...(entry.realizedAcquisition === undefined
              ? {}
              : { realizedAcquisition: entry.realizedAcquisition }),
          }),
      ...(entry.artificerReplacementOptions === undefined
        ? {}
        : { artificerReplacementOptions: entry.artificerReplacementOptions }),
      ...(entry.artificerReplacementCandidate === undefined
        ? {}
        : { artificerReplacementRewardTypes: entry.artificerReplacementCandidate.rewardTypes }),
      artificerReplacementAddress: entry.artificerReplacementAddress,
      ...(anvil === undefined ? {} : { anvil }),
      ...(hexActivation === undefined ? {} : { hexActivation }),
    });
  };
  const atPlacement = (
    room: SemanticAddress,
    address: AcquisitionRoleAddress,
    pickup: UnsettledPickupSource,
    before?: string,
  ): PlacementConversionCapability | undefined => {
    if (privateContexts.has(semanticAddressKey(address))) return undefined;
    const roomKey = semanticAddressKey(room);
    const branch =
      (before === undefined ? undefined : roomActionContacts.get(roomKey)?.get(before)?.branch) ??
      roomFrontiers.get(roomKey);
    const binding = catalog.rewards.producerLifecycles.byKey[
      pickup.producerLifecycleKey
    ]?.rewardTypes.byKey[pickup.offer.rewardType]?.acquisitionLifecycle.find(
      (candidate) => candidate.role === address.acquisitionRole,
    );
    if (branch === undefined || binding === undefined) return undefined;
    const source: AcquisitionSource = Object.freeze({
      origin: address.owner,
      offer: pickup.offer,
      producerLifecycleKey: pickup.producerLifecycleKey,
      properties: pickup.properties,
      // Eligibility only; it publishes no replacement screen.
      presentsMaterializedScreen: false,
      ...(pickup.dispositionByAcquisitionRole === undefined
        ? {}
        : { dispositionByAcquisitionRole: pickup.dispositionByAcquisitionRole }),
    });
    const role = { role: address.acquisitionRole, lifecyclePoint: binding.lifecyclePoint };
    const realized = forfeited(address);
    return Object.freeze({
      timePieceAssessment: assessTimePieceConversion(
        catalog,
        branch,
        source,
        role.role,
        role.lifecyclePoint,
        realized,
      ),
      artificerAssessment: assessArtificerConversion(catalog, branch, source, role),
      seaStarAssessment: assessSeaStarDuplication(catalog, branch, source, role, realized),
    });
  };
  return Object.freeze({
    forfeitAt: (owner: ForfeitOnionOwner | RoomActionAddress | HubRerollAddress) => {
      const preview =
        owner.kind === 'roomAction' || owner.kind === 'hubReroll'
          ? privatePressPreviews.get(semanticAddressKey(owner))
          : privatePreviews.get(semanticAddressKey(owner));
      if (preview === undefined) return undefined;
      return Object.freeze({
        takes: (rewardType: string) =>
          forfeitWouldTake(
            catalog,
            preview.state,
            preview.owner,
            rewardType,
            preview.historySequence,
          ),
      });
    },
    at,
    atPlacement,
    atReplacement: (replacement: AcquisitionEntryAddress) => {
      const replacementKey = semanticAddressKey(replacement);
      for (const entry of privateContexts.values()) {
        if (semanticAddressKey(entry.artificerReplacementAddress) !== replacementKey) continue;
        const capability = at(entry.address);
        if (capability !== undefined) return Object.freeze({ address: entry.address, capability });
      }
      return undefined;
    },
  });
}
export function createEmptyAcquisitionConversionCandidateArtifacts(): AcquisitionConversionCandidateArtifacts {
  return Object.freeze({
    forfeitAt: () => undefined,
    at: () => undefined,
    atPlacement: () => undefined,
    atReplacement: () => undefined,
  });
}
