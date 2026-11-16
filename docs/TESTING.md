# Testing

The test lanes and when to run them are in
[`AGENTS.md`](../AGENTS.md#testing). This document owns the shared execution
policy and the mechanics of the opt-in measurement lanes.

## Shared test execution policy

All package and application Vitest files run through the single
`npm run test:correctness` lane; the performance witness and the opt-in
equivalence and draft corpus lanes are its only excluded files. The repository
uses the calibrated eight-worker setting, 120-second test and hook watchdogs, a
30-second teardown watchdog, and zero retries. These values detect probable
hangs; they are not correctness performance budgets. Fixture integrity
intentionally remains a one-worker command, and all correctness tests use the
shared watchdogs. Do not add local timeout or retry overrides. Testing Library
asynchronous queries use the shared ten-second functional wait. The progress
reporter's heartbeat and slowest-file output are diagnostic and never determine
pass/fail.

## Equivalence

`npm run test:equivalence` compares digests of the `simulateProject` product,
the encoded execution plan and a candidate-session probe for each distinct
project among the execution fixtures, checkpoints and the listed route builders
with the committed
`packages/planner-engine/test/equivalence/baseline.json`. `EQUIVALENCE_WRITE=1`
rewrites the baseline, only for an intended product change.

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
- `npm run gallery:capture -- [--out <dir>] [--case <substring>] [--widths 1440,960] [--full]`
  starts it on a free port and writes one PNG per case and width, by default to
  the ignored `apps/planner/test-results/gallery/<width>/`.

A case is one entry in `apps/planner/test/support/gallery/cases.ts`: a project
from a checkpoint or route fixture, optional semantic commands applied through
the engine, and the room occurrence or Hub it opens on its Timeline.
