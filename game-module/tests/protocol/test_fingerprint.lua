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
    ["automatic-boss.execution.json"] = "00c11e6c",
    ["dream-mixed-prefix.execution.json"] = "e9f7b472",
    ["dream-o-skipped-ship.execution.json"] = "4a1c3d3a",
    ["dream-shrine-pending.execution.json"] = "f0dd84ae",
    ["dream-start-n-opening.execution.json"] = "c86a8522",
    ["f-opening.execution.json"] = "a1a7bbf6",
    ["fg-anomaly-roster.execution.json"] = "80cf2c90",
    ["fg-ixion-chaos.execution.json"] = "4f398fee",
    ["fg-npc-shopping-protection.execution.json"] = "529a90ed",
    ["fg.execution.json"] = "77fb7da3",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "859846d0",
    ["run-modifiers.execution.json"] = "6b4d3d3e",
    ["surface-generated-precombat.execution.json"] = "973aec5f",
    ["surface-n-partial-hub.execution.json"] = "a6a00afd",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "ae3bb7ce",
    ["surface-n.execution.json"] = "c262b601",
    ["surface-nopq.execution.json"] = "ec0d6c46",
    ["surface-o-sea-star-copy-artificer.execution.json"] = "640dae29",
    ["surface-o-shrine-delivery-artificer.execution.json"] = "20d50c18",
    ["surface-p-elite-switch.execution.json"] = "594763f6",
    ["surface-q-shop-correlation.execution.json"] = "5099fd7a",
    ["surface-scheduled-lifecycle.execution.json"] = "9da4175e",
    ["surface-selene-hex-path.execution.json"] = "7833ecfc",
    ["surface-shrine-deliveries.execution.json"] = "11670a79",
    ["surface-shrine-none.execution.json"] = "b2b19f12",
    ["surface-shrine-rushed-unranked.execution.json"] = "509ea477",
    ["surface-start-q-opening.execution.json"] = "1e4a3ac6",
    ["surface-trait-fences.execution.json"] = "a01eaea5",
    ["surface-travel-deal-refill-anvil.execution.json"] = "10efdd7a",
    ["underworld-arachne-cocoons.execution.json"] = "332a7dda",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "81364dd0",
    ["underworld-f-cut-end.execution.json"] = "bb1bf188",
    ["underworld-f-cut-end-rerolls.execution.json"] = "f6665ab8",
    ["underworld-f-switches-failed-left.execution.json"] = "d0954c98",
    ["underworld-f-switches.execution.json"] = "7590ed3c",
    ["underworld-g-locked-doors.execution.json"] = "8a82d4d6",
    ["underworld-fgh.execution.json"] = "434a0859",
    ["underworld-fghi-empty-shop-group.execution.json"] = "c0d89ad9",
    ["underworld-fghi.execution.json"] = "4da1242a",
    ["underworld-generated-composition.execution.json"] = "bcbdbb8e",
    ["underworld-start-g-rivals-boss.execution.json"] = "000839a6",
    ["underworld-start-i-preboss.execution.json"] = "a9981659",
    ["underworld-f-screen-rerolls.execution.json"] = "5ef35e6a",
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
