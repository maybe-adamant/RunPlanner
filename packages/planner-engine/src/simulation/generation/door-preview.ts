import type {
  Catalog,
  DoorPreviewArrow,
  ExitBehavior,
  ExitDoorPreview,
  RoomDeclaration,
} from '../../catalog-schema';
import { routeRoomDeclaration } from '../../authored-project/route-profile';
import { requiredRewardDropKey } from '../materialization/rooms/required-reward';
import type { RunStateSnapshot } from '../rewards/run-state';

/**
 * What one door shows as its reward preview, resolved in the order of the
 * game's `CreateDoorRewardPreview`. Where the game draws nothing or covers a
 * reward, the value keeps what the plan knows and marks `hiddenInGame`.
 * Presentation only: it never decides which rewards are asked or which
 * findings fire.
 */
export type DoorPreview =
  | {
      /** The destination's rewards: its door reward, Fields cages or Devotion pair. */
      readonly kind: 'rewards';
      readonly hiddenInGame: boolean;
      /**
       * The reward the destination forces on every door into it, a Boss's drop
       * (native `ForcedReward`), which no offer carries.
       */
      readonly forcedRewardType?: string;
      /** A held curse draws the Chaos mark over it. */
      readonly enshrouded?: true;
    }
  | {
      /** No reward and no door arrow: the game's Story mark. */
      readonly kind: 'story';
      readonly hiddenInGame: boolean;
      readonly enshrouded?: true;
    }
  | {
      /** A Clockwork goal door's countdown. */
      readonly kind: 'countdown';
      readonly remaining: number;
      readonly hiddenInGame: boolean;
    }
  | {
      readonly kind: 'arrow';
      readonly direction: DoorPreviewArrow;
      readonly hiddenInGame: boolean;
      readonly enshrouded?: true;
    }
  | {
      /** The game draws nothing the plan could show: the destination room stands in. */
      readonly kind: 'standIn';
      readonly hiddenInGame: true;
    };

export interface DoorPreviewInput {
  readonly routeKey: string;
  /** The room the door stands in. */
  readonly sourceGameName: string;
  readonly door: {
    readonly preview: ExitDoorPreview;
    /** Absent for a Hub board or side-room door, which the player selects. */
    readonly behavior?: ExitBehavior;
  };
  readonly destinationGameName: string;
  /** Goals left on a Clockwork goal door; absent for every other door. */
  readonly clockworkGoalsRemaining?: number;
  /** A held curse hides door rewards as the doors open. */
  readonly rewardsHidden: boolean;
}

export class DoorPreviewContractError extends Error {
  override readonly name = 'DoorPreviewContractError';
}

type DoorReward = 'none' | 'fixed' | 'drawn';

/** Whether the door's creation draws the destination's reward, or the room fixes or lacks one. */
function doorReward(destination: RoomDeclaration): DoorReward {
  // ChooseRoomReward returns a room's ForcedReward before any store draw.
  if (destination.requiredReward !== undefined) return 'fixed';
  const binding = destination.offerRewardBinding;
  if (binding.kind === 'localRewardGroup') return 'drawn';
  const reward = destination.incomingReward;
  if (binding.kind === 'none') return reward.kind === 'shop' ? 'fixed' : 'none';
  if (reward.kind === 'countedChoice') return 'drawn';
  return reward.kind === 'none' ? 'none' : 'fixed';
}

function requireRoom(catalog: Catalog, gameName: string): RoomDeclaration {
  const room = catalog.rooms.byKey[gameName];
  if (room === undefined) throw new DoorPreviewContractError(`unknown room ${gameName}`);
  return room;
}

function arrow(direction: DoorPreviewArrow): DoorPreview {
  return Object.freeze({ kind: 'arrow', direction, hiddenInGame: false });
}

function hiddenInGame(preview: DoorPreview): DoorPreview {
  if (preview.kind === 'standIn') return preview;
  const { enshrouded: _enshrouded, ...shown } = preview as DoorPreview & { enshrouded?: true };
  void _enshrouded;
  return Object.freeze({ ...shown, hiddenInGame: true }) as DoorPreview;
}

/** The override, arrow, Chaos-mark and reward steps, with the door drawing its preview. */
function drawnPreview(
  catalog: Catalog,
  input: DoorPreviewInput,
  destination: RoomDeclaration,
  reward: DoorReward,
  rewardsHidden: boolean,
): DoorPreview {
  if (input.clockworkGoalsRemaining !== undefined)
    return Object.freeze({
      kind: 'countdown',
      remaining: input.clockworkGoalsRemaining,
      hiddenInGame: false,
    });
  if (destination.doorPreview?.arrow !== undefined) return arrow(destination.doorPreview.arrow);
  const defaultArrow = input.door.preview.defaultArrow;
  const forcedRewardType = requiredRewardDropKey(catalog, destination, input.routeKey);
  const preview: DoorPreview =
    reward !== 'none'
      ? Object.freeze({
          kind: 'rewards',
          hiddenInGame: false,
          ...(forcedRewardType === undefined ? {} : { forcedRewardType }),
        })
      : defaultArrow === undefined
        ? Object.freeze({ kind: 'story', hiddenInGame: false })
        : arrow(defaultArrow);
  return rewardsHidden
    ? (Object.freeze({ ...preview, hiddenInGame: true, enshrouded: true }) as DoorPreview)
    : preview;
}

/** One door's preview from its catalog facts, its destination and the state its doors opened in. */
export function resolveDoorPreview(catalog: Catalog, input: DoorPreviewInput): DoorPreview {
  const source = requireRoom(catalog, input.sourceGameName);
  const destination = routeRoomDeclaration(
    requireRoom(catalog, input.destinationGameName),
    input.routeKey,
  );
  const reward = doorReward(destination);
  if (input.door.preview.hiddenInGame || destination.doorPreview?.hiddenInGame === true) {
    // The game draws nothing; only a reward this door's creation drew is news.
    return input.door.behavior?.kind !== 'automaticHostContinuation' && reward === 'drawn'
      ? hiddenInGame(drawnPreview(catalog, input, destination, reward, false))
      : Object.freeze({ kind: 'standIn', hiddenInGame: true });
  }
  const preview = drawnPreview(catalog, input, destination, reward, input.rewardsHidden);
  const defaultArrow = input.door.preview.defaultArrow;
  if (source.doorPreview?.exitsDrawDefaultArrow !== true || defaultArrow === undefined)
    return preview;
  // The source room's default arrow replaces whatever the door would draw.
  return preview.kind === 'rewards' || preview.kind === 'countdown'
    ? hiddenInGame(preview)
    : arrow(defaultArrow);
}

/** Whether a held curse makes doors opening at this state draw the Chaos mark over rewards. */
export function runStateHidesDoorRewards(catalog: Catalog, state: RunStateSnapshot): boolean {
  return state.traits.chaos.active.some(
    (curse) => catalog.chaos.curses.byKey[curse.curseKey]?.hidesDoorRewards === true,
  );
}
