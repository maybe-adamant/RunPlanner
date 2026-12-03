import { describe, expect, it } from 'vitest';
import { createOccurrenceId, type ProjectDocument } from '@run-planner/engine/authored-project';
import type {
  WorkspaceDevotionRole,
  WorkspaceOccurrenceWorkbenchNode,
} from '@planner/projections/structured-workspace';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';
import { galleryCases } from '@planner-test/support/gallery/cases';
import { buildGalleryProject } from '@planner-test/support/gallery/galleryCase';

/**
 * A Trial room as the planner shows it: each row names its own god, and the pick's hearts never
 * reach back in time. The entry pickups' spawn carries none, the taken god's Collect row the
 * whole heart, the god that remains the broken one from its after-combat spawn onward.
 */
const trialRoom = createOccurrenceId('surface-o-devotion');

function caseProject(id: string): ProjectDocument {
  const entry = galleryCases.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`no gallery case ${id}`);
  return buildGalleryProject(entry);
}

function roomOf(project: ProjectDocument) {
  const node = projectStructuredWorkspaceFixture(project)
    .workspace.route.biomes.find((biome) => biome.biomeKey === 'O')
    ?.nodes.find(
      (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === trialRoom,
    );
  if (node?.room.roomActions === undefined) throw new Error('the Trial room is not projected');
  return node.room.roomActions;
}

/** A Trial pickup's role from its action key; undefined for any other thing. */
function trialRole(actionKey: string): string | undefined {
  const reference = JSON.parse(actionKey) as unknown[];
  return reference[0] === 'interactIncomingReward' ? String(reference.at(-1)) : undefined;
}

type Side = WorkspaceDevotionRole | 'none';
const side = (reward: { readonly devotionRole?: WorkspaceDevotionRole } | undefined): Side =>
  reward?.devotionRole ?? 'none';

/** Each placed Trial row as "role: name side". */
function rows(project: ProjectDocument) {
  return roomOf(project).rows.flatMap((row) => {
    const role = trialRole(row.key);
    return role === undefined || row.rank === null
      ? []
      : [`${role}: ${row.labelParts?.name} ${side(row.labelParts?.reward)}`];
  });
}

/** Each Spawned line's Trial gods as "moment role side", in Timeline order. */
function spawned(project: ProjectDocument) {
  const timeline = roomOf(project).timeline;
  return [...timeline.entries, ...(timeline.notReached ?? [])].flatMap((entry) =>
    entry.kind !== 'spawned'
      ? []
      : entry.groups.flatMap((group) =>
          group.items.flatMap((item) => {
            const role = trialRole(item.actionKey);
            return role === undefined ? [] : [`${entry.moment} ${role} ${side(item.reward)}`];
          }),
        ),
  );
}

/** The Trial gods live at each gap and the frontier, as "role side". */
function live(project: ProjectDocument) {
  const room = roomOf(project).live!;
  const gods = (items: (typeof room)['items']) =>
    items.flatMap((item) => {
      const role =
        item.reference?.kind === 'interactIncomingReward'
          ? item.reference.acquisitionRole
          : undefined;
      return role === undefined ? [] : [`${role} ${side(item.reward)}`];
    });
  return [...room.gaps.map((gap) => gods(gap.items)), gods(room.items)];
}

/** The Trial gods on the map at each moment, as "role side". */
function mapped(project: ProjectDocument) {
  const map = roomOf(project).live!.map.load()!;
  return map.moments.map((moment) =>
    moment.things.flatMap((thing) => {
      const role =
        thing.reference?.kind === 'interactIncomingReward'
          ? thing.reference.acquisitionRole
          : undefined;
      return role === undefined ? [] : [`${role} ${side(thing.reward)}`];
    }),
  );
}

describe('a Trial room’s gods and the pick’s hearts', () => {
  it('names each row’s own god and marks the chosen row whole, the remaining god’s row broken', () => {
    expect(rows(caseProject('trial-as-saved'))).toEqual([
      'lootA: Ares chosen',
      'remainingGod: Hephaestus spurned',
    ]);
    expect(rows(caseProject('trial-took-lootb'))).toEqual(['lootB: Hephaestus chosen']);
  });

  it('marks no entry spawn, and the remaining god broken from its after-combat spawn', () => {
    const project = caseProject('trial-took-loota');
    expect(spawned(project)).toEqual([
      'roomEntered lootA none',
      'roomEntered lootB none',
      'encounterEnd remainingGod spurned',
    ]);
    // Live and on the map: the entry gods before the pick bear no heart; once spawned after
    // combat, the remaining god bears the broken one.
    for (const shown of [live(project).flat(), mapped(project).flat()]) {
      expect(shown.filter((god) => god.startsWith('loot') && !god.endsWith(' none'))).toEqual([]);
      expect(shown).toContain('remainingGod spurned');
    }
  });

  it('offers both gods again, with no hearts, once the taken row is deleted', () => {
    const project = caseProject('trial-deleted-taken');
    // The god that remains names no god until one is taken.
    expect(rows(project)).toEqual(['remainingGod: Trial · Ares / Hephaestus none']);
    expect(spawned(project)).toEqual(['roomEntered lootA none', 'roomEntered lootB none']);
    expect(live(project).at(-1)).toEqual(['lootA none', 'lootB none']);
    // Collecting the other god makes it the pick.
    expect(rows(caseProject('trial-deleted-then-other'))).toEqual([
      'lootB: Hephaestus chosen',
      'remainingGod: Ares spurned',
    ]);
  });
});
