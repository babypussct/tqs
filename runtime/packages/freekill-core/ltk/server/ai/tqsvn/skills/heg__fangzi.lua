-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "heg__fangzi",
  earlyInvokePrompt = "#heg__fangzi-invoke",
  invokeForPrompt = function(ai)
    return ai.player.deputyGeneral == "anjiang" and ai.player:getHandcardNum() < 2
  end,
}
