import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { loadSurfaceScheduledLifecycleCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { nBiome } from '@run-planner/test-fixtures/surface';
import {
  applyProjectCommand,
  applyProjectHistoryCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createProjectHistory,
  createOccurrenceId,
  createRouteStartKeepsakeSelectionAddress,
  createSteadyGrowthOutcomeAddress,
  createTraitOfferAddress,
  createTranscendentEmbryoOutcomeAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  semanticAddressKey,
  undoProjectHistory,
  type ProjectDocument,
  type RoomOccurrence,
} from '../../../src/authored-project';

const source = createTraitOfferAddress(
  createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-combat23')),
  'source',
);
const sourceKey = semanticAddressKey(source);
const start = createRouteStartKeepsakeSelectionAddress('Surface');
const startKey = semanticAddressKey(start);
const oBiome = createBiomeAddress('Surface', 'O');
const oCombat01 = createOccurrenceAddress(oBiome, createOccurrenceId('surface-o-combat01'));
const oCombat04 = createOccurrenceAddress(oBiome, createOccurrenceId('surface-o-combat04'));
const oDevotion = createOccurrenceAddress(oBiome, createOccurrenceId('surface-o-devotion'));

function room(project: ProjectDocument, biomeKey: string, occurrenceId: string): RoomOccurrence {
  return project.route.biomes
    .find((biome) => biome.biomeKey === biomeKey)!
    .topology!.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)!;
}

/** The rooms holding an outcome of `key`, in plan order. */
function roomsHolding(
  project: ProjectDocument,
  field: 'steadyGrowthOutcomes' | 'transcendentEmbryoOutcomes',
  key: string,
): readonly string[] {
  return project.route.biomes.flatMap((biome) =>
    (biome.topology?.occurrences ?? []).flatMap((occurrence) => {
      const outcomes: Readonly<Record<string, unknown>> | undefined = occurrence[field];
      return outcomes !== undefined && Object.hasOwn(outcomes, key)
        ? [occurrence.occurrenceId as string]
        : [];
    }),
  );
}

describe('Steady Growth targets at their landing room', () => {
  it('sets, replaces, round-trips and clears one landing without touching the others', () => {
    let project = loadSurfaceScheduledLifecycleCheckpoint();
    const landings = roomsHolding(project, 'steadyGrowthOutcomes', sourceKey);
    expect(room(project, 'O', 'surface-o-combat01').steadyGrowthOutcomes).toEqual({
      [sourceKey]: 'ApolloWeaponBoon',
    });
    for (const targetTraitKey of ['ApolloSpecialBoon', 'AresSpecialBoon']) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceSteadyGrowthTarget',
        outcome: createSteadyGrowthOutcomeAddress(oCombat01, source),
        targetTraitKey,
      });
      expect(room(project, 'O', 'surface-o-combat01').steadyGrowthOutcomes).toEqual({
        [sourceKey]: targetTraitKey,
      });
    }
    expect(room(project, 'O', 'surface-o-combat04').steadyGrowthOutcomes).toEqual({
      [sourceKey]: 'ApolloWeaponBoon',
    });
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome: createSteadyGrowthOutcomeAddress(oCombat01, source),
      targetTraitKey: null,
    });
    expect('steadyGrowthOutcomes' in room(project, 'O', 'surface-o-combat01')).toBe(false);
    expect(roomsHolding(project, 'steadyGrowthOutcomes', sourceKey)).toEqual(
      landings.filter((id) => id !== 'surface-o-combat01'),
    );
  });

  it('records one target edit as one undoable history step', () => {
    const saved = loadSurfaceScheduledLifecycleCheckpoint();
    const edited = applyProjectHistoryCommand(createProjectHistory(saved), catalog, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome: createSteadyGrowthOutcomeAddress(oCombat04, source),
      targetTraitKey: null,
    });
    expect('steadyGrowthOutcomes' in room(edited.present, 'O', 'surface-o-combat04')).toBe(false);
    expect(undoProjectHistory(edited).present).toBe(saved);
  });

  it('removes every landing of a source whose new pick gives no Steady Growth', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    expect(roomsHolding(project, 'steadyGrowthOutcomes', sourceKey)).toHaveLength(7);
    const other = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitSelection',
      trait: source,
      selectedOptionKey: 'option2',
    });
    expect(roomsHolding(other, 'steadyGrowthOutcomes', sourceKey)).toEqual([]);
  });

  it('rejects an unknown target, and a stored outcome keyed by anything but a trait offer', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceSteadyGrowthTarget',
        outcome: createSteadyGrowthOutcomeAddress(oCombat01, source),
        targetTraitKey: 'NotATrait',
      }),
    ).toThrow(/unknown trait NotATrait/);
    expect(() => createSteadyGrowthOutcomeAddress(oCombat01, startKey)).toThrow(
      /must be a traitOffer key/,
    );
    const encoded = JSON.parse(encodeProjectDocument(project));
    const stored = encoded.route.biomes[1].topology.occurrences.find(
      (candidate: { occurrenceId: string }) => candidate.occurrenceId === 'surface-o-combat01',
    );
    stored.steadyGrowthOutcomes = { [startKey]: 'ApolloWeaponBoon' };
    expect(() => decodeProjectDocument(encoded, catalog)).toThrow(/must be a traitOffer key/);
  });
});

describe('Transcendent Embryo blessings at their landing room', () => {
  const blessing = {
    blessingKey: 'ChaosWeaponBlessing',
    blessingValues: { damageBonus: 0.7 },
  } as const;

  it('sets, round-trips and clears one landing beside the install result', () => {
    let project = loadSurfaceScheduledLifecycleCheckpoint();
    const before = project.route.loadout.keepsakeEquipResults;
    expect(roomsHolding(project, 'transcendentEmbryoOutcomes', startKey)).toHaveLength(4);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTranscendentEmbryoTransformation',
      outcome: createTranscendentEmbryoOutcomeAddress(oDevotion, start),
      value: blessing,
    });
    expect(room(project, 'O', 'surface-o-devotion').transcendentEmbryoOutcomes).toEqual({
      [startKey]: blessing,
    });
    expect(project.route.loadout.keepsakeEquipResults).toEqual(before);
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTranscendentEmbryoTransformation',
      outcome: createTranscendentEmbryoOutcomeAddress(oDevotion, start),
      value: null,
    });
    expect('transcendentEmbryoOutcomes' in room(project, 'O', 'surface-o-devotion')).toBe(false);
    expect(roomsHolding(project, 'transcendentEmbryoOutcomes', startKey)).toHaveLength(3);
  });

  it('keeps them through a route-start keepsake change, dormant like its other results', () => {
    const project = applyProjectCommand(loadSurfaceScheduledLifecycleCheckpoint(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: start,
      keepsakeKey: 'GoldifyKeepsake',
    });
    expect(roomsHolding(project, 'transcendentEmbryoOutcomes', startKey)).toHaveLength(4);
  });
});
