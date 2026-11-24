import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createOccurrenceId,
  createTargetAddress,
  type BiomeTopology,
  type ExitDecision,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  loadSurfaceNOPQProject,
  loadSurfaceNProject,
  nOccurrenceIds,
  oOccurrenceIds,
  qOccurrenceIds,
} from '@run-planner/test-fixtures/surface';

import {
  declaredPhysicalExits,
  exitDecisionForSource,
  automaticHostContinuationExitForDetourRoom,
  declaredPhysicalExitsForSourceRoom,
  selectedExitKey,
  selectedExitTarget,
  selectedOrdinaryBatchIndex,
  ordinaryTargetGameNames,
  takeoverPrebossGameNames,
  uncommittedOrdinaryTargetAuthoringEligibility,
} from '../../../src/authored-project/topology/query';
import { nBiome, nProject } from '../support/configured-projects';

function topologyFor(project: ProjectDocument, biomeKey: string): BiomeTopology {
  const topology = project.route.biomes.find((biome) => biome.biomeKey === biomeKey)?.topology;
  if (topology !== null && topology !== undefined) return topology;
  throw new Error(`${biomeKey} topology is required`);
}

function requireExitDecision(
  topology: BiomeTopology,
  occurrenceId: Parameters<typeof selectedOrdinaryBatchIndex>[1],
): ExitDecision {
  const decision = exitDecisionForSource(topology, { kind: 'occurrence', occurrenceId });
  if (decision === undefined) throw new Error(`exit decision for ${occurrenceId} is required`);
  return decision;
}

describe('authored topology queries', () => {
  it('evaluates an uncommitted first target through an engine-owned initial envelope', () => {
    const startId = createOccurrenceId('uncommitted-query-start');
    const started = applyProjectCommand(nProject(), catalog, {
      kind: 'CreateStart',
      biome: nBiome,
      occurrenceId: startId,
    });
    const topology = topologyFor(started, 'N');
    const layout = catalog.biomeLayouts.byKey.N;
    if (layout === undefined) throw new Error('missing N layout');
    const target = createTargetAddress(
      nBiome,
      { kind: 'occurrence', occurrenceId: startId },
      'prehub',
    );

    expect(
      uncommittedOrdinaryTargetAuthoringEligibility(
        catalog,
        layout,
        topology,
        target,
        'N_PreHub01',
      ),
    ).toMatchObject({ kind: 'authorable', room: { gameName: 'N_PreHub01' } });
    expect(topology.decisions).toEqual([]);
  });

  it('lists the rooms an uncommitted first target can create, and nothing once authored', () => {
    const startId = createOccurrenceId('target-domain-start');
    const started = applyProjectCommand(nProject(), catalog, {
      kind: 'CreateStart',
      biome: nBiome,
      occurrenceId: startId,
    });
    const layout = catalog.biomeLayouts.byKey.N!;
    const target = createTargetAddress(
      nBiome,
      { kind: 'occurrence', occurrenceId: startId },
      'prehub',
    );
    const topology = topologyFor(started, 'N');
    expect(ordinaryTargetGameNames(catalog, layout, topology, target, 'uncommitted')).toEqual([
      'N_PreHub01',
    ]);
    expect(ordinaryTargetGameNames(catalog, layout, topology, target, 'authored')).toEqual([]);
  });

  it('lists the takeover Preboss rooms a biome declares', () => {
    expect(takeoverPrebossGameNames(catalog, 'Q')).toEqual(['Q_PreBoss01']);
    expect(takeoverPrebossGameNames(catalog, 'I')).toEqual([]);
  });

  it('keeps automatic special returns hidden while an entered Chaos return stays visible', () => {
    expect(
      automaticHostContinuationExitForDetourRoom(catalog.rooms.byKey.B_Combat01!),
    ).toMatchObject({
      behavior: { kind: 'automaticHostContinuation', rewardPreview: 'hidden' },
    });
    expect(automaticHostContinuationExitForDetourRoom(catalog.rooms.byKey.C_Boss01!)).toMatchObject(
      {
        behavior: { kind: 'automaticHostContinuation', rewardPreview: 'hidden' },
      },
    );
    expect(
      automaticHostContinuationExitForDetourRoom(catalog.rooms.byKey.Chaos_01!),
    ).toBeUndefined();
    expect(
      declaredPhysicalExitsForSourceRoom(
        catalog.biomeLayouts.byKey.G!,
        createOccurrenceId('start'),
        { kind: 'occurrence', occurrenceId: createOccurrenceId('chaos') },
        catalog.rooms.byKey.Chaos_01,
      ),
    ).toMatchObject([
      { exitKey: 'exit1', behavior: { kind: 'playerSelected', rewardPreview: 'visible' } },
      { exitKey: 'exit2', behavior: { kind: 'playerSelected', rewardPreview: 'visible' } },
    ]);
  });

  it('looks up exact occurrence and Hub sources without conflating either address kind', () => {
    const topology = topologyFor(loadSurfaceNProject(), 'N');

    expect(
      exitDecisionForSource(topology, {
        kind: 'occurrence',
        occurrenceId: nOccurrenceIds.opening,
      }),
    ).toMatchObject({
      kind: 'exit',
      normal: {
        kind: 'batch',
        targets: [{ exitKey: 'prehub', occurrenceId: nOccurrenceIds.preHub }],
      },
    });
    expect(topology.decisions.find((decision) => decision.kind === 'hub')).toMatchObject({
      kind: 'hub',
      source: { kind: 'occurrence', occurrenceId: nOccurrenceIds.preHub },
    });
    expect(
      exitDecisionForSource(topology, { kind: 'hubDecision', decisionKey: 'hub' }),
    ).toMatchObject({ kind: 'exit', source: { kind: 'hubDecision' } });
    expect(
      exitDecisionForSource(topology, { kind: 'hubDecision', decisionKey: 'missing' }),
    ).toBeUndefined();
  });

  it('resolves normal, derived, explicit, and unresolved selections without repairing state', () => {
    const surface = loadSurfaceNOPQProject();
    const nTopology = topologyFor(surface, 'N');
    const oTopology = topologyFor(surface, 'O');
    const qTopology = topologyFor(surface, 'Q');
    const normal = requireExitDecision(nTopology, nOccurrenceIds.opening);
    const derived = requireExitDecision(oTopology, oOccurrenceIds.intro);
    const explicit = requireExitDecision(qTopology, qOccurrenceIds.firstFork);
    const unresolved = Object.freeze({
      ...explicit,
      selection: Object.freeze({ kind: 'unresolved' as const }),
    });

    expect(selectedExitKey(normal)).toBe('prehub');
    expect(selectedExitTarget(normal)).toEqual({
      exitKey: 'prehub',
      occurrenceId: nOccurrenceIds.preHub,
    });
    expect(selectedExitKey(derived)).toBe('exit1');
    expect(selectedExitTarget(derived)).toEqual({
      exitKey: 'exit1',
      occurrenceId: oOccurrenceIds.combat04,
    });
    expect(selectedExitKey(explicit)).toBe('exit1');
    expect(selectedExitTarget(explicit)).toEqual({
      exitKey: 'exit1',
      occurrenceId: qOccurrenceIds.firstMiniboss1,
    });
    expect(selectedExitKey(unresolved)).toBeUndefined();
    expect(selectedExitTarget(unresolved)).toBeUndefined();
  });

  it('derives selected-spine ordinals independently of decision storage order', () => {
    const topology = topologyFor(loadSurfaceNOPQProject(), 'Q');
    const reordered = Object.freeze({
      ...topology,
      decisions: Object.freeze([...topology.decisions].reverse()),
    });

    expect(selectedOrdinaryBatchIndex(reordered, qOccurrenceIds.intro)).toBe(0);
    expect(selectedOrdinaryBatchIndex(reordered, qOccurrenceIds.secondMiniboss1)).toBe(6);
    expect(selectedOrdinaryBatchIndex(reordered, qOccurrenceIds.preboss)).toBe(7);

    const intro = requireExitDecision(topology, qOccurrenceIds.intro);
    if (intro.normal.kind !== 'batch') throw new Error('Q Intro batch is required');
    const cyclicIntro = Object.freeze({
      ...intro,
      normal: Object.freeze({
        ...intro.normal,
        targets: Object.freeze([
          Object.freeze({ exitKey: 'exit1', occurrenceId: qOccurrenceIds.intro }),
        ]),
      }),
    });
    const cyclic = Object.freeze({
      ...topology,
      decisions: Object.freeze(
        topology.decisions.map((decision) => (decision === intro ? cyclicIntro : decision)),
      ),
    });
    expect(selectedOrdinaryBatchIndex(cyclic, qOccurrenceIds.foyer)).toBeUndefined();
  });

  it('preserves declaration-owned physical exits and the completed-Hub transition', () => {
    const surface = loadSurfaceNOPQProject();
    const nTopology = topologyFor(surface, 'N');
    const oTopology = topologyFor(surface, 'O');
    const nLayout = catalog.biomeLayouts.byKey.N;
    const oLayout = catalog.biomeLayouts.byKey.O;
    if (nLayout === undefined || oLayout === undefined) {
      throw new Error('Surface layouts are required');
    }

    expect(
      declaredPhysicalExits(catalog, oLayout, oTopology, {
        kind: 'occurrence',
        occurrenceId: oOccurrenceIds.intro,
      }),
    ).toEqual([
      {
        behavior: {
          kind: 'playerSelected',
          rewardPreview: 'visible',
        },
        kind: 'normal',
        exitKey: 'exit1',
        index: 1,
        type: 'ShipsExitDoor',
        compatibilityPolicyKey: 'Unconstrained',
        allowReroll: false,
        preview: { hiddenInGame: false, defaultArrow: 'ahead' },
      },
    ]);
    expect(
      declaredPhysicalExits(catalog, nLayout, nTopology, {
        kind: 'occurrence',
        occurrenceId: nOccurrenceIds.opening,
      }),
    ).toEqual([
      {
        behavior: {
          kind: 'playerSelected',
          rewardPreview: 'visible',
        },
        kind: 'normal',
        exitKey: 'prehub',
        index: 1,
        type: 'N_OpeningDoor',
        compatibilityPolicyKey: 'Unconstrained',
        allowReroll: true,
        preview: { hiddenInGame: false },
      },
    ]);
    expect(
      declaredPhysicalExits(catalog, nLayout, nTopology, {
        kind: 'hubDecision',
        decisionKey: 'hub',
      }),
    ).toEqual([
      {
        behavior: {
          kind: 'playerSelected',
          rewardPreview: 'visible',
        },
        kind: 'completedHub',
        exitKey: 'preboss',
        index: 1,
        type: 'EphyraExitBossDoor',
        compatibilityPolicyKey: 'Unconstrained',
        allowReroll: true,
        preview: { hiddenInGame: false },
      },
    ]);
    expect(
      declaredPhysicalExits(catalog, nLayout, nTopology, {
        kind: 'occurrence',
        occurrenceId: nOccurrenceIds.preHub,
      }),
    ).toEqual([]);
    expect(
      declaredPhysicalExits(catalog, nLayout, nTopology, {
        kind: 'hubDecision',
        decisionKey: 'missing',
      }),
    ).toBeUndefined();
  });
});
