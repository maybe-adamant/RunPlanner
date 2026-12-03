-- luacheck: globals TestTrial
-- The player's Trial pick is proved from the god the game records, never forced.
local lu = require("luaunit")
local trial = require("mods.room.features.trial")

TestTrial = {}

local occurrence = {
    id = "trial",
    overview = {
        incomingReward = { rewardType = "Devotion", gods = { "AresUpgrade", "HephaestusUpgrade" } },
        takenGod = "AresUpgrade",
    },
}

function TestTrial.testThePickIsProvedOnceTheGameRecordsIt()
    local nativeRoom = { Encounter = {} }
    lu.assertTrue(trial.prove(occurrence, nativeRoom))
    nativeRoom.Encounter.ChosenGodName = "AresUpgrade"
    lu.assertTrue(trial.prove(occurrence, nativeRoom))
    nativeRoom.Encounter.ChosenGodName = "HephaestusUpgrade"
    local proved, mismatch = trial.prove(occurrence, nativeRoom)
    lu.assertNil(proved)
    lu.assertEquals(mismatch, { kind = "trialTakenGod", expected = "AresUpgrade", observed = "HephaestusUpgrade" })
    -- A room that takes no god proves nothing.
    lu.assertTrue(trial.prove({ overview = { incomingReward = occurrence.overview.incomingReward } }, nativeRoom))
end

-- Only the god the plan leaves, while the pick is open, is kept from planned screens.
function TestTrial.testOnlyTheUntakenGodsEntryLootStaysNative()
    local nativeRoom = { Encounter = {} }
    lu.assertTrue(trial.untakenEntryLoot(occurrence, nativeRoom, "HephaestusUpgrade"))
    lu.assertFalse(trial.untakenEntryLoot(occurrence, nativeRoom, "AresUpgrade"))
    lu.assertFalse(trial.untakenEntryLoot(occurrence, nativeRoom, "ZeusUpgrade"))
    -- After the pick, the remaining god's respawn is the plan's to claim.
    nativeRoom.Encounter.ChosenGodName = "AresUpgrade"
    lu.assertFalse(trial.untakenEntryLoot(occurrence, nativeRoom, "HephaestusUpgrade"))
end

-- StartDevotionTest reports a pick of the other god as the session's mismatch.
function TestTrial.testAPickOfTheOtherGodIsReportedAfterTheGameRecordsIt()
    local callbacks = {}
    local module = { hooks = { wrap = function(name, _, callback) callbacks[name] = callback end } }
    local mismatches, reports = {}, 0
    local session = { mismatch = function(_, record) mismatches[#mismatches + 1] = record end }
    local state = { state = "synchronized" }
    local room = { current = function() return { occurrence = occurrence } end }
    trial.attach(module, session, function() return state end, function() reports = reports + 1 end, room)
    local prior = _G.CurrentRun
    local nativeRoom = { __runPlannerExecutionRoomId = "trial", Encounter = {} }
    _G.CurrentRun = { CurrentRoom = nativeRoom }
    local ok, err = pcall(function()
        callbacks.StartDevotionTest(nil, {}, function(encounter) encounter.ChosenGodName = "AresUpgrade" end,
            nativeRoom.Encounter)
        lu.assertEquals(mismatches, {})
        callbacks.StartDevotionTest(nil, {}, function(encounter) encounter.ChosenGodName = "HephaestusUpgrade" end,
            nativeRoom.Encounter)
        lu.assertEquals(mismatches, { { kind = "trialTakenGod", expected = "AresUpgrade", observed = "HephaestusUpgrade" } })
        lu.assertEquals(reports, 1)
    end)
    _G.CurrentRun = prior
    if not ok then error(err, 0) end
end
