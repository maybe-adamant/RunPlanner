# Ship Room Search

Status: planned 2026-11-17 (owner-approved direction), targeting `dev`. This is a
temporary plan: delete it at delivery after promoting its durable result into
docs/design/ENGINE_CONSUMERS.md.

## Objective

The run import composes a Ship room by searching the engine's legal moves,
constrained by the record's facts and accepted by the next entry save. It
replaces the importer's fixed procedure order. No hard-coded order and no
guesses: when nothing fits, the room is reported unresolved, which points at a
record gap or a missing engine rule.

## Why

The importer reads every rule from the engine (Import on Engine Rules,
delivered 2026-11-16), but still composes composite rooms in a fixed order:

1. the required-pickup sweep;
2. conversions deferred to the wheel solve;
3. the wheel solve with bracket draws;
4. conversions applied last.

Every recent Ship failure was that order being wrong for one run:

- 1028: a Time Piece on the Artificer's replacement;
- 1030: a forfeit Onion credited with a god's use;
- 1032: a Path of Stars drop collected before the Time Piece could goldify it.

Each fix added another ordering rule.

## Evidence (spike, 2026-11-16/17)

A read-only spike measured 24 judgeable Ship rooms (runs 1026 to 1032):

- Every room reaches exactly one save-matching exit state.
- Nodes per room: median 8, p95 78, max 84.
- Time per room inside a real import walk: median 1.7 s, max about 27 s. The
  cost is edit settlement, about 75 ms per command.
- The prunes that keep it small are the recorded-purchases prune and
  dropping repeated states.
- Order sometimes matters (1026 r29: Mystery Box before the wheel), and the
  search finds it.

The report and search code are outside the repo, in
`~/run-planner-investigations/ship-room-search/`.

## Settled

1. **The engine generates moves.** These are the live room's verbs per gap,
   with their commands and picker values, settled through edit settlement.
   Spawns and the wheels opening come from the engine.
2. **The record constrains them,** pruned in this order:
   - conversion counts (Artificer, Time Piece);
   - use counts, named through the engine's realized pickup;
   - wheel picks and known gods;
   - recorded purchases, rushes and refills;
   - Sea Star, reroll and sell by recorded counts;
   - the store delta, through the engine's store queries;
   - forfeit skips.
3. **The next entry save accepts.** The importer's existing room acceptance
   is the judge.
4. **Repeated states are dropped by state, never by order.**
5. **Node cap: 300.** A capped search is reported as an assumption.
6. **Several accepted sequences with one exit state are fine.** Where they
   differ in what the player did, such as which wheel side was pressed, the
   difference is reported as an assumption, not hidden.
7. **What stays record reading:** the wheel store, the offer count, a known
   side, encounters and topology, trait, Pom and Path of Stars answers, and
   the save comparison.

## Work

1. **Wheel-offer candidates (engine).** Publish the legal values for an unset
   wheel offer, with verdicts, as an engine product. Delete the importer's
   candidate building (`answerWheels`, `answerProvisionally`).
2. **Ship room search (run import).** It runs from the room's entry state and
   authors the accepted sequence's commands. In the same slice, delete:
   - the wheel solve (`solveWheelOffers`, `solveShip`);
   - the conversion deferral (`deferredConversions`, `conversionWaits`,
     `wheelAuthoringWaits`, `releaseOpenWheelWindows`);
   - the post-solve `importWheelConversions`;
   - the sweep exception for Ship rooms.

   Witnesses: runs 1028, 1029, 1030 and 1032 (re-imported in scratch; the
   owner's records are never committed), the capture-fixture Ship tests, and
   the wheel-side assumption.

3. **Run 1032 room 23.** After the Mystery Box picker lands, the importer
   answers a box's god from the record (the room's god screen) on its new god
   step. Then 1032 must import to the end, with room 23 as the owner
   described and the wheel sides reported as an assumption.
4. **Other room kinds.** Re-measure each first, then move them one at a time:
   probably Fields cages, then Shrine or shop order, then door and reroll
   order.

## Tracker

| Step                     | State       | Notes                                         |
| ------------------------ | ----------- | --------------------------------------------- |
| 1 Wheel-offer candidates | done        | `countedRewardDomain`; importer consumes.     |
| 2 Ship room search       | not started | Replaces the fixed order; independent review. |
| 3 Run 1032 room 23       | not started | Needs step 2 and the Mystery Box picker.      |
| 4 Other room kinds       | not started | Measure first.                                |
