# Room guide live acceptance

Requires a current planner and an installed game module of the same schema
pair, **Show room guide** on, and a complete-valid plan sent and set to play
next. Automated hook coverage is not live verification; the owner confirms or
waives each check.

## Layout and wording

- [ ] A divider line renders under the room name, as wide as the guide's
      lines, and disappears with the guide.
- [ ] Try the box-drawing `─` in place of the ASCII `-` divider character:
      keep it only if the HUD font draws it as one continuous line.
- [ ] Rows read as a verb and a short name and fit their line without `…`:
      for example `Collect Pom`, `Buy Zeus`, `Rush` with a Shrine item,
      `Sell` with a trait, `Talk to Artemis`, `Use Keepsake Rack`,
      `Reroll Well`, `Goldify Pom`, `Transform` then `Collect` at the
      Artificer.

## Rows clear on their outcome

- [ ] A Boss room's required drop row clears once the drop is collected.
- [ ] A Fields cage's `Unlock` row clears once the cage opens.
- [ ] An Oceanus `Unlock Door N` row clears once that door's fight unlocks it.
- [ ] A door, cage or wheel-offer reroll row clears on its press; a Well or
      Pool reroll row clears once the room's reroll is spent.
- [ ] A challenge switch row clears once the switch is used.
- [ ] `Talk to Eris` clears once she is talked to.
- [ ] A Hermes Shrine `Buy` row clears once bought and its `Rush` row once
      rushed.
- [ ] In the Ephyra Hub, `Use Fountain` clears once the fountain is used and a
      board reroll row clears on its press.

## Door choices and footer

- [ ] Every room that chooses a door ends its guide with `Choose Door N`
      naming the planned door; no next-door footer shows.
- [ ] The Ephyra Hub shows one visit's rows at a time, ending with its
      `Choose Door N` for a combat slot or the room's name for any other.
- [ ] An Ephyra main room with planned side rooms shows `Choose Side Door N`
      for each, in visit order. Back in the main room after a side room, the
      guide still shows the side doors not yet entered, including when the
      next stop is another of that room's side rooms; each row clears once its
      side room is entered.
- [ ] A side room or Hub room with no door choice row ends with
      `Back to Hub` or `Back to` its main room; a room with a door choice row
      shows no `Back to` footer.
