# Structured Editor Workspace

## Purpose

This document defines what the route and biome workspace shows and where:
the panel navigation, biome rail, focused inspector, occurrence workbenches,
ordinary decisions, the Hub board, empty-biome outlines and removal repair. It
composes engine and application products into a game-structured route rather
than a database form, so a user can see where they are, which authored
decisions form the picked continuation, which generated offers are unpicked
leaves, how far evaluation has reached, where the first blocking owner is,
what is being edited, and what remains structurally possible without invented
future facts.

[Editor Model](EDITOR_MODEL.md) owns projection, binding, readiness and
[findings and feedback](EDITOR_MODEL.md#findings-and-feedback);
[Contextual Editor UX](CONTEXTUAL_EDITOR_UX.md) owns picker and popup-editor
behaviour; [Application Shell](APPLICATION_SHELL.md) owns the route-level
panels and the Run State sheet. This document determines where products
appear, not what they mean.

## Workspace Invariants

- The workspace is a projection and command surface, never a second
  serialized topology. Authored topology and Room Occurrences remain the only
  topology authority, and no authored field, topology identity, lifecycle rule
  or simulation fact is introduced for presentation convenience.
- Any non-complete-valid biome remains an authored-topology projection with
  only its reached assessment prefix overlaid. A complete-invalid biome does
  not publish canonical topology merely because authorship is complete. Only a
  complete-valid biome publishes canonical products and seeds the next biome.
- Every active semantic owner has one bound interaction, one finding
  destination and one containing inspector even when route indexes or
  summaries also reference it. UI destinations use occurrence IDs and semantic
  addresses, never rendered indexes, ancestry or encoded identifiers.
- Overview owns occurrence contents, feature inventory and room positions
  (entry, object anchors and Fields points in its Layout section), and Timeline
  owns participating actions and their chronology, the room's outgoing offers
  on its Doors opened marker and the exit pick on its last row.
- Dormant, ungenerated, unvisited and unpurchased children publish no active
  Timeline control merely because their authored detail is retained.
- Context-invalid authored values remain visible until explicitly replaced or
  removed by an owning structural command.
- Ordinary decisions and N's Hub use their own declared topology products
  without teaching either renderer the other's semantics.
- React implements no eligibility, force, reward-store, bag, sibling,
  Preboss-handoff or route-gating rule; contextual controls consume
  application-projected products.
- One visible user intent dispatches one engine-owned semantic command and one
  Undo entry; removal and repair rely on ordinary Undo/Redo for recovery.
- Focus, expansion, search, disclosure and viewport state remain transient
  UI-session state.
- Empty and partial biomes show only truthful declared or evaluated structure.
  The simulator models possibility, not probability: the workspace shows no
  likelihood or expected route length.

## Desktop Composition

The primary authoring surface uses three conceptual regions:

```text
+----------------+-----------------------------+---------------------------+
| Panel          | Biome rail                  | Details                   |
| navigation     |                             |                           |
| route panels   | one card per reached stop,  | selected decision, room,  |
| biome status   | numbered by Location        | reward, or repair surface |
| indexes        | next step                   |                           |
+----------------+-----------------------------+---------------------------+
```

These are presentation regions, not persisted panels. The desktop layout is
designed for windows of at least half a 1080p screen; how the regions give
way as the editor narrows is the shell's
[width policy](APPLICATION_SHELL.md#width-policy). Narrower browser windows
stay usable without being designed for.

### Panel Navigation

The panel navigation projects the selected route's normalized biome order and
current project evaluation. It shows the Route, Draft and Loadout panels
([Application Shell](APPLICATION_SHELL.md#editor-panels)), then each
configured biome with its status and whether contextual evaluation is active,
complete or blocked by an earlier biome, then nonempty route-local indexes.
Each entry has its own icon, a route its route's icon, so the folded
navigation still names every panel. The workspace opens on Route. Loadout
carries the same status marker and finding count as a biome for route-start
owners, and every
route-scoped or route-start finding opens it; Route carries no marker.

Selecting a biome changes UI-session navigation only. A downstream biome remains
visible when blocked and its contextual state remains unassessed. Required
upstream incompleteness locks its semantic authoring controls; upstream
invalidity alone does not.

### Naming places

Every place in the run is named by one rule, chosen by where the reader
stands:

- **The place itself** (its own workbench title, its rail line, moments
  inside it such as Run State launchers and their moments) is named by its
  room name, with no biome.
- **A reference to a place from elsewhere** (finding destinations, the stop
  notice, removal announcements, plan-end controls, route-wide panels, links)
  names it by its run-wide **Location N**, with the room name on hover. The
  biome is never prefixed: location numbers are unique across the run, and
  the biome is shown by its tab.
- **A place with no location number** (the Hub before its first entry, a
  biome's unchosen start, a room past the stop or the plan's end) is named by
  its own name: the Hub, the biome's name, or the room name. A stop or
  reference outside any biome names the Loadout.
- Raw identifiers (biome keys, room game names, phase keys) are never shown.
- The rail keeps its location badge and room number.

One planner helper names places for every surface.

### Plan end

Every room's Leave row offers to end the plan at that room, enabled by the
engine's plan-end availability (a hint only when the room or something before
it is not settled); in the end room's row, picking a way out again clears the
end ([Doors on the Timeline](#doors-on-the-timeline)). A saved end shows in its
room even while the plan up to it is not settled enough for the engine to end
there, so it can always be continued from its room: its Leave row stays even
where the room's walk stops before its doors. The room
header and the rail say where the plan ends, and the Route panel shows the end
with its room and removal. The route-owned unreached-end finding repairs at
that Route row. The end room's doors lie inside the plan, the rooms behind
them past it. Only the end room's header and rail stop name the end; rooms,
Hub visits and biomes past it are dimmed and read-only without a label,
following the engine's ended horizon, but stay browsable, and a room past the
end can still take the end so it can move later. Resource placements on a
room past the end, or behind a door the route does not take, show as
inactive.

### Biome Structure

Every configured biome renders through one `BiomeWorkspace` composition over a
`WorkspaceBiome` projection. Its exhaustive workspace-node union retains
ordinary decisions, takeover and mixed Preboss batches, occurrence-local
workbenches, and the Hub decision without React inspecting
authored topology. N's exact terminal decision carries a projected generic
Door 1 room picker whose sole candidate is Hub rather than another node family.
The projected rail
deliberately exposes only player-facing biome stages and decision points;
exhaustive node ownership does not imply one rail stop per node.

`HubDecisionWorkbench` is the one N-specific workbench and is nested inside
that shared workspace; it does not create a second editor surface.

The rail is vertical. Its head holds the fold toggle, the biome's icon and
title, and a quiet Clear biome action that the folded rail hides. Each stop is
a one-line card: the room's icon, its name, then its door's preview, several
rewards sharing one compact slot. A stop still waiting on a choice shows what
it waits on instead of a room. Beside each card the rail's backbone carries the
stop's Location, the run-wide room count the game and its players use: the
engine's run depth on entering that room, read from its Run State snapshot and
never counted by the application. A stop the evaluation has not reached has no
Location and shows a plain dot. Folded, the rail keeps only the backbone and
each card's room icon, with a badge where rooms share an icon (an Ephyra side
room reads by its short number); opened from the fold, it lies over the room.
Whether the rail is pinned open is a device-local preference outside plans and
history. A card shows that it holds a finding only by its outline; finding text
lives in the editor header's
[status pill](EDITOR_MODEL.md#outer-layer-the-status-pill-and-dialog-owners).

The rail is a selective decision-highlight and navigation projection, not
workspace authority. Omitting a semantic owner from the rail changes neither
its authored data nor its workspace node, findings, contextual controls, focus
destination, or editability. Room rewards, encounter phases, and any future
features, items, or other room-local products remain available through the containing
decision or fixed-stage inspector unless a separate player-facing navigation
need justifies another rail highlight. Whatever opens the inspector, the rail
selects the stop that opens the same room, and selects nothing only when no
stop opens it. A decision's doors are repaired on its source room's Timeline,
so once the decision opens its selected room, the stop that opens the source
room carries the doors' finding marks and selection; a decision still choosing
its room keeps them on its own stop.

### Run State Launchers

The workspace joins each engine-published Run State snapshot to its exact
semantic owner. A structurally eligible owner projects one launcher: an
available launcher binds that exact snapshot, while an unreached launcher
carries the engine coverage reason and binds no invented state. Run State is
available through the covered lifecycle checkpoint that precedes or contains
the first blocking value and unavailable afterward; the workspace applies no
second canonical or finding-order cut. The
[sheet](APPLICATION_SHELL.md#run-state-sheet) presents the snapshot.

Only one decision-generation launcher remains public: the Hub-sourced
`ExitDecisionAddress` before Preboss generation. The Hub's own launcher is its
entry checkpoint, and ordinary occurrence-sourced decisions do not retain a
`beforeTargetGeneration` launcher on their door rows. Room-local lifecycle
launchers keep their exact engine owners while the application projects one
consistent utility slot at the top of each tab panel. Ordinary/H/Shop Overview
and Timeline reuse the same Room-entered launcher. O Overview and Intro Timeline
reuse Intro's pre-start launcher, while each later phase tab uses that phase's
pre-start launcher. No launcher shows the run as a room is left: that state is
the next room's entry. Inactive Actions is a repair surface and owns no
lifecycle launcher. An unavailable
retained checkpoint stays visible and disabled; an occurrence absent from the
materialized prefix owns no launcher. The workspace-level launcher index
resolves the sheet without React scanning nested workbenches or reconstructing
history.

N has an explicit two-layer presentation:
its outer chronology is Opening -> PreHub -> Hub -> Preboss, while Hub visits,
slots, side-room occurrences, and restores are inner chronology. Opening
remains a fixed stage. Entered N occurrences use the same room-entry
launcher as other ordinary rooms. The Hub launcher is owned
by the Hub decision before board generation, and the visible completed-Hub
exit owns the retained generation diagnostic before Preboss. React consumes
these projected owners and never distinguishes them from room names or rendered
nesting.

The center region does not attempt to make ordinary decision topology and the
Hub board look structurally identical. It does give both the same biome rail,
semantic focus, finding navigation, coverage, and focused-inspector language.

### Focused Inspector

The inspector renders the occurrence stage or exact structural workbench
containing the focused semantic owner. An ordinary decision remains the
doors of its source occurrence's Timeline and includes its batch policy
and every physical offer's picked state, Room row, and Reward row. A topology-
free biome instead exposes one generic `Start biome` action. That action creates
and focuses the actual Opening or Intro occurrence, whose inspector exclusively
owns start-room identity and reward authoring. F therefore exposes its three-
room Opening picker only after the occurrence exists; fixed Opening and Intro
occurrences show their declaration-owned identity without a duplicate frontier
picker.

Before a physical offer's room is selected, the pending Reward row remains
visible, asking for the room first; after selection it explicitly renders
no reward, one editor, or all active editors for that room. This is one
projection product, not a biome-specific presentation branch.
Before a decision has one selected continuation, its rail stop opens
that decision surface. Once exactly one target is selected, the same stop opens
the selected target occurrence stage; the predecessor stage still owns and
renders the outgoing door editor. Exact target and door-reward focus continues
to open the semantic control that owns the value. Findings retain their exact
semantic origin, but an acquisition child edited from a Room Timeline action
navigates first to that visible pickup action without opening its trait, spell,
or Pom dialog. The action's existing editor launcher is the deliberate next
step. Structural reward and encounter setup findings continue to open their
owning control directly. Fixed entries and N
visit-local details retain occurrence workbenches where they are player-facing
stages or subordinate Hub navigation.

Finding navigation selects the owning route and biome, preserves the semantic
finding owner, and brings its projected visible authoring point into view. The
inspector never searches for a rendered room label or decision number.

### Static Room Maps

Room maps are application-owned reference images keyed by the declared game
room name. Inspection is available from room headings, authored outgoing
targets, Hub cards/visits and side-room rows, including unpicked, closed and
ungenerated destinations, through one icon-only map button named for its room. Viewing a map never edits participation, changes
semantic focus, adds history or requires complete authoring. The biome rail
remains the navigation to room details.

One image viewer serves inspection dialogs and inline references;
individual main/side-room dialogs remain independent of the Hub editor. Every
map (room maps, the room map dialog, the Hub board and the cocoon picker) keeps
its key and its zoom control on one line above the image, never on it: the key
names the kinds of mark shown, and the zoom control folds to one button ending
the line, opening there.

Every map (room maps on Overview and Timeline, the room map dialog and the Hub
board) draws a door as one mark holding the door's preview: a ring filled once
its doors open and dimmed while shut, with the room on its corner as its
number, toned by realm, or its icon where the room is named. The engine
resolves each door's preview from game facts in the game's own order, and the
mark, the door's Timeline chips and the rail draw that one value: the room's
rewards (a Trial's two gods share the ring; a Preboss's door shows its Boss's
drop; a door into a Fields room holds its cages' rewards in one larger ring,
stacked as the game draws them with the first lowest), a Clockwork goal door's
countdown, the Story mark, or the arrow a door draws in place of a reward
(ahead, up or down). Clarity beats fidelity: where the game draws nothing the
plan could show (a Pre-Hub's way into the Hub, a Postboss's way into the next
biome, the Chaos Gate, the Contract and Anomaly exits), the destination room
stands in the ring. Where the game hides what the plan knows (a hidden door
type, an Ephyra side door or hidden return door, a reward under its source
room's arrow, a door opened under the Enshrouded curse), the mark still shows
it, with a small hidden-in-game mark or the curse's mark; the marking is
presentation only and never changes what is asked or which findings fire. Every
door goes through that one preview; only a door whose room is not set yet, or
one the catalog does not model, shows its room without one. Every preview keeps its room badge, which alone tells Ship and
summit rooms apart behind their arrows. Space decides detail: a map or Hub
board ring and a door chip show the essentials, the doors table the rest. A
ring gives each place one kind of fact: at the top left its room's kind alone
(a room standing in the ring is not repeated there), or on the Hub board a
combat room's community rating as a dot (Fast, Average or Slow: the player
community's view of how fast its fight clears, planner presentation rather
than game data, the only entries of the board's key); its number centred
below, the door's for an ordinary exit and, on Ephyra's Hub board and side
doors, which stand for their rooms, the room's; exactly one modifier at the
top right, the first that applies of hidden in game, locked, Enshrouded and
rerolled, the others named only in the door's accessible name; and the
Onion inside its reward's lower right. A chip reads door, then what stands
behind it: the door drawn by its kind from its catalog type (an upright
archway, a portal sitting on the floor, the Fields tree, or the Chaos Gate's,
Contract's or Anomaly's own art) with its number, the Chaos Gate and Contract
without one, wearing its first of hidden in game, locked and Enshrouded; then
its room's icon with the room's own number and its rewards, wearing the
rerolled mark. A row that names one door, such as an unlock or a reroll, shows
that door alone. Every modifier wears one shared mark, distinct
from the room's; every lock, on a ring, a chip, a toggle or a shut door,
is the same lock as a locked reward's. The doors table names each door, its
room with its number, each reward with its Onion, and every modifier that
applies: a reward hidden in game by its tag, a reroll as its reward's next
draw, and the lock, Enshrouded and Anomaly each in a column of its own, empty
where it does not apply, the lock as its toggle. The ring keeps its exit
kind's colour, a Hub board door the ordinary exit's, and the selection
states. On a room map, doors (every exit, Ephyra side door and the Contract door), entries,
the Ship wheel and its offers are fixed at their points. Crowding marks give way in order,
each only to the marks before it: an object spot or a thing standing in the room to the fixed
marks, the Chaos gate to those and the objects, and the Chaos points shown while the gate's
position is picked to all of them. A mark that gives way moves the least distance that clears
those marks, and a thin line leads back to its point, emphasised while the mark is pointed at,
previewed or taken. Fields and Shop points and the fight stay on their points. Every mark whose
point stands at the image's very edge is drawn just inside it, with no line. A door
the catalog declares one place with an entry (an Ephyra hidden return door and the room's Hub
entry) stands at that entry, and where the room is entered there the two are one mark: the door's,
with its usual corners, wrapped in the entry's band and holding the entry's arrow while its ring
is otherwise empty, named Entry · exit in the key; while the entry is being picked, the entry and the
door keep their own marks. An entry's number stands on the side of
its mark facing the map's middle.
Melinoë, who may stand under any mark, is in no mark's way. An Ephyra main room's side-door
map is an illustrative parent map with each declared side slot's status
(closed, not visited, or its visit number); opening and visiting are edited
in the controls. On a Timeline, Melinoë stands at a side room's door from its
Returned row until she leaves for the next; elsewhere she stands where the
selected moment places her in the room. The door an Ephyra room is left back
through (a main room's entry door, a side room's door to its main room) shows
the room's hidden door as the simulation settles it: its placeholder room and
reward, dimmed. A map's marks, with their badges, rings, lines and hit areas, are drawn at a
fixed share of the map as shown, so map and marks are one picture at every layout, window
size and app zoom, each map fitted once. Beside its controls a map is never narrower than
one readable minimum; rooms and the Hub stack their map above the controls at one panel
width, and a stacked map fills the panel's width. Images support zoom and pan; zoom magnifies that
picture, and Fit shows the whole room and is the least zoom. Close/Escape returns focus to the invoking control when it still
exists. Visibility and zoom belong to the local host, not the project: edits
within that host keep the reference, changing its room image resets the zoom,
and a new host cannot inherit another room's open reference. Images, including
placeholders, are replaceable static assets
([asset note](../../apps/planner/src/ui/room-maps/README.md)). The Hub's
read-only inspection and interactive Overview/Timeline draw their own markers
over one shared background with shared door and fountain coordinates;
coordinates are presentation data, not topology.

### Encounter Phase Products

Each structurally active encounter phase, including fixed and passive phases,
is a first-class workspace owner. Its exact `EncounterPhaseAddress` resolves to
the containing occurrence inspector, one marker, one focus destination, and—if
the declared set has meaningful choice cardinality—one bound selection
interaction. The projector consumes the engine's context-free
`EncounterPhaseAuthoringDomain`, whose activation comes from catalog,
persisted selection, and template-controlled authored facts. The engine's exact
sequence status suppresses only a validly terminated dormant suffix. Reached
candidate support decorates the remaining product; its absence leaves an active
control unassessed and does not decide whether that control exists. The
projector never derives phase activity from a rendered ordinal or finding.

The workspace publishes active phases even behind an invalid evaluated prefix,
so their retained selections remain visible. Every phase of a room entered
through the [selected cut](SIMULATION_AND_VALIDATION.md#selected-cut),
including one whose own finding blocks the Overview, keeps its candidate
support; phases of later rooms are unreached until repair restores an exact
later checkpoint. A dormant potential
phase retains its persisted selection but has no live interaction, marker,
finding, or route-NPC index entry. Singleton phases preserve their exact
semantic destination without producing no-op controls. This gives finding
navigation and closure the same phase identity regardless of whether the
presentation has a visible picker.

The resolved definition's customization domain supplies a separate **Customize
encounter** control, including for fixed identities. One dialog renders declared
single choices, bounded ordered prefixes and generated compositions; it does not switch on Boss names
or calculate Rivals. It is a [popup draft](CONTEXTUAL_EDITOR_UX.md#popup-editors):
Save commits every changed decision through bound commands as one Undo step.
Unsupported retained choices remain visible for repair. Boss decisions retain
their declared defaults; the title row's reset returns every decision of the
encounter to native control. A phase with a roster but nothing to customize
opens it as a read-only view instead. Identity and customization are fixed on entry, so every
phase's selector and launcher render in Room Overview; finding navigation
selects Overview and focuses/highlights the launcher without automatically
opening the dialog.

On the Room Timeline each encounter phase opens with its **Encounter started**
marker and closes with its **Encounter ended** marker, with its Encounter outcome between
them where the fight's ending hosts a choice. **Combat started** shows only where the fight
is its own marker after the encounter's start (an opening pickup between them, a Fields
miniboss); otherwise the one marker reads Encounter started. Likewise **Combat ended**
shows only where the fight is over before its encounter ends, the encounter waiting
for the rows its fight spawned (every Ship phase: its wheel reward, Icarus, Heracles's
bounty); otherwise Encounter ended is where the fight is over. In a room of several
encounters the start names its phase as a chip (Pre-combat and Follow-up in P rooms,
Intro and Phase n in a Ship); Encounter ended and single-encounter rooms carry none.
Out of the Timeline, where no chip can show, a reference names the phase in brackets,
such as "Encounter ended (Phase 1)". A Fields cage's encounter starts as its Unlock row
is taken, so its start hangs under that row and neither marker repeats the cage. A
definitional encounter's start marker names its settled identity: the phase's role,
when the room has more than one encounter start and no Fields cage names the phase,
then the selected encounter. Phases settled on entry do not count toward that role rule.
A non-combat encounter settled on entry (a Nemesis event, Empty) leaves its
Room entered marker plain; a selected Nemesis family is read-only text on its
movable interaction row. The marker's identity only navigates to its Overview
owner.

A marker hosts the events of its moment, as the
[Encounter outcome](ROOM_LIFECYCLE_MODEL.md#encounter-outcome) divides them.
The start marker carries only the Fig Leaf skip. The **Encounter outcome**
carries how the fight ended: the Aetos appearance and its wave, the Gorgon
Amulet's Death Defiance condition (whose Athena appears in that fight), a
Nemesis kill race and an Anomaly's capture point. It
appears only where the engine lists a choice for it, an eligible one or an
authored value; a stop at the outcome keeps it with its controls to repair
them. In a Boss room **Boss defeated** is the outcome, its own event between
the start and end, with the fixed effects Judgment and Crystal Figurine hanging under
it. The end markers host no choice: the one where the fight is over carries the
fight gold, and each announces what spawns. The fight gold is the engine's
summary for the phase, a Nemesis bet's
win or loss included, shown as its estimate and spread, or plainly when
exact, with its breakdown by source on hover; a challenge switch's or locked
door's fight shows its summary on its press row the same way. A marker is one
line: its name, then its small content as chips; bigger content (a wheel's offers,
the doors) sits under it. The outcome keeps one
fixed slot per event, in the order Aetos, Death Defiance condition, so each
event lines up across markers and an absent event leaves its slot empty. The Fig Leaf skip and the Death
Defiance condition are icon toggles named by their meaning, which their hint
also tells; the Aetos appearance is one compact choice of no appearance or the
wave it joins. The title gives way first; only a line that still cannot fit
wraps its controls. A Nemesis event's answer or result is part of her
interaction row's sentence, in the game's order: what she gives or trades,
then her answer; a contest's result, then the item it drops (hers on a
success, the engine's Consolation on a failure). An unanswered answer or
result shows its empty face, whatever else is chosen; a contest with no result
shows no item and no Consolation. The Nemesis bet, an Anomaly's capture point
and a pressed switch's outcome show the same empty face while unanswered. Event
findings have their own phase-child owners and navigate to that Timeline
control.

An event control holding an authored value never disappears. When the engine
says the event cannot apply here, a retained value stays shown and editable
with its finding, quietly marked, with a hint naming the reason when the
engine publishes one (a phase the engine settled as skipped with Fig Leaf). An
inapplicable event without a value is not shown. A retained Aetos wave whose
context waits on an earlier choice can still be cleared.

Opening generated composition shows it read-only. Edit initializes a complete
value in the draft through the exact engine capability; the title row's reset
removes it. Customized controls have no inner native defaults. Wave tabs
contain staged whole-wave pickers and budget tables showing allocations,
derived counts and final cost; a count the engine capped carries a mark whose
hint names the cap and any counts it passed to another type. Variable budget
sliders map through the engine; fixed budgets remain labels. Intermediate
picker choices are local to the picker. Finish Wave allows an early stop while
more enemies are eligible; a selection that completes a valid wave with no
eligible continuation finishes it and closes the picker. Either writes the
wave into the dialog's draft, while the picker's Cancel leaves the draft as it
was. Completion depends on composition validity, not unrelated retained
Menace count findings.

Fangs uses adjacent Target and Perks controls: a target choice enters the
draft at once, while ordered perk prefixes stay in the picker until Finish.
Active Menace adds aligned Menace Target and Menace Count rows under Count;
inactive values remain dormant. The application renders engine-owned
domains/counts and does not calculate budget, perk or conversion legality.
Retained invalid values stay visible and marked for repair.

P uses the same exact-phase presentation. Its phases are **Opening** for
`Intro` and **Follow-up** for `Combat`; their encounter controls read **Opening
encounter** and **Follow-up encounter**.
The ordinary candidate pipeline evaluates Combat only after a valid,
non-terminating Intro selection; a terminating Heracles choice naturally
withholds the dormant suffix. The application renders the two existing phase
controls and does not flatten candidate pairs or infer Heracles, P room names,
phase legality, or sequence termination.

The exact Intro and Combat addresses remain the semantic owners. Timeline
phases, retained-invalid findings, Fig Leaf, Gorgon, and terminal trait offers
keep their existing markers, focus destinations, and child interactions. Each
phase selection keeps its ordinary semantic command and Undo unit; no lifecycle
or child ownership moves to a composite editor.

### Lifecycle Occurrence Workbenches

The application publishes one closed occurrence-presentation union rather than
a generic room-details disclosure. Standard, Fields, and Shop occurrences
render Room Overview and Room Timeline. Overview's Layout section shows the
room's entry with its orientation as one choice of the (entry, flip) pairs the
engine leaves open, shown where the door or the room settles it, and chip rows
of positions: Anchors (one chip per present object showing its stored
anchor, the Well's pin shown, not picked; a Hermes Shrine with no free anchor
stands on None, shown hidden in game, with no map mark: its store and stock
remain authored on Overview while the engine offers it no purchase), and the
Fields Cages and
Rewards (optional and Nemesis slots, each its reward's icon numbered by slot,
then its point), and the Chaos Gate's point. Every position shows the point
its item stands on as stored, and the point an item stands on or another
occupant holds is not offered. While a Fields chip is hovered or its
list is open, the map numbers the free points of that slot's family. The link runs both ways:
hovering a control previews its point, and pointing at a map point marks the control that owns
it (an anchor's or Fields point's chip, Entry, the Chaos Gate, the Contract door, a door's chips
and rows). On Overview the map shows only Overview facts, the room as entered: its entry, its
anchors and what stands on them, the Chaos Gate's spawn point and the Ephyra side doors among its
spawns. It stands each World Shop item on the point the game spawns it at, and the Contract
pedestal's item on the pedestal. Where the exits stand is layout, so its doors, the Contract door
and the Ship wheel (only where the room's encounter offers a wheel) show there as shut marks with
no face. What lies behind an exit, the wheel's
offers and side-visit order are Timeline facts and never show there, so a side door shows its
side room and reward there but no visit number. On the Timeline the map shows the room at its
selected moment, its exits' faces from Doors opened (see the moment rail below). Overview contains read-only
incoming context and meaningful room-local setup: Fields identities, World
Shop inventory, and Room features, whose Shrine and Well inventories likewise
hold only their fixed slots (a Shrine slot shows its item and the delay rolled
with it) and whose Pedestal holds the Contract pedestal's item. Overview
authors content only: buying, rushing, collecting and every Travel Deal refill
are authored on the Room Timeline. A Stygian Well or Pool of Purging Overview
shows only its presence and initial stock; using it starts on the Timeline.
Every stock slot the walk reached holds its
[stocked draw](SIMULATION_AND_VALIDATION.md#stock-filled-on-first-reach), which
its picker can replace but not empty, except a World Shop item nothing can
replace, which leaves its slot empty as the game does; a slot not reached yet
is blank and waits on an earlier choice. The list a Pool regenerates after its fountain use stands
on its own automatic row right after that use, edited like the Overview's list
and moving only with the fountain. An Ephyra parent with declared
side-room groups lists its side doors among its Spawns: a row per side-room
door in generation priority (open, priority, room by its short number such as
SR 10, reward and map), the header opening the illustrative parent map. A
visited door stays open until its visit is removed; which doors are visited,
and in what order, is the room's Timeline.
Every Overview renders its sections in game order, showing only those the room
has: Encounter (encounters), Spawns (Fields optional rewards, additional
exits, room objects, resources, NPCs, as existence only; the challenge switch
is one toggle per kind, turning one on replacing the switch), Offers (Shop,
Well, Pool and Shrine stock, the challenge switch's reward, the Pedestal's
item) and Layout. A feature the room never holds by its declarations has no
toggle; one it cannot take now is disabled, its hover naming each engine
refusal as one sentence, or that it waits on an earlier choice;
door-generated side doors, being chance-driven, carry none. Its rows share one column grid of
label, value picker and secondary action, so each picker starts at the same
place in every section and room. A room object or Chaos Gate the room always
has is named without a presence toggle.
Room Timeline consumes the engine lifecycle timeline plus the one
occurrence-owned chronology; its doors rows consume the unchanged total
outgoing-stage product. A section is omitted when its projected product is
empty.

When a block lies in a room's Timeline or doors opening, the application marks
the rows named by the engine's `roomTimeline.blockingRowKeys` as the blocking
product; it never infers that row set. Those rows keep their row-level edits
(order, removal, purchase participation) and findings; an inner picker is
editable only where the engine published a reached capability, so rows past
the failing contact show it read-only with the unreached hint.

The Timeline ends at the room's stop as the engine publishes it
([selected cut](SIMULATION_AND_VALIDATION.md#selected-cut)), with the stop's
own entry and its controls when the walk reached it. Authored rows past the
stop never vanish: they wait in one dimmed group not reached yet after the
Timeline, in Timeline order with the room's lifecycle milestones the walk has
not reached (an encounter's start and end, Wheels open, Doors open), each
milestone shown bare or with the authored values of its events (a Fig Leaf
skip, an outcome's choices). A milestone is never drawn on the Timeline before
the walk reaches it, so a room with no rows still shows its stop: the group
heading after what the walk reached. The group is collapsed until opened, an
open state of the session that never enters history; its rows cannot be
reordered until the walk reaches them, and can still be deleted. The `+`
between rows and the live row list only actions that add something new there;
moving a placed row is by dragging it. A reached row is dragged only to a
place where the walk reached its move; a move to a place it has not waits on
an earlier choice.

The walk's stop is the frontier at every level: before it, everything is
shown and editable; at it, the stopping item is shown with its controls so it
can be repaired. A placed row that waits only on a required action not placed
yet is not reached: it waits under the not-reached group, and the live row
stands in the gap above it offering that action alone, whose chip carries the
row's finding and is where its repair link lands. Past the stop, authored
content stays saved but leaves its place:
a room's rows past the stop are hidden from their phases and cannot be
reordered, though the not-reached group still lets them be deleted, and later
places show only the stop notice. Opening a biome that holds the stop lands on it, where the blocking
finding's repair link lands; without a stop the biome opens on its usual
default. Whatever waits on the stop shows one stop notice: one sentence naming
where the plan stops and the blocking finding's own repair link there. A room
stopped in its Overview shows it in place of its Timeline, with no
not-reached group; a Ship phase the walk has not reached shows it naming the earlier
phase. A room or Hub past the stop (later on the rail, in this biome or a later
one) stays on the rail, dimmed, and opening it shows only its title and the
notice, which names the stopping room (its biome too when that is another) or
the place holding the stop when that is no room, such as the Hub, the biome
start or the Loadout; its content returns as soon as the walk reaches it.

Every Room Timeline row has one anatomy: its reorder handle, the icon of the
object or NPC it uses (badged with the inventory slot it buys from, and marked
for a Travel Deal restock), its label, its decisions, its money and its delete.
Money and delete keep one right edge on every row. The Timeline holds three
things: the user's **action rows**, the spine's only nodes, and two kinds of
notification derived from them. A **room event** (Room entered, Encounter started,
Wheels opened, Doors opened and the rest) is a quiet divider between actions: the
engine announces it once the walk reaches it, brought about by the rows before it,
so it can host choices but cannot be inserted, moved or deleted. A **notice** tells
what the game did, such as what spawned or unlocked. Anything with a cause hangs
under it, one line each and never merged: an action's spawn under the action, a
room event's spawns, unlocks and settled outcomes (Steady Growth, Transcendent
Embryo, Judgment, Crystal Figurine) under its marker, and a notice whose cause the
Timeline does not show at its end. A spawn line reads as what spawned; an
automatic effect's line (those settled outcomes and the Travel Deal restock)
reads as triggered: the effect, named only by its icon, then what it settled,
whose chosen part (a target, a blessing) is the control that edits it.
Select wheel is an action row; leaving the room is the last row. A moment rail under the room map marks the same moments in the
same order, scrolling sideways when they outgrow it: each room event by its marker,
narrow where it decides nothing, each action by the face of the thing it takes or
uses, a door or wheel offer by its compact chip (Unlock and Use marked on it), phases and cages as bands, and a caption naming
the moment the map shows; the map's key stands above it, so the map keeps its place
across the room's tabs. The moment rail and the Timeline share one selected moment:
choosing it in either selects, shows and scrolls to it in the other. It is session state, never history or the saved
plan. The live row belongs to the last moment, which is also what the map shows
with nothing selected: the room as it stands now. Every way to a moment draws one
map: the live row, which stands under its moment, shows that moment.

The map edits through the Timeline's own editors. Things with a spot in the room
open them on their mark: a pickup, object or NPC lists its verbs at the selected
moment (its own row's in place when that row is the moment, else the gap after
the moment), and a thing with no verb there opens nothing; a door, the Chaos gate
and the Contract door open their row at Doors opened, and a Ship wheel offer its
row at Wheels opened. A shared contract heads each of its members' popovers: a
door batch's rules above each door, a wheel's settings above each offer. Under
each tick of the moment rail, the moment's choices are the same controls its
Timeline lines hold, editing the same values, each as one chip: a pickup's results
(its trait offer, Pom, Anvil and Path of Stars, the Phial target), a switch's
outcome, Nemesis's answer, a wheel's pick, its encounter choices (Fig Leaf, the
Gorgon condition, the Aetos wave, the Nemesis bet, Anomaly cleared), a Boss
defeat's draws and the timed growths it settles. Every choice shows; choosing one
also selects its moment. Each
choice's dialog is the Timeline's own. Other follow-ups (a roll, a Twist, a
keepsake, a locked door's fight) reopen from their Timeline row, or from their mark
where it still stands at the row's own moment, and a Travel Deal restock from the
restocked slot's; an encounter's identity and customization stay in Overview.

At the selected moment the map draws what the engine publishes as standing in the
room right after that Timeline entry, each thing at its spot and pictured as the
Timeline pictures it: pickups (a caged one marked locked until its unlock), room
objects, NPCs and the World Shop's items, a bought item's point left empty. A taken
thing is not drawn at later moments; it stays reachable at earlier moments of the
rail and from its Timeline row. Doors
opened and leaving the room show the room as it is left. The live things replace
the planned stock and occupants; the doors, the Ship wheel and the Fields cage
points stay the map's own marks, a cage's point holding its caged reward. The
room's entry and Melinoë are separate marks: the entry is the Overview's own
arrival mark, at the point the room is entered from, and Melinoë starts where
the entry sets her down and then stands where the engine places her at the
moment. From the entry on she stands somewhere at every moment: in a fight and
after a boss's defeat she keeps her last spot, drawn as assumed; once the room is
left she is undrawn. A spot the game picks
by Melinoë's live position or at random is the engine's stable stand-in, drawn as
assumed; the key names the assumed style only while one is drawn. A thing the
player can interact with at the moment wears one ring, whatever its kind, so what
blends into the room art stays findable: what the gap after the moment offers (the
live row's own at the frontier) and the thing the row standing right after that
gap acts on. The ways out (doors, the Chaos gate, the Contract door, side doors,
the Ship wheel and its offers), a Fields cage's own mark, the entry and Melinoë
are never ringed; the key names the ring while one is drawn, and the Overview
rings nothing. The application looks moments up by the Timeline's own entries and holds no chronology of its own.

A label is the action's verb followed by what it takes, and nothing stands
before the verb: every row's verb is the same verb control, and the object,
door, offer or item it acts on follows it as a chip (a door or wheel offer as
its compact chip, an offer by its wheel with its side on a two-offer wheel; a
bought item carrying its slot), then any result. Which Well or Pool roll an item
came from is told by the Timeline's order alone. The reroll die appears only in
a press's spend (the die, the rerolls held and the cost), never as a verb. In
the verb picker a verb on a named item (a Well, Pool, Shrine or World Shop
item) reads as its verb and the item's picture, the item's name its hint and
part of its accessible name. The engine owns the
verb vocabulary and publishes each row's verb and subject as its action phrase
([Engine Consumers](ENGINE_CONSUMERS.md#alternatives-and-hypotheticals)), the
same one the in-game [room guide](EXECUTION_PROTOCOL.md#room-guide) words; the
Timeline reads it and owns only its words, names and icons. A reward is shown
by its icon, with its name as the icon's accessible name and a mark for a
Boosted variant; tags name where in the room the action happens (a cage, an
optional reward). Pom actions
use their pickup names (Pom, Double Pom, Triple Pom, Pom Slice) without
changing catalog names; the levels a Pom adds sit on its target's chip (or its
empty slot), never on the Pom. What produced a generated pickup is the engine's
published source family: the row tells it as an origin hint shown on hover and
focus and carried in its accessible description, and the Add area groups by
it. The verb itself opens the row's verb picker (below), its current way
selected; a Mystery Boon whose source the row authors shows its source picker in
place of its name. Headings, drag previews and action controls share the
projected label.

The Timeline has one verb picker, the contextual picker opened from three
places: a thing's chip on the live row at the walk's frontier, a thing in the
`+` menu above a row, and a placed row's verb. Its first step lists what the
engine publishes at that position (Collect, Collect + Sea Star, Goldify,
Transform, Reroll, Talk), and a verb with a result continues in the same picker
(see [Popup Editors](CONTEXTUAL_EDITOR_UX.md#popup-editors)): Transform's reward
then god, a reroll's reward (its target first where the mark names none), a Well or Pool reroll's slots, a
Fateful Twist's item, a switch's outcome, Travel Deal's item, a locked door's
fight, a fountain's Phial target, a Nemesis event's family, then her traded
boon or item and her answer (a contest's result, then its item). A trait offer, Pom, Anvil, Path of Stars, keepsake rack or
customized fight result opens its existing popup draft editor on the staged
verb. The map's marks open the same picker, and nothing opens afterwards on
either surface. On the live row and in the `+` menu, a room's door actions and
a Ship wheel's offer rerolls stand on one chip per door or offer that has one
there: the door's compact chip as the rows before that point leave it, its
lock included, or the offer's wheel glyph with its side on a two-offer wheel.
Its picker, headed by the door's or offer's full chip, lists only its own
actions, each bound to it: a locked door's Unlock, then its Reroll (a Fields
door's per cage) with the reward it rolls away there and its spend (the
rerolls held and its cost), greyed in place until the door's unlock stands
before it or while the rerolls held cannot pay it. A door's or offer's mark on
the map holds the same actions at the moment shown.
Nothing changes until the last pick or Save: the whole chain is one Timeline
row and one Undo step, and Escape or Cancel leaves the plan as it was. On a
placed row the picker reads that row's position and a pick replaces its verb in
place, settled. Choices the engine refuses stay listed in the unavailable
section with the engine's reason. Collect + Sea Star records the copy only;
collecting the copy is its own action. The picker is how a row changes the way
it takes its item, Sea Star included: there is no Sea Star toggle. A copy the
engine marks as no longer possible keeps Collect + Sea Star selected, its
finding on the verb, and plain Collect is its repair.

Decisions follow the label, each as wide as its value, in the order the
pickup's outcome enables them: trait, Pom, Anvil and Path of Stars chips (each
showing only its value, up to a capped width past which it ends in an ellipsis
with the full value on hover and in its accessible name), then Artificer
output, Fountain and other row decisions. A control appears only where the row
uses it. The money column carries a purchase's price and chance to afford, or
the gold the row gains or loses as the engine's gold ledger attributes it to
that row, apart from fight gold, which shows as its fight's summary. The chance to afford tells on hover and focus the gold estimated to
be held just before the purchase, with its spread; no marker repeats a running
balance. Narrow timelines move a row's decisions to a second line.

Purchase and collect rows carry no inner checkbox; their delete control
removes the action, and a Rush row's delete control undoes only the rush. The
row that triggers Travel Deal renders the refill's inventory controls as its
second line, the Travel Deal's triggered Restock line: for a Shrine, the rush
of the engine's refill source (the first initial rush made with Travel Deal); for a Well,
its first purchase; for a World Shop, the
purchase the refill entry names as its source. The line's control sets the
restocked item as its own decision, which the restocked slot's map mark also
opens; it is no step of the purchase. The line has no placeholder. A
purchased refill that no line hosts keeps its own purchase row with a bound
removal, and refill findings route to the line's control or to that row.

Each room has one Add area for optional work: a side column beside a wide
room panel, below the timeline otherwise, saying so when nothing optional
remains. Its Objects line holds an entry for each present Stygian Well, Pool
of Purging, World Shop (the Preboss Shop form included), Hermes Shrine,
Pedestal and Keepsake Rack, and the room's Doors (a Ship phase's Wheel) where
rerolls may be pressed, listing what the engine publishes as possible at
the end of the room's current actions, each option named by the row it
appends. Its Actions line groups the room's other optional actions by source
family, each group opening its short list; the optional pickups a room object
produces sit beside that object. Loot the game spawns is not listed there: it
is placed from its spawn row. A finding on an action marks its object or
group entry, and navigating to the action opens its list. A Well
or Pool offers buy or sell for each offered slot and Reroll with its cost, disabled with a
hint when screen rerolls are not enabled, nothing is left to reroll or the
pool cannot pay. A World Shop offers each unbought item; a Shrine offers Buy
for each unbought item and Rush for each bought one not yet rushed, one pick
and one Undo step each; once its Travel Deal item is stocked, either offers
to buy it; a Pedestal offers its collect. Every entry is
shown while its object is present and is disabled with the reason when nothing
can be done there (everything bought or sold, the only option left a reroll
that cannot be made, the item collected or not yet chosen, the pedestal
inactive). One pick appends one action at its last legal position, which its
reorder handle then moves. A reroll row carries an optional picker for each restocked
slot, pinned or native.

Where the game spawns loot, a read-only spawn row follows the entry the
engine names as the moment's cause (room entry, an encounter's end, an O
phase's wheel reward, the Preboss delivery flush, read as Delivered; an
encounter's begin shown with its Combat follows that one marker) or sits under
the action whose settlement spawns it.
It lists the items in spawn order as chips, grouped by what spawned them (a
boon, keepsake, NPC, the Hermes Shrine, the Artificer, Sea Star or a switch);
the room's own reward and Fields slots stand alone. It shows exactly the
engine's [spawned loot](ROOM_LIFECYCLE_MODEL.md#spawned-loot), which holds
only what the walk produced from a settled source, so an unresolved source
shows no spawn row while its own row marks what is missing; the planner never
filters it. Loot spawned before it can be taken carries the lock badge, and a
read-only row at the moment that frees it lists the same items. A derived pickup's chip and
its collect row's item carry that source as a badge. A pickup whose reward is not known yet
shows `?` in its icon's place in every view, never its source's picture. Every item and object
icon, in every view, follows one badge scheme: the bottom corner tells its
origin (a cage or optional slot, the source that created it, a store slot or
the Travel Deal mark; a caged reward's origin is its cage, so it carries no
source) and the top corner its status (a lock); a badge hangs half outside its
icon on the right, and badged icons leave room for it. A chip leads
to its collect row; an optional item not yet collected is dashed and one
click places it, opening the row's unfinished choice (a Pom Slice's Pom) at
once. Its hover says what clicking does. The
Artificer's new reward reads under its Transform row, shown and changed through
the row's verb picker, and a rushed Shrine item under its Rush row; a Sea Star
copy is instead a ×2 chip on the copied pickup's own row. A World Shop Travel Deal refill is a purchase, added from
the World Shop. A created pickup's own chip on its row hints what made it and
reopens that decision at the step that made it: an Artificer result at the
Transform's result, a World Shop restock at its purchase's restock, a Sea Star
copy or Echo's gold at its source's verbs. A creator with no such step, or one in
another room (a Hermes delivery's purchase), has its row focused instead.

### Doors on the Timeline

A room's doors are rows of its Timeline, in the tab whose phase opens them (a
Ship's last phase). They appear once the walk reaches the doors opening: a
room whose walk stops before it, or at a row after it (a Postboss purchase
after the fountain), shows neither its doors on **Doors opened** nor its Leave
row, while a stop at the doors opening itself keeps both to repair them there. The engine-placed **Doors opened** marker holds the doors'
compact state on its line: one chip per door, each its door, its room's icon
and its rewards' icons as first drawn, the picked door outlined and a door still
waiting on its room or on a reward it shows dashed; the linked door a Preboss or
Boss opens is a door like any other, the way into the next biome is one chip of
that biome, and an Ephyra room's hidden return door is a chip of its own.
The marker's name and its chips are one control, **Edit doors**, that opens
the whole moment's editor in one popover: the batch rules (pool line, Fields
roll and cage facts), then the shared door table without selection controls; a
linked door reads as a one-door batch, with its pool line where the Boss rolls
one. Hovering or focusing any part of the line selects the whole
moment, never one chip. The popover opens only when asked: a click, or
navigation to a door owner or one of their findings. A finding on any owner it
repairs marks the line but never opens it. An explicit open or close is
remembered per room for the session (neither authored nor in history) until
the next navigation.
The table's header ends in one quiet red action that removes the batch.

The room's last Timeline row says how it is left. **Leave room** is one picker
whose closed face is the chosen way out: the door's chip with its room and
final reward icons, the plan's end, or `?` while none is chosen. Its options are each door
(and the Chaos gate or Infernal Contract where offered) with the same face, then
ending the plan, last; a lone door, a linked door or the way into the next
biome is its one way out, and a
partly filled batch says how many doors are set beside it. Highlighting an
option previews its door on the map. The picker is the exit selection's
finding anchor and waits on an earlier choice while the selection is unreached.
Ending the plan keeps the chosen door underneath: picking any door again
continues the plan through it as one edit, and a room ended before its doors
are planned offers its **Doors**, `?`, which continue the plan into them. The
end room's doors, their rerolls and its other doors stay editable, since the
plan ends only as the room is left. A room with no way out to pick (nothing is
planned past it) keeps a Leave room picker that only ends the plan there, with
any door pool still in its doors; the whole picker waits on an earlier
choice in a room the plan does not reach. A room past the plan's end shows no
doors, and that picker is the one live control of its read-only Timeline, so
the end can move to it. The Pre-Hub leaves into the **Hub**, with a link to the
Hub Timeline at the first visit. Ephyra's Hub rooms leave by their way back: a
side room's Leave room picker holds **Back to** its main room and **End plan
here**, with a link to that room's Timeline. A Hub visit's main room has one
Leave room picker per side visit, each followed by a **Returned** row with
that side room's chip, and a last one back to the Hub. Each picker offers
the Hub and every open side room not visited before it; picking a side room
replaces that visit and keeps the later ones, and picking the Hub ends the
visits there. The last picker, back to the Hub, holds the main room's **End
plan here**, since ending the plan there ends its whole visit; each earlier
picker after a side visit holds that side room's, the plan ending as the hero
leaves it, with the rows after it, from that side room's own return, kept as
authored past the end, dimmed as not walked. A later visit an
earlier change repeats stays, its finding on its own picker. Each picker links
to the side room it picks or to the Hub Timeline at the next visit's segment.
Otherwise moving to the next room is the rail's job.

Door and Fields cage rerolls are Timeline rows, where their reorder handle is
the only way to change their position among other post-unlock actions. The
room's **Doors** entry in the Add area's Objects asks for the door (or its
cage) and then its new reward, appending one press after the room's actions;
each option names its door, then the rerolls left
before the press and what it spends, as the engine publishes them;
it is disabled with its reason when no reroll is left, and absent without a
card that enables rerolls unless the plan already holds presses. A press row
reads Reroll, the pressed door with the reward it replaces (a cage is known by
its reward), then the new reward's standard picker, and ends with every door's
chips as that press leaves them. A removal keeps the later rows it invalidates,
with their findings. Each door row of the editor keeps its first draw, with any
kept-reward repair as a die button in its action zone; the Leave row, the next
room's header and the rail show the final reward. Reroll findings route to the
press's Timeline row. An Ephyra room's hidden return door is a row of the door
table whose name carries the note explaining it; it shows its
automatic room and reward as plain values until its placeholder room or reward
is pinned, and a reward picker waits for the room.

An Anvil of Fates result launcher sits on the Timeline row of the reward that
carries the Anvil, wherever it settles: a Shop slot's purchase row, the Gold
Gold Gold duplicate's pickup row, or the refill's own purchase row, never the
Travel Deal line. It stays mounted on every Anvil-bearing role and is disabled
with a waiting hint until the engine reaches that role's Anvil frontier,
which it does only under a `normal` disposition. While the result applies, its
findings route to the launcher; otherwise they route to the row.

In a Room Timeline action, the pickup-outcome control precedes everything that
outcome enables: trait, Pom, Anvil, Artificer output and Fountain controls.

A row's position changes only through its reorder handle, by pointer drag or
by keyboard (pick up, step, drop, cancel), over the positions the engine's
proposals publish. The keyboard steps through legal positions only; a pointer
over a disallowed position names why, from that proposal's explanation. The
start of each marker's section is a drop anchor, and a move announcement names
the Ship phase it crosses into. A row with no legal move keeps a quieter
disabled handle, and a row that can never be removed a quieter disabled
delete, so the trailing columns stay put. The timeline legend explains the
three row kinds (required, optional, automatic), each told apart by colour and
line style, and the chance-to-afford pill. Required merges the engine's
before-this-phase-ends and before-leaving scopes in presentation only.

Required chronology rows arrive ranked from the activating semantic command
and expose only engine-assessed moves. React renders no Position or generic
Remove control for them. A retained malformed omission is the exception: its
unranked required row exposes exactly one canonical restore intent supplied by
the engine. The application binds that intent without selecting an insertion
rank, while optional membership and stale removal remain on their established
paths.

Manual tab selection is transient and defaults to Overview for a newly focused
occurrence. Exact semantic focus overrides it: setup and fixed-slot purchase
markers and encounter identity and customization owners open Overview, Travel
Deal refill markers, Fig Leaf, Gorgon, Aetos and Nemesis-response owners and
action owners open the matching Room Timeline tab,
inactive Ship actions open repair, Fields spawn-point and room layout owners
open Overview,
door owners open the Timeline with its doors open, and the exit selection its
Leave row. The
application publishes that closed destination; React does not parse addresses
or labels. Tabs use one stable tabpanel identity and roving ArrowLeft,
ArrowRight, Home, and End keyboard activation.

The occurrence header presents only the compact `Entering <room>` identity plus
cross-tab markers or controls. Room Overview consumes the exact predecessor
offer-reward surface and renders one compact read-only incoming-reward fact:
its visible summary, `Hidden`, or `None`. React does not rediscover an offer
from room-local state or expose an incoming-reward editor there. A Room-features
child renders its bound Add or Remove Chaos-gate/Zagreus-contract action
directly, without a second child heading that repeats the action's subject.

ShipCombat is the deliberate fourth shape. Its tabs are Room Overview, then one
Timeline per phase named by the phase: Intro, Phase 1, and Phase 2 when it is
structurally active. Overview owns the phase count, every phase's encounter
and room features. Each phase tab holds its encounter markers and their events
and its post-combat actions. A phase a wheel follows then opens that wheel at
**Wheels opened**, like Doors opened: its offers' chips and the wheel's editor
(pool and offer count, then its offers as first drawn). The pickups the phase's
end spawned and the wheel-offer rerolls, press rows added from the phase's
**Wheel** object, follow in their authored order, and the phase ends with
**Select wheel** at the choice's place, which picks the offer by its
name and shows its reward as it stands; a one-offer wheel has nothing to pick.
While the walk stops before the choice, Select wheel stands at the last wheel
marker reached. The last phase keeps Doors opened and Leave room, since a Ship room
leaves through ordinary doors.
The groups are views over one interaction and one authored order: global ranks,
proposals, pointer drag, keyboard moves, and Undo are unchanged. The application
consumes engine-owned timeline action keys and phase attachments; React does
not derive lifecycle barriers or create another order. An action retained from
a now-inactive Ship phase is excluded from those active groups and rendered
exactly once in the Ship repair surface, preserving its finding, semantic
focus, and explicit removal proposal.

Room features consume closed application presence products for supported
resources, exits, objects and the observed Eris spawn; room-inherent
Fields/Nemesis and side-room setup retain their own sections. The resulting exit
row owns only decision selection, room
navigation, and its remaining door-specific identity controls; Anomaly
identity/revert remains on its door. The Nemesis random event is an encounter
choice of its phase's identity picker, the H Passive phase included, where it
replaces the passive encounter as in the game. Once selected, its family is
chosen beside that picker in the Overview, a family the engine refuses on entry
shown disabled with its reason, and its outcome on the Timeline
interaction row; H projects the outcome editor at the required Passive event
row and uses the engine-derived optional-count maximum. Incoming room identity
and door-visible reward are read-only context in an entered occurrence; their
editor remains the predecessor's outgoing door.

### Feature presence and resource placement

A feature that the room cannot structurally support has no control. A supported
absent feature is unchecked and enabled only when the engine permits adding it;
temporary unavailability keeps it visible but disabled. An optional authored
feature remains checked and removable even when context-invalid. A forced
feature is checked and locked. The application supplies this state; React does
not derive spacing, support or force from room names.

Resource labels name the successful outcome and declaration-owned element,
such as Successful Mining — Fire. The Resources heading explains that each
successful outcome may be placed once across the route. Moving an existing
placement uses its ordinary semantic replacement command; the row's separate
location column identifies and links to the current room. Removing or moving
uses normal Undo, not an additional confirmation workflow. Neither the local
control nor the Resources index displays the occurrence ID as its room label.

A room that can host a challenge switch has one Overview row per kind, the
three mutually exclusive since at most one switch spawns. Each row selects
through the engine's per-kind observe command, or is disabled with the
engine's lock as its hint; an observed switch lists its kind's variants with
their locks. Its Combat entry reuses the encounter customization editor for a
Time or Perfect Clear composition, and an Elite switch edits its pinned elite
and the attributes each forced draw allows. The press is an optional
Timeline row whose outcome controls (the kind's outcome and the bonus Nectar
where allowed) bind the engine's outcome product; the claim pickups are
ordinary pickup rows, and a pickup row paying a fixed gold estimate explains
it from the estimate the engine publishes on that row.

An Oceanus room that can lock its doors gives each door that can lock a lock
toggle on its row of the door editor, since the game decides the locks as the
doors open; each toggle binds the engine's lock command and is disabled with
its lock as the hint (unreached, or a challenge switch in the room). The room
locks its doors exactly while one is locked. A locked door's press is an option of the room's Doors object, beside
its rerolls, so the object appears for a locked door even without rerolls; the
press row carries the fight's Combat entry, the same encounter customization
editor, which the door editor never repeats. The Leave room picker offers only the doors the engine publishes as
open at leave, keeping a saved pick of a still-locked door, which carries its
finding. That finding and any finding on a door's press mark the Doors opened
line.

### Wheel offers

A wheel's editor reads like a door editor: the wheel's pool line (its pool
picker, with no arrow, since a wheel has no separate counted store) beside its
offer count, then its active offers as rows of the door table: offer label (L
Offer and R Offer, or Offer alone) and reward, each as first drawn. They remain
rewards, not doors: no room selector, door number, map or topology interaction
is introduced. Each wheel opens on the phase it follows, its **Wheels opened**
line opening its editor in a popover as the doors' line does, and the next room's
doors show the last active wheel's pool as a plain value.

The chronological Choose action does not duplicate card selection with another
picker. Its engine-bound choice assesses the generated cohort without demanding
that the newly selected pickup's trait child already be complete. Reducing
offer or phase count hides dormant editors without deleting retained values.

### Fields and Artificer Products

A Fields occurrence workbench projects one optional-count control, one active
inventory row per spawned optional, and one engine-owned mixed chronology.
Each cage's locked reward has an Unlock row, an ordinary movable row naming
that reward and its cage. The row is the trigger of the cage's encounter, so
the cages are reordered by moving their Unlock rows. The encounter's markers
name their cage, and its end releases the reward, whose Collect row follows.
Inventory rows own reward payload and acquisition disposition. An optional
pickup joins the chronology from its chip on the room-entry spawn row and leaves
it by its row's removal; the
chronology owns all completion, interaction, movement, and source-before-replacement
constraints. Dormant optional values and inactive cage payloads retain authored
state but publish no control, marker, or finding destination. A retained
inactive chronology action alone remains visible as its explicit removal
repair.

Every reached acquisition role is taken through the Timeline's verb picker:
ordinary acquisition, Time Piece, and supported Artificer, the Artificer with
its replacement reward chosen in the same pick at its exact generated-acquisition
owner. Ordered sites expose its later pickup through their existing
chronology. When that pickup is required, the activating command inserts its
action reference in the sole persisted order and the workbench renders one
move-only action card with no generic Remove or Position control; an optional
replacement retains its explicit participation path. The action card contains
the owner-bound editor rather than duplicating it elsewhere. React renders the
engine's support, replacement domain, and complete command intents and does not
evaluate eligibility or bag state.

The same verb picker offers Collect + Sea Star wherever the engine publishes Sea
Star's copy for a reached supported normal free pickup; on a pickup that
settles an outcome of its own (a Pom's level), each way opens that outcome's
editor on the staged verb. Choosing it records
the copy, which spawns one ordinary generated pickup after its source; choosing
plain Collect takes it back through the source-scoped semantic command. The reused acquisition row owns a
second-use consumable/resource's independent outcome detail or a fresh full
Pom's unresolved detail, requiredness, and Time Piece control. A retained
invalid result remains visible at its source with the engine finding and repair
intent but does not fabricate a child row. React never decides free-versus-paid
status, duplication capability, recursion, lifecycle inheritance, or Pom
freshness.

The control presents those authored choices as reward outcomes rather than
exposing internal role vocabulary. Forfeit is not added to the authored
disposition union: the engine records its fixed Red Onion materialization in
the same reward-event stream as the other acquisition outcomes, the workspace
marks the exact reward control with the realized acquisition, and React keeps
the legal pickup interactions visible beneath a compact substitution status.
Retained authored children remain in the document and reappear if an upstream
edit makes the substitution no longer apply. Before anything is taken, the
engine marks each door, Fields cage, Ship wheel offer and picker option whose
reward Forfeit would take. The Onion has one presentation: the game's Onion
sub-icon on the reward's corner, named by the control. Every door mark, door
chip, rail stop and Hub door draws it on that reward (on the marked cage of a
Fields door, once per door as the game draws it), picker options carry it on
their row, and a reward control's trigger carries it alike whether Forfeit
would take the reward or the walk saw it taken; nothing renders beside the
control, and the timeline row carries no provenance because its label already
names the realized pickup.

### Keepsake Products

The Loadout panel projects the mandatory starting selection. Each fixed Postboss
occurrence with a declared rack projects a permanent `Keepsake Rack` action
at every supported nonterminal route position; when active, that action owns
the replacement selection. Its immediate Jeweled Pom, Experimental Hammer or
Transcendent Embryo result is the rack row's moment control, chosen on the
keepsake screen.
Calling Card actions remain on trait-offer rows, Time Piece conversions remain
on acquisition roles, and Fig Leaf plus Gorgon controls remain on exact
encounter phases. Each reached product has one bound interaction, finding
destination, and containing inspector; dormant detail publishes none. React
renders those products without switching on keepsake keys to decide legality.
Reached Gorgon offers display their encounter-snapshotted rarity read-only and
dispatch only the persisted Athena identities and selection. Cherished Heirloom
uses the ordinary trait-offer control; it adds no action button or keepsake-rank
control.

Gift Gift Gift's captured identity and replay status are Run State facts, not a
rack editor. The only authored replay child is a reached Experimental Hammer
result at the succeeding biome-start owner. It reuses the shared keepsake-equip
result interaction and is contained by that biome's entry inspector; a dormant
future result publishes no marker, interaction, or finding destination.

## Ordinary Decision Workspace

For F/G/H/I/O/P/Q, the center region presents a concise decision-point rail:

- the authored start or fixed entries;
- each generated decision as exactly one labeled stop;
- the active continuation frontier;
- retained downstream structure after an invalid upstream edit;
- a layout-owned Preboss stage where it is distinct from an ordinary decision;
- the realized Boss and Postboss as ordinary room stops, in linked order.

A styled stop takes its heading, its look and the control a click opens from a
planner table keyed on the catalog's room kind; the Boss and Postboss are its
entries, and a click opens the room's first choice (its Judgment, figurine or
keepsake selection, else the room). Selection, finding navigation and focus use
the ordinary rail keys; the catalog and engine carry no presentation for it.

The rail is not a freeform graph. Its visual position is derived from semantic
topology and never persisted.

### Empty Decision Entry

Both a persisted empty decision and an uncommitted exit frontier use the same
decision workbench, not an intermediate mode card. The frontier version is
projected only; it has no removal action and is replaced in place by the
authored workbench after its first atomic edit. Because its empty target list
has nothing to choose, it also publishes no exit-selection interaction. Both
show declared batch setup
when present, the Door 1 Room picker, and later physical doors waiting for
sequential generation. A required reward pool
or Fields roll can disable ordinary mutation locally, but it cannot hide a
supported takeover option in that same Door 1 picker. Selecting an ordinary
room reveals its mandatory room/reward leaves; selecting the required Hub
candidate replaces the envelope atomically with the persistent Hub decision.
Selecting another supported takeover replaces the envelope atomically with the
declaration's Shop/free-offer shape. Findings
decorate those controls and never decide whether the structural control is
projected.

### Decision Offers and Picked State

Selecting a decision shows all of its exits together as one table with a
row per exit: its door name (a door number, with any door
type such as Indoor muted beneath it, or Contract or Chaos Gate), its room, its
reward, an action zone, and its map, pinned last at the table's right edge.
The zone holds the row's actions and notices (a reroll repair, a hidden
reward's tag) without moving the reward or the map. An Anomaly door's room
cell keeps the door's own room, the one the game chose first, edited with the
ordinary room picker and carrying that room's findings; its Anomaly column
holds the Anomaly's room picker and Restore, an icon of the ordinary door with
an action badge, which carries the Anomaly's own finding. Any other door the
Anomaly could replace shows Make Anomaly there, which asks for the Anomaly
room and makes the change as one edit; it is disabled with the engine's
reason where the door cannot hold an Anomaly now, and absent where its source
room never offers one. Normal doors, takeover doors and additional exits (Chaos Gate,
Infernal Contract) share these columns, and the table keeps a working width
rather than stretching across the panel. A row shows its room and reward as
icons, each named on hover, while the room picker's list keeps full names; a
value the declaration fixes (a takeover room, an additional exit's room or
reward, a fixed reward) is shown plain, and only authorable values are
pickers. A door whose room has no reward by the game's rules shows a solid
no-reward chip, never the empty slot of a reward still to be chosen, and a door
that hides its only reward shows just the hidden reward's tag. Every room, picked or fixed (a door's room, a Chaos Gate or Anomaly
room, a hidden door's placeholder, a boss or other fixed destination, a side
room), shows its kind icon, the one the rail shows; the projection supplies
that kind. An additional exit's room shows its exit's door art instead. A door
awaiting its room shows the room picker alone, or what it waits
for, and reserves no reward slot. Because the selected room owns the complete
reward surface of its door, a room with several reward owners (Fields cages)
lists each in the reward cell. A door is one unit: its room and each reward it
shows are the steps of one contextual picker, room then reward then the
reward's own step (a Boon's god), one step per cage on a Fields door and none
on a Ship door, whose wheel offers stay in the room. Each step reads where the
steps before it leave the edit, so a room change lets settlement clear a reward
that no longer fits, and that step asks again; the last pick commits the whole
door as one Undo step, and Escape leaves the plan as it was. The room opens the
picker at its first step and a reward chip at its own; the same rows open from
a door's map mark. Rerolls stay a verb of their own, and the batch rules head
the doors. The door contract keeps game preview visibility
separate from planner authorship: a hidden reward is marked on its row, and an
Anomaly or Zagreus automatic return, hidden in game, still keeps its reward
editor and finding destination because its fresh host reward consumes the
ordinary store. The picked row receives the strongest emphasis because it is
the authored selected route, chosen on the room's Leave row; an unavailable
retained door is dimmed and cannot be picked, explained in the exit picker. Evaluated entry is shown separately when materialization has
actually reached that room.

A decision with a reward pool shows one pool line above the table: the pool,
then, only where the selected exit counts a different store for the ratio, an
arrow to that store or to none. The pool is the editable picker for an
authored RunProgress/MetaProgress batch or, where an O ShipCombat wheel already
decided it, a plain value. The effective store is read from the engine's
entered-store product, including which room forced a shared store; it names
the forced store, none for a room that records no entered store, or an
additional exit's own store. A Fields batch states its door roll and its cage
facts on the same line. React derives none of these values. A decision without
a pool renders no pool line.

Batch facts are notes, each a hover hint on the word or value it explains,
shown on hover or keyboard focus: where an inherited pool was chosen (on the
pool value), why the effective store differs (the forcing room, the
discarding room, the counting exit; on the value after the arrow), and how
Fields cages read (the cage order on the door table's Reward column; with no
cage room, the unused cage count on its label and the Max roll's later effect
on the Fields door roll label). There is no notes block, no marker, and
nothing is reserved when a batch has none. The projection supplies each
batch's notes, each naming the word or value it explains; React only places
them. Explained text is keyboard-reachable where it is not already a control,
and carries its note as its accessible description. Row state stays on its row
and findings stay on their controls.

A Preboss's linked door uses the same pool line and notes. A Boss that resolves
its entered store from the chosen offer authors the pool there; one that pins its store
shows that store as a fixed value with the reason as its note; one that records
no entered store shows the carried pool, if any, with an arrow to none and the
reason as its note. The projection supplies these values and notes.

Unpicked targets remain fully visible in the decision workbench because they
still affect reward bags, sibling conflicts, source support, and possibility
evaluation. They do not become equal-weight stops on the biome rail. A
decision stop always carries its decision identity and semantic assessment. When
exactly one target is authored as selected, it navigates to that continuation's
occurrence stage and may progressively add that room label; if its complete
offer surface has exactly one direct, compactly displayable reward, it may add
a structured reward token. The selected room remains useful context when the
reward surface is multiple or not compactly representable, so room and reward
cardinality are deliberately independent. Findings, evaluated entry, and
physical availability never suppress this authored-selection context.

A takeover decision uses the `Preboss` rail label while its selected
continuation is the normal Preboss batch. If an additional Chaos continuation
is selected instead, that same decision stop uses the selected Chaos room
label; the later fresh Preboss draw remains the sole `Preboss` stop.

The rail is intentionally lossy presentation. It consumes the complete
room-owned offer surface but emits one reward token only for a visible,
resolved surface containing exactly one reward. Zero, unresolved, hidden, and
multi-reward surfaces emit no token; that omission never removes their editor,
marker, finding, or focus destination. React consumes this derived token or
text fallback without recreating reward or selection policy. Fields, Ship, and
Shop surfaces do not infer a token by counting nested controls. Ephyra opts in
only through its explicit incoming main reward; its side-room offers never
become an aggregate rail token. Target, occurrence, reward, and finding focus
continue to resolve to the exact control inside the decision.

Picked and unpicked targets use the same occurrence identity and semantic
addresses. Visual grouping does not change ownership.

The projection publishes one closed selected-continuation navigation product
when exactly one normal, Chaos, Zagreus, or Preboss occurrence continuation is
selected. It contains the occurrence-owned door and room marker only; it does
not include Hub interactions or UI labels. The rail consumes it; no door row or
Timeline row publishes a room-opening action.

The one-stop-per-decision rule applies only to rail presentation. It does not
collapse, delete, or coarsen the decision's target, occurrence, reward,
room-local, or finding products.

### Variant-Owned Structure

Every biome's terminal takeover (the F/G/P/O/Q Preboss, N's Hub after PreHub
or natural Chaos) appears as a candidate in the same Door 1 room picker; I's
Preboss is an ordinary peer. When each becomes available is a biome rule (see
[`docs/biomes/`](../biomes/)). The shared rail and inspector share a direct
room-choice surface, not a universal ownership model or a separate Preboss
action.

## Hub Decision Workspace

N uses the same biome rail, inspector, semantic focus, finding, and coverage
language, but its center is not an ordinary decision spine. The
`HubDecisionWorkbench` projects:

- fixed Opening and PreHub entries;
- the persistent board over 26 declaration-fixed Hub slots, with nine or ten
  open members;
- one complete room and incoming reward for each open slot;
- Hub Overview for the board: open/closed membership on the Hub map and each
  open room's reward in draw order; Hub Timeline for the exact authored action
  prefix (up to six room visits, one fountain use and board-door rerolls),
  which ends with the completed-Hub exit. Each tab is a column beside the Hub
  map. The tabs read Overview and Timeline;
- side-room generation and entry state under visited parents;
- derived Hub returns and parent restores;
- the fixed completed-Hub exit to the width-one Preboss Shop and its derived
  completion sequence, authored with the Hub.

The Hub always leaves to its Preboss, so the completed-Hub exit is a hidden
structural link with nothing to author. Once all six visits are set, the
Timeline ends with a **Leave** segment naming the Preboss, which opens it; the
segment is the exit's finding anchor. While the Hub is incomplete the Preboss
rooms follow the unreached-context policy. The Hub decides where a Hub visit's
main room and its side rooms lead, so their last row only returns: the main
room to the Hub Timeline at the next visit's segment, with that visit's room
picker focused, and a side room to its main room's Timeline (see
[Doors on the Timeline](#doors-on-the-timeline)). These returns and a visit's
open action are UI-session navigation only.

Exact Hub inspector destinations also carry their presentation tab: Hub,
slot-set, and main incoming-reward-identity owners open Hub Overview; main
visit and ordering owners open Hub Timeline; entered main-room occurrences and
their incoming-reward acquisition children open the main occurrence Timeline;
parent-owned side generation, side reward identity, and side entry order open
the parent main occurrence Side Rooms workbench;
entered side occurrences and their acquisition
children open the side occurrence Timeline; the completed-Hub exit opens the
Preboss; Hub fountain placement, its Phial outcome and board-door rerolls open
the Hub Timeline. React consumes that explicit destination and
does not infer tab ownership from semantic-address shapes or rendered ancestry.

The board remains a joint generation region. Open-set membership and the dense
authored visit prefix are distinct engine-owned products. There is no persisted
map position or unvisited ordering.

Hub Overview's rewards column lists the open doors once the board holds its
least door count (nine), in the engine's reward draw order: each row its draw
position, its room and the standard reward picker for the door's first draw,
since Overview shows the board as generated. Below that count a status line
stands in for the rows and holds the open-set findings. Opening a tenth door
re-sorts the rows into the new draw order. The Hub map's door buttons open and
close the slots, named for what they do; activating a closed door lazily
invokes its bound opening attempt, so rendering markers does not allocate
occurrences or eagerly prepare every candidate. A door that cannot open or
close stays focusable, states why on hover and focus, and does nothing when
activated. A row and its door highlight each other while either is hovered or
focused. **Reset Board** dispatches one atomic command that closes all slots and
removes their owned visits and rooms while retaining the Hub, its source and
its completed-Hub chain; it participates in ordinary Undo/Redo.

Hub Timeline's visits column lists the Hub's stays as segments: Entry, then
Visit 1 to 6, each the stay after that visit. A visit segment picks its room
from the doors open in the stay before it, shows the visited door's reward
(first draw → final when rerolled) with any kept-reward repair, and opens the
picked room's Timeline. Each segment's Reroll adder appends a board-door reroll
to its stay. A stay's presses and its fountain use are one ordered list in the
reroll row style, each led by its reorder handle: a press reads Reroll, the
pressed door, then its new reward's picker and its removal; the fountain row
reads Use, the fountain and, where a Phial reaches it, the Phial target. Every row moves
within its stay by its handle, and the fountain can also move to the end of any
other stay; before its use the fountain is a Use row under the segments.
**Reset visits** dispatches one command that removes every visit and the
presses of the stays they open, keeps Entry's presses and moves a used
fountain to Entry, as one undoable edit with normal downstream cleanup.

The map beside the Timeline follows the choice being worked on, as
presentation state only: a visit's room picker shows the stay it picks from
and links its highlighted option to that door; a reroll row shows its own
stay; a segment's label shows the stay after its visit once that visit is
picked and settled, else the stay before it with the picked door pending; a
stay not yet reached shows no doors and its picker waits. Each door shows its
current reward, a die badge when rerolled with the reroll chain on hover, and
a cleared mark once visited; the selected visit's door is emphasized.

The existing Hub-owned interaction assesses complete proposals with Hub-level
readiness, not the interior readiness of each visited room. Exact visit markers
and the count target remain available for findings. Map doors, reward icons
and badges are projections of the same workspace owners as the columns; they
do not create another membership, legality or chronology path.

The N rail gives its fixed Opening and PreHub stages and each authored Hub
visit one read-only primary-reward token when the room projects one. This is
the same resolved token product used by ordinary selected-room context: fixed,
incoming, and Ephyra incoming rewards are eligible, while side-room offers are
not; an entered side room shows its room and its door's reward like a Hub
visit. The token neither changes focus nor creates another edit path; the Hub
board remains the sole editable main-reward surface.

One rail panel holds the Hub card, which counts the authored visits against
the required ones, and every visit beneath it, each numbered by its Location
like any other stop. Entered side occurrences extend the N rail as nested
children of their owning main visit, set slightly in and marked by a thin
side-room rule. The rail includes only side occurrences in the authored local
`visitOrder`; unentered side rows stay in the parent Side Rooms workbench and
do not receive rail entries. Side children retain side-entry order, select the
side occurrence's Timeline, and do not contribute to the six-main-visit count.
Parent-owned side generation, entry order, and reward-identity markers select
the parent main visit and its Side Rooms workbench. The rail uses the complete marker
family supplied by each owner, including acquisition children, rather than a
rendered-position or partial-marker heuristic.

Hub Overview owns membership and main-reward editing; Hub Timeline owns visit
order. Both display read-only room labels. The rail is the primary navigation
to visited room details, with findings retaining their exact destinations.
N never acquires arbitrary room replacement merely to reuse an ordinary room
picker. Membership and visits remain Hub-owned semantic interactions; the
completed-Hub exit has no authoring interaction of its own.

Hub membership changes are batch composition rather than navigation. Their
bound `OpenHubSlot` and `CloseHubSlot` intents have no semantic-focus product:
opening or closing a room must not jump the inspector to its room configuration.
Keyboard focus and map emphasis remain transient presentation state;
neither changes the rail selection or enters authored history. Explicit rail
and finding actions retain their exact semantic owner destinations.

## Empty and Future Outline

A configured biome with no authored topology should show its declared structure
and live authoring frontier rather than a blank form. This is a read-only outline,
not preallocated authored state.

The outline follows these rules:

- declared Opening, Intro, PreHub, Preboss, Boss, and PostBoss roles may appear
  as concrete read-only landmarks;
- fixed-count layouts may show their exact remaining stage count;
- variable-length layouts may show only a simulation-provided completion
  horizon;
- when no truthful horizon exists, the UI says that the route length varies and
  does not invent an approximate count;
- I presents its eventual completion role without pretending that an independent
  Preboss slot is currently authorable;
- N presents an empty Hub board and visit structure, not a false ordinary rail;
- only the current semantic frontier is interactive.

Any completion-horizon or remaining-structure summary must reach the application
projection as a normalized layout fact or simulation result. Neither the
application presentation layer nor React interprets force or timing declarations
to calculate it.

## Removal Actions and Repair

Every in-project structural edit has one semantic command and one history
entry; Undo/Redo is its recovery mechanism. Controls that remove existing
authored structure use the red danger affordance only to communicate that
subtractive effect. They do not receive a different command, history,
confirmation, or recovery path. The workspace has no generic removal-action
abstraction, completion status, or post-edit focus policy.

A batch's doors follow its source room through edit settlement
([exit capacity](AUTHORED_PROJECT_MODEL.md#exit-capacity)), so the workspace
offers no door-set repair. A picked door its source room no
longer has stays at its semantic owner as unavailable, with its finding, until
the user takes another door or restores the room; Undo/Redo recovers anything
the edit removed.

Action labels invoke semantic commands; they do not calculate deletion scope
or repair the project themselves. Persistent deletion-scope copy belongs only
on a concrete action whose user research requires it. In-project edits have no
confirmation step; confirmation is reserved for operations that are both
externally consequential and not recoverable through project history.

Closing an unvisited slot that crosses the declared open-set minimum removes
only the detached slot subtree. The resulting board remains visible as
incomplete with its authored visits and completed-Hub chain retained.
