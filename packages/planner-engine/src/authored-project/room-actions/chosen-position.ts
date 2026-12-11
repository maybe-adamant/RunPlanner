import type { Catalog } from '../../catalog-schema';
import { createBiomeAddress, type OccurrenceAddress } from '../addresses';
import type { ProjectDocument, RoomActionReference } from '../model';
import { replaceOccurrenceOrders, roomActionDomainForOccurrence } from './defaults';
import {
  assessRoomActionPlacement,
  roomActionOrderContextForOccurrence,
  roomActionPlacementRefusal,
} from './order-assessment';
import { roomActionKey } from './state';

/**
 * Actions an object command has just placed at its default position: `keys`
 * name them in the order they move together, the first to a chosen index and
 * the rest right after it.
 */
export interface PlacedRoomActions {
  readonly document: ProjectDocument;
  readonly occurrence: OccurrenceAddress;
  readonly keys: readonly string[];
}

export type ChosenRoomActionPosition =
  | { readonly kind: 'placed'; readonly document: ProjectDocument }
  | { readonly kind: 'refused'; readonly reason: string };

function frozen<T>(value: T): T {
  return Object.freeze(value);
}

function placedOrder(placed: PlacedRoomActions) {
  const plan =
    placed.document.route.routeKey === placed.occurrence.routeKey
      ? placed.document.route.biomes.find(
          (candidate) => candidate.biomeKey === placed.occurrence.biomeKey,
        )
      : undefined;
  const host = plan?.topology?.occurrences.find(
    (candidate) => candidate.occurrenceId === placed.occurrence.occurrenceId,
  );
  if (host === undefined) return undefined;
  const order = host.roomActions.order;
  const moved = placed.keys.map((key) =>
    order.find((reference) => roomActionKey(reference) === key),
  );
  if (moved.length === 0 || moved.some((reference) => reference === undefined)) return undefined;
  const keys = new Set(placed.keys);
  return {
    order,
    moved: moved as RoomActionReference[],
    remaining: order.filter((reference) => !keys.has(roomActionKey(reference))),
  };
}

/**
 * Moves the placed actions to `index` of the order they leave behind. Each
 * placed action is judged by its prefix in the room's actions as they would
 * then be; an order equal to the default placement is always accepted.
 */
export function placeRoomActionsAtChosenIndex(
  catalog: Catalog,
  placed: PlacedRoomActions,
  index: number,
): ChosenRoomActionPosition {
  const current = placedOrder(placed);
  if (current === undefined)
    return frozen({ kind: 'refused', reason: 'has no placed action to position' });
  const { order, moved, remaining } = current;
  if (!Number.isInteger(index) || index < 0 || index > remaining.length)
    return frozen({
      kind: 'refused',
      reason: `index must be an integer from 0 through ${remaining.length}`,
    });
  const next = [...remaining.slice(0, index), ...moved, ...remaining.slice(index)];
  if (next.every((reference, position) => reference === order[position]))
    return frozen({ kind: 'placed', document: placed.document });
  const document = replaceOccurrenceOrders(
    placed.document,
    new Map([
      [
        JSON.stringify([
          placed.occurrence.routeKey,
          placed.occurrence.biomeKey,
          placed.occurrence.occurrenceId,
        ]),
        frozen(next),
      ],
    ]),
  );
  const host = roomActionDomainForOccurrence(
    document,
    catalog,
    createBiomeAddress(placed.occurrence.routeKey, placed.occurrence.biomeKey),
    placed.occurrence.occurrenceId,
  );
  if (host === undefined)
    return frozen({ kind: 'refused', reason: 'has no room-action domain to position in' });
  const refusal = roomActionPlacementRefusal(
    index,
    moved[0]!,
    assessRoomActionPlacement(
      next,
      index + moved.length - 1,
      roomActionOrderContextForOccurrence(host.domain, host.occurrence),
    ),
  );
  return refusal === undefined
    ? frozen({ kind: 'placed', document })
    : frozen({ kind: 'refused', reason: refusal });
}

/**
 * Whether, in a room left as its doors open, the placed actions stand past
 * their own deadline where the command placed them by default, as anything
 * after the doors does there.
 */
function defaultPastOwnDeadline(
  catalog: Catalog,
  placed: PlacedRoomActions,
  order: readonly RoomActionReference[],
): boolean {
  const host = roomActionDomainForOccurrence(
    placed.document,
    catalog,
    createBiomeAddress(placed.occurrence.routeKey, placed.occurrence.biomeKey),
    placed.occurrence.occurrenceId,
  );
  if (host?.domain.eventGraph.leftAsDoorsOpen !== true) return false;
  const keys = new Set(placed.keys);
  const lastIndex = Math.max(
    ...order.flatMap((reference, index) => (keys.has(roomActionKey(reference)) ? [index] : [])),
  );
  return assessRoomActionPlacement(
    order,
    lastIndex,
    roomActionOrderContextForOccurrence(host.domain, host.occurrence),
  ).blockers.some(
    (blocker) => blocker.kind === 'pastDeadline' && keys.has(roomActionKey(blocker.reference)),
  );
}

/**
 * Every index of the remaining order at which the placed actions may stand,
 * ascending. The command's default is one, except in a room left as its doors
 * open where the actions would stand past their own deadline there; the
 * command still takes it.
 */
export function chosenRoomActionIndexes(
  catalog: Catalog,
  placed: PlacedRoomActions,
): readonly number[] {
  const current = placedOrder(placed);
  if (current === undefined) return frozen([]);
  const indexes: number[] = [];
  for (let index = 0; index <= current.remaining.length; index += 1) {
    const result = placeRoomActionsAtChosenIndex(catalog, placed, index);
    if (result.kind !== 'placed') continue;
    if (
      result.document === placed.document &&
      defaultPastOwnDeadline(catalog, placed, current.order)
    )
      continue;
    indexes.push(index);
  }
  return frozen(indexes);
}

/**
 * The first index of the remaining order after every other action the placed
 * actions depend on (a locked door's reroll waits on its unlock); undefined
 * while one of those is not placed.
 */
export function firstRoomActionIndexAfterDependencies(
  catalog: Catalog,
  placed: PlacedRoomActions,
): number | undefined {
  const current = placedOrder(placed);
  if (current === undefined) return undefined;
  const host = roomActionDomainForOccurrence(
    placed.document,
    catalog,
    createBiomeAddress(placed.occurrence.routeKey, placed.occurrence.biomeKey),
    placed.occurrence.occurrenceId,
  );
  if (host === undefined) return undefined;
  const active = roomActionOrderContextForOccurrence(host.domain, host.occurrence).active;
  const keys = new Set(placed.keys);
  let first = 0;
  for (const key of placed.keys)
    for (const dependency of active.get(key)?.dependencies ?? []) {
      const dependencyKey = roomActionKey(dependency.action);
      if (keys.has(dependencyKey)) continue;
      const index = current.remaining.findIndex(
        (reference) => roomActionKey(reference) === dependencyKey,
      );
      if (index < 0) return undefined;
      first = Math.max(first, index + 1);
    }
  return first;
}
