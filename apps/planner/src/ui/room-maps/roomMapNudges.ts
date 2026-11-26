import type { RoomMapNudges } from '@planner/projections/roomMapMarkers';

/**
 * Display-only nudges for map points whose true places on a room image stand so close to a
 * neighbour's that their marks cover each other: each image's points by id, moved in percent
 * of the unflipped image.
 */
export const roomMapNudges: Readonly<Record<string, RoomMapNudges>> = Object.freeze({
  // Shop offer0 stands on offer2's corner.
  P_PreBoss01_Shop: Object.freeze({ 744586: Object.freeze({ left: 2.5, top: -2 }) }),
});
