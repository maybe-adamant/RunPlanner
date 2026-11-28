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
-- The game's Icons table holds the plan's icons under these names.
local ICON_PREFIX = "RP_"

local safeHooks = type(import) == "function" and import("mods/host/presentation_hooks.lua")
    or require("mods.host.presentation_hooks")
local names = type(import) == "function" and import("mods/presentation/names.lua")
    or require("mods.presentation.names")
local guideRows = type(import) == "function" and import("mods/protocol/guide.lua")
    or require("mods.protocol.guide")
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

-- Each verb word's colour group: take, change, interact or path.
local VERB_GROUPS = {
    Collect = "take", Buy = "take", Rush = "take", Unlock = "take",
    Reroll = "change", Sell = "change", Transform = "change", Goldify = "change",
    ["Talk to"] = "interact", Use = "interact", Equip = "interact",
    Quit = "interact", Fail = "interact", Finish = "interact", Succeed = "interact",
    Go = "path", Choose = "path",
}
-- The inline text format each group's row text is drawn with; take keeps the line's own.
-- Any name in the game's TextFormats works here too, such as "UseMoneyFormat".
local GROUP_FORMATS = { change = "RP_VerbChange", interact = "RP_VerbInteract", path = "RP_VerbPath" }
guide.GROUP_FORMATS = GROUP_FORMATS
-- The module's own formats. Graft keeps the line's font, outline and shadow and sets only the colour.
local MODULE_FORMATS = {
    RP_VerbPath = { Graft = true, Color = { 50, 205, 50, 255 } }, -- Color.LimeGreen, the healing format's
    RP_VerbChange = { Graft = true, Color = { 255, 240, 100, 255 } }, -- Color.LightGold, the money format's
    RP_VerbInteract = { Graft = true, Color = { 65, 105, 225, 255 } }, -- Color.RoyalBlue, the mana format's
}
guide.MODULE_FORMATS = MODULE_FORMATS
guide.VERB_GROUPS = VERB_GROUPS

-- A verb group's colour as ImGui reads it, from the format its rows are drawn
-- with; nil for take, which keeps the line's own white.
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
        { group = "path", key = "Path", text = "Go, Choose" },
        { group = "take", key = "Take", text = "Collect, Buy, Rush, Unlock" },
        { group = "change", key = "Change", text = "Reroll, Sell, Transform, Goldify" },
        { group = "interact", key = "Interact", text = "Talk to, Use, Equip, challenge switch outcomes" },
    } },
}
local ADDITIONAL_DOORS = { chaos = "Chaos", zagreusContract = "Contract" }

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
    if subject.localSlotKey ~= nil then return subject.label end
    return hubDoor(subject, hub)
end

-- A challenge switch row reads as how its planned fight ends, the Timeline's words.
local SWITCH_OUTCOMES = { left = "Quit", failed = "Fail", finished = "Finish", hitless = "Succeed" }

-- The characters after an icon: a reward variant's mark, or `+` for a boosted god boon.
local function mark(item, quality)
    if item.mark ~= nil then return item.mark end
    return quality == "boosted" and "+" or ""
end

-- An icon segment. An inline icon is drawn at its texture's frame size times
-- TextSymbolScale, right-justified in its box; its visible part fits the line
-- height and the width box. Without a mark the box shifts by the frame's right
-- padding so the visible part ends at the slot's edge. A mark follows the frame,
-- not the visible part, so the box stays put and the slot also holds the right
-- padding between them; a negative pad is past the drawn frame and takes no room.
local function iconSegment(key, suffix, icons)
    local icon = icons[key]
    local scale = math.min(LINE_TARGET / icon.visibleHeight, ICON_MAX_WIDTH / icon.visibleWidth)
    if suffix == "" then
        return {
            icon = ICON_PREFIX .. key, scale = scale, width = math.ceil(icon.visibleWidth * scale),
            offset = math.floor(icon.padRight * scale + 0.5),
        }
    end
    return {
        icon = ICON_PREFIX .. key, scale = scale, suffix = suffix, offset = 0,
        width = math.ceil((icon.visibleWidth + math.max(icon.padRight, 0)) * scale)
            + length(suffix) * SUFFIX_CHARACTER_WIDTH,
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
local function doorEntry(verb, subject, details, hub, drawable)
    local icons = {}
    for _, reward in ipairs(details.rewards or {}) do
        if drawable(reward.icon) and #icons < MAX_DOOR_ICONS then
            icons[#icons + 1] = { key = reward.icon, mark = mark(reward) }
        end
    end
    if #icons == 0 and drawable(subject.icon) then icons[1] = { key = subject.icon, mark = "" } end
    if #icons == 0 then return verb, " " .. doorName(subject, hub), icons end
    local identity = doorIdentity(subject)
    return verb, identity and " " .. identity or "", icons
end

-- The row's verb word, the text after it and the icons it shows, each
-- `{ key, mark }`. A row with an icon reads as its verb alone; the icon stands
-- for the subject's name.
local function rowEntry(row, hub, icons)
    local subject, details = row.subject, row.qualifiers or {}
    local verb = VERBS[row.verb]
    local function drawable(key) return key ~= nil and icons ~= nil and icons[key] ~= nil end
    if subject.kind == "door" then return doorEntry(verb, subject, details, hub, drawable) end
    local keepsake = subject.object == "keepsakeRack" and details.keepsake or nil
    if keepsake ~= nil then
        if drawable(keepsake.icon) then return "Equip", "", { { key = keepsake.icon, mark = "" } } end
        return "Equip", " " .. keepsake.name, {}
    end
    if subject.object == "challengeSwitch" and details.outcome ~= nil then verb = SWITCH_OUTCOMES[details.outcome] end
    if not drawable(subject.icon) then return verb, " " .. subject.name, {} end
    return verb, "", { { key = subject.icon, mark = mark(subject, details.quality) } }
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

-- `snapshot.rows` are the published rows the place shows, `snapshot.isDone`
-- reads whether a row's action is done and `snapshot.icons` is the plan's icon table.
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
            local verb, rest, icons = rowEntry(row, hub, snapshot.icons)
            entries[#entries + 1] = { verb = verb, rest = rest, icons = icons }
        end
    end
    -- A row's segments read left to right: its text, then its icons toward the screen edge.
    local rows = {}
    for index, entry in ipairs(window(entries)) do
        local segments = { { text = entry.verb and rowText(entry.verb, entry.rest) or entry.rest } }
        for _, icon in ipairs(entry.icons) do
            segments[#segments + 1] = iconSegment(icon.key, icon.mark, snapshot.icons)
        end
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

-- Names each plan icon `Icons.RP_<key>` on the game's Icons table, so a text
-- token can draw its GUI texture; a plan's keys are stable per texture.
function guide.registerIcons(icons)
    local game = type(rom) == "table" and rom.game or nil
    local target = type(game) == "table" and game.Icons or nil
    if type(target) ~= "table" or type(icons) ~= "table" then return false end
    for key, icon in pairs(icons) do target[ICON_PREFIX .. key] = icon.texture end
    return true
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
    local lastFingerprint, registeredIcons, registeredFormats = nil, nil, false
    module.overlays.createLine("room-guide-divider", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + 1,
        columns = { { key = "text", minWidth = 240 } },
        visible = function() return visible.divider end,
    })
    module.overlays.createRows("room-guide-rows", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + 2,
        maxRows = MAX_ROWS,
        visible = function() return visible.guide end,
    })
    module.overlays.createLine("room-guide-footer", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + MAX_ROWS + 2,
        columns = { { key = "text", minWidth = 240 } },
        visible = function() return visible.footer end,
    })

    local function refresh(_, _, overlay)
        local projection = nil
        if shown() == true then
            local ok, value = pcall(function()
                -- The verb formats exist before any row names them.
                if not registeredFormats then registeredFormats = guide.registerFormats() end
                local snapshot = inspect()
                local icons = type(snapshot) == "table" and snapshot.icons or nil
                -- Each new plan's icons are named before any row draws them.
                if icons ~= nil and icons ~= registeredIcons and guide.registerIcons(icons) then
                    registeredIcons = icons
                end
                return guide.project(snapshot)
            end)
            if ok then projection = value end
        end
        local value = fingerprint(projection)
        if value == lastFingerprint then return end
        lastFingerprint = value
        visible.guide = projection ~= nil
        visible.divider = projection ~= nil and projection.divider ~= nil
        visible.footer = projection ~= nil and projection.footer ~= nil
        overlay.setLine("room-guide-divider", { text = projection and projection.divider or "" })
        overlay.setRows("room-guide-rows", projection and projection.rows or {})
        overlay.setLine("room-guide-footer", { text = projection and projection.footer or "" })
        overlay.refreshOwned()
    end

    safeHooks.onCommit(module, "room-guide-commit", refresh)
    safeHooks.onInterval(module, "room-guide-refresh", 0.25, refresh)
end

return guide
