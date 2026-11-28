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

-- Each row's visible text, its first segment without format tags.
local function texts(projection)
    local result = {}
    for index, value in ipairs(projection.rows) do result[index] = guide.visible(value.segments[1].text) end
    return result
end

-- A row text drawn whole in `format`.
local function tagged(format, verb, rest) return "{#" .. format .. "}" .. verb .. (rest or "") .. "{#Prev}" end
local function go(rest) return tagged("RP_VerbPath", "Go", rest) end

-- A rendered row: its text, then its icon segments.
local function line(text, ...) return { segments = { { text = text }, ... } } end

-- The icon segment the plan's icon `key` renders, with `suffix` after it.
local function icon(icons, key, suffix)
    local value = icons[key]
    local scale = math.min(guide.LINE_TARGET / value.visibleHeight, guide.ICON_MAX_WIDTH / value.visibleWidth)
    if suffix == nil then
        return { icon = "RP_" .. key, scale = scale, width = math.ceil(value.visibleWidth * scale),
            offset = math.floor(value.padRight * scale + 0.5) }
    end
    return { icon = "RP_" .. key, scale = scale, suffix = suffix, offset = 0,
        width = math.ceil((value.visibleWidth + math.max(value.padRight, 0)) * scale)
            + #suffix * guide.SUFFIX_CHARACTER_WIDTH }
end

-- One fixture occurrence's room guide as the module renders it.
local function fixtureRows(fileName, occurrenceId)
    local plan = assert(protocol.decode(fixtures.decode(fileName)))
    local occurrence = plan.occurrencesById[occurrenceId]
    return guide.project({ kind = "room", occurrence = occurrence, rows = occurrence.roomGuide,
        isDone = function() return false end, icons = plan.guideIcons }).rows, plan.guideIcons
end

-- The rendered row whose text is `text`.
local function rowWithText(rows, text)
    for _, value in ipairs(rows) do
        if guide.visible(value.segments[1].text) == text then return value end
    end
    error("no row " .. text)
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
    lu.assertEquals(projection.rows, {
        line("Collect Pom"), line("Buy Hera"), line("Rush Zeus"), line(tagged("RP_VerbChange", "Sell", " Heaven Strike")),
        line(tagged("RP_VerbInteract", "Talk to", " Artemis")), line(tagged("RP_VerbInteract", "Use", " Fountain")),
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
        row(EXIT, "go", { kind = "door", index = 2 }),
    }
    local projection = guide.project(room(rows, nil, { kind = "return", gameName = "N_Hub" }))
    -- A door with neither a reward icon nor a preview keeps its number.
    lu.assertEquals(texts(projection), { "Collect Pom", "Go Door 2" })
    lu.assertNil(projection.footer)
    for additional, text in pairs({ chaos = "Go Chaos", zagreusContract = "Go Contract" }) do
        projection = guide.project(room({ row(EXIT, "go", { kind = "door", additional = additional }) }))
        lu.assertEquals(texts(projection), { text })
    end
    -- A room without a door choice still names where it returns to.
    projection = guide.project(room({ row("a", "collect", reward("Pom")) }, nil,
        { kind = "return", gameName = "N_Hub" }))
    lu.assertEquals(projection.footer, "{#RP_VerbPath}Go back{#Prev}")
end

function TestRoomGuide.testAShortDividerTopsTheRowsWithoutATitle()
    local projection = guide.project(room({ row("a", "collect", reward("Pom")) }))
    lu.assertNil(projection.header)
    lu.assertEquals(projection.divider, guide.DIVIDER)
    lu.assertEquals(guide.length(guide.DIVIDER), 12)
    -- A room with nothing left to do shows nothing.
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
        row(EXIT, "go", { kind = "door", index = 1 }),
    }
    lu.assertEquals(texts(guide.project(room(rows, { b = true }))), { "Collect Pom", "Go Door 1" })
    lu.assertEquals(texts(guide.project(room(rows, { a = true, b = true }))), { "Go Door 1" })
end

-- An Ephyra Hub door keeps the plan's room number, or `!` for a miniboss, beside its reward.
function TestRoomGuide.testHubDoorsReadTheirRoomNumberOrMiniboss()
    local plan = assert(protocol.decode(fixtures.decode("dream-mixed-prefix.execution.json")))
    local icons = plan.guideIcons
    local hub = plan.occurrencesById["dream-n-prehub"].overview.hub
    local function stay(visits)
        return guide.project({ kind = "navigation", nativeRoomName = "N_Hub",
            rows = require("mods.room.guide_progress").hubStay(hub, visits),
            isDone = function() return false end, navigation = { kind = "hub", hub = hub, visits = visits },
            icons = icons })
    end
    local first = stay(0)
    lu.assertNil(first.header)
    lu.assertEquals(first.rows, {
        line(tagged("RP_VerbInteract", "Use", " Fountain")),
        line(go(" #5"), icon(icons, "HermesIconSpin0032")),
    })
    lu.assertNil(first.footer)
    lu.assertEquals(stay(1).rows, { line(go(" !"), icon(icons, "HeraIconSpin0032")) })
    lu.assertEquals(stay(2).rows, { line(go(" #2"), icon(icons, "MaxManaDrop", "x2")) })
    -- The Story slot shows its preview art and no room name; the catalog's Story art.
    local slots = { slots = { { slotKey = "story", room = { gameName = "N_Story01" } } } }
    local storyIcons = { Story = { texture = "Items\\Loot\\PreviewOnly\\Story", visibleHeight = 150,
        visibleWidth = 111,
        padLeft = 0, padRight = 0 } }
    local snapshot = { kind = "navigation", nativeRoomName = "N_Hub", isDone = function() return false end,
        rows = { row("visit", "go", { kind = "door", hubSlotKey = "story", icon = "Story" }) },
        navigation = { kind = "hub", hub = slots, visits = 0 }, icons = storyIcons }
    lu.assertEquals(guide.project(snapshot).rows, { line(go(), icon(storyIcons, "Story")) })
    -- Without an icon a Hub door names its slot's room.
    snapshot.rows[1].subject.icon = nil
    lu.assertEquals(texts(guide.project(snapshot)), { "Go Medea" })
end

-- A door leading to a miniboss room, in any biome, reads `!` before its rewards.
function TestRoomGuide.testAMinibossDoorReadsItsMark()
    local rows, icons = fixtureRows("fg.execution.json", "golden-f-b5-e1")
    lu.assertEquals(rows[#rows], line(go(" !"), icon(icons, "HeraIconSpin0032")))
    -- A room whose door the game draws nothing on publishes no choose row.
    rows, icons = fixtureRows("dream-mixed-prefix.execution.json", "Q:start")
    lu.assertEquals(rows, { line("Collect", icon(icons, "ApolloIconSpin0032")) })
end

-- An Ephyra side door reads by its place in the room, the plan's label.
function TestRoomGuide.testSideDoorsReadByTheirPlaceInTheRoom()
    local rows, icons = fixtureRows("surface-n.execution.json", "surface-n-combat05")
    lu.assertEquals(rows, {
        line("Collect", icon(icons, "HermesIconSpin0032")),
        line(go(" Top Right")),
        line(go(" Top Left")),
    })
    -- Back in the restored main room the guide still reads its side doors.
    local side = row("first", "go", { kind = "door", localSlotKey = "sideDoor1", label = "Top Left" })
    lu.assertEquals(guide.project({ kind = "navigation", nativeRoomName = "N_Combat05", rows = { side },
        isDone = function() return false end }).rows, { line(go(" Top Left")) })
end

-- A Ship wheel offer is chosen, not gone through.
function TestRoomGuide.testAShipWheelOfferStaysChoose()
    local rows, icons = fixtureRows("dream-o-skipped-ship.execution.json", "dream-o-first-ship")
    lu.assertEquals(rows[1], line(tagged("RP_VerbPath", "Choose"), icon(icons, "MetaCurrency")))
end

-- The whole text takes its verb group's format; take verbs keep the line's own.
function TestRoomGuide.testEachVerbGroupWrapsItsWholeText()
    local projection = guide.project(room({
        row("take", "buy", reward("Pom")),
        row("change", "goldify", reward("Pom")),
        row("interact", "talkTo", { kind = "npc", npcKey = "Artemis", name = "Artemis" }),
        row("path", "go", { kind = "door", hubSlotKey = "a", roomNumber = 23 }),
    }))
    lu.assertEquals(projection.rows, {
        line("Buy Pom"),
        line("{#RP_VerbChange}Goldify Pom{#Prev}"),
        line("{#RP_VerbInteract}Talk to Artemis{#Prev}"),
        line("{#RP_VerbPath}Go #23{#Prev}"),
    })
    -- A row's icons are separate segments after its tagged text.
    local pom = { kind = "reward", rewardType = "Pom", name = "Pom", icon = "PomIcon" }
    local icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 112, visibleWidth = 112,
        padLeft = 0, padRight = 0 } }
    local snapshot = room({
        row("take", "collect", pom),
        row("change", "reroll", pom),
        row("path", "go", { kind = "door", roomNumber = 23 }, { rewards = { pom } }),
        row("miniboss", "go", { kind = "door", index = 1, miniboss = true }, { rewards = { pom } }),
    })
    snapshot.icons = icons
    lu.assertEquals(guide.project(snapshot).rows, {
        line("Collect", icon(icons, "PomIcon")),
        line("{#RP_VerbChange}Reroll{#Prev}", icon(icons, "PomIcon")),
        line("{#RP_VerbPath}Go #23{#Prev}", icon(icons, "PomIcon")),
        line("{#RP_VerbPath}Go !{#Prev}", icon(icons, "PomIcon")),
    })
    lu.assertEquals(guide.GROUP_FORMATS,
        { change = "RP_VerbChange", interact = "RP_VerbInteract", path = "RP_VerbPath" })
end

-- The 24-character budget counts what shows; format tags take none of it.
function TestRoomGuide.testTheBudgetCountsVisibleTextOnly()
    lu.assertEquals(guide.length("{#RP_VerbPath}Go Top Left{#Prev}"), 11)
    lu.assertEquals(guide.visible("{#RP_VerbPath}Go Top Left{#Prev}"), "Go Top Left")
    -- A name filling the budget after its verb is kept whole and still tagged.
    local name = string.rep("a", guide.ROW_LIMIT - #"Use ")
    local text = guide.project(room({ row("a", "use", { kind = "object", object = "fountain", name = name }) }))
        .rows[1].segments[1].text
    lu.assertEquals(text, tagged("RP_VerbInteract", "Use", " " .. name))
    lu.assertEquals(guide.length(text), guide.ROW_LIMIT)
    -- An overlong one is cut on its visible characters.
    text = guide.project(room({ row("a", "use", { kind = "object", object = "fountain", name = name .. "b" }) }))
        .rows[1].segments[1].text
    lu.assertEquals(text, tagged("RP_VerbInteract", "Use", " " .. name:sub(1, #name - 1) .. "…"))
    lu.assertEquals(guide.length(text), guide.ROW_LIMIT)
end

function TestRoomGuide.testFormatRegistrationCreatesTheThreeVerbFormats()
    _G.rom = { game = {} }
    lu.assertFalse(guide.registerFormats())
    local created = {}
    _G.rom = { game = { CreateFormatContainer = function(format) created[format.Name] = format end } }
    lu.assertTrue(guide.registerFormats())
    lu.assertEquals(created, {
        RP_VerbPath = { Name = "RP_VerbPath", AutoSetDataProperties = true, Graft = true, Color = { 50, 205, 50, 255 } },
        RP_VerbChange = { Name = "RP_VerbChange", AutoSetDataProperties = true, Graft = true,
            Color = { 255, 240, 100, 255 } },
        RP_VerbInteract = { Name = "RP_VerbInteract", AutoSetDataProperties = true, Graft = true,
            Color = { 65, 105, 225, 255 } },
    })
end

function TestRoomGuide.testSubjectNamesComeFromThePlanNotTheGame()
    _G.GetDisplayName = function() return "Native Name" end
    lu.assertEquals(texts(guide.project(room({ row("a", "collect", reward("Nectar")) }))), { "Collect Nectar" })
end

function TestRoomGuide.testOverflowSpendsTheLastRowOnTheOmittedCount()
    local rows = {}
    local pom = { kind = "reward", rewardType = "Pom", name = "Pom", icon = "PomIcon" }
    for index = 1, 8 do rows[index] = row("row" .. index, "collect", pom) end
    local icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 112, visibleWidth = 100,
        padLeft = 0, padRight = 0 } }
    local snapshot = room(rows)
    snapshot.icons = icons
    local projection = guide.project(snapshot)
    lu.assertEquals(#projection.rows, guide.MAX_ROWS)
    lu.assertEquals(projection.rows[5], line("Collect", icon(icons, "PomIcon")))
    -- The marker row has no icon.
    lu.assertEquals(projection.rows[6], line("+3 more"))
    snapshot = room(rows, { row1 = true, row2 = true })
    snapshot.icons = icons
    projection = guide.project(snapshot)
    lu.assertEquals(#projection.rows, 6)
    lu.assertEquals(projection.rows[6], line("Collect", icon(icons, "PomIcon")))
end

-- An icon is scaled to the line target by its visible height; its slot holds its
-- scaled visible width and the mark after it.
function TestRoomGuide.testAnIconSegmentIsScaledToTheLineAndSizedToItsVisibleWidth()
    local icons = { Wide = { texture = "Items\\Wide", visibleHeight = 112, visibleWidth = 140,
        padLeft = 0, padRight = 0 } }
    local snapshot = room({
        row("a", "collect", { kind = "reward", rewardType = "Wide", name = "Wide", icon = "Wide" }),
        row("b", "collect", { kind = "reward", rewardType = "WideBig", name = "Big Wide", icon = "Wide", mark = "x2" }),
    })
    snapshot.icons = icons
    local rows = guide.project(snapshot).rows
    lu.assertEquals(rows[1].segments[2], { icon = "RP_Wide", scale = 0.5, width = 70, offset = 0 })
    lu.assertEquals(rows[2].segments[2], { icon = "RP_Wide", scale = 0.5, suffix = "x2", offset = 0,
        width = 70 + 2 * guide.SUFFIX_CHARACTER_WIDTH })
end

-- Each icon's box shifts by its frame's scaled right padding so the visible part
-- ends at its slot's edge; a marked icon keeps its box and its slot holds the
-- padding before the mark. The plan's own icons: a boon's padded frame, a
-- keepsake portrait whose visible part is declared past its frame, a Big drop.
function TestRoomGuide.testAnIconBoxShiftsItsVisiblePartOntoItsSlot()
    local icons = {
        AresIconSpin0032 = assert(protocol.decode(fixtures.decode("dream-mixed-prefix.execution.json")))
            .guideIcons.AresIconSpin0032,
        Dionysus = assert(protocol.decode(fixtures.decode("surface-generated-precombat.execution.json")))
            .guideIcons.Dionysus,
        MaxManaDrop = assert(protocol.decode(fixtures.decode("automatic-boss.execution.json")))
            .guideIcons.MaxManaDrop,
    }
    lu.assertEquals({ icons.AresIconSpin0032.padRight, icons.Dionysus.padRight, icons.MaxManaDrop.padRight },
        { 35, -7, 85 })
    local function collect(key, mark)
        return row(key .. (mark or ""), "collect", { kind = "reward", rewardType = key, name = key, icon = key, mark = mark })
    end
    local snapshot = room({
        collect("AresIconSpin0032"), collect("Dionysus"), collect("Dionysus", "x2"), collect("MaxManaDrop", "x2"),
    })
    snapshot.icons = icons
    local rows = guide.project(snapshot).rows
    -- 84 px tall at 56: 35 px of right padding is 23.3 px on screen.
    lu.assertEquals(rows[1].segments[2], { icon = "RP_AresIconSpin0032", scale = 56 / 84, width = 38, offset = 23 })
    -- Declared 7 px past the frame: the box moves left.
    lu.assertEquals(rows[2].segments[2], { icon = "RP_Dionysus", scale = 56 / 118, width = 55, offset = -3 })
    -- The drawn frame already ends inside the declared part, so the mark needs no extra room.
    lu.assertEquals(rows[3].segments[2], { icon = "RP_Dionysus", scale = 56 / 118, suffix = "x2", offset = 0,
        width = 55 + 2 * guide.SUFFIX_CHARACTER_WIDTH })
    -- (159 + 85) px at 0.28 is 68.3 px of art and padding before the mark.
    lu.assertEquals(rows[4].segments[2], { icon = "RP_MaxManaDrop", scale = 0.28, suffix = "x2", offset = 0,
        width = 69 + 2 * guide.SUFFIX_CHARACTER_WIDTH })
end

-- Wide art is scaled down, uniformly, to fit the width box.
function TestRoomGuide.testWideArtFitsTheWidthBox()
    local rows, icons = fixtureRows("dream-o-skipped-ship.execution.json", "O:start")
    local arrow = icons.PostBossAhead
    local scale = guide.ICON_MAX_WIDTH / arrow.visibleWidth
    lu.assertTrue(scale < guide.LINE_TARGET / arrow.visibleHeight)
    lu.assertEquals(rows[#rows], line(go(), { icon = "RP_PostBossAhead", scale = scale,
        width = math.ceil(arrow.visibleWidth * scale), offset = 23 }))
    lu.assertTrue(rows[#rows].segments[2].width <= guide.ICON_MAX_WIDTH)
end

function TestRoomGuide.testARowWithAnIconIsItsVerbAndTheSubjectsIcon()
    local rows, icons = fixtureRows("surface-n.execution.json", "surface-n-opening")
    lu.assertEquals(rows, {
        line("Collect", icon(icons, "ApolloIconSpin0032")),
        line(go(), icon(icons, "AresIconSpin0032")),
    })
    -- A door reroll shows the reward it rerolls away.
    rows, icons = fixtureRows("underworld-f-cut-end-rerolls.execution.json", "golden-f-b2-e1")
    lu.assertEquals(rowWithText(rows, "Reroll"), line(tagged("RP_VerbChange", "Reroll"), icon(icons, "MaxManaDrop")))
end

function TestRoomGuide.testAVariantsMarkFollowsItsBaseIcon()
    -- Big Bones draws the Bones icon twice over: `x2`, on its collect and its door.
    local rows, icons = fixtureRows("fg.execution.json", "golden-g-b1-e1")
    lu.assertEquals(rows, {
        line("Collect", icon(icons, "MetaCurrency", "x2")),
        line(go(), icon(icons, "MetaCurrency", "x2")),
    })
    -- A Small drop reads `-`.
    rows, icons = fixtureRows("surface-trait-fences.execution.json", "surface-n-combat05-sideDoor1")
    lu.assertEquals(rows[1], line("Collect", icon(icons, "MaxManaDrop", "-")))
    -- A boosted god boon reads `+`.
    rows, icons = fixtureRows("fg.execution.json", "golden-f-b6-e1")
    lu.assertEquals(rows[1], line("Collect", icon(icons, "HeraIconSpin0032", "+")))
end

-- A door shows every reward the game shows on it, in order, each its own icon.
function TestRoomGuide.testADoorShowsEachOfItsRewards()
    -- A Fields door shows each cage's reward.
    local rows, icons = fixtureRows("underworld-fgh.execution.json", "golden-h-miniboss01")
    lu.assertEquals(rows[2], line(go(), icon(icons, "MoneyDrop_Preview"), icon(icons, "ApolloIconSpin0032"),
        icon(icons, "HestiaIconSpin0032")))
    rows, icons = fixtureRows("underworld-fgh.execution.json", "golden-h-combat02")
    lu.assertEquals(rowWithText(rows, "Go"), line(go(), icon(icons, "HermesIconSpin0032"),
        icon(icons, "WeaponUpgrade_Preview")))
    -- A Trial door shows both gods.
    rows, icons = fixtureRows("surface-nopq.execution.json", "surface-o-combat01")
    lu.assertEquals(rows[3], line(go(), icon(icons, "AresIconSpin0032"),
        icon(icons, "HephaestusIconSpin0032")))
    -- A reward without an icon is skipped, and at most three icons show.
    local localIcons = { Hera = { texture = "Items\\Hera", visibleHeight = 70, visibleWidth = 70,
        padLeft = 0, padRight = 0 } }
    local hera = { kind = "reward", rewardType = "Boon", source = "HeraUpgrade", name = "Hera", icon = "Hera" }
    local snapshot = room({ row(EXIT, "go", { kind = "door", index = 1 },
        { rewards = { reward("Story"), hera, hera, hera, hera } }) })
    snapshot.icons = localIcons
    local hasIcon = icon(localIcons, "Hera")
    lu.assertEquals(guide.project(snapshot).rows, { line(go(), hasIcon, hasIcon, hasIcon) })
    -- A door whose rewards have no icon keeps its number.
    snapshot = room({ row(EXIT, "go", { kind = "door", index = 1 }, { rewards = { reward("Story") } }) })
    snapshot.icons = localIcons
    lu.assertEquals(guide.project(snapshot).rows, { line(go(" Door 1")) })
end

-- A door that shows no reward shows the game's preview art.
function TestRoomGuide.testARewardlessDoorShowsItsPreview()
    local cases = {
        { "fresh-file-fghi.execution.json", "golden-i-intro", "ClockworkCountdown5" },
        { "dream-o-skipped-ship.execution.json", "O:start", "PostBossAhead" },
        { "dream-mixed-prefix.execution.json", "dream-q-foyer", "PostBossUp" },
        { "fg-ixion-chaos.execution.json", "golden-g-intro", "ChaosGate" },
        { "dream-o-skipped-ship.execution.json", "dream-o-shop", "ZagContract" },
    }
    for _, case in ipairs(cases) do
        local rows, icons = fixtureRows(case[1], case[2])
        lu.assertEquals(rows[#rows], line(go(), icon(icons, case[3])), case[2])
    end
end

-- Each planned boon screen reroll is its own row before the boon's collect row,
-- and leaves once the screen it rerolls to is shown.
function TestRoomGuide.testScreenRerollRowsLeaveAsTheScreenIsRerolled()
    local plan = assert(protocol.decode(fixtures.decode("underworld-f-screen-rerolls.execution.json")))
    local icons = plan.guideIcons
    local occurrence = plan.occurrencesById["golden-f-start"]
    local rerolled = 0
    local snapshot = { kind = "room", occurrence = occurrence, rows = occurrence.roomGuide, icons = icons,
        isDone = require("mods.room.guide_progress").room({
            occurrence = occurrence, nativeRoom = {}, route = {},
            isCompleted = function() return false end,
            screenRerolls = function() return rerolled end,
            shrineProgress = function() return "pending" end,
        }) }
    local apollo = icon(icons, "ApolloIconSpin0032")
    local door = line(go(), icon(icons, "MetaCurrency"))
    local reroll = tagged("RP_VerbChange", "Reroll")
    lu.assertEquals(guide.project(snapshot).rows,
        { line(reroll, apollo), line(reroll, apollo), line("Collect", apollo), door })
    rerolled = 1
    lu.assertEquals(guide.project(snapshot).rows, { line(reroll, apollo), line("Collect", apollo), door })
    rerolled = 2
    lu.assertEquals(guide.project(snapshot).rows, { line("Collect", apollo), door })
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
        lu.assertEquals(rowWithText(rows, case[3]), line(tagged("RP_VerbInteract", case[3]), icon(icons, case[4])), case[2])
    end
end

function TestRoomGuide.testTheKeepsakeRackEquipsItsKeepsakeAndTheFountainIsUsed()
    local rows, icons = fixtureRows("surface-trait-fences.execution.json", "surface-o-preboss:postboss")
    lu.assertEquals(rows[1], line(tagged("RP_VerbInteract", "Use", " Fountain")))
    lu.assertEquals(rows[2], line(tagged("RP_VerbInteract", "Equip"), icon(icons, "Keepsake_32")))
    -- A keepsake without an icon keeps its name; the rack's own icon is not shown.
    local rack = row("rack", "use", { kind = "object", object = "keepsakeRack", name = "Keepsake Rack",
        icon = "Rack" }, { keepsake = { keepsakeKey = "BlockDeathKeepsake", name = "Engraved Pin" } })
    local snapshot = room({ rack })
    snapshot.icons = { Rack = { texture = "Items\\Rack", visibleHeight = 70, visibleWidth = 70,
        padLeft = 0, padRight = 0 } }
    lu.assertEquals(guide.project(snapshot).rows, { line(tagged("RP_VerbInteract", "Equip", " Engraved Pin")) })
end

function TestRoomGuide.testATransformShowsItsOriginalAndCollectsTheResultOnTheNextRow()
    local rows, icons = fixtureRows("surface-o-sea-star-copy-artificer.execution.json", "surface-o-combat07")
    lu.assertEquals(rows[3], line(tagged("RP_VerbChange", "Transform"), icon(icons, "MetaCurrency", "x2")))
    lu.assertEquals(rows[4], line("Collect", icon(icons, "MaxHealthDrop_Preview")))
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

-- Every return reads Go back; a first entry names the room it enters.
function TestRoomGuide.testTheFooterGoesBackOrToTheRoomItEnters()
    local function footer(current, navigation)
        return guide.project({ kind = "navigation", nativeRoomName = current, rows = {},
            isDone = function() return false end, navigation = navigation }).footer
    end
    lu.assertEquals(footer("N_Sub02", { kind = "return", gameName = "N_Combat23" }), "{#RP_VerbPath}Go back{#Prev}")
    lu.assertEquals(footer("N_Combat23", { kind = "return", gameName = "N_Hub" }), "{#RP_VerbPath}Go back{#Prev}")
    lu.assertEquals(footer("N_PreHub01", { kind = "enter", gameName = "N_Hub" }), "{#RP_VerbPath}Go to Hub{#Prev}")
    lu.assertNil(footer("N_Hub", { kind = "hub", hub = {}, visits = 0 }))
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
        selectedOccurrenceIds = { "prehub", "parent", "side", "second-side", "next-main", "preboss" },
        occurrencesById = {
            side = side, ["second-side"] = secondSide, parent = parent,
            prehub = { id = "prehub", gameName = "N_PreHub01", overview = { hub = hub } },
            ["next-main"] = nextMain, preboss = preboss,
        },
    })
    -- The Hub entrance carries the Hub and enters it; the Hub's rooms return to it.
    assert(route.enter(state, "prehub", "N_PreHub01"))
    lu.assertEquals(route.guideNavigation(state), { kind = "enter", gameName = "N_Hub" })
    assert(route.exit(state))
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

-- The footers a real Ephyra plan shows: the Hub entrance, a main room with its
-- side rooms and their restores, and a main room without side rooms.
function TestRoomGuide.testEphyraFootersEnterTheHubOnceAndOtherwiseGoBack()
    local plan = assert(protocol.decode(fixtures.decode("surface-n.execution.json")))
    local state = assert(route.newAt(plan, 2))
    local function footer(kind, occurrence, native)
        local rows = occurrence and occurrence.roomGuide or {}
        return guide.project({ kind = kind, occurrence = occurrence, nativeRoomName = native, rows = rows,
            isDone = function(value) return kind == "navigation" or value.key == nil end,
            navigation = route.guideNavigation(state) }).footer
    end
    local function visit(id, gameName)
        assert(route.enter(state, id, gameName))
        local inRoom = footer("room", plan.occurrencesById[id])
        assert(route.exit(state))
        state.transparentNativeRoom = gameName
        return inRoom
    end
    lu.assertEquals(visit("surface-n-prehub", "N_PreHub01"), go(" to Hub"))
    -- The main room's side door rows replace its footer.
    lu.assertNil(visit("surface-n-combat05", "N_Combat05"))
    lu.assertEquals(visit("surface-n-combat05-sideDoor2", "N_Sub07"), go(" back"))
    state.transparentNativeRoom = "N_Combat05"
    lu.assertNil(footer("navigation", nil, "N_Combat05"))
    lu.assertEquals(visit("surface-n-combat05-sideDoor1", "N_Sub02"), go(" back"))
    state.transparentNativeRoom = "N_Combat05"
    lu.assertEquals(footer("navigation", nil, "N_Combat05"), go(" back"))
    state.transparentNativeRoom = "N_Hub"
    lu.assertNil(footer("navigation", nil, "N_Hub"))
    lu.assertEquals(visit("surface-n-miniBoss01", "N_MiniBoss01"), go(" back"))
end

function TestRoomGuide.testStoryAndMinibossRoomNamesNameTheirOccupants()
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
    for name, title in pairs(expected) do lu.assertEquals(names.room(name), title) end
end

function TestRoomGuide.testOverlayRefreshesOnlyOnProjectionChangesAndClearsOnToggle()
    local callbacks, lines, tables, refreshes = {}, {}, {}, 0
    local enabled, snapshot, failInspection = true, room({ row("a", "collect", reward("Pom")) }), false
    local module = {
        overlays = {
            order = { module = 30 },
            createLine = function(name, spec) lines[name] = spec end,
            createRows = function(name, spec) tables[name] = spec end,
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
    lu.assertNil(lines["room-guide-header"])
    for _, name in ipairs({ "room-guide-divider", "room-guide-footer" }) do
        lu.assertEquals(lines[name].hudVisibility, "independent", name)
    end
    lu.assertEquals(tables["room-guide-rows"].hudVisibility, "independent")
    lu.assertEquals(tables["room-guide-rows"].maxRows, guide.MAX_ROWS)
    -- The divider sits above the rows.
    lu.assertTrue(lines["room-guide-divider"].order < tables["room-guide-rows"].order)
    lu.assertTrue(tables["room-guide-rows"].order + guide.MAX_ROWS <= lines["room-guide-footer"].order)
    local overlay = {
        setLine = function(name, value) lines[name].value = value end,
        setRows = function(name, value) tables[name].value = value end,
        refreshOwned = function() refreshes = refreshes + 1 end,
    }
    local runtime = {}
    callbacks.commit(nil, runtime, overlay)
    callbacks.interval(nil, runtime, overlay)
    lu.assertEquals(callbacks.seconds, 0.25)
    lu.assertEquals(refreshes, 1)
    lu.assertEquals(tables["room-guide-rows"].value, { line("Collect Pom") })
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
    assertFits(projection.footer, context .. " footer")
    for index, value in ipairs(projection.rows) do assertFits(value.segments[1].text, context .. " row " .. index) end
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

function TestRoomGuide.testTheOverlayRegistersIconsAndRefreshesWhenARowsSegmentChanges()
    local callbacks, tables, refreshes = {}, {}, 0
    local gameIcons, formats = {}, 0
    _G.rom = { game = { Icons = gameIcons, CreateFormatContainer = function() formats = formats + 1 end } }
    local pom = { kind = "reward", rewardType = "Pom", name = "Pom", icon = "PomIcon" }
    local snapshot = room({ row("a", "collect", pom) })
    snapshot.icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 112, visibleWidth = 112,
        padLeft = 0, padRight = 0 } }
    guide.attach({ overlays = {
        order = { module = 30 }, createLine = function() end,
        createRows = function(name, spec) tables[name] = spec end,
        onCommit = function() end,
        onInterval = function(_, _, callback) callbacks.interval = callback end,
    } }, function() return snapshot end, function() return true end)
    local overlay = {
        setLine = function() end,
        setRows = function(name, value) tables[name].value = value end,
        refreshOwned = function() refreshes = refreshes + 1 end,
    }
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(gameIcons.RP_PomIcon, "Items\\Pom")
    lu.assertEquals(tables["room-guide-rows"].value[1], line("Collect", { icon = "RP_PomIcon", scale = 0.5, width = 56, offset = 0 }))
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 1)
    -- The verb formats are created once, on the first refresh.
    lu.assertEquals(formats, 3)
    -- Same text, another icon height: the row refreshes with the new scale.
    snapshot.icons = { PomIcon = { texture = "Items\\Pom", visibleHeight = 56, visibleWidth = 56,
        padLeft = 0, padRight = 0 } }
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 2)
    lu.assertEquals(tables["room-guide-rows"].value[1].segments[2], { icon = "RP_PomIcon", scale = 1, width = 56, offset = 0 })
    -- Same icon, now marked: the row refreshes with the suffix.
    pom.mark = "x2"
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 3)
    lu.assertEquals(tables["room-guide-rows"].value[1].segments[2].suffix, "x2")
    -- Same text, no icon: the row refreshes without its icon segment.
    pom.icon, pom.mark = nil, nil
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 4)
    lu.assertEquals(tables["room-guide-rows"].value[1], line("Collect Pom"))
end

function TestRoomGuide.testTheLegendNamesEachVerbInItsColourGroup()
    local legend = {}
    for _, section in ipairs(guide.LEGEND) do
        for _, entry in ipairs(section.entries) do
            if entry.group then legend[entry.group] = entry.text end
        end
    end
    local switchOutcomes = { Quit = true, Fail = true, Finish = true, Succeed = true }
    for verb, group in pairs(guide.VERB_GROUPS) do
        local listed = (", " .. legend[group] .. ","):find(", " .. verb .. ",", 1, true) ~= nil
        if switchOutcomes[verb] then listed = legend[group]:find("challenge switch outcomes", 1, true) ~= nil end
        lu.assertTrue(listed, verb .. " in the " .. group .. " legend")
    end
    lu.assertNil(guide.groupColor("take"))
end
