import {
  createRoomFeatureAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type ProjectCommand,
  type RoomFeatureAddress,
} from '@run-planner/engine/authored-project';
import type { Catalog, ChallengeSwitchKind } from '@run-planner/engine/catalog-schema';
import type {
  RoomAnchorObject,
  RoomAnchorObjectKind,
  RoomAnchorSlots,
} from '@run-planner/engine/simulation';

import {
  challengeSwitchKindLabel,
  challengeSwitchRuleSentence,
  type ChallengeSwitchKindName,
} from '@planner/projections/challengeSwitchCopy';
import { roomFeatureRefusalSentences } from '@planner/projections/roomObjectPlacementCopy';
import type { WorkspaceFeatureLock } from '../contract';
import type { WorkspaceRoomAnchorObject, WorkspaceRoomObjectSlots } from '../contracts/features';
import type { WorkspaceMarker } from '../contracts/navigation';
import type { WorkspaceOccurrenceInteractionRequirement } from '../interactions/interaction-requirements';

type ChoicesRequirement = Extract<
  WorkspaceOccurrenceInteractionRequirement,
  { readonly kind: 'roomChoices' }
>;

/** The owner of each object's presence findings. */
function presenceAddress(
  owner: OccurrenceAddress,
  object: RoomAnchorObjectKind,
): RoomFeatureAddress {
  switch (object) {
    case 'stygianWell':
      return createRoomFeatureAddress(owner, { kind: 'stygianWellPresence' });
    case 'purgingPool':
      return createRoomFeatureAddress(owner, { kind: 'purgingPoolInventory' });
    case 'hermesShrine':
      return createRoomFeatureAddress(owner, { kind: 'hermesShrinePresence' });
    case 'challengeSwitch':
      return createRoomFeatureAddress(owner, { kind: 'challengeSwitch' });
  }
}

/** The switch kinds in the order their toggles stand. */
const switchKindOrder: readonly ChallengeSwitchKind[] = ['time', 'perfectClear', 'elite'];

type SwitchObject = Extract<RoomAnchorObject, { readonly kind: 'challengeSwitch' }>;

/**
 * One toggle per switch kind: the observed kind's removes the switch, another
 * observable kind's observes it in place of the current one, and a kind the
 * engine locks carries its rule. While the entry is unreached, only the
 * observed kind can change.
 */
function switchKindToggles(
  kindName: ChallengeSwitchKindName,
  object: SwitchObject,
  observed: ChallengeSwitchKind | undefined,
  bind: (key: string, commands: readonly ProjectCommand[]) => string,
  objectLock: WorkspaceFeatureLock | undefined,
  /** The present switch's removal. */
  removeKey: string | undefined,
): NonNullable<WorkspaceRoomAnchorObject['switchKinds']> {
  const unreached: WorkspaceFeatureLock = { reason: 'unreached' };
  return switchKindOrder.map((switchKind) => {
    const row = object.kinds.find((candidate) => candidate.switchKind === switchKind);
    const label = kindName(switchKind);
    if (object.present && switchKind === observed)
      return Object.freeze({
        switchKind,
        label,
        ...(removeKey === undefined ? {} : { toggleKey: removeKey }),
      });
    // An absent switch with no spot left is refused whatever its kind.
    const lock: WorkspaceFeatureLock | undefined =
      row === undefined || object.refusals === undefined
        ? unreached
        : !object.present && object.refusals.some((refusal) => refusal.reason === 'noFreeAnchor')
          ? (objectLock ?? unreached)
          : row.lock === undefined
            ? undefined
            : {
                reason: 'refused',
                sentences: Object.freeze([challengeSwitchRuleSentence(row.lock, kindName)]),
              };
    if (lock === undefined && row?.observe !== undefined)
      return Object.freeze({
        switchKind,
        label,
        toggleKey: bind(`kind:${switchKind}`, [row.observe]),
      });
    return Object.freeze({ switchKind, label, lock: Object.freeze(lock ?? unreached) });
  });
}

/** Why an absent object cannot be added now, each rule as one sentence; undefined while unreached. */
function refusalLock(
  object: RoomAnchorObject,
  kindName: ChallengeSwitchKindName,
): WorkspaceFeatureLock | undefined {
  if (object.refusals === undefined) return { reason: 'unreached' };
  const sentences =
    object.kind === 'challengeSwitch' &&
    !object.refusals.some((refusal) => refusal.reason === 'noFreeAnchor')
      ? roomFeatureRefusalSentences(
          'challengeSwitch',
          object.kinds.flatMap((kind) => (kind.lock === undefined ? [] : [kind.lock])),
          kindName,
        )
      : roomFeatureRefusalSentences(object.kind, object.refusals, kindName);
  return sentences.length === 0 ? undefined : { reason: 'refused', sentences };
}

/**
 * A room's anchor objects as the engine reads them: whether each stands here
 * with the command adding or removing it, a present object's anchor with the
 * free anchors it can move to, and a present switch's other types. The
 * physical anchors carry what stands on each, for the map. Absent for an
 * unknown room or one with no anchors and no object present or hosted.
 */
export function assembleRoomObjectSlots(input: {
  readonly catalog: Catalog;
  readonly address: OccurrenceAddress;
  readonly product: RoomAnchorSlots | undefined;
  /** The observed switch's type, as the switch's own rows read it. */
  readonly switchKind: ChallengeSwitchKind | undefined;
  readonly marker: (address: RoomFeatureAddress) => WorkspaceMarker;
}):
  | { readonly objectSlots: WorkspaceRoomObjectSlots; readonly requirement: ChoicesRequirement }
  | undefined {
  const { address, product, switchKind } = input;
  const kindName: ChallengeSwitchKindName = (kind) => challengeSwitchKindLabel(input.catalog, kind);
  // An anchorless room still hosts a Shrine store, which stands without its object.
  if (
    product === undefined ||
    (product.anchors.length === 0 &&
      !product.objects.some((object) => object.present || object.hosted))
  )
    return undefined;
  const interactionKey = `roomObjects:${semanticAddressKey(address)}`;
  const bound: { key: string; commands: readonly ProjectCommand[] }[] = [];
  const bind = (key: string, commands: readonly ProjectCommand[]): string => {
    bound.push({ key, commands: Object.freeze([...commands]) });
    return key;
  };
  const kindOf = (kind: RoomAnchorObjectKind) =>
    kind === 'challengeSwitch' && switchKind !== undefined
      ? { switchKind, switchKindLabel: kindName(switchKind) }
      : {};
  const pin = product.anchors.find((anchor) => anchor.pinned)?.anchorId;
  const objects = product.objects
    // An object the route never hosts here and the plan does not hold has nothing to show.
    .filter((object) => object.present || object.hosted)
    .map((object): WorkspaceRoomAnchorObject => {
      const anchorAddress = createRoomFeatureAddress(address, {
        kind: 'objectAnchor',
        object: object.kind,
      });
      const toggle = object.fixed ? undefined : object.present ? object.remove : object.place;
      const lock = object.present || object.fixed ? undefined : refusalLock(object, kindName);
      const pinned = object.kind === 'stygianWell' && pin !== undefined ? pin : undefined;
      const toggleKey =
        toggle === undefined
          ? undefined
          : bind(`${object.present ? 'remove' : 'add'}:${object.kind}`, [toggle]);
      const switchKinds =
        object.kind === 'challengeSwitch'
          ? switchKindToggles(kindName, object, switchKind, bind, lock, toggleKey)
          : [];
      return Object.freeze({
        object: object.kind,
        ...kindOf(object.kind),
        address: presenceAddress(address, object.kind),
        anchorAddress,
        anchorMarker: input.marker(anchorAddress),
        present: object.present,
        fixed: object.fixed,
        ...(toggleKey === undefined ? {} : { toggleKey }),
        ...(lock === undefined ? {} : { lock: Object.freeze(lock) }),
        ...(object.present
          ? {
              anchor: Object.freeze({
                ...(object.anchorId === undefined ? {} : { anchorId: object.anchorId }),
                ...(pinned === undefined ? {} : { pinned }),
                choices: Object.freeze(
                  (object.anchorChoices ?? [])
                    // The anchor it stands on is not offered.
                    .filter((choice) => choice.anchorId !== object.anchorId)
                    .map((choice) =>
                      Object.freeze({
                        key: bind(`anchor:${object.kind}@${choice.anchorId}`, [choice.command]),
                        anchorId: choice.anchorId,
                      }),
                    ),
                ),
              }),
            }
          : {}),
        ...(switchKinds.length === 0 ? {} : { switchKinds: Object.freeze(switchKinds) }),
      });
    });
  const anchors = [...product.anchors]
    .sort((left, right) => left.anchorId - right.anchorId)
    .map((anchor, index) =>
      Object.freeze({
        anchorId: anchor.anchorId,
        number: index + 1,
        ...(anchor.occupant === undefined
          ? {}
          : { occupant: Object.freeze({ object: anchor.occupant, ...kindOf(anchor.occupant) }) }),
      }),
    );
  return Object.freeze({
    objectSlots: Object.freeze({
      interactionKey,
      anchors: Object.freeze(anchors),
      objects: Object.freeze(objects),
    }),
    requirement: Object.freeze({
      kind: 'roomChoices' as const,
      owner: address,
      interactionKey,
      choices: Object.freeze(bound.map((choice) => Object.freeze(choice))),
    }),
  });
}
