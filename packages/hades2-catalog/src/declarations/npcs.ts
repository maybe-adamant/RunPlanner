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

// Portraits fill their frame edge to edge, so they are declared at the padded size of silhouette art.
const portraitFill = 0.85;

/** The room guide's icon of each NPC: their keepsake portrait; heights and widths count pixels above 25% alpha. */
export const npcGuideIcons = {
  Arachne: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Arachne',
    visibleHeight: Math.round(59 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Artemis: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Artemis',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Athena: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Athena',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Chaos: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Chaos',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Circe: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Circe',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Dionysus: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Dionysus',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Echo: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Echo',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Eris: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Eris',
    visibleHeight: Math.round(59 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Hades: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\HadesPersephone',
    visibleHeight: Math.round(58 / portraitFill),
    visibleWidth: Math.round(60 / portraitFill),
  },
  Heracles: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Heracles',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Icarus: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Icarus',
    visibleHeight: Math.round(59 / portraitFill),
    visibleWidth: Math.round(60 / portraitFill),
  },
  Medea: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Medea',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Narcissus: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Narcissus',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
  Nemesis: {
    texture: 'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Nemesis',
    visibleHeight: Math.round(60 / portraitFill),
    visibleWidth: Math.round(59 / portraitFill),
  },
} as const satisfies GuideIconCatalog['npcs'];
