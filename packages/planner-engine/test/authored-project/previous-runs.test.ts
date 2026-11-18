import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';
import {
  applyProjectCommand,
  createProjectDocument,
  createRouteAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  previousRunsDomain,
  ProjectCommandContractError,
  ProjectDocumentContractError,
  type PreviousRuns,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';

const route = createRouteAddress('Underworld');
const replace = (document: ProjectDocument, previousRuns: PreviousRuns) =>
  applyProjectCommand(document, catalog, { kind: 'ReplacePreviousRuns', route, previousRuns });
const withRaw = (document: ProjectDocument, value: unknown): unknown => ({
  ...document,
  route: { ...document.route, previousRuns: value },
});

describe('Previous-run flags', () => {
  it('holds the route its own Story rooms and four biomes of tool points', () => {
    const domain = (routeKey: string, itineraryBiomeKeys: readonly string[]) =>
      previousRunsDomain(catalog, { routeKey, itineraryBiomeKeys });
    const both = ['Shovel', 'Pickaxe'];
    expect(domain('Underworld', ['F', 'G', 'H', 'I'])).toEqual({
      storyRooms: [
        { gameName: 'F_Story01', biomeKey: 'F', runs: 3 },
        { gameName: 'G_Story01', biomeKey: 'G', runs: 6 },
      ],
      toolPoints: ['F', 'G', 'H', 'I'].map((biomeKey) => ({ biomeKey, families: both })),
    });
    expect(domain('Surface', ['N', 'O', 'P', 'Q'])).toEqual({
      storyRooms: [],
      toolPoints: ['N', 'O', 'P', 'Q'].map((biomeKey) => ({ biomeKey, families: both })),
    });
    // Dream sets up no resource points; a brand-new profile has no previous runs.
    expect(domain('Dream', ['F', 'G', 'O', 'P'])).toEqual({
      storyRooms: [
        { gameName: 'F_Story01', biomeKey: 'F', runs: 3 },
        { gameName: 'G_Story01', biomeKey: 'G', runs: 6 },
      ],
      toolPoints: [],
    });
    expect(domain('FreshFile', ['F', 'G', 'H', 'I'])).toEqual({ storyRooms: [], toolPoints: [] });
  });

  it('is absent while every flag is off and round-trips through the codec', () => {
    const project = createCompleteFGProject();
    expect(project.route).not.toHaveProperty('previousRuns');
    const flagged = replace(project, {
      forcedToolPoints: { G: ['Pickaxe', 'Shovel'], F: ['Pickaxe'] },
      forcedStoryRooms: ['G_Story01', 'F_Story01'],
    });
    // Commands accept any order and store the canonical one.
    expect(flagged.route.previousRuns).toEqual({
      forcedStoryRooms: ['F_Story01', 'G_Story01'],
      forcedToolPoints: { F: ['Pickaxe'], G: ['Shovel', 'Pickaxe'] },
    });
    const decoded = decodeProjectDocument(JSON.parse(encodeProjectDocument(flagged)), catalog);
    expect(decoded.route.previousRuns).toEqual(flagged.route.previousRuns);
    expect(replace(flagged, flagged.route.previousRuns!)).toBe(flagged);
    const cleared = replace(flagged, {});
    expect(cleared.route).not.toHaveProperty('previousRuns');
  });

  it('decodes strictly', () => {
    const project = createCompleteFGProject();
    for (const value of [
      {},
      { forcedStoryRooms: [] },
      { forcedStoryRooms: ['I_Story01'] },
      { forcedStoryRooms: ['F_Story01', 'F_Story01'] },
      { forcedStoryRooms: ['G_Story01', 'F_Story01'] },
      { forcedToolPoints: {} },
      { forcedToolPoints: { F: [] } },
      { forcedToolPoints: { F: ['Exorcism'] } },
      { forcedToolPoints: { F: ['Pickaxe', 'Shovel'] } },
      { forcedToolPoints: { G: ['Shovel'], F: ['Shovel'] } },
      { forcedToolPoints: { N: ['Shovel'] } },
      { forcedStoryRooms: ['F_Story01'], extra: true },
    ])
      expect(
        () => decodeProjectDocument(withRaw(project, value), catalog),
        JSON.stringify(value),
      ).toThrow(ProjectDocumentContractError);
  });

  it('refuses a flag the route cannot hold', () => {
    const project = createCompleteFGProject();
    expect(() => replace(project, { forcedStoryRooms: ['N_Story01'] })).toThrow(
      ProjectCommandContractError,
    );
    expect(() => replace(project, { forcedToolPoints: { O: ['Shovel'] } })).toThrow(
      ProjectCommandContractError,
    );
    const fresh = createProjectDocument(catalog, {
      routeKey: 'FreshFile',
      configuredBiomeCount: 1,
      projectId: 'fresh-previous-runs',
    });
    expect(() =>
      applyProjectCommand(fresh, catalog, {
        kind: 'ReplacePreviousRuns',
        route: createRouteAddress('FreshFile'),
        previousRuns: { forcedStoryRooms: ['F_Story01'] },
      }),
    ).toThrow(ProjectCommandContractError);
  });

  it('keeps the flags of biomes a Dream re-pick keeps', () => {
    const dreamRoute = createRouteAddress('Dream');
    const dream = applyProjectCommand(
      createProjectDocument(catalog, {
        routeKey: 'Dream',
        itineraryBiomeKeys: ['G', 'F', 'H', 'N'],
        configuredBiomeCount: 1,
        projectId: 'dream-previous-runs',
      }),
      catalog,
      {
        kind: 'ReplacePreviousRuns',
        route: dreamRoute,
        previousRuns: { forcedStoryRooms: ['G_Story01', 'F_Story01'] },
      },
    );
    const repick = (itineraryBiomeKeys: readonly string[]) =>
      applyProjectCommand(dream, catalog, {
        kind: 'ReplaceDreamItinerary',
        route: dreamRoute,
        itineraryBiomeKeys,
      }).route.previousRuns;
    expect(repick(['G', 'I', 'F', 'H'])).toEqual({ forcedStoryRooms: ['G_Story01', 'F_Story01'] });
    expect(repick(['G', 'I', 'H', 'N'])).toEqual({ forcedStoryRooms: ['G_Story01'] });
  });
});
