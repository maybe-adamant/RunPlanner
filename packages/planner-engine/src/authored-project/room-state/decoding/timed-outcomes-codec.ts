import type { Catalog } from '../../../catalog-schema';
import { timedOutcomeSourceKey } from '../../addresses';
import { decodeTranscendentEmbryoOutcome } from '../../keepsake-equip-codec';
import type { AuthoredTranscendentEmbryoOutcome } from '../../traits/state';
import { expectNonBlankString, expectRecord, failProjectDocument } from '../../validation';

/** A landing room's Steady Growth targets, by the giving trait offer's key. */
export function decodeSteadyGrowthOutcomes(
  value: unknown,
  catalog: Catalog,
  path: string,
): Readonly<Record<string, string>> | undefined {
  if (value === undefined) return undefined;
  const record = expectRecord(value, path);
  const targets: Record<string, string> = {};
  for (const [source, raw] of Object.entries(record)) {
    const entryPath = `${path}.${source}`;
    sourceKey(source, entryPath, 'traitOffer');
    const traitKey = expectNonBlankString(raw, entryPath);
    if (catalog.traits.byKey[traitKey] === undefined)
      failProjectDocument(entryPath, 'unknown trait');
    targets[source] = traitKey;
  }
  if (Object.keys(targets).length === 0) failProjectDocument(path, 'must not be empty');
  return Object.freeze(targets);
}

/** A landing room's Transcendent Embryo blessings, by the installing selection's key. */
export function decodeTranscendentEmbryoOutcomes(
  value: unknown,
  catalog: Catalog,
  path: string,
): Readonly<Record<string, AuthoredTranscendentEmbryoOutcome>> | undefined {
  if (value === undefined) return undefined;
  const record = expectRecord(value, path);
  const blessings: Record<string, AuthoredTranscendentEmbryoOutcome> = {};
  for (const [source, raw] of Object.entries(record)) {
    const entryPath = `${path}.${source}`;
    sourceKey(source, entryPath, 'keepsakeSelection', 'echoKeepsakeReplay');
    blessings[source] = decodeTranscendentEmbryoOutcome(raw, entryPath, catalog);
  }
  if (Object.keys(blessings).length === 0) failProjectDocument(path, 'must not be empty');
  return Object.freeze(blessings);
}

function sourceKey(
  key: string,
  path: string,
  ...kinds: Parameters<typeof timedOutcomeSourceKey>[1][]
): void {
  try {
    timedOutcomeSourceKey(key, ...kinds);
  } catch (error) {
    failProjectDocument(path, error instanceof Error ? error.message : 'unknown source');
  }
}
