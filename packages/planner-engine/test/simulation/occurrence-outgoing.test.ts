import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  resolveRoutePosition,
} from '@run-planner/engine/authored-project';
import {
  evaluateBiomeCompleteness,
  evaluateOccurrenceOutgoingStatus,
} from '@run-planner/engine/simulation';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';

const project = createCompleteFGProject();
const gBiome = createBiomeAddress(project.route.routeKey, 'G');
const plan = project.route.biomes.find((biome) => biome.biomeKey === 'G')!;
const completeness = evaluateBiomeCompleteness(catalog, gBiome, plan);

function outgoing(occurrenceId: string) {
  return evaluateOccurrenceOutgoingStatus({
    biome: gBiome,
    catalog,
    completeness,
    findings: completeness.findings,
    occurrenceId: createOccurrenceId(occurrenceId),
    plan,
    routePosition: resolveRoutePosition(catalog, project.route, 'G'),
  });
}

describe('occurrence outgoing status', () => {
  it('publishes each fixed link as the linked door leaving its source', () => {
    expect(outgoing('golden-g-preboss-shop')).toEqual({
      kind: 'linkedDoor',
      owner: createOccurrenceAddress(gBiome, createOccurrenceId('golden-g-preboss-shop')),
      door: {
        sourceOccurrenceId: 'golden-g-preboss-shop',
        targetOccurrenceId: 'golden-g-preboss-shop:boss',
        rewardStoreKey: 'RunProgress',
      },
    });
    expect(outgoing('golden-g-preboss-shop:boss')).toEqual({
      kind: 'linkedDoor',
      owner: createOccurrenceAddress(gBiome, createOccurrenceId('golden-g-preboss-shop:boss')),
      door: {
        sourceOccurrenceId: 'golden-g-preboss-shop:boss',
        targetOccurrenceId: 'golden-g-preboss-shop:postboss',
      },
    });
  });

  it('leaves the biome from the room the chain ends at', () => {
    expect(outgoing('golden-g-preboss-shop:postboss')).toEqual({
      kind: 'fixedRoom',
      owner: createOccurrenceAddress(gBiome, createOccurrenceId('golden-g-preboss-shop:postboss')),
      target: { kind: 'nextBiomeIntro', biomeKey: 'H', startRoomGameName: 'H_Intro' },
    });
  });
});
