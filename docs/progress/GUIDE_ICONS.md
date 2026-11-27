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
- **ModpackLib** gains per-cell text args (`{ text, textArgs }`), and recreates
  a cell's text box when its args change. This is a minor release.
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
- **Catalog → plan → module.**
  - The catalog declares, per subject, the icon's texture path (or game
    token) and its visible height.
  - The plan carries everything, as it already does for short names. It has
    one icon table holding each icon the plan uses once (texture or token,
    plus visible height). A guide subject references its icon by key, beside
    its short name. The module keeps no icon or name table of its own. This
    is a minor schema revision.
  - The module registers the names, fills the icon cells and computes the
    scale.

## Slices

| # | Slice | Lane | State |
|---|---|---|---|
| 1 | Per-cell text args | ModpackLib | Built on `feat/cell-text-args` (b88eea0); waits for the in-game check and the owner's release |
| 2 | Icon declarations per guide subject: texture or token, visible height | Catalog | Done (a696a226c) |
| 3 | Plan wire: subject icon beside its short name; revision bump; fixtures | Engine | Done (aaded0324, 104.8); reviewed |
| 4 | Icon cells, registration and scale; ModpackLib dependency raised | Game module | Done (e7fa86f4c); checked in game |
| 5 | Show the row's outcome qualifiers already on the plan (for example the Keepsake Rack's keepsake to switch to), as text or icon cells. Presentation only, no new tracking | Game module | |
| 6 | In-game tuning of the line target, cell width and gap; acceptance checklist; What's new | Owner + docs | |

## Open

- In-game check (owner, 2026-11-27): icons work. A 56 px line target and the
  text-to-icon gap read well. NPC portraits looked large because they fill
  their frame; their declared height is now the measured height / 0.85
  (678564115). That fix awaits an in-game look.

- The verb-vocabulary room guide passed its live check, apart from outcome
  display (owner, 2026-11-27). The qualifiers it needs are already on the
  plan, so slice 5 tunes presentation only. The owner names the rows that need
  it when slice 5 starts.

- The exact art for each subject is confirmed with the owner from slice 2's
  table before the catalog lands.
