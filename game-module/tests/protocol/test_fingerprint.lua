local lu = require("luaunit")
local fixtures = require("tests/harness/fixture_loader")
local p = require("mods.protocol.primitives")

TestFingerprint = {}

function TestFingerprint.testSharedCanonicalVectors()
    local file = assert(io.open(fixtures.path("fingerprint-vectors.json"), "rb"))
    local source = file:read("*a"); file:close()
    local vectors = assert(p.json.decode(source))
    for _, vector in ipairs(vectors) do
        local value, err = p.json.decode(vector.json)
        assert(value ~= nil, err)
        lu.assertEquals(p.canonicalFingerprintInput(value), vector.canonical, vector.name)
        lu.assertEquals(p.fingerprint(value), vector.fingerprint, vector.name)
    end
end

function TestFingerprint.testOrderingSpellingAndMutations()
    lu.assertEquals(p.fingerprint(assert(p.json.decode('{"z":1,"a":"a"}'))),
        p.fingerprint(assert(p.json.decode('{"a":"\\u0061","z":1e0}'))))
    lu.assertEquals(p.fingerprint(-0), p.fingerprint(0))
    for _, pair in ipairs({
        { "0.3333333333333333", "0.33333333333333" },
        { "0.6666666666666666", "0.66666666666667" },
        { '"é"', '"e"' }, { "1", '"1"' },
        { "[1,2]", "[2,1]" }, { '{"a":true}', '{"A":true}' },
    }) do
        lu.assertNotEquals(p.fingerprint(assert(p.json.decode(pair[1]))),
            p.fingerprint(assert(p.json.decode(pair[2]))))
    end
end

function TestFingerprint.testRejectsNonFiniteNumbers()
    for _, value in ipairs({ math.huge, -math.huge, 0 / 0 }) do
        lu.assertError(p.fingerprint, value)
    end
end

function TestFingerprint.testRejectsInvalidUtf8Scalars()
    for _, bytes in ipairs({
        { 0xed, 0xa0, 0x80 }, { 0xff }, { 0xc0, 0x80 },
        { 0x80 }, { 0xe0, 0x80, 0x80 }, { 0xf0, 0x80, 0x80, 0x80 },
        { 0xf4, 0x90, 0x80, 0x80 }, { 0xe2, 0x82 }, { 0xc2, 0x41 },
    }) do
        local value = string.char(table.unpack(bytes))
        lu.assertError(p.fingerprint, value)
        lu.assertError(p.fingerprint, { [value] = true })
    end
end

-- Whole-document fingerprints of every execution fixture, recorded from the
-- decoder and fingerprint before their speedups; both must stay byte-identical.
local CORPUS = {
    ["automatic-boss.execution.json"] = "670f4517",
    ["dream-mixed-prefix.execution.json"] = "bb78e464",
    ["dream-o-skipped-ship.execution.json"] = "63c7b8fa",
    ["dream-shrine-pending.execution.json"] = "72108857",
    ["dream-start-n-opening.execution.json"] = "d57dd360",
    ["f-opening.execution.json"] = "7c701d49",
    ["fg-anomaly-roster.execution.json"] = "6fc4bc9e",
    ["fg-ixion-chaos.execution.json"] = "5c985000",
    ["fg-npc-shopping-protection.execution.json"] = "5cac1869",
    ["fg.execution.json"] = "69e00958",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "be413e22",
    ["run-modifiers.execution.json"] = "60ea2b3d",
    ["surface-generated-precombat.execution.json"] = "76af4983",
    ["surface-n-partial-hub.execution.json"] = "bfe43369",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "77ac186c",
    ["surface-n.execution.json"] = "92f84cc2",
    ["surface-nopq.execution.json"] = "4a55d0ef",
    ["surface-p-elite-switch.execution.json"] = "3d5788eb",
    ["surface-q-shop-correlation.execution.json"] = "2c0b6f96",
    ["surface-scheduled-lifecycle.execution.json"] = "e54eb2bb",
    ["surface-selene-hex-path.execution.json"] = "3f644ff5",
    ["surface-shrine-deliveries.execution.json"] = "8c361aa7",
    ["surface-shrine-rushed-unranked.execution.json"] = "a913bebb",
    ["surface-start-q-opening.execution.json"] = "089eb44b",
    ["surface-trait-fences.execution.json"] = "fed18a42",
    ["surface-travel-deal-refill-anvil.execution.json"] = "dc64e426",
    ["underworld-arachne-cocoons.execution.json"] = "a5d4e2bd",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "3e15b5ad",
    ["underworld-f-cut-end.execution.json"] = "342ab91b",
    ["underworld-f-cut-end-rerolls.execution.json"] = "06d21301",
    ["underworld-f-switches-failed-left.execution.json"] = "c0fa6226",
    ["underworld-f-switches.execution.json"] = "a84e63b5",
    ["underworld-g-locked-doors.execution.json"] = "9cfc94be",
    ["underworld-fgh.execution.json"] = "23d71005",
    ["underworld-fghi-empty-shop-group.execution.json"] = "0a7d86a1",
    ["underworld-fghi.execution.json"] = "e3e6cee8",
    ["underworld-generated-composition.execution.json"] = "c3d158cc",
    ["underworld-start-g-rivals-boss.execution.json"] = "0f4c1630",
    ["underworld-start-i-preboss.execution.json"] = "2c840f35",
}

function TestFingerprint.testEveryExecutionFixtureKeepsItsFingerprint()
    local count = 0
    for name, expected in pairs(CORPUS) do
        local file = assert(io.open(fixtures.path(name), "rb"))
        local source = file:read("*a"); file:close()
        lu.assertEquals(p.fingerprint(assert(p.json.decode(source))), expected, name)
        count = count + 1
    end
    lu.assertEquals(count, 40)
end

function TestFingerprint.testAsciiAndMultibyteStringsHashTheirBytes()
    lu.assertEquals(p.canonicalFingerprintInput(assert(p.json.decode('"A\\u0000~"'))), "s41007e;")
    lu.assertEquals(p.canonicalFingerprintInput("Melino\195\171"), "s4d656c696e6fc3ab;")
end

return TestFingerprint
