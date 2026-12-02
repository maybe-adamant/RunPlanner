import { stableHash } from '../../../authored-project/stable-hash';

/**
 * The order in which a generation stage tries its alternatives. `weight`
 * gives each alternative's native odds; only a seeded chooser reads it.
 */
export type StageChooser = <T>(
  alternatives: readonly T[],
  weight: (alternative: T, index: number) => number,
) => readonly T[];

/** Declaration order: the search stops at the first supported terminal. */
export const firstSupportedChooser: StageChooser = (alternatives) => alternatives;

/**
 * A game-like draw: each stage tries its alternatives in a weighted random
 * order from a PRNG keyed by the seed, so the first path is a native sample
 * and a structural dead end falls to the next sampled alternative.
 * Same seed, same calls: same draw.
 */
export function seededStageChooser(seed: string): StageChooser {
  const random = seededRandom(seed);
  return (alternatives, weight) => {
    if (alternatives.length < 2) return alternatives;
    const pending = alternatives.map((alternative, index) => ({
      alternative,
      weight: Math.max(0, weight(alternative, index)),
    }));
    const ordered: (typeof alternatives)[number][] = [];
    while (pending.length > 0) {
      const total = pending.reduce((sum, entry) => sum + entry.weight, 0);
      // Zero-weight alternatives follow the weighted ones in declaration order.
      let at = 0;
      if (total > 0) {
        let roll = random() * total;
        at = pending.findIndex((entry) => entry.weight > 0 && (roll -= entry.weight) < 0);
        if (at < 0) at = pending.findLastIndex((entry) => entry.weight > 0);
      }
      ordered.push(pending.splice(at, 1)[0]!.alternative);
    }
    return ordered;
  };
}

/** A uniform [0, 1) stream keyed by the seed: same seed, same stream. */
export function seededRandom(seed: string): () => number {
  return mulberry32(stableHash(seed));
}

/** A uniform draw over the alternatives. */
export const uniform = () => 1;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
