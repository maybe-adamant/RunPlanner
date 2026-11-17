import type { Catalog, ResourceFamily } from '@run-planner/engine/catalog-schema';
import type { ResourcePlacementLegality } from '@run-planner/engine/simulation';
import type { WorkspaceResourceNote } from '@planner/projections/structured-workspace/contract';
import { resourceFamilyLabel } from './resource-labels';

/** The note of a placed success that holds only on the realm's previous run; not a finding. */
export function projectResourcePlacementNote(
  catalog: Catalog,
  family: ResourceFamily,
  element: 'Fire' | 'Air' | 'Earth' | 'Water' | undefined,
  legality: ResourcePlacementLegality | undefined,
): WorkspaceResourceNote | undefined {
  const condition = legality?.condition;
  if (condition === undefined) return undefined;
  const room = catalog.rooms.byKey[condition.enteredRoomKey]?.label ?? condition.enteredRoomKey;
  // The condition reads the biome's seed for a Shovel point and its ore for a Pickaxe point.
  const gathered = condition.family === 'Shovel' ? 'seed' : 'ore';
  return Object.freeze({
    title: `${element ?? resourceFamilyLabel(family)} here depends on your previous ${condition.realm} run`,
    description: `It must have reached the ${room} room without gaining this biome's ${gathered}.`,
  });
}
