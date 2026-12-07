import { describe, expect, it } from 'vitest';

import { catalog, createCatalog } from '@run-planner/hades2-catalog';
import { declarations } from '@run-planner/hades2-catalog/test-support';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createExitSelectionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createTraitOfferAddress,
  encodeProjectDocument,
  hermesShrineDeliveryEntryKey,
  parseProjectDocument,
  roomActionKey,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import { standShrinesOffLostAnchors } from '@run-planner/engine/project-migration';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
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
const bossEntry = createAcquisitionEntryAddress(
  createAcquisitionSiteAddress(createOccurrenceAddress(pBiome, boss), 'hermesShrineDelivery'),
  hermesShrineDeliveryEntryKey(
    createOccurrenceAddress(pBiome, createOccurrenceId('surface-p-7-2-p_reprieve01')),
    'initial:secondLeft',
  ),
);
const rushedKey = hermesShrineDeliveryEntryKey(reprieve, 'initial:first');
const laterKey = hermesShrineDeliveryEntryKey(reprieve, 'initial:secondLeft');
const rushedPickup: RoomActionReference = {
  kind: 'interactAcquisitionEntry',
  siteKey: 'hermesShrineDelivery',
  entryKey: rushedKey,
};

/**
 * A plan saved at 105.0 through the P Reprieve, buying from its Shrine on the
 * lost base: one item rushed and picked up there, and a boon box delivered at
 * the Boss, its boon picked there.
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
    ['secondLeft', 'BlindBoxLoot'],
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
  project = placeDueHermesShrineDeliveries(project, catalogBefore);
  project = applyProjectCommand(project, catalogBefore, {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry: bossEntry,
    value: { rewardType: 'BlindBoxLoot', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
  });
  // The box's Apollo screen, as the editor starts it, with its third boon picked.
  const assembly = simulateProjectAssembly(catalogBefore, project);
  const screen = createTraitOfferAddress(bossEntry, 'hiddenSource');
  const draft = createPreparedProjectCandidateSession(
    catalogBefore,
    assembly,
  ).traitOfferStartingOutcome(screen, 'Apollo');
  if (draft?.kind !== 'traits') throw new Error('the box has no Apollo screen');
  return applyProjectCommand(project, catalogBefore, {
    kind: 'ReplaceTraitOffer',
    trait: screen,
    value: { ...draft, selectedOptionKey: 'option3' },
  });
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

  it('was saved selling two items, one picked up there and a boon box opened at the Boss', () => {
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
    expect(
      pOccurrence(saved, boss).acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[laterKey],
    ).toMatchObject({
      offer: {
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
      },
      traitOffersByAcquisitionRole: { hiddenSource: { selectedOptionKey: 'option3' } },
    });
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
