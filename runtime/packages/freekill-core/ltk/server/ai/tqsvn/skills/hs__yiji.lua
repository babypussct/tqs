-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"

local function joint(ai, extra)
  if extra.skillName ~= "hs__yiji" then return end
  if type(extra.expand_pile) ~= "table" then return "" end
  local bestCard, bestTarget, bestScore
  local cards = ai:getEnabledCards()
  table.sort(cards)
  local rescue, defence = 0, 0
  local known = table.simpleClone(ai.player:getCardIds("h"))
  for _, id in ipairs(extra.expand_pile) do
    if not table.contains(known, id) then known[#known + 1] = id end
  end
  for _, id in ipairs(known) do
    local card = Fk:getCardById(id)
    if card.trueName == "peach" or card.trueName == "analeptic" then rescue = rescue + 1 end
    if card.trueName == "jink" then defence = defence + 1 end
  end
  for _, id in ipairs(cards) do
    if table.contains(extra.expand_pile, id) then
      local card = Fk:getCardById(id)
      ai:selectCard(id, true)
      for _, target in ipairs(ai:getEnabledTargets()) do
        if target ~= ai.player and friend(ai, target) then
          local hand = target:getHandcardNum()
          local score
          if card.trueName == "peach" then
            if target.hp <= 2 and (target.hp < ai.player.hp or rescue > 1) then
              score = 10 - target.hp
            end
          elseif card.trueName == "jink" then
            if (ai.player.hp > 2 or defence > 1) and target.hp <= 2 and hand == 0 then
              score = 6 - target.hp
            end
          elseif card.trueName ~= "analeptic" and hand + 1 < ai.player:getHandcardNum() then
            score = 2
          end
          if score and (not bestScore or score > bestScore or
              (score == bestScore and id == bestCard and target.id < bestTarget.id)) then
            bestCard, bestTarget, bestScore = id, target, score
          end
        end
      end
      ai:selectCard(id, false)
    end
  end
  -- Cancelling the request gives the remaining cards to the skill owner.
  if not bestCard then return "" end
  ai:selectCard(bestCard, true)
  ai:selectTarget(bestTarget, true)
  return ai:doOKButton()
end

return {
  id = "hs__yiji",
  jointPrompt = "#yiji-give",
  joint = joint,
  invoke = function() return true end,
  damagedScore = function() return 40 end,
}
