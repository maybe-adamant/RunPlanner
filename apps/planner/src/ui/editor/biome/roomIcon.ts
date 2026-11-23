import type { WorkspaceRoomIcon } from '@planner/projections/structured-workspace';
import { bossArtwork } from '@planner/ui/artwork/bosses/bossArtwork';
import { combatRoomArtwork } from '@planner/ui/artwork/combat-rooms/combatRoomArtwork';
import { emptyRoomArtwork } from '@planner/ui/artwork/empty-rooms/emptyRoomArtwork';
import { hubRoomArtwork } from '@planner/ui/artwork/hub-rooms/hubRoomArtwork';
import { minibossIcon } from '@planner/ui/artwork/encounterArtwork';
import { npcArtwork } from '@planner/ui/artwork/npcs/npcArtwork';
import { biomeIcon, fountainIcon } from '@planner/ui/artwork/roomArtwork';
import { roomObjectArtwork } from '@planner/ui/artwork/room-objects/roomObjectArtwork';

const bossIcon = (biomeKey: string): string | undefined => bossArtwork[biomeKey] ?? undefined;

/** The room's own icon: its enemies, empty scene, object, miniboss or NPC. */
export function roomKindIcon(room: WorkspaceRoomIcon): string | undefined {
  switch (room.kind) {
    case 'combat':
      return combatRoomArtwork[room.biomeKey] ?? undefined;
    case 'empty':
      return emptyRoomArtwork[room.biomeKey] ?? undefined;
    case 'hub':
      // A Hub without its own icon is shown as any room without foes.
      return hubRoomArtwork[room.biomeKey] ?? emptyRoomArtwork[room.biomeKey] ?? undefined;
    case 'fountain':
      return fountainIcon(room.biomeKey);
    case 'boss':
      return bossIcon(room.biomeKey);
    // The World Shop is Charon's; its Shop reward chip names what the room offers.
    case 'shop':
      return npcArtwork.Charon ?? undefined;
    case 'chaos':
      return npcArtwork.Chaos ?? undefined;
    case 'contract':
      return npcArtwork.Zagreus ?? undefined;
    case 'keepsakeRack':
      return roomObjectArtwork.keepsakeRack ?? undefined;
    case 'nextBiome':
      return biomeIcon(room.biomeKey);
    case 'miniboss':
      return room.encounterDefinitionKey === undefined
        ? undefined
        : minibossIcon(room.encounterDefinitionKey);
    case 'story':
      return room.npcKey === undefined ? undefined : (npcArtwork[room.npcKey] ?? undefined);
  }
}
