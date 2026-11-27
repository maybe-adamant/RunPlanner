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
