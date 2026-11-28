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
    ["automatic-boss.execution.json"] = "d89c06ee",
    ["dream-mixed-prefix.execution.json"] = "010281a0",
    ["dream-o-skipped-ship.execution.json"] = "6981b871",
    ["dream-shrine-pending.execution.json"] = "68d6af1a",
    ["dream-start-n-opening.execution.json"] = "90da7563",
    ["f-opening.execution.json"] = "531565e7",
    ["fg-anomaly-roster.execution.json"] = "79a6c2d5",
    ["fg-ixion-chaos.execution.json"] = "88416793",
    ["fg-npc-shopping-protection.execution.json"] = "86e736a7",
    ["fg.execution.json"] = "a3158f62",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "2cd0a380",
    ["run-modifiers.execution.json"] = "951ac6f7",
    ["surface-generated-precombat.execution.json"] = "337da265",
    ["surface-n-partial-hub.execution.json"] = "5ba1faa7",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "85f14de5",
    ["surface-n.execution.json"] = "66dcba29",
    ["surface-nopq.execution.json"] = "d6411336",
    ["surface-p-elite-switch.execution.json"] = "ae767af6",
    ["surface-q-shop-correlation.execution.json"] = "244960b6",
    ["surface-scheduled-lifecycle.execution.json"] = "88f72223",
    ["surface-selene-hex-path.execution.json"] = "3d48a63a",
    ["surface-shrine-deliveries.execution.json"] = "f8878898",
    ["surface-shrine-rushed-unranked.execution.json"] = "f3ef6d35",
    ["surface-start-q-opening.execution.json"] = "f3349150",
    ["surface-trait-fences.execution.json"] = "49bd7d5f",
    ["surface-travel-deal-refill-anvil.execution.json"] = "af1fb41b",
    ["underworld-arachne-cocoons.execution.json"] = "3e1dc16f",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "50e57eb0",
    ["underworld-f-cut-end.execution.json"] = "c3dfa6df",
    ["underworld-f-cut-end-rerolls.execution.json"] = "2a86f285",
    ["underworld-f-switches-failed-left.execution.json"] = "d0163b19",
    ["underworld-f-switches.execution.json"] = "41514b41",
    ["underworld-g-locked-doors.execution.json"] = "73a5d609",
    ["underworld-fgh.execution.json"] = "7cff6251",
    ["underworld-fghi-empty-shop-group.execution.json"] = "9fd128a4",
    ["underworld-fghi.execution.json"] = "bd74e09b",
    ["underworld-generated-composition.execution.json"] = "b3dd2e92",
    ["underworld-start-g-rivals-boss.execution.json"] = "756e4149",
    ["underworld-start-i-preboss.execution.json"] = "4c8a79a0",
    ["underworld-f-screen-rerolls.execution.json"] = "00630209",
}

function TestFingerprint.testEveryExecutionFixtureKeepsItsFingerprint()
    local count = 0
    for name, expected in pairs(CORPUS) do
        local file = assert(io.open(fixtures.path(name), "rb"))
        local source = file:read("*a"); file:close()
        lu.assertEquals(p.fingerprint(assert(p.json.decode(source))), expected, name)
        count = count + 1
    end
    lu.assertEquals(count, 41)
end

function TestFingerprint.testAsciiAndMultibyteStringsHashTheirBytes()
    lu.assertEquals(p.canonicalFingerprintInput(assert(p.json.decode('"A\\u0000~"'))), "s41007e;")
    lu.assertEquals(p.canonicalFingerprintInput("Melino\195\171"), "s4d656c696e6fc3ab;")
end

return TestFingerprint
