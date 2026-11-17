# Resource Spacing

Status: approved 2026-11-17, targeting `dev`. This is a temporary plan: delete it
at delivery, after promoting its durable facts into
docs/audits/room-features/ROOM_FEATURES_GAME_DATA_AUDIT.md.

## Objective

Resource targets obey the game's point-generation rules for the planner's
question. That question is: in which room is each family's element obtained?
The module suppresses incidental points. Only two kinds of rule constrain a
target:

- rules about the target's own room;
- rules between two targets.

## Evidence

Read-only audits are in `~/run-planner-investigations/resource-spacing/`
(CROSS_ROOM_AUDIT.md and IN_ROOM_AUDIT.md). Their findings were checked
against 23 recorded runs:

- **Forced Shovel and Pickaxe** points in boss and pre-boss rooms appear in
  recorded runs, but the planner refuses them.
- **Exorcism depth.** No Exorcism appears below `BiomeDepthCache` 2 (29
  observations, 116 rooms at the forbidden depth).
- **Mature profile.** The profile meets the accumulation branch in every
  biome. No paired gap of 2 appears outside forced or exempt rooms, across 62
  trials.
- **Fishing in Q_Combat12–16.** These rooms are declared to have Fishing, but
  their maps have no `FishingPoint`.

## Settled

1. **Last-run forcing is permissive, with a note.** A boss or pre-boss
   Shovel/Pickaxe force condition reads the last run in the same realm: it
   reached the boss area and gained none of this biome's seed or ore.
   - A target there is legal despite spacing, and the two families may share
     the room.
   - The engine publishes the condition with the placement.
   - The planner shows a "!" note at the end of the element's Overview row,
     like the Death Defiance offer note. It is not a finding.
2. **The familiar branch is decided exactly.** A Hound (Shovel) or Raven
   (Pickaxe) point is forced when that family's point has not been seen this
   biome. A target forced this way carries no note.
3. **The new-profile branch is ignored.** F_Opening01 and N_PreHub01 force a
   point only on lifetime totals a mature profile never meets.
4. **Draft never steers to a conditional placement.**
5. **The tightened rules follow the mature-profile assumption.** They are:
   - Exorcism needs depth 2 or more;
   - paired-family windows use the accumulation branch;
   - Q_Combat12–16 have no Fishing.

   These can invalidate saved placements. They ship together in one minor
   schema revision, with a load step that clears targets that are no longer
   possible.

6. **Low-impact items are recorded, not modeled.** These are the familiar's
   +1 biome cap, the cap read across a biome boundary, and the tool unlocks
   missing from the mature-profile list. Only incidental suppression is
   affected.

## Work

1. **Forced points (catalog and engine).**
   - The catalog declares each room's force conditions.
   - Assessment exempts forced targets from spacing and allows the forced pair.
   - The engine publishes the last-run condition and decides the familiar
     branch exactly.
   - Draft avoids conditional targets.
   - Independent review follows.
2. **The "!" note (planner).** It goes on the Overview element row and is
   projected from the engine's condition.
3. **Tightening (catalog and engine), schemaRevision 103.5.**
   - Exorcism depth.
   - Accumulation-branch paired windows.
   - Q Fishing removal.
   - A load step that clears impossible targets.
   - A mechanical check of declared point families against map objects.
   - Independent review follows.
4. **Closure.**
   - Run the Draft corpus once.
   - Run the full gate once.
   - Promote the facts into the audit.
   - Delete this plan.

## Tracker

| Step                | State       | Notes                                                                                                                                                                                                                                                                                                                                |
| ------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 Forced points     | done        | Engine; reviewed, remediation follow-up landed. Condition on the placement's assessment; Draft skips conditional targets.                                                                                                                                                                                                            |
| 2 "!" note          | done        | Planner: Overview Resources row and route Resources index show the "!" mark with the condition.                                                                                                                                                                                                                                      |
| 3 Tightening, 103.5 | done        | Reviewed; remediation landed. Exorcism depth, paired accumulation windows (2, N 5, H 1), Q_Combat12–16 no Fishing with a map-object check; load step drops only that Q Fishing.                                                                                                                                                      |
| 4 Closure           | not started | Corpus, gate, audit promotion, delete. Promote: a natively forced point with no target in conflict (Hound, no Shovel target, I_PreBoss01) stays `native`; harmless, the module grants no element from a native point. Open: `routeResourceAuthoring` appends later biomes after an incomplete biome history (incomplete plans only). |
