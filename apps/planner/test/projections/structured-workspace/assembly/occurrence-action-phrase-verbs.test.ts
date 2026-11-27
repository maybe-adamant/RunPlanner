import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  type OccurrenceId,
} from '@run-planner/engine/authored-project';
import {
  hubActionPhrasesForProjectEvaluationAssembly,
  roomActionPhrasesForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';

import { actionVerbWord } from '@planner/projections/actionVerbCopy';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';
import { galleryCases } from '@planner-test/support/gallery/cases';
import { buildGalleryProject } from '@planner-test/support/gallery/galleryCase';

// Real planned rooms covering every room action kind the fixtures hold, and a Hub with rerolls.
const caseIds = [
  'live-row-shop',
  'artificer-transform',
  'chaos-time-piece',
  'talk-narcissus',
  'gorgon-athena',
  'eris',
  'challenge-switch',
  'unlock-exit',
  'well-pool-rerolls',
  'pool-sell',
  'shrine-rush-travel-deal',
  'door-reroll',
  'ship-phase-wheel',
  'fields-cages',
  'boss-steady-growth',
  'hub-rerolls',
];

describe('Timeline verbs from the engine action phrases', () => {
  it('says each row and Hub press with the engine verb and names its NPC, switch and door', () => {
    const kinds = new Set<string>();
    const verbs = new Set<string>();
    let hubPresses = 0;
    for (const id of caseIds) {
      const entry = galleryCases.find((candidate) => candidate.id === id);
      if (entry === undefined) throw new Error(`${id} is not a gallery case`);
      const { assembly, workspace } = projectStructuredWorkspaceFixture(buildGalleryProject(entry));
      for (const biome of workspace.route.biomes) {
        const biomeAddress = createBiomeAddress(workspace.route.routeKey, biome.biomeKey);
        for (const node of biome.nodes) {
          if (node.kind === 'hubDecision') {
            const phrases = hubActionPhrasesForProjectEvaluationAssembly(
              catalog,
              assembly,
              node.owner,
            );
            for (const row of node.stays.flatMap((stay) => stay.rows)) {
              if (row.kind !== 'reroll') continue;
              const phrase = phrases?.find(
                (candidate) =>
                  candidate.owner.kind === 'hubReroll' && candidate.owner.rerollId === row.key,
              )?.phrase;
              expect(phrase, `${id} Hub press ${row.key}`).toBeDefined();
              expect(row.verb).toBe(actionVerbWord(phrase!.verb));
              hubPresses += 1;
            }
            continue;
          }
          if (node.kind !== 'occurrenceWorkbench') continue;
          const phrases = roomActionPhrasesForProjectEvaluationAssembly(
            catalog,
            assembly,
            createOccurrenceAddress(biomeAddress, node.room.occurrenceId as OccurrenceId),
          );
          for (const row of node.room.roomActions?.rows ?? []) {
            const phrase = phrases?.rows.get(row.key);
            if (phrase === undefined) continue;
            const where = `${id} ${node.room.occurrenceId} ${row.key}`;
            expect(row.verb, where).toBe(actionVerbWord(phrase.verb));
            expect(row.label.startsWith(`${row.verb} `) || row.label === row.verb, where).toBe(
              true,
            );
            kinds.add(row.reference.kind);
            verbs.add(phrase.verb);
            const subject = phrase.subject;
            if (subject?.kind === 'npc') expect(row.labelParts?.npcKey, where).toBe(subject.npcKey);
            if (subject?.kind === 'object' && subject.switchKind !== undefined)
              expect(row.labelParts?.name, where).toBe(
                catalog.challengeSwitches.kinds.byKey[subject.switchKind]?.label,
              );
            if (subject?.kind === 'door' && 'index' in subject && row.unlockDoorLabel !== undefined)
              expect(row.unlockDoorLabel, where).toBe(`Door ${subject.index}`);
          }
        }
      }
    }
    expect(hubPresses).toBeGreaterThan(0);
    expect([...verbs].sort()).toEqual([
      'buy',
      'choose',
      'collect',
      'goldify',
      'reroll',
      'rush',
      'sell',
      'talkTo',
      'transform',
      'unlock',
      'use',
    ]);
    // Every room action kind is witnessed.
    expect([...kinds].sort()).toEqual([
      'chooseRewardWheel',
      'collectRequiredReward',
      'completeFieldsCage',
      'interactAcquisitionEntry',
      'interactChallengeSwitch',
      'interactEncounter',
      'interactEris',
      'interactGorgon',
      'interactIncomingReward',
      'interactInfernalContractPedestal',
      'interactKeepsakeRack',
      'interactLocalReward',
      'interactShopOffer',
      'interactWheelReward',
      'purchaseHermesShrineOffer',
      'purchaseStygianWellOffer',
      'reroll',
      'rerollPurgingPool',
      'rerollStygianWell',
      'rushHermesShrineOffer',
      'sellPurgingPoolTrait',
      'unlockExit',
      'useFountain',
    ]);
  });
});
