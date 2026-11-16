import {
  createBiomeAddress,
  createHubDecisionAddress,
  createHubRerollAddress,
  createOccurrenceAddress,
  createRoomActionAddress,
  hubRerollOwner,
  nativeRewardOf,
  rerollAppendIndex,
  rerollResult,
  resolveRerollTarget,
  roomActionKey,
  screenRerollSupported,
  type BiomeAddress,
  type HubDecision,
  type OccurrenceId,
  type ProjectCommand,
  type RerolledRewardOwner,
  type RerollSurface,
  type RoomOccurrence,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  locallyValidRewardOffers,
  opensLevelChoiceScreen,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import {
  hubStaysForProjectEvaluationAssembly,
  liveRoomForProjectEvaluationAssembly,
  rerollSurfaceForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import type { RunRecord, RunRecordTraitScreen } from './run-record/model';
import type { RunImportContext } from './import';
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
import {
  convertRoomPickups,
  hiddenArtificerDraw,
  pinArtificerReplacement,
  roomRewardArtificer,
  type RoomArtificer,
} from './dispositions';
import { recordedOffer } from './vocabulary';

/** A rerolled screen: a record trait screen by its position, or the room's Well or Pool. */
export type RerolledScreen = number | 'well' | 'pool';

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
function roomScreenRerolls(
  context: { readonly catalog: Catalog; readonly record: RunRecord },
  roomIndex: number,
): RoomScreenRerolls {
  const room = context.record.rooms[roomIndex]!;
  const counts = new Map<RerolledScreen, number>();
  let unsupported = 0;
  const loot: { readonly id: number; readonly count: number }[] = [];
  const objects = context.catalog.roomFeatureObjects;
  for (const [id, count] of Object.entries(room.spentRerolls ?? {})) {
    if (id === objects.stygianWell.screenName) counts.set('well', count);
    else if (id === objects.purgingPool.screenName) counts.set('pool', count);
    else if (/^\d+$/.test(id)) loot.push({ id: Number(id), count });
    else unsupported += 1;
  }
  const screens = room.traitScreens.flatMap((screen, position) =>
    rerollableScreen(context.catalog, screen) ? [position] : [],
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
  const rerolls = roomScreenRerolls(context, roomIndex);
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
  if (typeof screen === 'number')
    context.note({ area: 'reroll', reason: 'notInRecord', address, applied, record });
  if (rerolls.ambiguous && typeof screen === 'number')
    context.note({ area: 'reroll', reason: 'assumption', address, applied, record });
  return true;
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
  const count = roomScreenRerolls(context, roomIndex).counts.get(screen);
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
  return record.rooms.flatMap((_room, roomIndex) =>
    Array.from(
      { length: roomScreenRerolls({ catalog, record }, roomIndex).unsupported },
      (): RunImportReportEntry => ({
        area: 'reroll',
        reason: 'unsupportedArea',
        record: { roomIndex, visit: 0 },
      }),
    ),
  );
}

/** A reward owner one press may redraw, with how to rewrite its draws. */
export interface PressTarget {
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

function occurrenceOf(context: RunImportContext, biomeKey: string, occurrenceId: string) {
  return authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
}

/** A ship's wheels the record rolled, in setup order. */
function rolledWheels(context: RunImportContext, occurrence: RoomOccurrence) {
  if (occurrence.state.kind !== 'shipCombat') return [];
  const rolled = context.occurrences
    .visitsOf(occurrence.occurrenceId)
    .reduce((count, index) => Math.max(count, context.record.rooms[index]!.wheels?.length ?? 0), 0);
  return Object.entries(occurrence.state.wheels).slice(0, rolled);
}

/** The command replacing a rerolled owner's first draw. */
function replaceOwnerReward(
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

/** Two press targets, whatever order their fields were written in. */
const sameText = (left: object | undefined, right: object) =>
  left !== undefined &&
  JSON.stringify(Object.entries(left).sort()) === JSON.stringify(Object.entries(right).sort());

/**
 * The targets of a room's door, cage and wheel presses: each target the
 * engine's reroll surfaces publish for the reroll verbs its live room offers,
 * in surface order, less those the game refuses. Read while the room is
 * reached; each target's first draw and a new press's place are then read from
 * the authored room, which a search edits through states the walk may not
 * pass. A press goes before the target's existing presses, else where the
 * surface appends one.
 */
export function roomPressTargets(
  context: RunImportContext,
  biome: BiomeAddress,
  sourceId: OccurrenceId,
): readonly PressTarget[] {
  const address = createOccurrenceAddress(biome, sourceId);
  const live = liveRoomForProjectEvaluationAssembly(context.catalog, context.assembly(), address);
  const surfaces = new Map<string, RerollSurface>();
  for (const gap of live?.gaps ?? [])
    for (const item of gap.items)
      for (const verb of item.verbs)
        if (verb.choice?.picker === 'rerollPress')
          surfaces.set(JSON.stringify(verb.choice.surface), verb.choice.surface);
  const project = () => context.assembly().project;
  const topology = () =>
    project().route.biomes.find((entry) => entry.biomeKey === biome.biomeKey)?.topology;
  return [...surfaces.values()].flatMap((surface) =>
    (rerollSurfaceForProjectEvaluationAssembly(context.assembly(), surface)?.targets ?? []).flatMap(
      ({ target, owner, unavailable }): readonly PressTarget[] => {
        if (unavailable !== undefined || target.kind === 'hubSlot') return [];
        return [
          {
            firstDraw: () => {
              const holder = authoredOccurrence(project(), biome.biomeKey, owner.occurrenceId);
              return holder === undefined
                ? undefined
                : (nativeRewardOf(holder, owner)?.offer ?? undefined);
            },
            replaceFirstDraw: (value) => replaceOwnerReward(owner, value),
            press: (reward) => {
              const now = topology();
              const order = authoredOccurrence(project(), biome.biomeKey, sourceId)?.roomActions
                .order;
              const first = (order ?? []).findIndex(
                (action) =>
                  action.kind === 'reroll' &&
                  now !== undefined &&
                  now !== null &&
                  sameText(resolveRerollTarget(now, action), target),
              );
              const index = first >= 0 ? first : rerollAppendIndex(project(), surface);
              return index === undefined
                ? undefined
                : { kind: 'InsertReroll', occurrence: address, target, reward, index };
            },
          },
        ];
      },
    ),
  );
}

/**
 * Whether every owner the bracket drew holds its first draw: each door's
 * reward or its cages, and both offers of each wheel the record rolled. An
 * untaken door's cages may wait for their solve after the plan passes.
 */
export function bracketDrawsAuthored(
  context: RunImportContext,
  biomeKey: string,
  sourceId: OccurrenceId,
): boolean {
  const topology = context
    .assembly()
    .project.route.biomes.find((entry) => entry.biomeKey === biomeKey)?.topology;
  const exit = topology?.decisions.find(
    (decision) =>
      decision.kind === 'exit' &&
      decision.source.kind === 'occurrence' &&
      decision.source.occurrenceId === sourceId,
  );
  const doorsDrawn = (exit?.kind === 'exit' ? exit.normal.targets : []).every((door) => {
    const state = occurrenceOf(context, biomeKey, door.occurrenceId)?.state;
    if (state?.kind === 'fieldsCombat')
      return Object.values(state.cages).every((cage) => cage !== null);
    return state === undefined || !('reward' in state) || state.reward != null;
  });
  const source = occurrenceOf(context, biomeKey, sourceId);
  return (
    doorsDrawn &&
    (source === undefined ||
      rolledWheels(context, source).every(([, wheel]) =>
        Object.values(wheel.offers)
          .slice(0, wheel.offerCount)
          .every((offer) => offer !== null),
      ))
  );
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

/** The press addresses a source's rerolls hold: its room presses or its Hub's. */
function pressAddresses(
  context: RunImportContext,
  biome: BiomeAddress,
  sourceId: OccurrenceId,
  hub: HubDecision | undefined,
): readonly SemanticAddress[] {
  const project = context.assembly().project;
  if (hub !== undefined) {
    const current = project.route.biomes
      .find((entry) => entry.biomeKey === biome.biomeKey)
      ?.topology?.decisions.find(
        (entry): entry is HubDecision => entry.kind === 'hub' && entry.hubKey === hub.hubKey,
      );
    return (current?.actions ?? []).flatMap((action) =>
      action.kind === 'reroll' ? [createHubRerollAddress(biome, hub.hubKey, action.rerollId)] : [],
    );
  }
  return (occurrenceOf(context, biome.biomeKey, sourceId)?.roomActions.order ?? []).flatMap(
    (action) =>
      action.kind === 'reroll'
        ? [createRoomActionAddress(biome, sourceId, roomActionKey(action))]
        : [],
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
export type OwnerAssignment = readonly number[];

/** How many candidates a room search with press owners authors at most. */
export const PRESS_ASSIGNMENT_LIMIT = 64;

/**
 * Every way to give `presses` presses an owner among `targets` targets, in
 * the engine's target order, the last press's owner varying fastest. Which
 * owner a press redrew is not saved, so a search judges each against the
 * saved stores. One owner leaves a single assignment.
 */
export function* ownerAssignments(targets: number, presses: number): Generator<OwnerAssignment> {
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
export function prependAssigned(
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
      context.record.rooms[roomIndex]?.doors.find((candidate) => candidate.door === door)?.reward,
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
 * Door, ship-wheel, Fields cage and Hub board rerolls of each record room
 * whose bracket the plan has passed. Which owner was pressed, in which order,
 * and what each press replaced are not saved; the stores' loss gives the
 * replaced rewards. Each is prepended, in store and declaration order, to the
 * first owner in native order that the engine accepts; a restored Hub stay's
 * loss is what its presses drew, placed by the board doors its visits saved.
 * Every assignment that removes the same rewards leaves the same stores, so a
 * placement that reproduces the saved stores is one assumption for the room;
 * otherwise each press is reported. Several multisets the stores explain are
 * judged at the next entry save: the first accepted is placed, and other
 * accepted ones leaving another exit state make it an assumption.
 */
export function importRerolls(context: RunImportContext): void {
  for (const [roomIndex, room] of context.record.rooms.entries()) {
    const used = `rerolls:${roomIndex}`;
    if (context.used.has(used)) continue;
    if (!bracketClosed(context, roomIndex)) continue;
    // A ship room's unpicked wheel offers are solved first; the stores' remaining loss is the presses'.
    if (room.wheels !== undefined && !context.used.has(`wheelSolve:${roomIndex}`)) continue;
    const recorded = room.rerolls ?? 0;
    // The pool counts the room's spends through any grant; the recorder's count is a floor.
    const rerolls = poolSpends(context, roomIndex) ?? recorded;
    // A room reward's Artificer replacement turned to Gold unseen is one more draw of the window.
    const hidden = hiddenArtificerDraw(context, roomIndex);
    // Whether it is one waits for the room reward to settle.
    if (hidden === undefined) continue;
    if (rerolls <= 0 && recorded === 0 && !hidden) {
      context.used.add(used);
      continue;
    }
    const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
    const biome = createBiomeAddress(context.assembly().project.route.routeKey, biomeKey);
    const sourceId = context.occurrences.occurrenceOf(roomIndex);
    const hubStay = recordHubStay(context.assembly().project, context.occurrences, roomIndex);
    const hub = hubStay?.hub;
    // Each return to the Hub follows one completed room visit.
    const stay = hubStay?.stay ?? -1;
    const hubVisits = context.occurrences.visitsOf(sourceId);
    const targets =
      hub === undefined
        ? roomPressTargets(context, biome, sourceId)
        : hubPressTargets(context, biome, hub, stay);
    // The bracket's draws, a Fields door's cages included, are authored before its stores compare.
    if (!bracketDrawsAuthored(context, biomeKey, sourceId)) continue;
    context.used.add(used);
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
      if (!hidden) continue;
    }
    const presses = Math.max(rerolls, 0);
    // A restored Hub stay's presses follow its saved doors; elsewhere, with several
    // owners, each press's owner is searched against the saved stores.
    const restored = hub !== undefined && stay > 0;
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
    // A room reward's Artificer replacement is one more draw of the window: searched with the presses.
    const artificer =
      hub === undefined && room.wheels === undefined && room.fields === undefined
        ? roomRewardArtificer(context, roomIndex)
        : undefined;
    if (artificer !== undefined || hidden) {
      if (
        !solveRerollsWithArtificer(
          context,
          roomIndex,
          presses,
          artificer,
          place,
          withOwners,
          searchOwners ? PRESS_ASSIGNMENT_LIMIT : undefined,
        ) &&
        presses > 0
      )
        unsupported(Math.max(rerolls, recorded));
      continue;
    }
    const draws = bracketDraws(context, roomIndex, rerolls, []);
    const solutions = draws?.solutions ?? [];
    // Several multisets the stores explain, or several owners a press may have redrawn: the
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
        address: createOccurrenceAddress(biome, sourceId),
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
      // owners none of which the stores accept leave the count as it is.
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
      continue;
    }
    const sourceActions = () =>
      hub === undefined ? (occurrenceOf(context, biomeKey, sourceId)?.roomActions.order ?? []) : [];
    const before = new Set(
      pressAddresses(context, biome, sourceId, hub).map((address) => JSON.stringify(address)),
    );
    const earlier = new Set(
      sourceActions().flatMap((action) => (action.kind === 'reroll' ? [action.rerollId] : [])),
    );
    const placed = context.transaction(() => place(chosen.replaced, chosen.assignment));
    if (!placed) {
      unsupported(rerolls);
      continue;
    }
    if (!bracketStoresMatch(context, roomIndex)) {
      for (const address of pressAddresses(context, biome, sourceId, hub))
        if (!before.has(JSON.stringify(address)))
          context.note({ area: 'reroll', reason: 'notInRecord', address, record });
      continue;
    }
    const otherPresses =
      hub !== undefined ||
      sourceActions().some(
        (action) =>
          action.kind === 'reroll' &&
          !earlier.has(action.rerollId) &&
          action.target.kind !== 'wheelOffer',
      );
    // Accepted multisets leaving another exit state are what the record cannot tell apart.
    if (otherPresses || (choice?.equivalents.length ?? 0) > 0)
      context.note({
        area: 'reroll',
        reason: 'assumption',
        address:
          hub === undefined
            ? createOccurrenceAddress(biome, sourceId)
            : createHubDecisionAddress(biome, hub.hubKey),
        record,
      });
  }
}

/**
 * A bracket's presses and its room reward's Artificer replacement together:
 * the stores lost the presses' replaced rewards and the replacement, the plan's
 * own replacement added back. Each multiset, with each of its run-store draws
 * as the replacement, is authored and fits when the stores then change as
 * saved; the first fit the next entry save accepts is kept, and without one
 * the presses stay unplaced.
 * A replacement other fits leave otherwise is an assumption.
 * Without `artificer` the replacement was drawn unseen and turned to Gold: the
 * plan has drawn none, and each candidate converts the room as recorded with
 * its replacement pinned. The room's conversions are then settled, and
 * without a fit they are applied as recorded, the replacement left unread.
 */
function solveRerollsWithArtificer(
  context: RunImportContext,
  roomIndex: number,
  rerolls: number,
  artificer: RoomArtificer | undefined,
  place: (replaced: readonly Replaced[], assignment?: OwnerAssignment) => boolean,
  withOwners: (
    replaced: readonly Replaced[],
  ) => Iterable<{ readonly replaced: readonly Replaced[]; readonly assignment?: OwnerAssignment }>,
  limit: number | undefined,
): boolean {
  const storeKey = context.catalog.rewards.artificerRedraw.storeKey;
  const planned: readonly Replaced[] =
    artificer === undefined ? [] : [{ storeKey, rewardType: artificer.current.rewardType }];
  const solutions = bracketDraws(context, roomIndex, rerolls + 1, planned)?.solutions ?? [];
  // An unseen replacement is admitted by its conversion, which refuses a type the engine does not.
  const pin = (replacement: string, assumed: boolean) =>
    artificer === undefined
      ? convertRoomPickups(context, roomIndex, true, {
          replacement: { rewardType: replacement, assumed },
        })
      : pinArtificerReplacement(context, roomIndex, artificer, replacement);
  const search = searchRoom(context, {
    roomIndex,
    candidates: (function* () {
      for (const solution of solutions)
        for (const [index, draw] of solution.entries())
          if (
            draw.storeKey === storeKey &&
            (artificer === undefined || artificer.rewardTypes.includes(draw.rewardType)) &&
            solution.findIndex((other) => other.rewardType === draw.rewardType) === index
          )
            for (const presses of withOwners(solution.filter((_, other) => other !== index)))
              yield { replacement: draw.rewardType, presses };
    })(),
    author: (candidate) =>
      pin(candidate.replacement, false) &&
      place(candidate.presses.replaced, candidate.presses.assignment)
        ? candidate
        : undefined,
    fits: () => bracketStoresMatch(context, roomIndex),
    ...(limit === undefined ? {} : { limit }),
  });
  if (artificer === undefined) context.used.add(`conversion:${roomIndex}`);
  const unread = () => {
    if (artificer === undefined) convertRoomPickups(context, roomIndex, true);
    return false;
  };
  const choice = chooseRoomFit(search.fits);
  if (choice === undefined) return unread();
  const chosen = choice.chosen.choice;
  const record = { roomIndex, visit: 0 };
  const others = search.fits.filter(
    (fit) => fit.accepted && fit.choice.replacement !== chosen.replacement,
  );
  const assumed = others.length > 0 || search.capped;
  const placed = context.transaction(
    () =>
      pin(chosen.replacement, assumed) && place(chosen.presses.replaced, chosen.presses.assignment),
  );
  if (!placed) return unread();
  // An unseen replacement's conversion reports its own assumption.
  if (assumed && artificer !== undefined)
    context.note({ area: 'conversion', reason: 'assumption', address: artificer.entry, record });
  if (rerolls === 0) return true;
  context.note({
    area: 'reroll',
    reason: 'assumption',
    address: createOccurrenceAddress(
      createBiomeAddress(
        context.assembly().project.route.routeKey,
        context.occurrences.biomeOfRoom[roomIndex]!,
      ),
      context.occurrences.occurrenceOf(roomIndex),
    ),
    record,
  });
  return true;
}

/** Well and Pool rerolls of rooms whose plan holds no such screen to carry them. */
export function unplacedStoreScreenRerolls(
  context: RunImportContext,
): readonly RunImportReportEntry[] {
  return context.record.rooms.flatMap((_room, roomIndex) =>
    (['well', 'pool'] as const).flatMap((screen): RunImportReportEntry[] =>
      roomScreenRerolls(context, roomIndex).counts.has(screen) &&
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
export function unreachedRerolls(context: RunImportContext): readonly RunImportReportEntry[] {
  return context.record.rooms.flatMap((room, roomIndex) =>
    context.used.has(`rerolls:${roomIndex}`)
      ? []
      : Array.from({ length: room.rerolls ?? 0 }, (): RunImportReportEntry => ({
          area: 'reroll',
          reason: 'unsupportedArea',
          record: { roomIndex, visit: 0 },
        })),
  );
}
