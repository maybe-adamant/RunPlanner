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

## Step 1 findings

Paths are under `apps/planner/src/` unless noted.

- **Loadout and rack already share one screen.** Both open
  `KeepsakeSelectionDialog` (`ui/editor/KeepsakePickers.tsx`) through
  `KeepsakeSelectionLauncher`; a staged rack use opens the same dialog from
  `ui/editor/StagedEditDialog.tsx`. Products: one
  `WorkspaceKeepsakeSelectionInteraction` plus the equip-result interactions.
  The loadout passes all three route-start results
  (`ui/shell/RouteLoadoutControls.tsx`); the rack passes its one result, the
  held keepsake and the Unchanged card. Moments: the loadout is judged at the
  route start, the rack at its Postboss rack use; a drafted keepsake is judged
  at that selection's frontier (`keepsakeKey` query, `draftOutcomeFor`). The
  real difference is the rack Timeline row (`ui/editor/biome/BiomeInspectorControls.tsx`
  `KeepsakeRackTimelineContent`): it adds a separate chip
  `KeepsakeEquipResultPicker`, and the chip form never shows values (the
  `chip ||` cut-off before `TranscendentEmbryoOutcomeFields`). Step 5 is
  therefore mostly deleting that picker and making the result chip reopen the
  dialog.
- **Echo replay does not fit the keepsake screen.** `EchoKeepsakeReplayControl`
  sits in the biome inspector's Details (`ui/editor/biome/BiomeWorkspace.tsx`)
  and has nothing to choose: Gift Gift Gift captured the keepsake, and the
  biome start replays it at Common (engine
  `echo-keepsake-replay.ts`). Only its Hammer and Embryo results are authored.
  Its Embryo result should take the blessing popup (step 4); its Hammer keeps
  its picker.
- **Embryo products before step 2.** Matured
  (`EvaluatedTranscendentEmbryoOutcomeCandidate`): `{ eligibleBlessingKeys,
selectedPossible, emptyNoOp, rarity }`, with no operands or defaults. The
  planner reads operands from the catalog and defaults through
  `transcendentEmbryoBlessingValues`, and lists only eligible keys plus the
  saved one (`projections/structured-workspace/interactions/resolution-interactions.ts`).
  Equip result (`EvaluatedKeepsakeEquipResultCandidate`): every in-run blessing as
  an option `{ value: { blessingKey, blessingValues: defaults },
selectedPossible, findings, transcendentEmbryoSummary: { rarity, operands } }`,
  where operands are the raw declaration's operands. Workspace products:
  `WorkspaceTranscendentEmbryoInteraction` / `WorkspaceTranscendentEmbryoDomain`
  (`contracts/timeline.ts`) and `WorkspaceTranscendentEmbryoEquipResultInteraction` /
  `WorkspaceKeepsakeEquipResultDomain` (`contracts/keepsake.ts`).
- **Rarity reconciliation is editor policy, not a game rule.**
  `reconcileChaosOperandValues` keeps a value that is still legal at the new
  rarity, else it takes the declaration default. The game never carries a value
  across: each grant rolls fresh at its rarity
  (`GetProcessedTraitData`, TraitLogic.lua:152-161). Supporting game facts:
  - Chaos blessing rarity multipliers: TraitData_Chaos.lua:23-49.
  - The Embryo grants through `AddRandomChaosBlessing` at its `BlessingRarity`
    (PowersLogic.lua:4869-4892; TraitData_Keepsake.lua:1916-1947).
  - The transformation reuses that rarity (TraitLogic.lua:2921-2924,
    2933-2943).

  The game-rule part, each rarity's value domain, is already in the engine
  (`chaosOperandsAtRarity`). Reconciliation stays in the planner; the Chaos
  trial dialog still needs it. Step 2 gives operands already resolved at the
  rarity, so the Embryo flows no longer resolve the rarity themselves.

## Tracker

| Step                       | State                 | Notes                                                                                                                                                                                                                                                                                 |
| -------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Inventory                | done                  | Step 1 findings above; Echo replay stays out of the keepsake screen; reconciliation stays in the planner                                                                                                                                                                              |
| 2 Engine                   | done (91cdb9b20; independent review clean) | `TranscendentEmbryoBlessingDomain` (every in-run blessing with `possible`, operands at the rarity, defaults; the judged blessing) is the matured result and the equip result's `blessing`; options' `transcendentEmbryoSummary` removed; one equivalence candidate digest rebaselined |
| 3 Projection               | done                  | One `WorkspaceTranscendentEmbryoBlessingPick` built from the engine domain for the matured outcome (`load`) and the equip result (`blessing`); launchers for every equip result; rack equip result is a moment control; summary/eligible-key building deleted                         |
| 4 Blessing panel and popup | done                  | `TranscendentEmbryoBlessingPanel` (list + values) in one draft popup, opened by the blessing chip in row, mark and rail; Echo replay Embryo uses it; values popover, chip cut-offs and source-icon picker deleted                                                                     |
| 5 Keepsake screen          | done                  | Rack row result chip (`KeepsakeEquipResultLauncher`) reopens the keepsake screen with the result in focus; the separate result picker and its `chip` mode deleted                                                                                                                     |
| 6 Witness                  | done                  | `EmbryoBlessingPresentations.test.tsx`: matured and rack result in row, mark and chip, and Echo, each reach the values                                                                                                                                                                |
| 7 Screenshots              | done                  | Session scratchpad `keepsake/`; the live map has no Embryo mark (map marks host fight choices only), so the map shows it as its rail chip                                                                                                                                             |
