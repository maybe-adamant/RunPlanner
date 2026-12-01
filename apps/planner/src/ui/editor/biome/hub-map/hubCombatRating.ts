/**
 * Each Hub combat room's encounter size: the game's encounter set for the room
 * (smaller, default or bigger) and the wave range that set generates. A test
 * pins every slot to its room's encounter set in the catalog.
 */
export type HubCombatRating = 'small' | 'normal' | 'large';

/** Every rating, smallest first, as the Hub map's key lists them. */
export const hubCombatRatings = [
  'small',
  'normal',
  'large',
] as const satisfies readonly HubCombatRating[];

const labels: Readonly<Record<HubCombatRating, string>> = Object.freeze({
  small: 'Small · 1–2 waves',
  normal: 'Normal · 1–2 waves',
  large: 'Large · 2–3 waves',
});

export function hubCombatRatingLabel(rating: HubCombatRating): string {
  return labels[rating];
}

/** The rating of each Hub combat slot's room, by declared slot identity. */
const ratings: Readonly<Record<string, HubCombatRating>> = Object.freeze({
  combat12: 'small',
  combat17: 'small',
  combat02: 'normal',
  combat03: 'normal',
  combat04: 'normal',
  combat05: 'normal',
  combat06: 'normal',
  combat07: 'normal',
  combat08: 'normal',
  combat14: 'normal',
  combat22: 'normal',
  combat23: 'normal',
  combat01: 'large',
  combat09: 'large',
  combat10: 'large',
  combat11: 'large',
  combat13: 'large',
  combat15: 'large',
  combat16: 'large',
  combat18: 'large',
  combat19: 'large',
  combat20: 'large',
  combat21: 'large',
});

export function hubCombatRating(hubSlotKey: string): HubCombatRating | undefined {
  return ratings[hubSlotKey];
}
