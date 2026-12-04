import type {
  ExecutionAcquisitionRole,
  ExecutionAnvilResult,
  ExecutionCirceResolution,
  ExecutionConcaveStoneResult,
  ExecutionHexTree,
  ExecutionHexTreeNodes,
  ExecutionLevelResolution,
  ExecutionRerolledTraitScreen,
  ExecutionTraitOptionKey,
  ExecutionReward,
  ExecutionTraitOffer,
  ExecutionTraitScreenExpectation,
} from '../model';
import {
  MAX_OWNER_STRING,
  array,
  booleanValue,
  exact,
  fail,
  integer,
  numberRecord,
  object,
  stringArray,
  stringValue,
  rerolledScreens,
} from './primitives';

/** A nonempty `depth:slot` to talent map of one realised Hex tree. */
export function hexTreeNodes(value: unknown, label: string): ExecutionHexTreeNodes {
  const record = object(value, label);
  const entries = Object.entries(record);
  if (entries.length === 0) fail(`${label} must name at least one node`);
  return Object.freeze(
    Object.fromEntries(
      entries.map(([nodeKey, talentKey]) => {
        if (!/^[1-9][0-9]*:[0-9]+$/.test(nodeKey)) fail(`${label} has invalid node ${nodeKey}`);
        return [nodeKey, stringValue(talentKey, `${label}.${nodeKey}`)];
      }),
    ),
  );
}

/** The inserted God Sent pair; neither talent is a modeled node. */
export function hexGodSent(
  value: unknown,
  nodes: ExecutionHexTreeNodes,
  label: string,
): { readonly olympianTalentKey: string; readonly lineageTalentKey: string } | undefined {
  if (value === undefined) return undefined;
  const godSent = object(value, label);
  exact(godSent, ['olympianTalentKey', 'lineageTalentKey'], [], label);
  const olympianTalentKey = stringValue(godSent.olympianTalentKey, `${label}.olympianTalentKey`);
  const lineageTalentKey = stringValue(godSent.lineageTalentKey, `${label}.lineageTalentKey`);
  const modeled = new Set(Object.values(nodes));
  if (
    olympianTalentKey === lineageTalentKey ||
    modeled.has(olympianTalentKey) ||
    modeled.has(lineageTalentKey)
  )
    fail(`${label} has invalid talent identities`);
  return Object.freeze({ olympianTalentKey, lineageTalentKey });
}

export function anvilResult(value: unknown, label: string): ExecutionAnvilResult {
  const record = object(value, label);
  exact(record, ['kind', 'removedTraitKey', 'addedTraitKeys'], [], label);
  if (record.kind !== 'anvilOfFates') fail(`${label}.kind is unsupported`);
  const removedTraitKey =
    record.removedTraitKey === null
      ? null
      : stringValue(record.removedTraitKey, `${label}.removedTraitKey`);
  const addedTraitKeys = stringArray(record.addedTraitKeys, `${label}.addedTraitKeys`, 2);
  if (addedTraitKeys.length !== 2 || addedTraitKeys[0] === addedTraitKeys[1])
    fail(`${label}.addedTraitKeys must contain two distinct traits`);
  return Object.freeze({
    kind: 'anvilOfFates' as const,
    removedTraitKey,
    addedTraitKeys: Object.freeze([addedTraitKeys[0]!, addedTraitKeys[1]!] as const),
  });
}

/** A reward's god: one `source`, or a Trial's `gods` pair of two distinct gods; never both. */
export function rewardGods(
  record: Readonly<Record<string, unknown>>,
  label: string,
): { readonly source?: string } | { readonly gods?: readonly [string, string] } {
  if (record.source !== undefined && record.gods !== undefined)
    fail(`${label} has both source and gods`);
  if (record.source !== undefined) return { source: stringValue(record.source, `${label}.source`) };
  if (record.gods === undefined) return {};
  const gods = stringArray(record.gods, `${label}.gods`, 2);
  if (gods.length !== 2 || gods[0] === gods[1])
    fail(`${label}.gods must contain two distinct gods`);
  return { gods: Object.freeze([gods[0]!, gods[1]!] as const) };
}

export function reward(value: unknown, label: string): ExecutionReward {
  const record = object(value, label);
  exact(
    record,
    ['rewardType', 'producerLifecycleKey'],
    ['resolvedStoreKey', 'source', 'gods', 'acquisitionEnabled'],
    label,
  );
  return Object.freeze({
    rewardType: stringValue(record.rewardType, `${label}.rewardType`),
    producerLifecycleKey: stringValue(record.producerLifecycleKey, `${label}.producerLifecycleKey`),
    ...(record.resolvedStoreKey === undefined
      ? {}
      : { resolvedStoreKey: stringValue(record.resolvedStoreKey, `${label}.resolvedStoreKey`) }),
    ...rewardGods(record, label),
    ...(record.acquisitionEnabled === undefined
      ? {}
      : {
          acquisitionEnabled: booleanValue(
            record.acquisitionEnabled,
            `${label}.acquisitionEnabled`,
          ),
        }),
  });
}

const TRAIT_SCREEN_EXPECTATION_KEYS = [
  'hymnUses',
  'yarnUses',
  'consumesHymn',
  'consumesYarn',
  'consumesOrdinary',
  'concaveStone',
  'rarifyUses',
] as const;

/** One nonempty expectation block restricted to the fields its screen reads. */
function screenExpectation(
  value: unknown,
  label: string,
  keys: readonly (keyof ExecutionTraitScreenExpectation)[],
): ExecutionTraitScreenExpectation {
  const record = object(value, label);
  exact(record, [], keys, label);
  if (Object.keys(record).length === 0) fail(`${label} must not be empty`);
  const uses = (key: 'hymnUses' | 'yarnUses' | 'rarifyUses') =>
    record[key] === undefined ? {} : { [key]: integer(record[key], `${label}.${key}`) };
  const flag = (key: 'consumesHymn' | 'consumesYarn' | 'consumesOrdinary' | 'rarityFloor') =>
    record[key] === undefined ? {} : { [key]: booleanValue(record[key], `${label}.${key}`) };
  return Object.freeze({
    ...uses('hymnUses'),
    ...uses('yarnUses'),
    ...flag('consumesHymn'),
    ...flag('consumesYarn'),
    ...flag('consumesOrdinary'),
    ...(record.concaveStone === undefined
      ? {}
      : {
          concaveStone: (() => {
            const stone = object(record.concaveStone, `${label}.concaveStone`);
            exact(stone, ['uses', 'giverProcs'], [], `${label}.concaveStone`);
            return Object.freeze({
              uses: integer(stone.uses, `${label}.concaveStone.uses`),
              giverProcs: booleanValue(stone.giverProcs, `${label}.concaveStone.giverProcs`),
            });
          })(),
        }),
    ...uses('rarifyUses'),
    ...flag('rarityFloor'),
  });
}

export function traitOffer(value: unknown, label: string): ExecutionTraitOffer {
  const record = object(value, label);
  if (record.kind === 'fallbackGold') {
    exact(record, ['kind', 'giver'], ['expectation', 'rerolledScreens'], label);
    return Object.freeze({
      kind: 'fallbackGold',
      giver: stringValue(record.giver, `${label}.giver`),
      ...rerolledScreens(record, label, rerolledTraitScreen),
      ...(record.expectation === undefined
        ? {}
        : {
            expectation: screenExpectation(
              record.expectation,
              `${label}.expectation`,
              TRAIT_SCREEN_EXPECTATION_KEYS,
            ),
          }),
    });
  }
  if (record.kind === 'chaos') {
    exact(
      record,
      [
        'kind',
        'giver',
        'curseOptions',
        'selected',
        'selectedCurseValues',
        'blessingKey',
        'rarity',
        'blessingValues',
      ],
      ['rerolledScreens'],
      label,
    );
    if (record.giver !== 'Chaos') fail(`${label}.giver must be Chaos`);
    const curseOptions = chaosCurseOptions(record.curseOptions, `${label}.curseOptions`);
    const selected = stringValue(record.selected, `${label}.selected`);
    if (!['option1', 'option2', 'option3'].includes(selected))
      fail(`${label}.selected is not a valid option`);
    return Object.freeze({
      kind: 'chaos',
      giver: 'Chaos',
      curseOptions: Object.freeze(curseOptions),
      selected: selected as 'option1' | 'option2' | 'option3',
      selectedCurseValues: numberRecord(record.selectedCurseValues, `${label}.selectedCurseValues`),
      blessingKey: stringValue(record.blessingKey, `${label}.blessingKey`),
      rarity: stringValue(record.rarity, `${label}.rarity`),
      blessingValues: numberRecord(record.blessingValues, `${label}.blessingValues`),
      ...rerolledScreens(record, label, (screen, screenLabel) => {
        const value = object(screen, screenLabel);
        exact(value, ['curseOptions'], [], screenLabel);
        return Object.freeze({
          curseOptions: chaosCurseOptions(value.curseOptions, `${screenLabel}.curseOptions`),
        });
      }),
    });
  }
  if (record.kind !== 'traits') fail(`${label}.kind is unsupported`);
  exact(
    record,
    ['kind', 'giver', 'options', 'selected'],
    ['rejected', 'hexTree', 'expectation', 'rerolledScreens'],
    label,
  );
  const hexTree = (value: unknown, treeLabel: string): ExecutionHexTree => {
    const tree = object(value, treeLabel);
    exact(tree, ['layoutKey', 'nodes'], ['godSent'], treeLabel);
    const nodes = hexTreeNodes(tree.nodes, `${treeLabel}.nodes`);
    const godSent = hexGodSent(tree.godSent, nodes, `${treeLabel}.godSent`);
    return Object.freeze({
      layoutKey: stringValue(tree.layoutKey, `${treeLabel}.layoutKey`),
      nodes,
      ...(godSent === undefined ? {} : { godSent }),
    });
  };
  const concaveStoneResult = (value: unknown, resultLabel: string): ExecutionConcaveStoneResult => {
    const result = object(value, resultLabel);
    if (result.kind === 'noProc') {
      exact(result, ['kind'], [], resultLabel);
      return Object.freeze({ kind: 'noProc' as const });
    }
    if (result.kind === 'proc') {
      exact(result, ['kind', 'optionKey'], [], resultLabel);
      return Object.freeze({
        kind: 'proc' as const,
        optionKey: stringValue(result.optionKey, `${resultLabel}.optionKey`) as Extract<
          ExecutionConcaveStoneResult,
          { readonly kind: 'proc' }
        >['optionKey'],
      });
    }
    fail(`${resultLabel}.kind is unsupported`);
  };
  const circeResolution = (value: unknown, resultLabel: string): ExecutionCirceResolution => {
    const result = object(value, resultLabel);
    if (result.kind === 'activateArcana' || result.kind === 'promoteArcana') {
      exact(result, ['kind', 'arcanaKeys'], [], resultLabel);
      const arcanaKeys = stringArray(
        result.arcanaKeys,
        `${resultLabel}.arcanaKeys`,
        result.kind === 'activateArcana' ? 3 : 5,
      );
      if (new Set(arcanaKeys).size !== arcanaKeys.length)
        fail(`${resultLabel}.arcanaKeys must be distinct`);
      return Object.freeze({
        kind: result.kind,
        arcanaKeys: Object.freeze(arcanaKeys),
      });
    }
    if (result.kind === 'disableFear') {
      exact(result, ['kind', 'vowKeys'], [], resultLabel);
      const vowKeys = stringArray(result.vowKeys, `${resultLabel}.vowKeys`, 3);
      if (vowKeys.length === 0) fail(`${resultLabel}.vowKeys must not be empty`);
      if (new Set(vowKeys).size !== vowKeys.length) fail(`${resultLabel}.vowKeys must be distinct`);
      return Object.freeze({
        kind: 'disableFear' as const,
        vowKeys: Object.freeze(vowKeys),
      });
    }
    fail(`${resultLabel}.kind is unsupported`);
  };
  const allTogetherResult = (value: unknown, resultLabel: string) => {
    const result = object(value, resultLabel);
    exact(result, ['earth', 'fire', 'air', 'water'], [], resultLabel);
    const outcome = (setKey: 'earth' | 'fire' | 'air' | 'water') => {
      const selected = result[setKey];
      return selected === null ? null : stringValue(selected, `${resultLabel}.${setKey}`);
    };
    return Object.freeze({
      earth: outcome('earth'),
      fire: outcome('fire'),
      air: outcome('air'),
      water: outcome('water'),
    });
  };
  const options = array(record.options, `${label}.options`, 3).map((entry, index) => {
    const option = object(entry, `${label}.options[${index}]`);
    exact(
      option,
      ['key'],
      [
        'baseRarity',
        'rarity',
        'effectiveLevel',
        'allTogetherResult',
        'naturalSelectionTargets',
        'targetTraitKey',
        'concaveStoneResult',
        'circeResolution',
        'icarusHammerTargets',
        'echoPomTarget',
        'echoLastRunBoon',
        'replacement',
      ],
      `${label}.options[${index}]`,
    );
    const replacement = optionReplacement(
      option.replacement,
      `${label}.options[${index}].replacement`,
    );
    return Object.freeze({
      key: stringValue(option.key, `${label}.options[${index}].key`),
      ...(option.baseRarity === undefined
        ? {}
        : { baseRarity: stringValue(option.baseRarity, `${label}.options[${index}].baseRarity`) }),
      ...(option.rarity === undefined
        ? {}
        : { rarity: stringValue(option.rarity, `${label}.options[${index}].rarity`) }),
      ...(option.effectiveLevel === undefined
        ? {}
        : {
            effectiveLevel: integer(
              option.effectiveLevel,
              `${label}.options[${index}].effectiveLevel`,
            ),
          }),
      ...(option.allTogetherResult === undefined
        ? {}
        : {
            allTogetherResult: allTogetherResult(
              option.allTogetherResult,
              `${label}.options[${index}].allTogetherResult`,
            ),
          }),
      ...(option.naturalSelectionTargets === undefined
        ? {}
        : {
            naturalSelectionTargets: (() => {
              const targets = array(
                option.naturalSelectionTargets,
                `${label}.options[${index}].naturalSelectionTargets`,
                8,
              );
              if (targets.length === 0)
                fail(`${label}.options[${index}].naturalSelectionTargets must not be empty`);
              return Object.freeze(
                targets.map((target, targetIndex) =>
                  stringValue(
                    target,
                    `${label}.options[${index}].naturalSelectionTargets[${targetIndex}]`,
                  ),
                ),
              );
            })(),
          }),
      ...(option.targetTraitKey === undefined
        ? {}
        : {
            targetTraitKey: stringValue(
              option.targetTraitKey,
              `${label}.options[${index}].targetTraitKey`,
            ),
          }),
      ...(option.concaveStoneResult === undefined
        ? {}
        : {
            concaveStoneResult: concaveStoneResult(
              option.concaveStoneResult,
              `${label}.options[${index}].concaveStoneResult`,
            ),
          }),
      ...(option.circeResolution === undefined
        ? {}
        : {
            circeResolution: circeResolution(
              option.circeResolution,
              `${label}.options[${index}].circeResolution`,
            ),
          }),
      ...(option.icarusHammerTargets === undefined
        ? {}
        : {
            icarusHammerTargets: (() => {
              const targets = stringArray(
                option.icarusHammerTargets,
                `${label}.options[${index}].icarusHammerTargets`,
                2,
              );
              if (targets.length === 0 || new Set(targets).size !== targets.length)
                fail(
                  `${label}.options[${index}].icarusHammerTargets must be nonempty and distinct`,
                );
              return Object.freeze(targets);
            })(),
          }),
      ...(option.echoPomTarget === undefined
        ? {}
        : {
            echoPomTarget:
              option.echoPomTarget === null
                ? null
                : stringValue(option.echoPomTarget, `${label}.options[${index}].echoPomTarget`),
          }),
      ...(option.echoLastRunBoon === undefined
        ? {}
        : {
            echoLastRunBoon: (() => {
              const nestedLabel = `${label}.options[${index}].echoLastRunBoon`;
              const nested = object(option.echoLastRunBoon, nestedLabel);
              exact(nested, ['options', 'selected'], ['expectation'], nestedLabel);
              const nestedOptions = array(nested.options, `${nestedLabel}.options`, 3).map(
                (entry, nestedIndex) => {
                  const rowLabel = `${nestedLabel}.options[${nestedIndex}]`;
                  const row = object(entry, rowLabel);
                  exact(
                    row,
                    ['giver', 'key', 'rarity'],
                    [
                      'lootHistorySource',
                      'targetTraitKey',
                      'naturalSelectionTargets',
                      'allTogetherResult',
                    ],
                    rowLabel,
                  );
                  return Object.freeze({
                    giver: stringValue(row.giver, `${rowLabel}.giver`),
                    key: stringValue(row.key, `${rowLabel}.key`),
                    rarity: stringValue(row.rarity, `${rowLabel}.rarity`),
                    ...(row.lootHistorySource === undefined
                      ? {}
                      : {
                          lootHistorySource: stringValue(
                            row.lootHistorySource,
                            `${rowLabel}.lootHistorySource`,
                          ),
                        }),
                    ...(row.targetTraitKey === undefined
                      ? {}
                      : {
                          targetTraitKey: stringValue(
                            row.targetTraitKey,
                            `${rowLabel}.targetTraitKey`,
                          ),
                        }),
                    ...(row.naturalSelectionTargets === undefined
                      ? {}
                      : {
                          naturalSelectionTargets: Object.freeze(
                            stringArray(
                              row.naturalSelectionTargets,
                              `${rowLabel}.naturalSelectionTargets`,
                              8,
                            ),
                          ),
                        }),
                    ...(row.allTogetherResult === undefined
                      ? {}
                      : {
                          allTogetherResult: allTogetherResult(
                            row.allTogetherResult,
                            `${rowLabel}.allTogetherResult`,
                          ),
                        }),
                  });
                },
              );
              if (nestedOptions.length === 0)
                fail(`${nestedLabel}.options must contain one to three ordered options`);
              const nestedSelected = stringValue(nested.selected, `${nestedLabel}.selected`);
              if (
                !['option1', 'option2', 'option3']
                  .slice(0, nestedOptions.length)
                  .includes(nestedSelected)
              )
                fail(`${nestedLabel}.selected is not a valid option`);
              for (const [nestedIndex, nestedOption] of nestedOptions.entries()) {
                if (
                  `option${nestedIndex + 1}` !== nestedSelected &&
                  (nestedOption.targetTraitKey !== undefined ||
                    nestedOption.allTogetherResult !== undefined ||
                    nestedOption.naturalSelectionTargets !== undefined)
                )
                  fail(
                    `${nestedLabel}.options[${nestedIndex}] carrier outcome must belong to the selected option`,
                  );
              }
              return Object.freeze({
                options: Object.freeze(nestedOptions),
                selected: nestedSelected as 'option1' | 'option2' | 'option3',
                ...(nested.expectation === undefined
                  ? {}
                  : {
                      expectation: screenExpectation(
                        nested.expectation,
                        `${nestedLabel}.expectation`,
                        ['rarityFloor'],
                      ),
                    }),
              });
            })(),
          }),
      ...(replacement === undefined ? {} : { replacement }),
    });
  });
  if (options.length === 0) fail(`${label}.options must contain one to three ordered options`);
  if (record.giver === 'SpellDrop' && options.length !== 3)
    fail(`${label}.options must contain three ordered options for SpellDrop`);
  const selected = stringValue(record.selected, `${label}.selected`);
  const availableOptionKeys = ['option1', 'option2', 'option3'].slice(0, options.length);
  if (!availableOptionKeys.includes(selected)) fail(`${label}.selected is not a valid option`);
  const selectedIndex = availableOptionKeys.indexOf(selected);
  const selectedConcave = options[selectedIndex]?.concaveStoneResult;
  for (const [index, option] of options.entries()) {
    if (
      (option.targetTraitKey !== undefined ||
        option.allTogetherResult !== undefined ||
        option.naturalSelectionTargets !== undefined) &&
      availableOptionKeys[index] !== selected
    ) {
      if (
        selectedConcave?.kind !== 'proc' ||
        selectedConcave.optionKey !== availableOptionKeys[index]
      )
        fail(
          `${label}.options[${index}] carrier outcome must belong to the selected or Concave Stone residual option`,
        );
    }
    const concave = option.concaveStoneResult;
    if (concave === undefined) continue;
    const optionKey = availableOptionKeys[index];
    if (optionKey !== selected)
      fail(`${label}.options[${index}].concaveStoneResult must belong to the selected option`);
    if (
      concave.kind === 'proc' &&
      (!availableOptionKeys.includes(concave.optionKey) || concave.optionKey === selected)
    )
      fail(`${label}.options[${index}].concaveStoneResult.optionKey is not a residual option`);
  }
  for (const [index, option] of options.entries()) {
    if (option.echoPomTarget !== undefined) {
      if (record.giver !== 'Echo' || option.key !== 'EchoDoubleLevelBoon')
        fail(`${label}.options[${index}].echoPomTarget requires Echo Pom Pom Pom`);
      if (availableOptionKeys[index] !== selected)
        fail(`${label}.options[${index}].echoPomTarget must belong to the selected option`);
    }
    if (option.echoLastRunBoon !== undefined) {
      if (record.giver !== 'Echo' || option.key !== 'EchoLastRunBoon')
        fail(`${label}.options[${index}].echoLastRunBoon requires Echo Boon Boon Boon`);
      if (availableOptionKeys[index] !== selected)
        fail(`${label}.options[${index}].echoLastRunBoon must belong to the selected option`);
    }
  }
  for (const [index, option] of options.entries()) {
    if (option.icarusHammerTargets !== undefined) {
      if (record.giver !== 'Icarus' || option.key !== 'UpgradeHammerBoon')
        fail(`${label}.options[${index}].icarusHammerTargets requires Icarus Latest Model`);
      if (availableOptionKeys[index] !== selected)
        fail(`${label}.options[${index}].icarusHammerTargets must belong to the selected option`);
    }
  }
  for (const [index, option] of options.entries()) {
    if (option.circeResolution !== undefined) {
      if (record.giver !== 'Circe')
        fail(`${label}.options[${index}].circeResolution requires Circe`);
      if (availableOptionKeys[index] !== selected)
        fail(`${label}.options[${index}].circeResolution must belong to the selected option`);
    }
  }
  if (record.giver === 'SpellDrop' && record.hexTree === undefined)
    fail(`${label}.hexTree is required for SpellDrop`);
  if (record.hexTree !== undefined && record.giver !== 'SpellDrop')
    fail(`${label}.hexTree requires SpellDrop`);
  return Object.freeze({
    kind: 'traits',
    giver: stringValue(record.giver, `${label}.giver`),
    options: Object.freeze(options),
    selected: selected as 'option1' | 'option2' | 'option3',
    ...(record.hexTree === undefined
      ? {}
      : { hexTree: hexTree(record.hexTree, `${label}.hexTree`) }),
    ...(record.rejected === undefined
      ? {}
      : {
          rejected: (() => {
            const rejected = stringValue(record.rejected, `${label}.rejected`);
            if (!availableOptionKeys.includes(rejected))
              fail(`${label}.rejected is not a valid option`);
            return rejected as 'option1' | 'option2' | 'option3';
          })(),
        }),
    ...(record.expectation === undefined
      ? {}
      : {
          expectation: screenExpectation(
            record.expectation,
            `${label}.expectation`,
            TRAIT_SCREEN_EXPECTATION_KEYS,
          ),
        }),
    ...rerolledScreens(record, label, rerolledTraitScreen),
  });
}

function chaosCurseOptions(
  value: unknown,
  label: string,
): readonly { readonly curseKey: string; readonly requirementCount: number }[] {
  const options = array(value, label, 3).map((entry, index) => {
    const option = object(entry, `${label}[${index}]`);
    exact(option, ['curseKey', 'requirementCount'], [], `${label}[${index}]`);
    return Object.freeze({
      curseKey: stringValue(option.curseKey, `${label}[${index}].curseKey`),
      requirementCount: integer(option.requirementCount, `${label}[${index}].requirementCount`, 1),
    });
  });
  if (options.length !== 3) fail(`${label} must contain three ordered options`);
  return Object.freeze(options);
}

function rerolledTraitScreen(value: unknown, label: string): ExecutionRerolledTraitScreen {
  const record = object(value, label);
  exact(record, ['options'], ['rejected'], label);
  const options = array(record.options, `${label}.options`, 3).map((entry, index) => {
    const option = object(entry, `${label}.options[${index}]`);
    exact(
      option,
      ['key'],
      ['baseRarity', 'rarity', 'effectiveLevel', 'replacement'],
      `${label}.options[${index}]`,
    );
    const replacement = optionReplacement(
      option.replacement,
      `${label}.options[${index}].replacement`,
    );
    if (option.baseRarity !== undefined && option.rarity === undefined)
      fail(`${label}.options[${index}].baseRarity needs the rarity its clicks reached`);
    return Object.freeze({
      key: stringValue(option.key, `${label}.options[${index}].key`),
      ...(option.baseRarity === undefined
        ? {}
        : { baseRarity: stringValue(option.baseRarity, `${label}.options[${index}].baseRarity`) }),
      ...(option.rarity === undefined
        ? {}
        : { rarity: stringValue(option.rarity, `${label}.options[${index}].rarity`) }),
      ...(option.effectiveLevel === undefined
        ? {}
        : {
            effectiveLevel: integer(
              option.effectiveLevel,
              `${label}.options[${index}].effectiveLevel`,
            ),
          }),
      ...(replacement === undefined ? {} : { replacement }),
    });
  });
  if (new Set(options.map((option) => option.key)).size !== options.length)
    fail(`${label}.options must be distinct`);
  const rejected =
    record.rejected === undefined ? undefined : stringValue(record.rejected, `${label}.rejected`);
  if (
    rejected !== undefined &&
    (!['option1', 'option2', 'option3'].includes(rejected) ||
      options[Number(rejected.slice(-1)) - 1] === undefined)
  )
    fail(`${label}.rejected is not a shown option`);
  return Object.freeze({
    options: Object.freeze(options),
    ...(rejected === undefined ? {} : { rejected: rejected as ExecutionTraitOptionKey }),
  });
}

export function levelResolution(value: unknown, label: string): ExecutionLevelResolution {
  const record = object(value, label);
  exact(
    record,
    ['offeredTargets', 'selectedTarget', 'levelCount'],
    ['expectation', 'rerolledScreens'],
    label,
  );
  return Object.freeze({
    offeredTargets: Object.freeze(stringArray(record.offeredTargets, `${label}.offeredTargets`, 3)),
    selectedTarget:
      record.selectedTarget === null
        ? null
        : stringValue(record.selectedTarget, `${label}.selectedTarget`),
    levelCount: integer(record.levelCount, `${label}.levelCount`),
    ...(record.expectation === undefined
      ? {}
      : {
          expectation: screenExpectation(record.expectation, `${label}.expectation`, [
            'yarnUses',
            'consumesYarn',
          ]),
        }),
    ...rerolledScreens(record, label, (screen, screenLabel) => {
      const value = object(screen, screenLabel);
      exact(value, ['offeredTargets'], [], screenLabel);
      return Object.freeze({
        offeredTargets: Object.freeze(
          stringArray(value.offeredTargets, `${screenLabel}.offeredTargets`, 3),
        ),
      });
    }),
  });
}

export function acquisitionRole(value: unknown, label: string): ExecutionAcquisitionRole {
  const record = object(value, label);
  exact(
    record,
    ['role', 'disposition', 'lifecyclePoint', 'kind', 'gameName'],
    [
      'producer',
      'settlement',
      'traitOffer',
      'levelResolution',
      'seaStarResult',
      'plannedHexNodeKeys',
    ],
    label,
  );
  if (!['normal', 'artificer', 'goldify'].includes(record.disposition as string))
    fail(`${label}.disposition is unsupported`);
  const producer =
    record.producer === undefined ? undefined : object(record.producer, `${label}.producer`);
  if (producer !== undefined)
    exact(producer, ['kind', 'sourceOwner', 'sourceRole'], [], `${label}.producer`);
  if (
    producer !== undefined &&
    !['seaStarDuplicate', 'artificerReplacement', 'echoLastReward'].includes(
      producer.kind as string,
    )
  )
    fail(`${label}.producer.kind is unsupported`);
  const settlement =
    record.settlement === undefined ? undefined : object(record.settlement, `${label}.settlement`);
  if (settlement !== undefined) exact(settlement, ['site', 'entry'], [], `${label}.settlement`);
  if (record.disposition === 'goldify')
    for (const field of ['traitOffer', 'levelResolution', 'seaStarResult', 'plannedHexNodeKeys'])
      if (record[field] !== undefined) fail(`${label}.${field} is invalid on a goldify role`);
  const seaStarResult =
    record.seaStarResult === undefined
      ? undefined
      : object(record.seaStarResult, `${label}.seaStarResult`);
  if (seaStarResult !== undefined) {
    exact(seaStarResult, ['kind'], [], `${label}.seaStarResult`);
    if (record.disposition !== 'normal')
      fail(`${label}.seaStarResult is only valid for normal roles`);
    if (producer?.kind === 'seaStarDuplicate')
      fail(`${label}.seaStarResult is invalid on a Sea Star duplicate`);
    if (!['proc', 'noProc'].includes(seaStarResult.kind as string))
      fail(`${label}.seaStarResult.kind is unsupported`);
  }
  return Object.freeze({
    role: stringValue(record.role, `${label}.role`),
    disposition: record.disposition as ExecutionAcquisitionRole['disposition'],
    ...(producer === undefined
      ? {}
      : {
          producer: Object.freeze({
            kind: stringValue(producer.kind, `${label}.producer.kind`) as
              'seaStarDuplicate' | 'artificerReplacement' | 'echoLastReward',
            sourceOwner: stringValue(
              producer.sourceOwner,
              `${label}.producer.sourceOwner`,
              MAX_OWNER_STRING,
            ),
            sourceRole: stringValue(producer.sourceRole, `${label}.producer.sourceRole`),
          }),
        }),
    lifecyclePoint: stringValue(record.lifecyclePoint, `${label}.lifecyclePoint`),
    kind: stringValue(record.kind, `${label}.kind`),
    gameName: stringValue(record.gameName, `${label}.gameName`),
    ...(seaStarResult === undefined
      ? {}
      : {
          seaStarResult: Object.freeze({
            kind: seaStarResult.kind as 'proc' | 'noProc',
          }),
        }),
    ...(settlement === undefined
      ? {}
      : {
          settlement: Object.freeze({
            site: stringValue(settlement.site, `${label}.settlement.site`, MAX_OWNER_STRING),
            entry: stringValue(settlement.entry, `${label}.settlement.entry`, MAX_OWNER_STRING),
          }),
        }),
    ...(record.traitOffer === undefined
      ? {}
      : { traitOffer: traitOffer(record.traitOffer, `${label}.traitOffer`) }),
    ...(record.levelResolution === undefined
      ? {}
      : { levelResolution: levelResolution(record.levelResolution, `${label}.levelResolution`) }),
    ...(record.plannedHexNodeKeys === undefined
      ? {}
      : {
          plannedHexNodeKeys: Object.freeze(
            stringArray(record.plannedHexNodeKeys, `${label}.plannedHexNodeKeys`),
          ),
        }),
  });
}

export function equipResults(value: unknown, label: string) {
  const record = object(value, label);
  exact(record, [], ['jeweledPom', 'experimentalHammer', 'transcendentEmbryo'], label);
  const jeweledPom =
    record.jeweledPom === undefined ? undefined : object(record.jeweledPom, `${label}.jeweledPom`);
  if (jeweledPom !== undefined) exact(jeweledPom, ['traitKey'], ['rarity'], `${label}.jeweledPom`);
  const experimentalHammer =
    record.experimentalHammer === undefined
      ? undefined
      : object(record.experimentalHammer, `${label}.experimentalHammer`);
  if (experimentalHammer !== undefined) {
    if (experimentalHammer.kind === 'selected')
      exact(experimentalHammer, ['kind', 'traitKey'], [], `${label}.experimentalHammer`);
    else if (experimentalHammer.kind === 'exhausted')
      exact(experimentalHammer, ['kind'], [], `${label}.experimentalHammer`);
    else fail(`${label}.experimentalHammer.kind is unsupported`);
  }
  const transcendentEmbryo =
    record.transcendentEmbryo === undefined
      ? undefined
      : object(record.transcendentEmbryo, `${label}.transcendentEmbryo`);
  if (transcendentEmbryo !== undefined)
    exact(transcendentEmbryo, ['blessingKey', 'blessingValues'], [], `${label}.transcendentEmbryo`);
  return Object.freeze({
    ...(jeweledPom === undefined
      ? {}
      : {
          jeweledPom: Object.freeze({
            traitKey: stringValue(jeweledPom.traitKey, `${label}.jeweledPom.traitKey`),
            ...(jeweledPom.rarity === undefined
              ? {}
              : { rarity: stringValue(jeweledPom.rarity, `${label}.jeweledPom.rarity`) }),
          }),
        }),
    ...(experimentalHammer === undefined
      ? {}
      : {
          experimentalHammer: Object.freeze(
            experimentalHammer.kind === 'selected'
              ? {
                  kind: 'selected' as const,
                  traitKey: stringValue(
                    experimentalHammer.traitKey,
                    `${label}.experimentalHammer.traitKey`,
                  ),
                }
              : { kind: 'exhausted' as const },
          ),
        }),
    ...(transcendentEmbryo === undefined
      ? {}
      : {
          transcendentEmbryo: Object.freeze({
            blessingKey: stringValue(
              transcendentEmbryo.blessingKey,
              `${label}.transcendentEmbryo.blessingKey`,
            ),
            blessingValues: numberRecord(
              transcendentEmbryo.blessingValues,
              `${label}.transcendentEmbryo.blessingValues`,
            ),
          }),
        }),
  });
}

function optionReplacement(
  value: unknown,
  label: string,
):
  | NonNullable<Extract<ExecutionTraitOffer, { kind: 'traits' }>['options'][number]['replacement']>
  | undefined {
  if (value === undefined) return undefined;
  const replacement = object(value, label);
  exact(
    replacement,
    ['slot', 'replacedTraitKey', 'oldRarity', 'newTraitKey', 'requiredRarity'],
    ['levelBonus'],
    label,
  );
  return Object.freeze({
    slot: stringValue(replacement.slot, `${label}.slot`),
    replacedTraitKey: stringValue(replacement.replacedTraitKey, `${label}.replacedTraitKey`),
    oldRarity: stringValue(replacement.oldRarity, `${label}.oldRarity`),
    newTraitKey: stringValue(replacement.newTraitKey, `${label}.newTraitKey`),
    requiredRarity: stringValue(replacement.requiredRarity, `${label}.requiredRarity`),
    ...(replacement.levelBonus === undefined
      ? {}
      : { levelBonus: integer(replacement.levelBonus, `${label}.levelBonus`) }),
  });
}
