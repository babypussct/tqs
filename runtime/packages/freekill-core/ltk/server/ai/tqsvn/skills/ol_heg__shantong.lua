-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ol_heg__shantong",
  earlyInvokePrompt = "#ol_heg__shantong-invoke",
  invokeForPrompt = function(ai)
    return table.find(ai.player:getCardIds("h"), function(id) return Fk:getCardById(id).is_damage_card end) ~= nil
  end,
}
