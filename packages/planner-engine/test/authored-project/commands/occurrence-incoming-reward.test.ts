import { ordinaryPositionFor } from '../../support/route-position';
import {
  withItemContent,
  retainTestAcquisitionDisposition,
} from '@run-planner/test-fixtures/shared';
import { describe, expect, it } from 'vitest';
import { loadSurfaceNOPQCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { simulateProject } from '@run-planner/engine/simulation';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  applyProjectHistoryCommand,
  assembleRoomActionDomain,
  createDefaultAuthoredHexTree,
  createProjectHistory,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteStartKeepsakeSelectionAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createAcquisitionRoleAddress,
  createRoomActionAddress,
  roomActionKey,
  seaStarDuplicateSiteKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  seaStarDuplicateSourceIsActive,
  createTraitOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  undoProjectHistory,
  type AuthoredTraitOfferTraits,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  createGoldenFGHProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import {
  loadSurfaceNOProject,
  loadSurfaceNOPQProject,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceIds,
} from '@run-planner/test-fixtures/surface';

import { createCompleteNProject } from '../support/complete-n-project';
import { nBiome } from '../support/configured-projects';

describe('authored-project incoming reward commands', () => {
  const polymorphTree = createDefaultAuthoredHexTree(catalog, 'SpellPolymorphTrait');
  function completePolymorphSpellOffer(): AuthoredTraitOfferTraits {
    return {
      kind: 'traits',
      giverKey: 'SpellDrop',
      options: [
        { traitKey: 'SpellPolymorphTrait' },
        { traitKey: 'SpellMeteorTrait' },
        { traitKey: 'SpellTransformTrait' },
      ],
      selectedOptionKey: 'option1',
      hexTree: polymorphTree,
      rarificationActions: [],
    };
  }

  it('strictly authors a three-choice rarityless SpellDrop self child', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'SpellDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(reward, 'self'),
      value: {
        kind: 'traits',
        giverKey: 'SpellDrop',
        options: [
          { traitKey: 'SpellPolymorphTrait' },
          { traitKey: 'SpellMeteorTrait' },
          { traitKey: 'SpellTransformTrait' },
        ],
        selectedOptionKey: 'option2',
        rarificationActions: [],
      },
    });
    const selectedSpell = project
      .route!.biomes.flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((occurrence) => occurrence.occurrenceId === goldenFOccurrenceId(1, 1))?.state;
    const authoredSpell =
      selectedSpell?.kind === 'counted'
        ? selectedSpell.reward?.traitOffersByAcquisitionRole?.self
        : undefined;
    expect(authoredSpell).toMatchObject({
      kind: 'traits',
      selectedOptionKey: 'option2',
      hexTree: createDefaultAuthoredHexTree(catalog, 'SpellMeteorTrait'),
    });
    const encoded = encodeProjectDocument(project);
    expect(decodeProjectDocument(JSON.parse(encoded), catalog)).toEqual(project);

    const initial = createProjectHistory(project);
    const changed = applyProjectHistoryCommand(initial, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(reward, 'self'),
      value: {
        kind: 'traits',
        giverKey: 'SpellDrop',
        options: [
          { traitKey: 'SpellMeteorTrait' },
          { traitKey: 'SpellTransformTrait' },
          { traitKey: 'SpellLeapTrait' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    const changedSpell = changed.present
      .route!.biomes.flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((occurrence) => occurrence.occurrenceId === goldenFOccurrenceId(1, 1))?.state;
    const changedOffer =
      changedSpell?.kind === 'counted'
        ? changedSpell.reward?.traitOffersByAcquisitionRole?.self
        : undefined;
    expect(changedOffer).toMatchObject({
      kind: 'traits',
      selectedOptionKey: 'option1',
      hexTree: createDefaultAuthoredHexTree(catalog, 'SpellMeteorTrait'),
    });
    expect(undoProjectHistory(changed).present).toBe(initial.present);
  });

  it.each([
    [
      'wrong giver',
      'Apollo',
      [
        { traitKey: 'SpellPolymorphTrait' },
        { traitKey: 'SpellMeteorTrait' },
        { traitKey: 'SpellTransformTrait' },
      ],
    ],
    [
      'wrong count',
      'SpellDrop',
      [{ traitKey: 'SpellPolymorphTrait' }, { traitKey: 'SpellMeteorTrait' }],
    ],
    [
      'duplicate option',
      'SpellDrop',
      [
        { traitKey: 'SpellPolymorphTrait' },
        { traitKey: 'SpellPolymorphTrait' },
        { traitKey: 'SpellTransformTrait' },
      ],
    ],
    [
      'out-of-pool spell',
      'SpellDrop',
      [
        { traitKey: 'SpellMoonBeamTrait' },
        { traitKey: 'SpellMeteorTrait' },
        { traitKey: 'SpellTransformTrait' },
      ],
    ],
    [
      'rarity-bearing spell',
      'SpellDrop',
      [
        { traitKey: 'SpellPolymorphTrait', rarity: 'Common' },
        { traitKey: 'SpellMeteorTrait' },
        { traitKey: 'SpellTransformTrait' },
      ],
    ],
  ] as const)('rejects SpellDrop self child with %s', (_label, giverKey, options) => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'SpellDrop' },
    });
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(reward, 'self'),
        value: {
          kind: 'traits',
          giverKey,
          options,
          selectedOptionKey: 'option1',
          rarificationActions: [],
        },
      }),
    ).toThrow();
  });

  const invalidHexOfferMutations: readonly [
    string,
    (offer: AuthoredTraitOfferTraits) => AuthoredTraitOfferTraits,
  ][] = [
    [
      'a Rare talent from another Hex pool',
      (offer) => ({
        ...offer,
        hexTree: {
          layoutKey: 'Lung',
          nodes: { ...polymorphTree.nodes, '4:1': 'MeteorVulnerabilityDecalTalent' },
        },
      }),
    ],
    [
      'a node the layout does not declare',
      (offer) => ({
        ...offer,
        hexTree: {
          layoutKey: 'Lung',
          nodes: { ...polymorphTree.nodes, '7:2': 'PolymorphCurseTalent' },
        },
      }),
    ],
    [
      'a missing node',
      (offer) => {
        const { '4:1': _missing, ...nodes } = polymorphTree.nodes;
        void _missing;
        return { ...offer, hexTree: { layoutKey: 'Lung', nodes } };
      },
    ],
    [
      'a repeatable its depth cannot draw',
      (offer) => ({
        ...offer,
        hexTree: {
          layoutKey: 'Lung',
          nodes: { ...polymorphTree.nodes, '5:2': 'ChargeRegenTalent' },
        },
      }),
    ],
    [
      'a tree for a different selected Spell',
      (offer) => ({
        ...offer,
        options: [
          { traitKey: 'SpellMeteorTrait' },
          { traitKey: 'SpellTransformTrait' },
          { traitKey: 'SpellLeapTrait' },
        ],
      }),
    ],
    [
      'a Hex tree leaked onto a non-spell offer',
      (offer) => ({
        ...offer,
        giverKey: 'Apollo',
        options: [
          { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
          { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
          { traitKey: 'ApolloCastBoon', rarity: 'Common' },
        ],
      }),
    ],
  ];

  it.each(invalidHexOfferMutations)('rejects malformed selected Hex tree: %s', (_label, mutate) => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'SpellDrop' },
    });
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(reward, 'self'),
        value: mutate(completePolymorphSpellOffer()),
      }),
    ).toThrow();
  });

  it('keeps a tree-wide conflict representable and orders nodes by layout', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const conflicting = {
      ...Object.fromEntries(Object.entries(polymorphTree.nodes).reverse()),
      '4:5': polymorphTree.nodes['4:1']!,
    };
    const project = applyProjectCommand(
      applyProjectCommand(createGoldenFGHProject(), catalog, {
        kind: 'ReplaceIncomingReward',
        reward,
        value: { rewardType: 'SpellDrop' },
      }),
      catalog,
      {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(reward, 'self'),
        value: {
          ...completePolymorphSpellOffer(),
          hexTree: { layoutKey: 'Lung', nodes: conflicting },
        },
      },
    );
    const occurrence = project
      .route!.biomes.flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1));
    const offer = occurrence?.state.kind === 'counted' ? occurrence.state.reward : undefined;
    const tree = (offer?.traitOffersByAcquisitionRole.self as AuthoredTraitOfferTraits).hexTree!;
    expect(tree.nodes['4:5']).toBe(polymorphTree.nodes['4:1']);
    expect(Object.keys(tree.nodes)).toEqual(Object.keys(polymorphTree.nodes));
  });

  const apolloOffer = {
    kind: 'traits' as const,
    giverKey: 'Apollo',
    options: [
      { traitKey: 'ApolloWeaponBoon', rarity: 'Common' as const },
      { traitKey: 'ApolloSpecialBoon', rarity: 'Common' as const },
      { traitKey: 'ApolloCastBoon', rarity: 'Common' as const },
    ] as const,
    selectedOptionKey: 'option1' as const,
  };

  it('persists one exact Time Piece acquisition-role disposition without rewriting its reward', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(reward, 'source'),
      value: { kind: 'timePiece' },
    });
    const state = project.route!.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
    )?.state;
    if (state?.kind !== 'counted' || state.reward === null)
      throw new Error('expected counted reward');
    expect(state.reward.offer).toEqual({
      rewardType: 'Boon',
      payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
    });
    expect(state.reward.dispositionByAcquisitionRole).toEqual({ source: { kind: 'timePiece' } });
  });

  it('observes one source-scoped Sea Star child, left live, and removes it again with one Undoable command', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const acquisition = createAcquisitionRoleAddress(reward, 'self');
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'RoomMoneyDrop' },
    });
    const initial = createProjectHistory(project);
    const procced = applyProjectHistoryCommand(initial, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition,
      procced: true,
    });
    const occurrence = procced.present.route!.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
    );
    const siteKey = seaStarDuplicateSiteKey(acquisition);
    expect(occurrence?.acquisitionSites?.[siteKey]?.pickupEntries).toHaveProperty(
      SEA_STAR_DUPLICATE_ENTRY_KEY,
    );
    // The proc is an observation: the duplicate lies live for its owner to pick up.
    const duplicateAction = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey,
      entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
    };
    expect((occurrence?.roomActions.order ?? []).map(roomActionKey)).not.toContain(
      roomActionKey(duplicateAction),
    );
    if (occurrence === undefined) throw new Error('Sea Star source occurrence is missing');
    const domain = assembleRoomActionDomain({
      producer: true,
      routePosition: ordinaryPositionFor(catalog, goldenFBiome),
      catalog,
      biome: goldenFBiome,
      topology: procced.present.route.biomes[0]!.topology!,
      occurrence,
    });
    const source = domain.contributions.find(
      (entry) =>
        entry.reference.kind === 'interactIncomingReward' &&
        entry.reference.acquisitionRole === 'self',
    );
    const child = domain.contributions.find(
      (entry) =>
        entry.reference.kind === 'interactAcquisitionEntry' && entry.reference.siteKey === siteKey,
    );
    expect(child).toMatchObject({
      participation: source?.participation,
      bounds: source?.bounds,
      // A dependency names its row by key, without the item's content.
      dependencies: [
        {
          action: {
            kind: 'interactIncomingReward',
            producerPoint: 'roomRewardPickup',
            acquisitionRole: 'self',
          },
        },
      ],
    });
    expect(
      decodeProjectDocument(JSON.parse(encodeProjectDocument(procced.present)), catalog),
    ).toEqual(procced.present);
    const picked = applyProjectHistoryCommand(procced, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(
        goldenFBiome,
        goldenFOccurrenceId(1, 1),
        roomActionKey(duplicateAction),
      ),
      reference: duplicateAction,
      index: occurrence.roomActions.order.length,
    });
    const roomOf = (document: typeof project) =>
      document.route!.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
      );
    expect(roomOf(picked.present)?.roomActions.order.at(-1)).toEqual(
      withItemContent(
        picked.present,
        createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
        duplicateAction,
      ),
    );
    // Proccing again keeps the owner's pickup where it stands.
    expect(
      applyProjectCommand(picked.present, catalog, {
        kind: 'ReplaceSeaStarResult',
        acquisition,
        procced: true,
      }).route.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
      )?.roomActions.order,
    ).toEqual(roomOf(picked.present)?.roomActions.order);
    // Clearing the proc takes the duplicate and its pickup in one step.
    const cleared = applyProjectHistoryCommand(picked, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition,
      procced: false,
    });
    expect(roomOf(cleared.present)?.acquisitionSites?.[siteKey]).toBeUndefined();
    expect(roomOf(cleared.present)?.roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey(duplicateAction),
    );
    expect(undoProjectHistory(cleared).present).toBe(picked.present);
  });

  it('discards a Sea Star duplicate and its pickup when its source is swapped, in one Undo step', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const acquisition = createAcquisitionRoleAddress(reward, 'self');
    const siteKey = seaStarDuplicateSiteKey(acquisition);
    const duplicateAction = {
      kind: 'interactAcquisitionEntry' as const,
      siteKey,
      entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
    };
    const roomOf = (document: ProjectDocument) =>
      document.route.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
      )!;
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'RoomMoneyDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition,
      procced: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(
        goldenFBiome,
        goldenFOccurrenceId(1, 1),
        roomActionKey(duplicateAction),
      ),
      reference: duplicateAction,
      index: roomOf(project).roomActions.order.length,
    });
    const room = createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    expect(roomOf(project).roomActions.order).toContainEqual(
      withItemContent(project, room, duplicateAction),
    );
    const history = createProjectHistory(project);
    const swapped = applyProjectHistoryCommand(history, catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'MaxHealthDrop' },
    });
    expect(roomOf(swapped.present).acquisitionSites?.[siteKey]).toBeUndefined();
    expect(roomOf(swapped.present).roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey(duplicateAction),
    );
    expect(
      decodeProjectDocument(JSON.parse(encodeProjectDocument(swapped.present)), catalog),
    ).toEqual(swapped.present);
    expect(undoProjectHistory(swapped).present).toBe(project);
    // An edit that leaves the source's offer alone keeps its duplicate.
    const goldified = retainTestAcquisitionDisposition(project, catalog, acquisition, 'timePiece');
    expect(roomOf(goldified).acquisitionSites?.[siteKey]).toBeDefined();
  });

  it('keeps a retained Sea Star child dormant while its parent uses Time Piece', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const acquisition = createAcquisitionRoleAddress(reward, 'self');
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'RoomMoneyDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition,
      procced: true,
    });
    const occurrence = () =>
      project.route!.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
      )!;
    const siteKey = seaStarDuplicateSiteKey(acquisition);
    expect(seaStarDuplicateSourceIsActive(catalog, goldenFBiome, occurrence(), [], siteKey)).toBe(
      true,
    );
    project = retainTestAcquisitionDisposition(project, catalog, acquisition, 'timePiece');
    expect(occurrence().acquisitionSites?.[siteKey]).toBeDefined();
    expect(seaStarDuplicateSourceIsActive(catalog, goldenFBiome, occurrence(), [], siteKey)).toBe(
      false,
    );
  });

  it('keeps a free generated pickup inside a Shop eligible for its own Sea Star child', () => {
    const shop = loadSurfaceNOPQProject()
      .route?.biomes.find((biome) => biome.biomeKey === 'P')
      ?.topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === pOccurrenceIds.prebossShop,
      );
    const shopState = shop?.state;
    const minorReward =
      shopState?.kind === 'shop' ? shopState.shop?.offers.Minor?.reward : undefined;
    if (shop === undefined || minorReward === undefined)
      throw new Error('nested Shop pickup source is missing');
    const occurrence = createOccurrenceAddress(pBiome, shop.occurrenceId);
    const sourceSiteKey = 'traitGenerated:shop-free-pickup';
    const source = createAcquisitionRoleAddress(
      createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(occurrence, sourceSiteKey),
        'quickBuckGold',
      ),
      'self',
    );
    const duplicateSiteKey = seaStarDuplicateSiteKey(source);
    const nestedFreePickup = Object.freeze({
      ...shop,
      acquisitionSites: Object.freeze({
        ...(shop.acquisitionSites ?? {}),
        [sourceSiteKey]: Object.freeze({
          pickupEntries: Object.freeze({ quickBuckGold: minorReward }),
        }),
        [duplicateSiteKey]: Object.freeze({
          pickupEntries: Object.freeze({
            [SEA_STAR_DUPLICATE_ENTRY_KEY]: minorReward,
          }),
        }),
      }),
      roomActions: Object.freeze({
        order: Object.freeze([
          ...shop.roomActions.order,
          Object.freeze({
            kind: 'interactAcquisitionEntry' as const,
            siteKey: sourceSiteKey,
            entryKey: 'quickBuckGold',
          }),
          Object.freeze({
            kind: 'interactAcquisitionEntry' as const,
            siteKey: duplicateSiteKey,
            entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
          }),
        ]),
      }),
    });

    expect(
      seaStarDuplicateSourceIsActive(catalog, pBiome, nestedFreePickup, [], duplicateSiteKey),
    ).toBe(true);
  });

  it('authors a full Pom Sea Star result as one fresh required acquisition', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const acquisition = createAcquisitionRoleAddress(reward, 'self');
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'StackUpgrade' },
    });
    const source = project.route!.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
    )?.state;
    if (source?.kind !== 'counted' || source.reward === null)
      throw new Error('full Pom source reward is missing');

    const initial = createProjectHistory(project);
    const procced = applyProjectHistoryCommand(initial, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition,
      procced: true,
    });
    const siteKey = seaStarDuplicateSiteKey(acquisition);
    const occurrence = procced.present.route!.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
    );
    if (occurrence === undefined) throw new Error('full Pom source occurrence is missing');
    const duplicate =
      occurrence.acquisitionSites?.[siteKey]?.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY];
    if (duplicate === undefined || duplicate === null)
      throw new Error('full Pom Sea Star result is missing');

    // A full Pom is a new required RoomReward acquisition: it does not retain
    // the parent resolution object or any source-specific child state.
    expect(duplicate).toEqual({
      offer: { rewardType: 'StackUpgrade' },
      dispositionByAcquisitionRole: { self: { kind: 'normal' } },
      traitOffersByAcquisitionRole: {},
      levelResolutionsByAcquisitionRole: {
        self: { kind: 'choice', offeredTraitKeys: [], selectedTraitKey: null },
      },
    });
    expect(duplicate).not.toBe(source.reward);
    expect(duplicate.levelResolutionsByAcquisitionRole).not.toBe(
      source.reward.levelResolutionsByAcquisitionRole,
    );

    const duplicateAddress = createAcquisitionRoleAddress(
      createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(
          createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
          siteKey,
        ),
        SEA_STAR_DUPLICATE_ENTRY_KEY,
      ),
      'self',
    );
    const domain = assembleRoomActionDomain({
      producer: true,
      routePosition: ordinaryPositionFor(catalog, goldenFBiome),
      catalog,
      biome: goldenFBiome,
      topology: procced.present.route.biomes[0]!.topology!,
      occurrence,
    });
    const child = domain.contributions.find(
      (entry) =>
        entry.reference.kind === 'interactAcquisitionEntry' &&
        entry.reference.siteKey === siteKey &&
        entry.reference.entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY,
    );
    expect(child).toMatchObject({
      participation: 'required',
      dependencies: [
        {
          action: {
            kind: 'interactIncomingReward',
            acquisitionRole: 'self',
          },
        },
      ],
    });
    const timePieced = applyProjectCommand(procced.present, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: duplicateAddress,
      value: { kind: 'timePiece' },
    });
    expect(
      timePieced.route!.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
      )?.acquisitionSites?.[siteKey]?.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY]
        ?.dispositionByAcquisitionRole.self,
    ).toEqual({ kind: 'timePiece' });
    expect(undoProjectHistory(procced).present).toBe(initial.present);
  });

  it('preserves base rarities and the exact ordered Calling Card ledger in one offer command', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const trait = createTraitOfferAddress(reward, 'source');
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'RarifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    const next = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: {
        kind: 'traits',
        giverKey: 'Apollo',
        options: [
          { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
          { traitKey: 'ApolloSpecialBoon', rarity: 'Rare' },
          { traitKey: 'ApolloCastBoon', rarity: 'Epic' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: ['option2', 'option1', 'option2'],
      },
    });
    const saved = next.route!.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1),
    )?.state;
    const offer =
      saved?.kind === 'counted' ? saved.reward?.traitOffersByAcquisitionRole?.source : undefined;
    if (offer?.kind !== 'traits') throw new Error('Calling Card offer is missing');

    expect(offer.options.map((option) => option.rarity)).toEqual(['Common', 'Rare', 'Epic']);
    expect(offer.rarificationActions).toEqual(['option2', 'option1', 'option2']);
  });

  it('preserves customized trait children when the parent offer is unchanged', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const value = {
      rewardType: 'Boon' as const,
      payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
    };
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(reward, 'source'),
      value: apolloOffer,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitSelection',
      trait: createTraitOfferAddress(reward, 'source'),
      selectedOptionKey: 'option2',
    });

    const occurrence = project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1));
    const existing =
      occurrence?.state.kind === 'counted'
        ? occurrence.state.reward?.traitOffersByAcquisitionRole?.source
        : undefined;
    if (existing === undefined || existing === null)
      throw new Error('customized trait offer is missing');
    expect(
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(reward, 'source'),
        value: existing,
      }),
    ).toBe(project);

    expect(
      applyProjectCommand(project, catalog, { kind: 'ReplaceIncomingReward', reward, value }),
    ).toBe(project);
  });

  it('keeps Fallback Gold on a Hammer screen, which the walk refuses while a Hammer is offerable', () => {
    const reward = createIncomingRewardAddress(
      createBiomeAddress('Surface', 'Q'),
      createOccurrenceId('surface-q-second-miniboss-1'),
    );
    const gold = applyProjectCommand(loadSurfaceNOPQCheckpoint(), catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(reward, 'self'),
      value: Object.freeze({ kind: 'fallbackGold', giverKey: 'WeaponUpgrade' }),
    });
    const read = decodeProjectDocument(JSON.parse(encodeProjectDocument(gold)), catalog);
    expect(read).toEqual(gold);
    const refused = simulateProject(catalog, read).findings.find(
      (finding) => finding.code === 'traitOfferGenerationUnavailable',
    );
    expect(refused?.evidence).toMatchObject({ reason: 'screenSize' });
    expect(catalog.traitGivers.byKey.WeaponUpgrade?.traitKeys).toContain(
      (refused?.evidence as { readonly traitKey?: string }).traitKey,
    );
  });

  it('refuses Fallback Gold on a Spell Drop, whose own screen never shows it', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'SpellDrop' },
    });
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(reward, 'self'),
        value: Object.freeze({ kind: 'fallbackGold', giverKey: 'SpellDrop' }),
      }),
    ).toThrow('Fallback Gold is not supported by SpellDrop');
  });

  it('rejects selecting an unmaterialized sparse trait option', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    const trait = createTraitOfferAddress(reward, 'source');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: apolloOffer,
    });
    const occurrence = project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1));
    const existing =
      occurrence?.state.kind === 'counted'
        ? occurrence.state.reward?.traitOffersByAcquisitionRole?.source
        : undefined;
    if (existing?.kind !== 'traits') throw new Error('missing Apollo trait offer');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: Object.freeze({
        kind: 'traits',
        giverKey: existing.giverKey,
        options: Object.freeze([existing.options[0]!]) as readonly [
          (typeof existing.options)[number],
        ],
        selectedOptionKey: 'option1',
      }),
    });
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitSelection',
        trait,
        selectedOptionKey: 'option3',
      }),
    ).toThrow('selected option is not materialized');
    const fallback = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: Object.freeze({ kind: 'fallbackGold', giverKey: existing.giverKey }),
    });
    expect(() =>
      applyProjectCommand(fallback, catalog, {
        kind: 'ReplaceTraitSelection',
        trait,
        selectedOptionKey: 'option1',
      }),
    ).toThrow('selected option is not materialized');
  });

  it('rejects a persisted Death Defiance field on an unsupported trait owner', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(6, 2));
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(reward, 'source'),
      value: apolloOffer,
    });
    const document = JSON.parse(encodeProjectDocument(project)) as {
      route: { biomes: Array<{ topology?: { occurrences: Array<Record<string, unknown>> } }> };
    };
    const occurrence = document.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((candidate) => candidate.occurrenceId === goldenFOccurrenceId(6, 2));
    if (occurrence === undefined) throw new Error('missing encoded trait owner');
    const state = occurrence.state as {
      reward?: { traitOffersByAcquisitionRole?: Record<string, Record<string, unknown>> };
    };
    const offer = state.reward?.traitOffersByAcquisitionRole?.source;
    if (offer === undefined) throw new Error('missing encoded trait offer');
    offer.deathDefianceConditionMet = true;
    expect(() => decodeProjectDocument(document, catalog)).toThrow(/deathDefianceConditionMet/);
  });

  it('accepts a declaration-owned target and rejects targets on ordinary traits', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'HeraUpgrade' },
      },
    });
    const trait = createTraitOfferAddress(reward, 'source');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: {
        kind: 'traits',
        giverKey: 'Hera',
        options: [
          {
            traitKey: 'BoonDecayBoon',
            rarity: 'Common',
            targetTraitKey: 'ApolloWeaponBoon',
          },
          { traitKey: 'HeraWeaponBoon', rarity: 'Common' },
          { traitKey: 'HeraSpecialBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    const occurrence = project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((candidate) => candidate.occurrenceId === goldenFOccurrenceId(1, 1));
    expect(occurrence?.state).toMatchObject({
      reward: {
        traitOffersByAcquisitionRole: {
          source: {
            options: expect.arrayContaining([
              expect.objectContaining({
                traitKey: 'BoonDecayBoon',
                targetTraitKey: 'ApolloWeaponBoon',
              }),
            ]),
          },
        },
      },
    });
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait,
        value: {
          kind: 'traits',
          giverKey: 'Hera',
          options: [
            {
              traitKey: 'HeraWeaponBoon',
              rarity: 'Common',
              targetTraitKey: 'ApolloWeaponBoon',
            },
            { traitKey: 'HeraSpecialBoon', rarity: 'Common' },
            { traitKey: 'HeraCastBoon', rarity: 'Common' },
          ],
          selectedOptionKey: 'option1',
        },
      }),
    ).toThrowError(expect.objectContaining({ commandKind: 'ReplaceTraitOffer' }));
  });

  it('replaces counted and free-reward offers and preserves unchanged document identity', () => {
    const ephyraId = createOccurrenceId('round-trip-n-combat02');
    const reward = createIncomingRewardAddress(nBiome, ephyraId);
    const initial = createCompleteNProject();
    const changed = applyProjectCommand(initial, catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'MaxManaDropBig' },
    });

    expect(
      changed.route.biomes
        .find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === ephyraId)?.state,
    ).toMatchObject({ kind: 'ephyraCombat', reward: { offer: { rewardType: 'MaxManaDropBig' } } });
    expect(
      applyProjectCommand(changed, catalog, {
        kind: 'ReplaceIncomingReward',
        reward,
        value: { rewardType: 'MaxManaDropBig' },
      }),
    ).toBe(changed);

    const countedId = goldenFOccurrenceId(1, 1);
    const counted = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenFBiome, countedId),
      value: { rewardType: 'MetaCurrencyDrop' },
    });
    expect(
      counted.route?.biomes[0]?.topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === countedId,
      )?.state,
    ).toMatchObject({ kind: 'counted', reward: { offer: { rewardType: 'MetaCurrencyDrop' } } });

    const freeId = createOccurrenceId('golden-h-preboss-free');
    const free = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(goldenHBiome, freeId),
      value: { rewardType: 'MaxHealthDrop' },
    });
    expect(
      free.route?.biomes[2]?.topology?.occurrences.find(
        (occurrence) => occurrence.occurrenceId === freeId,
      )?.state,
    ).toMatchObject({ kind: 'freeReward', reward: { offer: { rewardType: 'MaxHealthDrop' } } });
  });

  it('replaces only the payload of a declaration-fixed reward', () => {
    const reward = createIncomingRewardAddress(oBiome, oOccurrenceIds.devotion);
    const initial = loadSurfaceNOProject();
    const changed = applyProjectCommand(initial, catalog, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          chosenSource: 'AphroditeUpgrade',
          spurnedSource: 'ApolloUpgrade',
        },
      },
    });

    expect(
      changed.route.biomes
        .find((biome) => biome.biomeKey === 'O')
        ?.topology?.occurrences.find(
          (occurrence) => occurrence.occurrenceId === oOccurrenceIds.devotion,
        )?.state,
    ).toMatchObject({
      kind: 'fixed',
      reward: {
        offer: {
          payload: {
            kind: 'DevotionPair',
            chosenSource: 'AphroditeUpgrade',
            spurnedSource: 'ApolloUpgrade',
          },
        },
      },
    });
    expect(() =>
      applyProjectCommand(changed, catalog, {
        kind: 'ReplaceIncomingReward',
        reward,
        value: { rewardType: 'WeaponUpgrade' },
      }),
    ).toThrowError(
      expect.objectContaining({
        commandKind: 'ReplaceIncomingReward',
        detail: 'O_Devotion01 has a fixed reward type',
      }),
    );
  });

  it('rejects occurrences without replaceable incoming reward state', () => {
    expect(() =>
      applyProjectCommand(createCompleteNProject(), catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(nBiome, createOccurrenceId('round-trip-n-preboss')),
        value: { rewardType: 'Boon' },
      }),
    ).toThrowError(
      expect.objectContaining({
        commandKind: 'ReplaceIncomingReward',
        detail: 'N_PreBoss01 has no replaceable incoming reward',
      }),
    );
  });
});
