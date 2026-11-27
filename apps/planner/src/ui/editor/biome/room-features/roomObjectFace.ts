import type { WorkspaceAnchorObject } from '@planner/projections/structured-workspace';
import type { ChallengeSwitchKind } from '@run-planner/engine/catalog-schema';
import { challengeSwitchIcon, roomObjectIcon } from '@planner/ui/artwork/roomArtwork';

const objectNames: Readonly<Record<WorkspaceAnchorObject, string>> = Object.freeze({
  stygianWell: 'Stygian Well',
  purgingPool: 'Pool of Purging',
  hermesShrine: 'Hermes Shrine',
  challengeSwitch: 'Challenge Switch',
});

/** What an anchor holds: an object, or a switch of one type. */
export interface HeldObject {
  readonly object: WorkspaceAnchorObject;
  readonly switchKind?: ChallengeSwitchKind | undefined;
  /** The switch type's in-game name. */
  readonly switchKindLabel?: string | undefined;
}

export const heldObjectName = (held: HeldObject): string =>
  held.switchKindLabel ?? objectNames[held.object];

export const heldObjectIcon = (held: HeldObject) =>
  held.switchKind !== undefined
    ? challengeSwitchIcon(held.switchKind)
    : held.object === 'challengeSwitch'
      ? undefined
      : roomObjectIcon(held.object);

const objectShortNames: Readonly<Record<WorkspaceAnchorObject, string>> = Object.freeze({
  stygianWell: 'Well',
  purgingPool: 'Pool',
  hermesShrine: 'Shrine',
  challengeSwitch: 'Switch',
});

/** An object's row name, its icon beside it. */
export const heldObjectShortName = (object: WorkspaceAnchorObject): string =>
  objectShortNames[object];
