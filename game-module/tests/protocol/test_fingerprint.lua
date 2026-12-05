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
    ["automatic-boss.execution.json"] = "1c586d07",
    ["dream-mixed-prefix.execution.json"] = "5fca666e",
    ["dream-o-skipped-ship.execution.json"] = "f698e92c",
    ["dream-shrine-pending.execution.json"] = "071fb16e",
    ["dream-start-n-opening.execution.json"] = "7e380587",
    ["f-opening.execution.json"] = "eb316c45",
    ["fg-anomaly-roster.execution.json"] = "a7f63c58",
    ["fg-ixion-chaos.execution.json"] = "9c1ca709",
    ["fg-npc-shopping-protection.execution.json"] = "6f7d8375",
    ["fg.execution.json"] = "20a226d1",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "72fc901d",
    ["run-modifiers.execution.json"] = "36056ed0",
    ["surface-generated-precombat.execution.json"] = "6e88db14",
    ["surface-n-partial-hub.execution.json"] = "71e7c370",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "8052db08",
    ["surface-n.execution.json"] = "eb6858af",
    ["surface-nopq.execution.json"] = "c322b658",
    ["surface-o-sea-star-copy-artificer.execution.json"] = "33b3e70e",
    ["surface-o-shrine-delivery-artificer.execution.json"] = "9b805175",
    ["surface-p-elite-switch.execution.json"] = "c0390965",
    ["surface-q-shop-correlation.execution.json"] = "3cdead9d",
    ["surface-scheduled-lifecycle.execution.json"] = "302baddc",
    ["surface-selene-hex-path.execution.json"] = "ef7981b5",
    ["surface-shrine-deliveries.execution.json"] = "31c82848",
    ["surface-shrine-none.execution.json"] = "09331e71",
    ["surface-shrine-rushed-unranked.execution.json"] = "2f8431c4",
    ["surface-start-q-opening.execution.json"] = "89f029b7",
    ["surface-trait-fences.execution.json"] = "0a8f8a24",
    ["surface-travel-deal-refill-anvil.execution.json"] = "1c243a29",
    ["underworld-arachne-cocoons.execution.json"] = "4d72fa06",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "64cd5c35",
    ["underworld-f-cut-end.execution.json"] = "3b64cb22",
    ["underworld-f-cut-end-rerolls.execution.json"] = "1c8c465e",
    ["underworld-f-switches-failed-left.execution.json"] = "79a4286c",
    ["underworld-f-switches.execution.json"] = "4375c9ef",
    ["underworld-g-locked-doors.execution.json"] = "c64bee26",
    ["underworld-fgh.execution.json"] = "7d13760a",
    ["underworld-fghi-empty-shop-group.execution.json"] = "ce46d995",
    ["underworld-fghi.execution.json"] = "90f1412b",
    ["underworld-generated-composition.execution.json"] = "7286cc44",
    ["underworld-start-g-rivals-boss.execution.json"] = "550ead77",
    ["underworld-start-i-preboss.execution.json"] = "6bc443cb",
    ["underworld-f-screen-rerolls.execution.json"] = "bc1b0fb1",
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
