-- luacheck: globals TestTimePiece
-- A Time Piece goldify completes the destroyed pickup's planned goldify
-- acquisition: the owner bound to it, its Fields cage's own reward, or the
-- first ready unserved goldify owner on its name.
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local hookComposition = require("tests.harness.hook_composition")
local protocol = require("mods.protocol.decoder")
local room = require("mods.room.session")
local bindings = require("mods.room.timeline.bindings")
local progress = require("mods.room.guide_progress")
local timePiece = require("mods.keepsakes.time_piece")
local transformations = require("mods.room.timeline.transformations.hooks")

TestTimePiece = {}

function TestTimePiece:setUp() self.mapState = _G.MapState end
function TestTimePiece:tearDown() _G.MapState = self.mapState end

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

-- A room publishing `transactions` in order, with `dependencies` as { owner, afterOwner } pairs.
local function occurrenceOf(transactions, dependencies, overview)
    local byOwner, published = {}, {}
    for _, transaction in ipairs(transactions) do
        byOwner[transaction.owner] = transaction
        published[#published + 1] = { owner = transaction.owner }
    end
    local edges = {}
    for _, pair in ipairs(dependencies or {}) do edges[#edges + 1] = { owner = pair[1], afterOwner = pair[2] } end
    return {
        id = "room", gameName = "F_Combat01", overview = overview or {}, roomGuide = {},
        timeline = { transactions = published, dependencies = edges, obligations = {} },
        transactionsByOwner = byOwner,
    }
end

local function harness(occurrence, synchronized)
    local rs = room.new(occurrence, assert(bindings.index(occurrence)))
    local current = { occurrence = occurrence }
    local state = { state = synchronized == false and "inactive" or "synchronized" }
    local reports = 0
    local adapterRoom = {
        current = function() return synchronized ~= false and current or nil end,
        bound = function(_, _, native) return room.bound(rs, native) end,
        peek = function(_, handle) return room.peek(rs, handle) end,
        begin = function(_, handle) return room.begin(rs, handle) end,
        complete = function(_, handle) return room.complete(rs, handle) end,
        claimReady = function(_, _, contact, native, compatible) return room.claimReady(rs, contact, native, compatible) end,
        openRoles = function(_, gameName) return room.openRoles(rs, gameName) end,
        sourceRole = function(_, _, handle, gameName) return room.sourceRole(rs, handle, gameName) end,
        resolve = function(_, _, contact) return room.resolve(rs, bindings.resolve, contact, contact.source) end,
        bind = function(_, _, handle, native) return room.bind(rs, handle, native) end,
    }
    local session = {
        complete = function(_, handle) return room.complete(rs, handle) end,
        diagnostic = function() end,
    }
    local module, _, callbacks = hookComposition.capture()
    timePiece.attach(module, session, function() return state end, function() reports = reports + 1 end, adapterRoom)
    local h = { rs = rs, callbacks = callbacks, module = module, session = session, adapterRoom = adapterRoom }
    function h.goldify(native)
        local presented
        callbacks.GoldifyPresentation(nil, {}, function(source) presented = source end, native)
        lu.assertIs(presented, native)
    end
    function h.reports() return reports end
    function h.completed(owner) return room.isCompleted(rs, owner) end
    function h.bind(owner, native)
        local handle = assert(room.resolve(rs, bindings.resolve, { kind = "owner", owner = owner }))
        lu.assertNotNil(room.bind(rs, handle, native))
    end
    return h
end

function TestTimePiece.testABoundPickupCompletesOnlyItsOwnPlannedGoldify()
    local occurrence = occurrenceOf({
        acquisition("collected", "MaxHealthDrop", "normal"),
        acquisition("goldified", "MaxHealthDrop", "goldify"),
    })
    local h = harness(occurrence)
    local planned, other = { Name = "MaxHealthDrop", ObjectId = 1 }, { Name = "MaxHealthDrop", ObjectId = 2 }
    h.bind("goldified", planned)
    h.bind("collected", other)
    -- A pickup planned to be taken stays unserved when the Time Piece destroys it.
    h.goldify(other)
    lu.assertEquals({ h.completed("collected"), h.completed("goldified") }, { false, false })
    h.goldify(planned)
    lu.assertEquals({ h.completed("collected"), h.completed("goldified") }, { false, true })
    lu.assertEquals(h.reports(), 1)
end

function TestTimePiece.testAPoolPickupServesTheFirstReadyGoldifyOwnerInPlanOrder()
    local occurrence = occurrenceOf({
        acquisition("screen", "ZeusUpgrade", "normal"),
        acquisition("later", "MaxHealthDrop", "goldify"),
        acquisition("collected", "MaxHealthDrop", "normal"),
        acquisition("first", "MaxHealthDrop", "goldify"),
    }, { { "later", "screen" } })
    local h = harness(occurrence)
    -- The earlier goldify owner still waits on its screen, so the ready one is served.
    h.goldify({ Name = "MaxHealthDrop", ObjectId = 1 })
    lu.assertEquals({ h.completed("later"), h.completed("first"), h.completed("collected") }, { false, true, false })
    -- With no ready goldify owner left, a goldify serves nothing.
    h.goldify({ Name = "MaxHealthDrop", ObjectId = 2 })
    lu.assertFalse(h.completed("later"))
    lu.assertNil(h.rs.firstMismatch)
    lu.assertTrue(room.complete(h.rs, assert(room.resolve(h.rs, bindings.resolve, { kind = "owner", owner = "screen" }))))
    h.goldify({ Name = "MaxHealthDrop", ObjectId = 3 })
    lu.assertTrue(h.completed("later"))
    lu.assertFalse(h.completed("collected"))
end

local function cageSource(slotKey)
    return '["localReward","Underworld","H","golden-h-combat02","cages","' .. slotKey .. '"]'
end

-- Two same-name cage rewards: cage1 is taken, cage2 is goldified.
local function cageRoom()
    return occurrenceOf({
        acquisition("cage1", "ZeusUpgrade", "normal", cageSource("cage1")),
        acquisition("cage2", "ZeusUpgrade", "goldify", cageSource("cage2")),
    }, nil, { fields = { cagePoints = { { slotKey = "cage1", pointId = 501 }, { slotKey = "cage2", pointId = 502 } },
        optionalRewards = {} } })
end

local function cages(firstRewardId, secondRewardId)
    _G.MapState = { ActiveObstacles = {
        [11] = { Name = "FieldsRewardCage", ObjectId = 11, SpawnPointId = 501, RewardId = firstRewardId },
        [12] = { Name = "FieldsRewardCage", ObjectId = 12, SpawnPointId = 502, RewardId = secondRewardId },
    } }
end

function TestTimePiece.testAFieldsCageRewardIsItsOwnCagesAcquisition()
    local h = harness(cageRoom())
    cages(71, 72)
    -- The first cage's reward is planned to be taken, so its goldify serves nothing,
    -- although the other cage's same-name reward is a ready goldify owner.
    h.goldify({ Name = "ZeusUpgrade", ObjectId = 71 })
    lu.assertEquals({ h.completed("cage1"), h.completed("cage2") }, { false, false })
    h.goldify({ Name = "ZeusUpgrade", ObjectId = 72 })
    lu.assertEquals({ h.completed("cage1"), h.completed("cage2") }, { false, true })
end

function TestTimePiece.testOutsideASynchronizedRoomTheGoldifyStaysNative()
    local h = harness(occurrenceOf({ acquisition("goldified", "MaxHealthDrop", "goldify") }), false)
    h.goldify({ Name = "MaxHealthDrop", ObjectId = 1 })
    lu.assertFalse(h.completed("goldified"))
    lu.assertEquals(h.reports(), 0)
end

-- The fixture's Artificer turns Bones into a Zeus boon the Time Piece then
-- destroys: the Artificer steers the replacement through its produced goldify
-- acquisition, and the goldify completes it and ticks its guide row.
function TestTimePiece.testAnArtificerReplacementGoldifiedCompletesItsGuideRow()
    local plan = assert(protocol.decode(fixtures.decode("underworld-f-time-piece-artificer.execution.json")))
    local occurrence = assert(plan.occurrencesById["golden-f-b1-e1"])
    local h = harness(occurrence)
    local artificer = transformations.attach(h.module, h.session, function() return { state = "synchronized" } end,
        function() end, h.adapterRoom)
    local transform, goldify = occurrence.roomGuide[1], occurrence.roomGuide[2]
    lu.assertEquals({ transform.verb, goldify.verb }, { "transform", "goldify" })
    local isDone = progress.room({
        occurrence = occurrence, route = {}, nativeRoom = {},
        isCompleted = function(owner) return room.isCompleted(h.rs, owner) end,
        shrineProgress = function() return "pending" end,
    })

    local bones = { Name = "MetaCurrencyDrop", ObjectId = 31 }
    h.callbacks.ConvertMetaRewardPresentation(nil, {}, function(value) return value end, bones)
    local selection = artificer.consumeRewardSelection({}, {}, "RunProgress",
        { { RewardType = "Devotion" }, { RewardType = "SpellDrop" } }, { IgnoreForcedReward = true })
    lu.assertEquals(selection.transaction.reward.source, "ZeusUpgrade")
    local boon = h.callbacks.SpawnRoomReward(nil, {}, function()
        return h.callbacks.CreateLoot(nil, {}, function() return { Name = "ZeusUpgrade", ObjectId = 90 } end, {})
    end, {}, { SpawnRewardOnId = bones.ObjectId, IgnoreRoomSpawnOnLootPoint = true })
    h.callbacks.Destroy(nil, {}, function() return true end, { Id = bones.ObjectId })
    lu.assertEquals({ isDone(transform), isDone(goldify) }, { true, false })

    h.goldify(boon)
    lu.assertEquals({ isDone(transform), isDone(goldify) }, { true, true })
    for _, published in ipairs(occurrence.timeline.transactions) do
        lu.assertTrue(room.isCompleted(h.rs, published.owner), published.owner)
    end
    lu.assertNil(h.rs.firstMismatch)
    lu.assertNil(h.rs.firstFault)
end
