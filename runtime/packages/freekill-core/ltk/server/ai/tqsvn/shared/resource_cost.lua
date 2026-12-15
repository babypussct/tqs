-- SPDX-License-Identifier: GPL-3.0-or-later

-- Value a known resource in the context of the owner's remaining defence.
local function resourceCost(ai, card)
  if ai.room:getCardArea(card) == Card.PlayerEquip then
    return require("ltk.server.ai.equipment").replacementCost(ai, card)
  end
  local value = math.max(15, 18 * ai:getCardValue(card, "keep_value"))
  if card.trueName == "peach" or card.trueName == "analeptic" then
    if ai.player.hp <= 2 then value = value + 100 end
  elseif card.trueName == "jink" and ai.player.hp <= 2 then
    local count = 0
    for _, id in ipairs(ai.player:getCardIds("h")) do
      if Fk:getCardById(id).trueName == "jink" then count = count + 1 end
    end
    if count <= 1 then value = value + 65 end
  end
  return value
end

return resourceCost
