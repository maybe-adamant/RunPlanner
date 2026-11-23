import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import {
  arcanaIconArtwork,
  arcanaTraitArtwork,
} from '@planner/ui/controls/arcana-fear/arcanaArtwork';

describe('traitIcon', () => {
  it('maps each Arcana trait to its square icon with no stale keys', () => {
    const cards = catalog.arcanaCards.values;
    expect(Object.keys(arcanaTraitArtwork).sort()).toEqual(cards.map((c) => c.traitKey).sort());
    for (const card of cards) expect(traitIcon(card.traitKey)).toBe(arcanaIconArtwork[card.key]);
  });
});
