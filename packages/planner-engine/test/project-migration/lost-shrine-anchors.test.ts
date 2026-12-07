import { describe, expect, it } from 'vitest';

import { catalog, createCatalog } from '@run-planner/hades2-catalog';
import { declarations } from '@run-planner/hades2-catalog/test-support';
import {
  applyProjectCommand,
  createExitSelectionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  encodeProjectDocument,
  hermesShrineDeliveryEntryKey,
  parseProjectDocument,
  roomActionKey,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import { standShrinesOffLostAnchors } from '@run-planner/engine/project-migration';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { purchaseTestHermesShrineOffer } from '@run-planner/test-fixtures/shared';
import {
  loadSurfaceNOPQProject,
  pBiome,
  placeDueHermesShrineDeliveries,
} from '@run-planner/test-fixtures/surface';

const LOST_ANCHOR = 747525;

/** The catalog before 105.1, when P_Reprieve01 listed its one ChallengeSwitchBase. */
const catalogBefore = createCatalog({
  ...declarations,
  rooms: declarations.rooms.map((room) =>
    room.gameName === 'P_Reprieve01' ? { ...room, challengeSwitchAnchorCount: 1 } : room,
  ),
  roomMapPoints: {
    ...declarations.roomMapPoints,
    P_Reprieve01: {
      ...declarations.roomMapPoints.P_Reprieve01!,
      challengeSwitchAnchors: [{ id: LOST_ANCHOR, x: 24612.35, y: 20844.8 }],
    },
  },
  challengeSwitches: {
    ...declarations.challengeSwitches,
    noSpawnRoomGameNames: [...declarations.challengeSwitches.noSpawnRoomGameNames, 'P_Reprieve01'],
  },
});

const reprieve = createOccurrenceAddress(pBiome, createOccurrenceId('surface-p-7-2-p_reprieve01'));
const boss = createOccurrenceId('surface-p-preboss-shop:boss');
const rushedKey = hermesShrineDeliveryEntryKey(reprieve, 'initial:first');
const laterKey = hermesShrineDeliveryEntryKey(reprieve, 'initial:secondLeft');
const rushedPickup: RoomActionReference = {
  kind: 'interactAcquisitionEntry',
  siteKey: 'hermesShrineDelivery',
  entryKey: rushedKey,
};

/**
 * A plan saved at 105.0 through the P Reprieve, buying from its Shrine on the
 * lost base: one item rushed and picked up there, one delivered at the Boss.
 */
function savedBefore(): ProjectDocument {
  let project = applyProjectCommand(loadSurfaceNOPQProject(), catalogBefore, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(pBiome, {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId('surface-p-6-1-p_combat10'),
    }),
    value: { kind: 'normal', exitKey: 'exit2' },
  });
  project = applyProjectCommand(project, catalogBefore, {
    kind: 'SetHermesShrinePresence',
    occurrence: reprieve,
    present: true,
  });
  for (const [slotKey, rewardType] of [
    ['first', 'HealBigDrop'],
    ['secondLeft', 'MaxHealthDrop'],
    ['secondRight', 'MaxManaDrop'],
  ] as const)
    project = applyProjectCommand(project, catalogBefore, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: reprieve,
      slotKey,
      value: { rewardType },
    });
  project = applyProjectCommand(project, catalogBefore, {
    kind: 'ReplaceRoomObjectAnchor',
    occurrence: reprieve,
    object: 'hermesShrine',
    anchorId: LOST_ANCHOR,
  });
  project = purchaseTestHermesShrineOffer(project, catalogBefore, reprieve, 'initial:first', {
    delay: 2,
    rushed: true,
  });
  project = applyProjectCommand(project, catalogBefore, {
    kind: 'InsertRoomAction',
    action: createRoomActionAddress(pBiome, reprieve.occurrenceId, roomActionKey(rushedPickup)),
    reference: rushedPickup,
    index: 4,
  });
  project = purchaseTestHermesShrineOffer(project, catalogBefore, reprieve, 'initial:secondLeft', {
    delay: 2,
    rushed: false,
  });
  return placeDueHermesShrineDeliveries(project, catalogBefore);
}

function pOccurrence(project: ProjectDocument, occurrenceId: string) {
  return project.route.biomes
    .find((biome) => biome.biomeKey === 'P')!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId)!;
}

function kindsAndKeys(project: ProjectDocument, occurrenceId: string) {
  return pOccurrence(project, occurrenceId).roomActions.order.map((reference) => [
    reference.kind,
    'generationKey' in reference
      ? reference.generationKey
      : 'entryKey' in reference
        ? reference.entryKey
        : undefined,
  ]);
}

describe('a Shrine on the base P_Reprieve01 lost at 105.1', () => {
  const saved = savedBefore();
  const loaded = parseProjectDocument(
    JSON.stringify(
      standShrinesOffLostAnchors(JSON.parse(encodeProjectDocument(saved)) as unknown, catalog),
    ),
    catalog,
  );

  it('was saved selling two items, one picked up there and one at the Boss', () => {
    expect(pOccurrence(saved, reprieve.occurrenceId).hermesShrine?.anchorId).toBe(LOST_ANCHOR);
    expect(kindsAndKeys(saved, reprieve.occurrenceId)).toEqual([
      ['interactIncomingReward', undefined],
      ['useFountain', undefined],
      ['purchaseHermesShrineOffer', 'initial:first'],
      ['rushHermesShrineOffer', 'initial:first'],
      ['purchaseHermesShrineOffer', 'initial:secondLeft'],
      ['interactAcquisitionEntry', rushedKey],
    ]);
    expect(kindsAndKeys(saved, boss)).toEqual([
      ['collectRequiredReward', undefined],
      ['interactAcquisitionEntry', laterKey],
    ]);
  });

  it('keeps the Shrine and its stock on None, without its sales or their deliveries', () => {
    const shrineRoom = pOccurrence(loaded, reprieve.occurrenceId);
    expect(shrineRoom.hermesShrine).toEqual({
      offerBySlot: pOccurrence(saved, reprieve.occurrenceId).hermesShrine!.offerBySlot,
      anchorId: 'none',
    });
    expect(kindsAndKeys(loaded, reprieve.occurrenceId)).toEqual([
      ['interactIncomingReward', undefined],
      ['useFountain', undefined],
    ]);
    expect(Object.keys(shrineRoom.acquisitionSites ?? {})).toEqual([]);
    expect(kindsAndKeys(loaded, boss)).toEqual([['collectRequiredReward', undefined]]);
    expect(Object.keys(pOccurrence(loaded, boss).acquisitionSites ?? {})).toEqual([]);
  });

  it('evaluates valid, as it was saved', () => {
    expect(simulateProjectAssembly(catalogBefore, saved).evaluation.status).toBe('valid');
    const evaluation = simulateProjectAssembly(catalog, loaded).evaluation;
    expect([evaluation.status, evaluation.findings]).toEqual(['valid', []]);
  });

  it('leaves every other room as saved', () => {
    const others = (project: ProjectDocument) =>
      project.route.biomes.map((biome) => ({
        ...biome,
        topology: biome.topology && {
          ...biome.topology,
          occurrences: biome.topology.occurrences.filter(
            ({ occurrenceId }) => occurrenceId !== reprieve.occurrenceId && occurrenceId !== boss,
          ),
        },
      }));
    expect(others(loaded)).toEqual(others(saved));
  });

  it('passes a plan without such a Shrine through unchanged', () => {
    const plain = JSON.parse(encodeProjectDocument(loadSurfaceNOPQProject())) as unknown;
    expect(standShrinesOffLostAnchors(plain, catalog)).toBe(plain);
  });
});
