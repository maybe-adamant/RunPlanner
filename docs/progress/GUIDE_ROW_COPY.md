# Guide Row Copy: Timeline vs Guide

Review sheet for slice 5 of [GUIDE_ICONS](GUIDE_ICONS.md). `[X]` is an icon.
The "Guide new" column applies the settled rule: the verb plus the icon of
what the player acts on. An outcome is shown only when no row of its own
carries it. A subject without an icon keeps its name.

Fill **Verdict** with good / bad / maybe and a note.

## Pickups

| # | Action | Timeline | Guide now | Guide new | Verdict |
|---|---|---|---|---|---|
| 1 | Collect a reward or drop | `Collect [Pom]` (name on hover) | `Collect Pom [Pom]` | `Collect [Pom]` | |
| 2 | …Big / ×2 / ×3 variant | `Collect [Pom]`, hover "Double Pom" | `Collect Pom x2 [Pom]` | `Collect [Pom]` | |
| 3 | …in a cage / optional / wheel | `Collect [Gold]` + "C2" badge | `Collect Gold [Gold]` | `Collect [Gold]` | |
| 4 | …made pickup (Artificer, Eris, Sea Star, Delivery) | `Collect [Max Health]` + source badge, hover "Created by the Artificer" | `Collect Max Health [Max Health]` | `Collect [Max Health]` | |
| 5 | Collect a god boon | `Collect [Apollo]` | `Collect Apollo [Apollo]` | `Collect [Apollo]` | |
| 6 | …boosted | `Collect [Hera]` + up-arrow badge | `Collect Hera [Hera]` | `Collect [Hera]` | |
| 7 | …Trial, chosen / spurned | `Collect [Ares]` + whole / cracked heart | `Collect Ares [Ares]` | `Collect [Ares]` | |
| 8 | …Mystery Boon | `Collect [Mystery Boon]` + god picker | `Collect Mystery Boon [box]` | `Collect [box]` | |
| 9 | Collect a required drop | `Collect [Cinder]` | `Collect Cinder [Cinder]` | `Collect [Cinder]` | |
| 10 | Unlock a cage | `Unlock [Max Health]` + cage badge | `Unlock Max Health [Max Health]` | `Unlock [Max Health]` | |
| 11 | Choose a wheel offer | `Choose [Pom]` | `Choose Pom [Pom]` | `Choose [Pom]` | |

## Shops and stores

| # | Action | Timeline | Guide now | Guide new | Verdict |
|---|---|---|---|---|---|
| 12 | Buy in a shop | `Buy [Max Health]` + slot badge | `Buy Max Health [Max Health]` | `Buy [Max Health]` | |
| 13 | …Travel Deal | `Buy [Armor]` + deal mark | `Buy Armor [Armor]` | `Buy [Armor]` | |
| 14 | Buy at the Well | `Buy [Spark of Ixion]` + slot badge | `Buy Spark of Ixion [item]` | `Buy [item]` | |
| 15 | …Fateful Twist | `Buy [Twist]` → result chip | `Buy Fateful Twist [Twist]` | `Buy [Twist]` | |
| 16 | Rush at the Hermes Shrine | `Rush [Nectar]` + slot badge | `Rush Nectar [Nectar]` | `Rush [Nectar]` | |
| 17 | Sell at the Pool | `Sell [trait]` with trait name | `Sell Vicious Flourish [trait]` | `Sell [trait]` | |
| 18 | Reroll the Well / Pool | `Reroll [Well]` + die "2" | `Reroll Well [Well]` | `Reroll [Well]` | |

## Rerolls and conversions

| # | Action | Timeline | Guide now | Guide new | Verdict |
|---|---|---|---|---|---|
| 19 | Reroll a door / cage / wheel offer | `Reroll Door 2 → [Pom]` (result picker) | `Reroll Max Magick [Max Magick]` | `Reroll [Max Magick]` | |
| 20 | Reroll a Hub board slot | `Reroll [slot] → [result]` | `Reroll <reward> [reward]` | `Reroll [reward]` | |
| 21 | Transform (Artificer) | `Transform [Ashes]` → `[Health]` chip | `Transform Ashes [Ashes]` | `Transform [Ashes]` | |
| 22 | Goldify (Time Piece) | `Goldify [reward]` | `Goldify <reward> [reward]` | `Goldify [reward]` | |

## People and objects

| # | Action | Timeline | Guide now | Guide new | Verdict |
|---|---|---|---|---|---|
| 23 | Talk to an NPC | `Talk to [Medea]` | `Talk to Medea [Medea]` | `Talk to [Medea]` | |
| 24 | Use a challenge switch | `Use [switch]` + "Use the switch and finish" | `Use Moon Monument [switch]` | `Finish [switch]` (or `Quit` / `Fail` / `Hitless`) | |
| 25 | Use the Keepsake Rack | `Use [rack]` + "Choose Keepsake" picker | `Use Keepsake Rack [rack]` | `Equip [keepsake]` | |
| 26 | Use the Fountain | `Use [fountain]` | `Use Fountain` | `Use Fountain` | |
| 27 | …with a Phial trait | `Use [fountain]` + separate effect row | `Use Fountain` | `Use Fountain` | |

## Doors

| # | Action | Timeline | Guide now | Guide new | Verdict |
|---|---|---|---|---|---|
| 28 | Choose an exit door | "Doors open" chips; `Choose Door 1 [Bones]` | `Choose Door 1 [Bones]` | `Choose Door 1 [Bones]` | |
| 29 | …with 2–3 rewards (Trial, Fields cages) | chip shows every reward | `Choose Door 2 [first]` | `Choose Door 2 [first]` | |
| 30 | …with no rewards (Story, arrow, hidden) | chip with preview mark | `Choose Door 1` | `Choose Door 1` | |
| 31 | Choose a Hub door | chips per visit | `Choose Door 5 [Hermes]` or room name | `Choose Door 5 [Hermes]` or room name | |
| 32 | Choose a side door | `Choose Side Door 2` | `Choose Side Door 2` | `Choose Side Door 2` | |
| 33 | Choose Chaos / Contract | `Choose Chaos` | `Choose Chaos` | `Choose Chaos` | |
| 34 | Unlock a door | `Unlock Door 2` | `Unlock Door 2` | `Unlock Door 2` | |

Rows 8, 17, 18, 20 and 22 do not occur in any test plan; they exist only in
the code that builds the plan's guide rows.

## Ephyra side-door labels (draft 2)

Each label is the door's place in the room as the planner's room map draws
it, on a 3×3 grid: Top Left, Top, Top Right, Left, Center, Right, Bottom
Left, Bottom and Bottom Right. Combat 06, 11 and 12 are always drawn
mirrored, and their positions account for that. No label depends on where
the player stands. Position is x% and y% of the map picture, with y going
down. **Edge** marks a door within about 5% of a cell edge, where the label
could go either way. The game shows no preview on these doors. Rooms 01, 07,
08, 13, 14, 19 and 21 have no side doors.

The guide would read `Choose <label>`. Fill **Label** only to change the
draft.

| Room | Guide today | Leads to | Position | Draft | Edge | Label |
|---|---|---|---|---|---|---|
| Combat 02 | Side Door 1 | Sub 01 | 7, 37 | Left | near Top Left | |
| Combat 02 | Side Door 2 | Sub 03 | 48, 21 | Top | | |
| Combat 03 | Side Door 1 | Sub 04 | 57, 17 | Top | | |
| Combat 04 | Side Door 1 | Sub 02 | 30, 19 | Top Left | near Top | |
| Combat 04 | Side Door 2 | Sub 06 | 59, 10 | Top | | |
| Combat 05 | Side Door 1 | Sub 02 | 38, 9 | Top Left ¹ | | |
| Combat 05 | Side Door 2 | Sub 07 | 55, 2 | Top Right ¹ | | |
| Combat 05 | Side Door 3 | Sub 03 | 89, 48 | Right | | |
| Combat 06 | Side Door 1 | Sub 10 | 44, 5 | Top | | |
| Combat 06 | Side Door 2 | Sub 05 | 14, 32 | Left | near Top Left | |
| Combat 09 | Side Door 1 | Sub 11 | 23, 48 | Left | | |
| Combat 09 | Side Door 2 | Sub 08 | 36, 2 | Top | near Top Left | |
| Combat 09 | Side Door 3 | Sub 14 | 68, 1 | Top Right | near Top | |
| Combat 10 | Side Door 1 | Sub 05 | 36, 3 | Top | near Top Left | |
| Combat 10 | Side Door 2 | Sub 09 | 89, 52 | Right | | |
| Combat 11 | Side Door 1 | Sub 01 | 19, 27 | Top Left | | |
| Combat 12 | Side Door 1 | Sub 09 | 68, 36 | Bottom ² | | |
| Combat 12 | Side Door 2 | Sub 10 | 55, 24 | Middle ² | | |
| Combat 12 | Side Door 3 | Sub 07 | 42, 12 | Top ² | | |
| Combat 15 | Side Door 1 | Sub 03 | 19, 25 | Top Left | | |
| Combat 16 | Side Door 1 | Sub 04 | 16, 47 | Left | | |
| Combat 17 | Side Door 1 | Sub 11 | 26, 12 | Top Left | | |
| Combat 18 | Side Door 1 | Sub 12 | 63, 2 | Top | near Top Right | |
| Combat 20 | Side Door 1 | Sub 06 | 63, 17 | Top | near Top Right | |
| Combat 22 | Side Door 1 | Sub 14 | 26, 23 | Top Left | | |
| Combat 22 | Side Door 2 | Sub 02 | 86, 30 | Top Right | near Right | |
| Combat 23 | Side Door 1 | Sub 12 | 46, 7 | Top | | |
| Combat 23 | Side Door 2 | Sub 13 | 73, 9 | Top Right | near Top | |
| Combat 23 | Side Door 3 | Sub 15 | 76, 46 | Right | | |

¹ Both doors fall in the Top cell, so they are split left and right. The
room has no real corner door. For strict cell wording, they could read
`Top` and `Top Right`.

² The three doors climb one diagonal toward the top left. Their cells would
be Top, Top and Right or Center. Top, Middle and Bottom order them by
height; Bottom means the lowest of the three, not the bottom of the room.
