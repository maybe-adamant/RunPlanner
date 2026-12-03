import { Fragment } from 'react';

import type {
  WorkspaceRoomActionRow,
  WorkspaceSpawnCopy,
  WorkspaceSpawnGroup,
  WorkspaceSpawnSource,
  WorkspaceSpawnedItem,
} from '@planner/projections/structured-workspace';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { roomActionIcon, sourceFamilyIcon, type ArtRoom } from '@planner/ui/artwork/roomArtwork';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { pickupSourceBadgeIcon } from '@planner/ui/artwork/sourceBadgeArtwork';
import { IconToggleLock } from '@planner/ui/controls/IconToggle';
import { DevotionHeart } from './RowRewardName';
import { TimelineRow } from './TimelineRow';
import { actionRowElement, focusActionRow } from './placedRow';

function SpawnedItemChip({
  artRoom,
  copy,
  item,
  row,
  source,
  unknown = false,
}: {
  readonly artRoom: ArtRoom;
  /** A copy's chip shows its source and the doubled count instead of the item. */
  readonly copy?: WorkspaceSpawnSource;
  readonly item: WorkspaceSpawnedItem;
  readonly row: WorkspaceRoomActionRow | undefined;
  /** What created the item, as a badge on the chip's bottom corner. */
  readonly source?: WorkspaceSpawnSource | undefined;
  /** The item waits on a pick not made yet: an empty chip. */
  readonly unknown?: boolean;
}) {
  if (unknown)
    return (
      <span aria-label="Not chosen yet" className="timeline-chip" data-unknown role="img">
        <span aria-hidden="true" className="timeline-chip-unknown">
          ?
        </span>
      </span>
    );
  const devotionRole = copy === undefined ? item.reward?.devotionRole : undefined;
  const sided =
    devotionRole === 'chosen'
      ? `${item.label} · Chosen`
      : devotionRole === 'spurned'
        ? `${item.label} · Spurned`
        : item.label;
  const shown =
    copy !== undefined
      ? `${copy.name} copy of ${item.label}`
      : item.place === undefined
        ? sided
        : `${sided} · ${item.place.label}`;
  // The lock badge is drawn only; its name says it.
  const name = item.locked ? `${shown}, locked` : shown;
  const sourceBadge =
    source === undefined
      ? undefined
      : pickupSourceBadgeIcon(source.family, source.challengeSwitchKind);
  // An item whose reward is not known yet reads as unknown, never as its source: the badge names that.
  const icon =
    copy !== undefined
      ? sourceFamilyIcon(copy.family)
      : item.reward !== undefined
        ? offerIcon(item.reward.offer)
        : row === undefined
          ? undefined
          : roomActionIcon(row.reference, artRoom, row.sourceFamily, row.challengeSwitchKind);
  const face = (
    <>
      {icon === undefined ? (
        <span aria-hidden="true" className="timeline-chip-unknown">
          ?
        </span>
      ) : (
        <ArtworkIcon className="artwork-label-icon" source={icon} />
      )}
      {copy === undefined ? null : (
        <span aria-hidden="true" className="spawn-copy-count">
          ×2
        </span>
      )}
      {sourceBadge === undefined ? null : (
        <img
          alt=""
          aria-hidden="true"
          className="corner-badge timeline-source-badge"
          src={sourceBadge}
        />
      )}
      {item.place === undefined ? null : (
        <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
          {item.place.badge}
        </span>
      )}
      {devotionRole === undefined ? null : <DevotionHeart role={devotionRole} />}
      {item.locked ? <IconToggleLock /> : null}
    </>
  );
  const className = copy === undefined ? 'timeline-chip' : 'timeline-chip spawn-copy-chip';
  // Still on the ground, it is taken from the live row.
  if (!item.placed)
    return (
      <span
        aria-label={name}
        className={className}
        data-spawn-locked={item.locked}
        data-spawn-participation={item.participation}
        role="img"
      >
        {face}
      </span>
    );
  return (
    <button
      aria-label={name}
      className={className}
      data-spawn-locked={item.locked}
      data-spawn-participation={item.participation}
      data-spawn-placed
      onClick={(event) => {
        const placed = actionRowElement(event.currentTarget, item.actionKey);
        if (placed !== null) focusActionRow(placed);
      }}
      type="button"
    >
      {face}
    </button>
  );
}

function SpawnGroup({
  artRoom,
  group,
  rows,
  unknown,
}: {
  readonly artRoom: ArtRoom;
  readonly group: WorkspaceSpawnGroup;
  readonly rows: readonly WorkspaceRoomActionRow[];
  readonly unknown: boolean;
}) {
  const items = group.items.map((item) => (
    <SpawnedItemChip
      artRoom={artRoom}
      item={item}
      key={item.key}
      row={rows.find((candidate) => candidate.key === item.actionKey)}
      source={group.source}
      unknown={unknown}
    />
  ));
  if (group.source === undefined) return <>{items}</>;
  // Each item's badge shows the source; the group only names it.
  return (
    <span aria-label={group.source.name} className="spawned-loot-group" role="group">
      {items}
    </span>
  );
}

/** What the game spawned, grouped by what spawned it, its items as chips in spawn order. */
export function SpawnedLootRow({
  artRoom,
  groups,
  label,
  rows,
  source,
  underCause,
  unknown = false,
  unlocks,
}: {
  /** The room the loot spawned in. */
  readonly artRoom: ArtRoom;
  readonly groups: readonly WorkspaceSpawnGroup[];
  readonly label: string;
  readonly rows: readonly WorkspaceRoomActionRow[];
  /** Spawned by its source action's settlement, under that action's row. */
  readonly source?: true;
  /** What is spawned waits on its source's pick, not made yet. */
  readonly unknown?: boolean;
  /** Lists locked loot as it becomes takeable. */
  readonly unlocks?: true;
  /** Stands right under the marker that caused it. */
  readonly underCause?: true;
}) {
  return (
    <TimelineRow
      aria-label={label}
      notice
      data-spawned-loot={source ? 'action' : unlocks ? 'unlocks' : 'moment'}
      hooked={source === true || underCause === true}
      editors={
        <span className="timeline-chip-group spawned-loot-groups">
          {groups.map((group, index) => (
            <Fragment key={group.key}>
              {index === 0 ? null : (
                <span aria-hidden="true" className="spawned-loot-separator">
                  ·
                </span>
              )}
              <SpawnGroup artRoom={artRoom} group={group} rows={rows} unknown={unknown} />
            </Fragment>
          ))}
        </span>
      }
      kind="continuation"
      label={<strong className="timeline-line-verb">{label}</strong>}
    />
  );
}

/** Sea Star's copies of a row's pickup, each a chip that leads to the copy's collect. */
export function SpawnCopyChips({
  artRoom,
  copies,
  rows,
}: {
  readonly artRoom: ArtRoom;
  readonly copies: readonly WorkspaceSpawnCopy[];
  readonly rows: readonly WorkspaceRoomActionRow[];
}) {
  if (copies.length === 0) return null;
  return (
    <span className="spawn-copies">
      {copies.map((copy) => (
        <SpawnedItemChip
          artRoom={artRoom}
          copy={copy.source}
          item={copy.item}
          key={copy.key}
          row={rows.find((candidate) => candidate.key === copy.item.actionKey)}
        />
      ))}
    </span>
  );
}
