import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceId,
  createRouteAddress,
  createStartingRewardAddress,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { simulateProject } from '@run-planner/engine/simulation';
import { describe, expect, it } from 'vitest';

import {
  authorLegalTraitOffers,
  collectTestRequiredItems,
  stockTestProject,
} from '@run-planner/test-fixtures/shared';
import {
  createCompleteFGProject,
  createGoldenFGHProject,
} from '@run-planner/test-fixtures/underworld';
import { surfaceNForfeitHubBoardProject } from '@run-planner/test-fixtures/surface';
import { loadSurfacePSteadyGrowthShrineFrontierCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';
import type { WorkspaceNode } from '@planner/projections/structured-workspace';

type Projected = ReturnType<typeof projectStructuredWorkspaceFixture>;

const settled = (project: ProjectDocument) =>
  collectTestRequiredItems(authorLegalTraitOffers(collectTestRequiredItems(project)));

function withForfeit(project: ProjectDocument, routeKey: string): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceFearVowRank',
    route: createRouteAddress(routeKey),
    vowKey: 'BoonSkipShrineUpgrade',
    rank: 1,
  });
}

/** Under Forfeit, a Selene Opening leaves F's first Boon or Hermes reward to an ordinary room. */
function seleneOpening(): ProjectDocument {
  return settled(
    applyProjectCommand(withForfeit(createCompleteFGProject(), 'Underworld'), catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'SpellDrop' },
    }),
  );
}

function batchDoor(projected: Projected, biomeKey: string, occurrenceId: string) {
  const door = requireWorkspaceBiome(projected.workspace, biomeKey)
    .nodes.flatMap((node: WorkspaceNode) =>
      node.kind === 'ordinaryBatch' || node.kind === 'mixedBatch'
        ? node.targets.map((target) => target.door)
        : [],
    )
    .find((candidate) => candidate.room.occurrenceId === occurrenceId);
  if (door === undefined) throw new Error(`no door into ${occurrenceId}`);
  return door;
}

describe("the game's Onion in the workspace", () => {
  it('carries the Onion on the door whose Boon Forfeit would take, its preview and its reward', () => {
    const projected = projectStructuredWorkspaceFixture(seleneOpening());
    const door = batchDoor(projected, 'F', 'golden-f-b2-e1');
    expect(door.preview).toMatchObject({ kind: 'rewards', onion: true });
    expect(door.offerRewardSurface.rewards).toMatchObject([{ onion: true }]);
    // Its sibling draws health, which Forfeit never takes.
    const sibling = batchDoor(projected, 'F', 'golden-f-b2-e2');
    expect(sibling.preview).not.toHaveProperty('onion');
    expect(sibling.offerRewardSurface.rewards[0]).not.toHaveProperty('onion');
  });

  it("marks each door-reward option Forfeit would take in the door's picker", async () => {
    const projected = projectStructuredWorkspaceFixture(seleneOpening());
    const reward = createIncomingRewardAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('golden-f-b2-e2'),
    );
    const interaction = projected.workspace.interactions.rewards.get(semanticAddressKey(reward));
    if (interaction === undefined) throw new Error('the health door has no reward picker');
    const domain = await interaction.load();
    expect(
      domain.types
        .filter((option) => option.onion === true)
        .map((option) => option.key)
        .sort(),
    ).toEqual(['Boon', 'HermesUpgrade']);
    const items = interaction
      .model(domain, 'type', interaction.selected ?? undefined)
      .sections.flatMap((section) => section.items);
    expect(
      items
        .filter((item) => item.onion === true)
        .map((item) => item.value.rewardType)
        .sort(),
    ).toEqual(['Boon', 'HermesUpgrade']);
  });

  it("marks the starting reward's options Forfeit takes as the reward spawns", async () => {
    const projected = projectStructuredWorkspaceFixture(
      settled(withForfeit(createGoldenFGHProject(), 'Underworld')),
    );
    const interaction = projected.workspace.interactions.rewards.get(
      semanticAddressKey(createStartingRewardAddress('Underworld')),
    );
    if (interaction === undefined) throw new Error('the starting reward has no picker');
    const domain = await interaction.load();
    expect(domain.types.length).toBeGreaterThan(2);
    expect(
      domain.types
        .filter((option) => option.onion === true)
        .map((option) => option.key)
        .sort(),
    ).toEqual(['Boon', 'HermesUpgrade']);
    // The opening room's rail card marks the Boon the walk turned into the Onion.
    const rail = requireWorkspaceBiome(projected.workspace, 'F').rail.flatMap((entry) =>
      entry.kind === 'node' && entry.mainReward !== undefined ? [entry.mainReward] : [],
    );
    expect(rail.map((reward) => reward.onion === true)).toEqual([true]);
  });

  it('carries the Onion on the door into the Fields room and on its Boon or Hermes cage', () => {
    const projected = projectStructuredWorkspaceFixture(
      stockTestProject(settled(withForfeit(createGoldenFGHProject(), 'Underworld'))),
    );
    const door = batchDoor(projected, 'H', 'golden-h-combat09');
    expect(door.preview).toMatchObject({ kind: 'rewards', onion: true });
    const onions = door.offerRewardSurface.rewards.flatMap((reward) => {
      const owner = reward.control?.owner.address;
      return reward.onion === true && owner?.kind === 'localReward' ? [owner.slotKey] : [];
    });
    expect(onions).toEqual(['cage1']);
    const rail = requireWorkspaceBiome(projected.workspace, 'H').rail.flatMap((entry) =>
      entry.kind === 'node' && entry.selectedTarget?.roomNumber === '09'
        ? [entry.selectedTarget]
        : [],
    );
    expect(rail.map((target) => target.onionReward)).toEqual([0]);
  });

  it('carries the Onion on the Hub board door Forfeit takes once the Hub is restored', () => {
    const projected = projectStructuredWorkspaceFixture(surfaceNForfeitHubBoardProject());
    const hub = requireWorkspaceBiome(projected.workspace, 'N').nodes.find(
      (node) => node.kind === 'hubDecision',
    );
    if (hub?.kind !== 'hubDecision') throw new Error('N has no Hub');
    const onions = hub.slots.flatMap((slot) =>
      slot.door?.preview?.kind === 'rewards' && slot.door.preview.onion === true
        ? [slot.hubSlotKey]
        : [],
    );
    // The first visit's Hermes is the one Forfeit takes; the restored board shows no other.
    expect(onions).toEqual(['combat05']);
    const combat05 = hub.slots.find((slot) => slot.hubSlotKey === 'combat05');
    expect(combat05?.door?.offerRewardSurface.rewards).toMatchObject([{ onion: true }]);
  });

  it("marks each result Forfeit would take in a Hub board press's picker", async () => {
    // A press before the first visit, whose result is not set yet.
    const project = applyProjectCommand(
      applyProjectCommand(surfaceNForfeitHubBoardProject(), catalog, {
        kind: 'ReplaceHubActionOrder',
        hub: { kind: 'hubDecision', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' },
        actions: [],
      }),
      catalog,
      {
        kind: 'InsertHubReroll',
        hub: { kind: 'hubDecision', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' },
        hubSlotKey: 'combat01',
        index: 0,
      },
    );
    const rerolls = [
      ...projectStructuredWorkspaceFixture(project).workspace.interactions.roomRerolls.values(),
    ].find((candidate) => candidate.owner.kind === 'hubDecision');
    if (rerolls === undefined) throw new Error('the Hub press has no reroll list');
    const domain = await rerolls.rowReward('r1').load();
    expect(
      domain.types
        .filter((option) => option.onion === true)
        .map((option) => option.key)
        .sort(),
    ).toEqual(['Boon', 'HermesUpgrade']);
  });

  it('carries the Onion on the Ship wheel offer Forfeit takes', () => {
    const project = loadSurfacePSteadyGrowthShrineFrontierCheckpoint();
    const o = simulateProject(catalog, project).route?.biomes[1];
    if (o === undefined || !('rewards' in o)) throw new Error('expected an evaluated O');
    const forfeited = o.rewards.frontier!.events.find((event) => event.kind === 'rewardForfeited');
    if (forfeited?.origin.kind !== 'rewardWheelOffer')
      throw new Error('expected an O wheel Forfeit');
    const offer = forfeited.origin;
    const ship = requireWorkspaceBiome(projectStructuredWorkspaceFixture(project).workspace, 'O')
      .nodes.flatMap((node) =>
        node.kind === 'occurrenceWorkbench' &&
        node.room.occurrenceId === offer.occurrenceId &&
        node.room.workbench.kind === 'ship'
          ? [node.room.workbench]
          : [],
      )
      .at(0);
    if (ship?.kind !== 'ship') throw new Error('the Forfeit wheel room is not projected');
    const offers = ship.phases.flatMap((phase) =>
      phase.wheel?.key === offer.wheelKey ? phase.wheel.offers : [],
    );
    expect(
      offers.flatMap((candidate) =>
        candidate.onion === true ? [semanticAddressKey(candidate.control.owner.address)] : [],
      ),
    ).toEqual([semanticAddressKey(offer)]);
  });
});
