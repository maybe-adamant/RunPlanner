import type { GuideIconCatalog, NpcDeclaration } from '@run-planner/engine/catalog-schema';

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

/** The room guide's icon of each NPC: their keepsake portrait; heights count pixels above 25% alpha. */
export const npcGuideIcons = {
  Arachne: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Arachne',
    visibleHeight: 59,
  },
  Artemis: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Artemis',
    visibleHeight: 60,
  },
  Athena: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Athena',
    visibleHeight: 60,
  },
  Chaos: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Chaos',
    visibleHeight: 60,
  },
  Circe: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Circe',
    visibleHeight: 60,
  },
  Dionysus: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Dionysus',
    visibleHeight: 60,
  },
  Echo: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Echo',
    visibleHeight: 60,
  },
  Eris: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Eris',
    visibleHeight: 59,
  },
  Hades: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\HadesPersephone',
    visibleHeight: 58,
  },
  Heracles: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Heracles',
    visibleHeight: 60,
  },
  Icarus: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Icarus',
    visibleHeight: 59,
  },
  Medea: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Medea',
    visibleHeight: 60,
  },
  Narcissus: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Narcissus',
    visibleHeight: 60,
  },
  Nemesis: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Nemesis',
    visibleHeight: 60,
  },
} as const satisfies GuideIconCatalog['npcs'];
