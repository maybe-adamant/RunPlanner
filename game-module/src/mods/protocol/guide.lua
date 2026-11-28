-- Room and Hub guide rows: one action told as a verb, its subject and qualifiers.
-- Rows are read-only presentation input; the module words them itself.
local p = type(import) == "function" and import("mods/protocol/primitives.lua")
    or require("mods.protocol.primitives")

local guide = {}

-- The room guide's door choice, which follows every action row.
guide.EXIT_KEY = '["chooseExit"]'

local OBJECTS = { fountain = true, keepsakeRack = true, stygianWell = true, purgingPool = true,
    challengeSwitch = true }
local SWITCH_KINDS = { time = true, perfectClear = true, elite = true }

-- The subjects each verb acts on; `objects` bounds an object subject.
local VERB_SUBJECTS = {
    collect = { kinds = { reward = true, requiredDrop = true, shopItem = true } },
    buy = { kinds = { shopItem = true, reward = true } },
    rush = { kinds = { reward = true } },
    sell = { kinds = { trait = true } },
    talkTo = { kinds = { npc = true } },
    use = { kinds = { object = true }, objects = { fountain = true, keepsakeRack = true, challengeSwitch = true } },
    unlock = { kinds = { door = true, reward = true } },
    -- A screen reroll names its screen's reward, or the NPC whose offer it is.
    reroll = { kinds = { reward = true, object = true, npc = true }, objects = { stygianWell = true, purgingPool = true } },
    -- A Ship wheel offer is chosen; a door is gone through.
    choose = { kinds = { reward = true } },
    go = { kinds = { door = true } },
    goldify = { kinds = { reward = true, shopItem = true } },
    transform = { kinds = { reward = true } },
}

local ORIGINS = { trait = true, echo = true, artificer = true, seaStar = true, nemesisEvent = true,
    erisGift = true, challengeSwitch = true, heraclesBounty = true, hermesShrineDelivery = true,
    travelDeal = true }

-- A named subject's kind and the field holding its key.
local NAMED_SUBJECTS = { reward = "rewardType", requiredDrop = "dropKey", shopItem = "itemKey",
    trait = "traitKey", npc = "npcKey" }

-- An icon key names a game icon token, so it is a bare identifier.
local function iconKey(value, label)
    if not p.str(value, label, 128) or not value:match("^[A-Za-z0-9_]+$") then
        return p.fail(label .. " must be an identifier")
    end
    return value
end

-- `doors` holds the slots a door subject may name: `hubSlotKeys` and `localSlotKeys`.
local function subject(value, doors, label)
    local record, recordError = p.obj(value, label)
    if not record then return nil, recordError end
    local kind = record.kind
    local keyField = type(kind) == "string" and NAMED_SUBJECTS[kind] or nil
    if keyField ~= nil then
        local row, rowError = p.exact(record, { "kind", keyField, "name" },
            kind == "reward" and { "source", "icon", "mark" } or { "icon" }, label)
        if not row then return nil, rowError end
        if not p.str(row[keyField], label .. "." .. keyField) or not p.str(row.name, label .. ".name")
            or (row.source ~= nil and not p.str(row.source, label .. ".source")) then
            return p.fail(label .. " has an invalid " .. kind .. " subject")
        end
        if row.icon ~= nil and not iconKey(row.icon, label .. ".icon") then
            return p.fail(label .. ".icon must be an identifier")
        end
        -- A reward variant's mark: one or two printable ASCII characters.
        if row.mark ~= nil and (type(row.mark) ~= "string" or not row.mark:match("^[!-~][!-~]?$")) then
            return p.fail(label .. ".mark must be one or two printable characters")
        end
        return row
    end
    if kind == "object" then
        local row, rowError = p.exact(record, { "kind", "object", "name" }, { "switchKind", "icon" }, label)
        if not row then return nil, rowError end
        if not p.one(row.object, OBJECTS, label .. ".object") or not p.str(row.name, label .. ".name") then
            return p.fail(label .. " has an invalid object subject")
        end
        if row.icon ~= nil and not iconKey(row.icon, label .. ".icon") then
            return p.fail(label .. ".icon must be an identifier")
        end
        if (row.object == "challengeSwitch") ~= (row.switchKind ~= nil)
            or (row.switchKind ~= nil and not SWITCH_KINDS[row.switchKind]) then
            return p.fail(label .. ".switchKind names exactly a challenge switch's kind")
        end
        return row
    end
    if kind == "door" then
        local row, rowError
        if record.additional ~= nil then
            row, rowError = p.exact(record, { "kind", "additional" }, { "icon" }, label)
            if not row then return nil, rowError end
            if row.additional ~= "chaos" and row.additional ~= "zagreusContract" then
                return p.fail(label .. ".additional is unsupported")
            end
        elseif record.hubSlotKey ~= nil then
            row, rowError = p.exact(record, { "kind", "hubSlotKey" }, { "roomNumber", "miniboss", "icon" }, label)
            if not row then return nil, rowError end
            if not p.str(row.hubSlotKey, label .. ".hubSlotKey") or not doors.hubSlotKeys[row.hubSlotKey] then
                return p.fail(label .. ".hubSlotKey must name a Hub slot")
            end
            if row.roomNumber ~= nil and not p.int(row.roomNumber, label .. ".roomNumber", 1) then
                return p.fail(label .. ".roomNumber must be a positive integer")
            end
            if row.miniboss ~= nil and row.miniboss ~= true then return p.fail(label .. ".miniboss must be true") end
            if row.roomNumber ~= nil and row.miniboss ~= nil then
                return p.fail(label .. " names a combat room's number or a miniboss room, not both")
            end
        elseif record.localSlotKey ~= nil then
            row, rowError = p.exact(record, { "kind", "localSlotKey", "label" }, { "icon" }, label)
            if not row then return nil, rowError end
            if not p.str(row.localSlotKey, label .. ".localSlotKey") or not doors.localSlotKeys[row.localSlotKey] then
                return p.fail(label .. ".localSlotKey must name a generated side slot")
            end
            -- The side door's place in its room: up to 12 characters of ASCII words.
            local text = row.label
            if type(text) ~= "string" or #text > 12 or not text:match("^[!-~ ]+$") or text:find("^ ")
                or text:find(" $") or text:find("  ", 1, true) then
                return p.fail(label .. ".label must be up to 12 characters of ASCII words")
            end
        else
            row, rowError = p.exact(record, { "kind", "index" }, { "miniboss", "icon" }, label)
            if not row then return nil, rowError end
            if not p.int(row.index, label .. ".index", 1) then return p.fail(label .. ".index must be an integer") end
            if row.miniboss ~= nil and row.miniboss ~= true then return p.fail(label .. ".miniboss must be true") end
        end
        -- A door's preview art where it shows no reward, or a Chaos gate's or Contract door's own.
        if row.icon ~= nil and not iconKey(row.icon, label .. ".icon") then
            return p.fail(label .. ".icon must be an identifier")
        end
        return row
    end
    return p.fail(label .. ".kind is unsupported")
end

local function origin(value, label)
    local record, recordError = p.obj(value, label)
    if not record then return nil, recordError end
    if not ORIGINS[record.kind] then return p.fail(label .. ".kind is unsupported") end
    if record.kind == "trait" then
        local row, rowError = p.exact(record, { "kind", "traitKey", "name" }, {}, label)
        if not row then return nil, rowError end
        if not p.str(row.traitKey, label .. ".traitKey") or not p.str(row.name, label .. ".name") then
            return p.fail(label .. " has an invalid trait origin")
        end
        return row
    end
    if record.kind == "echo" then
        local row, rowError = p.exact(record, { "kind", "effect" }, {}, label)
        if not row then return nil, rowError end
        if row.effect ~= "lastReward" and row.effect ~= "doubleShop" then
            return p.fail(label .. ".effect is unsupported")
        end
        return row
    end
    return p.exact(record, { "kind" }, {}, label)
end

-- A qualifier naming one catalog thing: its key under `keyField` and its short name.
local function namedKey(value, keyField, label)
    local row, rowError = p.exact(value, { keyField, "name" }, {}, label)
    if not row then return nil, rowError end
    if not p.str(row[keyField], label .. "." .. keyField) or not p.str(row.name, label .. ".name") then
        return p.fail(label .. " has an invalid " .. keyField)
    end
    return row
end

-- The keepsake a rack row equips, with its short name and, where it has one, its icon's key.
local function keepsake(value, label)
    local row, rowError = p.exact(value, { "keepsakeKey", "name" }, { "icon" }, label)
    if not row then return nil, rowError end
    if not p.str(row.keepsakeKey, label .. ".keepsakeKey") or not p.str(row.name, label .. ".name") then
        return p.fail(label .. " has an invalid keepsakeKey")
    end
    if row.icon ~= nil and not iconKey(row.icon, label .. ".icon") then
        return p.fail(label .. ".icon must be an identifier")
    end
    return row
end

local function place(value, doors, label)
    local record, recordError = p.obj(value, label)
    if not record then return nil, recordError end
    local kind = record.kind
    local row, rowError
    if kind == "cage" or kind == "optional" or kind == "door" then
        row, rowError = p.exact(record, { "kind", "index" }, {}, label)
        if row and not p.int(row.index, label .. ".index", 1) then return p.fail(label .. ".index must be an integer") end
    elseif kind == "wheel" then
        row, rowError = p.exact(record, { "kind", "wheelKey" }, {}, label)
        if row and not p.str(row.wheelKey, label .. ".wheelKey") then return p.fail(label .. " has invalid wheelKey") end
    elseif kind == "wheelOffer" then
        row, rowError = p.exact(record, { "kind", "wheelKey", "offerKey" }, {}, label)
        if row and (not p.str(row.wheelKey, label .. ".wheelKey") or not p.str(row.offerKey, label .. ".offerKey")) then
            return p.fail(label .. " has an invalid wheel offer")
        end
    elseif kind == "doorCage" then
        row, rowError = p.exact(record, { "kind", "door", "cage" }, {}, label)
        if row and (not p.int(row.door, label .. ".door", 1) or not p.int(row.cage, label .. ".cage", 1)) then
            return p.fail(label .. " has an invalid door cage")
        end
    elseif kind == "hubSlot" then
        row, rowError = p.exact(record, { "kind", "hubSlotKey" }, {}, label)
        if row and (not p.str(row.hubSlotKey, label .. ".hubSlotKey") or not doors.hubSlotKeys[row.hubSlotKey]) then
            return p.fail(label .. ".hubSlotKey must name a Hub slot")
        end
    else
        return p.fail(label .. ".kind is unsupported")
    end
    if not row then return nil, rowError end
    return row
end

local QUALIFIERS = { "slot", "roll", "outcome", "origin", "place", "devotionRole", "quality", "hiddenGod",
    "phialTrait", "keepsake", "pickupName", "result", "rewards" }

-- What a chosen door shows: one or more reward or required drop subjects.
local function shownRewards(value, doors, label)
    local items, itemsError = p.arr(value, label)
    if not items then return nil, itemsError end
    if #items == 0 then return p.fail(label .. " must name one or more rewards") end
    for index, item in ipairs(items) do
        local row, rowError = subject(item, doors, label .. "[" .. index .. "]")
        if not row then return nil, rowError end
        if row.kind ~= "reward" and row.kind ~= "requiredDrop" then
            return p.fail(label .. " must name one or more rewards")
        end
    end
    return items
end

local function qualifiers(value, doors, label)
    local record, recordError = p.exact(value, {}, QUALIFIERS, label)
    if not record then return nil, recordError end
    if (record.slot ~= nil and not p.int(record.slot, label .. ".slot", 1))
        or (record.roll ~= nil and not p.int(record.roll, label .. ".roll", 2)) then
        return p.fail(label .. " has an invalid slot or roll")
    end
    if record.outcome ~= nil and not p.one(record.outcome,
        { left = true, finished = true, hitless = true, failed = true }, label .. ".outcome") then
        return p.fail(label .. ".outcome is unsupported")
    end
    if record.devotionRole ~= nil and record.devotionRole ~= "chosen" and record.devotionRole ~= "spurned" then
        return p.fail(label .. ".devotionRole is unsupported")
    end
    if record.quality ~= nil and record.quality ~= "boosted" then return p.fail(label .. ".quality is unsupported") end
    if record.pickupName ~= nil and not p.str(record.pickupName, label .. ".pickupName") then
        return p.fail(label .. ".pickupName is invalid")
    end
    local checks = {
        { "origin", function(item, path) return origin(item, path) end },
        { "place", function(item, path) return place(item, doors, path) end },
        { "hiddenGod", function(item, path) return namedKey(item, "source", path) end },
        { "phialTrait", function(item, path) return namedKey(item, "traitKey", path) end },
        { "keepsake", function(item, path) return keepsake(item, path) end },
        { "result", function(item, path) return subject(item, doors, path) end },
        { "rewards", function(item, path) return shownRewards(item, doors, path) end },
    }
    for _, check in ipairs(checks) do
        local key, decode = check[1], check[2]
        if record[key] ~= nil then
            local _, itemError = decode(record[key], label .. "." .. key)
            if itemError then return nil, itemError end
        end
    end
    return record
end

local function actsOn(verb, row)
    local allowed = VERB_SUBJECTS[verb]
    if not allowed.kinds[row.kind] then return false end
    return row.kind ~= "object" or (allowed.objects ~= nil and allowed.objects[row.object] == true)
end

-- An ordered guide list. `transactionOwners` holds the owners a row may join
-- (none in the Hub); `doors.hubSlotKeys` the Hub slots it may name (none in a
-- room) and `doors.localSlotKeys` a main room's generated side slots.
function guide.rows(value, transactionOwners, doors, label)
    doors = { hubSlotKeys = doors.hubSlotKeys or {}, localSlotKeys = doors.localSlotKeys or {} }
    local rows, rowsError = p.arr(value, label)
    if not rows then return nil, rowsError end
    local keys = {}
    for index, valueRow in ipairs(rows) do
        local rowLabel = label .. "[" .. index .. "]"
        local row, rowError = p.exact(valueRow, { "key", "verb", "subject", "qualifiers" }, { "transactionOwner" },
            rowLabel)
        if not row then return nil, rowError end
        if not p.str(row.key, rowLabel .. ".key", p.MAX_OWNER_STRING) or keys[row.key] then
            return p.fail(label .. " has invalid or duplicate action key")
        end
        keys[row.key] = true
        if row.transactionOwner ~= nil and (not p.str(row.transactionOwner, rowLabel .. ".transactionOwner",
            p.MAX_OWNER_STRING) or not transactionOwners[row.transactionOwner]) then
            return p.fail(rowLabel .. ".transactionOwner must name one occurrence transaction")
        end
        if not p.one(row.verb, VERB_SUBJECTS, rowLabel .. ".verb") then return p.fail(rowLabel .. ".verb is unsupported") end
        local subjectRow, subjectError = subject(row.subject, doors, rowLabel .. ".subject")
        if not subjectRow then return nil, subjectError end
        if not actsOn(row.verb, subjectRow) then
            return p.fail(rowLabel .. ".subject is not one " .. row.verb .. " acts on")
        end
        if row.key == guide.EXIT_KEY and row.verb ~= "go" then
            return p.fail(rowLabel .. " must go through a door")
        end
        local details, qualifiersError = qualifiers(row.qualifiers, doors, rowLabel .. ".qualifiers")
        if qualifiersError then return nil, qualifiersError end
        if (row.verb == "goldify") ~= (details.pickupName ~= nil) then
            return p.fail(rowLabel .. " must name its pickup exactly when it goldifies")
        end
        -- A door the game draws nothing on has no choice row.
        if row.key == guide.EXIT_KEY and subjectRow.icon == nil
            and (details == nil or details.rewards == nil or #details.rewards == 0) then
            return p.fail(rowLabel .. " must go through a door that shows a reward or preview")
        end
    end
    return rows
end

-- How many times a transaction's trait, Chaos or Pom level screen is rerolled before its pick.
function guide.screenRerollCount(transaction)
    -- nil where the offer carries no rerolled screens, so a role falls through to its level screen.
    local function count(offer)
        return type(offer) == "table" and type(offer.rerolledScreens) == "table" and #offer.rerolledScreens or nil
    end
    if transaction.kind == "acquisition" then
        local total = 0
        for _, role in ipairs(transaction.roles or {}) do
            total = total + (count(role.traitOffer) or count(role.levelResolution) or 0)
        end
        return total
    end
    local resolution = transaction.kind == "encounterInteraction" and transaction.resolution or nil
    return resolution ~= nil and resolution.kind == "traitOffer" and count(resolution.offer) or 0
end

-- Whether `reroll` names screen `roll` of the row keyed `rowKey`: its key is
-- `["rerollScreen", rowKey, roll]`.
local function rerollsScreenOf(reroll, rowKey, roll)
    local ok, key = pcall(p.json.decode, reroll.key)
    return ok and type(key) == "table" and key[1] == "rerollScreen" and key[2] == rowKey and key[3] == roll
        and #key == 3
end

local function sameSubject(left, right)
    for field, value in pairs(left) do if right[field] ~= value then return false end end
    for field, value in pairs(right) do if left[field] ~= value then return false end end
    return true
end

-- A room's guide gives each transaction rerolled k times exactly k reroll rows
-- joined to it, rolls 2 to k + 1 in order, immediately before its own row.
function guide.checkScreenRerolls(rows, transactionsByOwner, label)
    local pending = {}
    for index, row in ipairs(rows) do
        local owner = row.transactionOwner
        if row.verb == "reroll" and owner ~= nil then
            if #pending > 0 and pending[1].transactionOwner ~= owner then
                return p.fail(label .. "[" .. index .. "] rerolls another transaction's screen")
            end
            local roll = row.qualifiers.roll
            local extra = next(row.qualifiers, next(row.qualifiers))
            if roll ~= #pending + 2 or extra ~= nil then
                return p.fail(label .. "[" .. index .. "] screen reroll must show the next screen and nothing else")
            end
            pending[#pending + 1] = row
        else
            local count = owner ~= nil and guide.screenRerollCount(transactionsByOwner[owner]) or 0
            if #pending ~= count then
                return p.fail(label .. "[" .. index .. "] must follow one reroll row per rerolled screen")
            end
            for _, reroll in ipairs(pending) do
                if reroll.transactionOwner ~= owner or not rerollsScreenOf(reroll, row.key, reroll.qualifiers.roll)
                    or not sameSubject(reroll.subject, row.subject) then
                    return p.fail(label .. "[" .. index .. "] must follow one reroll row per rerolled screen")
                end
            end
            pending = {}
        end
    end
    if #pending > 0 then return p.fail(label .. " ends with a screen reroll") end
    return true
end

-- At most the plan's icon table holds; the catalog declares fewer textures.
local MAX_ICONS = 512
-- How far past its frame a visible part declared wider than its art may reach.
local MAX_ICON_PAD = 4096

-- A GUI package texture name: backslash-separated segments, without an extension.
local function texturePath(value)
    return value:match("^[A-Za-z0-9_\\]+$") ~= nil and value:find("\\\\") == nil
        and value:sub(1, 1) ~= "\\" and value:sub(-1) ~= "\\"
end

-- The plan's icon table: each icon its guide subjects name, once, by key: a GUI
-- package texture path, the height and width of its visible part, and the frame
-- pixels left and right of that part, below zero where the part is declared wider than the art.
function guide.icons(value, label)
    local record, recordError = p.obj(value, label)
    if not record then return nil, recordError end
    local count = 0
    for key, icon in pairs(record) do
        count = count + 1
        if count > MAX_ICONS then return p.fail(label .. " must hold at most " .. MAX_ICONS .. " icons") end
        if not iconKey(key, label .. " key") then return p.fail(label .. " key must be an identifier") end
        local iconLabel = label .. "." .. key
        local row, rowError = p.exact(icon,
            { "texture", "visibleHeight", "visibleWidth", "padLeft", "padRight" }, {}, iconLabel)
        if not row then return nil, rowError end
        if not p.str(row.texture, iconLabel .. ".texture") or not texturePath(row.texture) then
            return p.fail(iconLabel .. ".texture must be a GUI texture path")
        end
        if not p.int(row.visibleHeight, iconLabel .. ".visibleHeight", 1) then
            return p.fail(iconLabel .. ".visibleHeight must be a positive integer")
        end
        if not p.int(row.visibleWidth, iconLabel .. ".visibleWidth", 1) then
            return p.fail(iconLabel .. ".visibleWidth must be a positive integer")
        end
        if not p.int(row.padLeft, iconLabel .. ".padLeft", -MAX_ICON_PAD) then
            return p.fail(iconLabel .. ".padLeft must be an integer")
        end
        if not p.int(row.padRight, iconLabel .. ".padRight", -MAX_ICON_PAD) then
            return p.fail(iconLabel .. ".padRight must be an integer")
        end
        if row.padLeft + row.visibleWidth + row.padRight < 1 then
            return p.fail(iconLabel .. " must have a frame at least 1 pixel wide")
        end
    end
    return record
end

local function eachSubject(rows, visit)
    for _, row in ipairs(rows or {}) do
        visit(row.subject)
        local details = row.qualifiers
        if details.result ~= nil then visit(details.result) end
        for _, reward in ipairs(details.rewards or {}) do visit(reward) end
        if details.keepsake ~= nil then visit(details.keepsake) end
    end
end

-- The icon table holds exactly the icons the room and Hub guides name: their
-- subjects' and each rack row's keepsake's.
function guide.checkIcons(icons, occurrences, label)
    local named = {}
    local missing
    local function visit(item)
        if item.icon == nil then return end
        if icons[item.icon] == nil then missing = missing or item.icon end
        named[item.icon] = true
    end
    for _, occurrence in ipairs(occurrences) do
        eachSubject(occurrence.roomGuide, visit)
        eachSubject(occurrence.overview.hub and occurrence.overview.hub.guide, visit)
    end
    if missing ~= nil then return p.fail("guide icon " .. missing .. " is not in " .. label) end
    for key in pairs(icons) do
        if not named[key] then return p.fail(label .. "." .. key .. " is named by no guide subject") end
    end
    return true
end

return guide
