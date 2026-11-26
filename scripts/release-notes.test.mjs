import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import {
  UNRELEASED_FILE,
  changelogFromGit,
  groupCommits,
  prepareRelease,
  previousReleaseTag,
  readWhatsNew,
} from './release-notes.mjs';

const directories = [];
const temporaryDirectory = (name) => {
  const directory = mkdtempSync(join(tmpdir(), `run-planner-release-notes-${name}-`));
  directories.push(directory);
  return directory;
};
after(() => {
  for (const directory of directories) rmSync(directory, { force: true, recursive: true });
});

describe('previous release tag', () => {
  it('picks the highest stable tag below the released version', () => {
    const tags = ['v0.26.4', 'v0.26.10', 'v0.27.0', 'v0.25.9', 'v0.26.5-rc.1', 'nightly', ''];
    assert.equal(previousReleaseTag(tags, '0.27.0'), 'v0.26.10');
    assert.equal(previousReleaseTag(tags, '0.26.5'), 'v0.26.4');
    assert.equal(previousReleaseTag(tags, '0.25.0'), undefined);
  });

  it('refuses a version that is not stable SemVer', () => {
    assert.throws(() => previousReleaseTag([], 'v0.27.0'), /stable SemVer/);
  });
});

describe('commit grouping', () => {
  it('groups by type in changelog order, then scope, with unscoped and unknown last', () => {
    const groups = groupCommits([
      { hash: 'a', subject: 'fix(engine): mend a door' },
      { hash: 'b', subject: 'feat(planner): draw maps' },
      { hash: 'c', subject: 'feat: share plans' },
      { hash: 'd', subject: 'feat(engine)!: answer previews' },
      { hash: 'e', subject: 'Merge something odd' },
      { hash: 'f', subject: 'feat(planner): zoom maps' },
      { hash: 'g', subject: 'wip(planner): unknown type' },
    ]);
    assert.deepEqual(
      groups.map((group) => [group.title, group.scopes.map(({ scope }) => scope)]),
      [
        ['Features', ['engine', 'planner', 'general']],
        ['Fixes', ['engine']],
        ['Other', ['planner', 'general']],
      ],
    );
    const features = groups[0].scopes;
    assert.deepEqual(features[0].entries, [
      { breaking: true, hash: 'd', subject: 'answer previews' },
    ]);
    assert.deepEqual(
      features[1].entries.map(({ subject }) => subject),
      ['draw maps', 'zoom maps'],
    );
  });
});

describe('changelog from git', () => {
  it('covers only the commits since the previous release tag reachable from the release commit', () => {
    const cwd = temporaryDirectory('git');
    const run = (...args) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.invalid',
          '-c',
          'commit.gpgsign=false',
          ...args,
        ],
        {
          cwd,
          encoding: 'utf8',
        },
      ).trim();
    run('init', '--quiet');
    const commit = (subject) => {
      run('commit', '--quiet', '--allow-empty', '-m', subject);
      return run('rev-parse', 'HEAD');
    };
    commit('feat(planner): before the previous release');
    run('tag', 'v0.1.0');
    const fix = commit('fix(engine): mend a door');
    const feature = commit('feat(planner): draw maps');
    const released = run('rev-parse', 'HEAD');
    commit('feat(planner): after the release commit');
    run('tag', 'v0.3.0');

    const { from, markdown } = changelogFromGit({
      cwd,
      repository: 'owner/repo',
      to: released,
      version: '0.2.0',
    });
    assert.equal(from, 'v0.1.0');
    assert.match(markdown, /### Features\n\n#### planner\n\n- draw maps \(\[[0-9a-f]{9}\]/);
    assert.match(markdown, new RegExp(`https://github.com/owner/repo/commit/${fix}`));
    assert.match(markdown, new RegExp(`https://github.com/owner/repo/commit/${feature}`));
    assert.doesNotMatch(markdown, /before the previous release|after the release commit/);
    assert.match(markdown, new RegExp(`compare/v0.1.0...${released}`));
  });
});

describe('release preparation', () => {
  it('stamps UNRELEASED.md into the version file dated the release and empties it', () => {
    const directory = temporaryDirectory('prepare');
    writeFileSync(join(directory, UNRELEASED_FILE), '## Maps\n\n- Zoom to 400%.\n');
    prepareRelease('0.27.0', directory, '2026-11-26');
    assert.equal(
      readFileSync(join(directory, '0.27.0.md'), 'utf8'),
      '<!-- released: 2026-11-26 -->\n\n## Maps\n\n- Zoom to 400%.\n',
    );
    assert.equal(readFileSync(join(directory, UNRELEASED_FILE), 'utf8'), '');
  });

  it('dates the release with the UTC day by default', () => {
    const directory = temporaryDirectory('today');
    writeFileSync(join(directory, UNRELEASED_FILE), '- Something new.\n');
    const before = new Date().toISOString().slice(0, 10);
    prepareRelease('0.27.0', directory);
    const after = new Date().toISOString().slice(0, 10);
    const date = /^<!-- released: (\S+) -->\n/.exec(
      readFileSync(join(directory, '0.27.0.md'), 'utf8'),
    )?.[1];
    assert.ok(date === before || date === after);
  });

  it('refuses an empty UNRELEASED.md, an existing version file and a malformed version', () => {
    const directory = temporaryDirectory('refuse');
    writeFileSync(join(directory, UNRELEASED_FILE), '  \n');
    assert.throws(() => prepareRelease('0.27.0', directory), /no entries/);
    writeFileSync(join(directory, UNRELEASED_FILE), '- Something new.\n');
    writeFileSync(join(directory, '0.27.0.md'), '- Earlier.\n');
    assert.throws(() => prepareRelease('0.27.0', directory), /already exists/);
    assert.equal(readFileSync(join(directory, UNRELEASED_FILE), 'utf8'), '- Something new.\n');
    assert.throws(() => prepareRelease('0.27', directory), /stable SemVer/);
    assert.throws(() => prepareRelease('0.27.1', directory, '2026-02-30'), /YYYY-MM-DD/);
    assert.throws(() => prepareRelease('0.27.1', directory, '26 Nov 2026'), /YYYY-MM-DD/);
  });
});

describe("release What's new notes", () => {
  it('leave the release date line out of the release body and updater notes', () => {
    const directory = temporaryDirectory('read');
    writeFileSync(
      join(directory, '0.27.0.md'),
      '<!-- released: 2026-11-26 -->\n\n## Maps\n\n- Zoom to 400%.\n',
    );
    assert.equal(readWhatsNew('0.27.0', directory), '## Maps\n\n- Zoom to 400%.');
    writeFileSync(join(directory, '0.26.4.md'), '- Undated.\n');
    assert.equal(readWhatsNew('0.26.4', directory), '- Undated.');
  });

  it('refuse a missing or empty version file', () => {
    const directory = temporaryDirectory('assert');
    assert.throws(() => readWhatsNew('0.27.0', directory), /missing or empty/);
    writeFileSync(join(directory, '0.27.0.md'), '\n\n');
    assert.throws(() => readWhatsNew('0.27.0', directory), /missing or empty/);
    writeFileSync(join(directory, '0.27.0.md'), '<!-- released: 2026-11-26 -->\n\n');
    assert.throws(() => readWhatsNew('0.27.0', directory), /missing or empty/);
  });
});
