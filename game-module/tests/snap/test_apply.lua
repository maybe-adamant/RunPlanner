-- luacheck: globals TestSnapApply
local lu = require("luaunit")
local json = require("mods/protocol/json")
local nativeGame = require("tests/harness/native_game")
local admission = require("mods.room.conformance.admission")
local snap = require("mods.snap.apply")
local keepsakeConformance = require("mods.keepsakes.conformance")
local fixtures = require("tests/harness/fixture_loader")
local decoder = require("mods.protocol.decoder")

TestSnapApply = {}

local realVerifyFrame = admission.verifyFrame

local ELEMENTS = { "Fire", "Air", "Earth", "Water" }

local function frame()
    return {
        traits = {
            equipped = {}, bannedTraitKeys = {},
            elements = { Aether = 0, Earth = 0, Air = 0, Fire = 0, Water = 0 },
        },
        arcana = { active = {} },
        vows = { configuredRanks = {}, effectiveRanks = {}, disabledKeys = {} },
        forfeit = "inactive",
        chaos = { active = {}, matured = {} },
        keepsakes = { usedKeys = {}, blockedKeys = {}, held = {} },
        equipment = {},
        rewardPriorities = {},
        hexProgress = {
            talentKeys = {}, closed = false, bankedPathPoints = 0, investedPathPoints = 0,
            olympianTalentInvested = false,
        },
        hexNodes = { nodes = {}, investedNodes = {} },
        rewardStores = {},
        artificer = json.null,
        godPool = { acquiredSourceKeys = {}, effectiveSourceKeys = {}, capNarrowed = false },
        retainedEffects = {
            steadyGrowth = {}, hermesShrineDeliveries = {},
            keepsakes = {
                olympianSources = {}, jeweledPom = json.null, experimentalHammers = {},
                callingCard = json.null, timePiece = json.null, figLeaf = json.null,
                gorgon = json.null, phial = json.null, figurine = json.null,
                stone = json.null, transcendentEmbryo = json.null,
            },
            stygianWell = {
                sparkUses = 0, yarnUses = 0, hymnUses = 0, discountUses = {}, emptySlotUses = {},
                extendedUses = 0,
            },
        },
    }
end

-- A fake hero and the native calls apply makes; removals record their args.
local function world(traits)
    local hero = {
        Traits = traits or {}, Health = 40, MaxHealth = 100, Elements = {},
        LastStands = { { Name = "LastStandSkelly" } }, MaxLastStands = 1,
    }
    local run = { Hero = hero, TemporaryMetaUpgrades = {}, ShrineUpgradesDisabled = {}, RewardStores = {} }
    local log = { removed = {}, added = {}, fateUpdates = 0 }
    local function removeData(_, trait, args)
        for index, held in ipairs(hero.Traits) do
            if held == trait then table.remove(hero.Traits, index) break end
        end
        log.removed[#log.removed + 1] = { name = trait.Name, args = args }
    end
    local function find(name)
        for _, trait in ipairs(hero.Traits) do if trait.Name == name then return trait end end
    end
    local restore = nativeGame.install({
        CurrentRun = run,
        GameState = { MetaUpgradeState = {}, TraitsTaken = {}, ShrineUpgrades = {} },
        game = {},
        TraitData = setmetatable({
            ReincarnationKeepsake = { Slot = "Keepsake" }, ArmorGainKeepsake = { Slot = "Keepsake" },
            RarifyKeepsake = { Slot = "Keepsake" }, ManaOverTimeRefundKeepsake = { Slot = "Keepsake" },
            FountainRarityKeepsake = { Slot = "Keepsake" },
            HadesAndPersephoneKeepsake = { Slot = "Keepsake", Permanent = true },
            AthenaEncounterKeepsake = { Slot = "Keepsake" },
            TimedBuffKeepsake = { Slot = "Keepsake", AcquireFunctionName = "StartHermesKeepsakeTimer",
                StartingTime = 300 },
            BankBoon = { AcquireFunctionName = "BankGold", StoredGold = 0 },
            StorePendingDeliveryItem = { Name = "StorePendingDeliveryItem" },
        },
            { __index = function() return {} end }),
        MetaUpgradeCardData = {}, MetaUpgradeData = {}, RewardStoreData = {},
        LootData = {
            ApolloUpgrade = { GodLoot = true }, PoseidonUpgrade = { GodLoot = true },
            ZeusUpgrade = { GodLoot = true }, HermesUpgrade = { GodLoot = false },
        },
        PersistentTraitKeys = { "Activated", "TraitListTextString", "SacrificedTraitName", "UpgradedTraitName",
            "Uses", "RemainingUses", "ShrineManaReserve", "CurrentArmor", "RemainingBlocks", "StoredGold" },
        GetProcessedTraitData = function(args)
            local declared = _G.TraitData[args.TraitName]
            -- BankBoon's ReturnGold scales with rarity.
            local acquireArgs = args.TraitName == "BankBoon"
                and { ReturnGold = args.Rarity == "Rare" and 75 or 50 } or nil
            return { Name = args.TraitName, Rarity = args.Rarity, StackNum = args.StackNum,
                PropertyChanges = { {}, {} }, AcquireFunctionName = declared.AcquireFunctionName,
                AcquireFunctionArgs = acquireArgs,
                StartingTime = declared.StartingTime, StoredGold = declared.StoredGold }
        end,
        AddTraitToHero = function(args)
            -- TraitLogic.AddTraitData runs a trait's AddLastStand whatever FromLoot says.
            if args.TraitData.Name == "ChaosLastStandBlessing" then
                table.insert(hero.LastStands, { Name = "ChaosLastStandBlessing" })
                hero.MaxLastStands = hero.MaxLastStands + 1
            end
            table.insert(hero.Traits, args.TraitData)
            log.added[#log.added + 1] = args.TraitData.Name
            return args.TraitData
        end,
        RemoveTraitData = removeData,
        RemoveTrait = function(unit, name, args) removeData(unit, find(name), args) end,
        RemoveWeaponTrait = function(name) while find(name) do removeData(hero, find(name), {}) end end,
        IncreaseTraitLevel = function() error("snap never raises a level in place") end,
        -- TraitLogic.GetTraitCount reads the first instance's StackNum.
        GetTraitCount = function(_, args)
            local trait = find(args.Name)
            return trait and (trait.StackNum or 1) or 0
        end,
        HeroHasTrait = function(name) return find(name) ~= nil end,
        GetHeroTrait = find,
        -- TraitLogic.UpdateHeroTraitDictionary's element totals from essence traits.
        UpdateHeroTraitDictionary = function()
            hero.Elements = {}
            for _, trait in ipairs(hero.Traits) do
                for _, element in ipairs(ELEMENTS) do
                    if trait.Name == element .. "Essence" or trait.Name == "ElementalEssence" then
                        hero.Elements[element] = (hero.Elements[element] or 0) + 1
                    end
                end
            end
        end,
        ValidateMaxHealth = function() end, ValidateMaxMana = function() end,
        UpdateTalentPointInvestedCache = function() end,
        -- KeepsakeLogic.UnequipKeepsake keeps a Permanent keepsake unslotted.
        UnequipKeepsake = function(_, name)
            local trait = find(name)
            if _G.TraitData[name].Permanent then trait.Slot = nil else removeData(hero, trait, {}) end
        end,
        EquipKeepsake = function(_, name, args)
            -- KeepsakeLogic.EquipKeepsake: Reincarnation adds a Death Defiance.
            local declared = _G.TraitData[name]
            table.insert(hero.Traits, { Name = name, Rarity = args.ForceRarity, Slot = "Keepsake",
                AcquireFunctionName = declared.AcquireFunctionName, StartingTime = declared.StartingTime })
            if name == "ReincarnationKeepsake" then
                table.insert(hero.LastStands, { Name = "ReincarnationKeepsake" })
                hero.MaxLastStands = hero.MaxLastStands + 1
            end
        end,
        GetNumShrineUpgrades = function() return 0 end,
        ShrineUpgradeExtractValues = function() end, CallFunctionName = function() end,
        RemoveIncomingDamageModifier = function() end, AddIncomingDamageModifier = function() end,
        GetSurfaceShopText = function(item) return item.Name end,
        FatedDisableKeepsakes = { AthenaEncounterKeepsake = true },
        FatedEnableKeepsakes = { HadesAndPersephoneKeepsake = true },
        -- KeepsakeLogic.UpdateFateStatus for a living hero.
        UpdateFateStatus = function()
            local state = _G.GameState
            log.fateUpdates = log.fateUpdates + 1
            if _G.FatedDisableKeepsakes[state.LastAwardTrait] then
                state.FatedStatus = "Unfated"
            elseif _G.FatedEnableKeepsakes[state.LastAwardTrait] then
                state.FatedStatus = "Fated"
            end
        end,
    })
    local verify = admission.verifyFrame
    admission.verifyFrame = function() return true end
    return hero, log, function()
        admission.verifyFrame = verify
        restore()
    end
end

local function apply(value)
    return snap.apply(value, {})
end

local function names(hero)
    local result = {}
    for _, trait in ipairs(hero.Traits) do result[#result + 1] = trait.Name end
    table.sort(result)
    return result
end

function TestSnapApply.testRemovesUnplannedCursesAndDeliveriesWithoutTheirExpiry()
    local hero, log, restore = world({
        { Name = "ChaosHealthCurse", RemainingUses = 2, PropertyChanges = { { ChangeValue = -10 } },
            OnExpire = { TraitData = { Name = "ChaosHealthBlessing", Rarity = "Rare",
                PropertyChanges = { { ChangeValue = 30 } } } } },
        { Name = "StorePendingDeliveryItem", ShopItemName = "MaxManaDrop", RemainingUses = 3 },
    })
    lu.assertTrue(apply(frame()))
    restore()
    lu.assertEquals(names(hero), {})
    for _, removal in ipairs(log.removed) do lu.assertTrue(removal.args.SkipExpire, removal.name) end
    lu.assertEquals(#log.removed, 2)
end

function TestSnapApply.testKeepsExactTraitsAndFixesALevelByReaddingNeverRaisingIt()
    local exact = { Name = "ApolloWeaponBoon", Rarity = "Epic", StackNum = 1 }
    local hero, log, restore = world({
        exact,
        { Name = "ZeusWeaponBoon", Rarity = "Common", StackNum = 1, Uses = 2 },
        { Name = "AphroditeWeaponBoon", Rarity = "Rare", StackNum = 1 },
    })
    local value = frame()
    value.traits.equipped = {
        { traitKey = "ApolloWeaponBoon", rarity = "Epic", level = 1 },
        { traitKey = "ZeusWeaponBoon", rarity = "Rare", level = 3 },
        { traitKey = "PoseidonWeaponBoon", rarity = "Common", level = 1 },
    }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(names(hero), { "ApolloWeaponBoon", "PoseidonWeaponBoon", "ZeusWeaponBoon" })
    lu.assertIs(hero.Traits[1], exact)
    local zeus
    for _, trait in ipairs(hero.Traits) do if trait.Name == "ZeusWeaponBoon" then zeus = trait end end
    lu.assertEquals({ zeus.Rarity, zeus.StackNum, zeus.Uses }, { "Rare", 3, 2 })
    for _, removal in ipairs(log.removed) do lu.assertTrue(removal.args.SkipExpire, removal.name) end
end

function TestSnapApply.testSplitsAnElementalEssenceForARemovalAndAddsTheRest()
    local hero, _, restore = world({ { Name = "ElementalEssence" }, { Name = "FireEssence" } })
    local value = frame()
    value.traits.elements = { Aether = 0, Fire = 0, Air = 1, Earth = 2, Water = 1 }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(names(hero), { "AirEssence", "EarthEssence", "EarthEssence", "WaterEssence" })
    lu.assertEquals(hero.Elements, { Air = 1, Earth = 2, Water = 1 })
end

function TestSnapApply.testRestoresDeathDefianceAfterAKeepsakeReequipAndClampsHealth()
    local hero, _, restore = world({ { Name = "ManaOverTimeRefundKeepsake", Rarity = "Epic", Slot = "Keepsake" } })
    local value = frame()
    value.keepsakes.held = { { name = "ReincarnationKeepsake", rarity = "Rare", slotted = true } }
    hero.MaxHealth = 30
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(names(hero), { "ReincarnationKeepsake" })
    lu.assertEquals(hero.LastStands, { { Name = "LastStandSkelly" } })
    lu.assertEquals(hero.MaxLastStands, 1)
    lu.assertEquals(hero.Health, 30)
end

function TestSnapApply.testInvestsThePlannedNodesAndSetsTalentStacksByReadding()
    local talents = {
        { { Name = "TalentA", Rarity = "Rare", Invested = true } },
        { { Name = "TalentB", Rarity = "Common" }, { Name = "TalentB", Rarity = "Common" } },
    }
    local hero, _, restore = world({
        { Name = "SpellPotionTrait" }, { Name = "TalentA", Rarity = "Rare", StackNum = 1 },
    })
    hero.SlottedSpell = { TraitName = "SpellPotionTrait", Talents = talents }
    local value = frame()
    value.hexProgress.spellTraitKey = "SpellPotionTrait"
    value.hexProgress.bankedPathPoints = 1
    value.hexNodes.investedNodes = { "2:1", "2:2" }
    value.hexNodes.nodes = { ["1:1"] = "TalentA", ["2:1"] = "TalentB", ["2:2"] = "TalentB" }
    lu.assertTrue(apply(value))
    local run = _G.CurrentRun
    restore()
    lu.assertEquals({ run.NumTalentPoints, run.InvestedTalentPoints }, { 1, 2 })
    lu.assertNil(talents[1][1].Invested)
    lu.assertTrue(talents[2][1].Invested and talents[2][2].Invested)
    lu.assertEquals(names(hero), { "SpellPotionTrait", "TalentB" })
    lu.assertEquals(hero.Traits[2].StackNum, 2)
end

function TestSnapApply.testReturnsTheStartCheckFailure()
    local _, _, restore = world({})
    local mismatch = { checkpoint = "practice-start:traitInventory" }
    admission.verifyFrame = function() return nil, mismatch end
    local ok, failure = apply(frame())
    restore()
    lu.assertNil(ok)
    lu.assertIs(failure, mismatch)
end

function TestSnapApply.testWritesArcanaCardsByOriginAndReenablesAVow()
    local hero, _, restore = world({
        { Name = "CardATrait", Rarity = "Epic" }, { Name = "CardCTrait", Rarity = "Epic" },
    })
    local gameState, run = _G.GameState, _G.CurrentRun
    _G.MetaUpgradeCardData = { CardA = { TraitName = "CardATrait" }, CardB = { TraitName = "CardBTrait" },
        CardC = { TraitName = "CardCTrait" } }
    gameState.MetaUpgradeState = { CardA = { Equipped = true }, CardB = {}, CardC = { Equipped = true } }
    _G.MetaUpgradeData = { EnemyDamageShrineUpgrade = { ChangeValue = 1.5 } }
    run.ShrineUpgradesDisabled.EnemyDamageShrineUpgrade = true
    local modifiers = {}
    _G.ShrineUpgradeExtractValues = function() end
    _G.RemoveIncomingDamageModifier = function(_, name) modifiers[name] = nil end
    _G.AddIncomingDamageModifier = function(_, data) modifiers[data.Name] = data.NonTrapDamageTakenMultiplier end
    local value = frame()
    value.arcana.active = {
        { key = "CardA", origin = "manual", rarity = "Epic", held = false },
        { key = "CardB", origin = "temporary", rarity = "Heroic", held = true },
    }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(names(hero), { "CardBTrait" })
    lu.assertEquals(hero.Traits[1].Rarity, "Heroic")
    lu.assertEquals({ gameState.MetaUpgradeState.CardA.Equipped, gameState.MetaUpgradeState.CardB.Equipped,
        gameState.MetaUpgradeState.CardC.Equipped }, { true, true, false })
    lu.assertEquals(run.TemporaryMetaUpgrades, { CardB = true })
    lu.assertEquals(run.ShrineUpgradesDisabled, {})
    lu.assertEquals(modifiers, { EnemyDamageShrineUpgrade = 1.5 })
end

function TestSnapApply.testTheModelledTraitsMatchTheModuleCatalog()
    lu.assertEquals(require("modeled_traits").catalogVersion, require("mods.protocol.decoder").CATALOG_VERSION)
end

local function named(hero, name)
    for _, trait in ipairs(hero.Traits) do if trait.Name == name then return trait end end
end

function TestSnapApply.testReaddsChaosWithItsValuesAndKeepsDeathDefianceAfterABlessingAddsOne()
    local hero, log, restore = world({ { Name = "ChaosSpeedCurse", RemainingUses = 1, PropertyChanges = { {}, {} },
        OnExpire = { TraitData = { Name = "ChaosManaBlessing", Rarity = "Rare", PropertyChanges = { {} } } } } })
    local value = frame()
    value.chaos.active = { {
        curseKey = "ChaosHealthCurse", blessingKey = "ChaosHealthBlessing", rarity = "Epic",
        clock = "encounters", remaining = 3, curseValues = { healthPenalty = -20 }, blessingValues = { health = 30 },
    } }
    value.chaos.matured = { { blessingKey = "ChaosLastStandBlessing", rarity = "Rare", blessingValues = {} } }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(names(hero), { "ChaosHealthCurse", "ChaosLastStandBlessing" })
    local curse = named(hero, "ChaosHealthCurse")
    lu.assertEquals({ curse.RemainingUses, curse.PropertyChanges[1].ChangeValue }, { 3, -20 })
    lu.assertEquals(curse.OnExpire.TraitData.PropertyChanges[1].ChangeValue, 30)
    lu.assertTrue(log.removed[1].args.SkipExpire)
    lu.assertEquals(hero.LastStands, { { Name = "LastStandSkelly" } })
    lu.assertEquals(hero.MaxLastStands, 1)
end

function TestSnapApply.testRewritesWellChargesAndDeliveriesAndKeepsPendingSpellDrop()
    local hero, _, restore = world({
        { Name = "StorePendingDeliveryItem", ShopItemName = "SpellDrop", RemainingUses = 1 },
    })
    local run = _G.CurrentRun
    run.PendingSpellDrop = true
    local value = frame()
    value.retainedEffects.stygianWell.sparkUses = 2
    value.retainedEffects.hermesShrineDeliveries = { {
        sourceKey = "s", sourceOccurrenceId = "o", generationKey = "initial:first", rewardType = "MaxManaDrop",
        remainingUses = 2, rushed = false,
    } }
    lu.assertTrue(apply(value))
    restore()
    lu.assertTrue(run.PendingSpellDrop)
    lu.assertEquals(names(hero), { "StorePendingDeliveryItem", "TemporaryForcedSecretDoorTrait",
        "TemporaryForcedSecretDoorTrait" })
    lu.assertEquals({ named(hero, "StorePendingDeliveryItem").ShopItemName,
        named(hero, "StorePendingDeliveryItem").RemainingUses }, { "MaxManaDrop", 2 })
end

function TestSnapApply.testNeverClearsPendingSpellDropAndARereaddedSpellDropOrderSetsIt()
    local _, _, restore = world({
        { Name = "StorePendingDeliveryItem", ShopItemName = "MaxManaDrop", RemainingUses = 3 },
    })
    local run = _G.CurrentRun
    run.PendingSpellDrop = true
    lu.assertTrue(apply(frame()))
    local cleared = run.PendingSpellDrop
    local spellOrder = frame()
    spellOrder.retainedEffects.hermesShrineDeliveries = { {
        sourceKey = "s", sourceOccurrenceId = "o", generationKey = "g", rewardType = "SpellDrop",
        remainingUses = 2, rushed = false,
    } }
    run.PendingSpellDrop = nil
    lu.assertTrue(apply(spellOrder))
    restore()
    lu.assertTrue(cleared)
    lu.assertTrue(run.PendingSpellDrop)
end

-- Native god cap and god-pool eligibility count LootTypeHistory's god loots.
function TestSnapApply.testRewritesTheInteractedGodsKeepingOtherLootCounts()
    local _, _, restore = world()
    local run = _G.CurrentRun
    run.LootTypeHistory = { ZeusUpgrade = 4, PoseidonUpgrade = 1, HermesUpgrade = 1, WeaponUpgrade = 2 }
    local value = frame()
    value.godPool.acquiredSourceKeys = { "ApolloUpgrade", "ZeusUpgrade" }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(run.LootTypeHistory,
        { ZeusUpgrade = 4, ApolloUpgrade = 1, HermesUpgrade = 1, WeaponUpgrade = 2 })
end

function TestSnapApply.testLeavesAMatchingGodRecordUntouched()
    local _, _, restore = world()
    local run = _G.CurrentRun
    local history = { ZeusUpgrade = 3, HermesUpgrade = 1 }
    run.LootTypeHistory = history
    local value = frame()
    value.godPool.acquiredSourceKeys = { "ZeusUpgrade" }
    lu.assertTrue(apply(value))
    restore()
    lu.assertIs(run.LootTypeHistory, history)
    lu.assertEquals(history, { ZeusUpgrade = 3, HermesUpgrade = 1 })
end

function TestSnapApply.testReaddsAPerfectAspectAndCirceFamiliarStacks()
    local hero, _, restore = world({
        { Name = "BaseStaffAspect", Rarity = "Legendary" },
        { Name = "DodgeFamiliar", FamiliarTrait = true, CirceBonusStacks = 2, StackNum = 3, RemainingBlocks = 2 },
    })
    _G.GameState.EquippedFamiliar = "PolecatFamiliar"
    _G.GetFamiliarTraitStacks = function() return 3 end
    local value = frame()
    value.equipment = {
        aspect = { key = "BaseStaffAspect", rarity = "Perfect" },
        familiar = { name = "PolecatFamiliar", stackMultiplier = 2 },
    }
    lu.assertTrue(apply(value))
    restore()
    _G.GetFamiliarTraitStacks = nil
    lu.assertEquals(named(hero, "BaseStaffAspect").Rarity, "Perfect")
    lu.assertEquals({ named(hero, "DodgeFamiliar").StackNum, named(hero, "DodgeFamiliar").RemainingBlocks }, { 8, 2 })
end

function TestSnapApply.testWritesForfeitBansAndArtificerCharges()
    local hero, _, restore = world({ { Name = "MetaToRunMetaUpgrade", Rarity = "Epic", MetaConversionUses = 3 } })
    local run = _G.CurrentRun
    _G.GetNumShrineUpgrades = function() return 1 end
    local value = frame()
    value.forfeit = "consumed"
    value.traits.bannedTraitKeys = { "ZeusWeaponBoon" }
    value.artificer = { usedCount = 1, remainingCount = 2 }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals({ run.BiomeBoonSkipCount, run.BannedTraits, run.MetaConversionUses },
        { 1, { ZeusWeaponBoon = true }, 1 })
    lu.assertEquals(hero.Traits[1].MetaConversionUses, 2)
end

function TestSnapApply.testReequipsARerankedKeepsakeKeepingItsArmorAndHoldsAPermanentOneUnslotted()
    local hero, _, restore = world({
        { Name = "ArmorGainKeepsake", Rarity = "Epic", Slot = "Keepsake", CurrentArmor = 7 },
        { Name = "ManaOverTimeRefundKeepsake", Rarity = "Common" },
    })
    local gameState = _G.GameState
    local value = frame()
    value.keepsakes.held = {
        { name = "ArmorGainKeepsake", rarity = "Heroic", slotted = true },
        { name = "RarifyKeepsake", rarity = "Epic", rarityUpgradeUses = 2 },
    }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(names(hero), { "ArmorGainKeepsake", "RarifyKeepsake" })
    local sash, card = named(hero, "ArmorGainKeepsake"), named(hero, "RarifyKeepsake")
    lu.assertEquals({ sash.Rarity, sash.Slot, sash.CurrentArmor }, { "Heroic", "Keepsake", 7 })
    lu.assertEquals({ card.Slot, card.RarityUpgradeData.Uses }, { nil, 2 })
    lu.assertEquals(gameState.LastAwardTrait, "ArmorGainKeepsake")
end

function TestSnapApply.testAPhialFountainUsedAtTheWrongTimeIsUndone()
    local phial = { Name = "FountainRarityKeepsake", Rarity = "Common", Slot = "Keepsake", Uses = 0 }
    local hero, _, restore = world({ phial, { Name = "ZeusWeaponBoon", Rarity = "Rare", StackNum = 1 } })
    local value = frame()
    value.keepsakes.held = { { name = "FountainRarityKeepsake", rarity = "Common", slotted = true, uses = 1 } }
    value.traits.equipped = { { traitKey = "ZeusWeaponBoon", rarity = "Common", level = 1 } }
    lu.assertTrue(apply(value))
    restore()
    lu.assertIs(named(hero, "FountainRarityKeepsake"), phial)
    lu.assertEquals({ phial.Uses, named(hero, "ZeusWeaponBoon").Rarity }, { 1, "Common" })
end

function TestSnapApply.testWritesThePublishedRewardStores()
    local _, _, restore = world({})
    local run = _G.CurrentRun
    _G.RewardStoreData = { RunProgress = { { Name = "A" }, { Name = "B" } } }
    local value = frame()
    value.rewardStores = { { name = "RunProgress", remainingEntryCounts = { 0, 2 } } }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(run.RewardStores.RunProgress, { { Name = "B" }, { Name = "B" } })
end

-- The room's reward store fact is a snap family: a store-only difference corrects.
function TestSnapApply.testAStoreTheRoomComparesIsCorrectedAndVerified()
    local _, _, restore = world({})
    local run = _G.CurrentRun
    _G.RewardStoreData = { RunProgress = { { Name = "A" }, { Name = "B" } } }
    run.RewardStores.RunProgress = { { Name = "A" } }
    run.RewardPriorities = {}
    local value = frame()
    value.rewardStores = { { name = "RunProgress", remainingEntryCounts = { 0, 2 } } }
    local stores = { RunProgress = { rewardTypes = { "A", "B" }, remainingEntryCounts = { 0, 2 } } }
    lu.assertEquals(snap.differences(value, { rewardStores = stores })[1].family, "rewardStores")
    local outcome, difference = snap.correct(value, { rewardStores = stores })
    restore()
    lu.assertEquals(outcome, "corrected")
    lu.assertEquals(difference.family, "rewardStores")
    lu.assertEquals(run.RewardStores.RunProgress, { { Name = "B" }, { Name = "B" } })
end

-- A challenge switch room's frame also carries the encounter depth its press counted.
function TestSnapApply.testASwitchRoomCorrectsItsEncounterDepth()
    local _, _, restore = world({})
    local run = _G.CurrentRun
    run.BiomeEncounterDepth, run.EncounterDepth = 5, 9
    run.RewardPriorities = {}
    local value = frame()
    value.counters = { biomeEncounterDepth = 6, routeEncounterDepth = 10 }
    lu.assertEquals(snap.correct(value, {}), "in-sync")
    local outcome, difference = snap.correct(value, { encounterDepth = true })
    restore()
    lu.assertEquals(outcome, "corrected")
    lu.assertEquals(difference.family, "encounterDepth")
    lu.assertEquals({ run.BiomeEncounterDepth, run.EncounterDepth }, { 6, 10 })
end

-- A room whose doors roll Fields cages corrects the max-door counter later rolls read.
function TestSnapApply.testAFieldsRollRoomCorrectsTheMaxDoorCounter()
    local _, _, restore = world({})
    local run = _G.CurrentRun
    run.FieldsMaxDoorsRolled = 1
    run.RewardPriorities = {}
    local value = frame()
    value.counters = { fieldsMaxDoorsRolled = 2 }
    lu.assertEquals(snap.correct(value, {}), "in-sync")
    local outcome, difference = snap.correct(value, { fieldsMaxDoorsRolled = true })
    restore()
    lu.assertEquals(outcome, "corrected")
    lu.assertEquals(difference.family, "fieldsMaxDoorsRolled")
    lu.assertEquals(run.FieldsMaxDoorsRolled, 2)
end

-- A room's exit corrects the run records requirements read and its encounter depths.
function TestSnapApply.testARoomExitCorrectsTheRunRecords()
    local _, _, restore = world({})
    local run = _G.CurrentRun
    run.RewardPriorities = {}
    run.LootTypeHistory = { ZeusUpgrade = 1, UnmodeledLoot = 3 }
    run.UseRecord = { SpellDrop = 2 }
    run.BiomeUseRecord = {}
    run.BiomeEncounterDepth, run.EncounterDepth = 3, 7
    local value = frame()
    value.counters = { biomeEncounterDepth = 4, routeEncounterDepth = 8 }
    value.runHistory = {
        lootTypeHistory = { ZeusUpgrade = 2, HeraUpgrade = 0 }, useRecord = { SpellDrop = 1 },
        biomeUseRecord = { TalentDrop = 1 },
    }
    lu.assertEquals(snap.correct(value, {}), "in-sync")
    local outcome, difference = snap.correct(value, { runHistory = true })
    restore()
    lu.assertEquals(outcome, "corrected")
    lu.assertEquals(difference.family, "runHistory")
    lu.assertEquals(run.LootTypeHistory, { ZeusUpgrade = 2, UnmodeledLoot = 3 })
    lu.assertEquals(run.UseRecord, { SpellDrop = 1 })
    lu.assertEquals(run.BiomeUseRecord, { TalentDrop = 1 })
    lu.assertEquals({ run.BiomeEncounterDepth, run.EncounterDepth }, { 4, 8 })
end

function TestSnapApply.testReslotsASpellWhoseRealisedTreeDiffers()
    local hero, _, restore = world({ { Name = "SpellPotionTrait" }, { Name = "TalentA", StackNum = 1 } })
    hero.SlottedSpell = { TraitName = "SpellPotionTrait", Talents = { { { Name = "TalentA", Invested = true } } } }
    _G.SpellData = { PotionSpell = { TraitName = "SpellPotionTrait" } }
    _G.DeepCopyTable = function(value) return value end
    _G.CreateTalentTree = function() error("the planned tree is realised through hexTree") end
    local realized
    local hexTree = { realize = function(tree)
        realized = tree
        return { { { Name = "TalentZ", Rarity = "Rare" } } }
    end }
    local value = frame()
    value.hexProgress.spellTraitKey, value.hexProgress.layoutKey = "SpellPotionTrait", "Lung"
    value.hexNodes = { nodes = { ["1:1"] = "TalentZ" }, investedNodes = { "1:1" } }
    lu.assertTrue(snap.apply(value, { hexTree = hexTree }))
    restore()
    lu.assertEquals(realized.nodes, { ["1:1"] = "TalentZ" })
    lu.assertEquals(names(hero), { "SpellPotionTrait", "TalentZ" })
    lu.assertTrue(hero.SlottedSpell.Talents[1][1].Invested)
end

function TestSnapApply.testACorrectionWritesNothingWhenTheHeroAlreadyMatches()
    local hero, log, restore = world({ { Name = "ZeusWeaponBoon", Rarity = "Common", StackNum = 1 } })
    lu.assertEquals(snap.correct(frame(), {}), "in-sync")
    lu.assertEquals({ names(hero), log.removed, log.added }, { { "ZeusWeaponBoon" }, {}, {} })
    local mismatch = { checkpoint = "snap-exit:traitInventory" }
    local calls = 0
    admission.verifyFrame = function()
        calls = calls + 1
        if calls == 1 then return nil, mismatch end
        return true
    end
    local outcome, difference = snap.correct(frame(), {})
    restore()
    lu.assertEquals({ outcome, difference }, { "corrected", mismatch })
    lu.assertEquals(log.removed[1].name, "ZeusWeaponBoon")
    lu.assertEquals(names(hero), {})
end

-- A correction that cannot hold reports every family that differed before the
-- write, and by kind the unwritable family, what still differs, or the error.
local function failingCorrection(value, afterWrite)
    local mismatch = { checkpoint = "snap-exit:keepsakes" }
    local differences, verifyFrame = admission.differences, admission.verifyFrame
    local reads = 0
    admission.verifyFrame = function() return nil, mismatch end
    admission.differences = function()
        reads = reads + 1
        if reads > 1 then return afterWrite end
        return {
            { family = "keepsakes", expected = { held = 1 }, observed = { held = 0 } },
            { family = "hermesDeliveries", expected = {}, observed = { "SpellDrop:8" } },
        }
    end
    local outcome, failure, report = snap.correct(value, {})
    admission.differences, admission.verifyFrame = differences, verifyFrame
    return outcome, failure, report
end

function TestSnapApply.testAWriteThatDoesNotHoldReportsWhatStillDiffers()
    local _, _, restore = world()
    local outcome, failure, report = failingCorrection(frame(), {
        { family = "keepsakes", expected = { held = 1 }, observed = { held = 0 } },
    })
    restore()
    lu.assertNil(outcome)
    lu.assertEquals(failure.checkpoint, "snap-exit:keepsakes")
    lu.assertEquals(report, {
        kind = "still-differs",
        before = {
            { family = "keepsakes", paths = { "keepsakes.held=1->0" } },
            { family = "hermesDeliveries", paths = { "hermesDeliveries.1=nil->SpellDrop:8" } },
        },
        after = { { family = "keepsakes", paths = { "keepsakes.held=1->0" } } },
    })
end

function TestSnapApply.testAnUnwritableFamilyIsNamedWithItsReason()
    local _, _, restore = world()
    local value = frame()
    value.rewardStores = { { name = "Missing", remainingEntryCounts = { 1 } } }
    local outcome, failure, report = failingCorrection(value, {})
    restore()
    lu.assertNil(outcome)
    lu.assertEquals(failure.outcome, "fault")
    lu.assertEquals({ report.kind, report.unwritable, #report.before },
        { "unwritable", { family = "reward-store", reason = "Missing undeclared" }, 2 })
end

function TestSnapApply.testAnErrorDuringTheWriteIsAFaultWithItsText()
    local _, _, restore = world()
    _G.ValidateMaxHealth = function() error("max health exploded") end
    local outcome, failure, report = failingCorrection(frame(), {})
    restore()
    lu.assertNil(outcome)
    lu.assertEquals({ failure.outcome, failure.checkpoint }, { "fault", "snap-apply" })
    lu.assertEquals(report.kind, "fault")
    lu.assertStrContains(report.err, "max health exploded")
    lu.assertEquals(#report.before, 2)
end

-- A fixture room that changes no traits: an unplanned boon and raised rarities
-- differ from its exit ledger, and the correction restores that ledger.
function TestSnapApply.testCorrectsTheFullTraitSetToARoomsExitLedger()
    local plan = assert(decoder.decode(fixtures.decode("fresh-file-fghi.execution.json")))
    local room
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.gameName == "F_Combat02" then room = occurrence break end
    end
    local value = frame()
    value.traits.equipped = room.diagnostics.beforeRoomExit.traits.equipped
    lu.assertTrue(#value.traits.equipped > 0)
    local live = { { Name = "ElementalRarityUpgradeBoon", Rarity = "Common", StackNum = 1 } }
    for _, row in ipairs(value.traits.equipped) do
        live[#live + 1] = { Name = row.traitKey, Rarity = "Rare", StackNum = row.level or 1 }
    end
    local hero, _, restore = world(live)
    admission.verifyFrame = realVerifyFrame
    local outcome, difference, before = snap.correct(value, {})
    restore()
    lu.assertEquals(outcome, "corrected")
    lu.assertEquals(difference.checkpoint, "snap-exit:traitInventory")
    lu.assertEquals(before[1].family, "traitInventory")
    local paths = table.concat(before[1].paths, " ")
    lu.assertStrContains(paths, "traitInventory.present.ElementalRarityUpgradeBoon=nil->{traitKey=ElementalRarityUpgradeBoon}")
    lu.assertStrContains(paths, ".rarity=Common->Rare")
    local planned = {}
    for _, row in ipairs(value.traits.equipped) do planned[#planned + 1] = row.traitKey end
    table.sort(planned)
    lu.assertEquals(names(hero), planned)
    for _, trait in ipairs(hero.Traits) do
        for _, row in ipairs(value.traits.equipped) do
            if row.traitKey == trait.Name then lu.assertEquals(trait.Rarity, row.rarity, trait.Name) end
        end
    end
end

function TestSnapApply.testDifferencesNameEachFamilyAndLeafWithoutWriting()
    local hero, log, restore = world({ { Name = "ZeusWeaponBoon", Rarity = "Common", StackNum = 1 } })
    local differences = admission.differences
    admission.differences = function()
        return { { family = "keepsakes", expected = { held = { { uses = 1, name = "Phial" } } },
            observed = { held = { { uses = 0, name = "Phial" } } } } }
    end
    local found = snap.differences(frame())
    admission.differences = differences
    restore()
    lu.assertEquals(found, { { family = "keepsakes", paths = { "keepsakes.held.1.uses=1->0" } } })
    lu.assertEquals({ names(hero), log.removed, log.added }, { { "ZeusWeaponBoon" }, {}, {} })
end

function TestSnapApply.testRejectsAnUndeclaredStoreOrMissingTreeBeforeAnyWrite()
    local hero, log, restore = world({ { Name = "ZeusWeaponBoon", Rarity = "Common", StackNum = 1 } })
    local value = frame()
    value.rewardStores = { { name = "Missing", remainingEntryCounts = { 1 } } }
    local ok, failure = apply(value)
    lu.assertNil(ok)
    lu.assertEquals({ failure.outcome, failure.checkpoint }, { "fault", "snap:reward-store" })
    value.rewardStores = {}
    value.hexProgress.spellTraitKey = "SpellPotionTrait"
    value.hexNodes.nodes = { ["1:1"] = "TalentZ" }
    ok, failure = apply(value)
    restore()
    lu.assertNil(ok)
    lu.assertEquals(failure.checkpoint, "snap:hex-tree")
    lu.assertEquals(names(hero), { "ZeusWeaponBoon" })
    lu.assertEquals(log.removed, {})
end

-- Run 1018: the plan swaps Jeweled Pom for Athena at a rack the player skipped.
local function spentPomFrame()
    local value = frame()
    value.keepsakes.held = {
        { name = "HadesAndPersephoneKeepsake", rarity = "Rare", slotted = false },
        { name = "AthenaEncounterKeepsake", rarity = "Epic", slotted = true },
    }
    value.retainedEffects.keepsakes.jeweledPom = {
        grantedTraitKey = "HadesDashSweepBoon", active = false, levels = 3, acquisitionIdentity = "pom",
    }
    return value
end

local function pom(slot)
    return { Name = "HadesAndPersephoneKeepsake", Rarity = "Rare", Slot = slot, FatedBoonLevelBonus = 3 }
end

local function readPom(value)
    return keepsakeConformance.read(_G.CurrentRun, _G.GameState, value.retainedEffects.keepsakes).jeweledPom
end

function TestSnapApply.testASnappedSwapOffJeweledPomRunsTheRackClosesFateEffects()
    local hero, log, restore = world({ pom("Keepsake"), { Name = "HadesDashSweepBoon", GrantedTrait = true } })
    local gameState = _G.GameState
    gameState.FatedStatus, gameState.LastAwardTrait = "Fated", "HadesAndPersephoneKeepsake"
    local value = spentPomFrame()
    lu.assertTrue(apply(value))
    local observed = readPom(value)
    restore()
    lu.assertEquals(names(hero), { "AthenaEncounterKeepsake", "HadesAndPersephoneKeepsake" })
    lu.assertEquals({ gameState.LastAwardTrait, gameState.FatedStatus },
        { "AthenaEncounterKeepsake", "Unfated" })
    -- Removed natively as the rack close does, not by the modeled-trait pass.
    lu.assertEquals(log.removed, { { name = "HadesDashSweepBoon" } })
    lu.assertEquals(observed, value.retainedEffects.keepsakes.jeweledPom)
end

function TestSnapApply.testASpentJeweledPomStillFatedIsSettledWithoutASwap()
    local hero, log, restore = world({ pom(nil), { Name = "AthenaEncounterKeepsake", Rarity = "Epic", Slot = "Keepsake" } })
    local gameState = _G.GameState
    -- The rack removed the grant, but its UpdateFateStatus never ran.
    gameState.FatedStatus, gameState.LastAwardTrait = "Fated", "AthenaEncounterKeepsake"
    local value = spentPomFrame()
    lu.assertTrue(apply(value))
    local observed = readPom(value)
    restore()
    lu.assertEquals(names(hero), { "AthenaEncounterKeepsake", "HadesAndPersephoneKeepsake" })
    lu.assertEquals(gameState.FatedStatus, "Unfated")
    lu.assertEquals({ log.removed, log.fateUpdates }, { {}, 1 })
    lu.assertEquals(observed, value.retainedEffects.keepsakes.jeweledPom)
end

function TestSnapApply.testASpentJeweledPomRemovesALiveGrantWhateverTheStatus()
    local hero, log, restore = world({
        pom(nil), { Name = "AthenaEncounterKeepsake", Rarity = "Epic", Slot = "Keepsake" },
        { Name = "HadesDashSweepBoon", GrantedTrait = true },
    })
    local gameState = _G.GameState
    gameState.FatedStatus, gameState.LastAwardTrait = "Unfated", "AthenaEncounterKeepsake"
    lu.assertTrue(apply(spentPomFrame()))
    restore()
    lu.assertEquals(names(hero), { "AthenaEncounterKeepsake", "HadesAndPersephoneKeepsake" })
    lu.assertEquals({ log.removed, gameState.FatedStatus }, { { { name = "HadesDashSweepBoon" } }, "Unfated" })
end

function TestSnapApply.testAnUnchangedSlotWithoutASpentPomLeavesFateAlone()
    local hero, log, restore = world({ pom("Keepsake"), { Name = "HadesDashSweepBoon", GrantedTrait = true } })
    local gameState = _G.GameState
    gameState.FatedStatus, gameState.LastAwardTrait = "Fated", "HadesAndPersephoneKeepsake"
    local value = frame()
    value.keepsakes.held = { { name = "HadesAndPersephoneKeepsake", rarity = "Rare", slotted = true } }
    value.traits.equipped = { { traitKey = "HadesDashSweepBoon" } }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals(names(hero), { "HadesAndPersephoneKeepsake", "HadesDashSweepBoon" })
    lu.assertEquals({ log.removed, log.fateUpdates, gameState.FatedStatus }, { {}, 0, "Fated" })
end

-- A snapped Metallic Droplet, equipped or held as Echo's copy, starts its full
-- timer as its skipped acquire would; a rank re-equip starts it again.
function TestSnapApply.testASnappedMetallicDropletStartsItsTimer()
    for _, case in ipairs({
        { held = { { Name = "AthenaEncounterKeepsake", Rarity = "Epic", Slot = "Keepsake" } }, slotted = true },
        { held = { { Name = "TimedBuffKeepsake", Rarity = "Common", Slot = "Keepsake", CurrentTime = 12,
            AcquireFunctionName = "StartHermesKeepsakeTimer", StartingTime = 300 } }, slotted = true },
        { held = { { Name = "AthenaEncounterKeepsake", Rarity = "Epic", Slot = "Keepsake" } }, slotted = false },
    }) do
        local hero, _, restore = world(case.held)
        local value = frame()
        value.keepsakes.held = case.slotted and { { name = "TimedBuffKeepsake", rarity = "Epic", slotted = true } }
            or { { name = "AthenaEncounterKeepsake", rarity = "Epic", slotted = true },
                { name = "TimedBuffKeepsake", rarity = "Common", slotted = false } }
        lu.assertTrue(apply(value))
        restore()
        local droplet
        for _, trait in ipairs(hero.Traits) do
            if trait.Name == "TimedBuffKeepsake" then droplet = trait end
        end
        lu.assertEquals(droplet.CurrentTime, 300)
    end
end

-- A re-added loan carries its StoredGold and spends nothing; a newly taken one
-- stores the gold held before snap plus its return at the installed rarity and
-- spends that gold, as BankGold does.
function TestSnapApply.testALoanKeepsItsStoredGoldAndANewOneBanksTheHeldGold()
    local hero, _, restore = world({ { Name = "BankBoon", Rarity = "Common", StackNum = 1, StoredGold = 310,
        AcquireFunctionName = "BankGold" } })
    local value = frame()
    value.traits.equipped = { { traitKey = "BankBoon", rarity = "Rare", level = 1 } }
    lu.assertTrue(apply(value))
    lu.assertEquals({ hero.Traits[1].Rarity, hero.Traits[1].StoredGold }, { "Rare", 310 })
    restore()

    local empty, _, restoreEmpty = world({})
    local gameState = _G.GameState
    gameState.Resources = { Money = 140 }
    local spends = {}
    local priorSpend = _G.SpendResource
    -- ResourceLogic.SpendResource's write, recorded with BankGold's arguments.
    _G.SpendResource = function(name, amount, source, args)
        spends[#spends + 1] = { name, amount, source, args }
        gameState.Resources[name] = gameState.Resources[name] - amount
        return true
    end
    lu.assertTrue(apply(value))
    _G.SpendResource = priorSpend
    restoreEmpty()
    lu.assertEquals({ empty.Traits[1].Name, empty.Traits[1].Rarity, empty.Traits[1].StoredGold },
        { "BankBoon", "Rare", 140 + 75 })
    lu.assertEquals(gameState.Resources.Money, 0)
    lu.assertEquals(spends, { { "Money", 140, "DionysusBank",
        { NoLifetimeEffect = true, SkipQuestStatusCheck = true, SkipResourceSpendPresentation = true } } })
end

-- The frame's Fated status settles a status the native rack close left stale.
function TestSnapApply.testTheFramesFatedStatusSettlesAStaleOne()
    local _, log, restore = world({ pom("Keepsake"), { Name = "HadesDashSweepBoon", GrantedTrait = true } })
    local gameState = _G.GameState
    gameState.FatedStatus, gameState.LastAwardTrait = "Unknown", "HadesAndPersephoneKeepsake"
    local value = frame()
    value.keepsakes.held = { { name = "HadesAndPersephoneKeepsake", rarity = "Rare", slotted = true } }
    value.keepsakes.fatedStatus = "Fated"
    value.traits.equipped = { { traitKey = "HadesDashSweepBoon" } }
    lu.assertTrue(apply(value))
    restore()
    lu.assertEquals({ gameState.FatedStatus, log.fateUpdates, log.removed }, { "Fated", 0, {} })
end
