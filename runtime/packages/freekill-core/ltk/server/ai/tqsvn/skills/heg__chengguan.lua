-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

local function betterHand(ai, target)
  return target and not target.dead and target:getHandcardNum() > ai.player:getHandcardNum()
end

local function targetScore(ai, target)
  if betterHand(ai, target) and enemy(ai, target) then
    return target:getHandcardNum() - ai.player:getHandcardNum()
  end
end

return {
  id = "heg__chengguan",
  revealAfterCost = true,
  targetPrompt = "#heg__chengguan-choose",
  targetScore = targetScore,
  invokePrompt = "#heg__chengguan-invoke",
  invokeForPrompt = function(ai, prompt)
    return betterHand(ai, promptPlayer(ai, prompt, 2)) == true
  end,
}
