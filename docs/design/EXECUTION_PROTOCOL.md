# Execution Protocol

## Contract

The strict execution protocol carries a complete-valid configured Underworld,
Fresh File or Surface prefix, through `F/G/H/I` (both Underworld profiles) or
`N/O/P/Q`, or a public Dream prefix. The game module reads one
[plan slot](PLAN_SLOTS_AND_PUBLICATION.md) at run admission and freezes the
decoded plan for the live session; publication does not hot-swap a live
session. Every admitted run except a Fresh File route runs on the plan's
[installed starting loadout](RUN_START_INSTALLATION.md#loadout-install). One
bounded mid-run attachment exists: a plan with a
[Practice mode start](RUN_START_INSTALLATION.md#practice-mode-start) admits at
the start of a fresh run that the module installs at a later biome's Opening,
or at a biome's Preboss or Boss. No other mid-run attachment or edited-plan
repair is supported; the only recovery after a mismatch is opt-in
[snap mode](RUN_START_INSTALLATION.md#snap-mode).

A plan that [ends](SIMULATION_AND_VALIDATION.md#plan-end) at a biome's
terminal room publishes as the ordinary configured prefix through that biome.
A plan ending before its biome's terminal room has a defined wire: its `extent`
ends at the end's biome, its selected occurrences end at the end room, and a
Hub stay ended inside a visit publishes a partial block with no
`finalHandoff`, the visits through the end as `requiredVisitCount`, the
fountain only if used by then and no departure after the last visit. The end
room's authored doors publish as its `batch`, with its door and cage
`rerolls`; the rooms behind them are unselected occurrences, and no selected
occurrence follows. An end room with no authored doors, or a Preboss, Boss or
Hub end, has `terminal` doors. No new key carries the end. The module runs the
end room like any other: it steers the doors' rewards and planned rerolls, and
its exit runs the room's ordinary checks, its doors as they stand after their
rerolls and the reward stores included (a room with `terminal` doors skips the
store comparison: its own door draws are not simulated), with no exit door to
check. Leaving it through any door completes the plan, as leaving a
configured prefix's last room does; the run then continues natively. In a Hub
stay the end visit's last room is the end.

The compiler consumes the exact simulation assembly that the planner already
validated. It does not rerun candidate policy or duplicate validation. The
module strictly decodes this bounded artifact, translates its closed facts
through fixed native adapters, observes the player-controlled trace, and stops
enforcement at the first mismatch. The native game continues from that point;
neither side searches, repairs or replans.

The module's ModpackLib **Enabled** toggle gates admission: a run started while
it is off admits no plan and stays native. Turning it off mid-run abandons a
session that can still steer (starting, synchronized, or a completed prefix
whose run modifiers still act) for the rest of that run, never resumed by
turning it back on; a desynchronized, faulted or completed run keeps its
outcome. While it is off the room guide, planned-choice markers and victory
summary are hidden. Effects bound to an already installed run, such as the
profile restore, installed ranks and a Practice run's history exclusion, still
follow that run.

Runtime execution state is process-local and resets explicitly at new-run
admission. Only the loadout install's backup and installed ranks are saved with
the run. A freshly loaded game never re-attaches to an existing run; for an
installed run the status reports that it continues unsteered.

## Wire Boundary

The planner engine and its complete-valid evaluation document are the sole
authority for concrete acquisition semantics. Each acquisition event carries
its resolved offer, producer lifecycle and store provenance, generated-parent
provenance when applicable, concrete roles, and settlement ownership. The
compiler is only a lossless shape translator from that engine document to the
execution-plan wire: it may select records by their semantic addresses, encode
addresses, and copy the exact selected trait and level
products. It must not derive domain meaning. If the wire needs another semantic
fact, that fact must first become an explicit engine product. In particular,
the compiler must not recover Artificer, Sea Star, Echo, or other producer
meaning from encoded keys, inspect authored room internals as a fallback, or
substitute a lifecycle point for producer provenance.

The editable project and execution plan are separate schemas. An incomplete or
invalid project can be saved, but it cannot be published. The wire carries
resolved game identifiers and semantic owners, never authored commands,
candidate products, findings, UI labels, callbacks, or Lua.

The protocol preserves concrete room and reward identifiers, repeatable room
occurrences with stable IDs, physical exit identity and order, picked and
unpicked offers, lifecycle ordering, semantic owner addresses, selected
acquisitions versus mere offers, canonical Run State checkpoints, and catalog
compatibility information. The planner workspace already separates the
information the runtime consumes:

| Planner surface | Execution meaning                                                      | Runtime responsibility                                                   |
| --------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Overview        | What the occurrence contains                                           | Realize supported room objects and fixed contents, then observe contact  |
| Timeline        | Consequential occurrence actions and their sparse dependencies         | Realize enforceable facts; bind native actions to published transactions |
| Doors           | Which exits exist, what they offer, and which continuation is selected | Generate supported exits/rewards and observe the selected traversal      |

### Room content

Every entered room, and no other, publishes its layout: the flip, and the
entry (start and end point) unless the room has no entry points. Each is the
value the room fixes, the stored one where the game rolls or picks among
eligible entries
([positions filled on first reach](SIMULATION_AND_VALIDATION.md#positions-filled-on-first-reach)),
or the one the game derives from the previous room's exit, which the layout
lists as `derived`. The module steers every value except a derived one, which
it leaves native and compares with the result, raising the same positional
diagnostic as a steered value it could not hold. Object positions and stock are required, since publication accepts
only plans whose reached positions and slots are filled: every Pool, Shrine,
challenge switch and Well publishes its `anchorId`, its stored anchor or, for
a Well, its room's pin, which the module verifies after spawning rather than
steering. A Shrine's `none` publishes the store without its object: the module
steers its stock and expects no object. A Chaos gate always publishes its stored `spawnPointIndex`; a
Zagreus Contract exit has none. Publication refuses an object or gate left
without one, which only a room carrying a finding can reach.

A reward names its god as `source`. A Trial names its pair as `gods`, in its
stored order, which the module writes as the game's `LootAName` and
`LootBName`; where the game draws the pair itself, such as an Ephyra return
door, the module compares it as a set. The Trial room's Overview carries
`takenGod`, the god of its pair the plan takes on entry, read from its
Timeline, and absent while the plan takes none. The module never forces the
pick: the god the plan leaves keeps its native screen, and once the game
records the god taken, a different one is the run's mismatch.

Fields door targets carry cage rewards even when unpicked. Cage,
optional-reward and Nemesis points are entered-room facts published only for
selected Fields occurrences, each slot's stored point: drawn on first reach,
then kept until the owner changes it. A selected Fields occurrence publishes
one point for each active cage in cage order and one for each optional reward,
and a Nemesis point exactly when it plans the Nemesis.
Reward wheels follow the same selection boundary: a selected Ship occurrence
publishes one wheel per active combat phase, and an unselected Ship door
target, which is never entered, publishes none.

A native room field locked by `BlockedByRequirements`, such as the H Postboss
Pool on a fresh profile, is unusable natively and counts as absent. A present
Stygian Well or Pool of Purging is emitted with every slot of its initial
roll, which a decoder requires: all three Well slots, and as many Pool traits
as are eligible, up to three, a count the module checks against the live
eligible set. The native adapter realizes the object and installs each slot.
A Pool also emits the list it regenerates at its first opening when the
fountain use changed a listed boon, which the adapter installs in place of the
entry list.
Both list their rerolls in action order, slot by slot: the k-th native reroll
installs the k-th entry, and a Well slot bought earlier in the room is not
restocked and stays blank: a Well roll lists such slots as `boughtSlots`, so
its offers and bought slots are exactly the three slots, which a decoder
requires. Each purchase and sale names its roll.

A rerolled trait, Chaos or Pom level screen lists its earlier screens, oldest
first, beside its final one. The adapter installs the first when the screen
opens and the k-th later one on the k-th native reroll; the final screen
follows the last reroll and carries the pick. Earlier trait rows carry what a
final row shows (rarity, installed level, exchange) but nothing the pick
settles; a row raised by a Rarify click on its screen also carries its rolled
`baseRarity`, which the adapter installs so the player's click reaches the
published rarity. Chaos earlier screens pin only their curses.

A Preboss that spawns the Contract pedestal publishes it as its own Overview
item in either reward form, never as Shop inventory; the adapter installs it at
the native pedestal spawn. An `N_Combat*`, `N_MiniBoss*` or `N_Sub*` occurrence
publishes its hidden return door as the simulation settled it: the placeholder
room native `ChooseNextRoomData` must return for that door at the room's first
doors unlock, and the reward its store draw must yield (absent when the
placeholder draws nothing, with its god for a Boon draw).
The adapter identifies the door at runtime by name or
`ReturnToPreviousRoomName` and steers it through the ordinary Ephyra door path.

Door, cage and wheel rerolls are published per occurrence in action order,
each with a stable owner, its target (an exit door, a cage of a door into a
Fields room by its one-based `CageRewards` index, or one wheel offer) and the
reward its redraw must yield; Hub board presses are published with the Hub
across its stays. Every target still generates its published first draw. Each
native press draws the target's next planned reroll; a press the plan does not
make is a mismatch. Each room publishes the planned `NumRerolls` at its entry
once the plan spends any reroll: the module enters a planned room with that
pool, and a Practice start installs it. A spend past the pool blocks the plan,
so a published pool is never negative; the module's floor at zero is only a
guard.

Door destinations carry explicit `zagreusContractPresent` for both batch and
fixed navigation. This is the same canonical additional-exit presence published
in the destination Overview, copied for an earlier consumer rather than
independently inferred. Navigation applies the value after native room
initialization and before its incoming preview; the native contract spawn
later reads that same flag. The executor does not identify midshops or inspect
future Overview features to reconstruct the door's advertisement. The
additional exit and its binding remain destination-room-owned.

Fixed continuations, including Zagreus and Anomaly returns, reference the
destination occurrence rather than repeating its reward inline. Navigation
resolves that destination's published incoming reward for both realization and
exit proof; absence of an inline reward does not mean no reward. A room with
a required Boss drop publishes it in its Overview: the native consumable its
`ChosenRewardType` holds, the profile resource and the amount at its route
position. The module preserves the native drop rather than realizing it, and
the room's guide collects the same drop.

An occurrence's optional `suppressedNpcShopping` names only the native shopping
events that would invalidate a later planned Nemesis or Heracles encounter.
The engine derives this protection from reached encounter preparation and its
exact room-history window; execution assembly copies it without lookahead. At
a synchronized, bound occurrence the module suppresses the named
`CheckNemesisShoppingEvent` or `CheckHeraclesShoppingEvent` callback before its
history flags or shopping thread. Other callbacks, unbound rooms and
desynchronized execution remain native. Suppression is diagnostic, not a new
transaction or mismatch obligation.

The opening is realized where native creates it. Normally that is
`ChooseStartingRoom`. A brand-new game instead runs
`StartNewGame → StartNewRun(nil, { RoomName })`, which calls `CreateRoom`
directly; when that call is nested in `StartNewRun` and names the expected
opening, the `CreateRoom` contact synchronizes the run and prepares and
realizes the opening the same way, so native does not roll an unplanned
reward.

### Room guide

Each occurrence carries an ordered room guide, empty for unselected
occurrences, and the N Hub overview carries the Hub's own as `hub.guide` in
stay order: board rerolls, the fountain and each visit's door by its Hub slot.
A row is one action the player moves, never an automatic event, told as the
engine's action phrase, the same one the planner Timeline reads (see
[Engine Consumers](ENGINE_CONSUMERS.md#alternatives-and-hypotheticals)): a
stable key, a verb, a subject, named qualifiers and, where one exists, the
exact transaction owner it joins.

The verbs are a closed set the engine owns: collect, buy, rush, sell, talk to,
use, unlock, reroll, choose, go, goldify (the game's term for the Time Piece)
and transform (the Artificer only). Every door the player takes, a room's,
a Hub door or an Ephyra side door, is go; choose picks a Ship wheel offer.
There is no clear verb: every encounter a player interacts with presents an
NPC (Artemis, Athena behind the Gorgon Amulet, Icarus, Nemesis, Eris and the
Story NPCs), so it is talk to that NPC.
A subject is a stable typed key, never display text: a reward (a boon or Trial
naming its god), a required drop, a shop item, a trait, an NPC, an object (the
fountain, the Keepsake Rack, the Stygian Well, the Pool of Purging, or a
challenge switch by its kind) or a door (the room's door by index, a Hub door
by slot, an Ephyra side door by its side slot, or the Chaos or Contract
continuation; a Hub door also carries its combat room's number, an Ephyra side
door its `position`, the cell of a 3×3 grid it occupies in the room's map
(`topLeft`, `top`, `topRight`, `left`, `middle`, `right`, `bottomLeft`,
`bottom`, `bottomRight`) as the catalog declares it, and a room or Hub door
leading to a miniboss room, in any biome, marks it instead). A subject carries
its in-game identity and no display text or art: a boon, Trial or
Hermes reward names its god's reward type as `source`, and a door choice's
`rewards` and an action's `result` are subjects like any other. A chosen door
that shows no reward names what it shows instead as its `preview`: `story`,
a post-boss arrow (`arrowAhead`, `arrowUp`, `arrowDown`, also the default
arrow its room draws over every door's rewards), the Clockwork countdown by
goals left (`countdown0` to `countdown6`), and `chaosGate` or
`zagreusContract` for a Chaos gate or Contract door; a hidden or stand-in
door, an Enshrouded door with nothing drawn, or an Ephyra side door names
none. The plan carries no art: the module keeps its own
[icon catalog](#room-guide-art), keyed by these identities. The
qualifiers carry every other detail the planner
knows: the inventory slot, a Well or Pool roll, a switch's outcome, a made
pickup's origin, its place in the room (a cage, an optional reward, a wheel or
wheel offer, a door, a door's cage, a Hub slot), Boosted
quality, a Mystery Boon's hidden god, the Phial trait, the keepsake (each by
its key alone), an
action's result (a reroll's draw, the Artificer's or a Twist's result) and a
door choice's `rewards`. A goldify row names its subject like any other row;
it joins that pickup's `goldify` acquisition, which the module completes when
the Time Piece destroys the pickup.

A Trial shows its two entry pickups, each naming its own god, in the pair's
stored order where the Timeline places the one it takes; they share one
`choiceGroup`, which marks rows the player takes one of. The god the plan
leaves joins no transaction. The after-combat pickup is a row of its own,
naming the god that remains.

The Artificer is two rows, transform the original with its result and then
collect the result. A trait, Chaos or Pom level screen rerolled k times has k
reroll rows before the row that picks from it, joined to the same
transaction, naming the same subject, showing screens 2 to k + 1 as `roll` and
keyed `["rerollScreen", <its row's key>, <roll>]`. Anvil of Fates is bought in a shop and collected on the
floor, a Fields cage is unlocked by its reward, and the Contract pedestal is an
ordinary collect. A door, cage or wheel-offer reroll names the reward the
player sees before rerolling; a Well or Pool reroll names the object and the
roll it opens. A delivered Shrine pickup is an ordinary collect with the
delivery origin. Every room that takes a door ends its guide with that
choice, keyed `chooseExit` and told with go, when the door shows a reward or
preview art. Its
`rewards` are the subjects the door's preview draws: its room reward, a
Trial's two gods in their stored order, a forced drop or a Fields door's cages; none
where the preview shows a Story mark without a reward, an arrow, a Clockwork
countdown, or nothing in game. A door the game draws nothing on (Q_Intro's
single door, a hidden or stand-in door, an Enshrouded door with nothing drawn)
has no choice row, while one door showing a reward keeps its row; an Ephyra
side door draws no preview but keeps its row. A Hub
visit's door choice carries `rewards` the same way, and the visit's main room
ends its guide with one go row per side room it enters, in visit order,
whatever its side door shows.

Guide rows neither add transactions nor participate in Timeline dependencies,
obligations, or conformance. Shrine purchase and rush rows are informational,
each keyed by its generation; an authored rush publishes as its own row at its
own Timeline position, which may be later than its purchase. A purchase counts
as rushed, and a Well generation as bought, exactly when the walk performs that
row (a ranked, non-stale row), the same input the simulation settles them from.
The module hides each from the native Shrine options (`Purchased` marks a
purchase; a rush removes the option).

The wire publishes every qualifier and the module alone decides what its short
line renders, so the guide's wording changes without touching the wire. The
module presents the guide as read-only guidance; unavailable or desynchronized
room state hides it. There is no title or divider line, and each row reads as its verb followed by the icon of what it acts on; the icon
stands for the name, so a subject shows a name only when it has no icon
(`Use Fountain`). The module takes that name from the game's own display name
for the subject's identity (an NPC's under `NPC_<key>_01`, a room object's
under its game Id), and shows the identity key itself when the game has none. A reward variant's mark follows its icon, and a boosted
boon's icon reads `+`. An icon fits a box: its visible part is scaled
uniformly to the line height, or smaller so wide art fits the box's width.
Every row ends with a blank right margin, so no shifted icon frame crosses
the screen edge, where the game drops most of it; the footer ends
in the same margin, sharing the rows' right edge. A
door choice reads `Go`, then the door's identity, then the icon of each
reward its preview shows, in order; a door that shows no reward reads with its
preview art's icon instead. The identity is an Ephyra Hub combat door's room
number (`Go #N`) or `!` for a door leading to a miniboss room in any
biome; any other door with icons shows no name, so the Hub's Story door reads
`Go` with the Story art. A door with neither rewards nor preview art reads
by its name: `Door N`, an Ephyra side door by its place in the room, worded
by the module (`Go Top Left`), Chaos or Contract by name, and a Hub door by its room
number, `Miniboss` or its room's name. A Ship wheel offer reads `Choose`. A reroll row shows what the press rerolls away,
and a screen reroll row one rerolled screen of the pick it precedes. A Keepsake
Rack reads `Equip` with its keepsake, and a challenge switch reads as its
planned outcome's word with the switch. A transform shows its original. No
other qualifier is rendered. A row's whole text, its verb and whatever
follows it, is coloured by the verb's group with the game's inline text
formats; its icons and marks are not text: item verbs (collect, transform,
goldify) keep the line's colour, and commerce (buy, rush, sell), path (go, and
choose for a wheel offer), interact (talk to, use, equip, unlock and a
switch's outcome word) and reroll each take a colour of the game's palette. A
main room restored after a side room still shows the side
door choices it has yet to make. When the guide has no door choice row, a
footer in the path colour says where the player goes next: the Hub entrance
reads `Go to Hub`, and every return, from a side room to its main room or
from a Hub visit's room to the Hub, reads `Go back`. The route's navigation
product tells a first entry from a return; the module never infers it from
room names.

A row clears once the game's state shows its action done, read from the
outcome it leaves and never from the order of contacts: every row of a
choice group once the game records the Trial's god taken, whichever it is;
a row with a transaction owner when that transaction completes; a Shrine purchase or rush on
the Shrine's native progress; a door, cage, wheel-offer or Hub board reroll
when pressed; a Well or Pool reroll on the room's spent rerolls; a screen
reroll once its screen has been rerolled `roll - 1` times; the required
drop once collected; a cage or locked door once unlocked; a challenge switch
once used; Eris once talked to; the Hub fountain once used; and a side door
choice once the route enters that side room. A talk row for any other NPC
always joins a transaction.

Each row and the footer share one 24-character budget of visible text. The module
words room names
without separators or zero padding. A name that still exceeds the budget is cut
with `…` only as a safety net; the module suite fails if any fixture needs it.
More than six visible rows show five and a final `+N more` row.

#### Room guide art

The module owns the guide's art; the plan names identities only. Its art map
says which texture of the always-loaded GUI package draws each identity, by
family: a reward type (a boon, Trial or Hermes reward by its god's reward
type; a Big or Triple variant by its base item's art), a required drop, a
Stygian Well item, a trait, an NPC (the keepsake portraits), a keepsake, a
room object or challenge switch kind (the Cauldron icons), and a door's
preview. An identity listed without art, such as the fountain or the Trial
carrier, is shown by its name, as is one the map does not list. The map also
gives the mark after a variant that shares its base item's art: `x2` Big, `x3`
Triple, `+` Gleaming Stars, `-` Faint Stars and every Small, Tiny or Minor
variant; the plan's `boosted` quality reads `+` too. A generated size table
gives each texture's visible box and the frame padding beside it, in the
pixels the game draws, measured from the GUI package's art at a solid-art
alpha threshold. The module names each texture on the game's `Icons` table
when the guide attaches. Calibrating art is a module-only change.

Planned-choice markers on a Well, Hermes Shrine or Purging Pool screen mark
only its next planned purchase, rush or sale in authored order, since a room's
first purchase can trigger a Travel Deal refill.

## Execution Ownership

### Prefer the published answer

The executor reuses the planner's completed decision work in this order:

1. **Insert the published result directly** at a supported native boundary
   when it accepts the answer cleanly: trait offers, inventory, room choices,
   targets, and resolved operands. Do not reconstruct those results through
   many RNG hooks merely to imitate the native generation path.
2. **Steer the specific native random decision** when direct insertion is not
   a clean fit. Identify the action and its exact decision, then select the
   published candidate or yes/no result while preserving native application.
3. **Recreate native behavior only as a justified last resort.** A native
   clock, eligibility calculation, payment, consumption, or effect loop must
   not be implemented again merely because the planner simulates it.

Deciding an outcome is distinct from applying it. Copying an already-resolved
trait screen is direct result insertion, not recreation of acquisition. The
native game still owns player selection and application of that selection.
Likewise, exact room-content realization may use a native generation input;
this does not authorize manufacturing unrelated gameplay preconditions.
Condition overrides must state which native branch they affect and why a
published-result input or a specific RNG contact cannot suffice. A native
eligibility function name alone neither justifies nor condemns the adapter.

Scope/binding and checkpoint coordination support these interventions; they
are not competing ways to implement the gameplay effect. For every scope
retained across a thread, yield, or deferred callback, identify the information
unavailable at a single intervention point, the exact consumer, and its
retirement boundary. Prefer fewer lifetime assumptions, not fewer hooks at the
cost of recreating native logic. Native threaded dispatch alone does not
justify a thread-spanning executor scope.

### Encounters

Encounter customization travels inside the matching `overview.encounterPhases`
record, although it is authored on the application's Timeline. Adapters consume
the existing native encounter binding and resolved operands; they do not search
for a matching Boss elsewhere in the room. Omitted decisions remain native.
Explicit decisions steer reached behavior without adding required attacks,
transactions or conformance facts, and every encounter steering outcome below
is diagnostic-only. The
[hook map](../audits/game-execution-contacts/FEATURE_HOOK_MAP.md#encounter-customization)
owns the contacts, the
[Boss decisions](../audits/game-execution-contacts/NPCS_ENCOUNTERS_AND_AUTOMATICS.md#boss-decisions)
audit the native domains and agreed progression overrides, and the
[encounter identity audit](../audits/game-execution-contacts/NPCS_ENCOUNTERS_AND_AUTOMATICS.md#native-encounter-and-phase-identity)
the native selection, introduction and lifecycle-policy facts.

- **Identity.** Encounter selection checks a forced variant through native
  eligibility. An enemy introduction, never in a room's `LegalEncounters`, is
  admitted through native's own replacement gate instead; the planner proves
  the trigger enemy admissible when authoring and the executor does not
  re-prove it. Rejection or a native check error delegates selection to the
  game with a diagnostic and without the rejected variant's customization. A
  native encounter whose name differs from its published phase (an
  introduction, or native fallback after a rejected force) binds to that phase
  only when an executor-owned comparator finds the same lifecycle policy in
  the same room and phase role: encounter depth, end and start effects,
  spawn-dependent uses, Fig Leaf and Gorgon policy, skip propagation,
  classified start contacts and envelope termination, with multiple-encounter
  assembly's later-phase overrides applied. Selection and room-entry proof use
  that comparator; a compatible substitution logs one diagnostic and never
  installs the published customization, and anything else keeps the encounter
  mismatch, naming the differing facts. Unmodeled carriers remain exact; a
  different native choice for an already carried phase is left unclaimed.
- **Arachne.** A cocoon count and reward point are independent optional
  decisions. A selected count reaches native setup as equal count bounds while
  native still draws; the reward point is a native anchor, checked against the
  actual point pool and live occupancy, placed as the first native cocoon and
  selected at the reward draw. The interception is scoped to the bound setup
  and cleaned up on return or error. An unavailable point or out-of-bounds
  count declines independently; a missing placed target falls back to native
  reward selection.
- **Olympus Aetos.** An extent containing Olympus carries one `olympusAetos`
  directive, `none` or an exact selected occurrence, phase and wave target,
  copied from reached encounter history; other extents omit it, so a published
  Olympus plan either targets Aetos or explicitly suppresses it. The executor
  neither scans future rooms nor reconstructs planner eligibility. `none`
  suppresses the native wave event. A target suppresses it before the requested
  wave and then removes only its chance roll, leaving native requirements,
  Outdoor checks, spawning, cooldown and caps. The room's spawn flag confirms
  success; a missing wave, live ineligibility or a missed target logs once and
  releases later encounters to native, never relocating to another wave.
  Native one-wave GeneratedP is a valid best-effort fallback, including when
  composition admission itself fell back. Runtime uncertainty never enters
  planner findings. The scope is session-local and retires on biome departure,
  lost binding or reset.
- **Generated composition** is native or fully owned. The export contains every
  wave's enemy identities, source provenance and counts, including fixed and
  template seeds and an introduction's declared fixed first waves, plus Fangs
  and Menace outcomes, an optional variable base roll and a required
  `expectedBudget`, the engine's exact final budget, which neither compiler nor
  runtime recomputes. The exact phase scopes synchronous native preparation,
  with a stamped destination handoff for reward-owned Devotion. A supplied base
  roll is validated against the effective native range before native consumes
  it. After native computes the final difficulty rating and before wave
  construction, the executor makes one whole-encounter decision: budget
  (float-tolerant), wave count within native bounds, role-correct composition
  eligibility in selection order, Fangs and Menace compatibility, and native
  introduction substitution. Declared pre-existing waves must match by name and
  count and are treated as installed, and any other pre-existing wave declines;
  only the generated suffix is filled.
  Acceptance configures the wave count and suppresses native highlight
  generation; native fill contacts mount the roster and counts, and later
  hooks apply Fangs and Menace from that decision. Decline records expected and
  observed evidence and leaves native generation running, keeping a valid
  supplied base roll.
- **Native-roll exclusions.** An uncustomized or declined generated phase rolls
  natively with its optional `excludedEnemies` (owned by the
  [introduction model](ENCOUNTER_PREPARATION.md#enemy-introductions)) added to
  the per-encounter generation copy's blacklist, so nothing is restored and
  run-wide state keeps only native additions.
- **Infinite rosters** own only the ordered `FillEnemyTypes` draws of an
  `InfiniteSpawns` encounter, with no budget, wave or count admission. At the
  same generation-scoped `CalculateActiveEnemyCap` contact, before mutation,
  the executor requires one native wave, an empty manual template and the
  effective type bounds and pool, and checks each type through live
  `IsEnemyEligible` against a wave holding the earlier types, which applies
  blacklists, draw-order exclusions and the elite limit as native does.
  Acceptance installs the ordered generated entries with native draw side
  effects and no total count, and native `FillEnemyCounts` marks them
  infinite; Fangs and Menace stay native. Decline, realization failure and
  diagnostics follow the finite contract.

Planner evaluation and decoding own the facts admission trusts (highlight
placement, Fangs roster membership and elite eligibility, source counts,
rounding, count limits and Menace count bounds); the game keeps
active-enemy caps, spawn pacing, groups, retries and perk application. There is
no rollback, second generator, runtime budget arithmetic or mid-combat
re-generation. Native errors propagate; a missing admission or fill contact,
or a native error after acceptance, is a realization failure, never clean
native fallback.

### Dispositions and transactions

Commands fall into three execution dispositions:

| Disposition | Examples                                                                | Contract                                                                  |
| ----------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Realize     | room/door generation, reward identity, selected trait offer, Chaos pair | Apply only through a verified fixed adapter                               |
| Observe     | entering a room, choosing an exit, or completing a required interaction | Compare only explicit structural facts and obligated transactions         |
| Verify      | Named changed traits, charges, clocks, and retained effects             | Compare only published room-exit conformance facts; never steer with them |

Some timeline steps combine these responsibilities. An acquisition adapter
claims a ready owner and inserts or steers its published outcome, but completing
that steering handle is not proof that the player chose or retained the
authored result. The plan remains conditional on player cooperation;
enforcement does not erase player agency.

Exact source correlation precedes readiness. A materialized native action must
bind to its published owner rather than to another transaction with a similar
god, reward, or item payload. If the player consumes that exact action before
its published prerequisites complete, the runtime records the generic
`transaction-prerequisite` mismatch and becomes passive while still invoking
the native action. An unbound carrier claimed at its accepted contact follows
the same rule: with no ready compatible owner, a compatible owner still
awaiting prerequisites is that mismatch rather than an unsteered native action.
This protects DAG order without turning transaction completion into semantic
result verification.

Mystery boxes are the one interchangeable carrier: native unwrap builds the
same loot for every box and the module forces the god. A bound box keeps only
its native binding to its own transaction (purchase, pickup, delivery, refill).
Its hidden god acquisition goes to the first pooled transaction in plan order:
box and hidden-god roles both `normal`, own box bound in this room, not yet
begun or complete, and whose prerequisites are complete. Each transaction
completes when its god is picked, from whichever box served it. With no ready
pooled member the box keeps its own owner, so a true misorder still records
`transaction-prerequisite`; when that owner is already begun or complete, the
next unbegun pooled member takes the box and records the same mismatch.
Conversion dispositions and unbound boxes keep their existing paths. Only the
native "From the Contract" voice line can follow the physical box rather than
the planned god.

### Trait screen dependencies

Trait screen dependencies keep only the order a misorder could not detect at a
screen (role-settled acquisitions, NPC and Gorgon trait offers, Pom level
screens):

- **Chain.** Each screen follows the latest earlier screen in its room from the
  same giver. Screens from different givers are not ordered against each other;
  the screen checks below catch a misorder that changes a screen. Chaos clocks,
  Concave Stone residuals, direct grants, resource grants, Experimental Hammer
  expiry, room decay and Echo Gold consumption never anchor the chain.
- **Fences.** A Keepsake Rack change, and a Fountain use whose Aromatic Phial
  upgrades a trait, follow the latest screen ranked before them in the room, and
  the earliest screen ranked after them follows the fence, unless published
  edges already imply it. A plain Fountain only heals and is no fence. Pool
  sales, Eris and Shrine purchases change trait outcomes but have no
  transaction, so their order against a screen is unenforced. A Well opens only
  once exits unlock, after every exit-blocking loot, so its purchases are not
  fences.
- **Native order.** An after-combat reward spawns before its encounter's end
  effects, which re-roll spawned loot, so its edge to Steady Growth or the
  Transcendent Embryo is not published; nor is a Trial's remaining god after the
  entry pickup that starts its trial.
- **Classification.** A published edge joins two transactions of the room. An
  endpoint without one is a room action the game performs or skips natively, an
  untransacted fence, the unranked Travel Deal refill Well purchase, or an owner
  in another room, on the Hub board or at the route or biome start; any other
  endpoint is an `executionCoverageMissing` compile error.
- **Screen checks.** Each published trait screen (traits, Gold fallback, a Pom
  level screen and Echo's last-run menu) carries an `expectation` of the
  order-sensitive state it reads, each field present only where the screen
  reads it:
  - god screens: remaining Sacrificial Hymn and Yarn uses when it opens, and
    whether closing it spends Hymn, Yarn or an Ordinary curse use;
  - Pom level screens: remaining Yarn uses when it opens and whether closing
    it spends Yarn, which only a Big or Triple Pom does;
  - Concave Stone uses and whether this giver can proc them;
  - the rarify uses its menu reads;
  - Echo's last-run menu: whether Proper Upbringing's floor is active.

  When the screen opens, after the native roll and before rows are forced, the
  module compares live uses with the published ones and each spend with the
  loot's native close condition: `UseSwapTrait` with Hymn held, `RarityBoosted`
  without `ForceCommonWithoutCurse` with Yarn held, and `ForceCommon` without
  `ForceCommonWithoutCurse` with the Ordinary curse held (loot flags only ever
  turn on). It compares an exchange row's level and a Pom's level count with
  native, and checks every row through native helpers: `IsTraitEligible` and
  `IsGameStateEligible` without `ChanceToPlay`, `HasTraitRequirements`,
  `HeroHasTrait`, `HeroSlotFilled`, `GetUpgradedRarity`, and the Spell and Echo
  last-run filters. The first difference is a `trait-screen-*` mismatch at that
  screen and the screen stays native; a native error is a `native-api` fault.

Beyond these screen checks, the executor trusts planner eligibility and does not
apply a second offer-legality policy before forcing rows.

### Hex

A selected Spell Drop's `hexTree`, and Aspect of Selene's
`startingLoadout.startingHex`, carry the layout and `nodes`: the authored talent
on every non-Olympian node, keyed `depth:slot`, plus the God Sent pair when the
planner models it. The executor forces the layout, lets native
`CreateTalentTree` make every draw, then writes each published node's talent
over the native result with its kind's rarity (Keystone Rare, Legendary Epic,
repeatable Common); the God Sent nodes stay native. A node the native tree lacks
or does not publish is a diagnostic. `pathOfStars` keeps the God Sent pair,
closure, the point counts and whether the God Sent Olympian talent is invested,
Task Force's prerequisite. Node identity is binding through `hexNodes`: every
realised non-Olympian talent and the set of invested nodes. Each Path screen
role carries `plannedHexNodeKeys`; the executor marks those nodes on the native
talent screen, and room exit proves the investment.

## Conformance

Native hooks and conformance checkpoints are deliberately different concepts.
Encounter start/end, cleanup, screen construction, and similar callbacks may
schedule a realization or identify the lifecycle window in which a semantic
transaction occurs. Their exact callback names, duplicate contacts, and
representation-only ordering are not independent conformance requirements. The
planner models encounter completion unlocking rewards; the executor relies on
native pickup availability rather than reproducing that gate. Acquisition
discovery does not require the authored encounter window to be active. Exact
source bindings and acquisition DAG prerequisites still apply, and nested
outcomes remain attached to their producer. A pickup can occur earlier or later
than its authored placement when those dependencies permit it. Automatic effects
remain bound to their exact, transient encounter callback contact. Resulting
acquisition state is checked at room exit, not by asserting that player input
happened inside the spawning callback. Read-only encounter and composition
admission probes may reject an override with a diagnostic when eligibility
cannot be established; this does not swallow errors from actual native
generation, spawning or effect application.

The runtime may use several native calls to build one product. Conformance is
decided against the completed semantic product rather than by requiring each
construction callback to mirror an execution-plan row.

Layout steering publishes planned versus observed room entry and flip, object
anchors, Fields cage rewards/points, optional rewards/points and Nemesis
placement as diagnostics. Positional differences do not themselves invalidate
the remaining simulation and are not mismatches. Record original reward inputs and actual spawned
objects without reconstructing native substitutions such as Forfeit. Existing
room-exit conformance remains responsible for the modeled resulting state.

The conformance surface is bounded to:

| Checkpoint                    | Compared product                                                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Room entered                  | occurrence/room identity, published Overview content, the planned reroll pool, and any obligation due at `roomEntered`                                                                    |
| Semantic Timeline transaction | the exact published transaction bound to the native action when it is an explicit obligation; acquisition handles instead express steering and local DAG readiness                        |
| Trial pick                    | the god the game records as taken on entry is the published `takenGod`                                                                                                                    |
| Exits ready                   | complete exit count, physical types, target room identities, reward identities, and obligations due at outgoing generation                                                                |
| Room exit                     | obligations due at `exitUsable` and `roomExit`, the full tracked trait set, and the planner-published named conformance facts that changed in this occurrence, Hex node identity included |
| Hub departure                 | the full tracked trait set published in `hub.departures` for that completed-visit count, on every departure                                                                               |
| Reroll press                  | the press is a planned one for its target; a reroll beyond the published ones, of a door, wheel, cage or screen, is a mismatch                                                            |

A door batch publishes the store its shared roll must yield, and a fixed door
does too where its source room rolls one, as a G, O, P or Q boss door does; a
pinned, count-excluded or Postboss door publishes none. The module writes that
store as the source room's own roll before native door assignment reads it,
and the exit proves the roll still holds it.

The published `exitUsable` deadline is checked at actual room closure, before
the timeline is discarded. It does not require a separate door-use callback:
native `AttemptUseDoor` rejects locked attempts and reaches `LeaveRoom` for
departure. A failed obligation check stops realization, never native traversal.

Numeric state comparisons allow only absolute floating-point roundoff of `1e-9`,
shared by room-exit conformance and starting Fear checks. They do not round
published values or native steering operands. Types, keys, identities, booleans,
and collection structure remain exact; non-finite values fail. A one-unit
counter difference or a meaningful fractional difference still desynchronizes.
Diagnostic logs retain double-precision numeric detail.

Well conformance compares aggregate remaining uses across independent Yarn,
Ixion, and Extended Shop trait instances, the single accumulated Hymn `Uses`
counter, and the individual Discount and Empty Slot durations that gate later
Well offers. Other timed Well traits, the purchase ledger and Well consumables
are planner Run State only. This applies at room exit: forced downstream offers
and Chaos gates cannot independently prove that a temporary effect was consumed.
These are checkpoint balances, not per-consumption provenance checks.

Every acquisition role names its disposition: `normal` takes the pickup,
`artificer` transforms it and `goldify` destroys it with the Time Piece. A
reward destroyed by Time Piece keeps its generation and placement products and
publishes its acquisition transaction where taking it would be, with the same
owner, window and dependencies, its role `goldify`. This applies equally to
incoming rewards, Hub and side-room rewards, Fields cages, Ship wheels and an
Artificer's replacement, which is always its own produced acquisition after its
source. A wheel still publishes its selection, and its acquisition matches that
selection and depends on it. Keepsake charge conformance covers Time Piece
without a destruction hook.

Selected acquisition transactions remain on the wire with their exact roles,
payloads, and meaningful local dependencies, but they are not checkpoint
obligations. Their completion means that the native action reached its declared
terminal and may release a local dependent; it does not attest that steering or
the resulting state matched. A missing or different player acquisition does
not become an adapter-local semantic comparison: durable modeled results are
checked only by the sparse named room-exit conformance facts selected by the
planner. Max health, Magick and lasting armor are modeled for Run State but not
conformance-checked; other health, Magick, Gold, armor, healing, and
meta-progression results are simulation-neutral. None has a blocking
completion proof. Arachne's eight dresses and Icarus's Protective/Volatile
Coating remain in planner history but are excluded from trait presence and
absence checks at room exit: native armor depletion can remove them, and their
survival is not a prerequisite for modeled outcomes. This is not a blanket
exclusion of armor-related boons, keepsakes, or other NPC traits.

### Run State frames

Complete Run State snapshots are published at the room-entered and
before-room-exit checkpoints. Besides counters, ranged reward-bag counts and
retained effects (an absent `biomeEncounterDepth` counter is native
`BiomeEncounterDepth` unset; `fieldsMaxDoorsRolled`, the run's native max-door
counter, is present inside a Fields biome), each frame carries every hero fact a check reads,
exactly: the traits; every held keepsake with its rank, slot and charge counters
(not the Bell, Fang or Sash values); the aspect rarity and familiar stack
multiplier; each active Arcana card with rarity, origin and whether Barren
holds it unequipped; the vows, Forfeit, the Denial ban list and Artificer
charges; Chaos curses and blessings with their values and clocks; the Hex tree
and invested nodes; and each reward store's contents at the reached state, an
untouched store at its initial counts. A difference in a frame
never blocks execution by itself. The planner separately publishes the sparse
named facts that changed during the room; besides trait inventory, elements,
Steady Growth, Chaos, keepsake effects, reward priorities, Path of Stars,
Forfeit and the Well, they are `keepsakes` (held keepsakes by rank and slot),
`equipment`, `arcana` (cards, Barren holding, Artificer charges), `vows` (ranks,
disabled vows, Denial bans), `chaosValues` and `hexNodes`. A room whose doors
roll a Fields cage count also publishes `fieldsMaxDoorsRolled` at its exit,
changed or not, so a roll that missed or diverged from the plan stops it in
that room. Every exit also publishes `rewardStoreTally` and `runHistory`. The
frame's store tally is what native `CalcMetaProgressRatio` counts through the
checkpoint, every counted room and those on MetaProgress, a room's own count
joining at its exit; the module counts the live room history and the room
being left with the game's own `CalcRoomRewardStores`, so a store the plan did
not roll stops the plan at the exit of the room it was rolled for, even where
no store's contents changed. The frame's run history is `LootTypeHistory`, `UseRecord` and
`BiomeUseRecord` at exactly the keys the catalog's requirements read, an unused
key at zero; the fact compares them and the encounter depths with the live run.
A Practice start, whose stub room history counts nothing, and a snap, which
cannot rewrite the history, compare the tally counted from that exit on; snap
writes the run records and depths. The trait set is
checked at every exit with a `beforeRoomExit` frame, whether or not its
`traitInventory` fact is published: the live tracked traits (the engine's
modeled traits less those removed in combat) must be exactly the frame's
tracked rows, none extra or missing, each with the frame's published rarity,
level and Hammer rank, so an unplanned boon stops the plan in the room it was
taken. Traits outside that set (Arcana, Chaos, keepsakes, aspects, Hex, Well
and essence traits) are judged by their own families. Reward stores are
not a sparse fact: the plan publishes `rewardStoreComparison` once, each
native store with the reward types both sides count alike (a type the store
also declares for another route is left out, since native keeps such entries
from every fill and no draw takes them, and Secrets, which every offered Chaos
gate draws, is never compared), and every room exit compares those stores
with its own `beforeRoomExit` frame, so an unplanned draw stops the plan in
the room it was made. The module sums the frame's counts by type over the
native store declaration and counts the live entries the same way; a store
the frame leaves out, differing by planned branch, is not compared, and
neither is any store at a room with terminal doors, whose own door draws are
not simulated. A Practice start
checks every family against its start room's `roomEntered` frame, the trait
set by the same full-set rule. Only a
mismatch in one of those named conformance facts, a required Timeline
obligation, or another explicit structural/transaction comparison stops further
planner enforcement. The native contact still completes and the executor never
chooses a substitute room, reward, or action.

## Supported Fixed-Route Surface

The supported fixed-route surface covers ordinary rooms and rewards, supported
encounters and selected trait offers, fixed Preboss/Boss/Postboss continuation,
World Shops, Stygian Wells, Purging Pools, Keepsake Racks, fountains, resources,
and their supported acquisition dispositions. It also covers the following
special topology and interaction owners:

- Narcissus, Artemis, and supported Nemesis random-event resolutions;
- Anomaly replacement and its authored return;
- Zagreus Contract as a distinct additional exit, and its Preboss pedestal in
  either reward form;
- door, Fields cage, ship-wheel and Hub board rerolls, screen rerolls of
  trait, Chaos and Pom screens, Well and Pool rolls, and the reroll pool;
- Ephyra hidden return doors;
- natural and Ixion-generated Chaos gates;
- H Fields cage placement and cage rewards;
- N Hub doors, rewards, side-room presence, and side-room rewards;
- O ShipCombat phase count, wheel cohorts, wheel rewards, and selected pickups;
- P's native ordered PreCombat/Combat envelope and Heracles suffix termination;
- Q's ordinary depth-eligible rooms, World Shop, fixed Boss link, and terminal
  topology;
- three authored distinct Chaos curse options, the selected curse/blessing
  pair, acquisition, and the selected Chaos map's declaration-sized visible
  return batch to G.

Dream routes add the itinerary contacts in
[Biome Execution Navigation](BIOME_EXECUTION_NAVIGATION.md#dream-navigation).

The N Hub overview publishes its required room-visit count and its one
required fountain use as `hub.fountain`: a `fountainUse` interaction owned by
the Hub fountain address, the number of completed room visits and Hub returns
preceding it, and any Aromatic Phial target. It is a Hub-owned interaction,
not a next-room Timeline transaction.

Each Hub interval, from Hub entry or a visit's return to the departure into the
next visit or the final handoff, is its own conformance window. Room-exit facts
cannot observe it because they compare one occurrence's own entry and exit.
`hub.departures` publishes one frame for each completed-visit count, from zero
through the required visit count, including the final handoff. Each frame has
`facts: [{ kind: 'traitInventory' }]` and the expected `traits.equipped` rows,
in the Run State frame's shape, and may carry the complete `beforeRoomExit` Run
State frame of that departure, which
[snap mode](RUN_START_INSTALLATION.md#snap-mode) corrects against. The executor
compares the full tracked trait set on every Hub departure, independently of
whether a fountain use or trait change was planned in that interval. An early
Phial upgrade therefore fails at the immediate departure even if it matches the
upgrade planned for later. Fountain use and timing remain diagnostic: only a
resulting inventory discrepancy fails conformance.

For Chaos, the selected blessing is reserved for the selected curse before the
native screen is constructed. The other two blessings remain distinct
native-generated peers. Their omission from the engine document is deliberate:
they are neither acquired nor consumed by later planner semantics.

Ixion and natural generation are not different kinds of Chaos room. The origin
records only whether Ixion inserted the gate so removing that purchase can
remove its generated topology. A visible Chaos gate consumes one pending Ixion
regardless of how the gate originated.

A Chaos entry in `overview.additional` publishes `spawnPointIndex`, a positive
one-based index into numerically sorted native SecretPoint IDs. The scoped SecretDoor spawn adapter substitutes
only its destination, preserving native gate creation, destination-room choice,
health cost and Ixion consumption. An unavailable point produces a diagnostic
and leaves the native destination unchanged, not a placement-only mismatch.

An observed challenge switch publishes `overview.challengeSwitch`: its
variant, the encounter native generates for it at entry, the authored
composition in the room-phase generated shape (absent decisions stay native)
and an Elite switch's pinned elite with its forced attribute prefix. The room
guide carries an informational row using the switch, with the press's outcome
as a qualifier, never a transaction; the claim pickups publish as ordinary
acquisitions. The executor steers only the switch's existence, its encounter
and its reward; everything else is proved by resulting state at the room's
exit. The module reads the room's creation-time chance flag as planned, so a
switch spawns only where one is published, and steers the variant and
encounter draws, the composition through the generated-encounter contacts, and
an Elite switch's one generated type and its press's attribute draws. Room
entry proves the switch's presence, variant and encounter. Room exit proves
how its fight ended from native state, never from contact order: unused, left
(started and still running), or cleared and claimed, unhit or with a hit for a
Perfect Clear; and the claim's bonus Nectar dropped exactly when the plan
claims it. A different ending is a mismatch.

An Oceanus room observed with locked doors publishes `overview.lockedExits`:
each locked door in exit order and, for a door the plan presses, the fight its
press generates with the authored composition in the same generated shape. The
room guide carries an informational row unlocking each pressed door, never a
transaction. In a planned room the module decides the lock roll: the room's
lock flag is set exactly when a door is published locked, and each door's lock
chance is certain for a published door and none for every other, so no
unplanned door locks and the plan's taken door is open unless the plan locks
and presses it. A press of a published door generates its fight through the
generated-encounter contacts; a press of any other door stays native and is
reported. Room entry records the lock fights completed so far and room exit
proves, from native state, that the room completed exactly as many as the plan
presses; a switch room or a room with locked doors also compares its encounter
depth with its exit frame when it snaps.

Eris is the same kind of boundary. Her talk is a guide row, not a transaction,
and the planner's observation that she spawned is not on the wire; the executor
never steers her spawn. Her gift is an ordinary direct pickup. Her curse is
proved at the intro room's exit in both directions, before any later bag that
her gift's Ashes would change is trusted. Where she is planned, the curse is in
the room's `traitInventory` frames, so its absence is a mismatch. At a route
Eris host whose curse is not held at exit, the `traitInventory` fact carries
`absentTraitKeys: ["ErisCurseTrait"]`, added to the fact when the room has no
other trait change; a listed key in the tracked set is already proved absent
by the exit's full trait set, and any other listed key is proved absent
directly, so an unplanned curse is a mismatch. A route already cursed at
that room asserts nothing, and mature routes, which host no Eris, publish no
`absentTraitKeys`.

A Pool of Purging sale illustrates the boundary. The authored sale does not
become an execution Timeline transaction: Overview constrains the visible Pool
inventory and the room exit's trait set check proves the expected trait
removal. The executor neither reimplements the sale nor requires its individual
button callback to complete an action handle.

Shop, Well, and Shrine inventory is likewise Overview content. Ordinary
payment, affordability, and purchase-counter behavior remain native and do not
publish execution transactions. A purchased row instead publishes its acquired
result, which the ordinary source-independent acquisition, transformation, or
item-effect adapter settles. Each Shrine item, initial or Travel Deal
replacement, carries the delay rolled with it whether bought or not, and the
module installs that delay on the native item; a purchase on the item carries
only its rush. Travel Deal is the sole dynamic inventory
exception: the wire names its exact refill realization and payload. World
Shop's dedicated refill callback can report an unexpected refill
diagnostically; Well and Shrine use generic native contacts and pass through
when no refill was published.

World Shop Overview rows are the emitted items in native order: a row's index
is its compact `StoreOptions` position and its `profileSlotIndex` names the
declared slot it realizes. A validly empty slot publishes no row, so later
items shift left; the executor maps rows onto native `GroupsOf` slots by that
index, omits a group with no rows, and never regenerates inventory itself. The
Travel Deal replacement's `slotIndex` is the same compact position.

## Mismatch Classification

Runtime contacts have five distinct outcomes. Adapters must not promote a
weaker outcome into a mismatch merely because they can observe it.

| Outcome             | Meaning                                                                                             | Runtime disposition                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Admission rejection | A selected slot is absent, malformed, incompatible, or not a complete execution plan.               | Do not create a synchronized session; report the admission error.                                            |
| Executor fault      | A required host function is missing or throws, or a decoded-plan/session invariant fails.           | Restore temporary forcing scope, report or propagate the fault, and do not describe it as player divergence. |
| Incidental contact  | Native code reaches a supported hook but no compatible published owner claims it.                   | Pass through unchanged without completing a transaction or desynchronizing.                                  |
| Diagnostic          | A bounded actuator could not install or apply its intended steering.                                | Record bounded evidence, log it once, and continue native behavior without changing synchronization.         |
| Execution mismatch  | A standard checkpoint or premature exact-owner action proves the remaining simulated prefix unsafe. | Preserve the first mismatch, stop later realization, and let the native game continue.                       |

Each admitted session logs its slot, plan identity, schema pair, catalog and
module version once. The first execution mismatch reports the plan/catalog
fingerprints, semantic owner, checkpoint, expected value, observed value, and
bounded event context. The executor then becomes passive: the game continues
natively, still invoking the native operation, and no hooked game function
returns early or blocks player input, room creation or traversal merely
because the session desynchronized. An ordinary steering failure remains
diagnostic until a checkpoint or premature exact-owner action proves
divergence.

- A `playerDivergence` means the player performed a different observable action
  from the published trace.
- A `conformanceDiscrepancy` means the player followed the trace but the live
  game did not match a realized or verified fact.

A non-player discrepancy is evidence that the planner under-models the game or
that a native adapter is wrong. It must be adjudicated against game data and
corrected at the planner-engine or adapter authority, never hidden by fallback
planning. A compiler correction is appropriate only when its lossless
translation omitted or misencoded an already-explicit engine fact.

Representative boundaries keep this policy concrete:

- A trait, Pom, or automatic-effect adapter completes when its native steering
  terminal returns. A local steering failure is diagnostic; the published
  room-exit trait, Arcana, keepsake, or retained-effect fact proves the durable
  outcome.
- Travel Deal binds one exact dynamic refill carrier, generation, and slot. An
  unrelated refill passes through. A refill at the wrong published slot is
  diagnostic and does not complete the declared refill; the outstanding
  obligation fails at its ordinary deadline if the exact terminal never
  occurs.
- Artificer completes only after the expected replacement is observed and the
  source is destroyed. A presentation callback or wrong replacement is useful
  diagnostic evidence, but it is not the declared terminal.
- A native encounter, pickup, purchase, or transformation with no compatible
  owner is incidental. Its existence is not itself a reason to stop a run.

Faults are executor defects: unknown Timeline handles, conflicting native
bindings, missing decoded owners, unsupported lifecycle checkpoints,
closed-session use, malformed post-admission payloads, and missing or throwing
required native functions, which are never converted into ineligibility, a
default value or a plan mismatch. Protected calls serve only as cleanup that
restores a temporary forcing scope before rethrowing the original error.

### Exit door

Wrong continuation is detected by the next room-entry identity check. The
exceptions are a door prepared for another published target or planned
additional exit of the room being left, and on Ephyra's board, any door but the
offered planned one. `LeaveRoom` reports these as an `exit-door` mismatch after
the cursor exits, so snap mode can redirect the transition. Outside the board,
only the door's destination changes and its cost and presentation stay native.
On the board, native `LeaveRoom` leaves through the planned door, including its
presentation.

## Transport

The transport is canonical data-only JSON with a strict decoder, exact schema
pair and catalog compatibility (see
[plan admission](GAME_MODULE_DISTRIBUTION.md#plan-admission)), bounded
collections, closed unions, and no silent coercion. It permits no dynamic
evaluation, executable expressions, arbitrary paths or commands, or class
reconstruction from untrusted names. Run State diagnostics remain complete in
the planner's semantic plan; on the wire, frame zero replaces every closed
top-level diagnostic section and later sequential frames replace only changed
sections. `artificer: null` is an explicit replacement that clears prior state.
Runtime identifier existence and checkpoint contact are conformance checks, not
permission to reproduce planner eligibility policy. Exact source binding and
published prerequisite readiness are execution coordination, not eligibility
inference.

### Content fingerprint

The compiler and execution decoders verify the expanded execution product with
the same FNV-1a 32-bit checksum, rendered as eight lowercase hexadecimal digits.
The fingerprint excludes itself; diagnostic transport deltas are expanded before
hashing. It detects inconsistent contents, not malicious tampering.

The canonical input is independent of JSON formatting and host locale:

- Null is `z`; booleans are `t` and `f`.
- A finite number is `n`, its 16 lowercase big-endian IEEE-754 binary64 hex
  digits, then `;`. Negative zero is normalized to positive zero. Non-finite
  values are rejected; fractional values are never rounded for hashing.
- A string is `s`, its UTF-8 bytes as lowercase hex, then `;`. Strings must
  contain Unicode scalar values; unpaired UTF-16 surrogates are rejected.
- Arrays concatenate their value tokens between `[` and `]` in array order.
- Objects concatenate key-string tokens and value tokens between `{` and `}`,
  sorted by the keys' UTF-8 byte sequence. There are no extra separators.

Canonicalization changes require a decoder change and republishing; decoders do
not try alternate fingerprints for older publications.
