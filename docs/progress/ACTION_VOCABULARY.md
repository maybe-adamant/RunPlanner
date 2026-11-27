# Action Vocabulary and Room Guide

## Objective

Every room action, and every Hub action, is published by the engine as a
**verb** plus a **subject**, with any extra detail in separate **qualifier**
fields. The planner Timeline and the in-game room guide both render from that
one product. The guide then matches the planner in text today, and later
switches from text to icons by mapping each subject to its icon.

## Settled (owner, 2026-11-27)

- **Verbs.** A closed set owned by the engine: collect, buy, rush, sell,
  talkTo, use, unlock, reroll, choose, goldify and transform.
  - `transform` is used only for the Artificer.
  - `goldify` is the game's own term for the Time Piece.
  - Open: whether `clear` stays (see Open below).
- **Subjects.** Stable typed keys, never display text: reward, shop item,
  trait, NPC, encounter, object, door, cage, wheel offer. Each has an icon
  source in the planner already.
- **Qualifiers.** Slot, roll, switch outcome, conversion, origin, place, Trial
  side, Phial trait, keepsake, and a reroll's result.
- **Per action:**
  - **Artificer** is two rows: "Transform Ashes → Health", then "Collect
    Health".
  - **Anvil of Fates** is an item: `buy` in a shop, `collect` on the floor.
  - **Cage** reads "Unlock" plus the reward's name.
  - **Trial side** is kept as a qualifier.
  - **Pedestal** uses the normal `collect`.
  - **Reroll** names the reward the player sees before rerolling: "Reroll
    Zeus", "Reroll Max Health".
  - **"Resolve"** is dropped.
  - **Switch outcome** is shown on both surfaces.
  - **Eris and Athena** appear in the guide.
- **Short names** for the guide's 24-character budget come from the catalog.
  The Lua name tables go.
- **Hub actions** share the vocabulary.
- **Every row has a verb.** This includes rows the Timeline presents
  differently today. The planner keeps its current presentation where it
  chooses to.
- **The guide shows only movable actions,** never automatic events. A divider
  line separates the room title from the steps.
- **A guide row clears once the game state shows its action done.** That
  includes the boss reward, cage unlocks, rerolls, door unlocks, switches and
  Eris.

## Open

1. **Doors and wheels:** one shared verb for choosing between them, `choose`
   or `pick`.
2. **Encounters:** "Talk to" for every encounter row, or `clear` for fights
   and `talkTo` for NPC contacts, as the Timeline does today.
3. **How the catalog's short names reach the game module:** carried in the
   plan wire beside each key, or a name table generated from the catalog at
   build time.

## Work

1. **Inventory.** Per-kind verb, subject and qualifiers, confirmed against
   this list.
2. **Catalog.** Short names for rewards, required drops, traits, keepsakes,
   NPCs and objects.
3. **Engine.** The verb, subject and qualifier product for every room and Hub
   action, read by the planner queries and by the plan-wire guide rows. It
   publishes what the guide guesses today:
   - the NPC versus fight split;
   - the switch kind;
   - the door and cage index;
   - the wheel pick;
   - the shop item, option and Boosted quality;
   - the item's origin and its conversion.
4. **Plan wire.** Guide rows carry the verb, subject and qualifiers. This is a
   minor `schemaRevision` bump. Fixtures change.
5. **Review.** An independent review of steps 2 to 4.
6. **Planner.** The Timeline reads the engine's verb and subject, and its own
   verb choice is deleted.
7. **Game module.**
   - The decoder and renderer use the verb text and catalog short names.
   - A divider sits under the title.
   - Rows clear on outcome state.
   - The Lua name tables are deleted.
8. **Docs.** Revise the owning paragraphs.

Icons are a later project: a ModpackLib icon column, then a mapping from
subject to icon.

## Tracker

| Step        | State | Notes |
| ----------- | ----- | ----- |
| 1 Inventory |       |       |
| 2 Catalog   |       |       |
| 3 Engine    |       |       |
| 4 Plan wire |       |       |
| 5 Review    |       |       |
| 6 Planner   |       |       |
| 7 Game      |       |       |
| 8 Docs      |       |       |
