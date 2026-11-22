# Live Room Map

Status: preliminary; started 2026-11-15, still being shaped with the owner.
This is a temporary plan. Delete it at delivery, after promoting its durable
result.

## Objective

The room map shows the room as it stands at any moment of the Timeline: its
pickups, objects and NPCs, each at its spot. A strip above the map shows the
same moments, so a reader looking only at the map knows when they are. Later,
the map can also be edited through the same commands the Timeline uses.

The work comes in two independent parts:

- **Part 1, a read-only live map.** It stands alone as an enhancement to the
  map.
- **Part 2, an editable map.** It first needs every live-row verb to settle in
  one step. That change also improves the Timeline by itself.

## Settled

1. The map is a projection of what the engine publishes. Positions are never
   authority, and the plan never stores a map position.
2. The strip shows exactly the Timeline's entries for the room, in Timeline
   order:
   - room events are tall marks and actions are ticks;
   - phase and cage groups show as bands;
   - a caption names the selected moment in Timeline wording;
   - the live row belongs to the last moment, which is also what the map
     shows with nothing selected.
3. The strip and the Timeline share one selection, which is UI-session state,
   never history or saved state. Arrow keys step through moments.
4. In a very busy room the strip shows a capped window with left and right
   arrows. The cap is tuned on real rooms.
5. Spots come from the game's map data, never hand placement.
   - Where the game places by the hero's live position (free-spot pool
     deliveries, combat drops, gold), the map shows an assumed arrangement and
     labels it as one.
   - Room captures and their calibration already cover every catalog room.
6. The map draws only what the room publishes as interactable at that moment.
   - In a story room, that is the NPC you interact with (Arachne in F, Narcissus
     in G, Echo in H_Bridge, and so on).
   - Progression extras are ignored: Hecate beside Arachne, Narcissus beside
     Echo, guests.
7. Non-story NPCs and Eris need a stable, plausible spot from map data, not
   the game's exact one.
   - Field NPCs appear only in combat rooms of their biomes, the same rooms
     that hold most rewards. One safe placement scheme for rewards and field
     NPCs together therefore covers nearly everything.
8. The room's entry and Melinoë are separate marks: the entry is a fixed
   arrival mark, and Melinoë is drawn per moment where the engine places her.
   From her entry on she stands somewhere at every moment and moves from spot
   to spot (owner): an encounter's start or a boss's defeat never removes
   her; she keeps her last spot, drawn assumed. Enemies may later appear
   around her. She is undrawn only once the room is left.
9. Spacing between assumed spots scales with the room's size. An assumed spot
   is drawn in an assumed style, and a thing gone at a moment is simply not
   drawn.
10. Locks are per moment: a caged reward is marked locked on the map and the
    Spawned line until the moment that frees it. On the live row it shows only
    where something can be done with it: joined with its cage while the cage's
    Unlock is available there, then as the reward with Collect. The earlier
    keep of a locked chip with nothing doable on the live row is retired
    (owner, 2026-11-21).
11. In Part 2, a map click and a live-row click are the same path. Every verb
    ends in a settled result: a follow-up choice, such as what an Artificer
    transform becomes, is offered with the verb and authored as one edit. It is
    never a row left open for later.
    - Things with a spot in the room are map hotspots (owner, 2026-11-16):
      pickups, objects and NPCs open the Timeline's verb picker on their spot;
      a door, the Chaos gate and the Contract door open their row at Doors
      opened; a Ship wheel offer opens its row at Wheels opened; a cage and the
      wheel open from a ring over their own mark. A thing with no verb at the
      moment is not clickable.
    - A shared contract shows at the top of each of its members' popovers: a
      door batch's rules above each door's row, a wheel's settings above each
      offer's row. Changing it from any member changes it for all.
    - A thing whose own row is the selected moment lists that row's verbs, and
      a pick replaces it in place; any other thing lists the gap after the
      moment. After an edit the selection moves to the row it placed.
12. Under the map, beside the strip caption, the selected moment mirrors the
    choices its Timeline line holds, with the Timeline's controls and commands,
    each as one compact line. Nothing is added to the map for them, and nothing
    shows at "Now".
    - Encounter choices: Fig Leaf at Encounter started; the Gorgon condition
      and the Aetos wave at the encounter's marker; the Nemesis bet and Anomaly
      cleared at Combat; the Nemesis event result on her talk row; a locked
      door's fight on its Unlock row.
    - Automatic events and results with a choice go under the map at their
      moment (owner, 2026-11-16): Steady Growth and Transcendent Embryo at the
      moment they settle with; Judgment and Crystal Figurine at their own Boss
      defeat; a Travel Deal restock, the Phial target, the Pool's refreshed
      list, a Fateful Twist's result, a challenge switch's outcome and a Well
      or Pool reroll's results at their action's moment.
    - Encounter customization (composition, waves, fixed enemies, Fangs,
      Cocoons) and a fixed roster's view are Overview concerns and stay there.
      Rule: anything on the Timeline appears under the map at its moment;
      anything only in Overview stays in Overview.
    - A post-collect modifier such as Sea Star is a choice on the collect
      verb, not a moment control. "Collect + Sea Star" records the copy only.
      Collecting the copy is a separate action (owner, 2026-11-16).
13. Every way to a moment draws one map: the live row, which stands under its
    moment, shows that moment's picture, as its own row and the strip do.
14. Milestones come from the walk, never from which rows exist (owner,
    2026-11-21). A milestone the walk stopped before has not happened, so
    everything it opens is unreached: neither the live row nor the map
    offers a thing before the walk reaches its opening (a Well before Doors
    open, a cage's reward before its fight), and the Timeline lists the
    unreached milestones with the rows under Not reached yet, so the stop
    always shows. A placed row the walk blocks on whose own way cannot be
    taken again lists that way refused with its finding, never a pick that
    does nothing. No command-level rule enforces this.

## Open questions

- Where the map lives: the room header's map view, the right column where
  Optional actions sit now, or both.
- The strip's cap, and whether actions squeeze between room events before the
  arrows appear.

## Work

### Part 1 — read-only live map

1. **Trace NPC spawn spots.** The owner sorts NPCs into three classes; with
   rewards, they cover everything the map shows. The trace confirms each
   class's rule against the game:
   - story rooms (7): each NPC stands at a fixed spot;
   - field NPCs (Artemis, Nemesis, Heracles, Icarus, Athena): they can appear
     in any combat room, so they need spots the way rewards do;
   - Eris: she appears only in F/G/H intro rooms, at fixed spots.

   Output: a spot rule per NPC, added to the investigation notes.

2. **Catalog pickup spots.** The map-point extractor reads the counted group
   lists it discards today. Each room gains:
   - a reward spot (its declared reward point, else its sole loot point);
   - its free-spot pool (`SpawnPoints`, `AltRewardSpawnPoints`,
     `FamiliarPoint`, `LootPoint`);
   - every loot point, not only the sole one;
   - the spot of each story room's interactable NPC, and the declared Eris spot
     in the G, H and I intro rooms.

   Rewards and field NPCs in combat rooms share these points: one scheme
   spreads them over the reward spot and the loot points, so they never
   stack.

   Catalog only; no schema change.

3. **Engine placement query.** For each moment of a room, give each live
   pickup, object and NPC its spot, exact or approximate:
   - fixed spots from the catalog;
   - the free-spot pool replayed in the order points are used, nearest the
     assumed hero spot;
   - shop items keep their original slot, so a bought slot stays empty;
   - the anchor each object occupies.
4. **Moment strip.** A planner projection over the Timeline entries, with
   shared selection, the caption, the cap and arrows, and keyboard stepping.
5. **Live map.** The map draws step 3's placements at the selected moment,
   using the existing room images and calibration.

### Part 2 — editable map

6. **Inventory follow-up verbs.** List every live-row verb whose result is
   chosen after its row exists: transform, and possibly Sea Star, Nemesis
   trades and some purchases. Confirm the list with the owner.
   Order (owner, 2026-11-16): the engine goes first, then the Timeline. The map
   then mirrors the Timeline, mapping each object to its Timeline verbs and each
   moment to its controls, so steps 9 and 10 stay thin.

7. **Settle at a position (engine).** Each verb from step 6 settles in one
   edit and one undo step, both when it is added and when it replaces an
   existing row's verb in place. Every row is always settled, and changing a
   row's verb goes through the same path as adding one; rows are not made
   immutable in the UX. Rows downstream follow the existing row lifecycle
   procedure. The direction depends on the group (step 6 findings):
   - **Easy group** (Sea Star, Artificer transform, Nemesis, reroll result):
     the result options are published on the verb before the add, so picking
     one adds the action with its result.
   - **Hard group** (trait offers, Pom, Anvil, Path of Stars, fountain rarity):
     split the item's type from its effect.
     - The type is already settled before the click: the map shows "a Zeus
       boon" or "a Pom".
     - Only the effect is open, and it already has a popup draft editor
       (Cancel discards; Save commits one undo step).
     - So Collect opens the existing popup on a staged collect:
       1. the engine places the row in a temporary state with the authoring
          session's probe;
       2. the popup reads its options there, as it does on a real row;
       3. Save commits the collect plus the popup's value as one edit, and
          Cancel discards the staged row.
     - The settle runs once, when the popup opens.
     - To check:
       - a staged structural edit inside a draft is new, and Cancel must
         leave nothing behind;
       - fountain rarity has no popup today, so it gets a small one or a
         click-time choice list.

   This is sensitive authoring-readiness work and gets an independent review.

8. **One verb menu on the Timeline.** The live row offers step 7's settled
   choices directly: the easy group in the verb's menu, the hard group by
   opening the popup on a staged collect. The verb at the start of a settled
   row opens the same menu, built from what was possible at that row's moment,
   and a pick replaces the row in place, settled.

   **8b refinement (owner, 2026-11-16).** The menu became the contextual
   picker, with the verb as step 1 and every result a further step in the
   same picker (Transform reward then god, reroll target then reward, Phial
   target, Nemesis event, answer, boon and reward), or the staged popup for a
   trait offer, Pom, Anvil or Path of Stars result. One settlement; Escape
   drops it. The host anchors on any trigger, so step 9 reuses it. The Sea
   Star toggle is gone: a Pom offers Collect and Collect + Sea Star, each
   staging its level popup, and a copy no longer possible is repaired by
   plain Collect. Sea Star's eligibility stays the catalog's `CanDuplicate`
   set (owner confirmed). Engine gaps left:
   - a Nemesis-traded Pom on the ground gets no placement conversions (no
     Sea Star or Goldify): its generated site is not a pickup producer, so
     only its placed row offers them;
   - switching Sea Star on a placed Pom row commits without the level popup,
     since no outcome picker reaches a standing pickup.

9. **Map hotspots.** Things with a spot open the Timeline's verbs, or a way
   out's or wheel offer's row under its shared rules, in a popover on their
   mark (Settled 11). Planner only; the live menus gain a moment position.
10. **Moment controls.** Under the map, beside the strip caption, the selected
    moment mirrors its Timeline line's choices, encounter choices and automatic
    results alike (Settled 12), reusing the Timeline's controls and command
    bindings. Customization stays in Overview. Planner only; there is no
    engine work and no second policy.

### Part 3 — interaction cleanup (owner decisions 2026-11-19)

Evidence: ~/run-planner-investigations/live-map-feedback/ (EDIT_INVENTORY,
INTERACTION_TABLE, REAUDIT).

**Settled:**

- The Overview map shows only Overview facts: anchors, their contents and the
  entry. Exits, their rooms and rewards, and side-visit order are Timeline
  facts. The Chaos gate shows closed, with no reward face.
- Melinoë is drawn at every moment from her entry until the room is left.
- Each surface opens its own picker. A click on the map never jumps to the
  text Timeline.

**Work:**

11. **Result chips reopen at their result step.** The Artificer result and
    the Mystery Box god reopen at that step. If that costs too much, delete
    the chips; the verb then starts from the beginning.
12. **The Twist resolves its item.** It works like a Mystery Box. The bought
    chip resolves the Twist's result and never edits the Well's stock, which
    stays an Overview fact.
13. **Echo gold follows the other items.** No repair picker: changing the
    first eligible purchase deletes the old Gold Gold Gold pickup through
    settlement, and the new purchase spawns its own.
14. **Map follow-ups stay on the map.** They open only the map's own
    controls until the follow-ups become picker steps.
15. **Door marks.** Each door mark has one popover showing what the selected
    moment allows: reroll, the Leave choice, unlock.
16. **No empty hotspot pickers.** For example, a shop item at an "After: Buy"
    moment must not open "No matching choices".

### Part 4 — the room edit model (owner-settled 2026-11-19)

Evidence: ~/run-planner-investigations/live-map-feedback/ (EDIT_INVENTORY,
MAP_ACTORS_AND_FORWARD, REAUDIT).

**Settled:**

- **Two kinds of edit.**
  - A _thing_ decision belongs to the thing: a pickup, Well, Shrine, Pool,
    NPC, door, wheel, cage, pedestal or switch. It lives at the thing's
    Timeline row and at its map mark.
  - A _moment_ decision has no object, for example encounter choices,
    automatic outcomes, Judgment or the Figurine. It lives at the moment's
    event divider and at the strip caption.
- **One flow per decision.** One click opens one flow that carries the
  whole decision (verb, result, sub-steps) on the surface that was clicked.
  The text Timeline and the map use the same flow; only the anchor differs.
- **Editing is reopening.** Reopening a decision shows its flow prefilled.
  Changing an early step lets settlement clean up the later ones.
- **What a thing is versus what you do with it.**
  - What a thing is or holds (the room reward, stock, wheel offers) stays in
    the Overview, its text anchor. It is reachable from the thing's mark.
  - What you do with it is the Timeline.
- **Created things.** An Artificer result, a Sea Star copy, a Travel Deal
  refill, a Hermes delivery or Echo gold has its identity chosen as a step
  at the action that creates it. It then has its own flow and a link to its
  creator.
- **Results anchor at their cause.**
  - A result of acting on a thing is a step of that thing's flow.
  - A result of an event or of time is a moment decision.
  - Fight-tied choices (the Gorgon, the Nemesis bet, the Anomaly, Aetos) anchor to
    the enemy mark and to the encounter divider.
- **Fixed exceptions.**
  - Doors remain their own host.
  - At the Leave moment, a door mark offers only Leave.

**Work:**

17. **Follow-ups as picker steps (engine).** These results become steps of
    their action's picker, with one edit and one undo:
    - keepsake swap, Well roll, Pool roll, Travel Deal refill, Fateful
      Twist, switch outcome, locked-door fight;
    - the unsettled case of Sea Star and the Artificer result.

    A step shows its default where one exists, and asks where none does.
    The separate follow-up pickers (`opens`) and the interim map routing go.

    A door is one unit. The flow runs door → room → reward → the reward's
    sub-step (for example its god), and the destination and its reward are
    edited together:
    - Changing the room lets settlement clean up a reward that no longer fits.
    - Reroll stays a separate verb on the door.
    - Batch rules (reward store, shared rules) stay as the header for all
      doors.
    - Multi-reward rooms (owner, 2026-11-19): the door carries what the door
      itself shows (REWARD_GAME_DATA_AUDIT, What a door shows). A Fields door
      carries its cage rewards, one step per cage; a Ship door carries only
      its room, the wheel offers staying in the room.
    - A first purchase with Travel Deal held chains its own result (a boon's
      or Mystery Box god's offer, a Pom's level, an Anvil result, a Path of
      Stars screen), then the restock, as one edit; the Restock row reopens
      the purchase at its restock step.

18. **Enemy marks.**
    - The catalog gains enemy spawn points: boss and miniboss positions
      from the rooms' map data and the miniboss encounters' spawn points.
    - Each live-map moment gets an optional enemy mark, from encounter
      start to the encounter's end. Normal combat places it at the reward
      spot. Fields cages get one mark beside each active cage.
    - The planner draws it with the existing room icons.
    - The fight-tied moment choices attach to it.
19. **Auto-forward.**
    - Reselect by moment identity. When the selected moment vanishes, fall
      back to the nearest earlier surviving moment.
    - Advance only at the live position when the edit created the next
      moment: to the edit's own row when every moment up to it is new (owner,
      2026-11-20), else exactly one moment. Never jump while repairing.
20. **Smaller pieces.**
    - A "made by" link on created pickups.
    - A thing's Overview facts reachable from its map mark.
    - Faint trail marks, so a taken thing can be reopened from the map.
      Removed by owner decision 2026-11-22: the map shows only what stands
      at the moment; a taken thing is reached by scrubbing the rail back or
      from its Timeline row.
    - Remove or undo a taken thing from its mark.

21. **Multi-stage decisions follow the form rule** (owner-settled 2026-11-20;
    rule in CONTEXTUAL_EDITOR_UX.md "Multi-stage decisions").
    - Travel Deal (owner, 2026-11-20): the game draws the restock after the
      bought item resolves, and its eligibility reads that pick, so the
      restock is its own decision after the purchase in every shop (World
      Shop, Hermes shrine, Stygian Well). The purchase chain ends at its own
      result; the restock no longer chains after it. It is set from its
      Restock line or the restocked slot's mark, blank until set.
    - On Timeline rows, the picker moves to the field each stage fills.
      Inside a popover such as the doors table, the next field's picker opens
      inline under its field instead of stacking a second popover.
    - Pickers on the map carry the decision's sentence as a header, with
      blanks that fill in as you go.
    - The engine never publishes a popup stage that isn't last.

### Part 5 — the moment rail (owner-settled 2026-11-21)

The arrows under the map become a scrollable rail of moments (prototype V3,
branch `rail-prototype` 42c5c83ea, reference only, not merged). Owner
constraint: a moment's controls are the same controls the Timeline and the
map use, in a different presentation, defined generically; no drawing code
of the rail's own. Judgment on the rail is the Timeline's Judgment control.

22. **A moment lists its controls.**
    - `RoomMoment` gains the list of controls the moment owns (trait offer,
      Pom level, Anvil, Path of Stars, Fountain rarity, Steady Growth,
      Embryo, Judgment, Crystal Figurine, encounter choices, wheel pick,
      Nemesis answer, switch outcome), built once in the planner projection.
    - That builder replaces the Timeline row's result-editor order, the
      effects lookup under the map, and the Judgment/Figurine-to-boss join
      now done in React. The Timeline rows and the controls under the map
      read the list. Behavior unchanged.
    - Wheel moments carry their wheel; action moments carry their verb, so
      Collect and Use can show different faces.
23. **Controls take a presentation.** Each control takes a presentation
    (row, mark, chip) as a prop, one render path per control. Existing chip
    forms (Pom, Anvil, Path of Stars launchers) are reused; Judgment,
    Figurine and trait offers gain a chip form; Embryo and Steady Growth pass
    it to their effect target. Exactly one copy of a control hosts its
    dialog.
24. **The rail.**
    - A scrollable track replaces the arrows (drag, wheel, arrow keys; the
      selected moment stays in view). Phase and cage bands stay under it,
      the caption below.
    - Each tick is the moment's face (the existing face icon, with a verb
      badge for Unlock and Use). Lifecycle moments with nothing to decide
      are narrower ticks.
    - Under each tick, every one of the moment's controls as a chip, with no
      overflow (owner: a moment holds at most 2; a busier one widens its
      tick). Clicking a chip also selects its moment.
    - The rail replaces the moment controls under the map. Map hotspots
      (verb pickers, doors and cages, the restocked slot) stay on their
      marks.
    - Hover hints only where the reason is not obvious; no hint repeating a
      face's name.
25. **Screenshots** of the prototype's rooms (Fields, Ship, Embryo, Judgment,
    a long room scrolled, a chip opening its picker) for owner review.

## Tracker

| Step                       | State | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 NPC spawn spots          | done  | `NPC_SPAWN_SPOTS.md`. Adds npcPoints, Eris spots, the full LootPoint list, and the BonusRewardSpawnPoints group.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2 Catalog pickup spots     | done  | 3c292f606: lootPoints (replaces shopPoints), rewardPoint, freeSpotPool (nearest 12 per anchor), npcPoints, erisPoint. Stacking, spacing and stand-ins are step 3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 3 Engine placement query   | done  | 74f80aa4a + review fixes 92e1e723e. Untested: Preboss entry flush, live challenge switch (no fixtures).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 4 Moment strip             | done  | 3a2bdae5b: Timeline icons, gold selection, shared row order (timelineSequence), slider named "Moment".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 5 Live map                 | done  | Map draws the engine's per-moment product: things, locks, Melinoë and the entry; legend above, strip below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 6 Follow-up verb inventory | done  | 9 verbs leave a row open (see below); owner to confirm.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 7 Settle at a position     | done  | Engine only, reviewed per slice; contract below. Step 8 consumes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 8 One verb menu (Timeline) | done  | Live row, `+` and row verbs share one contextual picker on the position query (8b): results as further steps, staged trait/Pom/Anvil/Path dialogs, Nemesis event in the picker; Sea Star toggle and Artificer launchers retired.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 9 Map hotspots             | done  | Things, ways out and wheel offers open their Timeline editors on their marks; shared batch and wheel rules head each member's popover.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 10 Moment controls         | done  | The moment's Timeline choices, encounter and automatic alike, mirrored beside the caption as compact lines; customization stays in Overview.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Overview map, Melinoë      | done  | 7f8824d01, 380f067b5 (Overview facts only); 493a07966 (Melinoë always drawn).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 17 Follow-ups as steps     | done  | Seven follow-ups and Sea Star/Artificer unsettled are picker steps (`after` and `opens` gone). Travel Deal's restock chains after a purchase's own result; a door is one flow (room, reward, a step per Fields cage). Moment copies stay until 20's trail marks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 18 Enemy marks             | done  | 96f86141b, 9cd8f2868, 65c66bb4d + review fixes; enemy-marks-2: Aetos on the mark, Zagreus and Anomaly icons, no letter fallback, no Assumed key or styling, Timeline map draws only entry, exits, wheel, side doors, Chaos and the room's things. No Foes legend entry (owner).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 19 Auto-forward            | done  | 85afc3a50, e1eef50ac: map and Timeline verb edits reselect by moment key; a frontier edit moves on only when the next is new, landing on its own row when only new moments lead there (a collect that reaches an encounter lands on the collect), else one moment; a repair stays; a vanished moment falls back to the nearest earlier one. Moment controls do not forward.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 20 Smaller pieces          | done  | 1516594df made-by link (spawns, Sea Star, Travel Deal item, Echo gold, rushed and later Hermes deliveries); 7cc0f6689 mark to Overview, later removed (the owner found it not useful; marks offer only their verbs and Remove); c01c26d8f trail marks, one per spot (removed 2026-11-22, owner: clutter, nothing actionable); 2dd2d9e7a Remove on a placed or trail mark; 2f713e09b moment controls keep encounter, effects, Judgment/Figurine and pickup outcomes; a door reopens its unlock at its moment. Travel Deal's restock stays under the map: no mark reopens it (the restocked item covers the bought slot).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 21 Multi-stage form rule   | done  | 9bcf1d609 a frontier edit lands on its own new row past the new events it reaches (owner add-on to 19). 0aa064793 + 189d2e3bb + d00f1c2c5 made-by is the created pickup's own chip (hint "Made by …", reopens an Artificer result, Sea Star copy or Echo gold at its creator's step, else focuses the creator's row). bed956890 + 2520b80e8 a door's flow moves to the field each step fills, inline inside the doors and door-mark popovers. 6328848f8 map marks spell out the decision as a sentence with blanks. 6cb619c46 Travel Deal's restock is its own decision in every shop (owner option A): purchases end at their own result, the Restock line sets it, the restocked slot's mark offers Restock, the copy under the map is gone; settlement still draws it, so it shows its drawn item. 580019b0e popup-last invariant over every golden plan. 60a064a8f a Timeline row's picker opens each stage under the field it fills (a Transform's or Mystery Box's result chip, a Twist's result, a switch's outcome, a reroll's slots); a8ac72136 drew a new decision's stages as a strip of blanks after the trigger; the owner rejected two styles, so bb5f0f988 draws the row being filled as its settled self, pending: a staged stage (Mystery Box behind its offer, reroll press, Well/Pool slots, Phial target, Twist, switch outcome, unlock fight, Nemesis talk) is read on the staged edit with the same row component, a new row where it will be inserted; a stage the picker holds (Transform's result, Mystery Box's god, a press's reward, Nemesis's event, answer and boon) is its own control in its own empty look, filled as picked. Each list opens under its real control. A stage is a thing, not a filter: a Transform's reward then god, and a press's reward type then god, narrow one result inside one picker that stays at its chip; the row and the map's sentence show one blank ("Transform → Reward: ▢") until it is chosen. The Nemesis row and its picker read in game order, her answer last: "Nemesis sells ▢ → Accepted", "Nemesis takes ▢ to give Triple Gold → Declined", a contest "Hit Nemesis → Succeeded: ▢" or "→ Failed: Consolation" (the engine's drop; its item asked only on success); the answer is no longer mirrored under the map. Asked outcomes (owner rule 2026-11-20, schema 104.5): her answer, her contest's result, the bet, an Anomaly's capture and a pressed switch's outcome are stored null until answered, each an empty face with its finding; the inferred empty answer is gone, so picking her item never shows Declined, and a fresh contest reads "Hit Nemesis → Result" with no item and no Consolation. An unchosen event reads "Event" placed or pending. Pending UI only; Escape drops it. |
| 11–16 Interaction cleanup  | done  | 11 9f1a2d671, 12 7b6b2edda, 13 7565bdb5b + 205b0633d (settlement replaces the Gold Gold Gold copy when its source changes; repair picker gone), 14 5eeec3364, 15 f0318ead5, 16 02679dd48.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 22 Moment control list     | done  | 4f9f7e917 one builder (`momentControls`) for a row's results, encounter choices, Boss draws and timed growths; the Timeline and the map render it through one `MomentControlView`; `roomActionInlineEditors`, both effect lookups, the React Judgment/Figurine join and the boundary/encounter render-prop plumbing deleted. 54e9aeeff adds wheel pick (the Timeline's Select wheel row wraps the same control), Nemesis's answer and the switch outcome, and the moment's verb and face.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 23 Control presentations   | done  | 2d959570d `presentation` (row, mark, chip) on every moment control; `TimelineRowCompactContext` replaced by a `compact` row prop; chip forms for trait offer, Judgment/Figurine and effect targets; Pom/Anvil/Path reuse `ChipLauncher`. Copies never host dialogs (`useControlCopy`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 24 Moment rail             | done  | 93eb363bf `RoomMomentRail` replaces the strip and the under-map controls: scrolling track (drag, wheel, keys), faces from `liveThingIcon` with Unlock/Use badges, narrow undecided events, every control of the moment as a chip under its tick (no overflow; owner: fixtures hold at most 2), a chip click selects its moment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 25 Rail screenshots        | done  | Gallery captures for owner review (session scratchpad `rail-real/`): Fields, Ship wheel and combat, Embryo, Judgment, a long room scrolled (800px), a chip opening its picker, Judgment chip opening its editor, two chips under one tick (Judgment + Figurine; Talk to Icarus + Steady Growth).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Step 7 engine contract (2026-11-16)

What the Timeline (step 8) and the map (step 9) consume. The design decisions
are the owner's Gate A approvals; the engine owns every product named here.

- **One entry point.** `liveVerbsAtPositionForProjectEvaluationAssembly` takes
  a position: a gap (where a new action goes) or a placed row (whose verb is
  replaced in place). It is read when a verb menu opens, never per rebuild;
  only the asked position is settled with its results. A row position returns
  only that row's item: its own verb standing, with its results marked
  `current`, and each other way of taking it. A row on a replaced item gives
  the item its place holds now. The rebuilt `LiveRoom` keeps `after` markers
  until step 8 switches over, then drops them.
- **Choice timings.**
  - `before`: the result is chosen in the menu and each value carries the
    whole edit's commands (wheel pick, reroll press target, Sea Star copy,
    Artificer transform reward with the replacement's own verdict and reason;
    unsupported rewards are shown, disabled with that reason; a Mystery Box's
    god, judged as the reward picker judges its hidden source, each god then
    staging its boon offer).
  - `staged`: the result is read where the verb's own edit leaves it. The
    choice names the picker and its `owner` (the address the picker's command
    edits): trait offers, Pom level, Anvil, Path of Stars, fountain rarity (a
    click-time list), a press's result (`rerollPress.result`) and the Nemesis
    event.
  - Step 17 retired `after`: the keepsake, Well/Pool roll, Travel Deal refill,
    Fateful Twist, switch outcome and locked-door fight are `staged` too, at
    the address their picker edits, marked `defaulted` except the asked
    Travel Deal refill.
- **Stage, Save, Cancel.** Stage: `settleProjectEdits({ before: published,
commands: verb.commands })`, never published; a standing row stages nothing
  and reads the published plan. The picker reads its options at `owner` on
  the staged assembly through the same binder a real row uses. Save dispatches
  `[...verb.commands, pickerCommand]` as one edit (one Undo step; the commands
  settle one after another). Cancel drops the stage; nothing was published.
  The popup closes if the published plan changes underneath.
- **Staged findings.** `findingsAddedSince(published, staged)` is what the
  popup shows beside its value; it never disables Save.
- **Replace.** A standing row's alternatives come from the row position, in
  place, through the item's own commands (disposition, Sea Star result,
  replacement reward, reroll reward, Nemesis event); never remove-and-add.
  Step 8 must read a standing row's replace through the row position and
  retire the old conversion and outcome launchers as entry points, not keep
  them as a second path.
- **Rules settled on the way.** A Sea Star copy stays authored while its
  source converts (only its row goes); an Artificer replacement goes with the
  conversion. A gap at the frontier of a room stopped on a block no live item
  answers offers nothing. The live row offers only what can be done at that
  point, with no exception (owner, 2026-11-21): a placed row whose order
  assessment fails at its own gap offers no standing verb there. A placed row
  waiting only on a required action not placed yet is not reached: the walk
  stops before it, the row waits under Not reached yet, and the live row in the
  gap before it offers that action alone, carrying the row's finding.
- **Cost.** The whole Collect path (position query, stage, trait offer read
  through the application's binder) is the snapshot metric
  `underworld.stagedTraitOfferMs`.

## Step 6 findings (2026-11-15)

Most verbs already settle on click. A verb's command list is applied as one
edit, and stock, Travel Deal refills, Fateful Twist, wheel picks, Sea Star
eligibility and challenge-switch claims are filled or defaulted in that same
edit. Nine results are chosen only after their row exists.

Easy: the options are a function of the gap's state, and the engine reads that
state already:

- **Sea Star duplicate.** Already assessed before the add; it needs only a
  command in the list.
- **Artificer transform.** The pure part of its replacement offer, exposed
  before the add (about 1 query).
- **Nemesis random event.** Its assessment, exposed before the add (about 1
  query). The existing command already sets family, response and reward
  together.
- **Reroll result** (door, cage or wheel press). The command already accepts a
  result; it needs the options at the append point (about 1 query).

Hard: the options need the new row's own settled context:

- **Trait offers** (boons, hammers, Chaos, Echo, Gorgon's Athena and others).
- **Pom level resolution.**
- **Anvil of Fates.**
- **Path of Stars activation.**
- **Fountain rarity.**

Rebuilding these contexts before the add would duplicate settlement, which
would be a shadow model. The honest route is an engine trial: place the row
with the authoring session's existing probe, read the candidate at the new row,
then restore. That is exact by construction, but it costs one settle plus one
evaluation each time a verb is opened, so it runs on demand, never per gap.

Sizing:

- 0–3 command handlers change;
- about 4 new queries (three easy ones plus one trial entry point);
- an options product on the live verb;
- the planner's live-verb plumbing.

Risks:

- the options offered before the add must equal what the committed row
  offers, including what the edit's own settlement changes;
- chronology effects of placing a row (stranded rows, delivery timing) must be
  judged under the commit's readiness rules;
- independent review required.

Policy: reroll results and trait offers are "asked" rewards. Settling on click
keeps them asked, because the user picks the result in the click itself. The
engine offers options but never fills a default.

## Evidence

Kept outside the repo, in `~/run-planner-investigations/map-editor/`:

- `INTERACTIVE_MAP_INVESTIGATION.md`: how the game places each pickup kind,
  how the free-spot pool works, the per-moment data the engine publishes, the
  data gaps, and capture coverage.
- `NPC_SPAWN_SPOTS.md`: the NPC placement rule for each class, with object
  ids.
- `MAP_POINTS_DATA_SPEC.md`: the existing point data.
- `FUTURE-AND-FOLLOWUPS.md`: three open map follow-ups:
  - linked entry points are not modelled;
  - Chaos gate and Contract door exits have no recorded direction;
  - one Ephyra entry key does not match its door name.
