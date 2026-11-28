-- Pure checkpoint proof over the planner-published conformance facts. Native
-- observation is injected so this module owns comparison without owning hooks.
local conformance = type(import) == "function" and import("mods/protocol/conformance.lua")
    or require("mods.protocol.conformance")

local proof = {}

local function equal(left, right)
    if type(left) ~= type(right) then return false end
    -- Native operand transforms such as (1 + bonus) - 1 introduce roundoff.
    -- Compare values without rounding either ledger; NaN/infinity fail here too.
    if type(left) == "number" then return math.abs(left - right) <= 1e-9 end
    if type(left) ~= "table" then return left == right end
    for key, value in pairs(left) do if not equal(value, right[key]) then return false end end
    for key in pairs(right) do if left[key] == nil then return false end end
    return true
end

function proof.compare(checkpoint, expected, observed)
    if expected == nil or observed == nil or not equal(expected, observed) then
        return nil, {
            checkpoint = checkpoint,
            expected = expected,
            observed = observed,
        }
    end
    return true
end

local function keepsakeCheckpoint(value, requireActivation, expected)
    if type(value) ~= "table" then return value end
    local result = {}
    for key, entry in pairs(value) do result[key] = entry end
    -- Athena acquisition is proved by trait inventory, not keepsake-use bookkeeping.
    result.gorgon = nil
    result.figLeaf = nil
    if requireActivation then
        result.figLeaf = {
            activatedThisBiome = expected or
                (type(value.figLeaf) == "table" and value.figLeaf.activatedThisBiome == true),
        }
    end
    return result
end

function proof.compareKeepsakes(checkpoint, expected, observed, requireActivation)
    return proof.compare(checkpoint,
        keepsakeCheckpoint(expected, requireActivation, true),
        keepsakeCheckpoint(observed, requireActivation, false))
end

function proof.prove(occurrence, read)
    -- The full tracked trait set is proved at every exit with a frame, its
    -- fact published or not, so an unplanned boon stops the plan where it was taken.
    local kinds = {}
    if occurrence.conformanceExpected and occurrence.conformanceExpected.traitInventory ~= nil then
        kinds[1] = "traitInventory"
    end
    for _, fact in ipairs((occurrence.roomExitConformance or {}).facts or {}) do
        if fact.kind ~= "traitInventory" then kinds[#kinds + 1] = fact.kind end
    end
    for _, kind in ipairs(kinds) do
        local fact = { kind = kind }
        local expected = occurrence.conformanceExpected and occurrence.conformanceExpected[fact.kind]
        local observed = type(read) == "function" and read(fact.kind, expected) or nil
        local compare = proof.compare
        local requireActivation = false
        if fact.kind == "keepsakeEffects" then
            compare = proof.compareKeepsakes
            for _, phase in ipairs((occurrence.overview or {}).encounterPhases or {}) do
                requireActivation = requireActivation or phase.figLeafSkip == true
            end
        end
        local ok, mismatch = compare(
            "room-exit-conformance:" .. fact.kind,
            expected,
            observed,
            requireActivation
        )
        if not ok then return nil, mismatch end
    end
    -- The plan's stores are checked at every exit from the frame, so an unplanned
    -- draw stops the plan in the room it was made. Counts are summed by reward
    -- type over the native declaration on both sides.
    if occurrence.rewardStoresExpected ~= nil then
        local stores = type(read) == "function" and read("rewardStores", occurrence.rewardStoresExpected) or nil
        local ok, mismatch = proof.compare("room-exit-conformance:rewardStores",
            stores and stores.expected, stores and stores.observed)
        if not ok then return nil, mismatch end
    end
    -- Pending Hermes orders are checked at every exit from the frame, so an
    -- unplanned purchase stops the plan in the room it was made.
    local frame = occurrence.diagnostics and occurrence.diagnostics.beforeRoomExit
    local deliveries = frame and conformance.hermesDeliveriesExpected(frame)
    if deliveries ~= nil then
        local observed = type(read) == "function" and read("hermesDeliveries", deliveries) or nil
        local ok, mismatch = proof.compare("room-exit-conformance:hermesDeliveries", deliveries, observed)
        if not ok then return nil, mismatch end
    end
    return true
end

return proof
