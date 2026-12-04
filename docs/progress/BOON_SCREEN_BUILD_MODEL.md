# Boon Screen Build Model

## Objective

Every trait-offer screen (god, Hermes, Pom, Hammer, Chaos, NPC) is judged
against the **build in force when its pickup is opened**, from three explicit
inputs combined by one rule that mirrors the game's `SetTraitsOnLoot`. The
close of that screen spends its one-use charges from the same build's marks.
The planner authors outcomes; the engine judges the authored screen against
that build's domain. It does not roll dice. Today every source assembles its
own `TraitOfferSourceContext`, so room facts and build arguments are applied
in some sources and not others. That inconsistency is the defect family this
plan closes.

Game facts are owned by the [boon screen build audit](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md); this plan cites
its sections and holds only the engine work.

## Settled with the owner (2026-12-04)

1. **No delivery into an Anomaly.** It is unreachable
   ([reachability](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#reachability)). The reachable cross-cases are a
   delivery into a Trial room, a miniboss room and `C_Boss01`.
2. **World Shop items are live loot.** Shop-room closes rebuild them,
   including the Travel Deal restock and the Echo DoubleShop copy.
3. **Split the Devotion fact** into a room fact plus a spawn argument. Fields
   and ship rooms never carry the room fact ([room facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-facts)).
4. **Pom targets take the full row eligibility** (`IsTraitEligible` with bans
   allowed, room facts included; [Pom](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pom-stackonly)).
5. **Slice 6 (spends from build marks) is included**, for every giver that
   spends natively ([close-time spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends)), with one
   in-game check for a Big Pom spending Yarn. Pending in-game checks live in
   `docs/testing/`; slice 6 adds it there when it lands.
6. **Echo replay and Gorgon stay provider-specific.**
7. **Land before schema 105 ships.**

## 1. Engine cases the rule must decide

Build kinds, marks and producer paths are in the audit
([build kinds](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#build-kinds-and-triggers), [pickup marks](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pickup-marks),
[per-source paths](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#per-source-build-paths)).

| Case                                                                       | Build in force at open                                                                                                            | What the engine gets wrong today                                                                                 |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Artificer replacement in an Anomaly (Hermes screen)                        | spawn, Anomaly room                                                                                                               | Quick Buck is offered: the Artificer context omits `blockGiftBoons` (`acquisition-point-reached.ts` near `:668`) |
| Pom in an Anomaly holding Rich Soil                                        | spawn                                                                                                                             | Rich Soil is offered as a target: targets read history only (`history/upgrades.ts:72`)                           |
| Trial spurned god after Steady Growth or Embryo lands at the encounter end | open rebuild with no arguments                                                                                                    | the five Duos are refused: `devotionNoDuo` is held for the whole reward                                          |
| Trial spurned god after a delivery screen closes                           | close rebuild with no arguments                                                                                                   | the same                                                                                                         |
| Trial god fallback Duo (Denial off)                                        | spawn with `BlockRarities`                                                                                                        | correct; keep the witness                                                                                        |
| Delivered god boon into a Trial room                                       | spawn, then any rebuild                                                                                                           | the 32 Duos are allowed                                                                                          |
| Delivered boon into a miniboss room                                        | spawn reads the room override; rebuilds read item or base                                                                         | correct only through `deliveryTraitContext`                                                                      |
| Delivery into `C_Boss01`                                                   | spawn in a `BlockGiftBoons` room                                                                                                  | not covered                                                                                                      |
| Gold duplicate of a boosted or Trial source                                | fresh spawn, then the source's close rebuild                                                                                      | inherits the source's `traitContext`                                                                             |
| Sea Star copy (Poms only)                                                  | fresh spawn **after** the source's close                                                                                          | inherits the source's `traitContext`                                                                             |
| Unbought World Shop boon, restock or DoubleShop copy after a shop close    | close rebuild ([World Shop](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#world-shop-travel-deal-restock-and-echo-doubleshop-copy)) | judged at purchase-time state (no pending record)                                                                |
| Big or Triple Pom opened with Yarn held                                    | spawn (`RarityBoosted`)                                                                                                           | Yarn is not spent                                                                                                |

**Fields and ships.** The engine already spawns cage loot at entry
(`lifecycle-transitions/room-entered.ts:130-148` via `settleRewardSpawn`) and
applies the room's closes and stales to those records. The gaps are argument
and mark handling and the room facts, not the sequence
([Fields](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#fields-cages-and-optionals), [ships](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#ship-wheels)).

**What the engine spends today** (`coordinator.ts:1271-1287`):

- Yarn when Yarn uses are held, the offer has boon rarity facts (Olympian,
  Hermes or a shop-aware giver, not forced) and no temporary suppression, all
  judged on the current state, not the build's marks.
- Hymn when Hymn was held at generation and at the close, and some screen of
  the chain showed an exchange.
- Ordinary through the Chaos clock `godBoonScreens` (`consumeChaosGodScreen`,
  `:170-185`).
- Pom level resolutions spend nothing.

Divergences from the native spends: Big and Triple Pom Yarn; sticky Yarn
after an Ordinary rebuild; sticky Hymn after a rebuild that lost the
exchange. NPC Yarn: which NPC givers the engine counts is to be confirmed
against the audit's giver table in slice 6.

**How the engine treats Chaos maturation today** matches the native classes
([Chaos maturation](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#chaos-maturation-and-interval-resets)): the Embryo
interval is an invalidation (`transcendentEmbryoInterval`); encounter-counted
maturation is silent (a "Chaos clock" in `TRAIT_OFFERS.md`); Ordinary and
Rejected uses spent at a close re-anchor through the screen completion; Favor
enters every build through `arcanaAndFavorBoonRarityContributions`
(`traits/offers.ts:165-190`). The build-in-force model keeps all of this. A
slice 2 witness pins that a close spending Ordinary's last use rebuilds the
other loot unforced with the matured blessing (for example Favor raising B's
Rare odds).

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
- **Spends.** `coordinator.ts:1271-1287` (section 1).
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
spawned at their native spawn points
([World Shop](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#world-shop-travel-deal-restock-and-echo-doubleshop-copy)),
so shop-room closes rebuild them. Every build ORs its spend flags into the record.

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

| #   | Slice                                                                                                                                               | Deletes                                                                    | Primary tests                                                                                                                                                                                                                                  | Behaviour                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | Room offer facts, offer source facts and one rule behind the four chokepoints, reproducing today's results exactly                                  | `traitContext`, per-source assembly, coordinator defaults                  | rule unit tests in `test/simulation/traits`; `test:equivalence` byte-identical                                                                                                                                                                 | none                                                           |
| 2   | Build in force on the pending record (kind, arguments, sticky domain flags); `BlockRarities` only on `spawn`; the delivery mark becomes a flag      | `deliveryTraitContext`, `traitOfferKeepsSpawnBuild`                        | pending-record tests; spurned god after a Steady Growth landing and after a delivery close; Fields room with 3 cages, an interval and two closes; ship phase with a lying delivery; delivery-in-miniboss and Trial fallback Duo witnesses kept | relaxed: the five Duos after a rebuild                         |
| 3   | Room facts uniform; catalog context `devotionNoDuo` becomes `devotionRoom`                                                                          | `devotionNoDuo`                                                            | catalog normalization; Anomaly Artificer screen; delivered god boon in a Trial room                                                                                                                                                            | tightened                                                      |
| 4   | Pom targets take the rule's full eligibility (bans allowed) with room facts                                                                         | Pom-only target path                                                       | `level-effects` tests; Pom in an Anomaly with Rich Soil                                                                                                                                                                                        | tightened                                                      |
| 5   | Copies and shop loot get their own builds; World Shop items, the restock and the DoubleShop copy are registered as live loot                        | source-`traitContext` copying (`shop/settlement.ts`, `derived-rewards.ts`) | Gold or DoubleShop copy of a boosted boon; shop boon and restock bought after another shop screen closed                                                                                                                                       | small                                                          |
| 6   | Close spends from the record's sticky flags, for every loot kind incl. Big and Triple Poms and NPCs; adds the Big Pom Yarn check to `docs/testing/` | `consumesYarn`, `consumesHymn` predicates                                  | spend tests at `trait-settlement`; Big Pom with Yarn; Hymn rebuild without exchange                                                                                                                                                            | Yarn and Hymn spends move; execution expectation fields follow |
| 7   | Documents: `TRAIT_OFFERS.md` generation-time context and screen spends; the build audit's planner disposition. Delete this plan.                    | this plan                                                                  | n/a                                                                                                                                                                                                                                            | n/a                                                            |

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

## 5. Open questions (engine side)

1. **The open-time Pom rebuild** has no reachable trigger. _Lean: no code._
2. **`C_Boss01` deliveries** are reachable. _Lean: the uniform rule covers
   them; add one witness only if a recorded run produces one._
