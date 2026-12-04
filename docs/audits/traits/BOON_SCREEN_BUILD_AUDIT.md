# Boon Screen Build Audit

## Scope and evidence

This audit owns how the game builds the options of a trait-offer screen (god,
Hermes, Pom, Hammer, Chaos, field NPC): which builds exist, what triggers each,
what one build reads from the loot, the room and the hero, which flags a build
leaves on the loot, and which one-use charges a screen's close spends from
those flags. It also owns which builds each producer of a pickup goes through.

Related authorities:

- [Initial offers](TRAIT_OFFER_COMPOSITION_AND_FEAR_PRESSURE_AUDIT.md) owns
  what one build draws: seeding, buckets, the fill and rescue passes, Trial
  bucket behaviour, Denial and screen-reroll legality.
- [Boon rarity](BOON_RARITY_LEDGER_GAME_DATA_AUDIT.md) owns chance values:
  provider bases, bonus magnitudes, miniboss room profiles and later rarity
  mutations.
- [Trait giver effect matrix](TRAIT_GIVER_EFFECT_MATRIX.md) owns which effect
  applies to each giver and how each is published and checked.
- [Trait pools](TRAIT_OFFER_POOLS_AND_DEPENDENCIES.md) owns declaration
  membership and trait-level requirements.

Source: the installed scripts, read 2026-12-03/04. Citations are
`file:line` relative to `Content/Scripts`. **Every fact is VERIFIED from
source unless marked UNVERIFIED.** Source-read facts that have not been
exercised in game say so.

## Build kinds and triggers

`SetTraitsOnLoot(loot, args)` (`TraitLogic.lua:1760`) is the one builder of a
loot's options. It resolves the rarity table (see
[Rarity order](#rarity-order-and-fill-passes)), then runs the fill
(`TraitLogic.lua:1786-1993`). Every build reads `CurrentRun.CurrentRoom`, so a
loot is built against the room it lies in.

`CreateLoot` (`RoomLogic.lua:2240-2300`) calls `RandomSynchronize` (`:2242`)
and `SetTraitsOnLoot(loot, args)` (`:2266`) at once, and puts every loot in
`LootObjects` (`:2280`), including loot that is not yet usable (`UseableOff`).
Loot is also required (`MapState.RoomRequiredObjects`, `:2278`) unless the
caller passes `DoesNotBlockExit`. `LootObjects` is the current map's loot; it
is cleared on every map load (`RoomLogic.lua:181-193`).

| Kind                   | Trigger                                                                                                                                                                | Arguments                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Spawn                  | `CreateLoot` (`RoomLogic.lua:2266`), from every producer under [Per-source build paths](#per-source-build-paths)                                                       | the producer's `args`                                  |
| Close rebuild          | any upgrade screen closes: after its spends, every live loot in `LootObjects` is rebuilt (`UpgradeChoiceLogic.lua:1144-1155`)                                          | none                                                   |
| Open rebuild           | the loot's `UpgradeOptions` is nil when its screen opens (`UpgradeChoiceLogic.lua:117-121`): a loot reset by one of the sites below                                    | none                                                   |
| First build at open    | a screen source that was never created by `CreateLoot`: field NPCs and Story screens start with nil options (`UpgradeChoiceLogic.lua:119-121`)                         | none                                                   |
| Reroll                 | `RerollBoonLoot` (`UpgradeChoiceLogic.lua:707-718`): the previous screen's final chances become the override, and ignore-all and ignore-room are passed                | `BoonRaritiesOverride`, ignore flags, `ExclusionNames` |
| Pom stale-target build | a `StackOnly` loot whose stored targets are no longer all held is rebuilt at open (`UpgradeChoiceLogic.lua:122-131`); no reachable trigger (see [Pom](#pom-stackonly)) | none                                                   |

Every upgrade screen closes through `CloseUpgradeChoiceScreen`, including
Hammer, Pom, Chaos and every field NPC screen. Fallback Gold is a row of that
same screen, added only when the build produced no option
(`UpgradeChoiceLogic.lua:149-150`). The Concave Stone
residual is granted inside `HandleUpgradeChoiceSelection`
(`UpgradeChoiceLogic.lua:1002-1023`) and shares the one close. Spell Drop
screens close through `AcceptAndCloseSpellScreen`
(`SpellScreenLogic.lua:325-354`) and rebuild nothing. The closed loot itself is
destroyed before the close (`DestroyOnPickup`, `LootData.lua:33`;
`UpgradeChoiceLogic.lua:1035-1036`), so the loop
reaches only the other loot.

### Reset sites

A reset sets `UpgradeOptions = nil` on every live loot, so each is rebuilt
with no arguments when opened, unless a close rebuild reaches it first.

| Reset                                               | Site                                                    | Note                                                                                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AddRarityToTraits` (Steady Growth interval)        | `TraitLogic.lua:2919`, reset at `:3044-3050`            | unconditional, even with no promotable trait; skips the loot whose screen is open                                                                                                |
| Fountain-rarity keepsake                            | `InteractLogic.lua:769-773` through `AddRarityToTraits` | behind `HasRarifiableTraits`                                                                                                                                                     |
| Hera's supercharge, Latest Model                    | `TraitLogic.lua:2825`; `PowersLogic.lua:3706`           | inside a screen; that screen's close supersedes it                                                                                                                               |
| Transcendent Embryo interval                        | `TraitLogic.lua:2935-2962`                              | under `transformBlessing`, outside `if oldBlessing`, so even with no blessing to change; chances are recomputed (`:2955-2958`) but discarded when the open build recomputes them |
| Nemesis trade sale (`TradeDoExchange`, `SellTrait`) | `TradeLogic.lua:181-194`; `NPCData.lua:5766`            | skips the loot whose screen is open                                                                                                                                              |

The three remaining `UpgradeOptions = nil` sites (`EventLogic.lua:650,657`,
`InteractLogic.lua:722`) serve `SpawnAllLoot` and `RespawnAfterUse`, reached
only from `RoomDataTest.lua:213`. `ForcedReward.ForcedUpgradeOptions`
(`RewardLogic.lua:375-378`) and `BonusLootAmount` (`:384-389`) have no shipped
carrier.

### Silent contacts

Everything else leaves built options untouched and reaches an unopened loot
only through its next build:

- level changes (`AddStackToTraits`, `TraitLogic.lua:2482`;
  `IncreaseTraitLevel`, `:2533`), including `UseStoreRewardRandomStack`
  (`ConsumableData.lua:788`) and Hera's `CreditMissingStacks`
  (`TraitData_Hera.lua:2040`);
- trait removal (`RemoveTraitData`, `TraitLogic.lua:1221`) and grants
  (`AddTraitData`, `:873`): the Anvil's `ChaosHammerUpgrade` (`:2573`), which calls only
  `RemoveWeaponTrait`, `AddTraitToHero` and `InvalidateCheckpoint`, the save
  checkpoint (`RunLogic.lua:2698`), Echo's
  double-shop consumption through `UseHeroTraitsWithValue` (`:430`), and the
  Purging Pool's `HandleSellChoiceSelection`, which only removes the trait and
  pays (`SellTraitLogic.lua:327-329`);
- Chaos curse maturation and blessing grants (see
  [Chaos maturation](#chaos-maturation-and-interval-resets)), Dream essences
  and `ElementalBoost`, consumables, Well purchases (`StoreLogic.lua` only reads
  `LootObjects`, `:317,391`), keepsake swaps and Hex selection.

`RoomsPerUpgrade.TraitStacks` has no shipped carrier.

### Encounter-end order

`EndEncounterEffects` (`RoomLogic.lua:2869`) runs after the encounter's
events (`RoomLogic.lua:1919-1931`) for the room's encounter or
`MapState.EncounterOverride` (`:2928`); noncombat encounters and
`SkipEndEncounterEffects` encounters skip it (`:2870`). Inside it, in order:

1. Encounter-counted trait uses drop (`:2965`), unless the room declares
   `IgnoreEncounterUses`. A due Shrine delivery (`StorePendingDeliveryItem`,
   `UsesAsEncounters`, `TraitData.lua:998-1004`) and an expiring
   encounter-counted Chaos curse are both collected here.
2. The collected traits are removed in hero-trait order (`:2994-2996`): a
   delivery spawns its item through `OnExpire.SpawnShopItem`
   (`TraitLogic.lua:1337-1347`) and a curse grants its blessing
   (`TraitLogic.lua:1315-1319`). Which comes first depends on acquisition
   order.
3. `CheckChamberTraits` (`:3002`), unless the room declares
   `SkipRoomsPerUpgrade` (`:3001`): Steady Growth and Embryo intervals reset
   every live loot, including a delivery spawned in step 2.

The room reward of an ordinary encounter spawns earlier: `SpawnRoomReward` is
the last of the encounter's `UnthreadedEvents`, before `EndEncounterEffects`
(`EncounterSets.lua:446-452`; `RoomLogic.lua:1919,1931`).

## Offer source facts

A build reads these from the loot (or field NPC) itself. The giver matrix
owns which giver carries which flag.

| Fact                                               | Read at                                                            | Effect                                                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact loot name                                    | `RoomLogic.lua:2100-2104,2131-2138`                                | `StackUpgrade` and `WeaponUpgrade` are forced Common; the base table is `StackData`, `WeaponData`, `HermesData` or else `BoonData`                   |
| `GodLoot` or `TreatAsGodLootByShops`               | `RoomLogic.lua:2119-2121,2162-2163`; `UpgradeChoiceLogic.lua:1131` | Ordinary may force it; `GodLootOnly` bonuses apply; Rejected applies                                                                                 |
| `BlockForceCommon`                                 | `RoomLogic.lua:2120`                                               | Ordinary never forces it (Hades)                                                                                                                     |
| `IgnoreTempRarityBonus`                            | `TraitLogic.lua:1770,1777`; `RoomLogic.lua:2158`                   | only unlimited bonuses count, and the build does not set `RarityBoosted` (Chaos `LootData_Chaos.lua:16`, Hades `NPCData_Hades.lua:20`, Gorgon II-IV) |
| `IgnoreRestrictBoonChoices`                        | `UpgradeChoiceLogic.lua:1131`                                      | exempt from Rejected                                                                                                                                 |
| Item override (`BoonRaritiesOverride` on the loot) | `RoomLogic.lua:2150-2155`                                          | used when the room override is absent or ignored                                                                                                     |
| `StackOnly`, `StackNum`                            | `UpgradeChoiceLogic.lua:901-906,959-961`                           | Pom targets and level step (see [Pom](#pom-stackonly))                                                                                               |
| `TransformingTraits`                               | `TraitLogic.lua:1787-1789`                                         | Chaos: returns to `SetTransformingTraitsOnLoot` after the rarity table, before any swap or seed                                                      |
| `PriorityUpgrades`                                 | `TraitLogic.lua:1791-1806`                                         | core seeds and exchange candidates; absent on Hermes and field NPCs                                                                                  |

`AllowRarityOverride` (`RoomLogic.lua:2106-2108`) is absent from the
`BoonData` declaration and no script enables it, so it is dead; the
similarly named `StackData` field is unrelated. So neither a miniboss nor a
boosted-item override bypasses Ordinary.

## Room facts

A build reads these from `CurrentRun.CurrentRoom`, the room the loot lies in
at that build.

| Room fact                                           | Rooms                                                                                                                    | Read at                                                        | Effect                                                                                                                                                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BoonRaritiesOverride`                              | every biome's miniboss rooms, values in the [rarity audit](BOON_RARITY_LEDGER_GAME_DATA_AUDIT.md#miniboss-room-profiles) | `RoomLogic.lua:2145-2149`                                      | replaces base chances key by key unless the loot ignores the room; also sets `AddBoostedAnimation`                                                                                                                   |
| `BlockGiftBoons`                                    | `RoomDataAnomaly.lua:19`, `RoomDataC.lua:32` (`C_Boss01`)                                                                | trait `GameStateRequirements`                                  | bars `MoneyMultiplierBoon`, `RoomRewardBonusBoon` and `PlantHealthBoon` (`TraitData_Hermes.lua:184-187`, `TraitData_Poseidon.lua:2063-2068`, `TraitData_Demeter.lua:1822-1825`)                                      |
| `ChosenRewardType == "Devotion"`                    | Trial rooms                                                                                                              | `SynergyTrait.GameStateRequirements` (`TraitData.lua:866-875`) | bars every Duo inheriting that table; five Duos replace it ([list](TRAIT_OFFER_COMPOSITION_AND_FEAR_PRESSURE_AUDIT.md#trial-of-the-gods)). It is a room fact: any loot built in a Trial room, at any build, reads it |
| `ForceLootTableFirstRun`, `ForceCommonLootFirstRun` | `F_Combat01`, with zero completed runs                                                                                   | `TraitLogic.lua:1794-1795`; `RoomLogic.lua:2095`               | the table replaces option construction and forces Common ([details](TRAIT_OFFER_COMPOSITION_AND_FEAR_PRESSURE_AUDIT.md#first-run-forced-loot-table))                                                                 |

The Devotion fact never applies in Fields or on ships:

- **Fields.** `BaseH` declares `IneligibleRewards = { "Devotion" }`
  (`RoomDataH.lua:328`), and cage rewards are drawn from copies of the door
  room (`RoomLogic.lua:3966-3976`), so neither the room nor a cage is
  Devotion. H has no Trial room (`DevotionEncounters` is commented out,
  `RoomDataH.lua:327`).
- **Ships.** A wheel pick (`UseShipWheel`, `RoomLogic.lua:1464-1468`) sets the
  encounter's `EncounterRoomRewardOverride` and `CurrentRoom.Reward`, never
  `CurrentRoom.ChosenRewardType`, and a wheel never draws Devotion
  ([Reachability](#reachability)). The O Trial is its own room declaration
  (`RoomDataO.lua:12`).

## Pickup marks

A build leaves flags on the loot. Some persist across later builds of the
same loot; others live only in the arguments of one build.

| Mark                                            | Kind      | Source                                                                                                                                           |
| ----------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `IgnoreRoomRarityBonus`                         | sticky    | `CreateLoot` ORs the argument into the loot (`RoomLogic.lua:2255`); `SetTraitsOnLoot` ORs it again in a non-forced build (`TraitLogic.lua:1772`) |
| `IgnoreAllRarityBonus`, `IgnoreTempRarityBonus` | sticky    | ORed in a non-forced build (`TraitLogic.lua:1770-1771`)                                                                                          |
| Item `BoonRaritiesOverride`                     | sticky    | an argument override is copied onto the loot (`TraitLogic.lua:1773-1775`)                                                                        |
| `ForceCommon`, `ForceCommonWithoutCurse`        | sticky    | set by a forced build (`TraitLogic.lua:1765-1768`); `ForceCommon` is only ever set true                                                          |
| `RarityBoosted`                                 | sticky    | set by every non-forced build without `IgnoreTempRarityBonus` (`TraitLogic.lua:1777-1779`); only ever set true                                   |
| `UseSwapTrait`                                  | sticky    | set by a build that held Hymn (`ForceSwaps`) and found exchange candidates (`TraitLogic.lua:1796-1800`); only ever set true                      |
| `BlockRarities`                                 | per build | writes present zero chances in this build only (`TraitLogic.lua:1781-1785`); a rebuild, which passes no arguments, does not reapply it           |
| `ExclusionNames`                                | per build | a reroll's one-generation ban                                                                                                                    |

Two consequences:

- A forced build never ORs the ignore flags (they sit in the non-forced
  branch, `TraitLogic.lua:1769-1779`), but a flag already on the loot stays.
- `ForceCommonWithoutCurse` is reassigned by every forced build; nothing
  clears `ForceCommon`, `RarityBoosted` or `UseSwapTrait` once set. The flags
  a close reads are therefore the OR of every build since spawn.

A Shrine delivery's `IgnoreRoomRarityBonus` is set directly on the loot
**after** its spawn build (`TraitLogic.lua:1347`); see
[Hermes Shrine deliveries](#hermes-shrine-deliveries).

## Rarity order and fill passes

**Forced Common** (`IsRarityForcedCommon`, `RoomLogic.lua:2093-2124`) is
checked first and empties the chance table (`TraitLogic.lua:1765-1767`). Its
causes, in order:

1. the room's first-run flag (`RoomLogic.lua:2095`);
2. the exact names `StackUpgrade` or `WeaponUpgrade` (`:2100-2104`);
3. `Hero.BoonData.ForceCommon` (`:2110-2112`);
4. `ChaosCommonCurse` (Ordinary) on god or shop-aware loot without
   `BlockForceCommon` (`:2119-2121`).

`ForceCommonWithoutCurse` is the same check with the curse ignored
(`TraitLogic.lua:1768`). A forced build skips `GetRarityChances`, so no
override is read.

**Otherwise** `GetRarityChances` (`RoomLogic.lua:2126-2182`) builds:

1. the base table by exact name, every rarity key zero-filled
   (`:2131-2143`);
2. the room override key by key unless the loot ignores the room
   (`:2145-2149`), else the item override (`:2150-2155`); the two are
   alternatives, not layers;
3. nothing more under ignore-all (`:2156-2158`);
4. additive then multiplicative `RarityBonus` traits (`:2159-2181`), only
   unlimited ones under ignore-temp, `GodLootOnly` ones only on god or
   shop-aware loot. Ignore-temp drops only traits with `RemainingUses`
   (`TraitLogic.lua:402-408`), which among rarity bonuses is only Yarn. Of the
   bonus sources ([magnitudes](BOON_RARITY_LEDGER_GAME_DATA_AUDIT.md#chance-source-matrix)),
   Favor (`TraitData_Chaos.lua:172-197`) and the three rarity Arcana
   (`TraitData_MetaUpgrade.lua:820-930`) are not god-loot only; Yarn
   (`TraitData_Store.lua:282-296`) and `ElementalRarityUpgradeBoon`
   (`TraitData_Elementals.lua:64-134`) are.

Then `BlockRarities` writes present zeros (`TraitLogic.lua:1781-1785`), in a
forced build too, into the emptied table.

**Fill passes.** The ordinary draw and replacement rescue are owned by the
[construction audit](TRAIT_OFFER_COMPOSITION_AND_FEAR_PRESSURE_AUDIT.md#native-construction-sequence).
The last-resort pass (`TraitLogic.lua:1963-1991`) walks `RarityRollOrder`
(`TraitData.lua:713`), and the last rarity with a **present** chance entry
(zero counts) and a non-empty bucket wins. It is skipped under Denial
(`:1964-1965`). So forced Common, which empties the table, leaves it only the
Common bucket, while `BlockRarities` leaves a present zero that the pass can
still choose ([zero-valued entries](TRAIT_OFFER_COMPOSITION_AND_FEAR_PRESSURE_AUDIT.md#final-rescue-denial-and-zero-valued-entries)).

## Per-source build paths

### Room rewards and Trial gods

| Producer                                     | Site                                                                  | Spawn arguments                                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Room reward Boon, Hermes, Pom, Hammer, Chaos | `SpawnRoomReward`, `RewardLogic.lua:359-393`                          | none                                                                                                           |
| H miniboss reward                            | before combat, `EncounterSets.lua:464-466`; `RoomLogic.lua:5758-5768` | none                                                                                                           |
| Trial pair (before combat)                   | `StartDevotionTest`, `EncounterLogic.lua:1686,1692`                   | `BlockRarities = { Duo = true }`                                                                               |
| Trial spurned god (after combat)             | `SpawnRoomReward`, `RewardLogic.lua:395-397`                          | `BlockRarities = { Duo = true }`; `ExchangeOnlyFromLootName` is stored (`RoomLogic.lua:2254`) and read nowhere |
| Hermes in person (first meeting)             | `EventPresentation.lua:3625`; `NPCData_Hermes.lua:271`                | none; a profile-gated story event                                                                              |

The spurned god spawns at its encounter's `SpawnRoomReward`, before
`EndEncounterEffects`. So a Steady Growth or Embryo interval at that
encounter end resets it (open rebuild), and any screen closed in the room
before it is opened (a delivery due at that end, for example) rebuilds it;
both drop `BlockRarities`. The room's Devotion fact still bars the Duos that
inherit `SynergyTrait` at every build; only the five that replace that table
lose the zero Duo chance. Not probed in game.

### Fields cages and optionals

1. **Entry.** `SpawnRewardCages` runs in the room's `StartUnthreadedEvents`
   (`RoomDataH.lua:2178`), before any cage fight. Each cage's reward is
   created in cage order through `SpawnRoomReward` (`RoomLogic.lua:5689-5710`):
   a spawn build at the entry state with no arguments. The loot is made
   unusable (`:5709`) but is alive in `LootObjects` and required. The
   optional rewards follow (`:5716-5741`); their store holds no trait loot
   (`LootData.lua:1811`), but their meta drops can be converted by the
   Artificer.
2. **Opening a cage** (`StartFieldsEncounter`, `EncounterLogic.lua:2905-2948`)
   only makes its loot usable (`:2942`).
3. **Each cage fight's end** runs `EndEncounterEffects`, because the fight is
   `MapState.EncounterOverride` (`EncounterLogic.lua:2923`;
   `RoomLogic.lua:2928`). Due deliveries spawn, then an interval in
   `CheckChamberTraits` resets every live loot: caged, freed and delivered.
   The chamber counter advances once per cage fight (`TraitLogic.lua:2892`),
   so one Fields room can land several intervals.
4. **Each screen closed in the room** (a cage's boon, Pom or Hermes, a
   delivery, a Sea Star copy) rebuilds every unopened cage loot and delivery.

A cage loot's build in force at its open is the latest of its entry spawn,
the last close in the room, and an open rebuild if an interval came after
that close. A cage door reroll (`InteractLogic.lua:1449-1462`) acts on the
door before entry.

### Ship wheels

Per phase (`EncounterEventsShipsCombat`, `EncounterSets.lua:474-489`):

1. `ShipsEncounterSetup` (`RoomLogic.lua:1375-1455`) draws each wheel's
   reward onto the wheel's own table (`:1429-1432`). No loot exists yet.
2. The pick (`UseShipWheel`, `RoomLogic.lua:1464-1468`) sets the encounter's
   `EncounterRoomRewardOverride` and `CurrentRoom.Reward`.
3. After combat, `SpawnRoomReward` spawns the phase's loot: a spawn build
   with no arguments (`EncounterSets.lua:481-488`).
4. `WaitForNextEncounterReady` (`RoomLogic.lua:1369-1373`) blocks until no
   required object and no screen remain open. Only then does
   `EndEncounterEffects` run that phase's chamber effects and delivery spawns
   (`:1919-1931`).

So a wheel loot is always opened before its own phase's encounter-end
effects. Its build in force is its spawn, unless another live loot's screen
closes first: a delivery spawned at the previous phase's end or at entry and
still unopened, or a Sea Star copy. The reverse also happens: a delivery
spawned at phase k's end lies through phase k+1, and the wheel loot's close
rebuilds it.

### World Shop, Travel Deal restock and Echo DoubleShop copy

- **World Shop items.** `SpawnStoreItemsInWorld` creates each god, Hermes or
  Hammer item at room entry (`StoreLogic.lua:596-615`) through
  `SpawnStoreItemInWorld` (`:619-660`): `CreateHermesLoot` or `GiveLoot` with
  `DoesNotBlockExit` and the item's `BoonRaritiesOverride` (boosted items,
  `StoreLogic.lua:166,194,212`), or `CreateWeaponLoot` (`:625`), which is
  `CreateLoot({ Name = "WeaponUpgrade" })` with no override
  (`RoomLogic.lua:2083-2086`). They are in `LootObjects`, so every screen
  closed in the shop room rebuilds every unbought item; the Hammer is rebuilt
  forced Common. World Shop rooms declare no room override.
- **Travel Deal restock.** Buying a loot item calls `RemoveStoreItem` with
  `ScreenName = UIData.BoonMenuId` (`InteractLogic.lua:649`). On the room's
  first purchase with `FirstPurchaseDiscount` held, it threads
  `RestockWorldItem` (`StoreLogic.lua:404`), which waits for that screen
  (`:418-420`) and then regenerates the slot with the bought name excluded
  (`:422-426`) and spawns it (`:432`). The wait is released by the bought
  screen's close notification (`UpgradeChoiceLogic.lua:1122-1123`), which
  resumes the thread synchronously (`notifyExistingWaiters`,
  `Main.lua:271-285`). No yield was found in `SpawnStoreItemInWorld`, so the
  restock spawns inside that close, **before** its spends and rebuild loop,
  which then rebuilds it. Not probed in game.
- **Echo DoubleShop copy (Gold Gold Gold).** The same `RemoveStoreItem`
  consumes `DuplicateWorldShopItem` and creates the copy with
  `CreateLoot({ Name = args.Name })` (`StoreLogic.lua:361-370`): no item
  override, so a copy of a boosted boon rolls the base table. It is created
  before the bought screen opens, and that screen's close rebuilds it. The
  override in the purchase arguments is used only to find the store row
  (`:335-340`).

### Mystery Box

`UnwrapRandomLoot` (`StoreLogic.lua:1334-1363`) creates the box's god loot
with `GiveLoot({ IgnoreRoomRarityBonus = source.IgnoreRoomRarityBonus })`
(`:1340`): a spawn build in the current room at unwrap that inherits the
box's ignore-room flag, so a box delivered by a Shrine countdown or flush
never reads the room override.

### Infernal Contract pedestal

On the shop rooms' entry events, after `SetupWorldShop`, `SpawnZagContractRewards`
(`EncounterSets.lua:403-412`; `EventLogic.lua:1900-1915`) spawns one free
item from `ZagPedestalOptions` (`StoreData.lua:585-600`: Mystery Box, Big
Pom, Pom, and two Talent drops) through `SpawnStoreItemInWorld`, when the hero
holds `InfernalContractBoon` and the room has a
`ZagContractRewardDestinationId`. A Pom on it is a spawn build in the shop
room; a box unwraps as above.

### Hermes Shrine deliveries

The Shrine's delivery chronology (countdown, flush, rush, Travel Deal refill)
is owned by the
[room features audit](../room-features/ROOM_FEATURES_GAME_DATA_AUDIT.md#purchase-delivery-and-travel-deal-facts).
The builds:

- **Countdown or flush.** The expiry handler (`TraitLogic.lua:1337-1348`)
  calls `SpawnStoreItemInWorld`, which calls `CreateHermesLoot`
  (`ShopHermesUpgrade`), `CreateWeaponLoot` (`WeaponUpgradeDrop`, a Hammer
  forced Common) or spawns the Mystery Box (`BlindBoxLoot`). The Shrine's store
  (`StoreData.lua:120-211`) sells no Pom, so no delivered loot is a Pom. The spawn
  build reads the host room's override. Only afterwards does the handler set
  `IgnoreRoomRarityBonus = true` (`:1347`), with `IgnorePurchase` and the
  required mark (`:1344-1346`). Every later build of that loot ignores the
  room: a close rebuild by any other screen closed first in the room, and an
  open rebuild after a reset. A recorded Q miniboss showed this order
  dependence: the room's boon first, then a Common Hermes delivery screen.
- **Rush.** `CloseSurfaceShopScreen` (`SurfaceShopLogic.lua:528-540`) spawns
  the item and never sets `IgnoreRoomRarityBonus`, so a rushed item reads the
  room override at every build.
- A delivered or rushed box's god follows [Mystery Box](#mystery-box).

The rarity context is the room where the item is materialized, not the
Shrine purchase room.

### Artificer conversion

`GiftLogic.lua:22-29` rerolls a meta drop through `ChooseRoomReward` with
Devotion and Spell Drop excluded, then `SpawnRoomReward` on the drop's spot:
a spawn build with no arguments in the current room, reading its room facts.
The replacement inherits the drop's required mark and `CanDuplicate`.

### Sea Star copy

`HandleUpgradeChoiceSelection` rolls `DoubleRewardChance` when the closed
loot has `CanDuplicate` (`UpgradeChoiceLogic.lua:1031-1034`). Only the Pom
family declares it (`LootData.lua:117`; Big and Triple inherit it,
`LootData.lua:196-207`), so Sea Star copies only Poms. An Anomaly's reward
spawns with `CanDuplicate = false` (`EncounterLogic.lua:2179-2180`), so it is
never copied; with no Shrine Pom either (see
[Hermes Shrine deliveries](#hermes-shrine-deliveries)), no Pom copy lies in an
Anomaly, a Trial room or `C_Boss01`. The copy is created
with `CreateLoot({ Name = name })` **after** `CloseUpgradeChoiceScreen`
returns (`UpgradeChoiceLogic.lua:1044,1056-1058`): its spawn build reads the
state after the source screen's spends, and the source's close does not
rebuild it.

### Echo

- **Last reward (Reward Reward Reward).** `EchoLastReward` recreates
  `CurrentRun.LastReward` with `CreateLoot` inside the Echo screen's selection
  (`EventLogic.lua:1557`): a fresh spawn build, which the Echo screen's own
  close then rebuilds.
- **Chaos as the last reward.** A Chaos loot (`TrialUpgrade`) inherits
  `BaseLoot`'s `LastRewardEligible = true` (`LootData.lua:34`;
  `LootData_Chaos.lua:6`). Its screen's buttons press
  `HandleUpgradeChoiceSelection` (`UpgradeChoiceLogic.lua:501`), which records
  `CurrentRun.LastReward` for an eligible loot (`:1040-1041`); the only other
  button handler is Echo's own menu (`EventLogic.lua:1623`). Chaos declares
  `EchoLastRewardId` (`LootData_Chaos.lua:29`), so Reward Reward Reward
  recreates it as a fresh Chaos screen in the Echo room. Not probed in game:
  `H_Bridge01` is forced while exactly two Fields combat or miniboss rooms are
  entered (`RoomDataH.lua:834-859`) and is created at most once a run
  (`:861`), so the second such room's doors create it and a Chaos room never
  directly precedes it; the Chaos boon is still the last reward when every
  pickup between them is ineligible or converted by Time Piece.
- **Echo menus and the last-run boon menu.** Bespoke menus preset
  `UpgradeOptions` (`EventLogic.lua:906-1250,1580-1625`), so
  `CreateBoonLootButtons` never calls `SetTraitsOnLoot`
  (`UpgradeChoiceLogic.lua:117-121`). No build mark is set.

### Chaos

A Chaos loot (`TrialUpgrade`) builds its rarity table like any loot, with
`IgnoreTempRarityBonus` (`LootData_Chaos.lua:16`), then returns to
`SetTransformingTraitsOnLoot` (`TraitLogic.lua:1787-1789`) for its pair roll.
It is not god loot, so Ordinary never forces it and Rejected never applies.
`SetTransformingTraitsOnLoot` never writes `BlockReroll`.

### Concave Stone residual

The residual (`UpgradeChoiceLogic.lua:1002-1023`) is another button of the
same built screen, granted inside the selection. It is not a build; the
screen's one close follows it.

### Encounter NPCs

Field NPCs (Artemis, Athena, Dionysus, Hades; `FieldLootData`,
`RunData.lua:555-570`) are not created by `CreateLoot` and are not in
`LootObjects`. Their options are built at their first button build, with no
arguments, in the current room (`UpgradeChoiceLogic.lua:118-121`), and their
close spends from that build's marks. Bespoke NPC menus (Arachne, Narcissus,
Medea, Circe, Icarus, Echo) prefill `source.UpgradeOptions`
(`EventLogic.lua:906-1243`) and are never built ([Echo](#echo)).

What a field NPC build reads:

- **Athena (Gorgon).** `IgnoreTempRarityBonus` is set only when
  `RarityLevelBonus > 1` (`EncounterPresentation.lua:1428-1433`), so rank I
  sets `RarityBoosted` and ranks II-IV do not.
- **Hades.** `IgnoreTempRarityBonus` and `BlockForceCommon`
  (`NPCData_Hades.lua:20,21`). Favor and the Arcana sum into his table, but
  his roll order is Common, Heroic (`NPCData_Hades.lua:63`) and no bonus adds
  a Heroic chance, so his rows stay Common. No Hades row can be anything but
  Common: every boon in his list declares only a Common rarity level,
  including `HadesInvisibilityRetaliateBoon`, which his list only labels
  "Legendary" in a comment (`NPCData_Hades.lua:52-53`;
  `TraitData_Hades.lua:377-387`). His screen is built once per run and the
  last-resort pass never runs on it: his list holds eight boons, two of them
  conditional (`TraitData_Hades.lua:48-56,468-476`), and the Hades keepsake
  grants at most one (`TraitData_Keepsake.lua:2435`), so at least five stay
  eligible for three rows (owner-confirmed in game).
- **Dead NPC chance tables.** The `RarityChances` blocks declared on NPCs
  (Hades; Artemis `NPCData_Artemis.lua:1925`) are never read: every build
  overwrites `lootData.RarityChances` (`TraitLogic.lua:1776`).
- **Bespoke menus roll no rarity.** An option declaring `Rarity` is redrawn
  once when `PassRarityCheck` fails and another option remains, without a
  recheck (`EventLogic.lua:988,1039,1089,1145,1225`). The check reads the room
  override and permanent, non-`GodLootOnly` bonuses only (`RoomLogic.lua:2184`).
  Every shipped option is Common (`NPCData.lua`), and the check returns true
  for Common (`RoomLogic.lua:2184-2186`), so the redraw never fires and no
  bonus matters. Echo's options are fixed Epic (`EventLogic.lua` near `:925`).

### Nemesis trade loot

`TradeLogic.lua:219` creates the traded loot with `CreateLoot(getOption)`: a
spawn build whose arguments are the option's fields.

### Pom (`StackOnly`)

- **Targets.** `GetEligibleUpgrades` takes `GetAllUpgradeableGodTraits(StackNum)`
  (`UpgradeChoiceLogic.lua:901-906`) and removes every trait failing
  `IsTraitEligible` with bans allowed (`:922-929`). That is the full
  `IsTraitEligible` (`RunLogic.lua:98-134`): `MaxAmount`, the Legacy and
  Elemental gates, previously picked and the trait's
  `GameStateRequirements`, including the room facts. So Rich Soil
  (`PlantHealthBoon`) is never a target in a `BlockGiftBoons` room. The
  declaration predicate of the target domain is owned by the
  [pool audit](TRAIT_OFFER_POOLS_AND_DEPENDENCIES.md#trait-levels-and-pom-acquisition).
- **The pick ignores rarity.** It raises the target's level by
  `lootData.StackNum` (`UpgradeChoiceLogic.lua:959-961`).
- **Rarity decides only which bucket a target is drawn from.** Exact
  `StackUpgrade` is forced Common, so all passes draw from the Common bucket
  (`TraitLogic.lua:1928-1946,1975-1987`). `StackUpgradeBig` and
  `StackUpgradeTriple` (`LootData.lua:196-207`) are not forced: they roll on
  `BoonData` chances with the room override and bonuses, so Rare and Epic
  buckets can win.
- **Every Pom-eligible trait has a Common rarity.** A catalog probe
  (2026-12-04) found no core-god, ranked, non-`BlockStacking` trait without
  Common; Duo and Legendary bases are `BlockStacking`
  (`TraitData.lua:830,878`), and Hermes boons are not god loot
  (`LootData_Hermes.lua:7`). So the target domain is the same for every Pom
  and rarity on a Pom screen changes only which targets are drawn.
- **Big and Triple set `RarityBoosted`**, because they are not forced and do
  not ignore temporary bonuses; their close therefore spends a Yarn use
  ([Close-time spends](#close-time-spends)), although Yarn's `GodLootOnly`
  bonus does not apply to them (`GodLoot = false`, `LootData.lua:101`). Not
  probed in game.
- **Stale-target build.** The open-time `StackOnly` rebuild
  (`UpgradeChoiceLogic.lua:122-131`) has no reachable trigger: Echo boons are
  in no `LootData` or `FieldLootData` `TraitIndex` (`IsGodTrait` is false,
  `TraitLogic.lua:1547-1560`), so consuming Gold Gold Gold strands no target;
  Hammers are not targets; Jeweled Pom cleanup and Pool sales happen in rooms
  without loot (the Pool and Well unlock with the exits,
  `RoomLogic.lua:3871,4055-4069`); and the Nemesis trade resets anyway.

## Close-time spends

`CloseUpgradeChoiceScreen` spends before its rebuild loop
(`UpgradeChoiceLogic.lua:1124-1142`, then `:1144`). It reads the closed
loot's (`screen.Source`) sticky marks, which are the OR of every build since
spawn.

| Charge                                                               | Spent when the closed loot has                                      | Site                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Ordinary, `ChaosCommonCurse` (`TraitData_Chaos.lua:1009-1016`)       | `ForceCommon` and not `ForceCommonWithoutCurse`                     | `:1124-1126`                                                        |
| Yarn, `TemporaryBoonRarityTrait` (`TraitData_Store.lua:282-299`)     | `RarityBoosted` and not `ForceCommonWithoutCurse`                   | `:1127-1129`; first limited `RarityBonus`, `TraitLogic.lua:430-442` |
| Rejected, `ChaosRestrictBoonCurse` (`TraitData_Chaos.lua:1095-1101`) | god or shop-aware loot without `IgnoreRestrictBoonChoices`; no mark | `:1131-1133`                                                        |
| Hymn, `LimitedSwapBonusTrait` (`TraitData_Store.lua:489-499`)        | `UseSwapTrait`, and Hymn `Uses > 0`                                 | `:1134-1142`                                                        |

Each is one use per closed screen, after any number of rerolls. Facts that
follow from the sticky marks (source-read, not probed in game):

- **Yarn is spent by any loot whose build set `RarityBoosted`**, even where
  its `GodLootOnly` bonus did not apply: Big and Triple Poms, and shop-aware
  field NPC screens without `IgnoreTempRarityBonus`. A loot built unforced
  and later rebuilt under Ordinary still has `RarityBoosted`, but its
  `ForceCommonWithoutCurse` is false, so it spends Yarn too. Ordinary is
  gained only at a Chaos screen's close, and Chaos loot lies alone in its
  Chaos room unless Echo recreates it as the last reward (Chaos inherits
  `BaseLoot`'s `LastRewardEligible`, `LootData.lua:34`, and declares
  `EchoLastRewardId`, `LootData_Chaos.lua:29`); not probed in game.
- **Hymn is spent by a loot that once found an exchange**, even when a later
  rebuild or reroll screen showed none.
- **Ordinary sticks.** A loot spawned under Ordinary keeps `ForceCommon`
  after the curse expires; it then spends nothing, because no `ForceCommon`
  trait remains, but every later build still skips the ordinary replacement
  roll, which requires `not lootData.ForceCommon` (`TraitLogic.lua:1801`). When screen A spends Ordinary's last use, the curse is
  removed **before** the rebuild loop, so another unopened loot B is rebuilt
  unforced, already reading Ordinary's matured blessing. Rejected's last use
  works the same way.
- **Favor is never spent.** Its `RarityBonus` has no uses, and
  `UseHeroTraitsWithValue("RarityBonus", true)` stops only at a trait with
  `RemainingUses` (`TraitLogic.lua:430-442`).

Every upgrade-choice screen reaches this close: `HandleUpgradeChoiceSelection`
(`UpgradeChoiceLogic.lua:940`) calls it at `:1044` (defined `:1073`), and
Echo's `SelectEchoBoon` at `EventLogic.lua:1678`. The Yarn spend goes through
`UseTraitData` (`TraitLogic.lua:1388-1399`), which changes only a trait with
`RemainingUses` and stops at the first; only Yarn qualifies. Every held
Yarn adds to a build; one is spent per closed screen. By giver:

| Giver                                                                                                | Yarn                                   | Ordinary                |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------- |
| Olympians (`RoomLogic.lua:2266`)                                                                     | spends                                 | forced and spends       |
| Hermes (`LootData_Hermes.lua:10-11`)                                                                 | spends                                 | forced and spends (b)   |
| Athena field, Gorgon rank I                                                                          | spends                                 | forced and spends       |
| Athena Gorgon ranks II-IV                                                                            | no                                     | forced and spends       |
| Dionysus (`NPCData_Dionysus.lua:28`)                                                                 | spends                                 | forced and spends       |
| Artemis field (`NPCData_Artemis.lua:1850`)                                                           | spends                                 | forced and spends       |
| Hades                                                                                                | no (`IgnoreTempRarityBonus`)           | no (`BlockForceCommon`) |
| Chaos (`LootData_Chaos.lua:16`)                                                                      | no (`IgnoreTempRarityBonus`)           | no (`GodLoot = false`)  |
| Big and Triple Pom                                                                                   | spends (not probed in game)            | no (not god loot)       |
| Pom, Hammer                                                                                          | no (forced, `ForceCommonWithoutCurse`) | no                      |
| Trial chosen and spurned gods                                                                        | as Olympians                           | as Olympians            |
| Shop items, Mystery Box god, Echo last reward, Nemesis trade loot                                    | as their provider                      | as their provider       |
| Arachne, Narcissus, Medea, Circe, Icarus, Echo menus incl. last-run boon                             | no (never built)                       | no                      |
| Selene Spell Drop (`OpenSpellScreen`, `LootData_Selene.lua:26`), Path of Stars, Nemesis trade screen | no: another screen                     | no                      |

(b) `IsRarityForcedCommon` tests the curse with its table name fixed to
`BoonData` (`RoomLogic.lua:2099,2119-2121`); the `HermesData` base is chosen
only in `GetRarityChances` (`:2135-2136`). Hermes is `TreatAsGodLootByShops`
without `BlockForceCommon`, so Ordinary forces it.

The Hammer opens through the shared loot path: `WeaponUpgrade` inherits
`BaseLoot`'s `OnUsedFunctionName = "UseLoot"` (`LootData.lua:23`), and
`UseLoot` → `HandleLootPickup` → `OpenUpgradeChoiceMenu`
(`InteractLogic.lua:621-733`), so its close rebuilds live loot like any
screen; its loot is forced Common by name. Hymn's `UseSwapTrait` is set only in `SetTraitsOnLoot`, so
the bespoke menus never spend Hymn either.

## Chaos maturation and interval resets

A curse carries its blessing in `OnExpire.TraitData`
(`UpgradeChoiceLogic.lua:351-354`); removing the curse adds the blessing
(`TraitLogic.lua:1315-1319`). Curse removal and blessing grants
(`RemoveTraitData` `TraitLogic.lua:1221`, `AddTraitData` `:873`,
`AddRandomChaosBlessing` `PowersLogic.lua:4878`) touch no loot.

| Event                                                                                                                                     | Where it fires                                                                                                                                               | Effect on unopened loot                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An encounter-counted curse expires (`ChaosCurseRemainingEncounters`, `TraitData_Chaos.lua:11-21`: most curses)                            | encounter end: the count drops at `RoomLogic.lua:2965`, removal and grant at `:2994-2997`, before `CheckChamberTraits` (`:3002`); also per Fields cage fight | silent: built options keep the old odds. The new blessing, for example Favor (`ChaosRarityBlessing`, `TraitData_Chaos.lua:172-205`, a permanent `RarityBonus` with no god-loot filter), enters the loot's next build |
| Ordinary or Rejected spends its last use                                                                                                  | a screen's close (`UpgradeChoiceLogic.lua:1124-1133`), before the rebuild loop (`:1144`)                                                                     | the blessing is granted inside the close, so that close's rebuild of every live loot already reads it                                                                                                                |
| `ChaosHiddenRoomRewardCurse` (`UsesAsRooms`)                                                                                              | `LeaveRoom` (`RoomLogic.lua:4264`)                                                                                                                           | none: the room's loot is gone, and the next room's spawns read the blessing                                                                                                                                          |
| Transcendent Embryo interval (`RandomBlessingKeepsake`, `TraitData_Keepsake.lua:1916-1960`, `RoomsPerUpgrade.TransformBlessing`, 8 rooms) | `CheckChamberTraits` at encounter end (`TraitLogic.lua:2924-2961`)                                                                                           | the old `FromChaosKeepsake` blessing is replaced by a random one (`:2939-2947`) and every live loot is reset; its open rebuild reads the new blessing                                                                |
| Embryo equipped (`ChaosBlessingBonus`, `PowersLogic.lua:4869-4876`), at route start or a Postboss rack                                    | keepsake equip                                                                                                                                               | silent                                                                                                                                                                                                               |

A Chaos rarity blessing therefore changes the odds of a pickup still on the
floor only through a later build: a close rebuild, an open rebuild after a
reset, or a reroll (which freezes the opened build's chances). Yarn is the
mirror: a temporary `RarityBonus` read at each build and spent at a close,
while Favor is a permanent one read at each build.

The reset events that land at encounter end (Steady Growth, Embryo) are
listed under [Reset sites](#reset-sites); they run after that encounter end's
deliveries spawn ([Encounter-end order](#encounter-end-order)).

## Reachability

- **No delivery reaches an Anomaly.** Anomaly doors require a non-Dream run
  and a reached G (`RoomData.lua:609-646`), while every Underworld room's
  Shrine chance is zero (`RoomData.lua:588`; Surface declarations in the
  [room features audit](../room-features/ROOM_FEATURES_GAME_DATA_AUDIT.md#source-contacts-appearance-and-physical-capacity)).
  So no run holds a pending delivery and an Anomaly. Deliveries can reach a
  Trial room and a miniboss room.
- **A Shrine can stand in a miniboss room.** `O_MiniBoss02` inherits `BaseO`'s
  Shrine chance (`RoomDataO.lua:289,1758`) and declares a room override
  (`RoomDataO.lua:1791`). Its map holds two `ChallengeSwitchBase` anchors
  (`Maps/bin/O_MiniBoss02.thing_bin`; `O_MiniBoss01` holds none), the
  anchor a Shrine object needs (`RoomLogic.lua:4921-4929`;
  [anchor matrix](../room-features/ROOM_FEATURES_GAME_DATA_AUDIT.md#source-contacts-appearance-and-physical-capacity)).
  A rush there would read the override. A Shrine has been seen in that room in
  game.
- **A delivery can come due in `C_Boss01`.** Contract doors exist in the
  Surface O and P shop rooms (`RoomDataO.lua:755`, `RoomDataP.lua:679`), so a
  run can hold a pending delivery when it enters `C_Boss01`. `BossZagreus01`
  is the room's only encounter (`RoomDataC.lua:11`; set as `room.Encounter`
  at `RunLogic.lua:613`); it inherits `BossEncounter`
  (`EncounterData_Boss.lua:1572-1573`; `EncounterData.lua:913-924`) and is
  neither noncombat nor `SkipEndEncounterEffects` (only
  `EncounterData_Generated.lua:1189` declares that). So `StartEncounter`
  reaches `EndEncounterEffects` (`RoomLogic.lua:1930-1931`), passes its guards
  (`:2870,2928`) and ticks the countdown (`:2965`); `C_Boss01` declares no
  `IgnoreEncounterUses` (only `RoomDataN.lua:3801` does). The delivery trait's
  uses are its `RoomDelay` (`TraitData.lua:998-1010`;
  `SurfaceShopLogic.lua:478-480`); at zero its removal (`RoomLogic.lua:2998`)
  spawns the item at a surface spawn point or the hero
  (`SurfaceShopLogic.lua:583-608`). `C_Boss01`'s `SkipTimedDropResources`
  (`RoomDataC.lua:55`) only holds `RoomsPerUpgrade.DropResources` drops
  (`TraitLogic.lua:2896-2899`). A delivery built there reads `BlockGiftBoons`
  and no room override.
- **A ship wheel never draws Devotion.** `ShipsEncounterSetup` runs first in
  each phase (`EncounterSets.lua:476,559,584`) and draws with
  `ChooseRoomReward(..., IgnoreForcedReward)` (`RoomLogic.lua:1432`; reroll
  `InteractLogic.lua:1482`), which skips only the forced block
  (`RewardLogic.lua:66-120`); store entries still check their requirements
  (`:53`). Devotion requires `RequiredMinExits = 2` (`LootData.lua:1676-1679`),
  which counts `MapState.OfferedExitDoors` (`RequirementsLogic.lua:831-843`).
  That set is emptied at room setup (`RoomLogic.lua:319`) and written only by
  `AssignRoomToExitDoor` (`:4101`), called by `DoUnlockRoomExits` (`:3986`,
  after the encounter), a secret door (`:4886`, at most one), the Contract
  door in shop rooms (`EventLogic.lua:1893`) and `Debug.lua:392`. At a wheel
  draw it holds at most one door.

## Planner disposition

The engine judges every trait-offer screen against its build in force, from
the offer source facts, room facts and pickup marks above;
[Trait Offers](../../design/TRAIT_OFFERS.md#build-in-force) owns that rule
and the close spends. It models the spawn, close rebuild, open rebuild, first
build at open and reroll, and not the Pom stale-target build, which has no
reachable trigger. Gorgon and the Echo replay keep their providers' own
source facts. The facts marked "not probed in game" (the spurned god's lost
zero Duo chance, the restock timing, Big and Triple Pom Yarn) are modelled
from source.

## Discrepancies

Resolved against earlier audit statements:

1. **Big and Triple Poms are not forced Common.** Only the exact name
   `StackUpgrade` is (`RoomLogic.lua:2100-2101`). Big and Triple roll
   `BoonData` chances and set `RarityBoosted`, so they spend Yarn.
2. **The lost `BlockRarities` is reachable.** A Trial's spurned god is
   reset by a Steady Growth or Embryo interval at its own encounter end, or
   rebuilt by a delivery screen closed first in the room.
3. **Sea Star copies only Poms, after the close.** No boon declares
   `CanDuplicate`; the copy is created after the source's close loop.
4. **A rushed Shrine item can land in a miniboss room** (`O_MiniBoss02`).
5. **The Travel Deal restock is built inside the bought screen's close**, not
   before it: it spawns at the close notification and is rebuilt by the same
   close.
6. **Bespoke NPC menus never fail `PassRarityCheck`.** Their options are all
   Common and the check passes Common, so the one-redraw rule recorded in the
   [matrix](TRAIT_GIVER_EFFECT_MATRIX.md#notes) (note o) never fires.

## Open questions

Resolved from source:

1. **Pom target eligibility** is the full `IsTraitEligible` with bans
   allowed ([Pom](#pom-stackonly)).
2. **NPC Yarn spends** follow the giver table under
   [Close-time spends](#close-time-spends). The Big Pom case is not probed in
   game.
3. **Favor on NPC screens.** Favor reaches every built field NPC, Hermes,
   Chaos and Big and Triple Pom table; Hades' rows stay Common; bespoke menus
   roll no rarity ([Encounter NPCs](#encounter-npcs)).

Nothing in this audit remains **UNVERIFIED** at source level; the facts
marked "not probed in game" still await an in-game check.
