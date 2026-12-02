-- Which planned acquisition roles a reached pickup stands for, read before the
-- player disposes of it: the owner bound to the object, a Fields cage's own
-- reward, or else the ready, unserved owners naming the object's game name.
local json = type(import) == "function" and import("mods/protocol/json.lua") or require("mods.protocol.json")
local fields = type(import) == "function" and import("mods/room/features/fields.lua")
    or require("mods.room.features.fields")

local reached = {}

local function nativeName(native)
    return type(native) == "table" and (native.Name or native.ItemName or native.LootName) or nil
end

-- A cage acquisition's source owner ends with ["cages", <slot key>].
local function cageSlotOf(transaction)
    local source = type(transaction.sourceOwner) == "string" and json.decode(transaction.sourceOwner) or nil
    if type(source) ~= "table" or not json.isArray(source) or source[#source - 1] ~= "cages" then return nil end
    return source[#source]
end

local function boundRoles(payload, gameName)
    local transaction = payload and payload.transaction
    if type(transaction) ~= "table" then return {} end
    local detail = payload.detail
    if type(detail) == "table" and detail.gameName == gameName then
        return { { owner = transaction.owner, role = detail } }
    end
    local result = {}
    for _, role in ipairs(transaction.roles or {}) do
        if role.gameName == gameName then result[#result + 1] = { owner = transaction.owner, role = role } end
    end
    return result
end

-- `{ exact = boolean, handle = bound handle or nil, roles = { { owner, role, ready } } }`.
-- An exact answer names the object's own owner; otherwise `roles` holds only
-- ready pool owners. `room` is the coordinator.
function reached.roles(state, room, current, native)
    local name = nativeName(native)
    if current == nil or name == nil then return { exact = false, roles = {} } end
    local handle = room.bound(state, current, native)
    if handle ~= nil then
        return { exact = true, handle = handle, roles = boundRoles(room.peek(state, handle), name) }
    end
    local open = room.openRoles(state, name)
    local mapState = _G.MapState
    local slotKey = fields.cageSlotHolding(current.occurrence, native.ObjectId,
        type(mapState) == "table" and mapState.ActiveObstacles or nil)
    if slotKey ~= nil then
        local result = {}
        for _, entry in ipairs(open) do
            local transaction = current.occurrence.transactionsByOwner[entry.owner]
            if transaction ~= nil and cageSlotOf(transaction) == slotKey then result[#result + 1] = entry end
        end
        return { exact = true, roles = result }
    end
    local result = {}
    for _, entry in ipairs(open) do
        if entry.ready then result[#result + 1] = entry end
    end
    return { exact = false, roles = result }
end

-- The handle of the planned goldify the Time Piece serves by destroying
-- `native`: its exact owner when that owner goldifies it, else the first
-- ready pool owner that does. Nil when no planned goldify takes it.
function reached.goldifyHandle(state, room, current, native)
    local found = reached.roles(state, room, current, native)
    for _, entry in ipairs(found.roles) do
        if entry.role.disposition == "goldify" then
            if found.handle ~= nil then return found.handle end
            return room.resolve(state, current, { kind = "owner", owner = entry.owner })
        end
    end
    return nil
end

return reached
