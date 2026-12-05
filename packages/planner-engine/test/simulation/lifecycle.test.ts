import type { RoomActionContribution } from '../../src/authored-project/room-actions/domain';
import { boundsForPlacement, type TestRowPlacement } from '../support/room-action-bounds';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  hermesShrineDeliveryEntryKey,
  roomActionKey,
  type RoomEventGraph,
  type RoomEventGraphPhase,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  assembleRoomActionRoster,
  executeRoomLifecycle,
  LifecycleExecutionContractError,
  type ResolvedEncounterPhase,
  type RoomLifecycleExecutionInput,
} from '@run-planner/engine/simulation';
import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import { testGraphEvents } from '../support/event-graph';
import type { EncounterScript } from '../../src/catalog-schema';

const origin = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'F'),
  createOccurrenceId('f-lifecycle-fixture'),
);

it('declares the Gate A ordinary producer-point mapping without a room-flat fallback', () => {
  const points = (profileKey: string) => {
    const profile = catalog.roomLifecycleProfiles.byKey[profileKey];
    return profile?.producer.kind === 'required' ? profile.producer.points : undefined;
  };

  expect({
    standard: points('StandardRewardRoom'),
    opening: points('OpeningRewardRoom'),
    devotion: points('DevotionRoom'),
    prebossFree: points('PrebossFreeRewardRoom'),
  }).toEqual({
    standard: ['beforeCombat', 'afterCombat', 'roomRewardPickup'],
    opening: ['roomRewardPickup'],
    devotion: ['beforeCombat', 'afterCombat'],
    prebossFree: ['beforeCombat', 'afterCombat', 'roomRewardPickup'],
  });
});

function phases(
  encounterEnvelopeKey: string,
  encounterKeys: readonly string[],
): readonly ResolvedEncounterPhase[] {
  const envelope = catalog.encounterEnvelopes.byKey[encounterEnvelopeKey];
  if (envelope === undefined) throw new Error(`missing test envelope ${encounterEnvelopeKey}`);
  return Object.freeze(
    encounterKeys.map((encounterKey, index) => {
      const slot = envelope.slots[index];
      const definition = catalog.encounterDefinitions.byKey[encounterKey];
      if (slot === undefined || definition === undefined) {
        throw new Error(`missing test phase ${encounterEnvelopeKey}.${encounterKey}`);
      }
      return Object.freeze({
        slotKey: slot.key,
        envelopeKey: encounterEnvelopeKey,
        encounterKey,
        label: definition.label,
        kind: definition.kind,
        countsEncounterDepth: definition.countsEncounterDepth,
        advancesHermesShrineDeliveryUses: definition.advancesHermesShrineDeliveryUses,
        canEncounterSkip: definition.canEncounterSkip,
        blocksFigLeaf: definition.blocksFigLeaf,
        blocksGorgon: definition.blocksGorgon,
        hostsGorgon: definition.hostsGorgon,
        skipEndEncounterEffects: definition.skipEndEncounterEffects,
        figLeafSkip: false,
        ...(definition.sequenceEffect === undefined
          ? {}
          : { sequenceEffect: definition.sequenceEffect }),
        ...(slot.rewardAttachment === undefined ? {} : { rewardAttachment: slot.rewardAttachment }),
      });
    }),
  );
}

/** A room each profile runs in, whose bound encounters compose its operations. */
const roomByProfile: Readonly<Record<string, string>> = {
  StandardRewardRoom: 'F_Combat01',
  OpeningRewardRoom: 'F_Opening01',
  RewardlessCombatRoom: 'P_Intro',
  PCombatRoom: 'P_Combat01',
  EphyraMainRoom: 'N_Combat01',
  EphyraSideRoom: 'N_Sub01',
  StoryPickupRoom: 'G_Story01',
  DevotionRoom: 'O_Devotion01',
  FieldsCombatRoom: 'H_Combat01',
  ShipCombatRoom: 'O_Combat01',
  WorldShopRoom: 'F_Shop01',
  PrebossFreeRewardRoom: 'F_PreBoss01',
  PrebossShopRoom: 'F_PreBoss01',
  BossRoom: 'F_Boss01',
  PostBossRoom: 'F_PostBoss01',
};

function roomDeclaration(lifecycleProfileKey: string, encounterEnvelopeKey: string) {
  const declared = catalog.rooms.byKey[roomByProfile[lifecycleProfileKey] ?? ''];
  const room =
    declared?.encounterEnvelopeKey === encounterEnvelopeKey
      ? declared
      : (catalog.rooms.values.find((room) => room.encounterEnvelopeKey === encounterEnvelopeKey) ??
        catalog.rooms.byKey.F_Combat01);
  if (room === undefined) throw new Error(`missing test room for ${lifecycleProfileKey}`);
  return room;
}

/** A room with no rows: its graph runs the input's phases in order. */
function rowlessRoster(
  lifecycleProfileKey: string,
  encounterPhases: readonly ResolvedEncounterPhase[] = [],
) {
  const fields = lifecycleProfileKey === 'FieldsCombatRoom';
  const graphPhases: readonly RoomEventGraphPhase[] = encounterPhases.map((phase) => ({
    phaseKey: phase.slotKey,
    ...(phase.rewardAttachment?.kind === 'rewardWheel'
      ? { rewardWheelKey: phase.rewardAttachment.key }
      : {}),
    ...(catalog.encounterDefinitions.byKey[phase.encounterKey] === undefined
      ? {}
      : { script: catalog.encounterDefinitions.byKey[phase.encounterKey]!.script }),
    ...(fields ? { standsAt: Object.freeze({ kind: 'roomEntered' as const }) } : {}),
  }));
  const eventGraph: RoomEventGraph = Object.freeze({
    profileKey: lifecycleProfileKey,
    activeEncounterSlotKeys: Object.freeze(graphPhases.map((phase) => phase.phaseKey)),
    phases: Object.freeze(graphPhases),
    pressFights: [],
    events: Object.freeze(
      testGraphEvents(graphPhases, {
        cages: fields,
        generatesOutgoing:
          catalog.roomLifecycleProfiles.byKey[lifecycleProfileKey]?.generatesOutgoing === true,
      }),
    ),
  });
  return assembleRoomActionRoster({ owner: origin, order: [], eventGraph, contributions: [] });
}

/** A Ship phase's catalog script: it waits for the room to be ready before it ends. */
function shipScript(encounterKey: string) {
  return catalog.encounterDefinitions.byKey[encounterKey]!.script;
}

function input(overrides: Partial<RoomLifecycleExecutionInput> = {}): RoomLifecycleExecutionInput {
  const executionInput: Omit<RoomLifecycleExecutionInput, 'roomDeclaration' | 'roomActionRoster'> &
    Partial<Pick<RoomLifecycleExecutionInput, 'roomActionRoster'>> = {
    origin,
    lifecycleProfileKey: 'StandardRewardRoom',
    encounterEnvelopeKey: 'SingleEncounter',
    encounterPhases: phases('SingleEncounter', ['GeneratedF']),
    producer: {
      lifecycleProfileKey: 'RoomReward',
      offer: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
    },
    counterEffects: {},
    ...overrides,
  };
  return {
    ...executionInput,
    roomActionRoster:
      executionInput.roomActionRoster ??
      rowlessRoster(executionInput.lifecycleProfileKey, executionInput.encounterPhases),
    roomDeclaration:
      overrides.roomDeclaration ??
      roomDeclaration(executionInput.lifecycleProfileKey, executionInput.encounterEnvelopeKey),
  };
}

function inputWithoutProducer(
  overrides: Partial<Omit<RoomLifecycleExecutionInput, 'producer'>> = {},
): RoomLifecycleExecutionInput {
  const executionInput = input(overrides);
  return {
    origin: executionInput.origin,
    lifecycleProfileKey: executionInput.lifecycleProfileKey,
    roomDeclaration: executionInput.roomDeclaration,
    encounterEnvelopeKey: executionInput.encounterEnvelopeKey,
    ...(executionInput.encounterPhases === undefined
      ? {}
      : { encounterPhases: executionInput.encounterPhases }),
    ...(executionInput.requiredObjects === undefined
      ? {}
      : { requiredObjects: executionInput.requiredObjects }),
    roomActionRoster: executionInput.roomActionRoster,
    counterEffects: executionInput.counterEffects,
  };
}

function eventKinds(executionInput: RoomLifecycleExecutionInput) {
  return executeRoomLifecycle(catalog, executionInput).events.map((event) => event.kind);
}

const firstShrinePurchase: RoomActionReference = Object.freeze({
  kind: 'purchaseHermesShrineOffer',
  generationKey: 'initial:first',
});

const firstShrineRush: RoomActionReference = Object.freeze({
  kind: 'rushHermesShrineOffer',
  generationKey: 'initial:first',
});

function actionRoster(
  actionOrigin: typeof origin,
  order: readonly RoomActionReference[],
  contributions: readonly (Omit<RoomActionContribution, 'kind' | 'owner' | 'bounds'> & {
    readonly placement: TestRowPlacement;
  })[],
  lifecycleProfileKey?: string,
  phaseKeysOverride?: readonly string[],
  phaseScripts: Readonly<Record<string, EncounterScript>> = {},
) {
  const profileKey =
    lifecycleProfileKey ??
    (contributions.some((entry) => entry.placement.kind === 'fields')
      ? 'FieldsCombatRoom'
      : contributions.some(
            (entry) =>
              entry.placement.kind === 'beforeWheelPhase' ||
              entry.placement.kind === 'afterWheelPhase',
          )
        ? 'ShipCombatRoom'
        : 'StandardRewardRoom');
  const phaseKeys =
    phaseKeysOverride === undefined
      ? Array.from(
          new Set(
            contributions.flatMap((entry) => {
              const reference = entry.reference;
              if (
                reference.kind === 'completeFieldsCage' ||
                reference.kind === 'interactEncounter' ||
                reference.kind === 'interactGorgon'
              ) {
                return [reference.phaseKey];
              }
              return [];
            }),
          ),
        )
      : [...phaseKeysOverride];
  if (phaseKeysOverride === undefined && phaseKeys.length === 0 && profileKey !== 'ShipCombatRoom')
    phaseKeys.push('Encounter');
  const shipWheelKeys = Array.from(
    new Set(
      contributions.flatMap((entry) =>
        entry.placement.kind === 'beforeWheelPhase' || entry.placement.kind === 'afterWheelPhase'
          ? [entry.placement.wheelKey]
          : [],
      ),
    ),
  );
  const phasesForStructure: readonly RoomEventGraphPhase[] =
    profileKey === 'ShipCombatRoom'
      ? [
          { phaseKey: 'Intro', script: shipScript('GeneratedO_Intro01') },
          ...shipWheelKeys.map((wheelKey, index) => ({
            phaseKey: index === 0 ? 'Combat1' : 'Combat2',
            rewardWheelKey: wheelKey,
            script: shipScript('GeneratedO'),
          })),
        ]
      : phaseKeys.map((phaseKey) => ({
          phaseKey,
          ...(phaseScripts[phaseKey] === undefined ? {} : { script: phaseScripts[phaseKey] }),
          ...(profileKey === 'FieldsCombatRoom'
            ? { standsAt: Object.freeze({ kind: 'roomEntered' as const }) }
            : {}),
        }));
  const events = testGraphEvents(phasesForStructure, {
    cages: profileKey === 'FieldsCombatRoom',
    generatesOutgoing: catalog.roomLifecycleProfiles.byKey[profileKey]?.generatesOutgoing === true,
  });
  const eventGraph: RoomEventGraph = Object.freeze({
    profileKey,
    activeEncounterSlotKeys: Object.freeze(phaseKeys),
    phases: Object.freeze(phasesForStructure),
    pressFights: [],
    events: Object.freeze(events),
  });
  return assembleRoomActionRoster({
    owner: actionOrigin,
    order,
    eventGraph,
    contributions: contributions.map(({ placement, ...entry }) => ({
      kind: 'action' as const,
      owner: createRoomActionAddress(
        createBiomeAddress(actionOrigin.routeKey, actionOrigin.biomeKey),
        actionOrigin.occurrenceId,
        roomActionKey(entry.reference),
      ),
      bounds: boundsForPlacement(placement, eventGraph),
      ...entry,
    })),
  });
}

describe('single-room lifecycle execution', () => {
  it('schedules a delayed Shrine delivery at the Ephyra side-room commit boundary', () => {
    const sideOrigin = createOccurrenceAddress(
      createBiomeAddress('Surface', 'N'),
      createOccurrenceId('n-sub10-side-room-shrine'),
    );
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        origin: sideOrigin,
        lifecycleProfileKey: 'EphyraSideRoom',
        encounterEnvelopeKey: 'SingleEncounter',
        encounterPhases: phases('SingleEncounter', ['GeneratedN']),
        hermesShrine: {
          offerBySlot: {
            first: { rewardType: 'Boon', delay: 2 },
            secondLeft: null,
            secondRight: null,
          },
        },
        roomActionRoster: actionRoster(
          sideOrigin,
          [firstShrinePurchase],
          [
            {
              reference: firstShrinePurchase,
              participation: 'required',
              placement: { kind: 'afterDoorsOpen' as const },
              dependencies: [],
            },
          ],
          'EphyraSideRoom',
        ),
      }),
    );
    const scheduled = fragment.events.findIndex(
      (event) => event.kind === 'hermesShrineDeliveriesScheduled',
    );
    const committed = fragment.events.findIndex((event) => event.kind === 'roomCommitted');

    expect(fragment.blockedAt).toBeUndefined();
    expect(scheduled).toBeGreaterThanOrEqual(0);
    expect(
      fragment.events.some(
        (event) =>
          event.kind === 'acquisitionPointReached' && event.siteKey === 'hermesShrineDelivery',
      ),
    ).toBe(false);
    expect(committed).toBeGreaterThan(scheduled);
    expect(fragment.events[scheduled]).toMatchObject({
      kind: 'hermesShrineDeliveriesScheduled',
      deliveries: [{ generationKey: 'initial:first', rewardType: 'Boon', delay: 2 }],
    });
  });

  it('drains a rushed Shrine delivery after scheduling and before the Ephyra side-room commit', () => {
    const sideOrigin = createOccurrenceAddress(
      createBiomeAddress('Surface', 'N'),
      createOccurrenceId('n-sub10-side-room-rushed-shrine'),
    );
    const delivery = Object.freeze({
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'hermesShrineDelivery',
      entryKey: hermesShrineDeliveryEntryKey(sideOrigin, 'initial:first'),
    });
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        origin: sideOrigin,
        lifecycleProfileKey: 'EphyraSideRoom',
        encounterEnvelopeKey: 'SingleEncounter',
        encounterPhases: phases('SingleEncounter', ['GeneratedN']),
        hermesShrine: {
          offerBySlot: {
            first: { rewardType: 'Boon', delay: 2 },
            secondLeft: null,
            secondRight: null,
          },
        },
        roomActionRoster: actionRoster(
          sideOrigin,
          [firstShrinePurchase, firstShrineRush, delivery],
          [
            {
              reference: firstShrinePurchase,
              participation: 'required',
              placement: { kind: 'afterDoorsOpen' as const },
              dependencies: [],
            },
            {
              reference: firstShrineRush,
              participation: 'optional',
              placement: { kind: 'afterDoorsOpen' as const },
              dependencies: [],
            },
            {
              reference: delivery,
              participation: 'required',
              placement: { kind: 'afterDoorsOpen' as const },
              dependencies: [],
            },
          ],
          'EphyraSideRoom',
        ),
      }),
    );
    const scheduled = fragment.events.findIndex(
      (event) => event.kind === 'hermesShrineDeliveriesScheduled',
    );
    const rushed = fragment.events.findIndex((event) => event.kind === 'hermesShrineRushReached');
    const deliveryReached = fragment.events.findIndex(
      (event) =>
        event.kind === 'acquisitionPointReached' && event.siteKey === 'hermesShrineDelivery',
    );
    const committed = fragment.events.findIndex((event) => event.kind === 'roomCommitted');

    expect(fragment.blockedAt).toBeUndefined();
    // The rush settles at its own row, between the scheduling and the pickup.
    expect(rushed).toBeGreaterThan(scheduled);
    expect(deliveryReached).toBeGreaterThan(rushed);
    expect(committed).toBeGreaterThan(deliveryReached);
    expect(fragment.events[scheduled]).toMatchObject({
      kind: 'hermesShrineDeliveriesScheduled',
      deliveries: [{ generationKey: 'initial:first', rewardType: 'Boon', delay: 2 }],
    });
    expect(fragment.events[rushed]).toMatchObject({ generationKey: 'initial:first' });
  });

  it.each([['GeneratedO_Intro01'], ['HeraclesCombatO']])(
    'opens each O wheel before the deliveries its choice waits on (%s Intro)',
    (introKey) => {
      const oOrigin = createOccurrenceAddress(
        createBiomeAddress('Surface', 'O'),
        createOccurrenceId('o-exact-shrine-delivery-phases'),
      );
      const source = createOccurrenceAddress(
        createBiomeAddress('Surface', 'N'),
        createOccurrenceId('n-shrine-delivery-source'),
      );
      const delivery = (generationKey: 'first' | 'secondLeft' | 'secondRight', phaseKey: string) =>
        Object.freeze({
          kind: 'interactAcquisitionEntry' as const,
          siteKey: 'hermesShrineDelivery',
          entryKey: hermesShrineDeliveryEntryKey(source, `initial:${generationKey}`),
          encounterPhaseKey: phaseKey,
        });
      const delivery0 = delivery('first', 'Intro');
      const delivery1 = delivery('secondLeft', 'Combat1');
      const delivery2 = delivery('secondRight', 'Combat2');
      const choose1 = Object.freeze({ kind: 'chooseRewardWheel' as const, wheelKey: 'wheel1' });
      const interact1 = Object.freeze({
        kind: 'interactWheelReward' as const,
        wheelKey: 'wheel1',
      });
      const choose2 = Object.freeze({ kind: 'chooseRewardWheel' as const, wheelKey: 'wheel2' });
      const interact2 = Object.freeze({
        kind: 'interactWheelReward' as const,
        wheelKey: 'wheel2',
      });
      const roster = actionRoster(
        oOrigin,
        [delivery0, choose1, interact1, delivery1, choose2, interact2, delivery2],
        [
          ...[delivery0, delivery1, delivery2].map((reference) => ({
            reference,
            participation: 'required' as const,
            placement: {
              kind: 'afterEncounterEnd' as const,
              phaseKey: reference.encounterPhaseKey,
            },
            dependencies: [],
          })),
          {
            reference: choose1,
            participation: 'required',
            placement: { kind: 'beforeWheelPhase' as const, wheelKey: 'wheel1' },
            dependencies: [],
          },
          {
            reference: interact1,
            participation: 'required',
            placement: { kind: 'afterWheelPhase' as const, wheelKey: 'wheel1' },
            dependencies: [{ action: choose1 }],
          },
          {
            reference: choose2,
            participation: 'required',
            placement: { kind: 'beforeWheelPhase' as const, wheelKey: 'wheel2' },
            dependencies: [],
          },
          {
            reference: interact2,
            participation: 'required',
            placement: { kind: 'afterWheelPhase' as const, wheelKey: 'wheel2' },
            dependencies: [{ action: choose2 }],
          },
        ],
        'ShipCombatRoom',
      );
      expect(roster.valid).toBe(true);
      const fragment = executeRoomLifecycle(
        catalog,
        inputWithoutProducer({
          origin: oOrigin,
          lifecycleProfileKey: 'ShipCombatRoom',
          encounterEnvelopeKey: 'ShipEncounter',
          encounterPhases: phases('ShipEncounter', [introKey, 'GeneratedO', 'GeneratedO']),
          roomActionRoster: roster,
        }),
      );

      expect(fragment.blockedAt).toBeUndefined();
      // The previous phase's end effects spawn the delivery, the next encounter's setup rolls
      // its wheels, and only then is the delivery taken; the final phase's waits for the doors.
      expect(
        fragment.events.flatMap((event) => {
          switch (event.kind) {
            case 'encounterStarted':
              return [`start ${event.phaseKey}`];
            case 'encounterEndEffectsApplied':
              return [`end ${event.phaseKey}`];
            case 'offerPointMaterialized':
              return [`open ${event.offerPoint}`];
            case 'offerPointAcquired':
              return [`reward ${event.offerPoint}`];
            case 'acquisitionPointReached':
              return event.entryKey === undefined
                ? []
                : [
                    `delivery ${[delivery0, delivery1, delivery2].findIndex((entry) => entry.entryKey === event.entryKey)}`,
                  ];
            case 'outgoingGenerationCheckpoint':
              return ['doors'];
            default:
              return [];
          }
        }),
      ).toEqual([
        'start Intro',
        'end Intro',
        'open wheel1',
        'delivery 0',
        'start Combat1',
        'reward wheel1',
        'end Combat1',
        'open wheel2',
        'delivery 1',
        'start Combat2',
        'reward wheel2',
        'end Combat2',
        'delivery 2',
        'doors',
      ]);
    },
  );

  it.each([
    ['Icarus before wheel', true],
    ['wheel before Icarus', false],
  ])(
    'defers Ship end effects until required wheel and Icarus interactions (%s)',
    (_name, icarusFirst) => {
      const choose = Object.freeze({ kind: 'chooseRewardWheel' as const, wheelKey: 'wheel1' });
      const icarus = Object.freeze({ kind: 'interactEncounter' as const, phaseKey: 'Combat1' });
      const wheel = Object.freeze({ kind: 'interactWheelReward' as const, wheelKey: 'wheel1' });
      const delivery = Object.freeze({
        kind: 'interactAcquisitionEntry' as const,
        siteKey: 'hermesShrineDelivery',
        entryKey: hermesShrineDeliveryEntryKey(origin, 'initial:first'),
        encounterPhaseKey: 'Combat1',
      });
      const fragment = executeRoomLifecycle(
        catalog,
        inputWithoutProducer({
          lifecycleProfileKey: 'ShipCombatRoom',
          encounterEnvelopeKey: 'ShipEncounter',
          encounterPhases: phases('ShipEncounter', ['GeneratedO_Intro01', 'IcarusCombatO']),
          roomActionRoster: actionRoster(
            origin,
            [choose, ...(icarusFirst ? [icarus, wheel] : [wheel, icarus]), delivery],
            [
              {
                reference: choose,
                participation: 'required',
                placement: { kind: 'beforeWheelPhase' as const, wheelKey: 'wheel1' },
                dependencies: [],
              },
              {
                reference: icarus,
                participation: 'required',
                placement: { kind: 'afterWheelPhase' as const, wheelKey: 'wheel1' },
                dependencies: [],
              },
              {
                reference: wheel,
                participation: 'required',
                placement: { kind: 'afterWheelPhase' as const, wheelKey: 'wheel1' },
                dependencies: [{ action: choose }],
              },
              {
                reference: delivery,
                participation: 'required',
                placement: { kind: 'afterEncounterEnd' as const, phaseKey: 'Combat1' },
                dependencies: [],
              },
            ],
            'ShipCombatRoom',
            ['Intro', 'Combat1'],
          ),
        }),
      );
      const interaction = fragment.events.findIndex(
        (event) => event.kind === 'encounterInteractionReached' && event.phaseKey === 'Combat1',
      );
      const wheelPickup = fragment.events.findIndex(
        (event) => event.kind === 'offerPointAcquired' && event.offerPoint === 'wheel1',
      );
      const endEffects = fragment.events.findIndex(
        (event) => event.kind === 'encounterEndEffectsApplied' && event.phaseKey === 'Combat1',
      );
      const deliveryPickup = fragment.events.findIndex(
        (event) => event.kind === 'acquisitionPointReached' && event.entryKey === delivery.entryKey,
      );

      expect(fragment.blockedAt).toBeUndefined();
      expect(interaction).toBeGreaterThan(0);
      expect(icarusFirst ? wheelPickup : interaction).toBeGreaterThan(
        icarusFirst ? interaction : wheelPickup,
      );
      expect(endEffects).toBeGreaterThan(wheelPickup);
      expect(deliveryPickup).toBeGreaterThan(endEffects);
    },
  );

  it.each([
    ['before its cage reward', 1],
    ['after its cage reward', 2],
    ['after the next cage', 4],
  ] as const)('drains a Fields delivery after its cage end effects, %s', (_label, index) => {
    const fieldsOrigin = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'H'),
      createOccurrenceId('h-exact-shrine-delivery-phase'),
    );
    const source = createOccurrenceAddress(
      createBiomeAddress('Surface', 'N'),
      createOccurrenceId('n-fields-shrine-source'),
    );
    const cage = (phaseKey: string) =>
      Object.freeze({ kind: 'completeFieldsCage' as const, phaseKey });
    const reward = (slotKey: string) =>
      Object.freeze({ kind: 'interactLocalReward' as const, groupKey: 'cages', slotKey });
    const delivery = Object.freeze({
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'hermesShrineDelivery',
      entryKey: hermesShrineDeliveryEntryKey(source, 'initial:first'),
      encounterPhaseKey: 'Cage01',
    });
    const order: RoomActionReference[] = [
      cage('Cage01'),
      reward('cage1'),
      cage('Cage02'),
      reward('cage2'),
    ];
    order.splice(index, 0, delivery);
    const after = (phaseKey: string) => [{ action: cage(phaseKey) }];
    const roster = actionRoster(
      fieldsOrigin,
      order,
      [
        {
          reference: cage('Cage01'),
          participation: 'required',
          placement: { kind: 'fields' as const },
          dependencies: [],
        },
        {
          reference: cage('Cage02'),
          participation: 'required',
          placement: { kind: 'fields' as const },
          dependencies: [],
        },
        {
          reference: reward('cage1'),
          participation: 'required',
          placement: { kind: 'fields' as const, phaseKey: 'Cage01' },
          dependencies: after('Cage01'),
        },
        {
          reference: reward('cage2'),
          participation: 'required',
          placement: { kind: 'fields' as const, phaseKey: 'Cage02' },
          dependencies: after('Cage02'),
        },
        {
          reference: delivery,
          participation: 'required',
          placement: { kind: 'fields' as const, phaseKey: 'Cage01' },
          dependencies: after('Cage01'),
        },
      ],
      'FieldsCombatRoom',
      ['Passive', 'Cage01', 'Cage02'],
    );
    expect(roster.valid).toBe(true);
    const fragment = executeRoomLifecycle(
      catalog,
      inputWithoutProducer({
        origin: fieldsOrigin,
        lifecycleProfileKey: 'FieldsCombatRoom',
        encounterEnvelopeKey: 'FieldsEncounter',
        encounterPhases: phases('FieldsEncounter', [
          'GeneratedH_Passive',
          'GeneratedH',
          'GeneratedH',
        ]),
        roomActionRoster: roster,
      }),
    );
    expect(fragment.blockedAt).toBeUndefined();
    // The walk takes the rows in authored order, each after the cage end that spawned it.
    expect(
      fragment.events.flatMap((event) =>
        event.kind === 'encounterEndEffectsApplied' && event.phaseKey !== 'Passive'
          ? [`end ${event.phaseKey}`]
          : event.kind === 'acquisitionPointReached'
            ? [event.entryKey === delivery.entryKey ? 'delivery' : event.point]
            : [],
      ),
    ).toEqual(
      [
        [
          'end Cage01',
          'delivery',
          'localReward:cages:cage1',
          'end Cage02',
          'localReward:cages:cage2',
        ],
        [
          'end Cage01',
          'localReward:cages:cage1',
          'delivery',
          'end Cage02',
          'localReward:cages:cage2',
        ],
        [
          'end Cage01',
          'localReward:cages:cage1',
          'end Cage02',
          'localReward:cages:cage2',
          'delivery',
        ],
      ][index === 1 ? 0 : index === 2 ? 1 : 2],
    );
  });

  it('emits the derived Boss-defeated seam before completion and end effects', () => {
    const bossOrigin = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('completion:F:boss'),
    );
    const events = executeRoomLifecycle(
      catalog,
      inputWithoutProducer({
        origin: bossOrigin,
        lifecycleProfileKey: 'BossRoom',
        encounterEnvelopeKey: 'SingleEncounter',
        encounterPhases: phases('SingleEncounter', ['BossHecate01']),
      }),
    ).events;
    const defeated = events.findIndex((event) => event.kind === 'bossDefeated');
    const completed = events.findIndex((event) => event.kind === 'encounterCompleted');
    const endEffects = events.findIndex((event) => event.kind === 'encounterEndEffectsApplied');

    expect(defeated).toBeGreaterThan(
      events.findIndex((event) => event.kind === 'encounterStarted'),
    );
    expect(completed).toBe(defeated + 1);
    expect(endEffects).toBe(completed + 1);
  });

  it.each(['PIntroCombat_ZombieQuad', 'Empty'])(
    'runs the Olympus entrance lifecycle for %s independently of encounter depth',
    (encounterKey) => {
      const fragment = executeRoomLifecycle(
        catalog,
        inputWithoutProducer({
          origin: createOccurrenceAddress(
            createBiomeAddress('Surface', 'P'),
            createOccurrenceId('p-entrance-lifecycle'),
          ),
          lifecycleProfileKey: 'RewardlessCombatRoom',
          encounterEnvelopeKey: 'SingleEncounter',
          encounterPhases: phases('SingleEncounter', [encounterKey]),
        }),
      );
      expect(fragment.blockedAt).toBeUndefined();
      expect(fragment.events.some((event) => event.kind === 'encounterDepthAdvanced')).toBe(false);
      const endEffects = fragment.events.filter(
        (event) => event.kind === 'encounterEndEffectsApplied',
      );
      if (encounterKey === 'Empty') {
        expect(endEffects).toHaveLength(0);
      } else {
        expect(endEffects).toMatchObject([{ phaseKey: 'Encounter' }]);
        expect(endEffects[0]!.sequence).toBeGreaterThan(
          fragment.events.find((event) => event.kind === 'encounterCompleted')!.sequence,
        );
        expect(endEffects[0]!.sequence).toBeLessThan(
          fragment.events.find((event) => event.kind === 'roomExited')!.sequence,
        );
      }
    },
  );

  it('derives end effects from each resolved phase rather than P depth or sequence position', () => {
    const normalP = executeRoomLifecycle(
      catalog,
      input({
        lifecycleProfileKey: 'PCombatRoom',
        encounterEnvelopeKey: 'PEncounter',
        encounterPhases: phases('PEncounter', ['GeneratedP_PreCombat', 'GeneratedP']),
      }),
    ).events;
    const heraclesP = executeRoomLifecycle(
      catalog,
      input({
        lifecycleProfileKey: 'PCombatRoom',
        encounterEnvelopeKey: 'PEncounter',
        encounterPhases: phases('PEncounter', ['HeraclesCombatP']),
      }),
    ).events;

    expect(
      normalP
        .filter((event) => event.kind === 'encounterEndEffectsApplied')
        .map((event) => event.phaseKey),
    ).toEqual(['Combat']);
    expect(
      heraclesP
        .filter((event) => event.kind === 'encounterEndEffectsApplied')
        .map((event) => event.phaseKey),
    ).toEqual(['Intro']);
  });

  it('ignores a retained ranked stale row while executing the active producer action', () => {
    const stale = {
      kind: 'interactIncomingReward' as const,
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'self' as const,
    };
    const active = {
      kind: 'interactIncomingReward' as const,
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'source' as const,
    };
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        roomActionRoster: actionRoster(
          origin,
          [stale, active],
          [
            {
              reference: active,
              participation: 'required',
              placement: { kind: 'afterCombat' as const },
              dependencies: [],
            },
          ],
        ),
      }),
    );

    expect(fragment.blockedAt).toBeUndefined();
    expect(fragment.events).toContainEqual(
      expect.objectContaining({
        kind: 'producerRoleAdvanced',
        role: 'source',
        lifecyclePoint: 'roomRewardPickup',
      }),
    );
  });

  it('stops at a later-window row ranked before a required action of an earlier window', () => {
    const reward = {
      kind: 'interactIncomingReward' as const,
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'source' as const,
    };
    const purchase = {
      kind: 'purchaseStygianWellOffer' as const,
      generationKey: 'initial:secondLeft' as const,
    };
    const collect = { kind: 'collectRequiredReward' as const };
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        roomActionRoster: actionRoster(
          origin,
          [reward, purchase, collect],
          [
            {
              reference: reward,
              participation: 'required',
              placement: { kind: 'afterCombat' as const },
              dependencies: [],
            },
            {
              reference: purchase,
              participation: 'optional',
              placement: { kind: 'afterDoorsOpen' as const },
              dependencies: [],
            },
            {
              reference: collect,
              participation: 'required',
              placement: { kind: 'afterCombat' as const },
              dependencies: [],
            },
          ],
        ),
      }),
    );

    // The required pickup's deadline passes before the purchase's window opens:
    // the purchase is not reached, so nothing is bought.
    expect(fragment.blockedAt?.actionKey).toBe(roomActionKey(purchase));
    expect(fragment.events.some((event) => event.kind === 'wellPurchase')).toBe(false);
    expect(fragment.events.some((event) => event.kind === 'producerRoleAdvanced')).toBe(true);
    // The reward settles with its producer point's events; the walk stops at the
    // purchase, which emits nothing, past every event.
    const rewardReached = fragment.reachedActions[0]!;
    expect(fragment.events[rewardReached.sequence - 1]?.kind).toBe('producerPointReached');
    expect(fragment.events[rewardReached.through! - 1]?.kind).toBe('producerRoleAdvanced');
    expect(fragment.reachedActions).toEqual([
      {
        actionKey: roomActionKey(reward),
        sequence: rewardReached.sequence,
        through: rewardReached.through,
      },
      { actionKey: roomActionKey(purchase), sequence: fragment.events.length + 1 },
    ]);
    expect(fragment.events.find((event) => event.kind === 'encounterCompleted')).toMatchObject({
      endEffects: 'applied',
    });
  });

  it.each([
    ['unplaced', [] as const],
    ['placed after the delivery', ['delivery', 'reward'] as const],
  ])(
    'holds a waiting encounter’s end effects for its reward, before the delivery they spawn (%s)',
    (_, placed) => {
      const reward = {
        kind: 'interactIncomingReward' as const,
        producerPoint: 'roomRewardPickup',
        acquisitionRole: 'source' as const,
      };
      const delivery = Object.freeze({
        kind: 'interactAcquisitionEntry' as const,
        siteKey: 'hermesShrineDelivery',
        entryKey: hermesShrineDeliveryEntryKey(origin, 'initial:first'),
        encounterPhaseKey: 'Encounter',
      });
      const roster = actionRoster(
        origin,
        placed.length === 0
          ? [delivery]
          : placed.map((key) => (key === 'reward' ? reward : delivery)),
        [
          {
            reference: reward,
            participation: 'required',
            placement: { kind: 'afterCombat' as const },
            dependencies: [],
          },
          {
            reference: delivery,
            participation: 'required',
            placement: { kind: 'afterEncounterEnd' as const, phaseKey: 'Encounter' },
            dependencies: [],
          },
        ],
        'StandardRewardRoom',
        ['Encounter'],
        { Encounter: catalog.encounterDefinitions.byKey.HeraclesCombatO!.script },
      );
      // Heracles' script waits for the room to be ready before its encounter ends
      // (`WaitForNextEncounterReady`): the reward is due there, before the delivery spawns.
      const rewardRow = roster.rows.find((row) => row.key === roomActionKey(reward));
      expect(rewardRow?.bounds.deadline).toEqual({ kind: 'encounterEnd', phaseKey: 'Encounter' });
      const fragment = executeRoomLifecycle(
        catalog,
        input({
          encounterPhases: phases('SingleEncounter', ['HeraclesCombatO']),
          roomActionRoster: roster,
        }),
      );

      expect(
        fragment.events.some(
          (event) =>
            event.kind === 'acquisitionPointReached' && event.entryKey === delivery.entryKey,
        ),
      ).toBe(false);
      expect(fragment.events.some((event) => event.kind === 'encounterEndEffectsApplied')).toBe(
        false,
      );
      if (placed.length === 0) {
        expect(fragment.blockedAt?.actionKey).toBe(roomActionKey(reward));
        expect(fragment.blockedDeadline).toEqual({ kind: 'encounterEnd', phaseKey: 'Encounter' });
      } else {
        // The delivery spawns at the end effects, which pass the reward's deadline.
        expect(roster.issues).toContainEqual(
          expect.objectContaining({
            kind: 'pastDeadline',
            reference: reward,
            precedingAction: delivery,
          }),
        );
      }
    },
  );

  it('takes the reward before an earlier fight’s unplaced delivery, which is due only as the doors open', () => {
    const reward = {
      kind: 'interactIncomingReward' as const,
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'source' as const,
    };
    const delivery = Object.freeze({
      kind: 'interactAcquisitionEntry' as const,
      siteKey: 'hermesShrineDelivery',
      entryKey: hermesShrineDeliveryEntryKey(origin, 'initial:first'),
      encounterPhaseKey: 'Intro',
    });
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        lifecycleProfileKey: 'PCombatRoom',
        encounterEnvelopeKey: 'PEncounter',
        encounterPhases: phases('PEncounter', ['GeneratedP_PreCombat', 'GeneratedP']),
        roomActionRoster: actionRoster(
          origin,
          [reward],
          [
            {
              reference: delivery,
              participation: 'required',
              placement: { kind: 'afterEncounterEnd' as const, phaseKey: 'Intro' },
              dependencies: [],
            },
            {
              reference: reward,
              participation: 'required',
              placement: { kind: 'afterCombat' as const },
              dependencies: [],
            },
          ],
          'PCombatRoom',
          ['Intro', 'Combat'],
        ),
      }),
    );

    expect(fragment.reachedActions.map((action) => action.actionKey)).toContain(
      roomActionKey(reward),
    );
    expect(fragment.blockedAt?.actionKey).toBe(roomActionKey(delivery));
    expect(fragment.blockedDeadline).toEqual({ kind: 'doorsOpened' });
  });

  it("keeps an earlier same-window row's own events apart from the pickup it precedes", () => {
    const fountain = { kind: 'useFountain' as const };
    const reward = {
      kind: 'interactIncomingReward' as const,
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'source' as const,
    };
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        roomActionRoster: actionRoster(
          origin,
          [fountain, reward],
          [
            {
              reference: fountain,
              participation: 'optional',
              placement: { kind: 'afterCombat' as const },
              dependencies: [],
            },
            {
              reference: reward,
              participation: 'required',
              placement: { kind: 'afterCombat' as const },
              dependencies: [],
            },
          ],
        ),
      }),
    );

    expect(fragment.blockedAt).toBeUndefined();
    const reached = new Map(fragment.reachedActions.map((action) => [action.actionKey, action]));
    const used = reached.get(roomActionKey(fountain))!;
    const pickup = reached.get(roomActionKey(reward))!;
    // The fountain spans its own use; the pickup only its producer point's events.
    expect(fragment.events[used.sequence - 1]?.kind).toBe('fountainUsed');
    expect(used.through).toBe(used.sequence);
    expect(fragment.events[pickup.sequence - 1]?.kind).toBe('producerPointReached');
    expect(fragment.events[pickup.through! - 1]?.kind).toBe('producerRoleAdvanced');
    expect(pickup.sequence).toBeGreaterThan(used.through!);
  });

  it('advances the standard producer role before outgoing generation and commit effects', () => {
    const fragment = executeRoomLifecycle(catalog, input());

    expect(fragment.events.map((event) => event.kind)).toEqual([
      'roomPrepared',
      'encounterRecorded',
      'roomEntered',
      'producerPointReached',
      'encounterStarted',
      'encounterDepthAdvanced',
      'encounterCompleted',
      'encounterEndEffectsApplied',
      'producerPointReached',
      'producerPointReached',
      'producerRoleAdvanced',
      'doorsOpened',
      'outgoingGenerationCheckpoint',
      'roomCommitted',
      'roomCountersAdvanced',
      'roomExited',
    ]);
    expect(fragment.events[10]).toMatchObject({
      kind: 'producerRoleAdvanced',
      rewardType: 'Boon',
      role: 'source',
      lifecyclePoint: 'roomRewardPickup',
    });
    expect(fragment.events[14]).toMatchObject({ kind: 'roomCountersAdvanced' });
    expect(fragment.events.map((event) => event.sequence)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
    expect(fragment.events.every((event) => event.origin === origin)).toBe(true);
    expect(Object.isFrozen(fragment)).toBe(true);
    expect(Object.isFrozen(fragment.events)).toBe(true);
    expect(fragment.events.every(Object.isFrozen)).toBe(true);
  });

  it('composes Devotion role timing from the producer lifecycle declaration', () => {
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        producer: {
          lifecycleProfileKey: 'RoomReward',
          offer: {
            rewardType: 'Devotion',
            payload: {
              kind: 'DevotionPair',
              gods: ['ApolloUpgrade', 'ZeusUpgrade'] as const,
            },
          },
        },
      }),
    );
    const roles = fragment.events.filter((event) => event.kind === 'producerRoleAdvanced');

    // With no gate taking one god, the point before combat advances both entry roles.
    expect(roles).toEqual([
      expect.objectContaining({ role: 'lootA', lifecyclePoint: 'beforeCombat' }),
      expect.objectContaining({ role: 'lootB', lifecyclePoint: 'beforeCombat' }),
      expect.objectContaining({ role: 'remainingGod', lifecyclePoint: 'afterCombat' }),
    ]);
    expect(fragment.events.indexOf(roles[1]!)).toBeLessThan(
      fragment.events.findIndex((event) => event.kind === 'encounterStarted'),
    );
    expect(fragment.events.indexOf(roles[2]!)).toBeGreaterThan(
      fragment.events.findIndex((event) => event.kind === 'encounterCompleted'),
    );
    expect(fragment.events.indexOf(roles[2]!)).toBeLessThan(
      fragment.events.findIndex((event) => event.kind === 'outgoingGenerationCheckpoint'),
    );
  });

  it.each([
    ['Underworld', 'F', 'OpeningGeneratedF'],
    ['Surface', 'N', 'OpeningGeneratedN'],
  ] as const)(
    'acquires the %s %s opening reward before its delayed counting encounter',
    (routeKey, biomeKey, encounterKey) => {
      const openingOrigin = createOccurrenceAddress(
        createBiomeAddress(routeKey, biomeKey),
        createOccurrenceId(`${biomeKey.toLowerCase()}-opening-lifecycle-fixture`),
      );
      const pickup = {
        kind: 'interactIncomingReward' as const,
        producerPoint: 'roomRewardPickup',
        acquisitionRole: 'self',
      };
      const roster = actionRoster(
        openingOrigin,
        [pickup],
        [
          {
            reference: pickup,
            participation: 'required',
            placement: { kind: 'beforeCombat' as const },
            dependencies: [],
          },
        ],
        'OpeningRewardRoom',
      );
      // Using the pickup starts the fight.
      const eventGraph = Object.freeze({
        ...roster.eventGraph,
        events: roster.eventGraph.events.map((event) =>
          event.kind === 'encounterStarted'
            ? Object.freeze({ ...event, trigger: { kind: 'action' as const, action: pickup } })
            : event,
        ),
      });
      const fragment = executeRoomLifecycle(
        catalog,
        input({
          origin: openingOrigin,
          lifecycleProfileKey: 'OpeningRewardRoom',
          encounterEnvelopeKey: 'SingleEncounter',
          encounterPhases: phases('SingleEncounter', [encounterKey]),
          roomActionRoster: Object.freeze({ ...roster, eventGraph }),
        }),
      );

      expect(fragment.events.map((event) => event.kind)).toEqual([
        'roomPrepared',
        'encounterRecorded',
        'roomEntered',
        'producerPointReached',
        'producerRoleAdvanced',
        'encounterStarted',
        'encounterDepthAdvanced',
        'encounterCompleted',
        'encounterEndEffectsApplied',
        'doorsOpened',
        'outgoingGenerationCheckpoint',
        'roomCommitted',
        'roomCountersAdvanced',
        'roomExited',
      ]);
      expect(fragment.events[4]).toMatchObject({
        kind: 'producerRoleAdvanced',
        lifecyclePoint: 'roomRewardPickup',
      });
    },
  );

  it('executes Ephyra Soul Pylon timing between room entry and outgoing generation', () => {
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        origin: createOccurrenceAddress(
          createBiomeAddress('Surface', 'N'),
          createOccurrenceId('n-lifecycle-fixture'),
        ),
        lifecycleProfileKey: 'EphyraMainRoom',
        encounterEnvelopeKey: 'SingleEncounter',
        encounterPhases: phases('SingleEncounter', ['GeneratedN']),
        requiredObjects: [
          {
            key: 'SoulPylon',
            spawnTiming: 'roomEntry',
            completionRequirement: 'destroyBeforeExit',
          },
        ],
      }),
    );

    expect(fragment.events.map((event) => event.kind)).toEqual([
      'roomPrepared',
      'encounterRecorded',
      'roomEntered',
      'requiredObjectSpawned',
      'producerPointReached',
      'encounterStarted',
      'encounterDepthAdvanced',
      'encounterCompleted',
      'encounterEndEffectsApplied',
      'requiredObjectCompleted',
      'producerPointReached',
      'producerPointReached',
      'producerRoleAdvanced',
      'doorsOpened',
      'outgoingGenerationCheckpoint',
      'roomCommitted',
      'roomCountersAdvanced',
      'roomExited',
    ]);
    expect(fragment.events[3]).toMatchObject({
      kind: 'requiredObjectSpawned',
      objectKey: 'SoulPylon',
      completionRequirement: 'destroyBeforeExit',
    });
    expect(fragment.events[9]).toMatchObject({
      kind: 'requiredObjectCompleted',
      objectKey: 'SoulPylon',
    });
  });

  it('starts and completes the Shop encounter, then keeps outgoing generation before purchases', () => {
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        lifecycleProfileKey: 'WorldShopRoom',
        encounterEnvelopeKey: 'SingleEncounter',
        encounterPhases: phases('SingleEncounter', ['Shop']),
        producer: { lifecycleProfileKey: 'RoomReward', offer: { rewardType: 'Shop' } },
      }),
    );

    expect(fragment.events.map((event) => event.kind)).toEqual([
      'roomPrepared',
      'encounterRecorded',
      'offerPointMaterialized',
      'roomEntered',
      'encounterStarted',
      'encounterCompleted',
      'doorsOpened',
      'outgoingGenerationCheckpoint',
      'roomCommitted',
      'roomCountersAdvanced',
      'roomExited',
    ]);
    expect(fragment.events[2]).toMatchObject({ offerPoint: 'shopInventory' });
    // A Shop counts no depth and has no end effects (`StartEncounter`, RoomLogic.lua).
    expect(fragment.events[5]).toMatchObject({ kind: 'encounterCompleted', endEffects: 'none' });
  });

  it('blocks before Wheel 2 when the required Wheel 1 pickup is unranked', () => {
    const shipOrigin = createOccurrenceAddress(
      createBiomeAddress('Surface', 'O'),
      createOccurrenceId('o-unranked-wheel-lifecycle'),
    );
    const choose1 = { kind: 'chooseRewardWheel' as const, wheelKey: 'wheel1' };
    const pickup1 = { kind: 'interactWheelReward' as const, wheelKey: 'wheel1' };
    const choose2 = { kind: 'chooseRewardWheel' as const, wheelKey: 'wheel2' };
    const pickup2 = { kind: 'interactWheelReward' as const, wheelKey: 'wheel2' };
    const roster = actionRoster(
      shipOrigin,
      [choose1, choose2, pickup2],
      [
        {
          reference: choose1,
          participation: 'required',
          placement: { kind: 'beforeWheelPhase' as const, wheelKey: 'wheel1' },
          dependencies: [],
        },
        {
          reference: pickup1,
          participation: 'required',
          placement: { kind: 'afterWheelPhase' as const, wheelKey: 'wheel1' },
          dependencies: [{ action: choose1 }],
        },
        {
          reference: choose2,
          participation: 'required',
          placement: { kind: 'beforeWheelPhase' as const, wheelKey: 'wheel2' },
          dependencies: [],
        },
        {
          reference: pickup2,
          participation: 'required',
          placement: { kind: 'afterWheelPhase' as const, wheelKey: 'wheel2' },
          dependencies: [{ action: choose2 }],
        },
      ],
    );
    const fragment = executeRoomLifecycle(
      catalog,
      inputWithoutProducer({
        origin: shipOrigin,
        lifecycleProfileKey: 'ShipCombatRoom',
        encounterEnvelopeKey: 'ShipEncounter',
        encounterPhases: phases('ShipEncounter', [
          'GeneratedO_Intro01',
          'GeneratedO',
          'GeneratedO',
        ]),
        offerPointRewardStores: { wheel1: 'MetaProgress', wheel2: 'RunProgress' },
        roomActionRoster: roster,
      }),
    );

    expect(fragment.blockedAt?.actionKey).toBe(roomActionKey(pickup1));
    // A wheel phase's end effects wait for its post-combat actions.
    expect(
      fragment.events.flatMap((event) =>
        event.kind === 'encounterCompleted' ? [[event.phaseKey, event.endEffects]] : [],
      ),
    ).toEqual([
      ['Intro', 'deferred'],
      ['Combat1', 'deferred'],
    ]);
    expect(
      fragment.events
        .filter((event) => event.kind === 'offerPointMaterialized')
        .map((event) => (event.kind === 'offerPointMaterialized' ? event.offerPoint : '')),
    ).toEqual(['wheel1']);
    expect(
      fragment.events.some(
        (event) => event.kind === 'encounterStarted' && event.phaseKey === 'Combat2',
      ),
    ).toBe(false);
  });

  it('requires a same-phase Fields cage before its NPC contact and never lets contact complete combat', () => {
    const fieldsOrigin = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'H'),
      createOccurrenceId('h-cage-contact-lifecycle'),
    );
    const complete = { kind: 'completeFieldsCage' as const, phaseKey: 'Cage01' };
    const contact = { kind: 'interactEncounter' as const, phaseKey: 'Cage01' };
    const contributions = [
      {
        reference: complete,
        participation: 'required' as const,
        placement: { kind: 'fields' as const },
        dependencies: [],
      },
      {
        reference: contact,
        participation: 'required' as const,
        placement: { kind: 'fields' as const, phaseKey: 'Cage01' },
        dependencies: [{ action: complete }],
      },
    ];
    const invalid = executeRoomLifecycle(
      catalog,
      inputWithoutProducer({
        origin: fieldsOrigin,
        lifecycleProfileKey: 'FieldsCombatRoom',
        encounterEnvelopeKey: 'FieldsEncounter',
        encounterPhases: phases('FieldsEncounter', ['GeneratedH_Passive', 'GeneratedH']),
        roomActionRoster: actionRoster(fieldsOrigin, [contact, complete], contributions),
      }),
    );
    expect(invalid.blockedAt?.actionKey).toBe(roomActionKey(contact));
    expect(
      invalid.events.some(
        (event) => event.kind === 'encounterStarted' && event.phaseKey === 'Cage01',
      ),
    ).toBe(false);

    const valid = executeRoomLifecycle(
      catalog,
      inputWithoutProducer({
        origin: fieldsOrigin,
        lifecycleProfileKey: 'FieldsCombatRoom',
        encounterEnvelopeKey: 'FieldsEncounter',
        encounterPhases: phases('FieldsEncounter', ['GeneratedH_Passive', 'GeneratedH']),
        roomActionRoster: actionRoster(fieldsOrigin, [complete, contact], contributions),
      }),
    );
    const completionIndex = valid.events.findIndex(
      (event) => event.kind === 'encounterCompleted' && event.phaseKey === 'Cage01',
    );
    const contactIndex = valid.events.findIndex(
      (event) => event.kind === 'encounterInteractionReached' && event.phaseKey === 'Cage01',
    );
    expect(
      valid.events.some(
        (event) =>
          (event.kind === 'encounterStarted' || event.kind === 'encounterCompleted') &&
          event.phaseKey === 'Passive',
      ),
    ).toBe(false);
    expect(
      valid.events.some(
        (event) => event.kind === 'encounterRecorded' && event.phaseKey === 'Passive',
      ),
    ).toBe(true);
    expect(completionIndex).toBeGreaterThanOrEqual(0);
    expect(contactIndex).toBeGreaterThan(completionIndex);
  });

  it('records entered-store provenance as a commit-time effect', () => {
    const fragment = executeRoomLifecycle(
      catalog,
      input({ enteredRewardStoreKey: 'MetaProgress' }),
    );
    const store = fragment.events.find((event) => event.kind === 'enteredRewardStoreRecorded');

    expect(store).toMatchObject({
      kind: 'enteredRewardStoreRecorded',
      storeKey: 'MetaProgress',
    });
    expect(fragment.events.indexOf(store!)).toBeGreaterThan(
      fragment.events.findIndex((event) => event.kind === 'roomCountersAdvanced'),
    );
    expect(fragment.events.indexOf(store!)).toBeLessThan(
      fragment.events.findIndex((event) => event.kind === 'roomExited'),
    );
  });

  it('omits encounter-depth facts for non-counting terminal and completion encounters', () => {
    const terminalReward = executeRoomLifecycle(
      catalog,
      input({
        lifecycleProfileKey: 'PrebossFreeRewardRoom',
        encounterEnvelopeKey: 'SingleEncounter',
        encounterPhases: phases('SingleEncounter', ['Shop']),
      }),
    );
    expect(terminalReward.events.map((event) => event.kind)).not.toContain(
      'encounterDepthAdvanced',
    );
    expect(terminalReward.events.find((event) => event.kind === 'encounterStarted')).toMatchObject({
      phaseKey: 'Encounter',
      phaseKind: 'nonCombat',
      encounterKey: 'Shop',
    });
    expect(
      eventKinds(
        inputWithoutProducer({
          lifecycleProfileKey: 'BossRoom',
          encounterEnvelopeKey: 'SingleEncounter',
          encounterPhases: phases('SingleEncounter', ['BossHecate01']),
        }),
      ),
    ).not.toContain('encounterDepthAdvanced');
    expect(
      eventKinds(
        inputWithoutProducer({
          lifecycleProfileKey: 'PostBossRoom',
          encounterEnvelopeKey: 'SingleEncounter',
          encounterPhases: phases('SingleEncounter', ['Empty']),
        }),
      ),
    ).not.toContain('encounterDepthAdvanced');
  });

  it('records story completion without applying encounter-end effects', () => {
    const fragment = executeRoomLifecycle(
      catalog,
      input({
        lifecycleProfileKey: 'StoryPickupRoom',
        encounterEnvelopeKey: 'SingleEncounter',
        encounterPhases: phases('SingleEncounter', ['Story_Arachne_01']),
        producer: {
          lifecycleProfileKey: 'RoomReward',
          offer: { rewardType: 'Story' },
        },
      }),
    );

    expect(fragment.events).toContainEqual(
      expect.objectContaining({
        kind: 'encounterCompleted',
        phaseKey: 'Encounter',
      }),
    );
    expect(fragment.events.map((event) => event.kind)).not.toContain('encounterEndEffectsApplied');
  });

  it('omits outgoing generation from terminal profiles and remains deterministic', () => {
    const executionInput = input({
      lifecycleProfileKey: 'PrebossShopRoom',
      encounterEnvelopeKey: 'SingleEncounter',
      encounterPhases: phases('SingleEncounter', ['Shop']),
      producer: { lifecycleProfileKey: 'RoomReward', offer: { rewardType: 'Shop' } },
    });
    const first = executeRoomLifecycle(catalog, executionInput);
    const second = executeRoomLifecycle(catalog, executionInput);

    expect(first).toEqual(second);
    expect(first.events.map((event) => event.kind)).not.toContain('outgoingGenerationCheckpoint');
  });

  it.each([
    ['EphyraSideRoom', 'GeneratedF'],
    ['PrebossFreeRewardRoom', 'Shop'],
  ] as const)(
    'keeps a roster-enabled %s on its declaration-owned terminal lifecycle',
    (lifecycleProfileKey, encounterKey) => {
      const pickup = Object.freeze({
        kind: 'interactIncomingReward' as const,
        producerPoint: 'roomRewardPickup',
        acquisitionRole: 'source',
      });
      const fragment = executeRoomLifecycle(
        catalog,
        input({
          lifecycleProfileKey,
          encounterEnvelopeKey: 'SingleEncounter',
          encounterPhases: phases('SingleEncounter', [encounterKey]),
          roomActionRoster: actionRoster(
            origin,
            [pickup],
            [
              {
                reference: pickup,
                participation: 'required',
                placement: { kind: 'afterCombat' as const },
                dependencies: [],
              },
            ],
            lifecycleProfileKey,
            lifecycleProfileKey === 'PrebossFreeRewardRoom' ? [] : undefined,
          ),
        }),
      );

      expect(fragment.events.map((event) => event.kind)).not.toContain(
        'outgoingGenerationCheckpoint',
      );
      expect(fragment.events.map((event) => event.kind)).toContain('roomCommitted');
      expect(fragment.events.at(-1)?.kind).toBe('roomExited');
    },
  );

  it('runs a reward room without its producer points when its reward has no pickup', () => {
    const kinds = executeRoomLifecycle(catalog, inputWithoutProducer()).events.map(
      (event) => event.kind,
    );
    expect(kinds).not.toContain('producerPointReached');
    expect(kinds).toContain('outgoingGenerationCheckpoint');
  });

  it('fails unknown and incompatible execution references at the executor boundary', () => {
    const cases: readonly [RoomLifecycleExecutionInput, string][] = [
      [input({ lifecycleProfileKey: 'Missing' }), 'unknown room lifecycle profile Missing'],
      [input({ encounterEnvelopeKey: 'Missing' }), 'unknown encounter envelope Missing'],
      [
        input({ encounterEnvelopeKey: 'EmptyEncounter', encounterPhases: [] }),
        'EmptyEncounter is incompatible with StandardRewardRoom',
      ],
      [input({ enteredRewardStoreKey: 'Missing' }), 'unknown entered reward store Missing'],
      [
        input({
          lifecycleProfileKey: 'EphyraMainRoom',
          encounterEnvelopeKey: 'SingleEncounter',
          encounterPhases: phases('SingleEncounter', ['GeneratedN']),
        }),
        'EphyraMainRoom required-object operations do not match lifecycle input',
      ],
      [
        input({
          lifecycleProfileKey: 'BossRoom',
          encounterEnvelopeKey: 'SingleEncounter',
          encounterPhases: phases('SingleEncounter', ['BossHecate01']),
        }),
        'BossRoom does not accept a producer',
      ],
      [
        input({
          producer: {
            lifecycleProfileKey: 'Missing',
            offer: { rewardType: 'Boon' },
          },
        }),
        'Missing is incompatible with StandardRewardRoom',
      ],
      [
        input({
          producer: {
            lifecycleProfileKey: 'RoomReward',
            offer: { rewardType: 'Missing' },
          },
        }),
        'Missing is unsupported by RoomReward',
      ],
    ];

    for (const [executionInput, message] of cases) {
      expect(() => executeRoomLifecycle(catalog, executionInput)).toThrowError(
        new LifecycleExecutionContractError(message),
      );
    }
  });

  it('starts each door’s fight right after its press, wherever the press stands', () => {
    const presses = (['exit2', 'exit3'] as const).map((exitKey) =>
      Object.freeze({ kind: 'unlockExit' as const, exitKey }),
    );
    const definition = catalog.encounterDefinitions.byKey.GeneratedG_ExtraDoor!;
    const walk = (order: readonly Extract<RoomActionReference, { kind: 'unlockExit' }>[]) => {
      const roster = actionRoster(
        origin,
        order,
        presses.map((reference) => ({
          reference,
          participation: 'optional' as const,
          placement: { kind: 'afterDoorsOpen' as const },
          dependencies: [],
        })),
        'RewardlessCombatRoom',
      );
      const pressFights = order.map((press) =>
        Object.freeze({
          phaseKey: `unlockExit:${press.exitKey}`,
          script: definition.script,
          envelopeKey: 'unlockExit',
          encounterKey: definition.key,
          press,
          standsAt: Object.freeze({ kind: 'doorsOpened' as const }),
          completes: true,
        }),
      );
      const eventGraph: RoomEventGraph = Object.freeze({
        ...roster.eventGraph,
        pressFights,
        events: Object.freeze([
          ...roster.eventGraph.events,
          ...pressFights.flatMap((fight) => [
            Object.freeze({
              kind: 'encounterBegun' as const,
              key: `encounterBegun:${fight.phaseKey}`,
              phaseKey: fight.phaseKey,
              trigger: Object.freeze({ kind: 'action' as const, action: fight.press }),
              markers: 'merged' as const,
            }),
            Object.freeze({
              kind: 'encounterStarted' as const,
              key: `encounterStarted:${fight.phaseKey}`,
              phaseKey: fight.phaseKey,
              trigger: Object.freeze({ kind: 'automatic' as const }),
            }),
            Object.freeze({
              kind: 'encounterEnd' as const,
              key: `encounterEnd:${fight.phaseKey}`,
              phaseKey: fight.phaseKey,
              trigger: Object.freeze({ kind: 'automatic' as const }),
            }),
          ]),
        ]),
      });
      return executeRoomLifecycle(
        catalog,
        inputWithoutProducer({
          lifecycleProfileKey: 'RewardlessCombatRoom',
          roomActionRoster: Object.freeze({ ...roster, eventGraph }),
        }),
      ).events.flatMap((event) =>
        event.kind === 'exitUnlocked'
          ? [`press ${event.exitKey}`]
          : 'phaseKey' in event && event.phaseKey.startsWith('unlockExit:')
            ? [`${event.kind} ${event.phaseKey}`]
            : [],
      );
    };
    const fight = (exitKey: string) => [
      `press ${exitKey}`,
      `encounterStarted unlockExit:${exitKey}`,
      `encounterDepthAdvanced unlockExit:${exitKey}`,
      `encounterCompleted unlockExit:${exitKey}`,
    ];

    expect(walk(presses)).toEqual([...fight('exit2'), ...fight('exit3')]);
    expect(walk([...presses].reverse())).toEqual([...fight('exit3'), ...fight('exit2')]);
  });
});
