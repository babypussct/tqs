-- SPDX-License-Identifier: GPL-3.0-or-later

local Damage = require "ltk.server.ai.tqsvn.shared.active_damage"
local damageWithCost = Damage.damageWithCost

-- Value at most one follow-up Slash unlocked by Zaoyun's fixed distance.
-- Only inspect our own remaining hand and public target information.
local function followUpValue(ai, target, materials)
  if not ai:isEnemy(target) or target.dead or target:isRemoved() or target.hp <= 1 then return 0 end
  local player = ai.player
  local discarded = {}
  for _, id in ipairs(materials) do discarded[id] = true end
  local best = 0
  for _, id in ipairs(player:getCardIds("h")) do
    if not discarded[id] then
      local card = Fk:getCardById(id)
      if card.trueName == "slash" and not player:canUseTo(card, target) and
          player:canUseTo(card, target, {bypass_distances = true}) then
        local value = ai:estimatePublicCardEffect({card = card, from = player, to = target}, target)
        if type(value) == "number" then best = math.max(best, math.min(35, value * 0.35)) end
      end
    end
  end
  return best
end

return {
  id = "zaoyun",
  activeProfile = {
    materials = "prefix", limit = 8,
    score = function(ai, targets, cards)
      local target = targets[1]
      return damageWithCost(ai, target, cards, 1) + followUpValue(ai, target, cards)
    end,
  },
}
