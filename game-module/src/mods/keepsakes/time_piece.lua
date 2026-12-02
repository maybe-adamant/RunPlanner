-- Time Piece goldify. `GoldifyPresentation` has one caller, the SpecialInteract
-- goldify of a `CanGoldifyReward` target (GiftLogic.lua), after the target is
-- made unusable and just before it is destroyed; that completes the pickup's
-- planned goldify acquisition.
local reachedPickup = type(import) == "function" and import("mods/room/timeline/acquisitions/reached_pickup.lua")
    or require("mods.room.timeline.acquisitions.reached_pickup")

local timePiece = {}

function timePiece.attach(module, session, getState, report, room)
    module.hooks.wrap("GoldifyPresentation", "run-planner-time-piece-goldify", function(_, runtime, base, source, ...)
        local state = getState(runtime)
        local current = room.current(state)
        local handle = current and reachedPickup.goldifyHandle(state, room, current, source) or nil
        if handle ~= nil then
            session.complete(state, handle)
            report(runtime)
        end
        return base(source, ...)
    end)
end

return timePiece
