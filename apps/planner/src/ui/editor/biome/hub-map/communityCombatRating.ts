/**
 * The player community's view of how fast each Hub combat room's fight clears.
 * It is community opinion, not game data, so it stays planner presentation and
 * never enters the catalog.
 */
export type CommunityCombatRating = 'Fast' | 'Average' | 'Slow';

/** Every rating, fastest first, as the Hub map's key lists them. */
export const communityCombatRatings = [
  'Fast',
  'Average',
  'Slow',
] as const satisfies readonly CommunityCombatRating[];

/** The community rating of each Hub combat slot's room, by declared slot identity. */
const ratings: Readonly<Record<string, CommunityCombatRating>> = Object.freeze({
  combat12: 'Fast',
  combat17: 'Fast',
  combat02: 'Average',
  combat04: 'Average',
  combat14: 'Average',
  combat22: 'Average',
  combat05: 'Average',
  combat08: 'Average',
  combat07: 'Average',
  combat06: 'Average',
  combat23: 'Average',
  combat03: 'Average',
  combat11: 'Slow',
  combat19: 'Slow',
  combat09: 'Slow',
  combat20: 'Slow',
  combat13: 'Slow',
  combat10: 'Slow',
  combat21: 'Slow',
  combat18: 'Slow',
  combat15: 'Slow',
  combat16: 'Slow',
  combat01: 'Slow',
});

export function communityCombatRating(hubSlotKey: string): CommunityCombatRating | undefined {
  return ratings[hubSlotKey];
}
