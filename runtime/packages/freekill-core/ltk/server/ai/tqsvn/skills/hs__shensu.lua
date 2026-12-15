-- SPDX-License-Identifier: GPL-3.0-or-later

local PlayPolicy = require "ltk.server.ai.tqsvn.shared.play_policy"
local TargetSelection = require "ltk.server.ai.tqsvn.shared.target_selection"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local weakPlayPhase, usefulSlash = PlayPolicy.weakPlayPhase, PlayPolicy.usefulSlash

local function pickShensuBeforeJudge(ai, target)
  if #ai.player:getCardIds("j") > 0 or target.hp <= 1 and target:getHandcardNum() == 0 then
    return usefulSlash(ai, target)
  end
end

local function pickShensuBeforePlay(ai, target)
  if weakPlayPhase(ai) then return usefulSlash(ai, target) end
end

local function beforeDiscard(ai, target)
  if ai.player.hp > 2 and ai.player:getHandcardNum() >= ai.player.hp + 2 and target.hp <= 1 then
    return usefulSlash(ai, target)
  end
end

local function joint(ai)
  if not weakPlayPhase(ai) then return "" end
  return TargetSelection.chooseJoint(ai, function(target) return usefulSlash(ai, target) end, CardSelection.expendable)
end

return {
  id = "hs__shensu",
  targetScores = {
    {"#hs__shensu1-choose", pickShensuBeforeJudge},
    {"#hs__shensu3-choose", beforeDiscard},
  },
  jointPrompt = "#hs__shensu2-choose",
  joint = joint,
  beforeJudge = pickShensuBeforeJudge,
  beforePlay = pickShensuBeforePlay,
}
