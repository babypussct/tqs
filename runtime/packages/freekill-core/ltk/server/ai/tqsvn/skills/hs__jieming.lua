-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"

local function jiemingValue(ai, target)
  if not friend(ai, target) then return 0 end
  local gain = math.min(target.maxHp, 5) - target:getHandcardNum()
  if gain <= 0 then return 0 end
  return gain * 10 + (target.hp <= 2 and 3 or 0) + (target:getHandcardNum() == 0 and 2 or 0) + (target == ai.player and 0.1 or 0)
end

local function damagedScore(ai)
    local ownGain = jiemingValue(ai, ai.player)
    local bestGain = ownGain
    for _, target in ipairs(ai.room.alive_players) do
      bestGain = math.max(bestGain, jiemingValue(ai, target))
    end
    -- Refill before acquiring other cards when the owner is the best recipient.
    if ownGain > 0 and ownGain >= bestGain then
      return 100
    elseif bestGain >= 20 then
      return 60 + bestGain / 10
    end
  return 0
end

return {
  id = "hs__jieming",
  targetPrompt = "#jieming-choose",
  targetScore = jiemingValue,
  revealAfterCost = true,
  damagedScore = damagedScore,
}
