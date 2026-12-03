import { isCombatBearingEncounterPhaseKind } from '@run-planner/engine/catalog-schema';
import type {
  CatalogCollection,
  EncounterDefinition,
  EncounterGate,
  EncounterOutcomeKind,
  EncounterPhaseKind,
  EncounterScript,
} from '@run-planner/engine/catalog-schema';

import type { RawEncounterDefinitionDeclaration } from '../../declarations/index';
import {
  createCollection,
  freezeUniqueStrings,
  requireNonEmpty,
  requirePositiveInteger,
} from '../common';
import { fail } from '../errors';
import { normalizeGoldFixedEstimate } from '../gold';
import { normalizeRequirement } from '../requirements';
import { normalizeEncounterGeneration, normalizeInfiniteRoster } from './generation';

const encounterPhaseKinds = new Set<EncounterPhaseKind>([
  'boss',
  'combat',
  'miniboss',
  'nonCombat',
  'story',
]);

const scriptFlags = ['waitReadyBeforeEnd'] as const;

function normalizeGate(raw: EncounterGate | undefined, path: string): EncounterGate {
  if (raw === undefined) return Object.freeze({ kind: 'none' });
  const receivedKind: unknown = (raw as { readonly kind?: unknown }).kind;
  switch (raw.kind) {
    case 'none':
    case 'wheelUse':
    case 'cageActivation':
      return Object.freeze({ kind: raw.kind });
    case 'useItemRole':
      if (!Array.isArray(raw.roles) || raw.roles.length === 0)
        fail(`${path}.roles`, 'must name at least one role');
      if (new Set(raw.roles).size !== raw.roles.length) fail(`${path}.roles`, 'must be unique');
      for (const [role, offset] of Object.entries(raw.spawnOffsets ?? {})) {
        if (!raw.roles.includes(role))
          fail(`${path}.spawnOffsets.${role}`, 'must name one of the gate roles');
        if (!Number.isFinite(offset.x) || !Number.isFinite(offset.y))
          fail(`${path}.spawnOffsets.${role}`, 'must be finite');
      }
      return Object.freeze({
        kind: raw.kind,
        roles: Object.freeze(
          raw.roles.map((role, index) => requireNonEmpty(role, `${path}.roles[${index}]`)),
        ),
        ...(raw.spawnOffsets === undefined
          ? {}
          : {
              spawnOffsets: Object.freeze(
                Object.fromEntries(
                  Object.entries(raw.spawnOffsets).map(([role, offset]) => [
                    role,
                    Object.freeze({ x: offset.x, y: offset.y }),
                  ]),
                ),
              ),
            }),
      });
    default:
      fail(`${path}.kind`, `unknown encounter gate ${String(receivedKind)}`);
  }
}

/**
 * The declared script, with the facts that follow from the encounter's other
 * declarations: the outcomes it hosts (Aetos waves, a Gorgon trigger it does
 * not block, a Nemesis bet or her random event), that her random event
 * ends when she is answered, which clears her required object and unlocks the
 * exits (EncounterData_Story.lua:1966, InteractLogic.lua:366-376, 605-611), and
 * that a Boss encounter without `SkipBossTraits` ends with the boss defeat
 * (RoomLogic.lua:984, 2815).
 */
function normalizeScript(raw: RawEncounterDefinitionDeclaration, path: string): EncounterScript {
  const script = raw.script ?? {};
  for (const flag of scriptFlags)
    if (script[flag] !== undefined && script[flag] !== true)
      fail(`${path}.${flag}`, 'must be true when declared');
  const hostsOutcome: EncounterOutcomeKind[] = [
    ...(raw.aetosWaves === undefined ? [] : (['aetosWave'] as const)),
    ...(raw.hostsGorgon === true && raw.blocksGorgon !== true ? (['gorgon'] as const) : []),
    ...(raw.goldBet === undefined ? [] : (['goldBet'] as const)),
    ...(raw.nemesisRandomEvent === undefined ? [] : (['nemesisRandomEvent'] as const)),
  ];
  const press = script.press;
  if (press !== undefined && (script.gate !== undefined || script.waitReadyBeforeEnd === true))
    fail(`${path}.press`, 'a press fight has no gate and no ready wait');
  return Object.freeze({
    beginTrigger: press === undefined ? 'automatic' : 'pressRow',
    endEffects: press === undefined ? 'run' : 'none',
    records: press?.records ?? true,
    generatedAt: press?.generatedAt ?? 'preparation',
    gate: normalizeGate(script.gate, `${path}.gate`),
    waitReadyBeforeEnd: script.waitReadyBeforeEnd === true,
    endsByInteraction: raw.nemesisRandomEvent !== undefined,
    endsWithBossDefeated: raw.kind === 'boss' && raw.skipBossTraits !== true,
    hostsOutcome: Object.freeze(hostsOutcome),
  });
}

/** A store's integer bounds are ordered and its ramp is a non-negative per-depth amount. */
function normalizeMoneyStore(
  raw: NonNullable<RawEncounterDefinitionDeclaration['moneyStore']>,
  path: string,
): NonNullable<EncounterDefinition['moneyStore']> {
  const capMin = requirePositiveInteger(raw.capMin, `${path}.capMin`);
  const capMax = requirePositiveInteger(raw.capMax, `${path}.capMax`);
  if (capMax < capMin) fail(path, 'must have capMin <= capMax');
  if (!Number.isFinite(raw.runDepthRamp) || raw.runDepthRamp < 0)
    fail(`${path}.runDepthRamp`, 'must be non-negative');
  if (raw.undrawn === true && (capMin !== capMax || raw.runDepthRamp !== 0))
    fail(path, 'an undrawn store is one fixed value without a ramp');
  return Object.freeze({
    capMin,
    capMax,
    runDepthRamp: raw.runDepthRamp,
    ...(raw.undrawn === true ? { undrawn: true as const } : {}),
  });
}

/** One boss-roster spawn: a named enemy and a positive count, possibly hatched. */
function normalizeBossSpawn(
  spawn: NonNullable<RawEncounterDefinitionDeclaration['bossRoster']>['waves'][number][number],
  path: string,
) {
  return Object.freeze({
    enemyKey: requireNonEmpty(spawn.enemyKey, `${path}.enemyKey`),
    count: requirePositiveInteger(spawn.count, `${path}.count`),
    ...(spawn.hatched === true ? { hatched: true as const } : {}),
  });
}

/**
 * A miniboss's or boss's own enemies: nonempty waves of positive counts, its
 * wipe enemy among the waves, and random picks only where no store caps them.
 */
function normalizeBossRoster(
  raw: RawEncounterDefinitionDeclaration,
  path: string,
): NonNullable<EncounterDefinition['bossRoster']> {
  const roster = raw.bossRoster!;
  if (raw.kind !== 'miniboss' && raw.kind !== 'boss')
    fail(path, 'belongs only to a miniboss or boss identity');
  if (roster.waves.length === 0) fail(`${path}.waves`, 'must list waves');
  const waves = roster.waves.map((wave, waveIndex) => {
    if (wave.length === 0) fail(`${path}.waves[${waveIndex}]`, 'must list spawns');
    return Object.freeze(
      wave.map((spawn, spawnIndex) =>
        normalizeBossSpawn(spawn, `${path}.waves[${waveIndex}][${spawnIndex}]`),
      ),
    );
  });
  const choices = (roster.choices ?? []).map((choice, choiceIndex) => {
    const choicePath = `${path}.choices[${choiceIndex}]`;
    if (choice.length === 0) fail(choicePath, 'must list options');
    return Object.freeze(
      choice.map((option, optionIndex) => {
        const optionPath = `${choicePath}[${optionIndex}]`;
        if (!(option.weight > 0)) fail(`${optionPath}.weight`, 'must be positive');
        if (option.spawns.length === 0) fail(`${optionPath}.spawns`, 'must list spawns');
        return Object.freeze({
          weight: option.weight,
          spawns: Object.freeze(
            option.spawns.map((spawn, spawnIndex) =>
              normalizeBossSpawn(spawn, `${optionPath}.spawns[${spawnIndex}]`),
            ),
          ),
        });
      }),
    );
  });
  const random =
    choices.length > 0 || waves.some((wave) => wave.some((spawn) => spawn.hatched === true));
  if (random && raw.moneyStore !== undefined)
    fail(path, 'random picks and hatched spawns only pay uncapped');
  const wipedBy = roster.wipedByEnemyKey;
  if (
    wipedBy !== undefined &&
    !waves.some((wave) => wave.some((spawn) => spawn.enemyKey === wipedBy))
  )
    fail(`${path}.wipedByEnemyKey`, `${wipedBy} is not in the roster`);
  return Object.freeze({
    waves: Object.freeze(waves),
    ...(choices.length === 0 ? {} : { choices: Object.freeze(choices) }),
    ...(wipedBy === undefined ? {} : { wipedByEnemyKey: wipedBy }),
  });
}

export function normalizeEncounterDefinitions(
  rawDefinitions: readonly RawEncounterDefinitionDeclaration[],
): CatalogCollection<EncounterDefinition> {
  // Enemy identities are owned by generated pools; a fixed roster names them.
  const enemyLabels = new Map<string, string>();
  for (const raw of rawDefinitions)
    for (const decision of raw.customization ?? [])
      if (decision.selection.kind === 'generated')
        for (const enemy of [
          ...decision.selection.choices,
          ...decision.selection.fixedEnemies,
          ...(decision.selection.fixedWaves ?? []).flat(),
          ...(decision.selection.generatedSeeds ?? []),
        ])
          if (!enemyLabels.has(enemy.key)) enemyLabels.set(enemy.key, enemy.label);
  const definitions = createCollection(
    rawDefinitions.map((raw, definitionIndex): EncounterDefinition => {
      const path = `encounterDefinitions[${definitionIndex}]`;
      const key = requireNonEmpty(raw.key, `${path}.key`);
      const label = requireNonEmpty(raw.label, `${path}.label`);
      if (!encounterPhaseKinds.has(raw.kind)) {
        fail(`${path}.kind`, `unknown encounter kind ${String(raw.kind)}`);
      }
      if (typeof raw.countsEncounterDepth !== 'boolean') {
        fail(`${path}.countsEncounterDepth`, 'must be boolean');
      }
      if (
        raw.advancesHermesShrineDeliveryUses !== undefined &&
        typeof raw.advancesHermesShrineDeliveryUses !== 'boolean'
      ) {
        fail(`${path}.advancesHermesShrineDeliveryUses`, 'must be boolean');
      }
      if (raw.canEncounterSkip !== undefined && typeof raw.canEncounterSkip !== 'boolean') {
        fail(`${path}.canEncounterSkip`, 'must be boolean');
      }
      if (raw.blocksFigLeaf !== undefined && typeof raw.blocksFigLeaf !== 'boolean') {
        fail(`${path}.blocksFigLeaf`, 'must be boolean');
      }
      if (raw.blocksGorgon !== undefined && typeof raw.blocksGorgon !== 'boolean') {
        fail(`${path}.blocksGorgon`, 'must be boolean');
      }
      if (raw.hostsGorgon !== undefined && typeof raw.hostsGorgon !== 'boolean') {
        fail(`${path}.hostsGorgon`, 'must be boolean');
      }
      if (
        raw.aetosWaves !== undefined &&
        (!Array.isArray(raw.aetosWaves) ||
          raw.aetosWaves.length === 0 ||
          raw.aetosWaves.some(
            (wave, index) =>
              !Number.isInteger(wave) ||
              wave < 2 ||
              (index > 0 && wave <= raw.aetosWaves![index - 1]!),
          ))
      ) {
        fail(`${path}.aetosWaves`, 'must be increasing non-first native wave targets');
      }
      if (
        raw.skipEndEncounterEffects !== undefined &&
        typeof raw.skipEndEncounterEffects !== 'boolean'
      ) {
        fail(`${path}.skipEndEncounterEffects`, 'must be boolean');
      }
      if (raw.skipEndEncounterEffects === true && raw.canEncounterSkip !== true) {
        fail(`${path}.skipEndEncounterEffects`, 'requires canEncounterSkip');
      }
      if (raw.skipBossTraits !== undefined && (raw.skipBossTraits !== true || raw.kind !== 'boss'))
        fail(`${path}.skipBossTraits`, 'must be true on a boss encounter');
      const blocksKeepsakeSelectionKeys =
        raw.blocksKeepsakeSelectionKeys === undefined
          ? undefined
          : freezeUniqueStrings(
              raw.blocksKeepsakeSelectionKeys.map((key) =>
                requireNonEmpty(key, `${path}.blocksKeepsakeSelectionKeys`),
              ),
              `${path}.blocksKeepsakeSelectionKeys`,
            );
      const requirements =
        raw.requirements === undefined
          ? undefined
          : normalizeRequirement(raw.requirements, `${path}.requirements`);
      if (raw.sequenceEffect !== undefined && raw.sequenceEffect.kind !== 'terminateSuffix') {
        fail(
          `${path}.sequenceEffect.kind`,
          `unknown encounter sequence effect ${String(raw.sequenceEffect.kind)}`,
        );
      }
      const npcPresentationKey =
        raw.npcPresentationKey === undefined
          ? undefined
          : requireNonEmpty(raw.npcPresentationKey, `${path}.npcPresentationKey`);
      const npcShoppingProtection = raw.npcShoppingProtection;
      if (
        raw.hostsNpcShoppingEvents !== undefined &&
        typeof raw.hostsNpcShoppingEvents !== 'boolean'
      ) {
        fail(`${path}.hostsNpcShoppingEvents`, 'must be boolean');
      }
      if (npcShoppingProtection !== undefined) {
        if (!['Nemesis', 'Heracles'].includes(npcShoppingProtection.family)) {
          fail(`${path}.npcShoppingProtection.family`, 'unknown NPC shopping family');
        }
        if (
          !Number.isInteger(npcShoppingProtection.roomWindow) ||
          npcShoppingProtection.roomWindow < 1
        ) {
          fail(`${path}.npcShoppingProtection.roomWindow`, 'must be a positive integer');
        }
      }
      const traitOfferProducer =
        raw.traitOfferProducer === undefined
          ? undefined
          : (() => {
              if (raw.traitOfferProducer.kind !== 'traitOffer') {
                fail(
                  `${path}.traitOfferProducer.kind`,
                  `unknown trait offer producer ${String(raw.traitOfferProducer.kind)}`,
                );
              }
              const giverKey = requireNonEmpty(
                raw.traitOfferProducer.giverKey,
                `${path}.traitOfferProducer.giverKey`,
              );
              return Object.freeze({ kind: 'traitOffer' as const, giverKey });
            })();
      const customization =
        raw.customization === undefined
          ? undefined
          : Object.freeze(
              raw.customization.map((decision, decisionIndex) => {
                const decisionPath = `${path}.customization[${decisionIndex}]`;
                const key = requireNonEmpty(decision.key, `${decisionPath}.key`);
                const label = requireNonEmpty(decision.label, `${decisionPath}.label`);
                const choices = (
                  values: readonly {
                    readonly key: string;
                    readonly label: string;
                    readonly nativeId: string;
                    readonly excludedRouteKeys?: readonly string[];
                  }[],
                  field: string,
                ) =>
                  Object.freeze(
                    values.map((choice, index) => {
                      const choicePath = `${decisionPath}.selection.${field}[${index}]`;
                      return Object.freeze({
                        key: requireNonEmpty(choice.key, `${choicePath}.key`),
                        label: requireNonEmpty(choice.label, `${choicePath}.label`),
                        nativeId: requireNonEmpty(choice.nativeId, `${choicePath}.nativeId`),
                        ...(choice.excludedRouteKeys === undefined
                          ? {}
                          : {
                              excludedRouteKeys: freezeUniqueStrings(
                                choice.excludedRouteKeys,
                                `${choicePath}.excludedRouteKeys`,
                              ),
                            }),
                      });
                    }),
                  );
                const unique = <T extends { readonly key: string; readonly nativeId: string }>(
                  values: readonly T[],
                  field: string,
                ): readonly T[] => {
                  if (
                    values.length === 0 ||
                    new Set(values.map((choice) => choice.key)).size !== values.length ||
                    new Set(values.map((choice) => choice.nativeId)).size !== values.length
                  )
                    fail(
                      `${decisionPath}.selection.${field}`,
                      'must contain distinct non-empty choices',
                    );
                  return values;
                };
                switch (decision.selection.kind) {
                  case 'generated':
                    return Object.freeze({
                      key,
                      label,
                      selection: normalizeEncounterGeneration(
                        decision.selection,
                        `${decisionPath}.selection`,
                      ),
                    });
                  case 'single':
                    return Object.freeze({
                      key,
                      label,
                      selection: Object.freeze({
                        kind: 'single' as const,
                        choices: unique(choices(decision.selection.choices, 'choices'), 'choices'),
                      }),
                    });
                  case 'orderedPrefix':
                    if (decision.selection.maximumLength !== 2)
                      fail(`${decisionPath}.selection.maximumLength`, 'must be two');
                    return Object.freeze({
                      key,
                      label,
                      selection: Object.freeze({
                        kind: 'orderedPrefix' as const,
                        choices: unique(choices(decision.selection.choices, 'choices'), 'choices'),
                        maximumLength: 2 as const,
                      }),
                    });
                  case 'cocoonRewardPoint':
                    return Object.freeze({
                      key,
                      label,
                      selection: Object.freeze({ kind: 'cocoonRewardPoint' as const }),
                    });
                  case 'cocoonCount': {
                    const { minimum, maximum } = decision.selection;
                    if (!Number.isInteger(minimum) || minimum < 1)
                      fail(`${decisionPath}.selection.minimum`, 'must be a positive integer');
                    if (!Number.isInteger(maximum) || maximum < minimum)
                      fail(`${decisionPath}.selection.maximum`, 'must be an integer >= minimum');
                    return Object.freeze({
                      key,
                      label,
                      selection: Object.freeze({ kind: 'cocoonCount' as const, minimum, maximum }),
                    });
                  }
                  case 'infiniteRoster':
                    return Object.freeze({
                      key,
                      label,
                      selection: normalizeInfiniteRoster(
                        decision.selection,
                        `${decisionPath}.selection`,
                      ),
                    });
                  default:
                    return fail(`${decisionPath}.selection.kind`, 'is unsupported');
                }
              }),
            );
      if (
        customization !== undefined &&
        new Set(customization.map((decision) => decision.key)).size !== customization.length
      )
        fail(`${path}.customization`, 'must contain distinct decision keys');
      if (raw.requiresInteraction !== undefined && typeof raw.requiresInteraction !== 'boolean')
        fail(`${path}.requiresInteraction`, 'must be boolean');
      if (
        raw.suppressesIncomingReward !== undefined &&
        typeof raw.suppressesIncomingReward !== 'boolean'
      )
        fail(`${path}.suppressesIncomingReward`, 'must be boolean');
      if (
        raw.createsIncomingRewardAtStart !== undefined &&
        typeof raw.createsIncomingRewardAtStart !== 'boolean'
      )
        fail(`${path}.createsIncomingRewardAtStart`, 'must be boolean');
      if (
        raw.incomingRewardCannotDuplicate !== undefined &&
        raw.incomingRewardCannotDuplicate !== true
      )
        fail(`${path}.incomingRewardCannotDuplicate`, 'must be true when declared');
      if (
        raw.enemyTriggeredIntroduction !== undefined &&
        typeof raw.enemyTriggeredIntroduction !== 'boolean'
      )
        fail(`${path}.enemyTriggeredIntroduction`, 'must be boolean');
      const nemesisRandomEvent =
        raw.nemesisRandomEvent === undefined
          ? undefined
          : (() => {
              const policy = raw.nemesisRandomEvent;
              const exactKeys = (value: unknown, keys: readonly string[], valuePath: string) => {
                if (typeof value !== 'object' || value === null || Array.isArray(value))
                  fail(valuePath, 'must be an object with the exact closed declaration shape');
                const actual = Object.keys(value).sort();
                const expected = [...keys].sort();
                if (
                  actual.length !== expected.length ||
                  actual.some((key, index) => key !== expected[index])
                )
                  fail(valuePath, 'must use the exact closed declaration shape');
              };
              exactKeys(
                policy,
                [
                  'freeItem',
                  'goldTrade',
                  'damageTrade',
                  'traitTrade',
                  'damageContest',
                  'hOptionalCapacityReservation',
                ],
                `${path}.nemesisRandomEvent`,
              );
              exactKeys(
                policy.goldTrade,
                ['textLines', 'variants', 'response', 'pickupRequiredOnAccept'],
                `${path}.nemesisRandomEvent.goldTrade`,
              );
              exactKeys(
                policy.damageTrade,
                [
                  'textLines',
                  'variants',
                  'unavailableWhileHeldTraitKeys',
                  'response',
                  'pickupRequiredOnAccept',
                ],
                `${path}.nemesisRandomEvent.damageTrade`,
              );
              exactKeys(
                policy.damageContest,
                [
                  'textLines',
                  'successResultRewardTypes',
                  'failureResultRewardType',
                  'response',
                  'requiredResultRewardTypes',
                ],
                `${path}.nemesisRandomEvent.damageContest`,
              );
              exactKeys(
                policy.freeItem,
                [
                  'textLines',
                  'resultRewardTypes',
                  'conditionalResultRewardType',
                  'response',
                  'pickupRequired',
                ],
                `${path}.nemesisRandomEvent.freeItem`,
              );
              exactKeys(
                policy.traitTrade,
                [
                  'textLines',
                  'response',
                  'pickupRequiredOnAccept',
                  'fixedResultRewardType',
                  'traitSelection',
                ],
                `${path}.nemesisRandomEvent.traitTrade`,
              );
              const normalizeEnteredBiome = (
                range: { readonly min?: number; readonly max?: number },
                rangePath: string,
              ) => {
                const min =
                  range.min === undefined
                    ? undefined
                    : requirePositiveInteger(range.min, `${rangePath}.min`);
                const max =
                  range.max === undefined
                    ? undefined
                    : requirePositiveInteger(range.max, `${rangePath}.max`);
                if (min !== undefined && max !== undefined && max < min)
                  fail(rangePath, 'maximum must not precede minimum');
                return Object.freeze({
                  ...(min === undefined ? {} : { min }),
                  ...(max === undefined ? {} : { max }),
                });
              };
              const normalizeGoldVariants = () =>
                Object.freeze(
                  policy.goldTrade.variants.map((variant, index) => {
                    const variantPath = `${path}.nemesisRandomEvent.goldTrade[${index}]`;
                    exactKeys(
                      variant,
                      ['rewardType', 'enteredBiome', 'requirement', 'goldCost'],
                      variantPath,
                    );
                    exactKeys(variant.goldCost, ['min', 'max'], `${variantPath}.goldCost`);
                    const costMin = requirePositiveInteger(
                      variant.goldCost.min,
                      `${variantPath}.goldCost.min`,
                    );
                    const costMax = requirePositiveInteger(
                      variant.goldCost.max,
                      `${variantPath}.goldCost.max`,
                    );
                    if (costMax < costMin)
                      fail(`${variantPath}.goldCost`, 'maximum must not precede minimum');
                    exactKeys(
                      variant.enteredBiome,
                      ['min', 'max'].filter(
                        (key) => variant.enteredBiome[key as 'min' | 'max'] !== undefined,
                      ),
                      `${variantPath}.enteredBiome`,
                    );
                    const rewardType = requireNonEmpty(
                      variant.rewardType,
                      `${variantPath}.rewardType`,
                    );
                    if (!['none', 'pomLegal', 'hammerEarlyOrLate'].includes(variant.requirement))
                      fail(`${variantPath}.requirement`, 'has an unknown result requirement');
                    return Object.freeze({
                      rewardType,
                      enteredBiome: normalizeEnteredBiome(
                        variant.enteredBiome,
                        `${variantPath}.enteredBiome`,
                      ),
                      requirement: variant.requirement,
                      goldCost: Object.freeze({ min: costMin, max: costMax }),
                    });
                  }),
                );
              const normalizeDamageVariants = () =>
                Object.freeze(
                  policy.damageTrade.variants.map((variant, index) => {
                    const variantPath = `${path}.nemesisRandomEvent.damageTrade[${index}]`;
                    exactKeys(variant, ['rewardType', 'enteredBiome', 'requirement'], variantPath);
                    exactKeys(
                      variant.enteredBiome,
                      ['min', 'max'].filter(
                        (key) => variant.enteredBiome[key as 'min' | 'max'] !== undefined,
                      ),
                      `${variantPath}.enteredBiome`,
                    );
                    const rewardType = requireNonEmpty(
                      variant.rewardType,
                      `${variantPath}.rewardType`,
                    );
                    if (!['none', 'pomLegal', 'talentLegal'].includes(variant.requirement))
                      fail(`${variantPath}.requirement`, 'has an unknown result requirement');
                    return Object.freeze({
                      rewardType,
                      enteredBiome: normalizeEnteredBiome(
                        variant.enteredBiome,
                        `${variantPath}.enteredBiome`,
                      ),
                      requirement: variant.requirement,
                    });
                  }),
                );
              const free = policy.freeItem;
              if (
                free.response !== 'none' ||
                free.pickupRequired !== false ||
                free.conditionalResultRewardType !== 'LastStandDrop'
              )
                fail(
                  `${path}.nemesisRandomEvent.freeItem`,
                  'must retain its closed response, requiredness, and Last Stand marker',
                );
              const freeResults = freezeUniqueStrings(
                free.resultRewardTypes,
                `${path}.nemesisRandomEvent.freeItem.resultRewardTypes`,
              );
              if (
                policy.goldTrade.response.length !== 2 ||
                policy.goldTrade.response[0] !== 'accept' ||
                policy.goldTrade.response[1] !== 'decline' ||
                policy.goldTrade.pickupRequiredOnAccept !== true ||
                policy.damageTrade.response.length !== 2 ||
                policy.damageTrade.response[0] !== 'accept' ||
                policy.damageTrade.response[1] !== 'decline' ||
                policy.damageTrade.pickupRequiredOnAccept !== true
              )
                fail(
                  `${path}.nemesisRandomEvent`,
                  'must retain exact trade response and accepted-pickup requiredness',
                );
              if (
                policy.traitTrade.response.length !== 2 ||
                policy.traitTrade.response[0] !== 'accept' ||
                policy.traitTrade.response[1] !== 'decline' ||
                policy.traitTrade.pickupRequiredOnAccept !== true ||
                policy.traitTrade.fixedResultRewardType !== 'RoomMoneyTripleDrop' ||
                policy.traitTrade.traitSelection !== 'eligibleGodTraitCommonPriority'
              )
                fail(
                  `${path}.nemesisRandomEvent.traitTrade`,
                  'must retain its closed response, Triple Gold, requiredness, and Common-priority policy',
                );
              const contest = policy.damageContest;
              if (
                contest.response !== 'none' ||
                !Array.isArray(contest.requiredResultRewardTypes) ||
                contest.requiredResultRewardTypes.length !== 1 ||
                contest.requiredResultRewardTypes[0] !== 'StackUpgrade' ||
                contest.failureResultRewardType !== 'RoomRewardConsolationPrize'
              )
                fail(
                  `${path}.nemesisRandomEvent.damageContest`,
                  'must retain its closed response, requiredness, and Consolation result',
                );
              const contestResults = freezeUniqueStrings(
                contest.successResultRewardTypes,
                `${path}.nemesisRandomEvent.damageContest.successResultRewardTypes`,
              );
              const familyTextLines = (
                family: 'freeItem' | 'goldTrade' | 'damageTrade' | 'traitTrade' | 'damageContest',
              ) => {
                const linesPath = `${path}.nemesisRandomEvent.${family}.textLines`;
                const lines = freezeUniqueStrings(policy[family].textLines, linesPath);
                if (lines.length === 0) fail(linesPath, 'must name the sets that open the family');
                return lines;
              };
              const textLines = {
                freeItem: familyTextLines('freeItem'),
                goldTrade: familyTextLines('goldTrade'),
                damageTrade: familyTextLines('damageTrade'),
                traitTrade: familyTextLines('traitTrade'),
                damageContest: familyTextLines('damageContest'),
              };
              const allTextLines = Object.values(textLines).flat();
              if (new Set(allTextLines).size !== allTextLines.length)
                fail(`${path}.nemesisRandomEvent`, 'must open each conversation set in one family');
              if (raw.nemesisRandomEvent.hOptionalCapacityReservation !== 1)
                fail(`${path}.nemesisRandomEvent.hOptionalCapacityReservation`, 'must be 1');
              if (
                raw.kind !== 'nonCombat' ||
                raw.countsEncounterDepth ||
                raw.requiresInteraction !== true
              )
                fail(`${path}.nemesisRandomEvent`, 'requires a required noncombat interaction');
              return Object.freeze({
                freeItem: Object.freeze({
                  textLines: textLines.freeItem,
                  resultRewardTypes: freeResults as unknown as readonly [
                    'EmptyMaxHealthDrop',
                    'HealDrop',
                    'LastStandDrop',
                    'ArmorBoost',
                  ],
                  conditionalResultRewardType: 'LastStandDrop' as const,
                  response: 'none' as const,
                  pickupRequired: false as const,
                }),
                goldTrade: Object.freeze({
                  textLines: textLines.goldTrade,
                  variants: normalizeGoldVariants(),
                  response: Object.freeze(['accept', 'decline']) as readonly ['accept', 'decline'],
                  pickupRequiredOnAccept: true as const,
                }),
                damageTrade: Object.freeze({
                  textLines: textLines.damageTrade,
                  variants: normalizeDamageVariants(),
                  unavailableWhileHeldTraitKeys: freezeUniqueStrings(
                    policy.damageTrade.unavailableWhileHeldTraitKeys,
                    `${path}.nemesisRandomEvent.damageTrade.unavailableWhileHeldTraitKeys`,
                  ),
                  response: Object.freeze(['accept', 'decline']) as readonly ['accept', 'decline'],
                  pickupRequiredOnAccept: true as const,
                }),
                traitTrade: Object.freeze({
                  textLines: textLines.traitTrade,
                  response: Object.freeze(['accept', 'decline']) as readonly ['accept', 'decline'],
                  pickupRequiredOnAccept: true as const,
                  fixedResultRewardType: 'RoomMoneyTripleDrop' as const,
                  traitSelection: 'eligibleGodTraitCommonPriority' as const,
                }),
                damageContest: Object.freeze({
                  textLines: textLines.damageContest,
                  successResultRewardTypes: contestResults as unknown as readonly [
                    'MaxHealthDrop',
                    'MaxManaDrop',
                    'StackUpgrade',
                    'RoomMoneyDrop',
                    'TalentDrop',
                  ],
                  failureResultRewardType: 'RoomRewardConsolationPrize' as const,
                  response: 'none' as const,
                  requiredResultRewardTypes: Object.freeze(['StackUpgrade'] as const),
                }),
                hOptionalCapacityReservation: 1 as const,
              });
            })();
      const fixedRoster =
        raw.fixedRoster === undefined
          ? undefined
          : (() => {
              if (raw.kind !== 'combat')
                fail(`${path}.fixedRoster`, 'belongs only to a combat identity');
              if (raw.customization?.some((decision) => decision.selection.kind === 'generated'))
                fail(`${path}.fixedRoster`, 'excludes generated composition; use fixedWaves');
              if (raw.fixedRoster.length === 0) fail(`${path}.fixedRoster`, 'must list waves');
              return Object.freeze(
                raw.fixedRoster.map((wave, waveIndex) => {
                  const wavePath = `${path}.fixedRoster[${waveIndex}]`;
                  if (wave.length === 0) fail(wavePath, 'must list spawns');
                  return Object.freeze(
                    wave.map((spawn, spawnIndex) => {
                      const spawnPath = `${wavePath}[${spawnIndex}]`;
                      const enemyLabel = enemyLabels.get(spawn.enemyKey);
                      if (enemyLabel === undefined)
                        fail(`${spawnPath}.enemyKey`, `unknown enemy ${spawn.enemyKey}`);
                      return Object.freeze({
                        enemyKey: spawn.enemyKey,
                        label: enemyLabel,
                        count: requirePositiveInteger(spawn.count, `${spawnPath}.count`),
                      });
                    }),
                  );
                }),
              );
            })();
      return Object.freeze({
        key,
        label,
        kind: raw.kind,
        script: normalizeScript(raw, `${path}.script`),
        countsEncounterDepth: raw.countsEncounterDepth,
        advancesHermesShrineDeliveryUses:
          raw.advancesHermesShrineDeliveryUses ?? isCombatBearingEncounterPhaseKind(raw.kind),
        canEncounterSkip: raw.canEncounterSkip ?? false,
        blocksFigLeaf: raw.blocksFigLeaf ?? false,
        blocksGorgon: raw.blocksGorgon ?? false,
        hostsGorgon: raw.hostsGorgon ?? false,
        ...(raw.aetosWaves === undefined ? {} : { aetosWaves: Object.freeze([...raw.aetosWaves]) }),
        skipEndEncounterEffects: raw.skipEndEncounterEffects ?? false,
        requiresInteraction: raw.requiresInteraction ?? false,
        suppressesIncomingReward: raw.suppressesIncomingReward ?? false,
        ...(raw.enemyTriggeredIntroduction === true
          ? { enemyTriggeredIntroduction: true as const }
          : {}),
        ...(raw.createsIncomingRewardAtStart === true
          ? { createsIncomingRewardAtStart: true as const }
          : {}),
        ...(raw.incomingRewardCannotDuplicate === true
          ? { incomingRewardCannotDuplicate: true as const }
          : {}),
        ...(raw.goldBet === undefined
          ? {}
          : {
              goldBet: Object.freeze({
                maxBet: requirePositiveInteger(raw.goldBet.maxBet, `${path}.goldBet.maxBet`),
              }),
            }),
        ...(raw.moneyStore === undefined
          ? {}
          : { moneyStore: normalizeMoneyStore(raw.moneyStore, `${path}.moneyStore`) }),
        ...(raw.killBounty === undefined
          ? {}
          : {
              killBounty: Object.freeze({
                goldPerMark: requirePositiveInteger(
                  raw.killBounty.goldPerMark,
                  `${path}.killBounty.goldPerMark`,
                ),
                marksPerWave: Object.freeze({
                  min: requirePositiveInteger(
                    raw.killBounty.marksPerWave.min,
                    `${path}.killBounty.marksPerWave.min`,
                  ),
                  max: requirePositiveInteger(
                    raw.killBounty.marksPerWave.max,
                    `${path}.killBounty.marksPerWave.max`,
                  ),
                }),
                waves: requirePositiveInteger(raw.killBounty.waves, `${path}.killBounty.waves`),
                rewardType: requireNonEmpty(
                  raw.killBounty.rewardType,
                  `${path}.killBounty.rewardType`,
                ),
                producerLifecycleKey: requireNonEmpty(
                  raw.killBounty.producerLifecycleKey,
                  `${path}.killBounty.producerLifecycleKey`,
                ),
                goldEstimate: normalizeKillBountyGoldEstimate(
                  raw.killBounty,
                  `${path}.killBounty.goldEstimate`,
                ),
              }),
            }),
        ...(blocksKeepsakeSelectionKeys === undefined ? {} : { blocksKeepsakeSelectionKeys }),
        ...(requirements === undefined ? {} : { requirements }),
        ...(raw.sequenceEffect === undefined
          ? {}
          : { sequenceEffect: Object.freeze({ kind: 'terminateSuffix' as const }) }),
        ...(npcPresentationKey === undefined ? {} : { npcPresentationKey }),
        ...(raw.hostsNpcShoppingEvents === true ? { hostsNpcShoppingEvents: true } : {}),
        ...(npcShoppingProtection === undefined
          ? {}
          : { npcShoppingProtection: Object.freeze({ ...npcShoppingProtection }) }),
        ...(traitOfferProducer === undefined ? {} : { traitOfferProducer }),
        ...(customization === undefined ? {} : { customization }),
        ...(fixedRoster === undefined ? {} : { fixedRoster }),
        ...(raw.bossRoster === undefined
          ? {}
          : { bossRoster: normalizeBossRoster(raw, `${path}.bossRoster`) }),
        ...(nemesisRandomEvent === undefined ? {} : { nemesisRandomEvent }),
      });
    }),
    'encounterDefinitions',
    (definition) => definition.key,
  );
  return definitions;
}

/** The field-NPC spacing set: every key names a declared encounter, once. */
export function normalizeFieldNpcEncounterKeys(
  rawKeys: readonly string[],
  definitions: CatalogCollection<EncounterDefinition>,
): readonly string[] {
  rawKeys.forEach((key, index) => {
    if (definitions.byKey[key] === undefined)
      fail(`fieldNpcEncounterKeys[${index}]`, `unknown encounter definition ${key}`);
    if (rawKeys.indexOf(key) !== index)
      fail(`fieldNpcEncounterKeys[${index}]`, `duplicate encounter definition ${key}`);
  });
  return Object.freeze([...rawKeys]);
}

/** A bounty's estimate pays at most every mark of every wave credited. */
function normalizeKillBountyGoldEstimate(
  bounty: NonNullable<EncounterDefinition['killBounty']>,
  path: string,
) {
  const estimate = normalizeGoldFixedEstimate(bounty.goldEstimate, path);
  if (estimate.range.max !== bounty.goldPerMark * bounty.marksPerWave.max * bounty.waves)
    fail(`${path}.range.max`, 'must be every mark of every wave credited');
  return estimate;
}
