import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const sourceRoot = join(dirname(fileURLToPath(import.meta.url)), '../../src');

/**
 * Whole-record access: the record itself, its rooms by index, every visit of
 * an occurrence, and the walk's own room views. An answerer reads a record
 * room only through its context: the turn's room and exit, the documented
 * pairs and the named reads.
 */
const wholeRecordAccess =
  /\bRunRecord\b|\bwholeRecord\b|\brecord\.rooms\b|\.rooms\[|\bvisitsOf\(|\bearlier\(|\bRecordView\b|\beveryRoom\(/;

/** The modules that may read the record past a room's fence, each for its stated need. */
const fenceOwners: Readonly<Record<string, string>> = {
  // The record's own model and codec.
  'run-record/': 'the record model and codec',
  // The walk's room views: each room's own facts and exit observation.
  'room-view.ts': 'builds each room view from the record',
  // The documented pairs, named earlier reads and named look-aheads.
  'documented-reads.ts': 'owns every read past a room and its exit',
  // Occurrence identities bind the record's rooms to plan occurrences.
  'occurrences.ts': 'binds record rooms to occurrences: identities, not facts',
  // Acceptance judges each room at its next entry save.
  'acceptance.ts': 'judges a room against its next entry save',
  // Entry states fold every entry save, and conformance compares the plan with them.
  'conformance.ts': 'folds and compares the entry saves',
  // Record vocabulary: the route, prologue and each room's biome, read before the walk.
  'vocabulary.ts': "reads the route and each room's biome before the walk",
  // The walk: the turn, its context, and the end-of-run reports over every room.
  'import.ts': 'the walk and its end-of-run reports',
};

const sourceFiles = readdirSync(sourceRoot, { recursive: true, encoding: 'utf8' }).filter((path) =>
  path.endsWith('.ts'),
);

const ownerOf = (path: string) =>
  Object.keys(fenceOwners).find((owner) =>
    owner.endsWith('/') ? path.startsWith(owner) : path === owner,
  );

describe('the run import room fence', () => {
  it('reads the whole record only in the walk and the documented reads', () => {
    const violations = sourceFiles.flatMap((path) =>
      ownerOf(path) !== undefined
        ? []
        : readFileSync(join(sourceRoot, path), 'utf8')
            .split('\n')
            .flatMap((line, index) =>
              wholeRecordAccess.test(line) ? [`${path}:${index + 1}`] : [],
            ),
    );
    expect(violations).toEqual([]);
  });

  it('gives answerers the fenced room reads', () => {
    const walk = readFileSync(join(sourceRoot, 'import.ts'), 'utf8');
    expect(walk).toMatch(/roomOf: \(roomIndex\) => documented\.room\(roomIndex\)/);
    expect(walk).toMatch(/visitRooms: \(occurrenceId\) => documented\.visits\(occurrenceId\)/);
  });

  it('calls each documented read only for its stated need', () => {
    const callers = new Map<string, string[]>();
    for (const path of sourceFiles)
      for (const [, read] of readFileSync(join(sourceRoot, path), 'utf8').matchAll(
        /\bdocumented\s*\.\s*(\w+)\s*\(/g,
      ))
        callers.set(read!, [...new Set([...(callers.get(read!) ?? []), path])].sort());
    expect(
      Object.fromEntries([...callers].sort(([left], [right]) => left.localeCompare(right))),
    ).toEqual({
      boardStaysThrough: ['features.ts'],
      firstBoardDoors: ['rewards.ts'],
      previousBoardStay: ['rerolls.ts'],
      room: ['import.ts'],
      spellSnapshotBefore: ['features.ts'],
      trialScreens: ['rewards.ts'],
      visits: ['import.ts'],
    });
  });

  it('declares only owners that exist', () => {
    for (const owner of Object.keys(fenceOwners))
      expect(
        sourceFiles.some((path) => ownerOf(path) === owner),
        owner,
      ).toBe(true);
  });
});
