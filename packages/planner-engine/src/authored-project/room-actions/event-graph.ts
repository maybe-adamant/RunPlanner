import {
  isCombatBearingEncounterPhaseKind,
  type Catalog,
  type EncounterDefinition,
  type EncounterScript,
  type RoomDeclaration,
} from '../../catalog-schema';
import type { RoomActionReference, RoomOccurrence } from '../model';
import { roomActionKey } from './key';
import {
  encounterEnvelopeSlots,
  encounterAuthoringProfileForKey,
  encounterSetForBinding,
  encounterBindingsBySlot,
  rewardEncounterDefinitionKey,
  selectedEncounterAuthoringProfileKey,
} from '../room-state/encounter-envelope';
import {
  CHALLENGE_SWITCH_ENVELOPE_KEY,
  CHALLENGE_SWITCH_PHASE_KEY,
  challengeSwitchEncounterKey,
} from '../acquisition/challenge-switch';
import {
  UNLOCK_EXIT_ENVELOPE_KEY,
  unlockExitEncounterKey,
  unlockExitPhaseKey,
} from '../locked-exits';

/**
 * A point of the room's event graph that a row's bounds name. Points that
 * happen together share one place: a phase's combat ends with its encounter
 * unless its script waits for the room to be ready in between, its end
 * effects apply at its end, and the next phase's wheels open with them.
 */
export type RoomEventPoint =
  | { readonly kind: 'roomEntered' }
  | { readonly kind: 'wheelsOpen'; readonly wheelKey: string }
  /** The phase's encounter has begun and waits on its gate row before Combat. */
  | { readonly kind: 'gate'; readonly phaseKey: string }
  | { readonly kind: 'encounterStarted'; readonly phaseKey: string }
  /** The phase's foes are defeated; its encounter ends here unless it waits first. */
  | { readonly kind: 'combatEnded'; readonly phaseKey: string }
  | { readonly kind: 'encounterEnd'; readonly phaseKey: string }
  | { readonly kind: 'endEffects'; readonly phaseKey: string }
  | { readonly kind: 'doorsOpened' }
  /** Every required item is taken, so a locked door can be pressed (`CheckRoomExitsReady`). */
  | { readonly kind: 'exitsReady' }
  | { readonly kind: 'leave' };

/**
 * Where a row may stand, in graph events: its item exists from its spawn, it
 * can be used once its enabler has happened, and a required row is taken
 * before its deadline, which an unplaced one stops the walk at.
 */
export interface RoomActionBounds {
  readonly spawn: RoomEventPoint;
  readonly enabler?: RoomEventPoint;
  readonly deadline: RoomEventPoint;
}

/**
 * How an encounter's begin shows on the Timeline: with its Combat, apart from
 * it, or not at all (a Nemesis random event, whose events carry no marker).
 */
export type RoomEventMarkers = 'merged' | 'split' | 'none';

/** What makes a room event happen. */
export type RoomEventTrigger =
  /** It follows the event before it (room entry, a previous phase's end, an intro). */
  | { readonly kind: 'automatic' }
  /** A row's verb: using a gate pickup, a wheel or a cage. */
  | { readonly kind: 'action'; readonly action: RoomActionReference }
  /**
   * The exits' readiness becoming true: every required item before the doors
   * taken and every encounter ended. It fires right after the row that makes it true.
   */
  | { readonly kind: 'doorsPredicate' };

/**
 * One event of a room, in its graph order. Keys are stable within the room.
 * An encounter begins (`encounterBegun`, no effect), its gate rows stand
 * between, and its combat starts (`encounterStarted`, Combat: depth advances
 * and the Nemesis bet or an Anomaly capture is observed there); Boss defeated
 * and the encounter's end follow. A Nemesis random event's encounter has no
 * fight: its events carry no marker, and her talk row hosts her event. A
 * room's one encounter without a fight shows no marker either.
 */
export type RoomEvent =
  | {
      readonly kind: 'roomEntered';
      readonly key: 'roomEntered';
      readonly trigger: Extract<RoomEventTrigger, { readonly kind: 'automatic' }>;
    }
  /**
   * A Ship phase's wheels roll as its encounter sets up: with the room for the
   * first phase, after the previous phase's end effects otherwise. The phase's
   * encounter begins here.
   */
  | {
      readonly kind: 'wheelsOpen';
      readonly key: string;
      readonly wheelKey: string;
      readonly phaseKey: string;
      /** The phase whose end opens these wheels; absent when they open with the room. */
      readonly afterPhaseKey?: string;
      readonly trigger: Extract<RoomEventTrigger, { readonly kind: 'automatic' }>;
    }
  | {
      readonly kind: 'encounterBegun';
      readonly key: string;
      readonly phaseKey: string;
      /** Automatic, or the cage row that begins it. */
      readonly trigger: RoomEventTrigger;
      /**
       * How it shows beside its Combat: as one marker when no gate stands
       * between them and that Combat hosts no Nemesis bet or Anomaly capture,
       * as its own otherwise, and not at all for a Nemesis random event.
       */
      readonly markers: RoomEventMarkers;
    }
  | {
      /** Combat: combat starts, depth advances, and the phase's outcome is observed. */
      readonly kind: 'encounterStarted';
      readonly key: string;
      readonly phaseKey: string;
      /** Automatic, or the gate row whose use starts combat (Opening or Devotion pickup, wheel). */
      readonly trigger: RoomEventTrigger;
      /** A Nemesis random event's or a fightless encounter's: no Combat shows. */
      readonly markers?: 'none';
    }
  | {
      readonly kind: 'bossDefeated';
      readonly key: string;
      readonly phaseKey: string;
      readonly trigger: Extract<RoomEventTrigger, { readonly kind: 'automatic' }>;
    }
  /**
   * The phase's combat is over while its encounter still waits for every
   * required object (`WaitForNextEncounterReady`): a moment of its own only
   * where that wait stands between it and the encounter's end, as Combat is
   * apart from the encounter's begin only where a gate stands between them.
   */
  | {
      readonly kind: 'combatEnded';
      readonly key: string;
      readonly phaseKey: string;
      readonly trigger: Extract<RoomEventTrigger, { readonly kind: 'automatic' }>;
    }
  | {
      readonly kind: 'encounterEnd';
      readonly key: string;
      readonly phaseKey: string;
      readonly trigger: Extract<RoomEventTrigger, { readonly kind: 'automatic' }>;
      /** A Nemesis random event's (her talk row shows where it ends) or a fightless encounter's. */
      readonly markers?: 'none';
    }
  | {
      readonly kind: 'doorsOpened';
      readonly key: 'doorsOpened';
      /** The room generates its outgoing doors here; a room without doors only unlocks its exit. */
      readonly generatesOutgoing: boolean;
      readonly trigger: Extract<RoomEventTrigger, { readonly kind: 'doorsPredicate' }>;
    };

export interface RoomEventGraphPhase {
  readonly phaseKey: string;
  readonly rewardWheelKey?: string;
  /** The phase's encounter script, when its encounter is known. */
  readonly script?: EncounterScript;
  /** The phase can host an outcome choice, or the room authors one for it. */
  readonly hostsOutcome?: true;
  /**
   * A phase a row places in the room (a Fields cage or Nemesis event, ordered
   * by its row, or a press fight) happens where that row stands, so its points
   * have no place of their own: they stand at the point its row opens at.
   */
  readonly standsAt?: RoomEventPoint;
}

export type PressFightAction = Extract<
  RoomActionReference,
  { readonly kind: 'interactChallengeSwitch' | 'unlockExit' }
>;

/**
 * A fight a placed row's press begins and starts outside the room's envelope:
 * a challenge switch's (`StartChallengeEncounter`) or a locked door's
 * (`AttemptUseDoor`). It has no end effects; a left switch's never ends.
 */
export interface RoomPressFight extends RoomEventGraphPhase {
  readonly script: EncounterScript;
  readonly envelopeKey: string;
  readonly encounterKey: string;
  /** The press that begins it, which also names how its encounter is prepared. */
  readonly press: PressFightAction;
  readonly standsAt: RoomEventPoint;
  /** False for a switch left mid-fight (`EndedEarly`, RoomLogic.lua:4213-4216): it never ends. */
  readonly completes: boolean;
}

export interface RoomEventGraph {
  readonly profileKey: string;
  readonly activeEncounterSlotKeys: readonly string[];
  /** Encounter phases in run order: Fields cages by their activation order. */
  readonly phases: readonly RoomEventGraphPhase[];
  /** The room's press fights, in press order, after its doors open. */
  readonly pressFights: readonly RoomPressFight[];
  readonly events: readonly RoomEvent[];
  /**
   * The room is left as its doors open: its one exit continues on its own
   * (`AnomalyAutoExitDoor` runs `AttemptUseAutoExitDoor` as it unlocks).
   */
  readonly leftAsDoorsOpen?: true;
}

/**
 * The role of the room reward's pickup a gate takes: of its pickups at the
 * gate's point, the first the Timeline places, else the first the reward has.
 */
function gateRole(
  pickups: readonly RoomActionReference[],
  order: readonly RoomActionReference[],
  atGate: (reference: RoomActionReference) => boolean,
): string | undefined {
  const roles = pickups.flatMap((reference) =>
    atGate(reference) && reference.kind === 'interactIncomingReward'
      ? [reference.acquisitionRole]
      : [],
  );
  const placed = order.find(
    (reference) =>
      atGate(reference) &&
      reference.kind === 'interactIncomingReward' &&
      roles.includes(reference.acquisitionRole),
  );
  return placed?.kind === 'interactIncomingReward' ? placed.acquisitionRole : roles[0];
}

function frozen<T>(value: T): T {
  return Object.freeze(value);
}

const AUTOMATIC = frozen({ kind: 'automatic' as const });
const DOORS_PREDICATE = frozen({ kind: 'doorsPredicate' as const });
const ROOM_ENTERED_POINT = frozen({ kind: 'roomEntered' as const });
// A switch is usable once the doors open (`DoUnlockRoomExits`), a locked door once the exits are ready.
const DOORS_OPENED_POINT = frozen({ kind: 'doorsOpened' as const });

/** The fight a placed row's press begins, when the room holds one there. */
function pressFight(
  catalog: Catalog,
  occurrence: RoomOccurrence,
  press: RoomActionReference,
): RoomPressFight | undefined {
  const observed = occurrence.challengeSwitch;
  const [phaseKey, envelopeKey, encounterKey, completes, fightPress] =
    press.kind === 'interactChallengeSwitch' && observed !== undefined
      ? [
          CHALLENGE_SWITCH_PHASE_KEY,
          CHALLENGE_SWITCH_ENVELOPE_KEY,
          challengeSwitchEncounterKey(catalog, occurrence.gameName, observed.variantKey),
          observed.outcome !== 'left',
          press,
        ]
      : press.kind === 'unlockExit' && (occurrence.lockedExits ?? []).includes(press.exitKey)
        ? [
            unlockExitPhaseKey(press.exitKey),
            UNLOCK_EXIT_ENVELOPE_KEY,
            unlockExitEncounterKey(catalog, occurrence.gameName),
            true,
            press,
          ]
        : [];
  const definition =
    encounterKey === undefined ? undefined : catalog.encounterDefinitions.byKey[encounterKey];
  return definition === undefined
    ? undefined
    : frozen({
        phaseKey: phaseKey!,
        script: definition.script,
        envelopeKey: envelopeKey!,
        encounterKey: definition.key,
        press: fightPress!,
        standsAt: DOORS_OPENED_POINT,
        completes: completes!,
      });
}

interface GraphSlot {
  readonly phase: RoomEventGraphPhase;
  /**
   * A room's one encounter that is no fight (Postboss, Shop, a story room):
   * `StartRoom` still starts it, so it has events, with no marker, and no phase.
   */
  readonly markerless?: true;
  readonly definition?: EncounterDefinition;
  /** Its Combat hosts a choice: a Nemesis bet or an Anomaly capture. */
  readonly combatHostsOutcome?: true;
}

/** The room's events from its profile, its active encounter slots and their scripts. */
export function assembleRoomEventGraph(options: {
  readonly catalog: Catalog;
  readonly declaration: RoomDeclaration;
  readonly occurrence: RoomOccurrence;
  readonly lifecycleProfileKey: string;
  /** Whether the room's reward runs a producer. */
  readonly producer: boolean;
  /** The room's reward type, which a reward-context encounter choice resolves by. */
  readonly rewardType?: string;
  readonly activeEncounterSlotKeys?: readonly string[];
  /** The room reward's pickups, whose role at a gate's point is the row using it. */
  readonly incomingRewardPickups?: readonly RoomActionReference[];
}): RoomEventGraph {
  const profile = options.catalog.roomLifecycleProfiles.byKey[options.lifecycleProfileKey];
  if (profile === undefined) {
    throw new Error(
      `${options.occurrence.gameName} selected unknown lifecycle ${options.lifecycleProfileKey}`,
    );
  }
  const envelopeSlots = encounterEnvelopeSlots(
    options.catalog,
    options.declaration,
    options.occurrence.gameName,
  );
  // Fields: the player starts each cage's encounter, in the order the cages are used.
  const fields = envelopeSlots.some((slot) => slot.activatedByVerb !== undefined);
  const single =
    options.catalog.encounterEnvelopes.byKey[options.declaration.encounterEnvelopeKey]?.kind ===
    'single';
  const activeSlotKeys =
    options.activeEncounterSlotKeys === undefined
      ? undefined
      : new Set(options.activeEncounterSlotKeys);
  const activeSlots = envelopeSlots.filter(
    (slot, index) =>
      (activeSlotKeys === undefined || activeSlotKeys.has(slot.key)) &&
      (options.occurrence.state.kind !== 'shipCombat' ||
        index < options.occurrence.state.encounterCount),
  );
  const outdoor = options.declaration.structuralTags.includes('Outdoor');
  const encounters = options.occurrence.encounters;
  const slots = activeSlots.flatMap((slot): readonly GraphSlot[] => {
    const encounterKey = selectedEncounterAuthoringProfileKey(
      options.catalog,
      options.declaration,
      options.occurrence.encounters,
      slot.key,
      options.occurrence.gameName,
    );
    const binding = encounterBindingsBySlot(
      options.catalog,
      options.declaration,
      options.occurrence.gameName,
    ).get(slot.key);
    const definition =
      binding?.kind === 'fixed'
        ? options.catalog.encounterDefinitions.byKey[binding.encounterDefinitionKey]
        : undefined;
    const authoring =
      binding?.kind === 'set' && encounterKey !== undefined
        ? encounterAuthoringProfileForKey(
            encounterSetForBinding(options.catalog, binding, options.occurrence.gameName),
            encounterKey,
            options.occurrence.gameName,
          )
        : undefined;
    const encounter = definition ?? authoring;
    const candidates = (
      definition !== undefined ? [definition.key] : (authoring?.encounterDefinitionKeys ?? [])
    ).flatMap((key) => options.catalog.encounterDefinitions.byKey[key] ?? []);
    // Every choice an outcome can host, before the walk decides which are eligible.
    const hostsOutcome =
      encounters.aetosWaveByPhase?.[slot.key] !== undefined ||
      encounters.gorgonResultByPhase[slot.key]?.athenaTriggerConditionMet === true ||
      options.occurrence.state.kind === 'anomaly' ||
      candidates.some((candidate) =>
        candidate.script.hostsOutcome.some((kind) =>
          kind === 'aetosWave'
            ? outdoor
            : kind === 'gorgon'
              ? !options.declaration.blocksGorgon
              : true,
        ),
      );
    // The room's resolved encounter: fixed, direct, or the one its reward names.
    const resolved =
      definition ??
      (authoring === undefined
        ? undefined
        : options.catalog.encounterDefinitions.byKey[
            authoring.resolution.kind === 'direct'
              ? authoring.resolution.encounterDefinitionKey
              : rewardEncounterDefinitionKey(authoring.resolution, options.rewardType)
          ]);
    // A boss fight's outcome is its Boss defeated.
    const bossEnding = resolved?.script.endsWithBossDefeated === true;
    const combatHostsOutcome =
      !bossEnding &&
      (options.occurrence.anomalyReplacement !== undefined ||
        candidates.some((candidate) => candidate.goldBet !== undefined));
    const wheel =
      slot.rewardAttachment?.kind === 'rewardWheel'
        ? { rewardWheelKey: slot.rewardAttachment.key }
        : {};
    if (resolved?.script.endsByInteraction === true)
      return [
        {
          phase: frozen({
            phaseKey: slot.key,
            ...wheel,
            script: resolved.script,
            hostsOutcome: true as const,
            ...(fields ? { standsAt: ROOM_ENTERED_POINT } : {}),
          }),
          definition: resolved,
        },
      ];
    if (fields && slot.activatedByVerb === undefined) return [];
    if (
      options.occurrence.state.kind !== 'shipCombat' &&
      (encounter === undefined || !isCombatBearingEncounterPhaseKind(encounter.kind))
    )
      return single ? [{ phase: frozen({ phaseKey: slot.key }), markerless: true as const }] : [];
    return [
      {
        phase: frozen({
          phaseKey: slot.key,
          ...wheel,
          ...(resolved === undefined ? {} : { script: resolved.script }),
          ...(hostsOutcome && !bossEnding ? { hostsOutcome: true as const } : {}),
          ...(fields ? { standsAt: ROOM_ENTERED_POINT } : {}),
        }),
        ...(resolved === undefined ? {} : { definition: resolved }),
        ...(combatHostsOutcome ? { combatHostsOutcome: true as const } : {}),
      },
    ];
  });
  const ordered = fields
    ? (() => {
        const byKey = new Map(slots.map((slot) => [slot.phase.phaseKey, slot]));
        // Cages run in activation order, a Nemesis event as she is answered.
        const ranked = options.occurrence.roomActions.order.flatMap((reference) =>
          (reference.kind === 'completeFieldsCage' ||
            (reference.kind === 'interactEncounter' &&
              byKey.get(reference.phaseKey)?.phase.script?.endsByInteraction === true)) &&
          byKey.has(reference.phaseKey)
            ? [byKey.get(reference.phaseKey)!]
            : [],
        );
        const rankedKeys = new Set(ranked.map((slot) => slot.phase.phaseKey));
        return [...ranked, ...slots.filter((slot) => !rankedKeys.has(slot.phase.phaseKey))];
      })()
    : slots;

  const events: RoomEvent[] = [
    frozen({ kind: 'roomEntered', key: 'roomEntered', trigger: AUTOMATIC }),
  ];
  let previousPhaseKey: string | undefined;
  for (const { phase, definition, combatHostsOutcome, markerless } of ordered) {
    // A Nemesis random event's encounter starts on entry and ends as she is answered;
    // in a Fields room her row places her event, and the room starts no encounter for her.
    if (phase.script?.endsByInteraction === true || markerless === true) {
      if (phase.standsAt !== undefined) continue;
      events.push(
        frozen({
          kind: 'encounterBegun',
          key: `encounterBegun:${phase.phaseKey}`,
          phaseKey: phase.phaseKey,
          trigger: AUTOMATIC,
          markers: 'none',
        }),
        frozen({
          kind: 'encounterStarted',
          key: `encounterStarted:${phase.phaseKey}`,
          phaseKey: phase.phaseKey,
          trigger: AUTOMATIC,
          markers: 'none',
        }),
        frozen({
          kind: 'encounterEnd',
          key: `encounterEnd:${phase.phaseKey}`,
          phaseKey: phase.phaseKey,
          trigger: AUTOMATIC,
          markers: 'none',
        }),
      );
      continue;
    }
    const gate = definition?.script.gate ?? frozen({ kind: 'none' as const });
    if (phase.rewardWheelKey !== undefined)
      events.push(
        frozen({
          kind: 'wheelsOpen',
          key: `wheelsOpen:${phase.rewardWheelKey}`,
          wheelKey: phase.rewardWheelKey,
          phaseKey: phase.phaseKey,
          ...(previousPhaseKey === undefined ? {} : { afterPhaseKey: previousPhaseKey }),
          trigger: AUTOMATIC,
        }),
      );
    const begunTrigger: RoomEventTrigger =
      gate.kind === 'cageActivation'
        ? frozen({
            kind: 'action',
            action: frozen({ kind: 'completeFieldsCage', phaseKey: phase.phaseKey }),
          })
        : AUTOMATIC;
    // The gate uses the room reward's pickup at the producer point its roles are taken at.
    const gateRoles: readonly string[] = gate.kind === 'useItemRole' ? gate.roles : [];
    const gatePoints =
      gate.kind !== 'useItemRole' || !options.producer || profile.producer.kind === 'none'
        ? []
        : [
            ...new Set(
              profile.producer.lifecycleProfileKeys.flatMap((key) =>
                (
                  options.catalog.rewards.producerLifecycles.byKey[key]?.rewardTypes.values ?? []
                ).flatMap((reward) =>
                  reward.acquisitionLifecycle.flatMap((binding) =>
                    gateRoles.includes(binding.role) && binding.automatic !== true
                      ? [binding.lifecyclePoint]
                      : [],
                  ),
                ),
              ),
            ),
          ];
    if (gatePoints.length > 1)
      throw new Error(
        `${options.occurrence.gameName} gate roles ${gateRoles.join(', ')} have no single ${profile.key} producer point`,
      );
    const gatePoint = gatePoints[0];
    // The room reward's pickup at the gate's point, whatever role it spawns as.
    const gatePickup = (reference: RoomActionReference): boolean =>
      reference.kind === 'interactIncomingReward' && reference.producerPoint === gatePoint;
    const startedTrigger: RoomEventTrigger =
      gate.kind === 'useItemRole' && gatePoint !== undefined
        ? frozen({
            kind: 'action',
            // Any one of the gate's pickups starts the fight: the first the Timeline places,
            // else the room reward's first pickup at the point.
            action: frozen({
              kind: 'interactIncomingReward',
              producerPoint: gatePoint,
              acquisitionRole:
                gateRole(
                  options.incomingRewardPickups ?? [],
                  options.occurrence.roomActions.order,
                  gatePickup,
                ) ?? gateRoles[0]!,
            }),
          })
        : gate.kind === 'wheelUse' && phase.rewardWheelKey !== undefined
          ? frozen({
              kind: 'action',
              action: frozen({ kind: 'chooseRewardWheel', wheelKey: phase.rewardWheelKey }),
            })
          : AUTOMATIC;
    events.push(
      frozen({
        kind: 'encounterBegun',
        key: `encounterBegun:${phase.phaseKey}`,
        phaseKey: phase.phaseKey,
        trigger: begunTrigger,
        markers:
          startedTrigger.kind === 'automatic' && combatHostsOutcome !== true ? 'merged' : 'split',
      }),
      frozen({
        kind: 'encounterStarted',
        key: `encounterStarted:${phase.phaseKey}`,
        phaseKey: phase.phaseKey,
        trigger: startedTrigger,
      }),
    );
    if (definition?.script.endsWithBossDefeated === true)
      events.push(
        frozen({
          kind: 'bossDefeated',
          key: `bossDefeated:${phase.phaseKey}`,
          phaseKey: phase.phaseKey,
          trigger: AUTOMATIC,
        }),
      );
    if (phase.script?.waitReadyBeforeEnd === true)
      events.push(
        frozen({
          kind: 'combatEnded',
          key: `combatEnded:${phase.phaseKey}`,
          phaseKey: phase.phaseKey,
          trigger: AUTOMATIC,
        }),
      );
    events.push(
      frozen({
        kind: 'encounterEnd',
        key: `encounterEnd:${phase.phaseKey}`,
        phaseKey: phase.phaseKey,
        trigger: AUTOMATIC,
      }),
    );
    previousPhaseKey = phase.phaseKey;
  }
  events.push(
    frozen({
      kind: 'doorsOpened',
      key: 'doorsOpened',
      generatesOutgoing: profile.generatesOutgoing,
      trigger: DOORS_PREDICATE,
    }),
  );
  // Each press begins and starts its fight at once.
  const pressFights = options.occurrence.roomActions.order.flatMap((reference) => {
    const fight = pressFight(options.catalog, options.occurrence, reference);
    return fight === undefined ? [] : [fight];
  });
  for (const fight of pressFights) {
    events.push(
      frozen({
        kind: 'encounterBegun',
        key: `encounterBegun:${fight.phaseKey}`,
        phaseKey: fight.phaseKey,
        trigger: frozen({ kind: 'action', action: fight.press }),
        markers: 'merged',
      }),
      frozen({
        kind: 'encounterStarted',
        key: `encounterStarted:${fight.phaseKey}`,
        phaseKey: fight.phaseKey,
        trigger: AUTOMATIC,
      }),
    );
    if (fight.completes)
      events.push(
        frozen({
          kind: 'encounterEnd',
          key: `encounterEnd:${fight.phaseKey}`,
          phaseKey: fight.phaseKey,
          trigger: AUTOMATIC,
        }),
      );
  }
  return frozen({
    profileKey: options.lifecycleProfileKey,
    activeEncounterSlotKeys: frozen(activeSlots.map((slot) => slot.key)),
    phases: frozen(ordered.flatMap((slot) => (slot.markerless === true ? [] : [slot.phase]))),
    pressFights: frozen(pressFights),
    events: frozen(events),
    ...(options.declaration.exits.some((exit) => exit.behavior.kind === 'automaticHostContinuation')
      ? { leftAsDoorsOpen: true as const }
      : {}),
  });
}

/** The graph of a room without encounters or rows (the Hub board room): entered, then its doors. */
export function encounterFreeRoomEventGraph(
  profileKey: string,
  generatesOutgoing: boolean,
): RoomEventGraph {
  return frozen({
    profileKey,
    activeEncounterSlotKeys: frozen([]),
    phases: frozen([]),
    pressFights: frozen([]),
    events: frozen([
      frozen({ kind: 'roomEntered' as const, key: 'roomEntered' as const, trigger: AUTOMATIC }),
      frozen({
        kind: 'doorsOpened' as const,
        key: 'doorsOpened' as const,
        generatesOutgoing,
        trigger: DOORS_PREDICATE,
      }),
    ]),
  });
}

/** Whether an event belongs to the phases and wheels kept; press fights are always kept. */
function eventActive(
  event: RoomEvent,
  active: ReadonlySet<string>,
  activeWheelKeys: ReadonlySet<string>,
): boolean {
  switch (event.kind) {
    case 'encounterBegun':
    case 'encounterStarted':
    case 'bossDefeated':
    case 'combatEnded':
    case 'encounterEnd':
      return active.has(event.phaseKey);
    case 'wheelsOpen':
      return activeWheelKeys.has(event.wheelKey);
    case 'roomEntered':
    case 'doorsOpened':
      return true;
  }
}

function activeKeys(graph: RoomEventGraph, phaseKeys: Iterable<string>) {
  const active = new Set(phaseKeys);
  const wheelKeys = new Set(
    graph.phases.flatMap((phase) =>
      active.has(phase.phaseKey) && phase.rewardWheelKey !== undefined
        ? [phase.rewardWheelKey]
        : [],
    ),
  );
  for (const fight of graph.pressFights) active.add(fight.phaseKey);
  return { active, wheelKeys };
}

/** Restrict one graph to an engine-assessed active phase prefix. */
export function scopeRoomEventGraph(
  graph: RoomEventGraph,
  activePhaseKeys: readonly string[],
): RoomEventGraph {
  const { active, wheelKeys } = activeKeys(graph, activePhaseKeys);
  const phases = graph.phases.filter((phase) => active.has(phase.phaseKey));
  const events = graph.events.filter((event) => eventActive(event, active, wheelKeys));
  if (
    phases.length === graph.phases.length &&
    events.length === graph.events.length &&
    graph.activeEncounterSlotKeys.every((key) => active.has(key))
  ) {
    return graph;
  }
  return frozen({
    profileKey: graph.profileKey,
    activeEncounterSlotKeys: frozen(graph.activeEncounterSlotKeys.filter((key) => active.has(key))),
    phases: frozen(phases),
    pressFights: graph.pressFights,
    events: frozen(events),
    ...(graph.leftAsDoorsOpen === true ? { leftAsDoorsOpen: true as const } : {}),
  });
}

/** Whether a scoped phase prefix keeps this event. */
export function roomEventActive(graph: RoomEventGraph, event: RoomEvent): boolean {
  const { active, wheelKeys } = activeKeys(graph, graph.activeEncounterSlotKeys);
  return eventActive(event, active, wheelKeys);
}

function cageBegun(event: RoomEvent): boolean {
  return (
    event.kind === 'encounterBegun' &&
    event.trigger.kind === 'action' &&
    event.trigger.action.kind === 'completeFieldsCage'
  );
}

/** Whether the room's envelope encounters begin at a cage's row (Fields). */
export function fieldsRoom(graph: RoomEventGraph): boolean {
  return graph.events.some(cageBegun);
}

/** Whether a Fields cage's row begins this phase's encounter. */
export function cagePhase(graph: RoomEventGraph, phaseKey: string): boolean {
  return graph.events.some(
    (event) => cageBegun(event) && 'phaseKey' in event && event.phaseKey === phaseKey,
  );
}

/** The press fight a phase key names, when the room holds one. */
export function pressFightOf(graph: RoomEventGraph, phaseKey: string): RoomPressFight | undefined {
  return graph.pressFights.find((fight) => fight.phaseKey === phaseKey);
}

/** The fight the row with this action key presses, when it presses one. */
export function fightOfPress(graph: RoomEventGraph, pressKey: string): RoomPressFight | undefined {
  return graph.pressFights.find((fight) => roomActionKey(fight.press) === pressKey);
}

/** Whether the room plays this envelope phase. */
export function playsPhase(graph: RoomEventGraph, phaseKey: string): boolean {
  return graph.phases.some((phase) => phase.phaseKey === phaseKey);
}

/** The phase a Ship wheel belongs to. */
export function phaseOfWheel(graph: RoomEventGraph, wheelKey: string): string | undefined {
  return graph.phases.find((phase) => phase.rewardWheelKey === wheelKey)?.phaseKey;
}

/** The Ship wheel a phase opens, when it opens one. */
export function wheelOfPhase(graph: RoomEventGraph, phaseKey: string): string | undefined {
  return graph.phases.find((phase) => phase.phaseKey === phaseKey)?.rewardWheelKey;
}

function graphPhase(graph: RoomEventGraph, phaseKey: string): RoomEventGraphPhase | undefined {
  return (
    graph.phases.find((phase) => phase.phaseKey === phaseKey) ??
    graph.pressFights.find((fight) => fight.phaseKey === phaseKey)
  );
}

// Graphs are frozen, so their places are computed once per graph.
const placesByGraph = new WeakMap<RoomEventGraph, (point: RoomEventPoint) => number>();

/**
 * Where each bound point stands in the room's graph, as a comparable place;
 * only the order of places within one graph is meaningful. Distinct points
 * share a place only where the game makes them simultaneous: a phase's combat
 * ends with its encounter unless its script waits for the room to be ready in
 * between, its end effects apply at its end, a Ship phase's end effects open
 * the next phase's wheels, and the exits are ready as the doors open. A phase a row places stands where that
 * row opens. A point the room does not play stands at room entry, a gate or
 * wheel at the very start.
 */
export function roomEventPlaces(graph: RoomEventGraph): (point: RoomEventPoint) => number {
  let places = placesByGraph.get(graph);
  if (places === undefined) {
    places = buildRoomEventPlaces(graph);
    placesByGraph.set(graph, places);
  }
  return places;
}

function buildRoomEventPlaces(graph: RoomEventGraph): (point: RoomEventPoint) => number {
  // Each graph point takes a before and an after place, in graph order.
  const order: string[] = ['roomEntered'];
  graph.phases.forEach((phase, index) => {
    if (phase.rewardWheelKey !== undefined && index > 0)
      order.push(`wheelsOpen:${phase.rewardWheelKey}`, `gate:${phase.phaseKey}`);
    order.push(`encounterStarted:${phase.phaseKey}`);
    if (graph.events.some((event) => event.key === `bossDefeated:${phase.phaseKey}`))
      order.push(`bossDefeated:${phase.phaseKey}`);
    if (graph.events.some((event) => event.key === `combatEnded:${phase.phaseKey}`))
      order.push(`combatEnded:${phase.phaseKey}`);
    order.push(`encounterEnd:${phase.phaseKey}`);
  });
  if (graph.events.some((event) => event.kind === 'doorsOpened' && event.generatesOutgoing))
    order.push('doorsOpened');
  order.push('leave');
  const index = new Map(order.map((key, position) => [key, position]));
  const before = (key: string) => (index.get(key) ?? 0) * 2;
  const after = (key: string) => (index.get(key) ?? 0) * 2 + 1;
  const phaseIndex = (phaseKey: string) =>
    graph.phases.findIndex((phase) => phase.phaseKey === phaseKey);
  const place = (point: RoomEventPoint): number => {
    switch (point.kind) {
      case 'roomEntered':
        return 1;
      case 'wheelsOpen': {
        const phaseKey = phaseOfWheel(graph, point.wheelKey);
        if (phaseKey === undefined) return 0;
        return phaseIndex(phaseKey) > 0
          ? after(`wheelsOpen:${point.wheelKey}`)
          : before(`encounterStarted:${phaseKey}`);
      }
      case 'doorsOpened':
      case 'exitsReady':
        return index.has('doorsOpened') ? after('doorsOpened') : before('leave');
      case 'leave':
        return after('leave');
    }
    const phase = graphPhase(graph, point.phaseKey);
    if (phase?.standsAt !== undefined) return place(phase.standsAt);
    switch (point.kind) {
      case 'gate':
        if (phase === undefined) return 0;
        return index.has(`gate:${point.phaseKey}`)
          ? after(`gate:${point.phaseKey}`)
          : before(`encounterStarted:${point.phaseKey}`);
      case 'encounterStarted':
        return phase === undefined ? 1 : after(`encounterStarted:${point.phaseKey}`);
      case 'combatEnded':
        if (phase === undefined) return 1;
        return index.has(`combatEnded:${point.phaseKey}`)
          ? after(`combatEnded:${point.phaseKey}`)
          : after(`encounterEnd:${point.phaseKey}`);
      case 'encounterEnd':
        return phase === undefined ? 1 : after(`encounterEnd:${point.phaseKey}`);
      case 'endEffects': {
        if (phase === undefined) return 1;
        const next = nextWheelsOpen(graph, point.phaseKey);
        return next === undefined
          ? after(`encounterEnd:${point.phaseKey}`)
          : after(`wheelsOpen:${next.wheelKey}`);
      }
    }
  };
  return place;
}

/** A point's identity within its room: its kind and the phase or wheel it belongs to. */
export function roomEventPointKey(point: RoomEventPoint): string {
  return 'phaseKey' in point
    ? `${point.kind}:${point.phaseKey}`
    : 'wheelKey' in point
      ? `${point.kind}:${point.wheelKey}`
      : point.kind;
}

/**
 * Whether reaching a point passes a deadline: it stands later, or it is that
 * deadline; another point sharing the deadline's place does not pass it. The
 * exits being ready is the doors' own moment, and a phase's end effects its
 * end's where they share its place.
 */
export function roomEventPointPasses(
  place: (point: RoomEventPoint) => number,
  reached: RoomEventPoint,
  deadline: RoomEventPoint,
): boolean {
  const name = (point: RoomEventPoint) =>
    point.kind === 'exitsReady'
      ? 'doorsOpened'
      : point.kind === 'endEffects'
        ? `encounterEnd:${point.phaseKey}`
        : roomEventPointKey(point);
  const at = place(reached);
  const due = place(deadline);
  return at > due || (at === due && name(reached) === name(deadline));
}

/** Whether the room plays the phase or wheel a point names. */
export function roomEventPointResolves(graph: RoomEventGraph, point: RoomEventPoint): boolean {
  switch (point.kind) {
    case 'wheelsOpen':
      return phaseOfWheel(graph, point.wheelKey) !== undefined;
    case 'gate':
    case 'encounterStarted':
    case 'combatEnded':
    case 'encounterEnd':
    case 'endEffects':
      return graphPhase(graph, point.phaseKey) !== undefined;
    case 'roomEntered':
    case 'doorsOpened':
    case 'exitsReady':
    case 'leave':
      return true;
  }
}

/**
 * Where a phase's fight is over: its Combat ended where the phase waits for
 * the room to be ready before its end, otherwise its encounter's end.
 */
export function phaseCombatEnd(graph: RoomEventGraph, phaseKey: string): RoomEventPoint {
  return graph.events.some((event) => event.kind === 'combatEnded' && event.phaseKey === phaseKey)
    ? frozen({ kind: 'combatEnded' as const, phaseKey })
    : frozen({ kind: 'encounterEnd' as const, phaseKey });
}

/** Where the room's last fight is over, or its entry when it has none. */
export function roomFightsEnd(graph: RoomEventGraph): RoomEventPoint {
  const last = graph.phases.at(-1)?.phaseKey;
  return last === undefined
    ? frozen({ kind: 'roomEntered' as const })
    : phaseCombatEnd(graph, last);
}

/** The bound a row opens at: its enabler when it has one, otherwise its spawn. */
export function roomActionOpeningPoint(bounds: RoomActionBounds): RoomEventPoint {
  return bounds.enabler ?? bounds.spawn;
}

/**
 * The wheels that open with this phase's end effects, when a next Ship phase
 * opens any: what those effects spawn waits for that wheel's choice.
 */
export function nextWheelsOpen(
  graph: RoomEventGraph,
  phaseKey: string,
): Extract<RoomEvent, { readonly kind: 'wheelsOpen' }> | undefined {
  return graph.events.find(
    (event): event is Extract<RoomEvent, { readonly kind: 'wheelsOpen' }> =>
      event.kind === 'wheelsOpen' && event.afterPhaseKey === phaseKey,
  );
}
