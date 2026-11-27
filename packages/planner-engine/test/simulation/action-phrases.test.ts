import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { loadSurfaceNProject } from '@run-planner/test-fixtures/surface';
import { createCompleteFGProject, goldenFStartId } from '@run-planner/test-fixtures/underworld';

import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createRouteAddress,
  createRouteStartKeepsakeSelectionAddress,
  createStartingRewardAddress,
} from '../../src/authored-project';
import type { RoomActionReference } from '../../src/authored-project/model';
import {
  hubActionPhrasesForProjectEvaluationAssembly,
  roomActionPhrasesForProjectEvaluationAssembly,
  simulateProjectAssembly,
  type ActionPhrase,
  type ActionSubject,
  type ActionVerb,
} from '../../src/simulation';
import { candidateBiome } from '../../src/simulation/candidates/evaluated-biome';
import { localVisitPhrases } from '../../src/simulation/evaluation/action-phrases';
import { executionFixtures } from '../execution-plan/support/execution-fixtures';
import { withArcana } from '../support/rerolls';

interface PhrasedRow {
  readonly gameName: string;
  readonly kind: RoomActionReference['kind'] | 'exit';
  readonly phrase: ActionPhrase;
}

function fixture(name: string) {
  const found = executionFixtures.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no execution fixture ${name}`);
  const fixtureCatalog = found.catalog?.() ?? catalog;
  const project = found.project();
  return { fixtureCatalog, project, assembly: simulateProjectAssembly(fixtureCatalog, project) };
}

const phrasedByFixture = new Map<string, readonly PhrasedRow[]>();

/** Every phrase the query tells across one fixture plan's rooms. */
function phrasedRows(name: string): readonly PhrasedRow[] {
  const cached = phrasedByFixture.get(name);
  if (cached !== undefined) return cached;
  const { fixtureCatalog, project, assembly } = fixture(name);
  const rows = project.route.biomes.flatMap((biome) =>
    (biome.topology?.occurrences ?? []).flatMap((occurrence) => {
      const phrases = roomActionPhrasesForProjectEvaluationAssembly(
        fixtureCatalog,
        assembly,
        createOccurrenceAddress(
          createBiomeAddress(project.route.routeKey, biome.biomeKey),
          occurrence.occurrenceId,
        ),
      );
      if (phrases === undefined) return [];
      return [
        ...[...phrases.rows].map(([key, phrase]) => ({
          gameName: occurrence.gameName,
          kind: (JSON.parse(key) as [RoomActionReference['kind']])[0],
          phrase,
        })),
        ...(phrases.exit === undefined
          ? []
          : [{ gameName: occurrence.gameName, kind: 'exit' as const, phrase: phrases.exit }]),
      ];
    }),
  );
  phrasedByFixture.set(name, rows);
  return rows;
}

const reward = (rewardType: string, source?: string): ActionSubject =>
  source === undefined ? { kind: 'reward', rewardType } : { kind: 'reward', rewardType, source };

// The inventory's verbs and subject kinds by action kind; goldify and transform replace a take.
const inventory: Readonly<
  Record<PhrasedRow['kind'], readonly [readonly ActionVerb[], ActionSubject['kind']]>
> = {
  collectRequiredReward: [['collect'], 'requiredDrop'],
  completeFieldsCage: [['unlock'], 'reward'],
  interactIncomingReward: [['collect', 'goldify', 'transform'], 'reward'],
  interactLocalReward: [['collect', 'goldify', 'transform'], 'reward'],
  chooseRewardWheel: [['choose'], 'reward'],
  interactWheelReward: [['collect', 'goldify', 'transform'], 'reward'],
  interactShopOffer: [['buy'], 'reward'],
  interactInfernalContractPedestal: [['collect', 'goldify', 'transform'], 'reward'],
  purchaseStygianWellOffer: [['buy'], 'shopItem'],
  purchaseHermesShrineOffer: [['buy'], 'reward'],
  rushHermesShrineOffer: [['rush'], 'reward'],
  sellPurgingPoolTrait: [['sell'], 'trait'],
  interactEncounter: [['talkTo'], 'npc'],
  interactGorgon: [['talkTo'], 'npc'],
  interactAcquisitionEntry: [['collect', 'buy', 'goldify', 'transform'], 'reward'],
  useFountain: [['use'], 'object'],
  interactKeepsakeRack: [['use'], 'object'],
  interactEris: [['talkTo'], 'npc'],
  interactChallengeSwitch: [['use'], 'object'],
  unlockExit: [['unlock'], 'door'],
  reroll: [['reroll'], 'reward'],
  rerollStygianWell: [['reroll'], 'object'],
  rerollPurgingPool: [['reroll'], 'object'],
  exit: [['go'], 'door'],
};

describe('room action phrases', () => {
  it('tells every action of the fixture corpus with its inventory verb and subject', () => {
    const rows = executionFixtures.flatMap((candidate) => phrasedRows(candidate.name));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const [verbs, subjectKind] = inventory[row.kind];
      expect(verbs, row.kind).toContain(row.phrase.verb);
      // A subject is absent only on a row whose room the plan has not set up yet.
      if (row.phrase.subject !== undefined) expect(row.phrase.subject.kind).toBe(subjectKind);
    }
  });

  it('names the reward, its slot, side and quality where the plan takes it', () => {
    expect(phrasedRows('surface-q-shop-correlation')).toContainEqual({
      gameName: 'Q_PreBoss01',
      kind: 'interactShopOffer',
      phrase: {
        verb: 'buy',
        subject: reward('RandomLoot', 'ApolloUpgrade'),
        qualifiers: { slot: 2, quality: 'boosted' },
      },
    });
    // A miniboss room's boon is boosted wherever it is collected, not only bought.
    expect(phrasedRows('fg')).toContainEqual({
      gameName: 'G_MiniBoss02',
      kind: 'interactIncomingReward',
      phrase: {
        verb: 'collect',
        subject: reward('Boon', 'ZeusUpgrade'),
        qualifiers: { quality: 'boosted' },
      },
    });
    const surface = phrasedRows('surface-nopq');
    expect(surface).toContainEqual({
      gameName: 'O_Devotion01',
      kind: 'interactIncomingReward',
      phrase: {
        verb: 'collect',
        subject: reward('Devotion', 'AresUpgrade'),
        qualifiers: { devotionRole: 'chosen' },
      },
    });
    expect(surface).toContainEqual({
      gameName: 'O_Devotion01',
      kind: 'interactIncomingReward',
      phrase: {
        verb: 'collect',
        subject: reward('Devotion', 'HephaestusUpgrade'),
        qualifiers: { devotionRole: 'spurned' },
      },
    });
    const boss = phrasedRows('run-modifiers');
    expect(boss).toContainEqual({
      gameName: 'F_Boss01',
      kind: 'collectRequiredReward',
      phrase: {
        verb: 'collect',
        subject: { kind: 'requiredDrop', dropKey: 'MixerFBossDrop' },
        qualifiers: {},
      },
    });
    expect(boss).toContainEqual({
      gameName: 'F_PostBoss01',
      kind: 'sellPurgingPoolTrait',
      phrase: {
        verb: 'sell',
        subject: { kind: 'trait', traitKey: 'ApolloWeaponBoon' },
        qualifiers: { slot: 1 },
      },
    });
    expect(boss).toContainEqual({
      gameName: 'F_Opening01',
      kind: 'exit',
      phrase: {
        verb: 'go',
        subject: { kind: 'door', index: 1 },
        qualifiers: { rewards: [reward('MetaCurrencyDrop')] },
      },
    });
  });

  it('names what the chosen door shows: its reward, a Trial pair or Fields cages', () => {
    const door = (gameName: string, rows: readonly PhrasedRow[]) =>
      rows.find((row) => row.gameName === gameName && row.kind === 'exit')?.phrase;
    expect(door('O_Combat01', phrasedRows('surface-nopq'))).toEqual({
      verb: 'go',
      subject: { kind: 'door', index: 1 },
      qualifiers: {
        rewards: [reward('Devotion', 'AresUpgrade'), reward('Devotion', 'HephaestusUpgrade')],
      },
    });
    expect(door('H_Combat02', phrasedRows('fresh-file-fghi'))?.qualifiers).toEqual({
      rewards: [reward('RoomMoneyDrop'), reward('Boon', 'PoseidonUpgrade')],
    });
    expect(door('G_Combat02', phrasedRows('fg'))?.qualifiers).toEqual({
      rewards: [reward('Story')],
    });
    // A Clockwork goal door counts down, and a Thessaly door draws its arrow.
    expect(door('I_Combat01', phrasedRows('underworld-fghi'))?.qualifiers).toEqual({});
    expect(door('O_Intro', phrasedRows('surface-nopq'))?.qualifiers).toEqual({});
  });

  it('tells where a made pickup comes from and what the Artificer turns it into', () => {
    expect(phrasedRows('surface-o-sea-star-copy-artificer')).toContainEqual({
      gameName: 'O_Combat07',
      kind: 'interactAcquisitionEntry',
      phrase: {
        verb: 'transform',
        subject: reward('MetaCurrencyBigDrop'),
        qualifiers: { origin: { kind: 'seaStar' }, result: reward('MaxHealthDrop') },
      },
    });
    expect(phrasedRows('fg')).toContainEqual({
      gameName: 'G_Story01',
      kind: 'interactAcquisitionEntry',
      phrase: {
        verb: 'collect',
        subject: reward('StoreRewardRandomStack'),
        qualifiers: { origin: { kind: 'trait', traitKey: 'NarcissusA' } },
      },
    });
    expect(phrasedRows('surface-travel-deal-refill-anvil')).toContainEqual({
      gameName: 'Q_PreBoss01',
      kind: 'interactAcquisitionEntry',
      phrase: {
        verb: 'buy',
        subject: reward('ChaosWeaponUpgrade'),
        qualifiers: { origin: { kind: 'travelDeal' } },
      },
    });
    expect(phrasedRows('surface-shrine-deliveries')).toContainEqual({
      gameName: 'O_Combat07',
      kind: 'purchaseHermesShrineOffer',
      phrase: {
        verb: 'buy',
        subject: reward('ArmorBoost'),
        qualifiers: { origin: { kind: 'travelDeal' } },
      },
    });
  });

  it('names the Onion Forfeit turned the opening Boon into as it is collected or goldified', () => {
    const fBiome = createBiomeAddress('Underworld', 'F');
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress('Underworld'),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    const pickup = (plan: typeof project) => {
      const phrases = roomActionPhrasesForProjectEvaluationAssembly(
        catalog,
        simulateProjectAssembly(catalog, plan),
        createOccurrenceAddress(fBiome, goldenFStartId),
      );
      return [...(phrases?.rows ?? [])].find(
        ([key]) => (JSON.parse(key) as [string])[0] === 'interactIncomingReward',
      )?.[1];
    };
    expect(pickup(project)).toEqual({
      verb: 'collect',
      subject: reward('RoomRewardConsolationPrize'),
      qualifiers: {},
    });

    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(
        createIncomingRewardAddress(fBiome, goldenFStartId),
        'source',
      ),
      value: { kind: 'timePiece' },
    });
    expect(pickup(project)).toEqual({
      verb: 'goldify',
      subject: reward('RoomRewardConsolationPrize'),
      qualifiers: { pickupName: 'RoomRewardConsolationPrize' },
    });
  });

  it('names the NPC, object, door and outcome the player acts on', () => {
    expect(phrasedRows('fg')).toContainEqual({
      gameName: 'G_Story01',
      kind: 'interactEncounter',
      phrase: { verb: 'talkTo', subject: { kind: 'npc', npcKey: 'Narcissus' }, qualifiers: {} },
    });
    expect(phrasedRows('fresh-file-fghi')).toContainEqual({
      gameName: 'G_Intro',
      kind: 'interactEris',
      phrase: { verb: 'talkTo', subject: { kind: 'npc', npcKey: 'Eris' }, qualifiers: {} },
    });
    expect(phrasedRows('underworld-f-switches')).toContainEqual({
      gameName: 'F_Combat06',
      kind: 'interactChallengeSwitch',
      phrase: {
        verb: 'use',
        subject: { kind: 'object', object: 'challengeSwitch', switchKind: 'perfectClear' },
        qualifiers: { outcome: 'hitless' },
      },
    });
    expect(phrasedRows('surface-trait-fences')).toContainEqual({
      gameName: 'O_PostBoss01',
      kind: 'interactKeepsakeRack',
      phrase: {
        verb: 'use',
        subject: { kind: 'object', object: 'keepsakeRack' },
        qualifiers: { keepsakeKey: 'BlockDeathKeepsake' },
      },
    });
    // A door that shows no reward shows its preview art; a Chaos gate shows itself.
    expect(phrasedRows('underworld-fghi')).toContainEqual({
      gameName: 'I_Intro',
      kind: 'exit',
      phrase: {
        verb: 'go',
        subject: { kind: 'door', index: 1, preview: 'countdown5' },
        qualifiers: {},
      },
    });
    expect(phrasedRows('fg-ixion-chaos')).toContainEqual({
      gameName: 'G_Intro',
      kind: 'exit',
      phrase: {
        verb: 'go',
        subject: { kind: 'door', additional: 'chaos', preview: 'chaosGate' },
        qualifiers: {},
      },
    });
    expect(phrasedRows('underworld-g-locked-doors')).toContainEqual({
      gameName: 'G_Combat01',
      kind: 'unlockExit',
      phrase: { verb: 'unlock', subject: { kind: 'door', index: 2 }, qualifiers: {} },
    });
  });

  it('names the reward a door showed before its reroll, and no door choice at the plan end', () => {
    const rows = phrasedRows('underworld-f-cut-end-rerolls');
    expect(rows).toContainEqual({
      gameName: 'F_Combat03',
      kind: 'reroll',
      phrase: {
        verb: 'reroll',
        subject: reward('MaxManaDrop'),
        qualifiers: { place: { kind: 'door', index: 2 }, result: reward('StackUpgrade') },
      },
    });
    expect(rows.filter((row) => row.kind === 'exit').map((row) => row.gameName)).not.toContain(
      'F_Combat03',
    );
  });
});

describe('Hub action phrases', () => {
  it('names nothing a Hub door showed once an earlier press on it is unset', () => {
    const hub = { kind: 'hubDecision', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' } as const;
    const unvisited = applyProjectCommand(
      withArcana(loadSurfaceNProject(), ['DoorReroll']),
      catalog,
      { kind: 'ResetHubVisits', hub },
    );
    const pressed = applyProjectCommand(unvisited, catalog, {
      kind: 'InsertHubReroll',
      hub,
      hubSlotKey: 'combat05',
      reward: { rewardType: 'MaxHealthDrop' },
      index: 0,
    });
    // An unset press before the set one: the set press no longer knows what it saw.
    const unset = applyProjectCommand(pressed, catalog, {
      kind: 'InsertHubReroll',
      hub,
      hubSlotKey: 'combat05',
      index: 0,
    });
    const place = { kind: 'hubSlot', hubSlotKey: 'combat05' } as const;
    expect(
      hubActionPhrasesForProjectEvaluationAssembly(
        catalog,
        simulateProjectAssembly(catalog, unset),
        hub,
      )
        ?.map((each) => each.phrase)
        .filter((phrase) => phrase.verb === 'reroll'),
    ).toEqual([
      { verb: 'reroll', subject: reward('HermesUpgrade'), qualifiers: { place } },
      { verb: 'reroll', qualifiers: { place, result: reward('MaxHealthDrop') } },
    ]);
  });

  it('names the draw a rerolled Hub door shows as it is chosen', () => {
    const hub = { kind: 'hubDecision', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' } as const;
    const pressed = applyProjectCommand(
      withArcana(loadSurfaceNProject(), ['DoorReroll']),
      catalog,
      {
        kind: 'InsertHubReroll',
        hub,
        hubSlotKey: 'combat05',
        reward: { rewardType: 'MaxHealthDrop' },
        index: 0,
      },
    );
    expect(
      hubActionPhrasesForProjectEvaluationAssembly(
        catalog,
        simulateProjectAssembly(catalog, pressed),
        hub,
      )?.find((each) => each.phrase.verb === 'go')?.phrase,
    ).toEqual({
      verb: 'go',
      subject: { kind: 'door', hubSlotKey: 'combat05', roomNumber: 5 },
      qualifiers: { rewards: [reward('MaxHealthDrop')] },
    });
  });

  it('tells the Hub fountain and visits in stay order', () => {
    const { fixtureCatalog, project, assembly } = fixture('surface-n-phial-intermediate-fountain');
    const biome = candidateBiome(assembly.evaluation, project.route.routeKey, 'N')!;
    const decisions =
      'snapshot' in biome ? biome.snapshot.decisions : biome.materializedPrefix.decisions;
    const hub = decisions.find((decision) => decision.kind === 'hub')!;
    // A combat door names its room's number, a miniboss door its mark.
    const choose = (hubSlotKey: string, shown: ActionSubject): ActionPhrase => ({
      verb: 'go',
      subject: {
        kind: 'door',
        hubSlotKey,
        ...(hubSlotKey.startsWith('combat')
          ? { roomNumber: Number(hubSlotKey.slice('combat'.length)) }
          : { miniboss: true as const }),
      },
      qualifiers: { rewards: [shown] },
    });
    expect(
      hubActionPhrasesForProjectEvaluationAssembly(fixtureCatalog, assembly, hub.origin)?.map(
        (each) => each.phrase,
      ),
    ).toEqual([
      choose('combat05', reward('HermesUpgrade')),
      choose('miniBoss01', reward('Boon', 'HephaestusUpgrade')),
      choose('combat02', reward('MaxManaDropBig')),
      {
        verb: 'use',
        subject: { kind: 'object', object: 'fountain' },
        qualifiers: { phialTrait: 'AresSpecialBoon' },
      },
      choose('combat11', reward('Boon', 'AresUpgrade')),
      choose('combat23', reward('Boon', 'ApolloUpgrade')),
      choose('combat09', reward('SpellDrop')),
    ]);
  });

  it('goes to each side room a visit enters, in visit order, from its main room', () => {
    const { fixtureCatalog, project, assembly } = fixture('surface-n');
    const biome = candidateBiome(assembly.evaluation, project.route.routeKey, 'N')!;
    const decisions =
      'snapshot' in biome ? biome.snapshot.decisions : biome.materializedPrefix.decisions;
    const hub = decisions.find((decision) => decision.kind === 'hub')!;
    const visit = hub.visits.find((each) => each.target.hubSlotKey === 'combat05')!;
    // Side doors draw no preview in game, so a side door shows no reward.
    expect(localVisitPhrases(fixtureCatalog, visit).map((each) => each.phrase)).toEqual([
      { verb: 'go', subject: { kind: 'door', localSlotKey: 'sideDoor2' }, qualifiers: {} },
      { verb: 'go', subject: { kind: 'door', localSlotKey: 'sideDoor1' }, qualifiers: {} },
    ]);
  });
});
