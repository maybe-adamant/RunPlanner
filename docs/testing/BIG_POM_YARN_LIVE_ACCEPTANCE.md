# Big Pom Yarn spend live acceptance

Requires a current planner and an installed game module of the same schema
pair, and a complete-valid plan that buys Yarn of Fate at a Stygian Well and
later takes a Big or Triple Pom of Power (a door reward, a World Shop item or
an Infernal Contract pedestal) while Yarn still has uses, followed by a god
boon screen. Automated coverage is not live verification; the owner confirms
or waives each check.

- [ ] Before taking the Big Pom, note Yarn's remaining uses on the HUD. Pick a
      level on the Big Pom screen. Yarn shows one use fewer once the screen
      closes.
- [ ] Open the next god boon screen. The run stays synchronized: no
      `trait-screen-yarn` or `trait-screen-yarn-spend` mismatch is reported.
