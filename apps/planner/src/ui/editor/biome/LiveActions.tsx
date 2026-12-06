import * as Popover from '@radix-ui/react-popover';
import { useCallback, useContext, useState, type ReactElement } from 'react';

import {
  type WorkspaceInteractionCatalog,
  type WorkspaceLiveGap,
  type WorkspaceLiveItem,
  type WorkspaceLiveObjectPart,
  type WorkspaceLoadable,
  type WorkspaceRoomLive,
  type WorkspaceVerbMenus,
} from '@planner/projections/structured-workspace';
import type { ArtRoom } from '@planner/ui/artwork/roomArtwork';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { pickupSourceBadgeIcon } from '@planner/ui/artwork/sourceBadgeArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { IconToggleLock } from '@planner/ui/controls/IconToggle';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import {
  useFindingAnchor,
  useFindingMark,
  type FindingMarkProps,
} from '@planner/ui/feedback/useFindingTarget';
import { DoorChipFace } from './DecisionWorkbench';
import type { DoorChip } from './doorSummary';
import { liveThingIcon } from './liveThingIcon';
import { DevotionHeart } from './RowRewardName';
import { useTimelineVerbApplied } from './timelineMapStage';
import { RowDraftContext, type RowDraft } from './rowFlowContext';
import { TimelineRow } from './TimelineRow';
import { VerbPicker } from './VerbPicker';

/** One mark carrying every finding of a thing's rows, the first owner focused. */
function combinedMark(marks: readonly FindingMarkProps[]): FindingMarkProps | undefined {
  const marked = marks.filter((mark) => mark['data-has-findings']);
  if (marked.length === 0) return undefined;
  return {
    'data-semantic-owner': marked[0]!['data-semantic-owner'],
    'data-has-findings': true,
    'aria-description': marked
      .map((mark) => mark['aria-description'])
      .filter((text) => text !== undefined)
      .join(' '),
  };
}

const groupNames: Readonly<Record<WorkspaceLiveItem['group'], string>> = {
  required: 'Required',
  optional: 'Optional',
  object: 'Objects',
};

/** A door or wheel offer as it stands at a gap, from the doors' state there. */
export type LivePartChip = (part: WorkspaceLiveObjectPart, gap: number) => DoorChip | undefined;

/** A ship wheel as a line glyph in the door glyphs' style: its rim, hub and handled spokes. */
const wheelGlyph =
  'M3.8 8a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0 -8.4 0M6.7 8a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0M8 1.4V6.7M8 9.3V14.6M1.4 8H6.7M9.3 8H14.6M3.33 3.33L7.08 7.08M8.92 8.92L12.67 12.67M12.67 3.33L8.92 7.08M7.08 8.92L3.33 12.67';

/** A wheel offer's compact face: the wheel, with its side where the wheel has two. */
function WheelOfferFace({ side }: { readonly side: 'L' | 'R' | undefined }) {
  return (
    <span className="door-chip-face" data-form="compact">
      <span className="door-chip-door" data-door-kind="wheel">
        <svg aria-hidden="true" className="action-icon door-kind-icon" viewBox="0 0 16 16">
          <path d={wheelGlyph} />
        </svg>
        {side === undefined ? null : (
          <span aria-hidden="true" className="door-chip-number">
            {side}
          </span>
        )}
      </span>
    </span>
  );
}

/** One door or wheel offer: its compact chip opens its own actions under its full face. */
function LivePartChip({
  announce,
  artRoom,
  chip,
  interactions,
  item,
  menu,
  onApplied,
  stands,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly chip: DoorChip | undefined;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly item: WorkspaceLiveItem;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  readonly onApplied?: (staged?: true) => void;
  readonly stands: WorkspaceLiveObjectPart;
}) {
  const findingMark = useFindingMark();
  const findingAnchor = useFindingAnchor();
  const mark = combinedMark(item.findingOwners.map((owner) => findingMark(owner, 'place')));
  const name = chip?.locked === true ? `${item.label}, locked` : item.label;
  const face =
    stands.kind === 'wheelOffer' ? (
      <WheelOfferFace side={stands.side} />
    ) : chip === undefined ? (
      <span className="live-chip-text">{item.label}</span>
    ) : (
      <DoorChipFace chip={chip} form="compact" />
    );
  const picker = (
    <VerbPicker
      announce={announce}
      artRoom={artRoom}
      {...(chip === undefined
        ? {}
        : {
            heading: (
              <span className="timeline-door-chip">
                <DoorChipFace chip={chip} />
              </span>
            ),
          })}
      interactions={interactions}
      itemKey={item.key}
      label={chip?.label ?? item.label}
      menu={menu}
      {...(onApplied === undefined ? {} : { onApplied })}
    >
      <button
        {...mark}
        {...hintProps(undefined, mark?.['aria-description'], name)}
        aria-label={name}
        className={
          chip === undefined && stands.kind === 'door'
            ? 'timeline-chip live-chip live-chip-text-face'
            : 'timeline-chip live-chip'
        }
        data-live-part={stands.kind}
        type="button"
      >
        {face}
      </button>
    </VerbPicker>
  );
  return item.anchor === undefined ? (
    picker
  ) : (
    <span {...findingAnchor(item.anchor)} className="live-chip-anchor">
      {picker}
    </span>
  );
}

/** One live thing: its chip opens the list of its verbs. */
function LiveItemChip({
  announce,
  artRoom,
  interactions,
  item,
  menu,
  onApplied,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly item: WorkspaceLiveItem;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  /** Called once a verb's rows are added, or a staged verb's dialog opens. */
  readonly onApplied?: (staged?: true) => void;
}) {
  const findingMark = useFindingMark();
  const findingAnchor = useFindingAnchor();
  const mark = combinedMark(item.findingOwners.map((owner) => findingMark(owner, 'place')));
  const icon = liveThingIcon(item, artRoom);
  const name = item.locked ? `${item.label}, locked` : item.label;
  const badge =
    item.object === undefined
      ? pickupSourceBadgeIcon(item.sourceFamily, item.challengeSwitchKind)
      : undefined;
  const face = (
    <>
      {icon === undefined ? (
        <span className="live-chip-text">{item.label}</span>
      ) : (
        <ArtworkIcon className="artwork-label-icon" source={icon} />
      )}
      {badge === undefined ? null : (
        <img alt="" aria-hidden="true" className="corner-badge timeline-source-badge" src={badge} />
      )}
      {item.place === undefined ? null : (
        <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
          {item.place.badge}
        </span>
      )}
      {item.reward?.devotionRole === undefined ? null : (
        <DevotionHeart role={item.reward.devotionRole} />
      )}
      {item.locked ? <IconToggleLock /> : null}
    </>
  );
  const className =
    icon === undefined ? 'timeline-chip live-chip live-chip-text-face' : 'timeline-chip live-chip';
  // A thing standing for a row off the Timeline is where that row's findings lead.
  const anchored = (node: ReactElement) =>
    item.anchor === undefined ? (
      node
    ) : (
      <span {...findingAnchor(item.anchor)} className="live-chip-anchor">
        {node}
      </span>
    );
  return anchored(
    <VerbPicker
      announce={announce}
      artRoom={artRoom}
      interactions={interactions}
      itemKey={item.key}
      label={item.label}
      menu={menu}
      {...(onApplied === undefined ? {} : { onApplied })}
    >
      <button
        {...mark}
        {...hintProps(undefined, mark?.['aria-description'], name)}
        aria-label={name}
        className={className}
        type="button"
      >
        {face}
      </button>
    </VerbPicker>,
  );
}

/** The live things of one point, by group: Required, Optional, then Objects, named but unlabelled. */
function LiveGroups({
  announce,
  artRoom,
  gap,
  interactions,
  items,
  label,
  menu,
  onApplied,
  partChip,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  /** The gap its picks insert at, where a decision being filled is drawn. */
  readonly gap: number;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly partChip?: LivePartChip | undefined;
  readonly items: readonly WorkspaceLiveItem[];
  readonly label: string;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  readonly onApplied?: (staged?: true) => void;
}) {
  const publish = useContext(RowDraftContext);
  const atGap = useCallback(
    (draft: RowDraft | undefined) => publish?.(draft === undefined ? undefined : { ...draft, gap }),
    [gap, publish],
  );
  const groups = (['required', 'optional', 'object'] as const)
    .map((group) => ({ group, items: items.filter((item) => item.group === group) }))
    .filter((entry) => entry.items.length > 0);
  return (
    <RowDraftContext.Provider value={publish === undefined ? undefined : atGap}>
      <span aria-label={label} className="live-row-groups" role="group">
        {groups.map(({ group, items: grouped }) => (
          <span
            aria-label={groupNames[group]}
            className="live-row-group"
            data-live-group={group}
            key={group}
            role="group"
          >
            {grouped.map((item) =>
              item.stands === undefined ? (
                <LiveItemChip
                  announce={announce}
                  artRoom={artRoom}
                  interactions={interactions}
                  item={item}
                  key={item.key}
                  menu={menu}
                  {...(onApplied === undefined ? {} : { onApplied })}
                />
              ) : (
                <LivePartChip
                  announce={announce}
                  artRoom={artRoom}
                  chip={partChip?.(item.stands, gap)}
                  interactions={interactions}
                  item={item}
                  key={item.key}
                  menu={menu}
                  stands={item.stands}
                  {...(onApplied === undefined ? {} : { onApplied })}
                />
              ),
            )}
          </span>
        ))}
      </span>
    </RowDraftContext.Provider>
  );
}

/**
 * The live row at the walk's frontier: the things the room has live there, by group. A
 * thing's chip lists its verbs; choosing one adds its row here.
 */
export function LiveRow({
  announce,
  artRoom,
  interactions,
  live,
  partChip,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive;
  /** Each door's and wheel offer's chip as it stands at a gap. */
  readonly partChip?: LivePartChip | undefined;
}) {
  const edited = useTimelineVerbApplied({ kind: 'gap', index: live.frontier });
  if (live.adds.length === 0) return null;
  return (
    <TimelineRow
      className="timeline-live-row"
      data-live-gap={live.frontier}
      kind="insertion"
      label={
        <>
          <span aria-hidden="true" className="live-row-lead">
            Next
          </span>
          <LiveGroups
            announce={announce}
            artRoom={artRoom}
            gap={live.frontier}
            interactions={interactions}
            items={live.adds}
            label="Next"
            menu={live.menuAt({ kind: 'gap', index: live.frontier })}
            partChip={partChip}
            {...(edited === undefined ? {} : { onApplied: edited })}
          />
        </>
      }
    />
  );
}

/**
 * The `+` on the spine above a row: the things that can be inserted at the gap before it, as
 * the live row shows them, then Reset from here. Absent where the gap offers nothing.
 */
export function TimelineGapControl({
  announce,
  artRoom,
  gap,
  interactions,
  live,
  partChip,
}: {
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly gap: WorkspaceLiveGap | undefined;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive;
  /** Each door's and wheel offer's chip as it stands at a gap. */
  readonly partChip?: LivePartChip | undefined;
}) {
  const executeIntent = useCommandIntent();
  const [open, setOpen] = useState(false);
  const edited = useTimelineVerbApplied({ kind: 'gap', index: gap?.index ?? -1 });
  if (gap === undefined || (gap.adds.length === 0 && gap.reset === undefined)) return null;
  const reset = gap.reset;
  return (
    <Popover.Root onOpenChange={setOpen} open={open}>
      <Popover.Trigger asChild>
        <button
          aria-label="Insert here"
          className="timeline-gap-control"
          data-live-gap={gap.index}
          type="button"
        >
          <svg aria-hidden="true" className="action-icon" viewBox="0 0 10 10">
            <path d="M5 1.5v7M1.5 5h7" />
          </svg>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          aria-label="Insert here"
          className="timeline-gap-menu"
          collisionPadding={12}
          side="right"
          sideOffset={8}
        >
          {gap.adds.length === 0 ? null : (
            <LiveGroups
              announce={announce}
              artRoom={artRoom}
              gap={gap.index}
              interactions={interactions}
              items={gap.adds}
              label="Insert here"
              menu={live.menuAt({ kind: 'gap', index: gap.index })}
              partChip={partChip}
              onApplied={(staged) => {
                setOpen(false);
                edited?.(staged);
              }}
            />
          )}
          {reset === undefined ? null : (
            <button
              aria-label="Reset from here"
              className="timeline-gap-reset"
              onClick={() => {
                setOpen(false);
                executeIntent(reset);
                announce('Rows after this point removed.');
              }}
              type="button"
            >
              <ActionIcon name="resetAfter" />
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
