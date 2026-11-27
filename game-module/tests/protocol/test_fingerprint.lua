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
    ["automatic-boss.execution.json"] = "bc2be93a",
    ["dream-mixed-prefix.execution.json"] = "f62f63e4",
    ["dream-o-skipped-ship.execution.json"] = "e0fd3358",
    ["dream-shrine-pending.execution.json"] = "a1c958f8",
    ["dream-start-n-opening.execution.json"] = "692bd84a",
    ["f-opening.execution.json"] = "e5af58fc",
    ["fg-anomaly-roster.execution.json"] = "74718b57",
    ["fg-ixion-chaos.execution.json"] = "fd713b8f",
    ["fg-npc-shopping-protection.execution.json"] = "568252f7",
    ["fg.execution.json"] = "246fe195",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "78e18340",
    ["run-modifiers.execution.json"] = "789d5ab3",
    ["surface-generated-precombat.execution.json"] = "f0e115ad",
    ["surface-n-partial-hub.execution.json"] = "d70f9b69",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "8abb55af",
    ["surface-n.execution.json"] = "e05969eb",
    ["surface-nopq.execution.json"] = "bd169425",
    ["surface-p-elite-switch.execution.json"] = "4a57a1da",
    ["surface-q-shop-correlation.execution.json"] = "59abf8fa",
    ["surface-scheduled-lifecycle.execution.json"] = "35573322",
    ["surface-selene-hex-path.execution.json"] = "8f0db004",
    ["surface-shrine-deliveries.execution.json"] = "11b73f89",
    ["surface-shrine-rushed-unranked.execution.json"] = "1ed679d4",
    ["surface-start-q-opening.execution.json"] = "557a88c6",
    ["surface-trait-fences.execution.json"] = "1feaabf2",
    ["surface-travel-deal-refill-anvil.execution.json"] = "22a1a5ed",
    ["underworld-arachne-cocoons.execution.json"] = "8c27ffb9",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "e4e4424f",
    ["underworld-f-cut-end.execution.json"] = "f0d7e1b1",
    ["underworld-f-cut-end-rerolls.execution.json"] = "6e8eeb7f",
    ["underworld-f-switches-failed-left.execution.json"] = "10a0fafb",
    ["underworld-f-switches.execution.json"] = "16dfcc35",
    ["underworld-g-locked-doors.execution.json"] = "945716cb",
    ["underworld-fgh.execution.json"] = "8d01be24",
    ["underworld-fghi-empty-shop-group.execution.json"] = "37600f7e",
    ["underworld-fghi.execution.json"] = "413787f4",
    ["underworld-generated-composition.execution.json"] = "4bc8cf30",
    ["underworld-start-g-rivals-boss.execution.json"] = "cc28d3e6",
    ["underworld-start-i-preboss.execution.json"] = "ce15d152",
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
