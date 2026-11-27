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
  - No `clear`: every encounter a player interacts with has an NPC (Artemis,
    Athena, Icarus, Nemesis and the Story NPCs), so it is "Talk to" + the NPC.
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

## Settled later (2026-11-27)

- The catalog's short names travel in the plan wire next to each subject key.
- One verb, `choose`, covers choosing a door and choosing a wheel.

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

## Inventory (step 1, for owner confirmation)

Guide text is the short form. The planner keeps its own presentation, but it
reads the same verb and subject.

| Action                                                             | Verb               | Subject                                                      | Qualifiers                         | Guide reads                |
| ------------------------------------------------------------------ | ------------------ | ------------------------------------------------------------ | ---------------------------------- | -------------------------- |
| Room reward (incoming)                                             | `collect`          | reward                                                       |                                    | Collect Pom                |
| Trial reward                                                       | `collect`          | reward (the god)                                             | Trial side: chosen or spurned      | Collect Zeus               |
| Mystery Box                                                        | `collect`          | reward (Mystery Box)                                         | hidden god                         | Collect Mystery Box        |
| Boosted boon                                                       | `collect`          | reward (the god)                                             | quality: boosted                   | Collect Zeus               |
| Boss reward (required drop)                                        | `collect`          | reward (the drop)                                            |                                    | Collect Cinder             |
| Fields cage                                                        | `unlock`           | reward                                                       | place: cage N                      | Unlock Boon                |
| Fields cage or optional reward                                     | `collect`          | reward                                                       | place: cage or optional N          | Collect Boon               |
| Wheel choice                                                       | `choose`           | reward (the pick)                                            | place: wheel                       | Choose Pom                 |
| Wheel reward                                                       | `collect`          | reward                                                       | place: wheel                       | Collect Pom                |
| Door choice (Leave room)                                           | `choose`           | door                                                         |                                    | Choose Door 2              |
| Shop item                                                          | `buy`              | shop item or reward                                          | slot; quality: boosted             | Buy Zeus                   |
| Well item                                                          | `buy`              | shop item                                                    | slot or roll                       | Buy Nectar                 |
| Travel Deal refill                                                 | `buy`              | shop item or reward                                          | origin: Travel Deal                | Buy Pom                    |
| Shrine purchase                                                    | `buy`              | reward                                                       | slot                               | Buy Hermes                 |
| Shrine rush                                                        | `rush`             | reward                                                       | slot                               | Rush Hermes                |
| Shrine delivery                                                    | `collect`          | reward                                                       | origin: Shrine delivery            | Collect Hermes             |
| Made item (Echo, Sea Star, Nemesis, Eris, Heracles, switch, trait) | `collect`          | reward                                                       | origin: its source                 | Collect Pom                |
| Contract Pedestal                                                  | `collect`          | reward (the item)                                            |                                    | Collect Pom                |
| Anvil of Fates                                                     | `buy` or `collect` | reward (Anvil of Fates)                                      |                                    | Buy Anvil of Fates         |
| Artificer                                                          | `transform`        | reward (the original)                                        | result: the new reward             | Transform Ashes → Health   |
| Artificer result                                                   | `collect`          | reward (the result)                                          |                                    | Collect Health             |
| Time Piece                                                         | `goldify`          | reward                                                       |                                    | Goldify Pom                |
| Pool sale                                                          | `sell`             | trait                                                        | slot; roll                         | Sell Zeus Strike           |
| Well reroll                                                        | `reroll`           | object: Well                                                 | roll                               | Reroll Well                |
| Pool reroll                                                        | `reroll`           | object: Pool                                                 | roll                               | Reroll Pool                |
| Door, cage or wheel-offer reroll                                   | `reroll`           | reward (the one the player sees)                             | place: door, cage or offer; result | Reroll Zeus                |
| Talk to an NPC (Story, Artemis, Athena, Icarus, Nemesis)           | `talkTo`           | npc                                                          |                                    | Talk to Artemis            |
| Gorgon (Athena)                                                    | `talkTo`           | npc: Athena                                                  |                                    | Talk to Athena             |
| Eris                                                               | `talkTo`           | npc: Eris                                                    |                                    | Talk to Eris               |
| Fountain                                                           | `use`              | object: Fountain                                             | Phial trait                        | Use Fountain               |
| Keepsake Rack                                                      | `use`              | object: Keepsake Rack                                        | keepsake                           | Use Keepsake Rack          |
| Challenge switch                                                   | `use`              | object: switch (Unseen Sigil, Infernal Trove, Moon Monument) | outcome                            | Use Unseen Sigil · hitless |
| Door unlock                                                        | `unlock`           | door                                                         |                                    | Unlock Door 2              |
| Hub door visit                                                     | `choose`           | door (Hub slot)                                              |                                    | Choose Door 5              |
| Hub Fountain                                                       | `use`              | object: Fountain                                             | Phial trait                        | Use Fountain               |
| Hub door reroll                                                    | `reroll`           | reward (the one the player sees)                             | place: Hub slot; result            | Reroll Zeus                |

Settled 2026-11-27:

- **The door choice is a guide row,** "Choose Door 2". It replaces the footer's
  next-door line.
- **The wire publishes every qualifier.** The game module alone decides what
  its short line renders, so the guide's wording can change without touching
  the planner-to-module link. For now the module renders no qualifiers.

## Follow-ups from step 7 (owner, 2026-11-27)

- **Hub door names stay as they are.** Combat slots read "Door N"; other
  slots read by their room's name.
- **Door numbers are hidden from the player.** Players see a door's reward, not
  its number. The door-choice row should carry the door's visible reward as a
  named qualifier on the wire now, so that once icons land the guide can
  render "Choose Door N · <icon>".
- **Side room regression.** After a side room returns to its parent and the
  next stop is another of that parent's side rooms, the guide shows no
  door-choice row. It needs one.
- **Rows that never clear.** A "Talk to" row for an NPC other than Eris with no
  transaction, and a Well or Pool reroll row with no transaction, must clear
  on their native outcome.

Done (2026-11-27):

- **Door rewards.** A door choice, a Hub visit and a side door choice carry
  `rewards`: the subjects the door's preview draws (its room reward, a Trial's
  chosen then spurned god, a forced drop, or a Fields door's cages). None where
  the preview shows a Story mark without a reward, an arrow, a Clockwork
  countdown, or nothing in game (hidden doors, Ephyra side doors, Chaos under a
  curse). The guide does not render it yet.
- **Side doors.** A Hub visit's main room publishes one `choose` row per side
  room it enters, in visit order, subject `{ kind: 'door', localSlotKey }`. The
  guide reads it "Choose Side Door N" by the slot's place, in the main room and
  in its restored room; the row clears once the route enters that side room.
- **Rows that never clear.** Well and Pool reroll rows clear on the room's
  `SpentRerolls.WellShop` / `SpentRerolls.SellTraits`. A non-Eris "Talk to" row
  always has a transaction: only a Fig Leaf skip drops one, and no NPC
  encounter can be skipped.

## Tracker

| Step         | State | Notes                                                                                           |
| ------------ | ----- | ----------------------------------------------------------------------------------------------- |
| 1 Inventory  | done  | Table above, confirmed by the owner 2026-11-27                                                  |
| 2 Catalog    | done  | Short labels seeded from Lua; NPCs, room objects, switch kind names                             |
| 3 Engine     | done  | `roomActionPhrasesForProjectEvaluationAssembly`, `hubActionPhrasesForProjectEvaluationAssembly` |
| 4 Plan wire  | done  | Schema 104.7 room rows and `overview.hub.guide`; game-module compatibility red until step 7     |
| 5 Review     | done  | Fixed: boosted collect in a boosted room, one per-kind verb for live rows, verb-subject codec   |
|              |       | table, named qualifiers, short-name budget test, unset reroll press                             |
| 6 Planner    | done  | Timeline and Hub presses read the engine verb; NPC, object, switch, door from the phrase        |
|              |       | subject; Clear/Resolve, planner `encounterNpcKey` and switch-name table gone; queries listed    |
| 7 Game       | done  | Revision 7 decoder; verb + short name rows, ASCII divider, door choice row replaces "Next:"     |
|              |       | footer ("Back to …" kept without a door choice); rows clear on native outcome; name tables gone |
| 7a Follow-up | done  | Door rewards on door choices; side door choice rows; Well and Pool reroll rows clear            |
| 8 Docs       |       |                                                                                                 |
