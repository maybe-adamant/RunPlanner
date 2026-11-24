import iconCodexFoesSurface from './assets/CodexFoesSurface.webp';
import iconCodexFoesUnderworld from './assets/CodexFoesUnderworld.webp';

/** Combat room icons by catalog biome key; `null` marks a key with no icon yet. */
export const combatRoomArtwork: Readonly<Record<string, string | null>> = {
  F: iconCodexFoesUnderworld,
  G: iconCodexFoesUnderworld,
  H: iconCodexFoesUnderworld,
  I: iconCodexFoesUnderworld,
  N: iconCodexFoesSurface,
  O: iconCodexFoesSurface,
  P: iconCodexFoesSurface,
  Q: iconCodexFoesSurface,
};

/** The look of a combat room's icon a badge standing for it takes: Underworld's warm foes, the Surface's teal ones. */
export const combatRoomTone: Readonly<Record<string, 'underworld' | 'surface'>> = {
  F: 'underworld',
  G: 'underworld',
  H: 'underworld',
  I: 'underworld',
  N: 'surface',
  O: 'surface',
  P: 'surface',
  Q: 'surface',
};
