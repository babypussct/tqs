-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"

return {
  id = "heg__luanchang",
  earlyInvokePrompt = "#heg__luanchang-invoke",
  invokeForPrompt = function(ai)
    local current = ai.room:getCurrent()
    if not enemy(ai, current) then return false end
    local benefit = 0
    for _, target in ipairs(ai.room.alive_players) do
      if not target.dead and target ~= current then
        benefit = benefit - ai:getFactionAttitude(target) * (target.hp <= 1 and 3 or 1)
      end
    end
    return benefit > 1 and current:getHandcardNum() >= 2
  end,
}
