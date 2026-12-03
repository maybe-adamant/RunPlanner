-- luacheck: globals TestStoreTallyAndHistory
-- The room-exit store tally and run-history facts over the planner's fixtures.
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local protocol = require("mods.protocol.decoder")
local readers = require("mods.room.conformance.readers")
local proof = require("mods.room.conformance.proof")
local coordinator = require("mods.room.coordinator")
local runtime = require("mods.runtime.session")
local text = require("mods.presentation.mismatch_text")

TestStoreTallyAndHistory = {}

-- Native CalcRoomRewardStores (RewardLogic.lua:491-511), over the RoomData flags it reads.
local ROOM_DATA = { F_Boss01 = { IgnoreForRewardStoreCount = true }, N_Hub = { IgnoreForRewardStoreCount = true } }
local function calcRoomRewardStores(room, rewardStoreCounts)
    local roomData = ROOM_DATA[room.Name] or room
    if roomData.IgnoreForRewardStoreCount then return end
    local hasEncounterRewardStore = false
    if room.Encounters ~= nil then
        for _, encounter in ipairs(room.Encounters) do
            if encounter.RewardStoreName ~= nil then
                hasEncounterRewardStore = true
                rewardStoreCounts.Total = (rewardStoreCounts.Total or 0) + 1
                rewardStoreCounts[encounter.RewardStoreName] = (rewardStoreCounts[encounter.RewardStoreName] or 0) + 1
            end
        end
    end
    if not hasEncounterRewardStore and room.ChosenRewardType ~= nil and room.RewardStoreName ~= nil then
        rewardStoreCounts.Total = (rewardStoreCounts.Total or 0) + 1
        rewardStoreCounts[room.RewardStoreName] = (rewardStoreCounts[room.RewardStoreName] or 0) + 1
    end
end

local function withCalc(body)
    local prior = _G.CalcRoomRewardStores
    _G.CalcRoomRewardStores = calcRoomRewardStores
    local ok, err = pcall(body)
    _G.CalcRoomRewardStores = prior
    if not ok then error(err, 0) end
end

-- Room shapes as saves keep them (RoomSaveWhitelist: Name, ChosenRewardType,
-- RewardStoreName, Encounters[].RewardStoreName), from Record-mode runs.
local function history()
    return {
        { Name = "F_Opening01", ChosenRewardType = "WeaponUpgrade", RewardStoreName = "RunProgress" },
        { Name = "Chaos_02", ChosenRewardType = "TrialUpgrade", RewardStoreName = "Secrets" },
        { Name = "F_Combat07", ChosenRewardType = "MetaCurrencyDrop", RewardStoreName = "RunProgress" },
        -- Count-excluded, though it carries a store.
        { Name = "F_Boss01", ChosenRewardType = "MixerFBossDrop", RewardStoreName = "RunProgress" },
        { Name = "N_Hub" },
        -- A ship counts each wheel's encounter store, not its own.
        { Name = "O_Combat10", RewardStoreName = "RunProgress",
            Encounters = { { RewardStoreName = "MetaProgress" }, { RewardStoreName = "RunProgress" } } },
        -- No reward chosen, so no count.
        { Name = "G_Intro", RewardStoreName = "RunProgress" },
    }
end

function TestStoreTallyAndHistory.testTheTallyCountsTheHistoryAndTheRoomBeingLeft()
    withCalc(function()
        local run = { RoomHistory = history(),
            CurrentRoom = { Name = "G_Combat01", ChosenRewardType = "Boon", RewardStoreName = "MetaProgress" } }
        lu.assertEquals(readers.read("rewardStoreTally", run), { counted = 6, meta = 2 })
        run.CurrentRoom = { Name = "G_Combat01" }
        lu.assertEquals(readers.read("rewardStoreTally", run), { counted = 5, meta = 1 })
    end)
end

-- The fg fixture's first exit whose tally counts a MetaProgress room.
local function metaExit()
    local plan = assert(protocol.decode(fixtures.decode("fg.execution.json")))
    for _, id in ipairs(plan.selectedOccurrenceIds) do
        local occurrence = plan.occurrencesById[id]
        local tally = occurrence.conformanceExpected and occurrence.conformanceExpected.rewardStoreTally
        if tally ~= nil and tally.meta > 0 then return plan, occurrence, tally end
    end
end

-- A live history with the frame's counts: `meta` MetaProgress rooms, the rest RunProgress.
local function liveRun(counted, meta)
    local rooms = {}
    for index = 1, counted do
        rooms[index] = { Name = "F_Combat01", ChosenRewardType = "Boon",
            RewardStoreName = index <= meta and "MetaProgress" or "RunProgress" }
    end
    return { RoomHistory = rooms, CurrentRoom = { Name = "F_Combat02" } }
end

function TestStoreTallyAndHistory.testEveryExitPublishesItsTallyAndAnUnplannedMetaRoomMismatches()
    local plan, exit, tally = metaExit()
    lu.assertNotNil(exit, "fg counts a MetaProgress room")
    for _, id in ipairs(plan.selectedOccurrenceIds) do
        local occurrence = plan.occurrencesById[id]
        if occurrence.diagnostics.beforeRoomExit ~= nil then
            lu.assertNotNil(occurrence.conformanceExpected.rewardStoreTally, id)
            lu.assertNotNil(occurrence.conformanceExpected.runHistory, id)
        end
    end
    local facts = { roomExitConformance = { facts = { { kind = "rewardStoreTally" } } },
        conformanceExpected = { rewardStoreTally = tally } }
    withCalc(function()
        local run = liveRun(tally.counted, tally.meta)
        local function read(kind) return readers.read(kind, run) end
        lu.assertTrue(proof.prove(facts, read))
        -- As in run 1075: the game rolled MetaProgress where the plan counted RunProgress.
        run = liveRun(tally.counted, tally.meta + 1)
        local ok, mismatch = proof.prove(facts, read)
        lu.assertNil(ok)
        lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:rewardStoreTally")
        lu.assertEquals(text.difference(mismatch), "planned " .. tally.meta .. " of " .. tally.counted
            .. " counted rooms on Meta rewards, found " .. (tally.meta + 1) .. " of " .. tally.counted)
    end)
end

-- A session room over one occurrence that checks only the tally, closed through the runtime.
local function closing(tally, practice)
    local entry = {
        id = "one", gameName = "F_Combat01", overview = {}, transactionsByOwner = {},
        timeline = { transactions = {}, dependencies = {}, obligations = {} },
        roomExitConformance = { facts = { { kind = "rewardStoreTally" } } },
        conformanceExpected = { rewardStoreTally = tally },
    }
    local state = runtime.create()
    state.plan = { selectedOccurrenceIds = { "one" }, occurrencesById = { one = entry } }
    state.state = "synchronized"
    state.practiceStart = practice
    assert(runtime.resumeAt(state))
    assert(coordinator.enter(state, entry))
    return state
end

function TestStoreTallyAndHistory.testATallyMismatchAtTheExitDesynchronizes()
    withCalc(function()
        local state = closing({ counted = 3, meta = 1 })
        lu.assertNil(coordinator.close(state, liveRun(3, 2), {}))
        lu.assertEquals(state.state, "desynchronized")
        lu.assertEquals(state.firstMismatch.checkpoint, "room-exit-conformance:rewardStoreTally")
        lu.assertEquals(state.firstMismatch.expected, { counted = 3, meta = 1 })
        lu.assertEquals(state.firstMismatch.observed, { counted = 3, meta = 2 })
    end)
end

function TestStoreTallyAndHistory.testAPracticeStartCountsFromItsFirstExit()
    withCalc(function()
        -- The stub history counts nothing; the plan counted 9 rooms before.
        local state = closing({ counted = 10, meta = 3 }, { phase = "checked" })
        lu.assertTrue(coordinator.close(state, liveRun(1, 0), {}))
        lu.assertEquals(state.rewardStoreTallyOffset, { counted = 9, meta = 3 })
        lu.assertEquals(state.room.readConformance("rewardStoreTally", liveRun(2, 1), {}, { counted = 11, meta = 4 }),
            { counted = 11, meta = 4 })
    end)
end

function TestStoreTallyAndHistory.testTheRunHistoryReadsThePublishedKeysAndEncounterDepths()
    local plan = assert(protocol.decode(fixtures.decode("surface-selene-hex-path.execution.json")))
    local exit
    for _, id in ipairs(plan.selectedOccurrenceIds) do
        local occurrence = plan.occurrencesById[id]
        local expected = occurrence.conformanceExpected and occurrence.conformanceExpected.runHistory
        if expected ~= nil and expected.useRecord.SpellDrop == 1 then exit = occurrence break end
    end
    lu.assertNotNil(exit, "the plan takes Selene's Hex")
    local expected = exit.conformanceExpected.runHistory
    -- Live records hold every key the run used; the plan publishes only those requirements read.
    local run = { LootTypeHistory = { UnmodeledLoot = 2 }, UseRecord = { ShipsSteeringWheel = 1 }, BiomeUseRecord = {},
        BiomeEncounterDepth = expected.biomeEncounterDepth, EncounterDepth = expected.routeEncounterDepth }
    for name, count in pairs(expected.lootTypeHistory) do
        if count > 0 then run.LootTypeHistory[name] = count end
    end
    for name, count in pairs(expected.useRecord) do if count > 0 then run.UseRecord[name] = count end end
    for name, count in pairs(expected.biomeUseRecord) do if count > 0 then run.BiomeUseRecord[name] = count end end
    local facts = { roomExitConformance = { facts = { { kind = "runHistory" } } },
        conformanceExpected = { runHistory = expected } }
    local function read(kind, value) return readers.read(kind, run, nil, value) end
    lu.assertTrue(proof.prove(facts, read))
    -- A second Hex the plan never took.
    run.UseRecord.SpellDrop = 2
    local ok, mismatch = proof.prove(facts, read)
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:runHistory")
    lu.assertEquals(mismatch.observed.useRecord.SpellDrop, 2)
    lu.assertEquals(text.difference(mismatch), "run records differ: UseRecord SpellDrop planned 1, found 2")
    run.UseRecord.SpellDrop = 1
    run.EncounterDepth = expected.routeEncounterDepth + 1
    local _, depthMismatch = proof.prove(facts, read)
    lu.assertNotNil(depthMismatch)
    lu.assertEquals(text.difference(depthMismatch), "run records differ: encounters planned "
        .. expected.routeEncounterDepth .. ", found " .. (expected.routeEncounterDepth + 1))
end

return TestStoreTallyAndHistory
