import {
  createBiomeAddress,
  createOccurrenceAddress,
  createPostbossKeepsakeSelectionAddress,
  type AuthoredExperimentalHammerEquipResult,
  type AuthoredTraitOffer,
  type AuthoredTraitOption,
  type ProjectCommand,
  type RoomActionReference,
  type OccurrenceId,
  type RoomOccurrence,
  type SemanticAddress,
  roomActionKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  seaStarDuplicateAcquisitionSite,
  acquisitionSiteStorageKey,
  type AuthoredAcquisitionSource,
  chaosOperandAuthoringValues,
  chaosOperandsAtRarity,
  type AuthoredChaosTraitOffer,
  roomActionDomainForOccurrence,
  type AcquisitionEntrySourceFamily,
  isTraitGeneratedPickupSiteKey,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import type {
  Catalog,
  ChaosNumericOperand,
  HexLayoutKey,
  InRunTraitRarity,
} from '@run-planner/engine/catalog-schema';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import {
  locallyValidRewardOffers,
  offerGod,
  pickupUseName,
} from '@run-planner/engine/reward-kernel';
import type {
  RunRecordSpell,
  RunRecordTraitAcquisition,
  RunRecordTraitOption,
  RunRecordTraitScreen,
} from './run-record/model';
import { insertRoomAction, removeRoomAction, roomActionAddress } from './actions';
import type { RunImportContext } from './import';
import { authoredOccurrence, deliveredIncomingReward, occurrenceIdOf } from './occurrences';
import { recordedEntryStates } from './conformance';
import { collectedSources, pickupUseNameOf, unexplainedRoomUses } from './room-uses';
import { isQuestionFinding } from './areas';
import { fountainRarityRise, usedFountain as usedRoomFountain } from './vocabulary';

type Origin<K extends SemanticAddress['kind']> = Extract<SemanticAddress, { readonly kind: K }>;

const OPTION_KEYS = ['option1', 'option2', 'option3'] as const;
const record = (roomIndex: number) => ({ roomIndex, visit: 0 });

/**
 * Answers the Spell pick, Path of Stars screens, Transcendent Embryo blessings,
 * Jeweled Pom and Experimental Hammer grants and fountain rarity targets from
 * the record.
 */
export function answerFeatures(context: RunImportContext, reason: SemanticFinding): boolean {
  const origin = reason.origin;
  if (reason.code === 'traitOfferMissing' && origin.kind === 'traitOffer')
    return answerSpellOffer(context, origin);
  if (reason.code === 'hexActivationMissing' && origin.kind === 'acquisitionRole')
    return answerHexActivation(context, origin);
  if (
    reason.code === 'keepsakeEquipResultMissing' &&
    origin.kind === 'keepsakeEquipResult' &&
    origin.resultKind === 'transcendentEmbryo'
  )
    return answerEmbryoEquip(context, origin);
  if (reason.code === 'keepsakeEquipResultMissing' && origin.kind === 'keepsakeEquipResult')
    return answerGrantedTrait(context, origin);
  if (
    reason.code === 'transcendentEmbryoOutcomeMissing' &&
    origin.kind === 'transcendentEmbryoOutcome'
  )
    return answerEmbryoTransformation(context, origin);
  if (
    (reason.code === 'fountainRarityResultMissing' ||
      reason.code === 'fountainRarityResultUnavailable') &&
    origin.kind === 'fountainRarityOutcome'
  )
    return answerFountainRarity(context, origin);
  if (reason.code === 'rewardMissing' && origin.kind === 'acquisitionEntry')
    return answerTraitPickupOffer(context, origin);
  return false;
}

/** The record rooms whose fountain an outcome's fountain action used. */
function fountainRooms(
  context: RunImportContext,
  outcome: Origin<'fountainRarityOutcome'>,
): readonly number[] {
  const usedFountain = (index: number) =>
    usedRoomFountain(context.catalog, context.record.rooms[index]!);
  const action = outcome.action;
  if (action.kind !== 'hubFountain')
    return context.occurrences.visitsOf(action.occurrenceId).filter(usedFountain);
  const progression = context.catalog.biomeLayouts.byKey[outcome.biomeKey]?.progression;
  if (progression?.kind !== 'hub') return [];
  return context.occurrences.biomeOfRoom.flatMap((biomeKey, index) =>
    biomeKey === outcome.biomeKey &&
    context.record.rooms[index]!.name === progression.restoreRoomGameName &&
    usedFountain(index)
      ? [index]
      : [],
  );
}

/**
 * The Phial's fountain raises one boon's rarity: the trait whose rarity rose
 * in the fountain's room.
 */
function answerFountainRarity(
  context: RunImportContext,
  outcome: Origin<'fountainRarityOutcome'>,
): boolean {
  const roomIndex = fountainRooms(context, outcome)[0];
  if (roomIndex === undefined) return false;
  const targetTraitKey = fountainRarityRise(
    context.catalog,
    context.record.rooms[roomIndex]!,
  )?.name;
  if (targetTraitKey === undefined) return false;
  const evaluation = context
    .candidates()
    .evaluate({ kind: 'fountainRarityOutcome', outcome, targetTraitKey });
  if (
    evaluation.kind === 'fountainRarityOutcome' &&
    evaluation.result.selectedPossible &&
    context.applyValid({ kind: 'ReplaceFountainRarityTarget', outcome, targetTraitKey })
  )
    return true;
  context.refuse();
  return false;
}

/** The first record room of an occurrence's visits holding a Spell snapshot. */
function spellVisit(
  context: RunImportContext,
  occurrenceId: string,
): { readonly roomIndex: number; readonly spell: RunRecordSpell } | undefined {
  for (const roomIndex of context.occurrences.visitsOf(occurrenceId)) {
    const spell = context.record.rooms[roomIndex]!.spell;
    if (spell !== undefined) return { roomIndex, spell };
  }
  return undefined;
}

/**
 * A Spell snapshot's rolled tree as authored: God Sent nodes hold their native
 * talents and are never authored. Undefined without a declared layout.
 */
export function recordedHexTree(
  catalog: Catalog,
  spellTraitKey: string,
  spell: RunRecordSpell,
):
  | { readonly layoutKey: HexLayoutKey; readonly nodes: Readonly<Record<string, string>> }
  | undefined {
  const layout = catalog.hexes.byKey[spellTraitKey]?.layouts.byKey[spell.layout as HexLayoutKey];
  if (layout === undefined) return undefined;
  return {
    layoutKey: layout.key,
    nodes: Object.fromEntries(
      Object.entries(spell.talents)
        .filter(([node]) => {
          const kind = layout.nodes.byKey[node]?.kind;
          return kind !== 'olympianSpell' && kind !== 'olympianCount';
        })
        .map(([node, talent]) => [node, talent.name]),
    ),
  };
}

/** The Spell snapshot a room's record saved, else the latest earlier one: its tree names its talents. */
export function recordedSpellAt(
  context: RunImportContext,
  roomIndex: number,
): RunRecordSpell | undefined {
  return context.record.rooms[roomIndex]?.spell ?? spellBefore(context, roomIndex);
}

/** The Spell snapshot in force before a room: the latest earlier one. */
function spellBefore(context: RunImportContext, roomIndex: number): RunRecordSpell | undefined {
  for (let index = roomIndex - 1; index >= 0; index -= 1) {
    const spell = context.record.rooms[index]!.spell;
    if (spell !== undefined) return spell;
  }
  return undefined;
}

/**
 * A Spell pick is the record's slotted Spell with its rolled talent tree; the
 * screen's other Spells are not saved and take the first ones the engine admits.
 */
function answerSpellOffer(context: RunImportContext, trait: Origin<'traitOffer'>): boolean {
  const occurrenceId = occurrenceIdOf(trait.owner);
  const giver = context.catalog.traitGivers.byKey['SpellDrop'];
  const visit = occurrenceId === undefined ? undefined : spellVisit(context, occurrenceId);
  if (
    giver === undefined ||
    visit === undefined ||
    spellBefore(context, visit.roomIndex) !== undefined
  )
    return false;
  const chosen = giver.traitKeys.find((key) => key === `Spell${visit.spell.name}Trait`);
  const hexTree =
    chosen === undefined ? undefined : recordedHexTree(context.catalog, chosen, visit.spell);
  if (chosen === undefined || hexTree === undefined) return false;
  const position = spellPickPosition(
    context,
    visit.roomIndex,
    giver.selectedOptionPathPointBonuses,
  );
  const others = giver.traitKeys.filter((key) => key !== chosen);
  for (let first = 0; first < others.length; first += 1)
    for (let second = first + 1; second < others.length; second += 1) {
      const keys = [others[first]!, others[second]!];
      keys.splice(position ?? 0, 0, chosen);
      const options = keys.map((traitKey): AuthoredTraitOption => ({
        traitKey,
      })) as unknown as readonly [AuthoredTraitOption, AuthoredTraitOption, AuthoredTraitOption];
      const value: AuthoredTraitOffer = {
        kind: 'traits',
        giverKey: 'SpellDrop',
        options,
        selectedOptionKey: OPTION_KEYS[position ?? 0]!,
        hexTree,
      };
      const evaluation = context.candidates().evaluate({ kind: 'traitOffer', trait, value });
      if (
        evaluation.kind !== 'traitOffer' ||
        !evaluation.result.supported ||
        evaluation.result.findings.length > 0
      )
        continue;
      const command: ProjectCommand = { kind: 'ReplaceTraitOffer', trait, value };
      if (!context.applyValid(command)) continue;
      // The Spell screen's unpicked options are never saved.
      if (position === undefined)
        context.note({
          area: 'pathOfStars',
          reason: 'assumption',
          address: trait,
          applied: command,
          record: record(visit.roomIndex),
        });
      context.note({
        area: 'pathOfStars',
        reason: 'notInRecord',
        address: trait,
        applied: command,
        record: record(visit.roomIndex),
      });
      return true;
    }
  context.refuse();
  return false;
}

/**
 * A Spell screen's position banks its bonus Path points, so the pick's
 * position is the one whose bonus explains how many nodes the first investing
 * room shows beyond the points every drop since the pick granted.
 */
function spellPickPosition(
  context: RunImportContext,
  pickIndex: number,
  bonuses: readonly number[] | undefined,
): number | undefined {
  if (bonuses === undefined) return undefined;
  let points = 0;
  for (let index = pickIndex; index < context.record.rooms.length; index += 1) {
    const room = context.record.rooms[index]!;
    for (const [name, count] of Object.entries(room.uses))
      points += (context.catalog.rewards.acquisitions.byKey[name]?.pathPointGrant ?? 0) * count;
    if (index === pickIndex || room.spell === undefined) continue;
    const invested = Object.values(room.spell.talents).filter((talent) => talent.invested).length;
    if (invested === 0) continue;
    const position = bonuses.indexOf(invested - points);
    return position < 0 ? undefined : position;
  }
  return undefined;
}

/**
 * A Path of Stars screen invests the nodes its room's Spell snapshot newly
 * shows invested; several screens in one room take them in layout order.
 * Without a snapshot, the room's new talents are matched by name.
 */
function answerHexActivation(
  context: RunImportContext,
  acquisition: Origin<'acquisitionRole'>,
): boolean {
  const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(
    context.assembly(),
    acquisition,
  )?.hexActivation;
  const occurrenceId = occurrenceIdOf(acquisition);
  if (capability === undefined || occurrenceId === undefined) return false;
  const visit = spellVisit(context, occurrenceId);
  const roomIndex = visit?.roomIndex ?? context.occurrences.visitsOf(occurrenceId)[0];
  if (roomIndex === undefined) return false;
  const fresh = (node: string) => !context.used.has(`hex:${roomIndex}:${node}`);
  let wanted: string[];
  if (visit !== undefined) {
    const before = spellBefore(context, roomIndex);
    wanted = Object.entries(visit.spell.talents)
      .filter(([node, talent]) => talent.invested && before?.talents[node]?.invested !== true)
      .map(([node]) => node)
      .filter(fresh);
  } else {
    const names = context.record.rooms[roomIndex]!.traits.acquired.map((trait) => trait.name);
    wanted = Object.entries(capability.tree.nodes)
      .filter(([node, talent]) => names.includes(talent) && fresh(node))
      .map(([node]) => node);
  }
  // Each screen spends its own count of nodes, reachable in order.
  const selected: string[] = [];
  while (selected.length < capability.count) {
    const available = capability.availableNodeKeys(selected);
    const next = wanted.find((node) => available.includes(node) && !selected.includes(node));
    if (next === undefined) break;
    selected.push(next);
  }
  const command: ProjectCommand = {
    kind: 'ReplaceHexActivation',
    acquisition,
    value: { selectedNodeKeys: selected },
  };
  if (
    selected.length !== capability.count ||
    capability.assess(selected).length > 0 ||
    !context.applyValid(command)
  ) {
    context.refuse();
    return false;
  }
  for (const node of selected) context.used.add(`hex:${roomIndex}:${node}`);
  if (visit === undefined)
    context.note({
      area: 'pathOfStars',
      reason: 'notInRecord',
      address: acquisition,
      applied: command,
      record: record(roomIndex),
    });
  return true;
}

const isBlessing = (context: RunImportContext, name: string) =>
  context.catalog.chaos.blessings.byKey[name] !== undefined;

/** How a Chaos operand set was read: exact, absent from the record, or off its domain. */
interface SavedChaosValues {
  readonly read: 'exact' | 'notInRecord' | 'refused';
  readonly values: Readonly<Record<string, number>>;
}

/** A saved number as its operand, on the domain's step and inside it. */
function savedOperand(
  relation: NonNullable<ChaosNumericOperand['saveField']>['relation'],
  domain: ChaosNumericOperand,
  saved: number,
): number | undefined {
  const raw = relation === 'deltaFromOne' ? saved - 1 : relation === 'oneMinus' ? 1 - saved : saved;
  const steps = (raw - domain.minimum) / domain.step;
  const index = Math.round(steps);
  if (Math.abs(steps - index) > 1e-6) return undefined;
  const value = Number((domain.minimum + index * domain.step).toFixed(10));
  return value >= domain.minimum && value <= domain.maximum ? value : undefined;
}

/**
 * A Chaos operand set at its rarity's domains, read from a recorded trait's
 * saved values through the catalog's save fields, under `prefix` for a pending
 * blessing. An unsaved or refused set takes the declaration defaults.
 */
function savedChaosValues(
  operands: readonly ChaosNumericOperand[],
  rarity: AuthoredChaosTraitOffer['rarity'] | undefined,
  acquisition: RunRecordTraitAcquisition | undefined,
  prefix?: string,
): SavedChaosValues {
  const domains = rarity === undefined ? operands : chaosOperandsAtRarity(operands, rarity);
  const values: Record<string, number> = {};
  for (const [index, operand] of operands.entries()) {
    const field = operand.saveField;
    const saved =
      field === undefined
        ? undefined
        : acquisition?.savedValues?.[prefix === undefined ? field.path : `${prefix}.${field.path}`];
    if (field === undefined || saved === undefined)
      return { read: 'notInRecord', values: chaosOperandAuthoringValues(operands, rarity) };
    const value = savedOperand(field.relation, domains[index]!, saved);
    if (value === undefined)
      return { read: 'refused', values: chaosOperandAuthoringValues(operands, rarity) };
    values[operand.key] = value;
  }
  return { read: 'exact', values: Object.freeze(values) };
}

/** An Embryo blessing's values at its rarity, read from the acquisition that granted it. */
function embryoBlessingValues(
  context: RunImportContext,
  blessingKey: string,
  rarity: InRunTraitRarity,
  acquisition: RunRecordTraitAcquisition | undefined,
): SavedChaosValues {
  const operands = context.catalog.chaos.blessings.byKey[blessingKey]?.operands ?? [];
  return savedChaosValues(operands, rarity, acquisition);
}

/** Reports a value read that was not exact against the command that applied it. */
function noteRead(
  context: RunImportContext,
  read: SavedChaosValues['read'],
  area: 'embryo' | 'traitOffer',
  address: SemanticAddress,
  applied: ProjectCommand,
  roomIndex: number,
): void {
  if (read !== 'exact')
    context.note({ area, reason: read, address, applied, record: record(roomIndex) });
}

/** The record room where a keepsake selection equipped: its rack, the route start or the biome start. */
function selectionRoom(
  context: RunImportContext,
  selection: Origin<'keepsakeEquipResult'>['selection'],
): number | undefined {
  if (selection.kind === 'echoKeepsakeReplay') {
    const index = context.occurrences.biomeOfRoom.indexOf(selection.biomeKey);
    return index < 0 ? undefined : index;
  }
  if (selection.owner === 'routeStart') return 0;
  return context.occurrences.visitsOf(selection.owner.occurrenceId)[0];
}

/** Embryo's equip blessing is the Chaos blessing gained with the keepsake itself. */
function answerEmbryoEquip(
  context: RunImportContext,
  result: Origin<'keepsakeEquipResult'>,
): boolean {
  const roomIndex = selectionRoom(context, result.selection);
  if (roomIndex === undefined) return false;
  const acquired = context.record.rooms[roomIndex]!.traits.acquired;
  const keepsakeAt = acquired.find(
    (trait) => context.catalog.keepsakes.byKey[trait.name] !== undefined,
  )?.worldTime;
  const blessings = acquired.filter((trait) => isBlessing(context, trait.name));
  const timed = blessings.filter(
    (trait) => keepsakeAt !== undefined && trait.worldTime === keepsakeAt,
  );
  const granted = (timed.length === 1 ? timed : blessings)[0];
  const blessing = granted?.name;
  if (blessing === undefined || (timed.length !== 1 && blessings.length !== 1)) return false;
  const evaluation = context.candidates().evaluate({ kind: 'keepsakeEquipResult', result });
  const option =
    evaluation.kind === 'keepsakeEquipResult'
      ? evaluation.result.options.find(
          (candidate) =>
            candidate.resultKind === 'transcendentEmbryo' &&
            'blessingKey' in candidate.value &&
            candidate.value.blessingKey === blessing,
        )
      : undefined;
  const rarity = option?.transcendentEmbryoSummary?.rarity;
  if (
    option === undefined ||
    rarity === undefined ||
    !('blessingKey' in option.value) ||
    !option.selectedPossible
  ) {
    context.refuse();
    return false;
  }
  const saved = embryoBlessingValues(context, blessing, rarity, granted);
  const command: ProjectCommand = {
    kind: 'ReplaceTranscendentEmbryoEquipResult',
    result: result as typeof result & { readonly resultKind: 'transcendentEmbryo' },
    value: { blessingKey: blessing, blessingValues: saved.values },
  };
  if (!context.applyValid(command)) {
    context.refuse();
    return false;
  }
  noteRead(context, saved.read, 'embryo', result, command, roomIndex);
  return true;
}

/**
 * Jeweled Pom's Hades trait and Experimental Hammer's hammer are granted with
 * the keepsake: among the run's starting traits, or in the bracket of the room
 * whose rack or Echo equips it.
 */
function answerGrantedTrait(
  context: RunImportContext,
  result: Origin<'keepsakeEquipResult'>,
): boolean {
  const atStart = 'owner' in result.selection && result.selection.owner === 'routeStart';
  const roomIndex = atStart ? undefined : selectionRoom(context, result.selection);
  const acquired = atStart
    ? context.record.loadout.startingTraits
    : roomIndex === undefined
      ? undefined
      : context.record.rooms[roomIndex]!.traits.acquired;
  if (acquired === undefined) return false;
  const evaluation = context.candidates().evaluate({ kind: 'keepsakeEquipResult', result });
  if (evaluation.kind !== 'keepsakeEquipResult') return false;
  const options = evaluation.result.options.filter(
    (option) => option.resultKind === result.resultKind,
  );
  const traitOf = (option: (typeof options)[number]) =>
    'traitKey' in option.value ? option.value.traitKey : undefined;
  const offered = new Set(options.map(traitOf));
  const keepsakeAt = acquired.find(
    (trait) => context.catalog.keepsakes.byKey[trait.name] !== undefined,
  )?.worldTime;
  const granted = acquired.filter((trait) => offered.has(trait.name));
  const timed = granted.filter(
    (trait) => keepsakeAt !== undefined && trait.worldTime === keepsakeAt,
  );
  const traitKey = (timed.length === 1 ? timed : granted.length === 1 ? granted : [])[0]?.name;
  // A Hammer equipped with no eligible hammer left grants nothing.
  const option =
    traitKey === undefined
      ? options.find((candidate) => !('traitKey' in candidate.value) && candidate.selectedPossible)
      : options.find((candidate) => traitOf(candidate) === traitKey);
  if (option === undefined) return false;
  const command: ProjectCommand =
    result.resultKind === 'jeweledPom'
      ? {
          kind: 'ReplaceJeweledPomEquipResult',
          result: result as typeof result & { readonly resultKind: 'jeweledPom' },
          value: { traitKey: traitKey! },
        }
      : {
          kind: 'ReplaceExperimentalHammerEquipResult',
          result: result as typeof result & { readonly resultKind: 'experimentalHammer' },
          value: option.value as AuthoredExperimentalHammerEquipResult,
        };
  if (!option.selectedPossible || !context.applyValid(command)) {
    context.refuse();
    return false;
  }
  return true;
}

/**
 * The Embryo's nth transformation is the nth later room that loses one Chaos
 * blessing and gains another outside a Chaos screen.
 */
function answerEmbryoTransformation(
  context: RunImportContext,
  outcome: Origin<'transcendentEmbryoOutcome'>,
): boolean {
  const key = semanticAddressKey(outcome);
  const landing = context
    .assembly()
    .evaluation.route.biomes.flatMap((biome) =>
      'rewards' in biome ? biome.rewards.transcendentEmbryoOutcomes : [],
    )
    .find((candidate) => semanticAddressKey(candidate.address) === key);
  if (landing === undefined) return false;
  const start = selectionRoom(context, landing.source);
  if (start === undefined) return false;
  const swaps = context.record.rooms.flatMap((room, index) => {
    if (index <= start || room.traitScreens.some((screen) => screen.giver === 'TrialUpgrade'))
      return [];
    const gained = room.traits.acquired.filter((trait) => isBlessing(context, trait.name));
    const lost = room.traits.removed.filter((name) => isBlessing(context, name));
    return gained.length === 1 && lost.length === 1
      ? [{ index, blessing: gained[0]!.name, acquisition: gained[0]! }]
      : [];
  });
  const swap = swaps[landing.cycle - 1];
  if (swap === undefined) return false;
  const evaluation = context
    .candidates()
    .evaluate({ kind: 'transcendentEmbryoOutcome', outcome, value: undefined });
  if (
    evaluation.kind !== 'transcendentEmbryoOutcome' ||
    !evaluation.result.eligibleBlessingKeys.includes(swap.blessing)
  ) {
    context.refuse();
    return false;
  }
  const saved = embryoBlessingValues(
    context,
    swap.blessing,
    evaluation.result.rarity,
    swap.acquisition,
  );
  const command: ProjectCommand = {
    kind: 'ReplaceTranscendentEmbryoTransformation',
    outcome,
    value: { blessingKey: swap.blessing, blessingValues: saved.values },
  };
  if (!context.applyValid(command)) {
    context.refuse();
    return false;
  }
  noteRead(context, saved.read, 'embryo', outcome, command, swap.index);
  return true;
}

/** One button a Chaos screen's pick may have been, with the one curse its room gained. */
export interface ChaosPick {
  readonly selected: number;
  readonly chosen: RunRecordTraitOption;
  readonly blessing: Catalog['chaos']['blessings']['values'][number];
  readonly gained: RunRecordTraitAcquisition;
}

/**
 * A Chaos screen's pick. The game marks chosen every button that carried the
 * picked curse, so several buttons can be; the picked one is then the button
 * whose blessing the record holds first after the room. `others` are the
 * chosen buttons the record never tells apart from `pick`, which is then the
 * first.
 */
export function chaosPick(
  context: RunImportContext,
  screen: RunRecordTraitScreen,
  roomIndex: number,
): { readonly pick: ChaosPick; readonly others: readonly ChaosPick[] } | undefined {
  const room = context.record.rooms[roomIndex]!;
  const gained = room.traits.acquired.filter(
    (trait) => context.catalog.chaos.curses.byKey[trait.name] !== undefined,
  );
  if (gained.length !== 1) return undefined;
  const picks = screen.options.flatMap((chosen, selected): ChaosPick[] => {
    const blessing = context.catalog.chaos.blessings.byKey[chosen.name];
    return chosen.chosen && selected < OPTION_KEYS.length && blessing !== undefined
      ? [{ selected, chosen, blessing, gained: gained[0]! }]
      : [];
  });
  if (picks.length !== screen.options.filter((option) => option.chosen).length) return undefined;
  if (picks.length <= 1) return picks[0] && { pick: picks[0], others: [] };
  const held = laterHeldBlessing(
    context,
    roomIndex,
    picks.map((pick) => pick.blessing.key),
  );
  const pick = picks.find((candidate) => candidate.blessing.key === held);
  return pick === undefined ? { pick: picks[0]!, others: picks.slice(1) } : { pick, others: [] };
}

/**
 * The first of `names` the record holds after `roomIndex` that it did not hold
 * before, from the later entry saves and acquisitions; undefined when none, or
 * several at once, appear.
 */
function laterHeldBlessing(
  context: RunImportContext,
  roomIndex: number,
  names: readonly string[],
): string | undefined {
  const states = recordedEntryStates(context.record);
  const before = states[roomIndex]?.traits;
  const fresh = (found: readonly string[]) =>
    names.filter((name) => found.includes(name) && before?.has(name) !== true);
  for (let index = roomIndex + 1; index < context.record.rooms.length; index += 1) {
    for (const found of [
      [...(states[index]?.traits.keys() ?? [])],
      context.record.rooms[index]!.traits.acquired.map((trait) => trait.name),
    ]) {
      const appeared = fresh(found);
      if (appeared.length > 0) return appeared.length === 1 ? appeared[0] : undefined;
    }
  }
  return undefined;
}

/**
 * A Chaos screen as its complete pair offer for one `pick`, with `unpicked`
 * the curses of its two unpicked buttons in button order. The picked curse is
 * the one its room gained; its duration is its saved remaining uses and the
 * pair's rolled values its saved fields; unpicked durations are not saved.
 */
export function chaosOffer(
  context: RunImportContext,
  picked: ChaosPick,
  unpicked: readonly [string, string],
): {
  readonly value: AuthoredChaosTraitOffer;
  readonly read: SavedChaosValues['read'];
} {
  const { selected, chosen, blessing, gained } = picked;
  const curses = context.catalog.chaos.curses;
  const curse = curses.byKey[gained.name]!;
  const others = [...unpicked];
  const curseOptions = OPTION_KEYS.map((_key, index) => {
    const key = index === selected ? curse.key : others.shift()!;
    const duration = curses.byKey[key]!.duration;
    // The picked curse's saved remaining uses are its rolled duration.
    const saved = index === selected ? gained.remainingUses : undefined;
    return {
      curseKey: key,
      requirementCount:
        saved !== undefined && saved >= duration.minimum && saved <= duration.maximum
          ? saved
          : duration.authoringDefault,
    };
  }) as unknown as AuthoredChaosTraitOffer['curseOptions'];
  const rarity =
    blessing.fixedRarity === 'Legendary'
      ? 'Legendary'
      : curse.semanticTag === 'Barren'
        ? 'Heroic'
        : chosen.rarity === 'Rare' || chosen.rarity === 'Epic'
          ? chosen.rarity
          : 'Common';
  const curseValues = savedChaosValues(curse.operands, undefined, gained);
  const blessingValues = savedChaosValues(
    blessing.operands,
    rarity,
    gained,
    context.catalog.chaos.pendingBlessingSavePath,
  );
  const reads = [curseValues.read, blessingValues.read];
  return {
    value: {
      kind: 'chaos',
      giverKey: 'Chaos',
      curseOptions,
      selectedOptionKey: OPTION_KEYS[selected]!,
      selectedCurseValues: curseValues.values,
      blessingKey: blessing.key,
      rarity,
      blessingValues: blessingValues.values,
    },
    read: reads.includes('refused')
      ? 'refused'
      : reads.includes('notInRecord')
        ? 'notInRecord'
        : 'exact',
  };
}

/**
 * The unpicked buttons' curses a Chaos screen admits for one `pick`, in
 * canonical order. A chosen unpicked button carried the picked curse. The
 * others matter only under Vow of Denial, which bans each of their curses; the
 * save keeps the banned names but not their buttons, so every placement of
 * them fits. Without Denial they leave no run state, so any curses the screen
 * offers fit. `undefined` when the record cannot name them: Denial bans fewer
 * buttons than hold another curse, or no placement of its banned names fits
 * them.
 */
export function chaosUnpickedCurses(
  context: RunImportContext,
  screen: RunRecordTraitScreen,
  picked: ChaosPick,
  roomIndex: number,
  available: readonly string[],
):
  { readonly pairs: readonly (readonly [string, string])[]; readonly denial: boolean } | undefined {
  const curses = context.catalog.chaos.curses;
  const denial = context.catalog.fearVows.byKey['BanUnpickedBoonsShrineUpgrade'];
  const numBans =
    denial?.effect?.kind === 'banUnselectedTraits' &&
    (context.record.loadout.vows[denial.key] ?? 0) > 0
      ? denial.effect.count
      : 0;
  const order = (key: string) => curses.values.findIndex((entry) => entry.key === key);
  const buttons = OPTION_KEYS.flatMap((_key, index) => (index === picked.selected ? [] : [index]));
  // An unpicked button holds the picked curse where chosen, else one of `keys`.
  const free = buttons.map((button) => screen.options[button]?.chosen !== true);
  const pairs = (keys: readonly string[], fits: (placed: readonly string[]) => boolean) => {
    const options = (position: number) => (free[position] ? keys : [picked.gained.name]);
    return options(0)
      .flatMap((first) => options(1).map((second) => [first, second] as const))
      .filter((pair) => fits(pair.filter((_key, position) => free[position])));
  };
  if (numBans > 0) {
    const banned = (context.record.rooms[roomIndex]!.bannedTraits ?? [])
      .filter((name) => curses.byKey[name] !== undefined && name !== picked.gained.name)
      .sort((left, right) => order(left) - order(right));
    if (numBans < free.filter(Boolean).length) return undefined;
    const fits = (placed: readonly string[]) =>
      new Set(placed).size === banned.length && banned.every((name) => placed.includes(name));
    const found = pairs(banned, fits);
    return found.length === 0 ? undefined : { pairs: found, denial: true };
  }
  const keys = available.filter((key) => key !== picked.gained.name);
  // Two free buttons take each unordered pair once: the order leaves no state.
  const fits = (placed: readonly string[]) =>
    placed.length < 2 || keys.indexOf(placed[0]!) < keys.indexOf(placed[1]!);
  return { pairs: pairs(keys, fits), denial: false };
}

/**
 * How often a record room's visits used a fountain or a keepsake rack: once,
 * by the fountain's object use, or by the rack's use or recorded swap.
 */
export function recordedObjectUses(
  context: RunImportContext,
  visits: readonly number[],
  object: 'fountain' | 'keepsakeRack',
): number {
  return visits.some((index) => {
    const room = context.record.rooms[index]!;
    return object === 'fountain'
      ? usedRoomFountain(context.catalog, room)
      : room.keepsakeSwap !== undefined || (room.uses['GiftRack'] ?? 0) > 0;
  })
    ? 1
    : 0;
}

/** Whether an occurrence hosts the object: its rack, or a fountain its actions may use. */
export function hostsObject(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
  object: 'fountain' | 'keepsakeRack',
): boolean {
  const project = context.assembly().project;
  const host = roomActionDomainForOccurrence(
    project,
    context.catalog,
    createBiomeAddress(project.route.routeKey, biomeKey),
    occurrenceId as OccurrenceId,
  );
  return object === 'keepsakeRack'
    ? host?.occurrence.keepsakeRack !== undefined
    : host?.domain.contributions.some((entry) => entry.reference.kind === 'useFountain') === true;
}

/**
 * Keepsake racks, authored once their room is entered and before its stores:
 * the keepsake taken there can pay a Well or Pool reroll after it.
 */
export function importKeepsakeRacks(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      const roomIndex = context.occurrences.visitsOf(occurrence.occurrenceId)[0];
      if (roomIndex !== undefined && context.pending(occurrence.occurrenceId))
        importRack(context, biome.biomeKey, occurrence, roomIndex);
    }
}

/** Fountains, trait pickups and Sea Star duplicates, authored once their room is entered. */
export function importFeatures(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      const roomIndex = context.occurrences.visitsOf(occurrence.occurrenceId)[0];
      if (roomIndex === undefined || !context.pending(occurrence.occurrenceId)) continue;
      importFountain(context, biome.biomeKey, occurrence, roomIndex);
      importTraitPickups(context, biome.biomeKey, occurrence, roomIndex);
      importSeaStar(context, biome.biomeKey, occurrence, roomIndex);
    }
}

/** Sea Star duplicates, placed once the room's search composed it, its trait drops among them. */
function importSeaStar(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
): void {
  if (context.composed(occurrence.occurrenceId))
    placeSeaStarDuplicates(context, biomeKey, occurrence, roomIndex);
}

/**
 * Sea Star duplicates counted in a room (`PoseidonDoubleRewardCount`). Which
 * pickups were duplicated is not saved, but a duplicate is one more use of its
 * object: it goes on the pickups whose objects the room used more often than
 * the plan collects them. Several pickups of one object tie, an assumption; a
 * duplicate no leftover use explains is not placed. Generated pickups are
 * collected first, so a duplicate they could have explained instead is assumed.
 */
export function placeSeaStarDuplicates(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
): void {
  const count = context.record.rooms[roomIndex]!.doubleRewards ?? 0;
  const used = `seaStar:${roomIndex}`;
  if (count === 0 || context.used.has(used)) return;
  // The room's own questions settle its pickups first; the duplicates wait for them.
  const issue = context.assembly().evaluation.issue?.reasons[0];
  if (
    deliveredIncomingReward(
      createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
      occurrence,
    ) === null ||
    (issue !== undefined && occurrenceIdOf(issue.origin) === occurrence.occurrenceId)
  )
    return;
  context.used.add(used);
  const unexplained = unexplainedRoomUses(context, biomeKey, occurrence, roomIndex);
  const collected = collectedSources(context, biomeKey, occurrence);
  const byName = new Map<string, AuthoredAcquisitionSource[]>();
  for (const source of collected) {
    const owner = source.acquisition.owner;
    if (
      owner.kind === 'shopOffer' ||
      owner.kind === 'infernalContractPedestal' ||
      (owner.kind === 'acquisitionEntry' && owner.entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY)
    )
      continue;
    const name = pickupUseNameOf(context, source.acquisition, source.reward.offer);
    if (name === undefined || (unexplained.get(name) ?? 0) <= 0) continue;
    byName.set(name, [...(byName.get(name) ?? []), source]);
  }
  let placed = 0;
  const placedByName = new Map<string, number>();
  for (const [name, sources] of byName) {
    const wanted = Math.min(unexplained.get(name)!, count - placed);
    const placements: AuthoredAcquisitionSource[] = [];
    for (const source of sources) {
      if (placements.length >= wanted) break;
      const evaluation = context
        .candidates()
        .evaluate({ kind: 'acquisitionConversion', acquisition: source.acquisition });
      if (
        evaluation.kind !== 'acquisitionConversion' ||
        !evaluation.result.seaStarSupported ||
        !context.transaction(() => placeSeaStarDuplicate(context, biomeKey, occurrence, source))
      )
        continue;
      placements.push(source);
      context.retractable([source.acquisition], seaStarResult(source, false), {
        area: 'reward',
        reason: 'refused',
        address: source.acquisition,
        record: record(roomIndex),
      });
    }
    placed += placements.length;
    placedByName.set(name, placements.length);
    // Which of several pickups of one object was duplicated is not saved.
    if (placements.length < sources.length)
      for (const source of placements)
        context.note({
          area: 'reward',
          reason: 'assumption',
          address: source.acquisition,
          applied: seaStarResult(source, true),
          record: record(roomIndex),
        });
    if (placed >= count) break;
  }
  if (placed >= count) return;
  // A spare duplicate could have been one more use of a collected generated
  // pickup's object, with one fewer of those collected.
  const generatedNames = collected.flatMap((source) => {
    const owner = source.acquisition.owner;
    const name =
      owner.kind === 'acquisitionEntry' && isTraitGeneratedPickupSiteKey(owner.site.pointKey)
        ? pickupUseName(
            context.catalog.rewards,
            source.reward.offer,
            source.acquisition.acquisitionRole,
          )
        : undefined;
    return name === undefined ? [] : [name];
  });
  const exchangeable = [...new Set(generatedNames)].some(
    (name) =>
      context.catalog.rewards.acquisitions.byKey[name]?.canDuplicate === true &&
      generatedNames.filter((entry) => entry === name).length >= (placedByName.get(name) ?? 0) + 2,
  );
  const address = createOccurrenceAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrence.occurrenceId,
  );
  for (let index = placed; index < count; index += 1)
    context.note({
      area: 'reward',
      reason: exchangeable ? 'assumption' : 'notInRecord',
      address,
      record: record(roomIndex),
    });
}

const seaStarResult = (source: AuthoredAcquisitionSource, procced: boolean): ProjectCommand => ({
  kind: 'ReplaceSeaStarResult',
  acquisition: source.acquisition,
  procced,
});

/** Duplicates a source's pickup, used right after the source itself. */
function placeSeaStarDuplicate(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  source: AuthoredAcquisitionSource,
): boolean {
  if (!context.apply(seaStarResult(source, true))) return false;
  const occurrenceAddress = createOccurrenceAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrence.occurrenceId,
  );
  const siteKey = acquisitionSiteStorageKey(
    seaStarDuplicateAcquisitionSite(occurrenceAddress, source.acquisition),
  );
  const order =
    authoredOccurrence(context.assembly().project, biomeKey, occurrence.occurrenceId)?.roomActions
      .order ?? [];
  const sourceIndex =
    source.action === undefined
      ? -1
      : order.findIndex((entry) => roomActionKey(entry) === roomActionKey(source.action!));
  const duplicate: RoomActionReference = {
    kind: 'interactAcquisitionEntry',
    siteKey,
    entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
  };
  const duplicateIndex = order.findIndex(
    (entry) => roomActionKey(entry) === roomActionKey(duplicate),
  );
  if (sourceIndex < 0 || duplicateIndex === sourceIndex + 1) return true;
  // The proc leaves its duplicate lying live; it is picked up right after its source.
  if (duplicateIndex < 0)
    return context.apply({
      kind: 'InsertRoomAction',
      action: roomActionAddress(context, biomeKey, occurrence.occurrenceId, duplicate),
      reference: duplicate,
      index: sourceIndex + 1,
    });
  return context.apply({
    kind: 'MoveRoomAction',
    action: roomActionAddress(context, biomeKey, occurrence.occurrenceId, order[duplicateIndex]!),
    toIndex: duplicateIndex < sourceIndex ? sourceIndex : sourceIndex + 1,
  });
}

/** The reward type a selected trait declares for one of its pickups. */
function declaredPickupType(
  context: RunImportContext,
  family: AcquisitionEntrySourceFamily | undefined,
  entryKey: string,
): string | undefined {
  const disposition =
    family?.kind === 'trait'
      ? context.catalog.traits.byKey[family.traitKey]?.selectedDisposition
      : undefined;
  return disposition?.kind === 'producePickups'
    ? disposition.pickups.find((pickup) => pickup.key === entryKey)?.rewardType
    : undefined;
}

/** The object a declared pickup uses, for an entry the plan holds at its default. */
function declaredPickupName(
  context: RunImportContext,
  family: AcquisitionEntrySourceFamily | undefined,
  entryKey: string,
): string | undefined {
  const rewardType = declaredPickupType(context, family, entryKey);
  const role =
    rewardType === undefined
      ? undefined
      : context.catalog.rewards.rewardTypes.byKey[rewardType]?.acquisitionRoles.values[0]?.key;
  return role === undefined
    ? undefined
    : pickupUseName(context.catalog.rewards, { rewardType: rewardType! }, role);
}

/**
 * A selected trait's pickup, such as Narcissus's Mystery Boon: its declared
 * reward type, opened on the god of a screen its room recorded that no other
 * answer took; several such gods take the first and are reported.
 */
function answerTraitPickupOffer(
  context: RunImportContext,
  entry: Origin<'acquisitionEntry'>,
): boolean {
  const site = entry.site;
  if (site.owner.kind !== 'occurrence' || !isTraitGeneratedPickupSiteKey(site.pointKey))
    return false;
  const occurrenceId = site.owner.occurrenceId;
  const project = context.assembly().project;
  const host = roomActionDomainForOccurrence(
    project,
    context.catalog,
    createBiomeAddress(project.route.routeKey, entry.biomeKey),
    occurrenceId,
  );
  const contribution = host?.domain.contributions.find(
    (candidate) =>
      candidate.reference.kind === 'interactAcquisitionEntry' &&
      candidate.reference.siteKey === site.pointKey &&
      candidate.reference.entryKey === entry.entryKey,
  );
  const rewardType =
    contribution !== undefined
      ? declaredPickupType(context, contribution.sourceFamily, entry.entryKey)
      : undefined;
  const roomIndex = context.occurrences.visitsOf(occurrenceId)[0];
  if (rewardType === undefined || roomIndex === undefined) return false;
  const room = context.record.rooms[roomIndex]!;
  const givers = new Set(
    room.traitScreens.flatMap((screen, position) =>
      context.used.has(`screen:${roomIndex}:${position}`) || (room.uses[screen.giver] ?? 0) === 0
        ? []
        : [screen.giver],
    ),
  );
  const offers = locallyValidRewardOffers(context.catalog.rewards, rewardType);
  const recorded = offers.filter((offer) => givers.has(offerGod(offer) ?? ''));
  for (const value of recorded) {
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'acquisitionEntryOffer', entry, value });
    const command: ProjectCommand = { kind: 'ReplaceAcquisitionEntryOffer', entry, value };
    if (
      evaluation.kind !== 'acquisitionEntryOffer' ||
      !evaluation.result.supported ||
      // Its loot's trait screen is the next question.
      !evaluation.result.findings.every(isQuestionFinding) ||
      !context.applyValid(command)
    )
      continue;
    if (recorded.length > 1)
      context.note({
        area: 'reward',
        reason: 'assumption',
        address: entry,
        applied: command,
        record: record(roomIndex),
      });
    return true;
  }
  if (recorded.length > 0) context.refuse();
  return false;
}

/**
 * Keeps the optional pickups a selected trait drops (Narcissus's gifts, Buried
 * Treasure's gold) only while the room's uses explain their object. Taking the
 * trait already took its drops: the last ones past the room's uses are put
 * back, and a drop not taken is collected for a use nothing else explains.
 */
function importTraitPickups(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
): void {
  const project = context.assembly().project;
  const host = roomActionDomainForOccurrence(
    project,
    context.catalog,
    createBiomeAddress(project.route.routeKey, biomeKey),
    occurrence.occurrenceId,
  );
  if (host === undefined) return;
  const taken = new Set(host.occurrence.roomActions.order.map(roomActionKey));
  const drops = host.domain.contributions.flatMap((contribution) => {
    if (
      contribution.participation !== 'optional' ||
      contribution.reference.kind !== 'interactAcquisitionEntry' ||
      !isTraitGeneratedPickupSiteKey(contribution.reference.siteKey)
    )
      return [];
    const reference = contribution.reference;
    const used = `traitPickup:${occurrence.occurrenceId}:${reference.siteKey}:${reference.entryKey}`;
    if (context.used.has(used)) return [];
    const entry =
      host.occurrence.acquisitionSites?.[reference.siteKey]?.pickupEntries?.[reference.entryKey];
    const name =
      entry === undefined || entry === null
        ? declaredPickupName(context, contribution.sourceFamily, reference.entryKey)
        : pickupUseName(
            context.catalog.rewards,
            entry.offer,
            Object.keys(entry.dispositionByAcquisitionRole)[0]!,
          );
    return [{ owner: contribution.owner, reference, used, name }];
  });
  if (drops.length === 0) return;
  const refused = (owner: SemanticAddress) =>
    context.note({ area: 'reward', reason: 'refused', address: owner, record: record(roomIndex) });
  // Taken drops already count against the room's uses.
  const unexplained = unexplainedRoomUses(context, biomeKey, host.occurrence, roomIndex);
  for (const drop of drops
    .filter((candidate) => taken.has(roomActionKey(candidate.reference)))
    .reverse()) {
    context.used.add(drop.used);
    const left = drop.name === undefined ? undefined : unexplained.get(drop.name);
    if (left !== undefined && left >= 0) continue;
    if (!removeRoomAction(context, biomeKey, occurrence.occurrenceId, drop.reference))
      refused(drop.owner);
    else if (left !== undefined) unexplained.set(drop.name!, left + 1);
  }
  for (const drop of drops) {
    if (taken.has(roomActionKey(drop.reference)) || drop.name === undefined) continue;
    context.used.add(drop.used);
    const left = unexplained.get(drop.name) ?? 0;
    if (left <= 0) continue;
    if (insertRoomAction(context, biomeKey, occurrence.occurrenceId, drop.reference))
      unexplained.set(drop.name, left - 1);
    else refused(drop.owner);
  }
}

function importRack(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
): void {
  const used = `rack:${occurrence.occurrenceId}`;
  if (occurrence.keepsakeRack === undefined || context.used.has(used)) return;
  const present = occurrence.roomActions.order.some(
    (entry) => entry.kind === 'interactKeepsakeRack',
  );
  // A used rack's keepsake is chosen once its interaction is placed.
  if (!present && recordedObjectUses(context, [roomIndex], 'keepsakeRack') > 0) return;
  context.used.add(used);
  const room = context.record.rooms[roomIndex]!;
  const address = createOccurrenceAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    occurrence.occurrenceId,
  );
  const selection = createPostbossKeepsakeSelectionAddress(address);
  const refused = () =>
    context.note({
      area: 'rack',
      reason: 'refused',
      address: selection,
      record: record(roomIndex),
    });
  const rack: RoomActionReference = { kind: 'interactKeepsakeRack' };
  // A rack left untouched has no interaction; the room search places a used one's.
  if (recordedObjectUses(context, [roomIndex], 'keepsakeRack') === 0) {
    if (present && !removeRoomAction(context, biomeKey, occurrence.occurrenceId, rack)) refused();
    return;
  }
  if (
    room.keepsakeSwap !== undefined &&
    !context.applyValid({
      kind: 'ReplacePostbossKeepsake',
      selection,
      keepsakeKey: room.keepsakeSwap.to,
    })
  )
    refused();
}

function importFountain(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
  roomIndex: number,
): void {
  const used = `fountain:${occurrence.occurrenceId}`;
  if (context.used.has(used)) return;
  const project = context.assembly().project;
  const reference: RoomActionReference = { kind: 'useFountain' };
  const host = roomActionDomainForOccurrence(
    project,
    context.catalog,
    createBiomeAddress(project.route.routeKey, biomeKey),
    occurrence.occurrenceId,
  );
  const offered = host?.domain.contributions.some(
    (entry) => entry.reference.kind === 'useFountain',
  );
  if (offered !== true) return;
  context.used.add(used);
  const room = context.record.rooms[roomIndex]!;
  const present = occurrence.roomActions.order.some((entry) => entry.kind === 'useFountain');
  // A used fountain's use is the room search's move; an unused one has none.
  if (usedRoomFountain(context.catalog, room) || !present) return;
  if (!removeRoomAction(context, biomeKey, occurrence.occurrenceId, reference))
    context.note({
      area: 'fountain',
      reason: 'refused',
      address: createOccurrenceAddress(
        createBiomeAddress(project.route.routeKey, biomeKey),
        occurrence.occurrenceId,
      ),
      record: record(roomIndex),
    });
}

/**
 * Vow of Denial's bans the plan derives against the names the record banned;
 * each one only one side holds is reported where the record banned it.
 */
export function reportDenialBans(context: RunImportContext): void {
  const recorded = new Map<string, number>();
  context.record.rooms.forEach((room, index) => {
    for (const name of room.bannedTraits ?? []) recorded.set(name, index);
  });
  const evaluation = context.assembly().evaluation;
  const last = [...evaluation.route.biomes].reverse().find((biome) => 'rewards' in biome);
  const snapshots = last !== undefined && 'rewards' in last ? last.rewards.runStateSnapshots : [];
  const derived = new Set(snapshots[snapshots.length - 1]?.traits.bannedTraitKeys ?? []);
  for (const [name, roomIndex] of recorded)
    if (!derived.has(name))
      context.note({ area: 'traitOffer', reason: 'refused', record: record(roomIndex) });
  for (const name of derived)
    if (!recorded.has(name)) context.note({ area: 'traitOffer', reason: 'refused' });
}
