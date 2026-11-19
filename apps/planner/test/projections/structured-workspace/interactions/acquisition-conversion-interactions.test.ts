import { describe, expect, it } from 'vitest';

import * as support from '@planner-test/support/structured-workspace/interaction-binding.test-support';
import type { CandidateProjectionSession } from '@planner-test/support/structured-workspace/interaction-binding.test-support';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';
import {
  collectTestRequiredItems,
  loadTestSavedOccurrenceEdit,
  loadTestSavedSeaStarResult,
} from '@run-planner/test-fixtures/shared';
import {
  surfaceTravelDealRefillAnvilProject,
  surfaceTravelDealRefillAnvilResult,
} from '@run-planner/test-fixtures/surface';
import {
  createEchoTalentDropReplayProject,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import {
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createOccurrenceId,
  echoLastRewardPickupEntryKey,
} from '@run-planner/engine/authored-project';

const {
  bind,
  services,
  catalog,
  applyProjectCommand,
  activeRoomActionReferences,
  resolveRoutePosition,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createShopOfferAddress,
  createAcquisitionRoleAddress,
  createRouteStartKeepsakeSelectionAddress,
  semanticAddressKey,
  simulateProjectAssembly,
  prepareLegalPomTraitOffers,
  replaceTestShopOfferActions,
  createCompleteFGProject,
  createFConversionFrontierProject,
  goldenFBiome,
  goldenFOccurrenceId,
  createRepresentativeNOPQShopTraitProject,
  pOccurrenceIds,
  pBiome,
  loadSurfaceNOPQProject,
  qBiome,
  qOccurrenceIds,
  createCandidateSessionFactory,
} = support;

describe('acquisition-conversion-interactions', () => {
  it.each([
    [
      'World Shop slot',
      'PremiumProgress',
      () => {
        const offer = createShopOfferAddress(qBiome, qOccurrenceIds.preboss, 'PremiumProgress');
        const project = applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
          kind: 'ReplaceShopOffer',
          offer,
          value: { rewardType: 'ChaosWeaponUpgrade' },
        });
        return replaceTestShopOfferActions(
          project,
          catalog,
          createOccurrenceAddress(qBiome, qOccurrenceIds.preboss),
          ['PremiumProgress'],
        );
      },
      null,
    ],
    [
      'Travel Deal refill',
      'travelDealRefill',
      surfaceTravelDealRefillAnvilProject,
      surfaceTravelDealRefillAnvilResult,
    ],
  ] as const)(
    'binds the %s Anvil result at its reward role frontier',
    (_label, offerKey, project, value) => {
      const acquisition = createAcquisitionRoleAddress(
        createShopOfferAddress(qBiome, qOccurrenceIds.preboss, offerKey),
        'self',
      );
      const { interactions } = projectStructuredWorkspaceFixture(project()).workspace;
      const anvil = interactions.acquisitionConversions.get(semanticAddressKey(acquisition))?.anvil;
      expect(anvil).toMatchObject({ contextReached: true, value });
      const removed = anvil?.removedTraitKeys[0];
      if (removed === undefined) throw new Error('Anvil removal domain is empty');
      expect(anvil?.addedTraitKeysFor(removed, []).length).toBeGreaterThan(1);
      const pickers = anvil?.pickersFor({
        removedTraitKey: removed,
        firstAddedTraitKey: undefined,
        secondAddedTraitKey: undefined,
      });
      expect(pickers?.removed.selected?.value).toBe(removed);
      expect(
        pickers?.firstAdded.sections.flatMap((section) => section.items.map((item) => item.value)),
      ).toEqual(anvil?.addedTraitKeysFor(removed, []));
      expect(
        anvil?.intentFor({
          kind: 'anvilOfFates',
          removedTraitKey: removed,
          addedTraitKeys: ['StaffLongAttackTrait', 'StaffJumpSpecialTrait'],
        }),
      ).toMatchObject({ command: { kind: 'ReplaceAnvilResult', acquisition } });
      const plainSlot = createAcquisitionRoleAddress(
        createShopOfferAddress(qBiome, qOccurrenceIds.preboss, 'Survival'),
        'self',
      );
      expect(interactions.acquisitionConversions.get(semanticAddressKey(plainSlot))).toBeDefined();
      expect(
        interactions.acquisitionConversions.get(semanticAddressKey(plainSlot))?.anvil,
      ).toBeUndefined();
    },
  );

  it('retains an invalid paid-Shop Time Piece conversion as an engine-backed repair control', () => {
    const shopOffer = createShopOfferAddress(pBiome, pOccurrenceIds.prebossShop, 'MajorNonBoon');
    const acquisition = createAcquisitionRoleAddress(shopOffer, 'weaponUpgrade');
    let project = applyProjectCommand(createRepresentativeNOPQShopTraitProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    // Its command refuses a bought item; an older save may still hold the conversion.
    project = loadTestSavedOccurrenceEdit(
      project,
      catalog,
      createOccurrenceAddress(pBiome, pOccurrenceIds.prebossShop),
      (shop) => {
        const saved = shop.state as {
          shop: {
            offers: Record<
              string,
              { reward: { dispositionByAcquisitionRole: Record<string, unknown> } }
            >;
          };
        };
        saved.shop.offers.MajorNonBoon!.reward.dispositionByAcquisitionRole.weaponUpgrade = {
          kind: 'timePiece',
        };
      },
    );

    const assembly = simulateProjectAssembly(catalog, project);
    const candidate = services.candidateSessions.bind(assembly).acquisitionConversion(acquisition);
    if (candidate.kind !== 'acquisitionConversion') {
      throw new Error(`expected acquisition conversion candidate, received ${candidate.kind}`);
    }
    expect(candidate.result).toMatchObject({
      timePieceSupported: false,
      timePieceConvertible: false,
    });
    expect(candidate.result.unsupportedEvidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ instanceProvenance: 'paid', goldConversionEligible: true }),
      ]),
    );
    const interaction = bind(project, 'Surface', 'P').interactions.acquisitionConversions.get(
      semanticAddressKey(acquisition),
    );
    expect(interaction).toMatchObject({
      owner: acquisition,
      visible: true,
      timePieceSupported: false,
    });
    expect(interaction?.intentFor({ kind: 'normal' })).toEqual({
      command: {
        kind: 'ReplaceAcquisitionDisposition',
        acquisition,
        value: { kind: 'normal' },
      },
    });
  });

  it('publishes Time Piece conversion controls only at supported acquisition frontiers', () => {
    const withoutTimePiece = bind(createCompleteFGProject(), 'Underworld', 'F').interactions;
    expect(
      [...withoutTimePiece.acquisitionConversions.values()].filter(
        (interaction) => interaction.visible,
      ),
    ).toEqual([]);

    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    const withTimePiece = bind(project, 'Underworld', 'F').interactions;
    const supported = [...withTimePiece.acquisitionConversions.values()].find(
      (interaction) => interaction.visible && interaction.timePieceSupported,
    );
    expect(supported).toBeDefined();
    if (supported === undefined) throw new Error('Time Piece conversion interaction is missing');
    expect(supported?.intentFor({ kind: 'timePiece' })).toEqual({
      command: {
        kind: 'ReplaceAcquisitionDisposition',
        acquisition: supported.owner,
        value: { kind: 'timePiece' },
      },
    });
  });

  it('publishes an eligible Sea Star row without Time Piece or Artificer support', () => {
    const project = createCompleteFGProject();
    const baseCandidateSession = createCandidateSessionFactory(catalog).bind(
      simulateProjectAssembly(catalog, project),
    );
    const candidateSession = Object.freeze({
      ...baseCandidateSession,
      acquisitionConversion: () =>
        Object.freeze({
          kind: 'acquisitionConversion' as const,
          result: Object.freeze({
            timePieceSupported: false,
            timePieceConvertible: false,
            artificerSupported: false,
            artificerConvertible: false,
            seaStarSupported: true,
            unsupportedEvidence: Object.freeze([]),
          }),
        }),
    }) as CandidateProjectionSession;
    const interactions = bind(project, 'Underworld', 'F', undefined, candidateSession).interactions;
    const seaStarOnly = [...interactions.acquisitionConversions.values()].find(
      (interaction) =>
        interaction.visible &&
        interaction.seaStarSupported &&
        !interaction.timePieceSupported &&
        !interaction.artificerSupported,
    );
    expect(seaStarOnly).toBeDefined();
    if (seaStarOnly === undefined) throw new Error('Sea Star-only interaction is missing');
    expect(seaStarOnly.seaStarIntentFor(true)).toMatchObject({
      command: {
        kind: 'ReplaceSeaStarResult',
        acquisition: seaStarOnly.owner,
        procced: true,
      },
    });
  });

  it('retains a paid shop Pom Sea Star result as an exact repair control', () => {
    const shopId = pOccurrenceIds.prebossShop;
    const offer = createShopOfferAddress(pBiome, shopId, 'Minor');
    const acquisition = createAcquisitionRoleAddress(offer, 'self');
    let project = applyProjectCommand(createRepresentativeNOPQShopTraitProject(), catalog, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'StackUpgrade' },
    });
    project = replaceTestShopOfferActions(
      project,
      catalog,
      createOccurrenceAddress(pBiome, shopId),
      ['Minor'],
    );
    project = prepareLegalPomTraitOffers(project).project;
    // Its command refuses a bought Pom; an older save may still hold the result.
    project = loadTestSavedSeaStarResult(
      project,
      catalog,
      createOccurrenceAddress(pBiome, shopId),
      acquisition,
      {
        offer: { rewardType: 'StackUpgrade' },
        traitOffersByAcquisitionRole: {},
        levelResolutionsByAcquisitionRole: {
          self: { kind: 'choice', offeredTraitKeys: [], selectedTraitKey: null },
        },
        dispositionByAcquisitionRole: { self: { kind: 'normal' } },
      },
    );
    const shop = project.route.biomes
      .find((biome) => biome.biomeKey === 'P')
      ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === shopId);
    if (shop === undefined) throw new Error('paid shop source occurrence is missing');
    expect(
      activeRoomActionReferences(
        catalog,
        pBiome,
        project.route.biomes.find((biome) => biome.biomeKey === 'P')!.topology!,
        shop,
        resolveRoutePosition(catalog, project.route, 'P'),
      ),
    ).not.toContainEqual(
      expect.objectContaining({
        kind: 'interactAcquisitionEntry',
        entryKey: 'seaStarDuplicate',
      }),
    );
    const assembly = simulateProjectAssembly(catalog, project);
    const candidate = services.candidateSessions.bind(assembly).acquisitionConversion(acquisition);
    if (candidate.kind !== 'acquisitionConversion')
      throw new Error(`expected shop Pom conversion candidate, received ${candidate.kind}`);
    expect(candidate.result).toMatchObject({ seaStarSupported: false });
    expect(candidate.result.unsupportedEvidence).toEqual(
      expect.arrayContaining([expect.objectContaining({ instanceProvenance: 'paid' })]),
    );
    const p = assembly.evaluation.route.biomes.find((biome) => biome.biomeKey === 'P');
    if (p === undefined || !('rewards' in p)) throw new Error('missing evaluated paid shop');
    expect(p.rewards.findings).toContainEqual(
      expect.objectContaining({ code: 'seaStarDuplicationUnavailable', origin: acquisition }),
    );
    const interaction = bind(project, 'Surface', 'P').interactions.acquisitionConversions.get(
      semanticAddressKey(acquisition),
    );
    expect(interaction).toMatchObject({
      owner: acquisition,
      seaStarProcced: true,
      seaStarSupported: false,
      visible: true,
    });
    expect(interaction?.seaStarIntentFor(false)).toEqual({
      command: { kind: 'ReplaceSeaStarResult', acquisition, procced: false },
      focus: { owner: acquisition, timing: 'after' },
    });
  });

  it.each(['GiftDrop', 'MetaCurrencyDrop', 'MetaCardPointsCommonDrop'] as const)(
    'keeps the reached %s conversion interaction visible at a later incomplete frontier',
    (rewardType) => {
      const occurrenceId = goldenFOccurrenceId(1, 1);
      const acquisition = createAcquisitionRoleAddress(
        createIncomingRewardAddress(goldenFBiome, occurrenceId),
        'self',
      );
      const { interactions } = bind(
        createFConversionFrontierProject(rewardType).project,
        'Underworld',
        'F',
      );
      expect(
        interactions.acquisitionConversions.get(semanticAddressKey(acquisition)),
      ).toMatchObject({
        owner: acquisition,
        visible: true,
        timePieceSupported: true,
        artificerSupported: true,
      });
      expect(
        interactions.acquisitionConversions
          .get(semanticAddressKey(acquisition))
          ?.intentFor({ kind: 'artificer' }),
      ).toEqual({
        command: {
          kind: 'ReplaceAcquisitionDisposition',
          acquisition,
          value: { kind: 'artificer' },
        },
      });
      const unreached = createAcquisitionRoleAddress(
        createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(2, 1)),
        'self',
      );
      expect(
        interactions.acquisitionConversions.get(semanticAddressKey(unreached))?.visible ?? false,
      ).toBe(false);
    },
  );

  it("seeds the Echo copy's Path screen edit as its first replay edit", () => {
    const replayEntry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(
        createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-bridge01')),
        'roomExit',
      ),
      echoLastRewardPickupEntryKey('Encounter', 'Story_Echo_01', 'option1'),
    );
    const screen = createAcquisitionRoleAddress(replayEntry, 'self');
    const { interactions } = projectStructuredWorkspaceFixture(
      collectTestRequiredItems(createEchoTalentDropReplayProject()),
    ).workspace;
    const hexActivation = interactions.acquisitionConversions.get(
      semanticAddressKey(screen),
    )?.hexActivation;
    expect(hexActivation?.contextReached).toBe(true);
    const edit = {
      kind: 'ReplaceHexActivation',
      acquisition: screen,
      value: { selectedNodeKeys: ['1:2'] },
    };
    expect(hexActivation?.intentFor(['1:2']).command).toEqual({
      kind: 'EditEchoReplay',
      entry: replayEntry,
      sourceOffer: { rewardType: 'TalentDrop' },
      edit,
    });
  });
});
