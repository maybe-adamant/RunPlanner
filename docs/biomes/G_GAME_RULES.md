# G Game Rules

## Purpose and Scope

This document is the concrete game-rule authority for Oceanus (`G`). Shared
picker, physical-door, cap, force, offer/acquisition, generated-store,
generated-decision, and takeover-Preboss semantics are defined by
`../design/GAME_GENERATION_RULES.md`.

Exact room-local exits, requirements, caps, labels, Encounter Envelope/slot
bindings, and reward bindings appear explicitly in catalog declarations. This document
owns how those facts form the G biome and how vanilla behavior projects into
the planner.

## Evidence Status

These rules were verified against the Hades II script extraction and map data
on 2026-07-16, with reward-store behavior rechecked on 2026-07-18 and locked
extra exits on 2026-11-05. Primary sources are:

```text
../../../../1GameData/Scripts/RoomSets.lua
../../../../1GameData/Scripts/RoomDataG.lua
../../../../1GameData/Scripts/ObstacleDataG.lua
../../../../1GameData/Scripts/EncounterData.lua
../../../../1GameData/Scripts/EncounterData_Generated.lua
../../../../1GameData/Scripts/EncounterSets.lua
../../../../1GameData/Scripts/RunLogic.lua
../../../../1GameData/Scripts/RoomLogic.lua
../../../../1GameData/Scripts/RewardLogic.lua
../../../../1GameData/Maps/bin/
```

## Feature Projection Map

The disposition vocabulary is defined by `../design/CATALOG_MODEL.md`;
implementation coverage is recorded directly in this map and its focused tests.

| Feature                                | Verified game behavior                                                                                                    | Disposition and planner projection                                                                                                                                    | Implementation status | Reconsider when                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------ |
| Generated decisions                    | G uses sequential physical doors, forced pools, and repeatable unpicked room creations                                    | **Exact:** standard generated batches with distinct Room Occurrences                                                                                                  | implemented           | --                                                           |
| Fixed intro                            | `G_Intro` is reward-free and has no planner-relevant encounter choice                                                     | **Exact:** empty fixed intro projection                                                                                                                               | implemented           | --                                                           |
| Ordinary combat identity               | Maps choose internal enemy waves while each supported combat has its relevant room and counter effects                    | **Simplified:** preserve concrete room identity and encounter-depth effect, not enemy-wave composition                                                                | implemented           | Combat composition becomes an authored or validated output   |
| Locked extra exits                     | Doors after the first may lock after target creation; each needs a counting, reward-free fight to open                    | **Exact:** authored per-door lock observation, optional per-door unlock fight with its depth and gold effects                                                         | implemented           | --                                                           |
| Anomaly replacement                    | An eligible ordinary G target may be replaced by a one-room Anomaly detour that later returns to the host set             | **Exact:** closed replacement, retained offer, authored outcome, and hidden fresh host return                                                                         | implemented           | --                                                           |
| Natural Chaos                          | Declared G sources may expose one optional Chaos sibling beside normal doors                                              | **Exact:** map domain/default, previous-nine offer spacing, fixed Chaos room, fresh ordinary return                                                                   | implemented           | --                                                           |
| Room eligibility and force             | Concrete current-run counters, caps, predecessor-exit requirements, mutual exclusion, and force windows govern candidates | **Exact:** declaration-owned predicates evaluated from history                                                                                                        | implemented           | --                                                           |
| Reward-store selection                 | G targets MetaProgress ratio `0.35` with adjustment speed `10`                                                            | **Simplified:** preserve only possible and forced RunProgress/MetaProgress support                                                                                    | implemented           | Probability analysis or exact RNG replay is introduced       |
| Incoming rewards and shops             | Combat, miniboss, Story, Fountain, Midshop, and Preboss producers retain concrete filters and overrides                   | **Exact:** occurrence incoming-reward state plus declaration-owned overrides                                                                                          | implemented           | --                                                           |
| Miniboss variants                      | All three variants are production rooms; Crawler is non-counting                                                          | **Exact:** separate concrete room and direct encounter definitions                                                                                                    | implemented           | --                                                           |
| Takeover Preboss                       | `G_PreBoss01` takes over every physical predecessor exit; exit 1 is Shop and later exits are free rewards when present    | **Exact:** one declaration-owned takeover batch with one occurrence per physical exit                                                                                 | implemented           | --                                                           |
| Narcissus benefit choice               | Entering `G_Story01` presents three NPC benefits whose concrete effects can include run and meta resources or traits      | **Exact supported surface:** rarityless offer plus independently ordered consequential pickups                                                                        | implemented           | Another omitted companion pickup gains a modeled consequence |
| Fixed boss and postboss rooms          | `G_PreBoss01` leads through one mutually exclusive Scylla variant and then `G_PostBoss01`                                 | **Exact:** selecting the Preboss creates ordinary `G_Boss01` then route-position `G_PostBoss01` occurrences through fixed links under the neutral difficulty baseline | implemented           | User-selected difficulty becomes a project input             |
| Narcissus and special-room progression | Dialogue, bounty, lifetime, prior-run force, and world-upgrade gates alter availability                                   | **Excluded:** progressed-save baseline retains current-run rules only                                                                                                 | documented boundary   | Save-profile state becomes a project input                   |

## Layout

`G_Intro` is the fixed, reward-free start. G then uses standard generated
batches and terminates through `G_PreBoss01`, forced at
`biomeDepthCache = 8`.

G's entry baseline is `biomeDepthCache = 1` and `biomeEncounterDepth = 1`.
Route-wide encounter depth and room-history ordinal continue from validated F
after F's biome-local transition resets.

`G_Intro` generates the first ordinary decision at source
`biomeDepthCache = 1`, then advances the cache to `2` when it commits. Seven
selected ordinary rooms advance the entered spine through source depth `8`,
where `G_PreBoss01` is forced. The intro's reward-free empty profile and 0-to-1
force window are exact catalog facts.
The legacy exact-depth intro predicate is rejected because it did not match
the game.

The authored bound is seven realized ordinary continuation batches and twenty-one
ordinary target occurrences. The takeover Preboss batch is separate from those
ordinary progression bounds.

After the seventh realized ordinary batch, the terminal selected source may
own one zero-target normal decision envelope. It resolves only through the
atomic `G_PreBoss01` takeover, not an eighth ordinary continuation batch or
target. Takeover support validates every normal exit and the aggregate cap
before it can become required.

## Physical Exits

- G combat rooms expose two or three exits according to their declarations;
- `G_Story01` has one exit;
- `G_Reprieve01` and `G_Shop01` have two exits;
- G miniboss rooms expose one or two exits according to their declarations.

The Preboss predecessor may expose three exits, so G supports up to two free
preboss rewards. Exit indexes and physical generation order are semantic and
must not become primary/secondary presentation labels.

## Locked Extra Exits

The twenty ordinary combat rooms can lock their extra doors. Each declares
`LockExtraExitsChance` (0.10 from `BaseG_Combat`; 0.35 for G_Combat02, 03 and
09; 0.80 for G_Combat05); Shops, minibosses, Story, Reprieve, Intro, Preboss
and the bosses never lock. The room's flag is rolled when the room is
created, only when no challenge switch spawned there, so a room never holds
both. When its doors open, each `OceanusExitDoor` after the first in
processing order locks at its own 0.80 chance (`CheckExitPreUnlock`); the
first door is always open (`FirstExitChosen`). Lock rolls happen after every
door's room and reward were created and assigned, and change neither.

A locked door shows no reward and cannot be rerolled. Pressing it, once the
doors are open, no required pickup remains and no fight is active, starts
one `GeneratedG_ExtraDoor` fight (one generated wave from `BiomeGLockedDoor`,
difficulty 38 plus 12 per biome depth, its own 15-25 gold store), rolled at
the press. Exits stay blocked until it is fought out, so it cannot be left.
The fight starts its encounter (room, biome and route encounter depth each
rise by one, and the encounter's started and completed caches) but never
calls `RecordEncounter`, runs no start or end effects and spawns no reward.
Once fought out the door shows its reward, can be rerolled where rerolls are
allowed, and needs a second press to traverse. Several locked doors can each
be fought, in any order, and a fought door need not be taken. The depth rise
is too late for the room's own doors but moves every later room's
eligibility, including G's early and late combat pools.

The planner authors the observation: a lock host's `lockedExits` lists the
doors that locked (never the first; never beside a switch), each locked door
may carry its fight's customization whether pressed or not, each pressed door
is an optional `unlockExit` action in the doors-open window after the room's
required actions, and a reroll of a locked door follows its press. The press folds the fight's start and
completion, its depth rise and its kill gold; no record, no end effect, no
reward. Leaving through a door still locked is a finding on the exit
selection. The lock rolls themselves are chance, never simulated.

## Anomaly Detour

An eligible ordinary G target may be atomically replaced by one Anomaly map.
The source must be at G depth three or later, have no earlier entered Anomaly,
avoid `G_Shop01`, `G_Story01`, `G_PreBoss01`, and `C_Boss01`, and avoid the
Artemis and Nemesis random-event encounters. The target remains one of the
declared replaceable ordinary G combats; its occurrence ID and incoming reward
are retained while its game name, encounter state, and downstream decision are
replaced. The game still chooses that original room first, so its ordinary
eligibility is judged at the door, while the Anomaly's own conditions are
judged at the Anomaly room, at the same door generation. The Anomaly room draws
its own reward and skips `Devotion` and `SpellDrop`, so a door holding either
cannot become an Anomaly; on an Anomaly they are invalid-but-editable retained
offers.

The replacement uses one of the seven declared B maps (default `B_Combat01`),
fixed `GeneratedAnomalyB` with an optional ordered enemy roster that survives a
map change, and authored success. Its offer is consumed on creation; success
acquires it and failure does not. The acquired reward never duplicates: Sea
Star copies neither it nor an Artificer replacement of it. On selected entry it
consumes the once-per-route cap, generates one fresh hidden G continuation
before its own commit, then commits as an ordinary room. The displaced G room
never contributes phantom creation, reward, or history. Revert restores the
remembered G declaration, retained reward, complete defaults, and no detour
continuation. Every Anomaly declaration owns only `exit1`, so takeover keeps a
matching continuation as the hidden return and removes excess G targets and
G-owned additional exits; revert never recreates them. Natively, `ChooseNextRoomData` swaps an otherwise-chosen target
carrying `AllowAnomalyReplacement` for an `Anomaly` room-set map
([route detours audit](../audits/rooms-and-routes/ROUTE_DETOURS_GAME_DATA_AUDIT.md)).

## Room Families and Caps

- 20 ordinary combat declarations use the `StandardCombat` room template and
  a shared single-slot Encounter Envelope with declaration-bound sets;
- `G_MiniBoss01`, `G_MiniBoss02`, and `G_MiniBoss03` are production rooms;
- one Story room produces fixed `Story`;
- one Reprieve uses `Fountain`;
- one Midshop uses `Shop` and `WorldShop`;
- one Preboss declaration uses the takeover normal-door policy.

Ordinary G combat rooms have `MaxAppearancesThisBiome = 1` and no
`MaxCreationsThisRun`, so an unentered combat can be offered again later when
eligible. Special rooms carry their exact creation caps.

`G_MiniBoss03` is not debug-only; it owns the counting Jellyfish encounter and
participates in the production miniboss family. The Crawler encounter is
non-counting. The three variants share a force window and become mutually
exclusive from entered-room history.

`G_Shop01` has a force window, a separate real upper eligibility bound, and a
minimum two-exit predecessor requirement. These remain separate declaration
facts.

Each G miniboss declaration additionally owns its sparse boon-rarity room
fact, which applies to any eligible Olympian or Hermes offer materialized
there. If delayed room-local Hermes delivery is modeled in a future slice, it
must supply its actual reached room to the same ledger rather than assume the
earlier purchase room. The offer-local ledger does not infer rarity from the
reward label or room name.

The fixed `Story` producer describes the incoming door offer for
`G_Story01`. Entering that room also presents Narcissus's internal benefit
choice. The selected rarityless descriptor may create independent optional
pickups at the post-outgoing `roomExit` point. The supported surface includes
all run-consequential results plus Ashes, Psyche, and Bones because Time Piece,
Artificer, and Echo last-reward history observe them. Psyche remains a
producer-owned concrete acquisition rather than a counted-store member. Other
numerically neutral companion drops remain deliberately omitted until another
modeled system makes them consequential. This room-local surface does not
change the fixed Story producer or room eligibility model.

## Reward-Store Projection

G targets a MetaProgress entered-room ratio of `0.35` and uses adjustment speed
`10` under the neutral progressed-save baseline. It uses the support-only
formula from `../design/REWARD_MODEL.md` within the generated-door lifecycle defined by
`../design/GAME_GENERATION_RULES.md`.

The ratio is run-wide, not biome-local. G's opening batch reads a count that
already contains every store F resolved — F precedes G on the Underworld route
— so G's `0.35` is the target that count is being pulled toward, never a
G-local window.

Inheriting a nonempty count does not mean inheriting a forced store. The free
window is `0.1` wide, which is comparable to the step one counted entry makes
in `C`, not small against it, so forced and open doors alternate rather than
one dominating. G's opening is a concrete example: in an illustrative F of ten
counted entries with no forced overrides firing, `C = 0.300` is reachable and
gives `chance = 11(0.35) - 10(0.300) = 0.85`, an open door where both stores
are authorable — and an enumeration across F shapes and override mixes found
no shape whose every reachable ratio forces G's opening. Forced doors are
common in G; they are not the rule.

Every authored generated batch begins with an unresolved RunProgress-or-
MetaProgress outcome. Candidate support is evaluated from the prepared
pre-generation history, and only an explicit user selection makes the batch
complete. The boss door is one of those batches: `G_PreBoss01`'s outgoing boss
link carries its own authored store decision, using the ordinary selector and
the same run-wide support bounds, because native genuinely rolls the chance at
that door.

`G_Combat04`, `G_Combat05`, `G_Combat07`, and `G_Combat08` exclude Devotion but
still permit both RunProgress and MetaProgress. Other ordinary G combats use the
unfiltered two-store domain. G minibosses force RunProgress and Boon. Fixed
Story and Shop producers retain resolved store provenance for future entered-
room ratio history.

## Takeover Preboss

`G_PreBoss01` atomically takes over the predecessor's normal doors in physical
order:

```text
exit 1 -> G_PreBoss01 with Shop
exit 2 -> G_PreBoss01 with free RunProgress reward, when present
exit 3 -> G_PreBoss01 with another free RunProgress reward, when present
```

Free rewards exclude `Devotion` and `RoomMoneyDrop`. G's maximum free-reward
capacity is two. Each target is a distinct occurrence of the same concrete room
declaration. The selected Preboss occurrence closes editable traversal and
creates the ordinary Boss and route-position Postboss occurrences through fixed
links.

## Fixed Boss and Postboss Rooms

G completes through a fixed-link sequence after the entered preboss
occurrence:

```text
G_PreBoss01
  -> G_Boss01
  -> G_PostBoss01
  -> H_Intro
```

`G_Boss01` is the canonical neutral-difficulty Scylla room. `G_Boss02` is the
mutually exclusive user-difficulty variant and is excluded until difficulty
becomes a project input. The automatic Mixer and weapon-dependent boss drops
do not participate in authored reward choice or any currently modeled
acquisition rule, so the planner deliberately gives the fixed-linked boss no
modeled reward surface. `G_PostBoss01` has the empty encounter, no modeled
reward, and transitions to H.

The boss and postboss are concrete ordinary Room Declarations created in the
selected topology by fixed links. They are never generated candidates or
authored room choices. Their declarations own their encounters, counters,
modeled reward surfaces, and reward-store history effects. `G_Boss01` records a
contribution from the store authored on the preboss's outgoing boss link — the
door's own decision, not an inheritance of the preboss's batch store — even
though its automatic drops are outside the reward model. Unlike F's bosses,
`G_Boss01` carries no `IgnoreForRewardStoreCount` flag, so it counts.
`G_PostBoss01` records no store contribution.

## Progressed-Save Boundary

On mature routes `FishmanIntro`'s first-completion force, the early-run Eris
event in `G_Intro`, `G_MiniBoss02` lifetime encounter-completion gates,
Narcissus prior-run force, progression and bounty gates, and the Fountain
world-upgrade gate are excluded. Their current-run room, counter, cap, force,
and reward rules remain exact. The Fresh File route models the first two; see
[Fresh File Rules](FRESH_FILE_RULES.md#g).

### Concrete encounter selection

Every G room binds its concrete encounter slots explicitly. Pool-backed
ordinary combat phases select one exact definition from `GEncountersDefault`,
which supports `GeneratedG`, `ArtemisCombatG`, `ArachneCombatG`,
`NemesisCombatG`, and `NemesisRandomEvent`. Fixed starts, specials, minibosses,
Shops, and completion
rooms resolve their direct definitions and are not NPC candidate surfaces.

The NPC definitions use ordinary exact-key eligibility and history requirements;
the planner does not add a G-specific NPC resolver or family ledger. The
Nemesis event authors one realized family/outcome and suppresses the
already-drawn incoming reward's acquisition while preserving its bag draw. Raw
set weights, external predicates, Arachne interactions, other random/Shop
events, and enemy-wave detail remain audit or future-feature concerns rather
than production authored state. When `ArtemisCombatG` is selected and entered,
its exact phase owns Artemis's three-choice trait offer and folds the selected
trait at encounter completion.

## Current Product Boundary

G completeness, canonical materialization of its unified generated-decision
topology, lifecycle/history folding, room-generation legality, reward legality,
finding composition, and validated F-to-G route continuation are live. The fixed
rewardless intro uses the shared rewardless lifecycle. The fixed-link boss/postboss rooms are materialized,
and `G_Boss01` records the store authored on its incoming boss link without
inventing a boss reward.

G editor and candidate presentation are live through the shared
`WorkspaceBiome` projection and `BiomeWorkspace`. The complete Underworld route
horizon includes F/G/H/I. An upstream-invalid or incomplete F leaves configured
G visible and editable but
context-unavailable, without inventing G-local findings. Direct core and
application interaction fixtures cover complete, incomplete, and blocked G
plans. G-specific fixtures also cover Crawler timing and post-entry miniboss
mutual exclusion, plus the maximum three-exit takeover Preboss batch through
simulation and shared-workspace selection.
