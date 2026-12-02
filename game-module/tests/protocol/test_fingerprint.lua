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
    ["automatic-boss.execution.json"] = "9c4cf681",
    ["dream-mixed-prefix.execution.json"] = "e48bac44",
    ["dream-o-skipped-ship.execution.json"] = "ad4644f2",
    ["dream-shrine-pending.execution.json"] = "e79a45a4",
    ["dream-start-n-opening.execution.json"] = "2359702b",
    ["f-opening.execution.json"] = "130d2ca8",
    ["fg-anomaly-roster.execution.json"] = "656cb810",
    ["fg-ixion-chaos.execution.json"] = "f66b3bcc",
    ["fg-npc-shopping-protection.execution.json"] = "8efb54b0",
    ["fg.execution.json"] = "9c14a735",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "7abe7777",
    ["run-modifiers.execution.json"] = "bbc440d7",
    ["surface-generated-precombat.execution.json"] = "d9c3a223",
    ["surface-n-partial-hub.execution.json"] = "258a6f03",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "811beb59",
    ["surface-n.execution.json"] = "82494c80",
    ["surface-nopq.execution.json"] = "ee0e67b2",
    ["surface-o-sea-star-copy-artificer.execution.json"] = "6607d119",
    ["surface-o-shrine-delivery-artificer.execution.json"] = "3cfe45e2",
    ["surface-p-elite-switch.execution.json"] = "7784c89a",
    ["surface-q-shop-correlation.execution.json"] = "5203577e",
    ["surface-scheduled-lifecycle.execution.json"] = "44a1eb75",
    ["surface-selene-hex-path.execution.json"] = "57a16cc3",
    ["surface-shrine-deliveries.execution.json"] = "1796a20b",
    ["surface-shrine-none.execution.json"] = "9a924ebb",
    ["surface-shrine-rushed-unranked.execution.json"] = "6ba70f49",
    ["surface-start-q-opening.execution.json"] = "e9ea4dd8",
    ["surface-trait-fences.execution.json"] = "f17e064b",
    ["surface-travel-deal-refill-anvil.execution.json"] = "30cec15f",
    ["underworld-arachne-cocoons.execution.json"] = "698cec34",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "63ca2ae4",
    ["underworld-f-cut-end.execution.json"] = "cb5b4d1d",
    ["underworld-f-cut-end-rerolls.execution.json"] = "4974aad9",
    ["underworld-f-switches-failed-left.execution.json"] = "39e51c3c",
    ["underworld-f-switches.execution.json"] = "ccebfa17",
    ["underworld-g-locked-doors.execution.json"] = "95f753f0",
    ["underworld-fgh.execution.json"] = "be1aab6e",
    ["underworld-fghi-empty-shop-group.execution.json"] = "b7ed9b33",
    ["underworld-fghi.execution.json"] = "3d4011f3",
    ["underworld-generated-composition.execution.json"] = "05676687",
    ["underworld-start-g-rivals-boss.execution.json"] = "c074a362",
    ["underworld-start-i-preboss.execution.json"] = "52304737",
    ["underworld-f-screen-rerolls.execution.json"] = "d581f6e2",
}

function TestFingerprint.testEveryExecutionFixtureKeepsItsFingerprint()
    local count = 0
    for name, expected in pairs(CORPUS) do
        local file = assert(io.open(fixtures.path(name), "rb"))
        local source = file:read("*a"); file:close()
        lu.assertEquals(p.fingerprint(assert(p.json.decode(source))), expected, name)
        count = count + 1
    end
    lu.assertEquals(count, 44)
end

function TestFingerprint.testAsciiAndMultibyteStringsHashTheirBytes()
    lu.assertEquals(p.canonicalFingerprintInput(assert(p.json.decode('"A\\u0000~"'))), "s41007e;")
    lu.assertEquals(p.canonicalFingerprintInput("Melino\195\171"), "s4d656c696e6fc3ab;")
end

return TestFingerprint
