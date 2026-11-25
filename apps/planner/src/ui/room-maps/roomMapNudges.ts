import type { RoomMapNudges } from '@planner/projections/roomMapMarkers';

/**
 * Display-only nudges for map points whose true places on a room image stand so close to a
 * neighbour's that their marks cover each other: each image's points by id, moved in percent
 * of the unflipped image.
 */
export const roomMapNudges: Readonly<Record<string, RoomMapNudges>> = Object.freeze({
  // The Chaos gate's one point sits just under Door 1.
  P_Intro: Object.freeze({ 410264: Object.freeze({ left: 0, top: 5 }) }),
  // Shop offer0 stands on offer2's corner.
  P_PreBoss01_Shop: Object.freeze({ 744586: Object.freeze({ left: 2.5, top: -2 }) }),
});
