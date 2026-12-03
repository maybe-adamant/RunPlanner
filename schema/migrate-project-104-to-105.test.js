import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { migrateProjectDocumentTo } from './migrate-project.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const runner = { configFile: false, logLevel: 'silent' };
const checkpoint = (id) =>
  JSON.parse(
    readFileSync(
      join(root, `test/fixtures/authored-project/checkpoints/${id}.runplanner.json`),
      'utf8',
    ),
  );

const occurrencesOf = (document) =>
  document.route.biomes.flatMap((biome) => biome.topology?.occurrences ?? []);
const occurrenceOf = (document, occurrenceId) =>
  occurrencesOf(document).find((occurrence) => occurrence.occurrenceId === occurrenceId);

/** Whole documents compared apart from the revision stamp a bare lift omits. */
function assertSameDocument(actual, expected) {
  const unstamped = ({ schemaRevision, ...rest }) => {
    void schemaRevision;
    return rest;
  };
  assert.deepEqual(unstamped(actual), unstamped(expected));
}

const growthSource = JSON.stringify([
  'traitOffer',
  'Surface',
  'N',
  JSON.stringify(['incomingReward', 'Surface', 'N', 'surface-n-combat23']),
  'source',
]);
const embryoSource = JSON.stringify(['keepsakeSelection', 'Surface', 'routeStart']);
/** Where each cycle of the scheduled checkpoint's two sources lands, in walk order. */
const growthLandings = [
  'surface-o-combat04',
  'surface-o-combat01',
  'surface-o-preboss:boss',
  'surface-p-3-1-p_combat04',
  'surface-p-8-1-p_combat12',
  'surface-q-first-miniboss-1',
  'surface-q-preboss:boss',
];
const embryoLandings = [
  'surface-n-combat03',
  'surface-o-devotion',
  'surface-p-4-1-p_combat07',
  'surface-q-ordinary',
];

/**
 * The scheduled checkpoint as schema 103 held it: every Steady Growth target
 * on its giving offer and every Embryo blessing in the route-start equip
 * results, keyed by cycle, with `extra` cycles no landing reaches.
 */
function at103(current, { revision = 5, extra = {} } = {}) {
  const document = structuredClone(current);
  const targets = {};
  growthLandings.forEach((occurrenceId, index) => {
    const room = occurrenceOf(document, occurrenceId);
    targets[String(index + 1)] = room.steadyGrowthOutcomes[growthSource];
    delete room.steadyGrowthOutcomes;
  });
  const blessings = {};
  embryoLandings.forEach((occurrenceId, index) => {
    const room = occurrenceOf(document, occurrenceId);
    blessings[String(index + 1)] = room.transcendentEmbryoOutcomes[embryoSource];
    delete room.transcendentEmbryoOutcomes;
  });
  const offer = occurrenceOf(document, 'surface-n-combat23').state.reward
    .traitOffersByAcquisitionRole.source;
  offer.steadyGrowthTargets = { ...targets, ...extra.growth };
  document.route.loadout.keepsakeEquipResults.transcendentEmbryoTransformations = {
    ...blessings,
    ...extra.embryo,
  };
  return { ...document, schemaVersion: 103, schemaRevision: revision };
}

describe('schema 104 to 105 migration of a plan saved before 104', () => {
  let lift103;
  let step;
  let engine;
  before(async () => {
    ({ module: lift103 } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-103-to-104.js'),
      runner,
    ));
    ({ module: step } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-104-to-105.js'),
      runner,
    ));
    ({ module: engine } = await runnerImport(
      fileURLToPath(new URL('./test-support/strict-decode.js', import.meta.url)),
      runner,
    ));
  });
  // A 103 plan reaches 105 through the 103 -> 104 lift; this step does that step's work.
  const migrate = (
    document,
    saved = { schemaVersion: 103, schemaRevision: document.schemaRevision },
  ) =>
    step.migrateProjectDocument(lift103.liftProjectDocument(document), {
      catalog: engine.catalog,
      saved,
    });
  const decode = (document) =>
    engine.parseProjectDocument(JSON.stringify(document), engine.catalog);

  it('moves each cycle that lands to its landing room, and drops one that lands nowhere', () => {
    const current = checkpoint('surface-scheduled-lifecycle');
    const saved = at103(current, {
      extra: {
        growth: { 9: 'ZeusWeaponBoon' },
        embryo: { 6: { blessingKey: 'ChaosElementalBlessing', blessingValues: {} } },
      },
    });
    const lifted = step.liftProjectDocument(lift103.liftProjectDocument(saved));
    assert.equal(lifted.outcomes.length, 7 + 1 + 4 + 1);
    assert.throws(() => decode(saved));
    const migrated = migrate(saved);
    assert.equal(migrated.schemaVersion, 105);
    assertSameDocument(migrated, current);
    assert.doesNotThrow(() => decode(migrated));
    // The offline tool runs the same step.
    assert.deepEqual(migrateProjectDocumentTo(saved), migrated);
  });

  it('keeps a plan with no timed outcome as it was, apart from its version', () => {
    const current = checkpoint('underworld-fg');
    assertSameDocument(migrate({ ...current, schemaVersion: 103, schemaRevision: 5 }), current);
  });

  it('fills reached blanks only in a plan saved before 103.2', () => {
    const current = checkpoint('surface-n-complete-hub-frontier');
    const shop = (document) =>
      Object.values(
        occurrencesOf(document).find((room) => room.state.kind === 'shop')?.state.shop?.offers ??
          {},
      ).map((offer) => offer.optionKey);
    assert.ok(shop(current).includes(null));
    for (const revision of [2, 4, 5])
      assertSameDocument(
        migrate({ ...current, schemaVersion: 103, schemaRevision: revision }),
        current,
      );
    for (const revision of [0, 1]) {
      const filled = migrate({ ...current, schemaVersion: 103, schemaRevision: revision });
      assert.ok(!shop(filled).includes(null));
      assert.doesNotThrow(() => decode(filled));
    }
  });

  it('settles only a plan saved before 103', () => {
    const current = checkpoint('underworld-fg');
    const stalePickup = JSON.stringify({
      kind: 'interactIncomingReward',
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'source',
    });
    const pickups = (document) =>
      occurrenceOf(document, 'golden-g-b1-e1').roomActions.order.map((action) => {
        const { content, ...rest } = action;
        void content;
        return JSON.stringify(rest);
      });
    assert.ok(pickups(current).includes(stalePickup));
    const saved103 = { ...current, schemaVersion: 103, schemaRevision: 5 };
    assert.ok(pickups(migrate(saved103)).includes(stalePickup));
    assert.ok(!pickups(migrate(saved103, { schemaVersion: 102 })).includes(stalePickup));
  });

  it('rejects another schema, a later revision or another catalog', () => {
    const saved = { ...checkpoint('underworld-fg'), schemaVersion: 103 };
    assert.throws(() => migrate({ ...saved, schemaVersion: 102 }), /expects schema 103/);
    assert.throws(
      () => migrate({ ...saved, schemaRevision: 6 }),
      /schema 103\.6 is newer than schema 103's final revision 5/,
    );
    assert.throws(() => migrate({ ...saved, catalogVersion: 'other' }), /expects catalog/);
    const at104 = { ...checkpoint('underworld-fg'), schemaVersion: 104 };
    const lift = (document) =>
      step.migrateProjectDocument(document, {
        catalog: engine.catalog,
        saved: { schemaVersion: 104 },
      });
    assert.throws(() => lift({ ...at104, schemaVersion: 103 }), /expects schema 104/);
    assert.throws(
      () => lift({ ...at104, schemaRevision: 12 }),
      /schema 104\.12 is newer than schema 104's final revision 11/,
    );
    assert.throws(() => lift({ ...at104, catalogVersion: 'other' }), /expects catalog/);
  });

  it('keeps the bare lift of a plan without timed outcomes that does not decode', () => {
    const undecodable = { ...checkpoint('underworld-fg'), schemaVersion: 103, route: 'x' };
    assert.deepEqual(
      migrate(undecodable),
      step.liftProjectDocument(lift103.liftProjectDocument(undecodable)).document,
    );
  });

  it('fails rather than lose the timed outcomes of a plan it cannot place them in', () => {
    const saved = at103(checkpoint('surface-scheduled-lifecycle'));
    assert.throws(
      () => migrate({ ...saved, route: { ...saved.route, routeKey: 'Nowhere' } }),
      /cannot place the plan's timed outcomes/,
    );
    // A catalog the plan decodes against but its evaluation cannot read makes placement throw.
    const catalog = { ...engine.catalog, heroMaxStats: undefined };
    assert.throws(() =>
      step.migrateProjectDocument(lift103.liftProjectDocument(saved), {
        catalog,
        saved: { schemaVersion: 103, schemaRevision: 5 },
      }),
    );
  });

  it('keeps every placed outcome through the upgrade settlement of a plan saved before 103', () => {
    const current = checkpoint('surface-scheduled-lifecycle');
    const held = (document) =>
      occurrencesOf(document).flatMap((room) =>
        ['steadyGrowthOutcomes', 'transcendentEmbryoOutcomes'].flatMap((field) =>
          Object.entries(room[field] ?? {}).map(([source, value]) =>
            JSON.stringify([room.occurrenceId, field, source, value]),
          ),
        ),
      );
    const migrated = migrate(at103(current), { schemaVersion: 102 });
    assert.deepEqual(held(migrated).sort(), held(current).sort());
  });
});

/** The checked-in checkpoints holding a Trial, by id. */
const TRIAL_CHECKPOINTS = Object.freeze([
  'surface-anvil',
  'surface-encounter-showcase',
  'surface-no',
  'surface-no-hermes-shrine-delivery',
  'surface-nop',
  'surface-nopq',
  'surface-ordinary-hex-path',
  'surface-p-steady-growth-shrine-frontier',
  'surface-scheduled-lifecycle',
  'surface-selene-hex-path',
  'surface-shrine-travel-deal',
  'underworld-f-trait-order-checks',
]);

/** Each Trial room of a plan: where it stands and its stored reward. */
function trialsOf(document) {
  return document.route.biomes.flatMap((biome) =>
    (biome.topology?.occurrences ?? []).flatMap((occurrence) =>
      occurrence.state?.reward?.offer?.payload?.kind === 'DevotionPair'
        ? [{ biome, occurrence, reward: occurrence.state.reward }]
        : [],
    ),
  );
}

describe('schema 104 to 105 migration of a Trial', () => {
  let step;
  let engine;
  before(async () => {
    ({ module: step } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-104-to-105.js'),
      runner,
    ));
    ({ module: engine } = await runnerImport(
      fileURLToPath(new URL('./test-support/strict-decode.js', import.meta.url)),
      runner,
    ));
  });
  const migrate = (document) =>
    step.migrateProjectDocument(document, {
      catalog: engine.catalog,
      saved: { schemaVersion: 104, schemaRevision: document.schemaRevision ?? 0 },
    });
  const at104 = (current, revision = 11) => ({
    ...engine.legacySchema104Body(current),
    schemaVersion: 104,
    schemaRevision: revision,
  });
  const pickOf = (document, { biome, occurrence }) =>
    engine.occurrenceTrialPick(
      engine.catalog,
      engine.createBiomeAddress(document.route.routeKey, biome.biomeKey),
      biome.topology,
      occurrence,
    );

  it('lifts every checked-in Trial to its current plan, keeping its pick and outcomes', () => {
    for (const id of TRIAL_CHECKPOINTS) {
      const current = checkpoint(id);
      const saved = at104(current);
      // The schema 104 plan stores its Trial as chosen and spurned gods, which 105 refuses.
      assert.ok(trialsOf(saved).length > 0, id);
      assert.throws(() => engine.parseProjectDocument(JSON.stringify(saved), engine.catalog));
      const migrated = migrate(saved);
      assert.equal(migrated.schemaVersion, 105, id);
      assertSameDocument(migrated, current);
      const project = engine.parseProjectDocument(JSON.stringify(migrated), engine.catalog);
      for (const [index, trial] of trialsOf(saved).entries()) {
        const { chosenSource, spurnedSource } = trial.reward.offer.payload;
        const after = trialsOf(migrated)[index];
        // The pair keeps the order it was played in; the taken god's row takes it on entry.
        assert.deepEqual(after.reward.offer.payload, {
          kind: 'DevotionPair',
          gods: [chosenSource, spurnedSource],
        });
        const order = (trialOf) =>
          trialOf.occurrence.roomActions.order.map((row) => row.acquisitionRole);
        assert.deepEqual(
          order(after),
          order(trial).map((role) =>
            role === 'chosenSource' ? 'lootA' : role === 'spurnedSource' ? 'remainingGod' : role,
          ),
        );
        // Each screen and disposition moves with its pickup; the god never taken holds none.
        const screens = after.reward.traitOffersByAcquisitionRole;
        assert.deepEqual(screens.lootA, trial.reward.traitOffersByAcquisitionRole.chosenSource);
        assert.deepEqual(
          screens.remainingGod,
          trial.reward.traitOffersByAcquisitionRole.spurnedSource,
        );
        assert.equal(screens.lootB, null);
        assert.deepEqual(after.reward.dispositionByAcquisitionRole.lootB, { kind: 'normal' });
        const placed = trial.occurrence.roomActions.order.some(
          (row) => row.acquisitionRole === 'chosenSource',
        );
        const decoded = project.route.biomes
          .find((biome) => biome.biomeKey === after.biome.biomeKey)
          .topology.occurrences.find(
            (occurrence) => occurrence.occurrenceId === after.occurrence.occurrenceId,
          );
        assert.deepEqual(
          pickOf(project, { biome: after.biome, occurrence: decoded }),
          placed
            ? {
                chosen: { acquisitionRole: 'lootA', god: chosenSource },
                spurned: { acquisitionRole: 'remainingGod', god: spurnedSource },
              }
            : undefined,
          id,
        );
      }
    }
  });

  it('names a Trial pair in sorted order in its row content and renames encoded roles', () => {
    const current = checkpoint('surface-no');
    const saved = at104(current);
    const [trial] = trialsOf(saved);
    // A Sea Star duplicate site of the taken god names its role inside the key.
    const seaStarKey = `seaStarDuplicate:${encodeURIComponent(
      JSON.stringify(['incomingReward', 'Surface', 'O', trial.occurrence.occurrenceId]),
    )}:chosenSource`;
    const occurrence = trialsOf(saved)[0].occurrence;
    const withKey = structuredClone(saved);
    trialsOf(withKey)[0].occurrence.acquisitionSites = {
      ...(occurrence.acquisitionSites ?? {}),
      [seaStarKey]: { marker: true },
    };
    // Played the other way round, the 104 plan names Hephaestus first everywhere.
    const swapped = trialsOf(withKey)[0];
    const { chosenSource, spurnedSource } = swapped.reward.offer.payload;
    swapped.reward.offer.payload = {
      kind: 'DevotionPair',
      chosenSource: spurnedSource,
      spurnedSource: chosenSource,
    };
    for (const row of swapped.occurrence.roomActions.order)
      row.content = [...row.content.slice(0, -2), spurnedSource, chosenSource];
    const lifted = step.liftProjectDocument(withKey).document;
    assert.deepEqual(trialsOf(lifted)[0].reward.offer.payload.gods, [spurnedSource, chosenSource]);
    const sites = Object.keys(trialsOf(lifted)[0].occurrence.acquisitionSites);
    assert.ok(sites.some((key) => key.endsWith(':lootA') && key.startsWith('seaStarDuplicate:')));
    assert.ok(!sites.some((key) => key.includes('chosenSource')));
    const content = trialsOf(lifted)[0].occurrence.roomActions.order.map((row) => row.content);
    for (const stamp of content)
      assert.deepEqual(stamp.slice(-2), [chosenSource, spurnedSource].sort());
  });

  // No checked-in or community plan keys a site on the remaining god or holds a pair
  // outside a room's own offer; these inputs add one each to the real surface-no Trial.
  it('renames the remaining god in Sea Star and Artificer sites keyed on it', () => {
    const saved = at104(checkpoint('surface-no'));
    const [trial] = trialsOf(saved);
    const owner = encodeURIComponent(
      JSON.stringify(['incomingReward', 'Surface', 'O', trial.occurrence.occurrenceId]),
    );
    const room = JSON.stringify(['occurrence', 'Surface', 'O', trial.occurrence.occurrenceId]);
    const artificerSite = JSON.stringify([
      'acquisitionSite',
      'Surface',
      'O',
      room,
      `artificerSource:${owner}`,
    ]);
    trial.occurrence.acquisitionSites = {
      [`seaStarDuplicate:${owner}:spurnedSource`]: { pickupEntries: { seaStarDuplicate: null } },
      [artificerSite]: { pickupEntries: { [`artificer:${owner}:spurnedSource`]: null } },
    };
    const lifted = trialsOf(step.liftProjectDocument(saved).document)[0].occurrence;
    assert.deepEqual(lifted.acquisitionSites, {
      [`seaStarDuplicate:${owner}:remainingGod`]: { pickupEntries: { seaStarDuplicate: null } },
      [artificerSite]: { pickupEntries: { [`artificer:${owner}:remainingGod`]: null } },
    });
  });

  it('lifts a pair held by a site entry’s own offer and by a route door', () => {
    const saved = at104(checkpoint('surface-no'));
    const [trial] = trialsOf(saved);
    const { chosenSource, spurnedSource } = trial.reward.offer.payload;
    trial.occurrence.acquisitionSites = {
      copy: {
        pickupEntries: {
          copy: { offer: structuredClone(trial.reward.offer), traitOffersByAcquisitionRole: {} },
        },
      },
    };
    const lifted = trialsOf(step.liftProjectDocument(saved).document)[0].occurrence;
    assert.deepEqual(lifted.acquisitionSites.copy.pickupEntries.copy.offer.payload, {
      kind: 'DevotionPair',
      gods: [chosenSource, spurnedSource],
    });
    // Underworld F's Trial is an ordinary combat room's counted door offer.
    const door = trialsOf(at104(checkpoint('underworld-f-trait-order-checks')))[0];
    assert.equal(door.occurrence.state.kind, 'counted');
    const doorLifted = trialsOf(migrate(at104(checkpoint('underworld-f-trait-order-checks'))))[0];
    assert.deepEqual(doorLifted.reward.offer.payload.gods, [
      door.reward.offer.payload.chosenSource,
      door.reward.offer.payload.spurnedSource,
    ]);
  });

  it('keeps a plan with no Trial as it was, apart from its version', () => {
    const current = checkpoint('underworld-fg');
    assertSameDocument(migrate({ ...current, schemaVersion: 104, schemaRevision: 11 }), current);
  });
});

const CATALOG_ENTRIES = join(root, 'external/RunPlanner-Catalog/entries');

describe('schema 104 to 105 migration of the community catalog’s Trials', () => {
  let engine;
  before(async () => {
    ({ module: engine } = await runnerImport(
      fileURLToPath(new URL('./test-support/strict-decode.js', import.meta.url)),
      runner,
    ));
  });

  it(
    'keeps every Trial’s pick and screens from its saved plan',
    { skip: !existsSync(CATALOG_ENTRIES) },
    () => {
      let trials = 0;
      for (const entry of readdirSync(CATALOG_ENTRIES)) {
        const path = join(CATALOG_ENTRIES, entry, 'plan.runplanner.json');
        if (!existsSync(path)) continue;
        const source = JSON.parse(readFileSync(path, 'utf8'));
        if (trialsOf(source).length === 0) continue;
        const migrated = migrateProjectDocumentTo(source);
        const project = engine.parseProjectDocument(JSON.stringify(migrated), engine.catalog);
        for (const trial of trialsOf(source)) {
          const { chosenSource, spurnedSource } = trial.reward.offer.payload;
          const after = trialsOf(migrated).find(
            (candidate) => candidate.occurrence.occurrenceId === trial.occurrence.occurrenceId,
          );
          assert.deepEqual(after.reward.offer.payload.gods, [chosenSource, spurnedSource], entry);
          const screens = after.reward.traitOffersByAcquisitionRole;
          assert.deepEqual(screens.lootA, trial.reward.traitOffersByAcquisitionRole.chosenSource);
          assert.deepEqual(
            screens.remainingGod,
            trial.reward.traitOffersByAcquisitionRole.spurnedSource,
          );
          const biome = project.route.biomes.find((plan) => plan.biomeKey === after.biome.biomeKey);
          const decoded = biome.topology.occurrences.find(
            (occurrence) => occurrence.occurrenceId === after.occurrence.occurrenceId,
          );
          const pick = engine.occurrenceTrialPick(
            engine.catalog,
            engine.createBiomeAddress(project.route.routeKey, biome.biomeKey),
            biome.topology,
            decoded,
          );
          if (
            trial.occurrence.roomActions.order.some((row) => row.acquisitionRole === 'chosenSource')
          )
            assert.deepEqual(pick, {
              chosen: { acquisitionRole: 'lootA', god: chosenSource },
              spurned: { acquisitionRole: 'remainingGod', god: spurnedSource },
            });
          trials += 1;
        }
      }
      assert.ok(trials > 0);
    },
  );
});
