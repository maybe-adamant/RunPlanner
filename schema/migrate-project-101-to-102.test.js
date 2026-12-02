import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const runner = { configFile: false, logLevel: 'silent' };
/** The current plan as far as a schema 101 save holds it: no flips, object anchors or non-Fields entries. */
const heldBy101 = (current) => {
  const copy = JSON.parse(JSON.stringify(current));
  for (const biome of copy.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      for (const object of ['stygianWell', 'purgingPool', 'hermesShrine', 'challengeSwitch'])
        if (occurrence[object] !== undefined) delete occurrence[object].anchorId;
      const entry = occurrence.layout?.entryStartPointId;
      delete occurrence.layout;
      if (occurrence.state?.kind === 'fieldsCombat' && entry !== undefined)
        occurrence.layout = { entryStartPointId: entry };
    }
  return copy;
};

const checkpoint = (id) =>
  JSON.parse(
    readFileSync(
      join(root, `test/fixtures/authored-project/checkpoints/${id}.runplanner.json`),
      'utf8',
    ),
  );

/** Every Fields room's entry, by occurrence: the spatial one at 101, the layout one at 102. */
function entries(document) {
  return Object.fromEntries(
    document.route.biomes.flatMap((biome) =>
      (biome.topology?.occurrences ?? []).flatMap((occurrence) =>
        occurrence.state?.kind === 'fieldsCombat'
          ? [
              [
                occurrence.occurrenceId,
                occurrence.state.spatial.entryStartPointId ??
                  occurrence.layout?.entryStartPointId ??
                  null,
              ],
            ]
          : [],
      ),
    ),
  );
}

describe('schema 101 to 102 migration', () => {
  let step;
  let nextStep;
  let currentStep;
  let finalStep;
  let engine;
  before(async () => {
    ({ module: step } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-101-to-102.js'),
      runner,
    ));
    ({ module: nextStep } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-102-to-103.js'),
      runner,
    ));
    ({ module: currentStep } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-103-to-104.js'),
      runner,
    ));
    ({ module: finalStep } = await runnerImport(
      join(root, 'apps/planner/src/persistence/project-104-to-105.js'),
      runner,
    ));
    ({ module: engine } = await runnerImport(
      fileURLToPath(new URL('./test-support/strict-decode.js', import.meta.url)),
      runner,
    ));
  });
  // A schema 102 result is read by the current codec past the later transitions' lifts.
  const decode = (document) =>
    engine.parseProjectDocument(
      JSON.stringify(
        document.schemaVersion === 102
          ? finalStep.liftProjectDocument(
              currentStep.liftProjectDocument(nextStep.liftProjectDocument(document)),
            ).document
          : document,
      ),
      engine.catalog,
    );
  const canonical = (document) => engine.encodeProjectDocument(decode(document));
  const at101 = (current, revision = 2) => ({
    ...engine.legacySchema101Body(current),
    schemaVersion: 101,
    schemaRevision: revision,
  });

  it("moves each Fields room's entry point to its layout and changes nothing else", () => {
    const current = checkpoint('nemesis-h-fields');
    const legacy = at101(current);
    const before = entries(legacy);
    assert.ok(Object.values(before).some((entry) => entry !== null));
    assert.throws(() => decode(legacy));
    const migrated = step.migrateProjectDocument(legacy);
    assert.equal(migrated.schemaVersion, 102);
    assert.equal('schemaRevision' in migrated, false);
    assert.deepEqual(entries(migrated), before);
    assert.equal(canonical(migrated), canonical(heldBy101(current)));
    assert.equal(legacy.schemaVersion, 101);
  });

  it('omits an unset entry instead of writing an empty layout', () => {
    const legacy = at101(checkpoint('nemesis-h-fields'), 0);
    const fields = legacy.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((occurrence) => occurrence.state?.kind === 'fieldsCombat');
    fields.state.spatial.entryStartPointId = null;
    const migrated = step.migrateProjectDocument(legacy, { catalog: engine.catalog });
    const moved = migrated.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((occurrence) => occurrence.occurrenceId === fields.occurrenceId);
    assert.equal('layout' in moved, false);
    assert.equal('entryStartPointId' in moved.state.spatial, false);
    decode(migrated);
  });

  it('gives a plan before 101.2 the bounty site of each phase Heracles fights', () => {
    const withHeracles = (revision) => {
      const legacy = at101(checkpoint('surface-nop'), revision);
      const rooms = new Map(
        legacy.route.biomes
          .flatMap((biome) => biome.topology?.occurrences ?? [])
          .map((occurrence) => [occurrence.occurrenceId, occurrence]),
      );
      rooms.get('surface-o-combat04').encounters.encounterKeyByPhase.Intro = 'HeraclesCombatO';
      rooms.get('surface-p-2-1-p_combat02').encounters.encounterKeyByPhase.Intro =
        'HeraclesCombatP';
      // A Fig Leaf skip fights nothing, so Heracles drops no bounty.
      const skipped = rooms.get('surface-p-3-1-p_combat04').encounters;
      skipped.encounterKeyByPhase.Intro = 'HeraclesCombatP';
      skipped.figLeafSkipByPhase.Intro = true;
      return legacy;
    };
    const sites = (document) =>
      Object.fromEntries(
        document.route.biomes
          .flatMap((biome) => biome.topology?.occurrences ?? [])
          .flatMap((occurrence) =>
            Object.keys(occurrence.acquisitionSites ?? {})
              .filter((key) => key.startsWith('heraclesBounty:'))
              .map((key) => [occurrence.occurrenceId, key]),
          ),
      );
    for (const revision of [0, 1]) {
      const migrated = step.migrateProjectDocument(withHeracles(revision), {
        catalog: engine.catalog,
      });
      assert.deepEqual(sites(migrated), {
        'surface-o-combat04': 'heraclesBounty:Intro',
        'surface-p-2-1-p_combat02': 'heraclesBounty:Intro',
      });
      decode(migrated);
      assert.throws(
        () => step.migrateProjectDocument(withHeracles(revision)),
        /needs the catalog for a plan before 101\.2/,
      );
    }
    // A 101.2 plan already stores every bounty site it owns.
    assert.deepEqual(
      sites(step.migrateProjectDocument(withHeracles(2), { catalog: engine.catalog })),
      {},
    );
  });

  it('rejects another schema, a later revision or another catalog', () => {
    const legacy = at101(checkpoint('nemesis-h-fields'));
    assert.throws(
      () => step.migrateProjectDocument({ ...legacy, schemaVersion: 100 }),
      /expects schema 101/,
    );
    assert.throws(
      () => step.migrateProjectDocument({ ...legacy, schemaRevision: 3 }),
      /schema 101\.3 is newer than schema 101's final revision 2/,
    );
    assert.throws(
      () => step.migrateProjectDocument({ ...legacy, catalogVersion: 'other' }),
      /expects catalog/,
    );
  });
});
