# Phantom Hermes Shrine

## Objective

The game rolls a Hermes Shrine store when Melinoë enters an eligible room. The
Shrine object spawns only on a free challenge-switch anchor. When no anchor is
free, the store still exists, invisible. Its stock blocks the room's exit
rewards through `RequiredNotInStore`: a Hermes boon, and Selene's Spell or
Path of Stars. The engine should model this store in the game's own shape.

## Settled (owner, 2026-11-26)

- **Same data, game order.** The existing Shrine presence and stock stay as
  they are. The anchor choice gains one option, **None**. None is selectable
  only when no anchor is free: either the room has no anchors, or the Well,
  Pool and switches hold all of them. In a room with no anchors, None is the
  only option. The anchor stays required in the authored plan and on the plan
  wire.
- **A None Shrine is a store without the object.** It holds no anchor, does
  not count toward Shrine spacing, and can't be interacted with, bought from,
  delivered from or refilled. Its stock blocks the room's exit rewards like
  any Shrine stock.
- **The stock cannot hold a Hammer.** The Hammer group in StoreData.lua is
  commented out, so only slots 2 and 3 matter.
- **Plan-wire revision.** The anchor field now accepts None. Older game
  modules can't read it, so this is a minor `schemaRevision` bump, announced in
  the commit. No saved plan becomes invalid.
- **Out of scope.**
  - The Stygian Well: a store without its object blocks nothing.
  - Q_MiniBoss01, Q_PostBoss01 and Q_Story01: unreachable in the planner or
    unimplemented in the game.

## Work

1. **Catalog.** Declare the Shrine roll (`surfaceShop`) on the 17 eligible
   rooms that have no anchor:
   - O_Intro, O_Story01, O_Boss01, O_Boss02;
   - P_Intro, P_Story01, P_MiniBoss01, P_MiniBoss02, P_PreBoss01, P_Boss01;
   - Q_Intro, Q_MiniBoss02 to 05, Q_PreBoss01, Q_Boss01, Q_Boss02.

   Chances come from the resolved RoomData inheritance. Shop rooms (O_Shop01,
   P_Shop01) are left out: the shop's own store overwrites the Shrine roll
   (StoreLogic.lua:443-451). N_Shop01 is unreachable.

2. **Engine.**
   - Placement and presence accept a Shrine with anchor None, only when no
     anchor is free.
   - Anchor allocation skips a None Shrine.
   - Spacing counts only anchored Shrines.
   - Interaction, purchase, delivery and Travel Deal refill refuse a None
     Shrine or skip it.
   - The inventory is assessed and blocks exit rewards.
   - Findings are adjusted to match.
3. **Plan wire.** The anchor accepts None, with the revision bump, in the
   engine codec, assembly and fixtures.
4. **Review.** An independent review of steps 1 to 3.
5. **Game module.** The Lua decoder accepts None. A None Shrine skips the
   object and keeps the steered stock.
6. **Run import.** A recorded Shrine stock whose object did not spawn becomes a
   None Shrine. The store's kind comes from its stock, not the roll flags.
7. **Planner.** The anchor picker offers None, marked hidden in game, with no
   map mark.
8. **Docs.** Revise the owning design and audit paragraphs.

## Tracker

| Step          | State | Notes                                                                                                                                                              |
| ------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 Catalog     | Done  | 230708c92: 18 rooms (the list above names 18, not 17); N_Sub05 and five anchorless combats already rolled it                                                       |
| 2 Engine      | Done  | Anchor `none` on the Shrine; a switch spawns after the Shrine, so only the Well and Pool can fill its anchors (no real room hosts both)                            |
| 3 Plan wire   | Done  | 104.6; game-module header and decoder still at 104.5 until step 5 (engine compatibility test red until then)                                                       |
| 4 Review      | Done  | 4e88369cf: None refused where an anchor is free; a None Shrine holds no anchor for the switch (positions and entry check); refill refused without the object       |
| 5 Game module | Done  | 104.6 admitted; None draws no anchor and expects no object, the store roll and stock steering are unchanged; fixture `surface-shrine-none`                         |
| 6 Run import  | Done  | Hosted Shrine stock imports whatever `spawned` says, the engine standing it on None; Well and Shrine kinds read from stock (recorder still reads the chance flags) |
| 7 Planner     |       |                                                                                                                                                                    |
| 8 Docs        |       |                                                                                                                                                                    |
