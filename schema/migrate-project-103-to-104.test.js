import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

describe('schema 103 to 104 migration', () => {
  let step;
  let engine;
  before(async () => {
    ({ module: step } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-103-to-104.js'),
      runner,
    ));
    ({ module: engine } = await runnerImport(
      fileURLToPath(new URL('./test-support/strict-decode.js', import.meta.url)),
      runner,
    ));
  });
  const migrate = (document, saved = { schemaVersion: 103 }) =>
    step.migrateProjectDocument(document, { catalog: engine.catalog, saved });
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
    const lifted = step.liftProjectDocument(saved);
    assert.equal(lifted.outcomes.length, 7 + 1 + 4 + 1);
    assert.throws(() => decode(saved));
    const migrated = migrate(saved);
    assert.equal(migrated.schemaVersion, 104);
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
  });

  it('keeps the bare lift of a plan without timed outcomes that does not decode', () => {
    const undecodable = { ...checkpoint('underworld-fg'), schemaVersion: 103, route: 'x' };
    assert.deepEqual(migrate(undecodable), step.liftProjectDocument(undecodable).document);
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
      step.migrateProjectDocument(saved, { catalog, saved: { schemaVersion: 103 } }),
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
