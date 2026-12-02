import { semanticAddressKey } from '../../authored-project/addresses';
import { routeRoomDeclaration } from '../../authored-project/route-profile';
import { roomActionKey } from '../../authored-project/room-actions/key';
import { pairMemberRoles } from '../../authored-project/room-actions/pair-pick';
import type { RoomActionReference } from '../../authored-project/model';
import type { Catalog } from '../../catalog-schema';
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

/** A subject as the wire carries it: its in-game identity keys. */
function guideSubject(subject: ActionSubject, where: string): ExecutionGuideSubject {
  switch (subject.kind) {
    case 'reward':
    case 'requiredDrop':
    case 'shopItem':
    case 'trait':
    case 'npc':
    case 'object':
      return Object.freeze({ ...subject });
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
  // door is published by its room's row, which knows its place.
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
      position: slot.guidePosition,
      ...(subject.preview === undefined ? {} : { preview: subject.preview }),
    }),
    qualifiers: guideQualifiers(phrase.qualifiers, where),
  });
}

/** Every qualifier, each catalog thing it names by its identity key as subjects do. */
function guideQualifiers(qualifiers: ActionQualifiers, where: string): ExecutionGuideQualifiers {
  const { result, rewards, place, origin, hiddenGod, phialTrait, keepsakeKey, ...rest } =
    qualifiers;
  return Object.freeze({
    ...rest,
    ...(origin === undefined ? {} : { origin: Object.freeze({ ...origin }) }),
    ...(place === undefined ? {} : { place }),
    ...(hiddenGod === undefined ? {} : { hiddenGod: Object.freeze({ source: hiddenGod }) }),
    ...(phialTrait === undefined ? {} : { phialTrait: Object.freeze({ traitKey: phialTrait }) }),
    ...(keepsakeKey === undefined ? {} : { keepsake: Object.freeze({ keepsakeKey }) }),
    ...(result === undefined ? {} : { result: guideSubject(result, where) }),
    ...(rewards === undefined
      ? {}
      : {
          rewards: Object.freeze(rewards.map((reward) => guideSubject(reward, where))),
        }),
  });
}

function guideRow(
  key: string,
  phrase: ActionPhrase,
  where: string,
  transactionOwner: string | undefined,
): ExecutionGuideRow {
  if (phrase.subject === undefined)
    throw new CompilerError('executionCoverageMissing', `${where} has no subject`);
  return Object.freeze({
    key,
    verb: phrase.verb,
    subject: guideSubject(phrase.subject, where),
    qualifiers: guideQualifiers(phrase.qualifiers, where),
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
 * A Trial's taken entry pickup stands with its other god's, in pair order:
 * the player takes either, so both are one choice group keyed by the room's
 * reward. The taken row keeps its screen rerolls just before it. Any other row
 * stands alone.
 */
function pairChoice(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  reference: RoomActionReference,
  rows: readonly ExecutionGuideRow[],
  phrases: ReadonlyMap<string, ActionPhrase>,
): readonly ExecutionGuideRow[] {
  const incoming = room.incomingReward;
  if (
    reference.kind !== 'interactIncomingReward' ||
    incoming === undefined ||
    incoming.takenPairRole !== reference.acquisitionRole
  )
    return rows;
  const choiceGroup = semanticAddressKey(incoming.origin);
  const taken = rows.at(-1)!;
  return pairMemberRoles(catalog, incoming.offer).flatMap((role) => {
    if (role === reference.acquisitionRole)
      return [...rows.slice(0, -1), Object.freeze({ ...taken, choiceGroup })];
    const key = roomActionKey({ ...reference, acquisitionRole: role });
    const phrase = phrases.get(key);
    if (phrase === undefined) throw new Error(`room guide action ${key} has no phrase`);
    return [
      Object.freeze({
        ...guideRow(key, phrase, `${room.gameName} ${key}`, undefined),
        choiceGroup,
      }),
    ];
  });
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
    return pairChoice(catalog, room, entry.action.reference, [...rerolls, row], phrases.rows);
  });
  const exit =
    phrases.exit === undefined
      ? undefined
      : guideRow(EXECUTION_GUIDE_EXIT_KEY, phrases.exit, `${room.gameName} exit`, undefined);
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
      return guideRow(key, phrase, `${hub.room.gameName} ${key}`, undefined);
    }),
  );
}
