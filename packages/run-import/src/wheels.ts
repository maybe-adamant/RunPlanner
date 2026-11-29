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
  for (const roomIndex of context.occurrences.visitsOf(occurrenceId)) {
    const room = context.wholeRecord.rooms[roomIndex]!;
    if (room.wheels !== undefined) return { roomIndex, room };
  }
  return undefined;
}

/**
 * Each wheel's picked offer: Left is the first roll, Right the second. When a
 * room's two-offer wheels used both sides, the record does not say which took
 * which; the first wheels in setup order take the Left uses, a canonical split
 * the room search checks against every other.
 */
function pickedIndices(room: RunRecordRoom): readonly (number | undefined)[] {
  const left = mixedLeftUses(room);
  return (room.wheels ?? []).map((wheel, index) =>
    wheel.offers === 1 || wheel.side === 'left'
      ? 1
      : wheel.side === 'right'
        ? 2
        : left === undefined
          ? undefined
          : index < left
            ? 1
            : 2,
  );
}

/** The Left uses of a room whose two-offer wheels used both sides; undefined otherwise. */
export function mixedLeftUses(room: RunRecordRoom): number | undefined {
  const wheels = room.wheels ?? [];
  const left = room.uses['ShipsSteeringWheelLeft'] ?? 0;
  const right = room.uses['ShipsSteeringWheelRight'] ?? 0;
  return left > 0 &&
    right > 0 &&
    left + right === wheels.length &&
    wheels.every((wheel) => wheel.offers === 2 && wheel.side === undefined)
    ? left
    : undefined;
}

/**
 * Every way to give `left` of `count` wheels in setup order the Left pick, as
 * picked offer indices, the canonical split (Left picks first) first.
 */
export function sideSplits(count: number, left: number): readonly (readonly number[])[] {
  const splits: (readonly number[])[] = [];
  const extend = (prefix: readonly number[], lefts: number) => {
    if (prefix.length === count) {
      if (lefts === 0) splits.push(prefix);
      return;
    }
    if (lefts > 0) extend([...prefix, 1], lefts - 1);
    if (count - prefix.length > lefts) extend([...prefix, 2], lefts);
  };
  extend([], left);
  return splits;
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
  const picks = pickedIndices(room);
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
    const picked = picks[index];
    // Each step reads the wheel the previous left: a one-offer count already picks its offer.
    const steps: readonly ((current: RewardWheelState) => ProjectCommand | undefined)[] = [
      (current) =>
        current.storeKey === recorded.store
          ? undefined
          : { kind: 'ReplaceRewardWheelStore', wheel, storeKey: recorded.store },
      (current) =>
        recorded.offers === undefined || current.offerCount === recorded.offers
          ? undefined
          : { kind: 'ReplaceRewardWheelOfferCount', wheel, offerCount: recorded.offers },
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
    // Neither the save nor the use record shows which of two offers was taken;
    // a split of mixed sides is settled by the room search instead.
    if (recorded.offers === undefined || picked === undefined)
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
