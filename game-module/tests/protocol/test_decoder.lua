-- luacheck: globals TestProtocol
local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local json = require("mods/protocol/json")
local protocol = require("mods.protocol.decoder")
local rewards = require("mods.protocol.rewards")
local conformance = require("mods.protocol.conformance")
local overview = require("mods.protocol.overview")
local generated = require("mods.protocol.generated_encounter")

TestProtocol = {}

function TestProtocol.testChaosSpawnPointIndexIsStrictAndChaosOnly()
    local function value(field, kind)
        return assert(json.decode('{"encounterPhases":[],"requiredObjects":[],"additional":[{"kind":"'
            .. (kind or "chaos") .. '","owner":"gate","room":{"id":"chaos","biomeKey":"F","gameName":"Chaos_01"}'
            .. field .. '}]}'))
    end
    local missing, missingError = overview.decode(value(""), "overview")
    lu.assertNil(missing)
    lu.assertStrContains(missingError, "overview.additional[1].spawnPointIndex is required")
    lu.assertNotNil(overview.decode(value("", "zagreusContract"), "overview"))
    lu.assertNotNil(overview.decode(value(',"spawnPointIndex":2'), "overview"))
    for _, field in ipairs({ 'null', '0', '-1', '1.5', '"2"', 'true', '{}', '[]' }) do
        lu.assertNil(overview.decode(value(',"spawnPointIndex":' .. field), "overview"))
    end
    lu.assertNil(overview.decode(value(',"spawnPointIndex":1', "zagreusContract"), "overview"))
end

function TestProtocol.testPhantomExitIsStrictAndBounded()
    local function value(phantom)
        return assert(json.decode('{"encounterPhases":[],"requiredObjects":[],"phantomExit":' .. phantom .. '}'))
    end
    for _, phantom in ipairs({
        '{"placeholderRoomGameName":"N_Shop01"}',
        '{"placeholderRoomGameName":"N_Sub02","reward":{"rewardType":"MaxHealthDrop","storeKey":"SubRoomRewards"}}',
        '{"placeholderRoomGameName":"N_MiniBoss01","reward":{"rewardType":"Boon","storeKey":"RunProgress","source":"ZeusUpgrade"}}',
        '{"placeholderRoomGameName":"N_Combat01","reward":{"rewardType":"Devotion","storeKey":"HubRewards",'
            .. '"source":"ZeusUpgrade","spurnedSource":"HeraUpgrade"}}',
    }) do
        lu.assertNotNil(overview.decode(value(phantom), "overview"), phantom)
    end
    for _, phantom in ipairs({
        'null', '[]', '{}', '{"placeholderRoomGameName":""}', '{"placeholderRoomGameName":3}',
        '{"placeholderRoomGameName":"' .. string.rep("N", 513) .. '"}',
        '{"placeholderRoomGameName":"N_Shop01","room":"N_Shop01"}',
        '{"placeholderRoomGameName":"N_Shop01","reward":null}',
        '{"placeholderRoomGameName":"N_Sub02","reward":{"rewardType":"MaxHealthDrop"}}',
        '{"placeholderRoomGameName":"N_Sub02","reward":{"storeKey":"SubRoomRewards"}}',
        '{"placeholderRoomGameName":"N_Sub02","reward":{"rewardType":"MaxHealthDrop","storeKey":""}}',
        '{"placeholderRoomGameName":"N_Sub02","reward":{"rewardType":"MaxHealthDrop","storeKey":"SubRoomRewards",'
            .. '"resolvedStoreKey":"SubRoomRewards"}}',
        '{"placeholderRoomGameName":"N_Combat01","reward":{"rewardType":"Devotion","storeKey":"HubRewards",'
            .. '"spurnedSource":"HeraUpgrade"}}',
    }) do
        lu.assertNil(overview.decode(value(phantom), "overview"), phantom)
    end
end

function TestProtocol.testMenaceStrictSourceCoverageAndOmittedZero()
    local function value()
        return assert(json.decode([[{"kind":"generated","decisionKey":"generatedComposition","expectedBudget":40,"waveCount":1,"waves":[{"waveIndex":1,"types":[{"choiceKey":"Guard","nativeId":"Guard","source":"addition"}],"counts":{"Guard":4}}]}]]))
    end
    local function conversion(count)
        local entry = assert(json.decode('{"source":{"choiceKey":"Guard","nativeId":"Guard"},"count":0,"target":{"choiceKey":"Guard2","nativeId":"Guard2"}}'))
        entry.count = count
        return entry
    end
    local function menace(count)
        local waves = assert(json.decode(' [{"waveIndex":1,"conversions":[{}]}] '))
        waves[1].conversions[1] = conversion(count)
        return waves
    end
    lu.assertNotNil(generated.decode(value(), "test"))
    for _, count in ipairs({ 0, 1, 4 }) do
        local row = value()
        row.menace = menace(count)
        if count == 0 then row.menace[1].conversions[1].target = nil end
        lu.assertNotNil(generated.decode(row, "test"))
    end
    for _, mutate in ipairs({
        function(row) row.menace[2] = row.menace[1] end,
        function(row) row.menace[1].waveIndex = 2 end,
        function(row) row.menace[1].conversions[2] = row.menace[1].conversions[1] end,
        function(row) row.menace[1].conversions[1].count = 5 end,
        function(row) row.menace[1].conversions[1].count = -1 end,
        function(row) row.menace[1].conversions[1].count = 0.5 end,
        function(row) row.menace[1].conversions[1].target = nil end,
        function(row) row.menace[1].conversions[1].source.choiceKey = "Other" end,
        function(row) row.menace[1].conversions[1].source.nativeId = "Other" end,
        function(row) row.menace[1].conversions[1].extra = true end,
    }) do
        local row = value()
        row.menace = menace(1)
        mutate(row)
        lu.assertNil(generated.decode(row, "test"))
    end
end

function TestProtocol.testAnotherSchemaPairNamesBothPairs()
    local plan = assert(json.decode(fixtures.raw()))
    plan.schemaRevision = protocol.SCHEMA_REVISION + 1
    local decoded, message = protocol.decode(plan)
    lu.assertNil(decoded)
    lu.assertStrContains(message, "schema " .. protocol.SCHEMA_VERSION .. "." .. (protocol.SCHEMA_REVISION + 1))
    lu.assertStrContains(message, "this module admits catalog " .. protocol.CATALOG_VERSION)
end

local root = fixtures.root

function TestProtocol.testGeneratedEncounterRequiresACompleteProvenancedComposition()
    local function value()
        return assert(json.decode([[{
            "kind":"generated","decisionKey":"generatedComposition","expectedBudget":72.5,"waveCount":3,
            "highlight":{"choiceKey":"Guard","nativeId":"Guard"},
            "waves":[
                {"waveIndex":1,"types":[{"choiceKey":"Guard","nativeId":"Guard","source":"highlight"},{"choiceKey":"Mage","nativeId":"Mage","source":"addition"}],"counts":{"Guard":2,"Mage":3}},
                {"waveIndex":2,"types":[{"choiceKey":"Guard","nativeId":"Guard","source":"highlight"},{"choiceKey":"Mage","nativeId":"Mage","source":"addition"}],"counts":{"Guard":2,"Mage":3}},
                {"waveIndex":3,"types":[{"choiceKey":"Guard","nativeId":"Guard","source":"highlight"},{"choiceKey":"Mage","nativeId":"Mage","source":"addition"}],"counts":{"Guard":2,"Mage":3}}
            ]
        }]]))
    end
    lu.assertNotNil(generated.decode(value(), "generated"))
    for _, mutate in ipairs({
        function(row) row.waveCount = 6 end,
        function(row) row.waveCount = 1 end,
        function(row) row.unknown = true end,
        function(row) row.expectedBudget = nil end,
        function(row) row.expectedBudget = -1 end,
        function(row) row.expectedBudget = 0 / 0 end,
        function(row) row.expectedBudget = math.huge end,
        function(row) row.expectedBudget = "72.5" end,
        function(row) row.waves[2] = row.waves[1] end,
        function(row) row.waves[1].waveIndex = 4 end,
        function(row) row.waves[1].counts.Unknown = 0 end,
        function(row) row.waves[1].counts.Mage = 0 end,
        function(row) row.waves[1].types[2] = row.waves[1].types[1] end,
        function(row) row.waves[1].types[1], row.waves[1].types[2] = row.waves[1].types[2], row.waves[1].types[1] end,
        function(row) row.waves[1].types[1].source = "addition" end,
        function(row) row.waves[1].types[2].source = "highlight" end,
    }) do
        local row = value()
        mutate(row)
        lu.assertNil(generated.decode(row, "generated"))
    end
end

function TestProtocol.testEncounterCustomizationWireIsClosedAndBounded()
    local value = assert(json.decode([[{
        "encounterPhases":[{
            "slotKey":"Encounter","encounterKey":"BossEris01","kind":"boss",
            "customization":[
                {"decisionKey":"earlySummons","kind":"orderedPrefix","choices":[
                    {"choiceKey":"harpy","nativeId":"ErisSummonHarpy"},
                    {"choiceKey":"swab","nativeId":"ErisSummonSwab"}
                ]},
                {"decisionKey":"lateSummons","kind":"single","choiceKey":"fish","nativeId":"ErisSummonFish"}
            ]
        }],
        "requiredObjects":[]
    }]]))
    local decoded, errorMessage = overview.decode(value, "overview")
    lu.assertNotNil(decoded, errorMessage)

    local duplicate = assert(json.decode([[{
        "encounterPhases":[{"slotKey":"Encounter","encounterKey":"BossEris01","kind":"boss","customization":[
            {"decisionKey":"early","kind":"orderedPrefix","choices":[
                {"choiceKey":"harpy","nativeId":"ErisSummonHarpy"},
                {"choiceKey":"harpy","nativeId":"ErisSummonHarpy"}
            ]}
        ]}],"requiredObjects":[]
    }]]))
    lu.assertNil(overview.decode(duplicate, "overview"))
end

function TestProtocol.testCocoonCountWireIsClosedAndPositive()
    local function value(decision)
        return assert(json.decode([[{
            "encounterPhases":[{"slotKey":"Encounter","encounterKey":"ArachneCombatF","kind":"combat",
                "customization":[]] .. decision .. [[]}],
            "requiredObjects":[]
        }]]))
    end
    lu.assertNotNil(overview.decode(value('{"decisionKey":"cocoonCount","kind":"cocoonCount","count":8}'), "overview"))
    for _, decision in ipairs({
        '{"decisionKey":"cocoonCount","kind":"cocoonCount","count":0}',
        '{"decisionKey":"cocoonCount","kind":"cocoonCount","count":8.5}',
        '{"decisionKey":"cocoonCount","kind":"cocoonCount","count":"8"}',
        '{"decisionKey":"cocoonCount","kind":"cocoonCount"}',
        '{"decisionKey":"cocoonCount","kind":"cocoonCount","count":8,"minimum":8}',
    }) do
        lu.assertNil(overview.decode(value(decision), "overview"))
    end
end

function TestProtocol.testInfiniteRosterWireIsClosedAndDistinct()
    local function value(decision)
        return assert(json.decode([[{
            "encounterPhases":[{"slotKey":"Encounter","encounterKey":"GeneratedAnomalyB","kind":"combat",
                "customization":[]] .. decision .. [[]}],
            "requiredObjects":[]
        }]]))
    end
    local a, b = '{"choiceKey":"BloodlessNaked","nativeId":"BloodlessNaked"}',
        '{"choiceKey":"BloodlessPitcher","nativeId":"BloodlessPitcher"}'
    local function roster(types, extra)
        return '{"decisionKey":"infiniteRoster","kind":"infiniteRoster","types":[' .. types .. ']' .. (extra or '') .. '}'
    end
    lu.assertNotNil(overview.decode(value(roster(a .. "," .. b)), "overview"))
    for _, decision in ipairs({
        roster(""),
        roster(a .. "," .. a),
        roster(a .. ',{"choiceKey":"Other","nativeId":"BloodlessNaked"}'),
        roster('{"choiceKey":"BloodlessNaked","nativeId":"BloodlessNaked","count":3}'),
        roster(a .. "," .. b, ',"expectedBudget":30'),
        roster(a .. "," .. b, ',"waveCount":1'),
        '{"decisionKey":"infiniteRoster","kind":"infiniteRoster"}',
    }) do
        lu.assertNil(overview.decode(value(decision), "overview"))
    end
end

function TestProtocol.testConformanceResolverProjectsNamedFactsAndRejectsUnknownOrDuplicateKinds()
    local state = assert(json.decode([[{
        "retainedEffects": {
            "steadyGrowth": [{"traitKey":"Trait"}],
            "keepsakes": {"currentKey":"Keepsake"},
            "stygianWell": {"sparkUses":1,"yarnUses":2}
        },
        "chaos": {"active":[],"matured":[]},
        "rewardPriorities": ["boon"],
        "hexProgress": {"investedPathPoints":2},
        "forfeit": "inactive"
        ,"traits": {"elements": {"Aether":0,"Earth":0,"Air":0,"Fire":0,"Water":0}}
    }]]))
    local expected, errorMessage = conformance.resolve(assert(json.decode([[{
        "facts": [
            {"kind":"steadyGrowth"},
            {"kind":"chaos"},
            {"kind":"keepsakeEffects"},
            {"kind":"rewardPriorities"},
            {"kind":"pathOfStars"},
            {"kind":"forfeit"},
            {"kind":"stygianWell"},
            {"kind":"elementCounts"}
        ]
    }]])), state, "roomExitConformance")
    lu.assertNotNil(expected, errorMessage)
    lu.assertEquals(expected.steadyGrowth, state.retainedEffects.steadyGrowth)
    lu.assertEquals(expected.chaos, state.chaos)
    lu.assertEquals(expected.keepsakeEffects, state.retainedEffects.keepsakes)
    lu.assertEquals(expected.rewardPriorities, state.rewardPriorities)
    lu.assertEquals(expected.pathOfStars, state.hexProgress)
    lu.assertEquals(expected.forfeit, state.forfeit)
    lu.assertEquals(expected.stygianWell, { sparkUses = 1, yarnUses = 2 })
    lu.assertEquals(state.retainedEffects.stygianWell.sparkUses, 1)
    lu.assertEquals(expected.elementCounts, state.traits.elements)

    local unknown = conformance.resolve(assert(json.decode([[{
        "facts": [{"kind":"unknown"}]
    }]])), state, "roomExitConformance")
    lu.assertNil(unknown)
    local duplicate = conformance.resolve(assert(json.decode([[{
        "facts": [{"kind":"chaos"},{"kind":"chaos"}]
    }]])), state, "roomExitConformance")
    lu.assertNil(duplicate)
end

function TestProtocol.testSpellOfferWireRequiresCompleteTreeAndThreeOptions()
    local offer = assert(json.decode('{"kind":"traits","giver":"SpellDrop","selected":"option1","options":[{"key":"one"},{"key":"two"},{"key":"three"}],"hexTree":{"layoutKey":"Lung","nodes":{"4:1":"rare","6:3":"epic"}}}'))
    lu.assertNotNil(rewards.traitOffer(offer, "spell"))
    local missing = assert(json.decode('{"kind":"traits","giver":"SpellDrop","selected":"option1","options":[{"key":"one"},{"key":"two"},{"key":"three"}]}'))
    lu.assertNil(rewards.traitOffer(missing, "spell"))
    local short = assert(json.decode('{"kind":"traits","giver":"SpellDrop","selected":"option1","options":[{"key":"one"}],"hexTree":{"layoutKey":"Lung","nodes":{"4:1":"rare","6:3":"epic"}}}'))
    lu.assertNil(rewards.traitOffer(short, "spell"))
    for _, tree in ipairs({ '{"layoutKey":"Lung","nodes":{}}', '{"layoutKey":"Lung","nodes":{"4-1":"rare"}}',
        '{"layoutKey":"Lung","nodes":{"4:1":"rare"},"rareTalentKeys":[]}',
        '{"layoutKey":"Lung","nodes":{"4:1":"rare"},"godSent":{"olympianTalentKey":"rare","lineageTalentKey":"count"}}' }) do
        local invalid = assert(json.decode('{"kind":"traits","giver":"SpellDrop","selected":"option1",'
            .. '"options":[{"key":"one"},{"key":"two"},{"key":"three"}],"hexTree":' .. tree .. '}'))
        lu.assertNil(rewards.traitOffer(invalid, "spell"), tree)
    end
    local foreign = assert(json.decode('{"kind":"traits","giver":"Zeus","selected":"option1","options":[{"key":"one"},{"key":"two"},{"key":"three"}],"hexTree":{"layoutKey":"Lung","nodes":{"4:1":"rare","6:3":"epic"}}}'))
    lu.assertNil(rewards.traitOffer(foreign, "spell"))
end

function TestProtocol.testTraitScreenExpectationShapesDecodeStrictly()
    local function offer(expectation)
        return assert(json.decode('{"kind":"traits","giver":"Zeus","selected":"option1","rejected":"option2",'
            .. '"options":[{"key":"one"},{"key":"two"},{"key":"three"}],"expectation":' .. expectation .. '}'))
    end
    for _, expectation in ipairs({
        '{"hymnUses":1,"yarnUses":0,"consumesHymn":true,"consumesYarn":false,"consumesOrdinary":false}',
        '{"yarnUses":2,"consumesOrdinary":true}',
        '{"concaveStone":{"uses":0,"giverProcs":false}}',
        '{"rarifyUses":3}',
    }) do
        lu.assertNotNil(rewards.traitOffer(offer(expectation), "offer"), expectation)
    end
    for _, expectation in ipairs({
        '{}', '{"rarityFloor":true}', '{"hymnUses":-1}', '{"yarnUses":1.5}', '{"consumesYarn":1}',
        '{"rarityBoosted":true}',
        '{"concaveStone":{"uses":1}}', '{"concaveStone":{"uses":1,"giverProcs":true,"extra":1}}',
        '{"rarifyUses":"1"}', '{"unknown":true}',
    }) do
        lu.assertNil(rewards.traitOffer(offer(expectation), "offer"), expectation)
    end
    local gold = assert(json.decode('{"kind":"fallbackGold","giver":"Zeus","expectation":{"hymnUses":0}}'))
    lu.assertNotNil(rewards.traitOffer(gold, "gold"))
    local function echo(expectation)
        return assert(json.decode('{"kind":"traits","giver":"Echo","selected":"option1","options":[{"key":'
            .. '"EchoLastRunBoon","echoLastRunBoon":{"options":[{"giver":"Zeus","key":"ZeusWeaponBoon",'
            .. '"rarity":"Rare"}],"selected":"option1","expectation":' .. expectation .. '}}]}'))
    end
    lu.assertNotNil(rewards.traitOffer(echo('{"rarityFloor":true}'), "echo"))
    lu.assertNil(rewards.traitOffer(echo('{"hymnUses":0}'), "echo"))
    lu.assertNil(rewards.traitOffer(echo('{}'), "echo"))
end

local function decode(name)
    return fixtures.decode(name .. ".execution.json")
end

function TestProtocol.testRunModifiersProducerFixtureAndFingerprint()
    local value = decode("run-modifiers")
    local plan, errorMessage = protocol.decode(value)
    lu.assertNil(errorMessage)
    lu.assertEquals(plan.runModifiers, { enemyGoldDropChance = 40, encounterGoldRange = 25 })
    lu.assertNil(plan.startingLoadout.runModifiers)
    local native = decode("f-opening")
    lu.assertNotNil(protocol.decode(native))
    lu.assertNil(native.runModifiers)
    value = decode("run-modifiers")
    value.runModifiers.encounterGoldRange = 26
    local rejected, reason = protocol.decode(value)
    lu.assertNil(rejected)
    lu.assertStrContains(reason, "fingerprint")
end

function TestProtocol.testRunModifiersValidateKnownKeysStrictly()
    for _, mutate in ipairs({
        function(row) row.enemyGoldDropChance = "40" end,
        function(row) row.enemyGoldDropChance = true end,
        function(row) row.enemyGoldDropChance = -0.5 end,
        function(row) row.enemyGoldDropChance = 100.5 end,
        function(row) row.encounterGoldRange = 0 / 0 end,
        function(row) row.encounterGoldRange = math.huge end,
        function(row) row.encounterGoldRange = -math.huge end,
        function(row) row.encounterGoldRange = 101 end,
        function(row) row.encounterGoldRange = json.null end,
    }) do
        local value = decode("run-modifiers")
        mutate(value.runModifiers)
        local plan, reason = protocol.decode(value)
        lu.assertNil(plan)
        lu.assertStrContains(reason, "runModifiers")
    end
    for _, malformed in ipairs({ json.null, true, 1, "modifiers", assert(json.decode("[]")) }) do
        local value = decode("run-modifiers")
        value.runModifiers = malformed
        local plan, reason = protocol.decode(value)
        lu.assertNil(plan)
        lu.assertStrContains(reason, "runModifiers")
    end
end

local function decodeWithIndependentJsonModule(name)
    local independentJson = assert(loadfile("src/mods/protocol/json.lua"))()
    local value = assert(independentJson.decode(fixtures.raw(name .. ".execution.json")))
    lu.assertFalse(rawequal(independentJson.null, json.null))
    return value
end

local function mirroredFixtureNames()
    local listing = assert(io.popen("ls " .. root))
    local names = {}
    for file in listing:lines() do
        local name = file:match("^(.+)%.execution%.json$")
        if name then names[#names + 1] = name end
    end
    listing:close()
    return names
end

local function generatedDecisions(plan)
    local result = {}
    for _, occurrence in ipairs(plan.occurrences) do
        for _, phase in ipairs(occurrence.overview.encounterPhases) do
            for _, decision in ipairs(phase.customization or {}) do
                if decision.kind == "generated" then result[#result + 1] = decision end
            end
        end
    end
    return result
end

function TestProtocol.testEveryMirroredPlannerFixtureDecodes()
    local names = mirroredFixtureNames()
    lu.assertTrue(#names >= 22)
    for _, name in ipairs(names) do
        local decoded, errorMessage = protocol.decode(decode(name))
        lu.assertNotNil(decoded, name .. ": " .. tostring(errorMessage))
    end
end

function TestProtocol.testDisplayNameIsAcceptedValidatedAndOutsideTheFingerprint()
    local named = decode("f-opening")
    named.displayName = "Surface Phial run"
    local decoded, errorMessage = protocol.decode(named)
    lu.assertNotNil(decoded, tostring(errorMessage))
    lu.assertEquals(decoded.displayName, "Surface Phial run")
    local dice = decode("f-opening")
    dice.displayName = string.rep("\240\159\142\178", 200)
    lu.assertNotNil(protocol.decode(dice))
    for _, invalid in ipairs({ "", 7, string.rep("x", 801) }) do
        local plan = decode("f-opening")
        plan.displayName = invalid
        lu.assertNil(protocol.decode(plan))
    end
end

function TestProtocol.testMirroredGeneratedCompositionsCarryExpectedBudgetsAndOutcomes()
    local underworld = generatedDecisions(assert(protocol.decode(decode("underworld-generated-composition"))))
    lu.assertEquals(#underworld, 4)
    local budgets, highlight, fangs, template, positiveMenace = {}, false, 0, false, false
    for _, decision in ipairs(underworld) do
        budgets[#budgets + 1] = decision.expectedBudget
        highlight = highlight or decision.highlight ~= nil
        if decision.fangs then fangs = fangs + 1 end
        for _, wave in ipairs(decision.waves) do
            for _, entry in ipairs(wave.types) do template = template or entry.source == "template" end
        end
        for _, wave in ipairs(decision.menace or {}) do
            for _, conversion in ipairs(wave.conversions) do positiveMenace = positiveMenace or conversion.count > 0 end
        end
    end
    lu.assertEquals(budgets, { 100, 130, 160, 782 })
    lu.assertEquals({ highlight, fangs, template, positiveMenace }, { true, 2, true, true })
    local precombat = generatedDecisions(assert(protocol.decode(decode("surface-generated-precombat"))))
    lu.assertEquals(#precombat, 1)
    lu.assertEquals({ precombat[1].baseRoll, precombat[1].expectedBudget }, { 412, 412 })
end

function TestProtocol.testCocoonPointWireShapeIsStrict()
    local function value(fields)
        return assert(json.decode('{"encounterPhases":[{"slotKey":"Encounter","encounterKey":"ArachneCombatG",'
            .. '"kind":"combat","customization":[{"decisionKey":"cocoonRewardPoint","kind":"cocoonRewardPoint"'
            .. fields .. '}]}],"requiredObjects":[]}'))
    end
    lu.assertNotNil(overview.decode(value(',"spawnPointId":560737'), "overview"))
    for _, field in ipairs({ '0', '-1', '1.5', '"1"', 'null', 'true', '{}', '[]' }) do
        lu.assertNil(overview.decode(value(',"spawnPointId":' .. field), "overview"))
    end
    lu.assertNil(overview.decode(value(''), "overview"))
    lu.assertNil(overview.decode(value(',"spawnPointId":1,"count":8'), "overview"))
end

function TestProtocol.testMirroredArachneFixtureCarriesBothAndPositionOnlyChoices()
    local plan = assert(protocol.decode(decode("underworld-arachne-cocoons")))
    local arachne = {}
    for _, occurrence in ipairs(plan.occurrences) do
        for _, phase in ipairs(occurrence.overview.encounterPhases) do
            if phase.encounterKey == "ArachneCombatF" or phase.encounterKey == "ArachneCombatG" then
                arachne[phase.encounterKey] = phase.customization or false
            end
        end
    end
    lu.assertEquals(arachne.ArachneCombatF, {
        { decisionKey = "cocoonCount", kind = "cocoonCount", count = 11 },
        { decisionKey = "cocoonRewardPoint", kind = "cocoonRewardPoint", spawnPointId = 40191 },
    })
    lu.assertEquals(arachne.ArachneCombatG, {
        { decisionKey = "cocoonRewardPoint", kind = "cocoonRewardPoint", spawnPointId = 560737 },
    })
end

function TestProtocol.testScheduledLifecycleKeepsHermesAndEchoStateDiagnosticOnly()
    local decoded, errorMessage = protocol.decode(decode("surface-scheduled-lifecycle"))
    lu.assertNotNil(decoded, errorMessage)

    local sawHermesDiagnostic = false
    for _, occurrence in ipairs(decoded.occurrences) do
        local diagnostics = occurrence.diagnostics
        if diagnostics ~= nil then
            for _, checkpoint in ipairs({ "roomEntered", "beforeRoomExit" }) do
                local frame = diagnostics[checkpoint]
                local retained = frame ~= nil and frame.retainedEffects or nil
                if retained ~= nil and #retained.hermesShrineDeliveries > 0 then
                    sawHermesDiagnostic = true
                end
            end
        end
        local exitConformance = occurrence.roomExitConformance
        if exitConformance ~= nil then
            for _, fact in ipairs(exitConformance.facts) do
                lu.assertNotEquals(fact.kind, "hermesShrineDeliveries")
                lu.assertNotEquals(fact.kind, "echoShopDuplicate")
            end
        end
    end
    lu.assertTrue(sawHermesDiagnostic)
end

local function refreshFingerprint(plan)
    plan.planFingerprint = protocol.fingerprint({
        format = plan.format, catalogVersion = plan.catalogVersion, schemaVersion = plan.schemaVersion,
        schemaRevision = plan.schemaRevision, projectId = plan.projectId,
        routeKey = plan.routeKey, startingLoadout = plan.startingLoadout, runModifiers = plan.runModifiers,
        startingKeepsake = plan.startingKeepsake, extent = plan.extent,
        selectedOccurrenceIds = plan.selectedOccurrenceIds, resources = plan.resources,
        rewardStoreComparison = plan.rewardStoreComparison, olympusAetos = plan.olympusAetos,
        guideIcons = plan.guideIcons, occurrences = plan.occurrences,
    })
end

local function anomalyCustomization(value)
    local plan = assert(protocol.decode(value))
    local found, customization = false, nil
    for _, occurrence in ipairs(plan.occurrences) do
        for _, phase in ipairs(occurrence.overview.encounterPhases) do
            if phase.encounterKey == "GeneratedAnomalyB" then found, customization = true, phase.customization end
        end
    end
    lu.assertTrue(found)
    return customization
end

function TestProtocol.testMirroredDefaultAnomalyCarriesNoCustomization()
    local value = decode("fg-anomaly-roster")
    for _, occurrence in ipairs(value.occurrences) do
        for _, phase in ipairs(occurrence.overview.encounterPhases) do
            if phase.encounterKey == "GeneratedAnomalyB" then phase.customization = nil end
        end
    end
    fixtures.refingerprint(value, "fg-anomaly-roster")
    lu.assertNil(anomalyCustomization(value))
end

function TestProtocol.testMirroredAnomalyFixtureCarriesTheOrderedRoster()
    lu.assertEquals(anomalyCustomization(decode("fg-anomaly-roster")), { { decisionKey = "infiniteRoster", kind = "infiniteRoster", types = {
        { choiceKey = "SpreadShotUnit_Elite", nativeId = "SpreadShotUnit_Elite" },
        { choiceKey = "SpreadShotUnit", nativeId = "SpreadShotUnit" },
        { choiceKey = "BloodlessPitcher", nativeId = "BloodlessPitcher" },
    } } })
end

local function automatic(plan)
    for _, occurrence in ipairs(plan.occurrences) do
        for _, transaction in ipairs(occurrence.timeline.transactions) do
            if transaction.kind == "automatic" then return transaction end
        end
    end
end

local function window(kind)
    if kind == "encounterEnd" or kind == "bossDefeated" then
        return { kind = kind, phaseKey = "phase" }
    end
    if kind == "postOutgoing" then return { kind = kind } end
    return { kind = "standard", phase = kind or "beforeCombat" }
end

local function reward()
    return { rewardType = "boon", producerLifecycleKey = "pickup" }
end

local function role()
    return {
        role = "self",
        disposition = "normal",
        lifecyclePoint = "pickup",
        kind = "trait",
        gameName = "ZeusWeaponBoon",
    }
end

local function traitOffer()
    return {
        kind = "traits",
        giver = "Zeus",
        options = {
            { key = "one", baseRarity = "Common", rarity = "Rare" },
            { key = "two" },
            { key = "three" },
        },
        selected = "option1",
    }
end

local objectMeta = getmetatable(assert(json.decode("{}")))
local arrayMeta = getmetatable(assert(json.decode("[]")))
local arrayFields = {
    rewardStoreComparison = true,
    rewardTypes = true,
    biomeKeys = true,
    selectedOccurrenceIds = true,
    occurrences = true,
    unmodeledEncounterKeys = true,
    encounterPhases = true,
    requiredObjects = true,
    transactions = true,
    dependencies = true,
    obligations = true,
    roomGuide = true,
    roles = true,
    options = true,
    arcana = true,
    arcanaKeys = true,
}

local function tagged(value, field, forceArray)
    if type(value) ~= "table" or json.isNull(value) then return value end
    if getmetatable(value) == nil then
        local isArray = forceArray or arrayFields[field] or #value > 0
        setmetatable(value, isArray and arrayMeta or objectMeta)
    end
    for key, item in pairs(value) do tagged(item, key, false) end
    return value
end

local function minimalPlan(transactions)
    local obligations = {}
    for _, transaction in ipairs(transactions) do
        if transaction.kind ~= "acquisition" then
            obligations[#obligations + 1] = { owner = transaction.owner, checkpoint = "exitUsable" }
        end
    end
    local plan = tagged({
        format = "run-planner-execution",
        catalogVersion = "0.55.0-anvil-of-fates",
        schemaVersion = protocol.SCHEMA_VERSION,
        schemaRevision = protocol.SCHEMA_REVISION,
        projectId = "test-project",
        planFingerprint = "00000000",
        routeKey = "Underworld",
        startingLoadout = {
            weaponKey = "WeaponStaffSwing", aspectKey = "BaseStaffAspect", aspectRarity = "Legendary",
            arcana = {}, fear = { configuredRanks = {}, effectiveRanks = {} },
        },
        startingKeepsake = { keepsakeKey = "None", rarity = "Epic" },
        extent = { kind = "configuredPrefix", biomeKeys = { "F" }, terminalBiomeKey = "F" },
        selectedOccurrenceIds = { "opening" },
        rewardStoreComparison = { { name = "RunProgress", rewardTypes = { "Boon" } } },
        guideIcons = {},
        resources = { occurrences = { {
            occurrenceId = "opening",
            pointDispositions = {
                Pickaxe = "native", Exorcism = "native", Shovel = "native", Fishing = "native",
            },
        } } },
        occurrences = {
            {
                id = "opening",
                owner = "opening-owner",
                biomeKey = "F",
                gameName = "F_Opening01",
                kind = "opening",
                overview = { encounterPhases = {}, requiredObjects = {}, layout = tagged({ flipped = false }) },
                timeline = { transactions = transactions, dependencies = {}, obligations = obligations },
                roomGuide = {},
                doors = { kind = "terminal", owner = "doors-owner" },
            },
        },
    })
    refreshFingerprint(plan)
    return plan
end

function TestProtocol.testRunModifiersIgnoreUnknownKeysAndDefaultAbsentKnownKeys()
    local plan = minimalPlan({})
    plan.runModifiers = tagged({ enemyGoldDropChance = 0, encounterGoldRange = 12.5,
        guaranteeEligibleCrits = true, experimentalModifier = { nested = "value" } }, "runModifiers", false)
    local _, staleReason = protocol.decode(plan)
    lu.assertStrContains(staleReason, "fingerprint")
    refreshFingerprint(plan)
    local decoded, errorMessage = protocol.decode(plan)
    lu.assertNil(errorMessage)
    lu.assertEquals(decoded.runModifiers, { enemyGoldDropChance = 0, encounterGoldRange = 12.5 })
    local absent = minimalPlan({})
    absent.runModifiers = tagged({ guaranteeEligibleDoubleDamage = false }, "runModifiers", false)
    refreshFingerprint(absent)
    decoded, errorMessage = protocol.decode(absent)
    lu.assertNil(errorMessage)
    lu.assertEquals(decoded.runModifiers, {})
    local edge = minimalPlan({})
    edge.runModifiers = tagged({ enemyGoldDropChance = 100, encounterGoldRange = 0 }, "runModifiers", false)
    refreshFingerprint(edge)
    decoded, errorMessage = protocol.decode(edge)
    lu.assertNil(errorMessage)
    lu.assertEquals(decoded.runModifiers, { enemyGoldDropChance = 100, encounterGoldRange = 0 })
end

function TestProtocol.testFreshFileOmitsAbsentLoadoutKeys()
    local decoded = assert(protocol.decode(decode("fresh-file-fghi")))
    lu.assertEquals(decoded.routeKey, "FreshFile")
    lu.assertEquals(decoded.startingLoadout.weaponKey, "WeaponStaffSwing")
    lu.assertNil(decoded.startingLoadout.aspectKey)
    lu.assertEquals(decoded.startingKeepsake, {})
    local orphan = decode("fresh-file-fghi")
    orphan.startingKeepsake.equipResults = {}
    refreshFingerprint(orphan)
    local value, err = protocol.decode(orphan)
    lu.assertNil(value)
    lu.assertStrContains(err, "equipResults require keepsakeKey")
    lu.assertNil(decoded.startingLoadout.aspectRarity)
    lu.assertNil(decoded.startingLoadout.familiar)
    local mixed = decode("fresh-file-fghi")
    mixed.routeKey = "FreshFile"
    mixed.extent = assert(json.decode('{"kind":"configuredPrefix","biomeKeys":["N"],"terminalBiomeKey":"N"}'))
    refreshFingerprint(mixed)
    local value, err = protocol.decode(mixed)
    lu.assertNil(value)
    lu.assertStrContains(err, "routeKey disagrees with extent")
end

function TestProtocol.testRoomGuideRowsCloseTheirVerbSubjectAndQualifiers()
    local function guidePlan(rows)
        local plan = minimalPlan({ {
            kind = "acquisition", owner = "source", sourceOwner = "source", reward = reward(),
            producerLifecycleKey = "pickup", roles = { role() }, window = window(),
        } })
        plan.occurrences[1].roomGuide = tagged(rows, "roomGuide", true)
        refreshFingerprint(plan)
        return plan
    end
    local function row(verb, subject, qualifiers, key, owner)
        return { key = key or "row", verb = verb, subject = subject, qualifiers = qualifiers or {},
            transactionOwner = owner }
    end
    local pom = { kind = "reward", rewardType = "StackUpgrade", name = "Pom" }
    local zeus = { kind = "reward", rewardType = "Boon", source = "ZeusUpgrade", name = "Zeus" }
    local sigil = { kind = "object", object = "challengeSwitch", switchKind = "perfectClear", name = "Unseen Sigil" }
    local exit = '["chooseExit"]'
    local function accepts(rows)
        local decoded, errorMessage = protocol.decode(guidePlan(rows))
        lu.assertNotNil(decoded, errorMessage)
        return decoded
    end
    local function rejects(rows, message)
        local decoded, errorMessage = protocol.decode(guidePlan(rows))
        lu.assertNil(decoded)
        if message then lu.assertStrContains(errorMessage, message) end
    end

    local decoded = accepts({
        row("collect", pom, {}, "incoming", "source"),
        row("reroll", zeus, { place = { kind = "door", index = 2 }, result = pom }, "reroll"),
        row("use", sigil, { outcome = "hitless" }, "switch"),
        row("buy", { kind = "shopItem", itemKey = "HealthRefill", name = "Heal" }, { slot = 1, roll = 2 }, "well"),
        row("talkTo", { kind = "npc", npcKey = "Eris", name = "Eris" }, {}, "eris"),
        row("collect", pom, { origin = { kind = "trait", traitKey = "Trait", name = "Trait" } }, "trait"),
        row("go", { kind = "door", index = 1, miniboss = true }, { rewards = { zeus } }, exit),
    })
    lu.assertEquals(decoded.occurrences[1].roomGuide[3].qualifiers.outcome, "hitless")

    -- Keys are unique and a row joins only its own room's transaction.
    rejects({ row("collect", pom, {}, "incoming", "missing") }, "transactionOwner")
    rejects({ row("collect", pom, {}, "same"), row("collect", pom, {}, "same") }, "duplicate")
    -- Each verb acts only on the subjects the inventory pairs it with.
    rejects({ row("sell", pom) }, "is not one sell acts on")
    rejects({ row("use", { kind = "object", object = "stygianWell", name = "Well" }) }, "is not one use acts on")
    rejects({ row("dance", pom) }, "verb")
    -- A switch subject names its kind, and only a switch does.
    rejects({ row("use", { kind = "object", object = "challengeSwitch", name = "Sigil" }) }, "switchKind")
    rejects({ row("use", { kind = "object", object = "fountain", switchKind = "time", name = "Fountain" }) },
        "switchKind")
    -- The door choice row must go through a door; a room has no Hub slots.
    rejects({ row("collect", pom, {}, exit) }, "must go through a door")
    -- A door is gone through, never chosen; choose picks a Ship wheel offer.
    rejects({ row("choose", { kind = "door", index = 1 }, { rewards = { zeus } }, exit) }, "is not one choose acts on")
    rejects({ row("go", pom) }, "is not one go acts on")
    -- A door the game draws nothing on has no choice row.
    rejects({ row("go", { kind = "door", index = 1 }, {}, exit) }, "shows a reward or preview")
    rejects({ row("go", { kind = "door", index = 1, miniboss = false }, { rewards = { zeus } }, exit) },
        "miniboss must be true")
    rejects({ row("go", { kind = "door", hubSlotKey = "combat05" }) }, "Hub slot")
    rejects({ row("collect", pom, { place = { kind = "hubSlot", hubSlotKey = "combat05" } }) }, "Hub slot")
    -- Shapes are closed.
    rejects({ row("collect", { kind = "reward", rewardType = "StackUpgrade", name = "Pom", extra = 1 }) }, "unknown field")
    rejects({ row("collect", { kind = "reward", rewardType = "StackUpgrade" }) }, "missing name")
    rejects({ row("collect", pom, { flavor = "sweet" }) }, "unknown field")
    rejects({ row("buy", pom, { roll = 1 }) }, "slot or roll")
    rejects({ row("use", sigil, { outcome = "won" }) }, "outcome")
    rejects({ row("collect", pom, { origin = { kind = "shop" } }) }, "origin.kind")
    rejects({ row("reroll", zeus, { result = { kind = "door" } }) }, "result")
end

local function minimalShrinePlan()
    local plan = minimalPlan({ {
        kind = "travelDealRefill", owner = "shrine-refill", window = window("postOutgoing"),
        refill = {
            carrier = "hermesShrine",
            source = { generationKey = "initial:first", slotIndex = 1 },
            replacement = {
                generationKey = "travelDealRefill", slotIndex = 1,
                optionKey = "Armor", rewardType = "ArmorDrop", roomDelay = 8,
                purchase = { rushed = false },
                deliverySourceKey = "hermesShrineDelivery:source:refill",
            },
        },
    } })
    plan.occurrences[1].overview.hermesShrine = tagged({
        anchorId = 1,
        offers = {
            {
                generationKey = "initial:first", optionKey = "Heal", rewardType = "HealBigDrop",
                slotIndex = 1, roomDelay = 2, purchase = { rushed = true },
                deliverySourceKey = "hermesShrineDelivery:source:first",
            },
            {
                generationKey = "initial:secondLeft", optionKey = "Health", rewardType = "MaxHealthDrop",
                slotIndex = 2, roomDelay = 3,
            },
            {
                generationKey = "initial:secondRight", optionKey = "Mana", rewardType = "MaxManaDrop",
                slotIndex = 3, roomDelay = 4,
            },
        },
    })
    refreshFingerprint(plan)
    return plan
end

function TestProtocol.testHermesShrinePurchaseRequiresDeliverySourcePair()
    local decoded, errorMessage = protocol.decode(minimalShrinePlan())
    lu.assertNotNil(decoded, errorMessage)
    local mutations = {
        function(plan)
            plan.occurrences[1].overview.hermesShrine.offers[1].deliverySourceKey = nil
        end,
        function(plan)
            plan.occurrences[1].overview.hermesShrine.offers[1].purchase = nil
        end,
        function(plan)
            plan.occurrences[1].timeline.transactions[1].refill.replacement.deliverySourceKey = nil
        end,
        function(plan)
            plan.occurrences[1].timeline.transactions[1].refill.replacement.purchase = nil
        end,
        function(plan) plan.occurrences[1].overview.hermesShrine.offers[2].roomDelay = nil end,
        function(plan) plan.occurrences[1].overview.hermesShrine.offers[2].roomDelay = 9 end,
        function(plan) plan.occurrences[1].overview.hermesShrine.offers[1].purchase.roomDelay = 2 end,
        function(plan) plan.occurrences[1].timeline.transactions[1].refill.replacement.roomDelay = 1 end,
        function(plan) plan.occurrences[1].timeline.transactions[1].refill.replacement.purchase.roomDelay = 8 end,
    }
    for _, mutate in ipairs(mutations) do
        local plan = minimalShrinePlan()
        mutate(plan)
        refreshFingerprint(plan)
        lu.assertNil(protocol.decode(plan))
    end
end

-- Only a Hermes Shrine may stand on "none": its store without the object, so it sells nothing.
function TestProtocol.testOnlyAnObjectlessHermesShrineStandsOnNone()
    local plan = decode("surface-shrine-none")
    local decoded, errorMessage = protocol.decode(plan)
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(decoded.occurrencesById["surface-o-combat01"].overview.hermesShrine.anchorId, "none")

    local objectless = minimalShrinePlan()
    local shrine = objectless.occurrences[1].overview.hermesShrine
    shrine.anchorId, shrine.offers[1].purchase, shrine.offers[1].deliverySourceKey = "none", nil, nil
    refreshFingerprint(objectless)
    decoded, errorMessage = protocol.decode(objectless)
    lu.assertNotNil(decoded, errorMessage)

    local purchased = minimalShrinePlan()
    purchased.occurrences[1].overview.hermesShrine.anchorId = "none"
    refreshFingerprint(purchased)
    local rejected, purchaseError = protocol.decode(purchased)
    lu.assertNil(rejected)
    lu.assertStrContains(tostring(purchaseError), "without its object has no purchase")
    for _, invalid in ipairs({ "None", 0 }) do
        local mutated = minimalShrinePlan()
        mutated.occurrences[1].overview.hermesShrine.anchorId = invalid
        refreshFingerprint(mutated)
        lu.assertNil(protocol.decode(mutated))
    end

    for name, kind in pairs({
        ["automatic-boss"] = "stygianWell", ["f-opening"] = "purgingPool", ["underworld-f-switches"] = "challengeSwitch",
    }) do
        local other = decode(name)
        local found = false
        for _, occurrence in ipairs(other.occurrences) do
            local object = occurrence.overview[kind]
            if object ~= nil and object.anchorId ~= nil then
                object.anchorId, found = "none", true
                break
            end
        end
        lu.assertTrue(found, name)
        refreshFingerprint(other)
        local accepted, anchorError = protocol.decode(other)
        lu.assertNil(accepted, name)
        lu.assertStrContains(tostring(anchorError), "anchor")
    end
end

-- An entered room publishes its flip, its entry unless it has none, and the values its arrival door derives.
function TestProtocol.testLayoutRequiresItsFlipAndNamesOnlyPublishedDerivedValues()
    local function decoded(layout)
        return overview.decode(assert(json.decode('{"encounterPhases":[],"requiredObjects":[],"layout":'
            .. layout .. '}')), "overview")
    end
    local entry = '"entry":{"startPointId":7,"endPointId":8}'
    lu.assertNotNil(decoded('{"flipped":false}'))
    lu.assertNotNil(decoded('{"flipped":true,' .. entry .. ',"derived":["flipped","entry"]}'))
    lu.assertNotNil(decoded('{"flipped":true,"derived":["flipped"]}'))
    for _, layout in ipairs({
        '{' .. entry .. '}',
        '{"flipped":true,' .. entry .. ',"derived":[]}',
        '{"flipped":true,' .. entry .. ',"derived":["entry","entry"]}',
        '{"flipped":true,' .. entry .. ',"derived":["exit"]}',
        '{"flipped":true,"derived":["entry"]}',
    }) do
        lu.assertNil(decoded(layout), layout)
    end
    local plan = minimalPlan({})
    plan.occurrences[1].overview.layout = nil
    refreshFingerprint(plan)
    local missing, reason = protocol.decode(plan)
    lu.assertNil(missing)
    lu.assertStrContains(reason, "overview.layout must be published exactly for a selected occurrence")
end

function TestProtocol.testWellOverviewCannotRetainTheMovedTravelDealRefill()
    local plan = minimalPlan({})
    plan.occurrences[1].overview.stygianWell = tagged({
        offers = { { generationKey = "travelDealRefill", offerKey = "RandomStoreItem" } },
    })
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testArtificerRoleCarriesSourceOwnedReplacement()
    local value = minimalPlan({ {
        kind = "acquisition",
        owner = "source",
        sourceOwner = "source",
        reward = reward(),
        producerLifecycleKey = "pickup",
        roles = { {
            role = "self", disposition = "artificer", lifecyclePoint = "pickup",
            kind = "trait", gameName = "MetaCurrencyDrop",
            replacement = { reward = reward(), gameName = "RoomRewardConsolationPrize" },
        } },
        window = window(),
    } })
    local plan, errorMessage = protocol.decode(value)
    lu.assertNotNil(plan, errorMessage)
    lu.assertEquals(plan.occurrences[1].timeline.transactions[1].roles[1].replacement.gameName,
        "RoomRewardConsolationPrize")

    value.occurrences[1].timeline.transactions[1].roles[1].disposition = "normal"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testSeaStarResultIsAClosedNormalSourceField()
    local value = minimalPlan({ {
        kind = "acquisition", owner = "source", sourceOwner = "source", reward = reward(),
        producerLifecycleKey = "pickup", roles = { role() }, window = window(),
    } })
    local source = value.occurrences[1].timeline.transactions[1].roles[1]
    source.seaStarResult = { kind = "noProc" }
    tagged(source.seaStarResult, "seaStarResult", false)
    refreshFingerprint(value)
    lu.assertNotNil(protocol.decode(value))
    source.seaStarResult = { kind = "random" }
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
    source.seaStarResult = { kind = "proc" }
    tagged(source.seaStarResult, "seaStarResult", false)
    source.disposition = "artificer"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
    source.disposition = "normal"
    source.producer = { kind = "seaStarDuplicate", sourceOwner = "source", sourceRole = "self" }
    tagged(source.producer, "producer", false)
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
    source.producer = nil
    local transaction = value.occurrences[1].timeline.transactions[1]
    transaction.kind = "shopPurchase"
    transaction.offerKey = "offer"
    transaction.rewardType = "boon"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testNaturalSelectionTargetsDecodeAsOneBoundedNestedResult()
    local offer = traitOffer()
    offer.options[1].naturalSelectionTargets = { "one", "two", "one" }
    local value = minimalPlan({ {
        kind = "acquisition",
        owner = "source",
        sourceOwner = "source",
        reward = reward(),
        producerLifecycleKey = "pickup",
        roles = { {
            role = "self", disposition = "normal", lifecyclePoint = "pickup",
            kind = "trait", gameName = "ZeusUpgrade", traitOffer = offer,
        } },
        window = window(),
    } })
    local plan, errorMessage = protocol.decode(value)
    lu.assertNotNil(plan, errorMessage)
    lu.assertEquals(plan.occurrences[1].timeline.transactions[1].roles[1].traitOffer.options[1]
        .naturalSelectionTargets, { "one", "two", "one" })

    value.occurrences[1].timeline.transactions[1].roles[1].traitOffer.options[1]
        .naturalSelectionTargets = {}
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testTargetedAcquisitionTargetBelongsOnlyToItsSelectedOption()
    local offer = traitOffer()
    offer.options[1].targetTraitKey = "ApolloSprintBoon"
    lu.assertNotNil(rewards.traitOffer(tagged(offer), "offer"))

    offer.options[1].targetTraitKey = 3
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].targetTraitKey = nil
    offer.options[2].targetTraitKey = "ApolloSprintBoon"
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
end

function TestProtocol.testConcaveStoneDispositionDecodesOnlyOnItsSelectedSourceOption()
    local offer = traitOffer()
    offer.options[1].concaveStoneResult = { kind = "proc", optionKey = "option2" }
    offer.options[2].targetTraitKey = "ApolloSprintBoon"
    local value = minimalPlan({ {
        kind = "acquisition",
        owner = "source",
        sourceOwner = "source",
        reward = reward(),
        producerLifecycleKey = "pickup",
        roles = { {
            role = "self", disposition = "normal", lifecyclePoint = "pickup",
            kind = "trait", gameName = "ZeusUpgrade", traitOffer = offer,
        } },
        window = window(),
    } })
    local plan, errorMessage = protocol.decode(value)
    lu.assertNotNil(plan, errorMessage)
    lu.assertEquals(plan.occurrences[1].timeline.transactions[1].roles[1].traitOffer.options[1]
        .concaveStoneResult.optionKey, "option2")
    lu.assertEquals(plan.occurrences[1].timeline.transactions[1].roles[1].traitOffer.options[2]
        .targetTraitKey, "ApolloSprintBoon")

    offer.options[1].concaveStoneResult.optionKey = "option1"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    offer.options[1].concaveStoneResult = nil
    offer.options[2].targetTraitKey = nil
    offer.options[2].concaveStoneResult = { kind = "noProc" }
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testCirceResolutionIsClosedAndBelongsOnlyToTheSelectedCirceOption()
    local offer = traitOffer()
    offer.giver = "Circe"
    offer.options[1].circeResolution = {
        kind = "promoteArcana", arcanaKeys = { "CastCount", "CardDraw" },
    }
    lu.assertNotNil(rewards.traitOffer(tagged(offer), "offer"))

    offer.options[1].circeResolution.arcanaKeys = {
        "CastCount", "CardDraw", "ChanneledCast", "DoorReroll", "TradeOff", "ManaOverTime",
    }
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].circeResolution.arcanaKeys = { "CastCount", "CastCount" }
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].circeResolution = {
        kind = "disableFear", vowKeys = { "EnemyDamageShrineUpgrade", "EnemyHealthShrineUpgrade" },
    }
    lu.assertNotNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].circeResolution.vowKeys = {}
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].circeResolution.vowKeys = { "EnemyDamageShrineUpgrade", "EnemyDamageShrineUpgrade" }
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].circeResolution.vowKeys = { "EnemyDamageShrineUpgrade", "EnemyHealthShrineUpgrade" }
    offer.options[1].circeResolution.extra = true
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].circeResolution = nil
    offer.options[2].circeResolution = { kind = "activateArcana", arcanaKeys = { "CardDraw" } }
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[2].circeResolution = nil
    offer.options[1].circeResolution = { kind = "activateArcana", arcanaKeys = { "CardDraw" } }
    offer.giver = "Zeus"
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
end

function TestProtocol.testIcarusHammerTargetBelongsOnlyToSelectedLatestModel()
    local offer = traitOffer()
    offer.giver = "Icarus"
    offer.options[1].key = "UpgradeHammerBoon"
    offer.options[1].icarusHammerTargets = { "StaffDoubleAttackTrait", "StaffFastSpecialTrait" }
    lu.assertNotNil(rewards.traitOffer(tagged(offer), "offer"))

    offer.options[1].icarusHammerTargets = 3
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].icarusHammerTargets = { "StaffDoubleAttackTrait", "StaffDoubleAttackTrait" }
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].icarusHammerTargets = {}
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].icarusHammerTargets = { "StaffDoubleAttackTrait" }
    offer.options[1].key = "IcarusUpgradeBoon"
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].key = "UpgradeHammerBoon"
    offer.giver = "Circe"
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.giver = "Icarus"
    offer.options[1].icarusHammerTargets = nil
    offer.options[2].icarusHammerTargets = { "StaffDoubleAttackTrait" }
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
end

function TestProtocol.testEchoVolatileResultsBelongOnlyToTheirSelectedOuterRows()
    local offer = traitOffer()
    offer.giver = "Echo"
    offer.options[1].key = "EchoLastRunBoon"
    offer.options[1].echoLastRunBoon = {
        options = {
            {
                giver = "Hera", key = "HeraWeaponBoon", rarity = "Rare",
                lootHistorySource = "HeraUpgrade",
            },
            { giver = "Zeus", key = "ZeusSpecialBoon", rarity = "Epic" },
        },
        selected = "option2",
    }
    lu.assertNotNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].echoLastRunBoon.options[2].allTogetherResult = {
        earth = "Earth", fire = "Fire", air = "Air", water = "Water",
    }
    lu.assertNotNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].echoLastRunBoon.options[2].allTogetherResult = nil
    offer.options[1].echoLastRunBoon.options[1].allTogetherResult = {
        earth = "Earth", fire = "Fire", air = "Air", water = "Water",
    }
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].echoLastRunBoon.options[1].allTogetherResult = nil
    offer.options[1].echoLastRunBoon.options[1].lootHistorySource = 7
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.options[1].echoLastRunBoon.options[1].lootHistorySource = "HeraUpgrade"
    offer.selected = "option2"
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))

    offer.selected = "option1"
    offer.options[1].echoLastRunBoon = nil
    offer.options[1].key = "EchoDoubleLevelBoon"
    offer.options[1].echoPomTarget = "ZeusWeaponBoon"
    lu.assertNotNil(rewards.traitOffer(tagged(offer), "offer"))
    offer.giver = "Icarus"
    lu.assertNil(rewards.traitOffer(tagged(offer), "offer"))
end

function TestProtocol.testTimePieceDispositionIsNotPublished()
    local value = minimalPlan({ {
        kind = "acquisition",
        owner = "source",
        sourceOwner = "source",
        reward = reward(),
        producerLifecycleKey = "pickup",
        roles = { {
            role = "self", disposition = "timePiece", lifecyclePoint = "pickup",
            kind = "trait", gameName = "MetaCurrencyDrop",
        } },
        window = window(),
    } })
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testPoolSalesAreNotExecutionTransactions()
    local value = minimalPlan({ {
        kind = "poolSale",
        owner = "sale",
        window = window("postOutgoing"),
        slotKey = "left",
        traitKey = "trait",
    } })
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testAcquisitionsAreNotObligations()
    local value = minimalPlan({ {
        kind = "acquisition",
        owner = "source",
        sourceOwner = "source",
        reward = reward(),
        producerLifecycleKey = "pickup",
        roles = { role() },
        window = window(),
    } })
    lu.assertNotNil(protocol.decode(value))

    value.occurrences[1].timeline.obligations = {
        { owner = "source", checkpoint = "exitUsable" },
    }
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testEveryNonAcquisitionHasExactlyOneObligation()
    local transaction = {
        kind = "fountainUse", owner = "fountain", interactionKey = "fountain", window = window(),
    }
    local value = minimalPlan({ transaction })
    lu.assertNotNil(protocol.decode(value))

    value.occurrences[1].timeline.obligations = {}
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    value = minimalPlan({ transaction })
    value.occurrences[1].timeline.obligations[2] = {
        owner = "fountain", checkpoint = "roomExit",
    }
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testLegacyProtocolVectorsAreRejected()
    for _, name in ipairs({ "f-opening", "fg", "fg-ixion-chaos", "fg-anomaly-roster", "automatic-boss" }) do
        local plan = decode(name)
        plan.resources = nil
        refreshFingerprint(plan)
        lu.assertNil(protocol.decode(plan))
    end
end

function TestProtocol.testProtocolRejectsLegacyVectorsFromAnIndependentDecoderModule()
    local plan = decodeWithIndependentJsonModule("f-opening")
    plan.resources = nil
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testCurrentProtocolRequiresCompleteOrderedRouteResourcePolicyAndRejectsLegacyOverview()
    local plan = minimalPlan({})
    lu.assertNotNil(protocol.decode(plan))

    plan.resources = nil
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.occurrences[1].overview.resources = {}
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.resources.occurrences[1].pointDispositions.Pickaxe = "selected"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.resources.occurrences[1].postExitElementCounts = {}
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.occurrences[1].overview.unmodeledEncounterKeys = { "Empty" }
    plan.occurrences[1].overview.encounterPhases = { { slotKey = "Encounter", encounterKey = "Empty", kind = "nonCombat" } }
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = decodeWithIndependentJsonModule("f-opening")
    plan.occurrences[1].diagnostics.roomEntered.replace.traits.elements.Water = nil
    lu.assertNil(protocol.decode(plan))

    plan = decodeWithIndependentJsonModule("f-opening")
    plan.occurrences[1].diagnostics.roomEntered.replace.traits.elements.Unknown = 0
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testShipWheelRequiresOneCompletePickedCohortAndMatchingLifecycle()
    local function shipPlan()
        local wheelOwner = '["rewardWheel","Underworld","F","opening","wheel1"]'
        local offerOwner = '["rewardWheelOffer","Underworld","F","opening","wheel1","offer2"]'
        local choice = {
            kind = "chooseRewardWheel", owner = wheelOwner,
            window = { kind = "shipPreCombat", wheelKey = "wheel1" },
            wheelKey = "wheel1", pickedOfferKey = "offer2",
        }
        local acquisition = {
            kind = "acquisition", owner = offerOwner, sourceOwner = offerOwner,
            reward = reward(), producerLifecycleKey = "pickup", roles = { role() },
            window = { kind = "shipPostCombat", wheelKey = "wheel1" },
        }
        local plan = minimalPlan({ choice, acquisition })
        plan.occurrences[1].kind = "ShipEncounter"
        plan.occurrences[1].owner = '["occurrence","Underworld","F","opening"]'
        plan.occurrences[1].overview.encounterPhases = tagged({
            { slotKey = "Intro", encounterKey = "Intro", kind = "combat" },
            { slotKey = "Combat1", encounterKey = "Combat", kind = "combat" },
        }, "encounterPhases", true)
        plan.occurrences[1].overview.rewardWheels = tagged({ {
            wheelKey = "wheel1", phaseKey = "Combat1",
            phaseOwner = '["encounterPhase","Underworld","F",{"kind":"occurrence","occurrenceId":"opening"},"Combat1"]',
            offerCount = 2, storeKey = "RunProgress", pickedOfferKey = "offer2",
            offers = {
                { offerKey = "offer1", reward = reward() },
                { offerKey = "offer2", reward = reward() },
            },
        } }, "rewardWheels", true)
        plan.occurrences[1].timeline.dependencies = tagged({ {
            owner = offerOwner, afterOwner = wheelOwner,
        } }, "dependencies", true)
        return plan
    end

    local plan = shipPlan()
    refreshFingerprint(plan)
    lu.assertNotNil(protocol.decode(plan))

    plan = shipPlan()
    table.remove(plan.occurrences[1].timeline.transactions, 2)
    plan.occurrences[1].timeline.dependencies = tagged({}, "dependencies", true)
    refreshFingerprint(plan)
    lu.assertNotNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].overview.rewardWheels[1].offerCount = 1
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].overview.rewardWheels[1].offerCount = 3
    plan.occurrences[1].overview.rewardWheels[1].offers[3] = tagged({
        offerKey = "offer3", reward = reward(),
    }, "offer", false)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].overview.rewardWheels[1].storeKey = "HubRewards"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].timeline.transactions[1].window.wheelKey = "wheel2"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].overview.rewardWheels[1].phaseOwner = "wrong-phase"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].timeline.transactions[2].sourceOwner = "wrong-source"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].timeline.dependencies = tagged({}, "dependencies", true)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = shipPlan()
    plan.occurrences[1].overview.rewardWheels = tagged({}, "rewardWheels", true)
    plan.occurrences[1].timeline.transactions = tagged({}, "transactions", true)
    plan.occurrences[1].timeline.dependencies = tagged({}, "dependencies", true)
    plan.occurrences[1].timeline.obligations = tagged({}, "obligations", true)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testOnlySelectedShipRoomsPublishRewardWheels()
    local skippedId = "dream-o-skipped-ship"
    local function skipped(plan)
        for _, occurrence in ipairs(plan.occurrences) do
            if occurrence.id == skippedId then return occurrence end
        end
        error("fixture lacks " .. skippedId)
    end

    local plan = decode("dream-o-skipped-ship")
    local decoded, errorMessage = protocol.decode(plan)
    lu.assertNotNil(decoded, errorMessage)
    for _, id in ipairs(decoded.selectedOccurrenceIds) do lu.assertNotEquals(id, skippedId) end
    lu.assertEquals(skipped(decoded).kind, "ShipEncounter")
    lu.assertNil(skipped(decoded).overview.rewardWheels)

    plan = decode("dream-o-skipped-ship")
    local selectedWheels
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.rewardWheels ~= nil then selectedWheels = occurrence.overview.rewardWheels end
    end
    skipped(plan).overview.rewardWheels = assert(selectedWheels)
    refreshFingerprint(plan)
    local value, err = protocol.decode(plan)
    lu.assertNil(value)
    lu.assertStrContains(err, "rewardWheels")

    plan = decode("dream-o-skipped-ship")
    local ship
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.rewardWheels ~= nil then ship = occurrence end
    end
    assert(ship)
    local function isWheelOwner(owner)
        return owner ~= nil and (owner:find('^%["rewardWheel"') ~= nil or owner:find('^%["rewardWheelOffer"') ~= nil)
    end
    local function keep(rows, field, predicate)
        local kept = {}
        for _, row in ipairs(rows) do
            if predicate(row) then kept[#kept + 1] = row end
        end
        return tagged(kept, field, true)
    end
    ship.overview.rewardWheels = nil
    ship.timeline.transactions = keep(ship.timeline.transactions, "transactions", function(row)
        return not isWheelOwner(row.owner)
    end)
    ship.timeline.dependencies = keep(ship.timeline.dependencies, "dependencies", function(row)
        return not isWheelOwner(row.owner) and not isWheelOwner(row.afterOwner)
    end)
    ship.timeline.obligations = keep(ship.timeline.obligations, "obligations", function(row)
        return not isWheelOwner(row.owner)
    end)
    ship.roomGuide = keep(ship.roomGuide, "roomGuide", function(row)
        return not isWheelOwner(row.transactionOwner)
    end)
    refreshFingerprint(plan)
    value, err = protocol.decode(plan)
    lu.assertNil(value)
    lu.assertStrContains(err, "rewardWheels must match the Ship encounter phases")
end

function TestProtocol.testProtocolAcceptsClosedOrdinaryPrefixesAndBoundedDreamExtents()
    local plan = minimalPlan({})
    plan.extent = tagged({ kind = "configuredPrefix", biomeKeys = { "F", "G", "H", "I" }, terminalBiomeKey = "I" }, "extent", false)
    refreshFingerprint(plan)
    lu.assertNotNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.extent = tagged({ kind = "configuredPrefix", biomeKeys = { "F", "G", "I" }, terminalBiomeKey = "I" }, "extent", false)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.extent = tagged({ kind = "configuredPrefix", biomeKeys = { "F", "G", "H", "I", "N" }, terminalBiomeKey = "N" }, "extent", false)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.routeKey = "Surface"
    plan.occurrences[1].biomeKey = "N"
    plan.extent = tagged({ kind = "configuredPrefix", biomeKeys = { "N", "O", "P", "Q" }, terminalBiomeKey = "Q" }, "extent", false)
    plan.olympusAetos = tagged({ kind = "none" }, "olympusAetos", false)
    refreshFingerprint(plan)
    lu.assertNotNil(protocol.decode(plan))

    plan.occurrences[1].biomeKey = "O"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.routeKey = "Surface"
    plan.extent = tagged({ kind = "configuredPrefix", biomeKeys = { "N", "O", "Q" }, terminalBiomeKey = "Q" }, "extent", false)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.routeKey = "Surface"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = minimalPlan({})
    plan.routeKey = "Dream"
    plan.extent = tagged({ kind = "configuredPrefix", biomeKeys = { "Q", "F", "N", "H" }, terminalBiomeKey = "H" }, "extent", false)
    refreshFingerprint(plan)
    lu.assertNotNil(protocol.decode(plan))

    plan.extent = tagged({ kind = "configuredPrefix", biomeKeys = { "Q", "F", "F" }, terminalBiomeKey = "F" }, "extent", false)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testFGHIFixtureCarriesClockworkGoalsThroughTheOrdinaryRewardShape()
    local plan = decode("underworld-fghi")
    local decoded, errorMessage = protocol.decode(plan)
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(decoded.extent.biomeKeys, { "F", "G", "H", "I" })
    lu.assertEquals(decoded.extent.terminalBiomeKey, "I")

    local goal, nonGoal
    for _, occurrence in ipairs(decoded.occurrences) do
        if occurrence.biomeKey == "I" and occurrence.overview.incomingReward then
            local reward = occurrence.overview.incomingReward
            if reward.rewardType == "ClockworkGoal" then goal = reward else nonGoal = reward end
        end
    end
    lu.assertEquals(goal, { rewardType = "ClockworkGoal", producerLifecycleKey = "ClockworkGoalRoom" })
    lu.assertNotNil(nonGoal)
    lu.assertNotEquals(nonGoal.rewardType, "ClockworkGoal")
end

function TestProtocol.testWorldShopOffersAllowUnownedRowsAndRequireUniquePublishedTransactionOwners()
    local transaction = {
        kind = "acquisition", owner = "normal", sourceOwner = "shop:normal",
        reward = reward(), producerLifecycleKey = "pickup", roles = { role() }, window = window(),
    }
    local plan = minimalPlan({ transaction })
    plan.occurrences[1].overview.shop = tagged({
        profileKey = "WorldShop",
        offers = {
            { offerKey = "normal", profileSlotIndex = 0, optionKey = "RandomLoot", rewardType = "RandomLoot",
                transactionOwner = "normal" },
            { offerKey = "unselected", profileSlotIndex = 1, optionKey = "MaxHealthDrop",
                rewardType = "MaxHealthDrop" },
        },
    })
    refreshFingerprint(plan)
    lu.assertNotNil(protocol.decode(plan))

    plan.occurrences[1].overview.shop.offers[1].transactionOwner = "missing"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan.occurrences[1].overview.shop.offers[1].transactionOwner = "normal"
    plan.occurrences[1].overview.shop.offers[2].profileSlotIndex = 0
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
    plan.occurrences[1].overview.shop.offers[2].profileSlotIndex = 1

    plan.occurrences[1].overview.shop.offers[1].transactionOwner = "normal"
    plan.occurrences[1].overview.shop.offers[2].transactionOwner = "normal"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testContractPedestalIsAStrictPrebossFeatureOutsideTheShop()
    local pedestalOwner = '["infernalContractPedestal","Dream","O","dream-o-preboss"]'
    local function pedestalPlan(pedestal, shop, verb)
        local plan = minimalPlan({ {
            kind = "acquisition", owner = "pedestal", sourceOwner = pedestalOwner, reward = reward(),
            producerLifecycleKey = "pickup", roles = { role() }, window = window(),
        } })
        plan.occurrences[1].overview.infernalContractPedestal = tagged(pedestal)
        plan.occurrences[1].overview.shop = tagged(shop)
        plan.occurrences[1].roomGuide = tagged({ {
            key = "pedestal", transactionOwner = "pedestal", verb = verb or "collect",
            subject = { kind = "reward", rewardType = "StackUpgrade", name = "Pom" },
            qualifiers = verb == "goldify" and { pickupName = "StackUpgrade" } or {},
        } }, "roomGuide", true)
        refreshFingerprint(plan)
        return plan
    end
    local function pedestal(extra)
        local value = { sourceOwner = pedestalOwner, rewardType = "StackUpgrade" }
        for key, field in pairs(extra or {}) do value[key] = field end
        return value
    end
    local function shop(extra)
        local value = { profileKey = "PreBossShop", offers = { {
            offerKey = "mana", profileSlotIndex = 0, optionKey = "MaxManaDrop", rewardType = "MaxManaDrop",
        } } }
        for key, field in pairs(extra or {}) do value[key] = field end
        return value
    end
    local decoded, errorMessage = protocol.decode(pedestalPlan(pedestal()))
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(decoded.occurrences[1].overview.infernalContractPedestal.sourceOwner, pedestalOwner)
    decoded, errorMessage = protocol.decode(pedestalPlan(pedestal(), shop(), "goldify"))
    lu.assertNotNil(decoded, errorMessage)
    for _, invalid in ipairs({
        pedestalPlan(pedestal({ unexpected = true })),
        pedestalPlan(pedestal({ rewardType = 7 })),
        pedestalPlan(pedestal({ sourceOwner = string.rep("x", 4097) })),
        pedestalPlan(nil, shop({ infernalContract = pedestal() })),
        pedestalPlan(pedestal(), nil, "sell"),
    }) do
        lu.assertNil(protocol.decode(invalid))
    end
end

function TestProtocol.testSelectedNormalAndBoostedWorldShopFixtureDecodesExactTransactionOwners()
    local plan, errorMessage = protocol.decode(decode("surface-q-shop-correlation"))
    lu.assertNotNil(plan, errorMessage)
    local rows
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.id == "surface-q-preboss" then
            rows = occurrence.overview.shop.offers
            break
        end
    end
    lu.assertNotNil(rows)
    local owners, options = {}, {}
    for _, row in ipairs(rows) do
        if row.offerKey == "MixedProgress1" or row.offerKey == "MixedProgress2" then
            owners[#owners + 1] = row.transactionOwner
            options[#options + 1] = row.optionKey
        end
    end
    table.sort(options)
    lu.assertEquals(options, { "BoostedRandomLoot", "RandomLoot" })
    lu.assertEquals(#owners, 2)
    lu.assertNotNil(owners[1])
    lu.assertNotNil(owners[2])
    lu.assertNotEquals(owners[1], owners[2])
end

function TestProtocol.testPostbossEntriesExposeExpandedRoomEntryDiagnostics()
    local decoded = assert(protocol.decode(decode("underworld-fghi")))
    local selected = {}
    for _, occurrenceId in ipairs(decoded.selectedOccurrenceIds) do
        selected[occurrenceId] = true
    end
    local postbosses = 0
    for _, occurrence in ipairs(decoded.occurrences) do
        if selected[occurrence.id] and occurrence.gameName:match("_PostBoss01$") then
            postbosses = postbosses + 1
            lu.assertNotNil(occurrence.diagnostics.roomEntered.traits)
        end
    end
    lu.assertEquals(postbosses, 3)
end

function TestProtocol.testRetiredResumeBoundaryIsRejected()
    local plan = decode("fg")
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.gameName == "F_PostBoss01" then
            occurrence.resumeBoundary = "postbossEntry"
        end
    end
    refreshFingerprint(plan)
    local value, err = protocol.decode(plan)
    lu.assertNil(value)
    lu.assertStrContains(err, "resumeBoundary")
end

function TestProtocol.testStartingLoadoutPublishesInstallRanks()
    local decoded = assert(protocol.decode(decode("f-opening")))
    lu.assertEquals(decoded.startingLoadout.aspectRarity, "Legendary")
    lu.assertEquals(decoded.startingLoadout.familiar, { name = "FrogFamiliar", traitStacks = 4 })
    lu.assertEquals(decoded.startingKeepsake.rarity, "Epic")
    local function rejects(edit, message)
        local plan = decode("f-opening")
        edit(plan)
        refreshFingerprint(plan)
        local value, err = protocol.decode(plan)
        lu.assertNil(value)
        lu.assertStrContains(err, message)
    end
    rejects(function(plan) plan.startingLoadout.aspectRarity = nil end, "aspectRarity must accompany aspectKey")
    rejects(function(plan) plan.startingLoadout.aspectRarity = "Perfect" end, "aspectRarity")
    rejects(function(plan) plan.startingLoadout.familiar.traitStacks = 0 end, "familiar")
    rejects(function(plan) plan.startingLoadout.familiar.multiplier = 1 end, "familiar")
    rejects(function(plan) plan.startingKeepsake.rarity = nil end, "startingKeepsake.rarity")
    rejects(function(plan) plan.startingKeepsake.rarity = "Legendary" end, "startingKeepsake.rarity")
end

function TestProtocol.testSurfaceNFixtureClosesHubAndNativeRestoreReferences()
    local plan = decode("surface-n")
    local decoded, errorMessage = protocol.decode(plan)
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(decoded.extent.biomeKeys, { "N" })

    -- Admission attaches runtime indexes in place; mutate fresh wire input,
    -- not the already-admitted runtime product.
    plan = decode("surface-n")

    local parentsBySide = {}
    for _, occurrence in ipairs(plan.occurrences) do
        for _, slot in ipairs(occurrence.overview.localSlots or {}) do
            if slot.room ~= nil then
                parentsBySide[slot.room.id] = occurrence.id
            end
        end
    end
    local mutated = false
    for index = 1, #plan.selectedOccurrenceIds - 1 do
        local priorId = plan.selectedOccurrenceIds[index]
        local parentId = parentsBySide[priorId]
        if parentId ~= nil then
            for sideId, candidateParent in pairs(parentsBySide) do
                if candidateParent ~= parentId then
                    plan.selectedOccurrenceIds[index + 1] = sideId
                    mutated = true
                    break
                end
            end
        end
        if mutated then break end
    end
    lu.assertTrue(mutated)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testSurfaceFixtureCarriesCompleteShipWheelProducts()
    local decoded, errorMessage = protocol.decode(decode("surface-nopq"))
    lu.assertNotNil(decoded, errorMessage)
    local wheelCount, choiceCount = 0, 0
    for _, occurrence in ipairs(decoded.occurrences) do
        for _, wheel in ipairs(occurrence.overview.rewardWheels or {}) do
            wheelCount = wheelCount + 1
            lu.assertEquals(occurrence.biomeKey, "O")
            lu.assertEquals(wheel.offerCount, #wheel.offers)
        end
        for _, transaction in ipairs(occurrence.timeline.transactions) do
            if transaction.kind == "chooseRewardWheel" then choiceCount = choiceCount + 1 end
        end
    end
    lu.assertTrue(wheelCount > 0)
    lu.assertEquals(choiceCount, wheelCount)
end

function TestProtocol.testSurfaceNOPQFixtureCarriesItsPublishedPAndQNavigationFacts()
    local qPlan = decode("surface-nopq")
    local qDecoded, qError = protocol.decode(qPlan)
    lu.assertNotNil(qDecoded, qError)
    lu.assertEquals(qDecoded.extent.biomeKeys, { "N", "O", "P", "Q" })

    local pEncounter, pBoss
    for _, occurrence in ipairs(qDecoded.occurrences) do
        if occurrence.biomeKey == "P" and occurrence.kind == "PEncounter" then
            pEncounter = occurrence
        elseif occurrence.gameName == "P_PreBoss01" and occurrence.doors.kind == "fixed" then
            pBoss = occurrence
        end
    end
    lu.assertNotNil(pEncounter)
    lu.assertEquals(pEncounter.overview.encounterPhases, {
        { slotKey = "Intro", encounterKey = "GeneratedP_PreCombat", kind = "combat" },
        { slotKey = "Combat", encounterKey = "GeneratedP", kind = "combat" },
    })
    lu.assertEquals(pBoss.doors.target.gameName, "P_Boss01")

    local widths = {}
    local qShop, qBoss
    for _, occurrence in ipairs(qDecoded.occurrences) do
        if occurrence.biomeKey == "Q" and occurrence.doors.kind == "batch" then
            widths[#widths + 1] = #occurrence.doors.targets
        elseif occurrence.gameName == "Q_PreBoss01" then
            qShop = occurrence
        elseif occurrence.gameName == "Q_Boss01" then
            qBoss = occurrence
        end
    end
    lu.assertTrue(#widths > 0)
    lu.assertTrue(table.concat(widths, ","):match("1") ~= nil)
    lu.assertTrue(table.concat(widths, ","):match("2") ~= nil)
    lu.assertEquals(qShop.overview.shop.profileKey, "Q_WorldShop")
    lu.assertEquals(qShop.doors.target.gameName, "Q_Boss01")
    lu.assertEquals(qBoss.doors.kind, "terminal")
    for _, occurrence in ipairs(qDecoded.occurrences) do
        lu.assertNotEquals(occurrence.gameName, "Q_PostBoss01")
    end
end

function TestProtocol.testFieldsFixturePublishesBoundedDistinctPlacementFacts()
    local plan = decode("underworld-fgh")
    local selected = {}
    for _, id in ipairs(plan.selectedOccurrenceIds) do selected[id] = true end
    local unpickedCount = 0
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.kind == "FieldsEncounter" and not selected[occurrence.id] then
            lu.assertNil(occurrence.overview.fields)
            unpickedCount = unpickedCount + 1
        end
    end
    lu.assertTrue(unpickedCount > 0)
    local fieldsOccurrence
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.fields ~= nil then
            fieldsOccurrence = occurrence
            break
        end
    end
    lu.assertNotNil(fieldsOccurrence)
    lu.assertTrue(#fieldsOccurrence.overview.fields.cagePoints >= 2)
    lu.assertTrue(#fieldsOccurrence.overview.fields.cagePoints <= 3)
    lu.assertNotNil(protocol.decode(plan))

    plan = decode("underworld-fgh")
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.kind == "FieldsEncounter" and selected[occurrence.id] then
            occurrence.overview.fields = nil
            break
        end
    end
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = decode("underworld-fgh")
    fieldsOccurrence = nil
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.fields ~= nil then
            fieldsOccurrence = occurrence
            break
        end
    end
    table.remove(fieldsOccurrence.overview.fields.cagePoints)
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = decode("underworld-fgh")
    fieldsOccurrence = nil
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.fields ~= nil then
            fieldsOccurrence = occurrence
            break
        end
    end
    fieldsOccurrence.overview.fields.optionalRewards[1].pointId =
        fieldsOccurrence.overview.fields.cagePoints[1].pointId
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testFieldsFixtureRequiresCanonicalOrderedCageSlots()
    local plan = decode("underworld-fgh")
    local fieldsOccurrence
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.fields ~= nil then
            fieldsOccurrence = occurrence
            break
        end
    end
    lu.assertNotNil(fieldsOccurrence)
    local fields = fieldsOccurrence.overview.fields
    fields.cagePoints[1].slotKey, fields.cagePoints[2].slotKey =
        fields.cagePoints[2].slotKey, fields.cagePoints[1].slotKey
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))

    plan = decode("underworld-fgh")
    fieldsOccurrence = nil
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.fields ~= nil then
            fieldsOccurrence = occurrence
            break
        end
    end
    lu.assertNotNil(fieldsOccurrence)
    fieldsOccurrence.overview.fields.cagePoints[1].slotKey = "cage4"
    refreshFingerprint(plan)
    lu.assertNil(protocol.decode(plan))
end

function TestProtocol.testDoorCageRewardsMatchTheirReferencedFieldsTarget()
    local function fieldsTarget(plan, selected)
        local selectedIds = {}
        for _, id in ipairs(plan.selectedOccurrenceIds) do selectedIds[id] = true end
        local fieldsOccurrence
        for _, occurrence in ipairs(plan.occurrences) do
            if occurrence.kind == "FieldsEncounter" and (selectedIds[occurrence.id] == true) == selected then
                fieldsOccurrence = occurrence
                break
            end
        end
        lu.assertNotNil(fieldsOccurrence)
        for _, source in ipairs(plan.occurrences) do
            if source.doors.kind == "batch" then
                for _, target in ipairs(source.doors.targets) do
                    if target.room.id == fieldsOccurrence.id then return target end
                end
            end
        end
        error("fixture lacks a door target for the Fields occurrence")
    end

    for _, selected in ipairs({ true, false }) do
        local missing = decode("underworld-fgh")
        fieldsTarget(missing, selected).cageRewards = nil
        refreshFingerprint(missing)
        lu.assertNil(protocol.decode(missing))

        local short = decode("underworld-fgh")
        local shortTarget = fieldsTarget(short, selected)
        table.remove(shortTarget.cageRewards)
        refreshFingerprint(short)
        lu.assertNil(protocol.decode(short))
    end

    local illegal = decode("underworld-fgh")
    local occurrencesById = {}
    for _, occurrence in ipairs(illegal.occurrences) do occurrencesById[occurrence.id] = occurrence end
    local nonFieldsTarget
    for _, source in ipairs(illegal.occurrences) do
        if source.doors.kind == "batch" then
            for _, target in ipairs(source.doors.targets) do
                if occurrencesById[target.room.id].kind ~= "FieldsEncounter" then
                    nonFieldsTarget = target
                    break
                end
            end
        end
        if nonFieldsTarget ~= nil then break end
    end
    lu.assertNotNil(nonFieldsTarget)
    nonFieldsTarget.cageRewards = {}
    refreshFingerprint(illegal)
    lu.assertNil(protocol.decode(illegal))
end

function TestProtocol.testDestinationContractPresenceIsStrictAndMatchesItsOverview()
    local function firstBatchTarget(plan)
        for _, occurrence in ipairs(plan.occurrences) do
            if occurrence.doors.kind == "batch" and occurrence.doors.targets[1] ~= nil then
                return occurrence.doors.targets[1]
            end
        end
        error("fixture lacks a batch target")
    end

    local missing = decode("fg")
    firstBatchTarget(missing).zagreusContractPresent = nil
    refreshFingerprint(missing)
    lu.assertNil(protocol.decode(missing))

    local nonBoolean = decode("fg")
    firstBatchTarget(nonBoolean).zagreusContractPresent = "true"
    refreshFingerprint(nonBoolean)
    lu.assertNil(protocol.decode(nonBoolean))

    local disagreement = decode("fg")
    firstBatchTarget(disagreement).zagreusContractPresent = true
    refreshFingerprint(disagreement)
    lu.assertNil(protocol.decode(disagreement))
end

function TestProtocol.testOpaqueOwnerReferencesAreLocalAndLaterContactsAreRejected()
    local value = decode("f-opening")
    local room = value.occurrences[1]
    room.timeline.dependencies[1] = { owner = "missing", afterOwner = room.timeline.transactions[1].owner }
    lu.assertNil(protocol.decode(value))
    value = decode("f-opening")
    value.occurrences[1].roomExitConformance = { facts = { { kind = "echoShopDuplicate" } } }
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testNestedSemanticOwnersUseTheOwnerSpecificBound()
    local owner = string.rep("o", 420)
    local value = minimalPlan({ {
        kind = "acquisition",
        owner = owner,
        sourceOwner = owner,
        reward = reward(),
        producerLifecycleKey = "pickup",
        roles = { role() },
        window = window(),
    } })
    local plan, errorMessage = protocol.decode(value)
    lu.assertNotNil(plan, errorMessage)
    lu.assertEquals(plan.occurrences[1].timeline.transactions[1].owner, owner)

    value.occurrences[1].timeline.transactions[1].owner = string.rep("o", 2049)
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testForcedShortageTraitOfferSelectsAnExistingOption()
    local offer = traitOffer()
    offer.options = { { key = "one" } }
    offer.selected = "option1"
    local value = minimalPlan({ {
        kind = "acquisition",
        owner = "acquisition",
        sourceOwner = "source",
        reward = reward(),
        producerLifecycleKey = "pickup",
        roles = { {
            role = "self", disposition = "normal", lifecyclePoint = "pickup",
            kind = "trait", gameName = "AllElementalBoon", traitOffer = offer,
        } },
        window = window(),
    } })
    local plan, errorMessage = protocol.decode(value)
    lu.assertNotNil(plan, errorMessage)

    offer.selected = "option2"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testAllTogetherRequiresFourExplicitDirectGrantOutcomes()
    local offer = traitOffer()
    offer.options[1].allTogetherResult = {
        earth = "ElementalDamageBoon", fire = "ElementalBaseDamageBoon",
        air = "ElementalDamageFloorBoon", water = json.null,
    }
    local value = minimalPlan({ {
        kind = "acquisition", owner = "acquisition", sourceOwner = "source",
        reward = reward(), producerLifecycleKey = "pickup",
        roles = { {
            role = "self", disposition = "normal", lifecyclePoint = "pickup",
            kind = "trait", gameName = "HeraUpgrade", traitOffer = offer,
        } }, window = window(),
    } })
    local plan, errorMessage = protocol.decode(value)
    lu.assertNotNil(plan, errorMessage)
    lu.assertTrue(json.isNull(plan.occurrences[1].timeline.transactions[1].roles[1]
        .traitOffer.options[1].allTogetherResult.water))

    offer.options[1].allTogetherResult.water = nil
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testRecomputedFingerprintCannotHideClosedUnionViolations()
    local value = decode("automatic-boss")
    local transaction = automatic(value)
    transaction.source = "not-valid-on-judgment"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    value = decode("f-opening")
    value.occurrences[1].overview.unknown = true
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    value = decode("f-opening")
    value.occurrences[1].overview.effectNeutralRequiredReward = true
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    value = decode("f-opening")
    value.startingKeepsake.equipResults = { experimentalHammer = { kind = "selected" } }
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    value = decode("f-opening")
    value.occurrences[1].diagnostics.roomEntered.replace.counters.routeEncounterDepth = "one"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    -- A run's first room is entered with native BiomeEncounterDepth unset.
    value = decode("f-opening")
    lu.assertNil(value.occurrences[1].diagnostics.roomEntered.replace.counters.biomeEncounterDepth)
    lu.assertNotNil(protocol.decode(value))
    value = decode("f-opening")
    value.occurrences[1].diagnostics.roomEntered.replace.counters.biomeEncounterDepth = "one"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testEveryTimelineTransactionUnionDecodes()
    local transactions = {
        {
            kind = "acquisition",
            owner = "acquisition",
            sourceOwner = "source",
            reward = reward(),
            producerLifecycleKey = "pickup",
            roles = { role() },
            window = window(),
        },
        {
            kind = "encounterInteraction",
            owner = "trait-offer",
            phaseKey = "phase",
            resolution = { kind = "traitOffer", offer = traitOffer() },
            window = window("encounterEnd"),
        },
        {
            kind = "encounterInteraction",
            owner = "nemesis-free-item",
            phaseKey = "phase",
            resolution = {
                kind = "nemesisRandomEvent",
                outcome = {
                    kind = "freeItem",
                    itemGameName = "EmptyMaxHealthDrop",
                },
            },
            window = window(),
        },
        {
            kind = "encounterInteraction",
            owner = "nemesis-gold",
            phaseKey = "phase",
            resolution = {
                kind = "nemesisRandomEvent",
                outcome = { kind = "goldTrade", response = "accept" },
            },
            window = window(),
        },
        {
            kind = "encounterInteraction",
            owner = "nemesis-damage",
            phaseKey = "phase",
            resolution = {
                kind = "nemesisRandomEvent",
                outcome = { kind = "damageTrade", response = "decline" },
            },
            window = window(),
        },
        {
            kind = "encounterInteraction",
            owner = "nemesis-trait",
            phaseKey = "phase",
            resolution = {
                kind = "nemesisRandomEvent",
                outcome = { kind = "traitTrade", traitKey = "trait", response = "accept" },
            },
            window = window(),
        },
        {
            kind = "encounterInteraction",
            owner = "nemesis-contest",
            phaseKey = "phase",
            resolution = {
                kind = "nemesisRandomEvent",
                outcome = { kind = "damageContest", result = "success" },
            },
            window = window(),
        },
        {
            kind = "automatic",
            owner = "growth",
            effect = "steadyGrowth",
            phaseKey = "phase",
            source = "source",
            target = "target",
            window = window("encounterEnd"),
        },
        {
            kind = "automatic",
            owner = "embryo",
            effect = "transcendentEmbryo",
            phaseKey = "phase",
            source = "source",
            target = "target",
            rarity = "Rare",
            blessingValues = { damageBonus = 0.7 },
            window = window("encounterEnd"),
        },
        {
            kind = "automatic",
            owner = "judgment",
            effect = "judgment",
            phaseKey = "phase",
            arcanaKeys = { "one", "two" },
            rarity = "Rare",
            window = window("bossDefeated"),
        },
        {
            kind = "automatic",
            owner = "figurine",
            effect = "crystalFigurine",
            phaseKey = "phase",
            arcanaKeys = { "three" },
            rarity = "Epic",
            window = window("bossDefeated"),
        },
        {
            kind = "itemEffect", owner = "well", window = window("postOutgoing"),
            itemKey = "LastStandDrop", effect = "lastStand", extended = false,
        },
        {
            kind = "transformation", owner = "twist", window = window("postOutgoing"),
            transformation = { kind = "stygianWellTwist", sourceItemKey = "RandomStoreItem", resultItemKey = "HealDropRange" },
        },
        {
            kind = "travelDealRefill", owner = "refill", window = window("postOutgoing"),
            refill = { carrier = "stygianWell", source = { owner = "well", generationKey = "initial:secondLeft" },
                replacement = { generationKey = "travelDealRefill", offerKey = "item", effect = "neutral" } },
        },
        {
            kind = "travelDealRefill", owner = "shop-refill", window = window("postOutgoing"),
            refill = {
                carrier = "worldShop", source = { owner = "shop-source", offerKey = "Boon" },
                replacement = { slotIndex = 0, groupIndex = 0, optionKey = "ArmorBoost", reward = reward() },
            },
        },
        {
            kind = "travelDealRefill", owner = "shrine-refill", window = window("postOutgoing"),
            refill = {
                carrier = "hermesShrine",
                source = { generationKey = "initial:first", slotIndex = 1 },
                replacement = {
                    generationKey = "travelDealRefill", slotIndex = 1,
                    optionKey = "TalentDrop", rewardType = "TalentDrop", roomDelay = 5,
                },
            },
        },
        {
            kind = "keepsakeChange",
            owner = "rack",
            window = window("postOutgoing"),
            keepsakeKey = "hammer",
            equipResults = {
                experimentalHammer = { kind = "selected", traitKey = "hammerTrait" },
            },
        },
        {
            kind = "keepsakeReplay",
            owner = "echo-replay",
            window = window("beforeCombat"),
            keepsakeKey = "hammer",
            equipResults = {
                experimentalHammer = { kind = "exhausted" },
            },
        },
        {
            kind = "fountainUse",
            owner = "fountain",
            window = window("postOutgoing"),
            interactionKey = "fountain",
            aromaticPhialTarget = "trait",
        },
    }
    local plan, errorMessage = protocol.decode(minimalPlan(transactions))
    lu.assertNotNil(plan, errorMessage)
    lu.assertEquals(#plan.occurrences[1].timeline.transactions, #transactions)
end

function TestProtocol.testFountainUseRequiresItsPublishedInteractionContact()
    local value = minimalPlan({ {
        kind = "fountainUse",
        owner = "fountain",
        window = window("postOutgoing"),
        interactionKey = "fountain",
    } })
    lu.assertNotNil(protocol.decode(value))

    value.occurrences[1].timeline.transactions[1].interactionKey = nil
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    value.occurrences[1].timeline.transactions[1].interactionKey = "other"
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testAnvilResultExistsOnlyOnTheTransformationTransaction()
    local transaction = {
        kind = "transformation",
        owner = "anvil",
        window = window("postOutgoing"),
        transformation = {
            kind = "anvilOfFates",
            removedTraitKey = json.null,
            addedTraitKeys = { "HammerA", "HammerB" },
        },
    }
    lu.assertNotNil(protocol.decode(minimalPlan({ transaction })))

    transaction.transformation = nil
    lu.assertNil(protocol.decode(minimalPlan({ transaction })))

    transaction.transformation = { kind = "stygianWellTwist", sourceItemKey = "A" }
    lu.assertNil(protocol.decode(minimalPlan({ transaction })))
end

function TestProtocol.testKeepsakeReplayIsAClosedBeforeCombatEquipTransaction()
    local value = minimalPlan({ {
        kind = "keepsakeReplay",
        owner = "echo-replay",
        window = window("beforeCombat"),
        keepsakeKey = "hammer",
        equipResults = { experimentalHammer = { kind = "exhausted" } },
    } })
    lu.assertNotNil(protocol.decode(value))

    value.occurrences[1].timeline.transactions[1].equipResults = nil
    refreshFingerprint(value)
    lu.assertNil(protocol.decode(value))

    value = minimalPlan({ {
        kind = "keepsakeReplay",
        owner = "echo-replay",
        window = window("beforeCombat"),
        keepsakeKey = "hammer",
        equipResults = { jeweledPom = { traitKey = "PomTrait" } },
    } })
    lu.assertNil(protocol.decode(value))

    value = minimalPlan({ {
        kind = "keepsakeReplay",
        owner = "echo-replay",
        window = window("beforeCombat"),
        keepsakeKey = "hammer",
        equipResults = {
            experimentalHammer = { kind = "exhausted" },
            transcendentEmbryo = { blessingKey = "Blessing", blessingValues = {} },
        },
    } })
    lu.assertNil(protocol.decode(value))

    value = minimalPlan({ {
        kind = "keepsakeReplay",
        owner = "echo-replay",
        window = window("postOutgoing"),
        keepsakeKey = "hammer",
        equipResults = { experimentalHammer = { kind = "exhausted" } },
    } })
    lu.assertNil(protocol.decode(value))

    value = minimalPlan({ {
        kind = "keepsakeReplay",
        owner = "echo-replay",
        window = window("beforeCombat"),
        keepsakeKey = "hammer",
        equipResults = { experimentalHammer = { kind = "exhausted" } },
        extra = true,
    } })
    lu.assertNil(protocol.decode(value))
end

function TestProtocol.testEncounterPhaseAcceptsOnlyTheOptionalFigLeafDecision()
    local value = minimalPlan({})
    value.occurrences[1].overview.encounterPhases[1] = tagged(
        { slotKey = "phase", encounterKey = "Encounter", kind = "combat", figLeafSkip = false },
        "phaseRow"
    )
    refreshFingerprint(value)
    local plan, errorMessage = protocol.decode(value)
    lu.assertNotNil(plan, errorMessage)
    lu.assertFalse(plan.occurrences[1].overview.encounterPhases[1].figLeafSkip)

    local invalidValue = minimalPlan({})
    invalidValue.occurrences[1].overview.encounterPhases[1] = tagged(
        { slotKey = "phase", encounterKey = "Encounter", kind = "combat", figLeafSkip = "false" },
        "phaseRow"
    )
    refreshFingerprint(invalidValue)
    local invalid, invalidError = protocol.decode(invalidValue)
    lu.assertNil(invalid)
    lu.assertStrContains(invalidError, "encounterPhases[1].figLeafSkip")
end

function TestProtocol.testHubFountainUseDecodesStrictlyWithinItsRequiredVisits()
    local function hubPlan(mutate)
        local plan = decode("surface-n")
        for _, occurrence in ipairs(plan.occurrences) do
            if occurrence.overview.hub ~= nil then
                mutate(occurrence.overview.hub)
                return overview.decode(occurrence.overview, "overview")
            end
        end
    end
    for _, accepted in ipairs({
        function(hub) hub.fountain.precedingVisitCount = 3 end,
        function(hub) hub.fountain.precedingVisitCount = hub.requiredVisitCount end,
        function(hub) hub.fountain.aromaticPhialTarget = "ZeusWeaponBoon" end,
    }) do
        local decoded, errorMessage = hubPlan(accepted)
        lu.assertNotNil(decoded, errorMessage)
    end
    for _, case in ipairs({
        { function(hub) hub.requiredVisitCount = nil end, "missing requiredVisitCount" },
        { function(hub) hub.fountain = nil end, "fountain is required with a final handoff" },
        { function(hub) hub.departures = nil end, "missing departures" },
        { function(hub) table.remove(hub.departures) end, "departures has invalid length" },
        { function(hub) hub.departures[2].precedingVisitCount = 0 end, "precedingVisitCount order" },
        { function(hub) hub.requiredVisitCount = 0 end, "requiredVisitCount" },
        { function(hub) hub.requiredVisitCount = #hub.slots + 1 end, "requiredVisitCount" },
        { function(hub) hub.requiredVisitCount = 2.5 end, "requiredVisitCount" },
        { function(hub) hub.fountain.precedingVisitCount = hub.requiredVisitCount + 1 end,
            "precedingVisitCount" },
        { function(hub) hub.fountain.precedingVisitCount = -1 end, "precedingVisitCount must be an integer" },
        { function(hub) hub.fountain.precedingVisitCount = 1.5 end, "precedingVisitCount must be an integer" },
        { function(hub) hub.fountain.precedingVisitCount = nil end, "missing precedingVisitCount" },
        { function(hub) hub.fountain.extra = true end, "unknown field extra" },
        { function(hub) hub.extra = true end, "unknown field extra" },
        { function(hub) hub.fountain.owner = "" end, "invalid fountain use" },
        { function(hub) hub.fountain.kind = "useFountain" end, "invalid fountain use" },
        { function(hub) hub.fountain.interactionKey = "well" end, "invalid fountain use" },
        { function(hub) hub.fountain.aromaticPhialTarget = "" end, "Aromatic Phial target" },
        { function(hub) hub.departures[1].beforeRoomExit.checkpoint = "roomEntered" end,
            "invalid checkpoint or owner" },
        { function(hub) hub.departures[1].beforeRoomExit.chaos = nil end, "missing chaos" },
        { function(hub) hub.departures[1].beforeRoomExit.forfeit = "spent" end, "forfeit" },
    }) do
        local decoded, errorMessage = hubPlan(case[1])
        lu.assertNil(decoded)
        lu.assertStrContains(errorMessage, case[2])
    end
end

function TestProtocol.testHubGuideRowsNameOnlyTheHubsSlotsAndNoTransaction()
    local function hubPlan(mutate)
        local plan = decode("surface-n")
        for _, occurrence in ipairs(plan.occurrences) do
            if occurrence.overview.hub ~= nil then
                mutate(occurrence.overview.hub)
                return overview.decode(occurrence.overview, "overview")
            end
        end
    end
    local decoded, errorMessage = hubPlan(function(hub)
        hub.guide[#hub.guide + 1] = assert(json.decode('{"key":"reroll","verb":"reroll",'
            .. '"subject":{"kind":"reward","rewardType":"StackUpgrade","name":"Pom"},'
            .. '"qualifiers":{"place":{"kind":"hubSlot","hubSlotKey":"combat05"}}}'))
    end)
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(decoded.hub.guide[2].subject, { kind = "door", hubSlotKey = "combat05", roomNumber = 5 })
    for _, case in ipairs({
        { function(hub) hub.guide = nil end, "missing guide" },
        { function(hub) hub.guide[2].subject.hubSlotKey = "combat99" end, "must name a Hub slot" },
        { function(hub) hub.guide[2].subject.roomNumber = 0 end, "roomNumber" },
        { function(hub) hub.guide[2].subject.miniboss = true end, "not both" },
        { function(hub) hub.guide[2].subject.roomNumber = nil; hub.guide[2].subject.miniboss = false end,
            "miniboss must be true" },
        { function(hub) hub.guide[2].transactionOwner = hub.fountain.owner end, "transactionOwner" },
        { function(hub) hub.guide[2].key = hub.guide[1].key end, "duplicate" },
        { function(hub) hub.guide[1].subject.object = "stygianWell" end, "is not one use acts on" },
    }) do
        local rejected, rejectedError = hubPlan(case[1])
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, case[2])
    end
end

function TestProtocol.testHubDepartureConformanceDecodesOneTraitInventoryFrame()
    local function withDeparture(text)
        local plan = decode("surface-n")
        for _, occurrence in ipairs(plan.occurrences) do
            if occurrence.overview.hub ~= nil then
                local departure = assert(json.decode(text))
                departure.precedingVisitCount = 0
                occurrence.overview.hub.departures[1] = departure
                return overview.decode(occurrence.overview, "overview")
            end
        end
    end
    local rows = '"traits":{"equipped":[{"traitKey":"A","rarity":"Heroic","level":1},{"traitKey":"B"}]}'
    lu.assertNotNil(withDeparture('{"facts":[{"kind":"traitInventory"}],' .. rows .. '}'))
    lu.assertNotNil(protocol.decode(decode("surface-n-phial-intermediate-fountain")))
    for _, case in ipairs({
        { '{"facts":[],' .. rows .. '}', "trait inventory once" },
        { '{"facts":[{"kind":"traitInventory"},{"kind":"traitInventory"}],' .. rows .. '}', "trait inventory once" },
        { '{"facts":[{"kind":"elementCounts"}],' .. rows .. '}', "kind is unsupported" },
        { '{"facts":[{"kind":"traitInventory","extra":1}],' .. rows .. '}', "unknown field extra" },
        { '{"facts":[{"kind":"traitInventory"}]}', "missing traits" },
        { '{"facts":[{"kind":"traitInventory"}],' .. rows .. ',"extra":1}', "unknown field extra" },
        { '{"facts":[{"kind":"traitInventory"}],"traits":{"equipped":[],"slots":[]}}', "unknown field slots" },
        { '{"facts":[{"kind":"traitInventory"}],"traits":{"equipped":[{"traitKey":"A"},{"traitKey":"A"}]}}',
            "duplicate traits" },
        { '{"facts":[{"kind":"traitInventory"}],"traits":{"equipped":[{"traitKey":"A","hammerRank":"RankIII"}]}}',
            "invalid equipped trait" },
    }) do
        local decoded, errorMessage = withDeparture(case[1])
        lu.assertNil(decoded)
        lu.assertStrContains(errorMessage, case[2])
    end
end

function TestProtocol.testPathScreenRolesCarryTheirPlannedNodesStrictly()
    local plan = assert(protocol.decode(decode("surface-selene-hex-path")))
    local planned = {}
    for _, occurrence in ipairs(plan.occurrences) do
        for _, transaction in ipairs(occurrence.timeline.transactions) do
            for _, role in ipairs(transaction.roles or {}) do
                if role.plannedHexNodeKeys then planned[#planned + 1] = role.plannedHexNodeKeys end
            end
        end
    end
    lu.assertEquals(planned, { { "1:2", "1:4", "2:2" }, { "2:4", "3:1", "3:2" } })
    local role = assert(json.decode('{"role":"self","disposition":"normal","lifecyclePoint":"roomRewardPickup",'
        .. '"kind":"consumable","gameName":"TalentDrop","plannedHexNodeKeys":["1:2"]}'))
    lu.assertNotNil(rewards.acquisitionRole(role, "role"))
    role.plannedHexNodeKeys = { 1 }
    lu.assertNil(rewards.acquisitionRole(role, "role"))
    role.plannedHexNodeKeys = "1:2"
    lu.assertNil(rewards.acquisitionRole(role, "role"))
end

function TestProtocol.testExactFrameSectionsDecodeStrictly()
    local function rejects(pattern, mutate)
        local plan = fixtures.decode()
        mutate(plan, plan.occurrences[1].diagnostics.roomEntered.replace)
        local decoded, errorMessage = protocol.decode(plan)
        lu.assertNil(decoded)
        lu.assertStrContains(errorMessage, pattern)
    end
    lu.assertNotNil(protocol.decode(fixtures.decode()))
    rejects("barren", function(_, frame) frame.arcana.barren = false end)
    rejects("invalid node", function(_, frame) frame.hexNodes.nodes = assert(json.decode('{"0:1":"Talent"}')) end)
    rejects("distinct node keys", function(_, frame)
        frame.hexNodes.investedNodes = assert(json.decode('["1:1","1:1"]'))
    end)
    rejects("more than one slotted", function(_, frame)
        frame.keepsakes.held = assert(json.decode(
            '[{"name":"A","rarity":"Epic","slotted":true},{"name":"B","rarity":"Epic","slotted":true}]'))
    end)
    rejects("aspect", function(_, frame) frame.equipment.aspect.rarity = "Epic" end)
    rejects("escalatingKeepsakeValue", function(_, frame)
        frame.keepsakes.held = assert(json.decode('[{"name":"A","rarity":"Epic","escalatingKeepsakeValue":1}]'))
    end)
    rejects("remainingEntryCounts", function(_, frame) frame.rewardStores[1].remainingEntryCounts = nil end)
    rejects("duplicate name", function(_, frame) frame.rewardStores[2].name = frame.rewardStores[1].name end)
end

local function occurrenceOf(plan, id)
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.id == id then return occurrence end
    end
end

-- Decodes a fixture after `edit`, with the fingerprint the decoder computes over the edit.
local function decodeEdited(name, edit)
    local primitives = require("mods.protocol.primitives")
    local plan = decode(name)
    edit(plan)
    local original, computed = primitives.fingerprint, nil
    primitives.fingerprint = function(value)
        computed = original(value)
        return computed
    end
    local ok = pcall(protocol.decode, plan)
    primitives.fingerprint = original
    assert(ok)
    plan = decode(name)
    edit(plan)
    plan.planFingerprint = computed or plan.planFingerprint
    return protocol.decode(plan)
end

local function requiredRewardRoom(plan)
    for _, occurrence in ipairs(plan.occurrences) do
        if occurrence.overview.requiredReward ~= nil then
            for _, row in ipairs(occurrence.roomGuide) do
                if row.subject.kind == "requiredDrop" then return occurrence, row end
            end
        end
    end
end

function TestProtocol.testRequiredRewardDropIsClosedAndMatchesItsGuideRow()
    local plan, errorMessage = protocol.decode(decode("automatic-boss"))
    lu.assertNil(errorMessage)
    local occurrence, row = requiredRewardRoom(plan)
    lu.assertEquals(occurrence.overview.requiredReward,
        { consumableKey = "MixerFBossDrop", resourceKey = "MixerFBoss", amount = 1 })
    lu.assertEquals(row.verb, "collect")
    lu.assertEquals(row.subject,
        { kind = "requiredDrop", dropKey = "MixerFBossDrop", name = "Cinder", icon = "MixerFBoss" })
    for _, edit in ipairs({
        function(drop) drop.amount = 0 end,
        function(drop) drop.amount = 1.5 end,
        function(drop) drop.consumableKey = "" end,
        function(drop) drop.resourceKey = nil end,
        function(drop) drop.extra = true end,
    }) do
        lu.assertNil(decodeEdited("automatic-boss", function(value)
            edit(requiredRewardRoom(value).overview.requiredReward)
        end))
    end
    for _, edit in ipairs({
        function(_, guideRow) guideRow.subject.dropKey = "MixerGBossDrop" end,
        function(_, guideRow) guideRow.subject.name = nil end,
        function(room) room.overview.requiredReward = nil end,
    }) do
        lu.assertNil(decodeEdited("automatic-boss", function(value) edit(requiredRewardRoom(value)) end))
    end
end

-- A door choice carries what the door shows.
function TestProtocol.testDoorChoicesCarryTheRewardsTheyShow()
    local function exitOf(plan)
        for _, row in ipairs(occurrenceOf(plan, "surface-n-opening").roomGuide) do
            if row.key == '["chooseExit"]' then return row end
        end
    end
    local decoded, errorMessage = protocol.decode(decode("surface-n"))
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(exitOf(decoded).qualifiers.rewards,
        { { kind = "reward", rewardType = "Boon", source = "AresUpgrade", name = "Ares", icon = "AresIconSpin0032" } })
    for _, rewards in ipairs({ "[]", '[{"kind":"door","index":1}]' }) do
        local rejected, rejectedError = decodeEdited("surface-n", function(plan)
            exitOf(plan).qualifiers.rewards = assert(json.decode(rewards))
        end)
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, "must name one or more rewards")
    end
end

-- A guide subject names its icon by key in the plan's table, which holds exactly the named icons.
function TestProtocol.testGuideSubjectsNameTheirIconsFromThePlanTable()
    local function exitOf(plan)
        for _, row in ipairs(occurrenceOf(plan, "surface-n-opening").roomGuide) do
            if row.key == '["chooseExit"]' then return row end
        end
    end
    local decoded, errorMessage = protocol.decode(decode("surface-n"))
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(exitOf(decoded).qualifiers.rewards[1].icon, "AresIconSpin0032")
    lu.assertEquals(decoded.guideIcons.AresIconSpin0032,
        { texture = "Items\\Loot\\Boon\\AresIconSpin\\AresIconSpin0032", visibleHeight = 84, visibleWidth = 57,
            padLeft = 36, padRight = 35 })
    for _, case in ipairs({
        { function(plan) exitOf(plan).qualifiers.rewards[1].icon = "Missing" end, "guide icon Missing is not in" },
        { function(plan) exitOf(plan).qualifiers.rewards[1].icon = "Ares Icon" end, "must be an identifier" },
        { function(plan)
            plan.guideIcons.Unused = assert(json.decode('{"texture":"GUI\\\\Unused","visibleHeight":1,"visibleWidth":1,"padLeft":0,"padRight":0}'))
        end, "guideIcons.Unused is named by no guide subject" },
        { function(plan) plan.guideIcons.AresIconSpin0032.texture = "Ares.png" end, "must be a GUI texture path" },
        { function(plan) plan.guideIcons.AresIconSpin0032.visibleHeight = 0 end, "visibleHeight" },
        { function(plan) plan.guideIcons.AresIconSpin0032.visibleWidth = 0 end, "visibleWidth" },
        { function(plan) plan.guideIcons.AresIconSpin0032.visibleWidth = nil end, "visibleWidth" },
        { function(plan) plan.guideIcons.AresIconSpin0032.padLeft = nil end, "padLeft" },
        { function(plan) plan.guideIcons.AresIconSpin0032.padRight = 0.5 end, "padRight must be an integer" },
        { function(plan) plan.guideIcons.AresIconSpin0032.padRight = -93 end, "must have a frame at least 1 pixel wide" },
    }) do
        local rejected, rejectedError = decodeEdited("surface-n", case[1])
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, case[2])
    end
end

-- A door that shows no reward names its preview art; a Chaos gate its own.
function TestProtocol.testDoorSubjectsNameTheirPreviewArt()
    local function exitOf(plan, id)
        for _, row in ipairs(occurrenceOf(plan, id).roomGuide) do
            if row.key == '["chooseExit"]' then return row end
        end
    end
    local decoded, errorMessage = protocol.decode(decode("underworld-fghi"))
    lu.assertNotNil(decoded, errorMessage)
    local intro
    for _, occurrence in ipairs(decoded.occurrences) do
        if occurrence.gameName == "I_Intro" then intro = occurrence.id end
    end
    lu.assertEquals(exitOf(decoded, intro).subject, { kind = "door", index = 1, icon = "ClockworkCountdown5" })
    lu.assertEquals(decoded.guideIcons.ClockworkCountdown5.texture, "Items\\Loot\\PreviewOnly\\ClockworkCountdown5")
    local chaos = assert(protocol.decode(decode("fg-ixion-chaos")))
    lu.assertEquals(exitOf(chaos, "golden-g-intro").subject, { kind = "door", additional = "chaos", icon = "ChaosGate" })
    local rejected, rejectedError = decodeEdited("fg-ixion-chaos", function(plan)
        exitOf(plan, "golden-g-intro").subject.icon = "Chaos Gate"
    end)
    lu.assertNil(rejected)
    lu.assertStrContains(rejectedError, "must be an identifier")
    rejected, rejectedError = decodeEdited("underworld-fghi", function(plan)
        exitOf(plan, intro).subject.icon = nil
    end)
    lu.assertNil(rejected)
    lu.assertStrContains(rejectedError, "shows a reward or preview")
end

-- A door to a miniboss room marks it in every biome; a door the game draws nothing on has no row.
function TestProtocol.testDoorChoiceMarksMinibossAndSkipsBlankDoors()
    local decoded = assert(protocol.decode(decode("fg")))
    local exit
    for _, row in ipairs(occurrenceOf(decoded, "golden-f-b5-e1").roomGuide) do
        if row.key == '["chooseExit"]' then exit = row end
    end
    lu.assertEquals(exit.subject, { kind = "door", index = 1, miniboss = true })
    lu.assertEquals(exit.qualifiers.rewards[1].source, "HeraUpgrade")
    local surface = assert(protocol.decode(decode("surface-nopq")))
    lu.assertEquals(occurrenceOf(surface, "surface-q-intro").roomGuide, {})
end

-- Each rerolled screen is a reroll row joined to its transaction, before the screen's pick.
function TestProtocol.testScreenRerollRowsPrecedeTheirPick()
    local decoded, errorMessage = protocol.decode(decode("underworld-f-screen-rerolls"))
    lu.assertNotNil(decoded, errorMessage)
    local rows = decoded.occurrences[1].roomGuide
    lu.assertEquals({ rows[1].verb, rows[1].qualifiers.roll, rows[2].qualifiers.roll, rows[3].verb },
        { "reroll", 2, 3, "collect" })
    lu.assertEquals(rows[1].transactionOwner, rows[3].transactionOwner)
    lu.assertEquals(rows[1].subject, rows[3].subject)
    for _, case in ipairs({
        { function(guide) table.remove(guide, 2) end, "one reroll row per rerolled screen" },
        { function(guide) guide[2].qualifiers.roll = 4 end, "next screen" },
        { function(guide) guide[2].qualifiers.slot = 1 end, "next screen" },
        { function(guide) guide[2].key = guide[1].key .. "x" end, "one reroll row per rerolled screen" },
        { function(guide) guide[2].subject.icon = "ZeusIconSpin0032" end, "one reroll row per rerolled screen" },
        { function(guide) table.insert(guide, table.remove(guide, 1)) end, "screen reroll" },
    }) do
        local rejected, rejectedError = decodeEdited("underworld-f-screen-rerolls", function(plan)
            case[1](plan.occurrences[1].roomGuide)
        end)
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, case[2])
    end
end

-- A reward variant drawn with its base item's icon carries a short mark.
function TestProtocol.testRewardVariantsCarryAShortMark()
    local function bigBones(plan)
        for _, occurrence in ipairs(plan.occurrences) do
            for _, row in ipairs(occurrence.roomGuide) do
                if row.subject.rewardType == "MetaCurrencyBigDrop" then return row.subject end
            end
        end
    end
    local decoded, errorMessage = protocol.decode(decode("fg"))
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals({ bigBones(decoded).icon, bigBones(decoded).mark }, { "MetaCurrency", "x2" })
    for _, mark in ipairs({ "x 2", "", "x22", 2 }) do
        local rejected, rejectedError = decodeEdited("fg", function(plan) bigBones(plan).mark = mark end)
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, ".mark must be one or two printable characters")
    end
end

-- A goldify row, and only one, names the native pickup the Time Piece destroys.
function TestProtocol.testOnlyGoldifyRowsNameTheirPickup()
    local function collectOf(plan)
        for _, occurrence in ipairs(plan.occurrences) do
            for _, row in ipairs(occurrence.roomGuide) do
                if row.verb == "collect" and row.subject.kind == "reward" then return row end
            end
        end
    end
    local accepted, acceptedError = decodeEdited("fg", function(plan)
        local row = collectOf(plan)
        row.verb, row.qualifiers.pickupName = "goldify", "StackUpgrade"
    end)
    lu.assertNotNil(accepted, acceptedError)
    for _, case in ipairs({
        { function(row) row.verb = "goldify" end, "must name its pickup exactly when it goldifies" },
        { function(row) row.qualifiers.pickupName = "StackUpgrade" end, "must name its pickup exactly when it goldifies" },
        { function(row) row.verb, row.qualifiers.pickupName = "goldify", 7 end, ".pickupName is invalid" },
    }) do
        local rejected, rejectedError = decodeEdited("fg", function(plan) case[1](collectOf(plan)) end)
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, case[2])
    end
end

-- A Keepsake Rack row names its keepsake's icon from the same table, checked like a subject's.
function TestProtocol.testRackRowsNameTheirKeepsakeIconFromThePlanTable()
    local function rackOf(plan)
        for _, occurrence in ipairs(plan.occurrences) do
            for _, row in ipairs(occurrence.roomGuide) do
                if row.qualifiers.keepsake ~= nil then return row end
            end
        end
    end
    local decoded, errorMessage = protocol.decode(decode("surface-trait-fences"))
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(rackOf(decoded).qualifiers.keepsake,
        { keepsakeKey = "BlockDeathKeepsake", name = "Engraved Pin", icon = "Keepsake_32" })
    lu.assertEquals(decoded.guideIcons.Keepsake_32,
        { texture = "GUI\\Screens\\AwardMenu\\Keepsake_32", visibleHeight = 145, visibleWidth = 145,
            padLeft = 3, padRight = 2 })
    for _, case in ipairs({
        { function(plan) rackOf(plan).qualifiers.keepsake.icon = "Missing" end, "guide icon Missing is not in" },
        { function(plan) rackOf(plan).qualifiers.keepsake.icon = "Engraved Pin" end, "must be an identifier" },
        { function(plan) rackOf(plan).qualifiers.keepsake.icon = nil end,
            "guideIcons.Keepsake_32 is named by no guide subject" },
    }) do
        local rejected, rejectedError = decodeEdited("surface-trait-fences", case[1])
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, case[2])
    end
end

-- A main room's side door choice names one of its generated side slots and its place in the room.
function TestProtocol.testSideDoorChoicesNameAGeneratedSideSlotOfTheirRoom()
    local function sideChoice(plan)
        for _, row in ipairs(occurrenceOf(plan, "surface-n-combat05").roomGuide) do
            if row.subject.localSlotKey ~= nil then return row end
        end
    end
    local decoded, errorMessage = protocol.decode(decode("surface-n"))
    lu.assertNotNil(decoded, errorMessage)
    local side = sideChoice(decoded)
    lu.assertEquals({ side.verb, side.subject },
        { "go", { kind = "door", localSlotKey = "sideDoor2", label = "Top Right" } })
    for _, case in ipairs({
        { function(subject) subject.localSlotKey = "sideDoor9" end, "must name a generated side slot" },
        { function(subject) subject.label = nil end, "missing label" },
        { function(subject) subject.label = "Upper Right Door" end, "label must be" },
        { function(subject) subject.label = " Top" end, "label must be" },
        { function(subject) subject.label = "Top  Left" end, "label must be" },
    }) do
        local rejected, rejectedError = decodeEdited("surface-n", function(plan) case[1](sideChoice(plan).subject) end)
        lu.assertNil(rejected)
        lu.assertStrContains(rejectedError, case[2])
    end
end

local REROLL = '{"owner":"r1","target":{"kind":"door","exitKey":"exit1"},'
    .. '"reward":{"rewardType":"GiftDrop","producerLifecycleKey":"RoomReward"}}'

function TestProtocol.testOccurrenceRerollsAndEntryPoolDecodeStrictly()
    local function withRoom(edit)
        return decodeEdited("fg", function(plan) edit(occurrenceOf(plan, "golden-f-b1-e1")) end)
    end
    local decoded, errorMessage = withRoom(function(room)
        room.rerolls = assert(json.decode("[" .. REROLL .. "]"))
        room.rerollPoolAtEntry = -1
        room.roomGuide[#room.roomGuide + 1] = assert(json.decode('{"key":"[\\"reroll\\",\\"r1\\"]",'
            .. '"verb":"reroll","subject":{"kind":"reward","rewardType":"StackUpgrade","name":"Pom"},'
            .. '"qualifiers":{"place":{"kind":"door","index":1},'
            .. '"result":{"kind":"reward","rewardType":"GiftDrop","name":"Nectar"}}}'))
    end)
    lu.assertNotNil(decoded, errorMessage)
    lu.assertEquals(occurrenceOf(decoded, "golden-f-b1-e1").rerolls[1].target.exitKey, "exit1")
    for _, case in ipairs({
        { "rerolls", function(room) room.rerolls = assert(json.decode("[]")) end },
        { "rerollPoolAtEntry", function(room) room.rerollPoolAtEntry = 1.5 end },
        { "rerollPoolAtEntry", function(room) room.rerollPoolAtEntry = "3" end },
        { "unknown field", function(room)
            room.rerolls = assert(json.decode("[" .. REROLL:gsub("^{", '{"extra":true,') .. "]"))
        end },
        { "duplicate", function(room) room.rerolls = assert(json.decode("[" .. REROLL .. "," .. REROLL .. "]")) end },
        { "published target", function(room)
            room.rerolls = assert(json.decode("[" .. REROLL:gsub("exit1", "exit9") .. "]"))
        end },
        { "published target", function(room)
            room.rerolls = assert(json.decode("[" .. REROLL:gsub('"door","exitKey":"exit1"',
                '"cage","exitKey":"exit1","cageIndex":1') .. "]"))
        end },
        { "cageIndex", function(room)
            room.rerolls = assert(json.decode("[" .. REROLL:gsub('"door"', '"cage"') .. "]"))
        end },
        { "unsupported", function(room)
            room.rerolls = assert(json.decode("[" .. REROLL:gsub('"door"', '"hub"') .. "]"))
        end },
        { "missing reward", function(room)
            room.rerolls = assert(json.decode("[" .. REROLL:gsub(',"reward".*$', "}") .. "]"))
        end },
    }) do
        local rejected, reason = withRoom(case[2])
        lu.assertNil(rejected, case[1])
        lu.assertStrContains(reason, case[1])
    end
end

function TestProtocol.testCageRerollNamesACageOfAFieldsDoor()
    local decoded, errorMessage = decodeEdited("underworld-fgh", function(plan)
        occurrenceOf(plan, "golden-h-intro").rerolls = assert(json.decode('[{"owner":"r1","target":'
            .. '{"kind":"cage","exitKey":"exit1","cageIndex":2},'
            .. '"reward":{"rewardType":"MaxHealthDrop","producerLifecycleKey":"RoomReward"}}]'))
    end)
    lu.assertNotNil(decoded, errorMessage)
    lu.assertNil(decodeEdited("underworld-fgh", function(plan)
        occurrenceOf(plan, "golden-h-intro").rerolls = assert(json.decode('[{"owner":"r1","target":'
            .. '{"kind":"cage","exitKey":"exit1","cageIndex":3},'
            .. '"reward":{"rewardType":"MaxHealthDrop","producerLifecycleKey":"RoomReward"}}]'))
    end))
end

function TestProtocol.testARerolledWheelPickAcquiresItsLastReroll()
    local function edited(rewardType)
        return decodeEdited("surface-nopq", function(plan)
            local room = occurrenceOf(plan, "surface-o-combat04")
            local offer = room.overview.rewardWheels[1].offers[1]
            -- The wheel spawned another reward; the pick was rerolled into the acquired one.
            offer.reward.rewardType = "MaxManaDrop"
            room.rerolls = assert(json.decode('[{"owner":"r1","target":{"kind":"wheelOffer","wheelKey":"wheel1",'
                .. '"offerKey":"offer1"},"reward":{"rewardType":"' .. rewardType .. '",'
                .. '"producerLifecycleKey":"RoomReward","resolvedStoreKey":"RunProgress"}}]'))
        end)
    end
    local decoded, errorMessage = edited("MaxHealthDrop")
    lu.assertNotNil(decoded, errorMessage)
    local rejected, reason = edited("GiftDrop")
    lu.assertNil(rejected)
    lu.assertStrContains(reason, "unmatched picked acquisition")
    lu.assertNil(decodeEdited("surface-nopq", function(plan)
        occurrenceOf(plan, "surface-o-combat04").rerolls = assert(json.decode('[{"owner":"r1","target":'
            .. '{"kind":"wheelOffer","wheelKey":"wheel1","offerKey":"offer2"},'
            .. '"reward":{"rewardType":"GiftDrop","producerLifecycleKey":"RoomReward"}}]'))
    end))
end

function TestProtocol.testHubRerollsNameTheirSlot()
    local function withHub(rows)
        return decodeEdited("surface-nopq", function(plan)
            occurrenceOf(plan, "surface-n-prehub").overview.hub.rerolls = assert(json.decode(rows))
        end)
    end
    local row = '{"owner":"h1","slotKey":"combat01","reward":{"rewardType":"GiftDrop",'
        .. '"producerLifecycleKey":"RoomReward","resolvedStoreKey":"HubRewards"}}'
    local decoded, errorMessage = withHub("[" .. row .. "]")
    lu.assertNotNil(decoded, errorMessage)
    lu.assertNil(withHub("[]"))
    lu.assertNil(withHub("[" .. row .. "," .. row .. "]"))
    lu.assertNil(withHub("[" .. row:gsub("combat01", "combat99") .. "]"))
    lu.assertNil(withHub("[" .. row:gsub('"owner":"h1",', "") .. "]"))
end

function TestProtocol.testWellAndPoolRerollsNameTheirRollsAndPinnedSlots()
    local function decoded(text)
        return overview.decode(assert(json.decode('{"encounterPhases":[],"requiredObjects":[],' .. text .. '}')),
            "overview")
    end
    local initial = '"offers":[{"generationKey":"initial:healing","offerKey":"HealDropRange"},'
        .. '{"generationKey":"initial:secondLeft","offerKey":"LastStandShopItem"},'
        .. '{"generationKey":"initial:secondRight","offerKey":"RandomStoreItem"}]'
    lu.assertNotNil(decoded('"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":['
        .. '{"rollKey":"r1","offers":[{"generationKey":"r1:secondRight","offerKey":"LastStandShopItem"}],'
        .. '"boughtSlots":["healing","secondLeft"]},'
        .. '{"rollKey":"r2","offers":[],"boughtSlots":["healing","secondLeft","secondRight"]}]}'))
    lu.assertNotNil(decoded('"stygianWell":{"anchorId":1,' .. initial .. '}'))
    lu.assertNotNil(decoded('"purgingPool":{"anchorId":1,"traits":[{"slotKey":"right","traitKey":"A"}]}'))
    lu.assertNotNil(decoded('"purgingPool":{"anchorId":1,"traits":[],"rerolls":['
        .. '{"rollKey":"r1","traits":[{"slotKey":"middle","traitKey":"A"}]},{"rollKey":"r3","traits":[]}]}'))
    for _, text in ipairs({
        '"stygianWell":{"rerollCount":2,' .. initial .. '}',
        '"stygianWell":{"interacted":true,' .. initial .. '}',
        '"stygianWell":{"rerolls":[{"rollKey":"r1","offers":[]}]}',
        '"purgingPool":{"anchorId":1,"interacted":true,"traits":[]}',
        '"purgingPool":{"anchorId":1,"rerolls":[{"rollKey":"r1","traits":[]}]}',
        '"purgingPool":{"anchorId":1,"traits":[{"slotKey":"left","traitKey":null}]}',
        '"purgingPool":{"anchorId":1,"traits":[{"traitKey":"A"}]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"initial","offers":[]}]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"r1","offers":[],'
            .. '"boughtSlots":["healing","secondLeft","secondRight"]},{"rollKey":"r1","offers":[],'
            .. '"boughtSlots":["healing","secondLeft","secondRight"]}]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"r1","offers":['
            .. '{"generationKey":"r2:healing","offerKey":"HealDropRange"}]}]}',
        -- A reroll's offers and bought slots are exactly the three slots, disjoint.
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"r1","offers":['
            .. '{"generationKey":"r1:healing","offerKey":"HealDropRange"}],"boughtSlots":["secondLeft"]}]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"r1","offers":['
            .. '{"generationKey":"r1:healing","offerKey":"HealDropRange"}],'
            .. '"boughtSlots":["healing","secondLeft","secondRight"]}]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"r1","offers":[],'
            .. '"boughtSlots":["healing","healing","secondRight"]}]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"r1","offers":[],'
            .. '"boughtSlots":["healing","secondLeft","middle"]}]}',
        '"stygianWell":{"anchorId":1,' .. initial .. ',"rerolls":[{"rollKey":"r1","offers":[],"boughtSlots":[]}]}',
        '"stygianWell":{"offers":[{"generationKey":"r1:healing","offerKey":"HealDropRange"}]}',
        '"purgingPool":{"anchorId":1,"rerollCount":1,"traits":[]}',
        '"purgingPool":{"anchorId":1,"traits":[],"rerolls":[{"rollKey":"r1","traits":['
            .. '{"slotKey":"left","traitKey":null}]}]}',
        '"purgingPool":{"anchorId":1,"traits":[],"rerolls":[{"rollKey":"r1","traits":['
            .. '{"slotKey":"left","traitKey":"A"},{"slotKey":"left","traitKey":"B"}]}]}',
    }) do
        lu.assertNil(decoded(text), text)
    end
end

-- Every position and stock slot a valid plan reaches is published; its absence fails decode by name.
function TestProtocol.testRequiredPositionsAndStockRefuseByField()
    local function refused(text, phases, expected)
        local decoded, reason = overview.decode(assert(json.decode('{"encounterPhases":' .. (phases or "[]")
            .. ',"requiredObjects":[],' .. text .. '}')), "overview")
        lu.assertNil(decoded, text)
        lu.assertStrContains(reason, expected)
    end
    refused('"purgingPool":{"traits":[]}', nil, "overview.purgingPool.anchorId is required")
    refused('"challengeSwitch":{"variantKey":"V","encounterKey":"E"}', nil,
        "overview.challengeSwitch.anchorId is required")
    local shrine = minimalShrinePlan()
    shrine.occurrences[1].overview.hermesShrine.anchorId = nil
    refreshFingerprint(shrine)
    local decodedShrine, shrineReason = protocol.decode(shrine)
    lu.assertNil(decodedShrine)
    lu.assertStrContains(shrineReason, "hermesShrine.anchorId is required")

    refused('"stygianWell":{"offers":[]}', nil, "overview.stygianWell is missing anchorId")
    refused('"stygianWell":{"anchorId":1,"offers":[{"generationKey":"initial:healing","offerKey":"HealDropRange"},'
        .. '{"generationKey":"initial:secondLeft","offerKey":"LastStandShopItem"}]}', nil,
        "overview.stygianWell.offers must stock the healing, secondLeft and secondRight slots")
    refused('"stygianWell":{"anchorId":1,"offers":[]}', nil,
        "overview.stygianWell.offers must stock the healing, secondLeft and secondRight slots")

    local optional = '{"slotKey":"optional1","reward":{"rewardType":"MaxManaDropSmall",'
        .. '"producerLifecycleKey":"RoomReward","resolvedStoreKey":"FieldsOptionalRewards"}}'
    refused('"fields":{"cagePoints":[],"optionalRewards":[' .. optional .. ']}', nil,
        "overview.fields.optionalRewards[1] is missing pointId")
    local nemesisPhase = '[{"slotKey":"Nemesis","encounterKey":"NemesisRandomEvent","kind":"Combat"}]'
    refused('"fields":{"cagePoints":[],"optionalRewards":[]}', nemesisPhase,
        "overview.fields.nemesisPointId is required for a planned Nemesis")
    refused('"fields":{"cagePoints":[],"optionalRewards":[],"nemesisPointId":7}', nil,
        "overview.fields.nemesisPointId requires a NemesisRandomEvent phase")
    lu.assertNotNil(overview.decode(assert(json.decode('{"encounterPhases":' .. nemesisPhase
        .. ',"requiredObjects":[],"fields":{"cagePoints":[],"optionalRewards":[],"nemesisPointId":7}}')),
        "overview"))

    local fieldsId
    local decoded, reason = decodeEdited("underworld-fgh", function(plan)
        for _, occurrence in ipairs(plan.occurrences) do
            if occurrence.overview.fields ~= nil then
                fieldsId = occurrence.id
                table.remove(occurrence.overview.fields.cagePoints)
                return
            end
        end
    end)
    lu.assertNotNil(fieldsId)
    lu.assertNil(decoded)
    lu.assertStrContains(reason, "cagePoints must name a point for each active cage")
end

function TestProtocol.testWellAndPoolGuideRowsNameTheirRoll()
    local function withGuide(row)
        return decodeEdited("fg", function(plan)
            local room = occurrenceOf(plan, "golden-f-b1-e1")
            room.roomGuide[#room.roomGuide + 1] = assert(json.decode('{"key":"roll",' .. row .. '}'))
        end)
    end
    local well = '"subject":{"kind":"object","object":"stygianWell","name":"Stygian Well"}'
    local pool = '"subject":{"kind":"object","object":"purgingPool","name":"Pool of Purging"}'
    local item = '"subject":{"kind":"shopItem","itemKey":"HealthRefill","name":"Heal"}'
    local trait = '"subject":{"kind":"trait","traitKey":"A","name":"A"}'
    for _, row in ipairs({
        '"verb":"reroll",' .. well .. ',"qualifiers":{"roll":2}',
        '"verb":"reroll",' .. pool .. ',"qualifiers":{"roll":12}',
        '"verb":"sell",' .. trait .. ',"qualifiers":{"slot":1,"roll":2}',
        '"verb":"buy",' .. item .. ',"qualifiers":{"slot":2,"roll":3}',
    }) do
        local decodedPlan, errorMessage = withGuide(row)
        lu.assertNotNil(decodedPlan, errorMessage)
    end
    for _, row in ipairs({
        '"verb":"reroll",' .. well .. ',"qualifiers":{"roll":1}',
        '"verb":"use",' .. pool .. ',"qualifiers":{}',
        '"verb":"sell",' .. trait .. ',"qualifiers":{"slot":0}',
        '"verb":"buy",' .. item .. ',"qualifiers":{"slot":2,"roll":"r1"}',
    }) do
        lu.assertNil(withGuide(row), row)
    end
end

function TestProtocol.testRerolledScreensAreStrictEarlierScreens()
    local offer = tagged(traitOffer())
    offer.rerolledScreens = assert(json.decode('[{"options":[{"key":"A","baseRarity":"Common","rarity":"Rare","effectiveLevel":2},'
        .. '{"key":"B","replacement":{"slot":"Melee","replacedTraitKey":"Old","oldRarity":"Common",'
        .. '"newTraitKey":"B","requiredRarity":"Rare","levelBonus":1}}],'
        .. '"rejected":"option2"},{"options":[{"key":"C"}]}]'))
    lu.assertNotNil(rewards.traitOffer(offer, "offer"))
    for _, screens in ipairs({
        '[]', '[{"options":[{"key":"A"},{"key":"A"}]}]', '[{"options":[{"key":"A"}],"rejected":"option2"}]',
        '[{"options":[{"key":"A"}],"selected":"option1"}]', '[{"options":[{"key":"A","level":1}]}]',
        '[{"options":[{"key":"A","effectiveLevel":1.5}]}]', '[{"options":[{"key":"A","effectiveLevel":-1}]}]',
        '[{"options":[{"key":"A","baseRarity":"Common"}]}]',
        '[{"options":[{"key":"A","replacement":{"slot":"Melee","replacedTraitKey":"Old","oldRarity":"Common",'
            .. '"newTraitKey":"A"}}]}]',
        '[{"options":[{"key":"A","replacement":{"slot":"Melee","replacedTraitKey":"Old","oldRarity":"Common",'
            .. '"newTraitKey":"A","requiredRarity":"Rare","extra":true}}]}]',
    }) do
        offer.rerolledScreens = assert(json.decode(screens))
        lu.assertNil(rewards.traitOffer(offer, "offer"), screens)
    end
    offer.rerolledScreens, offer.rerollCount = nil, 1
    lu.assertNil(rewards.traitOffer(offer, "offer"))
    local curses = '[{"curseKey":"A","requirementCount":1},{"curseKey":"B","requirementCount":1},'
        .. '{"curseKey":"C","requirementCount":1}]'
    local function chaos(screens)
        return assert(json.decode('{"kind":"chaos","giver":"Chaos","selected":"option1","curseOptions":' .. curses
            .. ',"selectedCurseValues":{},"blessingKey":"Bless","rarity":"Rare","blessingValues":{}'
            .. (screens and (',"rerolledScreens":' .. screens) or '') .. '}'))
    end
    lu.assertNotNil(rewards.traitOffer(chaos('[{"curseOptions":' .. curses .. '}]'), "chaos"))
    lu.assertNil(rewards.traitOffer(chaos('[{"curseOptions":[{"curseKey":"A","requirementCount":1}]}]'), "chaos"))
    lu.assertNil(rewards.traitOffer(chaos('[{"curseOptions":' .. curses .. ',"blessingKey":"Bless"}]'), "chaos"))
    local level = tagged(role())
    level.levelResolution = assert(json.decode('{"offeredTargets":["A","B"],"selectedTarget":"A","levelCount":2,'
        .. '"rerolledScreens":[{"offeredTargets":["C"]}]}'))
    lu.assertNotNil(rewards.acquisitionRole(level, "role"))
    level.levelResolution.rerolledScreens = assert(json.decode('[{"offeredTargets":["C"],"selectedTarget":"C"}]'))
    lu.assertNil(rewards.acquisitionRole(level, "role"))
    level.levelResolution.rerolledScreens = assert(json.decode('[]'))
    lu.assertNil(rewards.acquisitionRole(level, "role"))
    local gold = assert(json.decode('{"kind":"fallbackGold","giver":"Zeus","rerolledScreens":'
        .. '[{"options":[{"key":"A","effectiveLevel":2}],"rejected":"option1"},{"options":[]}]}'))
    lu.assertNotNil(rewards.traitOffer(gold, "gold"))
    for _, screens in ipairs({ '[]', '[{"options":[{"key":"A"},{"key":"A"}]}]', '[{"options":[],"rejected":"option1"}]' }) do
        gold.rerolledScreens = assert(json.decode(screens))
        lu.assertNil(rewards.traitOffer(gold, "gold"), screens)
    end
end
