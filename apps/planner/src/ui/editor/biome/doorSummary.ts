import { type SemanticAddress } from '@run-planner/engine/authored-project';
import {
  workspaceInteractionKey,
  type WorkspacePhysicalTarget,
  type WorkspaceRewardWheelDescriptor,
  type WorkspaceMixedBatchNode,
  type WorkspaceOrdinaryBatchNode,
  type WorkspaceDoorReward,
  type WorkspaceDoorStep,
  type WorkspaceHubDoor,
  type WorkspaceOccurrenceStageOutgoing,
  type WorkspaceRoomIcon,
  type WorkspaceRoomRerolls,
  type WorkspaceTakeoverBatchNode,
} from '@planner/projections/structured-workspace';
import type { DoorPreview } from '@run-planner/engine/simulation';
import type { ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon, rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { onionMarkName } from '@planner/ui/controls/OnionMark';
import type { RoomMapHighlight } from './room-map/roomMapHighlight';
import { doorPreviewArt, roomStandIn, type DoorPreviewArt } from './doorPreview';

type BatchNode = WorkspaceOrdinaryBatchNode | WorkspaceMixedBatchNode | WorkspaceTakeoverBatchNode;

/** One door as the Timeline shows it: the door, then its room and its rewards. */
export interface DoorChip {
  readonly key: string;
  readonly label: string;
  /** The physical door's catalog type, which draws its kind. */
  readonly exitType?: string;
  readonly roomIcon?: WorkspaceRoomIcon;
  /** The room's number where many rooms share its icon. */
  readonly roomNumber?: string;
  readonly rewards: readonly (ArtworkSource | undefined)[];
  /** The engine's preview of the door; `doorChipArt` says what a chip without one shows. */
  readonly preview?: DoorPreview;
  /**
   * Each of the door's rewards by its place, where it shows without a drawn offer (a Shop): no
   * press changes it.
   */
  readonly fixedRewards?: readonly (ArtworkSource | undefined)[];
  /** The door still waits on an input: its room, or a reward it shows. */
  readonly missing?: true;
  readonly picked?: boolean;
  readonly unavailable?: boolean;
  /** The door is locked at this point of the Timeline. */
  readonly locked?: boolean;
  /** A press so far left the door a different reward. */
  readonly rerolled?: true;
  /** The ordinary door's number, which places it on the room's map. */
  readonly doorIndex?: number;
  /** The additional exit the chip is, such as the Chaos gate. */
  readonly additionalExit?: 'chaos' | 'zagreusContract';
  /** The chip is a Ship wheel's offer, keyed by its offer key. */
  readonly wheelOffer?: true;
  /** A wheel offer's side on a two-offer wheel, drawn as a door's number. */
  readonly offerSide?: 'L' | 'R';
  /** The room's hidden door: its placeholder room and reward, never entered. */
  readonly hidden?: true;
  /** The door leads into a Fields room: its rewards are its cages, in their draw order. */
  readonly cages?: true;
  /** A wheel offer the Vow of Forfeit would take; a door says so by its preview. */
  readonly onion?: true;
  /** The reward, by its place among `rewards`, that the Vow of Forfeit would take. */
  readonly onionReward?: number;
}

/** Whether the chip shows the game's Onion: Forfeit would take a reward it shows. */
export function doorChipOnion(chip: DoorChip): boolean {
  return chip.onion === true || (chip.preview?.kind === 'rewards' && chip.preview.onion === true);
}

/** A chip's room number, where its room has one. */
export function roomNumberOf(room: { readonly roomNumber?: string | undefined }): {
  readonly roomNumber?: string;
} {
  return room.roomNumber === undefined ? {} : { roomNumber: room.roomNumber };
}

/** A chip's door: its catalog type and the engine's preview, where known. */
export function doorChipDoor(door: {
  readonly exitType?: string | undefined;
  readonly preview?: DoorPreview | undefined;
}): Pick<DoorChip, 'exitType' | 'preview'> {
  return {
    ...(door.exitType === undefined ? {} : { exitType: door.exitType }),
    ...(door.preview === undefined ? {} : { preview: door.preview }),
  };
}

/**
 * The chip's art: its door's preview. A wheel offer is no door and shows its
 * reward. A door without a preview is one whose room is not set yet, or one
 * the catalog does not model (an undeclared exit, a Dream Postboss's way on):
 * its room stands in.
 */
export function doorChipArt(chip: DoorChip): DoorPreviewArt {
  if (chip.preview !== undefined) return doorPreviewArt(chip.preview, chip.rewards);
  if (chip.wheelOffer === true && chip.rewards.length > 0)
    return { kind: 'art', icons: chip.rewards };
  return roomStandIn;
}

/** The chip of a room's one door where no batch decides it, by its room's icon. */
export function singleExitDoorChip(door: {
  readonly key: string;
  readonly label: string;
  readonly roomIcon?: WorkspaceRoomIcon | undefined;
  readonly roomNumber?: string | undefined;
  readonly exitType?: string | undefined;
  readonly preview?: DoorPreview | undefined;
  readonly rewards?: readonly (ArtworkSource | undefined)[];
  readonly onionReward?: number;
  readonly hidden?: true;
}): DoorChip {
  return {
    key: door.key,
    // The one door a room is left through is its Door 1.
    doorIndex: 1,
    label: door.label,
    ...(door.roomIcon === undefined ? {} : { roomIcon: door.roomIcon }),
    ...roomNumberOf(door),
    rewards: door.rewards ?? [],
    ...(door.onionReward === undefined ? {} : { onionReward: door.onionReward }),
    ...doorChipDoor(door),
    ...(door.hidden === undefined ? {} : { hidden: door.hidden }),
  };
}

/**
 * The chip of a fixed continuation's door: a fixed room by its icon, with its
 * door's rewards and preview, or the next biome by that biome's icon. None for
 * the run's end.
 */
export function fixedDestinationChip(
  destination: Extract<
    WorkspaceOccurrenceStageOutgoing,
    { readonly kind: 'fixedRoom' }
  >['destination'],
): DoorChip | undefined {
  switch (destination.kind) {
    case 'complete':
      return undefined;
    case 'biome':
      return singleExitDoorChip({
        key: 'fixed',
        label: destination.label,
        roomIcon: { kind: 'nextBiome', biomeKey: destination.biomeKey },
        exitType: destination.exitType,
        preview: destination.preview,
      });
    case 'room':
      if (destination.roomIcon === undefined) return undefined;
      return singleExitDoorChip({
        key: 'fixed',
        label: destination.label,
        roomIcon: destination.roomIcon,
        roomNumber: destination.roomNumber,
        ...(destination.door === undefined
          ? {}
          : {
              exitType: destination.door.exitType,
              preview: destination.door.preview,
              ...doorChipRewards({ door: destination.door }, 'first'),
            }),
      });
  }
}

/** The way into or back to a Hub through a room's Door 1, by the Hub's room icon. */
export function hubDoorChip(door: WorkspaceHubDoor): DoorChip {
  return singleExitDoorChip({
    key: 'hub',
    label: 'Hub',
    roomIcon: { kind: 'hub', biomeKey: door.hub.biomeKey },
    exitType: door.exitType,
    preview: door.preview,
  });
}

/** What changes how a door reads, one per corner mark: the first applying wins it. */
export type DoorModifier = 'hiddenInGame' | 'locked' | 'enshrouded' | 'rerolled';

export const doorModifierName: Readonly<Record<DoorModifier, string>> = {
  hiddenInGame: 'Hidden in game',
  locked: 'Locked',
  enshrouded: 'Hidden by Enshrouded',
  rerolled: 'Rerolled',
};

/** Every modifier the door has, the one its corner shows first. */
export function doorModifiers(
  chip: Pick<DoorChip, 'preview' | 'locked' | 'rerolled'>,
): readonly DoorModifier[] {
  const preview = chip.preview;
  const enshrouded =
    preview !== undefined && 'enshrouded' in preview && preview.enshrouded === true;
  // The curse hides the preview too; a stand-in is hidden by definition: the game draws nothing there.
  const hidden =
    preview !== undefined && preview.hiddenInGame && !enshrouded && preview.kind !== 'standIn';
  return [
    ...(hidden ? (['hiddenInGame'] as const) : []),
    ...(chip.locked === true ? (['locked'] as const) : []),
    ...(enshrouded ? (['enshrouded'] as const) : []),
    ...(chip.rerolled === true ? (['rerolled'] as const) : []),
  ];
}

/** A door chip's name: its label, then each of its modifiers and its Onion. */
export function doorChipName(chip: DoorChip): string {
  return [
    chip.label,
    ...doorModifiers(chip).map((modifier) => doorModifierName[modifier]),
    ...(doorChipOnion(chip) ? [onionMarkName] : []),
  ].join(' · ');
}

/** The chip's point on its room's map: its door by number, its wheel offer, the Chaos gate or the Contract door. */
export function doorChipMapLink(chip: DoorChip): RoomMapHighlight | undefined {
  if (chip.wheelOffer === true) return { kind: 'wheelOffer', offerKey: chip.key };
  if (chip.additionalExit === 'chaos') return { kind: 'chaosGate' };
  if (chip.additionalExit === 'zagreusContract') return { kind: 'contractExit' };
  if (chip.additionalExit !== undefined || chip.doorIndex === undefined) return undefined;
  return { kind: 'door', doorIndex: chip.doorIndex };
}

/** A door reward's icon as first drawn or after its rerolls. */
export function doorRewardIcon(
  reward: WorkspaceDoorReward,
  draw: 'first' | 'final',
): ArtworkSource | undefined {
  const offer = draw === 'final' ? (reward.rerolledOffer ?? reward.offer) : reward.offer;
  if (offer !== null) return offerIcon(offer);
  return reward.rewardType === undefined ? undefined : rewardIcon(reward.rewardType);
}

/**
 * A door's rewards as first drawn, or after its rerolls, none while hidden, with
 * the one the Vow of Forfeit would take by its place among them.
 */
export function doorChipRewards(
  target: { readonly door: WorkspacePhysicalTarget['door'] },
  draw: 'first' | 'final',
): Pick<DoorChip, 'rewards' | 'onionReward'> {
  const surface = target.door.offerRewardSurface;
  if (surface.visibility === 'hidden') return { rewards: [] };
  const shown = surface.rewards.filter(
    (reward) => reward.offer !== null || reward.rewardType !== undefined,
  );
  const onionReward = shown.findIndex((reward) => reward.onion === true);
  return {
    rewards: shown.map((reward) => doorRewardIcon(reward, draw)),
    ...(onionReward < 0 ? {} : { onionReward }),
  };
}

/** A Hub board door's Onion, on the one reward it shows where Forfeit would take it. */
export function boardDoorOnion(
  door:
    | {
        readonly offerRewardSurface: WorkspacePhysicalTarget['door']['offerRewardSurface'];
      }
    | undefined,
): Pick<DoorChip, 'onionReward'> {
  const rewards = door?.offerRewardSurface.rewards ?? [];
  return rewards.length === 1 && rewards[0]?.onion === true ? { onionReward: 0 } : {};
}

/** The door's rewards shown without a drawn offer, by their place on the door. */
function doorFixedRewards(target: WorkspacePhysicalTarget): Pick<DoorChip, 'fixedRewards'> {
  const surface = target.door.offerRewardSurface;
  if (surface.visibility === 'hidden') return {};
  const fixed = surface.rewards.map((reward) =>
    reward.offer === null ? doorRewardIcon(reward, 'first') : undefined,
  );
  return fixed.some((icon) => icon !== undefined) ? { fixedRewards: fixed } : {};
}

/** A door into a Fields room shows one reward per cage, each marked by its cage. */
function doorLeadsToCages(target: WorkspacePhysicalTarget): boolean {
  const surface = target.door.offerRewardSurface;
  return (
    surface.visibility === 'visible' && surface.rewards.some((reward) => reward.badge !== undefined)
  );
}

/** A door whose room is set but one of its shown rewards still waits to be chosen. */
function doorRewardUnset(target: WorkspacePhysicalTarget): boolean {
  const surface = target.door.offerRewardSurface;
  return (
    surface.visibility === 'visible' &&
    surface.rewards.some((reward) => reward.control !== undefined && reward.offer === null)
  );
}

/** The batch's doors as compact chips of their first draws, in door order; `locked` doors as the doors open. */
export function batchDoorChips(
  node: BatchNode,
  locked: readonly string[] = [],
): readonly DoorChip[] {
  return [
    ...node.targets.map((target): DoorChip => ({
      key: target.exitKey,
      label: `Door ${target.index} · ${target.door.room.label}`,
      doorIndex: target.index,
      roomIcon: target.door.room.roomIcon,
      ...roomNumberOf(target.door.room),
      ...doorChipRewards(target, 'first'),
      ...doorChipDoor(target.door),
      ...doorFixedRewards(target),
      ...(doorLeadsToCages(target) ? { cages: true as const } : {}),
      ...(doorRewardUnset(target) ? { missing: true as const } : {}),
      picked: target.selected,
      unavailable: target.physicalState === 'unavailable',
      locked: locked.includes(target.exitKey),
    })),
    ...(node.kind === 'takeoverBatch' ? [] : node.missingTargets).map((target): DoorChip => ({
      key: target.exitKey,
      label: `Door ${target.index}`,
      doorIndex: target.index,
      ...doorChipDoor(target),
      rewards: [],
      missing: true,
      locked: locked.includes(target.exitKey),
    })),
    ...[node.zagreusContract, node.chaos].flatMap((control) =>
      control === undefined
        ? []
        : [
            {
              key: workspaceInteractionKey(control.owner),
              additionalExit:
                control === node.chaos ? ('chaos' as const) : ('zagreusContract' as const),
              label: control.exitTypeLabel,
              roomIcon: control.door.room.roomIcon,
              ...roomNumberOf(control.door.room),
              ...doorChipDoor(control.door),
              rewards: [],
              picked: control.selected,
            } satisfies DoorChip,
          ],
    ),
  ];
}

/**
 * A door's rewards as a press leaves them, its Onion kept on the same reward; a
 * reward the press leaves unset drops out.
 */
function doorStepRewards(
  chip: DoorChip,
  rewards: WorkspaceDoorStep['doors'][number]['rewards'],
): Pick<DoorChip, 'rewards' | 'onionReward'> {
  // The chip shows every reward of the door by its place unless some waited unset.
  const onionPlace = chip.rewards.length === rewards.length ? chip.onionReward : undefined;
  const shown = rewards.flatMap((offer, index) => {
    const icon = offer === null ? chip.fixedRewards?.[index] : offerIcon(offer);
    return icon === undefined ? [] : [{ icon, onion: index === onionPlace }];
  });
  const onionReward = shown.findIndex((reward) => reward.onion);
  return {
    rewards: shown.map((reward) => reward.icon),
    ...(onionReward < 0 ? {} : { onionReward }),
  };
}

/** The chips as the doors stand at one step: each door's rewards and lock there. */
export function doorChipsAt(
  chips: readonly DoorChip[],
  doors: WorkspaceDoorStep['doors'],
): readonly DoorChip[] {
  return chips.map((chip) => {
    const door = doors.find((candidate) => candidate.exitKey === chip.key);
    return door === undefined
      ? chip
      : {
          ...chip,
          locked: door.locked === true,
          ...doorStepRewards(chip, door.rewards),
        };
  });
}

/** How far the doors are filled in, while some still need a room. */
export function batchDoorsStatus(node: BatchNode): string | undefined {
  const missing = node.kind === 'takeoverBatch' ? 0 : node.missingTargets.length;
  if (missing === 0) return undefined;
  const total = node.targets.length + missing;
  return `${node.targets.length} of ${total} doors set`;
}

/** Every owner the Doors open row's editor repairs, so its closed row can carry their findings. */
export function batchDoorFindingOwners(node: BatchNode): readonly SemanticAddress[] {
  return [
    node.marker.address,
    ...(node.rewardStore === undefined ? [] : [node.rewardStore.address]),
    ...(node.fieldsCageOutcome === undefined ? [] : [node.fieldsCageOutcome.address]),
    ...node.targets.flatMap((target) => [
      target.marker.address,
      target.door.room.marker.address,
      ...target.door.offerRewardSurface.rewards.map((reward) => reward.marker.address),
    ]),
    ...node.missingTargets.map((target) => target.marker.address),
    ...[node.zagreusContract, node.chaos].flatMap((control) =>
      control === undefined ? [] : [control.owner],
    ),
  ];
}

/** A wheel's offers after each of its offer rerolls, by its Timeline row's action key. */
export function wheelOfferSteps(
  rerolls: WorkspaceRoomRerolls | undefined,
): readonly WorkspaceDoorStep[] {
  return (rerolls?.rows ?? []).flatMap((row) =>
    row.doors === undefined ? [] : [{ actionKey: row.key, doors: row.doors.after }],
  );
}

/** A wheel's active offers as chips: each its first draw, or its reward after rerolls. */
export function wheelOfferChips(
  wheel: WorkspaceRewardWheelDescriptor,
  draw: 'first' | 'final',
): readonly DoorChip[] {
  const offers = wheel.offers.filter((offer) => offer.active);
  return offers.map((offer, index) => {
    const reward =
      draw === 'final' ? (offer.rerolledOffer ?? offer.control.offer) : offer.control.offer;
    const side = wheelOfferSide(offers.length, offer.key);
    return {
      key: offer.key,
      label: offer.label,
      rewards: reward === null ? [] : [offerIcon(reward)],
      picked: index + 1 === wheel.pickedOfferIndex,
      wheelOffer: true as const,
      ...(side === undefined ? {} : { offerSide: side }),
      ...(offer.onion === true && reward !== null ? { onion: true as const, onionReward: 0 } : {}),
    };
  });
}

/** A wheel offer's side, L or R, where its wheel shows two offers; none on a one-offer wheel. */
export function wheelOfferSide(offerCount: number, offerKey: string): 'L' | 'R' | undefined {
  if (offerCount < 2) return undefined;
  return offerKey === 'offer1' ? 'L' : offerKey === 'offer2' ? 'R' : undefined;
}
