# Room guide icons live acceptance

Requires a current planner, an installed game module of the same schema pair
with a ModpackLib build that has segment rows, Show room guide on, and a
complete-valid plan sent and set to play next. Icon sizes, gaps, the right
margin and the verb colours were tuned in game; these checks cover what that
tuning did not show. The owner confirms or waives each check.

- [ ] Start a run, finish it or abandon it, and start another. In both runs the
      guide's icons draw as art, never as `Icons.RP_...` text.
- [ ] In an Ephyra combat room with side doors, each side door step reads
      `Go` and the door's place in the room (`Go Top Left`, `Go Right`), and
      the place matches the planner's room map.
- [ ] Use a fountain the plan uses: the step reads `Use Fountain` and ticks off.
- [ ] A step whose door shows a Chaos gate, a Contract door, Story or a
      Clockwork countdown draws that preview's art after `Go`.
- [ ] A Shiny Stars pickup shows its icon.
- [ ] The divider and the `Go back` / `Go to Hub` line end at the same right
      edge as the steps.
- [ ] The Guide tab in the game's Run Planner window lists the marks, door
      words and the five verb colour groups in their in-game colours; the i
      beside Show room guide on the planner's Game page opens the same legend
      without changing the option.
