import {
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  INFERNAL_CONTRACT_ENTRY_KEY,
  INFERNAL_CONTRACT_PEDESTAL_SITE_KEY,
  createAdditionalExitAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  hermesShrineInitialSlotKey,
  routeRoomShop,
  semanticAddressKey,
  stygianWellPurchasedGenerationKeys,
  type BiomeAddress,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import type { Catalog, RoomDeclaration } from '@run-planner/engine/catalog-schema';
import {
  chaosGateHosted,
  type ChaosGatePositionAuthoring,
  type HermesShrineCandidateCapability,
  type ChaosCandidateCapability,
  type PurgingPoolCandidateCapability,
  type StygianWellCandidateCapability,
  type ZagreusContractCandidateCapability,
  type RoomFeatureRefusal,
} from '@run-planner/engine/simulation';
import { roomFeatureRefusalSentences } from '@planner/projections/roomObjectPlacementCopy';
import { challengeSwitchKindLabel } from '@planner/projections/challengeSwitchCopy';
import {
  type WorkspaceFeatureAssessment,
  type WorkspaceFeaturePresence,
  type WorkspaceRoomSummary,
} from '../contract';
import type { WorkspaceEncounterPhase, WorkspaceRoomLocal } from '../contracts/locals';
import type { WorkspaceRoomFeature } from '../contracts/features';
import type { WorkspaceExplicitRewardControl, WorkspaceRewardControl } from '../contracts/rewards';
import type { WorkspaceMarkerDestinationEmitter } from '../navigation/marker-builder';
import { assemblePurgingPoolSlots } from './feature-roll-assembly';

export interface WorkspaceOccurrenceFeaturesInput {
  readonly biome: BiomeAddress;
  readonly catalog: Catalog;
  /** Where the authored Chaos gate spawns, chosen or default. */
  readonly chaosGatePosition?: ChaosGatePositionAuthoring;
  readonly facts: {
    readonly authoredAdditionalExitKeys: readonly string[];
    readonly detailsActive: boolean;
    readonly chaosPlacement?: ChaosCandidateCapability;
    readonly chaosGateForced: boolean;
    readonly zagreusContractPlacement?: ZagreusContractCandidateCapability;
  };
  readonly hermesShrineAssessment?: (
    owner: import('@run-planner/engine/authored-project').OccurrenceAddress,
  ) => HermesShrineCandidateCapability | undefined;
  readonly markerDestinations: WorkspaceMarkerDestinationEmitter;
  readonly occurrence: RoomOccurrence;
  /** The occurrence's projected reward leaves; the Contract pedestal's item is one of them. */
  readonly rewardControls: readonly WorkspaceRewardControl[];
  readonly purgingPoolAssessment?: (
    owner: import('@run-planner/engine/authored-project').OccurrenceAddress,
  ) => PurgingPoolCandidateCapability | undefined;
  readonly stygianWellAssessment?: (
    owner: import('@run-planner/engine/authored-project').OccurrenceAddress,
  ) => StygianWellCandidateCapability | undefined;
}

export interface WorkspaceOccurrenceFeatureAssembly {
  readonly features: readonly WorkspaceRoomFeature[];
  readonly chaosSpawn: WorkspaceRoomSummary['chaosSpawn'];
  readonly zagreusSpawn: WorkspaceRoomSummary['zagreusSpawn'];
}

function distinct(values: readonly string[]): readonly string[] {
  return Object.freeze([...new Set(values)]);
}

function declaredRoomShopItemKeys(catalog: Catalog, slotKey: string): readonly string[] {
  const profile = catalog.rewards.shops.byKey.RoomShop;
  if (profile === undefined) return Object.freeze([]);
  const groupKey = profile?.slots.byKey[slotKey]?.groupKey;
  return groupKey === undefined
    ? Object.freeze([])
    : Object.freeze(
        (profile.groups.byKey[groupKey]?.options.values ?? []).map((option) => option.key),
      );
}

function declaredRoomShopAllItemKeys(catalog: Catalog): readonly string[] {
  const profile = catalog.rewards.shops.byKey.RoomShop;
  return profile === undefined
    ? Object.freeze([])
    : distinct(
        profile.groups.values.flatMap((group) => group.options.values.map((option) => option.key)),
      );
}

function declaredSurfaceShopRewardTypes(catalog: Catalog, slotKey: string): readonly string[] {
  const profile = catalog.rewards.shops.byKey.SurfaceShop;
  if (profile === undefined) return Object.freeze([]);
  const groupKey = profile?.slots.byKey[slotKey]?.groupKey;
  return groupKey === undefined
    ? Object.freeze([])
    : (profile.groups.byKey[groupKey]?.rewardTypes ?? Object.freeze([]));
}

function declaredSurfaceShopAllRewardTypes(catalog: Catalog): readonly string[] {
  const profile = catalog.rewards.shops.byKey.SurfaceShop;
  return profile === undefined
    ? Object.freeze([])
    : distinct(profile.groups.values.flatMap((group) => group.rewardTypes));
}

function declaredPurgingPoolTraitKeys(catalog: Catalog): readonly string[] {
  return distinct(
    catalog.traitGivers.values
      .filter((giver) => giver.shopAwareGodTrait)
      .flatMap((giver) => giver.traitKeys),
  );
}

export function assembleOccurrenceFeatures(
  input: WorkspaceOccurrenceFeaturesInput,
  room: RoomDeclaration,
  encounterPhases: readonly WorkspaceEncounterPhase[],
  roomLocal: WorkspaceRoomLocal,
): WorkspaceOccurrenceFeatureAssembly {
  const zagreusDeclaration = room.additionalExits.find(
    (candidate) => candidate.kind === 'zagreusContract',
  );
  const zagreusSpawn =
    zagreusDeclaration === undefined ||
    input.facts.authoredAdditionalExitKeys.includes(zagreusDeclaration.key) ||
    !input.facts.detailsActive ||
    roomLocal.kind !== 'shop' ||
    !roomLocal.materialized
      ? undefined
      : (() => {
          const owner = createAdditionalExitAddress(
            input.biome,
            input.occurrence.occurrenceId,
            zagreusDeclaration.key,
          );
          return Object.freeze({
            marker: input.markerDestinations.marker(owner),
            materialized: true,
            owner,
          });
        })();
  const chaosDeclaration = room.additionalExits.find((candidate) => candidate.kind === 'chaos');
  // A room that never hosts a natural gate offers no toggle.
  const chaosSpawn =
    chaosDeclaration === undefined ||
    !chaosGateHosted(input.catalog, input.biome.biomeKey, room.gameName) ||
    input.facts.authoredAdditionalExitKeys.includes(chaosDeclaration.key) ||
    !input.facts.detailsActive
      ? undefined
      : (() => {
          const owner = createAdditionalExitAddress(
            input.biome,
            input.occurrence.occurrenceId,
            chaosDeclaration.key,
          );
          return Object.freeze({
            authorable: input.facts.chaosPlacement?.placementEligible === true,
            marker: input.markerDestinations.marker(owner),
            owner,
          });
        })();
  return Object.freeze({
    features: roomFeatures(input, room, encounterPhases, zagreusSpawn, chaosSpawn),
    chaosSpawn,
    zagreusSpawn,
  });
}

/**
 * An absent Chaos gate's or Contract's presence: enabled where the reached
 * source admits it, else locked with each rule refusing it.
 */
function absentPresence(
  catalog: Catalog,
  feature: 'chaosGate' | 'zagreusContract',
  placement:
    | {
        readonly placementEligible: boolean;
        readonly refusals: readonly RoomFeatureRefusal[];
      }
    | undefined,
): Extract<WorkspaceFeaturePresence, { readonly kind: 'optionalAbsent' }> {
  if (placement?.placementEligible === true)
    return Object.freeze({ kind: 'optionalAbsent' as const, enabled: true });
  return Object.freeze({
    kind: 'optionalAbsent' as const,
    enabled: false,
    lock: Object.freeze(
      placement === undefined
        ? { reason: 'unreached' as const }
        : {
            reason: 'refused' as const,
            sentences: roomFeatureRefusalSentences(feature, placement.refusals, (kind) =>
              challengeSwitchKindLabel(catalog, kind),
            ),
          },
    ),
  });
}

function roomFeatures(
  input: WorkspaceOccurrenceFeaturesInput,
  room: RoomDeclaration,
  encounterPhases: readonly WorkspaceEncounterPhase[],
  zagreusSpawn: WorkspaceRoomSummary['zagreusSpawn'],
  chaosSpawn: WorkspaceRoomSummary['chaosSpawn'],
): readonly WorkspaceRoomFeature[] {
  const authored = new Set(input.facts.authoredAdditionalExitKeys);
  const additionalOwner = (key: string) =>
    createAdditionalExitAddress(input.biome, input.occurrence.occurrenceId, key);
  const zagreus = room.additionalExits.find((candidate) => candidate.kind === 'zagreusContract');
  const chaos = room.additionalExits.find((candidate) => candidate.kind === 'chaos');
  const authoredChaos = input.occurrence.additionalExits?.find((exit) => exit.kind === 'chaos');
  const gatePosition = authoredChaos === undefined ? undefined : input.chaosGatePosition;
  const invalidPosition =
    gatePosition?.spawnPointIndex !== undefined &&
    !gatePosition.spawnPointIndices.includes(gatePosition.spawnPointIndex);
  const position =
    gatePosition !== undefined && (gatePosition.spawnPointIndices.length > 1 || invalidPosition)
      ? Object.freeze({
          ...(gatePosition.spawnPointIndex === undefined
            ? {}
            : { value: gatePosition.spawnPointIndex }),
          choices: gatePosition.spawnPointIndices,
          invalid: invalidPosition,
        })
      : undefined;
  const poolOwner = createOccurrenceAddress(input.biome, input.occurrence.occurrenceId);
  const featureAddress = (
    target: import('@run-planner/engine/authored-project').RoomFeatureTarget,
  ) => createRoomFeatureAddress(poolOwner, target);
  const poolAssessment = input.purgingPoolAssessment?.(poolOwner);
  const shrineAssessment = input.hermesShrineAssessment?.(poolOwner);
  const wellAssessment = input.stygianWellAssessment?.(poolOwner);
  const shrine = input.occurrence.hermesShrine;
  // Each stocked item carries the delay rolled with it.
  const shrineDelay = (
    generationKey: import('@run-planner/engine/authored-project').HermesShrineGenerationKey,
  ) => {
    const slotKey = hermesShrineInitialSlotKey(generationKey);
    return (
      (slotKey === undefined ? shrine?.travelDealRefill?.offer : shrine?.offerBySlot[slotKey])
        ?.delay ?? null
    );
  };
  const shrineRefillBought = input.occurrence.roomActions.order.some(
    (reference) =>
      reference.kind === 'purchaseHermesShrineOffer' &&
      reference.generationKey === 'travelDealRefill',
  );
  const well = input.occurrence.stygianWell;
  const pool = input.occurrence.purgingPool;
  const declaredPoolTraitKeys = declaredPurgingPoolTraitKeys(input.catalog);
  const declaredWellAllItemKeys = declaredRoomShopAllItemKeys(input.catalog);
  const declaredShrineAllRewardTypes = declaredSurfaceShopAllRewardTypes(input.catalog);
  return Object.freeze([
    ...(routeRoomShop(room, input.biome.routeKey) === undefined &&
    well === undefined &&
    wellAssessment === undefined
      ? []
      : [
          (() => {
            const wellForced =
              routeRoomShop(room, input.biome.routeKey)?.forced === true ||
              wellAssessment?.required === true;
            const wellPresence =
              well === undefined
                ? wellForced
                  ? Object.freeze({ kind: 'forcedPresent' as const })
                  : Object.freeze({
                      kind: 'optionalAbsent' as const,
                      enabled: wellAssessment?.placementEligible === true,
                    })
                : wellForced
                  ? Object.freeze({ kind: 'forcedPresent' as const })
                  : Object.freeze({ kind: 'optionalPresent' as const });
            const itemLabel = (itemKey: string): string =>
              input.catalog.rewards.shops.byKey.RoomShop?.groups.values
                .flatMap((group) => group.options.values)
                .find((option) => option.key === itemKey)?.label ?? itemKey;
            const purchased = new Set(
              stygianWellPurchasedGenerationKeys(input.occurrence.roomActions.order),
            );
            const initialSlots =
              well === undefined
                ? []
                : (['healing', 'secondLeft', 'secondRight'] as const).map((slotKey) => {
                    const generationKey = `initial:${slotKey}` as const;
                    const selected = well.offerKeyBySlot[slotKey];
                    const address = featureAddress({ kind: 'stygianWellOffer', generationKey });
                    return Object.freeze({
                      address,
                      marker: input.markerDestinations.marker(address),
                      key: slotKey,
                      generationKey,
                      label:
                        input.catalog.rewards.shops.byKey.RoomShop?.slots.byKey[slotKey]?.label ??
                        slotKey,
                      itemKey: selected,
                      ...(selected === null ? {} : { itemLabel: itemLabel(selected) }),
                      candidateItemKeys:
                        wellAssessment?.candidateItemKeysBySlot[slotKey] ??
                        declaredRoomShopItemKeys(input.catalog, slotKey),
                      candidateItems: Object.freeze(
                        (
                          wellAssessment?.candidateItemKeysBySlot[slotKey] ??
                          declaredRoomShopItemKeys(input.catalog, slotKey)
                        ).map((key) => Object.freeze({ key, label: itemLabel(key) })),
                      ),
                      offerInteractionKey: `stygianWellOffer:${semanticAddressKey(poolOwner)}:${generationKey}`,
                      purchased: purchased.has(generationKey),
                    });
                  });
            const refill =
              well === undefined ||
              (wellAssessment?.travelDealRefill === undefined &&
                !purchased.has('travelDealRefill') &&
                (wellAssessment !== undefined ||
                  (well.travelDealRefillKey === undefined &&
                    well.twistResultKeyByGeneration?.travelDealRefill == null)))
                ? undefined
                : (() => {
                    const generationKey = 'travelDealRefill' as const;
                    const selected = well.travelDealRefillKey ?? null;
                    const candidates =
                      wellAssessment === undefined
                        ? declaredWellAllItemKeys
                        : (wellAssessment.travelDealRefill?.candidateItemKeys ?? Object.freeze([]));
                    const address = featureAddress({ kind: 'stygianWellOffer', generationKey });
                    const sourceGenerationKey =
                      wellAssessment?.travelDealRefill?.sourceGenerationKey;
                    return Object.freeze({
                      address,
                      marker: input.markerDestinations.marker(address),
                      key: 'travelDealRefill' as const,
                      generationKey,
                      label: 'Travel Deal',
                      itemKey: selected,
                      ...(selected === null ? {} : { itemLabel: itemLabel(selected) }),
                      candidateItemKeys: candidates,
                      candidateItems: Object.freeze(
                        candidates.map((key) => Object.freeze({ key, label: itemLabel(key) })),
                      ),
                      offerInteractionKey: `stygianWellOffer:${semanticAddressKey(poolOwner)}:${generationKey}`,
                      purchased: purchased.has(generationKey),
                      ...(sourceGenerationKey === undefined ? {} : { sourceGenerationKey }),
                    });
                  })();
            const presenceAddress = featureAddress({ kind: 'stygianWellPresence' });
            const inventoryAddress = featureAddress({ kind: 'stygianWellInventory' });
            return Object.freeze({
              assessment: (wellAssessment === undefined
                ? 'unassessed'
                : 'assessed') as WorkspaceFeatureAssessment,
              kind: 'stygianWell' as const,
              presence: wellPresence,
              presenceAddress,
              presenceMarker: input.markerDestinations.marker(presenceAddress),
              ...(well === undefined
                ? {}
                : {
                    inventoryAddress,
                    inventoryMarker: input.markerDestinations.marker(inventoryAddress),
                  }),
              slots: Object.freeze(initialSlots),
              ...(refill === undefined ? {} : { travelDealRefill: refill }),
            });
          })(),
        ]),
    ...(room.surfaceShop === undefined && shrine === undefined && shrineAssessment === undefined
      ? []
      : [
          (() => {
            const shrineForced =
              room.surfaceShop?.forced === true || shrineAssessment?.required === true;
            const shrinePresence =
              shrine === undefined
                ? shrineForced
                  ? Object.freeze({ kind: 'forcedPresent' as const })
                  : Object.freeze({
                      kind: 'optionalAbsent' as const,
                      enabled: shrineAssessment?.placementEligible === true,
                    })
                : shrineForced
                  ? Object.freeze({ kind: 'forcedPresent' as const })
                  : Object.freeze({ kind: 'optionalPresent' as const });
            const presenceAddress = featureAddress({ kind: 'hermesShrinePresence' });
            const inventoryAddress = featureAddress({ kind: 'hermesShrineInventory' });
            return Object.freeze({
              assessment: (shrineAssessment === undefined
                ? 'unassessed'
                : 'assessed') as WorkspaceFeatureAssessment,
              kind: 'hermesShrine' as const,
              presence: shrinePresence,
              presenceAddress,
              presenceMarker: input.markerDestinations.marker(presenceAddress),
              ...(shrine === undefined
                ? {}
                : {
                    inventoryAddress,
                    inventoryMarker: input.markerDestinations.marker(inventoryAddress),
                  }),
              slots: Object.freeze(
                shrine === undefined && !shrineForced
                  ? []
                  : (['first', 'secondLeft', 'secondRight'] as const).map((slotKey) => {
                      const generationKey = `initial:${slotKey}` as const;
                      const address = featureAddress({ kind: 'hermesShrineOffer', generationKey });
                      const selected = shrine?.offerBySlot[slotKey]?.rewardType ?? null;
                      const candidateRewardTypes =
                        shrine === undefined
                          ? declaredSurfaceShopRewardTypes(input.catalog, slotKey)
                          : (shrineAssessment?.candidateRewardTypesBySlot[slotKey] ??
                            declaredSurfaceShopRewardTypes(input.catalog, slotKey));
                      return Object.freeze({
                        address,
                        marker: input.markerDestinations.marker(address),
                        key: slotKey,
                        label:
                          input.catalog.rewards.shops.byKey.SurfaceShop?.slots.byKey[slotKey]
                            ?.label ?? slotKey,
                        rewardType: selected,
                        ...(selected === null
                          ? {}
                          : {
                              rewardLabel:
                                input.catalog.rewards.rewardTypes.byKey[selected]?.label ??
                                selected,
                            }),
                        candidateRewardTypes,
                        candidateRewards: Object.freeze(
                          candidateRewardTypes.map((rewardType) =>
                            Object.freeze({
                              rewardType,
                              label:
                                input.catalog.rewards.rewardTypes.byKey[rewardType]?.label ??
                                rewardType,
                            }),
                          ),
                        ),
                        offerInteractionKey: `hermesShrineOffer:${semanticAddressKey(poolOwner)}:${slotKey}`,
                        delay: shrineDelay(generationKey),
                      });
                    }),
              ),
              ...(shrine === undefined ||
              (shrineAssessment?.travelDealRefill === undefined &&
                !shrineRefillBought &&
                (shrineAssessment !== undefined || shrine.travelDealRefill === undefined))
                ? {}
                : {
                    travelDealRefill: (() => {
                      const address = featureAddress({
                        kind: 'hermesShrineOffer',
                        generationKey: 'travelDealRefill',
                      });
                      return Object.freeze({
                        address,
                        marker: input.markerDestinations.marker(address),
                        rewardType: shrine.travelDealRefill?.offer?.rewardType ?? null,
                        ...(shrine.travelDealRefill?.offer === null ||
                        shrine.travelDealRefill?.offer === undefined
                          ? {}
                          : {
                              rewardLabel:
                                input.catalog.rewards.rewardTypes.byKey[
                                  shrine.travelDealRefill.offer.rewardType
                                ]?.label ?? shrine.travelDealRefill.offer.rewardType,
                            }),
                        candidateRewardTypes:
                          shrineAssessment === undefined
                            ? declaredShrineAllRewardTypes
                            : (shrineAssessment.travelDealRefill?.candidateRewardTypes ??
                              Object.freeze([])),
                        candidateRewards: Object.freeze(
                          (shrineAssessment === undefined
                            ? declaredShrineAllRewardTypes
                            : (shrineAssessment.travelDealRefill?.candidateRewardTypes ??
                              Object.freeze([]))
                          ).map((rewardType) =>
                            Object.freeze({
                              rewardType,
                              label:
                                input.catalog.rewards.rewardTypes.byKey[rewardType]?.label ??
                                rewardType,
                            }),
                          ),
                        ),
                        offerInteractionKey: `hermesShrineOffer:${semanticAddressKey(poolOwner)}:travelDealRefill`,
                        delay: shrineDelay('travelDealRefill'),
                        ...(shrineAssessment?.travelDealRefill === undefined
                          ? {}
                          : {
                              sourceGenerationKey:
                                shrineAssessment.travelDealRefill.sourceGenerationKey,
                            }),
                      });
                    })(),
                  }),
            });
          })(),
        ]),
    ...(pool === undefined
      ? []
      : [
          (() => {
            const inventoryAddress = featureAddress({ kind: 'purgingPoolInventory' });
            return Object.freeze({
              assessment: (poolAssessment === undefined
                ? 'unassessed'
                : 'assessed') as WorkspaceFeatureAssessment,
              kind: 'purgingPool' as const,
              inventoryAddress,
              inventoryMarker: input.markerDestinations.marker(inventoryAddress),
              slots: assemblePurgingPoolSlots({
                catalog: input.catalog,
                markerDestinations: input.markerDestinations,
                owner: poolOwner,
                list: 'entry',
                stored: pool.traitKeyBySlot,
                candidatesBySlot: poolAssessment?.candidateTraitKeysBySlot,
                declaredTraitKeys: declaredPoolTraitKeys,
              }),
            });
          })(),
        ]),
    ...(zagreusSpawn?.materialized === true
      ? [
          Object.freeze({
            kind: 'zagreusContract' as const,
            action: 'add' as const,
            presence: absentPresence(
              input.catalog,
              'zagreusContract',
              input.facts.zagreusContractPlacement,
            ),
            control: zagreusSpawn,
          }),
        ]
      : zagreus !== undefined && authored.has(zagreus.key)
        ? [
            Object.freeze({
              kind: 'zagreusContract' as const,
              action: 'remove' as const,
              presence: Object.freeze({ kind: 'optionalPresent' as const }),
              owner: additionalOwner(zagreus.key),
            }),
          ]
        : []),
    ...(chaosSpawn !== undefined
      ? [
          Object.freeze({
            kind: 'chaos' as const,
            action: 'add' as const,
            presence: absentPresence(input.catalog, 'chaosGate', input.facts.chaosPlacement),
            control: chaosSpawn,
          }),
        ]
      : chaos !== undefined && authored.has(chaos.key)
        ? [
            Object.freeze({
              kind: 'chaos' as const,
              action: 'remove' as const,
              presence: Object.freeze({
                kind: input.facts.chaosGateForced
                  ? ('forcedPresent' as const)
                  : ('optionalPresent' as const),
              }),
              owner: additionalOwner(chaos.key),
              ...(position === undefined ? {} : { position }),
              marker: input.markerDestinations.marker(additionalOwner(chaos.key)),
            }),
          ]
        : []),
    ...infernalContractPedestalFeature(input),
  ]);
}

/** The pedestal appears with its projected item control; collecting it is a room action. */
function infernalContractPedestalFeature(
  input: WorkspaceOccurrenceFeaturesInput,
): readonly WorkspaceRoomFeature[] {
  const rewardControl = input.rewardControls.find(
    (control): control is WorkspaceExplicitRewardControl =>
      control.kind === 'explicitReward' && control.owner.kind === 'infernalContractPedestal',
  );
  if (rewardControl === undefined) return Object.freeze([]);
  const entry = createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(
      createOccurrenceAddress(input.biome, input.occurrence.occurrenceId),
      INFERNAL_CONTRACT_PEDESTAL_SITE_KEY,
    ),
    INFERNAL_CONTRACT_ENTRY_KEY,
  );
  return Object.freeze([
    Object.freeze({
      kind: 'infernalContractPedestal' as const,
      rewardControl,
      collect: Object.freeze({
        address: entry,
        marker: input.markerDestinations.marker(entry),
      }),
    }),
  ]);
}
