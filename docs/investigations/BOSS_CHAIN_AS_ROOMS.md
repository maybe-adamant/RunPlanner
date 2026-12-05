# Boss chain as rooms

Status: parked until after the release that ships schema 105 (owner,
2026-12-05). The owner approved a major schema bump (106.0) for it; whether it
is implemented then is still the owner's call. The doors-step correctness fix
it was designed with lands separately, before the release, with no schema
change.

## Question

Should Preboss → Boss → Postboss stop being joined by the `fixedRoomLinks`
relation and become ordinary rooms with exit decisions, so that adding a
Preboss adds only the Preboss and the user sets its exit (the Boss its only
valid target), and likewise Boss → Postboss?

Motivation: these rooms keep gaining room features (exits, stores), and every
such feature needs a side path for the links. The change is consolidation: it
fixes no known bug. The doors-step fix removes the last behavioural difference
between these rooms and others; after it, the links are plumbing only.

## Game evidence

Paths are relative to the game's `Scripts/` folder.

- Preboss → Boss and Boss → Postboss are `LinkedRoom(s)`
  (`RunLogic.lua:803-822`); Rivals is eligibility among `LinkedRooms`, and
  `RequiresLinked` rooms are eligible only through the link
  (`RunLogic.lua:972-975`). Prebosses: F `RoomDataF.lua:1925`, G
  `RoomDataG.lua:426`, H 1273, I 798 (single `LinkedRoom`), N 2030, O 850,
  P 751, Q 1141. Boss → Postboss: F 2028/2284, G 637/859, H 1473/1693,
  O 1002/1217, P 993, Q 2028. `I_Boss01` → `I_PostBoss01`
  (`RoomDataI.lua:1259-1260`) is not modelled; the route declares a null
  Postboss.
- Postboss → next biome is `NextRoomSet` (F→G `RoomDataF.lua:2542`, likewise
  G→H, N→O, O→P, P→Q); `H_PostBoss01` uses `LinkedRoom = "I_Intro"`
  (`RoomDataH.lua:1880-1882`).
- These rooms run the ordinary door machinery: `UnlockRoomExits` returns early
  only with no offered doors and no `UnlockWithoutDoors`
  (`RoomLogic.lua:3798`); `DoUnlockRoomExits` creates the room behind each door
  (3905-3925), draws store and reward (3938-3961), then readies switch, Well,
  Pool and Shrine (4036-4078).
- Dream: `Dream_PostBoss` has `UnlockWithoutDoors` (`RoomDataDream.lua:110`)
  and a scripted exit (`DreamRunLogic.lua:102-110`); the Dream Boss unlock is
  taken over by `CheckDreamBiomeCompletion` (`RoomLogic.lua:3787`,
  `DreamRunLogic.lua:63-81`), which leaves straight to the next Dream biome or
  ends the run. Needs an in-game check.
- Door rerolls read the target room's `NoReroll` (`RoomLogic.lua:4126`); Boss,
  Postboss and `P_Intro` are `NoReroll`, so no reroll rows appear.
- Catalog: every Preboss, Boss and Postboss declaration has one exit
  (`exit1`), except `Dream_PostBoss` and `N_Hub` (none); none declares
  additional exits (no Chaos or Contract exit). No catalog change is needed.

## Proposed model (106.0)

- Delete `fixedRoomLinks`, `FixedRoomLink`, `fixed-room-links.ts`,
  `CanonicalFixedRoomLink` and every `snapshot.fixedRoomLinks` read.
- A Preboss or Boss may own an `ExitDecision` with the occurrence as source:
  the Preboss's `exit1` targets the resolved Boss (`resolveCompletionBoss`,
  Rivals by rank); the Boss's `exit1` targets the route-position Postboss, or
  nothing where that is null (I, Q, the fourth Dream biome). Selection
  `derived`, `batchState` null. A "linked source" host policy in
  `topology/query.ts` beside `ordinaryTargetAuthoringEligibility`; no layout
  progression, ordinary bounds or takeover apply.
- Store: the Preboss decision's store is `authoredBaseStore{key | null}` where
  the Boss takes an authored store and the layout lists store keys (G, O, P,
  Q), else `none`; the Boss decision is always `none`. The boss-door store is
  already addressed as the Preboss's batch store (`completeness.ts:185-220`,
  `takeover.ts:209-245`), with the same finding (`batchRewardStoreMissing`)
  and policy source (`bossDoorRewardStorePolicyForLayout`,
  `topology/query.ts:109-130`). `ReplaceBossDoorRewardStore` folds into
  `ReplaceBatchRewardStore`.
- Occurrence IDs: command-created linked targets keep
  `<preboss>:boss` / `<preboss>:postboss`; remove and re-add keeps identity;
  the migration renames nothing.
- The Postboss gets no authored decision: its door leads to the next biome's
  start, already the Overview's start choice (a cross-biome target would break
  per-biome topology ownership). Terminal Boss and Postboss stay
  `routeBoundary`.
- Hub biomes: the completed-Hub exit still holds `N_PreBoss01`; the Preboss
  then owns its own decision. `I_PreBoss02` stays an ordinary peer.
- History must stay byte-equal: linked generation appends no `roomCreated` or
  ledger events.

## Commands

- Selecting a Preboss (`CreateTarget`, `SetExitSelection`, takeover,
  `ReplaceWithHubDecision`) adds only the Preboss; `CreateTarget` /
  `SetExitSelection` on its `exit1` adds the Boss; the same at the Boss.
- Unselecting or replacing a Preboss uses the generic reanchoring and impact
  prune; the completion-chain special cases (`completionChainForSelection`,
  `removeCompletionChainForSelection`, `reconcileCompletionChain`,
  `appendCompletedHubChain` chain part) go. A compatible Preboss replacement
  keeps the decision; the store key is re-checked against the new Boss.
- A Rivals change still reconciles the Boss game name in place.
- An unset exit is an ordinary frontier finding; a plan end at a Preboss or
  Boss never requires its exit and still publishes `terminal`.

## Consumers

- Engine (~34 files, ~176 references): model/codec/query, decoding
  coordinator (becomes linked-host validation), topology commands, biome
  materialization, history composition and chronology, progressive cut and
  completeness, plan end, outgoing (`fixedOccurrence` target kind removed),
  execution assembly. The plan wire is unchanged apart from the schema header:
  a linked decision publishes as `fixed` with `resolvedSharedRewardStoreKey`
  as today (`assembly/doors.ts:76-124`).
- Planner: source index, biome semantic assembly (keep `nextBiomeIntro` and
  `routeBoundary` only), occurrence facts, door summary, inspector node,
  decision workbench (the generic decision editor serves the new exits).
- Run import: `occurrences.ts` and `topology.ts` issue `CreateTarget` for Boss
  and Postboss, placed by the record's next room name.
- Draft: no references by name; its generic `createTarget` needs the two extra
  steps.
- Game module: `protocol/decoder.lua` hard-codes `SCHEMA_VERSION = 105`; it
  becomes 106 and ships with the planner.
- Docs: `AUTHORED_PROJECT_MODEL.md`, `GAME_GENERATION_RULES.md`,
  `SIMULATION_AND_VALIDATION.md`, `ROOM_LIFECYCLE_MODEL.md`,
  `EXECUTION_PROTOCOL.md`, `CATALOG_MODEL.md`, the biome docs, schema README.

## Migration 105 → 106

- The 104→105 step imports the live engine
  (`apps/planner/src/persistence/project-104-to-105.js:1-15`). Once the engine
  decodes 106 it cannot parse its own 105 output, so 104→105 becomes a bare
  lift and the new 105→106 step takes over the engine-dependent work (the same
  re-homing commit 095017db1 did for 103→104). This is the main risk.
- For each biome topology and each link (S, T, k): append
  `ExitDecision{source: occurrence S, normal: batch{rewardStore, batchState:
null, targets: [{exitKey: 'exit1', occurrenceId: T}]}, selection: derived}`
  — Preboss → Boss store `authoredBaseStore{k ?? null}` where the Boss takes
  an authored store, else `none`; Boss → Postboss `none`. Drop
  `fixedRoomLinks`. IDs unchanged; decision order follows link order.
- Nothing becomes impossible; the new decoder rejects a Preboss/Boss decision
  whose target is not the resolved Boss/Postboss.
- `PROJECT_DOCUMENT_SCHEMA_VERSION` 106, revision 0; game-module constant 106;
  regenerate execution fixtures; checkpoint/route fixtures through the
  migration tool.
- The owner chose 106 over folding into the unreleased 105, so dev-built 105
  saves keep loading. The migration chain is expected to be pruned around 1.0.

## Slice order

1. Engine, migration and fixtures as one slice; history byte-equal, no
   semantic movement expected (`test:engine`, `test:schema:migrate`,
   `test:catalog-entries`, `fixtures:check`, `test:equivalence`,
   `test:engine-corpus`).
2. Planner with the engine (`test:planner`, `test:ui`, `test:contract`,
   `test:product`).
3. Run-import checkpoint (`test:run-import`, `test:run-import-heavy`).
4. Draft checkpoint (`test:draft`, one `test:draft-corpus`).
5. Game module constant (`test:game-module`).
6. One `npm run check`; an independent review after the engine slice.

Hazards, ranked: the migration re-homing; the "Preboss/Boss end has no batch"
and plan-end wire rules; Preboss Shop purchase bounds keyed on
`generatesOutgoing` (do not flip the flag); ledger/history drift; the two
extra `createTarget` steps in Draft and the importer.

## Open questions (recommendations)

1. Exits asked, not filled — yes (one candidate, one click).
2. Postboss and terminal Boss keep a derived next step with no decision — yes.
3. Keep the `:boss` / `:postboss` IDs — yes.
4. Plan end at a Preboss or Boss publishes `terminal` — yes.
5. Anything else to bundle into 106 — none known.
6. In-game checks: the Dream Boss's forced leave and doors step; which return
   door object the Ephyra side-room maps place (`EphyraExitDoorReturn` in the
   catalog versus `N_SubRoomDoorReturn`, `ObstacleDataN.lua:429-449`).

## Ephyra side rooms (answered)

Side rooms already have their door back, modelled as the hidden return door
(`phantomExit`). The game's return revisits an existing room
(`ReturnToPreviousRoom`, `RoomLogic.lua:826-838`), not a new one; as an
`ExitDecision` it would form a cycle the topology forbids and invent a choice
the game does not offer. The doors-step fix moves that door's creation to the
side room's Doors open, where the game creates it.
