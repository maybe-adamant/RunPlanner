import { artworkVisualShapeStyle } from './artworkVisualShape';
import type { unknownArtwork } from './unknownArtwork';

/** One icon, a pair drawn as two overlapping halves of the same slot, or the unknown `?`. */
export type ArtworkSource =
  string | readonly [string | undefined, string | undefined] | typeof unknownArtwork;

/** An icon slot that stays the same size when its icon is missing; a single icon sits on its visible centre, enlarged when its visible shape is small. */
export function ArtworkIcon({
  className,
  source,
}: {
  readonly className: string;
  readonly source: ArtworkSource | undefined;
}) {
  if (source === undefined) return <span className={className} aria-hidden="true" />;
  if (typeof source === 'string')
    return (
      <img src={source} alt="" className={className} style={artworkVisualShapeStyle(source)} />
    );
  if ('unknown' in source)
    return (
      <span className={`${className} artwork-unknown`} aria-hidden="true">
        ?
      </span>
    );
  return (
    <span className={`${className} artwork-pair`} aria-hidden="true">
      {source.map((part, index) =>
        part === undefined ? (
          <span className="artwork-pair-part" key={index} />
        ) : (
          <img src={part} alt="" className="artwork-pair-part" key={index} />
        ),
      )}
    </span>
  );
}
