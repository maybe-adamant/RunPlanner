import type {
  Catalog,
  EncounterAuthoringProfile,
  EncounterDefinition,
  EncounterEnvelopeSlot,
  EncounterSet,
  EncounterSlotBinding,
  RoomDeclaration,
} from '../../catalog-schema';
import type { RoomEncounterState } from '../model';
import type { AuthoredTraitOffer } from '../traits/state';
import { failProjectDocument } from '../validation';
import type { ResolvedRoutePosition } from '../route-context';
import { rivalsActiveForBiome } from '../completion-boss';

export function fixedEncounterDefinitionKey(
  binding: Extract<EncounterSlotBinding, { readonly kind: 'fixed' }>,
  context?: {
    readonly routePosition: ResolvedRoutePosition;
    readonly configuredRivalsRank: number;
  },
): string {
  if (binding.rivalsEncounterDefinitionKey === undefined) return binding.encounterDefinitionKey;
  if (context === undefined)
    throw new Error(`${binding.encounterDefinitionKey} requires Rivals context`);
  return rivalsActiveForBiome(context.routePosition, context.configuredRivalsRank)
    ? binding.rivalsEncounterDefinitionKey
    : binding.encounterDefinitionKey;
}

function requireEnvelope(catalog: Catalog, room: RoomDeclaration, path: string) {
  const envelope = catalog.encounterEnvelopes.byKey[room.encounterEnvelopeKey];
  if (envelope === undefined) {
    failProjectDocument(
      path,
      `${room.gameName} references unknown envelope ${room.encounterEnvelopeKey}`,
    );
  }
  return envelope;
}

/**
 * Validates the declaration-level exact slot relation at the authored-state
 * contact. The catalog compiler owns construction closure; this guard keeps a
 * corrupted hand-built catalog from moving selections through a wrong slot.
 */
export function encounterBindingsBySlot(
  catalog: Catalog,
  room: RoomDeclaration,
  path: string,
): ReadonlyMap<string, EncounterSlotBinding> {
  const envelope = requireEnvelope(catalog, room, path);
  const expectedSlotKeys = envelope.slots.map((slot) => slot.key);
  const bindings = new Map<string, EncounterSlotBinding>();
  for (const binding of room.encounterSlotBindings) {
    if (!expectedSlotKeys.includes(binding.slotKey)) {
      failProjectDocument(path, `${room.gameName} binds unknown encounter slot ${binding.slotKey}`);
    }
    if (bindings.has(binding.slotKey)) {
      failProjectDocument(path, `${room.gameName} binds ${binding.slotKey} more than once`);
    }
    bindings.set(binding.slotKey, binding);
  }
  if (bindings.size !== expectedSlotKeys.length) {
    const missing = expectedSlotKeys.find((slotKey) => !bindings.has(slotKey));
    failProjectDocument(path, `${room.gameName} omits encounter binding ${missing ?? '?'}`);
  }
  return bindings;
}

export function encounterEnvelopeSlots(
  catalog: Catalog,
  room: RoomDeclaration,
  path: string,
): readonly EncounterEnvelopeSlot[] {
  return requireEnvelope(catalog, room, path).slots;
}

export function encounterSetForBinding(
  catalog: Catalog,
  binding: Extract<EncounterSlotBinding, { readonly kind: 'set' }>,
  path: string,
): EncounterSet {
  const set = catalog.encounterSets.byKey[binding.encounterSetKey];
  if (set === undefined) {
    failProjectDocument(path, `unknown encounter set ${binding.encounterSetKey}`);
  }
  return set;
}

export function encounterAuthoringProfileForKey(
  set: EncounterSet,
  encounterKey: string,
  path: string,
): EncounterAuthoringProfile {
  const profile = encounterAuthoringProfiles(set).find(
    (candidate) => candidate.key === encounterKey,
  );
  if (profile === undefined) {
    failProjectDocument(path, `${encounterKey} is not an authored choice from ${set.key}`);
  }
  return profile;
}

/**
 * The definition a reward-context choice names for the room's reward: its
 * reward type's own, else the default. A first-biome identity is a reached
 * fact, resolved before this.
 */
export function rewardEncounterDefinitionKey(
  resolution: Extract<EncounterAuthoringProfile['resolution'], { readonly kind: 'rewardContext' }>,
  rewardType: string | undefined,
): string {
  return (
    (rewardType === undefined
      ? undefined
      : resolution.encounterDefinitionKeyByRewardType[rewardType]) ??
    resolution.defaultEncounterDefinitionKey
  );
}

export function encounterAuthoringProfiles(
  set: EncounterSet,
): readonly EncounterAuthoringProfile[] {
  return set.authoringProfiles;
}

/** Whether the route's save profile can offer this authored choice at all. */
export function encounterAuthoringProfileOnRoute(
  profile: EncounterAuthoringProfile,
  routeKey: string,
): boolean {
  return profile.routeKeys === undefined || profile.routeKeys.includes(routeKey);
}

export function encounterDefinitionForKey(
  catalog: Catalog,
  encounterKey: string,
  path: string,
): EncounterDefinition {
  const definition = catalog.encounterDefinitions.byKey[encounterKey];
  if (definition === undefined) {
    failProjectDocument(path, `unknown encounter definition ${encounterKey}`);
  }
  return definition;
}

export function selectedEncounterAuthoringProfileKey(
  catalog: Catalog,
  room: RoomDeclaration,
  encounters: Pick<RoomEncounterState, 'encounterKeyByPhase'>,
  slotKey: string,
  path: string,
): string {
  const binding = encounterBindingsBySlot(catalog, room, path).get(slotKey);
  if (binding === undefined) {
    failProjectDocument(path, `${room.gameName} has no encounter slot ${slotKey}`);
  }
  if (binding.kind === 'fixed') {
    if (encounters.encounterKeyByPhase[slotKey] !== undefined) {
      failProjectDocument(path, `${slotKey} is fixed and must not persist an authored selection`);
    }
    encounterDefinitionForKey(catalog, binding.encounterDefinitionKey, path);
    return binding.encounterDefinitionKey;
  }
  const encounterKey = encounters.encounterKeyByPhase[slotKey];
  if (encounterKey === undefined) {
    failProjectDocument(path, `${slotKey} has no authored encounter selection`);
  }
  const set = encounterSetForBinding(catalog, binding, path);
  encounterAuthoringProfileForKey(set, encounterKey, path);
  return encounterKey;
}

/** Whether a phase's binding can field an encounter declaring a Nemesis kill-race bet. */
export function encounterBindingHostsNemesisBet(
  catalog: Catalog,
  binding: EncounterSlotBinding,
  path: string,
): boolean {
  const keys =
    binding.kind === 'fixed'
      ? [binding.encounterDefinitionKey]
      : encounterSetForBinding(catalog, binding, path).encounterDefinitionKeys;
  return keys.some((key) => catalog.encounterDefinitions.byKey[key]?.goldBet !== undefined);
}

/** Whether a phase's current direct encounter carries a Nemesis kill-race bet to author. */
export function encounterPhaseAuthorsNemesisBet(
  catalog: Catalog,
  room: RoomDeclaration,
  encounters: Pick<RoomEncounterState, 'encounterKeyByPhase'>,
  slotKey: string,
  path: string,
): boolean {
  const selected = directEncounterDefinitionKeyForSlot(catalog, room, encounters, slotKey, path);
  return catalog.encounterDefinitions.byKey[selected ?? '']?.goldBet !== undefined;
}

/**
 * Declaration-owned authored metadata may inspect a direct choice only. A
 * contextual choice has no truthful definition until reward authorship exists.
 */
export function directEncounterDefinitionKeyForSlot(
  catalog: Catalog,
  room: RoomDeclaration,
  encounters: Pick<RoomEncounterState, 'encounterKeyByPhase'>,
  slotKey: string,
  path: string,
): string | undefined {
  const binding = encounterBindingsBySlot(catalog, room, path).get(slotKey);
  if (binding === undefined)
    failProjectDocument(path, `${room.gameName} has no encounter slot ${slotKey}`);
  if (binding.kind === 'fixed') return binding.encounterDefinitionKey;
  const choiceKey = encounters.encounterKeyByPhase[slotKey];
  if (choiceKey === undefined)
    failProjectDocument(path, `${slotKey} has no authored encounter selection`);
  const profile = encounterAuthoringProfileForKey(
    encounterSetForBinding(catalog, binding, path),
    choiceKey,
    path,
  );
  return profile.resolution.kind === 'direct'
    ? profile.resolution.encounterDefinitionKey
    : undefined;
}

export function createDefaultRoomEncounterState(
  catalog: Catalog,
  room: RoomDeclaration,
  path = `rooms.${room.gameName}.encounters`,
): RoomEncounterState {
  const bindings = encounterBindingsBySlot(catalog, room, path);
  const values: Record<string, string> = {};
  const figLeafSkipByPhase: Record<string, boolean> = {};
  const gorgonResultByPhase: Record<string, import('../model').AuthoredGorgonPhaseResult> = {};
  const nemesisBetOutcomeByPhase: Record<
    string,
    import('../model').AuthoredNemesisBetOutcome | null
  > = {};
  for (const binding of bindings.values()) {
    figLeafSkipByPhase[binding.slotKey] = false;
    if (encounterBindingHostsNemesisBet(catalog, binding, `${path}.${binding.slotKey}`))
      nemesisBetOutcomeByPhase[binding.slotKey] = null;
    if (binding.kind === 'fixed') {
      encounterDefinitionForKey(
        catalog,
        binding.encounterDefinitionKey,
        `${path}.${binding.slotKey}`,
      );
      continue;
    }
    const set = encounterSetForBinding(catalog, binding, `${path}.${binding.slotKey}`);
    if (
      !encounterAuthoringProfiles(set).some(
        (profile) => profile.key === set.defaultAuthoringProfileKey,
      )
    ) {
      failProjectDocument(
        `${path}.${binding.slotKey}`,
        `${set.defaultAuthoringProfileKey} is not a member of ${set.key}`,
      );
    }
    values[binding.slotKey] = set.defaultAuthoringProfileKey;
    if (
      set.encounterDefinitionKeys.some(
        (key) => catalog.encounterDefinitions.byKey[key]?.hostsGorgon === true,
      )
    )
      gorgonResultByPhase[binding.slotKey] = Object.freeze({ athenaTriggerConditionMet: false });
  }
  for (const binding of bindings.values()) {
    const hostsGorgon =
      binding.kind === 'fixed'
        ? catalog.encounterDefinitions.byKey[binding.encounterDefinitionKey]?.hostsGorgon === true
        : encounterSetForBinding(
            catalog,
            binding,
            `${path}.${binding.slotKey}`,
          ).encounterDefinitionKeys.some(
            (key) => catalog.encounterDefinitions.byKey[key]?.hostsGorgon === true,
          );
    if (hostsGorgon)
      gorgonResultByPhase[binding.slotKey] ??= Object.freeze({ athenaTriggerConditionMet: false });
  }
  const traitOffersByPhase: Record<string, Record<string, AuthoredTraitOffer | null>> = {};
  for (const binding of bindings.values()) {
    const definitionKey =
      binding.kind === 'fixed'
        ? binding.encounterDefinitionKey
        : (() => {
            const choiceKey = values[binding.slotKey];
            if (choiceKey === undefined) return undefined;
            const profile = encounterAuthoringProfileForKey(
              encounterSetForBinding(catalog, binding, `${path}.${binding.slotKey}`),
              choiceKey,
              `${path}.${binding.slotKey}`,
            );
            return profile.resolution.kind === 'direct'
              ? profile.resolution.encounterDefinitionKey
              : undefined;
          })();
    if (
      definitionKey !== undefined &&
      catalog.encounterDefinitions.byKey[definitionKey]?.traitOfferProducer !== undefined
    )
      traitOffersByPhase[binding.slotKey] = { [definitionKey]: null };
  }
  return Object.freeze({
    encounterKeyByPhase: Object.freeze(values),
    figLeafSkipByPhase: Object.freeze(figLeafSkipByPhase),
    gorgonResultByPhase: Object.freeze(gorgonResultByPhase),
    nemesisBetOutcomeByPhase: Object.freeze(nemesisBetOutcomeByPhase),
    ...(Object.keys(traitOffersByPhase).length === 0
      ? {}
      : { traitOffersByPhase: Object.freeze(traitOffersByPhase) }),
  });
}
