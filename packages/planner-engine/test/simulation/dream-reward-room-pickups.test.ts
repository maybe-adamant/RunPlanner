import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createTraitOfferAddress,
  hermesShrineDeliveryEntryKey,
  selectedPickupProducers,
  type HermesShrineGenerationKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  simulateProjectAssembly,
  spawnedLootForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { dreamSingleQOccurrenceIds, dreamSingleQProject } from '@run-planner/test-fixtures/dream';
import {
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  purchaseTestHermesShrineOffer,
} from '@run-planner/test-fixtures/shared';

/**
 * In a Dream run's Boss (`CanSpawnDreamReward`), `GiveRandomConsumables`
 * registers even `NotRequiredPickup` drops as required objects
 * (RoomLogic.lua:1983, 2033): Quick Buck's and Buried Treasure's drops from a
 * Hermes Shrine delivery collected there hold the doors.
 */
const q = createBiomeAddress('Dream', 'Q');
const shrine = createOccurrenceAddress(q, dreamSingleQOccurrenceIds.shrineSource);
const boss = createOccurrenceAddress(q, dreamSingleQOccurrenceIds.boss);

/** A delay-3 Shrine purchase in Q Combat01 is due at the Q Boss, collected there. */
function bossDelivery(
  slotKey: 'secondLeft' | 'secondRight',
  rewardType: 'ShopHermesUpgrade' | 'BlindBoxLoot',
) {
  let project = applyProjectCommand(dreamSingleQProject(), catalog, {
    kind: 'SetHermesShrinePresence',
    occurrence: shrine,
    present: true,
  });
  for (const [slot, offer] of [
    ['first', 'HealBigDrop'],
    ['secondLeft', slotKey === 'secondLeft' ? rewardType : 'MaxHealthDrop'],
    ['secondRight', slotKey === 'secondRight' ? rewardType : 'MaxManaDrop'],
  ] as const)
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: shrine,
      slotKey: slot,
      value: { rewardType: offer },
    });
  const generationKey: HermesShrineGenerationKey = `initial:${slotKey}`;
  project = authorTestTraitsAndRequiredItems(
    purchaseTestHermesShrineOffer(project, catalog, shrine, generationKey, {
      delay: 3,
      rushed: false,
    }),
  );
  const entry = createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(boss, 'hermesShrineDelivery'),
    hermesShrineDeliveryEntryKey(shrine, generationKey),
  );
  return { project, entry };
}

function quickBuckAtBoss(): ProjectDocument {
  const { project, entry } = bossDelivery('secondLeft', 'ShopHermesUpgrade');
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(entry, 'hermes'),
    value: {
      kind: 'traits',
      giverKey: 'Hermes',
      options: [
        { traitKey: 'MoneyMultiplierBoon', rarity: 'Common' },
        { traitKey: 'HermesSpecialBoon', rarity: 'Common' },
        { traitKey: 'HermesCastDiscountBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
      rarificationActions: [],
    },
  });
}

function buriedTreasureAtBoss(): ProjectDocument {
  const { project, entry } = bossDelivery('secondRight', 'BlindBoxLoot');
  const boxed = applyProjectCommand(project, catalog, {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry,
    value: {
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' },
    },
  });
  return applyProjectCommand(boxed, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(entry, 'hiddenSource'),
    value: {
      kind: 'traits',
      giverKey: 'Poseidon',
      options: [
        { traitKey: 'RoomRewardBonusBoon', rarity: 'Epic' },
        { traitKey: 'PoseidonWeaponBoon', rarity: 'Epic' },
        { traitKey: 'PoseidonSpecialBoon', rarity: 'Epic' },
      ],
      selectedOptionKey: 'option1',
      rarificationActions: [],
    },
  });
}

/** Each pickup a boon's selection spawned in the Boss, with its participation. */
function bossTraitDrops(project: ProjectDocument) {
  const assembly = simulateProjectAssembly(catalog, project);
  const spawned = spawnedLootForProjectEvaluationAssembly(catalog, assembly, boss);
  if (spawned === undefined) throw new Error('the Dream Boss was not reached');
  return {
    assembly,
    drops: spawned.actionSpawns.flatMap((spawn) =>
      spawn.items.flatMap((item) =>
        item.owner.kind === 'acquisitionEntry' && item.source.kind === 'generated'
          ? [[item.owner.entryKey, item.participation, item.placement.kind]]
          : [],
      ),
    ),
  };
}

describe('Dream Boss trait drops', () => {
  it('makes Quick Buck’s gold a required pickup that holds the doors', () => {
    const { assembly, drops } = bossTraitDrops(quickBuckAtBoss());
    expect(drops).toEqual([['quickBuckGold', 'required', 'unplaced']]);
    // Left on the ground, it stops the walk at Doors open with its placement finding.
    expect(assembly.evaluation.status).toBe('incomplete');
    expect(
      assembly.evaluation.findings.map((finding) => [
        finding.code,
        finding.origin.kind === 'roomAction' ? finding.origin.occurrenceId : undefined,
        finding.evidence,
      ]),
    ).toEqual([
      ['roomActionPlacementRequired', dreamSingleQOccurrenceIds.boss, { deadline: 'doorsOpened' }],
    ]);
  });

  it('accepts Quick Buck’s gold collected before the doors open', () => {
    const collected = collectTestRequiredItems(quickBuckAtBoss());
    const { assembly, drops } = bossTraitDrops(collected);
    expect(drops).toEqual([['quickBuckGold', 'required', 'placed']]);
    expect(assembly.evaluation.status).toBe('valid');
  });

  it('makes each of Buried Treasure’s drops required', () => {
    const { drops } = bossTraitDrops(buriedTreasureAtBoss());
    expect(drops).toEqual(
      ['smallGold', 'tinyGold1', 'tinyGold2', 'minorHeal1', 'minorHeal2', 'bones'].map((key) => [
        key,
        'required',
        'unplaced',
      ]),
    );
  });

  it('keeps the same producer optional in that Boss on a route that is not a Dream', () => {
    const project = quickBuckAtBoss();
    const occurrence = project.route.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === dreamSingleQOccurrenceIds.boss,
    )!;
    const quickBuck = (routeKey: string) =>
      selectedPickupProducers(
        catalog,
        createBiomeAddress(routeKey, 'Q'),
        occurrence,
        catalog.rooms.byKey[occurrence.gameName]!,
        1,
      ).find((producer) => producer.traitKey === 'MoneyMultiplierBoon')?.pickups;
    expect(catalog.rooms.byKey.Q_Boss01?.requiredReward?.canSpawnDreamReward).toBe(true);
    expect(quickBuck('Dream')).toEqual([
      { key: 'quickBuckGold', rewardType: 'RoomMoneyDrop', required: true },
    ]);
    expect(quickBuck('Surface')).toEqual([
      { key: 'quickBuckGold', rewardType: 'RoomMoneyDrop', required: false },
    ]);
  });
});
