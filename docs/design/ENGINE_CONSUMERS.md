# Engine Consumers

The planner engine is a platform with declared entries. This document owns who
consumes it, which entry answers which question, how a consumer builds a plan,
and how a new export is added and enforced. What the engine's products mean
belongs to the [engine guide](SIMULATION_AND_VALIDATION.md) and the
specialist authorities it routes.

## Consumers

The package graph is one direction:

```text
hades2-catalog → engine ← {draft, run-import} ← apps/planner
```

| Consumer                             | Uses the engine to                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `hades2-catalog`                     | Compile game declarations into the engine's catalog contract; it reads the contract entries only |
| `@run-planner/draft`                 | Draft a random valid route ([Draft Mode](DRAFT_MODE.md))                                         |
| `@run-planner/run-import`            | Turn a recorded run into an authored project; it publishes the run record as its own entry       |
| Planner application (`apps/planner`) | Compose, edit, display, save and publish projects ([Editor Model](EDITOR_MODEL.md))              |

The engine imports none of them. A consumer owns its own policy (Draft's
steering, the import's reading of the record, the editor's presentation) and
no game legality.

The run import owns reading the record, the moves the record prunes, and
each room's acceptance against its next entry save. Every move it searches
over, with its order and legality, comes from the engine and the catalog; a
missing answer becomes an engine query, never an importer rule.

### The Room Import Model

The import plays the record room by room. A room's turn imports it in four
stages, matching when the game decides each fact, and the walk enters the
next room only through the room the turn solved:

1. **Overview from the entry save.** Every fact the game fixes before it
   writes the room's entry save is read directly: encounters, Fields cages,
   Shop, Well and Shrine stock with its delays, layout and resources. Nemesis's
   event family, fixed as she spawns, is read from the conversation set the
   record says she spoke. Nothing in the Overview is left for the solve, so no
   later move's item is replaced.
2. **Bracket and record facts.** The walk's entry state, the next entry save,
   and the record's exact facts: trait stamps, uses, conversion charges,
   store shifts, purchases and picks.
3. **Timeline solve.** A bounded search over the engine's live verbs for the
   room, from the state the walk entered it with. The record's facts prune
   the moves, repeated states are dropped by state, and the next entry save
   accepts the result. The room's exit and door choice belong to its solve.
   Sequences that reach one exit state by different plays are reported as
   assumptions, never hidden; a room no sequence fits is reported, and its
   next entry save's verdict stops the plan. The caller bounds each pass of a
   room's search by a node budget and hears as each pass begins; a room that
   reaches it is reported as cut short, and the walk goes on.
4. **Backfill.** Facts that need the solved room, such as which of its phases
   ran, are read after its solve. Menace conversions are read here, as the
   walk leaves each visit: the solve sees none, which changes no legality and
   no acceptance. Only the gold ledger's enemy gold reads them, and it is
   guidance the import never compares.

A question is answered in its room's turn: a later room's question waits for
that room, and a room's facts are read only in its own turn, so no edit lands
in a room the walk has passed. An answer the engine can judge only where the
walk reaches its owner, such as Nemesis's reward, waits: the room's other
questions are answered first, and it is asked again. A question whose answer
is a later room's own fact belongs to that room's turn, such as the keepsake
an Echo replays at a biome's start, whose grant only that room's record shows.

A room is solved from its own facts and its exit observation: its record
room and entry state, and the next room's name, reward, Fields cages and
entry save. The run's identity, route, loadout, history and outcome are every
room's. Two pairs read further, because one room's questions are answered
by the other's facts:

- **A Hub board stay and the main room it sends to.** The board's question
  is where to go next, which its exit answers.
- **A Hub main room and its side rooms.** Where to go next lives on the main
  room's occurrence, so its visits read its stay, from the board that sent it
  to the board it returns to, or to the record's end when the run ends in it:
  its side rooms and its return. The pair is one-way: a side room reads only
  its own room.

Any other read past a room is named for its need:

| Read                                 | Need                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| The Spell last saved before a room   | The record saves the Spell and its tree only where either changed; no entry save holds the tree |
| A restored Hub stay's previous stay  | Its presses start from the slot offers that stay saved                                          |
| A Hub's first board stay's doors     | They hold every main room's first reward draw, which a later stay's press redraws               |
| A Hub's board stays through the turn | The Hub's fountain use the question asks about may have happened at any of them                 |
| A Trial's first screen, read ahead   | The Trial door's reward names the chosen god, and the engine asks it at the source's door batch |

An architecture test admits whole-record access only in the walk, the
module holding these reads, the record codec, the room view, occurrence
identity binding, acceptance, conformance and the record vocabulary.
Occurrence identities are bound by name across the whole record: they are
identities, not facts. An answer that would read a room past its fence is an
importer gap: it is undone, reported as unsupported at its question, and the
question stays unanswered, so the walk stops there as at any other. Any
other step of a turn that would read one is undone, and the plan stops at
that turn's room, reported the same way. A
record field an older recorder did not write is unanswered: the import keeps
no fallback for an older record shape.

## Entry Tiers

Each engine entry answers one kind of question. A consumer imports only these
entries, never a deep path.

| Tier                   | Entry                               | Answers                                                                                                                                           |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog contract       | `./catalog-schema`                  | What the normalized catalog declares, and static facts read from it                                                                               |
| Kernel contracts       | `./requirements`, `./reward-kernel` | The requirement and reward vocabulary declarations use, and declaration-level offer facts that need no reached state                              |
| Authored model         | `./authored-project`                | What a project persists: model, addresses, codecs, defaults, semantic commands, the Draft settings, and read-only queries over authored structure |
| Read-only queries      | `./simulation`                      | What an authored snapshot means: evaluation, assemblies, findings and readiness, the candidate session, run-state snapshots and named queries     |
| Programmatic authoring | `./authoring`                       | How a consumer builds a plan command by command: the authoring session and carrier-child completion                                               |
| Publication            | `./execution-plan`                  | The execution document published to the game module and its codec                                                                                 |
| Project migration      | `./project-migration`               | Pure document transformations a schema transition needs from engine facts; only the application's project migration imports it                    |

Only the application publishes and migrates saved projects; Draft and the run
import stop at an authored project. The catalog never reaches past the contract tiers.

## Building Plans

Two paths settle a command, and both go through edit settlement, so a
consumer never applies a structural command without its delivery, pickup and
required-action reconciliation.

- **Interactive history.** The application settles each user edit, one or
  several commands, with `settleProjectEdits` against the published assembly
  and publishes the result to history as one step. Each command settles
  against the assembly the one before it left; an edit any of whose commands
  addresses an owner [authoring readiness](SIMULATION_AND_VALIDATION.md#authoring-readiness)
  locks there is refused whole. The edit's first settlement fault is
  published beside the assembly
  ([edit settlement](SIMULATION_AND_VALIDATION.md#the-evaluation-pipeline)).
- **Programmatic building.** Draft and the run import hold one authoring
  session from `createAuthoringSession`: a cursor over the current settled
  assembly, its candidate session (prepared once per assembly), one command
  applied at a time, a restore to a saved or outside assembly, and a probe
  that runs speculative work and restores the session afterwards.

Applying a command either keeps the settled assembly or refuses it with one of
four kinds:

| Refusal      | Meaning                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------- |
| `command`    | The command authority refused the command before anything was evaluated                     |
| `rerollPool` | A new reroll spend the fixed pool cannot pay, judged once the edit is evaluated             |
| `unchanged`  | Settlement left the authored project as it was                                              |
| `newFinding` | Under the stricter admission, the edit would add a finding the assembly did not have before |

A new finding is one whose code and semantic origin the earlier assembly
lacked; an owner whose evidence changed is not new. A refusal leaves the
session where it was.

Faults are engine defects, never authoring outcomes. A settlement fault rides
beside the applied assembly and is kept as settlement returned it; Draft and
the import keep the command and report the fault: the import as a report entry
at the fault's owner, Draft in its drafted result beside the commands the plan
kept. Any other contract error
raised after evaluation is thrown, not converted into a refusal.

## Alternatives and Hypotheticals

A consumer asks the engine what is possible; it never decides it.

- Alternatives come from the candidate session and the named queries over an
  exact assembly. A consumer never builds simulation state, calls a
  requirement check directly, or re-derives chronology, keepsake, level,
  inventory or reward-store facts from its own reading of the project.
- Run-state facts a consumer needs come from engine queries: the snapshot an
  assembly published at a checkpoint (undefined where coverage did not reach
  it), the held keepsake ranks, the trait inventory and the reward stores'
  contents at a snapshot, the keepsakes after the current keepsake advances,
  a level-resolution
  screen's guess at the screens a reroll replaced, and the gold ledger's
  run-start gold, purchase prices with the balance before each and the
  chance that balance covers the price, and each room's gains (estimated enemy,
  urn and Medea gold among them, each named by the room action that paid it
  where one did), spending and balances (unavailable past coverage).
- What a consumer may place in a room comes from the
  [live room](ROOM_LIFECYCLE_MODEL.md#live-at-a-point): the pickups and
  objects live at each gap through the walk's frontier, each with its verbs
  and the commands that perform them there. Draft places each required
  pickup at the earliest gap the live room offers it and every other
  required row by the engine's next required placement, the same query
  collecting a room's required items plays forward with. The run import
  collects a room's required rows through that collection.
- Which entered hosts each resource family can take, and the previous-run
  tool flags that would admit a refused one, is a query over the walk;
  Draft's essence placement reads it.
- Which reward each door of a Clockwork exit decision derives, the forced Goal
  or a reward counted toward it, is a query over authored structure; Draft's
  Goal steering reads it.
- How each action of an evaluated room or Hub is told, its verb, subject and
  qualifiers, is a pair of queries over the assembly: one per room, keyed by
  row, with its door choice, and one per Hub in stay order. The engine owns the
  verb vocabulary; the [room guide](EXECUTION_PROTOCOL.md#room-guide) publishes
  the same phrases and describes the verbs and subjects. A room action no
  roster holds yet says the verb its kind performs. The planner's Timeline
  reads them for every row's verb and for the NPC, object, switch and door
  it names, keeping its own words, names and icons.
- Hypothetical questions are engine-owned queries; the consumer supplies only
  its choice policy or its observation:
  - **Carrier-child completion** authors every selected-outcome child an offer
    raises from that child's engine domain, taking the first value that
    settles. The consumer's choice orders each domain, says which traits a
    child may add to the run, and which it prefers; preference reorders a copy
    of the ordered values. The import takes engine order; Draft its seeded
    order and steering.
  - **Route-start trait requirements** judge a trait's loadout-decidable
    requirements against the traits held at the reached route start plus a
    consumer-assumed set, and name the requirement kinds the route start cannot
    decide. They also publish the held traits with their counts and the cores a
    god's fresh first offer holds. Draft's static basket refusals read them.
  - **Observed encounters** invert a phase as a played run saw it into the
    customization that replays it, or the reason none does
    ([Encounter Preparation](ENCOUNTER_PREPARATION.md#generated-composition)).

## Adding an Export

An export exists for a consumer that needs it now.

- Name its owner (the engine authority whose policy it answers), its tier
  (which entry), and its primary test beside that owner.
- Prefer a named query that answers the consumer's question over exposing the
  internal state or helper the engine uses to answer it. Wrap a capability
  rather than exporting a free function that needs engine context the
  consumer would have to assemble.
- Land the export in the same commit as the consumer that first imports it; an
  export-only commit is not a slice.
- A consumer's own reusable product (the run record) is published by that consumer's package, not by the engine.

## Enforcement

- **ESLint** bans, by import specifier, for each consumer package's source
  and tests, planner application, platform and deep engine imports and the
  catalog implementation in source (tests may construct a catalog). Draft and
  the run import additionally may not import each other, and the engine may
  import none of its consumers.
- **The planner's package boundary architecture test**
  (`apps/planner/test/architecture/packageBoundaries.test.ts`) owns relative
  escapes and dependency direction: every engine specifier is a declared
  entry, the relative imports of every package and the application stay inside
  their own root, the package graph follows the direction above, and every
  import is a declared dependency. The pure package import graph test keeps
  each consumer package's source free of runtime import cycles.
