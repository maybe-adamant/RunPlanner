import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createOccurrenceId,
  createInfernalContractPedestalAddress,
  createRoomActionAddress,
  createShopOfferAddress,
  roomActionKey,
  semanticAddressKey,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  goldLedgerForProjectEvaluationAssembly,
  livePurchaseQuoteForProjectEvaluationAssembly,
  liveRoomForProjectEvaluationAssembly,
  simulateProjectAssembly,
  type GoldPurchaseAvailability,
} from '@run-planner/engine/simulation';
import { authoredRoom } from '../../src/simulation/evaluation/evaluated-room';
import {
  loadUnderworldFStygianWellCheckpoint,
  loadUnderworldTwistScyllaCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
  underworldCheckpointArtifacts,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  createEchoGoldIAnvilDuplicateProject,
  createGoldenFGHIProject,
} from '@run-planner/test-fixtures/underworld';
import {
  surfaceShrineDeliveriesProject,
  surfaceShrineTravelDealProject,
} from '@run-planner/test-fixtures/surface';

const f = createBiomeAddress('Underworld', 'F');
const n = createBiomeAddress('Surface', 'N');
const wellRoomId = 'golden-f-preboss-shop:postboss' as never;
const wellRoom = createOccurrenceAddress(f, wellRoomId);
const shopRoomId = 'golden-f-preboss-shop' as never;
const shrineRoomId = 'surface-n-preboss:postboss' as never;

const action = (biome: typeof f, occurrenceId: never, reference: RoomActionReference) =>
  createRoomActionAddress(biome, occurrenceId, roomActionKey(reference));
const wellPurchase = (
  generationKey: 'initial:secondLeft' | 'initial:secondRight' | 'travelDealRefill',
) => action(f, wellRoomId, { kind: 'purchaseStygianWellOffer', generationKey });

const ledger = (project: ProjectDocument) =>
  goldLedgerForProjectEvaluationAssembly(catalog, simulateProjectAssembly(catalog, project));
const price = (availability: GoldPurchaseAvailability) =>
  availability.availability === 'available' ? availability.purchase.price.mean : availability;

function withDebt(project: ProjectDocument, rank: number): ProjectDocument {
  return {
    ...project,
    route: {
      ...project.route,
      loadout: {
        ...project.route.loadout,
        fearRanks: { ...project.route.loadout.fearRanks, ShopPricesShrineUpgrade: rank },
      },
    },
  };
}

describe('gold ledger query', () => {
  it('prices the Well in purchase order with Travel Deal on the first purchase only', () => {
    const gold = ledger(loadUnderworldFStygianWellCheckpoint());
    // Epic Travel Deal: round(70 x 0.85); then the Hymn and the Seal restock at full price.
    expect(
      [
        wellPurchase('initial:secondLeft'),
        wellPurchase('initial:secondRight'),
        wellPurchase('travelDealRefill'),
      ].map((owner) => price(gold.purchaseAt(owner))),
    ).toEqual([60, 25, 90]);
    expect(gold.roomAt(wellRoom)).toMatchObject({
      availability: 'available',
      room: { spending: { mean: 175, variance: 0 } },
    });
  });

  it('applies the Vow of Debt to every Well price', () => {
    const gold = ledger(withDebt(loadUnderworldFStygianWellCheckpoint(), 2));
    // round(70 x 1.8 x 0.85), round(25 x 1.8), round(90 x 1.8).
    expect(
      [
        wellPurchase('initial:secondLeft'),
        wellPurchase('initial:secondRight'),
        wellPurchase('travelDealRefill'),
      ].map((owner) => price(gold.purchaseAt(owner))),
    ).toEqual([107, 45, 162]);
  });

  it('prices the World Shop and reprices its restock after the first purchase', () => {
    const gold = ledger(loadUnderworldWorldShopTravelDealCheckpoint());
    expect(
      ['MajorNonBoon', 'travelDealRefill'].map((offerKey) =>
        price(gold.purchaseAt(createShopOfferAddress(f, shopRoomId, offerKey))),
      ),
    ).toEqual([106, 40]);
  });

  it('prices a Shrine buy at its Travel Deal order and its rush at the repriced Shrine', () => {
    const gold = ledger(surfaceShrineTravelDealProject());
    expect(
      [
        { kind: 'purchaseHermesShrineOffer', generationKey: 'initial:first' },
        { kind: 'rushHermesShrineOffer', generationKey: 'initial:first' },
        { kind: 'purchaseHermesShrineOffer', generationKey: 'travelDealRefill' },
      ].map((reference) =>
        price(gold.purchaseAt(action(n, shrineRoomId, reference as RoomActionReference))),
      ),
      // Order round(round(76.5) x 1.2) = 92, rush round(135) - round(90 x 1.2) = 27;
      // the restocked Armor ordered at round(40 x 1.2).
    ).toEqual([92, 27, 48]);
  });

  it('leaves purchases and rooms past the assessment stop unavailable, never zero', () => {
    const project = applyProjectCommand(loadUnderworldFStygianWellCheckpoint(), catalog, {
      kind: 'ReplaceStygianWellOffer',
      occurrence: wellRoom,
      slotKey: 'secondRight',
      itemKey: null,
    });
    const gold = ledger(project);
    expect(price(gold.purchaseAt(wellPurchase('initial:secondLeft')))).toBe(60);
    // The unpinned item is the purchase's own finding, not a missing price.
    expect(gold.purchaseAt(wellPurchase('initial:secondRight'))).toEqual({
      availability: 'unavailable',
      reason: 'itemUnresolved',
    });
    expect(gold.purchaseAt(wellPurchase('travelDealRefill'))).toEqual({
      availability: 'unavailable',
      reason: 'coverageNotReached',
    });
    expect(gold.roomAt(wellRoom)).toEqual({
      availability: 'unavailable',
      reason: 'coverageNotReached',
    });
    expect(
      gold.purchaseAt(
        createRoomActionAddress(createBiomeAddress('Surface', 'F'), wellRoomId, 'unknown'),
      ),
    ).toEqual({ availability: 'unavailable', reason: 'coverageNotReached' });
  });

  it('reports a reached room the walk published no gold point in as spending nothing', () => {
    const assembly = simulateProjectAssembly(catalog, loadUnderworldFStygianWellCheckpoint());
    const roomKey = semanticAddressKey(wellRoom);
    const stripped = {
      ...assembly,
      evaluation: {
        ...assembly.evaluation,
        route: {
          ...assembly.evaluation.route,
          biomes: assembly.evaluation.route.biomes.map((biome) =>
            'rewards' in biome
              ? {
                  ...biome,
                  rewards: {
                    ...biome.rewards,
                    purchasePriceContexts: biome.rewards.purchasePriceContexts.filter(
                      (publication) => semanticAddressKey(publication.room) !== roomKey,
                    ),
                    goldEvents: biome.rewards.goldEvents.filter(
                      (publication) =>
                        publication.room === undefined ||
                        semanticAddressKey(publication.room) !== roomKey,
                    ),
                  },
                }
              : biome,
          ),
        },
      },
    } as typeof assembly;
    const notWalked = { availability: 'unavailable', reason: 'notWalked' };
    expect(goldLedgerForProjectEvaluationAssembly(catalog, stripped).roomAt(wellRoom)).toEqual({
      availability: 'available',
      room: {
        room: wellRoom,
        purchases: [],
        spending: { mean: 0, variance: 0, min: 0, max: 0 },
        gains: [],
        doorsOpenBalance: notWalked,
        balanceAfter: notWalked,
        fights: [],
        rows: [],
        bets: [],
      },
    });
  });

  it('memoizes the ledger per catalog and assembly', () => {
    const assembly = simulateProjectAssembly(catalog, loadUnderworldFStygianWellCheckpoint());
    expect(goldLedgerForProjectEvaluationAssembly(catalog, assembly)).toBe(
      goldLedgerForProjectEvaluationAssembly(catalog, assembly),
    );
  });

  it('leaves the room first paid purchase to the shop item after a free Contract pedestal', () => {
    const shop = createOccurrenceAddress(
      f,
      createOccurrenceId('e157e3cb-37ae-40d9-92b0-f22621b672c3'),
    );
    const assembly = simulateProjectAssembly(
      catalog,
      underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
    );
    const published = assembly.evaluation.route.biomes
      .flatMap((biome) => ('rewards' in biome ? biome.rewards.purchasePriceContexts : []))
      .filter((publication) => publication.room.occurrenceId === shop.occurrenceId)
      .map((publication) =>
        publication.context === undefined
          ? []
          : [
              [
                publication.context.venue.kind,
                publication.context.firstPaidPurchase,
                publication.context.travelDealRarity ?? null,
              ],
            ],
      );
    expect(published).toEqual([
      [['free', false, null]],
      [['worldShop', true, 'Epic']],
      [['worldShop', false, null]],
    ]);
    const gold = goldLedgerForProjectEvaluationAssembly(catalog, assembly);
    expect(gold.roomAt(shop)).toMatchObject({
      availability: 'available',
      // Pedestal 0, then RandomLoot at round(150 x 0.85) and at full price.
      room: { spending: { mean: 128 + 150 } },
    });
  });

  it('prices the Echo duplicate at nothing without taking the first paid purchase', () => {
    const shopId = createOccurrenceId('golden-i-preboss');
    const i = createBiomeAddress('Underworld', 'I');
    const gold = ledger(createEchoGoldIAnvilDuplicateProject());
    expect(price(gold.purchaseAt(createShopOfferAddress(i, shopId, 'PremiumProgress')))).toBe(650);
    const duplicate = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(createOccurrenceAddress(i, shopId), 'roomExit'),
      'echoDoubleShopReward',
    );
    expect(gold.purchaseAt(duplicate)).toMatchObject({
      availability: 'available',
      purchase: { venue: 'free', price: { mean: 0 } },
    });
  });

  it('counts a Price of Midas purchase as the room first purchase though it costs no gold', () => {
    let project = loadUnderworldFStygianWellCheckpoint();
    for (const generationKey of [
      'travelDealRefill',
      'initial:secondRight',
      'initial:secondLeft',
    ] as const)
      project = applyProjectCommand(project, catalog, {
        kind: 'SetStygianWellPurchase',
        occurrence: wellRoom,
        generationKey,
        purchased: false,
      });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellOffer',
      occurrence: wellRoom,
      slotKey: 'healing',
      itemKey: 'DamageSelfDrop',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStygianWellTravelDealRefill',
      occurrence: wellRoom,
      itemKey: 'HealDropRange',
    });
    for (const generationKey of ['initial:healing', 'initial:secondRight'] as const)
      project = applyProjectCommand(project, catalog, {
        kind: 'SetStygianWellPurchase',
        occurrence: wellRoom,
        generationKey,
        purchased: true,
      });
    const gold = ledger(project);
    // StoreLogic sets FirstPurchase on every Well purchase, so Travel Deal is spent on Midas.
    expect(
      (['initial:healing', 'initial:secondRight'] as const).map((generationKey) =>
        price(
          gold.purchaseAt(
            action(f, wellRoomId, { kind: 'purchaseStygianWellOffer', generationKey }),
          ),
        ),
      ),
    ).toEqual([0, 25]);
    // Midas pays round(1.1 x 10) to round(1.8 x 30) at its purchase.
    const well = gold.roomAt(wellRoom);
    if (well.availability !== 'available') throw new Error('the Well room is unpriced');
    expect(well.room.gains.find((gain) => gain.kind === 'midasPayout')).toMatchObject({
      amount: { min: 11, max: 54 },
    });
  });

  it('reads at any history point the balance each purchase and room reports', () => {
    const projects: readonly (() => ProjectDocument)[] = [
      loadUnderworldFStygianWellCheckpoint,
      loadUnderworldWorldShopTravelDealCheckpoint,
      () => underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
      createEchoGoldIAnvilDuplicateProject,
      createGoldenFGHIProject,
      surfaceShrineTravelDealProject,
      surfaceShrineDeliveriesProject,
    ];
    let purchases = 0;
    let rooms = 0;
    for (const project of projects) {
      const assembly = simulateProjectAssembly(catalog, project());
      const gold = goldLedgerForProjectEvaluationAssembly(catalog, assembly);
      const published = assembly.evaluation.route.biomes.flatMap((biome) =>
        'rewards' in biome ? [biome.rewards] : [],
      );
      // The Twist fold and the balance search read both in route order.
      for (const sequences of [
        published.flatMap((rewards) =>
          rewards.purchasePriceContexts.map((publication) => publication.sequence),
        ),
        published.flatMap((rewards) => rewards.goldEvents.map((event) => event.sequence)),
      ])
        expect(sequences).toEqual([...sequences].sort((left, right) => left - right));
      // Run-start gold settles at sequence 0, before the first history event.
      expect(gold.balanceAt(0)).toEqual(gold.runStart().balance);
      // A purchase settles before any other gold at its own history event.
      for (const publication of published.flatMap((rewards) => rewards.purchasePriceContexts)) {
        const priced = publication.owner && gold.purchaseAt(publication.owner);
        if (priced?.availability !== 'available') continue;
        expect(gold.balanceAt(publication.sequence - 1)).toEqual(priced.purchase.balanceBefore);
        purchases += 1;
      }
      const lastSequence = new Map<string, number>();
      for (const point of published.flatMap((rewards) => [
        ...rewards.purchasePriceContexts,
        ...rewards.goldEvents,
      ])) {
        if (point.room === undefined) continue;
        const key = semanticAddressKey(point.room);
        lastSequence.set(key, Math.max(lastSequence.get(key) ?? 0, point.sequence));
      }
      for (const event of published.flatMap((rewards) => rewards.goldEvents)) {
        if (event.kind !== 'doorsOpen') continue;
        const room = gold.roomAt(event.room);
        if (room.availability !== 'available') continue;
        expect(gold.balanceAt(event.sequence)).toEqual(room.room.doorsOpenBalance);
        expect(gold.balanceAt(lastSequence.get(semanticAddressKey(event.room))!)).toEqual(
          room.room.balanceAfter,
        );
        rooms += 1;
      }
    }
    expect(purchases).toBeGreaterThan(10);
    expect(rooms).toBeGreaterThan(30);
  });
});

/** Every action that pays for what it takes, as the live room offers it before it is placed. */
const PURCHASE_KINDS = new Set<RoomActionReference['kind']>([
  'purchaseStygianWellOffer',
  'purchaseHermesShrineOffer',
  'rushHermesShrineOffer',
  'interactShopOffer',
  'interactInfernalContractPedestal',
  'interactAcquisitionEntry',
]);

/** The command that takes a placed purchase back out of the plan. */
function takeOut(
  occurrence: ReturnType<typeof createOccurrenceAddress>,
  reference: RoomActionReference,
): ProjectCommand {
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  switch (reference.kind) {
    case 'purchaseStygianWellOffer':
      return {
        kind: 'SetStygianWellPurchase',
        occurrence,
        generationKey: reference.generationKey,
        purchased: false,
      };
    case 'purchaseHermesShrineOffer':
      return {
        kind: 'SetHermesShrinePurchase',
        occurrence,
        generationKey: reference.generationKey,
        purchased: false,
      };
    case 'rushHermesShrineOffer':
      return {
        kind: 'SetHermesShrineRush',
        occurrence,
        generationKey: reference.generationKey,
        rushed: false,
      };
    case 'interactShopOffer':
      return {
        kind: 'ReplaceShopPurchaseParticipation',
        offer: createShopOfferAddress(biome, occurrence.occurrenceId, reference.offerKey),
        purchased: false,
      };
    case 'interactInfernalContractPedestal':
      return {
        kind: 'SetInfernalContractPedestalCollected',
        pedestal: createInfernalContractPedestalAddress(biome, occurrence.occurrenceId),
        collected: false,
      };
    default:
      return {
        kind: 'RemoveRoomAction',
        action: createRoomActionAddress(biome, occurrence.occurrenceId, roomActionKey(reference)),
      };
  }
}

describe('live purchase quote', () => {
  it('quotes a purchase taken back out at its gap as the ledger priced it there', () => {
    const projects: readonly (() => ProjectDocument)[] = [
      loadUnderworldFStygianWellCheckpoint,
      loadUnderworldWorldShopTravelDealCheckpoint,
      loadUnderworldTwistScyllaCheckpoint,
      () => underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
      surfaceShrineTravelDealProject,
      surfaceShrineDeliveriesProject,
    ];
    const covered = new Set<string>();
    for (const load of projects) {
      const project = load();
      const assembly = simulateProjectAssembly(catalog, project);
      const gold = goldLedgerForProjectEvaluationAssembly(catalog, assembly);
      for (const plan of project.route.biomes) {
        const biome = createBiomeAddress(project.route.routeKey, plan.biomeKey);
        for (const occurrence of plan.topology?.occurrences ?? []) {
          const owner = createOccurrenceAddress(biome, occurrence.occurrenceId);
          const room = authoredRoom(assembly, owner);
          const order = occurrence.roomActions?.order ?? [];
          order.forEach((reference, index) => {
            if (!PURCHASE_KINDS.has(reference.kind)) return;
            const key = roomActionKey(reference);
            const row = room?.roomActionRoster.rows.find((candidate) => candidate.key === key);
            const placed = row === undefined ? undefined : gold.purchaseAt(row.owner);
            if (placed?.availability !== 'available') return;
            // Later rows that waited on the purchase stay, and may stop the walk.
            const removed = simulateProjectAssembly(
              catalog,
              applyProjectCommand(project, catalog, takeOut(owner, reference)),
            );
            const stopped =
              liveRoomForProjectEvaluationAssembly(catalog, removed, owner)?.blocked !== undefined;
            const { price, balanceBefore, affordableProbability } = placed.purchase;
            expect({
              key,
              quote: livePurchaseQuoteForProjectEvaluationAssembly(
                catalog,
                removed,
                owner,
                index,
                reference,
              ),
            }).toEqual({
              key,
              quote: {
                price,
                balanceBefore,
                ...(affordableProbability === undefined ? {} : { affordableProbability }),
              },
            });
            const context = assembly.evaluation.route.biomes
              .flatMap((evaluated) =>
                'rewards' in evaluated ? evaluated.rewards.purchasePriceContexts : [],
              )
              .find(
                (publication) =>
                  publication.owner !== undefined &&
                  semanticAddressKey(publication.owner) === semanticAddressKey(row!.owner),
              )?.context;
            const venue = context?.venue;
            covered.add(
              [
                venue?.kind,
                venue?.kind === 'hermesShrine' ? venue.stage : '',
                context?.firstPaidPurchase === true && context.travelDealRarity !== undefined
                  ? 'travelDeal'
                  : '',
                venue?.kind === 'stygianWell' && venue.twistResultKey !== undefined ? 'twist' : '',
                stopped ? 'stopped' : '',
              ]
                .filter((part) => part !== '')
                .join(' '),
            );
          });
        }
      }
    }
    expect([...covered].sort()).toEqual([
      'free stopped',
      'hermesShrine order',
      'hermesShrine order travelDeal',
      'hermesShrine order travelDeal stopped',
      'hermesShrine rush stopped',
      'stygianWell',
      'stygianWell travelDeal',
      'stygianWell travelDeal stopped',
      'stygianWell twist',
      'worldShop',
      'worldShop travelDeal stopped',
    ]);
  });

  it('quotes a gap before the row a stopped walk walked as the state before that row', () => {
    const project = surfaceShrineTravelDealProject();
    const room = createOccurrenceAddress(n, shrineRoomId);
    const reference: RoomActionReference = {
      kind: 'purchaseHermesShrineOffer',
      generationKey: 'initial:first',
    };
    const placed = goldLedgerForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
    ).purchaseAt(createRoomActionAddress(n, shrineRoomId, roomActionKey(reference)));
    if (placed.availability !== 'available') throw new Error('the first order is unpriced');
    // Its Travel Deal refill stays, bought before any restock: the walk stops on it.
    const removed = simulateProjectAssembly(
      catalog,
      applyProjectCommand(project, catalog, {
        kind: 'SetHermesShrinePurchase',
        occurrence: room,
        generationKey: 'initial:first',
        purchased: false,
      }),
    );
    expect(liveRoomForProjectEvaluationAssembly(catalog, removed, room)?.blocked).toBeDefined();
    const { price, balanceBefore, affordableProbability } = placed.purchase;
    // Epic Travel Deal on the first paid purchase: 92, from the gold held before the refill.
    expect(price.mean).toBe(92);
    expect(
      livePurchaseQuoteForProjectEvaluationAssembly(catalog, removed, room, 2, reference),
    ).toEqual({ price, balanceBefore, affordableProbability });
  });

  it('quotes an earlier gap as the room first paid purchase, before the gold it would have spent', () => {
    const project = applyProjectCommand(loadUnderworldFStygianWellCheckpoint(), catalog, {
      kind: 'SetStygianWellPurchase',
      occurrence: wellRoom,
      generationKey: 'initial:secondRight',
      purchased: false,
    });
    const assembly = simulateProjectAssembly(catalog, project);
    const reference: RoomActionReference = {
      kind: 'purchaseStygianWellOffer',
      generationKey: 'initial:secondRight',
    };
    const live = liveRoomForProjectEvaluationAssembly(catalog, assembly, wellRoom);
    const offered = (gap: number) =>
      live?.gaps[gap]?.items.some((item) =>
        item.verbs.some(
          (verb) =>
            verb.reference !== undefined &&
            roomActionKey(verb.reference) === roomActionKey(reference),
        ),
      );
    expect([offered(2), offered(3)]).toEqual([true, true]);
    // Gap 2 precedes the Travel Deal purchase of the other slot (60 gold); gap 3 follows it.
    const [first, after] = [2, 3].map((gap) =>
      livePurchaseQuoteForProjectEvaluationAssembly(catalog, assembly, wellRoom, gap, reference),
    );
    // Epic Travel Deal: round(25 x 0.85) as the first paid purchase; full price after it.
    expect([first?.price.mean, after?.price.mean]).toEqual([21, 25]);
    if (
      first?.balanceBefore.availability !== 'available' ||
      after?.balanceBefore.availability !== 'available'
    )
      throw new Error('the Well gaps hold no balance');
    expect(first.balanceBefore.balance.mean - after.balanceBefore.balance.mean).toBeCloseTo(60, 9);
  });
});
