import { catalog } from '@run-planner/hades2-catalog';
import type {
  AuthoredTraitOffer,
  AuthoredTraitOfferTraits,
} from '@run-planner/engine/authored-project';
import {
  createTraitHistoryState,
  assessTraitOption,
  evaluateReachedTraitOffer,
  foldTraitHistoryEvents,
  recordReachedTraitOffer,
  type TraitHistoryState,
  type ResolvedTraitOfferSource,
  type TraitOfferEvent,
} from '@run-planner/engine/simulation';
import { describe, expect, it } from 'vitest';
import {
  assessInitialOfferSupport,
  initialOfferCoreOnlyKeys,
  initialOfferStartingOptions,
  reportedRowTraitKeys,
} from '../../../../src/simulation/traits/authoring/initial-composition';
import { traitOfferGenerationInput } from '../../../../src/simulation/traits/authoring/assessment';
import { createTestArcanaFearState } from '../../../support/arcana-fear';
import { traitFrontierState } from '../../../support/simulation-state';
import { trialDuoHistory, trialDuoScreen } from '../../../support/trial-duo';
import { normalizeAuthoredChaosTraitOffer } from '../../../../src/authored-project/traits/state';

function history(entries: readonly [string, string, string][]): TraitHistoryState {
  return foldTraitHistoryEvents(
    catalog,
    entries.map(([giverKey, traitKey, rarity], sequence) => ({
      kind: 'traitOffer',
      owner: { kind: 'project' },
      acquisitionRole: 'source',
      sequence,
      giverKey,
      options: [{ traitKey, rarity }] as TraitOfferEvent['options'],
      selectedOptionKey: 'option1',
      acquisitionPoint: 'roomRewardPickup',
    })),
  );
}

function offer(options: AuthoredTraitOfferTraits['options']): AuthoredTraitOfferTraits {
  return { kind: 'traits', giverKey: 'Apollo', options, selectedOptionKey: 'option1' };
}

const gold: AuthoredTraitOffer = { kind: 'fallbackGold', giverKey: 'Apollo' };
const fresh = createTraitHistoryState();

function supports(
  value: AuthoredTraitOffer,
  before = fresh,
  context: ResolvedTraitOfferSource = {},
  testCatalog = catalog,
  frontier: Parameters<typeof traitFrontierState>[1] = {},
): boolean {
  return assessInitialOfferSupport({
    ...traitOfferGenerationInput(
      testCatalog,
      value.giverKey,
      traitFrontierState(before, { catalog: testCatalog, ...frontier }),
      context,
    ),
    offer: value,
    explainFailure: false,
  }).legal;
}

/** Smaller declaration domains isolate generation stages, not a copied oracle. */
function apolloPool(keys: readonly string[], priority: readonly string[] = []) {
  const giver = {
    ...catalog.traitGivers.byKey.Apollo!,
    traitKeys: keys,
    priorityTraitKeys: priority,
  };
  return {
    ...catalog,
    traitGivers: {
      ...catalog.traitGivers,
      byKey: { ...catalog.traitGivers.byKey, Apollo: giver },
      values: catalog.traitGivers.values.map((entry) => (entry.key === 'Apollo' ? giver : entry)),
    },
  };
}

/** The Trial Duo history holding Ordinary, acquired through its own Chaos screen. */
function trialDuoHistoryUnderOrdinary(): TraitHistoryState {
  const before = trialDuoHistory();
  const curse = catalog.chaos.curses.byKey.ChaosCommonCurse!;
  const blessing = catalog.chaos.blessings.byKey.ChaosWeaponBlessing!;
  const chaos = normalizeAuthoredChaosTraitOffer(catalog, {
    kind: 'chaos',
    giverKey: 'Chaos',
    curseOptions: [0, 1, 2].map(() => ({
      curseKey: curse.key,
      requirementCount: curse.duration.maximum,
    })) as never,
    selectedOptionKey: 'option1',
    selectedCurseValues: Object.fromEntries(curse.operands.map((o) => [o.key, o.minimum])),
    blessingKey: blessing.key,
    rarity: 'Common',
    blessingValues: Object.fromEntries(
      blessing.operands.map((o) => [o.key, o.byRarity?.Common?.minimum ?? o.minimum]),
    ),
  });
  return foldTraitHistoryEvents(catalog, [
    ...before.events,
    Object.freeze({
      kind: 'chaosPair' as const,
      owner: { kind: 'project' as const },
      acquisitionRole: 'self',
      sequence: 13,
      acquisitionPoint: 'reward',
      acquisitionIdentity: 'seed:ordinary',
      offer: chaos,
    }),
  ]);
}

describe('native initial offer construction', () => {
  it('loses the Trial spawn build’s Duo zero on a reroll Ordinary forces Common', () => {
    // A reroll passes the previous chances but never BlockRarities, and a forced
    // build empties the table (UpgradeChoiceLogic.lua:707-715; TraitLogic.lua:1765-1785):
    // only the spawn build's screen can rescue the exempt Duo.
    const spawn = { devotionRoom: true, blockRarities: ['Duo'] } as const;
    const before = trialDuoHistoryUnderOrdinary();
    // Ordinary leaves Perfect the last Common row; the Special exchange is a rescue.
    const rows = trialDuoScreen.options;
    const trial = trialDuoScreen;
    const evaluate = (value: AuthoredTraitOfferTraits) =>
      evaluateReachedTraitOffer(
        catalog,
        { kind: 'project' },
        'source',
        value,
        traitFrontierState(before, { arcanaFear: createTestArcanaFearState() }),
        spawn,
        14,
      );
    expect(evaluate(trial).generation?.legal).toBe(true);
    const rerolled = { ...trial, rerolledScreens: [{ options: rows }] };
    const reached = evaluate(rerolled);
    expect(reached.rerolledScreens?.[0]?.generation?.legal).toBe(true);
    expect(reached.generation?.legal).toBe(false);
  });

  it('reaches the Trial Duo rescue through valid acquired screens', () => {
    // A Trial god's spawn build blocks Duo (build audit, Room rewards and Trial gods).
    const spawn = { devotionRoom: true, blockRarities: ['Duo'] } as const;
    const owner = { kind: 'project' } as const;
    const before = trialDuoHistory();
    expect(before.events).toHaveLength(13);
    expect(before.elementCounts).toMatchObject({ Fire: 7, Air: 5 });
    const value = offer([
      { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
      { traitKey: 'ApolloSpecialBoon', rarity: 'Heroic' },
      { traitKey: 'ApolloSecondStageCastBoon', rarity: 'Duo' },
    ]);
    const trial = { ...value, selectedOptionKey: 'option3' as const };
    const reached = evaluateReachedTraitOffer(
      catalog,
      owner,
      'source',
      trial,
      traitFrontierState(before, { arcanaFear: createTestArcanaFearState() }),
      spawn,
      13,
    );
    expect(reached.generation?.legal).toBe(true);
    const acquired = recordReachedTraitOffer(catalog, reached, 13, 'roomRewardPickup');
    expect(acquired.history.equippedTraits.ApolloSecondStageCastBoon?.rarity).toBe('Duo');
    const short = offer([value.options[0], value.options[1]!]);
    expect(
      evaluateReachedTraitOffer(
        catalog,
        owner,
        'source',
        short,
        traitFrontierState(before, { arcanaFear: createTestArcanaFearState() }),
        spawn,
        13,
      ).generation?.legal,
    ).toBe(false);
    // This compares the final frontier's effective guard, not an alternate
    // Denial-active history with the same unbanned earlier screens.
    const denial = createTestArcanaFearState({ BanUnpickedBoonsShrineUpgrade: 1 });
    expect(
      evaluateReachedTraitOffer(
        catalog,
        owner,
        'source',
        trial,
        traitFrontierState(before, { arcanaFear: denial }),
        spawn,
        13,
      ).generation?.legal,
    ).toBe(false);
    expect(
      evaluateReachedTraitOffer(
        catalog,
        owner,
        'source',
        short,
        traitFrontierState(before, { arcanaFear: denial }),
        spawn,
        13,
      ).generation?.legal,
    ).toBe(true);
    // A rebuild passes no BlockRarities: the exempt Duo rolls at its own chance,
    // with Denial too, and no longer needs the rescue to fill the screen.
    const rebuilt = { devotionRoom: true } as const;
    for (const arcanaFear of [createTestArcanaFearState(), denial])
      expect(
        evaluateReachedTraitOffer(
          catalog,
          owner,
          'source',
          trial,
          traitFrontierState(before, { arcanaFear }),
          rebuilt,
          13,
        ).generation?.legal,
      ).toBe(true);

    const hera: AuthoredTraitOfferTraits = {
      kind: 'traits',
      giverKey: 'Hera',
      selectedOptionKey: 'option1',
      options: [
        { traitKey: 'HeraManaBoon', rarity: 'Rare' },
        { traitKey: 'DamageShareRetaliateBoon', rarity: 'Common' },
        { traitKey: 'SpawnCastDamageBoon', rarity: 'Common' },
      ],
    };
    const withHera = recordReachedTraitOffer(
      catalog,
      evaluateReachedTraitOffer(catalog, owner, 'source', hera, traitFrontierState(before), {}, 13),
      13,
      'roomRewardPickup',
    );
    expect(withHera.event).toBeDefined();
    expect(withHera.history.equippedTraits.ApolloManaBoon).toBeUndefined();
    expect(
      assessTraitOption(
        catalog,
        'RaiseDeadBoon',
        traitFrontierState(withHera.history),
        { resolvedProviderKey: 'Apollo' },
        'Duo',
      ).legal,
    ).toBe(true);
    expect(
      assessTraitOption(
        catalog,
        'RaiseDeadBoon',
        traitFrontierState(withHera.history),
        { resolvedProviderKey: 'Apollo', devotionRoom: true },
        'Duo',
      ).legal,
    ).toBe(false);
  });

  it('seeds three vacant cores, including Attack or Special when available', () => {
    expect(
      supports(
        offer([
          { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
          { traitKey: 'ApolloCastBoon', rarity: 'Rare' },
          { traitKey: 'ApolloManaBoon', rarity: 'Epic' },
        ]),
      ),
    ).toBe(true);
    expect(
      supports(
        offer([
          { traitKey: 'ApolloCastBoon', rarity: 'Common' },
          { traitKey: 'ApolloSprintBoon', rarity: 'Common' },
          { traitKey: 'ApolloManaBoon', rarity: 'Common' },
        ]),
      ),
    ).toBe(false);
    expect(
      supports(
        offer([
          { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
          { traitKey: 'ApolloCastBoon', rarity: 'Common' },
        ]),
      ),
    ).toBe(false);
  });

  it('holds only vacant cores in a fresh offer until a core is held', () => {
    expect(initialOfferCoreOnlyKeys(catalog, 'Zeus', createTraitHistoryState())).toEqual([
      'ZeusWeaponBoon',
      'ZeusSpecialBoon',
      'ZeusCastBoon',
      'ZeusSprintBoon',
      'ZeusManaBoon',
    ]);
    expect(
      initialOfferCoreOnlyKeys(
        catalog,
        'Zeus',
        history([['Apollo', 'ApolloWeaponBoon', 'Common']]),
      ),
    ).toBeUndefined();
  });

  it('requires one vacant core later, without requiring Attack or Special', () => {
    const before = history([['Zeus', 'ZeusWeaponBoon', 'Common']]);
    const value = offer([
      { traitKey: 'ApolloCastBoon', rarity: 'Common' },
      { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
      { traitKey: 'DoubleStrikeChanceBoon', rarity: 'Common' },
    ]);
    expect(supports(value, before)).toBe(true);
    expect(
      supports(
        offer([
          { traitKey: 'ApolloRetaliateBoon', rarity: 'Common' },
          ...value.options.slice(1),
        ] as unknown as AuthoredTraitOfferTraits['options']),
        before,
      ),
    ).toBe(false);
    // A banned provider priority no longer establishes the occupied marker.
    expect(supports(value, { ...before, bannedTraitKeys: ['ApolloWeaponBoon'] })).toBe(false);
  });

  it('uses a successful replacement instead of an additional core seed', () => {
    const before = history([['Zeus', 'ZeusWeaponBoon', 'Common']]);
    expect(
      supports(
        offer([
          { traitKey: 'ApolloWeaponBoon', rarity: 'Rare' },
          { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
          { traitKey: 'DoubleStrikeChanceBoon', rarity: 'Common' },
        ]),
        before,
        {},
        catalog,
        { stygianWell: { hymnUses: 1 } },
      ),
    ).toBe(true);
  });

  it('fills mandatory replacement vacancies from the full domain in any order', () => {
    const keys = ['ApolloWeaponBoon', 'ApolloSpecialBoon', 'ApolloCastBoon'];
    const testCatalog = apolloPool(keys, keys);
    const before = history([
      ['Zeus', 'ZeusWeaponBoon', 'Common'],
      ['Zeus', 'ZeusSpecialBoon', 'Rare'],
      ['Zeus', 'ZeusCastBoon', 'Epic'],
    ]);
    const context = { freshRarityOverride: 'Common' as const, replacementRollChance: 0 };
    const value = offer([
      { traitKey: 'ApolloCastBoon', rarity: 'Heroic' },
      { traitKey: 'ApolloWeaponBoon', rarity: 'Rare' },
      { traitKey: 'ApolloSpecialBoon', rarity: 'Epic' },
    ]);
    expect(supports(value, before, context, testCatalog)).toBe(true);
    expect(supports(offer([value.options[0]!]), before, context, testCatalog)).toBe(false);
    expect(supports(gold, before, context, testCatalog)).toBe(false);
  });

  it('uses present-zero final rescue, but not absent entries or active Denial', () => {
    const before = history([
      ['Apollo', 'ApolloWeaponBoon', 'Common'],
      ['Apollo', 'ApolloCastBoon', 'Common'],
      ['Apollo', 'DoubleStrikeChanceBoon', 'Common'],
    ]);
    const testCatalog = apolloPool(['DoubleExManaBoon']);
    const context: ResolvedTraitOfferSource = {
      boonRarityFacts: {
        providerBase: { Rare: 0, Epic: 0, Heroic: 0, Duo: 0, Legendary: 0 },
        rollOrder: catalog.boonRarityRollOrder,
        contributions: [],
      },
    };
    const value = offer([{ traitKey: 'DoubleExManaBoon', rarity: 'Legendary' }]);
    expect(supports(value, before, context, testCatalog)).toBe(true);
    expect(supports(gold, before, context, testCatalog)).toBe(false);
    expect(
      supports(gold, before, { ...context, finalRarityRescueDisabled: true }, testCatalog),
    ).toBe(true);
    expect(
      supports(value, before, { ...context, finalRarityRescueDisabled: true }, testCatalog),
    ).toBe(false);
    expect(supports(gold, before, { freshRarityOverride: 'Common' }, testCatalog)).toBe(true);
  });

  it('preserves failed draw attempts and repeated final rescue in native rarity order', () => {
    const before = history([
      ['Apollo', 'ApolloWeaponBoon', 'Common'],
      ['Apollo', 'ApolloCastBoon', 'Common'],
      ['Apollo', 'DoubleStrikeChanceBoon', 'Common'],
      ['Apollo', 'ApolloExCastBoon', 'Common'],
      ['Zeus', 'ZeusSpecialBoon', 'Common'],
    ]);
    const testCatalog = apolloPool(['DoubleExManaBoon', 'ApolloSecondStageCastBoon']);
    const value = offer([
      { traitKey: 'ApolloSecondStageCastBoon', rarity: 'Duo' },
      { traitKey: 'DoubleExManaBoon', rarity: 'Legendary' },
    ]);
    const context: ResolvedTraitOfferSource = {
      boonRarityFacts: {
        providerBase: { Rare: 0, Epic: 0, Heroic: 0, Duo: 0.12, Legendary: 0.1 },
        rollOrder: catalog.boonRarityRollOrder,
        contributions: [],
      },
    };
    expect(supports(value, before, context, testCatalog)).toBe(true);
    expect(supports(offer([value.options[0]!]), before, context, testCatalog)).toBe(false);
    expect(
      supports(
        offer([value.options[0]!]),
        before,
        { ...context, finalRarityRescueDisabled: true },
        testCatalog,
      ),
    ).toBe(true);
    expect(
      supports(gold, before, { ...context, finalRarityRescueDisabled: true }, testCatalog),
    ).toBe(true);
    expect(
      initialOfferStartingOptions(
        traitOfferGenerationInput(testCatalog, 'Apollo', traitFrontierState(before), {
          boonRarityFacts: {
            ...context.boonRarityFacts!,
            providerBase: {
              Rare: 0,
              Epic: 0,
              Heroic: 0,
              Duo: 0,
              Legendary: 0,
            },
          },
        }),
      ),
    ).toEqual([
      { traitKey: 'DoubleExManaBoon', rarity: 'Legendary' },
      { traitKey: 'ApolloSecondStageCastBoon', rarity: 'Duo' },
    ]);
  });

  it('admits the source-probed linked seed under guaranteed Duo pressure', () => {
    const before = history([
      ['Apollo', 'ApolloWeaponBoon', 'Common'],
      ['Apollo', 'ApolloCastBoon', 'Common'],
      ['Poseidon', 'PoseidonSprintBoon', 'Common'],
      ['Hera', 'HeraManaBoon', 'Common'],
    ]);
    const value = offer([
      { traitKey: 'ApolloSpecialBoon', rarity: 'Epic' },
      { traitKey: 'BlindChanceBoon', rarity: 'Epic' },
      { traitKey: 'PoseidonSplashSprintBoon', rarity: 'Duo' },
    ]);
    const context: ResolvedTraitOfferSource = {
      boonRarityFacts: {
        providerBase: catalog.boonRarityBases.olympian,
        rollOrder: catalog.boonRarityRollOrder,
        contributions: [
          { additive: { Duo: 0.12 } },
          ...Array.from({ length: 8 }, () => ({
            additive: { Rare: 1, Epic: 0.25, Duo: 0.1, Legendary: 0.1 },
          })),
        ],
      },
    };
    expect(supports(value, before, context)).toBe(true);
    expect(
      supports(
        offer([value.options[0]!, value.options[2]!, { traitKey: 'RaiseDeadBoon', rarity: 'Duo' }]),
        before,
        context,
      ),
    ).toBe(true);
    const input = traitOfferGenerationInput(catalog, 'Apollo', traitFrontierState(before), context);
    const { linkedPriorityChance: _linkedPriorityChance, ...declaration } =
      catalog.traits.byKey.BlindChanceBoon!;
    void _linkedPriorityChance;
    const noPriorityCatalog = {
      ...catalog,
      traits: {
        ...catalog.traits,
        byKey: {
          ...catalog.traits.byKey,
          BlindChanceBoon: declaration,
        },
      },
    };
    expect(
      assessInitialOfferSupport({
        ...input,
        catalog: noPriorityCatalog,
        offer: value,
        explainFailure: false,
      }).legal,
    ).toBe(false);
    // Below guaranteed pressure the same linked identity can enter normal fill.
    expect(supports(value, before, {}, noPriorityCatalog)).toBe(true);
    expect(
      supports(offer([value.options[2]!, value.options[0]!, value.options[1]!]), before, context),
    ).toBe(true);
  });
});

describe('why the game cannot show a screen', () => {
  function cause(
    value: AuthoredTraitOffer,
    before = fresh,
    context: ResolvedTraitOfferSource = {},
    testCatalog = catalog,
  ) {
    return assessInitialOfferSupport({
      ...traitOfferGenerationInput(
        testCatalog,
        value.giverKey,
        traitFrontierState(before, { catalog: testCatalog }),
        context,
      ),
      offer: value,
      explainFailure: true,
    }).findings;
  }
  const screen = (
    giverKey: string,
    options: readonly (readonly [string, string])[],
  ): AuthoredTraitOfferTraits => ({
    kind: 'traits',
    giverKey,
    options: options.map(([traitKey, rarity]) => ({
      traitKey,
      rarity,
    })) as unknown as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: 'option1',
  });
  const rarityFacts = (providerBase: Record<string, number>): ResolvedTraitOfferSource =>
    ({
      boonRarityFacts: {
        providerBase: { Rare: 0, Epic: 0, Heroic: 0, Duo: 0, Legendary: 0, ...providerBase },
        rollOrder: ['Common', 'Rare', 'Epic', 'Duo', 'Legendary'],
        contributions: [],
      },
    }) as ResolvedTraitOfferSource;
  // Natural Selection and Beach Ball are both offered by Poseidon here.
  const twoDuos = history([
    ['Poseidon', 'PoseidonWeaponBoon', 'Common'],
    ['Poseidon', 'PoseidonSprintBoon', 'Common'],
    ['Poseidon', 'DoubleRewardBoon', 'Common'],
    ['Demeter', 'DemeterSpecialBoon', 'Common'],
    ['Apollo', 'ApolloCastBoon', 'Common'],
  ]);
  const twoDuoScreen = screen('Poseidon', [
    ['GoodStuffBoon', 'Duo'],
    ['RoomRewardBonusBoon', 'Common'],
    ['PoseidonSplashSprintBoon', 'Duo'],
  ]);

  it('names a Common row that a guaranteed Rare supersedes', () => {
    const rareGuaranteed = rarityFacts({ Rare: 1.1, Epic: 0.05, Duo: 0.12, Legendary: 0.1 });
    expect(cause(twoDuoScreen, twoDuos, rareGuaranteed)).toEqual([
      {
        code: 'traitOfferGenerationUnavailable',
        reason: 'rarityUnavailable',
        traitKey: 'RoomRewardBonusBoon',
        optionKey: 'option2',
        rarity: 'Common',
        rarityCause: 'guaranteed',
        requiredRarity: 'Rare',
        requiredChance: 1.1,
      },
    ]);
    // Without the guarantee the same two Duos still need a vacant core.
    expect(cause(twoDuoScreen, twoDuos, rarityFacts({ Rare: 0.1, Duo: 0.12 }))).toEqual([
      {
        code: 'traitOfferGenerationUnavailable',
        reason: 'coreTraitsFirst',
        traitKeys: ['PoseidonSpecialBoon', 'PoseidonCastBoon', 'PoseidonManaBoon'],
      },
    ]);
  });

  it('names a repeated row before any generation rule', () => {
    expect(
      cause(
        screen('Apollo', [
          ['ApolloWeaponBoon', 'Common'],
          ['ApolloSpecialBoon', 'Common'],
          ['ApolloWeaponBoon', 'Common'],
        ]),
      ),
    ).toEqual([
      {
        code: 'traitOfferGenerationUnavailable',
        reason: 'duplicateTrait',
        traitKey: 'ApolloWeaponBoon',
        optionKeys: ['option1', 'option3'],
      },
    ]);
  });

  it('names a row whose trait this god cannot offer now', () => {
    expect(
      cause(
        screen('Apollo', [
          ['ApolloWeaponBoon', 'Common'],
          ['ZeusWeaponBoon', 'Common'],
          ['ApolloCastBoon', 'Common'],
        ]),
      ),
    ).toEqual([
      {
        code: 'traitOfferGenerationUnavailable',
        reason: 'traitUnavailable',
        traitKey: 'ZeusWeaponBoon',
        optionKey: 'option2',
      },
    ]);
  });

  it('names each rarity rule with the row it blocks', () => {
    const cores = (first: string) =>
      screen('Apollo', [
        ['ApolloWeaponBoon', first],
        ['ApolloSpecialBoon', 'Common'],
        ['ApolloCastBoon', 'Common'],
      ]);
    const rarityCause = (
      value: AuthoredTraitOffer,
      ...rest: [TraitHistoryState?, ResolvedTraitOfferSource?]
    ) =>
      cause(value, ...rest).map((finding) =>
        'rarityCause' in finding
          ? [finding.traitKey, finding.rarityCause, finding.requiredRarity]
          : finding,
      );
    expect(rarityCause(cores('Duo'))).toEqual([['ApolloWeaponBoon', 'notInTrait', undefined]]);
    expect(rarityCause(cores('Rare'), fresh, { freshRarityOverride: 'Common' })).toEqual([
      ['ApolloWeaponBoon', 'forcedCommon', undefined],
    ]);
    // Present-zero Duo can still be rescued unless Denial turns rescue off.
    expect(
      rarityCause(twoDuoScreen, twoDuos, {
        ...rarityFacts({ Rare: 0.1, Duo: 0.12 }),
        devotionRoom: true,
        blockRarities: ['Duo'],
        finalRarityRescueDisabled: true,
      }),
    ).toEqual([['GoodStuffBoon', 'devotion', undefined]]);
    // An exchange keeps the promoted rarity of the boon it replaces.
    const exchanged = history([['Poseidon', 'PoseidonWeaponBoon', 'Common']]);
    expect(rarityCause(cores('Common'), exchanged)).toEqual([
      ['ApolloWeaponBoon', 'replacement', 'Rare'],
    ]);
  });

  it('names a short screen and a trait that would still fill it', () => {
    const coresHeld = history([
      ['Apollo', 'ApolloWeaponBoon', 'Common'],
      ['Apollo', 'ApolloSpecialBoon', 'Common'],
      ['Apollo', 'ApolloCastBoon', 'Common'],
      ['Apollo', 'ApolloSprintBoon', 'Common'],
      ['Apollo', 'ApolloManaBoon', 'Common'],
    ]);
    const [finding] = cause(screen('Apollo', [['ApolloRetaliateBoon', 'Common']]), coresHeld);
    expect(finding).toMatchObject({ reason: 'screenSize', traitKey: expect.any(String) });
    expect(finding).not.toMatchObject({ traitKey: 'ApolloRetaliateBoon' });
  });

  it('names two rows that never appear together, or no single rule', () => {
    const exchanges = history([
      ['Poseidon', 'PoseidonWeaponBoon', 'Common'],
      ['Demeter', 'DemeterSpecialBoon', 'Common'],
    ]);
    expect(
      cause(
        screen('Apollo', [
          ['ApolloSpecialBoon', 'Rare'],
          ['PerfectDamageBonusBoon', 'Epic'],
          ['ApolloWeaponBoon', 'Rare'],
        ]),
        exchanges,
      ),
    ).toEqual([
      {
        code: 'traitOfferGenerationUnavailable',
        reason: 'pairConflict',
        traitKeys: ['ApolloSpecialBoon', 'ApolloWeaponBoon'],
        optionKeys: ['option1', 'option3'],
      },
    ]);
    const duoGuaranteed = rarityFacts({ Rare: 0.2, Epic: 0.1, Duo: 1 });
    expect(
      cause(
        screen('Poseidon', [
          ['PoseidonCastBoon', 'Rare'],
          ['PoseidonManaBoon', 'Epic'],
          ['PoseidonExCastBoon', 'Epic'],
        ]),
        history([
          ['Poseidon', 'PoseidonWeaponBoon', 'Common'],
          ['Zeus', 'ZeusCastBoon', 'Common'],
          ['Apollo', 'ApolloSprintBoon', 'Common'],
        ]),
        duoGuaranteed,
      ),
    ).toEqual([{ code: 'traitOfferGenerationUnavailable', reason: 'generic' }]);
  });

  it('names a conflicting exchange pair of another god at later positions', () => {
    expect(
      cause(
        screen('Zeus', [
          ['ZeusSpecialBoon', 'Common'],
          ['ZeusWeaponBoon', 'Rare'],
          ['ZeusCastBoon', 'Rare'],
        ]),
        history([
          ['Poseidon', 'PoseidonWeaponBoon', 'Common'],
          ['Apollo', 'ApolloCastBoon', 'Common'],
        ]),
      ),
    ).toEqual([
      {
        code: 'traitOfferGenerationUnavailable',
        reason: 'pairConflict',
        traitKeys: ['ZeusWeaponBoon', 'ZeusCastBoon'],
        optionKeys: ['option2', 'option3'],
      },
    ]);
  });

  it('never names a cause through a row its own finding already reports', () => {
    expect(
      reportedRowTraitKeys(
        [{ traitKey: 'A' }, { traitKey: 'B' }, { traitKey: 'C' }],
        [{ legal: true }, { legal: false }, { legal: false }],
      ),
    ).toEqual(new Set(['B', 'C']));
    expect(reportedRowTraitKeys([{ traitKey: 'A' }], [])).toEqual(new Set());

    const exchanges = history([
      ['Poseidon', 'PoseidonWeaponBoon', 'Common'],
      ['Demeter', 'DemeterSpecialBoon', 'Common'],
    ]);
    const conflicting = screen('Apollo', [
      ['ApolloSpecialBoon', 'Rare'],
      ['PerfectDamageBonusBoon', 'Epic'],
      ['ApolloWeaponBoon', 'Rare'],
    ]);
    const support = (reported: readonly string[]) =>
      assessInitialOfferSupport({
        ...traitOfferGenerationInput(catalog, 'Apollo', traitFrontierState(exchanges, {}), {}),
        offer: conflicting,
        explainFailure: true,
        reportedTraitKeys: new Set(reported),
      });
    expect(support([]).findings).toEqual([expect.objectContaining({ reason: 'pairConflict' })]);
    // Either row of the conflicting pair, once reported, leaves the screen unshowable unnamed.
    for (const reported of ['ApolloSpecialBoon', 'ApolloWeaponBoon'])
      expect(support([reported])).toEqual({ applies: true, legal: false, findings: [] });
  });
});
