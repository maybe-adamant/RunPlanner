import { routeRoomDeclaration } from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  resolveDoorPreview,
  type DoorPreview,
  type ForfeitOnions,
} from '@run-planner/engine/simulation';
import type { WorkspaceRoomSummary } from '../contract';
import type { WorkspaceDoorContract } from '../contracts/structure';
import { requireWorkspaceRoom } from './catalog-room';

/** Builds the one immutable door handoff consumed by cards and rail summaries. */
export function projectWorkspaceDoorContract(
  room: WorkspaceRoomSummary,
  declaredPreview: 'hidden' | 'visible',
  preview: DoorPreview | undefined,
  /** Marks each reward the door shows that Forfeit would take; absent where none reaches it. */
  onions?: ForfeitOnions,
): WorkspaceDoorContract {
  const onion = (reward: WorkspaceRoomSummary['offerRewardRewards'][number]) => {
    const owner = reward.control?.owner.address;
    return (
      onions !== undefined &&
      owner !== undefined &&
      (owner.kind === 'incomingReward' || owner.kind === 'localReward') &&
      onions.reward(owner)
    );
  };
  const rewards = room.offerRewardRewards.some(onion)
    ? Object.freeze(
        room.offerRewardRewards.map((reward) =>
          onion(reward) ? Object.freeze({ ...reward, onion: true as const }) : reward,
        ),
      )
    : room.offerRewardRewards;
  return Object.freeze({
    offerRewardSurface: Object.freeze({
      visibility: declaredPreview,
      // A hidden physical door keeps only authorable controls in the exposed
      // surface. Fixed summaries remain part of the room product but are not
      // authoring targets when the game does not reveal that door.
      rewards:
        declaredPreview === 'hidden'
          ? rewards.filter((reward) => reward.control !== undefined)
          : rewards,
    }),
    ...(preview === undefined ? {} : { preview }),
    room,
  });
}

/**
 * The engine's preview of the one door a room is left through when no batch
 * decides it: a fixed link, a biome exit, a way into or back to the Hub, or a
 * hidden return door. Absent only where the catalog does not model that door
 * (a Dream Postboss leaves without one) or its room.
 */
export function singleExitDoorPreview(
  catalog: Catalog,
  input: {
    readonly routeKey: string;
    readonly sourceGameName: string;
    readonly destinationGameName: string;
    readonly rewardsHidden: boolean;
  },
): DoorPreview | undefined {
  const door = routeRoomDeclaration(
    requireWorkspaceRoom(catalog, input.sourceGameName),
    input.routeKey,
  ).exits.find((exit) => exit.index === 1);
  if (door === undefined || catalog.rooms.byKey[input.destinationGameName] === undefined)
    return undefined;
  return resolveDoorPreview(catalog, { ...input, door });
}
