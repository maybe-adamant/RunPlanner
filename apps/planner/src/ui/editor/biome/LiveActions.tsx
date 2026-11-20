import * as Popover from '@radix-ui/react-popover';
import { useCallback, useContext, useState, type ReactElement } from 'react';

import {
  type WorkspaceInteractionCatalog,
  type WorkspaceLiveGap,
  type WorkspaceLiveItem,
  type WorkspaceLoadable,
  type WorkspaceRoomLive,
  type WorkspaceVerbMenus,
} from '@planner/projections/structured-workspace';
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
import { liveThingIcon } from './liveThingIcon';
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

/** One live thing: its chip opens the list of its verbs. */
function LiveItemChip({
  announce,
  biomeKey,
  interactions,
  item,
  menu,
  onApplied,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly item: WorkspaceLiveItem;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  /** Called once a verb's rows are added, or a staged verb's dialog opens. */
  readonly onApplied?: (staged?: true) => void;
}) {
  const findingMark = useFindingMark();
  const findingAnchor = useFindingAnchor();
  const mark = combinedMark(item.findingOwners.map((owner) => findingMark(owner, 'place')));
  const icon = liveThingIcon(item, biomeKey);
  const name = item.locked ? `${item.label}, locked` : item.label;
  const badge =
    item.object === undefined
      ? pickupSourceBadgeIcon(item.sourceFamily, item.challengeSwitchKind)
      : undefined;
  const inert = item.verbs.length === 0;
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
        <span aria-hidden="true" className="corner-badge timeline-chip-badge">
          {item.place.badge}
        </span>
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
  if (inert)
    return anchored(
      <button
        {...mark}
        {...hintProps(
          item.locked ? 'Unlocks when its fight ends.' : undefined,
          mark?.['aria-description'],
          name,
        )}
        aria-disabled
        aria-label={name}
        className={className}
        type="button"
      >
        {face}
      </button>,
    );
  return anchored(
    <VerbPicker
      announce={announce}
      biomeKey={biomeKey}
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
  biomeKey,
  gap,
  interactions,
  items,
  label,
  menu,
  onApplied,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  /** The gap its picks insert at, where a decision being filled is drawn. */
  readonly gap: number;
  readonly interactions: WorkspaceInteractionCatalog;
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
            {grouped.map((item) => (
              <LiveItemChip
                announce={announce}
                biomeKey={biomeKey}
                interactions={interactions}
                item={item}
                key={item.key}
                menu={menu}
                {...(onApplied === undefined ? {} : { onApplied })}
              />
            ))}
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
  biomeKey,
  interactions,
  live,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive;
}) {
  const edited = useTimelineVerbApplied({ kind: 'gap', index: live.frontier });
  if (live.items.length === 0) return null;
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
            biomeKey={biomeKey}
            gap={live.frontier}
            interactions={interactions}
            items={live.items}
            label="Next"
            menu={live.menuAt({ kind: 'gap', index: live.frontier })}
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
  biomeKey,
  gap,
  interactions,
  live,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly gap: WorkspaceLiveGap | undefined;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive;
}) {
  const executeIntent = useCommandIntent();
  const [open, setOpen] = useState(false);
  const edited = useTimelineVerbApplied({ kind: 'gap', index: gap?.index ?? -1 });
  if (gap === undefined || (gap.items.length === 0 && gap.reset === undefined)) return null;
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
          <span aria-hidden="true">+</span>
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
          {gap.items.length === 0 ? null : (
            <LiveGroups
              announce={announce}
              biomeKey={biomeKey}
              gap={gap.index}
              interactions={interactions}
              items={gap.items}
              label="Insert here"
              menu={live.menuAt({ kind: 'gap', index: gap.index })}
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
