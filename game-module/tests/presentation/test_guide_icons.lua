-- luacheck: globals TestGuideIcons
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local guide = require("mods.presentation.room_guide")
local art = require("mods.presentation.guide_icons.art")
local sizes = require("mods.presentation.guide_icons.sizes")
local protocol = require("mods.protocol.decoder")

TestGuideIcons = {}

-- Every subject the fixtures' room and Hub guides name: each row's subject, its
-- result, the rewards a door shows and the keepsake a rack equips.
local function eachFixtureSubject(visit)
    local listing = assert(io.popen('ls "' .. fixtures.root .. '"'))
    for fileName in listing:lines() do
        if fileName:match("%.execution%.json$") then
            local plan = assert(protocol.decode(fixtures.decode(fileName)))
            for _, occurrence in ipairs(plan.occurrences) do
                local hub = occurrence.overview.hub
                for _, rows in ipairs({ occurrence.roomGuide or {}, hub and hub.guide or {} }) do
                    for _, row in ipairs(rows) do
                        local where = fileName .. " " .. occurrence.id .. " " .. row.key
                        visit(row.subject, where)
                        local details = row.qualifiers or {}
                        if details.result ~= nil then visit(details.result, where .. " result") end
                        for _, reward in ipairs(details.rewards or {}) do visit(reward, where .. " reward") end
                        if details.keepsake ~= nil then visit(details.keepsake, where .. " keepsake") end
                    end
                end
            end
        end
    end
    listing:close()
end

-- A subject the guide can draw has art in the art map, or is listed there without art.
function TestGuideIcons.testEveryFixtureGuideSubjectHasArtOrIsListedWithout()
    local visited, drawn = 0, 0
    eachFixtureSubject(function(item, where)
        visited = visited + 1
        local value = guide.art(item)
        lu.assertNotNil(value, where .. " names a subject the art map does not list")
        if value then
            drawn = drawn + 1
            lu.assertNotNil(sizes[value], where .. " draws " .. value .. ", which has no size")
        end
    end)
    lu.assertTrue(visited > 500)
    lu.assertTrue(drawn > 400)
end

-- The game text key a subject without art is named by: an NPC's `NPC_<key>_01`, a
-- Fountain's game Id, a keepsake's or any other subject's identity key.
local function expectedTextKey(item)
    if item.kind == nil then return item.keepsakeKey end
    if item.kind == "reward" then return item.source or item.rewardType end
    if item.kind == "npc" then return "NPC_" .. item.npcKey .. "_01" end
    if item.kind == "object" then return item.object == "fountain" and "Fountain" or item.switchKind or item.object end
    return item.dropKey or item.itemKey or item.traitKey
end

-- A fixture subject the art map lists without art, a door aside, is named through the
-- game's localizer by the rule's text key.
function TestGuideIcons.testEveryFixtureSubjectWithoutArtIsNamedByItsGameTextKey()
    local priorLocalizer = _G.GetDisplayName
    _G.GetDisplayName = function(args) return "<" .. args.Text .. ">" end
    local named = {}
    local ok, failure = pcall(eachFixtureSubject, function(item, where)
        if item.kind ~= "door" and guide.art(item) == false then
            lu.assertEquals(guide.subjectName(item), "<" .. expectedTextKey(item) .. ">", where)
            named[expectedTextKey(item)] = true
        end
    end)
    _G.GetDisplayName = priorLocalizer
    if not ok then error(failure, 0) end
    lu.assertEquals(named, { Fountain = true })
end

-- Every art map texture has a drawn size, and the table holds no other texture.
function TestGuideIcons.testEveryArtTextureHasASizeAndNoSizeIsStale()
    local named = {}
    for family, byIdentity in pairs(art.icons) do
        for identity, path in pairs(byIdentity) do
            lu.assertTrue(path == false or type(path) == "string", family .. "." .. identity)
            if path then
                lu.assertTrue(path:match("^[A-Za-z0-9_]+(\\[A-Za-z0-9_\\]+)$") ~= nil and path:find("\\\\", 1, true) == nil,
                    family .. "." .. identity .. " must be a GUI texture path")
                lu.assertNotNil(sizes[path], path .. " has no size")
                named[path] = true
            end
        end
    end
    for path in pairs(sizes) do lu.assertTrue(named[path], path .. " is no art map texture") end
end

-- Each texture registers under its last path segment, so one segment names one texture.
function TestGuideIcons.testEachIconNameNamesOneTexture()
    local byName = {}
    for path in pairs(sizes) do
        local name = guide.iconName(path)
        lu.assertNil(byName[name], name .. " names " .. path .. " and " .. tostring(byName[name]))
        lu.assertTrue(name:match("^[%a_][%w_]*$") ~= nil, name .. " must be an identifier")
        byName[name] = path
    end
end

-- The generated table: its header, and each entry's integer box and padding with a frame at least 1 px wide.
function TestGuideIcons.testTheGeneratedSizeTableHasItsShape()
    local file = assert(io.open("src/mods/presentation/guide_icons/sizes.lua", "rb"))
    local header = file:read("*l")
    file:close()
    lu.assertStrContains(header, "-- Generated by `npm run game-module:guide-icon-sizes")
    lu.assertStrContains(header, "do not edit")
    local function integer(value) return type(value) == "number" and value == math.floor(value) end
    for path, size in pairs(sizes) do
        local fields = 0
        for _ in pairs(size) do fields = fields + 1 end
        lu.assertEquals(fields, 4, path)
        lu.assertTrue(integer(size.visibleHeight) and size.visibleHeight >= 1, path)
        lu.assertTrue(integer(size.visibleWidth) and size.visibleWidth >= 1, path)
        lu.assertTrue(integer(size.padLeft) and integer(size.padRight), path)
        lu.assertTrue(size.padLeft + size.visibleWidth + size.padRight >= 1, path)
    end
end

-- A mark is one or two printable characters after a reward type that has art.
function TestGuideIcons.testEachMarkFollowsAVariantWithArt()
    for rewardType, mark in pairs(art.marks) do
        lu.assertTrue(mark:match("^[!-~][!-~]?$") ~= nil, rewardType)
        lu.assertEquals(type(art.icons.rewards[rewardType]), "string", rewardType)
    end
    lu.assertEquals({ art.marks.StackUpgradeBig, art.marks.StackUpgradeTriple, art.marks.TalentBigDrop,
        art.marks.RoomMoneyTinyDrop, art.marks.StackUpgrade },
        { "x2", "x3", "+", "-", nil })
end
