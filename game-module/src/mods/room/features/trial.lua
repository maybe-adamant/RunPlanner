-- Trial of the Gods. The plan steers only the pair the door offers; which god
-- the player takes stays the player's. The game records the pick as the
-- encounter's ChosenGodName once the taken god's screen closes, and the pick is
-- proved from that state, never from the order of contacts.
local trial = {}

local function encounter(nativeRoom)
    return type(nativeRoom) == "table" and type(nativeRoom.Encounter) == "table" and nativeRoom.Encounter or nil
end

-- The god the player took on entry; nil until the pick is made.
function trial.chosenGod(nativeRoom)
    local current = encounter(nativeRoom)
    return current and current.ChosenGodName or nil
end

-- Whether `name` is the god of the room's pair the plan leaves on entry, while
-- the pick is still open: no planned screen may claim that god's entry loot.
function trial.untakenEntryLoot(occurrence, nativeRoom, name)
    local overview = occurrence and occurrence.overview
    local gods = overview and overview.incomingReward and overview.incomingReward.gods
    if gods == nil or overview.takenGod == nil or name == overview.takenGod then return false end
    if encounter(nativeRoom) == nil or trial.chosenGod(nativeRoom) ~= nil then return false end
    return name == gods[1] or name == gods[2]
end

-- Once the pick is made it is the plan's taken god.
function trial.prove(occurrence, nativeRoom)
    local planned = occurrence and occurrence.overview and occurrence.overview.takenGod
    local chosen = trial.chosenGod(nativeRoom)
    if planned == nil or chosen == nil or chosen == planned then return true end
    return nil, { kind = "trialTakenGod", expected = planned, observed = chosen }
end

-- StartDevotionTest waits for the pick, records it and starts the fight.
function trial.attach(module, session, getState, report, room)
    module.hooks.wrap("StartDevotionTest", "run-planner-trial-pick", function(_, runtime, base, ...)
        local result = table.pack(base(...))
        local state = getState(runtime)
        local active = state and state.state == "synchronized" and room.current(state) or nil
        local nativeRoom = _G.CurrentRun and _G.CurrentRun.CurrentRoom
        if active ~= nil and type(nativeRoom) == "table"
            and nativeRoom.__runPlannerExecutionRoomId == active.occurrence.id then
            local proved, mismatch = trial.prove(active.occurrence, nativeRoom)
            if not proved then
                session.mismatch(state, mismatch)
                report(runtime)
            end
        end
        return table.unpack(result, 1, result.n)
    end)
end

return trial
