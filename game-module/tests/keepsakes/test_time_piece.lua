-- luacheck: globals TestTimePiece
-- The Time Piece goldify contact records each goldified pickup on the room it stood in.
local lu = require("luaunit")
local support = require("tests.harness.hook_composition")
local timePiece = require("mods.keepsakes.time_piece")

TestTimePiece = {}

function TestTimePiece:setUp() self.currentRun = _G.CurrentRun end
function TestTimePiece:tearDown() _G.CurrentRun = self.currentRun end

function TestTimePiece.testGoldifyPresentationCountsEachPickupNameOnTheCurrentRoom()
    local module, _, callbacks = support.capture()
    timePiece.attach(module)
    local room, presented = {}, {}
    _G.CurrentRun = { CurrentRoom = room }
    local function goldify(name)
        local target = { Name = name }
        callbacks.GoldifyPresentation(nil, {}, function(source) presented[#presented + 1] = source end, target)
        return target
    end
    local target = goldify("RoomRewardConsolationPrize")
    goldify("StackUpgrade")
    goldify("StackUpgrade")
    lu.assertIs(presented[1], target)
    lu.assertEquals(timePiece.goldified(room, "RoomRewardConsolationPrize"), 1)
    lu.assertEquals(timePiece.goldified(room, "StackUpgrade"), 2)
    lu.assertEquals(timePiece.goldified(room, "MaxHealthDrop"), 0)
    -- A new room starts with nothing goldified.
    lu.assertEquals(timePiece.goldified({}, "StackUpgrade"), 0)
    lu.assertEquals(timePiece.goldified(nil, "StackUpgrade"), 0)
end
