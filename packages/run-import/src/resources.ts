import { createRouteAddress, type ProjectCommand } from '@run-planner/engine/authored-project';
import type { ResourceFamily } from '@run-planner/engine/catalog-schema';
import type { RunImportContext } from './import';

/**
 * A gathering tool grants its element once per run, in the room whose point
 * was used (`GrantElementFromTool`, HarvestLogic.lua). That room is the
 * family's placement, authored once it is entered.
 */
export function importResourcePlacements(context: RunImportContext): void {
  const roomIndex = context.turn();
  for (const room of context.record.rooms.slice(roomIndex, roomIndex + 1))
    for (const tool of room.toolElements ?? []) {
      const tools = context.catalog.resourceElementTools;
      const family = (Object.keys(tools) as ResourceFamily[]).find(
        (candidate) => tools[candidate] === tool,
      );
      const used = `resource:${roomIndex}:${tool}`;
      const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
      if (family === undefined || context.used.has(used) || !context.entered(occurrenceId))
        continue;
      context.used.add(used);
      const project = context.assembly().project;
      const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
      const current = project.route.resourcePlacements[family];
      if (current?.biomeKey === biomeKey && current.occurrenceId === occurrenceId) continue;
      const command: ProjectCommand = {
        kind: 'ReplaceResourcePlacement',
        route: createRouteAddress(project.route.routeKey),
        family,
        value: { biomeKey, occurrenceId },
      };
      if (!context.applyValid(command))
        context.note({
          area: 'resource',
          reason: 'refused',
          address: command.route,
          record: { roomIndex, visit: 0 },
        });
    }
}
