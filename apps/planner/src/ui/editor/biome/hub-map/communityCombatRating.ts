/**
 * The player community's difficulty rating of each Hub combat room's fight:
 * how good it is to take. It is community opinion, not game data, so it stays
 * planner presentation and never enters the catalog.
 */
export type CommunityCombatRating = 'Perfect' | 'Good' | 'Bad';

/** The community rating of each Hub combat slot's room, by declared slot identity. */
const ratings: Readonly<Record<string, CommunityCombatRating>> = Object.freeze({
  combat12: 'Perfect',
  combat17: 'Perfect',
  combat02: 'Good',
  combat04: 'Good',
  combat14: 'Good',
  combat22: 'Good',
  combat05: 'Good',
  combat08: 'Good',
  combat07: 'Good',
  combat06: 'Good',
  combat23: 'Good',
  combat03: 'Good',
  combat11: 'Bad',
  combat19: 'Bad',
  combat09: 'Bad',
  combat20: 'Bad',
  combat13: 'Bad',
  combat10: 'Bad',
  combat21: 'Bad',
  combat18: 'Bad',
  combat15: 'Bad',
  combat16: 'Bad',
  combat01: 'Bad',
});

export function communityCombatRating(hubSlotKey: string): CommunityCombatRating | undefined {
  return ratings[hubSlotKey];
}
