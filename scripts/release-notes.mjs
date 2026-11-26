// Single owner of release notes: the player-facing What's new files under
// apps/planner/whats-new/ and the developer changelog built from Conventional
// Commits since the previous release tag.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { argv, exit, stderr, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const STABLE_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// A stamped version file opens with this line; the app shows the date beside the version.
const RELEASED_LINE = /^<!--\s*released:\s*\d{4}-\d{2}-\d{2}\s*-->[ \t]*(?:\r?\n|$)/;
const REPOSITORY_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const WHATS_NEW_DIRECTORY = join(REPOSITORY_ROOT, 'apps', 'planner', 'whats-new');
export const UNRELEASED_FILE = 'UNRELEASED.md';

const TYPE_TITLES = [
  ['feat', 'Features'],
  ['fix', 'Fixes'],
  ['perf', 'Performance'],
  ['refactor', 'Refactoring'],
  ['docs', 'Documentation'],
  ['test', 'Tests'],
  ['build', 'Build'],
  ['ci', 'Continuous integration'],
  ['style', 'Style'],
  ['chore', 'Chores'],
  ['revert', 'Reverts'],
];
const OTHER_TITLE = 'Other';
const UNSCOPED = 'general';
const CONVENTIONAL = /^(?<type>[a-z]+)(?:\((?<scope>[^()]+)\))?(?<breaking>!)?: (?<subject>.+)$/;

function assertVersion(version) {
  if (version === undefined || !STABLE_SEMVER.test(version))
    throw new Error(
      `Release version must be a stable SemVer value such as 0.1.0 (received ${version}).`,
    );
}

function compareVersions(left, right) {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/** The highest stable `v` tag below `version`, or undefined when none precedes it. */
export function previousReleaseTag(tags, version) {
  assertVersion(version);
  let best;
  for (const tag of tags) {
    const candidate = /^v(\d+\.\d+\.\d+)$/.exec(tag.trim())?.[1];
    if (candidate === undefined || !STABLE_SEMVER.test(candidate)) continue;
    if (compareVersions(candidate, version) >= 0) continue;
    if (best === undefined || compareVersions(candidate, best) > 0) best = candidate;
  }
  return best === undefined ? undefined : `v${best}`;
}

/** Groups commits by Conventional Commit type, then scope, keeping log order within each. */
export function groupCommits(commits) {
  const groups = new Map();
  for (const commit of commits) {
    const match = CONVENTIONAL.exec(commit.subject);
    const known = TYPE_TITLES.find(([type]) => type === match?.groups.type);
    const title = known?.[1] ?? OTHER_TITLE;
    const scope = match === null ? UNSCOPED : (match.groups.scope ?? UNSCOPED);
    const subject = match === null ? commit.subject : match.groups.subject;
    const breaking = match?.groups.breaking === '!';
    if (!groups.has(title)) groups.set(title, new Map());
    const scopes = groups.get(title);
    if (!scopes.has(scope)) scopes.set(scope, []);
    scopes.get(scope).push({ breaking, hash: commit.hash, subject });
  }
  const order = [...TYPE_TITLES.map(([, title]) => title), OTHER_TITLE];
  return order
    .filter((title) => groups.has(title))
    .map((title) => ({
      title,
      scopes: [...groups.get(title).entries()]
        .sort(([a], [b]) => (a === UNSCOPED) - (b === UNSCOPED) || a.localeCompare(b))
        .map(([scope, entries]) => ({ scope, entries })),
    }));
}

export function formatChangelog({ commits, from, repository, to }) {
  const lines = [];
  if (commits.length === 0) {
    lines.push('No commits since the previous release.');
  }
  for (const group of groupCommits(commits)) {
    lines.push(`### ${group.title}`, '');
    for (const { scope, entries } of group.scopes) {
      lines.push(`#### ${scope}`, '');
      for (const entry of entries) {
        const link = `[${entry.hash.slice(0, 9)}](https://github.com/${repository}/commit/${entry.hash})`;
        lines.push(`- ${entry.breaking ? '**Breaking:** ' : ''}${entry.subject} (${link})`);
      }
      lines.push('');
    }
  }
  const range =
    from === undefined
      ? `Every commit up to ${to.slice(0, 9)}.`
      : `[Full comparison](https://github.com/${repository}/compare/${from}...${to}).`;
  return `${lines.join('\n').trimEnd()}\n\n${range}\n`;
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** The changelog of every non-merge commit reachable from `to` since the previous release tag. */
export function changelogFromGit({ cwd = REPOSITORY_ROOT, repository, to, version }) {
  const tags = git(cwd, ['tag', '--merged', to, '--list', 'v*']).split('\n');
  const from = previousReleaseTag(tags, version);
  const range = from === undefined ? to : `${from}..${to}`;
  const commits = git(cwd, ['log', '--no-merges', '--format=%H%x09%s', range])
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [hash, ...subject] = line.split('\t');
      return { hash, subject: subject.join('\t') };
    });
  return { from, markdown: formatChangelog({ commits, from, repository, to }) };
}

function assertDate(date) {
  const valid = ISO_DATE.test(date) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
  if (!valid) throw new Error(`Release date must be YYYY-MM-DD (received ${date}).`);
}

/** The player-facing notes of a released version, without its date line. */
export function readWhatsNew(version, directory = WHATS_NEW_DIRECTORY) {
  assertVersion(version);
  const path = join(directory, `${version}.md`);
  const text = existsSync(path) ? readFileSync(path, 'utf8').replace(RELEASED_LINE, '').trim() : '';
  if (text === '')
    throw new Error(
      `apps/planner/whats-new/${version}.md is missing or empty; run npm run release:prepare -- ${version} and commit it before releasing.`,
    );
  return text;
}

/** Stamps UNRELEASED.md into `<version>.md` dated `date` (UTC today) and leaves UNRELEASED.md empty. */
export function prepareRelease(
  version,
  directory = WHATS_NEW_DIRECTORY,
  date = new Date().toISOString().slice(0, 10),
) {
  assertVersion(version);
  assertDate(date);
  const unreleasedPath = join(directory, UNRELEASED_FILE);
  const target = join(directory, `${version}.md`);
  if (existsSync(target)) throw new Error(`${version}.md already exists in ${directory}.`);
  const text = existsSync(unreleasedPath) ? readFileSync(unreleasedPath, 'utf8').trim() : '';
  if (text === '') throw new Error(`${UNRELEASED_FILE} has no entries to release.`);
  writeFileSync(target, `<!-- released: ${date} -->\n\n${text}\n`);
  writeFileSync(unreleasedPath, '');
  return target;
}

function main(args) {
  const [command, ...rest] = args;
  if (command === 'prepare') {
    const { positionals, values } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { date: { type: 'string' } },
    });
    if (positionals.length !== 1) throw new Error('Usage: prepare <version> [--date YYYY-MM-DD]');
    const target = prepareRelease(positionals[0], undefined, values.date);
    stdout.write(`Wrote ${target} and emptied ${UNRELEASED_FILE}; commit both, then release.\n`);
    return;
  }
  if (command === 'assert') {
    const { positionals } = parseArgs({ args: rest, allowPositionals: true });
    if (positionals.length !== 1) throw new Error('Usage: assert <version>');
    readWhatsNew(positionals[0]);
    stdout.write(`What's new for ${positionals[0]} is present.\n`);
    return;
  }
  if (command === 'compose') {
    const { values } = parseArgs({
      args: rest,
      options: {
        body: { type: 'string' },
        notes: { type: 'string' },
        repository: { type: 'string' },
        to: { type: 'string' },
        version: { type: 'string' },
      },
    });
    for (const name of ['body', 'notes', 'repository', 'to', 'version']) {
      if (values[name] === undefined) throw new Error(`compose requires --${name}.`);
    }
    const whatsNew = readWhatsNew(values.version);
    const { from, markdown } = changelogFromGit({
      repository: values.repository,
      to: values.to,
      version: values.version,
    });
    writeFileSync(values.notes, `${whatsNew}\n`);
    writeFileSync(values.body, `## What's new\n\n${whatsNew}\n\n## Changes\n\n${markdown}`);
    stdout.write(
      `Wrote ${values.notes} and ${values.body} (changes since ${from ?? 'the first commit'}).\n`,
    );
    return;
  }
  throw new Error('Usage: release-notes.mjs <prepare|assert|compose> ...');
}

if (argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(argv.slice(2));
  } catch (error) {
    stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    exit(1);
  }
}
