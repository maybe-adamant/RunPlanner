import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { onionSubIconArtwork } from '@planner/ui/artwork/door-sub-icons/doorSubIconArtwork';
import { hintProps } from './hint';

export const onionMarkName = 'Taken by the Vow of Forfeit';

/**
 * The game's Onion on a reward the Vow of Forfeit would take. `named` gives it its own
 * name and hover where nothing around it names it, such as a picker option.
 */
export function OnionMark({
  className,
  named = false,
}: {
  readonly className?: string;
  readonly named?: boolean;
}) {
  return named ? (
    <img
      alt={onionMarkName}
      className={`onion-mark${className === undefined ? '' : ` ${className}`}`}
      src={onionSubIconArtwork}
      {...hintProps(onionMarkName, undefined, onionMarkName)}
    />
  ) : (
    <img
      alt=""
      aria-hidden="true"
      className={`onion-mark${className === undefined ? '' : ` ${className}`}`}
      src={onionSubIconArtwork}
    />
  );
}

/**
 * A reward's icon, wearing the game's Onion on its corner where the Vow of Forfeit would take it.
 * The host takes the icon's class and box; the icon fills it and the Onion overlays it.
 */
export function OnionArtworkIcon({
  className,
  onion,
  source,
}: {
  readonly className: string;
  readonly onion: boolean;
  readonly source: ArtworkSource | undefined;
}) {
  return onion ? (
    <span className={`${className} onion-host`}>
      <ArtworkIcon className="onion-host-icon" source={source} />
      <OnionMark />
    </span>
  ) : (
    <ArtworkIcon className={className} source={source} />
  );
}
