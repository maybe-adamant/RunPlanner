# Boon Screen Build Model

## Objective

Every trait-offer screen (god, Hermes, Pom, Hammer, Chaos, NPC) is judged
against the **build in force when its pickup is opened**, from three explicit
inputs combined by one rule that mirrors the game's `SetTraitsOnLoot`. The
planner authors outcomes; the engine judges the authored screen against that
build's domain. It does not roll dice. Today every source assembles its own
`TraitOfferSourceContext`, so room facts and build arguments are applied in
some sources and not others. That inconsistency is the defect family this
plan closes.

Game facts below are read from `1GameData/Scripts` (2026-12-03). Anything
not traced is marked **UNVERIFIED**.

## Corrections to the brief

1. **No Shrine delivery can reach an Anomaly.** Anomaly doors require
   `PathFalse IsDreamRun` and `BiomesReached G` (`RoomData.lua:609-646`,
   checked at `RoomLogic.lua:5071`). Hermes Shrines spawn only in N/O/P/Q
   (the only non-zero `SurfaceShopSpawnChance` entries are in
   `RoomDataN/O/P/Q.lua`; the base value is 0, `RoomData.lua:588`). A
   normal underworld run has no Shrine, and a Dream Dive has no Anomaly. The
   Dream pool does mix biomes (`DreamRunLogic.lua:6`: G H I O P Q, then F
   and N added at `:23-24`), so a delivery **can** fall due in an underworld
   Trial room. The real cross-cases are therefore a delivery into a Trial room
   (surface Trials N/O/P exist too, `EncounterData_Devotion.lua:204-232`) and
   into a miniboss room.
2. **The Pool sale at `TradeLogic.lua:191` is the Nemesis trade sale**
   (`TradeDoExchange`). A Purging Pool sale touches no loot
   (`SellTraitLogic.lua:327-329`) and stays silent.
3. **The game already reads the Devotion block from the room.** The 32-Duo
   exclusion reads `CurrentRun.CurrentRoom.ChosenRewardType`
   (`TraitData.lua:868-874`), which is a fact of the room. The engine instead
   derives it from the offer's own reward type
   (`devotionNoDuo: offer.rewardType === 'Devotion'`) and merges it with the
   spawn argument `BlockRarities = { Duo }`. These are two different facts
   with two different lifetimes.
4. **The last-resort pass does not ignore the chance table.** It walks
   `RarityRollOrder` (Common, Rare, Epic, Duo, Legendary;
   `TraitData.lua:713`). The last rarity wins when it has a **present** chance
   entry (zero counts, because Lua zero is truthy) and a non-empty bucket
   (`TraitLogic.lua:1963-1991`). Forced Common empties the table, so only
   Common can be rescued. `BlockRarities` writes present zeros
   (`TraitLogic.lua:1781-1785`), which is why a Trial god can still show one
   of the five Duos. The pass is skipped when Denial is above 0
   (`:1964-1965`). The engine already models all three passes exactly
   (`initial-composition.ts` `finalRescue`/`replacementRescue`, about
   `:334-372` and `:574-603`). No fill work is needed.
5. **Spawn flags are sticky, and `BlockRarities` is not.** `CreateLoot`
   stores `IgnoreRoomRarityBonus` on the loot (`RoomLogic.lua:2255`).
   `SetTraitsOnLoot` ORs the three ignore flags into the loot and copies an
   argument `BoonRaritiesOverride` onto it (`TraitLogic.lua:1770-1775`).
   Every later rebuild therefore keeps those flags. Only `BlockRarities`
   (`:1781`) and `ExclusionNames` (reroll) live in the arguments alone. The
   "build in force" is therefore the **build's kind plus the loot's
   accumulated flags**, not just which call ran last.

## 1. Native build inventory

`SetTraitsOnLoot(loot, args)` (`TraitLogic.lua:1760`) is the one builder.
Chance tables come from `GetRarityChances(loot)` (`RoomLogic.lua:2126`), and
row eligibility from `IsTraitEligible` (`RunLogic.lua:99`) through
`GetEligibleUpgrades` (`UpgradeChoiceLogic.lua:899`). Every build reads
`CurrentRun.CurrentRoom`. Loot is only ever built in the room it lies in, so
the room facts are always those of the loot's own room.

### 1a. Spawn builds: `CreateLoot` calls `SetTraitsOnLoot(loot, args)` at `RoomLogic.lua:2266`

| Producer                                         | Site                                                                       | Arguments / flags that matter                                                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Room reward Boon / Hermes / Pom / Hammer / Trial | `RewardLogic.lua:359-393` (via `SpawnRoomReward`)                          | none                                                                                                                 |
| Trial pair (both gods, pre-combat)               | `EncounterLogic.lua:1686,1692`                                             | `BlockRarities={Duo}`                                                                                                |
| Trial spurned god (post-combat)                  | `RewardLogic.lua:396`                                                      | `BlockRarities={Duo}`; `ExchangeOnlyFromLootName` is stored but read nowhere (dead)                                  |
| Fields cages and optional rewards                | `RoomLogic.lua:5700,5735` (`SpawnRoomReward`)                              | none                                                                                                                 |
| Artificer conversion                             | `GiftLogic.lua:22-29` (`SpawnRoomReward`, Devotion and SpellDrop excluded) | none                                                                                                                 |
| World Shop god / Hermes item                     | `StoreLogic.lua:631,656` (`SpawnStoreItemInWorld`)                         | item `BoonRaritiesOverride` (boosted, `StoreLogic.lua:166,194,212`)                                                  |
| Shrine delivery (countdown, flush)               | `TraitLogic.lua:1342`, then mark `:1347`                                   | spawn reads the room override; `IgnoreRoomRarityBonus` is set **after** the build, so it is sticky for later builds  |
| Shrine rush                                      | `SurfaceShopLogic.lua:533`                                                 | never marked                                                                                                         |
| Mystery Box god                                  | `StoreLogic.lua:1340`                                                      | inherits the box's `IgnoreRoomRarityBonus` (set on a delivered box)                                                  |
| Echo Gold duplicate                              | `StoreLogic.lua:367`                                                       | `CreateLoot({Name, SpawnPoint})`: **no** item override (the override is used only to find the store row, `:335-340`) |
| Sea Star copy                                    | `UpgradeChoiceLogic.lua:1057`                                              | fresh loot, no arguments; created before the close loop                                                              |
| Echo last reward                                 | `EventLogic.lua:1557`                                                      | fresh loot, no arguments; built inside the Echo screen                                                               |
| Nemesis trade loot                               | `TradeLogic.lua:219`                                                       | `getOption` fields only                                                                                              |
| Hermes in person (first meeting)                 | `EventPresentation.lua:3625`; `NPCData_Hermes.lua:271`                     | none; profile-gated story, engine coverage **UNVERIFIED**                                                            |

### 1b. Rebuilds and resets

| Trigger                                              | Site                                              | Effect                                                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any upgrade screen closes                            | `UpgradeChoiceLogic.lua:1144-1153`                | every live loot in the room: chances recomputed, then `SetTraitsOnLoot(item)` **without arguments** (sticky flags kept, `BlockRarities` dropped)            |
| Steady Growth interval (`AddRarityToTraits`)         | `TraitLogic.lua:2919` → `:3044-3050`              | options set to nil, so they rebuild at open                                                                                                                 |
| Fountain-rarity keepsake                             | `InteractLogic.lua:769-773` → `AddRarityToTraits` | the same                                                                                                                                                    |
| Transcendent Embryo interval                         | `TraitLogic.lua:2953-2961`                        | chances recomputed and options set to nil (even with no blessing to change)                                                                                 |
| Nemesis trade sale                                   | `TradeLogic.lua:186-194`                          | options set to nil                                                                                                                                          |
| Open with options nil                                | `UpgradeChoiceLogic.lua:119-121`                  | `SetTraitsOnLoot(lootData)` with no arguments: the open-time build for NPC/Story screens, which never spawn loot, and for loot set to nil above             |
| Pom open with a stale target list                    | `UpgradeChoiceLogic.lua:122-131`                  | rebuild with no arguments; no reachable trigger (the Pool and Well unlock only with the exits, `RoomLogic.lua:3871,4055-4069`, after required loot is gone) |
| Screen reroll                                        | `UpgradeChoiceLogic.lua:714`                      | previous final chances frozen as override, `IgnoreAll` and `IgnoreRoom` set (sticky), one random shown item banned                                          |
| Hera supercharge, Latest Model (`AddRarityToTraits`) | `TraitLogic.lua:2825`; `PowersLogic.lua:3706`     | set to nil inside a screen, then superseded by that screen's close rebuild                                                                                  |

`SpawnAllLoot` and `RespawnAfterUse` (`EventLogic.lua:650,657`,
`InteractLogic.lua:721`) are test-only. `ForcedReward.ForcedUpgradeOptions`
(`RewardLogic.lua:375-378`) presets options. `BonusLootAmount`
(`RewardLogic.lua:384-389`) has no carrier. A **World Shop item is a live
loot until it is bought**, so every screen closed in the shop room rebuilds
it (`UpgradeChoiceLogic.lua:1146`). The engine does not model that rebuild
(§2).

### 1c. What one build reads

**Rarity** (`IsRarityForcedCommon`, `RoomLogic.lua:2093-2124`, then
`GetRarityChances`):

1. **Forced Common.** Any of the following empties the table:
   - the room's first-run flag (`:2095`);
   - the exact names `StackUpgrade` or `WeaponUpgrade` (`:2101-2105`);
   - `BoonData.ForceCommon`;
   - `ChaosCommonCurse` on god or shop-god loot without `BlockForceCommon`
     (`:2119-2121`).

   `AllowRarityOverride` exists only on `StackData` and is never read: the
   check reads `BoonData` (dead).

2. **Base table, chosen by exact name.** `StackUpgrade` uses `StackData`,
   `WeaponUpgrade` uses `WeaponData`, `HermesUpgrade` uses `HermesData`,
   and everything else uses `BoonData` (`:2131-2143`). All entries are
   zero-filled. **`StackUpgradeBig` and `StackUpgradeTriple` are therefore not
   forced Common and roll on `BoonData` chances.**
3. **Room override.** It replaces the table key by key unless the loot
   ignores the room (`:2145-2149`). Otherwise the loot's own override applies
   (`:2150-2155`). The room override wins over a boosted item, but only while
   the room is read.
4. **Bonuses.** Unless `IgnoreAllRarityBonus` is set (`:2156`), additive and
   multiplicative bonuses apply. With `IgnoreTempRarityBonus`, only unlimited
   bonuses count.
5. **`BlockRarities` zeros** (`TraitLogic.lua:1781-1785`).

**Eligibility.** `IsTraitEligible` checks `MaxAmount`, the Legacy and
Elemental gates, `BlockOfferIfPreviouslyPicked`, bans and
`GameStateRequirements`. The requirements read room facts:

- `BlockGiftBoons` is checked by `MoneyMultiplierBoon`
  (`TraitData_Hermes.lua:184-187`), `RoomRewardBonusBoon`
  (`TraitData_Poseidon.lua:2063-2068`) and `PlantHealthBoon`
  (`TraitData_Demeter.lua:1822-1825`). The flag is declared by the Anomaly
  rooms (`RoomDataAnomaly.lua:19`) and `C_Boss01` (`RoomDataC.lua:32`).
- `ChosenRewardType ~= Devotion` is checked by the `SynergyTrait` Duos. Five
  Duos replace that table (see the composition audit's Trial table).
- `ForceLootTableFirstRun` (`TraitLogic.lua:1794`).

**Pom targets use the same check.** A Pom's targets pass the same
`IsTraitEligible`, with bans allowed (`UpgradeChoiceLogic.lua:926-929`).
Room facts therefore bar Pom targets too: `PlantHealthBoon` is never a Pom
target in an Anomaly. Hermes boons are never Pom targets (`HermesUpgrade` is
not `GodLoot`, `LootData_Hermes.lua:7`). Duos and Legendaries are
`BlockStacking` (`TraitData.lua:878,830`).

**Fill.** The fill is rolled first (`TraitLogic.lua:1920-1947`), then filled
with exchanges (`:1949-1961`), then rescued (`:1963-1991`).

### 1d. Real cases the rule must decide

| Case                                                                                                                                                         | Build in force at open                                                         | Result the engine gets wrong today                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Artificer replacement in an Anomaly (Hermes screen)                                                                                                          | spawn, in an Anomaly room                                                      | Quick Buck is offered: the Artificer context omits `blockGiftBoons` (`acquisition-point-reached.ts` near `:668`) |
| Pom in an Anomaly holding Rich Soil (`PlantHealthBoon`)                                                                                                      | spawn                                                                          | it is offered as a target: Pom targets read history only (`history/upgrades.ts:72`)                              |
| Trial spurned god after Steady Growth or Embryo lands at the same encounter end (`RoomLogic.lua:3002` inside `EndEncounterEffects`, after `SpawnRoomReward`) | open rebuild with no arguments                                                 | the five Duos are refused: `devotionNoDuo` is held for the whole reward                                          |
| Trial spurned god after a delivery or other screen closes in the room                                                                                        | close rebuild with no arguments                                                | the same                                                                                                         |
| Trial god fallback Duo (Denial off)                                                                                                                          | spawn with `BlockRarities`                                                     | already correct (rescue from a present zero); keep its witness                                                   |
| Delivered god boon into a Trial room                                                                                                                         | spawn, then any rebuild                                                        | the 32 Duos are allowed: the delivery's reward type is not Devotion                                              |
| Delivered boon into a miniboss room                                                                                                                          | spawn reads the room override; any rebuild reads the item override or the base | correct only through the `deliveryTraitContext` special case                                                     |
| Echo Gold duplicate or Sea Star copy of a boosted or Trial source                                                                                            | fresh spawn, then the source's close rebuild                                   | inherits the source's `traitContext` (item override, `devotionNoDuo`) that the copy never had                    |
| Unbought World Shop boon after another shop screen closes                                                                                                    | close rebuild                                                                  | judged at purchase-time state (no pending record), which is close but misses the room's close points             |

## 2. Current engine map

- **Context type.** `TraitOfferSourceContext` (`traits/offer-domain.ts:23-42`)
  mixes three kinds of fact:
  - room facts: `blockGiftBoons`, `boonRarityRoomOverride`,
    `firstRunTraitKeys`, and half of `devotionNoDuo`;
  - offer source facts: `boonRarityItemOverride`,
    `suppressTemporaryBoonRarity`, `freshRarityOverride`,
    `stackBoostsSuppressed`, `ordinarySlotReplacement`,
    `gorgonResolvedRarity`, `resolvedProviderKey`;
  - a build argument: the other half of `devotionNoDuo`.
- **Where it is materialized.** The context is baked onto canonical rewards as
  `traitContext` (`materialization/model.ts:101,124,166,181,193`) and carried
  through 75 sites in 17 files.
- **Assembly sites, each different:**
  - `materialization/rooms/templates.ts:215-232` (room reward: all room facts
    plus first-run) and `:707-711` (wheel);
  - `generation/incoming-generation.ts:54-62,289-293` (candidate context
    without the room override or first-run) and `local-generation.ts:54,276-279`;
  - `offer-lifecycle/fields-optional-materialization.ts:111-112` and
    `reward-wheel-offer-point-materialized.ts:144-145,379`;
  - `shop/settlement.ts:353-357,598-601` (item override);
  - `encounter-acquisition/encounter-settlement.ts:250-258,896` and
    `gorgon-outcome.ts:44-60`;
  - `acquisition-point-reached.ts:208-224` (`deliveryTraitContext` with
    `traitOfferKeepsSpawnBuild`) and near `:668` (Artificer: room override
    only);
  - `trait-settlement/coordinator.ts`: re-defaults
    `devotionNoDuo ?? rewardType === 'Devotion'` at `:360,391,496`, adds
    `stackBoostsSuppressed` for Echo at `:1083-1087`, sets the Echo nested
    `freshRarityOverride` and forbidden replacement at `:1648-1652`, and sets
    the encounter context at `:1817-1824`;
  - `keepsakes/*` use `plainTraitOfferSource`.
- **Open-time state already exists.** `SimulationState.pendingTraitOffers`
  (`state/pending-trait-offers.ts`) records each spawned, unopened loot as
  `{context, stale, rebuilt}`.
  - Writers: `spawnPendingTraitOffers` and `applyTraitOfferContextTransition`
    (`screenCompleted` or `invalidated`).
  - Readers: `traitOfferGenerationState` and `traitOfferKeepsSpawnBuild`.
  - It owns the **state** of the build in force. It carries no build
    arguments, no sticky flags and no room facts.
  - Registered producers: incoming rewards, Fields, wheels, Hermes deliveries,
    the Sea Star copy (`role-settlement.ts:105-128`) and the Artificer
    replacement (`:375-378`). World Shop items are not registered.
- **The open chokepoint already exists.** `openReachedOffer`
  (`coordinator.ts:283-302`) is the one place an ordinary offer is opened.
  Encounter-owned screens and NPCs go through `settleEncounterTraitOffer`
  (`:1803`).
- **Rarity and fill.** `resolveTraitOfferSource` and
  `boonRarityFactsForOffer` (`traits/offers.ts:134-322`) build the ledger.
  `initial-composition.ts:240-290` builds the chance table, with forced Common
  clearing it, `devotionNoDuo` writing `Duo = 0` and the final rescue
  following Denial. All three passes are modeled. Candidates
  (`candidates/trait-offer/capability.ts:508-536`) read the captured context,
  so they inherit whatever the source assembled.
- **Pom levels.** `level-resolution-settlement.ts` receives only the build's
  trait history, and targets come from `isPomUpgradeTarget`. No room fact,
  no `IsTraitEligible` and no forced-Common or Big distinction apply.
- **Catalog.** `TraitOfferContextKey` is
  `'devotionNoDuo' | 'blockGiftBoons' | 'circeRemovableFearVow'`
  (`catalog-schema/traits.ts:582`; `hades2-catalog` `offer-catalog.ts:23`,
  `declarations/traits/index.ts:298`).

## 3. Proposed engine shape

### 3.1 Three products, each with one owner

| Product                | Owner                                                                                                         | Content                                                                                                                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Room offer facts**   | Room materialization: one product on the canonical room, from its declaration, route and resolved main reward | `blockGiftBoons`, room rarity override, first-run table and forced Common (route-gated), and `devotionRoom` (the room's chosen reward is Devotion)                                                                                                                            |
| **Offer source facts** | The producer contact that creates the loot (reward kernel, shop, encounter, NPC), from catalog declarations   | provider and loot name (the exact name picks the base table and forced Common), item override (boosted shop, Athena, Chaos data), data flags (`IgnoreTempRarityBonus`, `BlockForceCommon`), algorithm (staged, NPC, Chaos, Pom `StackOnly`), Gorgon and Echo replay specifics |
| **Build in force**     | `SimulationState.pendingTraitOffers`: the existing record, extended                                           | kind (`spawn`, `closeRebuild`, `openRebuild`, `reroll`), the substates it was built from (as today), spawn arguments (`blockedRarities`), and the loot's accumulated sticky flags (ignore room, ignore all, ignore temp, item override)                                       |

Offer source facts replace `traitContext` on canonical rewards. Copies (the
Gold duplicate, the Sea Star copy, the Echo last reward) carry their own
facts and never their source's. Room facts never ride on a reward: the
chokepoint reads them from the room the loot lies in.

### 3.2 Deriving the build in force

There is no new stage. The walk already orders every contact in the room. The
existing writers set the record:

- **Spawn** writes `spawn` with its arguments. A delivery's spawn also writes
  the sticky ignore-room mark, which the build itself does not read. A
  Mystery Box god inherits its box's flag.
- **Screen completion** writes `closeRebuild` with no arguments and keeps the
  sticky flags.
- **Invalidation** writes `stale`, so the open gives `openRebuild` from the
  open-time state.
- **A loot never spawned** (NPC, Story, unwrap) opens as `openRebuild`.
- **Reroll** stays as today: the whole chain is judged against the final
  screen's context, with the previous screen's chances frozen.

World Shop items join as spawned at entry, so closes in the shop room rebuild
them (open question 3).

### 3.3 The rule

One pure function owns the combination. It takes the three inputs and the
build state and returns the screen domain: eligibility context (room facts
plus source), the chance table (present or absent per rarity), the
replacement roll, final rescue on or off, and for a Pom the target domain.

1. Forced Common: from the room's first-run flag, the exact loot name, the
   Ordinary curse at the build state, or `BoonData.ForceCommon`.
2. Otherwise:
   - start from the base table by name;
   - apply the room override unless the sticky ignore-room flag is set,
     else the item override;
   - add bonuses unless ignore-all is set (temporary bonuses are skipped
     under ignore-temp).
3. Write `blockedRarities` zeros only when the kind is `spawn`.
4. Eligibility: run `assessTraitOption` with the room facts. Pom targets use
   the same eligibility with bans allowed, plus `isPomUpgradeTarget`.

The rule's home is `simulation/traits/`: the current `resolveTraitOfferSource`
grows into it, and `initial-composition` consumes its output unchanged.
Chaos keeps its own algorithm on the same chance table. Echo's replay and
Gorgon keep their provider-specific sources as offer source facts. They are
not loot builds.

### 3.4 Chokepoints

Every path goes through one of four:

1. `openReachedOffer`, for every ordinary loot: room reward, Fields, wheel,
   Artificer, delivery, shop, copies. It returns the generation state and the
   screen domain together.
2. `settleEncounterTraitOffer`, for encounter-owned and NPC screens (always
   `openRebuild` in the encounter's room).
3. Pom level resolution, which receives the same domain for its targets.
4. Candidate capabilities, which capture the domain the settlement used and
   never assemble one.

### 3.5 Deleted

- `traitContext` on the canonical reward types and its propagation sites.
- The per-source assembly in `templates.ts`, `incoming-generation.ts`,
  `local-generation.ts`, the Fields and wheel materialization, the shop
  settlement's item-override copies and the encounter-settlement and Gorgon
  room spreads (they become offer source facts).
- `deliveryTraitContext` and `traitOfferKeepsSpawnBuild`.
- The Artificer's separate `roomBoonRaritySource`.
- The coordinator's `devotionNoDuo ?? rewardType === 'Devotion'` defaults
  (three sites).
- `devotionNoDuo` itself, split into the room fact `devotionRoom` and the
  spawn argument `blockedRarities`.
- `roomBoonRaritySource`, `roomBoostsLoot` and `firstRunOfferSource` as
  per-source helpers, replaced by the room facts product. `roomBoostsLoot`
  stays only if the door-preview consumer still needs it.

The Echo nested context (`coordinator.ts:1648-1652`) is **not** deleted. It
becomes the Echo replay's offer source facts (open question 7).

## 4. Slices

Movement comes first and preserves behavior. Each behavior change is then its
own slice, with its deletions and primary witnesses.

| #   | Slice                                                                                                                                                                                                                                                                                                                            | Deletes                                                                        | Primary tests                                                                                                                                                           | Behaviour                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1   | Room offer facts on the canonical room, offer source facts on rewards, and one rule function behind the four chokepoints. Today's per-source results are reproduced exactly, including the Artificer gap and the reward-type Devotion fact.                                                                                      | `traitContext`, per-source assembly, coordinator defaults                      | rule unit tests in `test/simulation/traits`; `test:equivalence` byte-identical                                                                                          | none                                                                     |
| 2   | Build in force on the pending record: kind, spawn arguments and sticky flags. `BlockRarities` applies only to `spawn`. The delivery mark becomes a sticky flag.                                                                                                                                                                  | `deliveryTraitContext`, `traitOfferKeepsSpawnBuild`                            | `state/pending-trait-offers` tests; spurned god with a Steady Growth landing and with a delivery close; delivery-in-miniboss witnesses kept; Trial fallback Duo witness | relaxed: the five Duos after a rebuild                                   |
| 3   | Room facts are uniform for every build in the room. The catalog context `devotionNoDuo` becomes `devotionRoom` (catalog lane).                                                                                                                                                                                                   | `devotionNoDuo`                                                                | catalog normalization test; Anomaly Artificer screen; delivered god boon in a Trial room                                                                                | tightened: Anomaly gift boons, the 32 Duos on any screen in a Trial room |
| 4   | Pom targets take the rule's eligibility with room facts (`IsTraitEligible` with bans allowed), plus the exact-name forced Common against the Big and Triple `BoonData` chances, after the probe in open question 5.                                                                                                              | Pom-only target predicate path                                                 | `level-effects` tests; Pom in an Anomaly with Rich Soil                                                                                                                 | tightened                                                                |
| 5   | Copies and shop loot get their own builds: the Gold duplicate, Sea Star copy, Echo last reward and Nemesis trade loot carry their own source facts. World Shop items are registered at entry (if open question 3 is a yes).                                                                                                      | source-`traitContext` copying in `shop/settlement.ts` and `derived-rewards.ts` | Gold duplicate of a boosted boon; shop boon bought after another shop screen closed                                                                                     | small: copies lose a boost they never had                                |
| 6   | Documents: rewrite `TRAIT_OFFERS.md` "Generation-time context" around the build in force; update the composition audit (resolve the "Devotion Duo block after a rebuild" unknown, World Shop rebuild, corrections 1-5, the line drift `RoomLogic.lua:3002`) and the rarity ledger's miniboss delivery section. Delete this plan. | this plan                                                                      | n/a                                                                                                                                                                     | n/a                                                                      |

### Tracker

| #   | Status   |
| --- | -------- |
| 1   | proposed |
| 2   | proposed |
| 3   | proposed |
| 4   | proposed |
| 5   | proposed |
| 6   | proposed |

### Lanes

| When              | Lanes                                                                                                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every slice       | `test:engine`                                                                                                                                                                                   |
| Slice 3           | `test:catalog`                                                                                                                                                                                  |
| Slices 1-5        | `test:equivalence` before and after (slice 1 must be identical; slices 2-5 rebaseline with a named reason per digest family); `test:engine-corpus`, because settlement and pending state change |
| End of slices 2-5 | `test:draft` and `test:draft-corpus`, once and one corpus at a time: seeded starts read the screen domain, so drift is expected only in Trial, Anomaly, delivery and shop rooms                 |
| Slices 2-5        | `test:run-import` and `test:run-import-heavy`, because import acceptance reads candidates                                                                                                       |
| Slices 1-2        | `test:performance:compare`: the pending record grows, and `traitOfferContextProjection` must include the build kind, arguments, flags and room facts                                            |
| Batch end         | `npm run check` once                                                                                                                                                                            |

### Risks

- **Context identity.** If the deduplication projection omits the new
  inputs, distinct domains collapse into one candidate context. Slice 1 adds
  them to the projection, with a witness.
- **Slice 1 hides a behavior change.** Equivalence must stay byte-identical,
  and any drift is a stop.
- **Room facts for rooms with several rewards.** Fields and Ship rooms keep
  `ChosenRewardType` on the cage or wheel table (`InteractLogic.lua:1457,1482`).
  What the room's own value is there is **UNVERIFIED**, and it decides
  `devotionRoom` in those rooms.
- **Order inside one contact.** A delivery and the spurned god spawn at the
  same encounter end, and their relative order decides which build is in
  force. The engine's roster order already fixes the screen order. The
  slice 2 witnesses must use real roster orders.

### Schema and consumers

- **No authored shape change.** Findings only.
- **Some changes tighten domains.** Slices 3 and 4 make some previously valid
  plans invalid. AGENTS asks for a `schemaRevision` bump when that happens.
  Schema 105 is unreleased, so if this lands before 105 ships it rides in 105
  with no new bump, announced in the commit. Otherwise it is 105.1.
- **Consumers:**
  - Planner pickers, Draft and the run import keep the same entries; only
    their domains change.
  - The import should match more real runs, for example a recorded spurned
    god Duo after a rebuild.
  - The execution plan is unchanged unless open question 6 changes spends.
  - The game module is untouched.

## 5. Open questions (with leans)

1. **The Anomaly delivery case.** Drop "delivery into an Anomaly in a Dream
   Dive" as unreachable (correction 1)? _Lean: drop it. Its stand-ins are a
   delivery into a Trial room and into a miniboss room, both reachable. If
   you have seen one in game, that evidence wins._
2. **`C_Boss01` deliveries.** `C_Boss01` carries `BlockGiftBoons`. Whether a
   delivery or any trait screen can be built there (for example a Dream Dive
   through a Contract door) is **UNVERIFIED**. _Lean: the uniform rule covers
   it at no cost; add no test until a real case appears._
3. **World Shop rebuilds.** Should unbought World Shop items be modeled as
   live loot that shop-room closes rebuild? _Lean: yes, in slice 5. Today's
   purchase-time state is close but not the game's._
4. **The Devotion split.** Split `devotionNoDuo` into the room fact
   `devotionRoom` and the spawn argument `blockedRarities`, renaming the
   catalog context? _Lean: yes. The two facts have different lifetimes and
   different hosts._
5. **Pom target eligibility and Big Poms.** Should Pom targets take full
   `IsTraitEligible` (room facts, `MaxAmount`, previously picked, other
   requirements)? Should the Big and Triple Poms' `BoonData` chances widen
   their bucket beyond Common? Whether any level-bearing god trait lacks a
   Common level is **UNVERIFIED**. _Lean: room facts and requirements now. For
   the Big and Triple Poms, probe the catalog first and implement only if a
   real trait differs._
6. **Close spends.** Should the sticky spend flags (`ForceCommon`,
   `RarityBoosted`, `UseSwapTrait`, which the close reads to spend Ordinary,
   Yarn and Hymn) follow the build in force? _Lean: not in this plan. The
   audit's bounded unknown is unprobed in game. Note it, and probe before
   changing any spend._
7. **Echo replay and Gorgon.** Keep them as provider-specific offer source
   facts rather than deleting the Echo nested context? _Lean: keep. Neither
   is a `SetTraitsOnLoot` build._
8. **The open-time Pom rebuild.** It has no reachable trigger. Model it as a
   build kind anyway? _Lean: no code. It is listed in the inventory, and the
   test is added when a trigger appears._
9. **Schema.** Land before 105 ships so no bump is needed? _Lean: yes._
