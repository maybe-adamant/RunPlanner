import { describe, expect, it } from 'vitest';

import { sideSplits } from '../src/wheels';

describe("splitting a mixed-side ship's Left and Right uses among its wheels", () => {
  it('lists every split once, the Left picks first in setup order first', () => {
    expect(sideSplits(2, 1)).toEqual([
      [1, 2],
      [2, 1],
    ]);
    expect(sideSplits(3, 1)).toEqual([
      [1, 2, 2],
      [2, 1, 2],
      [2, 2, 1],
    ]);
    expect(sideSplits(3, 2)).toEqual([
      [1, 1, 2],
      [1, 2, 1],
      [2, 1, 1],
    ]);
  });
});
