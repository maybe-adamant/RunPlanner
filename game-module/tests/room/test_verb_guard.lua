-- luacheck: globals TestVerbGuard
-- The verb guard refuses the inputs a reached pickup's planned verb does not
-- use, only while its option is on, the room is in sync and the planned verb
-- is natively possible; a refused collect records no use.
local lu = require("luaunit")
local hookComposition = require("tests.harness.hook_composition")
local room = require("mods.room.session")
local bindings = require("mods.room.timeline.bindings")
local guard = require("mods.room.timeline.acquisitions.verb_guard")
local timePiece = require("mods.keepsakes.time_piece")

TestVerbGuard = {}

local GLOBALS = { "MapState", "LootObjects", "CurrentRun", "CanReceiveGift", "CanGoldifyReward", "RecordUse" }

function TestVerbGuard:setUp()
    self.saved = {}
    for _, name in ipairs(GLOBALS) do self.saved[name] = _G[name] end
end

function TestVerbGuard:tearDown()
    for _, name in ipairs(GLOBALS) do _G[name] = self.saved[name] end
end

local WINDOW = { kind = "standard", phase = "afterCombat" }

local function acquisition(owner, gameName, disposition, sourceOwner)
    return {
        kind = "acquisition", owner = owner, sourceOwner = sourceOwner or owner,
        reward = { rewardType = gameName, producerLifecycleKey = "RoomReward" },
        producerLifecycleKey = "RoomReward", window = WINDOW,
        roles = { { role = "self", disposition = disposition, lifecyclePoint = "roomRewardPickup",
            kind = "consumable", gameName = gameName } },
    }
end

local function occurrenceOf(transactions, overview)
    local byOwner, published = {}, {}
    for _, transaction in ipairs(transactions) do
        byOwner[transaction.owner] = transaction
        published[#published + 1] = { owner = transaction.owner }
    end
    return {
        id = "room", gameName = "F_Combat01", overview = overview or {}, roomGuide = {},
        timeline = { transactions = published, dependencies = {}, obligations = {} },
        transactionsByOwner = byOwner,
    }
end

-- A consumable the player can take, transform (Artificer) and goldify (Time Piece).
local function consumable(id, name)
    return { ObjectId = id, Name = name, OnUsedFunctionName = "UseConsumableItem",
        MetaConversionEligible = true, GoldConversionEligible = true }
end

local function boon(id, name)
    return { ObjectId = id, Name = name, OnUsedFunctionName = "UseLoot", ManualRecordUse = true,
        GoldConversionEligible = true }
end

-- `options.enabled`, `options.synchronized`, `options.charges` (Artificer and Time Piece uses).
local function harness(occurrence, options)
    options = options or {}
    local rs = room.new(occurrence, assert(bindings.index(occurrence)))
    local current = { occurrence = occurrence }
    local synchronized = options.synchronized ~= false
    local adapterRoom = {
        current = function() return synchronized and current or nil end,
        bound = function(_, _, native) return room.bound(rs, native) end,
        peek = function(_, handle) return room.peek(rs, handle) end,
        openRoles = function(_, gameName) return room.openRoles(rs, gameName) end,
        resolve = function(_, _, contact) return room.resolve(rs, bindings.resolve, contact, contact.source) end,
    }
    local session = { complete = function(_, handle) return room.complete(rs, handle) end }
    local module, _, callbacks = hookComposition.capture()
    local enabled = options.enabled ~= false
    local getState = function() return { state = synchronized and "synchronized" or "inactive" } end
    timePiece.attach(module, session, getState, function() end, adapterRoom)
    guard.attach(module, getState, adapterRoom, function() return enabled end)

    local charges = options.charges or { transform = 1, goldify = 1 }
    local objects = {}
    _G.MapState = { ActiveObstacles = objects }
    _G.LootObjects = {}
    local run = { GameUseRecord = {}, UseRecord = {}, BiomeUseRecord = {}, CurrentRoom = { UseRecord = {} } }
    _G.CurrentRun = run
    -- The native gates (GiftLogic.lua, PowersLogic.lua) behind their wraps.
    _G.CanReceiveGift = function(target)
        return callbacks.CanReceiveGift(nil, {}, function(value)
            return value.MetaConversionEligible == true and charges.transform > 0
        end, target)
    end
    _G.CanGoldifyReward = function(target)
        return callbacks.CanGoldifyReward(nil, {}, function(value)
            return value.GoldConversionEligible == true and charges.goldify > 0
        end, target)
    end
    _G.RecordUse = function(id, name)
        return callbacks.RecordUse(nil, {}, function(_, recorded)
            run.UseRecord[recorded] = (run.UseRecord[recorded] or 0) + 1
            run.BiomeUseRecord[recorded] = (run.BiomeUseRecord[recorded] or 0) + 1
            run.CurrentRoom.UseRecord[recorded] = (run.CurrentRoom.UseRecord[recorded] or 0) + 1
        end, id, name)
    end

    local h = { rs = rs, run = run, collected = {} }
    function h.place(object)
        if object.OnUsedFunctionName == "UseLoot" then _G.LootObjects[object.ObjectId] = object
        else objects[object.ObjectId] = object end
        return object
    end
    function h.bind(owner, object)
        local handle = assert(room.resolve(rs, bindings.resolve, { kind = "owner", owner = owner }))
        lu.assertNotNil(room.bind(rs, handle, object))
    end
    -- Native OnUsed (InteractLogic.lua): record unless manual, then the use function.
    function h.use(object)
        if not object.ManualRecordUse then _G.RecordUse(object.ObjectId, object.Name) end
        local function take(value)
            if value.ManualRecordUse then _G.RecordUse(value.ObjectId, value.Name) end
            h.collected[#h.collected + 1] = value
            return true
        end
        if object.OnUsedFunctionName == "UseLoot" then
            return callbacks.UseLoot(nil, {}, take, object, {}, {})
        end
        return callbacks.UseConsumableItem(nil, {}, take, object, {}, {})
    end
    function h.gift(object) return _G.CanReceiveGift(object) end
    function h.special(object) return _G.CanGoldifyReward(object) end
    -- Native SpecialInteract goldify (GiftLogic.lua): the gate, then the presentation.
    function h.goldify(object)
        if not h.special(object) then return false end
        object.GoldConversionEligible = false
        charges.goldify = charges.goldify - 1
        callbacks.GoldifyPresentation(nil, {}, function() end, object)
        return true
    end
    h.charges = charges
    function h.toggle(value) enabled = value end
    function h.desync() synchronized = false end
    return h
end

function TestVerbGuard.testUseIsRefusedOnAConsumablePlannedToBeConverted()
    for _, case in ipairs({ { "artificer", "transform" }, { "goldify", "goldify" } }) do
        local h = harness(occurrenceOf({ acquisition("planned", "MetaCurrencyDrop", case[1]) }))
        local bones = h.place(consumable(1, "MetaCurrencyDrop"))
        lu.assertFalse(h.use(bones), case[1])
        lu.assertEquals(h.collected, {}, case[1])
        lu.assertEquals(h.run.CurrentRoom.UseRecord, {}, case[1])
        -- The planned conversion stays open; the other conversion is refused.
        lu.assertEquals({ h.gift(bones), h.special(bones) },
            { case[2] == "transform", case[2] == "goldify" }, case[1])
    end
end

function TestVerbGuard.testUseIsRefusedOnABoonPlannedToBeGoldified()
    local h = harness(occurrenceOf({ acquisition("planned", "ZeusUpgrade", "goldify") }))
    local zeus = h.place(boon(1, "ZeusUpgrade"))
    lu.assertFalse(h.use(zeus))
    lu.assertEquals({ #h.collected, h.run.UseRecord.ZeusUpgrade }, { 0, nil })
    lu.assertTrue(h.special(zeus))
end

function TestVerbGuard.testGiftAndSpecialAreRefusedOnAPickupPlannedToBeCollected()
    local h = harness(occurrenceOf({ acquisition("planned", "MetaCurrencyDrop", "normal") }))
    local bones = h.place(consumable(1, "MetaCurrencyDrop"))
    lu.assertEquals({ h.gift(bones), h.special(bones) }, { false, false })
    -- A prompt's shallow copy is the same pickup.
    local copy = {}
    for key, value in pairs(bones) do copy[key] = value end
    lu.assertEquals({ h.gift(copy), h.special(copy) }, { false, false })
    lu.assertTrue(h.use(bones))
    lu.assertEquals(h.run.CurrentRoom.UseRecord, { MetaCurrencyDrop = 1 })
end

function TestVerbGuard.testAConversionThatIsNotPossibleNowNeverBlocks()
    local h = harness(occurrenceOf({ acquisition("planned", "MetaCurrencyDrop", "goldify") }),
        { charges = { transform = 1, goldify = 0 } })
    local bones = h.place(consumable(1, "MetaCurrencyDrop"))
    lu.assertTrue(h.gift(bones))
    lu.assertTrue(h.use(bones))
end

-- Path of Stars records its use run- and biome-wide, which gates later Stars.
function TestVerbGuard.testARefusedCollectThenThePlannedGoldifyRecordsNoUse()
    local h = harness(occurrenceOf({ acquisition("planned", "TalentDrop", "goldify") }))
    local stars = h.place(consumable(1, "TalentDrop"))
    stars.MetaConversionEligible = nil
    lu.assertFalse(h.use(stars))
    lu.assertTrue(h.goldify(stars))
    lu.assertTrue(room.isCompleted(h.rs, "planned"))
    lu.assertNil(h.run.BiomeUseRecord.TalentDrop)
    lu.assertEquals(h.run.CurrentRoom.UseRecord, {})
end

function TestVerbGuard.testABoundPickupUsesItsOwnPlannedVerb()
    local h = harness(occurrenceOf({
        acquisition("collected", "MaxHealthDrop", "normal"),
        acquisition("goldified", "MaxHealthDrop", "goldify"),
    }))
    local taken, destroyed = h.place(consumable(1, "MaxHealthDrop")), h.place(consumable(2, "MaxHealthDrop"))
    h.bind("collected", taken)
    h.bind("goldified", destroyed)
    lu.assertFalse(h.special(taken))
    lu.assertTrue(h.special(destroyed))
    lu.assertFalse(h.use(destroyed))
end

local function cageSource(slotKey)
    return '["localReward","Underworld","H","golden-h-combat02","cages","' .. slotKey .. '"]'
end

function TestVerbGuard.testSameNameFieldsCageRewardsResolveToTheirOwnCages()
    local h = harness(occurrenceOf({
        acquisition("cage1", "MaxHealthDrop", "normal", cageSource("cage1")),
        acquisition("cage2", "MaxHealthDrop", "goldify", cageSource("cage2")),
    }, { fields = { cagePoints = { { slotKey = "cage1", pointId = 501 }, { slotKey = "cage2", pointId = 502 } },
        optionalRewards = {} } }))
    local first, second = h.place(consumable(71, "MaxHealthDrop")), h.place(consumable(72, "MaxHealthDrop"))
    h.place({ Name = "FieldsRewardCage", ObjectId = 11, SpawnPointId = 501, RewardId = 71 })
    h.place({ Name = "FieldsRewardCage", ObjectId = 12, SpawnPointId = 502, RewardId = 72 })
    lu.assertEquals({ h.special(first), h.special(second) }, { false, true })
    lu.assertFalse(h.use(second))
    lu.assertTrue(h.use(first))
end

function TestVerbGuard.testADisagreeingPoolNeverBlocks()
    local h = harness(occurrenceOf({
        acquisition("collected", "MaxHealthDrop", "normal"),
        acquisition("goldified", "MaxHealthDrop", "goldify"),
    }))
    local drop = h.place(consumable(1, "MaxHealthDrop"))
    lu.assertEquals({ h.gift(drop), h.special(drop) }, { true, true })
    lu.assertTrue(h.use(drop))
end

function TestVerbGuard.testTheOptionOffOrARoomOutOfSyncNeverInterferes()
    local occurrence = occurrenceOf({ acquisition("planned", "MetaCurrencyDrop", "goldify") })
    local off = harness(occurrence, { enabled = false })
    local bones = off.place(consumable(1, "MetaCurrencyDrop"))
    lu.assertTrue(off.gift(bones))
    lu.assertTrue(off.use(bones))
    local desynced = harness(occurrenceOf({ acquisition("planned", "MetaCurrencyDrop", "goldify") }))
    desynced.desync()
    bones = desynced.place(consumable(1, "MetaCurrencyDrop"))
    lu.assertTrue(desynced.gift(bones))
    lu.assertTrue(desynced.use(bones))
    -- A pickup no owner plans is left alone.
    local unplanned = harness(occurrenceOf({}))
    bones = unplanned.place(consumable(1, "MetaCurrencyDrop"))
    lu.assertEquals({ unplanned.gift(bones), unplanned.special(bones), unplanned.use(bones) }, { true, true, true })
end
