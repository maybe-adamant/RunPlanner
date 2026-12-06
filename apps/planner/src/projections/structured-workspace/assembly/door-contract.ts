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
  /** The physical door's catalog type; absent where the catalog models no door. */
  exitType: string | undefined,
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
    ...(exitType === undefined ? {} : { exitType }),
    ...(preview === undefined ? {} : { preview }),
    room,
  });
}

/** The one door a room is left through when no batch decides it: its catalog type and preview. */
export interface WorkspaceSingleExitDoor {
  readonly exitType: string;
  /** Absent while the destination room is unknown or not modelled by the catalog. */
  readonly preview?: DoorPreview;
}

/**
 * The one door a room is left through when no batch decides it: a fixed link,
 * a biome exit, a way into or back to the Hub, or a hidden return door. Absent
 * only where the catalog does not model that door (a Dream Postboss leaves
 * without one).
 */
export function singleExitDoor(
  catalog: Catalog,
  input: {
    readonly routeKey: string;
    readonly sourceGameName: string;
    /** Absent while the destination is not known: the door alone. */
    readonly destinationGameName: string | undefined;
    readonly rewardsHidden: boolean;
  },
): WorkspaceSingleExitDoor | undefined {
  const door = routeRoomDeclaration(
    requireWorkspaceRoom(catalog, input.sourceGameName),
    input.routeKey,
  ).exits.find((exit) => exit.index === 1);
  if (door === undefined) return undefined;
  const destinationGameName = input.destinationGameName;
  if (destinationGameName === undefined || catalog.rooms.byKey[destinationGameName] === undefined)
    return Object.freeze({ exitType: door.type });
  return Object.freeze({
    exitType: door.type,
    preview: resolveDoorPreview(catalog, { ...input, destinationGameName, door }),
  });
}

/** A map exit door's catalog type, by its map id. */
export function mapExitDoorType(
  catalog: Catalog,
  roomGameName: string,
  physicalDoorId: number,
): string | undefined {
  return requireWorkspaceRoom(catalog, roomGameName).mapPoints?.exitDoors.find(
    (door) => door.id === physicalDoorId,
  )?.obstacleName;
}
