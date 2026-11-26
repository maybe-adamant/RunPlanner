import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  decodeProjectDocument,
  encodeProjectDocument,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  roomObjectAnchorSlotsForProjectEvaluationAssembly,
  settleProjectEdit,
  simulateProjectAssembly,
  type RoomAnchorSlots,
} from '@run-planner/engine/simulation';
import { settleProjectFills } from '@run-planner/engine/project-migration';
import { roomObjectAnchorPositions } from '../../src/simulation/room-layout/object-anchor-positions';
import { loadSurfaceNOPQCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadUnderworldFGHICheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  createFreshFileFProject,
  freshFileFPostbossId,
  withRetainedFreshFilePostboss,
} from '@run-planner/test-fixtures/fresh-file';

let cachedUnderworld: ProjectDocument | undefined;
const underworld = () => (cachedUnderworld ??= loadUnderworldFGHICheckpoint());
let cachedSurface: ProjectDocument | undefined;
const surface = () => (cachedSurface ??= loadSurfaceNOPQCheckpoint());

function address(project: ProjectDocument, biomeKey: string, occurrenceId: string) {
  return createOccurrenceAddress(
    createBiomeAddress(project.route.routeKey, biomeKey),
    createOccurrenceId(occurrenceId),
  );
}

function slotsOf(
  project: ProjectDocument,
  biomeKey: string,
  occurrenceId: string,
): RoomAnchorSlots {
  const slots = roomObjectAnchorSlotsForProjectEvaluationAssembly(
    catalog,
    simulateProjectAssembly(catalog, project),
    address(project, biomeKey, occurrenceId),
  );
  if (slots === undefined) throw new Error(`${occurrenceId} has no anchor slots`);
  return slots;
}

function occurrenceGameName(project: ProjectDocument, biomeKey: string, occurrenceId: string) {
  return project.route.biomes
    .find((biome) => biome.biomeKey === biomeKey)!
    .topology!.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!.gameName;
}

function apply(project: ProjectDocument, commands: readonly ProjectCommand[]): ProjectDocument {
  return commands.reduce((next, command) => applyProjectCommand(next, catalog, command), project);
}

const anchorIdsOf = (gameName: string) =>
  catalog.rooms.byKey[gameName]!.mapPoints!.challengeSwitchAnchors.map((anchor) => anchor.id);

function occurrenceOf(project: ProjectDocument, biomeKey: string, occurrenceId: string) {
  return project.route.biomes
    .find((biome) => biome.biomeKey === biomeKey)!
    .topology!.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!;
}

/** The plan as loaded with its present Shrine stored on None, which loading keeps. */
function withStoredShrineNone(
  project: ProjectDocument,
  biomeKey: string,
  occurrenceId: string,
): ProjectDocument {
  const raw = JSON.parse(encodeProjectDocument(project)) as {
    route: { biomes: { biomeKey: string; topology: { occurrences: Record<string, unknown>[] } }[] };
  };
  const occurrence = raw.route.biomes
    .find((biome) => biome.biomeKey === biomeKey)!
    .topology.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!;
  (occurrence.hermesShrine as Record<string, unknown>).anchorId = 'none';
  return decodeProjectDocument(raw, catalog);
}

const evaluate = (document: ProjectDocument) => simulateProjectAssembly(catalog, document);

/** The plan with every blank its walk reaches filled. */
function filled(project: ProjectDocument): ProjectDocument {
  return settleProjectFills({ catalog, project, evaluate }).assembly.project;
}

/** Each command as one settled edit. */
function settled(project: ProjectDocument, commands: readonly ProjectCommand[]): ProjectDocument {
  return commands.reduce(
    (next, command) =>
      settleProjectEdit({ catalog, before: evaluate(next), command, evaluate }).assembly.project,
    project,
  );
}

/** Each slot's occupant and its choices as kind[:switch kind]@landing slot. */
function layout(slots: RoomAnchorSlots) {
  return slots.slots.map((slot) => ({
    occupant: slot.occupant ?? null,
    fixed: slot.fixed,
    choices: slot.choices.map((choice) =>
      choice.kind === null
        ? null
        : `${choice.kind}${choice.switchKind === undefined ? '' : `:${choice.switchKind}`}@${String(choice.slotIndex)}`,
    ),
  }));
}

function object(slots: RoomAnchorSlots, kind: string) {
  const found = slots.objects.find((candidate) => candidate.kind === kind);
  if (found === undefined) throw new Error(`no ${kind}`);
  return found;
}

function placementFindings(project: ProjectDocument, occurrenceId: string) {
  return simulateProjectAssembly(catalog, project)
    .evaluation.findings.filter(
      (finding) =>
        finding.code.endsWith('PlacementUnavailable') &&
        'occurrenceId' in finding.origin &&
        finding.origin.occurrenceId === occurrenceId,
    )
    .map((finding) => finding.code);
}

function anchorFindings(project: ProjectDocument, occurrenceId: string) {
  return simulateProjectAssembly(catalog, project)
    .evaluation.findings.filter(
      (finding) =>
        finding.code.startsWith('roomObjectAnchor') &&
        'occurrenceId' in finding.origin &&
        finding.origin.occurrenceId === occurrenceId,
    )
    .map((finding) => ({ code: finding.code, evidence: finding.evidence }));
}

describe('room object anchor slots', () => {
  it('fills a one-anchor room with the Well or the switch, and replaces one with the other', () => {
    const project = underworld();
    const empty = slotsOf(project, 'H', 'golden-h-combat05');
    expect(empty.anchorCount).toBe(1);
    expect(empty.objects.map((candidate) => candidate.kind)).toEqual([
      'stygianWell',
      'challengeSwitch',
    ]);
    expect(layout(empty)).toEqual([
      {
        occupant: null,
        fixed: false,
        choices: [
          null,
          'stygianWell@0',
          'challengeSwitch:time@0',
          'challengeSwitch:perfectClear@0',
        ],
      },
    ]);
    const switchChoice = empty.slots[0]!.choices.find(
      (choice) => choice.kind === 'challengeSwitch',
    )!;
    expect(switchChoice.commands).toEqual([
      {
        kind: 'ReplaceChallengeSwitch',
        occurrence: address(project, 'H', 'golden-h-combat05'),
        variantKey: 'TimeChallengeSwitch_Money',
      },
    ]);

    const withWell = apply(
      project,
      empty.slots[0]!.choices.find((choice) => choice.kind === 'stygianWell')!.commands,
    );
    const full = slotsOf(withWell, 'H', 'golden-h-combat05');
    expect(object(full, 'stygianWell')).toMatchObject({ present: true, slotIndex: 0 });
    // The switch's own rules hold; only the anchor the Well took refuses it.
    expect(object(full, 'challengeSwitch').refusals).toEqual([
      { reason: 'noFreeAnchor', anchorCount: 1, occupants: ['stygianWell'] },
    ]);
    expect(object(full, 'challengeSwitch').place).toBeUndefined();
    expect(object(full, 'challengeSwitch')).toMatchObject({
      kinds: [
        { switchKind: 'time', observe: { variantKey: 'TimeChallengeSwitch_Money' } },
        { switchKind: 'perfectClear', observe: { variantKey: 'PerfectClearChallengeSwitch_Pom' } },
        { switchKind: 'elite', lock: { reason: 'kindUnavailable' } },
      ],
    });
    expect(layout(full)).toEqual([
      {
        occupant: 'stygianWell',
        fixed: false,
        choices: [
          'stygianWell@0',
          null,
          'challengeSwitch:time@0',
          'challengeSwitch:perfectClear@0',
        ],
      },
    ]);
    const owner = address(project, 'H', 'golden-h-combat05');
    expect(
      full.slots[0]!.choices.find((choice) => choice.switchKind === 'perfectClear')!.commands,
    ).toEqual([
      { kind: 'RemoveStygianWell', occurrence: owner },
      {
        kind: 'ReplaceChallengeSwitch',
        occurrence: owner,
        variantKey: 'PerfectClearChallengeSwitch_Pom',
      },
    ]);

    const replaced = apply(
      withWell,
      full.slots[0]!.choices.find((choice) => choice.switchKind === 'perfectClear')!.commands,
    );
    const after = slotsOf(replaced, 'H', 'golden-h-combat05');
    expect(object(after, 'stygianWell').present).toBe(false);
    expect(object(after, 'challengeSwitch')).toMatchObject({ present: true, slotIndex: 0 });
    expect(placementFindings(replaced, 'golden-h-combat05')).toEqual([]);
    // The present switch keeps its anchor and changes type in place.
    expect(layout(after)).toEqual([
      {
        occupant: 'challengeSwitch',
        fixed: false,
        choices: [
          'challengeSwitch:perfectClear@0',
          'challengeSwitch:time@0',
          null,
          'stygianWell@0',
        ],
      },
    ]);
    expect(
      after.slots[0]!.choices.find((choice) => choice.switchKind === 'time')!.commands,
    ).toEqual([
      {
        kind: 'ReplaceChallengeSwitch',
        occurrence: owner,
        variantKey: 'TimeChallengeSwitch_Money',
      },
    ]);
  });

  it('leaves a preserved switch past the anchors unanchored, with its finding', () => {
    const project = underworld();
    const owner = address(project, 'H', 'golden-h-combat05');
    const both = apply(project, [
      {
        kind: 'ReplaceChallengeSwitch',
        occurrence: owner,
        variantKey: 'TimeChallengeSwitch_Money',
      },
      { kind: 'AddStygianWell', occurrence: owner },
    ]);
    const slots = slotsOf(both, 'H', 'golden-h-combat05');
    expect(slots.unanchored).toEqual(['challengeSwitch']);
    expect(object(slots, 'challengeSwitch').slotIndex).toBeUndefined();
    expect(object(slots, 'challengeSwitch').remove).toMatchObject({ variantKey: null });
    expect(placementFindings(both, 'golden-h-combat05')).toEqual([
      'challengeSwitchPlacementUnavailable',
    ]);
  });

  it('holds a Well and a switch on two F and G anchors in native order', () => {
    for (const [biomeKey, occurrenceId] of [
      ['F', 'golden-f-b5-e1'],
      ['G', 'golden-g-b4-e1'],
    ] as const) {
      const project = underworld();
      const empty = slotsOf(project, biomeKey, occurrenceId);
      expect(empty.anchorCount).toBe(2);
      const withSwitch = apply(
        project,
        empty.slots[0]!.choices.find((choice) => choice.kind === 'challengeSwitch')!.commands,
      );
      const one = slotsOf(withSwitch, biomeKey, occurrenceId);
      // The Well spawns first, so adding it in the free slot moves the switch to the second.
      expect(layout(one)).toEqual([
        {
          occupant: 'challengeSwitch',
          fixed: false,
          choices: [
            'challengeSwitch:time@0',
            'challengeSwitch:perfectClear@0',
            null,
            'stygianWell@0',
          ],
        },
        { occupant: null, fixed: false, choices: [null, 'stygianWell@0'] },
      ]);
      const both = apply(
        withSwitch,
        one.slots[1]!.choices.find((choice) => choice.kind === 'stygianWell')!.commands,
      );
      const two = slotsOf(both, biomeKey, occurrenceId);
      expect(layout(two)).toEqual([
        { occupant: 'stygianWell', fixed: false, choices: ['stygianWell@0', null] },
        {
          occupant: 'challengeSwitch',
          fixed: false,
          choices: ['challengeSwitch:time@1', 'challengeSwitch:perfectClear@1', null],
        },
      ]);
      expect(two.unanchored).toEqual([]);
      expect(placementFindings(both, occurrenceId)).toEqual([]);
    }
  });

  it('holds a Shrine and a switch on two O and P anchors', () => {
    for (const [biomeKey, occurrenceId] of [
      ['O', 'surface-o-combat02'],
      ['P', 'surface-p-8-1-p_combat12'],
    ] as const) {
      const project = surface();
      const empty = slotsOf(project, biomeKey, occurrenceId);
      expect(empty.objects.map((candidate) => candidate.kind)).toEqual([
        'hermesShrine',
        'challengeSwitch',
      ]);
      expect(layout(empty)[0]?.choices).toEqual([
        null,
        'hermesShrine@0',
        'challengeSwitch:time@0',
        'challengeSwitch:perfectClear@0',
        'challengeSwitch:elite@0',
      ]);
      const both = apply(project, [
        empty.slots[0]!.choices.find((choice) => choice.kind === 'challengeSwitch')!.commands[0]!,
        object(empty, 'hermesShrine').place!,
      ]);
      const two = slotsOf(both, biomeKey, occurrenceId);
      expect(two.slots.map((slot) => slot.occupant)).toEqual(['hermesShrine', 'challengeSwitch']);
      expect(object(two, 'hermesShrine').remove).toMatchObject({
        kind: 'SetHermesShrinePresence',
        present: false,
      });
      expect(placementFindings(both, occurrenceId)).toEqual([]);
    }
  });

  it('counts a Q map’s two anchors before its switch is reachable', () => {
    const slots = slotsOf(surface(), 'Q', 'surface-q-foyer');
    expect(slots.anchorCount).toBe(2);
    expect(object(slots, 'challengeSwitch').refusals).toEqual([
      expect.objectContaining({ reason: 'biomeDepth' }),
    ]);
  });

  it('offers three I anchors, each empty while the Well and switch are too early', () => {
    const slots = slotsOf(underworld(), 'I', 'golden-i-combat01');
    expect(slots.anchorCount).toBe(3);
    expect(object(slots, 'stygianWell').refusals).toContainEqual(
      expect.objectContaining({ reason: 'biomeDepth', minimumBiomeDepth: 3 }),
    );
    expect(object(slots, 'challengeSwitch').refusals).toEqual([
      expect.objectContaining({ reason: 'biomeDepth', minimumBiomeDepth: 5 }),
    ]);
    expect(layout(slots)).toEqual(
      Array.from({ length: 3 }, () => ({ occupant: null, fixed: false, choices: [null] })),
    );
  });

  it('fixes the forced Well and the Pool on the F, G and H Postboss anchors', () => {
    for (const [biomeKey, occurrenceId] of [
      ['F', 'golden-f-preboss-shop:postboss'],
      ['G', 'golden-g-preboss-shop:postboss'],
      ['H', 'golden-h-preboss-shop:postboss'],
    ] as const) {
      const slots = slotsOf(underworld(), biomeKey, occurrenceId);
      expect(slots.objects.map((candidate) => [candidate.kind, candidate.fixed])).toEqual([
        ['stygianWell', true],
        ['purgingPool', true],
      ]);
      expect(slots.objects.every((candidate) => candidate.remove === undefined)).toBe(true);
      expect(layout(slots)).toEqual([
        { occupant: 'stygianWell', fixed: true, choices: ['stygianWell@0'] },
        { occupant: 'purgingPool', fixed: true, choices: ['purgingPool@1'] },
      ]);
    }
  });

  it('fixes the forced Shrine on the N, O and P Postboss anchor', () => {
    for (const [biomeKey, occurrenceId] of [
      ['N', 'surface-n-preboss:postboss'],
      ['O', 'surface-o-preboss:postboss'],
      ['P', 'surface-p-preboss-shop:postboss'],
    ] as const)
      expect(layout(slotsOf(surface(), biomeKey, occurrenceId))).toEqual([
        { occupant: 'hermesShrine', fixed: true, choices: ['hermesShrine@0'] },
      ]);
  });

  it('gives a room with no anchor no slot, and stands its Shrine on None', () => {
    const project = surface();
    const slots = slotsOf(project, 'O', 'surface-o-combat01');
    expect(slots.anchorCount).toBe(0);
    expect(slots.slots).toEqual([]);
    const absent = object(slots, 'hermesShrine');
    // No anchor refuses the Shrine: its store rolls without the object.
    expect(absent.refusals).toEqual([]);
    const placed = filled(apply(project, [absent.place!]));
    const after = slotsOf(placed, 'O', 'surface-o-combat01');
    const shrine = object(after, 'hermesShrine');
    expect(shrine.anchorId).toBe('none');
    expect(shrine.slotIndex).toBeUndefined();
    expect(shrine.anchorChoices?.map((choice) => choice.anchorId)).toEqual(['none']);
    expect(after.unanchored).toEqual([]);
    expect(anchorFindings(placed, 'surface-o-combat01')).toEqual([]);
  });

  it('keeps a loaded None Shrine where an anchor is free, with its finding, holding no anchor', () => {
    const project = surface();
    const host = address(project, 'O', 'surface-o-combat07');
    expect(
      catalog.rooms.byKey[occurrenceGameName(project, 'O', 'surface-o-combat07')],
    ).toMatchObject({ challengeSwitchAnchorCount: 1 });
    const placed = filled(
      apply(project, [{ kind: 'SetHermesShrinePresence', occurrence: host, present: true }]),
    );
    expect(
      object(slotsOf(placed, 'O', 'surface-o-combat07'), 'hermesShrine').anchorChoices,
    ).not.toContainEqual(expect.objectContaining({ anchorId: 'none' }));
    // Only a loaded plan holds a None an anchor is free for.
    const hidden = withStoredShrineNone(placed, 'O', 'surface-o-combat07');
    expect(anchorFindings(hidden, 'surface-o-combat07')).toEqual([
      { code: 'roomObjectAnchorUnavailable', evidence: { anchorId: 'none', reason: 'anchorFree' } },
    ]);
    // The None Shrine holds no anchor, so the switch added after it takes the room's one.
    const switched = filled(
      apply(hidden, [
        {
          kind: 'ReplaceChallengeSwitch',
          occurrence: host,
          variantKey: 'TimeChallengeSwitch_Money',
        },
      ]),
    );
    const slots = slotsOf(switched, 'O', 'surface-o-combat07');
    // The Shrine keeps its finding; the switch is not left unanchored.
    expect(slots.unanchored).toEqual(['hermesShrine']);
    expect(object(slots, 'challengeSwitch')).toMatchObject({ present: true, slotIndex: 0 });
    expect(occurrenceOf(switched, 'O', 'surface-o-combat07').challengeSwitch?.anchorId).toBe(
      anchorIdsOf(occurrenceGameName(project, 'O', 'surface-o-combat07'))[0],
    );
    expect(placementFindings(switched, 'surface-o-combat07')).toEqual([]);
    // Only the Shrine's store stands without its object.
    expect(() =>
      apply(switched, [
        {
          kind: 'ReplaceRoomObjectAnchor',
          occurrence: host,
          object: 'challengeSwitch',
          anchorId: 'none',
        },
      ]),
    ).toThrow();
  });

  it('leaves a retained Fresh File Well and Pool unanchored, the Well removable', () => {
    const project = withRetainedFreshFilePostboss(createFreshFileFProject(), {
      well: true,
      poolSaleTraitKey: 'ApolloWeaponBoon',
    });
    const biomeKey = project.route.biomes[0]!.biomeKey;
    const slots = slotsOf(project, biomeKey, freshFileFPostbossId);
    expect(slots.objects.map((candidate) => [candidate.kind, candidate.hosted])).toEqual([
      ['stygianWell', false],
      ['purgingPool', false],
    ]);
    expect(slots.unanchored).toEqual(['stygianWell', 'purgingPool']);
    expect(object(slots, 'stygianWell')).toMatchObject({
      hosted: false,
      present: true,
      fixed: false,
      refusals: [],
      remove: { kind: 'RemoveStygianWell' },
    });
    // No command removes a retained Pool; its finding clears with its use.
    expect(object(slots, 'purgingPool')).toMatchObject({ present: true, fixed: false });
    expect(object(slots, 'purgingPool').remove).toBeUndefined();
    expect(slots.slots.every((slot) => slot.occupant === undefined)).toBe(true);
    expect(placementFindings(project, freshFileFPostbossId)).toEqual([
      'stygianWellPlacementUnavailable',
    ]);

    const removed = slotsOf(
      apply(project, [object(slots, 'stygianWell').remove!]),
      biomeKey,
      freshFileFPostbossId,
    );
    expect(removed.objects.map((candidate) => candidate.kind)).toEqual(['purgingPool']);
    expect(removed.unanchored).toEqual(['purgingPool']);
  });
});

describe('default object anchors', () => {
  it('fills the Pool onto the anchor the Postboss Well pin leaves free', () => {
    const project = filled(underworld());
    for (const [biomeKey, gameName] of [
      ['F', 'F_PostBoss01'],
      ['G', 'G_PostBoss01'],
      ['H', 'H_PostBoss01'],
    ] as const) {
      const occurrenceId = `golden-${biomeKey.toLowerCase()}-preboss-shop:postboss`;
      const slots = slotsOf(project, biomeKey, occurrenceId);
      const pin = catalog.rooms.byKey[gameName]!.mapPoints!.wellAnchorId!;
      const free = anchorIdsOf(gameName).find((id) => id !== pin)!;
      expect(object(slots, 'purgingPool').anchorId).toBe(free);
      expect(object(slots, 'purgingPool').anchorChoices?.map((choice) => choice.anchorId)).toEqual([
        free,
      ]);
      expect(object(slots, 'stygianWell').anchorId).toBeUndefined();
      expect(slots.anchors).toEqual(
        expect.arrayContaining([
          { anchorId: pin, pinned: true, occupant: 'stygianWell' },
          { anchorId: free, pinned: false, occupant: 'purgingPool' },
        ]),
      );
    }
  });

  it('stores each new object its own anchor, which a choice for another object never moves', () => {
    const project = underworld();
    const owner = address(project, 'F', 'golden-f-b5-e1');
    const anchorIds = anchorIdsOf(occurrenceGameName(project, 'F', 'golden-f-b5-e1'));
    expect(anchorIds).toHaveLength(2);
    const both = settled(project, [
      {
        kind: 'ReplaceChallengeSwitch',
        occurrence: owner,
        variantKey: 'TimeChallengeSwitch_Money',
      },
      { kind: 'AddStygianWell', occurrence: owner },
    ]);
    const stored = slotsOf(both, 'F', 'golden-f-b5-e1');
    const wellAnchor = object(stored, 'stygianWell').anchorId!;
    const switchAnchor = object(stored, 'challengeSwitch').anchorId!;
    expect(new Set([wellAnchor, switchAnchor])).toEqual(new Set(anchorIds));
    expect(
      object(stored, 'challengeSwitch').anchorChoices?.map((choice) => choice.anchorId),
    ).toEqual([switchAnchor]);

    // Choosing the Well's anchor for the switch keeps the Well where it stands.
    const moved = settled(both, [
      {
        kind: 'ReplaceRoomObjectAnchor',
        occurrence: owner,
        object: 'challengeSwitch',
        anchorId: wellAnchor,
      },
    ]);
    const after = slotsOf(moved, 'F', 'golden-f-b5-e1');
    expect(object(after, 'stygianWell').anchorId).toBe(wellAnchor);
    expect(object(after, 'challengeSwitch').anchorId).toBe(wellAnchor);
    expect(
      simulateProjectAssembly(catalog, moved).evaluation.findings.some(
        (finding) => finding.code === 'roomObjectAnchorDuplicate',
      ),
    ).toBe(true);
  });

  it('never overrides an authored anchor', () => {
    const project = underworld();
    const owner = address(project, 'F', 'golden-f-preboss-shop:postboss');
    const pin = catalog.rooms.byKey.F_PostBoss01!.mapPoints!.wellAnchorId!;
    const free = anchorIdsOf('F_PostBoss01').find((id) => id !== pin)!;
    for (const anchorId of [free, pin]) {
      const slots = slotsOf(
        filled(
          apply(project, [
            { kind: 'ReplaceRoomObjectAnchor', occurrence: owner, object: 'purgingPool', anchorId },
          ]),
        ),
        'F',
        'golden-f-preboss-shop:postboss',
      );
      expect(object(slots, 'purgingPool').anchorId).toBe(anchorId);
    }
  });

  it('refuses a Pool its room declares on a route that excludes it', () => {
    const project = createFreshFileFProject();
    const postboss = project.route.biomes[0]!.topology!.occurrences.find(
      (entry) => entry.occurrenceId === freshFileFPostbossId,
    )!;
    expect(postboss.purgingPool).toBeUndefined();
    expect(catalog.rooms.byKey[postboss.gameName]?.purgingPool).toBeDefined();
    const slots = roomObjectAnchorSlotsForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
      address(project, project.route.biomes[0]!.biomeKey, freshFileFPostbossId),
    )!;
    expect(object(slots, 'purgingPool')).toMatchObject({
      hosted: false,
      present: false,
      fixed: false,
      refusals: [{ reason: 'routeExcluded' }],
    });
    expect(object(slots, 'purgingPool').place).toBeUndefined();
  });

  it('keeps the Well pin out of the Pool draw in a pinned room whose Well is absent', () => {
    const project = withRetainedFreshFilePostboss(createFreshFileFProject(), {
      well: false,
      poolSaleTraitKey: 'ApolloWeaponBoon',
    });
    const room = catalog.rooms.byKey.F_PostBoss01!;
    const pin = room.mapPoints!.wellAnchorId!;
    const free = anchorIdsOf('F_PostBoss01').find((id) => id !== pin)!;
    // Host the Pool on this route while the Well stays unhosted and absent.
    const hosting = {
      ...catalog,
      rooms: {
        ...catalog.rooms,
        byKey: {
          ...catalog.rooms.byKey,
          F_PostBoss01: { ...room, purgingPool: { ...room.purgingPool!, excludedRouteKeys: [] } },
        },
      },
    } as typeof catalog;
    const occurrence = project.route.biomes[0]!.topology!.occurrences.find(
      (entry) => entry.occurrenceId === freshFileFPostbossId,
    )!;
    const positions = roomObjectAnchorPositions(
      hosting,
      { ...occurrence, purgingPool: { ...occurrence.purgingPool! } },
      project.route.routeKey,
      'postboss',
    );
    expect([...positions]).toEqual([['purgingPool', { anchorId: free, source: 'drawn' }]]);
  });
});
