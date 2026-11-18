# Room Settlement

Status: approved 2026-11-17, targeting `dev`, in its own worktree. This is a
temporary plan: delete it at delivery, after promoting the invariant and the
snapshot contract into docs/design/SIMULATION_AND_VALIDATION.md.

## Objective

Settling an edit inside a room costs work proportional to that room, not to
the biome or route before it. The route itself stays correct.

The importer's solver, Draft's frontier walk, candidate replays and planner
edits all settle edits inside one room, so all of them get faster.

## Principle: upstream precedence

**An edit never changes anything upstream of where it is made.** It may
invalidate what comes after it. A conflict between two authored things is
reported on the later one.

The engine already follows this, with one exception: resource targets. An
edit inside a room is therefore fully settled by resuming from the state at
that room's start and running forward until the first finding. Evaluation
already stops there.

The principle becomes an engine invariant, and a differential witness
proves it: resuming from any room's start equals a fresh evaluation, across
the corpus.

## Evidence (2026-11-17)

The full report is ~/run-planner-investigations/room-checkpoint/REPORT.md.
It profiled search nodes in a Ship room and a Fields room, about 60 ms each.

| Part of a settled edit                             | Share |
| -------------------------------------------------- | ----- |
| Current biome walk up to and through the room      | ~50%  |
| Route-wide resource pass (every biome, every edit) | ~29%  |
| Settlement outside the simulation                  | ~12%  |
| Later rooms, findings                              | ~6%   |
| Candidate-session rebuilds                         | ~0%   |

- The biome walk grows by about 3–5 ms per earlier room in the biome.
- Avoidable costs:
  - materialization runs 3–4 times per evaluation;
  - the history fold restarts from the beginning on every query (quadratic).
- An earlier biome was re-walked 3 times per search in run 1030. Slice 2
  traced the re-walks in the dev importer: not a cache defect, by
  observation. Each changes only that biome's plan, edited after the next
  biome's walk began: 20 of 533 evaluations in 1030, N 6, O 9, P 9 re-walks,
  mostly the Postboss room (keepsake rack, Hermes Shrine offers and delays,
  its actions) and, in P, a Steady Growth target and an offer-order backfill.
  `biome-evaluation-cache` holds the key: an unchanged upstream biome is
  reused while the edited one is walked again.

## Why resources are the exception

Resource targets are route-owned: one per family across the route. The
engine judges all of them before the walk, in both directions, by
re-materializing every biome. It then hands the walk only the surviving
targets.

The game does not do this. It rolls each point at room creation from
upstream history, the same way the Chaos gate and Well or Shrine spacing
work, and those are judged inside the walk.

The route pass mixes three jobs:

| Job                                                           | Home                                                                                                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is this target legal?                                         | **The walk.** Judged against upstream history when the target's room is reached. On a conflict, the later target carries the finding.                          |
| Where could this family go? (picker, Draft)                   | **A query** over the walked route, computed when a consumer calls it (the planner once per projection build). "Legal" still means it adds no finding anywhere. |
| Which native points must the module suppress, which to force? | **Plan publication**, after the walk. It is an execution instruction and may look downstream.                                                                  |

A route-wide view of the allocations stays available as a projection; it
never feeds legality.

## Behaviour

Everything is behaviour-preserving except one visible change, in the first
slice. When two resource targets conflict, the finding now always sits on
the later target. Before, a later target's window could refuse the earlier
one.

- No previously valid project becomes invalid: a conflicting pair was
  already invalid.
- The saved shape and the plan wire are unchanged.
- No schema revision.

## Work

Each slice is checked with:

- the equivalence lane (no drift unless stated);
- the performance snapshot, compared against the baseline;
- an independent review.

0. **Baseline.** Take `test:performance:snapshot` on a quiet machine, and
   time two owner-run imports in scratch.
1. **Resource legality in the walk.**
   - Judge each target as its room is reached, against upstream appearances
     only.
   - The picker's and Draft's legal targets become a candidate query.
   - Suppression and forcing are derived at plan assembly.
   - Delete the pre-walk route pass, and its incomplete-biome append bug
     with it (RESOURCE_SPACING closure note).
   - Witnesses: the resource tests, re-pointed where the finding moves to
     the later target; the force and condition cases; Draft's conditional
     filter through the query.
2. **One materialization per evaluation.** Remove the repeated
   materialization of one plan within an evaluation, and find the 1030
   earlier-biome re-walk.
3. **Incremental history fold.** Composition folds forward from its last
   point instead of refolding the whole stream per query. Behaviour is
   preserved.
4. **Invariant and witness.**
   - State upstream precedence and room-start resumption in
     SIMULATION_AND_VALIDATION.md and the candidate model, amending
     "no incremental invalidation" and the non-goal.
   - Add the differential witness: for every corpus project and every room,
     resuming from the room start equals fresh. It must exist before any
     resume code.
5. **Room-start snapshot and resume, inside the engine's settlement.**
   - Each biome walk keeps its state at every room start it published: the
     composer's position and the reward walk's reached state, cut before the
     room's lifecycle and outside any open encounter. The fold restarts by
     replaying the earlier events and reusing their frozen views.
   - The evaluation assembly carries them; settlement hands the engine its
     last assembly, and the engine alone decides to continue from the latest
     room start whose upstream is unchanged, or walk fresh.
   - A Hub is cut once, at its PreHub; Ship phases lie inside their room.
   - Retention under Undo is bounded and measured; the policy is stated in
     the tracker.
6. **Verification only.** Measure the importer (dev's), Draft, candidate
   replays and planner edits. Fix a consumer only where a measurement shows
   it bypasses the engine's settlement: evaluating from scratch, or
   discarding the assembly between edits.
7. **Closure.**
   - Run the Draft corpus once and the full gate once.
   - Promote the invariant and contract into the design docs.
   - Delete this plan.

Estimated per-node gain (settlement only): slice 1 removes about 29%;
slices 1–3 together about 1.5–2×; with slice 5, about 2.5–3.5×, more for
late rooms.

## Tracker

| Slice                      | State       | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 Baseline                 | done        | Snapshot at 30d492663; imports 1030 about 20 s, 1035 about 24 s.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 1 Resource legality → walk | done        | Equivalence unchanged; edits -38%, imports -29%, same products.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2 One materialization      | done        | One per walked biome in project evaluation; candidate replays (`evaluateSelectedProgressiveBiomeAssembly`, the Hub alternatives) still materialize their own region. Perf within noise of slice 1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 3 Incremental history fold | done        | One fold per composition answers every query; equivalence unchanged. Surface edit -26% vs slice 2; imports within noise. Fold witness per corpus entry, worst 4.7 s.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 4 Invariant and witness    | done        | Upstream precedence stated as the contract a witness holds. Precedence witness: all 2764 walked rooms take a plan end, 1051 sampled rooms also own and later action removals and a target (applied: 824, 856, 995, 2764), worst entry 7.3 s. Composition-paths witness (9b48bcf4c) also ends plans inside the completion chain. Forward reads fixed: I Preboss Clockwork Goal on the prefix path; Hub door count and creation stamp (e078ee822). An unentered Hub or side-room host now finds where its last chance closes (Hub departure, main room return); later board and side-room targets join the witness (131, 97 applied).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 5 Room-start snapshot      | done        | Each biome assembly keeps its published room starts (composer position, reward-walk state); settlement passes its last assembly and the engine resumes from the latest start whose upstream is structurally unchanged. Retention: the starts live on the biome assemblies already retained, nothing else; FGHI heap above the catalog: first evaluation 13.2 MB, with 20 edits' assemblies retained 24.2 MB in all, 0.55 MB per edit (slice 4: 13.0, 26.6, 0.68). Upstream check 0.12–0.15 ms per edit. Witness compares resume with fresh by whole simulation and plan digests at every edit, candidates at the sampled own-action edit. Imports 1030 10.4 s, 1035 11.4 s (slice 4: 14.5, 17.4). Hub cut once at the PreHub; per-visit cuts need marks inside the Hub decision's composition. Timed outcomes are held at their landing rooms from schema 104, so writing one leaves everything before its room upstream.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 6 Consumers                | done        | Resumed = biome walks with room starts that continued; depth = rooms skipped of rooms walked; times per settled edit, resume on vs off (scratch switch), load average in brackets. **Importer:** authoring 95–100% resumed, 3.7–3.9 of 4.9–5.1 rooms; its required-item collects evaluated fresh (78 per import), fixed in 271f3ce1d, now 100%; edits 24 vs 37 ms (1035), 27 vs 28 ms (1030) [4–9]; imports 1030 11.2 vs 15.6 s, 1035 11.1–12.5 vs 20.3–21.5 s [3]. **Draft:** 98% (1041/1059), 4.3 of 5.8 rooms; 25 vs 38 ms [11]; corpus draft time 2835 vs 3940 s. **Staged pickers:** the editor's staged edits and the engine's live-room picks pass the assembly through; 23–28 vs 32–41 ms [7]. Hub alternative replays and plan-end availability walk their region outside settlement (engine queries). **Planner:** every edit resumed, 4.7 of 8.9 rooms; 25–27 vs 33–44 ms [7]; Undo and Redo cached (0.04 ms); load walks fresh; biomes after the edited one walk fresh (81 of 184 walks). Not fixed: the 102→103 load migration's upgrade and fill evaluators drop the assembly (once per old file). **Defect, slice 5, fixed in 82387a905:** resume differed from fresh when an edit changed what a room's door creation draws (its reward offer, Fields cage offers) for a room created before the start it resumed from; the upstream check compared only that room's game name. It now compares everything of such a room except what only its own lifecycle reads, so edits played inside a room still resume at its start. Comparator after the fix: D2 seeds 2 and 8, U1 filler seed 7, 8 more drafts and 6 owner imports (1030–1038) show no resumed evaluation differing from fresh (before: 28 of 671 in 1035). Witnesses: the precedence witness edits each sampled room's door reward and Fields cage (445, 24 applied); a Draft witness compares every settled edit of D2 seeds 2 and 8 with a fresh walk and fails on the old check. **Corpus:** 104 of 448 runs drift, all (a), the 103.5 resource rules (one changed run per drifting spec bisected to 05069dc65); every run equals the same draft with resume switched off. Rebaselined in a581d3a2d. Wall 10:16, vitest 564 s, load 21 (before the fix 8:44 at load 13; older log about 622 s); draft time 3287 s against 3940 s with resume off. |
| 7 Closure                  | not started | Corpus, gate, promote, delete.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
