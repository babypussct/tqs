-- SPDX-License-Identifier: GPL-3.0-or-later

local weakPlayPhase = require("ltk.server.ai.tqsvn.shared.play_policy").weakPlayPhase

return {
  id = "nos_heg__shenzhi",
  earlyInvokePrompt = "#nos_heg__shenzhi-invoke",
  invokeForPrompt = function(ai)
    return ai.player:isWounded() and ai.player:getHandcardNum() >= ai.player.hp and weakPlayPhase(ai)
  end,
}
