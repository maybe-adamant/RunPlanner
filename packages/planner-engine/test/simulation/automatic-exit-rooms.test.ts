import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  roomActionKey,
  type OccurrenceAddress,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  rerollSurfaceForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import { checkpointRegistry } from '@run-planner/test-fixtures/checkpoints/registry';
import {
  createCompleteFGAnomalyProject,
  goldenGBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import { roomActionDomainForOccurrence } from '../../src/authored-project/room-actions/defaults';
import { liveRoomForProjectEvaluationAssembly } from '../../src/simulation/evaluation/live-room';
import { firstSupportedReroll, withArcana } from '../support/rerolls';

/**
 * An Anomaly and the Contract boss leave through `AnomalyAutoExitDoor`, whose
 * unlock runs `AttemptUseAutoExitDoor` (ObstacleData.lua:257-263,
 * RoomLogic.lua:742): the room is left as its doors open, so nothing usable
 * only once they are open ever is. The Enchantress lets a door be rerolled once
 * it is open, which these rooms never allow.
 */
const checkpoint = (id: string) => checkpointRegistry.find(({ entry }) => entry.id === id)!.load();

const contract = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'G'),
  createOccurrenceId('zagreus-contract-showcase'),
);
const anomaly = createOccurrenceAddress(goldenGBiome, goldenGOccurrenceId(3, 2));
const anomalySource = createOccurrenceAddress(goldenGBiome, goldenGOccurrenceId(2, 1));

const withDoorRerolls = (project: ProjectDocument) =>
  withArcana(project, ['DoorReroll', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade']);

/** Each gap's items with their verbs, in gap order. */
function liveGaps(project: ProjectDocument, room: OccurrenceAddress) {
  const live = liveRoomForProjectEvaluationAssembly(
    catalog,
    simulateProjectAssembly(catalog, project),
    room,
  );
  if (live === undefined) throw new Error(`${room.occurrenceId} is not reached`);
  return {
    frontier: live.frontier,
    progression: live.progression,
    gaps: live.gaps.map((gap) =>
      gap.items.map((item) => [
        item.kind === 'pickup' ? roomActionKey(item.reference) : item.object,
        item.verbs.map((verb) => verb.verb),
      ]),
    ),
  };
}

/**
 * A press of the room's first door it can redraw, appended as its command
 * places it by default, its result unset.
 */
function appendDoorPress(project: ProjectDocument, room: OccurrenceAddress): ProjectDocument {
  const settlement = rerollSurfaceForProjectEvaluationAssembly(
    simulateProjectAssembly(catalog, project),
    { kind: 'doors', occurrence: room },
  );
  const target = settlement?.targets.find(({ unavailable }) => unavailable === undefined)?.target;
  if (target === undefined || target.kind === 'hubSlot')
    throw new Error(`${room.occurrenceId} has no door to press`);
  const order = project.route.biomes
    .find((plan) => plan.biomeKey === room.biomeKey)!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === room.occurrenceId)!
    .roomActions.order;
  return applyProjectCommand(project, catalog, {
    kind: 'InsertReroll',
    occurrence: room,
    target,
    index: order.length,
  });
}

/** The bounds each optional row of the room holds, by action key. */
function optionalBounds(project: ProjectDocument, room: OccurrenceAddress) {
  const host = roomActionDomainForOccurrence(
    project,
    catalog,
    createBiomeAddress(room.routeKey, room.biomeKey),
    room.occurrenceId,
  )!;
  return host.domain.contributions.flatMap((action) =>
    action.participation === 'optional' ? [[roomActionKey(action.reference), action.bounds]] : [],
  );
}

const pressKey = roomActionKey({ kind: 'reroll', rerollId: 'r1' } as RoomActionReference);

describe('rooms left as their doors open', () => {
  it('offers nothing after the Contract boss’s doors open', () => {
    expect(liveGaps(withDoorRerolls(checkpoint('underworld-zagreus-contract')), contract)).toEqual({
      frontier: 1,
      progression: { kind: 'leaveRoom' },
      gaps: [[['["collectRequiredReward"]', ['collect']]], []],
    });
  });

  it('offers nothing after an Anomaly’s doors open', () => {
    expect(liveGaps(withDoorRerolls(createCompleteFGAnomalyProject(true)), anomaly)).toEqual({
      frontier: 1,
      progression: { kind: 'leaveRoom' },
      gaps: [
        [['["interactIncomingReward","roomRewardPickup","self"]', ['collect', 'transform']]],
        [],
      ],
    });
  });

  it('holds a door press placed there to Doors open, past which it stands', () => {
    const pressed = appendDoorPress(withDoorRerolls(createCompleteFGAnomalyProject(true)), anomaly);
    expect(optionalBounds(pressed, anomaly)).toEqual([
      [
        pressKey,
        {
          spawn: { kind: 'roomEntered' },
          enabler: { kind: 'doorsOpened' },
          deadline: { kind: 'doorsOpened' },
        },
      ],
    ]);
    const findings = simulateProjectAssembly(catalog, pressed).evaluation.findings;
    expect(
      findings.map((finding) => [
        finding.code,
        finding.origin.kind === 'roomAction' ? finding.origin.actionKey : undefined,
        finding.evidence,
      ]),
    ).toEqual([
      [
        'roomActionOrderUnavailable',
        pressKey,
        {
          reason: 'pastDeadline',
          deadline: { kind: 'doorsOpened' },
          precedingAction: '["interactIncomingReward","roomRewardPickup","self"]',
        },
      ],
    ]);
  });

  it('keeps an ordinary room’s door press open until the room is left', () => {
    const project = withDoorRerolls(createCompleteFGAnomalyProject(true));
    const live = liveGaps(project, anomalySource);
    expect(live.gaps.at(-1)).toEqual([['doorRerolls', ['reroll']]]);
    const appended = appendDoorPress(project, anomalySource);
    const press = createRoomActionAddress(goldenGBiome, anomalySource.occurrenceId, pressKey);
    const pressed = applyProjectCommand(appended, catalog, {
      kind: 'ReplaceRerollReward',
      action: press,
      reward: firstSupportedReroll(appended, press, 'MetaProgress'),
    });
    expect(optionalBounds(pressed, anomalySource)).toEqual([
      [
        pressKey,
        {
          spawn: { kind: 'roomEntered' },
          enabler: { kind: 'doorsOpened' },
          deadline: { kind: 'leave' },
        },
      ],
    ]);
    // The press settles and redraws the Anomaly's reward, so the walk goes on to the
    // Anomaly and stops at its row on the replaced item.
    expect(
      simulateProjectAssembly(catalog, pressed).evaluation.findings.map((finding) => [
        finding.code,
        finding.origin.kind === 'roomAction' ? finding.origin.occurrenceId : undefined,
      ]),
    ).toEqual([['roomActionItemReplaced', anomaly.occurrenceId]]);
  });
});
