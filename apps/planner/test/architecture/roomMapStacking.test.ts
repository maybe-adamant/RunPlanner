import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const stylesheet = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../src/ui/styles/room-workbenches.css',
);

// A map beside its controls stacks above them exactly where it would fall below the one
// minimum; a container query cannot read that custom property, so each spells it out.
describe('room map stacking', () => {
  const css = readFileSync(stylesheet, 'utf8');
  const minimum = /--map-side-minimum:\s*([\d.]+rem);/.exec(css)?.[1];
  const gap = /\.room-map-columns \{[^}]*\bgap:\s*(\d+px);/.exec(css)?.[1];
  const stackingWidths = [
    ...css.matchAll(/@container room-map-workbench \(width < calc\(([^)]*)\)\)/g),
  ].map(([, sum]) => sum!.split(' + '));

  it.each([
    ['room', /\n\.room-map-columns \{[^}]*grid-template-columns:\s*([\d.]+rem) minmax\(0, 1fr\);/],
    [
      'Hub',
      /\n\.hub-map-columns\.room-map-columns \{[^}]*grid-template-columns:\s*([\d.]+rem) minmax\(0, 1fr\);/,
    ],
  ])('stacks a %s map where its controls and the gap leave less than the minimum', (_, grid) => {
    const controls = grid.exec(css)?.[1];
    expect(minimum).toBeDefined();
    expect(controls).toBeDefined();
    expect(stackingWidths).toContainEqual([controls, gap, minimum]);
  });

  it('derives every stacking width from the minimum', () => {
    expect(stackingWidths).toHaveLength(2);
    for (const sum of stackingWidths) expect(sum.at(-1)).toBe(minimum);
  });
});
