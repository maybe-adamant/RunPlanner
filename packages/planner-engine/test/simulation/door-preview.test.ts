import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { loadUnderworldIxionChaosCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { goldenGBiome } from '@run-planner/test-fixtures/underworld';

import {
  createExitDecisionAddress,
  createOccurrenceId,
  type ProjectDocument,
} from '../../src/authored-project';
import type { RoomExit } from '../../src/catalog-schema';
import {
  resolveDoorPreview,
  runStateHidesDoorRewards,
  runStateSnapshotForProjectEvaluationAssembly,
  simulateProjectAssembly,
  type DoorPreview,
  type DoorPreviewInput,
} from '../../src/simulation';

function exitOf(gameName: string, index = 1): RoomExit {
  const exit = catalog.rooms.byKey[gameName]?.exits.find((candidate) => candidate.index === index);
  if (exit === undefined) throw new Error(`${gameName} has no exit ${index}`);
  return exit;
}

function additionalExitOf(gameName: string, kind: 'chaos' | 'zagreusContract') {
  const exit = catalog.rooms.byKey[gameName]?.additionalExits.find(
    (candidate) => candidate.kind === kind,
  );
  if (exit === undefined) throw new Error(`${gameName} has no ${kind} exit`);
  return exit.physicalExit;
}

function preview(
  source: string,
  destination: string,
  options: {
    readonly door?: DoorPreviewInput['door'];
    readonly routeKey?: string;
    readonly clockworkGoalsRemaining?: number;
    readonly rewardsHidden?: boolean;
  } = {},
): DoorPreview {
  return resolveDoorPreview(catalog, {
    routeKey: options.routeKey ?? 'Underworld',
    sourceGameName: source,
    door: options.door ?? exitOf(source),
    destinationGameName: destination,
    ...(options.clockworkGoalsRemaining === undefined
      ? {}
      : { clockworkGoalsRemaining: options.clockworkGoalsRemaining }),
    rewardsHidden: options.rewardsHidden ?? false,
  });
}

const rewards = { kind: 'rewards', hiddenInGame: false };
const standIn = { kind: 'standIn', hiddenInGame: true };

// One witness per step of RewardPresentation.lua CreateDoorRewardPreview (1-174).
describe('door preview precedence', () => {
  it('reveals a reward a hidden side door drew, marked hidden in game (RP:7)', () => {
    const sideDoors = catalog.rooms.byKey.N_Combat02?.localChildren.find(
      (child) => child.kind === 'fixedRoomSlots',
    );
    if (sideDoors?.kind !== 'fixedRoomSlots') throw new Error('N_Combat02 has no side doors');
    expect(
      preview('N_Combat02', 'N_Sub01', {
        routeKey: 'Surface',
        door: { preview: sideDoors.doorPreview },
        rewardsHidden: true,
      }),
    ).toEqual({ kind: 'rewards', hiddenInGame: true });
  });

  it('stands the room in where a hidden door or room hides no drawn reward (RP:7)', () => {
    // The Hub hides doors into it and draws no reward.
    expect(preview('N_PreHub01', 'N_Hub', { routeKey: 'Surface' })).toEqual(standIn);
    // A PostBoss's door into the next biome's Intro.
    expect(preview('F_PostBoss01', 'G_Intro')).toEqual(standIn);
    // The Chaos gate leads to a room whose reward is fixed.
    expect(
      preview('F_Combat01', 'Chaos_01', { door: additionalExitOf('F_Combat01', 'chaos') }),
    ).toEqual(standIn);
    // The Anomaly's exit leads on to a reward its host's door already drew.
    expect(preview('B_Combat01', 'F_Combat02')).toEqual(standIn);
  });

  it('reveals Fields cages as rewards (RP:11)', () => {
    expect(preview('H_Combat01', 'H_Combat02')).toEqual(rewards);
  });

  it("draws a Clockwork goal door's countdown over the Chaos mark (RP:73)", () => {
    expect(
      preview('I_Combat01', 'I_Combat02', { clockworkGoalsRemaining: 3, rewardsHidden: true }),
    ).toEqual({ kind: 'countdown', remaining: 3, hiddenInGame: false });
  });

  it("draws a PostBoss room's arrow over the Chaos mark (RP:76)", () => {
    expect(preview('F_Boss01', 'F_PostBoss01', { rewardsHidden: true })).toEqual({
      kind: 'arrow',
      direction: 'down',
      hiddenInGame: false,
    });
    expect(preview('N_Boss01', 'N_PostBoss01', { routeKey: 'Surface' })).toEqual({
      kind: 'arrow',
      direction: 'ahead',
      hiddenInGame: false,
    });
  });

  it('keeps the real preview under the Enshrouded curse, marked (RP:79)', () => {
    expect(preview('F_Combat01', 'F_Combat02', { rewardsHidden: true })).toEqual({
      kind: 'rewards',
      hiddenInGame: true,
      enshrouded: true,
    });
    expect(
      preview('O_Combat01', 'O_Combat02', { routeKey: 'Surface', rewardsHidden: true }),
    ).toEqual({ kind: 'arrow', direction: 'ahead', hiddenInGame: true, enshrouded: true });
  });

  it("draws a rewardless room's door arrow, else the Story mark (RP:83-89)", () => {
    expect(preview('O_Combat01', 'O_Combat02', { routeKey: 'Surface' })).toEqual({
      kind: 'arrow',
      direction: 'ahead',
      hiddenInGame: false,
    });
    expect(preview('Q_Combat01', 'Q_Combat02', { routeKey: 'Surface' })).toEqual({
      kind: 'arrow',
      direction: 'up',
      hiddenInGame: false,
    });
    // A door without an arrow into a rewardless Ships room.
    expect(preview('O_Boss01', 'O_Combat02', { routeKey: 'Surface' })).toEqual({
      kind: 'story',
      hiddenInGame: false,
    });
  });

  it('shows a Story room, a Shop and any other reward as rewards (RP:89-142)', () => {
    expect(preview('G_Combat01', 'G_Story01')).toEqual(rewards);
    expect(preview('F_Combat01', 'F_Shop01')).toEqual(rewards);
    expect(preview('F_Combat01', 'F_Combat02')).toEqual(rewards);
  });

  it("draws the Q foyer's default arrow over any preview (RP:144)", () => {
    expect(
      preview('Q_Combat10', 'Q_Combat01', { routeKey: 'Surface', rewardsHidden: true }),
    ).toEqual({ kind: 'arrow', direction: 'up', hiddenInGame: false });
    // A reward the arrow covers stays shown, marked hidden in game.
    expect(preview('Q_Combat10', 'Q_MiniBoss02', { routeKey: 'Surface' })).toEqual({
      kind: 'rewards',
      hiddenInGame: true,
    });
  });
});

describe('door rewards hidden at doors open', () => {
  function withEnshroudedChaosBoon(project: ProjectDocument): ProjectDocument {
    const copy = JSON.parse(JSON.stringify(project)) as {
      route: {
        biomes: {
          biomeKey: string;
          topology: {
            occurrences: {
              occurrenceId: string;
              state: {
                reward: {
                  traitOffersByAcquisitionRole: {
                    self: { curseOptions: { curseKey: string; requirementCount: number }[] };
                  };
                };
              };
            }[];
          };
        }[];
      };
    };
    const chaos = copy.route.biomes
      .find((biome) => biome.biomeKey === 'G')
      ?.topology.occurrences.find((room) => room.occurrenceId === 'golden-g-intro:chaos');
    const option = chaos?.state.reward.traitOffersByAcquisitionRole.self.curseOptions[0];
    if (option === undefined) throw new Error('the Chaos room lost its picked curse');
    option.curseKey = 'ChaosHiddenRoomRewardCurse';
    option.requirementCount = 5;
    return copy as unknown as ProjectDocument;
  }

  it('reads the Enshrouded curse from the state the doors opened in', () => {
    const assembly = simulateProjectAssembly(
      catalog,
      withEnshroudedChaosBoon(loadUnderworldIxionChaosCheckpoint()),
    );
    const doorsOpen = (occurrenceId: string) => {
      const state = runStateSnapshotForProjectEvaluationAssembly(
        assembly,
        createExitDecisionAddress(goldenGBiome, {
          kind: 'occurrence',
          occurrenceId: createOccurrenceId(occurrenceId),
        }),
      );
      if (state === undefined) throw new Error(`${occurrenceId}'s doors did not open`);
      return runStateHidesDoorRewards(catalog, state);
    };
    expect(doorsOpen('golden-g-intro')).toBe(false);
    expect(doorsOpen('golden-g-intro:chaos')).toBe(true);
  });
});
