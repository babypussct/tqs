-- SPDX-License-Identifier: GPL-3.0-or-later

local Xiangle = {}

function Xiangle.applies(card, target)
  return card and card.trueName == "slash" and target and Fk.skills.xiangle and
    target.isFakeSkill and not target:isFakeSkill("xiangle") and target:hasSkill("xiangle")
end

function Xiangle.cheapestPayment(ai, ids, slash, reserved)
  local used = Card:getIdList(slash)
  local best, bestCost
  for _, id in ipairs(ids) do
    local card = Fk:getCardById(id)
    if card and card.type == Card.TypeBasic and id ~= ai.mem.analeptic_consumed and not table.contains(used, id) and
        not (reserved and reserved[id]) and not ai.player:prohibitDiscard(card) then
      local cost = 20 + 18 * ai:getCardValue(card)
      if card.trueName == "peach" then
        cost = cost + (ai.player.hp <= 2 and 110 or 55)
      elseif card.trueName == "jink" and ai.player.hp <= 2 then
        cost = cost + 55
      end
      if not best or cost < bestCost or (cost == bestCost and id < best) then
        best, bestCost = id, cost
      end
    end
  end
  return best, bestCost
end

return Xiangle
