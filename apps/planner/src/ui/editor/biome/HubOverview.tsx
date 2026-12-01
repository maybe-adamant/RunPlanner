import { useEffect, useState, type ReactNode } from 'react';

import type {
  WorkspaceHubDecisionNode,
  WorkspaceHubSlot,
  WorkspaceInteractionCatalog,
} from '@planner/projections/structured-workspace';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import { useFindingTarget, type FindingTargetProps } from '@planner/ui/feedback/useFindingTarget';
import { DoorRewardEditor, NoRewardChip } from './DoorRewardEditor';
import { FixedRoomChip } from './RoomNumberIcon';
import { boardDoorOnion, doorPreviewOf, roomNumberOf, type DoorChip } from './doorSummary';
import { HubBoardMap, HubDoorMark, type HubMapDoor } from './hub-map/HubBoardMap';
import { hubCombatRatingLabel } from './hub-map/hubCombatRating';
import { useHubSlotMembership } from './hub-map/useHubSlotMembership';
import { useMapMarkerActivation } from './hub-map/useMapMarkerActivation';
import { useRoomMapLinks } from './room-map/roomMapHighlight';

/** How long a newly opened door's row stays highlighted after the rows re-sort. */
const recentRowMilliseconds = 1600;

/** A row or control marked with its owner's findings, without taking its owner's lock. */
function findingMarks(target: FindingTargetProps) {
  return {
    'aria-description': target['aria-description'],
    'data-has-findings': target['data-has-findings'],
    'data-selected-finding': target['data-selected-finding'],
    'data-semantic-owner': target['data-semantic-owner'],
    id: target.id,
    ref: target.ref,
  };
}

/** An open door's chip: its room, then its first draw, as Overview shows the board generated. */
function firstDrawChip(slot: WorkspaceHubSlot): DoorChip | undefined {
  if (!slot.open) return undefined;
  const room = (slot.boardDoor ?? slot.door)?.room ?? slot.room;
  const surface = slot.boardDoor?.offerRewardSurface;
  const rewards = surface?.visibility === 'visible' ? surface.rewards : [];
  const offer = rewards.length === 1 ? rewards[0]?.offer : undefined;
  return {
    key: slot.hubSlotKey,
    label: slot.label,
    ...(room === undefined ? {} : { roomIcon: room.roomIcon, ...roomNumberOf(room) }),
    ...(offer === null || offer === undefined
      ? { rewards: [] }
      : { rewards: [offerIcon(offer)], ...boardDoorOnion(slot.boardDoor) }),
    ...(slot.boardDoor === undefined ? {} : doorPreviewOf(slot.boardDoor)),
  };
}

function OverviewDoor({
  door,
  interactions,
  slot,
}: {
  readonly door: HubMapDoor;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly slot: WorkspaceHubSlot;
}) {
  const membership = useHubSlotMembership({ interactions, slot });
  const pointer = useMapMarkerActivation(
    () => membership.activate(),
    () => membership.prepare(),
  );
  const name = `${slot.open ? 'Close' : 'Open'} ${slot.label}`;
  // An unavailable door stays focusable so its reason is reachable from the keyboard.
  const reason = !membership.disabled
    ? undefined
    : membership.waiting
      ? candidateWaitingHint
      : slot.open
        ? slot.canClose
          ? undefined
          : 'Remove this room from the visit order first.'
        : slot.canOpen
          ? undefined
          : 'The board is full.';
  return (
    <HubDoorMark
      aria-busy={membership.pending || undefined}
      aria-disabled={membership.disabled || undefined}
      aria-label={name}
      aria-pressed={slot.open}
      as="button"
      chip={firstDrawChip(slot)}
      data-room-map-overlay-control
      door={door}
      onFocus={() => {
        if (slot.open) membership.prepare();
      }}
      {...pointer}
      {...hintProps(reason, door.rating && hubCombatRatingLabel(door.rating), name)}
      type="button"
    />
  );
}

function DoorRow({
  interactions,
  recent,
  slot,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly recent: boolean;
  readonly slot: WorkspaceHubSlot;
}) {
  const findingTarget = useFindingTarget();
  const mapLinks = useRoomMapLinks();
  const room = (slot.boardDoor ?? slot.door)?.room ?? slot.room;
  return (
    <li
      {...findingMarks(findingTarget(slot.marker.address))}
      aria-label={slot.label}
      className="hub-door-row"
      data-hub-slot-key={slot.hubSlotKey}
      data-recent={recent || undefined}
      {...mapLinks({ kind: 'hubSlot', hubSlotKey: slot.hubSlotKey })}
      tabIndex={-1}
    >
      <span className="hub-door-row-draw">{slot.drawPosition ?? ''}</span>
      <span className="hub-door-row-room">
        <FixedRoomChip label={slot.label} number={room?.roomNumber} room={room?.roomIcon} />
      </span>
      {slot.boardDoor === undefined ? (
        <NoRewardChip />
      ) : (
        <DoorRewardEditor
          door={slot.boardDoor}
          idPrefix={`hub-${slot.hubSlotKey}`}
          interactions={interactions}
          layout="row"
        />
      )}
    </li>
  );
}

/** Rewards in draw order beside the board, whose doors open and close the slots. */
export function HubOverview({
  hubIdentity,
  interactions,
  node,
  resetControl,
}: {
  readonly hubIdentity: string;
  /** The tab's reset, at the end of its column title. */
  readonly resetControl: ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly node: WorkspaceHubDecisionNode;
}) {
  const findingTarget = useFindingTarget();
  const openSlots = node.slots
    .filter((slot) => slot.open)
    .sort(
      (left, right) =>
        (left.drawPosition ?? Number.POSITIVE_INFINITY) -
        (right.drawPosition ?? Number.POSITIVE_INFINITY),
    );
  const openKeys = openSlots.map((slot) => slot.hubSlotKey);
  const openIdentity = `${hubIdentity}|${[...openKeys].sort().join(',')}`;
  const requirement = node.requirements.openRooms;
  // Rewards are drawn once the board is full, so rows wait for its least door count.
  const boardFull = requirement.current >= requirement.min;
  // The door just opened onto a full board, highlighted while its row settles into draw order.
  const [recent, setRecent] = useState<{ readonly identity: string; readonly key?: string }>({
    identity: openIdentity,
  });
  if (recent.identity !== openIdentity) {
    const [previousHub, previousKeys = ''] = recent.identity.split('|');
    const before = new Set(previousKeys.split(',').filter((key) => key !== ''));
    const added =
      previousHub === hubIdentity && before.size >= requirement.min
        ? openKeys.find((key) => !before.has(key))
        : undefined;
    setRecent(
      added === undefined ? { identity: openIdentity } : { identity: openIdentity, key: added },
    );
  }
  useEffect(() => {
    if (recent.key === undefined) return;
    const timer = window.setTimeout(
      () => setRecent((current) => ({ identity: current.identity })),
      recentRowMilliseconds,
    );
    return () => window.clearTimeout(timer);
  }, [recent]);
  // Membership findings land here; a closed door has no row of its own.
  const status = findingTarget(
    node.openSet.address,
    undefined,
    node.owner,
    undefined,
    node.slots.filter((slot) => !slot.open).map((slot) => slot.marker.address),
  );
  const range =
    requirement.min === requirement.max
      ? `${requirement.min}`
      : `${requirement.min}–${requirement.max}`;
  const slotsByKey = new Map(node.slots.map((slot) => [slot.hubSlotKey, slot] as const));
  return (
    <div className="room-map-workbench">
      <div className="room-map-columns hub-map-columns">
        <div className="room-map-controls-column">
          <section aria-label="Hub door rewards" className="hub-overview-rewards">
            <header className="room-feature-category-heading hub-column-title">
              <h5 {...hintProps("The game draws the Hub rooms' rewards in this order.")}>
                Rewards
              </h5>
              {resetControl}
            </header>
            {!boardFull ? (
              <p
                {...findingMarks(status)}
                className="hub-board-status-line hub-board-placeholder"
                role="status"
                tabIndex={-1}
              >
                {`Open ${range} doors to set rewards · ${requirement.current} open`}
              </p>
            ) : (
              <>
                {requirement.met && !status['data-has-findings'] ? (
                  <span {...findingMarks(status)} className="hub-board-status-line" tabIndex={-1} />
                ) : (
                  <p
                    {...findingMarks(status)}
                    className="hub-board-status-line"
                    data-met={requirement.met}
                    role="status"
                    tabIndex={-1}
                  >
                    {`${requirement.current} doors open`}
                  </p>
                )}
                <ol aria-label="Doors in draw order" className="hub-door-rows">
                  {openSlots.map((slot) => (
                    <DoorRow
                      interactions={interactions}
                      key={slot.hubSlotKey}
                      recent={recent.key === slot.hubSlotKey}
                      slot={slot}
                    />
                  ))}
                </ol>
              </>
            )}
          </section>
        </div>
        <HubBoardMap
          door={(door) => (
            <OverviewDoor
              door={door}
              interactions={interactions}
              key={door.hubSlotKey}
              slot={slotsByKey.get(door.hubSlotKey)!}
            />
          )}
          gameName={node.gameName}
          hubIdentity={hubIdentity}
          label="Ephyra Hub map"
          slots={node.slots}
        />
      </div>
    </div>
  );
}
