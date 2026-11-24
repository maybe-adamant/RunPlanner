import type { DoorPreviewArrow } from '@run-planner/engine/catalog-schema';

import iconPostBossAhead from './assets/PostBossAhead.webp';
import iconPostBossDown from './assets/PostBossDown.webp';
import iconPostBossUp from './assets/PostBossUp.webp';

/** The arrow a door draws in place of a reward, by its direction. */
export const doorArrowArtwork: Readonly<Record<DoorPreviewArrow, string>> = {
  ahead: iconPostBossAhead,
  down: iconPostBossDown,
  up: iconPostBossUp,
};
