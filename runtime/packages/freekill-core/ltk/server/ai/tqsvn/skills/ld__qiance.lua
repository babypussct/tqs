-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local aimData = require "ltk.server.ai.tqsvn.shared.aim_data"

return {
  id = "ld__qiance",
  earlyInvokePrompt = "#ld__qiance-ask",
  invokeForPrompt = function(ai)
    local use = aimData(ai)
    return use and use.card and use.card.is_damage_card and table.find(use.tos or {}, function(target)
      return enemy(ai, target)
    end) ~= nil
  end,
}
