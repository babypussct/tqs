-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"

local function invokeForPrompt(ai)
  return table.find(ai.room:getOtherPlayers(ai.player, false), function(target)
    return enemy(ai, target) and target:getHandcardNum() == ai.player:getHandcardNum()
  end) ~= nil and ai.player:getHandcardNum() <= 2 and
    not table.find(ai.player:getCardIds("h"), function(id)
      return Fk:getCardById(id).trueName == "peach"
    end)
end

local function scoreTarget(ai, target)
  if enemy(ai, target) then return target:getHandcardNum() + 1 end
end

return {
  id = "ld__zhaoxin",
  revealAfterCost = true,
  invokePrompt = "#ld__zhaoxin-ask",
  invokeForPrompt = invokeForPrompt,
  targetPrompt = "#ld__zhaoxin-choose",
  targetScore = scoreTarget,
}
