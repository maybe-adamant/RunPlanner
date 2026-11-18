import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { applyProjectCommand, createProjectDocument } from '@run-planner/engine/authored-project';
import { draftProject, type DraftSpec } from '../src';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { DEFAULT_DRAFT_BUDGET } from '../src/generator';
import { latestRunState } from '../src/report';
import { DRAFT_ILLEGAL_ECHO_TRAIT_KEYS } from '../src/basket';
import { draftBasketTraitKeys, draftLoadoutProject } from '../src/spec';
import { startDraftWalk } from './support/draft-walk';
import { draftBasket } from './support/draft-basket';
import {
  underworld,
  surface,
  dream,
  planned,
  echoSelections,
  traitScreenRows,
  deathDefianceDependent,
} from './support/generator-specs';

describe('draftProject', () => {
  it('never fills a trait screen with a row whose offer needs a missing Death Defiance', () => {
    // Unruled, this seed selects Echo's Death Defiance refill and offers Hades' Death Defiance boon.
    const result = draftProject(catalog, underworld.base, underworld.spec, 1);
    if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
    const rows = traitScreenRows(result.project);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((row) => deathDefianceDependent(row.traitKey))).toEqual([]);
  });

  it('still takes a basket trait whose offer needs a missing Death Defiance', () => {
    const spec: DraftSpec = {
      ...surface.spec,
      basketByGiver: draftBasket(['HeraCastBoon', 'DeathDefianceRefillBoon']),
    };
    const result = draftProject(catalog, planned('Surface', 3), spec, 1);
    if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
    expect(result.report.targets).toContainEqual({
      kind: 'basketTrait',
      key: 'DeathDefianceRefillBoon',
      met: true,
    });
    expect(
      traitScreenRows(result.project).filter((row) => deathDefianceDependent(row.traitKey)),
    ).toEqual([{ traitKey: 'DeathDefianceRefillBoon', selected: true }]);
  });

  it('takes the basket Attack and keeps every other Attack out of the run', () => {
    const walk = startDraftWalk(underworld.base, underworld.spec, 2);
    expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
    const equipped = Object.keys(latestRunState(walk.assembly)?.traits.equippedTraits ?? {});
    const attacks = equipped.filter((key) => catalog.traits.byKey[key]?.equipmentSlot === 'Melee');
    expect(attacks).toEqual(['ZeusWeaponBoon']);
  });

  it('never selects an Echo choice that replays or duplicates acquisitions', () => {
    // Walks F then H, ending at Echo's story room; unbanned, this seed takes EchoLastReward.
    const { spec } = dream;
    const base = createProjectDocument(catalog, {
      projectId: 'e',
      routeKey: 'Dream',
      itineraryBiomeKeys: ['F', 'H', 'N', 'I'],
      configuredBiomeCount: 4,
    });
    const echoSpec: DraftSpec = {
      ...spec,
      world: { ...spec.world, storyNpcByBiome: { F: 'Arachne', H: 'Echo' }, fieldNpcsByBiome: {} },
    };
    let assembly = simulateProjectAssembly(
      catalog,
      draftLoadoutProject(catalog, base, echoSpec.loadout),
    );
    for (const biomeIndex of [0, 1]) {
      const walk = startDraftWalk(base, echoSpec, 6, { from: assembly });
      expect(walk.runBiome(biomeIndex, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome)).toBe(true);
      assembly = walk.assembly;
    }
    const echoChoices = echoSelections(assembly.project);
    expect(echoChoices.length).toBeGreaterThan(0);
    for (const traitKey of echoChoices)
      expect(DRAFT_ILLEGAL_ECHO_TRAIT_KEYS.has(traitKey)).toBe(false);
  });

  describe('Hermes reserved for waiting basket traits', () => {
    const { base, spec } = underworld;
    // Success Rate waits on an Artemis trait from G, and Paid Dues waits on Success Rate.
    const waiting: DraftSpec = {
      ...spec,
      world: { ...spec.world, fieldNpcsByBiome: { G: ['Artemis'] } },
      basketByGiver: draftBasket(['CritBonusBoon', 'LuckyBoon', 'TimeStopLastStandBoon']),
    };
    const startWalk = (draft: DraftSpec) => startDraftWalk(base, draft, 1);

    it('reserves Hermes only while every free Hermes room is owed to a waiting trait', () => {
      expect(startWalk(waiting).hermesReserved()).toBe(true);
      expect(
        startWalk({
          ...waiting,
          basketByGiver: draftBasket(['CritBonusBoon', 'LuckyBoon']),
        }).hermesReserved(),
      ).toBe(false);
      expect(
        startWalk({
          ...waiting,
          basketByGiver: draftBasket(['HermesWeaponBoon', 'TimeStopLastStandBoon']),
        }).hermesReserved(),
      ).toBe(false);
    });

    it('drafts Success Rate after its late Artemis prerequisite and Paid Dues after it', () => {
      // Paid Dues needs a Hermes room after Success Rate in G, so the plan runs into H.
      const result = draftProject(catalog, planned('Underworld', 3), waiting, 9);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      const assembly = simulateProjectAssembly(catalog, result.project);
      for (const traitKey of draftBasketTraitKeys(waiting))
        expect(result.report.targets).toContainEqual(
          expect.objectContaining({ kind: 'basketTrait', key: traitKey, met: true }),
        );
      const hermes = catalog.traitGivers.byKey.Hermes!.traitKeys;
      const equipped = Object.keys(latestRunState(assembly)?.traits.equippedTraits ?? {});
      expect(equipped.filter((key) => hermes.includes(key)).sort()).toEqual([
        'LuckyBoon',
        'TimeStopLastStandBoon',
      ]);
    });
  });

  it("holds an NPC trait's prerequisite before meeting the NPC", () => {
    // Ingenious Strike needs a god Attack before Icarus in O; Duo prerequisites crowd the Attack.
    const icarus: DraftSpec = {
      ...surface.spec,
      world: { ...surface.spec.world, fieldNpcsByBiome: { O: ['Icarus'] } },
      basketByGiver: draftBasket(
        [
          'HeraCastBoon',
          'DemeterSpecialBoon',
          'ZeusSprintBoon',
          'AresManaBoon',
          'AresWeaponBoon',
          'KeepsakeLevelBoon',
          'RootStrikeBoon',
          'BloodRetentionBoon',
          'FocusAttackDamageTrait',
        ],
        {},
        surface.spec.world.godKeys,
      ),
      rackKeepsakeKeys: [null, null, null],
    };
    const result = draftProject(catalog, planned('Surface', 2), icarus, 3);
    if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
    for (const target of [
      { kind: 'basketTrait', key: 'AresWeaponBoon' },
      { kind: 'basketTrait', key: 'FocusAttackDamageTrait' },
      { kind: 'fieldNpc', key: 'Icarus', biomeKey: 'O' },
    ])
      expect(result.report.targets).toContainEqual({ ...target, met: true });
  });

  it('takes a hosted Duo from its host only', () => {
    const duo = 'ApolloSecondStageCastBoon';
    for (const host of ['Zeus', 'Apollo']) {
      const spec: DraftSpec = {
        ...underworld.spec,
        basketByGiver: draftBasket(['ApolloCastBoon', 'ApolloExCastBoon', duo, 'ZeusWeaponBoon'], {
          [duo]: host,
        }),
      };
      const result = draftProject(catalog, underworld.base, spec, 1);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      expect(result.report.targets).toContainEqual({ kind: 'basketTrait', key: duo, met: true });
      const drafted = applyProjectCommand(underworld.base, catalog, result.command);
      const held = latestRunState(simulateProjectAssembly(catalog, drafted))?.traits.equippedTraits[
        duo
      ];
      expect(held?.giverKey).toBe(host);
    }
  });

  it("takes Narcissus' Mixed Blessings and authors the Mystery boon's own screen", () => {
    const spec: DraftSpec = {
      ...underworld.spec,
      world: { ...underworld.spec.world, storyNpcByBiome: { F: 'Arachne', G: 'Narcissus' } },
      basketByGiver: draftBasket(['ZeusWeaponBoon', 'NarcissusI']),
      rackKeepsakeKeys: [null, null, null],
    };
    for (const seed of [1, 2, 4]) {
      const result = draftProject(catalog, planned('Underworld', 2), spec, seed);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind} at seed ${seed}`);
      expect(result.report.targets).toContainEqual({
        kind: 'basketTrait',
        key: 'NarcissusI',
        met: true,
      });
    }
  });
});
