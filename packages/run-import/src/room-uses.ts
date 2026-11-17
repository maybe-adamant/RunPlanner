import {
  createBiomeAddress,
  type RoomOccurrence,
  acquisitionSourceIsParticipating,
  authoredAcquisitionSources,
  type AcquisitionRoleAddress,
  type AuthoredAcquisitionSource,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import { pickupUseName, type ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import { acquisitionConversionCandidateForProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import type { RunImportContext } from './import';
import type { RunRecordRoom } from './run-record/model';

/** A room's authored acquisitions the plan collects unconverted, Sea Star duplicates included. */
export function collectedSources(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
): readonly AuthoredAcquisitionSource[] {
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  // A converted pickup is no longer its own object.
  return authoredAcquisitionSources(biome, occurrence).filter(
    (source) =>
      source.reward.dispositionByAcquisitionRole[source.acquisition.acquisitionRole]?.kind ===
        'normal' && acquisitionSourceIsParticipating(occurrence, source),
  );
}

/**
 * The object a pickup is used as: the pickup its reward was realized as (a
 * forfeited boon's Red Onion), else the one its offer names for the role.
 */
export function pickupUseNameOf(
  context: RunImportContext,
  acquisition: AcquisitionRoleAddress | undefined,
  offer: ResolvedRewardOffer | undefined,
): string | undefined {
  const realized =
    acquisition === undefined
      ? undefined
      : acquisitionConversionCandidateForProjectEvaluationAssembly(context.assembly(), acquisition)
          ?.realizedAcquisition;
  if (realized !== undefined) return realized.acquisition.gameName;
  return offer === undefined
    ? undefined
    : pickupUseName(context.catalog.rewards, offer, acquisition?.acquisitionRole);
}

/**
 * A room's recorded uses the plan's collected pickups leave, by object name,
 * challenge switches' own presses excluded. Each collected pickup explains one
 * use of its object; a consumable's Sea Star duplicate is the same object used
 * again, and a duplicated loot a fresh object, so either explains one more.
 */
export function usesLeftByPlan(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
): Map<string, number> {
  const room = context.record.rooms[roomIndex]!;
  const left = new Map(
    Object.entries(room.uses).filter(([name]) => !isChallengeSwitch(context.catalog, name)),
  );
  for (const source of collectedSources(context, biomeKey, occurrence)) {
    const name = pickupUseNameOf(context, source.acquisition, source.reward.offer);
    const count = name === undefined ? undefined : left.get(name);
    if (count !== undefined) left.set(name!, count - 1);
  }
  return left;
}

/**
 * A room's recorded uses the plan's collected pickups do not explain, by
 * object name. Generated pickups and Sea Star duplicates both draw on this one
 * count. Until the import authors a used switch, its possible claim pickups
 * take only what the plan's pickups leave.
 */
export function unexplainedRoomUses(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
): Map<string, number> {
  const unexplained = usesLeftByPlan(context, biomeKey, occurrence, roomIndex);
  if (occurrence.challengeSwitch !== undefined) return unexplained;
  for (const [name, count] of challengeSwitchPickups(
    context.catalog,
    context.record.rooms[roomIndex]!,
  )) {
    const left = unexplained.get(name);
    if (left !== undefined && left > 0) unexplained.set(name, Math.max(0, left - count));
  }
  return unexplained;
}

/** Whether a recorded use is a challenge switch press: its name is the switch's obstacle variant. */
export const isChallengeSwitch = (catalog: Catalog, name: string): boolean =>
  catalog.challengeSwitches.variants.byKey[name] !== undefined;

/**
 * The pickups a room's pressed challenge switch can claim, at most one each
 * (`HandleChallengeLoot`, EventLogic.lua): its consumable reward, or a Perfect
 * Clear's hit reward, and the bonus Nectar. A Time switch gushes gold, no
 * object. Each is the native object its reward type names.
 */
export function challengeSwitchPickups(
  catalog: Catalog,
  room: RunRecordRoom,
): ReadonlyMap<string, number> {
  const pickups = new Map<string, number>();
  const add = (name: string) => pickups.set(name, (pickups.get(name) ?? 0) + 1);
  const switches = catalog.challengeSwitches;
  for (const name of Object.keys(room.uses)) {
    const variant = switches.variants.byKey[name];
    const kind = variant === undefined ? undefined : switches.kinds.byKey[variant.switchKind];
    if (variant === undefined || kind === undefined) continue;
    if (!kind.goldReward) add(variant.rewardType);
    if (kind.hitRewardType !== undefined) add(kind.hitRewardType);
    add(switches.bonusReward.rewardType);
  }
  return pickups;
}
