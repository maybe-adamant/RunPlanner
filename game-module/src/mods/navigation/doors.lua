-- Navigation-owned Door checkpoint proof. The adapter preserves generated physical
-- order and checks only the complete published Doors product.
local rerolls = type(import) == "function" and import("mods/navigation/rerolls.lua")
    or require("mods.navigation.rerolls")
local doors = {}

local function copy(value, seen)
    if type(value) ~= "table" then return value end
    seen = seen or {}
    if seen[value] then return seen[value] end
    local result = {}
    seen[value] = result
    for key, item in pairs(value) do result[copy(key, seen)] = copy(item, seen) end
    return result
end

local function roomName(value)
    return type(value) == "table" and (value.GenusName or value.Name)
end
local function rewardName(value)
    return type(value) == "table" and (value.RewardType or value.Name or value.Reward) or value
end

local function markZagreusContractPresence(room, target)
    if type(room) == "table" and type(target) == "table" then
        room.__runPlannerExecutionZagreusContractPresent = target.zagreusContractPresent
    end
    return room
end

local function destinationId(door)
    local room = type(door) == "table" and (door.Room or door.RoomData or door) or nil
    return type(door) == "table" and door.__runPlannerExecutionDoorTarget
        or type(room) == "table" and room.__runPlannerExecutionRoomId
end

function doors.targets(door, occurrenceId)
    return occurrenceId ~= nil and destinationId(door) == occurrenceId
end

local function additionalOwner(door)
    local room = type(door) == "table" and (door.Room or door.RoomData) or nil
    if type(door) == "table" and door.__runPlannerExecutionAdditionalOwner ~= nil then
        return door.__runPlannerExecutionAdditionalOwner
    end
    return type(room) == "table" and room.__runPlannerExecutionAdditionalOwner or nil
end

local function additionalKind(door)
    local room = type(door) == "table" and (door.Room or door.RoomData) or nil
    if type(door) == "table" and door.__runPlannerExecutionAdditionalKind ~= nil then
        return door.__runPlannerExecutionAdditionalKind
    end
    return type(room) == "table" and room.__runPlannerExecutionAdditionalKind or nil
end

local function preservesNativeRequiredReward(target, occurrencesById)
    local targetOccurrence = occurrencesById and occurrencesById[target.room.id]
    return type(targetOccurrence) == "table"
        and type(targetOccurrence.overview) == "table"
        and targetOccurrence.overview.requiredReward ~= nil
end

-- Fixed links reference the destination's reward instead of repeating it inline.
-- Resolve that same published input for both realization and exit proof.
local function publishedTargets(expected, occurrencesById)
    if expected.kind ~= "fixed" then return expected.targets end
    local destination = occurrencesById[expected.target.id]
    return { {
        room = expected.target,
        reward = destination.overview.incomingReward,
        zagreusContractPresent = expected.zagreusContractPresent,
    } }
end

local function proveCageRewards(target, nativeRoom, index)
    local expected = target.cageRewards
    if expected == nil then return true end
    local actual = type(nativeRoom) == "table" and nativeRoom.CageRewards or nil
    if type(actual) ~= "table" or #actual ~= #expected then
        return nil, { kind = "cageRewards", index = index, expected = #expected,
            observed = type(actual) == "table" and #actual or nil }
    end
    for cageIndex, reward in ipairs(expected) do
        local native = actual[cageIndex]
        local observed = native and rewardName(native.RewardType or native.Reward)
        if observed ~= reward.rewardType then
            return nil, { kind = "cageReward", index = index, cageIndex = cageIndex,
                expected = reward.rewardType, observed = observed }
        end
        if reward.source ~= nil and type(native) == "table" and native.ForceLootName ~= reward.source then
            return nil, { kind = "cageRewardSource", index = index, cageIndex = cageIndex,
                expected = reward.source, observed = native.ForceLootName }
        end
    end
    return true
end

function doors.prove(occurrence, nativeDoors, occurrencesById)
    local expected = occurrence.doors
    -- A terminal occurrence ends the configured prefix; the native doors that
    -- continue the run beyond it are not part of the plan.
    if expected.kind == "terminal" then return true, {} end
    local targets = publishedTargets(expected, occurrencesById)
    if type(nativeDoors) ~= "table" or #nativeDoors ~= #targets then
        return nil, { kind = "count", expected = #targets,
            observed = type(nativeDoors) == "table" and #nativeDoors or nil }
    end
    if expected.resolvedSharedRewardStoreKey ~= nil and
        nativeDoors.sharedRewardStoreKey ~= expected.resolvedSharedRewardStoreKey then
        return nil, { kind = "sharedRewardStore", expected = expected.resolvedSharedRewardStoreKey,
            observed = nativeDoors.sharedRewardStoreKey }
    end
    for index, publishedTarget in ipairs(targets) do
        -- Doors leave offering what their planned rerolls drew.
        local target = expected.kind == "batch" and rerolls.effectiveTarget(occurrence, publishedTarget)
            or publishedTarget
        local native = nativeDoors[index]
        local room = native and (native.Room or native.RoomData or native)
        if roomName(room) ~= target.room.gameName then
            return nil, { kind = "target", index = index, expected = target.room.gameName, observed = roomName(room) }
        end
        local actualReward = rewardName(native.RewardType or native.Reward
            or room.ChosenRewardType or room.RewardType or room.Reward)
        local expectedReward = target.reward and target.reward.rewardType or nil
        local preserveNativeReward = preservesNativeRequiredReward(target, occurrencesById)
        if preserveNativeReward and actualReward == nil then
            return nil, { kind = "reward", index = index, expected = "native required reward",
                observed = actualReward }
        elseif not preserveNativeReward and actualReward ~= expectedReward then
            return nil, { kind = "reward", index = index, expected = expectedReward,
                observed = actualReward }
        end
        if target.reward and target.reward.source ~= nil
            and room.ForceLootName ~= target.reward.source then
            return nil, { kind = "rewardSource", index = index,
                expected = target.reward.source, observed = room.ForceLootName }
        end
        -- A Trial's door offers its pair in either order.
        local gods = target.reward and target.reward.gods
        local encounter = gods and type(room.Encounter) == "table" and room.Encounter or {}
        if gods and not ((encounter.LootAName == gods[1] and encounter.LootBName == gods[2])
            or (encounter.LootAName == gods[2] and encounter.LootBName == gods[1])) then
            return nil, { kind = "rewardSource", index = index,
                expected = gods, observed = { encounter.LootAName, encounter.LootBName } }
        end
        local cagesOk, cagesError = proveCageRewards(target, room, index)
        if not cagesOk then return nil, cagesError end
    end
    return true, nativeDoors
end

function doors.partition(occurrence, nativeDoors)
    local expectedIds = {}
    for _, additional in ipairs(occurrence.overview.additional or {}) do
        expectedIds[additional.room.id] = true
    end
    local normal, additional = {}, {}
    for _, door in ipairs(nativeDoors or {}) do
        if additionalOwner(door) ~= nil or additionalKind(door) ~= nil
            or expectedIds[destinationId(door)] then
            additional[#additional + 1] = door
        else
            normal[#normal + 1] = door
        end
    end
    return normal, additional
end

function doors.proveAdditional(occurrence, nativeDoors)
    local expected = occurrence.overview.additional or {}
    if type(nativeDoors) ~= "table" or #nativeDoors ~= #expected then
        return nil, { kind = "additionalCount", expected = #expected,
            observed = type(nativeDoors) == "table" and #nativeDoors or nil }
    end
    local observedByOwner = {}
    for _, door in ipairs(nativeDoors) do
        local owner = additionalOwner(door)
        if owner == nil or observedByOwner[owner] ~= nil then
            return nil, { kind = "additionalBinding", expected = "unique owner", observed = owner }
        end
        observedByOwner[owner] = door
    end
    for _, row in ipairs(expected) do
        local door = observedByOwner[row.owner]
        local room = type(door) == "table" and (door.Room or door.RoomData) or nil
        local observed = {
            owner = additionalOwner(door), kind = additionalKind(door),
            id = destinationId(door), gameName = roomName(room),
        }
        local wanted = {
            owner = row.owner, kind = row.kind,
            id = row.room.id, gameName = row.room.gameName,
        }
        if observed.owner ~= wanted.owner or observed.kind ~= wanted.kind
            or observed.id ~= wanted.id or observed.gameName ~= wanted.gameName then
            return nil, { kind = "additionalBinding", expected = wanted, observed = observed }
        end
    end
    return true
end

function doors.additional(additional, occurrence, game)
    if additional == nil or occurrence == nil or game == nil or game.RoomData == nil then return nil end
    local declaration = game.RoomData[occurrence.gameName]
    if type(declaration) ~= "table" then return nil end
    local result = copy(declaration)
    result.GenusName, result.Name = occurrence.gameName, occurrence.gameName
    result.__runPlannerExecutionRoomId = occurrence.id
    result.__runPlannerExecutionAdditionalOwner = additional.owner
    result.__runPlannerExecutionAdditionalKind = additional.kind
    return result
end

function doors.bindAdditional(nativeRoom, additional)
    if type(nativeRoom) ~= "table" or type(additional) ~= "table" then return nativeRoom end
    nativeRoom.__runPlannerExecutionAdditionalOwner = additional.owner
    nativeRoom.__runPlannerExecutionAdditionalKind = additional.kind
    return nativeRoom
end

-- The planned room behind one published door target: its declaration with the
-- occurrence identity, Zagreus Contract presence and reward stamped. Cages are
-- stamped only on a room rebuilt for a door whose native cage draws already ran.
local function plannedRoom(target, game, occurrencesById, stampCages)
    local declaration = game and game.RoomData and game.RoomData[target.room.gameName]
    local room = copy(declaration or { GenusName = target.room.gameName })
    room.GenusName = target.room.gameName
    room.Name = target.room.gameName
    room.__runPlannerExecutionRoomId = target.room.id
    markZagreusContractPresence(room, target)
    if not preservesNativeRequiredReward(target, occurrencesById) then
        room.RewardType = target.reward and target.reward.rewardType or nil
        room.ChosenRewardType = nil
        room.ForceLootName = target.reward and target.reward.source or nil
    end
    if target.reward and target.reward.gods then
        room.Encounter = room.Encounter or {}
        room.Encounter.LootAName = target.reward.gods[1]
        room.Encounter.LootBName = target.reward.gods[2]
    end
    if stampCages and target.cageRewards ~= nil then
        room.CageRewards = {}
        for cageIndex, cageReward in ipairs(target.cageRewards) do
            room.CageRewards[cageIndex] = { RewardType = cageReward.rewardType, ForceLootName = cageReward.source }
        end
    end
    return room
end

-- The planned room for the occurrence at `index`, as the planned room before it
-- offers it through its door after that door's rerolls; nil when no published door leads there.
-- It replaces a taken door's room, so no native cage draw follows.
function doors.plannedRoom(plan, index, game)
    local source = plan.occurrencesById[plan.selectedOccurrenceIds[index - 1]]
    local id = plan.selectedOccurrenceIds[index]
    if source == nil or source.doors == nil or source.doors.kind == "terminal" then return nil end
    for _, target in ipairs(publishedTargets(source.doors, plan.occurrencesById)) do
        if target.room.id == id then
            if source.doors.kind == "batch" then target = rerolls.effectiveTarget(source, target) end
            return plannedRoom(target, game, plan.occurrencesById, true)
        end
    end
    return nil
end

-- Each published batch target's first cage draws by destination occurrence id;
-- native DoUnlockRoomExits draws them from the store after the door's own reward.
function doors.cageDraws(occurrence, occurrencesById)
    local expected = occurrence and occurrence.doors
    if expected == nil or expected.kind ~= "batch" then return nil end
    local result
    for _, target in ipairs(publishedTargets(expected, occurrencesById)) do
        if target.cageRewards ~= nil then
            result = result or {}
            result[target.room.id] = { rewards = target.cageRewards, next = 1 }
        end
    end
    return result
end

-- The other published target or planned additional exit a door from `occurrence`
-- leads to instead of `expectedId`; nil for the planned door, unstamped doors and other rooms.
function doors.strayTarget(occurrence, door, expectedId, occurrencesById)
    local destination = destinationId(door)
    if destination == nil or destination == expectedId or occurrence == nil then return nil end
    for _, additional in ipairs(occurrence.overview and occurrence.overview.additional or {}) do
        if additional.room.id == destination then return destination end
    end
    if occurrence.doors == nil or occurrence.doors.kind == "terminal" then return nil end
    for _, target in ipairs(publishedTargets(occurrence.doors, occurrencesById)) do
        if target.room.id == destination then return destination end
    end
    return nil
end

-- Replace only the semantic rows.  Existing native-only door fields are
-- retained by index, while route target/reward/provider facts are stamped.
function doors.realize(occurrence, nativeDoors, game, occurrencesById)
    local expected = occurrence.doors
    if expected.kind == "terminal" then return {} end
    local targets = publishedTargets(expected, occurrencesById)
    local rows = {}
    for index, target in ipairs(targets) do
        local realized = copy(nativeDoors and nativeDoors[index] or {})
        realized.Room = plannedRoom(target, game, occurrencesById)
        if not preservesNativeRequiredReward(target, occurrencesById) then
            realized.RewardType = realized.Room.RewardType
        end
        realized.__runPlannerExecutionDoorTarget = target.room.id
        rows[index] = realized
    end
    if expected.resolvedSharedRewardStoreKey then rows.sharedRewardStoreKey = expected.resolvedSharedRewardStoreKey end
    return rows
end

function doors.chooseNext(occurrence, game, index)
    local expected = occurrence.doors
    local door = expected.kind == "fixed" and expected
        or expected.kind == "batch" and expected.targets[index or 1]
    local target = door and (expected.kind == "fixed" and door.target or door.room)
    if target == nil or game == nil or game.RoomData == nil then return nil end
    local declaration = game.RoomData[target.gameName]
    if type(declaration) ~= "table" then return nil end
    local result = copy(declaration)
    result.GenusName = target.gameName
    result.Name = target.gameName
    result.__runPlannerExecutionRoomId = target.id
    markZagreusContractPresence(result, door)
    return result
end

function doors.applyZagreusContractPresence(roomData, nativeRoom)
    if type(roomData) ~= "table" or type(nativeRoom) ~= "table" then return nativeRoom end
    local present = roomData.__runPlannerExecutionZagreusContractPresent
    if type(present) == "boolean" then nativeRoom.ZagreusContractSuccess = present end
    return nativeRoom
end

return doors
