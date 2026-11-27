import {
  encounterNpcKey,
  type CatalogCollection,
  type EncounterDefinition,
  type NpcDeclaration,
} from '@run-planner/engine/catalog-schema';

import { createCollection, optionalShortLabel, requireNonEmpty } from './common';
import { fail } from './errors';

/** The NPCs, each named; every encounter the player talks to presents a declared one. */
export function normalizeNpcs(
  raw: readonly NpcDeclaration[],
  encounterDefinitions: CatalogCollection<EncounterDefinition>,
): CatalogCollection<NpcDeclaration> {
  const npcs = createCollection(
    raw.map((npc, index) => {
      const path = `npcs[${index}]`;
      const label = requireNonEmpty(npc.label, `${path}.label`);
      return Object.freeze({
        key: requireNonEmpty(npc.key, `${path}.key`),
        label,
        ...optionalShortLabel(npc.shortLabel, label, `${path}.shortLabel`),
      });
    }),
    'npcs',
    (npc) => npc.key,
  );
  for (const definition of encounterDefinitions.values) {
    const npcKey = encounterNpcKey(definition);
    if (npcKey !== undefined && npcs.byKey[npcKey] === undefined)
      fail(`encounterDefinitions.${definition.key}`, `presents undeclared NPC ${npcKey}`);
    if (
      npcKey === undefined &&
      (definition.traitOfferProducer !== undefined || definition.requiresInteraction === true)
    )
      fail(`encounterDefinitions.${definition.key}`, 'is talked to but presents no NPC');
  }
  return npcs;
}
