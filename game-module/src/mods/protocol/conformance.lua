-- Resolve named room-exit conformance facts against an already-expanded
-- diagnostic state. The diagnostic decoder owns sparse-frame validation; this
-- module owns only the fact-kind-to-state projection.
local p = type(import) == "function" and import("mods/protocol/primitives.lua")
    or require("mods.protocol.primitives")
local modeledTraits = type(import) == "function" and import("modeled_traits.lua") or require("modeled_traits")

local conformance = {}

-- Traits judged as one full set: the modeled universe minus those the game
-- removes in combat. Every other trait is judged by its own family.
local tracked = {}
for _, key in ipairs(modeledTraits.traits) do
    if not modeledTraits.removedInCombat[key] then tracked[key] = true end
end

function conformance.trackedTrait(key) return tracked[key] == true end

local function inventoryTrait(row)
    local projected = { traitKey = row.traitKey }
    if row.rarity ~= nil then projected.rarity = row.rarity end
    if row.level ~= nil then projected.level = row.level end
    if row.hammerRank ~= nil then projected.hammerRank = row.hammerRank end
    return projected
end

-- The live tracked set must equal the frame's tracked rows; `absent` names only
-- untracked traits proved gone, as tracked extras already differ in `present`.
local function heldTraits(equipped, absentKeys)
    local present, held = {}, {}
    for _, row in ipairs(equipped) do
        if type(row) ~= "table" or type(row.traitKey) ~= "string" then return nil end
        held[row.traitKey] = true
        if tracked[row.traitKey] then present[#present + 1] = inventoryTrait(row) end
    end
    local absent, seen = {}, {}
    for _, key in ipairs(absentKeys or {}) do
        if not tracked[key] and not held[key] and not seen[key]
            and not modeledTraits.removedInCombat[key] then
            absent[#absent + 1], seen[key] = key, true
        end
    end
    table.sort(present, function(left, right) return left.traitKey < right.traitKey end)
    table.sort(absent)
    return { present = present, absent = absent }
end

local function equippedRows(frame)
    local traits = type(frame) == "table" and frame.traits or nil
    return type(traits) == "table" and type(traits.equipped) == "table" and traits.equipped or nil
end

-- A room exit proves its exit frame's full set; untracked traits its entry held
-- and its exit does not stay proved gone.
local function traitInventoryExpected(frames, asserted)
    local entry = equippedRows(frames and frames.roomEntered)
    local exit = equippedRows(frames and frames.beforeRoomExit)
    if exit == nil then return nil end
    local gone = {}
    for _, row in ipairs(entry or {}) do
        if type(row) == "table" then gone[#gone + 1] = row.traitKey end
    end
    for _, key in ipairs(asserted or {}) do gone[#gone + 1] = key end
    return heldTraits(exit, gone)
end

-- The value at a path of nested frame fields, or nil when any is absent.
local function field(state, ...)
    local value = state
    for _, key in ipairs({ ... }) do
        if type(value) ~= "table" then return nil end
        value = value[key]
    end
    return value
end

local function sorted(values, key)
    if type(values) ~= "table" then return nil end
    local result = {}
    for index, value in ipairs(values) do result[index] = value end
    table.sort(result, key and function(left, right) return left[key] < right[key] end or nil)
    return result
end

local function chaosKeys(state)
    local chaos = field(state, "chaos")
    if type(chaos) ~= "table" then return nil end
    local active, matured = {}, {}
    for index, row in ipairs(chaos.active or {}) do
        active[index] = {
            curseKey = row.curseKey, blessingKey = row.blessingKey, rarity = row.rarity,
            clock = row.clock, remaining = row.remaining,
        }
    end
    for index, row in ipairs(chaos.matured or {}) do
        matured[index] = { blessingKey = row.blessingKey, rarity = row.rarity }
    end
    return { active = active, matured = matured }
end

local function chaosValues(state)
    local chaos = field(state, "chaos")
    if type(chaos) ~= "table" then return nil end
    local active, matured = {}, {}
    for index, row in ipairs(chaos.active or {}) do
        active[index] = {
            curseKey = row.curseKey, curseValues = row.curseValues, blessingValues = row.blessingValues,
        }
    end
    for index, row in ipairs(chaos.matured or {}) do
        matured[index] = { blessingKey = row.blessingKey, blessingValues = row.blessingValues }
    end
    return { active = active, matured = matured }
end

-- Held keepsakes by name with rank and slot; counters are proved by keepsakeEffects.
local function keepsakeRanks(state)
    local held = field(state, "keepsakes", "held")
    if type(held) ~= "table" then return nil end
    local rows = {}
    for index, row in ipairs(held) do
        rows[index] = { name = row.name, rarity = row.rarity, slotted = row.slotted == true }
    end
    return sorted(rows, "name")
end

-- A card Barren holds unequipped has no trait, so its rarity is not observable.
local function arcana(state)
    local active, artificer = field(state, "arcana", "active"), field(state, "artificer")
    if type(active) ~= "table" or artificer == nil then return nil end
    local cards = {}
    for index, card in ipairs(active) do
        cards[index] = {
            key = card.key, temporary = card.origin == "temporary", held = card.held,
            rarity = card.held and card.rarity or nil,
        }
    end
    local result = { cards = sorted(cards, "key") }
    if not p.json.isNull(artificer) then
        result.artificer = { usedCount = artificer.usedCount, remainingCount = artificer.remainingCount }
    end
    return result
end

local function vows(state)
    local ranks, banned = field(state, "vows"), field(state, "traits", "bannedTraitKeys")
    if type(ranks) ~= "table" or type(banned) ~= "table" then return nil end
    return {
        configuredRanks = ranks.configuredRanks, effectiveRanks = ranks.effectiveRanks,
        disabledKeys = sorted(ranks.disabledKeys), bannedTraitKeys = sorted(banned),
    }
end

local function hexNodes(state)
    local nodes = field(state, "hexNodes")
    if type(nodes) ~= "table" then return nil end
    return { nodes = nodes.nodes, investedNodes = sorted(nodes.investedNodes) }
end

-- Pending Hermes orders as an order-insensitive multiset of item and remaining
-- uses. A module-internal check, not a published fact kind.
local function hermesDeliveries(state)
    local rows = field(state, "retainedEffects", "hermesShrineDeliveries")
    if type(rows) ~= "table" then return nil end
    local orders = {}
    for index, row in ipairs(rows) do orders[index] = row.rewardType .. ":" .. row.remainingUses end
    table.sort(orders)
    return orders
end

conformance.hermesDeliveriesExpected = hermesDeliveries

-- The gods the run has interacted with, as native god-cap and god-pool
-- eligibility count them. A module-internal check, not a published fact kind.
local function interactedGods(state)
    return sorted(field(state, "godPool", "acquiredSourceKeys"))
end

-- The run's loot and use records at the published keys, and its encounter depths.
local function runHistory(state)
    local records, counters = field(state, "runHistory"), field(state, "counters")
    if type(records) ~= "table" or type(counters) ~= "table" then return nil end
    return {
        lootTypeHistory = records.lootTypeHistory, useRecord = records.useRecord,
        biomeUseRecord = records.biomeUseRecord,
        biomeEncounterDepth = counters.biomeEncounterDepth, routeEncounterDepth = counters.routeEncounterDepth,
    }
end

conformance.runHistoryExpected = runHistory

local readers = {
    elementCounts = function(state) return field(state, "traits", "elements") end,
    steadyGrowth = function(state) return field(state, "retainedEffects", "steadyGrowth") end,
    chaos = chaosKeys,
    keepsakeEffects = function(state) return field(state, "retainedEffects", "keepsakes") end,
    rewardPriorities = function(state) return field(state, "rewardPriorities") end,
    pathOfStars = function(state) return field(state, "hexProgress") end,
    forfeit = function(state) return field(state, "forfeit") end,
    stygianWell = function(state) return field(state, "retainedEffects", "stygianWell") end,
    keepsakes = keepsakeRanks,
    equipment = function(state) return field(state, "equipment") end,
    arcana = arcana,
    vows = vows,
    chaosValues = chaosValues,
    hexNodes = hexNodes,
    fieldsMaxDoorsRolled = function(state) return field(state, "counters", "fieldsMaxDoorsRolled") end,
    rewardStoreTally = function(state) return field(state, "rewardStoreTally") end,
    runHistory = runHistory,
    traitInventory = traitInventoryExpected,
}

conformance.admissionKinds = {
    "traitInventory", "elementCounts", "steadyGrowth", "chaos", "keepsakeEffects",
    "rewardPriorities", "pathOfStars", "forfeit", "stygianWell",
    "keepsakes", "equipment", "arcana", "vows", "chaosValues", "hexNodes", "hermesDeliveries",
    "interactedGods",
}

local function traitInventoryEntryExpected(entry)
    local equipped = equippedRows(entry)
    return equipped and heldTraits(equipped) or nil
end

local function admissionStateValue(entry, kind)
    if kind == "traitInventory" then return traitInventoryEntryExpected(entry) end
    if kind == "hermesDeliveries" then return hermesDeliveries(entry) end
    if kind == "interactedGods" then return interactedGods(entry) end
    return readers[kind](entry)
end

-- A Hub departure proves its frame's full tracked set.
function conformance.hubDepartureExpected(departure)
    return { traitInventory = traitInventoryEntryExpected(departure) }
end

function conformance.admissionExpected(value)
    local entry = value and value.roomEntered or value
    if type(entry) ~= "table" then return nil, "admission self-check requires a complete run-state frame" end
    local expected = {}
    for _, kind in ipairs(conformance.admissionKinds) do
        local projected = admissionStateValue(entry, kind)
        if projected == nil then
            return nil, "admission self-check requires frame section " .. kind
        end
        expected[kind] = projected
    end
    return expected
end

-- The plan's compared stores, each with the reward types both sides count alike.
function conformance.rewardStoreComparison(value, label)
    local stores, storesError = p.arr(value, label, 32)
    if not stores then return nil, storesError end
    local seenStores = {}
    for index, entry in ipairs(stores) do
        local storeLabel = label .. "[" .. index .. "]"
        local store, storeError = p.exact(entry, { "name", "rewardTypes" }, {}, storeLabel)
        if not store then return nil, storeError end
        if not p.str(store.name, storeLabel .. ".name") or seenStores[store.name] then
            return p.fail(storeLabel .. " has an invalid or duplicate name")
        end
        seenStores[store.name] = true
        local types, typesError = p.strings(store.rewardTypes, storeLabel .. ".rewardTypes", 64)
        if not types then return nil, typesError end
        if #types == 0 then return p.fail(storeLabel .. ".rewardTypes must be nonempty") end
        local seen = {}
        for _, rewardType in ipairs(types) do
            if seen[rewardType] then return p.fail(storeLabel .. ".rewardTypes must be distinct") end
            seen[rewardType] = true
        end
    end
    return stores
end

-- Each compared store the frame carries, with its remaining counts; a store
-- that differs by planned branch is left out of the frame and so not compared.
function conformance.rewardStoresExpected(comparison, frame)
    local counts = {}
    for _, row in ipairs(field(frame, "rewardStores") or {}) do counts[row.name] = row.remainingEntryCounts end
    local expected, any = {}, false
    for _, store in ipairs(comparison or {}) do
        if counts[store.name] ~= nil then
            expected[store.name] = { rewardTypes = store.rewardTypes, remainingEntryCounts = counts[store.name] }
            any = true
        end
    end
    return any and expected or nil
end

-- Per store, the frame's remaining counts summed by reward type over the native
-- declaration; nil when the declaration does not align with the frame.
function conformance.rewardStoreCounts(expected, declarations)
    local result = {}
    for name, store in pairs(expected) do
        local declared = declarations and declarations[name]
        if type(declared) ~= "table" or #declared ~= #store.remainingEntryCounts then return nil, name end
        local compared, counts = {}, {}
        for _, rewardType in ipairs(store.rewardTypes) do compared[rewardType], counts[rewardType] = true, 0 end
        for index, entry in ipairs(declared) do
            local rewardType = type(entry) == "table" and entry.Name or nil
            if compared[rewardType] then counts[rewardType] = counts[rewardType] + store.remainingEntryCounts[index] end
        end
        result[name] = counts
    end
    return result
end

-- Every published fact's expected value. The full tracked trait set is
-- expected at every exit with a frame, whether or not its fact is published.
function conformance.resolve(value, state, label)
    local record, errorMessage = p.exact(value, { "facts" }, {}, label)
    if not record then return nil, errorMessage end
    local facts, factsError = p.arr(record.facts, label .. ".facts")
    if not facts then return nil, factsError end
    local exitState = state and state.beforeRoomExit or state
    local expected, asserted, inventoryLabel = {}, {}, nil
    for index, factValue in ipairs(facts) do
        local factLabel = label .. ".facts[" .. index .. "]"
        local inventory = type(factValue) == "table" and factValue.kind == "traitInventory"
        local fact, factError = p.exact(factValue, { "kind" }, inventory and { "absentTraitKeys" } or {}, factLabel)
        if not fact then return nil, factError end
        if not readers[fact.kind] or expected[fact.kind] ~= nil or (inventory and inventoryLabel ~= nil) then
            return p.fail(label .. " has unsupported or duplicate conformance fact")
        end
        if inventory then
            inventoryLabel = factLabel
        else
            expected[fact.kind] = readers[fact.kind](exitState)
            if expected[fact.kind] == nil then
                return p.fail(factLabel .. " requires complete diagnostic frames")
            end
        end
        if fact.absentTraitKeys ~= nil then
            -- Traits asserted absent beyond the frames join the proved absences.
            local keys, keysError = p.strings(fact.absentTraitKeys, factLabel .. ".absentTraitKeys")
            if not keys then return nil, keysError end
            if #keys == 0 then return p.fail(factLabel .. ".absentTraitKeys must be nonempty") end
            local seen = {}
            for _, key in ipairs(keys) do
                if seen[key] then return p.fail(factLabel .. ".absentTraitKeys must be distinct") end
                seen[key], asserted[#asserted + 1] = true, key
            end
        end
    end
    local inventory = traitInventoryExpected(state, asserted)
    if inventory == nil and inventoryLabel ~= nil then
        return p.fail(inventoryLabel .. " requires complete diagnostic frames")
    end
    expected.traitInventory = inventory
    return expected
end

return conformance
