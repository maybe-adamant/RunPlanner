import { semanticAddressKey } from '../../authored-project/addresses';
import { roomActionKey } from '../../authored-project/room-actions/key';
import { STYGIAN_WELL_SHOP_PROFILE_KEY, type Catalog } from '../../catalog-schema';
import {
  hubActionPhrases,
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
} from '../../simulation/materialization';
import type {
  ExecutionGuideQualifiers,
  ExecutionGuideSubject,
  ExecutionGuideRow,
  ExecutionTimelineTransaction,
} from '../model';
import { completeFrontier } from './support';
import { ExecutionCompilerError as CompilerError } from '../assembler-errors';

/** The key of the room's door choice, which follows every action row. */
export const ROOM_GUIDE_EXIT_KEY = JSON.stringify(['chooseExit']);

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
    case 'reward':
      return Object.freeze({
        ...subject,
        name: name(named(catalog.rewards.rewardTypes.byKey[subject.source ?? subject.rewardType])),
      });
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
      return Object.freeze({ ...subject, name: name(named(catalog.npcs.byKey[subject.npcKey])) });
    case 'object':
      return Object.freeze({
        ...subject,
        name: name(
          named(
            subject.object === 'challengeSwitch'
              ? subject.switchKind === undefined
                ? undefined
                : catalog.challengeSwitches.kinds.byKey[subject.switchKind]
              : catalog.roomObjects.byKey[subject.object],
          ),
        ),
      });
    case 'door':
      if ('index' in subject) return Object.freeze({ kind: 'door', index: subject.index });
      if ('hubSlotKey' in subject)
        return Object.freeze({ kind: 'door', hubSlotKey: subject.hubSlotKey });
      if ('additional' in subject)
        return Object.freeze({ kind: 'door', additional: subject.additional });
      break;
    case 'cage':
    case 'wheelOffer':
      break;
  }
  // An unset cage or wheel offer only stands in an unpublished plan.
  throw new CompilerError('executionCoverageMissing', `${where} has no published subject`);
}

function guideQualifiers(
  catalog: Catalog,
  qualifiers: ActionQualifiers,
  where: string,
): ExecutionGuideQualifiers {
  const { result, place, ...rest } = qualifiers;
  return Object.freeze({
    ...rest,
    ...(place === undefined ? {} : { place }),
    ...(result === undefined ? {} : { result: guideSubject(catalog, result, where) }),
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
  return Object.freeze({
    key,
    verb: phrase.verb,
    subject: guideSubject(catalog, phrase.subject, where),
    qualifiers: guideQualifiers(catalog, phrase.qualifiers, where),
    ...(transactionOwner === undefined ? {} : { transactionOwner }),
  });
}

/**
 * The complete-valid room's actions in Timeline order, each told as a verb,
 * subject and qualifiers, then its door choice; it changes no transaction,
 * dependency, obligation or conformance.
 */
export function assembleExecutionRoomGuide(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  batch: CanonicalBatch | undefined,
  biome: PublishedBiomeEvaluation,
  transactions: readonly ExecutionTimelineTransaction[],
  selected: boolean,
): readonly ExecutionGuideRow[] {
  if (!selected) return Object.freeze([]);
  const transactionOwners = new Set(transactions.map((transaction) => transaction.owner));
  const phrases = roomActionPhrases({
    catalog,
    room,
    batch,
    events: completeFrontier(biome).events,
    history: biome.history.events,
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
    return [
      guideRow(
        catalog,
        key,
        phrase,
        `${room.gameName} ${key}`,
        transactionOwners.has(owner) ? owner : undefined,
      ),
    ];
  });
  if (phrases.exit !== undefined)
    rows.push(
      guideRow(catalog, ROOM_GUIDE_EXIT_KEY, phrases.exit, `${room.gameName} exit`, undefined),
    );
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
