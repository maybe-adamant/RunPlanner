import {
  createBiomeAddress,
  type AuthoredNemesisBetOutcome,
  createEncounterPhaseAddress,
  createOccurrenceAddress,
  createNemesisRandomEventAddress,
  NEMESIS_RANDOM_EVENT_FAMILIES,
  type AuthoredNemesisRandomEventKind,
  type NemesisRandomEventAddress,
  type ProjectCommand,
  type RoomOccurrence,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import {
  nemesisRandomEventCandidateSupportForProjectEvaluationAssembly,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import type { RunImportContext } from './import';
import { authoredOccurrence } from './occurrences';

type Interaction = Extract<
  ProjectCommand,
  { readonly kind: 'ReplaceNemesisRandomEventInteraction' }
>['value'];

/** The event a finding names directly, or through the interaction action of its room. */
export function nemesisEventOf(
  context: RunImportContext,
  origin: SemanticAddress,
): NemesisRandomEventAddress | undefined {
  if (origin.kind === 'nemesisRandomEvent') return origin;
  if (origin.kind !== 'roomAction') return undefined;
  const occurrence = context
    .assembly()
    .project.route.biomes.find((biome) => biome.biomeKey === origin.biomeKey)
    ?.topology?.occurrences.find((entry) => entry.occurrenceId === origin.occurrenceId);
  const phaseKey = Object.keys(occurrence?.encounters.nemesisRandomEventByPhase ?? {})[0];
  return phaseKey === undefined
    ? undefined
    : createNemesisRandomEventAddress(
        createEncounterPhaseAddress(
          createBiomeAddress(origin.routeKey, origin.biomeKey),
          { kind: 'occurrence', occurrenceId: origin.occurrenceId },
          phaseKey,
        ),
      );
}

/**
 * The family the record names: the conversation set she spoke in the room,
 * which the catalog says opens it. Undefined in a record made before it was read.
 */
function recordedFamily(
  context: RunImportContext,
  occurrence: RoomOccurrence,
  phaseKey: string,
  roomIndex: number,
): AuthoredNemesisRandomEventKind | undefined {
  const encounterKey = occurrence.encounters.encounterKeyByPhase[phaseKey];
  const event =
    encounterKey === undefined
      ? undefined
      : context.catalog.encounterDefinitions.byKey[encounterKey]?.nemesisRandomEvent;
  const spoken = context.record.rooms[roomIndex]?.textLines ?? [];
  if (event === undefined) return undefined;
  return NEMESIS_RANDOM_EVENT_FAMILIES.find((family) =>
    event[family].textLines.some((line) => spoken.includes(line)),
  );
}

/** The family the event's phase holds, null while unset. */
function heldFamily(context: RunImportContext, event: NemesisRandomEventAddress) {
  return (
    authoredOccurrence(
      context.assembly().project,
      event.biomeKey,
      event.encounter.owner.occurrenceId,
    )?.encounters.nemesisRandomEventByPhase?.[event.encounter.phaseKey]?.kind ?? null
  );
}

/**
 * Stage 1: the family of each Nemesis event of the turn's room, which the game
 * gives her as she spawns at room entry. The record names it by the set she
 * spoke, which the room's next save keeps.
 */
export function importNemesisFamilies(context: RunImportContext): void {
  const roomIndex = context.turn();
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  if (context.occurrences.visitsOf(occurrenceId)[0] !== roomIndex || !context.entered(occurrenceId))
    return;
  const project = context.assembly().project;
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const occurrence = authoredOccurrence(project, biomeKey, occurrenceId);
  if (occurrence === undefined) return;
  for (const phaseKey of Object.keys(occurrence.encounters.nemesisRandomEventByPhase ?? {})) {
    const used = `nemesisFamily:${occurrenceId}:${phaseKey}`;
    if (context.used.has(used)) continue;
    const family = recordedFamily(context, occurrence, phaseKey, roomIndex);
    if (family === undefined) continue;
    context.used.add(used);
    const event = createNemesisRandomEventAddress(
      createEncounterPhaseAddress(
        createBiomeAddress(project.route.routeKey, biomeKey),
        { kind: 'occurrence', occurrenceId },
        phaseKey,
      ),
    );
    const select: ProjectCommand = { kind: 'SelectNemesisRandomEventFamily', event, family };
    if (!context.transaction(() => selectFamily(context, select, event)))
      context.note({
        area: 'npc',
        reason: 'refused',
        address: event,
        applied: select,
        record: { roomIndex, visit: 0 },
      });
  }
}

/** Selects the event's family and takes its contact, which the player meets to see the offer. */
function selectFamily(
  context: RunImportContext,
  select: Extract<ProjectCommand, { readonly kind: 'SelectNemesisRandomEventFamily' }>,
  event: NemesisRandomEventAddress,
): boolean {
  if (heldFamily(context, event) !== select.family && !context.apply(select)) return false;
  context.collectRequired(
    createOccurrenceAddress(
      createBiomeAddress(event.routeKey, event.biomeKey),
      event.encounter.owner.occurrenceId,
    ),
  );
  return true;
}

/**
 * Nemesis's event from the room's record: a free item, a trade or a contest
 * reward is the use the room gained; a trait trade also lost that trait. The
 * family is the recorded one; a record without it probes every family, and
 * since a gold and a damage trade grant the same items, an accepted trade names
 * its family only when one of them admits the item. A contest succeeded when
 * its objective was marked, and failed when it dropped her Consolation instead.
 * A spoken trade was declined when her screen opened and the room paid its
 * cost and took its item neither; what she offered stays unanswered. A record
 * that does not say leaves the answer open. Each reward is judged where the
 * walk reaches her, so until it does the answer waits.
 */
export function answerNemesis(context: RunImportContext, reason: SemanticFinding): boolean {
  if (!reason.code.startsWith('nemesis') && reason.origin.kind !== 'nemesisRandomEvent')
    return false;
  const event = nemesisEventOf(context, reason.origin);
  if (event === undefined) return false;
  const roomIndex = context.occurrences.visitsOf(event.encounter.owner.occurrenceId)[0];
  const room = roomIndex === undefined ? undefined : context.record.rooms[roomIndex];
  if (room === undefined || (room.uses['NPC_Nemesis_01'] ?? 0) === 0) return false;
  // The room's own reward is the one the event suppresses, not its result.
  const used = (type: string) => type !== room.reward?.type && (room.uses[type] ?? 0) > 0;
  const occurrence = authoredOccurrence(
    context.assembly().project,
    event.biomeKey,
    event.encounter.owner.occurrenceId,
  );
  const recorded =
    occurrence === undefined
      ? undefined
      : recordedFamily(context, occurrence, event.encounter.phaseKey, roomIndex!);
  // A response the plan already holds from the record leaves only what she offered open.
  const held = occurrence?.encounters.nemesisRandomEventByPhase?.[event.encounter.phaseKey];
  const heldResponse = held !== null && held !== undefined && 'response' in held ? held : undefined;
  let offerOpen = false;
  const matches: {
    readonly family: string;
    readonly commands: readonly [
      Extract<ProjectCommand, { readonly kind: 'SelectNemesisRandomEventFamily' }>,
      ProjectCommand,
    ];
    readonly traitExact: boolean;
  }[] = [];
  let assessed = false;
  for (const family of recorded === undefined ? NEMESIS_RANDOM_EVENT_FAMILIES : [recorded]) {
    const select = { kind: 'SelectNemesisRandomEventFamily' as const, event, family };
    context.transaction(() => {
      if (!selectFamily(context, select, event)) return false;
      const support = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
        context.assembly(),
        event,
      );
      const branch = support?.assessment;
      if (support === undefined || branch === undefined) return false;
      assessed = true;
      let value: Interaction | undefined;
      let traitExact = true;
      const first = (types: readonly string[]) => types.find(used);
      // Accepting pays the cost and spawns her required result (TradeDoExchange), so a
      // spoken trade whose screen opened, with neither, was declined. Damage is not saved.
      const declined = (trade: 'goldTrade' | 'damageTrade' | 'traitTrade') =>
        recorded === trade &&
        (room.tradeScreenViews ?? 0) > 0 &&
        !(trade === 'goldTrade' && (room.moneySpent ?? 0) > 0) &&
        !(
          trade === 'traitTrade' &&
          (room.traits.removed.some((name) => branch.traitTradeTraitKeys.includes(name)) ||
            used(support.traitTradeRewardType))
        );
      switch (family) {
        case 'freeItem': {
          const type = first(branch.freeItemRewardTypes);
          if (type !== undefined) value = { kind: 'freeItem', reward: { rewardType: type } };
          break;
        }
        case 'goldTrade':
        case 'damageTrade': {
          const type = first(
            family === 'goldTrade' ? branch.goldTradeRewardTypes : branch.damageTradeRewardTypes,
          );
          if (type !== undefined)
            value = { kind: family, response: 'accept', reward: { rewardType: type } };
          else if (declined(family)) value = { kind: family, response: 'decline', reward: null };
          break;
        }
        case 'traitTrade': {
          // The traded trait is the eligible one the room lost.
          const traded = room.traits.removed.filter((name) =>
            branch.traitTradeTraitKeys.includes(name),
          );
          if (traded[0] !== undefined && used(support.traitTradeRewardType)) {
            traitExact = traded.length === 1;
            value = {
              kind: 'traitTrade',
              traitKey: traded[0],
              response: 'accept',
              reward: { rewardType: support.traitTradeRewardType },
            };
          } else if (declined(family))
            value = { kind: 'traitTrade', traitKey: null, response: 'decline', reward: null };
          break;
        }
        case 'damageContest': {
          // Success marks its objective (NemesisDamageContestTimer); failure marks none.
          const won = (room.objectivesCompleted?.['NemesisDamageContest'] ?? 0) > 0;
          const consoled = used(support.damageContestFailureRewardType);
          const type = won
            ? first(branch.damageContestSuccessRewardTypes)
            : consoled
              ? support.damageContestFailureRewardType
              : undefined;
          if (type !== undefined && !(won && consoled))
            value = {
              kind: 'damageContest',
              result: won ? 'success' : 'failure',
              reward: { rewardType: type },
            };
          break;
        }
      }
      if (
        value !== undefined &&
        'response' in value &&
        value.response === 'decline' &&
        heldResponse?.kind === value.kind &&
        heldResponse.response === 'decline'
      )
        offerOpen = true;
      else if (value !== undefined)
        matches.push({
          family,
          commands: [select, { kind: 'ReplaceNemesisRandomEventInteraction', event, value }],
          traitExact,
        });
      // Probing only: the chosen family is applied below.
      return false;
    });
  }
  for (const match of matches) {
    if (
      !context.transaction(
        () => selectFamily(context, match.commands[0], event) && context.apply(match.commands[1]),
      )
    )
      continue;
    // Without the recorded family a unique match is inferred, and several leave the family open.
    if (recorded === undefined || !match.traitExact)
      context.note({
        area: 'npc',
        reason:
          matches.length > 1 || !match.traitExact || recorded !== undefined
            ? 'notInRecord'
            : 'assumption',
        address: event,
        applied: match.commands[1],
        record: { roomIndex: roomIndex!, visit: 0 },
      });
    return true;
  }
  if (matches.length === 0 && !assessed) context.wait();
  else if (matches.length > 0 || !offerOpen) context.refuse();
  return false;
}

/**
 * A Nemesis combat's kill race from the objectives its room marked
 * (`HandleNemesisEncounterReward`): a win marks `PlayerKills` and `NemesisBet`, a
 * loss `NemesisKills`, a tie all three. A win also raises `NemesisBetWinnings`
 * whatever is marked, so winnings answer a win when no objective was marked
 * (UI animations off); winnings beside another marked outcome are refused. A
 * room with neither, as a loss or tie unmarked or an older record, leaves it unanswered.
 */
export function answerNemesisBet(context: RunImportContext, reason: SemanticFinding): boolean {
  if (reason.origin.kind !== 'nemesisBetPhase') return false;
  const phase = reason.origin.encounter;
  const roomIndex = context.occurrences.locationOf(reason.origin)?.roomIndex;
  const room = roomIndex === undefined ? undefined : context.record.rooms[roomIndex];
  const marked = room?.objectivesCompleted;
  const player = (marked?.['PlayerKills'] ?? 0) > 0;
  const nemesis = (marked?.['NemesisKills'] ?? 0) > 0;
  const bet = (marked?.['NemesisBet'] ?? 0) > 0;
  const won = (room?.nemesisBetWinnings ?? 0) > 0;
  if (!player && !nemesis && !bet && !won) return false;
  const value: AuthoredNemesisBetOutcome | undefined =
    !player && !nemesis && !bet
      ? 'win'
      : player && bet && nemesis
        ? 'tie'
        : player && bet
          ? 'win'
          : nemesis && !player && !bet
            ? 'loss'
            : undefined;
  if (
    value !== undefined &&
    (!won || value === 'win') &&
    context.transaction(() => context.apply({ kind: 'ReplaceNemesisBetOutcome', phase, value }))
  )
    return true;
  context.refuse();
  return false;
}
