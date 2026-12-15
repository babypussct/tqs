-- SPDX-License-Identifier: GPL-3.0-or-later

local function invokeForPrompt(ai)
  local card = Fk:cloneCard("befriend_attacking")
  local damageCards = table.filter(ai.player:getCardIds("h"), function(id)
    return Fk:getCardById(id).is_damage_card
  end)
  card:addSubcards(damageCards)
  return #damageCards <= 1 and table.find(ai.room:getOtherPlayers(ai.player, false), function(target)
    return ai.player:canUseTo(card, target)
  end) ~= nil
end

return {
  id = "heg__mieyi",
  revealAfterCost = true,
  invokePrompt = "#heg__mieyi-invoke",
  invokeForPrompt = invokeForPrompt,
}
