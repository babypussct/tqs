-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local friend = require "ltk.server.ai.tqsvn.shared.friend"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

return {
  id = "ld__buyi",
  earlyInvokePrompt = "#ld__buyi-ask",
  invokeForPrompt = function(ai, prompt)
    return friend(ai, promptPlayer(ai, prompt, 2)) and enemy(ai, promptPlayer(ai, prompt, 3))
  end,
}
