import iconFountainDream01 from './assets/FountainDream01.webp';
import iconFountainDream02 from './assets/FountainDream02.webp';
import iconFountainDream03 from './assets/FountainDream03.webp';
import iconFountainErebus from './assets/FountainErebus.webp';
import iconFountainOceanus from './assets/FountainOceanus.webp';
import iconFountainOlympus from './assets/FountainOlympus.webp';
import iconFountainTartarus from './assets/FountainTartarus.webp';
import iconFountainThessaly from './assets/FountainThessaly.webp';

/** Fountain room icons by catalog biome key; `null` marks a key with no icon yet. */
export const fountainArtwork: Readonly<Record<string, string | null>> = {
  F: iconFountainErebus,
  G: iconFountainOceanus,
  // Fields' post-boss room holds the generic fountain, drawn in Tartarus art.
  H: iconFountainTartarus,
  I: iconFountainTartarus,
  N: null,
  O: iconFountainThessaly,
  P: iconFountainOlympus,
  Q: null,
};

/** Fountain icons of rooms that place their own fountain, by room game name. */
export const roomFountainArtwork: Readonly<Record<string, string>> = {
  // RoomDataDream.lua: each Dream post-boss room places its own HealthFountainDream obstacle.
  Dream_PostBoss01: iconFountainDream01,
  Dream_PostBoss02: iconFountainDream02,
  Dream_PostBoss03: iconFountainDream03,
};
