import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  acquisitionSiteStorageKey,
  applyProjectCommand,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createShopOfferAddress,
  hermesShrineDeliveryEntryKey,
  roomActionDomainForOccurrence,
  roomActionKey,
  type OccurrenceAddress,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  settleProjectEdit,
  simulateProjectAssembly,
  spawnedLootForProjectEvaluationAssembly,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import {
  loadUnderworldGeneratedCompositionCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadSurfaceNOHermesShrineDeliveryCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  authorTestArtificerReplacement,
  collectTestRequiredItems,
  purchaseTestHermesShrineOffer,
} from '@run-planner/test-fixtures/shared';
import {
  qOccurrenceIds,
  surfaceShrineDeliveriesProject,
  surfaceShrineDeliverySources,
} from '@run-planner/test-fixtures/surface';
import { createEchoGoldHPrebossProject, goldenHBiome } from '@run-planner/test-fixtures/underworld';
import { createUnresolvedAcquisitionRewardState } from '../../../src/authored-project/traits/state';
import { shipRoom, shipRoomSeaStarShrineProject } from '../../support/live-verbs';
import { withArcana, withJudgment } from '../../support/rerolls';

const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);
const codes = (assembly: ProjectEvaluationAssembly) =>
  assembly.evaluation.findings.map((finding) => finding.code);

/** Every pickup the walk lists in a room, by its row's key. */
function spawned(assembly: ProjectEvaluationAssembly, room: OccurrenceAddress) {
  const loot = spawnedLootForProjectEvaluationAssembly(catalog, assembly, room);
  if (loot === undefined) throw new Error('the room was not reached');
  return new Map(
    [
      ...loot.moments.flatMap((moment) => moment.items),
      ...loot.unlocks.flatMap((unlock) => unlock.items),
      ...loot.actionSpawns.flatMap((spawn) => spawn.items),
    ].map((item) => [roomActionKey(item.reference), item]),
  );
}

describe('a created pickup is required only when it spawns before the doors open', () => {
  // A Fields room whose optional Ashes the Artificer converts.
  const h = createBiomeAddress('Underworld', 'H');
  const roomId = createOccurrenceId('golden-h-combat02');
  const room = createOccurrenceAddress(h, roomId);
  const ashes = createLocalRewardAddress(h, roomId, 'optionalRewards', 'optional1');
  const source: RoomActionReference = {
    kind: 'interactLocalReward',
    groupKey: 'optionalRewards',
    slotKey: 'optional1',
  };
  const replacementEntry = createAcquisitionEntryAddress(
    artificerAcquisitionSite(room, ashes),
    artificerReplacementEntryKey(ashes, 'self'),
  );
  const replacement: RoomActionReference = {
    kind: 'interactAcquisitionEntry',
    siteKey: acquisitionSiteStorageKey(replacementEntry.site),
    entryKey: replacementEntry.entryKey,
  };
  const order = (project: ProjectDocument) =>
    project.route.biomes
      .find((biome) => biome.biomeKey === 'H')!
      .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === roomId)!.roomActions
      .order;
  /** The Ashes taken at `index` and converted into `rewardType`, its replacement unplaced. */
  function converted(
    index: (order: readonly RoomActionReference[]) => number,
    rewardType = 'RoomMoneyDrop',
  ): ProjectDocument {
    let project = applyProjectCommand(loadUnderworldGeneratedCompositionCheckpoint(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: { kind: 'route', routeKey: 'Underworld' },
      arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLocalReward',
      reward: ashes,
      value: { rewardType: 'MetaCardPointsCommonDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(h, roomId, roomActionKey(source)),
      reference: source,
      index: index(order(project)),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(ashes, 'self'),
      value: { kind: 'artificer' },
    });
    return applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: replacementEntry,
      value: { rewardType },
    });
  }
  // The room's order ends with its last cage's reward, after which the doors open.
  const afterDoors = (rewardType?: string) => converted((rows) => rows.length, rewardType);
  const beforeDoors = (rewardType?: string) => converted((rows) => rows.length - 1, rewardType);

  it('leaves a replacement made after the doors open optional, so nothing waits for it', () => {
    const assembly = evaluate(afterDoors());
    expect(spawned(assembly, room).get(roomActionKey(replacement))).toMatchObject({
      participation: 'optional',
      placement: { kind: 'unplaced' },
    });
    expect(codes(assembly)).toEqual([]);
  });

  it('makes the same conversion before the doors open required, holding them', () => {
    const project = beforeDoors();
    const assembly = evaluate(project);
    expect(spawned(assembly, room).get(roomActionKey(replacement))).toMatchObject({
      participation: 'required',
      placement: { kind: 'unplaced' },
    });
    expect(codes(assembly)).toEqual(['roomActionPlacementRequired']);
    // Picked up at the end of the room, the doors open after it.
    const placed = evaluate(
      applyProjectCommand(project, catalog, {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(h, roomId, roomActionKey(replacement)),
        reference: replacement,
        index: order(project).length,
      }),
    );
    expect(codes(placed)).toEqual([]);
    expect(spawned(placed, room).get(roomActionKey(replacement))).toMatchObject({
      participation: 'required',
      placement: { kind: 'placed', rank: order(project).length + 1 },
    });
  });

  it('holds the doors for a conversion made while a required replacement still holds them', () => {
    // The first replacement, made before the doors and picked up last, keeps them shut, so the
    // second conversion, ranked after the last cage's reward, still comes before they open.
    const second = createLocalRewardAddress(h, roomId, 'optionalRewards', 'optional2');
    const secondSource: RoomActionReference = { ...source, slotKey: 'optional2' };
    const secondEntry = createAcquisitionEntryAddress(
      artificerAcquisitionSite(room, second),
      artificerReplacementEntryKey(second, 'self'),
    );
    const secondReplacement: RoomActionReference = {
      kind: 'interactAcquisitionEntry',
      siteKey: acquisitionSiteStorageKey(secondEntry.site),
      entryKey: secondEntry.entryKey,
    };
    let project = applyProjectCommand(beforeDoors(), catalog, {
      kind: 'ReplaceLocalReward',
      reward: second,
      value: { rewardType: 'MetaCardPointsCommonDrop' },
    });
    for (const [reference, index] of [
      [secondSource, order(project).length],
      [replacement, order(project).length + 1],
    ] as const)
      project = applyProjectCommand(project, catalog, {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(h, roomId, roomActionKey(reference)),
        reference,
        index,
      });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(second, 'self'),
      value: { kind: 'artificer' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: secondEntry,
      value: { rewardType: 'WeaponUpgrade' },
    });
    const assembly = evaluate(project);
    expect(spawned(assembly, room).get(roomActionKey(secondReplacement))?.participation).toBe(
      'required',
    );
    expect(codes(assembly)).toEqual(['roomActionPlacementRequired']);
    // With the first replacement picked up before it, the second conversion follows the doors.
    const reordered = evaluate(
      applyProjectCommand(project, catalog, {
        kind: 'MoveRoomAction',
        action: createRoomActionAddress(h, roomId, roomActionKey(replacement)),
        toIndex: order(project).length - 2,
      }),
    );
    expect(spawned(reordered, room).get(roomActionKey(secondReplacement))?.participation).toBe(
      'optional',
    );
    expect(codes(reordered)).toEqual([]);
  });

  it('draws the replacement after the doors draw theirs only when it is made after they open', () => {
    // The room's doors draw the bag's last Max Health. Made before them, the conversion
    // takes it and the doors find none; made after, the doors take it and the conversion
    // finds none.
    const before = beforeDoors('MaxHealthDrop');
    const pickedUp = evaluate(
      applyProjectCommand(before, catalog, {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(h, roomId, roomActionKey(replacement)),
        reference: replacement,
        index: order(before).length,
      }),
    );
    // The next door's Fields cage draws after a conversion made before the doors open.
    expect(pickedUp.evaluation.findings[0]).toMatchObject({
      code: 'rewardBagEntryUnavailable',
      origin: { kind: 'localReward', groupKey: 'cages', slotKey: 'cage1' },
      evidence: { rewardType: 'MaxHealthDrop', storeKey: 'RunProgress' },
    });
    expect(codes(evaluate(afterDoors('MaxHealthDrop')))).toEqual([
      'artificerReplacementUnavailable',
    ]);
  });

  it('holds the doors for a conversion while every cage row is still unplaced', () => {
    // Unplaced cages still hold the doors, so a conversion made first comes before they open.
    const complete = converted(() => 0);
    const cages = order(complete).slice(1);
    const incomplete = cages.reduce(
      (project, reference) =>
        applyProjectCommand(project, catalog, {
          kind: 'RemoveRoomAction',
          action: createRoomActionAddress(h, roomId, roomActionKey(reference)),
        }),
      complete,
    );
    const keys = (project: ProjectDocument) => order(project).map(roomActionKey);
    expect(keys(incomplete)).toEqual([roomActionKey(source)]);
    const participation = (project: ProjectDocument) =>
      spawned(evaluate(project), room).get(roomActionKey(replacement))?.participation;
    expect(participation(incomplete)).toBe('required');
    /** The cages placed again, the conversion ranked at `index` among them. */
    const placed = (index: number) =>
      cages.reduce(
        (project, reference, at) =>
          applyProjectCommand(project, catalog, {
            kind: 'InsertRoomAction',
            action: createRoomActionAddress(h, roomId, roomActionKey(reference)),
            reference,
            index: at < index ? at : at + 1,
          }),
        incomplete,
      );
    // Ranked after every cage, the conversion follows the doors.
    expect(keys(placed(cages.length)).at(-1)).toBe(roomActionKey(source));
    expect(participation(placed(cages.length))).toBe('optional');
    // Ranked between the cages, it still comes before them.
    expect(keys(placed(2))[2]).toBe(roomActionKey(source));
    expect(participation(placed(2))).toBe('required');
  });

  it('settles a created pickup again when its creating row crosses the doors', () => {
    const after = afterDoors();
    const at = order(after).length - 1;
    const move = (from: ProjectEvaluationAssembly, toIndex: number) =>
      settleProjectEdit({
        catalog,
        before: from,
        command: {
          kind: 'MoveRoomAction',
          action: createRoomActionAddress(h, roomId, roomActionKey(source)),
          toIndex,
        },
        evaluate,
      }).assembly;
    // Moved before the last cage's reward, the replacement now holds the doors.
    const earlier = move(evaluate(after), at - 1);
    expect(spawned(earlier, room).get(roomActionKey(replacement))?.participation).toBe('required');
    expect(codes(earlier)).toEqual(['roomActionPlacementRequired']);
    // Moved back after it, the doors no longer wait.
    const later = move(earlier, at);
    expect(spawned(later, room).get(roomActionKey(replacement))?.participation).toBe('optional');
    expect(codes(later)).toEqual([]);
    expect(order(later.project)).toEqual(order(after));
  });
});

describe('a Hermes delivery is required only when it lands before the doors open', () => {
  it('holds the doors for a countdown delivery and not for a rushed one', () => {
    // A countdown delivery lands at an encounter's end effects, a required object.
    const countdown = evaluate(loadSurfaceNOHermesShrineDeliveryCheckpoint());
    const deliveries = (assembly: ProjectEvaluationAssembly) =>
      assembly.project.route.biomes.flatMap((biome) =>
        (biome.topology?.occurrences ?? []).flatMap((occurrence) => {
          const room = createOccurrenceAddress(
            createBiomeAddress(assembly.project.route.routeKey, biome.biomeKey),
            occurrence.occurrenceId,
          );
          const loot = spawnedLootForProjectEvaluationAssembly(catalog, assembly, room);
          return loot === undefined
            ? []
            : [...spawned(assembly, room).values()].filter(
                (item) =>
                  item.reference.kind === 'interactAcquisitionEntry' &&
                  item.reference.siteKey === 'hermesShrineDelivery',
              );
        }),
      );
    expect(deliveries(countdown).map((item) => item.participation)).toContain('required');
    // A rushed item spawns as the rush closes the Shrine, once the doors are open.
    const rushed = evaluate(shipRoomSeaStarShrineProject());
    const shipDeliveries = [...spawned(rushed, shipRoom).values()].filter(
      (item) =>
        item.reference.kind === 'interactAcquisitionEntry' &&
        item.reference.siteKey === 'hermesShrineDelivery',
    );
    expect(shipDeliveries.map((item) => item.participation)).toEqual(['optional']);
  });
});

describe('a World Shop holds its doors only for a required row of its own', () => {
  it("leaves Gold Gold Gold's copy of a purchase optional", () => {
    const shop = createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-preboss-shop'));
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(shop, 'roomExit'),
      'echoDoubleShopReward',
    );
    const project = applyProjectCommand(
      applyProjectCommand(createEchoGoldHPrebossProject(), catalog, {
        kind: 'ReplaceShopPurchaseParticipation',
        offer: createShopOfferAddress(goldenHBiome, shop.occurrenceId, 'Minor'),
        purchased: true,
      }),
      catalog,
      { kind: 'PlaceEchoGoldPickup', entry, sourceOfferKey: 'Minor' },
    );
    const copy = spawned(evaluate(project), shop).get(
      roomActionKey({
        kind: 'interactAcquisitionEntry',
        siteKey: 'roomExit',
        entryKey: 'echoDoubleShopReward',
      }),
    );
    expect(copy?.participation).toBe('optional');
  });

  it("leaves a Travel Deal's refill optional", () => {
    const f = createBiomeAddress('Underworld', 'F');
    const refill = roomActionDomainForOccurrence(
      loadUnderworldWorldShopTravelDealCheckpoint(),
      catalog,
      f,
      createOccurrenceId('golden-f-preboss-shop'),
    )?.domain.contributions.find(
      (action) =>
        roomActionKey(action.reference) ===
        roomActionKey({
          kind: 'interactAcquisitionEntry',
          siteKey: 'roomExit',
          entryKey: 'travelDealRefill',
        }),
    );
    expect(refill?.participation).toBe('optional');
  });

  it('requires the replacement of a delivery flushed into it, made before the doors open', () => {
    // The fourth biome's Preboss shop holds the doors for its flushed deliveries; Nectar
    // bought at P's Postboss Shrine lands there and the Artificer converts it.
    const { pPostboss } = surfaceShrineDeliverySources;
    let project = applyProjectCommand(surfaceShrineDeliveriesProject(), catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: pPostboss,
      slotKey: 'first',
      value: { rewardType: 'GiftDrop' },
    });
    project = collectTestRequiredItems(
      purchaseTestHermesShrineOffer(project, catalog, pPostboss, 'initial:first', {
        delay: 8,
        rushed: false,
      }),
    );
    project = withArcana(project, ['MetaToRunUpgrade']);
    for (const [biomeKey, occurrenceId, arcanaKeys] of [
      [
        'N',
        'surface-n-preboss:boss',
        ['ChanneledCast', 'StartingGold', 'HealthRegen', 'BonusDodge', 'SprintShield'],
      ],
      [
        'O',
        'surface-o-preboss:boss',
        ['LowManaDamageBonus', 'CastCount', 'MagicCrit', 'CastBuff', 'BonusHealth'],
      ],
      [
        'P',
        'surface-p-preboss-shop:boss',
        ['ManaOverTime', 'LastStand', 'MaxHealthPerRoom', 'StatusVulnerability', 'ChanneledBlock'],
      ],
    ] as const)
      project = withJudgment(project, biomeKey, occurrenceId, arcanaKeys);
    const shop = createOccurrenceAddress(
      createBiomeAddress('Surface', 'Q'),
      qOccurrenceIds.preboss,
    );
    const delivery = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(shop, 'hermesShrineDelivery'),
      hermesShrineDeliveryEntryKey(pPostboss, 'initial:first'),
    );
    project = authorTestArtificerReplacement(
      project,
      catalog,
      createAcquisitionRoleAddress(delivery, 'self'),
      createUnresolvedAcquisitionRewardState(
        catalog,
        { rewardType: 'RoomMoneyDrop' },
        { kind: 'producerLifecycle', key: 'RoomReward' },
        'Surface',
      ),
    );
    const assembly = evaluate(project);
    const replacement = spawned(assembly, shop).get(
      roomActionKey({
        kind: 'interactAcquisitionEntry',
        siteKey: acquisitionSiteStorageKey(artificerAcquisitionSite(shop, delivery)),
        entryKey: artificerReplacementEntryKey(delivery, 'self'),
      }),
    );
    expect(replacement).toMatchObject({
      participation: 'required',
      placement: { kind: 'unplaced' },
    });
    expect(codes(assembly)).toEqual(['roomActionPlacementRequired']);
  });
});
