import { createContext, useContext } from 'react';

import type { TimelineEditPosition } from './room-map/momentAfterEdit';

/**
 * Where a Timeline row stands against its room's opening (the doors, or a Ship tab's wheel):
 * before it, from it on, or leaving. Rows outside a Timeline stand nowhere.
 */
export type TimelineMapStage = 'closed' | 'open' | 'left';

export const TimelineMapStageContext = createContext<TimelineMapStage | undefined>(undefined);

/** The moment a Timeline row belongs to, shared with the room's moment strip. */
export const TimelineMomentContext = createContext<string | undefined>(undefined);

/** Rows shown under the map at their moment: each one compact line, its label then its decisions. */
export const TimelineRowCompactContext = createContext(false);

/**
 * Told where a Timeline verb picker's edit was made, so the room's map selection follows it;
 * absent where no map is shown. A staged verb reports `staged` as its dialog opens.
 */
export const TimelineVerbAppliedContext = createContext<
  ((at: TimelineEditPosition, staged?: true) => void) | undefined
>(undefined);

/** What a Timeline verb picker at `at` reports once its edit applies. */
export function useTimelineVerbApplied(
  at: TimelineEditPosition,
): ((staged?: true) => void) | undefined {
  const applied = useContext(TimelineVerbAppliedContext);
  return applied === undefined ? undefined : (staged) => applied(at, staged);
}
