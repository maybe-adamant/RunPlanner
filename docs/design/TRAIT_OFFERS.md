# Trait Offers

## Purpose

This document owns trait-bearing offers: the authored outcome a reward or
encounter role persists, the state an offer is assessed against, how a valid
selection settles, and the equipped-trait facts later offers read.

The [Reward Model](REWARD_MODEL.md) owns the rewards and acquisition roles that
carry these offers; [Encounter Preparation](ENCOUNTER_PREPARATION.md) owns the
encounters that declare them. [Candidate
evaluation](CANDIDATE_EVALUATION_MODEL.md#trait-offer-candidate-boundary) owns
picker queries. The trait audits under
[`docs/audits/`](../audits/README.md#traits)
own native pools, construction stages, rarity contributions and per-trait
effects.

## Authored outcome

Every reward- or encounter-owned trait role persists one closed
`AuthoredTraitOffer` at its exact `TraitOfferAddress`. A `traits` outcome owns a
one-to-three tuple of distinct options and a selected key that addresses a
materialized position. A `fallbackGold` outcome owns only its giver; it has no
selected key, rarity, target, Circe resolution, or Death Defiance condition.
Every upgrade-choice screen shows Fallback Gold when it has nothing to offer,
so every giver but Selene's Spell Drop (its own screen) and Chaos (whose
blessings never run out) may hold one: an Olympian or Hermes screen when its
staged generation can end empty, any other when none of the giver's traits is
offerable. Only Olympian and Hermes screens may show one or two rows. A Pom
screen with no boon to level is the same Gold screen, authored as no rows and
no pick; it levels nothing and pays the fallback gold. Defaults for every giver
remain complete three-option trait outcomes, and an upstream edit may retain a
context-invalid outcome for explicit repair. A rerolled
trait or Chaos outcome, like a Pom level resolution, also holds the screens
its rerolls replaced, oldest first, without a pick
([Ordinary initial-screen support](#ordinary-initial-screen-support)).

Providers resolve from declaration-owned acquisition roles, not room names or
presentation. Dormant, unpicked and unpurchased sources produce no reached
trait event.

Trait outcome discovery and updates belong to the authored engine boundary.
The engine derives typed semantic children from the complete offer or a
supported partial Echo draft, including missing required values. These
children are derived products, not a persisted payload container. Structural
completion, contextual support and settlement remain distinct: discovery does
not evaluate eligibility, and an unavailable candidate context does not erase
a retained child's repair identity. Updates reconstruct the complete owning
offer through the engine boundary.

### Spell Drop and Hex trees

`SpellDrop` uses the same `traits` shape at its `self` acquisition role:
exactly three distinct, rarityless options from Selene's ordered eight-spell
provider pool and one selected option. It is not a separate spell offer model.
Under Aspect of Selene, the loadout instead requires one complete
`loadout.aspectHexTree` for fixed Sky Fall. Its later concrete Spell Drop has
no trait-offer child—nullable, dormant, and retained children are all
unsupported—and settles the three-point Path screen.

Both trees share one planner-owned shape, `{ layoutKey, nodes }`: the layout
and the talent on every non-Olympian node, keyed `depth:slot` in layout order.
Choosing the spell or Aspect generates the layout's default tree, so a reached
offer always holds a complete tree. The codec checks each node on its own: every
authored node of the layout is present and holds a talent of its local domain
(its pool, drawable at its depth); the God Sent nodes are never authored.
Tree-wide policy—no repeated Rare or Epic talent, and repeatables forming the
refill-cycle draw sequence—is a finding naming its nodes, so a conflicting
tree stays representable. The `hexTree` address names the tree under its Spell
Drop offer or the route.

Edits are kind specific: a Rare or Epic node takes any talent of its pool,
while Common nodes change only by column. A column is one depth's Common
nodes, drawn together from the refill decks the columns before it leave, so
columns take precedence in draw order from left to right. A column is dealt
card by card into its slots in map order from the decks it reaches: every
deck it empties is dealt whole, only its last deck is a choice among distinct
talents, and each card offered keeps the column completable as a legal draw.
The order within a column is unobservable. A deal replaces only that column; later columns keep their
talents. Past a column no draw yields, later columns cannot be dealt. Changing
the layout regenerates its default tree; choosing the current layout keeps the
tree. Nothing reflows and nothing is repaired automatically: a repeat names
every node holding it, and a broken draw sequence names the nodes of the
smallest changes that restore it. The Spell Drop tree edits in its offer's draft; the
Aspect tree edits in its own draft, saved as one `ReplaceAspectHexTree` step.
The [Hex layout
audit](../audits/loadout-and-progression/HEX_TALENT_LAYOUT_GAME_DATA_AUDIT.md)
owns the native layouts and draw rules.

Each writable Path of Stars screen—a Path reward's role, or a Spell Drop that
Aspect of Selene routes to the tree—owns its invested nodes on the reward:
`hexActivationsByAcquisitionRole[role] = { selectedNodeKeys }`, a set of
`depth:slot` keys, like the Anvil result. The selection is the author's
choice: nothing fills it, and a reached screen without one is the required
input `hexActivationMissing`. The screen's count, invested set and God Sent
presence are simulation facts. A selection is kept as authored; a wrong count,
an absent, invested or unknown node, or a node no order can reach is a
`hexActivationUnavailable` finding on the role with the nodes in evidence. The screen's
candidate offers additions only while the selection is under its count; a
saved selection over a count an upstream edit shrank is kept with its finding
and can only shrink.

### Option-owned results

Some selected traits own one further frozen result on their option. A
semantic command replaces it while ordinary trait selection and Undo/Redo own
the complete outer option. Dormant sibling options may retain authored detail
for later editing, but only an option that is actually acquired exports its
carrier consequence to execution.

- **All Together.** One complete result keyed by its four declaration-owned
  sets; each value is one member of its pair or `null` for an exhausted pair. No
  direct-effect bag, provider-history choice or child offer is persisted.
- **Natural Selection.** One nonempty ordered `naturalSelectionTargets` sequence
  of one to eight known trait keys: the complete successful round-robin
  allocation, not eight independent Pom choices.
- **Bridal Glow.** The exact acquisition target; its selected-effect fallback
  may retain an already-Heroic target.
- **Aspect of Persephone.** Any option may retain an optional
  `persephoneLevelBonus`. While the Aspect is active, omission resolves as
  native roll zero and positive stored values encode native roll minus one; the
  engine supplies that mapping without changing the stored field or its domain.
  Omission is not a missing-authorship finding; only explicit malformed or
  out-of-range values receive the focused repair finding. The value stays intact
  through sibling edits, Calling Card rerarity and Concave Stone residual
  selection.
- **Worry Free.** Optional `maxHealthRoll` (also on an Echo Boon Boon Boon row):
  an offset above the acquired rarity's minimum roll, from 0 through the
  catalog's roll width. Omission is offset 0, and 0 is stored as omission. The
  offset is independent of rarity, so offered-rarity edits and Calling Card
  rarification keep it; the engine realizes the acquired rarity's minimum plus
  the offset.
- **Ransom.** Nothing: no removal set or level total.

Concave Stone's chosen residual option and Echo Boon Boon Boon's selected
nested option reuse these same option-owned results. An authored Stone proc
makes the residual option's children active alongside the primary option's
children, with their original option addresses. Their candidate state follows
primary acquisition; neither editing nor querying the residual changes the
primary selection.

Concave Stone requires an active authored choice only to proc. Omitted results
mean no proc, as do explicit `noProc` results; neither consumes its pending use.
A guaranteed proc with eligible residual rows still requires a selection. An
explicit proc with no available Stone remains invalid. Simulation publishes the
resolved no-proc disposition for an available Stone without rewriting the save.

Echo's nested acquisition is repaired atomically through its `echoLastRunBoon`
choice owner. Its internal settlement offer must not escape as an
independently authored finding destination. A blocked Natural Selection child
retains the pre-offer candidate capability for both prefix editing and the
owning offer's complete-draft assessment.

Steady Growth's random targets are [timed outcomes](#timed-outcomes) stored at
the rooms where the Steady Growth the offer gives lands.

### Encounter-owned offers

An Encounter Definition may declare one `traitOfferProducer`. The owning room
occurrence then persists its complete offer outcome sparsely at
`encounters.traitOffersByPhase[phaseKey][encounterKey]`, keyed by the native
definition rather than its authoring choice. Selecting that encounter installs
its declaration-owned default when no retained offer exists; selecting another
definition makes the prior offer dormant, and reselecting it restores the
retained value. Only the selected, active, entered definition publishes,
validates or acquires its offer, and it settles at its declared phase contact.

The exact encounter phase owns the offer's `TraitOfferAddress` with child role
`selection`. An option may retain an exact `targetTraitKey` only when its trait
declares a targeted acquisition. Dormant and unselected options may remain
incomplete or context-invalid; the selected targeted option must resolve to an
eligible equipped target before the offer can fold. Provider authorship stays
catalog-owned: ranked Artemis/Athena are not rarityless Icarus or Hammer
choices.

## Assessment and settlement

At the declared lifecycle point, the reward kernel applies the exact loot/use
projection. The reached state assesses the offer against its
[build in force](#build-in-force) and settles the selection against its
current state. Validation separates three products:

| Product                      | Question                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Individual option assessment | Does this identity and concrete rarity satisfy its declaration, the requirements of its build in force and exact replacement rules? |
| Complete-screen generation   | Can these distinct alternatives coexist as an initial screen through the provider's construction stages?                            |
| Selected acquisition         | Are the selected child results complete and legal, and what history transitions follow?                                             |

An invalid reached offer keeps its trace, semantic owner and repair capability;
it does not fold the selected trait. A valid offer folds only its selection and
any explicitly selected carrier effects. Valid Gold records the reached offer
but no trait acquisition. A Trial's taken god's offer precedes combat and the
remaining god's offer observes the resulting state afterward. Shop acquisitions settle
at their authored timeline positions.

Picker candidates use individual assessment. A row may be selectable while
the current complete screen has a generation finding. This is intentional:
the user can repair siblings and cardinality without a circular lock.

### Build in force

A trait-offer screen (god, Hermes, Pom, Hammer, Chaos, field NPC) shows the
options of its loot's last build: the build in force when the loot is opened.
The engine judges the authored screen against that build's domain and never
rolls. One rule computes the domain from three explicit inputs, each with one
owner:

- **Offer source facts** are set by the contact that creates the loot: its
  giver and exact loot class, an item rarity override, whether it ignores
  temporary rarity bonuses, suppressed stack boosts, a forbidden ordinary slot
  replacement, and the roles a countdown or flush Mystery Box builds at
  unwrap, whose god ignores the room's override. Gorgon's realized rarity and
  the Echo replay's nested screen stay their providers' own source facts.
- **Room offer facts** are a product of the room's materialization, read from
  the room the loot lies in at every build: the gift-boon block, the room's
  boon rarity override, the first-run loot table on the route its rule names,
  and whether the room's chosen reward is a Trial. Fields and ship rooms never
  carry the Trial fact; a ship wheel never draws a Trial, and the catalog
  rejects a reward-wheel room that declares two exits, the bound that fact
  rests on. A candidate probe of an unresolved door reward, Fields cage or
  optional reward, or wheel offer reads every room fact, as a resolved reward
  in the same room does.
- **The build in force** is the loot's pending record: which build made its
  options, the arguments only its spawn build reads, and its sticky marks.

| Build         | When                                                                                                           | Reads                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Spawn         | the producer creates the loot ([below](#spawn-contacts))                                                       | the state there and its spawn arguments |
| Close rebuild | a completed upgrade screen in the room, after that close's spends                                              | the state after the close, no arguments |
| Open rebuild  | the loot is opened after a reset with no close rebuild since                                                   | the open-time state, no arguments       |
| Built at open | a source no producer spawned: field NPC and Story screens, and a Mystery Box's god at unwrap; it has no record | the open-time state                     |

The only spawn argument is a Trial god's blocked Duo rarity, so a rebuild or
reset loses its present zero Duo chance; the room's Trial fact still bars
every Duo that inherits it. Marks persist across a loot's builds and only ever
turn on:

- **Ignored room override.** A countdown or flush Shrine delivery ignores its
  host room's override from its first rebuild, since the mark is set right
  after its spawn build; a rushed item never does. A countdown or flush
  Mystery Box passes the mark to the god it unwraps.
- **Forced Common.** Once any build of a loot was forced by Ordinary, every
  later build skips the ordinary replacement roll, even after Ordinary
  expires; Hymn's forced exchange is unaffected.
- **Spend marks.** Whether any build boosted rarity or found an exchange,
  which its close reads ([Close spends](#close-spends)).

The rule applies the [rarity order and fill
passes](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#rarity-order-and-fill-passes)
to these inputs and returns the screen's domain and that build's marks. The
build in force supplies identity eligibility, base rarity from held rarity
sources, replacement support and whether Hymn seeded a swap. The open-time
state supplies Rejected, Denial, Calling Card, level and keepsake
calculations, targeted acquisition, the charges held at the close and the
history append, so events between the build and the open are never
discarded. An offer's Rarify draws on one source chosen at open: a held
keepsake matching the Olympian giver, else Calling Card, which spends only
while Fated; the two never combine, since a god keepsake makes the run
Unfated. The engine publishes per option whether a Rarify click applies, that
source with its uses left after the offer's clicks, the level each Aspect of
Persephone roll installs and the levels Jeweled Pom adds. Pending records are
replaceable simulation state, never persisted authored data; opening a loot or
leaving its room discards its record.

Three classes of event touch an unopened loot, each a property of the
transition that owns the native contact:

- **Close rebuild.** A completed upgrade screen—boon, Hermes, Hammer, Pom,
  Chaos pair, NPC screen or Fallback Gold, but not a Spell Drop—publishes one
  screen-completed product after its selection, nested children (Concave
  Stone residual, acquisition effects, derived level mutations) and charge
  consumption (Ordinary, Hymn, Yarn). It rebuilds every unopened loot in the
  room from the resulting state. Completion follows legality; a missing,
  invalid or blocked screen publishes none.
- **Reset.** A Steady Growth interval, a Transcendent Embryo interval, a
  firing fountain-rarity keepsake and a Nemesis trade sale clear every
  unopened loot in the room, whether or not a trait changed, so its build in
  force is the next close rebuild in the room or else an open rebuild.
- **Silent.** Everything else: curse maturation, essences and element grants,
  consumables, level changes outside a screen, direct grants, rarity blocks,
  trait removal (Anvil, Purging Pool sale, Echo double-shop consumption,
  Experimental Hammer expiry, Jeweled Pom cleanup), Chaos clocks and Death
  Defiance uses.

The [build
audit](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#build-kinds-and-triggers)
owns the native builds, triggers, marks and per-source paths.

#### Spawn contacts

| Loot                                                                                   | Spawned at                                                                                                             |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Ordinary incoming reward, incl. a Trial's remaining god                                | The producing phase's `encounterCompleted`, or the producer point when no encounter precedes it (Opening, story rooms) |
| A Trial's two entry gods                                                               | Room entry                                                                                                             |
| Incoming reward of an encounter declared to create it before combat (the H minibosses) | That encounter's `encounterStarted`, before its start effects                                                          |
| Ship-wheel reward                                                                      | Its own phase's `encounterCompleted`                                                                                   |
| Fields cage and optional rewards; World Shop loot items                                | The room's `offerPointMaterialized`                                                                                    |
| Hermes Shrine delivery                                                                 | Falling due: at encounter end before chamber-count effects, or at room entry                                           |
| Artificer replacement; Nemesis trade loot                                              | The conversion or the trade                                                                                            |
| Gold Gold Gold copy                                                                    | The purchase, before the bought screen opens                                                                           |
| World Shop Travel Deal restock                                                         | Right after the bought screen's close                                                                                  |
| Echo last reward; Sea Star copy                                                        | Its source screen's completion                                                                                         |

At one encounter end the room reward spawns first, then the deliveries due
there, and the chamber-count resets follow both ([encounter-end
order](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#encounter-end-order)).
Every World Shop loot item (boon, Hermes or Hammer) is live loot that each
close in the Shop rebuilds, and its item override is a source fact every build
reads. The Travel Deal restock carries no argument or mark and takes the state
after the bought screen's close: the build the game makes when the restock
spawns inside that close and the close rebuilds it. That earlier spawn adds no
flag the restock's own close reads: the rebuild sets each one, or it needs a
charge the bought screen's close spent.
Gold's copy reads its Shop room and no item override, so a copy of a boosted
item rolls the base table, and the bought screen's close rebuilds it. A Sea
Star copy, which only a Pom makes, takes its source's post-spend state, and
that close does not rebuild it. Reward Reward Reward's recreated loot, a Chaos
pick included, is a fresh screen of that giver from the state after the Echo
screen's completion. Copies carry their own source facts, never their
source's.

#### Pom targets

A Pom screen's targets are the upgradeable held boons that pass the game's
full trait eligibility with bans allowed, under the build in force: a held
boon's own requirements and the room facts of the room the Pom lies in, so a
gift-boon block removes Rich Soil. The same eligibility judges a row of an
ordinary screen. Random levels (Pom Slices, Nectar, Echo's Pom Pom Pom) keep
the upgradeable domain alone, as the game does. No open-time Pom target
check is modeled: the native stale-target regeneration has no reachable
trigger ([Pom](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pom-stackonly)).
A World Shop Pom is a consumable built when bought, yet it is registered at
the Shop's entry like loot; its target domain is the same at both points,
since only screens, which rebuild it, change the held traits there.

#### Close spends

A screen's close spends from its loot's marks, read over every build the
loot made: each build since its spawn, the build in force, and each reroll of
the screen. It spends one Yarn use when any build boosted rarity (unforced
and not ignoring temporary bonuses) and Yarn is held, and one Hymn use when
any build found an exchange and Hymn is held; an illegal screen keeps its
Hymn. So a loot built unforced and rebuilt under Ordinary still spends Yarn,
a Big or Triple Pom's close spends Yarn while a plain Pom's does not, and a
screen whose earlier build found an exchange spends Hymn though its final
screen shows none. Ordinary's spend follows its clock, which equals the mark
rule: once Ordinary is held, every build of every live loot is forced, since
it is gained only at a Chaos close, which rebuilds them. Spends precede the
close's rebuild, so a last use spent at a close lets that rebuild read the
matured blessing. The
[build audit](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends)
owns the spend table by giver.

### Ordinary initial-screen support

Olympian/Hermes generation consumes the exact source-rarity context and the
unchanged history of the build in force. Its staged possibility model covers
replacement or core seeding, optional linked-priority insertion, seed rarity,
finite ordinary bucket draws, replacement vacancy rescue and—only when
effective Denial is off—final rarity rescue. Empty terminal output means Gold.
Short screens must also be terminally reachable; no ordinary/high-tier count
quota stands in for construction.

When no outcome yields the screen, `traitOfferGenerationUnavailable` names a
cause with the rows it involves. Exact local rules are checked first, in a
fixed order: a repeated trait, a trait this screen can never show, a row's
rarity that cannot roll here (never offered fresh at it, no chance, forced
Common, no Duo from Devotion, a guaranteed later rarity, or a replacement
keeping the replaced boon's rarity, with the rarity it would have instead), a
screen that must start with a core or exchange boon these rows lack, or a
short screen another trait would still fill. Probes of the same staged search
over subsets of the rows then find a single row or a pair that never appear
together; only otherwise is the cause generic (attempt limits, depleted
buckets, seeding). A row whose own finding already reports it is never named
again, and a screen unshowable only through such rows adds no generation
finding. A rerolled screen's cause is found the same way under its bans.

A selected identity is removed from every generation bucket, but is never
equipped while assembling alternatives. Provider-eligible priority state
decides core seeding, not a persisted first-offer flag or a generic occupied
slot count. Present-zero and absent rarity chances remain distinct for rescue.
The [construction
audit](../audits/traits/TRAIT_OFFER_COMPOSITION_AND_FEAR_PRESSURE_AUDIT.md)
owns the full source sequence and Trial inheritance exception matrix.

A rerolled screen is authored as its earlier screens, oldest first, before
the final screen that keeps the pick; every earlier screen is required, and the
reroll count is their number. Only a giver or Pom reward type the catalog
declares with the native reroll button can hold them (the Olympians, Hermes,
Athena, Dionysus, Artemis, Hades, Chaos and Pom of Power), and only while a
held card enables screen rerolls. The k-th reroll of one screen costs k, so k
rerolls cost k(k+1)/2 from the run's reroll pool, judged by the pool where
the screen closes. All of them are assessed against the final
screen's build in force: a reroll keeps the opened build's chances, but it
passes no spawn argument, so a forced Common reroll of a Trial god empties the
chance table and its later screens lose the zero Duo chance. The first earlier screen follows the initial
rules; every later screen, the final one included, must be a legal initial
outcome with some item of the screen before it banned after seeding; after an
unauthored screen, any initial outcome or single ban is accepted. Olympian and
Hermes screens are always staged; NPC screens join the staged generation only
once rerolled, with no core seeds and with only the rows' identities judged,
their rarities keeping the direct row check. A giver without priority traits
whose first screen shows every fresh trait refuses the reroll. A Fallback Gold
screen, final or earlier, can be rerolled under the same rule; it bans nothing,
so the next screen follows the initial rules. Chaos screens are
independent, and a Pom screen must show the levellable boons less one of the
previous screen. Findings on an earlier screen carry its tab index, and the
candidate assessment of an offer judges the whole chain exactly as settlement
does. Each reroll's build adds to the loot's [spend marks](#close-spends).
A reroll keeps the same
native screen, so every screen of the chain carries the Rarify clicks made on
it: the earlier screens' clicks spend first, oldest first, from the same rarify
sources as the final screen's, each screen's rows show the rarity its own
clicks reached, and an unavailable click is reported at its screen. Adding a
reroll copies the final screen's rows and clicks to the newest earlier screen
and keeps the final screen with its pick and no click, which then reports the
repeat (a staged screen reachable only without a ban) until its rows are
edited; removing a reroll drops the newest earlier screen and leaves the final
one unchanged. The
[construction audit](../audits/traits/TRAIT_OFFER_COMPOSITION_AND_FEAR_PRESSURE_AUDIT.md#screen-rerolls)
owns the source rule.

A room's first-run loot table is a room offer fact for trait screens built in
that room on its route: identities outside its forced loot table fail row
eligibility (`offerContext`), and its Common rarity is the build's forced
rarity, so no rarity facts cross the screen. It reproduces native
`ForceLootTableFirstRun`/`ForceCommonLootFirstRun` for the first Apollo offer
on `FreshFile`; mature routes never carry it.

Replacement carries exact old identity, slot, promoted rarity and transferred
level; it waives occupied-slot failure, not other eligibility. Its explicit
rarity is not retested as a fresh roll. Hymn can seed despite Ordinary and
credits every replacement alternative when used. Complete-screen support and
selected effects, including each All Together set, are judged at the one
reached history.

Echo replay, Chaos pairs, NPCs, Hammers and Spells retain their separate
provider algorithms.

### Fear and reward settlement

After a valid participating Olympian or Hermes trait selection, effective Vow
of Denial records up to two exact unselected materialized keys on that same
trait event. The folded banned set is route-wide eligibility history;
suppressing Denial stops new bans but never removes existing ones.

Effective Vow of Forfeit is narrower, and it is decided as a reward spawns.
The first `Boon` or `HermesUpgrade` reward of a biome that spawns as a room
reward, supported or not, becomes a required `RoomRewardConsolationPrize` (Red
Onion): an ordinary room reward, a Fields cage reward, a picked Thessaly
Ship-wheel reward and an Artificer-generated replacement all count, and the
resolved giver is not inspected. The authored offer and bag result remain,
while a `rewardForfeited` event records the replacement on the spawned object;
its pickup settles the Onion without spending Forfeit again. A replaced reward
spends no Olympian keepsake use; any other room reward spends the uses that
force its god as it spawns
([provider force](../audits/loadout-and-progression/OLYMPIAN_KEEPSAKE_AND_MOON_BEAM_REWARD_PRESSURE_AUDIT.md#provider-force-consumption-is-loot-materialization)).
Devotion, Hermes deliveries and Shop purchases neither trigger nor consume
Forfeit.

**The one exception.** An Opening reward the room does not create at its
encounter's start is decided at its pickup, and Devotion spends each god's
keepsake use at that god's pickup, where the game spends both as the room's
encounter starts. Nothing generates between the two points, so the outcome is
the same.

Each host spawns at its own moment: an ordinary reward at its encounter's end
(an H miniboss's at that encounter's start), a picked wheel reward after its
phase's combat, an Artificer replacement at the conversion, and Fields cages
together on selected room entry in active cage-list order. A Fields Onion
therefore stays with its cage whatever order the cages are unlocked and
picked up, and a cage's completion spends no keepsake use. Unentered offered
rooms spawn nothing and consume nothing. The decision is state on the spawned
object, so it stands when a later contact in the same room blocks, including a
block that withholds the room's lifecycle.

Before a reward spawns, the game previews its Onion without spending the use;
the engine publishes the same read-only preview on doors (and, into a Fields
room, each cage), on Ship-wheel offers, on door, cage and wheel rerolls, and
on Hub board doors at their first draw and their rerolls, refreshed when the
Hub is restored. The game draws one Onion per door, carried when any reward
the door shows would be taken; the planner still reports it on a door whose
reward the game hides. The same preview answers, for each such owner, whether
Forfeit would take any other reward it could show, also while its reward is
not chosen yet; each reroll press answers it for its target at its own
preview, also while its result is not chosen yet. The run's starting reward
has no preview, but Forfeit takes it as it spawns; as the run's first spawn,
the route-start state answers the same question for it, also while it is
blank. A later biome's opening room has no reward.

The Red Onion keeps its normal pickup, Time Piece, and Sea Star contacts, but
cannot start a trait offer, Artificer conversion, or Echo last-reward
recreation. The Arcana/Fear ledger retains only the per-biome consumed flag
needed by later settlement and Run State, set from the replaced reward's
spawn.

## Timed outcomes

Steady Growth targets and Transcendent Embryo blessings are automatic random
outcomes, each authored at the room where its source lands:

- **Storage.** A room holds, per source, the outcome landing at its encounter
  end. Steady Growth's source is the trait offer that gives it, whether
  Steady Growth is its selected row, that row's Echo Boon Boon Boon pick or
  its Concave Stone residual; the Embryo's is the keepsake selection that
  installs it (route start, Postboss rack or Echo replay). A source lands at
  most once in a room, so no cycle names an outcome; the cycle a landing
  settles is derived and published with it.
- **Cycles.** Each installed instance counts its own intervals, so two Steady
  Growths maturing at one encounter have separate targets. A Concave Stone
  residual is an ordinary acquisition natively and grows like any other. The
  walk carries only each source's identity and clock, and reads a landing's
  outcome from its room when it lands.
- **Position.** Where a source lands is the walk's judgment. A timing shift
  moves the landing to another room, which then asks for its own outcome.
- **Findings.** A reached landing without a value is `…OutcomeMissing` (an
  empty Steady Growth target domain is a legal no-op); a value illegal where
  it lands is `…OutcomeUnavailable` and stays for repair. Progress and
  thresholds derive from trait history.
- **Removal.** An outcome has effect only where its source lands. Every edit's
  settlement removes each outcome held at a room the walk leaves without its
  source landing there, whether an upstream edit moved the landing or the
  source no longer exists (its room or reward replaced, its Echo replay
  changed), not only those the edit itself touched. Each is announced as its
  room's reset item, as a Hermes delivery that moved is, and is silent in the
  room the edit addresses; the room where the source now lands asks for its
  own. A room the walk does not reach keeps what it holds.
- **Dormant route-start blessings.** A route-start Embryo blessing stays while
  the route-start keepsake is not the equipped Embryo, like that keepsake's
  other equip results, so a route-start keepsake changed and changed back
  restores its results losslessly.
- **Source changes.** Picking a trait that no longer gives Steady Growth, or
  another rack keepsake, removes that source's outcomes from every room as a
  consequence of that command. Settlement keeps every outcome that still
  lands where it is held.
- **One landing.** The one reached state lands each interval once, and its
  candidates answer at that landing's threshold; a second landing of one
  source in one room is an engine contract failure.
- **Settled rarity.** For each Steady Growth landing and Aromatic Phial fountain
  use that settles its target, the engine publishes that target's rarity
  before and after; they are equal when nothing promoted, and a blocked or
  no-op cycle publishes none.

## Equipped state and acquired effects

Trait history owns slot occupancy, elements, boon-rarity counts, levels and
upgrade target predicates. Ordinary god loot resolves its trait-bearing role
through this ledger: the concrete selected trait, rather than the loot source
name, determines slot, element, rarity and upgradeability facts. Upgradable
count, Steady Growth eligibility and Bridal Glow offer eligibility are distinct
queries, not one generic counter. Their core-god classification differs from
broader shop-aware rarity counting.

Source-rarity resolution precedes ledger construction and limited-bonus
consumption. Forced Common suppresses ignored contributions instead of
coexisting with a guaranteed-Rare ledger. Specialized NPC/Gorgon and Chaos
contacts use the same applicable source facts, with their declared orders and
direct-grant distinctions.
[The rarity audit](../audits/traits/BOON_RARITY_LEDGER_GAME_DATA_AUDIT.md)
owns exact contributions, overrides and exclusions.

Proper's activation, reactivation and active-source recheck at Ordinary expiry
are history transitions. They mutate equipped state without rewriting authored
offer rarity. Deactivation removes the future-screen bonus, not completed
promotions.

Targeted acquisitions are a closed set. Bridal's offer availability requires
a preferred superchargeable target; after acquisition its target domain may
widen only when that preferred pool is empty. A missing or stale chosen target
does not activate fallback. Stone's residual sees state after the primary
acquisition. Bridal remembers its recipient so any later source-rarity
increase credits only the positive change in its level grant; removing Bridal
does not undo prior benefits. Latest Model instead upgrades a source-capable
permanent Hammer to Rank II using an ordered, distinct target list whose
required size is capped by the acquisition-ordinal count and eligible pool.
Its candidate and settlement consumers share that frozen target domain.
These contracts do not create a generic effect interpreter or a second
acquisition ledger.

A retained trait may also carry a derived in-run rarity block. Personal Loan's
non-final boss payout sets that block without removing its identity, element,
rarity or Common-count contribution. A fresh acquisition does not inherit an
earlier instance's block. Level eligibility and fresh-offer rarity are not
aliases of in-run rarifiability. The payout's lifecycle contact is recorded in
the [scheduled-outcomes
audit](../audits/rooms-and-routes/SCHEDULED_AND_AUTOMATIC_TIMELINE_OUTCOMES_AUDIT.md#encounter-end-and-boss-contacts);
[effect
evidence](../audits/traits/RUN_IMPACTING_TRAIT_EFFECTS_GAME_DATA_AUDIT.md)
owns Bridal's non-Pom-level omission and Loan's exact native contacts.

`pendingSpellDrop` is a derived reservation from a non-rushed purchased Shrine
offer. It blocks later Spell Drop generation until concrete acquisition makes
it redundant; it is not inferred from the equipped Spell slot. Inventory,
delivery and required pickup use the ordinary acquisition authorities.

The editor renders these products and dispatches semantic commands. It does
not recompute rarity arithmetic, reward legality or acquired effects.
