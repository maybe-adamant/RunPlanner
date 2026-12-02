# Initial Trait Offers and Fear Pressure

## Scope and source ownership

This audit owns ordinary initial Olympian/Hermes screen construction, when a
loot's options are built and rebuilt, Denial's bans and exhaustion effect, and
Forfeit's reward substitution. The supported
baseline is a progressed run with three generation positions. It also owns
screen rerolls of these screens. First-run overrides, profile-first-seen
priorities and debug requirement stripping are outside the planner model.

Related authorities:

- [Trait pools and dependencies](TRAIT_OFFER_POOLS_AND_DEPENDENCIES.md): provider
  membership, current-state eligibility, linked prerequisites and replacement
  candidates.
- [Rarity effects](BOON_RARITY_LEDGER_GAME_DATA_AUDIT.md): source overrides,
  chance arithmetic and later equipped mutations.
- [Trait giver effect matrix](TRAIT_GIVER_EFFECT_MATRIX.md): which one-use
  and screen-wide effects apply to each giver.
- [Trait offers](../../design/TRAIT_OFFERS.md#assessment-and-settlement):
  planner assessment and chronological settlement.

The source anchors below refer to the installed scripts audited on 2026-09-15.
They establish possibility, not exact probability or RNG replay. The planner
treats chances at or below zero as unable to succeed and at or above one as
guaranteed. Native `RandomChance` uses `rng:Random() <= chance`
(`RandomLogic.lua:120–125`); the Lua snapshot alone does not establish the
native RNG's endpoint behavior.

## One pre-offer state, distinct eligibility questions

`IsTraitEligible` (`RunLogic.lua:98–134`) checks declaration existence,
`MaxAmount`, elemental/shared conditions, prior-picked exclusions, bans and
`GameStateRequirements`. Callers separately check ownership, occupied slots
and linked boon requirements.

`HasTraitRequirements` (`RunLogic.lua:57–96`) accepts a successful declared
requirement family: `OneOf`, at least two `TwoOf` members, or one member from
each `OneFromEachSet` group. Alternative families are not implicitly ANDed.

All generation stages read the same pre-selection hero state. Offering an
identity does not equip it, satisfy another row's prerequisite or mutate a
replacement slot. Individually selectable rows are not themselves proof that
a complete screen can be generated.

## Native construction sequence

| Stage                 | Native contact                                               | Rule                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source                | `TraitLogic.lua:1765–1784`                                   | Resolve forced Common or the chance ledger, then apply blocked-rarity values.                                                                                                               |
| Replacement seed      | `TraitLogic.lua:1790–1806`; `UpgradeChoiceLogic.lua:795–821` | Active Hymn attempts one swap first. Otherwise the normal progressed replacement roll may seed one unless forced Common. No result falls through to core seeding.                           |
| Core seeds            | `UpgradeChoiceLogic.lua:739–792`                             | Use the provider-eligible priority set and its owned/occupied state, as detailed below.                                                                                                     |
| Linked-priority seeds | `UpgradeChoiceLogic.lua:855–875`; `TraitLogic.lua:1816–1825` | Eligible unowned linked-priority identities may enter remaining seed positions.                                                                                                             |
| Buckets               | `TraitLogic.lua:1858–1888`                                   | Build identity sets for every declared rarity from seeds and eligible ordinary entries. Declaration membership differs from roll support.                                                   |
| Seed rarity           | `TraitLogic.lua:1898–1918`                                   | Preserve explicit replacement rarity. Other seeds roll against their own rarity support. Remove each seeded identity from all buckets.                                                      |
| Ordinary fill         | `TraitLogic.lua:1920–1947`                                   | Make the remaining number of draw attempts. A Common candidate can be overwritten by each later successful nonempty rarity bucket. Remove only the final chosen identity from every bucket. |
| Replacement rescue    | `TraitLogic.lua:1949–1961`                                   | Fill actual vacancies from remaining replacement candidates, without another replacement roll or forced-Common guard.                                                                       |
| Rarity rescue         | `TraitLogic.lua:1963–1993`                                   | Only with effective Denial off, fill vacancies from surviving rarity buckets without random rolls.                                                                                          |
| Empty result          | `UpgradeChoiceLogic.lua:149–150`                             | Only an empty generated list becomes Fallback Gold. A short nonempty list is not supplemented with Gold.                                                                                    |

### Core seeding

Let U be provider-priority identities that pass declaration eligibility and
are unowned with vacant slots. Let H mean at least one _eligible provider
priority identity_ is already owned or has an occupied slot. Let A be
Attack/Special members of U.

| State                                      | Seeds                                                |
| ------------------------------------------ | ---------------------------------------------------- |
| H, U nonempty                              | Exactly one member of U; no Attack/Special guarantee |
| H, U empty                                 | None                                                 |
| Not H, at most three members of U          | All members of U                                     |
| Not H, more than three members, A nonempty | Three distinct members including at least one of A   |
| Not H, more than three members, A empty    | Any three distinct members                           |

H is not a generic “a core slot is occupied” flag. An ineligible provider
identity cannot set it merely because its slot is occupied. Hermes has no
priority or weapon list (`LootData_Hermes.lua:57–58`).

### First-run forced loot table

With zero completed runs, a room's `ForceLootTableFirstRun` replaces option
construction with `GetPriorityTraits` over that table
(`TraitLogic.lua:1794–1795`), and `ForceCommonLootFirstRun` forces Common
(`RoomLogic.lua:2093–2095`). Only `F_Combat01` declares them: Apollo's Attack,
Dash and Gain boons. The planner declares both as that room's `firstRunOffer`
on `FreshFile`; an identity outside the table fails row eligibility, including
prerequisite-free non-core Apollo boons.

The strict allow-list is a bounded qualification of the native rule:
`GetPriorityTraits` returns one random option when a table trait is already
held or its slot occupied (`UpgradeChoiceLogic.lua:767,773`), and ordinary
upgrades fill a screen the table leaves short (`TraitLogic.lua:1859`). Neither
case occurs at Fresh `F_Combat01`, where all three are eligible and unheld, so
the allow-list is exact there.

No other first-attempt offer is forced. Poseidon's legacy Buried Treasure
dialogue ranks after `PoseidonFirstPickUp` in
`NarrativeData.lua:PoseidonUpgrade.InteractTextLinePriorities`, and
`GetRandomEligibleTextLines` returns the first eligible line; after that first
interaction the legacy line's no-current-run-Poseidon-use requirement fails.
Aphrodite's `RandomStatusBoon` draws only statuses of gods whose `FirstPickUp`
line is recorded (`TraitData_Aphrodite.lua:2064-2140`); that pool is a combat
effect with no modeled consumer.

### Linked-priority support

| Identity             | Linked prerequisites                 | Source              |
| -------------------- | ------------------------------------ | ------------------- |
| `BlindChanceBoon`    | Apollo Attack                        | `TraitData.lua:143` |
| `MassiveKnockupBoon` | Hephaestus Attack, Special or Sprint | `TraitData.lua:178` |
| `PoseidonStatusBoon` | Poseidon Attack or Special           | `TraitData.lua:223` |

Each native chance is 0.25 (`TraitRequirements[trait].PriorityChance`, read at
`UpgradeChoiceLogic.lua:870–871`), normalized as `linkedPriorityChance`. For
support both insertion and non-insertion are possible; only a seeded starting
outcome rolls the chance.
Existing linked prerequisites still apply; the chance is not a new condition.

This stage matters when a guaranteed later rarity bucket would otherwise
prevent the identity from occupying an ordinary-fill position. A native-helper
probe with Apollo Attack/Cast, Poseidon Sprint and Hera Gain owned, Epic 2.05
and Duo 1.04 produced:

- successful priority insertion: Nova Flourish, Dazzling Display, Beach Ball;
- failed priority insertion: Nova Flourish, Beach Ball, Sun Worshiper.

Without this optional path the first screen would be falsely rejected. These
were native-helper results using rank-IV Queen and eight source-supported
Yarn instances, not live-game or complete-route witnesses. Exact nonzero
optional probability does not otherwise change the planner's support question.

### Rarity buckets and depletion

Bucket membership uses `RarityLevels[key] ~= nil`, not a positive chance.
Missing rarity declarations default to Common-only; an explicitly empty table
has no members. The provider's ordered checks, not numeric rarity rank, decide
which winning bucket supersedes another. Ordinary order is Common, Rare, Epic,
Duo, Legendary; Heroic is not a fresh ordinary roll.

Ordinary filling has a finite number of attempts, not a loop until three
successes. An attempt may produce nothing if Common is empty and all applicable
checks fail. An overwritten tentative choice is not consumed. Guaranteed
checks must succeed when their buckets are nonempty, while an empty bucket
cannot win even at a guaranteed chance. Depletion changes later possibilities.

A Common-only infusion can become available after earlier positions exhaust
a guaranteed Rare/Epic bucket. Counting it as a dependable Common row while
that bucket remains would admit an impossible screen.

### Replacement semantics

The helper draws from provider priority identities: an unowned eligible trait,
an occupied slot with a different trait, and an available next rarity for that
occupant. Promotion is Common → Rare → Epic → Heroic; Heroic has no successor.
Explicit promoted rarity survives even if the fresh chance table guarantees
another tier.

Normal generation seeds at most one replacement. Vacancy rescue may add more;
there is no quota inferred from the total number of ordinary candidates.
Only selection replaces the occupant. Its folded level transfers to the new
trait, including non-Pom replacements, before the exchange level bonus.

Hymn takes precedence over the normal roll and forced Common. When it seeds a
swap, every replacement alternative on that screen—including vacancy
rescues—receives its +2 level benefit. Closing the screen consumes the pending
use once, not once per alternative (`UpgradeChoiceLogic.lua:320–331,1134–1142`).
Without a seeded swap, the failed attempt does not spend that use.

### Final rescue, Denial and zero-valued entries

Effective Denial disables the final rarity rescue; it does not merely make
exhaustion arrive sooner. With Denial off, each rescue position starts from
Common and the last nonempty rarity bucket with a present truthy chance entry
wins, without calling `RandomChance`. Lua numeric zero is truthy.

Ordinary `GetRarityChances` creates zero entries for rarity keys
(`RoomLogic.lua:2140–2143`). Forced Common clears the table; `BlockRarities`
can subsequently reinsert a zero-valued entry. Absent and present-zero remain
different. Short or empty screens are supported only after all applicable
stages can terminate there.

### Trial of the Gods

Trial's `BlockRarities = { Duo = true }` writes a zero Duo chance. Most Duos
also inherit `SynergyTrait.GameStateRequirements`, which excludes Devotion
(`TraitData.lua:869–875`), so they never enter Trial buckets.

Five Duos replace that inherited requirement table:

| Identity                    | Own table                |
| --------------------------- | ------------------------ |
| `ApolloSecondStageCastBoon` | `TraitData_Duo.lua:527`  |
| `GoodStuffBoon`             | `TraitData_Duo.lua:757`  |
| `SuperSacrificeBoonHera`    | `TraitData_Duo.lua:965`  |
| `SuperSacrificeBoonZeus`    | `TraitData_Duo.lua:1004` |
| `SelfCastBoon`              | `TraitData_Duo.lua:1297` |

`DeepInheritData` (`RunData.lua:1390–1417`) does not merge these child tables.
Their own current-state and linked requirements remain, but not the inherited
Devotion exclusion. With Denial off, they can survive the final zero-chance
rescue. A native-helper probe produced Glorious Disaster this way. This does
not permit all Duos in Trials, bypass prerequisites, or enable a normal Duo
roll. Catalog requirements preserve the resolved source facts; the engine
needs no five-trait exception switch.

### Screen rerolls

A screen reroll (`RerollBoonLoot`, `UpgradeChoiceLogic.lua:707-718`) runs the
whole `SetTraitsOnLoot` again with the previous screen's final chance table
(`BoonRaritiesOverride`, room and other bonuses ignored, so every screen uses
the first screen's chances) and one random item of the shown screen in
`ExclusionNames`. The ban lasts one generation and is applied after seeding
(`TraitLogic.lua:1846-1856`) and to every rarity bucket (`:1892-1900`): a
banned seed is dropped without a substitute and its vacancy is filled; every
other stage, including the replacement and linked rolls and Hymn's seed, runs
again. The replacement rescue reads the unpruned core list (`:1949-1961`), so
an otherwise exhausted screen may re-offer the banned exchange; this and the
rest of the rule are read from source, not yet exercised in game. Hence screen
n is legal iff some item of screen n-1 bans to a legal first screen; the same
item may return at another rarity, and a screen may shrink. `BlockReroll` is
recomputed false after any exclusion (`:1993-2000`), so only the first reroll
can be refused: a loot without `PriorityUpgrades` (Hermes, Athena, Dionysus,
Artemis, Hades) refuses its first reroll once every fresh trait is on show,
while an Olympian's declared core list keeps `chosenPriorityTraits` nonempty.
The reroll button reads only `BlockReroll` and the cost
(`UpgradeChoiceLogic.lua:225-262`), so a Fallback Gold screen
(`UpgradeChoiceLogic.lua:147-149`) is rerollable too, for example under Denial
when a failed Duo or Legendary check leaves those boons in their buckets; it
bans only the Gold row, which no generation draws.
NPC loot runs the same `SetTraitsOnLoot` with no cores, exchanges or linked
seeds, so a reroll is possible only with four or more fresh traits and every
rerolled NPC screen still shows three. The n-th reroll of one loot costs n
(`InteractLogic.lua:1311-1349`). Chaos rerolls reach
`SetTransformingTraitsOnLoot` before the exclusion, so each Chaos screen is an
independent redraw. A Pom level screen is forced Common and fills only from
the Common bucket (`TraitLogic.lua:1928,1973`), so Duo- and Legendary-only
boons are never level targets; a Pom reroll bans one shown boon, and with
three or fewer levellable boons nothing is left and the reroll is refused.
The run record keeps only the final screen of each loot.

## Generation position and option rebuild

Source anchors in this section were read on 2026-09-24.

### Options are built when the loot is created

`CreateLoot` (`RoomLogic.lua:2240–2300`) calls `RandomSynchronize` (`:2242`)
and `SetTraitsOnLoot` (`:2266`) immediately. `CreateBoonLootButtons` reuses
the stored `UpgradeOptions` and regenerates only when they are nil
(`UpgradeChoiceLogic.lua:117–121`); regeneration recomputes rarity chances as
well (`SetTraitsOnLoot` calls `GetRarityChances`, `TraitLogic.lua:1776`).

| Carrier                                 | Options built                                                                                         | Source                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Ordinary room reward                    | `SpawnRoomReward`, the last event of the encounter's `UnthreadedEvents`, before `EndEncounterEffects` | `EncounterSets.lua:446–452`; `RoomLogic.lua:1919,1931`; `RewardLogic.lua:368–389` |
| Ship-wheel reward                       | `SpawnRoomReward` after that wheel's combat                                                           | `EncounterSets.lua:482–489`                                                       |
| Fields cage rewards (main and optional) | one `SpawnRewardCages` call at room setup, before any cage combat                                     | `RoomLogic.lua:5683–5733`                                                         |
| H miniboss reward                       | before combat                                                                                         | `EncounterSets.lua:464–466`; `RoomLogic.lua:5758–5768`                            |
| Devotion pair / spurned loot            | before combat / at the post-combat `SpawnRoomReward`                                                  | `EncounterLogic.lua:1682–1698`; `RewardLogic.lua:395–397`                         |
| World Shop loot                         | room entry (`SpawnStoreItemsInWorld`)                                                                 | `StoreLogic.lua:596–615`                                                          |
| Blind Box (`BlindBoxLoot`) god loot     | created and opened in one state at unwrap                                                             | `UnwrapRandomLoot`, `StoreLogic.lua:1334–1363`                                    |
| Echo Gold duplicate                     | `RemoveStoreItem` from `UseLoot`, copying the purchased loot's name, before the source screen opens   | `InteractLogic.lua:649`; `StoreLogic.lua:361–370`                                 |
| Reward Reward Reward loot               | inside the Echo screen's selection                                                                    | `EchoLastReward`, `EventLogic.lua:1537`                                           |
| Field NPC and Story screens             | no `CreateLoot`; options start nil and are built at interaction                                       | `UpgradeChoiceLogic.lua:119–121`; `EventLogic.lua:954–1624`                       |

`EndEncounterEffects` runs for every cage encounter (its guard accepts
`MapState.EncounterOverride`, `RoomLogic.lua:2928`), and `CheckChamberTraits`
follows the curse-expiry loop within it (`:2965–2969`).

### The contacts that touch stored options

A search for `UpgradeOptions = nil` finds four run-reachable sites:

| Contact                                                | Effect                                                                                                                                                                                                                                                                                                                                                                | Source                                       |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Any upgrade screen closes (`CloseUpgradeChoiceScreen`) | After the selection and its Yarn/Ordinary/Rejected/Hymn consumption (`:1124–1142`), every other live loot in the room is rebuilt at once: `RandomSynchronize`, rarity chances recomputed, options nil, then `SetTraitsOnLoot(item)` without arguments, so `BlockRarities` is not reapplied                                                                            | `UpgradeChoiceLogic.lua:1144–1153`           |
| `AddRarityToTraits`                                    | Nils every live loot unconditionally, even with no promotable trait; regenerated at open. Called by `CheckChamberTraits` whenever a `RoomsPerUpgrade.Rarity` interval hits (Steady Growth, `TraitData_Demeter.lua:1894`), by the fountain-rarity keepsake behind `HasRarifiableTraits` (`InteractLogic.lua:769–773`), and by Hera's supercharge inside its own screen | `TraitLogic.lua:2919,3044–3050`              |
| Transcendent Embryo interval in `CheckChamberTraits`   | Nils every live loot under `transformBlessing`, outside `if oldBlessing`, so even with no blessing to transform                                                                                                                                                                                                                                                       | `TraitLogic.lua:2935–2962`                   |
| Nemesis trade sale (`TradeDoExchange`, `SellTrait`)    | Nils every live loot; regenerated at open                                                                                                                                                                                                                                                                                                                             | `TradeLogic.lua:181–194`; `NPCData.lua:5766` |

The three remaining sites (`EventLogic.lua:650,657`, `InteractLogic.lua:722`)
serve `SpawnAllLoot` and `RespawnAfterUse`, reached only from
`RoomDataTest.lua:213`.

Every upgrade screen closes through `CloseUpgradeChoiceScreen`, including
Hammer, Pom, Chaos and every NPC screen opened through
`OpenUpgradeChoiceMenu`. Fallback Gold is a row of that same screen
(`UpgradeChoiceLogic.lua:149–150`). The Concave Stone residual is granted
inside `HandleUpgradeChoiceSelection` (`:1002–1023`), so it shares the one
close. Spell Drop screens close through `AcceptAndCloseSpellScreen`
(`SpellScreenLogic.lua:325–354`) and rebuild nothing.

Everything else is silent. Level changes never touch options
(`AddStackToTraits`, `TraitLogic.lua:2482`; `IncreaseTraitLevel`, `:2533`),
including the random-stack consumable `UseStoreRewardRandomStack`
(`ConsumableData.lua:788`) and Hera's `CreditMissingStacks`
(`TraitData_Hera.lua:2040`). Trait removal never does (`RemoveTraitData`,
`:1221`): the Anvil's `ChaosHammerUpgrade` (`:2573`) calls only
`RemoveWeaponTrait`, `AddTraitToHero` and `InvalidateCheckpoint`, which is the
save checkpoint (`RunLogic.lua:2698`), and Echo's double-shop consumption ends
in `RemoveTraitData` through `UseHeroTraitsWithValue` (`:430`). The Purging
Pool's `HandleSellChoiceSelection` only removes the trait and pays
(`SellTraitLogic.lua:327–329`). Chaos curse maturation (`RoomLogic.lua:2941–
2997`; `TraitLogic.lua:1304–1334`), Dream essences and `ElementalBoost`,
consumables, Well purchases (`StoreLogic.lua` only reads `LootObjects`,
`:317,391`), keepsake swaps and Hex selection leave built options untouched.
`RoomsPerUpgrade.TraitStacks` has no shipped carrier.

Open-time `StackOnly` regeneration (`CreateBoonLootButtons`,
`UpgradeChoiceLogic.lua:122–131`: a Pom whose stored targets are no longer all
held) has no reachable trigger once an Echo duplicate is rebuilt at its source
screen's close. Echo boons are in no `LootData` or `FieldLootData`
`TraitIndex` (`IsGodTrait` is false, `TraitLogic.lua:1547–1560`), so consuming
Gold Gold Gold strands no target; Hammers are not Pom targets; Jeweled Pom
cleanup and Pool sales occur in rooms without loot; the Nemesis trade
invalidates anyway.

### Bounded unknowns

- **Loot flags persist across regeneration.** `SetTraitsOnLoot` only ever
  sets `ForceCommon`, `RarityBoosted` and `UseSwapTrait`
  (`TraitLogic.lua:1765–1779,1797–1800`); a rebuild or open-time regeneration
  never clears them, and the close reads them to spend Ordinary, Yarn and Hymn
  (`UpgradeChoiceLogic.lua:1124–1142`). An offer built under Ordinary and
  rebuilt after Ordinary expired would keep replacement disabled and try to
  spend Ordinary. The planner derives these from the context it evaluates.
- **Devotion's Duo block after a rebuild.** The close rebuild omits
  `BlockRarities`, so a spurned Devotion loot rebuilt by another screen in its
  room (for example a delayed Hermes delivery hosted at the same encounter
  end) would admit a Duo. The planner keeps `devotionNoDuo` for the whole
  reward. Unprobed.

## Vow of Denial

### Declaration and applicability

`BanUnpickedBoonsShrineUpgrade` has one rank. Its extracted `ChangeValue` is
two. `BaseLoot` declares `BanUnpickedBoonsEligible = true`; ordinary Olympian
loot inherits `BaseLoot`, and `HermesUpgrade` also inherits it.

Stack/Pom and Weapon/Hammer loot explicitly disable the flag. Field-NPC and
Story choice surfaces do not inherit this eligible BaseLoot contract. The
ordinary-screen Denial domain is therefore Olympian and Hermes trait offers,
including those reached through a Shop or Devotion rather than only room-door
rewards.

Chaos has its own transforming-screen Denial contact: unselected curses, not
blessings, are banned. The [Chaos audit](CHAOS_TRAIT_GAME_DATA_AUDIT.md#denial-bans-unselected-curses-not-blessings)
owns that separate provider rule.

### Selection effect

After the player chooses an eligible offer option,
`HandleUpgradeChoiceSelection` iterates the other displayed buttons and stores
up to the declaration's fixed two exact trait names in
`CurrentRun.BannedTraits`. Two is `MaxChoices - 1` for the fixed three-position
offer language; it is not a requested post-Denial offer width.

Consequences:

- a three-trait offer bans two traits;
- a two-trait offer bans one;
- a one-trait offer bans none; and
- Fallback Gold has no unselected trait options to ban.

`IsTraitEligible` rejects an exact banned trait key on later offers. The ban is
route-wide and provider-key specific: banning one Apollo trait does not ban a
different Apollo trait or an analogous trait from another giver.

Denial does **not** remove an already equipped trait. It changes future offer
eligibility only after a concrete displayed option is left unselected.

### Suppression by Circe

Black Night Banishment may disable Denial for the rest of the run. Once
disabled, new eligible selections do not add bans because the extracted Vow
value becomes inactive. Trait keys already written to
`CurrentRun.BannedTraits` remain banned; the scripts do not restore them when
the Vow is suppressed.

## Vow of Forfeit

### Declaration and per-biome counter

`BoonSkipShrineUpgrade` has one rank with `ChangeValue = 1`.
`CheckBoonSkipShrineUpgrade` compares the effective Vow rank with
`CurrentRun.BiomeBoonSkipCount`. On the first qualifying spawn in a biome it:

1. increments the counter;
2. creates `RoomRewardConsolationPrize`; and
3. returns that consumable instead of creating the requested loot source.

`EndBiomeRecords` resets `BiomeBoonSkipCount` to zero. The effect can therefore
replace one qualifying reward in every biome while the Vow remains effective.

### Qualifying acquisition path

The interception is called only from `RewardLogic`'s `SpawnRoomReward` cases
whose outer reward type is:

- `rewardType == "Boon"`; and
- `rewardType == "HermesUpgrade"`.

The authored door or generated replacement remains a Boon or Hermes reward.
At spawn time the Vow substitutes the consolation consumable, so no trait
offer is opened and no trait is acquired from that reward.

This spawn boundary is reached from ordinary rooms, Fields cages, Ship wheels,
and Artificer replacements. Ordinary room
completion calls `SpawnRoomReward` for its selected door reward. A selected
Thessaly Ship wheel reward is stored as the active encounter's room-reward
override, and `EncounterEventsShipsCombat` calls `SpawnRoomReward` after that
encounter. A picked Ship-wheel Boon or Hermes reward therefore qualifies;
unpicked wheel previews do not.

Fields `SpawnRewardCages` (`RoomLogic.lua:5683`) calls `SpawnRoomReward` for
each active `room.CageRewards` entry in `ipairs` order during room setup.
Therefore the first qualifying cage reward consumes the available Forfeit use
before any cage combat or pickup. Nonqualifying cages are skipped; later
qualifying cages spawn their real loot. Native random point selection changes
where each cage appears, not this reward-list order. The user confirmed in a
live game probe that one specific cage contains the Onion before acquisition;
choosing a different cage first does not move that substitution.

The room retains each original `CageRewards` offer, while the cage's `RewardId`
refers to its spawned reward object. `UseFieldsRewardFinder` reads the spawned
objects' icon fields. The Onion is not a presentation wrapper retaining its
original god identity. Planner generation must retain the original offer/bag
identity, fix the replacement on selected room entry, and settle the already
fixed object on pickup. Merely offering an unentered Fields room does not spawn
its cages or consume Forfeit.

Artificer first destroys the eligible minor object, consumes one use, and
chooses a `RunProgress` replacement while excluding Devotion and Spell Drop;
it then calls `SpawnRoomReward` with that selected replacement as
`RewardOverride`. An Artificer-selected Boon or Hermes reward therefore enters
the same `CheckBoonSkipShrineUpgrade` branch, consumes the biome's Forfeit use,
and spawns `RoomRewardConsolationPrize` instead.

`CheckBoonSkipShrineUpgrade` registers the consolation object in
`MapState.RoomRequiredObjects`. Artificer's caller restores requiredness when
the destroyed source was required but never removes the new object's own
required registration when the source was optional. An Artificer-generated
consolation object is therefore still required. The caller separately copies
the destroyed source's `CanDuplicate` value onto a duplicable replacement, so
Sea Star support remains constrained by the converted source's duplication
capability.

The generic Shop `GiveLoot` path does not call
`CheckBoonSkipShrineUpgrade`. Devotion is structurally separate even though it
is a door reward and both outcomes are god trait screens: its pre-combat pair
and post-combat spurned reward call `GiveLoot` directly under the outer
`Devotion` lifecycle. Forfeit therefore does not consume its biome trigger or
replace those offers. Pom, Hammer, NPC, and Story traits likewise do not enter
the qualifying switch cases.

### Suppression by Circe

Black Night may disable Forfeit. The comparison uses the effective rank from
`GetNumShrineUpgrades`, so a disabled Vow does not intercept later room
rewards. A skip already consumed earlier in the biome remains historical; no
trait offer is restored retroactively.

### Biome coverage and planner spawn contacts

The planner decides Forfeit where the game does: at each qualifying
`SpawnRoomReward`, so the first Boon or Hermes room-reward spawn of the biome
takes the use, whichever host spawns it. This is one Forfeit policy with
different spawn contacts, not one policy per biome. The one planner
difference: an Opening reward the room does not create at encounter start is
decided at its pickup, which no door generation separates from the native
spawn ([Trait Offers](../../design/TRAIT_OFFERS.md#fear-and-reward-settlement)).

| Biome / surface | Native reward path                                                                                                                                    | Planner spawn contact                                                                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| F               | Opening and ordinary encounters call SpawnRoomReward.                                                                                                 | The encounter's end; an Opening reward at its pickup.                                                                                                 |
| G               | Ordinary incoming rewards, including qualifying rewards after detours.                                                                                | The encounter's end; door generation only previews.                                                                                                   |
| H combat cages  | All active cage objects spawn in list order during room setup.                                                                                        | Selected room entry, in cage-list order; pickup reuses that outcome.                                                                                  |
| H minibosses    | One locked reward spawns before combat and unlocks afterward.                                                                                         | That encounter's start.                                                                                                                               |
| H other rooms   | Ordinary incoming rewards qualify; FieldsOptionalRewards contains no natural Boon/Hermes.                                                             | The encounter's end; an optional's Artificer replacement at its conversion.                                                                           |
| I               | TartarusRewards includes Boon; ClockworkGoal does not qualify.                                                                                        | The encounter's end, not goal completion.                                                                                                             |
| N               | Hub generates offers; entered rooms spawn rewards. Side-room stores have no natural Boon/Hermes.                                                      | Each entered room's spawn in visit order, not board order. Restores do not replay consumption or reset the use; side-room Artificer remains eligible. |
| O ships         | Selected wheel reward spawns after combat. WaitForNextEncounterReady waits for required objects and reward screens before continuing.                 | The picked reward after its phase's combat; unpicked offers only preview.                                                                             |
| O other rooms   | Ordinary incoming reward path; empty intro does not qualify.                                                                                          | The encounter's end.                                                                                                                                  |
| P               | GeneratedP_PreCombat overrides the reward to Empty; rewarded combat supplies the incoming reward. HeraclesCombatP can replace the encounter sequence. | One incoming reward spawn, not one opportunity per phase.                                                                                             |
| Q               | Qualifying ordinary rewards use SpawnRoomReward; shop purchases and boss drops do not qualify merely by being rewards.                                | The encounter's end; purchases never qualify.                                                                                                         |

Source anchors: `EncounterSets.lua:446–490` (ordinary, H miniboss and Ship
sequences); `RoomLogic.lua:1368` (WaitForNextEncounterReady), `:1466` (wheel
reward override), `:5758` (SpawnRewardCagesMiniboss);
`EncounterData_MiniBoss.lua:260,331` (both H bindings);
`EncounterData_Generated.lua:1182` (P preliminary Empty reward);
`EncounterData_Heracles.lua:168` (Heracles P). Catalog stores mirror the
nonqualifying N side-room and H optional reward domains. Fountain rewards
also spawn early through HealthRestore start events in EncounterData_Unique;
early spawn alone does not warrant another planner timing mechanism.

Artificer's replacement is decided at its conversion. In Fields, converting
an optional minor reward into a boon before collecting the cage Onion cannot
produce a second Onion: entry has already consumed Forfeit. The later cage
pickup does not consume again. Merely tagging the cage while leaving the
counter available would be incorrect.

## Planner disposition

The engine asks whether a complete authored initial screen has one supported
construction path against its one exact generation-time context. It
does not combine evidence from different histories or require a particular
random seed. Row eligibility, generation feasibility and selected acquisition
effects are separate questions.

Each offer's generation context follows the contacts above: creation, one
rebuild per completed upgrade screen in the room, and deferred regeneration at
open after any of the three invalidating operations. The
[Trait Offers](../../design/TRAIT_OFFERS.md#generation-time-context) owns
the engine rule. The H miniboss reward is anchored at its encounter's start,
before that encounter's own start effect (Fig Leaf), because both H
miniboss encounters declare that they create the room reward before combat
(`EncounterData_MiniBoss.lua:266,337`).

Olympian/Hermes outcomes contain one to three distinct traits or mutually
exclusive Fallback Gold. Empty and short outcomes obey terminal-stage rules,
not ordinary/high-tier/replacement count quotas. A rerolled screen follows the
same algorithm with one item of the previous screen banned (see
[Screen rerolls](#screen-rerolls)). Other provider families and Echo replay do
not inherit it.

Denial records actual unselected keys; Forfeit substitutes a concrete required
Onion before the affected trait lifecycle begins. Original reward/bag evidence
remains intact. Neither effect changes the initial generation envelope.
Chaos Rejected (`RestrictBoonChoices`) blocks a displayed row without changing
generation and is not conflated with exhaustion; the
[Chaos audit](CHAOS_TRAIT_GAME_DATA_AUDIT.md#curse-inventory-and-clocks) owns it.
