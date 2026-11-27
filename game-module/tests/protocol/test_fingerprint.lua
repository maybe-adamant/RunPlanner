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
    ["automatic-boss.execution.json"] = "ddaa8977",
    ["dream-mixed-prefix.execution.json"] = "12c6d158",
    ["dream-o-skipped-ship.execution.json"] = "8ab628c7",
    ["dream-shrine-pending.execution.json"] = "65504592",
    ["dream-start-n-opening.execution.json"] = "1e6ded59",
    ["f-opening.execution.json"] = "aecb6a1c",
    ["fg-anomaly-roster.execution.json"] = "8b48f502",
    ["fg-ixion-chaos.execution.json"] = "49cd92c0",
    ["fg-npc-shopping-protection.execution.json"] = "98ce4d6b",
    ["fg.execution.json"] = "e47f58e6",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "9ace8991",
    ["run-modifiers.execution.json"] = "4555f1b7",
    ["surface-generated-precombat.execution.json"] = "a8a5c375",
    ["surface-n-partial-hub.execution.json"] = "7dca0611",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "3b538534",
    ["surface-n.execution.json"] = "d74b5bc5",
    ["surface-nopq.execution.json"] = "7f34a9ee",
    ["surface-p-elite-switch.execution.json"] = "f11c5fb5",
    ["surface-q-shop-correlation.execution.json"] = "ef8a7b11",
    ["surface-scheduled-lifecycle.execution.json"] = "94865a1f",
    ["surface-selene-hex-path.execution.json"] = "25111463",
    ["surface-shrine-deliveries.execution.json"] = "3d12e8f6",
    ["surface-shrine-rushed-unranked.execution.json"] = "cdc61404",
    ["surface-start-q-opening.execution.json"] = "b054729b",
    ["surface-trait-fences.execution.json"] = "c2f41237",
    ["surface-travel-deal-refill-anvil.execution.json"] = "1b785709",
    ["underworld-arachne-cocoons.execution.json"] = "a812a6b5",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "99fdbea9",
    ["underworld-f-cut-end.execution.json"] = "c07dec00",
    ["underworld-f-cut-end-rerolls.execution.json"] = "136c99da",
    ["underworld-f-switches-failed-left.execution.json"] = "7fe0b04a",
    ["underworld-f-switches.execution.json"] = "36e6d570",
    ["underworld-g-locked-doors.execution.json"] = "6423cbf1",
    ["underworld-fgh.execution.json"] = "78c038c0",
    ["underworld-fghi-empty-shop-group.execution.json"] = "db32f9b7",
    ["underworld-fghi.execution.json"] = "9557c34a",
    ["underworld-generated-composition.execution.json"] = "2074cf6b",
    ["underworld-start-g-rivals-boss.execution.json"] = "c5031b10",
    ["underworld-start-i-preboss.execution.json"] = "2a5fe07e",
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
