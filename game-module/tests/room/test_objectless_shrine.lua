-- A Hermes Shrine on "none" is a store rolled at room entry without its object:
-- presence still opens the store roll and its stock is still steered, while a
-- newly declared anchorless host without a planned Shrine keeps the roll closed.
-- luacheck: globals TestObjectlessShrine
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local protocol = require("mods.protocol.decoder")
local featureHooks = require("mods.room.features.hooks")
local support = require("tests.harness.hook_composition")
local nativeGame = require("tests.harness.native_game")

TestObjectlessShrine = {}

local plan

local function occurrence(id)
    plan = plan or assert(protocol.decode(fixtures.decode("surface-shrine-none.execution.json")))
    return assert(plan.occurrencesById[id], id)
end

local function presenceHarness(byGameName)
    local module, _, callbacks = support.capture()
    local diagnostics = {}
    local session = support.stub()
    session.diagnostic = function(_, kind) diagnostics[#diagnostics + 1] = kind end
    featureHooks.attach(module, session, function() return { state = "synchronized" } end, function() end, {
        occurrence = function(_, nativeRoom) return byGameName[nativeRoom.Name] end,
        additional = function() return nil end,
    })
    return callbacks, diagnostics
end

function TestObjectlessShrine.testANoneShrineStillOpensItsStoreRoll()
    local restore = nativeGame.install({
        RoomData = { BaseRoom = { SurfaceShopRequirements = {} } },
        IsGameStateEligible = function() return true end,
    })
    local host = occurrence("surface-o-combat01")
    lu.assertEquals(host.overview.hermesShrine.anchorId, "none")
    local callbacks, diagnostics = presenceHarness({ O_Combat01 = host })
    -- RunShopGeneration's roll: the native chance failing does not close a planned store.
    lu.assertTrue(callbacks.IsSurfaceShopEligible(nil, {}, function() return false end, {}, { Name = "O_Combat01" }))
    lu.assertEquals(diagnostics, {})
    restore()
end

function TestObjectlessShrine.testPlannedAbsenceClosesTheRollInTheNewAnchorlessHosts()
    local hosts = {}
    for _, id in ipairs({ "surface-o-intro", "surface-p-intro" }) do
        local entry = occurrence(id)
        lu.assertNil(entry.overview.hermesShrine, id)
        hosts[entry.gameName] = entry
    end
    local callbacks, diagnostics = presenceHarness(hosts)
    for gameName in pairs(hosts) do
        local nativeCalls = 0
        lu.assertFalse(callbacks.IsSurfaceShopEligible(nil, {}, function()
            nativeCalls = nativeCalls + 1
            return true
        end, {}, { Name = gameName }), gameName)
        lu.assertEquals(nativeCalls, 0, gameName)
    end
    lu.assertEquals(diagnostics, {})
end

function TestObjectlessShrine.testTheObjectlessStoreIsSteeredToItsPublishedStock()
    local module, _, callbacks = support.capture()
    local active = support.opaque({ occurrence = occurrence("surface-o-combat01") }, function() return nil end)
    local diagnostics = {}
    local session = support.stub()
    session.current = function() return active end
    session.diagnostic = function(_, checkpoint) diagnostics[#diagnostics + 1] = checkpoint end
    support.attachFeatureHooks(module, session, function() return {} end, function() end, session)
    local generated = callbacks.FillInShopOptions(nil, {}, function(args)
        local options = {}
        for _, group in ipairs(args.StoreData.GroupsOf or {}) do
            for _, option in ipairs(group.OptionsData or {}) do options[#options + 1] = option end
        end
        return { StoreOptions = options }
    end, { StoreData = { GroupsOf = {
        { Offers = 1, OptionsData = { { Name = "ArmorBoost" }, { Name = "HealBigDrop" } } },
        { Offers = 2, OptionsData = { { Name = "TalentDrop" }, { Name = "MaxManaDrop" }, { Name = "ShopHermesUpgrade" } } },
    } } })
    local names = {}
    for index, option in ipairs(generated.StoreOptions) do names[index] = option.Name end
    lu.assertEquals(names, { "HealBigDrop", "ShopHermesUpgrade", "MaxManaDrop" })
    lu.assertEquals(diagnostics, {})
end
