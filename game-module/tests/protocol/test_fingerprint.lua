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
    ["automatic-boss.execution.json"] = "3e7bfcf1",
    ["dream-mixed-prefix.execution.json"] = "ee0bb40f",
    ["dream-o-skipped-ship.execution.json"] = "f698e92c",
    ["dream-shrine-pending.execution.json"] = "071fb16e",
    ["dream-start-n-opening.execution.json"] = "66156ebd",
    ["f-opening.execution.json"] = "410416f5",
    ["fg-anomaly-roster.execution.json"] = "a7c06609",
    ["fg-ixion-chaos.execution.json"] = "4a5c8a03",
    ["fg-npc-shopping-protection.execution.json"] = "c8b57528",
    ["fg.execution.json"] = "ffb931d7",
    ["fingerprint-vectors.json"] = "1f83acce",
    ["fresh-file-fghi.execution.json"] = "89691cfa",
    ["run-modifiers.execution.json"] = "1fc2d8ea",
    ["surface-generated-precombat.execution.json"] = "f4cb1eeb",
    ["surface-n-partial-hub.execution.json"] = "71e7c370",
    ["surface-n-phial-intermediate-fountain.execution.json"] = "8052db08",
    ["surface-n.execution.json"] = "eb6858af",
    ["surface-nopq.execution.json"] = "7b74b429",
    ["surface-o-sea-star-copy-artificer.execution.json"] = "e5be8bd3",
    ["surface-o-shrine-delivery-artificer.execution.json"] = "9b8a1cd4",
    ["surface-p-elite-switch.execution.json"] = "c3696128",
    ["surface-q-shop-correlation.execution.json"] = "845dc104",
    ["surface-scheduled-lifecycle.execution.json"] = "88b8550d",
    ["surface-selene-hex-path.execution.json"] = "1507ba26",
    ["surface-shrine-deliveries.execution.json"] = "e8b30c2f",
    ["surface-shrine-none.execution.json"] = "e19036ee",
    ["surface-shrine-rushed-unranked.execution.json"] = "48aa7317",
    ["surface-start-q-opening.execution.json"] = "20db5662",
    ["surface-trait-fences.execution.json"] = "19735268",
    ["surface-travel-deal-refill-anvil.execution.json"] = "32986af5",
    ["underworld-arachne-cocoons.execution.json"] = "a2f7b978",
    ["underworld-echo-gold-anvil-duplicate.execution.json"] = "013ed85c",
    ["underworld-f-cut-end.execution.json"] = "6bef8f12",
    ["underworld-f-cut-end-rerolls.execution.json"] = "1c8c465e",
    ["underworld-f-switches-failed-left.execution.json"] = "162d7bf4",
    ["underworld-f-switches.execution.json"] = "fd4e81c4",
    ["underworld-g-locked-doors.execution.json"] = "ed98fd0f",
    ["underworld-fgh.execution.json"] = "0f5c6bb0",
    ["underworld-fghi-empty-shop-group.execution.json"] = "b18065c3",
    ["underworld-fghi.execution.json"] = "d61389ec",
    ["underworld-generated-composition.execution.json"] = "dc5a2417",
    ["underworld-start-g-rivals-boss.execution.json"] = "83f079ed",
    ["underworld-start-i-preboss.execution.json"] = "01488551",
    ["underworld-f-screen-rerolls.execution.json"] = "3029ee7e",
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
