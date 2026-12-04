-- luacheck: globals TestGuideProgress
-- Each guide row clears on the outcome its action leaves in native state, in
-- whatever order the player acts; the fixtures publish the rows.
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local protocol = require("mods.protocol.decoder")
local progress = require("mods.room.guide_progress")
local rerolls = require("mods.navigation.rerolls")
local routeSession = require("mods.route.session")

TestGuideProgress = {}

function TestGuideProgress:setUp() self.currentRun = _G.CurrentRun end
function TestGuideProgress:tearDown() _G.CurrentRun = self.currentRun end

local function occurrenceOf(fileName, id)
    local plan = assert(protocol.decode(fixtures.decode(fileName)))
    return assert(plan.occurrencesById[id], id)
end

local function rowOf(occurrence, verb)
    for _, row in ipairs(occurrence.roomGuide) do
        if row.verb == verb and row.key ~= '["chooseExit"]' then return row end
    end
    error("no " .. verb .. " row")
end

-- The room's done reader over `nativeRoom`, with nothing completed.
local function reader(occurrence, nativeRoom, extra)
    local context = {
        occurrence = occurrence, nativeRoom = nativeRoom, route = {},
        isCompleted = function() return false end,
        shrineProgress = function() return "pending" end,
    }
    for key, value in pairs(extra or {}) do context[key] = value end
    return progress.room(context), context
end

function TestGuideProgress.testATransactionRowClearsWhenItsTransactionCompletes()
    local occurrence = occurrenceOf("underworld-fgh.execution.json", "golden-h-combat02")
    local collect = rowOf(occurrence, "collect")
    local completed = {}
    local isDone = reader(occurrence, {}, { isCompleted = function(owner) return completed[owner] end })
    lu.assertFalse(isDone(collect))
    completed[collect.transactionOwner] = true
    lu.assertTrue(isDone(collect))
end

-- Screen reroll row N clears once its transaction's screen was rerolled N - 1
-- times, before the transaction completes.
function TestGuideProgress.testAScreenRerollRowClearsOnceItsScreenIsRerolledToTheNextRoll()
    local occurrence = occurrenceOf("underworld-f-screen-rerolls.execution.json", "golden-f-start")
    local first, second, collect = occurrence.roomGuide[1], occurrence.roomGuide[2], occurrence.roomGuide[3]
    lu.assertEquals({ first.qualifiers.roll, second.qualifiers.roll }, { 2, 3 })
    local rerolled, completed = 0, false
    local isDone = reader(occurrence, {}, {
        isCompleted = function(owner) return completed and owner == collect.transactionOwner end,
        screenRerolls = function(owner) return owner == collect.transactionOwner and rerolled or 0 end,
    })
    lu.assertEquals({ isDone(first), isDone(second), isDone(collect) }, { false, false, false })
    rerolled = 1
    lu.assertEquals({ isDone(first), isDone(second), isDone(collect) }, { true, false, false })
    rerolled = 2
    lu.assertEquals({ isDone(first), isDone(second), isDone(collect) }, { true, true, false })
    -- A completed transaction clears its reroll rows too.
    rerolled, completed = 0, true
    lu.assertEquals({ isDone(first), isDone(second), isDone(collect) }, { true, true, true })
end

function TestGuideProgress.testASideDoorClearsOnceTheRouteEntersItsSideRoom()
    local plan = assert(protocol.decode(fixtures.decode("surface-n.execution.json")))
    local main = plan.occurrencesById["surface-n-combat05"]
    local route = assert(routeSession.newAt(plan, 3))
    assert(routeSession.enter(route, main.id, main.gameName))
    local isDone = reader(main, {}, { route = route })
    local doors = progress.sideDoors(main)
    lu.assertEquals({ doors[1].subject.localSlotKey, doors[2].subject.localSlotKey }, { "sideDoor2", "sideDoor1" })
    lu.assertFalse(isDone(doors[1]))
    assert(routeSession.exit(route))
    assert(routeSession.enter(route, "surface-n-combat05-sideDoor2", "N_Sub07"))
    lu.assertTrue(isDone(doors[1]))
    lu.assertFalse(isDone(doors[2]))
    assert(routeSession.exit(route))
    lu.assertTrue(isDone(doors[1]))
end

function TestGuideProgress.testAWellOrPoolRerollClearsOnceItsScreenSpentThatManyRerolls()
    local occurrence = occurrenceOf("fg.execution.json", "golden-f-preboss-shop:postboss")
    for object, screen in pairs({ stygianWell = "WellShop", purgingPool = "SellTraits" }) do
        local first = { key = "first", verb = "reroll", qualifiers = { roll = 2 },
            subject = { kind = "object", object = object, name = object } }
        local second = { key = "second", verb = "reroll", qualifiers = { roll = 3 },
            subject = { kind = "object", object = object, name = object } }
        local nativeRoom = {}
        local isDone = reader(occurrence, nativeRoom)
        lu.assertFalse(isDone(first))
        -- Another screen's reroll is not this one's.
        nativeRoom.SpentRerolls = { [screen == "WellShop" and "SellTraits" or "WellShop"] = 2 }
        lu.assertFalse(isDone(first))
        nativeRoom.SpentRerolls[screen] = 1
        lu.assertTrue(isDone(first))
        lu.assertFalse(isDone(second))
        nativeRoom.SpentRerolls[screen] = 2
        lu.assertTrue(isDone(second))
    end
end

function TestGuideProgress.testAPoolSaleClearsOnceTheRoomSoldThatManyAndTheTraitIsGone()
    local occurrence = occurrenceOf("fg.execution.json", "golden-f-preboss-shop:postboss")
    local function sell(key, traitKey)
        return { key = key, verb = "sell", qualifiers = { slot = 1 }, subject = { kind = "trait", traitKey = traitKey } }
    end
    local first, second = sell("first", "ZeusWeaponBoon"), sell("second", "HeraCastBoon")
    occurrence = { id = occurrence.id, roomGuide = { first, second } }
    local held = { ZeusWeaponBoon = true, HeraCastBoon = true }
    local nativeRoom = {}
    local isDone = reader(occurrence, nativeRoom, { holdsTrait = function(key) return held[key] == true end })
    lu.assertFalse(isDone(first))
    -- The second planned sale made first: one sale, so only a first row can be done.
    held.HeraCastBoon = nil
    nativeRoom.TraitsSold = 1
    lu.assertFalse(isDone(first))
    lu.assertFalse(isDone(second))
    held.ZeusWeaponBoon = nil
    nativeRoom.TraitsSold = 2
    lu.assertTrue(isDone(first))
    lu.assertTrue(isDone(second))
end

function TestGuideProgress.testTheBossRewardClearsOnceItsDropIsPickedUp()
    local occurrence = occurrenceOf("automatic-boss.execution.json", "golden-f-preboss-shop:boss")
    local drop = rowOf(occurrence, "collect")
    lu.assertEquals(drop.subject.kind, "requiredDrop")
    local nativeRoom = { UseRecord = {} }
    local isDone = reader(occurrence, nativeRoom)
    lu.assertFalse(isDone(drop))
    -- Another pickup's use is not the drop's.
    nativeRoom.UseRecord.HealDrop = 1
    lu.assertFalse(isDone(drop))
    nativeRoom.UseRecord.MixerFBossDrop = 1
    lu.assertTrue(isDone(drop))
end

function TestGuideProgress.testACageClearsOnceItsOwnFightIsWon()
    local occurrence = occurrenceOf("underworld-fgh.execution.json", "golden-h-combat02")
    local second, first
    for _, row in ipairs(occurrence.roomGuide) do
        if row.verb == "unlock" then
            if row.qualifiers.place.index == 2 then second = row else first = row end
        end
    end
    local nativeRoom = { CageRewards = { { Encounter = { Completed = false } }, { Encounter = {} } } }
    local isDone = reader(occurrence, nativeRoom)
    lu.assertFalse(isDone(first))
    lu.assertFalse(isDone(second))
    -- The first cage opened before the planned second: only its own row clears.
    nativeRoom.CageRewards[1].Encounter.Completed = true
    lu.assertTrue(isDone(first))
    lu.assertFalse(isDone(second))
end

function TestGuideProgress.testALockedDoorClearsOnceItsFightUnlocksIt()
    local occurrence = occurrenceOf("underworld-g-locked-doors.execution.json", "golden-g-b1-e1")
    local unlock = rowOf(occurrence, "unlock")
    local target
    for _, door in ipairs(occurrence.doors.targets) do
        if door.index == unlock.subject.index then target = door end
    end
    local native = { __runPlannerExecutionDoorTarget = target.room.id, EncounterCost = "GeneratedG_ExtraDoor" }
    local other = { __runPlannerExecutionDoorTarget = "elsewhere", EncounterCostStarted = true }
    local offered = { [1] = other, [2] = native }
    local isDone = reader(occurrence, {}, { offeredDoors = offered })
    lu.assertFalse(isDone(unlock))
    -- Pressed: the fight runs while the cost stays.
    native.EncounterCostStarted = true
    lu.assertFalse(isDone(unlock))
    native.EncounterCost = nil
    lu.assertTrue(isDone(unlock))
end

function TestGuideProgress.testARerollClearsOnceItsPlannedPressIsMade()
    local occurrence = occurrenceOf("underworld-f-cut-end-rerolls.execution.json", "golden-f-b2-e1")
    local reroll = rowOf(occurrence, "reroll")
    local isDone, context = reader(occurrence, {})
    lu.assertFalse(isDone(reroll))
    rerolls.notePressed(context.route, occurrence.rerolls[1])
    lu.assertTrue(isDone(reroll))
end

function TestGuideProgress.testEachRerollRowIsItsTargetsOwnPress()
    local function reroll(key, place)
        return { key = key, verb = "reroll", subject = { kind = "reward" }, qualifiers = { place = place } }
    end
    local occurrence = {
        doors = { kind = "batch", targets = { { index = 1, exitKey = "exit1" }, { index = 2, exitKey = "exit2" } } },
        rerolls = {
            { owner = "door-1", target = { kind = "door", exitKey = "exit1" } },
            { owner = "cage", target = { kind = "cage", exitKey = "exit2", cageIndex = 2 } },
            { owner = "door-2", target = { kind = "door", exitKey = "exit1" } },
            { owner = "wheel", target = { kind = "wheelOffer", wheelKey = "wheel1", offerKey = "offer1" } },
        },
        roomGuide = {
            reroll("w", { kind = "wheelOffer", wheelKey = "wheel1", offerKey = "offer1" }),
            reroll("d1", { kind = "door", index = 1 }),
            reroll("c", { kind = "doorCage", door = 2, cage = 2 }),
            reroll("d2", { kind = "door", index = 1 }),
        },
    }
    local isDone, context = reader(occurrence, {})
    -- The door's second press is made; only its own row clears.
    rerolls.notePressed(context.route, occurrence.rerolls[3])
    local done = {}
    for _, row in ipairs(occurrence.roomGuide) do done[row.key] = isDone(row) end
    lu.assertEquals(done, { w = false, d1 = false, c = false, d2 = true })
    rerolls.notePressed(context.route, occurrence.rerolls[2])
    rerolls.notePressed(context.route, occurrence.rerolls[4])
    lu.assertTrue(isDone(occurrence.roomGuide[1]))
    lu.assertTrue(isDone(occurrence.roomGuide[3]))
end

function TestGuideProgress.testTheSwitchClearsOnceItsFightStarts()
    local occurrence = occurrenceOf("underworld-f-switches.execution.json", "golden-f-b5-e1")
    local switch = rowOf(occurrence, "use")
    local nativeRoom = {}
    local isDone = reader(occurrence, nativeRoom)
    lu.assertFalse(isDone(switch))
    nativeRoom.StartedChallengeEncounter = true
    lu.assertTrue(isDone(switch))
end

function TestGuideProgress.testErisClearsOnceSheIsTalkedTo()
    local occurrence = occurrenceOf("fresh-file-fghi.execution.json", "golden-g-intro")
    local talk = rowOf(occurrence, "talkTo")
    local nativeRoom = { UseRecord = {} }
    local isDone = reader(occurrence, nativeRoom)
    lu.assertFalse(isDone(talk))
    nativeRoom.UseRecord.NPC_Eris_01 = 1
    lu.assertTrue(isDone(talk))
end

-- A goldify row joins its pickup's goldify acquisition and clears when that completes.
function TestGuideProgress.testAGoldifyRowClearsWhenItsGoldifyAcquisitionCompletes()
    local occurrence = occurrenceOf("underworld-f-time-piece-artificer.execution.json", "golden-f-b1-e1")
    local goldify = rowOf(occurrence, "goldify")
    local transaction = occurrence.transactionsByOwner[goldify.transactionOwner]
    lu.assertEquals(transaction.roles[1].disposition, "goldify")
    local completed = {}
    local isDone = reader(occurrence, {}, { isCompleted = function(owner) return completed[owner] end })
    lu.assertFalse(isDone(goldify))
    completed[goldify.transactionOwner] = true
    lu.assertTrue(isDone(goldify))
end

function TestGuideProgress.testNativeOutcomesWaitForTheRoomItself()
    local occurrence = occurrenceOf("fresh-file-fghi.execution.json", "golden-g-intro")
    lu.assertFalse(reader(occurrence, nil)(rowOf(occurrence, "talkTo")))
    lu.assertFalse(reader(occurrence, {})(occurrence.roomGuide[#occurrence.roomGuide]))
end

function TestGuideProgress.testShrinePurchaseAndRushFollowTheShrinesOwnProgress()
    local occurrence = occurrenceOf("surface-o-sea-star-copy-artificer.execution.json", "surface-o-combat07")
    local first, rush, second
    for _, row in ipairs(occurrence.roomGuide) do
        local key = progress.shrineGeneration(occurrence, row)
        if row.verb == "rush" then rush = row
        elseif key == "initial:first" then first = row
        elseif key == "initial:secondLeft" then second = row end
    end
    lu.assertEquals(progress.shrineGeneration(occurrence, rush), "initial:first")
    local states = { ["initial:first"] = "pending", ["initial:secondLeft"] = "purchased" }
    local isDone = reader(occurrence, {}, { shrineProgress = function(key) return states[key] end })
    lu.assertFalse(isDone(first))
    lu.assertFalse(isDone(rush))
    lu.assertTrue(isDone(second))
    states["initial:first"] = "purchased"
    lu.assertTrue(isDone(first))
    lu.assertFalse(isDone(rush))
    states["initial:first"] = "rushed"
    lu.assertTrue(isDone(rush))
    -- A World Shop purchase joins its transaction and is no Shrine row.
    lu.assertNil(progress.shrineGeneration(occurrence, { verb = "buy", transactionOwner = "shop",
        subject = { kind = "reward" }, qualifiers = { slot = 1 } }))
    lu.assertEquals(progress.shrineGeneration(occurrence, { verb = "buy",
        subject = { kind = "reward" }, qualifiers = { origin = { kind = "travelDeal" } } }), "travelDealRefill")
end

function TestGuideProgress.testWellRowsNameTheirGeneration()
    local occurrence = occurrenceOf("underworld-start-g-rivals-boss.execution.json", "golden-f-preboss-shop:postboss")
    local keys = {}
    for _, row in ipairs(occurrence.roomGuide) do keys[#keys + 1] = progress.wellGeneration(occurrence, row) end
    lu.assertEquals(keys, { "initial:secondLeft", "initial:secondRight" })
    local well = { overview = { stygianWell = { rerolls = { { rollKey = "r1" }, { rollKey = "r4" } } } } }
    local function buy(qualifiers) return { verb = "buy", subject = { kind = "shopItem" }, qualifiers = qualifiers } end
    lu.assertEquals(progress.wellGeneration(well, buy({ slot = 1, roll = 2 })), "r1:healing")
    lu.assertEquals(progress.wellGeneration(well, buy({ slot = 3, roll = 3 })), "r4:secondRight")
    lu.assertEquals(progress.wellGeneration(well, buy({ slot = 2, origin = { kind = "travelDeal" } })),
        "travelDealRefill")
    lu.assertNil(progress.wellGeneration(well, buy({ slot = 1, roll = 4 })))
end

function TestGuideProgress.testTheHubShowsOneStayAndClearsItsFountainAndRerolls()
    local hub = {
        fountain = { owner = "fountain" }, rerolls = { { owner = "reroll", slotKey = "b" } },
        guide = {
            { key = "visit1", verb = "go", subject = { kind = "door", hubSlotKey = "a" }, qualifiers = {} },
            { key = "reroll", verb = "reroll", subject = { kind = "reward" }, qualifiers = {} },
            { key = "fountain", verb = "use", subject = { kind = "object", object = "fountain" }, qualifiers = {} },
            { key = "visit2", verb = "go", subject = { kind = "door", hubSlotKey = "b" }, qualifiers = {} },
        },
    }
    local function keys(rows)
        local result = {}
        for index, row in ipairs(rows) do result[index] = row.key end
        return result
    end
    lu.assertEquals(keys(progress.hubStay(hub, 0)), { "visit1" })
    lu.assertEquals(keys(progress.hubStay(hub, 1)), { "reroll", "fountain", "visit2" })
    -- The final handoff's stay has no row left.
    lu.assertEquals(keys(progress.hubStay(hub, 2)), {})
    local route = {}
    local isDone = progress.hub(hub, route, false)
    lu.assertFalse(isDone(hub.guide[2]))
    lu.assertFalse(isDone(hub.guide[3]))
    lu.assertFalse(isDone(hub.guide[4]))
    rerolls.notePressed(route, hub.rerolls[1])
    lu.assertTrue(isDone(hub.guide[2]))
    lu.assertTrue(progress.hub(hub, route, true)(hub.guide[3]))
end

function TestGuideProgress.testEveryFixtureHubStayEndsAtItsVisit()
    for _, fileName in ipairs({ "surface-n.execution.json", "surface-n-phial-intermediate-fountain.execution.json" }) do
        local plan = assert(protocol.decode(fixtures.decode(fileName)))
        for _, occurrence in pairs(plan.occurrencesById) do
            local hub = occurrence.overview.hub
            if hub ~= nil then
                local fountainStay
                for visits = 0, hub.requiredVisitCount - 1 do
                    local rows = progress.hubStay(hub, visits)
                    lu.assertEquals(rows[#rows].verb, "go", fileName)
                    for _, row in ipairs(rows) do
                        if row.key == hub.fountain.owner then fountainStay = visits end
                    end
                end
                lu.assertEquals(fountainStay, hub.fountain.precedingVisitCount, fileName)
            end
        end
    end
end

-- A Trial's two entry rows are one choice: once the game records the god
-- taken, neither remains; the remaining god's row clears on its own pickup.
function TestGuideProgress.testTrialEntryRowsClearTogetherOnceAGodIsTaken()
    local occurrence = occurrenceOf("surface-nopq.execution.json", "surface-o-devotion")
    local taken, untaken, remaining = occurrence.roomGuide[1], occurrence.roomGuide[2], occurrence.roomGuide[3]
    lu.assertEquals({ taken.subject.source, untaken.subject.source, remaining.subject.source },
        { "AresUpgrade", "HephaestusUpgrade", "HephaestusUpgrade" })
    lu.assertNotNil(taken.choiceGroup)
    lu.assertEquals(untaken.choiceGroup, taken.choiceGroup)
    lu.assertNil(remaining.choiceGroup)
    local nativeRoom = { Encounter = {} }
    local completed = {}
    local isDone = reader(occurrence, nativeRoom, { isCompleted = function(owner) return completed[owner] end })
    lu.assertEquals({ isDone(taken), isDone(untaken), isDone(remaining) }, { false, false, false })
    nativeRoom.Encounter.ChosenGodName = "AresUpgrade"
    lu.assertEquals({ isDone(taken), isDone(untaken), isDone(remaining) }, { true, true, false })
    completed[remaining.transactionOwner] = true
    lu.assertTrue(isDone(remaining))
end
