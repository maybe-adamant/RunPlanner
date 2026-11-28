import { semanticAddressKey } from '../../authored-project/addresses';
import { routeRoomDeclaration } from '../../authored-project/route-profile';
import { roomActionKey } from '../../authored-project/room-actions/key';
import { STYGIAN_WELL_SHOP_PROFILE_KEY, type Catalog } from '../../catalog-schema';
import {
  hubActionPhrases,
  localVisitPhrases,
  roomActionPhrases,
  type ActionPhrase,
  type ActionQualifiers,
  type ActionSubject,
} from '../../simulation/evaluation/action-phrases';
import type { PublishedBiomeEvaluation } from '../../simulation/evaluation/evaluation-products';
import type {
  CanonicalAuthoredRoom,
  CanonicalBatch,
  CanonicalHubDecision,
  CanonicalHubVisit,
} from '../../simulation/materialization';
import {
  EXECUTION_GUIDE_EXIT_KEY,
  type ExecutionGuideQualifiers,
  type ExecutionGuideSubject,
  type ExecutionGuideRow,
  type ExecutionTimelineTransaction,
} from '../model';
import { completeFrontier } from './support';
import { executionScreenRerollCount, executionScreenRerollKey } from '../graph-validation';
import { ExecutionCompilerError as CompilerError } from '../assembler-errors';

const named = (
  declaration: { readonly label: string; readonly shortLabel?: string } | undefined,
) => (declaration === undefined ? undefined : (declaration.shortLabel ?? declaration.label));

/** A subject as the wire carries it: its keys and, where the catalog names it, its short name. */
function guideSubject(
  catalog: Catalog,
  subject: ActionSubject,
  where: string,
): ExecutionGuideSubject {
  const name = (value: string | undefined): string => {
    if (value === undefined)
      throw new CompilerError('executionCoverageMissing', `${where} names an undeclared subject`);
    return value;
  };
  switch (subject.kind) {
    case 'reward': {
      // A boon, Trial or Hermes reward is named by its god's reward type.
      const rewardType = subject.source ?? subject.rewardType;
      return Object.freeze({
        ...subject,
        name: name(named(catalog.rewards.rewardTypes.byKey[rewardType])),
      });
    }
    case 'requiredDrop':
      return Object.freeze({
        ...subject,
        name: name(named(catalog.requiredRewardDrops.byKey[subject.dropKey])),
      });
    case 'shopItem':
      return Object.freeze({
        ...subject,
        name: name(
          named(
            catalog.rewards.shops.byKey[STYGIAN_WELL_SHOP_PROFILE_KEY]?.groups.values
              .flatMap((group) => group.options.values)
              .find((option) => option.key === subject.itemKey),
          ),
        ),
      });
    case 'trait':
      return Object.freeze({
        ...subject,
        name: name(named(catalog.traits.byKey[subject.traitKey])),
      });
    case 'npc':
      return Object.freeze({
        ...subject,
        name: name(named(catalog.npcs.byKey[subject.npcKey])),
      });
    case 'object':
      if (subject.object === 'challengeSwitch') {
        const kind = subject.switchKind;
        return Object.freeze({
          ...subject,
          name: name(
            named(kind === undefined ? undefined : catalog.challengeSwitches.kinds.byKey[kind]),
          ),
        });
      }
      return Object.freeze({
        ...subject,
        name: name(named(catalog.roomObjects.byKey[subject.object])),
      });
    case 'door': {
      // A door that shows no reward shows its preview, a Chaos gate or Contract door itself.
      const art = subject.preview === undefined ? {} : { preview: subject.preview };
      if ('index' in subject)
        return Object.freeze({
          kind: 'door',
          index: subject.index,
          ...(subject.miniboss === undefined ? {} : { miniboss: subject.miniboss }),
          ...art,
        });
      if ('hubSlotKey' in subject)
        return Object.freeze({
          kind: 'door',
          hubSlotKey: subject.hubSlotKey,
          ...(subject.roomNumber === undefined ? {} : { roomNumber: subject.roomNumber }),
          ...(subject.miniboss === undefined ? {} : { miniboss: subject.miniboss }),
          ...art,
        });
      if ('localSlotKey' in subject) break;
      if ('additional' in subject)
        return Object.freeze({ kind: 'door', additional: subject.additional, ...art });
      break;
    }
    case 'cage':
    case 'wheelOffer':
      break;
  }
  // An unset cage or wheel offer only stands in an unpublished plan; a side
  // door is published by its room's row, which knows its label.
  throw new CompilerError('executionCoverageMissing', `${where} has no published subject`);
}

/** A main room's side door choice: its subject names the side door by its place in the room. */
function sideDoorGuideRow(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  key: string,
  phrase: ActionPhrase,
  where: string,
): ExecutionGuideRow {
  const subject = phrase.subject;
  if (subject?.kind !== 'door' || !('localSlotKey' in subject))
    throw new CompilerError('executionCoverageMissing', `${where} names no side door`);
  const slot = routeRoomDeclaration(catalog.rooms.byKey[room.gameName], room.origin.routeKey)
    ?.localChildren.flatMap((child) => (child.kind === 'fixedRoomSlots' ? child.slots : []))
    .find((candidate) => candidate.slotKey === subject.localSlotKey);
  if (slot === undefined)
    throw new CompilerError('executionCoverageMissing', `${where} names an undeclared side door`);
  return Object.freeze({
    key,
    verb: phrase.verb,
    subject: Object.freeze({
      kind: 'door',
      localSlotKey: subject.localSlotKey,
      label: slot.guideLabel,
      ...(subject.preview === undefined ? {} : { preview: subject.preview }),
    }),
    qualifiers: guideQualifiers(catalog, phrase.qualifiers, where),
  });
}

/** Every qualifier, each catalog thing it names carrying its short name as subjects do. */
function guideQualifiers(
  catalog: Catalog,
  qualifiers: ActionQualifiers,
  where: string,
): ExecutionGuideQualifiers {
  const { result, rewards, place, origin, hiddenGod, phialTrait, keepsakeKey, ...rest } =
    qualifiers;
  const name = (declaration: Parameters<typeof named>[0], key: string): string => {
    const value = named(declaration);
    if (value === undefined)
      throw new CompilerError('executionCoverageMissing', `${where} names undeclared ${key}`);
    return value;
  };
  const trait = (traitKey: string) => name(catalog.traits.byKey[traitKey], traitKey);
  return Object.freeze({
    ...rest,
    ...(origin === undefined
      ? {}
      : {
          origin: Object.freeze(
            origin.kind === 'trait' ? { ...origin, name: trait(origin.traitKey) } : origin,
          ),
        }),
    ...(place === undefined ? {} : { place }),
    ...(hiddenGod === undefined
      ? {}
      : {
          hiddenGod: Object.freeze({
            source: hiddenGod,
            name: name(catalog.rewards.rewardTypes.byKey[hiddenGod], hiddenGod),
          }),
        }),
    ...(phialTrait === undefined
      ? {}
      : { phialTrait: Object.freeze({ traitKey: phialTrait, name: trait(phialTrait) }) }),
    ...(keepsakeKey === undefined
      ? {}
      : {
          keepsake: Object.freeze({
            keepsakeKey,
            name: name(catalog.keepsakes.byKey[keepsakeKey], keepsakeKey),
          }),
        }),
    ...(result === undefined ? {} : { result: guideSubject(catalog, result, where) }),
    ...(rewards === undefined
      ? {}
      : {
          rewards: Object.freeze(rewards.map((reward) => guideSubject(catalog, reward, where))),
        }),
  });
}

function guideRow(
  catalog: Catalog,
  key: string,
  phrase: ActionPhrase,
  where: string,
  transactionOwner: string | undefined,
): ExecutionGuideRow {
  if (phrase.subject === undefined)
    throw new CompilerError('executionCoverageMissing', `${where} has no subject`);
  // The module ticks a goldify row off by the pickup the walk saw the Time Piece destroy.
  if (phrase.verb === 'goldify' && phrase.qualifiers.pickupName === undefined)
    throw new CompilerError('executionCoverageMissing', `${where} goldifies no reached pickup`);
  return Object.freeze({
    key,
    verb: phrase.verb,
    subject: guideSubject(catalog, phrase.subject, where),
    qualifiers: guideQualifiers(catalog, phrase.qualifiers, where),
    ...(transactionOwner === undefined ? {} : { transactionOwner }),
  });
}

/** Whether a door choice shows a reward or preview art; the game draws nothing on any other. */
function doorShows(row: ExecutionGuideRow): boolean {
  return (
    (row.subject.kind === 'door' && row.subject.preview !== undefined) ||
    (row.qualifiers.rewards?.length ?? 0) > 0
  );
}

/**
 * The complete-valid room's actions in Timeline order, each told as a verb,
 * subject and qualifiers, then its door choice where the door shows a reward
 * or preview art, then for a Hub visit's main room each side room it enters;
 * it changes no transaction, dependency, obligation or conformance.
 */
export function assembleExecutionRoomGuide(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  batch: CanonicalBatch | undefined,
  biome: PublishedBiomeEvaluation,
  transactions: readonly ExecutionTimelineTransaction[],
  selected: boolean,
  hubVisit: CanonicalHubVisit | undefined,
): readonly ExecutionGuideRow[] {
  if (!selected) return Object.freeze([]);
  const transactionsByOwner = new Map(
    transactions.map((transaction) => [transaction.owner, transaction] as const),
  );
  const phrases = roomActionPhrases({
    catalog,
    room,
    batch,
    events: completeFrontier(biome).events,
    history: biome.history.events,
    runStates: biome.rewards.runStateSnapshots,
  });
  const rows = room.roomLifecycleTimeline.entries.flatMap((entry) => {
    if (entry.kind !== 'action') return [];
    // An unchanged rack has nothing to guide.
    if (entry.action.reference.kind === 'interactKeepsakeRack' && room.keepsakeRack === undefined)
      return [];
    const key = roomActionKey(entry.action.reference);
    if (typeof key !== 'string' || key.length === 0)
      throw new Error(
        `room guide action lacks a stable key: ${JSON.stringify(entry.action.reference)}`,
      );
    const phrase = phrases.rows.get(key);
    if (phrase === undefined) throw new Error(`room guide action ${key} has no phrase`);
    const owner = semanticAddressKey(entry.action.owner);
    const transaction = transactionsByOwner.get(owner);
    const row = guideRow(
      catalog,
      key,
      phrase,
      `${room.gameName} ${key}`,
      transaction === undefined ? undefined : owner,
    );
    // Each planned screen reroll is a row of its own before the screen's pick.
    const rerolls = Array.from(
      { length: transaction === undefined ? 0 : executionScreenRerollCount(transaction) },
      (_, index): ExecutionGuideRow =>
        Object.freeze({
          key: executionScreenRerollKey(key, index + 2),
          verb: 'reroll',
          subject: row.subject,
          qualifiers: Object.freeze({ roll: index + 2 }),
          transactionOwner: owner,
        }),
    );
    return [...rerolls, row];
  });
  const exit =
    phrases.exit === undefined
      ? undefined
      : guideRow(
          catalog,
          EXECUTION_GUIDE_EXIT_KEY,
          phrases.exit,
          `${room.gameName} exit`,
          undefined,
        );
  // A door the game draws nothing on gets no row.
  if (exit !== undefined && doorShows(exit)) rows.push(exit);
  for (const { owner, phrase } of hubVisit === undefined
    ? []
    : localVisitPhrases(catalog, hubVisit)) {
    const key = semanticAddressKey(owner);
    rows.push(sideDoorGuideRow(catalog, room, key, phrase, `${room.gameName} ${key}`));
  }
  return Object.freeze(rows);
}

/**
 * The complete Hub's actions in stay order, each told as a verb, subject and
 * qualifiers and keyed by its action owner; the Hub has no Timeline transaction.
 */
export function assembleExecutionHubGuide(
  catalog: Catalog,
  hub: CanonicalHubDecision,
): readonly ExecutionGuideRow[] {
  return Object.freeze(
    hubActionPhrases(catalog, hub).map(({ owner, phrase }) => {
      const key = semanticAddressKey(owner);
      return guideRow(catalog, key, phrase, `${hub.room.gameName} ${key}`, undefined);
    }),
  );
}
