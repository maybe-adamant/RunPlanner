import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createLevelResolutionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createTraitOfferAddress,
  hermesShrineDeliveryEntryKey,
  semanticAddressKey,
  type AuthoredRewardState,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  levelResolutionCandidateForProjectEvaluationAssembly,
  simulateProjectAssembly,
  timedPickupPlacementForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { loadSurfaceNOCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { dreamOSkippedShipProject } from '@run-planner/test-fixtures/dream';
import {
  authorTestArtificerReplacement,
  authorTestTraitsAndRequiredItems,
  purchaseTestHermesShrineOffer,
  replaceTestPlacedItem,
  supportedTraitOffer,
} from '@run-planner/test-fixtures/shared';
import {
  createCompleteFGAnomalyProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenGBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';

import { isPomEligibleTrait } from '../../src/simulation/traits/history/upgrades';

type Catalog = typeof catalog;
type TraitOfferAddress = ReturnType<typeof createTraitOfferAddress>;

/** The catalog with one room declaration's gift-boon block lifted. */
function withoutGiftBlock(gameName: string): Catalog {
  return {
    ...catalog,
    rooms: {
      ...catalog.rooms,
      byKey: {
        ...catalog.rooms.byKey,
        [gameName]: { ...catalog.rooms.byKey[gameName]!, blockGiftBoons: false },
      },
    },
  };
}

/** The offer-context requirements one trait fails on the addressed screen, by context. */
function failedRoomContexts(
  project: ProjectDocument,
  trait: TraitOfferAddress,
  giverKey: string,
  traitKey: string,
): readonly string[] {
  const session = createPreparedProjectCandidateSession(
    catalog,
    simulateProjectAssembly(catalog, project),
  );
  const rarity = catalog.traits.byKey[traitKey]?.rarityDomain;
  const option = {
    traitKey,
    ...(rarity?.kind === 'ranked' ? { rarity: rarity.freshOfferRarities[0] } : {}),
  };
  const evaluation = session.evaluate({
    kind: 'traitOffer',
    trait,
    value: {
      kind: 'traits',
      giverKey,
      options: [option, option, option],
      selectedOptionKey: 'option1',
    } as never,
  });
  if (evaluation.kind !== 'traitOffer') throw new Error(`${traitKey} has no candidate context`);
  return [
    ...new Set(
      evaluation.result.assessments.flatMap((assessment) =>
        assessment.findings.flatMap((finding) =>
          finding.code === 'offerContext' && finding.detail !== undefined ? [finding.detail] : [],
        ),
      ),
    ),
  ];
}

/** A Shrine purchase in `shrine`, its stock filled, placed where it falls due and authored. */
function deliveredShrineItem(
  initial: ProjectDocument,
  shrine: ReturnType<typeof createOccurrenceAddress>,
  host: ReturnType<typeof createOccurrenceAddress>,
  slotKey: 'secondLeft' | 'secondRight',
  delay: 2 | 3 | 4 | 5 | 6 | 7 | 8,
  value: AuthoredRewardState['offer'],
) {
  const entry = createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(host, 'hermesShrineDelivery'),
    hermesShrineDeliveryEntryKey(shrine, `initial:${slotKey}`),
  );
  let project = initial;
  for (const [stockedSlot, rewardType] of [
    ['first', 'HealBigDrop'],
    ['secondLeft', 'MaxHealthDrop'],
    ['secondRight', 'MaxManaDrop'],
  ] as const)
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: shrine,
      slotKey: stockedSlot,
      value: { rewardType: stockedSlot === slotKey ? value.rewardType : rewardType },
    });
  project = purchaseTestHermesShrineOffer(project, catalog, shrine, `initial:${slotKey}`, {
    delay,
    rushed: false,
  });
  const placement = timedPickupPlacementForProjectEvaluationAssembly(
    catalog,
    simulateProjectAssembly(catalog, project),
    entry,
  );
  if (placement?.kind !== 'PlaceHermesShrineDelivery')
    throw new Error(`the delivery is not due in ${host.occurrenceId}`);
  project = applyProjectCommand(project, catalog, placement);
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry,
    value,
  });
  return { project: authorTestTraitsAndRequiredItems(project), entry };
}

describe('an Artificer replacement in an Anomaly', () => {
  // The G Anomaly (B_Combat01) cleared, its Ashes made into a Hermes boon by the Artificer.
  const anomalyId = goldenGOccurrenceId(3, 2);
  const reward = createIncomingRewardAddress(goldenGBiome, anomalyId);
  const trait = createTraitOfferAddress(
    createAcquisitionEntryAddress(
      artificerAcquisitionSite(createOccurrenceAddress(goldenGBiome, anomalyId), reward),
      artificerReplacementEntryKey(reward, 'self'),
    ),
    'self',
  );

  it('blocks Quick Buck on the Hermes screen, as the room bars gift boons', () => {
    let project = applyProjectCommand(createCompleteFGAnomalyProject(true), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: { kind: 'route', routeKey: 'Underworld' },
      arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
    });
    project = authorTestTraitsAndRequiredItems(
      authorTestArtificerReplacement(
        project,
        catalog,
        createAcquisitionRoleAddress(reward, 'self'),
        { offer: { rewardType: 'HermesUpgrade' }, traitOffersByAcquisitionRole: {} } as never,
      ),
    );
    // The screen the same room would allow without its gift-boon block.
    const unblocked = withoutGiftBlock('B_Combat01');
    const offer = supportedTraitOffer(
      project,
      trait,
      'Hermes',
      'MoneyMultiplierBoon',
      createPreparedProjectCandidateSession(unblocked, simulateProjectAssembly(unblocked, project)),
    );
    if (offer === undefined) throw new Error('no Quick Buck screen');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: offer,
    });
    expect(simulateProjectAssembly(unblocked, project).evaluation.findings).toEqual([]);
    expect(
      simulateProjectAssembly(catalog, project).evaluation.findings.map((finding) => ({
        origin: semanticAddressKey(finding.origin),
        code: finding.code,
        evidence: finding.evidence,
      })),
    ).toEqual([
      {
        origin: semanticAddressKey(trait),
        code: 'offerContext',
        evidence: expect.objectContaining({
          traitKey: 'MoneyMultiplierBoon',
          detail: 'blockGiftBoons',
        }),
      },
    ]);
  });
});

describe('a Shrine delivery built in a Trial room', () => {
  // The N Postboss Shrine's Mystery Box, delayed seven encounters, falls due at the O
  // Trial's encounter end; eight falls past it into a Ship room.
  const oBiome = createBiomeAddress('Surface', 'O');
  const shrine = createOccurrenceAddress(
    createBiomeAddress('Surface', 'N'),
    createOccurrenceId('surface-n-preboss:postboss'),
  );
  const trial = createOccurrenceAddress(oBiome, createOccurrenceId('surface-o-devotion'));
  const ship = createOccurrenceAddress(oBiome, createOccurrenceId('surface-o-combat02'));
  const duos = catalog.traits.values.filter(
    (trait) =>
      trait.rarityDomain.kind === 'ranked' &&
      trait.rarityDomain.freshOfferRarities.length === 1 &&
      trait.rarityDomain.freshOfferRarities[0] === 'Duo',
  );
  const ruled = new Set(
    duos
      .filter((trait) =>
        trait.eligibilityRequirements.some(
          (requirement) =>
            requirement.kind === 'offerContext' && requirement.context === 'devotionRoom',
        ),
      )
      .map((trait) => trait.key),
  );
  const gods = catalog.traitGivers.values.filter((giver) =>
    duos.some((duo) => giver.traitKeys.includes(duo.key)),
  );

  /** Each Duo the box god of the given room offers, with the room contexts it fails there. */
  function boxDuoContexts(host: ReturnType<typeof createOccurrenceAddress>, delay: 7 | 8) {
    const contexts = new Map<string, readonly string[]>();
    for (const god of gods) {
      const { project, entry } = deliveredShrineItem(
        loadSurfaceNOCheckpoint(),
        shrine,
        host,
        'secondRight',
        delay,
        {
          rewardType: 'BlindBoxLoot',
          payload: { kind: 'BoonSource', source: `${god.key}Upgrade` },
        },
      );
      const trait = createTraitOfferAddress(entry, 'hiddenSource');
      for (const duo of duos)
        if (god.traitKeys.includes(duo.key) && !contexts.has(duo.key))
          contexts.set(duo.key, failedRoomContexts(project, trait, god.key, duo.key));
    }
    return contexts;
  }

  it("bars the box god's room-ruled Duos and keeps the five that replace the rule", () => {
    expect([duos.length, ruled.size]).toEqual([37, 32]);
    const contexts = boxDuoContexts(trial, 7);
    expect([...contexts.keys()].sort()).toEqual(duos.map((duo) => duo.key).sort());
    for (const [duo, failed] of contexts)
      expect([duo, failed.includes('devotionRoom')]).toEqual([duo, ruled.has(duo)]);
  });

  it('bars none of them in a Ship room, which never carries the Trial fact', () => {
    for (const [duo, failed] of boxDuoContexts(ship, 8)) expect([duo, failed]).toEqual([duo, []]);
  });
});

describe('a Shrine delivery built in C_Boss01', () => {
  // The Dream O second Ship's Shrine items, delayed two encounters, fall due at the Contract
  // fight in C_Boss01, entered from the O Midshop; three fall into the Ship after it.
  const oBiome = createBiomeAddress('Dream', 'O');
  const shrine = createOccurrenceAddress(oBiome, createOccurrenceId('dream-o-second-ship'));
  const contract = createOccurrenceAddress(oBiome, createOccurrenceId('dream-o-contract'));
  const ship = createOccurrenceAddress(oBiome, createOccurrenceId('dream-o-return-ship'));
  const withShrine = () =>
    applyProjectCommand(dreamOSkippedShipProject(), catalog, {
      kind: 'SetHermesShrinePresence',
      occurrence: shrine,
      present: true,
    });

  /** The room contexts each gift boon fails on its delivered giver's screen in the room. */
  function giftContexts(host: ReturnType<typeof createOccurrenceAddress>, delay: 2 | 3) {
    const hermes = deliveredShrineItem(withShrine(), shrine, host, 'secondLeft', delay, {
      rewardType: 'ShopHermesUpgrade',
    });
    const box = (god: 'Poseidon' | 'Demeter') =>
      deliveredShrineItem(withShrine(), shrine, host, 'secondRight', delay, {
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: `${god}Upgrade` },
      });
    const poseidon = box('Poseidon');
    const demeter = box('Demeter');
    return {
      MoneyMultiplierBoon: failedRoomContexts(
        hermes.project,
        createTraitOfferAddress(hermes.entry, 'hermes'),
        'Hermes',
        'MoneyMultiplierBoon',
      ),
      RoomRewardBonusBoon: failedRoomContexts(
        poseidon.project,
        createTraitOfferAddress(poseidon.entry, 'hiddenSource'),
        'Poseidon',
        'RoomRewardBonusBoon',
      ),
      PlantHealthBoon: failedRoomContexts(
        demeter.project,
        createTraitOfferAddress(demeter.entry, 'hiddenSource'),
        'Demeter',
        'PlantHealthBoon',
      ),
    };
  }

  it('bars Quick Buck, Buried Treasure and Plentiful Forage, as the room bars gift boons', () => {
    expect(giftContexts(contract, 2)).toEqual({
      MoneyMultiplierBoon: ['blockGiftBoons'],
      RoomRewardBonusBoon: ['blockGiftBoons'],
      PlantHealthBoon: ['blockGiftBoons'],
    });
  });

  it('bars none of them in the Ship room after it', () => {
    expect(giftContexts(ship, 3)).toEqual({
      MoneyMultiplierBoon: [],
      RoomRewardBonusBoon: [],
      PlantHealthBoon: [],
    });
  });
});

describe('a Pom screen in an Anomaly', () => {
  // The F miniboss's boon made Demeter's Plentiful Forage; the G Anomaly (B_Combat01)
  // cleared, its Ashes made into a Pom of Power by the Artificer.
  const anomalyId = goldenGOccurrenceId(3, 2);
  const reward = createIncomingRewardAddress(goldenGBiome, anomalyId);
  const pom = createLevelResolutionAddress(
    createAcquisitionEntryAddress(
      artificerAcquisitionSite(createOccurrenceAddress(goldenGBiome, anomalyId), reward),
      artificerReplacementEntryKey(reward, 'self'),
    ),
    'self',
  );
  const targets = ['ApolloWeaponBoon', 'ZeusSpecialBoon', 'PlantHealthBoon'];

  function anomalyPom(offeredTraitKeys: readonly string[]): ProjectDocument {
    let project = applyProjectCommand(createCompleteFGAnomalyProject(true), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: { kind: 'route', routeKey: 'Underworld' },
      arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
    });
    const miniboss = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(6, 1));
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward: miniboss,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'DemeterUpgrade' } },
    });
    const demeter = createTraitOfferAddress(miniboss, 'source');
    const forage = supportedTraitOffer(project, demeter, 'Demeter', 'PlantHealthBoon');
    if (forage === undefined) throw new Error('no Plentiful Forage screen');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: demeter,
      value: forage,
    });
    project = authorTestTraitsAndRequiredItems(
      authorTestArtificerReplacement(
        project,
        catalog,
        createAcquisitionRoleAddress(reward, 'self'),
        {
          offer: { rewardType: 'StackUpgrade' },
          traitOffersByAcquisitionRole: {},
        } as never,
      ),
    );
    return applyProjectCommand(project, catalog, {
      kind: 'ReplaceLevelResolution',
      levelResolution: pom,
      value: { kind: 'choice', offeredTraitKeys, selectedTraitKey: 'PlantHealthBoon' },
    });
  }

  /** The Pom's own findings, with the candidate domain its screen offers. */
  function pomFindings(catalogInUse: Catalog, project: ProjectDocument) {
    const assembly = simulateProjectAssembly(catalogInUse, project);
    return {
      codes: assembly.evaluation.findings
        .filter((finding) => semanticAddressKey(finding.origin) === semanticAddressKey(pom))
        .map((finding) => finding.code),
      domain: levelResolutionCandidateForProjectEvaluationAssembly(assembly, pom)?.surface
        .eligibleTargetTraitKeys,
    };
  }

  it('never offers Plentiful Forage, as the room bars gift boons', () => {
    expect(pomFindings(catalog, anomalyPom(targets))).toEqual({
      codes: ['pomWrongOfferCount', 'pomTargetUnavailable'],
      domain: ['ApolloWeaponBoon', 'ZeusSpecialBoon'],
    });
  });

  it('offers it on the same screen where the room does not bar gift boons', () => {
    expect(pomFindings(withoutGiftBlock('B_Combat01'), anomalyPom(targets))).toEqual({
      codes: [],
      domain: targets,
    });
  });

  it('never levels Buried Treasure or Quick Buck in any room', () => {
    // Buried Treasure blocks stacking and Quick Buck is Hermes': neither is a Pom target.
    expect(
      ['RoomRewardBonusBoon', 'MoneyMultiplierBoon'].map((key) => isPomEligibleTrait(catalog, key)),
    ).toEqual([false, false]);
  });
});
