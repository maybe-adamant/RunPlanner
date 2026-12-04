# Boon Screen Build Model

## Objective

Every trait-offer screen (god, Hermes, Pom, Hammer, Chaos, NPC) is judged
against the **build in force when its pickup is opened**, from three explicit
inputs combined by one rule that mirrors the game's `SetTraitsOnLoot`. The
close of that screen spends its one-use charges from the same build's flags.
The planner authors outcomes; the engine judges the authored screen against
that build's domain. It does not roll dice. Today every source assembles its
own `TraitOfferSourceContext`, so room facts and build arguments are applied
in some sources and not others. That inconsistency is the defect family this
plan closes.

Game facts below are read from `1GameData/Scripts` (2026-12-03/04). Anything
not traced is marked **UNVERIFIED**.

## Settled with the owner (2026-12-04)

- **No delivery into an Anomaly.** A delivery can never reach one: no Dream
  Dive has an Anomaly (`RoomData.lua:609-646`), and Shrines exist only on the
  surface. The reachable cross-cases are a delivery into a Trial room and
  into a miniboss room.
- **World Shop items are live loot.** Shop-room closes rebuild them. This
  includes the Travel Deal restock and the Echo DoubleShop copy, both freshly
  spawned pickups.
- **Split the Devotion fact.** It becomes a room fact plus a spawn argument.
  §1e works out Fields and ships, where the room fact never applies.
- **Echo replay and Gorgon stay provider-specific.**
- **Land before schema 105 ships.**

## Corrections to the brief

1. **The Pool sale at `TradeLogic.lua:191` is the Nemesis trade sale.** A
   Purging Pool sale touches no loot (`SellTraitLogic.lua:327-329`).
2. **The 32-Duo block is a room fact.** It reads
   `CurrentRun.CurrentRoom.ChosenRewardType` (`TraitData.lua:868-874`). The
   engine instead derives it from the offer's reward type and merges it with
   the spawn argument `BlockRarities = { Duo }`.
3. **The last-resort pass needs a present chance entry.** It walks
   `RarityRollOrder` (`TraitData.lua:713`), and the last rarity with a
   **present** chance entry (zero counts) and a non-empty bucket wins
   (`TraitLogic.lua:1963-1991`). Forced Common empties the table.
   `BlockRarities` writes present zeros (`:1781-1785`). The pass is skipped
   under Denial (`:1964-1965`). The engine already models all three passes
   (`initial-composition.ts` about `:334-372`, `:574-603`).
4. **Loot flags are sticky; `BlockRarities` is not.**
   - `CreateLoot` stores `IgnoreRoomRarityBonus` (`RoomLogic.lua:2255`).
   - `SetTraitsOnLoot` ORs the three ignore flags into the loot and copies an
     argument override onto it (`TraitLogic.lua:1770-1775`).
   - It also only ever sets `ForceCommon`, `RarityBoosted` and
     `UseSwapTrait` to true (`:1767,1778,1799`).
   - Only `BlockRarities` and `ExclusionNames` live in the arguments alone.

## 1. Native build inventory

`SetTraitsOnLoot(loot, args)` (`TraitLogic.lua:1760`) is the one builder.
Chance tables come from `GetRarityChances` (`RoomLogic.lua:2126`), and rows
from `IsTraitEligible` (`RunLogic.lua:99`) through `GetEligibleUpgrades`
(`UpgradeChoiceLogic.lua:899`). Every build reads `CurrentRun.CurrentRoom`.
Loot is only built in the room it lies in.

`CreateLoot` puts every loot in `LootObjects` (`RoomLogic.lua:2280`). This
includes loot that is not yet usable (`UseableOff`). Required loot also goes
into `MapState.RoomRequiredObjects` (`:2278`).

### 1a. Spawn builds (`CreateLoot` calls `SetTraitsOnLoot(loot, args)`, `RoomLogic.lua:2266`)

| Producer                                         | Site                                                   | Arguments / flags that matter                                                                                   |
| ------------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Room reward Boon / Hermes / Pom / Hammer / Trial | `RewardLogic.lua:359-393` (`SpawnRoomReward`)          | none                                                                                                            |
| Trial pair (pre-combat)                          | `EncounterLogic.lua:1686,1692`                         | `BlockRarities={Duo}`                                                                                           |
| Trial spurned god (post-combat)                  | `RewardLogic.lua:396`                                  | `BlockRarities={Duo}`; `ExchangeOnlyFromLootName` is read nowhere (dead)                                        |
| Fields cages                                     | `RoomLogic.lua:5700`, made unusable at `:5709`         | none (§1e)                                                                                                      |
| Fields optional rewards                          | `RoomLogic.lua:5735`                                   | none; the store holds no trait loot (`LootData.lua:1811`), but its meta drops can be converted by the Artificer |
| Ship wheel reward                                | `EncounterSets.lua:481-488` (`SpawnRoomReward`)        | none (§1e)                                                                                                      |
| Artificer conversion                             | `GiftLogic.lua:22-29`                                  | none                                                                                                            |
| World Shop god / Hermes item                     | `StoreLogic.lua:631,656`                               | item `BoonRaritiesOverride` (boosted, `:166,194,212`)                                                           |
| Travel Deal restock                              | `StoreLogic.lua:404` (thread) then `RestockWorldItem`  | the same as a shop item; spawned during the triggering purchase, before the bought screen closes                |
| Echo DoubleShop copy (Gold duplicate)            | `StoreLogic.lua:367`                                   | no item override (it is used only to find the row, `:335-340`)                                                  |
| Shrine delivery (countdown, flush)               | `TraitLogic.lua:1342`, mark at `:1347`                 | the spawn reads the room override; the sticky ignore-room flag is set **after** the build                       |
| Shrine rush                                      | `SurfaceShopLogic.lua:533`                             | never marked                                                                                                    |
| Mystery Box god                                  | `StoreLogic.lua:1340`                                  | inherits the box's ignore-room flag                                                                             |
| Sea Star copy                                    | `UpgradeChoiceLogic.lua:1057`                          | fresh loot; created before the close loop                                                                       |
| Echo last reward                                 | `EventLogic.lua:1557`                                  | fresh loot; built inside the Echo screen                                                                        |
| Nemesis trade loot                               | `TradeLogic.lua:219`                                   | `getOption` fields only                                                                                         |
| Hermes in person (first meeting)                 | `EventPresentation.lua:3625`; `NPCData_Hermes.lua:271` | none; profile-gated story, engine coverage **UNVERIFIED**                                                       |

### 1b. Rebuilds and resets

| Trigger                           | Site                                          | Effect                                                                                                                                 |
| --------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Any upgrade screen closes         | `UpgradeChoiceLogic.lua:1144-1153`            | after that screen's spends (§1f), every live loot in the room is rebuilt with no arguments: sticky flags kept, `BlockRarities` dropped |
| Steady Growth interval            | `TraitLogic.lua:2919` → `:3044-3050`          | options set to nil, rebuilt at open                                                                                                    |
| Fountain-rarity keepsake          | `InteractLogic.lua:769-773`                   | the same                                                                                                                               |
| Transcendent Embryo interval      | `TraitLogic.lua:2953-2961`                    | the same, even with no blessing to change                                                                                              |
| Nemesis trade sale                | `TradeLogic.lua:186-194`                      | the same                                                                                                                               |
| Open with options nil             | `UpgradeChoiceLogic.lua:119-121`              | rebuild with no arguments: NPC and Story screens, and loot set to nil above                                                            |
| Pom open with a stale target list | `UpgradeChoiceLogic.lua:122-131`              | no reachable trigger (the Pool and Well unlock with the exits, `RoomLogic.lua:3871,4055-4069`)                                         |
| Screen reroll                     | `UpgradeChoiceLogic.lua:714`                  | the previous final chances are frozen, ignore-all and ignore-room are set (sticky), and one shown item is banned                       |
| Hera supercharge, Latest Model    | `TraitLogic.lua:2825`; `PowersLogic.lua:3706` | set to nil inside a screen, then superseded by that screen's close                                                                     |

**Where the room-count effects fire.** Steady Growth and the Embryo fire in
`CheckChamberTraits` (`RoomLogic.lua:3002`). It runs inside
`EndEncounterEffects`, after the encounter's events (`:1919-1931`), for the
room's encounter **or** `MapState.EncounterOverride` (`:2928`). A due Shrine
delivery is removed in the same block (`UsesAsEncounters`,
`TraitData.lua:1003-1004`; `RoomLogic.lua:2965`). It therefore spawns before
`CheckChamberTraits`, which then marks it stale.

**Chaos curse maturation and blessing grants.**

How a Chaos pair works: a curse carries its blessing in `OnExpire.TraitData`
(`UpgradeChoiceLogic.lua:351-354`). When the curse is removed, the blessing
is added (`TraitLogic.lua:1315-1319`, `AddTraitData`).

`LootObjects` is the current map's loot. It is cleared on every map load
(`RoomLogic.lua:181-193`), and only four sites touch it: the close loop and
the three set-to-nil sites above. Curse removal and blessing grants
(`RemoveTraitData` `TraitLogic.lua:1221`, `AddTraitData` `:873`,
`AddRandomChaosBlessing` `PowersLogic.lua:4878`) touch no loot. Each case
below therefore reaches unopened loot only through its next build.

| Event                                                                                                                                     | Where it fires                                                                                                                                                           | Effect on loot already on the floor                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Encounter-counted curse expires (`ChaosCurseRemainingEncounters`, `TraitData_Chaos.lua:11-21`: most curses)                               | `EndEncounterEffects`: the count drops at `RoomLogic.lua:2965`, removal and blessing grant at `:2997`, before `CheckChamberTraits` (`:3002`); also per Fields cage fight | **Silent.** Built options keep the old odds. The new blessing, for example Favor (`ChaosRarityBlessing`, `TraitData_Chaos.lua:172-205`, a permanent `RarityBonus` with no god-loot filter), enters the loot's **next** build: a later close rebuild, or the open rebuild when a Steady Growth or Embryo interval at the same encounter end marks it stale                                                                            |
| Ordinary (`ChaosCommonCurse`) or Rejected (`ChaosRestrictBoonCurse`) spends its last use                                                  | at a screen's close (`UpgradeChoiceLogic.lua:1124-1133`), before the rebuild loop (`:1144`)                                                                              | the curse expires and its blessing is granted **inside** the close, so the same close's rebuild of every live loot already reads it (unforced, with the new bonus)                                                                                                                                                                                                                                                                   |
| `ChaosHiddenRoomRewardCurse` (`UsesAsRooms`)                                                                                              | `LeaveRoom` (`RoomLogic.lua:4264`)                                                                                                                                       | none: the room's loot is gone, and the next room's spawns read the blessing                                                                                                                                                                                                                                                                                                                                                          |
| Transcendent Embryo interval (`RandomBlessingKeepsake`, `TraitData_Keepsake.lua:1916-1960`, `RoomsPerUpgrade.TransformBlessing`, 8 rooms) | `CheckChamberTraits` at encounter end (`TraitLogic.lua:2924-2961`)                                                                                                       | the old `FromChaosKeepsake` blessing is removed and a random one added (`:2939-2947`). Every alive loot then gets chances recomputed (unless forced Common) and options set to nil (`:2953-2961`). The recomputed chances are discarded at open, when `SetTraitsOnLoot` computes them again (`TraitLogic.lua:1775`). So this is the **same as Steady Growth**: an open rebuild with no arguments that reads the new blessing's bonus |
| Embryo equipped (`ChaosBlessingBonus`, `PowersLogic.lua:4869-4876`), at route start or a Postboss rack                                    | at keepsake equip                                                                                                                                                        | silent; the next build reads it                                                                                                                                                                                                                                                                                                                                                                                                      |

So a Chaos rarity blessing changes the odds of a pickup still on the floor
only through a later build in force: close, open after an interval, or
reroll (which freezes whatever chances the opened build had). It is never an
immediate change, and it is never "only the next spawn". This is the Yarn
mechanism's mirror: Yarn is a temporary `RarityBonus` read at each build and
spent at a close, while Favor is a permanent one read at each build.

Test-only or dead: `SpawnAllLoot`/`RespawnAfterUse`,
`ForcedReward.ForcedUpgradeOptions` (`RewardLogic.lua:375-378`) and
`BonusLootAmount` (`:384-389`).

### 1c. What one build reads

**Rarity** (`IsRarityForcedCommon`, `RoomLogic.lua:2093-2124`, then
`GetRarityChances`):

1. **Forced Common** empties the table. The causes are:
   - the room's first-run flag (`:2095`);
   - the exact names `StackUpgrade` or `WeaponUpgrade` (`:2101-2105`);
   - `BoonData.ForceCommon`;
   - `ChaosCommonCurse` (Ordinary) on god or shop-god loot without
     `BlockForceCommon` (`:2119-2121`).

   `ForceCommonWithoutCurse` is the same check with the curse ignored
   (`TraitLogic.lua:1768`). `AllowRarityOverride` is dead.

2. **Base table by exact name** (`:2131-2143`), zero-filled.
3. **Room override** key by key, unless ignore-room is set (`:2145-2149`);
   otherwise the item override (`:2150-2155`).
4. **Bonuses** unless ignore-all is set (`:2156`). Under ignore-temp, only
   unlimited bonuses count.
5. **`BlockRarities` zeros** (`TraitLogic.lua:1781-1785`).

**Eligibility.** `IsTraitEligible` checks `MaxAmount`, the Legacy and
Elemental gates, previously picked, bans and the trait's
`GameStateRequirements`. The room facts it reads:

- `BlockGiftBoons`: Anomaly rooms and `C_Boss01`. It bars
  `MoneyMultiplierBoon`, `RoomRewardBonusBoon` and `PlantHealthBoon`
  (`TraitData_Hermes.lua:184-187`, `TraitData_Poseidon.lua:2063-2068`,
  `TraitData_Demeter.lua:1822-1825`).
- `ChosenRewardType ~= Devotion`: the 32 `SynergyTrait` Duos.
- `ForceLootTableFirstRun` (`TraitLogic.lua:1794`).

**Pom (`StackOnly`) loot.**

- **Targets.** They pass the same `IsTraitEligible`, with bans allowed
  (`UpgradeChoiceLogic.lua:926-929`). Rich Soil is never a target in an
  Anomaly.
- **The pick ignores rarity.** It raises the target's level by
  `lootData.StackNum` (`UpgradeChoiceLogic.lua:959-961`), so option rarity
  never changes the outcome.
- **Rarity decides only which bucket a target is drawn from** in the fill
  passes.
  - Exact `StackUpgrade` is forced Common. Its table is empty, so all three
    passes draw only from the Common bucket (`TraitLogic.lua:1928-1946,1975-1987`).
  - `StackUpgradeBig` and `StackUpgradeTriple` (`LootData.lua:196-205`) are
    not forced. They roll on `BoonData` chances with the room override and
    bonuses, so Rare and Epic buckets can win.
- **Probe result (2026-12-04, catalog).** No Pom-eligible trait (core god,
  ranked, not `BlockStacking`) lacks a Common rarity. Duo and Legendary bases
  are `BlockStacking` (`TraitData.lua:878,830`). Hermes boons are not god
  loot (`LootData_Hermes.lua:7`).
- **So the target domain is the same for every Pom.** Rarity on a Pom screen
  is display only. The one real consequence of Big and Triple is a **spend**:
  they set `RarityBoosted`, and their close spends a Yarn use (§1f).

### 1d. Real cases the rule must decide

| Case                                                                       | Build in force at open                                    | What the engine gets wrong today                                                                                 |
| -------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Artificer replacement in an Anomaly (Hermes screen)                        | spawn, Anomaly room                                       | Quick Buck is offered: the Artificer context omits `blockGiftBoons` (`acquisition-point-reached.ts` near `:668`) |
| Pom in an Anomaly holding Rich Soil                                        | spawn                                                     | Rich Soil is offered as a target: targets read history only (`history/upgrades.ts:72`)                           |
| Trial spurned god after Steady Growth or Embryo lands at the encounter end | open rebuild with no arguments                            | the five Duos are refused: `devotionNoDuo` is held for the whole reward                                          |
| Trial spurned god after a delivery screen closes                           | close rebuild with no arguments                           | the same                                                                                                         |
| Trial god fallback Duo (Denial off)                                        | spawn with `BlockRarities`                                | correct; keep the witness                                                                                        |
| Delivered god boon into a Trial room                                       | spawn, then any rebuild                                   | the 32 Duos are allowed                                                                                          |
| Delivered boon into a miniboss room                                        | spawn reads the room override; rebuilds read item or base | correct only through `deliveryTraitContext`                                                                      |
| Gold duplicate or Sea Star copy of a boosted or Trial source               | fresh spawn, then the source's close rebuild              | inherits the source's `traitContext`                                                                             |
| Unbought World Shop boon, restock or DoubleShop copy after a shop close    | close rebuild                                             | judged at purchase-time state (no pending record)                                                                |
| Big or Triple Pom opened with Yarn held                                    | spawn (`RarityBoosted`)                                   | Yarn is not spent (§1f)                                                                                          |

### 1e. Fields and ship rooms

**Fields.** A typical room has 2-3 cages and some optionals:

1. **Entry.** `SpawnRewardCages` runs in the room's `StartUnthreadedEvents`
   (`RoomDataH.lua:2178`), before any cage fight.
   - Each cage's reward is created in cage order with `SpawnRoomReward`
     (`RoomLogic.lua:5689-5710`). That is a spawn build in the Fields room,
     with no arguments, at the entry state.
   - The loot is made unusable (`:5709`) but is in `LootObjects`, alive and
     required.
   - The optionals follow (`:5716-5741`). They are not trait loot.
   - A delivery due here spawns as its own loot.
2. **Opening a cage** (`StartFieldsEncounter`, `EncounterLogic.lua:2905-2948`)
   only makes its loot usable (`:2942`). It is not a build.
3. **Each cage fight's end** runs `EndEncounterEffects`, because the fight is
   `MapState.EncounterOverride` (`EncounterLogic.lua:2923`;
   `RoomLogic.lua:2928`).
   - Due deliveries spawn there, then `CheckChamberTraits` runs. A Steady
     Growth or Embryo interval marks **every** live loot stale: the caged
     ones, the freed ones and deliveries.
   - The chamber counter advances once per cage fight
     (`TraitLogic.lua:2892`), so one Fields room can land several intervals.
4. **Each screen closed in the room** (a cage's boon, Pom or Hermes, a
   delivery, a Sea Star copy) rebuilds every still-unopened cage loot and
   delivery.

A cage's build in force at its open is the latest of: its entry spawn, the
last close in the room, or an open rebuild if an interval came after that
close. The cages are the rooms with the most rebuilds.

- **The engine already does most of this.** It spawns cage loot at entry
  (`lifecycle-transitions/room-entered.ts:130-148` via `settleRewardSpawn`)
  and applies the room's closes and stales to those records. The gaps are
  argument and flag handling and the room facts, not the sequence.
- **The Devotion fact never applies in Fields.** `BaseH` declares
  `IneligibleRewards = { "Devotion" }` (`RoomDataH.lua:328`), and cage
  rewards are drawn from copies of the door room (`RoomLogic.lua:3966-3976`).
  So neither the room nor a cage is ever Devotion. There is no H Trial room
  (`DevotionEncounters` is commented out, `RoomDataH.lua:327`). A cage
  door reroll (`InteractLogic.lua:1449-1462`) acts on the door before entry.

**Ships** (`EncounterEventsShipsCombat`, `EncounterSets.lua:474-489`). Per
phase:

1. `ShipsEncounterSetup` (`RoomLogic.lua:1375-1455`) draws each wheel's
   reward onto the wheel's own table (`:1429-1432`). The draw is the
   planner's wheel offer, not a loot.
2. The pick (`UseShipWheel`, `RoomLogic.lua:1464-1468`) sets the encounter's
   `EncounterRoomRewardOverride` and `CurrentRoom.Reward`. It never sets
   `CurrentRoom.ChosenRewardType`.
3. After combat, `SpawnRoomReward` spawns the phase's loot: a spawn build
   with no arguments.
4. `WaitForNextEncounterReady` (`RoomLogic.lua:1369-1373`) blocks until no
   required object and no screen remain open. Only then does
   `EndEncounterEffects` run that phase's chamber effects and delivery spawn
   (`:1919-1931`).

Consequences:

- **A wheel loot is always opened before its own phase's effects.** Those
  effects never touch it.
- **Its build in force is its spawn**, unless another live loot's screen
  closes first. That loot is either a delivery spawned at the previous
  phase's end or at entry, opened after this phase's reward spawned, or a
  Sea Star copy. Such a close rebuilds the wheel loot with no arguments.
- **The reverse also happens.** A delivery spawned at phase k's end lies
  through phase k+1, so the wheel loot's close rebuilds it.
- **The Devotion fact never applies on a ship.** The wheels never write the
  room's chosen reward. A ShipCombat target has no incoming reward
  (`docs/biomes/O_GAME_RULES.md` outgoing-store table), and the O Trial is
  its own declaration (`RoomDataO.lua:12`).

### 1f. Close-time spends

`CloseUpgradeChoiceScreen` spends before its rebuild loop
(`UpgradeChoiceLogic.lua:1124-1142`, then `:1144`). The loot it closes is
`screen.Source`, and its flags are the sticky OR of every build since spawn.

| Charge                                                               | Spent when the closed loot has                                          | Site                                   |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------- |
| Ordinary, `ChaosCommonCurse` (`TraitData_Chaos.lua:1009-1016`)       | `ForceCommon` and not `ForceCommonWithoutCurse`                         | `:1124-1126` (one use)                 |
| Yarn, `TemporaryBoonRarityTrait` (`TraitData_Store.lua:282-299`)     | `RarityBoosted` and not `ForceCommonWithoutCurse`                       | `:1127-1129`; `TraitLogic.lua:430-442` |
| Rejected, `ChaosRestrictBoonCurse` (`TraitData_Chaos.lua:1095-1101`) | god or shop-god loot without `IgnoreRestrictBoonChoices`; no build flag | `:1131-1133`                           |
| Hymn, `LimitedSwapBonusTrait` (`TraitData_Store.lua:489-499`)        | `UseSwapTrait` and Hymn `Uses > 0`                                      | `:1134-1142`                           |

Three facts from the flags:

- **`RarityBoosted`** is set by every non-forced build without ignore-temp
  (`TraitLogic.lua:1777-1779`). Yarn is therefore spent by any such loot,
  even where its bonus does not apply because the bonus is god-loot only:
  Big and Triple Poms, and NPC screens without `IgnoreTempRarityBonus`
  (Chaos and Hades carry it, `LootData_Chaos.lua:16`, `NPCData_Hades.lua:20`).
  A loot built unforced and later rebuilt under Ordinary still spends Yarn.
- **`UseSwapTrait`** is set by any build that held Hymn and found exchange
  candidates (`:1796-1800`). A later rebuild, or a reroll screen without the
  exchange, still spends Hymn.
- **Ordinary sticks on the loot.** A loot spawned under Ordinary keeps
  `ForceCommon` after the curse expires. That spends nothing, because no
  `ForceCommon` trait is left. Ordinary's last use spent by screen A removes
  the curse **before** the rebuild loop, so B is rebuilt unforced, and it
  already reads Ordinary's matured blessing. Rejected's last use works the
  same way. The engine re-anchors after the charges. A slice 2 witness pins
  that the matured blessing is in that state (for example Favor from Ordinary
  raising B's Rare odds).
- **Favor and spends.** Favor's `RarityBonus` has no uses, so the close's
  `UseHeroTraitsWithValue("RarityBonus", true)` leaves it alone. It stops
  only at a trait with `RemainingUses` (`TraitLogic.lua:430-442`), so only
  Yarn is spent.

**What the engine does today.** In `coordinator.ts:1271-1287`:

- Yarn is spent when Yarn uses are held, the offer has boon rarity facts
  (Olympian, Hermes or a shop-aware giver, not forced) and no temporary
  suppression. All of this is judged on the current state, not the build's
  flags.
- Hymn is spent when Hymn was held at generation and at the close, and some
  screen of the chain showed an exchange.
- Ordinary follows the Chaos clock `godBoonScreens` (`consumeChaosGodScreen`,
  `:170-185`).
- Pom level resolutions spend nothing.

**How the engine treats Chaos maturation today.** It matches the native
classes:

- The Embryo interval is an invalidation (`transcendentEmbryoInterval`).
- Encounter-counted maturation is silent: it is a "Chaos clock" in
  `TRAIT_OFFERS.md`.
- Ordinary and Rejected uses spent at a close re-anchor through the screen
  completion.
- Favor enters every build through `arcanaAndFavorBoonRarityContributions`
  (`traits/offers.ts:165-190`) from the build's state.

The build-in-force model keeps all of this: a blessing is a state fact of
whichever build is in force. The only open point is Favor's scope. Natively
it is not god-loot only, so it also raises Hermes odds (the engine's
`hermes` provider is covered), Big and Triple Pom odds (display only, §1c)
and NPC odds where the NPC rolls rarity (**UNVERIFIED** in the engine).

Divergences: Big and Triple Pom Yarn; NPC Yarn for givers without rarity
facts (which NPC givers the engine counts is **UNVERIFIED**); sticky Yarn
after an Ordinary rebuild; sticky Hymn after a rebuild that lost the
exchange.

## 2. Current engine map

- **Context type.** `TraitOfferSourceContext` (`traits/offer-domain.ts:23-42`)
  mixes three kinds of fact:
  - room facts: `blockGiftBoons`, `boonRarityRoomOverride`,
    `firstRunTraitKeys`, and half of `devotionNoDuo`;
  - offer source facts: item override, `suppressTemporaryBoonRarity`,
    `freshRarityOverride`, `stackBoostsSuppressed`,
    `ordinarySlotReplacement`, `gorgonResolvedRarity`,
    `resolvedProviderKey`;
  - a build argument: the other half of `devotionNoDuo`.
- **Where it is materialized.** It is baked onto canonical rewards as
  `traitContext` (`materialization/model.ts:101,124,166,181,193`) and carried
  through 75 sites in 17 files.
- **Assembly sites:**
  - `templates.ts:215-232,707-711`;
  - `incoming-generation.ts:54-62,289-293` (without the room override or
    first-run) and `local-generation.ts:54,276-279`;
  - `fields-optional-materialization.ts:111-112` and
    `reward-wheel-offer-point-materialized.ts:144-145,379`;
  - `shop/settlement.ts:353-357,598-601`;
  - `encounter-settlement.ts:250-258,896` and `gorgon-outcome.ts:44-60`;
  - `acquisition-point-reached.ts:208-224` (`deliveryTraitContext`) and near
    `:668` (Artificer);
  - `coordinator.ts` defaults at `:360,391,496`, Echo at `:1083-1087`, the
    Echo nested context at `:1648-1652` and the encounter at `:1817-1824`.
- **Pending records.** `SimulationState.pendingTraitOffers`
  (`state/pending-trait-offers.ts`) holds `{context, stale, rebuilt}` per
  unopened loot. That is the build's state, with no arguments, flags or room
  facts. World Shop items are not registered.
- **Chokepoints.** `openReachedOffer` (`coordinator.ts:283-302`) and
  `settleEncounterTraitOffer` (`:1803`).
- **Rarity, fill and candidates.** `resolveTraitOfferSource` and
  `boonRarityFactsForOffer` (`traits/offers.ts:134-322`) and
  `initial-composition.ts:240-290` cover all three passes. Candidates
  (`capability.ts:508-536`) read the captured context.
- **Pom levels.** `level-resolution-settlement.ts` takes history only;
  targets come from `isPomUpgradeTarget`.
- **Spends.** `coordinator.ts:1271-1287` (§1f).
- **Catalog.** `TraitOfferContextKey` is
  `'devotionNoDuo' | 'blockGiftBoons' | 'circeRemovableFearVow'`
  (`catalog-schema/traits.ts:582`).

## 3. Proposed engine shape

### 3.1 Three products, each with one owner

| Product                | Owner                                                               | Content                                                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Room offer facts**   | Room materialization: one product on the canonical room             | `blockGiftBoons`, room rarity override, first-run table and forced Common (route-gated), and `devotionRoom` (the room's own chosen reward is Devotion: Trial rooms only; never Fields or ship rooms)                                                                                    |
| **Offer source facts** | The producer contact that creates the loot                          | provider and loot name (exact name → base table, forced Common), item override, data flags (`IgnoreTempRarityBonus`, `BlockForceCommon`, `IgnoreRestrictBoonChoices`), algorithm (staged, NPC, Chaos, Pom `StackOnly` + `StackNum`), Gorgon and Echo replay                             |
| **Build in force**     | `SimulationState.pendingTraitOffers`: the existing record, extended | kind (`spawn`, `closeRebuild`, `openRebuild`, `reroll`), the build's substates, spawn arguments (`blockedRarities`), sticky domain flags (ignore room, all, temp; item override) and **sticky spend flags** (`forceCommon`, `forceCommonWithoutCurse`, `rarityBoosted`, `useSwapTrait`) |

Copies (the Gold or DoubleShop copy, the restock, the Sea Star copy, the Echo
last reward) carry their own source facts, never their source's. Room facts
are read from the loot's own room at the chokepoint.

### 3.2 Deriving the build in force

There is no new stage. The walk's existing writers set the record:

- **Spawn:** `spawn` with its arguments. A delivery adds the sticky
  ignore-room mark after its build. A Mystery Box god inherits its box's
  flag.
- **Screen completion:** `closeRebuild`, written after that screen's spends.
- **Invalidation:** `stale`, which gives `openRebuild` at open.
- **Never-spawned loot** (NPC, Story, unwrap): `openRebuild`.
- **Reroll:** as today, with the chances frozen. Reroll builds also OR their
  flags.
- **Chaos maturation and blessing grants:** no writer. They change the state
  that the next spawn, close or open rebuild reads. The Embryo interval keeps
  its existing invalidation.

World Shop items, the restock and the DoubleShop copy are registered as
spawned (at entry, or at the triggering purchase), so shop-room closes
rebuild them. Every build ORs its spend flags into the record.

### 3.3 The rule

One pure function in `simulation/traits/` (grown from
`resolveTraitOfferSource`). It takes the three inputs and the build state
and returns the screen domain plus that build's spend flags.

1. **Forced Common** from the room's first-run flag, the exact loot name,
   Ordinary at the build state, or `BoonData.ForceCommon`. This also sets
   `forceCommonWithoutCurse`.
2. **Otherwise:**
   - start from the base table by name;
   - apply the room override unless ignore-room is set, else the item
     override;
   - add bonuses unless ignore-all is set (temporary bonuses skipped under
     ignore-temp);
   - set `rarityBoosted` unless ignore-temp is set.
3. **`blockedRarities` zeros** only on `spawn`.
4. **Eligibility:** `assessTraitOption` with the room facts. Pom targets take
   the same eligibility with bans allowed. Pom rarity only selects buckets,
   so the target domain needs no Big or Triple distinction.
5. **`useSwapTrait`** when Hymn is held at the build and exchange candidates
   exist.

**The close spends from the record.**

- Ordinary when `forceCommon` is set without `forceCommonWithoutCurse` and the
  curse is held.
- Yarn when `rarityBoosted` is set without `forceCommonWithoutCurse` and Yarn
  is held. This covers Poms and NPCs too.
- Hymn when `useSwapTrait` is set and Hymn is held.
- Rejected stays giver-only.

`initial-composition` consumes the domain unchanged. Chaos keeps its own
algorithm on the same chance table.

### 3.4 Chokepoints

1. `openReachedOffer`, for every ordinary loot (room reward, Fields cage,
   wheel, Artificer, delivery, shop item, restock, copies). It returns the
   generation state, the domain and the record's flags.
2. `settleEncounterTraitOffer`, for encounter-owned and NPC screens (always
   `openRebuild`).
3. Pom level resolution: the same domain for targets, and the close spends
   for Big and Triple Poms.
4. Candidate capabilities, which capture the settled domain.

### 3.5 Deleted

- `traitContext` on canonical rewards and its propagation sites.
- The per-source assembly (`templates.ts`, `incoming-generation.ts`,
  `local-generation.ts`, Fields and wheel materialization, the shop
  item-override copies, the encounter-settlement and Gorgon room spreads).
- `deliveryTraitContext` and `traitOfferKeepsSpawnBuild`.
- The Artificer's `roomBoonRaritySource`.
- The coordinator's three `devotionNoDuo` defaults, and `devotionNoDuo`
  itself.
- `roomBoonRaritySource` and `firstRunOfferSource` as per-source helpers.
- The spend predicates `consumesYarn` and `consumesHymn` at
  `coordinator.ts:1271-1283`, replaced by the record's flags.

The Echo nested context (`coordinator.ts:1648-1652`) is kept as the Echo
replay's source facts.

## 4. Slices

Movement first, then one slice per behavior change.

| #   | Slice                                                                                                                                                                                                                                                                                      | Deletes                                                                    | Primary tests                                                                                                                                                                                                                                  | Behaviour                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | Room offer facts, offer source facts and one rule behind the four chokepoints, reproducing today's results exactly                                                                                                                                                                         | `traitContext`, per-source assembly, coordinator defaults                  | rule unit tests in `test/simulation/traits`; `test:equivalence` byte-identical                                                                                                                                                                 | none                                                           |
| 2   | Build in force on the pending record (kind, arguments, sticky domain flags); `BlockRarities` only on `spawn`; the delivery mark becomes a flag                                                                                                                                             | `deliveryTraitContext`, `traitOfferKeepsSpawnBuild`                        | pending-record tests; spurned god after a Steady Growth landing and after a delivery close; Fields room with 3 cages, an interval and two closes; ship phase with a lying delivery; delivery-in-miniboss and Trial fallback Duo witnesses kept | relaxed: the five Duos after a rebuild                         |
| 3   | Room facts uniform; catalog context `devotionNoDuo` becomes `devotionRoom`                                                                                                                                                                                                                 | `devotionNoDuo`                                                            | catalog normalization; Anomaly Artificer screen; delivered god boon in a Trial room                                                                                                                                                            | tightened                                                      |
| 4   | Pom targets take the rule's eligibility with room facts                                                                                                                                                                                                                                    | Pom-only target path                                                       | `level-effects` tests; Pom in an Anomaly with Rich Soil                                                                                                                                                                                        | tightened                                                      |
| 5   | Copies and shop loot get their own builds; World Shop items, the restock and the DoubleShop copy are registered as live loot                                                                                                                                                               | source-`traitContext` copying (`shop/settlement.ts`, `derived-rewards.ts`) | Gold or DoubleShop copy of a boosted boon; shop boon and restock bought after another shop screen closed                                                                                                                                       | small                                                          |
| 6   | Close spends from the record's sticky flags, for every loot kind incl. Big and Triple Poms and NPCs (after open question 3)                                                                                                                                                                | `consumesYarn`, `consumesHymn` predicates                                  | spend tests at `trait-settlement`; Big Pom with Yarn; Hymn rebuild without exchange                                                                                                                                                            | Yarn and Hymn spends move; execution expectation fields follow |
| 7   | Documents: `TRAIT_OFFERS.md` generation-time context and screen spends; composition audit (rebuild unknowns resolved, World Shop rebuild, Fields and ship sequences, corrections, line drift `RoomLogic.lua:3002`); rarity ledger delivery section and Yarn consumption. Delete this plan. | this plan                                                                  | n/a                                                                                                                                                                                                                                            | n/a                                                            |

### Tracker

| #   | Status   |
| --- | -------- |
| 1   | proposed |
| 2   | proposed |
| 3   | proposed |
| 4   | proposed |
| 5   | proposed |
| 6   | proposed |
| 7   | proposed |

### Lanes

| When              | Lanes                                                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Every slice       | `test:engine`                                                                                                                                |
| Slice 3           | `test:catalog`                                                                                                                               |
| Slices 1-6        | `test:equivalence` before and after (slice 1 identical; later slices rebaseline with a named reason per digest family); `test:engine-corpus` |
| End of slices 2-6 | `test:draft` and `test:draft-corpus`, once, one corpus at a time                                                                             |
| Slices 2-6        | `test:run-import`, `test:run-import-heavy`                                                                                                   |
| Slice 6           | the execution-fixture lane if screen expectations change (they copy the spends)                                                              |
| Slices 1-2        | `test:performance:compare`; `traitOfferContextProjection` must include the build kind, arguments, flags and room facts                       |
| Batch end         | `npm run check` once                                                                                                                         |

### Risks

- **Context identity.** Distinct domains must not collapse in candidate
  deduplication. Slice 1 adds the new inputs to the projection.
- **Slice 1 must be byte-identical.** Any drift is a stop.
- **Order inside one contact.** In Fields and on ships, a delivery and a
  reward spawn at the same encounter end. The roster order fixes which screen
  closes first, so the witnesses use real roster orders.
- **Unprobed spends.** The sticky spend divergences are read from source,
  not probed in game.

### Schema and consumers

- **No authored shape change.** Findings only.
- **Tightening** in slices 3-4 rides in unreleased schema 105, announced in
  the commit.
- **Slice 6** changes the published screen expectations (spends), which is
  execution-wire content: same shape, new values. The fixtures are
  regenerated under the fixture discipline.
- **Consumers.** Planner pickers, Draft and the import keep the same entries;
  only their domains change. The game module is untouched.

## 5. Open questions (with leans)

1. **`C_Boss01` deliveries.** Whether a trait screen can be built there is
   **UNVERIFIED**. _Lean: the uniform rule covers it; add no test until a
   real case appears._
2. **Full Pom eligibility.** Should Pom targets take the full
   `IsTraitEligible` (room facts, `MaxAmount`, previously picked, other
   requirements), not only the room facts? _Lean: full, because it is the
   game's one check._
3. **Spends in this plan.** Include slice 6, with the source-read flags,
   before an in-game probe of the sticky cases (Big Pom spends Yarn; a
   rebuild without the exchange still spends Hymn)? _Lean: include the
   source-read rule. Add one in-game check to `docs/testing/` for the Big Pom
   and Yarn case, since it is the reachable one._
4. **NPC Yarn.** Should NPC screens without `IgnoreTempRarityBonus` spend Yarn
   in the planner? Which NPC givers the engine currently counts is
   **UNVERIFIED**. _Lean: yes, through the same flag. Slice 6 lists the
   givers it moves._
5. **The open-time Pom rebuild.** It has no reachable trigger. _Lean: no
   code; it stays in the inventory only._
