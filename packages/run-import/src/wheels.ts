import {
  createBiomeAddress,
  createRewardWheelAddress,
  type ProjectCommand,
  type RewardWheelOfferAddress,
  type RewardWheelState,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import { offerGod } from '@run-planner/engine/reward-kernel';
import type {
  CountedRewardDomainQuery,
  EvaluatedCountedRewardDomain,
  SemanticFinding,
} from '@run-planner/engine/simulation';
import type { RunRecordRoom } from './run-record/model';
import { authorAcceptedAnswer } from './open-questions';
import type { RunImportContext } from './import';
import { authoredOccurrence } from './occurrences';

const record = (roomIndex: number) => ({ roomIndex, visit: 0 });

/** A ship's wheels in setup order: the record lists one per encounter that rolled a wheel. */
const wheelKey = (index: number) => `wheel${index + 1}`;

function shipVisit(
  context: RunImportContext,
  occurrenceId: string,
): { readonly roomIndex: number; readonly room: RunRecordRoom } | undefined {
  for (const { index: roomIndex, room } of context.visitRooms(occurrenceId))
    if (room.wheels !== undefined) return { roomIndex, room };
  return undefined;
}

/** How many offers a wheel showed and which it picked: Left is the first roll, Right the second. */
export interface WheelReading {
  readonly offers: 1 | 2;
  readonly picked: 1 | 2;
}

const SINGLE: WheelReading = { offers: 1, picked: 1 };
const LEFT: WheelReading = { offers: 2, picked: 1 };
const RIGHT: WheelReading = { offers: 2, picked: 2 };

/**
 * Every reading of a room's wheels in setup order that its use record allows,
 * when the record leaves some wheel's offers or side open: the single, Left and
 * Right uses are spread over the wheels in every way, the earlier wheels taking
 * single then Left uses first, a canonical reading the room search checks
 * against every other. Undefined when each wheel is recorded, or no reading
 * spends the uses.
 */
export function wheelReadings(
  room: RunRecordRoom,
): readonly (readonly WheelReading[])[] | undefined {
  const wheels = room.wheels ?? [];
  if (wheels.every((wheel) => wheel.offers === 1 || wheel.side !== undefined)) return undefined;
  const allowed = wheels.map((wheel) =>
    wheel.offers === 1
      ? [SINGLE]
      : wheel.side === 'left'
        ? [LEFT]
        : wheel.side === 'right'
          ? [RIGHT]
          : wheel.offers === 2
            ? [LEFT, RIGHT]
            : [SINGLE, LEFT, RIGHT],
  );
  const readings: (readonly WheelReading[])[] = [];
  const extend = (prefix: readonly WheelReading[], single: number, left: number, right: number) => {
    if (prefix.length === wheels.length) {
      if (single === 0 && left === 0 && right === 0) readings.push(prefix);
      return;
    }
    for (const reading of allowed[prefix.length]!)
      if (reading === SINGLE && single > 0) extend([...prefix, reading], single - 1, left, right);
      else if (reading === LEFT && left > 0) extend([...prefix, reading], single, left - 1, right);
      else if (reading === RIGHT && right > 0)
        extend([...prefix, reading], single, left, right - 1);
  };
  extend(
    [],
    room.uses['ShipsSteeringWheel'] ?? 0,
    room.uses['ShipsSteeringWheelLeft'] ?? 0,
    room.uses['ShipsSteeringWheelRight'] ?? 0,
  );
  return readings.length === 0 ? undefined : readings;
}

/**
 * Each recorded wheel's store, offer count and picked side, authored once its
 * ship is entered; what the record leaves open keeps the default and is reported.
 */
export function importWheels(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      const used = `wheels:${occurrence.occurrenceId}`;
      if (
        occurrence.state.kind !== 'shipCombat' ||
        context.used.has(used) ||
        !context.pending(occurrence.occurrenceId)
      )
        continue;
      const visit = shipVisit(context, occurrence.occurrenceId);
      if (visit === undefined) continue;
      context.used.add(used);
      importShipWheels(context, biome.biomeKey, occurrence, visit.room, visit.roomIndex);
    }
}

function importShipWheels(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  room: RunRecordRoom,
  roomIndex: number,
): void {
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  // A reading the record leaves open is the canonical one, settled by the room search.
  const canonical = wheelReadings(room)?.[0];
  for (const [index, recorded] of (room.wheels ?? []).entries()) {
    const wheel = createRewardWheelAddress(biome, occurrence.occurrenceId, wheelKey(index));
    const state = (): RewardWheelState | undefined => {
      const current = authoredOccurrence(
        context.assembly().project,
        biomeKey,
        occurrence.occurrenceId,
      );
      return current?.state.kind === 'shipCombat'
        ? current.state.wheels[wheel.wheelKey]
        : undefined;
    };
    if (state() === undefined) {
      context.note({ area: 'wheel', reason: 'refused', address: wheel, record: record(roomIndex) });
      continue;
    }
    const offers = recorded.offers ?? canonical?.[index]?.offers;
    const picked =
      recorded.offers === 1 || recorded.side === 'left'
        ? 1
        : recorded.side === 'right'
          ? 2
          : canonical?.[index]?.picked;
    // Each step reads the wheel the previous left: a one-offer count already picks its offer.
    const steps: readonly ((current: RewardWheelState) => ProjectCommand | undefined)[] = [
      (current) =>
        current.storeKey === recorded.store
          ? undefined
          : { kind: 'ReplaceRewardWheelStore', wheel, storeKey: recorded.store },
      (current) =>
        offers === undefined || current.offerCount === offers
          ? undefined
          : { kind: 'ReplaceRewardWheelOfferCount', wheel, offerCount: offers },
      (current) =>
        picked === undefined || current.pickedOfferIndex === picked
          ? undefined
          : { kind: 'ReplaceRewardWheelPicked', wheel, pickedOfferIndex: picked },
    ];
    for (const next of steps) {
      const step = next(state()!);
      if (step !== undefined && !context.applyValid(step))
        context.note({
          area: 'wheel',
          reason: 'refused',
          address: wheel,
          applied: step,
          record: record(roomIndex),
        });
    }
    // Neither the save nor the use record shows the wheel's offers or side.
    if (offers === undefined || picked === undefined)
      context.note({
        area: 'wheel',
        reason: 'notInRecord',
        address: wheel,
        record: record(roomIndex),
      });
  }
}

/**
 * A wheel offer from the record: the picked one is the setup's pick; a god
 * the save never names is the one its room names, else the one the room's
 * next entry save accepts, else it stays open. The other offer of a two-offer
 * wheel is not saved: the room search branches on its engine domain.
 */
export function answerWheels(context: RunImportContext, reason: SemanticFinding): boolean {
  const offer = reason.origin;
  if (offer.kind !== 'rewardWheelOffer' || reason.code !== 'rewardMissing') return false;
  const visit = shipVisit(context, offer.occurrenceId);
  const index = Number(/^wheel(\d+)$/.exec(offer.wheelKey)?.[1]) - 1;
  const recorded = visit?.room.wheels?.[index];
  const state = (() => {
    const current = authoredOccurrence(
      context.assembly().project,
      offer.biomeKey,
      offer.occurrenceId,
    );
    return current?.state.kind === 'shipCombat' ? current.state.wheels[offer.wheelKey] : undefined;
  })();
  if (visit === undefined || recorded === undefined || state === undefined) return false;
  const offerIndex = Number(/^offer(\d+)$/.exec(offer.offerKey)?.[1]);
  if (offerIndex !== state.pickedOfferIndex) return false;
  const { type, lootName } = recorded.picked;
  const named = (source: string) =>
    (visit.room.uses[source] ?? 0) > 0 ||
    visit.room.traitScreens.some((screen) => screen.giver === source);
  const values = legalValues(
    wheelOfferDomain(context, offer, {
      rewardTypes: [type],
      ...(lootName === undefined ? {} : { source: lootName }),
    }),
  ).sort(
    (left, right) =>
      Number(offerGod(right) !== undefined && named(offerGod(right)!)) -
      Number(offerGod(left) !== undefined && named(offerGod(left)!)),
  );
  const commands = values.map((value): ProjectCommand => ({
    kind: 'ReplaceRewardWheelOffer',
    offer,
    value,
  }));
  // A boon's god is the saved one, else the one god the room's screens or uses name.
  const namedGods = values.filter((value) => {
    const god = offerGod(value);
    return god !== undefined && named(god);
  });
  const godOpen = lootName === undefined && values.some((value) => offerGod(value) !== undefined);
  if (!godOpen || namedGods.length === 1) {
    if ((godOpen ? [commands[0]!] : commands).some((command) => context.applyValid(command)))
      return true;
    context.refuse();
    return false;
  }
  // Otherwise each god is judged at the room's next entry save.
  const answer = authorAcceptedAnswer(
    context,
    visit.roomIndex,
    commands.map((command) => [command]),
    { area: 'wheel', address: offer },
  );
  if (answer === undefined) return false;
  context.note({
    area: 'wheel',
    reason: 'notInRecord',
    address: offer,
    applied: answer.commands[0]!,
    ...(answer.alternatives.length === 0 ? {} : { alternatives: answer.alternatives }),
    record: record(visit.roomIndex),
  });
  return true;
}

/** The engine's judged domain of a wheel offer, narrowed before anything is judged. */
function wheelOfferDomain(
  context: RunImportContext,
  offer: RewardWheelOfferAddress,
  narrowing: Omit<CountedRewardDomainQuery, 'kind' | 'owner'>,
): EvaluatedCountedRewardDomain['result'] | undefined {
  const evaluation = context.candidates().evaluate({
    kind: 'countedRewardDomain',
    owner: offer,
    ...narrowing,
  });
  return evaluation.kind === 'countedRewardDomain' ? evaluation.result : undefined;
}

const legalValues = (domain: EvaluatedCountedRewardDomain['result'] | undefined) =>
  (domain?.candidates ?? []).filter(({ legal }) => legal).map(({ value }) => value);
