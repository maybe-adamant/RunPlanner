import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createTraitOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  hermesShrineDeliveryEntryKey,
  type AuthoredTraitOffer,
  type AuthoredTraitOfferTraits,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
  timedPickupPlacementForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { pBiome } from '@run-planner/test-fixtures/surface';
import { loadSurfaceOrdinaryHexPathCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadDreamHeraArtificerEchoCheckpoint } from '@run-planner/test-fixtures/checkpoints/dream';
import {
  authorTestTraitsAndRequiredItems,
  purchaseTestHermesShrineOffer,
  replaceTestPlacedItem,
  supportedTraitOffer,
} from '@run-planner/test-fixtures/shared';

type Catalog = typeof catalog;
type TraitOfferAddress = ReturnType<typeof createTraitOfferAddress>;

const qOverride = catalog.rooms.byKey.Q_MiniBoss05!.boonRarityOverride!;
const boosted = (base: Catalog['boonRarityBases']['olympian']) => ({ ...base, ...qOverride });

/** The authored offer and its published rarity table, with whether Common options are admitted. */
function offerRarity(
  project: ProjectDocument,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
  rules: Catalog = catalog,
) {
  const assembly = simulateProjectAssembly(rules, project);
  expect(assembly.evaluation.findings).toEqual([]);
  const session = createPreparedProjectCandidateSession(rules, assembly);
  const evaluate = (offer: AuthoredTraitOffer) => {
    const evaluation = session.evaluate({ kind: 'traitOffer', trait, value: offer });
    if (evaluation.kind !== 'traitOffer') throw new Error('trait offer candidate unavailable');
    return evaluation.result;
  };
  const rarity = evaluate(value).state?.offerGenerationState?.rarity;
  if (rarity?.kind !== 'orderedChecks') throw new Error('no ordered rarity checks');
  return {
    values: rarity.values,
    commonAdmitted: evaluate(withRarity(value, 'Common')).supported,
  };
}

/** The same screen with every option at one rarity. */
function withRarity(offer: AuthoredTraitOffer, rarity: 'Common' | 'Rare'): AuthoredTraitOffer {
  if (offer.kind !== 'traits') throw new Error('not a trait screen');
  return {
    ...offer,
    options: offer.options.map((option) => ({
      ...option,
      rarity,
    })) as unknown as AuthoredTraitOfferTraits['options'],
  };
}

describe('boon rarity in a miniboss room', () => {
  // The P Postboss Shrine's countdown deliveries fall due in the first Q miniboss
  // (Q_MiniBoss02, the Q_BaseMiniBoss override that Q_MiniBoss05 shares), beside
  // its Ares room boon.
  const qBiome = createBiomeAddress('Surface', 'Q');
  const shrine = createOccurrenceAddress(
    pBiome,
    createOccurrenceId('surface-p-preboss-shop:postboss'),
  );
  const hostId = createOccurrenceId('surface-q-first-miniboss-1');
  const host = createOccurrenceAddress(qBiome, hostId);
  const roomBoon = createTraitOfferAddress(createIncomingRewardAddress(qBiome, hostId), 'source');
  const deliveryEntry = (slotKey: 'secondLeft' | 'secondRight') =>
    createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(host, 'hermesShrineDelivery'),
      hermesShrineDeliveryEntryKey(shrine, `initial:${slotKey}`),
    );
  const hermes = createTraitOfferAddress(deliveryEntry('secondLeft'), 'hermes');
  const boxGod = createTraitOfferAddress(deliveryEntry('secondRight'), 'hiddenSource');

  /** Each delivery placed at its index among the host's rows, then every offer authored. */
  function deliveries(
    placed: readonly {
      readonly slotKey: 'secondLeft' | 'secondRight';
      readonly rewardType: 'ShopHermesUpgrade' | 'BlindBoxLoot';
      readonly index: number;
    }[],
  ): ProjectDocument {
    let project = loadSurfaceOrdinaryHexPathCheckpoint();
    for (const { slotKey, rewardType } of placed) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceHermesShrineOffer',
        occurrence: shrine,
        slotKey,
        value: { rewardType },
      });
      project = purchaseTestHermesShrineOffer(project, catalog, shrine, `initial:${slotKey}`, {
        delay: 3,
        rushed: false,
      });
    }
    for (const { slotKey, rewardType, index } of placed) {
      const entry = deliveryEntry(slotKey);
      const placement = timedPickupPlacementForProjectEvaluationAssembly(
        catalog,
        simulateProjectAssembly(catalog, project),
        entry,
      );
      if (placement?.kind !== 'PlaceHermesShrineDelivery')
        throw new Error(`${slotKey} is not due in the miniboss`);
      project = applyProjectCommand(project, catalog, { ...placement, index });
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceAcquisitionEntryOffer',
        entry,
        value:
          rewardType === 'BlindBoxLoot'
            ? { rewardType, payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } }
            : { rewardType },
      });
    }
    return authorTestTraitsAndRequiredItems(project);
  }

  function authored(project: ProjectDocument, trait: TraitOfferAddress): AuthoredTraitOffer {
    const room = project.route.biomes
      .find((biome) => biome.biomeKey === 'Q')
      ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === hostId);
    const reward =
      trait.owner.kind === 'acquisitionEntry'
        ? room?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[trait.owner.entryKey]
        : room !== undefined && 'reward' in room.state
          ? room.state.reward
          : undefined;
    const offer = reward?.traitOffersByAcquisitionRole[trait.acquisitionRole];
    if (offer === undefined || offer === null) throw new Error('offer is not authored');
    return offer;
  }

  const rarity = (project: ProjectDocument, trait: TraitOfferAddress) =>
    offerRarity(project, trait, authored(project, trait));

  it('boosts a delivered Hermes boon opened before any other screen in the room closes', () => {
    const project = deliveries([
      { slotKey: 'secondLeft', rewardType: 'ShopHermesUpgrade', index: 0 },
    ]);
    expect(rarity(project, hermes)).toEqual({
      values: boosted(catalog.boonRarityBases.hermes),
      commonAdmitted: false,
    });
    expect(rarity(project, roomBoon).values).toEqual(boosted(catalog.boonRarityBases.olympian));
  });

  it('rebuilds a delivered Hermes boon from its own rarity once the room boon screen closes', () => {
    // Run 1041: the Hermes screen opened after the room's boon showed Common options.
    const project = deliveries([
      { slotKey: 'secondLeft', rewardType: 'ShopHermesUpgrade', index: 1 },
    ]);
    expect(rarity(project, hermes)).toEqual({
      values: catalog.boonRarityBases.hermes,
      commonAdmitted: true,
    });
    expect(rarity(project, roomBoon).values).toEqual(boosted(catalog.boonRarityBases.olympian));
  });

  it.each([0, 1])('never boosts the god of a delivered Mystery Box opened at row %i', (index) => {
    const project = deliveries([{ slotKey: 'secondRight', rewardType: 'BlindBoxLoot', index }]);
    expect(rarity(project, boxGod).values).toEqual(catalog.boonRarityBases.olympian);
    expect(rarity(project, roomBoon).values).toEqual(boosted(catalog.boonRarityBases.olympian));
  });

  it('rebuilds an unopened Hermes delivery when a delivered Mystery Box opens first', () => {
    const project = deliveries([
      { slotKey: 'secondRight', rewardType: 'BlindBoxLoot', index: 0 },
      { slotKey: 'secondLeft', rewardType: 'ShopHermesUpgrade', index: 1 },
    ]);
    expect(rarity(project, hermes).values).toEqual(catalog.boonRarityBases.hermes);
  });
});

describe('an Artificer-made boon in a room with a rarity override', () => {
  // The Dream H Fields room's Ashes are made into a Poseidon boon by the Artificer;
  // the rule is read here with the Fields room declaring the Q miniboss override.
  const dream = createBiomeAddress('Dream', 'H');
  const fieldsId = createOccurrenceId('a6b19a5f-d499-48d1-ae59-30aed524f968');
  const fields = createOccurrenceAddress(dream, fieldsId);
  const optional = createLocalRewardAddress(dream, fieldsId, 'optionalRewards', 'optional1');
  const replacement = createAcquisitionEntryAddress(
    artificerAcquisitionSite(fields, optional),
    artificerReplacementEntryKey(optional, 'self'),
  );
  const trait = createTraitOfferAddress(replacement, 'source');
  const withFieldsOverride: Catalog = {
    ...catalog,
    rooms: {
      ...catalog.rooms,
      byKey: {
        ...catalog.rooms.byKey,
        H_Combat03: { ...catalog.rooms.byKey.H_Combat03!, boonRarityOverride: qOverride },
      },
    },
  };

  /** The room's screens offer Rare at least, which both rarity tables admit. */
  function rareInFields(project: ProjectDocument): ProjectDocument {
    const encoded = JSON.parse(encodeProjectDocument(project)) as {
      route: { biomes: { topology?: { occurrences: { occurrenceId: string }[] } }[] };
    };
    for (const biome of encoded.route.biomes)
      for (const [index, occurrence] of (biome.topology?.occurrences ?? []).entries())
        if (occurrence.occurrenceId === fieldsId)
          biome.topology!.occurrences[index] = JSON.parse(
            JSON.stringify(occurrence).replaceAll('"rarity":"Common"', '"rarity":"Rare"'),
          );
    return decodeProjectDocument(encoded, catalog);
  }

  it('builds it as room loot that reads the override', () => {
    let project = replaceTestPlacedItem(
      loadDreamHeraArtificerEchoCheckpoint(),
      {
        kind: 'ReplaceAcquisitionEntryOffer',
        entry: replacement,
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
      },
      fields,
    );
    const offer = supportedTraitOffer(project, trait, 'Poseidon');
    if (offer === undefined) throw new Error('no Poseidon offer');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: offer,
    });
    project = rareInFields(authorTestTraitsAndRequiredItems(project));
    const value = withRarity(offer, 'Rare');
    const plain = offerRarity(project, trait, value).values;
    const overridden = offerRarity(project, trait, value, withFieldsOverride).values;
    const base = catalog.boonRarityBases.olympian;
    for (const check of ['Rare', 'Epic', 'Duo', 'Legendary'] as const)
      expect(overridden[check]).toBeCloseTo(plain[check] - base[check] + qOverride[check]!);
  });
});
