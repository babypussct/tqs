-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local friend = require "ltk.server.ai.tqsvn.shared.friend"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"
local resourceCost = require "ltk.server.ai.tqsvn.shared.resource_cost"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

-- A redirect deals one new point of normal damage, while losing HP bypasses
-- shield and damage triggers. The damage branch also grants compensation.
local function tianxiangChoice(ai, target, choices, material)
  if not target or target == ai.player or target.dead then return end
  local hostile = enemy(ai, target)
  if not hostile and not friend(ai, target) then return end
  local attitude = ai:getFactionAttitude(target)
  local best, value
  for _, choice in ipairs(choices) do
    local score, survives
    if choice == "hs__tianxiang_loseHp" then
      score = ai:getBenefitOfEvents(function(logic)
        logic:loseHp(target, 1, "hs__tianxiang", ai.player)
        survives = logic:getProjectedProperty(target, "hp") > 0
        local compensation = material and math.max(15, 18 * ai:getCardValue(material, "keep_value")) or 65
        logic.benefit = logic.benefit + (survives and compensation or -85) * attitude
      end)
    elseif choice == "hs__tianxiang_damage" then
      score = ai:getBenefitOfEvents(function(logic)
        local damage = eventData(ai, GameEvent.Damage)
        logic:damage{from = damage and damage.from, to = target, damage = 1,
          damageType = fk.NormalDamage, skillName = "hs__tianxiang"}
        local hp = logic:getProjectedProperty(target, "hp")
        survives = hp > 0
        if survives then
          logic.benefit = logic.benefit + 55 * math.max(0, math.min(5, target.maxHp - hp)) * attitude
        else
          logic.benefit = logic.benefit - 85 * attitude
        end
      end)
      -- Spending the damage branch against a hostile shield is usually inefficient.
      if hostile and (target.shield or 0) > 0 then score = score - 25 end
    end
    -- Preserve the shield-bypassing option for later when both branches are equivalent.
    if score and (hostile or survives) and (not value or score > value or
        score == value and choice == "hs__tianxiang_damage") then best, value = choice, score end
  end
  return best, value
end

local function tianxiang(ai)
  local damage = eventData(ai, GameEvent.Damage)
  if not damage or damage.damage < 1 or damage.prevented then return "" end
  local lethal = ai.player.hp + (ai.player.shield or 0) <= damage.damage
  local choices = {}
  if ai.player:getMark("hs__tianxiang_loseHp-turn") == 0 then choices[#choices + 1] = "hs__tianxiang_loseHp" end
  if damage.from and not damage.from.dead and ai.player:getMark("hs__tianxiang_damage-turn") == 0 then
    choices[#choices + 1] = "hs__tianxiang_damage"
  end
  local bestCard, bestTarget, bestScore
  local shield = math.min(ai.player.shield or 0, damage.damage)
  local prevented = 180 * shield + 200 * (damage.damage - shield) + (lethal and 200 or 0)
  for _, id in ipairs(ai:getEnabledCards()) do
    local card = Fk:getCardById(id)
    local cost = resourceCost(ai, card)
    if lethal or card.trueName ~= "peach" and card.trueName ~= "analeptic" then
      ai:selectCard(id, true)
      for _, target in ipairs(ai:getEnabledTargets()) do
        local choice, value
        -- An ally can absorb damage in an emergency if the predicted branch keeps them alive.
        if enemy(ai, target) or (lethal and friend(ai, target) and target.hp > 1) then
          choice, value = tianxiangChoice(ai, target, choices, card)
        end
        if choice then
          local score = prevented + value - cost - 35
          if score > 0 and (not bestScore or score > bestScore or
              score == bestScore and (id < bestCard or id == bestCard and target.id < bestTarget.id)) then
            bestCard, bestTarget, bestScore = id, target, score
          end
        end
      end
      ai:selectCard(id, false)
    end
  end
  if not bestCard then return "" end
  ai:selectCard(bestCard, true)
  ai:selectTarget(bestTarget, true)
  return ai:doOKButton()
end

local function choice(ai, choices, prompt)
  if type(prompt) ~= "string" then return end
  local effect = eventData(ai, GameEvent.SkillEffect)
  local cost = effect and effect.who == ai.player and effect.skill and
    effect.skill:getSkeleton().name == "hs__tianxiang" and effect.skill_data and effect.skill_data.cost_data
  local id = cost and cost.cards and cost.cards[1]
  return tianxiangChoice(ai, promptPlayer(ai, prompt, 3), choices, id and Fk:getCardById(id))
end

return {
  id = "hs__tianxiang",
  jointPrompt = "#hs__tianxiang-choose",
  joint = tianxiang,
  choice = choice,
  determineDamageInflictedScore = 30,
}
