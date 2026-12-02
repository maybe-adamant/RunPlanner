-- luacheck: globals TestFeatureInteractionHooks
local lu = require("luaunit")
local roomCoordinatorModule = require("mods.room.coordinator")
local mysteryAcquisitions = require("mods.room.timeline.acquisitions.mystery.hooks")
local traitSeaStar = require("mods.room.timeline.acquisitions.sea_star").create()
local traitAcquisitions = require("mods.room.timeline.acquisitions.traits.hooks")
local rowOptions = require("mods.room.timeline.acquisitions.traits.row_options")
local loadoutHexTree = require("mods.spells.hex_tree").create()
local loadoutHooks = require("mods.loadout.hooks")
local runtimeSession = require("mods.runtime.session")
local support = require("tests.harness.hook_composition")
local capture, stub, opaque = support.capture, support.stub, support.opaque
local fakePayload, attachFeatureHooks = support.fakePayload, support.attachFeatureHooks

TestFeatureInteractionHooks = {}

function TestFeatureInteractionHooks.testWorldItemSetupBindingIsLocalToItsConstruction()
    local module, _, callbacks = capture()
    local node = { transaction = { owner = "spell", roles = { { gameName = "SpellDrop" } } } }
    local active = opaque({ occurrence = {} }, function(contact)
        if contact.kind == "owner" and contact.owner == "spell" then return node end
        if contact.kind == "materialized" then return node end
    end)
    local session = stub()
    session.current = function() return active end
    require("mods.room.features.inventory.world_item_hooks").attach(
        module, session, function() return {} end, function() end, session, nil, {})
    local function nativeItem() return { Name = "SpellDrop", SetupEvents = {} } end
    local function setup(source, base)
        return callbacks.RunEventsGeneric(nil, {}, base or function() end, source.SetupEvents, source)
    end
    local item, unrelated, nested = nativeItem(), nativeItem(), nativeItem()
    local spawn = coroutine.create(function()
        return callbacks.SpawnStoreItemInWorld(nil, {}, function()
            coroutine.yield()
            callbacks.SpawnStoreItemInWorld(nil, {}, function()
                setup(nested)
                return nested
            end, { Name = "SpellDrop", __runPlannerWorldShop = true }, 2)
            lu.assertNil(active.bindingFor(nested))
            lu.assertTrue(nested.__runPlannerWorldShop)
            setup(item, function()
                lu.assertNotNil(active.bindingFor(item))
                local child = nativeItem()
                setup(child)
                lu.assertNil(active.bindingFor(child))
            end)
            return item
        end, { Name = "SpellDrop", __runPlannerWorldShop = true,
            __runPlannerTransactionOwner = "spell" }, 1)
    end)
    local ok, errorValue = coroutine.resume(spawn)
    lu.assertTrue(ok, errorValue)
    setup(unrelated)
    lu.assertNil(active.bindingFor(unrelated))
    ok, errorValue = coroutine.resume(spawn)
    lu.assertTrue(ok, errorValue)
    lu.assertEquals(coroutine.status(spawn), "dead")
    lu.assertEquals(fakePayload(active.bindingFor(item)).transaction.owner, "spell")

    -- A native spawn fault must restore the construction scope before rethrowing.
    local fault = {}
    ok, errorValue = pcall(callbacks.SpawnStoreItemInWorld, nil, {}, function() error(fault) end,
        { Name = "SpellDrop", __runPlannerWorldShop = true, __runPlannerTransactionOwner = "spell" }, 1)
    lu.assertFalse(ok)
    lu.assertIs(errorValue, fault)
    local afterFault = nativeItem()
    setup(afterFault)
    lu.assertNil(active.bindingFor(afterFault))
end

function TestFeatureInteractionHooks.testShrinePublishesAllThreeOffersAndKeepsUnpurchasedRowsVisible()
    local module, _, callbacks = capture()
    local mismatches = {}
    local active = opaque({
        occurrence = { overview = { hermesShrine = {
            offers = {
                {
                    generationKey = "initial:first", optionKey = "BoonA",
                    rewardType = "BoonA", slotIndex = 1, roomDelay = 2,
                    purchase = { rushed = true },
                },
                {
                    generationKey = "initial:secondLeft", optionKey = "BoonB",
                    rewardType = "BoonB", slotIndex = 2, roomDelay = 8,
                    purchase = { rushed = false },
                },
                {
                    generationKey = "initial:secondRight", optionKey = "BoonC",
                    rewardType = "BoonC", slotIndex = 3, roomDelay = 5,
                },
            },
        } } },
    }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    session.mismatch = function(_, checkpoint, expected, observed)
        mismatches[#mismatches + 1] = { checkpoint = checkpoint, expected = expected, observed = observed }
    end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        local options = {}
        for _, group in ipairs(args.StoreData.GroupsOf) do
            for _, option in ipairs(group.OptionsData or {}) do options[#options + 1] = option end
        end
        return { StoreOptions = options }
    end, { StoreData = { GroupsOf = {
        { Offers = 3, OptionsData = {
            { Name = "BoonA" }, { Name = "BoonB" }, { Name = "BoonC" }, { Name = "OffPlan" },
        } },
    } } })

    lu.assertEquals(#generated.StoreOptions, 3)
    lu.assertEquals(generated.StoreOptions[1].__runPlannerGenerationKey, "initial:first")
    lu.assertEquals(generated.StoreOptions[2].__runPlannerGenerationKey, "initial:secondLeft")
    lu.assertEquals(generated.StoreOptions[3].__runPlannerGenerationKey, "initial:secondRight")
    local priorRun = _G.CurrentRun
    local priorSurfaceShopData = _G.SurfaceShopData
    _G.SurfaceShopData = { DelayMin = 2, DelayMax = 8 }
    _G.CurrentRun = { CurrentRoom = { Store = { StoreOptions = generated.StoreOptions } } }
    local screen = { Components = {} }
    local observedDuringBase
    local first, second = callbacks.CreateSurfaceShopButtons(nil, {}, function(value)
        for index = 1, 3 do
            local option = generated.StoreOptions[index]
            option.RoomDelay = callbacks.RandomInt(nil, {}, function()
                return index == 1 and 8 or 2
            end, 2, 8)
            value.Components["PurchaseButton" .. index] = { Data = option }
        end
        observedDuringBase = generated.StoreOptions[1].RoomDelay
        return "native-first", "native-second"
    end, screen)
    _G.CurrentRun = priorRun
    _G.SurfaceShopData = priorSurfaceShopData
    lu.assertEquals(observedDuringBase, 2)
    lu.assertEquals(generated.StoreOptions[1].RoomDelay, 2)
    lu.assertEquals(screen.Components.PurchaseButton1.Data.RoomDelay, 2)
    lu.assertEquals(generated.StoreOptions[2].RoomDelay, 8)
    lu.assertEquals(screen.Components.PurchaseButton2.Data.RoomDelay, 8)
    -- An unbought item keeps its published delay too.
    lu.assertEquals(generated.StoreOptions[3].RoomDelay, 5)
    lu.assertEquals(first, "native-first")
    lu.assertEquals(second, "native-second")
    lu.assertEquals(mismatches, {})
end

function TestFeatureInteractionHooks.testShrineWeightedUndersupplyFallsBackWithoutForcedGodSource()
    local module, _, callbacks = capture()
    local diagnostics = {}
    local active = opaque({ occurrence = { overview = { hermesShrine = { offers = {
        { generationKey = "initial:first", optionKey = "RandomLoot", source = "ApolloUpgrade" },
        { generationKey = "initial:secondLeft", optionKey = "BoostedRandomLoot", source = "HeraUpgrade" },
    } } } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    session.diagnostic = function(_, checkpoint, values)
        diagnostics[#diagnostics + 1] = { checkpoint = checkpoint, values = values }
    end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local original = { StoreData = { GroupsOf = { {
        Offers = 2, WeightedList = true, OptionsData = {
            { Name = "RandomLoot" }, { Name = "BoostedRandomLoot" }, { Name = "NativeOffer" },
        },
    } } } }
    local narrowedGod, fallbackGod
    local result = callbacks.FillInShopOptions(nil, {}, function(args)
        if args == original then
            -- The original native group remains eligible for its ordinary
            -- substitute.  It must not inherit the narrowed forced provider.
            fallbackGod = callbacks.GetEligibleInteractedGod(nil, {}, function() return "NativeGod" end)
            return { StoreOptions = { { Name = "RandomLoot" }, { Name = "NativeOffer" } } }
        end
        local group = args.StoreData.GroupsOf[1]
        -- StoreLogic's WeightedList branch would exhaust trying to fill two
        -- rows after BoostedRandomLoot fails native requirements.  The copied group
        -- uses the native nonweighted branch, which returns its one survivor.
        lu.assertFalse(group.WeightedList)
        narrowedGod = callbacks.GetEligibleInteractedGod(nil, {}, function() return "NativeGod" end)
        return { StoreOptions = { { Name = "RandomLoot" } } }
    end, original)

    lu.assertEquals(narrowedGod, "ApolloUpgrade")
    lu.assertEquals(fallbackGod, "NativeGod")
    lu.assertEquals(result.StoreOptions, { { Name = "RandomLoot" }, { Name = "NativeOffer" } })
    lu.assertEquals(diagnostics[1].checkpoint, "inventory-generation")
    lu.assertEquals(diagnostics[1].values.expected, "BoostedRandomLoot")
    lu.assertNil(diagnostics[1].values.observed)
end

function TestFeatureInteractionHooks.testShrineNativeFaultRestoresItsForcedGodScope()
    local module, _, callbacks = capture()
    local active = opaque({ occurrence = { overview = { hermesShrine = { offers = {
        { generationKey = "initial:first", optionKey = "RandomLoot", source = "ApolloUpgrade" },
    } } } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local fault = {}
    local ok, observed = pcall(callbacks.FillInShopOptions, nil, {}, function()
        lu.assertEquals(callbacks.GetEligibleInteractedGod(nil, {}, function() return "NativeGod" end),
            "ApolloUpgrade")
        error(fault)
    end, { StoreData = { GroupsOf = { {
        Offers = 1, OptionsData = { { Name = "RandomLoot" } },
    } } } })
    lu.assertFalse(ok)
    lu.assertIs(observed, fault)
    lu.assertEquals(callbacks.GetEligibleInteractedGod(nil, {}, function() return "NativeGod" end), "NativeGod")
end

function TestFeatureInteractionHooks.testShrineBuilderFaultRestoresDelayScope()
    local module, _, callbacks = capture()
    local active = opaque({ occurrence = { overview = { hermesShrine = {
        offers = {
            { slotIndex = 1, generationKey = "initial:first", roomDelay = 2, purchase = { rushed = false } },
        },
    } } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local priorRun = _G.CurrentRun
    local priorSurfaceShopData = _G.SurfaceShopData
    _G.SurfaceShopData = { DelayMin = 2, DelayMax = 8 }
    local option = { Name = "BoonA", __runPlannerGenerationKey = "initial:first" }
    _G.CurrentRun = { CurrentRoom = { Store = { StoreOptions = { option } } } }
    local screen = { Components = {} }
    local ok, failure = pcall(callbacks.CreateSurfaceShopButtons, nil, {}, function(value)
        value.Components.PurchaseButton1 = { Data = option }
        error("native shrine failure")
    end, screen)
    local nativeCalls = 0
    local nativeDelay = callbacks.RandomInt(nil, {}, function(_, maximum)
        nativeCalls = nativeCalls + 1
        return maximum
    end, 2, 8)
    _G.CurrentRun = priorRun
    _G.SurfaceShopData = priorSurfaceShopData

    lu.assertFalse(ok)
    lu.assertStrContains(failure, "native shrine failure")
    lu.assertEquals(nativeDelay, 8)
    lu.assertEquals(nativeCalls, 1)
end


function TestFeatureInteractionHooks.testShrineDeliveryBindsExactSourceWithoutBeginningAcquisition()
    local module, _, callbacks = capture()
    local begun = 0
    local delivery = {
        owner = "shrine-delivery", kind = "acquisition",
        hermesShrineSourceKey = "source-one:initial:first",
    }
    local active = opaque({
        occurrence = { overview = { hermesShrine = {
            offers = {
                { generationKey = "initial:first", optionKey = "BoonA", rewardType = "BoonA", slotIndex = 1 },
                { generationKey = "initial:secondLeft", optionKey = "BoonB", rewardType = "BoonB", slotIndex = 2 },
                { generationKey = "initial:secondRight", optionKey = "BoonC", rewardType = "BoonC", slotIndex = 3 },
            },
        } } },
    }, function(contact)
        if contact.kind == "hermesShrineDelivery"
            and contact.sourceKey == "source-one:initial:first" then
            return { transaction = delivery }
        end
    end)
    local session = stub()
    session.current = function() return active end
    session.begin = function() begun = begun + 1 end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)
    local priorRun = _G.CurrentRun
    _G.CurrentRun = { CurrentRoom = {} }
    local item = {
        Name = "MysteryBoon", __runPlannerShrine = true,
        __runPlannerShrineSourceKey = "source-one:initial:first",
    }
    callbacks.SpawnStoreItemInWorld(nil, {}, function() return { ObjectId = 91 } end, item, 10)
    lu.assertEquals(begun, 0)
    _G.CurrentRun = priorRun
end


local function openPool(callbacks, nativeRoom, beforeRender)
    local prior = _G.CurrentRun
    local priorValues = _G.GenerateSellTraitValues
    _G.GenerateSellTraitValues = priorValues or function() end
    _G.CurrentRun = { CurrentRoom = nativeRoom }
    local ok, result = pcall(callbacks.OpenSellTraitMenu, nil, {}, function()
        if beforeRender then beforeRender() end
        return callbacks.CreateSellButtons(nil, {}, function() return "native-result" end, {})
    end, {})
    _G.CurrentRun = prior
    _G.GenerateSellTraitValues = priorValues
    if not ok then error(result, 0) end
    return result
end

-- An empty published list is checked too: the live set must hold no eligible trait.
function TestFeatureInteractionHooks.testEmptyPoolListAgainstLiveEligibleSetIsDiagnosed()
    local function opened(sellValues)
        local module, _, callbacks = capture()
        local diagnostics, state = {}, { state = "synchronized" }
        local occurrence = { overview = { purgingPool = { traits = {} } } }
        require("mods.room.features.inventory.purging_pool_hooks").attach(module,
            { diagnostic = function(_, checkpoint, evidence)
                diagnostics[#diagnostics + 1] = { checkpoint, evidence }
            end },
            function() return state end, function() end,
            { occurrence = function() return occurrence end })
        local nativeRoom = { __runPlannerExecutionRoomId = "pool", SellTraitShop = {} }
        openPool(callbacks, nativeRoom, function()
            nativeRoom.SellValues = sellValues
            nativeRoom.SellOptions = {}
        end)
        return diagnostics, nativeRoom
    end
    local diagnostics, nativeRoom = opened({ A = { Name = "A", Value = 10 }, B = { Name = "B", Value = 20 } })
    lu.assertEquals(diagnostics, { { "purging-pool-inventory", { expected = 0, observed = 2 } } })
    lu.assertNotNil(nativeRoom.SellValues.A)
    lu.assertEquals((opened({})), {})
end

function TestFeatureInteractionHooks.testPinnedPoolSteersOnlyTheNativeSaleMenu()
    local module, _, callbacks = capture()
    local active = opaque({ occurrence = { overview = {
        purgingPool = { traits = {
            { slotKey = "left", traitKey = "TraitB" },
            { slotKey = "middle", traitKey = "TraitA" },
            { slotKey = "right", traitKey = "TraitD" },
        } },
    } } }, function() return nil end)
    local session = stub()
    session.occurrence = function() return active.occurrence end
    local state = { state = "synchronized" }
    attachFeatureHooks(module, session, function() return state end, function() end, session)

    local priorRun = _G.CurrentRun
    local nativeOptions = { { Name = "TraitA" }, { Name = "TraitC" } }
    local nativeRoom = {
        __runPlannerExecutionRoomId = "pool",
        SellTraitShop = {},
        SellOptions = nativeOptions,
        SellValues = {
            TraitA = { Name = "TraitA", Value = 10 },
            TraitB = { Name = "TraitB", Value = 20 },
            TraitC = { Name = "TraitC", Value = 30 },
            TraitD = { Name = "TraitD", Value = 40 },
        },
    }
    _G.CurrentRun = { CurrentRoom = nativeRoom }
    -- Native generation already selected TraitA and removed it from
    -- SellValues; TraitB remains in the legal candidate map but was omitted
    -- from the random rows.  The authored menu must recover both.
    nativeRoom.SellValues.TraitA = nil
    nativeRoom.SellOptions = { { Name = "TraitA", Value = 10 } }
    openPool(callbacks, nativeRoom)
    _G.CurrentRun = priorRun

    lu.assertEquals(nativeRoom.SellOptions[1].Name, "TraitB")
    lu.assertEquals(nativeRoom.SellOptions[2].Name, "TraitA")
    lu.assertEquals(nativeRoom.SellOptions[3].Name, "TraitD")
    lu.assertNil(nativeRoom.SellValues.TraitA)
    lu.assertNil(nativeRoom.SellValues.TraitB)
    lu.assertNil(nativeRoom.SellValues.TraitD)
    lu.assertNotNil(nativeRoom.SellValues.TraitC)
    lu.assertEquals(nativeRoom.__runPlannerPoolRollsHandled, { [0] = true })
    lu.assertNil(callbacks.GenerateSellTraitShop)
    lu.assertNil(callbacks.HandleSellChoiceSelection)
end


function TestFeatureInteractionHooks.testPoolInstallationFollowsPhialRefreshAndDoesNotReplay()
    local module, _, callbacks = capture()
    local state = { state = "synchronized" }
    local rooms = {
        first = { overview = { purgingPool = { traits = {
            { slotKey = "left", traitKey = "A" }, { slotKey = "middle", traitKey = "B" } } } } },
        second = { overview = { purgingPool = { traits = {
            { slotKey = "left", traitKey = "B" }, { slotKey = "middle", traitKey = "A" } } } } },
    }
    local session = { diagnostic = function() error("unexpected diagnostic") end }
    local room = { occurrence = function(_, native) return rooms[native.__runPlannerExecutionRoomId] end }
    require("mods.room.features.inventory.purging_pool_hooks").attach(
        module, session, function() return state end, function() end, room)
    local first = { __runPlannerExecutionRoomId = "first", SellTraitShop = {},
        SellOptions = { { Name = "A", Value = 10, Rarity = "Common" } } }
    local second = { __runPlannerExecutionRoomId = "second", SellTraitShop = {} }
    local priorRun = _G.CurrentRun
    _G.CurrentRun = { CurrentRoom = first }
    local function generate(native)
        native.SellValues = { A = { Name = "A", Value = 40, Rarity = "Heroic" } }
        native.SellOptions = { [2] = { Name = "B", Value = 20 } }
    end
    lu.assertNil(callbacks.HandleSecretSpawns)
    lu.assertEquals(openPool(callbacks, second, function() generate(second) end), "native-result")
    lu.assertEquals(second.SellOptions, { { Name = "B", Value = 20 }, { Name = "A", Value = 40, Rarity = "Heroic" } })
    lu.assertEquals(first.SellOptions[1].Rarity, "Common")
    -- Native menu opening has regenerated after Phial, before button creation.
    openPool(callbacks, first, function() generate(first) end)
    lu.assertEquals(first.SellOptions, { { Name = "A", Value = 40, Rarity = "Heroic" }, { Name = "B", Value = 20 } })
    first.SellOptions = {}
    openPool(callbacks, first)
    lu.assertEquals(first.SellOptions, {})
    -- A reroll's button rebuild is not another installation.
    first.SellOptions = { { Name = "B", Value = 20 } }
    callbacks.CreateSellButtons(nil, {}, function() end, {})
    openPool(callbacks, first)
    lu.assertEquals(first.SellOptions[1].Name, "B")
    lu.assertNil(callbacks.GenerateSellTraitShop)
    _G.CurrentRun = priorRun
end

function TestFeatureInteractionHooks.testPoolInstallationFailureIsAtomicAndUnboundMenuPassesThrough()
    local module, _, callbacks = capture()
    local state = { state = "synchronized" }
    local diagnostics = {}
    local occurrence = { overview = { purgingPool = {
        traits = { { slotKey = "left", traitKey = "A" }, { slotKey = "middle", traitKey = "Missing" } },
    } } }
    local room = { occurrence = function() return occurrence end }
    require("mods.room.features.inventory.purging_pool_hooks").attach(module,
        { diagnostic = function(_, checkpoint) diagnostics[#diagnostics + 1] = checkpoint end },
        function() return state end, function() end, room)
    local function generate(native)
        native.SellValues = { A = { Name = "A", Value = 10 } }
        native.SellOptions = { { Name = "B", Value = 20 } }
    end
    local nativeRoom = { __runPlannerExecutionRoomId = "pool", SellTraitShop = {} }
    openPool(callbacks, nativeRoom, function() generate(nativeRoom) end)
    lu.assertEquals(diagnostics, { "purging-pool-inventory" })
    lu.assertEquals(nativeRoom.SellOptions[1].Name, "B")
    lu.assertNotNil(nativeRoom.SellValues.A)
    lu.assertEquals(nativeRoom.__runPlannerPoolRollsHandled, { [0] = true })
    openPool(callbacks, nativeRoom)
    for _, runState in ipairs({ "synchronized", "desynchronized" }) do
        state.state = runState
        local unbound = {}
        openPool(callbacks, unbound, function() generate(unbound) end)
        lu.assertEquals(unbound.SellOptions[1].Name, "B")
    end
    lu.assertEquals(#diagnostics, 1)
end

-- A published list shows min(3, eligible) traits; another count is a positional diagnostic.
function TestFeatureInteractionHooks.testPoolListCountAgainstLiveEligibleSetIsDiagnosed()
    local module, _, callbacks = capture()
    local state = { state = "synchronized" }
    local diagnostics = {}
    local occurrence = { overview = { purgingPool = {
        traits = { { slotKey = "left", traitKey = "A" }, { slotKey = "middle", traitKey = "B" } },
    } } }
    require("mods.room.features.inventory.purging_pool_hooks").attach(module,
        { diagnostic = function(_, checkpoint, evidence)
            diagnostics[#diagnostics + 1] = { checkpoint, evidence }
        end },
        function() return state end, function() end, { occurrence = function() return occurrence end })
    local nativeRoom = { __runPlannerExecutionRoomId = "pool", SellTraitShop = {} }
    openPool(callbacks, nativeRoom, function()
        nativeRoom.SellValues = { A = { Name = "A", Value = 10 }, C = { Name = "C", Value = 30 },
            D = { Name = "D", Value = 40 } }
        nativeRoom.SellOptions = { { Name = "B", Value = 20 } }
    end)
    lu.assertEquals(diagnostics, { { "purging-pool-inventory", { expected = 2, observed = 3 } } })
    lu.assertEquals(nativeRoom.SellOptions, { { Name = "B", Value = 20 } })
    lu.assertNotNil(nativeRoom.SellValues.A)
end

function TestFeatureInteractionHooks.testPoolRefreshesValuesEvenWhenPhialTargetWasNotANativeOfferedRow()
    local module, _, callbacks = capture()
    local state = { state = "synchronized" }
    local occurrence = { overview = { purgingPool = {
        traits = { { slotKey = "left", traitKey = "A" }, { slotKey = "middle", traitKey = "B" } } } } }
    require("mods.room.features.inventory.purging_pool_hooks").attach(module,
        { diagnostic = function() error("unexpected diagnostic") end },
        function() return state end, function() end, { occurrence = function() return occurrence end })
    local native = { __runPlannerExecutionRoomId = "pool", SellTraitShop = {},
        SellOptions = { { Name = "B", Value = 20, Rarity = "Common" } },
        SellValues = { A = { Name = "A", Value = 10, Rarity = "Common" } } }
    local prior = _G.GenerateSellTraitValues
    local calls = 0
    _G.GenerateSellTraitValues = function(target)
        lu.assertIs(target, native)
        calls = calls + 1
        target.SellValues = {
            A = { Name = "A", Value = 40, Rarity = "Heroic" },
            B = { Name = "B", Value = 20, Rarity = "Common" },
        }
    end
    local ok, failure = pcall(function()
        openPool(callbacks, native) -- No native regeneration: B is unchanged.
        lu.assertEquals(native.SellOptions, {
            { Name = "A", Value = 40, Rarity = "Heroic" }, { Name = "B", Value = 20, Rarity = "Common" },
        })
        native.SellOptions = {}
        openPool(callbacks, native)
        lu.assertEquals(native.SellOptions, {})
        lu.assertEquals(calls, 1)
    end)
    _G.GenerateSellTraitValues = prior
    if not ok then error(failure, 0) end
end

function TestFeatureInteractionHooks.testPoolScopeIsThreadLocalAndConsumedBeforeRerollAndClearedOnError()
    local module, _, callbacks = capture()
    local state = { state = "synchronized" }
    local occurrence = { overview = { purgingPool = {
        traits = { { slotKey = "left", traitKey = "A" }, { slotKey = "middle", traitKey = "B" } } } } }
    require("mods.room.features.inventory.purging_pool_hooks").attach(module,
        { diagnostic = function() error("unexpected diagnostic") end },
        function() return state end, function() end, { occurrence = function() return occurrence end })
    local native = { __runPlannerExecutionRoomId = "pool", SellTraitShop = {},
        SellOptions = { { Name = "B", Value = 20 } }, SellValues = { A = { Name = "A", Value = 10 } } }
    local priorRun, priorValues = _G.CurrentRun, _G.GenerateSellTraitValues
    _G.CurrentRun = { CurrentRoom = native }
    _G.GenerateSellTraitValues = function() end
    local ok, failure = pcall(function()
        local opening = coroutine.create(function()
            callbacks.OpenSellTraitMenu(nil, {}, function()
                coroutine.yield()
                callbacks.CreateSellButtons(nil, {}, function() end, {})
                lu.assertEquals(native.SellOptions[1].Name, "A")
                -- A reroll rebuilds buttons before OpenSellTraitMenu returns.
                native.SellOptions = { { Name = "B", Value = 20 } }
                callbacks.CreateSellButtons(nil, {}, function() end, {})
                lu.assertEquals(native.SellOptions[1].Name, "B")
            end, {})
        end)
        lu.assertTrue(coroutine.resume(opening))
        callbacks.CreateSellButtons(nil, {}, function() end, {})
        lu.assertEquals(native.SellOptions[1].Name, "B")
        local resumed, err = coroutine.resume(opening)
        lu.assertTrue(resumed, tostring(err))
        lu.assertEquals(coroutine.status(opening), "dead")
        native.__runPlannerPoolRollsHandled = nil
        lu.assertFalse(pcall(callbacks.OpenSellTraitMenu, nil, {}, function() error("native failure") end, {}))
        callbacks.CreateSellButtons(nil, {}, function() end, {})
        lu.assertEquals(native.SellOptions[1].Name, "B")
        lu.assertNil(native.__runPlannerPoolRollsHandled)
    end)
    _G.CurrentRun, _G.GenerateSellTraitValues = priorRun, priorValues
    if not ok then error(failure, 0) end
end

function TestFeatureInteractionHooks.testSuccessfulNativeKeepsakeEquipCompletesTheRackTransaction()
    local module, _, callbacks = capture()
    local completed
    local node = {
        owner = "rack", kind = "keepsakeChange", keepsakeKey = "GoldifyKeepsake",
        window = { kind = "standard", phase = "beforeCombat" }, equipResults = {},
    }
    local occurrence = { transactionsByOwner = { rack = node }, timeline = { dependencies = {}, obligations = {} } }
    local plan = { occurrencesById = { one = occurrence } }
    local state = { initialized = true, state = "synchronized", plan = plan, route = {} }
    state.room = roomCoordinatorModule.new(plan, function() end, {})
    assert(roomCoordinatorModule.enter(state, occurrence))
    local session = stub()
    session.complete = function(_, handle)
        completed = { handle = handle }
        return true
    end
    local priorImport = _G.import
    _G.import = function(path)
        return assert(loadfile("src/" .. path))()
    end
    loadoutHooks.attach(module, { inbox = {}, session = session, activePlanSlot = function() return 1 end, enabled = function() return true end },
        function() return state end, function() end, roomCoordinatorModule, loadoutHexTree)
    callbacks.EquipKeepsake(nil, {}, function() return true end, {}, "GoldifyKeepsake", {})
    _G.import = priorImport

    lu.assertNotNil(completed.handle)
end

function TestFeatureInteractionHooks.testPurchasedMysteryBoonCompletesAfterItsTraitRowsAreInstalled()
    local module, _, callbacks = capture()
    local priorRun = _G.CurrentRun
    _G.CurrentRun = { Hero = { Traits = {} } }
    local completions = {}
    local node = {
        owner = "mystery", kind = "acquisition", sourceOwner = "mystery",
        producerLifecycleKey = "WorldShop", reward = { rewardType = "BlindBoxLoot" },
        window = { kind = "postOutgoing" },
        roles = {
            { role = "box", disposition = "normal", lifecyclePoint = "purchase", gameName = "BlindBoxLoot" },
            {
                role = "hiddenSource", lifecyclePoint = "afterUnwrap", kind = "trait",
                disposition = "normal", gameName = "HeraUpgrade",
                traitOffer = {
                    kind = "traits", giver = "Hera", selected = "option1",
                    options = {
                        { key = "HeraCastBoon", rarity = "Common", effectiveLevel = 4 },
                        { key = "HeraSprintBoon", rarity = "Common", effectiveLevel = 4 },
                        { key = "HeraManaBoon", rarity = "Common", effectiveLevel = 4 },
                    },
                },
            },
        },
    }
    local occurrence = {
        id = "shop",
        overview = { shop = { offers = { { offerKey = "Boon", profileSlotIndex = 0, optionKey = "BlindBoxLoot" } } } },
        transactionsByOwner = { mystery = node },
        timeline = { transactions = { node }, dependencies = {}, obligations = {} },
    }
    local plan = { occurrencesById = { shop = occurrence } }
    local mismatches = {}
    local room = roomCoordinatorModule.new(plan, function(errorValue, expected, observed)
        mismatches[#mismatches + 1] = { error = errorValue, expected = expected, observed = observed }
    end)
    local state = { state = "synchronized", plan = plan, room = room }
    local active = assert(roomCoordinatorModule.enter(state, occurrence))
    assert(roomCoordinatorModule.window(state, "postOutgoing"))
    local box = { Name = "BlindBoxLoot" }
    local loot = { Name = "HeraUpgrade", GodLoot = true, UpgradeOptions = {} }
    lu.assertNil(roomCoordinatorModule.bound(state, active, box))
    local session = {
        current = roomCoordinatorModule.current,
        peek = roomCoordinatorModule.peek,
        bind = roomCoordinatorModule.bind,
        bound = roomCoordinatorModule.bound,
        begin = roomCoordinatorModule.begin,
        resolve = roomCoordinatorModule.resolve,
        claimReady = roomCoordinatorModule.claimReady,
        mismatch = function() end,
    }
    session.complete = function(runtimeState, handle)
        completions[#completions + 1] = { handle = handle }
        return roomCoordinatorModule.complete(runtimeState, handle)
    end
    mysteryAcquisitions.attach(module, session, function() return state end, function() end, roomCoordinatorModule)
    traitAcquisitions.attach(module, session, function() return state end,
        function() end, roomCoordinatorModule, traitSeaStar, nil, rowOptions)

    callbacks.UnwrapRandomLoot(nil, {}, function()
        callbacks.GiveLoot(nil, {}, function(args)
            lu.assertEquals(args.ForceLootName, "HeraUpgrade")
            return loot
        end, {})
    end, box)
    lu.assertNotNil(roomCoordinatorModule.bound(state, active, box))
    lu.assertEquals(#completions, 0)
    local boxHandle = roomCoordinatorModule.bound(state, active, box)
    lu.assertNotNil(boxHandle)
    lu.assertTrue(rawequal(roomCoordinatorModule.bound(state, active, loot), boxHandle))
    lu.assertEquals(roomCoordinatorModule.peek(state, boxHandle).detail, node.roles[2])
    callbacks.HandleLootPickup(nil, {}, function(_, nativeLoot)
        callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, nativeLoot, false, {})
    end, _G.CurrentRun, loot, {})
    lu.assertEquals(#completions, 1)
    _G.CurrentRun.Hero.Traits = { { Name = "HeraCastBoon", Rarity = "Common", StackNum = 4 } }
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function() return true end,
        {}, { LootData = loot, Data = { Name = "HeraCastBoon" } }, {})
    lu.assertEquals(#completions, 1)
    lu.assertEquals(mismatches, {})
    _G.CurrentRun = priorRun
end

function TestFeatureInteractionHooks.testDestinationShopInventoryUsesTheNextOccurrenceBeforeRoomEntry()
    local module, _, callbacks = capture()
    local shop = opaque({
        occurrence = { id = "shop", overview = { shop = { offers = {
            { offerKey = "Boon", profileSlotIndex = 0, optionKey = "BlindBoxLoot" },
            { offerKey = "MajorNonBoon", profileSlotIndex = 1, optionKey = "ArmorBoost" },
            { offerKey = "Minor", profileSlotIndex = 2, optionKey = "MaxManaDrop" },
        } } } },
    }, function() return nil end)
    local session = stub()
    session.current = function() return nil end
    session.prepare = function(_, value)
        lu.assertEquals(value, shop.occurrence)
        return shop
    end
    local state = { state = "synchronized", route = {}, diagnostics = {} }
    session.diagnostic = runtimeSession.diagnostic
    local route = { expected = function() return shop.occurrence end }
    attachFeatureHooks(module, session, function() return state end, function() end, session, route)

    local priorRun = _G.CurrentRun
    _G.CurrentRun = { CurrentRoom = { __runPlannerExecutionRoomId = "shop" } }
    local result = callbacks.FillInShopOptions(nil, {}, function(args)
        local options = {}
        for _, group in ipairs(args.StoreData.GroupsOf) do options[#options + 1] = group.OptionsData[1] end
        return { StoreOptions = options }
    end, { StoreData = { GroupsOf = {
        { Offers = 1, OptionsData = { { Name = "RandomLoot" }, { Name = "BlindBoxLoot" } } },
        { Offers = 1, OptionsData = { { Name = "ArmorBoost" }, { Name = "MetaCurrencyDrop" } } },
        { Offers = 1, OptionsData = { { Name = "StackUpgrade" }, { Name = "MaxManaDrop" } } },
    } } })
    local unavailable = { StoreData = { GroupsOf = {
        { Offers = 1, OptionsData = { { Name = "RandomLoot" } } },
    } } }
    local nativeResult = { StoreOptions = {} }
    lu.assertIs(callbacks.FillInShopOptions(nil, {}, function(args)
        lu.assertIs(args, unavailable)
        return nativeResult
    end, unavailable), nativeResult)
    callbacks.FillInShopOptions(nil, {}, function()
        return { StoreOptions = { { Name = "Other" } } }
    end, { StoreData = { GroupsOf = {
        { Offers = 1, OptionsData = { { Name = "BlindBoxLoot" } } },
        { Offers = 1, OptionsData = { { Name = "ArmorBoost" } } },
        { Offers = 1, OptionsData = { { Name = "MaxManaDrop" } } },
    } } })
    _G.CurrentRun = priorRun

    lu.assertEquals(result.StoreOptions[1].Name, "BlindBoxLoot")
    lu.assertEquals(result.StoreOptions[2].Name, "ArmorBoost")
    lu.assertEquals(result.StoreOptions[3].Name, "MaxManaDrop")
    lu.assertEquals(#state.diagnostics, 2)
    lu.assertEquals(state.diagnostics[1].occurrenceId, "shop")
    lu.assertEquals(state.diagnostics[1].checkpoint, "shop-inventory-offer")
    lu.assertEquals(state.diagnostics[2].occurrenceId, "shop")
    lu.assertEquals(state.diagnostics[2].checkpoint, "inventory-generation")
    lu.assertEquals(state.state, "synchronized")
end

function TestFeatureInteractionHooks.testWorldShopHammerEligibilityAliasesPreserveTheWholeInventory()
    for _, optionKey in ipairs({ "WeaponUpgradeDropEarly", "WeaponUpgradeDropLate" }) do
        local module, _, callbacks = capture()
        local active = opaque({ occurrence = { id = "N_PreBoss01", overview = { shop = { offers = {
            { offerKey = "Boon", profileSlotIndex = 0, optionKey = "RandomLoot", source = "ApolloUpgrade" },
            { offerKey = "MajorNonBoon", profileSlotIndex = 1, optionKey = optionKey, rewardType = "WeaponUpgradeDrop",
                transactionOwner = "planned-hammer" },
            { offerKey = "Minor", profileSlotIndex = 2, optionKey = "StackUpgrade" },
        } } } } }, function() return nil end)
        local session = stub()
        session.current = function() return active end
        session.diagnostic = runtimeSession.diagnostic
        local state = { state = "synchronized", diagnostics = {} }
        attachFeatureHooks(module, session, function() return state end, function() end, session)
        -- StoreData.WorldShop: both eligibility rows use the same native name,
        -- never the planner's Early/Late option keys. Alternatives expose a full-store fallback.
        local native = { GroupsOf = {
            { Offers = 1, OptionsData = { { Name = "BlindBoxLoot" }, { Name = "RandomLoot" } } },
            { Offers = 1, OptionsData = {
                { Name = "ArmorBoost" },
                { Name = "WeaponUpgradeDrop", ReplaceRequirements = { NamedRequirements = { "HammerLootRequirements" } } },
                { Name = "WeaponUpgradeDrop", ReplaceRequirements = { NamedRequirements = { "LateHammerLootRequirements" } } },
            } },
            { Offers = 1, OptionsData = { { Name = "StoreRewardRandomStack" }, { Name = "StackUpgrade" } } },
        } }
        local result = callbacks.FillInShopOptions(nil, {}, function(args)
            local groups = args.StoreData.GroupsOf
            lu.assertEquals(#groups[1].OptionsData, 1)
            lu.assertEquals(#groups[2].OptionsData, 2)
            lu.assertEquals(#groups[3].OptionsData, 1)
            lu.assertEquals(groups[2].OptionsData[2].ReplaceRequirements.NamedRequirements,
                { "LateHammerLootRequirements" })
            lu.assertEquals(callbacks.GetEligibleInteractedGod(nil, {}, function() return "DemeterUpgrade" end),
                "ApolloUpgrade")
            return { StoreOptions = { groups[1].OptionsData[1], groups[2].OptionsData[1], groups[3].OptionsData[1] } }
        end, { StoreData = native })
        lu.assertEquals(result.StoreOptions[1].Name, "RandomLoot")
        lu.assertEquals(result.StoreOptions[2].Name, "WeaponUpgradeDrop")
        lu.assertEquals(result.StoreOptions[2].__runPlannerTransactionOwner, "planned-hammer")
        lu.assertEquals(result.StoreOptions[3].Name, "StackUpgrade")
        lu.assertEquals(#native.GroupsOf[2].OptionsData, 3)
        lu.assertEquals(state.diagnostics, {})
        lu.assertEquals(state.state, "synchronized")
    end
end



function TestFeatureInteractionHooks.testUnpinnedWellLeavesNativeInventoryUntouched()
    local module, _, callbacks = capture()
    local active = opaque({ occurrence = { overview = {
        stygianWell = { offers = {} },
    } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local source = {
        StoreData = {
            HealingOffers = { WeightedList = { { Name = "ArmorBoostStore" } } },
            Traits = { { Name = "TemporaryDiscountTrait" } },
            Consumables = { { Name = "RandomStoreItem" } },
        },
    }
    local received
    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        received = args
        return { StoreOptions = { { Name = "ArmorBoostStore" } } }
    end, source)
    lu.assertTrue(received == source)
    lu.assertEquals(generated.StoreOptions[1].Name, "ArmorBoostStore")
end

function TestFeatureInteractionHooks.testWellPinsOnlyItsPinnedInitialSlots()
    local module, _, callbacks = capture()
    local active = opaque({ occurrence = { overview = {
        stygianWell = { offers = { { generationKey = "initial:secondLeft", offerKey = "LastStandShopItem" } } },
    } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)
    local exclusions = {}
    -- Native: the healing row first, then the first eligible others up to MaxOffers.
    local function nativeFill(args)
        local data, excluded = args.StoreData, {}
        for _, name in ipairs(args.ExclusionNames or {}) do excluded[name] = true end
        exclusions[#exclusions + 1] = args.ExclusionNames or false
        local options = {}
        local healing = data.HealingOffers
        if healing.Amount ~= 0 then options[1] = (healing.Options or healing.WeightedList)[1] end
        for _, list in ipairs({ data.Traits, data.Consumables }) do
            for _, row in ipairs(list) do
                if #options < data.MaxOffers and not excluded[row.Name] then options[#options + 1] = row end
            end
        end
        return { StoreOptions = options }
    end
    local generated = callbacks.FillInShopOptions(nil, {}, nativeFill, { StoreData = {
        MaxOffers = 3,
        HealingOffers = { WeightedList = { { Name = "HealDropRange" }, { Name = "ArmorBoostStore" } } },
        Traits = { { Name = "TemporaryDiscountTrait" } },
        Consumables = { { Name = "RandomStoreItem" }, { Name = "LastStandShopItem" } },
    } })
    lu.assertEquals(generated.StoreOptions[1].Name, "HealDropRange")
    lu.assertNil(generated.StoreOptions[1].__runPlannerGenerationKey)
    lu.assertEquals(generated.StoreOptions[2].Name, "LastStandShopItem")
    lu.assertEquals(generated.StoreOptions[2].__runPlannerGenerationKey, "initial:secondLeft")
    lu.assertEquals(generated.StoreOptions[3].Name, "TemporaryDiscountTrait")
    lu.assertNil(generated.StoreOptions[3].__runPlannerGenerationKey)
    lu.assertEquals(exclusions, { false, { "LastStandShopItem" } })
end

function TestFeatureInteractionHooks.testPoolInstallsTheListOnShowAtItsFirstOpening()
    local module, _, callbacks = capture()
    local state = { state = "synchronized" }
    local occurrence = { overview = { purgingPool = {
        traits = { { slotKey = "left", traitKey = "A" }, { slotKey = "middle", traitKey = "B" },
            { slotKey = "right", traitKey = "C" } },
        refreshTraits = { { slotKey = "left", traitKey = "C" }, { slotKey = "middle", traitKey = "D" },
            { slotKey = "right", traitKey = "A" } },
    } } }
    require("mods.room.features.inventory.purging_pool_hooks").attach(module,
        { diagnostic = function() error("unexpected diagnostic") end },
        function() return state end, function() end, { occurrence = function() return occurrence end })
    local native = { __runPlannerExecutionRoomId = "pool", SellTraitShop = {} }
    -- The fountain use changed a listed boon: the regenerated list is installed.
    openPool(callbacks, native, function()
        native.SellValues = { D = { Name = "D", Value = 40 } }
        native.SellOptions = { { Name = "A", Value = 10 }, { Name = "B", Value = 20 }, { Name = "C", Value = 30 } }
    end)
    lu.assertEquals(native.SellOptions, {
        { Name = "C", Value = 30 }, { Name = "D", Value = 40 }, { Name = "A", Value = 10 },
    })
    lu.assertEquals(native.SellValues, { B = { Name = "B", Value = 20 } })
end

function TestFeatureInteractionHooks.testFullyPinnedWellSteersItsThreeInitialOfferSlots()
    local module, _, callbacks = capture()
    local expected = {
        { generationKey = "initial:healing", offerKey = "ArmorBoostStore" },
        { generationKey = "initial:secondLeft", offerKey = "TemporaryDiscountTrait" },
        { generationKey = "initial:secondRight", offerKey = "RandomStoreItem" },
    }
    local active = opaque({ occurrence = { overview = {
        stygianWell = { offers = expected },
    } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        local healing = args.StoreData.HealingOffers
        lu.assertNil(healing.WeightedList)
        lu.assertEquals(healing.Options, { { Name = "ArmorBoostStore" } })
        return { StoreOptions = {
            (healing.Options or healing.WeightedList)[1],
            args.StoreData.Traits[1],
            args.StoreData.Consumables[1],
        } }
    end, { StoreData = {
        HealingOffers = { WeightedList = {
            { Name = "HealDropRange" }, { Name = "ArmorBoostStore" },
        } },
        Traits = { { Name = "TemporaryDiscountTrait" }, { Name = "TemporaryMoveSpeedTrait" } },
        Consumables = { { Name = "RandomStoreItem" }, { Name = "LastStandShopItem" } },
    } })

    lu.assertEquals(generated.StoreOptions[1].Name, "ArmorBoostStore")
    lu.assertEquals(generated.StoreOptions[2].Name, "TemporaryDiscountTrait")
    lu.assertEquals(generated.StoreOptions[3].Name, "RandomStoreItem")
    for index, offer in ipairs(expected) do
        lu.assertEquals(generated.StoreOptions[index].__runPlannerGenerationKey, offer.generationKey)
        lu.assertEquals(generated.StoreOptions[index].__runPlannerOfferKey, offer.offerKey)
    end
end





function TestFeatureInteractionHooks.testWellInstallsEachAuthoredRollAtItsOwnReroll()
    local module, _, callbacks = capture()
    local initial = {
        { generationKey = "initial:healing", offerKey = "ArmorBoostStore" },
        { generationKey = "initial:secondLeft", offerKey = "TemporaryDiscountTrait" },
        { generationKey = "initial:secondRight", offerKey = "RandomStoreItem" },
    }
    -- Roll r1 pins only its right slot; roll r2 pins nothing.
    local r1 = { { generationKey = "r1:secondRight", offerKey = "LastStandShopItem" } }
    local active = opaque({ occurrence = { overview = {
        stygianWell = { offers = initial,
            rerolls = { { rollKey = "r1", offers = r1 }, { rollKey = "r2", offers = {} } } },
    } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    local mismatches = {}
    local state = { state = "synchronized" }
    session.mismatch = function(_, checkpoint, plannedCount, observed)
        mismatches[#mismatches + 1] = { checkpoint, plannedCount, observed }
    end
    attachFeatureHooks(module, session, function() return state end, function() end, session)
    local function storeData()
        return { StoreData = {
            MaxOffers = 3,
            HealingOffers = { WeightedList = { { Name = "HealDropRange" }, { Name = "ArmorBoostStore" } } },
            Traits = { { Name = "TemporaryDiscountTrait" }, { Name = "TemporaryMoveSpeedTrait" } },
            Consumables = { { Name = "RandomStoreItem" }, { Name = "LastStandShopItem" } },
        } }
    end
    local fills = {}
    -- Native: the healing row first, then the first eligible others up to MaxOffers.
    local function nativeFill(args)
        local data, excluded = args.StoreData, {}
        for _, name in ipairs(args.ExclusionNames or {}) do excluded[name] = true end
        fills[#fills + 1] = { maxOffers = data.MaxOffers, exclusions = args.ExclusionNames }
        local options = {}
        local healing = data.HealingOffers
        if healing.Amount ~= 0 then
            for _, row in ipairs(healing.Options or healing.WeightedList) do
                if not excluded[row.Name] then options[1] = row; break end
            end
        end
        local limit = data.MaxOffers or 3
        for _, list in ipairs({ data.Traits, data.Consumables }) do
            for _, row in ipairs(list) do
                if #options < limit and not excluded[row.Name] then options[#options + 1] = row end
            end
        end
        return { StoreOptions = options }
    end
    local nativeRoom = { Name = "F_PostBoss01" }
    local priorRun = _G.CurrentRun
    _G.CurrentRun = { CurrentRoom = nativeRoom }
    local first, second, third, extra
    local ok, failure = pcall(function()
        first = callbacks.FillInShopOptions(nil, {}, nativeFill, storeData())
        callbacks.RerollStore(nil, {}, function()
            local args = storeData()
            args.ExclusionNames = { "LastStandShopItem", "TemporaryMoveSpeedTrait" }
            second = callbacks.FillInShopOptions(nil, {}, nativeFill, args)
        end, {}, {})
        callbacks.RerollStore(nil, {}, function()
            third = callbacks.FillInShopOptions(nil, {}, nativeFill, storeData())
        end, {}, {})
        callbacks.RerollStore(nil, {}, function()
            extra = callbacks.FillInShopOptions(nil, {}, nativeFill, storeData())
        end, {}, {})
    end)
    _G.CurrentRun = priorRun
    if not ok then error(failure, 0) end
    for index, offer in ipairs(initial) do
        lu.assertEquals(first.StoreOptions[index].Name, offer.offerKey)
        lu.assertEquals(first.StoreOptions[index].__runPlannerGenerationKey, offer.generationKey)
    end
    -- The pinned right slot keeps its position; the other slots are native rows, also
    -- for a slot bought earlier, which native blanks after the fill.
    lu.assertEquals(#second.StoreOptions, 3)
    lu.assertEquals(second.StoreOptions[1].Name, "HealDropRange")
    lu.assertNil(second.StoreOptions[1].__runPlannerGenerationKey)
    lu.assertEquals(second.StoreOptions[2].Name, "TemporaryDiscountTrait")
    lu.assertEquals(second.StoreOptions[3].Name, "LastStandShopItem")
    lu.assertEquals(second.StoreOptions[3].__runPlannerGenerationKey, "r1:secondRight")
    -- The pinned fill drops the planned name from the native exclusion; the filler excludes it.
    lu.assertEquals(fills[2], { maxOffers = 1, exclusions = { "TemporaryMoveSpeedTrait" } })
    lu.assertEquals(fills[3], { maxOffers = 2,
        exclusions = { "TemporaryMoveSpeedTrait", "LastStandShopItem" } })
    -- An unpinned roll and a reroll beyond the plan stay native.
    lu.assertEquals(#fills, 5)
    lu.assertNil(third.StoreOptions[3].__runPlannerGenerationKey)
    lu.assertNil(extra.StoreOptions[3].__runPlannerGenerationKey)
    lu.assertEquals(mismatches, { { "screen-reroll", 2, 3 } })
end

-- Drives the generated empty-Survival fixture through FillInShopOptions; `probeResult`
-- is what native returns when asked about the planned-empty group.
local function emptyGroupShop(probeResult, fixtureName)
    local fixtures = require("tests/harness/fixture_loader")
    local protocol = require("mods.protocol.decoder")
    local plan = assert(protocol.decode(fixtures.decode((fixtureName or "underworld-fghi-empty-shop-group")
        .. ".execution.json")))
    local shop
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.id == "golden-i-preboss" then shop = occurrence.overview.shop end
    end
    lu.assertNotNil(shop)
    local module, _, callbacks = capture()
    local active = opaque({ occurrence = { id = "golden-i-preboss", overview = { shop = shop } } },
        function() return nil end)
    local session = stub()
    session.current = function() return active end
    session.diagnostic = runtimeSession.diagnostic
    local state = { state = "synchronized", diagnostics = {} }
    attachFeatureHooks(module, session, function() return state end, function() end, session)

    -- StoreData.I_WorldShop: five native groups; the published plan leaves one empty.
    local probes = 0
    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        local groups = args.StoreData.GroupsOf
        if groups[1].Offers == math.huge then
            probes = probes + 1
            lu.assertEquals(#groups, 1)
            lu.assertFalse(groups[1].WeightedList)
            return { StoreOptions = probeResult }
        end
        local options = {}
        for _, group in ipairs(groups) do
            lu.assertEquals(group.Offers, 1)
            options[#options + 1] = group.OptionsData[1]
        end
        return { StoreOptions = options }
    end, { StoreData = { GroupsOf = {
        { Offers = 1, OptionsData = { { Name = "BoostedRandomLoot" }, { Name = "StackUpgradeBig" } } },
        { Offers = 1, OptionsData = { { Name = "RandomLoot" }, { Name = "MaxHealthDrop" } } },
        { Offers = 1, WeightedList = true, OptionsData = { { Name = "HealBigDrop" }, { Name = "ArmorBigBoost" } } },
        { Offers = 1, OptionsData = { { Name = "MaxManaDropBig" }, { Name = "MaxHealthDropBig" } } },
        { Offers = 1, OptionsData = { { Name = "CardUpgradePointsDrop" }, { Name = "CharonPointsDrop" } } },
    } } })
    lu.assertEquals(probes, 1)
    return generated, shop, state
end

function TestFeatureInteractionHooks.testEmptyMiddleWorldShopGroupBindsLaterPurchaseToItsCompactNativeItem()
    local generated, shop, state = emptyGroupShop({})
    lu.assertEquals(#generated.StoreOptions, 4)
    local names = {}
    for index, option in ipairs(generated.StoreOptions) do names[index] = option.Name end
    lu.assertEquals(names, { "StackUpgradeBig", "MaxHealthDrop", "MaxHealthDropBig", "CardUpgradePointsDrop" })
    local bought = generated.StoreOptions[3]
    lu.assertEquals(bought.__runPlannerOfferKey, "PremiumProgress")
    lu.assertEquals(bought.__runPlannerTransactionOwner, shop.offers[3].transactionOwner)
    lu.assertNotNil(bought.__runPlannerTransactionOwner)
    for index, option in ipairs(generated.StoreOptions) do
        if index ~= 3 then lu.assertNil(option.__runPlannerTransactionOwner) end
    end
    lu.assertEquals(state.diagnostics, {})
end

function TestFeatureInteractionHooks.testFreshTrailingEmptyWorldShopGroupLeavesFourItems()
    local generated, shop, state = emptyGroupShop({}, "fresh-file-fghi")
    lu.assertEquals(#shop.offers, 4)
    lu.assertEquals(shop.offers[4].profileSlotIndex, 3)
    local names = {}
    for index, option in ipairs(generated.StoreOptions) do names[index] = option.Name end
    lu.assertEquals(names, { "StackUpgradeBig", "MaxHealthDrop", "HealBigDrop", "MaxHealthDropBig" })
    lu.assertEquals(state.diagnostics, {})
end

function TestFeatureInteractionHooks.testPlannedEmptyShopGroupThatNativeCanFillIsDiagnostic()
    local generated, _, state = emptyGroupShop({ { Name = "HealBigDrop" } })
    lu.assertEquals(#generated.StoreOptions, 4)
    lu.assertEquals(#state.diagnostics, 1)
    lu.assertEquals(state.diagnostics[1].checkpoint, "shop-empty-group")
    lu.assertEquals(state.diagnostics[1].observed, { expected = 0, observed = 1 })
    lu.assertEquals(state.state, "synchronized")
end

function TestFeatureInteractionHooks.testWorldShopRejectsAPartiallyPublishedNativeGroup()
    local module, _, callbacks = capture()
    local active = opaque({ occurrence = { id = "shop", overview = { shop = { offers = {
        { offerKey = "MixedProgress1", profileSlotIndex = 0, optionKey = "BlindBoxLoot" },
    } } } } }, function() return nil end)
    local session = stub()
    session.current = function() return active end
    session.diagnostic = runtimeSession.diagnostic
    local state = { state = "synchronized", diagnostics = {} }
    attachFeatureHooks(module, session, function() return state end, function() end, session)
    callbacks.FillInShopOptions(nil, {}, function() return { StoreOptions = {} } end, { StoreData = { GroupsOf = {
        { Offers = 2, OptionsData = { { Name = "BlindBoxLoot" }, { Name = "RandomLoot" } } },
    } } })
    lu.assertEquals(state.diagnostics[1].checkpoint, "shop-inventory-offer")
end

function TestFeatureInteractionHooks.testWorldShopInventoryKeepsEachPublishedSlotInsideItsNativeQGroup()
    local module, _, callbacks = capture()
    local expected = {
        { offerKey = "MixedProgress1", profileSlotIndex = 0, transactionOwner = "shop:boosted", optionKey = "BoostedRandomLoot",
            source = "HeraUpgrade" },
        { offerKey = "MixedProgress2", profileSlotIndex = 1, optionKey = "BlindBoxLoot" },
        { offerKey = "LargeSurvival", profileSlotIndex = 2, optionKey = "ArmorBigBoost" },
        { offerKey = "Survival", profileSlotIndex = 3, optionKey = "ArmorBigBoost" },
        { offerKey = "PremiumProgress", profileSlotIndex = 4, optionKey = "MaxHealthDropBig" },
        { offerKey = "MetaProgress", profileSlotIndex = 5, optionKey = "CardUpgradePointsDrop" },
    }
    local active = opaque({ occurrence = { overview = { shop = { offers = expected } } } }, function()
        return nil
    end)
    local session = stub()
    session.current = function() return active end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        local options = {}
        for _, group in ipairs(args.StoreData.GroupsOf) do
            lu.assertEquals(group.Offers, 1)
            lu.assertEquals(#group.OptionsData, 1)
            for _, option in ipairs(group.OptionsData or {}) do
                if option.Name == "BoostedRandomLoot" then
                    options[#options + 1] = {
                        Name = "RandomLoot",
                        Args = {
                            AddBoostedAnimation = true,
                            BoonRaritiesOverride = { Rare = 0.9 },
                            ForceLootName = callbacks.GetEligibleInteractedGod(nil, {}, function()
                                error("published source was not supplied")
                            end),
                        },
                    }
                else
                    options[#options + 1] = option
                end
            end
        end
        return { StoreOptions = options }
    end, { StoreData = { GroupsOf = {
        { Offers = 2, WeightedList = true, OptionsData = {
            { Name = "BlindBoxLoot" }, { Name = "BoostedRandomLoot" },
            { Name = "MaxHealthDrop" },
        } },
        { Offers = 1, OptionsData = { { Name = "HealBigDrop" }, { Name = "ArmorBigBoost" } } },
        { Offers = 1, OptionsData = { { Name = "ArmorBigBoost" }, { Name = "LastStandDrop" } } },
        { Offers = 1, WeightedList = true, OptionsData = {
            { Name = "BoostedRandomLoot" }, { Name = "MaxHealthDropBig" },
        } },
        { Offers = 1, OptionsData = { { Name = "CardUpgradePointsDrop" }, { Name = "CharonPointsDrop" } } },
    } } })

    lu.assertEquals(#generated.StoreOptions, #expected)
    for index, offer in ipairs(expected) do
        lu.assertEquals(generated.StoreOptions[index].Name,
            offer.optionKey == "BoostedRandomLoot" and "RandomLoot" or offer.optionKey)
        if offer.optionKey == "BoostedRandomLoot" then
            lu.assertTrue(generated.StoreOptions[index].Args.AddBoostedAnimation)
            lu.assertEquals(generated.StoreOptions[index].Args.ForceLootName, "HeraUpgrade")
        end
        lu.assertEquals(generated.StoreOptions[index].__runPlannerOfferKey, offer.offerKey)
        lu.assertTrue(generated.StoreOptions[index].__runPlannerWorldShop)
        lu.assertEquals(generated.StoreOptions[index].__runPlannerTransactionOwner, offer.transactionOwner)
    end
end

function TestFeatureInteractionHooks.testWorldShopWorldItemsBindOnlyTheirStampedTransactionOwners()
    local module, _, callbacks = capture()
    local normal = {
        owner = "normal", sourceOwner = "shop:normal", kind = "acquisition",
        roles = { {
            role = "self", gameName = "RandomLoot",
            traitOffer = { options = { { key = "ApolloWeaponBoon", rarity = "Common" } } },
        } },
    }
    local boosted = {
        owner = "boosted", sourceOwner = "shop:boosted", kind = "acquisition",
        roles = { {
            role = "self", gameName = "RandomLoot",
            traitOffer = { options = { { key = "ApolloWeaponBoon", rarity = "Heroic" } } },
        } },
    }
    local genericLookups, nativeCalls = 0, 0
    local active = opaque({ occurrence = { overview = { shop = { offers = {
        { offerKey = "normal", profileSlotIndex = 0, transactionOwner = normal.owner, optionKey = "RandomLoot" },
        { offerKey = "boosted", profileSlotIndex = 1, transactionOwner = boosted.owner, optionKey = "BoostedRandomLoot" },
    } } } } }, function(contact)
        if contact.kind == "owner" and contact.owner == normal.owner then
            return { transaction = normal }
        end
        if contact.kind == "owner" and contact.owner == boosted.owner then
            return { transaction = boosted }
        end
        if contact.kind == "materialized" and contact.source and contact.source.transaction == normal then
            return { transaction = normal, detail = normal.roles[1] }
        end
        if contact.kind == "materialized" and contact.source and contact.source.transaction == boosted then
            return { transaction = boosted, detail = boosted.roles[1] }
        end
        if contact.kind == "offer" then genericLookups = genericLookups + 1 end
    end)
    local session = stub()
    session.current = function() return active end
    attachFeatureHooks(module, session, function() return {} end, function() end, session)

    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        return { StoreOptions = {
            args.StoreData.GroupsOf[1].OptionsData[1],
            {
                Name = "RandomLoot",
                Args = args.StoreData.GroupsOf[2].OptionsData[1].Args,
            },
        } }
    end, { StoreData = { GroupsOf = { { Offers = 2, OptionsData = {
        { Name = "RandomLoot" },
        { Name = "BoostedRandomLoot", Args = { AddBoostedAnimation = true, BoonRaritiesOverride = { Rare = 1 } } },
    } } } } })
    lu.assertTrue(generated.StoreOptions[1].__runPlannerWorldShop)
    lu.assertEquals(generated.StoreOptions[1].__runPlannerTransactionOwner, normal.owner)
    lu.assertTrue(generated.StoreOptions[2].__runPlannerWorldShop)
    lu.assertEquals(generated.StoreOptions[2].__runPlannerTransactionOwner, boosted.owner)

    local priorRun = _G.CurrentRun
    _G.CurrentRun = { CurrentRoom = { Store = { StoreOptions = generated.StoreOptions } } }
    local screen = { Components = {} }
    callbacks.CreateStoreButtons(nil, {}, function(value)
        for index, option in ipairs(generated.StoreOptions) do
            value.Components["PurchaseButton" .. index] = { Data = { Name = option.Name } }
        end
    end, screen)
    _G.CurrentRun = priorRun
    lu.assertTrue(screen.Components.PurchaseButton1.Data.__runPlannerWorldShop)
    lu.assertEquals(screen.Components.PurchaseButton1.Data.__runPlannerTransactionOwner, normal.owner)
    lu.assertTrue(screen.Components.PurchaseButton2.Data.__runPlannerWorldShop)
    lu.assertEquals(screen.Components.PurchaseButton2.Data.__runPlannerTransactionOwner, boosted.owner)

    local boostedNative = callbacks.SpawnStoreItemInWorld(nil, {}, function()
        nativeCalls = nativeCalls + 1
        return { Name = "RandomLoot" }
    end, screen.Components.PurchaseButton2.Data, nil)
    local normalNative = callbacks.SpawnStoreItemInWorld(nil, {}, function()
        nativeCalls = nativeCalls + 1
        return { Name = "RandomLoot" }
    end, screen.Components.PurchaseButton1.Data, nil)
    lu.assertNotNil(active.bindingFor(boostedNative))
    lu.assertEquals(fakePayload(active.bindingFor(boostedNative)).transaction, boosted)
    lu.assertEquals(fakePayload(active.bindingFor(normalNative)).transaction, normal)
    lu.assertEquals(fakePayload(active.bindingFor(boostedNative)).detail.traitOffer.options[1].rarity, "Heroic")
    lu.assertEquals(fakePayload(active.bindingFor(normalNative)).detail.traitOffer.options[1].rarity, "Common")

    local unplannedNative = callbacks.SpawnStoreItemInWorld(nil, {}, function()
        nativeCalls = nativeCalls + 1
        return { Name = "RandomLoot" }
    end, {
        Name = "RandomLoot", __runPlannerOfferKey = "normal", __runPlannerWorldShop = true,
    }, nil)
    lu.assertNil(active.bindingFor(unplannedNative))
    lu.assertEquals(genericLookups, 0)
    lu.assertEquals(nativeCalls, 3)
end

function TestFeatureInteractionHooks.testBlockedStampedWorldShopOwnerReachesNativeTraitHookWithoutPeerRebinding()
    local module, _, callbacks = capture()
    local normal = {
        owner = "normal", sourceOwner = "shop:normal", kind = "acquisition",
        window = { kind = "standard", phase = "beforeCombat" },
        roles = { {
            role = "self", disposition = "normal", lifecyclePoint = "pickup", gameName = "RandomLoot",
            traitOffer = { kind = "traits", giver = "Apollo", selected = "option1", options = {
                { key = "ApolloAttack" }, { key = "ApolloSpecial" }, { key = "ApolloCast" },
            } },
        } },
    }
    local boosted = {
        owner = "boosted", sourceOwner = "shop:boosted", kind = "acquisition",
        window = { kind = "standard", phase = "beforeCombat" }, roles = normal.roles,
    }
    local occurrence = {
        id = "shop", overview = { shop = { offers = {
            { offerKey = "normal", profileSlotIndex = 0, optionKey = "RandomLoot" },
            { offerKey = "boosted", profileSlotIndex = 1, optionKey = "BoostedRandomLoot", transactionOwner = boosted.owner },
        } } },
        transactionsByOwner = { normal = normal, boosted = boosted },
        timeline = {
            transactions = { normal, boosted },
            dependencies = { { owner = "boosted", afterOwner = "normal" } }, obligations = {},
        },
    }
    local plan = { occurrencesById = { shop = occurrence } }
    local mismatches = {}
    local room = roomCoordinatorModule.new(plan, function(errorValue)
        mismatches[#mismatches + 1] = errorValue
    end)
    local state = { state = "synchronized", plan = plan, room = room }
    local active = assert(roomCoordinatorModule.enter(state, occurrence))
    local session = {
        current = roomCoordinatorModule.current, peek = roomCoordinatorModule.peek,
        bind = roomCoordinatorModule.bind, bound = roomCoordinatorModule.bound,
        begin = roomCoordinatorModule.begin, resolve = roomCoordinatorModule.resolve,
        claimReady = roomCoordinatorModule.claimReady, mismatch = function() end,
    }
    attachFeatureHooks(module, session, function() return state end, function() end, roomCoordinatorModule)
    traitAcquisitions.attach(module, session, function() return state end,
        function() end, roomCoordinatorModule, traitSeaStar, nil, rowOptions)

    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        return { StoreOptions = {
            args.StoreData.GroupsOf[1].OptionsData[1],
            { Name = "RandomLoot", Args = args.StoreData.GroupsOf[2].OptionsData[1].Args },
        } }
    end, { StoreData = { GroupsOf = { { Offers = 2, OptionsData = {
        { Name = "RandomLoot" },
        { Name = "BoostedRandomLoot", Args = { AddBoostedAnimation = true, BoonRaritiesOverride = { Rare = 1 } } },
    } } } } })
    lu.assertTrue(generated.StoreOptions[2].__runPlannerWorldShop)
    lu.assertEquals(generated.StoreOptions[2].__runPlannerTransactionOwner, "boosted")

    local nativeCalls = 0
    local native = callbacks.SpawnStoreItemInWorld(nil, {}, function()
        return { Name = "RandomLoot", GodLoot = true }
    end, generated.StoreOptions[2], nil)
    local handle = active._timeline.nativeHandles[native]
    lu.assertNotNil(handle)
    lu.assertEquals(active._timeline.handles[handle].transaction.owner, "boosted")

    callbacks.HandleLootPickup(nil, {}, function()
        nativeCalls = nativeCalls + 1
    end, {}, native, {})
    lu.assertEquals(nativeCalls, 1)
    lu.assertEquals(#mismatches, 1)
    lu.assertEquals(mismatches[1].checkpoint, "transaction-prerequisite")
    lu.assertEquals(mismatches[1].observed, "boosted")
    lu.assertNil(active._timeline.completedOwners.normal)
    lu.assertNil(active._timeline.completedOwners.boosted)
end



-- The pedestal is a Preboss feature: the boon form has no Shop, the Shop form keeps its own offers.
function TestFeatureInteractionHooks.testInfernalContractUsesThePublishedFreePedestalInventory()
    local sourceOwner = "acquisition-owner"
    local pedestal = { sourceOwner = sourceOwner, rewardType = "BlindBoxLoot" }
    for _, overview in ipairs({
        { infernalContractPedestal = pedestal },
        { shop = { profileKey = "PreBossShop", offers = {} }, infernalContractPedestal = pedestal },
    }) do
        local module, _, callbacks = capture()
        local active = opaque({ occurrence = { overview = overview } }, function(_contact)
            return nil
        end)
        local session = stub()
        session.current = function() return active end
        attachFeatureHooks(module, session, function() return {} end, function() end, session)

        local priorRun = _G.CurrentRun
        _G.CurrentRun = { CurrentRoom = {} }
        callbacks.SpawnZagContractRewards(nil, {}, function()
            local generated = callbacks.FillInShopOptions(nil, {}, function(args)
                return { StoreOptions = { args.StoreData.GroupsOf[1].OptionsData[1] } }
            end, { StoreData = { GroupsOf = { { OptionsData = {
                { Name = "MetaCurrencyDrop" }, { Name = "BlindBoxLoot" },
            } } } } })
            lu.assertEquals(generated.StoreOptions[1].Name, "BlindBoxLoot")
            lu.assertEquals(generated.StoreOptions[1].__runPlannerContractSourceOwner, sourceOwner)
            callbacks.SpawnStoreItemInWorld(nil, {}, function() return { ObjectId = 15 } end,
                generated.StoreOptions[1], nil)
        end, {}, {})
        _G.CurrentRun = priorRun
    end
end

function TestFeatureInteractionHooks.testPoolInstallsEachRerollsPinsAndAFurtherRerollLeavesThePlan()
    local module, _, callbacks = capture()
    local state = { state = "synchronized" }
    local mismatches = {}
    local occurrence = { overview = { purgingPool = {
        traits = {
            { slotKey = "left", traitKey = "B" }, { slotKey = "middle", traitKey = "C" },
            { slotKey = "right", traitKey = "A" },
        },
        rerolls = {
            { rollKey = "r1", traits = { { slotKey = "left", traitKey = "C" }, { slotKey = "middle", traitKey = "A" } } },
            { rollKey = "r2", traits = {} },
        } } } }
    require("mods.room.features.inventory.purging_pool_hooks").attach(module, {
        diagnostic = function() error("unexpected diagnostic") end,
        mismatch = function(_, checkpoint, expected, observed)
            mismatches[#mismatches + 1] = { checkpoint, expected, observed }
        end,
    }, function() return state end, function() end, { occurrence = function() return occurrence end })
    local native = { __runPlannerExecutionRoomId = "pool", SellTraitShop = {} }
    local priorRun, priorValues = _G.CurrentRun, _G.GenerateSellTraitValues
    _G.CurrentRun = { CurrentRoom = native }
    local values = { A = 10, B = 20, C = 30 }
    _G.GenerateSellTraitValues = function(target)
        target.SellValues = {}
        for name, value in pairs(values) do target.SellValues[name] = { Name = name, Value = value } end
    end
    -- A native redraw of the current traits; it may exclude one earlier row.
    local function nativeReroll(rows)
        return function()
            native.SellValues, native.SellOptions = {}, {}
            for _, name in ipairs(rows) do
                native.SellOptions[#native.SellOptions + 1] = { Name = name, Value = values[name] }
            end
            callbacks.CreateSellButtons(nil, {}, function() end, {})
        end
    end
    local ok, failure = pcall(function()
        openPool(callbacks, native, function()
            native.SellValues, native.SellOptions = {}, { { Name = "C", Value = 30 } }
        end)
        lu.assertEquals(native.SellOptions, {
            { Name = "B", Value = 20 }, { Name = "C", Value = 30 }, { Name = "A", Value = 10 },
        })
        -- After selling B, the reroll installs its published list.
        values.B = nil
        callbacks.SellTraitScreenReroll(nil, {}, nativeReroll({ "A", "C" }), {})
        lu.assertEquals(native.SellOptions, { { Name = "C", Value = 30 }, { Name = "A", Value = 10 } })
        lu.assertEquals(native.__runPlannerPoolRollsHandled, { [0] = true, [1] = true })
        -- With every boon sold, an empty published roll matches the empty live set.
        values.A, values.C = nil, nil
        callbacks.SellTraitScreenReroll(nil, {}, nativeReroll({}), {})
        lu.assertEquals(native.SellOptions, {})
        lu.assertEquals(mismatches, {})
        -- Reopening keeps the shown list.
        openPool(callbacks, native)
        lu.assertEquals(native.SellOptions, {})
        values.A = 10
        callbacks.SellTraitScreenReroll(nil, {}, nativeReroll({ "A" }), {})
        lu.assertEquals(native.SellOptions, { { Name = "A", Value = 10 } })
        lu.assertEquals(mismatches, { { "screen-reroll", 2, 3 } })
    end)
    _G.CurrentRun, _G.GenerateSellTraitValues = priorRun, priorValues
    if not ok then error(failure, 0) end
end
