import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { hintProps } from './hint';
import { OnionArtworkIcon } from './OnionMark';
import { showTruncatedTitle } from './truncatedTitle';

/** A read-only value in a row: its icon, then its name, cut off with its full text on hover. */
export function FixedValueChip({
  badge,
  icon,
  id,
  label,
  textId,
}: {
  /** A mark on the icon's corner, such as a room's number. */
  readonly badge?: string | undefined;
  readonly icon?: ArtworkSource | undefined;
  readonly id?: string;
  readonly label: string;
  /** Lets an enclosing control name itself after the value. */
  readonly textId?: string;
}) {
  return (
    <span className="fixed-value-chip" {...(id === undefined ? {} : { id, tabIndex: -1 })}>
      {icon === undefined ? null : badge === undefined ? (
        <ArtworkIcon className="fixed-value-chip-icon" source={icon} />
      ) : (
        <span className="fixed-value-chip-badged">
          <ArtworkIcon className="fixed-value-chip-icon" source={icon} />
          <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
            {badge}
          </span>
        </span>
      )}
      <span
        className="fixed-value-chip-text"
        {...(textId === undefined ? {} : { id: textId })}
        onMouseEnter={showTruncatedTitle}
      >
        {label}
      </span>
    </span>
  );
}

/** A read-only value as its icon alone, its name on hover. */
export function FixedIconChip({
  badge,
  icon,
  name,
  onion = false,
}: {
  /** A mark on the icon's corner, such as a room's number. */
  readonly badge?: string | undefined;
  readonly icon: ArtworkSource | undefined;
  readonly name: string;
  /** The game's Onion on the icon: the Vow of Forfeit would take it. */
  readonly onion?: boolean;
}) {
  return (
    <span
      {...hintProps(name, undefined, name)}
      aria-label={name}
      className="timeline-chip"
      data-chip-state="shown"
      role="img"
    >
      <OnionArtworkIcon className="artwork-label-icon" onion={onion} source={icon} />
      {badge === undefined ? null : (
        <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
          {badge}
        </span>
      )}
    </span>
  );
}
