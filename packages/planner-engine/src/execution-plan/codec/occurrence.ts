import { CHALLENGE_SWITCH_KINDS } from '../../catalog-schema';
import type {
  ExecutionGuideOrigin,
  ExecutionGuidePlace,
  ExecutionGuideQualifiers,
  ExecutionGuideSubject,
  ExecutionGuideVerb,
  ExecutionRoomGuideRow,
  ExecutionAnomalyReplacement,
  ExecutionBiomeKey,
  ExecutionOccurrence,
  ExecutionReroll,
  ExecutionRerollTarget,
  ExecutionRoomExitConformanceFactKind,
} from '../model';
import {
  MAX_OWNER_STRING,
  array,
  booleanValue,
  exact,
  fail,
  integer,
  numberValue,
  object,
  oneOf,
  stringArray,
  stringValue,
} from './primitives';
import type { ExecutionFieldsLayout } from '../model';
import { runState } from './diagnostics';
import { doors } from './doors';
import { overview } from './overview';
import { timeline } from './timeline';
import { reward } from './rewards';

function validateRewardWheelProduct(
  occurrence: Pick<
    ExecutionOccurrence,
    'id' | 'owner' | 'biomeKey' | 'kind' | 'overview' | 'timeline' | 'rerolls'
  >,
  label: string,
): void {
  const wheels = occurrence.overview.rewardWheels ?? [];
  const combatPhases = occurrence.overview.encounterPhases.filter(
    (phase) => phase.slotKey !== 'Intro' && phase.kind === 'combat',
  );
  // Whether a Ship room publishes its wheels at all depends on route selection.
  if (
    (occurrence.kind === 'ShipEncounter' &&
      wheels.length !== 0 &&
      wheels.length !== combatPhases.length) ||
    (occurrence.kind !== 'ShipEncounter' && wheels.length > 0)
  )
    fail(`${label}.overview.rewardWheels must match the Ship encounter phases`);
  const wheelChoiceCount = occurrence.timeline.transactions.filter(
    (transaction) => transaction.kind === 'chooseRewardWheel',
  ).length;
  const isWheelOfferOwner = (owner: string) => {
    try {
      const parsed = JSON.parse(owner) as unknown;
      return Array.isArray(parsed) && parsed[0] === 'rewardWheelOffer';
    } catch {
      return false;
    }
  };
  const wheelAcquisitionCount = occurrence.timeline.transactions.filter(
    (transaction) =>
      transaction.kind === 'acquisition' &&
      (isWheelOfferOwner(transaction.sourceOwner) || isWheelOfferOwner(transaction.owner)),
  ).length;
  if (wheelChoiceCount !== wheels.length || wheelAcquisitionCount > wheels.length)
    fail(`${label}.overview.rewardWheels is disconnected from its timeline product`);
  if (wheels.length === 0) return;

  let routeKey: string;
  try {
    const owner = JSON.parse(occurrence.owner) as unknown;
    if (
      !Array.isArray(owner) ||
      owner.length !== 4 ||
      owner[0] !== 'occurrence' ||
      typeof owner[1] !== 'string' ||
      owner[2] !== occurrence.biomeKey ||
      owner[3] !== occurrence.id
    )
      throw new Error('mismatch');
    routeKey = owner[1];
  } catch {
    fail(`${label}.owner cannot identify its reward-wheel phases`);
  }

  const sameReward = (left: unknown, right: unknown) =>
    JSON.stringify(left) === JSON.stringify(right);
  let matchedAcquisitionCount = 0;
  for (const wheel of wheels) {
    const phase = occurrence.overview.encounterPhases.filter(
      (candidate) =>
        candidate.slotKey === wheel.phaseKey &&
        candidate.slotKey !== 'Intro' &&
        candidate.kind === 'combat',
    );
    if (phase.length !== 1)
      fail(`${label}.overview.rewardWheels.${wheel.wheelKey} must name one active combat phase`);
    const expectedPhaseOwner = JSON.stringify([
      'encounterPhase',
      routeKey,
      occurrence.biomeKey,
      { kind: 'occurrence', occurrenceId: occurrence.id },
      wheel.phaseKey,
    ]);
    if (wheel.phaseOwner !== expectedPhaseOwner)
      fail(`${label}.overview.rewardWheels.${wheel.wheelKey} has a mismatched phase owner`);

    const expectedChoiceOwner = JSON.stringify([
      'rewardWheel',
      routeKey,
      occurrence.biomeKey,
      occurrence.id,
      wheel.wheelKey,
    ]);
    const choices = occurrence.timeline.transactions.filter(
      (transaction) =>
        transaction.kind === 'chooseRewardWheel' &&
        transaction.owner === expectedChoiceOwner &&
        transaction.wheelKey === wheel.wheelKey &&
        transaction.pickedOfferKey === wheel.pickedOfferKey &&
        transaction.window.kind === 'shipPreCombat' &&
        transaction.window.wheelKey === wheel.wheelKey,
    );
    if (choices.length !== 1)
      fail(`${label}.overview.rewardWheels.${wheel.wheelKey} must match one wheel choice`);

    // The wheel publishes its first draws; a rerolled pick acquires its last reroll.
    const lastReroll = (occurrence.rerolls ?? []).findLast(
      ({ target }) =>
        target.kind === 'wheelOffer' &&
        target.wheelKey === wheel.wheelKey &&
        target.offerKey === wheel.pickedOfferKey,
    );
    const picked =
      lastReroll ?? wheel.offers.find((offer) => offer.offerKey === wheel.pickedOfferKey)!;
    const expectedAcquisitionOwner = JSON.stringify([
      'rewardWheelOffer',
      routeKey,
      occurrence.biomeKey,
      occurrence.id,
      wheel.wheelKey,
      wheel.pickedOfferKey,
    ]);
    const acquisitions = occurrence.timeline.transactions.filter(
      (transaction) =>
        transaction.kind === 'acquisition' &&
        transaction.owner === expectedAcquisitionOwner &&
        transaction.sourceOwner === expectedAcquisitionOwner &&
        transaction.producerLifecycleKey === picked.reward.producerLifecycleKey &&
        sameReward(transaction.reward, picked.reward) &&
        transaction.window.kind === 'shipPostCombat' &&
        transaction.window.wheelKey === wheel.wheelKey,
    );
    if (acquisitions.length > 1)
      fail(`${label}.overview.rewardWheels.${wheel.wheelKey} must match one picked acquisition`);
    // A selected reward destroyed by Time Piece has no execution acquisition.
    if (acquisitions.length === 0) continue;
    matchedAcquisitionCount += acquisitions.length;
    if (
      !occurrence.timeline.dependencies.some(
        (dependency) =>
          dependency.owner === acquisitions[0]!.owner &&
          dependency.afterOwner === choices[0]!.owner,
      )
    )
      fail(`${label}.overview.rewardWheels.${wheel.wheelKey} is missing its choice dependency`);
  }
  if (matchedAcquisitionCount !== wheelAcquisitionCount)
    fail(`${label}.overview.rewardWheels has an unmatched picked acquisition`);
}

function validateFieldsCageSlots(
  layout: ExecutionFieldsLayout,
  encounterPhases: readonly { readonly slotKey: string; readonly encounterKey: string }[],
  label: string,
): void {
  const activeCagePhases = encounterPhases.filter((phase) => /^Cage\d+$/.test(phase.slotKey));
  activeCagePhases.forEach((phase, index) => {
    if (phase.slotKey !== `Cage${String(index + 1).padStart(2, '0')}`)
      fail(`${label}.cagePoints must use canonical ordered cage slots`);
  });
  // Every active cage stands on its point, in cage order.
  if (
    layout.cagePoints.length !== activeCagePhases.length ||
    layout.cagePoints.some((point, index) => point.slotKey !== `cage${index + 1}`)
  )
    fail(`${label}.cagePoints must use canonical ordered cage slots`);
  const nemesis = encounterPhases.some((phase) => phase.encounterKey === 'NemesisRandomEvent');
  if (nemesis && layout.nemesisPointId === undefined)
    fail(`${label}.nemesisPointId is required for a planned Nemesis`);
  if (!nemesis && layout.nemesisPointId !== undefined)
    fail(`${label}.nemesisPointId requires a NemesisRandomEvent phase`);
}

function validateShopTransactionOwners(
  occurrence: Pick<ExecutionOccurrence, 'overview' | 'timeline'>,
  label: string,
): void {
  const owners =
    occurrence.overview.shop?.offers.flatMap((offer) =>
      offer.transactionOwner === undefined ? [] : [offer.transactionOwner],
    ) ?? [];
  if (new Set(owners).size !== owners.length)
    fail(`${label}.overview.shop.offers has duplicate transaction owners`);
  for (const owner of owners) {
    if (
      occurrence.timeline.transactions.filter((transaction) => transaction.owner === owner)
        .length !== 1
    )
      fail(`${label}.overview.shop transaction owner must name one occurrence transaction`);
  }
}

/** Every press names a published door, cage or wheel offer of its own room. */
function validateRerollTargets(
  occurrence: Pick<ExecutionOccurrence, 'doors' | 'overview' | 'rerolls'>,
  label: string,
): void {
  const doorTargets = occurrence.doors.kind === 'batch' ? occurrence.doors.targets : [];
  (occurrence.rerolls ?? []).forEach(({ target }, index) => {
    const resolved =
      target.kind === 'wheelOffer'
        ? (occurrence.overview.rewardWheels ?? []).some(
            (wheel) =>
              wheel.wheelKey === target.wheelKey &&
              wheel.offers.some((offer) => offer.offerKey === target.offerKey),
          )
        : (() => {
            const door = doorTargets.findLast((candidate) => candidate.exitKey === target.exitKey);
            if (door === undefined) return false;
            return (
              target.kind === 'door' ||
              (door.cageRewards !== undefined && target.cageIndex <= door.cageRewards.length)
            );
          })();
    if (!resolved) fail(`${label}.rerolls[${index}].target must name a published target`);
  });
}

export function rerollTarget(value: unknown, label: string): ExecutionRerollTarget {
  const record = object(value, label);
  const kind = stringValue(record.kind, `${label}.kind`);
  switch (kind) {
    case 'door':
      exact(record, ['kind', 'exitKey'], [], label);
      return Object.freeze({ kind, exitKey: stringValue(record.exitKey, `${label}.exitKey`) });
    case 'cage':
      exact(record, ['kind', 'exitKey', 'cageIndex'], [], label);
      return Object.freeze({
        kind,
        exitKey: stringValue(record.exitKey, `${label}.exitKey`),
        cageIndex: integer(record.cageIndex, `${label}.cageIndex`, 1),
      });
    case 'wheelOffer':
      exact(record, ['kind', 'wheelKey', 'offerKey'], [], label);
      return Object.freeze({
        kind,
        wheelKey: stringValue(record.wheelKey, `${label}.wheelKey`),
        offerKey: stringValue(record.offerKey, `${label}.offerKey`),
      });
    default:
      fail(`${label}.kind is unsupported`);
  }
}

/** A planned pool remainder; an over-spent plan may enter a room below zero. */
function rerollPool(value: unknown, label: string): number {
  const pool = numberValue(value, label);
  if (!Number.isInteger(pool)) fail(`${label} must be an integer`);
  return pool;
}

function rerolls(value: unknown, label: string): readonly ExecutionReroll[] {
  const rows = array(value, label);
  if (rows.length === 0) fail(`${label} must be absent when empty`);
  const owners = new Set<string>();
  return Object.freeze(
    rows.map((entry, index) => {
      const rowLabel = `${label}[${index}]`;
      const record = object(entry, rowLabel);
      exact(record, ['owner', 'target', 'reward'], [], rowLabel);
      const owner = stringValue(record.owner, `${rowLabel}.owner`, MAX_OWNER_STRING);
      if (owners.has(owner)) fail(`${label} has duplicate reroll owner`);
      owners.add(owner);
      return Object.freeze({
        owner,
        target: rerollTarget(record.target, `${rowLabel}.target`),
        reward: reward(record.reward, `${rowLabel}.reward`),
      });
    }),
  );
}

const GUIDE_VERBS = [
  'collect',
  'buy',
  'rush',
  'sell',
  'talkTo',
  'use',
  'unlock',
  'reroll',
  'choose',
  'goldify',
  'transform',
] as const;
const GUIDE_OBJECTS = [
  'fountain',
  'keepsakeRack',
  'stygianWell',
  'purgingPool',
  'challengeSwitch',
] as const;
const GUIDE_ORIGINS = [
  'trait',
  'echo',
  'artificer',
  'seaStar',
  'nemesisEvent',
  'erisGift',
  'challengeSwitch',
  'heraclesBounty',
  'hermesShrineDelivery',
  'travelDeal',
] as const;

function guideSubject(value: unknown, label: string): ExecutionGuideSubject {
  const record = object(value, label);
  const kind = stringValue(record.kind, `${label}.kind`);
  const name = () => stringValue(record.name, `${label}.name`);
  switch (kind) {
    case 'reward':
      exact(record, ['kind', 'rewardType', 'name'], ['source'], label);
      return Object.freeze({
        kind,
        rewardType: stringValue(record.rewardType, `${label}.rewardType`),
        ...(record.source === undefined
          ? {}
          : { source: stringValue(record.source, `${label}.source`) }),
        name: name(),
      });
    case 'requiredDrop':
      exact(record, ['kind', 'dropKey', 'name'], [], label);
      return Object.freeze({
        kind,
        dropKey: stringValue(record.dropKey, `${label}.dropKey`),
        name: name(),
      });
    case 'shopItem':
      exact(record, ['kind', 'itemKey', 'name'], [], label);
      return Object.freeze({
        kind,
        itemKey: stringValue(record.itemKey, `${label}.itemKey`),
        name: name(),
      });
    case 'trait':
      exact(record, ['kind', 'traitKey', 'name'], [], label);
      return Object.freeze({
        kind,
        traitKey: stringValue(record.traitKey, `${label}.traitKey`),
        name: name(),
      });
    case 'npc':
      exact(record, ['kind', 'npcKey', 'name'], [], label);
      return Object.freeze({
        kind,
        npcKey: stringValue(record.npcKey, `${label}.npcKey`),
        name: name(),
      });
    case 'object': {
      exact(record, ['kind', 'object', 'name'], ['switchKind'], label);
      const objectKey = oneOf<(typeof GUIDE_OBJECTS)[number]>(
        record.object,
        GUIDE_OBJECTS,
        `${label}.object`,
      );
      if ((objectKey === 'challengeSwitch') !== (record.switchKind !== undefined))
        fail(`${label}.switchKind names exactly a challenge switch's kind`);
      return Object.freeze({
        kind,
        object: objectKey,
        ...(record.switchKind === undefined
          ? {}
          : {
              switchKind: oneOf<import('../../catalog-schema').ChallengeSwitchKind>(
                record.switchKind,
                CHALLENGE_SWITCH_KINDS,
                `${label}.switchKind`,
              ),
            }),
        name: name(),
      });
    }
    case 'door':
      if (record.additional !== undefined) {
        exact(record, ['kind', 'additional'], [], label);
        return Object.freeze({
          kind,
          additional: oneOf<'chaos' | 'zagreusContract'>(
            record.additional,
            ['chaos', 'zagreusContract'],
            `${label}.additional`,
          ),
        });
      }
      exact(record, ['kind', 'index'], [], label);
      return Object.freeze({ kind, index: integer(record.index, `${label}.index`, 1) });
    default:
      fail(`${label}.kind is unsupported`);
  }
}

function guideOrigin(value: unknown, label: string): ExecutionGuideOrigin {
  const record = object(value, label);
  const kind = oneOf<(typeof GUIDE_ORIGINS)[number]>(record.kind, GUIDE_ORIGINS, `${label}.kind`);
  if (kind === 'trait') {
    exact(record, ['kind', 'traitKey'], [], label);
    return Object.freeze({ kind, traitKey: stringValue(record.traitKey, `${label}.traitKey`) });
  }
  if (kind === 'echo') {
    exact(record, ['kind', 'effect'], [], label);
    return Object.freeze({
      kind,
      effect: oneOf<'lastReward' | 'doubleShop'>(
        record.effect,
        ['lastReward', 'doubleShop'],
        `${label}.effect`,
      ),
    });
  }
  exact(record, ['kind'], [], label);
  return Object.freeze({ kind });
}

function guidePlace(value: unknown, label: string): ExecutionGuidePlace {
  const record = object(value, label);
  const kind = stringValue(record.kind, `${label}.kind`);
  switch (kind) {
    case 'cage':
    case 'optional':
    case 'door':
      exact(record, ['kind', 'index'], [], label);
      return Object.freeze({ kind, index: integer(record.index, `${label}.index`, 1) });
    case 'wheel':
      exact(record, ['kind', 'wheelKey'], [], label);
      return Object.freeze({ kind, wheelKey: stringValue(record.wheelKey, `${label}.wheelKey`) });
    case 'wheelOffer':
      exact(record, ['kind', 'wheelKey', 'offerKey'], [], label);
      return Object.freeze({
        kind,
        wheelKey: stringValue(record.wheelKey, `${label}.wheelKey`),
        offerKey: stringValue(record.offerKey, `${label}.offerKey`),
      });
    case 'doorCage':
      exact(record, ['kind', 'door', 'cage'], [], label);
      return Object.freeze({
        kind,
        door: integer(record.door, `${label}.door`, 1),
        cage: integer(record.cage, `${label}.cage`, 1),
      });
    default:
      fail(`${label}.kind is unsupported`);
  }
}

function guideQualifiers(value: unknown, label: string): ExecutionGuideQualifiers {
  const record = object(value, label);
  exact(
    record,
    [],
    [
      'slot',
      'roll',
      'outcome',
      'origin',
      'place',
      'devotionRole',
      'quality',
      'hiddenGod',
      'phialTrait',
      'keepsakeKey',
      'result',
    ],
    label,
  );
  const optional = <T>(key: string, parse: (value: unknown, label: string) => T) =>
    record[key] === undefined ? {} : { [key]: parse(record[key], `${label}.${key}`) };
  return Object.freeze({
    ...optional('slot', (value, path) => integer(value, path, 1)),
    ...optional('roll', (value, path) => integer(value, path, 2)),
    ...optional('outcome', (value, path) =>
      oneOf<'left' | 'finished' | 'hitless' | 'failed'>(
        value,
        ['left', 'finished', 'hitless', 'failed'],
        path,
      ),
    ),
    ...optional('origin', guideOrigin),
    ...optional('place', guidePlace),
    ...optional('devotionRole', (value, path) =>
      oneOf<'chosen' | 'spurned'>(value, ['chosen', 'spurned'], path),
    ),
    ...optional('quality', (value, path) => oneOf<'boosted'>(value, ['boosted'], path)),
    ...optional('hiddenGod', stringValue),
    ...optional('phialTrait', stringValue),
    ...optional('keepsakeKey', stringValue),
    ...optional('result', guideSubject),
  }) as ExecutionGuideQualifiers;
}

function roomGuide(value: unknown, timelineValue: ExecutionOccurrence['timeline'], label: string) {
  const rows = array(value, label);
  const keys = new Set<string>();
  const transactionOwners = new Set(
    timelineValue.transactions.map((transaction) => transaction.owner),
  );
  return Object.freeze(
    rows.map((value, index): ExecutionRoomGuideRow => {
      const rowLabel = `${label}[${index}]`;
      const record = object(value, rowLabel);
      exact(record, ['key', 'verb', 'subject', 'qualifiers'], ['transactionOwner'], rowLabel);
      const key = stringValue(record.key, `${rowLabel}.key`, MAX_OWNER_STRING);
      if (keys.has(key)) fail(`${label} has duplicate action key`);
      keys.add(key);
      const transactionOwner =
        record.transactionOwner === undefined
          ? undefined
          : stringValue(record.transactionOwner, `${rowLabel}.transactionOwner`, MAX_OWNER_STRING);
      if (transactionOwner !== undefined && !transactionOwners.has(transactionOwner))
        fail(`${rowLabel}.transactionOwner must name one occurrence transaction`);
      return Object.freeze({
        key,
        verb: oneOf<ExecutionGuideVerb>(record.verb, GUIDE_VERBS, `${rowLabel}.verb`),
        subject: guideSubject(record.subject, `${rowLabel}.subject`),
        qualifiers: guideQualifiers(record.qualifiers, `${rowLabel}.qualifiers`),
        ...(transactionOwner === undefined ? {} : { transactionOwner }),
      });
    }),
  );
}

export function occurrence(value: unknown, index: number): ExecutionOccurrence {
  const label = `occurrences[${index}]`;
  const record = object(value, label);
  exact(
    record,
    ['id', 'owner', 'biomeKey', 'gameName', 'kind', 'overview', 'timeline', 'roomGuide', 'doors'],
    [
      'anomaly',
      'roomExitConformance',
      'diagnostics',
      'suppressedNpcShopping',
      'rerolls',
      'rerollPoolAtEntry',
    ],
    label,
  );
  const suppressedNpcShopping =
    record.suppressedNpcShopping === undefined
      ? undefined
      : array(record.suppressedNpcShopping, `${label}.suppressedNpcShopping`).map((value) => {
          if (value !== 'Nemesis' && value !== 'Heracles')
            fail(`${label}.suppressedNpcShopping has an unsupported family`);
          return value as 'Nemesis' | 'Heracles';
        });
  if (
    suppressedNpcShopping !== undefined &&
    new Set(suppressedNpcShopping).size !== suppressedNpcShopping.length
  )
    fail(`${label}.suppressedNpcShopping has duplicate families`);
  const anomaly =
    record.anomaly === undefined ? undefined : object(record.anomaly, `${label}.anomaly`);
  if (anomaly !== undefined)
    exact(anomaly, ['replacedRoomGameName', 'success'], [], `${label}.anomaly`);
  const parsedAnomaly: ExecutionAnomalyReplacement | undefined =
    anomaly === undefined
      ? undefined
      : Object.freeze({
          replacedRoomGameName: stringValue(
            anomaly.replacedRoomGameName,
            `${label}.anomaly.replacedRoomGameName`,
          ),
          success: booleanValue(anomaly.success, `${label}.anomaly.success`),
        });
  const diagnostics =
    record.diagnostics === undefined
      ? undefined
      : object(record.diagnostics, `${label}.diagnostics`);
  if (diagnostics !== undefined)
    exact(diagnostics, [], ['roomEntered', 'beforeRoomExit'], `${label}.diagnostics`);
  const conformance =
    record.roomExitConformance === undefined
      ? undefined
      : object(record.roomExitConformance, `${label}.roomExitConformance`);
  if (conformance !== undefined) exact(conformance, ['facts'], [], `${label}.roomExitConformance`);
  const allowedConformanceKinds = new Set<ExecutionRoomExitConformanceFactKind>([
    'traitInventory',
    'elementCounts',
    'steadyGrowth',
    'chaos',
    'keepsakeEffects',
    'rewardPriorities',
    'pathOfStars',
    'forfeit',
    'stygianWell',
    'keepsakes',
    'equipment',
    'arcana',
    'vows',
    'chaosValues',
    'hexNodes',
  ]);
  const conformanceFacts =
    conformance === undefined
      ? undefined
      : array(conformance.facts, `${label}.roomExitConformance.facts`).map((value, factIndex) => {
          const factLabel = `${label}.roomExitConformance.facts[${factIndex}]`;
          const fact = object(value, factLabel);
          const kind = stringValue(
            fact.kind,
            `${factLabel}.kind`,
          ) as ExecutionRoomExitConformanceFactKind;
          if (!allowedConformanceKinds.has(kind)) fail(`${factLabel}.kind is unsupported`);
          if (kind !== 'traitInventory') {
            exact(fact, ['kind'], [], factLabel);
            return Object.freeze({ kind });
          }
          exact(fact, ['kind'], ['absentTraitKeys'], factLabel);
          if (fact.absentTraitKeys === undefined) return Object.freeze({ kind });
          const absentTraitKeys = stringArray(fact.absentTraitKeys, `${factLabel}.absentTraitKeys`);
          if (
            absentTraitKeys.length === 0 ||
            new Set(absentTraitKeys).size !== absentTraitKeys.length
          )
            fail(`${factLabel}.absentTraitKeys must be nonempty and distinct`);
          return Object.freeze({ kind, absentTraitKeys: Object.freeze([...absentTraitKeys]) });
        });
  const parsedOverview = overview(record.overview, `${label}.overview`);
  const hasFieldsLayout = parsedOverview.fields !== undefined;
  if (
    (record.kind === 'FieldsEncounter' && record.biomeKey !== 'H') ||
    (hasFieldsLayout && record.kind !== 'FieldsEncounter')
  )
    fail(`${label}.overview.fields is only valid for H Fields encounters`);
  if (parsedOverview.fields !== undefined)
    validateFieldsCageSlots(
      parsedOverview.fields,
      parsedOverview.encounterPhases,
      `${label}.overview.fields`,
    );
  const biomeKey = stringValue(record.biomeKey, `${label}.biomeKey`);
  if (!['F', 'G', 'H', 'I', 'N', 'O', 'P', 'Q'].includes(biomeKey))
    fail(`${label}.biomeKey is unsupported`);
  const parsedTimeline = timeline(record.timeline, `${label}.timeline`);
  const parsedRoomGuide = roomGuide(record.roomGuide, parsedTimeline, `${label}.roomGuide`);
  for (const [rowIndex, row] of parsedRoomGuide.entries())
    if (
      row.subject.kind === 'requiredDrop' &&
      row.subject.dropKey !== parsedOverview.requiredReward?.consumableKey
    )
      fail(
        `${label}.roomGuide[${rowIndex}].subject.dropKey must be the overview's required reward`,
      );
  const parsed = Object.freeze({
    ...(suppressedNpcShopping === undefined
      ? {}
      : { suppressedNpcShopping: Object.freeze(suppressedNpcShopping) }),
    id: stringValue(record.id, `${label}.id`, 256),
    owner: stringValue(record.owner, `${label}.owner`, MAX_OWNER_STRING),
    biomeKey: biomeKey as ExecutionBiomeKey,
    gameName: stringValue(record.gameName, `${label}.gameName`),
    kind: stringValue(record.kind, `${label}.kind`),
    ...(parsedAnomaly === undefined ? {} : { anomaly: parsedAnomaly }),
    overview: parsedOverview,
    timeline: parsedTimeline,
    roomGuide: parsedRoomGuide,
    ...(record.rerolls === undefined
      ? {}
      : { rerolls: rerolls(record.rerolls, `${label}.rerolls`) }),
    ...(record.rerollPoolAtEntry === undefined
      ? {}
      : { rerollPoolAtEntry: rerollPool(record.rerollPoolAtEntry, `${label}.rerollPoolAtEntry`) }),
    doors: doors(record.doors, `${label}.doors`),
    ...(conformanceFacts === undefined
      ? {}
      : { roomExitConformance: Object.freeze({ facts: Object.freeze(conformanceFacts) }) }),
    ...(diagnostics === undefined
      ? {}
      : {
          diagnostics: Object.freeze({
            ...(diagnostics.roomEntered === undefined
              ? {}
              : {
                  roomEntered: runState(
                    diagnostics.roomEntered,
                    `${label}.diagnostics.roomEntered`,
                  ),
                }),
            ...(diagnostics.beforeRoomExit === undefined
              ? {}
              : {
                  beforeRoomExit: runState(
                    diagnostics.beforeRoomExit,
                    `${label}.diagnostics.beforeRoomExit`,
                  ),
                }),
          }),
        }),
  });
  validateShopTransactionOwners(parsed, label);
  validateRerollTargets(parsed, label);
  validateRewardWheelProduct(parsed, label);
  return parsed;
}
