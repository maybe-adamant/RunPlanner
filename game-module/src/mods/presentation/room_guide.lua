-- Read-only room-guide projection. It words the frozen execution guide's rows as
-- verb and subject, hiding each once the snapshot reads its action done; it
-- never starts, claims, or completes timeline work.
local guide = {}

local MAX_ROWS = 6
-- One character budget shared by every row and the footer.
local ROW_LIMIT = 24
guide.ROW_LIMIT = ROW_LIMIT
guide.MAX_ROWS = MAX_ROWS
-- An icon's visible part is drawn this many pixels tall on the row's line.
local LINE_TARGET = 56
guide.LINE_TARGET = LINE_TARGET
-- Wide art is fitted inside this many pixels of width, scaled down uniformly.
local ICON_MAX_WIDTH = 70
guide.ICON_MAX_WIDTH = ICON_MAX_WIDTH
-- The width one mark character takes after its icon, estimated: Lib does not measure text.
local SUFFIX_CHARACTER_WIDTH = 12
guide.SUFFIX_CHARACTER_WIDTH = SUFFIX_CHARACTER_WIDTH
-- A door shows at most this many of its rewards' icons; later ones are left out.
local MAX_DOOR_ICONS = 3
-- Blank pixels every row ends with. The game drops most of an inline icon's frame
-- shifted past the screen edge, so no icon shifts further than this margin and
-- the segment gap before it; the few with wider right padding end a little early.
local RIGHT_MARGIN = 20
local SEGMENT_GAP = 6
-- Screen pixels taken off the gap before a marked icon: its mark is estimated wider than it draws.
local MARK_GAP_TRIM = 15
guide.MARK_GAP_TRIM = MARK_GAP_TRIM
guide.SEGMENT_GAP = SEGMENT_GAP
guide.RIGHT_MARGIN = RIGHT_MARGIN
local function marginSegment() return { text = "", width = RIGHT_MARGIN } end
-- The game's Icons table holds the module's icons under these names.
local ICON_PREFIX = "RP_"

local safeHooks = type(import) == "function" and import("mods/host/presentation_hooks.lua")
    or require("mods.host.presentation_hooks")
local names = type(import) == "function" and import("mods/presentation/names.lua")
    or require("mods.presentation.names")
local guideRows = type(import) == "function" and import("mods/protocol/guide.lua")
    or require("mods.protocol.guide")
local art = type(import) == "function" and import("mods/presentation/guide_icons/art.lua")
    or require("mods.presentation.guide_icons.art")
local sizes = type(import) == "function" and import("mods/presentation/guide_icons/sizes.lua")
    or require("mods.presentation.guide_icons.sizes")
local roomName = names.room

-- The line above the rows. ASCII is safe in the HUD font; "─" (U+2500) reads
-- better if the font draws it.
local DIVIDER = "-"
local DIVIDER_LENGTH = 12
guide.DIVIDER = string.rep(DIVIDER, DIVIDER_LENGTH)

-- A text's visible characters: its inline format tags `{#Format}` draw nothing.
local function visibleText(text)
    return (text:gsub("{#[^}]*}", ""))
end
guide.visible = visibleText

-- UTF-8 character count of the visible text; continuation bytes do not start a character.
local function length(text)
    local shown = visibleText(text)
    local _, continuation = shown:gsub("[\128-\191]", "")
    return #shown - continuation
end
guide.length = length

-- Safety net for unknown native names only; every catalog name fits.
local function fit(text)
    if text == nil or length(text) <= ROW_LIMIT then return text end
    local kept, count = {}, 0
    for character in text:gmatch("[%z\1-\127\192-\253][\128-\191]*") do
        if count == ROW_LIMIT - 1 then break end
        kept[#kept + 1] = character
        count = count + 1
    end
    return table.concat(kept) .. "…"
end

local VERBS = {
    collect = "Collect", buy = "Buy", rush = "Rush", sell = "Sell", talkTo = "Talk to", use = "Use",
    unlock = "Unlock", reroll = "Reroll", choose = "Choose", go = "Go", goldify = "Goldify", transform = "Transform",
}

-- Each verb word's colour group: item, commerce, path, interact or reroll.
local VERB_GROUPS = {
    Collect = "item", Transform = "item", Goldify = "item",
    Buy = "commerce", Rush = "commerce", Sell = "commerce",
    Go = "path", Choose = "path",
    ["Talk to"] = "interact", Use = "interact", Equip = "interact", Unlock = "interact",
    Quit = "interact", Fail = "interact", Finish = "interact", Succeed = "interact",
    Reroll = "reroll",
}
-- The inline text format each group's row text is drawn with; item keeps the line's own.
-- Any name in the game's TextFormats works here too, such as "UseMoneyFormat".
local GROUP_FORMATS = {
    commerce = "RP_VerbCommerce", path = "RP_VerbPath", interact = "RP_VerbInteract", reroll = "RP_VerbReroll",
}
guide.GROUP_FORMATS = GROUP_FORMATS
-- The module's own formats. Graft keeps the line's font, outline and shadow and sets only the colour.
local MODULE_FORMATS = {
    RP_VerbCommerce = { Graft = true, Color = { 255, 240, 100, 255 } }, -- Color.LightGold
    RP_VerbPath = { Graft = true, Color = { 50, 205, 50, 255 } }, -- Color.LimeGreen
    RP_VerbInteract = { Graft = true, Color = { 147, 112, 219, 255 } }, -- Color.MediumPurple
    RP_VerbReroll = { Graft = true, Color = { 0, 191, 255, 255 } }, -- Color.DeepSkyBlue
}
guide.MODULE_FORMATS = MODULE_FORMATS
guide.VERB_GROUPS = VERB_GROUPS

-- A verb group's colour as ImGui reads it, from the format its rows are drawn
-- with; nil for item, which keeps the line's own white.
function guide.groupColor(group)
    local format = MODULE_FORMATS[GROUP_FORMATS[group]]
    if format == nil then return nil end
    local color = format.Color
    return { color[1] / 255, color[2] / 255, color[3] / 255, color[4] / 255 }
end

-- What the guide's marks, door words and verb colours mean.
guide.LEGEND = {
    { heading = "Marks after an icon", entries = {
        { key = "x2", text = "Big variant" },
        { key = "x3", text = "Triple variant" },
        { key = "+", text = "Gleaming Stars, or a boosted boon" },
        { key = "-", text = "Faint Stars, or a Small, Tiny or Minor variant" },
    } },
    { heading = "Doors", entries = {
        { key = "#23", text = "Ephyra room number" },
        { key = "!", text = "Miniboss" },
        { key = "Top Left", text = "The door's place in the room, as on the room map" },
        { key = "Go back", text = "Return to the room you came from" },
    } },
    { heading = "Colours", entries = {
        { group = "item", key = "Item", text = "Collect, Transform, Goldify" },
        { group = "commerce", key = "Commerce", text = "Buy, Rush, Sell" },
        { group = "path", key = "Path", text = "Go, Choose" },
        { group = "interact", key = "Interact", text = "Talk to, Use, Equip, Unlock, challenge switch outcomes" },
        { group = "reroll", key = "Reroll", text = "Reroll" },
    } },
}
local ADDITIONAL_DOORS = { chaos = "Chaos", zagreusContract = "Contract" }
-- An Ephyra side door's place in its room's map, a cell of a 3x3 grid.
local DOOR_POSITIONS = {
    topLeft = "Top Left", top = "Top", topRight = "Top Right",
    left = "Left", middle = "Middle", right = "Right",
    bottomLeft = "Bottom Left", bottom = "Bottom", bottomRight = "Bottom Right",
}
guide.DOOR_POSITIONS = DOOR_POSITIONS

-- A Hub door without an icon by the plan's room number or miniboss mark, any other by its slot's room name.
local function hubDoor(subject, hub)
    if subject.roomNumber ~= nil then return "#" .. tostring(subject.roomNumber) end
    if subject.miniboss == true then return "Miniboss" end
    for _, slot in ipairs(hub and hub.slots or {}) do
        if slot.slotKey == subject.hubSlotKey then
            local gameName = slot.room and slot.room.gameName
            return names.localRoom(gameName) or roomName(gameName)
        end
    end
    return "Door"
end

-- A door without icons by its number, its continuation, an Ephyra side door's
-- place in its room or, through the Hub, its slot.
local function doorName(subject, hub)
    if subject.index ~= nil then return "Door " .. tostring(subject.index) end
    if subject.additional ~= nil then return ADDITIONAL_DOORS[subject.additional] end
    if subject.localSlotKey ~= nil then return DOOR_POSITIONS[subject.position] end
    return hubDoor(subject, hub)
end

-- A challenge switch row reads as how its planned fight ends, the Timeline's words.
local SWITCH_OUTCOMES = { left = "Quit", failed = "Fail", finished = "Finish", hitless = "Succeed" }

-- The art map's entry for a guide subject or a rack row's keepsake, by the identity the
-- plan names it with: a texture, `false` where it is shown by name, nil where unlisted.
-- A door names its art only where it shows a preview.
function guide.art(item)
    local icons = art.icons
    if item.kind == nil and item.keepsakeKey ~= nil then return icons.keepsakes[item.keepsakeKey] end
    if item.kind == "reward" then return icons.rewards[item.source or item.rewardType] end
    if item.kind == "requiredDrop" then return icons.requiredDrops[item.dropKey] end
    if item.kind == "shopItem" then return icons.wellItems[item.itemKey] end
    if item.kind == "trait" then return icons.traits[item.traitKey] end
    if item.kind == "npc" then return icons.npcs[item.npcKey] end
    if item.kind == "object" then
        if item.switchKind ~= nil then return icons.challengeSwitches[item.switchKind] end
        return icons.objects[item.object]
    end
    if item.kind == "door" then
        if item.preview == nil then return false end
        return icons.doorPreviews[item.preview]
    end
    return nil
end

-- A room object's game Id, where the game names it.
local OBJECT_IDS = { fountain = "Fountain" }

-- The identity a subject or a rack row's keepsake is named by, and the game text key
-- its name is looked up under: an NPC's name is `NPC_<key>_01` (bare `Echo` is a boon),
-- a room object goes by its game Id. Doors are worded by the module.
function guide.nameKeys(item)
    if item.kind == nil and item.keepsakeKey ~= nil then return item.keepsakeKey, item.keepsakeKey end
    local identity
    if item.kind == "reward" then identity = item.source or item.rewardType
    elseif item.kind == "requiredDrop" then identity = item.dropKey
    elseif item.kind == "shopItem" then identity = item.itemKey
    elseif item.kind == "trait" then identity = item.traitKey
    elseif item.kind == "npc" then return item.npcKey, "NPC_" .. item.npcKey .. "_01"
    elseif item.kind == "object" then identity = item.switchKind or OBJECT_IDS[item.object] or item.object
    end
    return identity, identity
end

-- A subject's name, shown only where it has no icon: the game's display name, else its identity.
function guide.subjectName(item)
    local identity, textKey = guide.nameKeys(item)
    return names.display(textKey, identity) or identity or ""
end

-- The texture a subject's icon draws, nil where it has none or no measured size.
local function texture(item)
    local value = item ~= nil and guide.art(item) or nil
    if type(value) ~= "string" or sizes[value] == nil then return nil end
    return value
end

-- A texture's name on the game's Icons table: its last path segment, after the prefix.
local function iconName(path)
    return ICON_PREFIX .. path:match("([^\\]+)$")
end
guide.iconName = iconName

-- The characters after an icon: a reward variant's mark, or `+` for a boosted god boon.
local function mark(item, quality)
    local variant = item.rewardType ~= nil and art.marks[item.rewardType] or nil
    if variant ~= nil then return variant end
    return quality == "boosted" and "+" or ""
end

-- An icon segment. An inline icon is drawn at its texture's frame size times
-- TextSymbolScale, right-justified in its box; its visible part fits the line
-- height and the width box. Without a mark the box shifts by the frame's right
-- padding so the visible part ends at the slot's edge. A mark follows the frame,
-- not the visible part, so the box stays put and the slot also holds the right
-- padding between them; a negative pad is past the drawn frame and takes no room.
function guide.gapTrim(path)
    for _, trim in ipairs(art.gapTrims) do
        if path:find(trim.pattern) then return trim.pixels end
    end
    return 0
end

local function iconSegment(path, suffix)
    local icon = sizes[path]
    local scale = math.min(LINE_TARGET / icon.visibleHeight, ICON_MAX_WIDTH / icon.visibleWidth)
    local trim = guide.gapTrim(path)
    if suffix == "" then
        return {
            icon = iconName(path), scale = scale,
            width = math.max(1, math.ceil(icon.visibleWidth * scale) - trim),
            offset = math.min(math.floor(icon.padRight * scale + 0.5), RIGHT_MARGIN + SEGMENT_GAP),
        }
    end
    return {
        icon = iconName(path), scale = scale, suffix = suffix, offset = 0,
        width = math.max(1, math.ceil((icon.visibleWidth + math.max(icon.padRight, 0)) * scale)
            + length(suffix) * SUFFIX_CHARACTER_WIDTH - trim - MARK_GAP_TRIM),
    }
end

-- What tells a door with icons apart: its Hub combat room's number, or `!` for a miniboss room.
local function doorIdentity(subject)
    if subject.roomNumber ~= nil then return "#" .. tostring(subject.roomNumber) end
    if subject.miniboss == true then return "!" end
    return nil
end

-- A door row: its verb and identity with each shown reward's icon, or the door's
-- own preview icon where it shows none; a door with neither keeps its name.
local function doorEntry(verb, subject, details, hub)
    local icons = {}
    for _, reward in ipairs(details.rewards or {}) do
        local path = texture(reward)
        if path ~= nil and #icons < MAX_DOOR_ICONS then icons[#icons + 1] = { path = path, mark = mark(reward) } end
    end
    local preview = texture(subject)
    if #icons == 0 and preview ~= nil then icons[1] = { path = preview, mark = "" } end
    if #icons == 0 then return verb, " " .. doorName(subject, hub), icons end
    local identity = doorIdentity(subject)
    return verb, identity and " " .. identity or "", icons
end

-- The row's verb word, the text after it and the icons it shows, each
-- `{ path, mark }`. A row with an icon reads as its verb alone; the icon stands
-- for the subject's name.
local function rowEntry(row, hub)
    local subject, details = row.subject, row.qualifiers or {}
    local verb = VERBS[row.verb]
    if subject.kind == "door" then return doorEntry(verb, subject, details, hub) end
    local keepsake = subject.object == "keepsakeRack" and details.keepsake or nil
    if keepsake ~= nil then
        local path = texture(keepsake)
        if path ~= nil then return "Equip", "", { { path = path, mark = "" } } end
        return "Equip", " " .. guide.subjectName(keepsake), {}
    end
    if subject.object == "challengeSwitch" and details.outcome ~= nil then verb = SWITCH_OUTCOMES[details.outcome] end
    local path = texture(subject)
    if path == nil then return verb, " " .. guide.subjectName(subject), {} end
    return verb, "", { { path = path, mark = mark(subject, details.quality) } }
end

-- The row's text, fitted on its visible characters, wrapped whole in its verb group's format.
local function rowText(verb, rest)
    local text = fit(verb .. rest)
    local format = GROUP_FORMATS[VERB_GROUPS[verb]]
    if format == nil then return text end
    return "{#" .. format .. "}" .. text .. "{#Prev}"
end

-- Overflow keeps five rows and spends the sixth on a "+N more" marker, which has no icon.
local function window(entries)
    if #entries <= MAX_ROWS then return entries end
    local displayed = {}
    for index = 1, MAX_ROWS - 1 do displayed[index] = entries[index] end
    displayed[MAX_ROWS] = { rest = "+" .. tostring(#entries - (MAX_ROWS - 1)) .. " more", icons = {} }
    return displayed
end

-- After the Go verb: every return goes back, and a first entry names the room it enters.
local function footerDestination(navigation)
    if type(navigation) ~= "table" then return nil end
    if navigation.kind == "return" then return " back" end
    if navigation.kind ~= "enter" or navigation.gameName == nil then return nil end
    return " to " .. (names.localRoom(navigation.gameName) or roomName(navigation.gameName))
end

-- `snapshot.rows` are the published rows the place shows and `snapshot.isDone`
-- reads whether a row's action is done.
function guide.project(snapshot)
    if type(snapshot) ~= "table" or type(snapshot.isDone) ~= "function" then return nil end
    local inRoom = snapshot.kind == "room" and type(snapshot.occurrence) == "table"
    if not inRoom and snapshot.kind ~= "navigation" then return nil end
    local hub = type(snapshot.navigation) == "table" and snapshot.navigation.hub or nil
    local entries, chooses = {}, false
    for _, row in ipairs(snapshot.rows or {}) do
        -- The door choice replaces where the room returns to.
        if row.key == guideRows.EXIT_KEY then chooses = true end
        if snapshot.isDone(row) ~= true then
            local verb, rest, icons = rowEntry(row, hub)
            entries[#entries + 1] = { verb = verb, rest = rest, icons = icons }
        end
    end
    -- A row's segments read left to right: its text, its icons toward the screen edge,
    -- then the blank margin.
    local rows = {}
    for index, entry in ipairs(window(entries)) do
        local segments = { { text = entry.verb and rowText(entry.verb, entry.rest) or entry.rest } }
        for _, icon in ipairs(entry.icons) do segments[#segments + 1] = iconSegment(icon.path, icon.mark) end
        segments[#segments + 1] = marginSegment()
        rows[index] = { segments = segments }
    end
    local destination = not chooses and footerDestination(snapshot.navigation) or nil
    local footer = destination and rowText(VERBS.go, destination) or nil
    return {
        divider = (#rows > 0 or footer ~= nil) and guide.DIVIDER or nil,
        rows = rows,
        footer = footer,
    }
end

-- The divider or footer as a one-row list ending in the rows' margin, so it shares their
-- right edge; none when the projection has no such line.
local function lineRows(text)
    if text == nil then return {} end
    return { { segments = { { text = text }, marginSegment() } } }
end
guide.lineRows = lineRows

local function fingerprint(projection)
    if projection == nil then return "hidden" end
    local values = { projection.divider or "", projection.footer or "" }
    for _, row in ipairs(projection.rows or {}) do
        for _, segment in ipairs(row.segments) do
            values[#values + 1] = table.concat({ segment.text or "", segment.icon or "", tostring(segment.scale),
                tostring(segment.width), segment.suffix or "" }, "\31")
        end
        values[#values + 1] = "\29"
    end
    return table.concat(values, "\30")
end

-- Names each art map texture `Icons.RP_<last path segment>` on the game's Icons
-- table, so a text token can draw it, and returns that table. The game replaces
-- the table as each run starts (SetupRunData), so a table other than
-- `registered` is named again.
function guide.registerIcons(registered)
    local game = type(rom) == "table" and rom.game or nil
    local target = type(game) == "table" and game.Icons or nil
    if type(target) ~= "table" then return nil end
    if target == registered then return target end
    for _, family in pairs(art.icons) do
        for _, path in pairs(family) do
            if path then target[iconName(path)] = path end
        end
    end
    return target
end

-- Creates the module's verb formats with the engine's CreateFormatContainer, as
-- the game's SetupFormatContainers does for each of its TextFormats.
function guide.registerFormats()
    local game = type(rom) == "table" and rom.game or nil
    local create = type(game) == "table" and game.CreateFormatContainer or nil
    if type(create) ~= "function" then return false end
    for name, format in pairs(MODULE_FORMATS) do
        local container = { Name = name, AutoSetDataProperties = true }
        for key, value in pairs(format) do container[key] = value end
        create(container)
    end
    return true
end

-- shown reads the player's Show room guide option.
function guide.attach(module, inspect, shown)
    assert(type(module) == "table" and type(module.overlays) == "table", "guide overlay module is required")
    assert(type(inspect) == "function", "guide inspection is required")
    assert(type(shown) == "function", "guide option is required")
    local visible = { guide = false, divider = false, footer = false }
    local lastFingerprint, registeredFormats = nil, false
    -- The icons are named before any row draws them, and again on each new Icons table.
    local registeredIcons = guide.registerIcons(nil)
    -- The divider and footer are one-row lists, so their text ends at the rows' margin.
    module.overlays.createRows("room-guide-divider", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + 1,
        maxRows = 1,
        visible = function() return visible.divider end,
    })
    module.overlays.createRows("room-guide-rows", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + 2,
        maxRows = MAX_ROWS,
        visible = function() return visible.guide end,
    })
    module.overlays.createRows("room-guide-footer", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + MAX_ROWS + 2,
        maxRows = 1,
        visible = function() return visible.footer end,
    })

    local function refresh(_, _, overlay)
        local projection = nil
        if shown() == true then
            local ok, value = pcall(function()
                -- The verb formats exist before any row names them.
                if not registeredFormats then registeredFormats = guide.registerFormats() end
                registeredIcons = guide.registerIcons(registeredIcons)
                return guide.project(inspect())
            end)
            if ok then projection = value end
        end
        local value = fingerprint(projection)
        if value == lastFingerprint then return end
        lastFingerprint = value
        visible.guide = projection ~= nil
        visible.divider = projection ~= nil and projection.divider ~= nil
        visible.footer = projection ~= nil and projection.footer ~= nil
        overlay.setRows("room-guide-divider", lineRows(projection and projection.divider))
        overlay.setRows("room-guide-rows", projection and projection.rows or {})
        overlay.setRows("room-guide-footer", lineRows(projection and projection.footer))
        overlay.refreshOwned()
    end

    safeHooks.onCommit(module, "room-guide-commit", refresh)
    safeHooks.onInterval(module, "room-guide-refresh", 0.25, refresh)
end

return guide
