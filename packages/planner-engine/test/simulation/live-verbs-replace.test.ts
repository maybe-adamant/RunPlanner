import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createRouteStartKeepsakeSelectionAddress,
  roomActionKey,
  seaStarDuplicateSiteKey,
  semanticAddressKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  type OccurrenceAddress,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import { type ProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import { loadSurfaceNCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { parseArtificerReplacementEntryKey } from '../../src/authored-project/acquisition/artificer';
import {
  liveRoomForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  type LivePickup,
  type LiveVerb,
} from '../../src/simulation/evaluation/live-room';
import { roomOrder, throughBiome } from '../support/live-room';
import {
  commit,
  evaluate,
  fieldsArtificerProject,
  fieldsAshes,
  fieldsRoom,
  roomReward,
  seaStarRoom,
  settleEdit,
  withSeaStar,
} from '../support/live-verbs';

const keys = (project: ProjectDocument, room: OccurrenceAddress) =>
  roomOrder(project, room).map(roomActionKey);

const actionOf = (room: OccurrenceAddress, row: RoomActionReference) =>
  createRoomActionAddress(
    createBiomeAddress(room.routeKey, room.biomeKey),
    room.occurrenceId,
    roomActionKey(row),
  );

/** The row's verbs where it stands: its own, standing, and each way replacing it in place. */
function rowVerbs(
  assembly: ProjectEvaluationAssembly,
  room: OccurrenceAddress,
  row: RoomActionReference,
): readonly LiveVerb[] {
  const gap = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, assembly, {
    kind: 'row',
    action: actionOf(room, row),
  });
  if (gap === undefined) throw new Error(`no position for ${roomActionKey(row)}`);
  expect(gap.index).toBe(keys(assembly.project, room).indexOf(roomActionKey(row)));
  return gap.items.flatMap((item) => item.verbs);
}

const verbNamed = (verbs: readonly LiveVerb[], verb: LiveVerb['verb']) => {
  const found = verbs.find((candidate) => candidate.verb === verb);
  if (found === undefined) throw new Error(`no ${verb}`);
  return found;
};

const seaStarPicks = (verb: LiveVerb) => {
  if (verb.choice?.picker !== 'seaStar' || verb.choice.timing !== 'before')
    throw new Error('expected Sea Star picks');
  return verb.choice.values;
};

const artificerPicks = (verb: LiveVerb) => {
  if (verb.choice?.picker !== 'artificerReplacement' || verb.choice.timing !== 'before')
    throw new Error('expected Artificer picks');
  return verb.choice.values;
};

function roomOf(project: ProjectDocument, room: OccurrenceAddress) {
  return project.route.biomes
    .find((biome) => biome.biomeKey === room.biomeKey)!
    .topology!.occurrences.find((candidate) => candidate.occurrenceId === room.occurrenceId)!;
}

/** The Fields plan with its Ashes picked up between the two cages. */
function fieldsWithAshes(): ProjectEvaluationAssembly {
  const before = evaluate(fieldsArtificerProject());
  const gap = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
    kind: 'gap',
    occurrence: fieldsRoom,
    index: 2,
  })!;
  const pickUp = gap.items
    .filter(
      (item) =>
        item.kind === 'pickup' && roomActionKey(item.reference) === roomActionKey(fieldsAshes),
    )
    .flatMap((item) => item.verbs)
    .find((verb) => verb.verb === 'collect')!;
  return commit(before, pickUp.commands!);
}

const ashesRole = createAcquisitionRoleAddress(
  createLocalRewardAddress(
    createBiomeAddress('Underworld', 'H'),
    fieldsRoom.occurrenceId,
    'optionalRewards',
    'optional2',
  ),
  'self',
);

/** The Artificer replacement's pickup row in the Fields room, placed at the frontier. */
function placeReplacement(assembly: ProjectEvaluationAssembly) {
  const live = liveRoomForProjectEvaluationAssembly(catalog, assembly, fieldsRoom)!;
  const pickup = live.gaps[live.frontier]!.items.find(
    (item): item is LivePickup =>
      item.kind === 'pickup' &&
      item.reference.kind === 'interactAcquisitionEntry' &&
      parseArtificerReplacementEntryKey(item.reference.entryKey) !== undefined,
  )!;
  const verb = pickup.verbs.find((candidate) => candidate.verb === 'collect')!;
  return { reference: pickup.reference, placed: commit(assembly, verb.commands!) };
}

describe('replacing a row’s verb in place', () => {
  it('swaps collect, goldify and transform on the same row, keeping its place', () => {
    const before = fieldsWithAshes();
    const order = keys(before.project, fieldsRoom);
    const verbs = rowVerbs(before, fieldsRoom, fieldsAshes);
    expect(verbs.map((verb) => [verb.verb, verb.standing ?? false])).toEqual([
      ['collect', true],
      ['goldify', false],
      ['transform', false],
    ]);
    const goldify = verbNamed(verbs, 'goldify');
    expect(goldify.commands).toEqual([
      {
        kind: 'ReplaceAcquisitionDisposition',
        acquisition: ashesRole,
        value: { kind: 'timePiece' },
      },
    ]);
    // One edit: the row keeps its place, nothing is announced, and the plan before is intact.
    const goldified = settleEdit(before, goldify.commands!);
    expect(keys(goldified.assembly.project, fieldsRoom)).toEqual(order);
    expect(goldified.removedStaleActions).toBeUndefined();
    expect(keys(before.project, fieldsRoom)).toEqual(order);
    // Back the same way: the goldified row offers taking it as is.
    const back = rowVerbs(goldified.assembly, fieldsRoom, fieldsAshes);
    expect(back.map((verb) => [verb.verb, verb.standing ?? false])).toEqual([
      ['collect', false],
      ['goldify', true],
      ['transform', false],
    ]);
    const asIs = commit(goldified.assembly, verbNamed(back, 'collect').commands!);
    expect(asIs.project).toEqual(before.project);
  });

  it('transforms a standing row into X, then into Y, and back to taking it as is', () => {
    const before = fieldsWithAshes();
    const order = keys(before.project, fieldsRoom);
    const transform = verbNamed(rowVerbs(before, fieldsRoom, fieldsAshes), 'transform');
    const x = artificerPicks(transform).find((pick) => pick.offer.rewardType === 'MaxHealthDrop')!;
    expect(x.supported).toBe(true);
    expect(x.commands.map((command) => command.kind)).toEqual([
      'ReplaceAcquisitionDisposition',
      'ReplaceAcquisitionEntryOffer',
    ]);
    const transformed = settleEdit(before, x.commands);
    expect(keys(transformed.assembly.project, fieldsRoom)).toEqual(order);
    expect(transformed.removedStaleActions).toBeUndefined();
    const { reference: replacement, placed } = placeReplacement(transformed.assembly);
    expect(keys(placed.project, fieldsRoom)).toContain(roomActionKey(replacement));

    // The standing transform names its reward as current; another replaces it in place.
    const standing = verbNamed(rowVerbs(placed, fieldsRoom, fieldsAshes), 'transform');
    expect(standing.standing).toBe(true);
    const picks = artificerPicks(standing);
    expect(picks.filter((pick) => pick.current === true).map((pick) => pick.offer)).toEqual([
      x.offer,
    ]);
    expect(picks.find((pick) => pick.current === true)!.commands).toEqual([]);
    const y = picks.find((pick) => pick.offer.rewardType === 'RoomMoneyDrop')!;
    expect(y.supported).toBe(true);
    expect(y.commands.map((command) => command.kind)).toEqual(['ReplaceAcquisitionEntryOffer']);
    // The replaced item's pickup goes, silently in its own room; the new item lies live.
    const swapped = settleEdit(placed, y.commands);
    expect(keys(swapped.assembly.project, fieldsRoom)).toEqual(order);
    expect(swapped.removedStaleActions).toBeUndefined();
    const live = liveRoomForProjectEvaluationAssembly(catalog, swapped.assembly, fieldsRoom)!;
    expect(
      live.gaps[live.frontier]!.items.some(
        (item) =>
          item.kind === 'pickup' && roomActionKey(item.reference) === roomActionKey(replacement),
      ),
    ).toBe(true);

    // Taking it as is instead: the replacement goes with the conversion, its pickup and entry
    // both, so the plan is the one before the transform.
    const replacementEntry = (document: ProjectDocument) =>
      Object.values(roomOf(document, fieldsRoom).acquisitionSites ?? {}).flatMap((site) =>
        Object.entries(site.pickupEntries ?? {}).flatMap(([entryKey, entry]) =>
          parseArtificerReplacementEntryKey(entryKey) === undefined ? [] : [entry?.offer ?? null],
        ),
      );
    expect(replacementEntry(swapped.assembly.project)).toEqual([y.offer]);
    const collected = settleEdit(
      swapped.assembly,
      verbNamed(rowVerbs(swapped.assembly, fieldsRoom, fieldsAshes), 'collect').commands!,
    );
    expect(collected.removedStaleActions).toBeUndefined();
    expect(collected.assembly.project).toEqual(before.project);

    // Transform, goldify, transform again: goldifying ends the conversion, so the replacement
    // goes; transforming again asks its reward anew, with no pick kept.
    const goldified = settleEdit(
      placed,
      verbNamed(rowVerbs(placed, fieldsRoom, fieldsAshes), 'goldify').commands!,
    );
    expect(keys(goldified.assembly.project, fieldsRoom)).toEqual(order);
    expect(goldified.removedStaleActions).toBeUndefined();
    expect(replacementEntry(goldified.assembly.project)).toEqual([]);
    const again = artificerPicks(
      verbNamed(rowVerbs(goldified.assembly, fieldsRoom, fieldsAshes), 'transform'),
    );
    expect(again.some((pick) => pick.current === true)).toBe(false);
    const xAgain = again.find((pick) => pick.offer.rewardType === x.offer.rewardType)!;
    expect(xAgain.commands.map((command) => command.kind)).toEqual([
      'ReplaceAcquisitionDisposition',
      'ReplaceAcquisitionEntryOffer',
    ]);
    const retransformed = commit(goldified.assembly, xAgain.commands);
    expect(keys(retransformed.project, fieldsRoom)).toEqual(order);
    expect(replacementEntry(retransformed.project)).toEqual([x.offer]);
    expect(keys(retransformed.project, fieldsRoom)).not.toContain(roomActionKey(replacement));
  });

  it('starves a later goldify of its charge, which comes back when the earlier one does', () => {
    // Epic Time Piece holds four charges, spent on four later rewards; goldifying an earlier
    // one leaves the last standing goldify without a charge.
    const fBiome = createBiomeAddress('Underworld', 'F');
    const room = (id: string) => createOccurrenceAddress(fBiome, createOccurrenceId(id));
    let current = evaluate(
      throughBiome(
        applyProjectCommand(loadUnderworldFGCheckpoint(), catalog, {
          kind: 'ReplaceStartingKeepsake',
          selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
          keepsakeKey: 'GoldifyKeepsake',
        }),
        'F',
      ),
    );
    // Each room's reward row: a boon's is its source role, anything else's its own.
    const reward = (assembly: ProjectEvaluationAssembly, at: OccurrenceAddress) =>
      roomOrder(assembly.project, at)[0]!;
    for (const id of ['golden-f-b8-e1', 'golden-f-b7-e1', 'golden-f-b6-e1', 'golden-f-b5-e1'])
      current = commit(
        current,
        verbNamed(rowVerbs(current, room(id), reward(current, room(id))), 'goldify').commands!,
      );
    const unavailable = (assembly: ProjectEvaluationAssembly) =>
      assembly.evaluation.findings.filter(
        (finding) => finding.code === 'timePieceConversionUnavailable',
      );
    expect(unavailable(current)).toEqual([]);
    const a = room('golden-f-b4-e1');
    const order = keys(current.project, a);
    const starved = settleEdit(
      current,
      verbNamed(rowVerbs(current, a, reward(current, a)), 'goldify').commands!,
    );
    expect(keys(starved.assembly.project, a)).toEqual(order);
    const [finding] = unavailable(starved.assembly);
    expect(unavailable(starved.assembly)).toHaveLength(1);
    // The starved row is kept, still goldified, with its finding.
    const b = room('golden-f-b8-e1');
    expect(semanticAddressKey(finding!.origin)).toBe(
      semanticAddressKey(
        createAcquisitionRoleAddress(createIncomingRewardAddress(fBiome, b.occurrenceId), 'self'),
      ),
    );
    expect(keys(starved.assembly.project, b)).toEqual(keys(current.project, b));
    expect(starved.removedStaleActions).toBeUndefined();
    // Taking A as is again gives the charge back.
    const restored = commit(
      starved.assembly,
      verbNamed(rowVerbs(starved.assembly, a, reward(starved.assembly, a)), 'collect').commands!,
    );
    expect(keys(restored.project, a)).toEqual(order);
    expect(unavailable(restored)).toEqual([]);
    expect(restored.project).toEqual(current.project);
  });

  it('adds and clears Sea Star’s copy on a standing row in place', () => {
    const before = evaluate(withSeaStar(loadSurfaceNCheckpoint()));
    const order = keys(before.project, seaStarRoom);
    const role = createAcquisitionRoleAddress(
      createIncomingRewardAddress(createBiomeAddress('Surface', 'N'), seaStarRoom.occurrenceId),
      'self',
    );
    const asIs = verbNamed(rowVerbs(before, seaStarRoom, roomReward), 'collect');
    expect(asIs.standing).toBe(true);
    const [plain, copied] = seaStarPicks(asIs);
    expect(plain).toMatchObject({ procced: false, current: true, commands: [] });
    expect(copied).toMatchObject({
      procced: true,
      commands: [{ kind: 'ReplaceSeaStarResult', acquisition: role, procced: true }],
    });
    const proc = settleEdit(before, copied!.commands);
    expect(keys(proc.assembly.project, seaStarRoom)).toEqual(order);
    // The copy lies live; placing it adds its row.
    const live = liveRoomForProjectEvaluationAssembly(catalog, proc.assembly, seaStarRoom)!;
    const copy = live.gaps[live.frontier]!.items.find(
      (item): item is LivePickup =>
        item.kind === 'pickup' &&
        item.reference.kind === 'interactAcquisitionEntry' &&
        item.reference.siteKey === seaStarDuplicateSiteKey(role),
    )!;
    const withCopy = commit(
      proc.assembly,
      copy.verbs.find((verb) => verb.verb === 'collect')!.commands!,
    );
    expect(keys(withCopy.project, seaStarRoom)).toContain(roomActionKey(copy.reference));

    // Clearing it takes the copy's row and entry, silently.
    const again = seaStarPicks(verbNamed(rowVerbs(withCopy, seaStarRoom, roomReward), 'collect'));
    expect(again[1]).toMatchObject({ procced: true, current: true, commands: [] });
    const cleared = settleEdit(withCopy, again[0]!.commands);
    expect(again[0]!.commands).toEqual([
      { kind: 'ReplaceSeaStarResult', acquisition: role, procced: false },
    ]);
    expect(keys(cleared.assembly.project, seaStarRoom)).toEqual(order);
    expect(cleared.removedStaleActions).toBeUndefined();
    expect(cleared.assembly.project).toEqual(before.project);
  });

  it('keeps an observed copy with its source while it converts, its row gone', () => {
    // Check A: goldify, then back to taking it as is. The copy's row goes with the conversion
    // and stays gone; its entry stays with the source, so the copy lies live again.
    const incoming = createIncomingRewardAddress(
      createBiomeAddress('Surface', 'N'),
      seaStarRoom.occurrenceId,
    );
    const role = createAcquisitionRoleAddress(incoming, 'self');
    const copyRow = {
      kind: 'interactAcquisitionEntry',
      siteKey: seaStarDuplicateSiteKey(role),
      entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
    } as const;
    // Bones, which Sea Star copies and the Time Piece converts, taken in the row's place.
    const swapped = evaluate(
      applyProjectCommand(withSeaStar(loadSurfaceNCheckpoint()), catalog, {
        kind: 'ReplaceIncomingReward',
        reward: incoming,
        value: { rewardType: 'MetaCurrencyDrop' },
      }),
    );
    const [plain] = seaStarPicks(verbNamed(rowVerbs(swapped, seaStarRoom, roomReward), 'collect'));
    const bones = commit(swapped, plain!.commands).project;
    const project = applyProjectCommand(
      applyProjectCommand(bones, catalog, {
        kind: 'ReplaceSeaStarResult',
        acquisition: role,
        procced: true,
      }),
      catalog,
      {
        kind: 'InsertRoomAction',
        action: actionOf(seaStarRoom, copyRow),
        reference: copyRow,
        index: roomOrder(withSeaStar(loadSurfaceNCheckpoint()), seaStarRoom).length,
      },
    );
    const before = evaluate(project);
    expect(keys(before.project, seaStarRoom)).toContain(roomActionKey(copyRow));
    const entry = (document: ProjectDocument) =>
      roomOf(document, seaStarRoom).acquisitionSites?.[seaStarDuplicateSiteKey(role)]
        ?.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY];

    const goldified = settleEdit(before, [
      { kind: 'ReplaceAcquisitionDisposition', acquisition: role, value: { kind: 'timePiece' } },
    ]);
    expect(keys(goldified.assembly.project, seaStarRoom)).not.toContain(roomActionKey(copyRow));
    expect(goldified.removedStaleActions).toBeUndefined();
    expect(entry(goldified.assembly.project)).toEqual(entry(before.project));

    // Taken as is again, the copy is still observed: its pick is the one with no Sea Star command.
    const verbs = rowVerbs(goldified.assembly, seaStarRoom, roomReward);
    const picks = seaStarPicks(verbNamed(verbs, 'collect'));
    expect(picks.map((pick) => pick.commands.map((command) => command.kind))).toEqual([
      ['ReplaceAcquisitionDisposition', 'ReplaceSeaStarResult'],
      ['ReplaceAcquisitionDisposition'],
    ]);
    const restored = commit(goldified.assembly, picks[1]!.commands);
    expect(keys(restored.project, seaStarRoom)).not.toContain(roomActionKey(copyRow));
    expect(entry(restored.project)).toEqual(entry(before.project));
    const live = liveRoomForProjectEvaluationAssembly(catalog, restored, seaStarRoom)!;
    expect(
      live.gaps[live.frontier]!.items.some(
        (item) =>
          item.kind === 'pickup' && roomActionKey(item.reference) === roomActionKey(copyRow),
      ),
    ).toBe(true);
  });

  it('offers a row on a replaced item the item its place holds now, taking the row’s place', () => {
    const before = evaluate(withSeaStar(loadSurfaceNCheckpoint()));
    const order = keys(before.project, seaStarRoom);
    // Swapped without settlement, as a plan saved with it holds it.
    const replaced = evaluate(
      applyProjectCommand(before.project, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(
          createBiomeAddress('Surface', 'N'),
          seaStarRoom.occurrenceId,
        ),
        value: { rewardType: 'RoomMoneyDrop' },
      }),
    );
    const verbs = rowVerbs(replaced, seaStarRoom, roomReward);
    expect(verbs.some((verb) => verb.standing === true)).toBe(false);
    // The item now there is a plain pickup Sea Star can copy: taking it is settled with that pick.
    const take = verbNamed(verbs, 'collect');
    expect(take.commands).toBeUndefined();
    const [plain] = seaStarPicks(take);
    expect(plain!.commands.map((command) => command.kind)).toEqual(['InsertRoomAction']);
    const placed = commit(replaced, plain!.commands);
    expect(keys(placed.project, seaStarRoom)).toEqual(order);
    const row = roomOrder(placed.project, seaStarRoom)[order.indexOf(roomActionKey(roomReward))];
    expect(row).toMatchObject(roomReward);
    expect(row && 'content' in row ? row.content : undefined).toContain('RoomMoneyDrop');
  });
});
