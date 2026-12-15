-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"

return {
  id = "hengzheng",
  earlyInvokePrompt = "#hengzheng-invoke",
  invokeForPrompt = function(ai)
    local useful = 0
    for _, target in ipairs(ai.room.alive_players) do
      if enemy(ai, target) and not target:isAllNude() then useful = useful + 1 end
    end
    return useful >= 2
  end,
}
