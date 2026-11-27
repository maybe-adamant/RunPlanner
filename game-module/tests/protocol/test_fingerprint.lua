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
    ["automatic-boss.execution.json"] = "f6e751a3",
    ["dream-mixed-prefix.execution.json"] = "b65f7e9e",
    ["dream-o-skipped-ship.execution.json"] = "8ab628c7",
    ["dream-shrine-pending.execution.json"] = "f7a5c03e",
    ["dream-start-n-opening.execution.json"] = "b9a67375",
    ["f-opening.execution.json"] = "aecb6a1c",
    ["fg-anomaly-roster.execution.json"] = "56d7a913",
    ["fg-ixion-chaos.execution.json"] = "9b440a68",
    ["fg-npc-shopping-protection.execution.json"] = "25280ed1",
    ["fg.execution.json"] = "c2f94140",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "9ace8991",
    ["run-modifiers.execution.json"] = "4555f1b7",
    ["surface-generated-precombat.execution.json"] = "e315e339",
    ["surface-n-partial-hub.execution.json"] = "33a6236a",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "674a0824",
    ["surface-n.execution.json"] = "a314fc9a",
    ["surface-nopq.execution.json"] = "d89ce8c7",
    ["surface-p-elite-switch.execution.json"] = "2a48f359",
    ["surface-q-shop-correlation.execution.json"] = "42dc79ba",
    ["surface-scheduled-lifecycle.execution.json"] = "57d09078",
    ["surface-selene-hex-path.execution.json"] = "2d94c452",
    ["surface-shrine-deliveries.execution.json"] = "a9b75fa0",
    ["surface-shrine-rushed-unranked.execution.json"] = "5ea6f5a0",
    ["surface-start-q-opening.execution.json"] = "e4226941",
    ["surface-trait-fences.execution.json"] = "8e632a89",
    ["surface-travel-deal-refill-anvil.execution.json"] = "73bdc324",
    ["underworld-arachne-cocoons.execution.json"] = "6072fc86",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "155921a2",
    ["underworld-f-cut-end.execution.json"] = "c07dec00",
    ["underworld-f-cut-end-rerolls.execution.json"] = "136c99da",
    ["underworld-f-switches-failed-left.execution.json"] = "7fe0b04a",
    ["underworld-f-switches.execution.json"] = "36e6d570",
    ["underworld-g-locked-doors.execution.json"] = "9f6cb40e",
    ["underworld-fgh.execution.json"] = "43201a9a",
    ["underworld-fghi-empty-shop-group.execution.json"] = "1a93dbcc",
    ["underworld-fghi.execution.json"] = "5ae171f7",
    ["underworld-generated-composition.execution.json"] = "cd0069d5",
    ["underworld-start-g-rivals-boss.execution.json"] = "d8479269",
    ["underworld-start-i-preboss.execution.json"] = "c3c11cd0",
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
