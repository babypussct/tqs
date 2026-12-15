-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"

local invoke = function(ai)
  local excess = ai.player:getHandcardNum() - ai.player.hp
  return ai.player.hp > 2 and excess >= 2 and table.find(ai.room.alive_players, function(target)
    return enemy(ai, target) and target.hp < excess
  end) ~= nil
end

local damage = function(ai, prompt)
  local n = tonumber((prompt:split(":"))[4]) or 0
  local benefit = 0
  for _, target in ipairs(ai.room.alive_players) do
    if target ~= ai.player and not target.dead and target.hp < n then
      benefit = benefit - ai:getFactionAttitude(target) * (target.hp <= 1 and 3 or 1)
    end
  end
  return benefit > 0
end

return {
  id = "ld__juejue",
  earlyInvokePrompts = {
    {"#ld__juejue-invoke", invoke},
    {"#ld__juejue-damage", damage},
  },
}
