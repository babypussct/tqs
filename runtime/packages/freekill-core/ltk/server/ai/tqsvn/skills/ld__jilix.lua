-- SPDX-License-Identifier: GPL-3.0-or-later

local AI = require "ltk.server.ai.strategies"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

-- Jilix is compulsory on a sole red basic/trick target. Removing the
-- general avoids only the extra resolution; the original card still resolves.
local function jilixChoice(ai, choices)
  local repeatEffect, remove = "ld__jilix_effect", "ld__jilix_remove"
  if not table.contains(choices, repeatEffect) then return table.contains(choices, remove) and remove or nil end
  if not table.contains(choices, remove) then return repeatEffect end
  local player = ai.player
  local skillEffect = eventData(ai, GameEvent.SkillEffect)
  local trigger = skillEffect and skillEffect.skill_data and skillEffect.skill_data.trigger_event
  local aim = trigger and trigger.data
  local use = aim and aim.use or eventData(ai, GameEvent.UseCard)
  if not use or not use.card then return repeatEffect end
  local card = use.card
  if (aim and aim.nullified) or table.contains(use.nullifiedTargets or Util.DummyTable, player) then
    return repeatEffect
  end
  local damage = (use.additionalDamage or 0) + (aim and aim.additionalDamage or 0)
  local effect = {card = card, from = use.from, to = player, use = use,
    additionalDamage = damage, additionalRecover = (use.additionalRecover or 0) + (aim and aim.additionalRecover or 0)}
  if not card.is_damage_card then return repeatEffect end
  if card.name == "fire_attack" and player:isKongcheng() then return repeatEffect end

  local response = card.trueName == "slash" and "jink" or
    (card.name == "duel" or card.name == "savage_assault") and "slash" or
    card.name == "archery_attack" and "jink"
  local resolutions = 2 + (use.additionalEffect or 0) + ((use.additionalEffectToPlayer or {})[player] or 0)
  local responses = 0
  local cannotRespond = (aim and aim.disresponsive) or table.contains(use.disresponsiveList or Util.DummyTable, player)
  if response and not cannotRespond and not table.contains(use.prohibitedCardNames or Util.DummyTable, response) then
    for _, id in ipairs(player:getCardIds("h")) do
      local material = Fk:getCardById(id)
      if material.trueName == response and not player:prohibitResponse(material) and not player:prohibitUse(material) then
        responses = responses + 1
      end
    end
  end
  local required = math.max(1, aim and aim.fixedResponseTimesList and aim.fixedResponseTimesList[player] or 1)
  -- A Duel can demand further Slashes within each resolution. Do not promise
  -- a full defence based on the first exchange against an unknown hand.
  local defended = card.name ~= "duel" and math.floor(responses / required) or 0
  local exposed = math.max(0, resolutions - defended)
  if exposed == 0 then return repeatEffect end
  -- Keep the projected armour, shield and HP state across resolutions. A
  -- consumable defence may stop the first hit and fail on the next one.
  local strategy = card.skill and ai:findStrategyOfSkill(AI.CardSkillStrategy, card.skill.name)
  if not strategy then
    if exposed * math.max(1, 1 + damage) >= player.hp + (player.shield or 0) then return remove end
    return repeatEffect
  end
  local survives, harm
  ai:getBenefitOfEvents(function(logic)
    logic:setPlayerProperty(player, "handCount", player:getHandcardNum() - defended * required)
    local initialBenefit = logic.benefit
    for _ = 1, exposed do
      if not logic:isCardEffectBlocked(card, player, use.from) then
        logic:predictCardEffect(strategy, table.simpleClone(effect))
      end
      if logic:getProjectedProperty(player, "hp") <= 0 then break end
    end
    survives = logic:getProjectedProperty(player, "hp") > 0
    harm = initialBenefit - logic.benefit
  end)
  if not survives or (exposed >= 2 and harm >= 200) then return remove end
  return repeatEffect
end

return { id = "ld__jilix", choice = jilixChoice }
