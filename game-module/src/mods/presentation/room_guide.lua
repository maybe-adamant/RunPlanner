-- Read-only room-guide projection. It words the frozen execution guide's rows as
-- verb and subject, hiding each once the snapshot reads its action done; it
-- never starts, claims, or completes timeline work.
local guide = {}

local MAX_ROWS = 6
-- One character budget shared by the header, every row and the footer.
local ROW_LIMIT = 24
guide.ROW_LIMIT = ROW_LIMIT
guide.MAX_ROWS = MAX_ROWS

local safeHooks = type(import) == "function" and import("mods/host/presentation_hooks.lua")
    or require("mods.host.presentation_hooks")
local names = type(import) == "function" and import("mods/presentation/names.lua")
    or require("mods.presentation.names")
local guideRows = type(import) == "function" and import("mods/protocol/guide.lua")
    or require("mods.protocol.guide")
local roomName = names.room

-- The line under the header. ASCII is safe in the HUD font; "─" (U+2500) reads
-- better if the font draws it.
local DIVIDER = "-"
guide.DIVIDER = string.rep(DIVIDER, ROW_LIMIT)

-- UTF-8 character count; continuation bytes do not start a character.
local function length(text)
    local _, continuation = text:gsub("[\128-\191]", "")
    return #text - continuation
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
    unlock = "Unlock", reroll = "Reroll", choose = "Choose", goldify = "Goldify", transform = "Transform",
}
local ADDITIONAL_DOORS = { chaos = "Chaos", zagreusContract = "Contract" }

-- A Hub door by its slot's room: a combat room by its number, any other by its name.
local function hubDoor(hub, slotKey)
    for _, slot in ipairs(hub and hub.slots or {}) do
        if slot.slotKey == slotKey then
            local gameName = slot.room and slot.room.gameName
            local number = type(gameName) == "string" and gameName:match("_Combat(%d+)$") or nil
            if number then return "Door " .. tonumber(number) end
            return names.localRoom(gameName) or roomName(gameName)
        end
    end
    return "Door"
end

-- A main room's side door by its place among the room's side doors.
local function sideDoor(main, slotKey)
    for index, slot in ipairs(main and main.overview and main.overview.localSlots or {}) do
        if slot.slotKey == slotKey then return "Side Door " .. index end
    end
    return "Side Door"
end

-- `doors` holds the Hub and the main room a door subject may name.
local function subjectText(subject, doors)
    if subject.kind ~= "door" then return subject.name end
    if subject.index ~= nil then return "Door " .. tostring(subject.index) end
    if subject.additional ~= nil then return ADDITIONAL_DOORS[subject.additional] end
    if subject.localSlotKey ~= nil then return sideDoor(doors.main, subject.localSlotKey) end
    return hubDoor(doors.hub, subject.hubSlotKey)
end

-- The row as its verb and subject; qualifiers are not rendered.
local function instruction(row, doors)
    return VERBS[row.verb] .. " " .. subjectText(row.subject, doors)
end

-- Overflow keeps five rows and spends the sixth on a "+N more" marker.
local function window(texts)
    if #texts <= MAX_ROWS then return texts end
    local displayed = {}
    for index = 1, MAX_ROWS - 1 do displayed[index] = texts[index] end
    displayed[MAX_ROWS] = "+" .. tostring(#texts - (MAX_ROWS - 1)) .. " more"
    return displayed
end

-- Where a side or Hub room returns to; a destination in the current biome omits the biome.
local function returnFooter(navigation, currentGameName)
    if type(navigation) ~= "table" or navigation.kind ~= "return" or navigation.gameName == nil then return nil end
    local destination = navigation.gameName
    if destination == "N_Hub" then return "Back to Hub" end
    local localName = names.localRoom(destination)
    if localName and names.biome(destination) == names.biome(currentGameName) then return "Back to " .. localName end
    return "Back to " .. roomName(destination)
end

-- `snapshot.rows` are the published rows the place shows and `snapshot.isDone`
-- reads whether a row's action is done.
function guide.project(snapshot)
    if type(snapshot) ~= "table" or type(snapshot.isDone) ~= "function" then return nil end
    local gameName, main
    if snapshot.kind == "room" and type(snapshot.occurrence) == "table" then
        gameName, main = snapshot.occurrence.gameName, snapshot.occurrence
    elseif snapshot.kind == "navigation" then
        gameName, main = snapshot.nativeRoomName, snapshot.parent
    else
        return nil
    end
    local doors = { hub = type(snapshot.navigation) == "table" and snapshot.navigation.hub or nil, main = main }
    local texts, chooses = {}, false
    for _, row in ipairs(snapshot.rows or {}) do
        -- The door choice replaces where the room returns to.
        if row.key == guideRows.EXIT_KEY then chooses = true end
        if snapshot.isDone(row) ~= true then texts[#texts + 1] = instruction(row, doors) end
    end
    local rows = {}
    for index, text in ipairs(window(texts)) do rows[index] = { instruction = fit(text) } end
    local footer = not chooses and fit(returnFooter(snapshot.navigation, gameName)) or nil
    return {
        header = fit(roomName(gameName)),
        divider = (#rows > 0 or footer ~= nil) and guide.DIVIDER or nil,
        rows = rows,
        footer = footer,
    }
end

local function fingerprint(projection)
    if projection == nil then return "hidden" end
    local values = { projection.header or "", projection.divider or "", projection.footer or "" }
    for _, row in ipairs(projection.rows or {}) do
        values[#values + 1] = row.instruction
    end
    return table.concat(values, "\30")
end

-- shown reads the player's Show room guide option.
function guide.attach(module, inspect, shown)
    assert(type(module) == "table" and type(module.overlays) == "table", "guide overlay module is required")
    assert(type(inspect) == "function", "guide inspection is required")
    assert(type(shown) == "function", "guide option is required")
    local visible = { guide = false, divider = false, footer = false }
    local lastFingerprint = nil
    module.overlays.createLine("room-guide-header", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module,
        columns = { { key = "text", minWidth = 240 } },
        visible = function() return visible.guide end,
    })
    module.overlays.createLine("room-guide-divider", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + 1,
        columns = { { key = "text", minWidth = 240 } },
        visible = function() return visible.divider end,
    })
    module.overlays.createTable("room-guide-rows", {
        hudVisibility = "independent",
        region = "middleRightStack", order = module.overlays.order.module + 2,
        maxRows = MAX_ROWS,
        columns = { { key = "instruction", minWidth = 240 } },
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
            local ok, value = pcall(function() return guide.project(inspect()) end)
            if ok then projection = value end
        end
        local value = fingerprint(projection)
        if value == lastFingerprint then return end
        lastFingerprint = value
        visible.guide = projection ~= nil
        visible.divider = projection ~= nil and projection.divider ~= nil
        visible.footer = projection ~= nil and projection.footer ~= nil
        overlay.setLine("room-guide-header", { text = projection and projection.header or "" })
        overlay.setLine("room-guide-divider", { text = projection and projection.divider or "" })
        overlay.setTable("room-guide-rows", projection and projection.rows or {})
        overlay.setLine("room-guide-footer", { text = projection and projection.footer or "" })
        overlay.refreshOwned()
    end

    safeHooks.onCommit(module, "room-guide-commit", refresh)
    safeHooks.onInterval(module, "room-guide-refresh", 0.25, refresh)
end

return guide
