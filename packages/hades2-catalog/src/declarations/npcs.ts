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
 * transparent padding in its frame count drawn pixels above 25% alpha.
 */
export const npcGuideIcons = {
  Arachne: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Arachne', {
    height: 98,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Artemis: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Artemis', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Athena: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Athena', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Chaos: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Chaos', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Circe: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Circe', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Dionysus: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Dionysus', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Echo: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Echo', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Eris: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Eris', {
    height: 98,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Hades: portrait(
    'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\HadesPersephone',
    { height: 97, width: 100, padLeft: 0, padRight: 0 },
  ),
  Heracles: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Heracles', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Icarus: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Icarus', {
    height: 98,
    width: 100,
    padLeft: 0,
    padRight: 0,
  }),
  Medea: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Medea', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
  Narcissus: portrait(
    'GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Narcissus',
    { height: 100, width: 98, padLeft: 0, padRight: 2 },
  ),
  Nemesis: portrait('GUI\\Screens\\AwardMenu\\KeepsakeMaxGift\\KeepsakeMaxGift_small\\Nemesis', {
    height: 100,
    width: 98,
    padLeft: 0,
    padRight: 2,
  }),
} as const satisfies GuideIconCatalog['npcs'];
