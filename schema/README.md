# Project schema boundary

The application migrates documents from schema 86 onward to the current schema
when it opens them. Earlier schemas are no longer supported. The floor moves
only together with a major schema bump, and only by explicit owner decision;
until then every transition from the floor stays. The same
transitions run offline through one tool, which reads the file's own
`schemaVersion`, applies every transition up to the current schema (or `--to`
an older one) and writes a sibling `-schema<N>` file without overwriting the
source:

```bash
npm run schema:migrate -- path/to/project.runplanner.json
npm run schema:migrate -- --to 98 path/to/project.runplanner.json
```

A new schema adds its transform beside the others in
`apps/planner/src/persistence/project-<from>-to-<to>.js` (with its `.d.ts`),
appends it to `PROJECT_TRANSITION_STEPS` in
`apps/planner/src/persistence/project-transitions.js`, which both the
application loader and `migrate-project.js` read, and owns its behavior in a sibling
`migrate-project-<from>-to-<to>.test.js` here. A transform receives the catalog
the document opens against; one that needs engine facts imports them from the
engine's `project-migration` entry, and the tool loads the transitions and the
catalog through Vite's module runner (`current-schema.js`), so it runs the
same steps as the loader. Run the boundary tests with:

```bash
npm run test:schema:migrate
```

## History

Schema 105 stores a Trial's two gods as one unordered pair (`gods`) and names
its pickups structurally: each god's entry pickup by its place in the pair
(`lootA`, `lootB`) and the after-combat pickup as the god that remains
(`remainingGod`). Which god the Trial takes is the entry pickup its Timeline
places first, not a stored order; chosen and spurned are derived. The
104 → 105 transition keeps every pick and outcome: the pair keeps the order it
was played in, so the god taken is `lootA`, its row, screen and disposition
move to `lootA` and the after-combat ones to `remainingGod`, and the god never
taken gets an entry pickup with no screen. Every stored reference to the old
role names, including Sea Star, Artificer and encoded trait-offer keys, is
renamed, and a Trial's row content names its pair in sorted order. The goldify
guide row no longer names its pickup. The 103 → 104 step keeps its bare lift,
holding a plan's timed outcomes on their sources, and this step does its work
for a plan saved before 104, as the 103 → 104 step did for 103: it places those
outcomes at their landings and, for a plan saved before 103, recovers the pre-99
outcomes, upgrade-settles the plan and stamps its Trial rows; a plan saved
before 103.2 has its reached blanks filled. The migration context carries the
revision the plan was saved at. The plan wire and game module admit 105.1.

Revision 105.1 drops P_Reprieve01's one `ChallengeSwitchBase` (747525), on
which the game never places an object, so a Shrine there stands on None and
sells nothing. A plan saved before 105.1 whose Shrine stands on an anchor its
room no longer lists loads with that Shrine and its stock kept: blank where
another anchor is free for it, else on None, its purchases and rushes removed
with every delivery they made and the choices taken from them. An earlier game
module refuses the published plan.

Revision 104.11 publishes Fallback Gold wherever the game shows it: a Hammer
or NPC screen with nothing left to offer, and a Pom screen with no boon to
level, published as no rows and no pick. Saved plans do not change, so there is
no load step; an earlier game module refuses the published plan.

Revision 104.10 publishes the cage-count roll of every exit whose source room
rolls one, not only of exits into Fields rooms, and checks the run's max-door
counter, carried in a Fields biome's frames, at each such room's exit. Saved
plans do not change, so there is no load step; an earlier game module refuses
the published plan.

Revision 104.9 lists the `MetaProgress` store's entries in the game's own
order, so each published `remainingEntryCounts` index names the same entry as
the game's store. Draws do not change. Saved plans do not change, so there is
no load step; an earlier game module refuses the published plan.

Revision 104.8 names what a chosen door that shows no reward shows instead
as its `preview` (a Chaos gate or Contract door its own), a Hub door its
combat room's number, any door to a miniboss room its miniboss mark, and each planned trait, Chaos or Pom screen reroll is a reroll
row before the row that picks from the screen; a chosen door the game draws
nothing on has no row. Every door the player takes is told with the verb `go`,
`choose` staying for a Ship wheel offer, an Ephyra side door names its place
in the room's map as its `position`, and a goldify row names the native pickup the Time
Piece destroys as `pickupName`. The plan carries no guide art, marks or
display names: subjects and the hidden god, Phial trait, keepsake and trait
origin qualifiers carry their identity keys alone, and the game module words
and draws them. Saved plans do not change, so there is no load step;
an earlier game module refuses the published plan.

Revision 104.7 tells each published room guide row as a verb, its subject
and qualifiers instead of a per-action description: the subject, and each
qualifier naming a trait, keepsake or god, carries its keys and, where the
catalog names it, its short name, and each room that chooses a door ends its
guide with that choice. The N Hub publishes its own guide rows the same way in
`overview.hub.guide`, in stay order: rerolls, the fountain and each visit's
door by its Hub slot. Saved plans do not change, so there is no load step; an
earlier game module refuses the published plan.

Revision 104.6 lets a Hermes Shrine stand on anchor `none`: where no
`ChallengeSwitchBase` is free for it, its store rolls without the object, and
both the saved plan and the published plan carry `none` for its anchor. A plan
saved earlier holds no `none`, so there is no load step; an earlier build
refuses a plan holding one as newer, and an earlier game module refuses the
published plan.

Revision 104.5 leaves unanswered what the game always settles one way or
another: a Nemesis trade's answer, her contest's result, her combat's bet, an
Anomaly's capture and a pressed challenge switch's outcome may be stored as
`null`, and a new one starts there, blank with its finding until the plan
answers it. A plan saved earlier keeps every stored answer, so there is no
load step; an earlier build refuses a plan holding an unanswered outcome as
newer.

Revision 104.4 replays Echo's Moon Beam with the biome start room's priority,
`SpellDrop` or `TalentDrop`, never `TalentBigDrop`, so an Echo route through H
or P no longer adds the reward set that name appended. Echo's repeat of a Gold
Purse also pays at every biome start from the held Purse, Common for its copy
and the slotted Purse's own rank when it was still held. A plan saved earlier
keeps its rows, and one that drew from the removed set may now report those
draws. A revision changes no saved shape, so it has no transition; plans sent
under 104.3 read as outdated.

Revision 104.3 makes a pickup that a room's own row creates (an Artificer
replacement, a Sea Star copy of loot, Echo's replay, Eris's gift, a Nemesis
result, a rushed Shrine item) required only when it spawns before the doors
open. Made after, it is optional and holds nothing, so the doors open, and
draw, before it; a World Shop is judged the same way, so the replacement of a
delivery flushed there is required. A plan saved earlier keeps its rows, and
one whose conversion stands after its room's last required row may now report
a draw the doors took first. A revision changes no saved shape, so it has no
transition; plans sent under 104.2 read as outdated.

Revision 104.2 lets a consumable's Sea Star copy and a Hermes Shrine delivery
hold an Artificer disposition and its replacement entry. An earlier build
refuses a plan holding one as newer.

Revision 104.1 adds the route's optional `previousRuns` record: Story rooms
forced as unseen in recent runs and, by biome, the Shovel and Pickaxe whose
boss-area point the realm's last run forces. Until then such a tool target was
legal with a note; now it needs its flag. A plan saved before 104.1 gains, on
load, the flag of each Shovel or Pickaxe target on a room with a last-run
force its familiar does not already cover, so nothing it held becomes invalid.
An earlier build refuses a plan holding the record as newer.

Schema 104 stores each Steady Growth target and Transcendent Embryo blessing at
the room where its source lands, keyed by the source, instead of on the source
keyed by cycle. The 103 → 104 transition moves every stored cycle to the room
where it now lands, evaluating the plan as each placed outcome lets the walk
reach the next; a cycle no landing reaches had no effect and is not kept. It
accepts 103 through revision 5. The 102 → 103 step can no longer decode its own
result, so it keeps its bare lift, and this step does that step's work for a plan saved
before 103 (the pre-99 timed-outcome recovery and the upgrade settlement) and
fills the reached blanks of a plan saved before 103.2. The migration context
carries the schema the plan was saved at.

Revision 103.5 holds resource placements to a mature profile's rules: an
Exorcism needs the room left before it at biome depth 2, and the paired
families (Shovel and Pickaxe, Exorcism and Fishing) keep their accumulation
window, 2 rooms and 5 in Ephyra. Q_Combat12–16 no longer host Fishing, since
their maps place no `FishingPoint`. A plan saved under 103.4 or earlier loses
its Fishing on those rooms when it opens; a placement that breaks only depth or
spacing, or stands on a room a replacement left without the family, stays with
its finding. A revision changes no saved shape, so it has no transition; plans
sent under 103.4 read as outdated.

Revision 103.4 records a Mystery Box row's item without the god the box
resolves to, and loading reads a god recorded after a box as the box alone. An
earlier build would read such a row as item-replaced and drop it on its next
edit, so it refuses the plan as newer. A revision changes no saved shape, so it
has no transition; plans sent under 103.3 read as outdated.

Revision 103.2 stores every position the game would place at random once the
walk reaches its room: a rolled flip, an entry the game picks among several,
an anchor object's anchor, a Fields cage, optional reward or Nemesis point and
a Chaos gate's spawn point. The edit that first reaches the room stores the
stable draw the engine used to derive on every evaluation; after that a
position changes only when the owner changes it. A revision changes no saved
shape: a plan saved under 103.0 or 103.1 has its reached blank stock and
positions filled once when it opens, and plans sent under 103.1 read as
outdated.

Schema 103 marks the plans saved after the settlement rules for
[rows whose context or source is gone](../docs/design/ROOM_LIFECYCLE_MODEL.md#rows-whose-context-or-source-is-gone)
and [exit capacity](../docs/design/AUTHORED_PROJECT_MODEL.md#exit-capacity)
covered every edit, and moves row state onto the item that holds it. A Well
or Pool reroll action keeps only its `rerollId`: its pins move to the Well's
`rerollOfferKeyBySlot` or the Pool's `rerollTraitKeyBySlot` under that id,
and every Fateful Twist result, the initial roll's and the Travel Deal
restock's included, to the Well's `twistResultKeyByGeneration` under its
generation key. The Well's `purchasedGenerationKeys` goes: its purchase
actions, which the codec held equal to it, are its purchases. A locked door's
fight customization moves from its `unlockExit` press to the door, in the
room's `encounters.customizationByLockedExit` keyed by exit key; the press
keeps only its `exitKey`. A Shrine rush is its own room action: a stored
`rushed: true` purchase becomes the purchase directly followed by its
`rushHermesShrineOffer` action, and every purchase loses the flag. A Hermes
delivery's or clocked drop's pickup row loses its `encounterPhaseKey`: the
walk names the phase it falls due at. A door,
cage, wheel or Hub reroll press keeps its `rerollId` and target, and a cage
press loses its `slotKey`: each press's reward moves to the rerolled owner's
`results` under its id (`rerolledIncomingReward`, `rerolledCages[slot]` or
`rerolledOffers[offer]`), beside `pressId`, the press whose item it is, and
that item's outcomes in `acquisition`. A rerolled reward that recorded its
press keeps its outcomes on it, else on the owner's last press; an entered
reward its press did not draw becomes that press's result, and the pickup
rows of its owner are stamped again; a press with no entered reward starts
its outcomes unresolved. A rerolled reward with no press, and a press whose
door, room, cage or Hub slot is gone, are dropped, and so, silently, are the
outcomes of a rerolled reward its owner cannot draw, or whose presses are all
Hub presses after their slot's visit, since no press of it is then effective. The
migration accepts schema 102 through its final revision 1, lifts the version,
makes those moves (losslessly, before strict decoding; a press stood only at
a locked door, once per door; the moves touch disjoint fields) and settles
the plan once, silently, removing
only what the saved plan shows had its source or context and lost it: stale
room-action rows; a Gold Gold Gold duplicate that a purchase stands before
while no Echo produces it; a matured trait drop whose producing trait a walk
without it, reaching the plan's end, never holds; a countdown Hermes delivery, its
payload with it, whose purchase is gone or whose Shrine slot stocks another
reward; an Echo
replay the walk reaches holding another reward than its last, silently, with
its pickup; the outcomes of a rerolled reward whose recorded press is not its
owner's effective one; and an
unselected door its source room no longer has, with the rooms behind it. A takeover batch gains the Preboss doors it
lacks, and a due delivery the plan lacks is placed, as any edit places it.
Rows whose loss the plan cannot show stay with their findings: a Travel Deal
refill or a duplicate the saved plan already shows unproduced, a drop whose
producer is held or may lie past where the walk stops, every door or cage
reroll whose reward is gone, and a taken door its room lost; a removal in the
same settlement, such as a stale purchase's, can still take a refill or
duplicate with its trigger. Rows the walk does not reach stay untouched. A plan
that does not decode, or whose settlement throws or faults, keeps the lift
with its moves, without settlement. The plan wire's schema pair becomes 103.0.

Revision 102.1 gives every unset position a meaning: a rolled flip, an entry
the game picks among ties, an anchor object's anchor, a Fields cage, optional
reward or Nemesis point and a Chaos gate's spawn point each take a stable
default the engine derives and never stores, where the game used to place
them at random. The plan wire publishes those defaults beside the authored
positions, so every room it steers is fully placed, and a default flip makes
the next room's exit direction known, which can settle its flip and entry
from the door. A revision changes no saved shape, so it has no transition;
plans sent under 102.0 read as outdated.

Schema 102 gives every room an optional `layout`: whether it is flipped
horizontally and the `HeroStart` it is entered at, each optional. A Stygian
Well, Pool of Purging, Shrine of Hermes or challenge switch may carry an
optional `anchorId`, the room's `ChallengeSwitchBase` it stands on. A Fields
room's cage, optional-reward and Nemesis points are optional per slot, and its
entry point moves from its spatial state to the room's layout. Whether a flip,
entry or anchor is possible where the room is entered is reported, never
refused. The plan wire gains each room's `layout` (its determined flip and
entry) and each object's `anchorId`; a Fields block no longer carries the
entry, and a slot without a point is omitted.

The migration moves each Fields room's `spatial.entryStartPointId` to
`layout.entryStartPointId`, omitting an unset one, and gives a plan saved
before revision 2 the bounty site its Heracles phases own (below), which reads
the catalog. It accepts schema 101 through its final revision 2. An entry
saved before the derivation existed may now be reported unavailable where the
previous room's door rules it out.

Revision 101.2 adds Heracles's bounty as a pickup: a phase whose encounter
credits a kill bounty owns a `heraclesBounty:<phase>` acquisition site with its
`bounty` money drop, collected by a required `interactAcquisitionEntry`
action. The plan wire gains that acquisition (`HeraclesBountyPickup`) and its
guide row. Strict decoding requires the site, so the schema 101 → 102
migration adds it, with its unresolved money drop, to a plan saved earlier;
the collect row stays the owner's to place, as after selecting the fight.
The start state gains an unpaid Personal Loan's `storedGold` trait field, the
keepsake block's required `fatedStatus` and a required top-level
`talentPoints`, which replaces `hex.talentPoints` so Moon Beam's points
publish without a Spell.
A Boss room's `overview.requiredReward` (its forced drop's consumable,
resource and amount) replaces `overview.effectNeutralRequiredReward`, and its
`collectRequiredReward` guide row carries the same `drop`.
Apart from the bounty site, the revision adds only saved entries an earlier
save may lack, so it has no transition of its own; plans sent under 101.1 read
as outdated.

Revision 101.1 adds the route's optional `planEnd` (the room the plan ends
after) and a challenge-switch host's optional `challengeSwitch` leaf (variant,
pressed outcome, bonus Nectar, Time gold, Elite pin and encounter
customization) with its `interactChallengeSwitch` action and its `reward` and
`nectar` claim pickups, and an Oceanus lock host's optional `lockedExits`
(the doors observed locked) with an `unlockExit` action per pressed door,
which carries its fight's encounter customization. The plan wire gains `overview.challengeSwitch`, the
switch's guide row and claim acquisitions, and the shape of a plan that ends
before its biome's terminal room (a terminal end room and a partial Hub
block), the plan's `rewardStoreComparison` that every room exit checks, each Fields door
batch's `cageCountOutcome`, and an Oceanus room's `overview.lockedExits` with its `unlockExit`
guide rows. A revision adds only optional saved fields, so it has no
transition; plans sent under 101.0 read as outdated.

Schema 101 makes each phase whose binding can field a Nemesis bet combat own
a complete `nemesisBetOutcomeByPhase` entry (`win`, `tie` or `loss`), and
gives a two-offer Ship wheel its sides: `offer1` is the Left wheel, drawn
before `offer2`, the Right.

The migration first reshapes a schema 100 document saved before that shape
settled: a Well or Pool `rerollCount` becomes that many unpinned reroll
actions at the end of the room (only on an interacted feature), a trait, Chaos
or Pom screen's `rerollCount` becomes that many unauthored `rerolledScreens`,
and Well and Pool `interacted` flags and Shrine purchase delays take the
schema 100 shape. It then fills a `win` for every hosting phase without an
outcome, keeping a stored tie or loss. Last, it evaluates the plan with the
engine: for each two-offer wheel the plan's block names, it exchanges the two
offers with their rerolled rewards, picked index, reroll targets and every key
that embeds an offer's address, keeping the exchange only when it clears that
wheel's block. This transition needs the catalog.

Schema 100 makes the Zagreus Contract pedestal a Preboss room feature in
either reward form: every Preboss that declares a pedestal destination owns
`infernalContractPedestal` (its item), collected by an
`interactInfernalContractPedestal` action, and a collected Mystery item's
source lives in the `infernalContractPedestal` acquisition site. The Shop no
longer has an `infernalContractReward` offer.

Every Ephyra combat, Mini-Boss and side room also owns `phantomExit`, its
hidden return door: `placeholderRoomGameName` and `rewardType`. A null field
is settled by the simulation (first eligible placeholder; the reward type with
the most entries left in that placeholder's store); a pinned value is kept and
assessed. The transition gives every such room both fields null.

Rerolls are new optional state. A `reroll` room action (`rerollId`, `target`:
a door, a door's cage slot or a wheel offer, and the new `reward`) and a Hub
`reroll` action (`rerollId`, `hubSlotKey`, `reward`) each record one press;
the target keeps its first draw. A rerolled owner holds the reward it is
entered with in `rerolledIncomingReward`, `rerolledCages` or
`rerolledOffers`. Trait (Fallback Gold included), Chaos and Pom choice screens hold optional
`rerolledScreens`: the screens shown before the final one, oldest first, each
complete (trait rows with rarities and optional `persephoneLevelBonus`, an
optional `rejectedOptionKey` and optional ordered `rarificationActions`, the
Rarify clicks made on that screen, three
Chaos curses, or Pom `offeredTraitKeys`) or null while unauthored. A Stygian Well or Pool of Purging reroll is a room action
(`rerollStygianWell` with `offerKeyBySlot`, `rerollPurgingPool` with
`traitKeyBySlot`, each with its `rerollId` and only its pinned slots); a Well
purchase names its roll in `generationKey` (`r1:healing`), and a Pool sale
names a reroll's list in `rollKey` (absent for the initial list). The feature
state holds the initial stock and no `interacted` flag; the transition drops it,
keeping an interacted feature's slots and clearing an uninteracted one's. The transition writes none of them.

Each Hermes Shrine item carries its own `delay`: the transition moves a
purchase's delay onto its item, gives an unbought item the default, and drops
`purchaseBySlot` and the Travel Deal refill's `purchase`.

A Nemesis kill race stores `nemesisBetOutcomeByPhase` sparsely, a win by
omission, and a two-offer Ship wheel's offers carry no side.

The migration moves a Shop-owned pedestal item, its collect action and its
source entry to the room unchanged, and gives every other pedestal-declaring
Preboss occurrence an unset item.

Schema 99 keys Steady Growth targets and Transcendent Embryo blessings by their
source and cycle: a trait offer that gives Steady Growth owns
`steadyGrowthTargets`, and the keepsake selection that installs the Embryo owns
`transcendentEmbryoTransformations` in its equip results, each keyed by cycle
from 1. A room's encounter state no longer has `steadyGrowthTargetByPhase` or
`transcendentEmbryoBlessingByPhase`.

The migration drops the phase-keyed outcomes from the document; the loader and
the offline tool read them at schema 98 and hand them to the 102 → 103 step,
which, before its upgrade settlement, puts each back on the source cycle the
walk lands at that room's encounter end, as the edit authoring it would,
repeating while a recovered cycle lets the next one land. An outcome no cycle
lands at yet, such as one past a blank only the upgrade settlement fills, is
retried on the settled plan, which settles again after each retry that
recovers one, a few times at most. An outcome stays dropped when no cycle
lands there by then, when cycles of two sources land there as it is recovered
(a source's cycle that lands there only later is not checked), or when the
engine refuses it or reports it unavailable there; that cycle reports its
missing target or blessing until it is chosen again. A recovery that throws or
faults recovers none, and the plan settles without them; a plan migrated by
the offline tool to an older schema than the current one keeps them dropped. A
plan saved at 99 or later is never read for them.

Revision 98.1 adds the draft spec's `roomForcing`, `purchasesPerBiome`,
`retriesPerBiome` and `resourceRoomChance`. A revision adds only optional saved
fields, so it has no transition.

Schema 98 adds the plan's `name`.

The migration names the plan after the file it is loaded from (its stem,
trimmed and bounded) and otherwise gives it the default. A slot source stored
before 98 names its plan beside the project, and rebuilding the slot migrates
the project under that name.

Schema 97 saves the Draft settings in `route.draft`, makes every Postboss
keepsake rack a permanent timeline row, and moves the Practice start point
from `loadout.runModifiers.startPoint` to `route.practiceStart`.

The migration adds an empty `route.draft`. On every Postboss occurrence whose
route offers the rack, it adds an unchanged rack (`keepsakeKey: null`) right
after Use Fountain; on routes that exclude the rack (Fresh File) it drops a
retained rack. The Practice start keeps its value, and empty run modifiers are
removed.

Schema 96 makes every N Hub own its completed-Hub exit: the width-one
`N_PreBoss01` batch sourced by the Hub decision, with its fixed Boss and
route-position Postboss.

The migration gives each Hub without that exit the chain with
declaration-owned default room state and new biome-scoped identities
(`<biomeKey>:preboss`, `:boss`, `:postboss`); Hubs that already own it and
every existing identity are unchanged.

Schema 95 adds `hexActivationsByAcquisitionRole` to a reward: the nodes each
reached Path of Stars screen invests.

The migration changes only the version and leaves every screen unresolved; each
reached screen then reports its missing selection until its nodes are chosen.

Schema 94 stores each Hex tree (a Spell Drop offer's `hexTree` and the Aspect of
Selene `loadout.aspectHexTree`) as `{ layoutKey, nodes }`, the talent on every
non-Olympian node, instead of Rare and Epic identity sets.

The migration places the Rare picks in the layout's Keystone nodes and the Epic
picks in its Legendary nodes, in layout order, and fills every repeatable node
with the catalog's default draw; nothing else changes.

Schema 93 adds the loadout `familiarKey`, required on a mature save and `null`
on Fresh File, and an optional Worry Free `maxHealthRoll` offset above the
acquired rarity's minimum roll, whose absence is offset 0.

The migration equips Frinos (`FrogFamiliar`) on every mature route and `null`
on Fresh File, after `startingKeepsakeKey`; nothing else changes.

Schema 92 stores an Anvil of Fates result on the reward that carries the Anvil,
in `anvilResultsByAcquisitionRole`, instead of on the World Shop slot.

The migration moves each Shop slot's `anvilResult` onto its reward's `self`
role and gives every other reward carrying an Anvil, such as a Gold Gold Gold
duplicate, an unauthored `null` result.

Schema 91 authors each Hermes Shrine purchase as a `purchaseHermesShrineOffer`
room action that owns its rush; `purchaseBySlot` and the Travel Deal refill
purchase keep only their delay.

The migration adds one action per purchased generation in slot order, then the
refill, before the Shrine room's own pickups, so the first rushed purchase is
unchanged.

Schema 90 admits the Fresh File route, whose loadout stores `null` weapon,
aspect and starting keepsake selections. Every schema-89 document is a mature
save with its selections already written.

The migration changes only the schema version and writes a sibling file
without overwriting the source.

Schema 89 gives every project a unique identity. Schema 88 created every new
project with the shared default `projectId` `'run-plan'`.

The migration replaces a `projectId` that is exactly `'run-plan'` with a unique
`run-plan-<uuid>` and changes nothing else; every other id is kept. Because the
new id is random, the output is not byte-for-byte reproducible. It writes a
sibling file without overwriting the source.

Schema 88 replaces a Hub decision's room-only `visitOrder` with one ordered
`actions` list of room visits (`{ kind: 'roomVisit', hubSlotKey }`) and the
single Hub fountain use (`{ kind: 'useFountain' }`). It adds the Hub-owned
Phial outcome `fountainRarityResult`. Encounter customization may also record an
Arachne cocoon count or an ordered Anomaly roster; neither needs migrated values.

The migration places fountain use before the first visit of every Hub,
including incomplete and empty visit lists. It preserves room order, open
targets, and other data, and selects no Phial target, so a Phial route reports a
repairable target finding. It writes a sibling file without overwriting the
source.

Schema 87 removes the retired per-wave `weights` from generated encounter
customizations.

The migration deletes only those weights, preserving wave type selections and
every other customization. It writes a sibling file without overwriting the
source.
