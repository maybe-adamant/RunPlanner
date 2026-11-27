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
    ["automatic-boss.execution.json"] = "7eb0fd69",
    ["dream-mixed-prefix.execution.json"] = "cc1156af",
    ["dream-o-skipped-ship.execution.json"] = "17f408e8",
    ["dream-shrine-pending.execution.json"] = "51de7cfa",
    ["dream-start-n-opening.execution.json"] = "148d7bea",
    ["f-opening.execution.json"] = "bd4e6b4f",
    ["fg-anomaly-roster.execution.json"] = "70faa037",
    ["fg-ixion-chaos.execution.json"] = "e3db4819",
    ["fg-npc-shopping-protection.execution.json"] = "b282c374",
    ["fg.execution.json"] = "77f5ece5",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "87288c55",
    ["run-modifiers.execution.json"] = "1d13d290",
    ["surface-generated-precombat.execution.json"] = "4b475f30",
    ["surface-n-partial-hub.execution.json"] = "30e297c9",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "409300ba",
    ["surface-n.execution.json"] = "4b7b353f",
    ["surface-nopq.execution.json"] = "bc2f616d",
    ["surface-p-elite-switch.execution.json"] = "cf3efc36",
    ["surface-q-shop-correlation.execution.json"] = "d07a608a",
    ["surface-scheduled-lifecycle.execution.json"] = "08e5be0d",
    ["surface-selene-hex-path.execution.json"] = "90605200",
    ["surface-shrine-deliveries.execution.json"] = "b0cfbce7",
    ["surface-shrine-rushed-unranked.execution.json"] = "aff5f201",
    ["surface-start-q-opening.execution.json"] = "caa677b7",
    ["surface-trait-fences.execution.json"] = "04caf027",
    ["surface-travel-deal-refill-anvil.execution.json"] = "68768e13",
    ["underworld-arachne-cocoons.execution.json"] = "b15dc2f9",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "a145de7c",
    ["underworld-f-cut-end.execution.json"] = "9acdb002",
    ["underworld-f-cut-end-rerolls.execution.json"] = "427c5045",
    ["underworld-f-switches-failed-left.execution.json"] = "38fab94e",
    ["underworld-f-switches.execution.json"] = "8ac4e616",
    ["underworld-g-locked-doors.execution.json"] = "1893e911",
    ["underworld-fgh.execution.json"] = "ce421bf7",
    ["underworld-fghi-empty-shop-group.execution.json"] = "9e3670fb",
    ["underworld-fghi.execution.json"] = "a2f3f93e",
    ["underworld-generated-composition.execution.json"] = "28b3d6c8",
    ["underworld-start-g-rivals-boss.execution.json"] = "2ba2881d",
    ["underworld-start-i-preboss.execution.json"] = "55cc8c6c",
    ["underworld-f-screen-rerolls.execution.json"] = "f5a4ef7a",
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
