-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local friend = require "ltk.server.ai.tqsvn.shared.friend"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"
local resourceCost = require "ltk.server.ai.tqsvn.shared.resource_cost"

local function joint(ai, extra)
  if extra.skillName ~= "liuli" then return end
  local use = eventData(ai, GameEvent.UseCard)
  if not use or not use.from or not use.card or use.card.trueName ~= "slash" then return "" end
  local own = ai:estimatePublicCardEffect(use, ai.player)
  if not own or own >= 0 then return "" end
  local damage = 1 + (use.additionalDamage or 0)
  local lethal = damage >= ai.player.hp + (ai.player.shield or 0)
  local canRespond = not table.contains(use.disresponsiveList or Util.DummyTable, ai.player)
  local jink
  if canRespond then
    for _, id in ipairs(ai.player:getCardIds("h")) do
      local card = Fk:getCardById(id)
      if card.trueName == "jink" and not ai.player:prohibitResponse(card) then
        jink = math.min(jink or math.huge, resourceCost(ai, card))
      end
    end
  end
  local prevented = jink and math.min(-own, jink) or -own + (lethal and 200 or 0)
  local bestCard, bestTarget, bestScore
  for _, id in ipairs(ai:getEnabledCards()) do
    local card = Fk:getCardById(id)
    local cost = resourceCost(ai, card)
    ai:selectCard(id, true)
    for _, target in ipairs(ai:getEnabledTargets()) do
      if target ~= ai.player and target ~= use.from and not target.dead and
          not table.contains(use.tos or Util.DummyTable, target) then
        local hostile = enemy(ai, target)
        local emergency = not jink and lethal and friend(ai, target) and
          target.hp + (target.shield or 0) > damage
        if hostile or emergency then
          local value = ai:estimatePublicCardEffect(use, target)
          if value then
            -- A nonempty hostile hand may contain a response. Never inspect it.
            if hostile and value > 0 and target:getHandcardNum() > 0 and
                not table.contains(use.disresponsiveList or Util.DummyTable, target) then
              value = value * 0.55
            end
            local score = prevented + value - cost - 35
            if score > 0 and (not bestScore or score > bestScore or
                score == bestScore and (id < bestCard or id == bestCard and target.id < bestTarget.id)) then
              bestCard, bestTarget, bestScore = id, target, score
            end
          end
        end
      end
    end
    ai:selectCard(id, false)
  end
  if not bestCard then return "" end
  ai:selectCard(bestCard, true)
  ai:selectTarget(bestTarget, true)
  return ai:doOKButton()
end

return {
  id = "liuli",
  jointPrompt = "#liuli-target",
  joint = joint,
}
