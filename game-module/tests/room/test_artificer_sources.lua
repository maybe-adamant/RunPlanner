-- luacheck: globals TestArtificerSources
-- The Artificer on a Sea Star copy and on a Hermes Shrine delivery, driven
-- through the real pickup and Artificer adapters over the published Timeline.
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local hookComposition = require("tests.harness.hook_composition")
local protocol = require("mods.protocol.decoder")
local room = require("mods.room.session")
local bindings = require("mods.room.timeline.bindings")
local pickups = require("mods.room.timeline.acquisitions.pickups.hooks")
local seaStarDefinition = require("mods.room.timeline.acquisitions.sea_star")
local transformations = require("mods.room.timeline.transformations.hooks")

TestArtificerSources = {}

local SHIP_ROOM = "surface-o-combat07"
local RUN_PROGRESS_EXCLUSIONS = { { RewardType = "Devotion" }, { RewardType = "SpellDrop" } }

local function shipRoom(name)
    local plan = assert(protocol.decode(fixtures.decode(name .. ".execution.json")))
    return assert(plan.occurrencesById[SHIP_ROOM])
end

-- The single published transaction whose one role matches the predicate.
local function transactionWith(occurrence, predicate)
    local found
    for _, published in ipairs(occurrence.timeline.transactions) do
        local transaction = occurrence.transactionsByOwner[published.owner]
        for _, role in ipairs(transaction.roles or {}) do
            if predicate(role, transaction) then
                lu.assertNil(found, "one matching transaction")
                found = transaction
            end
        end
    end
    return assert(found)
end

local function harness(occurrence)
    local rs = room.new(occurrence, assert(bindings.index(occurrence)))
    local diagnostics = {}
    -- Owners the adapters claimed through the unbound ready path, by contact kind.
    local readyClaims = {}
    local adapterRoom = {
        current = function() return rs end,
        bound = function(_, _, native) return room.bound(rs, native) end,
        peek = function(_, handle) return room.peek(rs, handle) end,
        begin = function(_, handle) return room.begin(rs, handle) end,
        complete = function(_, handle) return room.complete(rs, handle) end,
        claimReady = function(_, _, contact, native, compatible)
            local handle, payload = room.claimReady(rs, contact, native, compatible)
            if handle ~= nil then
                readyClaims[#readyClaims + 1] = { kind = contact.kind, owner = payload.transaction.owner }
            end
            return handle, payload
        end,
        sourceRole = function(_, _, handle, gameName) return room.sourceRole(rs, handle, gameName) end,
        resolve = function(_, _, contact) return room.resolve(rs, bindings.resolve, contact, contact.source) end,
        bind = function(_, _, handle, native) return room.bind(rs, handle, native) end,
        releaseCompletedBinding = function(_, _, handle, native)
            return room.releaseCompletedBinding(rs, handle, native)
        end,
    }
    local session = {
        complete = function(_, handle) return room.complete(rs, handle) end,
        diagnostic = function(_, checkpoint, observed)
            diagnostics[#diagnostics + 1] = { checkpoint = checkpoint, observed = observed }
        end,
    }
    local module, _, callbacks = hookComposition.capture()
    local state = { state = "synchronized" }
    local seaStar = seaStarDefinition.create()
    seaStar.attach(module)
    pickups.attach(module, session, function() return state end, function() end, adapterRoom, seaStar)
    local artificer = transformations.attach(module, session, function() return state end, function() end,
        adapterRoom)
    return {
        rs = rs, callbacks = callbacks, artificer = artificer, diagnostics = diagnostics,
        readyClaims = readyClaims,
    }
end

-- Native UseConsumableItem: accepted presentation, the Sea Star roll on a
-- duplicable object, and the same object kept usable when the roll procs.
local function use(h, item)
    return h.callbacks.UseConsumableItem(nil, {}, function(consumable)
        h.callbacks.ConsumableUsedPresentation(nil, {}, function() end, {}, consumable, {})
        local proc = false
        if consumable.CanDuplicate then
            proc = h.callbacks.GetTotalHeroTraitValue(nil, {}, function() return 0 end,
                "DoubleRewardChance", {}) > 0
        end
        if proc then consumable.CanDuplicate = false end
        return proc
    end, item, {}, {})
end

-- Native Gift press on an eligible pickup (GiftLogic.lua): presentation, the
-- RunProgress roll, the replacement spawned on the source, then its destruction.
local function artificer(h, item, rolled)
    lu.assertEquals(h.callbacks.ConvertMetaRewardPresentation(nil, {}, function(value) return value end, item), item)
    local selection = h.artificer.consumeRewardSelection({}, {}, "RunProgress", RUN_PROGRESS_EXCLUSIONS,
        { IgnoreForcedReward = true })
    lu.assertEquals(selection.transaction.reward.rewardType, rolled)
    local replacement = h.callbacks.SpawnRoomReward(nil, {}, function()
        return h.callbacks.CreateConsumableItem(nil, {}, function() return { Name = rolled, ObjectId = 90 } end)
    end, {}, { SpawnRewardOnId = item.ObjectId, IgnoreRoomSpawnOnLootPoint = true })
    h.callbacks.Destroy(nil, {}, function() return true end, { Id = item.ObjectId })
    return replacement
end

local function wheelAndBones(h)
    local wheel = assert(room.resolve(h.rs, bindings.resolve, { kind = "rewardWheel", wheelKey = "wheel1" }))
    lu.assertTrue(room.complete(h.rs, wheel))
    local bones = { Name = "MetaCurrencyBigDrop", ObjectId = 31, CanDuplicate = true }
    local source = assert(room.resolve(h.rs, bindings.resolve,
        { kind = "rewardWheelAcquisition", wheelKey = "wheel1" }))
    lu.assertNotNil(room.bind(h.rs, source, bones))
    -- The published proc keeps the same object; its completed binding is released for the copy.
    lu.assertTrue(use(h, bones))
    lu.assertFalse(bones.CanDuplicate)
    lu.assertNil(room.bound(h.rs, bones))
    return bones
end

local function closeClean(h, occurrence)
    for _, published in ipairs(occurrence.timeline.transactions) do
        lu.assertTrue(room.isCompleted(h.rs, published.owner), published.owner)
    end
    lu.assertEquals(h.diagnostics, {})
    lu.assertTrue(room.close(h.rs, function() return true end))
    lu.assertNil(h.rs.firstMismatch)
    lu.assertNil(h.rs.firstFault)
end

local function replacementOf(occurrence, source)
    local replacement = transactionWith(occurrence, function(role)
        return role.producer ~= nil and role.producer.kind == "artificerReplacement"
            and role.producer.sourceOwner == source.owner
    end)
    -- The replacement is a required room reward the native spawn registers;
    -- it publishes no Sea Star result, as its object cannot be copied.
    lu.assertEquals(replacement.roles[1].disposition, "normal")
    lu.assertNil(replacement.roles[1].seaStarResult)
    return replacement
end

function TestArtificerSources.testSeaStarCopyOfBonesTakesTheArtificerAndItsReplacementIsCollected()
    local occurrence = shipRoom("surface-o-sea-star-copy-artificer")
    local copy = transactionWith(occurrence, function(role)
        return role.producer ~= nil and role.producer.kind == "seaStarDuplicate"
    end)
    lu.assertEquals(copy.roles[1].disposition, "artificer")
    lu.assertEquals(copy.roles[1].gameName, "MetaCurrencyBigDrop")
    local replacement = replacementOf(occurrence, copy)
    lu.assertEquals(replacement.reward.rewardType, "MaxHealthDrop")

    local h = harness(occurrence)
    local bones = wheelAndBones(h)
    -- The released same object is claimed as the ready copy when the Artificer takes it.
    local claimedBefore = #h.readyClaims
    local maxHealth = artificer(h, bones, "MaxHealthDrop")
    lu.assertEquals({ table.unpack(h.readyClaims, claimedBefore + 1) },
        { { kind = "artificer", owner = copy.owner } })
    lu.assertTrue(room.isCompleted(h.rs, copy.owner))
    use(h, maxHealth)
    lu.assertTrue(room.isCompleted(h.rs, replacement.owner))
    -- The Shrine delivery here is an ordinary pickup its own adapter owns.
    local delivery = transactionWith(occurrence, function(_, transaction)
        return transaction.hermesShrineSourceKey ~= nil
    end)
    lu.assertEquals(delivery.roles[1].disposition, "normal")
    lu.assertTrue(room.complete(h.rs, assert(room.resolve(h.rs, bindings.resolve,
        { kind = "hermesShrineDelivery", sourceKey = delivery.hermesShrineSourceKey }))))
    closeClean(h, occurrence)
end

function TestArtificerSources.testDeliveredNectarTakesTheArtificerAndItsReplacementIsCollected()
    local occurrence = shipRoom("surface-o-shrine-delivery-artificer")
    local delivery = transactionWith(occurrence, function(_, transaction)
        return transaction.hermesShrineSourceKey ~= nil
    end)
    lu.assertEquals(delivery.roles[1].disposition, "artificer")
    lu.assertEquals(delivery.roles[1].gameName, "GiftDrop")
    local replacement = replacementOf(occurrence, delivery)
    lu.assertEquals(replacement.reward.rewardType, "MaxHealthDrop")

    local h = harness(occurrence)
    local bones = wheelAndBones(h)
    use(h, bones)
    -- The world shop spawn binds the delivered Nectar to its delivery by source key.
    local nectar = { Name = "GiftDrop", ObjectId = 41, CanDuplicate = false }
    local root = assert(room.resolve(h.rs, bindings.resolve,
        { kind = "hermesShrineDelivery", sourceKey = delivery.hermesShrineSourceKey }))
    local handle = assert(room.resolve(h.rs, bindings.resolve,
        { kind = "materialized", source = root, gameName = "GiftDrop" }, root))
    lu.assertNotNil(room.bind(h.rs, handle, nectar))
    -- The bound Nectar is the Artificer's source; nothing is claimed as ready.
    local claimedBefore = #h.readyClaims
    local maxHealth = artificer(h, nectar, "MaxHealthDrop")
    lu.assertEquals(#h.readyClaims, claimedBefore)
    lu.assertTrue(room.isCompleted(h.rs, delivery.owner))
    use(h, maxHealth)
    lu.assertTrue(room.isCompleted(h.rs, replacement.owner))
    closeClean(h, occurrence)
end
