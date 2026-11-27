import { executionHubRerolls } from './rerolls';
import { semanticAddressKey } from '../../authored-project/addresses';
import type {
  CanonicalBatch,
  CanonicalHubDecision,
  CanonicalLocalVisitRoom,
} from '../../simulation/materialization';
import type {
  ExecutionHubDepartureConformance,
  ExecutionHubFountainUse,
  ExecutionOverview,
} from '../model';
import { ExecutionCompilerError as CompilerError } from '../assembler-errors';
import { executionReward } from './overview';
import type { HubDepartureRunState } from '../../simulation/rewards/model';
import { snapshotTraitInventory } from '../../simulation/rewards/run-state-conformance';
import type { Catalog } from '../../catalog-schema';
import { assembleRunStateDiagnostic } from './diagnostics';
import { assembleExecutionHubGuide } from './room-guide';

function reference(room: {
  readonly occurrenceId: string;
  readonly origin: { readonly biomeKey: string };
  readonly gameName: string;
}) {
  return Object.freeze({
    id: room.occurrenceId,
    biomeKey: room.origin.biomeKey,
    gameName: room.gameName,
  });
}

export function hubOverview(
  catalog: Catalog,
  hub: CanonicalHubDecision | undefined,
  hubExit: CanonicalBatch | undefined,
  departures: readonly HubDepartureRunState[],
): ExecutionOverview['hub'] | undefined {
  if (hub === undefined) return undefined;
  // A plan that ends inside the Hub stay has no handoff and leaves after no last visit.
  const final = hubExit?.targets[0]?.room;
  if (hubExit !== undefined && (hubExit.targets.length !== 1 || final === undefined))
    throw new CompilerError(
      'executionCoverageMissing',
      `${hub.room.gameName} lacks its final handoff`,
    );
  const fountain = hub.fountain === undefined ? undefined : hubFountainUse(hub);
  if (final !== undefined && fountain === undefined)
    throw new CompilerError('executionCoverageMissing', `${hub.room.gameName} lacks fountain use`);
  const rerolls = executionHubRerolls(hub);
  return Object.freeze({
    room: Object.freeze({ gameName: hub.room.gameName }),
    slots: Object.freeze(
      hub.board.targets.map((target) => {
        const reward = executionReward(target.room, 'generated');
        if (reward === undefined)
          throw new CompilerError(
            'executionCoverageMissing',
            `${target.room.gameName} Hub target lacks reward`,
          );
        return Object.freeze({
          slotKey: target.hubSlotKey,
          physicalDoorId: target.physicalDoorId,
          room: reference(target.room),
          reward,
        });
      }),
    ),
    ...(final === undefined ? {} : { finalHandoff: reference(final) }),
    // A complete canonical Hub holds exactly its declaration's required visits.
    requiredVisitCount: hub.visits.length,
    ...(fountain === undefined ? {} : { fountain }),
    departures: hubDepartures(catalog, hub, departures, final !== undefined),
    ...(rerolls === undefined ? {} : { rerolls }),
    guide: assembleExecutionHubGuide(catalog, hub),
  });
}

function hubDepartures(
  catalog: Catalog,
  hub: CanonicalHubDecision,
  departures: readonly HubDepartureRunState[],
  handedOff: boolean,
): readonly ExecutionHubDepartureConformance[] {
  const owned = departures.filter(
    (departure) => semanticAddressKey(departure.hub) === semanticAddressKey(hub.origin),
  );
  if (
    owned.length !== hub.visits.length + (handedOff ? 1 : 0) ||
    owned.some((departure, index) => departure.precedingVisitCount !== index)
  )
    throw new CompilerError(
      'executionCoverageMissing',
      `${hub.room.gameName} lacks one Run State per Hub departure`,
    );
  return Object.freeze(
    owned.map((departure) =>
      Object.freeze({
        precedingVisitCount: departure.precedingVisitCount,
        facts: Object.freeze([Object.freeze({ kind: 'traitInventory' as const })]),
        traits: Object.freeze({
          equipped: Object.freeze(
            snapshotTraitInventory(departure.departure).map((trait) => Object.freeze({ ...trait })),
          ),
        }),
        beforeRoomExit: assembleRunStateDiagnostic(catalog, departure.departure),
      }),
    ),
  );
}

function hubFountainUse(hub: CanonicalHubDecision): ExecutionHubFountainUse {
  const fountain = hub.fountain;
  if (fountain === undefined)
    throw new CompilerError('executionCoverageMissing', `${hub.room.gameName} lacks fountain use`);
  return Object.freeze({
    kind: 'fountainUse',
    owner: semanticAddressKey(fountain.origin),
    interactionKey: 'fountain',
    precedingVisitCount: fountain.precedingVisitCount,
    ...(fountain.fountainRarityResult === undefined
      ? {}
      : { aromaticPhialTarget: fountain.fountainRarityResult.targetTraitKey }),
  });
}

export function localSlotsOverview(
  localSlots: readonly CanonicalLocalVisitRoom[] | undefined,
): ExecutionOverview['localSlots'] | undefined {
  if (localSlots === undefined) return undefined;
  return Object.freeze(
    localSlots.map((slot) => {
      const generated = slot.localVisit.generation === 'generated';
      const reward = generated ? executionReward(slot) : undefined;
      if (generated && reward === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `${slot.gameName} side room lacks reward`,
        );
      return Object.freeze({
        slotKey: slot.localVisit.slotKey,
        physicalDoorId: slot.localVisit.physicalDoorId,
        generation: slot.localVisit.generation,
        ...(generated ? { room: reference(slot), reward: reward! } : {}),
      });
    }),
  );
}

export function hubBySource(
  hubs: readonly CanonicalHubDecision[],
): ReadonlyMap<string, CanonicalHubDecision> {
  return new Map(hubs.map((hub) => [semanticAddressKey(hub.source.origin), hub] as const));
}

export function hubExitByRoom(
  hubs: readonly CanonicalHubDecision[],
  batches: readonly CanonicalBatch[],
): ReadonlyMap<string, CanonicalBatch> {
  const result = new Map<string, CanonicalBatch>();
  for (const hub of hubs) {
    const batch = batches.find(
      (candidate) =>
        semanticAddressKey(candidate.parent.origin) === semanticAddressKey(hub.room.origin),
    );
    if (batch !== undefined) result.set(semanticAddressKey(hub.source.origin), batch);
  }
  return result;
}
