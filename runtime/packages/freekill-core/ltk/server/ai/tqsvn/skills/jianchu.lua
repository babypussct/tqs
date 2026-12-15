-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

return {
  id = "jianchu",
  earlyInvokePrompt = "#jianchu-invoke",
  invokeForPrompt = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 2)
    return enemy(ai, target) and #target:getCardIds("e") > 0
  end,
}
