import {
  createBiomeAddress,
  createGorgonPhaseAddress,
  createOccurrenceAddress,
  createTraitOfferAddress,
  semanticAddressKey,
  type EncounterPhaseAddress,
  type ProjectCommand,
  type AuthoredGeneratedEncounterCustomization,
} from '@run-planner/engine/authored-project';
import type { GeneratedEncounterSelection } from '@run-planner/engine/catalog-schema';
import {
  type EncounterPhaseCandidateSupport,
  observedEncounterCustomizationForProjectEvaluationAssembly,
  encounterPhaseCandidateSupportForProjectEvaluationAssembly,
  encounterPhaseFigLeafSupportForProjectEvaluationAssembly,
  encounterPhaseGorgonSupportForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  generatedEncounterSupportForProjectEvaluationAssembly,
  infiniteRosterSupportForProjectEvaluationAssembly,
  reachedEncounterPhasesForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import type { RunRecordEncounter } from './run-record/model';
import type { RunImportContext } from './import';
import { recordedCageEncounter } from './fields';
import { authoredOccurrence } from './occurrences';

/** The record encounter a phase played: the room's encounters in declared slot order. */
function recordedEncounter(
  context: RunImportContext,
  phase: EncounterPhaseAddress,
): { readonly encounter: RunRecordEncounter; readonly roomIndex: number } | undefined {
  const occurrence = context
    .assembly()
    .project.route.biomes.find((biome) => biome.biomeKey === phase.biomeKey)
    ?.topology?.occurrences.find((entry) => entry.occurrenceId === phase.owner.occurrenceId);
  const room =
    occurrence === undefined ? undefined : context.catalog.rooms.byKey[occurrence.gameName];
  const slots =
    room?.encounterEnvelopeKey === undefined
      ? undefined
      : context.catalog.encounterEnvelopes.byKey[room.encounterEnvelopeKey]?.slots;
  if (/^Cage\d+$/.test(phase.phaseKey))
    return recordedCageEncounter(context, phase.owner.occurrenceId, phase.phaseKey);
  const position = slots?.findIndex((slot) => slot.key === phase.phaseKey) ?? -1;
  if (position < 0) return undefined;
  for (const roomIndex of context.occurrences.visitsOf(phase.owner.occurrenceId)) {
    const encounter = context.record.rooms[roomIndex]!.encounters[position];
    if (encounter !== undefined) return { encounter, roomIndex };
  }
  return undefined;
}

/** A ship plays as many encounters as the record lists for its room. */
function importShipEncounterCounts(context: RunImportContext): void {
  const project = context.assembly().project;
  const roomIndex = context.turn();
  for (const room of context.record.rooms.slice(roomIndex, roomIndex + 1)) {
    const used = `shipCount:${roomIndex}`;
    if (context.used.has(used)) continue;
    const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
    const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
    const state = project.route.biomes
      .find((biome) => biome.biomeKey === biomeKey)
      ?.topology?.occurrences.find((entry) => entry.occurrenceId === occurrenceId)?.state;
    if (state?.kind !== 'shipCombat') continue;
    context.used.add(used);
    const encounterCount = room.encounters.length;
    if (encounterCount === state.encounterCount) continue;
    const occurrence = createOccurrenceAddress(
      createBiomeAddress(project.route.routeKey, biomeKey),
      occurrenceId,
    );
    if (
      (encounterCount !== 2 && encounterCount !== 3) ||
      !context.apply({ kind: 'ReplaceShipEncounterCount', occurrence, encounterCount })
    )
      context.note({
        area: 'encounter',
        reason: 'refused',
        address: occurrence,
        record: { roomIndex, visit: 0 },
      });
  }
}

/** The reached encounter phases of the turn's room. */
const turnPhases = (context: RunImportContext) =>
  reachedEncounterPhasesForProjectEvaluationAssembly(context.assembly()).filter((phase) =>
    context.inTurn(phase.owner.occurrenceId),
  );

/**
 * Selects each reached phase's recorded encounter, then its generated
 * customization from the inverse, once per phase.
 */
export function importEncounters(context: RunImportContext): void {
  importShipEncounterCounts(context);
  for (const phase of turnPhases(context)) {
    const key = semanticAddressKey(phase);
    if (context.used.has(`custom:${key}`)) continue;
    const recorded = recordedEncounter(context, phase);
    const record = recorded === undefined ? undefined : { roomIndex: recorded.roomIndex, visit: 0 };
    // A pooled slot selects its recorded identity once; a fixed slot has none to select.
    if (!context.used.has(`phase:${key}`)) {
      const support = encounterPhaseCandidateSupportForProjectEvaluationAssembly(
        context.assembly(),
        phase,
      );
      if (support !== undefined && recorded !== undefined) {
        context.used.add(`phase:${key}`);
        if (!selectRecordedEncounter(context, phase, recorded.encounter.name, support, record!)) {
          context.used.add(`custom:${key}`);
          continue;
        }
      }
    }
    const customizable =
      generatedEncounterSupportForProjectEvaluationAssembly(context.assembly(), phase) !==
        undefined ||
      infiniteRosterSupportForProjectEvaluationAssembly(context.assembly(), phase) !== undefined;
    if (!customizable) continue;
    if (recorded === undefined) {
      if (context.occurrences.visitsOf(phase.owner.occurrenceId).length === 0) continue;
      context.used.add(`custom:${key}`);
      const location = context.occurrences.locationOf(phase);
      context.note({
        area: /^Cage/.test(phase.phaseKey) ? 'fields' : 'encounter',
        reason: 'notInRecord',
        address: phase,
        ...(location === undefined ? {} : { record: location }),
      });
      continue;
    }
    context.used.add(`custom:${key}`);
    customizeEncounter(context, phase, recorded.encounter, record!);
  }
  // After selection, so eligibility reads the recorded encounter; a phase without support retries.
  for (const phase of turnPhases(context)) {
    const recorded = recordedEncounter(context, phase);
    if (recorded === undefined) continue;
    if (!context.used.has(`figLeaf:${semanticAddressKey(phase)}`))
      importFigLeafSkip(context, phase, recorded.encounter, recorded.roomIndex);
    importAetos(context, phase, recorded.encounter, recorded.roomIndex);
  }
  for (const phase of inFightOrder(context, turnPhases(context))) {
    const recorded = recordedEncounter(context, phase);
    if (recorded !== undefined) importGorgonAthena(context, phase, recorded.roomIndex);
  }
}

/**
 * The phases with each Fields room's cages in its authored cage order, the
 * order of its cage Unlock rows; a cage without a row keeps its declared place after them.
 */
function inFightOrder(
  context: RunImportContext,
  phases: readonly EncounterPhaseAddress[],
): readonly EncounterPhaseAddress[] {
  const project = context.assembly().project;
  const cagesByRoom = new Map<string, number[]>();
  for (const [index, phase] of phases.entries()) {
    if (!/^Cage\d+$/.test(phase.phaseKey)) continue;
    const room = `${phase.biomeKey}\u0000${phase.owner.occurrenceId}`;
    cagesByRoom.set(room, [...(cagesByRoom.get(room) ?? []), index]);
  }
  const ordered = [...phases];
  for (const positions of cagesByRoom.values()) {
    const first = phases[positions[0]!]!;
    const rows = (
      authoredOccurrence(project, first.biomeKey, first.owner.occurrenceId)?.roomActions.order ?? []
    ).flatMap((reference) => (reference.kind === 'completeFieldsCage' ? [reference.phaseKey] : []));
    const rank = (phase: EncounterPhaseAddress) => {
      const row = rows.indexOf(phase.phaseKey);
      return row < 0 ? rows.length : row;
    };
    const cages = positions.map((position) => phases[position]!).sort((a, b) => rank(a) - rank(b));
    for (const [slot, position] of positions.entries()) ordered[position] = cages[slot]!;
  }
  return ordered;
}

/**
 * Aetos appeared in the room (`OlympusEagleSpawn`). The game saves neither the
 * phase nor the wave: the room's first phase that admits one takes the first
 * wave its encounter declares, then any other recorded wave; a choice among
 * several is an assumption.
 */
function importAetos(
  context: RunImportContext,
  phase: EncounterPhaseAddress,
  encounter: RunRecordEncounter,
  roomIndex: number,
): void {
  const key = `aetos:${roomIndex}`;
  if (context.record.rooms[roomIndex]!.olympusEagleSpawn !== true || context.used.has(key)) return;
  const definition = resolvedDefinition(context, phase);
  const declared =
    definition === undefined
      ? undefined
      : context.catalog.encounterDefinitions.byKey[definition]?.aetosWaves;
  if (declared === undefined || declared.length === 0) return;
  const waves = [
    ...new Set([...declared, ...(encounter.waves ?? []).map((_wave, index) => index + 1)]),
  ];
  const record = { roomIndex, visit: 0 };
  for (const wave of waves) {
    const command: ProjectCommand = { kind: 'ReplaceAetosWave', phase, value: wave };
    if (!context.applyValid(command)) continue;
    context.used.add(key);
    if (waves.length > 1)
      context.note({
        area: 'encounter',
        reason: 'assumption',
        address: phase,
        applied: command,
        record,
      });
    return;
  }
}

/**
 * Gorgon Amulet's Athena: an Athena screen in a room whose own encounter gives
 * no Athena offer. The record does not say which phase she followed, so a
 * room with several Gorgon-eligible phases takes the first in fight order that
 * the engine admits.
 * A phase has no Gorgon capability while its room stops at its Overview, so
 * each phase is tried on every sweep until its capability is reached.
 */
function importGorgonAthena(
  context: RunImportContext,
  phase: EncounterPhaseAddress,
  roomIndex: number,
): void {
  const effect = context.catalog.keepsakes.values.find(
    (keepsake) => keepsake.effect?.kind === 'gorgonAmulet',
  )?.effect;
  if (effect?.kind !== 'gorgonAmulet') return;
  const giver = context.catalog.traitGivers.byKey[effect.providerKey];
  if (giver === undefined) return;
  const screens = context.record.rooms[roomIndex]!.traitScreens;
  for (const [position, screen] of screens.entries()) {
    const key = `screen:${roomIndex}:${position}`;
    const selected = screen.options.findIndex((option) => option.chosen);
    if (
      context.used.has(key) ||
      screen.options.length !== 3 ||
      selected < 0 ||
      !screen.options.every((option) => giver.traitKeys.includes(option.name))
    )
      continue;
    const tried = `gorgon:${semanticAddressKey(phase)}`;
    if (context.used.has(tried)) return;
    const support = encounterPhaseGorgonSupportForProjectEvaluationAssembly(
      context.assembly(),
      phase,
    );
    const definition = resolvedDefinition(context, phase);
    if (
      support?.supported !== true ||
      (definition !== undefined &&
        context.catalog.encounterDefinitions.byKey[definition]?.traitOfferProducer?.giverKey ===
          giver.key)
    )
      return;
    const applied = context.transaction(() => {
      if (
        !context.apply({ kind: 'ReplaceGorgonDeathDefianceCondition', phase, value: true }) ||
        !context.apply({
          kind: 'ReplaceGorgonAthenaOffer',
          trait: createTraitOfferAddress(createGorgonPhaseAddress(phase), 'gorgonAthena'),
          value: {
            traitKeys: screen.options.map((option) => option.name) as unknown as readonly [
              string,
              string,
              string,
            ],
            selectedOptionKey: (['option1', 'option2', 'option3'] as const)[selected]!,
          },
        })
      )
        return false;
      // A room action order authored before the offer lacks its Gorgon action: collect it in place.
      context.collectRequired(
        createOccurrenceAddress(
          createBiomeAddress(phase.routeKey, phase.biomeKey),
          phase.owner.occurrenceId,
        ),
      );
      return true;
    });
    context.used.add(tried);
    if (applied) context.used.add(key);
    return;
  }
}

/** Every encounter a record room saved: its phases, then its Fields cages. */
const roomEncounters = (context: RunImportContext, roomIndex: number) => {
  const room = context.record.rooms[roomIndex]!;
  return [...room.encounters, ...(room.fields?.cages.map((cage) => cage.encounter) ?? [])];
};

/** Whether the record carries Fig Leaf skips at all; a record that predates the field has none. */
const recordsSkips = new WeakMap<RunImportContext, boolean>();

/**
 * A rolled phase none of whose enemies the room killed beyond what its other
 * phases rolled: in a multi-phase room, kills are per room.
 */
function rolledWithoutKills(
  context: RunImportContext,
  encounter: RunRecordEncounter,
  roomIndex: number,
): boolean {
  const spawns = (encounter.waves ?? []).flatMap((wave) => wave.spawns);
  if (!spawns.some((spawn) => (spawn.count ?? 0) > 0)) return false;
  const kills = context.record.rooms[roomIndex]!.kills ?? {};
  const rolledElsewhere = new Map<string, number>();
  for (const other of roomEncounters(context, roomIndex))
    if (other !== encounter)
      for (const wave of other.waves ?? [])
        for (const spawn of wave.spawns)
          rolledElsewhere.set(
            spawn.enemy,
            (rolledElsewhere.get(spawn.enemy) ?? 0) + (spawn.count ?? 0),
          );
  return spawns.every(
    (spawn) => (kills[spawn.enemy] ?? 0) <= (rolledElsewhere.get(spawn.enemy) ?? 0),
  );
}

/**
 * Fig Leaf: a phase the record marks skipped is skipped. A record without any
 * mark, written before the record carried it, infers a skip where the engine
 * admits one and the room killed none of the phase's rolled enemies, reported
 * as an assumption.
 */
function importFigLeafSkip(
  context: RunImportContext,
  phase: EncounterPhaseAddress,
  encounter: RunRecordEncounter,
  roomIndex: number,
): void {
  const key = `figLeaf:${semanticAddressKey(phase)}`;
  if (context.used.has(key)) return;
  const support = encounterPhaseFigLeafSupportForProjectEvaluationAssembly(
    context.assembly(),
    phase,
  );
  if (support === undefined) return;
  context.used.add(key);
  let marked = recordsSkips.get(context);
  if (marked === undefined) {
    marked = context.record.rooms.some((_room, index) =>
      roomEncounters(context, index).some((entry) => entry.skipped === true),
    );
    recordsSkips.set(context, marked);
  }
  const exact = encounter.skipped === true;
  if (
    !exact &&
    (marked || !support.supported || !rolledWithoutKills(context, encounter, roomIndex))
  )
    return;
  // A skip at a room's first phase marks every later phase too; the first phase owns it.
  const phases = context.record.rooms[roomIndex]!.encounters;
  if (exact && phases.slice(0, phases.indexOf(encounter)).some((entry) => entry.skipped === true))
    return;
  const command: ProjectCommand = { kind: 'ReplaceFigLeafSkip', phase, value: true };
  const record = { roomIndex, visit: 0 };
  if (!support.supported || !context.applyValid(command))
    context.note({ area: 'encounter', reason: 'refused', address: phase, record });
  else if (!exact)
    context.note({
      area: 'encounter',
      reason: 'assumption',
      address: phase,
      applied: command,
      record,
    });
}

const resolvedDefinition = (context: RunImportContext, phase: EncounterPhaseAddress) => {
  const status = encounterPhaseSequenceStatusForProjectEvaluationAssembly(
    context.assembly(),
    phase,
  );
  return status?.kind === 'active' ? status.encounterDefinitionKey : undefined;
};

/**
 * Selects the candidate that resolves to the recorded encounter: the authoring
 * profile whose declared definitions include it. A name the catalog does not
 * declare is a selection-weight duplicate authored as its primary encounter,
 * the longest candidate it extends, and is reported as an assumption. A
 * selection that does not resolve to the record is restored.
 */
function selectRecordedEncounter(
  context: RunImportContext,
  phase: EncounterPhaseAddress,
  name: string,
  support: EncounterPhaseCandidateSupport,
  record: { readonly roomIndex: number; readonly visit: number },
): boolean {
  if (resolvedDefinition(context, phase) === name) return true;
  const declared = context.catalog.encounterDefinitions.byKey[name] !== undefined;
  const ordered = declared
    ? support.candidateEncounterKeys.filter((key) =>
        context.catalog.encounterSets.values.some((set) =>
          set.authoringProfiles.some(
            (profile) => profile.key === key && profile.encounterDefinitionKeys.includes(name),
          ),
        ),
      )
    : support.candidateEncounterKeys
        .filter((key) => name.startsWith(key))
        .sort((left, right) => right.length - left.length);
  for (const key of ordered) {
    const command: ProjectCommand = { kind: 'SelectEncounter', phase, encounterKey: key };
    if (key !== support.selectedEncounterKey && !context.apply(command)) continue;
    if (!declared) {
      context.note({
        area: 'encounter',
        reason: 'assumption',
        address: phase,
        applied: command,
        record,
      });
      return true;
    }
    if (resolvedDefinition(context, phase) === name) return true;
    if (key !== support.selectedEncounterKey)
      context.apply({ kind: 'SelectEncounter', phase, encounterKey: support.selectedEncounterKey });
  }
  context.note({ area: 'encounter', reason: 'refused', address: phase, record });
  return false;
}

function customizeEncounter(
  context: RunImportContext,
  phase: EncounterPhaseAddress,
  observed: RunRecordEncounter,
  record: { readonly roomIndex: number; readonly visit: number },
): void {
  const customization = observedEncounterCustomizationForProjectEvaluationAssembly(
    context.catalog,
    context.assembly(),
    phase,
    observed,
  );
  if (customization === undefined) return;
  const { inverse } = customization;
  if (
    inverse.kind === 'noMatch' ||
    !context.apply({
      kind: 'ReplaceEncounterCustomization',
      phase,
      decisionKey: customization.decisionKey,
      value: inverse.customization,
    })
  ) {
    context.note({ area: 'encounter', reason: 'inverseMismatch', address: phase, record });
  }
}

/**
 * Stage 4, Vow of Menace, as the walk leaves each visit of a room: the
 * conversions are matched for the room's phases that have run by then,
 * started and not skipped by Fig Leaf, each once. A phase is matched from
 * the kills of the visit that recorded it, with that visit's other phases.
 * Menace stays at 0 through the room's solve, which never reads it.
 */
export function backfillMenace(context: RunImportContext, roomIndex: number): void {
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  if (!context.entered(occurrenceId)) return;
  const byVisit = new Map<
    number,
    { readonly phase: EncounterPhaseAddress; readonly encounter: RunRecordEncounter }[]
  >();
  for (const phase of reachedEncounterPhasesForProjectEvaluationAssembly(context.assembly())) {
    const used = `menace:${semanticAddressKey(phase)}`;
    if (phase.owner.occurrenceId !== occurrenceId || context.used.has(used)) continue;
    const status = encounterPhaseSequenceStatusForProjectEvaluationAssembly(
      context.assembly(),
      phase,
    );
    const recorded = recordedEncounter(context, phase);
    if (status?.kind !== 'active' || status.execution !== 'normal' || recorded === undefined)
      continue;
    context.used.add(used);
    byVisit.set(recorded.roomIndex, [
      ...(byVisit.get(recorded.roomIndex) ?? []),
      { phase, encounter: recorded.encounter },
    ]);
  }
  for (const [visit, ran] of byVisit) {
    const encounters = ran.map((entry) => entry.encounter);
    // Next-biome kills not yet claimed by a conversion of the visit.
    const unclaimed = new Map<string, number>();
    for (const { phase, encounter } of ran) {
      const customization = observedEncounterCustomizationForProjectEvaluationAssembly(
        context.catalog,
        context.assembly(),
        phase,
        encounter,
      );
      if (customization?.kind !== 'generated' || customization.inverse.kind !== 'match') continue;
      importMenace(
        context,
        phase,
        customization.selection,
        { roomIndex: visit, visit: 0 },
        customization.inverse.customization,
        encounters,
        unclaimed,
      );
    }
  }
}

/**
 * Vow of Menace swaps spawn requests without rewriting the saved waves, so a
 * conversion shows as a rolled type killed fewer times than rolled, matched by
 * kills of its next-biome replacement that no wave rolled. Kills are per room:
 * a conversion is authored only on the one wave of the phases that ran that
 * rolled its source, its replacement kills are claimed once across those
 * phases (`unclaimed`), and it is kept only when the replay converts exactly
 * what the kills show. Every conversion is inferred, so each is reported.
 */
function importMenace(
  context: RunImportContext,
  phase: EncounterPhaseAddress,
  policy: GeneratedEncounterSelection,
  record: { readonly roomIndex: number; readonly visit: number },
  customization: AuthoredGeneratedEncounterCustomization,
  ran: readonly RunRecordEncounter[],
  unclaimed: Map<string, number>,
): void {
  const generated = generatedEncounterSupportForProjectEvaluationAssembly(
    context.assembly(),
    phase,
  );
  const room = context.record.rooms[record.roomIndex]!;
  const kills = room.kills ?? {};
  const assessed = generated?.assess(customization);
  if (generated === undefined || assessed === undefined) return;
  const sources = assessed.waves.flatMap((wave) =>
    (wave.menaceSources ?? []).map((source) => ({ waveIndex: wave.waveIndex, ...source })),
  );
  if (sources.length === 0) return;
  // Every wave the phases that ran saved, cages included, by native enemy.
  const roomWaves = ran.flatMap((encounter) => encounter.waves ?? []);
  const rolled = new Map<string, number>();
  const wavesRolling = new Map<string, number>();
  for (const wave of roomWaves)
    for (const spawn of wave.spawns) {
      rolled.set(spawn.enemy, (rolled.get(spawn.enemy) ?? 0) + (spawn.count ?? 0));
      wavesRolling.set(spawn.enemy, (wavesRolling.get(spawn.enemy) ?? 0) + 1);
    }
  const choices = new Map(
    [...policy.choices, ...policy.fixedEnemies].map((choice) => [choice.key, choice]),
  );
  // Only next-biome kills no wave rolled can be replacements; summons and props never qualify.
  const surplusOf = (target: string) =>
    unclaimed.get(target) ?? Math.max(0, (kills[target] ?? 0) - (rolled.get(target) ?? 0));
  const menace = new Map<number, Record<string, { count: number; targetKey?: string }>>();
  const expected: { sourceKey: string; count: number; target: string }[] = [];
  for (const source of sources) {
    const choice = choices.get(source.sourceKey);
    if (choice === undefined) continue;
    const group = choice.unitGroupSize ?? 1;
    const shortfall = Math.floor(
      Math.max(0, (rolled.get(choice.nativeId) ?? 0) * group - (kills[choice.nativeId] ?? 0)) /
        group,
    );
    const targets =
      'targetNativeId' in source && source.targetNativeId !== undefined
        ? [source.targetNativeId]
        : ('targetNativeIds' in source ? (source.targetNativeIds ?? []) : []).filter(
            (target) => surplusOf(target) > 0,
          );
    const target = targets[0];
    if (shortfall === 0 || target === undefined || surplusOf(target) === 0) continue;
    const inferred = Math.min(shortfall, surplusOf(target));
    // Kills are per room; a source rolled by several waves cannot be placed.
    if ((wavesRolling.get(choice.nativeId) ?? 0) !== 1 || targets.length > 1) {
      context.note({ area: 'menace', reason: 'notInRecord', address: phase, record });
      continue;
    }
    const count = Math.min(inferred, source.maximum);
    // The kills show more conversions than the wave's requests allow.
    if (count < inferred)
      context.note({ area: 'menace', reason: 'refused', address: phase, record });
    unclaimed.set(target, surplusOf(target) - count);
    const conversions = menace.get(source.waveIndex) ?? {};
    conversions[source.sourceKey] = {
      count,
      ...('targetNativeIds' in source && source.targetNativeIds !== undefined
        ? { targetKey: target }
        : {}),
    };
    menace.set(source.waveIndex, conversions);
    expected.push({ sourceKey: source.sourceKey, count, target });
  }
  if (expected.length === 0) return;
  const value: AuthoredGeneratedEncounterCustomization = {
    ...customization,
    menace: [...menace].map(([waveIndex, conversions]) => ({ waveIndex, conversions })),
  };
  const replay = generated.assess(value);
  // The replay must convert exactly the inferred requests, onto the killed replacements.
  const replayed = replay.operands?.menace.flatMap((wave) => wave.conversions) ?? [];
  const agrees =
    replay.supported &&
    expected.every(({ sourceKey, count, target }) =>
      replayed.some(
        (conversion) =>
          conversion.sourceKey === sourceKey &&
          conversion.count === count &&
          conversion.targetNativeId === target,
      ),
    ) &&
    replayed.every((conversion) =>
      expected.some((entry) => entry.sourceKey === conversion.sourceKey),
    );
  const command: ProjectCommand = {
    kind: 'ReplaceEncounterCustomization',
    phase,
    decisionKey: generated.decisionKey,
    value,
  };
  if (!agrees) {
    context.note({ area: 'menace', reason: 'notInRecord', address: phase, record });
    return;
  }
  if (!context.apply(command)) {
    context.note({ area: 'menace', reason: 'refused', address: phase, record });
    return;
  }
  for (let count = 0; count < expected.length; count++)
    context.note({
      area: 'menace',
      reason: 'assumption',
      address: phase,
      applied: command,
      record,
    });
}
