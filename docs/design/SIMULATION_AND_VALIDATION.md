# Planner Engine: Simulation and Validation

## Responsibility and Authority Map

The planner engine interprets an immutable authored project against an immutable
normalized catalog. It produces exact derived facts for validation, candidates,
the editor and execution publication. It is pure, deterministic and independent
of the catalog implementation, application framework and game runtime.

This is the engine entry document. Detailed contracts have narrower owners:

| Authority                                                   | Responsibility                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Authored Project Model](AUTHORED_PROJECT_MODEL.md)         | Persisted choices, addresses, codecs, atomic commands and topology closure |
| [Game Generation Rules](GAME_GENERATION_RULES.md)           | Physical batches, generation support, takeover and completion              |
| [Room Lifecycle Model](ROOM_LIFECYCLE_MODEL.md)             | Operation order, Room Action order, clocks, room history and resets        |
| [Encounter Preparation](ENCOUNTER_PREPARATION.md)           | Encounter choices, identity resolution, composition and introductions      |
| [Reward Model](REWARD_MODEL.md)                             | Stores, producers, shops, offers, acquisitions and settlement              |
| [Trait Offers](TRAIT_OFFERS.md)                             | Trait outcomes, the build in force, screen support and trait history       |
| [Candidate Evaluation Model](CANDIDATE_EVALUATION_MODEL.md) | Exact alternative queries and repair capabilities                          |
| [Execution Protocol](EXECUTION_PROTOCOL.md)                 | Engine-owned execution products and downstream responsibilities            |
| [Run-Start Installation](RUN_START_INSTALLATION.md)         | Start installations, loadout, run modifiers and snap mode                  |

This document owns their composition, evaluation coverage, finding chronology,
readiness and the explicit handoffs that keep these authorities coherent.

### Consumers

The application, [Draft Mode](DRAFT_MODE.md) and the run import are downstream
consumers, not engine stages: they use only the engine's declared entries and
own no game legality. Draft and the import build plans through the authoring
session over the same edit settlement the application's history uses, and ask
candidates and engine-owned queries for every alternative. The engine keeps the
persisted Draft settings and share code in its authored model.
[Engine Consumers](ENGINE_CONSUMERS.md) owns the entry tiers, the authoring
session's refusals, the hypothetical queries and how an export is added and
enforced.

## Engine Neighborhoods

Code sits with the semantic neighborhood that owns its policy, not the first
caller that needs a result. A folder is not another processing stage. Shared
normalized contracts sit below their consumers; assembly does not become policy
merely because it joins those consumers. Large coordinators are appropriate
when they own one chronological or atomic invariant.

## Key Terms

| Term                                                              | Meaning                                                                                                             |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [Selected cut](#selected-cut)                                     | The one chronology position of the selected attempt at which a block is published; nothing after it is evaluated    |
| [First blocking region](#first-blocking-region)                   | The earliest atomic region holding a finding; its findings are retained and later-region findings withheld          |
| [Authoring readiness](#authoring-readiness)                       | Which regions stay editable for required incompleteness, independent of the exact assessment stop                   |
| [Horizon](#authoring-readiness)                                   | The normalized boundary after the region the user must be able to repair; the first locked region lies past it      |
| [Settlement handoff](#settlement-handoffs)                        | A complete settlement product, the one state it leaves, with its findings and frontiers, merged once at its handoff |
| [One reached state](#one-reached-state)                           | What everything the user sees resolves against; branching is lookahead inside one decision only                     |
| [Run-state snapshot](#run-state-snapshots)                        | A read-only projection of the folded state captured at a checkpoint, never a second simulation                      |
| [Canonical vs retained product](#canonical-and-retained-products) | Only a complete-valid biome publishes a canonical product; otherwise the reached prefix is retained and assessed    |

## The Evaluation Pipeline

```mermaid
flowchart TD
  A["Authored snapshot + normalized catalog"] --> B["Materialization<br/>structural completeness, selected topology"]
  B --> C["Per-biome walk<br/>lifecycle chronology, history fold, settlement handoffs"]
  C -- "complete-valid biome seeds the next" --> C
  C --> D["Findings and readiness<br/>first blocking region, selected cut, authoring readiness"]
  D --> E1["Candidates"]
  D --> E2["Execution plan"]
```

Stages: [materialization](#materialization-products) and
[retained products](#canonical-and-retained-products);
[chronology](#chronology-and-history) and
[settlement handoffs](#settlement-handoffs);
[first blocking region](#first-blocking-region),
[selected cut](#selected-cut) and [authoring readiness](#authoring-readiness);
[candidates](CANDIDATE_EVALUATION_MODEL.md) and
[execution plan](EXECUTION_PROTOCOL.md).

These are responsibilities, not independent passes that may be freely reordered.
Reward acquisitions can affect later generation, and generation determines
later acquisition context. Their owning coordinators preserve that chronology.

`simulateProject` exposes data-only evaluation. Exact assembly construction
also carries opaque candidate artifacts from the same execution. Candidate
queries do not rerun the project to reconstruct them.

The result contains status, route processing regions, covered histories and
snapshots, findings, an optional selected assessment issue and summary. An
unconfigured project has explicit empty status; incomplete and invalid authored
plans are ordinary results. Malformed input, impossible catalog construction
and violated internal contacts throw contract errors rather than masquerading
as user findings.

`settleProjectEdit` composes a structural command with exact delivery and
pickup reconciliation before application history publication. It consumes the
before assembly and returns the final project and its exact assembly.

- Settlement stocks every blank stock slot the walk reaches
  ([Stock filled on first reach](#stock-filled-on-first-reach)) once nothing
  else is repaired; it places no row.
- Settlement places nothing the owner has not placed: a due Hermes delivery,
  Gold Gold Gold's duplicate and a matured clocked pickup arrive on their own
  and lie live until the owner places their pickup, and an unplaced required
  one stops the walk at its deadline with its placement finding.
- A placed delivery the edit proves displaced (valid before, invalid now: the
  walk has it due at another host) loses its row first. Then a row on a
  replaced item, a delivery, a rerolled reward, an Echo replay and a Gold
  Gold Gold copy the edit replaced are all judged and repaired by one
  [policy](ROOM_LIFECYCLE_MODEL.md#rows-whose-context-or-source-is-gone): a
  delivery due at another host arrives there as a new item. A displaced clocked
  pickup is removed only when its trait is no longer held; one whose held trait
  now matures elsewhere stays with its finding. Deliveries and clocked pickups
  are keyed by their source, so no inherited choice is reset for being newly
  reached; one that is invalid where it lands keeps its finding.
- A Steady Growth or Embryo outcome held at a room the walk left without its
  source landing there is removed as a replaced item, once the rows of
  replaced items are settled, as
  [Trait Offers](TRAIT_OFFERS.md#timed-outcomes) defines.
- Settlement carries out the policy for
  [rows whose context or source is gone](ROOM_LIFECYCLE_MODEL.md#rows-whose-context-or-source-is-gone)
  in every room the evaluation reaches: it judges each room-action row by what
  the edit changed, comparing the walk before and after it, and removes or
  keeps the row as that policy classifies it, through the row's owning
  removal command. Every generated batch's doors are settled the same
  way to its source room's declared exits, as
  [exit capacity](AUTHORED_PROJECT_MODEL.md#exit-capacity) defines; a door
  its source room lacks is never published. An installed route is not
  settled.
- The settlement names, by room, the removals the
  [policy](ROOM_LIFECYCLE_MODEL.md#rows-whose-context-or-source-is-gone)
  announces, with the countdown deliveries and trait drops a command takes
  from other rooms with their source, the doors a room lost and the replaced
  items whose observations it discarded. The room an edit addresses is the occurrence its command's
  address names or nests.
- Each repair consumes an explicit obligation or displaced owner. A repeated
  repair is not replayed: settlement stops and returns the last evaluated
  assembly with a settlement fault naming the owner. A batch whose doors cannot
  settle keeps them and its fault, while the edit's other repairs still settle;
  when both fault, the door fault is the one reported.
  A fault signals an engine defect, not an authoring task: the application
  publishes it beside the assembly, never as an editor finding; dev builds warn
  in the console and bug reports carry the current one.

```mermaid
sequenceDiagram
  participant App as Application
  participant Eng as Engine
  App->>Eng: semantic command + before assembly
  Eng->>Eng: apply structural command
  loop while an obligation or displaced owner remains
    Eng->>Eng: edit settlement (displaced pickups, rows gone)
    Eng->>Eng: re-evaluate the project
  end
  Eng-->>App: final project, assembly with findings and readiness
  App->>App: publish to history
```

The upgrade settlement settles a plan saved before schema 103 the same way,
once, silently, inside its migration to the current schema and with no
command, after a plan saved before 99 has its timed outcomes recovered. With no walk before an
edit, it removes only rows the plan itself shows lost their context or source,
as the
[policy's upgrade paragraph](ROOM_LIFECYCLE_MODEL.md#rows-whose-context-or-source-is-gone)
lists; every batch's doors settle, and a row whose loss the plan cannot show,
such as every reroll whose reward is gone, stays with its finding. Loading a
current plan and projection remain read-only, and Undo/Redo restore the
settled snapshots.

Evaluation rebuilds synchronously for a new authored snapshot. Application
caching may reuse a complete assembly for the identical immutable project,
including Undo/Redo. Within the engine, decoding and the route walk reuse
untouched biome plans and complete biome results by identity, so a changed
input misses for its biome and every later one and nothing is invalidated;
reuse inside a biome is what [upstream precedence](#upstream-precedence)
allows.
There is no semantic dependence on a background worker, invalidation graph or
mutable application singleton.

### Upstream precedence

An edit never changes anything upstream of where it is made: what the walk
reaches before a room is decided by the authored state before that room, never
by anything authored inside or after it. An edit may invalidate what comes
after it. A conflict between two authored things is reported on the later
one, so the earlier stays valid and only the later carries the finding;
things that settle together at one point, such as two resource targets in one
room, each carry it. Authored values are therefore held and judged where they
take effect: a resource target is judged as the walk reaches its room, against
the targets before it, and a
[timed outcome](TRAIT_OFFERS.md#timed-outcomes) is held at the room where its
source lands, so writing either leaves everything before that room upstream.

The walk's state at a room's start is therefore a complete product of the
plan before that room, which a corpus witness holds for the plan-end edit at
every walked room and for its other edits at a sample of rooms: editing the
room or anything after it leaves everything the walk published before the
room's start unchanged. The engine corpus lane runs it over the whole
equivalence corpus, and the everyday engine lane over a fixed sample of it.

Each biome walk keeps its state at every room start it published: the
history composer's position and the reward walk's reached state there, cut
before the room's own lifecycle and outside any open encounter. A room start
is the start of every room on the selected spine; a Hub is cut once, at its
PreHub, so every room visited during one stay in the Hub continues from
there, and a Ship room's phases lie inside its own start. When an edit is
settled, the engine evaluates the edited plan from the assembly it last
evaluated: each biome walked from the same predecessor, loadout and route
inputs continues from its latest room start whose upstream the edit left
unchanged, and otherwise walks fresh. The upstream of a room start is every
room entered before it, the decisions those rooms own and the linked doors
leaving them, every door the walk created before it (in full where the plan
does not take it; where it does, what the door's creation drew for the room
it leads to, such as its reward and Fields cages), and the biome's own state
and Echo results. The result is the one a fresh evaluation gives, which the same witness
checks for every edit it makes. This is the engine's own explicit reuse of a
product of its walk, never an invalidation graph; consumers only hand the
engine back the assembly it gave them, and the room starts live only on the
biome assemblies already retained, so history holds nothing else for them.
Rules that read ahead of the walk
belong to execution publication, which may look downstream, never to
legality.

## Authored State Is Not Evaluated Truth

Commands answer whether a transition is structurally representable. They check
ownership, supported shapes, static domains and topology closure; they do not
require a successful simulation or erase choices that later become invalid.

The [ordered command reconciliation](AUTHORED_PROJECT_MODEL.md#commands)
closes source changes and generated state atomically, so a generated pickup's
source, entry and action agree when the command returns.

Materialization does not repair missing authorship either. It resolves every
fully authored structural fact it can and leaves the first missing value
addressed. Only referenced occurrences participate. Unpicked offered rewards
can be active while the same room's entry-only Shop or feature state is dormant.

### Materialization products

Room templates produce complete declaration-specific reward, encounter and
lifecycle leaves. Common room assembly adds acquisition sites, features,
action domains, roster and timeline in their required order. Template products
such as Ship state may also support local authoring without a separate
materialization interpretation.

Generated-batch construction resolves source, physical targets, store/batch
state and continuation. Progressive traversal determines how much of that
structure can be assessed. A retained target with an unresolved acquisition
child must not erase its already-generated siblings.

Occurrence identity is independent of game name. Repeated room declarations
create distinct offered occurrences; only selected entry contributes appearance
and room-local effects. Boss and Postboss are ordinary occurrences, not an
evaluation unit merged with Preboss. Materialization publishes the one linked
door a fixed link opens from its source room, with its target and the store it
rolls; outgoing status, completeness, plan end, Clockwork doors, execution
assembly and consumers follow it as they follow an exit decision, while
history reads the saved links canonically.

### Canonical and retained products

Only a complete-valid biome publishes a canonical snapshot, final history,
completion transition and seed for the next biome.

`materializedPrefix` retains the maximum structurally materializable prefix.
`assessmentPrefix`, when present, is the smaller structure reached by the
[selected cut](#selected-cut) through the first blocking product. Coverage,
history, findings and candidate artifacts refer to the assessed product, not
every retained materialized leaf. The authored document retains any remaining
suffix.

Canonical rooms retain addresses, resolved identities, active local products
and the one action roster/timeline. They do not copy catalog predicates,
labels or candidate arrays. A canonical snapshot is not execution JSON.

## Completeness, Validity and Coverage

Completeness asks whether the required concrete choices exist. Validity asks
whether reached choices are possible. Coverage says which facts were actually
assessed. These axes must remain distinct.

| Biome state                                         | Available product                                                          | May seed the next biome? |
| --------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------ |
| Start or required field not materializable          | Exact incomplete frontier, no assessed snapshot                            | No                       |
| Incomplete with a reached prefix                    | Materialized prefix, assessed history and repair contacts                  | No                       |
| Complete or incomplete with a reached invalid value | Retained materialization and the selected cut through the blocking product | No                       |
| Complete and valid                                  | Canonical snapshot, final history and completion transition                | Yes                      |

Route evaluation composes a complete-valid prefix, at most one progressively
evaluated active biome and an unassessed suffix. A downstream page may expose
authored structure and declaration domains, but never simulates from a guessed
predecessor completion. Earlier invalidity and later incompleteness may coexist;
invalid presentation does not erase the missing owner's identity.

Completeness follows active ownership: offered targets require offer-time
leaves; picked rooms require their entry-time leaves; active generated pickups
and selected children require their own choices. Dormant retained values do not
create findings. An empty optional purchase order is complete, while a missing
required action remains a repairable incomplete state.

### Authoring readiness

The exact assessment stop and the authoring lock are not the same point.
The engine normalizes required incompleteness to the next boundary after the
region the user must be able to repair:

| Missing input       | Region still editable      | First locked region      |
| ------------------- | -------------------------- | ------------------------ |
| Route-start loadout | Loadout                    | First occurrence         |
| Occurrence interior | That occurrence's interior | Its outgoing decision    |
| Outgoing decision   | That outgoing decision     | Selected next occurrence |

Earlier regions stay editable and later authored values remain visible.
Invalidity alone creates no readiness lock, and unassessed is not itself a
lock: past a blocking product, a control that needs a reached context has none
and shows read-only with the unreached hint, which follows coverage, not
readiness.

The same semantic chronology locates the missing owner, normalized horizon and
queried command owners. A timed outcome (Steady Growth, Transcendent Embryo)
is addressed and located by the room it lands at, for the horizon and its own
edits alike.
Jointly generated products, such as a Hub board or
side-room sibling generation set, remain atomic. A Hub's missing next visit or
fountain use is its outgoing decision: the Hub's board, stays and fountain and
every visit settled before it with its side rooms stay editable, while later visits, the interiors of
board rooms no settled visit entered and the Hub's exit are locked. The
application applies this product; it does not infer chronology from tabs, rail
order, a target index or the component containing the finding.

An unresolved delivery or nested trait child must not prevent arranging and
repairing actions within the same occurrence. Conversely, opening-room editing
cannot bypass an incomplete loadout merely because it uses another control.

### Plan end

A route's [plan end](AUTHORED_PROJECT_MODEL.md#route-scope) classifies per
biome as terminal (the biome's terminal completion room: the ordinary biome
end, every later biome dormant), cut (any other selected room) or unreached
(off the selected spine). A cut ends the plan at the end room's Leave point:
it evaluates the authored plan without the end room's exit selection and the
linked door it opens, and in a Hub without the actions after the end's visit
and the side rooms after it. Everything up to leaving stays evaluated: the end
room settles its whole Timeline, opens its authored doors as a batch with no
selection (their rewards drawn by the batch's store rules, its hidden door
settled with them), settles its door and cage rerolls, commits and exits, and
records no departure. A room with no authored doors opens none, and a Hub
source, Preboss or Boss end has no batch. Completeness stops at the end: the
end room's authored doors must be complete (store, Fields roll and every
physical door), never its exit selection. The rooms behind its doors are
offered, never entered, so nothing inside them is assessed: a resource
placement there raises no finding, like one
[off the selected route](#first-blocking-region). The ended biome is `ended`: valid, with
prefix coverage and a canonical snapshot of its rooms through the end, the
end room's doors its last batch, which execution assembly publishes like a
complete biome. The route stops there and lists the later configured biomes
as after the end; they and every room past the end are retained, never
assessed, and raise no findings. An unreached end is the route-owned
`planEndUnreached` finding: the biome is assessed unmarked and the route still
stops after it. A plan valid through its end, terminal or cut, is eligible
for publication.

Under an ended horizon, readiness asks the plan-end extent. Inside the plan,
and editable: the end room with its doors, their offers, rerolls, hidden and
additional doors, every room entered through it, the end visit's side rooms
(entered or not) and their order, rooms offered beside or before the end room,
board rooms no visit enters, the board and its offers. Past the end, and
locked: the end room's exit selection (its doors too while it authors none),
the rooms behind its doors, rooms entered after the end and their side rooms,
later Hub visits (an appended one included), a fountain use or reroll after
the end visit, and their offers.
Candidates treat the ended biome as reached, the end room's doors included;
owners past the end are unreachable because the ended product does not contain
them, and Hub visit-order alternatives apply the end. The engine's plan-end
availability answers whether a room can take the end: it must be on the
selected path and the plan ending there must be valid, which a room with door
rerolls or any other settled action up to leaving can be.

### First blocking region

Producing authorities attach exact semantic owners to findings, and aggregate
evaluators attach an internal atomic-region key while producing them.
Progressive retention uses existing materialization, generation and lifecycle
chronology to locate them; the locator never infers grouping from finding
codes, finding-array order or UI sections. One regrouping is central: every
finding chronology locates inside a room's Overview joins that room's one
Overview region, whatever region its producer attached, because the Overview's
facets are simultaneous facts of entry. Every finding in the first region is
retained, and later-region findings are withheld.

An incomplete or invalid configured route publishes exactly one assessment
issue: its semantic repair owner, stable region identity, incomplete/invalid
kind and nonempty collection of reasons. Valid and empty routes have none.
Related reasons retain their exact child origins even when repair belongs to
the containing offer. Exact duplicates collapse by semantic identity and
evidence. Independent repairs sharing a checkpoint follow the engine's
semantic ordering, never presentation order. An unlocatable finding is a broken
engine contract.

Detailed findings remain available to their owning repair, candidate and
delivery-placement consumers. They are not a competing route-level agenda.
The selected issue comes from the same assessment stop that governs coverage;
its containing repair owner neither moves that stop nor sets edit readiness.
A picked host's resource-placement error participates at its room's Overview.
A placement whose host is off the selected route, behind a door, Chaos gate or
Contract door the plan does not take, is inactive like one past the plan end:
kept as authored, never judged, counted by no other placement's rule, raising
no finding and publishing no point until that door is taken again, when it is
judged as any other. A Hub board or side room no visit enters is not off the
route: its finding sits where its last chance to be entered closes.
Invalid Fig Leaf choices remain repairable but cannot publish a normally
executed encounter as assessed continuation.

The blocking owner retains its repair capability when reached. Later history
effects, findings and capabilities do not become true merely because their
authored controls still exist. The candidate session answers whether an
exact context exists for a native setting's owner (Ship phase count, reward
wheel, Hub slot and action order, side-room generation and order, Fields point)
by reading retained products or authored structure only; it evaluates no
candidate and replays nothing. No candidate-only evaluation or UI fallback may
restore withheld semantic facts.

### Selected cut

Every block, in an ordinary, fixed Boss or Postboss, opening or Hub-visit room,
on the Hub board or its Handoff, or at the biome start, is published through
one cut of the selected attempt.
History, the reward walk, door generation and encounter support are cut at the
same chronology position; products before it are the selected attempt's own,
with their candidate capabilities, and nothing after it is evaluated. Every
blocking finding carries that position; an unpositioned block is a broken
engine contract.

Where the cut falls follows the room's
[stages](ROOM_LIFECYCLE_MODEL.md#room-stages):

| Block                                                                                                                                                                                                                                                                                               | Cut and published products                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview: anything fixed on entry, such as the room's layout, its objects' anchors, Shop, Shrine, Well or Contract inventory, a challenge switch's placement, encounter or elite, any phase's encounter identity, composition, customization or introduction, or a picked host's resource placement | After the whole Overview. The room is entered with its `roomEntered` snapshot, its entry effects (Preboss delivery flush, forced-Chaos spark, the Fields cages' spawn with its Forfeit and keepsake decisions) and the continuations created on entry, as on success minus the failed product. The Overview is the repair region; the Timeline and Exit are unreached. |
| Timeline, including the doors opening                                                                                                                                                                                                                                                               | At the start of the blocking product. Earlier Timeline products are kept. Coverage publishes the room's `roomTimeline.blockingRowKeys`: every Timeline row that settles an owner of the blocking region, whether or not it carries a finding. Later rows, the Exit and later rooms are unreached.                                                                      |
| Exit work                                                                                                                                                                                                                                                                                           | At the failing exit contact. The Timeline, door selection, commit and `beforeRoomExit` snapshot are kept; the room does not exit.                                                                                                                                                                                                                                      |
| The next room                                                                                                                                                                                                                                                                                       | The source room has committed and exited first: its Shop completion, resource element grants and `beforeRoomExit` snapshot are kept. Nothing in the next room changes the source room's door selection.                                                                                                                                                                |

Overview assessments read only entry state, never a Timeline product. The
blocking product is the engine atomic region of the blocking finding, so every
row it owns stays editable at row level (order, removal, purchase
participation). Inside it, only rows at or before the failing contact have
reached inner capabilities; later rows show their inner pickers read-only.
Findings arise only at or before that contact, so no repair is locked.

Every block in an entered room also publishes the room's stop on coverage:
the room, whether it stopped in its Overview, Timeline or exit work, the entry
of its lifecycle Timeline it stopped at, and whether the walk reached that
entry. Entries before the stop are reached and every later entry is not. A
stop **at** its entry reached it and is blocked on that entry's own contact,
so the entry stands with its controls to repair it; a stop **before** its
entry did not reach it. The stop is where the walk actually stopped, never
past it: it claims no entry the walk did not pass. Whether a lifecycle point
of the room has happened is read from this split alone, at the entry the
point belongs to
([Room Lifecycle Model](ROOM_LIFECYCLE_MODEL.md#lifecycle-structure-and-authoring-timeline)),
never from where row ranks draw its boundary.

| Stop                                                                                                                                                                  | Entry                                                                                                      | Reached |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------- |
| Overview                                                                                                                                                              | The entry after **Room entered**: entry and its entry effects are reached, nothing the Timeline settles is | Before  |
| A Timeline row                                                                                                                                                        | The first row of the blocking product the walk reached by the contact                                      | At      |
| A placed row whose order findings name only required actions not placed yet, each insertable at the row's gap, which the live row answers                             | That row, which the blocking product no longer claims                                                      | Before  |
| A contact with its own entry (a Fig Leaf at its phase start; Aetos, the Gorgon condition, a Nemesis bet or an Anomaly's capture at its fight's **Encounter outcome**) | That entry                                                                                                 | At      |
| A door's generation or offer once its room is set, or the store such doors draw from                                                                                  | **Doors open**                                                                                             | At      |
| A boundary's own contact: Boss defeated's Judgment, an encounter end's due outcome, a wheel's offers at **Wheels open**                                               | That boundary                                                                                              | At      |
| A required item left unplaced, at its deadline                                                                                                                        | The first entry the walk did not reach                                                                     | Before  |
| Any other Timeline contact                                                                                                                                            | The entry after the last boundary the walk passed before the contact                                       | Before  |
| Exit work, after the room committed or as a restored room departs again                                                                                               | Past every entry                                                                                           | Before  |

An unset door room, batch rule, batch state or required biome field is not a
walk contact but completeness input: the walk passes the room's whole Timeline,
since nothing after the doors open reads the door offers, and the plan stops at
the room's exit decision.

The blocking product's rows are the row whose own contact the blocking region
is (a Well or Pool reroll's list, a Pool sale, a wheel's choice) and every row
that settles an owner of the region: besides a row's own acquisition or reward,
the Keepsake Rack settles its selection and equip result, a fountain use its
rarity outcome and the Pool list it makes the Pool regenerate, a Well purchase
its Fateful Twist (a Travel Deal refill's Twist is judged at the refill
purchase, so its row) and its initial or rolled item, and a Shrine purchase its
initial item. A Travel Deal restock is judged at the earlier purchase that
restocks it, so it has no row. A row is claimed only when the walk reached it at or before
the blocking contact: never a later row of the same stretch of the Timeline,
nor a wheel's choice row while its offers block at **Wheels open**, which
settles with them. A Ship phase's post-combat rows run between its **Combat
ended** and **Encounter ended**, so the walk reaches them while that encounter
end is not yet passed. A contact inside a reached row's own settlement, such as a
Travel Deal restock judged at its purchase or an Artificer item judged as its
source's pickup converts, stops at that row. A contact entry lies past the
contact when a boundary before it was not passed; an encounter end is passed
once its end effects apply, or, for a phase without them, once the walk goes
on; a Combat ended once its encounter completes. A stop that claims neither
takes the boundary rule instead.

A Hub board or its Handoff and a block at the biome start have no room stop.

Encounter support follows the same cut. Every phase of a room prepared through
the cut keeps its identity, composition, generation and roster support, since
those read only the room's preparation and entry state. A phase that started
before the cut keeps its status and Fig Leaf support, and its Aetos and Gorgon
support once the walk reached its outcome, including an outcome blocked by an
Aetos or Gorgon finding; a phase blocked at its own start by a Fig Leaf
finding keeps its status without execution and its Fig Leaf support.

### Generated-batch retention

Outgoing generation publishes one decision-owned assessment, including its
ordered target assessments and any batch-policy evidence. Each target retains
its exact generation pressure and target-local evidence.

A block before generation publishes no assessment. The doors opening is one
blocking product because door offers share one offer-time store: an invalid
door offer keeps the whole batch, every door's generation and offer
capability, and blocks at the source room's Timeline, not its Exit. A physical
target generation failure retains completed targets and the bounded repair
contact at the failing target. A block in a later acquisition child retains
the already-generated batch. An unresolved trait or Pom must neither equip its
effect nor retroactively discard the source doors. Shared generation rules
serve selected validation, candidate support and workspace consumers.

## Chronology and History

`SimulationState` is the immutable authority for the one reached state's live equipment,
trait history, Arcana/Fear, keepsakes, Hex progression, Well effects, reward
bags/history/priorities, persistent offered-reward lookups, the transient
per-map transition-offered reward types, pending Shop or Shrine work,
pending trait offers and uncollected resource objects' stored amounts. It also
carries the reached route position and history view.

Pending trait offers record each spawned, unopened trait-bearing loot by room
as its build in force: which build made its options (spawn, close rebuild or
open rebuild), the substates that build read, the substates of its earlier
builds that its close spends from, the arguments only its spawn build reads
and its sticky marks. They change only through spawn, open, room exit and one
closed transition: a screen completion rebuilds every record in the room,
while Steady Growth, Transcendent Embryo, fountain rarity and a Nemesis trade
reset them to an open rebuild. Each build reads its room's offer facts, a
product of room materialization, and the source facts its producer set. The
[Trait Offers](TRAIT_OFFERS.md#build-in-force) owns the policy.
Transitions return a new state while retaining unchanged substates; replacing
trait history also updates the reward kernel's derived trait facts and, when
Barren starts or ends, the per-card Arcana it unequips or re-adds at Epic,
atomically. Echo's Common keepsake copy is a keepsake-ledger fact recorded at
the biome start that found the captured keepsake unheld.
Catalog declarations remain separate from acquired instances and their clocks.

Eligibility consumes the exact reached state plus explicit operation context:
source policy, generation view, store contents or peer-generation contact.
Callers must not assemble parallel copies of live player facts or silently
default a missing state. Pure adapters derive narrow kernel requirements from
that state. Whether a contact consults a fact is distinct from the fact itself;
for example, inventory consults persistent Hub offers while ordinary acquisition
settlement does not.

Earlier source witnesses remain explicit when they differ from current state,
such as Travel Deal's post-purchase generation facts and a pending trait
offer's build in force. Evaluation products and executable candidate/continuation
capabilities remain outside `SimulationState`. The state is neither a service
container nor an inspector summary used to authorize transitions.

The lifecycle authority determines operation order. History folding owns
sequence validation, paired-event closure, counters, room/ledger views and
the immutable result. Reward chronology owns the reached reward state, findings,
producer frontiers and candidate capture alongside that fold.

Each operation consumes explicit pre- or post-operation facts. Important axes
must never be collapsed into a generic room number:

- creation includes unpicked offers; appearance requires entry;
- counted bags deplete on offers; loot/use history changes on acquisition;
- entered-store history follows declaration policy, not visible reward kind;
- encounter depth and room-history/depth-cache advancement are independent;
- outgoing generation reads its declared source checkpoint, not later pickups;
- biome resets change only declared local state; route history carries onward.

Exact timing and source concordance belong to
[Room Lifecycle Model](ROOM_LIFECYCLE_MODEL.md#counter-and-cache-timing).

### Room layout

Each entered room's horizontal flip and entry settle at its entry, from the
room the walk last left and the door between them; the reached state carries
that left room and its settled flip across rooms and biomes, and nothing else
reads it. One derivation rule owns the chain:

- The previous exit direction is the taken door's canonical direction,
  mirrored when the left room was flipped. It is unknown at run start, where
  the left room ignores exit direction (Chaos, Dream Postboss), has no
  `HeroExit` for the door, or left through a door spawned at runtime (a Chaos
  gate or the Contract door). An
  ordinary exit is its door in the game's door order, a Hub slot or side room
  its map door, and a linked door or biome transition the left room's only
  door.
- The room's flip is unflipped at run start; decided by the door where the
  room has a Left or Right entrance and the exit is known (flipped exactly
  when they differ, and always after a compass exit); otherwise a roll,
  fixed where its chance is 0 or 1.
- The entry is forced where the left room's door or the room itself names
  one. Otherwise the eligible entries are the pairs whose live direction (the
  canonical one, mirrored when the room is flipped; a pair naming no
  direction never matches a known exit) equals the exit, every pair when the
  exit is unknown, and the lowest start with the lowest end when none
  matches. While the flip is a roll and the exit known, each entry names the
  flip that makes it eligible, so choosing it decides the flip.

The mirror rule is a static read the in-game probe confirms or corrects
inside this one rule. Each settlement publishes the arrival, the exit
direction it read, the flip (fixed, derived or a roll with its authored,
entry-implied or default value) and the entry (fixed, derived, a choice among
the eligible ones with its authored or default value, or unknown for a room
without entry points). Authored values the settlement cannot hold are Overview findings of
the room: a flip where the room does not roll one, and an entry outside the
eligible set; both are kept, never rewritten. The same Overview reports
object anchors the room cannot hold. The candidate session answers each
entry with the whole-layout edit that picks it, and the layout query adds
both rolled flips, so no offered edit reaches a combination the rule rules
out.

### Positions filled on first reach

Every positioned item the game would place at random has a stored position,
filled once like [stock](#stock-filled-on-first-reach): the edit whose
settlement first reaches a room stores, as part of that edit, a position for
each such item it holds without one, so one Undo reverts both. The items are a
rolled flip, an entry the game picks among several the flip allows, each
anchor object, each active Fields cage, optional reward and Nemesis slot, and a
Chaos gate's spawn point; whatever the room or its arrival door decides stays
derived and unstored. Each blank item scores every eligible point by a stable
hash of its semantic identity and the point, and takes its best point that no
stored position or earlier claim holds. Items of one room claim in the game's
spawn order: anchor objects in native order (the Well's pin is its own, never
stored; a Shrine left no free anchor stores None), Fields cages, then optional rewards, then Nemesis off its excluded
points; a rolled flip draws first and the entry among those the flip allows.
The walk reads the same draw for an item still blank, so storing it leaves the
walk unchanged and the fill is collision-free: an edit whose only fills are
positions publishes the walk that drew them, with no second walk, while a
stocked slot changes what the walk judges and is walked again.

After that a stored position changes only when the owner changes it. Two items
on one point, or a point an upstream edit makes ineligible, keep their values
and raise their findings; nothing is re-claimed or displaced. Filling a
position is not an edit of its room: it removes no retained stale row there.
Filling stock is: stock changes what the room and later rooms can buy, sell or
reroll, while a position can at most collide with another position in its own
room. An item left no free point stays blank, which only an invalid or
over-capacity room can reach. Authoring products show stored positions only;
execution publishes every reached position. Draft and the run import take the
filled positions; the import writes the record's points over them. Loading a
plan saved before positions were stored fills its reached blanks once, the
same way.

### Stock filled on first reach

A Stygian Well's rolls, Travel Deal restock and Fateful Twist results, a
Hermes Shrine's items and Travel Deal refill, a Pool of Purging's lists, a
World Shop's items and Travel Deal item and an Infernal Contract pedestal's
item are stored, never derived. A blank
slot the walk reaches is an incomplete finding where it is generated, and the
edit whose settlement first reaches it stocks it as part of that edit, so one
Undo reverts both. The stock is a stable legal draw: each slot scores its
legal values, those the slot's generation contact admits there, by a stable
hash of its semantic identity and the value, and takes its best value that no
stored slot or earlier claim of the same group holds. A draw never takes an
item the game offers only on live hero state the planner does not model, such
as a Last Stand item, offered only while the hero is missing a Last Stand; the
owner may still choose one. Slots claim in slot order; a reroll's last drawn
slot avoids repeating every item on show before it, which the game's ban rules
out. A World Shop stocks one slot at a time,
each from the values its joint inventory admits beside its stocked peers. A
Travel Deal restock draws under its triggering purchase's identity, a World
Shop's from the restocked slot's values. A Contract pedestal, spawned once the
walk reaches its Preboss holding the Contract, draws from the options its slot
admits after every other stock is filled, as its draw sees the Shop its room
stocked first.

A stored value an upstream edit makes illegal keeps its value and raises its
finding, with two exceptions. A Pool list that an edit makes stale (a listed
boon the edit leaves unchanged, which the walk did not judge stale before it,
is no longer held or eligible where the list is judged) is redrawn in the
same edit on its unsold slots, as the game regenerates it; sold slots keep
their trait and a list showing fewer slots blanks the rest. A list already stale before the edit, including one
whose value the owner set to a boon not held, keeps its values and finding
through every later edit that does not change them. A Travel Deal restock
(World Shop, Shrine or Well) whose triggering purchase or rush the edit
changed is a new item: the old item and its purchase go and a new one is
drawn.

Rolls of one Well or Pool are stocked in the order they are shown, each
after the ones before it are stored, so a reroll's ban sees what was on show.
A slot with no legal value stays blank with its finding and does not stop
later slots from stocking. Loading a plan only stocks its blank reached
slots, the same way, so a loaded plan is complete; a stale Pool list it holds
keeps its values and finding.

### Persistent and multi-phase rooms

All room shapes compose through the same history fold and generation
authorities; the biome documents own concrete policies, and none needs a second
validator or history fold. N's board generates in physical order and is
traversed in authored visit order; a main-room restore reuses its occurrence
without creating a room, reoffering its reward or replaying its lifecycle.
Side-room generation and entry stay separate events that the same fold composes
with exact visit/restore identity. Multi-phase H, O and P rooms take their phases from declaration-resolved
envelopes (P preparing them sequentially); phase completion, end effects,
reward readiness and pickup are separate facts, and several encounters still
make one room commit. Anomaly, Chaos and Zagreus keep their distinct topology
forms.

### Clocks and trait history

Lifecycle decides when clocks advance or due effects run. Effect transitions
return complete history and due products; they do not create independent
schedulers. An automatic mutation and a newly available pickup are different:
the pickup's appearance does not apply its eventual acquisition.

Trait history separates chronological events from current equipment.
Removal does not erase prior acquisition, one-time selection, provider or
Denial history. Shared predicates derive slots, elements, rarity counts and
upgradeability from the same ledger.

Within a sequence group, trait folding applies element derivation and
rarity-floor promotion for newly activated or rechecked sources after the whole
group, not as independent handlers in arbitrary order. Source-time target
generation and application against current history remain distinct.

## Settlement Handoffs

### Complete products, not shared side effects

A settlement result is more than the state it leaves: ordered findings, entry
and role frontiers, derived-entry frontiers, trait-child checkpoints and
timeline facts travel with that state, or with its absence once a block stops
it. Callers merge once at the chronological handoff.

Site traversal owns entry order and unpicked candidate probes. Conversion
generation returns its replacement source, roles, state and findings. The role
coordinator owns immediate recursion versus deferred pickups. Neither passes
a mutable accumulator into the other or replays settlement to recover a lost
frontier.

For example, a reached All Together child with no target needs both its finding
and exact pre-effect context. Returning only an outer successful state loses
repair context. Returning only the finding allows navigation but leaves the
picker unable to propose a correction. The unresolved effect must not enter
history while its exact repair contact remains available.

Artificer uses the current bag at each conversion; a prior conversion can
change the next one's support. The generated replacement is separate from its
later pickup. Source capabilities, conversion history and replacement
acquisition must not be conflated.

### Pickup legality at its row

The walk judges a pickup's legality when it reaches the row where the game
decides it, from the state there; nothing judges it ahead of that row, at the
doors opening or otherwise. A Sea Star copy is judged at its own row from its
source's settled pre-acquisition state: the game rolls Sea Star as the source
is used, and the copy's row always follows its source's, so a copy of a
pickup that settles late in the room (an Artificer replacement, a drop in a
Shop) is judged once that source has settled, and a copy whose source the
walk never settled is refused. A required entry's repair finding sits at its
own row. The pickup's static
[property record](REWARD_MODEL.md#pickup-properties) bounds what any judgment
can allow.

### Shop settlement

Shop inventory generation and acquisition settlement are different products.
The ordered Shop coordinator retains the inventory witness, the reached
purchase state and pending state across interleaved actions; an inventory with
more than one generation witness is a contract failure.

Travel Deal's restock and Echo's double shop are judged at each purchase, from
the traits held before it, as the game checks both while taking payment
([restock audit](../audits/traits/ALL_TOGETHER_AND_SHOP_TRAITS_GAME_DATA_AUDIT.md#physical-world-shop-restock)):
a first purchase that grants Travel Deal does not restock itself, and no
Shop-entry snapshot stands in for either. A restock then uses its settled
triggering purchase and post-purchase generation facts. Echo Gold consumes its
use and registers the duplicate as a pending trait offer before the source
acquisition, and the source screen's completion rebuilds it. Resuming the room
must not regenerate inventory, replay the first purchase or substitute
Shop-entry history for those captured contacts. Room exit closes pending
inventory. Exact ordinary/boosted item witnesses remain distinct even when
their resolved god is identical.

The [Shop contract](REWARD_MODEL.md#shops) owns inventory, participation,
supplemental entries and sufficient-resource policy. Paid purchases and free
pickups share acquisition authorities without losing their instance-specific
capabilities. Mystery Boon source settlement belongs to its acquisition, not
a dormant unpurchased inventory row.

Chronology records where each reached object room's authored actions end, and
engine-owned authoring queries publish what each of its objects allows there,
each with the command that appends it: a Stygian Well's or Pool of Purging's
stock on show, one item or none per slot, which its purchase or sale must
take, and its reroll with its cost, a World Shop's unbought items and its
live Travel Deal item with the values the reached state can stock there, a
Hermes Shrine's unbought items to buy and bought ones to rush with its live refill,
whether the Pedestal can be collected or why not, and an Oceanus lock host's
lockable doors with each one's lock command (from entry), each locked door's
press, placed last or before the door's first reroll, which its fight must
open, and its fight, generated at the press or, before the press is placed,
where the room's actions end, and the doors still locked when the room is
left. A challenge switch's claims publish, for each outcome, whether the claim
is opened by a second press and the pickups it leaves (a Time claim's gold is
gushed, not left). A room's anchor query publishes its `ChallengeSwitchBase`
anchors: each object it can hold in native spawn order (Well, Pool, Shrine,
then switch, and a Pool its route excludes), whether it is fixed, the anchor
it takes, why native could not spawn it and the commands placing or removing
it, and each anchor's choices. A Hermes Shrine with no free anchor has the one
choice None: its store rolls on entry without the object, sells nothing and
is left out of the Shrine spacing, while its stock still blocks the room's
exit rewards; None stored where an anchor is free is kept with its finding. Every room feature the owner can switch on
states why it cannot appear in one shared vocabulary of typed refusals, each
rule with its own values: the anchor objects', a Chaos gate's and an Infernal
Contract door's at their reached source, and each resource spot's for every
entered host of its family. A room that never holds the feature by its
declarations (no host declaration, `SecretPoint` or anchor, or no Chaos room
in its biome) is no toggle target and carries no such refusal; a source
requirement names the rule that fails, the route standing in for save
progression such as `ChaosUnlocked`.
A structural authoring query answers, for any of those purchase commands, every
index it may place its purchase at instead of appending.

The gold query prices each reached purchase from the price facts its
settlement published and walks the [gold ledger](REWARD_MODEL.md#gold-ledger)
from the gain facts each contact published: each room reached through its exit
reports its gains, spending and balances, each purchase the balance before
it and the chance that balance covers its price, and any history point the
balance held once every gold entry through it settled. A purchase is found by the
owner of its row, and a Shop purchase also by the Shop offer it buys. A
purchase the room offers but the plan does not hold yet is quoted on request
at a live-room gap: its venue resolves as its settlement would, from the
state, the room's first-paid flag and Well roll the walk retained where an
action placed there settles, and the balance is read at that point's history
sequence. It is guidance, never a finding, and never refuses an edit; past coverage a value is
unavailable, not zero.

### Reroll settlement

Every reroll spend and every hidden draw is settled in the walk at its own
point, never by a side pass. A press whose result the owner has not set is a
required missing input: the walk stops at it with its result's candidates,
and publication, which takes complete plans only, never sees one. Door, cage, wheel and Hub presses settle at
their rank as real store draws against every target's current reward; a
rerolled owner then offers its current reward onward and acquires the reward
held beside its first draw. A hidden return door settles at its room's first
doors opening, publishing the placeholder and reward it settled when
either was unpinned. A rerolled screen's whole chain settles with its offer:
the earlier screens are judged against the final screen's build in force
and spend once, when the screen closes. Well and Pool rolls settle at their
reroll actions.

The run's reroll pool is part of the folded Arcana state. The game refuses a
reroll it cannot make, so a press, roll or screen reroll past the pool, or one
refused because rerolls are disabled or nothing is left to show, blocks at its
spend: it spends and draws nothing, and nothing after it is reached. Such a
state survives only as preserved authorship, such as an upstream edit that
shrinks the pool; adding a spend past the pool is refused by edit settlement
under the fixed-budget rule, judged by the pool at the new spend's own point, so an
earlier spend takes precedence over the later spends it starves. Engine-owned authoring
queries publish, at each reached reroll surface, the pool there, whether a
held card enables it, each target's settled current reward and why a press
would be refused, and each Hub
stay's board: every open door, whether a visit has cleared it, its first draw,
its current reward and the presses that drew it up to and within that stay.
The board's draw order is published from the authored open set alone, so an
incomplete or invalid board still shows each open door's draw position.

### Selected traits and alternative candidates

Selected settlement answers what the authored outcome does. Candidate
capability answers what can replace it at the exact pre-effect frontier.
They use the same policy but are not interchangeable products.

All offer options are assessed against the same immutable build in force,
while selected effects settle against the current state;
unselected alternatives do not equip traits. Selected children, Hex effects
and Concave Stone residuals return complete products to their coordinator.
Structural child discovery and alternative probes do not become another
selected-acquisition history.

Acquisition settlement records on each screen's evaluation the one-use effects
it spent when the screen closed (Hymn, Yarn, an Ordinary curse use), from the
marks of every build of its loot ([close spends](TRAIT_OFFERS.md#close-spends)),
and orders the screen only after the latest earlier screen in its room from the same
giver. The screen's expectation joins those spends with the uses, Concave Stone
and rarify state held when the screen opens; execution publication copies
those fields and never derives a spend again.

Candidate artifacts capture the one reached pre-offer context before selected
settlement, and a blocked child's pre-effect context under its own address. An
invalid selected child
must not destroy its repair domain, and a child address must not be used as a
substitute for the outer prepared capability.

The [Candidate Evaluation Model](CANDIDATE_EVALUATION_MODEL.md#trait-offer-candidate-boundary)
owns the full contract.

### One reached state

Anything the user sees or edits resolves against one reached state. The walk
carries it, or none once a block stops it, and nothing merges states. Branching
is lookahead only, inside one decision: a candidate substituted at a producer
frontier, a trait offer's screen composition or a Shop inventory's generation
search asks whether an outcome can happen and answers once, never carrying
alternative states forward or offering them as a choice. Settlement that would
yield a second reached state is an engine contract failure. A biome publishes the state its walk ended on, and checkpoints
and start captures carry one state each.
A counted draw resolves to one bag state: the last eligible same-item entry is
canonical, because the catalog compiler rejects any store whose same-item
entries could both be eligible and later diverge
([Reward Model](REWARD_MODEL.md#counted-stores-and-bags)). A Ship wheel's
offers draw in side order, Left then Right, and a Hub board's doors in the
game's [native door order](../biomes/N_GAME_RULES.md#persistent-board-generation),
so no draw order is searched.

A contact that would publish two differing answers for one owner, such as a
role recorded twice or a Shop inventory with two generation witnesses, reports
that contract failure rather than choosing one.

## Findings and Repair

Every finding is a simulation blocker; there is no severity. A finding
carries a stable semantic origin, code and typed evidence. Why a reward-offer
candidate is impossible is a candidate product, not a finding: see
[Offer exclusions](CANDIDATE_EVALUATION_MODEL.md#offer-exclusions).
Legality that depends on the player's earlier runs reads the route's
[previous-run flags](AUTHORED_PROJECT_MODEL.md#route-loadout), so no finding
or guidance hangs on unmodelled history.
Instance identity belongs in the address, not the code. Messages and display
labels are application products. An actual lifecycle action block retains each
matching dependency or window violation as invalid ordering; a missing required
action remains incomplete. Stale roster rows are never executed and create no
findings; a row on a replaced item is never executed and stops the walk with
its own finding; a Purging Pool sale of a trait the game cannot sell is an active,
invalid row with its finding, like a Shop purchase past the god cap.
The walk enforces the [roster's](ROOM_LIFECYCLE_MODEL.md#roster) required-first
order as placement does: a row ranked before a required action of an earlier
window is not reached, because that action's deadline passes before the row's
window opens. The walk stops at that row before it settles, and its one
invalid-ordering finding names the required action that must come first; the
same crossing is not reported again as a window violation of the later action.

Three responsibilities stay separate:

1. the effect or validation authority identifies the narrowest proven owner;
2. progressive evaluation locates that owner's chronological region;
3. the application maps it to one repair destination shared by navigation and
   inline feedback.

Generated pickup placement assessment is separate from required participation
and reward completeness. Hermes deliveries and clocked trait pickups publish
exact source, entry and reached-contact evidence as valid, invalid or unassessed.
Their arrival is the walk's, never stored: a row is valid in the room the walk
has the item due in, after its due spawn and before its deadline, which the
[required-object rule](ROOM_LIFECYCLE_MODEL.md#live-at-a-point) names. A row
before the spawn takes nothing and carries its order finding; a row past the
deadline leaves the waiting row's order finding naming it. Rejection at the
reached state proves invalidity (due in another room, or a source no longer
held); with no reached state the placement is unassessed. Missing candidate capability is not evidence of a stale source.
A valid placement with missing or mismatched reward details retains its reward
repair instead of becoming an obsolete placement.

Lifecycle assessment travels explicitly through chronology publication and
first-blocking retention, independently of reward candidates. The blocking
placement keeps its repair even when it has no candidates; later lifecycle
claims remain withheld. Authored source absence or inactivity is independent
structural proof and remains available for retained hosts beyond coverage,
without synthesizing entered rooms, timelines or history. Existing authoring
readiness still governs invocation. Application projections bind the supported
unplacement or optional-removal intent to the same semantic repair owner used
by finding navigation; local generated required pickups retain source-owned
repair rather than acquiring arbitrary relocation.

An N side-room acquisition is not located by its parent rail position.
A Supply Chain Pom's target belongs to its generated level-resolution owner,
not the original trait's offer. Extending an address family therefore requires
a chronological-location test and a real application repair witness, not just
a codec test.

Shop purchases settle one row at a time over forward-only shared state, so
each purchase owns its own region: purchase, Contract, refill and Gold Gold
Gold duplicate findings belong to their acquisition entry, and a Travel Deal
refill inventory finding to the refill offer. Inventory generation failure
belongs to the Shop's Overview with the relevant slots in evidence; only the
Echo Gold pickup placement finding, at its deadline, is Shop-wide. A purchase order
that loses the reached state without an entry finding is a broken engine
contract.
A sequence failure belongs to chronology, not every supported sibling. Missing
trait or target authorship retains the exact child finding rather than an
additional generic purchase failure.

Encounter identity, composition and
[introduction](ENCOUNTER_PREPARATION.md#enemy-introductions) findings stop
assessment at the room's Overview; the Fresh File introduction finding on the
exact phase of a retained enemy withholds execution. Fig Leaf, Aetos, Gorgon, Nemesis bet and
Anomaly capture findings have their own phase-child owners: a Fig Leaf finding stops assessment
where the phase starts, the others at the fight's
[Encounter outcome](ROOM_LIFECYCLE_MODEL.md#encounter-outcome), so its control stands reached. An
[asked outcome](AUTHORED_PROJECT_MODEL.md#asked-outcomes-and-filled-draws) left unanswered is a
missing input there; a Nemesis trade's answer or contest's result is missing at her interaction
row and a challenge switch's outcome at its press.

Reroll findings belong to the press, the roll or the screen that made the
spend: an unset or unavailable target, reward or roll at its press or roll action, an
over-spend at the spend that exceeded the pool, and an earlier-screen finding
at that screen of the offer. A rerolled owner acquires its effective press's
result, so it has no finding of its own. A hidden return door's unavailable
placeholder or reward belongs to its room's door.

A Hub visit or side-room visit that enters a room visited before it, a
repeat left by an earlier edit, is a finding of that later visit: the Hub
visit, or the side-room group's visit order with the entry's ordinal in
evidence. The walk stops before it, where that visit would start: earlier
visits stay settled, and the repeat and everything authored after it are
unreached, so no room is entered twice. Candidates offer each visit only rooms
not visited before it.

Leaving through an Oceanus door still locked is exit work: the finding is on
the exit selection, at the room's exit, and the room's Timeline stays
evaluated.

Toggling a participant at its default position changes membership without
replaying chronological legality. A chosen insertion position or a move is
judged by the [roster's prefix rule](ROOM_LIFECYCLE_MODEL.md#roster): the rows
up to it must be structurally valid as the walk reaches it, and rows after it
take no part, so an edit is never refused for a downstream problem. The rule
reads structure, never simulated state, so an unresolved earlier item cannot
prevent adding the action that repairs the room.

## Run-State Snapshots

Run State is a read-only projection of captured `SimulationState` snapshots,
not a second simulation. A checkpoint projects its one reached state, which
carries the exact history view and route position; sequence and counters
derive from that state rather than separately supplied values. It publishes semantic owner,
checkpoint, counters, bags and ledgers without exposing the internal state.

Projection caches account for both the source/view/store/peer contact and the
state inputs consumed by the derivation. Shared reward-history identity alone
does not establish equivalent eligibility: pending deliveries, Hex progression
and persistent reward lookups can differ. Immutable substate identities permit
reuse without serializing the whole state or recomputing every projection.

Ordinary occurrences expose entry and pre-exit snapshots. Ship phases expose
pre-encounter snapshots and the occurrence exposes pre-exit. N's Hub exposes
one entry snapshot, at its first entry: a return to the Hub restores it and
captures nothing new. N also retains the Hub-sourced pre-Preboss generation
contact; the Hub board's generation captures none. The
[lifecycle checkpoint contract](ROOM_LIFECYCLE_MODEL.md#run-state-checkpoints)
owns their precise timing.

A retained owner beyond coverage is unavailable with an explicit coverage
reason; it receives no fabricated state. A later failure cannot erase an
already-reached snapshot. Presentation preserves correlated condition groups.
Lazy bags show their declared initial contents without materializing the bag.

The snapshot type is the field catalogue. Every field is derived from the
checkpoint's folded state, never reconstructed from the current selected key
or counted again:

- The generated base-store controller's inputs at the checkpoint's own settled
  boundary: the run-wide entered and Meta-entered tallies and their ratio, read
  from the door controller's ledger rather than recounted, and the target Meta
  rewards ratio the checkpoint room's doors roll with: its room set's own, else
  the Hero's, as in a Chaos, Anomaly or Zagreus room. The ratio is null before
  anything is counted. Where no door in the biome rolls, the target is absent
  and the snapshot reports instead the distinct store keys the biome's room
  declarations can bank (a room's fixed key, or a resolved offer's
  individual or forced pin); the biome documents own which keys those are.
- Max health, Magick and lasting armor are derived from folded state; their
  settlement-time grants are folded by their owners. Armor follows the
  planner's no-damage assumption, so it is never consumed.
- Configured Fear and effective suppression remain distinct; spent effects are
  not restored by later suppression. Acquisition identities distinguish
  repeated temporary effects, and running clocks and activation-gated traits
  come from the engine's folded products.
- Keepsakes form one chain per entered biome; a Postboss rack's choice belongs
  to the biome that ends with it.
- The reroll pool's remainder and whether door and screen rerolls are enabled
  come from the folded Arcana state and trait history.

Offer-local rarity and level context is not a global Run State table.
Exact room/item witnesses, the build in force's contributions and history govern
each offer; sibling selection cannot rewrite that frozen context. Detailed
rarity, level and effect facts belong to the
[trait audits](../audits/README.md#traits) and their owning reward/candidate
contracts.

A Practice mode start point installs a pure projection of these folded states,
which also supplies every snapshot's held-keepsake rows and exact store
contents; [Run-Start Installation](RUN_START_INSTALLATION.md#engine-start-installation)
owns it.

## Extension and Verification

Before changing a sensitive boundary, identify its complete input/output
product, chronological owner, downstream consumers and primary tests.

- A new generated child needs command insertion/retraction and retained-source
  tests, then lifecycle maturation and repair coverage.
- A new selected trait child needs complete settlement and exact candidate
  context, including incomplete and stale-target repair.
- A new room shape needs declaration/materialization and chronology evidence,
  not a parallel biome evaluator.
- A new snapshot fact must come from existing folded state, not a diagnostic
  reconstruction.

`npm run test:equivalence` is the behaviour-preservation witness for engine
refactors; its digests include every settled trait child's attached Run State
captures. `npm run test:engine-corpus` holds upstream precedence, the
incremental history fold and the history composition paths over the same
corpus; run both whenever the walk, history, settlement, chronology or resume
changes. Retain representative real-plan witnesses across acquisition,
maturity, upstream change, removal and Undo for long-lived effects.

A materially unmodeled rule requires implementation, a narrower supported
surface or a documented bounded approximation, not a generic unsupported
value. No editor layout, runtime mutation or alternate executor semantics
belongs in this engine.
