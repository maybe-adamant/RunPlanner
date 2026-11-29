-- luacheck: globals TestOrdinaryTraits
local lu = require("luaunit")
local json = require("mods.protocol.json")
local ordinary = require("mods.room.timeline.acquisitions.traits.ordinary")
local seaStar = require("mods.room.timeline.acquisitions.sea_star").create()
local hooks = require("mods.room.timeline.acquisitions.traits.hooks")
local traitSupport = require("tests.room.ordinary_trait_support")
local rowOptions = require("mods.room.timeline.acquisitions.traits.row_options")
local stubRowOptions = {
    rowLevel = function(level)
        if level == nil then return nil end
        return "row-" .. tostring(level)
    end,
    eagerInstall = true,
}
local nativeGame = require("tests.harness.native_game")

TestOrdinaryTraits = {}

function TestOrdinaryTraits:setUp()
    self.restoreNative = nativeGame.install({
        TraitData = nativeGame.anyTraitDeclarations(),
        IsTraitEligible = nativeGame.alwaysEligible,
    })
end

function TestOrdinaryTraits:tearDown()
    self.restoreNative()
end

local function payload(offer, disposition)
    return traitSupport.payload(offer, disposition)
end

local attached = traitSupport.attached

function TestOrdinaryTraits.testInstallsBaseRarityAndFinalEffectiveLevelOnNativeCarriers()
    local row = payload({
        kind = "traits", selected = "option1", options = {
            { key = "ApolloAttack", baseRarity = "Common", rarity = "Rare", effectiveLevel = 4 },
            { key = "ApolloSpecial", rarity = "Epic" },
        },
    })
    local loot = { GodLoot = true, UpgradeOptions = { { Type = "Trait", Native = true } } }
    lu.assertTrue(ordinary.install(row, loot, rowOptions))
    lu.assertEquals(loot.UpgradeOptions[1].ItemName, "ApolloAttack")
    lu.assertEquals(loot.UpgradeOptions[1].Rarity, "Common")
    lu.assertEquals(loot.UpgradeOptions[1].StackNum, 4)
    lu.assertTrue(loot.UpgradeOptions[1].Native)
end

function TestOrdinaryTraits.testRowLevelUsesTheSuppliedAdapter()
    local row = payload({
        kind = "traits", selected = "option1", options = {
            { key = "ApolloAttack", rarity = "Common", effectiveLevel = 4 },
            { key = "ApolloSpecial", rarity = "Common" },
        },
    })
    local loot = { GodLoot = true, UpgradeOptions = {} }
    lu.assertTrue(ordinary.install(row, loot, stubRowOptions))
    lu.assertEquals(loot.UpgradeOptions[1].StackNum, "row-4")
    lu.assertNil(loot.UpgradeOptions[2].StackNum)
end

function TestOrdinaryTraits.testRejectedIdentitySurvivesNativeReorder()
    local row = payload({
        kind = "traits", selected = "option1", rejected = "option2", options = {
            { key = "ApolloAttack" }, { key = "ApolloCast" }, { key = "ApolloSpecial" },
        },
    })
    local loot = { UpgradeOptions = { { ItemName = "ApolloCast" }, { ItemName = "ApolloAttack" } } }
    local screen = { BlockedIndexes = {} }
    ordinary.alignRejected(row, screen, loot)
    lu.assertEquals(screen.BlockedIndexes, { 1 })
end

function TestOrdinaryTraits.testFallbackGoldHasItsOwnExactTerminal()
    local row = payload({ kind = "fallbackGold", giver = "Hermes" })
    lu.assertEquals(ordinary.selectedKey(row), "FallbackGold")
end

function TestOrdinaryTraits.testHammerAndHermesAreOrdinaryNativeCarriers()
    lu.assertTrue(ordinary.isCarrier({ Name = "WeaponUpgrade" }, { kind = "traits", options = {} }))
    lu.assertTrue(ordinary.isCarrier({ Name = "HermesUpgrade" }, { kind = "traits", options = {} }))
    lu.assertFalse(ordinary.isCarrier({ Name = "Chaos" }, { kind = "traits", options = {} }))
end

function TestOrdinaryTraits.testPublishedNormalRoleUsesOneSourceAgnosticAcquisitionCarrier()
    for _, carrier in ipairs({
        { kind = "acquisition", lifecyclePoint = "roomRewardPickup" },
        { kind = "acquisition", lifecyclePoint = "roomRewardPickup" },
    }) do
        local role = {
            role = "self", disposition = "normal", lifecyclePoint = carrier.lifecyclePoint,
            kind = "loot", gameName = "ApolloUpgrade", traitOffer = { kind = "traits" },
        }
        lu.assertTrue(rawequal(ordinary.normalRole({ kind = carrier.kind, roles = { role } }, {
            gameName = "ApolloUpgrade",
        }), role))
    end
end

function TestOrdinaryTraits.testEncounterLootCarriersMatchOnlyTheirPublishedGiver()
    for _, witness in ipairs({
        { name = "NPC_Artemis_Field_01", giver = "Artemis" },
        { name = "NPC_Athena_01", giver = "Athena" },
        { name = "NPC_Dionysus_01", giver = "Dionysus" },
        { name = "NPC_Hades_Field_01", giver = "Hades" },
    }) do
        local transaction = {
            kind = "encounterInteraction",
            resolution = { kind = "traitOffer", offer = { kind = "traits", giver = witness.giver } },
        }
        local contact = { gameName = witness.name }
        local wrapped = { transaction = transaction }
        lu.assertTrue(ordinary.isNormalPayload(wrapped), witness.giver)
        lu.assertTrue(ordinary.isEncounterTraitOfferCarrier({ Name = witness.name }), witness.giver)
        lu.assertTrue(ordinary.encounterTraitOffer(transaction, contact), witness.giver)
        lu.assertTrue(ordinary.isCarrier({ Name = witness.name }, transaction.resolution.offer), witness.giver)
        local wrongName = witness.giver == "Artemis" and "NPC_Athena_01" or "NPC_Artemis_Field_01"
        lu.assertNil(ordinary.encounterTraitOffer(transaction, { gameName = wrongName }), witness.giver)
    end
end

local function attachEncounterOffer(giver, keys)
    local callbacks = {}
    local module = { hooks = { wrap = function(name, _, callback) callbacks[name] = callback end } }
    local state = { state = "synchronized" }
    local active = { occurrence = { overview = {} } }
    local offer = keys == nil and { kind = "fallbackGold", giver = giver } or {
        kind = "traits", giver = giver, selected = "option2",
        options = {
            { key = keys[1], rarity = "Common" },
            { key = keys[2], rarity = "Epic" },
            { key = keys[3], rarity = "Common" },
        },
    }
    local transaction = {
        owner = "encounter-offer", kind = "encounterInteraction",
        resolution = { kind = "traitOffer", offer = offer },
    }
    local handle = {}
    local payloadValue = { transaction = transaction }
    local bound = setmetatable({}, { __mode = "k" })
    local completed, mismatches = 0, {}
    local room = {
        current = function() return active end,
        bound = function(_, _, native) return bound[native] end,
        claimReady = function(_, _, contact, native, compatible)
            if compatible(transaction, contact) == nil then return nil end
            bound[native] = handle
            return handle, payloadValue
        end,
        peek = function(_, value) return value == handle and payloadValue or nil end,
        begin = function(_, value) return value == handle and payloadValue or nil end,
    }
    local session = {
        complete = function() completed = completed + 1; return true end,
        mismatch = function(_, checkpoint, expected, observed)
            mismatches[#mismatches + 1] = { checkpoint = checkpoint, expected = expected, observed = observed }
        end,
        diagnostic = function(_, checkpoint, observed)
            mismatches[#mismatches + 1] = { checkpoint = checkpoint, observed = observed }
        end,
    }
    hooks.attach(module, session, function() return state end, function() end, room, seaStar, nil,
        rowOptions)
    return callbacks, function() return completed end, mismatches
end

local function encounterLootUsesTheOrdinaryOfferLifecycle(giver, name, keys)
    local callbacks, completed, mismatches = attachEncounterOffer(giver, keys)
    local loot = {
        Name = name,
        UpgradeOptions = {
            { Type = "Trait", ItemName = "CritBonusBoon", Rarity = "Common" },
            { Type = "Trait", ItemName = "InsideCastCritBoon", Rarity = "Common" },
            { Type = "Trait", ItemName = "OmegaCastVolleyBoon", Rarity = "Common" },
        },
    }
    callbacks.HandleLootPickup(nil, {}, function(_, nativeLoot)
        callbacks.CreateBoonLootButtons(nil, {}, function(_, installed)
            lu.assertEquals(installed.UpgradeOptions, {
                { Type = "Trait", ItemName = keys[1], Rarity = "Common" },
                { Type = "Trait", ItemName = keys[2], Rarity = "Epic" },
                { Type = "Trait", ItemName = keys[3], Rarity = "Common" },
            })
        end, {}, nativeLoot, false, {})
        return callbacks.HandleUpgradeChoiceSelection(nil, {}, function() return true end,
            {}, { LootData = nativeLoot, Data = { Name = keys[2] } }, {})
    end, {}, loot, {})
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches, {})
end

function TestOrdinaryTraits.testArtemisEncounterLootUsesTheOrdinaryOfferLifecycle()
    encounterLootUsesTheOrdinaryOfferLifecycle("Artemis", "NPC_Artemis_Field_01",
        { "SupportingFireBoon", "FocusCritBoon", "DashOmegaBuffBoon" })
end

function TestOrdinaryTraits.testUnboundAthenaUsesTheOrdinaryOfferLifecycle()
    encounterLootUsesTheOrdinaryOfferLifecycle("Athena", "NPC_Athena_01",
        { "InvulnerabilityCastBoon", "RetaliateInvulnerabilityBoon", "FocusLastStandBoon" })
end

function TestOrdinaryTraits.testEncounterGodGoldIsInstalledAndItsPickCompletes()
    local callbacks, completed, mismatches = attachEncounterOffer("Athena")
    local loot = { Name = "NPC_Athena_01", UpgradeOptions = { { Type = "Trait", ItemName = "Native" } } }
    callbacks.HandleLootPickup(nil, {}, function(_, nativeLoot)
        callbacks.CreateBoonLootButtons(nil, {}, function(_, installed)
            lu.assertEquals(installed.UpgradeOptions, { { Type = "Trait", ItemName = "FallbackGold", Rarity = "Common" } })
        end, {}, nativeLoot, false, {})
        return callbacks.HandleUpgradeChoiceSelection(nil, {}, function() return true end,
            {}, { LootData = nativeLoot, Data = { Name = "FallbackGold" } }, {})
    end, {}, loot, {})
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches, {})
end

-- TraitLogic.SetTraitsOnLoot's sticky loot flags (Ordinary curse via IsRarityForcedCommon).
local function nativeRoll(rolls, ordinaryCurse)
    return function(loot, args)
        rolls[#rolls + 1] = { loot = loot, args = args }
        if ordinaryCurse and (loot.GodLoot or loot.TreatAsGodLootByShops) and not loot.BlockForceCommon then
            loot.ForceCommon = true
        elseif not loot.IgnoreTempRarityBonus then
            loot.RarityBoosted = true
        end
        loot.UpgradeOptions = {
            { Type = "Trait", ItemName = "NativeA", Rarity = "Rare" },
            { Type = "Trait", ItemName = "NativeB", Rarity = "Common" },
            { Type = "Trait", ItemName = "NativeC", Rarity = "Common" },
        }
    end
end

-- UpgradeChoiceLogic.CloseUpgradeChoiceScreen's curse and rarity-bonus use consumption.
local function nativeCloseUses(loot)
    local uses = {}
    if loot.ForceCommon and not loot.ForceCommonWithoutCurse then uses[#uses + 1] = "ForceCommon" end
    if loot.RarityBoosted and not loot.ForceCommonWithoutCurse then uses[#uses + 1] = "RarityBonus" end
    return uses
end

local athenaKeys = { "InvulnerabilityCastBoon", "RetaliateInvulnerabilityBoon", "FocusLastStandBoon" }

local function openUnrolledEncounterScreen(giver, loot, ordinaryCurse)
    local rolls = {}
    local restore = nativeGame.install({ SetTraitsOnLoot = nativeRoll(rolls, ordinaryCurse) })
    local callbacks = attachEncounterOffer(giver, athenaKeys)
    local rowsAtButtons
    callbacks.HandleLootPickup(nil, {}, function(_, nativeLoot)
        callbacks.CreateBoonLootButtons(nil, {}, function(_, installed)
            rowsAtButtons = installed.UpgradeOptions
        end, {}, nativeLoot, false, {})
    end, {}, loot, {})
    restore()
    return rolls, rowsAtButtons
end

function TestOrdinaryTraits.testUnrolledEncounterGiverTakesTheNativeRarityBoostUnderPlannedRows()
    local loot = { Name = "NPC_Athena_01", TreatAsGodLootByShops = true }
    local rolls, rows = openUnrolledEncounterScreen("Athena", loot)
    lu.assertEquals(#rolls, 1)
    lu.assertTrue(rawequal(rolls[1].loot, loot))
    lu.assertNil(rolls[1].args)
    lu.assertEquals(rows, {
        { Type = "Trait", ItemName = athenaKeys[1], Rarity = "Common" },
        { Type = "Trait", ItemName = athenaKeys[2], Rarity = "Epic" },
        { Type = "Trait", ItemName = athenaKeys[3], Rarity = "Common" },
    })
    lu.assertEquals(nativeCloseUses(loot), { "RarityBonus" })
end

function TestOrdinaryTraits.testUnrolledEncounterGiverTakesTheNativeOrdinaryCurse()
    local loot = { Name = "NPC_Athena_01", TreatAsGodLootByShops = true }
    local rolls, rows = openUnrolledEncounterScreen("Athena", loot, true)
    lu.assertEquals(#rolls, 1)
    lu.assertEquals(rows[2].ItemName, athenaKeys[2])
    lu.assertEquals(nativeCloseUses(loot), { "ForceCommon" })
end

function TestOrdinaryTraits.testHadesEncounterRollKeepsItsNativeExemptions()
    local loot = {
        Name = "NPC_Hades_Field_01", TreatAsGodLootByShops = true, IgnoreRestrictBoonChoices = true,
        IgnoreTempRarityBonus = true, BlockForceCommon = true,
    }
    local rolls, rows = openUnrolledEncounterScreen("Hades", loot, true)
    lu.assertEquals(#rolls, 1)
    lu.assertEquals(rows[1].ItemName, athenaKeys[1])
    lu.assertEquals(nativeCloseUses(loot), {})
end

function TestOrdinaryTraits.testSpawnRolledGodLootIsNotRerolled()
    local rolls = {}
    local restore = nativeGame.install({ SetTraitsOnLoot = nativeRoll(rolls) })
    local callbacks = attached()
    local loot = {
        GodLoot = true, Name = "ApolloUpgrade", RarityBoosted = true,
        UpgradeOptions = { { Type = "Trait", ItemName = "NativeA", Rarity = "Epic" } },
    }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, false, {})
    restore()
    lu.assertEquals(rolls, {})
    lu.assertEquals(loot.UpgradeOptions, { { Type = "Trait", ItemName = "ApolloAttack", Rarity = "Rare" } })
    lu.assertEquals(nativeCloseUses(loot), { "RarityBonus" })
end

function TestOrdinaryTraits.testAthenaClaimRequiresDependenciesButNotItsAuthoredWindow()
    local timeline = require("mods.room.timeline.session")
    local transaction = {
        owner = "athena", kind = "encounterInteraction", phaseKey = "Cage02",
        window = { kind = "encounterEnd", phaseKey = "Cage02" },
        resolution = { kind = "traitOffer", offer = { giver = "Athena", kind = "traits", options = {} } },
    }
    local function session()
        return timeline.new({
            transactionsByOwner = { athena = transaction },
            timeline = { transactions = { transaction },
                dependencies = { { owner = "athena", afterOwner = "earlier" } }, obligations = {} },
        })
    end
    local native = { Name = "NPC_Athena_01" }
    local contact = { kind = "encounterTraitOffer", gameName = native.Name }
    local function claim(active)
        return timeline.claimReady(active, contact, native, ordinary.encounterTraitOffer)
    end
    local early = session()
    lu.assertNil(claim(early))
    lu.assertEquals(early.firstMismatch, {
        checkpoint = "transaction-prerequisite", expected = "earlier", observed = "athena",
    })
    local active = session()
    active.completedOwners.earlier = true
    local handle = claim(active)
    lu.assertNotNil(handle)
    lu.assertEquals(timeline.bound(active, native), handle)
end

function TestOrdinaryTraits.testOlympianHermesAndHammerShareTheNativeRowContract()
    local row = payload({ kind = "traits", selected = "option1", options = {
        { key = "Chosen", baseRarity = "Common", rarity = "Rare" },
    } })
    for _, loot in ipairs({
        { GodLoot = true, Name = "ApolloUpgrade", UpgradeOptions = {} },
        { Name = "HermesUpgrade", UpgradeOptions = {} },
        { Name = "WeaponUpgrade", UpgradeOptions = {} },
    }) do
        lu.assertTrue(ordinary.isCarrier(loot, ordinary.offer(row)))
        lu.assertTrue(ordinary.install(row, loot, rowOptions))
        lu.assertEquals(loot.UpgradeOptions[1].ItemName, "Chosen")
        lu.assertEquals(loot.UpgradeOptions[1].Rarity, "Common")
    end
end

function TestOrdinaryTraits.testFailedUseLootHasNoC1BeginAndPickupBeginsTheBoundOwner()
    local callbacks, begins = attached()
    lu.assertNil(callbacks.UseLoot)
    lu.assertEquals(begins(), 0)
    local loot = { GodLoot = true, Name = "ApolloUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        local created = callbacks.CreateLoot(nil, {}, function() return loot end, {})
        callbacks.HandleLootPickup(nil, {}, function() return true end, {}, created, {})
        return created
    end, {}, {})
    lu.assertEquals(begins(), 1)
    callbacks.HandleLootPickup(nil, {}, function() return true end, {}, { GodLoot = true, Name = "ApolloUpgrade" }, {})
    lu.assertEquals(begins(), 1)
end

function TestOrdinaryTraits.testArtificerDispositionDoesNotEnterTheOrdinaryAdapter()
    local callbacks, begins = attached({
        kind = "traits", selected = "option1", options = { { key = "ApolloAttack", rarity = "Rare" } },
    }, "artificer")
    local loot = { GodLoot = true, Name = "ApolloUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.HandleLootPickup(nil, {}, function() return true end, {}, loot, {})
    lu.assertEquals(begins(), 0)
end

function TestOrdinaryTraits.testMissingDispositionDoesNotEnterTheOrdinaryAdapter()
    local offer = { kind = "traits", selected = "option1", options = { { key = "ApolloAttack" } } }
    lu.assertFalse(ordinary.isNormalPayload({ detail = { traitOffer = offer } }))
    lu.assertNil(ordinary.offer({ detail = { traitOffer = offer } }))
end

function TestOrdinaryTraits.testUnboundHammerCarriersUsePublishedReadyOrderWithoutSourceProvenance()
    local callbacks = {}
    local module = { hooks = { wrap = function(name, _, callback) callbacks[name] = callback end } }
    local state = { state = "synchronized" }
    local active = { occurrence = { overview = {} } }
    local offer = { kind = "traits", selected = "option1", options = { { key = "ApolloAttack" } } }
    local rows, handles = {}, {}
    for index, owner in ipairs({ "child-a", "child-b" }) do
        local detail = {
            role = "self", disposition = "normal", lifecyclePoint = "roomRewardPickup",
            kind = "loot", gameName = "WeaponUpgrade", traitOffer = offer,
        }
        rows[index] = { transaction = { owner = owner, kind = "acquisition", roles = { detail } }, detail = detail }
        handles[index] = {}
    end
    local nativeHandles, claimed, begins, completions, completedHandles = {}, {}, 0, {}, {}
    local room = {
        current = function() return active end,
        bound = function(_, _, native) return nativeHandles[native] end,
        claimReady = function(_, _, contact, native, compatible)
            for index, row in ipairs(rows) do
                if not claimed[index] and compatible(row.transaction, contact) ~= nil then
                    claimed[index] = true
                    nativeHandles[native] = handles[index]
                    return handles[index], row
                end
            end
        end,
        peek = function(_, handle)
            for index, value in ipairs(handles) do if value == handle then return rows[index] end end
        end,
        begin = function(_, handle)
            if completedHandles[handle] then return nil end
            begins = begins + 1
            for index, value in ipairs(handles) do if value == handle then return rows[index] end end
        end,
    }
    local session = {
        complete = function(_, handle)
            completedHandles[handle] = true
            completions[#completions + 1] = { handle = handle }
        end,
    }
    hooks.attach(module, session, function() return state end, function() end, room, seaStar, nil,
        rowOptions)

    local priorRun = _G.CurrentRun
    _G.CurrentRun = { Hero = { Traits = { { Name = "ApolloAttack" } } } }
    local firstPhysical = { Name = "WeaponUpgrade", UpgradeOptions = {} }
    local secondPhysical = { Name = "WeaponUpgrade", UpgradeOptions = {} }
    for _, loot in ipairs({ secondPhysical, firstPhysical }) do
        callbacks.HandleLootPickup(nil, {}, function() return true end, {}, loot, {})
        callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, false, {})
        callbacks.HandleUpgradeChoiceSelection(nil, {}, function() return true end, {}, {
            LootData = loot, Data = { Name = "ApolloAttack" },
        }, {})
    end
    _G.CurrentRun = priorRun

    lu.assertEquals(nativeHandles[secondPhysical], handles[1])
    lu.assertEquals(nativeHandles[firstPhysical], handles[2])
    lu.assertEquals(completions, {
        { handle = handles[1] }, { handle = handles[2] },
    })
    lu.assertEquals(begins, 4)
end

function TestOrdinaryTraits.testRerollDoesNotReinstallFrozenOffer()
    local callbacks = attached()
    local loot = { GodLoot = true, Name = "ApolloUpgrade", UpgradeOptions = { { ItemName = "Native" } } }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, true, {})
    lu.assertEquals(loot.UpgradeOptions[1].ItemName, "Native")
end

-- A published row native would not offer stops the plan before its rows install.
function TestOrdinaryTraits.testAnIneligiblePublishedRowStopsThePlanAtItsScreen()
    local originalTraitData, originalEligible = _G.TraitData, _G.IsTraitEligible
    _G.TraitData = { ApolloAttack = {} }
    _G.IsTraitEligible = function() return false end
    local callbacks, _, completed, mismatches = attached({
        kind = "traits", selected = "option1", options = { { key = "ApolloAttack", rarity = "Rare" } },
    })
    local loot = { GodLoot = true, Name = "ApolloUpgrade", UpgradeOptions = {} }
    callbacks.SpawnRoomReward(nil, {}, function()
        local created = callbacks.CreateLoot(nil, {}, function() return loot end, {})
        callbacks.HandleLootPickup(nil, {}, function() return true end, {}, created, {})
        return created
    end, {}, {})
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, false, {})
    lu.assertEquals(loot.UpgradeOptions, {})
    lu.assertEquals(completed(), 0)
    lu.assertEquals(mismatches(), {
        { checkpoint = "trait-screen-row", expected = "ApolloAttack", observed = "IsTraitEligible" },
    })
    _G.TraitData, _G.IsTraitEligible = originalTraitData, originalEligible
end

function TestOrdinaryTraits.testLaterPlayerChoiceDoesNotBecomeAnAcquisitionAdapterMismatch()
    local callbacks, _, completed, mismatches = attached({
        kind = "traits", selected = "option1", options = {
            { key = "ApolloAttack", rarity = "Rare" },
            { key = "ApolloSpecial", rarity = "Common" },
        },
    })
    local loot = { GodLoot = true, Name = "ApolloUpgrade", UpgradeOptions = {} }
    callbacks.SpawnRoomReward(nil, {}, function()
        local created = callbacks.CreateLoot(nil, {}, function() return loot end, {})
        callbacks.HandleLootPickup(nil, {}, function() return true end, {}, created, {})
        return created
    end, {}, {})
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, false, {})
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function() return true end, {}, {
        LootData = loot, Data = { Name = "ApolloSpecial" },
    }, {})

    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testConcaveNestedSelectionDoesNotCompletePrimary()
    local callbacks, _, completed = attached()
    local loot = { GodLoot = true, Name = "ApolloUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    local button = { LootData = loot, Data = { Name = "ApolloAttack" } }
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function() return true end, {}, button, { DoubleBoonChance = true })
    lu.assertEquals(completed(), 0)
end

function TestOrdinaryTraits.testQuickBuckC1CompletesWithoutWaitingForItsDelayedNativePickup()
    local callbacks, _, completed, mismatches = attached({
        kind = "traits", selected = "option1", options = { { key = "MoneyMultiplierBoon" } },
    }, nil, "HermesUpgrade")
    lu.assertNil(callbacks.GiveRandomConsumables)
    local loot = { GodLoot = true, Name = "HermesUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.HandleLootPickup(nil, {}, function() return true end, {}, loot, {})
    local pendingDrop
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function()
        pendingDrop = {
            Delay = 0.2,
            NotRequiredPickup = true,
            LootOptions = { { Name = "RoomMoneyDrop" } },
        }
        return true
    end, {}, {
        LootData = loot, Data = { Name = "MoneyMultiplierBoon" },
    }, {})
    lu.assertNotNil(pendingDrop)
    lu.assertEquals(pendingDrop.LootOptions[1].Name, "RoomMoneyDrop")
    lu.assertTrue(pendingDrop.NotRequiredPickup)
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testBridalGlowForcesThePublishedEquippedTargetAtTheNativeProvider()
    local target = { Name = "ApolloSprintBoon", Rarity = "Epic" }
    local callbacks, _, completed, mismatches = attached({
        kind = "traits", selected = "option1", options = {
            { key = "BoonDecayBoon", targetTraitKey = target.Name },
        },
    }, nil, "HeraUpgrade")
    local loot = { GodLoot = true, Name = "HeraUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.HandleLootPickup(nil, {}, function() return true end, {}, loot, {})

    local priorRun = _G.CurrentRun
    _G.CurrentRun = { Hero = { Traits = { { Name = "ZeusWeaponBoon" }, target } } }
    local bridalGlow = { Name = "BoonDecayBoon" }
    local nativeArgs = { NumTraits = 1, TargetRarity = 4, MaxRarity = 3, StackEligibleOnly = true }
    local forcedTarget
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function()
        callbacks.HeraSuperchargeBoon(nil, {}, function()
            return callbacks.AddRarityToTraits(nil, {}, function(_, args)
                forcedTarget = args.ForceUpgrade[1]
                return forcedTarget
            end, bridalGlow, nativeArgs)
        end, {}, bridalGlow, {})
        return true
    end, {}, { LootData = loot, Data = { Name = "BoonDecayBoon" } }, {})
    _G.CurrentRun = priorRun

    lu.assertTrue(rawequal(forcedTarget, target))
    lu.assertNil(nativeArgs.ForceUpgrade)
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testFreshImportedTraitCarrierUsesTheProvidedSeaStar()
    local freshSeaStar = assert(loadfile("src/mods/room/timeline/acquisitions/sea_star.lua"))().create()
    local freshTraits = assert(loadfile("src/mods/room/timeline/acquisitions/traits/hooks.lua"))()
    local callbacks, _, completed, mismatches = attached({
        kind = "traits", selected = "option1", options = { { key = "ApolloAttack" } },
    }, nil, "ApolloUpgrade", {
        traits = freshTraits, seaStar = freshSeaStar,
        detail = { seaStarResult = { kind = "proc" } },
    })
    local loot = { GodLoot = true, Name = "ApolloUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.HandleLootPickup(nil, {}, function() return true end, {}, loot, {})
    local chance = {}
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function()
        chance.value = callbacks.GetTotalHeroTraitValue(nil, {}, function() return 0 end,
            "DoubleRewardChance", {})
        chance.result = nativeGame.randomChance(0)(chance.value)
        return true
    end, {}, { LootData = loot, Data = { Name = "ApolloAttack" } }, {})
    lu.assertEquals(chance, { value = 1, result = true })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

local function beginAllTogether(callbacks)
    local loot = { GodLoot = true, Name = "ApolloUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.HandleLootPickup(nil, {}, function() return true end, {}, loot, {})
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function() return true end, {}, {
        LootData = loot, Data = { Name = "AllElementalBoon" },
    }, {})
end

local function grant(callbacks, sets, eligible)
    local granted = {}
    callbacks.GrantBoons(nil, {}, function(args)
        for index, _ in ipairs(args.BoonSets) do
            local candidates = eligible[index]
            if #candidates > 0 then
                granted[#granted + 1] = callbacks.GetRandomValue(nil, {}, function(values)
                    return values[1]
                end, candidates)
            end
        end
    end, { BoonSets = sets }, { Name = "AllElementalBoon" })
    return granted
end

function TestOrdinaryTraits.testAllTogetherSteersEachEligibleNativePairToItsFourExactGrants()
    local offer = { kind = "traits", selected = "option1", options = {
        { key = "AllElementalBoon", allTogetherResult = {
            earth = "ElementalDamageBoon", fire = "ElementalBaseDamageBoon",
            air = "ElementalDamageFloorBoon", water = "ElementalHealthBoon",
        } },
    } }
    local callbacks, _, completed, mismatches = attached(offer)
    beginAllTogether(callbacks)
    lu.assertEquals(completed(), 0)
    local granted = grant(callbacks, {
        { "ElementalDamageBoon", "ElementalOlympianDamageBoon" },
        { "ElementalBaseDamageBoon", "ElementalRallyBoon" },
        { "ElementalDamageFloorBoon", "ElementalDodgeBoon" },
        { "ElementalHealthBoon", "ElementalDamageCapBoon" },
    }, {
        { "ElementalDamageBoon", "ElementalOlympianDamageBoon" },
        { "ElementalBaseDamageBoon", "ElementalRallyBoon" },
        { "ElementalDamageFloorBoon", "ElementalDodgeBoon" },
        { "ElementalHealthBoon", "ElementalDamageCapBoon" },
    })
    lu.assertEquals(granted, {
        "ElementalDamageBoon", "ElementalBaseDamageBoon",
        "ElementalDamageFloorBoon", "ElementalHealthBoon",
    })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testAllTogetherAcceptsForcedRemainingMemberAndExplicitExhaustedSet()
    local offer = { kind = "traits", selected = "option1", options = {
        { key = "AllElementalBoon", allTogetherResult = {
            earth = "ElementalOlympianDamageBoon", fire = "ElementalBaseDamageBoon",
            air = "ElementalDamageFloorBoon", water = json.null,
        } },
    } }
    local callbacks, _, completed, mismatches = attached(offer)
    beginAllTogether(callbacks)
    local granted = grant(callbacks, {
        { "ElementalDamageBoon", "ElementalOlympianDamageBoon" },
        { "ElementalBaseDamageBoon", "ElementalRallyBoon" },
        { "ElementalDamageFloorBoon", "ElementalDodgeBoon" },
        { "ElementalHealthBoon", "ElementalDamageCapBoon" },
    }, {
        { "ElementalOlympianDamageBoon" },
        { "ElementalBaseDamageBoon", "ElementalRallyBoon" },
        { "ElementalDamageFloorBoon", "ElementalDodgeBoon" },
        {},
    })
    lu.assertEquals(granted, {
        "ElementalOlympianDamageBoon", "ElementalBaseDamageBoon", "ElementalDamageFloorBoon",
    })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testAllTogetherUnavailableGrantDiagnosesAndCompletesAtNativeTerminal()
    local offer = { kind = "traits", selected = "option1", options = {
        { key = "AllElementalBoon", allTogetherResult = {
            earth = "ElementalDamageBoon", fire = json.null, air = json.null, water = json.null,
        } },
    } }
    local callbacks, _, completed, mismatches, setActive = attached(offer)
    beginAllTogether(callbacks)
    local granted = grant(callbacks, {
        { "ElementalDamageBoon", "ElementalOlympianDamageBoon" }, {}, {}, {},
    }, {
        { "ElementalOlympianDamageBoon" }, {}, {}, {},
    })
    lu.assertEquals(granted, { "ElementalOlympianDamageBoon" })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches()[1].checkpoint, "all-together-steering")

    setActive({ occurrence = { overview = {} } })
    local native = grant(callbacks, {
        { "ElementalOlympianDamageBoon", "ElementalDamageBoon" }, {}, {}, {},
    }, {
        { "ElementalOlympianDamageBoon", "ElementalDamageBoon" }, {}, {}, {},
    })
    lu.assertEquals(native, { "ElementalOlympianDamageBoon" })
    lu.assertEquals(#mismatches(), 1)
end

function TestOrdinaryTraits.testAllTogetherBaseErrorAndLaterRoomCannotReuseStaleGrantScope()
    local offer = { kind = "traits", selected = "option1", options = {
        { key = "AllElementalBoon", allTogetherResult = {
            earth = "ElementalDamageBoon", fire = json.null, air = json.null, water = json.null,
        } },
    } }
    local callbacks, _, completed, mismatches, setActive = attached(offer)
    beginAllTogether(callbacks)
    local ok = pcall(function()
        callbacks.GrantBoons(nil, {}, function() error("native GrantBoons failure") end,
            { BoonSets = { { "ElementalDamageBoon", "ElementalOlympianDamageBoon" }, {}, {}, {} } },
            { Name = "AllElementalBoon" })
    end)
    lu.assertFalse(ok)
    setActive({ occurrence = { overview = {} } })
    local native = grant(callbacks, {
        { "ElementalDamageBoon", "ElementalOlympianDamageBoon" }, {}, {}, {},
    }, {
        { "ElementalOlympianDamageBoon", "ElementalDamageBoon" }, {}, {}, {},
    })
    lu.assertEquals(native, { "ElementalOlympianDamageBoon" })
    lu.assertEquals(completed(), 0)
    lu.assertEquals(mismatches(), {})
end

local function naturalOffer(targets)
    return { kind = "traits", selected = "option1", options = {
        { key = "GoodStuffBoon", naturalSelectionTargets = targets },
    } }
end

local function selectNatural(callbacks, distribute)
    local loot = { GodLoot = true, Name = "ApolloUpgrade" }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.HandleLootPickup(nil, {}, function() return true end, {}, loot, {})
    callbacks.HandleUpgradeChoiceSelection(nil, {}, function()
        distribute()
        return true
    end, {}, { LootData = loot, Data = { Name = "GoodStuffBoon" } }, {})
end

local function distribute(callbacks, candidates, successfulTargets)
    local order, applied = nil, {}
    callbacks.DistributeLevels(nil, {}, function()
        order = callbacks.FYShuffle(nil, {}, function(values) return values end, candidates)
        for _, target in ipairs(successfulTargets) do
            applied[#applied + 1] = target
        end
        return true
    end, { Slots = {} }, { Name = "GoodStuffBoon" })
    return order, applied
end

function TestOrdinaryTraits.testNaturalSelectionCompletesFewerThanEightSuccessfulLevelsAfterExhaustion()
    local callbacks, _, completed, mismatches = attached(naturalOffer({ "Attack", "Special" }))
    local order, applied
    selectNatural(callbacks, function()
        order, applied = distribute(callbacks, { "Attack", "Special", "Cast" }, { "Attack", "Special" })
    end)
    lu.assertEquals(order, { "Attack", "Special", "Cast" })
    lu.assertEquals(applied, { "Attack", "Special" })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testNaturalSelectionRetainsThenLetsNativeCondemnACappedTargetBetweenRounds()
    local targets = { "Attack", "Special", "Cast", "Attack", "Special" }
    local callbacks, _, completed, mismatches = attached(naturalOffer(targets))
    local order, applied
    selectNatural(callbacks, function()
        order, applied = distribute(callbacks, { "Attack", "Special", "Cast", "Mana" }, targets)
    end)
    lu.assertEquals(order, { "Attack", "Special", "Cast", "Mana" })
    lu.assertEquals(applied, targets)
    lu.assertEquals(#applied, 5)
    lu.assertEquals(applied[3], "Cast")
    lu.assertEquals(applied[4], "Attack")
    local castCallbacks = 0
    for _, target in ipairs(applied) do
        if target == "Cast" then castCallbacks = castCallbacks + 1 end
    end
    lu.assertEquals(castCallbacks, 1)
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testNaturalSelectionConsumesEightSuccessfulLevelsAcrossSeveralSlots()
    local targets = { "Attack", "Special", "Cast", "Attack", "Special", "Cast", "Attack", "Special" }
    local callbacks, _, completed, mismatches = attached(naturalOffer(targets))
    local applied
    selectNatural(callbacks, function()
        _, applied = distribute(callbacks, { "Attack", "Special", "Cast" }, targets)
    end)
    lu.assertEquals(applied, targets)
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testNaturalSelectionDoesNotUseAppliedLevelsAsSettlementProof()
    local callbacks, _, completed, mismatches, setActive = attached(naturalOffer({ "Attack", "Special" }))
    selectNatural(callbacks, function()
        distribute(callbacks, { "Attack", "Special" }, { "Attack" })
    end)
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})

    setActive({ occurrence = { overview = {} } })
    local order = distribute(callbacks, { "NativeOne", "NativeTwo" }, {})
    lu.assertEquals(order, { "NativeOne", "NativeTwo" })
    lu.assertEquals(#mismatches(), 0)
end

function TestOrdinaryTraits.testNaturalSelectionUnavailableTargetDiagnosesAndCompletesAtNativeTerminal()
    local callbacks, _, completed, mismatches, setActive = attached(naturalOffer({ "Attack" }))
    local order
    selectNatural(callbacks, function()
        order = distribute(callbacks, { "Special" }, { "Special" })
    end)
    lu.assertEquals(order, { "Special" })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches()[1].checkpoint, "natural-selection-steering")

    setActive({ occurrence = { overview = {} } })
    local native = distribute(callbacks, { "NativeOne", "NativeTwo" }, {})
    lu.assertEquals(native, { "NativeOne", "NativeTwo" })
    lu.assertEquals(#mismatches(), 1)
end

function TestOrdinaryTraits.testNaturalSelectionSteersOnlyTheFirstShuffleInItsExactNativeDistribution()
    local targets = { "Special", "Attack" }
    local callbacks, _, completed, mismatches = attached(naturalOffer(targets))
    local firstOrder, laterOrder = nil, nil
    selectNatural(callbacks, function()
        callbacks.DistributeLevels(nil, {}, function()
            firstOrder = callbacks.FYShuffle(nil, {}, function(values) return values end, { "Attack", "Special" })
            laterOrder = callbacks.FYShuffle(nil, {}, function(values) return values end, { "Attack", "Special" })
        end, { Slots = {} }, { Name = "GoodStuffBoon" })
    end)
    lu.assertEquals(firstOrder, { "Special", "Attack" })
    lu.assertEquals(laterOrder, { "Attack", "Special" })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testNaturalSelectionOuterBaseErrorClearsScopeBeforeNativeReentry()
    local callbacks, _, completed, mismatches = attached(naturalOffer({ "Special", "Attack" }))
    local failed = pcall(function()
        selectNatural(callbacks, function() error("native selection failure") end)
    end)
    lu.assertFalse(failed)

    local nativeOrder = distribute(callbacks, { "Attack", "Special" }, {})
    lu.assertEquals(nativeOrder, { "Attack", "Special" })
    lu.assertEquals(completed(), 0)
    lu.assertEquals(mismatches(), {})
end

function TestOrdinaryTraits.testEagerInstallPassesPublishedRowsToThePickupStub()
    local observed, loot, mismatches = traitSupport.pickUp(traitSupport.rowOffer,
        { { ItemName = "NativeA" }, { ItemName = "NativeB" } }, stubRowOptions)
    lu.assertEquals(observed.keys, { "ApolloAttack", "ApolloSpecial" })
    lu.assertEquals(observed.rowLevels, { "row-4", "row-2" })
    lu.assertEquals(loot.UpgradeOptions[1].ItemName, "ApolloAttack")
    lu.assertEquals(mismatches, {})
end

function TestOrdinaryTraits.testDeferredInstallLeavesNativeRowsForThePickupStub()
    local observed, loot = traitSupport.pickUp(traitSupport.rowOffer,
        { { ItemName = "NativeA" }, { ItemName = "NativeB" } }, rowOptions)
    lu.assertEquals(observed.keys, { "NativeA", "NativeB" })
    lu.assertEquals(loot.UpgradeOptions[1].ItemName, "ApolloAttack")
    lu.assertEquals(loot.UpgradeOptions[1].StackNum, 4)
end

local function openCursedScreen(offer, choices, carrier, reroll)
    carrier = carrier or { GodLoot = true, Name = "ApolloUpgrade" }
    local priorChoices = _G.CalcNumLootChoices
    _G.CalcNumLootChoices = type(choices) == "function" and choices
        or function(value) return value.GodLoot and choices or 3 end
    local callbacks, _, completed, mismatches = attached(offer, nil, carrier.Name)
    local loot = { UpgradeOptions = { { ItemName = "Native" } } }
    for key, value in pairs(carrier) do loot[key] = value end
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, reroll == true, {})
    _G.CalcNumLootChoices = priorChoices
    return loot, completed(), mismatches()
end

-- CalcNumLootChoices with the fewer-choices curse live.
local function cursedChoices(value)
    if (value.GodLoot or value.TreatAsGodLootByShops) and not value.IgnoreRestrictBoonChoices then return 2 end
    return 3
end

local function threeRows(rejected)
    return {
        kind = "traits", selected = "option1", rejected = rejected, options = {
            { key = "ApolloAttack" }, { key = "ApolloCast" }, { key = "ApolloSpecial" },
        },
    }
end

function TestOrdinaryTraits.testNativeBlockedRowWithoutPlannedRejectionIsAMismatch()
    local loot, completed, mismatches = openCursedScreen(threeRows(nil), 2)
    lu.assertEquals(mismatches, { {
        checkpoint = "trait-offer-blocked-row", expected = "no blocked row", observed = "blocked row",
    } })
    lu.assertEquals(loot.UpgradeOptions, { { ItemName = "Native" } })
    lu.assertEquals(completed, 0)
end

function TestOrdinaryTraits.testPlannedRejectionWithoutNativeBlockIsAMismatch()
    local loot, completed, mismatches = openCursedScreen(threeRows("option2"), 3)
    lu.assertEquals(mismatches, { {
        checkpoint = "trait-offer-blocked-row", expected = "blocked row", observed = "no blocked row",
    } })
    lu.assertEquals(loot.UpgradeOptions, { { ItemName = "Native" } })
    lu.assertEquals(completed, 0)
end

function TestOrdinaryTraits.testNativeBlockCountMatchingThePlanInstallsRows()
    for _, case in ipairs({ { rejected = "option2", choices = 2 }, { choices = 3 } }) do
        local loot, completed, mismatches = openCursedScreen(threeRows(case.rejected), case.choices)
        lu.assertEquals(mismatches, {})
        lu.assertEquals(loot.UpgradeOptions[2].ItemName, "ApolloCast")
        lu.assertEquals(completed, 1)
    end
end

function TestOrdinaryTraits.testCursedCarrierWitnessesFollowTheNativeChoiceCount()
    for _, case in ipairs({
        { carrier = { Name = "HermesUpgrade", TreatAsGodLootByShops = true }, rejected = "option2" },
        { carrier = { Name = "WeaponUpgrade" } },
    }) do
        local offer = threeRows(case.rejected)
        local loot, completed, mismatches = openCursedScreen(offer, cursedChoices, case.carrier)
        lu.assertEquals(mismatches, {}, case.carrier.Name)
        lu.assertEquals(loot.UpgradeOptions[2].ItemName, "ApolloCast", case.carrier.Name)
        lu.assertEquals(completed, 1, case.carrier.Name)
    end
    local _, _, mismatches = openCursedScreen(threeRows(nil), cursedChoices,
        { Name = "HermesUpgrade", TreatAsGodLootByShops = true })
    lu.assertEquals(mismatches[1].checkpoint, "trait-offer-blocked-row")
end

function TestOrdinaryTraits.testCursedFallbackGoldHasNoBlockedRow()
    local loot, completed, mismatches = openCursedScreen({ kind = "fallbackGold", giver = "Apollo" }, cursedChoices)
    lu.assertEquals(mismatches, {})
    lu.assertEquals(loot.UpgradeOptions, { { Type = "Trait", ItemName = "FallbackGold", Rarity = "Common" } })
    lu.assertEquals(completed, 1)
end

function TestOrdinaryTraits.testHammerGoldIsInstalledAndCompletesTheAcquisition()
    local loot, completed, mismatches = openCursedScreen({ kind = "fallbackGold", giver = "WeaponUpgrade" }, 3,
        { Name = "WeaponUpgrade" })
    lu.assertEquals(mismatches, {})
    lu.assertEquals(loot.UpgradeOptions, { { Type = "Trait", ItemName = "FallbackGold", Rarity = "Common" } })
    lu.assertEquals(completed, 1)
end

function TestOrdinaryTraits.testUnplannedRerollLeavesThePlanWithNativeRows()
    local loot, completed, mismatches = openCursedScreen(threeRows(nil), 2, nil, true)
    lu.assertEquals(mismatches, { { checkpoint = "screen-reroll", expected = 0, observed = 1 } })
    lu.assertEquals(loot.UpgradeOptions, { { ItemName = "Native" } })
    lu.assertEquals(completed, 0)
end

local function earlierScreen(prefix, rejected)
    return { rejected = rejected, options = {
        { key = prefix .. "A", rarity = "Epic" }, { key = prefix .. "B" }, { key = prefix .. "C", rarity = "Rare" },
    } }
end

function TestOrdinaryTraits.testAnEarlierScreenIsCheckedAgainstItsOwnBlockedRow()
    local offer = threeRows(nil)
    offer.rerolledScreens = { earlierScreen("First"), earlierScreen("Second", "option3") }
    local loot, completed, mismatches = openCursedScreen(offer, 2, nil, true)
    lu.assertEquals(mismatches, {})
    lu.assertEquals(loot.UpgradeOptions[1].ItemName, "SecondA")
    lu.assertEquals(completed, 0)
    offer.rerolledScreens[2].rejected = nil
    loot, completed, mismatches = openCursedScreen(offer, 2, nil, true)
    lu.assertEquals(mismatches, { {
        checkpoint = "trait-offer-blocked-row", expected = "no blocked row", observed = "blocked row",
    } })
    lu.assertEquals(loot.UpgradeOptions, { { ItemName = "Native" } })
end

function TestOrdinaryTraits.testLastPlannedRerollInstallsThePlannedRows()
    local offer = threeRows(nil)
    offer.rerolledScreens = { earlierScreen("First") }
    local loot, completed, mismatches = openCursedScreen(offer, 3, nil, true)
    lu.assertEquals(mismatches, {})
    lu.assertEquals(loot.UpgradeOptions[1].ItemName, "ApolloAttack")
    lu.assertEquals(completed, 1)
end

function TestOrdinaryTraits.testAnEarlierScreenRowCarriesItsLevelOrItsExchange()
    local levels = { rowLevel = function(level) return level and level * 10 or nil end }
    local loot = { UpgradeOptions = {
        { ItemName = "NativeA", StackNum = 1 }, { ItemName = "NativeB", TraitToReplace = "Stale", OldRarity = "Epic" },
        { ItemName = "NativeC", StackNum = 4 },
    } }
    lu.assertTrue(ordinary.installScreen(loot, { options = {
        { key = "Leveled", rarity = "Rare", effectiveLevel = 3 },
        { key = "Plain", rarity = "Common" },
        { key = "Exchange", rarity = "Epic", effectiveLevel = 2, replacement = {
            slot = "Melee", replacedTraitKey = "OldMelee", oldRarity = "Rare", newTraitKey = "Exchange",
            requiredRarity = "Epic",
        } },
    } }, levels))
    lu.assertEquals(loot.UpgradeOptions, {
        { ItemName = "Leveled", Rarity = "Rare", StackNum = 30, Type = "Trait" },
        { ItemName = "Plain", Rarity = "Common", Type = "Trait" },
        { ItemName = "Exchange", Rarity = "Epic", TraitToReplace = "OldMelee", OldRarity = "Rare", Type = "Trait" },
    })
end

-- Opens `offer` on Apollo loot and shows `screens` screens: the opening, then each reroll.
local function rowsAcrossScreens(offer, screens)
    local priorChoices = _G.CalcNumLootChoices
    _G.CalcNumLootChoices = function() return 3 end
    local callbacks, _, completed, mismatches = attached(offer, nil, "ApolloUpgrade")
    local loot = { GodLoot = true, Name = "ApolloUpgrade", UpgradeOptions = { { ItemName = "Native" } } }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    local shown = {}
    for index = 1, screens do
        callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, index > 1, {})
        local keys = {}
        for row, option in ipairs(loot.UpgradeOptions) do keys[row] = option.ItemName end
        shown[index] = keys
    end
    _G.CalcNumLootChoices = priorChoices
    return shown, completed(), mismatches(), loot
end

function TestOrdinaryTraits.testAGoldFinalFollowsItsEarlierTraitScreen()
    local shown, completed, mismatches, loot = rowsAcrossScreens({ kind = "fallbackGold", giver = "Apollo",
        rerolledScreens = { earlierScreen("First") } }, 2)
    lu.assertEquals(shown, { { "FirstA", "FirstB", "FirstC" }, { "FallbackGold" } })
    lu.assertEquals(loot.UpgradeOptions, { { Type = "Trait", ItemName = "FallbackGold", Rarity = "Common" } })
    lu.assertEquals(completed, 1)
    lu.assertEquals(mismatches, {})
end

function TestOrdinaryTraits.testAnEarlierGoldScreenPrecedesATraitFinal()
    local offer = threeRows(nil)
    offer.rerolledScreens = { { options = {} } }
    local shown, completed, mismatches, loot = rowsAcrossScreens(offer, 2)
    lu.assertEquals(shown, { { "FallbackGold" }, { "ApolloAttack", "ApolloCast", "ApolloSpecial" } })
    lu.assertEquals(completed, 1)
    lu.assertEquals(mismatches, {})
    lu.assertNotNil(loot)
end

function TestOrdinaryTraits.testEachScreenInstallsItsAuthoredRowsInOrder()
    local offer = threeRows(nil)
    offer.rerolledScreens = { earlierScreen("First"), earlierScreen("Second") }
    local priorChoices = _G.CalcNumLootChoices
    _G.CalcNumLootChoices = function() return 3 end
    local rerolled = 0
    local callbacks, _, completed, mismatches = attached(offer, nil, "ApolloUpgrade",
        { screenRerolled = function(handle) if handle ~= nil then rerolled = rerolled + 1 end end })
    local loot = { GodLoot = true, Name = "ApolloUpgrade", UpgradeOptions = {
        { ItemName = "Native", StackNum = 2, TraitToReplace = "Old" },
    } }
    callbacks.SpawnRoomReward(nil, {}, function()
        return callbacks.CreateLoot(nil, {}, function() return loot end, {})
    end, {}, {})
    local function keys()
        local result = {}
        for index, row in ipairs(loot.UpgradeOptions) do result[index] = row.ItemName end
        return result
    end
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, false, {})
    lu.assertEquals(keys(), { "FirstA", "FirstB", "FirstC" })
    lu.assertEquals(loot.UpgradeOptions[1], { ItemName = "FirstA", Rarity = "Epic", Type = "Trait" })
    lu.assertNil(loot.UpgradeOptions[2].Rarity)
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, true, {})
    lu.assertEquals(keys(), { "SecondA", "SecondB", "SecondC" })
    lu.assertEquals(completed(), 0)
    callbacks.CreateBoonLootButtons(nil, {}, function() return true end, {}, loot, true, {})
    _G.CalcNumLootChoices = priorChoices
    lu.assertEquals(keys(), { "ApolloAttack", "ApolloCast", "ApolloSpecial" })
    lu.assertEquals(completed(), 1)
    lu.assertEquals(mismatches(), {})
    -- Each planned reroll is counted for the guide on the bound owner.
    lu.assertEquals(rerolled, 2)
end

function TestOrdinaryTraits.testChoiceCountFailureIsANativeFaultNotAMismatch()
    local loot, completed, mismatches = openCursedScreen(threeRows(nil), function() error("native failure") end)
    lu.assertEquals(#mismatches, 1)
    lu.assertEquals(mismatches[1].outcome, "fault")
    lu.assertEquals(mismatches[1].checkpoint, "native-api")
    lu.assertEquals(mismatches[1].expected, "CalcNumLootChoices")
    lu.assertEquals(loot.UpgradeOptions, { { ItemName = "Native" } })
    lu.assertEquals(completed, 0)
end

function TestOrdinaryTraits.testCursedEncounterCarrierFollowsTheNativeChoiceCount()
    local priorChoices = _G.CalcNumLootChoices
    _G.CalcNumLootChoices = cursedChoices
    encounterLootUsesTheOrdinaryOfferLifecycle("Artemis", "NPC_Artemis_Field_01",
        { "SupportingFireBoon", "FocusCritBoon", "DashOmegaBuffBoon" })
    _G.CalcNumLootChoices = priorChoices
end
