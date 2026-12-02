-- luacheck: globals TestTimelineBindings
local lu = require("luaunit")
local bindings = require("mods.room.timeline.bindings")
local timelineSession = require("mods.room.timeline.session")

TestTimelineBindings = {}

function TestTimelineBindings.testNativePickupsRespectTheCompleteDependencyChainWithoutWindows()
    local transactions, byOwner = {}, {}
    for _, owner in ipairs({ "one", "two", "three" }) do
        local row = { owner = owner, kind = "acquisition",
            window = { kind = "encounterEnd", phaseKey = owner } }
        transactions[#transactions + 1], byOwner[owner] = row, row
    end
    local session = timelineSession.new({ transactionsByOwner = byOwner,
        timeline = { transactions = transactions, obligations = {}, dependencies = {
            { owner = "two", afterOwner = "one" }, { owner = "three", afterOwner = "two" },
        } } })
    local function claim(owner, probe)
        return timelineSession.claimReady(session, { owner = owner, probe = probe }, {}, function(row, contact)
            return row.owner == contact.owner
        end)
    end
    lu.assertNil(claim("three", true))
    lu.assertNil(claim("two", true))
    lu.assertTrue(timelineSession.complete(session, assert(claim("one"))))
    lu.assertNil(claim("three", true))
    local second = assert(claim("two"))
    lu.assertNil(claim("three", true))
    lu.assertTrue(timelineSession.complete(session, second))
    lu.assertNotNil(claim("three"))
    lu.assertNil(session.firstMismatch)
end

local function fencedSession(order)
    local byOwner, transactions = {}, {}
    for _, owner in ipairs(order) do
        local row = { owner = owner, kind = "acquisition", window = { kind = "standard", phase = "afterCombat" } }
        transactions[#transactions + 1], byOwner[owner] = row, row
    end
    return timelineSession.new({ transactionsByOwner = byOwner, timeline = { transactions = transactions,
        obligations = {}, dependencies = { { owner = "fenced", afterOwner = "fountain" } } } })
end

local function claimFenced(session, native, probe, owners)
    return timelineSession.claimReady(session, { probe = probe }, native, function(row)
        return (owners or { fenced = true })[row.owner] or nil
    end)
end

function TestTimelineBindings.testBlockedClaimIsTheSamePrerequisiteMismatchAsAnExactBegin()
    local claimed = fencedSession({ "fountain", "fenced" })
    local handle, payload, errorValue = claimFenced(claimed, {})
    lu.assertNil(handle)
    lu.assertNil(payload)
    local exact = fencedSession({ "fountain", "fenced" })
    lu.assertNil(timelineSession.begin(exact,
        assert(timelineSession.resolve(exact, function(index) return index.owner.fenced end, {}))))
    lu.assertEquals(claimed.firstMismatch, {
        checkpoint = "transaction-prerequisite", expected = "fountain", observed = "fenced",
    })
    lu.assertEquals(errorValue, claimed.firstMismatch)
    lu.assertEquals(exact.firstMismatch, claimed.firstMismatch)
end

function TestTimelineBindings.testReadyCompatibleClaimWinsOverAnEarlierBlockedOwner()
    local session = fencedSession({ "fountain", "fenced", "ready" })
    local handle, payload = claimFenced(session, {}, nil, { fenced = true, ready = true })
    lu.assertNotNil(handle)
    lu.assertEquals(payload.transaction.owner, "ready")
    lu.assertNil(session.firstMismatch)
end

function TestTimelineBindings.testProbeAndAlreadyBoundCarriersNeverRaiseForABlockedOwner()
    local session = fencedSession({ "fountain", "fenced" })
    lu.assertNil(claimFenced(session, {}, true))
    local native = {}
    lu.assertNotNil(timelineSession.bind(session,
        assert(timelineSession.resolve(session, function(index) return index.owner.fountain end, {})), native))
    lu.assertNil(claimFenced(session, native))
    lu.assertNil(session.firstMismatch)
end

function TestTimelineBindings.testNestedMysteryOfferCannotBeClaimedButExactBindingStillSteers()
    local ordinary = require("mods.room.timeline.acquisitions.traits.ordinary")
    local hidden = { role = "hiddenSource", lifecyclePoint = "afterUnwrap", gameName = "ApolloUpgrade",
        disposition = "normal", traitOffer = { kind = "traits", options = {} } }
    local transaction = { owner = "box", sourceOwner = "box-source", kind = "acquisition",
        window = { kind = "standard", phase = "afterCombat" },
        roles = { { role = "box", gameName = "BlindBoxLoot" }, hidden } }
    local session = timelineSession.new({ transactionsByOwner = { box = transaction },
        timeline = { transactions = { transaction }, dependencies = {}, obligations = {} } })
    local native = { Name = "ApolloUpgrade" }
    lu.assertNil(timelineSession.claimReady(session, { gameName = native.Name }, native, ordinary.normalRole))
    local handle = assert(timelineSession.resolve(session, function(index) return index.owner.box end, {}))
    lu.assertNotNil(timelineSession.bind(session, handle, native))
    local payload = timelineSession.begin(session, handle)
    lu.assertIs(payload.detail, hidden)
    lu.assertNotNil(ordinary.offer(payload))
end

function TestTimelineBindings.testBoundShopOfferIsNotReassignedToMatchingFreeLoot()
    local ordinary = require("mods.room.timeline.acquisitions.traits.ordinary")
    local function transaction(owner)
        return { owner = owner, kind = "acquisition",
            window = { kind = "standard", phase = "afterCombat" }, roles = {
            { role = "self", gameName = "ApolloUpgrade", disposition = "normal",
                traitOffer = { kind = "traits", options = {} } },
        } }
    end
    local shop, free = transaction("shop"), transaction("free")
    local session = timelineSession.new({ transactionsByOwner = { shop = shop, free = free },
        timeline = { transactions = { shop, free }, dependencies = {}, obligations = {} } })
    local shopHandle = assert(timelineSession.resolve(session, function(index) return index.owner.shop end, {}))
    local shopNative = { Name = "ApolloUpgrade", __runPlannerWorldShop = true }
    lu.assertNotNil(timelineSession.bind(session, shopHandle, shopNative))
    local freeNative = { Name = "ApolloUpgrade" }
    local freeHandle, payload = timelineSession.claimReady(session,
        { gameName = freeNative.Name }, freeNative, ordinary.normalRole)
    lu.assertNotNil(freeHandle)
    lu.assertEquals(payload.transaction.owner, "free")
    lu.assertIs(timelineSession.bound(session, shopNative), shopHandle)
    lu.assertEquals(timelineSession.begin(session, shopHandle).transaction.owner, "shop")
end

local function resolved(index, contact)
    return assert(bindings.resolve(index, contact))
end

local function occurrence()
    return {
        overview = { shop = { offers = {} }, stygianWell = { offers = {} } },
        transactionsByOwner = {
            owner = {
                owner = "owner", kind = "acquisition", offerKey = "offer",
                window = { kind = "standard", phase = "beforeCombat" },
            },
        },
    }
end

function TestTimelineBindings.testIndexesRejectAmbiguousPublishedKeys()
    local item = occurrence()
    item.transactionsByOwner.other = {
        owner = "other", kind = "acquisition", offerKey = "offer",
        window = { kind = "standard", phase = "beforeCombat" },
    }
    local index, errorValue = bindings.index(item)
    lu.assertNil(index)
    lu.assertEquals(errorValue.checkpoint, "timeline-binding")
end

function TestTimelineBindings.testWheelWindowDoesNotOwnArtificerReplacement()
    local owner = '["rewardWheelOffer","Surface","O","room","wheel1","offer1"]'
    local original = {
        owner = owner, sourceOwner = owner, kind = "acquisition",
        window = { kind = "shipPostCombat", wheelKey = "wheel1" },
        roles = { { role = "self", gameName = "GiftDrop", disposition = "artificer" } },
    }
    local replacement = {
        owner = "replacement", sourceOwner = '["acquisitionEntry","replacement"]', kind = "acquisition",
        window = { kind = "shipPostCombat", wheelKey = "wheel1" },
        roles = { {
            role = "self", gameName = "HermesUpgrade",
            producer = { kind = "artificerReplacement", sourceOwner = owner, sourceRole = "self" },
        } },
    }
    local index = assert(bindings.index({ transactionsByOwner = {
        original = original, replacement = replacement,
    } }))
    local wheel = resolved(index, { kind = "rewardWheelAcquisition", wheelKey = "wheel1" })
    lu.assertIs(wheel.transaction, original)
    lu.assertEquals(bindings.resolve(index, { kind = "materialized", gameName = "GiftDrop" }, wheel).detail,
        original.roles[1])
    local child = assert(bindings.resolve(index, { kind = "produced", role = "self" }, wheel))
    lu.assertIs(child.transaction, replacement)
    lu.assertEquals(child.detail.gameName, "HermesUpgrade")

    -- A window without its original reward must not claim an unrelated pickup.
    index = assert(bindings.index({ transactionsByOwner = { replacement = replacement } }))
    lu.assertNil(bindings.resolve(index, { kind = "rewardWheelAcquisition", wheelKey = "wheel1" }))
end

function TestTimelineBindings.testTrialAcquisitionsShareSourceButBindDistinctNativeGods()
    local chosen = {
        owner = "chosen", sourceOwner = "incoming", kind = "acquisition",
        producerLifecycleKey = "RoomReward", reward = { rewardType = "Devotion" },
        window = { kind = "standard", phase = "beforeCombat" },
        roles = { { role = "chosenSource", gameName = "ZeusUpgrade" } },
    }
    local spurned = {
        owner = "spurned", sourceOwner = "incoming", kind = "acquisition",
        producerLifecycleKey = "RoomReward", reward = { rewardType = "Devotion" },
        window = { kind = "standard", phase = "afterCombat" },
        roles = { { role = "spurnedSource", gameName = "HeraUpgrade" } },
    }
    local item = {
        overview = { incomingReward = chosen.reward },
        transactionsByOwner = { chosen = chosen, spurned = spurned },
    }
    item.overview.incomingReward.producerLifecycleKey = "RoomReward"
    local index = assert(bindings.index(item))
    for _, transaction in ipairs({ chosen, spurned }) do
        lu.assertEquals(resolved(index, { kind = "source", sourceOwner = "incoming",
            gameName = transaction.roles[1].gameName }).transaction, transaction)
    end
    -- Native SpawnRoomReward creates the spurned reward after the trial;
    -- resolve against actual material identity, not the shared source alone.
    local callbacks, bound = {}, nil
    local current = { occurrence = item }
    require("mods.room.timeline.acquisitions.binding").attach({
        hooks = { wrap = function(name, _, callback) callbacks[name] = callback end },
    }, {}, function() return {} end, function() end, {
        current = function() return current end,
        resolve = function(_, _, contact)
            return assert(bindings.resolve(index, contact, contact.source))
        end,
        bind = function(_, _, row, native) bound = { row = row, native = native } end,
    })
    local native = { Name = "HeraUpgrade", GodLoot = true }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return native end, {})
    end, {}, {})
    lu.assertEquals(bound.row.transaction, spurned)
    lu.assertEquals(bound.row.detail.role, "spurnedSource")
    lu.assertIs(bound.native, native)
    lu.assertEquals(resolved(index, { kind = "producer", producerLifecycleKey = "RoomReward",
        rewardType = "Devotion", gameName = "ZeusUpgrade" }).transaction, chosen)
end

function TestTimelineBindings.testExactShopOwnerKeepsItsBlockedOwnerInsteadOfClaimingAReadyPeer()
    local normal = {
        owner = "normal", sourceOwner = "shop:normal", kind = "acquisition",
        window = { kind = "standard", phase = "beforeCombat" },
        roles = { { role = "self", gameName = "RandomLoot" } },
    }
    local boosted = {
        owner = "boosted", sourceOwner = "shop:boosted", kind = "acquisition",
        window = { kind = "standard", phase = "beforeCombat" },
        roles = { { role = "self", gameName = "RandomLoot" } },
    }
    local item = {
        transactionsByOwner = { normal = normal, boosted = boosted },
        timeline = {
            transactions = { normal, boosted },
            dependencies = { { owner = "boosted", afterOwner = "normal" } }, obligations = {},
        },
    }
    local session = timelineSession.new(item, assert(bindings.index(item)))
    lu.assertTrue(timelineSession.open(session, "roomEntered"))
    local handle = assert(timelineSession.resolve(session, bindings.resolve,
        { kind = "owner", owner = "boosted" }))
    lu.assertNil(timelineSession.begin(session, handle))
    lu.assertEquals(session.firstMismatch.checkpoint, "transaction-prerequisite")
    lu.assertEquals(session.firstMismatch.observed, "boosted")
    lu.assertNil(timelineSession.resolve(session, bindings.resolve,
        { kind = "owner", owner = "unplanned" }))

    local unownedSession = timelineSession.new(item, assert(bindings.index(item)))
    lu.assertTrue(timelineSession.open(unownedSession, "roomEntered"))
    local unownedNative = { Name = "RandomLoot", __runPlannerWorldShop = true }
    local claimed = timelineSession.claimReady(unownedSession,
        { kind = "directPickup", gameName = "RandomLoot" },
        unownedNative, function(transaction)
            return transaction.roles[1]
        end)
    lu.assertNil(claimed)
    lu.assertNil(unownedSession.firstMismatch)
    lu.assertNil(timelineSession.bound(unownedSession, unownedNative))
    local peerHandle, peerPayload = timelineSession.claimReady(unownedSession,
        { kind = "directPickup", gameName = "RandomLoot" }, { Name = "RandomLoot" }, function(transaction)
            return transaction.roles[1]
        end)
    lu.assertNotNil(peerHandle)
    lu.assertEquals(peerPayload.transaction.owner, "normal")
end


function TestTimelineBindings.testShrineDeliveriesUseExactSourceKeysWhenGenerationsRepeat()
    local item = occurrence()
    item.transactionsByOwner = {
        first = {
            owner = "first", kind = "acquisition", hermesShrineSourceKey = "source-one:initial:first",
            sourceOwner = "host-one", window = { kind = "standard", phase = "afterCombat" },
        },
        second = {
            owner = "second", kind = "acquisition", hermesShrineSourceKey = "source-two:initial:first",
            sourceOwner = "host-two", window = { kind = "standard", phase = "afterCombat" },
        },
    }
    local index = assert(bindings.index(item))
    lu.assertEquals(
        bindings.resolve(index, {
            kind = "hermesShrineDelivery", sourceKey = "source-one:initial:first",
        }).transaction.owner,
        "first"
    )
    lu.assertEquals(
        bindings.resolve(index, {
            kind = "hermesShrineDelivery", sourceKey = "source-two:initial:first",
        }).transaction.owner,
        "second"
    )
end

function TestTimelineBindings.testKeepsakeReplayUsesItsOwnCarrierNamespace()
    local item = occurrence()
    item.transactionsByOwner = {
        rack = {
            owner = "rack", kind = "keepsakeChange", keepsakeKey = "hammer",
            window = { kind = "standard", phase = "afterCombat" },
        },
        replay = {
            owner = "replay", kind = "keepsakeReplay", keepsakeKey = "hammer",
            window = { kind = "standard", phase = "beforeCombat" },
            equipResults = { experimentalHammer = { kind = "exhausted" } },
        },
    }
    local index = assert(bindings.index(item))
    lu.assertEquals(bindings.resolve(index, { kind = "keepsake", keepsakeKey = "hammer" }).transaction.owner,
        "rack")
    lu.assertEquals(bindings.resolve(index, { kind = "keepsakeReplay", keepsakeKey = "hammer" }).transaction.owner,
        "replay")
end

function TestTimelineBindings.testMaterializationBindsTheExactPublishedRole()
    local item = occurrence()
    item.transactionsByOwner.owner.roles = {
        { role = "loot", lifecyclePoint = "pickup", kind = "loot", gameName = "ApolloUpgrade" },
        { role = "resource", lifecyclePoint = "pickup", kind = "resource", gameName = "MetaCurrencyDrop" },
    }
    local index = assert(bindings.index(item))
    local producer = resolved(index, { kind = "offer", offerKey = "offer" })
    local loot = assert(bindings.resolve(index,
        { kind = "materialized", gameName = "ApolloUpgrade" }, producer))
    local consumable = assert(bindings.resolve(index,
        { kind = "materialized", gameName = "MetaCurrencyDrop" }, producer))
    lu.assertEquals(loot.detail.role, "loot")
    lu.assertEquals(consumable.detail.role, "resource")
    lu.assertNil(bindings.resolve(index, { kind = "materialized", gameName = "UnknownDrop" }, producer))
end

function TestTimelineBindings.testProducedAcquisitionUsesItsPublishedSourceOwnerNotTimelineOwner()
    local item = occurrence()
    item.transactionsByOwner.owner.sourceOwner = "incoming-reward"
    item.transactionsByOwner.owner.roles = {
        { role = "self", lifecyclePoint = "pickup", kind = "resource", gameName = "MetaCurrencyDrop" },
    }
    item.transactionsByOwner.child = {
        owner = "child-action",
        sourceOwner = "child-source",
        kind = "acquisition",
        window = { kind = "standard", phase = "beforeCombat" },
        roles = {
            {
                role = "source", lifecyclePoint = "pickup", kind = "consumable",
                gameName = "RoomRewardConsolationPrize",
                producer = {
                    kind = "artificerReplacement",
                    sourceOwner = "incoming-reward",
                    sourceRole = "self",
                },
            },
        },
    }
    local index = assert(bindings.index(item))
    local source = resolved(index, { kind = "offer", offerKey = "offer" })
    local child = bindings.resolve(index, { kind = "produced", role = "self" }, source)
    lu.assertEquals(child.transaction.owner, "child-action")
    lu.assertEquals(child.detail.gameName, "RoomRewardConsolationPrize")
end

function TestTimelineBindings.testTimelineClaimUsesPublishedOrderForIndependentCompatibleActions()
    local first = {
        owner = "first", kind = "acquisition",
        window = { kind = "standard", phase = "beforeCombat" },
        roles = {
            { role = "first", lifecyclePoint = "roomExit", kind = "resource",
                gameName = "ElementalBoost", disposition = "normal" },
        },
    }
    local second = {
        owner = "second", kind = "acquisition",
        window = { kind = "standard", phase = "beforeCombat" },
        roles = {
            { role = "second", lifecyclePoint = "roomRewardPickup", kind = "resource",
                gameName = "ElementalBoost", disposition = "normal" },
        },
    }
    local claimOccurrence = {
        transactionsByOwner = { second = second, first = first },
        timeline = { transactions = { first, second }, dependencies = {}, obligations = {} },
    }
    local index = assert(bindings.index(claimOccurrence))
    local session = timelineSession.new(claimOccurrence, index)
    local function compatible(transaction, contact)
        for _, role in ipairs(transaction.roles or {}) do
            if role.gameName == contact.gameName then return role end
        end
    end
    local firstNative, secondNative = { Name = "ElementalBoost" }, { Name = "ElementalBoost" }
    local firstHandle, firstPayload = timelineSession.claimReady(session,
        { kind = "directPickup", gameName = "ElementalBoost" }, firstNative, compatible)
    lu.assertNotNil(firstHandle)
    lu.assertEquals(firstPayload.transaction.owner, "first")
    local secondHandle, secondPayload = timelineSession.claimReady(session,
        { kind = "directPickup", gameName = "ElementalBoost" }, secondNative, compatible)
    lu.assertNotNil(secondHandle)
    lu.assertEquals(secondPayload.transaction.owner, "second")
    lu.assertEquals(timelineSession.bound(session, firstNative), firstHandle)
    lu.assertEquals(timelineSession.bound(session, secondNative), secondHandle)
    lu.assertNil(timelineSession.claimReady(session,
        { kind = "directPickup", gameName = "UnknownDrop" }, { Name = "UnknownDrop" }, compatible))
end

-- An Artificer replacement goldified in a room whose incoming reward is the
-- same boon shares that reward's producer and name; the room's reward spawn
-- still binds only the incoming reward.
function TestTimelineBindings.testAGoldifiedSiblingIsNotTheRoomRewardSpawnsMaterialSource()
    local function boon(owner, disposition, producer)
        return {
            owner = owner, sourceOwner = owner, kind = "acquisition", producerLifecycleKey = "RoomReward",
            reward = { rewardType = "Boon", producerLifecycleKey = "RoomReward", source = "ZeusUpgrade" },
            window = { kind = "standard", phase = "afterCombat" },
            roles = { { role = "source", disposition = disposition, lifecyclePoint = "roomRewardPickup",
                kind = "loot", gameName = "ZeusUpgrade", producer = producer } },
        }
    end
    local incoming = boon("incoming", "normal")
    local replacement = boon("replacement", "goldify",
        { kind = "artificerReplacement", sourceOwner = "bones", sourceRole = "self" })
    local index = assert(bindings.index({ transactionsByOwner = { incoming = incoming, replacement = replacement } }))
    local row, errorValue = bindings.resolve(index, {
        kind = "producer", producerLifecycleKey = "RoomReward", rewardType = "Boon", gameName = "ZeusUpgrade",
    })
    lu.assertNil(errorValue)
    lu.assertIs(row.transaction, incoming)
end
