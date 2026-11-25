import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const stylesheet = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../src/ui/styles/room-workbenches.css',
);

// A room's map stacks above its controls exactly where the controls at their minimum would
// leave it less than the one map minimum, and the Hub's stacks at that same width; a container
// query cannot read that custom property, so each spells the sum out.
describe('room map stacking', () => {
  const css = readFileSync(stylesheet, 'utf8');
  const minimum = /--map-side-minimum:\s*([\d.]+rem);/.exec(css)?.[1];
  const gap = /\.room-map-columns \{[^}]*\bgap:\s*(\d+px);/.exec(css)?.[1];
  const roomGrid =
    /\n\.room-map-columns \{[^}]*grid-template-columns:\s*minmax\(([\d.]+rem), [\d.]+rem\) minmax\(var\(--map-side-minimum\), 1fr\);/.exec(
      css,
    );
  const stackingWidths = [
    ...css.matchAll(/@container room-map-workbench \(width < calc\(([^)]*)\)\)/g),
  ].map(([, sum]) => sum!.split(' + '));

  it('keeps a map beside its controls at least the minimum wide', () => {
    expect(minimum).toBeDefined();
    expect(roomGrid?.[1]).toBeDefined();
  });

  it('stacks rooms and the Hub at the controls minimum, the gap and the map minimum', () => {
    expect(stackingWidths).toHaveLength(2);
    for (const sum of stackingWidths) expect(sum).toEqual([roomGrid?.[1], gap, minimum]);
  });
});
