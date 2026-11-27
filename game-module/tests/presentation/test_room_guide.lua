-- luacheck: globals TestRoomGuide
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local guide = require("mods.presentation.room_guide")
local names = require("mods.presentation.names")
local protocol = require("mods.protocol.decoder")
local route = require("mods.route.session")

TestRoomGuide = {}

local priorRom = _G.rom

function TestRoomGuide.tearDown()
    _G.GetDisplayName = nil
    _G.rom = priorRom
end

local EXIT = '["chooseExit"]'

local function row(key, verb, subject, qualifiers)
    return { key = key, verb = verb, subject = subject, qualifiers = qualifiers or {} }
end

local function reward(name) return { kind = "reward", rewardType = name, name = name } end

-- A room snapshot whose rows in `done` read done.
local function room(rows, done, navigation)
    return {
        kind = "room",
        occurrence = { gameName = "N_Combat01", roomGuide = rows },
        rows = rows,
        isDone = function(value) return done ~= nil and done[value.key] == true end,
        navigation = navigation,
    }
end

local function texts(projection)
    local result = {}
    for index, value in ipairs(projection.rows) do result[index] = value.instruction end
    return result
end

-- A subject without an icon keeps its name after the verb.
function TestRoomGuide.testARowWithoutAnIconIsItsVerbAndSubjectName()
    local projection = guide.project(room({
        row("a", "collect", reward("Pom")),
        row("b", "buy", { kind = "reward", rewardType = "Boon", source = "HeraUpgrade", name = "Hera" },
            { slot = 2, quality = "boosted" }),
        row("c", "rush", { kind = "reward", rewardType = "Boon", source = "ZeusUpgrade", name = "Zeus" }),
        row("d", "sell", { kind = "trait", traitKey = "ZeusWeaponBoon", name = "Heaven Strike" }),
        row("e", "talkTo", { kind = "npc", npcKey = "Artemis", name = "Artemis" }),
        row("f", "use", { kind = "object", object = "fountain", name = "Fountain" },
            { phialTrait = { traitKey = "AresSpecialBoon", name = "Vicious Flourish" } }),
    }))
    lu.assertEquals(texts(projection), {
        "Collect Pom", "Buy Hera", "Rush Zeus", "Sell Heaven Strike", "Talk to Artemis", "Use Fountain",
    })
    projection = guide.project(room({
        row("a", "unlock", { kind = "door", index = 2 }),
        row("b", "reroll", reward("Zeus"), { place = { kind = "door", index = 1 }, result = reward("Pom") }),
        row("c", "goldify", reward("Pom")),
        row("d", "transform", reward("Ashes"), { result = reward("Health") }),
        row("e", "unlock", reward("Max Magick"), { place = { kind = "cage", index = 2 } }),
        row("f", "collect", { kind = "requiredDrop", dropKey = "MixerFBossDrop", name = "Cinder" }),
    }))
    lu.assertEquals(texts(projection), {
        "Unlock Door 2", "Reroll Zeus", "Goldify Pom", "Transform Ashes", "Unlock Max Magick", "Collect Cinder",
    })
end

function TestRoomGuide.testTheDoorChoiceRowReplacesTheFooter()
    local rows = {
        row("a", "collect", reward("Pom")),
        row(EXIT, "choose", { kind = "door", index = 2 }),
    }
    local projection = guide.project(room(rows, nil, { kind = "return", gameName = "N_Hub" }))
    lu.assertEquals(texts(projection), { "Collect Pom", "Choose Door 2" })
    lu.assertNil(projection.footer)
    for additional, text in pairs({ chaos = "Choose Chaos", zagreusContract = "Choose Contract" }) do
        projection = guide.project(room({ row(EXIT, "choose", { kind = "door", additional = additional }) }))
        lu.assertEquals(texts(projection), { text })
    end
    -- A room without a door choice still names where it returns to.
    projection = guide.project(room({ row("a", "collect", reward("Pom")) }, nil,
        { kind = "return", gameName = "N_Hub" }))
    lu.assertEquals(projection.footer, "Back to Hub")
end

function TestRoomGuide.testADividerSeparatesTheTitleFromTheRows()
    local projection = guide.project(room({ row("a", "collect", reward("Pom")) }))
    lu.assertEquals(projection.header, "Ephyra Combat 1")
    lu.assertEquals(projection.divider, guide.DIVIDER)
    lu.assertEquals(guide.length(guide.DIVIDER), guide.ROW_LIMIT)
    -- A room with nothing left to do keeps only its title.
    projection = guide.project(room({ row("a", "collect", reward("Pom")) }, { a = true }))
    lu.assertEquals(projection.rows, {})
    lu.assertNil(projection.divider)
    lu.assertEquals(guide.project({ kind = "navigation", nativeRoomName = "N_Sub02", rows = {},
        isDone = function() return false end,
        navigation = { kind = "return", gameName = "N_Hub" } }).divider, guide.DIVIDER)
end

function TestRoomGuide.testDoneRowsLeaveInAnyOrder()
    local rows = {
        row("a", "collect", reward("Pom")),
        row("b", "collect", reward("Nectar")),
        row(EXIT, "choose", { kind = "door", index = 1 }),
    }
    lu.assertEquals(texts(guide.project(room(rows, { b = true }))), { "Collect Pom", "Choose Door 1" })
    lu.assertEquals(texts(guide.project(room(rows, { a = true, b = true }))), { "Choose Door 1" })
end

function TestRoomGuide.testHubRowsNameTheSlotsDoor()
    local hub = { slots = {
        { slotKey = "combat05", room = { gameName = "N_Combat05" } },
        { slotKey = "miniBoss01", room = { gameName = "N_MiniBoss01" } },
    } }
    local rows = {
        row("reroll", "reroll", reward("Zeus"), { place = { kind = "hubSlot", hubSlotKey = "combat05" } }),
        row("fountain", "use", { kind = "object", object = "fountain", name = "Fountain" }),
        row("visit", "choose", { kind = "door", hubSlotKey = "combat05" }),
    }
    local snapshot = { kind = "navigation", nativeRoomName = "N_Hub", rows = rows,
        isDone = function(value) return value.key == "reroll" end,
        navigation = { kind = "hub", hub = hub, visits = 0 } }
    local projection = guide.project(snapshot)
    lu.assertEquals(projection.header, "Ephyra Hub")
    lu.assertEquals(texts(projection), { "Use Fountain", "Choose Door 5" })
    lu.assertNil(projection.footer)
    snapshot.rows = { row("visit", "choose", { kind = "door", hubSlotKey = "miniBoss01" }) }
    lu.assertEquals(texts(guide.project(snapshot)), { "Choose Satyr Champion" })
end

function TestRoomGuide.testSideDoorsReadByTheirPlaceAmongTheMainRoomsSideDoors()
    local rows = {
        row("a", "collect", reward("Hermes")),
        row("second", "choose", { kind = "door", localSlotKey = "sideDoor2" }),
        row("first", "choose", { kind = "door", localSlotKey = "sideDoor1" }),
    }
    local main = { gameName = "N_Combat05", roomGuide = rows,
        overview = { localSlots = { { slotKey = "sideDoor1" }, { slotKey = "sideDoor2" } } } }
    local isDone = function(value) return value.key == "a" end
    lu.assertEquals(texts(guide.project({ kind = "room", occurrence = main, rows = rows, isDone = isDone })),
        { "Choose Side Door 2", "Choose Side Door 1" })
    -- Back in the restored main room the guide still reads its side doors.
    lu.assertEquals(texts(guide.project({ kind = "navigation", nativeRoomName = "N_Combat05", parent = main,
        rows = { rows[3] }, isDone = isDone })), { "Choose Side Door 1" })
end

function TestRoomGuide.testSubjectNamesComeFromThePlanNotTheGame()
    _G.GetDisplayName = function() return "Native Name" end
    lu.assertEquals(texts(guide.project(room({ row("a", "collect", reward("Nectar")) }))), { "Collect Nectar" })
end

function TestRoomGuide.testOverflowSpendsTheLastRowOnTheOmittedCount()
    local rows = {}
    local pom = { kind = "reward", rewardType = "Pom", name = "Pom", icon = "PomIcon" }
    for index = 1, 8 do rows[index] = row("row" .. index, "collect", pom) end
    local snapshot = room(rows)
    snapshot.icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 112 } }
    local projection = guide.project(snapshot)
    lu.assertEquals(#projection.rows, guide.MAX_ROWS)
    lu.assertEquals(projection.rows[5].icon.text, "{!Icons.RP_PomIcon}")
    -- The marker row has no icon.
    lu.assertEquals(projection.rows[6], { instruction = "+3 more", icon = "" })
    snapshot = room(rows, { row1 = true, row2 = true })
    snapshot.icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 112 } }
    projection = guide.project(snapshot)
    lu.assertEquals(#projection.rows, 6)
    lu.assertEquals(projection.rows[6].instruction, "Collect")
    lu.assertEquals(projection.rows[6].icon.text, "{!Icons.RP_PomIcon}")
end

local function iconCell(icons, key)
    return { text = "{!Icons.RP_" .. key .. "}",
        textArgs = { TextSymbolScale = guide.LINE_TARGET / icons[key].visibleHeight } }
end

-- The cell an icon with `mark` after it renders.
local function marked(icons, key, mark)
    local cell = iconCell(icons, key)
    cell.text = cell.text .. mark
    return cell
end

-- One fixture occurrence's room guide as the module renders it.
local function fixtureRows(fileName, occurrenceId)
    local plan = assert(protocol.decode(fixtures.decode(fileName)))
    local occurrence = plan.occurrencesById[occurrenceId]
    return guide.project({ kind = "room", occurrence = occurrence, rows = occurrence.roomGuide,
        isDone = function() return false end, icons = plan.guideIcons }).rows, plan.guideIcons
end

function TestRoomGuide.testARowWithAnIconIsItsVerbAndTheSubjectsIcon()
    local plan = assert(protocol.decode(fixtures.decode("surface-n.execution.json")))
    local icons = plan.guideIcons
    local opening = plan.occurrencesById["surface-n-opening"]
    local projection = guide.project({ kind = "room", occurrence = opening, rows = opening.roomGuide,
        isDone = function() return false end, icons = icons })
    -- A door choice keeps its door and shows its first reward's icon.
    lu.assertEquals(projection.rows, {
        { instruction = "Collect", icon = iconCell(icons, "ApolloIconSpin0032") },
        { instruction = "Choose Door 1", icon = iconCell(icons, "AresIconSpin0032") },
    })
    -- The Hub guide reads the same way; the fountain has no icon and keeps its name.
    local hub = plan.occurrencesById["surface-n-prehub"].overview.hub
    projection = guide.project({ kind = "navigation", nativeRoomName = "N_Hub", rows = hub.guide,
        isDone = function() return false end, navigation = { kind = "hub", hub = hub, visits = 0 }, icons = icons })
    lu.assertEquals(projection.rows[1], { instruction = "Use Fountain", icon = "" })
    lu.assertEquals(projection.rows[2].icon, iconCell(icons, "HermesIconSpin0032"))
    -- A door choice skips rewards without an icon; one with none shows no icon.
    local hera = { kind = "reward", rewardType = "Boon", source = "HeraUpgrade", name = "Hera", icon = "Hera" }
    local localIcons = { Hera = { texture = "Items\\Hera", visibleHeight = 70 } }
    local snapshot = room({ row(EXIT, "choose", { kind = "door", index = 1 },
        { rewards = { reward("Story"), hera } }) })
    snapshot.icons = localIcons
    lu.assertEquals(guide.project(snapshot).rows[1].icon, iconCell(localIcons, "Hera"))
    snapshot = room({ row(EXIT, "choose", { kind = "door", index = 1 }, { rewards = { reward("Story") } }) })
    snapshot.icons = localIcons
    lu.assertEquals(guide.project(snapshot).rows[1].icon, "")
end

function TestRoomGuide.testAVariantsMarkFollowsItsBaseIcon()
    -- Big Bones draws the Bones icon twice over: `x2`, on its collect and its door.
    local rows, icons = fixtureRows("fg.execution.json", "golden-g-b1-e1")
    lu.assertEquals(rows, {
        { instruction = "Collect", icon = marked(icons, "MetaCurrency", "x2") },
        { instruction = "Choose Door 1", icon = marked(icons, "MetaCurrency", "x2") },
    })
    -- A Small drop reads `-`.
    rows, icons = fixtureRows("surface-trait-fences.execution.json", "surface-n-combat05-sideDoor1")
    lu.assertEquals(rows[1], { instruction = "Collect", icon = marked(icons, "MaxManaDrop", "-") })
    -- A boosted god boon reads `+`.
    rows, icons = fixtureRows("fg.execution.json", "golden-f-b6-e1")
    lu.assertEquals(rows[1], { instruction = "Collect", icon = marked(icons, "HeraIconSpin0032", "+") })
end

function TestRoomGuide.testAChallengeSwitchReadsAsHowItsFightEnds()
    local cases = {
        { "underworld-f-switches.execution.json", "golden-f-b5-e1", "Succeed",
            "cauldron_perfectclearchallengeswitch" },
        { "underworld-f-switches.execution.json", "golden-f-b8-e1", "Finish", "cauldron_trove" },
        { "underworld-f-switches-failed-left.execution.json", "golden-f-b5-e1", "Fail",
            "cauldron_perfectclearchallengeswitch" },
        { "underworld-f-switches-failed-left.execution.json", "golden-f-b8-e1", "Quit", "cauldron_trove" },
    }
    for _, case in ipairs(cases) do
        local rows, icons = fixtureRows(case[1], case[2])
        local found = false
        for _, value in ipairs(rows) do
            if value.instruction == case[3] then
                lu.assertEquals(value.icon, iconCell(icons, case[4]), case[2])
                found = true
            end
        end
        lu.assertTrue(found, case[1] .. " " .. case[2])
    end
end

function TestRoomGuide.testTheKeepsakeRackEquipsItsKeepsake()
    local rows, icons = fixtureRows("surface-trait-fences.execution.json", "surface-o-preboss:postboss")
    lu.assertEquals(rows[1], { instruction = "Use Fountain", icon = "" })
    lu.assertEquals(rows[2], { instruction = "Equip", icon = iconCell(icons, "Keepsake_32") })
    -- A keepsake without an icon keeps its name; the rack's own icon is not shown.
    local rack = row("rack", "use", { kind = "object", object = "keepsakeRack", name = "Keepsake Rack",
        icon = "Rack" }, { keepsake = { keepsakeKey = "BlockDeathKeepsake", name = "Engraved Pin" } })
    local snapshot = room({ rack })
    snapshot.icons = { Rack = { texture = "Items\\Rack", visibleHeight = 70 } }
    lu.assertEquals(guide.project(snapshot).rows, { { instruction = "Equip Engraved Pin", icon = "" } })
end

function TestRoomGuide.testATransformShowsItsOriginalAndCollectsTheResultOnTheNextRow()
    local rows, icons = fixtureRows("surface-o-sea-star-copy-artificer.execution.json", "surface-o-combat07")
    lu.assertEquals(rows[3], { instruction = "Transform", icon = marked(icons, "MetaCurrency", "x2") })
    lu.assertEquals(rows[4], { instruction = "Collect", icon = iconCell(icons, "MaxHealthDrop_Preview") })
end

function TestRoomGuide.testRegistrationNamesEachPlanIconOnTheGamesIconsTable()
    local plan = assert(protocol.decode(fixtures.decode("surface-n.execution.json")))
    _G.rom = nil
    lu.assertFalse(guide.registerIcons(plan.guideIcons))
    _G.rom = { game = {} }
    lu.assertFalse(guide.registerIcons(plan.guideIcons))
    local gameIcons = { Boss = "GUI\\Boss" }
    _G.rom = { game = { Icons = gameIcons } }
    lu.assertTrue(guide.registerIcons(plan.guideIcons))
    local count = 0
    for key, icon in pairs(plan.guideIcons) do
        lu.assertEquals(gameIcons["RP_" .. key], icon.texture)
        count = count + 1
    end
    lu.assertTrue(count > 0)
    lu.assertEquals(gameIcons.Boss, "GUI\\Boss")
end

function TestRoomGuide.testBackToDropsTheCurrentBiome()
    local function back(current, destination)
        return guide.project({ kind = "navigation", nativeRoomName = current, rows = {},
            isDone = function() return false end,
            navigation = { kind = "return", gameName = destination } }).footer
    end
    lu.assertEquals(back("N_Sub02", "N_Combat23"), "Back to Combat 23")
    lu.assertEquals(back("N_Sub02", "N_Hub"), "Back to Hub")
    lu.assertEquals(back("F_Combat03", "N_Combat07"), "Back to Ephyra Combat 7")
    lu.assertNil(guide.project(nil))
    lu.assertNil(guide.project({ kind = "room", occurrence = { gameName = "F_Combat01" } }))
end

function TestRoomGuide.testRouteOwnedNavigationNamesReturnsAndTheHubStay()
    local side = { id = "side", gameName = "N_Sub01", overview = {} }
    local secondSide = { id = "second-side", gameName = "N_Sub02", overview = {} }
    local parent = {
        id = "parent", gameName = "N_Combat05",
        overview = { localSlots = { { room = { id = "side" } }, { room = { id = "second-side" } } } },
    }
    local nextMain = { id = "next-main", gameName = "N_Combat02", overview = {} }
    local preboss = { id = "preboss", gameName = "N_PreBoss01", overview = {} }
    local hub = { room = { gameName = "N_Hub" },
        slots = { { room = { id = "parent" } }, { room = { id = "next-main" } } },
        finalHandoff = { id = "preboss" }, departures = {},
    }
    local state = route.new({
        selectedOccurrenceIds = { "parent", "side", "second-side", "next-main", "preboss" },
        occurrencesById = {
            side = side, ["second-side"] = secondSide, parent = parent,
            prehub = { id = "prehub", gameName = "N_PreHub01", overview = { hub = hub } },
            ["next-main"] = nextMain, preboss = preboss,
        },
    })
    assert(route.enter(state, "parent", "N_Combat05"))
    lu.assertNil(route.guideNavigation(state))
    assert(route.exit(state))
    assert(route.enter(state, "side", "N_Sub01"))
    lu.assertEquals(route.guideNavigation(state), { kind = "return", gameName = "N_Combat05" })
    assert(route.exit(state))
    state.transparentNativeRoom = "N_Combat05"
    lu.assertNil(route.guideNavigation(state))
    assert(route.enter(state, "second-side", "N_Sub02"))
    assert(route.exit(state))
    state.transparentNativeRoom = "N_Combat05"
    lu.assertEquals(route.guideNavigation(state), { kind = "return", gameName = "N_Hub" })
    state.transparentNativeRoom = "N_Hub"
    lu.assertEquals(route.guideNavigation(state), { kind = "hub", hub = hub, visits = 1 })
    assert(route.enter(state, "next-main", "N_Combat02"))
    lu.assertEquals(route.guideNavigation(state), { kind = "return", gameName = "N_Hub" })
    assert(route.exit(state))
    state.transparentNativeRoom = "N_Hub"
    lu.assertEquals(route.guideNavigation(state), { kind = "hub", hub = hub, visits = 2 })
end

function TestRoomGuide.testStoryAndMinibossTitlesNameTheirOccupants()
    local expected = {
        F_Story01 = "Erebus Arachne", G_Story01 = "Oceanus Narcissus",
        H_Bridge01 = "Fields Echo", I_Story01 = "Tartarus Hades",
        N_Story01 = "Ephyra Medea", O_Story01 = "Thessaly Circe", P_Story01 = "Olympus Dionysus",
        F_MiniBoss01 = "Erebus Root-Stalker", F_MiniBoss02 = "Erebus Shadow-Spiller",
        F_MiniBoss03 = "Erebus Master-Slicer", G_MiniBoss01 = "Oceanus Deep Serpent",
        G_MiniBoss02 = "Oceanus King Vermin", G_MiniBoss03 = "Oceanus Hellifish",
        H_MiniBoss01 = "Fields Phantom", H_MiniBoss02 = "Fields Queen Lamia",
        I_MiniBoss01 = "Tartarus The Verminancer", I_MiniBoss02 = "Tartarus Goldwrath",
        N_MiniBoss01 = "Ephyra Satyr Champion", N_MiniBoss02 = "Ephyra Erymanthian Boar",
        O_MiniBoss01 = "Thessaly Charybdis", O_MiniBoss02 = "Thessaly The Yargonaut",
        P_MiniBoss01 = "Olympus Talos", P_MiniBoss02 = "Olympus Mega-Dracon",
        Q_MiniBoss02 = "Summit Brute", Q_MiniBoss03 = "Summit Tail",
        Q_MiniBoss04 = "Summit Eye", Q_MiniBoss05 = "Summit Stalker",
    }
    for name, title in pairs(expected) do
        lu.assertEquals(guide.project({ kind = "navigation", nativeRoomName = name, rows = {},
            isDone = function() return false end }).header, title)
    end
end

function TestRoomGuide.testOverlayRefreshesOnlyOnProjectionChangesAndClearsOnToggle()
    local callbacks, lines, tables, refreshes = {}, {}, {}, 0
    local enabled, snapshot, failInspection = true, room({ row("a", "collect", reward("Pom")) }), false
    local module = {
        overlays = {
            order = { module = 30 },
            createLine = function(name, spec) lines[name] = spec end,
            createTable = function(name, spec) tables[name] = spec end,
            onCommit = function(callback) callbacks.commit = callback end,
            onInterval = function(_, seconds, callback)
                callbacks.interval, callbacks.seconds = callback, seconds
            end,
        },
    }
    guide.attach(module, function()
        if failInspection then error("presentation failure") end
        return snapshot
    end, function() return enabled end)
    for _, name in ipairs({ "room-guide-header", "room-guide-divider", "room-guide-footer" }) do
        lu.assertEquals(lines[name].hudVisibility, "independent", name)
    end
    lu.assertEquals(tables["room-guide-rows"].hudVisibility, "independent")
    -- The icon column sits at the screen edge, after the instruction.
    lu.assertEquals(tables["room-guide-rows"].columns,
        { { key = "instruction", minWidth = 240 }, { key = "icon", minWidth = 64 } })
    -- The divider sits between the header and the rows.
    lu.assertTrue(lines["room-guide-header"].order < lines["room-guide-divider"].order)
    lu.assertTrue(lines["room-guide-divider"].order < tables["room-guide-rows"].order)
    lu.assertTrue(tables["room-guide-rows"].order + guide.MAX_ROWS <= lines["room-guide-footer"].order)
    local overlay = {
        setLine = function(name, value) lines[name].value = value end,
        setTable = function(name, value) tables[name].value = value end,
        refreshOwned = function() refreshes = refreshes + 1 end,
    }
    local runtime = {}
    callbacks.commit(nil, runtime, overlay)
    callbacks.interval(nil, runtime, overlay)
    lu.assertEquals(callbacks.seconds, 0.25)
    lu.assertEquals(refreshes, 1)
    lu.assertEquals(tables["room-guide-rows"].value, { { instruction = "Collect Pom", icon = "" } })
    lu.assertEquals(lines["room-guide-divider"].value, { text = guide.DIVIDER })
    lu.assertTrue(lines["room-guide-divider"].visible())
    enabled = false
    callbacks.interval(nil, runtime, overlay)
    lu.assertEquals(refreshes, 2)
    lu.assertEquals(tables["room-guide-rows"].value, {})
    lu.assertFalse(lines["room-guide-divider"].visible())
    snapshot = nil
    enabled = true
    callbacks.interval(nil, runtime, overlay)
    lu.assertEquals(refreshes, 2)
    failInspection = true
    lu.assertTrue(pcall(callbacks.interval, nil, runtime, overlay))
    lu.assertEquals(refreshes, 2)
end

local function assertFits(text, context)
    if text == nil then return end
    lu.assertTrue(guide.length(text) <= guide.ROW_LIMIT, context .. ": " .. text)
    lu.assertNil(text:find("…", 1, true), context .. " needed the safety cut: " .. text)
end

local function assertProjectionFits(projection, context)
    if projection == nil then return end
    assertFits(projection.header, context .. " header")
    assertFits(projection.footer, context .. " footer")
    for index, value in ipairs(projection.rows) do assertFits(value.instruction, context .. " row " .. index) end
end

function TestRoomGuide.testEveryFixtureGuideFitsWithoutTheSafetyCut()
    local listing = assert(io.popen('ls "' .. fixtures.root .. '"'))
    local checked, hubRows = 0, 0
    local pending = function() return false end
    for fileName in listing:lines() do
        if fileName:match("%.execution%.json$") then
            local plan = assert(protocol.decode(fixtures.decode(fileName)))
            local state = route.new(plan)
            local index = plan.startState and plan.startState.occurrenceIndex or nil
            if type(index) == "number" then state.index = index end
            for _ = state.index, #plan.selectedOccurrenceIds do
                local occurrence = route.expected(state)
                if occurrence == nil or not route.enter(state, occurrence.id, occurrence.gameName) then break end
                local projection = guide.project({ kind = "room", occurrence = occurrence,
                    rows = occurrence.roomGuide, isDone = pending, navigation = route.guideNavigation(state),
                    icons = plan.guideIcons })
                assertProjectionFits(projection, fileName .. " " .. occurrence.id)
                checked = checked + 1
                if not route.exit(state) then break end
                for _, native in ipairs({ "N_Hub", occurrence.gameName }) do
                    state.transparentNativeRoom = native
                    local navigation = route.guideNavigation(state)
                    local hub = navigation and navigation.hub
                    local rows = hub and require("mods.room.guide_progress").hubStay(hub, navigation.visits) or {}
                    hubRows = hubRows + #rows
                    assertProjectionFits(guide.project({ kind = "navigation", nativeRoomName = native,
                        rows = rows, isDone = pending, navigation = navigation, icons = plan.guideIcons }),
                        fileName .. " after " .. occurrence.id)
                end
                state.transparentNativeRoom = nil
            end
        end
    end
    listing:close()
    lu.assertTrue(checked > 100)
    lu.assertTrue(hubRows > 0)
end

function TestRoomGuide.testTheOverlayRegistersIconsAndRefreshesWhenARowsIconChanges()
    local callbacks, tables, refreshes = {}, {}, 0
    local gameIcons = {}
    _G.rom = { game = { Icons = gameIcons } }
    local pom = { kind = "reward", rewardType = "Pom", name = "Pom", icon = "PomIcon" }
    local snapshot = room({ row("a", "collect", pom) })
    snapshot.icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 112 } }
    guide.attach({ overlays = {
        order = { module = 30 }, createLine = function() end,
        createTable = function(name, spec) tables[name] = spec end,
        onCommit = function() end,
        onInterval = function(_, _, callback) callbacks.interval = callback end,
    } }, function() return snapshot end, function() return true end)
    local overlay = {
        setLine = function() end,
        setTable = function(name, value) tables[name].value = value end,
        refreshOwned = function() refreshes = refreshes + 1 end,
    }
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(gameIcons.RP_PomIcon, "Items\\Pom")
    lu.assertEquals(tables["room-guide-rows"].value[1].icon,
        { text = "{!Icons.RP_PomIcon}", textArgs = { TextSymbolScale = guide.LINE_TARGET / 112 } })
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 1)
    -- Same text, another icon height: the row refreshes with the new scale.
    snapshot.icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 56 } }
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 2)
    lu.assertEquals(tables["room-guide-rows"].value[1].icon.textArgs, { TextSymbolScale = guide.LINE_TARGET / 56 })
    -- Same text, no icon: the row refreshes with an empty cell.
    pom.icon = nil
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 3)
    lu.assertEquals(tables["room-guide-rows"].value[1].icon, "")
end
