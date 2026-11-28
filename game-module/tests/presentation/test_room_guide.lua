-- luacheck: globals TestRoomGuide
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local guide = require("mods.presentation.room_guide")
local names = require("mods.presentation.names")
local protocol = require("mods.protocol.decoder")
local route = require("mods.route.session")
local art = require("mods.presentation.guide_icons.art")
local sizes = require("mods.presentation.guide_icons.sizes")

TestRoomGuide = {}

local priorRom = _G.rom
-- Art map and size entries a test adds, removed again after it.
local stubs = {}

function TestRoomGuide.tearDown()
    _G.GetDisplayName = nil
    _G.rom = priorRom
    for index = #stubs, 1, -1 do stubs[index]() end
    stubs = {}
end

-- Sets `key` of `target` to `value` for one test.
local function stub(target, key, value)
    local prior = target[key]
    target[key] = value
    stubs[#stubs + 1] = function() target[key] = prior end
end

-- Gives the reward type `rewardType` the art `path`, drawn at `size` where given, for one test.
local function stubArt(rewardType, path, size)
    stub(art.icons.rewards, rewardType, path)
    if size ~= nil then stub(sizes, path, size) end
end

local EXIT = '["chooseExit"]'

local function row(key, verb, subject, qualifiers)
    return { key = key, verb = verb, subject = subject, qualifiers = qualifiers or {} }
end

local function reward(rewardType) return { kind = "reward", rewardType = rewardType } end

-- The game's display names for one test, by text key; any other key has none.
local function localize(byKey)
    _G.GetDisplayName = function(args) return byKey[args.Text] or args.Text end
end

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

-- The blank segment every row ends with.
local MARGIN = { text = "", width = guide.RIGHT_MARGIN }

-- A rendered row: its text, then its icon segments, then the margin.
local function line(text, ...)
    local segments = { { text = text }, ... }
    segments[#segments + 1] = MARGIN
    return { segments = segments }
end

-- The size table's texture whose last path segment is `name`.
local function texture(name)
    for path in pairs(sizes) do
        if path:match("([^\\]+)$") == name then return path end
    end
    error("no texture " .. name)
end

-- The icon segment the texture named `name` renders, with `suffix` after it.
local function icon(name, suffix)
    local value = sizes[texture(name)]
    local scale = math.min(guide.LINE_TARGET / value.visibleHeight, guide.ICON_MAX_WIDTH / value.visibleWidth)
    local trim = guide.gapTrim(texture(name))
    if suffix == nil then
        return { icon = "RP_" .. name, scale = scale,
            width = math.ceil(value.visibleWidth * scale) - trim,
            offset = math.min(math.floor(value.padRight * scale + 0.5), guide.RIGHT_MARGIN + guide.SEGMENT_GAP) }
    end
    return { icon = "RP_" .. name, scale = scale, suffix = suffix, offset = 0,
        width = math.ceil((value.visibleWidth + math.max(value.padRight, 0)) * scale)
            + #suffix * guide.SUFFIX_CHARACTER_WIDTH - trim - guide.MARK_GAP_TRIM }
end

-- One fixture occurrence's room guide as the module renders it.
local function fixtureRows(fileName, occurrenceId)
    local plan = assert(protocol.decode(fixtures.decode(fileName)))
    local occurrence = plan.occurrencesById[occurrenceId]
    return guide.project({ kind = "room", occurrence = occurrence, rows = occurrence.roomGuide,
        isDone = function() return false end }).rows
end

-- The rendered row whose text is `text`.
local function rowWithText(rows, text)
    for _, value in ipairs(rows) do
        if guide.visible(value.segments[1].text) == text then return value end
    end
    error("no row " .. text)
end

-- A subject without art keeps its name after the verb.
function TestRoomGuide.testARowWithoutAnIconIsItsVerbAndSubjectName()
    localize({ HeraUnlisted = "Hera", ZeusUnlisted = "Zeus", UnlistedBoon = "Heaven Strike",
        NPC_Unlisted_01 = "Artemis", Fountain = "Fountain", UnlistedDrop = "Cinder" })
    local projection = guide.project(room({
        row("a", "collect", reward("Pom")),
        row("b", "buy", { kind = "reward", rewardType = "Boon", source = "HeraUnlisted" },
            { slot = 2, quality = "boosted" }),
        row("c", "rush", { kind = "reward", rewardType = "Boon", source = "ZeusUnlisted" }),
        row("d", "sell", { kind = "trait", traitKey = "UnlistedBoon" }),
        row("e", "talkTo", { kind = "npc", npcKey = "Unlisted" }),
        row("f", "use", { kind = "object", object = "fountain" },
            { phialTrait = { traitKey = "AresSpecialBoon" } }),
    }))
    lu.assertEquals(projection.rows, {
        line("Collect Pom"), line(tagged("RP_VerbCommerce", "Buy", " Hera")),
        line(tagged("RP_VerbCommerce", "Rush", " Zeus")), line(tagged("RP_VerbCommerce", "Sell", " Heaven Strike")),
        line(tagged("RP_VerbInteract", "Talk to", " Artemis")), line(tagged("RP_VerbInteract", "Use", " Fountain")),
    })
    projection = guide.project(room({
        row("a", "unlock", { kind = "door", index = 2 }),
        row("b", "reroll", reward("Zeus"), { place = { kind = "door", index = 1 }, result = reward("Pom") }),
        row("c", "goldify", reward("Pom")),
        row("d", "transform", reward("Ashes"), { result = reward("Health") }),
        row("e", "unlock", reward("Max Magick"), { place = { kind = "cage", index = 2 } }),
        row("f", "collect", { kind = "requiredDrop", dropKey = "UnlistedDrop" }),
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
    local hub = plan.occurrencesById["dream-n-prehub"].overview.hub
    local function stay(visits)
        return guide.project({ kind = "navigation", nativeRoomName = "N_Hub",
            rows = require("mods.room.guide_progress").hubStay(hub, visits),
            isDone = function() return false end, navigation = { kind = "hub", hub = hub, visits = visits } })
    end
    local first = stay(0)
    lu.assertNil(first.header)
    lu.assertEquals(first.rows, {
        line(tagged("RP_VerbInteract", "Use", " Fountain")),
        line(go(" #5"), icon("HermesIconSpin0032")),
    })
    lu.assertNil(first.footer)
    lu.assertEquals(stay(1).rows, { line(go(" !"), icon("HeraIconSpin0032")) })
    lu.assertEquals(stay(2).rows, { line(go(" #2"), icon("MaxManaDrop", "x2")) })
    -- The Story slot shows its preview art and no room name.
    local slots = { slots = { { slotKey = "story", room = { gameName = "N_Story01" } } } }
    local snapshot = { kind = "navigation", nativeRoomName = "N_Hub", isDone = function() return false end,
        rows = { row("visit", "go", { kind = "door", hubSlotKey = "story", preview = "story" }) },
        navigation = { kind = "hub", hub = slots, visits = 0 } }
    lu.assertEquals(guide.project(snapshot).rows, { line(go(), icon("Story")) })
    -- Without a preview a Hub door names its slot's room.
    snapshot.rows[1].subject.preview = nil
    lu.assertEquals(texts(guide.project(snapshot)), { "Go Medea" })
end

-- A door leading to a miniboss room, in any biome, reads `!` before its rewards.
function TestRoomGuide.testAMinibossDoorReadsItsMark()
    local rows = fixtureRows("fg.execution.json", "golden-f-b5-e1")
    lu.assertEquals(rows[#rows], line(go(" !"), icon("HeraIconSpin0032")))
    -- A room whose door the game draws nothing on publishes no choose row.
    rows = fixtureRows("dream-mixed-prefix.execution.json", "Q:start")
    lu.assertEquals(rows, { line("Collect", icon("ApolloIconSpin0032")) })
end

-- An Ephyra side door reads by its place in the room's map.
function TestRoomGuide.testSideDoorsReadByTheirPlaceInTheRoom()
    local rows = fixtureRows("surface-n.execution.json", "surface-n-combat05")
    lu.assertEquals(rows, {
        line("Collect", icon("HermesIconSpin0032")),
        line(go(" Top Right")),
        line(go(" Top Left")),
    })
    -- Back in the restored main room the guide still reads its side doors.
    local side = row("first", "go", { kind = "door", localSlotKey = "sideDoor1", position = "bottomRight" })
    lu.assertEquals(guide.project({ kind = "navigation", nativeRoomName = "N_Combat05", rows = { side },
        isDone = function() return false end }).rows, { line(go(" Bottom Right")) })
end

-- A Ship wheel offer is chosen, not gone through.
function TestRoomGuide.testAShipWheelOfferStaysChoose()
    local rows = fixtureRows("dream-o-skipped-ship.execution.json", "dream-o-first-ship")
    lu.assertEquals(rows[1], line(tagged("RP_VerbPath", "Choose"), icon("MetaCurrency")))
end

-- The whole text takes its verb group's format; item verbs keep the line's own.
function TestRoomGuide.testEachVerbGroupWrapsItsWholeText()
    local projection = guide.project(room({
        row("item", "goldify", reward("Pom")),
        row("commerce", "buy", reward("Pom")),
        row("interact", "talkTo", { kind = "npc", npcKey = "Unlisted" }),
        row("unlock", "unlock", { kind = "door", index = 2 }),
        row("path", "go", { kind = "door", hubSlotKey = "a", roomNumber = 23 }),
        row("reroll", "reroll", reward("Pom")),
    }))
    lu.assertEquals(projection.rows, {
        line("Goldify Pom"),
        line("{#RP_VerbCommerce}Buy Pom{#Prev}"),
        line("{#RP_VerbInteract}Talk to Unlisted{#Prev}"),
        line("{#RP_VerbInteract}Unlock Door 2{#Prev}"),
        line("{#RP_VerbPath}Go #23{#Prev}"),
        line("{#RP_VerbReroll}Reroll Pom{#Prev}"),
    })
    -- A row's icons are separate segments after its tagged text.
    stubArt("PomArt", "Items\\Pom", { visibleHeight = 112, visibleWidth = 112, padLeft = 0, padRight = 0 })
    local pom = { kind = "reward", rewardType = "PomArt" }
    local snapshot = room({
        row("item", "collect", pom),
        row("reroll", "reroll", pom),
        row("path", "go", { kind = "door", roomNumber = 23 }, { rewards = { pom } }),
        row("miniboss", "go", { kind = "door", index = 1, miniboss = true }, { rewards = { pom } }),
    })
    lu.assertEquals(guide.project(snapshot).rows, {
        line("Collect", icon("Pom")),
        line("{#RP_VerbReroll}Reroll{#Prev}", icon("Pom")),
        line("{#RP_VerbPath}Go #23{#Prev}", icon("Pom")),
        line("{#RP_VerbPath}Go !{#Prev}", icon("Pom")),
    })
    lu.assertEquals(guide.GROUP_FORMATS, { commerce = "RP_VerbCommerce", path = "RP_VerbPath",
        interact = "RP_VerbInteract", reroll = "RP_VerbReroll" })
end

-- The 24-character budget counts what shows; format tags take none of it.
function TestRoomGuide.testTheBudgetCountsVisibleTextOnly()
    lu.assertEquals(guide.length("{#RP_VerbPath}Go Top Left{#Prev}"), 11)
    lu.assertEquals(guide.visible("{#RP_VerbPath}Go Top Left{#Prev}"), "Go Top Left")
    -- A name filling the budget after its verb is kept whole and still tagged.
    local name = string.rep("a", guide.ROW_LIMIT - #"Use ")
    localize({ Fountain = name })
    local text = guide.project(room({ row("a", "use", { kind = "object", object = "fountain" }) }))
        .rows[1].segments[1].text
    lu.assertEquals(text, tagged("RP_VerbInteract", "Use", " " .. name))
    lu.assertEquals(guide.length(text), guide.ROW_LIMIT)
    -- An overlong one is cut on its visible characters.
    localize({ Fountain = name .. "b" })
    text = guide.project(room({ row("a", "use", { kind = "object", object = "fountain" }) }))
        .rows[1].segments[1].text
    lu.assertEquals(text, tagged("RP_VerbInteract", "Use", " " .. name:sub(1, #name - 1) .. "…"))
    lu.assertEquals(guide.length(text), guide.ROW_LIMIT)
end

-- Each format carries its game ColorData colour: LightGold, LimeGreen, MediumPurple and DeepSkyBlue.
function TestRoomGuide.testFormatRegistrationCreatesTheFourVerbFormats()
    _G.rom = { game = {} }
    lu.assertFalse(guide.registerFormats())
    local created = {}
    _G.rom = { game = { CreateFormatContainer = function(format) created[format.Name] = format end } }
    lu.assertTrue(guide.registerFormats())
    local function format(name, color)
        return { Name = name, AutoSetDataProperties = true, Graft = true, Color = color }
    end
    lu.assertEquals(created, {
        RP_VerbCommerce = format("RP_VerbCommerce", { 255, 240, 100, 255 }),
        RP_VerbPath = format("RP_VerbPath", { 50, 205, 50, 255 }),
        RP_VerbInteract = format("RP_VerbInteract", { 147, 112, 219, 255 }),
        RP_VerbReroll = format("RP_VerbReroll", { 0, 191, 255, 255 }),
    })
end

-- A subject without art is named by the game's display name for its identity, an NPC
-- by its `NPC_<key>_01` name; without one it shows the identity key.
function TestRoomGuide.testSubjectNamesComeFromTheGameByIdentity()
    localize({ UnlistedDrop = "Nectar", NPC_Unlisted_01 = "Echo", Unlisted = "Blitz" })
    local projection = guide.project(room({
        row("a", "collect", reward("UnlistedDrop")),
        row("b", "talkTo", { kind = "npc", npcKey = "Unlisted" }),
        row("c", "collect", reward("UnnamedDrop")),
    }))
    lu.assertEquals(texts(projection), { "Collect Nectar", "Talk to Echo", "Collect UnnamedDrop" })
    lu.assertEquals({ guide.nameKeys({ kind = "object", object = "fountain" }) }, { "Fountain", "Fountain" })
    lu.assertEquals({ guide.nameKeys({ keepsakeKey = "BlockDeathKeepsake" }) },
        { "BlockDeathKeepsake", "BlockDeathKeepsake" })
end

function TestRoomGuide.testOverflowSpendsTheLastRowOnTheOmittedCount()
    local rows = {}
    stubArt("PomArt", "Items\\Pom", { visibleHeight = 112, visibleWidth = 100, padLeft = 0, padRight = 0 })
    local pom = { kind = "reward", rewardType = "PomArt" }
    for index = 1, 8 do rows[index] = row("row" .. index, "collect", pom) end
    local projection = guide.project(room(rows))
    lu.assertEquals(#projection.rows, guide.MAX_ROWS)
    lu.assertEquals(projection.rows[5], line("Collect", icon("Pom")))
    -- The marker row has no icon.
    lu.assertEquals(projection.rows[6], line("+3 more"))
    projection = guide.project(room(rows, { row1 = true, row2 = true }))
    lu.assertEquals(#projection.rows, 6)
    lu.assertEquals(projection.rows[6], line("Collect", icon("Pom")))
end

-- An icon is scaled to the line target by its visible height; its slot holds its
-- scaled visible width and the mark after it.
function TestRoomGuide.testAnIconSegmentIsScaledToTheLineAndSizedToItsVisibleWidth()
    stubArt("Wide", "Items\\Wide", { visibleHeight = 112, visibleWidth = 140, padLeft = 0, padRight = 0 })
    stubArt("WideBig", "Items\\Wide")
    stub(art.marks, "WideBig", "x2")
    local rows = guide.project(room({
        row("a", "collect", { kind = "reward", rewardType = "Wide" }),
        row("b", "collect", { kind = "reward", rewardType = "WideBig" }),
    })).rows
    lu.assertEquals(rows[1].segments[2], { icon = "RP_Wide", scale = 0.5, width = 70, offset = 0 })
    lu.assertEquals(rows[2].segments[2], { icon = "RP_Wide", scale = 0.5, suffix = "x2", offset = 0,
        width = 70 + 2 * guide.SUFFIX_CHARACTER_WIDTH - guide.MARK_GAP_TRIM })
end

-- Each icon's box shifts by its frame's scaled right padding so the visible part
-- ends at its slot's edge; a marked icon keeps its box and its slot holds the
-- padding before the mark. Sizes like a boon's padded frame, a keepsake portrait
-- whose visible part is declared past its frame, and a Big drop.
function TestRoomGuide.testAnIconBoxShiftsItsVisiblePartOntoItsSlot()
    stubArt("Padded", "Items\\Padded", { visibleHeight = 84, visibleWidth = 57, padLeft = 36, padRight = 35 })
    stubArt("Portrait", "Items\\Portrait", { visibleHeight = 118, visibleWidth = 115, padLeft = -8, padRight = -7 })
    stubArt("PortraitBig", "Items\\Portrait")
    stubArt("DropBig", "Items\\Drop", { visibleHeight = 200, visibleWidth = 159, padLeft = 86, padRight = 85 })
    stub(art.marks, "PortraitBig", "x2")
    stub(art.marks, "DropBig", "x2")
    local function collect(rewardType)
        return row(rewardType, "collect", { kind = "reward", rewardType = rewardType })
    end
    local rows = guide.project(room({
        collect("Padded"), collect("Portrait"), collect("PortraitBig"), collect("DropBig"),
    })).rows
    -- 84 px tall at 56: 35 px of right padding is 23.3 px on screen.
    lu.assertEquals(rows[1].segments[2], { icon = "RP_Padded", scale = 56 / 84, width = 38, offset = 23 })
    -- Declared 7 px past the frame: the box moves left.
    lu.assertEquals(rows[2].segments[2], { icon = "RP_Portrait", scale = 56 / 118, width = 55, offset = -3 })
    -- The drawn frame already ends inside the declared part, so the mark needs no extra room.
    lu.assertEquals(rows[3].segments[2], { icon = "RP_Portrait", scale = 56 / 118, suffix = "x2", offset = 0,
        width = 55 + 2 * guide.SUFFIX_CHARACTER_WIDTH - guide.MARK_GAP_TRIM })
    -- (159 + 85) px at 0.28 is 68.3 px of art and padding before the mark.
    lu.assertEquals(rows[4].segments[2], { icon = "RP_Drop", scale = 0.28, suffix = "x2", offset = 0,
        width = 69 + 2 * guide.SUFFIX_CHARACTER_WIDTH - guide.MARK_GAP_TRIM })
end

-- Wide art is scaled down, uniformly, to fit the width box.
function TestRoomGuide.testWideArtFitsTheWidthBox()
    local rows = fixtureRows("dream-o-skipped-ship.execution.json", "O:start")
    local arrow = sizes[texture("PostBossAhead")]
    local scale = guide.ICON_MAX_WIDTH / arrow.visibleWidth
    lu.assertTrue(scale < guide.LINE_TARGET / arrow.visibleHeight)
    lu.assertEquals(rows[#rows], line(go(), { icon = "RP_PostBossAhead", scale = scale,
        width = math.ceil(arrow.visibleWidth * scale) - guide.gapTrim(texture("PostBossAhead")),
        offset = math.min(math.floor(arrow.padRight * scale + 0.5), guide.RIGHT_MARGIN + guide.SEGMENT_GAP) }))
    lu.assertTrue(rows[#rows].segments[2].width <= guide.ICON_MAX_WIDTH)
end

function TestRoomGuide.testARowWithAnIconIsItsVerbAndTheSubjectsIcon()
    local rows = fixtureRows("surface-n.execution.json", "surface-n-opening")
    lu.assertEquals(rows, {
        line("Collect", icon("ApolloIconSpin0032")),
        line(go(), icon("AresIconSpin0032")),
    })
    -- A door reroll shows the reward it rerolls away.
    rows = fixtureRows("underworld-f-cut-end-rerolls.execution.json", "golden-f-b2-e1")
    lu.assertEquals(rowWithText(rows, "Reroll"), line(tagged("RP_VerbReroll", "Reroll"), icon("MaxManaDrop")))
end

function TestRoomGuide.testAVariantsMarkFollowsItsBaseIcon()
    -- Big Bones draws the Bones icon twice over: `x2`, on its collect and its door.
    local rows = fixtureRows("fg.execution.json", "golden-g-b1-e1")
    lu.assertEquals(rows, {
        line("Collect", icon("MetaCurrency", "x2")),
        line(go(), icon("MetaCurrency", "x2")),
    })
    -- A Small drop reads `-`.
    rows = fixtureRows("surface-trait-fences.execution.json", "surface-n-combat05-sideDoor1")
    lu.assertEquals(rows[1], line("Collect", icon("MaxManaDrop", "-")))
    -- A boosted god boon reads `+`.
    rows = fixtureRows("fg.execution.json", "golden-f-b6-e1")
    lu.assertEquals(rows[1], line("Collect", icon("HeraIconSpin0032", "+")))
end

-- A door shows every reward the game shows on it, in order, each its own icon.
function TestRoomGuide.testADoorShowsEachOfItsRewards()
    -- A Fields door shows each cage's reward.
    local rows = fixtureRows("underworld-fgh.execution.json", "golden-h-miniboss01")
    lu.assertEquals(rows[2], line(go(), icon("MoneyDrop_Preview"), icon("ApolloIconSpin0032"),
        icon("HestiaIconSpin0032")))
    rows = fixtureRows("underworld-fgh.execution.json", "golden-h-combat02")
    lu.assertEquals(rowWithText(rows, "Go"), line(go(), icon("HermesIconSpin0032"),
        icon("WeaponUpgrade_Preview")))
    -- A Trial door shows both gods.
    rows = fixtureRows("surface-nopq.execution.json", "surface-o-combat01")
    lu.assertEquals(rows[3], line(go(), icon("AresIconSpin0032"),
        icon("HephaestusIconSpin0032")))
    -- A reward without art is skipped, and at most three icons show.
    local hera = { kind = "reward", rewardType = "Boon", source = "HeraUpgrade" }
    local snapshot = room({ row(EXIT, "go", { kind = "door", index = 1 },
        { rewards = { reward("Unlisted"), hera, hera, hera, hera } }) })
    local hasIcon = icon("HeraIconSpin0032")
    lu.assertEquals(guide.project(snapshot).rows, { line(go(), hasIcon, hasIcon, hasIcon) })
    -- A door whose rewards have no art keeps its number.
    snapshot = room({ row(EXIT, "go", { kind = "door", index = 1 }, { rewards = { reward("Unlisted") } }) })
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
        local rows = fixtureRows(case[1], case[2])
        lu.assertEquals(rows[#rows], line(go(), icon(case[3])), case[2])
    end
end

-- Each planned boon screen reroll is its own row before the boon's collect row,
-- and leaves once the screen it rerolls to is shown.
function TestRoomGuide.testScreenRerollRowsLeaveAsTheScreenIsRerolled()
    local plan = assert(protocol.decode(fixtures.decode("underworld-f-screen-rerolls.execution.json")))
    local occurrence = plan.occurrencesById["golden-f-start"]
    local rerolled = 0
    local snapshot = { kind = "room", occurrence = occurrence, rows = occurrence.roomGuide,
        isDone = require("mods.room.guide_progress").room({
            occurrence = occurrence, nativeRoom = {}, route = {},
            isCompleted = function() return false end,
            screenRerolls = function() return rerolled end,
            shrineProgress = function() return "pending" end,
        }) }
    local apollo = icon("ApolloIconSpin0032")
    local door = line(go(), icon("MetaCurrency"))
    local reroll = tagged("RP_VerbReroll", "Reroll")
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
        local rows = fixtureRows(case[1], case[2])
        lu.assertEquals(rowWithText(rows, case[3]), line(tagged("RP_VerbInteract", case[3]), icon(case[4])), case[2])
    end
end

function TestRoomGuide.testTheKeepsakeRackEquipsItsKeepsakeAndTheFountainIsUsed()
    local rows = fixtureRows("surface-trait-fences.execution.json", "surface-o-preboss:postboss")
    lu.assertEquals(rows[1], line(tagged("RP_VerbInteract", "Use", " Fountain")))
    lu.assertEquals(rows[2], line(tagged("RP_VerbInteract", "Equip"), icon("Keepsake_32")))
    -- A keepsake without art keeps its name; the rack's own icon is not shown.
    localize({ UnlistedKeepsake = "Engraved Pin" })
    local rack = row("rack", "use", { kind = "object", object = "keepsakeRack" },
        { keepsake = { keepsakeKey = "UnlistedKeepsake" } })
    lu.assertEquals(guide.project(room({ rack })).rows, { line(tagged("RP_VerbInteract", "Equip", " Engraved Pin")) })
end

function TestRoomGuide.testATransformShowsItsOriginalAndCollectsTheResultOnTheNextRow()
    local rows = fixtureRows("surface-o-sea-star-copy-artificer.execution.json", "surface-o-combat07")
    lu.assertEquals(rows[3], line("Transform", icon("MetaCurrency", "x2")))
    lu.assertEquals(rows[4], line("Collect", icon("MaxHealthDrop_Preview")))
end

-- A new run replaces the game's Icons table; the next registration names the icons on it.
function TestRoomGuide.testRegistrationNamesTheIconsAgainOnANewIconsTable()
    local first = {}
    _G.rom = { game = { Icons = first } }
    local registered = guide.registerIcons(nil)
    lu.assertIs(registered, first)
    lu.assertIs(guide.registerIcons(registered), first)
    local replaced = {}
    _G.rom.game.Icons = replaced
    lu.assertIs(guide.registerIcons(registered), replaced)
    lu.assertNotNil(next(replaced))
end

-- Every art map texture is named on the game's Icons table by its last path segment.
function TestRoomGuide.testRegistrationNamesEachArtMapIconOnTheGamesIconsTable()
    _G.rom = nil
    lu.assertNil(guide.registerIcons(nil))
    _G.rom = { game = {} }
    lu.assertNil(guide.registerIcons(nil))
    local gameIcons = { Boss = "GUI\\Boss" }
    _G.rom = { game = { Icons = gameIcons } }
    lu.assertIs(guide.registerIcons(nil), gameIcons)
    local count = 0
    for _, family in pairs(art.icons) do
        for _, path in pairs(family) do
            if path then
                lu.assertEquals(gameIcons[guide.iconName(path)], path)
                count = count + 1
            end
        end
    end
    lu.assertTrue(count > 300)
    lu.assertEquals(gameIcons.RP_ZeusIconSpin0032, "Items\\Loot\\Boon\\ZeusIconSpin\\ZeusIconSpin0032")
    lu.assertEquals(gameIcons.Boss, "GUI\\Boss")
end

-- Every row, icons or not, ends with the blank margin that keeps shifted frames on screen.
function TestRoomGuide.testEveryRowEndsWithTheRightMargin()
    lu.assertEquals(guide.RIGHT_MARGIN, 20)
    for _, value in ipairs(fixtureRows("underworld-fgh.execution.json", "golden-h-miniboss01")) do
        lu.assertEquals(value.segments[#value.segments], MARGIN)
    end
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
    -- Drawn, the footer ends in the rows' margin.
    lu.assertEquals(guide.lineRows("{#RP_VerbPath}Go back{#Prev}"), { line("{#RP_VerbPath}Go back{#Prev}") })
    lu.assertEquals(guide.lineRows(nil), {})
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
    -- The divider and footer are one-row lists like the rows, so they share the rows' right edge.
    for _, name in ipairs({ "room-guide-divider", "room-guide-footer" }) do
        lu.assertEquals(tables[name].hudVisibility, "independent", name)
        lu.assertEquals(tables[name].maxRows, 1, name)
    end
    lu.assertEquals(tables["room-guide-rows"].hudVisibility, "independent")
    lu.assertEquals(tables["room-guide-rows"].maxRows, guide.MAX_ROWS)
    -- The divider sits above the rows.
    lu.assertTrue(tables["room-guide-divider"].order < tables["room-guide-rows"].order)
    lu.assertTrue(tables["room-guide-rows"].order + guide.MAX_ROWS <= tables["room-guide-footer"].order)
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
    lu.assertEquals(tables["room-guide-divider"].value, { line(guide.DIVIDER) })
    lu.assertEquals(tables["room-guide-footer"].value, {})
    lu.assertTrue(tables["room-guide-divider"].visible())
    enabled = false
    callbacks.interval(nil, runtime, overlay)
    lu.assertEquals(refreshes, 2)
    lu.assertEquals(tables["room-guide-rows"].value, {})
    lu.assertFalse(tables["room-guide-divider"].visible())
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
                    rows = occurrence.roomGuide, isDone = pending, navigation = route.guideNavigation(state) })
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
                        rows = rows, isDone = pending, navigation = navigation }),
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
    stubArt("PomArt", "Items\\Pom", { visibleHeight = 112, visibleWidth = 112, padLeft = 0, padRight = 0 })
    local snapshot = room({ row("a", "collect", { kind = "reward", rewardType = "PomArt" }) })
    guide.attach({ overlays = {
        order = { module = 30 }, createLine = function() end,
        createRows = function(name, spec) tables[name] = spec end,
        onCommit = function() end,
        onInterval = function(_, _, callback) callbacks.interval = callback end,
    } }, function() return snapshot end, function() return true end)
    -- The icons are named at attach, before any refresh.
    lu.assertEquals(gameIcons.RP_Pom, "Items\\Pom")
    local overlay = {
        setLine = function() end,
        setRows = function(name, value) tables[name].value = value end,
        refreshOwned = function() refreshes = refreshes + 1 end,
    }
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(tables["room-guide-rows"].value[1], line("Collect", { icon = "RP_Pom", scale = 0.5, width = 56, offset = 0 }))
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 1)
    -- The verb formats are created once, on the first refresh.
    lu.assertEquals(formats, 4)
    -- Same text, another icon height: the row refreshes with the new scale.
    sizes["Items\\Pom"] = { visibleHeight = 56, visibleWidth = 56, padLeft = 0, padRight = 0 }
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 2)
    lu.assertEquals(tables["room-guide-rows"].value[1].segments[2], { icon = "RP_Pom", scale = 1, width = 56, offset = 0 })
    -- Same icon, now marked: the row refreshes with the suffix.
    stub(art.marks, "PomArt", "x2")
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 3)
    lu.assertEquals(tables["room-guide-rows"].value[1].segments[2].suffix, "x2")
    -- Same text, no art: the row refreshes without its icon segment.
    art.icons.rewards.PomArt = nil
    callbacks.interval(nil, {}, overlay)
    lu.assertEquals(refreshes, 4)
    lu.assertEquals(tables["room-guide-rows"].value[1], line("Collect PomArt"))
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
    lu.assertNil(guide.groupColor("item"))
end
