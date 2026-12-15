-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

return {
  id = "liyu",
  earlyInvokePrompt = "#liyu-invoke",
  invokeForPrompt = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 3)
    return enemy(ai, target) and ai.player.hp >= 3 and target:getHandcardNum() == 0 and
      #target:getCardIds("e") > 0 and
      #table.filter(ai.player:getCardIds("h"), function(id) return Fk:getCardById(id).trueName == "slash" end) >= 2
  end,
}
