-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

return {
  id = "lieren",
  earlyInvokePrompt = "#lieren-invoke",
  invokeForPrompt = function(ai, prompt)
    return enemy(ai, promptPlayer(ai, prompt, 3)) and table.find(ai.player:getCardIds("h"), function(id)
      return Fk:getCardById(id).number >= 10
    end) ~= nil
  end,
}
