import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createTraitOfferAddress,
  HERACLES_BOUNTY_ENTRY_KEY,
  heraclesBountySiteKey,
  roomActionKey,
  selectedPickupProducers,
  semanticAddressKey,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  goldLedgerForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  nextRequiredPlacement,
  simulateProjectAssembly,
  spawnedLootForProjectEvaluationAssembly,
  type GoldRoomSpending,
} from '@run-planner/engine/simulation';
import {
  loadSurfaceNCheckpoint,
  loadSurfaceNQuickBuckCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/surface';
import {
  loadSurfaceNOPQProject,
  nBiome,
  nOccurrenceId,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceId,
} from '@run-planner/test-fixtures/surface';
import {
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  editTestRoomActionOrder,
  procTestSeaStar,
  replaceTestPlacedItem,
  supportedTraitOffer,
  withItemContents,
} from '@run-planner/test-fixtures/shared';
import {
  assembleExecutionProduct,
  compileExecutionPlan,
  decodeExecutionPlan,
  encodeExecutionPlan,
} from '../../src/execution-plan';
import { settlePickupAcquisitionSite } from '../../src/simulation/rewards/acquisition/site-settlement';
import { createUnresolvedAcquisitionRewardState } from '../../src/authored-project/traits/state';
import { factsWithHistory } from '@run-planner/engine/reward-kernel';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import { canonicalRoom } from '../support/live-room';
import { baseFacts } from './shop-trait-purchase-support';
import { placedPickupProperties } from '../../src/authored-project/acquisition/pickup-properties';

const combat05 = nOccurrenceId('combat05');
const room = createOccurrenceAddress(nBiome, combat05);
const phase = createEncounterPhaseAddress(
  nBiome,
  { kind: 'occurrence', occurrenceId: combat05 },
  'Encounter',
);
const bountySite = createAcquisitionSiteAddress(room, heraclesBountySiteKey('Encounter'));
const bountySource = createAcquisitionRoleAddress(
  createAcquisitionEntryAddress(bountySite, HERACLES_BOUNTY_ENTRY_KEY),
  'self',
);
const bountyRow: RoomActionReference = Object.freeze({
  kind: 'interactAcquisitionEntry',
  siteKey: heraclesBountySiteKey('Encounter'),
  entryKey: HERACLES_BOUNTY_ENTRY_KEY,
});
const rewardRow: RoomActionReference = Object.freeze({
  kind: 'interactIncomingReward',
  producerPoint: 'roomRewardPickup',
  acquisitionRole: 'self',
});

function withHeracles(project: ProjectDocument): ProjectDocument {
  return authorTestTraitsAndRequiredItems(
    applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'HeraclesCombatN',
    }),
  );
}

/** Replaces one N room's reward trait offer with a supported offer selecting `traitKey`. */
function withTrait(
  project: ProjectDocument,
  occurrenceId: ReturnType<typeof nOccurrenceId>,
  role: string,
  giverKey: string,
  traitKey: string,
): ProjectDocument {
  const trait = createTraitOfferAddress(createIncomingRewardAddress(nBiome, occurrenceId), role);
  const value = supportedTraitOffer(project, trait, giverKey, traitKey);
  if (value === undefined) throw new Error(`no supported ${traitKey} offer`);
  return applyProjectCommand(project, catalog, { kind: 'ReplaceTraitOffer', trait, value });
}

/** Sea Star from the pre-Hub's Poseidon boon; Poseidon also takes the room Aphrodite held. */
function withSeaStar(project: ProjectDocument): ProjectDocument {
  const boon = (occurrenceId: ReturnType<typeof nOccurrenceId>): ProjectCommand => ({
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, occurrenceId),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
  });
  // Each swap is a new item, which the owner picks up again.
  let current = replaceTestPlacedItem(project, boon(nOccurrenceId('prehub')));
  current = replaceTestPlacedItem(current, boon(nOccurrenceId('combat10')));
  return withTrait(current, nOccurrenceId('prehub'), 'source', 'Poseidon', 'DoubleRewardBoon');
}

function spending(project: ProjectDocument): GoldRoomSpending {
  const assembly = simulateProjectAssembly(catalog, project);
  expect(assembly.evaluation.findings).toEqual([]);
  const result = goldLedgerForProjectEvaluationAssembly(catalog, assembly).roomAt(room);
  if (result.availability !== 'available') throw new Error(`room is ${result.reason}`);
  return result.room;
}

const order = (project: ProjectDocument) =>
  project.route.biomes
    .find((biome) => biome.biomeKey === 'N')!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === combat05)!.roomActions
    .order;

const bountyGains = (room: GoldRoomSpending) =>
  room.gains.filter(
    (gain) =>
      gain.owner?.kind === 'acquisitionEntry' &&
      (gain.owner.site.pointKey === bountySite.pointKey ||
        gain.owner.site.pointKey.startsWith('seaStarDuplicate:')),
  );

describe('Heracles’s bounty', () => {
  it('drops one required bounty pickup after his fight, which pays the bounty', () => {
    const project = withHeracles(loadSurfaceNCheckpoint());
    expect(order(project)).toEqual(withItemContents(project, room, [rewardRow, bountyRow]));
    const gold = spending(project);
    const [bounty] = bountyGains(gold);
    expect(bounty).toMatchObject({
      kind: 'moneyPickup',
      amount: { mean: 100, variance: 0 },
      estimate: { basis: 'heraclesBounty', value: 100, range: { min: 0, max: 180 } },
    });
    expect(bounty!.roomAction?.actionKey).toBe(roomActionKey(bountyRow));
    // The bounty belongs to its pickup row, not to his fight.
    expect(gold.fights.map((fight) => fight.breakdown.map((line) => line.source))).toEqual([
      ['enemies'],
    ]);
    expect(gold.fights[0]!.fight).toEqual(phase);
  });

  it('publishes the bounty pickup as an acquisition of its own producer', () => {
    const assembly = simulateProjectAssembly(catalog, withHeracles(loadSurfaceNCheckpoint()));
    expect(assembly.evaluation.route.summary.eligibleForExecutionPlan).toBe(true);
    const plan = compileExecutionPlan({ product: assembleExecutionProduct({ assembly, catalog }) });
    expect(decodeExecutionPlan(JSON.parse(encodeExecutionPlan(plan)))).toEqual(plan);
    const found: string[] = [];
    const visit = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value !== null && typeof value === 'object') {
        const record = value as Record<string, unknown>;
        if (record.kind === 'acquisition' && record.producerLifecycleKey === 'HeraclesBountyPickup')
          found.push((record.reward as { rewardType: string }).rewardType);
        Object.values(record).forEach(visit);
      }
    };
    visit(plan);
    expect(found).toEqual(['RoomMoneyDrop']);
  });

  it('owns its pickup from his phase’s end and leaves with his encounter or a Fig Leaf skip', () => {
    const project = withHeracles(loadSurfaceNCheckpoint());
    const occurrence = project.route.biomes
      .find((biome) => biome.biomeKey === 'N')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === combat05)!;
    const declaration = catalog.rooms.byKey[occurrence.gameName]!;
    const [producer] = selectedPickupProducers(catalog, nBiome, occurrence, declaration, 1).filter(
      (candidate) => candidate.siteKey === bountySite.pointKey,
    );
    expect(producer).toMatchObject({
      producerLifecycleKey: 'HeraclesBountyPickup',
      source: phase,
      pickups: [{ key: HERACLES_BOUNTY_ENTRY_KEY, rewardType: 'RoomMoneyDrop', required: true }],
    });
    expect(producer!.sourceAction).toBeUndefined();
    // A Fig Leaf skip fights nothing, so Heracles drops no bounty.
    const skipped = Object.freeze({
      ...occurrence,
      encounters: Object.freeze({
        ...occurrence.encounters,
        figLeafSkipByPhase: Object.freeze({ Encounter: true }),
      }),
    });
    expect(
      selectedPickupProducers(catalog, nBiome, skipped, declaration, 1).map(
        (candidate) => candidate.siteKey,
      ),
    ).not.toContain(bountySite.pointKey);
    const replaced = applyProjectCommand(project, catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'GeneratedN',
    });
    expect(order(replaced).map(roomActionKey)).not.toContain(roomActionKey(bountyRow));
    const remaining = replaced.route.biomes
      .find((biome) => biome.biomeKey === 'N')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === combat05)!;
    expect(remaining.acquisitionSites?.[bountySite.pointKey]).toBeUndefined();
  });

  it('is due before his own phase ends in a Ship room, so before the next wheel’s choice', () => {
    const shipId = oOccurrenceIds.combat01;
    const ship = createOccurrenceAddress(oBiome, shipId);
    const shipBiome = createBiomeAddress(ship.routeKey, ship.biomeKey);
    const intro = createEncounterPhaseAddress(
      oBiome,
      { kind: 'occurrence', occurrenceId: shipId },
      'Intro',
    );
    const bounty: RoomActionReference = Object.freeze({
      kind: 'interactAcquisitionEntry',
      siteKey: heraclesBountySiteKey('Intro'),
      entryKey: HERACLES_BOUNTY_ENTRY_KEY,
    });
    const choice: RoomActionReference = Object.freeze({
      kind: 'chooseRewardWheel',
      wheelKey: 'wheel1',
    });
    const project = collectTestRequiredItems(
      applyProjectCommand(loadSurfaceNOPQProject(), catalog, {
        kind: 'SelectEncounter',
        phase: intro,
        encounterKey: 'HeraclesCombatO',
      }),
    );
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.findings).toEqual([]);
    const rows = canonicalRoom(assembly, ship)!.roomActionRoster.rows;
    // Heracles waits for the room to be ready before his encounter ends.
    expect(rows.find((row) => row.key === roomActionKey(bounty))?.bounds).toEqual({
      spawn: { kind: 'combatEnded', phaseKey: 'Intro' },
      deadline: { kind: 'encounterEnd', phaseKey: 'Intro' },
    });
    expect(rows.map((row) => row.key).slice(0, 2)).toEqual([
      roomActionKey(bounty),
      roomActionKey(choice),
    ]);
    // Taken after the wheel's choice, it leaves the choice waiting on it.
    const late = editTestRoomActionOrder(project, catalog, ship, (current) => [
      ...current.filter((action) => roomActionKey(action) !== roomActionKey(bounty)),
      ...current.filter((action) => roomActionKey(action) === roomActionKey(bounty)),
    ]);
    expect(simulateProjectAssembly(catalog, late).evaluation.issue?.reasons).toEqual([
      expect.objectContaining({
        code: 'roomActionOrderUnavailable',
        origin: createRoomActionAddress(shipBiome, shipId, roomActionKey(choice)),
        evidence: expect.objectContaining({ requiredAction: roomActionKey(bounty) }),
      }),
    ]);
  });

  /** P_Combat02 with its Intro selected and its reward row removed, so the live room must offer it. */
  const pId = pOccurrenceId('P_Combat02', 2, 1);
  const pRoom = createOccurrenceAddress(pBiome, pId);
  const pPhase = (phaseKey: string) =>
    createEncounterPhaseAddress(pBiome, { kind: 'occurrence', occurrenceId: pId }, phaseKey);
  const pRewardAction = createRoomActionAddress(
    createBiomeAddress(pRoom.routeKey, pRoom.biomeKey),
    pId,
    roomActionKey(rewardRow),
  );
  const withPIntro = (project: ProjectDocument, encounterKey: string): ProjectDocument =>
    applyProjectCommand(
      applyProjectCommand(project, catalog, {
        kind: 'SelectEncounter',
        phase: pPhase('Intro'),
        encounterKey,
      }),
      catalog,
      { kind: 'RemoveRoomAction', action: pRewardAction },
    );
  /** Takes each required item the live room offers until it offers none. */
  const collectP = (project: ProjectDocument) => {
    let assembly = simulateProjectAssembly(catalog, project);
    const placed: string[] = [];
    for (;;) {
      const next = nextRequiredPlacement(catalog, assembly, pRoom, new Set(placed));
      if (!next.reached) throw new Error('P room is not reached');
      if (next.placement === undefined) return { assembly, placed: placed.sort() };
      placed.push(roomActionKey(next.placement.reference));
      project = applyProjectCommand(project, catalog, next.placement.command);
      assembly = simulateProjectAssembly(catalog, project);
    }
  };
  const lootMoments = (assembly: ReturnType<typeof simulateProjectAssembly>) =>
    spawnedLootForProjectEvaluationAssembly(catalog, assembly, pRoom)!.moments.map((moment) => [
      moment.key,
      moment.items.map((item) => item.source.kind),
    ]);

  it('spawns a P room’s reward at his fight’s end when he ends the room’s encounters', () => {
    // HeraclesCombatP blocks the room's later encounters, so his fight is its last and
    // spawns its reward (`BlockMultipleEncounters`, `SpawnRoomReward`).
    const project = withPIntro(loadSurfaceNOPQProject(), 'HeraclesCombatP');
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.findings.map((finding) => [finding.code, finding.origin])).toEqual([
      ['roomActionPlacementRequired', pRewardAction],
    ]);
    // The dormant Combat phase never plays: the walk waits at Doors open, not before it.
    const biome = assembly.evaluation.route.biomes.find((entry) => entry.biomeKey === 'P');
    expect(biome?.coverage.kind === 'prefix' ? biome.coverage.roomStop : undefined).toMatchObject({
      anchor: { kind: 'event', eventKey: 'doorsOpened' },
      placement: true,
    });
    expect(lootMoments(assembly)).toEqual([['encounterEnd:Intro', ['roomReward', 'generated']]]);
    const collected = collectP(project);
    const introBounty = { ...bountyRow, siteKey: heraclesBountySiteKey('Intro') };
    expect(collected.placed).toEqual([roomActionKey(introBounty), roomActionKey(rewardRow)].sort());
    expect(collected.assembly.evaluation.findings).toEqual([]);
  });

  it('keeps a P room’s Combat when his Intro selection is invalid, so its repair reaches that reward', () => {
    // Heracles fights once a run, so after his N fight his P selection is unavailable.
    const nHeracles = collectTestRequiredItems(withHeracles(loadSurfaceNOPQProject()));
    const invalid = simulateProjectAssembly(catalog, withPIntro(nHeracles, 'HeraclesCombatP'));
    expect(invalid.evaluation.findings.map((finding) => [finding.code, finding.origin])).toEqual([
      ['encounterUnavailable', pPhase('Intro')],
    ]);
    // An invalid selection terminates nothing: Combat stays a played phase of the room.
    expect(
      encounterPhaseSequenceStatusForProjectEvaluationAssembly(invalid, pPhase('Combat')),
    ).toMatchObject({ kind: 'active' });
    // The walk stops at the room's Overview, so nothing spawns there yet.
    expect(lootMoments(invalid)).toEqual([]);
    expect(nextRequiredPlacement(catalog, invalid, pRoom, new Set())).toEqual({ reached: true });
    // Repairing the Intro plays both phases: the reward spawns at Combat's end.
    const repaired = withPIntro(nHeracles, 'GeneratedP_PreCombat');
    expect(lootMoments(simulateProjectAssembly(catalog, repaired))).toEqual([
      ['encounterEnd:Combat', ['roomReward']],
    ]);
    const collected = collectP(repaired);
    expect(collected.placed).toEqual([roomActionKey(rewardRow)]);
    expect(collected.assembly.evaluation.findings).toEqual([]);
  });

  it('pays its base unmultiplied, re-multiplied only by a money multiplier taken while it lies', () => {
    const quickBuck = withTrait(
      withHeracles(loadSurfaceNCheckpoint()),
      combat05,
      'self',
      'Hermes',
      'MoneyMultiplierBoon',
    );
    const state = quickBuck.route.biomes
      .find((biome) => biome.biomeKey === 'N')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === combat05)!.state;
    const offer =
      state.kind === 'ephyraCombat' ? state.reward?.traitOffersByAcquisitionRole.self : null;
    if (offer?.kind !== 'traits') throw new Error('combat05 offers no Quick Buck');
    const gold = catalog.traits.byKey.MoneyMultiplierBoon?.gold;
    if (gold?.kind !== 'moneyMultiplier') throw new Error('Quick Buck declares no multiplier');
    const value = gold.byRarity[offer.options[0].rarity as keyof typeof gold.byRarity]!;
    // Taken in the room before the bounty is collected: the bounty is re-multiplied.
    const keys = order(quickBuck).map(roomActionKey);
    expect(keys.indexOf(roomActionKey(rewardRow))).toBeLessThan(
      keys.indexOf(roomActionKey(bountyRow)),
    );
    expect(bountyGains(spending(quickBuck))[0]!.amount!.mean).toBe(Math.round(100 * value));
    // Collected first: the bounty pays its base.
    const collectedFirst = editTestRoomActionOrder(quickBuck, catalog, room, (current) => [
      bountyRow,
      ...current.filter((reference) => roomActionKey(reference) !== roomActionKey(bountyRow)),
    ]);
    expect(bountyGains(spending(collectedFirst))[0]!.amount!.mean).toBe(100);
  });

  it('pays its base when the multiplier was held before his fight', () => {
    // The checkpoint's opening Hermes boon is Quick Buck, held before combat05.
    const held = withHeracles(loadSurfaceNQuickBuckCheckpoint());
    expect(bountyGains(spending(held))[0]!.amount!.mean).toBe(100);
  });

  it('pays again for a Sea Star duplicate', () => {
    const project = withHeracles(withSeaStar(loadSurfaceNCheckpoint()));
    // The proc only observes the copy: it lies live, required by Doors open, until picked up.
    const observed = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition: bountySource,
      procced: true,
    });
    expect(
      simulateProjectAssembly(catalog, observed).evaluation.findings.map((finding) => [
        finding.code,
        finding.evidence,
      ]),
    ).toEqual([['roomActionPlacementRequired', { deadline: 'doorsOpened' }]]);
    const duplicated = procTestSeaStar(project, catalog, room, bountySource);
    const gold = spending(duplicated);
    const paid = bountyGains(gold);
    expect(paid.map((gain) => [gain.kind, gain.amount?.mean])).toEqual([
      ['moneyPickup', 100],
      ['moneyPickup', 100],
    ]);
    // Each pickup row carries its own summary.
    expect(
      gold.rows
        .filter((row) =>
          paid.some((gain) => gain.roomAction?.actionKey === row.roomAction.actionKey),
        )
        .map((row) => [row.mean, row.exact, row.estimates?.map((estimate) => estimate.basis)]),
    ).toEqual([
      [100, true, ['heraclesBounty']],
      [100, true, ['heraclesBounty']],
    ]);
  });

  it('writes the last reward, so Echo’s copy recreates the bounty', () => {
    const occurrence = createOccurrenceAddress(
      createBiomeAddress('Surface', 'N'),
      createOccurrenceId('bounty-last-reward'),
    );
    const site = createAcquisitionSiteAddress(occurrence, heraclesBountySiteKey('Encounter'));
    const settled = settlePickupAcquisitionSite(catalog, initializeTestRewardBranch(), {
      siteOwner: occurrence,
      site,
      entries: Object.freeze({
        [HERACLES_BOUNTY_ENTRY_KEY]: createUnresolvedAcquisitionRewardState(
          catalog,
          { rewardType: 'RoomMoneyDrop' },
          { kind: 'producerLifecycle', key: 'HeraclesBountyPickup' },
          'Surface',
        ),
      }),
      order: Object.freeze([HERACLES_BOUNTY_ENTRY_KEY]),
      requiredEntryKeys: new Set([HERACLES_BOUNTY_ENTRY_KEY]),
      producerLifecycleKey: 'HeraclesBountyPickup',
      entryProperties: () => placedPickupProperties({ kind: 'drop' }),
      presentsMaterializedScreen: false,
      historySequence: 1,
      facts: (state) => factsWithHistory(baseFacts(), state.rewardHistory, new Set()),
    });
    const recreation = settled.branch?.state.rewardHistory.lastRewardRecreation;
    expect(recreation?.offer).toEqual({ rewardType: 'RoomMoneyDrop' });
    // Echo's Reward Reward Reward replays that descriptor as its own pickup.
    expect(
      catalog.rewards.producerLifecycles.byKey.EchoLastReward?.rewardTypes.byKey[
        recreation!.offer.rewardType
      ],
    ).toBeDefined();
    expect(semanticAddressKey(site)).toContain('heraclesBounty');
  });
});
