import {
  createRoomActionAddress,
  createBiomeAddress,
  rerollActionKey,
  rerollSurfaceKey,
  roomActionKey,
  semanticAddressKey,
  type OccurrenceAddress,
  type ProjectCommand,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import type {
  LiveGap,
  LiveMapFoe,
  LiveMapMoment,
  LiveMapThing,
  LivePosition,
  LiveRoom,
  LiveRoomMap,
  LiveVerb,
} from '@run-planner/engine/simulation';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';

import { rewardExclusionText } from '@planner/projections/contextual/contextualOptions';
import { summarizeRewardOffer } from '@planner/projections/rewards/rewardOfferSummary';

import { challengeSwitchKindLabel } from '@planner/projections/challengeSwitchCopy';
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
  WorkspaceLiveVerb,
  WorkspaceLiveVerbAction,
  WorkspaceRoomActionRow,
  WorkspaceRoomLive,
  WorkspaceVerbMenuEntry,
  WorkspaceVerbMenus,
} from '../contracts/timeline';
import type { WorkspaceLoadable } from '../contracts/structure';
import type { OccurrenceActionLabelParts } from './occurrence-action-label';
import { spawnedRewardFace } from './occurrence-spawned-loot-projection';

type EngineGap = LiveRoom['gaps'][number];
type EngineItem = EngineGap['items'][number];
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

const verbWords: Readonly<Record<LiveVerb['verb'], string>> = {
  pickUp: 'Collect',
  goldify: 'Goldify',
  transform: 'Transform',
  buy: 'Buy',
  rush: 'Rush',
  sell: 'Sell',
  reroll: 'Reroll',
  choose: 'Choose',
  talkTo: 'Talk to',
  unlock: 'Unlock',
  use: 'Use',
  press: 'Press',
};

/**
 * Adapts the engine's live room to the Timeline: the live row at its frontier and the menu of
 * each gap before it, each thing live there with the verbs it offers, named and pictured as
 * the rows they act on. What is live, its verbs, their commands and each gap's reset are the
 * engine's.
 */
export function projectRoomLive(input: {
  readonly catalog: Catalog;
  readonly owner: OccurrenceAddress;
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
    // The row's own reward keeps its boost, Trial side and shop item.
    const reward = parts.reward ?? (spawned === undefined ? undefined : spawnedRewardFace(spawned));
    const face: WorkspaceLiveFace = Object.freeze({
      reference,
      ...(row?.sourceFamily === undefined ? {} : { sourceFamily: row.sourceFamily }),
      ...(row?.challengeSwitchKind === undefined
        ? {}
        : { challengeSwitchKind: row.challengeSwitchKind }),
      ...(reward === undefined ? {} : { reward }),
      ...(parts.npcKey === undefined ? {} : { npcKey: parts.npcKey }),
      ...(parts.traitKey === undefined ? {} : { traitKey: parts.traitKey }),
      ...(parts.encounterKey === undefined ? {} : { encounterKey: parts.encounterKey }),
      ...(parts.place === undefined ? {} : { place: parts.place }),
    });
    const name = parts.name ?? row?.label ?? reference.kind;
    // A Travel Deal item reads apart from the stocked item it restocks.
    return {
      row,
      face,
      name: parts.travelDeal === true || row?.travelDeal === true ? `${name} · Travel Deal` : name,
      slot: parts.slot ?? row?.slot,
      verb: parts.verb,
    };
  };

  /** The reward a pick makes, named; a reward with several picks names its payload alone. */
  const offerLabel = (offer: ResolvedRewardOffer) => summarizeRewardOffer(input.catalog, offer);
  /** A verb's picks as the engine settles them at the position, each its whole edit. */
  const menuEntries = (item: EngineItem, pickup: boolean): WorkspaceVerbMenuEntry[] =>
    item.verbs.flatMap((verb, index): WorkspaceVerbMenuEntry[] => {
      const subject = verb.reference === undefined ? undefined : named(verb.reference);
      const word =
        verb.verb === 'talkTo' && subject?.verb !== undefined ? subject.verb : verbWords[verb.verb];
      const label =
        pickup || subject === undefined || verb.verb === 'reroll'
          ? word
          : subject.name.startsWith(`${word} `)
            ? subject.name
            : `${word} ${subject.name}`;
      const key = `${verb.verb}:${verb.reference === undefined ? index : roomActionKey(verb.reference)}`;
      const face = subject?.face ?? {};
      const rowKey = verb.reference === undefined ? undefined : roomActionKey(verb.reference);
      const choice = verb.choice;
      const entry = (
        fields: Omit<WorkspaceVerbMenuEntry, keyof WorkspaceLiveFace>,
      ): WorkspaceVerbMenuEntry =>
        Object.freeze({ ...face, ...(rowKey === undefined ? {} : { acts: rowKey }), ...fields });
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
            return [
              entry({
                key,
                label,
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
                take: Object.freeze({
                  kind: 'rerollPress' as const,
                  interactionKey: `rerolls:${rerollSurfaceKey(choice.surface)}`,
                  ...(verb.rerollId === undefined
                    ? {}
                    : { rowKey: rerollActionKey(verb.rerollId) }),
                }),
              }),
            ];
        }
      }
      // A standing row's staged result is read on the plan as it stands.
      if (choice?.timing === 'staged' && verb.commands !== undefined)
        return [
          entry({
            key,
            label,
            ...(verb.standing === true ? { current: true as const } : {}),
            take: Object.freeze({
              kind: 'staged' as const,
              picker: choice.picker,
              owner: choice.owner,
              commands: verb.commands,
              ...(rowKey === undefined ? {} : { rowKey }),
            }),
          }),
        ];
      if (verb.standing === true)
        return [entry({ key, label, current: true, take: { kind: 'current' } })];
      if (verb.commands === undefined || verb.commands.length === 0) return [];
      return [
        entry({
          key,
          label,
          take: Object.freeze({
            kind: 'apply' as const,
            intent: Object.freeze({ commands: verb.commands }),
            ...(choice?.timing === 'after' && rowKey !== undefined
              ? { opens: Object.freeze({ rowKey, choice: choice.picker }) }
              : {}),
          }),
        }),
      ];
    });
  const itemKey = (item: EngineItem) =>
    item.kind === 'pickup'
      ? semanticAddressKey(item.owner)
      : `${item.object}:${semanticAddressKey(item.owner)}`;
  const rebuiltEntry = ({ action, ...verb }: WorkspaceLiveVerb): WorkspaceVerbMenuEntry =>
    Object.freeze({
      ...verb,
      ...(action.kind === 'current' ? { current: true as const } : {}),
      take:
        action.kind === 'choose'
          ? Object.freeze({
              kind: 'next' as const,
              choiceLabel: 'Side',
              entries: Object.freeze(
                action.choices.map((choice) =>
                  Object.freeze({
                    key: `${verb.key}:${choice.key}`,
                    label: choice.label,
                    ...(choice.offer === undefined ? {} : { offer: choice.offer }),
                    take: Object.freeze({ kind: 'commit' as const, intent: choice.intent }),
                  }),
                ),
              ),
            })
          : action.kind === 'rerollPress'
            ? Object.freeze({
                kind: 'rerollPress' as const,
                interactionKey: action.interactionKey,
                ...(action.opens === undefined ? {} : { rowKey: action.opens.rowKey }),
              })
            : action,
    });
  const menus = new Map<string, WorkspaceLoadable<WorkspaceVerbMenus | undefined>>();
  const menuAt: WorkspaceRoomLive['menuAt'] = (position) => {
    if (position.kind !== 'moment') return positionMenu(position);
    const cacheKey = `moment:${position.index}:${position.rowKey ?? ''}`;
    const existing = menus.get(cacheKey);
    if (existing !== undefined) return existing;
    const gapMenu = positionMenu({ kind: 'gap', index: position.index });
    const rowMenu =
      position.rowKey === undefined
        ? undefined
        : positionMenu({ kind: 'row', rowKey: position.rowKey });
    const loadable = Object.freeze({
      // The moment's own row lists its thing's verbs in place; every other thing, and every
      // other part of the same object, the gap's.
      load: (): WorkspaceVerbMenus | undefined => {
        const atGap = gapMenu.load();
        const atRow = rowMenu?.load();
        if (atRow === undefined) return atGap;
        const items = new Map(atGap?.items ?? []);
        for (const [key, own] of atRow.items) {
          const acted = new Set(own.map((entry) => entry.acts));
          const others = (items.get(key) ?? []).filter(
            (entry) => entry.acts !== undefined && !acted.has(entry.acts),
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
  ): WorkspaceLoadable<WorkspaceVerbMenus | undefined> => {
    const cacheKey = position.kind === 'gap' ? `gap:${position.index}` : `row:${position.rowKey}`;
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
        if (gap === undefined) {
          // At a stop no live item answers, the engine settles no position: the rebuilt
          // gap's verbs, which the `+` above the stopped row shows, are offered as they stand.
          const rebuilt =
            position.kind === 'gap'
              ? live.gaps.find((candidate) => candidate.index === position.index)
              : undefined;
          if (rebuilt === undefined) return undefined;
          return Object.freeze({
            items: new Map(
              rebuilt.items.map((item) => [
                itemKey(item),
                Object.freeze(verbsOf(rebuilt, item, item.kind === 'pickup').map(rebuiltEntry)),
              ]),
            ),
          });
        }
        return Object.freeze({
          items: new Map(
            gap.items.map((item) => [
              itemKey(item),
              Object.freeze(menuEntries(item, item.kind === 'pickup')),
            ]),
          ),
        });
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
            ...(verb.rerollId === undefined
              ? {}
              : {
                  opens: Object.freeze({
                    rowKey: rerollActionKey(verb.rerollId),
                    choice: 'rerollResult' as const,
                  }),
                }),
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
      ...(choice?.timing === 'after' && verb.reference !== undefined
        ? {
            opens: Object.freeze({ rowKey: roomActionKey(verb.reference), choice: choice.picker }),
          }
        : {}),
    });
  };
  const verbsOf = (gap: EngineGap, item: EngineItem, pickup: boolean): WorkspaceLiveVerb[] => {
    const verbs = item.verbs.flatMap((verb, index) => {
      if (verb.standing === true) return [];
      const action = verbAction(gap, verb);
      if (action === undefined) return [];
      const subject = verb.reference === undefined ? undefined : named(verb.reference);
      // A contact fought rather than talked to says its row's own verb.
      const word =
        verb.verb === 'talkTo' && subject?.verb !== undefined ? subject.verb : verbWords[verb.verb];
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
          ? challengeSwitchKindLabel(face.row.challengeSwitchKind)
          : objectNames[item.object];
    const portrait =
      face === undefined
        ? {}
        : {
            reference: first!,
            ...(face.face.npcKey === undefined ? {} : { npcKey: face.face.npcKey }),
            ...(face.face.encounterKey === undefined
              ? {}
              : { encounterKey: face.face.encounterKey }),
            ...(face.face.challengeSwitchKind === undefined
              ? {}
              : { challengeSwitchKind: face.face.challengeSwitchKind }),
            ...(item.object === 'fieldsCage' && face.face.place !== undefined
              ? { place: face.face.place }
              : {}),
          };
    return { shown, label, portrait };
  };
  // Findings mark and lead to the live row alone; an earlier gap only offers its verbs.
  const itemsAt = (gap: EngineGap, marked: boolean) =>
    gap.items.flatMap((item): WorkspaceLiveItem[] => {
      if (item.kind === 'pickup') {
        const { row, face, name } = named(item.reference);
        const verbs = verbsOf(gap, item, true);
        const locked = item.lockedUntil !== undefined;
        // A required pickup stays shown without a verb here: its findings mark it.
        if (verbs.length === 0 && (!marked || (!locked && item.participation !== 'required')))
          return [];
        return [
          Object.freeze({
            ...face,
            key: semanticAddressKey(item.owner),
            label: face.place === undefined ? name : `${name} · ${face.place.label}`,
            group: item.participation,
            ...(locked ? { locked: true as const } : {}),
            ...(!marked || row === undefined || row.rank !== null ? {} : { anchor: row.address }),
            findingOwners: Object.freeze(
              marked
                ? [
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
      const verbs = verbsOf(gap, item, false);
      if (verbs.length === 0) return [];
      const { shown, label, portrait } = objectFace(item);
      // A required row off the Timeline first, then any other, takes its findings' navigation.
      const unplaced = shown.flatMap((verb) => {
        const row =
          verb.reference === undefined ? undefined : rowByKey.get(roomActionKey(verb.reference));
        return row === undefined || row.rank !== null ? [] : [row];
      });
      const anchor = marked
        ? (unplaced.find((row) => row.participation === 'required') ?? unplaced[0])
        : undefined;
      return [
        Object.freeze({
          ...portrait,
          key: `${item.object}:${semanticAddressKey(item.owner)}`,
          label,
          group: shown.some((verb) => verb.participation === 'required')
            ? ('required' as const)
            : ('object' as const),
          object: item.object,
          ...(anchor === undefined ? {} : { anchor: anchor.address }),
          findingOwners: Object.freeze(
            shown.flatMap((verb) =>
              !marked || verb.reference === undefined
                ? []
                : [
                    rowByKey.get(roomActionKey(verb.reference))?.address ??
                      createRoomActionAddress(
                        biome,
                        owner.occurrenceId,
                        roomActionKey(verb.reference),
                      ),
                  ],
            ),
          ),
          verbs: Object.freeze(verbs),
        }),
      ];
    });
  // A walk stopped by anything but an unplaced required item has no live row: the frontier is
  // only the gap above the stopped row, offering what stands before it.
  const stopped = live.blocked?.kind === 'stop';
  const nextRowKey = stopped
    ? input.rows.find((row) => row.rank === live.frontier + 1)?.key
    : undefined;
  const gaps = live.gaps
    .filter((gap) => gap.index < live.frontier || (stopped && gap.index === live.frontier))
    .map((gap): WorkspaceLiveGap => {
      // The gap's reset is the one of the entry before it, or of a banner within it.
      const reset = input.resets
        .slice(Math.max(gap.entries.from - 1, 0), gap.entries.to)
        .find((command) => command !== undefined);
      // The frontier gap is the next row's own place, whether the stop is that row or a boundary
      // above it (Doors open): its pickup stands with its row below the stop, not in the gap.
      const shown =
        gap.index === live.frontier && nextRowKey !== undefined
          ? {
              ...gap,
              items: gap.items.filter(
                (item) => item.kind !== 'pickup' || roomActionKey(item.reference) !== nextRowKey,
              ),
            }
          : gap;
      return Object.freeze({
        index: gap.index,
        items: Object.freeze(itemsAt(shown, false)),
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
  // Each placed thing pictured as its live chip or row is. The wheel and a Fields cage stay the
  // map's own marks, a cage's ring holding its caged reward.
  const mapThing = (thing: LiveMapThing): WorkspaceLiveMapThing | undefined => {
    const item = thing.item;
    const locked = thing.locked === true ? { locked: true as const } : {};
    if (item.kind === 'pickup') {
      const { face, name } = named(item.reference);
      const rowKey = roomActionKey(item.reference);
      const pickup = live.gaps
        .flatMap((gap) => gap.items)
        .find(
          (candidate) =>
            candidate.kind === 'pickup' && roomActionKey(candidate.reference) === rowKey,
        );
      return Object.freeze({
        ...face,
        ...locked,
        key: `pickup:${rowKey}`,
        label: face.place === undefined ? name : `${name} · ${face.place.label}`,
        spot: thing.spot,
        ...(pickup === undefined ? {} : { verbs: Object.freeze({ item: itemKey(pickup) }) }),
      });
    }
    const ownerKey = semanticAddressKey(item.owner);
    const object = liveObject(item);
    if (object === undefined) return undefined;
    const part = thing.part;
    if (item.object === 'rewardWheel' || item.object === 'fieldsCage')
      return part !== undefined
        ? undefined
        : Object.freeze({
            key: `${item.object}:${ownerKey}`,
            label: objectFace(object).label,
            object: item.object,
            spot: thing.spot,
            verbs: Object.freeze({ item: itemKey(object) }),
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
        verbs: Object.freeze({ item: itemKey(object), acts: roomActionKey(reference) }),
      });
    }
    const { label, portrait } = objectFace(object);
    return Object.freeze({
      ...portrait,
      key: `${item.object}:${ownerKey}`,
      label,
      object: item.object,
      spot: thing.spot,
      verbs: Object.freeze({ item: itemKey(object) }),
    });
  };
  const mapFoe = (foe: LiveMapFoe): WorkspaceLiveMapFoe =>
    Object.freeze({
      kind: foe.kind,
      phaseKey: foe.phaseKey,
      definitionKey: foe.definitionKey,
      label:
        input.catalog.encounterDefinitions.byKey[foe.definitionKey]?.label ?? foe.definitionKey,
      spot: foe.spot,
    });
  const mapMoment = (
    moment: Pick<LiveMapMoment, 'things'> & Partial<Pick<LiveMapMoment, 'hero' | 'foe'>>,
  ): WorkspaceLiveMapMoment =>
    Object.freeze({
      ...(moment.hero === undefined ? {} : { hero: moment.hero }),
      things: Object.freeze(moment.things.flatMap((thing) => mapThing(thing) ?? [])),
      ...(moment.foe === undefined ? {} : { foe: mapFoe(moment.foe) }),
    });
  let map: WorkspaceLiveMap | null | undefined;
  const loadMap = (): WorkspaceLiveMap | undefined => {
    if (map === undefined) {
      const placed = input.liveMap?.(live);
      map =
        placed === undefined
          ? null
          : Object.freeze({
              ...(placed.entry === undefined ? {} : { entry: placed.entry }),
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
    items: Object.freeze(stopped ? [] : itemsAt(frontier, true)),
    gaps: Object.freeze(gaps),
    map: Object.freeze({ load: loadMap }),
  });
}
