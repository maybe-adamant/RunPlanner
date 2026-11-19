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

1. **Story room forced:** F and G (I and N are stricter-only; see the
   design). The game forces the biome's
   Story room when it was not entered this run or in the last N completed
   runs (`ForceIfUnseenForRuns`: F 3, G 6). With the flag on,
   the Story room is a forced candidate, and per door the game picks
   uniformly among forced candidates, so it may displace a depth-forced room.
2. **Tool point forced:** per biome, for Shovel and Pickaxe. The boss or
   pre-boss point is forced when the realm's last run reached that boss
   area without gaining the biome's seed or ore. This replaces the
   resource last-run condition and its "!" note.
   - The owner asked for a 4×4 table: biome × resource.
   - Only Shovel and Pickaxe have forced points; Herb also has one, but it
     is not a planner family.
   - The table is the route's four biomes × {Shovel, Pickaxe} (step 1).

**Defaults are off,** matching today's behaviour. **The importer fills them
exactly from the run's saves:** `RunHistory` (last 6 runs) and the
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

## Step 1 design (approved 2026-11-18)

### Which Story rooms get a flag

The direction rule admits a flag only where the unseen force makes an
engine-refused state legal. Checked against the scripts and the engine
(`forceSupport` and `sourceGenerationSupport` in generation/target-policy.ts):

- **F_Story01 (3 runs): flag.** Eligible at depth 4–8; F_MiniBoss01–03 and
  F_Shop01 are depth-forced 4–6 and certain at depth 5. Today the engine
  refuses Story01 there (`forcedPool`), as at run 1040 attempt 2's Shop.
- **G_Story01 (6 runs): flag.** Eligible at depth 3–6; G_MiniBoss01–03
  (4–7) and G_Shop01 (3–6) become certain inside that range, where Story01
  is refused today.
- **I_Story01: no flag.** Its own depth window (2–4) already makes it
  `optional` at depth 2–3 and `required` from 4, and an optional room always
  joins the support set. It is unforced only at depth 0–1, where no generated
  room is required: I_MiniBoss01/02 start at 3 and I_PreBoss01/02 (`always`)
  need every Clockwork Goal, five rooms after I_Intro. Its `AlwaysForce`
  needs a profile that never entered I_Story01. So the unseen force can only
  narrow I's doors.
- **N_Story01: no flag.** It is never drawn by `ChooseNextRoomData`: it is a
  fixed Hub door (`PredeterminedDoorRooms`). `ChooseAvailableN_HubDoors`
  (RoomLogic.lua:5576-5617) keeps a forced door open and counts it inside the
  9–10 open doors, so forcing only guarantees the Story door opens. The
  engine never refuses an open or closed Story slot (`openCount` 9–10, the
  only slot constraint is the Miniboss pair), so the force can only narrow
  the board.

The audit records I and N's unseen force as unmodelled, stricter only.

### The tool-point table

Every biome of both realms has one last-run forcing site, each for Shovel
and Pickaxe:

| Route      | Biome | Forcing room(s)    | Shovel (seed) | Pickaxe (ore) |
| ---------- | ----- | ------------------ | ------------- | ------------- |
| Underworld | F     | F_Boss01, F_Boss02 | Nightshade    | Silver        |
| Underworld | G     | G_PreBoss01        | Cattail       | Lime          |
| Underworld | H     | H_PreBoss01 ¹      | Wheat         | Glassrock     |
| Underworld | I     | I_Boss01           | Poppy         | Marble        |
| Surface    | N     | N_Boss01, N_Boss02 | Garlic        | Bronze        |
| Surface    | O     | O_Boss01, O_Boss02 | Mandrake      | Iron          |
| Surface    | P     | P_Boss01           | Olive         | Adamant       |
| Surface    | Q     | Q_PreBoss01 ¹      | Snakereed     | Scales        |

¹ Or the familiar branch (Hound, Raven), which stays exact from the loadout.

Exorcism and Fishing have no forced point, so the owner's "4×4" becomes 4×2
per route: a plan shows only its own route's four biomes. The domain is
derived from the catalog (itinerary biomes whose rooms declare a last-run
branch for the family, on routes their resource support admits), so Dream
and Fresh File, which have no resource points, show no table. Herb is not a
planner family.

### Authored shape

One optional route field, beside `practiceStart` and `planEnd`:

```text
route.previousRuns?: {
  forcedStoryRooms?: string[]                       // Story room game names, e.g. F_Story01
  forcedToolPoints?: { [biomeKey]: ("Shovel" | "Pickaxe")[] }
}
```

- Off is absence, everywhere: the record, each field and each key exist only
  while something is on, so a plan with every flag off is byte-identical to
  today's.
- Story flags name the room, as the game's `HasSeenRoomInNumRuns` does; the
  biome is implied.
- Decoding is strict: known keys only, entries inside the route's domain
  (itinerary, declared force, a mature profile; Fresh File admits no
  record), canonical order (itinerary, then Shovel before Pickaxe), no
  duplicates, no empty arrays or objects.
- `ReplacePreviousRuns` replaces the whole record as one route history edit
  through the same normalization, keeps identity on a no-op and removes the
  record when everything is off.
- `ReplaceRoute` keeps it (history does not change with the plan).
  `ReplaceDreamItinerary` drops entries for biomes that leave the itinerary.
- The Draft spec and its share code are unchanged.

### Schema

**Minor revision 104.1, no major bump.** The wire gains an optional field
that older builds cannot decode. Turning a flag on can legalize a refused
plan and never invalidates one; the Story default is today's behaviour. The
tool default is not: a placement legal today only through the permissive
last-run branch becomes refused. The load step below covers that, and the
revision is announced in the commit.

### Migration

A revision-gated raw load step (beside `dropUnhostedResourcePlacements` in
the shared loader, and in the 103 → 104 transition for older plans) runs
for plans saved before 104.1. For each Shovel or Pickaxe placement whose
host room declares a last-run branch for that family, it turns on that
biome's flag for the family, unless the loadout's familiar already forces
it (H, Q). It needs only the catalog, no evaluation.

It may turn on a flag the placement did not strictly need (no conflict was
waived). That is harmless: a tool flag only waives spacing and allows the
forced pair; it never refuses anything. Checked-in corpus projects that need
it are migrated with `schema:migrate` and pass the fixtures check.

### Engine and catalog

- **Catalog schema.** A new `RoomForce` kind
  `{ kind: 'unseenForRuns', runs }` (`ForceIfUnseenForRuns`), declared only
  on F_Story01 (3) and G_Story01 (6). Neither has another force today. A
  room needing both a depth window and an unseen force would need a force
  list; none does once I is out.
- **Story force.** `forceSupport` reads the route's `forcedStoryRooms`
  through an explicit generation input:
  - on: `required`;
  - off: `none`.

  A required Story room joins the forced pool. `sourceGenerationSupport`
  then gives the support set as required plus optional, so it is equal with
  depth-forced rooms (the uniform pick per door). The per-door creation cap
  already drops it for a second door once it is created. Flag on is also
  stricter, which is the game: at F's first eligible door (depth 4) with no
  other forced room, every door's support is Story01 alone.
  `assertGenerationForce`, Draft steering and the force-pressure ledger
  handle the new kind exhaustively.

- **Tool force.**
  - `pointForce` returns the last-run branch only while the route's
    `forcedToolPoints` holds the host biome and family. With the flag off,
    the room has no force for that family.
  - The `lastRun` branch keeps its realm, entered room and resource. They
    are the predicate the importer evaluates.
- **Removed.**
  - `ResourcePlacementCondition`, `ResourcePlacementLegality.condition` and
    `RouteResourceTargets.conditionalTargetsByFamily`.
  - The `forcedByLastRun` bookkeeping in `assessResourcePlacement`.
- **Draft.**
  - The "never steer to a last-run target" skip (walk.ts) goes. Draft reads
    legality with the plan's flags like any input.
  - Story forcing reaches Draft through ordinary candidates.
  - Draft specs carry no flags, so a draft from a new plan sees them off.
- **Execution.** Steps 2–4 change no protocol. Step 5 decides whether the
  flags are published for a run-start conformance check.

### Planner

- The Route panel gains an open **Previous runs** section before Run
  modifiers, in the same section style.
- Story rows are one checkbox per domain room, with the NPC's portrait:
  "Arachne skipped in the last 3 runs".
- The tool table is a compact 4×2 grid under the sub-label "Last run
  reached the boss and missed its". The columns are "seed" (Shovel icon)
  and "ore" (Pickaxe icon), aligned with the Story checkboxes; rows end with
  the biome's icon and name.
- No hover hints. The group is hidden on Fresh File; Dream shows only the
  Story rows its itinerary has.
- Removed: `projectResourcePlacementNote`, `WorkspaceResourceNote` and the
  "!" marks on the Overview Resources row and the route Resources index.
- Open for the owner: whether a refused Story door or a refused tool target
  names the flag in its picker reason. Inline in the contextual picker, for
  example "Offered here only if Arachne was skipped in the last 3 runs. Turn
  it on in Previous runs." It is not a note and not a finding.

### Importer

- **The record does not carry history today.** The recorder reads only the
  room saves' own run.
- **Record format.** One optional top-level `history` key (the codec's
  optional-key list; `recordVersion` stays 1), read from the run's first
  entry save:

  ```text
  history?: {
    recentRuns: { roomsEntered: string[] }[]         // newest first, at most 6 (RunHistory)
    lastUnderworldRun?: { roomsEntered: string[], resourcesGained: string[] }
    lastSurfaceRun?: { roomsEntered: string[], resourcesGained: string[] }
  }
  ```

  These are raw game facts, not flags, so the rules stay in the importer.

- **The import.** A small new run-import module fills `previousRuns` from
  the catalog's declarations:
  - Story on when the room is absent from the newest `runs` entries.
  - Tool on when the realm's record entered the branch's room and gained
    none of its resource.

  A record without `history` imports with every flag off, and the report
  says the previous runs were not recorded. It is one call in import.ts;
  nothing touches the room search files.

- **Run 1040 attempt 2.** Its stored record predates `history`. To import
  past its Shop, its record is rebuilt from its raw saves (kept in the app's
  recent-runs raw folder) by the new recorder; the witness in the repo is
  synthetic.

## Work

1. **Design.**
   - The authored shape and where it lives (a "Previous runs" group in the
     route settings).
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

| Step                 | State       | Notes                                                                                   |
| -------------------- | ----------- | --------------------------------------------------------------------------------------- |
| 1 Design             | done        | Approved with all four decisions.                                                       |
| 2 Engine and catalog | done        | Schema 104.1; load step; refused hosts name their flags.                                |
| 3 Planner            | done        | Open Previous runs section with icons; picker and lock reasons name the flag.           |
| 4 Importer           | done        | Record keeps history (6 runs, realm records); 1040 a2 rebuilt locally imports complete. |
| 5 Execution check    | done        | Rooms, Armor and Echo fine; forced opening Boons left unmodeled (one-time, audit note). |
| 6 Closure            | not started |                                                                                         |
