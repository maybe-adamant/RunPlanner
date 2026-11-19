# All Together and Shop Traits Game-Data Audit

## Status and scope

Source audit completed against the installed Hades II scripts on 2026-08-15.
This document records the game facts needed to reason about:

- Hera's Legendary `AllElementalBoon` (All Together);
- the later free reward enabled by `InfernalContractBoon`; and
- Hermes's `RestockBoon` (Travel Deal).

This is not an implementation plan. It does not prescribe a persisted shape,
simulation product, command, UI, delivery gate, file placement, or commit
sequence. It separates literal game chronology from bounded planner
abstractions so a later plan does not accidentally turn one into the other.

The existing contract-entry and automatic-return evidence remains owned by
`../rooms-and-routes/ROUTE_DETOURS_GAME_DATA_AUDIT.md`. This audit begins with the trait awarded inside
`C_Boss01` and follows its later Shop consequence.

## Sources

Primary evidence:

- `TraitData_Hera.lua`: `AllElementalBoon` and its four `BoonSets`;
- `TraitLogic.lua`: `GrantBoons`, `AddTraitToHero`, and trait processing with
  no supplied rarity;
- `TraitData_Elementals.lua` and `TraitData.lua`: the eight granted Infusion
  declarations and `UnityTrait` inheritance;
- `LootData_Hera.lua`: Hera's offer pool;
- `TraitData_Hermes.lua`: `RestockBoon` and its rarity-scaled first-purchase
  discount;
- `StoreLogic.lua`: World Shop removal, first-purchase detection, physical-slot
  restocking, and Shop item registration;
- `SurfaceShopLogic.lua`: delayed Surface Shop purchase and expedited-delivery
  restock behavior;
- `InteractLogic.lua`: paid loot and consumable purchase contacts and zero-cost
  contract-item construction;
- `PowersLogic.lua` and `ResourceLogic.lua`: Time Piece conversion eligibility
  and the positive-cost predicate;
- `ConsumableData.lua` and `LootData.lua`: contract-option conversion facts and
  the Blind Box replacement behavior;
- `LootData_Hermes.lua` and `RewardLogic.lua`: Hermes's Shop-only god treatment
  and the ordinary Blind Box source domain;
- `EventLogic.lua`: `AwardContractTrait` and `SpawnZagContractRewards`;
- `TraitData.lua`: `InfernalContractBoon`;
- `EncounterData_Boss.lua`: the contract-room award event;
- `EncounterSets.lua`: the Shop-room event sequence;
- `StoreData.lua`: `WorldShop`, `I_WorldShop`, `Q_WorldShop`, and
  `ZagPedestalOptions`; and
- `RoomDataF/G/H/I/N/O/P/Q.lua`: World Shop hosts and later contract-pedestal
  destinations.

The supported ordinary Shop matrices and their exact option requirements
remain owned by `../rewards-and-acquisition/REWARD_GAME_DATA_AUDIT.md`.

## All Together

### Outer trait

`AllElementalBoon` is a normal Hera Legendary. Its ordinary offer eligibility
is therefore the declaration-owned Hera Legendary prerequisite already recorded
in `TRAIT_OFFER_POOLS_AND_DEPENDENCIES.md`. When acquired, the outer trait is
equipped normally and contributes one each of Aether, Earth, Air, Fire, and
Water.

Its acquisition callback is `GrantBoons`. The callback receives four ordered
source sets:

| Set   | First identity             | Second identity               |
| ----- | -------------------------- | ----------------------------- |
| Earth | `ElementalDamageBoon`      | `ElementalOlympianDamageBoon` |
| Fire  | `ElementalBaseDamageBoon`  | `ElementalRallyBoon`          |
| Air   | `ElementalDamageFloorBoon` | `ElementalDodgeBoon`          |
| Water | `ElementalHealthBoon`      | `ElementalDamageCapBoon`      |

These are four independent one-from-a-pair grants, not one four-option choice
and not four ordinary god offers.

### Per-set selection

For each set, `GrantBoons` constructs an eligible list from identities the hero
does not already own. It then chooses one eligible identity and directly calls
`AddTraitToHero`.

The resulting behavior is exact:

- neither identity owned: either member may be granted;
- exactly one identity owned: the other member is forced;
- both identities owned: that set grants nothing; and
- all four sets exhausted: All Together itself is still acquired, but the
  callback grants no child trait.

The callback does not call each child's ordinary `GameStateRequirements`.
Consequently the usual element threshold used to offer an Infusion does not
block the direct All Together grant.

There is one explicit additional acquisition requirement:
`ElementalOlympianDamageBoon` requires `AresFirstPickUp`. Under the planner's
fully progressed persistent baseline this fact is satisfied. It remains source
evidence rather than a run-history or element requirement.

### Rarity and provider history

The direct `AddTraitToHero` calls pass no rarity. `ProcessTraitData` sets a
trait's standard rarity only when a rarity argument is supplied, so these child
instances have no ordinary Common/Rare/Epic/Heroic rarity. Their inherited
`UnityTrait` presentation uses the custom Infusion frame and rarity name.

`FromLoot = true` affects trait application and presentation; it does not run a
god-loot pickup. The child grant therefore:

- adds the selected child directly to the hero as an equipped trait;
- contributes the child's normal gameplay and activation facts;
- does not increment the child's provider in `LootTypeHistory`; and
- does not add that provider to the ordinary god pool.

This is materially different from selecting the same Infusion from an
Olympian offer, where the containing loot source has its own history event.

It does still affect the source field named `CurrentRun.Hero.MetGods` while the
child remains equipped. That field is rebuilt from current traits through
`GetGodSourceName`, and each Infusion is indexed by exactly one Olympian loot
declaration. A matching All Together child can therefore satisfy the linked-god
side of a Hex God Sent requirement at the post-choice check without changing
`LootTypeHistory` or the ordinary god pool. The exact mapping and reevaluation
chronology are owned by the
[Hex Talent Layout audit](../loadout-and-progression/HEX_TALENT_LAYOUT_GAME_DATA_AUDIT.md).

### Grant chronology

The game loops over the four sets, directly adds each selected child, and calls
`CheckActivatedTraits` after the grant loop. Lua `pairs` does not define a
portable ordering guarantee for the four numeric set keys. No child choice
depends on a child granted by an earlier set, because the callback checks only
exact ownership plus the one persistent Ares requirement.

The source-significant result is therefore the complete set of zero to four
direct child grants. A later model need not invent a player-visible ordering
among those grants merely to reproduce the resulting equipped state.

## Infernal Contract's later reward

### Trait acquisition

`C_Boss01` awards `InfernalContractBoon` through `AwardContractTrait`, separately
from its forced `GemPointsBigDrop`. `AwardContractTrait` supplies no rarity.
The declaration has a Common-looking frame but no standard rarity table; the
frame is presentation, not a Common-rarity gameplay fact.

The trait remains equipped after leaving `C_Boss01`. Its later effect is not a
one-use charge and the source does not remove it after a pedestal reward.

### Qualifying destinations

`SpawnZagContractRewards` requires both:

1. the hero currently owns `InfernalContractBoon`; and
2. the current room declares `ZagContractRewardDestinationId`.

The live destination declarations are:

| Route | Qualifying room declaration(s) | Ordinary Shop profile at that destination |
| ----- | ------------------------------ | ----------------------------------------- |
| F     | `F_PreBoss01`                  | `WorldShop`                               |
| G     | `G_PreBoss01`                  | `WorldShop`                               |
| H     | `H_PreBoss01`                  | `WorldShop`                               |
| I     | `I_PreBoss01`, `I_PreBoss02`   | `I_WorldShop`                             |
| N     | `N_PreBoss01`                  | `WorldShop`                               |
| O     | `O_PreBoss01`                  | `WorldShop`                               |
| P     | `P_PreBoss01`                  | `WorldShop`                               |
| Q     | `Q_PreBoss01`                  | `Q_WorldShop`                             |

Only the reached qualifying declaration runs the event.

`SpawnZagContractRewards` (`EventLogic.lua:1900-1935`) is a room-level
`ShopRoomEvents` entry (`EncounterSets.lua:386-412`) that never reads the
room's reward or store, and `SetupWorldShop` (`StoreLogic.lua:454`) skips only
the Charon shop when the room has no store. The pedestal therefore spawns in
every qualifying Preboss whatever its reward: the F, G, H and P Prebosses in
their boon form as well as their Shop form, and the always-Shop N, O and Q
Prebosses (I keeps its static World Shop). Live evidence: run 1008's
`G_PreBoss01` in its Demeter boon form spawned the pedestal, whose
`StackUpgradeBig` raised `HestiaCastBoon` from level 3 to 5.

Where the Preboss is in its Shop form it hosts the route's ordinary World Shop
profile. The contract item is nevertheless a separately generated physical
object in that room: it is not inserted into the Shop profile's `GroupsOf`
array or its ordinary spawned-item inventory. The two I declarations are
alternative Preboss maps that share the same `I_WorldShop` profile, not two
contract or Shop opportunities in one ordinary run. `I_PreBoss01` is eligible
in Dream Runs (and ordinary runs before the true ending); `I_PreBoss02`
requires the true ending and a non-Dream Run. The planner's progressed-save
Underworld baseline therefore selects only `I_PreBoss02`; a later Dream Dive
route selects only `I_PreBoss01`. Neither route exposes both as authoring
choices.

### Pedestal pool

`ZagPedestalOptions` contains one weighted group that produces exactly one
option:

| Identity          | Source weight |
| ----------------- | ------------: |
| `BlindBoxLoot`    |           1.0 |
| `StackUpgradeBig` |           2.0 |
| `StackUpgrade`    |           1.0 |
| `TalentBigDrop`   |           2.0 |
| `TalentDrop`      |           1.0 |

Eligibility and payload resolution still follow the selected option's normal
declaration. The weights affect probability only; all eligible identities are
possibilities.

`SpawnZagContractRewards` (`EventLogic.lua:1899`) invokes `FillInShopOptions`
on room entry. `StoreItemEligible` (`StoreLogic.lua:289`) applies the selected
item's generation requirements then, independently of later collection.
`TalentDrop` and inherited `TalentBigDrop` use `TalentLegal`
(`ConsumableData.lua:686`, `RequirementsData.lua:1355`): a previously used
Spell Drop, an unclosed Path, and no `TalentDrop` in the current Shop. The
planner excludes the external lifetime-unlock predicate, as elsewhere. This
pool does not add the RunProgress store's Pom-target or route-Talent guards.
Consequently, acquiring the first Hex later in that Shop cannot make an
initial Contract Path legal. Planner disposition: require the active
pedestal's identity at inventory generation; evaluate its optional acquisition
and any Mystery Boon source or trait/level choices only when collected.

`BlindBoxLoot` resolves through the ordinary eligible-god domain on
interaction. That domain requires `GodLoot = true`. Hermes instead declares
`GodLoot = false` and only `TreatAsGodLootByShops = true`, so a contract Blind
Box cannot resolve to `HermesUpgrade` and cannot grant Travel Deal. Travel Deal
must already have been acquired before entering the Shop if it is to affect
that Shop's first normal purchase.

The spawned item is marked `ZagContractItem`, receives `CostOverride = 0`, and
then receives `IgnorePurchase = true`. Acquiring it therefore follows the
selected loot or consumable's normal acquisition behavior without spending
Gold or entering the ordinary Shop purchase-removal path.

### Inventory count abstraction

In the Shop form, the ordinary profiles expose these initial option counts:

| Profile       | Ordinary options | Plus reached contract pedestal | Total opportunities |
| ------------- | ---------------: | -----------------------------: | ------------------: |
| `WorldShop`   |                3 |                              1 |                   4 |
| `I_WorldShop` |                5 |                              1 |                   6 |
| `Q_WorldShop` |                6 |                              1 |                   7 |

For planner discussion, calling this an extra free Shop slot is a bounded
abstraction over the biome's acquisition opportunities. The literal source
fact remains that the contract pedestal is separately produced at the reached
qualifying destination and is not another ordinary weighted Shop slot.

### Time Piece capability

`SpawnZagContractRewards` applies `CostOverride = 0`. Lua treats zero as
truthy, so the consumable construction path installs `ResourceCosts =
{ Money = 0 }`; `HasResourceCost` returns true only for a positive amount.
`CanGoldifyReward` can therefore reach the option's ordinary
`GoldConversionEligible` fact instead of rejecting the pedestal as a paid Shop
item.

The exact contract pool splits as follows:

| Identity          | Time Piece capability on the free pedestal |
| ----------------- | ------------------------------------------ |
| `BlindBoxLoot`    | no                                         |
| `StackUpgradeBig` | yes                                        |
| `StackUpgrade`    | yes                                        |
| `TalentBigDrop`   | yes                                        |
| `TalentDrop`      | yes                                        |

The usual modeled Time Piece conditions still apply, including Fated and a
remaining conversion use. This capability belongs to the separately spawned
zero-cost acquisition. The ordinary initial Shop options and any Travel Deal
refill retain positive Shop provenance and are not convertible.

## Travel Deal

### Trait facts

`RestockBoon` is an ordinary Hermes trait. Its rarity levels scale
`FirstPurchaseDiscount` as follows:

| Rarity | Discount |
| ------ | -------: |
| Common |       5% |
| Rare   |      10% |
| Epic   |      15% |
| Heroic |      20% |

The discount is a real source effect. Gold totals, affordability, and numeric
prices remain outside the current planner baseline, but that simplification
must not erase the first-purchase state because the same trait value controls
restocking.

### Physical World Shop restock

For a normal world-spawned Shop item, `RemoveStoreItem`:

1. determines whether this is the room's first removed purchase;
2. removes the selected option from `StoreOptions`;
3. records `FirstPurchase = true`;
4. finds the purchased object's exact index and physical kit ID in
   `SpawnedStoreItems`; and
5. when Travel Deal was already equipped before that purchase, calls
   `RestockWorldItem` for that same index and kit ID.

`RestockWorldItem` regenerates the room's same `StoreDataName`, initially
excluding the purchased name and its `Drop` alias. If the same-index option is
not available under those exclusions, it retries the ordinary store without
them. The result replaces the purchased physical slot; it is not appended as a
new independent initial inventory slot.

The excluded names are the spawned interaction identity, not the raw profile
entry label. A purchased concrete god passes (for example) `ZeusUpgrade`, so
the profile's `RandomLoot` wrapper remains eligible. Hammer passes
`WeaponUpgrade`, so the pair `{ WeaponUpgrade, WeaponUpgradeDrop }` excludes
the raw `WeaponUpgradeDrop` option. The Shop Hermes wrapper spawns and
interacts as `HermesUpgrade`, so the pair `{ HermesUpgrade,
HermesUpgradeDrop }` does **not** exclude the raw `ShopHermesUpgrade` profile
option. These are exact source identities rather than a generic reward-label
rewrite.

Only the first qualifying normal purchase in that Shop triggers the refill.
Purchasing Travel Deal itself cannot retroactively trigger Travel Deal in the
same Shop because `wasFirstPurchase` and the trait check occur before the newly
selected Hermes trait is acquired.

`RemoveStoreItem` (`StoreLogic.lua:326-405`) reads both Travel Deal
(`FirstPurchaseDiscount`) and Gold Gold Gold (`DuplicateWorldShopItem`, any
item but `SpellDrop`) from the hero's traits at each purchase; nothing captures
them at Shop entry. Inside a Shop room, only the fourth-biome Preboss delivery
flush at `Q_PreBoss01`
([flush](../rewards-and-acquisition/ACQUISITION_DELIVERY_AND_ROOM_SETTLEMENT.md#a-shrine-of-hermes-purchase-schedules-delivery))
can grant Travel Deal before the first purchase, through a delivered
`ShopHermesUpgrade`. A countdown delivery never lands in a Shop, whose
`NonCombat` encounter skips `EndEncounterEffects` (`RoomLogic.lua:2869-2872`),
the delivery's only countdown; the Contract pedestal's Blind Box resolves only
`GodLoot` (`RewardLogic.lua:187-208`), which excludes Hermes; and the Shop NPC
events grant no trait.

The refill is a fresh declaration-owned Shop option. It is not a duplicate of
the purchased concrete payload, and its loot or Blind Box child state resolves
freshly through the normal selected option.

### Surface delivery path

The delayed Surface Shop path distinguishes an ordinary order from expedited
delivery:

- the first ordinary order applies the discount state but does not immediately
  replace the ordered screen slot; and
- the first expedited-delivery purchase with Travel Deal can regenerate the
  vacated Surface Shop slot from the same surface profile, with current names
  excluded before fallback.

Preboss `AutocompleteSurfaceShopDelivery` can deliver pending purchases at the
fourth entered biome. Schema 58 models this source behavior through
Shrine-owned delayed delivery and the shared fourth-biome Preboss flush; it does
not collapse that delivery into a World Shop acquisition, and a shorter
itinerary carries the obligation into the Boss encounter; one still pending
when the planned route ends stays pending without a finding, its arrival owned
by the game. The planner still collapses Gold costs and discounts.
Travel Deal remains one refill after its first modeled qualifying purchase, a
timing simplification rather than a claim that the source paths are literally
identical.

### Well boundary

The same `FirstPurchaseDiscount` value also affects Wells of Charon. Their
purchase handler owns a separate first-purchase replacement path. The planner
models Well inventory, direct purchases, Travel refill and nested Fateful Twist
through their own ordered Well boundary; World Shop rules do not substitute for
those source-specific contracts.

## Infernal Contract and Travel Deal interaction

The contract pedestal is deliberately outside the normal refill machinery:

- `SpawnStoreItemInWorld` does not add a `ZagContractItem` to
  `CurrentRoom.Store.SpawnedStoreItems`;
- loot with zero resource cost does not call `RemoveStoreItem`;
- contract consumables set `IgnorePurchase`, so their use also skips
  `RemoveStoreItem`; and
- `RestockWorldItem` requires the exact index and kit ID removed from the
  normal Shop's spawned inventory.

Therefore the contract pedestal:

- does not consume Travel Deal's first-purchase trigger;
- is not itself a Travel Deal refill target;
- does not supply the option pool used by a Travel Deal refill; and
- may still be acquired before or after normal purchases in the containing
  room chronology when both are physically present, and exists in a boon-form
  Preboss with no Shop at all.

Ignoring Gold does not justify erasing the free-versus-normal provenance:
Travel Deal's trigger depends on that distinction.

## Locked source conclusions

- All Together grants zero to four direct rarityless Infusion children, one
  independently chosen from each declared pair.
- Those grants bypass ordinary Infusion offer thresholds, preserve exact
  ownership exhaustion, and do not add providers to god history.
- Infernal Contract is a persistent rarityless trait awarded separately from
  the contract room's forced resource.
- Every reached qualifying destination produces one free option from the exact
  five-entry pedestal pool; the trait is not consumed.
- A contract Blind Box cannot resolve to Hermes or grant Travel Deal.
- The four Pom/Path options on the zero-cost contract pedestal retain ordinary
  Time Piece capability; the Blind Box and paid initial/refill options do not.
- The 4/6/7 opportunity counts are a truthful planner abstraction over ordinary
  Shop options plus the separately spawned pedestal.
- Travel Deal refills the exact first normal purchased slot from that Shop's
  ordinary profile and does so only when the trait was already equipped.
- The Infernal Contract pedestal neither triggers Travel Deal nor receives its
  refill.
- Surface delivery and Well behavior remain distinct source paths even where a
  bounded planner simplification presents a common first-purchase consequence.

## Current Planner Disposition

The planner implements these World-Shop facts without changing the host
profiles' indexed slot counts. All Together persists one complete
four-set result and directly grants each non-exhausted rarityless child without
god-history mutation. The Infernal Contract pedestal is a Preboss room
feature in either reward form, outside Shop inventory, holding one item from
its own pedestal pool. Travel Deal derives one paid
`travelDealRefill` from the first accepted paid purchase when already equipped.
Echo Gold uses the free `echoDoubleShopReward` pickup. These two supplemental
entries share the existing room-exit acquisition site; payload/participation
and chronology remain separate, and Travel/Gold source dependencies are
resolved by the occurrence's one `roomActions.order`. Base initial purchases
participate only through their exact `interactShopOffer` references; the
purchase commands edit that membership without adding a second persisted set.
The free pedestal item has its own collect action and acquisition, excluding
paid-purchase effects. Native store consumables—including the pedestal—set
`CanDuplicate = false` in `SpawnStoreItemInWorld` (`StoreLogic.lua:635`); a zero price does not
make them Sea Star sources. Its Mystery Boon resolves the hidden source through
the existing acquisition entry rather than during inventory generation.

The first accepted purchase identifies the Travel/Gold source slot, but it is
not a complete payload context. Generated reward legality belongs to the exact
history prefix at that source action. The current delivery-aware presentation
accounts for earlier same-room acquisitions—including Q's forced fourth-biome
Preboss Hermes delivery—rather than deriving candidates from Shop-entry history or a
source selector. Shrine delivery is supported through its distinct source and
host ownership; this World-Shop audit does not broaden that feature's scope.

The planner continues to simplify resources and timing only where stated:
costs and discounts are not simulated, and World Shop opportunity counts are
presented as initial plus supplemental entries rather than physical object
placement. Shrine delayed delivery is separately supported under its own audit
and does not make World Shop timing a generic Store policy.

## Remaining bounded questions

No game-rule probe is required for All Together's pair selection, the contract
pedestal pool, or the normal physical World Shop refill; all are explicit in
source.

One refill timing contact remains bounded. The Shrine refill is settled at the
rushed purchase; its source is recorded in the
[delivery audit](../rewards-and-acquisition/ACQUISITION_DELIVERY_AND_ROOM_SETTLEMENT.md#a-shrine-of-hermes-purchase-schedules-delivery).

- **Consumable-triggered restock.** `RestockWorldItem` waits only for a named
  screen (`StoreLogic.lua:404,411–432`); a consumable passes its
  `ScreenNameOnUse` (`InteractLogic.lua:1016–1017`), usually none, so the
  restock may spawn before or after the consumable's own effects
  (`InteractLogic.lua:1098–1116`). The planner builds the refill's loot after
  the triggering purchase settles.

Changes to exact Surface Shop delivery timing must separately settle newly
relevant expedited-delivery choices and room-local chronology. These remaining
source question does not invalidate the implemented Well purchase boundary.
