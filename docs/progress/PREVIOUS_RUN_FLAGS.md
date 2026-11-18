# Previous-Run Flags

Status: owner-approved shape 2026-11-18, targeting `dev`, after Room Search
step 4. This is a temporary plan: delete it at delivery after promoting the
model into docs/design/AUTHORED_PROJECT_MODEL.md and the owning game-rule docs.

## Objective

Some game rules read the player's recent run history and make legal what
the engine would otherwise refuse. Those become explicit authored flags, so
evaluation stays deterministic. There are no permissive branches and no "!"
notes for history-dependent legality.

## Rule: model by direction

- **A history condition that makes an engine-refused state legal gets a
  flag.** Without it, a real run is unrepresentable.
- **A history condition that only makes the game stricter is not modelled.**
  The state it leads to is already an ordinary choice the plan can hold, so
  the planner stays permissive. Imports are unaffected, because the record
  shows what happened.
- **Lifetime and progression thresholds stay under the mature-profile
  assumption**, for example the resource "collection" spacing branches. A
  profile that reached the true ending is far past them.

The evidence is ~/run-planner-investigations/history-flags/INVENTORY.md and
~/run-planner-investigations/forced-rooms/RULE.md.

## Flags

1. **Story room forced (4):** F, G, I and N. The game forces the biome's
   Story room when it was not entered this run or in the last N completed
   runs (`ForceIfUnseenForRuns`: F and N 3, G and I 6). With the flag on,
   the Story room is a forced candidate, and per door the game picks
   uniformly among forced candidates, so it may displace a depth-forced room.
2. **Tool point forced:** per biome, for Shovel and Pickaxe. The boss or
   pre-boss point is forced when the realm's last run reached that boss
   area without gaining the biome's seed or ore. This replaces the
   resource last-run condition and its "!" note.
   - The owner asked for a 4×4 table: biome × resource.
   - Only Shovel and Pickaxe have forced points; Herb also has one, but it
     is not a planner family.
   - Settle the table's exact rows and columns in step 1.

**Defaults are off,** matching today's behaviour. **The importer fills them
exactly from the run's saves:** `RunHistory` (last 10 runs) and the
`Last*RunRecord`, read from the run's first save. **Draft** uses the plan's
flags like any input.

## Not modelled (stricter only)

- The Echo "Boon Boon Boon" Shrine gate.
- Forced opening rewards (Zeus, Hermes).
- `O_MiniBoss01` forced while Charybdis is unseen.
- The `I_Story01` entry and story-phase requirements.
- The Armor store's `F_Story01` count.

**Execution check, not a model change:** confirm the game module can
override a forced opening reward or a forced room when a plan picks
otherwise. If it can't, the result is a run-start conformance report.

## Work

1. **Design.**
   - The authored shape and where it lives (a "Previous runs" group in the
     route settings, collapsed).
   - The exact tool-point table.
   - The schema revision (new authored input with defaults).
   - The migration: plans whose resource placements rely on today's
     last-run condition get the matching flag on.
2. **Engine and catalog.**
   - A Story-room force kind gated by its flag.
   - The tool-point force gated by its flag.
   - Remove the permissive last-run branch and the condition product.
   - Witnesses: flag on and off, per door, displacement, run 1040 attempt 2
     shape.
3. **Planner.** The flag controls, and remove the "!" resource note.
4. **Importer.** Read the flags from the saves. Run 1040 attempt 2 imports.
5. **Execution check** above.
6. **Closure.** Equivalence, the Draft corpus, the gate, promote, delete.

## Tracker

| Step                 | State       | Notes                     |
| -------------------- | ----------- | ------------------------- |
| 1 Design             | not started | After Room Search step 4. |
| 2 Engine and catalog | not started |                           |
| 3 Planner            | not started |                           |
| 4 Importer           | not started |                           |
| 5 Execution check    | not started |                           |
| 6 Closure            | not started |                           |
