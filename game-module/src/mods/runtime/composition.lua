-- Execution-protocol root composition. Long-lived runtime identities are
-- constructed once here and retained in lexical scope.
local composition = {}

-- legacyConfig is the module's ModpackLib .cfg, read once to seed settings.json.
function composition.bind(root, moduleVersion, legacyConfig)
    if type(root) ~= "string" or root == "" then error("executor config path is required", 2) end
    local protocol = import("mods/protocol/decoder.lua")
    local inbox = import("mods/host/inbox.lua").create(root, protocol.decode, rom.path)
    local activeSlotFile = import("mods/host/active_slot.lua").create(root, rom.path)
    local settingsFile = import("mods/host/settings.lua").create(root, rom.path)
    settingsFile.seedFromLegacy(legacyConfig)
    local route = import("mods/route/session.lua")
    local ephyra = import("mods/navigation/ephyra.lua")
    local room = import("mods/room/coordinator.lua")
    local shrineInventory = import("mods/room/features/inventory/hermes_shrine.lua")
    local guideProgress = import("mods/room/guide_progress.lua")
    local session = import("mods/runtime/session.lua")
    local executionState = session.create()

    -- Imported chunks are stateless definitions. This explicit instance spans
    -- both owners that participate in Hex-tree realization.
    local hexTree = import("mods/spells/hex_tree.lua").create()
    local shipCombat = import("mods/room/timeline/encounters/thessaly.lua").create()
    local generatedEncounter = import("mods/room/timeline/encounters/generated.lua").create()
    local loadoutHooks = import("mods/loadout/hooks.lua")
    local acquisitionHooks = import("mods/room/timeline/acquisitions/hooks.lua")
    -- The module's Enabled toggle, known once attach receives the module.
    local moduleEnabled = nil
    local function disabled() return moduleEnabled ~= nil and not moduleEnabled() end

    local bound = {
        inboxInspection = {
            activeSlot = inbox.activeSlot,
            select = inbox.select,
            load = inbox.load,
            plan = inbox.plan,
            status = inbox.status,
        },
        activeSlot = {
            read = activeSlotFile.read,
            write = activeSlotFile.write,
        },
        -- The player's options in settings.json, which the planner also writes.
        settings = {
            read = settingsFile.read,
            current = settingsFile.current,
            enabled = settingsFile.enabled,
            write = settingsFile.write,
        },
        nextOccurrence = route.next,
    }

    -- Read-only inspection of the admitted session, independent of inbox previews.
    -- A disabled module shows no session.
    function bound.sessionInspection()
        if disabled() then return { state = "inactive", reason = "disabled" } end
        local snapshot = session.status(executionState)
        local routeState = executionState.route
        snapshot.plan = executionState.plan
        snapshot.slot = executionState.planSlot
        snapshot.index = routeState and routeState.index
        snapshot.current = routeState and routeState.currentOccurrence
        snapshot.lastExited = routeState and routeState.lastExitedOccurrence
        snapshot.restoredRoom = routeState and routeState.transparentNativeRoom
        snapshot.issue = executionState.firstMismatch or executionState.firstFault or executionState.admissionError
        snapshot.snaps = executionState.snaps
        snapshot.snapFailure = executionState.snapFailure
        return snapshot
    end

    -- Each snapshot carries the rows it shows and whether a row's action is done.
    function bound.roomGuideInspection()
        if disabled() or executionState.state ~= "synchronized" then return nil end
        local active = room.guide(executionState)
        local currentRun = _G.CurrentRun
        local nativeRoom = currentRun and currentRun.CurrentRoom
        local routeState = executionState.route
        local navigation = route.guideNavigation(routeState)
        if active ~= nil then
            local occurrence = active.occurrence
            return {
                kind = "room",
                occurrence = occurrence,
                rows = occurrence.roomGuide,
                isDone = guideProgress.room({
                    occurrence = occurrence,
                    isCompleted = active.isCompleted,
                    screenRerolls = active.screenRerolls,
                    route = routeState,
                    nativeRoom = type(nativeRoom) == "table"
                        and nativeRoom.__runPlannerExecutionRoomId == occurrence.id and nativeRoom or nil,
                    offeredDoors = _G.MapState and _G.MapState.OfferedExitDoors,
                    shrineProgress = function(generationKey)
                        return shrineInventory.purchaseProgress(nativeRoom and nativeRoom.Store, generationKey)
                    end,
                    holdsTrait = function(traitKey)
                        local hero = currentRun and currentRun.Hero
                        for _, trait in pairs(type(hero) == "table" and type(hero.Traits) == "table" and hero.Traits or {}) do
                            if type(trait) == "table" and (trait.Name or trait.TraitName) == traitKey then return true end
                        end
                        return false
                    end,
                }),
                navigation = navigation,
            }
        end
        if routeState and routeState.transparentNativeRoom ~= nil then
            local hub = navigation and navigation.kind == "hub" and navigation.hub or nil
            -- A restored main room still shows the side doors it has yet to choose.
            local parent = hub == nil and route.restoredParent(routeState) or nil
            local rows, isDone = {}, function() return false end
            if hub ~= nil then
                rows = guideProgress.hubStay(hub, navigation.visits)
                isDone = guideProgress.hub(hub, routeState, ephyra.hubFountainUsed(nativeRoom))
            elseif parent ~= nil then
                rows = guideProgress.sideDoors(parent)
                isDone = function(row)
                    return guideProgress.sideDoorChosen(routeState, parent, row.subject.localSlotKey)
                end
            end
            return {
                kind = "navigation",
                nativeRoomName = routeState.transparentNativeRoom,
                rows = rows,
                isDone = isDone,
                navigation = navigation,
            }
        end
        return nil
    end

    -- highlights is the optional planned-choice presentation; execution only notifies it.
    function bound.attach(module, highlights)
        local roomHooks = import("mods/room/hooks.lua")
        local encounterHooks = import("mods/room/timeline/encounters/hooks.lua")
        local roomFeatureHooks = import("mods/room/features/hooks.lua")
        local navigationHooks = import("mods/navigation/hooks.lua")
        local featureInventory = import("mods/room/features/inventory/attach.lua")
        local interactionHooks = import("mods/room/timeline/interactions/hooks.lua")
        local transformationHooks = import("mods/room/timeline/transformations/hooks.lua")

        moduleEnabled = function() return module.isEnabled() == true end
        -- Every hook reads the session here: a session that can still steer
        -- while the module is disabled is abandoned for the rest of the run.
        local function getState()
            if session.steering(executionState) and disabled() then
                session.abandon(executionState)
                if rom and rom.log and rom.log.info then
                    rom.log.info("[RunPlanner] session abandoned: module disabled slot="
                        .. tostring(executionState.planSlot) .. " fingerprint="
                        .. tostring(executionState.plan.planFingerprint))
                end
            end
            return executionState
        end
        local loadoutRuntime = {
            inbox = inbox,
            session = session,
            activePlanSlot = function()
                return (activeSlotFile.read())
            end,
            enabled = moduleEnabled,
        }
        local function diagnosticValue(value, ancestors)
            if type(value) == "number" then return string.format("%.17g", value) end
            if type(value) ~= "table" then return tostring(value) end
            ancestors = ancestors or {}
            if ancestors[value] then return "<cycle>" end
            ancestors[value] = true
            local parts = {}
            for key, nested in pairs(value) do
                parts[#parts + 1] = tostring(key) .. "=" .. diagnosticValue(nested, ancestors)
            end
            ancestors[value] = nil
            return "{" .. table.concat(parts, ",") .. "}"
        end
        local function fieldsPoint(value)
            if type(value) ~= "table" then return "missing" end
            local location = value.location
            local suffix = type(location) == "table" and "@(" .. tostring(location.X) .. ","
                .. tostring(location.Y) .. ")" or ""
            return tostring(value.id) .. suffix
        end
        local function fieldsReward(value)
            if type(value) ~= "table" then return "missing" end
            return tostring(value.rewardType or value.name) .. "/" .. tostring(value.source)
        end
        local function fieldsObject(value)
            if type(value) ~= "table" then return "missing" end
            local location = type(value.location) == "table" and "@(" .. tostring(value.location.X) .. ","
                .. tostring(value.location.Y) .. ")" or ""
            return tostring(value.objectId) .. ":" .. tostring(value.name) .. "#"
                .. tostring(value.spawnPointId) .. location
        end
        local function fieldsCage(value)
            return fieldsObject(value) .. "=" .. fieldsObject(value and value.reward)
        end
        local function fieldsOptional(value)
            local restore = value and value.restore
            return fieldsObject(value) .. "=" .. fieldsReward(restore) .. "#"
                .. tostring(restore and restore.spawnPointId)
        end
        local function fieldsList(values, format)
            local parts = {}
            for _, value in ipairs(values or {}) do parts[#parts + 1] = format(value) end
            return "[" .. table.concat(parts, ",") .. "]"
        end
        local function fieldsSnapshot(snapshot)
            local planned = snapshot and snapshot.planned or {}
            local observed = snapshot and snapshot.observed or {}
            local plannedCages, plannedOptional = {}, {}
            for _, cage in ipairs(planned.cages or {}) do
                plannedCages[#plannedCages + 1] = tostring(cage.slotKey) .. ":"
                    .. fieldsPoint(cage.point) .. ":" .. fieldsReward(cage.reward)
            end
            for _, optional in ipairs(planned.optionalRewards or {}) do
                plannedOptional[#plannedOptional + 1] = tostring(optional.slotKey) .. ":"
                    .. fieldsPoint(optional.point) .. ":" .. fieldsReward(optional.reward)
            end
            return "fields planned={entry=" .. fieldsPoint(planned.entryPair and planned.entryPair.startPoint)
                .. "->" .. fieldsPoint(planned.entryPair and planned.entryPair.endPoint)
                .. ",cages=" .. fieldsList(plannedCages, tostring)
                .. ",optional=" .. fieldsList(plannedOptional, tostring)
                .. ",nemesis=" .. fieldsPoint(planned.nemesisPoint) .. "} observed={entry="
                .. fieldsPoint(observed.entryPair and observed.entryPair.startPoint) .. "->"
                .. fieldsPoint(observed.entryPair and observed.entryPair.endPoint) .. ",cages="
                .. fieldsList(observed.cages, fieldsCage) .. ",optional="
                .. fieldsList(observed.optionalRewards, fieldsOptional) .. ",nemesis="
                .. fieldsObject(observed.nemesis) .. "}"
        end
        -- Control bytes become \ddd escapes so a plan name cannot start a new log line.
        local function logText(value)
            local escaped = tostring(value):gsub("[%c\\\"]", function(byte)
                return string.format("\\%03d", byte:byte())
            end)
            return '"' .. escaped .. '"'
        end
        local runModifiers
        local function report(runtime)
            local state = getState(runtime)
            if state == nil then return end
            if runModifiers then runModifiers.verifyNative(state) end
            if state.plan and state.loggedSession ~= state.plan then
                state.loggedSession = state.plan
                if rom and rom.log and rom.log.info then
                    local plan = state.plan
                    rom.log.info("[RunPlanner] session admitted slot=" .. tostring(state.planSlot)
                        .. " project=" .. tostring(plan.projectId)
                        .. " name=" .. logText(plan.displayName or "")
                        .. " fingerprint=" .. tostring(plan.planFingerprint)
                        .. " route=" .. tostring(plan.routeKey)
                        .. " schema=" .. protocol.versionLabel() .. " catalog="
                        .. tostring(plan.catalogVersion) .. " module=" .. tostring(moduleVersion))
                end
            end
            if state.firstMismatch and state.loggedMismatch ~= state.firstMismatch then
                state.loggedMismatch = state.firstMismatch
                if rom and rom.log and rom.log.info then
                    local mismatch = state.firstMismatch
                    local nearby = {}
                    for _, diagnostic in ipairs(state.diagnostics or {}) do
                        nearby[#nearby + 1] = diagnosticValue(diagnostic)
                    end
                    rom.log.info("[RunPlanner] first-mismatch checkpoint="
                        .. tostring(mismatch.checkpoint or mismatch.kind) .. " expected="
                        .. diagnosticValue(mismatch.expected) .. " observed="
                        .. diagnosticValue(mismatch.observed) .. " diagnostics="
                        .. table.concat(nearby, ";"))
                end
            end
            for _, diagnostic in ipairs(state.diagnostics or {}) do
                local fields = diagnostic.checkpoint == "fields-completed-product"
                if diagnostic.logged ~= true then
                    diagnostic.logged = true
                    if rom and rom.log and rom.log.info then
                        rom.log.info("[RunPlanner] diagnostic occurrence=" .. tostring(diagnostic.occurrenceId)
                            .. " " .. (fields and fieldsSnapshot(diagnostic.observed)
                                or diagnostic.checkpoint .. " " .. diagnosticValue(diagnostic.observed)))
                    end
                end
            end
            if state.firstFault and state.loggedFault ~= state.firstFault then
                state.loggedFault = state.firstFault
                if rom and rom.log and rom.log.info then
                    local fault = state.firstFault
                    rom.log.info("[RunPlanner] executor-fault checkpoint="
                        .. tostring(fault.checkpoint) .. " expected="
                        .. diagnosticValue(fault.expected) .. " observed="
                        .. diagnosticValue(fault.observed) .. " context="
                        .. diagnosticValue(fault.context))
                    for line in (fault.traceback or ""):gmatch("[^\r\n]+") do
                        rom.log.info("[RunPlanner] executor-fault trace " .. line)
                    end
                end
            end
            if state.admissionError and state.loggedAdmission ~= state.admissionError then
                state.loggedAdmission = state.admissionError
                if rom and rom.log and rom.log.info then
                    local admission = state.admissionError
                    rom.log.info("[RunPlanner] admission-rejected checkpoint="
                        .. tostring(admission.checkpoint) .. " expected="
                        .. diagnosticValue(admission.expected) .. " observed="
                        .. diagnosticValue(admission.observed))
                end
            end
            if highlights then highlights.refresh(runtime, state) end
        end

        runModifiers = import("mods/run_modifiers/hooks.lua").attach(module, session, getState, report)
        hexTree.attach(module)
        local loadoutScope = loadoutHooks.attach(module, loadoutRuntime, getState, report, room, hexTree)
        local practiceScope = import("mods/practice/hooks.lua").attach(module, session, getState, report,
            hexTree)

        acquisitionHooks.attach(module, session, getState, report, room, hexTree,
            shipCombat.takeRewardProducer, highlights)
        local transformationScope = transformationHooks.attach(module, session, getState, report, room)
        local featureScope = roomFeatureHooks.attach(module, session, getState, report, room)
        local function snapEnabled()
            return settingsFile.enabled("snapMode")
        end
        local navigation = navigationHooks.attach(module, session, getState, report, route, room,
            transformationScope, shipCombat.rewardContext, generatedEncounter, highlights, snapEnabled)
        if highlights then highlights.attach(module, getState) end
        roomHooks.attach(module, session, getState, report, route, room, featureScope, navigation,
            loadoutScope, practiceScope, {
                enabled = snapEnabled,
                correct = import("mods/snap/apply.lua").correct,
                differences = import("mods/snap/apply.lua").differences,
                log = function(text)
                    if rom and rom.log and rom.log.info then rom.log.info(text) end
                end,
                hexTree = hexTree,
            })
        encounterHooks.attach(module, session, getState, report, room, shipCombat, generatedEncounter, highlights)
        import("mods/room/features/challenge_switch.lua").attach(module, session, getState, report, room,
            generatedEncounter)
        import("mods/room/features/locked_doors.lua").attach(module, session, getState, report, room,
            generatedEncounter)
        import("mods/room/features/trial.lua").attach(module, session, getState, report, room)
        featureInventory.attach(module, session, getState, report, room, route, highlights)
        import("mods/keepsakes/time_piece.lua").attach(module, session, getState, report, room)
        import("mods/room/timeline/acquisitions/verb_guard.lua").attach(module, getState, room, function()
            return settingsFile.enabled("verbGuard")
        end)
        interactionHooks.attach(module, session, getState, report, room, route)
        -- A commit that turns the module off ends a live session at once.
        if module.overlays then
            module.overlays.onCommit(function(_, runtime)
                local state = getState(runtime)
                if highlights then highlights.refresh(runtime, state) end
            end)
        end
    end

    return bound
end

return composition
