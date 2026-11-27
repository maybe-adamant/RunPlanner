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
    ["automatic-boss.execution.json"] = "40c23099",
    ["dream-mixed-prefix.execution.json"] = "9a843701",
    ["dream-o-skipped-ship.execution.json"] = "8edfea03",
    ["dream-shrine-pending.execution.json"] = "621f6250",
    ["dream-start-n-opening.execution.json"] = "5fcaff60",
    ["f-opening.execution.json"] = "44fc6b70",
    ["fg-anomaly-roster.execution.json"] = "401987a1",
    ["fg-ixion-chaos.execution.json"] = "21e1aef0",
    ["fg-npc-shopping-protection.execution.json"] = "42142cd6",
    ["fg.execution.json"] = "3d13e467",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "8d18b507",
    ["run-modifiers.execution.json"] = "6423495f",
    ["surface-generated-precombat.execution.json"] = "313415c4",
    ["surface-n-partial-hub.execution.json"] = "faa4e00f",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "60cad809",
    ["surface-n.execution.json"] = "579c0e38",
    ["surface-nopq.execution.json"] = "3f3e11b8",
    ["surface-p-elite-switch.execution.json"] = "2ee18998",
    ["surface-q-shop-correlation.execution.json"] = "a6207b68",
    ["surface-scheduled-lifecycle.execution.json"] = "92edc6ea",
    ["surface-selene-hex-path.execution.json"] = "c73328c1",
    ["surface-shrine-deliveries.execution.json"] = "cb3875a2",
    ["surface-shrine-rushed-unranked.execution.json"] = "288d074d",
    ["surface-start-q-opening.execution.json"] = "2ae89d03",
    ["surface-trait-fences.execution.json"] = "f860e855",
    ["surface-travel-deal-refill-anvil.execution.json"] = "77099614",
    ["underworld-arachne-cocoons.execution.json"] = "0956ed3d",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "7edbc0e7",
    ["underworld-f-cut-end.execution.json"] = "3f59c782",
    ["underworld-f-cut-end-rerolls.execution.json"] = "dfeefaa8",
    ["underworld-f-switches-failed-left.execution.json"] = "d5bb3d8b",
    ["underworld-f-switches.execution.json"] = "ae7c01ce",
    ["underworld-g-locked-doors.execution.json"] = "67bf8f10",
    ["underworld-fgh.execution.json"] = "8ef8e1e4",
    ["underworld-fghi-empty-shop-group.execution.json"] = "1212a362",
    ["underworld-fghi.execution.json"] = "0471ce23",
    ["underworld-generated-composition.execution.json"] = "7c304380",
    ["underworld-start-g-rivals-boss.execution.json"] = "23cbf85f",
    ["underworld-start-i-preboss.execution.json"] = "b7bf7c12",
    ["underworld-f-screen-rerolls.execution.json"] = "0b58b496",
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
