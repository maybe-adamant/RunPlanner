import type { Catalog } from '../../catalog-schema';
import { resolveAcquisitionRole } from '../../reward-kernel/history';
import type { ResolvedRewardOffer } from '../../reward-kernel/model';
import type { BiomeAddress } from '../addresses';
import type { BiomeTopology, RoomActionReference, RoomOccurrence } from '../model';
import { roomIncomingRewardOffer } from './state';

/** The reward's pair-member roles in pair order (a Trial's `lootA`, `lootB`); empty for any other reward. */
export function pairMemberRoles(
  catalog: Catalog,
  offer: ResolvedRewardOffer | undefined,
): readonly string[] {
  if (offer === undefined) return [];
  const roles = catalog.rewards.rewardTypes.byKey[offer.rewardType]?.acquisitionRoles.values ?? [];
  return roles.flatMap((role) => (role.resolution.kind === 'pairMember' ? [role.key] : []));
}

/**
 * The pair-member role a room takes: the first of its incoming reward's
 * member pickups placed on its Timeline. The game destroys the other
 * member's loot as the taken one starts the fight, so a later row for it
 * takes nothing. Undefined while neither is placed.
 */
export function takenPairRole(
  catalog: Catalog,
  offer: ResolvedRewardOffer | undefined,
  order: readonly RoomActionReference[],
): string | undefined {
  const members = pairMemberRoles(catalog, offer);
  if (members.length === 0) return undefined;
  for (const reference of order)
    if (reference.kind === 'interactIncomingReward' && members.includes(reference.acquisitionRole))
      return reference.acquisitionRole;
  return undefined;
}

/** One side of a Trial as its room plays it: the role that takes the god, and the god. */
export interface TrialSide {
  readonly acquisitionRole: string;
  readonly god: string;
}

/**
 * Which of a Trial's gods its room's Timeline chooses and which it spurns:
 * the chosen god is the one its entry pickup takes, the spurned god the one
 * the after-combat pickup then holds. Derived from the Timeline, never
 * stored; undefined until an entry pickup is placed, or for any other reward.
 */
export interface TrialPick {
  readonly chosen: TrialSide;
  readonly spurned: TrialSide;
}

/** The Trial pick of an occurrence's incoming reward, as its Timeline stands. */
export function occurrenceTrialPick(
  catalog: Catalog,
  biome: BiomeAddress,
  topology: Pick<BiomeTopology, 'decisions' | 'occurrences'>,
  occurrence: RoomOccurrence,
): TrialPick | undefined {
  return trialPick(
    catalog,
    roomIncomingRewardOffer(biome, topology, occurrence),
    occurrence.roomActions.order,
  );
}

/** The Trial pick an offer's room takes by its order; see {@link TrialPick}. */
export function trialPick(
  catalog: Catalog,
  offer: ResolvedRewardOffer | undefined,
  order: readonly RoomActionReference[],
): TrialPick | undefined {
  const taken = takenPairRole(catalog, offer, order);
  if (offer === undefined || taken === undefined) return undefined;
  const remainder = catalog.rewards.rewardTypes.byKey[
    offer.rewardType
  ]?.acquisitionRoles.values.find((role) => role.resolution.kind === 'pairRemainder');
  if (remainder === undefined) return undefined;
  const god = (role: string) =>
    resolveAcquisitionRole(catalog.rewards, offer, role, 'roomRewardPickup', taken).acquisition
      .gameName;
  return Object.freeze({
    chosen: Object.freeze({ acquisitionRole: taken, god: god(taken) }),
    spurned: Object.freeze({ acquisitionRole: remainder.key, god: god(remainder.key) }),
  });
}
