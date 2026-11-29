import {
  createBiomeAddress,
  semanticAddressKey,
  type AuthoredTraitOffer,
  type AuthoredTraitOption,
  type ProjectCommand,
  type TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import type { TraitRarity } from '@run-planner/engine/catalog-schema';
import { opensLevelChoiceScreen, pickupUseName } from '@run-planner/engine/reward-kernel';
import {
  type SemanticFinding,
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  levelResolutionCandidateForProjectEvaluationAssembly,
  snapshotTraitInventory,
} from '@run-planner/engine/simulation';
import type { RunRecordRoom, RunRecordTraitScreen } from './run-record/model';
import type { RunImportContext } from './import';
import {
  authoredOccurrence,
  deliveredCageReward,
  deliveredIncomingReward,
  occurrenceIdOf,
} from './occurrences';
import { occurrenceSnapshot, recordedEntryStates } from './conformance';
import { searchRoom } from './room-search';
import { chaosOffer, chaosPick, chaosUnpickedCurses, type ChaosPick } from './features';
import { applyScreenRerolls, reportAuthoredScreenRerolls, traitScreenRerollCount } from './rerolls';
import { rarifyRerolledScreens, takeRarifyCharges, withRarifyAndHover } from './rarify';
import {
  awaitMaxHealthRolls,
  completeRecordedCarrierChildren,
  onlyOpenChildQuestions,
  type RecordedCarrierChildReport,
} from './carrier-children';

const OPTION_KEYS = ['option1', 'option2', 'option3'] as const;

function traitsOffer(
  context: RunImportContext,
  screen: RunRecordTraitScreen,
): AuthoredTraitOffer | undefined {
  const giverKey = screenGiver(context, screen);
  // A screen with nothing left shows the game's single Fallback Gold row.
  if (
    giverKey !== undefined &&
    screen.options.length === 1 &&
    screen.options[0]!.name === context.catalog.gold.fallbackGoldTraitName
  )
    return { kind: 'fallbackGold', giverKey };
  const selected = screen.options.findIndex((option) => option.chosen);
  if (giverKey === undefined || selected < 0 || screen.options.length > 3) return undefined;
  const options = screen.options.map((option): AuthoredTraitOption => ({
    traitKey: option.name,
    // Only a ranked trait carries a planner rarity.
    ...(option.rarity !== undefined &&
    context.catalog.traits.byKey[option.name]?.rarityDomain.kind === 'ranked'
      ? { rarity: option.rarity as TraitRarity }
      : {}),
  })) as unknown as readonly [AuthoredTraitOption];
  return {
    kind: 'traits',
    giverKey,
    options,
    selectedOptionKey: OPTION_KEYS[selected]!,
  };
}

/**
 * The giver a screen's loot names; an NPC screen names its encounter instead,
 * so its giver is the one whose traits hold every option.
 */
function screenGiver(context: RunImportContext, screen: RunRecordTraitScreen): string | undefined {
  const named = context.catalog.traitGiverByAcquisitionGameName[screen.giver];
  if (named !== undefined) return named;
  const holders = context.catalog.traitGivers.values.filter((giver) =>
    screen.options.every((option) => giver.traitKeys.includes(option.name)),
  );
  return holders.length === 1 ? holders[0]!.key : undefined;
}

/** The offer without the unselected rows the engine judged illegal; undefined when none or the pick is. */
function withoutIllegalRows(
  value: AuthoredTraitOffer,
  assessments: readonly { readonly legal: boolean }[],
): AuthoredTraitOffer | undefined {
  if (value.kind !== 'traits') return undefined;
  const selected = OPTION_KEYS.indexOf(value.selectedOptionKey);
  if (assessments[selected]?.legal !== true) return undefined;
  const kept = value.options.filter(
    (_option, index) => index === selected || assessments[index]?.legal === true,
  );
  if (kept.length === value.options.length) return undefined;
  const pick = value.options[selected]!;
  const { rarificationActions: actions, ...rest } = value;
  // A click on a dropped row goes with it; the others follow their rows.
  const keptActions = (actions ?? []).flatMap((key) => {
    const at = kept.indexOf(value.options[OPTION_KEYS.indexOf(key)]!);
    return at < 0 ? [] : [OPTION_KEYS[at]!];
  });
  return {
    ...rest,
    ...(actions === undefined ? {} : { rarificationActions: keptActions }),
    options: kept as unknown as typeof value.options,
    selectedOptionKey: OPTION_KEYS[kept.indexOf(pick)]!,
  };
}

/**
 * Each held trait's rarity as the record observes it as room `roomIndex` is
 * left: its next entry save, or else its trait changes folded from the start.
 */
function recordedRarities(
  context: RunImportContext,
  roomIndex: number,
): ReadonlyMap<string, string> {
  const facts = context.roomOf(roomIndex);
  const saved = facts.exit?.entryState;
  if (saved !== undefined)
    return new Map(
      [...saved.traits].flatMap(([name, row]) =>
        row.rarity === undefined ? [] : [[name, row.rarity] as const],
      ),
    );
  const rarities = new Map<string, string>();
  for (let index = 0; index <= roomIndex; index += 1) {
    const room = index === roomIndex ? facts.room : facts.earlier(index)!;
    for (const trait of room.traits.acquired)
      if (trait.rarity !== undefined) rarities.set(trait.name, trait.rarity);
    // An upgrade follows the acquisition it raises.
    for (const upgrade of room.traits.upgraded)
      if (upgrade.to.rarity !== undefined) rarities.set(upgrade.name, upgrade.to.rarity);
    for (const name of room.traits.removed) rarities.delete(name);
  }
  return rarities;
}

/**
 * The rarity rises the record observed in one room, by trait: the first
 * rarity each held and the last it reached there.
 */
function recordedRises(
  room: RunRecordRoom,
): ReadonlyMap<string, { readonly from: string; readonly to: string }> {
  const rises = new Map<string, { readonly from: string; readonly to: string }>();
  for (const { name, from, to } of room.traits.upgraded)
    if (from.rarity !== undefined && to.rarity !== undefined && from.rarity !== to.rarity)
      rises.set(name, { from: rises.get(name)?.from ?? from.rarity, to: to.rarity });
  return rises;
}

/**
 * Answers a Steady Growth cycle with the engine's targets whose promotion,
 * the rest of the room played out by the engine, leaves every target's
 * rarity as the record observes it when the room is left. A room's later
 * cycles are answered within that play, each on the earlier ones' answers.
 * Where the record cannot carry the play to the room's exit, the room's
 * recorded rises on the targets must be exactly the one the engine promotes.
 */
export function answerSteadyGrowth(context: RunImportContext, reason: SemanticFinding): boolean {
  if (reason.code !== 'steadyGrowthOutcomeMissing' || reason.origin.kind !== 'steadyGrowthOutcome')
    return false;
  const outcome = reason.origin;
  const location = context.occurrences.locationOf(outcome);
  if (location === undefined) return false;
  const evaluation = context
    .candidates()
    .evaluate({ kind: 'steadyGrowthOutcome', outcome, targetTraitKey: undefined });
  if (evaluation.kind !== 'steadyGrowthOutcome') return false;
  const { roomIndex } = location;
  const targets = evaluation.result.eligibleTargetKeys;
  const recorded = recordedRarities(context, roomIndex);
  const rises = [...recordedRises(context.roomOf(roomIndex).room)].filter(([name]) =>
    targets.includes(name),
  );
  const room = {
    biomeKey: context.occurrences.biomeOfRoom[roomIndex]!,
    occurrenceId: context.occurrences.occurrenceOf(roomIndex),
  };
  const key = semanticAddressKey(outcome);
  const command = (targetTraitKey: string) =>
    ({ kind: 'ReplaceSteadyGrowthTarget', outcome, targetTraitKey }) as const;
  const fits = (): boolean => {
    const assembly = context.assembly();
    const snapshot = occurrenceSnapshot(assembly, room, 'beforeRoomExit');
    if (snapshot !== undefined) {
      const played = new Map(
        snapshotTraitInventory(snapshot).map((row) => [row.traitKey, row.rarity] as const),
      );
      return targets.every((name) => played.get(name) === recorded.get(name));
    }
    const landing = assembly.evaluation.route.biomes
      .flatMap((biome) => ('rewards' in biome ? biome.rewards.steadyGrowthOutcomes : []))
      .find((candidate) => semanticAddressKey(candidate.address) === key);
    const [rise] = rises;
    return (
      rises.length === 1 &&
      rise![0] === landing?.targetTraitKey &&
      rise![1].from === landing.rarityBefore &&
      rise![1].to === landing.rarityAfter
    );
  };
  const search = searchRoom(context, {
    roomIndex,
    candidates: targets,
    author: (target: string) => (context.apply(command(target)) ? target : undefined),
    fits,
    settles: 'all',
    sweep: true,
    limit: targets.length,
  });
  const fitting = search.fits.map((fit) => fit.choice);
  const target = fitting[0];
  if (target === undefined) return false;
  if (!context.applyValid(command(target))) {
    context.refuse();
    return false;
  }
  // Several fitting boons leave the order of the room's cycles to the plan.
  if (fitting.length > 1)
    context.note({
      area: 'traitOffer',
      reason: 'assumption',
      address: outcome,
      applied: command(target),
      alternatives: fitting.slice(1).map(command),
      record: location,
    });
  return true;
}

/** Answers a Pom's level-up from the next unconsumed level-up screen of its room. */
export function answerLevelResolution(context: RunImportContext, reason: SemanticFinding): boolean {
  if (
    reason.origin.kind !== 'levelResolution' ||
    ![
      'missingPomTarget',
      'pomWrongOfferCount',
      'pomSelectedTargetNotOffered',
      'pomTargetUnavailable',
    ].includes(reason.code)
  )
    return false;
  const levelResolution = reason.origin;
  const occurrenceId = occurrenceIdOf(levelResolution.owner);
  const capability = levelResolutionCandidateForProjectEvaluationAssembly(
    context.assembly(),
    levelResolution,
  );
  if (occurrenceId === undefined || capability === undefined) return false;
  for (const roomIndex of context.occurrences.visitsOf(occurrenceId))
    for (const [position, screen] of context.wholeRecord.rooms[roomIndex]!.traitScreens.entries()) {
      const key = `screen:${roomIndex}:${position}`;
      const chosen = screen.options.find((option) => option.chosen)?.name;
      if (
        context.used.has(key) ||
        !opensLevelChoiceScreen(context.catalog.rewards, screen.giver) ||
        chosen === undefined
      )
        continue;
      const value =
        capability.surface.effectKind === 'random'
          ? ({ kind: 'random', targetTraitKey: chosen } as const)
          : ({
              kind: 'choice',
              offeredTraitKeys: screen.options.map((option) => option.name),
              selectedTraitKey: chosen,
            } as const);
      if (!capability.evaluate(value).supported) continue;
      if (context.apply({ kind: 'ReplaceLevelResolution', levelResolution, value })) {
        context.used.add(key);
        if (value.kind === 'choice')
          applyScreenRerolls(context, roomIndex, position, levelResolution, (count) => {
            const screens = capability.rerolledScreensGuess(value.offeredTraitKeys, count);
            return screens === undefined
              ? undefined
              : {
                  kind: 'ReplaceLevelResolution',
                  levelResolution,
                  value: { ...value, rerolledScreens: screens },
                };
          });
        return true;
      }
    }
  // A random level-up without a screen leaves only its upgraded trait in the record.
  for (const roomIndex of context.occurrences.visitsOf(occurrenceId))
    for (const [position, upgrade] of context.wholeRecord.rooms[
      roomIndex
    ]!.traits.upgraded.entries()) {
      const key = `upgrade:${roomIndex}:${position}`;
      if (context.used.has(key)) continue;
      const value = { kind: 'random', targetTraitKey: upgrade.name } as const;
      if (capability.surface.effectKind !== 'random' || !capability.evaluate(value).supported)
        continue;
      if (context.apply({ kind: 'ReplaceLevelResolution', levelResolution, value })) {
        context.used.add(key);
        return true;
      }
    }
  // A trait acquired and raised in one room shows only as a level rise between entry saves.
  if (capability.surface.effectKind !== 'random') return false;
  const states = recordedEntryStates(context.wholeRecord);
  for (const roomIndex of context.occurrences.visitsOf(occurrenceId)) {
    const before = states[roomIndex];
    const after = states[roomIndex + 1];
    if (before === undefined || after === undefined) continue;
    const supported = [...after.traits]
      .filter(([name, row]) => {
        const held = before.traits.get(name);
        return (
          !context.used.has(`rise:${roomIndex}:${name}`) &&
          (row.level ?? 1) > (held === undefined ? 0 : (held.level ?? 1))
        );
      })
      .map(([name]) => name)
      .filter((name) => capability.evaluate({ kind: 'random', targetTraitKey: name }).supported);
    const target = supported[0];
    if (target === undefined) continue;
    const command = {
      kind: 'ReplaceLevelResolution',
      levelResolution,
      value: { kind: 'random', targetTraitKey: target },
    } as const;
    if (!context.apply(command)) continue;
    context.used.add(`rise:${roomIndex}:${target}`);
    // Every other trait held its level, so a sole risen trait is the target.
    if (supported.length > 1)
      context.note({
        area: 'traitOffer',
        reason: 'assumption',
        address: levelResolution,
        applied: command,
        record: { roomIndex, visit: 0 },
      });
    return true;
  }
  return false;
}

/**
 * The giver an offer's owner names: its room reward's loot (a god boon's
 * source) or its encounter's declared trait producer. Undefined for owners
 * whose giver the record alone must decide.
 */
function ownerGiver(context: RunImportContext, trait: TraitOfferAddress): string | undefined {
  const owner = trait.owner;
  if (owner.kind === 'encounterPhase') {
    const status = encounterPhaseSequenceStatusForProjectEvaluationAssembly(
      context.assembly(),
      owner,
    );
    const definition =
      status?.kind === 'active' && status.encounterDefinitionKey !== undefined
        ? context.catalog.encounterDefinitions.byKey[status.encounterDefinitionKey]
        : undefined;
    return definition?.traitOfferProducer?.giverKey;
  }
  if (owner.kind !== 'incomingReward' && owner.kind !== 'localReward') return undefined;
  const occurrence = authoredOccurrence(
    context.assembly().project,
    owner.biomeKey,
    owner.occurrenceId,
  );
  const state = occurrence?.state;
  const offer =
    owner.kind === 'localReward'
      ? state?.kind === 'fieldsCombat'
        ? (owner.groupKey === 'cages'
            ? deliveredCageReward(
                createBiomeAddress(owner.routeKey, owner.biomeKey),
                occurrence!,
                owner.slotKey,
              )
            : state.optionalRewards[owner.slotKey]
          )?.offer
        : undefined
      : occurrence === undefined
        ? undefined
        : deliveredIncomingReward(createBiomeAddress(owner.routeKey, owner.biomeKey), occurrence)
            ?.offer;
  if (offer === undefined) return undefined;
  const loot = pickupUseName(context.catalog.rewards, offer, trait.acquisitionRole);
  return loot === undefined ? undefined : context.catalog.traitGiverByAcquisitionGameName[loot];
}

/**
 * Rejected blocks one row of a full god screen and the game logs only the rows
 * left, so a two-row screen under it showed a third, blocked row. That row is
 * any trait the engine admits there beside the shown rows and outside what the
 * room acquired, a name the room banned first (Vow of Denial bans the blocked
 * button too); which trait and where are otherwise never saved and leave the
 * same run state. A screen the engine cannot fill held only its two rows.
 */
function withRejectedRow(
  context: RunImportContext,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
  roomIndex: number,
): AuthoredTraitOffer {
  if (value.kind !== 'traits' || value.options.length !== 2) return value;
  const { room } = context.roomOf(roomIndex);
  const shown = new Set([
    ...value.options.map((option) => option.traitKey),
    ...room.traits.acquired.map((entry) => entry.name),
  ]);
  const banned = new Set(room.bannedTraits ?? []);
  const candidates = (context.catalog.traitGivers.byKey[value.giverKey]?.traitKeys ?? [])
    .filter((traitKey) => !shown.has(traitKey))
    .sort((left, right) => Number(banned.has(right)) - Number(banned.has(left)))
    .flatMap((traitKey): AuthoredTraitOption[] => {
      const domain = context.catalog.traits.byKey[traitKey]?.rarityDomain;
      return domain?.kind === 'ranked'
        ? domain.freshOfferRarities.map((rarity) => ({ traitKey, rarity }))
        : [{ traitKey }];
    });
  for (const row of candidates) {
    const synthesized = {
      ...value,
      options: [...value.options, row] as unknown as typeof value.options,
      rejectedOptionKey: 'option3',
    } as const;
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'traitOffer', trait, value: synthesized });
    if (evaluation.kind !== 'traitOffer') return value;
    // Only a restricted screen held a blocked row.
    if (evaluation.result.chaosOfferRules?.rejectedBlockRequired !== true) return value;
    if (evaluation.result.supported && evaluation.result.findings.length === 0) return synthesized;
  }
  return value;
}

const withoutPersephoneBonus = (option: AuthoredTraitOption): AuthoredTraitOption => {
  const { persephoneLevelBonus: _bonus, ...rest } = option;
  void _bonus;
  return rest;
};

/**
 * Aspect of Persephone rolls each row's bonus levels when the screen opens and
 * keeps the roll only on its button. The picked row's bonus is the one the
 * engine says installs the level the record acquired; `refused` when none does.
 */
function withPersephoneLevel(
  context: RunImportContext,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
  roomIndex: number,
): { readonly value: AuthoredTraitOffer; readonly refused?: true } {
  if (value.kind !== 'traits') return { value };
  const selected = OPTION_KEYS.indexOf(value.selectedOptionKey);
  const picked = value.options[selected]!;
  const acquired = context
    .roomOf(roomIndex)
    .room.traits.acquired.find((entry) => entry.name === picked.traitKey);
  if (acquired === undefined) return { value };
  // The game reads a trait's level as its `StackNum`, one when unset.
  const level = acquired.level ?? 1;
  const levelWith = (bonus: number) => {
    const candidate = {
      ...value,
      options: value.options.map((option, index) =>
        index !== selected
          ? option
          : bonus === 0
            ? withoutPersephoneBonus(option)
            : { ...option, persephoneLevelBonus: bonus },
      ) as unknown as typeof value.options,
    };
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'traitOffer', trait, value: candidate });
    return evaluation.kind !== 'traitOffer'
      ? undefined
      : {
          value: candidate,
          maximum: evaluation.result.persephoneLevelBonusMaximums[selected],
          level: evaluation.result.effectiveLevels[selected],
        };
  };
  const current = levelWith(picked.persephoneLevelBonus ?? 0);
  if (current?.maximum === undefined || current.level === level) return { value };
  for (let bonus = 0; bonus <= current.maximum; bonus += 1) {
    const result = levelWith(bonus);
    if (result?.level === level) return { value: result.value };
  }
  return { value, refused: true };
}

/** The Rarify clicks an applied offer's final screen holds. */
const clickCount = (value: AuthoredTraitOffer) =>
  value.kind === 'traits' ? (value.rarificationActions?.length ?? 0) : 0;

/** The applied offer, or why none was: `stone` when it held a recorded Concave Stone proc. */
type ScreenOfferResult =
  | { readonly applied: AuthoredTraitOffer }
  | { readonly applied?: undefined; readonly stone: boolean };

/** The offer holds a Concave Stone extra pick. */
const stoneProc = (value: AuthoredTraitOffer) =>
  value.kind === 'traits' && value.concaveStoneResult?.kind === 'proc';

/**
 * Applies a screen's offer, else the offer without the unselected rows the
 * engine refuses, reported, and returns the value applied. The room's spent
 * Rarify charges become clicks on its rows, a logged row no click explains is
 * corrected for hover, and the selected outcome's children are answered from
 * the record on the final rows. An offer carrying a Concave Stone extra pick is
 * kept only when the pick settles without a finding. Final rows the engine
 * refuses as a first screen are tried after the screen's recorded rerolls,
 * whose earlier screens are guessed.
 */
function applyScreenOffer(
  context: RunImportContext,
  trait: TraitOfferAddress,
  recorded: AuthoredTraitOffer,
  record: { readonly roomIndex: number; readonly visit: number },
  ambiguous: boolean,
  rerollCount: number | undefined,
  stoneFromRecord = true,
): ScreenOfferResult {
  const apply = (command: ProjectCommand & { readonly kind: 'ReplaceTraitOffer' }) => {
    if (!(stoneProc(command.value) ? context.applyValid(command) : context.apply(command)))
      return false;
    if (command.value.kind === 'traits')
      takeRarifyCharges(
        context,
        record.roomIndex,
        command.value.giverKey,
        clickCount(command.value),
      );
    awaitMaxHealthRolls(context, trait, command.value, record.roomIndex);
    return true;
  };
  const noteChildren = (
    reports: readonly RecordedCarrierChildReport[],
    command: ProjectCommand,
  ) => {
    for (const entry of reports)
      context.note({
        area: 'traitOffer',
        reason: entry.reason,
        address: entry.address,
        applied: command,
        record,
      });
  };
  const logged = new Map(
    recorded.kind === 'traits'
      ? recorded.options.map((option) => [option.traitKey, option.rarity] as const)
      : [],
  );
  const corrected = withRarifyAndHover(context, trait, recorded, record.roomIndex, logged);
  const children = completeRecordedCarrierChildren(
    context,
    trait,
    corrected.value,
    record.roomIndex,
    stoneFromRecord,
  );
  const leveled = withPersephoneLevel(context, trait, children.value, record.roomIndex);
  const final = withRejectedRow(context, trait, leveled.value, record.roomIndex);
  const failed = { stone: stoneProc(final) };
  const evaluate = (value: AuthoredTraitOffer) =>
    context.candidates().evaluate({ kind: 'traitOffer', trait, value });
  // A child left open is the evaluation's only finding, and its only reason for no support.
  const admitted = (evaluated: ReturnType<typeof evaluate>) =>
    evaluated.kind === 'traitOffer' &&
    (evaluated.result.supported || children.open.length > 0) &&
    onlyOpenChildQuestions(evaluated.result.findings, children.open);
  const evaluation = evaluate(final);
  if (evaluation.kind !== 'traitOffer') return failed;
  // A recorded reroll explains final rows no first screen shows.
  const guessed =
    admitted(evaluation) || rerollCount === undefined
      ? undefined
      : context.candidates().rerolledTraitScreensGuess(trait, final, rerollCount);
  const rerolled =
    guessed === undefined
      ? undefined
      : ({ ...final, rerolledScreens: guessed } as AuthoredTraitOffer);
  const value = rerolled !== undefined && admitted(evaluate(rerolled)) ? rerolled : final;
  // An unpicked row's rarity lowered from the logged one is an assumption, as
  // is a correction another fits as well.
  const assumed = ambiguous || corrected.ambiguous || corrected.lowered.length > 0;
  const command = { kind: 'ReplaceTraitOffer', trait, value } as const;
  if (value === rerolled || admitted(evaluation)) {
    if (!apply(command)) return failed;
    if (assumed)
      context.note({
        area: 'traitOffer',
        reason: 'assumption',
        address: trait,
        applied: command,
        record,
      });
    noteChildren(children.reports, command);
    if (leveled.refused === true)
      context.note({
        area: 'traitOffer',
        reason: 'refused',
        address: trait,
        applied: command,
        record,
      });
    return { applied: value };
  }
  context.refuse();
  // The engine refuses some unselected rows here; the observed pick keeps the
  // others, whose clicks, hover and children are judged again once the offer is legal.
  const kept = withoutIllegalRows(recorded, evaluation.result.assessments);
  if (kept === undefined) return failed;
  const reducedCorrected = withRarifyAndHover(context, trait, kept, record.roomIndex, logged);
  const reducedChildren = completeRecordedCarrierChildren(
    context,
    trait,
    reducedCorrected.value,
    record.roomIndex,
    stoneFromRecord,
  );
  const reducedLeveled = withPersephoneLevel(
    context,
    trait,
    reducedChildren.value,
    record.roomIndex,
  );
  const reduced = withRejectedRow(context, trait, reducedLeveled.value, record.roomIndex);
  const retry = context.candidates().evaluate({ kind: 'traitOffer', trait, value: reduced });
  const reducedCommand = { kind: 'ReplaceTraitOffer', trait, value: reduced } as const;
  if (
    retry.kind !== 'traitOffer' ||
    !(retry.result.supported || reducedChildren.open.length > 0) ||
    !onlyOpenChildQuestions(retry.result.findings, reducedChildren.open) ||
    !apply(reducedCommand)
  )
    return { stone: failed.stone || stoneProc(reduced) };
  context.note({
    area: 'traitOffer',
    reason: 'refused',
    address: trait,
    applied: reducedCommand,
    record,
  });
  if (reducedCorrected.ambiguous || reducedCorrected.lowered.length > 0)
    context.note({
      area: 'traitOffer',
      reason: 'assumption',
      address: trait,
      applied: reducedCommand,
      record,
    });
  noteChildren(reducedChildren.reports, reducedCommand);
  if (reducedLeveled.refused === true)
    context.note({
      area: 'traitOffer',
      reason: 'refused',
      address: trait,
      applied: reducedCommand,
      record,
    });
  return { applied: reduced };
}

/**
 * Authors a screen's recorded rerolls on the final rows just applied, unless
 * they were authored with those rows, then the room's Rarify charges the final
 * screen could not take on its earlier screens.
 */
function applyTraitScreenRerolls(
  context: RunImportContext,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
  roomIndex: number,
  position: number,
): void {
  if (value.kind === 'traits' && (value.rerolledScreens?.length ?? 0) > 0) {
    const applied = { kind: 'ReplaceTraitOffer', trait, value } as const;
    reportAuthoredScreenRerolls(context, roomIndex, position, trait, applied);
    rarifyRerolledScreens(context, trait, value, roomIndex);
    return;
  }
  let rerolled: AuthoredTraitOffer | undefined;
  const applied = applyScreenRerolls(context, roomIndex, position, trait, (count) => {
    const screens = context.candidates().rerolledTraitScreensGuess(trait, value, count);
    rerolled =
      screens === undefined
        ? undefined
        : ({ ...value, rerolledScreens: screens } as AuthoredTraitOffer);
    return rerolled === undefined
      ? undefined
      : { kind: 'ReplaceTraitOffer', trait, value: rerolled };
  });
  if (applied && rerolled !== undefined) rarifyRerolledScreens(context, trait, rerolled, roomIndex);
}

/**
 * Answers a trait offer from its room's next unconsumed screen of the owner's
 * giver, in screen order. Where the owner names no giver, the first screen the
 * engine admits is used and the choice reported when the room held several.
 */
export function answerTraitOffer(context: RunImportContext, reason: SemanticFinding): boolean {
  if (reason.code !== 'traitOfferMissing' || reason.origin.kind !== 'traitOffer') return false;
  const trait: TraitOfferAddress = reason.origin;
  const entry = unauthoredFixedEntry(context, trait);
  return entry === undefined
    ? answerTraitOfferScreens(context, trait)
    : context.transaction(() => context.apply(entry) && answerTraitOfferScreens(context, trait));
}

/**
 * A pickup entry whose reward the engine fixes (Echo's replay of the last
 * reward) but the plan has not authored: its trait offer is asked first, and
 * the entry takes the fixed reward with it.
 */
function unauthoredFixedEntry(
  context: RunImportContext,
  trait: TraitOfferAddress,
): ProjectCommand | undefined {
  const owner = trait.owner;
  if (owner.kind !== 'acquisitionEntry') return undefined;
  const occurrenceId = occurrenceIdOf(owner);
  const occurrence =
    occurrenceId === undefined
      ? undefined
      : authoredOccurrence(context.assembly().project, owner.biomeKey, occurrenceId);
  const authored =
    occurrence?.acquisitionSites?.[owner.site.pointKey]?.pickupEntries?.[owner.entryKey];
  if (authored !== null) return undefined;
  const fixed = derivedAcquisitionEntriesForProjectEvaluationAssembly(
    context.assembly(),
    owner.site,
  ).find((candidate) => semanticAddressKey(candidate.address) === semanticAddressKey(owner))
    ?.fixedReward?.offer;
  return fixed === undefined
    ? undefined
    : { kind: 'ReplaceAcquisitionEntryOffer', entry: owner, value: fixed };
}

function answerTraitOfferScreens(context: RunImportContext, trait: TraitOfferAddress): boolean {
  const occurrenceId = occurrenceIdOf(trait.owner);
  if (occurrenceId === undefined) return false;
  const giver = ownerGiver(context, trait);
  const screens = context.occurrences.visitsOf(occurrenceId).flatMap((roomIndex) =>
    context.wholeRecord.rooms[roomIndex]!.traitScreens.flatMap((screen, position) => {
      const key = `screen:${roomIndex}:${position}`;
      return context.used.has(key) ||
        opensLevelChoiceScreen(context.catalog.rewards, screen.giver) ||
        (giver !== undefined && screenGiver(context, screen) !== giver)
        ? []
        : [{ screen, key, roomIndex, position }];
    }),
  );
  const ambiguous =
    giver === undefined && new Set(screens.map((entry) => entry.screen.giver)).size > 1;
  for (const { screen, key, roomIndex, position } of screens) {
    const record = { roomIndex, visit: 0 };
    if (screenGiver(context, screen) === 'Chaos') {
      if (answerChaosScreen(context, trait, screen, key, roomIndex, position)) return true;
      if (giver !== undefined) return false;
      continue;
    }
    const value = traitsOffer(context, screen);
    if (value === undefined) continue;
    const rerollCount = traitScreenRerollCount(context, roomIndex, position);
    const result = applyScreenOffer(context, trait, value, record, ambiguous, rerollCount);
    if (result.applied !== undefined) {
      context.used.add(key);
      applyTraitScreenRerolls(context, trait, result.applied, roomIndex, position);
      return true;
    }
    // The engine refused the Stone's extra pick; the screen's own pick may still stand.
    const plain = result.stone
      ? applyScreenOffer(context, trait, value, record, ambiguous, rerollCount, false).applied
      : undefined;
    if (plain !== undefined) {
      context.used.add(key);
      context.note({ area: 'traitOffer', reason: 'refused', address: trait, record });
      applyTraitScreenRerolls(context, trait, plain, roomIndex, position);
      return true;
    }
    // A screen tied to its owner is that owner's answer; a later screen is not.
    if (giver !== undefined) return false;
  }
  return false;
}

/**
 * A Chaos screen's pair offer. Its unpicked curses take the first pair the
 * engine admits; the other admitted orders of Denial's banned pair leave the
 * same state and are reported as alternatives. Chosen buttons the record never
 * tells apart are tried in button order, the first that fits an assumption.
 */
function answerChaosScreen(
  context: RunImportContext,
  trait: TraitOfferAddress,
  screen: RunRecordTraitScreen,
  key: string,
  roomIndex: number,
  position: number,
): boolean {
  const record = { roomIndex, visit: 0 };
  const picked = chaosPick(context, screen, roomIndex);
  const available =
    context.candidates().chaosOfferDomain(trait)?.curseOptions[0].availableCurseKeys ?? [];
  const admitted = (pick: ChaosPick, pair: readonly [string, string]) => {
    const built = chaosOffer(context, pick, pair);
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'traitOffer', trait, value: built.value });
    return evaluation.kind === 'traitOffer' &&
      evaluation.result.supported &&
      evaluation.result.findings.length === 0
      ? built
      : undefined;
  };
  // The screen's domain already admits each unpicked curse, so a refusal past a
  // few pairs is the recorded pick's own.
  const candidates = (pick: ChaosPick) => {
    const unpicked = chaosUnpickedCurses(context, screen, pick, roomIndex, available);
    return unpicked === undefined ? undefined : { ...unpicked, pairs: unpicked.pairs.slice(0, 8) };
  };
  const picks = picked === undefined ? [] : [picked.pick, ...picked.others];
  for (const pick of picks) {
    const unpicked = candidates(pick);
    if (unpicked === undefined) continue;
    for (const [index, pair] of unpicked.pairs.entries()) {
      const built = admitted(pick, pair);
      const command = built && ({ kind: 'ReplaceTraitOffer', trait, value: built.value } as const);
      if (built === undefined || command === undefined || !context.applyValid(command)) continue;
      context.used.add(key);
      applyTraitScreenRerolls(context, trait, built.value, roomIndex, position);
      // Denial's other button order is the one alternative worth naming; without
      // Denial every legal pair is inert, so none is listed.
      const alternatives = unpicked.denial
        ? unpicked.pairs.slice(index + 1).flatMap((other): ProjectCommand[] => {
            const value = admitted(pick, other)?.value;
            return value === undefined ? [] : [{ kind: 'ReplaceTraitOffer', trait, value }];
          })
        : [];
      // Unpicked durations are never saved.
      context.note({
        area: 'traitOffer',
        reason: 'notInRecord',
        address: trait,
        applied: command,
        ...(alternatives.length === 0 ? {} : { alternatives }),
        record,
      });
      // The other chosen buttons, each with its first admitted pair.
      const others = picks
        .filter((other) => other !== pick)
        .flatMap((other): ProjectCommand[] => {
          const value = candidates(other)
            ?.pairs.map((otherPair) => admitted(other, otherPair)?.value)
            .find((found) => found !== undefined);
          return value === undefined ? [] : [{ kind: 'ReplaceTraitOffer', trait, value }];
        });
      if (picked!.others.length > 0)
        context.note({
          area: 'traitOffer',
          reason: 'assumption',
          address: trait,
          applied: command,
          ...(others.length === 0 ? {} : { alternatives: others }),
          record,
        });
      if (built.read === 'refused')
        context.note({
          area: 'traitOffer',
          reason: 'refused',
          address: trait,
          applied: command,
          record,
        });
      return true;
    }
  }
  context.refuse();
  return false;
}
