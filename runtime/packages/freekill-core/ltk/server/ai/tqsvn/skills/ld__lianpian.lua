-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ld__lianpian",
  earlyInvokePrompt = "#ld__lianpian-invoke",
  invokeForPrompt = function(ai)
    return ai.player:getHandcardNum() + 1 < ai.player.maxHp
  end,
}
