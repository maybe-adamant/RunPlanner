import { effectiveRewardAt, rerolledRewardOf } from '../rerolls';
import { INFERNAL_CONTRACT_PEDESTAL_SITE_KEY } from '../infernal-contract-pedestal';
import {
  resolveTraitAcquisitionOrdinalEffect,
  type Catalog,
  type RoomDeclaration,
} from '../../catalog-schema';
import type {
  AuthoredNemesisRandomEventOutcome,
  AuthoredRewardState,
  ProjectDocument,
  RoomActionReference,
  RoomEncounterState,
  RoomOccurrence,
} from '../model';
import type { RewardProducerBinding } from '../../reward-kernel/bindings';
import { TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../shop';
import {
  createAcquisitionEntryAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createGorgonPhaseAddress,
  createNemesisRandomEventAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createRewardWheelOfferAddress,
  createRoomActionAddress,
  createShopOfferAddress,
  createTraitOfferAddress,
  semanticAddressKey,
  type BiomeAddress,
  type EncounterPhaseAddress,
  type NemesisRandomEventAddress,
  type RoomActionAddress,
  type TraitOfferAddress,
  type TraitOfferOwnerAddress,
} from '../addresses';
import { acquisitionSiteFromStorageKey } from './artificer';
import { rewardWheelOfferIsPicked } from './acquisition-sources';
import { roomActionKey } from '../room-actions/key';
import { ERIS_GIFT_ENTRY_KEY, ERIS_GIFT_SITE_KEY } from './eris-gift';
import {
  CHALLENGE_SWITCH_ACTION,
  CHALLENGE_SWITCH_SITE_KEY,
  challengeSwitchClaimPickups,
  challengeSwitchHost,
} from './challenge-switch';
import {
  directEncounterDefinitionKeyForSlot,
  encounterEnvelopeSlots,
} from '../room-state/encounter-envelope';
import { resolveRoutePosition } from '../route-context';
import { resolveEntryDeclaration } from '../room-state/entry-resolution';
import { routeStartIncomingReward } from '../room-state/starting-reward';
import { routeDreamRewardRoom, routeErisHost } from '../route-profile';
import {
  createSelectedPickupEntries,
  createUnresolvedPickupRewardState,
  materializeGorgonAthenaOffer,
  optionIndex,
  TRAIT_OPTION_KEYS,
  traitOfferOption,
  type AuthoredTraitOffer,
  type TraitOptionKey,
} from '../traits/state';

function clockedPickupAcquisitionRole(
  catalog: Catalog,
  offer: AuthoredTraitOffer | null | undefined,
  primaryRole: string,
): string | undefined {
  if (offer?.kind !== 'traits') return undefined;
  const producesClockedPickups = (traitKey: string | undefined) => {
    const disposition =
      traitKey === undefined ? undefined : catalog.traits.byKey[traitKey]?.selectedDisposition;
    return disposition?.kind === 'producePickups' && disposition.clock !== undefined;
  };
  if (producesClockedPickups(traitOfferOption(offer, offer.selectedOptionKey)?.traitKey))
    return primaryRole;
  return undefined;
}

function selectedClockedPickupSourceKeys(
  catalog: Catalog,
  document: ProjectDocument,
): ReadonlySet<string> {
  const keys = new Set<string>();
  const route = document.route;
  for (const plan of route.biomes) {
    const biome = createBiomeAddress(route.routeKey, plan.biomeKey);
    const routePosition = resolveRoutePosition(catalog, route, plan.biomeKey);
    for (const occurrence of plan.topology?.occurrences ?? []) {
      const rawRoom = catalog.rooms.byKey[occurrence.gameName];
      if (rawRoom === undefined) continue;
      for (const source of traitPickupOffers(
        catalog,
        biome,
        occurrence,
        resolveEntryDeclaration(rawRoom, routePosition),
      )) {
        if (
          source.source.owner.kind === 'encounterPhase' &&
          (!source.sourceNormal || !source.selectedEncounterSource)
        )
          continue;
        const primaryRole =
          source.source.owner.kind === 'encounterPhase'
            ? 'selection'
            : source.source.acquisitionRole;
        const role = clockedPickupAcquisitionRole(catalog, source.offer, primaryRole);
        if (role !== undefined)
          keys.add(semanticAddressKey(createTraitOfferAddress(source.source.owner, role)));
      }
    }
  }
  return keys;
}

/**
 * A reached clocked-trait pickup keeps its payload for repair, but it cannot
 * retain an active later-host action once the exact acquisition that created
 * its clock is removed or replaced.
 */
export function retractInactiveClockedTraitPickupActions(
  catalog: Catalog,
  previous: ProjectDocument,
  document: ProjectDocument,
): ProjectDocument {
  const currentSources = selectedClockedPickupSourceKeys(catalog, document);
  const invalidatedSources = [...selectedClockedPickupSourceKeys(catalog, previous)].filter(
    (key) => !currentSources.has(key),
  );
  if (invalidatedSources.length === 0) return document;
  const route = document.route;
  let changed = false;
  const biomes = route.biomes.map((plan) => {
    if (plan.topology === null) return plan;
    const occurrences = plan.topology.occurrences.map((occurrence) => {
      const order = occurrence.roomActions.order.filter((reference) => {
        if (reference.kind !== 'interactAcquisitionEntry' || reference.siteKey !== 'roomExit')
          return true;
        const parsed = parseClockedTraitGeneratedPickupEntryKey(reference.entryKey);
        if (parsed === undefined) return true;
        // Generated entry keys carry the exact semantic producer identity;
        // never treat another identity that merely shares its prefix as owned
        // by this source.
        return !invalidatedSources.includes(parsed.acquisitionIdentity);
      });
      if (order.length === occurrence.roomActions.order.length) return occurrence;
      changed = true;
      return Object.freeze({
        ...occurrence,
        roomActions: Object.freeze({ ...occurrence.roomActions, order: Object.freeze(order) }),
      });
    });
    return occurrences.some((occurrence, index) => occurrence !== plan.topology!.occurrences[index])
      ? Object.freeze({
          ...plan,
          topology: Object.freeze({ ...plan.topology, occurrences: Object.freeze(occurrences) }),
        })
      : plan;
  });
  return changed
    ? Object.freeze({
        ...document,
        route: Object.freeze({ ...route, biomes: Object.freeze(biomes) }),
      })
    : document;
}

export interface SelectedPickupProducer {
  readonly traitKey?: string;
  readonly producerLifecycleKey: string;
  /** Whether this instance follows its source action or the room-exit placement declared by its lifecycle. */
  readonly placement: 'afterSource' | 'roomExit';
  /**
   * Exact trait acquisition, event, interaction or encounter phase that
   * creates this producer instance.
   */
  readonly source:
    TraitOfferAddress | NemesisRandomEventAddress | RoomActionAddress | EncounterPhaseAddress;
  /** The action whose settlement spawns it; absent where an encounter's end spawns it. */
  readonly sourceAction?: RoomActionReference;
  /** The exact source is a normal participating acquisition, not a conversion or dormant optional. */
  readonly sourceNormal: boolean;
  /** Existing acquisition-site storage owner for this producer instance. */
  readonly siteKey: string;
  readonly pickups: readonly {
    readonly key: string;
    /** Omitted when exact prior history derives the generated reward identity. */
    readonly rewardType?: string;
    readonly required: boolean;
  }[];
}

/** Whether a site key names a selected equipping trait's fixed-pickup site. */
export function isTraitGeneratedPickupSiteKey(siteKey: string): boolean {
  return siteKey.startsWith('traitGenerated:');
}

/** Sites that exist only while a selected producer owns them. */
export function producerOwnedSiteKey(siteKey: string): boolean {
  return (
    isTraitGeneratedPickupSiteKey(siteKey) ||
    siteKey.startsWith('nemesisGenerated:') ||
    siteKey.startsWith('heraclesBounty:') ||
    siteKey === ERIS_GIFT_SITE_KEY ||
    siteKey === CHALLENGE_SWITCH_SITE_KEY
  );
}

/** The bounty Heracles drops after his encounter phase. */
export const HERACLES_BOUNTY_ENTRY_KEY = 'bounty';

export function heraclesBountySiteKey(phaseKey: string): string {
  return `heraclesBounty:${encodeURIComponent(phaseKey)}`;
}

export function parseHeraclesBountySiteKey(key: string): string | undefined {
  const [kind, phase, ...rest] = key.split(':');
  if (kind !== 'heraclesBounty' || phase === undefined || rest.length !== 0) return undefined;
  try {
    const value = decodeURIComponent(phase);
    return value.length === 0 ? undefined : value;
  } catch {
    return undefined;
  }
}

export function nemesisGeneratedPickupSiteKey(phaseKey: string): string {
  return `nemesisGenerated:${encodeURIComponent(phaseKey)}`;
}
export function parseNemesisGeneratedPickupSiteKey(key: string): string | undefined {
  const [kind, phase, ...rest] = key.split(':');
  if (kind !== 'nemesisGenerated' || phase === undefined || rest.length !== 0) return undefined;
  try {
    const value = decodeURIComponent(phase);
    return value.length === 0 ? undefined : value;
  } catch {
    return undefined;
  }
}

/** Collision-safe site key for one selected equipping trait's fixed pickups. */
export function traitGeneratedPickupSiteKey(
  source: TraitOfferAddress,
  optionKey: TraitOptionKey,
): string {
  return `traitGenerated:${encodeURIComponent(semanticAddressKey(source))}:${optionKey}`;
}

/** Collision-safe later-room entry key for one clocked trait producer maturity. */
export function clockedTraitGeneratedPickupEntryKey(
  acquisitionIdentity: string,
  pickupKey: string,
): string {
  return `clockedTraitGenerated:${encodeURIComponent(acquisitionIdentity)}:${encodeURIComponent(pickupKey)}`;
}

export function parseClockedTraitGeneratedPickupEntryKey(
  key: string,
): { readonly acquisitionIdentity: string; readonly pickupKey: string } | undefined {
  if (!key.startsWith('clockedTraitGenerated:')) return undefined;
  const [encodedIdentity, encodedPickupKey, ...extra] = key
    .slice('clockedTraitGenerated:'.length)
    .split(':');
  if (
    encodedIdentity === undefined ||
    encodedIdentity.length === 0 ||
    encodedPickupKey === undefined ||
    encodedPickupKey.length === 0 ||
    extra.length > 0
  )
    return undefined;
  try {
    return Object.freeze({
      acquisitionIdentity: decodeURIComponent(encodedIdentity),
      pickupKey: decodeURIComponent(encodedPickupKey),
    });
  } catch {
    return undefined;
  }
}

export function parseTraitGeneratedPickupSiteKey(
  key: string,
): { readonly sourceKey: string; readonly optionKey: TraitOptionKey } | undefined {
  const [kind, source, optionKey, ...rest] = key.split(':');
  if (
    kind !== 'traitGenerated' ||
    source === undefined ||
    optionKey === undefined ||
    !TRAIT_OPTION_KEYS.includes(optionKey as TraitOptionKey) ||
    rest.length > 0
  )
    return undefined;
  try {
    const sourceKey = decodeURIComponent(source);
    return sourceKey.length === 0
      ? undefined
      : Object.freeze({ sourceKey, optionKey: optionKey as TraitOptionKey });
  } catch {
    return undefined;
  }
}

export function echoLastRewardPickupEntryKey(
  phaseKey: string,
  encounterKey: string,
  optionKey: TraitOptionKey,
): string {
  return `echoLastReward:${phaseKey}:${encounterKey}:${optionKey}`;
}

/** Reattest one persisted Echo replay pickup key without exposing its encoding to consumers. */
export function parseEchoLastRewardPickupEntryKey(key: string):
  | {
      readonly phaseKey: string;
      readonly encounterKey: string;
      readonly optionKey: TraitOptionKey;
    }
  | undefined {
  const [kind, phaseKey, encounterKey, optionKey, ...remainder] = key.split(':');
  if (
    kind !== 'echoLastReward' ||
    phaseKey === undefined ||
    phaseKey.length === 0 ||
    encounterKey === undefined ||
    encounterKey.length === 0 ||
    optionKey === undefined ||
    !TRAIT_OPTION_KEYS.includes(optionKey as TraitOptionKey) ||
    remainder.length > 0
  )
    return undefined;
  return Object.freeze({
    phaseKey,
    encounterKey,
    optionKey: optionKey as TraitOptionKey,
  });
}

/** Every structurally owned Echo replay row, including dormant outer options. */
export function echoLastRewardPickupEntryKeys(
  catalog: Catalog,
  encounters: RoomEncounterState,
): readonly string[] {
  return Object.freeze(
    Object.entries(encounters.traitOffersByPhase ?? {}).flatMap(([phaseKey, offers]) =>
      Object.entries(offers).flatMap(([encounterKey, offer]) =>
        offer?.kind !== 'traits'
          ? []
          : offer.options.flatMap((option, index) => {
              const disposition = catalog.traits.byKey[option.traitKey]?.selectedDisposition;
              const optionKey = TRAIT_OPTION_KEYS[index];
              return disposition?.kind === 'echo' &&
                disposition.effect === 'lastReward' &&
                optionKey !== undefined
                ? [echoLastRewardPickupEntryKey(phaseKey, encounterKey, optionKey)]
                : [];
            }),
      ),
    ),
  );
}

/** Builds one structurally selected producer; active consumers filter its source participation. */
function producerForTraitOffer(
  catalog: Catalog,
  source: TraitOfferAddress,
  sourceAction: RoomActionReference,
  offer: AuthoredTraitOffer | null | undefined,
  sourceNormal: boolean,
  sourceIsStory: boolean,
  acquisitionOrdinal: number,
  dreamRewardRoom: boolean,
  echoEntryKey?: string,
): readonly SelectedPickupProducer[] {
  if (offer?.kind !== 'traits') return Object.freeze([]);
  const selected = offer.options[optionIndex(offer.selectedOptionKey)];
  if (selected === undefined) return Object.freeze([]);
  const traitKey = selected.traitKey;
  const disposition = catalog.traits.byKey[traitKey]?.selectedDisposition;
  if (disposition?.kind === 'producePickups' && disposition.clock === undefined) {
    const ordinalEffect = resolveTraitAcquisitionOrdinalEffect(disposition, acquisitionOrdinal);
    const lifecycle = catalog.rewards.producerLifecycles.byKey[disposition.producerLifecycleKey];
    // Spawned as objects the room does not require, except in a Dream reward room;
    // a required one holds the doors only when it spawns before they open.
    const required = disposition.dreamRewardRoomRequired === true && dreamRewardRoom;
    const placement = ordinalEffect.pickups.every((pickup) =>
      lifecycle?.rewardTypes.byKey[pickup.rewardType]?.acquisitionLifecycle.some(
        (binding) => binding.role === 'self' && binding.lifecyclePoint === 'roomExit',
      ),
    )
      ? 'roomExit'
      : 'afterSource';
    return Object.freeze([
      Object.freeze({
        traitKey,
        producerLifecycleKey: disposition.producerLifecycleKey,
        placement,
        source,
        sourceAction,
        sourceNormal,
        siteKey: traitGeneratedPickupSiteKey(source, offer.selectedOptionKey),
        pickups: Object.freeze(
          ordinalEffect.pickups
            .filter((pickup) => !pickup.excludeStorySource || !sourceIsStory)
            .map((pickup) => Object.freeze({ ...pickup, required })),
        ),
      }),
    ]);
  }
  if (
    disposition?.kind === 'echo' &&
    disposition.effect === 'lastReward' &&
    echoEntryKey !== undefined
  )
    return Object.freeze([
      Object.freeze({
        traitKey,
        producerLifecycleKey: 'EchoLastReward',
        placement: 'afterSource',
        source,
        sourceAction,
        sourceNormal,
        siteKey: 'roomExit',
        pickups: Object.freeze([Object.freeze({ key: echoEntryKey, required: true as const })]),
      }),
    ]);
  return Object.freeze([]);
}

function traitPickupOffers(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
  routeStartIncoming?: AuthoredRewardState,
): readonly {
  readonly source: TraitOfferAddress;
  readonly sourceAction: RoomActionReference;
  readonly sourceNormal: boolean;
  /**
   * Encounter offers survive selection changes for repair, but only the
   * selected encounter owns a live clocked acquisition.
   */
  readonly selectedEncounterSource: boolean;
  readonly sourceIsStory: boolean;
  readonly offer: AuthoredTraitOffer | null;
}[] {
  const result: {
    source: TraitOfferAddress;
    sourceAction: RoomActionReference;
    sourceNormal: boolean;
    selectedEncounterSource: boolean;
    sourceIsStory: boolean;
    offer: AuthoredTraitOffer | null;
  }[] = [];
  const actionKeys = new Set(occurrence.roomActions.order.map(roomActionKey));
  const room = declaration;
  const sourceIsStory = room?.mode.kind === 'authored' && room.mode.templateKey === 'Story';
  const addReward = (
    owner: TraitOfferOwnerAddress,
    reward: import('../model').AuthoredRewardState | null | undefined,
    incomingBinding?: RewardProducerBinding,
  ) => {
    if (reward === undefined || reward === null) return;
    for (const [role, offer] of Object.entries(reward.traitOffersByAcquisitionRole)) {
      const source = createTraitOfferAddress(owner, role);
      const sourceAction = (() => {
        switch (owner.kind) {
          case 'incomingReward': {
            const incoming = incomingBinding ?? room?.incomingReward;
            const lifecycleKey =
              incoming === undefined || incoming.kind === 'none'
                ? undefined
                : incoming.producerLifecycleKey;
            const binding =
              lifecycleKey === undefined
                ? undefined
                : catalog.rewards.producerLifecycles.byKey[lifecycleKey]?.rewardTypes.byKey[
                    reward.offer.rewardType
                  ]?.acquisitionLifecycle.find((candidate) => candidate.role === role);
            return {
              kind: 'interactIncomingReward' as const,
              producerPoint: binding?.lifecyclePoint ?? role,
              acquisitionRole: role,
            };
          }
          case 'localReward':
            return {
              kind: 'interactLocalReward' as const,
              groupKey: owner.groupKey,
              slotKey: owner.slotKey,
            };
          case 'rewardWheelOffer':
            return { kind: 'interactWheelReward' as const, wheelKey: owner.wheelKey };
          case 'shopOffer':
            return owner.offerKey === TRAVEL_DEAL_REFILL_ENTRY_KEY
              ? {
                  kind: 'interactAcquisitionEntry' as const,
                  siteKey: 'roomExit',
                  entryKey: TRAVEL_DEAL_REFILL_ENTRY_KEY,
                }
              : { kind: 'interactShopOffer' as const, offerKey: owner.offerKey };
          case 'infernalContractPedestal':
            return { kind: 'interactInfernalContractPedestal' as const };
          case 'encounterPhase':
            return { kind: 'interactEncounter' as const, phaseKey: owner.phaseKey };
          case 'gorgonPhase':
            return { kind: 'interactGorgon' as const, phaseKey: owner.encounter.phaseKey };
          case 'acquisitionEntry':
            return owner.site.pointKey === INFERNAL_CONTRACT_PEDESTAL_SITE_KEY
              ? { kind: 'interactInfernalContractPedestal' as const }
              : {
                  kind: 'interactAcquisitionEntry' as const,
                  siteKey: owner.site.pointKey,
                  entryKey: owner.entryKey,
                };
        }
      })();
      const participates =
        actionKeys.has(roomActionKey(sourceAction)) &&
        (owner.kind !== 'rewardWheelOffer' ||
          rewardWheelOfferIsPicked(occurrence, owner.wheelKey, owner.offerKey));
      result.push({
        source,
        sourceAction: Object.freeze(sourceAction),
        sourceNormal: participates && reward.dispositionByAcquisitionRole[role]?.kind === 'normal',
        selectedEncounterSource: true,
        sourceIsStory,
        offer,
      });
    }
  };
  switch (occurrence.state.kind) {
    case 'counted':
    case 'fixed':
    case 'anomaly':
    case 'ephyraCombat':
    case 'freeReward':
      // A rerolled owner acquires its rerolled reward; an explicit incoming acquisition replaces it.
      if (routeStartIncoming === undefined)
        addReward(
          createIncomingRewardAddress(biome, occurrence.occurrenceId),
          effectiveRewardAt(
            occurrence,
            createIncomingRewardAddress(biome, occurrence.occurrenceId),
          ),
        );
      break;
    case 'fieldsCombat':
      for (const [slotKey, reward] of Object.entries(occurrence.state.cages))
        addReward(
          createLocalRewardAddress(biome, occurrence.occurrenceId, 'cages', slotKey),
          rerolledRewardOf(
            occurrence,
            createLocalRewardAddress(biome, occurrence.occurrenceId, 'cages', slotKey),
          ) ?? reward,
        );
      for (const [slotKey, reward] of Object.entries(occurrence.state.optionalRewards))
        addReward(
          createLocalRewardAddress(biome, occurrence.occurrenceId, 'optionalRewards', slotKey),
          reward,
        );
      break;
    case 'shipCombat':
      for (const [wheelKey, wheel] of Object.entries(occurrence.state.wheels))
        for (const [offerKey, reward] of Object.entries(wheel.offers))
          addReward(
            createRewardWheelOfferAddress(biome, occurrence.occurrenceId, wheelKey, offerKey),
            rerolledRewardOf(
              occurrence,
              createRewardWheelOfferAddress(biome, occurrence.occurrenceId, wheelKey, offerKey),
            ) ?? reward,
          );
      break;
    case 'shop':
      for (const [offerKey, offer] of Object.entries(occurrence.state.shop?.offers ?? {}))
        addReward(createShopOfferAddress(biome, occurrence.occurrenceId, offerKey), offer.reward);
      if (occurrence.state.shop?.travelDealRefill !== undefined)
        addReward(
          createShopOfferAddress(biome, occurrence.occurrenceId, TRAVEL_DEAL_REFILL_ENTRY_KEY),
          occurrence.state.shop.travelDealRefill.reward,
        );
      break;
    case 'none':
      break;
  }
  if (routeStartIncoming !== undefined)
    addReward(
      createIncomingRewardAddress(biome, occurrence.occurrenceId),
      routeStartIncoming,
      catalog.runStartReward.incomingReward,
    );
  const occurrenceAddress = createOccurrenceAddress(biome, occurrence.occurrenceId);
  for (const [siteKey, site] of Object.entries(occurrence.acquisitionSites ?? {})) {
    const address = acquisitionSiteFromStorageKey(occurrenceAddress, siteKey);
    if (address === undefined) continue;
    for (const [entryKey, reward] of Object.entries(site.pickupEntries ?? {}))
      addReward(createAcquisitionEntryAddress(address, entryKey), reward);
  }
  for (const [phaseKey, offers] of Object.entries(occurrence.encounters.traitOffersByPhase ?? {})) {
    const owner = createEncounterPhaseAddress(
      biome,
      { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
      phaseKey,
    );
    for (const [encounterKey, offer] of Object.entries(offers))
      result.push({
        source: createTraitOfferAddress(owner, encounterKey),
        sourceAction: Object.freeze({ kind: 'interactEncounter', phaseKey }),
        sourceNormal: actionKeys.has(roomActionKey({ kind: 'interactEncounter', phaseKey })),
        selectedEncounterSource:
          room !== undefined &&
          directEncounterDefinitionKeyForSlot(
            catalog,
            room,
            occurrence.encounters,
            phaseKey,
            room.gameName,
          ) === encounterKey,
        sourceIsStory,
        offer,
      });
  }
  for (const [phaseKey, resultState] of Object.entries(
    occurrence.encounters.gorgonResultByPhase ?? {},
  )) {
    const offer =
      resultState.athenaOffer === undefined || resultState.athenaOffer === null
        ? null
        : materializeGorgonAthenaOffer(catalog, resultState.athenaOffer);
    const encounter = createEncounterPhaseAddress(
      biome,
      { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
      phaseKey,
    );
    result.push({
      source: createTraitOfferAddress(createGorgonPhaseAddress(encounter), 'gorgonAthena'),
      sourceAction: Object.freeze({ kind: 'interactGorgon', phaseKey }),
      sourceNormal: actionKeys.has(roomActionKey({ kind: 'interactGorgon', phaseKey })),
      selectedEncounterSource: true,
      sourceIsStory,
      offer: offer ?? null,
    });
  }
  return Object.freeze(result.map((item) => Object.freeze(item)));
}

/** Every structurally selected generated-pickup producer, regardless of its source outcome. */
export function selectedPickupProducers(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
  acquisitionOrdinal: number,
  routeStartIncoming?: AuthoredRewardState,
): readonly SelectedPickupProducer[] {
  return Object.freeze([
    ...traitPickupOffers(catalog, biome, occurrence, declaration, routeStartIncoming).flatMap(
      ({ source, sourceAction, sourceNormal, sourceIsStory, offer }) => {
        const echoKey =
          source.owner.kind === 'encounterPhase'
            ? echoLastRewardPickupEntryKey(
                source.owner.phaseKey,
                source.acquisitionRole,
                offer?.kind === 'traits' ? offer.selectedOptionKey : 'option1',
              )
            : undefined;
        return producerForTraitOffer(
          catalog,
          source,
          sourceAction,
          offer,
          sourceNormal,
          sourceIsStory,
          acquisitionOrdinal,
          routeDreamRewardRoom(catalog, declaration, biome.routeKey),
          echoKey,
        );
      },
    ),
    ...nemesisPickupProducers(catalog, biome, occurrence, declaration),
    ...erisPickupProducers(biome, occurrence, declaration),
    ...challengeSwitchPickupProducers(catalog, biome, occurrence),
    ...heraclesBountyPickupProducers(catalog, biome, occurrence, declaration),
  ]);
}

/**
 * Each phase whose encounter credits a kill bounty drops it as one required
 * pickup when the encounter ends (`HeraclesPostCombat`); a Fig Leaf skip
 * fights nothing, so it drops none.
 */
export function heraclesBountyPickupProducers(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
): readonly SelectedPickupProducer[] {
  return Object.freeze(
    encounterEnvelopeSlots(catalog, declaration, occurrence.gameName).flatMap((slot) => {
      const encounterKey = directEncounterDefinitionKeyForSlot(
        catalog,
        declaration,
        occurrence.encounters,
        slot.key,
        occurrence.gameName,
      );
      const bounty =
        encounterKey === undefined
          ? undefined
          : catalog.encounterDefinitions.byKey[encounterKey]?.killBounty;
      if (bounty === undefined || occurrence.encounters.figLeafSkipByPhase[slot.key] === true)
        return [];
      return [
        Object.freeze({
          producerLifecycleKey: bounty.producerLifecycleKey,
          placement: 'afterSource' as const,
          source: createEncounterPhaseAddress(
            biome,
            { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
            slot.key,
          ),
          sourceNormal: true,
          siteKey: heraclesBountySiteKey(slot.key),
          pickups: Object.freeze([
            Object.freeze({
              key: HERACLES_BOUNTY_ENTRY_KEY,
              rewardType: bounty.rewardType,
              required: true,
            }),
          ]),
        }),
      ];
    }),
  );
}

/** A claimed switch spawns its reward and, with no damage taken, maybe its bonus Nectar. */
function challengeSwitchPickupProducers(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
): readonly SelectedPickupProducer[] {
  const challengeSwitch = occurrence.challengeSwitch;
  if (
    challengeSwitch === undefined ||
    challengeSwitchHost(catalog, occurrence.gameName) === undefined
  )
    return Object.freeze([]);
  const pickups = challengeSwitchClaimPickups(catalog, challengeSwitch);
  if (pickups.length === 0) return Object.freeze([]);
  return Object.freeze([
    Object.freeze({
      producerLifecycleKey: catalog.challengeSwitches.producerLifecycleKey,
      placement: 'afterSource' as const,
      source: createRoomActionAddress(
        biome,
        occurrence.occurrenceId,
        roomActionKey(CHALLENGE_SWITCH_ACTION),
      ),
      sourceAction: CHALLENGE_SWITCH_ACTION,
      sourceNormal: occurrence.roomActions.order.some(
        (reference) => reference.kind === 'interactChallengeSwitch',
      ),
      siteKey: CHALLENGE_SWITCH_SITE_KEY,
      pickups: Object.freeze(
        pickups.map((pickup) => Object.freeze({ ...pickup, required: false as const })),
      ),
    }),
  ]);
}

/** Talking to a spawned Eris drops the host's one required gift. */
function erisPickupProducers(
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
): readonly SelectedPickupProducer[] {
  const host = routeErisHost(declaration, biome.routeKey);
  if (host === undefined || occurrence.eris === undefined) return Object.freeze([]);
  const sourceAction = Object.freeze({ kind: 'interactEris' as const });
  return Object.freeze([
    Object.freeze({
      producerLifecycleKey: host.producerLifecycleKey,
      placement: 'afterSource' as const,
      source: createRoomActionAddress(biome, occurrence.occurrenceId, roomActionKey(sourceAction)),
      sourceAction,
      sourceNormal: occurrence.roomActions.order.some(
        (reference) => reference.kind === 'interactEris',
      ),
      siteKey: ERIS_GIFT_SITE_KEY,
      pickups: Object.freeze([
        Object.freeze({
          key: ERIS_GIFT_ENTRY_KEY,
          rewardType: host.giftRewardType,
          required: true,
        }),
      ]),
    }),
  ]);
}

/**
 * Whether the plan says how she was answered: a trade's response or a contest's
 * result. Her free item is given, with nothing to answer.
 */
export function nemesisOutcomeAnswered(outcome: AuthoredNemesisRandomEventOutcome): boolean {
  switch (outcome.kind) {
    case 'freeItem':
      return true;
    case 'damageContest':
      return outcome.result !== null;
    case 'goldTrade':
    case 'damageTrade':
    case 'traitTrade':
      return outcome.response !== null;
  }
}

/**
 * The pickup her result settles. The site holds the authored offer; a failed
 * contest drops the fixed Consolation prize instead, leaving the offer dormant.
 */
export function nemesisResultPickup(
  catalog: Catalog,
  outcome: AuthoredNemesisRandomEventOutcome,
  offer: AuthoredRewardState | null | undefined,
  routeKey: string,
): AuthoredRewardState | null {
  if (outcome.kind !== 'damageContest' || outcome.result !== 'failure') return offer ?? null;
  const policy = catalog.encounterDefinitions.byKey.NemesisRandomEvent?.nemesisRandomEvent;
  if (policy === undefined) return null;
  return createUnresolvedPickupRewardState(
    catalog,
    Object.freeze({ rewardType: policy.damageContest.failureResultRewardType }),
    'NemesisEventPickup',
    routeKey,
  );
}

/**
 * The occurrence's sites with each Nemesis event's result entry holding the
 * pickup her outcome settles; unchanged where every entry already does.
 */
export function sitesWithNemesisResultPickups(
  catalog: Catalog,
  occurrence: RoomOccurrence,
  routeKey: string,
): RoomOccurrence['acquisitionSites'] {
  let sites: Record<string, import('../model').AuthoredAcquisitionSiteState> | undefined;
  for (const [phaseKey, outcome] of Object.entries(
    occurrence.encounters.nemesisRandomEventByPhase ?? {},
  )) {
    if (outcome === null || outcome === undefined) continue;
    const siteKey = nemesisGeneratedPickupSiteKey(phaseKey);
    const site = occurrence.acquisitionSites?.[siteKey];
    const offer = site?.pickupEntries?.result;
    const result = nemesisResultPickup(catalog, outcome, offer, routeKey);
    if (result === (offer ?? null)) continue;
    sites ??= { ...(occurrence.acquisitionSites ?? {}) };
    sites[siteKey] = Object.freeze({
      ...site,
      pickupEntries: Object.freeze({ ...(site?.pickupEntries ?? {}), result }),
    });
  }
  return sites === undefined ? occurrence.acquisitionSites : Object.freeze(sites);
}

function nemesisPickupProducers(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
): readonly SelectedPickupProducer[] {
  const actions = new Set(occurrence.roomActions.order.map(roomActionKey));
  return Object.entries(occurrence.encounters.nemesisRandomEventByPhase ?? {}).flatMap(
    ([phaseKey, outcome]) => {
      if (outcome === undefined || outcome === null) return [];
      const result = nemesisResultPickup(
        catalog,
        outcome,
        occurrence.acquisitionSites?.[nemesisGeneratedPickupSiteKey(phaseKey)]?.pickupEntries
          ?.result,
        biome.routeKey,
      );
      // Her result exists only once she is answered: a trade accepted, a contest's result set.
      const declined =
        !nemesisOutcomeAnswered(outcome) ||
        ('response' in outcome && outcome.response === 'decline');
      const policy = catalog.encounterDefinitions.byKey.NemesisRandomEvent?.nemesisRandomEvent;
      if (policy === undefined) return [];
      const required =
        !declined &&
        (outcome.kind === 'goldTrade'
          ? policy.goldTrade.pickupRequiredOnAccept
          : outcome.kind === 'damageTrade'
            ? policy.damageTrade.pickupRequiredOnAccept
            : outcome.kind === 'traitTrade'
              ? policy.traitTrade.pickupRequiredOnAccept
              : outcome.kind === 'freeItem'
                ? policy.freeItem.pickupRequired
                : (policy.damageContest.requiredResultRewardTypes as readonly string[]).includes(
                    result?.offer.rewardType ?? '',
                  ));
      return [
        Object.freeze({
          producerLifecycleKey: 'NemesisEventPickup',
          placement: 'afterSource' as const,
          source: createNemesisRandomEventAddress(
            createEncounterPhaseAddress(
              biome,
              { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
              phaseKey,
            ),
          ),
          sourceAction: Object.freeze({ kind: 'interactEncounter' as const, phaseKey }),
          sourceNormal:
            (() => {
              const room = declaration;
              return (
                room !== undefined &&
                directEncounterDefinitionKeyForSlot(
                  catalog,
                  room,
                  occurrence.encounters,
                  phaseKey,
                  room.gameName,
                ) === 'NemesisRandomEvent'
              );
            })() &&
            !declined &&
            result !== null &&
            actions.has(roomActionKey({ kind: 'interactEncounter', phaseKey })),
          siteKey: nemesisGeneratedPickupSiteKey(phaseKey),
          pickups: Object.freeze([Object.freeze({ key: 'result', required })]),
        }),
      ];
    },
  );
}

/**
 * The live producer instances after their exact source acquisition has settled
 * normally.  Structural sites deliberately remain addressable while inactive
 * so an authored source can be restored without losing its nested detail.
 */
export function activeSelectedPickupProducers(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
  acquisitionOrdinal: number,
  routeStartIncoming?: AuthoredRewardState,
): readonly SelectedPickupProducer[] {
  return Object.freeze(
    selectedPickupProducers(
      catalog,
      biome,
      occurrence,
      declaration,
      acquisitionOrdinal,
      routeStartIncoming,
    ).filter((producer) => producer.sourceNormal),
  );
}

/** Exact structurally selected producer for one persisted acquisition entry. */
export function selectedPickupProducerForEntry(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
  siteKey: string,
  entryKey: string,
  acquisitionOrdinal: number,
  routeStartIncoming?: AuthoredRewardState,
): SelectedPickupProducer | undefined {
  return selectedPickupProducers(
    catalog,
    biome,
    occurrence,
    declaration,
    acquisitionOrdinal,
    routeStartIncoming,
  ).find(
    (producer) =>
      producer.siteKey === siteKey && producer.pickups.some((pickup) => pickup.key === entryKey),
  );
}

/**
 * Retain only closed generated pickup detail for the currently selected source
 * descriptors, while keeping Echo's unselected replay rows structural. Every
 * source-owner mutation uses this one occurrence-local repair boundary.
 */
export function reconcileSelectedPickupProducerState(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
  acquisitionOrdinal: number,
  routeStartIncoming?: AuthoredRewardState,
): RoomOccurrence {
  const producers = selectedPickupProducers(
    catalog,
    biome,
    occurrence,
    declaration,
    acquisitionOrdinal,
    routeStartIncoming,
  );
  const echoKeys = new Set(echoLastRewardPickupEntryKeys(catalog, occurrence.encounters));
  const selectedSiteKeys = new Set(producers.map((producer) => producer.siteKey));
  const structuralEntries = new Set(
    producers.flatMap((producer) =>
      producer.pickups.map((pickup) => `${producer.siteKey}\u0000${pickup.key}`),
    ),
  );
  const nextSites: Record<string, import('../model').AuthoredAcquisitionSiteState> = {
    ...(occurrence.acquisitionSites ?? {}),
  };
  if (
    occurrence.state.kind !== 'shop' &&
    nextSites.roomExit?.pickupEntries !== undefined &&
    (echoKeys.size > 0 ||
      producers.some((producer) => producer.siteKey === 'roomExit') ||
      Object.keys(nextSites.roomExit.pickupEntries).some(
        (entryKey) => parseEchoLastRewardPickupEntryKey(entryKey) !== undefined,
      ))
  ) {
    const retained = Object.fromEntries(
      Object.entries(nextSites.roomExit.pickupEntries).filter(([key]) => echoKeys.has(key)),
    );
    if (Object.keys(retained).length === 0) delete nextSites.roomExit;
    else nextSites.roomExit = Object.freeze({ pickupEntries: Object.freeze(retained) });
  }
  for (const siteKey of Object.keys(nextSites))
    if (producerOwnedSiteKey(siteKey) && !selectedSiteKeys.has(siteKey)) delete nextSites[siteKey];
  for (const producer of producers) {
    const current = nextSites[producer.siteKey];
    const existing = current?.pickupEntries ?? {};
    const defaults = createSelectedPickupEntries(catalog, producer, biome.routeKey);
    const preserved =
      producer.siteKey === 'roomExit'
        ? Object.entries(existing).filter(([key]) => echoKeys.has(key))
        : [];
    const pickupEntries = Object.freeze(
      Object.fromEntries([
        ...preserved,
        ...Object.entries(defaults).map(([key, fallback]) => {
          const retained = existing[key];
          return [
            key,
            fallback === null
              ? (retained ?? null)
              : retained !== null && retained?.offer.rewardType === fallback.offer.rewardType
                ? retained
                : fallback,
          ] as const;
        }),
      ]),
    );
    if (Object.keys(pickupEntries).length === 0) delete nextSites[producer.siteKey];
    else nextSites[producer.siteKey] = Object.freeze({ pickupEntries });
  }
  const withoutSites = { ...occurrence };
  delete withoutSites.acquisitionSites;
  const nextActions = occurrence.roomActions.order.filter((reference) => {
    if (reference.kind !== 'interactAcquisitionEntry') return true;
    const key = `${reference.siteKey}\u0000${reference.entryKey}`;
    if (producerOwnedSiteKey(reference.siteKey)) return structuralEntries.has(key);
    if (reference.siteKey === 'roomExit' && echoKeys.has(reference.entryKey))
      return structuralEntries.has(key) || echoKeys.has(reference.entryKey);
    return true;
  });
  return Object.freeze({
    ...withoutSites,
    ...(Object.keys(nextSites).length === 0 ? {} : { acquisitionSites: Object.freeze(nextSites) }),
    ...(nextActions.length === occurrence.roomActions.order.length
      ? {}
      : { roomActions: Object.freeze({ order: Object.freeze(nextActions) }) }),
  });
}

/**
 * Generated pickup sites are derived from their exact source acquisition. Run
 * the one occurrence-local reconciliation on every occurrence changed since
 * `previous` so a source replacement or removal cannot leave orphan sites or
 * actions behind.
 */
export function reconcileGeneratedPickupProducerState(
  previous: ProjectDocument,
  document: ProjectDocument,
  catalog: Catalog,
): ProjectDocument {
  const route = document.route;
  const previousRoute = previous.route.routeKey === route.routeKey ? previous.route : undefined;
  const biomes = route.biomes.map((plan) => {
    if (plan.topology === null) return plan;
    const previousPlan = previousRoute?.biomes.find(
      (candidate) => candidate.biomeKey === plan.biomeKey,
    );
    const biome = createBiomeAddress(route.routeKey, plan.biomeKey);
    const routePosition = resolveRoutePosition(catalog, route, plan.biomeKey);
    let occurrencesChanged = false;
    const occurrences = plan.topology.occurrences.map((occurrence) => {
      const previousOccurrence = previousPlan?.topology?.occurrences.find(
        (candidate) => candidate.occurrenceId === occurrence.occurrenceId,
      );
      if (previousOccurrence === occurrence) return occurrence;
      const rawRoom = catalog.rooms.byKey[occurrence.gameName];
      if (rawRoom === undefined) return occurrence;
      const reconciled = reconcileSelectedPickupProducerState(
        catalog,
        biome,
        occurrence,
        resolveEntryDeclaration(rawRoom, routePosition),
        routePosition.ordinal,
        routeStartIncomingReward(document, routePosition, occurrence) ?? undefined,
      );
      if (reconciled !== occurrence) occurrencesChanged = true;
      return reconciled;
    });
    if (!occurrencesChanged) return plan;
    return Object.freeze({
      ...plan,
      topology: Object.freeze({ ...plan.topology, occurrences: Object.freeze(occurrences) }),
    });
  });
  if (!biomes.some((biome, index) => biome !== route.biomes[index])) return document;
  return Object.freeze({
    ...document,
    route: Object.freeze({ ...route, biomes: Object.freeze(biomes) }),
  });
}
