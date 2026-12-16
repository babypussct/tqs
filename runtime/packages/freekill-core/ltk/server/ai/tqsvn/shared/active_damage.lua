-- SPDX-License-Identifier: GPL-3.0-or-later

local function materialCost(ai, id)
  local card = Fk:getCardById(id)
  local function active(name)
    return Fk.skills[name] and not ai.player:isFakeSkill(name) and ai.player:hasSkill(name)
  end
  if ai.room:getCardArea(id) == Card.PlayerEquip then
    local cost = require("ltk.server.ai.equipment").replacementCost(ai, card)
    if ai.room:getCardOwner(id) == ai.player and active("hs__xiaoji") then
      cost = cost - (ai.room.current == ai.player and 25 or 65)
    end
    return cost
  end
  local cost = 18 * ai:getCardValue(id)
  local me = ai.player
  if ai.room:getCardArea(id) == Card.PlayerHand and ai.room:getCardOwner(id) == me then
    if me.hp <= 2 and (card.trueName == "peach" or card.trueName == "analeptic") then
      cost = cost + 85
    elseif card.suit == Card.Heart and active("hs__tianxiang") then
      cost = cost + 30
    elseif card.suit == Card.Spade and active("leiji") and active("guidao") then
      cost = cost + 30
    elseif card.color == Card.Red and active("jijiu") then
      cost = cost + 18
    end
  end
  return cost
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
