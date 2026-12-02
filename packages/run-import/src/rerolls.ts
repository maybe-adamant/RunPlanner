import {
  createBiomeAddress,
  createHubDecisionAddress,
  createHubRerollAddress,
  hubRerollOwner,
  nativeRewardOf,
  rerollResult,
  screenRerollSupported,
  type BiomeAddress,
  type HubDecision,
  type ProjectCommand,
  type RerolledRewardOwner,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  locallyValidRewardOffers,
  opensLevelChoiceScreen,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import { hubStaysForProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import type { RunRecord, RunRecordRoom, RunRecordTraitScreen } from './run-record/model';
import type { RunImportContext } from './import';
import type { RoomView } from './room-view';
import { authoredOccurrence, recordHubStay } from './occurrences';
import type { RunImportReportEntry } from './report';
import {
  bracketClosed,
  bracketDraws,
  bracketStoresMatch,
  poolSpends,
  type Replaced,
} from './store-brackets';
import { chooseRoomFit, exitFingerprint, searchRoom } from './room-search';
import { recordedOffer } from './vocabulary';

/** A rerolled screen: a record trait screen by its position, or the room's Well or Pool. */
type RerolledScreen = number | 'well' | 'pool';

interface RoomScreenRerolls {
  readonly counts: ReadonlyMap<RerolledScreen, number>;
  /** More than one of the room's screens could have taken a loot screen's rerolls. */
  readonly ambiguous: boolean;
  /** Reroll ids naming no screen the plan can reroll. */
  readonly unsupported: number;
}

/** Whether a record trait screen's giver shows the native reroll button. */
function rerollableScreen(catalog: Catalog, screen: RunRecordTraitScreen): boolean {
  if (opensLevelChoiceScreen(catalog.rewards, screen.giver))
    return screenRerollSupported(catalog, { kind: 'levelChoice', rewardType: screen.giver });
  const giverKey = catalog.traitGiverByAcquisitionGameName[screen.giver];
  return giverKey !== undefined && screenRerollSupported(catalog, { kind: 'traitOffer', giverKey });
}

/**
 * Each screen's reroll count in one record room. A loot screen's id is its
 * object id, which no screen record keeps: one rerolled loot screen among one
 * rerollable screen is exact, otherwise the ids in ascending order take the
 * rerollable screens in record order.
 */
function roomScreenRerolls(catalog: Catalog, room: RunRecordRoom): RoomScreenRerolls {
  const counts = new Map<RerolledScreen, number>();
  let unsupported = 0;
  const loot: { readonly id: number; readonly count: number }[] = [];
  const objects = catalog.roomFeatureObjects;
  for (const [id, count] of Object.entries(room.spentRerolls ?? {})) {
    if (id === objects.stygianWell.screenName) counts.set('well', count);
    else if (id === objects.purgingPool.screenName) counts.set('pool', count);
    else if (/^\d+$/.test(id)) loot.push({ id: Number(id), count });
    else unsupported += 1;
  }
  const screens = room.traitScreens.flatMap((screen, position) =>
    rerollableScreen(catalog, screen) ? [position] : [],
  );
  loot.sort((left, right) => left.id - right.id);
  for (const [index, { count }] of loot.entries()) {
    const position = screens[index];
    if (position === undefined) unsupported += 1;
    else counts.set(position, count);
  }
  const sameCounts = new Set(loot.map((entry) => entry.count)).size <= 1;
  return {
    counts,
    ambiguous: loot.length > 0 && !(loot.length === screens.length && sameCounts),
    unsupported,
  };
}

/**
 * Authors a screen's recorded rerolls once its final rows are authored. The
 * record keeps only the final screen, so the earlier screens are guessed and
 * reported; rerolls the engine refuses or no guess supports are reported and
 * left out. A count placed by id order is also an assumption. Returns whether
 * the rerolls were authored.
 */
export function applyScreenRerolls(
  context: RunImportContext,
  roomIndex: number,
  screen: RerolledScreen,
  address: SemanticAddress,
  command: (count: number) => ProjectCommand | undefined,
): boolean {
  const rerolls = roomScreenRerolls(context.catalog, context.roomOf(roomIndex).room);
  const count = rerolls.counts.get(screen);
  if (count === undefined) return false;
  context.used.add(`screenRerolls:${roomIndex}:${screen}`);
  const record = { roomIndex, visit: 0 };
  const applied = command(count);
  if (applied === undefined || !context.applyValid(applied)) {
    context.note({
      area: 'reroll',
      reason: 'refused',
      address,
      ...(applied === undefined ? {} : { applied }),
      record,
    });
    return false;
  }
  if (typeof screen === 'number') noteGuessedScreens(context, rerolls, roomIndex, address, applied);
  return true;
}

/** A trait screen's recorded reroll count in one record room. */
export function traitScreenRerollCount(
  context: RunImportContext,
  roomIndex: number,
  position: number,
): number | undefined {
  return roomScreenRerolls(context.catalog, context.roomOf(roomIndex).room).counts.get(position);
}

/**
 * Reports a trait screen's recorded rerolls already authored with its final
 * rows, which only a guessed earlier screen made legal.
 */
export function reportAuthoredScreenRerolls(
  context: RunImportContext,
  roomIndex: number,
  position: number,
  address: SemanticAddress,
  applied: ProjectCommand,
): void {
  context.used.add(`screenRerolls:${roomIndex}:${position}`);
  noteGuessedScreens(
    context,
    roomScreenRerolls(context.catalog, context.roomOf(roomIndex).room),
    roomIndex,
    address,
    applied,
  );
}

/** The rerolled-away screens are guessed; a count placed by id order is an assumption too. */
function noteGuessedScreens(
  context: RunImportContext,
  rerolls: RoomScreenRerolls,
  roomIndex: number,
  address: SemanticAddress,
  applied: ProjectCommand,
): void {
  const record = { roomIndex, visit: 0 };
  context.note({ area: 'reroll', reason: 'notInRecord', address, applied, record });
  if (rerolls.ambiguous)
    context.note({ area: 'reroll', reason: 'assumption', address, applied, record });
}

/**
 * Authors a room's recorded Well or Pool rerolls as unpinned rerolls, each
 * appended by `insert`; returns how many were authored. The record keeps no
 * roll content or order, so only their count is known.
 */
export function applyFeatureRerolls(
  context: RunImportContext,
  roomIndex: number,
  screen: 'well' | 'pool',
  address: SemanticAddress,
  insert: () => ProjectCommand,
): number {
  const count = roomScreenRerolls(context.catalog, context.roomOf(roomIndex).room).counts.get(
    screen,
  );
  if (count === undefined) return 0;
  context.used.add(`screenRerolls:${roomIndex}:${screen}`);
  for (let inserted = 0; inserted < count; inserted += 1) {
    const applied = insert();
    if (!context.applyValid(applied)) {
      context.note({
        area: 'reroll',
        reason: 'refused',
        address,
        applied,
        record: { roomIndex, visit: 0 },
      });
      return inserted;
    }
  }
  return count;
}

/** Screen rerolls on screens the plan cannot reroll, such as the World Shop. */
export function unsupportedScreenRerolls(
  catalog: Catalog,
  record: RunRecord,
): readonly RunImportReportEntry[] {
  return record.rooms.flatMap((room, roomIndex) =>
    Array.from(
      { length: roomScreenRerolls(catalog, room).unsupported },
      (): RunImportReportEntry => ({
        area: 'reroll',
        reason: 'unsupportedArea',
        record: { roomIndex, visit: 0 },
      }),
    ),
  );
}

/** A reward owner one press may redraw, with how to rewrite its draws. */
interface PressTarget {
  /** What the owner shows as the bracket begins: its first draw, or a Hub slot's reward from earlier stays. */
  readonly firstDraw: () => ResolvedRewardOffer | undefined;
  readonly replaceFirstDraw: (value: ResolvedRewardOffer) => ProjectCommand;
  /** A press on this owner, before its existing presses; undefined where the engine offers none. */
  readonly press: (reward: ResolvedRewardOffer) => ProjectCommand | undefined;
  /** A Hub board slot's physical door, whose recorded offer each Hub visit saves. */
  readonly hubDoor?: number;
  /** Whether a press on this Hub slot is already placed in the bracket's stay. */
  readonly pressedInStay?: () => boolean;
}

/** The command replacing a rerolled owner's first draw. */
export function replaceOwnerReward(
  owner: RerolledRewardOwner,
  value: ResolvedRewardOffer,
): ProjectCommand {
  switch (owner.kind) {
    case 'incomingReward':
      return { kind: 'ReplaceIncomingReward', reward: owner, value };
    case 'localReward':
      return { kind: 'ReplaceLocalReward', reward: owner, value };
    case 'rewardWheelOffer':
      return { kind: 'ReplaceRewardWheelOffer', offer: owner, value };
  }
}

/**
 * Board-door presses in one Hub stay, after `stay` room visits returned: each
 * door the engine's stay leaves open and not entered, read while the stay is
 * reached. A slot's draws chain through every stay: a press here redraws the
 * reward the slot showed as this stay began, so it follows the slot's
 * earlier-stay presses and precedes those already placed in this stay.
 */
function hubPressTargets(
  context: RunImportContext,
  biome: BiomeAddress,
  hub: HubDecision,
  stay: number,
): readonly PressTarget[] {
  const decision = createHubDecisionAddress(biome, hub.hubKey);
  const currentHub = () =>
    context
      .assembly()
      .project.route.biomes.find((entry) => entry.biomeKey === biome.biomeKey)
      ?.topology?.decisions.find(
        (entry): entry is HubDecision => entry.kind === 'hub' && entry.hubKey === hub.hubKey,
      );
  /** The stay's action range and the slot's last press before it. */
  const stayOf = (hubSlotKey: string) => {
    const actions = currentHub()?.actions ?? [];
    const visits = actions.flatMap((action, index) => (action.kind === 'roomVisit' ? [index] : []));
    const start = stay === 0 ? 0 : (visits[stay - 1] ?? actions.length) + 1;
    const end = visits[stay] ?? actions.length;
    const presses = actions.flatMap((action, index) =>
      action.kind === 'reroll' && action.hubSlotKey === hubSlotKey ? [{ action, index }] : [],
    );
    const earlier = presses.filter(({ index }) => index < start).at(-1)?.action;
    const first = presses.find(({ index }) => index >= start && index < end)?.index;
    return { earlier, index: first ?? end, pressed: first !== undefined };
  };
  const layout = context.catalog.biomeLayouts.byKey[biome.biomeKey]?.progression;
  const doorOf = (hubSlotKey: string) =>
    layout?.kind === 'hub'
      ? layout.slots.find((slot) => slot.slotKey === hubSlotKey)?.physicalDoorId
      : undefined;
  const doors =
    hubStaysForProjectEvaluationAssembly(context.assembly(), decision).stays.find(
      (entry) => entry.precedingVisitCount === stay,
    )?.doors ?? [];
  return doors.flatMap(({ hubSlotKey, owner, cleared }): readonly PressTarget[] => {
    if (cleared) return [];
    const hubDoor = doorOf(hubSlotKey);
    return [
      {
        firstDraw: () => {
          const earlier = stayOf(hubSlotKey).earlier;
          const topology = context
            .assembly()
            .project.route.biomes.find((entry) => entry.biomeKey === biome.biomeKey)?.topology;
          if (earlier?.kind === 'reroll')
            return topology === undefined || topology === null
              ? undefined
              : rerollResult(topology, hubRerollOwner(biome, hub, earlier), earlier.rerollId);
          const holder = authoredOccurrence(
            context.assembly().project,
            biome.biomeKey,
            owner.occurrenceId,
          );
          return holder === undefined
            ? undefined
            : (nativeRewardOf(holder, owner)?.offer ?? undefined);
        },
        replaceFirstDraw: (value) => {
          const earlier = stayOf(hubSlotKey).earlier;
          return earlier?.kind === 'reroll'
            ? {
                kind: 'ReplaceHubRerollReward',
                reroll: createHubRerollAddress(biome, hub.hubKey, earlier.rerollId),
                reward: value,
              }
            : replaceOwnerReward(owner, value);
        },
        press: (reward) => ({
          kind: 'InsertHubReroll',
          hub: decision,
          hubSlotKey,
          reward,
          index: stayOf(hubSlotKey).index,
        }),
        ...(hubDoor === undefined ? {} : { hubDoor }),
        pressedInStay: () => stayOf(hubSlotKey).pressed,
      },
    ];
  });
}

/** The press addresses a Hub's rerolls hold. */
function pressAddresses(
  context: RunImportContext,
  biome: BiomeAddress,
  hub: HubDecision,
): readonly SemanticAddress[] {
  const current = context
    .assembly()
    .project.route.biomes.find((entry) => entry.biomeKey === biome.biomeKey)
    ?.topology?.decisions.find(
      (entry): entry is HubDecision => entry.kind === 'hub' && entry.hubKey === hub.hubKey,
    );
  return (current?.actions ?? []).flatMap((action) =>
    action.kind === 'reroll' ? [createHubRerollAddress(biome, hub.hubKey, action.rerollId)] : [],
  );
}

const applyPress = (context: RunImportContext, command: ProjectCommand | undefined) =>
  command !== undefined && context.apply(command);

/**
 * Prepends one replaced reward to an owner's draws in the bracket: it becomes
 * what the owner shows as the bracket begins and a new first press of the
 * bracket redraws the previous one. A Boon's god is not saved, so each god is
 * tried in catalog order.
 */
function prependReplacedAt(
  context: RunImportContext,
  target: PressTarget,
  replaced: Replaced,
): boolean {
  return locallyValidRewardOffers(context.catalog.rewards, replaced.rewardType).some((value) =>
    context.transaction(() => {
      const previous = target.firstDraw();
      return (
        previous !== undefined &&
        applyPress(context, target.press(previous)) &&
        context.apply(target.replaceFirstDraw(value))
      );
    }),
  );
}

/** {@link prependReplacedAt} on the first target, in the engine's order, that takes it. */
function prependReplaced(
  context: RunImportContext,
  targets: readonly PressTarget[],
  replaced: Replaced,
): boolean {
  return targets.some((target) => prependReplacedAt(context, target, replaced));
}

/** Which target, by its place in the engine's order, each of a bracket's presses redrew. */
type OwnerAssignment = readonly number[];

/** How many candidates a room search with press owners authors at most. */
const PRESS_ASSIGNMENT_LIMIT = 64;

/**
 * Every way to give `presses` presses an owner among `targets` targets, in
 * the engine's target order, the last press's owner varying fastest. Which
 * owner a press redrew is not saved, so a search judges each against the
 * saved stores. One owner leaves a single assignment.
 */
function* ownerAssignments(targets: number, presses: number): Generator<OwnerAssignment> {
  if (presses === 0) {
    yield [];
    return;
  }
  if (targets === 0) return;
  const assignment = Array.from({ length: presses }, () => 0);
  for (;;) {
    yield [...assignment];
    let position = assignment.length - 1;
    while (position >= 0 && assignment[position] === targets - 1) {
      assignment[position] = 0;
      position -= 1;
    }
    if (position < 0) return;
    assignment[position] = assignment[position]! + 1;
  }
}

/** Prepends each replaced reward to the owner its assignment gives it. */
function prependAssigned(
  context: RunImportContext,
  targets: readonly PressTarget[],
  replaced: readonly Replaced[],
  assignment: OwnerAssignment,
): boolean {
  return replaced.every((entry, index) => {
    const target = targets[assignment[index]!];
    return target !== undefined && prependReplacedAt(context, target, entry);
  });
}

/**
 * Places one press of a restored Hub stay. Its board was assigned before the
 * bracket, so the stores lose only what the press drew: the slot whose door
 * the previous Hub visit saved with another offer and this visit with one of
 * that type takes it. The slot shows the earlier offer as the stay begins and
 * the press draws the later one.
 */
function placeRestoredHubPress(
  context: RunImportContext,
  targets: readonly PressTarget[],
  visits: { readonly previous: number; readonly current: number },
  drawn: Replaced,
): boolean {
  const offerAt = (roomIndex: number, door: number) =>
    recordedOffer(
      context.catalog,
      context.roomOf(roomIndex).room.doors.find((candidate) => candidate.door === door)?.reward,
    );
  const same = (left: ResolvedRewardOffer, right: ResolvedRewardOffer) =>
    JSON.stringify(left) === JSON.stringify(right);
  for (const target of targets) {
    if (target.hubDoor === undefined || target.pressedInStay?.() === true) continue;
    const before = offerAt(visits.previous, target.hubDoor);
    const after = offerAt(visits.current, target.hubDoor);
    if (
      before === undefined ||
      after === undefined ||
      same(before, after) ||
      after.rewardType !== drawn.rewardType
    )
      continue;
    const placed = context.transaction(() => {
      const shown = target.firstDraw();
      return (
        shown !== undefined &&
        (same(shown, before) || context.apply(target.replaceFirstDraw(before))) &&
        applyPress(context, target.press(after))
      );
    });
    if (placed) return true;
  }
  return false;
}

/**
 * Hub board rerolls of each record Hub stay whose bracket the plan has passed.
 * A Hub stay has no live room for the room search to press in, so its presses
 * are placed here; a room's door, cage and wheel presses are its search's
 * moves. Which door was pressed, in which order, and what each press replaced
 * are not saved; the stores' loss gives the replaced rewards. Each is
 * prepended, in store and declaration order, to the first door in the stay's
 * order that the engine accepts; a restored stay's loss is what its presses
 * drew, placed by the board doors its visits saved. Several multisets or
 * doors the stores explain are judged at the next entry save: the first
 * accepted is placed, and the placement is an assumption.
 */
export function importRerolls(context: RunImportContext): void {
  const roomIndex = context.turn();
  const { room } = context.turnRoom();
  const used = `rerolls:${roomIndex}`;
  if (context.used.has(used)) return;
  const hubStay = recordHubStay(context.assembly().project, context.occurrences, roomIndex);
  if (hubStay === undefined || !bracketClosed(context, roomIndex)) return;
  const recorded = room.rerolls ?? 0;
  // The pool counts the room's spends through any grant; the recorder's count is a floor.
  const rerolls = poolSpends(context, roomIndex) ?? recorded;
  context.used.add(used);
  if (rerolls <= 0 && recorded === 0) return;
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
  const { hub, stay } = hubStay;
  const hubVisits = context.occurrences.visitsOf(context.occurrences.occurrenceOf(roomIndex));
  const targets = hubPressTargets(context, biome, hub, stay);
  const record = { roomIndex, visit: 0 };
  const unsupported = (count: number) => {
    for (let index = 0; index < count; index += 1)
      context.note({ area: 'reroll', reason: 'unsupportedArea', record });
  };
  // The recorder saw a spend the plan's pool does not miss.
  if (rerolls <= 0 && recorded > 0) {
    context.note({
      area: 'reroll',
      reason: 'mismatch',
      record,
      mismatch: { field: 'rerolls', expected: String(recorded), actual: String(rerolls) },
    });
    unsupported(recorded);
    return;
  }
  // A restored stay's presses follow its saved doors; the first stay's owners are searched
  // against the saved stores.
  const restored = stay > 0;
  const searchOwners = !restored && targets.length > 1;
  const place = (replaced: readonly Replaced[], assignment?: OwnerAssignment) =>
    restored
      ? replaced.every((entry) =>
          placeRestoredHubPress(
            context,
            targets,
            { previous: hubVisits[stay - 1]!, current: roomIndex },
            entry,
          ),
        )
      : assignment === undefined
        ? replaced.every((entry) => prependReplaced(context, targets, entry))
        : prependAssigned(context, targets, replaced, assignment);
  const withOwners = function* (replaced: readonly Replaced[]) {
    if (!searchOwners) yield { replaced };
    else
      for (const assignment of ownerAssignments(targets.length, replaced.length))
        yield { replaced, assignment };
  };
  const draws = bracketDraws(context, roomIndex, rerolls, []);
  const solutions = draws?.solutions ?? [];
  // Several multisets the stores explain, or several doors a press may have redrawn: the
  // one the next entry save accepts, if any. Without a fit nothing is placed.
  const search =
    solutions.length > 1 || (searchOwners && solutions.length > 0)
      ? searchRoom(context, {
          roomIndex,
          candidates: (function* () {
            for (const replaced of solutions) yield* withOwners(replaced);
          })(),
          author: (candidate) =>
            place(candidate.replaced, candidate.assignment) ? candidate : undefined,
          fits: () => bracketStoresMatch(context, roomIndex),
          fingerprint: () => exitFingerprint(context, roomIndex),
          ...(searchOwners ? { limit: PRESS_ASSIGNMENT_LIMIT } : {}),
        })
      : undefined;
  const choice = search === undefined ? undefined : chooseRoomFit(search.fits);
  if (search?.capped === true)
    context.note({
      area: 'reroll',
      reason: 'assumption',
      address: createHubDecisionAddress(biome, hub.hubKey),
      record,
    });
  const chosen =
    search === undefined
      ? solutions.length === 1
        ? { replaced: solutions[0]!, assignment: undefined }
        : undefined
      : choice?.chosen.choice;
  if (chosen === undefined) {
    // The stores lose another count of rewards than the pool spent, or several counts alike;
    // doors none of which the stores accept leave the count as it is.
    if (draws?.smallest !== undefined && !(searchOwners && solutions.length > 0))
      context.note({
        area: 'reroll',
        reason: 'mismatch',
        record,
        mismatch: {
          field: 'rerolls',
          expected: String(rerolls),
          actual: String(draws.smallest),
        },
      });
    unsupported(Math.max(rerolls, recorded));
    return;
  }
  const before = new Set(
    pressAddresses(context, biome, hub).map((address) => JSON.stringify(address)),
  );
  if (!context.transaction(() => place(chosen.replaced, chosen.assignment))) {
    unsupported(rerolls);
    return;
  }
  if (!bracketStoresMatch(context, roomIndex)) {
    for (const address of pressAddresses(context, biome, hub))
      if (!before.has(JSON.stringify(address)))
        context.note({ area: 'reroll', reason: 'notInRecord', address, record });
    return;
  }
  // Which board door a press redrew is not saved.
  context.note({
    area: 'reroll',
    reason: 'assumption',
    address: createHubDecisionAddress(biome, hub.hubKey),
    record,
  });
}

/** Well and Pool rerolls of rooms whose plan holds no such screen to carry them. */
export function unplacedStoreScreenRerolls(
  context: RunImportContext,
  rooms: readonly RoomView[],
): readonly RunImportReportEntry[] {
  return rooms.flatMap(({ room, index: roomIndex }) =>
    (['well', 'pool'] as const).flatMap((screen): RunImportReportEntry[] =>
      roomScreenRerolls(context.catalog, room).counts.has(screen) &&
      !context.used.has(`screenRerolls:${roomIndex}:${screen}`)
        ? [{ area: 'reroll', reason: 'unsupportedArea', record: { roomIndex, visit: 0 } }]
        : [],
    ),
  );
}

/**
 * Door rerolls of rooms whose bracket the walk never closed, such as the last
 * room or one past a stop; the plan holds none of them.
 */
export function unreachedRerolls(
  context: RunImportContext,
  rooms: readonly RoomView[],
): readonly RunImportReportEntry[] {
  return rooms.flatMap(({ room, index: roomIndex }) =>
    context.used.has(`rerolls:${roomIndex}`)
      ? []
      : Array.from({ length: room.rerolls ?? 0 }, (): RunImportReportEntry => ({
          area: 'reroll',
          reason: 'unsupportedArea',
          record: { roomIndex, visit: 0 },
        })),
  );
}
