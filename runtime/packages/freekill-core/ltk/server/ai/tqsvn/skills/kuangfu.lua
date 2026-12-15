-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

return {
  id = "kuangfu",
  earlyInvokePrompt = "#kuangfu-invoke",
  invokeForPrompt = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 3)
    return enemy(ai, target) and (target:getHandcardNum() == 0 or ai.player:getHandcardNum() <= 1)
  end,
}
