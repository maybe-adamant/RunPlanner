import { routeRoomDeclaration } from '../../route-profile';
import type { Catalog, EncounterSlotBinding, RoomDeclaration } from '../../../catalog-schema';
import { createBiomeAddress, type EncounterPhaseAddress } from '../../addresses';
import {
  NEMESIS_BET_OUTCOMES,
  type AuthoredEncounterCustomization,
  type AuthoredNemesisRandomEventKind,
  type AuthoredNemesisRandomEventOutcome,
  type ProjectDocument,
  type RoomEncounterState,
} from '../../model';
import {
  encounterAuthoringProfileOnRoute,
  encounterAuthoringProfiles,
  encounterBindingsBySlot,
  directEncounterDefinitionKeyForSlot,
  encounterPhaseAuthorsNemesisBet,
  encounterSetForBinding,
} from '../../room-state/encounter-envelope';
import {
  contextuallyReplacedCustomizationDecisions,
  customizationDecisionOwned,
  customizationValueKnown,
  encounterCustomizationDeclarations,
} from '../../room-state/encounter-customization';
import {
  failCommand,
  requireAnomalyRoom,
  requireOccurrence,
  requireRoom,
  requireTopology,
  type LocatedBiome,
} from '../contract';
import { replaceOccurrence, updateOccurrenceTopology } from './mutation';
import { createUnresolvedPickupRewardState } from '../../traits/state';
import {
  nemesisGeneratedPickupSiteKey,
  nemesisOutcomeAnswered,
} from '../../acquisition/pickup-producers';
import { withoutItemsDerivedFromEntry } from '../../acquisition/derived-items';
import { sameOccurrenceValue } from './leaf-value';
import type { EncounterOccurrenceCommand, NemesisRandomEventInteraction } from '../types';
import { decodeGeneratedEncounterCustomization } from '../../room-state/decoding/generated-encounter-codec';
import { resolveEntryDeclaration } from '../../room-state/entry-resolution';

function validateNemesisInteraction(
  catalog: Catalog,
  command: Extract<
    EncounterOccurrenceCommand,
    { readonly kind: 'ReplaceNemesisRandomEventInteraction' }
  >,
): void {
  const policy = catalog.encounterDefinitions.byKey.NemesisRandomEvent?.nemesisRandomEvent;
  if (policy === undefined) failCommand(command, 'catalog has no Nemesis random-event policy');
  if (
    command.value.kind === 'traitTrade' &&
    command.value.traitKey !== null &&
    catalog.traits.byKey[command.value.traitKey] === undefined
  )
    failCommand(command, 'trait trade target is not a catalog trait');
  const reward = nemesisInteractionReward(catalog, command);
  if (reward === null) return;
  const rewardType = reward.rewardType;
  switch (command.value.kind) {
    case 'freeItem':
      if (!(policy.freeItem.resultRewardTypes as readonly string[]).includes(rewardType))
        failCommand(command, 'free item result is outside its declared pool');
      return;
    case 'goldTrade': {
      const variant = policy.goldTrade.variants.find(
        (candidate) => candidate.rewardType === rewardType,
      );
      if (variant === undefined)
        failCommand(command, 'Gold trade result is outside its declared pool');
      return;
    }
    case 'damageTrade': {
      const variant = policy.damageTrade.variants.find(
        (candidate) => candidate.rewardType === rewardType,
      );
      if (variant === undefined)
        failCommand(command, 'damage trade result is outside its declared pool');
      return;
    }
    case 'traitTrade':
      if (rewardType !== policy.traitTrade.fixedResultRewardType)
        failCommand(command, 'trait trade must produce fixed Triple Gold');
      return;
    case 'damageContest':
      // The offer is the planned success item, whatever the result.
      if (
        !(policy.damageContest.successResultRewardTypes as readonly string[]).includes(rewardType)
      )
        failCommand(command, 'contest success result is outside its declared pool');
      return;
  }
}

/** A newly selected family: what she trades and how she is answered are both asked. */
function unansweredNemesisOutcome(
  family: AuthoredNemesisRandomEventKind,
): AuthoredNemesisRandomEventOutcome {
  switch (family) {
    case 'freeItem':
      return Object.freeze({ kind: family });
    case 'goldTrade':
    case 'damageTrade':
      return Object.freeze({ kind: family, response: null });
    case 'traitTrade':
      return Object.freeze({ kind: family, traitKey: null, response: null });
    case 'damageContest':
      return Object.freeze({ kind: family, result: null });
  }
}

function interactionOutcome(
  value: NemesisRandomEventInteraction,
): AuthoredNemesisRandomEventOutcome {
  const { reward: _reward, ...outcome } = value;
  void _reward;
  return Object.freeze(outcome) as AuthoredNemesisRandomEventOutcome;
}

function fixedNemesisReward(
  catalog: Catalog,
  outcome: AuthoredNemesisRandomEventOutcome,
): import('../../../reward-kernel/model').ResolvedRewardOffer | null {
  const policy = catalog.encounterDefinitions.byKey.NemesisRandomEvent?.nemesisRandomEvent;
  if (policy === undefined) return null;
  if (outcome.kind === 'traitTrade')
    return Object.freeze({ rewardType: policy.traitTrade.fixedResultRewardType });
  return null;
}

function selectableBinding(
  catalog: Catalog,
  room: RoomDeclaration,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): Extract<EncounterSlotBinding, { readonly kind: 'set' }> {
  const binding = encounterBindingsBySlot(catalog, room, room.gameName).get(phase.phaseKey);
  if (binding === undefined) {
    failCommand(command, `${room.gameName} has no encounter phase ${phase.phaseKey}`);
  }
  if (binding.kind !== 'set') {
    failCommand(command, `${room.gameName}.${phase.phaseKey} is a fixed encounter phase`);
  }
  return binding;
}

function gorgonSlotOwnedByDeclaration(
  catalog: Catalog,
  binding: EncounterSlotBinding,
  path: string,
): boolean {
  if (binding.kind === 'fixed') {
    return catalog.encounterDefinitions.byKey[binding.encounterDefinitionKey]?.hostsGorgon === true;
  }
  return encounterSetForBinding(catalog, binding, path).encounterDefinitionKeys.some(
    (key) => catalog.encounterDefinitions.byKey[key]?.hostsGorgon === true,
  );
}

function updatedSelections(
  catalog: Catalog,
  room: RoomDeclaration,
  current: RoomEncounterState,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): RoomEncounterState {
  if (
    command.kind === 'ReplaceFigLeafSkip' ||
    command.kind === 'ReplaceAetosWave' ||
    command.kind === 'ReplaceNemesisBetOutcome' ||
    command.kind === 'ReplaceEncounterCustomization' ||
    command.kind === 'ReplaceNemesisRandomEventInteraction' ||
    command.kind === 'ReplaceGorgonDeathDefianceCondition'
  )
    return current;
  const binding = selectableBinding(catalog, room, phase, command);
  const set = encounterSetForBinding(catalog, binding, room.gameName);
  const encounterKey =
    command.kind === 'ResetEncounter'
      ? set.defaultAuthoringProfileKey
      : command.kind === 'SelectNemesisRandomEventFamily'
        ? (() => {
            const profile = encounterAuthoringProfiles(set).find(
              (candidate) =>
                candidate.resolution.kind === 'direct' &&
                candidate.resolution.encounterDefinitionKey === 'NemesisRandomEvent',
            );
            if (profile === undefined)
              failCommand(command, `${phase.phaseKey} does not expose NemesisRandomEvent`);
            return profile.key;
          })()
        : command.encounterKey;
  const profile = encounterAuthoringProfiles(set).find(
    (candidate) => candidate.key === encounterKey,
  );
  if (profile === undefined) {
    failCommand(command, `${encounterKey} is not available from ${set.key}`);
  }
  if (!encounterAuthoringProfileOnRoute(profile, phase.routeKey))
    failCommand(command, `${encounterKey} is not offered on route ${phase.routeKey}`);
  const selectionUnchanged = current.encounterKeyByPhase[phase.phaseKey] === encounterKey;
  const priorOffers = current.traitOffersByPhase ?? {};
  const phaseOffers = { ...(priorOffers[phase.phaseKey] ?? {}) };
  const selectedWithChoice = Object.freeze({
    ...current,
    encounterKeyByPhase: Object.freeze({
      ...current.encounterKeyByPhase,
      [phase.phaseKey]: encounterKey,
    }),
  });
  const nativeEncounterKey = directEncounterDefinitionKeyForSlot(
    catalog,
    room,
    selectedWithChoice,
    phase.phaseKey,
    room.gameName,
  );
  const producer = catalog.encounterDefinitions.byKey[nativeEncounterKey ?? '']?.traitOfferProducer;
  if (selectionUnchanged && command.kind !== 'ResetEncounter') return current;
  if (selectionUnchanged && producer === undefined) return current;
  if (
    producer !== undefined &&
    (command.kind === 'ResetEncounter' || phaseOffers[nativeEncounterKey!] === undefined)
  ) {
    phaseOffers[nativeEncounterKey!] = null;
  }
  const traitOffersByPhase =
    Object.keys(phaseOffers).length === 0
      ? Object.keys(priorOffers).length === 0
        ? undefined
        : priorOffers
      : Object.freeze({ ...priorOffers, [phase.phaseKey]: Object.freeze(phaseOffers) });
  const gorgonResultByPhase = { ...(current.gorgonResultByPhase ?? {}) };
  if (gorgonSlotOwnedByDeclaration(catalog, binding, room.gameName)) {
    gorgonResultByPhase[phase.phaseKey] ??= { athenaTriggerConditionMet: false };
  }
  const priorNemesis = current.nemesisRandomEventByPhase ?? {};
  const nemesisRandomEventByPhase =
    nativeEncounterKey === 'NemesisRandomEvent' &&
    (command.kind === 'ResetEncounter' || priorNemesis[phase.phaseKey] === undefined)
      ? Object.freeze({
          ...priorNemesis,
          [phase.phaseKey]: null,
        })
      : current.nemesisRandomEventByPhase;
  return Object.freeze({
    encounterKeyByPhase: Object.freeze({
      ...current.encounterKeyByPhase,
      [phase.phaseKey]: encounterKey,
    }),
    figLeafSkipByPhase: current.figLeafSkipByPhase,
    ...(current.aetosWaveByPhase === undefined
      ? {}
      : { aetosWaveByPhase: current.aetosWaveByPhase }),
    gorgonResultByPhase: Object.freeze(gorgonResultByPhase),
    nemesisBetOutcomeByPhase: current.nemesisBetOutcomeByPhase,
    ...(traitOffersByPhase === undefined ? {} : { traitOffersByPhase }),
    ...(nemesisRandomEventByPhase === undefined ? {} : { nemesisRandomEventByPhase }),
    ...(current.customizationByPhase === undefined
      ? {}
      : { customizationByPhase: current.customizationByPhase }),
  });
}

function updatedNemesisRandomEvent(
  catalog: Catalog,
  room: RoomDeclaration,
  current: RoomEncounterState,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): RoomEncounterState {
  if (
    command.kind !== 'SelectNemesisRandomEventFamily' &&
    command.kind !== 'ReplaceNemesisRandomEventInteraction'
  )
    return current;
  if (command.event.encounter.phaseKey !== phase.phaseKey)
    failCommand(command, 'event owner must match its encounter phase');
  const binding = selectableBinding(catalog, room, phase, command);
  const set = encounterSetForBinding(catalog, binding, room.gameName);
  if (!set.encounterDefinitionKeys.includes('NemesisRandomEvent'))
    failCommand(command, `${phase.phaseKey} does not support NemesisRandomEvent`);
  const selected = directEncounterDefinitionKeyForSlot(
    catalog,
    room,
    current,
    phase.phaseKey,
    room.gameName,
  );
  if (selected !== 'NemesisRandomEvent')
    failCommand(command, `${phase.phaseKey} has not selected NemesisRandomEvent`);
  const currentOutcome = current.nemesisRandomEventByPhase?.[phase.phaseKey];
  if (
    command.kind === 'SelectNemesisRandomEventFamily' &&
    currentOutcome !== null &&
    currentOutcome !== undefined &&
    currentOutcome.kind === command.family
  )
    return current;
  const outcome =
    command.kind === 'SelectNemesisRandomEventFamily'
      ? unansweredNemesisOutcome(command.family)
      : (() => {
          if (currentOutcome === null || currentOutcome === undefined)
            failCommand(command, 'select a Nemesis event family before editing its interaction');
          if (currentOutcome.kind !== command.value.kind)
            failCommand(command, 'Nemesis interaction cannot change its selected family');
          validateNemesisInteraction(catalog, command);
          return interactionOutcome(command.value);
        })();
  return Object.freeze({
    ...current,
    nemesisRandomEventByPhase: Object.freeze({
      ...(current.nemesisRandomEventByPhase ?? {}),
      [phase.phaseKey]: outcome,
    }),
  });
}

function nemesisInteractionReward(
  catalog: Catalog,
  command: Extract<
    EncounterOccurrenceCommand,
    { readonly kind: 'SelectNemesisRandomEventFamily' | 'ReplaceNemesisRandomEventInteraction' }
  >,
): import('../../../reward-kernel/model').ResolvedRewardOffer | null {
  if (command.kind === 'SelectNemesisRandomEventFamily')
    return fixedNemesisReward(catalog, unansweredNemesisOutcome(command.family));
  const fixed = fixedNemesisReward(catalog, command.value);
  if (fixed !== null) return fixed;
  // Consolation is what a failed contest spawns, never its offer: it leaves the offer unset.
  if (
    command.value.kind === 'damageContest' &&
    command.value.reward?.rewardType ===
      catalog.encounterDefinitions.byKey.NemesisRandomEvent?.nemesisRandomEvent?.damageContest
        .failureResultRewardType
  )
    return null;
  return command.value.reward;
}

function hasActiveNemesisPickup(
  outcome: AuthoredNemesisRandomEventOutcome,
  reward: import('../../../reward-kernel/model').ResolvedRewardOffer | null,
): boolean {
  if (!nemesisOutcomeAnswered(outcome)) return false;
  if (outcome.kind === 'damageContest' && outcome.result === 'failure') return true;
  return reward !== null && !('response' in outcome && outcome.response === 'decline');
}

function updatedGorgonResult(
  catalog: Catalog,
  room: RoomDeclaration,
  current: RoomEncounterState,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): RoomEncounterState {
  if (command.kind !== 'ReplaceGorgonDeathDefianceCondition') return current;
  const binding = encounterBindingsBySlot(catalog, room, room.gameName).get(phase.phaseKey);
  if (binding === undefined)
    failCommand(command, `${room.gameName} has no encounter phase ${phase.phaseKey}`);
  const prior = current.gorgonResultByPhase?.[phase.phaseKey];
  if (prior === undefined)
    failCommand(command, `${room.gameName} has no Gorgon result ${phase.phaseKey}`);
  const selectedKey =
    binding.kind === 'fixed'
      ? binding.encounterDefinitionKey
      : current.encounterKeyByPhase[phase.phaseKey];
  if (selectedKey === undefined || !gorgonSlotOwnedByDeclaration(catalog, binding, room.gameName))
    failCommand(command, `${room.gameName}.${phase.phaseKey} is not a Gorgon-hosting declaration`);
  const nextOffer =
    command.value === true && prior.athenaOffer === undefined ? null : prior.athenaOffer;
  const next = Object.freeze({
    athenaTriggerConditionMet: command.value,
    ...(nextOffer === undefined ? {} : { athenaOffer: nextOffer }),
  });
  return Object.freeze({
    ...current,
    gorgonResultByPhase: Object.freeze({
      ...(current.gorgonResultByPhase ?? {}),
      [phase.phaseKey]: next,
    }),
  });
}

function updatedFigLeafSkip(
  catalog: Catalog,
  room: RoomDeclaration,
  current: RoomEncounterState,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): RoomEncounterState {
  if (command.kind !== 'ReplaceFigLeafSkip') return current;
  const binding = encounterBindingsBySlot(catalog, room, room.gameName).get(phase.phaseKey);
  if (binding === undefined)
    failCommand(command, `${room.gameName} has no encounter phase ${phase.phaseKey}`);
  const next = { ...current.figLeafSkipByPhase, [phase.phaseKey]: command.value };
  return Object.freeze({
    ...current,
    figLeafSkipByPhase: Object.freeze(next),
  });
}

function updatedAetosWave(
  catalog: Catalog,
  room: RoomDeclaration,
  current: RoomEncounterState,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): RoomEncounterState {
  if (command.kind !== 'ReplaceAetosWave') return current;
  if (!encounterBindingsBySlot(catalog, room, room.gameName).has(phase.phaseKey))
    failCommand(command, 'unknown encounter phase');
  if (command.value !== null && (!Number.isInteger(command.value) || command.value <= 0))
    failCommand(command, 'Aetos wave must be a positive integer');
  const next = { ...current.aetosWaveByPhase };
  if (command.value === null) delete next[phase.phaseKey];
  else next[phase.phaseKey] = command.value;
  const { aetosWaveByPhase: _previous, ...rest } = current;
  void _previous;
  return Object.freeze({
    ...rest,
    ...(Object.keys(next).length === 0 ? {} : { aetosWaveByPhase: Object.freeze(next) }),
  });
}

function updatedNemesisBetOutcome(
  catalog: Catalog,
  room: RoomDeclaration,
  current: RoomEncounterState,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): RoomEncounterState {
  if (command.kind !== 'ReplaceNemesisBetOutcome') return current;
  if (!encounterBindingsBySlot(catalog, room, room.gameName).has(phase.phaseKey))
    failCommand(command, `${room.gameName} has no encounter phase ${phase.phaseKey}`);
  const prior = current.nemesisBetOutcomeByPhase[phase.phaseKey];
  if (prior === undefined)
    failCommand(command, `${phase.phaseKey} cannot host a Nemesis bet combat`);
  if (!(NEMESIS_BET_OUTCOMES as readonly string[]).includes(command.value))
    failCommand(command, 'Nemesis bet outcome must be win, tie or loss');
  if (
    command.value !== 'win' &&
    !encounterPhaseAuthorsNemesisBet(catalog, room, current, phase.phaseKey, room.gameName)
  )
    failCommand(command, `${phase.phaseKey} has not selected a Nemesis bet combat`);
  if (prior === command.value) return current;
  return Object.freeze({
    ...current,
    nemesisBetOutcomeByPhase: Object.freeze({
      ...current.nemesisBetOutcomeByPhase,
      [phase.phaseKey]: command.value,
    }),
  });
}

function updatedCustomization(
  catalog: Catalog,
  room: RoomDeclaration,
  contextualRoom: RoomDeclaration,
  current: RoomEncounterState,
  phase: EncounterPhaseAddress,
  command: EncounterOccurrenceCommand,
): RoomEncounterState {
  if (command.kind !== 'ReplaceEncounterCustomization') return current;
  const binding = encounterBindingsBySlot(catalog, room, room.gameName).get(phase.phaseKey);
  if (binding === undefined)
    failCommand(command, `${room.gameName} has no encounter phase ${phase.phaseKey}`);
  const declarations = encounterCustomizationDeclarations(catalog, room, binding);
  if (!customizationDecisionOwned(declarations.active, command.decisionKey))
    failCommand(
      command,
      `${phase.phaseKey}.${command.decisionKey} is not a declared customization`,
    );
  // A value retained from a contextually replaced binding may only be removed.
  if (
    command.value !== null &&
    customizationDecisionOwned(
      contextuallyReplacedCustomizationDecisions(catalog, room, contextualRoom, phase.phaseKey),
      command.decisionKey,
    )
  )
    failCommand(command, `${phase.phaseKey}.${command.decisionKey} is not declared on this route`);
  const value = command.value;
  if (
    value !== null &&
    !customizationValueKnown(declarations.structural, command.decisionKey, value)
  )
    failCommand(
      command,
      `${phase.phaseKey}.${command.decisionKey} is outside its declaration domain`,
    );
  const prior = current.customizationByPhase ?? {};
  const phaseValues = { ...(prior[phase.phaseKey] ?? {}) };
  if (value === null) delete phaseValues[command.decisionKey];
  else
    phaseValues[command.decisionKey] =
      value.kind === 'generated'
        ? decodeGeneratedEncounterCustomization(value, command.decisionKey)
        : value.kind === 'cocoonRewardPoint'
          ? Object.freeze({ kind: 'cocoonRewardPoint', spawnPointId: value.spawnPointId })
          : value.kind === 'cocoonCount'
            ? Object.freeze({ kind: 'cocoonCount', count: value.count })
            : value.kind === 'infiniteRoster'
              ? Object.freeze({
                  kind: 'infiniteRoster',
                  typeKeys: Object.freeze([...value.typeKeys]),
                })
              : (Object.freeze(value) as AuthoredEncounterCustomization);
  const next = { ...prior };
  if (Object.keys(phaseValues).length === 0) delete next[phase.phaseKey];
  else next[phase.phaseKey] = Object.freeze(phaseValues);
  const { customizationByPhase: priorCustomization, ...withoutCustomization } = current;
  if (Object.keys(next).length === 0 && priorCustomization === undefined) return current;
  return Object.freeze({
    ...withoutCustomization,
    ...(Object.keys(next).length === 0 ? {} : { customizationByPhase: Object.freeze(next) }),
  });
}

function replaceTopLevel(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: EncounterOccurrenceCommand,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const phase =
    command.kind === 'SelectNemesisRandomEventFamily' ||
    command.kind === 'ReplaceNemesisRandomEventInteraction'
      ? command.event.encounter
      : command.phase;
  const occurrence = requireOccurrence(located.plan, phase.owner.occurrenceId, command);
  // A declared Anomaly replacement runs its own room's encounter inside the host biome.
  const room =
    occurrence.anomalyReplacement === undefined
      ? routeRoomDeclaration(
          requireRoom(catalog, occurrence.gameName, located.layout.biomeKey, command),
          located.routeKey,
        )
      : requireAnomalyRoom(catalog, occurrence.gameName, command);
  const encounters = updatedSelections(catalog, room, occurrence.encounters, phase, command);
  const withFigLeaf = updatedFigLeafSkip(catalog, room, encounters, phase, command);
  const withAetos = updatedNemesisBetOutcome(
    catalog,
    room,
    updatedAetosWave(catalog, room, withFigLeaf, phase, command),
    phase,
    command,
  );
  const contextualRoom =
    occurrence.anomalyReplacement === undefined
      ? resolveEntryDeclaration(room, located.routePosition)
      : room;
  const withCustomization = updatedCustomization(
    catalog,
    room,
    contextualRoom,
    withAetos,
    phase,
    command,
  );
  const withGorgon = updatedGorgonResult(catalog, room, withCustomization, phase, command);
  const withNemesis = updatedNemesisRandomEvent(catalog, room, withGorgon, phase, command);
  if (withNemesis === occurrence.encounters) return document;
  const withEventSite =
    (command.kind !== 'SelectNemesisRandomEventFamily' &&
      command.kind !== 'ReplaceNemesisRandomEventInteraction') ||
    (command.kind === 'SelectNemesisRandomEventFamily' &&
      occurrence.encounters.nemesisRandomEventByPhase?.[phase.phaseKey]?.kind === command.family)
      ? occurrence
      : (() => {
          const siteKey = nemesisGeneratedPickupSiteKey(phase.phaseKey);
          const prior = occurrence.acquisitionSites?.[siteKey]?.pickupEntries?.result;
          const rewardOffer = nemesisInteractionReward(catalog, command);
          const outcome = withNemesis.nemesisRandomEventByPhase?.[phase.phaseKey];
          // Another event or contest result is another source: its result and chain go.
          const previous = occurrence.encounters.nemesisRandomEventByPhase?.[phase.phaseKey];
          const sourceReplaced =
            previous?.kind !== outcome?.kind ||
            (previous?.kind === 'damageContest' &&
              outcome?.kind === 'damageContest' &&
              previous.result !== outcome.result);
          const sameOffer =
            !sourceReplaced &&
            prior !== undefined &&
            prior !== null &&
            rewardOffer !== null &&
            sameOccurrenceValue(prior.offer, rewardOffer);
          const reward =
            rewardOffer !== null
              ? sameOffer
                ? prior
                : createUnresolvedPickupRewardState(
                    catalog,
                    rewardOffer,
                    'NemesisEventPickup',
                    located.routePosition.routeKey,
                  )
              : null;
          const pickupActive =
            !sourceReplaced &&
            outcome !== undefined &&
            outcome !== null &&
            hasActiveNemesisPickup(outcome, rewardOffer);
          const source = sourceReplaced
            ? withoutItemsDerivedFromEntry(
                createBiomeAddress(located.routeKey, located.plan.biomeKey),
                occurrence,
                siteKey,
                'result',
              )
            : occurrence;
          return Object.freeze({
            ...source,
            // Keep compatible offered detail, but retract an inactive or replaced pickup.
            ...(!pickupActive
              ? {
                  roomActions: Object.freeze({
                    order: Object.freeze(
                      source.roomActions.order.filter(
                        (reference) =>
                          reference.kind !== 'interactAcquisitionEntry' ||
                          reference.siteKey !== siteKey ||
                          reference.entryKey !== 'result',
                      ),
                    ),
                  }),
                }
              : {}),
            ...(reward === null && prior === undefined
              ? {}
              : {
                  acquisitionSites: Object.freeze({
                    ...(source.acquisitionSites ?? {}),
                    [siteKey]: Object.freeze({ pickupEntries: Object.freeze({ result: reward }) }),
                  }),
                }),
          });
        })();
  const suppressesIncomingReward = [
    ...encounterBindingsBySlot(catalog, room, room.gameName).keys(),
  ].some((slotKey) => {
    const encounterKey = directEncounterDefinitionKeyForSlot(
      catalog,
      room,
      withNemesis,
      slotKey,
      room.gameName,
    );
    return (
      catalog.encounterDefinitions.byKey[encounterKey ?? '']?.suppressesIncomingReward === true
    );
  });
  // F/G's draw remains authored, but the selected event disables its producer
  // lifecycle entirely. Remove the now-stale interaction from persisted room
  // chronology; selecting another encounter lets normal action reconciliation
  // restore any declaration-required incoming action.
  const retractGorgonAction =
    command.kind === 'ReplaceGorgonDeathDefianceCondition' && command.value === false;
  const roomActions =
    suppressesIncomingReward || retractGorgonAction
      ? Object.freeze({
          order: Object.freeze(
            withEventSite.roomActions.order.filter(
              (reference) =>
                (!suppressesIncomingReward || reference.kind !== 'interactIncomingReward') &&
                (!retractGorgonAction ||
                  reference.kind !== 'interactGorgon' ||
                  reference.phaseKey !== phase.phaseKey),
            ),
          ),
        })
      : withEventSite.roomActions;
  return updateOccurrenceTopology(
    document,
    located,
    replaceOccurrence(
      topology,
      Object.freeze({ ...withEventSite, encounters: withNemesis, roomActions }),
    ),
  );
}

/**
 * Encounter commands mutate only exact persisted room-instance state. Dynamic
 * candidate legality is published by simulation; a retained selection may be
 * context-invalid and is deliberately not repaired by this command path.
 */
export function applyEncounterOccurrenceCommand(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: EncounterOccurrenceCommand,
): ProjectDocument {
  return replaceTopLevel(document, catalog, located, command);
}
