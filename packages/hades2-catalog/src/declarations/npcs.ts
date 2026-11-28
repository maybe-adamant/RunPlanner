import type {
  GuideIcon,
  GuideIconCatalog,
  NpcDeclaration,
} from '@run-planner/engine/catalog-schema';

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

// Portraits fill their frame edge to edge, so they are declared at the padded size of silhouette art:
// the visible box grows about the art's centre and its padding shrinks by as much, below zero.
const portraitFill = 0.85;

function portrait(
  texture: string,
  art: { height: number; width: number; padLeft: number; padRight: number },
): GuideIcon {
  const visibleWidth = Math.round(art.width / portraitFill);
  const grownLeft = Math.floor((visibleWidth - art.width) / 2);
  return {
    texture,
    visibleHeight: Math.round(art.height / portraitFill),
    visibleWidth,
    padLeft: art.padLeft - grownLeft,
    padRight: art.padRight - (visibleWidth - art.width - grownLeft),
  };
}

/**
 * The room guide's icon of each NPC: their keepsake portrait. The art's size and its
 * transparent padding in its frame count pixels above 25% alpha.
 */
export const npcGuideIcons = {
  Arachne: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Arachne', {
    height: 59,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Artemis: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Artemis', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Athena: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Athena', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Chaos: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Chaos', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Circe: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Circe', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Dionysus: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Dionysus', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Echo: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Echo', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Eris: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Eris', {
    height: 59,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Hades: portrait(
    'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\HadesPersephone',
    { height: 58, width: 60, padLeft: 0, padRight: 0 },
  ),
  Heracles: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Heracles', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Icarus: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Icarus', {
    height: 59,
    width: 60,
    padLeft: 0,
    padRight: 0,
  }),
  Medea: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Medea', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
  Narcissus: portrait(
    'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Narcissus',
    { height: 60, width: 59, padLeft: 0, padRight: 1 },
  ),
  Nemesis: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Nemesis', {
    height: 60,
    width: 59,
    padLeft: 0,
    padRight: 1,
  }),
} as const satisfies GuideIconCatalog['npcs'];
