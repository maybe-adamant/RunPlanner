# Door Preview

## Objective

Every door mark (room maps, Hub board) and door chip shows one door preview,
resolved once from game facts, instead of the piecemeal branches added so far
(Clockwork countdown, Hub stand-in, fixed-room chips, hidden-door chip, rail
arrows).

## Settled (owner, 2026-11-24)

- **The game's precedence.** `CreateDoorRewardPreview` in
  RewardPresentation.lua decides a door's preview, in this order:
  1. hidden door or room;
  2. Fields cages;
  3. an override (Clockwork countdown, Shop, ahead arrow);
  4. a door into a PostBoss room shows an arrow (Down for F/G/H, Ahead for
     N/O/P/Q);
  5. the Enshrouded curse;
  6. a no-reward door shows the exit door's arrow (Ships: ahead; Typhon: up),
     else Story;
  7. Shop;
  8. a god;
  9. Devotion's pair;
  10. a reward icon;
  11. the Q foyer's default arrow.
- **Clarity beats fidelity.** Where the game shows nothing (Pre-Hub to Hub,
  PostBoss to the next biome, Chaos gate, Contract, Anomaly exit), the mark
  keeps a labelled room-icon stand-in.
- **Information the game hides stays visible, with a marker.** When the game
  hides a door's reward (hidden door types, Hub return and side doors, the
  Enshrouded curse), the planner still shows the real preview, plus a small
  "hidden in game" marker. Editing fluidity comes first.
- **Badges.** Every preview keeps the destination's room badge. Arrows need it
  most, because the number is the only way to tell Ship and summit rooms
  apart.
- **Which layer owns what:**
  - Static facts live in the catalog: hidden door types, no-reward arrow per
    exit type, PostBoss arrow direction per room, the Q foyer flag.
  - The engine resolves the per-door value from catalog facts and the
    authored plan (for example, the Enshrouded curse held at door open). It
    returns plain data.
  - The planner maps the value to artwork. The marking is presentation only:
    it must not change which rewards are asked or which findings fire.

## Work

1. **Catalog.** Add the preview facts. A game-hidden door is a presentation
   fact, kept separate from any flag that drives reward asking.
2. **Engine.** A door preview value on the door contract: rewards (with cages
   or Devotion pair), countdown, arrow with direction, or stand-in. Each
   carries a `hiddenInGame` mark.
3. **Planner.** `DoorMarkFace`, `DoorChipFace` and the rail draw the value,
   and the old branches are deleted. The hidden-in-game marker is added and
   the arrows are re-keyed by direction.
4. **Docs.** Correct REWARD_GAME_DATA_AUDIT's exit-preview row. Update the
   map door paragraph in STRUCTURED_EDITOR_WORKSPACE.
5. **Review.** An independent review of the catalog and engine slice.
6. **No fallbacks.** Every door goes through the engine's preview: a Preboss's
   door shows its Boss's forced drop, and the next-biome, Hub and hidden return
   doors resolve like any other. Only a door with no room yet or one the catalog
   does not model shows its room without a preview.

7. **Onion (Vow of Forfeit), owner-settled 2026-11-24.**
   - The engine adds an `onion` fact to each door's preview, and to each
     Fields cage and Ship wheel offer. It comes from the existing Forfeit
     peek, which mirrors RewardPresentation.lua:278-296.
   - Everywhere a door shows (map ring, door chip, rail, Hub doors, and doors
     the game hides), the reward stays and gets a small onion sub-icon in the
     game's `SubIcon_Onion` art.
   - The door-reward and wheel-offer pickers mark each option that would be
     taken. A collapsed picker reads as the reward icon with the Onion on its
     corner, whether Forfeit would take the reward or the walk took it.
   - The wheel offer table drops its full-text rewards for icon cells, like
     the doors table.

Dropped on purpose: the Contract sub-icon (the player sets the Contract while
editing that room), the Boss/Miniboss/Preboss sub-icons (the room badge
already shows the room), the Meta store glow, and the Fated List and pin
icons (outside progress).

## Tracker

| Step           | State | Notes                                                                                                                                                                                                                                                          |
| -------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Catalog      | done  | Exit, room, Hub slot and side-door preview facts; map-checked                                                                                                                                                                                                  |
| 2 Engine       | done  | `resolveDoorPreview` + `runStateHidesDoorRewards`; planner passes `door.preview`                                                                                                                                                                               |
| 3 Planner      | done  | One preview drawing for marks, chips and rail; fixed links; hidden marks                                                                                                                                                                                       |
| 4 Docs         | done  | Audit exit-preview rows; workspace map door paragraph and rail line                                                                                                                                                                                            |
| 5 Review       | done  | Independent reviews of the catalog-engine slice and the planner and no-fallback slices                                                                                                                                                                         |
| 6 No fallbacks | done  | Boss drop on Preboss doors; next-biome, Hub and hidden return doors via the engine                                                                                                                                                                             |
| 7 Onion        | done  | Engine `forfeitOnions`/`DoorPreview.onion`/option query; planner carries `onion`; UI: game `SubIcon_Onion` on rings, chips, rail, Hub doors and wheel offers (marked cage on Fields doors), picker options and triggers (Onion corner), wheel table icon cells |
