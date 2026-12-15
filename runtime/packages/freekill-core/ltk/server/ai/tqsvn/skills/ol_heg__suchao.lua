-- SPDX-License-Identifier: GPL-3.0-or-later

local skill = "ol_heg__suchao"

-- The end-of-phase Slash bypasses range and use limits. Estimate the risk
-- from public hand count and our own effective HP, never from enemy cards.
local function retaliationCost(ai, target)
  local hand = math.min(6, target:getHandcardNum())
  local effectiveHp = ai.player.hp + (ai.player.shield or 0)
  local vulnerability = effectiveHp <= 1 and 60 or (effectiveHp == 2 and 25 or 0)
  return 30 + 10 * hand + vulnerability
end

-- A bounded tactical weight, not a calibrated probability. Only public
-- hand sizes count. Do not infer a faction for hidden or independent seats.
local function rescueWeight(ai, target)
  local support = math.min(4, target:getHandcardNum())
  local kingdom = target.kingdom
  if kingdom and kingdom ~= "unknown" and kingdom ~= "wild" then
    for _, other in ipairs(ai.room.alive_players) do
      if other ~= target and other ~= ai.player and other.kingdom == kingdom
          and not other:isRemoved() then
        support = support + math.min(3, other:getHandcardNum())
      end
    end
  end
  return math.min(0.75, support / 12)
end

local function targetValue(ai, target)
  return ai:getBenefitOfEvents(function(logic)
    logic:damage{from = ai.player, to = target, damage = 1, skillName = skill}
    local hp = logic:getProjectedProperty(target, "hp")
    if target.hp > 0 and hp <= 0 then
      -- A rescue consumes resources but leaves a survivor who may heal
      -- again and retaliate. Do not award the full lethal score in both cases.
      local rescue = rescueWeight(ai, target)
      local attitude = ai:getFactionAttitude(target)
      local lethal = logic.benefit - 85 * attitude
      local saved = -18 * attitude - retaliationCost(ai, target)
      logic.benefit = (1 - rescue) * lethal + rescue * saved
    elseif hp > 0 then
      -- Surviving targets recover before being offered a Slash at phase end.
      logic:recover{who = target, num = 1, recoverBy = target, skillName = skill}
      logic.benefit = logic.benefit - retaliationCost(ai, target)
    end
  end)
end

return {
  id = skill,
  activeProfile = {
    score = function(ai, targets)
      local value = -18
      for _, target in ipairs(targets) do
        if not ai:isEnemy(target) then return 0 end
        value = value + targetValue(ai, target)
      end
      return value
    end,
  },
}
