import {
  applyProjectCommand,
  createExitDecisionAddress,
  createHubDecisionAddress,
  createOccurrenceId,
  createProjectDocument,
  decodeProjectDocument,
  encodeProjectDocument,
  type ProjectDocument,
  type RoomActionReference,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import { dreamMixedHandoffProject } from '@run-planner/test-fixtures/dream';
import { legacySchema99Body } from '@run-planner/test-fixtures/shared';
import {
  loadSurfaceNEntryFrontierProject,
  loadSurfaceNProject,
  nBiome,
  nOccurrenceIds,
} from '@run-planner/test-fixtures/surface';

import {
  CATALOG_VERSION,
  OUTPUT_SCHEMA_VERSION,
  migrateProjectDocument,
} from '@planner/persistence/project-95-to-96.js';
import { migrateProjectDocument as migrate96To97 } from '@planner/persistence/project-96-to-97.js';
import { migrateProjectDocument as migrate97To98 } from '@planner/persistence/project-97-to-98.js';
import { migrateProjectDocument as migrate98To99 } from '@planner/persistence/project-98-to-99.js';
import { migrateProjectDocument as migrate99To100 } from '@planner/persistence/project-99-to-100.js';
import { migrateProjectDocument as migrate100To101 } from '@planner/persistence/project-100-to-101.js';
import { migrateProjectDocument as migrate101To102 } from '@planner/persistence/project-101-to-102.js';
import { liftProjectDocument as lift102To103 } from '@planner/persistence/project-102-to-103.js';
import { liftProjectDocument as lift103To104 } from '@planner/persistence/project-103-to-104.js';
import { liftProjectDocument as lift104To105 } from '@planner/persistence/project-104-to-105.js';

/** The schema 102 plan past the later lifts, as the current codec reads it. */
const migrate102To103 = (document: unknown): unknown =>
  lift104To105(lift103To104(lift102To103(document))).document;

type Encoded = {
  schemaVersion: number;
  route: {
    biomes: {
      topology: {
        occurrences: { occurrenceId: string }[];
        decisions: { kind: string; source?: { kind: string } }[];
        fixedRoomLinks: unknown[];
      } | null;
    }[];
  };
};

/** The schema-95 shape of a project: every Hub without its completed-Hub chain. */
function withoutChain(project: ProjectDocument): Encoded {
  const encoded = legacySchema99Body(JSON.parse(encodeProjectDocument(project)) as Encoded);
  encoded.schemaVersion = 95;
  for (const biome of encoded.route.biomes) {
    const topology = biome.topology;
    if (topology === null) continue;
    const handoff = topology.decisions.find(
      (decision) => decision.kind === 'exit' && decision.source?.kind === 'hubDecision',
    );
    const prebossId = (handoff as { normal?: { targets: { occurrenceId: string }[] } } | undefined)
      ?.normal?.targets[0]?.occurrenceId;
    if (prebossId === undefined) continue;
    const chain = new Set([prebossId, `${prebossId}:boss`, `${prebossId}:postboss`]);
    topology.decisions = topology.decisions.filter((decision) => decision !== handoff);
    topology.occurrences = topology.occurrences.filter(
      (occurrence) => !chain.has(occurrence.occurrenceId),
    );
    topology.fixedRoomLinks = [];
  }
  return encoded;
}

/**
 * What an old save holds once migrated, where room creation now seeds no rows:
 * schema-95 Hub creation seeded the N Boss's required reward and Postboss's
 * fountain, and schema 97 gave every keepsake rack its use after the fountain.
 * An old save's kill race was a win by omission, where a new room leaves it unanswered.
 */
function withLegacySeededRows(project: ProjectDocument): ProjectDocument {
  const seeded = (biomeKey: string, occurrence: RoomOccurrence): RoomActionReference[] => {
    const order = [...occurrence.roomActions.order];
    if (biomeKey === 'N' && order.length === 0) {
      if (occurrence.occurrenceId.endsWith(':boss')) order.push({ kind: 'collectRequiredReward' });
      if (occurrence.occurrenceId.endsWith(':postboss')) order.push({ kind: 'useFountain' });
    }
    if (
      occurrence.keepsakeRack !== undefined &&
      !order.some((reference) => reference.kind === 'interactKeepsakeRack')
    ) {
      const fountain = order.findIndex((reference) => reference.kind === 'useFountain');
      order.splice(fountain < 0 ? order.length : fountain + 1, 0, {
        kind: 'interactKeepsakeRack',
      });
    }
    return order;
  };
  return {
    ...project,
    route: {
      ...project.route,
      biomes: project.route.biomes.map((biome) =>
        biome.topology === null
          ? biome
          : {
              ...biome,
              topology: {
                ...biome.topology,
                occurrences: biome.topology.occurrences.map((occurrence) => ({
                  ...occurrence,
                  encounters: {
                    ...occurrence.encounters,
                    nemesisBetOutcomeByPhase: Object.fromEntries(
                      Object.entries(occurrence.encounters.nemesisBetOutcomeByPhase).map(
                        ([phaseKey, outcome]) => [phaseKey, outcome ?? 'win'],
                      ),
                    ),
                  },
                  roomActions: { order: seeded(biome.biomeKey, occurrence) },
                })),
              },
            },
      ),
    },
  };
}

/** The plan without the positions a pre-102 save cannot hold and this chain does not refill. */
function withoutPositions(document: unknown): unknown {
  return JSON.parse(JSON.stringify(document), (key, value: unknown) =>
    key === 'layout' || key === 'anchorId' || key === 'spawnPointIndex' ? undefined : value,
  );
}

function migrated(project: ProjectDocument): ProjectDocument {
  return decodeProjectDocument(
    migrate102To103(
      migrate101To102(
        migrate100To101(
          migrate99To100(
            migrate98To99(
              migrate97To98(migrate96To97(migrateProjectDocument(withoutChain(project)))),
            ),
          ),
          { catalog },
        ),
        { catalog },
      ),
    ) as never,
    catalog,
  );
}

/** Dream N with a freshly created Hub, so its chain holds declaration defaults. */
function dreamHubRecreated(project: ProjectDocument): ProjectDocument {
  const dreamN = { kind: 'biome', routeKey: 'Dream', biomeKey: 'N' } as const;
  const dreamHub = createHubDecisionAddress(dreamN, 'hub');
  const withoutHub = applyProjectCommand(project, catalog, {
    kind: 'RemoveHubDecision',
    hub: dreamHub,
  });
  const preHub = withoutHub.route.biomes
    .find((biome) => biome.biomeKey === 'N')
    ?.topology?.decisions.find(
      (decision) => decision.kind === 'exit' && decision.normal.targets.length === 0,
    );
  if (preHub?.kind !== 'exit') throw new Error('Dream N has no terminal envelope');
  return applyProjectCommand(withoutHub, catalog, {
    kind: 'ReplaceWithHubDecision',
    decision: createExitDecisionAddress(dreamN, preHub.source),
    hub: dreamHub,
    prebossOccurrenceId: createOccurrenceId('N:preboss'),
  });
}

function hubOpened(project: ProjectDocument): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceWithHubDecision',
    decision: createExitDecisionAddress(nBiome, {
      kind: 'occurrence',
      occurrenceId: nOccurrenceIds.preHub,
    }),
    hub: createHubDecisionAddress(nBiome, 'hub'),
    prebossOccurrenceId: createOccurrenceId('N:preboss'),
  });
}

describe('schema 95 to 96 completed-Hub chain migration', () => {
  it('gives a Hub without its chain what Hub creation built', () => {
    const created = hubOpened(loadSurfaceNEntryFrontierProject());
    expect(withoutPositions(migrated(created))).toEqual(
      withoutPositions(withLegacySeededRows(created)),
    );
  });

  it('resolves the Rivals Boss and the Dream Postboss from the route position', () => {
    const rivals = hubOpened(
      applyProjectCommand(loadSurfaceNEntryFrontierProject(), catalog, {
        kind: 'ReplaceFearVowRank',
        route: { kind: 'route', routeKey: 'Surface' },
        vowKey: 'BossDifficultyShrineUpgrade',
        rank: 1,
      }),
    );
    expect(withoutPositions(migrated(rivals))).toEqual(
      withoutPositions(withLegacySeededRows(rivals)),
    );
    expect(encodeProjectDocument(rivals)).toContain('"gameName": "N_Boss02"');

    const dream = dreamHubRecreated(dreamMixedHandoffProject());
    expect(encodeProjectDocument(dream)).toContain('"gameName": "Dream_PostBoss03"');
    expect(withoutPositions(migrated(dream))).toEqual(
      withoutPositions(withLegacySeededRows(dream)),
    );
  });

  it.each([
    [2, 'N_Boss01'],
    [3, 'N_Boss02'],
  ] as const)('resolves Rivals rank %i against Dream N at ordinal 3', (rank, bossGameName) => {
    const dream = dreamHubRecreated(
      applyProjectCommand(dreamMixedHandoffProject(), catalog, {
        kind: 'ReplaceFearVowRank',
        route: { kind: 'route', routeKey: 'Dream' },
        vowKey: 'BossDifficultyShrineUpgrade',
        rank,
      }),
    );
    expect(encodeProjectDocument(dream)).toContain(`"gameName": "${bossGameName}"`);
    expect(withoutPositions(migrated(dream))).toEqual(
      withoutPositions(withLegacySeededRows(dream)),
    );
  });

  it('omits the Postboss when Dream N is the last biome', () => {
    const fixture = dreamMixedHandoffProject();
    const withH = createProjectDocument(catalog, {
      projectId: 'dream-n-last',
      routeKey: 'Dream',
      itineraryBiomeKeys: ['Q', 'F', 'H', 'N'],
      configuredBiomeCount: 3,
    });
    const hPlan = withH.route.biomes.find((biome) => biome.biomeKey === 'H');
    if (hPlan === undefined) throw new Error('Dream H plan is missing');
    const [q, f, n] = fixture.route.biomes;
    if (q === undefined || f === undefined || n === undefined) {
      throw new Error('Dream fixture biomes are missing');
    }
    const encoded = JSON.parse(
      encodeProjectDocument({
        ...fixture,
        route: {
          ...fixture.route,
          itineraryBiomeKeys: ['Q', 'F', 'H', 'N'],
          biomes: [q, f, { ...hPlan, topology: null }, n],
        },
      }),
    ) as Encoded;
    // The last biome has no Postboss, so the earlier position's one is dropped.
    const nTopology = encoded.route.biomes[3]!.topology!;
    nTopology.occurrences = nTopology.occurrences.filter(
      (occurrence) => !occurrence.occurrenceId.endsWith(':postboss'),
    );
    nTopology.fixedRoomLinks = nTopology.fixedRoomLinks.slice(0, 1);
    const placed = decodeProjectDocument(encoded as never, catalog);
    const dream = dreamHubRecreated(placed);
    const nRooms = dream.route.biomes.find((biome) => biome.biomeKey === 'N')?.topology
      ?.occurrences;
    expect(nRooms?.some((occurrence) => occurrence.gameName.includes('PostBoss'))).toBe(false);
    expect(nRooms?.some((occurrence) => occurrence.gameName === 'N_Boss01')).toBe(true);
    expect(withoutPositions(migrated(dream))).toEqual(
      withoutPositions(withLegacySeededRows(dream)),
    );
  });

  it('keeps a Hub that owns its chain and every imported identity unchanged', () => {
    const project = loadSurfaceNProject();
    const source = legacySchema99Body(JSON.parse(encodeProjectDocument(project)) as Encoded);
    source.schemaVersion = 95;
    const result = migrateProjectDocument(source) as Encoded;
    expect(result).toEqual({ ...source, schemaVersion: OUTPUT_SCHEMA_VERSION });
    expect(
      encodeProjectDocument(
        decodeProjectDocument(
          migrate102To103(
            migrate101To102(
              migrate100To101(migrate99To100(migrate98To99(migrate97To98(migrate96To97(result)))), {
                catalog,
              }),
              { catalog },
            ),
          ) as never,
          catalog,
        ),
      ),
    ).toBe(encodeProjectDocument(withoutPositions(project) as ProjectDocument));
  });

  it('rejects another source schema or catalog', () => {
    expect(() =>
      migrateProjectDocument({ schemaVersion: 94, catalogVersion: CATALOG_VERSION }),
    ).toThrow(/expects schema 95/);
    expect(() => migrateProjectDocument({ schemaVersion: 95, catalogVersion: 'other' })).toThrow(
      /expects catalog/,
    );
  });
});
