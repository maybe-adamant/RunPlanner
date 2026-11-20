import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import {
  candidateRoomIcon,
  liveMapFoeIcon,
  workspaceRoomIcon,
  occurrenceRoomIcon,
} from '@planner/projections/structured-workspace/presentation/room-icon';
import { combatRoomArtwork } from '@planner/ui/artwork/combat-rooms/combatRoomArtwork';
import { npcArtwork } from '@planner/ui/artwork/npcs/npcArtwork';
import { roomKindIcon } from '@planner/ui/editor/biome/roomIcon';

describe('occurrence room icon', () => {
  it('names an unentered miniboss room by its fixed encounter', () => {
    const declaration = catalog.rooms.byKey['G_MiniBoss02'];
    if (declaration === undefined) throw new Error('G_MiniBoss02 is not declared');
    expect(
      occurrenceRoomIcon({
        catalog,
        biomeKey: 'G',
        declaration,
        encounterPhases: [],
        roomLocal: { kind: 'none' },
      }),
    ).toEqual({ kind: 'miniboss', encounterDefinitionKey: 'MiniBossCrawler' });
  });

  it('shows an Opening by its fight, or as an empty room where it has none', () => {
    const declaration = catalog.rooms.byKey['F_Opening01'];
    if (declaration === undefined) throw new Error('F_Opening01 is not declared');
    expect(candidateRoomIcon(catalog, 'F', declaration)).toEqual({ kind: 'combat', biomeKey: 'F' });
    expect(
      workspaceRoomIcon({
        biomeKey: 'F',
        declaration,
        encounter: { encounterDefinitionKey: 'OpeningEmpty', nonCombat: true },
        shop: false,
      }),
    ).toEqual({ kind: 'empty', biomeKey: 'F' });
  });

  it('shows a Hub by its own room kind', () => {
    const declaration = catalog.rooms.byKey['N_Hub'];
    if (declaration === undefined) throw new Error('N_Hub is not declared');
    expect(candidateRoomIcon(catalog, 'N', declaration)).toEqual({ kind: 'hub', biomeKey: 'N' });
  });
});

describe('live map foe icon', () => {
  const biomeKeys = catalog.biomes.values.map((biome) => biome.key);
  /** Each fight a room can run, in every biome that can host it. */
  const fights = catalog.rooms.values.flatMap((declaration) =>
    declaration.encounterSlotBindings
      .flatMap((binding) =>
        binding.kind === 'set'
          ? (catalog.encounterSets.byKey[binding.encounterSetKey]?.encounterDefinitionKeys ?? [])
          : [
              binding.encounterDefinitionKey,
              ...(binding.rivalsEncounterDefinitionKey === undefined
                ? []
                : [binding.rivalsEncounterDefinitionKey]),
              ...(binding.shadowEncounterDefinitionKey === undefined
                ? []
                : [binding.shadowEncounterDefinitionKey]),
            ],
      )
      .flatMap((definitionKey) => {
        const kind = catalog.encounterDefinitions.byKey[definitionKey]?.kind;
        if (kind !== 'boss' && kind !== 'miniboss' && kind !== 'combat') return [];
        // A room set that is no biome (C, the Anomaly, Chaos) stands in its host biome.
        const hosts = biomeKeys.includes(declaration.roomSetKey)
          ? [declaration.roomSetKey]
          : biomeKeys;
        return hosts.map((biomeKey) => ({ biomeKey, declaration, kind, definitionKey }));
      }),
  );

  it('pictures every foe in every biome by an icon', () => {
    expect(fights.length).toBeGreaterThan(0);
    expect(
      fights.flatMap((fight) =>
        roomKindIcon(liveMapFoeIcon(fight)) === undefined
          ? [`${fight.declaration.gameName} ${fight.definitionKey} in ${fight.biomeKey}`]
          : [],
      ),
    ).toEqual([]);
  });

  it('pictures Zagreus by his own icon and an Anomaly by the Underworld foes', () => {
    const zagreus = fights.filter((fight) => fight.declaration.roomSetKey === 'C');
    expect(zagreus.length).toBeGreaterThan(0);
    for (const fight of zagreus)
      expect(roomKindIcon(liveMapFoeIcon(fight))).toBe(npcArtwork.Zagreus);
    const anomaly = fights.filter(
      (fight) => fight.declaration.roomSetKey === 'Anomaly' && fight.biomeKey === 'G',
    );
    expect(anomaly.length).toBeGreaterThan(0);
    for (const fight of anomaly)
      expect(roomKindIcon(liveMapFoeIcon(fight))).toBe(combatRoomArtwork.F);
  });
});
