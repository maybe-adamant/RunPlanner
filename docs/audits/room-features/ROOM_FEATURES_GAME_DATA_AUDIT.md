# Room Features Game-Data Audit

## Status and scope

This is the consolidated source audit for the optional and automatic room
features that are consequential to the modeled run: natural resource element
gains, Pools of Purging, Shrines of Hermes, Stygian Wells and challenge
switches. It records source
contacts, realized hosts, spacing and physical-capacity rules, inventories,
effect matrices, bounded uncertainties, and the current schema-71 planner
dispositions.

This audit owns feature-specific game facts. The shared post-encounter
interaction boundary is owned by [Acquisition Delivery and Room
Settlement](../rewards-and-acquisition/ACQUISITION_DELIVERY_AND_ROOM_SETTLEMENT.md), and the one entered-
room chronology and fixed lifecycle checkpoints are owned by [Room Action
Order](../rooms-and-routes/ROOM_ACTION_ORDER_GAME_DATA_AUDIT.md). Those authorities are linked
here rather than reproduced as a second lifecycle matrix. This document does
not prescribe schema, commands, UI, module boundaries, or delivery sequencing.

The evidence below was checked against the installed Hades II scripts on the
dates retained from the focused audits: 2026-08-16 for Resources and Shrines,
2026-08-24 for Pools and Wells. Source evidence is not a claim of live-game
validation.

## Source and disposition map

| Superseded source                            | Unique claims retained here or in the surviving authority                                                                                                                                                                                                                                                                           |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Natural Resources source audit               | Resource tool/element mapping, successful interaction boundary, run-local cap, point spacing/capacity/room declaration matrix, and selected-success planner abstraction retained in **Natural Resources**.                                                                                                                          |
| Purging Pool source audit                    | Physical F/G/H Postboss hosts, challenge-switch realization, shop-aware candidate predicate, stack removal, reroll boundary, and schema-71 sale disposition retained in **Pools of Purging**.                                                                                                                                       |
| Shrine delivery source audit                 | Shrine host/chance/anchor matrix, three-offer inventory, pending delivery/rush/forced completion, Spell reservation, Travel Deal refill, and planner disposition retained in **Shrines of Hermes**. Shared acquisition ordering remains in the acquisition and room-action authorities.                                             |
| Stygian Well source audit                    | Well host/spacing/anchor matrix, complete 25-identity effect table, repeat and temporary-use exceptions, consequential items, and schema-71 disposition retained in **Stygian Wells**. Ixion's exact SecretPoint host/count matrix remains with the [route-detour authority](../rooms-and-routes/ROUTE_DETOURS_GAME_DATA_AUDIT.md). |
| Shop and Well lifecycle source audit         | Shared Shop/Well/Shrine post-outgoing boundary and RequiredNotInStore conclusion already survive in `../rewards-and-acquisition/ACQUISITION_DELIVERY_AND_ROOM_SETTLEMENT.md`; feature-specific pool facts are retained in this audit.                                                                                               |
| Boss completion source audit                 | Boss-death/Judgment and effect-neutral reward facts are retained in the Boss section of `../rooms-and-routes/ROOM_ACTION_ORDER_GAME_DATA_AUDIT.md`; Shrine delivery remains here only for its feature-specific source facts.                                                                                                        |
| Fountain and Postboss lifecycle source audit | Fountain, persistent N Hub, Postboss, rack, and Cleanup chronology are retained in the Fountains and Postboss section of `../rooms-and-routes/ROOM_ACTION_ORDER_GAME_DATA_AUDIT.md`; Well/Shrine availability remains here.                                                                                                         |

The map is claim-level rather than filename-based: a superseded audit is
removed only after the listed claims have a surviving home and its inbound
links have been repaired.

## Natural Resources

### Source contacts and scope

Primary sources are `WeaponShopData.lua` for the four level-two tools;
`HarvestLogic.lua` for `GrantElementFromTool`, the four manual interaction
paths, and `AutoHarvestOnExit`; `HarvestPresentation.lua` for successful
manual fishing; `RoomLogic.lua` for the exit-time checkpoint;
`RunLogic.lua` for run-local `ToolElementsSpawned`; and
`TraitData_Essence.lua` for the resulting hidden traits. The focused evidence
was checked on 2026-08-16.

Meta-resource yields, gathering probabilities, tool costs, and presentation
are outside this audit unless they change element support. The colloquial
“herbing grants Earth” is not exact: Earth belongs to the upgraded Shovel's
digging interaction, not ordinary `HarvestPoint` flora.

### Tool, chance, and element matrix

| Successful interaction        | Source tool        | Upgraded tool       | Base chance | Resulting trait | Element |
| ----------------------------- | ------------------ | ------------------- | ----------: | --------------- | ------- |
| Fully mine a deposit          | `ToolPickaxe`      | `ToolPickaxe2`      |        0.50 | `FireEssence`   | Fire    |
| Successfully exorcise a shade | `ToolExorcismBook` | `ToolExorcismBook2` |        0.50 | `AirEssence`    | Air     |
| Dig a seed/resource spot      | `ToolShovel`       | `ToolShovel2`       |        0.50 | `EarthEssence`  | Earth   |
| Successfully catch a fish     | `ToolFishingRod`   | `ToolFishingRod2`   |        0.50 | `WaterEssence`  | Water   |

`GrantElementFromTool` requires the named upgraded tool, rejects a tool that
has already succeeded during the run, and rejects a dead hero. An eligible
attempt rolls `ElementChance * LuckMultiplier`; 0.50 is the base chance, not a
guaranteed result. A failed roll does not spend the tool. A success sets
`CurrentRun.ToolElementsSpawned[toolName]`, so each exact upgraded tool can
grant at most one element in a run. The four families are independent and can
therefore yield at most one Fire, Air, Earth, and Water.

The roll is reached only after a successful boundary: digging after the reward
is granted, mining after the deposit is fully depleted, exorcism after the
successful resource sequence, and fishing after a successful catch. Cancelled,
failed, partial, or unusable interactions do not roll.

### Manual and automatic collection

Manual paths call `GrantElementFromTool` directly. With
`WorldUpgradeAutoHarvestOnExit`, `AutoHarvestOnExit` finds still-usable
Harvest, Shovel, Pickaxe, Exorcism, and Fishing points during `LeaveRoom` and
invokes their exit-use functions with presentation delays suppressed. It does
not grant a second roll after a point was manually consumed; it consumes a
still-usable point through the same per-tool success cap.

Exit collection occurs after room-local Cleanup interactions and exit
selection, before the next room starts. Its element can affect the next room,
not decisions already resolved in the room being left. The resulting hidden
traits inherit `FireBoon`, `AirBoon`, `EarthBoon`, and `WaterBoon` respectively
and participate in ordinary element and infusion logic; accompanying meta
resources are not the modeled effect.

### Point spacing, capacity, and room declarations

The element roll is downstream of physical point generation. The source
lookback requirements are:

| Family          | Same-family lookback                      |
| --------------- | ----------------------------------------- |
| Shovel / Earth  | no Shovel point in the previous 4 rooms   |
| Pickaxe / Fire  | no Pickaxe point in the previous 4 rooms  |
| Exorcism / Air  | no Exorcism point in the previous 6 rooms |
| Fishing / Water | no Fishing point in the previous 5 rooms  |

Every family also excludes every other tool-point family in the immediately
previous room. Each base list then ends with a collection-or-accumulation
`OrRequirements`: the collection branch passes only below a lifetime-gain
threshold (Nightshade 12, Silver 62, Psyche 1500, a fish not yet caught;
`RoomDataF.lua:80-290`), so a mature profile passes only the accumulation
branch, a `ChanceToPlay 0.5` with a longer window from the paired family:
Shovel and Pickaxe, Exorcism and Fishing exclude each other in the previous 2
rooms (`RoomDataF.lua:93,147,218,269`; same in G, I, O, P and Q), 5 in N
(`RoomDataN.lua:102,159,233,287,2838`) and 1 in H, equal to its base. Every
Exorcism list also holds `BiomeDepthCache >= 2` (`RoomDataF.lua:162-166`, G
171, H 182, I 183, N 175, O 172, P 201, Q 211; `HarvestData.lua:620`). The
cache `CreateRoom` reads is the depth of the room being left, which
`GetBiomeDepth` counts back to the last `NextRoomSet` room and `LeaveRoom`
recommits only after the doors were made (`RunLogic.lua:1893-1908`,
`RoomLogic.lua:4373`). A later biome's Intro is created from the previous
Postboss at 1 and stands at 1, so neither the Intro nor its second room ever
holds an Exorcism; F's Opening stands at 0 (`RoomDataF.lua:409`, shared
by F_Opening02 and 03 through inheritance) and leaves at 1, so F's first three
rooms never do; N's Opening and PreHub are created at 0. Recorded runs agree:
29 natural Exorcisms, none rolled below 2, across 116 rooms that were.
"Rooms" are `RoomHistory` entries: `CreateRoom` rolls a point
(`RunLogic.lua:647-705`) in the room left just before entry, which a restore
re-creates for its untaken doors (`RoomLogic.lua:1577,3916`), so a
`SumPrevRooms = n` window holds the room left just before the target's entry
and the `n - 1` entries before it. Hub returns, side rooms and restored main
rooms each count, and a restored room's point counts at its latest entry. N
expands off-diagonal windows to three rooms and uses same-family windows of
12 (Shovel/Pickaxe), 16 (Exorcism), and 14 (Fishing); H uses a two-room
same-family window. Each family normally has a per-biome limit of one; a
matching familiar raises that limit by one; a declaration can force a point or
ignore the biome limit.
These are point-generation facts, not element cooldowns. A spawned point that
fails its element roll still consumes spacing and biome-count capacity in the
game.

A room's own requirement list replaces the base one. F, G, I, N, O and P
`Story01` and `H_Bridge01` replace Shovel and Pickaxe with lists that keep only
the completed-run, tools-incantation, prior-biome-resource and
collection/accumulation terms and no `SumPrevRooms` term (`RoomDataF.lua:3198,3224`,
`RoomDataG.lua:2598,2629`, `RoomDataH.lua:890,922`, `RoomDataI.lua:3054,3086`,
`RoomDataN.lua:3639,3666`, `RoomDataO.lua:2767,2794`, `RoomDataP.lua:2268,2295`):
those two points ignore every same- and cross-family window as the target,
while the rooms' Exorcism and Fishing keep the base lists and later rooms'
own windows still count a point placed there. `BaseChaos` likewise drops all
windows for its three families (`RoomDataChaos.lua:50,71,97`). No runtime code
rewrites these lists (`RunLogic.lua:680,691` only falls back to the defaults).
`BaseChaos` also sets `ResourcePointsIgnoredByBiomeRequirements`
(`RoomDataChaos.lua:17`), the only room to do so: its points never increment the
room's `Num*Points` or `BiomeHarvestPointsSeen` (`HarvestLogic.lua:60,91,133,174`),
so no later room's window or biome limit sees a Chaos point.

| Tool-point family | Default ordinary room families | Chaos declaration |
| ----------------- | ------------------------------ | ----------------- |
| Pickaxe / Mine    | F, G, H, I, N, O, P, Q         | Yes               |
| Exorcism / Spirit | F, G, H, I, N, O, P, Q         | No                |
| Shovel / Dig      | F, G, H, I, N, O, P, Q         | Yes               |
| Fishing / Fish    | F, G, H, I, P, Q               | Yes               |

Individual room declarations override these defaults. N and O default
Fishing to false but have specific positive rooms. Chaos disables Exorcism but
can declare the other three. Source declaration contacts are
`RoomDataF.lua` through `RoomDataQ.lua` and `RoomDataChaos.lua`.

`CreateRoom` evaluates a room's `ShovelPointForceRequirements` and
`PickaxePointForceRequirements` before its ordinary requirements
(`RunLogic.lua:674-731`). A passing one sets the point's success with no
spacing term and no biome limit (the limit lives in
`GetHarvestPointSpawnChance`, `HarvestLogic.lua:244-252`), and the room keeps
both simple points only when both are forced. A forced point spawns and is
tallied like any other, so later rooms' windows count it. The branches are:

| Branch      | Requirements                                                                                                                                                                                                                    | Rooms (entered room; seed, ore)                                                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Last run    | `WeaponsUnlocked` of the tool; the realm's `LastUnderworldRunRecord` or `LastSurfaceRunRecord` entered the room; neither that record's nor `CurrentRun`'s `ResourcesGained` holds the biome's seed (Shovel) or ore (Pickaxe)    | F_Boss01/02 (F_PreBoss01; Nightshade seed, Silver), G_PreBoss01 (G_PreBoss01; Cattail seed, Lime), I_Boss01 (I_Boss01; Poppy seed, Marble), N_Boss01/02 (N_PreBoss01; Garlic seed, Bronze), O_Boss01/02 (O_PreBoss01; Mandrake seed, Iron), P_Boss01 (P_PreBoss01; Olive seed, Adamant) |
| Familiar    | `NoFamiliarShovelPointFoundThisBiome` / `NoFamiliarPickaxePointFoundThisBiome` (`RequirementsData.lua:2548-2567`): Hound (Shovel) or Raven (Pickaxe) equipped and no point of the family in `CurrentRun.BiomeHarvestPointsSeen` | I_PreBoss01, I_PreBoss02 (inherited, `RoomDataI.lua:1071`), P_PreBoss01                                                                                                                                                                                                                 |
| Either      | An `OrRequirements` of the familiar and last-run branches                                                                                                                                                                       | H_PreBoss01 (H_PreBoss01; Wheat seed, Glassrock), Q_PreBoss01 (Q_PreBoss01; Snakereed seed, Scales)                                                                                                                                                                                     |
| New profile | Lifetime Silver of at most 5 (Pickaxe) or lifetime Bronze below 1 (Pickaxe)                                                                                                                                                     | F_Opening01-03, N_PreHub01; not modeled, since a mature profile never meets them                                                                                                                                                                                                        |

In a run, a biome's seed and ore come from that biome's Shovel and Pickaxe
points, whose weighted options are one per `RoomSetName`
(`HarvestData.lua`). The only other in-run source found is Narcissus' Silver
gift (`TraitData_Narcissus.lua:246`), a Surface reward that never precedes the
Underworld F force; other sources are not judged.

| Room kind                                  | Declared families                                                              | Capacity after point generation                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordinary room                              | Shovel, Pickaxe, Exorcism, and Fishing when declaration and requirements allow | At most one simple point (Shovel/Pickaxe, except two forced simple points) and one complex point (Exorcism/Fishing); one simple and one complex may coexist |
| `AllowOnlyOneToolHarvestableResource` room | Any family that passes its requirements                                        | At most one tool-backed point across all four                                                                                                               |
| Chaos                                      | Shovel, Pickaxe, Fishing; Exorcism disabled by base declaration                | At most one tool-backed point across declared families; ordinary biome limits ignored, all-tool capacity retained                                           |

The focused declaration evidence includes: F Fishing disabled in
MiniBoss01/02, Combat02/03/09/22, Boss01, PostBoss01; G Boss01 disables all;
H Fishing disabled in MiniBoss01, Combat05/09/13, Boss01 and all families in
PostBoss01; I Fishing disabled in Combat02/03/04/05/08/09/15/16/18/20/21/22,
MiniBoss01/03, Story01 while MiniBoss02 enables it; N Fishing enabled only in
Opening01, Shop01, PreBoss01, Combat16, Story01, all Hub points disabled,
Fishing disabled in Sub01-15, and Exorcism disabled in Combat08; O Fishing
enabled only in Intro, Boss01, Devotion01, Reprieve01, Story01 and all
PostBoss01 points disabled; P Fishing disabled in Combat02/04/08/09/12/18/19,
MiniBoss01/02, Boss01 and Exorcism disabled in Combat09; Q Fishing disabled
in Combat03/08 and all families in Boss01. Q_Combat12-16 inherit
`HasFishingPoint` from `BaseQ`, but their maps place no `FishingPoint`, and
`SetupHarvestPoints` spawns nothing without one (`HarvestLogic.lua:176-184`):
they host no Fishing. Every other declared room places at least one map
object (`ShovelPoint`, `PickaxePoint`, `ExorcismPoint`, `FishingPoint`) for
each family it declares, and none for a family it does not; a catalog test
holds the declarations to the counts `catalog:map-points` extracts.
Chaos_01-06 inherit the Chaos base table. F/G Reprieve and Story, N Story, and
O Reprieve/Story ignore biome limits.

### Current planner disposition

The planner chooses one protected selected-success singleton per upgraded tool
family. An authored `Add` for Mine, Exorcism, Dig, or Fish means the selected
successful interaction, not an arbitrary physical point or a free probability
checkbox. The selected room must be declaration-eligible, reserve its
source-required lookback and room-local capacity, and acquire exactly one
matching element at the automatic room-exit checkpoint. As in `CreateRoom`, a
door's creation rolls the points of the room behind it, and the walk judges
each target as it enters that room, by the room's own rules against the
targets before it and those sharing the room: a conflicting pair is a finding
of the later target alone, and of both when they share a room. Only a legal
target is a physical point. An ordinary door's target the plan does not take
finds at the door's creation, since the creating room authors its pick. A Hub
board room or side room is created before any visit enters it, and every
return re-creates its door, so its target is judged against the creation its
entry follows. Such a host no visit enters raises its finding where its last
chance closes: a board room as the Hub leaves through its completed exit, a
side room as its main room returns to the Hub. A plan that ends first leaves
the host past its end, raising nothing. Where a family may go, for the picker
and Draft, is a query over the walked route: a host is legal when placing the
family there adds no finding anywhere. A route-wide view of the targets is a
projection and never feeds legality. Execution may still look past a target,
suppressing every point its rule sees. Failed rolls, meta-only
points, the familiar's extra biome capacity, the biome limit as read across a
biome boundary, and manual-versus-auto choice are not modeled; the capacity
and boundary terms affect only which incidental points execution suppresses.
If a fixed or separately modeled point cannot be suppressed, it makes an
incompatible selected-success placement unavailable rather than being treated
as a hidden failed roll.

The rules are a mature profile's: windows take the accumulation branch's
paired values, and an Exorcism target needs its room created at
`BiomeDepthCache` 2 or more, read from the walk's own depth at that room's
creation (its source's entry depth for a fixed link). A target in a room with
a force branch for its family is exempt from its own spacing and biome limit,
and two forced targets share the room; later targets still count it. The
familiar branch is decided from the loadout: a family has one target, so the
plan has seen none of it earlier in the biome, and
execution suppresses the incidental points a target's own rule sees, which
also keeps the last-run branch's current-run term true. The last run is the
route's previous-run tool flag for that biome and family
([Route Loadout](../../design/AUTHORED_PROJECT_MODEL.md#route-loadout)): on,
the branch holds; off, the room has no force for the family. A refused host
names the flags that would make it legal. Every tool unlock is
assumed, as for natural points. A point the game may force beside a target is
still suppressed when the target's rule sees it; the module realizes points
at `SetupHarvestPoints`, so the plan's points hold either way. One no target's
rule sees, such as the Hound's I_PreBoss01 Shovel point with no Shovel
target, stays `native` and grants no element.

Every raw room declaration explicitly names supported families, including an
empty list; the normalized catalog owns support, mapping, lookback, and
capacity. An authored placement made impossible by later edits remains
repairable invalid state rather than being silently moved or removed.

## Pools of Purging

### Source contacts and realized hosts

The evidence was checked on 2026-08-24. Primary sources are
`RoomDataF.lua:2561-2640`, `RoomDataG.lua:1053-1123`,
`RoomDataH.lua:1852-2012`; `RoomLogic.lua:4064-4069, 4891-4918`;
`ObstacleData.lua:3312-3365`; and `SellTraitLogic.lua:1-53, 71-92, 327-386`
with `TraitLogic.lua:1202-1210, 1547-1559` for removal and history.

The only supported physical hosts are `F_PostBoss01`, `G_PostBoss01`, and
`H_PostBoss01`. F/G declare `SellShopSpawnChance = 1.0` and require
`WorldUpgradePostBossSellTraitShops`; H declares chance 1.0 without that local
requirement. Each owns a Postboss `ChallengeSwitchBase` slot. The surface
`SellTraitShrineUpgrade = true` marker is not the realization rule and does
not create a Pool outside these hosts. `HandleSecretSpawns` requires a
remaining physical challenge-switch ID and `IsSellTraitShopEligible` success.

The Pool remains locked during the encounter. `DoUnlockRoomExits` makes it
usable only after outgoing exits are generated, so a sale cannot alter the
already-generated exits. Physical challenge-switch capacity is shared with
other switch-backed features; the source exposes no generic room-feature
count.

The Postboss fountain is `BlockExitUntilUsed`, and `UseHealthFountain`
unlocks the exits, and so the Pool, after applying its rarity effects
(`InteractLogic.lua:741-814`; `AddRarityToTraits` has no wait,
`TraitLogic.lua:2978-3040`). Room setup generates the options
(`RoomLogic.lua:4908-4918`); `OpenSellTraitMenu` regenerates them only when a
listed name is no longer held or its rarity changed (`SellTraitLogic.lua:70-91`).
Between fountain use and opening, the keepsake rack's equip callbacks only add
traits or reward priorities (`KeepsakeLogic.lua:106-164, 1320-1332`;
`PowersLogic.lua:4840-4917`) and unequipping removes only the keepsake
(`KeepsakeLogic.lua:166-258`). Its Fated invalidation removes the Jeweled Pom
`GrantedTrait` (`KeepsakeLogic.lua:1222-1253`), a Hades boon added without a
rarity (`PowersLogic.lua:4909-4911`) and so never listed. No Stygian Well item
removes a held trait or changes its rarity (see **Stygian Wells**). The
inventory present at fountain use is therefore the one the Pool opens with.

### Offers and sale effects

`GenerateSellTraitValues` retains current traits only when
`IsGodTrait(name, { ForShop = true })` and `trait.Rarity` hold. `ForShop = true`
admits Hermes and eligible field-loot sources marked
`TreatAsGodLootByShops`; unslotted and Duo traits can therefore qualify.
The candidate map is keyed by trait name, and `GenerateSellTraitShop` selects
up to three distinct random names without replacement into a plain list, which
is shorter when fewer names are eligible (`SellTraitLogic.lua:14-43`).
`CreateSellButtons` re-keys the options by trait name and lays them out in
`pairs()` hash order, one per row (`SellTraitLogic.lua:120-142, 316-320`), so a
shorter list packs upward without gaps and no entry has a stable position. The
player may sell any displayed entry or none. Selling one displayed name calls
`RemoveWeaponTrait(name)` until no instance remains, so all stacks of that
name are removed. Gold amount, permanent-upgrade requirements, and pricing are
sim-neutral.

The Pool participates in the shared Store reroll system. Sales are unlimited
per visit; each removes its entry without refilling it. A reroll
(`SellTraitScreenReroll`, `SellTraitLogic.lua:379-387`) redraws the whole list
from the current traits, so sold traits are gone and up to three slots fill
again. It excludes one random remaining option only while the previous
generation left unshown values, so the new list draws from one trait fewer
and may show fewer slots; other previous options can return. The k-th
reroll of the Pool in a room costs k from the shared reroll pool, on a counter
(`SpentRerolls["SellTraits"]`) separate from the Well's.

### Current schema-71 planner disposition

Schema 59 represents forced physical Pools on the F/G/H Postboss occurrences.
Its initial list pins up to three distinct eligible names; a blank slot stays
native, and a slot is required only once a sale uses it. Each reroll is a room action whose
list is pinned slot by slot (an unpinned slot stays native) and assessed
against the traits held at that reroll, and each sale names its list. Its
left/middle/right slots are planner presentation of
that unordered set, and the native fill takes the blank slots in that order. Each selected sale is an ordinary ranked Cleanup action,
validates against the shop-aware God-trait predicate at Pool entry, requires
the selected name to remain equipped at its action prefix, removes every
current stack, and retains previously-picked history for
`BlockOfferIfPreviouslyPicked` behavior.

## Shrines of Hermes

### Source contacts, appearance, and physical capacity

The evidence was checked on 2026-08-16. Primary sources are `RoomData.lua` and
`RoomDataI/N/O/P/Q.lua`; `RoomLogic.lua` (`HandleSecretSpawns`,
`IsSurfaceShopEligible`, `EndEncounterEffects`, `DoUnlockRoomExits`);
`StoreData.lua`, `StoreLogic.lua`, `SurfaceShopData.lua`,
`SurfaceShopLogic.lua`; `TraitData.lua`, `TraitLogic.lua`,
`EventPresentation.lua`, `NPCData_Hermes.lua`; and
`EncounterSets.lua`, `RequirementsData.lua`, `RequirementsLogic.lua`.

The Shrine store and the Shrine object are separate. The store rolls at room
entry (`RunShopGeneration`, `StoreLogic.lua:436-451`) with no anchor check: it
needs `WorldUpgradeSurfaceShops`, `BiomeDepthCache >= 3`, no Shrine object in
this room or the two before it, and the room's chance flag
(`RunLogic.lua:635-636`). Base chance is zero (`RoomData.lua:588`), so no
Underworld room rolls it; declarations provide:

| Host family         | Chance / rule                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `N_Shop01`          | 0.25                                                                                       |
| Eligible N subrooms | 0.08                                                                                       |
| Ordinary O          | 0.125                                                                                      |
| Ordinary P          | 0.13                                                                                       |
| Ordinary Q          | 0.10                                                                                       |
| N/O/P Postboss      | forced at 1.0, subject to Postboss Shrine upgrade                                          |
| O/P Reprieve        | chance 1.0                                                                                 |
| I                   | no ordinary Shrine spawn chance; participates only in final delivery through `I_PreBoss01` |

The `SumPrevRooms = 3` requirement reads the room's `SurfaceShop` field in
the current room plus the two latest `RoomHistory` entries without filtering
biome, encounter, room class, Hub, side room, Shop, Boss/Postboss, or Chaos.
That field is the spawned object, so a store without its object never counts
for spacing. A forced room bypasses the ordinary eligibility requirement. A
World Shop room's own store overwrites the rolled one
(`StoreLogic.lua:443-451`).

The object spawns in `HandleSecretSpawns` only on a free
`ChallengeSwitchBase` (`RoomLogic.lua:4921-4929`). Where none is free the
store still exists without its object: it cannot be bought from, but its
stock blocks the room's exit rewards through `RequiredNotInStore`, which reads
the room's store whatever stands in it (`RequirementsLogic.lua:1161-1172`).
The Well chance is zero on every Surface biome and the Shrine chance on every
Underworld one, so no room rolls both stores. The exact map-anchor matrix, counted from
`Maps/bin/<Room>.thing_bin` like the Well matrix below, is:

| Route | Ordinary maps with a `ChallengeSwitchBase`                                | Counts in host order                                                      |
| ----- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| N     | `N_Sub01`-`N_Sub04`, `N_Sub06`-`N_Sub15`                                  | each 1                                                                    |
| O     | `O_Combat02`-`O_Combat15`, `O_Devotion01`, `O_MiniBoss02`, `O_Reprieve01` | combats `2,1,1,1,2,1,1,1,1,1,2,1,1,1`; Devotion 1; miniboss 2; Reprieve 1 |
| P     | `P_Combat01`-`P_Combat03`, `P_Combat05`-`P_Combat19`, `P_Reprieve01`      | `1,2,1`; `2,2,2,1,2,2,1,2,2,1,2,2,1,2,1`; Reprieve 1                      |
| Q     | `Q_Combat01`-`Q_Combat13`, `Q_Combat16`                                   | `1,1,1,2,1,1,1,2,2,2,2,1,1`; `Q_Combat16` 1                               |

Declaration-eligible zero-anchor rooms, where the store rolls and never has
its object, are `N_Shop01`, `N_Sub05`, `O_Combat01`, `O_MiniBoss01`,
`P_Combat04`, `Q_Combat14`, `Q_Combat15` and the eligible Intro, Story,
miniboss, Preboss and Boss maps of O, P and Q. Intro, Hub, Story, ordinary
Shop, Boss, Preboss, and Q Postboss maps have no usable anchor. N/O/P Postboss maps retain one anchor. `HandleSecretSpawns`
(`RoomLogic.lua:4891-5045`) visits Well, Sell Shop, Shrine, Challenge Switch
and Meta Reward Stand in that order; each eligible object takes a random free
anchor (`RemoveRandomValue`), so the order decides which objects fit, not
where they stand. `F_PostBoss01`, `G_PostBoss01`, `H_PostBoss01` and
`Dream_PostBoss01` pin the Well to one anchor (`WellShopChallengeBaseId`);
`Dream_PostBoss02` and `Dream_PostBoss03` inherit the Dream pin. An object
drawing from a single remaining anchor has no roll: in the two-anchor F, G and H
Postboss maps the Pool always stands on the anchor the pinned Well leaves.
Resources, fountains, Gift Racks, and Nemesis use separate systems. The source exposes no generic `NumRoomFeatures` or
passive-feature capacity.

### Inventory and effect matrix

`SurfaceShop` produces exactly three initial offers: one weighted first-group
offer and two without-replacement second-group offers.

| First-group offer    | Weight |
| -------------------- | -----: |
| `HealBigDrop`        |   0.25 |
| `RoomRewardHealDrop` |   1.50 |
| `ArmorBigBoost`      |   0.25 |
| `ArmorBoost`         |   1.00 |
| `LastStandDrop`      |   1.50 |
| `GiftDrop`           |   0.15 |

| Second-group offer  |
| ------------------- |
| `SpellDrop`         |
| `ShopHermesUpgrade` |
| `MaxHealthDrop`     |
| `MaxManaDrop`       |
| `BlindBoxLoot`      |
| `TalentDrop`        |

The `SpellDrop` option alone adds `PathFalse` on
`CurrentRun.Hero.TraitDictionary.SuitHexAspect` (`StoreData.lua` `SurfaceShop`
second group): the Shrine never offers a Spell Drop to Aspect of Selene, while
Charon's `WorldShop` Spell entry and room-reward `SpellDropRequirements` do not.

`LastStandDrop` retains `MissingLastStand` during generation and purchase;
`FillInShopOptions` filters it before weighted selection. `RequiredNotInStore`
observes the complete pre-purchase inventory: visible Hermes, Spell, and
Talent names suppress their corresponding outgoing reward requirements. The
live Hammer requirement still checks `WeaponUpgradeDrop`, but the Hammer group
in the source is commented out and cannot produce that option. Pending SpellDrop sets
`CurrentRun.PendingSpellDrop`. The installed source never clears the flag, so
for the rest of the run, after delivery and pickup too, it blocks later
SpellDrop stock (`StoreData.lua:162, 297`) and the Selene room reward
(`RequirementsData.lua:1349`); ordinary use records independently retain the
SpellDrop exclusion.

### Purchase, delivery, and Travel Deal facts

Each materialized offer receives an integer `RoomDelay` from 2 through 8.
Normal purchase creates a `StorePendingDeliveryItem` with the exact payload,
encounter-use countdown, purchase depth, and expiration action. Qualifying
encounter completions decrement it; noncombat, skipped, ignored-use, and
otherwise nonqualifying encounters do not. Expiration spawns a required
pickup, which is mandatory when delivered. A rushed purchase removes pending
state and spawns the exact item as ordinary, abandonable loot when the Shrine
screen closes.
Multiple purchases remain independent. The forced fourth-biome Preboss flush
delivers all pending Shrine items when `EnteredBiomes == 4`: Dream non-Q
Preboss rooms use `ShopRoomEvents` with `AutocompleteSurfaceShopDelivery`
(`EncounterSets.lua:415–430`). Q uses `SpawnHermesInPerson` on either route
(`RoomDataQ.lua:1275–1300`, `EventPresentation.lua:3526–3563`). A Q entered
earlier does not flush. The planner uses the resolved itinerary ordinal, not
the room's biome name or terminality, for the shared required delivery-pickup
product.

Travel Deal applies its first-purchase treatment. Only the first rush
made while holding it refills its vacated slot with a fresh SurfaceShop option, excluding
the rushed and visible names first and then using ordinary fallback. A normal
delayed purchase does not refill. `Gold Gold Gold` and Infernal Contract are
World Shop mechanisms and do not add Shrine offers.

Shrine prices use the shop multiplier of the
[reward audit](../rewards-and-acquisition/REWARD_GAME_DATA_AUDIT.md#prices) on
each item's ConsumableData or LootData cost, with no entry overrides
(`SurfaceShopLogic.lua:95-133`). An order costs
`round(round(base × M) × DelayPriceDiscount[RoomDelay])`; the factors are
1.3, 1.2 … 0.6 for delays 1-8, and a longer delay takes the last
(`SurfaceShopData.lua:1-17`). A rush pays `SpeedUpResourceCosts`,
`round(base × M × ImpatienceMultiplier 1.5)` less the order price, so an
ordered-then-rushed item totals the impatience price. Every purchase sets
`FirstPurchase`; under Travel Deal the first one reprices every item,
including the rush of the item it ordered (`SurfaceShopLogic.lua:353-397`).

The shared distinction is that Shrine purchase schedules delivery, while the
later spawned object is an ordinary required pickup. The complete chronology,
including which checkpoint can host or advance that delivery, remains in the
acquisition and room-action authorities.

### Planner disposition

Shrine presence is authored at exact ordinary and forced Postboss hosts, with
all three visible offers always authored. Its anchor is a free one or, only
where none is free, None: a store without its object that sells nothing and
is left out of the Shrine spacing while its stock blocks exit rewards. There is no Interact/random-inventory
bypass because visible names can affect host-room outgoing exclusions before
purchase. Inventory owns each visible reward type and the `RoomDelay` rolled
with it, so every stocked item, bought or not, takes its authored delay in the
game. Hidden payload and
pickup-owned detail—including Mystery Boon's eventual God and trait offer—are
authored only on the concrete rushed or delayed delivery pickup. Each
purchase is exactly one timeline purchase action that owns its rush and order,
from which the Travel Deal source follows. Pending delivery, delivery host,
and Spell reservation are derived products. A rushed purchase ranks one optional source-room pickup;
a delayed purchase is scheduled at source cleanup, counts qualifying later
encounter-end effects, and materializes at its reached host. Side-room Shrines
use the same source rule but do not consume a newly scheduled or older pending
use. Entering the fourth entered biome's Preboss flushes pending deliveries into
required pickups that gate the exit. Numeric prices and economy remain sim-neutral.

## Stygian Wells

### Source contacts, hosts, spacing, and physical capacity

The evidence was refreshed on 2026-08-24. Primary sources are
`StoreData.lua:14-118` and `StoreLogic.lua:436-438, 1101-1201`;
`TraitData_Store.lua:15-510`; `ConsumableData.lua:944-955, 1202-1529`;
`RoomData.lua:572-587`; `RequirementsLogic.lua:1231-1254`;
`RoomLogic.lua:4056-4069, 4891-4918`; `TraitLogic.lua:1766-1807`;
`UpgradeChoiceLogic.lua:1124-1141`; and the already-owned route-detour and
rarity audits for downstream Spark and Yarn rules.

The declaration contacts for the inherited and forced room profiles are
`RoomDataF.lua:283, 1945, 2561`, `RoomDataG.lua:310, 488, 1055`,
`RoomDataH.lua:18, 1902`, and `RoomDataI.lua:346, 3487, 3902, 4086`.
Physical-anchor counts are map evidence from
`1GameData/Maps/bin/<Room>.thing_bin`, not a runtime probability inference.

The base Well declaration has `WellShopSpawnChance = 0.15`, requires the Well
upgrade, biome depth at least three, and a depth gap of at least four from
`LastWellShopDepth` (three intervening rooms); every Surface room set (N, O, P,
Q) sets the chance to 0.0. A realized Well
also requires an available `ChallengeSwitchBase`. Forced Wells share the
spacing history.

| Biome | Ordinary hosts                                       | `ChallengeSwitchBase` counts in host order                                  | Chance |
| ----- | ---------------------------------------------------- | --------------------------------------------------------------------------- | -----: |
| F     | `F_Combat01`-`F_Combat22`                            | `1,1,2,1,2,2,1,1,1,2,2,2,2,2,2,2,1,2,1,1,1,1`                               |   0.25 |
| G     | `G_Combat01`-`G_Combat03`, `G_Combat07`-`G_Combat20` | `1,2,2,1,1,2,2,2,2,1,1,1,1,2,1,1,1`                                         |   0.30 |
| H     | `H_Combat01`-`H_Combat15`                            | each 1                                                                      |   0.35 |
| I     | `I_Combat01`-`I_Combat24`, `I_MiniBoss01/02`         | combats `3,2,2,2,2,2,2,2,2,1,2,1,1,2,2,1,1,2,1,1,2,3,1,1`; minibosses `2,2` |   0.08 |

The source does not declare a standalone ordinary Well name list: F/G/H/I
biome profiles provide inherited chances and room declarations can override
them. Explicit zero overrides are `F_PreBoss01`, `G_PreBoss01`,
`I_PostBoss01`, `I_ChronosFlashback01`, and `I_DeathAreaRestored`.
`F_PostBoss01`, `G_PostBoss01`, and `H_PostBoss01` each have two anchors and
own forced, upgrade-gated Wells; I has no matching forced Postboss Well.
`G_Combat04`-`06`, `I_PostBoss01`, `I_Story01`, and `I_Reprieve01` provide
representative physical/declaration exclusions. The planner resolves these
facts through unique room declarations and does not reconstruct a biome-name
matrix.

The Well is installed during room setup but locked through combat;
`DoUnlockRoomExits` first completes outgoing generation and then makes it
usable. The shared action chronology is therefore post-outgoing, while the
Well-specific interaction is immediate and paid.

### Complete inventory and disposition matrix

`RoomShop` has at most three offers: one from the eight-entry healing/defensive
weighted group, then remaining options from ten traits and seven consumables.
The complete live 25-identity pool is:

Player-facing Well names come from the matching English `DisplayName` entries
in `Game/Text/en/TraitText.en.sjson`, rather than from the runtime identities
below. The catalog retains both: the identity drives simulation and the display
name drives authoring. Representative pairs include `ArmorBoostStore` / **Splintered
Shield**, `RandomStoreItem` / **Fateful Twist**, `TemporaryBoonRarityTrait` /
**Yarn of Ariadne**, `TemporaryForcedSecretDoorTrait` / **Spark of Ixion**, and
`LimitedSwapTraitDrop` / **Sacrificial Hymn**; the catalog regression owns the
complete 25-name matrix.

| Identity                                  | Exact game effect                                                        | Current planner disposition                                                |
| ----------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `ArmorBoostStore`                         | Grants 20 armor                                                          | Consumable record and item armor, kept under no damage                     |
| `DamageSelfDrop`                          | Pays gold for 10-30 health damage                                        | Immediate; health and payout deferred                                      |
| `HealDropRange`                           | Heals 21-39% maximum health                                              | Immediate; health deferred                                                 |
| `EmptyMaxHealthShopItem`                  | Adds 25 maximum health without healing                                   | Consumable under its own name; health deferred                             |
| `FirstHitHealTrait`                       | Next hit heals 100% of damage; stacks add uses                           | Ledger only; uses spent by play                                            |
| `TemporaryDoorHealTrait`                  | Heals 10% maximum health after next three transitions                    | Timed instance, 3 room uses; heal deferred                                 |
| `TemporaryHealExpirationTrait`            | Heals 50% maximum health after four encounters                           | Timed instance, 4 encounter uses; expiry heal deferred                     |
| `LastStandShopItem`                       | Adds a Last Stand restoring 40% health and Magick                        | Consumable under its own name; live ineligibility is an execution mismatch |
| `TemporaryImprovedSecondaryTrait`         | 1.40 secondary damage for five encounters                                | Timed instance, 5 encounter uses; combat deferred                          |
| `TemporaryImprovedCastTrait`              | 1.35 Cast damage for five encounters                                     | Timed instance, 5 encounter uses; combat deferred                          |
| `TemporaryMoveSpeedTrait`                 | 1.20 movement speed for eight encounters                                 | Timed instance, 8 encounter uses; movement deferred                        |
| `TemporaryBoonRarityTrait` (Yarn)         | Next eligible God offer: +1 Rare, +0.25 Epic, +0.10 Duo, +0.10 Legendary | Consequential rarity ledger                                                |
| `TemporaryImprovedExTrait`                | 1.50 Omega damage for six encounters                                     | Timed instance, 6 encounter uses; combat deferred                          |
| `TemporaryImprovedDefenseTrait`           | 0.90 incoming health damage for five encounters                          | Timed instance, 5 encounter uses; combat deferred                          |
| `TemporaryDiscountTrait`                  | 0.70 Store costs for six encounters                                      | Timed instance, 6 encounter uses; gates later Well offers; prices modeled  |
| `TemporaryForcedSecretDoorTrait` (Spark)  | Adds one forced secret-door use                                          | Consequential Chaos topology                                               |
| `TemporaryEmptySlotDamageTrait`           | Triple damage for six encounters while a core slot is empty              | Timed instance, 6 encounter uses; gates later Well offers; combat deferred |
| `ExtendedShopTrait`                       | Next whitelisted temporary Well trait lasts for two boss uses            | Charge converting the next eligible direct purchase                        |
| `MetaCurrencyRange`                       | Grants 20-40 Bones                                                       | Immediate; meta resource deferred                                          |
| `MetaCardPointsCommonRange`               | Grants 6-12 Ashes                                                        | Immediate; meta resource deferred                                          |
| `MemPointsCommonRange`                    | Grants 20-30 Psyche                                                      | Immediate; meta resource deferred                                          |
| `SeedMysteryRange`                        | Grants two Mystery Seeds                                                 | Immediate; meta resource deferred                                          |
| `RandomStoreItem`                         | Awards one eligible item from a closed nested pool                       | Applies its authored result as that item's grant                           |
| `LimitedManaRegenDrop`                    | Regenerates 500 Magick over three seconds                                | Ledger only; Magick pool depleted by play                                  |
| `LimitedSwapTraitDrop` (Sacrificial Hymn) | One forced replacement; replacement gains +2 levels and next rarity tier | Consequential next eligible trait offer                                    |

Each Well item costs its `ResourceCosts.Money` times the shop multiplier of the
[reward audit](../rewards-and-acquisition/REWARD_GAME_DATA_AUDIT.md#prices),
rounded once (`StoreLogic.lua:807-835`):
Splintered Shield 40, Life Essence 21-39, Centaur Soul 110, Breath of Eros 15,
HydraLite 45, Charity Bottle 115, Kiss of Styx 200, Chimaera Jerky 35, Braid of
Atlas 30, Ignited Ichor 10, Yarn 70, Witch's Mark 45, Python Scales 30, Ferry
Voucher 80, Spark 55, Danaid Dagger 10, Archaic Seal 90, Exhumed Remains 40-80
in steps of 2, Dust Parcel 30-60 in steps of 5, Faint Flicker 20-30, Gaia's
Gift 30, Fateful Twist 45, Mist Veil 10 and Sacrificial Hymn 25
(`TraitData_Store.lua`, `ConsumableData.lua:1200-1500`). Price of Midas costs
health, not gold (`Cost = 0`, `ConsumableData.lua:1329-1340`). The ranged
items price from the amount rolled when stocked: `HealCostPerPercent`,
`CostPerMetaCurrency`, `CostPerMetaCardPointsCommon` and
`CostPerMemPointsCommon` (`InteractLogic.lua:1218-1231`). Every rolled amount
is a `RandomFloat` between its bounds, rounded by `ProcessValue`: to an integer
for the `AsInt` resource counts, to the percent for Life Essence's heal
fraction (`TraitLogic.lua:252, 340-358`). Each end price is therefore half as
likely as an inner one.

A purchase sets `FirstPurchase`; buying a Voucher, or the room's first purchase
under Travel Deal, clears every option's processing so it reprices from base
keeping its rolled amount (`StoreLogic.lua:1165-1240`), as a reroll's fresh
items do. A Fateful Twist that awards the Voucher instead multiplies each open
option's current rounded price by 0.7 and rounds again
(`AwardRandomStoreItem`, `StoreLogic.lua:1386-1393`); after a Travel Deal
first purchase those options were already cleared and reprice from base.

`RandomStoreItem`'s nested pool includes Yarn, Discount, and Last Stand but
not Spark, Sacrificial Hymn, Empty Slot, or Extended. `AwardRandomStoreItem`
adds a trait result through `AddTraitToHero` directly, so a result is never a
direct purchase: it is not counted in `WellShopPurchases`, neither consumes nor
receives an Extended boss lifetime, and never stacks onto a held instance.

### Repetition, temporary use, and direct consequential effects

Initial offers are distinct within one Well, and a Travel Deal refill excludes
the purchased and still-visible names in that Well. `HandleStorePurchase`
calls `FillInShopOptions` for that refill before applying the triggering item's
effect. `AwardRandomStoreItem` instead evaluates Fateful Twist's nested pool
when that item is used, so earlier purchases can change its result eligibility.
A later Well may repeat an earlier identity. A repurchased timed trait is a
separate instance with its own uses; only `FirstHitHealTrait`
(`IncreaseUsesOnStack`) adds its uses to the held instance. The exact source
offer exceptions are: `TemporaryDiscountTrait` is ineligible while held;
`TemporaryEmptySlotDamageTrait` is ineligible while held and requires an empty
primary or secondary core slot; and `LastStandShopItem` is offered only while a
Last Stand is missing. These are declaration-specific requirements, not a
global no-repeat rule.

The exact `ExtendedShopTrait.ValidPermanentItemsLookup` whitelist is
`TemporaryDoorHealTrait`, `TemporaryImprovedSecondaryTrait`,
`TemporaryImprovedCastTrait`, `TemporaryMoveSpeedTrait`,
`TemporaryImprovedExTrait`, `TemporaryImprovedDefenseTrait`,
`TemporaryDiscountTrait`, and `TemporaryEmptySlotDamageTrait`. A direct Well
purchase of one of these can receive the two-boss-use lifetime and consumes an
Extended use; `TemporaryHealExpirationTrait` (Charity Bottle) is not eligible.
A Fateful Twist result is never extended: `AwardRandomStoreItem` adds its trait
directly (`StoreLogic.lua:1366-1386`), outside the purchase rows that Extended
marks permanent (`StoreLogic.lua:886-895`).
Repeated Spark and Yarn instances stack as one-use state; Sacrificial Hymn adds
one replacement use. `CurrentRun.WellShopPurchases` counts every direct
purchase by identity (`StoreLogic.lua:1167-1170`).

Timed Well traits spend uses on one native clock (`RoomLogic.lua:2928-2976,
4264`): `UsesAsEncounters` at the room's main encounter end unless the room
sets `IgnoreEncounterUses` (the N side rooms); `UsesAsBosses` at a Boss
encounter without `SkipBossTraits`; and `UsesAsRooms` at every `LeaveRoom`,
including the Ephyra restored-room departures of a parent room, each Hub
revisit and the Hub handoff. A trait whose uses reach zero is removed.

The three direct run-consequential identities are:

- **Spark of Ixion** (`TemporaryForcedSecretDoorTrait`) requires the first
  Chaos pickup, is unavailable in Dream runs, and is consumed only when a
  force-capable physical `SecretPoint` creates the next Chaos gate. The
  forced branch precedes natural chance, preserves the ordinary route
  history, and is fully detailed by the [route-detour authority](../rooms-and-routes/ROUTE_DETOURS_GAME_DATA_AUDIT.md);
  this audit does not duplicate its room-by-room SecretPoint matrix.
- **Yarn of Ariadne** (`TemporaryBoonRarityTrait`) contributes the declared
  rarity bonuses to the next eligible God-loot offer that does not ignore
  temporary rarity. One use is consumed when that choice screen closes
  (`RarityBoosted` without `ForceCommonWithoutCurse`,
  `UpgradeChoiceLogic.lua:1127-1129`), not merely when an offer is generated.
  `GodLootOnly` also admits loot treated as god loot by shops, so the Artemis,
  Athena (Gorgon included, unless its rarity bonus exceeds one level) and
  Dionysus encounter screens spend a use, and an Ordinary curse use, like an
  Olympian screen. Hades sets `IgnoreTempRarityBonus` and `BlockForceCommon`
  (`NPCData_Hades.lua:17-21`), so his screen spends neither. None of these
  encounter loots has priority upgrades, so none spends Sacrificial Hymn. The
  complete rarity ledger remains in
  `../traits/BOON_RARITY_LEDGER_GAME_DATA_AUDIT.md`.
- **Sacrificial Hymn** (`LimitedSwapTraitDrop`) creates one
  `LimitedSwapBonusTrait` use with `ExchangeLevelBonus = 2`. The next eligible
  boon offer attempts one random replacement; if the replacement set is
  nonempty, one replacement is shown and is optional to take. The use is
  consumed when the choice screen closes, whether or not it is selected. An
  empty replacement set leaves the use intact. Its `ForceSwaps` branch precedes
  the ordinary 10% replacement roll and therefore still applies while
  Ordinary has disabled that roll.

### Current planner disposition

Forced F/G/H Postboss Wells are always present. The initial stock pins any of
its three slots; a blank slot stays native, and a slot is required only once a
purchase uses it. A reroll
(`RerollStore`, `StoreLogic.lua:261-277`) regenerates every slot and then
blanks each slot bought earlier in the room (`IndexesPurchased`), except the
room's first purchase under Travel Deal, whose slot was restocked in place and
is not recorded (`StoreLogic.lua:1179-1201`). Each reroll is a room action whose
restocked slots are pinned optionally (an unpinned slot stays native), assessed
against the state at that reroll; each purchase names its roll and slot, and a
bought slot must be pinned. The k-th Well reroll in a room costs k
(`SpentRerolls["WellShop"]`); the random one-name exclusion is not modelled. Each purchase is a paid,
atomic Cleanup action and never enters the free-pickup alternative-interaction
lifecycle. Travel Deal owns one same-group refill from the first ranked
qualifying purchase, assessed before its item effect. Initial inventory,
refill generation, and Twist acquisition each use their own reached context.
A Twist result is required only for its purchase and applies within that same
action; an unpurchased retained result is dormant. Each catalog item declares
its grant: a timed trait instance with its uses and clock, a charge (Ixion and
its automatically derived next host-capable Chaos gate, Yarn, Sacrificial
Hymn, Extended), a consumable acquired under its own identity (Kiss of Styx,
Centaur Soul), an immediate effect, or a play-spent holding recorded only by
the purchase ledger. The Well state holds every active timed instance with its
remaining uses and clock, the charges, and the direct-purchase ledger; the
[execution protocol](../../design/EXECUTION_PROTOCOL.md#conformance) owns which of
them execution checks. Boss uses are spent only at a Boss-room defeat
(`bossDefeated` is emitted only for the BossRoom lifecycle profile); Zagreus'
`C_Boss01` is a ContractBoss room, so neither the game (`SkipBossTraits`) nor
the planner spends one there. Last Stand remains an exact
concrete paid consumable; a failed live predicate is an execution mismatch, and
the planner owns no Death Defiance capacity ledger. Health, damage, Magick,
gold, price, and meta-resource amounts remain sim-neutral. Wells and Pools are the
only room features whose stock may stay native slot by slot, initially and at
each reroll; Shrines and Shops remain fully authored because their visible
inventory can affect other generation rules.

## Challenge Switches

### Source contacts, variants and spawn

The evidence was checked on 2026-11-03 against `ObstacleData.lua:3040-3274`,
`EncounterSets.lua:760-790`, `RoomLogic.lua` (`HandleSecretSpawns`,
4870-4995; `StartEncounter`, 1900-1913; `LeaveRoom`, 4213), `EventLogic.lua`
(`HandleChallengeLoot`, 507-575), `EncounterLogic.lua:2105-2124`,
`InteractLogic.lua:869` and `RoomDataH.lua:306` / `RoomDataO.lua:294`.

There are three kinds and five variants, drawn by weight over the variants
eligible at the time: Time (`TimeChallengeSwitch_Money`, gold, weight 4);
Perfect Clear (`_Pom`, needing an upgradable trait, weight 3; `_MaxHealth`,
weight 1); Elite (`_Talent`, Path of Stars, needing `TalentLegal`, weight 5;
`_MaxMana`, weight 2). At most one switch spawns in a room: one object is
picked from the union of the eligible kinds' variants.

The chance flag is rolled at room creation: 0.15, 0.25 on Fields-era F rooms,
0 on special rooms. Existence, variant, encounter, its generated roster and
its money store are rolled at room entry. Spawn needs a free
`ChallengeSwitchBase` after the Well, Sell Shop and Shrine took theirs, no
active bounty, at least three rooms since the last switch
(`LastChallengeDepth`, set at entry whether or not the switch is used), and a
biome-depth floor per RoomSet: `BiomeDepthCache >= 5`, replaced by `>= 1` in
Fields (`BaseH`) and Thessaly (`BaseO`). Elite also needs biome depth 3.
World-upgrade unlocks are profile facts.

### Press, encounter and claim

The switch is usable once the doors open (`DoUnlockRoomExits` sets
`ReadyToUse` after `RandomSynchronize()`, so switch randomness does not shift
door draws). The first press records and starts the encounter fixed at entry;
the second claims. The challenge encounter is neither the room's encounter nor
an override, so it fires no encounter-end effects (no Steady Growth tick, trait
uses, keepsake advance or Experimental Hammer decay), but it inherits
`CountsForRoomEncounterDepth` and advances encounter depth. Leaving the room
during the fight (`EndedEarly`, whose only writer is `LeaveRoom`) leaves it
uncompleted and unclaimable.

At the claim, Perfect Clear after a hit gives the Onion
(`RoomRewardConsolationPrize`); Time gives gold, times the money multiplier
held when the challenge ends (`EndChallengeEncounter`,
`EncounterLogic.lua:2139-2141`); Elite has no fail state. The Time value
starts at `StartingValue` 100 (`ValueDepthRamp` 0) and, after
`DecayStartDelay` 8 s, loses `ValueDecayAmount` 1 every `LootDecayInterval`
1 s × the switch's `IntervalMultiplier` 0.3, down to `MinValue` 10
(`EncounterData_TimeChallenge.lua:39-44`, `ObstacleData.lua:3103-3110`,
`HandleChallengeLootDecay`, `EventLogic.lua:576-616`): 100 within 8 s, 90 at
about 11 s and the floor from about 35 s. A `BlockMoney` curse floors it at 0
and `ChallengeDecayIncrease` traits speed the decay.
A fight without damage also rolls a 5% bonus Nectar (`GiftDrop`) for every
kind, spawned bare, without a `RunProgress` level (owner-settled: kept, with no
level-up). Rewards spawn directly: no
counted store draw and no offer history. Sea Star duplicates apply to the
consumables (Pom, Max Health, Max Magick, Path of Stars, Onion, Nectar), not
to Time's gold; the Nectar is also `LastRewardEligible`, Time Piece
goldifiable and Artificer-convertible.

### Current planner disposition

The switch is an observed Overview fact of its host room, authored with its
variant, the kind's encounter customization or Elite pin, and one press whose
outcome (left, finished, hitless, failed) and bonus Nectar are authored. Spawn rules are findings on the switch's Overview owner and halt
the room at its Overview like the Well and Shrine placement findings (owner
settled): biome depth by RoomSet, spacing, anchor capacity shared with Well,
Pool and Shrine, and the kind and variant gates. The planner assumes every
Crossroads unlock (mature profile). Time gold is not authored: the ledger pays
a fixed 90 ([gold estimate assumptions](../../design/GOLD_ESTIMATE_ASSUMPTIONS.md#player-behaviour)).
Not modeled: a left fight's partial kill gold,
Elite attribute game-state requirements, the run's `BannedEliteAttributes`,
the H `ChallengeSwitchBlockedByFieldsLoot` exit gate and bounties. Draft
never authors a switch.

## Bounded uncertainties and exclusions

The following remain explicit and outside this audit's modeled contract:

- profile, familiar, and meta-progression predicates that can force or suppress
  resource points;
- physical point probabilities and failed resource rolls;
- exact affordability, health, damage, Magick, gold, and meta-resource amounts;
- Store reroll currency and the random one-name reroll exclusion;
- the combat, health and economy effects of timed Well traits, whose existence
  and remaining uses are modeled;
- changes to the installed Ixion SecretPoint host matrix, whose current
  declaration-backed counts live in the [route-detour authority](../rooms-and-routes/ROUTE_DETOURS_GAME_DATA_AUDIT.md);
- future changes to source pools or permanent upgrades; and
- unsupported feature families or interaction details not declared by the
  current schema-71 catalog.

These boundaries preserve source/model discrepancies rather than encoding
generic permissive values. Any future expansion should update this audit's
feature section and its surviving lifecycle authority together.
