-- SPDX-License-Identifier: GPL-3.0-or-later

local function materialCost(ai, id)
  local card = Fk:getCardById(id)
  if ai.room:getCardArea(id) == Card.PlayerEquip then
    return require("ltk.server.ai.equipment").replacementCost(ai, card)
  end
  return 18 * ai:getCardValue(id)
end

local function damageValue(ai, target, amount)
  return ai:getBenefitOfEvents(function(logic)
    logic:damage{from = ai.player, to = target, damage = amount}
    if target.hp > 0 and logic:getProjectedProperty(target, "hp") <= 0 then
      logic.benefit = logic.benefit - 85 * ai:getFactionAttitude(target)
    end
  end)
end

local function damageWithCost(ai, target, cards, amount)
  if not ai:isEnemy(target) then return 0 end
  local value = damageValue(ai, target, amount)
  for _, id in ipairs(cards) do value = value - materialCost(ai, id) end
  return value
end

return {materialCost = materialCost, damageValue = damageValue, damageWithCost = damageWithCost}
