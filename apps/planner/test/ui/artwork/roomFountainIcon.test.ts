import { describe, expect, it } from 'vitest';
import {
  fountainArtwork,
  roomFountainArtwork,
} from '@planner/ui/artwork/fountains/fountainArtwork';
import { roomActionIcon } from '@planner/ui/artwork/roomArtwork';

const useFountain = { kind: 'useFountain' } as const;

describe('room fountain icon', () => {
  it("shows a Dream post-boss room's own fountain, whichever biome it follows", () => {
    const icon = roomActionIcon(useFountain, { biomeKey: 'I', gameName: 'Dream_PostBoss02' });
    expect(icon).toBe(roomFountainArtwork.Dream_PostBoss02);
    expect(icon).not.toBe(roomFountainArtwork.Dream_PostBoss01);
  });

  it("keeps an ordinary room's biome fountain", () => {
    expect(roomActionIcon(useFountain, { biomeKey: 'F', gameName: 'F_PostBoss01' })).toBe(
      fountainArtwork.F,
    );
  });
});
