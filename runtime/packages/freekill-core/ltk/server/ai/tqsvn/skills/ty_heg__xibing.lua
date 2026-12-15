-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

return {
  id = "ty_heg__xibing",
  earlyInvokePrompt = "#ty_heg__xibing-invoke",
  invokeForPrompt = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 3)
    return enemy(ai, target) and target:getHandcardNum() + 1 == math.min(target.hp, 5)
  end,
}
