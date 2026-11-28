import type { NpcDeclaration } from '@run-planner/engine/catalog-schema';

// Every character an encounter presents or a Story encounter's offer gives,
// plus Athena behind the Gorgon Amulet and Eris, whom the player talks to.
export const npcs = [
  { key: 'Arachne', label: 'Arachne' },
  { key: 'Artemis', label: 'Artemis' },
  { key: 'Athena', label: 'Athena' },
  { key: 'Chaos', label: 'Chaos' },
  { key: 'Circe', label: 'Circe' },
  { key: 'Dionysus', label: 'Dionysus' },
  { key: 'Echo', label: 'Echo' },
  { key: 'Eris', label: 'Eris' },
  { key: 'Hades', label: 'Hades' },
  { key: 'Heracles', label: 'Heracles' },
  { key: 'Icarus', label: 'Icarus' },
  { key: 'Medea', label: 'Medea' },
  { key: 'Narcissus', label: 'Narcissus' },
  { key: 'Nemesis', label: 'Nemesis' },
] as const satisfies readonly NpcDeclaration[];
