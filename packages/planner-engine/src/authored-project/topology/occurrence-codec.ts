import {
  decodeSteadyGrowthOutcomes,
  decodeTranscendentEmbryoOutcomes,
} from '../room-state/decoding/timed-outcomes-codec';
import { screenRerollSupported } from '../screen-rerolls';
import {
  attachObjectAnchor,
  decodeObjectAnchor,
  decodeRoomLayout,
  hermesShrineWithoutObject,
} from '../room-layout';
import type { ChallengeSwitchOutcome } from '../model';
import {
  lockedExitsIssue,
  orderedLockedExits,
  unlockExitCustomizationIssue,
} from '../locked-exits';
import type { BiomeLayout, Catalog } from '../../catalog-schema';
import { routeErisHost, routeHasKeepsakeRack, routeRoomShop } from '../route-profile';
import {
  HERMES_SHRINE_DELAYS,
  type HermesShrineDelay,
  type HermesShrineState,
  type AuthoredRewardState,
  type PurgingPoolState,
  type RoomActionState,
  type RoomEncounterState,
  type RoomOccurrence,
} from '../model';
import { declaredRequiredRoomActions, roomActionKey } from '../room-actions/state';
import { decodeRoomActionState } from '../room-state/decoding/room-action-codec';
import {
  assertFeatureRollClosure,
  decodeRerollPins,
  decodeStygianWellState,
} from '../room-state/decoding/well-codec';
import { decodeRoomState } from '../room-state/codec';
import { decodeRoomEncounterState } from '../room-state/decoding/encounter-state-codec';
import { createBiomeAddress, semanticAddressKey } from '../addresses';
import { authoredShopOfferFromState } from '../shop';
import { authoredAcquisitionSources } from '../acquisition/acquisition-sources';
import { resolveAcquisitionRole } from '../../reward-kernel/history';
import {
  createSeaStarDuplicateRewardState,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  parseSeaStarDuplicateSiteKey,
} from '../acquisition/sea-star';
import {
  echoLastRewardPickupEntryKeys,
  parseClockedTraitGeneratedPickupEntryKey,
  parseEchoLastRewardPickupEntryKey,
  parseTraitGeneratedPickupSiteKey,
  parseNemesisGeneratedPickupSiteKey,
  parseHeraclesBountySiteKey,
  nemesisGeneratedPickupSiteKey,
  producerOwnedSiteKey,
  selectedPickupProducers,
} from '../acquisition/pickup-producers';
import { ERIS_GIFT_SITE_KEY } from '../acquisition/eris-gift';
import {
  CHALLENGE_SWITCH_SITE_KEY,
  challengeSwitchCustomizationIssue,
  challengeSwitchHost,
  challengeSwitchShapeIssue,
} from '../acquisition/challenge-switch';
import { decodeGeneratedEncounterCustomization } from '../room-state/decoding/generated-encounter-codec';
import {
  acquisitionSiteStorageKey,
  parseArtificerReplacementEntryKey,
} from '../acquisition/artificer';
import { authoredPickupRoom, pickupPropertiesIn } from '../acquisition/pickup-properties';
import {
  hermesShrinePurchaseAction,
  hermesShrineRushAction,
  offerFor,
  parseHermesShrineDeliveryEntryKey,
} from '../hermes-shrine-delivery';
import { rewardSourceResolvesAtAcquisition } from '../acquisition/reward-state';
import { ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY, TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../shop';
import {
  INFERNAL_CONTRACT_ENTRY_KEY,
  INFERNAL_CONTRACT_PEDESTAL_SITE_KEY,
  roomHasInfernalContractPedestal,
} from '../infernal-contract-pedestal';
import { decodeInfernalContractPedestal } from '../room-state/decoding/infernal-contract-pedestal-codec';
import { roomHasPhantomExit } from '../phantom-exit';
import { decodePhantomExit } from '../room-state/decoding/phantom-exit-codec';
import {
  expectArray,
  expectExactKeys,
  expectNonBlankString,
  expectRecord,
  failProjectDocument,
} from '../validation';
import type { DecodedTopologyStructure } from './decoding/coordinator';
import { decodeAcquisitionSites } from '../room-state/decoding/acquisition-site-codec';
import { decodeFountainRarityResult } from '../fountain-rarity-codec';
import { decodeKeepsakeEquipResults } from '../keepsake-equip-codec';
import { expectString } from '../validation';
import type { ResolvedRoutePosition } from '../route-context';
import { resolveEntryDeclaration } from '../room-state/entry-resolution';
import {
  decodeCountedOffer,
  decodeRerolledRewardState,
  decodeRewardState,
} from '../room-state/decoding/reward-acquisition-codec';
import { requireCountedBinding } from '../room-state/declaration';
import type { ResolvedRewardOffer } from '../../reward-kernel/model';
import {
  composeStartingReward,
  startingRewardAcquisitionFrom,
} from '../room-state/starting-reward';

function decodeErisObservation(
  value: unknown,
  room: NonNullable<Catalog['rooms']['byKey'][string]>,
  routeKey: string,
  path: string,
): NonNullable<RoomOccurrence['eris']> {
  if (routeErisHost(room, routeKey) === undefined)
    failProjectDocument(path, `${room.gameName} hosts no Eris on route ${routeKey}`);
  const raw = expectRecord(value, path);
  expectExactKeys(raw, ['spawned'], path);
  if (raw.spawned !== true) failProjectDocument(`${path}.spawned`, 'must be true when present');
  return Object.freeze({ spawned: true });
}

function decodeChallengeSwitch(
  value: unknown,
  catalog: Catalog,
  gameName: string,
  path: string,
): NonNullable<RoomOccurrence['challengeSwitch']> {
  if (challengeSwitchHost(catalog, gameName) === undefined)
    failProjectDocument(path, `${gameName} hosts no challenge switch`);
  const raw = expectRecord(value, path);
  // A legacy Time claim `gold` is ignored: the gold ledger pays the catalog's estimate.
  const hasGold = Object.hasOwn(raw, 'gold');
  const hasElite = Object.hasOwn(raw, 'elite');
  const hasCustomization = Object.hasOwn(raw, 'customization');
  expectExactKeys(
    raw,
    [
      'variantKey',
      'outcome',
      'nectarDropped',
      ...(hasGold ? ['gold'] : []),
      ...(hasElite ? ['elite'] : []),
      ...(hasCustomization ? ['customization'] : []),
    ],
    path,
  );
  const elite = hasElite
    ? (() => {
        const record = expectRecord(raw.elite, `${path}.elite`);
        expectExactKeys(record, ['enemyKey', 'attributeKeys'], `${path}.elite`);
        if (!Array.isArray(record.attributeKeys))
          failProjectDocument(`${path}.elite.attributeKeys`, 'must be an array');
        return Object.freeze({
          enemyKey: expectString(record.enemyKey, `${path}.elite.enemyKey`),
          attributeKeys: Object.freeze(
            (record.attributeKeys as unknown[]).map((key, index) =>
              expectString(key, `${path}.elite.attributeKeys[${index}]`),
            ),
          ),
        });
      })()
    : undefined;
  const variantKey = expectString(raw.variantKey, `${path}.variantKey`);
  if (
    raw.outcome !== null &&
    !['left', 'finished', 'hitless', 'failed'].includes(raw.outcome as string)
  )
    failProjectDocument(`${path}.outcome`, 'must be null, left, finished, hitless or failed');
  if (typeof raw.nectarDropped !== 'boolean')
    failProjectDocument(`${path}.nectarDropped`, 'must be boolean');
  const customization = hasCustomization
    ? (() => {
        const record = expectRecord(raw.customization, `${path}.customization`);
        if (Object.keys(record).length === 0)
          failProjectDocument(`${path}.customization`, 'must not be empty');
        // Every switch encounter decision is a generated composition.
        const decisions = Object.fromEntries(
          Object.entries(record).map(([decisionKey, value]) => {
            const decisionPath = `${path}.customization.${decisionKey}`;
            const parsed = decodeGeneratedEncounterCustomization(
              expectRecord(value, decisionPath),
              decisionPath,
            );
            const issue = challengeSwitchCustomizationIssue(
              catalog,
              gameName,
              variantKey,
              decisionKey,
              parsed,
            );
            if (issue !== undefined) failProjectDocument(decisionPath, issue);
            return [decisionKey, parsed];
          }),
        );
        return Object.freeze(decisions);
      })()
    : undefined;
  const challengeSwitch = Object.freeze({
    variantKey,
    outcome: raw.outcome as ChallengeSwitchOutcome | null,
    nectarDropped: raw.nectarDropped,
    ...(elite === undefined ? {} : { elite }),
    ...(customization === undefined ? {} : { customization }),
  });
  const issue = challengeSwitchShapeIssue(catalog, challengeSwitch);
  if (issue !== undefined) failProjectDocument(path, issue);
  return challengeSwitch;
}

function decodeLockedExits(
  value: unknown,
  catalog: Catalog,
  occurrence: Pick<RoomOccurrence, 'gameName' | 'challengeSwitch'>,
  path: string,
): readonly string[] {
  const exitKeys = expectArray(value, path).map((entry, index) =>
    expectNonBlankString(entry, `${path}[${index}]`),
  );
  if (exitKeys.length === 0) failProjectDocument(path, 'must not be empty');
  const issue = lockedExitsIssue(catalog, occurrence, exitKeys);
  if (issue !== undefined) failProjectDocument(path, issue);
  const ordered = orderedLockedExits(catalog, occurrence.gameName, exitKeys);
  if (ordered.length !== exitKeys.length || ordered.some((key, index) => key !== exitKeys[index]))
    failProjectDocument(path, 'must list each door once in exit order');
  return ordered;
}

function decodeKeepsakeRackState(
  value: unknown,
  catalog: Catalog,
  path: string,
): NonNullable<RoomOccurrence['keepsakeRack']> {
  const raw = expectRecord(value, path);
  const hasEquipResults = Object.hasOwn(raw, 'equipResults');
  expectExactKeys(raw, ['keepsakeKey', ...(hasEquipResults ? ['equipResults'] : [])], path);
  const keepsakeKey =
    raw.keepsakeKey === null ? null : expectString(raw.keepsakeKey, `${path}.keepsakeKey`);
  if (keepsakeKey !== null && catalog.keepsakes.byKey[keepsakeKey] === undefined)
    failProjectDocument(`${path}.keepsakeKey`, 'unknown keepsake');
  if (keepsakeKey === null && hasEquipResults)
    failProjectDocument(`${path}.equipResults`, 'an unchanged rack has no equip results');
  return Object.freeze({
    keepsakeKey,
    ...(hasEquipResults
      ? {
          equipResults: decodeKeepsakeEquipResults(
            raw.equipResults,
            `${path}.equipResults`,
            catalog,
          ),
        }
      : {}),
  });
}

function decodePurgingPoolState(
  value: unknown,
  catalog: Catalog,
  room: NonNullable<Catalog['rooms']['byKey'][string]>,
  path: string,
): PurgingPoolState {
  if (room.purgingPool === undefined)
    failProjectDocument(path, 'requires a room declaration with a Purging Pool');
  const raw = expectRecord(value, path);
  const hasRerollPins = Object.hasOwn(raw, 'rerollTraitKeyBySlot');
  const hasRefresh = Object.hasOwn(raw, 'refreshTraitKeyBySlot');
  expectExactKeys(
    raw,
    [
      'traitKeyBySlot',
      ...(hasRefresh ? ['refreshTraitKeyBySlot'] : []),
      ...(hasRerollPins ? ['rerollTraitKeyBySlot'] : []),
    ],
    path,
  );
  const traits = expectRecord(raw.traitKeyBySlot, `${path}.traitKeyBySlot`);
  expectExactKeys(traits, [...room.purgingPool.slotKeys], `${path}.traitKeyBySlot`);
  const traitKeyBySlot = Object.fromEntries(
    room.purgingPool.slotKeys.map((slot) => {
      const value = traits[slot];
      if (value === null) return [slot, null];
      const traitKey = expectString(value, `${path}.traitKeyBySlot.${slot}`);
      if (catalog.traits.byKey[traitKey] === undefined)
        failProjectDocument(`${path}.traitKeyBySlot.${slot}`, 'unknown trait');
      return [slot, traitKey];
    }),
  ) as Readonly<Record<'left' | 'middle' | 'right', string | null>>;
  const rerollTraitKeyBySlot = hasRerollPins
    ? decodeRerollPins(
        raw.rerollTraitKeyBySlot,
        `${path}.rerollTraitKeyBySlot`,
        room.purgingPool.slotKeys,
        (entry, entryPath) => {
          const traitKey = expectNonBlankString(entry, entryPath);
          if (catalog.traits.byKey[traitKey] === undefined)
            failProjectDocument(entryPath, 'unknown trait');
          return traitKey;
        },
      )
    : undefined;
  const refreshTraitKeyBySlot = hasRefresh
    ? (() => {
        const refreshPath = `${path}.refreshTraitKeyBySlot`;
        const pins = expectRecord(raw.refreshTraitKeyBySlot, refreshPath);
        if (Object.keys(pins).length === 0)
          failProjectDocument(refreshPath, 'must stock at least one slot');
        return Object.freeze(
          Object.fromEntries(
            Object.entries(pins).map(([slotKey, entry]) => {
              if (!room.purgingPool!.slotKeys.includes(slotKey as never))
                failProjectDocument(refreshPath, `contains unknown slot ${slotKey}`);
              const traitKey = expectNonBlankString(entry, `${refreshPath}.${slotKey}`);
              if (catalog.traits.byKey[traitKey] === undefined)
                failProjectDocument(`${refreshPath}.${slotKey}`, 'unknown trait');
              return [slotKey, traitKey];
            }),
          ),
        ) as Readonly<Partial<Record<'left' | 'middle' | 'right', string>>>;
      })()
    : undefined;
  return Object.freeze({
    traitKeyBySlot: Object.freeze(traitKeyBySlot),
    ...(refreshTraitKeyBySlot === undefined ? {} : { refreshTraitKeyBySlot }),
    ...(rerollTraitKeyBySlot === undefined ? {} : { rerollTraitKeyBySlot }),
  });
}

function decodeOrdinaryHermesShrineState(
  value: unknown,
  catalog: Catalog,
  path: string,
): HermesShrineState {
  const raw = expectRecord(value, path);
  const hasRefill = Object.hasOwn(raw, 'travelDealRefill');
  expectExactKeys(raw, ['offerBySlot', ...(hasRefill ? ['travelDealRefill'] : [])], path);
  const offers = expectRecord(raw.offerBySlot, `${path}.offerBySlot`);
  const slots = ['first', 'secondLeft', 'secondRight'] as const;
  expectExactKeys(offers, slots, `${path}.offerBySlot`);
  const offerBySlot = Object.freeze(
    Object.fromEntries(
      slots.map((slot) => [
        slot,
        decodeHermesShrineInventoryOffer(offers[slot], catalog, `${path}.offerBySlot.${slot}`),
      ]),
    ) as Record<
      import('../model').HermesShrineSlotKey,
      import('../model').HermesShrineInventoryOffer | null
    >,
  );
  const travelDealRefill = !hasRefill
    ? undefined
    : (() => {
        const refill = expectRecord(raw.travelDealRefill, `${path}.travelDealRefill`);
        expectExactKeys(refill, ['offer'], `${path}.travelDealRefill`);
        return Object.freeze({
          offer: decodeHermesShrineInventoryOffer(
            refill.offer,
            catalog,
            `${path}.travelDealRefill.offer`,
          ),
        });
      })();
  return Object.freeze({
    offerBySlot,
    ...(travelDealRefill === undefined ? {} : { travelDealRefill }),
  }) as HermesShrineState;
}

function decodeHermesShrineInventoryOffer(
  value: unknown,
  catalog: Catalog,
  path: string,
): import('../model').HermesShrineInventoryOffer | null {
  if (value === null) return null;
  const raw = expectRecord(value, path);
  expectExactKeys(raw, ['rewardType', 'delay'], path);
  const rewardType = expectString(raw.rewardType, `${path}.rewardType`);
  if (catalog.rewards.rewardTypes.byKey[rewardType] === undefined)
    failProjectDocument(`${path}.rewardType`, 'unknown reward type');
  if (!HERMES_SHRINE_DELAYS.includes(raw.delay as HermesShrineDelay))
    failProjectDocument(`${path}.delay`, 'must be 2 through 8');
  return Object.freeze({ rewardType, delay: raw.delay as HermesShrineDelay });
}

function assertHermesShrineDeliveryActionClosure(
  catalog: Catalog,
  shrine: HermesShrineState | undefined,
  roomActions: RoomActionState,
  source: {
    readonly routeKey: string;
    readonly biomeKey: string;
    readonly occurrenceId: string;
    readonly gameName: string;
  },
  routePosition: ResolvedRoutePosition,
  path: string,
): void {
  // Each purchase action sells one stocked item.
  for (const reference of roomActions.order)
    if (
      reference.kind === 'purchaseHermesShrineOffer' &&
      (offerFor(shrine, reference.generationKey) ?? null) === null
    )
      failProjectDocument(path, 'Shrine purchase actions require a stocked Shrine offer');
  // A rush is an interaction with a bought item; one ordered before its
  // purchase is kept with its ordering finding.
  for (const reference of roomActions.order)
    if (
      reference.kind === 'rushHermesShrineOffer' &&
      hermesShrinePurchaseAction(roomActions.order, reference.generationKey) === undefined
    )
      failProjectDocument(path, 'Shrine rush actions require their purchase');
  for (const reference of roomActions.order) {
    if (
      reference.kind !== 'interactAcquisitionEntry' ||
      reference.siteKey !== 'hermesShrineDelivery'
    )
      continue;
    const parsed = parseHermesShrineDeliveryEntryKey(reference.entryKey);
    if (parsed === undefined) continue;
    const sourceIsCurrent =
      parsed.routeKey === source.routeKey &&
      parsed.biomeKey === source.biomeKey &&
      parsed.sourceOccurrenceId === source.occurrenceId;
    // A rushed item is optional loot: its rush may have no ranked pickup,
    // but a same-room pickup always belongs to one rush action.
    if (
      sourceIsCurrent &&
      hermesShrineRushAction(roomActions.order, parsed.generationKey) === undefined
    )
      failProjectDocument(path, 'same-room Shrine delivery actions require their rush');
  }
}

function sameStructuredValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null)
    return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((value, index) => sameStructuredValue(value, right[index]));
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).sort();
  const rightKeys = Object.keys(rightRecord).sort();
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key, index) =>
        key === rightKeys[index] && sameStructuredValue(leftRecord[key], rightRecord[key]),
    )
  );
}

export function decodeRoomOccurrence(input: {
  readonly occurrence: DecodedTopologyStructure['occurrences'][number];
  readonly catalog: Catalog;
  readonly layout: BiomeLayout;
  readonly routeKey: string;
  readonly routePosition: ResolvedRoutePosition;
  readonly startingReward: ResolvedRewardOffer | null;
  readonly isTopologyStart: boolean;
}): RoomOccurrence {
  const { raw: rawOccurrence, owner, additionalExits } = input.occurrence;
  const { catalog, layout, routeKey, routePosition } = input;
  const room = catalog.rooms.byKey[rawOccurrence.gameName];
  if (room === undefined || room.mode.kind !== 'authored')
    failProjectDocument(`${rawOccurrence.path}.gameName`, `unknown room ${rawOccurrence.gameName}`);
  if (owner.gameName !== rawOccurrence.gameName)
    failProjectDocument(`${rawOccurrence.path}.gameName`, `owner requires ${owner.gameName}`);
  const contextualRoom = resolveEntryDeclaration(room, routePosition);
  const state = decodeRoomState(
    rawOccurrence.state,
    catalog,
    contextualRoom,
    { ...owner, routeKey },
    `${rawOccurrence.path}.state`,
  );
  const startingRewardAcquisition = rawOccurrence.hasStartingRewardAcquisition
    ? (() => {
        if (!routePosition.isFirst || !input.isTopologyStart) {
          failProjectDocument(
            `${rawOccurrence.path}.startingRewardAcquisition`,
            'is owned only by the first itinerary entry start',
          );
        }
        if (input.startingReward === null) {
          failProjectDocument(
            `${rawOccurrence.path}.startingRewardAcquisition`,
            'requires a route starting reward offer',
          );
        }
        const rawAcquisition = expectRecord(
          rawOccurrence.startingRewardAcquisition,
          `${rawOccurrence.path}.startingRewardAcquisition`,
        );
        // The reward codec decides which role payloads this starting reward requires.
        const optionalPayloads = [
          'traitOffersByAcquisitionRole',
          'levelResolutionsByAcquisitionRole',
          'anvilResultsByAcquisitionRole',
          'hexActivationsByAcquisitionRole',
        ].filter((key) => Object.hasOwn(rawAcquisition, key));
        expectExactKeys(
          rawAcquisition,
          [...optionalPayloads, 'dispositionByAcquisitionRole'],
          `${rawOccurrence.path}.startingRewardAcquisition`,
        );
        const reward = decodeRewardState(
          Object.freeze({
            ...rawAcquisition,
            offer: input.startingReward,
          }),
          catalog,
          `${rawOccurrence.path}.startingRewardAcquisition`,
          (() => {
            const binding = catalog.runStartReward.incomingReward;
            return { kind: 'producerLifecycle' as const, key: binding.producerLifecycleKey };
          })(),
          routeKey,
        );
        return startingRewardAcquisitionFrom(reward);
      })()
    : undefined;
  const routeStartIncoming =
    routePosition.isFirst && input.isTopologyStart
      ? composeStartingReward(input.startingReward, startingRewardAcquisition)
      : undefined;
  const encounters = decodeRoomEncounterState(
    rawOccurrence.encounters,
    catalog,
    contextualRoom,
    `${rawOccurrence.path}.encounters`,
    contextualRoom === room ? undefined : room,
  );
  const anchored = <T extends object>(
    value: unknown,
    path: string,
    admitsNone: boolean,
    decode: (leaf: unknown) => T,
  ): T => {
    const { leaf, anchorId } = decodeObjectAnchor(value, room, path, admitsNone);
    return attachObjectAnchor(decode(leaf), anchorId);
  };
  const hermesShrine = rawOccurrence.hasHermesShrine
    ? anchored(rawOccurrence.hermesShrine, `${rawOccurrence.path}.hermesShrine`, true, (leaf) =>
        decodeOrdinaryHermesShrineState(leaf, catalog, `${rawOccurrence.path}.hermesShrine`),
      )
    : undefined;
  const stygianWell = rawOccurrence.hasStygianWell
    ? anchored(rawOccurrence.stygianWell, `${rawOccurrence.path}.stygianWell`, false, (leaf) =>
        decodeStygianWellState(leaf, `${rawOccurrence.path}.stygianWell`, catalog),
      )
    : undefined;
  const fountainRarityResult = rawOccurrence.hasFountainRarityResult
    ? decodeFountainRarityResult(
        rawOccurrence.fountainRarityResult,
        catalog,
        `${rawOccurrence.path}.fountainRarityResult`,
      )
    : undefined;
  const steadyGrowthOutcomes = decodeSteadyGrowthOutcomes(
    rawOccurrence.steadyGrowthOutcomes,
    catalog,
    `${rawOccurrence.path}.steadyGrowthOutcomes`,
  );
  const transcendentEmbryoOutcomes = decodeTranscendentEmbryoOutcomes(
    rawOccurrence.transcendentEmbryoOutcomes,
    catalog,
    `${rawOccurrence.path}.transcendentEmbryoOutcomes`,
  );
  const purgingPool = rawOccurrence.hasPurgingPool
    ? anchored(rawOccurrence.purgingPool, `${rawOccurrence.path}.purgingPool`, false, (leaf) =>
        decodePurgingPoolState(leaf, catalog, contextualRoom, `${rawOccurrence.path}.purgingPool`),
      )
    : undefined;
  if (
    routeRoomShop(room, routeKey)?.forced === true &&
    room.kind === 'PostBoss' &&
    stygianWell === undefined
  )
    failProjectDocument(`${rawOccurrence.path}.stygianWell`, 'must be an object');
  const routeRack = routeHasKeepsakeRack(room, routeKey);
  if (routeRack !== rawOccurrence.hasKeepsakeRack)
    failProjectDocument(
      `${rawOccurrence.path}.keepsakeRack`,
      routeRack
        ? 'must be an object'
        : `${room.gameName} has no keepsake rack on route ${routeKey}`,
    );
  const keepsakeRack = routeRack
    ? decodeKeepsakeRackState(
        rawOccurrence.keepsakeRack,
        catalog,
        `${rawOccurrence.path}.keepsakeRack`,
      )
    : undefined;
  const eris = rawOccurrence.hasEris
    ? decodeErisObservation(
        rawOccurrence.eris,
        contextualRoom,
        routeKey,
        `${rawOccurrence.path}.eris`,
      )
    : undefined;
  const challengeSwitch = rawOccurrence.hasChallengeSwitch
    ? anchored(
        rawOccurrence.challengeSwitch,
        `${rawOccurrence.path}.challengeSwitch`,
        false,
        (leaf) =>
          decodeChallengeSwitch(
            leaf,
            catalog,
            room.gameName,
            `${rawOccurrence.path}.challengeSwitch`,
          ),
      )
    : undefined;
  const roomLayout = rawOccurrence.hasLayout
    ? decodeRoomLayout(rawOccurrence.layout, room, `${rawOccurrence.path}.layout`)
    : undefined;
  const lockedExits = rawOccurrence.hasLockedExits
    ? decodeLockedExits(
        rawOccurrence.lockedExits,
        catalog,
        { gameName: room.gameName, ...(challengeSwitch === undefined ? {} : { challengeSwitch }) },
        `${rawOccurrence.path}.lockedExits`,
      )
    : undefined;
  const pedestalDeclared = roomHasInfernalContractPedestal(contextualRoom);
  if (pedestalDeclared !== (rawOccurrence.hasInfernalContractPedestal === true))
    failProjectDocument(
      `${rawOccurrence.path}.infernalContractPedestal`,
      pedestalDeclared ? 'must be an object' : `${room.gameName} declares no Contract pedestal`,
    );
  const infernalContractPedestal = pedestalDeclared
    ? decodeInfernalContractPedestal(
        rawOccurrence.infernalContractPedestal,
        catalog,
        routeKey,
        room.gameName,
        `${rawOccurrence.path}.infernalContractPedestal`,
      )
    : undefined;
  const phantomExitDeclared = roomHasPhantomExit(room);
  if (phantomExitDeclared !== (rawOccurrence.hasPhantomExit === true))
    failProjectDocument(
      `${rawOccurrence.path}.phantomExit`,
      phantomExitDeclared ? 'must be an object' : `${room.gameName} declares no phantom exit`,
    );
  const phantomExit = phantomExitDeclared
    ? decodePhantomExit(
        rawOccurrence.phantomExit,
        catalog,
        room,
        `${rawOccurrence.path}.phantomExit`,
      )
    : undefined;
  const rerolledIncomingReward = rawOccurrence.hasRerolledIncomingReward
    ? (() => {
        const path = `${rawOccurrence.path}.rerolledIncomingReward`;
        // A press may name a door whose room draws no counted reward; its item holds no outcomes.
        const binding =
          contextualRoom.incomingReward.kind === 'countedChoice'
            ? contextualRoom.incomingReward
            : undefined;
        return decodeRerolledRewardState(
          rawOccurrence.rerolledIncomingReward,
          catalog,
          path,
          (raw, acquisitionPath) => {
            const counted = requireCountedBinding(contextualRoom, acquisitionPath);
            const reward = decodeRewardState(
              raw,
              catalog,
              acquisitionPath,
              { kind: 'producerLifecycle', key: counted.producerLifecycleKey },
              routeKey,
            );
            return Object.freeze({
              ...reward,
              offer: decodeCountedOffer(reward.offer, catalog, counted, `${path}.offer`),
            });
          },
          (offer) => binding?.allowedRewardTypes.includes(offer.rewardType) === true,
        );
      })()
    : undefined;
  const roomActions = decodeRoomActionState(
    rawOccurrence.roomActions,
    catalog,
    `${rawOccurrence.path}.roomActions`,
  );
  for (const [index, reference] of roomActions.order.entries()) {
    if (reference.kind !== 'reroll' || reference.target.kind !== 'wheelOffer') continue;
    const wheel = state.kind === 'shipCombat' ? state.wheels[reference.target.wheelKey] : undefined;
    if (wheel === undefined || !Object.hasOwn(wheel.offers, reference.target.offerKey))
      failProjectDocument(
        `${rawOccurrence.path}.roomActions.order[${index}].target`,
        'names no wheel offer of this room',
      );
  }
  if (
    roomActions.order.filter((reference) => reference.kind === 'interactInfernalContractPedestal')
      .length > (infernalContractPedestal === undefined ? 0 : 1)
  )
    failProjectDocument(
      `${rawOccurrence.path}.roomActions.order`,
      'a Contract pedestal owns at most one interactInfernalContractPedestal action',
    );
  if (
    eris === undefined &&
    roomActions.order.some((reference) => reference.kind === 'interactEris')
  )
    failProjectDocument(
      `${rawOccurrence.path}.roomActions.order`,
      'an Eris interaction requires the spawned Eris observation',
    );
  if (
    roomActions.order.filter((reference) => reference.kind === 'interactChallengeSwitch').length >
    (challengeSwitch === undefined ? 0 : 1)
  )
    failProjectDocument(
      `${rawOccurrence.path}.roomActions.order`,
      'an observed challenge switch owns at most one interactChallengeSwitch action',
    );
  for (const [index, reference] of roomActions.order.entries()) {
    if (reference.kind !== 'unlockExit') continue;
    const referencePath = `${rawOccurrence.path}.roomActions.order[${index}]`;
    if (!(lockedExits ?? []).includes(reference.exitKey))
      failProjectDocument(`${referencePath}.exitKey`, 'presses a door that is not locked');
  }
  for (const [exitKey, decisions] of Object.entries(encounters.customizationByLockedExit ?? {})) {
    const doorPath = `${rawOccurrence.path}.encounters.customizationByLockedExit.${exitKey}`;
    if (!(lockedExits ?? []).includes(exitKey))
      failProjectDocument(doorPath, 'customizes the fight of a door that is not locked');
    for (const [decisionKey, value] of Object.entries(decisions)) {
      const issue = unlockExitCustomizationIssue(catalog, room.gameName, decisionKey, value);
      if (issue !== undefined) failProjectDocument(`${doorPath}.${decisionKey}`, issue);
    }
  }
  if (
    roomActions.order.filter((reference) => reference.kind === 'interactKeepsakeRack').length >
    (keepsakeRack === undefined ? 0 : 1)
  )
    failProjectDocument(
      `${rawOccurrence.path}.roomActions.order`,
      'a keepsake rack owns at most one interactKeepsakeRack action',
    );
  assertFeatureRollClosure(stygianWell, purgingPool, roomActions, rawOccurrence.path);
  for (const [index, reference] of roomActions.order.entries()) {
    const feature =
      reference.kind === 'rerollStygianWell'
        ? stygianWell
        : reference.kind === 'rerollPurgingPool' || reference.kind === 'sellPurgingPoolTrait'
          ? purgingPool
          : undefined;
    if (
      reference.kind !== 'rerollStygianWell' &&
      reference.kind !== 'rerollPurgingPool' &&
      reference.kind !== 'sellPurgingPoolTrait'
    )
      continue;
    if (feature === undefined)
      failProjectDocument(
        `${rawOccurrence.path}.roomActions.order[${index}]`,
        'requires a present Well or Pool of this room',
      );
    if (
      (reference.kind === 'rerollStygianWell' &&
        !screenRerollSupported(catalog, { kind: 'stygianWell', room })) ||
      (reference.kind === 'rerollPurgingPool' &&
        !screenRerollSupported(catalog, { kind: 'purgingPool', room }))
    )
      failProjectDocument(
        `${rawOccurrence.path}.roomActions.order[${index}]`,
        'this screen cannot be rerolled',
      );
  }
  if (
    hermesShrine !== undefined &&
    (room.surfaceShop === undefined ||
      (room.kind !== 'PostBoss' && room.surfaceShop.forced) ||
      room.surfaceShop.spawnChance <= 0)
  )
    failProjectDocument(
      `${rawOccurrence.path}.hermesShrine`,
      'requires an eligible ordinary Surface Shop host',
    );
  if (
    stygianWell !== undefined &&
    (room.roomShop === undefined ||
      (room.kind !== 'PostBoss' && room.roomShop.forced) ||
      room.roomShop.spawnChance <= 0 ||
      (room.challengeSwitchAnchorCount ?? 0) <= 0)
  )
    failProjectDocument(
      `${rawOccurrence.path}.stygianWell`,
      'requires an eligible ordinary RoomShop Well host',
    );
  const occurrenceWithoutAcquisitionSites: RoomOccurrence = Object.freeze({
    occurrenceId: rawOccurrence.occurrenceId,
    gameName: room.gameName,
    ...(owner.anomalyReplacement === undefined
      ? {}
      : { anomalyReplacement: owner.anomalyReplacement }),
    state,
    ...(startingRewardAcquisition === undefined ? {} : { startingRewardAcquisition }),
    encounters,
    ...(hermesShrine === undefined ? {} : { hermesShrine }),
    ...(stygianWell === undefined ? {} : { stygianWell }),
    ...(fountainRarityResult === undefined ? {} : { fountainRarityResult }),
    ...(steadyGrowthOutcomes === undefined ? {} : { steadyGrowthOutcomes }),
    ...(transcendentEmbryoOutcomes === undefined ? {} : { transcendentEmbryoOutcomes }),
    ...(purgingPool === undefined ? {} : { purgingPool }),
    ...(keepsakeRack === undefined ? {} : { keepsakeRack }),
    ...(eris === undefined ? {} : { eris }),
    ...(challengeSwitch === undefined ? {} : { challengeSwitch }),
    ...(lockedExits === undefined ? {} : { lockedExits }),
    ...(infernalContractPedestal === undefined ? {} : { infernalContractPedestal }),
    ...(phantomExit === undefined ? {} : { phantomExit }),
    ...(rerolledIncomingReward === undefined ? {} : { rerolledIncomingReward }),
    roomActions: Object.freeze({ order: Object.freeze([]) }),
    additionalExits: Object.freeze([]),
  });
  const echoEntryKeys = new Set(echoLastRewardPickupEntryKeys(catalog, encounters));
  const biomeAddress = createBiomeAddress(routeKey, layout.biomeKey);
  // Decode structural sites and then their declaration-owned generated children
  // to a bounded fixed point. A generated source may itself contain a selected
  // producer (for example a Narcissus BlindBox source), so one preliminary
  // pass is not sufficient to establish nested ownership on reload.
  let occurrenceWithPreliminarySites = occurrenceWithoutAcquisitionSites;
  if (rawOccurrence.hasAcquisitionSites) {
    const rawSites = expectRecord(
      rawOccurrence.acquisitionSites,
      `${rawOccurrence.path}.acquisitionSites`,
    );
    let previousIncludedKeys: readonly string[] = Object.freeze([]);
    for (let round = 0; round <= Object.keys(rawSites).length; round += 1) {
      const preliminaryPickupProducers = selectedPickupProducers(
        catalog,
        biomeAddress,
        occurrenceWithPreliminarySites,
        contextualRoom,
        routePosition.ordinal,
        routeStartIncoming ?? undefined,
      );
      const ownedGeneratedSiteKeys = new Set(
        preliminaryPickupProducers
          .filter((producer) => producerOwnedSiteKey(producer.siteKey))
          .map((producer) => producer.siteKey),
      );
      const includedEntries = Object.entries(rawSites).filter(
        ([siteKey]) => !producerOwnedSiteKey(siteKey) || ownedGeneratedSiteKeys.has(siteKey),
      );
      const includedKeys = includedEntries.map(([siteKey]) => siteKey).sort();
      if (
        includedKeys.length === previousIncludedKeys.length &&
        includedKeys.every((siteKey, index) => siteKey === previousIncludedKeys[index])
      )
        break;
      previousIncludedKeys = Object.freeze(includedKeys);
      const preliminaryAcquisitionSites =
        includedEntries.length === 0
          ? undefined
          : decodeAcquisitionSites(
              Object.fromEntries(includedEntries),
              {
                path: rawOccurrence.path,
                gameName: rawOccurrence.gameName,
                routeKey,
                biomeKey: layout.biomeKey,
                occurrenceId: rawOccurrence.occurrenceId,
              },
              catalog,
              preliminaryPickupProducers,
              echoEntryKeys,
              state.kind === 'shop' ? state.shop?.profileKey : undefined,
            );
      occurrenceWithPreliminarySites = Object.freeze({
        ...occurrenceWithoutAcquisitionSites,
        ...(preliminaryAcquisitionSites === undefined
          ? {}
          : { acquisitionSites: preliminaryAcquisitionSites }),
      });
    }
  }
  const pickupProducers = selectedPickupProducers(
    catalog,
    biomeAddress,
    occurrenceWithPreliminarySites,
    contextualRoom,
    routePosition.ordinal,
    routeStartIncoming ?? undefined,
  );
  const decodedAcquisitionSites = rawOccurrence.hasAcquisitionSites
    ? decodeAcquisitionSites(
        rawOccurrence.acquisitionSites,
        {
          path: rawOccurrence.path,
          gameName: rawOccurrence.gameName,
          routeKey,
          biomeKey: layout.biomeKey,
          occurrenceId: rawOccurrence.occurrenceId,
        },
        catalog,
        pickupProducers,
        echoEntryKeys,
        state.kind === 'shop' ? state.shop?.profileKey : undefined,
      )
    : undefined;
  const nemesisPolicy = catalog.encounterDefinitions.byKey.NemesisRandomEvent?.nemesisRandomEvent;
  const acquisitionSites = readContestOffers(decodedAcquisitionSites, encounters, nemesisPolicy);
  const producerSiteKeys = new Set(
    pickupProducers
      .filter((producer) => producerOwnedSiteKey(producer.siteKey))
      .map((producer) => producer.siteKey),
  );
  for (const [phaseKey, outcome] of Object.entries(encounters.nemesisRandomEventByPhase ?? {})) {
    const sitePath = `${rawOccurrence.path}.acquisitionSites.${nemesisGeneratedPickupSiteKey(phaseKey)}.pickupEntries.result`;
    const result =
      acquisitionSites?.[nemesisGeneratedPickupSiteKey(phaseKey)]?.pickupEntries?.result;
    if (outcome === null) {
      if (result !== undefined && result !== null)
        failProjectDocument(sitePath, 'an unresolved Nemesis event must not own a result reward');
      continue;
    }
    if (nemesisPolicy === undefined)
      failProjectDocument(sitePath, 'catalog has no Nemesis event policy');
    // A selected family may retain unresolved interaction-time detail.  The
    // required encounter action owns that repair frontier; no generated pickup
    // exists until a concrete result has been authored.
    if (result === undefined || result === null) continue;
    const rewardType = result.offer.rewardType;
    const valid =
      outcome.kind === 'freeItem'
        ? (nemesisPolicy.freeItem.resultRewardTypes as readonly string[]).includes(rewardType)
        : outcome.kind === 'goldTrade'
          ? nemesisPolicy.goldTrade.variants.some((variant) => variant.rewardType === rewardType)
          : outcome.kind === 'damageTrade'
            ? nemesisPolicy.damageTrade.variants.some(
                (variant) => variant.rewardType === rewardType,
              )
            : outcome.kind === 'traitTrade'
              ? rewardType === nemesisPolicy.traitTrade.fixedResultRewardType
              : (
                  nemesisPolicy.damageContest.successResultRewardTypes as readonly string[]
                ).includes(rewardType);
    if (!valid)
      failProjectDocument(
        sitePath,
        'does not match its declared Nemesis family and result relation',
      );
  }
  for (const [siteKey, site] of Object.entries(acquisitionSites ?? {})) {
    if (
      siteKey === 'hermesShrineDelivery' &&
      Object.keys(site.pickupEntries ?? {}).some(
        (entryKey) =>
          parseHermesShrineDeliveryEntryKey(entryKey) === undefined &&
          parseArtificerReplacementEntryKey(entryKey) === undefined,
      )
    )
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}.pickupEntries`,
        'must contain only exact Shrine delivery or Artificer replacement entry keys',
      );
    if (parseTraitGeneratedPickupSiteKey(siteKey) !== undefined && !producerSiteKeys.has(siteKey))
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}`,
        'does not name a selected generated-pickup source',
      );
    if (parseNemesisGeneratedPickupSiteKey(siteKey) !== undefined && !producerSiteKeys.has(siteKey))
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}`,
        'does not name a selected Nemesis event source',
      );
    if (parseHeraclesBountySiteKey(siteKey) !== undefined && !producerSiteKeys.has(siteKey))
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}`,
        'does not name a phase whose encounter drops a bounty',
      );
    if (
      parseSeaStarDuplicateSiteKey(siteKey) !== undefined &&
      (Object.keys(site.pickupEntries ?? {}).length !== 1 ||
        site.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY] === undefined)
    )
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}.pickupEntries`,
        'must contain exactly the closed Sea Star duplicate entry',
      );
    for (const entryKey of Object.keys(site.pickupEntries ?? {}))
      if (parseEchoLastRewardPickupEntryKey(entryKey) !== undefined && !echoEntryKeys.has(entryKey))
        failProjectDocument(
          `${rawOccurrence.path}.acquisitionSites.${siteKey}.pickupEntries.${entryKey}`,
          'does not name a declaration-owned Echo Last Reward entry',
        );
  }
  const invalidArtificerSite = Object.entries(acquisitionSites ?? {}).some(
    ([siteKey, site]) =>
      siteKey !== 'roomExit' &&
      parseTraitGeneratedPickupSiteKey(siteKey) === undefined &&
      parseNemesisGeneratedPickupSiteKey(siteKey) === undefined &&
      parseHeraclesBountySiteKey(siteKey) === undefined &&
      parseSeaStarDuplicateSiteKey(siteKey) === undefined &&
      siteKey !== ERIS_GIFT_SITE_KEY &&
      siteKey !== CHALLENGE_SWITCH_SITE_KEY &&
      siteKey !== 'hermesShrineDelivery' &&
      siteKey !== INFERNAL_CONTRACT_PEDESTAL_SITE_KEY &&
      Object.keys(site.pickupEntries ?? {}).some(
        (entryKey) => parseArtificerReplacementEntryKey(entryKey) === undefined,
      ),
  );
  if (invalidArtificerSite) {
    failProjectDocument(
      `${rawOccurrence.path}.acquisitionSites`,
      'source-local sites may contain only Artificer replacement entries',
    );
  }
  {
    // A collected acquisition-resolved pedestal item owns exactly its one source entry.
    const pedestalReward = infernalContractPedestal?.reward;
    const ownsPedestalEntry =
      pedestalReward !== null &&
      pedestalReward !== undefined &&
      rewardSourceResolvesAtAcquisition(catalog, pedestalReward.offer) &&
      roomActions.order.some((action) => action.kind === 'interactInfernalContractPedestal');
    const pedestalSite = acquisitionSites?.[INFERNAL_CONTRACT_PEDESTAL_SITE_KEY];
    const pedestalSitePath = `${rawOccurrence.path}.acquisitionSites.${INFERNAL_CONTRACT_PEDESTAL_SITE_KEY}`;
    if (ownsPedestalEntry) {
      const entries = pedestalSite?.pickupEntries ?? {};
      if (Object.keys(entries).length !== 1 || !Object.hasOwn(entries, INFERNAL_CONTRACT_ENTRY_KEY))
        failProjectDocument(
          pedestalSitePath,
          'a collected acquisition-resolved pedestal item requires exactly its acquisition entry',
        );
      const entry = entries[INFERNAL_CONTRACT_ENTRY_KEY];
      if (
        entry !== null &&
        entry !== undefined &&
        entry.offer.rewardType !== pedestalReward.offer.rewardType
      )
        failProjectDocument(pedestalSitePath, 'must retain the pedestal item reward type');
    } else if (pedestalSite !== undefined)
      failProjectDocument(
        pedestalSitePath,
        'requires a collected acquisition-resolved pedestal item',
      );
  }
  if (state.kind === 'shop' && state.shop !== undefined) {
    if (acquisitionSites === undefined || acquisitionSites.roomExit === undefined) {
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites`,
        'materialized Shop requires roomExit state',
      );
    }
    const purchasedOfferKeys = new Set(
      roomActions.order.flatMap((action) =>
        action.kind === 'interactShopOffer'
          ? [action.offerKey]
          : action.kind === 'interactAcquisitionEntry' &&
              action.siteKey === 'roomExit' &&
              action.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY
            ? [action.entryKey]
            : [],
      ),
    );
    const pickupEntries = acquisitionSites.roomExit.pickupEntries ?? {};
    for (const offerKey of purchasedOfferKeys) {
      const reward = authoredShopOfferFromState(state.shop, offerKey)?.reward;
      if (
        reward !== null &&
        reward !== undefined &&
        rewardSourceResolvesAtAcquisition(catalog, reward.offer) &&
        !Object.hasOwn(pickupEntries, offerKey)
      )
        failProjectDocument(
          `${rawOccurrence.path}.acquisitionSites.roomExit.pickupEntries.${offerKey}`,
          'purchased acquisition-resolved Shop reward requires an acquisition entry',
        );
    }
    for (const entryKey of Object.keys(pickupEntries)) {
      const inventoryReward = authoredShopOfferFromState(state.shop, entryKey)?.reward;
      if (
        inventoryReward !== null &&
        inventoryReward !== undefined &&
        rewardSourceResolvesAtAcquisition(catalog, inventoryReward.offer)
      ) {
        if (!purchasedOfferKeys.has(entryKey))
          failProjectDocument(
            `${rawOccurrence.path}.acquisitionSites.roomExit.pickupEntries.${entryKey}`,
            'requires its Shop purchase action',
          );
        continue;
      }
      if (entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY)
        failProjectDocument(
          `${rawOccurrence.path}.acquisitionSites.roomExit.pickupEntries.${entryKey}`,
          'Travel pickup payload is reserved for a purchased acquisition-resolved Shop reward',
        );
      if (entryKey === ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY) continue;
      if (entryKey.startsWith('echoDoubleShop:'))
        failProjectDocument(
          `${rawOccurrence.path}.acquisitionSites.roomExit.pickupEntries.${entryKey}`,
          'source-keyed Echo Shop duplicates are not supported',
        );
      else
        failProjectDocument(
          `${rawOccurrence.path}.acquisitionSites.roomExit.pickupEntries.${entryKey}`,
          'must be a supported supplemental Shop entry',
        );
    }
  } else {
    const expected = pickupProducers
      .filter((producer) => producer.siteKey === 'roomExit')
      .flatMap((producer) => producer.pickups);
    const retainedEchoEntryKeys = Object.keys(
      acquisitionSites?.roomExit?.pickupEntries ?? {},
    ).filter((key) => parseEchoLastRewardPickupEntryKey(key) !== undefined);
    const clockedTraitPickupEntryKeys = Object.keys(
      acquisitionSites?.roomExit?.pickupEntries ?? {},
    ).filter((key) => parseClockedTraitGeneratedPickupEntryKey(key) !== undefined);
    const structurallyOwnedKeys = new Set([
      ...expected.map((pickup) => pickup.key),
      ...echoEntryKeys,
      ...retainedEchoEntryKeys,
      ...clockedTraitPickupEntryKeys,
    ]);
    if (structurallyOwnedKeys.size === 0 && acquisitionSites?.roomExit !== undefined) {
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites`,
        'has no authorable acquisition site',
      );
    }
    if (expected.length > 0 && acquisitionSites?.roomExit?.pickupEntries === undefined)
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.roomExit`,
        'selected pickup producer requires pickupEntries',
      );
    if (structurallyOwnedKeys.size > 0) {
      const entries = acquisitionSites?.roomExit?.pickupEntries ?? {};
      if (
        Object.keys(entries).some((key) => !structurallyOwnedKeys.has(key)) ||
        clockedTraitPickupEntryKeys.some((key) => {
          const entry = entries[key];
          return (
            entry === undefined ||
            entry === null ||
            entry.offer.rewardType !== 'StoreRewardRandomStack'
          );
        }) ||
        expected.some((pickup) => {
          const entry = entries[pickup.key];
          return (
            entry === undefined ||
            (pickup.rewardType === undefined
              ? false
              : entry === null
                ? catalog.rewards.rewardTypes.byKey[pickup.rewardType]?.payloadDomain === undefined
                : entry.offer.rewardType !== pickup.rewardType)
          );
        })
      )
        failProjectDocument(
          `${rawOccurrence.path}.acquisitionSites.roomExit.pickupEntries`,
          'does not match selected descriptor pickups',
        );
    }
    for (const producer of pickupProducers.filter(
      (candidate) => candidate.siteKey !== 'roomExit',
    )) {
      const entries = acquisitionSites?.[producer.siteKey]?.pickupEntries;
      if (
        entries === undefined ||
        Object.keys(entries).some(
          (key) => !producer.pickups.some((pickup) => pickup.key === key),
        ) ||
        producer.pickups.some((pickup) => {
          const entry = entries[pickup.key];
          return (
            entry === undefined ||
            (pickup.rewardType !== undefined &&
              entry !== null &&
              entry.offer.rewardType !== pickup.rewardType)
          );
        })
      )
        failProjectDocument(
          `${rawOccurrence.path}.acquisitionSites.${producer.siteKey}.pickupEntries`,
          'does not match selected descriptor pickups',
        );
    }
  }
  assertHermesShrineDeliveryActionClosure(
    catalog,
    hermesShrine,
    roomActions,
    {
      routeKey: biomeAddress.routeKey,
      biomeKey: biomeAddress.biomeKey,
      occurrenceId: rawOccurrence.occurrenceId,
      gameName: room.gameName,
    },
    routePosition,
    `${rawOccurrence.path}.roomActions.order`,
  );
  if (
    hermesShrineWithoutObject(catalog, occurrenceWithoutAcquisitionSites, routeKey) &&
    roomActions.order.some(
      (reference) =>
        reference.kind === 'purchaseHermesShrineOffer' ||
        reference.kind === 'rushHermesShrineOffer',
    )
  )
    failProjectDocument(
      `${rawOccurrence.path}.roomActions.order`,
      'a Hermes Shrine without its object sells nothing',
    );
  const decodedOccurrence = Object.freeze({
    occurrenceId: rawOccurrence.occurrenceId,
    gameName: room.gameName,
    ...(owner.anomalyReplacement === undefined
      ? {}
      : { anomalyReplacement: owner.anomalyReplacement }),
    state,
    ...(startingRewardAcquisition === undefined ? {} : { startingRewardAcquisition }),
    encounters,
    roomActions,
    ...(hermesShrine === undefined ? {} : { hermesShrine }),
    ...(stygianWell === undefined ? {} : { stygianWell }),
    ...(fountainRarityResult === undefined ? {} : { fountainRarityResult }),
    ...(steadyGrowthOutcomes === undefined ? {} : { steadyGrowthOutcomes }),
    ...(transcendentEmbryoOutcomes === undefined ? {} : { transcendentEmbryoOutcomes }),
    ...(purgingPool === undefined ? {} : { purgingPool }),
    ...(keepsakeRack === undefined ? {} : { keepsakeRack }),
    ...(eris === undefined ? {} : { eris }),
    ...(challengeSwitch === undefined ? {} : { challengeSwitch }),
    ...(lockedExits === undefined ? {} : { lockedExits }),
    ...(infernalContractPedestal === undefined ? {} : { infernalContractPedestal }),
    ...(phantomExit === undefined ? {} : { phantomExit }),
    ...(rerolledIncomingReward === undefined ? {} : { rerolledIncomingReward }),
    ...(acquisitionSites === undefined ? {} : { acquisitionSites }),
    additionalExits,
    ...(roomLayout === undefined ? {} : { layout: roomLayout }),
  });
  if (
    fountainRarityResult !== undefined &&
    !declaredRequiredRoomActions(contextualRoom).some(
      (reference) => reference.kind === 'useFountain',
    )
  )
    failProjectDocument(
      `${rawOccurrence.path}.fountainRarityResult`,
      'requires the declaration-owned fountain action',
    );
  // A pickup takes Artificer only where its properties allow it. A producer's
  // own block stays a repairable finding, as saves have held it, so the codec
  // reads no producer.
  const converted = authoredAcquisitionSources(
    biomeAddress,
    decodedOccurrence,
    routeStartIncoming ?? undefined,
  ).filter(
    (source) =>
      source.reward.dispositionByAcquisitionRole[source.acquisition.acquisitionRole]?.kind ===
      'artificer',
  );
  if (converted.length > 0) {
    const pickupRoom = authoredPickupRoom(
      biomeAddress,
      decodedOccurrence,
      [],
      routeStartIncoming ?? undefined,
    );
    for (const source of converted) {
      const owner = source.acquisition.owner;
      if (pickupPropertiesIn(catalog, pickupRoom, owner).artificer) continue;
      failProjectDocument(
        owner.kind === 'acquisitionEntry'
          ? `${rawOccurrence.path}.acquisitionSites.${acquisitionSiteStorageKey(owner.site)}.pickupEntries.${owner.entryKey}.dispositionByAcquisitionRole.${source.acquisition.acquisitionRole}`
          : rawOccurrence.path,
        'its pickup cannot take Artificer',
      );
    }
  }
  for (const [siteKey, site] of Object.entries(acquisitionSites ?? {})) {
    const seaStar = parseSeaStarDuplicateSiteKey(siteKey);
    if (seaStar === undefined) continue;
    const source = authoredAcquisitionSources(
      biomeAddress,
      decodedOccurrence,
      routeStartIncoming ?? undefined,
    ).find(
      (source) =>
        semanticAddressKey(source.acquisition.owner) === seaStar.sourceKey &&
        source.acquisition.acquisitionRole === seaStar.acquisitionRole,
    );
    if (source === undefined)
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}`,
        'does not name an authored acquisition source',
      );
    if (
      source.acquisition.owner.kind === 'acquisitionEntry' &&
      source.acquisition.owner.site.pointKey.startsWith('seaStarDuplicate:')
    )
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}`,
        'cannot duplicate a Sea Star duplicate',
      );
    const resolved = resolveAcquisitionRole(
      catalog.rewards,
      source.reward.offer,
      seaStar.acquisitionRole,
      'roomRewardPickup',
    );
    if (catalog.rewards.acquisitions.byKey[resolved.acquisition.gameName]?.canDuplicate !== true)
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}`,
        'source declaration cannot duplicate',
      );
    const duplicate = site.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY];
    if (duplicate === undefined || duplicate === null)
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}.pickupEntries`,
        'must contain a concrete Sea Star duplicate',
      );
    const expectedDuplicate = createSeaStarDuplicateRewardState(
      catalog,
      source.reward,
      seaStar.acquisitionRole,
      biomeAddress.routeKey,
    );
    // The generated identity is closed, but a fresh full Pom is its own
    // acquisition: its disposition and unresolved level child can be edited
    // exactly as any other reached Pom. Retained objects keep their offer.
    if (!sameStructuredValue(duplicate.offer, expectedDuplicate.offer))
      failProjectDocument(
        `${rawOccurrence.path}.acquisitionSites.${siteKey}.pickupEntries.${SEA_STAR_DUPLICATE_ENTRY_KEY}`,
        'does not match the Sea Star retained-or-fresh duplicate shape',
      );
    // The proc is an observation: its duplicate lies live until its owner picks it up.
    const expectedAction = Object.freeze({
      kind: 'interactAcquisitionEntry' as const,
      siteKey,
      entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
    });
    if (
      roomActions.order.filter(
        (reference) => roomActionKey(reference) === roomActionKey(expectedAction),
      ).length > 1
    )
      failProjectDocument(
        `${rawOccurrence.path}.roomActions.order`,
        'holds at most one Sea Star duplicate action',
      );
  }
  return decodedOccurrence;
}

/**
 * A contest's site holds its planned success item. Consolation is what a
 * failed contest spawns, never that offer, so a failed contest storing it
 * reads as no offer chosen yet.
 */
type DecodedAcquisitionSites = Readonly<
  Record<string, { readonly pickupEntries?: Readonly<Record<string, AuthoredRewardState | null>> }>
>;

function readContestOffers(
  sites: DecodedAcquisitionSites | undefined,
  encounters: RoomEncounterState,
  policy: Catalog['encounterDefinitions']['byKey'][string]['nemesisRandomEvent'],
): DecodedAcquisitionSites | undefined {
  if (sites === undefined || policy === undefined) return sites;
  let read: Record<string, DecodedAcquisitionSites[string]> | undefined;
  for (const [phaseKey, outcome] of Object.entries(encounters.nemesisRandomEventByPhase ?? {})) {
    if (outcome?.kind !== 'damageContest' || outcome.result !== 'failure') continue;
    const siteKey = nemesisGeneratedPickupSiteKey(phaseKey);
    const site = sites[siteKey];
    if (
      site?.pickupEntries?.result?.offer.rewardType !== policy.damageContest.failureResultRewardType
    )
      continue;
    read ??= { ...sites };
    read[siteKey] = Object.freeze({
      ...site,
      pickupEntries: Object.freeze({ ...site.pickupEntries, result: null }),
    });
  }
  return read === undefined ? sites : Object.freeze(read);
}
