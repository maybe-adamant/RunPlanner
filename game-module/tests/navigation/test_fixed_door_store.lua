-- luacheck: globals TestFixedDoorStore
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local decoder = require("mods.protocol.decoder")
local navigation = require("mods.navigation.hooks")
local routeSession = require("mods.route.session")
local support = require("tests.harness.hook_composition")
local capture, stub = support.capture, support.stub

TestFixedDoorStore = {}

local GLOBALS = { "MapState", "game", "CurrentRun", "CollapseTableOrdered" }

-- The fg fixture's G Preboss, whose fixed boss door rolls its store.
local function preboss(plan)
    for index, id in ipairs(plan.selectedOccurrenceIds) do
        local occurrence = plan.occurrencesById[id]
        if occurrence.doors.kind == "fixed" and occurrence.doors.resolvedSharedRewardStoreKey ~= nil then
            return index, occurrence
        end
    end
end

-- Leaves the Preboss with StartRoom's own roll (RoomLogic.lua:1179) set to `rolled`;
-- `afterwards` stands for a later write to the cursor before the room is left.
local function unlock(rolled, afterwards)
    local plan = assert(decoder.decode(fixtures.decode("fg.execution.json")))
    local index, source = preboss(plan)
    local module, _, callbacks = capture()
    local state = { state = "synchronized", plan = plan, route = assert(routeSession.newAt(plan, index)) }
    assert(routeSession.enter(state.route, source.id, source.gameName))
    local mismatches = {}
    local session = stub()
    session.mismatch = function(_, errorValue)
        mismatches[#mismatches + 1] = errorValue
        state.state = "desynchronized"
    end
    local scope = navigation.attach(module, session, function() return state end, function() end,
        routeSession, { checkpoint = function() return true end, window = function() return true end })
    local run = { NextRewardStoreName = rolled, CurrentRoom = { Name = source.gameName } }
    local offered = { { ObjectId = 1 } }
    local prior = {}
    for _, key in ipairs(GLOBALS) do prior[key] = _G[key] end
    _G.CurrentRun, _G.MapState = run, { OfferedExitDoors = offered }
    _G.CollapseTableOrdered = function(values) return values end
    _G.game = { RoomData = { [source.doors.target.gameName] = { Name = source.doors.target.gameName } } }
    local ok, err = pcall(function()
        -- Native DoUnlockRoomExits: the boss room takes the cursor's store (RoomLogic.lua:3880, 3956)
        -- and its forced drop, the published required reward.
        local boss = plan.occurrencesById[source.doors.target.id]
        callbacks.DoUnlockRoomExits(nil, {}, function(currentRun)
            offered[1].Room = { Name = source.doors.target.gameName, RewardStoreName = currentRun.NextRewardStoreName,
                ChosenRewardType = boss.overview.requiredReward.consumableKey }
        end, run, run.CurrentRoom)
    end)
    if afterwards ~= nil then run.NextRewardStoreName = afterwards end
    local proved, errorValue
    if ok then proved, errorValue = scope.proveOutgoingDoors(state, run) end
    for _, key in ipairs(GLOBALS) do _G[key] = prior[key] end
    if not ok then error(err, 0) end
    return { source = source, door = offered[1], proved = proved, errorValue = errorValue, mismatches = mismatches }
end

function TestFixedDoorStore.testTheBossDoorTakesThePlannedStoreWhateverStartRoomRolled()
    local result = unlock("MetaProgress")
    lu.assertEquals(result.source.doors.resolvedSharedRewardStoreKey, "RunProgress")
    lu.assertEquals(result.door.Room.RewardStoreName, "RunProgress")
    lu.assertEquals(result.mismatches, {})
    lu.assertTrue(result.proved, result.errorValue)
end

function TestFixedDoorStore.testACursorLeftOnAnotherStoreFailsTheExitProof()
    local result = unlock("RunProgress", "MetaProgress")
    lu.assertNil(result.proved)
    lu.assertEquals(result.errorValue.kind, "sharedRewardStore")
    lu.assertEquals(result.errorValue.expected, "RunProgress")
    lu.assertEquals(result.errorValue.observed, "MetaProgress")
end
