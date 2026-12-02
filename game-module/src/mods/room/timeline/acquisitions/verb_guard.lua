-- Verb guard: while its option is on, a reached pickup refuses the inputs its
-- planned verb does not use. Use, Gift (Artificer transform) and
-- SpecialInteract (Time Piece goldify) are separate controls; Gift and
-- SpecialInteract read CanReceiveGift and CanGoldifyReward, which also decide
-- their prompts. A conversion that is not natively possible now never blocks.
local reachedPickup = type(import) == "function" and import("mods/room/timeline/acquisitions/reached_pickup.lua")
    or require("mods.room.timeline.acquisitions.reached_pickup")

local guard = {}

local VERBS = { normal = "collect", artificer = "transform", goldify = "goldify" }

-- The verb every planned role for `native` agrees on, or nil.
function guard.plannedVerb(state, room, current, native)
    local verb
    for _, entry in ipairs(reachedPickup.roles(state, room, current, native).roles) do
        local roleVerb = VERBS[entry.role.disposition]
        if roleVerb == nil or (verb ~= nil and roleVerb ~= verb) then return nil end
        verb = roleVerb
    end
    return verb
end

-- The live object for an id: prompts may hand the gates a shallow copy.
local function objectById(id)
    if id == nil then return nil end
    local mapState = _G.MapState
    local obstacles = type(mapState) == "table" and mapState.ActiveObstacles or nil
    local loot = _G.LootObjects
    return type(obstacles) == "table" and obstacles[id] or type(loot) == "table" and loot[id] or nil
end

local function canonical(target)
    return type(target) == "table" and objectById(target.ObjectId) or target
end

-- `enabled()` reads the option.
function guard.attach(module, getState, room, enabled)
    -- A gate asked for its native answer runs unguarded.
    local native = false
    -- Objects whose Use was refused before its use function runs.
    local refused = setmetatable({}, { __mode = "k" })

    local function nativeGate(name, target)
        local prior = native
        native = true
        local ok, result = pcall(_G[name], target)
        native = prior
        if not ok then error(result, 0) end
        return result
    end

    local function possible(verb, target)
        if verb == "transform" then return nativeGate("CanReceiveGift", target) and true or false end
        if verb == "goldify" then return nativeGate("CanGoldifyReward", target) and true or false end
        return true
    end

    -- Whether `verb` must be refused on `target`, planned another, possible way.
    local function refuses(runtime, verb, target)
        if native or type(target) ~= "table" or not enabled() then return false end
        local state = getState(runtime)
        local current = room.current(state)
        if current == nil then return false end
        local object = canonical(target)
        local planned = guard.plannedVerb(state, room, current, object)
        return planned ~= nil and planned ~= verb and possible(planned, object)
    end

    module.hooks.wrap("CanReceiveGift", "run-planner-verb-guard-gift", function(_, runtime, base, target, ...)
        local result = base(target, ...)
        if result and refuses(runtime, "transform", target) then return false end
        return result
    end)

    module.hooks.wrap("CanGoldifyReward", "run-planner-verb-guard-goldify", function(_, runtime, base, target, ...)
        local result = base(target, ...)
        if result and refuses(runtime, "goldify", target) then return false end
        return result
    end)

    -- OnUsed records a consumable's use before its use function; a refused
    -- collect records nothing, since use records gate later rewards.
    module.hooks.wrap("RecordUse", "run-planner-verb-guard-record", function(_, runtime, base, id, name, ...)
        local target = objectById(id)
        if target ~= nil then
            refused[target] = nil
            if not target.ManualRecordUse and target.OnUsedFunctionName == "UseConsumableItem"
                and refuses(runtime, "collect", target) then
                refused[target] = true
                return
            end
        end
        return base(id, name, ...)
    end)

    module.hooks.wrap("UseConsumableItem", "run-planner-verb-guard-consumable", function(_, runtime, base,
        item, ...)
        if type(item) == "table" and refused[item] then
            refused[item] = nil
            return false
        end
        -- A consumable recording its own use does so inside this function.
        if type(item) == "table" and item.ManualRecordUse and refuses(runtime, "collect", item) then return false end
        return base(item, ...)
    end)

    -- Loot records its use inside UseLoot, so refusing here records nothing.
    module.hooks.wrap("UseLoot", "run-planner-verb-guard-loot", function(_, runtime, base, usee, ...)
        if refuses(runtime, "collect", usee) then return false end
        return base(usee, ...)
    end)
end

return guard
