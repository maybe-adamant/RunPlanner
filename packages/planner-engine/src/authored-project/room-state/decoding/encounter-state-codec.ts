import type { Catalog, EncounterSlotBinding, RoomDeclaration } from '../../../catalog-schema';
import {
  NEMESIS_BET_OUTCOMES,
  type AuthoredEncounterCustomization,
  type AuthoredNemesisBetOutcome,
  type AuthoredNemesisRandomEventOutcome,
  type RoomEncounterState,
} from '../../model';
import type { AuthoredTraitOffer } from '../../traits/state';
import {
  expectArray,
  expectBoolean,
  expectExactKeys,
  expectNonBlankString,
  expectPositiveInteger,
  expectRecord,
  expectString,
  failProjectDocument,
} from '../../validation';
import {
  encounterAuthoringProfileForKey,
  encounterBindingHostsNemesisBet,
  encounterBindingsBySlot,
  directEncounterDefinitionKeyForSlot,
  encounterSetForBinding,
} from '../encounter-envelope';
import {
  contextuallyReplacedCustomizationDecisions,
  customizationDecisionOwned,
  customizationValueKnown,
  customizationValueRepresentable,
  encounterCustomizationDeclarations,
} from '../encounter-customization';
import {
  decodeEncounterTraitOffer,
  legalTraitOfferEncounterKeys,
} from './encounter-trait-offer-codec';
import { decodeGorgonPhaseResults } from './gorgon-outcome-codec';
import { decodeNemesisRandomEventOutcome } from './nemesis-outcome-codec';
import { decodeGeneratedEncounterCustomization } from './generated-encounter-codec';

export function decodeRoomEncounterState(
  value: unknown,
  catalog: Catalog,
  room: RoomDeclaration,
  path: string,
  /** The route-free declaration when an entry-contextual rule replaced it. */
  replacedRoom?: RoomDeclaration,
): RoomEncounterState {
  const state = expectRecord(value, path);
  expectExactKeys(
    state,
    [
      'encounterKeyByPhase',
      'figLeafSkipByPhase',
      'gorgonResultByPhase',
      'nemesisBetOutcomeByPhase',
      ...(state.aetosWaveByPhase === undefined ? [] : ['aetosWaveByPhase']),
      ...(state.traitOffersByPhase === undefined ? [] : ['traitOffersByPhase']),
      ...(state.nemesisRandomEventByPhase === undefined ? [] : ['nemesisRandomEventByPhase']),
      ...(state.customizationByPhase === undefined ? [] : ['customizationByPhase']),
      ...(state.customizationByLockedExit === undefined ? [] : ['customizationByLockedExit']),
      ...(state.judgmentArcanaKeysByPhase === undefined ? [] : ['judgmentArcanaKeysByPhase']),
      ...(state.figurineArcanaKeysByPhase === undefined ? [] : ['figurineArcanaKeysByPhase']),
    ],
    path,
  );
  const rawSelections = expectRecord(state.encounterKeyByPhase, `${path}.encounterKeyByPhase`);
  const bindings = encounterBindingsBySlot(catalog, room, path);
  const selectedSlotKeys = [...bindings.values()]
    .filter(
      (binding): binding is Extract<EncounterSlotBinding, { readonly kind: 'set' }> =>
        binding.kind === 'set',
    )
    .map((binding) => binding.slotKey);
  expectExactKeys(rawSelections, selectedSlotKeys, `${path}.encounterKeyByPhase`);
  const encounterKeyByPhase: Record<string, string> = {};
  for (const slotKey of selectedSlotKeys) {
    const encounterKey = expectString(
      rawSelections[slotKey],
      `${path}.encounterKeyByPhase.${slotKey}`,
    );
    const binding = bindings.get(slotKey);
    if (binding?.kind !== 'set') {
      failProjectDocument(`${path}.encounterKeyByPhase.${slotKey}`, 'has no selectable binding');
    }
    const set = encounterSetForBinding(catalog, binding, `${path}.encounterKeyByPhase.${slotKey}`);
    encounterAuthoringProfileForKey(set, encounterKey, `${path}.encounterKeyByPhase.${slotKey}`);
    encounterKeyByPhase[slotKey] = encounterKey;
  }
  const rawSkips = expectRecord(state.figLeafSkipByPhase, `${path}.figLeafSkipByPhase`);
  const figLeafSkipByPhase: Record<string, boolean> = {};
  expectExactKeys(rawSkips, [...bindings.keys()], `${path}.figLeafSkipByPhase`);
  for (const phaseKey of bindings.keys()) {
    figLeafSkipByPhase[phaseKey] = expectBoolean(
      rawSkips[phaseKey],
      `${path}.figLeafSkipByPhase.${phaseKey}`,
    );
  }
  const aetosWaveByPhase: Record<string, number> = {};
  if (state.aetosWaveByPhase !== undefined) {
    for (const [phaseKey, wave] of Object.entries(
      expectRecord(state.aetosWaveByPhase, `${path}.aetosWaveByPhase`),
    )) {
      if (!bindings.has(phaseKey))
        failProjectDocument(`${path}.aetosWaveByPhase.${phaseKey}`, 'unknown encounter phase');
      aetosWaveByPhase[phaseKey] = expectPositiveInteger(
        wave,
        `${path}.aetosWaveByPhase.${phaseKey}`,
      );
    }
  }
  const rawBetOutcomes = expectRecord(
    state.nemesisBetOutcomeByPhase,
    `${path}.nemesisBetOutcomeByPhase`,
  );
  const betHostingPhaseKeys = [...bindings.values()]
    .filter((binding) =>
      encounterBindingHostsNemesisBet(
        catalog,
        binding,
        `${path}.nemesisBetOutcomeByPhase.${binding.slotKey}`,
      ),
    )
    .map((binding) => binding.slotKey);
  expectExactKeys(rawBetOutcomes, betHostingPhaseKeys, `${path}.nemesisBetOutcomeByPhase`);
  const nemesisBetOutcomeByPhase: Record<string, AuthoredNemesisBetOutcome | null> = {};
  for (const phaseKey of betHostingPhaseKeys) {
    const label = `${path}.nemesisBetOutcomeByPhase.${phaseKey}`;
    if (rawBetOutcomes[phaseKey] === null) {
      nemesisBetOutcomeByPhase[phaseKey] = null;
      continue;
    }
    const value = expectString(rawBetOutcomes[phaseKey], label);
    if (!(NEMESIS_BET_OUTCOMES as readonly string[]).includes(value))
      failProjectDocument(label, 'must be null, win, tie or loss');
    nemesisBetOutcomeByPhase[phaseKey] = value as AuthoredNemesisBetOutcome;
  }
  const judgmentArcanaKeysByPhase: Record<string, readonly string[]> = {};
  if (state.judgmentArcanaKeysByPhase !== undefined) {
    if (room.mode.kind !== 'authored' || room.mode.templateKey !== 'Boss')
      failProjectDocument(
        `${path}.judgmentArcanaKeysByPhase`,
        'is owned only by a Boss occurrence',
      );
    const values = expectRecord(
      state.judgmentArcanaKeysByPhase,
      `${path}.judgmentArcanaKeysByPhase`,
    );
    for (const [phaseKey, rawKeys] of Object.entries(values)) {
      if (!bindings.has(phaseKey))
        failProjectDocument(`${path}.judgmentArcanaKeysByPhase.${phaseKey}`, 'unknown Boss phase');
      const seen = new Set<string>();
      for (const key of expectArray(rawKeys, `${path}.judgmentArcanaKeysByPhase.${phaseKey}`)) {
        const arcanaKey = expectNonBlankString(
          key,
          `${path}.judgmentArcanaKeysByPhase.${phaseKey}`,
        );
        if (catalog.arcanaCards.byKey[arcanaKey] === undefined || seen.has(arcanaKey))
          failProjectDocument(
            `${path}.judgmentArcanaKeysByPhase.${phaseKey}`,
            'must contain distinct declared Arcana cards',
          );
        seen.add(arcanaKey);
      }
      judgmentArcanaKeysByPhase[phaseKey] = Object.freeze(
        catalog.arcanaCards.values.filter((card) => seen.has(card.key)).map((card) => card.key),
      );
    }
  }
  const figurineArcanaKeysByPhase: Record<string, readonly string[]> = {};
  if (state.figurineArcanaKeysByPhase !== undefined) {
    if (room.mode.kind !== 'authored' || room.mode.templateKey !== 'Boss')
      failProjectDocument(
        `${path}.figurineArcanaKeysByPhase`,
        'is owned only by a Boss occurrence',
      );
    const values = expectRecord(
      state.figurineArcanaKeysByPhase,
      `${path}.figurineArcanaKeysByPhase`,
    );
    for (const [phaseKey, rawKeys] of Object.entries(values)) {
      if (!bindings.has(phaseKey))
        failProjectDocument(`${path}.figurineArcanaKeysByPhase.${phaseKey}`, 'unknown Boss phase');
      const seen = new Set<string>();
      for (const key of expectArray(rawKeys, `${path}.figurineArcanaKeysByPhase.${phaseKey}`)) {
        const arcanaKey = expectNonBlankString(
          key,
          `${path}.figurineArcanaKeysByPhase.${phaseKey}`,
        );
        if (catalog.arcanaCards.byKey[arcanaKey] === undefined || seen.has(arcanaKey))
          failProjectDocument(
            `${path}.figurineArcanaKeysByPhase.${phaseKey}`,
            'must contain distinct declared Arcana cards',
          );
        seen.add(arcanaKey);
      }
      figurineArcanaKeysByPhase[phaseKey] = Object.freeze(
        catalog.arcanaCards.values.filter((card) => seen.has(card.key)).map((card) => card.key),
      );
    }
  }
  const gorgonResultByPhase = decodeGorgonPhaseResults(
    state.gorgonResultByPhase,
    catalog,
    bindings,
    `${path}.gorgonResultByPhase`,
  );
  const traitOffersByPhase: Record<string, Record<string, AuthoredTraitOffer | null>> = {};
  if (state.traitOffersByPhase !== undefined) {
    const rawByPhase = expectRecord(state.traitOffersByPhase, `${path}.traitOffersByPhase`);
    // Fixed phases are persistable only when their declaration owns a trait
    // offer; selectable phases retain the established sparse offer surface.
    const legalPhaseKeys = [...bindings.values()]
      .filter((binding) => {
        if (binding.kind === 'fixed') {
          return (
            catalog.encounterDefinitions.byKey[binding.encounterDefinitionKey]
              ?.traitOfferProducer !== undefined
          );
        }
        return true;
      })
      .map((binding) => binding.slotKey);
    for (const phaseKey of Object.keys(rawByPhase)) {
      if (!legalPhaseKeys.includes(phaseKey))
        failProjectDocument(`${path}.traitOffersByPhase.${phaseKey}`, 'unknown encounter phase');
      const binding = bindings.get(phaseKey);
      if (binding === undefined)
        failProjectDocument(`${path}.traitOffersByPhase.${phaseKey}`, 'unknown encounter phase');
      const rawByEncounter = expectRecord(
        rawByPhase[phaseKey],
        `${path}.traitOffersByPhase.${phaseKey}`,
      );
      const legalEncounterKeys =
        binding.kind === 'fixed'
          ? [binding.encounterDefinitionKey]
          : legalTraitOfferEncounterKeys(catalog, binding);
      if (Object.keys(rawByEncounter).length === 0)
        failProjectDocument(`${path}.traitOffersByPhase.${phaseKey}`, 'must not be empty');
      const phaseOffers: Record<string, AuthoredTraitOffer | null> = {};
      for (const encounterKey of Object.keys(rawByEncounter)) {
        if (!legalEncounterKeys.includes(encounterKey))
          failProjectDocument(
            `${path}.traitOffersByPhase.${phaseKey}.${encounterKey}`,
            'is not available from this encounter set',
          );
        const producer = catalog.encounterDefinitions.byKey[encounterKey]?.traitOfferProducer;
        if (producer === undefined)
          failProjectDocument(
            `${path}.traitOffersByPhase.${phaseKey}.${encounterKey}`,
            'encounter has no trait offer producer',
          );
        phaseOffers[encounterKey] =
          rawByEncounter[encounterKey] === null
            ? null
            : decodeEncounterTraitOffer(
                rawByEncounter[encounterKey],
                catalog,
                producer.giverKey,
                `${path}.traitOffersByPhase.${phaseKey}.${encounterKey}`,
              );
      }
      traitOffersByPhase[phaseKey] = Object.freeze(phaseOffers);
    }
  }
  for (const binding of bindings.values()) {
    const encounterKey = directEncounterDefinitionKeyForSlot(
      catalog,
      room,
      { encounterKeyByPhase },
      binding.slotKey,
      path,
    );
    if (
      encounterKey !== undefined &&
      catalog.encounterDefinitions.byKey[encounterKey]?.traitOfferProducer !== undefined &&
      !Object.hasOwn(traitOffersByPhase[binding.slotKey] ?? {}, encounterKey)
    )
      failProjectDocument(
        `${path}.traitOffersByPhase.${binding.slotKey}.${encounterKey}`,
        'is required for the selected trait-producing encounter',
      );
  }
  const nemesisRandomEventByPhase: Record<string, AuthoredNemesisRandomEventOutcome | null> = {};
  if (state.nemesisRandomEventByPhase !== undefined) {
    const rawByPhase = expectRecord(
      state.nemesisRandomEventByPhase,
      `${path}.nemesisRandomEventByPhase`,
    );
    for (const [phaseKey, rawOutcome] of Object.entries(rawByPhase)) {
      const binding = bindings.get(phaseKey);
      if (binding === undefined || binding.kind !== 'set')
        failProjectDocument(
          `${path}.nemesisRandomEventByPhase.${phaseKey}`,
          'has no selectable event phase',
        );
      const set = encounterSetForBinding(
        catalog,
        binding,
        `${path}.nemesisRandomEventByPhase.${phaseKey}`,
      );
      if (!set.encounterDefinitionKeys.includes('NemesisRandomEvent'))
        failProjectDocument(
          `${path}.nemesisRandomEventByPhase.${phaseKey}`,
          'does not own NemesisRandomEvent',
        );
      nemesisRandomEventByPhase[phaseKey] =
        rawOutcome === null
          ? null
          : decodeNemesisRandomEventOutcome(
              rawOutcome,
              catalog,
              `${path}.nemesisRandomEventByPhase.${phaseKey}`,
            );
    }
  }
  for (const [phaseKey] of Object.entries(encounterKeyByPhase)) {
    const encounterKey = directEncounterDefinitionKeyForSlot(
      catalog,
      room,
      { encounterKeyByPhase },
      phaseKey,
      path,
    );
    if (encounterKey === 'NemesisRandomEvent' && nemesisRandomEventByPhase[phaseKey] === undefined)
      failProjectDocument(
        `${path}.nemesisRandomEventByPhase.${phaseKey}`,
        'is required for the selected Nemesis random event',
      );
  }
  const customizationByPhase: Record<string, Record<string, AuthoredEncounterCustomization>> = {};
  if (state.customizationByPhase !== undefined) {
    const rawByPhase = expectRecord(state.customizationByPhase, `${path}.customizationByPhase`);
    for (const [phaseKey, rawDecisions] of Object.entries(rawByPhase)) {
      const binding = bindings.get(phaseKey);
      if (binding === undefined)
        failProjectDocument(`${path}.customizationByPhase.${phaseKey}`, 'unknown encounter phase');
      const declarations = encounterCustomizationDeclarations(catalog, room, binding);
      const retainable = contextuallyReplacedCustomizationDecisions(
        catalog,
        replacedRoom ?? room,
        room,
        phaseKey,
      );
      const decisions: Record<string, AuthoredEncounterCustomization> = {};
      for (const [decisionKey, rawValue] of Object.entries(
        expectRecord(rawDecisions, `${path}.customizationByPhase.${phaseKey}`),
      )) {
        if (
          !customizationDecisionOwned(declarations.active, decisionKey) &&
          !customizationDecisionOwned(retainable, decisionKey)
        )
          failProjectDocument(
            `${path}.customizationByPhase.${phaseKey}.${decisionKey}`,
            'is not declared for this encounter phase',
          );
        const value = expectRecord(
          rawValue,
          `${path}.customizationByPhase.${phaseKey}.${decisionKey}`,
        );
        const kind = expectString(
          value.kind,
          `${path}.customizationByPhase.${phaseKey}.${decisionKey}.kind`,
        );
        if (kind === 'generated') {
          const parsed = decodeGeneratedEncounterCustomization(
            value,
            `${path}.customizationByPhase.${phaseKey}.${decisionKey}`,
          );
          if (!customizationValueKnown(declarations.structural, decisionKey, parsed))
            failProjectDocument(path, 'has unknown generated enemy identities');
          decisions[decisionKey] = parsed;
        } else if (kind === 'single') {
          expectExactKeys(
            value,
            ['kind', 'choiceKey'],
            `${path}.customizationByPhase.${phaseKey}.${decisionKey}`,
          );
          const choiceKey = expectNonBlankString(
            value.choiceKey,
            `${path}.customizationByPhase.${phaseKey}.${decisionKey}.choiceKey`,
          );
          const parsed = Object.freeze({ kind: 'single' as const, choiceKey });
          if (!customizationValueKnown(declarations.structural, decisionKey, parsed))
            failProjectDocument(
              `${path}.customizationByPhase.${phaseKey}.${decisionKey}.choiceKey`,
              'is not declaration-known',
            );
          decisions[decisionKey] = Object.freeze({ kind: 'single', choiceKey });
        } else if (kind === 'orderedPrefix') {
          expectExactKeys(
            value,
            ['kind', 'choiceKeys'],
            `${path}.customizationByPhase.${phaseKey}.${decisionKey}`,
          );
          const choiceKeys = expectArray(
            value.choiceKeys,
            `${path}.customizationByPhase.${phaseKey}.${decisionKey}.choiceKeys`,
          ).map((choice, index) =>
            expectNonBlankString(
              choice,
              `${path}.customizationByPhase.${phaseKey}.${decisionKey}.choiceKeys[${index}]`,
            ),
          );
          const parsed = Object.freeze({
            kind: 'orderedPrefix' as const,
            choiceKeys: Object.freeze(choiceKeys),
          });
          if (!customizationValueKnown(declarations.structural, decisionKey, parsed))
            failProjectDocument(
              `${path}.customizationByPhase.${phaseKey}.${decisionKey}.choiceKeys`,
              'must be a distinct bounded declaration-known prefix',
            );
          decisions[decisionKey] = Object.freeze({
            kind: 'orderedPrefix',
            choiceKeys: Object.freeze(choiceKeys),
          });
        } else if (kind === 'cocoonRewardPoint') {
          const label = `${path}.customizationByPhase.${phaseKey}.${decisionKey}`;
          expectExactKeys(value, ['kind', 'spawnPointId'], label);
          const parsed = Object.freeze({
            kind: 'cocoonRewardPoint' as const,
            spawnPointId: expectPositiveInteger(value.spawnPointId, `${label}.spawnPointId`),
          });
          if (!customizationValueRepresentable(declarations.structural, decisionKey, parsed))
            failProjectDocument(label, 'is not a declared cocoon reward point');
          decisions[decisionKey] = parsed;
        } else if (kind === 'cocoonCount') {
          const label = `${path}.customizationByPhase.${phaseKey}.${decisionKey}`;
          expectExactKeys(value, ['kind', 'count'], label);
          const parsed = Object.freeze({
            kind: 'cocoonCount' as const,
            count: expectPositiveInteger(value.count, `${label}.count`),
          });
          if (!customizationValueRepresentable(declarations.structural, decisionKey, parsed))
            failProjectDocument(label, 'is not a declared cocoon count');
          decisions[decisionKey] = parsed;
        } else if (kind === 'infiniteRoster') {
          const label = `${path}.customizationByPhase.${phaseKey}.${decisionKey}`;
          expectExactKeys(value, ['kind', 'typeKeys'], label);
          const parsed = Object.freeze({
            kind: 'infiniteRoster' as const,
            typeKeys: Object.freeze(
              expectArray(value.typeKeys, `${label}.typeKeys`).map((key, index) =>
                expectNonBlankString(key, `${label}.typeKeys[${index}]`),
              ),
            ),
          });
          if (!customizationValueKnown(declarations.structural, decisionKey, parsed))
            failProjectDocument(
              `${label}.typeKeys`,
              'must be a distinct bounded declaration-known roster',
            );
          decisions[decisionKey] = parsed;
        } else {
          failProjectDocument(
            `${path}.customizationByPhase.${phaseKey}.${decisionKey}.kind`,
            'is unsupported',
          );
        }
      }
      if (Object.keys(decisions).length === 0)
        failProjectDocument(`${path}.customizationByPhase.${phaseKey}`, 'must not be empty');
      customizationByPhase[phaseKey] = decisions;
    }
  }
  return Object.freeze({
    encounterKeyByPhase: Object.freeze(encounterKeyByPhase),
    figLeafSkipByPhase: Object.freeze(figLeafSkipByPhase),
    ...(Object.keys(aetosWaveByPhase).length === 0
      ? {}
      : { aetosWaveByPhase: Object.freeze(aetosWaveByPhase) }),
    ...(Object.keys(judgmentArcanaKeysByPhase).length === 0
      ? {}
      : { judgmentArcanaKeysByPhase: Object.freeze(judgmentArcanaKeysByPhase) }),
    ...(Object.keys(figurineArcanaKeysByPhase).length === 0
      ? {}
      : { figurineArcanaKeysByPhase: Object.freeze(figurineArcanaKeysByPhase) }),
    gorgonResultByPhase: Object.freeze(gorgonResultByPhase),
    nemesisBetOutcomeByPhase: Object.freeze(nemesisBetOutcomeByPhase),
    ...(Object.keys(traitOffersByPhase).length === 0
      ? {}
      : { traitOffersByPhase: Object.freeze(traitOffersByPhase) }),
    ...(Object.keys(nemesisRandomEventByPhase).length === 0
      ? {}
      : { nemesisRandomEventByPhase: Object.freeze(nemesisRandomEventByPhase) }),
    ...(Object.keys(customizationByPhase).length === 0
      ? {}
      : { customizationByPhase: Object.freeze(customizationByPhase) }),
    ...(state.customizationByLockedExit === undefined
      ? {}
      : {
          customizationByLockedExit: decodeLockedExitCustomization(
            state.customizationByLockedExit,
            `${path}.customizationByLockedExit`,
          ),
        }),
  });
}

/**
 * Each locked door's fight decisions, by exit key. The fight declares only a
 * generated composition; the occurrence closes the keys over its locked doors.
 */
function decodeLockedExitCustomization(
  value: unknown,
  path: string,
): NonNullable<RoomEncounterState['customizationByLockedExit']> {
  const doors = expectRecord(value, path);
  if (Object.keys(doors).length === 0) failProjectDocument(path, 'must not be empty');
  return Object.freeze(
    Object.fromEntries(
      Object.entries(doors).map(([exitKey, decisions]) => {
        const doorPath = `${path}.${exitKey}`;
        const record = expectRecord(decisions, doorPath);
        if (Object.keys(record).length === 0) failProjectDocument(doorPath, 'must not be empty');
        return [
          exitKey,
          Object.freeze(
            Object.fromEntries(
              Object.entries(record).map(([decisionKey, decision]) => [
                decisionKey,
                decodeGeneratedEncounterCustomization(
                  expectRecord(decision, `${doorPath}.${decisionKey}`),
                  `${doorPath}.${decisionKey}`,
                ),
              ]),
            ),
          ),
        ];
      }),
    ),
  );
}
