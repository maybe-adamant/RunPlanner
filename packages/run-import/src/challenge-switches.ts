import {
  createBiomeAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  type OccurrenceAddress,
  type OccurrenceId,
  type ProjectCommand,
  type RoomOccurrence,
  roomActionKey,
} from '@run-planner/engine/authored-project';
import { roomObjectInteractionsForProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import { insertRoomAction, placeLiveRoomAction, roomActionAddress } from './actions';
import type { RunImportContext } from './import';
import { authoredOccurrence, occurrenceIdOf } from './occurrences';
import type { RunImportReportEntry } from './report';
import { usesLeftByPlan } from './room-uses';

type ChallengeSwitchOutcome = NonNullable<RoomOccurrence['challengeSwitch']>['outcome'];

const INTERACTION = Object.freeze({ kind: 'interactChallengeSwitch' as const });

/** One way a pressed switch's room may have gone: its fight's outcome, or no press at all. */
export interface SwitchCandidate {
  readonly outcome: ChallengeSwitchOutcome | 'unpressed';
  readonly nectarDropped: boolean;
}

/** The record fact that the room search took one way a pressed switch's room went. */
const switchPin = (roomIndex: number, candidate: SwitchCandidate) =>
  `challengeSwitchOutcome:${roomIndex}:${candidate.outcome}:${candidate.nectarDropped}`;

/** A record room's pressed switch once its room's pickups have settled, unless already authored. */
function settledSwitch(
  context: RunImportContext,
  roomIndex: number,
):
  | {
      readonly variantKey: string;
      readonly biomeKey: string;
      readonly occurrence: RoomOccurrence;
      readonly address: OccurrenceAddress;
    }
  | undefined {
  const room = context.record.rooms[roomIndex];
  const variantKey =
    room === undefined
      ? undefined
      : Object.keys(room.uses).find(
          (name) => context.catalog.challengeSwitches.variants.byKey[name] !== undefined,
        );
  if (variantKey === undefined || context.used.has(`challengeSwitch:${roomIndex}`))
    return undefined;
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  if (!context.entered(occurrenceId)) return undefined;
  const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
  // The room's own questions settle its other pickups first; the claim takes what they leave.
  // Its doors come after its pickups, so a door question waits on the claim, not before it.
  const issue = context.assembly().evaluation.issue?.reasons[0];
  if (
    occurrence === undefined ||
    (issue !== undefined &&
      issue.origin.kind !== 'exitDecision' &&
      occurrenceIdOf(issue.origin) === occurrenceId)
  )
    return undefined;
  return {
    variantKey,
    biomeKey,
    occurrence,
    address: createOccurrenceAddress(
      createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
      occurrenceId as OccurrenceId,
    ),
  };
}

/**
 * Authors each recorded challenge switch press once its room's pickups have
 * settled: the switch its use names, its interaction and its fight's outcome.
 * A claimed reward, the Onion or the bonus Nectar the plan's other pickups do
 * not explain pins the claim; without one the room search takes each outcome
 * the engine offers that claims nothing, and no press at all
 * (`challengeSwitchChoices`), and the one it pins is authored.
 */
export function importChallengeSwitches(context: RunImportContext): void {
  const roomIndex = context.turn();
  const room = context.record.rooms[roomIndex];
  if (room === undefined) return;
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  // A claim's pickups lie live only once the walk passes the fight, after the doors open.
  if (context.used.has(`challengeSwitch:${roomIndex}`)) {
    if (context.pending(occurrenceId))
      collectClaim(context, context.occurrences.biomeOfRoom[roomIndex]!, occurrenceId);
    return;
  }
  const settled = settledSwitch(context, roomIndex);
  if (settled === undefined) return;
  const { variantKey, biomeKey, occurrence, address } = settled;
  const owner = createRoomFeatureAddress(address, { kind: 'challengeSwitch' });
  const record = { roomIndex, visit: 0 };
  const presence: ProjectCommand = {
    kind: 'ReplaceChallengeSwitch',
    occurrence: address,
    variantKey,
  };
  if (occurrence.challengeSwitch?.variantKey !== variantKey && !context.applyValid(presence)) {
    context.used.add(`challengeSwitch:${roomIndex}`);
    context.note({
      area: 'challengeSwitch',
      reason: 'refused',
      address: owner,
      applied: presence,
      record,
    });
    return;
  }
  const pinned = claimedOutcome(context, biomeKey, occurrence, roomIndex, variantKey);
  const chosen =
    pinned ??
    unclaimedCandidates(context, roomIndex, address).find((candidate) =>
      context.used.has(switchPin(roomIndex, candidate)),
    );
  if (chosen === undefined) return;
  context.used.add(`challengeSwitch:${roomIndex}`);
  if (!authorSwitch(context, biomeKey, address, chosen) && pinned !== undefined)
    context.note({
      area: 'challengeSwitch',
      reason: 'refused',
      address: owner,
      applied: outcomeCommand(address, variantKey, pinned),
      record,
    });
}

/**
 * The ways a pressed switch's room may have gone that the room search takes,
 * once its pickups have settled and no claim pins one; undefined otherwise.
 */
export function challengeSwitchChoices(
  context: RunImportContext,
  roomIndex: number,
): readonly { readonly key: string; readonly candidate: SwitchCandidate }[] | undefined {
  const settled = settledSwitch(context, roomIndex);
  if (
    settled === undefined ||
    settled.occurrence.challengeSwitch?.variantKey !== settled.variantKey ||
    claimedOutcome(context, settled.biomeKey, settled.occurrence, roomIndex, settled.variantKey) !==
      undefined
  )
    return undefined;
  const candidates = unclaimedCandidates(context, roomIndex, settled.address);
  return candidates.some((candidate) => context.used.has(switchPin(roomIndex, candidate)))
    ? undefined
    : candidates.map((candidate) => ({ key: switchPin(roomIndex, candidate), candidate }));
}

/**
 * A press the room's turn ends without: the room search reached no way of it
 * (the walk stopped in the room first), so only the switch stays.
 */
export function reportUndecidedSwitch(context: RunImportContext, roomIndex: number): void {
  const used = `challengeSwitch:${roomIndex}`;
  const room = context.record.rooms[roomIndex];
  const variantKey = Object.keys(room?.uses ?? {}).find(
    (name) => context.catalog.challengeSwitches.variants.byKey[name] !== undefined,
  );
  if (variantKey === undefined || context.used.has(used)) return;
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
  if (occurrence?.challengeSwitch?.variantKey !== variantKey) return;
  context.used.add(used);
  context.note({
    area: 'challengeSwitch',
    reason: 'notInRecord',
    address: createRoomFeatureAddress(
      createOccurrenceAddress(
        createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
        occurrenceId,
      ),
      { kind: 'challengeSwitch' },
    ),
    record: { roomIndex, visit: 0 },
  });
}

/**
 * The note for a press the record shows without what it started: the way the
 * room search took, with the others the next entry save also accepts.
 */
export function challengeSwitchEntry(
  context: RunImportContext,
  roomIndex: number,
  chosen: SwitchCandidate,
  others: readonly SwitchCandidate[],
): RunImportReportEntry | undefined {
  const settled = context.record.rooms[roomIndex];
  const variantKey = Object.keys(settled?.uses ?? {}).find(
    (name) => context.catalog.challengeSwitches.variants.byKey[name] !== undefined,
  );
  if (variantKey === undefined) return undefined;
  const address = createOccurrenceAddress(
    createBiomeAddress(
      context.assembly().project.route.routeKey,
      context.occurrences.biomeOfRoom[roomIndex]!,
    ),
    context.occurrences.occurrenceOf(roomIndex) as OccurrenceId,
  );
  return {
    area: 'challengeSwitch',
    reason: 'notInRecord',
    address: createRoomFeatureAddress(address, { kind: 'challengeSwitch' }),
    applied: outcomeCommand(address, variantKey, chosen),
    ...(others.length === 0
      ? {}
      : { alternatives: others.map((other) => outcomeCommand(address, variantKey, other)) }),
    record: { roomIndex, visit: 0 },
  };
}

/** The command a candidate is authored by: an unpressed switch is only its presence. */
const outcomeCommand = (
  occurrence: OccurrenceAddress,
  variantKey: string,
  candidate: SwitchCandidate,
): ProjectCommand =>
  candidate.outcome === 'unpressed'
    ? { kind: 'ReplaceChallengeSwitch', occurrence, variantKey }
    : {
        kind: 'ReplaceChallengeSwitchOutcome',
        occurrence,
        outcome: candidate.outcome,
        nectarDropped: candidate.nectarDropped,
      };

/** Authors one way the switch's room went: its outcome, its press and the claim it leaves. */
function authorSwitch(
  context: RunImportContext,
  biomeKey: string,
  address: OccurrenceAddress,
  candidate: SwitchCandidate,
): boolean {
  if (candidate.outcome === 'unpressed') return true;
  const occurrenceId = address.occurrenceId;
  return context.transaction(() => {
    const current = authoredOccurrence(
      context.assembly().project,
      biomeKey,
      occurrenceId,
    )?.challengeSwitch;
    const unchanged =
      current?.outcome === candidate.outcome && current.nectarDropped === candidate.nectarDropped;
    return (
      (unchanged ||
        context.apply({
          kind: 'ReplaceChallengeSwitchOutcome',
          occurrence: address,
          outcome: candidate.outcome as ChallengeSwitchOutcome,
          nectarDropped: candidate.nectarDropped,
        })) &&
      pressSwitch(context, biomeKey, occurrenceId) &&
      collectClaim(context, biomeKey, occurrenceId)
    );
  });
}

/**
 * Inserts the press at its native position, or last when that position does
 * not run (a Fields room's exits wait for its cage loot): the record does not
 * time the press.
 */
function pressSwitch(context: RunImportContext, biomeKey: string, occurrenceId: string): boolean {
  const key = roomActionKey(INTERACTION);
  const runs = () =>
    !context
      .assembly()
      .evaluation.findings.some(
        (finding) =>
          finding.code === 'roomActionPlacementRequired' &&
          finding.origin.kind === 'roomAction' &&
          finding.origin.occurrenceId === occurrenceId &&
          finding.origin.actionKey === key,
      );
  return (
    context.transaction(
      () => insertRoomAction(context, biomeKey, occurrenceId, INTERACTION) && runs(),
    ) ||
    context.transaction(
      () =>
        context.apply({
          kind: 'InsertRoomAction',
          action: roomActionAddress(context, biomeKey, occurrenceId, INTERACTION),
          reference: INTERACTION,
          index:
            authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)?.roomActions
              .order.length ?? 0,
        }) && runs(),
    )
  );
}

/** The claim's live pickups, each taken where the live room offers it; a left fight claims none. */
function collectClaim(context: RunImportContext, biomeKey: string, occurrenceId: string): boolean {
  for (const entryKey of ['reward', 'nectar'])
    placeLiveRoomAction(context, biomeKey, occurrenceId, {
      kind: 'interactAcquisitionEntry',
      siteKey: 'challengeSwitch',
      entryKey,
    });
  return true;
}

const switchKind = (context: RunImportContext, variantKey: string) => {
  const variant = context.catalog.challengeSwitches.variants.byKey[variantKey];
  return variant === undefined
    ? undefined
    : context.catalog.challengeSwitches.kinds.byKey[variant.switchKind];
};

/**
 * The claim the room's uses pin: a hit reward left over is a failed Perfect
 * Clear, the variant's reward a clean claim, and for a Time switch, which
 * gushes gold, the bonus Nectar alone; the Nectar rides a clean claim.
 */
function claimedOutcome(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
  variantKey: string,
): SwitchCandidate | undefined {
  const switches = context.catalog.challengeSwitches;
  const variant = switches.variants.byKey[variantKey];
  const kind = switchKind(context, variantKey);
  if (variant === undefined || kind === undefined) return undefined;
  const left = usesLeftByPlan(context, biomeKey, occurrence, roomIndex);
  const leftOver = (name: string) => (left.get(name) ?? 0) > 0;
  const nectar = leftOver(switches.bonusReward.rewardType);
  if (kind.hitRewardType !== undefined && leftOver(kind.hitRewardType))
    return { outcome: 'failed', nectarDropped: false };
  const clean = kind.hitRewardType === undefined ? 'finished' : 'hitless';
  if (kind.goldReward ? nectar : leftOver(variant.rewardType))
    return { outcome: clean, nectarDropped: nectar };
  return undefined;
}

/**
 * A press no claim shows, in the engine's outcome order: each outcome the
 * switch offers whose claim takes nothing (a fight left before it ended, and
 * a finished Time fight, whose claim is a second press), then a press refused
 * before the doors opened, which starts nothing.
 */
function unclaimedCandidates(
  context: RunImportContext,
  roomIndex: number,
  address: OccurrenceAddress,
): readonly SwitchCandidate[] {
  const variantKey = Object.keys(context.record.rooms[roomIndex]!.uses).find(
    (name) => context.catalog.challengeSwitches.variants.byKey[name] !== undefined,
  );
  const presses =
    variantKey === undefined ? 0 : (context.record.rooms[roomIndex]!.uses[variantKey] ?? 0);
  const gold = variantKey !== undefined && switchKind(context, variantKey)?.goldReward === true;
  const choices =
    roomObjectInteractionsForProjectEvaluationAssembly(context.assembly(), address)?.challengeSwitch
      ?.outcome?.choices ?? [];
  return [
    ...choices.flatMap((choice): SwitchCandidate[] =>
      choice.nectarDropped
        ? []
        : choice.outcome === 'left' || (choice.outcome === 'finished' && gold && presses >= 2)
          ? [{ outcome: choice.outcome, nectarDropped: false }]
          : [],
    ),
    { outcome: 'unpressed', nectarDropped: false },
  ];
}
