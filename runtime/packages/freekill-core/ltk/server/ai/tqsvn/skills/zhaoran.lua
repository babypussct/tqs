-- SPDX-License-Identifier: GPL-3.0-or-later

local weakPlayPhase = require("ltk.server.ai.tqsvn.shared.play_policy").weakPlayPhase

return {
  id = "zhaoran",
  earlyInvokePrompt = "#zhaoran-invoke",
  invokeForPrompt = function(ai)
    return ai.player:getHandcardNum() >= 3 and not weakPlayPhase(ai)
  end,
}
