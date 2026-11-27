-- Whether a guide row's action is done, read from the outcome it leaves in
-- native state (or its completed transaction), never from the order of contacts.
local rewards = type(import) == "function" and import("mods/navigation/rewards.lua")
    or require("mods.navigation.rewards")
local rerolls = type(import) == "function" and import("mods/navigation/rerolls.lua")
    or require("mods.navigation.rerolls")
local fields = type(import) == "function" and import("mods/room/features/fields.lua")
    or require("mods.room.features.fields")
local lockedDoors = type(import) == "function" and import("mods/room/features/locked_doors.lua")
    or require("mods.room.features.locked_doors")
local challengeSwitch = type(import) == "function" and import("mods/room/features/challenge_switch.lua")
    or require("mods.room.features.challenge_switch")
local eris = type(import) == "function" and import("mods/room/timeline/encounters/eris.lua")
    or require("mods.room.timeline.encounters.eris")
local routeSession = type(import) == "function" and import("mods/route/session.lua")
    or require("mods.route.session")
local timePiece = type(import) == "function" and import("mods/keepsakes/time_piece.lua")
    or require("mods.keepsakes.time_piece")
local nativeBindings = type(import) == "function" and import("mods/native_bindings.lua")
    or require("mods.native_bindings")

local progress = {}

local SHRINE_SLOTS = { "initial:first", "initial:secondLeft", "initial:secondRight" }
-- The screen whose panel rerolls the native room counts in `SpentRerolls`, one per press.
local REROLL_SCREENS = { stygianWell = "WellShop", purgingPool = "SellTraits" }
local WELL_SLOTS = { "healing", "secondLeft", "secondRight" }

local function travelDeal(row)
    local origin = row.qualifiers.origin
    return origin ~= nil and origin.kind == "travelDeal"
end

-- A Hermes Shrine purchase or rush row's generation key; nil for any other row.
-- A Shrine row joins no transaction, which tells it from a World Shop purchase.
function progress.shrineGeneration(occurrence, row)
    if row.transactionOwner ~= nil or row.subject.kind ~= "reward" then return nil end
    local overview = occurrence and occurrence.overview
    if row.verb ~= "rush" and (row.verb ~= "buy" or overview == nil or overview.hermesShrine == nil) then
        return nil
    end
    if travelDeal(row) then return "travelDealRefill" end
    return SHRINE_SLOTS[row.qualifiers.slot]
end

-- A Stygian Well purchase row's generation key; nil for any other row.
function progress.wellGeneration(occurrence, row)
    if row.verb ~= "buy" or row.subject.kind ~= "shopItem" then return nil end
    if travelDeal(row) then return "travelDealRefill" end
    local slot = WELL_SLOTS[row.qualifiers.slot]
    if slot == nil then return nil end
    local roll = row.qualifiers.roll
    if roll == nil then return "initial:" .. slot end
    local well = occurrence and occurrence.overview and occurrence.overview.stygianWell
    local reroll = well and well.rerolls and well.rerolls[roll - 1]
    return reroll and (reroll.rollKey .. ":" .. slot) or nil
end

-- What a reroll presses, as one comparable key: a door, a door's cage or a wheel offer.
local function targetKey(kind, a, b) return table.concat({ kind, tostring(a), tostring(b) }, "\0") end

local function rowTarget(occurrence, place)
    if place == nil then return nil end
    if place.kind == "wheelOffer" then return targetKey("wheelOffer", place.wheelKey, place.offerKey) end
    local index = place.kind == "door" and place.index or place.kind == "doorCage" and place.door or nil
    local batch = occurrence.doors
    for _, door in ipairs(index ~= nil and batch and batch.kind == "batch" and batch.targets or {}) do
        if door.index == index then
            return place.kind == "door" and targetKey("door", door.exitKey) or targetKey("cage", door.exitKey, place.cage)
        end
    end
    return nil
end

local function rerollTarget(target)
    if target.kind == "wheelOffer" then return targetKey("wheelOffer", target.wheelKey, target.offerKey) end
    if target.kind == "cage" then return targetKey("cage", target.exitKey, target.cageIndex) end
    return targetKey("door", target.exitKey)
end

-- The room's planned door, cage and wheel-offer rerolls by guide row key: the
-- nth row on a target is that target's nth planned press.
local function rerollOwners(occurrence)
    local presses = {}
    for _, reroll in ipairs(occurrence.rerolls or {}) do
        local key = rerollTarget(reroll.target)
        presses[key] = presses[key] or {}
        presses[key][#presses[key] + 1] = reroll.owner
    end
    local result, seen = {}, {}
    for _, row in ipairs(occurrence.roomGuide or {}) do
        local key = row.verb == "reroll" and row.subject.kind == "reward" and rowTarget(occurrence, row.qualifiers.place)
        if key then
            seen[key] = (seen[key] or 0) + 1
            result[row.key] = presses[key] and presses[key][seen[key]] or nil
        end
    end
    return result
end

-- The native pickup a goldify row's subject names.
local function goldifiedName(subject)
    if subject.kind == "shopItem" then return subject.itemKey end
    return subject.source or nativeBindings.keepsakeEffects.goldifiedPickupNames[subject.rewardType]
        or subject.rewardType
end

-- Each goldify row's pickup name and its ordinal among the room's goldify rows on that name.
local function goldifyRows(occurrence)
    local result, seen = {}, {}
    for _, row in ipairs(occurrence.roomGuide or {}) do
        if row.verb == "goldify" then
            local name = goldifiedName(row.subject)
            seen[name] = (seen[name] or 0) + 1
            result[row.key] = { name = name, ordinal = seen[name] }
        end
    end
    return result
end

-- A main room's side door is chosen once the route has entered its side room.
function progress.sideDoorChosen(route, parent, slotKey)
    for _, slot in ipairs(parent.overview and parent.overview.localSlots or {}) do
        if slot.slotKey == slotKey and slot.room ~= nil then return routeSession.entered(route, slot.room.id) end
    end
    return false
end

-- A main room's side door choices, which its restored room still shows.
function progress.sideDoors(parent)
    local rows = {}
    for _, row in ipairs(parent.roomGuide or {}) do
        if row.subject.kind == "door" and row.subject.localSlotKey ~= nil then rows[#rows + 1] = row end
    end
    return rows
end

-- `context` holds the occurrence, its transaction completion and screen reroll
-- count queries, the route, the occurrence's native room (nil until entered),
-- the offered doors and the Shrine's purchase progress by generation key.
function progress.room(context)
    local occurrence = context.occurrence
    local owners = rerollOwners(occurrence)
    local goldify = goldifyRows(occurrence)
    local nativeRoom = context.nativeRoom
    return function(row)
        local owner = row.transactionOwner
        if owner ~= nil and context.isCompleted(owner) == true then return true end
        -- Screen roll N is shown once the transaction's screen was rerolled N - 1 times.
        if owner ~= nil and row.verb == "reroll" then
            return context.screenRerolls(owner) >= row.qualifiers.roll - 1
        end
        if owner ~= nil then return false end
        local subject = row.subject
        local shrine = progress.shrineGeneration(occurrence, row)
        if shrine ~= nil then
            local state = context.shrineProgress(shrine)
            return row.verb == "rush" and state == "rushed" or (row.verb == "buy" and state ~= "pending")
        end
        if owners[row.key] ~= nil then return rerolls.pressed(context.route, owners[row.key]) end
        if subject.kind == "door" and subject.localSlotKey ~= nil then
            return progress.sideDoorChosen(context.route, occurrence, subject.localSlotKey)
        end
        if nativeRoom == nil then return false end
        if subject.kind == "requiredDrop" then
            return rewards.requiredDropCollected(nativeRoom, subject.dropKey)
        end
        local place = row.qualifiers.place
        if row.verb == "unlock" and subject.kind == "reward" and place and place.kind == "cage" then
            return fields.cageUnlocked(nativeRoom, place.index)
        end
        if row.verb == "unlock" and subject.kind == "door" and subject.index ~= nil then
            return lockedDoors.unlocked(occurrence, subject.index, context.offeredDoors)
        end
        if subject.kind == "object" and subject.object == "challengeSwitch" then
            return challengeSwitch.used(nativeRoom)
        end
        if row.verb == "talkTo" and subject.npcKey == "Eris" then return eris.talked(nativeRoom) end
        -- The nth goldify row on a pickup is done once the room has goldified n of them.
        local goldified = goldify[row.key]
        if goldified ~= nil then return timePiece.goldified(nativeRoom, goldified.name) >= goldified.ordinal end
        if row.verb == "reroll" and subject.kind == "object" and REROLL_SCREENS[subject.object] ~= nil then
            -- Roll N is the list the (N - 1)th press shows.
            local spent = type(nativeRoom.SpentRerolls) == "table"
                and nativeRoom.SpentRerolls[REROLL_SCREENS[subject.object]] or 0
            return row.qualifiers.roll ~= nil and spent >= row.qualifiers.roll - 1
        end
        return false
    end
end

-- The rows of the Hub stay after `visits` completed visits: the actions
-- before its door choice, then that choice. Nil while no row remains.
function progress.hubStay(hub, visits)
    local rows, seen = {}, 0
    for _, row in ipairs(hub.guide or {}) do
        local choice = row.verb == "go" and row.subject.hubSlotKey ~= nil
        if seen == visits then rows[#rows + 1] = row end
        if choice then
            seen = seen + 1
            if seen > visits then break end
        end
    end
    return rows
end

-- A Hub row is done when its fountain is used or its board reroll pressed.
function progress.hub(hub, route, fountainUsed)
    local rerollOwner = {}
    for _, reroll in ipairs(hub.rerolls or {}) do rerollOwner[reroll.owner] = true end
    return function(row)
        if hub.fountain ~= nil and row.key == hub.fountain.owner then return fountainUsed == true end
        if rerollOwner[row.key] then return rerolls.pressed(route, row.key) end
        return false
    end
end

return progress
