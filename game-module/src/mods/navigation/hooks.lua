-- Stateless native contacts for destination Doors and their rewards.
local doors = type(import) == "function" and import("mods/navigation/doors.lua")
    or require("mods.navigation.doors")
local rewards = type(import) == "function" and import("mods/navigation/rewards.lua")
    or require("mods.navigation.rewards")
local ephyra = type(import) == "function" and import("mods/navigation/ephyra.lua")
    or require("mods.navigation.ephyra")
local rerollPlan = type(import) == "function" and import("mods/navigation/rerolls.lua")
    or require("mods.navigation.rerolls")
local exitProtection = type(import) == "function" and import("mods/navigation/exit_protection.lua")
    or require("mods.navigation.exit_protection")
local conformance = type(import) == "function" and import("mods/protocol/conformance.lua")
    or require("mods.protocol.conformance")
local proof = type(import) == "function" and import("mods/room/conformance/proof.lua")
    or require("mods.room.conformance.proof")
local snapMode = type(import) == "function" and import("mods/snap/mode.lua") or require("mods.snap.mode")
local hooks = {}

local function orderedDoors(value)
    return _G.CollapseTableOrdered(value or {})
end

local function occurrenceForRoom(state, nativeRoom)
    local id = type(nativeRoom) == "table" and nativeRoom.__runPlannerExecutionRoomId or nil
    return id and state and state.plan and state.plan.occurrencesById[id] or nil
end

local function withForcedAnomaly(base, currentRun, args, otherDoors, anomaly)
    local currentRoom = type(currentRun) == "table" and currentRun.CurrentRoom or nil
    if type(currentRoom) ~= "table" then return nil, false end

    local forcedArgs = {}
    for key, value in pairs(type(args) == "table" and args or {}) do forcedArgs[key] = value end
    forcedArgs.ForceNextRoom = anomaly.replacedRoomGameName

    local priorDoAnomalies = currentRoom.DoAnomalies
    currentRoom.DoAnomalies = true
    local ok, result = pcall(base, currentRun, forcedArgs, otherDoors)
    currentRoom.DoAnomalies = priorDoAnomalies
    if not ok then error(result, 0) end
    return result, true
end

-- snapEnabled(runtime) reads the snap mode option; nil leaves snap mode off.
function hooks.attach(module, session, getState, report, routeSession, room, transformationScope,
    nestedRewardContext, generatedEncounter, highlights, snapEnabled)
    exitProtection.attach(module, getState, routeSession)
    local doorScope
    local rewardChoiceScope
    local ephyraDoorScope
    local dreamBiomeScope
    -- The planned reward one native door or cage reroll press must draw.
    local rerollScope
    -- Each Fields door's planned cage draws while DoUnlockRoomExits runs.
    local cageScope
    local takePress = rerollPlan.counter()

    -- A restored Hub re-assigns each open board door its persisted offer, the
    -- god and every earlier stay's press included, with no draw to steer.
    local function restoredBoardDoor(args)
        local scope = ephyraDoorScope
        local slot = scope ~= nil and scope.hub ~= nil and not scope.initialBoard
            and type(args) == "table" and type(args.Door) == "table"
            and scope.byDoor[args.Door.ObjectId] or nil
        return slot ~= nil and not slot.phantom
    end

    -- A rerolled door first offers its published first draw, not the reward
    -- its destination is entered with.
    local function firstDraw(state, occurrence)
        local source = routeSession.current(state.route)
        local batch = source and source.doors
        if occurrence == nil or batch == nil or batch.kind ~= "batch" then return nil end
        for _, target in ipairs(batch.targets) do
            if target.room.id == occurrence.id and rerollPlan.doorRerolled(source, target.exitKey) then
                return target.reward
            end
        end
        return nil
    end

    module.hooks.wrap("DestroyDoorRewardPresenation", "run-planner-highlight-door-preview-retire", function(_, _, base,
        door, args)
        if highlights then highlights.retireWorld(door) end
        return base(door, args)
    end)

    -- Snap mode steers the Dream biome choice out of sync too, as it forces a planned door.
    local function dreamNextBiome(runtime, state)
        if state == nil or state.plan == nil or state.plan.routeKey ~= "Dream"
            or not (_G.CurrentRun and _G.CurrentRun.IsDreamRun == true) then return nil end
        local occurrence
        if state.state == "starting" or state.state == "synchronized" then
            occurrence = routeSession.next(state.route)
        elseif state.state == "desynchronized" and snapEnabled ~= nil and snapEnabled(runtime)
            and snapMode.armed(state) then
            local currentRoom = _G.CurrentRun.CurrentRoom
            occurrence = snapMode.plannedNext(state, type(currentRoom) == "table" and currentRoom.Name or nil)
        end
        return occurrence and occurrence.biomeKey or nil
    end

    -- SelectNextDreamBiome owns all native pool mutation. Feed the published
    -- answer through its removal contacts so it updates the pool, starting
    -- biome record, and NextRoomSet as one native decision.
    module.hooks.wrap("SelectNextDreamBiome", "run-planner-dream-biome-choice", function(_, runtime, base, source, args)
        local state = getState(runtime)
        local biomeKey = dreamNextBiome(runtime, state)
        if biomeKey == nil then return base(source, args) end
        local priorLast = _G.GameState and _G.GameState.LastDreamStartingBiome or nil
        local initialPool = _G.CurrentRun and next(_G.CurrentRun.DreamBiomePool or {}) == nil
        local bypassLast = initialPool and _G.GameState and priorLast == biomeKey
        if bypassLast then _G.GameState.LastDreamStartingBiome = nil end
        dreamBiomeScope = { biomeKey = biomeKey }
        local result = table.pack(pcall(base, source, args))
        dreamBiomeScope = nil
        if not result[1] then
            if bypassLast then _G.GameState.LastDreamStartingBiome = priorLast end
            error(result[2], 0)
        end
        return table.unpack(result, 2, result.n)
    end)

    module.hooks.wrap("RemoveRandomValue", "run-planner-dream-biome-random-removal", function(_, _, base, values, ...)
        local scope = dreamBiomeScope
        if scope ~= nil and values == (_G.CurrentRun and _G.CurrentRun.DreamBiomePool) then
            return _G.RemoveValue(values, scope.biomeKey)
        end
        return base(values, ...)
    end)

    module.hooks.wrap("RemoveValue", "run-planner-dream-biome-forced-removal", function(_, _, base, values, value, ...)
        local scope = dreamBiomeScope
        if scope ~= nil and values == (_G.CurrentRun and _G.CurrentRun.DreamBiomePool) then
            return base(values, scope.biomeKey, ...)
        end
        return base(values, value, ...)
    end)

    module.hooks.wrap("SetupRoomReward", "run-planner-reward-source", function(_, runtime, base, currentRun,
        nativeRoom, prior, args)
        local nested = nestedRewardContext and nestedRewardContext() or nil
        if nested ~= nil and type(args) == "table" and args.AlwaysSetupForceLootName == true then
            -- An out-of-sync wheel keeps its native god.
            local state = getState(runtime)
            if state == nil or state.state ~= "synchronized" then return base(currentRun, nativeRoom, prior, args) end
            local result = base(currentRun, nativeRoom, prior, args)
            local reward = nested.currentOffer and nested.currentOffer.reward
            if reward ~= nil and type(nativeRoom) == "table" then
                nativeRoom.ForceLootName = reward.source
                if reward.gods ~= nil and type(nativeRoom.Encounter) == "table" then
                    nativeRoom.Encounter.LootAName = reward.gods[1]
                    nativeRoom.Encounter.LootBName = reward.gods[2]
                end
            end
            return result
        end
        local state = getState(runtime)
        if state == nil or state.state ~= "synchronized" or restoredBoardDoor(args) then
            return base(currentRun, nativeRoom, prior, args)
        end
        local cage = cageScope and cageScope.current
        if cage ~= nil and cage.room == nativeRoom then
            cageScope.current = nil
            local result = base(currentRun, nativeRoom, prior, args)
            if cage.reward.source ~= nil then nativeRoom.ForceLootName = cage.reward.source end
            return result
        end
        local occurrence = occurrenceForRoom(state, nativeRoom)
        local reward = occurrence and (firstDraw(state, occurrence) or occurrence.overview.incomingReward)
        if ephyraDoorScope ~= nil and type(args) == "table" and type(args.Door) == "table" then
            local slot = ephyraDoorScope.byDoor[args.Door.ObjectId]
            if slot ~= nil and slot.phantom and occurrence == nil then reward = slot.reward end
            if slot ~= nil and not slot.phantom and rerollPlan.hubSlotRerolled(ephyraDoorScope.hub, slot.slotKey) then
                reward = slot.reward
            end
        end
        if rerollScope ~= nil then reward = rerollScope.reward end
        local function setup()
            return base(currentRun, nativeRoom, prior, args)
        end
        -- SetupRoomReward can prepare Devotion from the predecessor room. The
        -- destination's existing execution stamp provides its phase identity;
        -- it is deliberately not inferred from the active predecessor session.
        local result
        if generatedEncounter ~= nil then
            result = generatedEncounter.withRewardDestination(state, room, nativeRoom, setup)
        else
            result = setup()
        end
        if reward and type(nativeRoom) == "table" then
            if reward.source ~= nil then nativeRoom.ForceLootName = reward.source end
            if reward.gods ~= nil and type(nativeRoom.Encounter) == "table" then
                nativeRoom.Encounter.LootAName = reward.gods[1]
                nativeRoom.Encounter.LootBName = reward.gods[2]
            end
        end
        return result
    end)

    module.hooks.wrap("IsRoomRewardEligible", "run-planner-room-reward-eligibility", function(_, runtime, base,
        run, nativeRoom, reward, previouslyChosen, args)
        local state = getState(runtime)
        if state == nil or state.state ~= "synchronized" then
            return base(run, nativeRoom, reward, previouslyChosen, args)
        end
        if rewardChoiceScope ~= nil and type(reward) == "table" then
            return reward.Name == rewardChoiceScope.rewardType
        end
        return base(run, nativeRoom, reward, previouslyChosen, args)
    end)

    module.hooks.wrap("ChooseRoomReward", "run-planner-room-reward", function(_, runtime, base, run, nativeRoom,
        rewardStore, chosen, args)
        -- A steered draw's native refill re-enters here; it stays that draw.
        if rewardChoiceScope ~= nil then return base(run, nativeRoom, rewardStore, chosen, args) end
        local state = getState(runtime)
        if state == nil or state.state ~= "synchronized" then
            return base(run, nativeRoom, rewardStore, chosen, args)
        end
        -- One native draw of `expected` from `store`. A draw can yield another
        -- reward when the planned one is not in the store (native refills, then
        -- falls back); the native result then stands without the planned god.
        -- Door and room rewards are proven at the doors and at room entry; a wheel
        -- offer has no later proof, so `unproven` makes the difference a mismatch.
        local function steeredDraw(expected, store, unproven)
            rewardChoiceScope = { rewardStoreName = store, rewardType = expected.rewardType }
            local ok, result = pcall(base, run, nativeRoom, store, chosen, args)
            rewardChoiceScope = nil
            if not ok then error(result, 0) end
            if result ~= expected.rewardType then
                if unproven then
                    session.mismatch(state, { kind = "rewardDraw", expected = expected.rewardType, observed = result })
                end
            elseif expected.source ~= nil and type(nativeRoom) == "table" then
                nativeRoom.ForceLootName = expected.source
            end
            report(runtime)
            return result
        end
        local nested = nestedRewardContext and nestedRewardContext() or nil
        if nested ~= nil and type(args) == "table" and args.IgnoreForcedReward == true then
            local offer = nested.reroll
            if offer == nil then
                nested.offerIndex = nested.offerIndex + 1
                offer = nested.wheel.offers[nested.offerIndex]
            end
            if offer == nil then return base(run, nativeRoom, rewardStore, chosen, args) end
            nested.currentOffer = offer
            -- Each wheel offer, and each reroll of one, draws its planned reward
            -- from the wheel's native store.
            return steeredDraw(offer.reward, rewardStore, true)
        end
        local function drawExpected(expected)
            local resolvedStore = expected.resolvedStoreKey or rewardStore
            if type(nativeRoom) == "table" then nativeRoom.RewardStoreName = resolvedStore end
            return steeredDraw(expected, resolvedStore)
        end
        -- A cage draw copies its door's room and passes no Door; it draws the
        -- door's next planned cage from the native store.
        local cages = cageScope and type(nativeRoom) == "table"
            and cageScope.byRoomId[nativeRoom.__runPlannerExecutionRoomId] or nil
        if cages ~= nil and (type(args) ~= "table" or args.Door == nil) then
            local cage = cages.rewards[cages.next]
            if cage == nil then return base(run, nativeRoom, rewardStore, chosen, args) end
            cages.next = cages.next + 1
            cageScope.current = { room = nativeRoom, reward = cage }
            return drawExpected(cage)
        end
        -- A reroll press is a real draw of its planned reward from the native store.
        if rerollScope ~= nil and not rerollScope.drawn then
            rerollScope.drawn = true
            return drawExpected(rerollScope.reward)
        end
        if restoredBoardDoor(args) then return base(run, nativeRoom, rewardStore, chosen, args) end
        local physicalDoorId = type(args) == "table" and type(args.Door) == "table"
            and args.Door.ObjectId or nil
        local ephyraSlot = physicalDoorId and ephyraDoorScope
            and ephyraDoorScope.byDoor[physicalDoorId] or nil
        local pending, transformationChoice
        if transformationScope ~= nil then
            pending, transformationChoice = transformationScope.consumeRewardSelection(
                run, nativeRoom, rewardStore, chosen, args)
        end
        if transformationChoice and pending == nil then
            return base(run, nativeRoom, rewardStore, chosen, args)
        end
        -- A placeholder that draws nothing keeps its native forced or absent reward.
        if ephyraSlot ~= nil and ephyraSlot.phantom and ephyraSlot.reward == nil then
            return base(run, nativeRoom, rewardStore, chosen, args)
        end
        local occurrence = occurrenceForRoom(state, nativeRoom)
        if occurrence == nil and pending == nil and ephyraSlot == nil then
            return base(run, nativeRoom, rewardStore, chosen, args)
        end
        local drawn = ephyraSlot == nil and pending == nil and firstDraw(state, occurrence) or nil
        -- Room creation stamped the entered reward's god; the first draw sets its own.
        if drawn ~= nil and type(nativeRoom) == "table" then nativeRoom.ForceLootName = nil end
        local expected = ephyraSlot and ephyraSlot.reward
            or pending and pending.transaction and pending.transaction.reward
            or drawn
            or occurrence and occurrence.overview.incomingReward
        if expected == nil then
            if occurrence and occurrence.overview.requiredReward ~= nil then
                return base(run, nativeRoom, rewardStore, chosen, args)
            end
            if type(nativeRoom) == "table" then nativeRoom.ForceLootName = nil end
            return nil
        end
        if rewards.isLogicalRoomAcquisition(expected) then
            return base(run, nativeRoom, rewardStore, chosen, args)
        end
        -- A transformation redraws inside the current room; that room keeps the store its
        -- door gave it, which the native Run/Meta ratio counts.
        if pending ~= nil then return steeredDraw(expected, expected.resolvedStoreKey or rewardStore) end
        return drawExpected(expected)
    end)

    -- A native door or cage reroll press redraws the next planned reroll of that
    -- target; a press the plan does not make leaves the route.
    local function steerReroll(runtime, base, kind, run, door)
        local state = getState(runtime)
        if state == nil or state.state ~= "synchronized" then return base(run, door) end
        local currentRun = _G.CurrentRun
        local hub = ephyra.hub(state.plan, currentRun and currentRun.CurrentRoom)
        local presses, key = rerollPlan.doorPresses(routeSession.current(state.route), hub, door, kind)
        local press, ordinal, planned = takePress(state.route, key or "unplanned", presses or {})
        if press == nil then
            session.mismatch(state, { checkpoint = "reroll", expected = planned, observed = ordinal })
            report(runtime)
            return base(run, door)
        end
        if kind == "cage" then door.RerollIndex = press.target.cageIndex end
        rerollScope = { reward = press.reward }
        local ok, result = pcall(base, run, door)
        rerollScope = nil
        if not ok then error(result, 0) end
        rerollPlan.notePressed(state.route, press)
        report(runtime)
        return result
    end

    -- The native roll sets the cage count every Fields door shares. The batch
    -- publishes its outcome: max takes the native branch that advances
    -- FieldsMaxDoorsRolled, min the one that leaves it, even where a door's
    -- capacity clamps the max to the min. A max past the native ceiling is a
    -- mismatch and rolls natively.
    module.hooks.wrap("SelectFieldsDoorCageCount", "run-planner-fields-cage-count", function(_, runtime, base,
        run, nativeRoom)
        local state = getState(runtime)
        if cageScope == nil or cageScope.outcome == nil or state == nil or state.state ~= "synchronized"
            or type(run) ~= "table" or type(nativeRoom) ~= "table" then
            return base(run, nativeRoom)
        end
        local depthTable = nativeRoom.MaxDoorDepthChanceTable
        if depthTable == nil or depthTable[run.BiomeDepthCache] == nil then return base(run, nativeRoom) end
        run.FieldsMaxDoorsRolled = run.FieldsMaxDoorsRolled or 0
        if cageScope.outcome == "min" then return nativeRoom.MinDoorCageRewards end
        if run.FieldsMaxDoorsRolled < (nativeRoom.MaxDoorCageCeiling or 0) then
            run.FieldsMaxDoorsRolled = run.FieldsMaxDoorsRolled + 1
            return nativeRoom.MaxDoorCageRewards
        end
        local rolled = base(run, nativeRoom)
        session.mismatch(state, { kind = "cageCount", expected = "max", observed = rolled })
        report(runtime)
        return rolled
    end)

    module.hooks.wrap("AttemptRerollDoor", "run-planner-door-reroll", function(_, runtime, base, run, door)
        return steerReroll(runtime, base, "door", run, door)
    end)

    -- AttemptReroll picks the cage at random before this call; the plan names it.
    module.hooks.wrap("AttemptRerollFieldsDoor", "run-planner-cage-reroll", function(_, runtime, base, run, door)
        local doorRoom = type(door) == "table" and door.Room or nil
        -- Without cages native rerolls the door itself through AttemptRerollDoor.
        if type(doorRoom) ~= "table" or doorRoom.CageRewards == nil then return base(run, door) end
        return steerReroll(runtime, base, "cage", run, door)
    end)

    module.hooks.wrap("AssignRoomToExitDoor", "run-planner-additional-exit-binding", function(_, runtime, base,
        door, nativeRoom)
        local ephyraTarget = type(door) == "table" and ephyraDoorScope
            and ephyraDoorScope.byDoor[door.ObjectId] or nil
        if ephyraTarget ~= nil and ephyraTarget.room.id ~= nil and type(nativeRoom) == "table" then
            nativeRoom.__runPlannerExecutionRoomId = ephyraTarget.room.id
        end
        local result = base(door, nativeRoom)
        if type(door) == "table" and type(nativeRoom) == "table" then
            doors.bindAdditional(door, {
                owner = nativeRoom.__runPlannerExecutionAdditionalOwner,
                kind = nativeRoom.__runPlannerExecutionAdditionalKind,
            })
        end
        report(runtime)
        return result
    end)

    module.hooks.wrap("ChooseNextRoomData", "run-planner-door-room", function(_, runtime, base, currentRun, args,
        otherDoors)
        local state = getState(runtime)
        if state == nil or state.state ~= "synchronized" then return base(currentRun, args, otherDoors) end
        local gameValue = _G.game or game
        local ephyraSide = ephyra.chooseSideRoom(ephyraDoorScope, args, gameValue)
        if ephyraSide ~= nil then return ephyraSide end
        if type(args) == "table" and args.ForceNextRoomSet == "Chaos" then
            local additional, occurrence = room.additional(state, "chaos")
            local data = doors.additional(additional, occurrence, gameValue)
            if data ~= nil then return rewards.realize(occurrence, data) end
        end
        local hubEntry = ephyra.chooseHubEntry(routeSession.current(state.route), args, gameValue)
        if hubEntry ~= nil then return hubEntry end
        if doorScope ~= nil and doorScope.rows[doorScope.index] ~= nil then
            local row = doorScope.rows[doorScope.index]
            local occurrence = occurrenceForRoom(state, row.Room)
            local selectingNativeAnomaly = type(args) == "table" and args.ForceNextRoomSet == "Anomaly"
            if occurrence and occurrence.anomaly and not selectingNativeAnomaly then
                local result, usedNativeReplacement = withForcedAnomaly(
                    base, currentRun, args, otherDoors, occurrence.anomaly)
                if usedNativeReplacement then return result end
            end
            doorScope.index = doorScope.index + 1
            return row.Room
        end
        local occurrence = routeSession.current(state.route)
        local expected = occurrence and occurrence.doors
        if expected == nil then return base(currentRun, args, otherDoors) end
        local index = type(args) == "table" and args.RunPlannerExitIndex or nil
        if expected.kind == "fixed" then return doors.chooseNext(occurrence, gameValue, 1) end
        if expected.kind ~= "batch" then return base(currentRun, args, otherDoors) end
        if index == nil then return base(currentRun, args, otherDoors) end
        return doors.chooseNext(occurrence, gameValue, index)
    end)

    module.hooks.wrap("DoUnlockRoomExits", "run-planner-doors", function(_, runtime, base, currentRun, nativeRoom)
        local state = getState(runtime)
        if state == nil or (state.state ~= "synchronized" and state.state ~= "desynchronized") then
            return base(currentRun, nativeRoom)
        end
        if state.state == "desynchronized" then
            -- Every board visit stamps its doors that lead to their planned rooms, so an
            -- exit can still take the planned one.
            local boardScope = ephyra.scope(state.plan, ephyra.occurrenceForNative(state, routeSession, nativeRoom),
                nativeRoom, _G.game or game, state.route)
            local result = base(currentRun, nativeRoom)
            if boardScope then
                ephyra.stampSlotDoors(boardScope, orderedDoors(_G.MapState and _G.MapState.OfferedExitDoors))
            end
            return result
        end
        local occurrence = routeSession.current(state.route)
        local expected = occurrence and occurrence.doors
        local ephyraScope = ephyra.scope(
            state.plan, occurrence, nativeRoom, _G.game or game, state.route)
        if expected == nil and ephyraScope == nil then return base(currentRun, nativeRoom) end
        local function offeredDoors()
            return orderedDoors(_G.MapState and _G.MapState.OfferedExitDoors or {})
        end
        if ephyraScope ~= nil then
            local nativeDoors = offeredDoors()
            ephyra.bindNativeDoors(ephyraScope, nativeDoors)
            ephyraDoorScope = ephyraScope
            local ok, result = pcall(base, currentRun, nativeRoom)
            ephyraDoorScope = nil
            if not ok then error(result, 0) end
            local realizedDoors = offeredDoors()
            ephyra.bindNativeDoors(ephyraScope, realizedDoors)
            if ephyraScope.initialBoard then
                local proved, errorValue = ephyra.prove(ephyraScope, realizedDoors)
                if not proved then session.mismatch(state, errorValue) end
            end
            if occurrence ~= nil and state.state == "synchronized" then
                room.checkpoint(state, "outgoingGeneration")
                room.window(state, "postOutgoing")
            end
            report(runtime)
            if highlights then highlights.hub(runtime, state, realizedDoors, ephyraScope.hub) end
            return result
        end
        -- A batch's shared store, and a fixed door's where its source room rolls one, is
        -- the room-start roll this call reads (RoomLogic.lua:1179, 3880).
        if expected and expected.resolvedSharedRewardStoreKey then
            currentRun.NextRewardStoreName = expected.resolvedSharedRewardStoreKey
        end
        local normal = doors.partition(occurrence, offeredDoors())
        local rows = doors.realize(occurrence, normal, _G.game or game,
            state.plan.occurrencesById) or nil
        if rows ~= nil and expected and expected.kind ~= "terminal" then doorScope = { rows = rows, index = 1 } end
        -- A published roll is steered whatever the doors lead to; draws only where they carry cages.
        local cageDraws = doors.cageDraws(occurrence, state.plan.occurrencesById)
        local cageOutcome = occurrence and occurrence.doors and occurrence.doors.cageCountOutcome
        if cageDraws ~= nil or cageOutcome ~= nil then
            cageScope = { byRoomId = cageDraws or {}, outcome = cageOutcome }
        end
        local ok, result = pcall(base, currentRun, nativeRoom)
        doorScope = nil
        cageScope = nil
        if not ok then error(result, 0) end
        room.checkpoint(state, "outgoingGeneration")
        if state.state == "synchronized" then room.window(state, "postOutgoing") end
        report(runtime)
        if highlights then
            local realizedNormal = doors.partition(occurrence, offeredDoors())
            highlights.doors(runtime, state, realizedNormal, routeSession.next(state.route), occurrence)
        end
        return result
    end)

    module.hooks.wrap("ChooseAvailableN_HubDoors", "run-planner-ephyra-hub-board", function(_, runtime, base, nativeRoom, args)
        local state = getState(runtime)
        local result = base(nativeRoom, args)
        if state == nil or state.state ~= "synchronized" then return result end
        local scope = ephyra.scope(
            state.plan, nil, nativeRoom, _G.game or game, state.route)
        local hub = scope and scope.hub
        if hub == nil or not scope.initialBoard or type(nativeRoom) ~= "table" then return result end
        nativeRoom.UnavailableDoors = nativeRoom.UnavailableDoors or {}
        local published = {}
        for _, slot in ipairs(hub.slots or {}) do
            published[slot.physicalDoorId] = true
            nativeRoom.UnavailableDoors[slot.physicalDoorId] = nil
        end
        local data = (_G.game or game).RoomData and (_G.game or game).RoomData[nativeRoom.Name]
        for doorId in pairs(data and data.PredeterminedDoorRooms or {}) do
            if not published[doorId] then nativeRoom.UnavailableDoors[doorId] = true end
        end
        return result
    end)

    module.hooks.wrap("CheckN_SubRoomDoorUnavailable", "run-planner-ephyra-side-board", function(_, runtime, base, source, args)
        local state = getState(runtime)
        if state == nil or state.state ~= "synchronized" then return base(source, args) end
        local currentRun = _G.CurrentRun
        local currentRoom = currentRun and currentRun.CurrentRoom
        local occurrence = ephyra.occurrenceForNative(state, routeSession, currentRoom)
        local slots = occurrence and occurrence.overview and occurrence.overview.localSlots
        local selected
        for _, slot in ipairs(slots or {}) do if slot.physicalDoorId == source.ObjectId then selected = slot end end
        if selected == nil then return base(source, args) end
        if type(currentRoom) ~= "table" then return base(source, args) end
        return ephyra.forceSideAvailability(base, currentRun, source, args, selected)
    end)

    return {
        plannedRoom = doors.plannedRoom,
        doorTargets = doors.targets,
        bindAdditionalRoom = doors.bindAdditional,
        applyZagreusContractPresence = doors.applyZagreusContractPresence,
        realizeIncomingReward = rewards.realize,
        proveIncomingReward = rewards.prove,
        proveOutgoingDoors = function(state, currentRun)
            local occurrence = routeSession.current(state.route)
            if occurrence == nil or occurrence.doors == nil then return true end
            -- Dream bosses and Postboss rooms leave through native Dream
            -- Points, not an offered-door product. The next StartRoom remains
            -- the exact occurrence identity proof for both transitions.
            if state.plan.routeKey == "Dream"
                and (occurrence.gameName:find("_PostBoss") ~= nil
                    or occurrence.gameName:find("_Boss") ~= nil) then return true end
            local offered = orderedDoors(_G.MapState and _G.MapState.OfferedExitDoors or {})
            local normal, additional = doors.partition(occurrence, offered)
            local localScope = ephyra.scope(
                state.plan, occurrence, currentRun and currentRun.CurrentRoom,
                _G.game or game, state.route)
            if localScope ~= nil then
                local proved, errorValue = ephyra.prove(localScope, offered)
                if not proved then return nil, errorValue end
                return doors.proveAdditional(occurrence, additional)
            end
            if ephyra.parentForSide(state.plan, occurrence.id) ~= nil then
                return doors.proveAdditional(occurrence, additional)
            end
            if ephyra.hubEntry(occurrence) ~= nil then
                local proved, errorValue = ephyra.proveHubEntry(occurrence, normal)
                if proved then proved, errorValue = doors.proveAdditional(occurrence, additional) end
                return proved, errorValue
            end
            if occurrence.doors.resolvedSharedRewardStoreKey then
                normal.sharedRewardStoreKey = currentRun and currentRun.NextRewardStoreName
            end
            local proved, errorValue = doors.prove(
                occurrence, normal, state.plan.occurrencesById)
            if proved then proved, errorValue = doors.proveAdditional(occurrence, additional) end
            return proved, errorValue
        end,
        -- Every Hub departure proves its published inventory; fountain timing
        -- remains diagnostic rather than a separate obligation.
        proveHubDeparture = function(state, currentRun)
            local nativeRoom = currentRun and currentRun.CurrentRoom
            if ephyra.hubFountainObjectId(nativeRoom) == nil then return true end
            local outcome, _, carrier = routeSession.hubFountainDeparture(state.route)
            if outcome ~= nil and outcome ~= "fulfilled" then
                session.diagnostic(state, "hub-fountain", outcome, carrier)
            end
            local departure = routeSession.hubDeparture(state.route)
            if departure == nil then return true end
            local expected = conformance.hubDepartureExpected(departure).traitInventory
            local observed = session.readConformance("traitInventory", currentRun, _G.GameState, expected)
            return proof.compare("hub-departure-conformance:traitInventory", expected, observed)
        end,
        resolveNativeRoom = function(state, nativeRoomData)
            return ephyra.finalHandoff(state, routeSession, nativeRoomData)
        end,
    }
end

return hooks
