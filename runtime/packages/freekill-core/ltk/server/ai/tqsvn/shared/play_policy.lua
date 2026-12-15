-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"

local function weakPlayPhase(ai)
  local player = ai.player
  for _, id in ipairs(player:getCardIds("h")) do
    local card = Fk:getCardById(id)
    if card.type == Card.TypeEquip or card.trueName == "peach" and player:isWounded() then return false end
    if card.is_damage_card and table.find(ai.room.alive_players, function(target)
      return enemy(ai, target) and player:canUseTo(card, target)
    end) then return false end
  end
  return true
end

local function usefulSlash(ai, target, card)
  if not enemy(ai, target) then return end
  card = card or Fk:cloneCard("slash")
  local score = ai:estimatePublicCardEffect({ card = card, from = ai.player, to = target }, target)
  if score and score > 0 then return score end
end

return {
  weakPlayPhase = weakPlayPhase,
  usefulSlash = usefulSlash,
}
