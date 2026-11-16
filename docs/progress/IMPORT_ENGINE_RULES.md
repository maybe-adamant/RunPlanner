# Import on Engine Rules

Status: planned 2026-11-16 and not yet scheduled; it targets `dev` and the next
major release. This is a temporary plan: delete it at delivery, after promoting
its durable result.

## Objective

The run import must not keep a second rule set beside the engine's. Every
question about what the game allows, what exists at a moment, or what a pickup
can become is answered by the engine:

- the live room (`LiveRoom`: pickups, objects, verbs, `leftBehind`, `blocked`);
- the record of what spawns at each moment (spawned loot);
- the candidate queries;
- the catalog.

The importer keeps what is genuinely its own:

- decoding the record and the saves;
- recorded totals (uses, conversion counts, charges, stores);
- the per-room comparison against saves;
- the search over what the record does not say: door order, cage order,
  rerolls, a Ship's store split, Artificer replacements, purchase order.

A run that fails to import should then point at either a record gap or an
engine rule. An importer rule that drifted from the engine should no longer be
a possible cause.

## Why

Every import bug found in runs 1026–1029 that was not an engine bug sat in an
importer-built candidate list or an importer-decided rule:

- Time Piece targets were drawn only from wheel picks, never the Artificer's
  replacement;
- the acquisition role was assumed to be `self`;
- conversions were counted once per kind instead of by count;
- a "use record" rule judged whether a pickup could stay uncollected;
- a `Costume` name test picked out the traits that vanish in combat.

The engine already answers each of these.

## Settled

1. Record interpretation, acceptance and the search over unknowns stay with
   the importer.
2. Legality, existence, chronology, candidate lists and game facts come from
   the engine or the catalog.
3. A gap is filled by publishing from the engine or declaring in the catalog,
   never by a new importer rule.
4. Every slice is vertical: it moves one path onto the engine product, with its
   tests, and deletes the superseded importer path in the same slice.

## Audit summary (2026-11-16, on `dev`)

1. **Conversions (the recurring bug class).**
   - Three paths build their own pickup lists, judge "collected" by use names,
     and order the pickups by hand:
     - Fields (`fields.ts`, `convertFieldsPickups`);
     - Ship wheels (`wheels.ts`, `convertWheelPickups`);
     - room rewards (`dispositions.ts`, `roomRewardAcquisition`).
   - The Fields and room-reward paths still treat a conversion as present or
     absent rather than counting it, and Fields never offers an Artificer
     replacement to a later Time Piece.
   - The engine's live room already lists every live pickup per moment, with
     its goldify and transform verbs and ready commands, and spawned
     replacements in spawn order.
2. **Reroll targets.** `rerolls.ts` (`roomPressTargets`, `hubPressTargets`)
   builds the door, cage and wheel-offer target list itself. The engine
   publishes these as reroll verbs on the live room.
3. **Store arithmetic.** `store-brackets.ts` re-derives store refills and
   off-route entries for the Ship solve. That duplicates the engine's reward
   store model.
4. **Hardcoded game names.** Each of these is declared, or declarable, in the
   catalog:
   - shop profile roles;
   - store screen ids;
   - the Artificer's store (`RunProgress`);
   - Pom givers;
   - the forfeit vow;
   - the Dream prologue room;
   - fountain names;
   - `Secrets` refilling itself;
   - the `FallbackGold` row;
   - the tool-to-resource-family map.

   About 15 sites also re-check "the god this boon comes from" by hand.

5. **Already the right model.** Required-pickup collection goes through the
   live room and `collectRequiredItems`, and conformance reads the catalog's
   `combatRemoval`. Follow these.

The full audit, with file:line for each site, is kept outside the repo in
`~/run-planner-investigations/import-engine-rules/AUDIT.md`. Re-check those
sites before each slice, because `dev` moves.

## Work

1. **Shared helpers and catalog keys.**
   - One engine helper for an offer's god.
   - One resolver for the use name each pickup is counted under.
   - Declare the hardcoded names from audit item 4 in the catalog, and read
     them there.
2. **Ship-wheel conversions through the live room.** For each recorded
   Artificer and Time Piece, in order and by count, take a live pickup with
   the matching verb at the right moment and apply its commands. This
   replaces the pickup list, the collected test, the hand ordering and the
   replacement splice in `wheels.ts`.
3. **Room-reward conversions through the live room** (`dispositions.ts`).
   Delete `roomRewardAcquisition` and the kind-list reduction.
4. **Fields conversions through the live room** (`fields.ts`). Optional
   rewards left in the room come from `leftBehind`. The Artificer's
   replacement becomes a Time Piece target by construction.
5. **Reroll targets from reroll verbs** (`rerolls.ts`), room first, then the
   Hub. This may split into two slices.
6. **Store state from the engine.** A pure engine query gives per-store
   counts, off-route entries and the refill amount. It replaces the
   arithmetic in `store-brackets.ts` and the importer's recomputation.
   - **Goal: recover the Artificer's hidden draw for room rewards.** The
     Artificer draws its replacement from the RunProgress store even when a
     Time Piece then goldifies it, and the next entry save records the store.
   - The importer authors "Artificer into X", with X inferred from the store
     difference, then the Time Piece's goldify. This is the same inference the
     Ship solve already makes.
   - Room rewards and Ships share the one store query.
   - It removes today's honest refusal for that chain, with no model change
     (owner, 2026-11-16).

Engine additions the slices need:

- a documented, tested spawn order for Fields cages and optional rewards on
  the live room;
- the Artificer's store, from the conversion query;
- the store-state query for step 6;
- pickup use names (step 1).

Lanes for every slice:

- `npm run test:run-import` and `npm run test:equivalence`;
- the engine lane when the engine changes;
- a re-import of the raw Record-mode runs as a witness: the capture fixtures,
  plus the owner's raw runs, which are never committed.

Each slice ends with an independent review.

## Tracker

| Step                              | State                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Shared helpers and catalog keys | done, awaiting review | Engine `offerGod`, `pickupUseName`, `opensLevelChoiceScreen`, `isTraitGeneratedPickupSiteKey`; catalog Artificer redraw, untracked store counts, room feature objects, element tools, Dream prologue, Fallback Gold row. Wheels and rushed Shrine pickups now count uses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2 Ship-wheel conversions          | done, awaiting review | Wheel pickups and Artificer replacements read from the live room in spawn order; each conversion applies the pickup's transform or goldify verb where its row stands or the engine places it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 3 Room-reward conversions         | done, awaiting review | Room rewards share the wheels' live-pickup conversion (`convertRoomPickups`), counted and ordered; a used pickup is never converted; a conversion waits for a later spawn while the walk is in the room. A Time Piece on an Artificer replacement the record does not name stays refused: a blank replacement holds no disposition. `convertAcquisition` remains for Fields only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 4 Fields conversions              | done, review fixes in | The live room spawns Fields cages then optional rewards by slot and marks each placed pickup (engine). Fields converts through `convertRoomPickups` once its recorded rewards spawn; it takes required pickups and optional ones whose row is placed, so one the plan leaves in the room explains no use and takes no conversion. `convertAcquisition` is deleted. An Artificer's replacement is required, so a later Time Piece takes it at its canonical placement. Where a cage and an optional reward share a use name, spawn order decides which one a use explains: the record cannot tell them apart. No fixture can carry an Artificer replacement turned to Gold in Fields (skipped research test).                                                                                                                                                                                                                                                                                                                                                                                                         |
| 5 Reroll targets                  | done, awaiting review | Room press targets are the targets the engine's reroll surfaces publish for the reroll verbs the live room offers; Hub targets are the doors the engine's stay leaves open. Both follow the engine's order, read while reached; first draws and press positions are read from the authored plan, which the searches edit through states the walk may not pass. Which owner a press redrew is not saved: owner assignments are tried in that order against the saved stores, else the first owner that accepts. The picked wheel offer is a target, as the engine publishes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 6 Store state from the engine     | done, awaiting review | Engine `countedStoreProfile` (reward kernel: declared type order, refill, off-route types, untracked) and `runStateStores` (a snapshot's remaining counts per store with its profile); the bracket arithmetic, the store comparison, the search fingerprint and the Ship loss report read them, and the importer's fill, order and count helpers are deleted. A room reward's Artificer whose replacement has no use while a Time Piece is recorded waits unapplied (applying it with a blank replacement would stop the walk in the room), so the plan has drawn nothing for it; once the window closes the Artificer solve, with or without presses, takes each RunProgress draw the stores lose as the replacement, converts the room as recorded with it pinned, and keeps the first fit the next entry save accepts (others an assumption). The engine admits the replacement by authoring it. Without a fit the conversions apply as recorded and the Time Piece is refused. F_Combat08 keeps its refusal because no Time Piece is held there; the positive witness is a synthetic Erebus with the Time Piece. |
