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
    ["automatic-boss.execution.json"] = "85097677",
    ["dream-mixed-prefix.execution.json"] = "828dc7f9",
    ["dream-o-skipped-ship.execution.json"] = "934e820b",
    ["dream-shrine-pending.execution.json"] = "f423b0c7",
    ["dream-start-n-opening.execution.json"] = "d9cf89e0",
    ["f-opening.execution.json"] = "cd4e185d",
    ["fg-anomaly-roster.execution.json"] = "90894b99",
    ["fg-ixion-chaos.execution.json"] = "08ec10b8",
    ["fg-npc-shopping-protection.execution.json"] = "4b0c9d3c",
    ["fg.execution.json"] = "056a6db3",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "efe254f7",
    ["run-modifiers.execution.json"] = "b316495b",
    ["surface-generated-precombat.execution.json"] = "88af7f69",
    ["surface-n-partial-hub.execution.json"] = "faa4e00f",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "60cad809",
    ["surface-n.execution.json"] = "579c0e38",
    ["surface-nopq.execution.json"] = "6100818f",
    ["surface-p-elite-switch.execution.json"] = "a692b1ba",
    ["surface-q-shop-correlation.execution.json"] = "bee2fe22",
    ["surface-scheduled-lifecycle.execution.json"] = "38f957f6",
    ["surface-selene-hex-path.execution.json"] = "d6e5989d",
    ["surface-shrine-deliveries.execution.json"] = "5cdb6f10",
    ["surface-shrine-rushed-unranked.execution.json"] = "16bad336",
    ["surface-start-q-opening.execution.json"] = "bd116e3d",
    ["surface-trait-fences.execution.json"] = "f860e855",
    ["surface-travel-deal-refill-anvil.execution.json"] = "ff1d19a2",
    ["underworld-arachne-cocoons.execution.json"] = "ba141bec",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "287e1066",
    ["underworld-f-cut-end.execution.json"] = "3f59c782",
    ["underworld-f-cut-end-rerolls.execution.json"] = "dfeefaa8",
    ["underworld-f-switches-failed-left.execution.json"] = "ee0a8240",
    ["underworld-f-switches.execution.json"] = "b529312d",
    ["underworld-g-locked-doors.execution.json"] = "9dc862d0",
    ["underworld-fgh.execution.json"] = "a6f31198",
    ["underworld-fghi-empty-shop-group.execution.json"] = "207f2a93",
    ["underworld-fghi.execution.json"] = "f693d52b",
    ["underworld-generated-composition.execution.json"] = "8decc532",
    ["underworld-start-g-rivals-boss.execution.json"] = "a16637a0",
    ["underworld-start-i-preboss.execution.json"] = "dd1f72b5",
    ["underworld-f-screen-rerolls.execution.json"] = "8af34807",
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
