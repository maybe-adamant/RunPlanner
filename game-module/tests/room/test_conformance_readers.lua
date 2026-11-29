-- luacheck: globals TestConformanceReaders
local lu = require("luaunit")
local readers = require("mods.room.conformance.readers")
local proof = require("mods.room.conformance.proof")
local admission = require("mods.room.conformance.admission")
local protocolConformance = require("mods.protocol.conformance")
local json = require("mods.protocol.json")
local chaos = require("mods.traits.chaos")
local nativeGame = require("tests.harness.native_game")

TestConformanceReaders = {}

function TestConformanceReaders:setUp()
    self.restoreNative = nativeGame.install({
        GetNumShrineUpgrades = nativeGame.noShrineUpgrades,
    })
end

function TestConformanceReaders:tearDown()
    self.restoreNative()
end

local function admissionFixture()
    local priorGame, priorRun, priorTraitCount, priorLoot = _G.GameState, _G.CurrentRun, _G.GetTraitCount,
        _G.LootData
    local entry = {
        traits = {
            equipped = {
                { traitKey = "StaffDoubleAttackTrait", rarity = "Legendary", level = 2, hammerRank = "RankII" },
            },
            elements = { Aether = 0, Earth = 2, Air = 0, Fire = 0, Water = 0 },
            bannedTraitKeys = {},
        },
        arcana = { active = {} },
        vows = { configuredRanks = {}, effectiveRanks = {}, disabledKeys = {} },
        keepsakes = { held = {} },
        equipment = {},
        hexNodes = { nodes = {}, investedNodes = {} },
        artificer = json.null,
        chaos = { active = {}, matured = {} },
        godPool = { acquiredSourceKeys = { "ZeusUpgrade" }, effectiveSourceKeys = {}, capNarrowed = false },
        retainedEffects = {
            steadyGrowth = {},
            hermesShrineDeliveries = {},
            keepsakes = {
                olympianSources = {}, jeweledPom = json.null, experimentalHammers = {},
                callingCard = json.null, timePiece = json.null, figLeaf = json.null,
                gorgon = json.null, phial = json.null, figurine = json.null,
                stone = json.null, transcendentEmbryo = json.null,
            },
            stygianWell = {
                sparkUses = 0, yarnUses = 0, hymnUses = 0,
                discountUses = {}, emptySlotUses = {}, extendedUses = 0,
            },
        },
        rewardPriorities = {},
        hexProgress = {
            talentKeys = {}, closed = false, bankedPathPoints = 0, investedPathPoints = 0,
            olympianTalentInvested = false,
        },
        forfeit = "inactive",
    }
    local occurrence = { diagnostics = { roomEntered = entry } }
    _G.GameState = {}
    _G.LootData = { ZeusUpgrade = { GodLoot = true }, PoseidonUpgrade = { GodLoot = true },
        HermesUpgrade = { GodLoot = false } }
    _G.CurrentRun = {
        Hero = {
            TraitDictionary = { BaseStaffAspect = true },
            Traits = { { Name = "StaffDoubleAttackTrait", Rarity = "Legendary" } },
            Elements = { Earth = 2 },
        },
        RewardPriorities = {},
        LootTypeHistory = { ZeusUpgrade = 2, HermesUpgrade = 1 },
    }
    _G.GetTraitCount = function() return 2 end
    return occurrence, function()
        _G.GameState, _G.CurrentRun, _G.GetTraitCount, _G.LootData = priorGame, priorRun, priorTraitCount, priorLoot
    end
end

function TestConformanceReaders.testSupportBoundaryIsExactlyTheReachedFGFactSet()
    local active = {
        traitInventory = true,
        elementCounts = true,
        steadyGrowth = true,
        chaos = true,
        keepsakeEffects = true,
        rewardPriorities = true,
        pathOfStars = true,
        forfeit = true,
        stygianWell = true,
        keepsakes = true,
        equipment = true,
        arcana = true,
        vows = true,
        chaosValues = true,
        hexNodes = true,
        fieldsMaxDoorsRolled = true,
    }
    for kind in pairs(active) do lu.assertTrue(readers.supports(kind), kind) end
    for _, kind in ipairs({ "echoShopDuplicate", "hermesShrineDeliveries" }) do
        lu.assertFalse(readers.supports(kind), kind)
    end
end

function TestConformanceReaders.testStartRoomSelfCheckAcceptsACompleteEntryMatch()
    local occurrence, restore = admissionFixture()
    local ok, errorValue = admission.verify(occurrence)
    restore()
    lu.assertTrue(ok, errorValue)
end

function TestConformanceReaders.testIxionInstancesAreProvedAtAdmissionAndRoomExit()
    local occurrence, restore = admissionFixture()
    local entry = occurrence.diagnostics.roomEntered
    entry.retainedEffects.stygianWell.sparkUses = 3
    for _ = 1, 3 do
        table.insert(_G.CurrentRun.Hero.Traits, { Name = "TemporaryForcedSecretDoorTrait", RemainingUses = 1 })
    end
    local ok, mismatch = admission.verify(occurrence)
    lu.assertTrue(ok, mismatch)
    local expected = assert(protocolConformance.resolve(
        assert(json.decode('{"facts":[{"kind":"stygianWell"}]}')), entry, "conformance"))
    local observed = readers.read("stygianWell", _G.CurrentRun)
    lu.assertTrue(proof.compare("stygianWell", expected.stygianWell, observed))
    table.remove(_G.CurrentRun.Hero.Traits)
    lu.assertNil(proof.compare("stygianWell", expected.stygianWell,
        readers.read("stygianWell", _G.CurrentRun)))
    ok, mismatch = admission.verify(occurrence)
    restore()
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "practice-start:stygianWell")
    lu.assertEquals(entry.retainedEffects.stygianWell.sparkUses, 3)
end

function TestConformanceReaders.testNumericProofToleratesOnlyRoundoffAndPreservesStructure()
    for _, values in ipairs({
        { 1.2, (1 + 1.2) - 1 },
        { 0.3, 0.1 + 0.2 },
        { 0, 1e-9 },
        { 1e-9, 0 },
    }) do
        lu.assertTrue(proof.compare("state", { values = { values[1] } }, { values = { values[2] } }))
    end
    for _, values in ipairs({
        { 0, 1.01e-9 }, { 1.2, 1.2001 }, { 1000000, 1000000.0001 },
        { 3, 4 }, { 1.2, "1.2" }, { 1, true },
        { math.huge, math.huge }, { -math.huge, -math.huge }, { 0/0, 0/0 },
    }) do
        local ok, mismatch = proof.compare("state", { value = values[1] }, { value = values[2] })
        lu.assertNil(ok)
        lu.assertEquals(mismatch.checkpoint, "state")
    end
    lu.assertNil(proof.compare("state", { count = 3 }, {}))
    lu.assertNil(proof.compare("state", {}, { count = 3 }))
    lu.assertNil(proof.compare("state", { "one", "two" }, { "two", "one" }))
    lu.assertNil(proof.compare("state", "Epic", "Rare"))
end

function TestConformanceReaders.testEmbryoOperandRoundTripsAtRoomExitAndStartRoomSelfCheck()
    for _, row in ipairs({
        { "ChaosWeaponBlessing", "damageBonus", 1.2 },
        { "ChaosSpecialBlessing", "damageBonus", 1.2 },
        { "ChaosCastBlessing", "damageBonus", 1.2 },
        { "ChaosMoneyBlessing", "moneyBonus", 0.4 },
        { "ChaosManaCostBlessing", "costReduction", 0.3 },
    }) do
        local key, operand, value = row[1], row[2], row[3]
        local occurrence, restore = admissionFixture()
        local expected = occurrence.diagnostics.roomEntered.retainedEffects.keepsakes
        expected.transcendentEmbryo = {
            origin = "ordinary", rarity = "Epic", progress = 0,
            markedBlessingKey = key, markedBlessingValues = { [operand] = value },
            markedBlessingAcquisitionIdentity = "embryo-acquisition",
        }
        local blessing = chaos.applyBlessing({
            Name = key, Rarity = "Epic", FromChaosKeepsake = true,
            AddOutgoingDamageModifiers = {}, ManaCostModifiers = {},
        }, key, { [operand] = value })
        table.insert(_G.CurrentRun.Hero.Traits, {
            Name = "RandomBlessingKeepsake", Rarity = "Epic", CurrentRoom = 0,
        })
        table.insert(_G.CurrentRun.Hero.Traits, blessing)
        occurrence.diagnostics.roomEntered.chaos.matured = {
            { blessingKey = key, rarity = "Epic", blessingValues = { [operand] = value } },
        }
        occurrence.roomExitConformance = { facts = { { kind = "keepsakeEffects" } } }
        occurrence.conformanceExpected = { keepsakeEffects = expected }
        local function read(kind, factExpected)
            return readers.read(kind, _G.CurrentRun, _G.GameState, factExpected)
        end
        local observed = read("keepsakeEffects", expected)
        lu.assertTrue(observed.transcendentEmbryo.markedBlessingValues[operand] ~= value, key)
        local exitOk = proof.prove(occurrence, read)
        local admissionOk = admission.verify(occurrence)

        chaos.applyBlessing(blessing, key, { [operand] = value + 0.01 })
        local wrongExit, exitMismatch = proof.prove(occurrence, read)
        local wrongAdmission, admissionMismatch = admission.verify(occurrence)
        restore()
        lu.assertTrue(exitOk, key)
        lu.assertTrue(admissionOk, key)
        lu.assertNil(wrongExit, key)
        lu.assertEquals(exitMismatch.checkpoint, "room-exit-conformance:keepsakeEffects")
        lu.assertNil(wrongAdmission, key)
        lu.assertEquals(admissionMismatch.checkpoint, "practice-start:keepsakeEffects")
    end
end

local function freshIntro(gameName)
    local fixtures = require("tests/harness/fixture_loader")
    local decoder = require("mods.protocol.decoder")
    local plan = assert(decoder.decode(fixtures.decode("fresh-file-fghi.execution.json")))
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.gameName == gameName then return occurrence end
    end
end

-- Only the traitInventory fact (JSON text), with the hero holding exactly the published exit rows.
local function proveInventory(occurrence, fact, extraTrait, dropTrait)
    local record = assert(json.decode('{"facts":[' .. fact .. ']}'))
    local expected = assert(protocolConformance.resolve(record, occurrence.diagnostics, "conformance"))
    local levels, heroTraits = {}, {}
    for _, row in ipairs(occurrence.diagnostics.beforeRoomExit.traits.equipped) do
        if row.traitKey ~= dropTrait then
            heroTraits[#heroTraits + 1] = { Name = row.traitKey, Rarity = row.rarity }
            levels[row.traitKey] = row.level
        end
    end
    if extraTrait then heroTraits[#heroTraits + 1] = { Name = extraTrait } end
    local priorRun, priorCount = _G.CurrentRun, _G.GetTraitCount
    _G.CurrentRun = { Hero = { Traits = heroTraits } }
    _G.GetTraitCount = function(_, args) return levels[args.Name] or 1 end
    local ok, mismatch = proof.prove({ roomExitConformance = record, conformanceExpected = expected },
        function(kind, factExpected) return readers.read(kind, _G.CurrentRun, nil, factExpected) end)
    _G.CurrentRun, _G.GetTraitCount = priorRun, priorCount
    return ok, mismatch
end

-- The room's own published conformance over a hero holding its exit ledger;
-- `change` edits the hero. Families other than the trait set read as planned.
local function proveOwnExit(occurrence, change)
    local levels, heroTraits = {}, {}
    for _, row in ipairs(occurrence.diagnostics.beforeRoomExit.traits.equipped) do
        heroTraits[#heroTraits + 1] = { Name = row.traitKey,
            Rarity = row.hammerRank == "RankII" and "Legendary" or row.rarity }
        levels[row.traitKey] = row.level
    end
    if change then change(heroTraits) end
    local priorRun, priorCount = _G.CurrentRun, _G.GetTraitCount
    _G.CurrentRun = { Hero = { Traits = heroTraits } }
    _G.GetTraitCount = function(_, args) return levels[args.Name] or 1 end
    local ok, mismatch = proof.prove(occurrence, function(kind, expected)
        if kind == "rewardStores" then return { expected = expected, observed = expected } end
        if kind ~= "traitInventory" then return expected end
        return readers.read(kind, _G.CurrentRun, nil, expected)
    end)
    _G.CurrentRun, _G.GetTraitCount = priorRun, priorCount
    return ok, mismatch
end

function TestConformanceReaders.testAnUnplannedBoonFailsTheExitOfARoomThatChangesNoTraits()
    local room = freshIntro("F_Combat02")
    for _, fact in ipairs(room.roomExitConformance.facts) do lu.assertNotEquals(fact.kind, "traitInventory") end
    lu.assertTrue(#room.diagnostics.beforeRoomExit.traits.equipped > 0)
    lu.assertTrue(proveOwnExit(room))
    local ok, mismatch = proveOwnExit(room, function(heroTraits)
        heroTraits[#heroTraits + 1] = { Name = "ElementalRarityUpgradeBoon", Rarity = "Common" }
    end)
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:traitInventory")
    lu.assertEquals(#mismatch.observed.present, #mismatch.expected.present + 1)
    local extra
    for _, row in ipairs(mismatch.observed.present) do
        if row.traitKey == "ElementalRarityUpgradeBoon" then extra = row end
    end
    lu.assertEquals(extra, { traitKey = "ElementalRarityUpgradeBoon" })
    ok, mismatch = proveOwnExit(room, function(heroTraits) heroTraits[1].Rarity = "Rare" end)
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:traitInventory")
end

function TestConformanceReaders.testTraitsOutsideTheTrackedSetNeverFailAnExit()
    local room = freshIntro("F_Combat02")
    lu.assertTrue(proveOwnExit(room, function(heroTraits)
        heroTraits[#heroTraits + 1] = { Name = "DiminishingDodgeBoon", Rarity = "Common" }
        heroTraits[#heroTraits + 1] = { Name = "ChaosHealthCurse", RemainingUses = 2 }
        heroTraits[#heroTraits + 1] = { Name = "ChamberHealthMetaUpgrade" }
        heroTraits[#heroTraits + 1] = { Name = "SpellLaserTrait" }
        heroTraits[#heroTraits + 1] = { Name = "FallbackGold", Rarity = "Common" }
    end))
end

function TestConformanceReaders.testErisCurseIsProvedInBothDirectionsAtRoomExit()
    local gIntro = freshIntro("G_Intro")
    local marked = '{"kind":"traitInventory"}'
    lu.assertTrue(proveInventory(gIntro, marked))
    -- Eris marked but absent.
    local ok, mismatch = proveInventory(gIntro, marked, nil, "ErisCurseTrait")
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:traitInventory")
    -- Eris present but unmarked at a host that asserts her curse absent.
    local hIntro = freshIntro("H_Intro")
    local unmarked = '{"kind":"traitInventory","absentTraitKeys":["ErisCurseTrait"]}'
    hIntro.diagnostics.beforeRoomExit.traits.equipped = {}
    hIntro.diagnostics.roomEntered.traits.equipped = {}
    lu.assertTrue(proveInventory(hIntro, unmarked))
    ok, mismatch = proveInventory(hIntro, unmarked, "ErisCurseTrait")
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:traitInventory")
    lu.assertEquals(mismatch.observed.present, { { traitKey = "ErisCurseTrait" } })
end

function TestConformanceReaders.testStartRoomSelfCheckDispatchesEveryNamedFamilyToTheOrdinaryReader()
    local occurrence, restore = admissionFixture()
    local expected = assert(protocolConformance.admissionExpected(occurrence.diagnostics))
    local priorRead, calls = readers.read, {}
    readers.read = function(kind)
        calls[kind] = (calls[kind] or 0) + 1
        return expected[kind]
    end
    local ok, errorValue = admission.verify(occurrence)
    readers.read = priorRead
    restore()
    lu.assertTrue(ok, errorValue)
    for _, kind in ipairs({
        "traitInventory", "elementCounts", "steadyGrowth", "chaos", "keepsakeEffects",
        "rewardPriorities", "pathOfStars", "forfeit", "stygianWell",
        "keepsakes", "equipment", "arcana", "vows", "chaosValues", "hexNodes", "hermesDeliveries", "interactedGods",
    }) do
        lu.assertEquals(calls[kind], 1, kind)
    end
end

function TestConformanceReaders.testStartRoomSelfCheckRejectsModeledTraitDifference()
    local occurrence, restore = admissionFixture()
    _G.CurrentRun.Hero.Traits[1].Rarity = "Rare"
    local ok, mismatch = admission.verify(occurrence)
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "practice-start:traitInventory")
    restore()
end

-- Snap's verify reads pending Hermes orders, so a frame differing only there is corrected.
function TestConformanceReaders.testFrameCheckReadsPendingHermesOrdersAsAMultiset()
    local occurrence, restore = admissionFixture()
    local entry = occurrence.diagnostics.roomEntered
    local traits = _G.CurrentRun.Hero.Traits
    traits[#traits + 1] = { Name = "StorePendingDeliveryItem", ShopItemName = "BlindBoxLoot", RemainingUses = 8 }
    traits[#traits + 1] = { Name = "StorePendingDeliveryItem", ShopItemName = "SpellDrop", RemainingUses = 8 }
    _G.CurrentRun.PendingSpellDrop = true
    local unplanned, mismatch = admission.verify(occurrence)
    local function order(rewardType, uses)
        return { sourceKey = "s", sourceOccurrenceId = "o", generationKey = "g", rewardType = rewardType,
            remainingUses = uses, rushed = false }
    end
    entry.retainedEffects.hermesShrineDeliveries = { order("SpellDrop", 8), order("BlindBoxLoot", 8) }
    local planned = admission.verify(occurrence)
    entry.retainedEffects.hermesShrineDeliveries = { order("SpellDrop", 6), order("BlindBoxLoot", 8) }
    local stale, usesMismatch = admission.verify(occurrence)
    restore()
    lu.assertNil(unplanned)
    lu.assertEquals(mismatch, {
        checkpoint = "practice-start:hermesDeliveries", family = "hermesDeliveries",
        expected = {}, observed = { "BlindBoxLoot:8", "SpellDrop:8" },
    })
    lu.assertTrue(planned)
    lu.assertNil(stale)
    lu.assertEquals(usesMismatch.observed, { "BlindBoxLoot:8", "SpellDrop:8" })
end

function TestConformanceReaders.testFrameCheckReadsTheInteractedGodLoots()
    local occurrence, restore = admissionFixture()
    _G.CurrentRun.LootTypeHistory.PoseidonUpgrade = 1
    local ok, mismatch = admission.verify(occurrence)
    restore()
    lu.assertNil(ok)
    lu.assertEquals({ mismatch.checkpoint, mismatch.expected, mismatch.observed },
        { "practice-start:interactedGods", { "ZeusUpgrade" }, { "PoseidonUpgrade", "ZeusUpgrade" } })
    lu.assertFalse(readers.supports("interactedGods"))
end

function TestConformanceReaders.testAPendingSpellDropFlagWithoutAnOrderIsNotADifference()
    local run = { Hero = { Traits = {} }, PendingSpellDrop = true }
    lu.assertEquals(readers.read("hermesDeliveries", run), {})
    run.Hero.Traits = { { Name = "StorePendingDeliveryItem", ShopItemName = "SpellDrop", RemainingUses = 2 } }
    lu.assertEquals(readers.read("hermesDeliveries", run), { "SpellDrop:2" })
    lu.assertFalse(readers.supports("hermesDeliveries"))
end

function TestConformanceReaders.testEveryRoomExitChecksPendingHermesOrdersFromItsFrame()
    local function order(rewardType, uses)
        return { sourceKey = "s", sourceOccurrenceId = "o", generationKey = "g", rewardType = rewardType,
            remainingUses = uses, rushed = false }
    end
    local occurrence = { diagnostics = { beforeRoomExit = { retainedEffects = {
        hermesShrineDeliveries = { order("MaxManaDrop", 4), order("ArmorBoost", 2) },
    } } } }
    local run = { Hero = { Traits = {
        { Name = "StorePendingDeliveryItem", ShopItemName = "ArmorBoost", RemainingUses = 2 },
        { Name = "StorePendingDeliveryItem", ShopItemName = "MaxManaDrop", RemainingUses = 4 },
    } } }
    local function read(kind, expected) return readers.read(kind, run, nil, expected) end
    lu.assertTrue(proof.prove(occurrence, read))
    local traits = run.Hero.Traits
    traits[#traits + 1] = { Name = "StorePendingDeliveryItem", ShopItemName = "SpellDrop", RemainingUses = 8 }
    run.PendingSpellDrop = true
    local ok, mismatch = proof.prove(occurrence, read)
    lu.assertNil(ok)
    lu.assertEquals(mismatch, {
        checkpoint = "room-exit-conformance:hermesDeliveries",
        expected = { "ArmorBoost:2", "MaxManaDrop:4" },
        observed = { "ArmorBoost:2", "MaxManaDrop:4", "SpellDrop:8" },
    })
    lu.assertTrue(proof.prove({}, read))
end

function TestConformanceReaders.testStartRoomSelfCheckIgnoresExtraTraitsAndDiagnosticOnlyState()
    local occurrence, restore = admissionFixture()
    _G.CurrentRun.Hero.Traits[#_G.CurrentRun.Hero.Traits + 1] = {
        Name = "UnmodeledNativeTrait", Rarity = "Common",
    }
    occurrence.diagnostics.roomEntered.counters = { routeEncounterDepth = 999 }
    occurrence.diagnostics.roomEntered.bags = { { storeKey = "unrelated", remaining = { kind = "exact", count = 99 } } }
    local ok, errorValue = admission.verify(occurrence)
    restore()
    lu.assertTrue(ok, errorValue)
end

function TestConformanceReaders.testDisposableNpcTraitsDoNotRequirePresenceOrAbsenceAtCheckpoints()
    for _, key in ipairs({
        "AgilityCostume", "ManaCostume", "VitalityCostume", "HighArmorCostume",
        "CastDamageCostume", "IncomeCostume", "SpellCostume", "EscalatingCostume",
        "BreakInvincibleArmorBoon", "BreakExplosiveArmorBoon", "DiminishingDodgeBoon",
    }) do
        local occurrence, restore = admissionFixture()
        local entry = occurrence.diagnostics.roomEntered
        entry.traits.equipped[2] = { traitKey = key }
        occurrence.diagnostics.beforeRoomExit = { traits = { equipped = entry.traits.equipped } }
        occurrence.roomExitConformance = assert(json.decode('{"facts":[{"kind":"traitInventory"}]}'))
        occurrence.conformanceExpected = assert(protocolConformance.resolve(
            occurrence.roomExitConformance, occurrence.diagnostics, "roomExitConformance"))
        local function read(kind, expected)
            return readers.read(kind, _G.CurrentRun, _G.GameState, expected)
        end
        for _, armorPresent in ipairs({ false, true }) do
            _G.CurrentRun.Hero.Traits[2] = armorPresent and { Name = key, CurrentArmor = 30 } or nil
            lu.assertTrue(proof.prove(occurrence, read), key)
            lu.assertTrue(admission.verify(occurrence), key)
        end
        -- The native trait may survive even if the retained history no longer
        -- names it. Neither side of inventory conformance owns its depletion.
        occurrence.diagnostics.beforeRoomExit.traits.equipped = { entry.traits.equipped[1] }
        occurrence.conformanceExpected = assert(protocolConformance.resolve(
            occurrence.roomExitConformance, occurrence.diagnostics, "roomExitConformance"))
        lu.assertEquals(occurrence.conformanceExpected.traitInventory.absent, {})
        lu.assertTrue(proof.prove(occurrence, read), key)
        lu.assertEquals(entry.traits.equipped[2], { traitKey = key })
        restore()
    end
end

function TestConformanceReaders.testNonArmorNpcTraitsStillRequireInventoryConformance()
    local occurrence, restore = admissionFixture()
    local entry = occurrence.diagnostics.roomEntered
    entry.traits.equipped[2] = { traitKey = "FocusAttackDamageTrait" }
    occurrence.diagnostics.beforeRoomExit = entry
    occurrence.roomExitConformance = assert(json.decode('{"facts":[{"kind":"traitInventory"}]}'))
    occurrence.conformanceExpected = assert(protocolConformance.resolve(
        occurrence.roomExitConformance, occurrence.diagnostics, "roomExitConformance"))
    local function read(kind, expected)
        return readers.read(kind, _G.CurrentRun, _G.GameState, expected)
    end
    local exitOk, exitMismatch = proof.prove(occurrence, read)
    local admissionOk, admissionMismatch = admission.verify(occurrence)
    restore()
    lu.assertNil(exitOk)
    lu.assertEquals(exitMismatch.checkpoint, "room-exit-conformance:traitInventory")
    lu.assertNil(admissionOk)
    lu.assertEquals(admissionMismatch.checkpoint, "practice-start:traitInventory")
end

function TestConformanceReaders.testTraitInventoryReadsEveryTrackedTraitAndNamedUntrackedRemovals()
    local expected = {
        present = {
            { traitKey = "StaffDoubleAttackTrait", rarity = "Legendary", hammerRank = "RankII" },
            { traitKey = "ZeusWeaponBoon", rarity = "Rare", level = 2 },
        },
        absent = { "SpellLaserTrait" },
    }
    local run = { Hero = { Traits = {
        { Name = "StaffDoubleAttackTrait", Rarity = "Legendary" },
        { Name = "ZeusWeaponBoon", Rarity = "Rare", StackNum = 2 },
        { Name = "UnmodeledTrait", Rarity = "Common", StackNum = 9 },
        { Name = "DiminishingDodgeBoon", Rarity = "Common" },
    } } }
    local priorGetTraitCount = _G.GetTraitCount
    _G.GetTraitCount = function(hero, args)
        for _, trait in ipairs(hero.Traits) do
            if trait.Name == args.Name then return trait.StackNum or 1 end
        end
        return 0
    end
    local occurrence = {
        roomExitConformance = { facts = { { kind = "traitInventory" } } },
        conformanceExpected = { traitInventory = expected },
    }
    local function read() return readers.read("traitInventory", run, nil, expected) end
    lu.assertEquals(read(), expected)
    lu.assertTrue(proof.prove(occurrence, read))

    -- A tracked extra is read without published fields; a named untracked trait still held fails.
    run.Hero.Traits[#run.Hero.Traits + 1] = { Name = "ElementalRarityUpgradeBoon", Rarity = "Rare" }
    lu.assertEquals(read().present[1], { traitKey = "ElementalRarityUpgradeBoon" })
    lu.assertNil(proof.prove(occurrence, read))
    table.remove(run.Hero.Traits)
    run.Hero.Traits[#run.Hero.Traits + 1] = { Name = "SpellLaserTrait" }
    lu.assertEquals(read().absent, {})
    lu.assertNil(proof.prove(occurrence, read))
    _G.GetTraitCount = priorGetTraitCount
end

function TestConformanceReaders.testTraitInventoryReadsTheEquippedNativeStackCountByName()
    local expected = {
        present = { { traitKey = "AphroditeSpecialBoon", rarity = "Epic", level = 4 } },
        absent = {},
    }
    local run = { Hero = { Traits = {
        { Name = "AphroditeSpecialBoon", Rarity = "Epic", StackNum = 1 },
    } } }
    local priorGetTraitCount = _G.GetTraitCount
    _G.GetTraitCount = function(hero, args)
        lu.assertEquals(hero, run.Hero)
        lu.assertEquals(args, { Name = "AphroditeSpecialBoon" })
        return 4
    end

    local observed = readers.read("traitInventory", run, nil, expected)
    _G.GetTraitCount = priorGetTraitCount

    lu.assertEquals(observed, expected)
end

function TestConformanceReaders.testReachableReadersProjectNativeState()
    local run = { Hero = { Traits = {}, Elements = { Earth = 2 } }, RewardPriorities = { "Boon" } }
    lu.assertEquals(readers.read("steadyGrowth", run, nil, {}), {})
    lu.assertEquals(readers.read("chaos", run), { active = {}, matured = {} })
    local keepsakes = readers.read("keepsakeEffects", run, nil, {})
    lu.assertEquals(keepsakes.olympianSources, {})
    lu.assertEquals(keepsakes.experimentalHammers, {})
    lu.assertTrue(require("mods/protocol/json").isNull(keepsakes.figurine))
    lu.assertEquals(readers.read("rewardPriorities", run), { "Boon" })
    lu.assertEquals(readers.read("elementCounts", run), {
        Aether = 0, Earth = 2, Air = 0, Fire = 0, Water = 0,
    })
    lu.assertEquals(readers.read("pathOfStars", run), {
        spellTraitKey = nil, layoutKey = nil, talentKeys = {}, closed = false,
        bankedPathPoints = 0, investedPathPoints = 0, olympianTalentInvested = false,
    })
    lu.assertEquals(readers.read("forfeit", run), "inactive")
    lu.assertEquals(readers.read("stygianWell", run), {
        sparkUses = 0, yarnUses = 0, hymnUses = 0, discountUses = {},
        emptySlotUses = {}, extendedUses = 0,
    })
    lu.assertNil(readers.read("echoShopDuplicate", run))
    lu.assertNil(readers.read("hermesShrineDeliveries", run))
end

function TestConformanceReaders.testElementCountsUseOrdinaryExitProofAndNormalizeMissingKeys()
    local expected = { Aether = 0, Earth = 2, Air = 0, Fire = 0, Water = 0 }
    local occurrence = {
        roomExitConformance = { facts = { { kind = "elementCounts" } } },
        conformanceExpected = { elementCounts = expected },
    }
    local run = { Hero = { Elements = { Earth = 2 } } }
    lu.assertTrue(proof.prove(occurrence, function(kind, factExpected)
        return readers.read(kind, run, nil, factExpected)
    end))

    run.Hero.Elements.Fire = 1
    local ok, mismatch = proof.prove(occurrence, function(kind, factExpected)
        return readers.read(kind, run, nil, factExpected)
    end)
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:elementCounts")
    lu.assertEquals(mismatch.expected, expected)
    lu.assertEquals(mismatch.observed, {
        Aether = 0, Earth = 2, Air = 0, Fire = 1, Water = 0,
    })
end

function TestConformanceReaders.testSteadyGrowthReadsTheProcessedNativeClockAndInterval()
    local expected = { { traitKey = "BoonGrowthBoon", progress = 1, interval = 4 } }
    local run = { Hero = { Traits = { {
        Name = "BoonGrowthBoon",
        CurrentRoom = 3,
        RoomsPerUpgrade = { Amount = 5 },
    } } } }

    lu.assertEquals(readers.read("steadyGrowth", run, nil, expected), {
        { traitKey = "BoonGrowthBoon", progress = 3, interval = 5 },
    })

    run.Hero.Traits = {}
    lu.assertEquals(readers.read("steadyGrowth", run, nil, expected), {
        { traitKey = "BoonGrowthBoon", progress = 0, interval = 0 },
    })
end

function TestConformanceReaders.testChaosReaderUsesTheLivePairClockAndRemainingUses()
    local run = { Hero = { Traits = {
        {
            Name = "ChaosDamageCurse",
            Rarity = "Common",
            RemainingUses = 2,
            UsesAsEncounters = true,
            OnExpire = { TraitData = { Name = "ChaosWeaponBlessing", Rarity = "Epic" } },
        },
        { Name = "ChaosHealthBlessing", Rarity = "Rare" },
    } } }
    lu.assertEquals(readers.read("chaos", run), {
        active = { {
            curseKey = "ChaosDamageCurse", blessingKey = "ChaosWeaponBlessing",
            rarity = "Epic", clock = "encounters", remaining = 2,
        } },
        matured = { { blessingKey = "ChaosHealthBlessing", rarity = "Rare" } },
    })
end

function TestConformanceReaders.testForfeitUsesTheNativeShrineRankAndBiomeCounter()
    _G.GetNumShrineUpgrades = function(name)
        lu.assertEquals(name, "BoonSkipShrineUpgrade")
        return 2
    end
    local run = { BiomeBoonSkipCount = 1 }
    lu.assertEquals(readers.read("forfeit", run), "available")
    run.BiomeBoonSkipCount = 2
    lu.assertEquals(readers.read("forfeit", run), "consumed")
end

function TestConformanceReaders.testPathReaderProjectsOnlyTheGodSentPairInPublishedOrder()
    local common = { Name = "RealisedCommonTalent", Rarity = "Common" }
    -- SpellData's Nacelle grid: depth is sequential, but node positions are not.
    local talents = {
        Name = "Nacelle", OffsetY = 15,
        [1] = { [2] = common, [4] = common },
        [2] = { [2] = common, [4] = common },
        [3] = {
            [0] = common, [1] = common,
            [2] = { Pool = { Keystone = 1 }, Name = "PolymorphBossDamageTalent", Rarity = "Rare" },
            [3] = common, [5] = common, [6] = common,
        },
        [4] = {
            [2] = common,
            [5] = { Pool = { OlympianSpell = 1 }, Name = "PolymorphZeusTalent" },
        },
        [5] = {
            [3] = { Pool = { OlympianCount = 1 }, Name = "OlympianSpellCountTalent", Rarity = "Common" },
        },
        [6] = { [2] = { Pool = { Legendary = 1 }, Name = "PolymorphSandwichTalent", Rarity = "Epic" } },
    }
    local expected = { talentKeys = { "PolymorphZeusTalent", "OlympianSpellCountTalent" } }
    local run = {
        Hero = { SlottedSpell = { TraitName = "SpellPolymorphTrait", Talents = talents } },
        NumTalentPoints = 2, InvestedTalentPoints = 4, AllSpellInvestedCache = false,
    }
    lu.assertEquals(readers.read("pathOfStars", run, nil, expected), {
        spellTraitKey = "SpellPolymorphTrait", layoutKey = "Nacelle", talentKeys = expected.talentKeys,
        closed = false, bankedPathPoints = 2, investedPathPoints = 4, olympianTalentInvested = false,
    })
    -- Task Force's prerequisite is the invested Olympian talent, not the inserted pair.
    talents[4][5].Invested = true
    lu.assertTrue(readers.read("pathOfStars", run, nil, expected).olympianTalentInvested)
    talents[4][5].Invested = nil
    -- Realised Rare and Epic talents are not conformance facts; a missing pair is.
    talents[4][5], talents[5][3] = nil, nil
    lu.assertEquals(readers.read("pathOfStars", run, nil, expected).talentKeys, {})
end

function TestConformanceReaders.testStygianWellReaderAggregatesIndependentInstancesAndHymnUses()
    local run = { Hero = { Traits = {
        { Name = "TemporaryForcedSecretDoorTrait", RemainingUses = 1 },
        { Name = "TemporaryForcedSecretDoorTrait", RemainingUses = 1 },
        { Name = "TemporaryBoonRarityTrait", RemainingUses = 1 },
        { Name = "TemporaryBoonRarityTrait", RemainingUses = 1 },
        { Name = "ExtendedShopTrait", RemainingUses = 1 },
        { Name = "ExtendedShopTrait", RemainingUses = 1 },
        { Name = "LimitedSwapBonusTrait", Uses = 3 },
        { Name = "TemporaryDiscountTrait", RemainingUses = 4 },
    } } }
    lu.assertEquals(readers.read("stygianWell", run), {
        sparkUses = 2, yarnUses = 2, hymnUses = 3, discountUses = { 4 },
        emptySlotUses = {}, extendedUses = 2,
    })
end

function TestConformanceReaders.testStygianWellReaderDistinguishesEncounterAndBossDurations()
    local run = { Hero = { Traits = {
        { Name = "TemporaryDiscountTrait", RemainingUses = 2, UsesAsEncounters = true },
        { Name = "TemporaryEmptySlotDamageTrait", RemainingUses = 2, UsesAsBosses = true },
    } } }
    lu.assertEquals(readers.read("stygianWell", run), {
        sparkUses = 0, yarnUses = 0, hymnUses = 0, discountUses = { 2 },
        emptySlotUses = { -2 }, extendedUses = 0,
    })
end

function TestConformanceReaders.testKeepsakeReaderDerivesMutableFigurineStateFromNativeTraits()
    local expected = { figurine = { origin = "ordinary", status = "pending", rarity = "Epic" } }
    local run = {
        Hero = { Traits = { { Name = "BossMetaUpgradeKeepsake", Rarity = "Rare", RemainingUses = 1 } } },
        TemporaryMetaUpgrades = {},
    }
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figurine, {
        origin = "ordinary", status = "pending", rarity = "Rare",
    })
    run.TemporaryMetaUpgrades.SomeUnrelatedTemporaryArcana = true
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figurine, {
        origin = "ordinary", status = "pending", rarity = "Rare",
    })
    run.Hero.Traits[1].RemainingUses = 0
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figurine, {
        origin = "ordinary", status = "consumed", rarity = "Rare",
    })

    run.Hero.Traits = {}
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figurine, {
        origin = "ordinary", status = "consumed", rarity = "Epic",
    })
end

function TestConformanceReaders.testKeepsakeReaderUsesNativeCardAndTimePieceFields()
    local expected = {
        callingCard = { remainingCharges = 2 },
        timePiece = { remainingCharges = 2 },
    }
    local run = {
        Hero = { Traits = {
            { Name = "RarifyKeepsake", RarityUpgradeData = { Uses = 1 } },
            { Name = "GoldifyKeepsake", BoonConversionUses = 0 },
        } },
    }
    local observed = readers.read("keepsakeEffects", run, nil, expected)
    lu.assertEquals(observed.callingCard, { remainingCharges = 1 })
    lu.assertEquals(observed.timePiece, { remainingCharges = 0 })
end

function TestConformanceReaders.testFigLeafReaderUsesLiveLatchOrCurrentRoomExhaustion()
    local expected = { figLeaf = { remainingUses = 2, activatedThisBiome = true } }
    local run = {
        Hero = { Traits = {
            { Name = "PersistentDionysusSkipKeepsake", RemainingUses = 2, ActivatedThisBiome = true },
        } },
        CurrentRoom = { TraitUses = {} },
    }
    -- Non-final uses set the live latch but do not log TraitUses.
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figLeaf,
        { activatedThisBiome = true })
    run.Hero.Traits = {}
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figLeaf,
        { activatedThisBiome = false })
    -- Exhaustion removes the trait and logs the use in the current room.
    run.CurrentRoom.TraitUses.PersistentDionysusSkipKeepsake = 1
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figLeaf,
        { activatedThisBiome = true })
    run.RoomHistory = { run.CurrentRoom }
    run.CurrentRoom = { TraitUses = {} }
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).figLeaf,
        { activatedThisBiome = false })
end

function TestConformanceReaders.testFigLeafProofChecksActivationOnlyInPlannedRoom()
    local run = { Hero = { Traits = {} }, CurrentRoom = { TraitUses = {} } }
    local expected = readers.read("keepsakeEffects", run, nil, {
        figLeaf = { remainingUses = 0, activatedThisBiome = true },
    })
    expected.figLeaf.activatedThisBiome = true
    local occurrence = {
        overview = { encounterPhases = { { figLeafSkip = true } } },
        roomExitConformance = { facts = { { kind = "keepsakeEffects" } } },
        conformanceExpected = { keepsakeEffects = expected },
    }
    local function read(kind, value) return readers.read(kind, run, nil, value) end
    lu.assertNil(proof.prove(occurrence, read))
    run.Hero.Traits = { {
        Name = "PersistentDionysusSkipKeepsake", RemainingUses = 2, ActivatedThisBiome = true,
    } }
    expected.figLeaf.remainingUses = 0 -- Charge differences are not checkpoint failures.
    lu.assertTrue(proof.prove(occurrence, read))
    run.Hero.Traits = {}
    run.CurrentRoom.TraitUses.PersistentDionysusSkipKeepsake = 1
    lu.assertTrue(proof.prove(occurrence, read))

    -- Native Save strips old TraitUses and BiomeStartRoom in place. Neither
    -- the next room nor any later room needs to re-prove the consumed last use.
    run.RoomHistory = { { Name = "I_Intro" }, { Name = "I_Combat05" } }
    run.CurrentRoom = { Name = "I_Combat02", TraitUses = {} }
    occurrence.overview.encounterPhases = { { figLeafSkip = false } }
    lu.assertTrue(proof.prove(occurrence, read))
    lu.assertTrue(expected.figLeaf.activatedThisBiome)
    run.Hero.Traits = { { Name = "PersistentDionysusSkipKeepsake", RemainingUses = 1 } }
    lu.assertTrue(proof.prove(occurrence, read))
    -- A later planned use still fails when native activation did not happen.
    occurrence.overview.encounterPhases = { { figLeafSkip = true } }
    lu.assertNil(proof.prove(occurrence, read))
end

function TestConformanceReaders.testStartRoomFigLeafSelfCheckDoesNotReproveActivation()
    local occurrence, restore = admissionFixture()
    occurrence.diagnostics.roomEntered.retainedEffects.keepsakes.figLeaf = {
        remainingUses = 0, activatedThisBiome = true,
    }
    local ok = admission.verify(occurrence)
    table.insert(_G.CurrentRun.Hero.Traits, {
        Name = "PersistentDionysusSkipKeepsake", RemainingUses = 1,
    })
    local differentCharges = admission.verify(occurrence)
    restore()
    lu.assertTrue(ok)
    lu.assertTrue(differentCharges)
end

function TestConformanceReaders.testKeepsakeReaderUsesNativeOlympianSourceCharges()
    local expected = {
        olympianSources = {
            {
                keepsakeKey = "ForceApolloBoonKeepsake", providerKey = "Apollo", origin = "ordinary",
                acquisitionOrder = 3, remainingForceUses = 1, remainingRarificationUses = 1,
                maximumSourceRarityLevel = 3,
            },
        },
    }
    local run = {
        Hero = { Traits = { {
            Name = "ForceApolloBoonKeepsake", Uses = 1,
            RarityUpgradeData = { Uses = 0, LootName = "ApolloUpgrade", MaxRarity = 2 },
        } } },
    }
    lu.assertEquals(readers.read("keepsakeEffects", run, nil, expected).olympianSources, { {
        keepsakeKey = "ForceApolloBoonKeepsake", providerKey = "Apollo", origin = "ordinary",
        acquisitionOrder = 3, remainingForceUses = 1, remainingRarificationUses = 0,
        maximumSourceRarityLevel = 2,
    } })

    run.Hero.Traits[1].RarityUpgradeData = nil
    local malformed = readers.read("keepsakeEffects", run, nil, expected).olympianSources[1]
    lu.assertEquals(malformed.maximumSourceRarityLevel, 0)
end

-- Proves one named fact against a beforeRoomExit frame and the given native state.
local function proveExact(kind, exit, run, gameState)
    local record = assert(json.decode('{"facts":[{"kind":"' .. kind .. '"}]}'))
    local expected = assert(protocolConformance.resolve(record, { beforeRoomExit = exit }, "conformance"))
    return proof.prove({ roomExitConformance = record, conformanceExpected = expected },
        function(factKind, factExpected) return readers.read(factKind, run, gameState, factExpected) end)
end

local function assertMismatch(kind, ok, mismatch)
    lu.assertNil(ok)
    lu.assertEquals(mismatch.checkpoint, "room-exit-conformance:" .. kind)
end

function TestConformanceReaders.testKeepsakeRanksProveEveryHeldKeepsakeAndItsSlot()
    local restore = nativeGame.install({
        TraitData = { GiftA = { Slot = "Keepsake" }, GiftB = { Slot = "Keepsake" }, Boon = {} },
    })
    local exit = { keepsakes = { held = {
        { name = "GiftB", rarity = "Heroic", slotted = true, uses = 1 },
        { name = "GiftA", rarity = "Common" },
    } } }
    local run = { Hero = { Traits = {
        { Name = "GiftA", Rarity = "Common" }, { Name = "Boon", Rarity = "Rare" },
        { Name = "GiftB", Rarity = "Heroic", Slot = "Keepsake" },
    } } }
    lu.assertTrue(proveExact("keepsakes", exit, run))
    run.Hero.Traits[3].Rarity = "Epic"
    assertMismatch("keepsakes", proveExact("keepsakes", exit, run))
    run.Hero.Traits[3].Rarity = "Heroic"
    run.Hero.Traits[1].Slot = "Keepsake"
    assertMismatch("keepsakes", proveExact("keepsakes", exit, run))
    table.remove(run.Hero.Traits, 1)
    assertMismatch("keepsakes", proveExact("keepsakes", exit, run))
    restore()
end

function TestConformanceReaders.testEquipmentProvesAspectRarityAndCirceFamiliarMultiplier()
    local restore = nativeGame.install({ GetFamiliarTraitStacks = function() return 3 end })
    local exit = { equipment = {
        aspect = { key = "BaseStaffAspect", rarity = "Perfect" },
        familiar = { name = "PolecatFamiliar", stackMultiplier = 2 },
    } }
    -- (3 + 2) * 2 - 2 stacks after one doubling with two Circe bonus stacks.
    local familiar = { Name = "DodgeFamiliar", FamiliarTrait = true, CirceBonusStacks = 2, StackNum = 8 }
    local run = { Hero = { Traits = { { Name = "BaseStaffAspect", Rarity = "Perfect" }, familiar } } }
    local gameState = { EquippedFamiliar = "PolecatFamiliar" }
    lu.assertTrue(proveExact("equipment", exit, run, gameState))
    familiar.StackNum = 3
    assertMismatch("equipment", proveExact("equipment", exit, run, gameState))
    familiar.StackNum = 8
    run.Hero.Traits[1].Rarity = "Legendary"
    assertMismatch("equipment", proveExact("equipment", exit, run, gameState))
    restore()
end

function TestConformanceReaders.testEquipmentFallsBackToTheCatAndRejectsAnUnplannedFamiliar()
    local cat = { Name = "LastStandFamiliar", FamiliarTrait = true, FamiliarLastStandHealAmount = 10 }
    local run = { Hero = { Traits = { cat } } }
    local gameState = { EquippedFamiliar = "CatFamiliar" }
    local exit = { equipment = { familiar = { name = "CatFamiliar", stackMultiplier = 1 } } }
    lu.assertTrue(proveExact("equipment", exit, run, gameState))
    cat.ReportedFamiliarLastStandAmount = 2
    assertMismatch("equipment", proveExact("equipment", exit, run, gameState))
    exit.equipment.familiar.stackMultiplier = 2
    lu.assertTrue(proveExact("equipment", exit, run, gameState))
    -- No familiar is planned, but one is equipped.
    assertMismatch("equipment", proveExact("equipment", { equipment = {} }, run, gameState))
end

function TestConformanceReaders.testArcanaProvesEquippedCardsBarrenAndArtificerCharges()
    local restore = nativeGame.install({
        MetaUpgradeCardData = { CardA = { TraitName = "CardATrait" }, Artificer = { TraitName = "ArtTrait" } },
    })
    local exit = {
        arcana = { active = {
            { key = "CardA", origin = "temporary", rarity = "Rare", held = true },
            { key = "Artificer", origin = "manual", rarity = "Epic", held = true },
        } },
        artificer = { usedCount = 1, remainingCount = 2 },
    }
    local gameState = { MetaUpgradeState = {
        CardA = { Equipped = true }, Artificer = { Equipped = true }, Other = { Equipped = false },
    } }
    local run = {
        TemporaryMetaUpgrades = { CardA = true }, MetaConversionUses = 1,
        Hero = { Traits = {
            { Name = "CardATrait", Rarity = "Rare" },
            { Name = "ArtTrait", Rarity = "Epic", MetaConversionUses = 2 },
        } },
    }
    lu.assertTrue(proveExact("arcana", exit, run, gameState))
    run.MetaConversionUses = 2
    assertMismatch("arcana", proveExact("arcana", exit, run, gameState))
    run.MetaConversionUses = 1
    run.TemporaryMetaUpgrades = {}
    assertMismatch("arcana", proveExact("arcana", exit, run, gameState))
    -- Barren unequipped The Artificer; a card drawn during Barren stays held.
    run.TemporaryMetaUpgrades = { CardA = true }
    exit.arcana.active[2].held = false
    exit.artificer = { usedCount = 1 }
    assertMismatch("arcana", proveExact("arcana", exit, run, gameState))
    table.remove(run.Hero.Traits, 2)
    lu.assertTrue(proveExact("arcana", exit, run, gameState))
    run.Hero.Traits = {}
    assertMismatch("arcana", proveExact("arcana", exit, run, gameState))
    restore()
end

function TestConformanceReaders.testVowsProveRanksDisabledVowsAndDenialBans()
    local gameState = { ShrineUpgrades = { A = 2, B = 1, C = 0 } }
    local run = { ShrineUpgradesDisabled = { B = true }, BannedTraits = { Y = true, Z = true } }
    local restore = nativeGame.install({ GetNumShrineUpgrades = function(key)
        return run.ShrineUpgradesDisabled[key] and 0 or (gameState.ShrineUpgrades[key] or 0)
    end })
    local exit = {
        vows = { configuredRanks = { A = 2, B = 1 }, effectiveRanks = { A = 2, B = 0 }, disabledKeys = { "B" } },
        traits = { bannedTraitKeys = { "Z", "Y" } },
    }
    lu.assertTrue(proveExact("vows", exit, run, gameState))
    run.BannedTraits.X = true
    assertMismatch("vows", proveExact("vows", exit, run, gameState))
    run.BannedTraits.X = nil
    gameState.ShrineUpgrades.C = 1
    assertMismatch("vows", proveExact("vows", exit, run, gameState))
    restore()
end

function TestConformanceReaders.testChaosValuesProveCurseAndBlessingOperands()
    local curse = {
        Name = "ChaosHealthCurse", PropertyChanges = { { ChangeValue = -20 } },
        OnExpire = { TraitData = { Name = "ChaosHealthBlessing", PropertyChanges = { { ChangeValue = 30 } } } },
    }
    local run = { Hero = { Traits = { curse, { Name = "ChaosMoneyBlessing", MoneyMultiplier = 1.4 } } } }
    local exit = { chaos = {
        active = { {
            curseKey = "ChaosHealthCurse", blessingKey = "ChaosHealthBlessing", rarity = "Rare",
            clock = "encounters", remaining = 2,
            curseValues = { healthPenalty = -20 }, blessingValues = { health = 30 },
        } },
        matured = { { blessingKey = "ChaosMoneyBlessing", rarity = "Epic", blessingValues = { moneyBonus = 0.4 } } },
    } }
    lu.assertTrue(proveExact("chaosValues", exit, run))
    curse.PropertyChanges[1].ChangeValue = -25
    assertMismatch("chaosValues", proveExact("chaosValues", exit, run))
end

function TestConformanceReaders.testHexNodesProveRealisedTalentsAndInvestment()
    local talents = {
        { { Name = "TalentA", Invested = true } },
        { { Name = "TalentB" }, { Name = "OlympianX", Pool = { OlympianSpell = true }, Invested = true } },
    }
    local run = { Hero = { SlottedSpell = { Talents = talents } } }
    local exit = { hexNodes = {
        nodes = { ["1:1"] = "TalentA", ["2:1"] = "TalentB" }, investedNodes = { "2:2", "1:1" },
    } }
    lu.assertTrue(proveExact("hexNodes", exit, run))
    talents[2][1].Name = "TalentC"
    assertMismatch("hexNodes", proveExact("hexNodes", exit, run))
    talents[2][1].Name, talents[2][1].Invested = "TalentB", true
    assertMismatch("hexNodes", proveExact("hexNodes", exit, run))
end
