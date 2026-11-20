import type { RollFeature } from '@run-planner/engine/authored-project';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { wellArtwork } from '@planner/ui/artwork/well/wellArtwork';

/** A rolled item's icon: a Well item's artwork, or the Pool trait's. */
export function rollIcon(feature: RollFeature, key: string) {
  return feature === 'stygianWell' ? (wellArtwork[key] ?? undefined) : traitIcon(key);
}
