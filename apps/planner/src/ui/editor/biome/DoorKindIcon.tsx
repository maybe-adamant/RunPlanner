import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { anomalyIcon, doorArtwork, type DoorKind } from '@planner/ui/artwork/doors/doorArtwork';

/** Each ordinary door kind's line glyph in a 16×16 box. */
const doorGlyphs = {
  // A round-topped archway with its keystone, seen leaning, on its sill.
  upright:
    'M3.81 14.64L3.81 6.55L3.91 5.57L4.22 4.59L4.72 3.67L5.39 2.84L6.18 2.16L7.07 1.64L8.00 1.33L8.93 1.23L9.82 1.36L10.61 1.69L11.28 2.23L11.78 2.93L12.09 3.77L12.19 4.70L12.19 12.80M7.16 3.48L8.84 3.11L8.60 1.20L7.40 1.46L7.16 3.48M3.09 14.80L12.91 12.64',
  // A portal lying flat on the floor.
  sitting: 'M1.40 8.6a6.60 3.43 0 1 0 13.20 0a6.60 3.43 0 1 0 -13.20 0',
  fields:
    'M8 14.6V8.4M6.2 13h3.6M6.6 11.2h2.8M8 8.4L5.4 4.2M5.4 4.2V2.2M8 8.4V2M8 8.4l2.6-4.2M10.6 4.2V2.2M6.5 6l-1.6-.6M9.5 6l1.6-.6',
} as const;

/** A door as a chip draws it: its kind's line glyph, or a special door's own art. */
export function DoorKindIcon({ kind }: { readonly kind: DoorKind }) {
  switch (kind) {
    case 'upright':
    case 'sitting':
    case 'fields':
      return (
        <svg aria-hidden="true" className="action-icon door-kind-icon" viewBox="0 0 16 16">
          <path d={doorGlyphs[kind]} />
        </svg>
      );
    case 'chaos':
      return (
        <ArtworkIcon
          className="artwork-label-icon"
          source={doorArtwork.ChaosExitDoor ?? undefined}
        />
      );
    case 'contract':
      return (
        <ArtworkIcon className="artwork-label-icon" source={doorArtwork.ZagContract ?? undefined} />
      );
    case 'anomaly':
      return <ArtworkIcon className="artwork-label-icon" source={anomalyIcon} />;
  }
}

/** A ship wheel as a line glyph in the door glyphs' style: its rim, hub and handled spokes. */
const wheelGlyph =
  'M3.8 8a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0 -8.4 0M6.7 8a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0M8 1.4V6.7M8 9.3V14.6M1.4 8H6.7M9.3 8H14.6M3.33 3.33L7.08 7.08M8.92 8.92L12.67 12.67M12.67 3.33L8.92 7.08M7.08 8.92L3.33 12.67';

/** A wheel offer's door segment, as a door chip draws its door: the wheel and its side. */
export function WheelOfferDoor({ side }: { readonly side: 'L' | 'R' | undefined }) {
  return (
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
  );
}

/** A wheel offer's compact face: the wheel, with its side where the wheel has two. */
export function WheelOfferFace({ side }: { readonly side: 'L' | 'R' | undefined }) {
  return (
    <span className="door-chip-face" data-form="compact">
      <WheelOfferDoor side={side} />
    </span>
  );
}
