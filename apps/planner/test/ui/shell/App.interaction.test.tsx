// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  applyProjectCommand,
  createAllTogetherSetAddress,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBatchRewardStoreAddress,
  createEncounterPhaseAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRouteAddress,
  createRouteStartKeepsakeSelectionAddress,
  createStartingRewardAddress,
  createTargetAddress,
  createTraitOfferAddress,
  createTraitAcquisitionTargetAddress,
  createShopOfferAddress,
  semanticAddressKey,
  seaStarDuplicateSiteKey,
  decodeProjectDocument,
  encodeProjectDocument,
} from '@run-planner/engine/authored-project';
import { derivedAcquisitionEntriesForProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import { catalog } from '@run-planner/hades2-catalog';
import { afterEach, describe, expect, it } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import {
  authoredProjectCommandDispatched,
  authoredProjectReplaced,
} from '@planner/state/projectWorkspaceSlice';
import {
  findingSelected,
  routePanelSelected,
  semanticOwnerFocused,
  semanticOwnerNavigated,
  traitOfferDialogOpened,
} from '@planner/state/editorSessionSlice';
import { renderPlannerForInteraction } from '@planner-test/fixtures/renderPlanner';
import {
  createGoldenEchoGiftHammerPendingProject,
  echoGiftHammerReplayAddress,
} from '@planner-test/fixtures/echoGiftHammer';
import { createEchoGoldHPrebossProject } from '@run-planner/test-fixtures/underworld';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import {
  reachedTraitOffers,
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  prepareLegalPomTraitOffers,
  replaceTestPlacedItem,
  supportedTraitOffer,
} from '@run-planner/test-fixtures/shared';
import {
  createCompleteFGProject,
  createGoldenFGHProject,
  createGoldenFGHIProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenGBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import {
  loadSurfaceNOPQProject,
  loadSurfaceNResourcesProject,
  pBiome,
  pOccurrenceId,
  pOccurrenceIds,
} from '@run-planner/test-fixtures/surface';
import { loadSurfaceSeleneHexPathCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { semanticFindingKey } from '@planner/projections/evaluationProjection';
import { dialogFinding } from '@planner-test/support/editor-dialog';

afterEach(cleanup);

async function expectAboutBuildIdentity(startWithProject: boolean): Promise<void> {
  const view = renderPlannerForInteraction({ startWithProject });
  // About lives on Home, which an open plan's editor returns to.
  if (startWithProject) await view.user.click(screen.getByRole('button', { name: 'Home' }));
  await view.user.click(screen.getByRole('button', { name: 'About' }));

  const about = await screen.findByLabelText('About Run Planner');
  const summary = about.querySelector('.about-product-summary');
  expect(summary).not.toBeNull();
  expect(summary!.textContent).toMatch(/^VersionDevelopmentBuildLocal buildSchema105Catalog/);
}

function configuredBiomeCount(
  application: ReturnType<typeof renderPlannerForInteraction>['application'],
) {
  return application.store.getState().projectWorkspace.history!.present.route?.biomes.length;
}

function projectWithArtemisInErebus() {
  const initial = createCompleteFGProject();
  const phase = createEncounterPhaseAddress(
    goldenFBiome,
    { kind: 'occurrence', occurrenceId: goldenFOccurrenceId(5, 1) },
    'Encounter',
  );
  return {
    phase,
    project: authorTestTraitsAndRequiredItems(
      applyProjectCommand(initial, catalog, {
        kind: 'SelectEncounter',
        phase,
        encounterKey: 'ArtemisCombatF',
      }),
    ),
  };
}

function seaStarRewardFixture() {
  const start = createOccurrenceId('sea-star-app-start');
  const preSeaStar = createOccurrenceId('sea-star-app-pre-trait');
  const seaStar = createOccurrenceId('sea-star-app-trait');
  const target = createOccurrenceId('sea-star-app-target');
  const startReward = createIncomingRewardAddress(goldenFBiome, start);
  const preSeaStarReward = createIncomingRewardAddress(goldenFBiome, preSeaStar);
  const seaStarReward = createIncomingRewardAddress(goldenFBiome, seaStar);
  const targetReward = createIncomingRewardAddress(goldenFBiome, target);
  let project = createProjectDocument(catalog, {
    projectId: 'sea-star-app-workflow',
    routeKey: 'Underworld',
    configuredBiomeCount: 1,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateStart',
    biome: goldenFBiome,
    occurrenceId: start,
    gameName: 'F_Opening01',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Underworld'),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
  });
  project = authorTestTraitsAndRequiredItems(project);
  const openingOffer = supportedTraitOffer(
    project,
    createTraitOfferAddress(startReward, 'source'),
    'Poseidon',
    'PoseidonWeaponBoon',
  );
  if (openingOffer === undefined) throw new Error('Sea Star fixture has no opening Poseidon offer');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(startReward, 'source'),
    value: openingOffer,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: createExitDecisionAddress(goldenFBiome, { kind: 'occurrence', occurrenceId: start }),
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBatchRewardStore',
    rewardStore: createBatchRewardStoreAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: start,
    }),
    storeKey: 'MetaProgress',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(goldenFBiome, { kind: 'occurrence', occurrenceId: start }, 'exit1'),
    occurrenceId: preSeaStar,
    gameName: 'F_Combat02',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: preSeaStarReward,
    value: { rewardType: 'MetaCurrencyDrop' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: preSeaStar,
    }),
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBatchRewardStore',
    rewardStore: createBatchRewardStoreAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: preSeaStar,
    }),
    storeKey: 'RunProgress',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: preSeaStar },
      'exit1',
    ),
    occurrenceId: seaStar,
    gameName: 'F_Combat03',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: preSeaStar },
      'exit2',
    ),
    occurrenceId: createOccurrenceId('sea-star-app-pre-trait-sibling'),
    gameName: 'F_Combat03',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(
      goldenFBiome,
      createOccurrenceId('sea-star-app-pre-trait-sibling'),
    ),
    value: { rewardType: 'MaxManaDrop' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: preSeaStar,
    }),
    value: { kind: 'normal', exitKey: 'exit1' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: seaStarReward,
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
  });
  project = authorTestTraitsAndRequiredItems(project);
  const seaStarOffer = supportedTraitOffer(
    project,
    createTraitOfferAddress(seaStarReward, 'source'),
    'Poseidon',
    'DoubleRewardBoon',
  );
  if (seaStarOffer === undefined) throw new Error('Sea Star fixture has no later Poseidon offer');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(seaStarReward, 'source'),
    value: seaStarOffer,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: createExitDecisionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: seaStar,
    }),
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBatchRewardStore',
    rewardStore: createBatchRewardStoreAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: seaStar,
    }),
    storeKey: 'RunProgress',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: seaStar },
      'exit1',
    ),
    occurrenceId: target,
    gameName: 'F_Combat04',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId: seaStar },
      'exit2',
    ),
    occurrenceId: createOccurrenceId('sea-star-app-trait-sibling'),
    gameName: 'F_Combat04',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(
      goldenFBiome,
      createOccurrenceId('sea-star-app-trait-sibling'),
    ),
    value: { rewardType: 'WeaponUpgrade' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(goldenFBiome, {
      kind: 'occurrence',
      occurrenceId: seaStar,
    }),
    value: { kind: 'normal', exitKey: 'exit1' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: targetReward,
    value: { rewardType: 'RoomMoneyDrop' },
  });
  return {
    project: collectTestRequiredItems(project),
    targetReward,
    targetAcquisition: createAcquisitionRoleAddress(targetReward, 'self'),
    target,
  };
}

function concaveStoneTraitFixture() {
  const base = seaStarRewardFixture();
  let project = applyProjectCommand(base.project, catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: {
      kind: 'keepsakeSelection',
      routeKey: 'Underworld',
      biomeKey: 'routeStart',
      owner: 'routeStart',
    },
    keepsakeKey: 'UnpickedBoonKeepsake',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceConcaveStoneResult',
    trait: createTraitOfferAddress(
      createIncomingRewardAddress(goldenFBiome, createOccurrenceId('sea-star-app-start')),
      'source',
    ),
    value: { kind: 'noProc' },
  });
  return project;
}

function staleConcaveStoneTraitFixture() {
  const target = createTraitOfferAddress(
    createIncomingRewardAddress(goldenFBiome, createOccurrenceId('sea-star-app-trait')),
    'source',
  );
  let project = applyProjectCommand(seaStarRewardFixture().project, catalog, {
    kind: 'ReplaceConcaveStoneResult',
    trait: target,
    value: { kind: 'proc', optionKey: 'option2' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: {
      kind: 'keepsakeSelection',
      routeKey: 'Underworld',
      biomeKey: 'routeStart',
      owner: 'routeStart',
    },
    keepsakeKey: 'ManaOverTimeRefundKeepsake',
  });
  return { project, target };
}

function heroicConcaveStoneTraitFixture() {
  const startReward = createIncomingRewardAddress(
    goldenFBiome,
    createOccurrenceId('sea-star-app-start'),
  );
  const targetReward = createIncomingRewardAddress(
    goldenFBiome,
    createOccurrenceId('sea-star-app-trait'),
  );
  const target = createTraitOfferAddress(targetReward, 'source');
  let project = applyProjectCommand(seaStarRewardFixture().project, catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: {
      kind: 'keepsakeSelection',
      routeKey: 'Underworld',
      biomeKey: 'routeStart',
      owner: 'routeStart',
    },
    keepsakeKey: 'UnpickedBoonKeepsake',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceConcaveStoneResult',
    trait: createTraitOfferAddress(startReward, 'source'),
    value: { kind: 'noProc' },
  });
  project = replaceTestPlacedItem(project, {
    kind: 'ReplaceIncomingReward',
    reward: targetReward,
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'DemeterUpgrade' } },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: target,
    value: {
      kind: 'traits',
      giverKey: 'Demeter',
      options: [
        { traitKey: 'KeepsakeLevelBoon', rarity: 'Duo' },
        { traitKey: 'DemeterWeaponBoon', rarity: 'Common' },
        { traitKey: 'DemeterSpecialBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
    },
  });
  return { project, target };
}

function allTogetherFindingFixture() {
  const application = createApplication();
  let project = createCompleteFGProject();
  const plans = [
    [goldenFBiome, goldenFOccurrenceId(2, 1), 'HeraCastBoon'],
    [goldenFBiome, goldenFOccurrenceId(6, 1), 'OmegaHeraProjectileBoon'],
    // G's opening batch is a Meta batch run-wide, so the Hera chain
    // starts at the biome's first Run-bag door.
    [goldenGBiome, goldenGOccurrenceId(4, 1), 'DamageSharePotencyBoon'],
    [goldenGBiome, goldenGOccurrenceId(6, 1), 'HeraSprintBoon'],
    [goldenGBiome, goldenGOccurrenceId(7, 1), 'AllElementalBoon'],
  ] as const;
  let target: ReturnType<typeof createTraitOfferAddress> | undefined;
  let optionKey: 'option1' | 'option2' | 'option3' | undefined;
  for (const [biomeAddress, occurrenceId, traitKey] of plans) {
    const reward = createIncomingRewardAddress(biomeAddress, occurrenceId);
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'HeraUpgrade' } },
    });
    project = authorTestTraitsAndRequiredItems(project);
    const prepared = prepareLegalPomTraitOffers(project);
    project = prepared.project;
    const trace = reachedTraitOffers(project).find(
      (candidate) =>
        semanticAddressKey(candidate.address.owner) === semanticAddressKey(reward) &&
        candidate.acquisitionRole === 'source',
    );
    if (trace === undefined) throw new Error(`missing reached ${traitKey} offer`);
    const value = supportedTraitOffer(project, trace.address, 'Hera', traitKey);
    if (value === undefined || value.kind !== 'traits')
      throw new Error(`missing supported ${traitKey} offer`);
    const completeValue =
      traitKey !== 'AllElementalBoon'
        ? value
        : Object.freeze({
            ...value,
            options: Object.freeze(
              value.options.map((option) => {
                return option.traitKey !== 'AllElementalBoon'
                  ? option
                  : Object.freeze({
                      ...option,
                      allTogetherResult: Object.freeze({
                        earth: null,
                        fire: 'ElementalBaseDamageBoon',
                        air: 'ElementalDamageFloorBoon',
                        water: 'ElementalHealthBoon',
                      }),
                    });
              }),
            ) as typeof value.options,
          });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceTraitOffer',
      trait: trace.address,
      value: completeValue,
    });
    if (traitKey === 'AllElementalBoon') {
      target = trace.address;
      optionKey = completeValue.selectedOptionKey;
    }
  }
  if (target === undefined || optionKey === undefined)
    throw new Error('All Together target was not prepared');
  const set = createAllTogetherSetAddress(target, optionKey, 'earth');
  const occurrence = createOccurrenceAddress(goldenGBiome, goldenGOccurrenceId(7, 1));
  return { application, occurrence, project, set, target };
}

describe('About build identity', () => {
  it('shows Version and Build before Schema and Catalog before and after a project is open', async () => {
    await expectAboutBuildIdentity(false);
    cleanup();
    await expectAboutBuildIdentity(true);
  });
});

/** Route-start choices live on the Loadout panel; the workspace opens on Route. */
const openLoadout = (user: ReturnType<typeof renderPlannerForInteraction>['user']) =>
  user.click(
    within(screen.getByRole('navigation', { name: /panels$/ })).getByRole('button', {
      name: 'Loadout',
    }),
  );

describe('planner history interaction', () => {
  it('keeps the one route repair in the header on every panel and navigates to its owner', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHProject()));
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceRouteLoadout',
        route: createRouteAddress('Underworld'),
        weaponKey: 'WeaponDagger',
        aspectKey: 'DaggerBackstabAspect',
      }),
    );
    const issue = application.store.getState().projectWorkspace.assembly!.evaluation.issue;
    if (issue === undefined) throw new Error('weapon change must produce a repair');
    const { user } = renderPlannerForInteraction({ application });
    const repair = () => {
      const headings = screen.getAllByRole('heading', { name: 'Next repair' });
      expect(headings).toHaveLength(1);
      const section = headings[0]!.closest('section')!;
      expect(section.closest('header')).not.toBeNull();
      return section;
    };

    await user.click(screen.getByRole('button', { name: 'Erebus' }));
    const copy = repair().textContent;
    for (const label of ['Oceanus', 'Loadout', 'Traits']) {
      await user.click(screen.getByRole('button', { name: label }));
      expect(repair().textContent).toBe(copy);
    }

    expect(screen.queryByRole('region', { name: 'Erebus route structure' })).toBeNull();
    const entries = within(repair()).getAllByRole('button');
    expect(entries).toHaveLength(1);
    await user.click(entries[0]!);
    expect(application.store.getState().editorSession.selectedFinding).toMatchObject({
      key: issue.regionKey,
      origin: issue.owner,
    });
    // The repair's owner sits in Erebus, which the pill opens.
    expect(screen.getByRole('region', { name: 'Erebus route structure' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('folds the panel navigation and the biome rail and restores those choices', async () => {
    const stored = {
      navigation: undefined as boolean | undefined,
      rail: undefined as boolean | undefined,
    };
    const navigationPinPreference = {
      read: () => stored.navigation,
      write: (pinned: boolean) => {
        stored.navigation = pinned;
      },
    };
    const biomeRailPinPreference = {
      read: () => stored.rail,
      write: (pinned: boolean) => {
        stored.rail = pinned;
      },
    };
    const open = () => {
      const application = createApplication();
      application.store.dispatch(authoredProjectReplaced(createGoldenFGHProject()));
      return renderPlannerForInteraction({
        application,
        biomeRailPinPreference,
        navigationPinPreference,
      });
    };

    const first = open();
    await first.user.click(screen.getByRole('button', { name: 'Erebus' }));
    await first.user.click(screen.getByRole('button', { name: 'Unpin panels' }));
    expect(stored.navigation).toBe(false);
    expect(screen.getByRole('button', { name: 'Show panels' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
    await first.user.click(screen.getByRole('button', { name: 'Fold rooms' }));
    expect(stored.rail).toBe(false);
    expect(screen.getByRole('button', { name: 'Show rooms' })).toBeTruthy();
    first.unmount();

    const second = open();
    expect(screen.getByRole('button', { name: 'Show panels' })).toBeTruthy();
    await second.user.click(screen.getByRole('button', { name: 'Show panels' }));
    await second.user.click(screen.getByRole('button', { name: 'Erebus' }));
    expect(screen.getByRole('button', { name: 'Show rooms' })).toBeTruthy();
    await second.user.click(screen.getByRole('button', { name: 'Show rooms' }));
    await second.user.click(screen.getByRole('button', { name: 'Pin rooms' }));
    expect(stored.rail).toBe(true);
    expect(screen.getByRole('button', { name: 'Fold rooms' })).toBeTruthy();
  });

  it('repeatedly routes the selected Fields Optional 3 issue to its Overview picker', async () => {
    const application = createApplication();
    const original = createGoldenFGHProject();
    const fields = original.route.biomes
      .find((biome) => biome.biomeKey === 'H')
      ?.topology?.occurrences.find((room) => room.gameName === 'H_Combat02');
    if (fields?.state.kind !== 'fieldsCombat') throw new Error('H_Combat02 fixture is missing');
    const project = {
      ...original,
      route: {
        ...original.route,
        biomes: original.route.biomes.map((biome) =>
          biome.biomeKey !== 'H' || biome.topology === null
            ? biome
            : {
                ...biome,
                topology: {
                  ...biome.topology,
                  occurrences: biome.topology.occurrences.map((room) =>
                    room.occurrenceId !== fields.occurrenceId || room.state.kind !== 'fieldsCombat'
                      ? room
                      : {
                          ...room,
                          state: {
                            ...room.state,
                            optionalRewardCount: 3,
                            optionalRewards: { ...room.state.optionalRewards, optional3: null },
                          },
                        },
                  ),
                },
              },
        ),
      },
    };
    application.store.dispatch(authoredProjectReplaced(project));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const finding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (entry) =>
          entry.code === 'rewardMissing' &&
          entry.origin.kind === 'localReward' &&
          entry.origin.slotKey === 'optional3' &&
          entry.origin.occurrenceId === fields.occurrenceId,
      );
    if (finding === undefined) throw new Error('Optional 3 definition finding is missing');
    const destination = workspace.focusByOwner.get(semanticAddressKey(finding.origin))!;
    const issue = application.store.getState().projectWorkspace.assembly!.evaluation.issue;
    if (
      issue === undefined ||
      semanticAddressKey(issue.owner) !== semanticAddressKey(finding.origin)
    ) {
      throw new Error('Optional 3 must be the selected assessment issue');
    }
    application.store.dispatch(
      semanticOwnerNavigated(
        createOccurrenceAddress(
          { kind: 'biome', routeKey: 'Underworld', biomeKey: 'H' },
          fields.occurrenceId,
        ),
      ),
    );
    const view = renderPlannerForInteraction({ application });
    const targetSelector = `[data-semantic-owner='${semanticAddressKey(destination.focusAddress)}']`;
    const picker = view.container.querySelector<HTMLButtonElement>(targetSelector);
    expect(picker?.tagName).toBe('BUTTON');
    expect(picker?.getAttribute('data-has-findings')).toBe('true');
    expect(picker?.hasAttribute('aria-description')).toBe(true);
    expect(view.container.querySelectorAll(targetSelector)).toHaveLength(1);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
      expect(view.container.querySelector(targetSelector)).toBeNull();
      const repair = screen.getByRole('heading', { name: 'Next repair' }).closest('section');
      if (repair === null) throw new Error('selected repair banner is missing');
      await view.user.click(within(repair).getByRole('button'));
      const repairedPicker = view.container.querySelector<HTMLButtonElement>(targetSelector);
      await waitFor(() => expect(document.activeElement).toBe(repairedPicker));
      expect(repairedPicker?.getAttribute('data-selected-finding')).toBe('true');
      expect(screen.getByRole('tab', { name: 'Room Overview' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(
        Array.from(
          view.container.querySelectorAll('[data-workspace-node][data-selected="true"]'),
        ).map((node) => node.getAttribute('data-workspace-node')),
      ).toEqual([destination.selectedRailKey]);
    }
    expect(application.store.getState().projectWorkspace.history!.present).toBe(project);
  });
  it('keeps the plan name and document history in the header, and project information on Home', async () => {
    const { user } = renderPlannerForInteraction();

    expect(screen.getByRole('textbox', { name: 'Plan name' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Planner sections' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Project history' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'About' })).toBeNull();
    expect(
      within(screen.getByRole('navigation', { name: /panels$/ })).getByRole('button', {
        name: 'Loadout',
      }),
    ).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Home' }));
    await user.click(screen.getByRole('button', { name: 'About' }));

    const about = await screen.findByRole('dialog', { name: 'About Run Planner' });
    expect(within(about).getByText('Schema')).toBeTruthy();
    expect(within(about).getByText('Catalog')).toBeTruthy();
    expect(within(about).queryByText('MIT')).toBeNull();
    expect(within(about).getByRole('heading', { name: 'Keyboard shortcuts' })).toBeTruthy();
    expect(within(about).getByText('App scale', { selector: 'dt' })).toBeTruthy();
    expect(within(about).getByText('Reset scale', { selector: 'dt' })).toBeTruthy();
    expect(within(about).getAllByText('Ctrl/Cmd', { selector: 'kbd' })).toHaveLength(4);
    expect(within(about).queryByText('Rooms')).toBeNull();
  });

  it('binds visible history controls to semantic project history', async () => {
    const { application, user } = renderPlannerForInteraction();
    const undo = screen.getByRole('button', { name: 'Undo' });
    const redo = screen.getByRole('button', { name: 'Redo' });

    expect(undo.classList.contains('quiet-action')).toBe(true);
    expect(redo.classList.contains('quiet-action')).toBe(true);
    expect(undo).toHaveProperty('disabled', true);
    expect(redo).toHaveProperty('disabled', true);

    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );

    expect(configuredBiomeCount(application)).toBe(1);
    expect(application.store.getState().projectWorkspace.history!.past).toHaveLength(1);
    expect(undo).toHaveProperty('disabled', false);
    expect(redo).toHaveProperty('disabled', true);

    await user.click(undo);

    expect(configuredBiomeCount(application)).toBe(0);
    expect(undo).toHaveProperty('disabled', true);
    expect(redo).toHaveProperty('disabled', false);

    await user.click(redo);

    expect(configuredBiomeCount(application)).toBe(1);
    expect(undo).toHaveProperty('disabled', false);
    expect(redo).toHaveProperty('disabled', true);
  });

  it('owns starting reward selection in Loadout before F identity authoring, with Undo', async () => {
    const { application, user } = renderPlannerForInteraction();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );
    await openLoadout(user);

    const startingReward = () => screen.getByRole('button', { name: 'Starting reward' });
    await user.click(startingReward());
    await user.click(within(await screen.findByRole('listbox')).getByText('Hammer'));
    expect(
      application.store.getState().projectWorkspace.history!.present.route.loadout.startingReward,
    ).toMatchObject({ rewardType: 'WeaponUpgrade' });

    await user.click(startingReward());
    const boon = within(await screen.findByRole('listbox')).getByRole('option', { name: 'Boon' });
    expect(boon.getAttribute('aria-disabled')).toBe('false');
    await user.click(boon);
    const boonSource = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find((option) => option.getAttribute('aria-disabled') !== 'true');
    if (boonSource === undefined) throw new Error('starting Boon has no selectable source');
    await user.click(boonSource);
    expect(
      application.store.getState().projectWorkspace.history!.present.route.loadout.startingReward,
    ).toMatchObject({ rewardType: 'Boon' });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      application.store.getState().projectWorkspace.history!.present.route.loadout.startingReward,
    ).toMatchObject({ rewardType: 'WeaponUpgrade' });

    await user.click(screen.getByRole('button', { name: 'Erebus' }));
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'F',
    });
    await user.click(screen.getByRole('button', { name: 'Starting room' }));
    await user.click(within(await screen.findByRole('listbox')).getAllByRole('option')[0]!);
    const identity = () => screen.getByRole('region', { name: 'Start room configuration' });
    await user.click(within(identity()).getByRole('button', { name: 'Room' }));
    const alternative = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find(
        (option) =>
          option.getAttribute('aria-disabled') !== 'true' &&
          option.getAttribute('data-selected-value') !== 'true',
      );
    if (alternative === undefined) throw new Error('missing alternative opening');
    await user.click(alternative);
    const replacement = application.store.getState().projectWorkspace.history!.present;
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'F',
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(application.store.getState().projectWorkspace.history!.present).not.toEqual(replacement);
  });

  it('opens the Loadout panel from a route-start finding on the Route panel', async () => {
    const { user } = renderPlannerForInteraction();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );
    const loadout = within(screen.getByRole('navigation', { name: /panels$/ })).getByRole(
      'button',
      { name: 'Loadout' },
    );
    expect(loadout.getAttribute('aria-current')).toBeNull();
    expect(
      document
        .getElementById(loadout.getAttribute('aria-describedby') ?? '')
        ?.getAttribute('aria-label'),
    ).toBe('Incomplete, 1 findings');
    expect(loadout.querySelector('.navigation-status-marker')?.textContent).toBe('!');
    await user.click(screen.getByRole('button', { name: /Choose a reward/ }));
    expect(loadout.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Starting reward' })).toBeTruthy();
  });

  it('hides the relocated opening behind incomplete loadout results and links to their repair', async () => {
    const { application, user } = renderPlannerForInteraction();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );
    await openLoadout(user);
    await user.click(screen.getByRole('button', { name: 'Starting reward' }));
    await user.click(within(await screen.findByRole('listbox')).getByText('Hammer'));
    await user.click(screen.getByRole('button', { name: 'Erebus' }));
    await user.click(screen.getByRole('button', { name: 'Starting room' }));
    await user.click(within(screen.getByRole('listbox')).getAllByRole('option')[0]!);
    act(() =>
      application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceStartingKeepsake',
          keepsakeKey: 'HadesAndPersephoneKeepsake',
          selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
        }),
      ),
    );
    // The opening lies past the walk's stop: only the way to the loadout repair shows.
    expect(screen.queryByRole('region', { name: 'Start room configuration' })).toBeNull();
    const before = application.store.getState().projectWorkspace.history;
    await user.click(stopLink(document.body));
    expect(
      within(screen.getByRole('navigation', { name: /panels$/ }))
        .getByRole('button', { name: 'Loadout' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(application.store.getState().projectWorkspace.history).toBe(before);
  });

  it('opens a biome holding the walk stop on that stop', async () => {
    const { application, user } = renderPlannerForInteraction();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );
    await openLoadout(user);
    await user.click(screen.getByRole('button', { name: 'Starting reward' }));
    await user.click(within(await screen.findByRole('listbox')).getByText('Hammer'));
    await user.click(screen.getByRole('button', { name: 'Erebus' }));
    await user.click(screen.getByRole('button', { name: 'Starting room' }));
    await user.click(within(screen.getByRole('listbox')).getAllByRole('option')[0]!);
    const issue = application.store.getState().projectWorkspace.assembly?.evaluation.route.issue;
    expect(issue?.owner).toMatchObject({ biomeKey: 'F' });
    await openLoadout(user);
    await user.click(screen.getByRole('button', { name: 'Erebus' }));
    // The same landing as the repair link: the stop's own finding selected.
    expect(application.store.getState().editorSession.selectedFinding?.key).toBe(issue?.regionKey);
  });

  it('supports Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, and Ctrl+Y', async () => {
    const { application, user } = renderPlannerForInteraction();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );

    expect(fireEvent.keyDown(window, { ctrlKey: true, key: 'z' })).toBe(false);
    expect(configuredBiomeCount(application)).toBe(0);

    expect(fireEvent.keyDown(window, { ctrlKey: true, key: 'z', shiftKey: true })).toBe(false);
    expect(configuredBiomeCount(application)).toBe(1);

    expect(fireEvent.keyDown(window, { metaKey: true, key: 'z' })).toBe(false);
    expect(configuredBiomeCount(application)).toBe(0);

    expect(fireEvent.keyDown(window, { key: 'z', metaKey: true, shiftKey: true })).toBe(false);
    expect(configuredBiomeCount(application)).toBe(1);

    expect(fireEvent.keyDown(window, { ctrlKey: true, key: 'z' })).toBe(false);
    expect(configuredBiomeCount(application)).toBe(0);

    expect(fireEvent.keyDown(window, { ctrlKey: true, key: 'y' })).toBe(false);
    expect(configuredBiomeCount(application)).toBe(1);
  });

  it('leaves native text and content-editable undo behavior untouched', async () => {
    const { application, user } = renderPlannerForInteraction({
      companion: (
        <>
          <input aria-label="Text draft" defaultValue="Draft" />
          <div
            aria-label="Notes draft"
            contentEditable
            role="textbox"
            suppressContentEditableWarning
          >
            Notes
          </div>
        </>
      ),
    });
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );

    const input = screen.getByRole('textbox', { name: 'Text draft' });
    expect(fireEvent.keyDown(input, { ctrlKey: true, key: 'z' })).toBe(true);
    expect(configuredBiomeCount(application)).toBe(1);

    const editable = screen.getByRole('textbox', { name: 'Notes draft' });
    expect(fireEvent.keyDown(editable, { ctrlKey: true, key: 'z' })).toBe(true);
    expect(configuredBiomeCount(application)).toBe(1);
    expect(application.store.getState().projectWorkspace.history!.past).toHaveLength(1);
  });

  it('keeps navigation outside authored history', async () => {
    const { application, user } = renderPlannerForInteraction({ startWithProject: false });

    await user.click(screen.getByRole('button', { name: 'New plan' }));
    await user.click(await screen.findByRole('button', { name: 'Create Surface plan' }));
    await waitFor(() =>
      expect(application.store.getState().projectWorkspace.kind).toBe('openProject'),
    );

    expect(application.store.getState().editorSession.activeSection).toBe('route');
    expect(application.store.getState().projectWorkspace.kind).toBe('openProject');
    expect(application.store.getState().projectWorkspace.history?.present.route.routeKey).toBe(
      'Surface',
    );
    expect(application.store.getState().projectWorkspace.history!.past).toEqual([]);
  });

  it('activates the selected route and configured-biome navigation from the keyboard', async () => {
    const { application, user } = renderPlannerForInteraction({ startWithProject: false });

    await user.click(screen.getByRole('button', { name: 'New plan' }));
    const underworld = await screen.findByRole('button', { name: 'Create Underworld plan' });
    underworld.focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(application.store.getState().projectWorkspace.history?.present.route.routeKey).toBe(
        'Underworld',
      ),
    );
    expect(screen.getByRole('button', { name: 'Route' }).getAttribute('aria-current')).toBe('page');
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Tartarus',
      }),
    );

    const oceanus = screen.getByRole('button', { name: 'Oceanus' });
    oceanus.focus();
    await user.keyboard('{Enter}');
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'G',
    });
    expect(oceanus.getAttribute('aria-current')).toBe('page');

    const tartarus = screen.getByRole('button', { name: 'Tartarus' });
    tartarus.focus();
    await user.keyboard(' ');
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'I',
    });
    expect(tartarus.getAttribute('aria-current')).toBe('page');

    const route = within(screen.getByRole('navigation', { name: /panels$/ })).getByRole('button', {
      name: 'Loadout',
    });
    route.focus();
    await user.keyboard(' ');
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'loadout',
    });
    expect(route.getAttribute('aria-current')).toBe('page');
  });

  it('opens an NPC index row at its exact room phase without authoring history', async () => {
    const { phase, project } = projectWithArtemisInErebus();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'NPCs' }));
    const historyBeforeNavigation = application.store.getState().projectWorkspace.history!;
    const npcEntry = screen.getByRole('button', {
      name: 'Inspect Artemis combat in Location 6 · Combat 06',
    });
    npcEntry.focus();
    await view.user.keyboard('{Enter}');

    expect(application.store.getState().editorSession).toMatchObject({
      activeSection: 'route',
      focusedSemanticOwner: phase,
      selectedFinding: null,
    });
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'F',
    });
    expect(application.store.getState().projectWorkspace.history!).toBe(historyBeforeNavigation);
    const encounter = screen.getByRole('button', { name: 'Encounter' });
    expect(encounter.textContent).toContain('Artemis combat');
    await waitFor(() => expect(document.activeElement).toBe(encounter));
    // The encounter identity is authored in Overview; its NPC offer acts in the Timeline.
    expect(screen.getByRole('tab', { name: 'Room Overview' }).getAttribute('aria-selected')).toBe(
      'true',
    );

    const traitAddress = createTraitOfferAddress(phase, 'selection');
    fireEvent.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const roomActions = screen.getByRole('region', { name: 'Room Timeline' });
    const traitLauncher = within(roomActions).getByRole('button', { name: /Edit Trait/ });
    await view.user.click(traitLauncher);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Artemis');
    expect(application.store.getState().editorSession.traitDialogTarget).toEqual(traitAddress);
    expect(
      application
        .selectStructuredWorkspace(application.store.getState())!
        .interactions.traitOffers.get(semanticAddressKey(traitAddress)),
    ).toBeDefined();

    const selectedOption = within(dialog).getAllByLabelText('Selected')[1];
    if (selectedOption === undefined) throw new Error('Artemis option 2 selected radio is missing');
    await view.user.click(selectedOption);
    const save = within(dialog).getByRole('button', { name: 'Save trait offer' });
    await waitFor(() => expect(save).toHaveProperty('disabled', false));
    const historyBeforeSave = application.store.getState().projectWorkspace.history!;
    await view.user.click(save);

    const savedInteraction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(traitAddress));
    if (savedInteraction?.value?.kind !== 'traits')
      throw new Error('saved Artemis offer must contain traits');
    expect(savedInteraction.value.selectedOptionKey).toBe('option2');
    expect(application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBeforeSave.past.length + 1,
    );

    await view.user.click(within(roomActions).getByRole('button', { name: /Edit Trait/ }));
    const completedDialog = await screen.findByRole('dialog');
    await view.user.click(
      within(completedDialog).getByRole('button', { name: 'Reset to unresolved' }),
    );
    expect(
      application
        .selectStructuredWorkspace(application.store.getState())!
        .interactions.traitOffers.get(semanticAddressKey(traitAddress))?.value,
    ).toBeNull();

    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    const restoredInteraction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(traitAddress));
    if (restoredInteraction?.value?.kind !== 'traits') {
      throw new Error('restored Artemis offer must contain traits');
    }
    expect(restoredInteraction.value.selectedOptionKey).toBe('option2');
  });

  it('keeps a Hub main-visit trait editor on its occurrence Timeline after dismissal', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(loadSurfaceNOPQProject()));
    application.store.dispatch(
      routePanelSelected({ routeKey: 'Surface', panel: { kind: 'biome', biomeKey: 'N' } }),
    );
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const n = workspace.route.biomes.find((biome) => biome.biomeKey === 'N');
    const hub = n?.rail.find(
      (entry): entry is Extract<(typeof n.rail)[number], { readonly kind: 'hubGroup' }> =>
        entry.kind === 'hubGroup',
    );
    const visit = hub?.visits.find((candidate) =>
      candidate.node.room.rewardControls.some((control) =>
        control.traitOffers?.some((trait) => trait.address.owner.kind === 'incomingReward'),
      ),
    );
    if (hub === undefined || visit === undefined) {
      throw new Error('N Hub main visit with an incoming-reward trait is missing');
    }
    const trait = visit.node.room.rewardControls
      .flatMap((control) => control.traitOffers ?? [])
      .find((candidate) => candidate.address.owner.kind === 'incomingReward');
    if (trait === undefined) throw new Error('N Hub main-visit trait control is missing');

    const view = renderPlannerForInteraction({ application });
    const hubRailButton = view.container.querySelector<HTMLButtonElement>(
      '[data-kind="hubDecision"] button',
    );
    if (hubRailButton === null) throw new Error('N Hub rail button is missing');
    await view.user.click(hubRailButton);
    await view.user.click(
      screen.getByRole('button', {
        name: new RegExp(`^Visit ${visit.visitIndex}(?!\\d).*${visit.node.room.label}`),
      }),
    );
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));

    const mainOccurrence = visit.node.room.marker.address;
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(mainOccurrence);
    const actions = screen.getByRole('region', { name: 'Room Timeline' });
    const traitLauncher = document.getElementById(
      `trait-launcher-${semanticAddressKey(trait.address)}`,
    );
    if (!(traitLauncher instanceof HTMLButtonElement)) {
      throw new Error('N Hub main-visit trait launcher is missing from its Timeline');
    }
    expect(actions.contains(traitLauncher)).toBe(true);
    await view.user.click(traitLauncher);
    const dialog = await screen.findByRole('dialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(trait.address);
    expect(
      screen.getByRole('heading', { level: 3, name: `${visit.node.room.label}` }),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Room Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const selectedVisitRail = Array.from(
      view.container.querySelectorAll<HTMLButtonElement>('[data-workspace-node]'),
    ).find((button) => button.dataset.workspaceNode === visit.marker.focusKey);
    expect(selectedVisitRail?.dataset.selected).toBe('true');
  });

  it('navigates a resource index row to its exact selected room without authoring history', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(loadSurfaceNResourcesProject()));
    application.store.dispatch(
      routePanelSelected({ routeKey: 'Surface', panel: { kind: 'resources' } }),
    );
    const view = renderPlannerForInteraction({ application });
    const historyBeforeNavigation = application.store.getState().projectWorkspace.history!;

    const miningRow = screen.getByText('Mining').closest('li');
    if (miningRow === null) throw new Error('Mining resource row is missing');
    await view.user.click(within(miningRow).getByRole('button', { name: 'Inspect placement' }));

    expect(application.store.getState().editorSession).toMatchObject({
      activeSection: 'route',
      focusedSemanticOwner: createOccurrenceAddress(
        { kind: 'biome', routeKey: 'Surface', biomeKey: 'N' },
        createOccurrenceId('surface-n-opening'),
      ),
    });
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'N',
    });
    expect(application.store.getState().projectWorkspace.history!).toBe(historyBeforeNavigation);
  });

  it('navigates a Path of Stars finding to its Edit Path of Stars launcher', async () => {
    const saved = loadSurfaceSeleneHexPathCheckpoint();
    const screenOccurrence = saved.route.biomes
      .find((biome) => biome.biomeKey === 'P')!
      .topology!.occurrences.find(
        (occurrence) =>
          'reward' in occurrence.state &&
          occurrence.state.reward?.hexActivationsByAcquisitionRole !== undefined,
      )!;
    const owner = createAcquisitionRoleAddress(
      createIncomingRewardAddress(pBiome, screenOccurrence.occurrenceId),
      'self',
    );
    const application = createApplication();
    application.store.dispatch(
      authoredProjectReplaced(
        applyProjectCommand(saved, catalog, {
          kind: 'ReplaceHexActivation',
          acquisition: owner,
          value: { selectedNodeKeys: ['2:4'] },
        }),
      ),
    );
    const finding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (entry) => entry.code === 'hexActivationUnavailable',
      );
    if (finding === undefined) throw new Error('the under-spent Path screen has no finding');
    const destination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(finding.origin))!;
    application.store.dispatch(
      findingSelected({
        key: semanticFindingKey(finding),
        origin: finding.origin,
        focusAddress: destination.focusAddress,
        ...(destination.presentationPanel === undefined
          ? {}
          : { presentationPanel: { kind: destination.presentationPanel } }),
      }),
    );
    renderPlannerForInteraction({ application });
    await waitFor(() =>
      expect(document.activeElement?.id).toBe(
        `${semanticOwnerControlElementId(owner)}-hex-activation`,
      ),
    );
    // The chip shows only its value; its accessible name keeps the full launcher label.
    expect(document.activeElement?.getAttribute('aria-label')).toContain('Edit Path of Stars');
  });

  it('authors and undoes Sea Star’s copy from the row’s verb menu as one edit', async () => {
    const { project, target, targetAcquisition, targetReward } = seaStarRewardFixture();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    application.store.dispatch(
      routePanelSelected({
        routeKey: 'Underworld',
        panel: { kind: 'biome', biomeKey: 'F' },
      }),
    );
    application.store.dispatch(semanticOwnerFocused(targetAcquisition));
    const conversion = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.acquisitionConversions.get(semanticAddressKey(targetAcquisition));
    if (conversion === undefined)
      throw new Error(
        `Sea Star target conversion is absent: ${application.store
          .getState()
          .projectWorkspace.assembly!.evaluation.findings.map((finding) => finding.code)
          .join(', ')}`,
      );
    expect(conversion.seaStarSupported).toBe(true);
    const view = renderPlannerForInteraction({ application });

    const verb = () => screen.getByRole('button', { name: /^How to take Gold: / });
    await waitFor(() => expect(verb().textContent).toBe('Collect'));
    const historyBefore = application.store.getState().projectWorkspace.history!.past.length;
    await view.user.click(verb());
    await view.user.click(await screen.findByRole('option', { name: 'Collect + Sea Star' }));

    await waitFor(() => expect(verb().textContent).toBe('Collect + Sea Star'));
    expect(application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );
    const siteKey = seaStarDuplicateSiteKey(targetAcquisition);
    const child = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(createOccurrenceAddress(goldenFBiome, target), siteKey),
      'seaStarDuplicate',
    );
    const childDestination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(child))!;
    const childTarget = () =>
      document.getElementById(semanticOwnerControlElementId(childDestination.focusAddress));
    await waitFor(() => expect(childTarget()).not.toBeNull());
    expect(childDestination.focusAddress.kind).toBe('roomAction');
    // The copy lies on the ground: its finding leads to its chip on the live row.
    expect(childTarget()?.closest('.timeline-live-row')).not.toBeNull();
    expect(within(childTarget()!).getByRole('button').getAttribute('aria-label')).toBe('Gold');
    expect(
      application.store
        .getState()
        .projectWorkspace.history!.present.route!.biomes[0]!.topology!.occurrences.find(
          (occurrence) => occurrence.occurrenceId === target,
        )?.acquisitionSites?.[siteKey]?.pickupEntries?.seaStarDuplicate?.offer,
    ).toEqual({ rewardType: 'RoomMoneyDrop' });

    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(verb().textContent).toBe('Collect'));
    expect(childTarget()).toBeNull();
    expect(
      application.store
        .getState()
        .projectWorkspace.history!.present.route!.biomes[0]!.topology!.occurrences.find(
          (occurrence) => occurrence.occurrenceId === target,
        )?.acquisitionSites?.[siteKey],
    ).toBeUndefined();
    expect(semanticAddressKey(targetReward)).toBe(semanticAddressKey(targetAcquisition.owner));
  });

  it('authors, freezes, undoes, and redoes an optional Concave Stone result through its offer command', async () => {
    const project = concaveStoneTraitFixture();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    application.store.dispatch(
      routePanelSelected({ routeKey: 'Underworld', panel: { kind: 'biome', biomeKey: 'F' } }),
    );
    const beforeOpen = [
      ...application
        .selectStructuredWorkspace(application.store.getState())!
        .interactions.traitOffers.values(),
    ]
      .flatMap((interaction) => {
        const value = interaction.value;
        if (value?.kind !== 'traits') return [];
        return [
          {
            interaction,
            value,
            stone: interaction
              .optionDomain(value, value.selectedOptionKey)
              .children.find(
                (
                  child,
                ): child is Extract<
                  typeof child,
                  { readonly child: { readonly kind: 'concaveStone' } }
                > => child.child.kind === 'concaveStone',
              ),
          },
        ];
      })
      .find(({ stone, value }) => stone?.forOffer(value).load() !== undefined);
    if (beforeOpen === undefined) throw new Error('Concave Stone domain is absent');
    const target = beforeOpen.stone!.child.address;
    application.store.dispatch(traitOfferDialogOpened(target));
    const view = renderPlannerForInteraction({ application });

    const checkbox = await screen.findByRole('checkbox', { name: 'Concave Stone Activated' });
    expect(checkbox).toHaveProperty('checked', false);
    expect(checkbox).toHaveProperty('disabled', false);
    const historyBefore = application.store.getState().projectWorkspace.history!.past.length;

    await view.user.click(checkbox);

    await waitFor(() => expect(checkbox).toHaveProperty('checked', true));
    expect(screen.getByRole('button', { name: 'Concave Stone target' }).textContent).toBeTruthy();
    expect(application.store.getState().projectWorkspace.history!.past).toHaveLength(historyBefore);
    await view.user.click(screen.getByRole('button', { name: 'Save trait offer' }));
    const persisted = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(target))?.value;
    expect(persisted).toMatchObject({
      kind: 'traits',
      concaveStoneResult: { kind: 'proc', optionKey: 'option2' },
    });
    expect(application.store.getState().projectWorkspace.history!.past).toHaveLength(
      historyBefore + 1,
    );

    application.store.dispatch(traitOfferDialogOpened(target));
    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Concave Stone Activated' })).toHaveProperty(
        'checked',
        false,
      ),
    );
    expect(
      application
        .selectStructuredWorkspace(application.store.getState())!
        .interactions.traitOffers.get(semanticAddressKey(target))?.value,
    ).toMatchObject({ concaveStoneResult: { kind: 'noProc' } });

    await view.user.click(screen.getByRole('button', { name: 'Redo' }));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Concave Stone Activated' })).toHaveProperty(
        'checked',
        true,
      ),
    );
    expect(
      application
        .selectStructuredWorkspace(application.store.getState())!
        .interactions.traitOffers.get(semanticAddressKey(target))?.value,
    ).toMatchObject({ concaveStoneResult: { kind: 'proc', optionKey: 'option2' } });
  });

  it('keeps a stale later Concave Stone result visible and clears it through the real store', async () => {
    const { project, target } = staleConcaveStoneTraitFixture();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    application.store.dispatch(
      routePanelSelected({ routeKey: 'Underworld', panel: { kind: 'biome', biomeKey: 'F' } }),
    );
    application.store.dispatch(traitOfferDialogOpened(target));
    const view = renderPlannerForInteraction({ application });

    expect(await screen.findByRole('checkbox', { name: 'Concave Stone Activated' })).toHaveProperty(
      'checked',
      true,
    );
    expect(
      await screen.findByRole('button', { name: 'Clear unavailable Concave Stone result' }),
    ).toBeTruthy();
    expect(
      application.store.getState().projectWorkspace.assembly!.evaluation.findings,
    ).toContainEqual(
      expect.objectContaining({ code: 'concaveStoneResultUnavailable', origin: target }),
    );
    // The Grants picker that repairs it carries the mark, not the Stone block.
    expect(
      screen
        .getByRole('button', { name: 'Concave Stone target' })
        .getAttribute('data-has-findings'),
    ).toBe('true');
    expect(
      screen
        .getByRole('group', { name: 'Concave Stone outcome' })
        .hasAttribute('data-has-findings'),
    ).toBe(false);

    await view.user.click(
      screen.getByRole('button', { name: 'Clear unavailable Concave Stone result' }),
    );
    await view.user.click(screen.getByRole('button', { name: 'Save trait offer' }));
    await waitFor(() =>
      expect(
        application
          .selectStructuredWorkspace(application.store.getState())!
          .interactions.traitOffers.get(semanticAddressKey(target))?.value,
      ).not.toMatchObject({ concaveStoneResult: expect.anything() }),
    );
    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(
        application
          .selectStructuredWorkspace(application.store.getState())!
          .interactions.traitOffers.get(semanticAddressKey(target))?.value,
      ).toMatchObject({ concaveStoneResult: { kind: 'proc', optionKey: 'option2' } }),
    );
    await view.user.click(screen.getByRole('button', { name: 'Redo' }));
    await waitFor(() =>
      expect(
        application
          .selectStructuredWorkspace(application.store.getState())!
          .interactions.traitOffers.get(semanticAddressKey(target))?.value,
      ).not.toMatchObject({ concaveStoneResult: expect.anything() }),
    );
  });

  it('renders a same-screen Heroic Concave Stone proc as forced while retaining its frozen residual picker', async () => {
    const { project, target } = heroicConcaveStoneTraitFixture();
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    application.store.dispatch(
      routePanelSelected({ routeKey: 'Underworld', panel: { kind: 'biome', biomeKey: 'F' } }),
    );
    const interaction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(target));
    if (interaction?.value?.kind !== 'traits') throw new Error('Heroic Stone offer is absent');
    const domain = interaction
      .optionDomain(interaction.value, interaction.value.selectedOptionKey)
      .children.find(
        (
          child,
        ): child is Extract<typeof child, { readonly child: { readonly kind: 'concaveStone' } }> =>
          child.child.kind === 'concaveStone',
      )
      ?.forOffer(interaction.value)
      .load();
    expect(domain).toMatchObject({ required: true, procSupport: 100 });
    application.store.dispatch(traitOfferDialogOpened(target));
    renderPlannerForInteraction({ application });

    const checkbox = await screen.findByRole('checkbox', { name: 'Concave Stone Activated' });
    expect(checkbox).toHaveProperty('checked', true);
    expect(checkbox).toHaveProperty('disabled', true);
    expect(screen.getByRole('heading', { name: 'Concave Stone · 100%' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Concave Stone target' })).toBeTruthy();
  });

  it('hands a route trait row through exact biome navigation and restores focus on Escape', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'Traits' }));
    const launcher = screen.getAllByRole('button', { name: /Edit Trait/ })[0];
    if (launcher === undefined) throw new Error('route trait launcher is missing');
    launcher.focus();
    await view.user.keyboard('{Enter}');

    const session = application.store.getState().editorSession;
    if (session.focusedSemanticOwner?.kind !== 'traitOffer') {
      throw new Error('route trait navigation did not retain the exact trait owner');
    }
    expect(session.traitDialogTarget).toEqual(session.focusedSemanticOwner);
    expect(session.activePanel).toEqual({
      kind: 'biome',
      biomeKey: session.focusedSemanticOwner.biomeKey,
    });
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.tagName).toBe('DIALOG');
    const appHeader = document.querySelector('.app-header');
    expect(appHeader).not.toBeNull();
    expect((appHeader as HTMLElement & { inert: boolean }).inert).toBe(true);

    await view.user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.id).toBe(launcher.id);
  });

  it('lets an open trait picker consume Escape before dismissing its dialog draft', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'Traits' }));
    const launcher = screen.getAllByRole('button', { name: /Edit Trait/ })[0];
    if (launcher === undefined) throw new Error('route trait launcher is missing');
    await view.user.click(launcher);
    const dialog = await screen.findByRole('dialog');
    const selected = within(dialog).getAllByLabelText('Selected')[1];
    if (selected === undefined) throw new Error('option 2 selected radio is missing');
    await view.user.click(selected);
    const traitPicker = within(dialog).getByLabelText('option1 trait');
    await view.user.click(traitPicker);
    expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0);

    await view.user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(document.activeElement).toBe(traitPicker);
    expect(selected).toHaveProperty('checked', true);

    await view.user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.id).toBe(launcher.id);
  });

  it('resets an open trait editor across parent replacement and undo', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    const initialWorkspace = application.selectStructuredWorkspace(application.store.getState())!;
    const traitInteraction = [...initialWorkspace.interactions.traitOffers.values()].find(
      (candidate) => {
        if (
          candidate.owner.owner.kind !== 'incomingReward' ||
          candidate.owner.owner.occurrenceId.includes('start')
        )
          return false;
        const reward = initialWorkspace.interactions.rewards.get(
          semanticAddressKey(candidate.owner.owner),
        );
        return reward?.authoredRewardTypes.includes('Boon') ?? false;
      },
    );
    if (traitInteraction === undefined) throw new Error('incoming trait editor fixture is missing');
    const target = traitInteraction.owner;
    if (target.owner.kind !== 'incomingReward') throw new Error('incoming trait owner is missing');
    const initialValue = traitInteraction.value;
    if (initialValue?.kind !== 'traits')
      throw new Error('incoming trait fixture must offer traits');
    const replacementSource = traitInteraction.giver.key === 'Ares' ? 'ZeusUpgrade' : 'AresUpgrade';
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('button', { name: 'Traits' }));
    const launcher = document.getElementById(`trait-launcher-${semanticAddressKey(target)}`);
    if (launcher === null) throw new Error('trait editor launcher is missing');
    await view.user.click(launcher);
    const dialog = await screen.findByRole('dialog');
    const initialGiver = within(dialog).getByRole('heading', { level: 2 }).textContent;
    const traitTrigger = within(dialog).getByLabelText('option1 trait');
    expect(traitTrigger.textContent).toContain(
      application.catalog.traits.byKey[initialValue.options[0]?.traitKey ?? '']?.label,
    );

    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceIncomingReward',
        reward: target.owner,
        value: {
          rewardType: 'Boon',
          payload: { kind: 'BoonSource', source: replacementSource },
        },
      }),
    );
    const replacement = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(target));
    if (replacement === undefined) throw new Error('replacement trait interaction is missing');
    expect(replacement.value).toBeNull();
    // The swap takes the pickup with it: the new reward's offer waits on its placement, so the
    // editor closes rather than keep the old giver's options.
    expect(replacement.contextReached).toBe(false);
    expect(replacement.giver.label).not.toBe(initialGiver);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(application.store.getState().editorSession.traitDialogTarget).toBeNull();

    await view.user.click(screen.getByRole('button', { name: 'Undo' }));
    const restored = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(target));
    if (restored === undefined) throw new Error('restored trait interaction is missing');
    const restoredValue = restored.value;
    if (restoredValue?.kind !== 'traits')
      throw new Error('restored trait interaction must offer traits');
    expect(restored.value).toEqual(initialValue);
    // Undo restores the reached offer; its editor reopens on the restored value.
    const restoredLauncher = await waitFor(() => {
      const found = document.getElementById(`trait-launcher-${semanticAddressKey(target)}`);
      if (found === null) throw new Error('restored trait editor launcher is missing');
      return found;
    });
    await view.user.click(restoredLauncher);
    const restoredDialog = await screen.findByRole('dialog');
    expect(within(restoredDialog).getByLabelText('option1 trait').textContent).toContain(
      application.catalog.traits.byKey[restoredValue.options[0]?.traitKey ?? '']?.label,
    );
    expect(within(restoredDialog).getByRole('heading', { level: 2 }).textContent).toBe(
      restored.giver.label,
    );
  });

  it('routes an unresolved SpellDrop finding through its pickup action', async () => {
    const application = createApplication();
    const occurrenceId = goldenFOccurrenceId(10, 2);
    const selected = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenFBiome, {
        kind: 'occurrence',
        occurrenceId: goldenFOccurrenceId(9, 1),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    const raw = JSON.parse(encodeProjectDocument(selected)) as {
      route: {
        routeKey: string;
        biomes: Array<{
          biomeKey: string;
          topology: {
            occurrences: Array<{
              occurrenceId: string;
              state: { reward?: { traitOffersByAcquisitionRole?: { self?: unknown } } };
            }>;
          } | null;
        }>;
      };
    };
    const rawOccurrence = raw.route.biomes
      .find((biome) => biome.biomeKey === 'F')
      ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId);
    if (rawOccurrence?.state.reward?.traitOffersByAcquisitionRole === undefined) {
      throw new Error('SpellDrop fixture has no self child to unset');
    }
    rawOccurrence.state.reward.traitOffersByAcquisitionRole.self = null;
    application.store.dispatch(authoredProjectReplaced(decodeProjectDocument(raw, catalog)));
    const target = createTraitOfferAddress(
      createIncomingRewardAddress(goldenFBiome, occurrenceId),
      'self',
    );
    const finding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) => semanticAddressKey(candidate.origin) === semanticAddressKey(target),
      );
    if (finding === undefined) throw new Error('reached SpellDrop missing finding is absent');
    const issue = application.store.getState().projectWorkspace.assembly!.evaluation.issue;
    if (issue === undefined || semanticAddressKey(issue.owner) !== semanticAddressKey(target)) {
      throw new Error('SpellDrop must be the selected assessment issue');
    }
    const view = renderPlannerForInteraction({ application });
    const repair = screen.getByRole('heading', { name: 'Next repair' }).closest('section');
    if (repair === null) throw new Error('next repair banner is missing');
    await view.user.click(within(repair).getByRole('button'));
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    const destination = workspace.focusByOwner.get(semanticAddressKey(target));
    if (destination === undefined) throw new Error('SpellDrop destination is missing');
    expect(application.store.getState().editorSession.selectedFinding).toMatchObject({
      key: issue.regionKey,
      origin: issue.owner,
    });
    expect(destination).toMatchObject({
      ownerAddress: target,
      focusAddress: { kind: 'roomAction' },
    });
    expect(destination).not.toHaveProperty('traitDialogTarget');
    expect(application.store.getState().editorSession.traitDialogTarget).toBeNull();
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      destination.focusAddress,
    );
    expect(destination.selectedRailKey).toBeDefined();
    expect(
      [...document.querySelectorAll('.biome-rail-node[data-selected="true"]')].map((node) =>
        node.getAttribute('data-workspace-node'),
      ),
    ).toEqual([destination.selectedRailKey]);
    expect(screen.queryByRole('dialog')).toBeNull();
    const action = document.getElementById(semanticOwnerControlElementId(destination.focusAddress));
    if (action === null) throw new Error('SpellDrop pickup action is missing');
    await view.user.click(within(action).getByRole('button', { name: /Edit Hex/ }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('keeps Selene-dormant SpellDrop children out of findings, markers, destinations, and interactions', () => {
    const application = createApplication();
    const occurrenceId = goldenFOccurrenceId(10, 2);
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenFBiome, {
        kind: 'occurrence',
        occurrenceId: goldenFOccurrenceId(9, 1),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRouteLoadout',
      route: { kind: 'route', routeKey: 'Underworld' },
      weaponKey: 'WeaponSuit',
      aspectKey: 'SuitHexAspect',
    });
    application.store.dispatch(authoredProjectReplaced(project));
    const target = createTraitOfferAddress(
      createIncomingRewardAddress(goldenFBiome, occurrenceId),
      'self',
    );
    const workspace = application.selectStructuredWorkspace(application.store.getState())!;
    expect(
      application.store
        .getState()
        .projectWorkspace.assembly!.evaluation.findings.filter(
          (finding) => semanticAddressKey(finding.origin) === semanticAddressKey(target),
        ),
    ).toEqual([]);
    expect(workspace.interactions.traitOffers.has(semanticAddressKey(target))).toBe(false);
    expect(workspace.focusByOwner.has(semanticAddressKey(target))).toBe(false);
    application.dispose();
  });

  it('routes a reached-invalid trait finding through its pickup action', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceRouteLoadout',
        route: { kind: 'route', routeKey: 'Underworld' },
        weaponKey: 'WeaponDagger',
        aspectKey: 'DaggerBackstabAspect',
      }),
    );
    const invalid = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (finding) => finding.origin.kind === 'traitOffer',
      );
    if (invalid === undefined) throw new Error('invalid reached Hammer finding is missing');
    const view = renderPlannerForInteraction({ application });
    const destination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(invalid.origin));
    if (destination === undefined) throw new Error('invalid Hammer destination is missing');
    if (destination.routeKey === undefined || destination.biomeKey === undefined) {
      throw new Error('invalid Hammer destination has no biome panel');
    }
    application.store.dispatch(
      routePanelSelected({
        routeKey: destination.routeKey,
        panel: { kind: 'biome', biomeKey: destination.biomeKey },
      }),
    );
    application.store.dispatch(semanticOwnerFocused(destination.focusAddress));
    expect(destination).toMatchObject({
      ownerAddress: invalid.origin,
      focusAddress: { kind: 'roomAction' },
    });
    expect(destination).not.toHaveProperty('traitDialogTarget');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(
        document.getElementById(semanticOwnerControlElementId(destination.focusAddress)),
      ).toBeTruthy(),
    );
    const action = document.getElementById(semanticOwnerControlElementId(destination.focusAddress));
    if (action === null) throw new Error('invalid Hammer pickup action is missing');
    await view.user.click(within(action).getByRole('button', { name: /Edit Trait/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText(/Hammer incompatible with loadout/).length).toBeGreaterThan(
      0,
    );
    expect(dialogFinding(dialog)).toMatch(/^Hammer incompatible with loadout/);

    const interaction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.traitOffers.get(semanticAddressKey(invalid.origin));
    if (interaction === undefined) throw new Error('invalid Hammer interaction is missing');
    const correctedTraitKeys = [
      'DaggerBlinkAoETrait',
      'DaggerSpecialJumpTrait',
      'DaggerSpecialLineTrait',
    ] as const;
    for (const [index, traitKey] of correctedTraitKeys.entries()) {
      await view.user.click(within(dialog).getByLabelText(`option${index + 1} trait`));
      const choice = screen
        .getAllByText(application.catalog.traits.byKey[traitKey]?.label ?? traitKey)
        .find((element) => element.closest('[cmdk-item]') !== null);
      if (choice === undefined) throw new Error(`Hammer picker has no ${traitKey} choice`);
      await view.user.click(choice);
    }
    const save = within(dialog).getByRole('button', { name: 'Save trait offer' });
    await waitFor(() => expect(save).toHaveProperty('disabled', false));
    await view.user.click(save);
    expect(
      application.store
        .getState()
        .projectWorkspace.assembly!.evaluation.findings.some(
          (finding) => semanticAddressKey(finding.origin) === semanticAddressKey(invalid.origin),
        ),
    ).toBe(false);
  });

  it('lands an exact Gold payload finding on its Timeline row', async () => {
    const application = createApplication();
    const shop = createOccurrenceAddress(
      { kind: 'biome', routeKey: 'Underworld', biomeKey: 'H' },
      createOccurrenceId('golden-h-preboss-shop'),
    );
    const site = createAcquisitionSiteAddress(shop, 'roomExit');
    const gold = createAcquisitionEntryAddress(site, 'echoDoubleShopReward');
    application.store.dispatch(authoredProjectReplaced(createEchoGoldHPrebossProject()));
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceShopPurchaseParticipation',
        offer: createShopOfferAddress(
          { kind: 'biome', routeKey: 'Underworld', biomeKey: 'H' },
          shop.occurrenceId,
          'Minor',
        ),
        purchased: true,
      }),
    );
    const derived = derivedAcquisitionEntriesForProjectEvaluationAssembly(
      application.store.getState().projectWorkspace.assembly!,
      site,
    ).find((entry) => entry.kind === 'echoDoubleShopReward');
    if (derived?.sourceOfferKey === undefined) throw new Error('Gold source offer is missing');
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'PlaceEchoGoldPickup',
        entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
        sourceOfferKey: derived.sourceOfferKey,
      }),
    );
    application.store.dispatch(
      authoredProjectCommandDispatched({
        kind: 'ReplaceAcquisitionEntryOffer',
        entry: gold,
        value: { rewardType: 'MaxHealthDrop' },
      }),
    );
    const finding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) =>
          candidate.code === 'shopPurchaseUnavailable' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(gold),
      );
    if (finding === undefined) throw new Error('exact Gold payload finding is missing');

    const view = renderPlannerForInteraction({ application });
    const issue = application.store.getState().projectWorkspace.assembly!.evaluation.issue;
    if (issue === undefined || semanticAddressKey(issue.owner) !== semanticAddressKey(gold)) {
      throw new Error('Gold payload must be the selected assessment issue');
    }
    const repair = screen.getByRole('heading', { name: 'Next repair' }).closest('section');
    if (repair === null) throw new Error('selected repair banner is missing');
    await view.user.click(within(repair).getByRole('button'));

    const destination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(gold))!;
    await waitFor(() =>
      expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(
        destination.focusAddress,
      ),
    );
    expect(
      application
        .selectStructuredWorkspace(application.store.getState())!
        .focusByOwner.get(semanticAddressKey(gold)),
    ).toMatchObject({ ownerAddress: gold, biomeKey: 'H' });
    // No control edits the copy: the finding lands on its row's removal.
    expect(destination).toMatchObject({
      focusAddress: { kind: 'roomAction' },
      markControl: 'delete',
    });
    const actionRow = document.getElementById(
      semanticOwnerControlElementId(destination.focusAddress),
    );
    const removal = document.activeElement;
    expect(removal?.getAttribute('data-has-findings')).toBe('true');
    expect(removal?.hasAttribute('aria-description')).toBe(true);
    expect(removal?.closest('li')).toBe(actionRow);
    // Its chip names Gold Gold Gold, between the purchase and the copy.
    expect(actionRow?.querySelector('.timeline-made-by')?.getAttribute('data-hint')).toBe(
      'Made by Gold Gold Gold',
    );
    expect(within(actionRow!).queryByRole('button', { name: 'Reward' })).toBeNull();
  });

  it('opens an All Together editor through semantic focus on its visible Timeline trait action', async () => {
    const { application, project, set, target } = allTogetherFindingFixture();
    application.store.dispatch(authoredProjectReplaced(project));
    const finding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) =>
          candidate.code === 'allTogetherResultUnavailable' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(set),
      );
    if (finding === undefined) throw new Error('All Together set finding is missing');
    const destination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(set));
    if (destination === undefined) throw new Error('All Together set destination is missing');
    expect(destination).not.toHaveProperty('traitDialogTarget');
    application.store.dispatch(semanticOwnerNavigated(set));
    const view = renderPlannerForInteraction({ application });

    await waitFor(() =>
      expect(
        document.getElementById(semanticOwnerControlElementId(destination.focusAddress)),
      ).toBeTruthy(),
    );
    const actionRow = document.getElementById(
      semanticOwnerControlElementId(destination.focusAddress),
    );
    expect(actionRow?.hasAttribute('data-has-findings')).toBe(false);
    const traitLauncher = within(actionRow!).getByRole('button', { name: /Trait/ });
    expect(traitLauncher.getAttribute('data-has-findings')).toBe('true');
    await view.user.click(traitLauncher);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'All Together Earth' })).toBeTruthy();
    expect(application.store.getState().editorSession.traitDialogTarget).toEqual(target);
  });

  it('keeps an invalid All Together offer visible on its occurrence Timeline before navigation', async () => {
    const { application, occurrence, project } = allTogetherFindingFixture();
    application.store.dispatch(authoredProjectReplaced(project));
    application.store.dispatch(semanticOwnerNavigated(occurrence));
    const view = renderPlannerForInteraction({ application });

    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));

    const timeline = screen.getByRole('region', { name: 'Room Timeline' });
    expect(within(timeline).getByRole('button', { name: /Trait/ })).toBeTruthy();
  });

  it('routes a targeted-acquisition finding through its pickup action', async () => {
    const application = createApplication();
    let project = createCompleteFGProject();
    let target: ReturnType<typeof createTraitOfferAddress> | undefined;
    let optionKey: 'option1' | 'option2' | 'option3' | undefined;
    for (const [occurrenceId, giverKey, source, traitKey] of [
      [goldenFOccurrenceId(2, 1), 'Apollo', 'ApolloUpgrade', 'ApolloCastBoon'],
      [goldenFOccurrenceId(6, 1), 'Hera', 'HeraUpgrade', 'BoonDecayBoon'],
    ] as const) {
      const reward = createIncomingRewardAddress(goldenFBiome, occurrenceId);
      project = replaceTestPlacedItem(project, {
        kind: 'ReplaceIncomingReward',
        reward,
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source } },
      });
      project = authorLegalTraitOffers(project);
      project = prepareLegalPomTraitOffers(project).project;
      const trace = reachedTraitOffers(project).find(
        (candidate) =>
          semanticAddressKey(candidate.address.owner) === semanticAddressKey(reward) &&
          candidate.acquisitionRole === 'source',
      );
      if (trace === undefined) throw new Error(`missing reached ${traitKey} offer`);
      const value =
        traitKey === 'BoonDecayBoon'
          ? ({
              kind: 'traits',
              giverKey: 'Hera',
              options: [
                { traitKey: 'BoonDecayBoon', rarity: 'Common' },
                { traitKey: 'HeraSpecialBoon', rarity: 'Common' },
                { traitKey: 'HeraSprintBoon', rarity: 'Common' },
              ],
              selectedOptionKey: 'option1',
            } as const)
          : supportedTraitOffer(project, trace.address, giverKey, traitKey);
      if (value === undefined || value.kind !== 'traits')
        throw new Error(`missing authored ${traitKey} offer`);
      const authored =
        traitKey !== 'BoonDecayBoon'
          ? value
          : Object.freeze({
              ...value,
              options: Object.freeze(
                value.options.map((option) =>
                  option.traitKey === 'BoonDecayBoon'
                    ? Object.freeze({
                        traitKey: option.traitKey,
                        ...(option.rarity === undefined ? {} : { rarity: option.rarity }),
                      })
                    : option,
                ),
              ) as typeof value.options,
            });
      project = applyProjectCommand(project, application.catalog, {
        kind: 'ReplaceTraitOffer',
        trait: trace.address,
        value: authored,
      });
      if (traitKey === 'BoonDecayBoon') {
        target = trace.address;
        optionKey = authored.selectedOptionKey;
      }
    }
    if (target === undefined || optionKey === undefined)
      throw new Error('targeted acquisition fixture was not prepared');
    const child = createTraitAcquisitionTargetAddress(target, optionKey);
    application.store.dispatch(authoredProjectReplaced(project));
    const finding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) =>
          candidate.code === 'targetedAcquisitionTargetMissing' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(child),
      );
    if (finding === undefined) throw new Error('targeted acquisition child finding is missing');
    const view = renderPlannerForInteraction({ application });
    application.store.dispatch(semanticOwnerNavigated(child));

    const destination = application
      .selectStructuredWorkspace(application.store.getState())!
      .focusByOwner.get(semanticAddressKey(child));
    if (destination === undefined) throw new Error('targeted acquisition destination is missing');
    expect(destination).toMatchObject({
      ownerAddress: child,
      focusAddress: { kind: 'roomAction' },
    });
    expect(destination).not.toHaveProperty('traitDialogTarget');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(
        document.getElementById(semanticOwnerControlElementId(destination.focusAddress)),
      ).toBeTruthy(),
    );
    const action = document.getElementById(semanticOwnerControlElementId(destination.focusAddress));
    if (action === null) throw new Error('targeted acquisition action is missing');
    await view.user.click(within(action).getByRole('button', { name: /Edit Trait/ }));
    const dialog = await screen.findByRole('dialog');
    const targetControl = within(dialog).getByLabelText(`${optionKey} acquisition target`);
    expect(targetControl).toBeTruthy();
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(target);
    expect(application.store.getState().editorSession.traitDialogTarget).toEqual(target);
  });

  it('edits ordinary and room Hammer offers through shared controls and opens no unreached Shop Hammer', async () => {
    const application = createApplication();
    let project = loadSurfaceNOPQProject();
    project = applyProjectCommand(project, application.catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(pBiome, {
        kind: 'occurrence',
        occurrenceId: pOccurrenceId('P_Combat07', 4, 1),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceShopOffer',
      offer: createShopOfferAddress(pBiome, pOccurrenceIds.prebossShop, 'MajorNonBoon'),
      value: { rewardType: 'WeaponUpgradeDrop' },
    });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: createShopOfferAddress(pBiome, pOccurrenceIds.prebossShop, 'MajorNonBoon'),
      purchased: true,
    });
    application.store.dispatch(authoredProjectReplaced(project));
    const view = renderPlannerForInteraction({ application });
    await view.user.click(screen.getByRole('button', { name: 'Traits' }));

    const interactions = application.selectStructuredWorkspace(
      application.store.getState(),
    )!.interactions;
    const visibleLauncher = (
      kind: 'olympian' | 'hermes' | 'hammer',
      ownerKind?: string,
      requireVisible = true,
    ) => {
      const interaction = [...interactions.traitOffers.values()].find(
        (candidate) =>
          candidate.giver.providerKind === kind &&
          (ownerKind === undefined || candidate.owner.owner.kind === ownerKind) &&
          (!requireVisible ||
            document.getElementById(`trait-launcher-${semanticAddressKey(candidate.owner)}`) !==
              null),
      );
      if (interaction === undefined) throw new Error(`visible ${kind} trait launcher is missing`);
      return interaction;
    };

    const ordinary = visibleLauncher('olympian');
    await view.user.click(
      document.getElementById(`trait-launcher-${semanticAddressKey(ordinary.owner)}`)!,
    );
    const ordinaryDialog = await screen.findByRole('dialog');
    expect(within(ordinaryDialog).getByLabelText('option1 rarity')).toBeTruthy();
    await view.user.click(within(ordinaryDialog).getByRole('button', { name: 'Cancel' }));

    const roomHammer = visibleLauncher('hammer', 'incomingReward', false);
    application.store.dispatch(semanticOwnerNavigated(roomHammer.owner));
    const roomHammerDialog = await screen.findByRole('dialog');
    expect(within(roomHammerDialog).queryByLabelText('option1 rarity')).toBeNull();
    expect(within(roomHammerDialog).queryByText('Rarity', { selector: 'span' })).toBeNull();
    await view.user.click(within(roomHammerDialog).getByRole('button', { name: 'Cancel' }));

    // The acquired Shop Hammer lies beyond the reached context: navigation opens no editor.
    const shopHammer = visibleLauncher('hammer', 'shopOffer', false);
    expect(shopHammer.contextReached).toBe(false);
    application.store.dispatch(semanticOwnerNavigated(shopHammer.owner));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('edits a reached Hermes offer with the shared rarity-aware editor', async () => {
    const application = createApplication();
    let project = createCompleteFGProject({ prebossSource: 'G_Combat14' });
    project = applyProjectCommand(project, application.catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenGBiome, {
        kind: 'occurrence',
        occurrenceId: goldenGOccurrenceId(7, 1),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(
        goldenGBiome,
        createOccurrenceId('golden-g-preboss-free-2'),
      ),
      value: { rewardType: 'HermesUpgrade' },
    });
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenGBiome, createOccurrenceId('golden-g-b7-e1:exit3')),
      value: { rewardType: 'StackUpgrade' },
    });
    project = authorLegalTraitOffers(project);
    application.store.dispatch(authoredProjectReplaced(project));
    const view = renderPlannerForInteraction({ application });
    await view.user.click(screen.getByRole('button', { name: 'Traits' }));
    const interactions = application.selectStructuredWorkspace(
      application.store.getState(),
    )!.interactions;
    const hermes = interactions.traitOffers.get(
      semanticAddressKey(
        createTraitOfferAddress(
          createIncomingRewardAddress(goldenGBiome, createOccurrenceId('golden-g-preboss-free-2')),
          'self',
        ),
      ),
    );
    if (hermes === undefined) throw new Error('reached Hermes trait launcher is missing');
    application.store.dispatch(
      routePanelSelected({
        routeKey: hermes.owner.routeKey,
        panel: { kind: 'biome', biomeKey: hermes.owner.biomeKey },
      }),
    );
    application.store.dispatch(semanticOwnerFocused(hermes.owner));
    await waitFor(() =>
      expect(
        document.getElementById(`trait-launcher-${semanticAddressKey(hermes.owner)}`),
      ).not.toBeNull(),
    );
    await view.user.click(
      document.getElementById(`trait-launcher-${semanticAddressKey(hermes.owner)}`)!,
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('option1 rarity')).toBeTruthy();
  });

  it('keeps blocked biome pages visible and editable within the selected route', async () => {
    const { application, user } = renderPlannerForInteraction();

    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Tartarus',
      }),
    );
    const oceanus = screen.getByRole('button', { name: 'Oceanus' });
    // A blocked biome shows no marker; its status stays in the description.
    expect(oceanus.querySelector('.navigation-status-marker')).toBeNull();
    expect(
      document
        .getElementById(oceanus.getAttribute('aria-describedby') ?? '')
        ?.getAttribute('aria-label'),
    ).toBe('Blocked');

    await user.click(oceanus);
    const repair = screen.getByRole('heading', { name: 'Next repair' }).closest('section')!;
    expect(within(repair).getAllByRole('button')).toHaveLength(1);
    expect(repair.textContent).not.toContain('is blocked');
    expect(screen.queryByRole('button', { name: 'Start biome' })).toBeNull();
    expect(
      application.store.getState().projectWorkspace.history!.present.route.biomes[1]?.topology
        ?.occurrences[0]?.gameName,
    ).toBe('G_Intro');

    // A project owns one route, so sibling-route pages are no longer
    // available to switch into from this workspace.
    expect(screen.queryByRole('button', { name: 'Surface' })).toBeNull();
  });
});

describe('route loadout interaction', () => {
  it('selects weapon then aspect atomically, with cancellable staging and ordinary Undo', async () => {
    const { application, user } = renderPlannerForInteraction();
    await openLoadout(user);
    const before = application.store.getState().projectWorkspace.history!;
    const suit = application.catalog.weapons.byKey['WeaponSuit']!;
    const selene = application.catalog.aspects.byKey['SuitHexAspect']!;
    await user.click(screen.getByRole('button', { name: 'Starting weapon' }));
    await user.click(within(screen.getByRole('listbox')).getByText(suit.label));
    expect(application.store.getState().projectWorkspace.history).toBe(before);
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(suit.aspectKeys.length);
    for (const key of suit.aspectKeys) {
      expect(
        within(screen.getByRole('listbox')).getByText(
          application.catalog.aspects.byKey[key]!.label,
        ),
      ).toBeTruthy();
    }
    await user.keyboard('{Escape}');
    expect(application.store.getState().projectWorkspace.history).toBe(before);
    await user.click(screen.getByRole('button', { name: 'Starting weapon' }));
    await user.click(within(screen.getByRole('listbox')).getByText(suit.label));
    await user.click(within(screen.getByRole('listbox')).getByText(selene.label));
    expect(screen.queryByRole('listbox')).toBeNull();
    const after = application.store.getState().projectWorkspace.history!;
    expect(after.past).toHaveLength(before.past.length + 1);
    expect(after.present.route.loadout).toMatchObject({
      weaponKey: suit.key,
      aspectKey: selene.key,
    });
    // The trigger keeps hidden copies of every option for its width; one is shown.
    const weaponTrigger = screen.getByRole('button', { name: 'Starting weapon' });
    expect(
      weaponTrigger.querySelector('.contextual-picker-trigger-sized > span:not([aria-hidden])')
        ?.textContent,
    ).toBe('Coat · Selene');
    expect(
      weaponTrigger.querySelectorAll('.contextual-picker-trigger-sized > [aria-hidden="true"]'),
    ).toHaveLength(catalog.weapons.values.flatMap((option) => option.aspectKeys).length);
    expect(screen.getByRole('button', { name: 'Edit Sky Fall Hex tree' }).textContent).toBe(
      'Lung tree',
    );
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(application.store.getState().projectWorkspace.history!.present).toEqual(before.present);
  });

  it('opens and closes loadout dialogs without changing authorship, returning focus to their launchers', async () => {
    const { application, user } = renderPlannerForInteraction();
    await openLoadout(user);
    const history = application.store.getState().projectWorkspace.history;
    for (const title of ['Arcana', 'Fear']) {
      const launcher = screen.getByRole('button', { name: `Edit ${title}` });
      await user.click(launcher);
      const dialog = screen.getByRole('dialog', { name: title });
      // Initial focus lands on the first enabled control of the dialog body.
      expect(document.activeElement).toBe(
        dialog.querySelector('.editor-dialog-body button:not([disabled])'),
      );
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(launcher);
      await user.click(launcher);
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(document.activeElement).toBe(launcher);
    }
    expect(screen.getByRole('button', { name: 'Starting weapon' })).toBeTruthy();
    expect(application.store.getState().projectWorkspace.history).toBe(history);
  });

  it('presents starting Grasp capacity and disables Arcana or Void choices that exceed it', async () => {
    const { user } = renderPlannerForInteraction();
    await openLoadout(user);
    const startingKeepsake = screen.getByRole('button', { name: 'Starting keepsake' });
    const weapon = screen.getByRole('button', { name: 'Starting weapon' });
    expect(startingKeepsake.closest('.route-loadout-row')).toBeTruthy();
    expect(weapon.closest('.route-loadout-row')).toBeTruthy();
    expect(weapon.closest('.route-loadout-row')).not.toBe(
      startingKeepsake.closest('.route-loadout-row'),
    );
    await user.click(screen.getByRole('button', { name: 'Edit Arcana' }));
    const arcana = screen.getByRole('group', { name: 'Arcana, 0 active' });
    const artwork = Array.from(arcana.querySelectorAll('img'));
    expect(artwork).toHaveLength(catalog.arcanaCards.values.length);
    expect(new Set(artwork.map((image) => image.getAttribute('src'))).size).toBe(25);
    expect(artwork.every((image) => image.getAttribute('src')?.endsWith('.webp'))).toBe(true);
    for (const label of [
      'The Unseen',
      'Origination',
      'The Boatman',
      'Excellence',
      'Death',
      'The Champions',
      'The Huntress',
    ]) {
      await user.click(screen.getByRole('button', { name: label }));
    }

    expect(screen.getByRole('dialog').querySelector('h2')?.textContent).toContain('30 / 30 Grasp');
    expect(screen.getByRole('button', { name: 'The Sorceress' })).toHaveProperty('disabled', true);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(screen.getByRole('button', { name: 'Edit Fear' }));
    const fear = screen.getByRole('group', { name: 'Fear, 0 total' });
    expect(
      Array.from(fear.querySelectorAll<HTMLElement>('.fear-rank-control')).map(
        (control) => control.dataset.fearVowKey,
      ),
    ).toEqual([
      'EnemyDamageShrineUpgrade',
      'EnemyHealthShrineUpgrade',
      'EnemyShieldShrineUpgrade',
      'EnemySpeedShrineUpgrade',
      'EnemyCountShrineUpgrade',
      'NextBiomeEnemyShrineUpgrade',
      'EnemyRespawnShrineUpgrade',
      'EnemyEliteShrineUpgrade',
      'HealingReductionShrineUpgrade',
      'ShopPricesShrineUpgrade',
      'MinibossCountShrineUpgrade',
      'BoonSkipShrineUpgrade',
      'BiomeSpeedShrineUpgrade',
      'LimitGraspShrineUpgrade',
      'BoonManaReserveShrineUpgrade',
      'BanUnpickedBoonsShrineUpgrade',
      'BossDifficultyShrineUpgrade',
    ]);
    expect(
      fear
        .querySelector('[data-fear-vow-key="BossDifficultyShrineUpgrade"]')
        ?.getAttribute('data-rival'),
    ).toBe('true');
    const voidRank = screen.getByRole('button', { name: 'Vow of Void, rank 0 of 4' });
    expect(voidRank.getAttribute('aria-disabled')).toBe('true');
    await user.click(voidRank);
    expect(screen.getByRole('button', { name: 'Vow of Void, rank 0 of 4' })).toBeTruthy();
  });

  it('authors one of the complete starting-keepsake inventory through the keepsake rack', async () => {
    const { application, user } = renderPlannerForInteraction();
    await openLoadout(user);
    const launcher = screen.getByRole('button', { name: 'Starting keepsake' });

    await user.click(launcher);
    let dialog = screen.getByRole('dialog', { name: 'Starting keepsake' });
    let rack = await within(dialog).findByRole('group', { name: 'Keepsakes' });
    // The rack lists every keepsake in its in-game grid order, with its icon.
    expect(within(rack).getAllByRole('button')).toHaveLength(catalog.keepsakes.values.length);
    expect(within(rack).getAllByRole('button')[0]!.textContent).toBe('Silver Wheel');
    expect(
      within(rack).getByRole('button', { name: 'Silver Wheel' }).getAttribute('aria-pressed'),
    ).toBe('true');

    const save = () => within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Save' });
    expect(save().disabled).toBe(true);
    await user.click(within(rack).getByRole('button', { name: 'Time Piece' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(launcher.textContent).not.toContain('Time Piece');
    await user.click(launcher);
    dialog = screen.getByRole('dialog', { name: 'Starting keepsake' });
    rack = await within(dialog).findByRole('group', { name: 'Keepsakes' });
    await user.click(within(rack).getByRole('button', { name: 'Time Piece' }));

    // The rack drafts the choice; Save commits it.
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .startingKeepsakeKey,
    ).not.toBe('GoldifyKeepsake');
    expect(
      within(rack).getByRole('button', { name: 'Time Piece' }).getAttribute('aria-pressed'),
    ).toBe('true');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .startingKeepsakeKey,
    ).toBe('GoldifyKeepsake');
    expect(launcher.textContent).toContain('Time Piece');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(launcher.textContent).not.toContain('Time Piece');
  });

  it('replaces the required starting familiar from the catalog list and undoes it', async () => {
    const { application, user } = renderPlannerForInteraction();
    await openLoadout(user);
    const familiarKey = () =>
      application.store.getState().projectWorkspace.history!.present.route?.loadout.familiarKey;
    const selector = screen.getByRole('button', { name: 'Starting familiar' });
    expect(familiarKey()).toBe('FrogFamiliar');
    expect(selector.textContent).toContain('Frinos');

    await user.click(selector);
    const familiars = screen.getByRole('listbox');
    expect(
      within(familiars)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(catalog.familiars.values.map((familiar) => expect.stringContaining(familiar.label)));
    expect(within(familiars).queryByText('None')).toBeNull();
    await user.click(within(familiars).getByText('Hecuba'));

    expect(familiarKey()).toBe('HoundFamiliar');
    expect(selector.textContent).toContain('Hecuba');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(familiarKey()).toBe('FrogFamiliar');
  });

  it('authors the Jeweled Pom result at route start', async () => {
    const { application, user } = renderPlannerForInteraction();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );
    await openLoadout(user);
    const startingKeepsake = screen.getByRole('button', { name: 'Starting keepsake' });
    // A saved keepsake without its outcome, as an older plan or an import leaves it.
    act(() => {
      application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceStartingKeepsake',
          selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
          keepsakeKey: 'HadesAndPersephoneKeepsake',
        }),
      );
    });

    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .keepsakeEquipResults?.jeweledPom,
    ).toBeUndefined();
    expect(application.store.getState().projectWorkspace.assembly!.evaluation.route).toMatchObject({
      status: 'incomplete',
      biomes: [],
      processing: { active: null, blockedSuffix: ['F'] },
      summary: { evaluatedBiomeCount: 0, blockedBiomeCount: 1, eligibleForExecutionPlan: false },
    });

    // The target control sits in the dialog's detail strip.
    await user.click(startingKeepsake);
    const reopened = screen.getByRole('dialog', { name: 'Starting keepsake' });
    await within(reopened).findByRole('button', { name: 'Jeweled Pom result' });
    await user.click(within(reopened).getByRole('button', { name: 'Cancel' }));
    const missingFinding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (finding) => finding.code === 'keepsakeEquipResultMissing',
      );
    if (missingFinding === undefined) throw new Error('missing Jeweled Pom finding is absent');
    const issue = application.store.getState().projectWorkspace.assembly!.evaluation.issue;
    if (
      issue === undefined ||
      semanticAddressKey(issue.owner) !== semanticAddressKey(missingFinding.origin)
    ) {
      throw new Error('Jeweled Pom must be the selected assessment issue');
    }
    const repair = screen.getByRole('heading', { name: 'Next repair' }).closest('section');
    if (repair === null) throw new Error('selected repair banner is missing');
    await user.click(within(repair).getByRole('button'));
    expect(application.store.getState().editorSession.selectedFinding).toMatchObject({
      key: issue.regionKey,
      origin: issue.owner,
    });
    // The launcher carries its target's finding while the dialog is closed.
    expect(startingKeepsake.getAttribute('data-has-findings')).toBe('true');
    await user.click(startingKeepsake);
    const target = within(screen.getByRole('dialog', { name: 'Starting keepsake' })).getByRole(
      'button',
      { name: 'Jeweled Pom result' },
    );
    expect(target.getAttribute('data-has-findings')).toBe('true');
    await user.click(target);
    const resultList = screen.getByRole('listbox');
    await waitFor(() => expect(within(resultList).getByText('Last Gasp')).toBeTruthy());
    await user.click(within(resultList).getByText('Last Gasp'));
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .keepsakeEquipResults?.jeweledPom,
    ).toBeUndefined();
    await user.click(
      within(screen.getByRole('dialog', { name: 'Starting keepsake' })).getByRole('button', {
        name: 'Save',
      }),
    );

    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .keepsakeEquipResults?.jeweledPom,
    ).toEqual({
      traitKey: 'HadesDeathDefianceDamageBoon',
    });
    expect(
      application.store.getState().projectWorkspace.assembly!.evaluation.route?.biomes,
    ).toHaveLength(0);
    expect(startingKeepsake.textContent).toBe('Jeweled Pom → Last Gasp');
    expect(startingKeepsake.getAttribute('data-has-findings')).toBe('false');

    expect(screen.queryByRole('checkbox', { name: 'Death Defiance condition met' })).toBeNull();
  });

  it('drafts Experimental Hammer with its outcome and saves both as one Undo step', async () => {
    const { application, user } = renderPlannerForInteraction();
    await openLoadout(user);
    const loadout = () =>
      application.store.getState().projectWorkspace.history!.present.route!.loadout;
    const before = loadout();
    const past = () => application.store.getState().projectWorkspace.history!.past.length;
    const pastBefore = past();
    const startingKeepsake = screen.getByRole('button', { name: 'Starting keepsake' });
    await user.click(startingKeepsake);
    const dialog = screen.getByRole('dialog', { name: 'Starting keepsake' });
    const save = () => within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Save' });
    await user.click(await within(dialog).findByRole('button', { name: 'Experimental Hammer' }));
    // The drafted keepsake's outcome picker shows before Save, and Save waits for an outcome.
    const result = within(dialog).getByRole('button', { name: 'Experimental Hammer result' });
    expect(save().disabled).toBe(true);
    expect(dialogFinding(dialog)).toBe('Choose compatible Hammer');
    // The header finding leads to the picker that repairs it.
    await user.click(within(dialog).getByRole('button', { name: 'Choose compatible Hammer' }));
    expect(document.activeElement).toBe(result);
    await user.click(result);
    const resultList = screen.getByRole('listbox');
    await waitFor(() =>
      expect(
        within(resultList)
          .getByText('Wicked Thrasher')
          .closest('[cmdk-item]')
          ?.getAttribute('data-candidate-state'),
      ).toBe('possible'),
    );
    await user.click(within(resultList).getByText('Wicked Thrasher'));
    await waitFor(() => expect(result.textContent).toContain('Wicked Thrasher'));
    expect(loadout()).toBe(before);
    expect(save().disabled).toBe(false);
    await user.click(save());

    expect(loadout().startingKeepsakeKey).toBe('TempHammerKeepsake');
    expect(loadout().keepsakeEquipResults?.experimentalHammer).toEqual({
      kind: 'selected',
      traitKey: 'StaffDoubleAttackTrait',
    });
    expect(past()).toBe(pastBefore + 1);
    expect(startingKeepsake.textContent).toBe('Experimental Hammer → Wicked Thrasher');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(loadout()).toEqual(before);
  });

  it('repairs the route-start Experimental Hammer result through its projected control', async () => {
    const { application, user } = renderPlannerForInteraction();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Biomes to configure' })).getByRole('radio', {
        name: 'Erebus',
      }),
    );
    await openLoadout(user);
    const startingKeepsake = screen.getByRole('button', { name: 'Starting keepsake' });
    // A saved keepsake without its outcome, as an older plan or an import leaves it.
    act(() => {
      application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceStartingKeepsake',
          selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
          keepsakeKey: 'TempHammerKeepsake',
        }),
      );
    });

    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .keepsakeEquipResults?.experimentalHammer,
    ).toBeUndefined();
    expect(application.store.getState().projectWorkspace.assembly!.evaluation.route).toMatchObject({
      status: 'incomplete',
      biomes: [],
      processing: { active: null, blockedSuffix: ['F'] },
      summary: { evaluatedBiomeCount: 0, blockedBiomeCount: 1, eligibleForExecutionPlan: false },
    });

    await user.click(startingKeepsake);
    const dialog = screen.getByRole('dialog', { name: 'Starting keepsake' });
    const result = await within(dialog).findByRole('button', {
      name: 'Experimental Hammer result',
    });
    const finding = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) => candidate.code === 'keepsakeEquipResultMissing',
      );
    if (finding === undefined) throw new Error('missing Hammer finding is absent');
    const authoredTraitKey = 'StaffDoubleAttackTrait';
    await user.click(result);
    const resultList = screen.getByRole('listbox');
    await waitFor(() =>
      expect(
        within(resultList)
          .getByText('Wicked Thrasher')
          .closest('[cmdk-item]')
          ?.getAttribute('data-candidate-state'),
      ).toBe('possible'),
    );
    await user.click(within(resultList).getByText('Wicked Thrasher'));
    await waitFor(() => expect(result.textContent).toContain('Wicked Thrasher'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .keepsakeEquipResults?.experimentalHammer,
    ).toEqual({ kind: 'selected', traitKey: authoredTraitKey });
    expect(
      application.store.getState().projectWorkspace.assembly!.evaluation.route?.biomes,
    ).toHaveLength(0);
    expect(startingKeepsake.textContent).toBe('Experimental Hammer → Wicked Thrasher');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(startingKeepsake.textContent).toBe('Experimental Hammer');
    await user.click(startingKeepsake);
    expect(
      within(screen.getByRole('dialog', { name: 'Starting keepsake' })).getByRole('button', {
        name: 'Experimental Hammer result',
      }).textContent,
    ).toContain('Choose compatible Hammer');
    expect(
      application.store.getState().projectWorkspace.assembly!.evaluation.route?.biomes,
    ).toHaveLength(0);
  });

  it('navigates to and repairs the reached I Gift Hammer child', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(createGoldenEchoGiftHammerPendingProject()));
    const missing = application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (finding) =>
          finding.code === 'keepsakeEquipResultMissing' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(echoGiftHammerReplayAddress),
      );
    if (missing === undefined) throw new Error('I Gift Hammer finding is missing');
    const issue = application.store.getState().projectWorkspace.assembly!.evaluation.issue;
    if (
      issue === undefined ||
      semanticAddressKey(issue.owner) !== semanticAddressKey(echoGiftHammerReplayAddress)
    ) {
      throw new Error('I Gift Hammer must be the selected assessment issue');
    }
    const interaction = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.keepsakeEquipResults.get(semanticAddressKey(echoGiftHammerReplayAddress));
    if (interaction?.owner.resultKind !== 'experimentalHammer')
      throw new Error('I Gift Hammer interaction is missing');
    const candidate = interaction
      .load()
      .picker.sections.flatMap((section) => section.items)
      .find((option) => option.value !== '__exhausted' && option.state === 'possible');
    if (candidate === undefined) throw new Error('I Gift Hammer has no selectable result');

    const { user } = renderPlannerForInteraction({ application });
    const repair = screen.getByRole('heading', { name: 'Next repair' }).closest('section');
    if (repair === null) throw new Error('I Gift Hammer repair banner is missing');
    await user.click(within(repair).getByRole('button'));

    expect(application.store.getState().editorSession.selectedFinding).toMatchObject({
      key: issue.regionKey,
      origin: echoGiftHammerReplayAddress,
    });
    expect(application.store.getState().editorSession.traitDialogTarget).toBeNull();
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'I',
    });
    const result = await screen.findByRole('button', { name: 'Experimental Hammer result' });
    await user.click(result);
    const resultList = screen.getByRole('listbox');
    const candidateLabel =
      candidate.value === '__exhausted'
        ? 'No compatible Hammer'
        : (catalog.traits.byKey[candidate.value]?.label ?? candidate.value);
    const selected = within(resultList).getByText(candidateLabel);
    await waitFor(() =>
      expect(selected.closest('[cmdk-item]')?.getAttribute('data-candidate-state')).toBe(
        'possible',
      ),
    );
    await user.click(selected);

    expect(
      application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'I')
        ?.echoKeepsakeReplayResults?.experimentalHammer,
    ).toEqual({ kind: 'selected', traitKey: candidate.value });
    expect(
      application.store
        .getState()
        .projectWorkspace.assembly!.evaluation.findings.some(
          (finding) =>
            semanticAddressKey(finding.origin) === semanticAddressKey(echoGiftHammerReplayAddress),
        ),
    ).toBe(false);
  });

  it('authors Arcana and Fear through bounded controls with undo and redo', async () => {
    const { application, user } = renderPlannerForInteraction();
    await openLoadout(user);

    await user.click(screen.getByRole('button', { name: 'Edit Arcana' }));
    expect(screen.getByRole('button', { name: 'The Moon (automatic)' })).toHaveProperty(
      'disabled',
      true,
    );
    await user.click(screen.getByRole('button', { name: /The Sorceress/ }));
    expect(screen.getByRole('button', { name: 'The Sorceress' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    const queen = screen.getByRole('button', { name: 'The Queen (automatic)' });
    expect(queen).toHaveProperty('disabled', true);
    expect(queen.getAttribute('aria-pressed')).toBe('true');

    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .manualArcanaKeys,
    ).toEqual([]);
    expect(screen.getByRole('group', { name: 'Arcana, 3 active' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .manualArcanaKeys,
    ).toEqual(['ChanneledCast']);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .manualArcanaKeys,
    ).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout
        .manualArcanaKeys,
    ).toEqual(['ChanneledCast']);

    await user.click(screen.getByRole('button', { name: 'Edit Fear' }));
    const pain = screen.getByRole('button', { name: 'Vow of Pain, rank 0 of 3' });
    await user.click(pain);
    await user.click(pain);
    await user.click(pain);
    expect(screen.getByRole('button', { name: 'Vow of Pain, rank 3 of 3' })).toBeTruthy();
    await user.click(pain);
    expect(screen.getByRole('button', { name: 'Vow of Pain, rank 0 of 3' })).toBeTruthy();
    pain.focus();
    await user.keyboard('[Space]');
    expect(screen.getByRole('button', { name: 'Vow of Pain, rank 1 of 3' })).toBeTruthy();
    await user.pointer({ target: pain, keys: '[MouseRight]' });
    expect(screen.getByRole('button', { name: 'Vow of Pain, rank 0 of 3' })).toBeTruthy();
    await user.click(pain);
    await user.click(pain);
    await user.click(pain);

    expect(screen.getByRole('group', { name: 'Fear, 5 total' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      application.store.getState().projectWorkspace.history!.present.route?.loadout.fearRanks
        .EnemyDamageShrineUpgrade,
    ).toBe(3);
    expect(screen.getByRole('button', { name: 'Edit Fear' }).textContent).toBe(
      '1 active · 5/67 Fear',
    );
    expect(screen.getByRole('button', { name: 'Edit Arcana' }).textContent).toBe(
      '3 active · 1/30 Grasp',
    );
  });
});

/** The stop notice's link to where the plan stops. */
function stopLink(scope: ParentNode): HTMLButtonElement {
  const link = scope.querySelector<HTMLButtonElement>('[data-stop-notice] button');
  if (link === null) throw new Error('no stop notice link');
  return link;
}
