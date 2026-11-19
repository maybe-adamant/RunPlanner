# Pickup Transformations

Status: owner-approved 2026-11-18, targeting `dev`. This is a temporary plan:
delete it at delivery after promoting the model into
docs/design/REWARD_MODEL.md, docs/design/AUTHORED_PROJECT_MODEL.md and
docs/design/SIMULATION_AND_VALIDATION.md.

Evidence lives in `~/run-planner-investigations/pickup-transformations/`:

- REPORT.md: the game matrix, the engine map and the gaps.
- ACTIVATION_PASS.md: what the doors-open pass does.
- SHOP_TIMING_PROOF.md: entry time vs purchase time for shops.

## Objective

When the game transforms or copies a pickup, the planner should follow one
explicit rule for what the new item carries. Every pickup legality question
should be judged by the walk at the moment the game decides it. Two bugs
came from breaking this:

- **Artificer on a Sea Star copy.** The offer showed it, but the save codec
  refuses it, so opening the verb selector throws.
- **Sea Star copy of a late source.** A copy of an Artificer replacement, or
  of a Buried Treasure drop in a shop, was offered. Then the doors-open pass
  refused it before its source had settled.

## Model

1. **The walk judges at the row.** Pickup legality is judged when the walk
   reaches the row where the game decides it.
   - Sea Star eligibility is judged at the copy's row, from the settled
     source's state just before acquisition. The game rolls Sea Star when the
     source is used, and a copy's row always follows its source's row.
   - Shop Travel Deal and Echo's double shop are judged at each purchase row,
     from the walk's state there, as the Well and Hermes Shrine already do.
     The game checks both in `RemoveStoreItem` at purchase, and keeps no
     entry snapshot.
   - The purchase judges the traits held before it, so a first purchase that
     grants Travel Deal does not restock itself. The game pays before it
     grants the trait.
   - Judging at entry and at purchase agree in every shop room
     (SHOP_TIMING_PROOF.md).
     - Countdown Hermes deliveries never land in a shop: a shop is
       non-combat, so the delivery clock does not advance.
     - The Q_PreBoss01 in-person Hermes flush does land in a shop room. It
       can grant Travel Deal before the first purchase, and judging at the
       purchase handles that correctly.
     - The pedestal, NPCs and Echo cannot grant either trait inside a shop.
     - Only shop purchases set the game's per-room first-purchase flag there.
   - Echo's double shop is not a purchase (owner-confirmed).
     - It creates a pickup copy of the room's first eligible purchase. Spell
       Drop is not eligible.
     - A Travel Deal restock purchase counts as eligible, so it triggers the
       copy when no earlier purchase did. The engine already does this; keep
       it.
   - Required entries publish their repair findings at their own row instead
     of at doors open.
   - The early doors-open activation pass is removed. Its Sea Star check was
     always premature. Its shop entry facts and placeholders exist only
     because the shop judged at entry. The Sea Star eligibility side map is
     removed too.
2. **Each pickup carries one property record.** The record says whether the
   pickup can be Sea Starred, can take Artificer, can be Goldified, was paid
   for, and is required.
   - A new item's record derives from its parent's, by a closed carry table
     per transformation:

     | Transformation               | Object   | Sea Star        | Artificer                | Goldify | Paid    | Required |
     | ---------------------------- | -------- | --------------- | ------------------------ | ------- | ------- | -------- |
     | Sea Star, boon or Pom        | new      | no              | n/a                      | type    | no      | yes      |
     | Sea Star, consumable         | same     | no              | carried                  | carried | carried | carried  |
     | Artificer                    | new      | parent and type | type (none in its store) | type    | no      | yes      |
     | Store spawn, Hermes delivery | new      | no              | type                     | type    | no      | per site |
     | Box unwrap                   | new      | type            | n/a                      | no      | no      | per site |
     | Goldify                      | terminal |                 |                          |         |         |          |

   - One engine function owns the record and the table. The verb offer, the
     command, the save codec and settlement all read it.
   - Facts that depend on the moment stay in the walk's assessments: Sea Star
     equipped, charges, Fated, the Barren card.
   - The record replaces these older checks:
     - the codecs' `allowArtificer` site-kind rule;
     - the owner-kind list in the Sea Star source check;
     - the scattered `blocksSeaStarDuplication` literals;
     - the encounter unduplicable list.
3. **A Sea Star copy may take Artificer,** as the game allows (owner-approved).
   - The copy gets a persisted home for its Artificer replacement.
   - The replacement cannot be Sea Starred.
   - An Artificer replacement can never take Artificer: its redraw store holds
     no Artificer-eligible type.
   - A Hermes delivery of a meta drop also takes Artificer (owner-approved).
     The delivery is free, so it is the same class of case.

## Work

1. **Judge at the row.**
   - Sea Star at the copy's row, from the source frontier. Shops judge at the
     purchase row. Remove the activation pass, the shop entry facts, the
     placeholders and the side map.
   - Witnesses:
     - Path of Stars from an Artificer-converted nectar, Sea Starred in a ship
       room;
     - a Buried Treasure drop Sea Starred in a shop;
     - an unreached source is still refused;
     - Travel Deal restock and Echo double shop at the purchase row, including
       a shop with no purchases;
     - the Q_PreBoss01 flush granting Travel Deal before the first purchase,
       which then restocks;
     - a first purchase that grants Travel Deal does not restock itself.
   - Equivalence drift must be limited to removed false findings and dropped
     internal shop bookkeeping. Explain every case.
2. **The property record.**
   - One authority and the carry table. The offer, the command, the codec and
     settlement read it. Delete the older checks.
   - The one behaviour change: the offer stops showing what the codec
     refuses. That fixes the throw.
   - Witness: opening every row's verb selector in the DD room never throws.
3. **Artificer on a Sea Star copy.**
   - The persisted replacement entry, the codec, the command, settlement and
     the live verbs.
   - Hermes delivery of a meta drop to Artificer, built the same way.
   - Bump `schemaRevision` and announce it in the commit. Regenerate the
     execution fixtures.
   - Fix the "non-recursive duplicate" and "keeps conversion capabilities"
     wording.
4. **Game module.**
   - Execute Artificer on a released Sea Star copy and on a Hermes delivery.
   - Add a Lua witness, and an in-game acceptance check in `docs/testing/`.
5. **Closure.**
   - Run equivalence, the Draft corpus and the gate.
   - Promote the model into the design docs, then delete this plan.

## Tracker

| Step                           | State                 | Notes                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 Judge at the row             | done, awaiting review | Activation pass, Shop entry facts, placeholders and Sea Star side map removed. Equivalence: 54 cases, `simulation` only.                                                                                                                                                                                                             |
| 2 Property record              | done, awaiting review | One authority in `pickup-properties.ts`; offer, commands, codec, settlement read it. Equivalence: 128 cases, `simulation` only, the renamed snapshot field. Artificer replacement rows stay `required`, not carried.                                                                                                                 |
| 3 Artificer on a Sea Star copy | done, awaiting review | Schema 104.2. Copy and Hermes delivery take Artificer; replacement stays required. Producer blocks moved into the record; commands refuse what it refuses. Equivalence: 130 cases, no drift. Follow-ups: 457ffccb6 (Supply Chain Pom Slice replacement), 7c1905142 (commands refuse what acquisition never takes), 7e575f4a1 (docs). |
| 4 Game module                  | done, awaiting review | No module code needed: existing claiming handles both, proven by `test_artificer_sources.lua` over two new fixtures. Live check in docs/testing.                                                                                                                                                                                     |
| 5 Closure                      | not started           |                                                                                                                                                                                                                                                                                                                                      |
