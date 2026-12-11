# Room Lifecycle Model

## Purpose and Authority

This document defines the ordered single-room lifecycle that turns one entered
Room Occurrence into a canonical history fragment. It owns the semantic timing
of room preparation, entry, encounters, counter effects, room-owned offer
generation, reward acquisition, outgoing-door generation, purchases,
room-history commit, and exit, and the ordering semantics of the occurrence's
Room Action order.

[Game Generation Rules](GAME_GENERATION_RULES.md) owns how an outgoing batch
selects and creates its targets. [Reward Model](REWARD_MODEL.md) owns what
offers and acquisitions mean. [Encounter Preparation](ENCOUNTER_PREPARATION.md)
owns how encounter phases resolve and record before entry. [Simulation and
Validation](SIMULATION_AND_VALIDATION.md) owns how the simulator composes room
fragments, folds their events into ledgers, and reports findings. Concrete
biome documents own exceptional local phases and select the lifecycle profiles
used by their rooms.

The lifecycle is catalog-derived simulation behavior. It is not persisted UI
state and is not an execution script authored by the user. The separation
between target generation, entry, acquisition, outgoing generation, encounter
counters, room-history commit, and biome reset is verified against the game;
the [room action audit](../audits/rooms-and-routes/ROOM_ACTION_ORDER_GAME_DATA_AUDIT.md)
owns the source inventory and call sites. This document owns the normalized
semantic boundaries derived from that evidence. Biome authorities verify that
each special room selects an accurate profile, and a new profile is not closed
until its ordering has a game-data audit and a canonical fixture
([checklist](../../CONTRIBUTING.md#lifecycle-seams-and-profiles)).

## Overview

```mermaid
flowchart LR
  prepare["Prepare"] --> enter["Enter"]
  enter --> encounters["Encounters and<br/>offer points"]
  encounters --> generate["Generate outgoing batch"]
  generate --> commit["Commit"]
  commit --> exit["Exit"]
  exit -. "selected target" .-> prepare
```

- [Prepare](#lifecycle-operations) resolves encounter phases and entry-time
  inventory from the predecessor's committed history.
- [Encounters and offer points](#encounter-phases) start, complete and apply
  end effects; room-owned offers and acquisitions settle at their points.
- [Generate outgoing batch](#core-model) freezes the next doors and their
  offers from the history visible at that point.
- [Commit and exit](#counter-and-cache-timing) advance depth caches and hand
  control to the already-generated selected target.

Within this skeleton the occurrence's [Room Action order](#room-action-order)
places purchases, pickups and interactions within their bounds.

### Key terms

| Term                                                  | Meaning                                                                                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [Lifecycle profile](#canonical-lifecycle-profiles)    | Reusable declaration deriving one entered room shape's ordered operations                                                     |
| [Operation](#lifecycle-operations)                    | One member of the closed vocabulary that expresses observable game ordering                                                   |
| [Effect](#operations-effects-and-events)              | A typed state transition a declaration activates while an operation runs                                                      |
| [Event](#operations-effects-and-events)               | An immutable room-addressed fact emitted after an effect applies                                                              |
| [History fragment](#history-views-and-composition)    | The event sequence produced by executing one profile against one entered room                                                 |
| [Outgoing-generation checkpoint](#core-model)         | The point at which the next batch is evaluated and permanently materialized                                                   |
| [Preparation history](#history-views-and-composition) | Post-predecessor-commit state, later than the predecessor's outgoing generation, that selects entry-time phases and inventory |
| [Entry history](#history-views-and-composition)       | State after preparation and entry, before room-local encounter or acquisition effects                                         |
| [Exit history](#history-views-and-composition)        | State after every local acquisition and exit effect, threaded into the picked target                                          |
| [Doors open](#lifecycle-operations)                   | The player-facing Cleanup interval that begins when a continuation becomes usable                                             |
| [Room Action order](#room-action-order)               | The occurrence's one persisted chronology of purchases, pickups and interactions                                              |
| [Room stages](#room-stages)                           | Overview, Timeline and Exit: the three ordered stages in which an entered room settles                                        |

## Core Model

A generated target and an entered room are different semantic objects in time.
The predecessor creates the target occurrence and resolves its incoming reward
offer. Only the picked target is later entered and executes a room lifecycle.

```text
source room reaches outgoing generation
  -> create every target occurrence in physical exit order
  -> resolve every incoming target offer
  -> complete any remaining source-room operations
  -> leave through the selected target
      -> execute that target occurrence's room lifecycle
```

The lifecycle is an ordered transition over immutable simulation state. Every
operation reads the state produced by earlier operations and returns the next
state plus zero or more canonical events. No later operation rewrites an event
or generated target that already exists.

The critical rule is:

> An outgoing batch is validated and materialized from the exact history visible
> at its generation operation. Later acquisitions never retroactively change
> that batch's room identities, rewards, offer projections, or legality.

This freeze also governs progressive retention. If the first blocking region
occurs in a picked target's acquisition or later room lifecycle, the
already-generated batch remains one complete source-owned product, including
unpicked peers and their incoming offers. The blocked child remains a repair
contact, but its unresolved effect does not enter history and cannot make a
later target or decision assessable. If the block occurs during physical batch
generation, retention stops at the reached physical prefix and keeps only the
bounded repair contact at the blocking target; later targets have not yet been
generated. These are two views of the same lifecycle boundary, not a second
history or a rule-specific exception.

Preparing the next entered room also starts its empty current-room use record.
Current-run and biome-use records persist. This reset occurs at preparation,
before an entered WorldShop materializes its inventory, because that room is
already the game's current room at that point.

## Ownership

| Concern                                                 | Owner                             |
| ------------------------------------------------------- | --------------------------------- |
| Ordered room operations and their state visibility      | Room lifecycle profile            |
| Concrete room, envelope-slot, encounter, and exit facts | Room Declaration                  |
| Encounter counting and phase-local effects              | Encounter/phase declaration       |
| Target structure and outgoing batch attachment          | Biome layout                      |
| Biome transition resets                                 | Route/biome layout                |
| Incoming and room-owned authored reward values          | Room Occurrence leaf state        |
| Acquisition roles emitted at lifecycle points           | Reward producer/type declarations |
| Counter and ledger effect implementations               | Pure simulator registries         |
| Event folding and possibility support                   | Simulator                         |
| Legality at an operation's pre-state                    | Validator                         |
| Rendered controls and sequencing explanation            | Editor projection                 |

The simulator must not switch on a concrete room name to reconstruct ordering.
The editor must not persist lifecycle operations or history snapshots.
Application and React code may label and group lifecycle facts, but must not
position a semantic boundary by comparing display labels, biome names, or
incidental numeric action ranks when the profile or roster already owns the
relevant bound or checkpoint relation.

## Lifecycle Operations

The operation vocabulary is deliberately small and closed. Each boundary is
**exact** (a directly observable game-state transition), **grouped** (a
closed ordered sequence treated as one operation) or **derived** (an interval
or capability implied by game state rather than one callback). The table
describes semantic visibility, not elapsed time or presentation callbacks; an
effect belongs at the earliest operation after which a supported game rule can
observe it.

| Operation or seam                                         | Kind                               | Observes                                                 | Meaning, effects and emitted facts                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepareRoom`                                             | Grouped                            | Post-predecessor-commit history                          | Resolves encounter sequence, optional phase support and other entry materialization; consumes the room and incoming reward already attached to the chosen door rather than regenerating them                                                                                                                                                   |
| `materializeOfferPoint`                                   | Grouped with preparation at entry  | The operation's current state                            | Resolves room-owned offers—entry-generated shop inventory, O reward wheels—consumes bags and applies offer projections; never an incoming door offer                                                                                                                                                                                           |
| `enterRoom` (editor **Room entered**)                     | Exact                              | Prepared room state                                      | The target is already current and its entry-time preparation exists; emits appearance/current-room facts. Excludes predecessor commit and target generation                                                                                                                                                                                    |
| `spawnRequiredObjects`                                    |                                    | Entered-room state                                       | Emits declaration-owned required-object spawns and activates their exit blockers                                                                                                                                                                                                                                                               |
| `startEncounter(phase)` (editor **Encounter**)            | Grouped around an exact transition | State before the declared phase                          | Begins the closed mandatory start sequence and ends with the encounter active; emits occurrence/start and increments declared encounter-depth axes. A required pre-combat choice may share the sequence only when no unrelated player action can interleave                                                                                    |
| `completeEncounter(phase)` (editor **Combat ended**)      | Exact checkpoint                   | State after the phase's combat or noncombat work         | Completion identity, encounter-local offers and phase blockers settle, even for noncombat, Fig Leaf-skipped and end-effect-suppressed phases; releases phase-local blockers. A Timeline boundary only where a ready wait separates it from **Encounter ended**                                                                                 |
| `encounterEndEffectsApplied` (editor **Encounter ended**) | Distinct effect checkpoint         | State after completion and any intervening required work | The visible boundary; end effects follow completion at once, or, where the encounter waits for the room to be ready, after the required rows its fight spawned. Suppressed phases keep the boundary without the effect event                                                                                                                   |
| `completeRequiredObjects`                                 |                                    | State after the declared required-object work            | Emits paired completion facts and releases the corresponding blockers                                                                                                                                                                                                                                                                          |
| Required-object barrier cleared                           | Derived                            | Room Action dependencies and fixed roster checkpoints    | No authored clear-barrier action: required object and encounter completion change the inputs until the fixed next transition becomes available                                                                                                                                                                                                 |
| `advanceProducer(point)`                                  |                                    | State at the producer's named point                      | Advances an already-resolved producer, emitting its acquisition roles; projects loot/use history and updates acquisition-driven counters. Never regenerates an offer                                                                                                                                                                           |
| `generateOutgoingBatch`                                   | Exact internal checkpoint          | Current state at the doors opening                       | Only in a room with doors, as they open: creates targets sequentially, resolves incoming offers, consumes counted bags and applies offer projections. Target identities and incoming rewards are then frozen. Not a player-facing row                                                                                                          |
| `exitUsable` (editor **Doors open**)                      | Exact event; derived interval      | Roster checkpoint                                        | Every room emits it as its exits unlock, generated doors or not. Anchors the Cleanup interval: begins when required work is resolved and a door or equivalent continuation is usable. Required actions cannot follow it; eligible optional actions may occur on either side and do not mutate the frozen batch; using the continuation ends it |
| `settleAcquisitionPoint(point)`                           |                                    | Already-generated outgoing batch plus active inventory   | Executes the exact active Room Action acquisition references assigned to this point                                                                                                                                                                                                                                                            |
| `commitRoom`                                              | Exact                              | State after supported room-local work                    | Appends declared room history, recomputes depth caches, advances the route ordinal and records entered-store policy before the selected target prepares; distinct from the earlier moment exits become usable                                                                                                                                  |
| `exitRoom`                                                | Grouped transfer                   | Committed source state plus selected generated target    | Closes the fragment and hands the already-generated target to preparation and entry; does not choose or regenerate it                                                                                                                                                                                                                          |
| `roomDeparted` event                                      | Exact                              | Native `LeaveRoom`                                       | One per door use: after each non-Hub first `roomExited`, at each Hub departure after its fountain use, and at each restored main-room departure. Departure clocks advance here, not at `roomExited`                                                                                                                                            |

The editor boundary order describes semantic visibility, not a literal call
stack. **Doors open** is the one player-facing final-room interval. Outgoing
generation and `exitUsable` remain distinct engine facts because candidate
history and required-object validation need their exact positions, but neither
is a separate rendered row, and the timeline must not imply that an optional
cleanup action is required before leaving.

A plan's end room ends at its Leave point: it settles its whole Timeline,
including the doors opening with its authored doors (none when it authors
none) and the actions after them, then commits and exits, so its Shop close,
resource element grants and `beforeRoomExit` Run State exist. No exit is
selected and it records no `roomDeparted`; effects that would land later
(pending deliveries, Steady Growth and Embryo cycles, unspent rerolls) are
untracked after it. A Hub stay ended inside a visit records no departure after
that visit.

Two grouped operations compose encounter sequences:

- `runEncounterSequence` executes every already-prepared active phase of one
  Encounter Envelope in declaration order, emitting start, definition-owned
  depth advancement and completion for each phase. H uses it for the passive
  Fields phase followed by the active cage prefix; cage offers and
  acquisitions remain separate local producers.
- `runRewardEncounterSequence` adds declaration-owned phase offer points around
  that sequence. For every selected O ShipCombat phase that declares an offer
  point it emits the phase offer at the phase's **Wheels open**, right after
  the previous phase's end effects and before the pickups the wheel's choice
  waits on, and the picked acquisition after completion. Intro has no offer: the ordinary Intro
  definition is non-counting, while a selected Heracles Intro increments
  encounter depth once. Combat1 and the conditionally selected Combat2 each
  increment encounter depth once, materialize one complete active wheel, and
  acquire only its selected offer. The executor receives the selected phase
  prefix and rejects a non-prefix selection or the omission of a required
  phase.

History exposes both materialization and acquisition checkpoints for each
phase offer point. Reward simulation evaluates all active offers at the former
state, consumes only the picked offer at the latter, and resolves the room's
outgoing store from the final active wheel. The acquisition event also records
that wheel's selected store in entered-store history before a later phase or
room can evaluate reward-ratio support, so a two-wheel room contributes two
ordered store entries; dormant wheel capacity emits no lifecycle or
store-ledger event. A wheel candidate replay projects the acquisition
checkpoint the history lacks, its phase's fight run once from the wheel's
generation point: Wheels open for a wheel whose choice the walk has not
reached, where the room's reached history ends for a dormant one.

Do not introduce an unrestricted callback or event DSL. Add or split an
operation, effect, or event kind only when audited game behavior has an
observable distinction that the closed vocabulary cannot represent correctly.

### Operations, effects, and events

```text
RoomLifecycleProfile selects an operation
  -> operation reads its exact pre-state
  -> declarations select applicable typed effects
  -> simulator applies each effect
  -> immutable RoomLifecycleEvents record what occurred
  -> next operation receives the resulting state
```

A profile is a normalized reusable declaration; rooms select one through their
declaration or template/encounter composition, and bounded authored phase
choices may select operations within it without authoring the operations. An
effect is activated by its owning declaration; the profile determines when it
can run. An event is addressed to the room (fixed-linked rooms use their
occurrence address), folded into ledgers and retained as ordering evidence. An
operation may emit zero, one, or several events.

For example, `startEncounter(main)` does not hard-code counter arithmetic into
a one-phase room profile. It resolves the already-prepared concrete encounter
definition and, when that definition counts, applies the room, biome, and
route encounter-depth effects. Likewise, `commitRoom` applies the Room
Declaration and layout's commit policy rather than incrementing every depth
axis. A biome reset is a later layout transition effect, not a hidden part of
an arbitrary room profile.

The effect families are room preparation and resolved encounter-sequence
facts; room appearance and current-room facts; required-object spawn and
completion; encounter occurrence, start, completion, end-effect application
and counting-depth changes; room creation, offer, counted-bag and
offer-projection changes; concrete acquisition and acquisition-driven
counters; shop purchase and active-option changes; room-history commit,
depth-cache and route-ordinal changes; and biome transition resets outside the
completed room fragment. Effect and event kinds use closed registries with
strict normalization: an unknown kind is a catalog or construction error, not
a silent no-op.

## Encounter Phases

[Encounter Preparation](ENCOUNTER_PREPARATION.md) resolves and records every
active phase at `prepareRoom`. Phase structure prepared before entry reads
preparation history; a counter increment from an earlier phase cannot
retroactively add another phase.

`encounterStarted` applies only the resolved definition's encounter-depth
effect. `encounterCompleted` stays at its declared later lifecycle point.
`encounterEndEffectsApplied` follows that completion only for a resolved phase
whose declaration permits the game's end effects. An encounter whose script
waits for the room to be ready (`WaitForNextEncounterReady`: every O Ship
phase) lets required post-combat interactions intervene: its completion is
**Combat ended**, which makes them available, and its end effects apply at
**Encounter ended**, once they are taken. Combat ended is a Timeline boundary
only where it is a moment of its own, as Combat stands apart from Encounter
only where a gate stands between them; elsewhere the fight is over at
Encounter ended. The event is absent for noncombat and
`skipEndEncounterEffects` phases; Fig Leaf's skipped execution does not by
itself remove it. The completion itself records which case holds: end effects
applied at once, deferred past those interactions, or none. The walk also
publishes each ranked action it reached, settled or stopped at, with where it
reached it, so coverage never infers reach from the Timeline's boundaries. N entered side-room
occurrences execute their own preparation and lifecycle in authored
`enteredOrdinal` order before the corresponding parent restore. The same
ordered history therefore supports ordinary rooms, O/P/H multi-phase rooms,
and N side-room occurrences without a second encounter engine.

**What starts an encounter.** Every encounter starts either automatically
or right after a placed trigger row. It starts automatically at room entry,
or at the previous encounter's end: an ordered multi-encounter room's next
encounter and a Ship phase's next Wheels open follow that end with no row
between them. Otherwise it starts right after its trigger row: the Opening or
Devotion pickup, the wheel choice or the cage Unlock, and its Encounter and
Combat markers stand right after that row, so moving the row moves them and
the fight. A challenge switch press and a locked-door press begin and start
their fight, a press fight outside the room's envelope, at once: its merged
Encounter and Combat marker stands right after the press, after Doors open. A
press fight never runs end effects, and the walk runs it as the press's own
phase events. Eris's talk starts no fight. The Timeline names that row as the
trigger of each marker it starts and that stands right after it; a marker
whose row is unplaced, or ranked where the marker cannot follow it, names
none, and an automatic start, an encounter's end, Wheels open and Doors open
never do.

**Noncombat and Story encounters.** The game still records and runs a Story
encounter through `StartEncounter`, but its `EncounterType = NonCombat` skips
combat start/end effects. The planner preserves the encounter identity,
history, NPC interaction, trait offer, and any exact pickup timing while
omitting the player-facing Encounter and Encounter ended boundaries. The
same applies to all `nonCombat` phase kinds; only `combat`, `miniboss`, and
`boss` phase kinds render a combat spine.

The Nemesis random event is the exception: Nemesis is a required room object
that keeps the exits locked until answering her resolves the event (a trade's
choice, the free item, or the contest's timer), so her interaction ends that
encounter. Its phase has Encounter and Encounter ended boundaries, the
interaction inside them, its [outcome](#encounter-outcome) right after the
interaction, and the event's result pickup after the end. In Fields
the Passive event orders among the cages by its interaction, each boundary
directly around it. The boundaries only shape the Timeline and row
positions: no encounter start or completion is executed for a Fields Passive
event, and its history is unchanged.

### Encounter outcome

Each fight has three events. **Encounter started** holds only what belongs
at its start: Fig Leaf, which the game rolls before enemies spawn; a skip
short-circuits the fight, so no outcome follows. **Encounter outcome** holds
how the fight ended: the Aetos wave, the Gorgon condition, the Nemesis bet,
the answer or result of a Nemesis trade or contest and Anomaly cleared; her
free item is given, with nothing to choose. **Encounter ended** is a pure
event announcing what spawns from the outcome; each spawned item settles on
its own row. In a Boss room, **Boss defeated** is the outcome, with Judgment
and Crystal Figurine.

The outcome is the walk's encounter completion (for a Nemesis event, the
interaction that ends it), published as a lifecycle structure point and
Timeline boundary between the phase's start and end wherever the phase could
host a choice or the room authors one; it changes no plan wire. The walk
reads each choice there: the Aetos wave is assessed against the biome's
earlier completed fights and the Gorgon condition against the state at the
completion, both ineligible after a Fig Leaf skip. Aetos and the Gorgon
condition default to nothing happening (no appearance; the condition not met,
so the encounter plays normally and Athena appears only when it is met). The
Nemesis bet, her trade's answer or contest's result and Anomaly cleared are
[asked](AUTHORED_PROJECT_MODEL.md#asked-outcomes-and-filled-draws): an
unanswered one, like an invalid choice, stops the walk at the outcome, never at
the start. At most two
choices share one outcome (Aetos and the Gorgon condition); a Nemesis, Anomaly
or Boss outcome stands alone. An engine query publishes, per entered room,
each outcome that hosts an eligible choice or an authored value (which never
vanishes); a skipped fight's outcome hosts only such authored values.

**Automatic outcomes.** Fixed automatic outcomes (Steady Growth, Transcendent
Embryo, Judgment, Crystal Figurine) settle at their seam and are never
reorderable Room Actions: Judgment and Crystal Figurine at a non-final Boss's
Boss defeated seam, the [timed outcomes](TRAIT_OFFERS.md#timed-outcomes) at
encounter end. At a Boss the boss seam settles first; the encounter-end
checkpoint then settles its effects before it publishes pickups created by
matured clocks. The
[scheduled-outcomes audit](../audits/rooms-and-routes/SCHEDULED_AND_AUTOMATIC_TIMELINE_OUTCOMES_AUDIT.md#one-end-of-combat-order)
owns the full end-of-combat order and the Personal Loan and Steady Growth
contacts.

## Room Stages

Each entered room settles in three ordered stages, and each settles before the
next starts:

| Stage    | Question                                   | Contains                                                                                                                                                                                                   |
| -------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview | What is the room and what does it contain? | Everything fixed on entry: every phase's encounter identity and customization, and Shop, Shrine, Well and Contract inventory. The room's own door reward was generated with its source room's doors.       |
| Timeline | What happens in the room?                  | Ordered room actions, encounter banners naming each phase with its per-encounter events, acquisitions, purchases, refills, deliveries, and the doors opening, which settles the door offers at that point. |
| Exit     | Where to go next?                          | The door selection, then the room's exit work (pending Shop completion, resource element grants, the `beforeRoomExit` snapshot). The source room exits before anything in the next room is prepared.       |

The native order is the previous room's exit work, then the next room's content
generation, then room setup, so an Overview product reads only entry state; one
that reads a Timeline product is a modelling error. The doors opening is a
Timeline fact of the source room: the door offers settle when the doors open,
usually at the room clear, and later Timeline actions (purchases, digging,
Shrine and Well use) follow it without changing the frozen batch. The
Timeline's Doors open row is where those offers are authored and its last row
where the exit is picked; neither moves their chronology.

A picked host's resource placements are fixed on entry, so their legality is
an Overview fact; the element a legal placement grants is exit work.

Every phase's encounter identity and composition are fixed on entry from
predecessor state and earlier phases' records, including Ship phases (whether
the optional Combat 2 plays), P's two phases, Fields Passive and cages, NPC
encounters and introductions; the Nemesis random-event family is part of that
identity. Her family is read from the state she spawns in: a family that state
cannot queue (her damage trade while the hero holds the Demeter hit shield,
her boon trade without a sellable god boon) is the event's Overview finding,
and a damage trade whose shield is picked up before she is answered is her
interaction's finding, since the game draws her event again there. The Timeline keeps each phase read-only at its start and end, the
order it controls (Fields cage order, Ship phase seams and wheel picks) and the
events decided in the encounter: Fig Leaf at its start (including P's
pre-combat cascade, which suppresses execution without changing the recorded
identity), NPC trait offers, the Nemesis response, the
[outcome](#encounter-outcome) choices (Gorgon, Aetos, the Nemesis bet or
event result, and the Anomaly capture-point outcome, which decides whether the
room reward spawns) and encounter-end checkpoints. Fig Leaf, Aetos and Gorgon
keep their own phase-child addresses.

The editor presents the stages as Room Overview and Room Timeline, whose Doors
open row and last row present the exit stage. These are transient views over unchanged semantic owners, not persisted
lifecycle events or a second room model. The
[simulation authority](SIMULATION_AND_VALIDATION.md#selected-cut) owns what a
block in each stage publishes.

One rule divides the two. The Overview holds the facts no in-room action can
change: each encounter's identity and wave make-up, a boss's stage picks (a
fixed part of its encounter script), stocks, which objects are present, and the
room's layout. The Timeline holds what depends on in-room events or their
order: Fig Leaf, the Gorgon condition, Aetos, purchases and interactions. The
Postboss Purging Pool's entry list is therefore an Overview fact, generated
from the boons held on entry. The Pool unlocks only at the required fountain
use, whose rarity effects can change a listed boon; opening the Pool then
regenerates its list, so a fountain use that changes a listed boon makes the
regenerated list a Timeline fact of that use
([source audit](../audits/room-features/ROOM_FEATURES_GAME_DATA_AUDIT.md#source-contacts-and-realized-hosts);
[Room features](#room-features-at-cleanup)). Plan settings shown on the entry
room (its biome's settings, the start room's identity) are plan choices, not
facts of the room.

## Room Action Order

Every entered occurrence owns one persisted `roomActions.order`. The [Authored
Project Model](AUTHORED_PROJECT_MODEL.md#occurrence-state-and-replacement) owns
which references it may hold and the commands that change membership; this
section owns what the order means.

Presence forms the unordered participant set exposed by Purchase and Picked up
controls; position is the chronology. Membership insertion or deletion is
structural, preserves the relative order of retained participants, and never
requires the current chronology to settle. New participants append until the
author uses the separate move controls. The simulator applies the one authored
order, evaluates each action against history from earlier authored actions,
and never retries another permutation. A later plan compiler consumes
the same order without choosing a different witness order.

Mandatory entries derive their required classification and their bounds in
the room's events from the engine's structural action domain; membership and position
are the required participation and chronology.

Required means the item holds the room's doors shut: the game checks its
required objects only to unlock the exits, and doors once open never close
again ([source audit](../audits/rewards-and-acquisition/FIELDS_OPTIONAL_REWARDS_AND_ARTIFICER_GAME_DATA_AUDIT.md#conversion-chronology)).
So a pickup a row of the room creates as it settles (an Artificer replacement,
a Sea Star copy of loot, Echo's replay, Eris's gift, a Nemesis result, a
rushed Shrine item) is required only when it spawns before Doors open, whatever
produced it: its creating row stands at or before the row after which the
doors open, and the row is not one usable only once they are open. Spawned
later, it is optional. A Sea Star copy of a consumable is the same object used
again and keeps its parent's participation. A World Shop holds nothing at
entry, so what it creates is optional unless a required row of its own, such
as a flushed delivery, still keeps its doors shut. Pickups the room's own events
spawn (the room reward, cage rewards, a countdown delivery, a boss drop) keep
their declared participation.

Doors open after the last required row they wait on, and a required created
pickup is one of those rows, so the derivation is the least fixed point: every
created pickup starts optional, and one turns required once its creating row
stands at or before Doors open as known so far, which can only move Doors open
later; it ends when nothing changes. A required row they wait on that is still
unplaced holds them after every placed row, so in an unfinished room every
placed creating row stands before Doors open. The walk still takes every placed
row that may precede the doors (one not usable only once they are open, such as
a Keepsake Rack used before the fountain) and stops before Doors open, which the
Timeline draws after those rows. A required replacement picked up late
therefore keeps the doors shut over a conversion ranked before it. Moving a
creating row across Doors open changes its pickup's participation, which
settles like any other edit; saved plans keep their rows and the walk judges
them. Only the owner places a row:
a room is created with none, and no command, settlement or upgrade inserts a
required interaction on its own, whether a pickup (a room reward, a Boss's
forced drop, a cage reward, a due delivery, Gold Gold Gold's duplicate) or an
action on an object (a fountain use, a contact, a cage's completion, a wheel's
choice). An unplaced required row is ordinary incomplete state: its item lies
live and the walk stops at its deadline with its placement finding. Optional
Shop purchases, spawned pickups and Fields optionals use the same order with
explicit membership controls. No producer owns a parallel purchase or pickup order, and an outgoing
decision never adopts the source room's chronology: the editor derives
per-row membership and one ranked Room Timeline surface on the producing
occurrence.

Resetting a room from a point keeps the order up to that point and lets
everything after it go, so the walk's frontier returns there. Banners are
events the walk announces and are never removed; a reset from a banner keeps
the actions that bring it about and drops those after it, and later banners
reappear only as the walk reaches them again. Required rows go too: their
items are live again and the walk shows their findings.

### Roster

Semantic action producers contribute explicit action contributions. One roster
assembly receives them with the occurrence's authored order and returns the
complete roster consumed by lifecycle, validation, candidate, and workspace
products. Producers do not register callbacks, mutate a hidden registry, or
communicate action membership through sidecar state.

Roster assembly reconciles every authored and derived key exactly once: ranked
active actions become the executable chronology, active but unranked actions
remain explicit incomplete rows, and ranked keys whose action is no longer
active are stale rows: never executed and without a finding, and handled as
[rows whose context or source is gone](#rows-whose-context-or-source-is-gone). Invalid
or incomplete authorship is retained for correction rather than dropped or
silently reordered. There is no
parallel Fields, Shop, Acquisitions, or presentation-owned action assembler and
no second order authority.

An insertion or a move is judged by its prefix, the way the walk reaches it.
An action placed at position k is legal when the rows before it, with it at k,
are valid as the walk reaches k: no row up to k stands past its own deadline,
which a row before it passes by opening at or after it, and the doors opening
passes for a row due as they open once it stands after the last required
action they wait on, every explicit dependency of those rows is among the rows before them,
and every checkpoint they wait on is met there. The doors-open checkpoint
counts every placed required action, those after k included, as the walk
does, so a doors-open action needs each of them before it. A left switch
press ends the room, so it is valid only as the room's last row: nothing may
follow it, and the press itself is refused at k while any row follows it,
which is the press's own validity rather than a veto from a later row. A
ranked required action placed after k whose deadline a row up to k passes also
refuses k: the walk cannot take it in time. The walk applies the same rule to the authored order, stopping at the
first row such an action follows, before that row settles: a Postboss Well,
Pool, Shrine or switch row before the fountain use that unlocks the exits is
never reached. A required action placed at a phase the room does not play
sets no deadline; its placement is its own finding. An unplaced required
action does not refuse k; the walk's own deadline stop
leaves k unreached. A gate row is the exception: a row up to k that opens
past a phase's gate (a Ship wheel's choice, a gate pickup) whose row is not
placed waits behind it, since that phase's combat never starts first, so k
is refused, even as the row's canonical restore. Every other row after k takes no part: a later row the
edit invalidates carries its own issue when the walk reaches it. A prefix that
is already invalid stops the walk before k, so k is refused unless the edit repairs that prefix. A
gate that any one of several pickups opens (a Trial's two gods) is open once
any of them is placed, so before the pick each god stands in the same window. A
move is judged as an insertion at its target, and a group placed together is
judged through its last row, each row by its own prefix. The judgement is
structural; it never reads affordability or other simulated state, which
stays a finding.

Insert and move proposals carry the typed dependency and bound blockers of
that prefix, each naming its affected action: a row standing before its spawn
or enabler can happen (naming the required action ordered after it that must
come first, the unplaced gate row it waits behind, or that the point never
happens in the room), or past its
deadline (naming the nearest earlier action whose opening passes it, or, for
the doors opening, the last required action they wait on, if any). The
Postboss keepsake rack is not a required room object: it stands wherever it
is placed, and no bound of its own or of another row is judged against it.
The application labels this evidence for placement explanations; it neither
infers legality nor attributes an existing blocker to the proposed action.
Authorable proposals, canonical required restores, and removals carry no
blocker evidence. The roster's issues for the authored order stay whole-order.

An unranked action, required or optional, has an insert proposal at every
index, judged by the same rule, so a required action may be inserted anywhere
its prefix allows, exactly as a placed one may be moved; its canonical restore
is marked and stays authorable even when a retained issue blocks every other
index. Restoring a required action, placing a generated pickup, or buying at a
Shop, Shrine or Well at a chosen position accepts exactly the authorable
indices and the command's own default, and refuses any other with a contract
error; a generic optional insertion, such as a challenge switch press or a
locked door press, still accepts any index and reports a bad position as a
finding. A Shrine rush follows its purchase, and a rushed item's optional
pickup follows its rush, since the item spawns as the rush closes the Shrine. A purchase and
a generated pickup's placement share one rule: the command places its action
by default, then moves it to the chosen index, judged by that index's prefix.
An engine authoring query publishes each such command's authorable indices by
the same rule, with its default, except in a room left as its doors open
where its action would stand there past its own deadline.

Defaults are anchored differently. A required action's canonical restore is
its deterministic default, anchored to the front: before the first retained
action that opens later (or opens at the same point and comes later in
contribution order), after its dependencies. It is advice, marked on the
roster's insertion and the live room's placement, and the slot an insertion without a chosen position
takes; nothing applies it on its own, and it is not a deadline, so it may
precede other legal indices. Purchases and other object interactions are
anchored to the end: without a chosen position they append, their latest legal
point. An unrelated retained-invalid row or a pre-existing missing
prerequisite does not reject the default edit or become silently repaired.
Missing required authorship remains a supported incomplete state with one
canonical restore position among its legal ones.

Active required roster rows also expose `requiredScope`: `phase` when their
bounds or dependency chain constrains them to encounter progression,
otherwise `room`. Optional and stale rows have no required scope. This derived
classification does not change participation, legal order, or authored state.
Fields cage rewards remain room-scoped despite their source phase; a contact
that blocks a later cage inherits a phase obligation. Scope is recomputed when
the active lifecycle is narrowed and is independent of an action's placed rank.

### Rows whose context or source is gone

What the Timeline shows is what is saved: a room-action row never lingers
hidden and never comes back on its own. One procedure decides what happens to
a row that can no longer apply, so a new case is classified, not argued.

Terms:

- **Spawn**: a row or item that exists because something produced it.
- **Trigger**: the act that produces a spawn (a purchase, an encounter's end,
  a transform choice, taking a reward, a Travel Deal's first purchase).
- **Enabler**: an upstream condition that makes an act possible or changes
  what it produces (a held boon, trait, Arcana or keepsake; a feature being
  present).
- **Decision**: something the owner chose (an act, an item, a transform, a
  purchase).
- **Distance**: whether the row is in the room the edit addresses (the same
  Timeline) or in another room.

Procedure, first match wins:

1. **Context gone**: the room no longer offers the action at all (a phase or
   wheel it no longer plays, an owner removed). The row is stale and is
   removed.
2. **Trigger gone**: the spawn has no slot to exist in. Removed.
3. **Enabler gone**: a row that is the owner's decision relying on the
   enabler (a Travel Deal refill purchase, an Artificer transform) stays,
   invalid, with a finding: the owner removes it or restores the enabler. A
   row that is an automatic product of the enabler (Echo's Gold Gold Gold
   duplicate, a matured trait drop) is removed.
4. **Otherwise unable to happen but repairable another way**: invalid, with a
   finding (a Shop purchase past the god cap, a Purging Pool sale the game
   refuses, a Well or Pool purchase whose roll a later reroll replaced, a row out of order, a
   trait drop whose trait is held but now matures in another room).

Every removal:

- happens in the edit that causes it, in the same Undo step, through the
  command that owns the row's removal;
- leaves the spawn's own choices with the source or feature that owns them (a
  refill's item and hidden god), so restoring the source restores them; only
  the row goes. A Hermes delivery is the exception: its payload is the item
  its purchase or rush produced, so it goes with them as a replaced item
  (below);
- is silent in the room the edit addresses, where it happens on the Timeline
  being edited, and announced prominently in any other room, naming the room;
  an edit that addresses no single room (a route, biome or Hub owner)
  announces every removal.

Never removed:

- a row whose source has not been reached or assessed yet (an unassessed
  matured pickup, a pickup the run import places before its source is known);
- required obligations being placed;
- a row that already lacked its source or target before the edit (its
  enabler went earlier, it was placed before its source existed, a reroll
  that never found its cage): it keeps its finding until an edit takes its
  trigger, for a Shop row every purchase before it;
- rows of a room the run no longer enters: an unselected room keeps its rows
  untouched, as reanchoring keeps an unselected target's room-local state,
  and they return with its door; a Shop spawn whose source is taken while its
  room is off the route keeps its row with its finding when the room returns.

The **Reset from here** command is the explicit exception: it removes rows
after a point at the owner's request, silently in its own room.

Migrating a plan saved before schema 103 to the current schema settles it
once, silently, removing only what the saved plan itself shows had its context or
source and lost it:
every stale row the walk reaches; a Gold Gold Gold duplicate that a purchase
stands before while no Echo produces it; a matured trait drop whose producing
trait a walk without it never holds and that reaches the plan's end; a
countdown delivery whose purchase is gone; and the replaced deliveries,
rerolled rewards and Echo replays below, as the saved plan and its walk show
them, with no announcement: an Echo replay the walk reaches holding another reward than the
walk's last goes there, its pickup with it. Every batch's doors settle as
above. Whatever the plan cannot show had its source stays with its finding,
as the never-removed list keeps it: a Travel Deal refill or a duplicate the
saved plan already shows unproduced, a drop whose producer is held or may lie
past where the walk stops, and every door or cage reroll whose reward is gone;
a removal in the same settlement, such as a stale purchase's, can still take a
refill or duplicate with its trigger. Rows the
walk does not reach and rows of rooms the run does not enter stay untouched;
a stale row a plan still holds, such as one in a room the walk did not reach,
goes at the next edit of its room.

Loading a plan saved before schema 103.3 silently removes a Stygian Well or
Pool of Purging its route never spawns in that room, kept from before the
route excluded it (a Fresh File Postboss's), with its purchase, sale and
reroll rows. Loading any plan removes a pickup row for an automatic reward
role (the Zagreus contract's Champion of Elysium), which no room action takes.

A batch's door is classified the same way: its context is its source room's
declared exit, and the rooms behind a removed door go with it
([exit capacity](AUTHORED_PROJECT_MODEL.md#exit-capacity)).

Why: distance is risk. A same-room effect is visible where it happens; a
cross-room effect is invisible unless announced, so the owner's decisions are
never removed from a distance, only marked. Removal and return as side
effects of unrelated edits are hidden behaviour, and retained dead rows bloat
projects over a long edit history.

| Case                                               | Step | Outcome                                 |
| -------------------------------------------------- | ---- | --------------------------------------- |
| Phase or wheel the room no longer plays            | 1    | removed, silent                         |
| Artificer replacement, reward set back to normal   | 2    | removed, silent                         |
| Refill pickup, its purchase undone                 | 2    | removed, silent                         |
| Rushed Shrine pickup, its rush undone              | 2    | discarded, silent                       |
| Hermes delivery, its Shrine purchase undone        | 2    | discarded, announced in its room        |
| Artificer card unequipped upstream                 | 3    | transform invalid                       |
| Travel Deal no longer held                         | 3    | refill purchase invalid                 |
| Gold Gold Gold duplicate, boon swapped away        | 3    | removed, announced in the shop room     |
| Matured trait drop, trait lost                     | 3    | removed, announced                      |
| Door or cage reroll, the reward it rerolls gone    | 1    | removed, silent                         |
| Reroll, its room rebuilt without its first draw    | 1    | removed with its item, announced        |
| Door its source room no longer has, not taken      | 1    | removed, announced in the source room   |
| Door its source room no longer has, taken          | 4    | invalid                                 |
| Reroll of a door the game refuses or not available | 4    | invalid                                 |
| Hub board reroll, its slot closed                  | 1    | removed with the slot, announced        |
| Hub board reroll, its slot entered                 | 4    | invalid                                 |
| Trait drop, trait held but matures elsewhere       | 4    | invalid                                 |
| Reward swapped, a pickup role it no longer has     | 1    | removed, silent; the new reward is live |
| Item replaced: same key, different content         | 1    | removed; the new item is live           |
| Gold Gold Gold copy, its source purchase changed   | 1    | removed; the new copy is live           |

A pickup, purchase or sale row records the content of the item it acts on
([item content](AUTHORED_PROJECT_MODEL.md#item-content-on-rows)); its key does
not. The row applies while it recorded no content, while its item is not
observed, or while both hold the same content. Otherwise its item was
replaced: a swap that keeps the key (Zeus Boon to Hera Boon at the same point
and role, a door, cage or wheel reward redrawn by a press, a Shop option, a
Well or Pool pin changed to another value, a Shrine restock, another wheel
pick) leaves the row on an item that is no longer there. Such a row stays
ranked in the roster as an **item-replaced** row: never executed, it stops
the walk with its finding and its item counts as unplaced. It is context
gone: the edit that replaces the item removes it, through the row's owning
removal command, in every room of the plan whether or not the walk reaches
it, silently in the room the edit addresses and announced in any other; one
that a saved plan already held goes at the next edit of its room. Unpinning an
item keeps its rows, since an unobserved item matches any content. A row with
no active action is stale, never item-replaced, whatever content it recorded.
Until it goes, the live room shows the item the row's place holds now as
unplaced, never the row as placed: placing that item takes the row's place.
Derived items (a Sea Star duplicate, a Shrine delivery, an Artificer
replacement, a Nemesis result) are judged the same way by their payload, so a
payload redrawn as another item loses its pickup here as well as through its
source's own discards; the payload itself is the new item's observation and
stays, its item lying live to be placed again. Removing a Well or Pool reroll
removes the purchases and sales of its list with it.

Four replaced items carry no row content to judge, so settlement repairs them
from what the walk or the plan shows, in the edit that replaces them and in the
same Undo step. Each discards the old item's observations and outcomes with its
pickup and the items derived from it; the new item lies live. Each is silent in
the room the edit addresses and announced in any other, naming the replaced
items beside the removed rows:

- **A Hermes delivery** whose source no longer produces it (its purchase, or
  for a pickup in the Shrine's room its rush, is gone, or the Shrine with it)
  or whose Shrine slot now stocks another reward, judged in every room as a
  row on a replaced item is; or whose payload lies unplaced at a host while
  the walk has the delivery due at another, judged only where the walk
  reaches. A placed delivery the edit displaces is unplaced first and then
  judged the same way.
- **A rerolled reward's outcomes** once the press whose item they are is no
  longer its owner's effective press (a later press, an earlier one again, or
  none), or once that press's result changes in place: they reset to the
  unresolved acquisition of the effective press's reward, or go while no press
  is effective. The rerolled item records that press beside each press's
  result, so the walk needs no content to judge it.
- **An Echo replay** the walk reaches holding another reward than the walk's
  last reward there. Its recorded reward is discarded and the replay is
  unobserved again; a pickup placed by the same edit takes the new replay and
  stays. A replay in a room the walk does not reach stays until an edit's
  settlement reaches it, and one never observed keeps only its missing-offer
  finding.
- **A Gold Gold Gold copy** whose source the edit changed: the walk before
  the edit copied one purchase and now copies another, because the room's
  first eligible purchase was reordered, removed or replaced, or the copied
  purchase is gone. Where the walk does not copy (the Shop unreached, or Echo
  not held), the copied purchase is the room's first eligible one, since Echo
  is never gained inside a Shop. The copy's pickup, choices and derived items
  go; the new first eligible purchase's copy lies live, unresolved, as on
  first spawn.

A delivery or rerolled reward the plan already held replaced before the edit
goes only with an edit of its own room, as a row on a replaced item does: the
plan shows the mismatch on its own, so an unrelated edit elsewhere leaves it
with its finding. An Echo replay goes at any edit whose walk reaches it,
because only the walk names its reward: no earlier settlement can be known to
have judged it, so the first one that reaches it does.

### Lifecycle structure and authoring timeline

The engine constructs one closed lifecycle structure from the resolved profile
and its active declaration-owned phase scope. Its ordered points are the rigid
room skeleton: Room entered, each exact encounter start, its encounter
outcome boundary where the phase can host one (Boss defeated in a Boss room),
then the encounter end, Ship Wheels open seams with their internal choice point, internal outgoing generation,
and final cleanup. The
same frozen structure is carried by the roster and consumed by required-action
scheduling, lifecycle execution, checkpoint assembly, and the room timeline.
None of those consumers may reconstruct phase membership or boundary order
from authored action ranks. Structure construction, active-phase scoping, and
bound ordering share that owner; the action domain retains action
contributions, required participation, and dependency assembly.

When encounter preparation assesses a suffix as dormant, the engine scopes
that same structure and roster to the assessed active phase prefix for both
execution and workspace projection. An invalid terminating selection does not
fabricate a shorter structure; its later phase remains available for repair.
The room's published Timeline keeps the dormant phase's entries, so its entry
positions stay stable, while the spawned-loot, live-room, outcome and room-stop
queries read the played phases, and the walk never stops at a dormant
phase's entry. The application consumes the engine's phase status and scoping operation
rather than deciding suffix activity from the selected encounter label.

The roster remains authoritative for active action rows, dependencies,
proposals, and structural validity. The timeline places those
exact roster keys into the structure's flexible intervals. It may carry
declaration-owned phase identity and before/action/after placement, but never
tabs, labels, callbacks, or another eligibility/order calculation.

An action rank selects only the inter-action slot to which a boundary is
anchored. The profile and its active phase order independently own the
structural boundary sequence: Room entered, each phase's Start then End, the
Wheels open seams between phases, and the profile-specific final seams. If
retained-invalid action ranks imply contradictory boundary anchors, the
timeline keeps the authored action order for repair and moves the later
semantic boundary forward to the earliest compatible slot. It never sorts
Start and End by display priority or permits End to precede its matching Start.

Whether a lifecycle milestone has happened (room entered, an encounter's
start and end, wheels open, Boss defeated, Doors open, the exits ready,
leaving) is the walk's, never the rows': a boundary's slot only says where it
is drawn once reached. The room's published stop splits the Timeline: an
entry before the stop happened, the stop's own entry happened when the walk
reached it, and every later entry has not, whatever its slot, so a milestone
the walk stopped before stands unreached even where no row precedes it. A
point the Timeline draws no boundary for happens with the entry it belongs
to: a gate as its encounter begins (with the event before it, for an
encounter that begins on its own), a fight's end at its encounter's end where
no Combat ended stands apart, end effects at the Wheels open they open or else
at their encounter's end, the exits being ready at Doors open, and leaving
only once the walk passes the room.

The player-facing timeline renders one final **Doors open** at the
`exitUsable` rank and renders neither outgoing generation nor `exitUsable` as a
peer row. Encounterless and Shop profiles omit invented encounter seams. Fields
Passive is Room Entered setup, while every structurally active cage owns a
rigid Start/End cycle in the structure's authored cage permutation. A missing
cage-completion action remains a repair row but cannot erase that cycle. Ship
phase grouping consumes the same structure's phase attachment; the application
does not place wheel or action rows by rank arithmetic.

A row's published execution contact is a projection of its bounds. One
deliberate asymmetry: an encounter's spoils take the wheel's post-combat
contact only when the phase is a Ship wheel phase (its spawn is that phase's
Combat ended), while a delivery or drop spawned by end effects takes the
encounter-end contact of the phase whose end effects spawn it, even when those
effects wait on a later wheel. A Ship wheel's row whose phase the room no
longer plays keeps that wheel's pre-combat contact, with no phase.

Bounds compare by the order of their points in the structure. Distinct points
share a place only where the game makes them simultaneous: a phase's combat
end and its end when its script does not wait for the room to be ready, its
end and its end effects, a Ship phase's end effects and the next phase's
Wheels open, and the doors opening with the exits ready. A waiting
encounter's end stands after its combat end and before the next phase. A
Fields cage's points stand where its row opens, so cages are ordered by their
rows, not by place.

### Reroll presses

Door and Fields cage reroll presses are optional ranked actions in the source
room's post-outgoing window: after its doors unlock and before it commits, so
they interleave with other post-unlock actions such as a Mystery box or a Well
purchase. A ship-wheel press follows its wheel's offers, from Wheels open, and precedes the
wheel's Choose action. Hub board-door presses sit in the Hub's own action
order, in the stay before a later visit. The walk settles each press at its
rank as a draw from the target's store
([Reward Model](REWARD_MODEL.md#rerolls)); a press of a target the game would
refuse spends nothing and reports at the press. A door or cage press acts on
one reward on a door, so it lives only while that reward exists: the door is
removed, or the cage is no longer played, and the press goes with it. A door
the game refuses to reroll still has its reward, so its press stays invalid. A
door or cage press is in its room's domain only while the saved route still
has its target: the source's door into that room and, for a cage, that room's
cage slot; a ship press only while its wheel is played. Screen rerolls are not actions: an
offer's earlier screens settle with the offer.

### Spawned loot

An engine-owned read-only query publishes, for each entered room, the loot
the game spawns on its own, grouped by the moment it appears, each moment
keyed by its kind and phase and listing its items in spawn order. Each moment
and unlock names its cause, the Timeline entry it follows: the boundary it
happens at (an unlock at its phase's encounter end; an encounter's end at Boss
defeated only where the Timeline shows no end; what a waiting encounter's
fight spawns at its Combat ended; an earlier Ship phase's end effects at the
Wheels open they share; the Preboss flush at Room entered); or, where the
Timeline shows no boundary for it, the end of the Timeline. The room
reward spawns as its fight is over (at Combat ended where one stands apart,
else at the encounter's end); on entry for a role taken before combat
(an Opening reward, Devotion's choice) or a room without combat; and at the
start of an encounter that spawns it first (the H minibosses). Arachne's
cocoons stand from entry with the reward hidden, neither spawned nor locked:
breaking the reward cocoon spawns it and ends her encounter
(`EncounterEventsArachneCombat` waits for `ArachneRewardFound`), so it is an
ordinary encounter-end spawn, and collecting it opens the doors. A Boss's forced
drop and a Ship wheel's reward spawn as their phase's fight is over, the same
way. Heracles's bounty spawns as his own fight is over
(`HeraclesPostCombat`), before that encounter can end, in whichever phase he
fights. After the reward, an encounter's end effects spawn its due Hermes
deliveries in purchase order, then matured clock drops such as Supply Chain's;
in a Ship phase a wheel follows they appear at that wheel's Wheels open, after
the phase's reward and NPC are resolved, and after the final phase at its
Encounter ended. A Fields cage's
end effects spawn their pickups beside its still-caged reward, both taken any
time after that cage. Fields cage and
optional rewards spawn on entry, each cage marked by the phase that frees it.
They spawn in the game's order, whatever order the cage fights run: the cages
by slot, then the optional rewards by slot. The fourth-biome Preboss flush
also delivers on entry. Loot spawned before it
can be taken is locked until an unlock frees it: a Fields cage's reward at its
cage encounter's end, and an H miniboss's caged reward at that encounter's
end. The query lists each unlock with the items it frees. Devotion locks
nothing: both gods' loot spawns on entry, each spending a keepsake that
forces its god; taking one starts the fight, which destroys the other, and
the god not taken spawns afresh at the combat's end. The destroyed loot names
the row taking its sibling, and is live and drawn no longer after it.
Loot whose existence or identity an encounter outcome decides spawns at that
outcome, after its choice and never under the action that leads to it: a
Nemesis trade's result exists only once accepted and a contest's follows its
result, so both spawn at her event's outcome, right after her interaction,
once that outcome has settled.
Every other outcome already precedes its loot: the bet's gold is not loot, an
Anomaly's displaced reward is the room reward at the encounter's end, and a
Boss's Judgment and Crystal Figurine are settled effects, its forced drop
spawning at the encounter's end.
Loot an action's settlement spawns (a boon's own drops, Echo's last reward and
Gold Gold Gold duplicate, a Nemesis free item, Eris's gift, a challenge switch's claim,
the Artificer's replacement under the converted pickup, Sea Star's copy under
the pickup it copies, a rushed Shrine item under its rush in the Shrine's
own room) is listed under that source action instead. Each item carries its reward owner,
what it spawns as (its reward, which for a Nemesis result is the one her
outcome spawns, or the concrete pickup where that differs: one role of a
reward that spawns per role, or the Red Onion of a reward
[Forfeit](TRAIT_OFFERS.md#fear-and-reward-settlement) replaced as it
spawned), source,
participation and placement: its ranked action, or the command that places it,
an unplaced item marked with the outcome its pickup settles once placed (a Pom
Slice's Pom, a boon's offer, an Anvil of Fates result, a Path of Stars
screen). Items come from the active action domain and the reached due
contacts rather than the authored order, so an unplaced item still appears.
Only loot the walk produced is listed, and spawning is kept apart from
resolving. Everything a moment spawns spawns together once the walk reaches
its Timeline boundary, even when the walk blocks there: an encounter end a due
delivery or a Steady Growth outcome holds still lists its room reward,
deliveries, bounty and matured clock drops. How each item resolves (a Pom
target, a boon) is that item's own row and finding. A Ship phase's end
effects spawn only once its Encounter ended is reached, after its wheel
reward. An action's loot
appears once the walk settles that ranked action, because there the
unresolved choice is what spawns: an Artificer transform with no replacement
chosen has spawned nothing known. A room's stop therefore hides every moment
past it and the loot of a source action unresolved at it, and a room the
assessed history does not reach lists nothing. A Supply Chain Pom Slice spawns
once its boon is taken and its encounter ends.
A Travel Deal refill is a purchase, not spawned loot.

### Live at a point

An engine-owned read-only query publishes, for each entered room the walk
reaches, what is live at each gap of its action order, from the room's entry
through the walk's frontier. A gap is the stretch of the Timeline between two
ranked rows, and the gaps around a stale row share one stretch. The frontier
is the gap the walk stands at, where the next action goes: the last gap before
the room's published stop, or after the last row of a room the walk passes.
Nothing past the frontier is live, since the walk has not reached it. The
live row is this product at the frontier, and a Timeline gap's controls are
the same product at that gap. The live row offers only what can be done at
its point: a thing with no verb there is not on it, with no exception, a
caged reward whose cage cannot be unlocked there included, though the
spawned loot and the room map still show it. Waiting is said by the walk's
stop and its finding, never by the live row. The product says whether the
walk stopped in the room before passing its frontier, and whether the live
row answers the stop: at a required item left unplaced at its deadline,
which the live row answers; before a placed row whose order finding names an
action that must come first (its dependency, or a required action whose
deadline or gate it waits on), which is a required action not placed yet
whose insertion at the row's gap the roster authorizes, so the live row
answers it by offering that action alone and the row's finding is repaired
there; or at any other block, which no live item answers (an action named
that is already placed, which a move answers, included), so the application
shows no live row there and only the gap above the stopped row. A placed row
whose only problem is such a missing earlier action counts as not reached:
the walk's stop sits before it, and the live room reads that stop, never
judging the order again.

A required item left unplaced never holds the walk where it spawns: the walk
passes the event or action that spawns it, the item lies live on the ground,
and the walk stops at its deadline with its placement finding, never at its
spawn. The deadline is the point its bounds name, which the walk passes by
reaching a later point or that point itself: Doors open, a fight's start, the
next wheel's choice, a waiting encounter's end, or the room's commit. Items due
at the same deadline are independent and may be taken in either order. What a
fight spawns as it is over is due before its encounter ends when the
encounter's script waits for the room to be ready (`WaitForNextEncounterReady`),
otherwise as the doors open. An optional item is due when the room is left,
except a wheel's reroll, which its wheel's choice ends. A room whose one exit
continues on its own (an Anomaly or the Contract boss, through
`AnomalyAutoExitDoor`) is effectively left as its doors open (the door uses
itself as it unlocks, waiting only for dialogue still playing), so there every optional item
is due at Doors open, nothing usable only once they are open is ever live, and
an optional pickup not taken by then is left behind. A Ship phase's
Encounter ended waits until its wheel reward and required contacts are taken,
so an unplaced one is due there, after the phase's other post-combat rows.

The game refuses a Ship wheel's choice and keeps the doors shut while any
object of the room's required set lies on the ground
(`HasRoomRequiredObject`); a wheel's reroll is not refused. One engine rule
states this for the walk and the live room alike: a required item on the
ground is due before the next row that waits for it, the next wheel's choice
or anything the doors opening enables, and otherwise before Doors open. The
pickups a Ship phase's end effects spawn are therefore due at the next wheel's
choice, after its Wheels open has rolled the offers; after the final phase,
before Doors open. A
pickup taken before combat (an Opening reward, Devotion's choice) and an
action that starts a fight (a cage's completion, a wheel's choice) lead to
that fight, so the fight waits on them; whether a fight follows is the room
profile's fact, an encounter later among its operations. An unplaced cage or wheel choice is
due after the executable rows opening with it that the walk reaches before it, such
as the earlier cage's reward or a delivery its wheels opening spawned, unless
a required action due by then is missing; playing forward therefore
clears and collects a Fields room cage by cage.

A countdown Hermes delivery and the fourth-biome Preboss flush are required
objects the game registers as blocking the exit. Where a delivery or matured
clock drop arrives is derived by the walk, never stored: its row's bounds span
from the room's first end effects to Doors open (a drop, optional, to the
room's exit), and the walk judges the row against its due spawn. A row ranked
before the spawn takes nothing and carries the order finding; one past its
required-object deadline leaves the waiting row's order finding naming it. No placement after Doors open is legal:
Doors open follows every placed required action, and a delivery ranked after
a doors-open row stands past its deadline. A rushed
same-room delivery spawns at its rush, once the doors are already open, so
by the [participation rule](#room-action-order) it is optional and has no door deadline.

Nothing is live at any gap before the walk reached the point it opens at:
its spawn and, where it has one, its enabler, as the walk of the plan as it
stands reached them ([milestones come from the walk](#lifecycle-structure-and-authoring-timeline)).
A thing whose opening the walk stopped before offers no step, standing, move
or placement, and no purchase or reroll, wherever its rank would put it: a
Well, Pool or Shrine before Doors open, or a later wheel before its Wheels
open. An object's purchase that is no row yet opens where its row would.
The rule reads the current walk, never one with the candidate placed, and
moves no frontier.

Two kinds of item are live at a gap, and nothing else:

- **Loose pickups**: the [spawned loot](#spawned-loot), each live from the gap
  it spawned in (its moment's boundary, or the gap after the action whose
  settlement spawned it) through the gap of the row that collects it. A
  pickup not yet spawned or already collected is absent. Each keeps its reward
  owner, source and participation, with its deadline when required, the gap it
  spawned in and, while still caged, the unlock that frees it; a caged pickup
  offers nothing to do until then.
- **Active objects**: a World Shop, the Contract pedestal, a Hermes Shrine, a
  Stygian Well, a Pool of Purging, the fountain, the keepsake rack, Eris, an
  encounter's required contact, the Gorgon, a Fields cage's completion, a Ship
  wheel, a challenge switch, locked doors and door or cage rerolls, each live
  where it has a legal action.

An item's legal actions at a gap are what the engine already authorizes
there; nothing is evaluated again. They are the row standing at the gap,
where the [roster's](#roster) placement assessment accepts it there (a placed
row whose prefix holds a dependency, bound, required-first or gate blocker
stands nowhere), the roster's authorable insertion of an unplaced row (a required
action's canonical restore marked) and authorable move of a later row to the
gap, and an object's new purchase or a derived pickup's placement (a due
delivery, a matured drop, Gold Gold Gold's duplicate) at an index its command
accepts, judged by the one rule every positioned command shares. A command
that still needs a choice, such as a Pom level, says so; the indices it
accepts do not depend on the value chosen. A required item carries its
deadline: the last gap of the whole order at which it may stand, from the same
placements its offered actions come from. An unplaced derived pickup also
carries the last index its placement command accepts.

Each item keeps the classification its owner gives it today: a Boss's forced
drop, a countdown delivery and Gold Gold Gold's duplicate are pickups with
their spawned-loot source, while an NPC contact and a Fields cage's
completion are actions on objects. An object's new purchases are read where
the room's reached actions end, which is the same set at every gap, since an
item bought earlier is a row; a room stopped in its Overview offers none.

The live room is one product, and each item lists its **verbs** at the
gap: the distinct interactions (pick up, goldify, transform, buy, rush,
sell, reroll, choose, talk to, unlock, use, press), each with its
participation, its deadline when required, and the commands that perform it
there as one edit, or the picker it needs. A legal action is one verb; the
row standing at the gap is its standing verb. A standing row acquiring one
role the walk reached also offers the other ways of taking it that the
capability captured at its contact supports, so a paid item is never
goldified or transformed, and Time Piece needs a charge and the Fated state.
That capability counts only the conversions before the contact, so taking an
earlier row's offer can starve a later conversion, which then raises its
finding. An unplaced pickup whose row would acquire one role, a loose one, a
derived one (a due delivery, a matured drop, Gold Gold Gold's duplicate), Sea
Star's copy or the Contract pedestal's item, offers the same alternatives at
each gap that can place it, each placing it and setting its disposition in one
edit, judged at the state its row would meet there: where the room's reached
actions end, where its row appends, and at an earlier gap the state the next
reached row meets before it settles. A new
reroll is inserted wherever a move of its row could go, since insertion
follows the same placement rule as a move: a door or cage press and a Well
or Pool reroll are offered at every gap whose insertion the roster accepts
(from Doors open on), a wheel's press at its one slot before the wheel's
choice, each only while a held card enables it. A press's target picker at a
gap marks a locked door it cannot redraw there, before that door's press
(`CheckExitPreUnlock`), and a gap is offered only where some target can be
pressed. Its spend is judged at that
gap, at the state a row placed there meets: the pool held there and, for a
Well or Pool, the cost of the room's next reroll there. A press or a Well or
Pool reroll the pool there cannot pay is offered unaffordable with its cost
and the rerolls held, never to be taken.
A Well or Pool reroll placed before a purchase or sale of the list it
replaces leaves that row on a replaced roll, with its finding, as a move
there does. Each stocked Pool slot's sale is a
roster row. Every picker is a step of its verb's one edit. It comes
**before** a verb whose commands it supplies (a reroll press's target, the
offer a wheel's choice takes, each offer placing the choice with it picked),
or is **staged** on one that applies as is: the outcome the placed row
settles, read where the verb's edit leaves it (a Pom's level, a pickup's,
purchase's or contact's trait offer, an Anvil of Fates result, a Path of Stars
screen, a Nemesis event, the Phial's target, a press's reward, and a row's own
result below). No result is left for a later edit. A press takes its target
first and is placed with its reward unset, which its next step asks, offering
the rewards its target's store can redraw there; a press placed without it is
a required missing input where the walk stops, like an unset reward on a door
whose room is set. A
moved row keeps the outcome it has, so its move asks nothing. Travel
Deal restocks as the purchase (the World Shop's first) or rush (the Shrine's
first initial one) that triggers it settles, so the restocked item is that
row's outcome, stocked by the edit that first reaches it, and offered to buy. Each verb is one edit against the current plan; verbs
offered at one gap are alternatives, never composed. A consumer that only
places what a room requires asks for the placements alone: each row's,
placement's or purchase's own verb, without a standing row's conversions or
the verbs a picker creates.

Asked for one position, a gap of a room, the live room gives that gap's verbs
with the results they settle with, read when a verb is opened and never per
rebuild: a plain pickup taken as is or with Sea Star's copy, and a transform
into each reward the Artificer's replacement may take, each with the commands
of its whole edit. The results are the ones the placed row offers: Sea Star's
copy is judged at the state the row meets there, as a pickup taken as is, and
the replacement's rewards are its one declared domain, each with the verdict
and reason of the replacement's own judge where the transform settles, an
unsupported reward still offered. Sea Star's copy and the replacement's rewards
are read only where a position is asked, never in the rebuilt live room. At the
frontier of a room the walk stopped in on a block no live item answers, a row
placed there may lie past the stop, so its results are offered without a
verdict.
Asked for a placed row, it gives that row's gap holding only the row's item,
no other item of the gap: its own verb standing, with its results marked
current, and each other way of taking it. Only the position asked for is
settled with its results. Each other way replaces the row's verb in place through the item's
own commands (its disposition, Sea Star's copy, the replacement's reward), so
the row keeps its place and what follows from it is judged by the procedure
above; it is never a removal and a new row. A copy Sea Star already observed
stays with its source while the row converts, so taking the item as is again
brings it back with no command. A row on a replaced item gives the item its
place holds now, whose placement takes the row's place.

A result that only the row's own contact can offer is **staged**: a trait
offer (a pickup's, a purchase's, a contact's, the Gorgon's Athena), a Pom's
level, an Anvil of Fates result, a Path of Stars screen, the Phial's target at
the fountain, a press's drawn reward and a Nemesis event. The verb names the
result's owner everywhere it is offered, but a Mystery Box's god, a new press's
result and whether the fountain's use wants a Phial target at all are read only
where the position is asked, since reading them settles the edit; its commands are settled as one edit and not
published, none for a row standing there, and the result's options are read
at that owner on the staged plan exactly as on a placed row. The verb is taken
by settling its commands with the result's own command as one edit, which is
the two edits in one; discarding the stage leaves the plan untouched. What the
staged edit adds is shown with its result and never refuses it. A new press
names its result the same way once its target is chosen.

A result the verb's own edit settles with a default is staged the same way, at
the address its picker edits: a Well's or
Pool's rerolled list, stocked as the reroll first settles, a Fateful Twist's
item, rolled as its purchase settles, the keepsake a rack swaps in, by default
the one held, and the fight a locked door's press starts, by default as drawn.
A pressed challenge switch's outcome is staged the same way with no default:
the press settles none, so its step asks.
The result names its default; taking the verb as is keeps it, so editing the
result is still the one edit. A purchase ends at its own result: a purchase
whose pickup opens one (a boon's or a Mystery Box god's offer, a Pom's level,
an Anvil result, a Path of Stars screen) stages it, and nothing follows it. The
item Travel Deal restocks is no step of the purchase or rush that restocks it:
the game draws it once the bought item resolves, so it is its own decision.

At the frontier the room publishes its **progression**: leaving, once the
walk passes the room with nothing required live, or choosing the next Ship
wheel when that choice is the only required thing live. Once the walk passes
the room, the optional pickups still live at its last gap are **left
behind**.

On request, for one room, the engine gives a **map** of it at each Timeline
entry the walk reached, keyed as the Timeline keys its rows, and once the walk
passes the room, as it is left. Each moment lists what stands right after its
entry, so a consumer selects a moment and draws it:

- a pickup from its spawn cause's entry, the one the Timeline lists it under,
  until the settled row that takes it, locked before the entry its unlock
  names;
- each of an object's things from its own first point (a field NPC at its
  fight's end, a wheel and its offers as it opens, a Shop item where its row
  may stand, a Travel Deal item as its restocking purchase settles) while it
  still has a legal action at that gap or a later one.

Each moment also places Melinoë, and the map keeps the settled entry's
HeroEnd as its own fact. She stands at that HeroEnd on entry (exact once the
entry is settled), beside what an action uses, at what an encounter's end
spawns or frees first (the game drops a reward beside her; a cage fight's end
puts her at its freed reward), and where she was at any other event. She has
no spot from Combat to the encounter's end, nor as the room is left. She is
drawn beside that place, clear of everything standing at the moment, the way
a pickup stands beside its source; she claims no spot, so nothing moves for
her.

Each pickup and object stands on a **map spot**: a world position on the
unflipped map, marked exact or arranged. The spot is exact where the game
fixes it:

- a declared reward point or the chosen Arachne cocoon, and a gate pickup
  the encounter gives at a declared offset from it (each of a Trial's two
  gods, arranged where the room declares no reward point; the offset is in
  world space, so a flipped room mirrors it on the unflipped map);
- a Fields cage or optional slot, with each cage standing on its caged reward;
- a World Shop item on its original slot, so a bought slot stays empty and
  Travel Deal restocks on it;
- the Contract pedestal, the fountain, and every Ship wheel of the room on
  the one wheel spot, with its offers beside it;
- the anchor a Well, Pool, Shrine or switch occupies (a Shrine on None has
  no spot);
- a story room's one interactable NPC, Nemesis at a Fields random event on
  her drawn point, and Eris on her intro point.

Everything the game places by the hero is arranged. That covers rewards
without a declared point, field NPCs, the Gorgon's Athena, the keepsake rack,
deliveries and drops. Such a thing takes the reward spot: the declared reward
point, else the room's sole loot point, else the loot point nearest the
settled entry, else that entry. A field NPC or the Gorgon's Athena whose
fight is a Fields cage's stands beside that cage instead. When that spot is
taken, it takes the nearest free-spot pool point at the room's spacing from
every taken spot. A Hermes delivery or rushed item, the Preboss flush and a
matured clock drop take the free-spot pool point nearest Melinoë where she
stands as they spawn, else the reward spot (the entry for the flush). Any
other pickup a row spawns stands beside that row's thing: on the nearest
free-spot pool point within three spacings of it, or, where the pool has
none that close, at the spacing around it.

The room's **spacing** is a world distance that grows with the room, so
things stay apart when a large room is shown whole: a thirtieth of the room's
extent (the larger side of the box around its map points), never less than
100 units. Most rooms keep the 100-unit floor; the large Fields rooms spread
out.

The room's static objects claim their spots first: the anchored objects, a
Chaos gate and the Contract door. Every other thing then claims one spot as
it first appears, in Timeline order, fixed and arranged alike, and keeps it
for its whole life in the room. Spots are never freed, as the game never
frees a used reward point, so a later action never moves an earlier thing.
Things that belong together share one spot: a cage and its caged reward, a Shop slot and the Travel Deal
item restocked on it, every wheel of a Ship room. A fixed thing that would
otherwise land on a spot already taken, such as Eris on a Chaos gate, is
arranged beside it. Doors and their presses are the map's doors, not spots.
Nemesis's and Heracles's combat appearances offer nothing to interact with,
so they are not drawn.

## Canonical Lifecycle Profiles

A room runs the profile its declaration names for its role: an ordinary room,
an Ephyra Hub board target, or a Hub side room on its local visit. Only a
Preboss chooses by occurrence state, between its shop and its free reward.
Whether the room takes the profile's producer points follows from its reward,
one fact the materialized room publishes and command-time defaults derive the
same way: a room with a reward binding runs its producer, its reward chosen or
not. A room runs none only when its binding is none, when it is a route start
without the run-start reward, or when its door forces a Clockwork Goal in place
of its counted choice; such a room runs the same steps without them. A Goal
forced beside a Preboss's shop leaves the shop's producer. The walk reaches a
producer only once its reward is chosen.

The walk's order is fixed: prepare, enter, the encounters as the room's event
graph runs them, the points after combat, Doors open, leave. The reward point
before combat is reached as the encounters begin. A profile declares only what
it adds to that order: its producer points, an offer point before or after
entry, the Ephyra pylon's required objects, whether Doors open generates doors,
and an acquisition point settled as the room is left. A gate's point is not a stop of its own: the gate pickup
is taken as it starts its fight. The listings below name the operations in
that order.

### Standard Reward Room

```text
prepareRoom
enterRoom
startEncounter(main)
completeEncounter(main)
advanceProducer(roomRewardPickup)
generateOutgoingBatch
commitRoom
exitRoom
```

The incoming offer was resolved by the predecessor. Its concrete acquisition
updates history before the outgoing batch is evaluated, so the next rooms and
rewards observe it. The reward pickup is also represented by the canonical
acquisition-settlement product for its exact producer point; its participation
and order are derived, and the lifecycle does not persist or render a second
control for an unavoidable singleton reward.

### Opening Reward Room

```text
prepareRoom
enterRoom
advanceProducer(roomRewardPickup)
startEncounter(OpeningGeneratedF | OpeningGeneratedN)
completeEncounter(OpeningGeneratedF | OpeningGeneratedN)
generateOutgoingBatch
commitRoom
exitRoom
```

F and N Opening declarations share this ordering: their encounter starts late
and the room waits for its reward pickup first. `N_PreHub01` uses the standard
combat-then-reward profile, while its encounter declaration keeps that combat
non-counting. The mandatory-action scheduler reads the Opening declaration's
exact profile, so a newly created Opening places its incoming pickup before
`startEncounter` rather than applying the ordinary after-combat reward alias.

### Devotion Room

```text
prepareRoom
enterRoom
advanceProducer(beforeCombat)
startEncounter(main)
completeEncounter(main)
advanceProducer(afterCombat)
generateOutgoingBatch
commitRoom
exitRoom
```

Both gods' loot spawns on entry. The two entry pickups (`lootA`, `lootB`)
are one required choice: the room takes the god whose pickup its Timeline
places first, and that pickup's use starts the encounter, so only its role
advances at the point before combat. Until one is placed both are required
and the walk stops at them; nothing places either on the owner's behalf. Once
one is placed the other is optional and due before the fight its sibling
starts: placed after it, it is past its deadline, an ordinary placement
finding. Removing the taken row unpicks the room, so taking the other god is
that removal and its placement; a screen held for the god that remained then
carries its giver-changed finding. The god not taken (`remainingGod`) spawns afresh only after combat, and names no
god until the Timeline takes one.
All precede outgoing generation. The game exposes no unrelated room feature,
door, or free room action between the first choice and combat activation, so
the player-facing Encounter boundary groups that closed mandatory sequence
without moving the roles. Which god is chosen and which spurned is an engine
query over the Timeline, not stored. Devotion's spacing projection is an
offer-time event that occurred when the predecessor generated this room.

### Narcissus Story Room

```text
prepareRoom
enterRoom
advanceProducer(beforeCombat)
startEncounter(main)
completeEncounter(main)
advanceProducer(afterCombat)
advanceProducer(roomRewardPickup)
generateOutgoingBatch
settleAcquisitionPoint(roomExit)
commitRoom
exitRoom
```

The selected Narcissus trait is resolved during the encounter-owned choice and
enters equipped history. Its declaration-owned pickups settle at the
occurrence-owned `roomExit` point after the outgoing batch is frozen, so their
authored order affects later route state without regenerating the current
doors. A pickup owns its exact reward, trait offer, or level-resolution child;
those children are not nested under the outer Narcissus option. Each
consequential pickup remains optional and independently ordered.

The same acquisition-entry seam hosts every current generated pickup. A normal
Quick Buck, Buried Treasure, equipping Narcissus acquisition, or selected
Nemesis random-event result activates its declaration-owned entries at its
declared pickup window; source selection alone does not. A trait source's
optional same-room entries spawn with the trait, right after its acquisition
or, for Narcissus, in its `roomExit` window, and the owner places their
pickups; a deferred, clocked entry likewise ([acquisition sites](AUTHORED_PROJECT_MODEL.md#acquisition-sites)). Sea Star adds one
later source-scoped entry after an eligible normal free pickup. Nemesis
event-family selection configures the encounter separately from its required
interaction. Concrete offer and response detail is authored at that interaction
and assessed against its exact incoming inventory, including any earlier Fields
pickups. Missing family belongs to the event; missing or invalid interaction
detail belongs to the interaction action. Every active result entry depends on
that action. The source and generated actions remain in the occurrence's one
order, so a generated result can affect later rooms without regenerating the
current outgoing batch.

### Ephyra Main Target

```text
prepareRoom
enterRoom
spawnRequiredObjects(SoulPylon)
advanceProducer(beforeCombat)
startEncounter(main)
completeEncounter(main)
completeRequiredObjects(SoulPylon)
advanceProducer(afterCombat)
advanceProducer(roomRewardPickup)
generateOutgoingBatch
commitRoom
exitRoom
```

Devotion, when supported by a producer, still emits its taken god and the god
that remains at their declared points. The required Soul Pylon spawns at entry and
completes after combat but before reward pickup, local side-room generation, or
exit. Ephyra side rooms use the standard combat-then-reward order without
outgoing generation; the persistent Hub uses entry, one stable-board
generation, commit, and exit without a producer. The first doors opening of an
`N_Combat*`, `N_MiniBoss*` or `N_Sub*` room also fills its hidden return door
before any side door
([Reward Model](REWARD_MODEL.md#hidden-return-door-draws)); revisits do not. Hub, main and side traversal,
restoration and departures are topology between fragments
([N rules](../biomes/N_GAME_RULES.md#restoration-and-departures)).

### World Shop

```text
prepareRoom
materializeOfferPoint(shopInventory)
enterRoom
startEncounter(main)
completeEncounter(main)
generateOutgoingBatch
settleAcquisitionPoint(roomExit)
commitRoom
exitRoom
```

`StartRoom` starts the Shop's non-combat encounter (`Shop`, `TyphonShop` or
`Empty`) as it does every room's: it counts no encounter depth and applies no
end effects, and its markers stay hidden.
Shop inventory is prepared from the committed predecessor's history and
materializes before the shop's outgoing doors are generated; the outgoing batch
is then generated from the same pre-purchase history, with the full generated
inventory as the current-room shop option set. Participating
`interactShopOffer` actions run in the post-outgoing Shop window and derive
exit history; the shop then commits and the already-generated picked target
prepares and enters. Calling purchase simulation before outgoing generation
would violate this contract even if the final acquisition ledger looked
plausible.

Purchases therefore remove options and update history after the outgoing batch
exists. They cannot change that batch or the selected next room's
already-resolved reward; their first effect on room generation occurs when that
selected room later reaches its own outgoing-generation checkpoint. This is the
precise meaning of shop purchases having a one-room-delayed effect on room
generation; the acquisition itself is not delayed.

```text
commit predecessor with 3 acquired ordinary sources
  -> prepare WorldShop and materialize its inventory
  -> enter WorldShop
  -> shop inventory offers a 4th source
  -> outgoing batch offers a 5th source
  -> player purchases the 4th source
  -> player enters and may acquire the already-offered 5th source
```

This trace is valid. Validating the outgoing fifth source against post-purchase
history would be an ordering bug.

A purchase command only inserts or removes the purchase reference; the engine
walk performs the purchase when it reaches the ranked action. Unpurchased
initial offers do not become active timeline or generic repair rows, and a
retained stale purchase remains removable through its specialized
participation intent. The purchase action settles the paid acquisition
completely ([Reward Model](REWARD_MODEL.md#generated-pickups)); free
declaration-produced entries in the same occurrence are independent pickup
actions.

Travel Deal and Gold Gold Gold derive their trigger from the true action order:
a refill follows the room's first purchase, and Gold Gold Gold's duplicate
follows the room's first purchase of an item it can duplicate, so a duplicate
placed earlier is out of order and no placement offers that position.
The duplicate exists once that purchase settles, whether or not its pickup was
ever placed: it lies live from the purchase until a row collects it, a
required one is due before the room is left, and it goes with its purchase.
The selected source slot is not a complete payload-authoring context: the
generated payload is evaluated against the exact history prefix at the
triggering action. A forced or ordinary Hermes delivery in `Q_PreBoss01` may
lock the god pool if acquired before the World Shop purchase and cannot do so
retroactively if acquired after it.

### Room Features at Cleanup

Purging Pool sales, Well purchases and their rerolls are ordinary ranked
participants of their host occurrence's action order, inserted by their
feature's commands rather than from the generic Optional actions pool. A Well
or Pool has no interaction boundary: its stock is filled on first reach and
use follows from the actions present. Each reroll
settles in action order: a Well reroll restocks only the slots not bought
earlier in the room (the room's first purchase under Travel Deal restocks in
place and stays offered), a Pool reroll redraws the whole list from the traits
held at that point, and the k-th reroll of each costs k on separate counters
and needs a held screen-reroll card.
A purchase or sale from a roll must follow that roll's reroll. A reroll whose
pins include every item on show just before it cannot occur, since the game
bans one of them. World Shop and Shrine inventories are always fully authored
because their visible identities affect outgoing generation. Shop, Shrine and
Well purchase rows have no generic insert or remove proposal; their feature
commands own membership.

A Well host, Purging Pool or keepsake rack declared with `excludedRouteKeys`
(the rack's `keepsakeRackExcludedRouteKeys`) is absent on those routes: defaults
create no forced Well, Pool or rack state, commands refuse to add a Well or
equip at the rack, the codec rejects a rack, and the forced Postboss Well is
not required. Well and Pool state retained from before such an exclusion still
decodes but is context-invalid: a Well reports
`stygianWellPlacementUnavailable`, and a Pool whose sales or rerolls are
ranked reports `purgingPoolUnavailable` and is never assessed, so its sales have no effect. A
Fresh File attempt has none of these features; the H Postboss Pool object it
shows natively is locked and is not an authorable inventory.

A Postboss Purging Pool's entry list is assessed on entry against the boons
held then, at the Overview. The required fountain use, once its rarity
effects settle, judges that list: when a listed boon is gone or its rarity
changed, the Pool regenerates its list at opening, a separate generation
judged against the boons held after the use, whose findings belong to that
use; an unresolved Phial outcome withholds the judgment. Sales and rerolls
hang on whichever list is on show, the regenerated one when the use made
one. Later sales consume the current list and the current equipped traits;
only a ranked Pool reroll regenerates the list again.

Well purchases settle immediately as paid effects and never invoke free-pickup
alternatives. A purchased Shrine generation, including a purchased Travel Deal
refill, gains one `purchaseHermesShrineOffer` row in the room's post-outgoing
purchase window, and a rushed one a `rushHermesShrineOffer` row in the same window after
it. The game offers the rush as a second press of the bought item, any time
later in the same visit: the room keeps its Shrine store, and the rush finds the
pending order only while the run depth is the purchase's
(`SurfaceShopLogic.lua:317-363, 521-540`). The walk schedules every initial
Shrine purchase together at the Shrine checkpoint and prices each purchase at
its row; a rush settles at its own row, at any gap after its purchase in the
room: the rush closes the screen, so its item spawns there, and the first rush
made with Travel Deal realizes the refill there. Its price is fixed with the
offer and repriced only by the room's first purchase, always earlier, so the
rush's position never changes it. Shrine purchase and rush rows
never become timeline transactions: each stocked item's delay, bought or not,
and each purchase's rush publish through the room Overview inventory, and the
execution room guide carries the purchase and rush rows, each at its own
position, only as informational reminders.

A rush, including one of a Travel Deal replacement, makes one optional
same-room pickup live at the post-outgoing action rank; the author may place
and remove it, and an item left behind vanishes at room exit. A rush follows
its purchase row, a rushed pickup its rush, and the refill's purchase row the
first initial rush; these dependencies constrain
authoring only and are not published. The
[Reward Model](REWARD_MODEL.md#refills) owns which purchase triggers the
refill.

A delayed purchase is scheduled at source cleanup without consuming a delay use
and derives a later required pickup at the reached encounter-end host. At the
Preboss of the fourth entered biome, entry expires every still-pending delivery
into a required phase-less pickup that gates the exit; it does not decrement
the ordinary encounter clock or acquire a reward. A shorter itinerary never
flushes: its pending delivery keeps counting down into the Boss encounter, and
one still pending when the planned route ends stays pending; the purchase is
valid, and the game owns the item's arrival after the last planned room, so no
finding is reported. Each purchase's delivery is one engine obligation (source,
generation key, reward type, rushed, and once due its host, encounter phase and
cause: rush, countdown or flush); the frontier, placement assessment, due
spawn, edit settlement, authored domain and execution assembly all read that
obligation rather than recomputing the due contact. The game rolls a
delivered item's offers when it spawns, in its host room, so a delivery whose
arrival host changes is a new item: it arrives with no choices, and the earlier
item's payload, with its choices and outcomes (a Mystery Boon's pick, a Quick
Buck offer), is discarded in the same edit and announced beside the other
replaced items. Due again at the same host, it is the same item and keeps
them. A Hub side-room source is
ordinary for scheduling, but cannot advance an older pending delivery; later
qualifying main Hub visits can advance or host it. Fixed Boss occurrences are
ordinary later delivery hosts. The Shrine source action and its later required
pickup remain distinct room owners in the same ordered room fold; no feature
owns a private purchase order or a completion-only settlement path.

A challenge switch is an Overview fact of room entry: entry records its
appearance (the native spacing counter is set at entry, used or not), prepares
its encounter with the entry's vow ranks and assesses its spawn rules, whose
findings stop the room at its Overview. Its one optional press is a doors-open
action (`postOutgoing`). The press runs the switch's press fight: it is
recorded, started and, unless left, completed in the encounter ledgers and
advances biome and route encounter depth, but fires no encounter-end effects. It draws from no
counted store; its claim pickups are optional rows ranked right after it and
settle through the ordinary acquisition machinery. A press whose fight is
left ends the room's actions: nothing is claimed and no action may follow it.
A press whose outcome is unanswered claims nothing and stops the walk at the
press with its missing-input finding.

An Oceanus locked door is an observation of the room's doors opening: the
room's `lockedExits` change nothing until a door is pressed. Each press is an
optional doors-open action (`postOutgoing`) that follows every required action
(the exit checkpoint), and a reroll of that door follows the press. The press
runs the door's press fight, started and completed without a record, which
advances biome and route encounter depth, with no encounter-end effects and no
reward; it never ends the room, since its fight cannot be left. Leaving
through a door still locked blocks at the room's exit.

### Boss and Postboss

The fixed Boss occurrence has the `BossRoom` lifecycle. Its player-facing
timeline is `Room entered -> Encounter -> Boss defeated -> Encounter ended
-> Doors open`. `Boss defeated` is the Boss room's
[Encounter outcome](#encounter-outcome), an exact lifecycle seam before
generic encounter-end effects. When Judgment is active, it is one engine-owned fixed
effect at that seam, not a Room Action or persisted ordering value. The
occurrence-plus-phase Judgment Arcana address owns the editor, candidate
frontier, finding, and semantic command. Encounter ended remains the later seam
for post-encounter delivery. A reached Steady Growth threshold then settles
after Encounter ended and before Cleanup.

A Boss room's required `Collect Boss Reward` action collects the drop its
declaration forces: its biome's boss resource, Zagreus's Gemstones, or on a
Dream route Shiny Stars, one plus one per biome entered before the room's own.
The engine derives that drop from the declaration and the route position on
the canonical room; it is a real required pickup that changes no simulated
state ([source](../audits/rooms-and-routes/ROOM_ACTION_ORDER_GAME_DATA_AUDIT.md#boss-completion-judgment-and-effect-neutral-rewards)).

The fixed Postboss occurrence uses the same timeline presentation without a
combat interval. Its active shape is `Room entered -> ranked actions -> Doors
open`. The route enters it with the keepsake used for the Boss, so Boss
Judgment observes the old keepsake. Every declared Postboss fountain
contributes required `Use fountain`, and every rack-bearing Postboss offers
an optional `Keepsake Rack` action; with no rack row the held keepsake stays,
and a placed rack whose keepsake is unchanged is a no-op. The
rack never holds the doors and is not a required room object: it may be
ordered anywhere, before or after the fountain and the Well or Shrine
purchases, and its window follows that position. It applies the selected
keepsake and its immediate equip result at its ranked position, so the
fountain observes the old or new keepsake according to the authored order and
later acquisitions observe the resulting state. Only a selected replacement
emits `keepsakeRackUsed`; an unchanged rack produces no window, order
dependency or execution transaction, and changing or clearing the selection
keeps the row's position. Nothing in a Postboss room before the rack changes
an equip outcome, so a keepsake drafted at an unchanged rack is judged with
the room's creation instead. Cleanup follows the fountain, and the purchases
follow Cleanup. The occurrence lifecycle still runs its noncombat entry
sequence after `roomEntered` and before the first ranked player action, but
those internal boundaries are not rendered as encounter rows.

These interactions emit exact ranked-action events. `fountainUsed` and
`keepsakeRackUsed` carry the Room Action semantic address: an ordinary
Reprieve event is owned by that occurrence, a Postboss event by its occurrence
action address. The Hub fountain is the one exception outside a room timeline
([N rules](../biomes/N_GAME_RULES.md#restoration-and-departures)). The event
owners are the same semantic owners consumed by the roster and history fold;
neither event is reconstructed from a rendered row or a generic room
checkpoint. Postboss features exist only when the route-position table supplies
a Postboss occurrence; terminal I/Q endings do not expose this interaction set.

### Ordered Multi-Encounter Room

O and later multi-phase rooms compose the same operations rather than owning a
separate history engine:

```text
prepareRoom
enterRoom
runRewardEncounterSequence
  intro: start, complete, end effects
  combat1: wheel1 offer point (Wheels open), intro end-effect pickups,
           start, complete, wheel1 acquisition, end effects
  ... optional declared phases ...
generateOutgoingBatch
commitRoom
exitRoom
```

Encounter completion emits end effects unless the phase suppresses them; a
Ship phase applies them at its Encounter ended, after its Combat ended and the
required rows between (its wheel acquisition, Icarus, Heracles's bounty). The
[O rules](../biomes/O_GAME_RULES.md#shipcombat-phase-and-wheel-contract) own its
active phases and offer points; O has one room-level Cleanup after its final
active phase.

Between Ship phases the points run: the previous phase's **Encounter ended**
(its end effects, which spawn its matured deliveries and drops), **Wheels
open** (the next encounter's setup rolls its wheels, so their store and offers
are fixed here), then in any authored order the pickups those end effects
spawned and the wheel's rerolls, then the wheel's choice and the next
encounter's start. The pickups' and rerolls' bounds open at Wheels open and
close at the choice, which waits on every required pickup since the previous
phase's end; that internal point is not a Timeline event. A pickup taken there
never feeds the wheel's offers (neither their candidate context, store ledger
nor reward state), while each reroll draws against the state at its own rank,
so it sees exactly the pickups ranked before it. Intro and a
Heracles Intro set up no wheel of their own; the next wheel's Wheels open
follows their end the same way. After the final phase there is no Wheels open:
its end-effect pickups follow its wheel reward and are due before Doors open.

P consumes the same ordered engine without a P-only profile. Its
declaration-owned `Intro` and `Combat` positions are prepared sequentially, so
the terminal position observes the first position's recorded identity. A valid
`terminateSuffix` first selection leaves the stored Combat choice dormant and
executes only that first position; otherwise both positions start and complete
in order. The ordinary pre-combat declaration completes but suppresses end
effects, while the terminal declaration completes and emits
`encounterEndEffectsApplied`. A successful Fig Leaf result propagates skipped
execution across the prepared prefix without deleting either completion or the
terminal end-effect event.

The H Fields room has a fixed cage-cycle skeleton with an authored cage
permutation; the [H rules](../biomes/H_GAME_RULES.md#physical-doors-and-cage-lifecycle)
own its lifecycle.

### Preboss and Persistent Structures

A selected Preboss completes its declaration-owned normal-door batch, enters
through its normal room lifecycle, and then follows its fixed Boss/Postboss
links. In either reward form, a pedestal-declaring Preboss spawns the Contract
pedestal at room start while Infernal Contract is held; collecting it is one
optional ranked action
([Reward Model](REWARD_MODEL.md#contract-pedestal)). A persistent Hub may generate a stable board once and later emit
restore fragments. Those are structural compositions of room-addressed
fragments, not reasons to weaken the ordering contract or introduce UI-shaped
rows into history.

### Inserted Rooms

Anomaly, `C_Boss01` and natural Chaos rooms use the ordinary
entered-occurrence lifecycle; the [detour
audit](../audits/rooms-and-routes/ROUTE_DETOURS_GAME_DATA_AUDIT.md) owns their
source facts. Each following host target is generated at the inserted room's
outgoing-generation checkpoint: after entry-time and room-local effects
(including reward acquisition), but before its own commit-time room history,
route ordinal, `runDepthCache` and host `biomeDepthCache` effects. Anomaly and
`C_Boss01` then commit and enter that target automatically; it is a distinct,
normal host target with a normally selected and consumed reward, since
automatic and hidden are presentation and traversal facts, not an
accounting-free callback. Chaos instead continues through an ordinary
player-selected decision.

Anomaly's fixed `GeneratedAnomalyB` uses the normal counting encounter path,
and its retained incoming offer is acquired only when authored success is true.
`C_Boss01` is classified as Combat with the contract-specific template and the
standard reward lifecycle: it runs fixed `BossZagreus01`, acquires
`InfernalContractBoon` automatically after combat with no room action, and
requires collecting its gems, but does not emit Boss defeated, advance encounter
depth, or complete the host biome. A selected Chaos room runs `Empty_Chaos`,
acquires direct `TrialUpgrade` and adds its own room-history record; skipped
and selected gates consume the same source offer, while only selected Chaos
runs the inserted lifecycle. Anomaly's and Zagreus's once-per-route limits are
consumed only when the inserted occurrence enters, not when an authored
replacement or additional exit is created.

## Run State Checkpoints

Room-local Run State projects the authoritative state captured at exact
lifecycle checkpoints; the [simulation
authority](SIMULATION_AND_VALIDATION.md#run-state-snapshots) owns its
projection and cache contract. An ordinary occurrence publishes `roomEntered`
and `beforeRoomExit`; a ShipCombat occurrence instead publishes one
`beforeEncounterStart` checkpoint for each active phase plus `beforeRoomExit`.
N's Hub publishes one `roomEntered` checkpoint of its own, owned by the Hub
rather than an occurrence, at its first entry; each later stay is a restore,
not an entry, and publishes none.
Entry consumes the existing entry history, each Ship phase consumes the history
fold captured immediately before its `encounterStarted` event, and pre-exit
consumes post-commit room-local settlement immediately before `roomExited`.

These checkpoint addresses and snapshots are not authored or persisted. A
structurally retained occurrence beyond progressive coverage may expose a
disabled launcher, while an occurrence absent from the materialized prefix
publishes none. The `beforeTargetGeneration` product remains internally useful
for generation assessment, but only N's Hub-sourced Preboss generation
exception retains a public launcher; the Hub board's generation captures no
Run State. The pre-exit snapshot has no launcher (the run as a room is left is
the next room's entry), and must not replace or relabel that exception. Hub
departures capture conformance snapshots described in the [N rules](../biomes/N_GAME_RULES.md#restoration-and-departures).

Separately, each Preboss and completion Boss occurrence captures the raw states
its preparation receives as the source of a mid-run start installation: after
its predecessor's departure clocks and before its own preparation and entry
effects. Those states already include the room's creation (its incoming offer
and bag effects). The capture is owned by the occurrence and is never a Run
State.

## Counter and Cache Timing

Counter names that sound similar are not interchangeable, and they do not
advance at one generic "room completed" point.

### Encounter depth

When a declared encounter phase counts, `startEncounter` increments the current
room's encounter depth, `biomeEncounterDepth` and route-wide encounter depth.
The increment occurs before the encounter's combat work, completion, reward
pickup, and outgoing generation. A room with several counting phases can
therefore increment encounter depth several times while contributing only one
later room commit. A non-counting phase emits its occurrence/start facts but no
depth effect. Phase structure the game prepares before room entry reads
preparation history and cannot become active because another phase increments
`biomeEncounterDepth` later in the same room; O's conditional Combat2 is the
first concrete fixture for this rule.

### Depth caches and room-history ordinal

`runDepthCache`, `biomeDepthCache`, and the route-wide room-history ordinal
advance at `commitRoom`, after the source's outgoing batch has already been
generated. Consequently:

- the source room's outgoing room and reward choices read its pre-commit depth
  caches;
- the source room's counting encounters may already have changed encounter
  depth when those outgoing choices are generated;
- committing the source updates depth caches before the picked target executes
  `prepareRoom`;
- the picked target's prepared encounters and shop inventory see the committed
  predecessor depth;
- the picked target does not advance the depth caches until it later commits.

A challenge switch's press and an Oceanus locked door's press are counting
encounter starts outside the room's envelope, so each raises the encounter
depth that later rooms' budgets and eligibility read.

The biome depth cache follows native `GetBiomeDepth` (`RunLogic.lua`), which
`UpdateRunHistoryCache` stores at `StartNewRun` (only once `RoomHistory` is
non-empty), on map load and in `LeaveRoom` after the room left joins
`RoomHistory`. It is 1 while the current room has `NextRoomSet`, and otherwise
counts back through `RoomHistory` to the nearest room with `NextRoomSet`. The
engine applies that rule once; rooms declare neither a history nor a depth
step. Each room-history record advances the cache by one: a room's commit
records its first exit, and a restored N main room or Hub adds a record only
when it is left again (the restore's map load recomputes the same value).
Leaving a `NextRoomSet` room (F and N Openings, every Postboss and
`Dream_PostBoss`) leaves it at 1. Preboss and Boss rooms reset nothing, so a
Boss is entered at its Preboss's exit depth and left one higher.

Room entry applies two absolute values. A `NextRoomSet` room's map load sets
the cache to 1 after the run's first room; then `StartRoom` applies the room's
`RunOverrides`, declared as `enteredBiomeDepthCache` (only F Openings, 0). A
Dream N Opening is therefore created, entered and left at 1; a Dream F Opening
is created at 1, entered and generates its doors at 0, and is left at 1. Either
way the rooms after a Dream Opening share the ordinary run's depths.

The semantic `enterRoom` event may record that an occurrence was entered, while
game-shaped room-history caches remain commit-time effects apart from these
entry-time values. Consumers must name the exact ledger they require rather
than treating "appearance" and "committed room count" as the same timestamp.
Candidate evaluation consumes the recorded source view directly and must not
advance the cache speculatively.

### Biome start

Composition begins each biome with one addressed `biomeStarted` event whose
payload owns the biome's resolved initial counters, the state before its fixed
start commits:

- A non-Dream route's first biome (F or N) begins at `biomeDepthCache = 0`
  with `biomeEncounterDepth` unset, route encounter depth `1` and room-history
  ordinal `0`: `StartNewRun` creates the first room before any biome record is
  set. An unset encounter depth reads as each native reader defaults it, and
  the first counting `startEncounter` makes it `2`. The opening's later commit
  applies its declared `biomeDepthCache = 1` delta.
- A Dream start and every later biome begin at `biomeDepthCache = 1` and
  `biomeEncounterDepth = 1`, matching the game's between-biome baseline; route
  encounter depth and room-history ordinal are carried from actual predecessor
  history after its declared biome-local resets. Native `EndBiomeRecords` sets
  that `1` when the start room starts, after the room and its encounter were
  created; no such encounter reads encounter depth (Intros use non-combat or
  fixed encounters, and a Dream F or N opening forces `OpeningEmpty`), so the
  planner seeds it at biome entry.
- N's Hub history additionally initializes generated-side-room and Soul Pylon
  spawn/completion counters at zero; I seeds its [Clockwork
  counters](../biomes/I_GAME_RULES.md#clockwork-state-and-physical-capacity).

An Intro has no `NextRoomSet`: it generates its outgoing target from the
initial source depth and advances the cache at commit. These are separate
events so generation contacts never depend on an implicit fold initializer or
a hidden opening exception.

### Generation and acquisition counters

Each physical target creation inside `generateOutgoingBatch` immediately
updates creation history before the next peer is evaluated. Incoming offers
likewise consume counted bags and apply offer projections in physical order.
None of those target offers enter acquisition history unless that occurrence
is later picked and its producer advances.

Acquisition-driven counters update at their producer point. Examples include
loot/use histories, ordinary-source history, and I's Clockwork Goal and
non-goal counters. A final room aggregate cannot safely reconstruct these
intermediate views.

### Biome transition resets

Biome-local resets occur after the fixed-linked Boss/Postboss sequence at the
layout transition boundary. They are not `exitRoom` defaults and are not
repeated by every room profile. The next biome starts from the reset state plus
any route-wide history retained by its declared transition policy. The closed
transition vocabulary is one ordered `resetCounter` effect over
`biomeDepthCache` or `biomeEncounterDepth`; every current layout declares both
effects in that order. Route encounter depth and room-history ordinal are not
biome-local and receive no reset event.

## History Views and Composition

Every fragment exposes conceptually distinct states:

```text
predecessorOutgoingGenerationHistory
  -> predecessor remaining local operations
  -> predecessorCommittedHistory
  -> prepare selected room
  -> preparationHistory
  -> enter selected room
  -> entryHistory
  -> ordered local operations before outgoing generation
  -> outgoingGenerationHistory
  -> generate and freeze outgoing batch
  -> ordered remaining local operations
  -> commit current room
  -> committedHistory
  -> exitHistory transferred to the selected target
```

The simulator need not persist a full state snapshot at every operation. It
must preserve the event order and be able to evaluate each rule from its exact
pre-operation view.

Fragment composition threads state while following the picked target:

```text
current RoomHistoryFragment
  -> generated target occurrences and incoming offers
  -> remaining current-room operations and commit
  -> picked target preparation and RoomHistoryFragment
  -> generated target occurrences and incoming offers
  -> ...
```

Unpicked targets contribute creation, offer, bag-consumption, and
offer-projection events at the source room's outgoing checkpoint. They never
execute an entered-room fragment and never emit concrete acquisitions.

Each physical target has a `roomCreated` event followed by a
`targetGenerationCompleted` marker. Room/reward legality, incoming-offer, bag,
and offer-projection events occupy that interval in physical order without
moving either boundary or changing the target's pre/post generation views.

### Biome reward walk

The biome reward chronology applies each history event through one seam table.
A seam reads the fixed walk context and the current walk state and returns the
next state, a possible Run State capture or target-slot history checkpoint, and
ordered accumulator emissions. Events with no reward seam only advance the
state to their sequence.

| Walk seam                                               | Reward handling                                                                                                                                                                                                   |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Biome start                                             | The Echo keepsake replay transition, before the first event.                                                                                                                                                      |
| Room prepared                                           | Opens the room's reward lifecycle; Fields optional reward counts; a Preboss first captures its received start state.                                                                                              |
| Room entered                                            | Room entry with The Centaur's cycle, Shrine and Well assessments, the room-entry Run State capture; a flushed delivery left unplaced halts the walk at its deadline.                                              |
| Encounter started                                       | Fig Leaf; the Ship pre-encounter Run State capture.                                                                                                                                                               |
| Encounter completed, boss defeated, interaction reached | One settlement handler, shared by encounter completion and the cleanup-window encounter Room Actions; the Gorgon condition is read at completion.                                                                 |
| Encounter ended                                         | End effects; a due Shrine delivery left unplaced halts the walk at its deadline.                                                                                                                                  |
| Offer point materialized, acquired; role advanced       | Offer materialization and reached-offer settlement.                                                                                                                                                               |
| Acquisition point reached                               | Acquisition settlement and Purging Pool sale nodes.                                                                                                                                                               |
| Outgoing generation, room created, target generated     | Batch generation, the pre-outgoing Run State capture and target-slot history; the Hub board flushes once every Hub slot participates; a Postboss room's creation judges a keepsake drafted at its unchanged rack. |
| Room exited                                             | Room exit and its Run State capture.                                                                                                                                                                              |
| Room departed                                           | The Chaos rooms clock, Fight Fight Fight decay and room-clocked Well uses; a Hub departure first captures its Run State.                                                                                          |
| Fountain used (Room Action)                             | Fountain rarity and the Purging Pool entry list's staleness judgment.                                                                                                                                             |
| Keepsake rack used (Room Action)                        | Rack equip and its equip results.                                                                                                                                                                                 |
| Eris interacted (Room Action)                           | Eris's curse.                                                                                                                                                                                                     |
| Well purchase (Room Action)                             | Stygian Well purchase and refill realization.                                                                                                                                                                     |
| Shrine deliveries scheduled (Room Action)               | Hermes Shrine initial delivery scheduling.                                                                                                                                                                        |
| Shrine purchase reached (Room Action)                   | The purchase's price and the refill purchase's delivery.                                                                                                                                                          |
| Shrine rush reached (Room Action)                       | The rushed item's spawn, and the Travel Deal refill realization at the first rush made with the trait.                                                                                                            |

After the last event the walk captures the Hub frontier's Run State,
evaluates every boss-door store, then records the blank exit-decision
frontier's target history. Boss-door stores are therefore evaluated after the
history loop, and their findings publish last, although each store belongs to
its source room's exit boundary.

Trait settlement within these seams settles a level-resolution role from the
opened state. A selected offer's settled state takes reward history from the
opened state and keepsakes from the Calling-Card-adjusted state.

## Possibility and Validation

An operation applies its one authored outcome at the
[one reached state](SIMULATION_AND_VALIDATION.md#one-reached-state). Counted-bag,
generated-store and reward-source outcomes with positive support validate that
choice; they are never alternative states carried forward, and the walk keeps
one total event order.

Validation occurs at contact points in that order:

1. catalog normalization validates profile operation kinds and references;
2. room/template normalization validates profile compatibility;
3. lifecycle execution validates authored offers and acquisitions against the
   state visible at their operation;
4. outgoing generation validates the authored batch against its exact
   generation history;
5. fragment composition validates the picked continuation and folds the result;
6. findings address the owning occurrence, offer point, acquisition, or batch,
   never a rendered row.

A final flattened history is insufficient evidence that every intermediate
decision was possible. The simulator must retain ordered events or equivalent
operation witnesses so validation cannot accidentally use a later state for an
earlier decision.

## Extension

The lifecycle model is intentionally extensible, but it is not a mirror of all
game callbacks. A new operation, effect, or event kind is justified only when
its ordering changes a supported declaration, authored choice, history ledger,
validation result, execution instruction, or runtime conformance finding.
Reuse an existing operation with a new declaration-owned effect when only state
mutation differs, and add an operation only when existing operations cannot
express the required ordering. [Contributing](../../CONTRIBUTING.md#lifecycle-seams-and-profiles)
lists what a new seam or profile must record.

Persistent NPC entities may transform or insert encounter phases during
`prepareRoom`. A Chaos or Anomaly detour changes route structure and therefore
composes at outgoing generation through a layout/route feature; it must not be
disguised as a local room event. Presentation-only callbacks remain excluded.
Unknown or deferred behavior is documented in audits and suppressed according
to the owning feature contract; it does not become a generic production
`unsupported` operation.

Runtime mismatch reports identify the room occurrence, lifecycle operation,
expected pre-state, observed event, and subsequent divergence. A mismatch
updates the relevant lifecycle profile or audit; the game module must not grow
an independent timing workaround.
