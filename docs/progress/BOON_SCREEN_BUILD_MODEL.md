# Boon Screen Build Model

## Objective

Every trait-offer screen (god, Hermes, Pom, Hammer, Chaos, field NPC) is
judged against the **build in force when its pickup is opened**. That build
comes from three explicit inputs combined by one rule. The screen's close
spends its one-use charges from the same loot's marks. The planner authors
outcomes; the engine judges the authored screen against that build's domain
and never rolls dice.

Today every source assembles its own `TraitOfferSourceContext`, so room facts
and build arguments apply in some sources and not others. That inconsistency
is the defect family this plan closes.

The [boon screen build audit](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md)
(approved 2026-12-04) is this plan's only game-fact authority. Every case,
slice and witness below cites the audit section it implements. The plan holds
engine work only. Below, `A#x` links the audit section `#x`.

## Settled with the owner (2026-12-04)

1. **No delivery into an Anomaly** ([A#reachability](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#reachability)).
2. **World Shop items, the Travel Deal restock and the Echo DoubleShop copy
   are live loot** that shop-room closes rebuild
   ([A#world-shop-travel-deal-restock-and-echo-doubleshop-copy](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#world-shop-travel-deal-restock-and-echo-doubleshop-copy)).
3. **Split the Devotion fact** into a room fact and a spawn argument. Fields
   and ship rooms never carry the room fact ([A#room-facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-facts)).
4. **Pom targets take the full `IsTraitEligible`** with bans allowed
   ([A#pom-stackonly](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pom-stackonly)).
5. **Spends follow the loot's marks** for every giver that spends natively
   ([A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends)). One in-game check for a Big Pom spending Yarn goes
   to `docs/testing/` with the spends slice.
6. **Echo replay and Gorgon stay provider-specific.**
7. **Land before schema 105 ships.**
8. **Audit approved.** It settles four engine-relevant points:
   - the Hammer opens through the shared loot path, so its close rebuilds
     live loot;
   - Hades' rows are always Common, and his screen never reaches the
     last-resort pass;
   - Ordinary forces Hermes;
   - NPC Yarn and Favor match the engine, and a delivery can come due in
     `C_Boss01`.
9. **Wheel Devotion** is pinned in slice 3 by a catalog assertion that a
   reward-wheel room declares fewer than two exits.
10. **Big and Triple Pom Yarn expectation** is published in slice 6, with the
    game module's spend check adjusted in the same slice if needed.
11. **Slice 1 is pure movement.** It reproduces today's gaps (C10-C12) until
    slice 3. Plan and candidate equivalence were byte-identical on the
    corpus, which exercises no unresolved reward in an override room; the
    simulation digest rebaselined only for the canonical shape (room offer
    facts on the room, no `traitContext` on rewards). One declared deviation
    follows under the slices.
12. **No open-time Pom stale-target build.**

## 1. Engine cases

The **Engine today** column was checked against dev HEAD `5a616d29c`.

| #   | Case                                                                                         | Audit                                                                                                                                                                                                            | Engine today                                                                                                    | Slice |
| --- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----- |
| C1  | Trial spurned god reset by a Steady Growth or Embryo interval at its encounter end           | [A#room-rewards-and-trial-gods](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-rewards-and-trial-gods), [A#encounter-end-order](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#encounter-end-order)               | wrong: `devotionNoDuo` holds `Duo = 0` for the whole reward (`initial-composition.ts:259`)                      | 2     |
| C2  | Trial spurned god rebuilt by a delivery screen closed first                                  | [A#room-rewards-and-trial-gods](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-rewards-and-trial-gods)                                                                                                         | wrong, as C1                                                                                                    | 2     |
| C3  | Trial god fallback Duo (Denial off)                                                          | [A#rarity-order-and-fill-passes](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#rarity-order-and-fill-passes)                                                                                                       | correct; keep its witness                                                                                       | 2     |
| C4  | Delivered boon into a miniboss room: the spawn reads the room override, rebuilds do not      | [A#hermes-shrine-deliveries](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#hermes-shrine-deliveries)                                                                                                               | correct only through `deliveryTraitContext` (`acquisition-point-reached.ts:208-224`)                            | 2     |
| C5  | Rushed Shrine item in `O_MiniBoss02`                                                         | [A#hermes-shrine-deliveries](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#hermes-shrine-deliveries), [A#reachability](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#reachability)                                   | correct (a rush reads the override); keep it as a witness                                                       | 2     |
| C6  | Hammer close rebuilds the other live loot                                                    | [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends) (Hammer paragraph)                                                                                                          | correct: `screenCompletion` excludes only Spell (`coordinator.ts:145-153`); add a witness                       | 2     |
| C7  | Fields: cage loot rebuilt by closes and reset per cage-fight interval                        | [A#fields-cages-and-optionals](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#fields-cages-and-optionals)                                                                                                           | sequence correct (`room-entered.ts:130-148`); arguments, marks and room facts missing                           | 2     |
| C8  | Ship wheel loot rebuilt by a lying delivery's close, and the reverse                         | [A#ship-wheels](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#ship-wheels)                                                                                                                                         | sequence correct; marks missing                                                                                 | 2     |
| C9  | Ordinary's last use spent at a close: the rebuild is unforced and reads the matured blessing | [A#chaos-maturation-and-interval-resets](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#chaos-maturation-and-interval-resets), [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends) | partly wrong: the rebuild kept the exchange roll a sticky `ForceCommon` skips                                   | 2, F  |
| C10 | Artificer replacement in an Anomaly (Hermes screen)                                          | [A#artificer-conversion](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#artificer-conversion), [A#room-facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-facts)                                               | wrong: the context lacks `blockGiftBoons` (`acquisition-point-reached.ts:668`)                                  | 3     |
| C11 | Delivered god boon into a Trial room                                                         | [A#room-facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-facts)                                                                                                                                           | wrong: the 32 Duos are allowed (Devotion is read from the reward type)                                          | 3     |
| C12 | Delivered Hermes boon into `C_Boss01`                                                        | [A#reachability](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#reachability), [A#room-facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-facts)                                                               | wrong: the delivery context lacks `blockGiftBoons`                                                              | 3     |
| C13 | Pom in an Anomaly holding Rich Soil                                                          | [A#pom-stackonly](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pom-stackonly)                                                                                                                                     | wrong: targets read history only (`history/upgrades.ts:72`)                                                     | 4     |
| C14 | Unbought World Shop boon after another shop screen closed                                    | [A#world-shop-travel-deal-restock-and-echo-doubleshop-copy](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#world-shop-travel-deal-restock-and-echo-doubleshop-copy)                                                 | approximate: not registered, so opened at purchase-time state                                                   | 5     |
| C15 | Travel Deal restock, spawned and rebuilt inside the bought screen's close                    | same                                                                                                                                                                                                             | approximate, as C14                                                                                             | 5     |
| C16 | DoubleShop copy of a boosted boon has no item override                                       | same                                                                                                                                                                                                             | wrong: inherits the source `traitContext` (`shop/settlement.ts:424-426`)                                        | 5     |
| C17 | Sea Star copy (Poms only), spawned after the source's close                                  | [A#sea-star-copy](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#sea-star-copy)                                                                                                                                     | order correct (spawned after `publishTraitOfferScreenCompletion`, `role-settlement.ts:678-692`); keep a witness | 5     |
| C18 | Big or Triple Pom closed with Yarn held spends Yarn                                          | [A#pom-stackonly](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pom-stackonly), [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends)                                               | wrong: level resolutions spend nothing and publish no expectation                                               | 6     |
| C19 | Yarn spent by a loot built unforced, then rebuilt under Ordinary                             | [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends)                                                                                                                             | wrong: no Yarn on a forced screen (`coordinator.ts:1271-1273`)                                                  | 6     |
| C20 | Hymn spent by a loot that once found an exchange, after a rebuild or reroll without one      | [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends)                                                                                                                             | wrong: needs an exchange on the authored chain (`coordinator.ts:1275-1282`)                                     | 6     |
| C21 | Ordinary forces and spends on Hermes                                                         | [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends) (note b)                                                                                                                    | correct: the `hermes` provider is forced and counted (`offers.ts:70-112`); no case                              | —     |
| C22 | Hades rows Common, no Yarn, no Ordinary                                                      | [A#encounter-npcs](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#encounter-npcs)                                                                                                                                   | correct (rarity policy `none`); no change                                                                       | —     |
| C23 | NPC Yarn and Favor                                                                           | [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends), [A#open-questions](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#open-questions)                                             | correct: the field NPCs are the `olympian` provider; Gorgon II-IV suppress Yarn                                 | —     |

C19 and C20 are already caught by the game module today. Its conformance
check reads the native loot marks (`screen_checks.lua:96-125`), so where the
engine's predicate differs, a live run reports a spend mismatch. Slice 6 makes
the engine agree with the module.

## 2. Current engine map (dev `5a616d29c`)

The engine commits since the first draft (Well and Pool stock `49e66bcb5`,
`6a27106ca`; Pool reroll count `281742e15`; Hub board `ddee75726`; Anomaly
door `996a9f9f9`, `4f63f23ee`) touch no trait-offer context. Every anchor
below was re-checked.

- **Context type.** `TraitOfferSourceContext` (`traits/offer-domain.ts:23-42`)
  mixes three kinds of fact:
  - room facts: `blockGiftBoons`, `boonRarityRoomOverride`,
    `firstRunTraitKeys`, and half of `devotionNoDuo`;
  - offer source facts: item override, `suppressTemporaryBoonRarity`,
    `freshRarityOverride`, `stackBoostsSuppressed`,
    `ordinarySlotReplacement`, `gorgonResolvedRarity`,
    `resolvedProviderKey`;
  - a build argument: the other half of `devotionNoDuo`.
- **Where it is carried.** It is baked onto canonical rewards as
  `traitContext` (`materialization/model.ts:101,124,166,181,193`): 75 sites in
  17 files.
- **Assembly sites:**
  - `templates.ts:215-232,707-711`;
  - `incoming-generation.ts:60,292` and `local-generation.ts:54,278`;
  - `fields-optional-materialization.ts:111-112` and
    `reward-wheel-offer-point-materialized.ts:145,379`;
  - `shop/settlement.ts:357,600`;
  - `encounter-settlement.ts:250-258,896` and `gorgon-outcome.ts:44-60`;
  - `acquisition-point-reached.ts:208-224,668`;
  - `coordinator.ts`: `devotionNoDuo` defaults at `:361,392,496`, Echo at
    `:1086`, the Echo nested context at `:1652` and the encounter at `:1803`.
- **Pending records** (before slice 2). `state/pending-trait-offers.ts` holds
  `{context, stale, rebuilt}` per unopened loot. Shop items are not
  registered.
- **Chokepoints.** `openReachedOffer` (`coordinator.ts:283`) and
  `settleEncounterTraitOffer` (`:1803`).
- **Rarity and fill.** `resolveTraitOfferSource` (`offers.ts:143`),
  `arcanaAndFavorBoonRarityContributions` (`:165`),
  `boonRarityFactsForOffer` (`:289`) and `initial-composition.ts:240-290`.
  The fill passes are complete.
- **Pom levels.** `level-resolution-settlement.ts` takes history only.
- **Spends.** `coordinator.ts:1271-1303`. The screen expectation in
  `trait-settlement/screen-expectation.ts:30-41` is published only for
  `isChaosGodScreenGiver`.
- **Catalog.** The context key `'devotionNoDuo'` lives at
  `catalog-schema/traits.ts:582` and `hades2-catalog` `offer-catalog.ts:23`.
- **Wheel Devotion.** `minExits` reads declared exits plus additional exits
  (`history/facts.ts:24-38`), not the doors offered at the draw. Every
  `ShipCombat` room declares one exit (`declarations/rooms/o.ts`), so wheels
  never draw Devotion, but only by that declaration (see open question 1).

## 3. Proposed engine shape

### 3.1 Three products, each with one owner

| Product                | Owner                                                               | Content (audit)                                                                                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Room offer facts**   | Room materialization: one product on the canonical room             | the [A#room-facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-facts) table: `blockGiftBoons`, room override, first-run table, `devotionRoom`                                                                                                                                   |
| **Offer source facts** | The producer contact that creates the loot                          | the [A#offer-source-facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#offer-source-facts) table, plus Gorgon and the Echo replay                                                                                                                                                    |
| **Build in force**     | `SimulationState.pendingTraitOffers`: the existing record, extended | kind ([A#build-kinds-and-triggers](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#build-kinds-and-triggers)), the build's substates, per-build arguments, and the sticky marks with their OR across builds ([A#pickup-marks](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pickup-marks)) |

Copies ([A#sea-star-copy](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#sea-star-copy), [A#echo](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#echo), [A#world-shop-travel-deal-restock-and-echo-doubleshop-copy](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#world-shop-travel-deal-restock-and-echo-doubleshop-copy))
carry their own source facts, never their source's. Room facts are read from
the loot's own room at the chokepoint.

### 3.2 Deriving the build in force

There is no new stage. The walk's existing writers set the record at the
audit's contacts:

- **Spawn** at each producer of [A#per-source-build-paths](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#per-source-build-paths). The delivery mark
  is written after its build. World Shop items are written at entry. The
  restock is written inside the bought screen's close, before that close's
  rebuild. The DoubleShop copy is written at the purchase.
- **Close rebuild** after the close's spends.
- **Reset**, giving an open rebuild, at [A#reset-sites](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#reset-sites).
- **First build at open** for field NPCs.
- **Reroll** as today.
- **Chaos maturation** writes nothing ([A#chaos-maturation-and-interval-resets](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#chaos-maturation-and-interval-resets)).

### 3.3 The rule

One pure function in `simulation/traits/` (grown from
`resolveTraitOfferSource`). It implements [A#rarity-order-and-fill-passes](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#rarity-order-and-fill-passes)
over the three inputs and returns the screen domain and that build's marks.
`BlockRarities` applies on spawn only. Pom targets take the eligibility of
[A#pom-stackonly](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pom-stackonly). The close spends follow the [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends) table from
the record's marks. `initial-composition` consumes the domain unchanged.

### 3.4 Chokepoints

1. `openReachedOffer`, for every loot: room reward, cage, wheel, Artificer,
   delivery, shop item, restock, copies.
2. `settleEncounterTraitOffer`, for field NPCs.
3. Pom level resolution: targets, plus the Big and Triple Pom spends.
4. Candidate capabilities, which capture the settled domain.

### 3.5 Deleted

- `traitContext` and its propagation.
- The per-source assembly at every §2 site.
- `deliveryTraitContext` and `traitOfferKeepsSpawnBuild`.
- The Artificer's `roomBoonRaritySource`.
- `devotionNoDuo` and its three coordinator defaults.
- `roomBoonRaritySource` and `firstRunOfferSource` as per-source helpers.
- The `consumesYarn` and `consumesHymn` predicates
  (`coordinator.ts:1271-1282`).

The Echo nested context is kept as the Echo replay's source facts.

## 4. Slices

Each slice is vertical: it moves one authority with its consumers and primary
tests, and deletes the superseded path in the same commit. Slice 1 is
movement only. Equivalence is run before and after every slice (slice 1
byte-identical; later slices rebaseline with a named reason per digest
family), with `test:engine-corpus`. Draft and import lanes run once per
behavior slice, one corpus at a time.

| #   | Slice                                                                                                                                                                                                                                                                               | Deletes                                                          | Real-case witnesses (audit)                                                                                                                         | Lanes beyond `test:engine`                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1   | Room offer facts, offer source facts and one rule behind the four chokepoints, reproducing today's results; the deduplication projection takes the new inputs                                                                                                                       | `traitContext`, per-source assembly, coordinator defaults        | rule unit tests over [A#rarity-order-and-fill-passes](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#rarity-order-and-fill-passes); projection witness | `test:equivalence` (identical), `test:engine-corpus`, `test:performance:compare`                              |
| 2   | Build in force on the pending record: kind, arguments, sticky domain marks; `BlockRarities` on spawn only; the delivery mark as a sticky mark                                                                                                                                       | `deliveryTraitContext`, `traitOfferKeepsSpawnBuild`              | C1, C2, C3, C4, C5, C6, C7 (3 cages, one interval, two closes), C8, C9                                                                              | equivalence, engine-corpus, `test:draft` and `test:draft-corpus`, `test:run-import` and `-heavy`, performance |
| 3   | Room facts uniform at every build; catalog context `devotionNoDuo` becomes `devotionRoom`; a catalog assertion pins the wheel Devotion dependence (open question 1)                                                                                                                 | `devotionNoDuo`, the Artificer and delivery context paths        | C10, C11, C12                                                                                                                                       | `test:catalog`, equivalence, engine-corpus, draft, run-import                                                 |
| 4   | Pom targets take the rule's full eligibility with room facts                                                                                                                                                                                                                        | Pom-only target path                                             | C13                                                                                                                                                 | equivalence, engine-corpus, draft, run-import                                                                 |
| 5   | Shop and copy loot get their own builds: World Shop items, the restock and the DoubleShop copy registered as live loot; copies carry their own source facts                                                                                                                         | source-`traitContext` copying (`shop/settlement.ts:424-426,525`) | C14, C15, C16, C17                                                                                                                                  | equivalence, engine-corpus, draft, run-import                                                                 |
| 6   | Close spends from the record's marks for every giver in the [A#close-time-spends](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#close-time-spends) table; Big and Triple Pom screens publish their Yarn expectation (open question 2); the Big Pom Yarn check goes to `docs/testing/` | `consumesYarn`, `consumesHymn` predicates                        | C18, C19, C20; C21-C23 kept as no-change witnesses                                                                                                  | equivalence, engine-corpus, draft, run-import, execution fixtures regenerated, `test:game-module`             |
| 7   | Documents: `TRAIT_OFFERS.md` "Generation-time context" and screen spends rewritten around the build in force, citing the audit; the audit's planner disposition. Delete this plan                                                                                                   | this plan                                                        | n/a                                                                                                                                                 | none                                                                                                          |

**Slice 1 declared deviation.** The candidate probes of an unresolved door
reward, an unresolved Fields cage or optional reward and a wheel offer used to
read only the gift-boon block and Devotion; they now read every room fact (the
miniboss rarity override and the first-run table too), as the resolved rewards
in the same room always did ([A#room-facts](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#room-facts)).
Equivalence could not see it: a probe's public result carries only support,
findings and exclusions, never the unauthored screen's rarity domain, and the
corpus has no such probe in an override room. A settlement witness in
`trait-offers.test.ts` pins it.

**Slice 2 notes.**

- **Record.** The pending record holds the build kind (spawn, close rebuild,
  open rebuild) in place of the stale and rebuilt flags, the spawn build's
  arguments (`BlockRarities`) until a rebuild drops them, and the marks. A
  countdown or flush delivery's mark is written right after its spawn, and
  only later builds read it. `traitOfferKeepsSpawnBuild` is deleted; the
  delivery build reads no state.
- **Declared deviation: the delivered box.** A box's god has no record (it is
  built as it is unwrapped), so it takes the box's mark as an offer source
  fact set by the delivery
  ([A#mystery-box](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#mystery-box)).
- **Rerolls.** No record kind: a rerolled screen keeps the opened build's
  chances, as today. One residual is not modelled: a forced-Common reroll of a
  Trial god drops `BlockRarities`' present Duo zero
  ([A#rarity-order-and-fill-passes](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#rarity-order-and-fill-passes)),
  which matters only to a last-resort Duo under Ordinary with Denial off.
- **Equivalence.** The record shape rebaselined 60 simulation digests (shape
  only, checked by normalizing the old record); plans and candidates were
  byte-identical. The behaviour commit was byte-identical: no corpus Trial
  holds an eligible exempt Duo, and a screen's build source is not a public
  product.
- **Witnesses.** C1, C2: `trait-offer-freshness.test.ts` (a Trial god's spawn
  arguments). C3 and the exempt Duo after a rebuild:
  `initial-composition.test.ts`. C4, C5: `miniboss-room-rarity.test.ts` and
  the Shrine rush witness in `hermes-shrine-inventory.test.ts`, with the rush
  mark in the ship witness. C6: the Hammer close in golden H combat09. C7: a
  three-cage Fields room. C8: a ship room's wheel loot and a lying delivery.
  C9: Ordinary's last use.

**Slice 3 notes.**

- **Rule.** Every build reads every fact of the room its loot lies in; the
  per-source `roomFactsRead` restriction is deleted. The Trial fact is a room
  fact, `devotionRoom`, set at materialization from the room's chosen reward
  (Fields and Ship rooms never hold a Trial reward). The catalog context is
  `devotionRoom` (kind `roomRewardType`); the Trial gods' `BlockRarities` is
  its own catalog declaration (`offerSpawnArguments`), read by the spawn only.
- **Role guard.** A delivered box's ignored room is a source fact naming the
  roles built at unwrap, so the box itself never carries it.
- **Wheel Devotion.** The catalog compiler rejects a reward-wheel room
  declaring two exits.
- **Equivalence.** 133 simulation digests rebaselined for the new room fact
  (shape only, checked with the field stripped); plans and candidates were
  byte-identical. The corpus holds no delivery, Artificer or field NPC screen
  in a Trial, Anomaly or `C_Boss01` room.
- **Witnesses.** `trait-offer-room-facts.test.ts`: C10 (golden G Anomaly,
  Ashes made a Hermes boon, Quick Buck found), C11 (the N Postboss Shrine's box
  due in the O Trial: the 32 ruled Duos fail `devotionRoom`, the 5 do not; a
  Ship room bars none), C12 (a Dream O Ship Shrine's items due in `C_Boss01`
  from the O Midshop Contract: Quick Buck, Buried Treasure and Plentiful Forage
  fail `blockGiftBoons`; the Ship after bars none). C12 runs on Dream O, the
  only checked-in plan reaching a Contract from an O or P shop; the rooms are
  the Surface declarations. The rule and role guard: `offer-build.test.ts`.
- **Consumers.** The Draft corpus aggregates are identical to a run of the
  slice-2 head; the run import and its heavy lane pass unchanged.

**Slice 4 notes.**

- **Rule.** A Pom screen's targets are the upgradeable held boons that pass
  `IsTraitEligible` with bans allowed, under the build in force: its state and
  the one build source, so the room facts of the room the Pom lies in. One
  `IsTraitEligible` owner serves the Pom screen and ordinary declaration
  eligibility. Random levels (Pom Slices, Nectar, Echo's Pom Pom Pom) keep the
  upgradeable domain alone, as the game does (`EventLogic.lua:1684`,
  `TraitLogic.lua:2504`).
- **Beyond room facts.** A held boon's own requirements now apply too: Uncommon
  Grace (`CommonGlobalDamageBoon`) once a Common god boon is held, and the two cast
  exclusions. The catalog declares no `MaxAmount`, and every
  previously-picked trait blocks stacking.
- **Declared deviation.** In declaration eligibility, the first-run table
  finding now follows the requirement findings.
- **Copies.** A Sea Star copy settles through the same path, but its loot
  carries no room build, so it reads no room fact; that moves to slice 5. No
  checked-in plan reaches a Sea Star Pom copy in an Anomaly (the engine
  refuses Sea Star on an Artificer Pom).
- **Equivalence.** Byte-identical: no corpus plan holds such a target.
- **Witnesses.** `trait-offer-room-facts.test.ts`: C13 (golden G Anomaly, its
  Ashes made a Pom by the Artificer, Plentiful Forage held from the F
  miniboss: the screen offering it fails and its domain drops it; the same
  room without its gift-boon block allows it). Buried Treasure and Quick Buck
  are never Pom targets.
- **Consumers.** One Draft corpus spec moved against a run of the slice-3
  head: U6 medium Hammer prefix 2 midshops, seed 1 alone. Its G Pom domain
  drops the held Uncommon Grace once a Common god boon is held, so the draft
  levels another boon and diverges after it. The run import and its heavy
  lane pass unchanged.

**Slice 5 notes.**

- **Shop items were already live loot.** The World Shop's loot items (boon,
  Hermes and, as `CreateWeaponLoot` makes it loot too, the Hammer) are spawned
  with the Shop's entry and rebuilt by every close in the room since
  `a1a272574`; the C14 and C15 "not registered" reading was wrong. The item
  override is a source fact every build reads. The restock is written right
  after the bought screen's close, at that close's state: it carries no spawn
  argument or mark, so this is the build the game makes when the restock
  spawns inside that close and the close rebuilds it.
- **Copies read their own room.** Gold Gold Gold's copy reads its Shop room
  and no item override (C16; the source-build copying is deleted). The Sea
  Star copy and every produced loot (Echo's replay, Nemesis trade loot) now
  carry their room's build.
- **No reachable room fact on those copies.** The slice-4 Anomaly case is
  unreachable: an Anomaly's reward spawns with `CanDuplicate = false`
  (`EncounterLogic.lua:2179-2180`; catalog `incomingRewardCannotDuplicate`).
  No other room fact changes a Pom copy's domain, and Echo's rooms carry none,
  so these builds have no real-case witness.
- **Residual, unchanged.** A World Shop Pom is a consumable built when bought,
  yet it is registered at entry like loot. Its target domain is the same at
  both points: only screens, which rebuild it, change the held traits there.
- **Equivalence.** Byte-identical: no corpus plan holds a Gold copy of a
  boosted item, or a Sea Star copy or produced loot in a room with a room fact.
- **Witnesses.** C14: `trait-offer-freshness.test.ts`, the F Preboss of the
  trait-order checkpoint (the Apollo item opened after the Contract box's Hera
  screen closed cannot offer Sun Worshiper; bought first, it can). C15:
  `infernal-contract-travel-deal.test.ts` (the restock reads the bought boon
  and the trigger screen's Yarn spend). C16: `shop-purchase-chronology.test.ts`
  (the boosted boon's copy in `I_PreBoss02` rolls the base table). C17:
  `trait-offer-freshness.test.ts` (a door Pom's Sea Star copy spawns after the
  source's level, never rebuilt by its close).

**Slice 6 notes.**

- **Record.** A pending record keeps the states of its loot's earlier builds;
  the close spends from the OR of every build's flags: each build since spawn,
  the build in force, and each screen reroll (a build at the open state).
  Yarn is spent when a build set `RarityBoosted` and Yarn is held at the
  close; Hymn when a build found an exchange and Hymn is held (an illegal
  screen keeps its Hymn, as before). The `consumesYarn` and `consumesHymn`
  predicates are deleted.
- **Ordinary stays on its clock.** Its spend is history-driven and equal to
  the mark rule: once Ordinary is held, every build of every live loot is
  forced (it is gained only at a Chaos close, which rebuilds them).
- **Poms.** The catalog marks Big and Triple Poms `rarityBoosted` on their
  level effect; their screen's close spends one Yarn use before the rebuild.
- **Reroll build (owner decision).** A reroll passes no `BlockRarities`, so a
  forced Common reroll empties the table: the rerolled-away screens after the
  first and the final screen of a rerolled Trial god under Ordinary lose the
  Duo zero. Unforced rerolls keep the opened build's chances, as before.
- **C19 is not reachable in the engine.** Ordinary is gained only at a Chaos
  close and Chaos loot lies alone in its Chaos room. The game's one path, Echo
  recreating a Chaos last reward beside unopened loot, was not declared; the
  follow-up batch declares it.
- **Travel Deal restock marks (review item).** Unchanged: its pre-spend spawn
  would add no spend-relevant flag, since every flag its close reads is also
  set by the post-spend rebuild or needs a charge that spawn's close spent.
- **Sticky `ForceCommon`** was not modelled in slice 6; the follow-up batch
  models it.
- **Equivalence.** Two simulation digests rebaselined for the record's new
  field (Dream H Artificer Echo, Surface P Steady Growth Shrine frontier);
  instrumented runs found no spend change on the corpus, which holds no Big
  Pom close with Yarn, no Hymn, and no forced Trial reroll. Plans and
  candidates byte-identical; no execution fixture changed.
- **Witnesses.** `screen-spend.test.ts`: C18 (a door Big and Triple Pom spend
  Yarn, a Pom does not), C20 (a door Apollo boon spawned with Hymn and an
  exchange for Zeus's Epic Attack, reset by the Steady Growth interval that
  made it Heroic, spends Hymn). `initial-composition.test.ts`: the Trial Duo
  screen under Ordinary is legal unrerolled and not after one reroll. C21-C23
  keep their witnesses.
- **Consumers.** The Draft corpus aggregates are identical to a run of the
  slice-5 sources; the run import and its heavy lane pass unchanged.
- **Plan wire.** The Pom expectation carrier waited for the owner; the
  follow-up batch adds it.

**Follow-up batch after slice 6 (owner approved).**

- **F1, Pom Yarn on the plan wire.** A Pom level screen publishes an optional
  `levelResolution.expectation` with the Yarn uses it opens with and, once it
  closes, whether the close spent one (only Big and Triple Poms do). Every Pom
  screen carries it, a plain Pom with `consumesYarn: false`. The level
  settlement owns the spend and the expectation; the coordinator reads only
  whether the screen closed. The game module decodes the key and checks it
  with the Pom's level count when the screen opens, against the Pom's own
  loot. Wire: an optional key on schema 105, no revision. Equivalence: 94
  simulation and 68 plan digests gained only the new field (checked with it
  stripped); candidates identical. 38 execution fixtures regenerated (the new
  field only) and their game-module fingerprints updated. Witnesses:
  `screen-spend.test.ts` (published Big, Triple and Pom expectations),
  `test_screen_checks.lua` and `test_level_acquisitions.lua` (a Big Pom's
  Yarn spend mismatch at open).
- **F2, sticky `ForceCommon`.** The build in force carries `forceCommon` when
  any earlier build of the loot read Ordinary (`TraitLogic.lua:1767`), and the
  rule then gives the ordinary replacement roll no chance
  (`TraitLogic.lua:1801`); Hymn's forced exchange is unaffected. This
  corrects C9: the rebuild after Ordinary's last use is unforced but keeps no
  exchange. Equivalence byte-identical. Witness:
  `trait-offer-freshness.test.ts` (a Hermes screen spends Ordinary's last use;
  the Apollo shop item spawned under Ordinary cannot offer Apollo's Rare
  Attack exchange for Zeus's Common one; spawned after Ordinary expired, it
  can).
- **F3, Chaos as Echo's last reward.** The catalog declares `TrialUpgrade`'s
  last-reward recreation; the engine needed no change, since the Echo replay
  already builds any declared recreation as a fresh screen of its giver.
  The audits are corrected. No real route places a Chaos room right before
  `H_Bridge01` (the bridge is forced and created once by the second Fields
  room's doors; [A#echo](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#echo)),
  so the witness settles the replay from a Chaos pick's recorded last reward
  (`echo-traits.test.ts`) with the reward-kernel recording witness. Equivalence:
  3 simulation digests record the Chaos pick as the last reward; plans and
  candidates identical. Draft never selects Echo's last reward, so it needs no
  change.

The batch ends with one `npm run check`.

### Tracker

| #   | Status               |
| --- | -------------------- |
| 1   | delivered, in review |
| 2   | delivered, in review |
| 3   | delivered, in review |
| 4   | delivered, in review |
| 5   | delivered, in review |
| 6   | delivered, in review |
| F   | delivered, in review |
| 7   | proposed             |

### Schema

- **No authored shape change.**
- **Slices 3-4 tighten domains.** They can invalidate previously valid plans,
  and slice 6 changes published spend values. All of it folds into the
  unreleased schema 105 with no new revision, announced in each slice's
  commit.
- **If 105 ships first**, they become 105.1.

### Consumers

- **Planner pickers.** Same entries; domains change (the five Duos appear
  after a rebuild; Anomaly, `C_Boss01` and Trial-room domains shrink). The
  pickers render the engine products unchanged.
- **Draft.** Seeded starts read the screen domain. Corpus drift is expected
  only in Trial, Anomaly, delivery, shop and Fields rooms.
- **Run import.** It reads the same candidates. It should match more recorded
  runs (for example a spurned god's Duo after a rebuild) and none fewer,
  since the game itself allows nothing the tightening removes.
- **Execution plan and game module.**
  - Slice 6 changes `consumesYarn` and `consumesHymn` values on existing
    trait-screen expectations and adds a Yarn expectation to Big and Triple
    Pom screens. The fixtures are regenerated under the fixture discipline.
  - The module's check (`screen_checks.lua:96-125`) already compares against
    the native loot marks, so it needs no change for C19 and C20. Big and
    Triple Pom coverage depends on open question 2.

### Risks

- **Context identity.** Distinct domains must not collapse in candidate
  deduplication. Slice 1 pins the projection.
- **Slice 1 must be byte-identical.** Any drift is a stop.
- **Same-contact order.** In Fields and on ships, a delivery and a reward can
  spawn at one encounter end ([A#encounter-end-order](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#encounter-end-order)). Witnesses use real
  roster orders.
- **Unprobed facts.** The facts the audit marks "not probed in game" (the
  spurned-god Duo, the restock timing, Big Pom Yarn) back slices 2, 5 and 6.
  The Big Pom check in `docs/testing/` covers the reachable one.
- **Wheel Devotion.** The engine's exclusion depends on declared exit counts
  (open question 1).

## 5. Open questions for the owner (before slice 1)

1. **Wheel Devotion dependence.** Pin the engine's reliance on `ShipCombat`
   declaring one exit with a catalog assertion (a reward-wheel room declares
   fewer than two exits)? The alternative is a small engine fix that counts
   only the doors offered at the wheel draw (none).
   _Lean: the catalog assertion in slice 3. The draw has no door contact
   today, and the native count at the draw is at most one, so the assertion
   is exact for every shipped room._
2. **Big and Triple Pom spend expectation.** Publishing `consumesYarn` and
   `yarnUses` on a Pom level screen extends the screen expectation to a
   carrier the module may not check yet.
   _Lean: publish it in slice 6, and check in that slice that the module's
   Pom acquisition passes the loot to `checks.expectation`. If it does not, a
   one-line module change rides in the same slice._
3. **Slice 1 as pure movement.** Slice 1 reproduces today's gaps (C10-C12)
   inside the new rule before slice 3 fixes them.
   _Lean: keep the split, per the refactoring discipline. It is the only way
   to keep equivalence identical._
4. **Open-time Pom stale-target build.** It has no reachable trigger
   ([A#pom-stackonly](../audits/traits/BOON_SCREEN_BUILD_AUDIT.md#pom-stackonly)). _Lean: no code._
