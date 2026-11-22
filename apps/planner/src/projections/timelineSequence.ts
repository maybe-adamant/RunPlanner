import {
  actionMomentControls,
  boundaryMomentControls,
  effectMomentControl,
  encounterMomentControl,
  rowMomentControls,
  wheelPickControl,
  type MomentControl,
  type MomentControlRoom,
} from './momentControls';
import type {
  WorkspaceLiveVerb,
  WorkspaceRoomActionRow,
  WorkspaceRoomActions,
  WorkspaceRoomLifecycleBoundary,
  WorkspaceRoomLifecycleTimelineEntry,
  WorkspaceRewardWheelDescriptor,
  WorkspaceShipPhasePresentation,
} from '@planner/projections/structured-workspace';

/** What a live thing pictures. */
type Face = Omit<WorkspaceLiveVerb, 'key' | 'label' | 'action' | 'acts' | 'door'>;

type BoundaryEntry = Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'boundary' }>;
type ActionEntry = Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'action' }>;

/**
 * One row of a room's Timeline (or a Ship phase's), in the order the Timeline shows them.
 * `moment` names the moment the row is, shared with the moment rail; a spawn, a timed
 * growth or the live Next row stands under the moment before it.
 */
export type TimelineSequenceItem = (
  | {
      /** A room event, an action row, what the game spawned, or a timed growth. */
      readonly kind: 'entry';
      readonly entry: WorkspaceRoomLifecycleTimelineEntry;
    }
  /** A Ship phase's wheel opening, showing its offers. */
  | { readonly kind: 'wheelsOpen'; readonly entry: BoundaryEntry }
  /** The wheel's choice: at its own action, or beside its offers while it has none. */
  | {
      readonly kind: 'selectWheel';
      readonly wheel: WorkspaceRewardWheelDescriptor;
      readonly anchor?: ActionEntry;
    }
  /** The live Next row. */
  | { readonly kind: 'next' }
  /** A Doors opened row the room's entries lack. */
  | { readonly kind: 'doorsOpened' }
  /** The room's last row: how it is left, or where the plan ends. */
  | { readonly kind: 'leave' }
) & { readonly moment: string | undefined };

/** The key a moment and its Timeline rows share. */
export const timelineMomentKey = {
  event: (boundaryKey: string) => `event:${boundaryKey}`,
  action: (actionKey: string) => `action:${actionKey}`,
  selectWheel: (wheelKey: string) => `selectWheel:${wheelKey}`,
  doorsOpened: 'doorsOpened',
  leave: 'leave',
} as const;

/** The room's doors as its Timeline ends with them. */
export interface TimelineSequenceDoors {
  /** False where the room shows no Doors opened row, only its last row. */
  readonly doorsOpenRow?: false;
  /** The plan's saved end keeps the last row while the room is unsettled. */
  readonly endsPlan?: true;
  /** The room's last row, when it has one. */
  readonly leave?: unknown;
}

/**
 * A room's Timeline rows in order: its entries, a Ship wheel's offers and choice, the live
 * Next row (at the walk's frontier, so above a stopped row it answers), then the doors and the
 * way out. A Ship tab reads its phase; only the last phase ends with the room's doors.
 */
export function roomTimelineSequence({
  actions,
  doors,
  phase,
  phases = [],
}: {
  readonly actions: WorkspaceRoomActions | undefined;
  readonly doors: TimelineSequenceDoors | undefined;
  readonly phase?: WorkspaceShipPhasePresentation | undefined;
  readonly phases?: readonly WorkspaceShipPhasePresentation[];
}): readonly TimelineSequenceItem[] {
  if (
    phase !== undefined &&
    phase.waitsOn === undefined &&
    phase.actionRows.length === 0 &&
    phase.timeline.length === 0
  )
    return [];
  const waits = phase === undefined ? actions?.timeline.waitsOn : phase.waitsOn;
  const entries =
    waits !== undefined
      ? []
      : phase === undefined
        ? (actions?.timeline.entries ?? [])
        : phase.timeline;
  const rows = new Map((actions?.rows ?? []).map((row) => [row.key, row]));
  const wheel = actions === undefined ? undefined : phase?.wheel;
  const isWheelChoice = (entry: WorkspaceRoomLifecycleTimelineEntry): entry is ActionEntry => {
    if (wheel === undefined || entry.kind !== 'action') return false;
    if (entry.presentation !== 'rewardWheelAnchor') return false;
    const reference = rows.get(entry.actionKey)?.reference;
    return reference?.kind === 'chooseRewardWheel' && reference.wheelKey === wheel.key;
  };
  const choiceAnchored = entries.some(isWheelChoice);
  const items: TimelineSequenceItem[] = [];
  const previous = (): string | undefined => items.at(-1)?.moment;
  const next =
    (actions?.live?.items.length ?? 0) > 0 &&
    (phase === undefined || (phase.holdsLive === true && phase.waitsOn === undefined));
  const frontier = actions?.live?.frontier;
  let nextPlaced = false;
  for (const entry of entries) {
    // Next stands in the frontier gap: above a row the walk stopped at, waiting on what it offers.
    if (
      next &&
      !nextPlaced &&
      frontier !== undefined &&
      entry.kind === 'action' &&
      entry.rank > frontier
    ) {
      items.push({ kind: 'next', moment: previous() });
      nextPlaced = true;
    }
    if (
      wheel !== undefined &&
      entry.kind === 'boundary' &&
      entry.boundary.kind === 'wheelsOpen' &&
      entry.boundary.wheelKey === wheel.key
    ) {
      items.push({
        kind: 'wheelsOpen',
        entry,
        moment: timelineMomentKey.event(entry.boundary.key),
      });
      if (!choiceAnchored)
        items.push({
          kind: 'selectWheel',
          wheel,
          moment: timelineMomentKey.selectWheel(wheel.key),
        });
      continue;
    }
    if (wheel !== undefined && isWheelChoice(entry)) {
      items.push({
        kind: 'selectWheel',
        wheel,
        anchor: entry,
        moment: timelineMomentKey.selectWheel(wheel.key),
      });
      continue;
    }
    switch (entry.kind) {
      case 'boundary':
        items.push({ kind: 'entry', entry, moment: timelineMomentKey.event(entry.boundary.key) });
        break;
      case 'action':
        if (entry.presentation === 'row' && rows.has(entry.actionKey))
          items.push({ kind: 'entry', entry, moment: timelineMomentKey.action(entry.actionKey) });
        break;
      case 'spawned':
      case 'automaticEffect':
        items.push({ kind: 'entry', entry, moment: previous() });
        break;
    }
  }
  if (next && !nextPlaced) items.push({ kind: 'next', moment: previous() });
  const roomDoors = phase === undefined || phase.key === phases.at(-1)?.key ? doors : undefined;
  if (roomDoors === undefined) return items;
  const leave = roomDoors.leave !== undefined && roomDoors.leave !== null;
  if (actions?.timeline.doorsWait === true) {
    if (roomDoors.endsPlan === true && leave)
      items.push({ kind: 'leave', moment: timelineMomentKey.leave });
    return items;
  }
  const doorsOpenedEntry = entries.some(
    (entry) => entry.kind === 'boundary' && entry.boundary.kind === 'doorsOpened',
  );
  if (!doorsOpenedEntry && roomDoors.doorsOpenRow !== false)
    items.push({ kind: 'doorsOpened', moment: timelineMomentKey.doorsOpened });
  if (leave) items.push({ kind: 'leave', moment: timelineMomentKey.leave });
  return items;
}

/**
 * One moment of a room's Timeline, as the moment rail marks it: a room event
 * or an action between events. The last moment is the room as it stands now.
 */
export interface RoomMoment {
  /** The moment's key, shared with its Timeline rows. */
  readonly key: string;
  readonly kind: 'event' | 'action';
  /** The moment's Timeline name, which names its mark. */
  readonly label: string;
  /** The room event a mark pictures, as the Timeline's event marker draws it. */
  readonly event?: WorkspaceRoomLifecycleBoundary['kind'];
  /** The room's way out, which ends its Timeline's spine. */
  readonly end?: true;
  /** The moment in Timeline wording, for the rail's caption. */
  readonly caption: string;
  /** The phase or Fields cage group the moment falls in, where the room has several. */
  readonly group?: { readonly key: string; readonly label: string };
  /**
   * The Timeline entry whose state the moment shows, keyed as its own moment: a wheel's
   * choice shows its row, or its Wheels opened while it has none. Absent for the doors and
   * the way out, which show the room as it is left.
   */
  readonly shows?: string;
  /**
   * The gap right after the moment, where an action added at it goes; absent for the doors
   * and the way out, which stand at the walk's frontier.
   */
  readonly gap?: number;
  /** The action row the moment is, whose verb can be replaced in place. */
  readonly row?: string;
  /** An action's verb, as its Timeline row says it. */
  readonly verb?: string | undefined;
  /** What an action row pictures: the reward, NPC, trait, encounter or object it acts on. */
  readonly face?: Face | undefined;
  /** The Ship wheel a wheel's choice picks from, by its key. */
  readonly wheel?: string;
  /**
   * The choices the moment holds, in Timeline order: its own line's (a row's results, an
   * event's encounter choices and a Boss defeat's draws), then the timed growths under it.
   */
  readonly controls: readonly MomentControl[];
}

/** What a row pictures, as a live thing of its kind would. */
function rowFace(row: WorkspaceRoomActionRow): Face {
  const parts = row.labelParts;
  return {
    reference: row.reference,
    ...(row.sourceFamily === undefined ? {} : { sourceFamily: row.sourceFamily }),
    ...(row.challengeSwitchKind === undefined
      ? {}
      : { challengeSwitchKind: row.challengeSwitchKind }),
    ...(parts?.reward === undefined ? {} : { reward: parts.reward }),
    ...(parts?.npcKey === undefined ? {} : { npcKey: parts.npcKey }),
    ...(parts?.encounterKey === undefined ? {} : { encounterKey: parts.encounterKey }),
    ...(parts?.traitKey === undefined ? {} : { traitKey: parts.traitKey }),
    ...(parts?.place === undefined ? {} : { place: parts.place }),
  };
}

/** The moments of a Timeline sequence: every row that is its own moment, in order. */
export function roomMoments(
  sequence: readonly TimelineSequenceItem[],
  actions: WorkspaceRoomActions | undefined,
  room: MomentControlRoom,
): readonly RoomMoment[] {
  const rowByKey = new Map((actions?.rows ?? []).map((row) => [row.key, row]));
  const rowControls = (actionKey: string): readonly MomentControl[] => {
    const row = rowByKey.get(actionKey);
    return row === undefined ? [] : rowMomentControls(row, room.interactions);
  };
  // A group is named by its phase chip or its Fields cage, which only rooms of several carry.
  const groupLabel = new Map<string, string>();
  for (const item of sequence) {
    if (item.kind !== 'entry' && item.kind !== 'wheelsOpen') continue;
    const entry = item.entry;
    if (entry.kind !== 'boundary' || !('phaseKey' in entry.boundary)) continue;
    const label = entry.fieldsCage?.cage ?? entry.phaseTitle?.phase;
    if (label !== undefined && !groupLabel.has(entry.boundary.phaseKey))
      groupLabel.set(entry.boundary.phaseKey, label);
  }
  const group = (phaseKey: string | undefined): Pick<RoomMoment, 'group'> => {
    const label = phaseKey === undefined ? undefined : groupLabel.get(phaseKey);
    return label === undefined || phaseKey === undefined ? {} : { group: { key: phaseKey, label } };
  };
  const event = (entry: BoundaryEntry, key: string): RoomMoment => {
    const name = entry.phaseTitle?.marker ?? entry.label;
    return {
      key,
      kind: 'event',
      label: name,
      event: entry.boundary.kind,
      shows: key,
      caption: `At: ${entry.phaseTitle === undefined ? name : `${name} · ${entry.phaseTitle.phase}`}`,
      ...group('phaseKey' in entry.boundary ? entry.boundary.phaseKey : undefined),
      gap: entry.dropIndex,
      controls: [
        ...(entry.supplement === undefined ? [] : [encounterMomentControl(entry.supplement)]),
        ...boundaryMomentControls(entry.boundary, room),
      ],
    };
  };
  // A timed growth stands under the moment before it, which settles it.
  const effects = new Map<string, MomentControl[]>();
  for (const item of sequence) {
    if (item.kind !== 'entry' || item.entry.kind !== 'automaticEffect' || item.moment === undefined)
      continue;
    const control = effectMomentControl(item.entry, actions);
    if (control !== undefined)
      effects.set(item.moment, [...(effects.get(item.moment) ?? []), control]);
  }
  const withEffects = (moment: RoomMoment): RoomMoment => {
    const settled = effects.get(moment.key);
    return settled === undefined
      ? moment
      : { ...moment, controls: [...moment.controls, ...settled] };
  };
  let wheelsOpened: string | undefined;
  const moments = sequence.flatMap((item): RoomMoment[] => {
    const key = item.moment;
    if (key === undefined) return [];
    switch (item.kind) {
      case 'wheelsOpen':
        wheelsOpened = key;
        return [event(item.entry, key)];
      case 'entry': {
        const entry = item.entry;
        if (entry.kind === 'boundary') return [event(entry, key)];
        if (entry.kind !== 'action') return [];
        const row = rowByKey.get(entry.actionKey);
        const label = row?.label ?? '';
        return [
          {
            key,
            kind: 'action',
            label,
            caption: `After: ${label}`,
            ...group(entry.phaseKey),
            shows: key,
            gap: entry.rank,
            row: entry.actionKey,
            verb: row?.unlockDoorLabel === undefined ? row?.labelParts?.verb : 'Unlock',
            face: row === undefined ? undefined : rowFace(row),
            controls:
              row === undefined
                ? []
                : actionMomentControls(row, entry.supplement, room.interactions),
          },
        ];
      }
      case 'selectWheel':
        return [
          {
            key,
            kind: 'action',
            label: 'Select wheel',
            caption: 'After: Select wheel',
            ...group(item.anchor?.phaseKey),
            ...(item.anchor !== undefined
              ? {
                  shows: timelineMomentKey.action(item.anchor.actionKey),
                  gap: item.anchor.rank,
                  row: item.anchor.actionKey,
                }
              : wheelsOpened === undefined
                ? {}
                : { shows: wheelsOpened }),
            wheel: item.wheel.key,
            controls: [
              ...(item.anchor === undefined ? [] : rowControls(item.anchor.actionKey)),
              wheelPickControl(item.wheel),
            ],
          },
        ];
      case 'next':
        return [];
      case 'doorsOpened':
        return [
          {
            key,
            kind: 'event',
            label: 'Doors opened',
            event: 'doorsOpened',
            caption: 'At: Doors opened',
            controls: [],
          },
        ];
      case 'leave':
        return [
          {
            key,
            kind: 'event',
            label: 'Leave room',
            end: true,
            caption: 'At: Leave room',
            controls: [],
          },
        ];
    }
  });
  return moments.map(withEffects);
}
