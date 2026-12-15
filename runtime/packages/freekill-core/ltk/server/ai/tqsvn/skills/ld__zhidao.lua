-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"

-- Zhidao leaves one other player available for the Play phase. Score the
-- cards we can actually play against that player, with the shortened seating
-- distance in mind. Only use public information about the other player's cards.
local function zhidaoTarget(ai, target)
  if target == ai.player or target.dead or target:isRemoved() then return end
  local attitude = ai:getFactionAttitude(target)
  local score = 10 - 6 * attitude
  if friend(ai, target) then return score end
  local reward = 0
  if target:getHandcardNum() > 0 or #target:getCardIds("ej") > 0 then
    local _, value = ai:chooseBoardCard(target, "hej", true)
    reward = math.max(0, value or 0) * 0.35
  end
  local bestDamage = 0
  for _, id in ipairs(ai.player:getCardIds("h")) do
    local card = Fk:getCardById(id)
    if card.is_damage_card and ai.player:canUseTo(card, target, {bypass_distances = true}) then
      local value = ai:estimatePublicCardEffect({card = card, from = ai.player, to = target}, target)
      if value and value > 0 then
        local chance = target:getHandcardNum() == 0 and 1 or 0.65
        bestDamage = math.max(bestDamage, (value + reward) * chance)
      end
    end
  end
  return score + bestDamage + math.min(target:getHandcardNum(), 5) * 0.1
end

return {
  id = "ld__zhidao",
  targetPrompt = "#ld__zhidao-choose",
  targetScore = zhidaoTarget,
  -- The historical skill has its own target prompt and canonical ID. Only
  -- its board-card obtain policy is shared with the current skill.
  obtainReasons = { "ld__zhidao", "nos_heg__zhidao" },
}
