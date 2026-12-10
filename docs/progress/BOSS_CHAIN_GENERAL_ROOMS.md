# Boss Chain as General Rooms

## Objective

Preboss, Boss and Postboss become general rooms for authoring and rendering
while the authored model keeps the fixed link (`fixedRoomLinks`). The link
mirrors the game's `LinkedRoom` (`RunLogic.lua:803-822`): a Preboss always
leads to its Boss and the Boss to its Postboss, with Rivals choosing among the
Bosses. Consumers stop asking "is this room linked?": the engine publishes a
linked door through the same products ordinary exits use.

No schema change and no plan-wire change. The saved link, its optional
`rewardStoreKey` (absent versus null spelling included) and the published
`kind: 'fixed'` door stay byte-identical. This supersedes the schema 106
proposal in `docs/investigations/BOSS_CHAIN_AS_ROOMS.md`, which is deleted at
closure.

## Settled with the owner (2026-12-09)

1. **Keep the link.** Selecting a Preboss keeps adding its Boss and Postboss;
   no asked exit, no new persisted decision.
2. **No schema bump.** If any slice finds it needs a persisted or wire
   change, it stops and reports.
3. **Slices 1-4 and 6 as inventoried.**
4. **Slice 5 keeps the Boss and Postboss distinct look** but through the
   ordinary rail path. A rail stop carries a planner-owned rail style chosen
   by a planner table keyed on the catalog's room kind. The catalog and engine
   carry no presentation. The table starts with Boss and Postboss only and
   reproduces today's look.
5. **Clicking the Boss or Postboss on the rail keeps jumping to its primary
   control** (judgment, then figurine, then keepsake selection, then the
   room), as a separate field of the same planner table.
6. **Game facts that stay:** no door rerolls on the Boss and Postboss
   (`NoReroll`, `RoomLogic.lua:4126`); no Chaos, Contract or locked exits; no
   challenge switch on the Preboss or Boss; the Keepsake Rack, fountain and
   Pool only on the Postboss; no room picker on the Boss and Postboss (Rivals
   and route position); the Preboss replaced only by its takeover batch; the
   Postboss door into the next biome stays the next biome's start
   (`nextBiomeIntro`) or `routeBoundary`.

## Inventory (dev `d004a926c`)

- **Link model, codec, commands, topology** (stays): `model.ts:900-922`,
  `fixed-room-links.ts`, `topology/codec.ts`, `topology/decoding/coordinator.ts`,
  `commands/topology/takeover.ts` (completion chain), `ordinary.ts`, `hub.ts`,
  `project-state.ts` (Rivals), `impact.ts`, `room-ownership.ts`, `query.ts:993`,
  `chaos-gate-reconciliation.ts`, `selection-state.ts`, `room-replacement.ts`.
- **Link following** (reads the new product where it can): materialization
  (`biome.ts`, `model.ts`, `stored-positions.ts`), history (`composition.ts`
  `appendFixedRoomLinks`, `compose.ts`), progressive cut and finding location,
  evaluation and room starts, candidates, encounters, prepared reward inputs,
  plan end, completeness, clockwork doors, occurrence outgoing, execution
  assembly.
- **Separate authoring path**:
  - A1 `ReplaceBossDoorRewardStore` and its callers (run import
    `topology.ts:847`, Draft `walk.ts:1724`);
  - A2 boss-door store helpers in `topology/query.ts:109-169`;
  - A3 `completeness.ts:185-220` and `chronology.ts:325-355`;
  - A4 `candidates/batch-reward-store.ts:150-190`;
  - A5 the planner's `bossDoorRewardStore` room control;
  - A6 `completionOutline` and `RailCompletionNode`;
  - A7 the `fixedRoom` outgoing kind and fixed destination chip;
  - A8 run import `occurrences.ts:95`.

## Slices

### 1. Engine: the linked door product

Build one linked-door product per source occurrence in materialization,
holding the target occurrence, the optional store key and the terminal
relation. Attach it where ordinary exits are looked up, so outgoing status,
clockwork doors and the selected spine, completeness and plan end read it
instead of searching `fixedRoomLinks`. Remove the `fixedOccurrence` outgoing
target kind where the product replaces it. `appendFixedRoomLinks` keeps
reading the canonical links: history must stay byte-equal.

Lanes: `test:engine`, `test:equivalence` and `test:engine-corpus` before and
after (byte-identical), `fixtures:check`.

### 2. Engine: one door reward store

Fold `ReplaceBossDoorRewardStore` into `ReplaceBatchRewardStore` with an
address that names the linked door; the write still lands on
`link.rewardStoreKey`. One store product (selected, choices, support) and one
`batchRewardStoreMissing` path for ordinary and linked doors (A1-A4). Move the
run import and Draft callers in the same slice.

Lanes: `test:engine`, `test:equivalence`, `test:run-import`, `test:draft`.

Independent review after slices 1 and 2.

### 3. Execution assembly

The assembler, route and doors read the linked door product. The wire and
every execution fixture stay byte-identical.

Lanes: `test:engine` (execution plan), `fixtures:check`, `test:game-module`.

### 4. Planner: linked door as a door

The Preboss's door store uses the generic door store control (A5). A linked
door renders as a one-door batch: the ordinary door chip, the Boss and
Postboss get their incoming door, and the Leave row reads as for any single
exit (A7). Screenshots of the Preboss, Boss and Postboss before and after.

Lanes: `test:planner`, `test:ui`, `test:contract`, `test:product`.

### 5. Planner: rail styles

The Boss and Postboss join the ordinary rail entries; `completionOutline` and
`RailCompletionNode` are removed (A6). A planner table keyed on the catalog
room kind supplies each styled stop's heading, style class and primary
control; it starts with Boss and Postboss. Selection, finding navigation and
focus use the ordinary rail keys. Before and after screenshots must match.

Lanes: `test:planner`, `test:ui`, `test:product`.

### 6. Consumer checkpoints and closure

Run import binds record rooms through the linked door product (A8). Lanes:
`test:run-import`, `test:run-import-heavy`, `test:draft`, one
`test:draft-corpus`, one `npm run check`. Update `AUTHORED_PROJECT_MODEL.md`,
`SIMULATION_AND_VALIDATION.md`, `STRUCTURED_EDITOR_WORKSPACE.md` and the
consumer contract docs where they describe the link's consumers; delete this
plan and `docs/investigations/BOSS_CHAIN_AS_ROOMS.md`.

No What's new line unless a slice changes something players see (slice 4's
door chips on the Boss and Postboss would).

## Tracker

| #   | Slice                            | Status  | Commit        | Lanes                                                                                                                                                                                   |
| --- | -------------------------------- | ------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Engine: linked door product      | done    | 0b2c3cac2     | test:engine 5059 pass; equivalence 135 pass (= baseline); engine-corpus 536 pass, precedence counts = baseline; fixtures:check 51 pass                                                  |
| 2   | Engine: one door reward store    | done    | 03604fb8a     | test:engine 5061 pass; equivalence 135 pass (= baseline); test:run-import 413 pass; test:draft 221 pass; test:planner 3032 pass                                                         |
| 3   | Execution assembly               | done    | 2c6e34ee5     | test:engine 5061 pass; fixtures:check 51 pass (fixtures byte-identical); test:game-module pass; equivalence 135 pass (= baseline); engine-corpus 536 pass, precedence counts = baseline |
| 4   | Planner: linked door as a door   | done    | 6ebc3cc09     | test:planner 3034 pass; test:contract 122 pass; test:ui 1189 pass; test:product 39 pass; test:engine 5061 pass                                                                          |
| 5   | Planner: rail styles             | done    | (this commit) | test:planner 3035 pass; test:ui 1189 pass; test:product 39 pass; rail screenshots pixel-identical                                                                                       |
| 6   | Consumer checkpoints and closure | pending |               |                                                                                                                                                                                         |
