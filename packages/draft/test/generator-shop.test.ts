import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  type ProjectDocument,
  authoredShopOffer,
  createBiomeAddress,
  createShopOfferAddress,
  semanticAddressKey,
  type DraftSpending,
} from '@run-planner/engine/authored-project';
import { draftProject, type DraftSpec } from '../src';
import {
  goldLedgerForProjectEvaluationAssembly,
  simulateProjectAssembly,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { DEFAULT_DRAFT_BUDGET } from '../src/generator';
import { latestRunState } from '../src/report';
import { draftBasketTraitKeys } from '../src/spec';
import { DRAFT_AFFORDABLE_FLOOR, DRAFT_SPENDING_STYLES, draftFillerKind } from '../src/steering';
import { startDraftWalk } from './support/draft-walk';
import { DRAFT_CORPUS_SPEC_COUNT, draftCorpusEntry } from './draft-corpus/corpus';
import { draftBasket } from './support/draft-basket';
import {
  loadout,
  underworld,
  dream,
  FILLER_SEED,
  TAKE_BACK_SEED,
  UNRANKED_FILLER_SEED,
  planned,
} from './support/generator-specs';

describe('draftProject', () => {
  describe('Shop purchases', () => {
    /** Each Shop purchase as biome, reward type and the trait its boon offer selected. */
    const shopBuys = (project: ProjectDocument): string[] =>
      project.route.biomes.flatMap((biome) =>
        (biome.topology?.occurrences ?? []).flatMap((occurrence) =>
          (occurrence.roomActions?.order ?? []).flatMap((action) => {
            if (action.kind !== 'interactShopOffer') return [];
            const reward = authoredShopOffer(occurrence, action.offerKey)?.reward;
            const traits = Object.values(reward?.traitOffersByAcquisitionRole ?? {}).flatMap(
              (offer) =>
                offer?.kind === 'traits'
                  ? [
                      offer.options[
                        ['option1', 'option2', 'option3'].indexOf(offer.selectedOptionKey)
                      ]!.traitKey,
                    ]
                  : [],
            );
            return [`${biome.biomeKey}:${reward?.offer.rewardType}:${traits.join('/')}`];
          }),
        ),
      );
    /** The Shop rooms each walked biome entered. */
    const shopRooms = (assembly: ProjectEvaluationAssembly): string[] =>
      assembly.evaluation.route.biomes.flatMap((biome) =>
        'history' in biome
          ? biome.history.ledgers.roomAppearances
              .filter(
                (entry) =>
                  entry.origin.biomeKey === biome.biomeKey &&
                  catalog.rooms.byKey[entry.gameName]?.kind === 'Shop',
              )
              .map((entry) => entry.gameName)
          : [],
      );

    it("buys the boon of a god whose next basket trait it can take, keeping each god's order", () => {
      const zeus = ['ZeusWeaponBoon', 'ZeusCastBoon', 'DoubleBoltBoon', 'FocusLightningBoon'];
      const spec: DraftSpec = {
        loadout,
        world: {
          godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
          storyNpcByBiome: {},
          fieldNpcsByBiome: {},
        },
        basketByGiver: draftBasket([
          'ZeusWeaponBoon',
          'ApolloSpecialBoon',
          'ZeusCastBoon',
          'HestiaSprintBoon',
          'AphroditeManaBoon',
          'DoubleBoltBoon',
          'FocusLightningBoon',
          'ApolloRetaliateBoon',
        ]),
        rackKeepsakeKeys: [null, null, null],
      };
      const result = draftProject(catalog, planned('Underworld', 2), spec, 3);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      // A trait taken from a bought god boon is a basket trait, in its god's order.
      const boughtTraits = shopBuys(result.project).flatMap((buy) => {
        const traits = buy.split(':')[2];
        return traits === undefined || traits === '' ? [] : traits.split('/');
      });
      expect(boughtTraits.length).toBeGreaterThan(0);
      for (const traitKey of boughtTraits) expect(draftBasketTraitKeys(spec)).toContain(traitKey);
      const held = Object.keys(
        latestRunState(simulateProjectAssembly(catalog, result.project))?.traits.equippedTraits ??
          {},
      );
      const zeusHeld = zeus.filter((key) => held.includes(key));
      expect(zeusHeld).toEqual(zeus.slice(0, zeusHeld.length));
    });

    /** Each Shop purchase's reward type and gold as the engine's ledger prices it, in plan order. */
    const shopOdds = (project: ProjectDocument) => {
      const ledger = goldLedgerForProjectEvaluationAssembly(
        catalog,
        simulateProjectAssembly(catalog, project),
      );
      return project.route.biomes.flatMap((biome) =>
        (biome.topology?.occurrences ?? []).flatMap((occurrence) =>
          (occurrence.roomActions?.order ?? []).flatMap((action) => {
            if (action.kind !== 'interactShopOffer') return [];
            const offer = createShopOfferAddress(
              createBiomeAddress(project.route.routeKey, biome.biomeKey),
              occurrence.occurrenceId,
              action.offerKey,
            );
            const priced = ledger.purchaseAt(offer);
            return [
              {
                offer,
                rewardType: authoredShopOffer(occurrence, action.offerKey)!.reward!.offer
                  .rewardType,
                odds:
                  priced.availability === 'available'
                    ? priced.purchase.affordableProbability
                    : undefined,
                spare:
                  priced.availability === 'available' &&
                  priced.purchase.balanceBefore.availability === 'available'
                    ? priced.purchase.balanceBefore.balance.mean - priced.purchase.price.mean
                    : undefined,
                spent: priced.availability === 'available' ? priced.purchase.price.mean : 0,
              },
            ];
          }),
        ),
      );
    };
    const fillerSpec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
        storyNpcByBiome: {},
        fieldNpcsByBiome: {},
      },
      basketByGiver: draftBasket([
        'ZeusWeaponBoon',
        'ApolloCastBoon',
        'HermesWeaponBoon',
        'AphroditeSprintBoon',
        'HestiaManaBoon',
        'ZeusSpecialBoon',
        'ApolloSprintBoon',
      ]),
      rackKeepsakeKeys: [null, null, null],
      fillerPriority: [{ kind: 'pom' }, { kind: 'maxHealth' }, { kind: 'maxMagick' }],
    };
    /** A three-biome walk of the filler spec, so the commands it kept can be read. */
    const fillerWalk = (
      seed: number,
      spending?: DraftSpending,
      debt = 0,
      fillerPriority = fillerSpec.fillerPriority,
    ) => {
      const spec: DraftSpec = {
        ...fillerSpec,
        ...(fillerPriority === undefined ? {} : { fillerPriority }),
        ...(spending === undefined ? {} : { spending }),
        loadout: {
          ...loadout,
          fearRanks: { ...loadout.fearRanks, ShopPricesShrineUpgrade: debt },
        },
      };
      const walk = startDraftWalk(planned('Underworld', 3), spec, seed);
      for (const biomeIndex of [0, 1, 2])
        expect(walk.runBiome(biomeIndex, walk.steps + 600), walk.failure).toBe(true);
      return walk;
    };

    it('never buys filler under Careful', () => {
      for (const seed of [FILLER_SEED, TAKE_BACK_SEED])
        expect(
          shopOdds(fillerWalk(seed, 'careful').project).filter(
            (buy) => draftFillerKind(buy.rewardType) !== undefined,
          ),
        ).toEqual([]);
    });

    it('buys under Greedy an affordable filler kind the ranking leaves out, which Normal skips', () => {
      const pomOnly = [{ kind: 'pom' as const }];
      const unranked = (spending: DraftSpending) =>
        shopOdds(fillerWalk(UNRANKED_FILLER_SEED, spending, 0, pomOnly).project).filter((buy) => {
          const kind = draftFillerKind(buy.rewardType);
          return kind !== undefined && kind !== 'pom';
        });
      expect(unranked('normal')).toEqual([]);
      const greedy = unranked('greedy');
      expect(greedy.length).toBeGreaterThan(0);
      for (const buy of greedy) expect(clears(buy, 1, 'greedy')).toBe(true);
    });

    it('buys nothing when spending is none', () => {
      const spec: DraftSpec = {
        loadout,
        world: {
          godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
          storyNpcByBiome: {},
          fieldNpcsByBiome: {},
        },
        basketByGiver: draftBasket([
          'ZeusWeaponBoon',
          'ApolloCastBoon',
          'HermesWeaponBoon',
          'AphroditeSprintBoon',
          'HestiaManaBoon',
          'TimeStopLastStandBoon',
          'ZeusSpecialBoon',
        ]),
        rackKeepsakeKeys: [null, null, null],
        fillerPriority: [{ kind: 'pom' }, { kind: 'maxHealth' }],
      };
      const buys = (spending?: DraftSpending) => {
        const result = draftProject(
          catalog,
          planned('Underworld', 3),
          spending === undefined ? spec : { ...spec, spending },
          2,
        );
        if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
        return shopBuys(result.project);
      };
      expect(buys().length).toBeGreaterThan(0);
      expect(buys('none')).toEqual([]);
    });

    /** Whether a purchase's gold clears the floor and this share of a style's cushion. */
    const clears = (
      buy: { readonly odds: number | undefined; readonly spare: number | undefined },
      share: number,
      style: keyof typeof DRAFT_SPENDING_STYLES = 'normal',
    ) =>
      (buy.odds ?? 0) >= DRAFT_AFFORDABLE_FLOOR &&
      (buy.spare ?? -Infinity) >= DRAFT_SPENDING_STYLES[style].cushion * share;

    it('buys ranked filler only with the full cushion to spare', () => {
      const walk = fillerWalk(FILLER_SEED);
      const project = walk.project;
      const filler = shopOdds(project).filter(
        (buy) => draftFillerKind(buy.rewardType) !== undefined,
      );
      expect(filler.length).toBeGreaterThan(0);
      for (const buy of filler) {
        expect(['pom', 'maxHealth', 'maxMagick']).toContain(draftFillerKind(buy.rewardType));
        expect(clears(buy, 1)).toBe(true);
      }
      // Every ranked filler item left in a drafted Shop would break the floor or the cushion.
      let skipped = 0;
      for (const biome of project.route.biomes)
        for (const occurrence of biome.topology?.occurrences ?? []) {
          if (occurrence.state.kind !== 'shop' || occurrence.state.shop === undefined) continue;
          const bought = new Set(
            (occurrence.roomActions?.order ?? []).flatMap((action) =>
              action.kind === 'interactShopOffer' ? [action.offerKey] : [],
            ),
          );
          for (const offerKey of Object.keys(occurrence.state.shop.offers)) {
            const offer = authoredShopOffer(occurrence, offerKey)?.reward?.offer;
            const kind = offer === undefined ? undefined : draftFillerKind(offer.rewardType);
            if (bought.has(offerKey) || kind === undefined || kind === 'gold') continue;
            const address = createShopOfferAddress(
              createBiomeAddress(project.route.routeKey, biome.biomeKey),
              occurrence.occurrenceId,
              offerKey,
            );
            const withPurchase = applyProjectCommand(project, catalog, {
              kind: 'ReplaceShopPurchaseParticipation',
              offer: address,
              purchased: true,
            });
            const buy = shopOdds(withPurchase).find(
              (candidate) => semanticAddressKey(candidate.offer) === semanticAddressKey(address),
            )!;
            expect(clears(buy, 1)).toBe(false);
            skipped += 1;
          }
        }
      expect(skipped).toBeGreaterThan(0);
    });

    it('takes back earlier filler to afford a wanted item, leaving nothing of it behind', () => {
      const walk = fillerWalk(TAKE_BACK_SEED, 'greedy', 1);
      const commands = walk.appliedCommands;
      const at = commands.findIndex(
        (command) => command.kind === 'ReplaceShopPurchaseParticipation' && !command.purchased,
      );
      expect(at).toBeGreaterThan(0);
      // The wanted purchase is applied first, then the filler taken back for it.
      const [bought, takenBack] = [commands[at - 1]!, commands[at]!];
      if (
        bought.kind !== 'ReplaceShopPurchaseParticipation' ||
        takenBack.kind !== 'ReplaceShopPurchaseParticipation'
      )
        throw new Error('no take-back');
      const filler = takenBack.offer;
      const project = walk.project;
      expect(simulateProjectAssembly(catalog, project).evaluation.findings).toEqual([]);
      // The taken-back filler leaves no purchase, pickup or delivery behind.
      const shop = project.route.biomes
        .find((biome) => biome.biomeKey === filler.biomeKey)!
        .topology!.occurrences.find(
          (occurrence) => occurrence.occurrenceId === filler.occurrenceId,
        )!;
      expect(shop.acquisitionSites?.roomExit?.pickupEntries ?? {}).not.toHaveProperty(
        filler.offerKey,
      );
      expect(JSON.stringify(shop.roomActions)).not.toContain(`"${filler.offerKey}"`);
      const wanted = (plan: ProjectDocument) =>
        shopOdds(plan).find(
          (buy) => semanticAddressKey(buy.offer) === semanticAddressKey(bought.offer),
        )!;
      expect(draftFillerKind(wanted(project).rewardType)).toBeUndefined();
      expect(clears(wanted(project), 0.5, 'greedy')).toBe(true);
      // With the filler bought back, the wanted item's gold falls short.
      const both = applyProjectCommand(project, catalog, { ...takenBack, purchased: true });
      expect(clears(wanted(both), 0.5, 'greedy')).toBe(false);
    });

    it('buys a wanted item with half the cushion to spare, which filler would not take', () => {
      // A corpus seed whose drafted run buys a boon with less than the full cushion to spare.
      const entry = draftCorpusEntry(
        Array.from({ length: DRAFT_CORPUS_SPEC_COUNT }, (_, index) => index).find(
          (index) => draftCorpusEntry(index).name === 'F3 heavy',
        )!,
      );
      const result = draftProject(catalog, entry.base, entry.spec, 1);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      const near = shopOdds(result.project).filter(
        (buy) => draftFillerKind(buy.rewardType) === undefined && !clears(buy, 1),
      );
      expect(near.length).toBeGreaterThan(0);
      for (const buy of near) expect(clears(buy, 0.5)).toBe(true);
    });

    it("enters the planned biome's midshop when the player prefers midshops", () => {
      const spec: DraftSpec = {
        loadout,
        world: {
          godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
          storyNpcByBiome: {},
          fieldNpcsByBiome: {},
        },
        basketByGiver: draftBasket(['ZeusWeaponBoon', 'ApolloCastBoon']),
        rackKeepsakeKeys: [null, null, null],
        preferMidshops: true,
      };
      const walk = startDraftWalk(underworld.base, spec, 1);
      expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
      expect(shopRooms(walk.assembly)).toEqual(['F_Shop01']);
    });

    it('buys a Dream elemental boost of the element a waiting Infusion needs', () => {
      const { loadout: base } = dream.spec;
      const spec: DraftSpec = {
        loadout: { ...base, fearRanks: { ...base.fearRanks, BoonSkipShrineUpgrade: 1 } },
        world: {
          godKeys: ['Poseidon', 'Zeus', 'Apollo', 'Hestia'],
          storyNpcByBiome: {},
          fieldNpcsByBiome: {},
        },
        basketByGiver: draftBasket([
          'PoseidonManaBoon',
          'FocusLightningBoon',
          'DoubleRewardBoon',
          'ZeusSpecialBoon',
          'ElementalDamageFloorBoon',
          'ElementalRallyBoon',
          'ApolloCastBoon',
          'ElementalHealthBoon',
        ]),
        rackKeepsakeKeys: [null, null, null],
      };
      // A seed whose first Dream Shop stocks Air with the gold to buy it.
      const walk = startDraftWalk(dream.base, spec, 4);
      expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
      // Air for Zeus's waiting Infusion, from the first Dream Shop.
      expect(shopBuys(walk.project)).toContain('H:AirBoost:');
    });
  });
});
