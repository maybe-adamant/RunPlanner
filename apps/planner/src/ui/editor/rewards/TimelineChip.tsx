import type { ReactNode } from 'react';
import type { WorkspaceTimelineChip } from '@planner/projections/structured-workspace';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';

import { timelineChipProps } from './timelineChipProps';

/** The chip's icon and its count badge. */
export function TimelineChipFace({ chip }: { readonly chip: WorkspaceTimelineChip }) {
  return (
    <>
      <ArtworkIcon className="artwork-label-icon" source={traitIcon(chip.icon)} />
      {chip.badge === undefined ? null : (
        <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
          {chip.badge}
        </span>
      )}
    </>
  );
}

/** A chip that only shows its object. */
export function TimelineChip({ chip }: { readonly chip: WorkspaceTimelineChip }) {
  return (
    <span role="img" {...timelineChipProps(chip)}>
      <TimelineChipFace chip={chip} />
    </span>
  );
}

/** A chip that only shows an object drawn by its own artwork, its name on hover. */
export function ArtworkChip({
  icon,
  label,
  rarity,
}: {
  readonly icon: ArtworkSource | undefined;
  readonly label: string;
  /** The object's rarity, ringed on the chip and told on hover. */
  readonly rarity?: string;
}) {
  return (
    <span
      {...hintProps(label, rarity === undefined ? undefined : `${rarity} rarity`, label)}
      aria-label={label}
      className="timeline-chip"
      data-chip-state="shown"
      {...(rarity === undefined ? {} : { 'data-rarity': rarity })}
      role="img"
    >
      <ArtworkIcon className="artwork-label-icon" source={icon} />
    </span>
  );
}

/**
 * An automatic outcome's chip away from its row, carrying the effect that produced it on its
 * corner; the outcome's control keeps its own name.
 */
export function SourceBadgedChip({
  children,
  source,
}: {
  readonly children: ReactNode;
  readonly source: ArtworkSource | undefined;
}) {
  return source === undefined ? (
    children
  ) : (
    <span className="source-badged-chip">
      {children}
      <ArtworkIcon className="corner-badge timeline-slot-badge chip-source-badge" source={source} />
    </span>
  );
}
