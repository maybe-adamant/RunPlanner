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
    ["automatic-boss.execution.json"] = "3435d835",
    ["dream-mixed-prefix.execution.json"] = "d039762b",
    ["dream-o-skipped-ship.execution.json"] = "d88c1a7f",
    ["dream-shrine-pending.execution.json"] = "30d16fd8",
    ["dream-start-n-opening.execution.json"] = "a5562e82",
    ["f-opening.execution.json"] = "1b7497fd",
    ["fg-anomaly-roster.execution.json"] = "b4a394de",
    ["fg-ixion-chaos.execution.json"] = "0345b960",
    ["fg-npc-shopping-protection.execution.json"] = "45436530",
    ["fg.execution.json"] = "08446372",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "32cefaef",
    ["run-modifiers.execution.json"] = "6ebdb1bf",
    ["surface-generated-precombat.execution.json"] = "4732aa55",
    ["surface-n-partial-hub.execution.json"] = "1e361020",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "fc5b6867",
    ["surface-n.execution.json"] = "ff5f418c",
    ["surface-nopq.execution.json"] = "3a6e1b87",
    ["surface-p-elite-switch.execution.json"] = "5680097f",
    ["surface-q-shop-correlation.execution.json"] = "d7450ae2",
    ["surface-scheduled-lifecycle.execution.json"] = "410a501b",
    ["surface-selene-hex-path.execution.json"] = "7a4cedce",
    ["surface-shrine-deliveries.execution.json"] = "84ffdb89",
    ["surface-shrine-rushed-unranked.execution.json"] = "d64864cb",
    ["surface-start-q-opening.execution.json"] = "1e4b2841",
    ["surface-trait-fences.execution.json"] = "834cc147",
    ["surface-travel-deal-refill-anvil.execution.json"] = "322bd5cd",
    ["underworld-arachne-cocoons.execution.json"] = "6693324a",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "6a34a18c",
    ["underworld-f-cut-end.execution.json"] = "788f6c39",
    ["underworld-f-cut-end-rerolls.execution.json"] = "a9f0840c",
    ["underworld-f-switches-failed-left.execution.json"] = "31641718",
    ["underworld-f-switches.execution.json"] = "dda67d89",
    ["underworld-g-locked-doors.execution.json"] = "195953f2",
    ["underworld-fgh.execution.json"] = "4f723cee",
    ["underworld-fghi-empty-shop-group.execution.json"] = "1f3be8fe",
    ["underworld-fghi.execution.json"] = "5250a4c2",
    ["underworld-generated-composition.execution.json"] = "1506e5c9",
    ["underworld-start-g-rivals-boss.execution.json"] = "bef4b777",
    ["underworld-start-i-preboss.execution.json"] = "ae9583ff",
    ["underworld-f-screen-rerolls.execution.json"] = "1eb47aa5",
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
