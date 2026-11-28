# Room Guide Icons

## Objective

The in-game room guide shows each row's subject as an icon beside its verb
text, drawn with the same game art the planner shows. A door row shows its
first reward's icon.

## Settled (owner, 2026-11-27, from in-game tests)

- **Inline text icons.** An icon is a `{!Icons.X}` token in a HUD text box. It
  is static (an animated HUD obstacle bobs) and sits on the text line. The
  module registers its own names: `Icons.RP_<key> = <texture path>`.
- **Only GUI-package textures.** The GUI package is always loaded. Each icon is
  a texture path in it, never a file the module ships.
- **Size.** An inline icon is drawn at its texture's frame size times the text
  box's `TextSymbolScale`. The scale applies only when the box is created.
  The scale comes from the art's visible height, not its frame:
  `scale = line target / visible height`.
- **One icon per cell.** Each icon is its own icon-only text cell with its own
  scale, so a row can later show several icons from different art families.
  Icon columns fill from the screen edge inward.
- **ModpackLib segment rows** (owner, replacing per-cell args and fixed icon
  columns). A row is an ordered list of text and icon segments, laid out from
  the anchored edge.
  - **Icon segments:** each is its own text box, created with its own scale,
    with an optional suffix for the mark.
  - **Text segment:** the far end may omit its width and is justified against
    its neighbour.
  - **Size:** icons carry a measured visible width beside their height.
  - **Release:** this is a minor ModpackLib release.
- **Art: the planner's own art.** Use the GUI texture the planner icon came
  from, which shows the game's real item art (for example the Max Magick drop,
  not the generic ManaUp text icon). Use a game text token only where the
  planner's art is not drawable from GUI.
  - **Gods:** the planner's spin symbol, `<God>IconSpin` frame 0032.
  - **NPCs:** the keepsake portraits.
  - **Objects:** the Cauldron icons, with their baked badge.
  - **Traits:** included, from the game's trait icons.
  - **Big and Triple variants:** the base item's art.
  - **Fountain:** no icon.
- **Identities on the plan, art in the module** (owner, 2026-11-27, replacing
  "the plan carries every icon").
  - The catalog and plan carry only game identities and semantics: a reward
    type and its god `source`, a required drop, Well item, trait, NPC,
    keepsake, room object or switch kind, a door's `preview` kind, the
    engine's `boosted` quality and the side-door positions. No textures, sizes
    or marks.
  - The module owns a hand-authored art map (identity → GUI texture, `false`
    for none; the variant marks) and a generated size table (each texture's
    visible box and frame padding in drawn pixels), measured by
    `game-module/tools/measure-guide-icons.mjs`. It registers every
    `Icons.RP_<name>` at attach. Calibration is a module-only edit: no plan
    wire, fixture, fingerprint or app change.
- **Right margin.** Every guide row ends with a 20 px blank segment: the game
  drops most of a frame shifted past the screen edge (checked in game), so no
  icon shifts further than the margin and its gap; the few with wider right
  padding (Clockwork countdowns, Story, MoneyDrop) end slightly early.
- **Gap trims.** Art that reads smaller than its measured box gets a per-family
  trim off the gap before it (spin symbols, floor items, boss drops, Well
  items). A mark's width is estimated per character. Tuned in game.
  The divider and footer are one-row lists ending in the same margin, so they
  share the rows' right edge.
- **Solid-art threshold.** The size table boxes pixels above alpha 160/255, a
  script parameter. Against the earlier 64/255 it moves the problem icons by
  at most about 1 px on screen: the art is hard-edged, so the uneven
  text-to-icon gaps do not come from glows.

## Row copy (settled, owner, 2026-11-27)

The guide carries the Timeline's information, not its detail. A row shows the
verb and the icon of what the player acts on. Text carries only what the icon
cannot say, and an outcome appears only when no row of its own carries it.

- **Rule:** `<Verb> [icon of the subject]`. The subject's name goes when it has
  an icon. Cage and place, slot, count, boosted, Trial side, origin, roll and
  drawn results are dropped. The room or the game screen shows them, or the
  player does not choose them.
- **Transform:** `Transform [original]`. Its result is collected on the next
  row.
- **Challenge switch:** the outcome word alone, then the switch icon:
  `Finish`, `Quit`, `Fail` or `Hitless`.
- **Keepsake Rack:** `Equip [keepsake]`. The keepsake is the row's
  information, so this needs a keepsake icon family on the plan.
- **Forfeit Onion:** inside the room, a reward Forfeit replaced is collected or
  goldified as the Red Onion (`Collect [Onion]`, `Goldify [Onion]`); its door
  and wheel rows keep the boon. Checked in game.
- **Goldify:** a row clears when its own pickup is goldified. The plan names the
  pickup; the module records goldified pickups through the game's goldify
  presentation. Checked in game.
- **Fountain:** `Use Fountain`. The Phial trait is an automatic outcome and is
  not shown.
- **Doors (settled):** `Go [identity] [reward icons]`. Doors use the verb
  `go`; a Ship wheel offer keeps `Choose`. Every reward the
  door shows gets its own icon segment, so Fields cages and both Trial gods
  appear as the game shows them.
  - **Identity:** empty outside Ephyra. An Ephyra combat room adds `#N`; a
    miniboss door in any biome adds `!`. The Story room is just
    `Go [Story]`.
  - **Rewardless doors** show the game's door preview art from GUI: Story,
    the post-boss arrows (including a room's default arrow), the Clockwork
    countdown, Chaos gate and Contract.
  - **A door that shows no preview in game publishes no row.** A one-door
    room that shows a reward keeps its row.
  - **Ephyra combat-room side doors** read `Go <place>`. The plan names the
    door's cell of a 3×3 grid on the room's map as `position` (`topLeft` …
    `bottomRight`), declared by the catalog; the module words it (`Top Left`).
    The owner accepted the places from the review sheet.
  - **Door rerolls** read `Reroll [reward]`.
- **Verb styling (owner, 2026-11-28):** verbs are coloured by group, not one
  colour per verb, with module-registered inline text formats in colours of
  the game's `ColorData`.
  - **Item** (Collect, Transform, Goldify) stays white.
  - **Commerce** (Buy, Rush, Sell): LightGold.
  - **Path** (Go, and Choose for Ship wheels): LimeGreen.
  - **Interact** (Talk to, Use, Equip, the switch outcome words, Unlock):
    MediumPurple.
  - **Reroll:** DeepSkyBlue.
- **Header and footer:** the room title line goes, and the divider stays,
  shorter.
  - **Footer, first entry:** a first entry reads like the door that leads
    there. The Hub is `Go to Hub`; a main room is its door row
    (`Go #23 [reward]`); a side room is its side-door row (`Go Top Left`).
  - **Footer, return:** every return reads `Go back`, from a side room to its
    main room and from a main room to the Hub.
- **Verb styling (revised):** the whole text segment takes its group's
  colour, not only the verb word, so `#23`, `!` and labels match it. Icons
  and their marks are separate segments.
- **Wide art** is fitted in a box: `scale = min(56 / height, MAX_WIDTH /
width)`. It is never squeezed.
- **Boon screen rerolls (settled):** one `Reroll [god]` row per planned
  reroll, before that boon's collect row.
- **Fallback (owner, 2026-11-28):** a subject with no icon shows a name. The
  plan carries no display names; the module asks the game's localizer for the
  subject's identity (an NPC under `NPC_<key>_01`, since bare `Echo` is the
  Blitz boon; the Fountain under its game Id `Fountain`) and shows the
  identity key when the game has none. In the fixtures only the Fountain
  relies on it.
- **Variant marks:** a character or two after the icon, for variants that
  share the base icon. `x2` marks a Big variant, which the game draws as two
  copies. `x3` marks Triple. `+` marks Gleaming Stars and a boosted god boon.
  `-` marks Faint Stars and every Small, Tiny or Minor variant. Normal
  variants carry no mark.

## Slices

| #   | Slice                                                                                                                        | Lane                                  | State                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Segment rows (per-cell args b88eea0 superseded, kept as a patch)                                                             | ModpackLib                            | Built on `feat/overlay-segment-rows` (f1cee2f); waits for the in-game check and the owner's release            |
| 2   | Icon declarations per guide subject: texture or token, visible height                                                        | Catalog                               | Done (a696a226c)                                                                                               |
| 3   | Plan wire: subject icon beside its short name; revision bump; fixtures                                                       | Engine                                | Done (aaded0324, 104.8); reviewed                                                                              |
| 4   | Icon cells, registration and scale; ModpackLib dependency raised                                                             | Game module                           | Done (e7fa86f4c); checked in game                                                                              |
| 5   | Brief row copy, marks, door copy, reroll rows, segment rows, go verb, side-door labels, verb colours                         | Catalog, engine, game module          | Done (engine passes reviewed); checked in game                                                                 |
| 6   | In-game tuning of the line target, cell width and gap; acceptance checklist; What's new                                      | Owner + docs                          | Done: tuned in game (gap trims, 20 px margin); open checks in docs/testing/ROOM_GUIDE_ICONS_LIVE_ACCEPTANCE.md |
| 7   | Module-owned art map, marks and generated sizes; plan carries identities (door `preview`); right margin; solid-art threshold | Catalog, engine, game module          | Done; checked in game                                                                                          |
| 8   | Names fold (identity-only subjects, side-door positions), verb colour groups, divider and footer margin                      | Catalog, engine, game module, planner | Done; checked in game                                                                                          |

## Open

- In-game check (owner, 2026-11-27): icons work. A 56 px line target and the
  text-to-icon gap read well. NPC portraits looked large because they fill
  their frame; their declared height is now the measured height / 0.85
  (678564115). That fix awaits an in-game look.

- The exact art for each subject is confirmed with the owner from slice 2's
  table before the catalog lands.
