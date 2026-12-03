local p = type(import) == "function" and import("mods/protocol/primitives.lua")
    or require("mods.protocol.primitives")
local rewards = type(import) == "function" and import("mods/protocol/rewards.lua")
    or require("mods.protocol.rewards")
local diagnostics = type(import) == "function" and import("mods/protocol/diagnostics.lua")
    or require("mods.protocol.diagnostics")
local guide = type(import) == "function" and import("mods/protocol/guide.lua")
    or require("mods.protocol.guide")

local overview = {}

-- A Boss room's forced native drop: its consumable, profile resource and amount.
function overview.requiredRewardDrop(value, label)
    local record, errorMessage = p.exact(value, { "consumableKey", "resourceKey", "amount" }, {}, label)
    if not record then return nil, errorMessage end
    if not p.str(record.consumableKey, label .. ".consumableKey")
        or not p.str(record.resourceKey, label .. ".resourceKey") then
        return p.fail(label .. " has invalid consumable or resource key")
    end
    if not p.int(record.amount, label .. ".amount", 1) then
        return p.fail(label .. ".amount must be a positive integer")
    end
    return record
end

local generatedEncounter = type(import) == "function" and import("mods/protocol/generated_encounter.lua")
    or require("mods.protocol.generated_encounter")

local function excludedEnemies(value, label)
    local entries, entriesError = p.arr(value, label, 64)
    if not entries then return nil, entriesError end
    if #entries == 0 then return p.fail(label .. " must be non-empty when present") end
    local seenKeys, seenNatives = {}, {}
    for index, entry in ipairs(entries) do
        local entryLabel = label .. "[" .. index .. "]"
        local row, rowError = p.exact(entry, { "choiceKey", "nativeId" }, {}, entryLabel)
        if not row then return nil, rowError end
        if not p.str(row.choiceKey, entryLabel .. ".choiceKey")
            or not p.str(row.nativeId, entryLabel .. ".nativeId")
            or seenKeys[row.choiceKey] or seenNatives[row.nativeId] then
            return p.fail(entryLabel .. " has invalid or duplicate enemy identity")
        end
        seenKeys[row.choiceKey], seenNatives[row.nativeId] = true, true
    end
    return entries
end

local function customization(value, label)
    local decisions, decisionsError = p.arr(value, label, 16)
    if not decisions then return nil, decisionsError end
    if #decisions == 0 then return p.fail(label .. " must be non-empty when present") end
    local seenDecisions = {}
    for index, entry in ipairs(decisions) do
        local decisionLabel = label .. "[" .. index .. "]"
        local raw, rawError = p.obj(entry, decisionLabel)
        if not raw then return nil, rawError end
        local kind = raw.kind
        local row, rowError
        if kind == "generated" then
            row, rowError = generatedEncounter.decode(raw, decisionLabel)
            if not row then return nil, rowError end
        elseif kind == "single" then
            row, rowError = p.exact(raw, { "decisionKey", "kind", "choiceKey", "nativeId" }, {}, decisionLabel)
            if not row then return nil, rowError end
            if not p.str(row.choiceKey, decisionLabel .. ".choiceKey")
                or not p.str(row.nativeId, decisionLabel .. ".nativeId") then
                return p.fail(decisionLabel .. " has invalid single choice")
            end
        elseif kind == "orderedPrefix" then
            row, rowError = p.exact(raw, { "decisionKey", "kind", "choices" }, {}, decisionLabel)
            if not row then return nil, rowError end
            local choices, choicesError = p.arr(row.choices, decisionLabel .. ".choices", 2)
            if not choices then return nil, choicesError end
            if #choices == 0 then return p.fail(decisionLabel .. ".choices must be a non-empty prefix") end
            local seenChoices = {}
            for choiceIndex, choiceEntry in ipairs(choices) do
                local choiceLabel = decisionLabel .. ".choices[" .. choiceIndex .. "]"
                local choice, choiceError = p.exact(choiceEntry, { "choiceKey", "nativeId" }, {}, choiceLabel)
                if not choice then return nil, choiceError end
                if not p.str(choice.choiceKey, choiceLabel .. ".choiceKey")
                    or not p.str(choice.nativeId, choiceLabel .. ".nativeId")
                    or seenChoices[choice.choiceKey] then
                    return p.fail(choiceLabel .. " has invalid or duplicate prefix choice")
                end
                seenChoices[choice.choiceKey] = true
            end
        elseif kind == "cocoonRewardPoint" then
            row, rowError = p.exact(raw, { "decisionKey", "kind", "spawnPointId" }, {}, decisionLabel)
            if not row then return nil, rowError end
            local _, pointError = p.int(row.spawnPointId, decisionLabel .. ".spawnPointId", 1)
            if pointError then return nil, pointError end
        elseif kind == "cocoonCount" then
            row, rowError = p.exact(raw, { "decisionKey", "kind", "count" }, {}, decisionLabel)
            if not row then return nil, rowError end
            local _, countError = p.int(row.count, decisionLabel .. ".count", 1)
            if countError then return nil, countError end
        elseif kind == "infiniteRoster" then
            row, rowError = p.exact(raw, { "decisionKey", "kind", "types" }, {}, decisionLabel)
            if not row then return nil, rowError end
            local types, typesError = p.arr(row.types, decisionLabel .. ".types", 16)
            if not types then return nil, typesError end
            if #types == 0 then return p.fail(decisionLabel .. ".types must be non-empty") end
            local seenKeys, seenNatives = {}, {}
            for typeIndex, typeEntry in ipairs(types) do
                local typeLabel = decisionLabel .. ".types[" .. typeIndex .. "]"
                local typeRow, typeError = p.exact(typeEntry, { "choiceKey", "nativeId" }, {}, typeLabel)
                if not typeRow then return nil, typeError end
                if not p.str(typeRow.choiceKey, typeLabel .. ".choiceKey")
                    or not p.str(typeRow.nativeId, typeLabel .. ".nativeId")
                    or seenKeys[typeRow.choiceKey] or seenNatives[typeRow.nativeId] then
                    return p.fail(typeLabel .. " has invalid or duplicate roster type")
                end
                seenKeys[typeRow.choiceKey], seenNatives[typeRow.nativeId] = true, true
            end
        else
            return p.fail(decisionLabel .. ".kind is unsupported")
        end
        if not p.str(row.decisionKey, decisionLabel .. ".decisionKey") or seenDecisions[row.decisionKey] then
            return p.fail(decisionLabel .. " has invalid or duplicate decision key")
        end
        seenDecisions[row.decisionKey] = true
    end
    return decisions
end
local shrineGenerationKeys = {
    ["initial:first"] = true,
    ["initial:secondLeft"] = true,
    ["initial:secondRight"] = true,
}

local function shop(value, label)
    local record, errorMessage = p.exact(
        value, { "profileKey", "offers" }, {}, label
    )
    if not record then return nil, errorMessage end
    if not p.str(record.profileKey, label .. ".profileKey") then
        return p.fail(label .. " has invalid profileKey")
    end
    local offers, offersError = p.arr(record.offers, label .. ".offers")
    if not offers then return nil, offersError end
    local seenTransactionOwners = {}
    local priorSlotIndex = -1
    for index, valueRow in ipairs(offers) do
        local row, rowError = p.exact(
            valueRow,
            { "offerKey", "profileSlotIndex", "optionKey", "rewardType" },
            { "transactionOwner", "source", "gods" },
            label .. ".offers[" .. index .. "]"
        )
        if not row then return nil, rowError end
        -- Rows are emitted items in native order; empty declared slots leave gaps.
        if not p.int(row.profileSlotIndex, label .. ".offers.profileSlotIndex", 0)
            or row.profileSlotIndex <= priorSlotIndex then
            return p.fail(label .. " has invalid shop offer profileSlotIndex")
        end
        priorSlotIndex = row.profileSlotIndex
        for _, key in ipairs({ "offerKey", "optionKey", "rewardType" }) do
            if not p.str(row[key], label .. ".offers." .. key) then
                return p.fail(label .. " has invalid shop offer")
            end
        end
        if row.transactionOwner ~= nil and (
            not p.str(row.transactionOwner, label .. ".offers.transactionOwner", p.MAX_OWNER_STRING)
            or seenTransactionOwners[row.transactionOwner]) then
            return p.fail(label .. " has invalid shop offer transaction owner")
        end
        if row.transactionOwner ~= nil then seenTransactionOwners[row.transactionOwner] = true end
        local _, godsError = rewards.gods(row, label .. ".offers[" .. index .. "]")
        if godsError then return nil, godsError end
    end
    return record
end

-- The Preboss Contract pedestal's item, published in either reward form.
local function infernalContractPedestal(value, label)
    local record, errorMessage = p.exact(value, { "sourceOwner", "rewardType" }, {}, label)
    if not record then return nil, errorMessage end
    if not p.str(record.sourceOwner, label .. ".sourceOwner", p.MAX_OWNER_STRING)
        or not p.str(record.rewardType, label .. ".rewardType") then
        return p.fail(label .. " has invalid Infernal Contract pedestal")
    end
    return record
end

-- The hidden return door's placeholder room and, unless it draws nothing, its reward.
local function phantomExit(value, label)
    local record, errorMessage = p.exact(value, { "placeholderRoomGameName" }, { "reward" }, label)
    if not record then return nil, errorMessage end
    if not p.str(record.placeholderRoomGameName, label .. ".placeholderRoomGameName") then
        return p.fail(label .. " has invalid placeholder room")
    end
    if record.reward == nil then return record end
    local reward, rewardError = p.exact(
        record.reward, { "rewardType", "storeKey" }, { "source", "gods" }, label .. ".reward"
    )
    if not reward then return nil, rewardError end
    for _, key in ipairs({ "rewardType", "storeKey" }) do
        if not p.str(reward[key], label .. ".reward." .. key) then
            return p.fail(label .. ".reward has invalid " .. key)
        end
    end
    local _, godsError = rewards.gods(reward, label .. ".reward")
    if godsError then return nil, godsError end
    return record
end

local WELL_SLOTS = { healing = true, secondLeft = true, secondRight = true }

-- One Well roll's offers, each at a distinct slot; with the slots bought
-- before it, which the game blanks, they are the three slots.
local function wellOffers(value, rollKey, label, boughtSlots)
    local offers, offersError = p.arr(value, label, 3)
    if not offers then return nil, offersError end
    local seen = {}
    for index, slot in ipairs(boughtSlots or {}) do
        if not p.one(slot, WELL_SLOTS, label .. ".boughtSlots[" .. index .. "]") or seen[slot] then
            return p.fail(label .. " has invalid bought slot")
        end
        seen[slot] = true
    end
    if #offers + #(boughtSlots or {}) ~= 3 then
        return p.fail(label .. " must stock the healing, secondLeft and secondRight slots")
    end
    for index, valueRow in ipairs(offers) do
        local rowLabel = label .. "[" .. index .. "]"
        local row, rowError = p.exact(valueRow, { "generationKey", "offerKey" }, { "twistResultKey" }, rowLabel)
        if not row then return nil, rowError end
        local _, slot = p.wellGenerationKey(row.generationKey, rowLabel .. ".generationKey", rollKey)
        if slot == nil
            or seen[slot]
            or not p.str(row.offerKey, rowLabel .. ".offerKey")
            or (row.twistResultKey ~= nil and not p.str(row.twistResultKey, rowLabel .. ".twistResultKey")) then
            return p.fail(rowLabel .. " has invalid Well offer")
        end
        seen[slot] = true
    end
    return offers
end

-- A Well's or Pool's rerolls in action order, each named by a distinct reroll id.
local function featureRerolls(value, label, decodeRoll)
    local rows, rowsError = p.arr(value, label)
    if not rows then return nil, rowsError end
    if #rows == 0 then return p.fail(label .. " must not be empty") end
    local seen = {}
    for index, row in ipairs(rows) do
        local rowLabel = label .. "[" .. index .. "]"
        local record, recordError = p.obj(row, rowLabel)
        if not record then return nil, recordError end
        if not p.rollKey(record.rollKey, rowLabel .. ".rollKey") or seen[record.rollKey] then
            return p.fail(rowLabel .. " has invalid or duplicate roll key")
        end
        seen[record.rollKey] = true
        local _, rollError = decodeRoll(record, rowLabel)
        if rollError then return nil, rollError end
    end
    return rows
end

-- An object's ChallengeSwitchBase anchor: stored, drawn or the Well's pin.
local function anchorId(record, label)
    if record.anchorId == nil then return p.fail(label .. ".anchorId is required") end
    if not p.int(record.anchorId, label .. ".anchorId", 1) then
        return p.fail(label .. " has invalid anchor")
    end
    return true
end

local LAYOUT_FIELDS = { flipped = true, entry = true }

-- An entered room's flip and, unless it has no entry points, its entry;
-- `derived` names those its arrival door decides, which are checked, not steered.
local function roomLayout(value, label)
    local record, errorMessage = p.exact(value, { "flipped" }, { "entry", "derived" }, label)
    if not record then return nil, errorMessage end
    if not p.bool(record.flipped, label .. ".flipped") then
        return p.fail(label .. " has invalid flip")
    end
    if record.entry ~= nil then
        local entry, entryError = p.exact(record.entry, { "startPointId", "endPointId" }, {}, label .. ".entry")
        if not entry then return nil, entryError end
        if not p.int(entry.startPointId, label .. ".entry.startPointId", 1)
            or not p.int(entry.endPointId, label .. ".entry.endPointId", 1) then
            return p.fail(label .. " has invalid entry")
        end
    end
    if record.derived ~= nil then
        local derived, derivedError = p.arr(record.derived, label .. ".derived", 2)
        if not derived then return nil, derivedError end
        if #derived == 0 then return p.fail(label .. ".derived must not be empty") end
        local seen = {}
        for index, field in ipairs(derived) do
            if not p.one(field, LAYOUT_FIELDS, label .. ".derived[" .. index .. "]") or seen[field] then
                return p.fail(label .. " has invalid derived value")
            end
            seen[field] = true
        end
        if seen.entry and record.entry == nil then
            return p.fail(label .. ".derived names an entry it does not publish")
        end
    end
    return record
end

-- A present Well: its initial roll's three slots, then its rerolls'.
local function stygianWell(value, label)
    local record, errorMessage = p.exact(value, { "offers", "anchorId" }, { "rerolls" }, label)
    if not record then return nil, errorMessage end
    local _, anchorError = anchorId(record, label)
    if anchorError then return nil, anchorError end
    local _, offersError = wellOffers(record.offers, "initial", label .. ".offers")
    if offersError then return nil, offersError end
    if record.rerolls ~= nil then
        local _, rerollsError = featureRerolls(record.rerolls, label .. ".rerolls", function(row, rowLabel)
            local roll, rollError = p.exact(row, { "rollKey", "offers" }, { "boughtSlots" }, rowLabel)
            if not roll then return nil, rollError end
            if roll.boughtSlots ~= nil then
                local bought, boughtError = p.arr(roll.boughtSlots, rowLabel .. ".boughtSlots", 3)
                if not bought then return nil, boughtError end
                if #bought == 0 then return p.fail(rowLabel .. ".boughtSlots must not be empty") end
            end
            return wellOffers(roll.offers, roll.rollKey, rowLabel .. ".offers", roll.boughtSlots)
        end)
        if rerollsError then return nil, rerollsError end
    end
    return record
end

local function shrinePurchase(value, label)
    local row, errorMessage = p.exact(value, { "rushed" }, {}, label)
    if not row then return nil, errorMessage end
    if not p.bool(row.rushed, label .. ".rushed") then
        return p.fail(label .. " has invalid purchase disposition")
    end
    return row
end

-- `anchorId` "none": the store rolls without its object, so nothing is bought or delivered from it.
local function hermesShrine(value, label)
    local record, errorMessage = p.exact(value, { "offers" }, { "anchorId" }, label)
    if not record then return nil, errorMessage end
    local objectless = record.anchorId == "none"
    if not objectless then
        local _, anchorError = anchorId(record, label)
        if anchorError then return nil, anchorError end
    end
    local offers, offersError = p.arr(record.offers, label .. ".offers")
    if not offers then return nil, offersError end
    if #offers ~= 3 then return p.fail(label .. " must publish three offers") end
    local seen = {}
    for index, valueRow in ipairs(offers) do
        local row, rowError = p.exact(
            valueRow,
            { "generationKey", "optionKey", "rewardType", "slotIndex", "roomDelay" },
            { "purchase", "deliverySourceKey" },
            label .. ".offers[" .. index .. "]"
        )
        if not row then return nil, rowError end
        if not p.one(row.generationKey, shrineGenerationKeys, label .. ".generationKey")
            or seen[row.generationKey]
            or row.generationKey ~= ({
                [1] = "initial:first", [2] = "initial:secondLeft", [3] = "initial:secondRight",
            })[index]
            or row.slotIndex ~= index
            or not p.int(row.slotIndex, label .. ".slotIndex", 1)
            or row.slotIndex > 3
            or not p.str(row.optionKey, label .. ".optionKey")
            or not p.str(row.rewardType, label .. ".rewardType")
            or not p.shrineRoomDelay(row.roomDelay, label .. ".roomDelay") then
            return p.fail(label .. " has invalid Shrine offer")
        end
        if row.deliverySourceKey ~= nil
            and not p.str(row.deliverySourceKey, label .. ".deliverySourceKey", p.MAX_OWNER_STRING) then
            return p.fail(label .. " has invalid Shrine delivery source")
        end
        if (row.purchase == nil) ~= (row.deliverySourceKey == nil) then
            return p.fail(label .. " purchase and delivery source must be paired")
        end
        if objectless and row.purchase ~= nil then
            return p.fail(label .. " without its object has no purchase")
        end
        if row.purchase ~= nil then
            local _, purchaseError = shrinePurchase(row.purchase, label .. ".offers[" .. index .. "].purchase")
            if purchaseError then return nil, purchaseError end
        end
        seen[row.generationKey] = true
    end
    return record
end

local function rewardWheels(value, label)
    local rows, rowsError = p.arr(value, label)
    if not rows then return nil, rowsError end
    local seenWheels, seenPhases = {}, {}
    for index, valueRow in ipairs(rows) do
        local rowLabel = label .. "[" .. index .. "]"
        local row, rowError = p.exact(
            valueRow,
            { "wheelKey", "phaseKey", "phaseOwner", "offerCount", "storeKey", "offers", "pickedOfferKey" },
            {},
            rowLabel
        )
        if not row then return nil, rowError end
        if not p.str(row.wheelKey, rowLabel .. ".wheelKey") or seenWheels[row.wheelKey]
            or not p.str(row.phaseKey, rowLabel .. ".phaseKey") or seenPhases[row.phaseKey]
            or not p.str(row.phaseOwner, rowLabel .. ".phaseOwner", p.MAX_OWNER_STRING)
            or not p.int(row.offerCount, rowLabel .. ".offerCount", 1)
            or row.offerCount > 2
            or not p.one(row.storeKey, { RunProgress = true, MetaProgress = true }, rowLabel .. ".storeKey")
            or not p.str(row.pickedOfferKey, rowLabel .. ".pickedOfferKey") then
            return p.fail(rowLabel .. " has invalid wheel identity")
        end
        seenWheels[row.wheelKey], seenPhases[row.phaseKey] = true, true
        local offers, offersError = p.arr(row.offers, rowLabel .. ".offers", 2)
        if not offers then return nil, offersError end
        if #offers ~= row.offerCount then return p.fail(rowLabel .. ".offerCount must match its offers") end
        local seenOffers, pickedCount = {}, 0
        for offerIndex, offerValue in ipairs(offers) do
            local offerLabel = rowLabel .. ".offers[" .. offerIndex .. "]"
            local offer, offerError = p.exact(offerValue, { "offerKey", "reward" }, {}, offerLabel)
            if not offer then return nil, offerError end
            if not p.str(offer.offerKey, offerLabel .. ".offerKey") or seenOffers[offer.offerKey] then
                return p.fail(offerLabel .. " has invalid offer identity")
            end
            seenOffers[offer.offerKey] = true
            if offer.offerKey == row.pickedOfferKey then pickedCount = pickedCount + 1 end
            local _, rewardError = rewards.reward(offer.reward, offerLabel .. ".reward")
            if rewardError then return nil, rewardError end
        end
        if pickedCount ~= 1 then return p.fail(rowLabel .. ".pickedOfferKey must identify one offer") end
    end
    return rows
end

local POOL_SLOTS = { left = true, middle = true, right = true }

-- One Pool list, slot by slot.
local function poolTraits(value, label)
    local traits, traitsError = p.arr(value, label, 3)
    if not traits then return nil, traitsError end
    local seen = {}
    for index, valueRow in ipairs(traits) do
        local rowLabel = label .. "[" .. index .. "]"
        local trait, traitError = p.exact(valueRow, { "slotKey", "traitKey" }, {}, rowLabel)
        if not trait then return nil, traitError end
        if not p.one(trait.slotKey, POOL_SLOTS, rowLabel .. ".slotKey") or seen[trait.slotKey]
            or not p.str(trait.traitKey, rowLabel .. ".traitKey") then
            return p.fail(rowLabel .. " has invalid trait row")
        end
        seen[trait.slotKey] = true
    end
    return traits
end

local function poolRoll(row, label)
    local roll, rollError = p.exact(row, { "rollKey", "traits" }, {}, label)
    if not roll then return nil, rollError end
    return poolTraits(roll.traits, label .. ".traits")
end

-- A present Pool: its entry list, the list it regenerates at opening, then its rerolls'.
local function purgingPool(value, label)
    local record, errorMessage = p.exact(value, { "traits" }, { "refreshTraits", "rerolls", "anchorId" }, label)
    if not record then return nil, errorMessage end
    local _, anchorError = anchorId(record, label)
    if anchorError then return nil, anchorError end
    local _, traitsError = poolTraits(record.traits, label .. ".traits")
    if traitsError then return nil, traitsError end
    if record.refreshTraits ~= nil then
        local _, refreshError = poolTraits(record.refreshTraits, label .. ".refreshTraits")
        if refreshError then return nil, refreshError end
    end
    if record.rerolls ~= nil then
        local _, rerollsError = featureRerolls(record.rerolls, label .. ".rerolls", poolRoll)
        if rerollsError then return nil, rerollsError end
    end
    return record
end

local function additional(value, label)
    local rows, errorMessage = p.arr(value, label)
    if not rows then return nil, errorMessage end
    for index, valueRow in ipairs(rows) do
        local row, rowError = p.exact(
            valueRow,
            { "kind", "owner", "room" },
            { "ixionOrigin", "spawnPointIndex" },
            label .. "[" .. index .. "]"
        )
        if not row then return nil, rowError end
        if row.kind == "chaos" and row.spawnPointIndex == nil then
            return p.fail(label .. "[" .. index .. "].spawnPointIndex is required for a Chaos gate")
        end
        if row.spawnPointIndex ~= nil and (row.kind ~= "chaos"
            or not p.int(row.spawnPointIndex, label .. ".spawnPointIndex", 1)) then
            return p.fail(label .. " has invalid Chaos spawn point index")
        end
        if not p.one(row.kind, { chaos = true, zagreusContract = true }, label .. ".kind")
            or not p.str(row.owner, label .. ".owner", p.MAX_OWNER_STRING)
            or not p.roomRef(row.room, label .. ".room") then
            return p.fail(label .. " has invalid additional exit")
        end
        if row.ixionOrigin ~= nil then
            local origin, originError = p.exact(
                row.ixionOrigin,
                { "sourceBiomeKey", "sourceOccurrenceId", "generationKey" },
                {},
                label .. ".ixionOrigin"
            )
            if not origin then return nil, originError end
            if not p.str(origin.sourceBiomeKey, label .. ".ixionOrigin.sourceBiomeKey")
                or not p.str(origin.sourceOccurrenceId, label .. ".ixionOrigin.sourceOccurrenceId", 256)
                or not p.str(origin.generationKey, label .. ".ixionOrigin.generationKey") then
                return p.fail(label .. " has invalid Ixion origin")
            end
        end
    end
    return rows
end

-- Each active Fields slot's chosen or default point.
local function fields(value, label)
    local record, errorMessage = p.exact(
        value,
        { "cagePoints", "optionalRewards" },
        { "nemesisPointId" },
        label
    )
    if not record then return nil, errorMessage end
    local cages, cagesError = p.arr(record.cagePoints, label .. ".cagePoints")
    if not cages then return nil, cagesError end
    if #cages > 3 then
        return p.fail(label .. ".cagePoints must name at most three cages")
    end
    local seenCages = {}
    local pointIds = {}
    for index, valueRow in ipairs(cages) do
        local row, rowError = p.exact(
            valueRow,
            { "slotKey", "pointId" },
            {},
            label .. ".cagePoints[" .. index .. "]"
        )
        if not row then return nil, rowError end
        if not p.str(row.slotKey, label .. ".cagePoints[" .. index .. "].slotKey")
            or seenCages[row.slotKey]
            or not p.int(row.pointId, label .. ".cagePoints[" .. index .. "].pointId", 1)
            or pointIds[row.pointId] then
            return p.fail(label .. " has invalid cage point")
        end
        seenCages[row.slotKey] = true
        pointIds[row.pointId] = true
    end
    local optionals, optionalsError = p.arr(record.optionalRewards, label .. ".optionalRewards")
    if not optionals then return nil, optionalsError end
    local seenOptionals = {}
    for index, valueRow in ipairs(optionals) do
        local row, rowError = p.exact(
            valueRow,
            { "slotKey", "pointId", "reward" },
            {},
            label .. ".optionalRewards[" .. index .. "]"
        )
        if not row then return nil, rowError end
        if not p.str(row.slotKey, label .. ".optionalRewards[" .. index .. "].slotKey")
            or seenOptionals[row.slotKey]
            or not p.int(row.pointId, label .. ".optionalRewards[" .. index .. "].pointId", 1)
            or pointIds[row.pointId] then
            return p.fail(label .. " has invalid optional point")
        end
        local _, rewardError = rewards.reward(row.reward, label .. ".optionalRewards[" .. index .. "].reward")
        if rewardError then return nil, rewardError end
        seenOptionals[row.slotKey] = true
        pointIds[row.pointId] = true
    end
    if record.nemesisPointId ~= nil
        and (not p.int(record.nemesisPointId, label .. ".nemesisPointId", 1)
            or pointIds[record.nemesisPointId]) then
        return p.fail(label .. " has invalid Nemesis point")
    end
    return record
end

-- Expected modeled trait inventory at one ordered Hub departure.
-- Board rerolls pressed across Hub stays, in order; each names its slot.
local function hubRerolls(value, slotKeys, label)
    local rows, errorMessage = p.arr(value, label)
    if not rows then return nil, errorMessage end
    if #rows == 0 then return p.fail(label .. " must be absent when empty") end
    local owners = {}
    for index, valueRow in ipairs(rows) do
        local rowLabel = label .. "[" .. index .. "]"
        local row, rowError = p.exact(valueRow, { "owner", "slotKey", "reward" }, {}, rowLabel)
        if not row then return nil, rowError end
        if not p.str(row.owner, rowLabel .. ".owner", p.MAX_OWNER_STRING) or owners[row.owner] then
            return p.fail(label .. " has invalid or duplicate reroll owner")
        end
        owners[row.owner] = true
        if not p.str(row.slotKey, rowLabel .. ".slotKey") or not slotKeys[row.slotKey] then
            return p.fail(rowLabel .. ".slotKey must name a Hub slot")
        end
        local _, rewardError = rewards.reward(row.reward, rowLabel .. ".reward")
        if rewardError then return nil, rewardError end
    end
    return rows
end

local function hubDepartureConformance(value, label)
    local record, errorMessage = p.exact(value, { "precedingVisitCount", "facts", "traits" }, { "beforeRoomExit" }, label)
    if not record then return nil, errorMessage end
    local _, countError = p.int(record.precedingVisitCount, label .. ".precedingVisitCount", 0)
    if countError then return nil, countError end
    local facts, factsError = p.arr(record.facts, label .. ".facts")
    if not facts then return nil, factsError end
    for index, factValue in ipairs(facts) do
        local fact, factError = p.exact(factValue, { "kind" }, {}, label .. ".facts[" .. index .. "]")
        if not fact then return nil, factError end
        if fact.kind ~= "traitInventory" then return p.fail(label .. ".facts[" .. index .. "].kind is unsupported") end
    end
    if #facts ~= 1 then return p.fail(label .. ".facts must name the trait inventory once") end
    local traits, traitsError = p.exact(record.traits, { "equipped" }, {}, label .. ".traits")
    if not traits then return nil, traitsError end
    local equipped, equippedError = diagnostics.equippedTraits(traits.equipped, label .. ".traits.equipped")
    if not equipped then return nil, equippedError end
    local seen = {}
    for _, row in ipairs(equipped) do
        if seen[row.traitKey] then return p.fail(label .. ".traits.equipped has duplicate traits") end
        seen[row.traitKey] = true
    end
    if record.beforeRoomExit ~= nil then
        local _, frameError = diagnostics.completeFrame(record.beforeRoomExit, "beforeRoomExit",
            label .. ".beforeRoomExit")
        if frameError then return nil, frameError end
    end
    return record
end

-- The one Hub-owned fountain use, after its completed preceding room visits.
local function hubFountain(value, requiredVisitCount, label)
    local record, errorMessage = p.exact(
        value, { "kind", "owner", "interactionKey", "precedingVisitCount" },
        { "aromaticPhialTarget" }, label
    )
    if not record then return nil, errorMessage end
    if record.kind ~= "fountainUse" or record.interactionKey ~= "fountain"
        or not p.str(record.owner, label .. ".owner", p.MAX_OWNER_STRING) then
        return p.fail(label .. " has invalid fountain use")
    end
    local _, countError = p.int(record.precedingVisitCount, label .. ".precedingVisitCount", 0)
    if countError then return nil, countError end
    if record.precedingVisitCount > requiredVisitCount then
        return p.fail(label .. ".precedingVisitCount exceeds the required Hub visits")
    end
    if record.aromaticPhialTarget ~= nil
        and not p.str(record.aromaticPhialTarget, label .. ".aromaticPhialTarget") then
        return p.fail(label .. " has invalid Aromatic Phial target")
    end
    return record
end

-- The observed switch: its variant, the encounter native generates at entry, and
-- either that encounter's composition or an Elite switch's pinned elite.
local function challengeSwitch(value, label)
    local record, errorMessage = p.exact(
        value, { "variantKey", "encounterKey" }, { "customization", "elite", "anchorId" }, label
    )
    if not record then return nil, errorMessage end
    local _, anchorError = anchorId(record, label)
    if anchorError then return nil, anchorError end
    if not p.str(record.variantKey, label .. ".variantKey") or not p.str(record.encounterKey, label .. ".encounterKey") then
        return p.fail(label .. " has invalid switch identity")
    end
    if record.customization ~= nil then
        local decisions, decisionsError = customization(record.customization, label .. ".customization")
        if not decisions then return nil, decisionsError end
        for _, decision in ipairs(decisions) do
            if decision.kind ~= "generated" then return p.fail(label .. ".customization must be generated") end
        end
    end
    if record.elite ~= nil then
        if record.customization ~= nil then return p.fail(label .. " cannot both compose and pin an elite") end
        local elite, eliteError = p.exact(record.elite, { "enemy", "attributeKeys" }, {}, label .. ".elite")
        if not elite then return nil, eliteError end
        local enemy, enemyError = p.exact(elite.enemy, { "choiceKey", "nativeId" }, {}, label .. ".elite.enemy")
        if not enemy then return nil, enemyError end
        if not p.str(enemy.choiceKey, label .. ".elite.enemy.choiceKey")
            or not p.str(enemy.nativeId, label .. ".elite.enemy.nativeId") then
            return p.fail(label .. ".elite has invalid enemy")
        end
        local keys, keysError = p.strings(elite.attributeKeys, label .. ".elite.attributeKeys", 8)
        if not keys then return nil, keysError end
        local seen = {}
        for _, key in ipairs(keys) do
            if seen[key] then return p.fail(label .. ".elite.attributeKeys must be distinct") end
            seen[key] = true
        end
    end
    return record
end

-- The doors observed locked, each with the fight its planned press generates.
local function lockedExits(value, label)
    if type(value) ~= "table" or #value == 0 then return p.fail(label .. " must be a non-empty array") end
    local seen = {}
    for index, entry in ipairs(value) do
        local entryLabel = label .. "[" .. index .. "]"
        local door, doorError = p.exact(entry, { "exitKey" }, { "unlock" }, entryLabel)
        if not door then return nil, doorError end
        if not p.str(door.exitKey, entryLabel .. ".exitKey") or seen[door.exitKey] then
            return p.fail(entryLabel .. " has an invalid or repeated exitKey")
        end
        seen[door.exitKey] = true
        if door.unlock ~= nil then
            local unlock, unlockError = p.exact(door.unlock, { "encounterKey" }, { "customization" },
                entryLabel .. ".unlock")
            if not unlock then return nil, unlockError end
            if not p.str(unlock.encounterKey, entryLabel .. ".unlock.encounterKey") then
                return p.fail(entryLabel .. ".unlock has invalid encounter")
            end
            if unlock.customization ~= nil then
                local decisions, decisionsError = customization(unlock.customization,
                    entryLabel .. ".unlock.customization")
                if not decisions then return nil, decisionsError end
                for _, decision in ipairs(decisions) do
                    if decision.kind ~= "generated" then
                        return p.fail(entryLabel .. ".unlock.customization must be generated")
                    end
                end
            end
        end
    end
    return value
end

function overview.decode(value, label)
    local record, errorMessage = p.exact(
        value,
        { "encounterPhases", "requiredObjects" },
        {
            "incomingReward", "takenGod", "requiredReward", "unmodeledEncounterKeys",
            "rewardWheels",
            "shop", "infernalContractPedestal", "phantomExit", "hermesShrine", "stygianWell",
            "purgingPool", "keepsakeRack", "challengeSwitch", "lockedExits",
            "fountain", "layout", "fields", "additional",
            "hub", "localSlots",
        },
        label
    )
    if not record then return nil, errorMessage end
    local phases, phasesError = p.arr(record.encounterPhases, label .. ".encounterPhases")
    if not phases then return nil, phasesError end
    if record.unmodeledEncounterKeys ~= nil then
        local _, keysError = p.strings(record.unmodeledEncounterKeys, label .. ".unmodeledEncounterKeys")
        if keysError then return nil, keysError end
        if #record.unmodeledEncounterKeys == 0 then
            return p.fail(label .. ".unmodeledEncounterKeys must be non-empty when present")
        end
        if #phases > 0 then return p.fail(label .. ".unmodeledEncounterKeys cannot coexist with modeled phases") end
    end
    local _, objectsError = p.strings(record.requiredObjects, label .. ".requiredObjects")
    if objectsError then return nil, objectsError end
    for index, valueRow in ipairs(phases) do
        local phaseLabel = label .. ".encounterPhases[" .. index .. "]"
        local row, rowError = p.exact(
            valueRow,
            { "slotKey", "encounterKey", "kind" },
            { "figLeafSkip", "customization", "excludedEnemies" },
            phaseLabel
        )
        if not row then return nil, rowError end
        if not p.str(row.slotKey, phaseLabel .. ".slotKey")
            or not p.str(row.encounterKey, phaseLabel .. ".encounterKey")
            or not p.str(row.kind, phaseLabel .. ".kind") then
            return p.fail(phaseLabel .. " has invalid encounter phase")
        end
        if row.figLeafSkip ~= nil then
            local _, figLeafError = p.bool(row.figLeafSkip, phaseLabel .. ".figLeafSkip")
            if figLeafError then return nil, figLeafError end
        end
        if row.customization ~= nil then
            local _, customizationError = customization(row.customization, phaseLabel .. ".customization")
            if customizationError then return nil, customizationError end
        end
        if row.excludedEnemies ~= nil then
            local _, excludedError = excludedEnemies(row.excludedEnemies, phaseLabel .. ".excludedEnemies")
            if excludedError then return nil, excludedError end
        end
    end
    if record.incomingReward ~= nil then
        local _, rewardError = rewards.reward(record.incomingReward, label .. ".incomingReward")
        if rewardError then return nil, rewardError end
    end
    -- The taken god is one of the room's own Trial pair.
    if record.takenGod ~= nil then
        local gods = record.incomingReward and record.incomingReward.gods or {}
        if not p.str(record.takenGod, label .. ".takenGod")
            or (gods[1] ~= record.takenGod and gods[2] ~= record.takenGod) then
            return p.fail(label .. ".takenGod must name one of its incoming reward's gods")
        end
    end
    if record.requiredReward ~= nil then
        local _, dropError = overview.requiredRewardDrop(record.requiredReward, label .. ".requiredReward")
        if dropError then return nil, dropError end
    end
    if record.rewardWheels ~= nil then
        local _, wheelsError = rewardWheels(record.rewardWheels, label .. ".rewardWheels")
        if wheelsError then return nil, wheelsError end
    end
    if record.shop ~= nil then
        local _, shopError = shop(record.shop, label .. ".shop")
        if shopError then return nil, shopError end
    end
    if record.infernalContractPedestal ~= nil then
        local _, pedestalError = infernalContractPedestal(
            record.infernalContractPedestal, label .. ".infernalContractPedestal"
        )
        if pedestalError then return nil, pedestalError end
    end
    if record.phantomExit ~= nil then
        local _, phantomError = phantomExit(record.phantomExit, label .. ".phantomExit")
        if phantomError then return nil, phantomError end
    end
    if record.hermesShrine ~= nil then
        local _, shrineError = hermesShrine(record.hermesShrine, label .. ".hermesShrine")
        if shrineError then return nil, shrineError end
    end
    if record.stygianWell ~= nil then
        local _, wellError = stygianWell(record.stygianWell, label .. ".stygianWell")
        if wellError then return nil, wellError end
    end
    if record.purgingPool ~= nil then
        local _, poolError = purgingPool(record.purgingPool, label .. ".purgingPool")
        if poolError then return nil, poolError end
    end
    if record.keepsakeRack ~= nil then
        local rack, rackError = p.exact(
            record.keepsakeRack,
            {},
            { "keepsakeKey" },
            label .. ".keepsakeRack"
        )
        if not rack then return nil, rackError end
        if rack.keepsakeKey ~= nil and not p.str(rack.keepsakeKey, label .. ".keepsakeKey") then
            return p.fail(label .. " has invalid keepsake Rack")
        end
    end
    if record.challengeSwitch ~= nil then
        local _, switchError = challengeSwitch(record.challengeSwitch, label .. ".challengeSwitch")
        if switchError then return nil, switchError end
    end
    if record.lockedExits ~= nil then
        local _, lockError = lockedExits(record.lockedExits, label .. ".lockedExits")
        if lockError then return nil, lockError end
    end
    if record.fountain ~= nil then
        local fountain, fountainError = p.exact(
            record.fountain,
            {},
            { "aromaticPhialTarget" },
            label .. ".fountain"
        )
        if not fountain then return nil, fountainError end
        if fountain.aromaticPhialTarget ~= nil
            and not p.str(fountain.aromaticPhialTarget, label .. ".aromaticPhialTarget") then
            return p.fail(label .. " has invalid fountain")
        end
    end
    if record.additional ~= nil then
        local _, additionalError = additional(record.additional, label .. ".additional")
        if additionalError then return nil, additionalError end
    end
    if record.layout ~= nil then
        local _, layoutError = roomLayout(record.layout, label .. ".layout")
        if layoutError then return nil, layoutError end
    end
    if record.fields ~= nil then
        local _, fieldsError = fields(record.fields, label .. ".fields")
        if fieldsError then return nil, fieldsError end
        local nemesisPhase = false
        for _, phase in ipairs(phases) do
            if phase.encounterKey == "NemesisRandomEvent" then nemesisPhase = true end
        end
        if nemesisPhase and record.fields.nemesisPointId == nil then
            return p.fail(label .. ".fields.nemesisPointId is required for a planned Nemesis")
        end
        if not nemesisPhase and record.fields.nemesisPointId ~= nil then
            return p.fail(label .. ".fields.nemesisPointId requires a NemesisRandomEvent phase")
        end
    end
    if record.hub ~= nil then
        local hub, hubError = p.exact(record.hub,
            { "room", "slots", "requiredVisitCount", "departures", "guide" }, { "finalHandoff", "fountain", "rerolls" },
            label .. ".hub")
        if not hub then return nil, hubError end
        local room = p.exact(hub.room, { "gameName" }, {}, label .. ".hub.room")
        if not room or not p.str(room.gameName, label .. ".hub.room.gameName") then
            return p.fail(label .. ".hub has invalid room")
        end
        local slots, slotsError = p.arr(hub.slots, label .. ".hub.slots")
        if not slots then return nil, slotsError end
        local slotKeys = {}
        for _, slotValue in ipairs(slots) do
            if p.json.isObject(slotValue) and type(slotValue.slotKey) == "string" then
                slotKeys[slotValue.slotKey] = true
            end
        end
        if hub.rerolls ~= nil then
            local _, rerollsError = hubRerolls(hub.rerolls, slotKeys, label .. ".hub.rerolls")
            if rerollsError then return nil, rerollsError end
        end
        -- The Hub publishes no Timeline transaction for a row to join.
        local _, guideError = guide.rows(hub.guide, {}, { hubSlotKeys = slotKeys }, label .. ".hub.guide")
        if guideError then return nil, guideError end
        for index, slotValue in ipairs(slots) do
            local slot, slotError = p.exact(slotValue, { "slotKey", "physicalDoorId", "room", "reward" }, {}, label .. ".hub.slots[" .. index .. "]")
            if not slot then return nil, slotError end
            if not p.str(slot.slotKey, label .. ".hub.slotKey")
                or not p.int(slot.physicalDoorId, label .. ".hub.physicalDoorId", 1)
                or not p.roomRef(slot.room, label .. ".hub.room")
                or not rewards.reward(slot.reward, label .. ".hub.reward") then
                return p.fail(label .. ".hub has invalid slot")
            end
        end
        -- A plan ending inside the stay publishes no handoff, no departure after its
        -- last visit, and the fountain only when used by then.
        local handoff = hub.finalHandoff ~= nil
        if handoff and not p.roomRef(hub.finalHandoff, label .. ".hub.finalHandoff") then
            return p.fail(label .. ".hub has invalid final handoff")
        end
        local required = p.int(hub.requiredVisitCount, label .. ".hub.requiredVisitCount", 1)
        if not required or required > #slots then
            return p.fail(label .. ".hub.requiredVisitCount must be between 1 and the open Hub slots")
        end
        if handoff and hub.fountain == nil then return p.fail(label .. ".hub.fountain is required with a final handoff") end
        if hub.fountain ~= nil then
            local _, fountainError = hubFountain(hub.fountain, required, label .. ".hub.fountain")
            if fountainError then return nil, fountainError end
        end
        local departures, departuresError = p.arr(hub.departures, label .. ".hub.departures")
        if not departures then return nil, departuresError end
        if #departures ~= required + (handoff and 1 or 0) then
            return p.fail(label .. ".hub.departures has invalid length")
        end
        for index, valueRow in ipairs(departures) do
            local departure, departureError = hubDepartureConformance(valueRow, label .. ".hub.departures[" .. index .. "]")
            if not departure then return nil, departureError end
            if departure.precedingVisitCount ~= index - 1 then
                return p.fail(label .. ".hub.departures has invalid precedingVisitCount order")
            end
        end
    end
    if record.localSlots ~= nil then
        local slots, slotsError = p.arr(record.localSlots, label .. ".localSlots")
        if not slots then return nil, slotsError end
        for index, slotValue in ipairs(slots) do
            local slot, slotError = p.exact(slotValue, { "slotKey", "physicalDoorId", "generation" }, { "room", "reward" }, label .. ".localSlots[" .. index .. "]")
            if not slot then return nil, slotError end
            local generated = slot.generation == "generated"
            if not p.str(slot.slotKey, label .. ".localSlots.slotKey") or not p.int(slot.physicalDoorId, label .. ".localSlots.physicalDoorId", 1)
                or (not generated and slot.generation ~= "notGenerated")
                or (generated ~= (slot.room ~= nil)) or (generated ~= (slot.reward ~= nil))
                or (generated and (not p.roomRef(slot.room, label .. ".localSlots.room")
                    or not rewards.reward(slot.reward, label .. ".localSlots.reward"))) then
                return p.fail(label .. ".localSlots has invalid slot")
            end
        end
    end
    return record
end

return overview
