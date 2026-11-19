# Room Search

Status: planned 2026-11-17 (owner-approved direction), targeting `dev`.
Reshaped 2026-11-17 from Ship-only to every room. This is a temporary plan:
delete it at delivery, after promoting its durable result into
docs/design/ENGINE_CONSUMERS.md.

## Objective

The run import composes every room by searching the engine's legal moves.
The record's facts constrain the moves, and the next entry save accepts the
result. This replaces the importer's fixed procedure orders and per-feature
candidate lists. Nothing is hard-coded and nothing is guessed: when nothing
fits, the room is reported unresolved, which points at a record gap or a
missing engine rule.

The search is one mechanism, room-agnostic from the start. Cost follows a
room's choices:

- single-reward rooms try a few moves;
- the multi-reward kinds (Ship O combat rooms, Fields H combat rooms, shops
  and Shrines) get the full search.

No room kind gets a mechanism the others lack.

## Model (owner-settled 2026-11-17)

Each room is imported in four stages, matching when the game decides each
fact.

1. **Overview from the entry save.** Every room fact is fixed before the
   entry save is written: encounter, Fields cage encounters, shop, Well and
   Shrine stock, layout and resources (`LeaveRoom` decides them, then
   saves). They are read directly; nothing is deduced. Menace counts start
   at 0, which is a legal state that affects no room legality and no save
   acceptance.
2. **Run-state bracket and record facts.**
   - The bracket: the state before (the walk's entry state) and the state
     after (the next entry save).
   - Constraints:
     - exact timestamps (traits, purchases);
     - uses;
     - conversion charges;
     - store shifts;
     - purchases;
     - picks.
3. **Timeline solve.** A bounded search over the room's envelope (the
   engine's live verbs) under those facts reaches the after state. Door
   locks and unlocks, switch outcomes, the Travel Deal refill and every
   action are Timeline facts, solved here.
4. **Backfill.** Details that need the solved room are filled after the
   solve. Menace conversions are matched from the room's kills once the
   phases that ran are known. Any future fact of that kind goes here.

Nothing in the Overview is left for the solver to find.

## Why

The importer reads every rule from the engine (Import on Engine Rules,
delivered 2026-11-16), but still composes rooms in fixed orders:

- the required-pickup sweep;
- deferred conversions;
- the wheel solve;
- purchase and cage order;
- each feature's own candidate list.

Nearly every recent import failure has been one of those orders being wrong
for one run (1028, 1030, 1032), and each fix added another rule.

## Priority: reliability first

The import runs off the planner's main flow. A slower import that is
reliable is a win: one or two minutes per run is acceptable. Optimization
waits until the search is correct across the owner's runs. Keep only
measures that cost nothing in correctness:

- dropping repeated states by state;
- the record prunes.

Exact timestamps are record facts and constrain the solve. Commutation and
other speed-ups are later optimizations, not prerequisites.

## Evidence (2026-11-17)

Two read-only measurements; reports and code are in
`~/run-planner-investigations/ship-room-search/`.

- **Ship spike:** 24 of 24 rooms reached one save-matching exit state.
- **All-rooms measurement** (runs 1026–1035, 180 rooms): every room with a
  result had exactly one exit state, and 169 matched today's import.

| Kind                    | Rooms | Nodes (median / max) |
| ----------------------- | ----: | -------------------- |
| Ship                    |    26 | 8 / 84               |
| Fields                  |     2 | 251, 298             |
| Shrine                  |    31 | 8 / 80               |
| Shop                    |    36 | 3.5 / 82             |
| Well/Pool               |     4 | 3.5 / 4              |
| Combat/boss/story/Chaos |    69 | 2 / 29               |

The 11 misses:

- **Ten opening rooms.** The harness named their pickup without the
  engine's realized pickup. The opening boon becomes Forfeit's Red Onion,
  `RoomRewardConsolationPrize`. This is a harness gap, not an engine gap.
- **One harness artefact.**

Cost: about 130 ms per node, mostly edit settlement. A 55-room run's import
measured about 56–70 s against about 21–26 s today, before any deletion.

## Settled

1. **The engine generates the moves:** the live room's verbs per gap, with
   their commands and picker values, settled through `settleProjectEdits`.
   Spawns and opened windows also come from the engine. The search starts
   from the state the walk actually entered the room with. It never resets
   a room, because some entry facts are engine-protected.
2. **The record constrains them, keyed by record fact, never by room kind:**
   - conversion counts;
   - `uses[name]` on every pickup, required ones included, named through
     the engine's realized pickup (`pickupUseNameOf`). A leaf check makes
     taken equal recorded.
   - trait-screen givers, to name gods;
   - wheel picks;
   - recorded purchases, with delivery, refill and unstocked purchases;
   - Sea Star copies;
   - rerolls;
   - the store delta, through the engine's store queries;
   - Fields cages and their opening;
   - locked-door fights;
   - forfeits.
3. **The next entry save accepts,** using the importer's existing room
   acceptance.
4. **Repeated states are dropped by state, never by order.**
5. **Node cap.** It is a runaway guard, not a budget: set it well above
   the worst measured room (Fields at about 300). A capped search is
   reported as an assumption.
6. **Several accepted sequences with one exit state are fine.** Where they
   differ in what the player did, such as which wheel side was pressed,
   the difference is reported as an assumption, never hidden.
7. **What stays record reading:**
   - the wheel store, offer count and known side;
   - encounters, topology and doors;
   - resource placements;
   - trait, Pom and Path of Stars answers;
   - the save comparison.
8. **Unknown values come from engine domains.** An unknown reward value
   comes from the engine's `countedRewardDomain` (incoming, local and wheel
   owners), never from an importer candidate list.

## Work

1. **Counted-reward domain (engine).** Done: `countedRewardDomain` with
   narrowing.
2. **Room search core.** Applied to every room, it replaces:
   - the required-pickup sweep;
   - conversion deferral and ordering (Time Piece, Artificer, Mystery Box);
   - the wheel solve (`solveWheelOffers`, `solveShip`, `placeOffers`,
     `firstSupported`, `locallyValidRewardOffers`);
   - the entered Fields room's cage order;
   - shop and Shrine purchase order;
   - trait action order.

   Delete each in this step. Witnesses:
   - every owner run 1026–1035 re-imports at least as far as today, with
     the same project where it completes;
   - the ten opening rooms match;
   - 1032 reaches room 23;
   - the capture-fixture tests pass.

   Independent review.

3. **Remaining choice domains (engine, then search).** Each gets an engine
   domain, and the search then takes it over, deleting the importer's own
   handling:
   - Fields cages in rooms not yet entered;
   - Well and Pool rolls (staged pickers);
   - rerolls (a reroll press as an owner);
   - Sea Star.

   Measure each first; the records hold no rerolls or Sea Star yet.

4. **Backfill stage and residual searches.**
   - Move Menace matching after the solve, as stage 4 of the Model.
   - Each question search that the Model makes a direct read gets deleted:
     - any shop-slot fallback in `open-questions.ts` (stock is in the entry
       save);
     - door twins and locks, which become Timeline facts solved in stage 3.
   - Inventory first.

   **Inventory (2026-11-18).** Every place the importer still decides a
   value outside the room search or a stage-1 direct read. Moment: when the
   game fixes it (entry save, during the room, after it).

   | Place                                                                                                                                                        | Decides                                                   | Moment             | Stage          | Replaced by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
   | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | ------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `answerShopOffer` / `restockShopSlot` (lazy, on a Shop slot question)                                                                                        | a Shop slot's item                                        | entry              | 1              | done: direct read in the Overview (`readOverview`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
   | `importShopStock` slot fallback (`authorAcceptedAnswer` over `shopOfferAnswers`), and a stock boon whose god the record does not name (`stockGodUnaccepted`) | a Shop slot the record lacks                              | entry              | 3 unknown      | done: search branch at the room's root over the engine's slot options (`unknownShopSlots`), reported unread                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
   | `answerShrineOffers`, `answerWellOffers` (lazy)                                                                                                              | Shrine stock, an opened Well's opening stock              | entry              | 1              | done: direct read in the Overview                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
   | `answerContractPedestal` (lazy)                                                                                                                              | the Contract pedestal's item, named by its use            | entry              | 1              | done: direct read in the Overview                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
   | `importShrineDelay` without a recorded delay                                                                                                                 | a delayed Shrine order's delay (records before the field) | entry              | 1              | stays: first legal delay, reported unread; it judges only the delivery room                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
   | `answerShrineRefill`                                                                                                                                         | the Shrine's Travel Deal refill item                      | during             | 3              | stays an exact record read (`store.refill`), applied where the rush stocks it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
   | `importMenace` (inside `customizeEncounter`)                                                                                                                 | Menace conversions                                        | after              | 4              | done: backfill as the walk leaves each visit, against the phases run since                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
   | `importLockedDoors`, `fittingSets` (`searchRoom`)                                                                                                            | which doors locked and were fought open                   | during             | 3              | done: search branch over the door sets the fight count admits (`lockedDoorChoices`), pinned and authored as before; authored through the engine's lockable doors, lock commands and press placement (`LockedDoorsInteraction`; a press goes before its door's first reroll); a set the engine refuses stops the room, any other misfit is the room's own                                                                                                                                                                                                                                                                                                                                 |
   | `chooseTakenTwin` (`searchRoom`)                                                                                                                             | which twin door was taken                                 | after              | 3              | done: search branch over the tied doors (`undecidedTwins`) as the room's door is asked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
   | `importSwitch` (`searchRoom`), `claimedOutcome`                                                                                                              | a pressed challenge switch's outcome                      | during             | 3              | done: search branch over the engine's outcome choices (`roomObjectInteractions`) whose claim leaves no pickup (each choice publishes whether it opens and what it leaves), and no press; a claim the uses show stays exact                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
   | `answerWheelOffer` god search (`authorAcceptedAnswer`)                                                                                                       | a picked wheel offer's god the record does not name       | entry              | 3 unknown      | stays for now: no owner run reaches it; candidate for the same branch as the Shop slot                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
   | `answerAcquisitionEntry` fallback (`authorAcceptedAnswer`)                                                                                                   | a derived pickup's god no record room names               | during             | 3              | stays: the search's `mysterySource` picker covers boxes it takes; the answerer serves questions outside a move                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
   | `answerByAcceptance` domains: fountain target, Steady Growth, random level-up, Nemesis, carrier children, batch store                                        | during-room outcomes                                      | during             | 3              | stays: inside a room search these are `openAnswers` branches; outside one, the walk's fallback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
   | `rerolls.ts` (`searchRoom` ×2), Well and Pool rolls, Well purchases on the last roll                                                                         | rerolls and rolls                                         | during             | 3              | done for door, cage and wheel presses: a press is a move at the frontier drawing its target's recorded reward, the draw it replaced the first that settles of the engine's counted domain keyed by whatever drew it (the target's first draw or its last earlier press), pruned by the stores' losses; a pool-ahead pass takes the spends a gain hid from the count; a door press is also tried before another door's lock fight. Stays: Hub board presses (a Hub stay has no live room to press in), on their reading with its `searchRoom`; Well and Pool rolls as record readings (no owner run or fixture rolls one, no engine domain for a roll's list, and no record names a roll) |
   | `fields.ts` `answerUntakenCages` and the measured-cage search                                                                                                | cages in rooms not entered                                | after (door batch) | 3              | done: search branch over the engine's counted-reward domain for each slot (`untakenCageValues`): the recorded types in any slot, or every type as a draw the stores must explain; reported as before                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
   | `placeSeaStarDuplicates`                                                                                                                                     | which pickups Sea Star copied                             | during             | 3              | done: a copy is the pickup's `seaStar` pick, its duplicate taken right after; a trait drop's copy is made on its standing row as it lands; ties and unplaced copies reported as before                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
   | `importAetos`, `importGorgonAthena`, inferred Fig Leaf skip                                                                                                  | the Aetos wave, Athena's phase, an unmarked skip          | during             | 3              | stay: first-legal record inferences, reported; no engine domain yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
   | door pairing (`acceptedPairings`, `noteDoorOrder`), `batchRewardStore`                                                                                       | which door is which exit, the doors' store                | after              | record reading | stays (Settled 7)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
   | encounters, Ship counts, resource placements, store presence                                                                                                 | entry facts                                               | entry              | 1              | the Overview; a phase a later move reaches is read when reached (the engine exposes a phase only once reached); keepsake racks stay in the sweep with their use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

5. **Run 1032 room 23.** The importer answers a Mystery Box's god from the
   record on the picker's god step. 1032 then imports to the end.
6. **Closure.**
   - Promote the durable rule into ENGINE_CONSUMERS.md.
   - Optimize only after this point, if import time warrants it.
   - Delete this plan.

## Tracker

| Step                       | State       | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Counted-reward domain    | done        | `countedRewardDomain`; merged cddfd6297.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2 Room search core         | done        | Room-by-room driver, search core, stamp ordering with a delayed-purchase lookahead, Shrine stock read in its room's Overview. Late edits 0 on every fixture and owner run (asserted on the fixtures). The model's four stages are in ENGINE_CONSUMERS.md.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2a Review remediation      | done        | A room with no fitting play is searched again without stamp order, then (where the save refused a play through a reordered state) keeping repeated states under a 300-node guard; each pass it needed is an assumption. A stand-in play is always reported, named by the counts it leaves undone. Sea Star rooms are judged with their duplicates placed (copies are not yet search moves: step 3). The Shrine's pending marker is declared in the catalog. Candidate for declaration: which action stamps what, and when (boon at its menu choice, Pom at use, a rushed Shrine order leaving no marker), still in `action-order.ts`. The on/off stamp witness and the whole-run Surface tests run in the opt-in `test:run-import-heavy` lane.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 3 Remaining choice domains | started     | Measured over the 16 owner runs / 12 capture fixtures: door, cage and wheel presses 0 / 2 rooms (dream O-r25, one wheel press; oceanus-locks G-r4, two door presses beside lock fights); a press beside a lock fight 0 / 1; Well and Pool rolls 0 / 0; untaken Fields doors 4 with recorded cages and 1 without / 11 and 2; Sea Star copies 0 / 6 in 5 rooms (surface-victory). Done: the World Shop Travel Deal refill; an untaken door's Fields cages, a search branch per slot over the engine's counted-reward domain (any recorded type in any slot, else every type as a draw), with each unknown draw also pruned by what the saved stores lost; Sea Star copies, the pickup's `seaStar` pick as a move with its duplicate taken right after, a trait drop's copy made on its standing row as it lands. The room's chosen play is replayed past a step a record reading already authored otherwise. Owner runs unchanged; fixtures unchanged except underworld-1020 H-r26, whose chosen play now also takes its three optional rewards. Rerolls: a door, cage or wheel press is a search move (the engine's counted reward domain takes a press as its owner); a door press is also searched before another door's lock fight, the next entry save judging each order; Hub presses stay on their own reading (no live room for a Hub stay); Well and Pool rolls stay record readings (0 occurrences, no engine domain, no record names a roll). Review remediation of the cage and Sea Star slices done: the replay now replays a sweep that only marks a reading done, and a room composed otherwise than its judged play is an assumption; cage slot orders are searched once; Sea Star ties count only copyable pickups; draws are bounded by every visit's losses; Q-r49's search is about 0.40 s a node (was 0.60). Sea Star's symmetry prunes reviewed sound: Q-r49's 16 unpruned fitting plays against the pruned 2 were key-order artifacts (one state keyed twice by its sites' insertion order, now keyed with sorted keys), copy-site ties (which tiny gold was copied) and false fits collecting one of two duplicates (a duplicate left in the room now counts as an uncounted copy); a synthetic Buried Treasure room witnesses that every unpruned fit is a pruned fit or a copy-site tie of one. |
| 4 Backfill and residuals   | done        | Overview pass (`readOverview`): stores, stock, delays, the pedestal, an opened Well, encounters and resources; lazy store answerers and the Shop-slot fallback deleted, an unnamed slot is a root branch (several multiply the root's branches by their option counts; one the engine supports no option for keeps its draw, reported unread). Menace is a backfill at each visit's end, for the phases run since; the solve sees Menace 0, which only the gold ledger's enemy gold estimate reads (no finding, refusal or settlement reads the ledger, and acceptance compares no gold). Lock door sets, tied twins and unclaimed switch outcomes are pinned search branches; their nested `searchRoom` calls are deleted. A record's screen order prunes action orders exactly (1039 P-r45, surface-victory N-r17). Q-r49 stays: boosted or not, which no screen tells. Owner runs 1026–1039 unchanged except 1026 O-r33 (two assumptions resolved by screen order) and 1039 P-r45; late edits 0.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 5 Run 1032 room 23         | done        | 1032 imports to the end under the room search (39 of 41 rooms accepted).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 6 Closure                  | not started | Optimize later only if needed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
