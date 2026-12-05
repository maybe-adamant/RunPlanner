# Testing

The test lanes and when to run them are in
[`AGENTS.md`](../AGENTS.md#testing). This document owns the shared execution
policy and the mechanics of the opt-in measurement lanes.

## Shared test execution policy

All package and application Vitest files run through the single
`npm run test:correctness` lane; the performance witness and the opt-in
equivalence, engine corpus, draft corpus and heavy run import lanes are its
only excluded files. The repository
uses the calibrated twelve-worker setting, 120-second test and hook watchdogs, a
30-second teardown watchdog, and zero retries. These values detect probable
hangs; they are not correctness performance budgets. Fixture integrity
intentionally remains a one-worker command, and all correctness tests use the
shared watchdogs. Do not add local timeout or retry overrides. Testing Library
asynchronous queries use the shared ten-second functional wait. The progress
reporter's heartbeat and slowest-file output are diagnostic and never determine
pass/fail.

### Worker calibration

The worker count was calibrated on 2026-11-18 on the 32-core, 31 GB WSL
machine with nothing else running, by running `npm run test` twice at each
setting (765 files; the 8 GB swap held its idle 0.5 GB throughout):

| Workers | Wall (s) | Peak memory used (GB) | Least available (GB) | Longest test (s) | Failures |
| ------- | -------- | --------------------- | -------------------- | ---------------- | -------- |
| 8       | 694, 688 | 13.8, 13.6            | 18.3, 18.5           | 57, 56           | none     |
| 12      | 559, 551 | 16.1, 16.2            | 15.9, 15.9           | 73, 71           | none     |
| 16      | 535, 508 | 19.8, 18.8            | 12.3, 13.2           | 93, 90           | none     |

Twelve is the setting. Every run passed with no worker crash, timeout or swap
growth, but sixteen gains only about 6 % over twelve while its longest test reaches
three quarters of the 120-second watchdog with the machine otherwise idle; the
gate's concurrent steps and other work on the machine would likely push it over.
Twelve cuts the wall by a fifth against eight, keeps about 16 GB available and
leaves the longest test under two thirds of the watchdog. WSL stability comes
first: recalibrate before raising it, and never run two heavy lanes at once.

### Scheduling, shards and shared setup

Every lane starts its longest files first (`vitest.sequencer.ts`): files never
run before, larger first, then the rest by their last recorded duration, so no
long file starts late and runs alone. A file that alone sets a lane's wall
time is split by behaviour into sibling files, or, for a corpus walked entry by
entry, sharded by entry index (`index % shards`) into numbered shard files over
one exported body, as the engine and Draft corpora are.

Each test file has its own module graph, so expensive setup is shared only
inside a file. Group tests that need the same costly input, such as one
imported recording, into one file with one `beforeAll`, and keep their
builders in test support; no cache carries products between files or runs.

## Equivalence

`npm run test:equivalence` compares digests of the `simulateProject` product,
the encoded execution plan and a candidate-session probe for each distinct
project among the execution fixtures, checkpoints and the listed route builders
with the committed
`packages/planner-engine/test/equivalence/baseline.json`. `EQUIVALENCE_WRITE=1`
rewrites the baseline, only for an intended product change.

## Engine corpus

`npm run test:engine-corpus` runs the engine-wide walk and history witnesses
over every equivalence corpus entry, in eight shards
(`packages/planner-engine/test/engine-corpus/`): upstream precedence with each
edit's resumed walk checked against a fresh one, the incremental history fold,
and the history composition paths. Run it, with equivalence, whenever the walk,
history, settlement, chronology or resume changes. Once every shard has run,
it checks that each kind of upstream precedence edit was applied at least its
corpus floor. The everyday engine lane runs the same bodies over a fixed sample
of the corpus, one entry per route family plus the entries that exercise each
edit kind (`engine-corpus/sample.ts`).

## Heavy run import

`npm run test:run-import-heavy` runs the run import's whole-run witnesses
(`packages/run-import/test/heavy/`): the Surface victory imported whole and as
its altered records (twin doors, trait drops, mixed-side ships, two Shrine
boxes in one room), the Nemesis bet and random event records cut at their
rooms, two steered runs imported under their plan's previous-run flags (run
1069 to its first gap, and run 1077, an Underworld victory, whole), the room
bucket ratchet over the capture fixtures, and each capture fixture imported
with and without stamp order (four shards by fixture index).
Run it whenever the import's walk, room search, stamp ordering or acceptance
changes; the everyday `test:run-import` keeps the shorter records and runs none
of these.
`RUN_IMPORT_MEASURE=1` prints the bucket table, `=rooms` each room.

This lane alone replaces the shared 120-second test and hook watchdogs with
600 seconds, set in its own config. Measured with nothing else running, its
longest test (a Surface victory whose altered room is searched again without
stamp order) takes 180 s alone and 220 s beside the lane's other files, and a
whole Surface victory import up to 180 s, all past the shared watchdog; 600 s
leaves about 2.7 times the longest for a loaded machine. The lane takes about six
minutes. Its zero retries and worker count stay shared.

## Lifecycle snapshots

Five checked-in snapshots witness the room lifecycle inside the correctness
lane: the catalog's compiled lifecycle operations
(`packages/hades2-catalog/test/catalog/lifecycles/`) and, over the equivalence
corpus, each room's roster proposals, published contacts, walk and Timeline
order, and the live placement indices of its deliveries and clocked drops
(under `packages/planner-engine/test/`). Identical rooms are grouped across
corpus entries, and a failure names each changed line. Only for an intended
change, `LIFECYCLE_SNAPSHOT_WRITE=1` rewrites the corpus snapshots and
`vitest run -u` the catalog's.

## Draft corpus

`npm run test:draft-corpus` drafts a fixed corpus of specs and seeds, prints
target, order, purchase, attempt and time aggregates with deltas against the
committed `packages/draft/test/draft-corpus/baseline.json`, and fails
only on a refusal, a throw, a failed draft or a redrafted seed's changed plan.
It also drafts each seed of the settled-resume witness, failing when an edit a
draft settles evaluates differently resumed than from a fresh walk; the
everyday Draft lane keeps one of those seeds.
`DRAFT_CORPUS_WRITE=1` rewrites the baseline; `DRAFT_CORPUS_ONLY=<regex>`
drafts a subset of specs.

## Performance

Performance is measured separately, outside `npm run check`, with
`npm run test:performance:snapshot` and judged by
`npm run test:performance:compare`; `npm run test:performance:absolute` is
reserved for an explicitly canonical environment.

The snapshot covers the eight Underworld/Surface rebuild, cold-candidate, edit,
and cached-Undo operations, and the Underworld staged edit: a boon's collect
settled unpublished with its trait offer read there. Full rebuild uses one
warmed application and a freshly decoded copy of the project for one warmup
plus three measured calls, so no cached biome is reused; every other sample
uses a fresh prepared application and state, with medians reported. A metric
the snapshot contract marks as added may be missing from the base; it is
reported as new, never as a regression, while every other metric must be in
both snapshots.

The generic comparison runs base and candidate sequentially on the same host,
resolves dirty worktrees to `HEAD` and clean worktrees to `HEAD^` unless the
`RUN_PLANNER_PERFORMANCE_BASE_REF` environment variable or `--base-ref`
overrides the base, and rejects an identical clean base. It requires both a
strict percentage increase and an inclusive absolute increase: 20%/100 ms for
non-Undo metrics and 50%/10 ms for cached Undo. The canonical 1,000 ms
interaction and 50 ms cached-Undo targets are report-only in generic
comparisons.

## Timeline row gallery

The gallery renders room and Hub Timelines with the real editor components,
store and projections, one case per heading on one page, for UI work that
needs to see many row kinds and states at once. It is opt-in tooling, outside
`npm run check`; a smoke test in the planner lane keeps its cases building.

- `npm run gallery` serves it with hot reload (`GALLERY_PORT`, default 5470,
  and its own Vite cache); `?case=<substring>` narrows the page.
- `npm run gallery:capture -- [--out <dir>] [--case <substring>] [--widths 1440,960] [--height 900] [--scale 125] [--full]`
  starts it on a free port and writes one PNG per case and width, taking in a
  picker the case opens, by default to the ignored
  `apps/planner/test-results/gallery/<width>/` (`<width>-<scale>/` when
  zoomed).

Each case sits in the editor's own frame at the app shell's width, its panel
list folding as the app's does, so a width is the app window's width and every
container query and stacking rule fires as it does in the app. `--height` is
the window's (default 900; a window taller than wide stacks every map), and
`--scale` (or `?scale=125`) is the app's zoom, applied as its zoom control
applies it. The desktop window is at least 960 wide.

A case is one entry in `apps/planner/test/support/gallery/cases.ts`: a project
from a checkpoint or route fixture, optional semantic commands applied through
the engine, and the room occurrence or Hub it opens on its Timeline, or the
route's Loadout panel with `panel: 'loadout'`.
