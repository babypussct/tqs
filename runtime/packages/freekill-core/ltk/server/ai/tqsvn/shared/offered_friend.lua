-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

return {
  invokePrompt = "#kangkai-invoke",
  invokeForPrompt = function(ai, prompt)
    return friend(ai, promptPlayer(ai, prompt, 3))
  end,
}
