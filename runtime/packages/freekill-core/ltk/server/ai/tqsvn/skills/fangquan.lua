-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"
local PlayPolicy = require "ltk.server.ai.tqsvn.shared.play_policy"
local TargetSelection = require "ltk.server.ai.tqsvn.shared.target_selection"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local function wantsExtraTurn(ai, target)
  return target ~= ai.player and friend(ai, target) and target.faceup and target:getHandcardNum() >= 2
end

local function invoke(ai)
  return ai.player:getHandcardNum() > 0 and PlayPolicy.weakPlayPhase(ai) and
    table.find(ai.room.alive_players, function(target) return wantsExtraTurn(ai, target) end) ~= nil
end

local function joint(ai)
  return TargetSelection.chooseJoint(ai, function(target)
    if wantsExtraTurn(ai, target) then return target:getHandcardNum() end
  end, CardSelection.expendable)
end

return {
  id = "fangquan",
  invoke = invoke,
  jointPrompt = "#fangquan-choose",
  joint = joint,
}
