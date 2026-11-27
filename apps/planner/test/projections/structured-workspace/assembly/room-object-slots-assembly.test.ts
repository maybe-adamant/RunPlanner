import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  decodeProjectDocument,
  encodeProjectDocument,
  semanticAddressKey,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  roomObjectAnchorSlotsForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import { settleProjectFills } from '@run-planner/engine/project-migration';
import { loadSurfaceNOPQCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadUnderworldFGHICheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { createGoldenFGHIProject } from '@run-planner/test-fixtures/underworld';
import { findingCopy, presentFinding } from '@planner/projections/evaluationProjection';
import type { WorkspaceMarker } from '@planner/projections/structured-workspace';
import { assembleRoomObjectSlots } from '@planner/projections/structured-workspace/assembly/room-object-slots-assembly';
import { bindRoomObjectInteractions } from '@planner/projections/structured-workspace/interactions/room-object-interactions';

const oneSpot = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'H'),
  createOccurrenceId('golden-h-combat05'),
);
const postboss = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'F'),
  createOccurrenceId('golden-f-preboss-shop:postboss'),
);

const marker = (address: Parameters<typeof semanticAddressKey>[0]) =>
  ({ focusKey: semanticAddressKey(address) }) as unknown as WorkspaceMarker;

function spotsOf(
  project: ProjectDocument,
  owner = oneSpot,
  switchKind?: 'time' | 'perfectClear' | 'elite',
) {
  const assembled = assembleRoomObjectSlots({
    catalog,
    address: owner,
    product: roomObjectAnchorSlotsForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
      owner,
    ),
    switchKind,
    marker,
  });
  if (assembled === undefined) throw new Error('expected anchor spots');
  const interaction = bindRoomObjectInteractions([assembled.requirement]).roomChoices.get(
    assembled.objectSlots.interactionKey,
  )!;
  const commandsOf = (key: string): readonly ProjectCommand[] =>
    interaction.intentFor(key).commands;
  return { ...assembled.objectSlots, commandsOf };
}

const objectOf = (slots: ReturnType<typeof spotsOf>, kind: string) =>
  slots.objects.find((object) => object.object === kind)!;

describe('room objects', () => {
  it('adds an absent object with its own command and keeps a refused one locked', () => {
    const slots = spotsOf(loadUnderworldFGHICheckpoint());
    expect(slots.anchors).toEqual([expect.objectContaining({ number: 1 })]);
    const well = objectOf(slots, 'stygianWell');
    expect(well).toMatchObject({ present: false, fixed: false });
    expect(well.anchor).toBeUndefined();
    expect(slots.commandsOf(well.toggleKey!)).toEqual([
      { kind: 'AddStygianWell', occurrence: oneSpot },
    ]);
    // The switch adds as its first observable type.
    const switchObject = objectOf(slots, 'challengeSwitch');
    expect(slots.commandsOf(switchObject.toggleKey!)).toEqual([
      {
        kind: 'ReplaceChallengeSwitch',
        occurrence: oneSpot,
        variantKey: 'TimeChallengeSwitch_Money',
      },
    ]);
  });

  it('offers a lone unplaced object the free anchor, then removes it', () => {
    const project = applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
      kind: 'AddStygianWell',
      occurrence: oneSpot,
    });
    const slots = spotsOf(project);
    const [anchor] = slots.anchors;
    const well = objectOf(slots, 'stygianWell');
    // Until an edit settles it, it stores no anchor; the room's one anchor is offered.
    expect(well.anchor).toMatchObject({ choices: [{ anchorId: anchor!.anchorId }] });
    expect(well.anchor?.anchorId).toBeUndefined();
    expect(anchor?.occupant).toBeUndefined();
    expect(slots.commandsOf(well.toggleKey!)).toEqual([
      { kind: 'RemoveStygianWell', occurrence: oneSpot },
    ]);
  });

  it('does not offer an anchor another object holds, nor its own', () => {
    let project = applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
      kind: 'AddStygianWell',
      occurrence: oneSpot,
    });
    const anchorId = spotsOf(project).anchors[0]!.anchorId;
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRoomObjectAnchor',
      occurrence: oneSpot,
      object: 'stygianWell',
      anchorId,
    });
    const slots = spotsOf(project);
    expect(slots.anchors[0]?.occupant).toEqual({ object: 'stygianWell' });
    const well = objectOf(slots, 'stygianWell');
    expect(well.anchor).toMatchObject({ anchorId, choices: [] });
    // The only anchor is the Well's: the switch has nowhere to go.
    expect(objectOf(slots, 'challengeSwitch')).toMatchObject({
      present: false,
      lock: { reason: 'refused' },
    });
  });

  it("changes a present switch's type in place", () => {
    const project = applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
      kind: 'ReplaceChallengeSwitch',
      occurrence: oneSpot,
      variantKey: 'TimeChallengeSwitch_Money',
    });
    const switchObject = objectOf(spotsOf(project, oneSpot, 'time'), 'challengeSwitch');
    expect(switchObject).toMatchObject({ present: true, switchKind: 'time' });
    // The observed kind removes it; another observable kind takes its place; a locked one says why.
    expect(switchObject.switchKinds).toMatchObject([
      { switchKind: 'time', toggleKey: switchObject.toggleKey },
      { switchKind: 'perfectClear', toggleKey: 'kind:perfectClear' },
      { switchKind: 'elite', lock: { reason: 'refused' } },
    ]);
  });

  it('pins the Well and stands the Pool on the anchor it leaves', () => {
    const slots = spotsOf(createGoldenFGHIProject(), postboss);
    const well = objectOf(slots, 'stygianWell');
    const pool = objectOf(slots, 'purgingPool');
    expect(well).toMatchObject({ present: true, fixed: true });
    expect(well.anchor).toMatchObject({ choices: [] });
    expect(well.anchor?.pinned).toBeDefined();
    const free = slots.anchors.find((anchor) => anchor.anchorId !== well.anchor?.pinned);
    expect(pool.anchor).toMatchObject({ anchorId: free!.anchorId, choices: [] });
    expect(free).toMatchObject({ occupant: { object: 'purgingPool' } });
  });

  describe('a Hermes Shrine standing without its object', () => {
    const surfaceRoom = (occurrenceId: string) =>
      createOccurrenceAddress(createBiomeAddress('Surface', 'O'), createOccurrenceId(occurrenceId));
    const filled = (project: ProjectDocument) =>
      settleProjectFills({
        catalog,
        project,
        evaluate: (document) => simulateProjectAssembly(catalog, document),
      }).assembly.project;
    const withShrine = (owner: ReturnType<typeof surfaceRoom>) =>
      filled(
        applyProjectCommand(loadSurfaceNOPQCheckpoint(), catalog, {
          kind: 'SetHermesShrinePresence',
          occurrence: owner,
          present: true,
        }),
      );

    it('offers the Shrine in a room with no anchor and stands it on None', () => {
      const anchorless = surfaceRoom('surface-o-combat01');
      const before = spotsOf(loadSurfaceNOPQCheckpoint(), anchorless);
      expect(before.anchors).toEqual([]);
      const absent = objectOf(before, 'hermesShrine');
      expect(absent).toMatchObject({ present: false });
      expect(absent.lock).toBeUndefined();
      expect(before.commandsOf(absent.toggleKey!)).toEqual([
        { kind: 'SetHermesShrinePresence', occurrence: anchorless, present: true },
      ]);
      // None is its only spot, so nothing is left to choose.
      const shrine = objectOf(spotsOf(withShrine(anchorless), anchorless), 'hermesShrine');
      expect(shrine.anchor).toEqual({ anchorId: 'none', choices: [] });
    });

    it('keeps a loaded None where a spot is free, offering the spot', () => {
      const host = surfaceRoom('surface-o-combat07');
      const raw = JSON.parse(encodeProjectDocument(withShrine(host))) as {
        route: {
          biomes: { biomeKey: string; topology: { occurrences: Record<string, unknown>[] } }[];
        };
      };
      const stored = raw.route.biomes
        .find((biome) => biome.biomeKey === 'O')!
        .topology.occurrences.find((entry) => entry.occurrenceId === 'surface-o-combat07')!;
      (stored.hermesShrine as Record<string, unknown>).anchorId = 'none';
      const project = decodeProjectDocument(raw, catalog);
      const slots = spotsOf(project, host);
      const shrine = objectOf(slots, 'hermesShrine');
      expect(shrine.anchor).toMatchObject({
        anchorId: 'none',
        choices: [{ anchorId: slots.anchors[0]!.anchorId }],
      });
      const finding = simulateProjectAssembly(catalog, project).evaluation.findings.find(
        (candidate) =>
          candidate.code === 'roomObjectAnchorUnavailable' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(shrine.anchorAddress),
      );
      expect(finding?.evidence).toEqual({ anchorId: 'none', reason: 'anchorFree' });
      // Its own copy, not the generic anchor finding's.
      expect(presentFinding(finding!)).not.toEqual(findingCopy.roomObjectAnchorUnavailable);
    });
  });
});
