import {
  createRoomActionAddress,
  createBiomeAddress,
  rerollActionKey,
  rerollSurfaceKey,
  roomActionKey,
  semanticAddressKey,
  type OccurrenceAddress,
  type ProjectCommand,
  type ResolvedRerollTarget,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import type { Catalog, RoomDeclaration } from '@run-planner/engine/catalog-schema';
import type {
  LiveGap,
  LiveMapFoe,
  LiveMapMoment,
  LiveMapThing,
  LivePosition,
  LiveRoom,
  LiveRoomMap,
  LivePurchaseQuote,
  LiveRerollTarget,
  LiveVerb,
} from '@run-planner/engine/simulation';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';

import { rewardExclusionText } from '@planner/projections/contextual/contextualOptions';
import { summarizeRewardOffer } from '@planner/projections/rewards/rewardOfferSummary';

import { challengeSwitchKindLabel } from '@planner/projections/challengeSwitchCopy';
import { actionVerbWord } from '@planner/projections/actionVerbCopy';
import { rewardWheelOfferLabel } from '@planner/projections/rewards/wheelOfferLabel';
import type {
  WorkspaceLiveFace,
  WorkspaceLiveGap,
  WorkspaceLiveItem,
  WorkspaceLiveMap,
  WorkspaceLiveMapFoe,
  WorkspaceLiveMapMoment,
  WorkspaceLiveMapThing,
  WorkspaceLiveObjectKind,
  WorkspaceLiveObjectPart,
  WorkspaceLiveVerb,
  WorkspaceLiveVerbAction,
  WorkspacePurchaseCost,
  WorkspaceRoomActionRow,
  WorkspaceRoomLive,
  WorkspaceVerbMenuEntry,
  WorkspaceVerbMenus,
} from '../contracts/timeline';
import type { WorkspaceLoadable } from '../contracts/structure';
import type { OccurrenceActionLabelParts } from './occurrence-action-label';
import { spawnedRewardFace } from './occurrence-spawned-loot-projection';
import { liveMapFoeIcon } from '../presentation/room-icon';
import { purchaseCost } from './occurrence-action-row-projection';
import { rerollUnavailableReason } from '../interactions/reroll-interactions';

type EngineGap = LiveRoom['gaps'][number];
type EngineItem = EngineGap['items'][number];
type EngineObject = Extract<EngineItem, { readonly kind: 'object' }>;

/** Names a room's doors and the Fields cages behind them. */
export interface WorkspaceLiveDoorNames {
  readonly door: (exitKey: string) => { readonly label: string; readonly index?: number };
  /** A cage's place among its room's cages, where known. */
  readonly cage: (
    target: Extract<ResolvedRerollTarget, { readonly kind: 'cage' }>,
  ) => number | undefined;
}

/** A placed press as a gap's presses read it: what it redrew, and where. */
export interface WorkspaceLivePlacedPress {
  readonly index: number;
  readonly ownerKey: string;
  readonly reward?: ResolvedRewardOffer;
}

/**
 * One door or wheel offer with what can be added to it at a gap: a door's unlock, each its
 * one-verb object, and each press bound to it or to one of its cages.
 */
interface LiveObjectPart {
  readonly kind: 'part';
  readonly key: string;
  readonly label: string;
  readonly stands: WorkspaceLiveObjectPart;
  /** Its place among the parts beside it: a door's number. */
  readonly order: number;
  readonly unlocks: EngineObject[];
  readonly presses: {
    readonly verb: LiveVerb;
    readonly target: LiveRerollTarget;
    readonly label: string;
  }[];
}

/** The objects whose actions the `+` and Next list by the door or offer they act on. */
const partedObjects: ReadonlySet<WorkspaceLiveObjectKind> = new Set([
  'lockedDoors',
  'doorRerolls',
  'rewardWheel',
]);

const isPress = (verb: LiveVerb) =>
  verb.choice?.timing === 'before' && verb.choice.picker === 'rerollPress';
type ResetCommand = Extract<ProjectCommand, { readonly kind: 'ResetRoomActionsAfter' }>;

/** An object's name, said by its chip. */
const objectNames: Readonly<Record<WorkspaceLiveObjectKind, string>> = {
  worldShop: 'World Shop',
  contractPedestal: 'Pedestal',
  hermesShrine: 'Hermes Shrine',
  stygianWell: 'Stygian Well',
  purgingPool: 'Pool of Purging',
  fountain: 'Fountain',
  keepsakeRack: 'Keepsake Rack',
  eris: 'Eris',
  encounterContact: 'Talk',
  gorgon: 'Gorgon',
  fieldsCage: 'Cage',
  rewardWheel: 'Wheel',
  challengeSwitch: 'Challenge Switch',
  lockedDoors: 'Locked doors',
  doorRerolls: 'Doors',
};

/** The actions that pay gold: a Shop item, a Shrine order or rush, a Well item. */
const paidPurchaseKinds: ReadonlySet<RoomActionReference['kind']> = new Set([
  'interactShopOffer',
  // A Travel Deal refill or an Echo duplicate; the engine quotes nothing for another entry.
  'interactAcquisitionEntry',
  'purchaseHermesShrineOffer',
  'rushHermesShrineOffer',
  'purchaseStygianWellOffer',
]);

/** The target keys a press at its gap cannot name yet, where there are any. */
function lockedRerollTargets(targets: readonly LiveRerollTarget[]): {
  readonly locked?: readonly string[];
} {
  const locked = targets.flatMap((target) =>
    target.unavailable === 'locked' ? [semanticAddressKey(target.owner)] : [],
  );
  return locked.length === 0 ? {} : { locked: Object.freeze(locked) };
}

/**
 * Adapts the engine's live room to the Timeline: the live row at its frontier and the menu of
 * each gap before it, each thing live there with the verbs it offers, named and pictured as
 * the rows they act on. What is live, its verbs, their commands and each gap's reset are the
 * engine's.
 */
export function projectRoomLive(input: {
  readonly catalog: Catalog;
  readonly owner: OccurrenceAddress;
  /** The room's declaration as entered, which pictures its fights' foes. */
  readonly declaration: RoomDeclaration;
  readonly live: LiveRoom;
  readonly rows: readonly WorkspaceRoomActionRow[];
  /** The engine's Reset from here for each entry of the room's lifecycle Timeline. */
  readonly resets: readonly (ResetCommand | undefined)[];
  /** Where each live thing stands, asked on first load of the map. */
  readonly liveMap?: (live: LiveRoom) => LiveRoomMap | undefined;
  /** What is live at one position with each verb's results, asked when a verb menu opens. */
  readonly liveAt?: (position: LivePosition) => LiveGap | undefined;
  /** Names a reference that is not a Timeline row yet, such as an unbought item. */
  readonly labelParts: (reference: RoomActionReference) => OccurrenceActionLabelParts;
  /** Names the room's doors and cages on the chips its door actions are listed by. */
  readonly doorNames?: WorkspaceLiveDoorNames;
  /**
   * The room's placed door, cage and wheel presses by their place in its action order, each with
   * the reward owner it redrew and its result where set.
   */
  readonly presses?: readonly WorkspaceLivePlacedPress[];
  /** What a purchase not yet made would cost at a gap, asked only for a shown price. */
  readonly purchaseQuote?: (
    gap: number,
    reference: RoomActionReference,
  ) => LivePurchaseQuote | undefined;
}): WorkspaceRoomLive | undefined {
  const { live, owner } = input;
  const frontier = live.gaps.find((candidate) => candidate.index === live.frontier);
  if (frontier === undefined) return undefined;
  const rowByKey = new Map(input.rows.map((row) => [row.key, row]));
  const biome = createBiomeAddress(owner.routeKey, owner.biomeKey);
  // What each pickup spawns as, which pictures it where its row names no reward.
  const spawnedByKey = new Map(
    live.gaps.flatMap((gap) =>
      gap.items.flatMap((item) =>
        item.kind === 'pickup' && item.reward !== undefined
          ? [[roomActionKey(item.reference), item.reward] as const]
          : [],
      ),
    ),
  );
  const named = (reference: RoomActionReference) => {
    const row = rowByKey.get(roomActionKey(reference));
    const parts: Omit<OccurrenceActionLabelParts, 'label'> =
      row === undefined
        ? input.labelParts(reference)
        : // A row named only in full drops its verb: the thing is named, its verbs listed apart.
          (row.labelParts ?? Object.freeze({ name: row.label.replace(/^Collect /, '') }));
    const spawned = spawnedByKey.get(roomActionKey(reference));
    // The row's own reward keeps its boost, spurned Trial side and shop item. A god on the ground
    // is not chosen yet: the pick is its Collect row's.
    const { devotionRole, ...unsided } = parts.reward ?? {};
    const reward =
      parts.reward === undefined
        ? spawned === undefined
          ? undefined
          : spawnedRewardFace(spawned)
        : devotionRole === 'chosen'
          ? Object.freeze({ ...unsided, offer: parts.reward.offer, boosted: parts.reward.boosted })
          : parts.reward;
    const face: WorkspaceLiveFace = Object.freeze({
      reference,
      ...(row?.sourceFamily === undefined ? {} : { sourceFamily: row.sourceFamily }),
      ...(row?.challengeSwitchKind === undefined
        ? {}
        : { challengeSwitchKind: row.challengeSwitchKind }),
      ...(reward === undefined ? {} : { reward }),
      ...(parts.npcKey === undefined ? {} : { npcKey: parts.npcKey }),
      ...(parts.traitKey === undefined ? {} : { traitKey: parts.traitKey }),
      ...(parts.place === undefined ? {} : { place: parts.place }),
    });
    const name = parts.name ?? row?.label ?? reference.kind;
    // A Travel Deal item reads apart from the stocked item it restocks.
    return {
      row,
      face,
      name: parts.travelDeal === true || row?.travelDeal === true ? `${name} · Travel Deal` : name,
      slot: parts.slot ?? row?.slot,
    };
  };

  // Each price is read once per projection, only where a menu shows it.
  const costs = new Map<string, WorkspacePurchaseCost | null>();
  const costAt = (
    gap: number,
    reference: RoomActionReference | undefined,
  ): WorkspacePurchaseCost | undefined => {
    if (
      input.purchaseQuote === undefined ||
      reference === undefined ||
      !paidPurchaseKinds.has(reference.kind)
    )
      return undefined;
    const key = `${gap}:${roomActionKey(reference)}`;
    if (!costs.has(key)) {
      const quote = input.purchaseQuote(gap, reference);
      costs.set(key, quote === undefined ? null : purchaseCost(quote));
    }
    return costs.get(key) ?? undefined;
  };

  /**
   * Whether a verb offered between rows adds something new. A placed row is moved by its drag
   * handle and changed on its own row, so neither its standing, its move nor its other ways show.
   */
  const addsAtGap = (verb: LiveVerb) => {
    if (verb.standing === true) return false;
    if (verb.reference === undefined) return true;
    const rank = rowByKey.get(roomActionKey(verb.reference))?.rank;
    return rank === null || rank === undefined;
  };
  /**
   * A gap's things with the door actions and wheel offer presses listed by the door or offer
   * they act on: each door with its unlock and presses, in door order where the doors' objects
   * stand, and each offer after the wheel. The wheel keeps its other verbs, and the doors' object
   * its placed presses' own ways. `addsOnly` keeps what adds something new there.
   */
  const partsOf = (
    items: readonly EngineItem[],
    addsOnly: boolean,
  ): (EngineItem | LiveObjectPart)[] => {
    const doors = new Map<string, LiveObjectPart>();
    const door = (exitKey: string) => {
      const existing = doors.get(exitKey);
      if (existing !== undefined) return existing;
      const name = input.doorNames?.door(exitKey) ?? { label: 'Door' };
      const created: LiveObjectPart = {
        kind: 'part',
        key: `door:${semanticAddressKey(owner)}:${exitKey}`,
        label: name.label,
        stands: Object.freeze({ kind: 'door' as const, exitKey }),
        order: name.index ?? Number.MAX_SAFE_INTEGER,
        unlocks: [],
        presses: [],
      };
      doors.set(exitKey, created);
      return created;
    };
    const shown: (EngineItem | LiveObjectPart | 'doors')[] = [];
    for (const item of items) {
      if (item.kind !== 'object' || !partedObjects.has(item.object)) {
        shown.push(item);
        continue;
      }
      const verbs = addsOnly ? item.verbs.filter(addsAtGap) : item.verbs;
      if (item.object === 'rewardWheel') {
        const rest = item.verbs.filter((verb) => !isPress(verb));
        if (rest.length > 0) shown.push({ ...item, verbs: rest });
        for (const verb of verbs) {
          const choice = verb.choice;
          if (choice?.timing !== 'before' || choice.picker !== 'rerollPress') continue;
          const offers = choice.targets.filter((target) => target.target.kind === 'wheelOffer');
          for (const target of offers) {
            const pressed = target.target;
            if (pressed.kind !== 'wheelOffer' || target.unavailable === 'notRerollable') continue;
            const side =
              offers.length < 2
                ? undefined
                : pressed.offerKey === 'offer1'
                  ? ('L' as const)
                  : pressed.offerKey === 'offer2'
                    ? ('R' as const)
                    : undefined;
            shown.push({
              kind: 'part',
              key: `wheelOffer:${semanticAddressKey(target.owner)}`,
              label: rewardWheelOfferLabel(pressed.offerKey, offers.length),
              stands: Object.freeze({
                kind: 'wheelOffer' as const,
                wheelKey: pressed.wheelKey,
                offerKey: pressed.offerKey,
                ...(side === undefined ? {} : { side }),
              }),
              order: 0,
              unlocks: [],
              presses: [{ verb, target, label: actionVerbWord('reroll') }],
            });
          }
        }
        continue;
      }
      const rest = item.verbs.filter(
        (verb) => !isPress(verb) && verb.reference?.kind !== 'unlockExit',
      );
      if (rest.length > 0) shown.push({ ...item, verbs: rest });
      if (!shown.includes('doors')) shown.push('doors');
      for (const verb of verbs) {
        if (verb.reference?.kind === 'unlockExit') {
          door(verb.reference.exitKey).unlocks.push({ ...item, verbs: [verb] });
          continue;
        }
        const choice = verb.choice;
        if (choice?.timing !== 'before' || choice.picker !== 'rerollPress') continue;
        for (const target of choice.targets) {
          const pressed = target.target;
          if (pressed.kind !== 'door' && pressed.kind !== 'cage') continue;
          if (target.unavailable === 'notRerollable' || target.unavailable === 'slotEntered')
            continue;
          const cage = pressed.kind === 'cage' ? input.doorNames?.cage(pressed) : undefined;
          door(pressed.exitKey).presses.push({
            verb,
            target,
            label:
              pressed.kind === 'door'
                ? actionVerbWord('reroll')
                : `${actionVerbWord('reroll')} cage${cage === undefined ? '' : ` ${cage}`}`,
          });
        }
      }
    }
    const ordered = [...doors.values()].sort((left, right) => left.order - right.order);
    return shown.flatMap((entry) => (entry === 'doors' ? ordered : [entry]));
  };
  /** A press bound to its door, cage or offer, as its part's menu and verbs list it. */
  const boundPress = (press: LiveObjectPart['presses'][number]) => {
    const choice = press.verb.choice;
    if (choice?.timing !== 'before' || choice.picker !== 'rerollPress') return undefined;
    const target = semanticAddressKey(press.target.owner);
    const locked = press.target.unavailable === 'locked';
    // What the press rolls away: the last result placed on its target before the gap, else
    // the target's first draw.
    const rolls =
      [...(input.presses ?? [])]
        .reverse()
        .find(
          (placed) =>
            placed.ownerKey === target &&
            placed.index < choice.index &&
            placed.reward !== undefined,
        )?.reward ?? press.target.assigned;
    return {
      key: `reroll:${target}`,
      locked,
      rolls,
      spend: press.verb.rerollSpend,
      unaffordable: press.verb.unaffordable === true,
      take: Object.freeze({
        kind: 'rerollPress' as const,
        interactionKey: `rerolls:${rerollSurfaceKey(choice.surface)}`,
        ...(press.verb.rerollId === undefined
          ? {}
          : { rowKey: rerollActionKey(press.verb.rerollId) }),
        index: choice.index,
        ...(locked ? { locked: Object.freeze([target]) } : {}),
        target,
      }),
    };
  };
  /** The reward a pick makes, named; a reward with several picks names its payload alone. */
  const offerLabel = (offer: ResolvedRewardOffer) => summarizeRewardOffer(input.catalog, offer);
  /** A verb's picks as the engine settles them at the position, each its whole edit. */
  const menuEntries = (
    item: EngineItem,
    pickup: boolean,
    /** The gap the menu inserts at; absent for a placed row's own menu. */
    gap: number | undefined,
    /** Lists only what adds something new, as a menu opened between rows does. */
    addsOnly = false,
  ): WorkspaceVerbMenuEntry[] =>
    item.verbs.flatMap((verb, index): WorkspaceVerbMenuEntry[] => {
      if (addsOnly && !addsAtGap(verb)) return [];
      const subject = verb.reference === undefined ? undefined : named(verb.reference);
      const word = actionVerbWord(verb.verb);
      const thing =
        pickup || subject === undefined || verb.verb === 'reroll'
          ? undefined
          : subject.name.startsWith(`${word} `)
            ? subject.name.slice(word.length + 1)
            : subject.name;
      const label = thing === undefined ? word : `${word} ${thing}`;
      // A verb on a named thing says its word, then the thing.
      const says = thing === undefined ? {} : { says: Object.freeze({ word, subject: thing }) };
      const key = `${verb.verb}:${verb.reference === undefined ? index : roomActionKey(verb.reference)}`;
      const face = subject?.face ?? {};
      const rowKey = verb.reference === undefined ? undefined : roomActionKey(verb.reference);
      const choice = verb.choice;
      const entry = (
        fields: Omit<WorkspaceVerbMenuEntry, keyof WorkspaceLiveFace>,
      ): WorkspaceVerbMenuEntry =>
        Object.freeze({
          ...face,
          ...says,
          ...(rowKey === undefined ? {} : { acts: rowKey }),
          ...fields,
        });
      const commit = (commands: readonly ProjectCommand[]) =>
        Object.freeze({ kind: 'commit' as const, intent: Object.freeze({ commands }) });
      if (choice?.timing === 'before') {
        switch (choice.picker) {
          case 'seaStar':
            return choice.values.map((value) =>
              entry({
                key: `${key}:seaStar:${value.procced}`,
                label: value.procced ? `${label} + Sea Star` : label,
                ...(value.current === true ? { current: true as const } : {}),
                take:
                  value.current === true
                    ? { kind: 'current' }
                    : value.result === undefined
                      ? commit(value.commands)
                      : Object.freeze({
                          kind: 'staged' as const,
                          picker: value.result.picker,
                          owner: value.result.owner,
                          commands: value.commands,
                          ...(rowKey === undefined ? {} : { rowKey }),
                        }),
              }),
            );
          case 'artificerReplacement': {
            const picks = choice.values.map((value) => {
              const reason =
                value.supported === false && value.exclusions !== undefined
                  ? rewardExclusionText(input.catalog, value.exclusions)
                  : undefined;
              const current = value.current === true && verb.standing === true;
              const payload = value.offer.payload;
              return entry({
                key: `${key}:${offerLabel(value.offer)}`,
                // A god's boon is named by its god, under its reward type.
                label:
                  payload?.kind === 'BoonSource'
                    ? (input.catalog.rewards.rewardTypes.byKey[payload.source]?.label ??
                      payload.source)
                    : offerLabel(value.offer),
                offer: value.offer,
                ...(current ? { current: true as const } : {}),
                ...(value.supported === false
                  ? { disabled: Object.freeze(reason === undefined ? {} : { reason }) }
                  : {}),
                take: current ? { kind: 'current' } : commit(value.commands),
              });
            });
            // A reward with several payloads (a boon's gods) continues with its gods.
            const byType = new Map<string, WorkspaceVerbMenuEntry[]>();
            for (const pick of picks) {
              const type = pick.offer!.rewardType;
              byType.set(type, [...(byType.get(type) ?? []), pick]);
            }
            const types = [...byType.entries()].map(([type, group]) => {
              const typeLabel = input.catalog.rewards.rewardTypes.byKey[type]?.label ?? type;
              if (group.length === 1) return Object.freeze({ ...group[0]!, label: typeLabel });
              return entry({
                key: `${key}:${type}`,
                label: typeLabel,
                offer: Object.freeze({ rewardType: type }),
                ...(group.some((pick) => pick.current === true) ? { current: true as const } : {}),
                ...(group.every((pick) => pick.disabled !== undefined)
                  ? { disabled: Object.freeze({ ...group[0]!.disabled }) }
                  : {}),
                take: Object.freeze({
                  kind: 'next' as const,
                  choiceLabel: 'God',
                  entries: Object.freeze(group),
                }),
              });
            });
            return [
              entry({
                key,
                label: 'Transform',
                ...(verb.standing === true ? { current: true as const } : {}),
                take: Object.freeze({
                  kind: 'next' as const,
                  choiceLabel: 'Reward',
                  entries: Object.freeze(types),
                }),
              }),
            ];
          }
          case 'mysterySource': {
            const gods = choice.values.map((value) => {
              const reason =
                value.supported === false && value.exclusions !== undefined
                  ? rewardExclusionText(input.catalog, value.exclusions)
                  : undefined;
              const current = value.current === true && verb.standing === true;
              const payload = value.offer.payload;
              const source = payload?.kind === 'BoonSource' ? payload.source : undefined;
              return entry({
                key: `${key}:${offerLabel(value.offer)}`,
                label:
                  source === undefined
                    ? offerLabel(value.offer)
                    : (input.catalog.rewards.rewardTypes.byKey[source]?.label ?? source),
                // The box hides its god, so the god is pictured by its boons.
                ...(payload === undefined
                  ? {}
                  : { offer: Object.freeze({ rewardType: 'Boon', payload }) }),
                ...(current ? { current: true as const } : {}),
                ...(value.supported === false
                  ? { disabled: Object.freeze(reason === undefined ? {} : { reason }) }
                  : {}),
                take: current
                  ? { kind: 'current' }
                  : Object.freeze({
                      kind: 'staged' as const,
                      picker: value.result.picker,
                      owner: value.result.owner,
                      commands: value.commands,
                      ...(rowKey === undefined ? {} : { rowKey }),
                    }),
              });
            });
            // The box is bought before its god is chosen, so its price stands on the purchase.
            const boxCost =
              gap === undefined || verb.standing === true ? undefined : costAt(gap, verb.reference);
            return [
              entry({
                key,
                label,
                ...(boxCost === undefined ? {} : { cost: boxCost }),
                ...(verb.standing === true ? { current: true as const } : {}),
                take: Object.freeze({
                  kind: 'next' as const,
                  choiceLabel: 'God',
                  entries: Object.freeze(gods),
                }),
              }),
            ];
          }
          case 'rewardWheelPick':
            return [
              entry({
                key,
                label,
                take: Object.freeze({
                  kind: 'next' as const,
                  choiceLabel: 'Side',
                  entries: Object.freeze(
                    choice.values.map((value) => {
                      const side = rewardWheelOfferLabel(value.offerKey, choice.values.length);
                      const reward =
                        value.offer === undefined
                          ? undefined
                          : input.catalog.rewards.rewardTypes.byKey[value.offer.rewardType]?.label;
                      return entry({
                        key: `${key}:${value.offerKey}`,
                        label: reward === undefined ? side : `${side} · ${reward}`,
                        ...(value.offer === undefined ? {} : { offer: value.offer }),
                        take: commit(value.commands),
                      });
                    }),
                  ),
                }),
              }),
            ];
          case 'rerollPress':
            return [
              entry({
                key,
                label,
                ...(verb.rerollSpend === undefined
                  ? {}
                  : { rerollSpend: Object.freeze({ ...verb.rerollSpend }) }),
                ...(verb.unaffordable === true ? { disabled: Object.freeze({}) } : {}),
                take: Object.freeze({
                  kind: 'rerollPress' as const,
                  interactionKey: `rerolls:${rerollSurfaceKey(choice.surface)}`,
                  ...(verb.rerollId === undefined
                    ? {}
                    : { rowKey: rerollActionKey(verb.rerollId) }),
                  index: choice.index,
                  ...lockedRerollTargets(choice.targets),
                }),
              }),
            ];
        }
      }
      // A placed purchase's price stands on its row.
      const cost =
        gap === undefined || verb.standing === true ? undefined : costAt(gap, verb.reference);
      const priced = cost === undefined ? {} : { cost };
      // A Well or Pool reroll the rerolls held cannot pay stands refused beside its numbers.
      const spent =
        verb.rerollSpend === undefined
          ? {}
          : {
              rerollSpend: Object.freeze({ ...verb.rerollSpend }),
              ...(verb.unaffordable === true ? { disabled: Object.freeze({}) } : {}),
            };
      // A standing row's staged result is read on the plan as it stands.
      if (choice?.timing === 'staged' && verb.commands !== undefined)
        return [
          entry({
            key,
            label,
            ...priced,
            ...spent,
            ...(verb.standing === true ? { current: true as const } : {}),
            take: Object.freeze({
              kind: 'staged' as const,
              picker: choice.picker,
              owner: choice.owner,
              commands: verb.commands,
              ...(rowKey === undefined ? {} : { rowKey }),
              ...(choice.defaulted === true ? { defaulted: true as const } : {}),
            }),
          }),
        ];
      if (verb.standing === true)
        return [entry({ key, label, current: true, take: { kind: 'current' } })];
      if (verb.commands === undefined || verb.commands.length === 0) return [];
      return [entry({ key, label, ...priced, take: commit(verb.commands) })];
    });
  /** A door's or offer's own picks: its unlock, then each press bound to it. */
  const partEntries = (
    part: LiveObjectPart,
    gap: number | undefined,
    addsOnly: boolean,
  ): WorkspaceVerbMenuEntry[] => [
    ...part.unlocks.flatMap((unlock) =>
      menuEntries(unlock, false, gap, addsOnly).map((entry) =>
        Object.freeze({ ...entry, label: actionVerbWord('unlock') }),
      ),
    ),
    ...part.presses.flatMap((press) => {
      const bound = boundPress(press);
      return bound === undefined
        ? []
        : [
            Object.freeze({
              key: bound.key,
              label: press.label,
              rolls: bound.rolls,
              ...(bound.spend === undefined
                ? {}
                : { rerollSpend: Object.freeze({ ...bound.spend }) }),
              ...(bound.locked
                ? {
                    disabled: Object.freeze({
                      reason: rerollUnavailableReason('locked'),
                      inline: true as const,
                    }),
                  }
                : bound.unaffordable
                  ? { disabled: Object.freeze({ inline: true as const }) }
                  : {}),
              take: bound.take,
            }),
          ];
    }),
  ];
  // A Fields cage and the reward it holds are one thing, keyed as the reward: the caged pickup's
  // source names the phase whose cage frees it, which owns the cage object.
  const cagePickups = new Map<string, string>();
  for (const gap of live.gaps)
    for (const item of gap.items)
      if (
        item.kind === 'pickup' &&
        item.source.kind === 'fieldsReward' &&
        item.source.cagePhaseKey !== undefined
      )
        cagePickups.set(item.source.cagePhaseKey, semanticAddressKey(item.owner));
  const cagedRewardKey = (item: EngineItem): string | undefined =>
    item.kind === 'object' && item.object === 'fieldsCage' && item.owner.kind === 'encounterPhase'
      ? cagePickups.get(item.owner.phaseKey)
      : undefined;
  const itemKey = (item: EngineItem) =>
    item.kind === 'pickup'
      ? semanticAddressKey(item.owner)
      : (cagedRewardKey(item) ?? `${item.object}:${semanticAddressKey(item.owner)}`);
  /** Each cage object live beside its caged reward, by the reward's key. */
  const cagesBesideRewards = (items: readonly EngineItem[]) => {
    const rewards = new Set(
      items.flatMap((item) => (item.kind === 'pickup' ? [semanticAddressKey(item.owner)] : [])),
    );
    const cages = new Map<string, Extract<EngineItem, { readonly kind: 'object' }>>();
    for (const item of items) {
      const key = cagedRewardKey(item);
      if (key !== undefined && item.kind === 'object' && rewards.has(key)) cages.set(key, item);
    }
    return cages;
  };
  const menus = new Map<string, WorkspaceLoadable<WorkspaceVerbMenus | undefined>>();
  const menuAt: WorkspaceRoomLive['menuAt'] = (position) => {
    if (position.kind !== 'moment') return positionMenu(position, position.kind === 'gap');
    const cacheKey = `moment:${position.index}:${position.rowKey ?? ''}`;
    const existing = menus.get(cacheKey);
    if (existing !== undefined) return existing;
    const gapMenu = positionMenu({ kind: 'gap', index: position.index });
    const rowMenu =
      position.rowKey === undefined
        ? undefined
        : positionMenu({ kind: 'row', rowKey: position.rowKey });
    const loadable = Object.freeze({
      // The moment's own row lists its thing's verbs in place; every other thing, every other
      // part of the same object and each new row the object makes there (another reroll press),
      // the gap's.
      load: (): WorkspaceVerbMenus | undefined => {
        const atGap = gapMenu.load();
        const atRow = rowMenu?.load();
        if (atRow === undefined) return atGap;
        const items = new Map(atGap?.items ?? []);
        for (const [key, own] of atRow.items) {
          const acted = new Set(own.map((entry) => entry.acts));
          const listed = new Set(own.map((entry) => entry.key));
          const others = (items.get(key) ?? []).filter((entry) =>
            entry.acts === undefined ? !listed.has(entry.key) : !acted.has(entry.acts),
          );
          items.set(key, Object.freeze([...own, ...others]));
        }
        return Object.freeze({ items });
      },
    });
    menus.set(cacheKey, loadable);
    return loadable;
  };
  const positionMenu = (
    position:
      | { readonly kind: 'gap'; readonly index: number }
      | { readonly kind: 'row'; readonly rowKey: string },
    addsOnly = false,
  ): WorkspaceLoadable<WorkspaceVerbMenus | undefined> => {
    const cacheKey =
      position.kind === 'gap'
        ? `gap:${position.index}${addsOnly ? ':adds' : ''}`
        : `row:${position.rowKey}`;
    const existing = menus.get(cacheKey);
    if (existing !== undefined) return existing;
    const loadable = Object.freeze({
      load: (): WorkspaceVerbMenus | undefined => {
        const gap = input.liveAt?.(
          position.kind === 'gap'
            ? { kind: 'gap', occurrence: owner, index: position.index }
            : {
                kind: 'row',
                action: createRoomActionAddress(biome, owner.occurrenceId, position.rowKey),
              },
        );
        if (gap === undefined) return undefined;
        const items = new Map<string, readonly WorkspaceVerbMenuEntry[]>();
        const at = position.kind === 'gap' ? position.index : undefined;
        // A placed row's own menu lists its own object as it stands.
        for (const item of at === undefined ? gap.items : partsOf(gap.items, addsOnly)) {
          if (item.kind === 'part') {
            items.set(item.key, Object.freeze(partEntries(item, at, addsOnly)));
            continue;
          }
          const key = itemKey(item);
          const caged = cagedRewardKey(item) !== undefined;
          const entries = menuEntries(item, item.kind === 'pickup' || caged, at, addsOnly);
          const joined = items.get(key) ?? [];
          // A cage's verbs lead its reward's.
          items.set(key, Object.freeze(caged ? [...entries, ...joined] : [...joined, ...entries]));
        }
        return Object.freeze({ items });
      },
    });
    menus.set(cacheKey, loadable);
    return loadable;
  };
  const verbAction = (gap: EngineGap, verb: LiveVerb): WorkspaceLiveVerbAction | undefined => {
    const choice = verb.choice;
    if (choice?.timing === 'before') {
      switch (choice.picker) {
        case 'rerollPress':
          return Object.freeze({
            kind: 'rerollPress' as const,
            interactionKey: `rerolls:${rerollSurfaceKey(choice.surface)}`,
            ...(verb.rerollId === undefined ? {} : { rowKey: rerollActionKey(verb.rerollId) }),
            index: choice.index,
            ...lockedRerollTargets(choice.targets),
          });
        case 'rewardWheelPick':
          return Object.freeze({
            kind: 'choose' as const,
            choices: Object.freeze(
              choice.values.map((value) => {
                const side = rewardWheelOfferLabel(value.offerKey, choice.values.length);
                const reward =
                  value.offer === undefined
                    ? undefined
                    : input.catalog.rewards.rewardTypes.byKey[value.offer.rewardType]?.label;
                return Object.freeze({
                  key: value.offerKey,
                  label: reward === undefined ? side : `${side} · ${reward}`,
                  ...(value.offer === undefined ? {} : { offer: value.offer }),
                  intent: Object.freeze({ commands: value.commands }),
                });
              }),
            ),
          });
      }
    }
    if (verb.commands === undefined || verb.commands.length === 0) return undefined;
    return Object.freeze({
      kind: 'apply' as const,
      intent: Object.freeze({ commands: verb.commands }),
    });
  };
  const verbsOf = (
    gap: EngineGap,
    item: EngineItem,
    pickup: boolean,
    addsOnly: boolean,
  ): WorkspaceLiveVerb[] => {
    const verbs = item.verbs.flatMap((verb, index) => {
      if (verb.standing === true || (addsOnly && !addsAtGap(verb))) return [];
      const action = verbAction(gap, verb);
      if (action === undefined) return [];
      const subject = verb.reference === undefined ? undefined : named(verb.reference);
      const word = actionVerbWord(verb.verb);
      // A pickup's menu names its verbs alone; an object's name what each acts on.
      const label =
        pickup || subject === undefined || verb.verb === 'reroll'
          ? word
          : // A row named in full already leads with its verb.
            subject.name.startsWith(`${word} `)
            ? subject.name
            : `${word} ${subject.name}`;
      return [
        {
          ...(subject?.face ?? {}),
          key: `${verb.verb}:${verb.reference === undefined ? index : roomActionKey(verb.reference)}`,
          label,
          action,
          ...(verb.reference === undefined ? {} : { acts: roomActionKey(verb.reference) }),
          ...(verb.reference?.kind === 'unlockExit' ? { door: verb.reference.exitKey } : {}),
          slot: subject?.slot,
        },
      ];
    });
    // Like items read apart by their slot.
    return (
      verbs
        // A row the engine offers both as its object's purchase and as its insertion shows once.
        .filter((verb, index) => verbs.findIndex((other) => other.key === verb.key) === index)
        .map(({ slot, ...verb }) =>
          Object.freeze(
            slot !== undefined && verbs.filter((other) => other.label === verb.label).length > 1
              ? { ...verb, label: `${verb.label} · slot ${slot}` }
              : verb,
          ),
        )
    );
  };
  /** An object's name and face: its own icon, a contact's portrait or a cage's slot. */
  const objectFace = (item: Extract<EngineItem, { readonly kind: 'object' }>) => {
    const shown = item.verbs.filter((verb) => verb.standing !== true);
    // A thing whose only verbs are standing rows still shows as what they act on.
    const first = (shown.length > 0 ? shown : item.verbs).find(
      (verb) => verb.reference !== undefined,
    )?.reference;
    const face = first === undefined ? undefined : named(first);
    const label =
      item.object === 'encounterContact' || item.object === 'fieldsCage'
        ? (face?.name ?? objectNames[item.object])
        : item.object === 'challengeSwitch' && face?.row?.challengeSwitchKind !== undefined
          ? challengeSwitchKindLabel(input.catalog, face.row.challengeSwitchKind)
          : objectNames[item.object];
    const portrait =
      face === undefined
        ? {}
        : {
            reference: first!,
            ...(face.face.npcKey === undefined ? {} : { npcKey: face.face.npcKey }),
            ...(face.face.challengeSwitchKind === undefined
              ? {}
              : { challengeSwitchKind: face.face.challengeSwitchKind }),
            ...(item.object === 'fieldsCage' && face.face.place !== undefined
              ? { place: face.face.place }
              : {}),
          };
    return { shown, label, portrait, named: face };
  };
  /** An object's verbs' rows: its findings, and the unplaced one its findings lead to. */
  const objectMarks = (shown: readonly LiveVerb[], marked: boolean) => {
    // A required row off the Timeline first, then any other, takes its findings' navigation.
    const unplaced = shown.flatMap((verb) => {
      const row =
        verb.reference === undefined ? undefined : rowByKey.get(roomActionKey(verb.reference));
      return row === undefined || row.rank !== null ? [] : [row];
    });
    return {
      anchor: marked
        ? (unplaced.find((row) => row.participation === 'required') ?? unplaced[0])?.address
        : undefined,
      required: shown.some((verb) => verb.participation === 'required'),
      findingOwners: shown.flatMap((verb) =>
        !marked || verb.reference === undefined
          ? []
          : [
              rowByKey.get(roomActionKey(verb.reference))?.address ??
                createRoomActionAddress(biome, owner.occurrenceId, roomActionKey(verb.reference)),
            ],
      ),
    };
  };
  /** A door or offer as its own live thing, marked by its unlocks' findings. */
  const partItem = (
    gap: EngineGap,
    part: LiveObjectPart,
    marked: boolean,
    addsOnly: boolean,
  ): WorkspaceLiveItem[] => {
    const unlocks = part.unlocks.flatMap((unlock) =>
      verbsOf(gap, unlock, false, addsOnly).map((verb) =>
        Object.freeze({ ...verb, label: actionVerbWord('unlock') }),
      ),
    );
    const presses = part.presses.flatMap((press): WorkspaceLiveVerb[] => {
      const bound = boundPress(press);
      return bound === undefined
        ? []
        : [
            Object.freeze({
              key: bound.key,
              label: press.label,
              action: bound.take,
              rolls: bound.rolls,
              ...(bound.spend === undefined
                ? {}
                : { rerollSpend: Object.freeze({ ...bound.spend }) }),
              ...(bound.locked
                ? { refused: rerollUnavailableReason('locked') }
                : bound.unaffordable
                  ? { refused: '' }
                  : {}),
            }),
          ];
    });
    const verbs = [...unlocks, ...presses];
    if (verbs.length === 0) return [];
    const { anchor, required, findingOwners } = objectMarks(
      part.unlocks.flatMap((unlock) => unlock.verbs),
      marked,
    );
    return [
      Object.freeze({
        key: part.key,
        label: part.label,
        group: required ? ('required' as const) : ('object' as const),
        stands: part.stands,
        ...(anchor === undefined ? {} : { anchor }),
        findingOwners: Object.freeze(findingOwners),
        verbs: Object.freeze(verbs),
      }),
    ];
  };
  // Findings mark and lead to the live row alone; an earlier gap only offers its verbs.
  const itemsAt = (gap: EngineGap, marked: boolean, addsOnly: boolean) => {
    const cages = cagesBesideRewards(gap.items);
    return partsOf(gap.items, addsOnly).flatMap((item): WorkspaceLiveItem[] => {
      if (item.kind === 'part') return partItem(gap, item, marked, addsOnly);
      if (item.kind === 'pickup') {
        const key = semanticAddressKey(item.owner);
        const { row, face, name } = named(item.reference);
        // A caged reward offers its cage's verbs first, and carries the cage's findings.
        const cage = cages.get(key);
        const cageMarks =
          cage === undefined ? undefined : objectMarks(objectFace(cage).shown, marked);
        const verbs = [
          ...(cage === undefined ? [] : verbsOf(gap, cage, true, addsOnly)),
          ...verbsOf(gap, item, true, addsOnly),
        ];
        // A thing with nothing doable here is not live here, a caged reward its cage holds shut
        // included: the stop and its finding say what it waits on.
        if (verbs.length === 0) return [];
        const locked = item.lockedUntil !== undefined;
        const anchor =
          cageMarks?.anchor ??
          (!marked || row === undefined || row.rank !== null ? undefined : row.address);
        return [
          Object.freeze({
            ...face,
            key,
            label: face.place === undefined ? name : `${name} · ${face.place.label}`,
            group: cageMarks?.required === true ? ('required' as const) : item.participation,
            ...(locked ? { locked: true as const } : {}),
            ...(anchor === undefined ? {} : { anchor }),
            findingOwners: Object.freeze(
              marked
                ? [
                    ...(cageMarks?.findingOwners ?? []),
                    row?.address ??
                      createRoomActionAddress(
                        biome,
                        owner.occurrenceId,
                        roomActionKey(item.reference),
                      ),
                  ]
                : [],
            ),
            verbs: Object.freeze(verbs),
          }),
        ];
      }
      // A cage beside its reward is drawn as that reward.
      if (cages.get(itemKey(item)) === item) return [];
      const verbs = verbsOf(gap, item, false, addsOnly);
      if (verbs.length === 0) return [];
      const { shown, label, portrait } = objectFace(item);
      const { anchor, required, findingOwners } = objectMarks(shown, marked);
      return [
        Object.freeze({
          ...portrait,
          key: itemKey(item),
          label,
          group: required ? ('required' as const) : ('object' as const),
          object: item.object,
          ...(anchor === undefined ? {} : { anchor }),
          findingOwners: Object.freeze(findingOwners),
          verbs: Object.freeze(verbs),
        }),
      ];
    });
  };
  // A walk stopped by a block no live item answers has no live row: the frontier is only the gap
  // above the stopped row, offering what stands before it. A placed row waiting on unplaced
  // required actions keeps the live row there, offering those actions alone.
  const stopped = live.blocked?.kind === 'stop';
  const answering = live.blocked?.kind === 'answered' ? new Set(live.blocked.by) : undefined;
  const nextRowKey =
    stopped || answering !== undefined
      ? input.rows.find((row) => row.rank === live.frontier + 1)?.key
      : undefined;
  // The frontier gap is the next row's own place, whether the stop is that row or a boundary
  // above it (Doors open): its pickup stands with its row below the stop, not in the gap.
  const withoutNextRow = (gap: EngineGap): EngineGap =>
    nextRowKey === undefined
      ? gap
      : {
          ...gap,
          items: gap.items.filter(
            (item) => item.kind !== 'pickup' || roomActionKey(item.reference) !== nextRowKey,
          ),
        };
  /** The live row's gap: the frontier, or only the actions answering the stop. */
  const liveGap = (): EngineGap => {
    const gap = withoutNextRow(frontier);
    if (answering === undefined) return gap;
    const answers = (reference: RoomActionReference | undefined) =>
      reference !== undefined && answering.has(roomActionKey(reference));
    return {
      ...gap,
      items: gap.items.flatMap((item): EngineItem[] => {
        if (item.kind === 'pickup') return answers(item.reference) ? [item] : [];
        const verbs = item.verbs.filter((verb) => answers(verb.reference));
        return verbs.length === 0 ? [] : [{ ...item, verbs }];
      }),
    };
  };
  const gaps = live.gaps
    .filter((gap) => gap.index < live.frontier || (stopped && gap.index === live.frontier))
    .map((gap): WorkspaceLiveGap => {
      // The gap's reset is the one of the entry before it, or of a banner within it.
      const reset = input.resets
        .slice(Math.max(gap.entries.from - 1, 0), gap.entries.to)
        .find((command) => command !== undefined);
      const shown = gap.index === live.frontier ? withoutNextRow(gap) : gap;
      return Object.freeze({
        index: gap.index,
        items: Object.freeze(itemsAt(shown, false, false)),
        adds: Object.freeze(itemsAt(shown, false, true)),
        ...(reset === undefined ? {} : { reset: Object.freeze({ command: reset }) }),
      });
    });
  // An object as every gap shows it, with all its verbs, for its name and face.
  const liveObject = (
    item: Extract<LiveMapThing['item'], { readonly kind: 'object' }>,
  ): Extract<EngineItem, { readonly kind: 'object' }> | undefined => {
    const ownerKey = semanticAddressKey(item.owner);
    const found = live.gaps.flatMap((gap) =>
      gap.items.filter(
        (candidate): candidate is Extract<EngineItem, { readonly kind: 'object' }> =>
          candidate.kind === 'object' &&
          candidate.object === item.object &&
          semanticAddressKey(candidate.owner) === ownerKey,
      ),
    );
    const first = found[0];
    return first === undefined ? undefined : { ...first, verbs: found.flatMap((o) => o.verbs) };
  };
  const rowsOf = (object: Extract<EngineItem, { readonly kind: 'object' }>) => [
    ...new Set(
      object.verbs.flatMap((verb) =>
        verb.reference === undefined ? [] : [roomActionKey(verb.reference)],
      ),
    ),
  ];
  /** The live pickup a map pickup draws, from any gap. */
  const livePickup = (rowKey: string) =>
    live.gaps
      .flatMap((gap) => gap.items)
      .find(
        (candidate): candidate is Extract<EngineItem, { readonly kind: 'pickup' }> =>
          candidate.kind === 'pickup' && roomActionKey(candidate.reference) === rowKey,
      );
  // Each placed thing pictured as its live chip or row is. The wheel and a Fields cage left
  // without its reward stay the map's own marks; a cage holding its reward is that reward's mark.
  const mapThing = (
    thing: LiveMapThing,
    rewardsShown: ReadonlySet<string>,
  ): WorkspaceLiveMapThing | undefined => {
    const item = thing.item;
    const locked = thing.locked === true ? { locked: true as const } : {};
    if (item.kind === 'pickup') {
      const { face, name } = named(item.reference);
      const rowKey = roomActionKey(item.reference);
      const pickup = livePickup(rowKey);
      const key = pickup === undefined ? undefined : itemKey(pickup);
      const cage = live.gaps
        .flatMap((gap) => gap.items)
        .find((candidate) => key !== undefined && cagedRewardKey(candidate) === key);
      const cageRows = cage?.kind === 'object' ? rowsOf(liveObject(cage) ?? cage) : [];
      return Object.freeze({
        ...face,
        ...locked,
        key: `pickup:${rowKey}`,
        label: face.place === undefined ? name : `${name} · ${face.place.label}`,
        spot: thing.spot,
        ...(pickup === undefined
          ? {}
          : {
              verbs: Object.freeze({
                item: itemKey(pickup),
                rows: Object.freeze([...cageRows, rowKey]),
              }),
            }),
      });
    }
    const ownerKey = semanticAddressKey(item.owner);
    const object = liveObject(item);
    if (object === undefined) return undefined;
    if (rewardsShown.has(itemKey(object)) && cagedRewardKey(object) !== undefined) return undefined;
    const part = thing.part;
    const rows = Object.freeze(rowsOf(object));
    if (item.object === 'rewardWheel' || item.object === 'fieldsCage')
      return part !== undefined
        ? undefined
        : Object.freeze({
            key: `${item.object}:${ownerKey}`,
            label: objectFace(object).label,
            object: item.object,
            spot: thing.spot,
            verbs: Object.freeze({ item: itemKey(object), rows }),
            ownMark: true as const,
          });
    if (part !== undefined) {
      // A Shop item or the Travel Deal refill is pictured as the item it sells.
      const reference = object.verbs.find((verb) =>
        part.kind === 'shopOffer'
          ? verb.reference?.kind === 'interactShopOffer' &&
            verb.reference.offerKey === part.offerKey
          : verb.reference?.kind === 'interactAcquisitionEntry',
      )?.reference;
      if (reference === undefined) return undefined;
      const { face, name } = named(reference);
      return Object.freeze({
        ...face,
        key: `${item.object}:${ownerKey}:${part.kind === 'travelDealRefill' ? part.kind : part.offerKey}`,
        label: name,
        spot: thing.spot,
        verbs: Object.freeze({
          item: itemKey(object),
          acts: roomActionKey(reference),
          rows: Object.freeze([roomActionKey(reference)]),
        }),
      });
    }
    const { label, portrait, named: standing } = objectFace(object);
    // The pedestal is pictured and named as the item standing on it, as a Shop item is.
    const reward = item.object === 'contractPedestal' ? standing?.face.reward : undefined;
    return Object.freeze({
      ...portrait,
      ...(reward === undefined ? {} : { reward }),
      key: `${item.object}:${ownerKey}`,
      label: reward === undefined ? label : standing!.name,
      object: item.object,
      spot: thing.spot,
      verbs: Object.freeze({ item: itemKey(object), rows }),
    });
  };
  const mapFoe = (foe: LiveMapFoe): WorkspaceLiveMapFoe =>
    Object.freeze({
      kind: foe.kind,
      phaseKey: foe.phaseKey,
      definitionKey: foe.definitionKey,
      label:
        input.catalog.encounterDefinitions.byKey[foe.definitionKey]?.label ?? foe.definitionKey,
      icon: liveMapFoeIcon({
        biomeKey: owner.biomeKey,
        declaration: input.declaration,
        kind: foe.kind,
        definitionKey: foe.definitionKey,
      }),
      spot: foe.spot,
    });
  /** The live pickups a moment's things draw, by their item key. */
  const rewardsShownIn = (things: readonly LiveMapThing[]): ReadonlySet<string> =>
    new Set(
      things.flatMap((thing) => {
        if (thing.item.kind !== 'pickup') return [];
        const pickup = livePickup(roomActionKey(thing.item.reference));
        return pickup === undefined ? [] : [itemKey(pickup)];
      }),
    );
  const mapMoment = (
    moment: Pick<LiveMapMoment, 'things'> & Partial<Pick<LiveMapMoment, 'hero' | 'foe'>>,
  ): WorkspaceLiveMapMoment => {
    const rewards = rewardsShownIn(moment.things);
    return Object.freeze({
      ...(moment.hero === undefined ? {} : { hero: moment.hero }),
      things: Object.freeze(moment.things.flatMap((thing) => mapThing(thing, rewards) ?? [])),
      ...(moment.foe === undefined ? {} : { foe: mapFoe(moment.foe) }),
    });
  };
  let map: WorkspaceLiveMap | null | undefined;
  const loadMap = (): WorkspaceLiveMap | undefined => {
    if (map === undefined) {
      const placed = input.liveMap?.(live);
      map =
        placed === undefined
          ? null
          : Object.freeze({
              moments: Object.freeze(
                placed.moments.map((moment) =>
                  Object.freeze({ entry: moment.entry, ...mapMoment(moment) }),
                ),
              ),
              ...(placed.end === undefined ? {} : { end: mapMoment(placed.end) }),
            });
    }
    return map ?? undefined;
  };
  return Object.freeze({
    menuAt,
    frontier: live.frontier,
    items: Object.freeze(stopped ? [] : itemsAt(liveGap(), true, false)),
    adds: Object.freeze(stopped ? [] : itemsAt(liveGap(), true, true)),
    gaps: Object.freeze(gaps),
    map: Object.freeze({ load: loadMap }),
  });
}
