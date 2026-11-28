# Contributing to the Run Planner game module

This is the contributor guide for the Hades II mod in `game-module/`. The
player-facing introduction is [README.md](README.md); the repository-wide guide
is the root [CONTRIBUTING.md](../CONTRIBUTING.md).

## What it does

The planner owns authoring, simulation and validation. This module consumes
its published execution plans; it is not a second planner or simulator. At
each new run it decodes the active plan slot strictly, freezes it, steers the
native game through the plan's choices and checks the run against the plan's
published state, stopping at the first mismatch while native gameplay
continues. It also presents that status: the **Run Planner** window, drawn as
ModpackLib's standalone fallback window, the optional
[room guide](../docs/design/EXECUTION_PROTOCOL.md#room-guide) and choice
highlights, and the victory-screen row. Ownership rules for this lane live in
the repository's [`AGENTS.md`](../AGENTS.md), and the contract with the planner
in the [Execution Protocol](../docs/design/EXECUTION_PROTOCOL.md) and its
sibling documents.

## Layout

- `src/` — the active Hades II module. `src/main.lua` creates the ModpackLib
  module and `src/mods/runtime/composition.lua` composes the runtime.
- `tests/` — Lua unit and integration tests; `tests/probes/` holds opt-in
  probes against the game's own scripts.

Within `src/mods/`, code is grouped by runtime responsibility: host and
protocol integration, route navigation, room behavior, timeline interactions,
and modeled traits or keepsakes. `src/mods/presentation/` holds everything that
only draws or formats: the status window, slot overview reader, room guide,
victory summary and planned-choice markers.

`src/main.lua` wires each presentation surface through `presentationSurface`,
which logs and skips a surface that fails to load or attach, and passes the
session, inbox and route inspection views it reads, each surface's option
reader and, for the status window, the active-slot and settings writes and the
inbox load capability. Surfaces
register hooks and overlay callbacks through
`src/mods/host/presentation_hooks.lua`, which runs native base with its
original arguments, returns base's results unchanged except the allowlisted
map sub-icon decoration, and contains a presentation failure, logging it once,
so it does not reach the native chain or execution. Execution notifies the
planned-choice markers through the instance it is given.

The status window's only player actions are its slot picker, which writes
`active-slot.json`, its option checkboxes, each of which writes one option of
`settings.json`, and **Load**, which decodes the shown slot. Otherwise it
never decodes a plan: it describes slots from the
[slot overview](../docs/design/PLAN_SLOTS_AND_PUBLICATION.md#slot-overview),
which it reads with the active slot when it opens, on **Load** and after its
own write. It uses ModpackLib's module frame: the status header sits above one
tab bar of the module's tabs and Lib's **Advanced** tab. **Plan** picks the
next run's slot and describes it. **Current Run** shows the frozen session's
room progress, counted from a Practice start's room, and words its first
mismatch from the record's checkpoint and expected and observed values; an
unrecognized record is shown only as readable fields. **Guide** explains the
room guide's marks, door words and verb colours, each colour taken from the
format the guide draws it with. **Diagnostics** is always
listed but shows its contents only in the module's Debug Mode: the raw slot
status, identities and records. The window draws ASCII only, because its ImGui
font has no other glyphs: names from the overview, the plan or the game are
shown with accented Latin letters folded to their base letters and common
punctuation folded to ASCII. It reports existing execution status without
adding conformance checks or revalidating player state while rendering.

The tests read the planner's execution fixtures in place from
`packages/planner-engine/test/execution-plan/fixtures/`; there is no
module-local copy.

`manifest.template.json` is the source of the package manifest; the release
build adds `version_number`. `src/execution-compatibility.json` names the plan
header the module admits: the format, catalog and the planner's authored schema
pair. It and the decoder's constants must change together with the planner's
`PROJECT_DOCUMENT_SCHEMA_VERSION` and `PROJECT_DOCUMENT_SCHEMA_REVISION`; the
fixture decode tests and the compatibility test hold them aligned. A
module-only change keeps the pair, so sent plans stay valid.

## ModpackLib

The module is built on `adamant-ModpackLib`. The required version is the
`adamant-ModpackLib` dependency in `manifest.template.json`, the module's only
declared dependency; raise it only when the module needs a newer API or
dependency declaration. The module also calls Hell2Modding, the
`SGG_Modding-ENVY` shim, ModUtil and ReLoad directly, which ModpackLib's
release declares, so a new direct use of a package ModpackLib does not declare
needs a ModpackLib release first. ModpackLib's source is the
`external/adamant-ModpackLib` submodule, pinned to a release tag and bumped with
each ModpackLib release. It is reference only: nothing builds against it, and
lint, format and tests skip `external/`. Before changing ModpackLib-facing code
(the window, overlays, the victory summary, configuration), read its `API.md`
and `CHANGELOG.md`.

Room guide rows are ModpackLib segment rows: the row's text, then one icon
segment per icon, each an inline `{!Icons.RP_<name>}` token with its mark as
the segment's suffix, then a blank right margin. The game draws an inline icon
at its texture's frame size times the text box's `TextSymbolScale`, read only
when the box is created, so each icon segment carries its own scale, and its
width is the icon's scaled visible width plus room for its mark; Lib recreates
a segment's box when its scale changes.

## Room guide art

The plan names each guide subject by its in-game identity; the module owns
the art. `src/mods/presentation/guide_icons/art.lua` is hand-authored: the GUI
package texture each identity draws, by family, `false` for one shown by its
name, and the mark after a variant sharing its base item's art. When the guide
attaches, the module names every texture on the game's `Icons` table as
`RP_<last path segment>`, so one segment names one texture.

`src/mods/presentation/guide_icons/sizes.lua` is generated: each texture's
visible box and the frame padding left and right of it, in the pixels the game
draws (its original size, also where the atlas stores it reduced). Regenerate
it after editing the art map, from the repository root, against an unpacked
1080p GUI package (its `textures/` folder, each texture's image beside a JSON
sidecar holding its atlas entry):

```sh
npm run game-module:guide-icon-sizes -- /path/to/Packages/1080p/GUI [--threshold 160]
```

`tools/measure-guide-icons.mjs` boxes the pixels above the alpha threshold,
the solid art, so faint glows do not widen an icon's gap to its text. It
boxes the keepsake portraits, which fill their frame, as silhouette art, and
keeps the current entry of a texture the unpack lacks, marked with the
threshold it was measured at. It needs Lua and
ImageMagick. The suite checks that every fixture guide subject has art or is
listed without it, and that every art texture has a size.

## Checks

From the repository root, run the Lua suite and Luacheck together:

```sh
npm run test:game-module
```

This parses every Lua file under `src/` and `tests/` with `luac -p`, then runs
`lua tests/all.lua` and `luacheck src` from `game-module/`. It requires Lua 5.2
with LuaUnit and Luacheck installed from LuaRocks.

The probes under `tests/probes/` are not part of the suite. Each one's header
says how to run it from `game-module/` against the game's `Scripts` folder,
given as `HADES2_SCRIPTS_PATH` or as an argument:

```sh
HADES2_SCRIPTS_PATH=/path/to/Scripts lua tests/probes/test_generated_encounter_native.lua
lua tests/probes/test_inventory_native.lua /path/to/Scripts
```
