import {
  assembleExecutionProduct,
  compileExecutionPlan,
  encodeExecutionPlan,
  ExecutionCompilerError,
} from '@run-planner/engine/execution-plan';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';

import { canonicalDigest, sha256, type CanonicalDigest } from './canonical';
import { probeCandidates } from './candidate-probe';
import type { EquivalenceEntry } from './corpus';

export const equivalenceSections = ['simulation', 'plan', 'candidates'] as const;
export type EquivalenceSection = (typeof equivalenceSections)[number];

export interface SectionProduct {
  readonly digest: string;
  /** The canonical tree behind the digest; absent for a plan refusal. */
  readonly canonical?: CanonicalDigest;
}

export type EquivalenceProducts = Readonly<Record<EquivalenceSection, SectionProduct>>;

/** An assembly's encoded execution plan, or `refused:<code>` where the compiler refuses it. */
export function encodedExecutionPlan(
  catalog: EquivalenceEntry['catalog'],
  assembly: ReturnType<typeof simulateProjectAssembly>,
): string {
  try {
    const product = assembleExecutionProduct({ assembly, catalog });
    return encodeExecutionPlan(compileExecutionPlan({ product }));
  } catch (error) {
    if (!(error instanceof ExecutionCompilerError)) throw error;
    return `refused:${error.code}`;
  }
}

function planSection(
  catalog: EquivalenceEntry['catalog'],
  assembly: ReturnType<typeof simulateProjectAssembly>,
): SectionProduct {
  const encoded = encodedExecutionPlan(catalog, assembly);
  if (encoded.startsWith('refused:')) return { digest: encoded };
  // The digest covers the exact wire bytes outside the schema pair and the fingerprint
  // over it; the canonical tree only locates a change.
  const contents = JSON.parse(encoded) as Record<string, unknown>;
  delete contents.schemaVersion;
  delete contents.schemaRevision;
  delete contents.planFingerprint;
  return { digest: sha256(JSON.stringify(contents)), canonical: canonicalDigest(contents) };
}

/** Purchase price contexts and gold events are additive gold guidance outside simulation semantics. */
function withoutGoldGuidance(
  evaluation: ReturnType<typeof simulateProjectAssembly>['evaluation'],
): unknown {
  return {
    ...evaluation,
    route: {
      ...evaluation.route,
      biomes: evaluation.route.biomes.map((biome) => {
        if (!('rewards' in biome)) return biome;
        const rewards: Record<string, unknown> = { ...biome.rewards };
        delete rewards.purchasePriceContexts;
        delete rewards.goldEvents;
        return { ...biome, rewards };
      }),
    },
  };
}

export function equivalenceProducts(entry: EquivalenceEntry): EquivalenceProducts {
  return assemblyProducts(entry.catalog, simulateProjectAssembly(entry.catalog, entry.project()));
}

/** The three products of one evaluated assembly: simulation, execution plan and candidates. */
function assemblyProducts(
  catalog: EquivalenceEntry['catalog'],
  assembly: ReturnType<typeof simulateProjectAssembly>,
): EquivalenceProducts {
  // `simulateProject` publishes exactly this assembly's evaluation.
  const simulation = canonicalDigest(withoutGoldGuidance(assembly.evaluation));
  const plan = planSection(catalog, assembly);
  const session = createPreparedProjectCandidateSession(catalog, assembly);
  const candidates = canonicalDigest(probeCandidates(catalog, assembly.project, session));
  return Object.freeze({
    simulation: { digest: simulation.root, canonical: simulation },
    plan,
    candidates: { digest: candidates.root, canonical: candidates },
  });
}

/**
 * The section digests of an assembly's products, computing only those asked
 * for: the candidate probe is by far the costliest section.
 */
export function assemblyDigests(
  catalog: EquivalenceEntry['catalog'],
  assembly: ReturnType<typeof simulateProjectAssembly>,
  sections: readonly EquivalenceSection[],
): Readonly<Partial<Record<EquivalenceSection, string>>> {
  return Object.freeze(
    Object.fromEntries(
      sections.map((section) => {
        switch (section) {
          case 'simulation':
            return [section, canonicalDigest(withoutGoldGuidance(assembly.evaluation)).root];
          case 'plan':
            return [section, planSection(catalog, assembly).digest];
          case 'candidates':
            return [
              section,
              canonicalDigest(
                probeCandidates(
                  catalog,
                  assembly.project,
                  createPreparedProjectCandidateSession(catalog, assembly),
                ),
              ).root,
            ];
        }
      }),
    ),
  );
}

/** One baseline line: the three section digests in section order. */
export function entryDigest(products: EquivalenceProducts): string {
  return equivalenceSections.map((section) => products[section].digest).join(' ');
}

export function parseEntryDigest(line: string): Readonly<Record<EquivalenceSection, string>> {
  const parts = line.split(' ');
  if (parts.length !== equivalenceSections.length)
    throw new Error(`malformed equivalence baseline line: ${line}`);
  return Object.freeze(
    Object.fromEntries(equivalenceSections.map((section, index) => [section, parts[index]!])),
  ) as Readonly<Record<EquivalenceSection, string>>;
}
