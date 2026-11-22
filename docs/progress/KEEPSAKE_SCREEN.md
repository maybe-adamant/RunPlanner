# Keepsake Screen and Embryo Blessings

## Objective

A keepsake's equip result and an Embryo blessing's values keep getting
dropped because each editing site wires the pick and its values by hand.
Owner decisions (2026-11-21) bind them by structure.

## Settled

- **Two dedicated screens.**
  - Keepsake selection: the run loadout, the Postboss rack swap (and the Echo
    replay if its flow fits) use the same screen. The keepsake, its equip
    result (Jeweled Pom, Transcendent Embryo, Experimental Hammer) and the
    result's values are chosen together and committed once.
  - The Chaos trial trait offer keeps its blessing and values in its dialog.
- **Elsewhere an Embryo blessing is one popup.** The matured Embryo outcome
  (Timeline line, map mark, rail chip) opens a single popup holding the
  blessing list and the chosen blessing's values, one commit. The same
  blessing-and-values panel is embedded in the keepsake screen.
- **The result is the control.** The blessing chip (or the equip result
  chip) opens the screen or popup; the Embryo icon is a plain "from" icon.
  Reopening from the rack row's result chip lands on the keepsake screen
  with the equip result in focus. No separate result picker on rows.
- **Every presentation opens it.** Row, mark and chip forms use the existing
  launcher, so no form can render a pick without its values. The rack's
  equip result becomes a moment control.
- The rack screen judges choices at the rack moment, taken from the engine;
  the rack dialog's draft-and-check behaviour and the sliders' drag
  stability are kept.
- No one-click blessing pick from a row.
- Not coupled to the landing-room storage of timed outcomes.

## Open questions

- Does the Echo keepsake replay fit the keepsake screen?
- Does the planner's rarity reconciliation of blessing values
  (`chaos-blessing-values.ts`) encode a game rule? If so it moves to the
  engine.

## Work

1. **Inventory.** Loadout keepsake screen, rack dialog, Echo replay, the two
   Embryo flows and their value editors; answer the open questions.
2. **Engine.** One Embryo blessing product for the equip result and the
   matured outcome (options, chosen blessing, its rarity and values,
   defaults); rarity reconciliation moves here if it is a game rule.
3. **Projection.** One blessing-pick product built for both flows; the rack
   equip result as a moment control.
4. **Blessing panel and popup.** One panel (list plus values); the matured
   outcome's popup uses it in every presentation; delete the hand-added
   values popover and chip cut-offs.
5. **Keepsake screen.** The rack swap uses the loadout's screen with the
   panel embedded, judged at the rack moment; the row's result chip reopens
   it; delete the rack row's separate result picker.
6. **Witness.** Every presentation of a pick that carries values reaches
   them.
7. **Screenshots** for owner review: rack swap to each of the three
   keepsakes, matured Embryo from row, mark and rail chip.

## Tracker

| Step | State | Notes |
| ---- | ----- | ----- |
| 1 Inventory | todo | |
| 2 Engine | todo | |
| 3 Projection | todo | |
| 4 Blessing panel and popup | todo | |
| 5 Keepsake screen | todo | |
| 6 Witness | todo | |
| 7 Screenshots | todo | |
