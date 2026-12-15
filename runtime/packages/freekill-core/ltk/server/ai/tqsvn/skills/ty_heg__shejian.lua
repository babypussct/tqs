-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

local weakPlayPhase = require("ltk.server.ai.tqsvn.shared.play_policy").weakPlayPhase

return {
  id = "ty_heg__shejian",
  earlyInvokePrompt = "#ty_heg__shejian-invoke",
  invokeForPrompt = function(ai, prompt)
    return enemy(ai, promptPlayer(ai, prompt, 3)) and ai.player:getHandcardNum() <= 1 and weakPlayPhase(ai)
  end,
}
