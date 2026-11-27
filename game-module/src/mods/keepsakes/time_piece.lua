-- Time Piece goldifies: the pickups each native room turned to gold, by name.
-- `GoldifyPresentation` has one caller, the SpecialInteract goldify of a
-- `CanGoldifyReward` target (GiftLogic.lua), just before it destroys it.
local timePiece = {}

local FIELD = "__runPlannerGoldified"

-- How many pickups named `name` the room has goldified.
function timePiece.goldified(nativeRoom, name)
    local record = type(nativeRoom) == "table" and nativeRoom[FIELD] or nil
    return type(record) == "table" and record[name] or 0
end

function timePiece.attach(module)
    module.hooks.wrap("GoldifyPresentation", "run-planner-time-piece-goldify", function(_, _, base, source, ...)
        local nativeRoom = _G.CurrentRun and _G.CurrentRun.CurrentRoom
        local name = type(source) == "table" and source.Name or nil
        if type(nativeRoom) == "table" and type(name) == "string" then
            nativeRoom[FIELD] = nativeRoom[FIELD] or {}
            nativeRoom[FIELD][name] = (nativeRoom[FIELD][name] or 0) + 1
        end
        return base(source, ...)
    end)
end

return timePiece
