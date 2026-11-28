import { CHALLENGE_SWITCH_KINDS } from '../../catalog-schema';
import {
  EXECUTION_GUIDE_DOOR_LABEL,
  EXECUTION_GUIDE_EXIT_KEY,
  type ExecutionGuideIcons,
  type ExecutionGuideOrigin,
  type ExecutionGuidePlace,
  type ExecutionGuideQualifiers,
  type ExecutionGuideRow,
  type ExecutionGuideSubject,
  type ExecutionGuideVerb,
} from '../model';
import {
  MAX_OWNER_STRING,
  array,
  exact,
  fail,
  integer,
  object,
  oneOf,
  stringValue,
} from './primitives';

/** What a guide list's rows may name: its exact transactions and the Hub or side slots beside it. */
export interface GuideRowContext {
  readonly transactionOwners: ReadonlySet<string>;
  readonly hubSlotKeys: ReadonlySet<string>;
  /** The generated side slots of a main room. */
  readonly localSlotKeys: ReadonlySet<string>;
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
  'go',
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
type GuideObject = (typeof GUIDE_OBJECTS)[number];

/** The subjects each verb acts on, from the action inventory; `objects` bounds an object subject. */
const GUIDE_VERB_SUBJECTS: Readonly<
  Record<
    ExecutionGuideVerb,
    {
      readonly kinds: readonly ExecutionGuideSubject['kind'][];
      readonly objects?: readonly GuideObject[];
    }
  >
> = {
  collect: { kinds: ['reward', 'requiredDrop', 'shopItem'] },
  buy: { kinds: ['shopItem', 'reward'] },
  rush: { kinds: ['reward'] },
  sell: { kinds: ['trait'] },
  talkTo: { kinds: ['npc'] },
  use: { kinds: ['object'], objects: ['fountain', 'keepsakeRack', 'challengeSwitch'] },
  // A Fields cage is unlocked by its reward.
  unlock: { kinds: ['door', 'reward'] },
  // A screen reroll names its screen's reward, or the NPC whose offer it is.
  reroll: { kinds: ['reward', 'object', 'npc'], objects: ['stygianWell', 'purgingPool'] },
  // A Ship wheel offer is chosen; a door is gone through.
  choose: { kinds: ['reward'] },
  go: { kinds: ['door'] },
  goldify: { kinds: ['reward', 'shopItem'] },
  transform: { kinds: ['reward'] },
};

/** Whether a verb may act on a subject, as the inventory pairs them. */
function verbActsOn(verb: ExecutionGuideVerb, subject: ExecutionGuideSubject): boolean {
  const allowed = GUIDE_VERB_SUBJECTS[verb];
  if (!allowed.kinds.includes(subject.kind)) return false;
  return subject.kind !== 'object' || allowed.objects?.includes(subject.object) === true;
}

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

function guideSubject(
  value: unknown,
  context: GuideRowContext,
  label: string,
): ExecutionGuideSubject {
  const record = object(value, label);
  const kind = stringValue(record.kind, `${label}.kind`);
  const name = () => stringValue(record.name, `${label}.name`);
  const icon = () =>
    record.icon === undefined ? {} : { icon: guideIconKey(record.icon, `${label}.icon`) };
  switch (kind) {
    case 'reward':
      exact(record, ['kind', 'rewardType', 'name'], ['source', 'icon', 'mark'], label);
      return Object.freeze({
        kind,
        rewardType: stringValue(record.rewardType, `${label}.rewardType`),
        ...(record.source === undefined
          ? {}
          : { source: stringValue(record.source, `${label}.source`) }),
        name: name(),
        ...icon(),
        ...(record.mark === undefined ? {} : { mark: stringValue(record.mark, `${label}.mark`) }),
      });
    case 'requiredDrop':
      exact(record, ['kind', 'dropKey', 'name'], ['icon'], label);
      return Object.freeze({
        kind,
        dropKey: stringValue(record.dropKey, `${label}.dropKey`),
        name: name(),
        ...icon(),
      });
    case 'shopItem':
      exact(record, ['kind', 'itemKey', 'name'], ['icon'], label);
      return Object.freeze({
        kind,
        itemKey: stringValue(record.itemKey, `${label}.itemKey`),
        name: name(),
        ...icon(),
      });
    case 'trait':
      exact(record, ['kind', 'traitKey', 'name'], ['icon'], label);
      return Object.freeze({
        kind,
        traitKey: stringValue(record.traitKey, `${label}.traitKey`),
        name: name(),
        ...icon(),
      });
    case 'npc':
      exact(record, ['kind', 'npcKey', 'name'], ['icon'], label);
      return Object.freeze({
        kind,
        npcKey: stringValue(record.npcKey, `${label}.npcKey`),
        name: name(),
        ...icon(),
      });
    case 'object': {
      exact(record, ['kind', 'object', 'name'], ['switchKind', 'icon'], label);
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
        ...icon(),
      });
    }
    case 'door':
      if (record.additional !== undefined) {
        exact(record, ['kind', 'additional'], ['icon'], label);
        return Object.freeze({
          kind,
          additional: oneOf<'chaos' | 'zagreusContract'>(
            record.additional,
            ['chaos', 'zagreusContract'],
            `${label}.additional`,
          ),
          ...icon(),
        });
      }
      if (record.hubSlotKey !== undefined) {
        exact(record, ['kind', 'hubSlotKey'], ['roomNumber', 'miniboss', 'icon'], label);
        if (record.roomNumber !== undefined && record.miniboss !== undefined)
          fail(`${label} names a combat room's number or a miniboss room, not both`);
        if (record.miniboss !== undefined && record.miniboss !== true)
          fail(`${label}.miniboss must be true`);
        return Object.freeze({
          kind,
          hubSlotKey: hubSlotKey(record.hubSlotKey, context.hubSlotKeys, label),
          ...(record.roomNumber === undefined
            ? {}
            : { roomNumber: integer(record.roomNumber, `${label}.roomNumber`, 1) }),
          ...(record.miniboss === undefined ? {} : { miniboss: true as const }),
          ...icon(),
        });
      }
      if (record.localSlotKey !== undefined) {
        exact(record, ['kind', 'localSlotKey', 'label'], ['icon'], label);
        const localSlotKey = stringValue(record.localSlotKey, `${label}.localSlotKey`);
        if (!context.localSlotKeys.has(localSlotKey))
          fail(`${label}.localSlotKey must name a generated side slot`);
        const doorLabel = stringValue(record.label, `${label}.label`);
        if (!EXECUTION_GUIDE_DOOR_LABEL.test(doorLabel))
          fail(`${label}.label must be up to 12 characters of ASCII words`);
        return Object.freeze({ kind, localSlotKey, label: doorLabel, ...icon() });
      }
      exact(record, ['kind', 'index'], ['miniboss', 'icon'], label);
      if (record.miniboss !== undefined && record.miniboss !== true)
        fail(`${label}.miniboss must be true`);
      return Object.freeze({
        kind,
        index: integer(record.index, `${label}.index`, 1),
        ...(record.miniboss === undefined ? {} : { miniboss: true as const }),
        ...icon(),
      });
    default:
      fail(`${label}.kind is unsupported`);
  }
}

// An icon key names a game icon token, so it is a bare identifier.
const GUIDE_ICON_KEY = /^[A-Za-z0-9_]+$/;
// A GUI package texture name: backslash-separated segments, without an extension.
const GUIDE_ICON_TEXTURE = /^[A-Za-z0-9_]+(\\[A-Za-z0-9_]+)*$/;
/** At most the plan's guide icon table holds; the catalog declares fewer textures. */
const MAX_GUIDE_ICONS = 512;
/** How far past its frame a visible part declared wider than its art may reach. */
const MAX_GUIDE_ICON_PAD = 4096;

function guideIconKey(value: unknown, label: string): string {
  const key = stringValue(value, label, 128);
  if (!GUIDE_ICON_KEY.test(key)) fail(`${label} must be an identifier`);
  return key;
}

/** The plan's icon table; that its subjects name exactly its keys is a reference check. */
export function guideIcons(value: unknown, label: string): ExecutionGuideIcons {
  const record = object(value, label);
  const keys = Object.keys(record);
  if (keys.length > MAX_GUIDE_ICONS) fail(`${label} must hold at most ${MAX_GUIDE_ICONS} icons`);
  return Object.freeze(
    Object.fromEntries(
      keys.map((key) => {
        const iconLabel = `${label}.${guideIconKey(key, `${label} key`)}`;
        const icon = object(record[key], iconLabel);
        exact(
          icon,
          ['texture', 'visibleHeight', 'visibleWidth', 'padLeft', 'padRight'],
          [],
          iconLabel,
        );
        const texture = stringValue(icon.texture, `${iconLabel}.texture`);
        if (!GUIDE_ICON_TEXTURE.test(texture))
          fail(`${iconLabel}.texture must be a GUI texture path`);
        const visibleWidth = integer(icon.visibleWidth, `${iconLabel}.visibleWidth`, 1);
        const padLeft = integer(icon.padLeft, `${iconLabel}.padLeft`, -MAX_GUIDE_ICON_PAD);
        const padRight = integer(icon.padRight, `${iconLabel}.padRight`, -MAX_GUIDE_ICON_PAD);
        if (padLeft + visibleWidth + padRight < 1)
          fail(`${iconLabel} must have a frame at least 1 pixel wide`);
        return [
          key,
          Object.freeze({
            texture,
            visibleHeight: integer(icon.visibleHeight, `${iconLabel}.visibleHeight`, 1),
            visibleWidth,
            padLeft,
            padRight,
          }),
        ];
      }),
    ),
  );
}

function hubSlotKey(value: unknown, hubSlotKeys: ReadonlySet<string>, label: string): string {
  const key = stringValue(value, `${label}.hubSlotKey`);
  if (!hubSlotKeys.has(key)) fail(`${label}.hubSlotKey must name a Hub slot`);
  return key;
}

function guideOrigin(value: unknown, label: string): ExecutionGuideOrigin {
  const record = object(value, label);
  const kind = oneOf<(typeof GUIDE_ORIGINS)[number]>(record.kind, GUIDE_ORIGINS, `${label}.kind`);
  if (kind === 'trait') {
    exact(record, ['kind', 'traitKey', 'name'], [], label);
    return Object.freeze({
      kind,
      traitKey: stringValue(record.traitKey, `${label}.traitKey`),
      name: stringValue(record.name, `${label}.name`),
    });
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

/** A qualifier naming one catalog thing: its key under `keyField` and its short name. */
function namedKey<const Key extends string>(
  value: unknown,
  keyField: Key,
  label: string,
): Readonly<Record<Key | 'name', string>> {
  const record = object(value, label);
  exact(record, [keyField, 'name'], [], label);
  return Object.freeze({
    [keyField]: stringValue(record[keyField], `${label}.${keyField}`),
    name: stringValue(record.name, `${label}.name`),
  }) as Readonly<Record<Key | 'name', string>>;
}

function guidePlace(
  value: unknown,
  { hubSlotKeys }: GuideRowContext,
  label: string,
): ExecutionGuidePlace {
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
    case 'hubSlot':
      exact(record, ['kind', 'hubSlotKey'], [], label);
      return Object.freeze({ kind, hubSlotKey: hubSlotKey(record.hubSlotKey, hubSlotKeys, label) });
    default:
      fail(`${label}.kind is unsupported`);
  }
}

function guideQualifiers(
  value: unknown,
  context: GuideRowContext,
  label: string,
): ExecutionGuideQualifiers {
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
      'keepsake',
      'pickupName',
      'result',
      'rewards',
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
    ...optional('place', (value, path) => guidePlace(value, context, path)),
    ...optional('devotionRole', (value, path) =>
      oneOf<'chosen' | 'spurned'>(value, ['chosen', 'spurned'], path),
    ),
    ...optional('quality', (value, path) => oneOf<'boosted'>(value, ['boosted'], path)),
    ...optional('hiddenGod', (value, path) => namedKey(value, 'source', path)),
    ...optional('phialTrait', (value, path) => namedKey(value, 'traitKey', path)),
    ...optional('keepsake', (value, path) => {
      const record = object(value, path);
      const { icon, ...keepsake } = record;
      const named = namedKey(keepsake, 'keepsakeKey', path);
      return icon === undefined
        ? named
        : Object.freeze({ ...named, icon: guideIconKey(icon, `${path}.icon`) });
    }),
    ...optional('pickupName', (value, path) => stringValue(value, path)),
    ...optional('result', (value, path) => guideSubject(value, context, path)),
    ...optional('rewards', (value, path) => {
      const rewards = array(value, path).map((reward, index) =>
        guideSubject(reward, context, `${path}[${index}]`),
      );
      if (
        rewards.length === 0 ||
        rewards.some((reward) => reward.kind !== 'reward' && reward.kind !== 'requiredDrop')
      )
        fail(`${path} must name one or more rewards`);
      return Object.freeze(rewards);
    }),
  }) as ExecutionGuideQualifiers;
}

/** An ordered guide list: room or Hub actions told as a verb, subject and qualifiers. */
export function guideRows(
  value: unknown,
  context: GuideRowContext,
  label: string,
): readonly ExecutionGuideRow[] {
  const rows = array(value, label);
  const keys = new Set<string>();
  return Object.freeze(
    rows.map((value, index): ExecutionGuideRow => {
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
      if (transactionOwner !== undefined && !context.transactionOwners.has(transactionOwner))
        fail(`${rowLabel}.transactionOwner must name one occurrence transaction`);
      const verb = oneOf<ExecutionGuideVerb>(record.verb, GUIDE_VERBS, `${rowLabel}.verb`);
      const subject = guideSubject(record.subject, context, `${rowLabel}.subject`);
      if (!verbActsOn(verb, subject)) fail(`${rowLabel}.subject is not one ${verb} acts on`);
      if (key === EXECUTION_GUIDE_EXIT_KEY && verb !== 'go')
        fail(`${rowLabel} must go through a door`);
      const qualifiers = guideQualifiers(record.qualifiers, context, `${rowLabel}.qualifiers`);
      if ((verb === 'goldify') !== (qualifiers.pickupName !== undefined))
        fail(`${rowLabel} must name its pickup exactly when it goldifies`);
      // A door the game draws nothing on has no choice row.
      if (
        key === EXECUTION_GUIDE_EXIT_KEY &&
        subject.icon === undefined &&
        (qualifiers.rewards?.length ?? 0) === 0
      )
        fail(`${rowLabel} must go through a door that shows a reward or preview`);
      return Object.freeze({
        key,
        verb,
        subject,
        qualifiers,
        ...(transactionOwner === undefined ? {} : { transactionOwner }),
      });
    }),
  );
}
