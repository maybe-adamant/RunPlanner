# Ship Encounter End

## Objective

In the Ship combat room (O, `wheelPhases`), the game's encounter completes only
after its ready-wait (`WaitForNextEncounterReady`, RoomLogic.lua:1369-1372):
every required object (the wheel reward, Icarus, Heracles and his bounty) must
be taken first. End effects (Steady Growth, Transcendent Embryo) fire at that
completion (RoomLogic.lua:1919-1931, 3002). The Timeline's "Encounter ended"
sits at combat-over today, and the growth lines are specially repositioned
after the last required row.

Owner decision (2026-11-21): "Encounter ended" moves to the real completion,
and the growth effects hang off it like everywhere else. Combat-over becomes
its own visible event, "Combat ended", in wait phases only; fight gold sits on
it. Talking to Icarus triggers the encounter's end; the end fires its effects.

## Settled

- Scope: every phase of a `wheelPhases` room (Intro, Combat 1, Combat 2;
  `GeneratedO_Intro01`, `GeneratedO`, `HeraclesCombatO`, `IcarusCombatO`).
  Other rooms keep one "Encounter ended" boundary.
- The simulation already runs in the game's order: `encounterCompleted` with
  deferred end effects is combat-over, `readyWait` runs the required rows,
  `encounterEndEffectsApplied` is completion. No settlement change.
- Combat ended is a room event graph point, mapped to `encounterCompleted`.
  Like Combat started, which shows apart from Encounter started only where a
  gate stands between them, it is a visible Timeline boundary only where it
  is a moment of its own: where the encounter waits for the room to be ready
  (`waitReadyBeforeEnd`) between combat and its end. In practice that is every
  Ship phase; elsewhere the fight is over at Encounter ended. Required
  post-combat rows spawn at it; "Encounter ended" is their deadline.
- The live map's combat lasts until Combat ended.
- Fight gold shows on Combat ended.
- No authored-state change expected; no schema revision unless the wire or a
  previously valid plan changes (then a minor bump, announced).

## Open questions

- Heracles Intro talk bound: `afterCombat` may resolve to the room's last
  fight end rather than the Intro's own end (domain.ts ~750-757). Verify in
  step 2.

## Work

1. **Graph point.** Add the combat-over point to the room event graph for
   wait phases; `encounterEnd` becomes the post-wait place there.
2. **Bounds and contacts.** Re-point `afterWheelPhase`, `spawnedAtEnd` (wait
   branch), the Heracles bounty, `afterCombat` for wheel phases, required
   scope (`roomEnd`, `phaseBound`) and order assessment to the new points.
3. **Timeline.** Combat ended boundary at combat-over; Encounter ended after
   the last required post-combat row; delete the growth repositioning
   (`appendAutomaticTimelineEffects` special case,
   `shipPostCombatActionIndexByPhase`).
4. **Stops and live map.** Simplify the deferred Ship special case in the
   progressive cut; the live map's combat `until` and spot use Combat ended.
5. **Spawned loot.** Wheel reward and Icarus spawn at Combat ended;
   end-effect deliveries after Encounter ended.
6. **Planner.** Combat ended's name and icon; fight gold on it; check the
   moment rail and stop projections.
7. **Docs.** ROOM_LIFECYCLE_MODEL.md and O_GAME_RULES.md.
8. **Batch end.** `test:engine`, `test:planner`, `test:equivalence` once;
   independent review; Draft corpus once before push; execution fixture
   regenerated only if it drifts.

## Tracker

| Step                  | State  | Notes                                                                                       |
| --------------------- | ------ | ------------------------------------------------------------------------------------------- |
| 1 Graph point         | done   | 8c872c8d1 (steps 1-5 land as one engine slice; none is consistent alone)                    |
| 2 Bounds and contacts | done   | 8c872c8d1; Heracles Intro has no talk row in O, only his bounty, already on his own phase   |
| 3 Timeline            | done   | 8c872c8d1; growth repositioning deleted                                                     |
| 4 Stops and live map  | done   | 8c872c8d1; deferred special case in the cut deleted                                         |
| 5 Spawned loot        | done   | 8c872c8d1; `afterEncounterReward` moment and the action spawn cause deleted                 |
| 6 Planner             | done   | names, icon and supplements in 8c872c8d1; fight gold and deadline copy in c4ba0d85e         |
| 7 Docs                | done   | docs commit                                                                                 |
| 8 Batch end           | review | engine, planner, equivalence lanes green; equivalence rebaselined (simulation only); review |
