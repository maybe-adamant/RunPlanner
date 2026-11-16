import {
  stygianWellGenerationItemKey,
  createBiomeAddress,
  createOccurrenceAddress,
  roomActionKey,
  type AuthoredRewardState,
  type BiomeAddress,
  type RoomActionReference,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import { roomActionAddress } from './actions';
import type { RunImportContext } from './import';
import { deliveredCageReward, deliveredIncomingReward } from './occurrences';
import { fountainRarityRise } from './vocabulary';

const OPTION_INDEX = { option1: 0, option2: 1, option3: 2 } as const;

/** The traits a reward grants when picked: each trait offer's pick and each level-up's target. */
function rewardTraits(
  reward: AuthoredRewardState | null | undefined,
  role?: string,
): {
  readonly gained: readonly string[];
  readonly upgraded: readonly string[];
} {
  if (reward === null || reward === undefined) return { gained: [], upgraded: [] };
  const ofRole = <T>(entries: Readonly<Record<string, T>>): T[] =>
    Object.entries(entries).flatMap(([key, value]) =>
      role === undefined || key === role ? [value] : [],
    );
  const gained = ofRole(reward.traitOffersByAcquisitionRole).flatMap((offer) => {
    if (offer === null) return [];
    if (offer.kind === 'chaos')
      return [offer.curseOptions[OPTION_INDEX[offer.selectedOptionKey]]!.curseKey];
    if (offer.kind !== 'traits') return [];
    const picked = offer.options[OPTION_INDEX[offer.selectedOptionKey]]?.traitKey;
    return picked === undefined ? [] : [picked];
  });
  const upgraded = ofRole(reward.levelResolutionsByAcquisitionRole ?? {}).flatMap((resolution) => {
    const target =
      resolution.kind === 'choice' ? resolution.selectedTraitKey : resolution.targetTraitKey;
    return target === null ? [] : [target];
  });
  return { gained, upgraded };
}

/** The traits one room action grants, read from the authored payload it settles. */
function actionTraits(
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  reference: RoomActionReference,
): { readonly gained: readonly string[]; readonly upgraded: readonly string[] } {
  const state = occurrence.state;
  switch (reference.kind) {
    case 'interactIncomingReward':
      return rewardTraits(deliveredIncomingReward(biome, occurrence), reference.acquisitionRole);
    case 'collectRequiredReward':
      return rewardTraits(deliveredIncomingReward(biome, occurrence));
    case 'interactLocalReward':
      return state.kind === 'fieldsCombat'
        ? rewardTraits(
            reference.groupKey === 'cages'
              ? deliveredCageReward(biome, occurrence, reference.slotKey)
              : state.optionalRewards[reference.slotKey],
          )
        : rewardTraits(undefined);
    case 'interactShopOffer':
      return state.kind === 'shop'
        ? rewardTraits(state.shop?.offers[reference.offerKey]?.reward)
        : rewardTraits(undefined);
    case 'interactInfernalContractPedestal':
      return rewardTraits(occurrence.infernalContractPedestal?.reward);
    case 'interactWheelReward': {
      const wheel = state.kind === 'shipCombat' ? state.wheels[reference.wheelKey] : undefined;
      return rewardTraits(wheel?.offers[`offer${wheel.pickedOfferIndex}`]);
    }
    case 'purchaseStygianWellOffer': {
      const item = stygianWellGenerationItemKey(occurrence, reference.generationKey);
      return { gained: item === undefined || item === null ? [] : [item], upgraded: [] };
    }
    case 'interactKeepsakeRack': {
      const key = occurrence.keepsakeRack?.keepsakeKey;
      return { gained: key === undefined || key === null ? [] : [key], upgraded: [] };
    }
    case 'purchaseHermesShrineOffer': {
      // A rushed purchase is delivered in the room; only a delayed one is pending.
      const rushed = occurrence.roomActions.order.some(
        (candidate) =>
          candidate.kind === 'rushHermesShrineOffer' &&
          candidate.generationKey === reference.generationKey,
      );
      return { gained: rushed ? [] : ['StorePendingDeliveryItem'], upgraded: [] };
    }
    case 'interactEncounter': {
      const offers = occurrence.encounters.traitOffersByPhase?.[reference.phaseKey] ?? {};
      return {
        gained: Object.values(offers).flatMap((offer) =>
          offer?.kind === 'traits'
            ? [offer.options[OPTION_INDEX[offer.selectedOptionKey]]!.traitKey]
            : [],
        ),
        upgraded: [],
      };
    }
    default:
      return { gained: [], upgraded: [] };
  }
}

/**
 * Orders each recorded room's trait-granting actions by the world time the
 * save stamped on their traits, keeping every other action at its native
 * position. A room whose order still rests on the native schedule is reported.
 */
export function importRoomActionOrders(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const original of biome.topology?.occurrences ?? []) {
      const ordered = orderRoomActions(context, biome.biomeKey, original.occurrenceId);
      if (ordered === undefined || ordered.timed) continue;
      context.note({
        area: 'roomActionOrder',
        reason: 'assumption',
        address: createOccurrenceAddress(
          createBiomeAddress(project.route.routeKey, biome.biomeKey),
          original.occurrenceId,
        ),
        record: { roomIndex: ordered.roomIndex, visit: 0 },
      });
    }
}

/**
 * Orders one recorded occurrence's trait-granting actions by their stamped
 * world times; `timed` when every action is timed and the order applied.
 * Undefined for an occurrence the record never visits or with one action.
 */
export function orderRoomActions(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
): { readonly roomIndex: number; readonly timed: boolean } | undefined {
  const current = () =>
    context
      .assembly()
      .project.route.biomes.find((entry) => entry.biomeKey === biomeKey)
      ?.topology?.occurrences.find((entry) => entry.occurrenceId === occurrenceId);
  const original = current();
  const visits = context.occurrences.visitsOf(occurrenceId);
  if (original === undefined || visits.length === 0 || original.roomActions.order.length < 2)
    return undefined;
  const timed = timedActions(
    context,
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    original,
    visits,
  );
  const order = original.roomActions.order;
  const timedPositions = order.flatMap((reference, index) =>
    timed.has(roomActionKey(reference)) ? [index] : [],
  );
  const sorted = timedPositions
    .map((index) => order[index]!)
    .sort((left, right) => timed.get(roomActionKey(left))! - timed.get(roomActionKey(right))!);
  const target = [...order];
  timedPositions.forEach((position, index) => (target[position] = sorted[index]!));
  const reordered = context.transaction(() =>
    target.every((reference, toIndex) => {
      const from = current()?.roomActions.order.findIndex(
        (entry) => roomActionKey(entry) === roomActionKey(reference),
      );
      if (from === undefined || from < 0) return false;
      return (
        from === toIndex ||
        context.apply({
          kind: 'MoveRoomAction',
          action: roomActionAddress(context, biomeKey, occurrenceId, reference),
          toIndex,
        })
      );
    }),
  );
  // Actions without a trait to time keep the native schedule between the timed ones.
  return { roomIndex: visits[0]!, timed: reordered && timed.size === order.length };
}

/** Each action's earliest stamped trait time across the occurrence's record visits. */
function timedActions(
  context: RunImportContext,
  biome: BiomeAddress,
  occurrence: RoomOccurrence,
  visits: readonly number[],
): Map<string, number> {
  const gained = visits.flatMap((index) => context.record.rooms[index]!.traits.acquired);
  const upgraded = visits.flatMap((index) => context.record.rooms[index]!.traits.upgraded);
  const claimed = new Set<object>();
  const times = new Map<string, number>();
  for (const reference of occurrence.roomActions.order) {
    const traits = actionTraits(biome, occurrence, reference);
    const stamps = [
      ...traits.gained.map((name) =>
        gained.find((entry) => entry.name === name && !claimed.has(entry)),
      ),
      ...traits.upgraded.map((name) =>
        upgraded.find((entry) => entry.name === name && !claimed.has(entry)),
      ),
    ];
    if (stamps.length === 0 || stamps.some((stamp) => stamp?.worldTime === undefined)) continue;
    for (const stamp of stamps) claimed.add(stamp!);
    times.set(roomActionKey(reference), Math.min(...stamps.map((stamp) => stamp!.worldTime!)));
  }
  // A fountain grants nothing itself; with the Phial it raises a boon's rarity.
  const fountain = occurrence.roomActions.order.find(
    (reference) => reference.kind === 'useFountain',
  );
  const rise = visits
    .map((index) => fountainRarityRise(context.catalog, context.record.rooms[index]!))
    .find((upgrade) => upgrade !== undefined);
  if (fountain !== undefined && rise?.worldTime !== undefined && !claimed.has(rise))
    times.set(roomActionKey(fountain), rise.worldTime);
  return times;
}
