import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { createGoldenFGHIProject } from '@run-planner/test-fixtures/underworld';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteAddress,
  createStartingRewardAddress,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  createRoomActionAddress,
  createShopOfferAddress,
  createTraitOfferAddress,
  roomActionKey,
  traitGeneratedPickupSiteKey,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import { simulateProject } from '@run-planner/engine/simulation';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import {
  authorLegalPomResolutions,
  procTestSeaStar,
  replaceTestPlacedItem,
  settleTestEdit,
  supportedTraitOffer,
} from '@run-planner/test-fixtures/shared';
import { reachedFrontier } from '../../../../support/reward-frontier';

const shops = [
  { label: 'Preboss Shop', biomeKey: 'F', occurrenceId: 'golden-f-preboss-shop' },
  { label: 'World Shop room', biomeKey: 'G', occurrenceId: 'golden-g-b5-e1' },
] as const;

const producers = [
  {
    trait: 'RoomRewardBonusBoon',
    offer: { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
    role: 'source',
    giverKey: 'Poseidon',
    options: ['RoomRewardBonusBoon', 'PoseidonManaBoon', 'EncounterStartOffenseBuffBoon'],
    entryKey: 'smallGold',
    goldRewardType: 'RoomMoneySmallDrop',
    drops: [
      ['smallGold', 'RoomMoneySmallDrop'],
      ['tinyGold1', 'RoomMoneyTinyDrop'],
      ['tinyGold2', 'RoomMoneyTinyDrop'],
      ['minorHeal1', 'HealDropMinor'],
      ['minorHeal2', 'HealDropMinor'],
      ['bones', 'MetaCurrencyDrop'],
    ],
  },
  {
    trait: 'MoneyMultiplierBoon',
    offer: { rewardType: 'ShopHermesUpgrade' },
    role: 'hermes',
    giverKey: 'Hermes',
    options: ['MoneyMultiplierBoon', 'DodgeChanceBoon', 'SlowProjectileBoon'],
    entryKey: 'quickBuckGold',
    goldRewardType: 'RoomMoneyDrop',
    drops: [['quickBuckGold', 'RoomMoneyDrop']],
  },
] as const;

type Shop = (typeof shops)[number];

function shopOccurrence(project: ProjectDocument, shop: Shop) {
  const occurrence = project.route.biomes
    .find((biome) => biome.biomeKey === shop.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === shop.occurrenceId);
  if (occurrence?.state.kind !== 'shop') throw new Error(`missing ${shop.label}`);
  return occurrence;
}

/** The Shop buys the producing boon, then its Minor item. */
function shopWithProducer(shop: Shop, producer: (typeof producers)[number]) {
  const biome = createBiomeAddress('Underworld', shop.biomeKey);
  const id = createOccurrenceId(shop.occurrenceId);
  const boon = createShopOfferAddress(biome, id, 'Boon');
  let project = createGoldenFGHIProject();
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceShopOffer',
    offer: boon,
    value: producer.offer as ResolvedRewardOffer,
  });
  for (const offer of [boon, createShopOfferAddress(biome, id, 'Minor')])
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer,
      purchased: true,
    });
  const trait = createTraitOfferAddress(boon, producer.role);
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait,
    value: {
      kind: 'traits',
      giverKey: producer.giverKey,
      options: [
        { traitKey: producer.options[0], rarity: 'Common' },
        { traitKey: producer.options[1], rarity: 'Common' },
        { traitKey: producer.options[2], rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
      rarificationActions: [],
    },
  });
  // Taking the trait spawns its drops; the placements below start without them.
  const siteKey = traitGeneratedPickupSiteKey(trait, 'option1');
  // The owner picks up every drop right after the purchase that spawned them.
  const boonAt = shopOccurrence(project, shop).roomActions.order.findIndex(
    (reference) => reference.kind === 'interactShopOffer' && reference.offerKey === 'Boon',
  );
  if (boonAt < 0) throw new Error('the Boon purchase is missing');
  const taken = producer.drops.reduce((document, [entryKey], offset) => {
    const reference = { kind: 'interactAcquisitionEntry' as const, siteKey, entryKey };
    return applyProjectCommand(document, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(biome, id, roomActionKey(reference)),
      reference,
      index: boonAt + 1 + offset,
    });
  }, project);
  const pickup = {
    kind: 'interactAcquisitionEntry' as const,
    siteKey,
    entryKey: producer.entryKey,
  };
  const place = (before: RoomActionReference | undefined) => {
    const order = shopOccurrence(project, shop).roomActions.order;
    const index =
      before === undefined
        ? order.length
        : order.findIndex((reference) => roomActionKey(reference) === roomActionKey(before));
    return applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(biome, id, roomActionKey(pickup)),
      reference: pickup,
      index,
    });
  };
  return { taken, project, place };
}

/** Each branch's settled acquisitions in the Shop room, as offer or entry key and reward type. */
function shopAcquisitions(project: ProjectDocument, shop: Shop) {
  const evaluated = simulateProject(catalog, project).route.biomes.find(
    (candidate) => candidate.biomeKey === shop.biomeKey,
  );
  if (evaluated?.authoring !== 'complete' || evaluated.validity !== 'valid')
    throw new Error(`${shop.biomeKey} did not evaluate validly`);
  expect(evaluated.rewards.frontier).toBeDefined();
  return reachedFrontier(evaluated.rewards).map((branch) =>
    branch.events.flatMap((event) => {
      if (event.kind !== 'concreteAcquisition') return [];
      const origin = event.origin;
      if (origin.kind === 'shopOffer' && origin.occurrenceId === shop.occurrenceId)
        return [[origin.offerKey, event.source.offer.rewardType]];
      if (
        origin.kind === 'acquisitionEntry' &&
        origin.site.owner.kind === 'occurrence' &&
        origin.site.owner.occurrenceId === shop.occurrenceId
      )
        return [[origin.entryKey, event.source.offer.rewardType]];
      return [];
    }),
  );
}

describe('trait-generated pickups in a Shop room', () => {
  for (const shop of shops)
    for (const producer of producers)
      it(`takes ${producer.trait}'s drops in a ${shop.label} and settles its gold before or after a later purchase`, () => {
        const { taken, project, place } = shopWithProducer(shop, producer);
        const minorOffer = shopOccurrence(project, shop).state;
        if (minorOffer.kind !== 'shop') throw new Error('expected Shop state');
        const boonPurchase = ['Boon', producer.offer.rewardType];
        const minorPurchase = ['Minor', minorOffer.shop?.offers.Minor?.reward?.offer.rewardType];
        const gold = [producer.entryKey, producer.goldRewardType];
        for (const order of shopAcquisitions(taken, shop))
          expect(order).toEqual([boonPurchase, ...producer.drops, minorPurchase]);
        for (const order of shopAcquisitions(project, shop))
          expect(order).toEqual([boonPurchase, minorPurchase]);
        const minor = { kind: 'interactShopOffer' as const, offerKey: 'Minor' };
        for (const [before, expected] of [
          [minor, [boonPurchase, gold, minorPurchase]],
          [undefined, [boonPurchase, minorPurchase, gold]],
        ] as const)
          for (const order of shopAcquisitions(place(before), shop))
            expect(order).toEqual(expected);
      });
});

describe('Sea Star on a Shop room drop', () => {
  it('copies a Buried Treasure drop at its own row after the Shop purchase that dropped it', () => {
    const shop = shops[1];
    const [buriedTreasure] = producers;
    const fBiome = createBiomeAddress('Underworld', 'F');
    const biome = createBiomeAddress('Underworld', shop.biomeKey);
    const room = createOccurrenceAddress(biome, createOccurrenceId(shop.occurrenceId));
    // The plan ends at the World Shop; Poseidon from the start, then Sea Star
    // bought in F's Preboss Shop.
    let project = applyProjectCommand(shopWithProducer(shop, buriedTreasure).taken, catalog, {
      kind: 'ReplacePlanEnd',
      route: createRouteAddress('Underworld'),
      planEnd: { biomeKey: shop.biomeKey, occurrenceId: createOccurrenceId(shop.occurrenceId) },
    });
    const startId = project.route.biomes[0]!.topology!.occurrences[0]!.occurrenceId;
    project = replaceTestPlacedItem(
      project,
      {
        kind: 'ReplaceStartingReward',
        reward: createStartingRewardAddress('Underworld'),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
      },
      createOccurrenceAddress(fBiome, createOccurrenceId(startId)),
    );
    const startTrait = createTraitOfferAddress(
      createIncomingRewardAddress(fBiome, createOccurrenceId(startId)),
      'source',
    );
    project = settleTestEdit(project, {
      kind: 'ReplaceTraitOffer',
      trait: startTrait,
      value: supportedTraitOffer(project, startTrait, 'Poseidon')!,
    });
    project = authorLegalPomResolutions(project);
    const fShopBoon = createShopOfferAddress(
      fBiome,
      createOccurrenceId('golden-f-preboss-shop'),
      'Boon',
    );
    project = settleTestEdit(project, {
      kind: 'ReplaceShopOffer',
      offer: fShopBoon,
      value: {
        rewardType: 'RandomLoot',
        payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' },
      },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: fShopBoon,
      purchased: true,
    });
    const fShopTrait = createTraitOfferAddress(fShopBoon, 'source');
    project = settleTestEdit(project, {
      kind: 'ReplaceTraitOffer',
      trait: fShopTrait,
      value: supportedTraitOffer(project, fShopTrait, 'Poseidon', 'DoubleRewardBoon')!,
    });
    project = authorLegalPomResolutions(project);
    expect(simulateProject(catalog, project).findings).toEqual([]);
    const gold = createAcquisitionRoleAddress(
      createAcquisitionEntryAddress(
        createAcquisitionSiteAddress(
          room,
          traitGeneratedPickupSiteKey(
            createTraitOfferAddress(
              createShopOfferAddress(biome, createOccurrenceId(shop.occurrenceId), 'Boon'),
              buriedTreasure.role,
            ),
            'option1',
          ),
        ),
        buriedTreasure.entryKey,
      ),
      'self',
    );
    const procced = procTestSeaStar(project, catalog, room, gold);
    const evaluated = simulateProject(catalog, procced);
    expect(evaluated.findings).toEqual([]);
    const g = evaluated.route.biomes.find((candidate) => candidate.biomeKey === shop.biomeKey);
    if (g === undefined || !('rewards' in g)) throw new Error('G was not evaluated');
    // The copy is the drop's own object picked up again.
    expect(
      reachedFrontier(g.rewards)[0]!.events.filter(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          event.origin.kind === 'acquisitionEntry' &&
          event.origin.entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY,
      ),
    ).toEqual([
      expect.objectContaining({
        source: expect.objectContaining({ offer: { rewardType: buriedTreasure.goldRewardType } }),
      }),
    ]);
  });
});
